import mineflayer, { type Bot } from "mineflayer";
import type { Vec3Like } from "../../core/worldState";
import { Body } from "../../body/body";
import { inventoryCount } from "../../body/items";
import { stopNavigation } from "../../body/nav";
import { loadEvalConfig } from "../../eval/config";
import { RconClient } from "../../server/rcon";
import { formatBlockState, isAir, type BlockState } from "../blockState";
import { eachCell, type Structure } from "../schematic";

/**
 * A building site in the sky for the build's server tests (round w2): a flat stone floor of 48 by
 * 48 at y 149, with 60 blocks of air above it, far from the body's arena (src/body/testing/arena.ts,
 * which is 25 wide and 9 high: too small for a house). Rebuilt before each test. Commands are the
 * harness's only: they clear the site, give the materials and set the ground a structure stands
 * on; the bot builds in survival with what it carries.
 */
const CENTRE: Vec3Like = { x: 9200, y: 150, z: 9200 };
const HALF = 24;
const HEIGHT = 60;
/** Layers under the floor cleared at every reset: what a test left there does not carry over. */
const UNDER = 12;

export interface Site {
  bot: Bot;
  body: Body;
  /** The cell the bot stands in at the centre of the floor; the floor is one below. */
  origin: Vec3Like;
  at(dx: number, dy: number, dz: number): Vec3Like;
  cmd(command: string): Promise<string>;
  reset(): Promise<void>;
  /** Gives the bot items and waits until it has them. */
  give(items: Record<string, number>): Promise<void>;
  /** Sets these cells of a structure at `origin` by command (the ground a test's structure stands on). */
  paste(structure: Structure, origin: Vec3Like, which: (state: BlockState) => boolean): Promise<number>;
  /** Keeps it day and the site free of mobs while a long build runs; returns the stop. */
  keepQuiet(): () => void;
  close(): Promise<void>;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function connect(host: string, port: number, version: string, username: string): Promise<Bot> {
  return new Promise((resolve, reject) => {
    const bot = mineflayer.createBot({ host, port, username, auth: "offline", ...(version !== "auto" ? { version } : {}) });
    const fail = (error: Error): void => {
      clearTimeout(timer);
      bot.removeAllListeners("spawn");
      bot.on("error", () => undefined);
      try {
        bot.end("the build test bot did not get in");
      } catch {
        // gone already
      }
      reject(error);
    };
    const timer = setTimeout(() => fail(new Error("build test bot did not spawn within 30 s; is the server running (npm run servers:up)?")), 30000);
    bot.once("spawn", () => {
      clearTimeout(timer);
      resolve(bot);
    });
    bot.once("error", (e) => fail(new Error(`build test bot cannot join ${host}:${port}: ${e.message}`)));
    bot.once("kicked", (reason) => fail(new Error(`build test bot was kicked: ${JSON.stringify(reason)}`)));
  });
}

export async function openSite(username = "BuildTestBot"): Promise<Site> {
  const config = loadEvalConfig();
  const rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  let bot: Bot;
  try {
    bot = await connect(config.mcHost, config.mcPort, config.mcVersion, username);
  } catch (error) {
    rcon.close();
    throw error;
  }
  bot.on("error", () => undefined);
  const origin = CENTRE;
  const cmd = (command: string): Promise<string> => rcon.send(command.replaceAll("{bot}", bot.username));
  const run = (command: string): Promise<string> => cmd(`execute in minecraft:overworld run ${command}`);
  const at = (dx: number, dy: number, dz: number): Vec3Like => ({ x: origin.x + dx, y: origin.y + dy, z: origin.z + dz });
  const lo = at(-HALF, -1, -HALF);
  const hi = at(HALF, HEIGHT, HALF);
  const fill = async (a: Vec3Like, b: Vec3Like, block: string): Promise<void> => {
    let reply = "";
    for (let attempt = 0; attempt < 100; attempt++) {
      reply = await run(`fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} ${block}`);
      if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
      // "Too many blocks": fill takes 32768 at a time, so a big box goes in slices.
      if (/Too many blocks/.test(reply)) {
        for (let y = a.y; y <= b.y; y++) await fill({ ...a, y }, { ...b, y }, block);
        return;
      }
      await sleep(100);
    }
    throw new Error(`could not build the site: fill answered "${reply}"`);
  };
  // Down to the world's floor (6u): with nothing left under the site's floor, a drop that fell through a
  // hole a test dug lies on the ground some 80 below, out of a box from the floor up, where it lived on
  // (its chunk unloaded between tests, its age stood still) and reached the next tests' client
  // (supply.itest's "nothing on the ground" failed three times in a row on such an item).
  const killAll = (): Promise<string> => run(`kill @e[type=!minecraft:player,x=${lo.x},y=-64,z=${lo.z},dx=${hi.x - lo.x},dy=${hi.y + 64},dz=${hi.z - lo.z}]`);
  /**
   * The mobs, not what lies on the ground: a build's drops are the bot's to pick up (w2d: every
   * 20 s the drops of an undo's digs went too, and its chests came out short of what it dug).
   */
  const killMobs = (): Promise<string> => run(`kill @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:experience_orb,x=${lo.x},y=${lo.y},z=${lo.z},dx=${hi.x - lo.x},dy=${hi.y - lo.y},dz=${hi.z - lo.z}]`);

  await cmd("gamemode survival {bot}");
  await run(`forceload add ${lo.x} ${lo.z} ${hi.x} ${hi.z}`);
  const body = new Body(bot, { reflexes: false });

  const reset = async (): Promise<void> => {
    stopNavigation(bot);
    await sleep(300);
    await fill(at(-HALF, 0, -HALF), at(HALF, HEIGHT, HALF), "minecraft:air");
    // Under the floor too (6u): what earlier tests left below it (a helper put under a dug floor
    // cell, a put-back, gravel) stayed on the server from run to run and gave the next tests ground
    // the site does not have: build.itest's closed room "escaped" down into the floor onto a block
    // there, and its pool's walk dug through the floor into dirt at y 148.
    await fill(at(-HALF, -UNDER, -HALF), at(HALF, -2, HALF), "minecraft:air");
    await fill(lo, at(HALF, -1, HALF), "minecraft:stone");
    await killAll();
    await killAll();
    await cmd("clear {bot}");
    await cmd("effect clear {bot}");
    await cmd("effect give {bot} minecraft:instant_health 1 10 true");
    await cmd("effect give {bot} minecraft:saturation 1 10 true");
    await cmd("time set day");
    await run(`tp {bot} ${origin.x + 0.5} ${origin.y} ${origin.z + 0.5} 0 0`);
    await run(`spawnpoint {bot} ${origin.x} ${origin.y} ${origin.z}`);
    const deadline = Date.now() + 10000;
    for (;;) {
      const p = bot.entity.position;
      const ready = Math.abs(p.x - (origin.x + 0.5)) < 0.3 && Math.abs(p.z - (origin.z + 0.5)) < 0.3 && Math.abs(p.y - origin.y) < 0.3 && bot.entity.onGround && bot.inventory.items().length === 0 && bot.blockAt(p.offset(0, -1, 0))?.name === "stone";
      if (ready) break;
      if (Date.now() > deadline) throw new Error("the build site did not settle after its reset");
      await sleep(50);
    }
    await sleep(400);
  };

  const give = async (items: Record<string, number>): Promise<void> => {
    for (const [item, count] of Object.entries(items)) {
      const had = inventoryCount(bot, item);
      await cmd(`give {bot} minecraft:${item} ${count}`);
      const deadline = Date.now() + 5000;
      while (inventoryCount(bot, item) < had + count) {
        if (Date.now() > deadline) throw new Error(`gave ${count} ${item}, the bot has ${inventoryCount(bot, item) - had}`);
        await sleep(50);
      }
    }
  };

  const paste = async (structure: Structure, where: Vec3Like, which: (state: BlockState) => boolean): Promise<number> => {
    let n = 0;
    for (const c of eachCell(structure)) {
      if (isAir(c.state) || !which(c.state)) continue;
      await run(`setblock ${where.x + c.x} ${where.y + c.y} ${where.z + c.z} ${formatBlockState(c.state)}`);
      n++;
    }
    return n;
  };

  const keepQuiet = (): (() => void) => {
    const timer = setInterval(() => {
      void cmd("time set day").catch(() => undefined);
      void killMobs().catch(() => undefined);
    }, 20000);
    return () => clearInterval(timer);
  };

  const close = async (): Promise<void> => {
    await run(`forceload remove ${lo.x} ${lo.z} ${hi.x} ${hi.z}`).catch(() => undefined);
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

  await reset();
  return { bot, body, origin, at, cmd, reset, give, paste, keepQuiet, close };
}
