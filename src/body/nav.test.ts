import { EventEmitter } from "node:events";
import { Vec3 } from "vec3";
import assert from "node:assert/strict";
import { test } from "node:test";
import { deepestDropBeside, lowHealthEdgeRule, LOW_HEALTH_EDGE, boxFree, keepTheRecentringOnTheFloor, overTheBlock, CALM_HEALTH, DANGER_NEAR, judgeWalkMode, lavaBesideCost, lavaNeverCost, FORTRESS_DIG_COST, fortressDigCost, diagonalJumpClear, standsOnSomething, supportingCell, digOverTheHeadFirst, LOW_HEALTH_LAVA, lavaBeside, lowHealthLavaRule, PARTIAL_GAIN, partialWorthWalking, roundGotCloser, BRIDGE_OVER_DROP_COST, CLIFF_EDGE_COST, EDGE_LOOK, edgeWeighed, withinEdgeLook, deadlyBehind, DEEP_DROP_CELLS, FIRE_PUNCH_COST, FORBIDDEN, LAVA_NEIGHBOUR_COST, MAGMA_FLOOR_COST, ProgressWatch, bridgeOverDropCost, cliffEdgeStepCost, lavaStepCost, stuckDiagnostics, VOID_EDGE_COST, voidEdgeStepCost } from "./nav";

const at = (x: number, z = 0) => ({ x, y: 64, z });

test("walking somewhere is progress", () => {
  const watch = new ProgressWatch(at(0), 0);
  for (let t = 1; t <= 60; t++) {
    assert.equal(watch.update(at(t * 2), false, t * 500), false);
  }
});

test("standing still is reported after the time is up, not before", () => {
  const watch = new ProgressWatch(at(0), 0);
  assert.equal(watch.update(at(0.1), false, 11500), false);
  assert.equal(watch.update(at(0.1), false, 12000), true);
});

test("stepping back and forth between two blocks is stuck, not progress", () => {
  const watch = new ProgressWatch(at(0.5), 0);
  let stuckAt = -1;
  for (let t = 1; t <= 40 && stuckAt < 0; t++) {
    // One block forward, one block back, every half second.
    if (watch.update(at(t % 2 === 0 ? 0.5 : 1.5), false, t * 500)) stuckAt = t * 500;
  }
  assert.equal(stuckAt, 12000);
});

test("digging on the spot counts as progress", () => {
  const watch = new ProgressWatch(at(0), 0);
  assert.equal(watch.update(at(0), true, 20000), false);
  // After the dig, the clock starts again from there.
  assert.equal(watch.update(at(0), false, 31000), false);
  assert.equal(watch.update(at(0), false, 32000), true);
});

test("getting away from the last anchor resets the clock", () => {
  const watch = new ProgressWatch(at(0), 0);
  assert.equal(watch.update(at(1), false, 11000), false);
  assert.equal(watch.update(at(2), false, 11500), false); // 2 blocks from the anchor: progress
  assert.equal(watch.update(at(2.5), false, 23000), false);
  assert.equal(watch.update(at(2.5), false, 23500), true);
});

test("stuck diagnostics say whether physics ran, what was held and what the pathfinder thought", () => {
  const blocks: Record<number, string> = { 63: "stone", 64: "air", 65: "dirt" };
  const bot = {
    physicsEnabled: true,
    controlState: { forward: true, back: false, left: false, right: false, jump: true, sprint: false, sneak: false },
    entity: { position: new Vec3(150.3, 64, 102.7), velocity: new Vec3(0, -0.0784, 0), onGround: true },
    blockAt: (p: Vec3) => ({ name: blocks[p.y] ?? "air" }),
    pathfinder: { isMoving: () => true, isMining: () => false, isBuilding: () => false }
  };
  const d = stuckDiagnostics(bot as unknown as Parameters<typeof stuckDiagnostics>[0], 0, 12);
  assert.deepEqual(d, {
    physicsTicksPerSecond: 0,
    physicsEnabled: true,
    controls: ["forward", "jump"],
    pathfinder: { moving: true, mining: false, building: false },
    velocity: { x: 0, y: -0.08, z: 0 },
    onGround: true,
    blocks: { feet: "air", head: "dirt", below: "stone" }
  });
  assert.equal(stuckDiagnostics(bot as unknown as Parameters<typeof stuckDiagnostics>[0], 240, 12).physicsTicksPerSecond, 20);
});

/** A little world for the lava rules: everything not listed is air, and y 0 is solid stone. */
function world(blocks: Record<string, string>) {
  return (p: Vec3) => {
    const name = blocks[`${p.x},${p.y},${p.z}`] ?? (p.y <= 0 ? "stone" : "air");
    return { name, boundingBox: ["air", "lava", "fire", "soul_fire", "water"].includes(name) ? "empty" : "block" };
  };
}

