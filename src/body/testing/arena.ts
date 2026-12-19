import mineflayer, { type Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../../core/worldState";
import { watchWorldSeen } from "../../core/worldSeen";
import { loadEvalConfig } from "../../eval/config";
import { RconClient } from "../../server/rcon";
import { Body } from "../body";
import { trailKnobs } from "../trail";
import { watchDifficulty } from "../difficulty";
import { watchNetherWorld } from "../netherFirstFood";
import { stopNavigation } from "../nav";
import { countLavaTouches } from "./lavaTouches";

/** Half the inner width: the floor spans -HALF..+HALF in x and z. */
const HALF = 12;
const HEIGHT = 8;
/**
 * The arena hangs in the sky at fixed coordinates. On the ground it would depend on the
 * terrain it happened to land on: water flowing in from a lake, trees next to it, mobs.
 */
const CENTRE: Vec3Like = { x: 8200, y: 200, z: 8200 };

/**
 * A closed box with a flat stone floor, rebuilt before every test, so each action is tested
 * against a world whose every block is known. Its walls are barrier blocks: invisible,
 * unbreakable, and they keep the bot, mobs and fluids in.
 */
export interface Arena {
  bot: Bot;
  body: Body;
  /** The block the bot stands in at the centre of the floor. The floor is one below. */
  origin: Vec3Like;
  /** Position relative to the centre: at(1, 0, 0) is the block east of the bot at foot level. */
  at(dx: number, dy: number, dz: number): Vec3Like;
  /** Runs a server command; "{bot}" is replaced by the bot's name. */
  cmd(command: string): Promise<string>;
  /** Rebuilds the box, removes entities and items, empties the inventory, heals and recentres the bot. */
  reset(): Promise<void>;
  close(): Promise<void>;
}

/**
 * Round chk2b (docs/phases/chk2b.md): the reset puts the bot in the middle of its cell, within 0.01. The teleport's
 * position packet used to reach the client before the fill's block updates (sent with the server's next tick): for that
 * tick the client stood inside the last case's blocks at the middle (a pillar under it), and 8e's push out of a wall
 * (pushOut.ts) carried it 0.295 off the middle, which the ready check's 0.3 took; the case after it then started where
 * no test was written for (lookAudit8b's pillarUp7h: "climbed 0 of 2"). In a lab of 32 resets after a pillar the client
 * had not yet read the rebuilt box when the teleport was due in 23, and 5 of 32 on the line ended pushed off. With
 * `centre` the teleport waits until the client reads the box as the fill left it (a second at most: in the lab the
 * client read it at most 75 ms after the rebuild began, but after a death not before the teleport); a client that reads
 * it only after the teleport all the same is teleported again once it stands still off the middle (after a death and
 * the respawn the client's old view of the box stayed until the teleport in 10 of 10 resets of the lab, and walls7d's
 * reset after a death found the bot 0.295 off on both axes); and the ready check takes the middle within 0.01 only
 * (else the reset fails after 8 s as before, the bot's place said).
 * `ARENA_CENTRE=off`: the line (no wait, the middle within 0.3).
 */
export const arenaKnobs = { centre: (process.env.ARENA_CENTRE ?? "on") !== "off" };

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function connect(host: string, port: number, version: string, username: string): Promise<Bot> {
  return new Promise((resolve, reject) => {
    const bot = mineflayer.createBot({ host, port, username, auth: "offline", ...(version !== "auto" ? { version } : {}) });
    // 19j4: the world's advancements from the join on, as eval/runner.ts connectBot (src/body/netherFirstFood.ts).
    watchNetherWorld(bot);
    // biome1: the world's hashed seed from the login, as connectBot: the biome at a block is jittered by it (src/body/biome.ts).
    watchWorldSeen(bot);
    // 22e (src/body/difficulty.ts): the server's difficulty from the join on, as connectBot.
    watchDifficulty(bot);
    // A bot that did not get in is ended, its socket closed: left open, it kept the test file from
    // ever ending (4o2: survival.itest held server 1 for 3.5 h after "did not spawn within 30 s").
    const fail = (error: Error): void => {
      clearTimeout(timer);
      bot.removeAllListeners("spawn");
      bot.on("error", () => undefined);
      try {
        bot.end("the test bot did not get in");
      } catch {
        // the connection is gone already
      }
      reject(error);
    };
    const timer = setTimeout(() => fail(new Error("test bot did not spawn within 30 s; is the server running (npm run server:up)?")), 30000);
    bot.once("spawn", () => {
      clearTimeout(timer);
      resolve(bot);
    });
    bot.once("error", (error) => fail(new Error(`test bot cannot join ${host}:${port}: ${error.message}. Start the server with: npm run server:up`)));
    bot.once("kicked", (reason) => fail(new Error(`test bot was kicked: ${JSON.stringify(reason)}`)));
  });
}

export async function openArena(username = "BodyTestBot"): Promise<Arena> {
  // 25e (docs/phases/25e.md): a server test lays its place again and walks again in one process, and the known way an
  // earlier rep walked would be followed in the next (fortressFood19e's detour line followed the cage reps' way to the
  // portal and no longer walked its case). So the follow is off in the arena unless TRAIL25E_FOLLOW=on; the recorder stays
  // on. A test of the follow sets trailKnobs itself (trail25e.itest.ts).
  if (process.env.TRAIL25E_FOLLOW !== "on") trailKnobs.follow = false;
  const config = loadEvalConfig();
  const rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  let bot: Bot;
  try {
    bot = await connect(config.mcHost, config.mcPort, config.mcVersion, username);
  } catch (error) {
    // Nothing left open when the bot did not get in: the RCON connection closed too (4o2).
    rcon.close();
    throw error;
  }
  bot.on("error", () => undefined);
  // cover1 (docs/phases/cover1.md): ARENA_EVENTS=cover_back,... prints the bot's events of those names as "EVENT <name>: ..."
  // lines, to see in a neighbouring drill's log whether a new branch was taken there (the drills listen only to their own).
  for (const event of (process.env.ARENA_EVENTS ?? "").split(",").filter(Boolean)) {
    bot.on(event as never, ((what: unknown) => console.log(`EVENT ${event}: ${String(typeof what === "string" ? what : JSON.stringify(what)).slice(0, 400)}`)) as never);
  }

  const origin = CENTRE;
  const name = bot.username;
  const cmd = (command: string): Promise<string> => rcon.send(command.replaceAll("{bot}", name));
  const at = (dx: number, dy: number, dz: number): Vec3Like => ({ x: origin.x + dx, y: origin.y + dy, z: origin.z + dz });
  const inOverworld = (command: string): Promise<string> => cmd(`execute in minecraft:overworld run ${command}`);

  const shellLo = at(-HALF - 1, -2, -HALF - 1);
  const shellHi = at(HALF + 1, HEIGHT + 1, HALF + 1);
  const floorLo = at(-HALF, -1, -HALF);
  const floorHi = at(HALF, -1, HALF);
  const airLo = at(-HALF, 0, -HALF);
  const airHi = at(HALF, HEIGHT, HALF);

  /** Fill only works on loaded chunks; right after forceload or a teleport they may need a moment. */
  const fill = async (lo: Vec3Like, hi: Vec3Like, block: string): Promise<void> => {
    let reply = "";
    for (let attempt = 0; attempt < 100; attempt++) {
      reply = await inOverworld(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
      if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
      await sleep(100);
    }
    throw new Error(`could not build the arena: fill answered "${reply}"`);
  };

  const build = async (): Promise<void> => {
    await fill(shellLo, shellHi, "minecraft:barrier outline");
    await fill(airLo, airHi, "minecraft:air");
    await fill(floorLo, floorHi, "minecraft:stone");
  };

  await cmd("gamemode survival {bot}");
  await inOverworld(`forceload add ${shellLo.x} ${shellLo.z} ${shellHi.x} ${shellHi.z}`);
  await build();

  // Reflexes off: the action tests must not be disturbed. The reflex tests switch them on themselves.
  const body = new Body(bot, { reflexes: false });

  /**
   * chk2b: until the client reads the box as the fill left it, air inside and the stone floor (1 s at most). A cell of a
   * chunk the client does not have counts as read: such a chunk comes whole after the teleport. Not in the overworld,
   * nothing to wait for: the client gets the overworld's chunks new.
   */
  const rebuiltSeen = async (): Promise<void> => {
    const seen = (): boolean => {
      if (bot.game?.dimension !== undefined && !String(bot.game.dimension).includes("overworld")) return true;
      for (let x = -HALF; x <= HALF; x++) {
        for (let z = -HALF; z <= HALF; z++) {
          for (let y = -1; y <= HEIGHT; y++) {
            const block = bot.blockAt(new Vec3(origin.x + x, origin.y + y, origin.z + z));
            if (block && block.name !== (y < 0 ? "stone" : "air")) return false;
          }
        }
      }
      return true;
    };
    const until = Date.now() + 1000;
    while (!seen() && Date.now() < until) await sleep(25);
  };

  const reset = async (): Promise<void> => {
    stopNavigation(bot);
    // Let the server work off whatever the last test still had in flight. Rebuilding the box in
    // the same tick as, say, a click in a furnace makes the server drop the click while the
    // client keeps its predicted result, and the two inventories disagree from then on.
    await sleep(300);
    await build();
    // Twice: a mob killed by the first command drops its loot after the command picked its
    // targets, so those items would otherwise survive into the next test.
    // Up to 30 above the roof too: an enderman that teleported out of the box stands up there, and
    // the crystal tests put crystals on pillars and in the air above the opened roof.
    const everythingInside = `@e[type=!minecraft:player,x=${shellLo.x},y=${shellLo.y},z=${shellLo.z},dx=${shellHi.x - shellLo.x},dy=${shellHi.y - shellLo.y + 30},dz=${shellHi.z - shellLo.z}]`;
    await inOverworld(`kill ${everythingInside}`);
    await inOverworld(`kill ${everythingInside}`);
    await cmd("clear {bot}");
    await cmd("effect clear {bot}");
    await cmd("effect give {bot} minecraft:instant_health 1 10 true");
    await cmd("effect give {bot} minecraft:saturation 1 10 true");
    await cmd("time set day");
    if (arenaKnobs.centre) await rebuiltSeen();
    // chk2b: the teleports the client has taken (its position packets), so that one is sent again only after it took the last.
    let taken = 0;
    const onTaken = (): void => {
      taken++;
    };
    bot.on("forcedMove", onTaken);
    const teleport = (): Promise<string> => inOverworld(`tp {bot} ${origin.x + 0.5} ${origin.y} ${origin.z + 0.5} 0 0`);
    await teleport();
    let sent = 1;
    await inOverworld(`spawnpoint {bot} ${origin.x} ${origin.y} ${origin.z}`);
    // Wait until the client has seen the teleport, the rebuilt blocks and the emptied inventory.
    const deadline = Date.now() + 8000;
    const within = arenaKnobs.centre ? 0.01 : 0.3;
    let ready = false;
    let last = bot.entity.position.clone();
    try {
      while (!ready && Date.now() < deadline) {
        const p = bot.entity.position;
        const centred = Math.abs(p.x - (origin.x + 0.5)) < within && Math.abs(p.z - (origin.z + 0.5)) < within && Math.abs(p.y - origin.y) < within;
        const settled = bot.entity.onGround && bot.inventory.items().length === 0 && bot.blockAt(bot.entity.position.offset(0, -1, 0))?.name === "stone";
        ready = centred && settled;
        // chk2b: on the floor and still, off the middle after the client took the teleport (it read the box only after it,
        // as after a respawn): teleported again, 3 times at most.
        if (!ready && arenaKnobs.centre && settled && taken >= sent && p.equals(last) && sent < 4) {
          await teleport();
          sent++;
        }
        last = p.clone();
        if (!ready) await sleep(50);
      }
    } finally {
      bot.removeListener("forcedMove", onTaken);
    }
    if (!ready) {
      // Carrying on would let one test's leftovers fail another test far away from the cause.
      const carried = bot.inventory.items().map((i) => `${i.name}x${i.count}`).join(", ") || "nothing";
      const p = bot.entity.position;
      throw new Error(`arena reset did not settle: bot at (${p.x.toFixed(3)}, ${p.y.toFixed(3)}, ${p.z.toFixed(3)}), client inventory: ${carried}`);
    }
    await sleep(400);
  };

  await reset();

  // 11j: the body's lava touches counted and said (LAVA_TOUCHES=1: the lava drills, line against fix).
  const touches = process.env.LAVA_TOUCHES === "1" ? countLavaTouches(bot) : null;

  const close = async (): Promise<void> => {
    touches?.stop();
    await inOverworld(`forceload remove ${shellLo.x} ${shellLo.z} ${shellHi.x} ${shellHi.z}`).catch(() => undefined);
    rcon.close();
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 3000);
      bot.once("end", () => {
        clearTimeout(timer);
        resolve();
      });
      bot.quit();
    });
  };

  return { bot, body, origin, at, cmd, reset, close };
}
