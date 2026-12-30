// Round mode6 (docs/phases/mode6.md): where a called warden comes out (one place a column, as measured in the arena), the
// room counted so, carpets as a cell of the trap's plan, and the ground readied before the call.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isCarpet, kindOfBlock, spawnOfBlock } from "./sandTrap";
import {
  READY_ABOVE,
  READY_BELOW,
  ROOM_SHARE,
  SPAWN_COLUMNS,
  WOOL_USED,
  perShriek,
  pickupCell,
  planTrap,
  readyPlan,
  shrieksAsked,
  spawnCellOf,
  spawnOfKind,
  spawnPlaces,
  trapPlanKnobs,
  trapRoom,
  type Cell,
  type CellKind,
  type SpawnAt,
  type TrapPlan
} from "./sandTrapPlan";

const S: Cell = { x: 0, y: 64, z: 0 };
const key = (c: Cell): string => `${c.x},${c.y},${c.z}`;

/** A level floor of full blocks under y 64, the shrieker at S, air over it, and cells of the kinds given. */
function flat(other: Record<string, CellKind> = {}): (c: Cell) => CellKind {
  return (c) => other[key(c)] ?? (key(c) === key(S) ? "shrieker" : c.y < 64 ? "full" : "free");
}
const reads = (kindAt: (c: Cell) => CellKind): SpawnAt => (c) => spawnOfKind(kindAt(c));

function fits(plan: TrapPlan | { why: string }): TrapPlan {
  assert.ok(!("why" in plan), "why" in plan ? plan.why : "");
  return plan as TrapPlan;
}

test("mode6: a column's place is its highest cell with room over a full top, within 6 above and below the shrieker", () => {
  const ground = flat();
  // Open floor: the cell on it.
  assert.deepEqual(spawnCellOf(S, 2, -3, reads(ground)), { x: 2, y: 64, z: -3 });
  // The shrieker's own column: its top is no full face, and under it is the floor.
  assert.equal(spawnCellOf(S, 0, 0, reads(ground)), null);
  // A block floating 3 over the floor (the probe "over"): its top, not the floor under it.
  const over = flat({ [key({ x: -2, y: 67, z: 1 })]: "full" });
  assert.deepEqual(spawnCellOf(S, -2, 1, reads(over)), { x: -2, y: 68, z: 1 });
  // A pillar 4 high (the probe "onTop"): its top.
  const pillar: Record<string, CellKind> = {};
  for (let y = 64; y < 68; y++) pillar[key({ x: -2, y, z: 1 })] = "full";
  assert.deepEqual(spawnCellOf(S, -2, 1, reads(flat(pillar))), { x: -2, y: 68, z: 1 });
  // A top with no room for the warden's 2.9: the column gives none, not the floor below it.
  const low = flat({ [key({ x: -2, y: 67, z: 1 })]: "full", [key({ x: -2, y: 70, z: 1 })]: "full" });
  assert.equal(spawnCellOf(S, -2, 1, reads(low)), null);
  // A carpet: no place, and none over it.
  assert.equal(spawnCellOf(S, 3, 3, reads(flat({ [key({ x: 3, y: 64, z: 3 })]: "carpet" }))), null);
  // Higher than 6 over the shrieker the search does not begin: the floor under a ledge 7 up is the place.
  assert.deepEqual(spawnCellOf(S, 3, 3, reads(flat({ [key({ x: 3, y: 70, z: 3 })]: "full" }))), { x: 3, y: 64, z: 3 });
  // A pit: the floor 6 under the shrieker is still in reach, 7 under it no more.
  const pit = (depth: number) => (c: Cell): CellKind => (c.x === 4 && c.z === 4 ? (c.y < 64 - depth ? "full" : "free") : ground(c));
  assert.deepEqual(spawnCellOf(S, 4, 4, reads(pit(6))), { x: 4, y: 58, z: 4 });
  assert.equal(spawnCellOf(S, 4, 4, reads(pit(7))), null);
});