test("the pathfinder never stands in lava, nor above a column that ends in lava or fire", () => {
  // A lava lake at y 1..2 with a stone shore at x 0; the bot's cells are at y 3 (feet) and 4 (head).
  const lake: Record<string, string> = {};
  for (let x = 1; x <= 6; x++) for (const y of [1, 2]) lake[`${x},${y},0`] = "lava";
  lake["0,1,0"] = "stone";
  lake["0,2,0"] = "stone";
  const blockAt = world(lake);
  assert.equal(lavaStepCost(blockAt, new Vec3(3, 3, 0)), FORBIDDEN, "a bridge cell above the lake");
  assert.equal(lavaStepCost(blockAt, new Vec3(3, 4, 0)), FORBIDDEN, "the head cell of that bridge");
  assert.equal(lavaStepCost(blockAt, new Vec3(3, 2, 0)), FORBIDDEN, "in the lava itself");
  assert.equal(lavaStepCost(blockAt, new Vec3(0, 3, 0)), LAVA_NEIGHBOUR_COST, "the shore costs a little: lava below beside it");
  assert.equal(lavaStepCost(world({}), new Vec3(5, 1, 5)), 0, "plain ground");
  assert.equal(lavaStepCost(world({ "5,0,5": "magma_block" }), new Vec3(5, 1, 5)), MAGMA_FLOOR_COST, "magma underfoot");
  // A deep shaft with lava far down is still a column that ends in lava.
  const shaft = world({ "2,-30,0": "lava", ...Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`2,${-i},0`, "air"])) });
  assert.equal(lavaStepCost(shaft, new Vec3(2, 1, 0)), FORBIDDEN);
  // 5i: the Nether's lava sea 56 below a shelf's edge (r1 run 3): a bridge out over it is no way.
  const sea = world({ "4,-55,0": "lava", ...Object.fromEntries(Array.from({ length: 55 }, (_, i) => [`4,${-i},0`, "air"])) });
  assert.equal(lavaStepCost(sea, new Vec3(4, 1, 0)), FORBIDDEN, "lava 56 below");
});

test("a fire on the way is punched out, not walked around (5l): a small cost, never beside lava, never a fire with nothing under it", () => {
  // A corridor on netherrack (y 0) with fire across it at x 5, the head cells above it at y 2.
  const corridor = world({ "5,1,0": "fire", "5,1,1": "soul_fire" });
  assert.equal(lavaStepCost(corridor, new Vec3(5, 1, 0)), FIRE_PUNCH_COST, "the fire cell itself");
  assert.equal(lavaStepCost(corridor, new Vec3(5, 1, 1)), FIRE_PUNCH_COST, "soul fire too");
  assert.equal(lavaStepCost(corridor, new Vec3(5, 2, 0)), 0, "the head cell above it: the fire lies on the floor");
  assert.equal(lavaStepCost(corridor, new Vec3(4, 1, 0)), 0, "the cell before it");
  assert.ok(FIRE_PUNCH_COST < 10, "cheaper than a way round of a few blocks");
  // Never into lava: lava beside the fire, or right below it.
  assert.equal(lavaStepCost(world({ "5,1,0": "fire", "6,1,0": "lava" }), new Vec3(5, 1, 0)), FORBIDDEN, "lava beside the fire");
  assert.equal(lavaStepCost(world({ "5,1,0": "fire", "5,0,1": "lava" }), new Vec3(5, 1, 0)), FORBIDDEN, "lava below beside it");
  assert.equal(lavaStepCost(world({ "5,1,0": "fire", "5,0,0": "lava" }), new Vec3(5, 1, 0)), FORBIDDEN, "lava under it");
  // Lava itself stays forbidden, and so does a column with a fire hanging over a drop.
  assert.equal(lavaStepCost(world({ "5,1,0": "lava" }), new Vec3(5, 1, 0)), FORBIDDEN, "lava");
  const hanging = world({ "5,3,0": "fire", "5,2,0": "air", "5,1,0": "air", "5,0,0": "air", "5,-1,0": "air" });
  assert.equal(lavaStepCost(hanging, new Vec3(5, 4, 0)), FORBIDDEN, "above a fire with nothing under it");
  // 5s: pointed dripstone is no floor (a fall onto a stalagmite hurts double).
  assert.equal(lavaStepCost(world({ "5,0,5": "pointed_dripstone" }), new Vec3(5, 1, 5)), FORBIDDEN, "on a stalagmite");
  assert.equal(lavaStepCost(world({ "5,-1,5": "pointed_dripstone" }), new Vec3(5, 1, 5)), 0, "one below the floor: not underfoot");
  // Magma under a fire cell still costs its own.
  assert.equal(lavaStepCost(world({ "5,1,0": "fire", "5,0,0": "magma_block" }), new Vec3(5, 1, 0)), FIRE_PUNCH_COST + MAGMA_FLOOR_COST);
});

