// Round 13n: the roof over the head (walls.ts roofOf), pure. z12h-s8's pit in the lush cave's floor (the fixture
// 13n-z12h-s8-pit, read at the death): the line's walls closed all 8 cells round the feet with one block, and the cell over
// the head stayed open to the cave on three sides; and the cases the roof leaves as the line (flat open ground, a tunnel,
// a shaft, water).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { REPLACEABLE } from "./blocks";
import { readSite, siteLookup } from "./testing/siteFixture";
import { boxOf, planWalls, roofOf, type CellLookup } from "./walls";

const replaceable = (name: string): boolean => REPLACEABLE.has(name);

/** The fixture as a lookup, with `set` over it (the run's wall block taken out, the roof put in). */
function pit(set: Record<string, string> = {}): CellLookup {
  const site = siteLookup(readSite("13n-z12h-s8-pit"));
  return (x, y, z) => {
    const over = set[`${x},${y},${z}`];
    if (over) return { name: over, boundingBox: over === "air" || over === "water" ? "empty" : "block" };
    return site(new Vec3(x, y, z));
  };
}
const FEET = { x: -8822, y: 9, z: -4226 };
const RUN_BLOCK = `${FEET.x},${FEET.y + 1},${FEET.z - 1}`;
const ROOF = `${FEET.x},${FEET.y + 2},${FEET.z}`;

/** A world from a list of blocks (anything not listed is air), stone under y 0. */
function world(blocks: Record<string, string>): CellLookup {
  return (x, y, z) => {
    if (Math.abs(x) > 20 || Math.abs(z) > 20 || y < -5 || y > 20) return null;
    const name = blocks[`${x},${y},${z}`] ?? (y < 0 ? "stone" : "air");
    return { name, boundingBox: name === "air" || name === "water" || name === "short_grass" ? "empty" : "block" };
  };
}
const fill = (b: Record<string, string>, lo: [number, number, number], hi: [number, number, number], name: string): void => {
  for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) b[`${x},${y},${z}`] = name;
};
/** The 8 wall cells round (0, 0, 0) as stone. */
const walled = (b: Record<string, string>): Record<string, string> => {
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const dy of [0, 1]) b[`${dx},${dy},${dz}`] = "stone";
  return b;
};

test("z12h-s8's pit: the line's walls need the one block north at the head and then call it closed; the cell over the head stays a window to the east, south and north", () => {
  const before = planWalls(pit({ [RUN_BLOCK]: "air" }), FEET, [], replaceable);
  assert.equal(before.toFill, 1);
  assert.equal(before.canClose, true);
  assert.equal(before.why, "north 1 to place");
  const after = planWalls(pit(), FEET, [], replaceable);
  assert.equal(after.why, "walled in already", "the run's walls: all 8 cells closed");
  const roof = roofOf(pit(), FEET, [], replaceable);
  assert.ok(roof, "the window over the head");
  assert.deepEqual({ x: roof.x, y: roof.y, z: roof.z, state: roof.state }, { x: FEET.x, y: FEET.y + 2, z: FEET.z, state: "fill" });
  assert.deepEqual(roof.open, ["east", "south", "north"]);
  // With the run's block out the window is the same (the roof is the cell over the head, the walls' block one under it).
  assert.deepEqual(roofOf(pit({ [RUN_BLOCK]: "air" }), FEET, [], replaceable)?.open, ["east", "south", "north"]);
  // The roof in: no window left.
  assert.equal(roofOf(pit({ [ROOF]: "cobblestone" }), FEET, [], replaceable), null);
});

/** Whether the segment from `a` to `b` passes through no full block (sampled every 0.02). */
function clear(lookup: CellLookup, a: [number, number, number], b: [number, number, number]): boolean {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.02);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const cell = lookup(Math.floor(a[0] + (b[0] - a[0]) * t), Math.floor(a[1] + (b[1] - a[1]) * t), Math.floor(a[2] + (b[2] - a[2]) * t));
    if (cell?.boundingBox === "block") return false;
  }
  return true;
}