test("mode6: water and a low block in the warden's height give no place; a top slab is a floor", () => {
  const air = { open: true, topFull: false, wet: false, low: 1 };
  const stone = { open: false, topFull: true, wet: false, low: 0 };
  const column = (cells: Record<number, typeof air>): SpawnAt => (c) => cells[c.y] ?? (c.y < 64 ? stone : air);
  assert.deepEqual(spawnCellOf(S, 1, 1, column({})), { x: 1, y: 64, z: 1 });
  assert.equal(spawnCellOf(S, 1, 1, column({ 64: { ...air, wet: true } })), null);
  assert.equal(spawnCellOf(S, 1, 1, column({ 65: { ...air, wet: true } })), null);
  // A block whose lowest point is under 0.9 in the third cell (a slab), or over it (a trapdoor shut on top).
  assert.equal(spawnCellOf(S, 1, 1, column({ 66: { open: false, topFull: false, wet: false, low: 0 } })), null);
  // The slab in the third cell is the column's highest top: the warden comes out over it, if it has room there.
  assert.deepEqual(spawnCellOf(S, 1, 1, column({ 66: { open: false, topFull: false, wet: false, low: 0.9 } })), { x: 1, y: 64, z: 1 });
  // A top slab at 64: its top is a floor, the cell over it the place.
  assert.deepEqual(spawnCellOf(S, 1, 1, column({ 64: { open: false, topFull: true, wet: false, low: 0.5 } })), { x: 1, y: 65, z: 1 });
});

test("mode6: the room by column: one place a column, a ledge's top in place of the floor under it", () => {
  const open = trapRoom(S, flat());
  assert.equal(open.of, SPAWN_COLUMNS - 1);
  assert.equal(open.fits, open.of);
  // A ledge 6 over the floor along x 3 to 5: its 33 places are the ledge's, the floor's under it are none.
  const ledge = trapRoom(S, (c) => (c.y === 69 && c.x >= 3 ? "full" : flat()(c)));
  assert.equal(ledge.of, open.of);
  assert.equal(ledge.whys["a floor or ledge above the shrieker's"], 3 * 11);
  // The line: every cell with room on any level, the floor under the ledge too.
  trapPlanKnobs.byColumn = false;
  try {
    const line = trapRoom(S, (c) => (c.y === 69 && c.x >= 3 ? "full" : c.x === 0 && c.z === 0 && c.y === 64 ? "other" : c.y < 64 ? "full" : "free"));
    assert.equal(line.of, open.of + 3 * 11);
  } finally {
    trapPlanKnobs.byColumn = true;
  }
});

test("mode6: the chance a shriek brings a warden, and the shrieks a call waits for", () => {
  // One place of 121 columns: 15 % a shriek (measured: 9 wardens in 49 tries with one place left).
  assert.ok(Math.abs(perShriek(1) - 0.153) < 0.001, String(perShriek(1)));
  assert.ok(perShriek(120) > 0.999);
  assert.equal(perShriek(0), 0);
  assert.equal(shrieksAsked(120), 1);
  assert.equal(shrieksAsked(10), 2);
  assert.equal(shrieksAsked(3), 5);
  assert.equal(shrieksAsked(1), 12);
  assert.equal(shrieksAsked(0), 12);
});

