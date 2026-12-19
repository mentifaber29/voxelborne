// Round 18b (docs/phases/18b.md): the boat edge made in a floor (boatHole.ts): where it can be made, the ride judged by boatDown's
// own rules on the world with its cells dug, the landing over land rather than at the lava's edge, the cells it never digs, and
// when goTo may make one. The server drill: boatHole18b.itest.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { DropView, ViewBlock } from "./boatDrop";
import { HOLE_DEPTH, MADE_WITHIN, boatHoleKnobs, floorYOf, forTests, judgeMade, madeCandidates, madeEdgeFits, madeEdges, withDug } from "./boatHole";

const FULL: number[][] = [[0, 0, 0, 1, 1, 1]];
const SOUL: number[][] = [[0, 0, 0, 1, 0.875, 1]];

/** A world of named cells (air elsewhere inside the box x, z -24..24, y -8..40; unloaded outside it), all in sight. */
function world(cells: Map<string, string>): DropView {
  return {
    block(x: number, y: number, z: number): ViewBlock | null {
      if (Math.abs(x) > 24 || Math.abs(z) > 24 || y < -8 || y > 40) return null;
      const name = cells.get(`${x},${y},${z}`) ?? "air";
      if (name === "air" || name === "lava" || name === "nether_portal") return { name, shapes: [] };
      return { name, shapes: name === "soul_sand" ? SOUL : FULL };
    },
    seen: () => true
  };
}

function fill(cells: Map<string, string>, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, name: string): void {
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) cells.set(`${x},${y},${z}`, name);
}

/**
 * z17a-s1's place in small: a plate of netherrack (y 10, one thick) over a cave 9 high; under it the ground at y 0, a crust of
 * soul sand over lava (y -1) where x <= 2 (the portal's spit by the lava sea), land of netherrack two deep where x >= 3. The
 * bot in a pit on the plate at (0, 11, 0): its body's cells dug.
 */
function cave(): Map<string, string> {
  const cells = new Map<string, string>();
  fill(cells, -12, 12, 10, 10, -12, 12, "netherrack");
  fill(cells, -12, 12, 11, 13, -12, 12, "netherrack");
  fill(cells, -1, 1, 11, 13, -1, 1, "air");
  fill(cells, -12, 2, 0, 0, -12, 12, "soul_sand");
  fill(cells, -12, 2, -1, -1, -12, 12, "lava");
  fill(cells, 3, 12, -1, 0, -12, 12, "netherrack");
  fill(cells, -12, 12, -3, -2, -12, 12, "netherrack");
  return cells;
}

const GOAL = { x: 0, y: 1, z: 0 };

test("18b: in a pit on a one-thick plate the floor round the bot is no edge, and a hole can be made in it", () => {
  const view = world(cave());
  const c = madeCandidates(view, { x: 0, y: 11, z: 0 }, 10, { toward: GOAL });
  assert.ok(c.length > 0, "places for a hole");
  for (const m of c.slice(0, 20)) {
    assert.ok(m.hole.length >= 1 && m.hole.length <= 4 * HOLE_DEPTH, `a hole of ${m.hole.length}`);
    assert.ok(m.hole.every((h) => h.y === 10), "through the plate's one layer");
    assert.ok(m.room.every((r) => r.y === 11 || r.y === 12), "room two high over the floor");
  }
});

test("18b: straight down lands at the lava's edge (lava under the crust): the made edge goes aside, over the land", () => {
  const view = world(cave());
  const made = madeEdges(view, { x: 0, y: 11, z: 0 }, 10, { toward: GOAL, minDrop: 4, lowestY: GOAL.y - 6 });
  assert.ok(made.length > 0, "a made edge whose ride is safe");
  for (const m of made) {
    assert.ok(m.landing.x - 0.6875 >= 2, `landed over the land (x ${m.landing.x.toFixed(2)})`);
    assert.ok(m.drop >= 9 && m.drop <= 11, `a drop of ${m.drop}`);
  }
  // The best is the nearest the goal of those: within a few blocks of the land's edge.
  assert.ok(made[0].landing.x < 8, `near (x ${made[0].landing.x.toFixed(2)})`);
});

