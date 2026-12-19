// 5z: where lava runs and the ways out of it, on the geometry of the two deaths of 2026-11-19 (read
// from the pool servers by a spectator: r1's shaft at (9467, -56, 10723), n4's pool in a basalt delta
// at (-7645, 60, 2563)) and on the cases the server tests build.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { boxCells, boxInLava, lavaInflow, lavaOntoBot, lavaRun, lavaTop, lavaWillReach, type CellInfo, type Lookup, diagonalPastLava, lavaStreamBeside } from "./lavaFlow";
import { burningWithWaterAtHand, clearFooting, footingsFromLava, lavaExitKnobs, nearestSolidWay, pillarPlan, planWays, riseFromLava, stepDigPlan, type WayOptions } from "./lavaEscape";

const EMPTY = new Set(["air", "cave_air", "lava", "water", "fire"]);
/** A world of `fill` (deepslate) with the listed cells; "lava" a source, "lava:N" flowing at level N. */
function world(cells: Record<string, string>, fill = "deepslate"): Lookup {
  return (p: Vec3): CellInfo => {
    const raw = cells[`${p.x},${p.y},${p.z}`] ?? fill;
    const [name, level] = raw.split(":");
    return { name, boundingBox: EMPTY.has(name) ? "empty" : "block", metadata: level ? Number(level) : 0 };
  };
}
const at = (x: number, y: number, z: number): string => `${x},${y},${z}`;
const V = (x: number, y: number, z: number): Vec3 => new Vec3(x, y, z);

/** r1's shaft (relative): a one-wide shaft at (0, 0..5, 0) over a cobblestone floor, lava from x 2 on at y 0 and under, air over the lava from y 1. */
function r1Shaft(extra: Record<string, string> = {}): Lookup {
  const c: Record<string, string> = {};
  for (let y = 0; y <= 6; y++) c[at(0, y, 0)] = "air";
  c[at(0, -1, 0)] = "cobblestone";
  for (let x = 2; x <= 5; x++) for (let z = -2; z <= 2; z++) for (let y = -3; y <= 6; y++) c[at(x, y, z)] = y <= 0 ? "lava" : "cave_air";
  return world({ ...c, ...extra });
}
const opts = (more: Partial<WayOptions> = {}): WayOptions => ({ blocks: true, maxPillar: 3, digMs: () => 600, ...more });

test("the server's rule for in lava: a top at or over the box's bottom, the client's flag aside (5z)", () => {
  // A source in the feet's cell: its top at 8/9.
  const w = world({ [at(0, 0, 0)]: "lava", [at(0, 1, 0)]: "air" }, "air");
  assert.equal(lavaTop(w, V(0, 0, 0)), 8 / 9);
  assert.equal(boxInLava(w, { x: 0.5, y: 0, z: 0.5 }), true);
  // At the top of a jump out of it: 0.6 over the floor the client's flag is off, the server still burns.
  assert.equal(boxInLava(w, { x: 0.5, y: 0.6, z: 0.5 }), true);
  assert.equal(boxInLava(w, { x: 0.5, y: 0.9, z: 0.5 }), false);
  // Flowing at level 6 (2/9 high): 0.3 over the floor is out of it.
  const thin = world({ [at(0, 0, 0)]: "lava:6" }, "air");
  assert.equal(boxInLava(thin, { x: 0.5, y: 0.3, z: 0.5 }), false);
  assert.equal(boxInLava(thin, { x: 0.5, y: 0.1, z: 0.5 }), true);
  // Beside it at the same level, the box poking 0.05 into its column, burns (as in the game).
  assert.equal(boxInLava(w, { x: 1.25, y: 0, z: 0.5 }), true);
  assert.equal(boxInLava(w, { x: 1.5, y: 0, z: 0.5 }), false);
  // After a respawn far off: nothing round the box, whatever the client's flag says.
  assert.equal(boxInLava(w, { x: 100.5, y: 70, z: 100.5 }), false);
  assert.deepEqual(boxCells({ x: 0.5, y: 0, z: 0.5 }).map(String), ["(0, 0, 0)", "(0, 1, 0)"]);
});

