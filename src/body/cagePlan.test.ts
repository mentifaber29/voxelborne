// The blaze cage's plan (5w) on the bisect fortress's two spawners (the fixture, as the arena lays
// it: the runs' cobblestone and anchors scrubbed), on a fortress spawner room in the open air as the
// game builds one, and on small cases: which room, which cells, the order (the roof first, the
// entrance last), every block placed from inside against a face the eyes see, the room closed after.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fortressGrid } from "./testing/fortressFixture";
import { cageExit, cellSight, chooseCage, chooseCageAsync, closing, emergencyWalls, fillable, key, kindOf, liftWanted, memoLookup, nextStep, openSlits, planFor, roomClosed, sideOf, simulate, walkInRoom, closedKind, type CellInfo, type CellLookup, type V3 } from "./cagePlan";

const FULL = new Set(["basalt", "nether_bricks", "magma_block", "netherrack", "blackstone", "nether_quartz_ore", "gravel", "nether_gold_ore", "ancient_debris", "warped_nylium", "glowstone", "spawner", "cobblestone", "obsidian", "stone"]);

function infoOf(name: string | undefined): CellInfo | null {
  if (name === undefined) return null;
  return { name, full: FULL.has(name) };
}

/** The fixture as the arena lays it (the runs' blocks scrubbed by the reset). */
function fixtureLookup(): CellLookup {
  const g = fortressGrid();
  return (x, y, z) => {
    const n = g.at(x, y, z);
    return infoOf(n === "cobblestone" || n === "respawn_anchor" ? "air" : n);
  };
}

const NEAR: V3 = { x: 10703, y: 63, z: 14571 };
const FAR: V3 = { x: 10765, y: 63, z: 14539 };

/** The plan's cells placed: the cells' lookup with them filled. */
function withPlaced(lookup: CellLookup, cells: V3[]): CellLookup {
  const placed = new Set(cells.map(key));
  return (x, y, z) => (placed.has(key({ x, y, z })) ? { name: "cobblestone", full: true } : lookup(x, y, z));
}

function closedAfter(lookup: CellLookup, interior: Parameters<typeof roomClosed>[0], cells: V3[]): ReturnType<typeof roomClosed> {
  const after = withPlaced(lookup, cells);
  return roomClosed(interior, (p) => closedKind(kindOf(after(p.x, p.y, p.z))));
}

test("the fixture's far spawner (an open platform, its fence ring): 3 high by default (the owner's, 5y) in 50 blocks with the roof first and one back fence swapped for its slit, 2 high 43 (33 and its ten slits); 4 high when asked 71; the kit's 64 less the emergency's 5 build 3 high; each closed after, open before", () => {
  const lookup = fixtureLookup();
  // The bot comes up the stairs from the west.
  const approach = { x: FAR.x - 6, y: 60, z: FAR.z };
  const three = chooseCage(lookup, FAR, approach);
  assert.equal(three.plan.height, 3);
  assert.deepEqual(three.heights.map((h) => [h.height, h.blocks, h.helpers, h.stuck]), [[3, 50, 2, 0], [2, 43, 10, 0]]);
  // The slit over the back fence's south corner (its cap out of every stand's reach): the fence swapped for a block, last.
  assert.deepEqual(three.order.filter((s) => s.cell.role === "swap").map((s) => key(s.cell.pos)), [`${FAR.x + 3},${FAR.y + 2},${FAR.z + 2}`]);
  assert.equal(three.order[three.order.length - 1].cell.role, "swap");
  const choice = chooseCage(lookup, FAR, approach, { height: 4 });
  assert.equal(choice.plan.height, 4);
  assert.deepEqual(choice.stuck, []);
  assert.deepEqual(choice.heights.map((h) => [h.height, h.blocks, h.helpers, h.stuck]), [[4, 71, 6, 0], [3, 50, 2, 0], [2, 43, 10, 0]]);
  assert.equal(closedAfter(lookup, choice.plan.interior, choice.order.map((s) => s.cell.pos)).closed, true);
  assert.equal(roomClosed(choice.plan.interior, (p) => closedKind(kindOf(lookup(p.x, p.y, p.z)))).closed, false);
  // 4 high: up on a block on the spawner (the step beside it the stair back), a block over a wall's top, the roof from there.
  const roles4 = choice.order.map((s) => s.cell.role);
  assert.ok(roles4.includes("rim"));
  assert.ok(choice.order.filter((s) => s.stand.y === FAR.y + 2).length >= 20, "much of it from the block on the spawner");
  assert.equal(roles4.filter((r) => r !== "swap").pop(), "entrance");

  const kit = chooseCage(lookup, FAR, approach, { blocks: 59 });
  assert.equal(kit.plan.height, 3);
  const { plan, order } = kit;
  assert.equal(order.length, 50);
  const roles = (r: string): number => order.filter((s) => s.cell.role === r).length;
  assert.deepEqual([roles("rim"), roles("roof"), roles("wall"), roles("entrance"), roles("swap")], [1, 25, 15, 8, 1]);
  // The roof first: a block over the back fence's corner (from a jump on the spawner's top), then the roof.
  assert.equal(order[0].cell.role, "rim");
  assert.ok(order[0].jump && order[0].stand.y === FAR.y + 1);
  assert.ok(order.slice(1, 26).every((s) => s.cell.role === "roof"));
  // Over the side fences: on the fences' posts (their tops are faces a player clicks).
  assert.ok(order.filter((s) => s.cell.role === "wall" && s.face.y === 1 && kindOf(lookup(s.support.x, s.support.y, s.support.z)) === "fence").length >= 5);
  const firstEntrance = order.findIndex((s) => s.cell.role === "entrance");
  assert.ok(order.slice(0, firstEntrance).every((s) => s.cell.role !== "entrance"));
  assert.equal(order.filter((s) => s.cell.role !== "swap").pop()?.cell.role, "entrance");
  assert.equal(closedAfter(lookup, plan.interior, order.map((s) => s.cell.pos)).closed, true);

  const two = chooseCage(lookup, FAR, approach, { height: 2 });
  assert.equal(two.plan.height, 2);
  assert.equal(two.order.length, 43);
  // Every fence of its top row (the ring at the spawner's level + 1, north and south) under an open cap's cell swapped for a block.
  assert.equal(two.order.filter((s) => s.cell.role === "swap").length, 10);
  // The roof at the fences' top started on the platform's own corner posts (no block on the spawner needed).
  assert.ok(two.order[0].jump && two.order[0].cell.role === "roof");
  assert.equal(closedAfter(lookup, two.plan.interior, two.order.map((s) => s.cell.pos)).closed, true);
});

