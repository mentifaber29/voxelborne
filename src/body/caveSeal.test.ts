// Round 7k: the seal of a cave's opening for a bare bot (caveSeal.ts), its plan on built worlds: the stair of
// caves.itest's cue that breaks into a corridor's side, a tunnel whose last dig opened a cave, a mob in the opening,
// a bot with no way back known, a bot out in a cave with nothing narrow behind it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { openingSealPlan, sealCut, wayStands, keptCells, type Cell, type SealLookup } from "./caveSeal";

const STONE = { name: "stone", boundingBox: "block" };
const AIR = { name: "air", boundingBox: "empty" };

/** Stone everywhere, the cells `air` names open. */
function world(air: (x: number, y: number, z: number) => boolean): SealLookup {
  return (x, y, z) => (air(x, y, z) ? AIR : STONE);
}

/**
 * caves.itest's cue: a closed room (x 17 to 23, y 26 to 29, z 37 to 43), a corridor ring 5 wide and 4 high round it
 * lower down (x 8 to 32, z 28 to 52, y 18 to 21, its inside x 13 to 27, z 33 to 47 stone), and the stair mc.digDown
 * cuts north from (20, 26, 40): at step k the column z 40 - k open from y 26 - k to 28 - k, the bot at the end on the
 * corridor's floor at (20, 18, 32).
 */
const stairWorld = (): SealLookup =>
  world((x, y, z) => {
    if (x >= 17 && x <= 23 && y >= 26 && y <= 29 && z >= 37 && z <= 43) return true;
    const ring = x >= 8 && x <= 32 && z >= 28 && z <= 52 && y >= 18 && y <= 21 && !(x >= 13 && x <= 27 && z >= 33 && z <= 47);
    if (ring) return true;
    for (let k = 1; k <= 8; k++) if (x === 20 && z === 40 - k && y >= 26 - k && y <= 28 - k) return true;
    return false;
  });
const stairTrail = (): Cell[] => Array.from({ length: 9 }, (_, k) => ({ x: 20.5, y: 26 - k, z: 40.5 - k }));

test("the stair that broke into a corridor's side: a step back into the stair, its three open faces toward the corridor filled", () => {
  const lookup = stairWorld();
  const plan = openingSealPlan({ lookup, bot: { x: 20, y: 18, z: 32 }, trail: stairTrail(), mobs: [{ x: 10.5, y: 18, z: 30.5 }, { x: 30.5, y: 18, z: 30.5 }] });
  assert.ok(!("why" in plan), JSON.stringify(plan));
  if ("why" in plan) return;
  assert.equal(plan.back, 1, "one step back up the stair");
  assert.deepEqual(plan.stand, { x: 20, y: 19, z: 33 });
  assert.deepEqual(plan.cells, [{ x: 20, y: 19, z: 32 }, { x: 20, y: 20, z: 32 }, { x: 20, y: 21, z: 32 }]);
  // The way back up stays open: the stair's columns are kept.
  for (const k of ["20,19,33", "20,20,33", "20,21,33", "20,20,34", "20,22,34"]) assert.ok(plan.kept.has(k), k);
});

test("a tunnel whose last dig opened a cave in front: the dug cell filled again where the bot stands, nothing behind it", () => {
  // A tunnel 1 wide and 2 high along +x at y 10 and 11 (x 0 to 11, z 0), a cave beyond it (x 12 to 24, y 8 to 16, z -6 to 6).
  const lookup = world((x, y, z) => (z === 0 && x >= 0 && x <= 11 && (y === 10 || y === 11)) || (x >= 12 && x <= 24 && y >= 8 && y <= 16 && z >= -6 && z <= 6));
  const trail = Array.from({ length: 11 }, (_, i) => ({ x: i + 0.5, y: 10, z: 0.5 }));
  const plan = openingSealPlan({ lookup, bot: { x: 10, y: 10, z: 0 }, trail, mobs: [{ x: 20.5, y: 8, z: 0.5 }] });
  assert.ok(!("why" in plan), JSON.stringify(plan));
  if ("why" in plan) return;
  assert.equal(plan.back, 0);
  assert.deepEqual(plan.cells, [{ x: 11, y: 10, z: 0 }, { x: 11, y: 11, z: 0 }]);
});

