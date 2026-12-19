// Round 10d: the stair's step refused at an open cave out of full gear (z10b-s2, the line ec38750, 12.5 min). At y 18
// mc.stripMine's stair dug the step's three cells at (-563, 17..19, -12806), its walk refused by 9d's cave guard ("its way
// goes into an open cave at (-563, 16, -12806)"); the cells stayed open over the cave, the model's own digDown went down
// through them into it, and three zombies came out of it one after another. Here, on the place as the seed makes it (the
// fixture 10d-z10b-stair, the run's stairs dug in memory): which of a refused step's cells are filled again
// (descend.ts stepCellsToShut, pure), and the guard's refusal read back (caveRefusedAt).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { caveCellTest } from "./bareCave";
import { caveRefusedAt, stepCellsToShut } from "./descend";
import { ActionError } from "./errors";
import { readSite, siteLookup } from "./testing/siteFixture";

const fixture = readSite("10d-z10b-stair");
const look = siteLookup(fixture);
const X = -563;
/** The run's second stair (feet y 21 at z -12802 to feet y 18 at z -12805, three cells each), as the run dug it. */
const STAIR_FEET: Array<[number, number]> = [[22, -12801], [21, -12802], [20, -12803], [19, -12804], [18, -12805]];
const dug = new Set<string>();
for (const [y, z] of STAIR_FEET) for (let dy = 0; dy <= 2; dy++) dug.add(`${X},${y + dy},${z}`);
const key = (p: Vec3): string => `${p.x},${p.y},${p.z}`;
/** The place's blocks with the run's stair and `extra` cells dug and `filled` cells stone. */
function nameAt(extra: readonly Vec3[] = [], filled: readonly Vec3[] = []): (p: Vec3) => string | undefined {
  const open = new Set([...dug, ...extra.map(key)]);
  const shut = new Set(filled.map(key));
  return (p) => (shut.has(key(p)) ? "cobblestone" : open.has(key(p)) ? "air" : look(p)?.name);
}
const own = (c: Vec3): boolean => STAIR_FEET.some(([y, z]) => c.x === X && c.z === z && c.y >= y && c.y <= y + 2);
/** The refused step north of the stair's foot: its three cells, lowest first. */
const STEP = [new Vec3(X, 17, -12806), new Vec3(X, 18, -12806), new Vec3(X, 19, -12806)];

test("the place: the cell under the refused step is an open cave's, the step's own cells are not", () => {
  const isCave = caveCellTest((x, y, z) => look(new Vec3(x, y, z)));
  assert.equal(isCave(X, 16, -12806), true, "the run's 'open cave at (-563, 16, -12806)'");
  assert.equal(look(new Vec3(X, 17, -12806))?.name, "granite", "the step's lowest cell was rock");
  assert.equal(look(new Vec3(X, 17, -12805))?.name, "granite", "rock under the stair's foot");
});

test("z10b-s2's step: only its lowest cell is filled, the one over the cave; the two over it are the call's own dig", () => {
  const fill = stepCellsToShut(nameAt(STEP), STEP, own);
  assert.deepEqual(fill.map(key), [key(STEP[0])]);
  // Filled, nothing of the step opens into the cave any more.
  assert.deepEqual(stepCellsToShut(nameAt(STEP, [STEP[0]]), STEP, own), []);
});

test("a step that opens into open space beside its middle cell too: both filled, the lowest first", () => {
  // A pocket west of the step's middle cell (the feet's height of the stair's foot).
  const pocket = new Vec3(X - 1, 18, -12806);
  const fill = stepCellsToShut(nameAt([...STEP, pocket]), STEP, own);
  assert.deepEqual(fill.map(key), [key(STEP[0]), key(STEP[1])]);
});

test("a step in solid rock (no cave beside it): nothing to fill", () => {
  const south = [new Vec3(X, 21, -12800), new Vec3(X, 22, -12800), new Vec3(X, 23, -12800)];
  const rock = (p: Vec3): string | undefined => (south.some((s) => s.equals(p)) || dug.has(key(p)) ? "air" : "stone");
  assert.deepEqual(stepCellsToShut(rock, south, own), []);
});

test("cells still rock (a step not dug) are never filled", () => {
  assert.deepEqual(stepCellsToShut(nameAt(), STEP, own), []);
});

test("the guard's refusal read back: missing_kit with the cave's cell; any other error none", () => {
  const refusal = new ActionError("missing_kit", "step down to (-563, 17, -12806): refused, its way goes into an open cave at (-563, 16, -12806)", { fullGear: false, gearPoints: 0, noFood: false, cave: { x: -563, y: 16, z: -12806 }, ends: false, make: ["shield"] });
  assert.deepEqual(caveRefusedAt(refusal), { x: -563, y: 16, z: -12806 });
  assert.equal(caveRefusedAt(new ActionError("missing_kit", "not into a cave", { missing: ["full gear"] })), null, "exploreCave's refusal names no cell on a way");
  assert.equal(caveRefusedAt(new ActionError("unreachable", "no path", { cave: { x: 1, y: 2, z: 3 } })), null);
  assert.equal(caveRefusedAt(new Error("x")), null);
});
