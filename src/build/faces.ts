import type { Vec3Like } from "../core/worldState";

/** The six faces of a block, as the game names directions. */
export type Face = "up" | "down" | "north" | "south" | "east" | "west";

export const FACES: Face[] = ["down", "up", "north", "south", "west", "east"];
export const HORIZONTAL: Face[] = ["north", "east", "south", "west"];

export const DIRS: Record<Face, Vec3Like> = {
  up: { x: 0, y: 1, z: 0 },
  down: { x: 0, y: -1, z: 0 },
  north: { x: 0, y: 0, z: -1 },
  south: { x: 0, y: 0, z: 1 },
  east: { x: 1, y: 0, z: 0 },
  west: { x: -1, y: 0, z: 0 }
};

export const OPPOSITE: Record<Face, Face> = { up: "down", down: "up", north: "south", south: "north", east: "west", west: "east" };
/** A quarter turn clockwise seen from above (north to east). */
export const CLOCKWISE: Record<Face, Face> = { north: "east", east: "south", south: "west", west: "north", up: "up", down: "down" };

export const isFace = (v: string | undefined): v is Face => v !== undefined && v in DIRS;
export const isHorizontal = (f: Face): boolean => f !== "up" && f !== "down";
export const axisOf = (f: Face): "x" | "y" | "z" => (f === "up" || f === "down" ? "y" : f === "north" || f === "south" ? "z" : "x");

export const plus = (p: Vec3Like, d: Vec3Like): Vec3Like => ({ x: p.x + d.x, y: p.y + d.y, z: p.z + d.z });
export const cellKey = (p: Vec3Like): string => `${p.x},${p.y},${p.z}`;

/**
 * The horizontal direction a look along `v` faces, as the game rounds it (the cardinal nearest),
 * or null when it is too near the line between two to rely on: the bot never stands exactly where
 * it means to, and a facing decided by a hair is not a facing it chose.
 */
export function horizontalOf(v: Vec3Like, margin = 1.2): Face | null {
  const ax = Math.abs(v.x);
  const az = Math.abs(v.z);
  if (ax >= az * margin) return v.x > 0 ? "east" : "west";
  if (az >= ax * margin) return v.z > 0 ? "south" : "north";
  return null;
}

/** The nearest of all six directions to a look along `v` (pistons, barrels), or null when too near two. */
export function nearestOf(v: Vec3Like, margin = 1.2): Face | null {
  const parts: Array<[number, Face]> = [
    [Math.abs(v.x), v.x > 0 ? "east" : "west"],
    [Math.abs(v.y), v.y > 0 ? "up" : "down"],
    [Math.abs(v.z), v.z > 0 ? "south" : "north"]
  ];
  parts.sort((a, b) => b[0] - a[0]);
  return parts[0][0] >= parts[1][0] * margin ? parts[0][1] : null;
}

/** The game's yaw of a look along `v`: 0 faces south (+z), 90 west, 180 north, 270 east. */
export function yawOf(v: Vec3Like): number {
  const deg = (Math.atan2(-v.x, v.z) * 180) / Math.PI;
  return (deg + 360) % 360;
}

/**
 * A standing sign's, banner's or head's rotation (0 to 15) for a player of that yaw, as the game
 * reckons it (16 steps to a turn, the sign facing the player); null when the yaw is within `marginDeg`
 * of the line between two rotations.
 */
export function rotationOf(yaw: number, marginDeg = 3): number | null {
  const raw = ((180 + yaw) * 16) / 360 + 0.5;
  const frac = raw - Math.floor(raw);
  const step = 360 / 16;
  if (frac * step < marginDeg || (1 - frac) * step < marginDeg) return null;
  return ((Math.floor(raw) % 16) + 16) % 16;
}