test("mode6: a carpet is stood on, and in a side's lower cell it is shut by the wool set on it", () => {
  const cell: Cell = { x: 10, y: 64, z: -20 };
  // Every cell round the warden's a carpet, as on readied ground.
  const carpets = (c: Cell): CellKind => (c.y < 64 ? "full" : c.y === 64 && (c.x !== cell.x || c.z !== cell.z) ? "carpet" : "free");
  const plan = fits(planTrap(cell, { x: 6.5, z: -24.5 }, carpets));
  const set = [...plan.steps.flatMap((s) => s.set), ...plan.raise];
  // Nothing set into a carpet's cell; each side has its wool over the carpet.
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const side = set.filter((c) => c.x === cell.x + dx && c.z === cell.z + dz);
    assert.ok(!side.some((c) => c.y === 64), `side ${dx},${dz} keeps its carpet`);
    assert.ok(side.some((c) => c.y === 65), `side ${dx},${dz} has its wool`);
  }
  assert.equal(plan.wool, WOOL_USED - 4);
  // The last stand's carpet is taken up before the step there.
  assert.deepEqual(plan.uncarpet, plan.steps[plan.steps.length - 1].stand);
  // On bare floor there is none to take up.
  assert.equal(fits(planTrap(cell, { x: 6.5, z: -24.5 }, (c) => (c.y < 64 ? "full" : "free"))).uncarpet, null);
  // A carpet higher in a side is no ring.
  assert.ok("why" in planTrap(cell, { x: 6.5, z: -24.5 }, (c) => (c.y < 64 ? "full" : c.y === 65 && c.x === 11 && c.z === -20 ? "carpet" : "free")));
  // The knob off: the line (a carpet is something that is no full block).
  trapPlanKnobs.carpets = false;
  try {
    assert.ok("why" in planTrap(cell, { x: 6.5, z: -24.5 }, carpets));
  } finally {
    trapPlanKnobs.carpets = true;
  }
});

test("mode6: the ground readied: a carpet on each place where the trap does not fit, on the levels the body reaches", () => {
  // A wall 3 high along z 3 to 5 (a hall's side): the places beside it have no corners and no ring, and its top is 30
  // places 3 over the floor; a step 1 high at x -5 to -4; a ledge 6 high along x 5. The tops are out of the body's reach
  // from the floor (it sees no top over its eyes).
  const ground = (c: Cell): CellKind => {
    if (c.z >= 3 && c.y < 67) return "full";
    if (c.x <= -4 && c.y === 64) return "full";
    if (c.x === 5 && c.y === 69) return "full";
    return flat()(c);
  };
  const before = trapRoom(S, ground);
  const { carpets, room } = readyPlan(S, ground);
  const places = spawnPlaces(S, ground);
  // Every carpet is laid on a place where the trap did not fit, on the levels the body readies.
  for (const c of carpets) {
    const p = places.find((q) => key(q.cell) === key(c));
    assert.ok(p && !p.fits, `carpet at ${key(c)} on a place where the trap did not fit`);
    assert.ok(c.y - S.y <= READY_ABOVE && c.y - S.y >= -READY_BELOW, key(c));
  }
  // The places that fit are all left (the carpets on the step's top shut no ring beside it); of those that did not, only
  // the wall's top and the ledge's are left.
  assert.ok(carpets.length > 0 && room.of === before.of - carpets.length, JSON.stringify({ before, room, carpets: carpets.length }));
  assert.equal(room.fits, before.fits);
  assert.equal(room.of - room.fits, 30 + 11, JSON.stringify(room));
  assert.equal(room.whys["a floor or ledge above the shrieker's"], 30 + 11);
  assert.ok(before.fits / before.of < ROOM_SHARE && room.fits / room.of >= ROOM_SHARE, JSON.stringify({ before, room }));
  // Open floor needs none.
  assert.deepEqual(readyPlan(S, flat()).carpets, []);
});

test("mode6: a carpet over a hollow block shows the place under it, counted after the readying", () => {
  // At (2, 64, 2) a block on a hollow 3 high with floor under it: its top is a place 1 over the floor (no ring fits on a
  // block alone), the hollow's floor another once the top is carpeted, 4 under the shrieker's (out of the readying).
  const hollow = (c: Cell): CellKind => (c.x === 2 && c.z === 2 ? (c.y === 64 ? "full" : c.y >= 60 && c.y <= 63 ? (c.y === 60 ? "full" : "free") : c.y < 60 ? "full" : "free") : flat()(c));
  // Its cells 61 to 63 free, the floor at 60: the place over it at 65.
  assert.deepEqual(spawnCellOf(S, 2, 2, reads(hollow)), { x: 2, y: 65, z: 2 });
  const { carpets, room } = readyPlan(S, hollow);
  // The block's top, and the floor's cell between it and the shrieker (two of its four corners gone).
  assert.deepEqual(carpets.map(key), ["1,64,1", "2,65,2"]);
  assert.equal(room.whys["a floor below the shrieker's"], 1);
});

