// Unit tests of round rise1 (docs/phases/rise1.md): the climb first at night too (dayUp.ts judgeUp with `deep`), what keeps the
// bot walled in under the top (nightLacks), and the way through a sea's bed (seaRise.ts), read off columns of blocks.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { straightUpClear } from "./climbOut";
import { dayUpKnobs, judgeUp, nightLacks, type UpState } from "./dayUp";
import { SEA_DEEP, seaColumn, seaStep, type SeaColumn, type SeaLookup } from "./seaRise";

const night = (over: Partial<UpState> = {}): UpState => ({ below: true, night: true, went: null, missing: [], meals: 0, health: 20, ...over });

test("rise1: at night from below the bot goes up first, fit or not, and no food is asked for", () => {
  assert.deepEqual(judgeUp(night()), { what: "up", why: "night, the bot below ground, its gear whole and its health full" });
  const unfit = judgeUp(night({ missing: ["a shield"], health: 13.2 }));
  assert.equal(unfit?.what, "up", "not fit: up all the same");
  assert.match(unfit?.why ?? "", /\(no shield, health 14 of 20: walled in at the top until day or until that is made good\)/);
  assert.equal(judgeUp(night({ below: false })), null, "at the surface already: nothing to climb");
  assert.equal(judgeUp(night({ night: false, missing: ["boots"] }))?.why, "day, the bot below ground", "by day as before, whatever it lacks");
});

test("rise1: tonight's way below keeps 14w's rule; whole again it goes up with no food counted", () => {
  assert.equal(judgeUp(night({ went: { whole: true } }))?.what, "stay", "it went below whole: until day");
  assert.equal(judgeUp(night({ went: { whole: false }, missing: ["boots"] }))?.what, "stay", "the gear made again below");
  assert.deepEqual(judgeUp(night({ went: { whole: false }, meals: 2 })), { what: "up", why: "night, the bot below ground, its gear whole and its health full" });
});

test("rise1: the knob off is the line: at night below by its own way, no climb", () => {
  dayUpKnobs.deep = false;
  try {
    assert.equal(judgeUp(night()), null);
    assert.equal(judgeUp(night({ missing: ["a shield"] })), null);
  } finally {
    dayUpKnobs.deep = true;
  }
});

test("rise1: what the bot lacks for the night: its gear's pieces, and the health as the hearts show it", () => {
  assert.deepEqual(nightLacks({ missing: [], health: 19.4 }), [], "half a heart shown full is full");
  assert.deepEqual(nightLacks({ missing: ["helmet", "boots (the iron_boots worn out)", "a pickaxe"], health: 19 }), ["no helmet", "worn-out boots", "no pickaxe", "health 19 of 20"]);
});

// ---- the columns: y 0 up, one string a column, the rest stone below and air over it ------------------------------------------

const KIND: Record<string, { name: string; boundingBox: string; hardness: number | null }> = {
  s: { name: "stone", boundingBox: "block", hardness: 1.5 },
  g: { name: "gravel", boundingBox: "block", hardness: 0.6 },
  w: { name: "water", boundingBox: "empty", hardness: 100 },
  k: { name: "kelp_plant", boundingBox: "empty", hardness: 0 },
  ".": { name: "air", boundingBox: "empty", hardness: 0 },
  i: { name: "ice", boundingBox: "block", hardness: 0.5 },
  l: { name: "lava", boundingBox: "empty", hardness: 100 },
  b: { name: "bedrock", boundingBox: "block", hardness: null },
  m: { name: "magma_block", boundingBox: "block", hardness: 0.5 },
  u: { name: "bubble_column", boundingBox: "empty", hardness: 0 }
};

/** A world of columns by "x,z", the one at "*" everywhere else. */
function world(columns: Record<string, string>): { lookup: SeaLookup; column: (x: number, z: number) => SeaColumn | null } {
  const of = (x: number, z: number): string => columns[`${x},${z}`] ?? columns["*"];
  const lookup: SeaLookup = (p) => (p.y < 0 ? KIND.s : (KIND[of(p.x, p.z)[p.y] ?? "."] ?? null));
  const top = (x: number, z: number): number | null => {
    const c = of(x, z);
    for (let y = c.length - 1; y >= 0; y--) if (c[y] !== "." && KIND[c[y]].name !== "air") return y;
    return null;
  };
  return { lookup, column: (x, z) => seaColumn(lookup, x, z, top(x, z)) };
}

test("rise1: a column of open sea is water from the sky down to its bed; a flooded cave's, ice, magma and too deep water are none", () => {
  const { column } = world({ "*": "ssssssswwwkw", "1,0": "ssswwsss", "2,0": "sssssggwww", "3,0": "ssswwwi", "4,0": "ssmuuu", "5,0": `sss${"w".repeat(SEA_DEEP + 1)}`, "6,0": `sss${"w".repeat(SEA_DEEP)}`, "7,0": "ssss" });
  assert.deepEqual(column(0, 0), { x: 0, z: 0, surface: 11, bed: 6, firm: 6 });
  assert.equal(column(1, 0), null, "a flooded cave: ground over its water");
  assert.deepEqual(column(2, 0), { x: 2, z: 0, surface: 9, bed: 6, firm: 4 }, "gravel over stone: the stone is what holds");
  assert.equal(column(3, 0), null, "ice on the water");
  assert.equal(column(4, 0), null, "a bubble column over magma");
  assert.equal(column(5, 0), null, "deeper than the air lasts");
  assert.equal(column(6, 0)?.bed, 2);
  assert.equal(column(7, 0), null, "dry ground");
});

