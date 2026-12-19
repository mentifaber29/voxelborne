// The boat descent's physics and decisions (5t): the boat's ticks as the vanilla client runs them,
// the edges found, the ride judged safe or not (lava, fire, a wall, a ceiling, out of sight).
import assert from "node:assert/strict";
import { test } from "node:test";
import { BOAT_FORWARD, BOAT_GRAVITY, boatTick, floorFriction, planRide, yawToward, NO_INPUT, type BoatState, type BoatWorld } from "./boatPhysics";
import { BOAT_MIN_DROP, boatIntoPlayer, boatWorldOf, findEdges, judgeRide, placeable, planFromEdge, score, type DropView, type EdgeCandidate } from "./boatDrop";

const FULL = [[0, 0, 0, 1, 1, 1]];
const SOUL = [[0, 0, 0, 1, 0.875, 1]];
const solid = new Set(["netherrack", "stone", "blackstone", "basalt", "magma_block", "barrier", "cactus"]);

/** A world from a map of cells ("x,y,z" -> name); unlisted cells air, out of `loaded` not loaded. */
function world(blocks: Map<string, string>, options: { unseen?: (x: number, y: number, z: number) => boolean; loaded?: (x: number, y: number, z: number) => boolean } = {}): DropView {
  return {
    block(x, y, z) {
      if (options.loaded && !options.loaded(x, y, z)) return null;
      const name = blocks.get(`${x},${y},${z}`) ?? "air";
      const shapes = name === "soul_sand" ? SOUL : solid.has(name) ? FULL : [];
      return { name, shapes };
    },
    seen(x, y, z) {
      return !options.unseen?.(x, y, z);
    }
  };
}

/**
 * A cliff: a ledge of netherrack (its top at `top`) for x <= 0, the ground (`floor`) at y 0 (top 1)
 * everywhere, x from -6 to 12, z from -6 to 6.
 */
function cliff(top: number, floor = "netherrack", extra: Record<string, string> = {}): Map<string, string> {
  const m = new Map<string, string>();
  for (let x = -6; x <= 12; x++) {
    for (let z = -6; z <= 6; z++) {
      m.set(`${x},0,${z}`, floor);
      m.set(`${x},-1,${z}`, "netherrack");
      if (x <= 0) for (let y = 1; y < top; y++) m.set(`${x},${y},${z}`, "netherrack");
    }
  }
  for (const [k, v] of Object.entries(extra)) m.set(k, v);
  return m;
}

const edgeAt = (top: number): EdgeCandidate => ({ floor: { x: 0, y: top - 1, z: 0 }, dir: { x: 1, z: 0 }, stand: { x: -1, y: top, z: 0 }, aim: { x: 0.85, y: top, z: 0.5 }, yaw: yawToward(1, 0), driveYaw: yawToward(1, 0), walk: 0, openBelow: top - 1 });

test("the boat's ticks: forward on netherrack reaches 0.1 a tick (friction 0.6), in the air the fall gains 0.04 a tick with no drag", () => {
  const w = boatWorldOf(world(cliff(1)));
  let s: BoatState = { x: 5.5, y: 1, z: 0.5, vx: 0, vy: 0, vz: 0, yaw: yawToward(1, 0), turnRate: 0, onGround: true, status: "on_land" };
  s = boatTick(s, { ...NO_INPUT, forward: true }, w);
  assert.ok(Math.abs(s.vx - BOAT_FORWARD * 0.6) < 1e-9 || Math.abs(s.x - 5.5 - BOAT_FORWARD) < 1e-9, `first tick moves 0.04: ${s.x}`);
  for (let i = 0; i < 40; i++) s = boatTick(s, { ...NO_INPUT, forward: true }, w);
  assert.ok(Math.abs(s.vx - 0.1) < 0.002, `steady 0.1 a tick: ${s.vx}`);
  assert.equal(s.y, 1, "on the ground");
  // In the open air, at rest: vy -0.04, -0.08, ... and no horizontal drift.
  const air = boatWorldOf(world(new Map()));
  let f: BoatState = { x: 0.5, y: 50, z: 0.5, vx: 0, vy: 0, vz: 0, yaw: 0, turnRate: 0, onGround: false, status: "in_air" };
  for (let i = 1; i <= 10; i++) {
    f = boatTick(f, NO_INPUT, air);
    assert.ok(Math.abs(f.vy + BOAT_GRAVITY * i) < 1e-9, `tick ${i}: vy ${f.vy}`);
  }
  assert.ok(Math.abs(50 - f.y - (BOAT_GRAVITY * 10 * 11) / 2) < 1e-9, `fell 2.2 in 10 ticks: ${50 - f.y}`);
  assert.equal(f.status, "in_air");
});