test("a cell beside a deadly drop costs extra (5i): 20 open below, or lava at any depth; not water within 20, a short drop or the End", () => {
  // A shelf: ground (stone) for x <= 0 at y 0; for x >= 1 the column is open down to `bottom`.
  const cliff = (bottom: number, at: string) => (p: Vec3) => {
    if (p.x <= 0) return { name: p.y <= 0 ? "stone" : "air", boundingBox: p.y <= 0 ? "block" : "empty" };
    if (p.y > bottom) return { name: "air", boundingBox: "empty" };
    const name = p.y === bottom ? at : "stone";
    return { name, boundingBox: ["lava", "water", "fire"].includes(name) ? "empty" : "block" };
  };
  const edge = new Vec3(0, 1, 0);
  const inland = new Vec3(-2, 1, 0);
  assert.equal(cliffEdgeStepCost("minecraft:the_nether", cliff(-30, "stone"), edge), CLIFF_EDGE_COST, "30 down to stone");
  assert.equal(cliffEdgeStepCost("minecraft:the_nether", cliff(-30, "stone"), inland), 0, "two cells in from the edge");
  assert.equal(cliffEdgeStepCost("minecraft:overworld", cliff(-8, "stone"), edge), 0, "8 down: it hurts, it does not kill");
  assert.equal(cliffEdgeStepCost("minecraft:the_nether", cliff(-6, "lava"), edge), CLIFF_EDGE_COST, "6 down into lava");
  assert.equal(cliffEdgeStepCost("minecraft:the_nether", cliff(-55, "lava"), edge), CLIFF_EDGE_COST, "the lava sea 56 down");
  assert.equal(cliffEdgeStepCost("minecraft:overworld", cliff(-15, "water"), edge), 0, "water 16 down breaks the fall");
  // Looked at only 21 down (it is asked for every cell weighed): deeper than that is a drop to keep back from, water or not.
  assert.equal(cliffEdgeStepCost("minecraft:overworld", cliff(-40, "water"), edge), CLIFF_EDGE_COST, "41 down");
  assert.equal(cliffEdgeStepCost("minecraft:the_end", cliff(-60, "stone"), edge), 0, "the End: voidEdgeStepCost's");
  assert.equal(cliffEdgeStepCost("minecraft:overworld", world({}), new Vec3(5, 1, 5)), 0, "plain ground");
  // Not loaded below 5: not known to be a drop.
  const unknown = (p: Vec3) => (p.x >= 1 && p.y < -4 ? null : cliff(-60, "stone")(p));
  assert.equal(cliffEdgeStepCost("minecraft:the_nether", unknown, edge), 0);
});

test("an edge behind a railing costs nothing (5j): a fence or a wall at body height between the cell and the drop, or walls on both sides", () => {
  // The shelf of the test above, 30 down; `rail` adds blocks at body height (y 1) on cells x >= 1.
  const shelf = (rail: (x: number, z: number) => string | null) => (p: Vec3) => {
    if (p.x <= 0) return { name: p.y <= 0 ? "stone" : "air", boundingBox: p.y <= 0 ? "block" : "empty" };
    const r = p.y === 1 ? rail(p.x, p.z) : null;
    if (r) return { name: r, boundingBox: "block" };
    if (p.y > -30) return { name: "air", boundingBox: "empty" };
    return { name: "stone", boundingBox: "block" };
  };
  const edge = new Vec3(0, 1, 0);
  assert.equal(cliffEdgeStepCost("minecraft:the_nether", shelf(() => null), edge), CLIFF_EDGE_COST, "no railing");
  assert.equal(cliffEdgeStepCost("minecraft:the_nether", shelf((x) => (x === 1 ? "nether_brick_fence" : null)), edge), 0, "a fence along the edge");
  assert.equal(cliffEdgeStepCost("minecraft:the_nether", shelf((x) => (x === 1 ? "nether_bricks" : null)), edge), 0, "a wall along the edge");
  assert.equal(cliffEdgeStepCost("minecraft:the_nether", shelf((x, z) => (x === 1 && z === 0 ? "nether_brick_fence" : null)), edge), CLIFF_EDGE_COST, "one fence post: the drop beside it, diagonally, still counts");
  // A one-wide walkway out over the drop with fences on both sides (x = 1 at z = -1 and z = 1): its cells cost nothing.
  const walkway = (p: Vec3) => {
    if (p.x >= 1 && p.z === 0 && p.y <= 0 && p.y >= 0) return { name: "nether_bricks", boundingBox: "block" };
    if (p.x >= 1 && Math.abs(p.z) === 1 && p.y === 1) return { name: "nether_brick_fence", boundingBox: "block" };
    return shelf(() => null)(p);
  };
  assert.equal(cliffEdgeStepCost("minecraft:the_nether", walkway, new Vec3(3, 1, 0)), 0, "between fences");
  const bare = (p: Vec3) => (p.x >= 1 && p.z === 0 && p.y === 0 ? { name: "nether_bricks", boundingBox: "block" } : shelf(() => null)(p));
  assert.equal(cliffEdgeStepCost("minecraft:the_nether", bare, new Vec3(3, 1, 0)), CLIFF_EDGE_COST, "the same walkway without its fences");
});

test("the edge cost is weighed only near where the bot stands (5j): within 6 on each axis", () => {
  const here = { x: 10.5, y: 64, z: -3.5 };
  assert.equal(EDGE_LOOK, 6);
  assert.equal(withinEdgeLook(here, { x: 16, y: 64, z: -3 }), true, "5.5 east");
  assert.equal(withinEdgeLook(here, { x: 17, y: 64, z: -3 }), false, "6.5 east");
  assert.equal(withinEdgeLook(here, { x: 10, y: 58, z: -9 }), true, "6 down, 5.5 north");
  assert.equal(withinEdgeLook(here, { x: 10, y: 71, z: -3 }), false, "7 up");
  // A walk to a goal within 24 across is weighed all the way; a longer one only near the bot; no goal (a bare plan): near only.
  assert.equal(edgeWeighed(here, { x: 30, y: 64, z: -3 }, { x: 30, y: 64, z: 10 }), true, "goal 23.6 off");
  assert.equal(edgeWeighed(here, { x: 30, y: 64, z: -3 }, { x: 40, y: 64, z: 10 }), false, "goal 32 off");
  assert.equal(edgeWeighed(here, { x: 12, y: 64, z: -3 }, { x: 400, z: 10 }), true, "near the bot, whatever the goal");
  assert.equal(edgeWeighed(here, { x: 30, y: 64, z: -3 }, null), false, "no goal");
});

