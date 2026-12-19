// Round 19d2 (docs/phases/19d2.md): 10z's step out of the push (edge.ts stepOutOfThePush) at the full pace with the shield down
// where even a hoglin's blocked blow carries the bot over (fightEdge.ts rimStepFast), on z19e-s6's rim (fixtures/sites/19d-z19e-s6-rim,
// read offline from the death world) and on a built rim.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { Vec3 } from "vec3";
import { blowCarriesOver, pushClearStandRead, rimStepFast, rimStepKnobs } from "./fightEdge";
import { readSite, siteLookup } from "./testing/siteFixture";

type Cell = { name: string; boundingBox: string };
const shelf = siteLookup(readSite("19d-z19e-s6-rim")) as unknown as (p: Vec3) => Cell | null;
/** The ledge's rim the run's blow threw the bot onto (its box 0.2 over the floor), and the hoglin where the drill's defend began. */
const RIM = { x: 1027.9, y: 57, z: 2118.1 };
const HOGLIN = { x: 1028.7, y: 58, z: 2115.6, name: "hoglin" };

afterEach(() => {
  rimStepKnobs.fast = true;
});

test("19d2: on z19e-s6's rim the hoglin's blocked blow carries the bot over: the step at the full pace; at its stand not", () => {
  assert.ok(blowCarriesOver(shelf, RIM, HOGLIN, 20, true), "11d's reading of its blocked blow at the rim");
  assert.ok(rimStepFast(shelf, RIM, [HOGLIN], 20));
  // The stand the defend's step chooses there (16d's fall-back: clear of the blocked push only, a step up two west).
  const stand = pushClearStandRead(shelf, RIM, [HOGLIN], 20, 2, true);
  assert.equal(stand ? `(${stand.cell.x},${stand.cell.y},${stand.cell.z}) ${stand.push}` : "none", "(1025,58,2116) blocked");
  const middle = { x: stand!.cell.x + 0.5, y: stand!.cell.y, z: stand!.cell.z + 0.5 };
  assert.equal(rimStepFast(shelf, middle, [HOGLIN], 20), false, "at the stand: the shield up");
  // Along the way the step takes (the drill's line ticks, then the step up): fast until the stand.
  for (const p of [{ x: 1026.9, y: 57, z: 2117.6 }, { x: 1026.2, y: 57, z: 2117.4 }, { x: 1025.9, y: 58, z: 2116.8 }]) assert.ok(rimStepFast(shelf, p, [HOGLIN], 20), JSON.stringify(p));
});

test("19d2: only a kind whose blocked blow pushes (a hoglin, a zoglin); not a zombie's (it pushes nothing), not with the knob off", () => {
  assert.ok(rimStepFast(shelf, RIM, [{ ...HOGLIN, name: "zoglin" }], 20));
  for (const name of ["zombie", "wither_skeleton", "piglin", "enderman", "ravager", undefined]) assert.equal(rimStepFast(shelf, RIM, [{ ...HOGLIN, name }], 20), false, String(name));
  assert.equal(rimStepFast(shelf, RIM, [HOGLIN], 20, false), false, "the line");
  rimStepKnobs.fast = false;
  assert.equal(rimStepFast(shelf, RIM, [HOGLIN], 20), false, "the knob off");
  assert.equal(rimStepFast(shelf, RIM, [], 20), false, "no mob");
});

test("19d2: a hoglin out of a strike's height (more than PUSH_MOBS_DY + 1 above or below) is not read", () => {
  assert.equal(rimStepFast(shelf, RIM, [{ ...HOGLIN, y: RIM.y + 3 }], 20), false);
  assert.ok(rimStepFast(shelf, RIM, [{ ...HOGLIN, y: RIM.y + 2.5 }], 20));
});

test("19d2: on a built rim: the drop within the blocked blow's keep (3) along its way is fast, further not", () => {
  // Stone floor at y 0 for x < 10, a lava-deep hole beyond; the hoglin west of the bot pushes it east.
  const world = (p: Vec3): Cell | null => (p.y === 0 && p.x < 10 ? { name: "stone", boundingBox: "block" } : p.y < 0 ? { name: p.y === -30 ? "lava" : "air", boundingBox: "empty" } : { name: "air", boundingBox: "empty" });
  const hoglin = { x: 5.5, y: 1, z: 0.5, name: "hoglin" };
  assert.ok(rimStepFast(world, { x: 8.0, y: 1, z: 0.5 }, [hoglin], 20), "2 from the drop");
  assert.ok(rimStepFast(world, { x: 9.7, y: 1, z: 0.5 }, [hoglin], 20), "at the rim");
  assert.equal(rimStepFast(world, { x: 6.4, y: 1, z: 0.5 }, [{ ...hoglin, x: 4.5 }], 20), false, "3.6 from the drop");
});
