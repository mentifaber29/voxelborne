// 14x2: the stand beside frontier no seen way reaches (strongholdWalk.ts standBesideFrontier), on the stop the coordinator's
// review of 14x met in z14d-s4's copy: the bot at (-12878, 34, -6522) under the five-way crossing's floor (y 35), the
// crossing's inside (y 36 up) seen through the holes its digs made, 2 frontier groups, none reached.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FREE, SOLID } from "./caves";
import { ownFrontier, standBesideFrontier, walkReach, reachedFrontiers, walkKey, type StateAt } from "./strongholdWalk";

const O = { x: -12878, z: -6522 };
const key = (x: number, y: number, z: number): number => walkKey(x, y, z, O.x, O.z);
const decodeOf = (cells: Map<number, { x: number; y: number; z: number }>) => (k: number) => cells.get(k)!;

/**
 * The review's place: the bot's shaft at x -12878 (feet 34, head 35), the crossing's east wall at x -12879 dug at y 35
 * and 36, its floor (y 35) whole from x -12880 west, its inside free at y 36 and 37 for x -12880 and -12881; the unseen
 * further west (x -12882 at y 36, 37) is the frontier. Everything else rock.
 */
function place(): StateAt {
  const free = new Set<string>(["-12878,34,-6522", "-12878,35,-6522", "-12879,35,-6522", "-12879,36,-6522", "-12880,36,-6522", "-12880,37,-6522", "-12881,36,-6522", "-12881,37,-6522"]);
  const unseen = new Set<string>(["-12882,36,-6522", "-12882,37,-6522"]);
  return (x, y, z) => (free.has(`${x},${y},${z}`) ? FREE : unseen.has(`${x},${y},${z}`) ? 0 : SOLID);
}

test("the review's stop: the crossing's inside seen, no seen way up into it; the stand beside its frontier is inside it", () => {
  const stateAt = place();
  const cells = new Map([[key(-12882, 36, -6522), { x: -12882, y: 36, z: -6522 }], [key(-12882, 37, -6522), { x: -12882, y: 37, z: -6522 }]]);
  const group = { keys: [...cells.keys()], size: 2 };
  // The walk the eyes have seen: from the feet at 34, a step up to 35 in the hole, no further (36 is 2 over 34's floor).
  const nodes = walkReach(stateAt, { x: -12878, y: 34, z: -6522 }, O);
  assert.equal(reachedFrontiers(nodes, [group], O, stateAt).length, 0);
  const there = standBesideFrontier([group], decodeOf(cells), stateAt, { x: -12877.5, y: 34, z: -6521.5 }, () => false);
  assert.deepEqual(there?.stand, { x: -12881, y: 36, z: -6522 });
});

test("a stand within 1.5 of the feet, or one the caller skips (failed twice, or off the stronghold's floor), is not taken", () => {
  const stateAt = place();
  const cells = new Map([[key(-12882, 36, -6522), { x: -12882, y: 36, z: -6522 }]]);
  const group = { keys: [...cells.keys()], size: 1 };
  assert.equal(standBesideFrontier([group], decodeOf(cells), stateAt, { x: -12880.5, y: 36, z: -6521.5 }, () => false), null);
  assert.equal(standBesideFrontier([group], decodeOf(cells), stateAt, { x: -12877.5, y: 34, z: -6521.5 }, (s) => s.x === -12881), null);
});

