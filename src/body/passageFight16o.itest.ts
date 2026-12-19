// Round 16o (docs/phases/16o.md): z16f-s7's death (line ad423e5a, server 7, 53.1 min, "slain by Zombie" at (-13687, 69,
// -1881)) set up as it happened, at its own place: the fixture 16o-z16f-s7-stair (read offline from server 7's world saved
// after the death; testing/stair16o.ts) laid at its own coordinates in the test server's overworld, the stair's 18 cells
// filled again (beforeTheStair: the place when the model's mc.digDown began). The run's kit then (its state, hotbar and
// equipment rows at 3167.9 s and the observation's tool wear): leather boots worn (59 of 65 uses), the stone sword (73 of
// 131), two stone pickaxes (24 and 10 of 131), 387 cobblestone (four stacks on the hotbar), cooked chicken, sweet berries
// and the rest it carried; health 9.4, food 17, the time 16200 (night), no shield. Spawning off.
// Cases (PASSAGE16O, a comma list, "run" by default; PASSAGE16O_REPS the reps of each arm, 8):
//   run   the run's last 30 s: the bot at the stair's top (-13687.5, 75, -1887.5) on the snow, where go_below's flight ended;
//         the model's program as it was ("mc.digDown(60, { maxSteps: 30 }); await mc.wait(30000)"), and after a program a
//         reflex cut, 1.6 s later (the model's turn), its next as it was ("mc.digDown(60, { maxSteps: 30 })"), at most two
//         more. The zombie (the run's 10728, "nearest zombie 11.9 blocks away" at the start; heard "north above ~5", then
//         "north ~1" as it came down the stair from its top) summoned at the stair's top, (-13687.5, 75, -1888.5), once the
//         bot's feet are at y 69 (the run's foot, where the bot ate when it came in), or after 30 s. 60 s.
//   foot  the hand-over's own moment on the stair as dug (the death fixture): the bot at the foot (-13687.5, 69, -1881.5) at
//         health 10.4 facing up the stair, the zombie summoned two steps up, the reflexes off until its first blow (10.4 to
//         7.9, the run's health at the break-off, the zombie pressed in on the step above), then on. A fresh zombie (the
//         run's had taken three of the defend's strikes): part 3's hardest case. 30 s.
// Arms (PASSAGE16O_ARMS, a comma list, "line,fix" by default, alternating rep by rep on the same server): `line` with
// passageFight.ts passageKnobs.stuck off (the break-off's pillar under its blows, the flight with the zombie on the bot), `fix`
// with it on (the stuck bot fights the mob in its own cell).
// One PASSAGE16O line a rep: alive or dead, the health at the start, the lowest and at the end, whether and when the zombie
// died, the blows taken, the bot's strikes, the zombie's nearest, the
// hand-over (its words, and whether the zombie's box was in the bot's own column then), the reactions with their outcomes,
// the pillar's lines. Needs a running server (lockrun).
//   npx tsx tools/coordinator/lockrun.ts 7 "16o drill" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/passageFight16o.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { stopNavigation } from "./nav";
import { inColumn, passageKnobs } from "./passageFight";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite } from "./testing/siteFixture";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { STAIR16O, beforeTheStair } from "./testing/stair16o";

const ONLY = (process.env.PASSAGE16O ?? "run").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.PASSAGE16O_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.PASSAGE16O_REPS ?? 8);

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const DUG = readSite(STAIR16O);
const BEFORE = beforeTheStair(DUG);
const K = DUG.kept;
const AREA = `x=${K.x0 - 8},y=${K.y0},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 16}`;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let laid = false;

/** Where the model's digDown began (go_below's flight ended there). */
const TOP = { x: -13687.5, y: 75, z: -1887.5 };
/** The stair's foot, the bot's feet in the run at the break-off (-13687.5, 69, -1881.4). */
const FOOT = { x: -13687.5, y: 69, z: -1881.5 };
/** Facing up the stair (north, -z): the game's yaw 180; down it (south): 0. */
const NORTH = 180;
const SOUTH = 0;
const MODEL_TURN_MS = 1600;

