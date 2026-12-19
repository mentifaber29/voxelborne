// Server tests of round 8k: a river z3a-s1 could not get across (2026-11-23, server 1, the line 71028ef): the model's
// goTo({x: -3268.5, z: 16476.5}, {timeoutMs: 260000}) from the desert north of it reached the river at
// (-3277, 62, 16229) at 4.98 min and bobbed there, y 62 to 63, until the goTo's own limit ended it at 8.04 min;
// then a goTo to the land 2 off got it out in 2 s. The place is the fixture 8k-z3a-river, read from a copy of
// server 1's region file r.-7.31.mca during the run (regionSite.ts) and laid in place again on the test's server
// (every pool server runs the seed mcagent-eval).
// The drills: at the captured river (spot: in the water at the run's spot; bank: on the north bank where the run was at
// 4.90 min; bank-blocks: the same with blocks carried; west: on the north bank 9 west of it), the run's goTo, across
// within 40 s; at built rivers (3 and 8 wide, 1, 2 and 4 deep, banks level and one high, seagrass on the bed, a current),
// empty-handed and with blocks, a goTo near and far, across in time ("built" runs them all); and two goTos with no
// way on that must end within their own limit ("limit": pit and walled).
// RIVER8K a comma list of the drills (all by default), RIVER8K_REPS (default 2) the reps, RIVER8K_LOG a directory for
// the per-tick samples (none by default).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { eyesInWater } from "./breathing";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const REPS = Number(process.env.RIVER8K_REPS ?? 2);
const ONLY = (process.env.RIVER8K ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const LOG_DIR = process.env.RIVER8K_LOG ?? "";
const SITE = "8k-z3a-river";

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("River8k");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await cmd("time set day").catch(() => undefined);
  await unloadSite(ow, readSite(SITE)).catch(() => undefined);
  await ow(`forceload remove ${B.x0 - 8} ${B.z0 - 8} ${B.x1 + 8} ${B.z1 + 8}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

type Kit = Array<[string, number]>;

async function kit(items: Kit): Promise<void> {
  const bot = arena.bot;
  await cmd("execute at {bot} run kill @e[type=item,distance=..24]").catch(() => undefined);
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => items.every(([item]) => inventoryCount(bot, item) >= Math.min(64, n(item, items))), "the kit", 8000);
}
const n = (item: string, items: Kit): number => items.filter(([i]) => i === item).reduce((s, [, k]) => s + k, 0);

async function fresh(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await sleep(300);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
}

/** The run's spot in the river (the bot's position from 4.98 to 8.04 min). */
const SPOT = { x: -3276.5, y: 62, z: 16229.5 };
/** The run's goTo target: 480 south of where the program began. */
const FAR = { x: -3268.5, z: 16476.5 };

let laid = false;
async function layPlace(): Promise<void> {
  const bot = arena.bot;
  const site = readSite(SITE);
  if (laid) return;
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} ${SPOT.x} ${site.kept.y1 + 20} ${SPOT.z}`);
  await eventually(() => Math.hypot(bot.entity.position.x - SPOT.x, bot.entity.position.z - SPOT.z) < 1 && !!bot.blockAt(new Vec3(SPOT.x, 60, SPOT.z + 30)), "the bot over the place, its chunks in", 30000);
  await sleep(1500);
  await laySite(ow, site);
  laid = true;
}

async function placeBot(at: { x: number; y: number; z: number }): Promise<void> {
  const bot = arena.bot;
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} 0 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 1.5, "the bot at its start", 10000);
  await cmd("effect clear {bot} minecraft:slow_falling");
  for (const type of ["item", "drowned", "zombie", "skeleton", "creeper", "spider", "squid", "glow_squid", "salmon", "cod"]) await ow(`kill @e[type=${type},x=${at.x},y=${at.y},z=${at.z},distance=..48]`).catch(() => undefined);
  await sleep(1000);
}

interface Watched {
  alive: boolean;
  at: Vec3;
  program: string;
  value: unknown;
  seconds: number;
  lines: string[];
}

