// Round 11d (docs/phases/11d.md): a blow's push by the mob's kind (fightEdge.ts blowCarriesOver: a hoglin's open blow 6 across
// and its throw's ways, its blocked blow PUSH_KEEP; a ravager's blocked blow 4), and a mob that strikes coming at the bot at a
// rim before its first blow (rimCharge.ts), on z10s-s5's own ledge (the fixture 11d-z10s-ledge) and on built places.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { KIND_BLOCKED_KEEP, KIND_PUSH_KEEP, PUSH_KEEP, blowCarriesOver, blowsCarryOver, pushClearPointBack, pushClearStand, pushKeepOf } from "./fightEdge";
import { ClosingWatch, RIM_COMING_MS, rimChargeOf, standingFeet } from "./rimCharge";
import { readSite, siteLookup } from "./testing/siteFixture";

type Info = { name: string; boundingBox: string };
const AIR: Info = { name: "air", boundingBox: "empty" };
const STONE: Info = { name: "stone", boundingBox: "block" };
const ledge = siteLookup(readSite("11d-z10s-ledge"));

/** A built place: a floor of stone at y 63 (feet 64) where `floor(x, z)`, open down to lava at 40 elsewhere. */
function built(floor: (x: number, z: number) => boolean): (p: Vec3) => Info | null {
  return (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    if (y <= 40) return { name: "lava", boundingBox: "empty" };
    if (y === 63 && floor(x, z)) return STONE;
    return AIR;
  };
}

test("11d: the push's keep by kind: a hoglin's and a zoglin's open blow 6, a ravager's blocked blow 4, the rest PUSH_KEEP", () => {
  assert.equal(PUSH_KEEP, 3);
  assert.equal(pushKeepOf("hoglin"), 6);
  assert.equal(pushKeepOf("zoglin"), 6);
  assert.equal(pushKeepOf("hoglin", true), 3);
  assert.equal(pushKeepOf("ravager"), 3);
  assert.equal(pushKeepOf("ravager", true), 4);
  assert.equal(pushKeepOf("zombie"), 3);
  assert.equal(pushKeepOf("zombie", true), 3);
  assert.equal(pushKeepOf(undefined), 3);
  assert.deepEqual(Object.keys(KIND_PUSH_KEEP).sort(), ["hoglin", "zoglin"]);
  assert.deepEqual(Object.keys(KIND_BLOCKED_KEEP), ["ravager"]);
});

test("11d: a rim 3.5 along the push: a zombie's (and an unnamed mob's, 10z's) clear, a hoglin's open blow and a ravager's blocked one over it", () => {
  // The floor x 0..9, z 0..9; the bot 3.5 from its east rim, the mob west of it.
  const field = built((x, z) => x >= 0 && x <= 9 && z >= 0 && z <= 9);
  const feet = { x: 6.5, y: 64, z: 4.5 };
  const at = { x: 4.5, y: 64, z: 4.5 };
  assert.equal(blowCarriesOver(field, feet, { ...at, name: "zombie" }, 20), false);
  assert.equal(blowCarriesOver(field, feet, { ...at, name: "zombie" }, 20, true), false);
  assert.equal(blowCarriesOver(field, feet, at, 20), false);
  assert.equal(blowCarriesOver(field, feet, { ...at, name: "ravager" }, 20), false);
  assert.equal(blowCarriesOver(field, feet, { ...at, name: "ravager" }, 20, true), true);
  assert.equal(blowCarriesOver(field, feet, { ...at, name: "hoglin" }, 20), true);
  // The hoglin's blocked blow (at most 2.2 measured): PUSH_KEEP, clear here.
  assert.equal(blowCarriesOver(field, feet, { ...at, name: "hoglin" }, 20, true), false);
  // 7.5 from the rim: the hoglin's clear too.
  assert.equal(blowCarriesOver(field, { x: 2.5, y: 64, z: 4.5 }, { x: 0.5, y: 64, z: 4.5, name: "hoglin" }, 20), false);
  // blowsCarryOver by the names it is given.
  const both = [{ ...at, name: "zombie", id: 1 }, { ...at, name: "hoglin", id: 2 }];
  assert.deepEqual(blowsCarryOver(field, feet, both, 20).map((m) => m.id), [2]);
});

