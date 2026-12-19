// Round 17g on the server (docs/phases/17g.md): out of lava the shortest way to the edge and out there; at an edge not level
// with the lava built up against its wall (in the jump a block under the body against the wall); another way where neither
// works (the owner's word, 2026-12-02). The arms (LAVA17G_ARM "line" or "fix", default fix): lavaEscape.ts lavaExitKnobs all off
// (the line) or on. The cases (LAVA17G names them, a comma list; LAVA17G_REPS the reps of each, default 4):
//   sea       z17c-s3's death (f6d87da5, server 3, 125.4 min, "tried to swim in lava" in a basalt delta of the Nether): the place
//             as the death world has it (fixtures/sites/17g-z17c-s3-sea, read offline from server-data-3/world.z17c-s3-death;
//             put back by patchSite in the server's own Nether where it lies), the run's kit (a golden helmet, iron, the shield,
//             110 netherrack, no pearl), health 19 (the run's 18.8 at its first hurt in the lava): the body let fall into
//             the lava sea where the cube's blows put it, (53.0, 32.6, -2192.0), 0.6 over its top beside the basalt ledge.
//   sunk      the same place, the body where the run's escape planned its first way, (52.8, 30.4, -2192.1), health 17.
//   deep      a pool built in the Nether's air (DEEP): 5 by 5, three deep, its rim one over the lava's top all round (a wall to
//             build up against, no footing level with the lava); the body let fall into its middle from 0.6 over the top.
//   foot      the same pool, the body at its floor beside the east wall (the line's pillar of three there).
//   level     a pool built the same (LEVEL), its rim level with the lava all round (a floor at the lava's top): the body let fall
//             into its middle; the walk out over the edge, no block placed.
//   overhang  a pool (OVERHANG) whose rim one over the lava overhangs it west, north and south (lava under the rim: no wall at
//             the lava's top to build against) and rises from its top east: the body let fall in 0.5 from the west overhang's
//             lip; the way out at the east wall, 3 off.
// z17f-s7's open lava sea is not a case here (on server 3 the setup over it lost the bot's health to about 2 in both arms, the
// cause not found): its ways are pinned by lavaExit17g.test.ts from its fixture.
// Every rep: the run's kit, food 20 and no saturation (the run's: no quick healing between the lava's hurts), not burning.
// Measured (one MEASURE line a rep, the watch through the burn after the lava): alive at its end, out (standing out of the lava),
// the seconds in the lava (the server's rule), the seconds to the first stand out of it and the health then, the lowest health,
// the blocks placed, the ways escape_lava took (its lines).
// Asserted (LAVA17G_ASSERT=1, off by default): the fix out of the lava (a stand out) in deep, foot, level and overhang; no block
// placed in level. Whether the body lives through the burn after it (a full bar, no saturation) is measured, not asserted.
// Needs a running server (MC_SERVER, under lockrun):
//   MC_SERVER=3 LAVA17G=deep LAVA17G_ARM=line npx tsx tools/coordinator/lockrun.ts 3 "17g deep line" -- npx tsx --test
//     --test-concurrency=1 --test-force-exit src/body/lavaExit17g.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { inventoryCount } from "./items";
import { forgetLavaEscapes, inLavaNow, lavaExitKnobs } from "./lavaEscape";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.LAVA17G ?? "deep").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.LAVA17G_REPS ?? 4);
const ARM = (process.env.LAVA17G_ARM ?? "fix").trim().toLowerCase();
const CHECK = process.env.LAVA17G_ASSERT === "1";
const TAG = "lava17g";

function applyArm(): void {
  const on = ARM !== "line";
  lavaExitKnobs.stillWall = on;
  lavaExitKnobs.edge = on;
  lavaExitKnobs.lip = on;
  lavaExitKnobs.surface = on;
  lavaExitKnobs.topPillar = on;
}

let arena: Arena;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;