/** The reflexes on and `program` run, `ms` long or until its end: what happened, the samples to LOG_DIR. */
async function watch(label: string, ms: number, program: string, until?: () => boolean): Promise<Watched> {
  const bot = arena.bot;
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  bot.once("death", onDeath);
  const samples: string[] = [];
  const t0 = Date.now();
  const stamp = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const onPath = (r: { status?: string; path?: Array<{ x: number; y: number; z: number }> }): void => {
    const p = r.path ?? [];
    samples.push(`${stamp()} path_update ${r.status} ${p.length}: ${p.slice(0, 6).map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)},${q.z.toFixed(1)}`).join(" ")}${p.length > 6 ? ` .. ${p.slice(-1).map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)},${q.z.toFixed(1)}`)}` : ""}`);
  };
  const onEvent = (name: string) => (...a: unknown[]): void => {
    samples.push(`${stamp()} ${name} ${a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ").slice(0, 300)}`);
  };
  const events = ["staged_walk", "idle_replan", "wedged_replan", "tower_replan", "path_reset", "goal_reached", "path_stop", "partial_walked", "recentre_kept", "step_held", "onto_its_block"];
  const handlers = events.map((e) => [e, onEvent(e)] as const);
  bot.on("path_update" as never, onPath as never);
  for (const [e, h] of handlers) bot.on(e as never, h as never);
  const cursor = arena.body.events.cursor();
  let outcome = "running";
  let value: unknown = null;
  let ended = false;
  let reached = "";
  try {
    arena.body.reflexes.start();
    const run = arena.body.runProgram(program, { timeoutMs: ms }).then(
      (r) => {
        outcome = `${r.status}${r.error ? `: ${JSON.stringify(r.error).slice(0, 600)}` : ""}`;
        value = (r as { value?: unknown }).value ?? null;
        ended = true;
      },
      (e: unknown) => {
        outcome = `threw: ${String(e)}`;
        ended = true;
      }
    );
    while (Date.now() - t0 < ms + 5000 && !died && !ended) {
      if (until && !reached && until()) {
        reached = stamp();
        samples.push(`${reached} reached: the drill's point`);
        break;
      }
      if (LOG_DIR) {
        const p = bot.entity.position;
        const v = bot.entity.velocity;
        const c = bot.controlState;
        const keys = (["forward", "back", "jump", "sneak", "sprint"] as const).filter((k) => c[k]).map((k) => k[0]).join("") || "-";
        const feet = bot.blockAt(p.floored())?.name ?? "?";
        samples.push(`${stamp()} ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} v ${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)} ${bot.entity.onGround ? "g" : "a"}${(bot.entity as unknown as { isInWater?: boolean }).isInWater ? "W" : ""} feet:${feet} eyes:${eyesInWater(bot) ? "W" : "air"} keys:${keys} yaw:${bot.entity.yaw.toFixed(2)} moving:${bot.pathfinder.isMoving() ? 1 : 0}`);
      }
      await sleep(100);
    }
    if (!ended) arena.body.interrupt("the drill's time is up");
    await Promise.race([run, sleep(8000)]);
  } finally {
    bot.removeListener("death", onDeath);
    bot.removeListener("path_update" as never, onPath as never);
    for (const [e, h] of handlers) bot.removeListener(e as never, h as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 300)}`] : []));
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${label}.txt`), [`program ${outcome}`, `value ${JSON.stringify(value)}`, ...lines, "", ...samples].join("\n"));
  }
  return { alive: !died, at: bot.entity.position.clone(), program: reached ? `reached the point after ${reached} s (${outcome})` : outcome, value, seconds: reached ? Number(reached) : Math.round((Date.now() - t0) / 100) / 10, lines };
}

function report(t: TestContext, label: string, o: Watched): void {
  const p = o.at;
  t.diagnostic(`${label}: ${o.alive ? "alive" : "DEAD"}, at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}) after ${o.seconds} s; program ${o.program}; value ${JSON.stringify(o.value)?.slice(0, 400)}; ${o.lines.join(" | ") || "no reflex"}`);
}


