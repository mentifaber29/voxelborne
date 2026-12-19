// Round 16d (docs/phases/16d.md): 11d's stand for a fight with the shield up (fightEdge.ts pushClearStand `blocked`) clear of the
// open push too where it can be (the owner, 2026-12-01: "Yes, the open push too"): pushClearStandRead, on the real places (z10s-s5's
// ledge, the fixture 11d-z10s-ledge; z14g-s1's fortress rail, 14q-z14g-s1-rail) and on a built one for the ravager.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { Vec3 } from "vec3";
import { blowCarriesOver, pushClearStand, pushClearStandRead, pushStandKnobs } from "./fightEdge";
import { readSite, siteLookup } from "./testing/siteFixture";

type Info = { name: string; boundingBox: string };
type Lookup = (p: Vec3) => Info | null;
const ledge = siteLookup(readSite("11d-z10s-ledge")) as unknown as Lookup;
const rail = siteLookup(readSite("14q-z14g-s1-rail")) as unknown as Lookup;
const cell = (r: { cell: Vec3 } | null): string => (r ? `(${r.cell.x},${r.cell.y},${r.cell.z})` : "none");
const middle = (c: Vec3): { x: number; y: number; z: number } => ({ x: c.x + 0.5, y: c.y, z: c.z + 0.5 });

afterEach(() => {
  pushStandKnobs.open = true;
});

test("16d: z10s-s5's ledge, the drill's walk: from the slope's top 11d's stand on the plateau's edge is clear of the hoglin's blocked blow only; the stand clear of its open blow too is behind the plateau's step, which the step by the keys does not climb: 11d's kept", () => {
  // The drill's off_the_rim at the slope's top, the hoglin coming over the plateau from the west-south-west.
  const feet = { x: -1469.84, y: 54, z: -2257.5 };
  const hoglin = { x: -1475.5, y: 55, z: -2254.5, name: "hoglin" };
  const line = pushClearStandRead(ledge, feet, [hoglin], 20, 3, true, false);
  assert.equal(cell(line), "(-1470,55,-2256)");
  assert.equal(line?.push, "blocked");
  assert.equal(blowCarriesOver(ledge, middle(line!.cell), hoglin, 20, true), false, "11d's: its blocked blow clear");
  assert.equal(blowCarriesOver(ledge, middle(line!.cell), hoglin, 20), true, "its open blow (6 and the throw's ways) over the lake from there");
  // Clear of its open blow (the reading without a shield, 10z's look): two off diagonally, one up, the cell on the way
  // (-1469, 55, -2257) the plateau's own: the step up first, 1.8 from the stand's middle.
  const open = pushClearStandRead(ledge, feet, [hoglin], 20, 3, false);
  assert.equal(cell(open), "(-1468,55,-2256)");
  assert.equal(blowCarriesOver(ledge, middle(open!.cell), hoglin, 20, true), false, "and of its blocked blow");
  assert.equal((ledge(new Vec3(-1469, 54, -2257)) as Info).boundingBox, "block", "the step up on the way");
  const fix = pushClearStandRead(ledge, feet, [hoglin], 20, 3, true, true);
  assert.equal(cell(fix), "(-1470,55,-2256)", "11d's: the step does not climb to the other");
  assert.equal(fix?.push, "blocked");
  assert.equal(cell(pushClearStandRead(ledge, feet, [hoglin], 20, 2, true, true)), "(-1470,55,-2256)", "the defend's reach: the same");
});

test("16d: z10s-s5's ledge, the drill's plateau: a hoglin at hand west of the bot inside the plateau's north rim: 11d's stand two north toward the rim, over which its open blow carries; the round's one south, clear of both", () => {
  const feet = { x: -1473.5, y: 55, z: -2256.5 };
  const hoglin = { x: -1476, y: 55, z: -2256.5, name: "hoglin" };
  assert.equal(blowCarriesOver(ledge, feet, hoglin, 20), true, "its open blow over the rim from where the bot stands: the defend's step");
  const line = pushClearStandRead(ledge, feet, [hoglin], 20, 2, true, false);
  const fix = pushClearStandRead(ledge, feet, [hoglin], 20, 2, true, true);
  assert.equal(cell(line), "(-1474,55,-2258)");
  assert.equal(blowCarriesOver(ledge, middle(line!.cell), hoglin, 20), true);
  assert.equal(blowCarriesOver(ledge, middle(line!.cell), hoglin, 20, true), false);
  assert.equal(cell(fix), "(-1474,55,-2256)");
  assert.equal(fix?.push, "open");
  assert.equal(blowCarriesOver(ledge, middle(fix!.cell), hoglin, 20), false);
  assert.equal(blowCarriesOver(ledge, middle(fix!.cell), hoglin, 20, true), false);
});