const SEA = readSite("17g-z17c-s3-sea");
/** z17c-s3: where the cube's blows put the body over the sea (its first hurt in the lava at (53.0, 32.0, -2192.0)), and the ledge it stood on. */
const SEA_ENTRY = { x: 53.0, y: 32.6, z: -2192.0 };
const SEA_SUNK = { x: 52.8, y: 30.4, z: -2192.1 };
const SEA_PARK = { x: 54.5, y: 33, z: -2190.5 };

/** The built pools' places: the lava's top cell at the middle column. */
const DEEP = { x: 1700, y: 70, z: 1400 };
const LEVEL = { x: 1740, y: 70, z: 1400 };
const OVERHANG = { x: 1780, y: 70, z: 1400 };

before(async () => {
  arena = await openArena("LavaExit17g");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  for (const s of [DEEP, LEVEL, OVERHANG]) {
    await nether(`fill ${s.x - BOX} ${s.y - 5} ${s.z - BOX} ${s.x + BOX} ${s.y + 7} ${s.z + BOX} minecraft:air`).catch(() => undefined);
    await nether(`forceload remove ${s.x - BOX} ${s.z - BOX} ${s.x + BOX} ${s.z + BOX}`).catch(() => undefined);
  }
  await unloadSite((c) => nether(c), SEA).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  stopNavigation(arena.bot);
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  await putOut();
  applyArm();
});