test("r1's death: the block beside the feet with lava behind it, dug, runs the lava into the bot's cell; allowLava does not dig it (5z)", () => {
  const w = r1Shaft({ [at(1, 0, 0)]: "deepslate" });
  const bot = { x: 0.5, y: 0, z: 0.4 };
  // The block east of the feet (the model's mc.mine(..., { allowLava: true })).
  assert.match(lavaOntoBot(w, V(1, 0, 0), bot, "overworld") ?? "", /runs into the hole and on into the cell of the feet at \(0, 0, 0\)/);
  // East of the head: the lava's level is 0, so at 1 none comes in (only under it).
  assert.equal(lavaRun(w, V(1, 1, 0), 3).length, 0);
  assert.equal(lavaOntoBot(w, V(1, 1, 0), bot, "overworld"), null);
  // The way to look at it: from above its level (the feet at 1, the floor at 0 a block placed under them): the block at the feet's level beside them touches no lava.
  assert.equal(lavaOntoBot(w, V(1, 1, 0), { x: 0.5, y: 1, z: 0.5 }, "overworld"), null);
  // A block two away at the feet's level: the lava runs 3 in the overworld, onto the bot; in the Nether further still.
  // A tunnel at y 0 over a solid floor, x -3 to 1, lava at 3 behind the block at 2.
  const tunnel = (): Record<string, string> => ({ [at(1, 0, 0)]: "air", [at(0, 0, 0)]: "air", [at(-1, 0, 0)]: "air", [at(-2, 0, 0)]: "air", [at(-3, 0, 0)]: "air", [at(3, 0, 0)]: "lava" });
  const far = world(tunnel());
  assert.match(lavaOntoBot(far, V(2, 0, 0), { x: 0.5, y: 0, z: 0.5 }, "overworld") ?? "", /cell of the feet at \(0, 0, 0\)/, "the third cell from the source");
  assert.equal(lavaOntoBot(far, V(2, 0, 0), { x: -0.5, y: 0, z: 0.5 }, "overworld"), null, "the fourth in the overworld: out of its reach");
  assert.match(lavaOntoBot(far, V(2, 0, 0), { x: -2.5, y: 0, z: 0.5 }, "the_nether") ?? "", /\(-3, 0, 0\)/, "the Nether's lava runs 7");
  // Over the head with lava over it: it falls onto the bot.
  const over = r1Shaft({ [at(0, 3, 0)]: "deepslate", [at(0, 4, 0)]: "lava", [at(0, 2, 0)]: "air" });
  assert.match(lavaOntoBot(over, V(0, 3, 0), { x: 0.5, y: 0, z: 0.5 }, "overworld") ?? "", /a cell the bot is in at \(0, 2, 0\)|cell of the head|cell of the feet/);
  // The block under the feet with lava under it.
  const pit = world({ [at(0, 0, 0)]: "air", [at(0, 1, 0)]: "air", [at(0, -1, 0)]: "stone", [at(0, -2, 0)]: "lava" });
  assert.match(lavaOntoBot(pit, V(0, -1, 0), { x: 0.5, y: 0, z: 0.5 }, "overworld") ?? "", /holds the bot up over lava/);
});

test("r1's death: in its shaft, lava at the feet from the east, no footing within reach: a pillar of one gets it out (5z)", () => {
  const w = r1Shaft({ [at(1, 0, 0)]: "lava:2", [at(0, 0, 0)]: "lava:4" });
  const feet = V(0, 0, 0);
  assert.equal(riseFromLava(w, feet), 1);
  assert.deepEqual(footingsFromLava(w, feet, 1, 6), [], "the old search found none either: the blind press");
  assert.deepEqual(lavaInflow(w, feet).map((i) => i.at), ["feet"]);
  const plan = pillarPlan(w, feet, 3);
  assert.ok(plan);
  assert.equal(plan.steps, 1);
  assert.ok(Math.abs(plan.push.x) + Math.abs(plan.push.z) === 1 && !(plan.push.x === 1), `pressed into a wall, not the lava's side: ${plan.push}`);
  const ways = planWays(w, feet, opts());
  assert.equal(ways[0].kind, "pillar");
  // No blocks: a step dug into the wall at the head's level.
  const bare = planWays(w, feet, opts({ blocks: false }));
  assert.equal(bare[0].kind, "dig");
  // Nothing to dig with either: the press away from the lava, west.
  const nothing = planWays(w, feet, opts({ blocks: false, digMs: () => Infinity }));
  assert.equal(nothing[0].kind, "away");
  assert.deepEqual(nothing[0].kind === "away" && nothing[0].dir ? [nothing[0].dir.x, nothing[0].dir.z] : null, [-1, 0]);
});