test("a block placed over a long fall costs extra; a tower block, a low bridge and one over water do not", () => {
  // The ground at y 0; a tower at (0, 1..10, 0).
  const tower: Record<string, string> = {};
  for (let y = 1; y <= 10; y++) tower[`0,${y},0`] = "cobblestone";
  const blockAt = world(tower);
  // Bridging forward from the tower top: the cell stepped into, its own block placed under it.
  assert.equal(bridgeOverDropCost(blockAt, new Vec3(1, 11, 0)), BRIDGE_OVER_DROP_COST, "ten up beside the tower");
  // Towering: the block goes into the bot's own cell, on the tower.
  assert.equal(bridgeOverDropCost(blockAt, new Vec3(0, 11, 0)), 0, "the next tower block");
  // Low over the ground: a fall that does not hurt.
  assert.equal(bridgeOverDropCost(blockAt, new Vec3(1, DEEP_DROP_CELLS, 0)), 0, "low");
  assert.equal(bridgeOverDropCost(blockAt, new Vec3(1, DEEP_DROP_CELLS + 1, 0)), BRIDGE_OVER_DROP_COST, "just high enough");
  // Over water a fall does not hurt.
  assert.equal(bridgeOverDropCost(world({ "3,4,0": "water" }), new Vec3(3, 9, 0)), 0, "water under it");
});

test("the plugin never bridges over a deadly drop (20 or more, or onto lava): forbidden; the lava bridge's routine crosses those (5k)", () => {
  // The ground at y 0 (world's default); a placement 22 up has 21 open cells under it: deadly.
  const blockAt = world({});
  assert.equal(bridgeOverDropCost(blockAt, new Vec3(1, 22, 0)), FORBIDDEN, "22 up over the ground");
  assert.equal(bridgeOverDropCost(blockAt, new Vec3(1, 20, 0)), BRIDGE_OVER_DROP_COST, "20 up: a long fall, not deadly by the rule");
  // Lava under it, at any depth the rule looks: forbidden, 3 up as 15.
  assert.equal(bridgeOverDropCost(world({ "1,1,0": "lava" }), new Vec3(1, 4, 0)), FORBIDDEN, "lava 2 under the block");
  assert.equal(bridgeOverDropCost(world({ "1,1,0": "lava" }), new Vec3(1, 16, 0)), FORBIDDEN, "lava 14 under it");
  // Water within the rule's look breaks the fall: a long fall then, not a deadly one.
  assert.equal(bridgeOverDropCost(world({ "3,4,0": "water" }), new Vec3(3, 20, 0)), BRIDGE_OVER_DROP_COST, "water 15 under it");
});

test("in the End, a step beside the void costs more: the arrival platform's outer row, not its middle; nothing elsewhere", () => {
  // The arrival platform: obsidian 5 by 5 at y 48 round (100, 0), the void all round.
  const solid = (p: { x: number; y: number; z: number }): boolean => p.y === 48 && Math.abs(p.x - 100) <= 2 && Math.abs(p.z) <= 2;
  const blockAt = (p: { x: number; y: number; z: number }) => ({ boundingBox: solid(p) ? "block" : "empty" });
  const cost = (x: number, z: number, dimension = "minecraft:the_end"): number => voidEdgeStepCost(dimension, blockAt, { x, y: 49, z });
  assert.equal(cost(100, 0), 0, "the middle");
  assert.equal(cost(101, 1), 0, "the inner 3 by 3");
  assert.equal(cost(102, 0), VOID_EDGE_COST, "the outer row");
  assert.equal(cost(98, -2), VOID_EDGE_COST, "a corner");
  assert.equal(cost(102, 0, "minecraft:overworld"), 0, "not outside the End");
});

test("runGoal: a goto the pathfinder resolves without arriving (an empty path: no move from here) throws unreachable, not ok; in the air the landing first (6b), then the same", async () => {
  const { EventEmitter } = await import("node:events");
  const { runGoal } = await import("./nav");
  const { ActionError } = await import("./errors");
  const bot = Object.assign(new EventEmitter(), {
    entity: { position: new Vec3(0.5, 64, 0.5), onGround: true, isInWater: false },
    targetDigBlock: null,
    pathfinder: { goto: async () => undefined, setGoal: () => undefined, isMoving: () => false, isMining: () => false, isBuilding: () => false, goal: null },
    controlState: { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false },
    clearControlStates: () => undefined
  });
  const ctx = { bot, signal: new AbortController().signal } as never;
  const far = { isEnd: (p: Vec3) => p.x === 20 } as never;
  await assert.rejects(runGoal(ctx, far, 5000, "goTo (20, 64, 0)"), (e: unknown) => e instanceof ActionError && e.code === "unreachable" && /no move from here/.test(e.message));
  const here = { isEnd: (p: Vec3) => p.x === 0 } as never;
  await runGoal(ctx, here, 5000, "goTo (0, 64, 0)");
  // Swimming: at rest for this, so a throw.
  bot.entity.onGround = false;
  bot.entity.isInWater = true;
  await assert.rejects(runGoal(ctx, far, 5000, "goTo (20, 64, 0)"), (e: unknown) => e instanceof ActionError && e.code === "unreachable");
  // In the air (6b: the delta's corner, the empty path came as the bot dropped a block onto it): the
  // landing waited for, then judged as at rest (before 6b it ended at once, and goTo said "ok").
  bot.entity.isInWater = false;
  const landing = setTimeout(() => {
    bot.entity.onGround = true;
  }, 300);
  const t0 = Date.now();
  await assert.rejects(runGoal(ctx, far, 5000, "goTo (20, 64, 0)"), (e: unknown) => e instanceof ActionError && e.code === "unreachable");
  clearTimeout(landing);
  assert.ok(Date.now() - t0 >= 250, "waited for the landing");
  // Landed at the goal: done.
  bot.entity.onGround = false;
  setTimeout(() => {
    bot.entity.onGround = true;
  }, 200);
  await runGoal(ctx, here, 5000, "goTo (0, 64, 0)");
});

