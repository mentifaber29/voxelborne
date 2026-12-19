// 13w: a bare bot and a walking shooter (reflexes.ts bareShooterKnobs, wayNearerShooter; z13l-s7's death).
import assert from "node:assert/strict";
import { test } from "node:test";
import { BARE_SHOOTER_RANGE, bareShooterKnobs, wayNearerShooter } from "./reflexes";

test("wayNearerShooter: z13l-s7's take_cover spot past the pillager comes nearer it; away and across do not", () => {
  assert.deepEqual(bareShooterKnobs, { flee: true, sight: true, coverSide: true, rest: true });
  assert.ok(BARE_SHOOTER_RANGE > 16, "beyond a crossbow's or a bow's shots");
  // The run at health 7: the bot at (15627, -16724), the pillager at (15632.7, -16724.7), the spot it went to on the dune
  // beyond it at (15644, -16719): the way passes the pillager.
  const bot = { x: 15627, z: -16724 };
  const pillager = { x: 15632.7, z: -16724.7 };
  assert.equal(wayNearerShooter(bot, { x: 15644, z: -16719 }, pillager), true);
  // Away west: never nearer.
  assert.equal(wayNearerShooter(bot, { x: 15610, z: -16724 }, pillager), false);
  // Across (south): the nearest point is where the bot stands.
  assert.equal(wayNearerShooter(bot, { x: 15627, z: -16714 }, pillager), false);
  // A short step a little toward it, within the slack: not counted.
  assert.equal(wayNearerShooter(bot, { x: 15627.3, z: -16724 }, pillager), false);
  // No way at all.
  assert.equal(wayNearerShooter(bot, bot, pillager), false);
});