test("lava falling down the shaft from above: no pillar into it; the lava walled off over the head, else a step dug into the wall (5z)", () => {
  // An inlet at y 3 from the east; the column falls to the floor.
  const w = r1Shaft({ [at(1, 3, 0)]: "lava", [at(0, 3, 0)]: "lava:8", [at(0, 2, 0)]: "lava:8", [at(0, 1, 0)]: "lava:8", [at(0, 0, 0)]: "lava:8" });
  const feet = V(0, 0, 0);
  assert.equal(riseFromLava(w, feet), 4, "the falling column over the feet: swum up");
  assert.equal(pillarPlan(w, feet, 3), null, "every cell up the shaft has lava in it or beside it");
  const ways = planWays(w, feet, opts());
  assert.deepEqual(ways.slice(0, 2).map((x) => x.kind), ["wall", "dig"]);
  const dig = stepDigPlan(w, feet, () => 600);
  assert.ok(dig);
  assert.notDeepEqual([dig.dir.x, dig.dir.z], [1, 0], "not into the side the lava comes from");
  assert.equal(dig.dig.length, 2);
  const wall = ways[0];
  assert.ok(wall.kind === "wall" && wall.cells.some((c) => c.equals(V(0, 2, 0))), "the cell over the head");
  // No blocks: the step dug first.
  assert.equal(planWays(w, feet, opts({ blocks: false }))[0].kind, "dig");
});

test("n4's death: a pool one deep in a basalt delta, a wall two high east: no footing two up from a pool one deep; a pillar first, a walk to the ledge one up two west next (5z)", () => {
  // The cells round (-7645, 60, 2563) as the bot found them (server 2 after the run), relative to it:
  // floor basalt at -1; lava at 0 in the bot's cell, west of it and north; basalt east (two high) and
  // south; the ledge (-7647, 60, 2563) one up two west; air over the lava.
  const c: Record<string, string> = {};
  for (let x = -6; x <= 4; x++) for (let z = -3; z <= 3; z++) for (let y = 1; y <= 4; y++) c[at(x, y, z)] = "air";
  for (let x = -6; x <= 4; x++) for (let z = -3; z <= 3; z++) c[at(x, -1, z)] = "basalt";
  Object.assign(c, {
    [at(0, 0, 0)]: "lava",
    [at(-1, 0, 0)]: "lava",
    [at(-1, 0, -1)]: "lava",
    [at(0, 0, -1)]: "lava",
    [at(-1, 0, 1)]: "lava",
    [at(0, 0, -2)]: "lava",
    [at(1, 0, -2)]: "lava",
    [at(1, 0, 0)]: "basalt",
    [at(1, 1, 0)]: "basalt",
    [at(1, 0, 1)]: "basalt",
    [at(1, 1, 1)]: "basalt",
    [at(1, 0, -1)]: "basalt",
    [at(1, 1, -1)]: "basalt",
    [at(0, 0, 1)]: "basalt",
    [at(0, 1, 1)]: "basalt",
    [at(-2, 0, 0)]: "basalt",
    [at(-2, 0, -1)]: "basalt",
    [at(-2, 0, 1)]: "basalt",
    [at(-3, 0, 0)]: "air",
    [at(-3, 0, 1)]: "air",
    [at(-3, 0, -1)]: "air"
  });
  const w = world(c, "basalt");
  const feet = V(0, 0, 0);
  assert.equal(riseFromLava(w, feet), 1);
  // The old search (two up from any lava) took the top of the wall east, out of reach: rise 2 finds it in the first ring.
  assert.ok(footingsFromLava(w, feet, 2, 1).some((f) => f.cell.equals(V(1, 2, 0))), "two up east, the run's target");
  assert.deepEqual(footingsFromLava(w, feet, 1, 1), [], "one up: none in the first ring");
  const ledge = footingsFromLava(w, feet, 1, 6)[0];
  assert.deepEqual([ledge.cell.toString(), ledge.ring], ["(-2, 1, 0)", 2]);
  const ways = planWays(w, feet, opts());
  assert.deepEqual(ways.slice(0, 2).map((x) => x.kind), ["pillar", "walk"]);
  const pillar = ways[0];
  assert.ok(pillar.kind === "pillar" && pillar.plan.steps === 1 && pillar.plan.push.equals(V(1, 0, 0)), "pressed against the wall east");
});