test("11d: a hoglin's throw off its way: a rim 40 degrees off within 6 is over its open blow; a ravager's push only along its way", () => {
  // A strip 6 wide (z 2..7) and long (x 0..30): straight east the floor holds for the whole keep; 40 degrees off it the strip's
  // side is 3.9 along (2.5 across), 20 degrees off 7.3 (beyond 6).
  const strip = built((x, z) => x >= 0 && x <= 30 && z >= 2 && z <= 7);
  const feet = { x: 5.5, y: 64, z: 4.5 };
  const west = { x: 3.5, y: 64, z: 4.5 };
  assert.equal(blowCarriesOver(strip, feet, { ...west, name: "hoglin" }, 20), true);
  assert.equal(blowCarriesOver(strip, feet, { ...west, name: "zoglin" }, 20), true);
  assert.equal(blowCarriesOver(strip, feet, { ...west, name: "ravager" }, 20), false);
  assert.equal(blowCarriesOver(strip, feet, { ...west, name: "zombie" }, 20), false);
  // A strip 10 wide: 40 degrees off reaches its side 7.0 along: clear for the hoglin.
  const wide = built((x, z) => x >= 0 && x <= 30 && z >= 0 && z <= 9);
  assert.equal(blowCarriesOver(wide, feet, { ...west, name: "hoglin" }, 20), false);
  // Its blocked blow: 20 degrees off, within 3. A strip 3 wide (z 3..5): the side 1.5 across, 20 off reaches it 4.4 along.
  assert.equal(blowCarriesOver(strip, feet, { ...west, name: "hoglin" }, 20, true), false);
  const narrow = built((x, z) => x >= 0 && x <= 30 && z >= 4 && z <= 5);
  // 0.5 across to the side at z 4 going north: 20 off reaches it 1.5 along.
  assert.equal(blowCarriesOver(narrow, feet, { ...west, name: "hoglin" }, 20, true), true);
  assert.equal(blowCarriesOver(narrow, feet, { ...west, name: "zombie" }, 20, true), false);
});

test("11d: z10s-s5's ledge: the run's blow carries the bot over the rim; a stand clear of a zombie's push is no stand from a hoglin's", () => {
  // The run: the bot where the blow came (mid-jump at the ledge, y 54.8: its feet's floor at 54), the hoglin on the plateau.
  const blowAt = { x: -1472.7, y: 54.8, z: -2258.5 };
  const feet = standingFeet(ledge, blowAt, false);
  assert.deepEqual(feet, { x: -1472.7, y: 54, z: -2258.5 });
  const hoglin = { x: -1473.9, y: 55, z: -2256.9, name: "hoglin" };
  assert.equal(blowCarriesOver(ledge, feet!, hoglin, 20), true);
  // The ledge where the bot stood before its jump: 10z's stand for a zombie there (up on the plateau, east), none for the
  // hoglin's open blow within 2 (its push 6 north-east over the slope into the lake from all of them); for its blocked blow
  // (the shield up) the plateau's corner beside it.
  const stood = { x: -1472.3, y: 54, z: -2258.5 };
  assert.deepEqual(pushClearStand(ledge, stood, [{ ...hoglin, name: "zombie" }], 20), new Vec3(-1471, 55, -2257));
  assert.equal(pushClearStand(ledge, stood, [hoglin], 20), null);
  assert.equal(blowCarriesOver(ledge, stood, hoglin, 20, true), true, "its blocked blow too where it stood");
});

