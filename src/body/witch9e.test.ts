// Round 9e, the death of z7e-s2 (a witch's poison and harming underground in full iron, a skeleton and an enderman about)
// and the owner's word of 2026-11-24 ("witches should always be walked round when possible"):
// the walks' step cost of a witch's sight (witchWays.ts witchStepCost, by the plugin's own A* offline), the
// flight's refuge out of its sight and not past it (pickWitchRefuge, reachableCells' `approach`; on the run's own cavern,
// the fixture 9e-z7e-witch read from server 2 after the death), and the fight only where no way round is left
// (witch.ts witchAnswer).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { goals, Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { pickRefuge, reachableCells } from "./reflexes";
import { readSite } from "./testing/siteFixture";
import { siteRegistry, siteWorld, type SiteWorld } from "./testing/siteWorld";
import { WITCH_FLIGHTS_TO_FIGHT, witchAnswer, type WitchState } from "./witch";
import {
  WITCH_CLEAR,
  WITCH_HIDE_RANGE,
  WITCH_SIGHT,
  WITCH_STEP_FAR,
  WITCH_STEP_NEAR,
  WITCH_THROW,
  chaseWitch,
  pastWitch,
  pickWitchRefuge,
  witchSightOf,
  witchStepCost,
  witchStepCostOf,
  witchWaysKnobs,
  witchesSightOf,
  type WitchRefugeCell
} from "./witchWays";

/* eslint-disable @typescript-eslint/no-require-imports */
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): { status: string; path: Vec3[] } };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => unknown;
/* eslint-enable @typescript-eslint/no-require-imports */

type Box = { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number };
/** A world of a rule alone (every cell of `box` by it, the rest by y: stone under 100, air above). */
function ruleWorld(rule: (x: number, y: number, z: number) => string, box: Box): SiteWorld {
  return siteWorld({ name: "rule", dim: "overworld", kept: box, from: "test", palette: [], rows: [] }, (x, y, z) => (x >= box.x0 && x <= box.x1 && z >= box.z0 && z <= box.z1 && y >= box.y0 && y <= box.y1 ? rule(x, y, z) : y < 100 ? "minecraft:stone" : "minecraft:air"));
}
const OPEN: Box = { x0: -48, x1: 47, y0: 96, y1: 111, z0: -48, z1: 47 };
const flat = ruleWorld((_x, y) => (y < 100 ? "minecraft:stone" : "minecraft:air"), OPEN);
/** Flat ground with a wall of stone 4 high along z = -3, x -6 to 6 (between the witch north of it and the way south). */
const walled = ruleWorld((x, y, z) => (y < 100 || (z === -3 && x >= -6 && x <= 6 && y <= 103) ? "minecraft:stone" : "minecraft:air"), OPEN);
const rayOf = (world: SiteWorld) => (from: Vec3, dir: Vec3, range: number): unknown => world.raycast(from, dir, range);

/** A bot over `world` with what the plugin's Movements and A* read, and witches at `witches` (its entities). */
function plannerBot(world: SiteWorld, at: Vec3, witches: Vec3[]): Bot {
  const entities: Record<number, unknown> = {};
  witches.forEach((w, i) => {
    entities[100 + i] = { id: 100 + i, name: "witch", position: w };
  });
  return {
    world,
    registry: siteRegistry,
    version: "1.21.11",
    entity: { id: 1, position: at, effects: {}, onGround: true },
    entities,
    game: { minY: -64, height: 384, dimension: "minecraft:overworld" },
    inventory: { items: () => [], slots: [] },
    blockAt: (p: Vec3) => world.getBlock(p),
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => null, isMoving: () => false }
  } as unknown as Bot;
}