/** South of the river and its island, on the far bank. */
const ACROSS_Z = 16250;
const across = (): boolean => arena.bot.entity.position.z >= ACROSS_Z && !!arena.bot.entity.onGround;

/** The model's program of 3.71 min, its target the run's (480 south of the run's start). */
const FAR_GOTO = (timeoutMs: number): string => `const r = await mc.goTo({x: ${FAR.x}, z: ${FAR.z}}, {timeoutMs: ${timeoutMs}}).catch(e => String(e.message || e).slice(0, 400));
return {r, pos: mc.observe().position};`;

/** What the bot carries in a drill: nothing (the run's), or blocks a bridge could be built of. */
const KITS: Record<string, Kit> = { empty: [], blocks: [["cobblestone", 64], ["dirt", 64]] };

/** A drill at the captured river: the bot set at `start` with the kit, the run's goTo; across within `withinS`. */
async function capturedDrill(t: TestContext, label: string, start: { x: number; y: number; z: number }, kitName: keyof typeof KITS, withinS = 40): Promise<void> {
  await fresh();
  await layPlace();
  const outcomes: Watched[] = [];
  for (let rep = 0; rep < REPS; rep++) {
    await fresh();
    await kit(KITS[kitName]);
    await placeBot(start);
    const o = await watch(`${label}-${rep + 1}`, 60000, FAR_GOTO(60000), across);
    report(t, `rep ${rep + 1}`, o);
    outcomes.push(o);
  }
  for (const o of outcomes) {
    assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
    assert.ok(o.at.z >= ACROSS_Z && o.seconds <= withinS, `across the river within ${withinS} s (z ${o.at.z.toFixed(1)}, ${o.seconds} s): ${o.program}`);
  }
}

// Built rivers: a platform of stone in the sky east of the arena (over any terrain, nothing to fall into it), walled
// round with barrier 6 high (no walk off its edge, the river's ends closed), a river along x across it, the walk across
// along z. The ground's top at y 230 (the feet at 231); the water's top cell at 230 (level banks: its surface flush
// with the ground, as the captured river's) or the banks one higher (their top at 231, the feet at 232).
const B = { x0: 8380, x1: 8420, z0: 8170, z1: 8270, y: 230 };
const RIVER_Z = 8200;
const WALK_X = 8392;

interface RiverShape {
  width: number;
  depth: number;
  /** The banks' top over the water's top cell: 0 level, 1 one high. */
  bank: 0 | 1;
  /** Seagrass on the whole bed, tall seagrass on every third stripe along it. */
  plants?: boolean;
  /** Sources only across the river 3 and 4 west of the walk's crossing (x WALK_X): the water flows out from them, past it. */
  flowing?: boolean;
}

let platformLaid = false;
async function fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const out = await ow(`fill ${x0} ${y0} ${z0} ${x1} ${y1} ${z1} ${block}`);
    if (!/not loaded/i.test(out)) return;
    await sleep(200);
  }
}