async function fill(lo: [number, number, number], hi: [number, number, number], block: string, at: Vec3Like): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await nether(`fill ${at.x + lo[0]} ${at.y + lo[1]} ${at.z + lo[2]} ${at.x + hi[0]} ${at.y + hi[1]} ${at.z + hi[2]} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(150);
  }
  throw new Error(`fill answered "${reply}"`);
}

/**
 * The pool's box: a barrier shell 18 out (past the shore's search of 16: the Nether's own floors outside it are no footings), basalt
 * to one over the lava's top, air over it.
 */
const BOX = 18;
async function shell(at: Vec3Like): Promise<void> {
  await nether(`forceload add ${at.x - BOX} ${at.z - BOX} ${at.x + BOX} ${at.z + BOX}`);
  await fill([-BOX, -5, -BOX], [BOX, 7, BOX], "minecraft:barrier outline", at);
  await fill([-BOX + 1, -4, -BOX + 1], [BOX - 1, 1, BOX - 1], "minecraft:basalt", at);
  await fill([-BOX + 1, 2, -BOX + 1], [BOX - 1, 6, BOX - 1], "minecraft:air", at);
  // What an earlier rep's death dropped (picked up again, it would count as blocks not placed).
  await nether(`kill @e[type=!minecraft:player,x=${at.x - BOX},y=${at.y - 6},z=${at.z - BOX},dx=${2 * BOX},dy=14,dz=${2 * BOX}]`).catch(() => undefined);
}

/** deep, foot: 5 by 5, lava three deep (its top at the place's y), the rim one over it all round. */
async function buildDeep(): Promise<void> {
  await shell(DEEP);
  await fill([-2, -2, -2], [2, 0, 2], "minecraft:lava", DEEP);
  await fill([-2, 1, -2], [2, 1, 2], "minecraft:air", DEEP);
}

/** level: 5 by 5, lava three deep, the floor round it at the lava's top (a footing level with it on every side). */
async function buildLevel(): Promise<void> {
  await shell(LEVEL);
  await fill([-BOX + 1, 1, -BOX + 1], [BOX - 1, 1, BOX - 1], "minecraft:air", LEVEL);
  await fill([-2, -2, -2], [2, 0, 2], "minecraft:lava", LEVEL);
}

/**
 * overhang: the lava three deep under x -3..1, z -2..2; open over x -2..1, z -1..1; the rim one over the lava (y + 1) covers its
 * west column (x -3) and its north and south rows (z -2, 2): lava under the rim there, no block at the lava's top beside the open
 * part but at its east side (x 2, solid from the floor up to the rim: a wall to build up against).
 */
async function buildOverhang(): Promise<void> {
  await shell(OVERHANG);
  await fill([-3, -2, -2], [1, 0, 2], "minecraft:lava", OVERHANG);
  await fill([-2, 1, -1], [1, 1, 1], "minecraft:air", OVERHANG);
}

/** z17c-s3's kit (the state line at -5.8 s): worn a golden helmet, iron, the shield in the off hand; no pearl. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  const items: Array<[string, number]> = [
    ["iron_sword", 1], ["iron_pickaxe", 1], ["stone_sword", 1], ["netherrack", 64], ["netherrack", 46], ["basalt", 64], ["basalt", 27], ["acacia_planks", 7], ["oak_planks", 16],
    ["gravel", 16], ["coal", 9], ["iron_ingot", 4], ["cooked_porkchop", 6], ["water_bucket", 1], ["flint_and_steel", 1], ["acacia_boat", 2], ["shield", 2], ["iron_helmet", 1],
    ["bowl", 4], ["feather", 10], ["gold_nugget", 8], ["acacia_door", 3], ["furnace", 1]
  ];
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && inventoryCount(bot, "netherrack") >= 110 && inventoryCount(bot, "basalt") >= 91 && inventoryCount(bot, "furnace") >= 1, "the kit on", 10000);
}

const saturationOf = (): number => (arena.bot as unknown as { foodSaturation?: number }).foodSaturation ?? 0;

/**
 * Health `health`, food 20 and no saturation, as z17c-s3's bot had it (its health between the lava's hurts rose by 0.2 at most:
 * no quick healing). A full saturation heals 1 every half second at a full bar, half the lava's hurt through iron: the first
 * measure had it (both arms), the place's line out alive in 4 of 4.
 */
async function vitals(health: number): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await vitalsOnce(health);
    } catch (error) {
      if (attempt >= 3) throw error;
      console.log(`${TAG}: vitals again (${error instanceof Error ? error.message : String(error)}, health ${r1(arena.bot.health)})`);
    }
  }
}

async function vitalsOnce(health: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000);
  await arena.cmd("effect clear {bot}");
  // The saturation used up (the hunger effect takes it first, the bar after it).
  await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
  await eventually(() => saturationOf() <= 0.05, "the saturation used up", 10000);
  await arena.cmd("effect clear {bot}");
  for (let i = 0; i < 8 && bot.health > health + 0.1; i++) {
    await arena.cmd(`damage {bot} ${r1(bot.health - health)} minecraft:magic`);
    await sleep(600);
  }
  await eventually(() => Math.abs(bot.health - health) < 0.6, `health ${health}`, 3000);
}

/** Not burning (a rep's fire put out before the next): in water at the overworld's arena, which is taken back after. */
async function putOut(): Promise<void> {
  const bot = arena.bot;
  const burning = (): boolean => (((bot.entity?.metadata as unknown[] | undefined)?.[0] as number | undefined) ?? 0) & 0x01 ? true : false;
  if (!burning()) return;
  const o = arena.at(0, 0, 0);
  await arena.cmd(`execute in minecraft:overworld run setblock ${o.x} ${o.y} ${o.z} minecraft:water`);
  await arena.cmd(`execute in minecraft:overworld run tp {bot} ${o.x + 0.5} ${o.y} ${o.z + 0.5}`);
  await eventually(() => !burning(), "the fire out", 8000).catch(() => undefined);
  await arena.cmd(`execute in minecraft:overworld run setblock ${o.x} ${o.y} ${o.z} minecraft:air`);
}

async function toPlace(p: Vec3Like): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x.toFixed(3)} ${p.y.toFixed(3)} ${p.z.toFixed(3)} 0 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
}

/** A recorded place put back as its fixture has it, the bot parked at `park` (its client seeing the box). */
async function patchPlace(site: typeof SEA, park: Vec3Like): Promise<void> {
  const bot = arena.bot;
  await toPlace(park);
  const K = site.kept;
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 30000);
  await sleep(800);
  const set = await patchSite((c) => nether(c), site, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  // The place's mobs far round it.
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 64},y=${K.y0 - 16},z=${K.z0 - 64},dx=${K.x1 - K.x0 + 128},dy=${K.y1 - K.y0 + 64},dz=${K.z1 - K.z0 + 128}]`).catch(() => undefined);
}

