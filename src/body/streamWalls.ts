// Round 22e11 (docs/phases/22e11.md; 22e10's open point 1, taken with its recommendation by the owner's standing word): the walls'
// start in a cave's flowing water. 22e8's group drill on z19c-s3's recorded cave (caveDigIn19c.itest.ts) died three times in walls
// begun in the shallow stream that runs south along the cave's east wall: its last cell (-8591, 31, -19200) is running water of
// level 7, the client's push there south-east (lavaFlow.ts waterFlow), the east wall holding the body at x -8590.3, the cell south
// of it dry. B14 took 4.2 s from the break-off to the plan, C9 1.8 s, the review's rep 3 2.75 s on its second start. bunker's start
// walks to the middle of its cell (5l's, up to two rounds of 1.2 s) and, where the body is over the cell's edge after that, sneaks
// there once more (22e3's toNookMiddle); in the stream neither holds: the body ran past the middle and back, the shield faced the
// walk (22e10's forced onset c9: 8 arrows before the plan on the line, all from behind with the shield up), and the plan came round
// a cell the bot had already left ("to the middle at a sneak before the walls: 0.48 off it, then 1.74"). The coordinator's review of
// 22e10 (its `group` rep 4) began noWayEnd's walls so too: 2.8 s to the plan, the plan round the water cell with the bot in the dry
// cell south of it, and the zombie came back to the still open walls.
// So (`streamWallsKnobs.on`, STREAMWALLS22E11=off the line), where bunker's walls begin in flowing water over a floor:
// - no walk to the middle and no sneak;
// - the walls planned round the cell the bot stands in; a body at or over the downstream edge of its cell (its box within
//   STREAM_EDGE_GAP of the next cell the current carries it into, or in it) is let go on into that cell first, the shield up toward
//   the shooters, STREAM_SETTLE_MS at most, so that the plan is round the cell it comes to and not one it is leaving;
// - the downstream side's feet cell (a base under it first) placed first, so the current then holds the body against it inside
//   its cell, as the east wall holds it at x -8590.3; then the walls' own order (the sides toward the shooters first). Not a cell a
//   mob holds: that one keeps its turn (22e10's order);
// - the shield toward the shooters meanwhile: bunker's raise, which no walk turns away now.
// Out of the water again after the settle (the stream's last cell into a dry one), the start is the line's (the walk on dry ground).
// The drill's first form (only the start's rules above; caveDigIn19c's `s11fix`, c9 reps 1 and 3) lost the cell twice all the same:
// the downstream block's click waited for a shot to pass (bunker's letShotPass, 1.5 s while a skeleton at 0.5 held its bow drawn)
// or was refused for a skeleton's box at the cell's edge, the current carried the body into the dry cell south meanwhile, and the
// walls went on round the empty water cell (8v5's knock step never answered: pressed against the east rock the body stood 0.2 off
// the middle, a hair over KNOCK_OFF, so it never counted as centred). So, in the walls begun in flowing water:
// - the downstream side's base and feet cells (isDownstreamCell) are clicked without the wait for a shot to pass (as 10e's walls
//   among many blazes): the shield is down for the click alone;
// - a body carried by the current into the cell beside is followed: the walls planned anew round the cell it is in now (8v5's
//   `anew`, knockStepOf), no step back against the current; on dry ground from there 8v5's own answer.
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { boxPush, type Lookup } from "./lavaFlow";
import { KNOCK_OFF } from "./walls";

export type { Lookup };

/** 22e11's switch (caveDigIn19c.itest.ts's arms `s11line`/`s11fix`): on by default; STREAMWALLS22E11=off, the line. */
export const streamWallsKnobs = {
  on: (process.env.STREAMWALLS22E11 ?? "on").trim().toLowerCase() !== "off"
};

/** The current's push (lavaFlow.ts boxPush, a unit vector) at least this much across: flowing water that carries the body. */
export const STREAM_ACROSS = 0.5;
/** A side is downstream where the push's unit vector has at least this share toward it. */
export const DOWNSTREAM_SHARE = 0.3;
/** The box's leading edge this near the downstream edge of its cell (blocks), or past it: carried into the next cell first. */
export const STREAM_EDGE_GAP = 0.15;
/** The wait for the current to carry the body on into the next cell, at most (ms; it drifts about a block a second there). */
export const STREAM_SETTLE_MS = 1000;

/** The push across, as x and z of the unit vector. */
export interface Push {
  x: number;
  z: number;
}
/** A full block at (x, y, z). */
export type Solid = (x: number, y: number, z: number) => boolean;