test("the fixture's near spawner (in the rock under a basalt roof): 23 blocks at 3 (the rock is the roof) and at 4 when asked (the rock the room's top inside: no stand on the spawner, no head room over it), 43 at 2; the open side east, closed after", () => {
  const lookup = fixtureLookup();
  const choice = chooseCage(lookup, NEAR, { x: NEAR.x + 7, y: 60, z: NEAR.z });
  const { plan, stuck, order } = choice;
  assert.equal(plan.height, 3);
  assert.deepEqual(stuck, []);
  assert.deepEqual(choice.heights.map((h) => [h.height, h.blocks]), [[3, 23], [2, 43]], "2 high: 2 caps and 8 fences swapped on its top row");
  const four = chooseCage(lookup, NEAR, { x: NEAR.x + 7, y: 60, z: NEAR.z }, { height: 4 });
  assert.equal(four.plan.height, 4);
  assert.deepEqual(four.heights.map((h) => [h.height, h.blocks]), [[4, 23], [3, 23], [2, 43]]);
  // 5y: the basalt 3 above the floor: the spawner's top is a stand (the head's cell 2 over it is air), a block put on it is
  // not (the head would be in the basalt): no block on the spawner planned, no step beside it, no stand 2 up.
  assert.equal(four.plan.cells.some((c) => c.role === "lift" || c.role === "step"), false);
  assert.equal(four.plan.stands.some((s) => s.y === NEAR.y + 2), false);
  assert.equal(order.filter((s) => s.cell.role === "roof").length, 0, "the basalt is its roof");
  // Over the fences north and south (y 64) at the room's top (y 65): 5 each.
  assert.equal(order.filter((s) => s.cell.pos.y === 65 && (s.cell.pos.z === NEAR.z - 3 || s.cell.pos.z === NEAR.z + 3)).length, 10);
  assert.equal(order.filter((s) => s.cell.role === "entrance").length, 8);
  assert.equal(order[order.length - 1].cell.role, "entrance");
  assert.equal(closedAfter(lookup, plan.interior, order.map((s) => s.cell.pos)).closed, true);
});

/**
 * A fortress's spawner room in the open air, as the game builds one (the fortress's spawner piece,
 * the stairs to the north here): the platform 5 by 5 of nether bricks at y 62, the spawner at its
 * middle (0, 63, 0); a ring of bricks at y 63 three out on the east, west and south, the south's
 * fence 3 high (y 64 to 66, its top 3 wide), the east and west fences at y 64; the north open but for
 * its two corner bricks, the stairs going down north.
 */
function throne(posts = true): CellLookup {
  const cells = new Map<string, string>();
  const set = (x: number, y: number, z: number, name: string): void => void cells.set(key({ x, y, z }), name);
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) set(x, 62, z, "nether_bricks");
  for (let x = -3; x <= 3; x++) for (let z = -6; z <= 3; z++) for (let y = 55; y < 62; y++) set(x, y, z, "nether_bricks");
  // The stairs north: steps at 61, 60, 59 for z -3, -4, -5.
  for (let x = -2; x <= 2; x++) {
    set(x, 62, -3, "air");
    set(x, 61, -4, "air");
    set(x, 62, -4, "air");
    for (let y = 60; y <= 62; y++) set(x, y, -5, "air");
  }
  for (let z = -2; z <= 3; z++) {
    set(-3, 63, z, "nether_bricks");
    set(3, 63, z, "nether_bricks");
    set(-3, 64, z, "nether_brick_fence");
    set(3, 64, z, "nether_brick_fence");
  }
  for (let x = -2; x <= 2; x++) {
    set(x, 63, 3, "nether_bricks");
    set(x, 64, 3, "nether_brick_fence");
    if (Math.abs(x) <= 1) set(x, 65, 3, "nether_brick_fence");
  }
  set(-2, 65, 3, "nether_brick_fence");
  set(2, 65, 3, "nether_brick_fence");
  for (let x = -1; x <= 1; x++) set(x, 66, 3, "nether_brick_fence");
  set(-2, 63, -3, "nether_bricks");
  set(2, 63, -3, "nether_bricks");
  if (posts) {
    set(-2, 64, -2, "nether_brick_fence");
    set(2, 64, -2, "nether_brick_fence");
  }
  set(0, 63, 0, "spawner");
  return (x, y, z) => {
    if (Math.abs(x) > 12 || Math.abs(z) > 12 || y < 50 || y > 80) return null;
    return infoOf(cells.get(key({ x, y, z })) ?? "air");
  };
}