interface Watch {
  lavaTicks: number;
  outAt: number | null;
  /** The health at the first stand out of the lava (out and on the ground). */
  outHealth: number | null;
  lastLavaAt: number;
  lowest: number;
  died: boolean;
  lines: string[];
  t0: number;
  stop(): void;
}

function watch(): Watch {
  const bot = arena.bot;
  const w: Watch = { lavaTicks: 0, outAt: null, outHealth: null, lastLavaAt: 0, lowest: bot.health, died: false, lines: [], t0: Date.now(), stop: () => undefined };
  let wasIn = false;
  const onTick = (): void => {
    if (!bot.entity || bot.health <= 0) return;
    w.lowest = Math.min(w.lowest, bot.health);
    const lava = inLavaNow(bot);
    if (lava) {
      w.lavaTicks += 1;
      w.lastLavaAt = Date.now();
      wasIn = true;
      w.outAt = null;
    } else if (wasIn && bot.entity.onGround && w.outAt === null) {
      w.outAt = Date.now();
      w.outHealth ??= bot.health;
    }
  };
  const onDeath = (): void => {
    w.died = true;
  };
  const onLine = (s: string): void => {
    w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(1)} ${String(s).slice(0, 220)}`);
  };
  bot.on("physicsTick", onTick);
  bot.on("death", onDeath);
  bot.on("lava_escape" as never, onLine as never);
  w.stop = () => {
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("death", onDeath);
    bot.removeListener("lava_escape" as never, onLine as never);
  };
  return w;
}

const burningNow = (): boolean => ((((arena.bot.entity?.metadata as unknown[] | undefined)?.[0] as number | undefined) ?? 0) & 0x01) !== 0;

/**
 * One rep: the body put at `start` with the reflexes on, watched until it has stood out of the lava 2 s and burns no more (the
 * game's 15 s after the last touch: at a full bar no meal, in the Nether no water), died, or `ms` with no stand out (or 20 s after
 * the last lava).
 */
async function rep(name: string, n: number, start: Vec3Like, health: number, ms = 15000): Promise<Record<string, unknown>> {
  const bot = arena.bot;
  // The Nether's ghasts and their balls gone (none may shoot into a rep).
  await nether("kill @e[type=minecraft:ghast]").catch(() => undefined);
  await nether("kill @e[type=minecraft:fireball]").catch(() => undefined);
  await kit();
  await vitals(health);
  forgetLavaEscapes(bot);
  const blocks0 = inventoryCount(bot, "netherrack") + inventoryCount(bot, "basalt");
  const start0 = { health: r1(bot.health), food: bot.food, saturation: r1(saturationOf()) };
  const w = watch();
  try {
    arena.body.reflexes.start();
    // Decimals always (a whole number is taken as the block's middle).
    await nether(`tp ${bot.username} ${start.x.toFixed(3)} ${start.y.toFixed(3)} ${start.z.toFixed(3)}`);
    w.t0 = Date.now();
    while (!w.died) {
      const settled = w.outAt !== null && Date.now() - w.outAt > 2000 && arena.body.reflexes.reacting === null;
      if (settled && !burningNow()) break;
      if (w.outAt === null && Date.now() - w.t0 > ms) break;
      if (w.lastLavaAt > 0 && Date.now() - w.lastLavaAt > 20000) break;
      await sleep(100);
    }
  } finally {
    w.stop();
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const p = bot.entity?.position;
  const alive = !w.died && bot.health > 0;
  const data = {
    start: start0,
    alive,
    out: alive && !inLavaNow(bot) && w.outAt !== null,
    lavaS: r1(w.lavaTicks / 20),
    outS: w.outAt === null ? null : r1((w.outAt - w.t0) / 1000),
    outHealth: w.outHealth === null ? null : r1(w.outHealth),
    burntS: w.lastLavaAt > 0 ? r1((Date.now() - w.lastLavaAt) / 1000) : null,
    lowest: r1(w.lowest),
    health: r1(alive ? bot.health : 0),
    placed: blocks0 - (alive ? inventoryCount(bot, "netherrack") + inventoryCount(bot, "basalt") : blocks0),
    at: p ? `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}` : null,
    ways: w.lines.filter((l) => / health \d+: /.test(l)).map((l) => l.replace(/^(\S+) at \(([^)]*)\), health (\d+): (\w+).*$/, "$1 $4@$2 h$3")),
    lines: w.lines
  };
  console.log(`MEASURE ${TAG} ${ARM} ${name} ${n} ${JSON.stringify(data)}`);
  return data;
}

for (let n = 1; n <= REPS; n++) {
  test(`sea ${ARM} ${n}: z17c-s3 let fall into the lava sea by the ledge: out the shortest way`, { skip: !ONLY.includes("sea"), timeout: 180_000 }, async () => {
    await patchPlace(SEA, SEA_PARK);
    await rep("sea", n, SEA_ENTRY, 19);
  });
  test(`sunk ${ARM} ${n}: z17c-s3 where its escape planned first, health 17`, { skip: !ONLY.includes("sunk"), timeout: 180_000 }, async () => {
    await patchPlace(SEA, SEA_PARK);
    await rep("sunk", n, SEA_SUNK, 17);
  });
  test(`deep ${ARM} ${n}: a pool three deep, its rim one over the lava: built up at the nearest wall`, { skip: !ONLY.includes("deep"), timeout: 180_000 }, async () => {
    await buildDeep();
    await toPlace({ x: DEEP.x + 0.5, y: DEEP.y + 2, z: DEEP.z + 4.5 });
    const d = await rep("deep", n, { x: DEEP.x + 0.5, y: DEEP.y + 1.5, z: DEEP.z + 0.5 }, 20);
    if (CHECK && ARM === "fix") assert.ok(d.outS !== null, JSON.stringify(d));
  });
  test(`foot ${ARM} ${n}: the same pool, at its floor beside the east wall`, { skip: !ONLY.includes("foot"), timeout: 180_000 }, async () => {
    await buildDeep();
    await toPlace({ x: DEEP.x + 0.5, y: DEEP.y + 2, z: DEEP.z + 4.5 });
    const d = await rep("foot", n, { x: DEEP.x + 2.6, y: DEEP.y - 2, z: DEEP.z + 0.5 }, 20);
    if (CHECK && ARM === "fix") assert.ok(d.outS !== null, JSON.stringify(d));
  });
  test(`level ${ARM} ${n}: a pool level with its floor: walked out, no block`, { skip: !ONLY.includes("level"), timeout: 180_000 }, async () => {
    await buildLevel();
    await toPlace({ x: LEVEL.x + 0.5, y: LEVEL.y + 1, z: LEVEL.z + 4.5 });
    const d = await rep("level", n, { x: LEVEL.x + 0.5, y: LEVEL.y + 1.5, z: LEVEL.z + 0.5 }, 20);
    if (CHECK && ARM === "fix") assert.ok(d.outS !== null && d.placed === 0, JSON.stringify(d));
  });
  test(`overhang ${ARM} ${n}: no wall under the near rim: out at the east wall`, { skip: !ONLY.includes("overhang"), timeout: 180_000 }, async () => {
    await buildOverhang();
    await toPlace({ x: OVERHANG.x + 0.5, y: OVERHANG.y + 2, z: OVERHANG.z + 4.5 });
    const d = await rep("overhang", n, { x: OVERHANG.x - 1.5, y: OVERHANG.y + 1.5, z: OVERHANG.z + 0.5 }, 20);
    if (CHECK && ARM === "fix") assert.ok(d.outS !== null, JSON.stringify(d));
  });
}