/** The plugin's plan from `from` to `goal`, as setupNavigation's walks move, with the witch's step rule or without. */
function plan(world: SiteWorld, from: Vec3, goal: goals.Goal, witches: Vec3[], rule: boolean): Vec3[] {
  const bot = plannerBot(world, from, witches);
  const m = new Movements(bot);
  m.canDig = true;
  m.allowSprinting = true;
  m.allowParkour = true;
  m.allow1by1towers = true;
  m.maxDropDown = 4;
  (m as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [];
  if (rule) (m as unknown as { exclusionAreasStep: unknown[] }).exclusionAreasStep.push(witchStepCost(bot));
  const r = new AStar(new Move(from.x, from.y, from.z, 0, 0), m, goal, 8000, 8000).compute();
  assert.equal(r.status, "success", `a plan to the goal (${r.status})`);
  return [from, ...r.path];
}

/** A plan's length, and its cells in a witch's sight within 16 and within its throw (12). */
function weigh(world: SiteWorld, path: Vec3[], witches: Vec3[]): { length: number; inSight: number; inThrow: number } {
  const ray = rayOf(world);
  let length = 0;
  let inSight = 0;
  let inThrow = 0;
  for (let i = 1; i < path.length; i++) length += path[i].distanceTo(path[i - 1]);
  for (const p of path) {
    const s = witchesSightOf(ray, witches, p, WITCH_SIGHT);
    if (s <= WITCH_SIGHT) inSight += 1;
    if (s <= WITCH_THROW) inThrow += 1;
  }
  return { length: Math.round(length * 10) / 10, inSight, inThrow };
}

test("9e: the step cost by a witch's sight: within its throw (12) the most, within its follow range (16) less, else none", () => {
  assert.equal(witchStepCostOf(4), WITCH_STEP_NEAR);
  assert.equal(witchStepCostOf(WITCH_THROW), WITCH_STEP_NEAR);
  assert.equal(witchStepCostOf(WITCH_THROW + 0.1), WITCH_STEP_FAR);
  assert.equal(witchStepCostOf(WITCH_SIGHT), WITCH_STEP_FAR);
  assert.equal(witchStepCostOf(WITCH_SIGHT + 2), WITCH_STEP_FAR, "2 more for its wandering");
  assert.equal(witchStepCostOf(WITCH_SIGHT + 2.1), 0);
  assert.equal(witchStepCostOf(Infinity), 0);
  assert.ok(WITCH_STEP_NEAR > WITCH_STEP_FAR && WITCH_STEP_FAR > 0);
});

test("9e: a witch's sight of a cell: its eyes to the bot's there, within the range; none through a wall", () => {
  const ray = rayOf(walled);
  const witch = { x: 0.5, y: 100, z: -10.5 };
  // North of the wall, in the open: seen, at the eyes' distance.
  const open = witchSightOf(ray, witch, { x: 10, y: 100, z: -10 });
  assert.ok(Math.abs(open - 10) < 0.6, `${open}`);
  // South of the wall, straight across it: not seen.
  assert.equal(witchSightOf(ray, witch, { x: 0, y: 100, z: 0 }), Infinity);
  // Past its range: none.
  assert.equal(witchSightOf(ray, witch, { x: 0, y: 100, z: -10 - 20 }), Infinity);
  assert.equal(witchesSightOf(ray, [witch, { x: 0.5, y: 100, z: 4.5 }], { x: 0, y: 100, z: 0 }), witchSightOf(ray, { x: 0.5, y: 100, z: 4.5 }, { x: 0, y: 100, z: 0 }), "the nearest witch that sees it");
});

test("9e: reachableCells' approach: the least of the sight over the search's way to each cell", () => {
  // A corridor along x at y 100 (z 0), stone round it; a "witch" at x 5 seeing x 3 to 7 only (the sight read by x).
  const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } => (y === 99 || z !== 0 || y > 101 ? { name: "stone", boundingBox: "block" } : { name: "air", boundingBox: "empty" });
  const sight = (x: number): number => (x >= 3 && x <= 7 ? Math.abs(x - 5) + 1 : Infinity);
  const cells = reachableCells(lookup, { x: 0, y: 100, z: 0 }, 200, 12, { sight: (x) => sight(x) });
  const at = (x: number): WitchRefugeCell | undefined => cells.find((c) => c.x === x);
  assert.equal(at(-5)?.approach, Infinity, "behind the bot: never in its sight");
  assert.equal(at(2)?.approach, Infinity);
  assert.equal(at(4)?.approach, 2);
  assert.equal(at(9)?.approach, 1, "past it: the way came by it at 1");
  // Without the reader no approach is kept (the line's cells as they were).
  assert.equal(reachableCells(lookup, { x: 0, y: 100, z: 0 }, 200, 12).find((c) => c.x === 9)?.approach, undefined);
});