before(async () => {
  arena = await openArena("StairBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("gamerule spawn_mobs false");
  console.log(`PASSAGE16O difficulty: ${await arena.cmd("difficulty")}`);
});

after(async () => {
  passageKnobs.stuck = true;
  arena?.body.reflexes.stop();
  if (arena) stopHits(arena.bot);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** The place as `site` has it: laid once whole, then put back cell by cell; no mob or item in it, no walls or pillar remembered. */
async function placeBack(site: SiteFixture, at: { x: number; y: number; z: number }): Promise<number[]> {
  const bot = arena.bot;
  await ow(`tp {bot} ${at.x} ${at.y + 30} ${at.z} 0 0`);
  await eventually(() => bot.game?.dimension?.includes("overworld") === true && bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 120000);
  if (!laid) {
    await laySite(ow, site);
    laid = true;
    await sleep(2500);
  }
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  const patched = await patchSite(ow, site, (p) => bot.blockAt(p));
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  return patched;
}

/** An item with `left` of its `max` uses left. */
function worn(item: string, left: number, max: number): string {
  return `minecraft:${item}[minecraft:damage=${max - left}]`;
}

/** The run's kit at the digDown's start, the bot at `at` facing `yaw`; food `food`, health `health`. */
async function atStart(at: { x: number; y: number; z: number }, yaw: number, health: number, food: number): Promise<void> {
  const bot = arena.bot;
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - at.x) < 0.1 && Math.abs(bot.entity.position.z - at.z) < 0.1, "at the start", 10000);
  await arena.cmd("clear {bot}");
  await arena.cmd(`item replace entity {bot} armor.feet with ${worn("leather_boots", 59, 65)}`);
  // The hotbar as the run's: four stacks of cobblestone, the sword, cooked chicken, sweet berries, the two stone pickaxes.
  await h.give("cobblestone", 256);
  await arena.cmd(`give {bot} ${worn("stone_sword", 73, 131)}`);
  await h.give("cooked_chicken", 5);
  await h.give("sweet_berries", 7);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 24, 131)}`);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 10, 131)}`);
  const rest: Array<[string, number]> = [
    ["cobblestone", 131], ["spruce_log", 18], ["spruce_planks", 1], ["string", 1], ["rotten_flesh", 2], ["spruce_door", 3], ["flint", 4],
    ["gravel", 41], ["coal", 14], ["andesite", 16], ["furnace", 1], ["granite", 9], ["gray_wool", 1], ["iron_ingot", 3], ["feather", 11], ["stick", 3],
    ["black_wool", 2], ["cooked_porkchop", 2], ["smoker", 1], ["crafting_table", 1], ["cooked_beef", 5]
  ];
  for (const [item, n] of rest) await h.give(item, n);
  const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => bot.food <= food, "food down", 15000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 19.9, "full health", 8000).catch(() => undefined);
  // The heal's tick over before the hurt (kinCave12r's lesson: a damage in the instant health's tick was healed again).
  await sleep(1200);
  for (let attempt = 0; attempt < 3 && bot.health > health + 0.3; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.3, `health ${health}`, 3000).catch(() => undefined);
    if (bot.health > health + 0.3) await sleep(600);
  }
  if (bot.health > health + 0.5) throw new Error(`the health ${bot.health} not brought to ${health}`);
  forgetCaution(bot);
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await sleep(300);
}