test("ground friction: the mean of the blocks under the box; none in the air; soul sand slows to 0.4", () => {
  const ice = new Map<string, string>([["0,0,0", "netherrack"]]);
  const w: BoatWorld = (x, y, z) => {
    const n = ice.get(`${x},${y},${z}`) ?? (y === 0 && x === 1 && z === 0 ? "blue_ice" : "air");
    return { name: n, shapes: n === "air" ? [] : FULL, friction: n === "blue_ice" ? 0.989 : 0.6, speedScale: 1 };
  };
  assert.ok(Math.abs((floorFriction(w, 1.0, 1, 0.5) ?? 0) - (0.6 + 0.989) / 2) < 1e-6, "half on netherrack, half on blue ice");
  assert.equal(floorFriction(w, 5, 1, 0.5), 0, "nothing under it");
  const soul = boatWorldOf(world(cliff(1, "soul_sand")));
  let s: BoatState = { x: 5.5, y: 0.875, z: 0.5, vx: 0, vy: 0, vz: 0, yaw: yawToward(1, 0), turnRate: 0, onGround: true, status: "on_land" };
  for (let i = 0; i < 30; i++) s = boatTick(s, { ...NO_INPUT, forward: true }, soul);
  assert.ok(s.vx < 0.03, `soul sand holds it back: ${s.vx}`);
});

test("a ride off a 20-high ledge: forward held about a dozen ticks, let go in the air, lands 20 down about 2 out from the edge, the cells passed listed", () => {
  const view = world(cliff(21));
  const plan = planFromEdge(edgeAt(21), view);
  assert.equal(plan.outcome, "landed");
  assert.ok(plan.driveTicks >= 8 && plan.driveTicks <= 16, `drive ticks ${plan.driveTicks}`);
  assert.ok(Math.abs(plan.drop - 20) < 1e-9, `drop ${plan.drop}`);
  // The edge is at x 1: off it once the box (0.6875 each side) is past it, then the speed it had dies out in the air.
  assert.ok(plan.landing!.x > 2.2 && plan.landing!.x < 3.5, `lands ${plan.landing!.x}`);
  assert.ok(plan.cells.has("1,20,0") && plan.cells.has("2,10,0") && plan.cells.has("3,1,0"), "the column's cells are among those passed");
  assert.ok(!plan.cells.has("1,5,0"), "clear of the cliff's foot by then");
});

test("judged safe: a clean cliff of 20 onto netherrack, soul sand, blackstone; 3 is too small", () => {
  for (const floor of ["netherrack", "soul_sand", "blackstone"]) {
    const view = world(cliff(21, floor));
    const v = judgeRide(planFromEdge(edgeAt(21), view), view);
    assert.ok(v.ok, `${floor}: ${JSON.stringify(v)}`);
  }
  const low = world(cliff(4));
  const v = judgeRide(planFromEdge(edgeAt(4), low), low);
  assert.ok(!v.ok && v.kind === "small", JSON.stringify(v));
  assert.equal(BOAT_MIN_DROP, 4);
});