test("the back key over a deadly edge (5j): stopped when the point behind has no floor and 20 open below or lava; not on ground, a short drop, or with the drop in front", () => {
  // Ground (stone) for x <= 0 at y 0; for x >= 1 the column is open down to `bottom`.
  const pit = (bottom: number, at: string) => (p: Vec3) => {
    if (p.x <= 0) return { name: p.y <= 0 ? "stone" : "air", boundingBox: p.y <= 0 ? "block" : "empty" };
    if (p.y > bottom) return { name: "air", boundingBox: "empty" };
    const name = p.y === bottom ? at : "stone";
    return { name, boundingBox: ["lava", "water", "fire"].includes(name) ? "empty" : "block" };
  };
  // At the edge, x 0.8, feet y 1; mineflayer's forward is (-sin yaw, 0, -cos yaw).
  const facingWest = Math.PI / 2; // forward (-1, 0, 0): back is +x, over the pit
  const facingEast = -Math.PI / 2; // forward (+1, 0, 0): back is -x, over the ground
  const edge = { x: 0.8, y: 1, z: 0.5 };
  assert.equal(deadlyBehind(pit(-25, "stone"), edge, facingWest), true, "25 down behind");
  assert.equal(deadlyBehind(pit(-6, "lava"), edge, facingWest), true, "lava 7 down behind");
  assert.equal(deadlyBehind(pit(-3, "stone"), edge, facingWest), false, "4 down: not deadly");
  assert.equal(deadlyBehind(pit(-25, "stone"), edge, facingEast), false, "the drop in front, ground behind");
  assert.equal(deadlyBehind(pit(-25, "stone"), { x: -2.5, y: 1, z: 0.5 }, facingWest), false, "two blocks in from the edge");
});

test("a plan out of time is walked only when its end gets clearly closer; a round that did not get closer ends the walk (5k)", () => {
  const goal = { x: 100, y: 64, z: 0 };
  const here = { x: 0, y: 64, z: 0 };
  assert.equal(partialWorthWalking(here, { x: 20, y: 64, z: 0 }, goal), true, "20 nearer");
  assert.equal(partialWorthWalking(here, { x: PARTIAL_GAIN - 1, y: 64, z: 0 }, goal), false, "a few blocks nearer of 100: no way");
  assert.equal(partialWorthWalking(here, { x: 0, y: 64, z: 30 }, goal), false, "sideways, no nearer");
  assert.equal(partialWorthWalking(here, undefined, goal), false, "no path at all");
  // Near the goal a quarter of the way is enough: 20 off, 6 nearer.
  assert.equal(partialWorthWalking({ x: 80, y: 64, z: 0 }, { x: 86, y: 64, z: 0 }, goal), true);
  // The walk itself: half the promised gain at least.
  assert.equal(roundGotCloser(100, 90), true);
  assert.equal(roundGotCloser(100, 98), false, "no progress: no path");
  assert.equal(roundGotCloser(100, 100), false);
});

test("at low health no step beside lava: a side at the feet or the floor, or right under the floor; above that health only the usual cost (5k)", () => {
  // The ground at y 0 (feet 1): lava beside at the feet, beside at the floor, under the floor.
  const beside = world({ "1,1,0": "lava" });
  const besideFloor = world({ "1,0,0": "lava" });
  const under = world({ "0,-1,0": "lava" });
  const clear = world({});
  const cell = new Vec3(0, 1, 0);
  assert.equal(lavaBeside(beside, cell), true);
  assert.equal(lavaBeside(besideFloor, cell), true);
  assert.equal(lavaBeside(under, cell), true);
  assert.equal(lavaBeside(clear, cell), false);
  let health = 2;
  const rule = lowHealthLavaRule(() => health, (b) => (b.position && lavaBeside(beside, b.position) ? 1 : 0));
  assert.equal(rule({ position: cell }), FORBIDDEN, "health 2 beside lava");
  health = LOW_HEALTH_LAVA;
  assert.equal(rule({ position: cell }), FORBIDDEN, "at the line");
  health = LOW_HEALTH_LAVA + 1;
  assert.equal(rule({ position: cell }), 0, "above it: the usual lava cost only");
  health = 2;
  assert.equal(rule({ position: new Vec3(5, 1, 5) }), 0, "away from lava");
});

test("a placed block costs 3 on top of the move in the Nether, the plugin's 1 elsewhere (5n)", async () => {
  const { NETHER_PLACE_COST, placeCostIn } = await import("./nav");
  assert.equal(NETHER_PLACE_COST, 3);
  assert.equal(placeCostIn("the_nether"), 3);
  assert.equal(placeCostIn("minecraft:the_nether"), 3);
  assert.equal(placeCostIn("overworld"), 1);
  assert.equal(placeCostIn("the_end"), 1);
});

