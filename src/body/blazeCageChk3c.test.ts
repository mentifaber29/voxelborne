// Round chk3c (docs/phases/chk3c.md): the thinning keeps its spot (thinChk3cKnobs.keep: pushed off its middle, walked back; a shot
// cut further off), a projectile in a cell holds no block back (thinChk3cKnobs.projectiles), and a slit's dug cell is tried again
// (slitChk3cKnobs.again); all on by default (CAGE_CHK3C=off: the line).
import assert from "node:assert/strict";
import { test } from "node:test";
import { offSpot, slitChk3cKnobs, thinChk3cKnobs } from "./blazeCage";

test("chk3c: the rules on by default", () => {
  assert.equal(thinChk3cKnobs.keep, process.env.CAGE_CHK3C !== "off");
  assert.equal(thinChk3cKnobs.projectiles, process.env.CAGE_CHK3C !== "off");
  assert.equal(slitChk3cKnobs.again, process.env.CAGE_CHK3C !== "off");
});

test("chk3c: off the spot by the feet's distance from its middle side to side, or under its level (the drill's spot and its pit); a knock's lift is no step off", () => {
  const stand = { x: 16746, y: 60, z: 14536 };
  assert.equal(offSpot({ x: 16746.5, y: 60, z: 14536.5 }, stand, 0.35), false, "its middle");
  assert.equal(offSpot({ x: 16746.5, y: 60, z: 14536.2 }, stand, 0.35), false, "a push of 0.3");
  assert.equal(offSpot({ x: 16746.5, y: 60, z: 14536.1 }, stand, 0.35), true, "0.4 off: back onto it");
  assert.equal(offSpot({ x: 16746.5, y: 60, z: 14536.1 }, stand, 0.5), false, "a shot goes on at 0.4");
  assert.equal(offSpot({ x: 16746.5, y: 60, z: 14535.7 }, stand, 0.5), true, "at the edge (c02's rep 19 before its fall): the shot cut");
  assert.equal(offSpot({ x: 16746.5, y: 59, z: 14535.4 }, stand, 0.35), true, "in the pit");
  assert.equal(offSpot({ x: 16746.5, y: 60.9, z: 14536.5 }, stand, 0.35), false, "lifted by a knock over its middle: on it");
  assert.equal(offSpot({ x: 16746.5, y: 60.9, z: 14535.9 }, stand, 0.35), true, "lifted and pushed aside: off it");
});
