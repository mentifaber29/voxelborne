// Round 13n2, the owner's word (2026-11-29: "stop digDown before a cave"): the model's mc.digDown out of full gear stops
// before a step that breaks into an open cave (descend.ts caveAtStep), and what of its stair opens into one is filled
// (stairOpenings). Pure, on z12h-s8's stair foot over the lush cave (the fixture 13n2-z12h-s8-stair: the rock as the seed
// makes it, the cave as the death left it) with the run's stair dug into it step by step, and on small made-up places.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { caveCellTest, openRegion } from "./bareCave";
import { caveAtStep, stairOpenings } from "./descend";
import { readSite, siteLookup } from "./testing/siteFixture";

const WEST = new Vec3(-1, 0, 0);
/** The run's stair west along z -4227: the feet of its steps, (-8815, 30) down to (-8821, 24); its last, (-8822, 23), into the cave. */
const stairFeet = (fromX: number, toX: number): Vec3[] => {
  const out: Vec3[] = [];
  for (let x = fromX; x >= toX; x--) out.push(new Vec3(x, 30 - (-8815 - x), -4227));
  return out;
};

/** The fixture with the stair's cells (feet, head, the cell over) dug, as a lookup for the cave test and as names. */
function place(stair: readonly Vec3[]): { lookup: (x: number, y: number, z: number) => { name: string; boundingBox: string } | null; nameAt: (p: Vec3) => string | undefined } {
  const site = siteLookup(readSite("13n2-z12h-s8-stair"));
  const dug = new Set(stair.flatMap((s) => [0, 1, 2].map((dy) => `${s.x},${s.y + dy},${s.z}`)));
  const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => {
    if (dug.has(`${x},${y},${z}`)) return { name: "air", boundingBox: "empty" };
    const b = site(new Vec3(x, y, z));
    return b ? { name: b.name, boundingBox: b.boundingBox } : null;
  };
  return { lookup, nameAt: (p) => lookup(p.x, p.y, p.z)?.name };
}
const ownOf = (stair: readonly Vec3[]) => (c: Vec3): boolean => stair.some((s) => s.x === c.x && s.z === c.z && c.y >= s.y && c.y <= s.y + 2);

test("z12h-s8's stair: no stop along the cave's wall, the stop before the step whose floor is the cave's top, (-8822, 22, -4227)", () => {
  // Each step from feet (-8815, 30): the stair dug down to its feet, the next step west asked.
  for (let x = -8815; x >= -8821; x--) {
    const stair = stairFeet(-8815, x);
    const { lookup } = place(stair);
    const feet = stair[stair.length - 1];
    const into = caveAtStep(caveCellTest(lookup), feet.plus(WEST), ownOf(stair));
    if (x > -8821) assert.equal(into, null, `the step west from feet (${feet.x}, ${feet.y}): ${into}`);
    else assert.deepEqual(into && { x: into.x, y: into.y, z: into.z }, { x: -8822, y: 22, z: -4227 }, "under the step from the stair's foot (-8821, 24)");
  }
});

test("z12h-s8's stair: stopped at its foot it has no opening into the cave; the line's step dug (the run's) opens into it at the step's feet cell", () => {
  const stair = stairFeet(-8815, -8821);
  const { lookup, nameAt } = place(stair);
  assert.deepEqual(stairOpenings(caveCellTest(lookup), nameAt, stair, ownOf(stair)), [], "the stop came first");
  const line = stairFeet(-8815, -8822);
  const dug = place(line);
  const openings = stairOpenings(caveCellTest(dug.lookup), dug.nameAt, line, ownOf(line)).map((c) => `${c.x},${c.y},${c.z}`);
  assert.ok(openings.includes("-8822,23,-4227"), `the line's step into the cave: ${openings.join(" ")}`);
});

/** A made-up place: rock everywhere, `open` cells air (a room counts as a cave when it is big enough). */
function rock(open: (x: number, y: number, z: number) => boolean) {
  return (x: number, y: number, z: number): { name: string; boundingBox: string } => (open(x, y, z) ? { name: "air", boundingBox: "empty" } : { name: "stone", boundingBox: "block" });
}

