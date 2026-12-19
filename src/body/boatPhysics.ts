// A boat as the vanilla client moves it (5t). In Java the controlling passenger's client simulates
// its boat and sends where it is (`vehicle_move`); the server moves a player-controlled boat only by
// those packets, with its own collision check, and never by physics of its own. mineflayer stops its
// physics on a mount and does not simulate boats, so a mounted bot's boat stands still in the air.
// This is the client's part, as the game runs a boat's tick on land and in the air (1.21.x):
//
//   status: under water (under flowing water) when water reaches over the box's top, in water when the
//           box's bottom is under the water's surface in its cells (7m: the boat on the water,
//           boatWater.ts; the water's level the highest surface there), else on land when a block's
//           collision shape lies under the box's bottom (the land friction the mean of those blocks'
//           friction), else in the air. A world with no water in it (the boat descent's: water anywhere on
//           its way is refused before it starts) never has the water statuses;
//   floating: the speed times the friction (the land's, 0.9 in the air and on the water, 0.45 under it)
//           across, minus 0.04 down; on the water the lift (the depth under the surface over the box's
//           height, times 0.04 / 0.65) with the vertical speed times 0.75 (it floats 0.37 under the
//           surface: 0.65 of its height); falling onto water it is set at the surface (0.101 under the
//           top of the box there);
//   steering: forward adds 0.04 along the boat's yaw, back takes 0.005, left and right turn it by
//           one degree a tick more (and 0.005 forward alone);
//   move: the box (1.375 wide, 0.5625 high) moved by the speed, y first, then the larger of x and z,
//           no step up; a hit axis loses its speed; a landing ends the fall (a slime block bounces it);
//           the block's speed factor after (soul sand and honey 0.4).
//
// Pure: the world comes in as a lookup, so the unit tests and the planner run the same ticks.
// The tick itself is in boatMotion.ts (clean1), which this file re-exports; what stays here plans rides with it.
import type { Vec3Like } from "../core/worldState";

import { EPS, NO_INPUT, boatBox, boatTick, type BoatInput, type BoatState, type BoatWorld, type Box } from "./boatMotion";
export { BOAT_FORWARD, BOAT_GRAVITY, BOAT_HEIGHT, BOAT_WIDTH, NO_INPUT, boatBox, boatMedium, boatTick, floorFriction, waterUnder } from "./boatMotion";
export type { BoatBlock, BoatInput, BoatMedium, BoatState, BoatWorld, Shape } from "./boatMotion";

/** The boat's yaw for a heading along x or z (the game's degrees). */
export function yawToward(dx: number, dz: number): number {
  return (Math.atan2(-dx, dz) * 180) / Math.PI;
}

export interface RideStep {
  tick: number;
  x: number;
  y: number;
  z: number;
  onGround: boolean;
  status: BoatState["status"];
}

export interface RidePlan {
  /** How the ride ended: on the ground after a fall, still on the ledge (it never fell), or not known. */
  outcome: "landed" | "never_fell" | "unknown" | "too_long";
  /** Ticks with forward held (until the boat was in the air). */
  driveTicks: number;
  /** The boat's position at rest after the landing. */
  landing: Vec3Like | null;
  /** From the boat's bottom on the ledge to its bottom where it landed. */
  drop: number;
  /** Every cell the boat's box passed through, from the ledge to the landing, as "x,y,z". */
  cells: Set<string>;
  path: RideStep[];
  ticks: number;
}

/** Cells a box overlaps, as "x,y,z" keys. */
function cellsOf(b: Box, into: Set<string>): void {
  for (let x = Math.floor(b.minX + EPS); x <= Math.floor(b.maxX - EPS); x++) {
    for (let y = Math.floor(b.minY + EPS); y <= Math.floor(b.maxY - EPS); y++) {
      for (let z = Math.floor(b.minZ + EPS); z <= Math.floor(b.maxZ - EPS); z++) into.add(`${x},${y},${z}`);
    }
  }
}

/** The difference b - a in degrees, in (-180, 180]. */
export function yawDiff(a: number, b: number): number {
  let d = (((b - a) % 360) + 360) % 360;
  if (d > 180) d -= 360;
  return d;
}

/** Where a ride is: turning toward the way off (in place, as a player turns a boat with A or D), driving to the edge, falling. */
export interface RideControl {
  phase: "turn" | "settle" | "drive" | "fall";
  /** Ticks in this phase. */
  ticks: number;
}

/** Turned to within this of the way off, the boat drives. */
const TURN_DONE = 4;
const MAX_TURN_TICKS = 100;

/**
 * The keys a ride presses this tick, as a player rides off an edge: turned to the way off first
 * when the boat was placed at an angle to it (right turns the yaw up, left down), the turn let
 * coast out, forward held while the boat is on its ledge, let go once it is in the air. The same in
 * the plan and in the ride.
 */