test("11d: a hoglin coming at the bot on z10s-s5's ledge: the charge from beyond 3.5, the way back to the slope's foot", () => {
  const stood = { x: -1472.3, y: 54, z: -2258.5 };
  // The drill's "stand": a hoglin 6.6 off to the south-west on the plateau.
  const coming = { x: -1477.5, y: 55, z: -2254.5 };
  const charge = rimChargeOf(ledge, stood, [{ id: 7, name: "hoglin", position: coming, distance: 6.6 }], 20);
  assert.ok(charge);
  assert.equal(charge.id, 7);
  assert.match(charge.why, /^hoglin 6\.6 blocks away coming at the bot, its blow's push \(6 across\) over a deadly edge/);
  // Within the defend reflex's 3.5 (its own step first), or beyond 8: none.
  assert.equal(rimChargeOf(ledge, stood, [{ id: 7, name: "hoglin", position: { x: -1473.9, y: 55, z: -2256.9 }, distance: 2.6 }], 20), null);
  assert.equal(rimChargeOf(ledge, stood, [{ id: 7, name: "hoglin", position: { x: -1480.5, y: 55, z: -2252.5 }, distance: 9.9 }], 20), null);
  // A zombie there: its push (PUSH_KEEP along its way) over the slope too; a magma cube or a silverfish: their own fights.
  assert.ok(rimChargeOf(ledge, stood, [{ id: 8, name: "zombie", position: { x: -1475.5, y: 55, z: -2256.5 }, distance: 4.5 }], 20));
  assert.equal(rimChargeOf(ledge, stood, [{ id: 9, name: "magma_cube", position: { x: -1475.5, y: 55, z: -2256.5 }, distance: 4.5 }], 20), null);
  assert.equal(rimChargeOf(ledge, stood, [{ id: 9, name: "silverfish", position: { x: -1475.5, y: 55, z: -2256.5 }, distance: 4.5 }], 20), null);
  // From the plateau's south (the push north-east over the plateau): none.
  const plateau = { x: -1476.5, y: 55, z: -2253.5 };
  assert.equal(rimChargeOf(ledge, plateau, [{ id: 7, name: "hoglin", position: { x: -1476.5, y: 55, z: -2259.5 }, distance: 6 }], 20), null);
  // No stand within 3 clear of its open blow at the ledge; of its blocked blow (the shield up) one on the plateau, a short walk.
  assert.equal(pushClearStand(ledge, stood, [{ ...coming, name: "hoglin" }], 20, 3), null);
  assert.equal(pushClearStand(ledge, stood, [{ ...coming, name: "hoglin" }], 20, 2, true), null);
  assert.deepEqual(pushClearStand(ledge, stood, [{ ...coming, name: "hoglin" }], 20, 3, true), new Vec3(-1472, 55, -2256));
  // Back along the slope it came up: its foot, where the push runs east into the wall.
  const slope = [
    { x: -1466.5, y: 50, z: -2257.5 },
    { x: -1467.5, y: 51, z: -2257.5 },
    { x: -1468.5, y: 52, z: -2257.5 },
    { x: -1469.5, y: 53, z: -2257.5 },
    { x: -1470.5, y: 54, z: -2257.5 },
    { x: -1471.5, y: 54, z: -2257.5 }
  ];
  assert.deepEqual(pushClearPointBack(ledge, slope, stood, coming, 20, () => false, { kind: "hoglin", notToward: coming }), { x: -1466.5, y: 50, z: -2257.5 });
  // 10v's push (PUSH_KEEP along the way only) takes a point higher up the slope.
  const plain = pushClearPointBack(ledge, slope, stood, coming, 20, () => false);
  assert.ok(plain && plain.x < -1467, JSON.stringify(plain));
  // Not toward the mob: with it east of the bot the slope's points are all nearer to it.
  assert.equal(pushClearPointBack(ledge, slope, stood, { x: -1465.5, y: 50, z: -2257.5 }, 20, () => false, { kind: "hoglin", notToward: { x: -1465.5, y: 50, z: -2257.5 } }), null);
});

test("11d: a mob coming at the bot: half a block nearer within 1.2 s; one standing or going away is not", () => {
  const watch = new ClosingWatch();
  const t0 = 1_000_000;
  watch.note([{ id: 1, distance: 7 }, { id: 2, distance: 7 }, { id: 3, distance: 5 }], t0);
  watch.note([{ id: 1, distance: 6.8 }, { id: 2, distance: 7 }, { id: 3, distance: 5.4 }], t0 + 250);
  watch.note([{ id: 1, distance: 6.4 }, { id: 2, distance: 6.9 }, { id: 3, distance: 5.8 }], t0 + 500);
  assert.equal(watch.coming(1, t0 + 500), true);
  assert.equal(watch.coming(2, t0 + 500), false);
  assert.equal(watch.coming(3, t0 + 500), false);
  // One look is no way to tell.
  assert.equal(watch.coming(4, t0 + 500), false);
  // The look of 7 is older than RIM_COMING_MS later on: 6.8 to 6.4 is not enough.
  assert.equal(watch.coming(1, t0 + RIM_COMING_MS + 1), false);
  // A mob not among the next look is forgotten.
  watch.note([{ id: 2, distance: 6.9 }], t0 + 750);
  assert.equal(watch.coming(1, t0 + 750), false);
});

test("11d: the feet's level under a jump: the floor it jumped from; none in a fall", () => {
  const field = built((x, z) => x >= 0 && x <= 9 && z >= 0 && z <= 9);
  assert.deepEqual(standingFeet(field, { x: 4.5, y: 64, z: 4.5 }, true), { x: 4.5, y: 64, z: 4.5 });
  assert.deepEqual(standingFeet(field, { x: 4.5, y: 65.2, z: 4.5 }, false), { x: 4.5, y: 64, z: 4.5 });
  assert.equal(standingFeet(field, { x: 4.5, y: 67, z: 4.5 }, false), null);
  assert.equal(standingFeet(field, { x: 12.5, y: 64.3, z: 4.5 }, false), null);
});