test("a mob in the opening: never walled in with it; the bot steps back and its own cell is the seal", () => {
  const lookup = world((x, y, z) => (z === 0 && x >= 0 && x <= 11 && (y === 10 || y === 11)) || (x >= 12 && x <= 24 && y >= 8 && y <= 16 && z >= -6 && z <= 6));
  const trail = Array.from({ length: 11 }, (_, i) => ({ x: i + 0.5, y: 10, z: 0.5 }));
  // A zombie in the dug cell itself, at the bot's face.
  const plan = openingSealPlan({ lookup, bot: { x: 10, y: 10, z: 0 }, trail, mobs: [{ x: 11.5, y: 10, z: 0.5 }] });
  assert.ok(!("why" in plan), JSON.stringify(plan));
  if ("why" in plan) return;
  assert.equal(plan.back, 1);
  assert.deepEqual(plan.stand, { x: 9, y: 10, z: 0 });
  assert.deepEqual(plan.cells, [{ x: 10, y: 10, z: 0 }, { x: 10, y: 11, z: 0 }]);
});

test("no way back known (the bot has not moved): no seal, said", () => {
  const plan = openingSealPlan({ lookup: stairWorld(), bot: { x: 20, y: 18, z: 32 }, trail: [], mobs: [] });
  assert.ok("why" in plan && /no way back/.test(plan.why), JSON.stringify(plan));
});

test("out in a wide cave with its way behind it open on every side: more than eight blocks, no seal", () => {
  // A hall 13 by 13 and 5 high, the bot walked across its floor.
  const lookup = world((x, y, z) => x >= -6 && x <= 6 && z >= -6 && z <= 6 && y >= 1 && y <= 5);
  const trail = Array.from({ length: 6 }, (_, i) => ({ x: -5.5 + i, y: 1, z: 0.5 }));
  const plan = openingSealPlan({ lookup, bot: { x: 0, y: 1, z: 0 }, trail, mobs: [{ x: 5.5, y: 1, z: 5.5 }] });
  assert.ok("why" in plan && /more than 8 blocks/.test(plan.why), JSON.stringify(plan));
});

test("nothing open joins the bot's way to the cave near it: an empty seal", () => {
  // The tunnel alone, a cave 8 beyond its end through the rock.
  const lookup = world((x, y, z) => (z === 0 && x >= 0 && x <= 11 && (y === 10 || y === 11)) || (x >= 20 && x <= 30 && y >= 8 && y <= 16 && z >= -6 && z <= 6));
  const trail = Array.from({ length: 11 }, (_, i) => ({ x: i + 0.5, y: 10, z: 0.5 }));
  const plan = openingSealPlan({ lookup, bot: { x: 11, y: 10, z: 0 }, trail, mobs: [] });
  assert.ok(!("why" in plan) && plan.cells.length === 0 && plan.back === 0, JSON.stringify(plan));
});

test("the cut: the surface under the open sky is no cave's side; a cell beyond reach is not filled", () => {
  // A one-wide shaft up from a tunnel to the open ground 4 above: its top under the sky, not a side to part from.
  const lookup = world((x, y, z) => (z === 0 && x >= 0 && x <= 6 && (y === 10 || y === 11)) || (x === 0 && z === 0 && y >= 10 && y <= 20) || y >= 15);
  const stands = wayStands(lookup, [{ x: 0.5, y: 10, z: 0.5 }, { x: 3.5, y: 10, z: 0.5 }], { x: 6, y: 10, z: 0 });
  assert.deepEqual(stands, [{ x: 6, y: 10, z: 0 }, { x: 3, y: 10, z: 0 }, { x: 0, y: 10, z: 0 }]);
  const kept = keptCells(lookup, stands);
  // Under the open sky as caves.ts's column rule reads it: nothing solid over the cell (the shaft opens to the sky).
  const sky = (x: number, y: number, z: number): boolean => y >= 15 || (x === 0 && z === 0 && y >= 10);
  assert.deepEqual(sealCut(lookup, stands[0], kept, [], 8, sky), [], "the sky over the shaft is not the far side");
  const cut = sealCut(lookup, stands[0], kept, [], 8);
  assert.equal(cut, null, "with the sky taken for the far side, the shaft's top is beyond reach: no seal");
});
