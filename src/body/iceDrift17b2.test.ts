// Round 17b2 (docs/phases/17b2.md, iceDrift.ts): every walk over ice watched for a slide that carries the bot past or off its
// plan's next node. The pure parts: when the bot drifts from a node (moving away from it, off it), and which of the plan's first
// nodes the "skip" mode takes off (passed, plain, at the bot's level, never the last); with the drill's own numbers (17b's line
// at z17e-s6's flight: after the first blow the bot at (-20247.31, 63, -11940.79) moving (0.03, -0.15) a tick, its next node
// (-20248.5, 63, -11939.5) behind it).
import assert from "node:assert/strict";
import { test } from "node:test";
import { DRIFT_NODE, driftFrom, nodesPassed, type PlanNode } from "./iceDrift";

const node = (x: number, z: number, y = 63, more: Partial<PlanNode> = {}): PlanNode => ({ x, y, z, toBreak: [], toPlace: [], ...more });

test("17b2: drift is moving away from the next node while off it: the blow's slide past it (17b's drill), not the walk to it nor a stand", () => {
  const p = { x: -20247.31, z: -11940.79 };
  assert.equal(driftFrom(p, { x: 0.03, z: -0.15 }, { x: -20248.5, z: -11939.5 }), true, "thrown past it, sliding on north");
  assert.equal(driftFrom(p, { x: -0.1, z: 0.12 }, { x: -20248.5, z: -11939.5 }), false, "walking back to it");
  assert.equal(driftFrom(p, { x: 0, z: -0.02 }, { x: -20248.5, z: -11939.5 }), false, "standing (a slide's end)");
  assert.equal(driftFrom(p, { x: 0.2, z: 0 }, { x: p.x + DRIFT_NODE - 0.1, z: p.z }), false, "at the node");
  assert.equal(driftFrom({ x: 0, z: 0 }, { x: 0, z: -0.25 }, { x: 1, z: -0.2 }), false, "a node beside it at a turn of the plan (about 80 degrees)");
  assert.equal(driftFrom({ x: 0, z: 0 }, { x: 0, z: -0.25 }, { x: 1, z: 0.4 }), true, "a node behind it at a turn taken at a sprint");
});

test("17b2: skip takes off the plan's passed nodes in front, plain ones at the bot's level, never the last", () => {
  const p = { x: -20247.31, y: 63, z: -11940.79 };
  const v = { x: 0.03, z: -0.15 };
  const plan = [node(-20248.5, -11939.5), node(-20248.5, -11940.5), node(-20248.5, -11942.5), node(-20248.5, -11950.5)];
  assert.equal(nodesPassed(p, v, plan), 2, "the two behind it");
  assert.equal(nodesPassed(p, v, plan.slice(0, 2)), 1, "never the last");
  assert.equal(nodesPassed(p, v, [node(-20248.5, -11939.5, 63, { toBreak: [{}] }), ...plan.slice(1)]), 0, "a dig at it");
  assert.equal(nodesPassed(p, v, [node(-20248.5, -11939.5, 64), ...plan.slice(1)]), 0, "a step up");
  assert.equal(nodesPassed(p, { x: 0, z: 0 }, plan), 0, "standing");
});
