// Round old2 (docs/phases/old2.md): the walk to a drop of the body's own (cook.ts digBack and pickUpDropped, 6l) ends where the
// game gives it. Both walk with GoalNear(the drop's cell, 1), which ends on the drop's cell or any of the six beside it, however
// far in it the drop lies: from a cell beside the drop's the walk ends where it began. cook.itest.ts "a walk sent right after
// the body put a load in", red under the load of 11 test servers on the line 7f651a3b (green alone): the dig took 3.7 s,
// mine() missed the furnace's drop (it came after mine's look for new drops, 6l's case), the drop lay at x 8188.2 beside the
// bot at 8189.7 (in the cell beside the drop's), 1.49 off: out of the game's pickup reach (inPickupReach's 1.4), and each walk
// to it ended at once; at DROP_BACK_MS the furnace was left lying ("not picked up yet").
// So, narrowly: where the walk of range 1 would end where the bot stands and the drop is out of reach, the walk goes into the
// drop's cell (range 0); every other walk to a drop as before. DROP_WALK=off: the line.
import type { Vec3Like } from "../core/worldState";

export const dropWalkKnobs = {
  /** Into the drop's cell where GoalNear(cell, 1) would end where the bot stands. */
  into: (process.env.DROP_WALK ?? "on").trim().toLowerCase() !== "off"
};

/** old2 (pure): the range of GoalNear round the drop's cell for the walk from `at` to the drop at `drop`: 1 as before, 0 where 1 ends at once. */
export function dropWalkRange(at: Vec3Like, drop: Vec3Like, knob = dropWalkKnobs.into): number {
  if (!knob) return 1;
  const dx = Math.floor(at.x) - Math.floor(drop.x);
  const dy = Math.floor(at.y) - Math.floor(drop.y);
  const dz = Math.floor(at.z) - Math.floor(drop.z);
  return dx * dx + dy * dy + dz * dz <= 1 ? 0 : 1;
}