test("a fortress spawner room in the open air (the game's throne): 3 high by default, 4 high when asked, 2 high with its top row's fence slits closed; without its corner posts 2 high starts the roof on a block on the spawner", () => {
  const lookup = throne(true);
  const approach = { x: 0, y: 60, z: -7 };
  const three = chooseCage(lookup, { x: 0, y: 63, z: 0 }, approach);
  assert.equal(three.plan.height, 3);
  const choice = chooseCage(lookup, { x: 0, y: 63, z: 0 }, approach, { height: 4 });
  assert.deepEqual(choice.heights.map((h) => [h.height, h.stuck]), [[4, 0], [3, 0], [2, 0]]);
  // The blocks as 5w's (68, 49, 33) and the slits' (a cap or a swap for each fence of the top row under an open cell).
  const [b4, b3, b2] = choice.heights.map((h) => h.blocks);
  assert.ok(b4 >= 68 && b3 >= 49 && b2 >= 33 && b3 < b4, JSON.stringify(choice.heights));
  assert.equal(choice.plan.height, 4);
  assert.equal(choice.order.filter((s) => s.cell.role !== "swap").pop()?.cell.role, "entrance");
  assert.equal(closedAfter(lookup, choice.plan.interior, choice.order.map((s) => s.cell.pos)).closed, true);
  const bare = throne(false);
  const two = chooseCage(bare, { x: 0, y: 63, z: 0 }, approach, { height: 2 });
  assert.ok(two.order.filter((s) => s.cell.role !== "swap" && s.cell.role !== "cap").length >= 32, String(two.order.length));
  assert.equal(two.order[0].cell.role, "seed");
  assert.ok(two.order[1].jump && two.order[1].cell.role === "roof", "the roof's middle on the block on the spawner, from a jump");
  assert.equal(closedAfter(bare, two.plan.interior, two.order.map((s) => s.cell.pos)).closed, true);
  // 5 high: the top row over the stairs' side is out of every stand's eyes.
  const five = simulate(planFor(lookup, { x: 0, y: 63, z: 0 }, 5, approach), lookup);
  assert.ok(five.stuck.length > 0);
});

test("a spawner in a pocket of rock already closed: nothing to place", () => {
  const lookup: CellLookup = (x, y, z) => {
    const inside = Math.abs(x) <= 2 && Math.abs(z) <= 2 && y >= 63 && y <= 65;
    if (x === 0 && y === 63 && z === 0) return { name: "spawner", full: true };
    return inside ? { name: "air", full: false } : { name: "netherrack", full: true };
  };
  const choice = chooseCage(lookup, { x: 0, y: 63, z: 0 });
  assert.equal(choice.plan.height, 3, "3 by default (5y): the rock is the roof");
  assert.equal(choice.order.length, 0);
  assert.equal(choice.plan.cells.filter(closing).length, 0);
  assert.equal(roomClosed(choice.plan.interior, (p) => closedKind(kindOf(lookup(p.x, p.y, p.z)))).closed, true);
});

test("lava inside the room and fire inside are named; cells not known are planned as open", () => {
  const lookup: CellLookup = (x, y, z) => {
    if (x === 0 && y === 63 && z === 0) return { name: "spawner", full: true };
    if (x === 1 && y === 63 && z === 1) return { name: "lava", full: false };
    if (x === -1 && y === 63 && z === -1) return { name: "fire", full: false };
    if (y === 62) return { name: "nether_bricks", full: true };
    if (x === 3 && y === 63 && z === 0) return null;
    return { name: "air", full: false };
  };
  const plan = planFor(lookup, { x: 0, y: 63, z: 0 }, 2);
  assert.deepEqual(plan.lavaInside, [{ x: 1, y: 63, z: 1 }]);
  assert.deepEqual(plan.fireInside, [{ x: -1, y: 63, z: -1 }]);
  assert.ok(plan.cells.some((c) => c.pos.x === 3 && c.pos.y === 63 && c.pos.z === 0));
  assert.ok(fillable(kindOf(null)));
  assert.equal(kindOf({ name: "nether_brick_fence", full: false }), "fence");
  assert.equal(kindOf({ name: "oak_fence_gate", full: false }), "partial");
  assert.equal(kindOf({ name: "crimson_roots", full: false }), "open");
});

