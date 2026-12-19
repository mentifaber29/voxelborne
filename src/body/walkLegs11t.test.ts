// Round 11t (docs/phases/11t.md): the walk in legs (walkLegs.ts) without a server: the straight way (over the floor as it
// goes, a bridge over lava only, never over a dry drop, no further than the goal's line), the leg's ground (on the floor
// under a height, not at it; under the Nether's roof), what vanilla forbids of a goal, which failures the legs are for, the
// flow (a walk that succeeds is not touched; a reflex's walk and other failures as before), z11c-s2's place read from the
// fixture, and 11t's patch kept with its verdict (warpedForest.ts) and a forest set aside after a walk that got nowhere.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { setCagePhase } from "./cagePhase";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";
import { findBlocksFast } from "./findBlocks";
import { VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, siteLookup } from "./testing/siteFixture";
import { siteBot, siteWorld } from "./testing/siteWorld";
import { GROUND_DOWN, LEG_BRIDGE_MAX, goalForbidden, groundIn, legTarget, legsFor, legsUnderWay, straightWay, walkInLegs, type Lookup } from "./walkLegs";
import { FOREST_SPAN, SET_ASIDE_MS, forestSetAside, judgeForestHere, judgedNear, leftForestAt, nearestToHunt, noteWarped, resetWarpedForest, setAside, sightingsToHunt, warpedSightings } from "./warpedForest";

type Cell = { name: string; boundingBox: string };
const AIR: Cell = { name: "air", boundingBox: "empty" };
const block = (name: string): Cell => ({ name, boundingBox: name === "lava" || name === "water" || name === "fire" ? "empty" : "block" });

/** A world of rules: `at` gives the cell's block name (or null for air); outside x -20..120 nothing loaded. */
function world(at: (x: number, y: number, z: number) => string | null): Lookup {
  return (p) => {
    if (p.x < -20 || p.x > 120 || p.y < 0 || p.y > 130) return null;
    const n = at(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z));
    return n ? block(n) : AIR;
  };
}

const E = new Vec3(1, 0, 0);
const FEET = new Vec3(0, 64, 0);

test("11t straight way: a lava channel at the floor's level is bridged into (its three cells), to the floor after it", () => {
  const w = world((x, y) => (y === 63 ? (x >= 2 && x <= 4 ? "lava" : "stone") : y < 63 ? null : null));
  const way = straightWay(w, FEET, E, 8, LEG_BRIDGE_MAX);
  assert.equal(way.kind, "bridge");
  if (way.kind !== "bridge") return;
  assert.deepEqual([way.gap.shore.x, way.gap.shore.y, way.gap.length, way.gap.far.x], [1, 64, 3, 5]);
});

