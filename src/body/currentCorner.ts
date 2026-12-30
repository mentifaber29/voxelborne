// Round star1 (docs/phases/star1.md): the walk that stood 80 s against a current. A run of the wither's (wi1-wither run 2 of
// 2026-12-29): the wither dead, its star 5 blocks off across the blasted room, water running out of a dungeon beside; the bot
// stood in water one deep and hopped on one spot, x and z the same, for all five walks of 15 s to the star, each "stuck" two to
// four times. Rebuilt in the arena: the plugin plans a diagonal step past a corner (one side open, the other rock). In water a
// body's push is 0.02 a tick; turned to the diagonal, the open side's part of it is 0.014, and a current pushes 0.014 a tick
// too. The body lies at the corner's wall and the current takes the rest: no way is made, the plugin's 3.5 s run out, and the
// plan again has the same step first. Straight round the corner the whole push goes against the current (0.4 to 0.5 blocks a
// second).
// So no diagonal step past such a corner in running water, where the open side can be walked: two straight steps instead.
// Anywhere else (dry ground, still water, both sides open, the open side without a floor) the step is planned as before.
// CURRENT1=off: the line.
import { Vec3 } from "vec3";
import type { Block } from "prismarine-block";
import type { Vec3Like } from "../core/worldState";
import { runningWater } from "./surfaceWalk";

export const currentKnobs = {
  /** No diagonal step past a closed corner in running water. */
  corner: process.env.CURRENT1 !== "off"
};

/**
 * Whether the diagonal step from the feet cell `node` along `dir` goes past a closed corner in running water while the other
 * side can be walked (pure but for the reads): one side cell blocked at the feet or the head (`blockedAt`: not dug by the
 * move), the other open at both with a full block under it, and water that runs at the feet in the start's cell, the open
 * side's or the step's end.
 */
export function diagonalAgainstCurrent(blockAt: (p: Vec3) => Block | null, blockedAt: (dx: number, dy: number, dz: number) => boolean, node: Vec3Like, dir: { x: number; z: number }): boolean {
  const runs = (dx: number, dz: number): boolean => runningWater(blockAt(new Vec3(node.x + dx, node.y, node.z + dz)));
  const sides: Array<[number, number]> = [
    [dir.x, 0],
    [0, dir.z]
  ];
  const closed = sides.map(([x, z]) => blockedAt(x, 0, z) || blockedAt(x, 1, z));
  if (closed[0] === closed[1]) return false;
  const [x, z] = sides[closed[0] ? 1 : 0]!;
  if (!runs(0, 0) && !runs(x, z) && !runs(dir.x, dir.z)) return false;
  return blockAt(new Vec3(node.x + x, node.y - 1, node.z + z))?.boundingBox === "block";
}
