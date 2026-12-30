// Round mode3 (docs/phases/mode3.md): the sand trap's pure half (sandTrapPlan.ts), the phase the reflexes read
// (trapPhase.ts) and how the skill reads a cell (sandTrap.ts kindOfBlock).
import assert from "node:assert/strict";
import { test } from "node:test";
import { BOOM_CLEAR } from "./deepDark";
import { ActionError } from "./errors";
import { REST_MS, REST_SPEED, atRest, awayWords, bodyReachesInto, kindOfBlock, trapFailure } from "./sandTrap";
import { HOLD_FROM, HOLD_TO, RAISED_HIGH, RING_HIGH, ROOM_SHARE, SAND_ASKED, WOOL_ASKED, WOOL_USED, buriedMove, holdCell, planTrap, sandOf, trapNeeds, trapPlanKnobs, trapRoom, woolOf, type Cell, type CellKind, type TrapPlan } from "./sandTrapPlan";
import { LEFT_MS, LEFT_WITHIN, leftHolds, type TrapPhase } from "./trapPhase";

const CELL: Cell = { x: 10, y: 64, z: -20 };
const key = (c: Cell): string => `${c.x},${c.y},${c.z}`;

/** A level floor of full blocks under y 64, air over it, and `other` cells of the kinds given. */
function flat(other: Record<string, CellKind> = {}): (c: Cell) => CellKind {
  return (c) => other[key(c)] ?? (c.y < 64 ? "full" : "free");
}

function fits(plan: TrapPlan | { why: string }): TrapPlan {
  assert.ok(!("why" in plan), "why" in plan ? plan.why : "");
  return plan as TrapPlan;
}

const beside = (a: Cell, b: Cell): boolean => Math.abs(a.x - b.x) + Math.abs(a.z - b.z) === 1;

test("mode3: on level floor the trap is the ring's 8, a step and a raised side, from three corners", () => {
  const plan = fits(planTrap(CELL, { x: 6.5, z: -24.5 }, flat()));
  assert.equal(plan.wool, WOOL_USED);
  assert.equal(WOOL_USED, 11);
  assert.equal(plan.steps.length, 3);
  const set = plan.steps.flatMap((s) => s.set);
  assert.equal(set.length, 4 * RING_HIGH);
  // The four sides, each 2 high, bottom first.
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const side = set.filter((c) => c.x === CELL.x + dx && c.z === CELL.z + dz);
    assert.deepEqual(side.map((c) => c.y), [CELL.y, CELL.y + 1], `side ${dx},${dz}`);
  }
  for (const step of plan.steps) {
    // A stand is a corner of the cell, on its level; what it sets is in the columns beside it.
    assert.equal(Math.abs(step.stand.x - CELL.x), 1);
    assert.equal(Math.abs(step.stand.z - CELL.z), 1);
    assert.equal(step.stand.y, CELL.y);
    for (const c of step.set) assert.ok(beside(c, step.stand), `${key(c)} beside ${key(step.stand)}`);
  }
  // From corner to corner through the side between them, which is set only from the corner arrived at.
  for (let i = 1; i < plan.steps.length; i++) {
    const [a, b] = [plan.steps[i - 1].stand, plan.steps[i].stand];
    const through = { x: (a.x + b.x) / 2, y: CELL.y, z: (a.z + b.z) / 2 };
    assert.ok(Number.isInteger(through.x) && Number.isInteger(through.z), "the corners are two apart along one side");
    assert.ok(plan.steps[i].set.some((c) => c.x === through.x && c.z === through.z), "closed from the corner arrived at");
    for (let j = 0; j < i; j++) assert.ok(!plan.steps[j].set.some((c) => c.x === through.x && c.z === through.z), "open while the body walks through it");
  }
});

