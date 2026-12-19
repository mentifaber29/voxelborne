// Round 7c: the seal behind a flight (sealBehind.ts), on worlds built from open cells: z1n-s6's stair from a cave, a
// one-wide tunnel, a wide passage, a dead end.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FLIGHT_POCKET, reachableCells } from "./reflexes";
import { MOB_EYES, rayClear, sealPlan, type CellLookup, type SealMember } from "./sealBehind";

type Box = [[number, number, number], [number, number, number]];

/** Stone everywhere but the boxes' cells (air). */
function world(boxes: Box[]): { lookup: CellLookup; open: Set<string> } {
  const open = new Set<string>();
  for (const [lo, hi] of boxes) for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) open.add(`${x},${y},${z}`);
  const lookup: CellLookup = (x, y, z) => (open.has(`${x},${y},${z}`) ? { name: "air", boundingBox: "empty" } : { name: "stone", boundingBox: "block" });
  return { lookup, open };
}

/** The server test's cave (x -5..5, z 1..8, feet at 1, four high) and, `steps` long, mc.digDown's stair from it: step i at z 1 - i, feet 1 + i, three high. `hall`: a hall 25 by 19 at its top. */
function stairWorld(steps = 24, hall = true): { lookup: CellLookup; open: Set<string> } {
  const boxes: Box[] = [[[-5, 1, 1], [5, 4, 8]]];
  for (let i = 1; i <= steps; i++) boxes.push([[0, 1 + i, 1 - i], [0, 3 + i, 1 - i]]);
  if (hall) boxes.push([[-12, steps + 1, -steps - 18], [12, steps + 3, -steps]]);
  return world(boxes);
}

const reach = (l: CellLookup, f: { x: number; y: number; z: number }) => reachableCells(l, f, 1500, 32);
const GROUP: SealMember[] = [
  { x: -2.5, y: 1, z: 7.5, shooter: true },
  { x: 0.5, y: 1, z: 8.5, shooter: true },
  { x: 3.5, y: 1, z: 7.5, shooter: true },
  { x: 0.5, y: 1, z: 6.5, shooter: false }
];

/** The world with the plan's cells filled. */
const filled = (lookup: CellLookup, cells: Array<{ x: number; y: number; z: number }>): CellLookup => {
  const solid = new Set(cells.map((c) => `${c.x},${c.y},${c.z}`));
  return (x, y, z) => (solid.has(`${x},${y},${z}`) ? { name: "cobblestone", boundingBox: "block" } : lookup(x, y, z));
};

test("rayClear: air is clear, a block or a cell to fill on the line is not (7c)", () => {
  const { lookup } = world([[[0, 0, 0], [10, 3, 0]]]);
  assert.equal(rayClear(lookup, new Set(), { x: 0.5, y: 1.6, z: 0.5 }, { x: 9.5, y: 1.6, z: 0.5 }), true);
  assert.equal(rayClear(lookup, new Set(["5,1,0"]), { x: 0.5, y: 1.6, z: 0.5 }, { x: 9.5, y: 1.6, z: 0.5 }), false);
  // Over a block at the feet: the line at 1.6 passes it.
  assert.equal(rayClear(lookup, new Set(["5,0,0"]), { x: 0.5, y: 1.6, z: 0.5 }, { x: 9.5, y: 1.6, z: 0.5 }), true);
  // Through the rock round it: not.
  assert.equal(rayClear(lookup, new Set(), { x: 0.5, y: 1.6, z: 0.5 }, { x: 9.5, y: 1.6, z: 3.5 }), false);
});