test("18b: the made edge's ride is judged with its cells dug: without them its floor block is no edge", () => {
  const view = world(cave());
  const c = madeCandidates(view, { x: 0, y: 11, z: 0 }, 10, { toward: GOAL });
  const ok = c.map((m) => ({ m, j: judgeMade(view, { x: 0, y: 11, z: 0 }, m, { toward: GOAL, lowestY: -5 }) })).find(({ j }) => "edge" in j);
  assert.ok(ok, "one judged safe");
  const dug = withDug(view, new Set([...ok.m.room, ...ok.m.hole].map((p) => `${p.x},${p.y},${p.z}`)));
  for (const h of ok.m.hole) assert.equal(dug.block(h.x, h.y, h.z)?.name, "air");
  assert.equal(view.block(ok.m.hole[0].x, ok.m.hole[0].y, ok.m.hole[0].z)?.name, "netherrack");
});

test("18b: a land everywhere under the plate: the hole by the bot", () => {
  const cells = cave();
  fill(cells, -12, 12, -1, 0, -12, 12, "netherrack");
  const made = madeEdges(world(cells), { x: 0, y: 11, z: 0 }, 10, { toward: GOAL, lowestY: -5 });
  assert.ok(made.length > 0);
  assert.ok(Math.hypot(made[0].landing.x - GOAL.x, made[0].landing.z - GOAL.z) < 3.5, `by the goal: ${JSON.stringify(made[0].landing)}`);
});

test("18b: an open plate (air over it, the drill's climb): the hole three wide, the boat set in the floor block's middle falls", () => {
  const cells = cave();
  fill(cells, -12, 12, 11, 13, -12, 12, "air");
  const view = world(cells);
  const c = madeCandidates(view, { x: 0, y: 11, z: 0 }, 10, { toward: GOAL });
  assert.ok(c.length > 0 && c.every((m) => m.room.length === 0), "nothing over the plate to dig");
  assert.ok(c.every((m) => m.hole.length === 6), "three wide, two long");
  const made = madeEdges(view, { x: 0, y: 11, z: 0 }, 10, { toward: GOAL, lowestY: -5 });
  assert.ok(made.length > 0, "a ride that leaves the edge and lands on the land");
  assert.ok(made[0].landing.x - 0.6875 >= 2, `over the land: ${JSON.stringify(made[0].landing)}`);
  // Two wide there, the boat in the floor block's middle lies across the hole and never falls (600 of 600 in the drill's first rep).
  const m = c[0];
  const lat = m.dir.x === 0 ? { x: 1, z: 0 } : { x: 0, z: 1 };
  const narrow = { ...m, hole: m.hole.filter((h) => (h.x - m.floor.x) * lat.x + (h.z - m.floor.z) * lat.z !== -m.side && (h.x - m.floor.x) * lat.x + (h.z - m.floor.z) * lat.z !== -1) };
  const j = judgeMade(view, { x: 0, y: 11, z: 0 }, narrow, { toward: GOAL, lowestY: -5 });
  assert.ok("why" in j && /does not get off the edge/.test(j.why), "why" in j ? j.why : "a two wide hole judged safe");
});

test("18b: in rock (the pit) the wall beside the floor block sets the boat aside: two wide is enough", () => {
  const view = world(cave());
  const made = madeEdges(view, { x: 0, y: 11, z: 0 }, 10, { toward: GOAL, lowestY: -5 });
  assert.ok(made.some((m) => m.hole.length === 4), "a hole of two by two among the safe");
});

test("18b: a plate thicker than HOLE_DEPTH gets no hole", () => {
  const cells = cave();
  fill(cells, -12, 12, 8, 9, -12, 12, "netherrack");
  assert.equal(madeCandidates(world(cells), { x: 0, y: 11, z: 0 }, 10, { toward: GOAL }).length, 0);
});

