// Server tests of round 6m: z1g's stream gully (fixtures/sites/6m-z1g-basin.json.gz, the place as the
// run left it, laid in place again: every pool server runs the seed mcagent-eval, so the world's own
// stream above the box feeds its water), and places built by command for the way out of a pool onto a
// bank one high and two high.
//
// What the round found there: mc.pillar(8) placed 5 blocks under the feet in the falls (no player can
// pillar in water); a goTo whose goal took a cell in the stream ended "ok" with the feet in its current,
// and the current alone (no key held, no reflex) carried the bot down the slope; and from deep water
// beside a bank the walk has no move out (the pathfinder jumps from a floor only), while the swim to a
// target up the bank has none either (its plan goes through water and along level ground only).
// WATER6M_REPS (default 2) sets the reps of the walks, WATER6M a comma list of the tests to run.
import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { ActionError } from "./errors";
import { inventoryCount } from "./items";
import { holdsWater } from "./breathing";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, siteCells, unloadSite } from "./testing/siteFixture";

const REPS = Number(process.env.WATER6M_REPS ?? 2);
const ONLY = (process.env.WATER6M ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

const SITE = readSite("6m-z1g-basin");
type Cell = [number, number, number, string];
/** The bot's blocks from 1916 s on, gone again: the place at about 1830 s ((-1988, 129, -11203) was short grass). */
const AFTER_1916: Cell[] = [
  [-1987, 128, -11203, "air"],
  [-1988, 129, -11203, "short_grass"],
  [-1985, 125, -11201, "air"],
  [-1984, 125, -11201, "air"],
  [-1985, 126, -11202, "air"],
  [-1985, 127, -11202, "air"],
  [-1985, 127, -11201, "air"],
  [-1984, 127, -11202, "air"]
];
/** And its blocks from before: the pillar of 1570 s, the sixth block, the three at y 126 (1642, 1684 s). The place at 1560 s. */
const BEFORE_THE_PILLAR: Cell[] = [
  ...AFTER_1916,
  [-1984, 120, -11199, "air"],
  [-1984, 121, -11200, "air"],
  [-1984, 122, -11200, "air"],
  [-1984, 123, -11200, "air"],
  [-1984, 124, -11201, "air"],
  [-1983, 123, -11201, "air"],
  [-1986, 126, -11200, "air"],
  [-1985, 126, -11200, "air"],
  [-1984, 126, -11200, "air"]
];
/** Where the bot was: the seat on the pillar's top, the foot of the falls before it. */
const SEAT: Vec3Like = { x: -1983.5, y: 125, z: -11200.5 };
const FOOT: Vec3Like = { x: -1983.6, y: 120, z: -11198.7 };
// old4 (docs/phases/old4.md): the kit as a bot carries it since three owner's rules younger than 6m (2026-11-21). 4 oak logs,
// the "some wood" a bot keeps once its stone pickaxe stands (20f3, the owner's word of 2026-12-04, legLogs.ts LEG_LOGS: 4
// logs' worth in the overworld in every task): with none the leg_logs chore took the walk from the seat over for a cherry
// tree 30 off (red on every line since 20f3), not the case of 6m's walk. And the spare pickaxe (7p, the owner's word of
// 2026-11-22, earlyGear.ts: two pickaxes of stone or better always carried): with one the early gear made the spare of the
// logs at once, and leg_logs then went for the tree all the same. And a sword (16i, the owner's "Yes, make a sword" of
// 2026-12-01, rearm.ts make_sword: an axe and no sword carried, a sword made in the next quiet moment): with the axe alone
// the sword was made of the logs, and leg_logs went for the tree again.
const KIT: Array<[string, number]> = [["stone_pickaxe", 2], ["stone_sword", 1], ["stone_axe", 1], ["stone_shovel", 1], ["cobblestone", 32], ["dirt", 8], ["cooked_beef", 8], ["oak_log", 4]];

before(async () => {
  arena = await openArena("WaterBot6m");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await unloadSite(ow, SITE).catch(() => undefined);
  await ow(`forceload remove ${B.x - 20} ${B.z - 12} ${B.x + 12} ${B.z + 12}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Water in a cell the box (0.6 wide) touches from the feet to the head, or under the feet (as swim.ts boxInWater; its own here, so that the line's code runs this file too). */
function wet(): boolean {
  const p = arena.bot.entity.position;
  for (const x of new Set([Math.floor(p.x - 0.299), Math.floor(p.x + 0.299)])) {
    for (const z of new Set([Math.floor(p.z - 0.299), Math.floor(p.z + 0.299)])) {
      for (let y = Math.floor(p.y) - 1; y <= Math.floor(p.y + 1.79); y++) if (holdsWater(arena.bot.blockAt(new Vec3(x, y, z)))) return true;
    }
  }
  return false;
}
const at = (): string => {
  const p = arena.bot.entity.position;
  return `(${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`;
};

async function kit(items: Array<[string, number]>): Promise<void> {
  await cmd("clear {bot}");
  await eventually(() => arena.bot.inventory.items().length === 0, "empty inventory");
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => items.every(([item, n]) => inventoryCount(arena.bot, item) >= Math.min(n, 64)), "the kit", 8000);
}

/** Full health, food and air, the kit given, the reflexes off: hovering over the place (slow falling), out of the water. */
async function ready(over: Vec3Like): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await cmd("time set day");
  await cmd("weather clear");
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:slow_falling 30 0 true");
  await ow(`tp {bot} ${over.x} ${over.y} ${over.z}`);
  await eventually(() => Math.hypot(arena.bot.entity.position.x - over.x, arena.bot.entity.position.z - over.z) < 1, "the bot over the place", 30000);
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
  await kit(KIT);
  await eventually(() => arena.bot.health >= 20 && arena.bot.food >= 20 && (arena.bot.oxygenLevel ?? 20) >= 20, "full health, food and air", 15000);
  for (const type of ["item", "drowned", "zombie", "skeleton", "creeper", "spider", "witch", "squid", "glow_squid", "cod", "salmon", "tropical_fish"]) await cmd(`execute at {bot} run kill @e[type=${type},distance=..64]`).catch(() => undefined);
}

/** The bot at `p` exactly (from the air over it: no time in the water before), the effects cleared. */
async function putAt(p: Vec3Like): Promise<void> {
  await ow(`tp {bot} ${p.x} ${p.y} ${p.z}`);
  await eventually(() => Math.hypot(arena.bot.entity.position.x - p.x, arena.bot.entity.position.z - p.z) < 0.4 && Math.abs(arena.bot.entity.position.y - p.y) < 0.6, "the bot at its place", 10000);
  await cmd("effect clear {bot}");
}

let laid = false;
/**
 * The gully as at `cells`: laid in place the first time (the bot over it, its chunks in), after that the
 * cells the bot or a test changed set back (by the client's view of the box against the fixture; the
 * water left to the stream). Then the water's few seconds to settle.
 */
async function gully(cells: Cell[]): Promise<void> {
  const special = new Map(cells.map(([x, y, z, s]) => [`${x},${y},${z}`, s]));
  if (!laid) {
    await ready({ x: -1984.5, y: 145, z: -11200.5 });
    await eventually(() => !!arena.bot.blockAt(new Vec3(SITE.kept.x0, SITE.kept.y0, SITE.kept.z0)) && !!arena.bot.blockAt(new Vec3(SITE.kept.x1, SITE.kept.y0, SITE.kept.z1)), "the box's chunks", 60000);
    await sleep(2000);
    await laySite(ow, SITE);
    laid = true;
  }
  const liquidOrAir = (name: string): boolean => /^(water|air|cave_air)$/.test(name);
  for (const { p, state } of siteCells(SITE)) {
    const target = special.get(`${p.x},${p.y},${p.z}`) ?? state;
    const name = target.replace(/^minecraft:/, "").replace(/\[.*$/, "");
    const have = arena.bot.blockAt(p);
    if (!have || have.name === name || (liquidOrAir(name) && liquidOrAir(have.name))) continue;
    await ow(`setblock ${p.x} ${p.y} ${p.z} ${liquidOrAir(name) ? "minecraft:air" : target.startsWith("minecraft:") ? target : `minecraft:${target}`}`);
  }
  await sleep(6000);
}

function waterInBox(): number {
  let n = 0;
  const K = SITE.kept;
  for (let x = K.x0; x <= K.x1; x++) for (let y = K.y0; y <= K.y1; y++) for (let z = K.z0; z <= K.z1; z++) if (arena.bot.blockAt(new Vec3(x, y, z))?.name === "water") n++;
  return n;
}

interface Walked {
  text: string;
  ok: boolean;
  wetAtEnd: boolean;
  /** How far the bot went in the 10 s after the goTo (the reflexes on, no program). */
  drift: number;
  wetLater: boolean;
  seconds: number;
}

/** A goTo with the reflexes on, as in a program; then 10 s with the reflexes on and nothing else. */
async function walk(target: Vec3Like, range = 1): Promise<Walked> {
  const t0 = Date.now();
  const cursor = arena.body.events.cursor();
  arena.body.reflexes.start();
  let text: string;
  let ok = false;
  try {
    const r = await arena.body.api().goTo(target, { range, timeoutMs: 90000 });
    text = `ok ${JSON.stringify(r)}`;
    ok = true;
  } catch (error) {
    text = error instanceof ActionError || error instanceof Error ? error.message : String(error);
  }
  const seconds = Math.round((Date.now() - t0) / 100) / 10;
  const end = arena.bot.entity.position.clone();
  const wetAtEnd = wet();
  await sleep(10000);
  const drift = Math.round(arena.bot.entity.position.distanceTo(end) * 10) / 10;
  const wetLater = wet();
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  arena.bot.clearControlStates();
  // old4: the reflexes' lines from the walk's start on (a reaction that took the walk over names itself).
  const reactions = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 200)}`] : []));
  return { text: `${text.slice(0, 500)}${reactions.length > 0 ? `; reactions: ${reactions.join(" | ")}` : ""}`, ok, wetAtEnd, drift, wetLater, seconds };
}

function report(t: TestContext, rep: number, w: Walked): void {
  t.diagnostic(`rep ${rep + 1}: ${w.ok ? "OK" : "FAILED"} in ${w.seconds} s, ${w.wetAtEnd ? "IN WATER" : "dry"} at the end, then ${w.drift} moved in 10 s, ${w.wetLater ? "IN WATER" : "dry"}, at ${at()}: ${w.text}`);
}

describe("6m: z1g's gully laid in place", () => {
  test("the stream keeps running: the box's water fed from above it, as on the run's server", { skip: !want("stream") }, async (t) => {
    await gully(AFTER_1916);
    const first = waterInBox();
    await sleep(20000);
    const later = waterInBox();
    t.diagnostic(`water in the box (the client's view): ${first}, 20 s later ${later}; the fixture had 786`);
    assert.ok(first >= 700 && later >= first * 0.9, `${first} then ${later}`);
    // The falls by the seat: water from y 121 to 125.
    for (let y = 121; y <= 125; y++) assert.ok(holdsWater(arena.bot.blockAt(new Vec3(-1983, y, -11200))), `water at (-1983, ${y}, -11200)`);
  });

  test("mc.pillar(8) at the foot of the falls, as at 1570 s: refused, the feet in water; no block placed", { skip: !want("pillar") }, async (t) => {
    await gully(BEFORE_THE_PILLAR);
    await ready({ x: FOOT.x, y: 140, z: FOOT.z });
    await putAt(FOOT);
    await sleep(500);
    const before = inventoryCount(arena.bot, "cobblestone");
    const r = await arena.body.runProgram("return await mc.pillar(8);", { timeoutMs: 30000 });
    const placed = before - inventoryCount(arena.bot, "cobblestone");
    t.diagnostic(`${r.status}: ${JSON.stringify(r.error ?? r.value).slice(0, 400)}; placed ${placed}, at ${at()}`);
    assert.equal(placed, 0, "no block placed under the feet in the water");
    assert.equal(r.error?.code, "cannot_place");
    assert.match(r.error?.message ?? "", /feet are in water/);
  });

  test("from the seat in the falls (1600 to 1830 s), goTo the land up the bank: there and dry, still there 10 s on", { skip: !want("seat") }, async (t) => {
    const outcomes: Walked[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await gully(AFTER_1916);
      await ready({ x: SEAT.x, y: 140, z: SEAT.z });
      await putAt(SEAT);
      const w = await walk({ x: -1992, y: 130, z: -11200 });
      report(t, rep, w);
      outcomes.push(w);
    }
    for (const w of outcomes) {
      assert.ok(w.ok, w.text);
      assert.ok(!w.wetAtEnd && !w.wetLater, "no water in or under the box");
      assert.ok(w.drift <= 0.5, `moved ${w.drift} after the goTo`);
    }
  });

  test("goTo up the stream to its bank, a goal that takes a cell in the current: off the water at the end, still there 10 s on", { skip: !want("stream-goal") }, async (t) => {
    const outcomes: Walked[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await gully(AFTER_1916);
      await ready({ x: SEAT.x, y: 140, z: SEAT.z });
      await putAt(SEAT);
      // The line: the walk up the stream bed ended "ok" at (-1993.2, 134.1, -11203.4), in the stream, and the
      // current alone carried the bot 10 blocks down it in 7 s (2 of 2, the reflexes off and on).
      const w = await walk({ x: -1995, y: 134, z: -11204 });
      report(t, rep, w);
      outcomes.push(w);
    }
    for (const w of outcomes) {
      assert.ok(w.ok, w.text);
      assert.ok(!w.wetAtEnd && !w.wetLater, "no water in or under the box");
      assert.ok(w.drift <= 0.5, `moved ${w.drift} after the goTo`);
    }
  });
});

/** Built places, at x 9180..9212, z 9788..9812 (no other test's ground). */
const B = { x: 9200, y: 100, z: 9800 };
const b = (dx: number, dy: number, dz: number): Vec3Like => ({ x: B.x + dx, y: B.y + dy, z: B.z + dz });
const fill = (lo: Vec3Like, hi: Vec3Like, block: string): Promise<string> => ow(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:${block}`);

/**
 * Stone up to y -1 (its top block; the ground's stand cells at 0); a pool x 0..4, z 0..4 dug 3 deep and
 * full to the brim (water at -3..-1: its bank one high); west of it, past a strip of flat ground at x -1
 * and -2, a stair rising one a block from x -3 to -6 and flat from there to -10, its top at 3 (stand 4).
 * With `ring`, dirt at y 0 round the pool: the bank two high all round.
 */
async function poolSite(ring: boolean): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await ready({ x: B.x + 2.5, y: B.y + 12, z: B.z + 2.5 });
  await eventually(() => !!arena.bot.blockAt(new Vec3(B.x - 18, B.y, B.z - 10)) && !!arena.bot.blockAt(new Vec3(B.x + 10, B.y, B.z + 10)), "the built place's chunks", 30000);
  await ow(`forceload add ${B.x - 20} ${B.z - 12} ${B.x + 12} ${B.z + 12}`);
  await fill(b(-18, -10, -10), b(10, -1, 10), "stone");
  await fill(b(-18, 0, -10), b(10, 12, 10), "air");
  await fill(b(0, -3, 0), b(4, -1, 4), "water");
  for (let k = 1; k <= 4; k++) await fill(b(-2 - k, 0, -4), b(-2 - k, k - 1, 8), "stone");
  await fill(b(-10, 0, -4), b(-7, 3, 8), "stone");
  if (ring) {
    await fill(b(-1, 0, -1), b(5, 0, 5), "dirt");
    await fill(b(0, 0, 0), b(4, 0, 4), "air");
  }
  await sleep(1500);
}

describe("6m: built places: out of a pool onto its bank, then up a stair", () => {
  for (const ring of [false, true]) {
    test(`a pool 3 deep, its bank ${ring ? "two high all round (dirt on the stone): a step dug into it," : "one high: up over it"} and the walk on up the stair to the target 4 up`, { skip: !want(ring ? "pool-high" : "pool") }, async (t) => {
      const outcomes: Walked[] = [];
      for (let rep = 0; rep < REPS; rep++) {
        await poolSite(ring);
        // Floating in the pool's middle.
        await putAt({ x: B.x + 2.5, y: B.y - 2, z: B.z + 2.5 });
        await sleep(1000);
        const w = await walk({ x: B.x - 7.5, y: B.y + 4, z: B.z + 2.5 });
        report(t, rep, w);
        outcomes.push(w);
      }
      for (const w of outcomes) {
        assert.ok(w.ok, w.text);
        // 7m: a carried block set as a step in the water (cobblestone here) comes before the dug step.
        assert.match(w.text, ring ? /(dug a step into the bank|in the water against the bank as a step).*out of the water onto dry ground/ : /out of the water onto dry ground/);
        assert.ok(!w.wetAtEnd && !w.wetLater, "no water in or under the box");
      }
    });
  }
});