test("9e: pickWitchRefuge: away from the witch's side, a cell out of its sight first, never past it within its throw", () => {
  // Open flat ground: the bot at (0, 100, 0), the witch 10 north in its sight; a skeleton 2 west.
  const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => {
    const b = flat.getBlock(new Vec3(x, y, z));
    return b ? { name: b.name, boundingBox: b.boundingBox } : null;
  };
  const ray = rayOf(flat);
  const witch = { x: 0.5, y: 100, z: -9.5 };
  const sight = (x: number, y: number, z: number): number => witchesSightOf(ray, [witch], { x, y, z }, WITCH_HIDE_RANGE);
  const cells = reachableCells(lookup, { x: 0, y: 100, z: 0 }, 2500, 48, { dry: true, sight });
  const group = [{ position: witch }, { position: { x: -1.5, y: 100, z: 0.5 } }];
  const pick = pickWitchRefuge(cells, { x: 0.5, y: 100, z: 0.5 }, group.slice(1), [witch], (c) => sight(c.x, c.y, c.z));
  assert.ok(pick, "a refuge");
  assert.equal(pick!.clear, true, `out of its sight or past its range: ${JSON.stringify(pick)}`);
  assert.ok(pick!.z >= 0, `not toward the witch's side (north): ${JSON.stringify(pick)}`);
  assert.ok(Math.hypot(pick!.x + 0.5 - witch.x, pick!.z + 0.5 - witch.z) > WITCH_SIGHT + 1, `past its range: ${JSON.stringify(pick)}`);
  assert.ok((pick!.approach ?? Infinity) >= 9.5, `its way never nearer the witch in its sight than the bot stands (10): ${JSON.stringify(pick)}`);
  // The plain pick of the line, for the record: what it weighs is distance only (the witch's sight is no part of it).
  const plain = pickRefuge(cells, { x: 0.5, z: 0.5 }, group);
  assert.ok(plain);
  // A corridor whose only way out passes the witch within its throw: none (the plain pick then).
  const corridor = (x: number, y: number, z: number): { name: string; boundingBox: string } => (y === 99 || z !== 0 || y > 101 || x < 0 ? { name: "stone", boundingBox: "block" } : { name: "air", boundingBox: "empty" });
  const inCorridor = { x: 6.5, y: 100, z: 0.5 };
  const sightC = (x: number): number => Math.abs(x + 0.5 - inCorridor.x) + 0.5;
  const shut = reachableCells(corridor, { x: 1, y: 100, z: 0 }, 400, 30, { sight: (x) => sightC(x) });
  assert.equal(pickWitchRefuge(shut, { x: 1.5, y: 100, z: 0.5 }, [], [inCorridor], (c) => sightC(c.x)), null, "the witch between the bot and the one way out");
});

test("9e: pastWitch: beyond the witch on the line from the bot to it; beside or behind the bot not", () => {
  const start = { x: 0.5, z: 0.5 };
  const witch = { x: 10.5, z: 0.5 };
  assert.equal(pastWitch(start, { x: 12, z: 0 }, [witch]), true);
  assert.equal(pastWitch(start, { x: 14, z: 9 }, [witch]), true, "past it to one side");
  assert.equal(pastWitch(start, { x: 8, z: 9 }, [witch]), false, "beside, short of it");
  assert.equal(pastWitch(start, { x: -10, z: 0 }, [witch]), false, "behind the bot");
  assert.equal(pastWitch(start, { x: 12, z: 0 }, []), false);
});