async function layRiver(r: RiverShape): Promise<void> {
  const bot = arena.bot;
  // The bot over the platform first (a drill before may have left it in what is laid now).
  await cmd("effect give {bot} minecraft:slow_falling 30 0 true");
  if (platformLaid) await ow(`tp {bot} ${WALK_X + 0.5} ${B.y + 4} ${RIVER_Z - 6.5}`);
  if (!platformLaid) {
    await ow(`forceload add ${B.x0 - 8} ${B.z0 - 8} ${B.x1 + 8} ${B.z1 + 8}`);
    await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
    await ow(`tp {bot} ${WALK_X + 0.5} ${B.y + 20} ${RIVER_Z - 6.5}`);
    await eventually(() => !!bot.blockAt(new Vec3(WALK_X, B.y, RIVER_Z + 40)) && !!bot.blockAt(new Vec3(WALK_X, B.y, B.z0)), "the platform's chunks in", 30000);
    platformLaid = true;
  }
  // The air over it first, then the ground (the water of the drill before gone with it), then the river; the walls.
  for (let z = B.z0; z <= B.z1; z += 25) await fill(B.x0, B.y + 1, z, B.x1, B.y + 8, Math.min(B.z1, z + 24), "air");
  for (const [x0, z0, x1, z1] of [[B.x0 - 1, B.z0 - 1, B.x1 + 1, B.z0 - 1], [B.x0 - 1, B.z1 + 1, B.x1 + 1, B.z1 + 1], [B.x0 - 1, B.z0, B.x0 - 1, B.z1], [B.x1 + 1, B.z0, B.x1 + 1, B.z1]]) await fill(x0, B.y - 4, z0, x1, B.y + 6, z1, "barrier");
  for (let z = B.z0; z <= B.z1; z += 25) await fill(B.x0, B.y - 4, z, B.x1, B.y - 1, Math.min(B.z1, z + 24), "stone");
  for (let z = B.z0; z <= B.z1; z += 25) await fill(B.x0, B.y, z, B.x1, B.y, Math.min(B.z1, z + 24), "grass_block");
  if (r.bank === 1) for (let z = B.z0; z <= B.z1; z += 25) await fill(B.x0, B.y + 1, z, B.x1, B.y + 1, Math.min(B.z1, z + 24), "grass_block");
  const z1 = RIVER_Z + r.width - 1;
  const bed = B.y - r.depth;
  // The channel cut down through the banks (one high: their top layer too); its ends the platform's own.
  await fill(B.x0, bed + 1, RIVER_Z, B.x1, B.y + r.bank, z1, "air");
  // A flowing river: sources across it 3 and 4 west of the crossing only, the rest flows out from them (7 on, level by level).
  if (r.flowing) await fill(WALK_X - 4, bed + 1, RIVER_Z, WALK_X - 3, B.y, z1, "water");
  else await fill(B.x0, bed + 1, RIVER_Z, B.x1, B.y, z1, "water");
  if (r.plants && !r.flowing) {
    await fill(B.x0, bed + 1, RIVER_Z, B.x1, bed + 1, z1, "seagrass replace water");
    if (r.depth >= 2) {
      for (let x = B.x0; x <= B.x1; x += 3) {
        await fill(x, bed + 1, RIVER_Z, x, bed + 1, z1, "tall_seagrass[half=lower]");
        await fill(x, bed + 2, RIVER_Z, x, bed + 2, z1, "tall_seagrass[half=upper]");
      }
    }
  }
  await sleep(r.flowing ? 4000 : 1000);
  for (const type of ["item", "drowned", "squid", "salmon", "cod", "glow_squid"]) await ow(`kill @e[type=${type},x=${WALK_X},y=${B.y},z=${RIVER_Z},distance=..64]`).catch(() => undefined);
}

const shapeName = (r: RiverShape): string => `w${r.width}-d${r.depth}-${r.bank ? "high" : "level"}${r.plants ? "-plants" : ""}${r.flowing ? "-flowing" : ""}`;

/**
 * A drill at a built river: the bot on its north bank 4 off the water with the kit, a goTo({x, z}) south: near (5 past
 * the far bank) or far (45 past it: the walk planned in stages, as the run's far target's); across, on the
 * far bank's ground, within `withinS`.
 */