test("a footing beside, one up: the step out first; in lava over the feet (swimming), two up counts (5z)", () => {
  const c: Record<string, string> = { [at(0, 0, 0)]: "lava", [at(0, 1, 0)]: "air", [at(0, 2, 0)]: "air", [at(1, 1, 0)]: "air", [at(1, 2, 0)]: "air" };
  const w = world(c, "stone");
  const ways = planWays(w, V(0, 0, 0), opts());
  assert.equal(ways[0].kind, "step");
  // Deep: lava over the feet too, a shore two up beside.
  const deep = world({ [at(0, 0, 0)]: "lava", [at(0, 1, 0)]: "lava", [at(0, 2, 0)]: "air", [at(0, 3, 0)]: "air", [at(1, 2, 0)]: "air", [at(1, 3, 0)]: "air", [at(0, -1, 0)]: "lava" }, "stone");
  assert.equal(riseFromLava(deep, V(0, 0, 0)), 2);
  assert.ok(footingsFromLava(deep, V(0, 0, 0), 2, 1).some((f) => f.cell.equals(V(1, 2, 0))));
});

test("in a lava lake with nothing to press against: no pillar, no step dug; a swim to a shore within 16, last the press (5z)", () => {
  // Lava 3 deep from x -20 to 20 (z too), a stone shore from x 12 on at the lava's top (y 2), air over it all.
  const c: Record<string, string> = {};
  for (let x = -20; x <= 20; x++) for (let z = -3; z <= 3; z++) {
    for (let y = 0; y <= 2; y++) c[at(x, y, z)] = x >= 12 ? "stone" : "lava";
    for (let y = 3; y <= 6; y++) c[at(x, y, z)] = "air";
  }
  const w = world(c, "stone");
  const feet = V(0, 2, 0);
  assert.equal(riseFromLava(w, feet), 1);
  assert.equal(pillarPlan(w, feet, 3), null, "no wall beside the feet");
  // 17g (docs/phases/17g.md): the lake's sides at z -4 and 4 (the world's stone round it) rise over its top, 3 off: the edge way first
  // (a swim to the cell beside one and a block under the body there), the shore and the press after it; the line's order with the
  // switch off.
  lavaExitKnobs.edge = false;
  let ways;
  try {
    ways = planWays(w, feet, opts());
  } finally {
    lavaExitKnobs.edge = true;
  }
  assert.deepEqual(ways.map((x) => x.kind), ["shore", "away"]);
  assert.ok(ways[0].kind === "shore" && ways[0].target.equals(V(12, 3, 0)), `the nearest shore: ${ways[0].kind === "shore" ? ways[0].target : ""}`);
  const fix = planWays(w, feet, opts());
  assert.deepEqual(fix.map((x) => x.kind), ["edge", "shore", "away"]);
  assert.ok(fix[0].kind === "edge" && fix[0].plan.spot.y === 2 && Math.abs(fix[0].plan.spot.z) === 3 && fix[0].plan.spot.x === 0 && Math.abs(fix[0].plan.push.z) === 1, JSON.stringify(fix[0]));
});

test("a source set at the feet on an open floor: the cells beside it are reached by its run, 3 out in the overworld and 7 in the Nether (body.itest's \"gets out of lava\", 5z)", () => {
  const c: Record<string, string> = { [at(0, 0, 0)]: "lava" };
  for (let x = -10; x <= 10; x++) for (let z = -2; z <= 2; z++) for (let y = 0; y <= 2; y++) c[at(x, y, z)] ??= "air";
  const w = world(c, "stone");
  assert.equal(lavaWillReach(w, V(1, 0, 0), "overworld"), true);
  assert.equal(lavaWillReach(w, V(3, 0, 0), "overworld"), true);
  assert.equal(lavaWillReach(w, V(4, 0, 0), "overworld"), false);
  assert.equal(lavaWillReach(w, V(7, 0, 0), "the_nether"), true);
  assert.equal(lavaWillReach(w, V(8, 0, 0), "the_nether"), false);
  // Flowing lava at level 4 (amount 4) runs one more cell in the overworld.
  const flowing = world({ ...c, [at(0, 0, 0)]: "lava:4" }, "stone");
  assert.equal(lavaWillReach(flowing, V(1, 0, 0), "overworld"), true);
  assert.equal(lavaWillReach(flowing, V(2, 0, 0), "overworld"), false);
  // On a pillar's top over the lava: the lava at the level under it does not run up.
  assert.equal(lavaWillReach(world({ [at(0, 0, 0)]: "cobblestone", [at(0, 1, 0)]: "air", [at(0, 2, 0)]: "air", [at(1, 0, 0)]: "lava", [at(1, 1, 0)]: "air" }, "air"), V(0, 1, 0), "overworld"), false);
});