test("the arrow's way: from the cave floor east of the roof's cell (a skeleton's eyes 1.74 up) over the east head wall to the walled-in bot's head and body; none with the roof in", () => {
  const eyes: [number, number, number] = [-8820.5, 11 + 1.74, -4225.5];
  // The bot in the middle of its cell: its eyes (1.62), its head's top (1.8), its middle (0.9).
  const head: [number, number, number] = [-8821.5, 9 + 1.62, -4225.5];
  const top: [number, number, number] = [-8821.5, 9 + 1.75, -4225.5];
  const middle: [number, number, number] = [-8821.5, 9 + 0.9, -4225.6];
  assert.ok(clear(pit(), eyes, head), "the eyes through the window");
  assert.ok(clear(pit(), eyes, top), "the head's top through the window");
  const roofed = pit({ [ROOF]: "cobblestone" });
  assert.ok(!clear(roofed, eyes, head) && !clear(roofed, eyes, top) && !clear(roofed, eyes, middle), "the roof in: no line");
});

test("a skeleton at the pit's window (the cave floor east of the roof's cell, a block over the head wall) does not stand in the roof's cell; one in it is a mob to hit out first", () => {
  // The perch the run's skeleton was struck at from inside the walls: feet at (-8821, 11, -4226).
  const perch = { name: "skeleton", box: boxOf({ x: -8820.5, y: 11, z: -4225.5 }, 0.6, 1.99) };
  assert.equal(roofOf(pit(), FEET, [perch], replaceable)?.state, "fill");
  const inIt = { name: "spider", box: boxOf({ x: -8821.5, y: 11, z: -4225.5 }, 1.4, 0.9) };
  const roof = roofOf(pit(), FEET, [inIt], replaceable);
  assert.equal(roof?.state, "mob");
  assert.equal(roof?.mob, "spider");
});

test("as the line: flat open ground (nothing to place the roof against), a tunnel two high (the rock is the roof), a shaft (open only upward), water over the head", () => {
  // Walls on flat ground under the open sky.
  assert.equal(roofOf(world(walled({})), { x: 0, y: 0, z: 0 }, [], replaceable), null, "nothing to place against");
  // A tunnel two high: the cell over the head is the rock.
  assert.equal(roofOf(world(walled({ "0,2,0": "stone" })), { x: 0, y: 0, z: 0 }, [], replaceable), null, "a tunnel");
  // A shaft: rock all round at the roof's height, the sky over it.
  const shaft = walled({});
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) shaft[`${dx},2,${dz}`] = "stone";
  assert.equal(roofOf(world(shaft), { x: 0, y: 0, z: 0 }, [], replaceable), null, "a shaft open only upward");
  // Under a ceiling three high with water in the head's cell or in the roof's: the way up to air (placeRefusal).
  const wet = walled({ "0,3,0": "stone", "0,2,0": "water" });
  assert.equal(roofOf(world(wet), { x: 0, y: 0, z: 0 }, [], replaceable), null, "water in the roof's cell");
  const wetHead = walled({ "0,3,0": "stone", "0,1,0": "water" });
  assert.equal(roofOf(world(wetHead), { x: 0, y: 0, z: 0 }, [], replaceable), null, "water at the head");
});

test("under a ceiling three high, and beside a block at its height under the open sky: the roof's cell is a window that a block closes", () => {
  const ceiling = walled({});
  fill(ceiling, [-5, 3, -5], [5, 3, 5], "stone");
  const under = roofOf(world(ceiling), { x: 0, y: 0, z: 0 }, [], replaceable);
  assert.equal(under?.state, "fill");
  assert.deepEqual(under?.open, ["east", "west", "south", "north"]);
  const beside = walled({ "-1,2,0": "stone" });
  assert.deepEqual(roofOf(world(beside), { x: 0, y: 0, z: 0 }, [], replaceable)?.open, ["east", "south", "north"]);
});