async function builtDrill(t: TestContext, r: RiverShape, kitName: keyof typeof KITS, target: "near" | "far", withinS: number): Promise<void> {
  const label = `${shapeName(r)}-${kitName}-${target}`;
  const outcomes: Watched[] = [];
  const farBank = RIVER_Z + r.width;
  // Far: 45 past the far bank, inside the platform's walls (a goal beyond them has no way, and the plan's search ends
  // "no path" once it has looked at all of the platform): a walk planned in stages (over 24).
  const goZ = target === "near" ? farBank + 5.5 : farBank + 45.5;
  const over = (): boolean => arena.bot.entity.position.z >= farBank + 0.5 && !!arena.bot.entity.onGround;
  for (let rep = 0; rep < REPS; rep++) {
    await fresh();
    await layRiver(r);
    await kit(KITS[kitName]);
    await placeBot({ x: WALK_X + 0.5, y: B.y + 1 + r.bank, z: RIVER_Z - 4.5 });
    const program = `const r = await mc.goTo({x: ${WALK_X + 0.5}, z: ${goZ}}, {timeoutMs: 60000}).catch(e => String(e.message || e).slice(0, 400));
return {r, pos: mc.observe().position};`;
    const o = await watch(`${label}-${rep + 1}`, 60000, program, over);
    report(t, `rep ${rep + 1}`, o);
    outcomes.push(o);
  }
  for (const o of outcomes) {
    assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
    assert.ok(o.at.z >= farBank + 0.5 && o.seconds <= withinS, `across the river (${label}) within ${withinS} s (z ${o.at.z.toFixed(1)}, far bank from ${farBank}, ${o.seconds} s): ${o.program}`);
  }
}

describe("8k: the river z3a-s1 could not get across", () => {
  test("spot: from the run's spot in the river, empty-handed, the run's goTo south: across the river within 40 s", { skip: !want("spot") }, async (t) => {
    await capturedDrill(t, "spot", SPOT, "empty");
  });

  test("bank: from the north bank before the river (the run's 4.90 min), empty-handed, the run's goTo south: across within 40 s", { skip: !want("bank") }, async (t) => {
    await capturedDrill(t, "bank", { x: -3273.5, y: 69, z: 16222.5 }, "empty");
  });

  test("bank-blocks: the same with 64 cobblestone and 64 dirt carried: across within 40 s", { skip: !want("bank-blocks") }, async (t) => {
    await capturedDrill(t, "bank-blocks", { x: -3273.5, y: 69, z: 16222.5 }, "blocks");
  });

  test("west: from the north bank 9 west of the run's way, empty-handed: across within 40 s", { skip: !want("west") }, async (t) => {
    await capturedDrill(t, "west", { x: -3282.5, y: 68, z: 16222.5 }, "empty");
  });
});

/** The built rivers: [shape, kit, target, seconds]. */
const BUILT: Array<[RiverShape, keyof typeof KITS, "near" | "far", number]> = [
  [{ width: 3, depth: 1, bank: 0 }, "empty", "near", 20],
  [{ width: 3, depth: 2, bank: 0, plants: true }, "empty", "near", 20],
  [{ width: 3, depth: 2, bank: 1 }, "empty", "near", 25],
  [{ width: 8, depth: 1, bank: 0 }, "empty", "near", 25],
  [{ width: 8, depth: 2, bank: 0, plants: true }, "empty", "far", 35],
  [{ width: 8, depth: 2, bank: 0, plants: true }, "blocks", "far", 35],
  [{ width: 8, depth: 2, bank: 1 }, "empty", "far", 35],
  [{ width: 8, depth: 2, bank: 1 }, "blocks", "near", 35],
  [{ width: 8, depth: 1, bank: 0, flowing: true }, "empty", "far", 35],
  [{ width: 3, depth: 2, bank: 1, flowing: true }, "empty", "near", 25],
  // The captured river's depth (3 to 5 there, tall seagrass on its bed) with no way round it (the platform's walls):
  // at the captured place the fix's walk from the bank goes round the river's west end, beyond the fixture. 8 across
  // with level banks is goTo's swim (SWIM_ACROSS_FROM); 6 across, or from a bank one high, the pathfinder's walk.
  [{ width: 8, depth: 4, bank: 0, plants: true }, "empty", "far", 35],
  [{ width: 8, depth: 4, bank: 0, plants: true }, "empty", "near", 35],
  [{ width: 6, depth: 4, bank: 0, plants: true }, "empty", "far", 35],
  [{ width: 6, depth: 4, bank: 0, plants: true }, "empty", "near", 35],
  [{ width: 8, depth: 4, bank: 1, plants: true }, "empty", "far", 35]
];

