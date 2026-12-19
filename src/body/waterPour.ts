// 11o (z11b-s4, the line 6decd04, server 4, 125.4 min, drowned): held on a boat's top with its physics off for 38 min
// (boatDrop.ts strandedOnBoat), the model poured its water bucket into (15862, 64, -1213), beside the cell of its eyes at
// (15862, 64, -1212); the water ran in, the eyes went under, the air reflex could not move the body, and it drowned in
// place. A player does not pour water into its own head when it cannot get its eyes out of it again: mc.useOn refuses such
// a pour (use.ts), as it refuses lava that would run onto the bot (lavaPour.ts).
import type { Vec3Like } from "../core/worldState";

/**
 * Whether water poured into `target` runs into the eyes' cell `eyes` within a moment, read as lavaPour.ts reads a pour's
 * first spread: poured into it, straight over it (it falls in), beside it at its level, or diagonally beside it at its
 * level with an open cell between. `open(p)`: the cell holds nothing water stops at (air, a plant, water).
 */
export function waterReachesEyes(target: Vec3Like, eyes: Vec3Like, open: (p: Vec3Like) => boolean): boolean {
  const dx = target.x - eyes.x;
  const dz = target.z - eyes.z;
  const dy = target.y - eyes.y;
  if (dx === 0 && dz === 0) return dy === 0 || dy === 1;
  if (dy !== 0) return false;
  if (Math.abs(dx) + Math.abs(dz) === 1) return true;
  if (Math.abs(dx) === 1 && Math.abs(dz) === 1) return open({ x: eyes.x + dx, y: eyes.y, z: eyes.z }) || open({ x: eyes.x, y: eyes.y, z: eyes.z + dz });
  return false;
}

export interface PourAtHead {
  /** The cell poured into. */
  target: Vec3Like;
  /** The cell of the bot's eyes. */
  eyes: Vec3Like;
  /** The eyes' cell holds water already (the pour floods nothing that is not flooded). */
  eyesInWater: boolean;
  /** The cell over the eyes' cell is air: the eyes can rise out of the water into it. */
  airOverEyes: boolean;
  /** The body can move (its physics on): with it held, the eyes rise into nothing. */
  bodyMoves: boolean;
  open: (p: Vec3Like) => boolean;
}

/**
 * 11o: why a water pour is refused (null: it is not): it floods the eyes' cell, which holds no water yet, and the eyes have
 * no way up into air: no air over the eyes' cell, or a body that cannot move. Narrow: water beside the head with air over
 * it is a player's own business (it swims up or steps out).
 */
export function pourDrownsWhy(p: PourAtHead): string | null {
  if (p.eyesInWater || !waterReachesEyes(p.target, p.eyes, p.open)) return null;
  if (p.airOverEyes && p.bodyMoves) return null;
  const at = `(${p.eyes.x}, ${p.eyes.y}, ${p.eyes.z})`;
  const why = !p.bodyMoves ? "the body cannot move to get the eyes out of it" : `no air over it at (${p.eyes.x}, ${p.eyes.y + 1}, ${p.eyes.z}) to rise into`;
  return `water poured at (${p.target.x}, ${p.target.y}, ${p.target.z}) would run into the cell of your eyes at ${at}, and ${why}: you would drown there. Pour it where it cannot reach your head, or get your head clear first`;
}