test("the emergency walls: in a corner of the room 2 high two sides at the feet and the head (4), 3 high one over the head too", () => {
  const lookup = throne();
  const choice = chooseCage(lookup, { x: 0, y: 63, z: 0 }, { x: 0, y: 60, z: -7 }, { height: 2 });
  const after = withPlaced(lookup, choice.order.map((s) => s.cell.pos));
  const world = { full: (p: V3) => kindOf(after(p.x, p.y, p.z)) === "full", open: (p: V3) => fillable(kindOf(after(p.x, p.y, p.z))) };
  const corner = emergencyWalls(choice.plan, world, { x: 2, y: 63, z: 2 });
  assert.ok(corner);
  // East (2 at x 3: brick and fence closed) and south (bricks and fences): the two inner sides, feet and head.
  assert.deepEqual(corner.cells.map(key).sort(), ["1,63,2", "1,64,2", "2,63,1", "2,64,1"].sort());
  const nearLookup = fixtureLookup();
  const near = chooseCage(nearLookup, NEAR, { x: NEAR.x + 7, y: 60, z: NEAR.z }, { height: 3 });
  const nearAfter = withPlaced(nearLookup, near.order.map((s) => s.cell.pos));
  const nearWorld = { full: (p: V3) => kindOf(nearAfter(p.x, p.y, p.z)) === "full", open: (p: V3) => fillable(kindOf(nearAfter(p.x, p.y, p.z))) };
  const best = emergencyWalls(near.plan, nearWorld);
  assert.ok(best);
  assert.equal(best.cells.length, 5, best.cells.map(key).join(" "));
  assert.ok(best.cells.some((c) => c.y === NEAR.y + 2), "over the head in a room 3 high");
});

test("5y: no block on the spawner to stand on where the head has no room over it, planned or now (n3-cage on fa52622: basalt above the head, tried without end)", () => {
  // The open throne, a room 4 high asked: the block on the spawner planned (the eyes over the walls' top).
  const lookup = throne(true);
  const spawner = { x: 0, y: 63, z: 0 };
  const plan = planFor(lookup, spawner, 4, { x: 0, y: 60, z: -7 });
  assert.ok(plan.cells.some((c) => c.role === "lift"));
  const open = (p: V3): boolean => fillable(kindOf(lookup(p.x, p.y, p.z)));
  const world = { full: (p: V3) => kindOf(lookup(p.x, p.y, p.z)) === "full", open, post: (p: V3) => kindOf(lookup(p.x, p.y, p.z)) === "fence" };
  assert.equal(liftWanted(plan, world), true, "wanted with the room over it");
  // A block put 3 over the floor above the spawner since (the head's room on the block on it): not wanted.
  const capped = { ...world, full: (p: V3) => (p.x === 0 && p.y === 66 && p.z === 0) || world.full(p), open: (p: V3) => !(p.x === 0 && p.y === 66 && p.z === 0) && open(p) };
  assert.equal(liftWanted(plan, capped), false);
  // Planned under a low roof: rock 3 above the floor over the whole room.
  const low: CellLookup = (x, y, z) => (y >= 66 && Math.abs(x) <= 4 && Math.abs(z) <= 4 ? { name: "basalt", full: true } : lookup(x, y, z));
  const under = planFor(low, spawner, 4, { x: 0, y: 60, z: -7 });
  assert.equal(under.cells.some((c) => c.role === "lift" || c.role === "step"), false);
  assert.deepEqual(under.stands.filter((s) => s.y > spawner.y).map(key), [key({ x: 0, y: 64, z: 0 })], "the spawner's top only");
});

test("5y: the slits of the walls' top row: a cap where a stand reaches it, else the fence swapped for a block; none open after the simulated build", () => {
  const lookup = fixtureLookup();
  const approach = { x: FAR.x - 6, y: 60, z: FAR.z };
  for (const height of [2, 3] as const) {
    const plan = planFor(lookup, FAR, height, approach);
    const sim = simulate(plan, lookup);
    const after = withPlaced(lookup, sim.order.map((s) => s.cell.pos));
    const world = { full: (p: V3) => kindOf(after(p.x, p.y, p.z)) === "full", open: (p: V3) => fillable(kindOf(after(p.x, p.y, p.z))), post: (p: V3) => kindOf(after(p.x, p.y, p.z)) === "fence" };
    const before = { full: (p: V3) => kindOf(lookup(p.x, p.y, p.z)) === "full", open: (p: V3) => fillable(kindOf(lookup(p.x, p.y, p.z))), post: (p: V3) => kindOf(lookup(p.x, p.y, p.z)) === "fence" };
    assert.ok(openSlits(plan, before).length > 0, `${height} high: slits before`);
    assert.deepEqual(openSlits(plan, world).map((c) => key(c.pos)), [], `${height} high: none after`);
    // Each swap is a fence of the walls' top row, placed against a face its stand's eyes see (the post's top below, or a block beside).
    for (const s of sim.order.filter((x) => x.cell.role === "swap")) {
      assert.equal(s.cell.pos.y, plan.interior.y1);
      assert.equal(kindOf(lookup(s.cell.pos.x, s.cell.pos.y, s.cell.pos.z)), "fence");
    }
    // A fence dug where its cell could not be filled again would leave a hole: the simulated room is closed.
    assert.equal(closedAfter(lookup, plan.interior, sim.order.map((s) => s.cell.pos)).closed, true);
  }
});