test("9e: z7e-s2's cavern (the fixture): the flight's refuge from the flight's start out of the witch's sight, not past it, its way never nearer to it, far from the skeletons; the line's ends in its sight", () => {
  const world = siteWorld(readSite("9e-z7e-witch"), (_x, y) => (y < 0 ? "minecraft:deepslate" : "minecraft:stone"));
  const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => {
    const b = world.getBlock(new Vec3(x, y, z));
    return b ? { name: b.name, boundingBox: b.boundingBox } : null;
  };
  const ray = rayOf(world);
  // 78.09 to 78.32: the bot at (7676.3, 18, 16848.6), the skeletons at (7674.9, 18, 16848.1) and (7678.1, 17, 16847.9),
  // the witch's harming from (7685.5, 17, 16851.5).
  const bot = { x: 7676.3, y: 18, z: 16848.6 };
  const witch = { x: 7685.5, y: 17, z: 16851.5 };
  const group = [{ position: witch }, { position: { x: 7674.9, y: 18, z: 16848.1 } }, { position: { x: 7678.1, y: 17, z: 16847.9 } }];
  const sight = (x: number, y: number, z: number): number => witchesSightOf(ray, [witch], { x, y, z }, WITCH_HIDE_RANGE);
  const nowSeen = sight(7676, 18, 16848);
  assert.ok(nowSeen < 10, `the bot in the witch's sight at the start: ${nowSeen}`);
  const cells = reachableCells(lookup, { x: 7676, y: 18, z: 16848 }, 2500, 48, { dry: true, sight });
  const pick = pickWitchRefuge(cells, bot, group.slice(1), [witch], (c) => sight(c.x, c.y, c.z));
  assert.ok(pick, "a refuge");
  assert.equal(pick!.clear, true, `out of its sight: ${JSON.stringify(pick)}`);
  assert.ok((pick!.approach ?? Infinity) >= nowSeen - 0.01, `its way no nearer the witch in its sight: ${JSON.stringify(pick)}`);
  assert.equal(pastWitch(bot, pick!, [witch]), false, `not past the witch: ${JSON.stringify(pick)}`);
  assert.ok(pick!.safety >= 15, `far from the skeletons: ${JSON.stringify(pick)}`);
  const plain = pickRefuge(cells, { x: bot.x, z: bot.z }, group);
  // The line's pick (distance from the group only): south, past the witch's line, ending in its sight 16 off.
  assert.ok(sight(plain!.x, plain!.y, plain!.z) <= WITCH_CLEAR, `the line's pick ends in its sight: ${JSON.stringify(plain)}`);
});

test("9e: the walk round a witch on open ground (the plugin's A*): out of its sight within 16, a few blocks more; one 20 off is no detour", () => {
  const from = new Vec3(-24, 100, 0);
  const goal = new goals.GoalBlock(24, 100, 0);
  const rows: string[] = [];
  for (const off of [8, 10, 11, 12, 14, 16, 20]) {
    const witches = [new Vec3(0.5, 100, -off + 0.5)];
    const line = weigh(flat, plan(flat, from, goal, witches, false), witches);
    const fix = weigh(flat, plan(flat, from, goal, witches, true), witches);
    rows.push(`${off}: ${line.length} (${line.inSight} in sight, ${line.inThrow} in its throw) -> ${fix.length} (${fix.inSight}, ${fix.inThrow})`);
    assert.equal(fix.inThrow, 0, `none in its throw: ${rows.at(-1)}`);
    assert.equal(fix.inSight, 0, `none in its sight within 16: ${rows.at(-1)}`);
    // The detour's price: about a fifth of the way for one 8 off, 2.5 blocks for one at its follow range (the walks keep 18 from its sight).
    assert.ok(fix.length - line.length <= (off <= 8 ? 10 : off >= 16 ? 3 : 8), `the detour: ${rows.at(-1)}`);
    if (off >= 20) assert.equal(fix.length, line.length, "one far off changes nothing");
    if (off <= 14) assert.ok(line.inSight > 0, "the line's way passes in its sight");
  }
  // Behind a wall it does not see the way: no detour for it.
  const witches = [new Vec3(0.5, 100, -9.5)];
  const behind = plan(walled, new Vec3(-5, 100, 0), new goals.GoalBlock(5, 100, 0), witches, true);
  assert.equal(weigh(walled, behind, witches).length, 10, "straight along the wall's lee");
});