test("a diagonal step up digs the block over the head first (5p): the side's upper block is hidden behind it till then; other moves' orders kept", () => {
  const node = { x: 10, y: 64, z: 20 };
  // The plugin's order for a step up toward +x +z: one side's two, the target's two, over the head.
  const toBreak = [
    { x: 10, y: 66, z: 21 },
    { x: 10, y: 65, z: 21 },
    { x: 11, y: 65, z: 21 },
    { x: 11, y: 66, z: 21 },
    { x: 10, y: 66, z: 20 }
  ];
  digOverTheHeadFirst(node, toBreak);
  assert.deepEqual(toBreak[0], { x: 10, y: 66, z: 20 });
  assert.deepEqual(toBreak.slice(1), [
    { x: 10, y: 66, z: 21 },
    { x: 10, y: 65, z: 21 },
    { x: 11, y: 65, z: 21 },
    { x: 11, y: 66, z: 21 }
  ]);
  // No block over the head among them (a step on the level): as it was.
  const level = [
    { x: 10, y: 65, z: 21 },
    { x: 11, y: 64, z: 21 }
  ];
  digOverTheHeadFirst(node, level);
  assert.deepEqual(level, [
    { x: 10, y: 65, z: 21 },
    { x: 11, y: 64, z: 21 }
  ]);
});

test("at low health a cell beside a drop the health does not outlive costs as an edge (5s): a drop of the health + 3, weighed up to 8 health, not the deadly ones (their own cost), not water", () => {
  // The shelf of the test above: ground for x <= 0 at y 0, for x >= 1 open down to `bottom`.
  const cliff = (bottom: number, at: string) => (p: Vec3) => {
    if (p.x <= 0) return { name: p.y <= 0 ? "stone" : "air", boundingBox: p.y <= 0 ? "block" : "empty" };
    if (p.y > bottom) return { name: "air", boundingBox: "empty" };
    const name = p.y === bottom ? at : "stone";
    return { name, boundingBox: ["lava", "water", "fire"].includes(name) ? "empty" : "block" };
  };
  const edge = new Vec3(0, 1, 0);
  const inland = new Vec3(-2, 1, 0);
  // 5p's r1 R168: a 6.3 drop at health 1.5.
  assert.equal(deepestDropBeside(cliff(-6, "stone"), edge), 6);
  assert.equal(deepestDropBeside(cliff(-6, "stone"), inland), 0);
  assert.equal(deepestDropBeside(cliff(-6, "water"), edge), 0, "water at the foot breaks the fall");
  assert.equal(deepestDropBeside(cliff(-6, "lava"), edge), 21, "lava: as the deadly drops");
  const rule = (health: number, bottom: number, at = "stone", dimension = "minecraft:overworld") => {
    const blockAt = cliff(bottom, at);
    return lowHealthEdgeRule(() => health, () => dimension, (block) => (block.position ? deepestDropBeside(blockAt, block.position) : 0))({ position: edge });
  };
  assert.equal(rule(1.5, -6), CLIFF_EDGE_COST, "health 1.5, a drop of 6");
  assert.equal(rule(4, -6), 0, "health 4: a drop of 6 hurts 3");
  assert.equal(rule(4, -7), CLIFF_EDGE_COST, "health 4: a drop of 7 kills");
  assert.equal(rule(LOW_HEALTH_EDGE, -12), CLIFF_EDGE_COST, "at the limit, a drop of 12");
  assert.equal(rule(LOW_HEALTH_EDGE + 1, -12), 0, "above the limit: not weighed");
  assert.equal(rule(2, -30), 0, "a deadly drop: its own cost (cliffEdgeStepCost), not twice");
  assert.equal(rule(2, -6, "stone", "minecraft:the_end"), 0, "not in the End");
  assert.equal(lowHealthEdgeRule(() => 2, () => "minecraft:overworld", () => 6)({ position: inland }), CLIFF_EDGE_COST, "the cached verdict read as given");
});

test("a diagonal jump up only with room on both sides at the body's height (5q): the corner of a wall two high stops it", () => {
  // The bisect fortress's west spot: a one-high step on one side (north), a wall two high on the other (west).
  const wall = new Set(["-1,0,0", "-1,1,0", "-1,2,0", "0,0,-1"]);
  const blocked = (dx: number, dy: number, dz: number): boolean => wall.has(`${dx},${dy},${dz}`);
  assert.equal(diagonalJumpClear(blocked, { x: -1, z: -1 }), false);
  // Both sides one high: room over them.
  const low = new Set(["-1,0,0", "0,0,-1"]);
  assert.equal(diagonalJumpClear((dx, dy, dz) => low.has(`${dx},${dy},${dz}`), { x: -1, z: -1 }), true);
  // The other way round the same corner: the wall is not beside it.
  assert.equal(diagonalJumpClear(blocked, { x: 1, z: -1 }), true);
});

test("standsOnSomething (5q): a body over a block's edge stands, its middle over the gap does not", () => {
  const floorAt = (p: Vec3) => (p.y === 72 && p.x === 10279 ? { name: "basalt", boundingBox: "block" } : { name: "air", boundingBox: "empty" });
  assert.equal(standsOnSomething(floorAt, { x: 10280.2, y: 73, z: 18786.5 }), true, "sneaking at the edge, the box over the block");
  assert.equal(standsOnSomething(floorAt, { x: 10280.5, y: 73, z: 18786.5 }), false, "recentred onto the gap's cell");
  assert.equal(standsOnSomething(floorAt, { x: 10279.5, y: 73, z: 18786.5 }), true);
});

