import type { Vec3Like } from "../core/worldState";

/**
 * Whether lava poured into `target` reaches the bot standing with its feet in `feet` (phase 5i:
 * r1 run 4 poured its lava bucket into its own cell to make obsidian at 1.8 minutes and burned
 * there with its whole kit). Lava flows sideways into open cells and down: poured into the feet or
 * head cell, beside either, above the head, or diagonally beside them with an open cell between,
 * it is on the bot within a second or two. Into a mold walled on the bot's side it is not.
 * `open(p)`: the cell holds nothing lava stops at (air, a plant, fire).
 */
export function lavaReachesBot(target: Vec3Like, feet: Vec3Like, open: (p: Vec3Like) => boolean): boolean {
  const cells = [feet, { x: feet.x, y: feet.y + 1, z: feet.z }];
  for (const cell of cells) {
    const dx = target.x - cell.x;
    const dz = target.z - cell.z;
    const dy = target.y - cell.y;
    if (dx === 0 && dz === 0 && (dy === 0 || dy === 1)) return true;
    if (dy !== 0) continue;
    if (Math.abs(dx) + Math.abs(dz) === 1) return true;
    if (Math.abs(dx) === 1 && Math.abs(dz) === 1) {
      if (open({ x: cell.x + dx, y: cell.y, z: cell.z }) || open({ x: cell.x, y: cell.y, z: cell.z + dz })) return true;
    }
  }
  return false;
}
