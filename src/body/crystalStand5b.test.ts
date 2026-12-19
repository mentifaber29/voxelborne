// old5b (docs/phases/old5b.md): a crystal stand whose foot is the top of a tower of the bot's own (two or more of its blocks
// in a row under the foot) is passed over while the bot is not up on it; up on it (a tower begun), it is kept; the knob off is
// the line.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { crystalStandKnobs, ownTowerUnder, passOwnTower } from "./crystalHand";

// The bot's own blocks at x -31, z -27 from y 75 to 80 (old5's ch2: what was left of a tower after the walk dug its foot).
const own = (p: Vec3): boolean => p.x === -31 && p.z === -27 && p.y >= 75 && p.y <= 80;
const stand = { foot: new Vec3(-31, 81, -27) };

test("the bot's own blocks under a foot are counted down to the first that is not its own", () => {
  assert.equal(ownTowerUnder(own, stand.foot), 6);
  assert.equal(ownTowerUnder(own, new Vec3(-31, 77, -27)), 2);
  assert.equal(ownTowerUnder(own, new Vec3(-30, 81, -27)), 0);
});

test("a stand on the bot's own tower is passed over from the ground beside it and from under what is left of it", () => {
  assert.equal(passOwnTower(stand, own, new Vec3(-29, 73, -27)), true);
  assert.equal(passOwnTower(stand, own, new Vec3(-31, 73, -27)), true);
  assert.equal(passOwnTower(stand, own, null), true);
});

test("up on its own tower (a tower begun) the stand is kept; one block of its own under the foot is a step, kept", () => {
  assert.equal(passOwnTower(stand, own, new Vec3(-31, 81, -27)), false);
  assert.equal(passOwnTower({ foot: new Vec3(-31, 76, -27) }, (p) => p.x === -31 && p.z === -27 && p.y === 75, new Vec3(-29, 73, -27)), false);
  assert.equal(passOwnTower({ foot: new Vec3(-20, 70, 3) }, own, new Vec3(-29, 73, -27)), false);
});

test("the knob off is the line: every stand kept", () => {
  crystalStandKnobs.ownTower = false;
  try {
    assert.equal(passOwnTower(stand, own, new Vec3(-29, 73, -27)), false);
  } finally {
    crystalStandKnobs.ownTower = true;
  }
});