test("supportingCell (5q): the block a body over an edge stands on, the r1 run's fall", () => {
  // 5p review's r1: sprinting west at (-2640.1, 50, -1510.1) over the block at (-2640, 49, -1510);
  // the plugin's stop put it on the middle of (-2641, -1511), no floor, and it fell 18.8 into lava.
  const floorAt = (p: Vec3) => (p.y === 49 && p.x === -2640 && p.z === -1510 ? { name: "netherrack", boundingBox: "block" } : { name: "air", boundingBox: "empty" });
  const cell = supportingCell(floorAt, { x: -2640.1, y: 50, z: -1510.1 })!;
  assert.deepEqual([cell.x, cell.y, cell.z], [-2640, 50, -1510]);
  assert.equal(supportingCell(floorAt, { x: -2640.5, y: 50, z: -1510.5 }), null, "its middle over the gap: nothing under the body");
});

test("fortressDigCost (5q): a fortress block in the way weighs more than its dig; air and other blocks nothing", () => {
  assert.equal(fortressDigCost({ name: "nether_bricks", boundingBox: "block" }), FORTRESS_DIG_COST);
  assert.equal(fortressDigCost({ name: "nether_brick_fence", boundingBox: "block" }), FORTRESS_DIG_COST);
  assert.equal(fortressDigCost({ name: "air", boundingBox: "empty" }), 0);
  assert.equal(fortressDigCost({ name: "netherrack", boundingBox: "block" }), 0);
  assert.ok(FORTRESS_DIG_COST >= 8, "a wall of two dearer than a way round of 16 or more");
});

test("the walk mode (5q, the owner's word): calm at full health with no reflex and no hostile right beside; danger else", () => {
  assert.equal(judgeWalkMode({ health: 20, reacting: null, hostileWithin: null }).mode, "calm");
  assert.equal(judgeWalkMode({ health: 20, reacting: null, hostileWithin: DANGER_NEAR + 3 }).mode, "calm", "a mob further off: calm");
  assert.equal(judgeWalkMode({ health: CALM_HEALTH, reacting: null, hostileWithin: null }).mode, "calm");
  assert.equal(judgeWalkMode({ health: CALM_HEALTH - 1, reacting: null, hostileWithin: null }).mode, "danger");
  assert.equal(judgeWalkMode({ health: 20, reacting: "flee", hostileWithin: null }).mode, "danger");
  assert.equal(judgeWalkMode({ health: 20, reacting: null, hostileWithin: DANGER_NEAR - 1 }).mode, "danger");
});

test("lava in two parts (5q): lava beside weighed apart (danger only); into lava, a column down to it, never", () => {
  const blocks: Record<string, string> = { "1,64,0": "lava", "0,63,0": "stone" };
  const blockAt = (p: Vec3) => {
    const name = blocks[`${p.x},${p.y},${p.z}`] ?? "air";
    return { name, boundingBox: name === "air" || name === "lava" ? "empty" : "block" };
  };
  assert.equal(lavaNeverCost(blockAt, new Vec3(0, 64, 0)), 0, "a floor, lava beside: nothing that never holds");
  assert.ok(lavaBesideCost(blockAt, new Vec3(0, 64, 0)) > 0, "lava beside");
  assert.ok(lavaNeverCost(blockAt, new Vec3(1, 64, 0)) >= FORBIDDEN, "into lava");
  const over: Record<string, string> = { "0,60,0": "lava" };
  const overAt = (p: Vec3) => {
    const name = over[`${p.x},${p.y},${p.z}`] ?? "air";
    return { name, boundingBox: name === "air" || name === "lava" ? "empty" : "block" };
  };
  assert.ok(lavaNeverCost(overAt, new Vec3(0, 64, 0)) >= FORBIDDEN, "over a column down to lava");
});

/**
 * The guard alone, ticked as mineflayer ticks (5t): the physics' result set, the tick's listeners
 * (the guard's capture first), the plugin's fullStop when asked, then the guard's check.
 */
function guardBench(solid: (p: Vec3) => boolean): { tick: (at: { x: number; y: number; z: number }, vx: number, onGround: boolean, stop: boolean) => Vec3; kept: string[] } {
  const entity = { position: new Vec3(0.5, 64, 0.5), velocity: new Vec3(0, 0, 0), onGround: true };
  const blockAt = (p: Vec3) => (solid(p) ? { name: "stone", boundingBox: "block", shapes: [[0, 0, 0, 1, 1, 1]] } : { name: "air", boundingBox: "empty", shapes: [] });
  const bot = Object.assign(new EventEmitter(), { entity, blockAt });
  const check = keepTheRecentringOnTheFloor(bot as never);
  const kept: string[] = [];
  bot.on("recentre_kept", (what: string) => kept.push(what));
  const tick = (at: { x: number; y: number; z: number }, vx: number, onGround: boolean, stop: boolean): Vec3 => {
    entity.position = new Vec3(at.x, at.y, at.z);
    entity.velocity = new Vec3(vx, onGround ? 0 : -0.1, 0);
    entity.onGround = onGround;
    bot.emit("physicsTick");
    if (stop) {
      entity.velocity.x = 0;
      entity.velocity.z = 0;
      const cx = Math.floor(entity.position.x) + 0.5;
      const cz = Math.floor(entity.position.z) + 0.5;
      if (Math.abs(entity.position.x - cx) > 0.2) entity.position.x = cx;
      if (Math.abs(entity.position.z - cz) > 0.2) entity.position.z = cz;
    }
    check();
    return entity.position.clone();
  };
  return { tick, kept };
}