test("16d: z10s-s5's ledge, the drill's stand: no stand within 3 clear of the hoglin's open blow: 11d's on the plateau, read 'blocked' (the fall-back)", () => {
  const stood = { x: -1472.3, y: 54, z: -2258.5 };
  for (const hoglin of [{ x: -1477.5, y: 55, z: -2254.5, name: "hoglin" }, { x: -1476.82, y: 55, z: -2254.66, name: "hoglin" }]) {
    assert.equal(pushClearStandRead(ledge, stood, [hoglin], 20, 3, false), null, "none clear of its open blow");
    const fix = pushClearStandRead(ledge, stood, [hoglin], 20, 3, true, true);
    const line = pushClearStandRead(ledge, stood, [hoglin], 20, 3, true, false);
    assert.equal(cell(fix), cell(line), "the same stand in both arms");
    assert.equal(fix?.push, "blocked");
    assert.equal(pushClearStandRead(ledge, stood, [hoglin], 20, 2, true, true), null, "within two none in either");
  }
  assert.equal(cell(pushClearStandRead(ledge, stood, [{ x: -1477.5, y: 55, z: -2254.5, name: "hoglin" }], 20, 3, true, true)), "(-1472,55,-2256)", "11d's test's stand");
});

test("16d: z10s-s5's ledge, a hoglin coming from the west: 11d's stand is a step, the nearest clear of its open blow too a walk 3 off: the step is kept (no walk where 11d's is a step)", () => {
  const feet = { x: -1473.5, y: 54, z: -2259.5 };
  const hoglin = { x: -1478.5, y: 55, z: -2259.5, name: "hoglin" };
  assert.equal(cell(pushClearStandRead(ledge, feet, [hoglin], 20, 3, false)), "(-1474,55,-2257)", "the nearest clear of its open blow: three north, a walk");
  const line = pushClearStandRead(ledge, feet, [hoglin], 20, 3, true, false);
  const fix = pushClearStandRead(ledge, feet, [hoglin], 20, 3, true, true);
  assert.equal(cell(line), "(-1474,55,-2259)", "11d's: one north, a step");
  assert.equal(cell(fix), cell(line));
  assert.equal(fix?.push, "blocked", "the fall-back");
});

test("16d: z11a-s7's rim (11p's place), a hoglin coming from the west: 11d's stand a walk 3 off, the round's a walk to one clear of its open blow too", () => {
  const site = siteLookup(readSite("11p-z11a-rim")) as unknown as Lookup;
  const feet = { x: 2055.5, y: 97, z: 96.5 };
  const hoglin = { x: 2050.5, y: 97, z: 96.5, name: "hoglin" };
  const line = pushClearStandRead(site, feet, [hoglin], 20, 3, true, false);
  const fix = pushClearStandRead(site, feet, [hoglin], 20, 3, true, true);
  assert.equal(cell(line), "(2055,97,99)");
  assert.equal(blowCarriesOver(site, middle(line!.cell), hoglin, 20), true, "11d's: its open blow over the rim");
  assert.equal(cell(fix), "(2054,97,99)");
  assert.equal(fix?.push, "open");
  assert.equal(blowCarriesOver(site, middle(fix!.cell), hoglin, 20), false);
  assert.equal(blowCarriesOver(site, middle(fix!.cell), hoglin, 20, true), false);
  assert.equal(pushClearStandRead(site, feet, [hoglin], 20, 2, true, true), null, "none within the step's reach");
});