// 6g: the plan in slices (chooseCageAsync) and each cell read once (memoLookup). At a spawner 48 off in the
// vanilla profile the plan held the event loop 19 to 27 s (the server timed the bot out).
test("6g: the plan in slices is the plan: the same room, cells, order and costs as chooseCage on the fixture's spawners and the throne, each slice short", async () => {
  const cases: Array<{ name: string; lookup: CellLookup; spawner: V3; approach: V3; height?: 2 | 3 | 4 }> = [
    { name: "far", lookup: fixtureLookup(), spawner: FAR, approach: { x: FAR.x, y: 60, z: FAR.z - 9 } },
    { name: "far 4", lookup: fixtureLookup(), spawner: FAR, approach: { x: FAR.x, y: 60, z: FAR.z - 9 }, height: 4 },
    { name: "near", lookup: fixtureLookup(), spawner: NEAR, approach: { x: NEAR.x + 7, y: 60, z: NEAR.z } },
    { name: "throne", lookup: throne(true), spawner: { x: 0, y: 63, z: 0 }, approach: { x: 0, y: 60, z: -7 } },
    { name: "throne 2", lookup: throne(false), spawner: { x: 0, y: 63, z: 0 }, approach: { x: 0, y: 60, z: -7 }, height: 2 }
  ];
  for (const c of cases) {
    const options = c.height ? { height: c.height } : {};
    const sync = chooseCage(c.lookup, c.spawner, c.approach, options);
    // A lookup as slow as the vanilla profile's would make every step long: a pause after each step instead.
    let pauses = 0;
    const slices: number[] = [];
    const sliced = await chooseCageAsync(c.lookup, c.spawner, c.approach, { ...options, sliceMs: 0, pause: async () => void pauses++, onSlice: (ms) => slices.push(ms) });
    assert.deepEqual(sliced, sync, c.name);
    assert.ok(pauses >= sync.order.length, `${c.name}: given back after each step (${pauses} for ${sync.order.length} steps)`);
    // With the default slices the loop is given back once a slice has run 40 ms: a slice is that and one
    // step (15 ms at most on these, unloaded). A bound for a slow machine, against seconds coming back.
    const timed: number[] = [];
    const again = await chooseCageAsync(c.lookup, c.spawner, c.approach, { ...options, onSlice: (ms) => timed.push(ms) });
    assert.deepEqual(again, sync, c.name);
    assert.ok(Math.max(...timed) < 250, `${c.name}: the longest slice ${Math.max(...timed)} ms`);
  }
});

test("6g: each cell is read once in a plan, the answers as the lookup's", () => {
  let calls = 0;
  const cells = new Set<string>();
  const raw = fixtureLookup();
  const counted: CellLookup = (x, y, z) => {
    calls++;
    cells.add(key({ x, y, z }));
    return raw(x, y, z);
  };
  const memo = memoLookup(counted);
  for (let i = 0; i < 3; i++) for (const [x, y, z] of [[FAR.x, FAR.y, FAR.z], [FAR.x + 1, FAR.y, FAR.z], [0, -200, 0]]) assert.deepEqual(memo(x, y, z), raw(x, y, z));
  assert.equal(calls, 3, "three cells, each read once (an unknown one too)");
  calls = 0;
  cells.clear();
  const plain = chooseCage(counted, FAR, { x: FAR.x, y: 60, z: FAR.z - 9 });
  assert.equal(calls, cells.size, `${calls} reads for ${cells.size} cells`);
  assert.ok(calls < 1000, `${calls} reads`);
  assert.deepEqual(plain, chooseCage(raw, FAR, { x: FAR.x, y: 60, z: FAR.z - 9 }));
});