async function summonZombie(x: number, y: number, z: number): Promise<void> {
  const out = await ow(`summon minecraft:zombie ${x} ${y} ${z} {PersistenceRequired:1b,CanPickUpLoot:0b,IsBaby:0b,Tags:["stair16o"]}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

const zombiesSeen = (): Array<{ id: number; position: Vec3; width?: number; height?: number }> => Object.values(arena.bot.entities).filter((e) => e.name === "zombie");
const nearestZombie = (): number => Math.min(Infinity, ...zombiesSeen().map((e) => e.position.distanceTo(arena.bot.entity.position)));

async function measure(arm: string, name: string, n: number, ms: number, during: (t0: number, stop: () => boolean) => Promise<string>): Promise<void> {
  const bot = arena.bot;
  const reactions: string[] = [];
  let handOver = "none";
  let handOverZombie = "-";
  const onStart = (d: { name: string; why?: string }): void => {
    const why = String(d.why ?? "");
    const bp = bot.entity.position;
    const zs = zombiesSeen().map((e) => `${e.position.x.toFixed(1)},${e.position.y.toFixed(1)},${e.position.z.toFixed(1)}${inColumn({ x: Math.floor(bp.x), y: Math.floor(bp.y + 0.2), z: Math.floor(bp.z) }, { id: e.id, name: "zombie", x: e.position.x, y: e.position.y, z: e.position.z, width: e.width ?? 0.6, height: e.height ?? 1.95 }) ? " in" : ""}`).join("; ");
    reactions.push(`${d.name} [bot ${bp.x.toFixed(1)},${bp.y.toFixed(1)},${bp.z.toFixed(1)} h ${bot.health.toFixed(1)}; zombie ${zs || "-"}]: ${why.slice(0, 200)}`);
    if (handOver === "none" && (d.name === "break_off" || d.name === "fight_close")) {
      handOverZombie = zombieHealth();
      const p = bot.entity.position;
      const feet = { x: Math.floor(p.x), y: Math.floor(p.y + 0.2), z: Math.floor(p.z) };
      const z = zombiesSeen().map((e) => ({ id: e.id, name: "zombie", x: e.position.x, y: e.position.y, z: e.position.z, width: e.width ?? 0.6, height: e.height ?? 1.95 }));
      const inIt = z.some((m) => inColumn(feet, m));
      handOver = `${d.name} at health ${bot.health.toFixed(1)}, the zombie ${inIt ? "in" : "off"} the bot's column (${z.map((m) => `${m.x.toFixed(1)},${m.y.toFixed(1)},${m.z.toFixed(1)}`).join("; ")} / feet ${feet.x},${feet.y},${feet.z})`;
    }
  };
  const ends: string[] = [];
  const onEnd = (d: { name: string; outcome?: string }): void => void ends.push(`${d.name} -> ${String(d.outcome ?? "").slice(0, 160)}`);
  const lines: string[] = [];
  const onLine = (what: string): void => void lines.push(String(what).slice(0, 140));
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("pillar" as never, onLine as never);
  bot.on("walls" as never, onLine as never);
  const hurts = { blows: 0, damage: 0 };
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const d = data as { damage: string; health: [number, number] };
    if (d.damage !== "mob_attack") return;
    hurts.blows += 1;
    hurts.damage += Math.max(0, d.health[0] - d.health[1]);
  });
  let strikes = 0;
  let refused = 0;
  const attack = bot.attack.bind(bot);
  bot.attack = ((target: never, ...rest: never[]) => {
    strikes += 1;
    try {
      return (attack as (...a: unknown[]) => unknown)(target, ...rest);
    } catch (error) {
      refused += 1;
      throw error;
    }
  }) as typeof bot.attack;
  // The sword's uses (a hit that lands takes one), and the zombie's health as the server sends it (a living entity's metadata index 9).
  const swordUses = (): number | null => {
    const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
    return sword ? 131 - Number((sword as unknown as { durabilityUsed?: number }).durabilityUsed ?? 0) : null;
  };
  const uses0 = swordUses();
  const zombieHealth = (): string => zombiesSeen().map((e) => String((e as unknown as { metadata?: unknown[] }).metadata?.[9] ?? "?")).join("/") || "-";
  let killedAt: number | null = null;
  const onGone = (e: { id: number; name?: string }): void => {
    if (e.name === "zombie" && killedAt === null) killedAt = Date.now();
  };
  bot.on("entityDead" as never, onGone as never);
  const startHealth = bot.health;
  let lowestHealth = bot.health;
  let closest = Infinity;
  let inColumnAt: number | null = null;
  let inColumnTicks = 0;
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    lowestHealth = Math.min(lowestHealth, bot.health);
    closest = Math.min(closest, nearestZombie());
    const p = bot.entity.position;
    const feet = { x: Math.floor(p.x), y: Math.floor(p.y + 0.2), z: Math.floor(p.z) };
    if (zombiesSeen().some((e) => inColumn(feet, { id: e.id, name: "zombie", x: e.position.x, y: e.position.y, z: e.position.z, width: e.width ?? 0.6, height: e.height ?? 1.95 }))) {
      inColumnTicks += 1;
      inColumnAt ??= Date.now();
    }
  };
  bot.on("physicsTick", onTick);
  const deaths0 = deaths;
  const t0 = Date.now();
  const stop = (): boolean => Date.now() - t0 >= ms || deaths > deaths0 || (killedAt !== null && Date.now() - killedAt > 3000);
  let story = "";
  try {
    arena.body.reflexes.start();
    story = await during(t0, stop);
    while (!stop()) await sleep(250);
    await sleep(300);
  } finally {
    bot.removeListener("physicsTick", onTick);
    bot.attack = attack;
    stopHits(bot);
    for (const [ev, f] of [["reaction_start", onStart], ["reaction_end", onEnd], ["entityDead", onGone], ["pillar", onLine], ["walls", onLine]] as const) bot.removeListener(ev as never, f as never);
    arena.body.interrupt("the rep's end");
    await quiet();
  }
  const died = deaths > deaths0;
  const endHealth = died ? 0 : bot.health;
  const lowest = died ? 0 : lowestHealth;
  console.log(
    `PASSAGE16O ${arm} ${name} ${n}: ${died ? `DIED after ${((Date.now() - t0) / 1000).toFixed(1)} s` : "alive"}; health start ${startHealth.toFixed(1)} lowest ${lowest.toFixed(1)} end ${endHealth.toFixed(1)}; zombie dead ${killedAt === null ? "no" : `after ${((killedAt - t0) / 1000).toFixed(1)} s`}; blows ${hurts.blows} (${hurts.damage.toFixed(1)} lost); strikes ${strikes} (${refused} refused, the sword ${uses0 ?? "-"} to ${swordUses() ?? "-"} uses), the zombie's health at the hand-over ${handOverZombie}; zombie nearest ${Number.isFinite(closest) ? closest.toFixed(1) : "-"}, in the bot's column ${inColumnAt === null ? "never" : `from ${((inColumnAt - t0) / 1000).toFixed(1)} s, ${inColumnTicks} ticks`}; hand-over: ${handOver}; ${story} || reactions ${reactions.length}: ${reactions.join(" | ")} || ends: ${ends.join(" | ")} || lines: ${lines.slice(0, 10).join(" | ")}`
  );
  if (died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
}

