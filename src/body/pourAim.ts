// 12u (z11p-s3, the line 16bdd0a, server 3, 144.3 min, burned in its own cell): mc.castPortal's pour of the row's far end
// (1,3,1) at a 3-long edge, from the stand (0,3,2) on the shore block over the edge, aimed at the floor's top under (1,3,1)
// past that block's corner (0.12 clear of it from the eyes upright). The sneak key had gone down just before the click;
// mineflayer's eye height (the server's pose, heard a tick and a trip later) was still the upright 1.62, the server's pose
// crouched already (1.27): its ray, 0.35 lower, met the top of the shore block under the feet, and the bucket emptied into
// the bot's own cell. A filled bucket empties into the cell beside the face the server's ray meets first (through liquids:
// the ray meets no fluid): where that is, from the eyes the server may click from.
import { Vec3 } from "vec3";
import type { Bot } from "mineflayer";
import { lookDirection, lookToward, type Look } from "./aim";

export const EYE_UPRIGHT = 1.62;
export const EYE_CROUCHED = 1.27;
/** A filled bucket's reach (the player's block interaction range). */
const REACH = 4.5;
/** prismarine's ray faces (0 down, 1 up, 2 -z, 3 +z, 4 -x, 5 +x) as the cell beside them. */
const FACE_OUT = [new Vec3(0, -1, 0), new Vec3(0, 1, 0), new Vec3(0, 0, -1), new Vec3(0, 0, 1), new Vec3(-1, 0, 0), new Vec3(1, 0, 0)];
/** The eyes a hair lower and higher too: no click whose landing a float's rounding could change. */
const HAIR = 0.005;

export interface Landing {
  /** The cell the bucket empties into. */
  cell: Vec3;
  /** The block the ray met, and its face (prismarine's number). */
  support: Vec3;
  face: number;
}

/** Where a filled bucket's click from `eyes` along `dir` empties: the cell beside the face the ray meets first within reach, or null. */
export function bucketLanding(world: Bot["world"], eyes: Vec3, dir: Vec3, reach = REACH): Landing | null {
  const hit = world.raycast(eyes, dir.normalize(), reach) as unknown as { position: Vec3; face: number } | null;
  if (!hit || hit.face === undefined || !FACE_OUT[hit.face]) return null;
  return { cell: hit.position.plus(FACE_OUT[hit.face]), support: hit.position.clone(), face: hit.face };
}

/**
 * The eye heights the server may click from now: the pose the sneak key makes (the server's pose follows the key at its next
 * tick), and while mineflayer's eye height (the pose as last heard from the server) is not that one yet, the heard one too.
 */
export function serverEyeHeights(sneak: boolean, heard: number): number[] {
  const keyed = sneak ? EYE_CROUCHED : EYE_UPRIGHT;
  return Math.abs(heard - keyed) < 0.01 ? [keyed] : [keyed, heard];
}

/** Whether mineflayer's eye height is the one the sneak key makes (the server's pose heard). */
export function eyesAgree(sneak: boolean, heard: number): boolean {
  return serverEyeHeights(sneak, heard).length === 1;
}

/**
 * Why a click along `dir` would empty the bucket elsewhere than `cell` from any of the eyes the server may click from (the
 * feet `feet` at each of `heights`, a hair lower and higher too), or null when every one empties it into `cell`.
 */
export function pourAstray(world: Bot["world"], feet: Vec3, heights: number[], dir: Vec3, cell: Vec3): string | null {
  for (const h of heights) {
    for (const d of [0, -HAIR, HAIR]) {
      const landing = bucketLanding(world, feet.offset(0, h + d, 0), dir);
      if (landing && landing.cell.equals(cell)) continue;
      const where = landing ? `into (${landing.cell.x}, ${landing.cell.y}, ${landing.cell.z}) off the face ${landing.face} of (${landing.support.x}, ${landing.support.y}, ${landing.support.z})` : "into nothing in reach";
      return `from the eyes at ${h.toFixed(2)}${d ? ` (${d > 0 ? "+" : ""}${d})` : ""} the click would empty it ${where}, not into (${cell.x}, ${cell.y}, ${cell.z})`;
    }
  }
  return null;
}

