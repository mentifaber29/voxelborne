// Round 24a (docs/phases/24a.md), z24f (main 0fa94fb2, 2026-12-08, the first night at the surface, a leather helmet, no shield):
// the pure halves of its two mends of the way below (nightBelow.ts goBelowKnobs.away and handOver) and of the creeper's meeting
// at a pit's bottom (creeper.ts creeperKnobs.pit), on the fixture read from its death world (24a-z24f-shore: the beach of the
// second go_below at 958.7 s and the shaft of the third, dug 3 down at (395, 60..62, 104)).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { inPit } from "./creeper";
import { awayBar } from "./fleeAway";
import { LAND_NEAR, LEAD_NARROW, atHandWords, goBelowKnobs, handsOver, landShaftSpot, landShaftSpotAway, leadAt, sealCells, shaftColumn, shaftGoesOn, shaftSpots } from "./nightBelow";
import { reachableCells } from "./reflexes";
import { readSite, siteLookup } from "./testing/siteFixture";

const SHORE = siteLookup(readSite("24a-z24f-shore"));
const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => SHORE(new Vec3(x, y, z));

// The trace at 958.7 s: the bot, and the known hostiles about it.
const BOT = { x: 424.2, y: 64, z: 83.7 };
const FEET = { x: 424, y: 64, z: 83 };
const ZOMBIE = { name: "zombie", x: 435.7, y: 64, z: 86.6 };
const SKELETON = { name: "skeleton", x: 436.7, y: 64, z: 82.4 };
const CREEPER = { name: "creeper", x: 409.9, y: 63, z: 97.6 };
const MOBS = [ZOMBIE, SKELETON, CREEPER];
const reach = (pass?: (x: number, y: number, z: number) => boolean) => reachableCells(lookup, FEET, 4000, LAND_NEAR, pass ? { dry: true, pass } : { dry: true });
const flat = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x + 0.5 - b.x, a.z + 0.5 - b.z);

test("24a: on z24f's beach no shaft within 2 (sand under it); the line's ground to dig (17b2) is 6 east, toward the zombie and the skeleton", () => {
  assert.deepEqual(shaftSpots(lookup, FEET), []);
  const line = landShaftSpot(lookup, reach());
  assert.deepEqual(line, { x: 430, y: 64, z: 83, steps: 6 });
  // Toward them: nearer to the zombie than the bot is (11.8 to 6.5), and the way's cells barred by the 22e rule.
  assert.ok(flat(line!, ZOMBIE) < Math.hypot(ZOMBIE.x - BOT.x, ZOMBIE.z - BOT.z) - 4);
  assert.equal(awayBar(BOT, MOBS)(line!.x, line!.y, line!.z), true);
});

test("24a (goBelowKnobs.away): the ground walked to is reached by no cell toward them and lies out of every lead: 13 west, the zombie 18 from it", () => {
  const away = landShaftSpotAway(lookup, BOT, MOBS, reach);
  assert.deepEqual(away, { x: 417, y: 64, z: 89, steps: 13 });
  assert.equal(shaftColumn(lookup, away!.x, away!.y, away!.z), true);
  assert.equal(leadAt(away!, MOBS), null);
  assert.ok(flat(away!, ZOMBIE) > 18 && flat(away!, SKELETON) > 20 && flat(away!, CREEPER) > LEAD_NARROW);
  // With the away bar only (no lead), the nearest is 8 from the zombie: it follows the bot down the shaft there.
  const bar = awayBar(BOT, MOBS);
  const barOnly = landShaftSpot(lookup, reach((x, y, z) => !bar(x, y, z)));
  assert.deepEqual(barOnly, { x: 427, y: 64, z: 86, steps: 6 });
  assert.equal(leadAt(barOnly!, MOBS)?.name, "zombie");
  // No mob: 17b2's spot, unchanged.
  assert.deepEqual(landShaftSpotAway(lookup, BOT, [], reach), { x: 430, y: 64, z: 83, steps: 6 });
});

