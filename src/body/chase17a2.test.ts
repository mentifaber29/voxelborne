// 17a2 (docs/phases/17a2.md), the owner's word on 17a's question: the chase's re-aim for every mob (combat.ts chaseKnobs.reaim),
// not the pillager's closeIn only. mineflayer-pathfinder's GoalFollow(target, 2) takes a new aim only once the target is more
// than 2 from the cell it last took: z17b-s2's pillager knocked down the slope stood 4.5 off, the goal's old cell reached.
import assert from "node:assert/strict";
import { test } from "node:test";
import { goals } from "mineflayer-pathfinder";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { CLOSE_IN_REPLAN_MS, REAIM_AWAY, atFollowGoal, chaseKnobs, reaimWanted } from "./combat";

/** The run's second defend (outpost17a.itest.ts `single`): the bot at (84.3, 78, 14178.3), the pillager 1.8 off at (83.3, 78, 14179.7). */
const BOT = new Vec3(84.3, 78, 14178.3);
const MOB = new Vec3(83.3, 78, 14179.7);

test("17a2: GoalFollow's goal stays at its old cell while the target is within 2 of it: the bot stands at it, the target 4 off", () => {
  const target = { position: MOB.clone() } as unknown as Entity;
  const goal = new goals.GoalFollow(target, 2);
  // The goal reached: the bot within 2 of the cell (83, 78, 14179).
  assert.equal(atFollowGoal(goal, BOT.floored()), true);
  // A hit knocks it 1.4 across and a block down the slope: (82.3, 77, 14180.7), still within 2 of the goal's cell.
  target.position = new Vec3(82.3, 77, 14180.7);
  assert.equal(goal.hasChanged(), false, "no new aim: the cell's move is under the range");
  assert.equal(atFollowGoal(goal, BOT.floored()), true, "the bot at the old goal");
  const off = target.position.distanceTo(BOT);
  assert.ok(off > 3, `out of the sword's reach: ${off.toFixed(2)}`);
  // Two blocks more: the goal moves on by itself.
  target.position = new Vec3(81.3, 77, 14182.7);
  assert.equal(goal.hasChanged(), true);
  assert.equal(atFollowGoal(goal, BOT.floored()), false);
});

test("17a2: the re-aim: standing at the goal reached, out of reach, the target not moving away fast; never on the line", () => {
  const stale = { inReach: false, moving: false, atGoal: true, inWater: false, awayBy: 0.2, sinceLastMs: CLOSE_IN_REPLAN_MS };
  assert.equal(reaimWanted(stale), true);
  assert.equal(reaimWanted(stale, { reaim: false }), false, "the line: none");
  assert.equal(reaimWanted({ ...stale, inReach: true }), false, "in reach: the sword");
  assert.equal(reaimWanted({ ...stale, moving: true }), false, "walking a path: on");
  assert.equal(reaimWanted({ ...stale, atGoal: false }), false, "not at the goal (no path, or the way there): not this fault");
  assert.equal(reaimWanted({ ...stale, inWater: true }), false, "the swim's chase");
  assert.equal(reaimWanted({ ...stale, awayBy: REAIM_AWAY }), false, "moving away fast (a knock's flight, a run): GoalFollow's own");
  assert.equal(reaimWanted({ ...stale, awayBy: -2 }), true, "coming back: still out of reach, aimed afresh");
  assert.equal(reaimWanted({ ...stale, sinceLastMs: CLOSE_IN_REPLAN_MS - 1 }), false, "at most every CLOSE_IN_REPLAN_MS");
  assert.equal(chaseKnobs.reaim, true, "on");
});

test("17a2: atFollowGoal reads the feet's cell and the one over it, as the pathfinder's end of a path", () => {
  const goal = { x: 10, y: 64, z: 10, rangeSq: 4 };
  assert.equal(atFollowGoal(goal, { x: 12, y: 64, z: 10 }), true);
  assert.equal(atFollowGoal(goal, { x: 12, y: 63, z: 10 }), true, "the cell over the feet at it");
  assert.equal(atFollowGoal(goal, { x: 12, y: 65, z: 10 }), false);
  assert.equal(atFollowGoal(goal, { x: 12, y: 64, z: 11 }), false);
});