test("11t straight way: no bridge from a floor lower than the lava's top beside it (soul sand at the lava sea's level: fix6 siteG 2 burned at its first block's edge)", () => {
  const soul: Cell & { shapes: number[][] } = { name: "soul_sand", boundingBox: "block", shapes: [[0, 0, 0, 1, 0.875, 1]] };
  const lookup: Lookup = (p) => {
    if (p.x < -20 || p.x > 120 || p.y < 0 || p.y > 130) return null;
    if (p.y === 63) return p.x <= 1 ? (soul as never) : block("lava");
    if (p.y < 63) return block("netherrack");
    return AIR;
  };
  const way = straightWay(lookup, FEET, E, 8, LEG_BRIDGE_MAX);
  assert.equal(way.kind, "refused");
  if (way.kind === "refused") assert.match(way.why, /lower than the lava's top beside it/);
  // The same on a full block: the channel's bridge (its lava 0.111 under the feet).
  const stone: Lookup = (p) => (p.y === 63 ? (p.x <= 1 ? block("stone") : block("lava")) : p.y < 63 ? block("netherrack") : p.x < -20 || p.x > 120 || p.y > 130 ? null : AIR);
  assert.equal(straightWay(stone, FEET, E, 8, LEG_BRIDGE_MAX).kind, "bridge");
});

test("11t straight way: a gap with the lava sea far under it is bridged (lava under, at any depth); the bridge ends on the floor after it", () => {
  const w = world((x, y) => (y === 63 && (x <= 1 || x >= 6) ? "netherrack" : y === 30 ? "lava" : null));
  const way = straightWay(w, FEET, E, 20, LEG_BRIDGE_MAX);
  assert.equal(way.kind, "bridge");
  if (way.kind !== "bridge") return;
  assert.deepEqual([way.gap.shore.x, way.gap.length, way.gap.far.x], [1, 4, 6]);
});

test("11t straight way: a drop to dry ground is no bridge (from a height the way is down): walked to its rim, or refused there", () => {
  const w = world((x, y) => (y === 63 && (x <= 1 || x >= 6) ? "stone" : y === 40 ? "stone" : null));
  const way = straightWay(w, FEET, E, 20, LEG_BRIDGE_MAX);
  assert.equal(way.kind, "walk");
  if (way.kind === "walk") {
    assert.equal(way.to.x, 1);
    assert.match(way.why, /a drop of 23 to dry ground .*down, not a bridge/);
  }
  const rim = straightWay(w, new Vec3(1, 64, 0), E, 20, LEG_BRIDGE_MAX);
  assert.equal(rim.kind, "refused");
});

test("11t straight way: it follows the floor (a step up, steps down) and bridges from the lower floor; a wall of bedrock is named as vanilla's", () => {
  // Down 2 at x 3 (its floor at 61), the lava sea's gap at x 6 to 8 at that level.
  const w = world((x, y) => {
    if (x <= 2 && y === 63) return "stone";
    if (x >= 3 && x <= 5 && y === 61) return "stone";
    if (x >= 9 && y === 61) return "stone";
    if (y === 30) return "lava";
    return null;
  });
  const way = straightWay(w, FEET, E, 20, LEG_BRIDGE_MAX);
  assert.equal(way.kind, "bridge");
  if (way.kind === "bridge") assert.deepEqual([way.gap.shore.x, way.gap.shore.y, way.gap.length, way.gap.far.x, way.gap.far.y], [5, 62, 3, 9, 62]);
  const up = world((x, y) => (y === 63 || (x >= 2 && y === 64) ? "stone" : null));
  const climbed = straightWay(up, FEET, E, 5, LEG_BRIDGE_MAX);
  assert.equal(climbed.kind, "walk", "up a step and on to the goal's line");
  if (climbed.kind === "walk") assert.deepEqual([climbed.to.x, climbed.to.y], [5, 65]);
  const rock = world((x, y) => (y === 63 ? "stone" : x >= 2 && x <= 7 && y >= 64 && y <= 70 ? "netherrack" : null));
  const tunnel = straightWay(rock, FEET, E, 10, LEG_BRIDGE_MAX);
  assert.equal(tunnel.kind, "tunnel", "rock on the way: a tunnel through it");
  if (tunnel.kind === "tunnel") assert.deepEqual([tunnel.from.x, tunnel.to.x, tunnel.to.y], [1, 5, 64], "four cells at most, from the last floor before it");
  const bedrock = world((x, y) => (y === 63 ? "stone" : x === 1 && y >= 64 && y <= 70 ? "bedrock" : null));
  const wall = straightWay(bedrock, FEET, E, 5, LEG_BRIDGE_MAX);
  assert.equal(wall.kind, "refused");
  if (wall.kind === "refused") assert.match(wall.why, /bedrock at \(1, 64, 0\) on the straight way \(no player digs it\)/);
});

test("11t straight way: no bridge past the goal's line (z11c-s2's goTo a block off over the lava sea: one block), and no longer than the cap", () => {
  const w = world((x, y) => (y === 63 && x <= 0 ? "netherrack" : y === 31 ? "lava" : null));
  const one = straightWay(w, FEET, E, 1, LEG_BRIDGE_MAX);
  assert.equal(one.kind, "bridge");
  if (one.kind === "bridge") assert.deepEqual([one.gap.length, one.gap.far.x], [1, 1]);
  const long = straightWay(w, FEET, E, 100, 12);
  assert.equal(long.kind, "bridge");
  if (long.kind === "bridge") assert.deepEqual([long.gap.length, long.gap.far.x], [12, 12], "ends on its own last block");
});

test("11t the leg's ground: on the floor under a height, not at the bot's height (the owner's mountain); aside when the line's column has none; never on the Nether's roof", () => {
  // The bot on a tower top at feet 100, the ground at 64 everywhere else.
  const mountain = world((x, y) => (y === 63 || (x >= -2 && x <= 2 && y < 100) ? "stone" : null));
  const t = legTarget(mountain, new Vec3(0.5, 100, 0.5), { x: 400, y: null, z: 0.5 }, "minecraft:overworld");
  assert.deepEqual(t && [t.x, t.y, t.z], [24, 64, 0], "24 on, on the ground 36 down");
  assert.ok(GROUND_DOWN >= 36);
  // A lava column on the line at 24 (no ground), the ground at 20.
  const sea = world((x, y, z) => (y === 30 ? "lava" : y === 63 && !(x >= 21 && x <= 30 && Math.abs(z) <= 9) ? "netherrack" : null));
  const s = legTarget(sea, new Vec3(0.5, 64, 0.5), { x: 100, y: 64, z: 0.5 }, "minecraft:the_nether");
  assert.deepEqual(s && [s.x, s.y], [20, 64]);
  // The Nether's roof: bedrock up to 127, its top no ground; a ledge high up (over GROUND_UP) neither.
  const roof = world((x, y) => (y === 127 ? "bedrock" : y === 30 ? "lava" : null));
  assert.equal(groundIn(roof, 24, 0, 64, "minecraft:the_nether"), null);
  assert.equal(groundIn(world((_x, y) => (y === 79 ? "stone" : null)), 24, 0, 64, "minecraft:the_nether"), null, "16 up: no leg's ground");
});

test("11t what vanilla forbids of a goal: the Nether's roof, the build limits", () => {
  assert.match(goalForbidden({ x: 0, y: 130, z: 0 }, "the_nether") ?? "", /Nether's roof/);
  assert.equal(goalForbidden({ x: 0, y: 120, z: 0 }, "the_nether"), null);
  assert.match(goalForbidden({ x: 0, y: 330, z: 0 }, "overworld", -64, 384) ?? "", /build limit \(320\)/);
  assert.equal(goalForbidden({ x: 0, y: null, z: 0 }, "the_nether"), null);
});

test("11t the legs are for a plan out of time or with no way (runGoal's plan), not for a stuck walk, a judge's refusal or a walk that went in legs", () => {
  assert.equal(legsFor(new ActionError("unreachable", "x", { plan: "timeout" })), true);
  assert.equal(legsFor(new ActionError("unreachable", "x", { plan: "noPath" })), true);
  assert.equal(legsFor(new ActionError("unreachable", "x", { plan: "noMove" })), true);
  assert.equal(legsFor(new ActionError("unreachable", "x", { plan: "timeout", legs: true })), false);
  assert.equal(legsFor(new ActionError("unreachable", "x (a cave)")), false);
  assert.equal(legsFor(new ActionError("stuck", "x", { plan: "timeout" })), false);
  assert.equal(legsFor(new Error("x")), false);
});

/** A bot over `lookup` with what walkInLegs reads (no plugin: its runs are the test's). */
function legBot(lookup: Lookup, at: Vec3): Bot {
  const bot = Object.assign(new EventEmitter(), {
    entity: { position: at.clone(), onGround: true },
    game: { dimension: "minecraft:the_nether", minY: -64, height: 384 },
    health: 20,
    entities: {},
    inventory: { items: () => [] },
    blockAt: lookup,
    pathfinder: { thinkTimeout: 10000, setGoal: () => undefined },
    clearControlStates: () => undefined
  });
  return bot as unknown as Bot;
}

const ctxOf = (bot: Bot): ActionContext => ({ bot, signal: new AbortController().signal, hand: {} as never, activity: { fighting: false } });

test("11t the flow: a walk whose plan succeeds runs once and is not touched; other failures, a reflex's walk, a fight, the blaze cage's work, the End, a walk across water as before (their second plan with the place cost too); the place-cost replan left to the legs only where legs fit", async () => {
  const bot = legBot(world(() => null), new Vec3(0.5, 64, 0.5));
  const goal = new goals.GoalBlock(100, 64, 0);
  const aim = { x: 100, y: 64, z: 0 };
  let calls = 0;
  let duringRun: boolean | null = null;
  const ok = async (): Promise<number> => {
    calls += 1;
    duringRun = legsUnderWay(bot);
    return 0;
  };
  assert.equal(await walkInLegs(ctxOf(bot), goal, aim, 60000, "goTo", ok, { bridges: true }), 0);
  assert.equal(calls, 1);
  assert.equal(duringRun, true, "under way while the walk runs (runGoal plans no second time with the place cost)");
  assert.equal(legsUnderWay(bot), false, "and over after");
  const stuck = new ActionError("stuck", "goTo: no progress for 12 s", { plan: "timeout" });
  await assert.rejects(walkInLegs(ctxOf(bot), goal, aim, 60000, "goTo", async () => Promise.reject(stuck), { bridges: true }), (e) => e === stuck);
  const timeout = new ActionError("unreachable", "goTo: no path from (0.5, 64, 0.5)", { plan: "timeout" });
  // A walk the legs do not fit gets no leg: its error is the walk's, and it is not "under way" while it runs, so runGoal
  // plans its second time with the place cost as before (the Nether: the blaze cage's way into its room, a fight's walk).
  let under: boolean | null = null;
  const failing = (b: Bot) => async (): Promise<number> => {
    under = legsUnderWay(b);
    throw timeout;
  };
  const asBefore = async (walk: () => Promise<number>, what: string): Promise<void> => {
    under = null;
    await assert.rejects(walk(), (e) => e === timeout, what);
    assert.equal(under, false, `${what}: runGoal's second plan (the place cost's) as before`);
  };
  setReacting(bot, "flee");
  await asBefore(() => walkInLegs(ctxOf(bot), goal, aim, 60000, "goTo", failing(bot), { bridges: true }), "a reflex's walk");
  setReacting(bot, null);
  await asBefore(() => walkInLegs(ctxOf(bot), goal, aim, 60000, "goTo", failing(bot), { bridges: true, wanted: () => false }), "across water");
  const fighting = { ...ctxOf(bot), activity: { fighting: true } };
  await asBefore(() => walkInLegs(fighting, goal, aim, 60000, "goTo", failing(bot), { bridges: true }), "in a fight");
  setCagePhase(bot, "build", { x0: 0, y0: 64, z0: 0, x1: 4, y1: 66, z1: 4 });
  await asBefore(() => walkInLegs(ctxOf(bot), goal, aim, 60000, "goTo", failing(bot), { bridges: true }), "in the blaze cage's work");
  setCagePhase(bot, null);
  const end = legBot(world(() => null), new Vec3(0.5, 64, 0.5));
  (end.game as { dimension: string }).dimension = "minecraft:the_end";
  await asBefore(() => walkInLegs(ctxOf(end), goal, aim, 60000, "goTo", failing(end), { bridges: true }), "in the End");
  assert.equal(legsUnderWay(bot), false, "and none under way after");
});

test("11t the flow: a plan out of time goes in legs; with nothing a leg can go on (not loaded, no floor), the walk says why, and says it went in legs", async () => {
  const bot = legBot(world(() => null), new Vec3(0.5, 64, 0.5));
  const timeout = new ActionError("unreachable", "goTo (100, 64, 0): no path from (0.5, 64, 0.5)", { plan: "timeout", position: { x: 0.5, y: 64, z: 0.5 } });
  let runs = 0;
  await assert.rejects(
    walkInLegs(ctxOf(bot), new goals.GoalBlock(100, 64, 0), { x: 100, y: 64, z: 0 }, 60000, "goTo (100, 64, 0)", async () => {
      runs += 1;
      throw timeout;
    }, { bridges: true }),
    (e: unknown) => e instanceof ActionError && e.code === "unreachable" && (e.data as { legs?: boolean }).legs === true && /no ground on the line/.test(e.message) && /not on a floor/.test(e.message)
  );
  assert.equal(runs, 1, "no leg made: the walk not planned again");
  const roof = legBot(world(() => null), new Vec3(0.5, 64, 0.5));
  await assert.rejects(walkInLegs(ctxOf(roof), new goals.GoalBlock(0, 130, 0), { x: 0, y: 130, z: 0 }, 60000, "goTo", async () => Promise.reject(timeout), { bridges: true }), (e: unknown) => e instanceof ActionError && /Nether's roof/.test(e.message));
});

test("11t z11c-s2's place (the fixture): from the crimson rim no ground 16 to 32 on toward either forest; the straight way north a lava bridge from the ledge a step down, its 32 blocks", () => {
  const site: SiteFixture = readSite("11t-z11c-s2-nether");
  const look = siteLookup(site);
  // The run's own pillar at the start came after 238 min: taken out.
  const lookup: Lookup = (p) => {
    const b = look(p);
    if (b && b.name === "cobblestone" && p.x >= -2214 && p.x <= -2207 && p.z >= 2074 && p.z <= 2080 && p.y >= 42) return AIR;
    return b ? { name: b.name, boundingBox: b.boundingBox } : null;
  };
  const S = new Vec3(-2209.5, 42, 2077.5);
  for (const aim of [{ x: -2294, y: 33, z: 1972 }, { x: -2356, y: 45, z: 1994 }]) assert.equal(legTarget(lookup, S, aim, "minecraft:the_nether"), null, `no ground toward ${aim.x}`);
  const north = straightWay(lookup, S.floored(), new Vec3(0, 0, -1), 105, LEG_BRIDGE_MAX);
  assert.equal(north.kind, "bridge");
  if (north.kind === "bridge") assert.deepEqual([north.gap.shore.x, north.gap.shore.y, north.gap.shore.z, north.gap.length], [-2210, 41, 2075, LEG_BRIDGE_MAX]);
});

// ---- 11t in warpedForest.ts: a patch's verdict kept with no nylium in sight; a forest set aside after a walk that got nowhere.

function patchScene(cells: Array<[number, number, number, number]>): SiteFixture {
  const kept = { x0: -60, x1: 60, y0: 60, y1: 80, z0: -60, z1: 60 };
  const byRow = new Map<string, Array<[number, number, number]>>();
  for (const [x, y, z, i] of cells) {
    const k = `${y},${z}`;
    if (!byRow.has(k)) byRow.set(k, []);
    byRow.get(k)!.push([x - kept.x0, 1, i]);
  }
  return {
    name: "11t-patch",
    dim: "the_nether",
    kept,
    from: "unit test",
    palette: ["minecraft:air", "minecraft:netherrack", "minecraft:warped_nylium", "minecraft:warped_stem", "minecraft:warped_wart_block"],
    rows: [...byRow].map(([k, runs]) => {
      const [y, z] = k.split(",").map(Number);
      return [y, z, runs.sort((a, b) => a[0] - b[0])] as [number, number, Array<[number, number, number]>];
    })
  };
}

function judgeBot(cells: Array<[number, number, number, number]>, at: Vec3): Bot & EventEmitter {
  const w = siteWorld(patchScene(cells), (_x, y) => (y <= 63 ? "minecraft:netherrack" : "minecraft:air"), 1);
  const bot = siteBot(w, at) as Bot & EventEmitter;
  delete (bot as unknown as { on?: unknown }).on;
  Object.setPrototypeOf(bot, EventEmitter.prototype);
  EventEmitter.call(bot);
  (bot.game as { dimension: string }).dimension = "minecraft:the_nether";
  (bot as unknown as { findBlocks: (o: unknown) => Vec3[] }).findBlocks = (o) => findBlocksFast(bot, o as never);
  setPerception(bot, VANILLA);
  resetWarpedForest(bot);
  return bot;
}

test("11t a patch with no nylium in sight (z11c-s2 at 237.55 min: 8 of its blocks, judged every 0.6 s): its verdict kept with one of its blocks, judged once, left as a patch", () => {
  // Two stems and a wart canopy over netherrack: no nylium.
  const bot = judgeBot([[3, 64, 0, 3], [3, 65, 0, 3], [3, 66, 0, 4], [3, 66, 1, 4], [4, 66, 0, 4], [-3, 64, 2, 3]], new Vec3(0.5, 64, 0.5));
  const j = judgeForestHere(bot)!;
  assert.equal(j.forest, false);
  assert.ok(j.blocks > 0 && j.blocks < 10, `a few blocks: ${j.blocks}`);
  assert.equal(judgedNear(bot), true, "judged once: a sighting holds the verdict");
  assert.match(leftForestAt(bot, bot.entity.position)?.why ?? "", /^a patch/, "the hunt leaves it (no forest reached)");
  assert.equal(nearestToHunt(bot), null, "no target");
});

test("11t a forest whose walk got nowhere is set aside a while with the sightings round it (one forest); one further off is not; the count as before", () => {
  const bot = judgeBot([], new Vec3(0.5, 64, 0.5));
  for (const x of [-2294, -2323, -2356]) noteWarped(bot, { x, y: 33, z: 1972 + (x === -2323 ? 11 : x === -2356 ? 22 : 0) }, "warped_nylium");
  noteWarped(bot, { x: -2100, y: 40, z: 1900 }, "warped_nylium");
  const now = Date.now();
  forestSetAside(bot, { x: -2294, y: 33, z: 1972 }, now);
  const left = sightingsToHunt(bot).map((s) => s.at.x).sort((a, b) => a - b);
  assert.deepEqual(left, [-2356, -2100], `within ${FOREST_SPAN}: set aside (-2294, -2323); -2356 is 64 off`);
  const g = warpedSightings(bot).find((s) => s.at.x === -2294)!;
  assert.equal(g.failed, 1, "counted");
  assert.equal(setAside(g, now + SET_ASIDE_MS - 1), true);
  assert.equal(setAside(g, now + SET_ASIDE_MS + 1), false, "for a while only");
});