test("refused: lava where it lands, lava within 1 of the landing, lava under the blocks it lands on, fire beside, lava falling on the way", () => {
  const top = 21;
  const base = planFromEdge(edgeAt(top), world(cliff(top)));
  const lx = Math.floor(base.landing!.x);
  // The landing floor itself lava: the boat comes down in it (no floor there) and the cells say so.
  const inLava: Record<string, string> = {};
  for (let x = 1; x <= 6; x++) for (let z = -3; z <= 3; z++) inLava[`${x},0,${z}`] = "lava";
  const v1 = judgeRide(planFromEdge(edgeAt(top), world(cliff(top, "netherrack", inLava))), world(cliff(top, "netherrack", inLava)));
  assert.ok(!v1.ok && v1.kind === "unsafe" && /lava/.test(v1.why), JSON.stringify(v1));
  // Lava beside the landing (one cell past the footprint, at the boat's level).
  const beside = { [`${lx + 2},1,0`]: "lava" };
  const vb = world(cliff(top, "netherrack", beside));
  const v2 = judgeRide(planFromEdge(edgeAt(top), vb), vb);
  assert.ok(!v2.ok && /lava/.test(v2.why) && /within 1/.test(v2.why), JSON.stringify(v2));
  // Lava two cells past: allowed.
  const far = world(cliff(top, "netherrack", { [`${lx + 4},1,0`]: "lava" }));
  assert.ok(judgeRide(planFromEdge(edgeAt(top), far), far).ok, "lava 3 off is not within 1");
  // Lava under the block it lands on.
  const under = world(cliff(top, "netherrack", { [`${lx},-1,0`]: "lava" }));
  const v3 = judgeRide(planFromEdge(edgeAt(top), under), under);
  assert.ok(!v3.ok && /lava/.test(v3.why), JSON.stringify(v3));
  // Fire beside the landing.
  const fire = world(cliff(top, "netherrack", { [`${lx},1,2`]: "fire" }));
  const v4 = judgeRide(planFromEdge(edgeAt(top), fire), fire);
  assert.ok(!v4.ok && /fire/.test(v4.why), JSON.stringify(v4));
  // A lava fall across the column.
  const flow = world(cliff(top, "netherrack", { "1,10,0": "lava", "2,10,0": "lava" }));
  const v5 = judgeRide(planFromEdge(edgeAt(top), flow), flow);
  assert.ok(!v5.ok && /on the way down/.test(v5.why), JSON.stringify(v5));
  // Magma under the landing: lands on it (a sneaking player takes no harm from magma).
  const magma = world(cliff(top, "magma_block"));
  assert.ok(judgeRide(planFromEdge(edgeAt(top), magma), magma).ok, "onto magma");
});