test("mode6: a block as the game reads it for a warden's place, and a carpet as the plan reads it", () => {
  const cube = [[0, 0, 0, 1, 1, 1]];
  assert.deepEqual(spawnOfBlock({ name: "air", shapes: [] } as never), { open: true, topFull: false, wet: false, low: 1 });
  assert.deepEqual(spawnOfBlock({ name: "deepslate_tiles", shapes: cube } as never), { open: false, topFull: true, wet: false, low: 0 });
  assert.equal(spawnOfBlock({ name: "sculk_shrieker", shapes: [[0, 0, 0, 1, 0.5, 1]] } as never).topFull, false);
  assert.deepEqual(spawnOfBlock({ name: "white_carpet", shapes: [[0, 0, 0, 1, 0.0625, 1]] } as never), { open: false, topFull: false, wet: false, low: 0 });
  assert.equal(spawnOfBlock({ name: "deepslate_tile_slab", shapes: [[0, 0.5, 0, 1, 1, 1]] } as never).topFull, true);
  assert.equal(spawnOfBlock({ name: "water", shapes: [] } as never).wet, true);
  assert.equal(spawnOfBlock({ name: "sculk_vein", shapes: [], getProperties: () => ({ waterlogged: true }) } as never).wet, true);
  assert.equal(spawnOfBlock({ name: "sculk_vein", shapes: [], getProperties: () => ({ waterlogged: false }) } as never).open, true);
  assert.equal(spawnOfBlock(null).open, false);
  assert.equal(isCarpet({ name: "white_carpet", shapes: [[0, 0, 0, 1, 0.0625, 1]] } as never), true);
  assert.equal(isCarpet({ name: "moss_carpet", shapes: [[0, 0, 0, 1, 0.0625, 1]] } as never), true);
  assert.equal(isCarpet({ name: "white_wool", shapes: cube } as never), false);
  assert.equal(kindOfBlock({ name: "gray_carpet", boundingBox: "block", shapes: [[0, 0, 0, 1, 0.0625, 1]] } as never), "carpet");
  trapPlanKnobs.carpets = false;
  try {
    assert.equal(kindOfBlock({ name: "gray_carpet", boundingBox: "block", shapes: [[0, 0, 0, 1, 0.0625, 1]] } as never), "other");
  } finally {
    trapPlanKnobs.carpets = true;
  }
});

test("mode6 pickup: the catalyst under a wool of the ring is fetched from a cell beside it, its own cell where one stands", () => {
  const cells = [
    { x: 1, y: 64, z: 0, steps: 5 },
    { x: 0, y: 64, z: 1, steps: 2 },
    { x: 3, y: 64, z: 0, steps: 1 },
    { x: 1, y: 66, z: 1, steps: 1 }
  ];
  // Under the wool at (0, 65, 0), on the carpet at (0, 64, 0): no cell of its own; the nearest beside it by steps.
  assert.deepEqual(pickupCell(cells, { x: 0.5, y: 64.06, z: 0.5 }), cells[1]);
  // Its own cell where the body stands there.
  assert.deepEqual(pickupCell([...cells, { x: 0, y: 64, z: 0, steps: 9 }], { x: 0.5, y: 64.06, z: 0.5 }), { x: 0, y: 64, z: 0, steps: 9 });
  // Two over the floor beside it is no pickup (the box grown 0.5 down), and 2 to the side neither.
  assert.equal(pickupCell([cells[2], cells[3]], { x: 0.5, y: 64.06, z: 0.5 }), null);
});