test("9e: the step rule: none while the chase is at the witch, none with WITCH9E=off, none behind rock; a witch about read once a second", () => {
  const witches = [new Vec3(0.5, 100, -9.5)];
  const bot = plannerBot(walled, new Vec3(0, 100, 0), witches);
  const rule = witchStepCost(bot);
  const inSight = { position: new Vec3(8, 100, -9) };
  const behind = { position: new Vec3(0, 100, 0) };
  assert.equal(rule(inSight), WITCH_STEP_NEAR);
  assert.equal(rule(behind), 0);
  assert.equal(rule({ position: new Vec3(0, 100, -9 - 14) }), WITCH_STEP_FAR, "13.5 to 14 off in the open: its range, past its throw");
  const leave = chaseWitch(bot);
  assert.equal(rule(inSight), 0, "the chase at it");
  leave();
  assert.equal(rule(inSight), WITCH_STEP_NEAR);
  witchWaysKnobs.round = false;
  try {
    assert.equal(rule(inSight), 0, "WITCH9E=off");
  } finally {
    witchWaysKnobs.round = true;
  }
  // No witch about: 0.
  assert.equal(witchStepCost(plannerBot(walled, new Vec3(0, 100, 0), []))(inSight), 0);
});

const state = (over: Partial<WitchState> = {}): WitchState => ({ witches: [{ id: 7, distance: 12, seen: true }], others: [], health: 20, weapon: "stone_sword", ...over });

test("9e: witchAnswer: walked round where a way round is, in its throw too; the fight cornered, or after the flights from it did not shake it; 8i's without the rule", () => {
  const far = [{ id: 7, distance: 14, seen: true }];
  // In its throw (12) with a way round: away as well.
  assert.equal(witchAnswer(state({ round: true, wayRound: true, fledFromIt: 0 }))?.answer, "away");
  const round = witchAnswer(state({ witches: far, round: true, wayRound: true, fledFromIt: 0 }));
  assert.equal(round?.answer, "away");
  assert.match(round!.why, /a way round it out of its throw and its sight, walked round, not fought/);
  const cornered = witchAnswer(state({ witches: far, round: true, wayRound: false, fledFromIt: 0 }));
  assert.equal(cornered?.answer, "fight");
  assert.match(cornered!.why, /no way round it: gone at and killed/);
  const shaken = witchAnswer(state({ witches: far, round: true, wayRound: true, fledFromIt: WITCH_FLIGHTS_TO_FIGHT }));
  assert.equal(shaken?.answer, "fight");
  assert.match(shaken!.why, /2 flights from it did not shake it/);
  assert.equal(witchAnswer(state({ witches: far, round: true, wayRound: true, fledFromIt: WITCH_FLIGHTS_TO_FIGHT - 1 }))?.answer, "away");
  // 8i's answer without the rule.
  assert.equal(witchAnswer(state({ witches: far }))?.answer, "fight");
  assert.doesNotMatch(witchAnswer(state({ witches: far }))!.why, /way round|flights/);
  // What 8i sends away stays away, cornered or not (low, two witches, a striker near).
  assert.equal(witchAnswer(state({ round: true, wayRound: false, health: 10 }))?.answer, "away");
  assert.equal(witchAnswer(state({ round: true, others: [{ name: "skeleton", distance: 4, kind: "projectile" }] }))?.answer, "away");
});