test("18b: lava over the cave's whole floor: no made edge (the landing rules stay boatDown's)", () => {
  const cells = cave();
  fill(cells, -12, 12, 0, 0, -12, 12, "air");
  fill(cells, -12, 12, -1, -1, -12, 12, "lava");
  assert.equal(madeEdges(world(cells), { x: 0, y: 11, z: 0 }, 10, { toward: GOAL, lowestY: -5 }).length, 0);
});

test("18b: never a dig that lets lava in, under a falling block, or of a block no player digs", () => {
  const cells = cave();
  cells.set("5,10,0", "netherrack");
  cells.set("6,10,0", "lava");
  cells.set("5,13,3", "gravel");
  cells.set("5,11,4", "bedrock");
  const view = world(cells);
  const none = new Set<string>();
  assert.match(forTests.undiggable(view, { x: 5, y: 10, z: 0 }, none) ?? "", /lava beside/);
  assert.equal(forTests.undiggable(view, { x: 5, y: 10, z: 0 }, new Set(["6,10,0"])), null, "a neighbour dug too is no inflow");
  cells.set("5,12,3", "netherrack");
  assert.match(forTests.undiggable(world(cells), { x: 5, y: 12, z: 3 }, none) ?? "", /gravel over/);
  assert.match(forTests.undiggable(view, { x: 5, y: 11, z: 4 }, none) ?? "", /bedrock/);
  for (const m of madeCandidates(view, { x: 0, y: 11, z: 0 }, 10, { toward: GOAL })) {
    for (const c of [...m.room, ...m.hole]) assert.equal(forTests.undiggable(view, c, new Set([...m.room, ...m.hole].map((p) => `${p.x},${p.y},${p.z}`))), null, `${JSON.stringify(c)} may be dug`);
  }
});

test("18b: not into a nether portal, nor down beside one", () => {
  const cells = cave();
  fill(cells, -12, 12, -1, 0, -12, 12, "netherrack");
  // A portal standing on the land round the goal: its cells (no collision) where the rides near the goal would come down.
  for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) for (let y = 1; y <= 3; y++) cells.set(`${x},${y},${z}`, "nether_portal");
  const made = madeEdges(world(cells), { x: 0, y: 11, z: 0 }, 10, { toward: GOAL, lowestY: -5 });
  for (const m of made) {
    const near = Math.max(Math.abs(m.landing.x), Math.abs(m.landing.z)) - 0.6875;
    assert.ok(near > 4, `landed clear of the portal's cells: ${JSON.stringify(m.landing)}`);
  }
});

test("18b: the floor block under the feet, soul sand's as a full block's", () => {
  assert.equal(floorYOf(46), 45);
  assert.equal(floorYOf(45.875), 45);
  assert.equal(floorYOf(45.5), 45);
});

test("18b: goTo makes a boat edge only in the Nether, for a goal straight below, with the knob on", () => {
  const bot = (dimension: string, at: { x: number; y: number; z: number }): Bot => ({ entity: { position: new Vec3(at.x, at.y, at.z) }, game: { dimension } }) as unknown as Bot;
  const here = { x: -2082.5, y: 45.875, z: 241.5 };
  const portal = { x: -2083, y: 33, z: 241 };
  assert.equal(madeEdgeFits(bot("minecraft:the_nether", here), portal), true);
  assert.equal(madeEdgeFits(bot("minecraft:overworld", here), portal), false, "not in the overworld");
  assert.equal(madeEdgeFits(bot("minecraft:the_nether", here), { ...portal, y: 43 }), false, "less than BOAT_MIN_DROP down");
  assert.equal(madeEdgeFits(bot("minecraft:the_nether", here), { ...portal, x: here.x + MADE_WITHIN + 1 }), false, "not straight below");
  boatHoleKnobs.made = false;
  try {
    assert.equal(madeEdgeFits(bot("minecraft:the_nether", here), portal), false, "the knob off");
  } finally {
    boatHoleKnobs.made = true;
  }
});
