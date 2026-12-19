// Round old4b (docs/phases/old4b.md): the enderman fight's approach that stood still out of reach. The coordinator's review
// run (test server 2, beside six whole runs of z25) had survival's "at low health under a ceiling three up" red with "hit it
// 0 times, moved 1.7 blocks"; the round's own drill beside that load (ediag2, "on" rep 11) showed it: the approach walked
// the bot from 0.5 to 3.5 as the enderman stepped back from 4.0 to 7.4, then both stood 3.9 apart, in sight, for 17 s, and
// the climb_away reaction's fight ended "it still lives after 20 s and 0 blows". The plugin's GoalFollow(mob, 2) was reached
// within 2 of the cell the enderman stood in when it was set (5), and the enderman, 2 from that cell (7), was not "more than
// 2" off it: the plugin moved no goal, and the fight set none while its walk was on. Here: that stall with the plugin's own
// goal, and the rule that sets the follow anew (refollowNow).
import assert from "node:assert/strict";
import { test } from "node:test";
import { goals } from "mineflayer-pathfinder";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { fightKnobs, refollowNow } from "./endermanFight";

/** ediag2 "on" rep 11, in the arena's own place (its middle at (8200.5, 200, 8200.5)). */
const AT_GOAL = new Vec3(8205.7, 200, 8200.5);
const STEPPED_BACK = new Vec3(8207.4, 200, 8200.5);
const BOT = new Vec3(8203.5, 200, 8200.5);

const node = (p: Vec3): Parameters<InstanceType<typeof goals.GoalFollow>["isEnd"]>[0] => p.floored() as unknown as Parameters<InstanceType<typeof goals.GoalFollow>["isEnd"]>[0];

test("old4b: the plugin's follow is reached 3.9 off the enderman that stepped back 2, and the plugin moves it no more", () => {
  const enderman = { position: AT_GOAL.clone() } as unknown as Entity;
  const goal = new goals.GoalFollow(enderman, 2);
  enderman.position = STEPPED_BACK.clone();
  assert.equal(goal.hasChanged(), false, "2 from the goal's cell is not more than its range: no new goal from the plugin");
  assert.equal(goal.isEnd(node(BOT)), true, "the bot within 2 of the goal's cell: reached, the plugin stands");
  assert.ok(BOT.distanceTo(STEPPED_BACK) > 3.8, "and 3.9 from the enderman: out of a player's reach");
});

test("old4b refollowNow: set anew where the goal is reached and the enderman stands in another cell; not again after it, nor while the plugin walks; the knob off", () => {
  const enderman = { position: AT_GOAL.clone() } as unknown as Entity;
  const goal = new goals.GoalFollow(enderman, 2);
  enderman.position = STEPPED_BACK.clone();
  assert.equal(refollowNow(goal, BOT.floored(), STEPPED_BACK.floored(), true), true, "the stall: followed anew");
  const again = new goals.GoalFollow(enderman, 2);
  assert.equal(again.isEnd(node(BOT)), false, "the new goal at its cell now: the walk goes on toward it");
  assert.equal(refollowNow(again, BOT.floored(), STEPPED_BACK.floored(), true), false, "not reached yet: the plugin walks");
  const near = new Vec3(8205.5, 200, 8200.5);
  assert.equal(refollowNow(again, near.floored(), STEPPED_BACK.floored(), true), false, "reached at its cell now: nothing set again (no new goal every loop)");
  assert.equal(refollowNow(goal, new Vec3(8201.5, 200, 8200.5).floored(), STEPPED_BACK.floored(), true), false, "the first goal not reached yet: the plugin walks to it");
  assert.equal(refollowNow(goal, BOT.floored(), STEPPED_BACK.floored(), false), false, "the knob off: as before old4b");
  assert.equal(fightKnobs.refollow, true, "on by default");
});