test("mode3: the perch is the top of one side at the last corner, the sand goes over the cell against the other side raised to 4", () => {
  const plan = fits(planTrap(CELL, { x: 6.5, z: -24.5 }, flat()));
  const last = plan.steps[2].stand;
  assert.equal(plan.perch.y, CELL.y + RING_HIGH);
  assert.ok(beside(plan.perch, last) && beside(plan.perch, CELL), "the perch is a side's top beside the last corner");
  assert.deepEqual(plan.sandAt, { x: CELL.x, y: CELL.y + RAISED_HIGH - 1, z: CELL.z });
  assert.equal(plan.against.y, plan.sandAt.y);
  assert.ok(beside(plan.against, plan.sandAt) && beside(plan.against, last), "against the other side beside the last corner");
  assert.ok(plan.against.x !== plan.perch.x || plan.against.z !== plan.perch.z, "not the side the body stands on");
  assert.deepEqual(plan.raise, [
    { x: plan.against.x, y: CELL.y + 2, z: plan.against.z },
    { x: plan.against.x, y: CELL.y + 3, z: plan.against.z }
  ]);
  // The face the sand is set against looks at the perch's side of it: the body on the perch is on the cell's side of that face.
  const toCell = { x: CELL.x - plan.against.x, z: CELL.z - plan.against.z };
  const toPerch = { x: plan.perch.x - plan.against.x, z: plan.perch.z - plan.against.z };
  assert.ok(toCell.x * toPerch.x + toCell.z * toPerch.z > 0, "the perch lies on the side of the face the sand is set against");
});

test("mode3: the first stand is the corner nearest the body, whichever side it comes from", () => {
  for (const from of [{ x: 6.5, z: -24.5 }, { x: 14.5, z: -24.5 }, { x: 14.5, z: -15.5 }, { x: 6.5, z: -15.5 }, { x: 10.5, z: -27.5 }, { x: 17.5, z: -19.5 }]) {
    const plan = fits(planTrap(CELL, from, flat()));
    const first = plan.steps[0].stand;
    const off = (c: Cell): number => Math.hypot(c.x + 0.5 - from.x, c.z + 0.5 - from.z);
    for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) assert.ok(off(first) <= off({ x: CELL.x + dx, y: CELL.y, z: CELL.z + dz }) + 1e-6, `${JSON.stringify(from)}`);
  }
});

test("mode3: a side that is a wall already is left as it is, and no way round goes through it", () => {
  // A wall 2 high on the east side.
  const wall = { [key({ x: 11, y: 64, z: -20 })]: "full", [key({ x: 11, y: 65, z: -20 })]: "full" } as Record<string, CellKind>;
  const plan = fits(planTrap(CELL, { x: 6.5, z: -24.5 }, flat(wall)));
  const set = plan.steps.flatMap((s) => s.set);
  assert.ok(!set.some((c) => c.x === 11 && c.z === -20), "nothing set where the wall stands");
  assert.equal(set.length, 3 * RING_HIGH);
  for (let i = 1; i < plan.steps.length; i++) {
    const [a, b] = [plan.steps[i - 1].stand, plan.steps[i].stand];
    assert.ok(!((a.x + b.x) / 2 === 11 && (a.z + b.z) / 2 === -20), "no walk through the wall");
  }
});

test("mode3: no trap where a low block stands in the ring, a corner has no floor, or the room over it is shut", () => {
  const carpet = planTrap(CELL, { x: 6.5, z: -24.5 }, flat({ [key({ x: 10, y: 64, z: -21 })]: "other" }));
  assert.ok("why" in carpet && /no full block stands in the ring's cell/.test(carpet.why), JSON.stringify(carpet));
  // Every corner over a hole.
  const holes: Record<string, CellKind> = {};
  for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) holes[key({ x: CELL.x + dx, y: 63, z: CELL.z + dz })] = "free";
  const noFloor = planTrap(CELL, { x: 6.5, z: -24.5 }, flat(holes));
  assert.ok("why" in noFloor && /no full block to stand on/.test(noFloor.why), JSON.stringify(noFloor));
  // A ceiling 3 over the floor.
  const low = planTrap(CELL, { x: 6.5, z: -24.5 }, (c) => (c.y < 64 || c.y >= 67 ? "full" : "free"));
  assert.ok("why" in low && /no room/.test(low.why), JSON.stringify(low));
  // With a ceiling 5 over the floor it fits (the body's head on the perch reaches 3.8).
  fits(planTrap(CELL, { x: 6.5, z: -24.5 }, (c) => (c.y < 64 || c.y >= 69 ? "full" : "free")));
});