/**
 * The coordinator's review: out of deep water onto a bank one high, 45 on: "no path" or too slow on the line and with
 * this round alike (the record's Open: a reliable climb is a round of its own). Run and reported, not counted.
 */
const OPEN_ON_BOTH = new Map<string, string>([
  ["w8-d2-high-empty-far", "a bank one high from deep water: open on the line too (record, Open)"],
  ["w8-d4-high-plants-empty-far", "a bank one high from deep water: open on the line too (record, Open)"]
]);

describe("8k: built rivers, 3 and 8 wide, 1 and 2 deep, banks level and one high, plants, a current", () => {
  for (const [shape, kitName, target, within] of BUILT) {
    const name = `${shapeName(shape)}-${kitName}-${target}`;
    test(`${name}: from the north bank, goTo({x, z}) ${target === "near" ? "5 past the far bank" : "45 past it"}: across within ${within} s`, { skip: !want(name) && !want("built"), todo: OPEN_ON_BOTH.get(name) }, async (t) => {
      await builtDrill(t, shape, kitName, target, within);
    });
  }
});

// A goTo ends within its own time limit whatever the place does (the run's ended at its 260 s, after 3 minutes in the
// river with no progress noticed): two places with no way on, the limit 20 s; it ends by itself, ok or not, within 26 s.
describe("8k: a goTo ends within its time limit", () => {
  test("pit: afloat in a bedrock shaft 1 across, its rim 3 over the water: the goTo out ends within its limit", { skip: !want("pit") && !want("limit") }, async (t) => {
    await fresh();
    await layRiver({ width: 3, depth: 1, bank: 0 });
    const c = { x: WALK_X - 12, z: RIVER_Z - 14 };
    await fill(c.x - 1, B.y - 4, c.z - 1, c.x + 1, B.y + 3, c.z + 1, "bedrock");
    await fill(c.x, B.y - 3, c.z, c.x, B.y, c.z, "water");
    await fill(c.x, B.y + 1, c.z, c.x, B.y + 3, c.z, "air");
    await kit([]);
    await placeBot({ x: c.x + 0.5, y: B.y - 1, z: c.z + 0.5 });
    const o = await watch("pit-1", 40000, `const r = await mc.goTo({x: ${c.x + 0.5}, z: ${c.z + 40.5}}, {timeoutMs: 20000}).catch(e => String(e.message || e).slice(0, 400)); return {r, pos: mc.observe().position};`);
    report(t, "pit", o);
    assert.ok(o.alive, "alive");
    assert.ok(!/the program was (stopped|interrupted)/.test(o.program), `the goTo ended by itself: ${o.program}`);
    assert.ok(o.seconds <= 26, `within 26 s of its 20 s limit: ${o.program} after ${o.seconds} s`);
  });

  test("walled: across a lake 16 long to a shore walled 3 high with bedrock: the goTo ends within its limit", { skip: !want("walled") && !want("limit") }, async (t) => {
    await fresh();
    await layRiver({ width: 16, depth: 3, bank: 0 });
    const wallZ = RIVER_Z + 16;
    await fill(B.x0, B.y - 3, wallZ, B.x1, B.y + 3, wallZ, "bedrock");
    await kit([]);
    await placeBot({ x: WALK_X + 0.5, y: B.y + 1, z: RIVER_Z - 2.5 });
    const o = await watch("walled-1", 40000, `const r = await mc.goTo({x: ${WALK_X + 0.5}, z: ${wallZ + 10.5}}, {timeoutMs: 20000}).catch(e => String(e.message || e).slice(0, 400)); return {r, pos: mc.observe().position};`);
    report(t, "walled", o);
    await fill(B.x0, B.y - 3, wallZ, B.x1, B.y + 3, wallZ, "air");
    assert.ok(o.alive, "alive");
    assert.ok(!/the program was (stopped|interrupted)/.test(o.program), `the goTo ended by itself: ${o.program}`);
    assert.ok(o.seconds <= 26, `within 26 s of its 20 s limit: ${o.program} after ${o.seconds} s`);
  });
});