test("z1n-s6's stair: three skeletons and a zombie in the cave, the bot three steps up: the cells of the step behind it, their way and every line cut (7c)", () => {
  const { lookup } = stairWorld();
  const bot = { x: 0.5, y: 4, z: -1.5 };
  const plan = sealPlan(lookup, reach, bot, GROUP, GROUP, FLIGHT_POCKET);
  assert.ok(plan, "a plan");
  assert.equal(plan.back, 1, "the step it just left");
  assert.deepEqual(plan.column, { x: 0, y: 3, z: -1 });
  assert.ok(plan.cells.length <= 2, `one or two blocks: ${JSON.stringify(plan.cells)}`);
  for (const c of plan.cells) assert.ok(c.x === 0 && c.z === -1 && c.y >= 3 && c.y <= 5, JSON.stringify(c));
  const sealed = filled(lookup, plan.cells);
  const after = reachableCells(sealed, { x: 0, y: 4, z: -2 });
  assert.ok(!after.some((c) => c.z >= 1), "the cave not walked to");
  assert.ok(after.length >= FLIGHT_POCKET, "the stair and the hall above: not shut in");
  for (const m of GROUP.filter((g) => g.shooter)) {
    for (const dy of [0.25, 0.9, 1.6]) assert.equal(rayClear(sealed, new Set(), { x: m.x, y: m.y + MOB_EYES, z: m.z }, { x: bot.x, y: bot.y + dy, z: bot.z }), false, `${JSON.stringify(m)} to ${dy}`);
  }
  // From the cell before the seal (one that came up to it), neither.
  for (const dy of [0.25, 0.9, 1.6]) assert.equal(rayClear(sealed, new Set(), { x: 0.5, y: 2 + MOB_EYES, z: 0.5 }, { x: bot.x, y: bot.y + dy, z: bot.z }), false, `from step 1 to ${dy}`);
  // One block does it here: the step's head (the stair's own roof cuts the flatter lines from the cave).
  assert.deepEqual(plan.cells, [{ x: 0, y: 4, z: -1 }]);
});

test("the stair at its foot: not yet (the cell behind is the cave, two of them could still walk round it) (7c)", () => {
  const { lookup } = stairWorld();
  assert.equal(sealPlan(lookup, reach, { x: 0.5, y: 2, z: 0.5 }, GROUP, GROUP, FLIGHT_POCKET), null);
});

test("a mob in the step behind: not into its cells; at the bot's heels nothing between them to seal (7c)", () => {
  const { lookup } = stairWorld();
  const bot = { x: 0.5, y: 4, z: -1.5 };
  // A zombie in step 1 (feet 2, z 0..1): the step behind the bot (step 2) is free, the seal there with the zombie beyond it.
  const back1: SealMember[] = [...GROUP, { x: 0.5, y: 2, z: 0.5, shooter: false }];
  const plan = sealPlan(lookup, reach, bot, back1, back1, FLIGHT_POCKET);
  assert.ok(plan, "a plan");
  assert.equal(plan.back, 1);
  for (const c of plan.cells) assert.equal(c.z, -1, JSON.stringify(plan.cells));
  // In step 2, at the bot's heels: not into it, and a seal further back would leave it on the bot's side.
  const heels: SealMember[] = [...GROUP, { x: 0.5, y: 3, z: -0.5, shooter: false }];
  assert.equal(sealPlan(lookup, reach, bot, heels, heels, FLIGHT_POCKET), null);
});

test("a dead-end stair (no hall at its top): no seal, that would shut the bot in (the walls' case) (7c)", () => {
  const { lookup } = stairWorld(24, false);
  assert.equal(sealPlan(lookup, reach, { x: 0.5, y: 4, z: -1.5 }, GROUP, GROUP, FLIGHT_POCKET), null);
});

test("they cannot walk to it already (a block between): nothing to seal (7c)", () => {
  const { lookup } = stairWorld();
  const shut = filled(lookup, [{ x: 0, y: 2, z: 0 }, { x: 0, y: 3, z: 0 }, { x: 0, y: 4, z: 0 }]);
  assert.equal(sealPlan(shut, reach, { x: 0.5, y: 4, z: -1.5 }, GROUP, GROUP, FLIGHT_POCKET), null);
});

test("a one-wide tunnel two high: the cell behind filled at the feet and the head (a block at the feet alone leaves the line over it) (7c)", () => {
  const { lookup } = world([[[-5, 1, 1], [5, 4, 8]], [[0, 1, -23], [0, 2, 0]], [[-12, 1, -42], [12, 3, -24]]]);
  const bot = { x: 0.5, y: 1, z: -2.5 };
  const plan = sealPlan(lookup, reach, bot, GROUP, GROUP, FLIGHT_POCKET);
  assert.ok(plan, "a plan");
  assert.deepEqual(plan.cells, [{ x: 0, y: 1, z: -2 }, { x: 0, y: 2, z: -2 }]);
});

test("a passage two wide: no seal (there is another way round each cell) (7c)", () => {
  const { lookup } = world([[[-5, 1, 1], [5, 4, 8]], [[0, 1, -8], [1, 3, 0]], [[-12, 1, -42], [1, 3, -9]]]);
  assert.equal(sealPlan(lookup, reach, { x: 0.5, y: 1, z: -3.5 }, GROUP, GROUP, FLIGHT_POCKET), null);
});