test("beside the next step: a cave east of the step's head-room cell stops it; the stair's own cells and a small pocket do not", () => {
  // A cave 7 by 4 by 7 (196 cells) whose west wall is x 2: the step from feet (0, 10, 0) east digs (1, 9..11, 0).
  const cave = (x: number, y: number, z: number): boolean => x >= 2 && x <= 8 && y >= 8 && y <= 11 && z >= -3 && z <= 3;
  const stair = [new Vec3(0, 10, 0)];
  const own = ownOf(stair);
  const lookupCave = rock((x, y, z) => cave(x, y, z) || own(new Vec3(x, y, z)));
  const into = caveAtStep(caveCellTest(lookupCave), new Vec3(1, 10, 0), own);
  assert.ok(into && into.x === 2, `beside: ${into}`);
  // A pocket of 3 by 2 by 3 (18 cells) there instead: no open cave, no stop.
  const pocket = (x: number, y: number, z: number): boolean => x >= 2 && x <= 4 && y >= 9 && y <= 10 && z >= -1 && z <= 1;
  const lookupPocket = rock((x, y, z) => pocket(x, y, z) || own(new Vec3(x, y, z)));
  assert.equal(caveAtStep(caveCellTest(lookupPocket), new Vec3(1, 10, 0), own), null, "a pocket is no cave");
  // The stair's own cells beside the step are never the cave.
  assert.equal(caveAtStep(() => false, new Vec3(1, 10, 0), own), null);
});

test("the space a stair begins in is no cave it breaks into: 7k's room over the corridor (the stair north out of the room stops before the corridor, not under the room)", () => {
  // 7k's and 9d's place in small: a room (x 17..23, y 26..29, z 37..43: 196 cells) and a corridor's north leg (x 8..32, y 18
  // to 21, z 28..32), rock between; the stair north from the room's floor (feet (20, 26, 40)) one down a step.
  const room = (x: number, y: number, z: number): boolean => x >= 17 && x <= 23 && y >= 26 && y <= 29 && z >= 37 && z <= 43;
  const corridor = (x: number, y: number, z: number): boolean => x >= 8 && x <= 32 && y >= 18 && y <= 21 && z >= 28 && z <= 32;
  const NORTH = new Vec3(0, 0, -1);
  const stairTo = (z: number): Vec3[] => {
    const out: Vec3[] = [];
    for (let k = 0; 40 - k >= z; k++) out.push(new Vec3(20, 26 - k, 40 - k));
    return out;
  };
  const lookupOf = (stair: readonly Vec3[]) => {
    const own = ownOf(stair);
    return rock((x, y, z) => room(x, y, z) || corridor(x, y, z) || own(new Vec3(x, y, z)));
  };
  const start = rock((x, y, z) => room(x, y, z) || corridor(x, y, z));
  const home = openRegion(start, { x: 20, y: 26, z: 40 });
  assert.ok(home(20, 28, 38) && !home(20, 19, 30), "the room is the start's space, the corridor is not");
  for (let z = 39; z >= 34; z--) {
    const stair = stairTo(z);
    const isCave = caveCellTest(lookupOf(stair));
    const feet = stair[stair.length - 1];
    const ahead = feet.plus(NORTH);
    const plain = caveAtStep(isCave, ahead, ownOf(stair));
    const away = caveAtStep((x, y, zz) => isCave(x, y, zz) && !home(x, y, zz), ahead, ownOf(stair));
    if (z > 34) assert.equal(away, null, `the step north from feet (20, ${feet.y}, ${feet.z}): ${away}`);
    else assert.ok(away && away.z === 32, `before the corridor from feet (20, ${feet.y}, ${feet.z}): ${away}`);
    // Without the start's space taken out, the room's own cells over the stair's first steps stop it (the server test's first fix).
    if (z === 38) assert.ok(plain && room(plain.x, plain.y, plain.z), `the room over the step: ${plain}`);
  }
});