test("a source set at the feet on an open floor: no step to the cell beside it (its run reaches it), a walk to the first footing clear of the run (5z)", () => {
  const c: Record<string, string> = { [at(0, 0, 0)]: "lava" };
  for (let x = -10; x <= 10; x++) for (let z = -10; z <= 10; z++) for (let y = 0; y <= 2; y++) c[at(x, y, z)] ??= "air";
  const w = world(c, "stone");
  const ways = planWays(w, V(0, 0, 0), opts());
  assert.equal(ways[0].kind, "walk");
  const t = ways[0].kind === "walk" ? ways[0].target : V(0, 0, 0);
  assert.equal(lavaWillReach(w, t, "overworld"), false, `${t}`);
  assert.ok(Math.max(Math.abs(t.x), Math.abs(t.z)) <= 4, `the nearest clear one: ${t}`);
});

test("out at a pool's edge: on to a footing a step back from it; on a pillar in the pool: stay (no floor on the way) (5z, the coordinator's r1 R106)", () => {
  // A pool one deep at x 0..2 (y 0), a netherrack floor from x -6 to -1 at y 0 (its top the ground at 1).
  const c: Record<string, string> = {};
  for (let x = -6; x <= 4; x++) for (let z = -3; z <= 3; z++) {
    c[at(x, 0, z)] = x >= 0 && x <= 2 ? "lava" : "netherrack";
    for (let y = 1; y <= 3; y++) c[at(x, y, z)] = "air";
  }
  const w = world(c, "netherrack");
  // Stepped out at the edge, on (-1, 0, 0): lava beside, one under.
  const out = clearFooting(w, V(-1, 1, 0), new Vec3(-0.5, 1, 0.5), "the_nether");
  assert.ok(out && out.edge && out.cell.x <= -2, `a step back: ${out?.cell}`);
  // Two back already: stays.
  assert.equal(clearFooting(w, V(-3, 1, 0), new Vec3(-2.5, 1, 0.5), "the_nether"), null);
  // On a pillar in the middle of the pool (a block at (1, 0, 0), the feet over it): every way off is over lava.
  const pillar = world({ ...c, [at(1, 0, 0)]: "cobblestone" }, "netherrack");
  assert.equal(clearFooting(pillar, V(1, 1, 0), new Vec3(1.5, 1, 0.5), "the_nether"), null);
});

test("in a lava sea, the feet two under its top: the shore three up counts, and with none the press goes towards the nearest rock (5z, r1 R149 at 4,523 s)", () => {
  // The sea's lava at y 0 to 2 everywhere but a cliff of netherrack from x 3 (up to y 9) and a shore at x -12.
  const c: Record<string, string> = {};
  for (let x = -14; x <= 8; x++) for (let z = -6; z <= 6; z++) for (let y = -2; y <= 9; y++) {
    c[at(x, y, z)] = x >= 3 ? "netherrack" : x <= -12 ? (y <= 2 ? "netherrack" : "air") : y <= 2 ? "lava" : "air";
  }
  const w = world(c, "netherrack");
  const feet = V(0, 0, 0);
  assert.equal(riseFromLava(w, feet), 3);
  const ways = planWays(w, feet, opts({ blocks: false, digMs: () => Infinity }));
  const shore = ways.find((x) => x.kind === "shore");
  assert.ok(shore && shore.kind === "shore" && shore.target.equals(V(-12, 3, 0)), `the shore three up: ${shore && shore.kind === "shore" ? shore.target : "none"}`);
  // The press: towards the cliff three east, the nearest rock at the feet's level.
  assert.deepEqual(nearestSolidWay(w, feet), V(3, 0, 0));
});