test("mode3: the room a shrieker's ground gives the trap: all of open floor, little of a floor of carpets or a corridor", () => {
  const shrieker: Cell = { x: 0, y: 64, z: 0 };
  const open = trapRoom(shrieker, flat({ [key(shrieker)]: "other" }));
  assert.equal(open.of, 11 * 11 - 1);
  // The places beside the shrieker have it in their ring or at a corner: all the others fit.
  assert.ok(open.fits >= open.of - 8 && open.fits / open.of >= ROOM_SHARE, JSON.stringify(open));
  // Every second cell a carpet: no ring is free of one.
  const carpets = trapRoom(shrieker, (c) => (c.y < 64 ? "full" : c.y === 64 && (c.x + c.z) % 2 === 0 ? "other" : "free"));
  assert.equal(carpets.fits, 0);
  assert.ok(carpets.of > 0);
  // A corridor 3 wide between walls: a warden comes out in it, and no ring fits beside the walls... its middle row has the walls as its sides.
  const corridor = trapRoom(shrieker, (c) => (c.y < 64 || Math.abs(c.z) > 1 ? "full" : c.x === 0 && c.z === 0 && c.y === 64 ? "other" : "free"));
  assert.ok(corridor.of > 0 && corridor.fits / corridor.of < ROOM_SHARE, JSON.stringify(corridor));
  // Nothing to come out on.
  assert.deepEqual(trapRoom(shrieker, () => "free"), { fits: 0, of: 0, whys: {} });
  // A ledge 6 over the floor, 3 wide along one side: a warden comes out on it too (the tests' city: 5 beside its shrieker
  // and 6 above), and the trap, built from the shrieker's floor, fits at none of its places.
  const ledgeAt = (top: number) => (c: Cell): CellKind => (c.y < 64 || (c.y === top && c.x >= 3) ? "full" : c.x === 0 && c.z === 0 && c.y === 64 ? "other" : "free");
  const ledge = trapRoom(shrieker, ledgeAt(69));
  // mode6: one place a column, the ledge's top in place of the floor under it (sandTrapMode6.test.ts has the line).
  assert.equal(ledge.of, open.of);
  assert.equal(ledge.whys["a floor or ledge above the shrieker's"], 3 * 11);
  // The reasons are counted without their cells.
  assert.ok(Object.keys(carpets.whys).every((why) => !/\(-?\d+, /.test(why)) && Object.values(carpets.whys).reduce((a, b) => a + b, 0) === carpets.of, JSON.stringify(carpets.whys));
  assert.ok(ledge.fits <= open.fits && ledge.fits > 0, JSON.stringify(ledge));
  // One higher it is out of a called warden's reach: the floor's places alone.
  assert.equal(trapRoom(shrieker, ledgeAt(70)).of, open.of);
});

test("mode3: what the trap needs of what is carried", () => {
  assert.equal(trapNeeds({ white_wool: WOOL_ASKED, sand: SAND_ASKED }), null);
  assert.equal(trapNeeds({ white_wool: 7, gray_wool: 5, red_sand: 2, gravel: 2 }), null);
  assert.match(trapNeeds({ white_wool: 11, sand: 4 }) ?? "", /12 wool of any colour \(11 carried\)/);
  assert.match(trapNeeds({ white_wool: 12, sand: 3 }) ?? "", /4 sand, red sand or gravel \(3 carried\)/);
  assert.match(trapNeeds({ cobblestone: 64 }) ?? "", /12 wool.*and 4 sand/);
  assert.equal(woolOf({ white_wool: 5, gray_wool: 9, sand: 4 }), "gray_wool");
  assert.equal(woolOf({ sand: 4 }), null);
  assert.equal(sandOf({ gravel: 3, red_sand: 1 }), "red_sand");
  assert.equal(sandOf({ white_wool: 3 }), null);
});

test("mode3: buried, the body is out of the boom's reach and no further than a still player held the warden", () => {
  assert.ok(HOLD_FROM > BOOM_CLEAR && HOLD_TO >= HOLD_FROM + 2);
  assert.equal(buriedMove(false, 3), "gone");
  assert.equal(buriedMove(true, 1.5), "retreat");
  assert.equal(buriedMove(true, HOLD_FROM - 0.1), "retreat");
  assert.equal(buriedMove(true, HOLD_FROM), "hold");
  assert.equal(buriedMove(true, HOLD_TO), "hold");
  assert.equal(buriedMove(true, HOLD_TO + 3), "nearer");
  const trap = { x: 0, y: 64, z: 0 };
  const cells = [
    { x: 5, y: 64, z: 0, steps: 5 },
    { x: 18, y: 64, z: 0, steps: 30 },
    { x: 0, y: 64, z: 19, steps: 22 },
    { x: 30, y: 64, z: 0, steps: 12 }
  ];
  assert.deepEqual(holdCell(cells, trap), cells[2], "the nearest by the way within the band");
  assert.deepEqual(holdCell([cells[0], cells[3]], trap), cells[3], "none in the band: the nearest out of the boom");
  assert.deepEqual(holdCell([cells[0], { x: 9, y: 64, z: 0, steps: 9 }], trap), { x: 9, y: 64, z: 0, steps: 9 }, "none out of it: the farthest");
  assert.equal(holdCell([], trap), null);
});

test("mode3: the phase a call left holds only for a buried warden in its cell, the body near, its time not over", () => {
  const phase = (over: Partial<TrapPhase>): TrapPhase => ({ phase: "buried", cell: { x: 0, y: 64, z: 0 }, since: 1000, running: false, ...over });
  const read = { now: 2000, off: 18, wardenIn: true };
  assert.equal(leftHolds({ phase: phase({}), ...read }), true);
  assert.equal(leftHolds({ phase: phase({}), ...read, wardenIn: false }), false);
  assert.equal(leftHolds({ phase: phase({}), ...read, off: LEFT_WITHIN + 1 }), false);
  assert.equal(leftHolds({ phase: phase({}), ...read, now: 1000 + LEFT_MS + 1 }), false);
  assert.equal(leftHolds({ phase: phase({ phase: "build" }), ...read }), false);
  // While a call runs the phase is the skill's, whatever else.
  assert.equal(leftHolds({ phase: phase({ phase: "call", running: true }), ...read, wardenIn: false, off: 99 }), true);
});

test("mode3: a cell as the plan reads it", () => {
  const cube = [[0, 0, 0, 1, 1, 1]];
  assert.equal(kindOfBlock(null), "other");
  assert.equal(kindOfBlock({ name: "air", boundingBox: "empty", shapes: [] } as never), "free");
  assert.equal(kindOfBlock({ name: "deepslate_tiles", boundingBox: "block", shapes: cube } as never), "full");
  assert.equal(kindOfBlock({ name: "white_wool", boundingBox: "block", shapes: cube } as never), "full");
  // mode5: the shrieker is a kind of its own (a side of the ring with wool over it).
  assert.equal(kindOfBlock({ name: "sculk_shrieker", boundingBox: "block", shapes: [[0, 0, 0, 1, 0.5, 1]] } as never), "shrieker");
  // mode6: a carpet is a kind of its own (stood on, a side of the ring with wool on it); sandTrapMode6.test.ts has the line.
  assert.equal(kindOfBlock({ name: "gray_carpet", boundingBox: "block", shapes: [[0, 0, 0, 1, 0.0625, 1]] } as never), "carpet");
  // A sculk vein's cell takes a clicked block (measured: CLICKED_OVER); a carpet's does not.
  assert.equal(kindOfBlock({ name: "sculk_vein", boundingBox: "empty", shapes: [] } as never), "free");
  assert.equal(kindOfBlock({ name: "water", boundingBox: "empty", shapes: [] } as never), "other");
});

test("mode5: a warden that comes out beside its shrieker: the shrieker is a side of the ring, shut by the wool over it", () => {
  // The second wave's case: the shrieker at (0, 64, 0), the warden in the cell west of it.
  const shrieker: Cell = { x: 0, y: 64, z: 0 };
  const ground = flat({ [key(shrieker)]: "shrieker" });
  for (const cell of [{ x: -1, y: 64, z: 0 }, { x: 1, y: 64, z: 0 }, { x: 0, y: 64, z: -1 }, { x: 0, y: 64, z: 1 }]) {
    const plan = fits(planTrap(cell, { x: 0.5, z: 0.5 }, ground));
    const set = [...plan.steps.flatMap((s) => s.set), ...plan.raise];
    // Nothing is set into the shrieker's cell; the cell over it is, from a stand beside it.
    assert.ok(!set.some((c) => key(c) === key(shrieker)), "the shrieker stays");
    assert.ok(set.some((c) => c.x === 0 && c.z === 0 && c.y === 65), "wool over the shrieker");
    // The other three sides 2 high as ever.
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const side = { x: cell.x + dx, z: cell.z + dz };
      if (side.x === 0 && side.z === 0) continue;
      assert.deepEqual(plan.steps.flatMap((s) => s.set).filter((c) => c.x === side.x && c.z === side.z).map((c) => c.y), [64, 65], `side ${dx},${dz}`);
    }
    // No stand on the shrieker and no walk through its cell.
    for (const step of plan.steps) assert.notEqual(key(step.stand), key(shrieker));
    for (let i = 1; i < plan.steps.length; i++) {
      const [a, b] = [plan.steps[i - 1].stand, plan.steps[i].stand];
      assert.notEqual(key({ x: (a.x + b.x) / 2, y: 64, z: (a.z + b.z) / 2 }), key(shrieker), "no walk through the shrieker's cell");
    }
    // One wool less than on open floor (the shrieker's lower cell).
    assert.ok(plan.wool === WOOL_USED - 1, String(plan.wool));
  }
  // A shrieker higher in a side, or two sides of them the walk has to go through, is no ring.
  assert.ok("why" in planTrap({ x: 5, y: 64, z: 5 }, { x: 0, z: 0 }, flat({ [key({ x: 5, y: 65, z: 4 })]: "shrieker" })));
  assert.ok("why" in planTrap({ x: 5, y: 64, z: 5 }, { x: 0, z: 0 }, flat({ [key({ x: 5, y: 64, z: 4 })]: "shrieker", [key({ x: 5, y: 64, z: 6 })]: "shrieker", [key({ x: 4, y: 64, z: 5 })]: "shrieker" })));
  // The room on open floor counts the four places beside the shrieker now: every place fits.
  const open = trapRoom(shrieker, ground);
  assert.equal(open.fits, open.of);
  // The knob off: the line (no trap with the shrieker in the ring).
  trapPlanKnobs.shriekerSide = false;
  try {
    assert.ok("why" in planTrap({ x: -1, y: 64, z: 0 }, { x: 0.5, z: 0.5 }, ground));
    assert.equal(trapRoom(shrieker, ground).fits, open.of - 4);
  } finally {
    trapPlanKnobs.shriekerSide = true;
  }
});