test("24a: leadAt keeps the way below's own leads: a narrow mob within 9, a spider within 6, an unled kind never", () => {
  const cell = { x: 0, y: 64, z: 0 };
  assert.equal(leadAt(cell, [{ name: "zombie", x: 9.4, y: 64, z: 0.5 }])?.name, "zombie");
  assert.equal(leadAt(cell, [{ name: "zombie", x: 9.6, y: 64, z: 0.5 }]), null);
  assert.equal(leadAt(cell, [{ name: "spider", x: 7.5, y: 64, z: 0.5 }]), null);
  assert.equal(leadAt(cell, [{ name: "spider", x: 6.4, y: 64, z: 0.5 }])?.name, "spider");
  assert.equal(leadAt(cell, [{ name: "witch", x: 3.5, y: 64, z: 0.5 }], new Set(["witch"])), null);
});

test("24a (goBelowKnobs.handOver): the end with one at hand hands over by its words; the line's words and no hand-over with the knob off", () => {
  const was = goBelowKnobs.handOver;
  try {
    goBelowKnobs.handOver = true;
    const words = atHandWords();
    assert.match(words, /^one at hand still: the reflexes first/);
    assert.equal(handsOver(`first the flight: ran 12 blocks; ${words}`), true);
    assert.equal(handsOver(`no ground to dig under it here (water, a cave or sand under it), walked 13 to the nearest away from them at (417, 64, 89); ${words}`), true);
    assert.equal(handsOver("dug 3 down at (1, 64, 1) to (1, 61, 1), 1 dirt over the head: out of their reach and sight; below ground now"), false);
    assert.equal(handsOver("dug 3 down at (1, 64, 1) to (1, 61, 1), but a zombie came down after it: fought there, then the roof"), false);
    goBelowKnobs.handOver = false;
    assert.equal(atHandWords(), "one at hand still: fought first, then below");
    assert.equal(handsOver(`first the flight: ran 12 blocks; ${atHandWords()}`), false);
  } finally {
    goBelowKnobs.handOver = was;
  }
});

test("24a (creeperKnobs.pit): z24f's shaft (395, 60..62, 104): a pit at its bottom and up a jump, none at the surface; its seal is the one cell over the head", () => {
  const cellAt = (x: number, y: number, z: number) => lookup(x, y, z);
  assert.equal(inPit(cellAt, { x: 395, y: 60, z: 104 }), true);
  assert.equal(inPit(cellAt, { x: 395, y: 61, z: 104 }), true);
  assert.equal(inPit(cellAt, { x: 395, y: 63, z: 104 }), false);
  // The beach, where it stood at 958.7 s: open round it.
  assert.equal(inPit(cellAt, FEET), false);
  assert.deepEqual(sealCells(lookup, { x: 395, y: 60, z: 104 }), [{ x: 395, y: 62, z: 104 }]);
});

test("24a: inPit wants every side of the feet's and the head's cell a full block (a 1-deep hole is jumped out of)", () => {
  const hole = (depth: number) => (x: number, y: number, z: number) => (x === 0 && z === 0 && y >= 64 - depth) || y >= 64 ? { name: "air", boundingBox: "empty" } : { name: "dirt", boundingBox: "block" };
  assert.equal(inPit(hole(1), { x: 0, y: 63, z: 0 }), false);
  assert.equal(inPit(hole(2), { x: 0, y: 62, z: 0 }), true);
  assert.equal(inPit(hole(3), { x: 0, y: 61, z: 0 }), true);
});

test("24a (creeperKnobs.pit): in the shaft's third dig (feet 61, the bottom block not yet dug) the roof's cell lies at the ground's top; the shaft goes one deeper", () => {
  // The run's shaft with its last block (395, 60, 104) still in place.
  const third = (x: number, y: number, z: number) => (x === 395 && y === 60 && z === 104 ? { name: "dirt", boundingBox: "block" } : lookup(x, y, z));
  assert.deepEqual(sealCells(third, { x: 395, y: 61, z: 104 }), [{ x: 395, y: 63, z: 104 }]);
  assert.equal(shaftGoesOn(third, { x: 395, y: 61, z: 104 }), true);
  // Not into water or sand, nor over a cave: the beach (sand under the bot) and a hole with air under its floor.
  assert.equal(shaftGoesOn(lookup, { x: 424, y: 64, z: 83 }), false);
  const cave = (x: number, y: number, z: number) => (x === 395 && y === 59 && z === 104 ? { name: "air", boundingBox: "empty" } : third(x, y, z));
  assert.equal(shaftGoesOn(cave, { x: 395, y: 61, z: 104 }), false);
});