export function rideKeys(s: BoatState, c: RideControl, driveYaw: number | null): { input: BoatInput; control: RideControl } {
  let { phase, ticks } = c;
  const next = (p: RideControl["phase"]): void => {
    phase = p;
    ticks = 0;
  };
  if (phase === "turn") {
    const diff = driveYaw === null ? 0 : yawDiff(s.yaw, driveYaw);
    // What the turn still coasts when let go (the rotation dies at the land's friction, about 0.6 a tick).
    const coast = s.turnRate * 1.5;
    if (Math.abs(diff - coast) <= TURN_DONE || ticks >= MAX_TURN_TICKS) next("settle");
    else return { input: { ...NO_INPUT, right: diff - coast > 0, left: diff - coast < 0 }, control: { phase, ticks: ticks + 1 } };
  }
  if (phase === "settle") {
    if (Math.abs(s.turnRate) > 0.05 && ticks < 20) return { input: NO_INPUT, control: { phase, ticks: ticks + 1 } };
    next("drive");
  }
  if (phase === "drive") {
    if (s.status === "in_air") next("fall");
    else return { input: { ...NO_INPUT, forward: true }, control: { phase, ticks: ticks + 1 } };
  }
  return { input: NO_INPUT, control: { phase, ticks: ticks + 1 } };
}

/**
 * The ride as the skill drives it (rideKeys): turned to `driveYaw` when given, forward held while the
 * boat is on its ledge (at most `maxDriveTicks`), let go the moment it is in the air, then the fall
 * to rest. The same ticks as the ride itself, so the landing it predicts is where the boat comes down.
 */
export function planRide(start: { x: number; y: number; z: number; yaw: number; driveYaw?: number }, world: BoatWorld, options: { maxDriveTicks?: number; maxTicks?: number } = {}): RidePlan {
  const maxDrive = options.maxDriveTicks ?? 60;
  const maxTicks = options.maxTicks ?? 400;
  let s: BoatState = { x: start.x, y: start.y, z: start.z, yaw: start.yaw, vx: 0, vy: 0, vz: 0, turnRate: 0, onGround: true, status: "on_land" };
  // Settled first: the server places a boat where its ray meets the block's outline, a soul sand's
  // whole cube, and the boat then sinks the 0.125 onto its 0.875 by itself before anyone gets in.
  for (let i = 0; i < 15; i++) {
    const settled = boatTick(s, NO_INPUT, world);
    if (settled.unknown) break;
    if (settled.onGround || Math.abs(settled.y - s.y) < 1e-9) {
      s = { ...settled, vx: 0, vy: 0, vz: 0, onGround: true, status: "on_land" };
      break;
    }
    if (start.y - settled.y > 0.6) break;
    s = settled;
  }
  const settledY = s.y;
  const cells = new Set<string>();
  cellsOf(boatBox(s.x, s.y, s.z), cells);
  const path: RideStep[] = [];
  let control: RideControl = { phase: start.driveYaw === undefined ? "drive" : "turn", ticks: 0 };
  let driveTicks = 0;
  let still = 0;
  for (let tick = 1; tick <= maxTicks; tick++) {
    const keys = rideKeys(s, control, start.driveYaw ?? null);
    control = keys.control;
    const next = boatTick(s, keys.input, world);
    if (next.unknown) return { outcome: "unknown", driveTicks, landing: null, drop: 0, cells, path, ticks: tick };
    // The swept box: a fast fall passes cells between two ticks' boxes.
    const a = boatBox(s.x, s.y, s.z);
    const b = boatBox(next.x, next.y, next.z);
    cellsOf({ minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), minZ: Math.min(a.minZ, b.minZ), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY), maxZ: Math.max(a.maxZ, b.maxZ) }, cells);
    s = next;
    path.push({ tick, x: s.x, y: s.y, z: s.z, onGround: s.onGround, status: s.status });
    if (control.phase !== "fall") {
      if (control.phase === "drive") driveTicks++;
      // In the air before it was driven (it slid off while turning): a fall all the same.
      if (s.status === "in_air") control = { phase: "fall", ticks: 0 };
      else if (driveTicks >= maxDrive) return { outcome: "never_fell", driveTicks, landing: { x: s.x, y: s.y, z: s.z }, drop: 0, cells, path, ticks: tick };
      continue;
    }
    if (s.onGround) {
      const speed = Math.hypot(s.vx, s.vz);
      still = speed < 0.003 ? still + 1 : 0;
      if (still >= 3) return { outcome: "landed", driveTicks, landing: { x: s.x, y: s.y, z: s.z }, drop: settledY - s.y, cells, path, ticks: tick };
    }
  }
  return { outcome: "too_long", driveTicks, landing: null, drop: 0, cells, path, ticks: maxTicks };
}