test("6d: a diagonal step past a corner of lava or fire, at the feet or the head or a block over it, is one the box touches", () => {
  const cells = new Map<string, string>([["1,64,0", "lava"]]);
  const look = (p: Vec3) => ({ name: cells.get(`${p.x},${p.y},${p.z}`) ?? "air", boundingBox: "empty" });
  // From (0, 64, 0) north-east to (1, 64, 1): the corner (1, 64, 0) at the feet is lava.
  assert.deepEqual(diagonalPastLava(look, { x: 0, y: 64, z: 0 }, { x: 1, z: 1 }, 64), new Vec3(1, 64, 0));
  // The other way round: no corner of it.
  assert.equal(diagonalPastLava(look, { x: 0, y: 64, z: 0 }, { x: -1, z: 1 }, 64), null);
  // A falling column beside at the head's height, a step down: from 66 down to 65, lava at (1, 67, 0).
  cells.clear();
  cells.set("1,67,0", "lava");
  assert.ok(diagonalPastLava(look, { x: 0, y: 66, z: 0 }, { x: 1, z: 1 }, 65));
  // Lava a block under the lower feet (a pool's top beside the way): not touched.
  cells.clear();
  cells.set("1,63,0", "lava");
  assert.equal(diagonalPastLava(look, { x: 0, y: 64, z: 0 }, { x: 1, z: 1 }, 64), null);
  cells.set("0,64,1", "fire");
  assert.ok(diagonalPastLava(look, { x: 0, y: 64, z: 0 }, { x: 1, z: 1 }, 64));
});

test("6d: put out the fire: alight out of the lava and the fire, with a water bucket (not in the Nether) or water within 6; not with fire resistance, nor standing in fire", () => {
  const fakeBot = (o: { burning: boolean; items?: string[]; dimension?: string; water?: Vec3 | null; fireAt?: boolean; resistant?: boolean }) =>
    ({
      entity: { position: new Vec3(0.5, 64, 0.5), metadata: [o.burning ? 0x01 : 0], effects: o.resistant ? { 12: {} } : {} },
      registry: { effectsByName: { FireResistance: { id: 12 } }, blocksByName: { water: { id: 86 } } },
      game: { dimension: o.dimension ?? "overworld" },
      health: 14,
      inventory: { items: () => (o.items ?? []).map((name) => ({ name, count: 1 })) },
      blockAt: (p: Vec3) => ({ name: o.fireAt && p.y === 64 && p.x === 0 && p.z === 0 ? "fire" : p.y < 64 ? "stone" : "air", boundingBox: p.y < 64 ? "block" : "empty" }),
      findBlocks: () => (o.water ? [o.water] : [])
    }) as never;
  assert.match(burningWithWaterAtHand(fakeBot({ burning: true, items: ["water_bucket"] })) ?? "", /a water bucket carried/);
  assert.equal(burningWithWaterAtHand(fakeBot({ burning: true, items: ["water_bucket"], dimension: "the_nether" })), null, "water does not stay in the Nether");
  assert.match(burningWithWaterAtHand(fakeBot({ burning: true, water: new Vec3(3, 64, 0) })) ?? "", /water 3 off/);
  assert.equal(burningWithWaterAtHand(fakeBot({ burning: true })), null, "no water at hand");
  assert.equal(burningWithWaterAtHand(fakeBot({ burning: false, items: ["water_bucket"] })), null);
  assert.equal(burningWithWaterAtHand(fakeBot({ burning: true, items: ["water_bucket"], resistant: true })), null);
  assert.equal(burningWithWaterAtHand(fakeBot({ burning: true, items: ["water_bucket"], fireAt: true })), null, "standing in fire: out_of_fire's");
});

test("6d: running lava beside a cell at its own height, diagonals too (a fall, a stream), is no step; a still source beside, or running lava a block under, is", () => {
  const cells = new Map<string, number>();
  const look = (p: Vec3) => (cells.has(`${p.x},${p.y},${p.z}`) ? { name: "lava", boundingBox: "empty", getProperties: () => ({ level: cells.get(`${p.x},${p.y},${p.z}`) }) } : { name: "air", boundingBox: "empty", getProperties: () => ({}) });
  cells.set("1,20,0", 2);
  assert.equal(lavaStreamBeside(look, new Vec3(0, 20, 0)), true, "flowing at its level");
  cells.clear();
  cells.set("0,20,1", 8);
  assert.equal(lavaStreamBeside(look, new Vec3(0, 20, 0)), true, "falling at its level");
  cells.clear();
  cells.set("1,20,0", 0);
  assert.equal(lavaStreamBeside(look, new Vec3(0, 20, 0)), false, "a source");
  cells.clear();
  cells.set("1,19,0", 3);
  assert.equal(lavaStreamBeside(look, new Vec3(0, 20, 0)), false, "a block under");
  cells.set("1,21,1", 3);
  assert.equal(lavaStreamBeside(look, new Vec3(0, 20, 0)), false, "diagonal a block over");
  cells.set("1,20,1", 3);
  assert.equal(lavaStreamBeside(look, new Vec3(0, 20, 0)), true, "diagonal at its level (the box swings there at a turn)");
});