test("rise1: under a bed of stone: up until four cells or fewer are over the head, then those dug over it, the top one last", () => {
  const { lookup, column } = world({ "*": "ssssssssssssssssssssww" });
  assert.equal(seaStep(lookup, { x: 0.5, y: 4, z: 0.5 }, column)?.what, "up");
  const far = seaStep(lookup, { x: 0.5, y: 4, z: 0.5 }, column);
  assert.equal(far?.what === "up" ? far.by : 0, 4);
  // The bed's top at y 19; the feet at 14, the head at 15: four cells over it.
  const near = seaStep(lookup, { x: 0.5, y: 14, z: 0.5 }, column);
  assert.deepEqual(near?.what === "open" ? near.dig : null, [16, 17, 18, 19].map((y) => new Vec3(0, y, 0)));
  const one = seaStep(lookup, { x: 0.5, y: 13, z: 0.5 }, column);
  assert.equal(one?.what === "up" ? one.by : 0, 3, "not up into the last two");
});

test("rise1: under sand or gravel the last stone stays over the head, and the column beside is opened (never from under it)", () => {
  const sea = "sssssssssggggwww";
  const { lookup, column } = world({ "*": sea });
  // The last stone at y 8: the feet at 6, the head under it.
  const up = seaStep(lookup, { x: 0.5, y: 3, z: 0.5 }, column);
  assert.equal(up?.what === "up" ? up.by : 0, 3);
  const side = seaStep(lookup, { x: 0.5, y: 6, z: 0.5 }, column);
  assert.equal(side?.what, "side");
  if (side?.what === "side") {
    assert.equal(Math.abs(side.side.x) + Math.abs(side.side.z), 1, "a column beside");
    assert.deepEqual(side.dig.map((c) => c.y), [6, 7, 8], "its stone from the feet up to the gravel");
    assert.ok(side.dig.every((c) => c.x !== 0 || c.z !== 0), "nothing over the own head");
  }
});

test("rise1: every side's stone higher than the bot's own: into the column beside first; no side to open: said", () => {
  const hole = world({ "*": "sssssssssssggwww", "0,0": "sssssssssggggwww" });
  const step = seaStep(hole.lookup, { x: 0.5, y: 6, z: 0.5 }, hole.column);
  assert.equal(step?.what, "step");
  const shut = world({ "*": "bbbbbbbbbbbbbwww", "0,0": "sssssssssggggwww" });
  const no = seaStep(shut.lookup, { x: 0.5, y: 6, z: 0.5 }, shut.column);
  assert.equal(no?.what, "no");
});

test("rise1: lava beside the opening or a bed no tool digs: not opened; a cave's flooded ceiling gives no step at all", () => {
  const lava = world({ "*": "sssssssssww", "1,0": "ssssssslsww" });
  const a = seaStep(lava.lookup, { x: 0.5, y: 4, z: 0.5 }, lava.column);
  assert.equal(a?.what, "no");
  assert.match(a?.what === "no" ? a.why : "", /lava/);
  const bed = world({ "*": "ssssssssbww" });
  assert.equal(seaStep(bed.lookup, { x: 0.5, y: 4, z: 0.5 }, bed.column)?.what, "no");
  const cave = world({ "*": "sssssswwwwssssss" });
  assert.equal(seaStep(cave.lookup, { x: 0.5, y: 2, z: 0.5 }, cave.column), null);
});

test("rise1: straight up after a walk that stopped: as far as rock and air go, never into water, lava or what falls", () => {
  const world = (over: Record<string, string>) => (p: { x: number; y: number; z: number }): { name: string; boundingBox: string } => {
    const name = over[`${p.x},${p.y},${p.z}`] ?? (p.y < 12 ? "stone" : "air");
    return { name, boundingBox: /^(air|water|lava|kelp_plant)$/.test(name) ? "empty" : "block" };
  };
  const feet = { x: 0, y: 4, z: 0 };
  assert.equal(straightUpClear(world({}), feet, 4), 4);
  // A cave 3 high over the bot: through it.
  assert.equal(straightUpClear(world({ "0,6,0": "air", "0,7,0": "air", "0,8,0": "air" }), feet, 4), 4);
  // Water three over the head: stops with a block left under it; beside the column the same; a plant in water too.
  assert.equal(straightUpClear(world({ "0,8,0": "water" }), feet, 4), 1);
  assert.equal(straightUpClear(world({ "1,7,0": "lava" }), feet, 4), 1);
  assert.equal(straightUpClear(world({ "0,6,1": "kelp_plant" }), feet, 4), 0);
  // Gravel over the cell to dig; bedrock.
  assert.equal(straightUpClear(world({ "0,7,0": "gravel" }), feet, 4), 0);
  assert.equal(straightUpClear(world({ "0,8,0": "bedrock" }), feet, 4), 2);
});