/**
 * 22e11 (pure): the current's push across on a box at `pos` that stands over a floor (a full block under its feet cell: shallow
 * water), or null: out of water, still or falling water, swimming over no floor, the knob off.
 */
export function streamPushAt(lookup: Lookup, pos: Vec3Like, knob = streamWallsKnobs.on): Push | null {
  if (!knob) return null;
  const p = boxPush(lookup, pos);
  if (Math.hypot(p.x, p.z) < STREAM_ACROSS) return null;
  const under = lookup(new Vec3(Math.floor(pos.x), Math.floor(pos.y) - 1, Math.floor(pos.z)));
  if (under?.boundingBox !== "block") return null;
  return { x: p.x, z: p.z };
}

/** The sides the push carries the body toward (a share of DOWNSTREAM_SHARE or more), the larger share first. */
function downstreamOf(push: Push): Array<[number, number]> {
  const out: Array<[number, number, number]> = [];
  if (Math.abs(push.x) >= DOWNSTREAM_SHARE) out.push([Math.sign(push.x), 0, Math.abs(push.x)]);
  if (Math.abs(push.z) >= DOWNSTREAM_SHARE) out.push([0, Math.sign(push.z), Math.abs(push.z)]);
  return out.sort((a, b) => b[2] - a[2]).map(([dx, dz]) => [dx, dz]);
}

/**
 * The way out of the cell to the side (dx, dz) shut for the box at `pos` (0.6 wide, as lavaFlow.ts boxWater shrinks it): a full
 * block at the feet's or the head's height beside any of the rows (or columns) the box covers. A body across two rows is held by
 * the block of either (the cave's stream: its box half in the water cell, whose east is the rock, half in the dry one beside it).
 */
function boxShut(solid: Solid, pos: Vec3Like, dx: number, dz: number): boolean {
  const y = Math.floor(pos.y);
  if (dx !== 0) {
    const x = Math.floor(pos.x) + dx;
    for (let z = Math.floor(pos.z - 0.299); z <= Math.floor(pos.z + 0.299); z++) if (solid(x, y, z) || solid(x, y + 1, z)) return true;
    return false;
  }
  const z = Math.floor(pos.z) + dz;
  for (let x = Math.floor(pos.x - 0.299); x <= Math.floor(pos.x + 0.299); x++) if (solid(x, y, z) || solid(x, y + 1, z)) return true;
  return false;
}

/**
 * 22e11 (pure): the side of the cell the body at `pos` stands in whose feet cell is placed first in flowing water: the first
 * downstream side (the larger share first) that the body could be carried out through (boxShut: a full block at the feet's or the
 * head's height beside it holds it already, as the cave's east wall); null when none is.
 */
export function downstreamSide(push: Push, pos: Vec3Like, solid: Solid): [number, number] | null {
  for (const [dx, dz] of downstreamOf(push)) if (!boxShut(solid, pos, dx, dz)) return [dx, dz];
  return null;
}

/**
 * 22e11 (pure): whether the body at `pos` is at or over the downstream edge of the cell it stands in: along a downstream side it
 * could be carried out through (boxShut), its box's leading edge within STREAM_EDGE_GAP of the cell's edge or past it (the middle
 * more than KNOCK_OFF less the gap off toward it). A block there would be refused as its own body's, or go in as it crosses.
 */
export function atDownstreamEdge(push: Push, pos: Vec3Like, solid: Solid): boolean {
  const feet = { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) };
  for (const [dx, dz] of downstreamOf(push)) {
    if (boxShut(solid, pos, dx, dz)) continue;
    const along = dx !== 0 ? (pos.x - (feet.x + 0.5)) * dx : (pos.z - (feet.z + 0.5)) * dz;
    if (along > KNOCK_OFF - STREAM_EDGE_GAP) return true;
  }
  return false;
}

/**
 * 22e11 (pure): whether `cell` is the downstream side's base or feet cell of the walls round `feet` (`side` from downstreamSide):
 * the block that holds the body in its cell against the current, clicked without the wait for a shot to pass.
 */
export function isDownstreamCell(feet: Vec3Like, side: [number, number] | null, cell: Vec3Like): boolean {
  return side !== null && cell.x === feet.x + side[0] && cell.z === feet.z + side[1] && cell.y <= feet.y && cell.y >= feet.y - 1;
}

/** 22e11: a side's name as the walls say it. */
export function sideName(dx: number, dz: number): string {
  return dx > 0 ? "east" : dx < 0 ? "west" : dz > 0 ? "south" : "north";
}