test("8x: the way out of the cage at the stop for food: a wall's column with a floor outside, the fewest to dig, the nearest; none over a drop, liquid or fire", () => {
  // A room 5 by 5 round a spawner at (0, 64, 0), 3 high: walls of cobblestone, a floor of nether bricks one below, the
  // floor outside only east of the room (x 3 to 4) and north of it (z -4 to -3); air elsewhere outside (a drop).
  const interior = { x0: -2, x1: 2, y0: 64, y1: 66, z0: -2, z1: 2 };
  const cells = new Map<string, string>();
  const set = (x: number, y: number, z: number, name: string): void => void cells.set(`${x},${y},${z}`, name);
  for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) {
    const inside = Math.abs(x) <= 2 && Math.abs(z) <= 2;
    set(x, 63, z, "nether_bricks");
    for (let y = 64; y <= 66; y++) set(x, y, z, inside ? "air" : "cobblestone");
    set(x, 67, z, "cobblestone");
  }
  set(0, 64, 0, "spawner");
  for (let z = -3; z <= 3; z++) set(4, 63, z, "nether_bricks");
  for (let x = -3; x <= 3; x++) set(x, 63, -4, "nether_bricks");
  const kind = (extra: Record<string, string> = {}) => (p: V3) => {
    const name = extra[key(p)] ?? cells.get(key(p)) ?? "air";
    return kindOf({ name, full: FULL.has(name) || name === "nether_bricks" });
  };
  // From the room's east side: out east, 2 to dig, the stand nearest.
  const east = cageExit(interior, kind(), { x: 2, y: 64, z: 1 });
  assert.deepEqual(east, { inner: { x: 2, y: 64, z: 1 }, feet: { x: 3, y: 64, z: 1 }, head: { x: 3, y: 65, z: 1 }, out: { x: 4, y: 64, z: 1 }, digs: 2 });
  // From the north-west corner: north (the floor outside there), not west (a drop).
  const north = cageExit(interior, kind(), { x: -2, y: 64, z: -2 });
  assert.deepEqual(north?.out, { x: -2, y: 64, z: -4 });
  // Walled in at a stand (an emergency's end): from that stand alone, out through the cage's wall beside it, not by the
  // opening elsewhere; a stand in the room's middle has none.
  const walledOpen = { "-1,64,3": "air", "-1,65,3": "air", "-1,63,4": "nether_bricks" };
  const fromCorner = cageExit(interior, kind(walledOpen), { x: 2, y: 64, z: -2 }, { x: 2, y: 64, z: -2 });
  assert.deepEqual(fromCorner && { inner: fromCorner.inner, digs: fromCorner.digs }, { inner: { x: 2, y: 64, z: -2 }, digs: 2 });
  assert.equal(cageExit(interior, kind(), { x: 1, y: 64, z: 0 }, { x: 1, y: 64, z: 0 }), null);
  // A column already open (the way in left open) before one to dig, however far.
  const opened = cageExit(interior, kind({ "-1,64,3": "air", "-1,65,3": "air", "-1,63,4": "nether_bricks" }), { x: 2, y: 64, z: -2 });
  assert.deepEqual(opened && { out: opened.out, digs: opened.digs }, { out: { x: -1, y: 64, z: 4 }, digs: 0 });
  // Lava in the wall, fire outside (as kindAt gives it: partial): not that column.
  const lava = cageExit(interior, kind({ "3,64,1": "lava" }), { x: 2, y: 64, z: 1 });
  assert.notDeepEqual(lava?.feet, { x: 3, y: 64, z: 1 });
  const fire = cageExit(interior, (p) => (key(p) === "4,64,1" ? "partial" : kind()(p)), { x: 2, y: 64, z: 1 });
  assert.notDeepEqual(fire?.out, { x: 4, y: 64, z: 1 });
  // A raised platform (the arena's far spawner): no floor outside at the room's level east, a floor 2 below it there; with
  // the north floor gone too, out east by the drop; a drop deeper than EXIT_DROP not.
  const raised = new Map(cells);
  for (let x = -3; x <= 3; x++) raised.delete(`${x},63,-4`);
  for (let z = -3; z <= 3; z++) {
    raised.delete(`4,63,${z}`);
    raised.set(`4,61,${z}`, "nether_bricks");
  }
  const kindRaised = (p: V3): ReturnType<typeof kindOf> => { const name = raised.get(key(p)) ?? "air"; return kindOf({ name, full: FULL.has(name) || name === "nether_bricks" }); };
  const down = cageExit(interior, kindRaised, { x: 2, y: 64, z: 0 });
  assert.deepEqual(down && { out: down.out, digs: down.digs }, { out: { x: 4, y: 62, z: 0 }, digs: 2 });
  // The wall's column with nothing under it (the platform's edge): one beside it with a block under it (closed again from
  // inside on the way back in).
  raised.delete("3,63,0");
  const supported = cageExit(interior, kindRaised, { x: 2, y: 64, z: 0 });
  assert.equal(supported?.out.x, 4);
  assert.notEqual(supported?.feet.z, 0);
  raised.set("3,63,0", "nether_bricks");
  for (let z = -3; z <= 3; z++) {
    raised.delete(`4,61,${z}`);
    raised.set(`4,59,${z}`, "nether_bricks");
  }
  assert.equal(cageExit(interior, kindRaised, { x: 2, y: 64, z: 0 }), null, "a drop of 4");
  // No floor outside anywhere: none.
  const noFloor = new Map(cells);
  for (let z = -3; z <= 3; z++) noFloor.delete(`4,63,${z}`);
  for (let x = -3; x <= 3; x++) noFloor.delete(`${x},63,-4`);
  assert.equal(cageExit(interior, (p) => { const name = noFloor.get(key(p)) ?? "air"; return kindOf({ name, full: FULL.has(name) || name === "nether_bricks" }); }, { x: 0, y: 64, z: 0 }), null);
});

// --- 9r: the middle wall (the owner, 2026-11-24: one more wall through the cage's middle, a 2-high opening in it) ---

/** The floor stands of a room (feet on its floor level, feet and head open, a full block under), as the lookup has them. */
function floorStands(lookup: CellLookup, interior: { x0: number; x1: number; y0: number; z0: number; z1: number }): V3[] {
  const out: V3[] = [];
  const k = (x: number, y: number, z: number): ReturnType<typeof kindOf> => kindOf(lookup(x, y, z));
  for (let x = interior.x0; x <= interior.x1; x++) for (let z = interior.z0; z <= interior.z1; z++) {
    const y = interior.y0;
    if (k(x, y - 1, z) === "full" && k(x, y, z) === "open" && k(x, y + 1, z) === "open") out.push({ x, y, z });
  }
  return out;
}

/** The floor stands reached on foot from `from` (steps to a side neighbour). */
function reached(stands: V3[], from: V3): Set<string> {
  const all = new Set(stands.map(key));
  const seen = new Set<string>([key(from)]);
  const queue = [from];
  while (queue.length) {
    const p = queue.shift()!;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const q = { x: p.x + dx, y: p.y, z: p.z + dz };
      if (all.has(key(q)) && !seen.has(key(q))) {
        seen.add(key(q));
        queue.push(q);
      }
    }
  }
  return seen;
}