/** The model's programs as the run's: the first, then after each cut its next 1.6 s later, at most `more` times. */
async function modelPrograms(stop: () => boolean, more: number): Promise<string[]> {
  const body = arena.body;
  const said: string[] = [];
  const first = "const r = await mc.digDown(60, { maxSteps: 30 });\nlog(r.position, r.reached, r.stoppedBecause);\nawait mc.wait(30000);\nreturn mc.observe();";
  const next = "const r = await mc.digDown(60, { maxSteps: 30 });\nlog(r.position, r.reached, r.stoppedBecause, r.steps);\nreturn mc.observe();";
  for (let k = 0; k <= more && !stop(); k++) {
    const r = await body.runProgram(k === 0 ? first : next, { timeoutMs: 180000 }).catch((error: unknown) => ({ status: "threw", logs: [String(error)], error: undefined }) as never);
    const res = r as { status: string; logs: string[]; error?: { message?: string } };
    said.push(`program ${k + 1}: ${res.status}${res.error?.message ? ` (${String(res.error.message).slice(0, 90)})` : ""}${res.logs.length ? ` [${res.logs.join(" / ").slice(0, 160)}]` : ""}`);
    if (res.status === "ok" || stop()) break;
    await sleep(MODEL_TURN_MS);
  }
  return said;
}

test("16o: the place laid (once, its chunks generated on the test server first)", { skip: ONLY.length === 0, timeout: 900_000 }, async () => {
  await placeBack(BEFORE, TOP);
});


for (let n = 1; n <= REPS; n++) {
  for (const arm of ARMS) {
    test(`16o run ${arm} ${n}: z16f-s7's stair from its top, the run's kit, health 9.4, the model's digDown, the zombie down the stair after it: 60 s`, { skip: !ONLY.includes("run"), timeout: 400_000 }, async () => {
      passageKnobs.stuck = arm !== "line";
      try {
        await placeBack(BEFORE, TOP);
        await arena.cmd("time set 16200");
        await atStart(TOP, SOUTH, 9.4, 17);
        await measure(arm, "run", n, 60_000, async (t0, stop) => {
          const programs = modelPrograms(stop, 3);
          // The zombie at the stair's top once the bot is down at the run's foot (feet 69; or after 30 s).
          await eventually(() => stop() || arena.bot.entity.position.y < 69.5 || Date.now() - t0 > 30_000, "down the stair", 30_000).catch(() => undefined);
          const at = `${((Date.now() - t0) / 1000).toFixed(1)} s, the bot at y ${arena.bot.entity.position.y.toFixed(1)}`;
          if (!stop()) await summonZombie(-13687.5, 75, -1888.5);
          // The rep's end ends the program too (a fix rep's stair digs on and waits 30 s).
          while (!stop()) await sleep(250);
          arena.body.interrupt("the rep's end");
          const said = await programs;
          return `zombie summoned at ${at}; ${said.join("; ")}`;
        });
      } finally {
        passageKnobs.stuck = true;
      }
    });
    test(`16o foot ${arm} ${n}: z16f-s7's stair as dug, the bot at its foot, health 10.4, the zombie's first blow (to 7.9), then the reflexes: 30 s`, { skip: !ONLY.includes("foot"), timeout: 300_000 }, async () => {
      passageKnobs.stuck = arm !== "line";
      try {
        await placeBack(DUG, FOOT);
        await arena.cmd("time set 16800");
        await atStart(FOOT, NORTH, 10.4, 18);
        const before = arena.bot.health;
        await summonZombie(-13687.5, 71, -1883.5);
        await eventually(() => zombiesSeen().length >= 1, "the zombie at the client", 8000);
        const ready = await eventually(() => arena.bot.health < before - 0.5, "its first blow", 15000).then(
          () => `its first blow (${before.toFixed(1)} to ${arena.bot.health.toFixed(1)}), zombie ${nearestZombie().toFixed(1)} off`,
          () => `no blow in 15 s (zombie ${nearestZombie().toFixed(1)} off)`
        );
        await measure(arm, "foot", n, 30_000, async () => ready);
      } finally {
        passageKnobs.stuck = true;
      }
    });
  }
}