test("16d: z14g-s1's rail: a wither skeleton's open and blocked push read alike (10z's PUSH_KEEP along its way): one stand in both arms, read 'open'", () => {
  // Where 15l's drill had the skeleton strike from (its rail and deck places) and where the bot stood (the outer edge, the
  // stand's middle, pushed off it).
  const skeletons = [
    { x: 1464.3, y: 71, z: 1367.9 },
    { x: 1463.2, y: 71, z: 1367.5 },
    { x: 1462.4, y: 71, z: 1367.5 },
    { x: 1461.9, y: 72, z: 1366.6 },
    { x: 1462.2, y: 72, z: 1366.5 }
  ];
  const stands = [{ x: 1462.1, y: 72, z: 1365.9 }, { x: 1461.5, y: 72, z: 1366.5 }, { x: 1461.2, y: 72, z: 1366.2 }];
  for (const s of skeletons) {
    const mob = { ...s, name: "wither_skeleton" };
    for (const feet of stands) {
      const fix = pushClearStandRead(rail, feet, [mob], 20, 2, true, true);
      const line = pushClearStandRead(rail, feet, [mob], 20, 2, true, false);
      assert.ok(fix, `a stand from ${JSON.stringify(feet)}`);
      assert.equal(cell(fix), cell(line), `the same stand from ${JSON.stringify(feet)} against ${JSON.stringify(s)}`);
      assert.equal(fix.push, "open");
      assert.equal(blowCarriesOver(rail, middle(fix.cell), mob, 20), blowCarriesOver(rail, middle(fix.cell), mob, 20, true));
    }
  }
  // The edge case's start: 11d's stand one west on the rail, as 15l's drill took.
  assert.equal(cell(pushClearStandRead(rail, stands[0], [{ ...skeletons[0], name: "wither_skeleton" }], 20, 2, true)), "(1461,72,1366)");
});

/** A built place: a floor of stone at y 63 (feet 64) where `floor(x, z)`, open down to lava at 40 elsewhere (11d's). */
function built(floor: (x: number, z: number) => boolean): Lookup {
  return (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    if (y <= 40) return { name: "lava", boundingBox: "empty" };
    if (y === 63 && floor(x, z)) return { name: "stone", boundingBox: "block" };
    return { name: "air", boundingBox: "empty" };
  };
}

test("16d: a ravager (its blocked blow 4 along its way, its open one 3): a stand clear of both is one clear of its blocked blow, the line's; never one clear of its open blow alone", () => {
  // The floor x 0..9, z 0..9; the bot 3.5 from its east rim, the ravager 2 west.
  const field = built((x, z) => x >= 0 && x <= 9 && z >= 0 && z <= 9);
  const feet = { x: 6.5, y: 64, z: 4.5 };
  const ravager = { x: 4.5, y: 64, z: 4.5, name: "ravager" };
  assert.equal(cell(pushClearStandRead(field, feet, [ravager], 20, 2, false)), "(6,64,3)", "without a shield its open push's stand");
  assert.equal(blowCarriesOver(field, middle(new Vec3(6, 64, 3)), ravager, 20, true), true, "over the rim by its blocked blow");
  const fix = pushClearStandRead(field, feet, [ravager], 20, 2, true, true);
  assert.equal(cell(fix), "(6,64,6)");
  assert.equal(cell(fix), cell(pushClearStandRead(field, feet, [ravager], 20, 2, true, false)), "the line's");
  // Nearer the rim none clear of its blocked blow: none in either arm (not the open push's (7,64,2)).
  const rim = { x: 7.5, y: 64, z: 4.5 };
  const at = { x: 5.5, y: 64, z: 4.5, name: "ravager" };
  assert.equal(cell(pushClearStandRead(field, rim, [at], 20, 2, false)), "(7,64,2)");
  assert.equal(pushClearStandRead(field, rim, [at], 20, 2, true, true), null);
  assert.equal(pushClearStandRead(field, rim, [at], 20, 2, true, false), null);
});

test("16d: without a shield both arms read the open push (10z's, 11d's), and a zombie's stand is one in both arms", () => {
  const field = built((x, z) => x >= 0 && x <= 9 && z >= 0 && z <= 9);
  const feet = { x: 7.5, y: 64, z: 4.5 };
  const zombie = { x: 5.5, y: 64, z: 4.5, name: "zombie" };
  for (const open of [true, false]) {
    pushStandKnobs.open = open;
    assert.equal(cell(pushClearStandRead(field, feet, [zombie], 20, 2, false)), "(7,64,2)");
    assert.equal(pushClearStandRead(field, feet, [zombie], 20, 2, false)?.push, "open");
    assert.equal(cell(pushClearStandRead(field, feet, [zombie], 20, 2, true)), "(7,64,2)");
    assert.equal(cell(pushClearStandRead(ledge, { x: -1472.3, y: 54, z: -2258.5 }, [{ x: -1475.5, y: 55, z: -2256.5, name: "zombie" }], 20)), "(-1471,55,-2257)", "10z's zombie stand on the ledge");
  }
});