// 13c: the click's point on a face. mineflayer's bot.look turns by whole steps of its "sensitivity" (conversions'
// fromNotchianPitch(0.15), 0.15 degrees: an anti-cheat's mouse step), so bot.lookAt(point) ends up to half a step off the point.
// A face seen from a stand only in a thin strip at its edge (castPortal's (1,0,3) past the tower's corner: castLake9o.itest and
// castSite.itest's z1 on 12u's line, "the crosshair met nothing", "on face 5, not 0") is then missed by the stepped look,
// though faceSight found a point of it 0.005 inside the edge. A player aims inside such a strip.

/** mineflayer's look step, as its physics plugin makes it (conversions.fromNotchianPitch(0.15), in radians: negative). */
export const LOOK_STEP = ((((-0.15 * Math.PI) / 180 + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;

/** The look bot.look(yaw, pitch) turns to from `current` (mineflayer: each change rounded to whole steps). */
export function steppedLook(current: Look, wanted: Look): Look {
  const yawChange = Math.round((wanted.yaw - current.yaw) / LOOK_STEP) * LOOK_STEP;
  const pitchChange = Math.round((wanted.pitch - current.pitch) / LOOK_STEP) * LOOK_STEP;
  return { yaw: current.yaw + yawChange, pitch: current.pitch + pitchChange };
}

/** prismarine's face number of a face's outward normal (0 down, 1 up, 2 -z, 3 +z, 4 -x, 5 +x). */
export function faceNumber(face: Vec3): number {
  return face.y < 0 ? 0 : face.y > 0 ? 1 : face.z < 0 ? 2 : face.z > 0 ? 3 : face.x < 0 ? 4 : 5;
}

/** Points of the face `face` of the cube at `pos` on a grid `n` by `n` inset `inset` from its edges, the middle first. */
export function facePointsGrid(pos: Vec3, face: Vec3, n = 13, inset = 0.03): Vec3[] {
  const out: Vec3[] = [];
  const side = (c: number): number => (c > 0 ? 1 : 0);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const a = inset + ((1 - 2 * inset) * i) / (n - 1);
      const b = inset + ((1 - 2 * inset) * j) / (n - 1);
      if (face.x !== 0) out.push(pos.offset(side(face.x), a, b));
      else if (face.y !== 0) out.push(pos.offset(a, side(face.y), b));
      else out.push(pos.offset(a, b, side(face.z)));
    }
  }
  const mid = face.x !== 0 ? pos.offset(side(face.x), 0.5, 0.5) : face.y !== 0 ? pos.offset(0.5, side(face.y), 0.5) : pos.offset(0.5, 0.5, side(face.z));
  return out.sort((p, q) => p.distanceTo(mid) - q.distanceTo(mid));
}

/**
 * 13c: a point of the face `face` of `support` to look at from `eye` (the look `current` now) whose stepped look meets that face
 * first within reach, and so do the looks a step round it (yaw and pitch, the diagonals too): a click there lands on the face
 * whatever a step's rounding does. The middle of the face first. Null when there is none (the face out of sight, or seen only in a
 * strip at its edge narrower than the steps).
 */
export function clickPoint(world: Bot["world"], eye: Vec3, current: Look, support: Vec3, face: Vec3, reach = REACH): Vec3 | null {
  const n = faceNumber(face);
  const plane = face.x !== 0 ? support.x + (face.x > 0 ? 1 : 0) : face.y !== 0 ? support.y + (face.y > 0 ? 1 : 0) : support.z + (face.z > 0 ? 1 : 0);
  const outside = face.x !== 0 ? (eye.x - plane) * face.x : face.y !== 0 ? (eye.y - plane) * face.y : (eye.z - plane) * face.z;
  if (outside <= 1e-6) return null;
  const meets = (look: Look): boolean => {
    const hit = world.raycast(eye, lookDirection(look), reach) as unknown as { position: Vec3; face: number } | null;
    return !!hit && hit.position.equals(support) && hit.face === n;
  };
  for (const p of facePointsGrid(support, face)) {
    if (eye.distanceTo(p) > reach) continue;
    const look = steppedLook(current, lookToward(eye, p));
    if (!meets(look)) continue;
    let round = true;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      if (!meets({ yaw: look.yaw + a * LOOK_STEP, pitch: look.pitch + b * LOOK_STEP })) {
        round = false;
        break;
      }
    }
    if (round) return p;
  }
  return null;
}
