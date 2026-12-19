// old2 (dropWalk.ts, docs/phases/old2.md): the walk to a drop of the body's own goes into the drop's cell where GoalNear(cell, 1)
// would end where the bot stands; elsewhere range 1 as before; the knob off: always 1 (the line).
import assert from "node:assert/strict";
import { test } from "node:test";
import { dropWalkRange } from "./dropWalk";

test("old2: cook.itest's case under load (the bot at 8189.7, the drop at 8188.2): into the drop's cell; the line: range 1", () => {
  const bot = { x: 8189.7, y: 200, z: 8200.5 };
  const drop = { x: 8188.21, y: 200, z: 8200.21 };
  assert.equal(dropWalkRange(bot, drop, true), 0);
  assert.equal(dropWalkRange(bot, drop, false), 1);
});

test("old2: in the drop's cell or a cell beside it (not across a corner): 0; farther: 1", () => {
  const drop = { x: 10.5, y: 64, z: 10.5 };
  assert.equal(dropWalkRange({ x: 10.2, y: 64, z: 10.9 }, drop, true), 0, "its own cell");
  assert.equal(dropWalkRange({ x: 10.5, y: 65, z: 10.5 }, drop, true), 0, "over it");
  assert.equal(dropWalkRange({ x: 11.5, y: 64, z: 11.5 }, drop, true), 1, "across a corner: GoalNear(1) does not end there");
  assert.equal(dropWalkRange({ x: 12.5, y: 64, z: 10.5 }, drop, true), 1, "two cells off");
  assert.equal(dropWalkRange({ x: -0.5, y: 64, z: 0.5 }, { x: 0.4, y: 64, z: 0.5 }, true), 0, "negative coordinates floor down");
});