test("9r: the far spawner with its middle wall: the room's 50 blocks as before, then 12 through the spawner's column (the plane x = the spawner's, parallel to the west face it came in by), its opening 2 high beside the spawner, after the slits; closed after; the halves joined by the opening alone", () => {
  const lookup = fixtureLookup();
  const approach = { x: FAR.x - 6, y: 60, z: FAR.z };
  const plain = chooseCage(lookup, FAR, approach);
  const choice = chooseCage(lookup, FAR, approach, { split: true });
  const split = choice.plan.split;
  assert.ok(split, JSON.stringify(choice.split));
  assert.equal(choice.plan.height, 3);
  assert.deepEqual([split.axis, split.at], ["x", FAR.x]);
  assert.deepEqual(split.opening, { x: FAR.x, y: FAR.y, z: FAR.z + 1 });
  // 5 cells along by 3 high, less the spawner's own and the opening's two.
  assert.equal(split.wall.length, 12);
  assert.ok(split.wall.every((p) => p.x === FAR.x && sideOf(split, p) === 0));
  assert.ok(!split.wall.some((p) => key(p) === key(FAR) || key(p) === key(split.opening) || key(p) === key({ ...split.opening, y: split.opening.y + 1 })));
  assert.ok(split.wall.some((p) => key(p) === key({ ...split.opening, y: split.opening.y + 2 })), "the cell over the opening is the wall's (a room 3 high)");
  assert.deepEqual(choice.split, { blocks: 12 });
  // The room's own build as without the wall (the same steps, the slit's swap last of them), then the wall.
  assert.equal(choice.order.length, plain.order.length + 12);
  assert.deepEqual(choice.order.slice(0, plain.order.length).map((s) => key(s.cell.pos)), plain.order.map((s) => key(s.cell.pos)));
  assert.ok(choice.order.slice(plain.order.length).every((s) => s.cell.role === "middle"));
  assert.deepEqual(choice.heights, plain.heights, "the height weighed without the wall");
  // Closed after; each half 2 wide with its own floor stands, reached from the other only through the opening.
  const after = withPlaced(lookup, choice.order.map((s) => s.cell.pos));
  assert.equal(roomClosed(choice.plan.interior, (p) => closedKind(kindOf(after(p.x, p.y, p.z)))).closed, true);
  for (const p of [split.opening, { ...split.opening, y: split.opening.y + 1 }]) assert.equal(kindOf(after(p.x, p.y, p.z)), "open");
  const stands = floorStands(after, choice.plan.interior);
  const west = stands.filter((s) => sideOf(split, s) === -1);
  const east = stands.filter((s) => sideOf(split, s) === 1);
  assert.ok(west.length >= 8 && east.length >= 8, `${west.length} and ${east.length}`);
  assert.equal(reached(stands, west[0]).size, stands.length, "both halves on foot through the opening");
  const shut = stands.filter((s) => key(s) !== key(split.opening));
  assert.ok(!reached(shut, west[0]).has(key(east[0])), "the opening the only way between them");
  // 2 high: its wall 2 high too (the opening's column the room's height), 7 blocks.
  const two = chooseCage(lookup, FAR, approach, { height: 2, split: true });
  assert.equal(two.plan.split?.wall.length, 7);
  assert.equal(two.split?.blocks, 7);
  assert.equal(closedAfter(lookup, two.plan.interior, two.order.map((s) => s.cell.pos)).closed, true);
});

test("9r: the plane follows the way in (the throne, its stairs north: z = the spawner's), a wall standing already decides it (found again from any side), and a cage closed before the split gets the wall alone", () => {
  const lookup = throne(true);
  const spawner = { x: 0, y: 63, z: 0 };
  const north = chooseCage(lookup, spawner, { x: 0, y: 60, z: -7 }, { split: true });
  assert.equal(north.plan.split?.axis, "z");
  assert.equal(north.plan.split?.at, 0);
  assert.equal(closedAfter(lookup, north.plan.interior, north.order.map((s) => s.cell.pos)).closed, true);
  // The far spawner's cage as built with its wall: planned again from the north, the same plane and opening, nothing to place.
  const fixture = fixtureLookup();
  const built = chooseCage(fixture, FAR, { x: FAR.x - 6, y: 60, z: FAR.z }, { split: true });
  const standing = withPlaced(fixture, built.order.map((s) => s.cell.pos));
  const again = chooseCage(standing, FAR, { x: FAR.x, y: 60, z: FAR.z - 9 }, { split: true });
  assert.deepEqual([again.plan.split?.axis, again.plan.split?.at, again.plan.split?.opening], ["x", FAR.x, built.plan.split?.opening]);
  assert.equal(again.order.length, 0);
  // A cage closed before 9r (no wall): the wall alone, 12 blocks, from inside.
  const old = withPlaced(fixture, chooseCage(fixture, FAR, { x: FAR.x - 6, y: 60, z: FAR.z }).order.map((s) => s.cell.pos));
  const upgrade = chooseCage(old, FAR, { x: FAR.x - 3, y: 63, z: FAR.z }, { split: true });
  assert.equal(upgrade.order.length, 12);
  assert.ok(upgrade.order.every((s) => s.cell.role === "middle"));
});

test("9r: no middle wall where no opening can be had (no floor beside the spawner along either plane) or the blocks do not reach: the room as before, said why", () => {
  const lookup = throne(true);
  const spawner = { x: 0, y: 63, z: 0 };
  // The floor under both planes' cells beside the spawner gone (air: a blaze or a bot falls through).
  const holes = new Set(["0,62,1", "0,62,-1", "0,62,2", "0,62,-2", "1,62,0", "-1,62,0", "2,62,0", "-2,62,0"]);
  const holed: CellLookup = (x, y, z) => (holes.has(key({ x, y, z })) ? { name: "air", full: false } : lookup(x, y, z));
  const none = chooseCage(holed, spawner, { x: 0, y: 60, z: -7 }, { split: true });
  assert.equal(none.plan.split, undefined);
  assert.match(String(none.split?.why), /no opening/);
  assert.equal(none.order.some((s) => s.cell.role === "middle"), false);
  // The fixture's far spawner with blocks for the room (50) and not for the wall (62).
  const fixture = fixtureLookup();
  const short = chooseCage(fixture, FAR, { x: FAR.x - 6, y: 60, z: FAR.z }, { split: true, blocks: 55 });
  assert.equal(short.plan.split, undefined);
  assert.equal(short.plan.height, 3);
  assert.match(String(short.split?.why), /62 blocks with it, 55 to spare/);
});

