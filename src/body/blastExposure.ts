// clean1: written anew from a description of its behaviour (docs/phases/clean1.md).
//
// What an end crystal's explosion does to a player. The plan of a strike on a crystal from cover (crystalCover.ts,
// crystalHand.ts) asks two things of it: whether a stand is covered, and what a strike in the open would cost.
// bodyExposure lays a lattice of points over the player's box and counts those from which nothing solid lies on the
// way to the explosion's centre (segmentBlocked decides that); blastDamage turns the distance and that fraction into
// the damage of the crystal's blast, scaled by the difficulty and lessened by armour and toughness. Both follow the
// game's rules for that explosion, and their results are those of the code this module replaced, to the last bit.
// That bit matters: how many rows the lattice has hangs on the last bit of the box's size (a sneaking player's box
// has 4 rows at some heights and 5 at others), so every operation is rounded on its own, in the order written here.
//
// crystalCover.ts imports this module back and passes its exports on to its callers, so either may be loaded first:
// nothing of it is used before a function here is called, and the constants are plain literals.

import type { Vec3Like } from "../core/worldState";
import { segmentBlocked, type ShapesAt } from "./crystalCover";

/** The power of an end crystal's explosion. */
export const CRYSTAL_POWER = 6;
/** The width of a player's box, across and deep. */
export const PLAYER_WIDTH = 0.6;
/** The height of a standing player's box. */
export const PLAYER_HEIGHT = 1.8;

/** How much of a player's box an explosion reaches. */
export interface Exposure {
  /** Sample points from which the explosion's centre is reached. */
  seen: number;
  /** All sample points. */
  total: number;
  /** seen divided by total. */
  fraction: number;
}

export type Difficulty = "peaceful" | "easy" | "normal" | "hard";

// The blast reaches twice its power, in blocks.
const BLAST_REACH = CRYSTAL_POWER * 2;

/** The distance between two sample positions along an axis of the box, as a share of the box's size there. */
function sampleStep(size: number): number {
  return 1 / (size * 2 + 1);
}

/**
 * The shift of the samples across and deep: half of what the whole steps leave short of 1. It is added in blocks,
 * after the scaling, so the samples sit a little toward the box's high side.
 */
function sampleShift(step: number): number {
  return (1 - Math.floor(1 / step) * step) / 2;
}

/**
 * How much of a player's box, its feet at `feet`, the explosion at `center` reaches: the share of a lattice of points
 * over the box from which `segmentBlocked` finds nothing solid on the way to the centre.
 */
export function bodyExposure(
  shapesAt: ShapesAt,
  center: Vec3Like,
  feet: Vec3Like,
  height: number = PLAYER_HEIGHT,
  width: number = PLAYER_WIDTH,
): Exposure {
  const half = width / 2;
  const footX = feet.x;
  const lowX = footX - half;
  const highX = footX + half;
  const lowY = feet.y;
  const highY = lowY + height;
  const footZ = feet.z;
  const lowZ = footZ - half;
  const highZ = footZ + half;

  // The sizes are taken from the rounded corners, not from width and height: they can differ in the last bit, and
  // that bit can add or take away a row.
  const sizeX = highX - lowX;
  const sizeY = highY - lowY;
  const sizeZ = highZ - lowZ;

  const stepX = sampleStep(sizeX);
  const stepY = sampleStep(sizeY);
  const stepZ = sampleStep(sizeZ);
  const shiftX = sampleShift(stepX);
  const shiftZ = sampleShift(stepZ);

  let seen = 0;
  let total = 0;
  // Each position is the running sum of the steps, kept while it is at most 1; the first one past 1 (or NaN) ends
  // the axis. Every point is checked, one after the other, with no early end.
  for (let a = 0; a <= 1; a += stepX) {
    for (let b = 0; b <= 1; b += stepY) {
      for (let c = 0; c <= 1; c += stepZ) {
        const point = {
          x: lowX + a * sizeX + shiftX,
          y: lowY + b * sizeY,
          z: lowZ + c * sizeZ + shiftZ,
        };
        total += 1;
        if (!segmentBlocked(shapesAt, point, center)) seen += 1;
      }
    }
  }
  return { seen, total, fraction: total > 0 ? seen / total : 0 };
}

/**
 * The damage an end crystal's explosion at `center` does to a player whose feet are at `feet` and of whose box it
 * reaches `fraction`, on the difficulty given (normal when none) and through the armour points and toughness given.
 */
export function blastDamage(
  feet: Vec3Like,
  center: Vec3Like,
  fraction: number,
  options: { difficulty?: Difficulty; armor?: number; toughness?: number } = {},
): number {
  // The distance as a share of the reach. Past the reach the blast does nothing; a NaN distance is not past it.
  const distance = Math.hypot(feet.x - center.x, feet.y - center.y, feet.z - center.z) / BLAST_REACH;
  if (distance > 1) return 0;

  const impact = (1 - distance) * fraction;
  // Times 7 and then times the reach, each rounded on its own.
  let damage = ((impact * impact + impact) / 2) * 7 * BLAST_REACH + 1;

  const difficulty = options.difficulty ?? "normal";
  if (difficulty === "peaceful") return 0;
  if (difficulty === "easy") damage = Math.min(damage / 2 + 1, damage);
  else if (difficulty === "hard") damage = damage * 1.5;

  const armor = options.armor ?? 0;
  const toughness = options.toughness ?? 0;
  const points = Math.min(20, Math.max(armor * 0.2, armor - damage / (2 + toughness / 4)));
  return damage * (1 - points / 25);
}