test("refused: a ledge ahead in the column (the ride lands on it: a small drop, or it is judged where it lands), a low ceiling at the rider's head, a wall in the boat's room", () => {
  const top = 21;
  // An outcrop 3 under the edge across the column: the boat lands on it, 3 down.
  const out: Record<string, string> = {};
  for (let x = 1; x <= 4; x++) for (let z = -2; z <= 2; z++) out[`${x},${top - 4},${z}`] = "netherrack";
  const vo = world(cliff(top, "netherrack", out));
  const v1 = judgeRide(planFromEdge(edgeAt(top), vo), vo);
  assert.ok(!v1.ok && v1.kind === "small", JSON.stringify(v1));
  // A block over the edge at head height.
  const roof = world(cliff(top, "netherrack", { [`1,${top + 1},0`]: "netherrack" }));
  const v2 = judgeRide(planFromEdge(edgeAt(top), roof), roof);
  assert.ok(!v2.ok && /rider's head/.test(v2.why), JSON.stringify(v2));
  // A wall beside the edge cell at the boat's height: no room to place it.
  const wall = world(cliff(top, "netherrack", { [`0,${top},1`]: "netherrack" }));
  assert.match(placeable(wall, edgeAt(top).aim) ?? "", /boat's room/);
  assert.equal(placeable(world(cliff(top)), edgeAt(top).aim), null);
});

test("by sight (the vanilla profile): the way down or the ground unseen is refused as unseen; seen, it goes", () => {
  const top = 21;
  const m = cliff(top);
  const base = planFromEdge(edgeAt(top), world(m));
  const lx = Math.floor(base.landing!.x);
  // The ground out of sight: the plan cannot rest on it.
  const groundHidden = world(m, { unseen: (x, y) => y <= 0 });
  const v1 = judgeRide(planFromEdge(edgeAt(top), groundHidden), groundHidden);
  assert.ok(!v1.ok && v1.kind === "unseen", JSON.stringify(v1));
  // Half the column out of sight.
  const columnHidden = world(m, { unseen: (x, y) => x >= 1 && y > 5 && y < 12 });
  const v2 = judgeRide(planFromEdge(edgeAt(top), columnHidden), columnHidden);
  assert.ok(!v2.ok && v2.kind === "unseen", JSON.stringify(v2));
  // A ring cell on the cliff's side unseen: allowed (counted); lava there would not be seen.
  const sideHidden = world(m, { unseen: (x, y) => x === lx - 1 && y === 1 && lx - 1 >= 1 });
  const v3 = judgeRide(planFromEdge(edgeAt(top), sideHidden), sideHidden);
  assert.ok(v3.ok, JSON.stringify(v3));
  // Not loaded below: unknown.
  const unloaded = world(m, { loaded: (x, y) => y > 5 });
  const v4 = judgeRide(planFromEdge(edgeAt(top), unloaded), unloaded);
  assert.ok(!v4.ok && v4.kind === "unknown", JSON.stringify(v4));
});

test("edges found: the ledge's rim cells facing the drop, standing one behind; a step down is no edge; nearest first; none off a pillar's top", () => {
  const top = 21;
  const view = world(cliff(top));
  // Within 4 of x -1: the map's west end (x -6, open beyond it) is not in range.
  const edges = findEdges(view, { x: -1, y: top, z: 0 }, { maxDistance: 4 });
  assert.ok(edges.length > 0);
  for (const e of edges) {
    assert.equal(e.floor.x, 0, "the rim");
    assert.deepEqual(e.dir, { x: 1, z: 0 });
    assert.equal(e.stand.x, -1, "one behind");
  }
  assert.deepEqual(edges[0].floor, { x: 0, y: top - 1, z: 0 }, "the nearest first");
  // A step of 2 is no edge.
  const step = world(cliff(3));
  assert.equal(findEdges(step, { x: -1, y: 3, z: 0 }, { maxDistance: 3 }).length, 0);
  // A pillar's top (one block): stands on it.
  const m = new Map<string, string>();
  for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) m.set(`${x},0,${z}`, "netherrack");
  for (let y = 1; y <= 10; y++) m.set(`0,${y},0`, "netherrack");
  // A pillar's top (one block): no edge, there is no floor to stand on clear of the boat (the server
  // refuses a boat placed into its placer: 5t's first n5 run).
  const stats = { noStand: 0 };
  assert.equal(findEdges(world(m), { x: 0, y: 11, z: 0 }, { maxDistance: 3, stats }).length, 0, "no way off a pillar's top");
  assert.equal(stats.noStand, 4, "its four sides counted as edges with no stand");
});

test("where to stand: behind on soul sand (top 0.875) as on a full block; beside the edge block on a ridge, the boat placed at an angle and turned to the way off; never in the boat's room", () => {
  const top = 21;
  // Soul sand behind the rim, along the whole ledge's second row.
  const soul: Record<string, string> = {};
  for (let z = -6; z <= 6; z++) soul[`-1,${top - 1},${z}`] = "soul_sand";
  const e1 = findEdges(world(cliff(top, "netherrack", soul)), { x: -3, y: top, z: 0 }, { maxDistance: 3, dirs: [{ x: 1, z: 0 }] }).find((e) => e.floor.z === 0)!;
  assert.deepEqual([e1.stand.x, e1.stand.z], [-1, 0], "behind, on the soul sand");
  assert.ok(Math.abs(e1.yaw - e1.driveYaw) < 1e-9, "placed straight");
  // A ridge one block wide along x at z 0, 20 up, open to the north and the south.
  const m = new Map<string, string>();
  for (let x = -6; x <= 12; x++) for (let z = -6; z <= 6; z++) m.set(`${x},0,${z}`, "netherrack");
  for (let x = -6; x <= 6; x++) for (let y = 1; y < top; y++) m.set(`${x},${y},0`, "netherrack");
  const ridge = world(m);
  const south = findEdges(ridge, { x: 0, y: top, z: 0 }, { maxDistance: 2, dirs: [{ x: 0, z: 1 }] }).find((e) => e.floor.x === 0)!;
  assert.ok(south, "an edge off the ridge's side");
  assert.equal(south.stand.z, 0, "beside the edge block, on the ridge");
  assert.notEqual(south.stand.x, 0);
  assert.ok(Math.abs(south.yaw - south.driveYaw) > 30, `placed at an angle: yaw ${south.yaw.toFixed(1)} against ${south.driveYaw}`);
  const plan = planFromEdge(south, ridge);
  assert.equal(plan.outcome, "landed", JSON.stringify({ outcome: plan.outcome, at: plan.landing }));
  assert.ok(plan.landing!.z > 1.2 && plan.drop === 20, `off the south side 20 down: ${JSON.stringify(plan.landing)} ${plan.drop}`);
  assert.ok(judgeRide(plan, ridge).ok);
  // The boat's room and the bot's box.
  assert.equal(boatIntoPlayer({ x: 0.85, y: 21, z: 0.5 }, { x: 0.5, y: 21, z: 0.5 }), true, "on the edge block itself");
  assert.equal(boatIntoPlayer({ x: 0.85, y: 21, z: 0.5 }, { x: -0.5, y: 21, z: 0.5 }), false, "a block behind");
  assert.equal(boatIntoPlayer({ x: 0.85, y: 21, z: 0.5 }, { x: -0.1, y: 21, z: 0.5 }), true, "at the front of the block behind: too near");
});

test("a block beside the edge at the boat's height: the aim shifted to the other side so the boat fits; blocks on both sides (a gap of one): no edge there", () => {
  const top = 21;
  const one = world(cliff(top, "netherrack", { [`0,${top},1`]: "netherrack" }));
  const e = findEdges(one, { x: -3, y: top, z: 0 }, { maxDistance: 3, dirs: [{ x: 1, z: 0 }] }).find((c) => c.floor.z === 0)!;
  assert.ok(e, "still an edge");
  assert.ok(e.aim.z < 0.5 - 0.1, `shifted away from the block at z 1: aim z ${e.aim.z}`);
  assert.equal(placeable(one, e.aim), null);
  assert.ok(judgeRide(planFromEdge(e, one), one).ok, "and the ride goes");
  const both = world(cliff(top, "netherrack", { [`0,${top},1`]: "netherrack", [`0,${top},-1`]: "netherrack" }));
  const stats = { noStand: 0 };
  assert.equal(findEdges(both, { x: -3, y: top, z: 0 }, { maxDistance: 3, dirs: [{ x: 1, z: 0 }], stats }).filter((c) => c.floor.z === 0 && c.floor.x === 0).length, 0);
  assert.ok(stats.noStand >= 1);
});

test("well inside: a landing on a shelf with a further drop beside it is refused (5t run 6: the bot fell 15.6 off a shelf after the boat was broken)", () => {
  const top = 31;
  // A shelf 3 wide at y 10 (top 11) from x 1 to 3 under the edge; beyond it the drop goes on to the ground at y 0.
  const shelf: Record<string, string> = {};
  for (let x = 1; x <= 3; x++) for (let z = -6; z <= 6; z++) shelf[`${x},10,${z}`] = "netherrack";
  const view = world(cliff(top, "netherrack", shelf));
  const plan = planFromEdge(edgeAt(top), view);
  assert.equal(plan.outcome, "landed");
  assert.equal(plan.landing!.y, 11, "comes down on the shelf");
  const v = judgeRide(plan, view);
  assert.ok(!v.ok && /on a ledge/.test(v.why), JSON.stringify(v));
  // The shelf wide enough (to x 8): inside, allowed.
  for (let x = 4; x <= 8; x++) for (let z = -6; z <= 6; z++) shelf[`${x},10,${z}`] = "netherrack";
  const wide = world(cliff(top, "netherrack", shelf));
  assert.ok(judgeRide(planFromEdge(edgeAt(top), wide), wide).ok);
});

test("a drop toward the target scores better than a nearer one away from it", () => {
  const near: EdgeCandidate = { ...edgeAt(21), walk: 1 };
  const far: EdgeCandidate = { ...edgeAt(21), walk: 6, dir: { x: -1, z: 0 } };
  const toward = { x: 30, z: 0 };
  assert.ok(score(near, { x: 2, y: 1, z: 0 }, toward) < score(far, { x: -10, y: 1, z: 0 }, toward));
  assert.ok(score(near, null) < score(far, null), "without a target the shorter walk");
});

test("a ride the boat cannot leave (a lip at the edge) is blocked, not a fall", () => {
  const top = 21;
  // A lip a block past the edge, at the boat's height, over an open cell: the boat runs into it still over the ledge.
  const lip = world(cliff(top, "netherrack", { [`2,${top},0`]: "netherrack", [`2,${top},1`]: "netherrack", [`2,${top},-1`]: "netherrack" }));
  const plan = planRide({ x: 0.85, y: top, z: 0.5, yaw: yawToward(1, 0) }, boatWorldOf(lip), { maxDriveTicks: 40 });
  assert.equal(plan.outcome, "never_fell");
  const v = judgeRide(plan, lip);
  assert.ok(!v.ok && v.kind === "blocked", JSON.stringify(v));
});

test("goTo's boat (5t part 2): only to a goal 4 or more below, with a boat, at most 2 descents, never in a flight or a fight; a lowest landing y refused", async () => {
  const { boatMayHelp, MAX_BOAT_DESCENTS } = await import("./nav");
  const { setReacting } = await import("./reacting");
  const { Vec3 } = await import("vec3");
  const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
  slots[36] = { name: "oak_boat", count: 2 };
  const bot = { entity: { position: new Vec3(0.5, 60, 0.5) }, inventory: { slots }, entities: {} } as unknown as import("mineflayer").Bot;
  const ctx = { bot, activity: { fighting: false } } as unknown as import("./context").ActionContext;
  assert.equal(boatMayHelp(ctx, { x: 20, y: 30, z: 0 }, {}, 0), true, "30 below, a boat");
  assert.equal(boatMayHelp(ctx, { x: 20, y: 57, z: 0 }, {}, 0), false, "3 below: a walk or a step down");
  assert.equal(boatMayHelp(ctx, { x: 20, y: 30, z: 0 }, { boat: false }, 0), false, "switched off");
  assert.equal(boatMayHelp(ctx, { x: 20, y: 30, z: 0 }, {}, MAX_BOAT_DESCENTS), false, "two descents already");
  (ctx.activity as { fighting: boolean }).fighting = true;
  assert.equal(boatMayHelp(ctx, { x: 20, y: 30, z: 0 }, {}, 0), false, "in a fight");
  (ctx.activity as { fighting: boolean }).fighting = false;
  setReacting(bot, "flee");
  assert.equal(boatMayHelp(ctx, { x: 20, y: 30, z: 0 }, {}, 0), false, "a reflex steers the bot");
  // 5r's flight from a dangerous group walks by goTo under its takeOver's mark: no boat in it either.
  setReacting(bot, "flee_group");
  assert.equal(boatMayHelp(ctx, { x: 20, y: 30, z: 0 }, {}, 0), false, "5r's flight from a group");
  setReacting(bot, null);
  slots[36] = null;
  assert.equal(boatMayHelp(ctx, { x: 20, y: 30, z: 0 }, {}, 0), false, "no boat");
  // The lowest landing: the 20 drop onto the ground at y 1 refused under y 5.
  const view = world(cliff(21));
  const v = judgeRide(planFromEdge(edgeAt(21), view), view, { lowestY: 5 });
  assert.ok(!v.ok && /under y 5/.test(v.why), JSON.stringify(v));
});

test("the fortress search with a boat: a vantage far below weighs a third of the way down it costs on foot", async () => {
  const { scoreVantage } = await import("./fortressSearch");
  const base = { here: { x: 0.5, y: 90, z: 0.5 }, heading: { x: 1, z: 0 }, visited: [], failed: [], avoid: [] };
  const cell = { x: 40, y: 56, z: 0, floor: "netherrack" };
  const onFoot = scoreVantage(cell, base)!;
  const byBoat = scoreVantage(cell, { ...base, boat: true })!;
  assert.ok(byBoat > onFoot, `${byBoat} against ${onFoot}`);
  assert.ok(Math.abs(byBoat - onFoot - (90 - 12 - 56) * (0.8 - 0.25)) < 1e-9);
  // Level or above: the same either way.
  const level = { x: 40, y: 88, z: 0, floor: "netherrack" };
  assert.equal(scoreVantage(level, { ...base, boat: true }), scoreVantage(level, base));
});

test("the landing's floor: the caller's; else 6 under the goal's height; else above the Nether's lava sea shore (y 34); none in the overworld", async () => {
  const { landingFloor, NETHER_SHORE } = await import("./boatDrop");
  const bot = (dimension: string) => ({ game: { dimension } }) as unknown as import("mineflayer").Bot;
  assert.equal(landingFloor(bot("the_nether"), { lowestY: 40 }), 40);
  assert.equal(landingFloor(bot("the_nether"), { toward: { x: 0, y: 41, z: 0 } }), 35, "r1's descent toward y 41 landed at 33.9: refused now");
  assert.equal(landingFloor(bot("the_nether"), { toward: { x: 0, z: 0 } }), NETHER_SHORE);
  assert.equal(landingFloor(bot("the_nether"), {}), 34);
  assert.equal(landingFloor(bot("overworld"), {}), undefined);
});