test("9r: no cell of the middle wall while a cell that closes the room is open (given up on too: the wall takes the spawner's top, a stand the walls over the entrance need)", () => {
  const lookup = fixtureLookup();
  const plan = planFor(lookup, FAR, 3, { x: FAR.x - 6, y: 60, z: FAR.z }, { split: true });
  const sim = simulate(plan, lookup);
  // Every cell placed but one entrance cell: nothing next but that cell, though the wall's cells are open.
  const entrance = sim.order.find((s) => s.cell.role === "entrance")!.cell.pos;
  const allBut = sim.order.filter((s) => s.cell.role !== "middle" && key(s.cell.pos) !== key(entrance)).map((s) => s.cell.pos);
  const after = withPlaced(lookup, allBut);
  const world = { full: (p: V3) => kindOf(after(p.x, p.y, p.z)) === "full", open: (p: V3) => fillable(kindOf(after(p.x, p.y, p.z))), post: (p: V3) => kindOf(after(p.x, p.y, p.z)) === "fence" };
  const sight = cellSight((p) => kindOf(after(p.x, p.y, p.z)));
  const from = { x: FAR.x - 1, y: FAR.y, z: FAR.z };
  assert.equal(nextStep(plan, world, sight, from)?.cell.role, "entrance");
  assert.equal(nextStep(plan, world, sight, from, new Set([key(entrance)])), null, "the entrance given up on: still no wall");
});

test("9r: the sides, the walk through the opening, the way out from the bot's own half first, the emergency's corner in its half", () => {
  const split = { axis: "x" as const, at: 0, wall: [], opening: { x: 0, y: 64, z: 1 } };
  assert.equal(sideOf(split, { x: -0.3, z: 5 }), -1);
  assert.equal(sideOf(split, { x: 0.5, z: 5 }), 0);
  assert.equal(sideOf(split, { x: 1, z: 5 }), 1);
  assert.equal(sideOf(split, { x: -1, z: 0 }), -1);
  assert.equal(walkInRoom({ x: -1.5, z: -1.5 }, { x: -1.5, z: 1.5 }, split), 3);
  // Across: to the opening's middle (0.5, 1.5) and on.
  assert.ok(Math.abs(walkInRoom({ x: -1.5, z: -1.5 }, { x: 2.5, z: -1.5 }, split) - 2 * Math.hypot(2, 3)) < 1e-9);
  // A closed room with its middle wall (x 0, the opening at z 1) on a platform, a floor outside only south of (-1, 64, 2) and
  // north of (1, 64, -2): from (-1, 64, -1) the one beyond the wall is nearer straight (2.2 against 3), the walk to it
  // through the opening longer (5.4): the bot's own half's.
  const interior = { x0: -2, x1: 2, y0: 64, y1: 66, z0: -2, z1: 2 };
  const kind = (p: V3): ReturnType<typeof kindOf> => {
    if (p.y === 63) return (Math.abs(p.x) <= 3 && Math.abs(p.z) <= 3) || key(p) === "-1,63,4" || key(p) === "1,63,-4" ? "full" : "open";
    const inside = Math.abs(p.x) <= 2 && Math.abs(p.z) <= 2 && p.y >= 64 && p.y <= 66;
    if (inside) return p.x === 0 && !(p.z === 1 && p.y <= 65) ? "full" : "open";
    const shell = Math.abs(p.x) <= 3 && Math.abs(p.z) <= 3 && p.y >= 64 && p.y <= 67;
    return shell ? "full" : "open";
  };
  const from = { x: -1, y: 64, z: -1 };
  const plain = cageExit(interior, kind, from);
  const withSplit = cageExit(interior, kind, from, undefined, split);
  assert.deepEqual(plain?.inner, { x: 1, y: 64, z: -2 }, "without the wall: the nearer straight");
  assert.deepEqual(withSplit?.inner, { x: -1, y: 64, z: 2 }, "with it: the bot's own half");
  // The emergency's corner: with `only`, in the bot's half alone.
  const lookup = throne(true);
  const choice = chooseCage(lookup, { x: 0, y: 63, z: 0 }, { x: -7, y: 60, z: 0 }, { split: true });
  const after = withPlaced(lookup, choice.order.map((s) => s.cell.pos));
  const world = { full: (p: V3) => kindOf(after(p.x, p.y, p.z)) === "full", open: (p: V3) => fillable(kindOf(after(p.x, p.y, p.z))) };
  const s = choice.plan.split!;
  for (const side of [-1, 1]) {
    const corner = emergencyWalls(choice.plan, world, undefined, (p) => sideOf(s, p) === side);
    assert.ok(corner);
    assert.equal(sideOf(s, corner.stand), side);
    assert.ok(corner.cells.length <= 5, corner.cells.map(key).join(" "));
  }
});
