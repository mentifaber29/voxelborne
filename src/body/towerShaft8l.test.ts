// 8l: the tower's block under the feet kept from the plugin's dig (vanilla.ts digsTowerFloor). On the server:
// towerShaft8l.itest.ts (z3a-s1's own ground: a block that came in late in the jump, a plan made from inside it, its
// first step a dig of that block and a place into its cell again).
import assert from "node:assert/strict";
import { test } from "node:test";
import { digsTowerFloor, type PlanNode } from "./vanilla";

/** The plugin's tower step (getMoveUp) from `from` (the feet's cell): to one up, the block placed into `from` in the jump. */
const towerStep = (x: number, from: number, z: number): PlanNode => ({ x, y: from + 1, z, toPlace: [{ x, y: from - 1, z, dy: 1, jump: true }] });

test("digsTowerFloor: the plan made from inside the block that came in late: its dig of that block, now under the feet, is kept", () => {
  // The run's: the block at 49 came in with the feet at 49.80; the plan from the cell 49 digs 49 and places into 49 again.
  const plan = [towerStep(-2870, 49, 16190), towerStep(-2870, 50, 16190)];
  assert.equal(digsTowerFloor({ x: -2869.3, y: 50, z: 16190.5 }, { x: -2870, y: 49, z: 16190 }, plan), true, "on top of it");
  assert.equal(digsTowerFloor({ x: -2869.3, y: 49.8, z: 16190.5 }, { x: -2870, y: 49, z: 16190 }, plan), true, "still in its cell, before the server sets it on top");
  // Under load (z4-final-lag-1): the feet came down to the floor inside the block (46.00 in the cell of the block at 46).
  assert.equal(digsTowerFloor({ x: -2869.3, y: 46, z: 16190.5 }, { x: -2870, y: 46, z: 16190 }, [towerStep(-2870, 46, 16190)], true), true, "standing in it (a full block)");
});

test("digsTowerFloor: the tower's own digs and every other dig are let through", () => {
  const plan = [towerStep(-2870, 50, 16190), towerStep(-2870, 51, 16190)];
  const feet = { x: -2869.3, y: 50, z: 16190.5 };
  assert.equal(digsTowerFloor(feet, { x: -2870, y: 52, z: 16190 }, plan), false, "the block over the head");
  assert.equal(digsTowerFloor(feet, { x: -2870, y: 49, z: 16190 }, plan), false, "under the feet, but no step places into it (a way down, a mine)");
  assert.equal(digsTowerFloor(feet, { x: -2870, y: 49, z: 16190 }, []), false, "no plan");
  assert.equal(digsTowerFloor(feet, { x: -2871, y: 49, z: 16190 }, [towerStep(-2871, 49, 16190)]), false, "a block beside the column");
  // A place into the cell that is not a tower step's jump (a bridge's, a scaffold's): not this rule's.
  const bridge: PlanNode[] = [{ x: -2870, y: 50, z: 16190, toPlace: [{ x: -2870, y: 48, z: 16190, dy: 1 }] }];
  assert.equal(digsTowerFloor(feet, { x: -2870, y: 49, z: 16190 }, bridge), false, "no jump");
  // A carpet (no full block) in the feet's cell, under a tower step from there: the plugin's own, let through.
  assert.equal(digsTowerFloor({ x: 0.5, y: 64.0625, z: 0.5 }, { x: 0, y: 64, z: 0 }, [towerStep(0, 64, 0)], false), false, "a carpet");
  assert.equal(digsTowerFloor({ x: 0.5, y: 64.0625, z: 0.5 }, { x: 0, y: 64, z: 0 }, [towerStep(0, 64, 0)]), false, "the feet's own cell: only for a full block said so");
  // On soul sand (its top 0.875 up its cell) the plugin plans from the cell over it: its step places there, not into
  // the soul sand's cell.
  assert.equal(digsTowerFloor({ x: 0.5, y: 64.875, z: 0.5 }, { x: 0, y: 64, z: 0 }, [towerStep(0, 65, 0)]), false, "on soul sand");
});