test("the stop guard in the air (5t, n4 C's kick): once per time in the air, never the box into the block, nothing off the ground but that", () => {
  // The block it left at (0, 63, 0), its top at 64; a gap east of it, floored at 60.
  const solid = (p: Vec3) => (p.x === 0 && p.y === 63 && p.z === 0) || p.y <= 59;
  const { tick, kept } = guardBench(solid);
  const shapes = (p: Vec3) => (solid(p) ? { boundingBox: "block", shapes: [[0, 0, 0, 1, 1, 1]] } : { boundingBox: "empty", shapes: [] });
  tick({ x: 0.5, y: 64, z: 0.5 }, 0, true, false);
  // n4 C: beside the block, the feet below its top, a little speed, the plugin's stop (its middle 0.28
  // back): not set back over the block (its box would go into the block's side), where it was.
  let p = tick({ x: 1.78, y: 63.7, z: 0.5 }, 0.02, false, true);
  assert.equal(kept.length, 1);
  assert.match(kept[0], /in the air .* stopped where it was/);
  assert.equal(p.x, 1.78);
  // The stops again and again, the plugin's re-planned walk pressing forward between: the plugin's
  // own middle each time, the guard silent; never the box into the block.
  for (let i = 0; i < 6; i++) {
    p = tick({ x: p.x + 0.02, y: 63.5 - i * 0.3, z: 0.5 }, 0.02, false, true);
    assert.ok(boxFree(shapes, p), `the box free at ${p}`);
  }
  assert.equal(kept.length, 1, kept.join(" | "));
  assert.ok(Math.abs(p.x - 1.6) < 1e-9, `over the gap, the plugin's middle and the key's creep: ${p.x}`);
  // What rule 2 did in the air: the bot over the block's edge, below its top, no speed, recentred
  // over the gap; onto the block's middle (inside it) before, now nothing.
  p = tick({ x: 1.25, y: 62.0, z: 0.5 }, 0, false, true);
  assert.equal(kept.length, 1);
  assert.equal(p.x, 1.5, "the plugin's own middle, over the gap");
  // Down in the gap; on the block again; a jump over its edge, the feet above its top: set back over
  // it once (a new time in the air), the plugin's stop after that its own.
  tick({ x: 1.5, y: 60, z: 0.5 }, 0, true, false);
  tick({ x: 0.5, y: 64, z: 0.5 }, 0, true, false);
  p = tick({ x: 1.1, y: 64.4, z: 0.5 }, 0.3, false, true);
  assert.equal(kept.length, 2);
  assert.match(kept[1], /over the block it left/);
  assert.equal(p.x, 1.1);
  p = tick({ x: 1.12, y: 64.3, z: 0.5 }, 0.02, false, true);
  assert.equal(kept.length, 2, "at most once per time in the air");
  assert.equal(p.x, 1.5);
});

test("the stop guard on the ground (5q) still keeps the bot on its block: once per stop, as before", () => {
  const solid = (p: Vec3) => (p.x === 0 && p.y === 63 && p.z === 0) || p.y <= 59;
  const { tick, kept } = guardBench(solid);
  tick({ x: 0.5, y: 64, z: 0.5 }, 0, true, false);
  let p = tick({ x: 1.1, y: 64, z: 0.5 }, 0, true, true);
  assert.equal(p.x, 0.5, "onto the middle of the block it stands on");
  p = tick({ x: 1.1, y: 64, z: 0.5 }, 0, true, true);
  assert.equal(p.x, 0.5, "again at the next stop on the ground");
  assert.equal(kept.length, 2);
});

test("boxFree (5t): a body's box against the blocks' shapes", () => {
  const stone = (p: Vec3) => (p.x === 0 && p.y === 63 && p.z === 0 ? { boundingBox: "block", shapes: [[0, 0, 0, 1, 1, 1]] } : { boundingBox: "empty", shapes: [] });
  assert.equal(boxFree(stone, { x: 1.25, y: 63.7, z: 0.5 }), false, "0.05 into the block's side, the feet below its top");
  assert.equal(boxFree(stone, { x: 1.25, y: 64, z: 0.5 }), true, "over its edge, on its top");
  assert.equal(boxFree(stone, { x: 1.31, y: 63.7, z: 0.5 }), true, "beside it");
  const fence = (p: Vec3) => (p.x === 0 && p.y === 63 && p.z === 0 ? { boundingBox: "block", shapes: [[0.375, 0, 0.375, 0.625, 1.5, 0.625]] } : { boundingBox: "empty", shapes: [] });
  assert.equal(boxFree(fence, { x: 0.5, y: 64.2, z: 0.5 }), false, "a fence reaches 1.5 high");
  assert.equal(boxFree(fence, { x: 0.5, y: 64.5, z: 0.5 }), true);
});

test("overTheBlock (5q): a body in the air pulled back over the block it left by a little, no more", () => {
  assert.deepEqual(overTheBlock({ x: 8355.6, z: -12701.6 }, { x: 8356, z: -12702 }), { x: 8355.75, z: -12701.6 });
  assert.deepEqual(overTheBlock({ x: 8356.5, z: -12701.5 }, { x: 8356, z: -12702 }), { x: 8356.5, z: -12701.5 }, "over it already");
});