test("of two groups, the nearer, a bigger one a little before a smaller", () => {
  // Two floors' open rows: a near small group and a far big one.
  const free = new Set<string>();
  for (let x = 0; x <= 30; x++) for (const y of [1, 2]) free.add(`${x},${y},0`);
  const stateAt: StateAt = (x, y, z) => (free.has(`${x},${y},${z}`) ? FREE : x === 31 || x === -1 ? 0 : SOLID);
  const near = new Map([[1, { x: -1, y: 1, z: 0 }]]);
  const far = new Map([[2, { x: 31, y: 1, z: 0 }], [3, { x: 31, y: 2, z: 0 }]]);
  const decode = (k: number) => near.get(k) ?? far.get(k)!;
  const here = { x: 5.5, y: 1, z: 0.5 };
  assert.deepEqual(standBesideFrontier([{ keys: [1], size: 2 }, { keys: [2, 3], size: 4 }], decode, stateAt, here, () => false)?.stand, { x: 0, y: 1, z: 0 });
  // A group 2,048 times bigger: 4 blocks a doubling outweighs the 19 blocks more to it.
  assert.deepEqual(standBesideFrontier([{ keys: [1], size: 2 }, { keys: [2, 3], size: 4096 }], decode, stateAt, here, () => false)?.stand, { x: 30, y: 1, z: 0 });
});

test("frontier seen through a hole, its floor unseen: the open cell beside it, not stood in (a goTo near it), when nothing dry is", () => {
  // The bot's shaft and a hole into a room whose floor the eyes did not see: the room's cells free, their floors unseen.
  const free = new Set<string>(["0,0,0", "0,1,0", "-1,1,0", "-2,1,0", "-2,2,0"]);
  const stateAt: StateAt = (x, y, z) => (free.has(`${x},${y},${z}`) ? FREE : (x === -2 && y === 0) || x === -3 ? 0 : SOLID);
  const cells = new Map([[7, { x: -3, y: 1, z: 0 }], [8, { x: -3, y: 2, z: 0 }]]);
  const there = standBesideFrontier([{ keys: [7, 8], size: 2 }], (k) => cells.get(k)!, stateAt, { x: 0.5, y: 0, z: 0.5 }, () => false);
  assert.deepEqual(there, { stand: { x: -2, y: 1, z: 0 }, group: { keys: [7, 8], size: 2 }, dry: false });
});

test("with the pie chart's lead, a stand its way first, up to 12 blocks", () => {
  // Two open rows, east and west of the bot, frontier at both ends: the west one nearer.
  const free = new Set<string>();
  for (let x = -10; x <= 20; x++) for (const y of [1, 2]) free.add(`${x},${y},0`);
  const stateAt: StateAt = (x, y, z) => (free.has(`${x},${y},${z}`) ? FREE : x === 21 || x === -11 ? 0 : SOLID);
  const cells = new Map([[1, { x: -11, y: 1, z: 0 }], [2, { x: 21, y: 1, z: 0 }]]);
  const decode = (k: number) => cells.get(k)!;
  const here = { x: 0.5, y: 1, z: 0.5 };
  const groups = [{ keys: [1], size: 2 }, { keys: [2], size: 2 }];
  assert.equal(standBesideFrontier(groups, decode, stateAt, here, () => false)?.stand.x, -10);
  assert.equal(standBesideFrontier(groups, decode, stateAt, here, () => false, undefined, 400, { x: 1, z: 0 })?.stand.x, 20);
});

test("14x3: a frontier group is the stronghold's own when a block of it the eyes have seen is within 2 of one of its cells", () => {
  const cells = new Map([[1, { x: 0, y: 0, z: 0 }], [2, { x: 1, y: 0, z: 0 }], [3, { x: 30, y: 0, z: 0 }]]);
  const decode = (k: number) => cells.get(k)!;
  // A brick 2 over the first cell (a corridor's roof over its middle): its own.
  assert.equal(ownFrontier([1, 2], decode, (x, y, z) => x === 0 && y === 2 && z === 0), true);
  // 3 off: not (a cave beside it).
  assert.equal(ownFrontier([1, 2], decode, (x, y, z) => x === 0 && y === 3 && z === 0), false);
  // Only the sampled cells are looked at: of 3 cells with a sample of 1, the first.
  assert.equal(ownFrontier([3, 1, 2], decode, (x) => x === 1, 1), false);
  assert.equal(ownFrontier([3, 1, 2], decode, (x) => x === 31, 1), true);
});