test("mode5: how the skill's retreat after a failed try ended, in words for the model", () => {
  const r = { blocks: 31, seconds: 74, off: 33 };
  // Back in the ground: the warnings stay, and so does the sneaking.
  const dug = awayWords("dug", r);
  assert.match(dug, /went 31 blocks from it, quietly, and waited out of its smell: the warden went back into the ground 74 s after the try failed/);
  assert.match(dug, /mc\.sneakTo/);
  // Still out after the wait: where it is, what ends its stay, and no walk back.
  const out = awayWords("out", r);
  assert.match(out, /waited 74 s out of its smell, 33 blocks from it: the warden is still out/);
  assert.match(out, /nobody within 24 blocks of it every way/);
  assert.match(out, /do not walk back toward it or its shrieker/);
  // It attacks: the flight is the body's, and no second try at it.
  const attacks = awayWords("attacks", r);
  assert.match(attacks, /the warden attacks: the body's own flight has it now/);
  assert.match(attacks, /no call of mc\.buryWarden while it is out/);
  // No way further: said with where the body is.
  assert.match(awayWords("near", r), /found no way further, 33 blocks from it: still within its smell \(24 blocks every way\)/);
  assert.match(awayWords("gone", { ...r, off: null }), /the warden is no longer seen 74 s after the try failed/);
  // None of them tells the model to walk away itself at once (the words of before the round, which the reflex cut).
  for (const end of ["dug", "gone", "attacks", "out"] as const) assert.doesNotMatch(awayWords(end, r), /Get away from it now/);
});

test("mode5: whatever stops the trap round a warden that is out is a failure the retreat takes", () => {
  const at = { x: -13643.5, y: -51, z: -2556.5 };
  // The skill's own failure, which says where the warden is: as it is.
  const own = new ActionError("failed", "the warden came out at (-13644, -51, -2557), where the sand trap has no room: a wall", { warden: { x: -13644, y: -51, z: -2557 } });
  assert.equal(trapFailure(own, at), own);
  // The first city's run: the server's refusal of a wool over a sculk vein, a plain error of the click.
  const refused = trapFailure(new Error("Server refused to place white_wool at (-13643, -51, -2557): the block is still sculk_vein"), at);
  assert.equal(refused.code, "failed");
  assert.deepEqual(refused.data.warden, { x: -13644, y: -51, z: -2557 });
  assert.match(refused.message, /the sand trap round the warden that came out at \(-13644, -51, -2557\) was not finished: Server refused to place white_wool/);
  assert.match(String(refused.data.next), /another sculk shrieker/);
  // An action's error of another kind (a wool the body could not set): its code is said.
  const other = trapFailure(new ActionError("cannot_place", "no face to click at (1, 2, 3)"), at);
  assert.equal(other.code, "failed");
  assert.match(other.message, /was not finished: cannot_place: no face to click at \(1, 2, 3\)/);
  // A failure of the skill's that names no warden (none of the trap's) is wrapped too: the warden is out all the same.
  assert.deepEqual(trapFailure(new ActionError("failed", "no wool left"), at).data.warden, { x: -13644, y: -51, z: -2557 });
});

test("mode5: a body off its corner's middle reaches into the side it is to shut", () => {
  // The first city's run: the body at its corner (-13644, -51, -2557), 0.2 off the middle toward the side at x -13643.
  const side: Cell = { x: -13643, y: -51, z: -2557 };
  assert.equal(bodyReachesInto({ x: -13643.3, y: -51, z: -2556.6 }, side), true);
  // At the middle of its corner: clear of both sides beside it.
  assert.equal(bodyReachesInto({ x: -13643.5, y: -51, z: -2556.5 }, side), false);
  assert.equal(bodyReachesInto({ x: -13643.5, y: -51, z: -2556.5 }, { x: -13644, y: -51, z: -2556 }), false);
  // Where the precise walk lets go (0.15 off): clear with the slack.
  assert.equal(bodyReachesInto({ x: -13643.35, y: -51, z: -2556.5 }, side), false);
  // The slack off: only a real overlap counts (0.2 off the middle the body's side lies on the edge itself).
  assert.equal(bodyReachesInto({ x: -13643.31, y: -51, z: -2556.6 }, side, 0), false);
  assert.equal(bodyReachesInto({ x: -13643.25, y: -51, z: -2556.6 }, side, 0), true);
  // A cell over the head or under the feet, and the ring's second layer beside the head.
  assert.equal(bodyReachesInto({ x: -13643.3, y: -51, z: -2556.6 }, { ...side, y: -49 }), false);
  assert.equal(bodyReachesInto({ x: -13643.3, y: -51, z: -2556.6 }, { ...side, y: -52 }), false);
  assert.equal(bodyReachesInto({ x: -13643.3, y: -51, z: -2556.6 }, { ...side, y: -50 }), true);
});

test("mode9: the coast after the walk to the first stand takes the body into the side it is to shut", () => {
  // mode8's second wave at city A: at the stand (-13665, -51, -2562) at its middle, the wool for (-13664, -51, -2562);
  // 2.2 s later, the click refused, the body had coasted 0.26 on along the walk's line from the shrieker.
  const a: Cell = { x: -13664, y: -51, z: -2562 };
  assert.equal(bodyReachesInto({ x: -13664.5, y: -51, z: -2561.5 }, a), false, "clear where the walk ended");
  assert.equal(bodyReachesInto({ x: -13664.24, y: -51, z: -2561.44 }, a, 0), true, "in the cell where it came to rest");
  // City D: the stand (-16564, -51, -3487), the wool for (-16564, -51, -3488), 0.28 of coast.
  const d: Cell = { x: -16564, y: -51, z: -3488 };
  assert.equal(bodyReachesInto({ x: -16563.51, y: -51, z: -3486.48 }, d), false, "clear where the walk ended");
  assert.equal(bodyReachesInto({ x: -16563.37, y: -51, z: -3486.72 }, d, 0), true, "in the cell where it came to rest");
});

test("mode9: a body is still for the wool's check on the ground under 0.01 a tick", () => {
  assert.equal(REST_SPEED, 0.01);
  // A walking pace let go (0.216 a tick, 0.546 of it kept a tick on stone): under the mark after 6 ticks, not 5.
  const pace = (ticks: number): number => 0.216 * 0.546 ** ticks;
  assert.equal(atRest({ onGround: true, velocity: { x: pace(5), z: 0 } }), false);
  assert.equal(atRest({ onGround: true, velocity: { x: pace(6) * 0.8, z: pace(6) * 0.6 } }), true);
  // What it coasts on from there is under the check's slack (0.03).
  assert.ok((pace(6) * 0.546) / (1 - 0.546) < 0.03);
  assert.equal(atRest({ onGround: false, velocity: { x: 0, z: 0 } }), false, "not in the air");
  assert.ok(REST_MS >= 300, "a walk's pace comes under the mark in 6 ticks");
});
