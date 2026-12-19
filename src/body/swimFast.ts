// Round swim1 (docs/phases/swim1.md): across water the bot swims as a player does. The owner's word of 2026-12-08: "often,
// when he wants to get somewhere across the water, he does not swim at all but moves on very slowly at the water's surface
// ... he practically cannot flee once he is in the water, because he is so slow".
//
// What the line did (swim1.itest.ts, the base 7f651a3b, six reps each, no reflex, no air lost): every way across open water
// was floated at the surface, forward and jump held, never in the swimming pose (0.0 s, the server's pose too):
//   - the pathfinder's ways (goTo to a block): 2.2 to 2.4 b/s in water, the feet bobbing a whole block (the plugin holds
//     jump in water and sprints in each hop's air), river 12 in 6.2 s, sea 30 in 18 to 19 s;
//   - the swim's own way across (goTo by column from 8 of water on, swimAcross's legs of 20 with a breath before each):
//     1.7 to 1.8 b/s, sea 30 in 18 s;
// a player sprint-swims there at 3.9 b/s (4o measured it: SPRINT_SWIM).
//
// Two things kept the pose away. Nothing asked for it on those ways (the pathfinder lets go of the sprint in water; the
// swim's surface steering holds jump); and the body could not hold it at the surface: underwater.ts enableSwimming ended
// the pose when prismarine-physics' box (1.8 high, its water box from 0.4 over the feet) left the water, at the feet 0.6
// over the top cell's floor, where the game keeps it while the pose's own box (0.6 high) is in water, to 0.89, the eyes
// (0.4 over the feet) out of the water from 0.6 on. So a swimmer can lie at the surface, its eyes out, and swim at the full
// speed with the full air: a sprinting swimmer in water feels no pull down, and with its look level its speed up or down
// goes to nothing (the game's movement step).
//
// The rules here (pure; the body's halves: underwater.ts enableSwimming, swimStroke.ts):
//   - the pose's water: the game's test of the pose's box (poseInWater);
//   - where the stroke may swim: still water open to the sky, two deep where it begins (surfaceOver);
//   - the stroke's keys: from the surface, shift down until the eyes are under, then sprint: the pose; in the pose, the
//     look up until the feet are in the band just under the top (the eyes out), level there (strokeKeys);
//   - how far a way runs on through such water from the body (waterStretch): the stroke begins with STROKE_FROM left and
//     lets go STROKE_EXIT before the stretch's end (the plugin's own float and jump take the body out onto the bank).
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { holdsWater, waterTop } from "./breathing";
import { runningWater } from "./surfaceWalk";

/** Round swim1's switches; all off is the line. */
export const swimFastKnobs = {
  /** enableSwimming keeps the pose while the pose's box is in water (the game's rule): the swimmer can lie at the surface. */
  pose: true,
  /** The pathfinder's ways across open water are swum (the stroke: swimStroke.ts) instead of floated with jump held. */
  walks: true,
  /** The swim's own way at the surface (swim.ts: its steering, swimAcross, the flight's legs) swims with the stroke. */
  ownSwim: true,
  /** swimAcross waits for a breath before a leg only when the air is low, not for a full one before each. */
  breath: true,
  /** No stroke toward a drowned close ahead (drownedAhead): the line's speed there. */
  drowned: true,
  /** The server's end of the sprint (a sprint stroke at a mob) ends the stroke's sprint and pose as the game's client (sprintEnded). */
  hitEnds: true
};

type BlockAt = (p: Vec3) => Block | null;

/** The game's swimming pose: 0.6 wide and high; its box deflated by 0.001 for the fluid's test (the game's fluid step). */
const HALF_WIDTH = 0.3;
export const POSE_HEIGHT = 0.6;
const DEFLATE = 0.001;

/**
 * Whether the swimming pose's box at `feet` is in water as the game counts it: a cell of water in the box whose fluid's top
 * (waterTop: a full block under water, else its height) reaches the box's floor. The game's in-water test for a swimmer,
 * which keeps its pose to 0.89 over a source's floor, where prismarine-physics' box is out at 0.6.
 */
export function poseInWater(blockAt: BlockAt, feet: Vec3Like): boolean {
  const y0 = feet.y + DEFLATE;
  const y1 = feet.y + POSE_HEIGHT - DEFLATE;
  for (let x = Math.floor(feet.x - HALF_WIDTH + DEFLATE); x <= Math.floor(feet.x + HALF_WIDTH - DEFLATE); x++) {
    for (let z = Math.floor(feet.z - HALF_WIDTH + DEFLATE); z <= Math.floor(feet.z + HALF_WIDTH - DEFLATE); z++) {
      for (let y = Math.floor(y0); y <= Math.floor(y1); y++) {
        const top = waterTop(blockAt, new Vec3(x, y, z));
        if (top !== null && top >= y0) return true;
      }
    }
  }
  return false;
}

/** A cell the body passes through: no collision box (water, a plant in it, air). */
function open(block: Block | null): boolean {
  return !!block && block.boundingBox !== "block";
}

/** At most this far over the feet is the column's top looked for. */
const SURFACE_WITHIN = 3;

export interface Surface {
  /** The top water cell's y. */
  cell: number;
  /** The water's top there (the cell's y and 8/9 for a source). */
  top: number;
}

/**
 * The open surface over the feet (pure): the column's water from the feet's cell up to its top cell (within 3) is still
 * (no flowing or falling water, no bubble column) and has no collision box, and the two cells over the top are open air (no
 * ceiling to lie under, room for the head). Null anywhere else: water under a roof (a flooded cave or tunnel, 4o's swim
 * under a ceiling stays the line's), a stream's current, a bubble column's pull, no water at the feet.
 */
export function surfaceOver(blockAt: BlockAt, feet: Vec3Like): Surface | null {
  const x = Math.floor(feet.x);
  const z = Math.floor(feet.z);
  let y = Math.floor(feet.y);
  const at = (yy: number): Block | null => blockAt(new Vec3(x, yy, z));
  const still = (b: Block | null): boolean => holdsWater(b) && !runningWater(b) && b?.name !== "bubble_column" && open(b);
  if (!still(at(y))) return null;
  while (holdsWater(at(y + 1))) {
    if (y + 1 - Math.floor(feet.y) > SURFACE_WITHIN || !still(at(y + 1))) return null;
    y++;
  }
  for (const yy of [y + 1, y + 2]) {
    const b = at(yy);
    if (!open(b) || holdsWater(b)) return null;
  }
  const top = waterTop(blockAt, new Vec3(x, y, z));
  return top === null ? null : { cell: y, top };
}

/** Whether the stroke can dive here: the surface's cell and the one under it are water with no box (a pool one deep has no room). */
export function deepEnough(blockAt: BlockAt, feet: Vec3Like, surface: Surface): boolean {
  const under = blockAt(new Vec3(Math.floor(feet.x), surface.cell - 1, Math.floor(feet.z)));
  return holdsWater(under) && open(under);
}

/**
 * The dive: shift held while the feet and the way the momentum still carries them down (SINK_AHEAD times the speed: the
 * water's drag 0.8 leaves 4 ticks' worth) are less than DIVE_DEPTH under the water's top; the eyes (1.5 over the feet as the
 * game probes them) go under on the way. Measured on the server (swim1.itest, river-12's first fix arm): a fixed depth for
 * the shift (1.1 under the top) took a body that ran off the bank into the water, already sinking at 0.29 a tick, 1.19 under
 * the top cell's floor, out of the pathfinder's reach of its node (within 1 of its height), which turned it back.
 */
export const DIVE_DEPTH = 1.65;
export const SINK_AHEAD = 4;
/** In the pose: the look up until the feet are this far under the top, level from there, a little down over BAND_HIGH. */
export const BAND_LOW = 0.25;
export const BAND_HIGH = 0.06;
/** The look's pitch (radians, up positive as mineflayer has it): up from deep, a little down over the band. */
export const PITCH_UP = 0.8;
export const PITCH_DOWN = -0.15;

export interface StrokeState {
  /** The body is in the swimming pose (enableSwimming's). */
  swimming: boolean;
  feetY: number;
  /** The body's speed up (+) or down (-), blocks a tick. */
  vy: number;
  /** The water's top over the feet (surfaceOver). */
  top: number;
  /** The eyes under water standing (the game's test at 1.62: sprinting then begins the pose). */
  eyesUnder: boolean;
}

export interface StrokeKeys {
  sprint: boolean;
  sneak: boolean;
  /** The look's pitch the stroke holds (the yaw is the steering's). */
  pitch: number;
}

/**
 * The stroke's keys (pure), forward held by the steering and jump let go. Not yet in the pose: shift down from the top (the
 * game's client swims down with shift) until the momentum carries the feet DIVE_DEPTH under the top, the sprint once the
 * eyes are under (the pose begins).
 * In the pose: the look up from deep, level in the band (the feet BAND_LOW to BAND_HIGH under the top: the eyes out), a
 * little down over it, so that the body lies at the surface at the full speed.
 */
export function strokeKeys(s: StrokeState): StrokeKeys {
  if (!s.swimming) {
    if (s.eyesUnder) return { sprint: true, sneak: false, pitch: 0 };
    return { sprint: false, sneak: s.feetY + SINK_AHEAD * Math.min(0, s.vy) > s.top - DIVE_DEPTH, pitch: 0 };
  }
  const pitch = s.feetY < s.top - BAND_LOW ? PITCH_UP : s.feetY > s.top - BAND_HIGH ? PITCH_DOWN : 0;
  return { sprint: true, sneak: false, pitch };
}

/**
 * The dive's shift waits while the server may still hold the body on the bank (pure; the stroke's caller asks it of the last
 * tick's place, the one the server has when the shift comes: mineflayer sends the key at once and the tick's position after
 * the listeners). The game backs a shifted body off an edge (its rule for sneaking at an edge: shift held and the body on the ground,
 * or less than the step height 0.6 over a block under its box) on the server's side too: swim1's fix6 arm, river-7, a
 * correction ("moved wrongly" in the server's log) in 2 of 6 reps, the shift sent in the first tick off the bank and the body
 * put back on it; none in the reps whose shift came a tick later.
 */
export const STEP_HEIGHT = 0.6;
export function boxOverGround(blockAt: BlockAt, feet: Vec3Like, onGround: boolean): boolean {
  if (onGround) return true;
  const low = feet.y - STEP_HEIGHT;
  for (const dx of [-0.299, 0.299]) {
    for (const dz of [-0.299, 0.299]) {
      for (let y = Math.floor(low); y <= Math.floor(feet.y - 1e-3); y++) {
        const b = blockAt(new Vec3(Math.floor(feet.x + dx), y, Math.floor(feet.z + dz)));
        if (b?.boundingBox === "block" && y + 1 > low && y + 1 <= feet.y + 1e-3) return true;
      }
    }
  }
  return false;
}

/** The stroke begins with this much of the way's open water left, and lets go this far before its end. */
export const STROKE_FROM = 4;
export const STROKE_EXIT = 1.5;

/**
 * No stroke toward a drowned close ahead (swimFastKnobs.drowned, pure): one within DROWNED_AHEAD of the feet and in front of
 * them (within 60 degrees of the look's yaw across). drw1's drill (open1night: a drowned at the bot, come up between it and
 * the near shore; the flight swims to that shore past it and strikes it on the cooldown) with the stroke: a blow in the water
 * in 4 of 7 reps, none in 9 on the line. The flight's strokes push the drowned on along the look, ahead of the bot; at the
 * stroke's 3.9 b/s the body caught up with it before the sword's cooldown had run and swam into its reach (the third
 * stroke's push, 0.39 a tick, spent in a second while the bot made 3.9 b/s; the blow 0.4 s later); at the line's 2 b/s the
 * pushed drowned kept ahead of it until the next stroke. A drowned behind (the flight from it) or beside the way does not
 * hold the stroke back.
 */
export const DROWNED_AHEAD = 5;

/** The sprinting bit of an entity's shared flags (data 0: on fire 0x01, crouching 0x02, sprinting 0x08, swimming 0x10). */
export const SPRINT_FLAG = 0x08;

/**
 * Whether the server ended the bot's sprint (pure): its shared flags came with the sprinting bit off after a packet with it on
 * (swimFastKnobs.hitEnds). The game's client predicts its own hit (it runs the attack itself as well), and a hit
 * at full strength while sprinting (the knockback's sprint bonus) sets the sprint off on both sides; mineflayer keeps its key,
 * so the server had the bot standing in the water while it swam on at 3.9 b/s (drw1's drill, the packets of a scratch rep: the
 * server's pose 3 to 0 at the second stroke and no sprint sent again until on land). A stale packet with the bit off after
 * one with it off is no end.
 */
export function sprintEnded(was: boolean | undefined, flags: number): boolean {
  return was === true && (flags & SPRINT_FLAG) === 0;
}

export function drownedAhead(feet: Vec3Like, yaw: number, drowned: ReadonlyArray<Vec3Like>, within = DROWNED_AHEAD): boolean {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  for (const d of drowned) {
    const dx = d.x - feet.x;
    const dz = d.z - feet.z;
    const across = Math.hypot(dx, dz);
    if (Math.hypot(across, d.y - feet.y) > within) continue;
    if (across < 0.3 || (dx * fx + dz * fz) / across >= 0.5) return true;
  }
  return false;
}
/**
 * The air under which the swim's own breath stops (swimAcross before a leg, goUnderWater before a swim from the surface) still
 * wait while the stroke holds (swimFastKnobs.breath): its eyes are out in the band and the air comes back as it swims (4 a
 * tick of 300); the line waited for 19 of 20 with jump held. 10 is 7.5 s under water.
 */
export const BREATH_LOW = 10;

type PathPoint = { x: number; y: number; z: number };

export interface Stretch {
  /** The way's length through open water from the body to the stretch's last node (horizontal). */
  left: number;
  /** The nodes of the stretch, from the next. */
  nodes: number;
  /** The stretch runs to the path's end (no bank or node under water after it in this path). */
  toEnd: boolean;
}

/**
 * How far the way runs on at the surface of open water from the body (pure): the body's own column and the path's nodes
 * from the next, each a node whose cell is the top of open water (surfaceOver's cell: the plugin's float cell, 8k); the
 * stretch ends at the first that is not (the bank, a node under water, a step), or with the path. Null when the body's
 * column is not such water or the next node is not.
 */
export function waterStretch(blockAt: BlockAt, feet: Vec3Like, path: readonly PathPoint[]): Stretch | null {
  const atSurface = (p: Vec3Like): boolean => {
    const s = surfaceOver(blockAt, p);
    return s !== null && s.cell === Math.floor(p.y + 0.01);
  };
  if (!surfaceOver(blockAt, feet)) return null;
  let left = 0;
  let from: Vec3Like = feet;
  let nodes = 0;
  for (const n of path) {
    if (!atSurface(n)) break;
    left += Math.hypot(n.x - from.x, n.z - from.z);
    from = n;
    nodes++;
  }
  return nodes === 0 ? null : { left, nodes, toEnd: nodes === path.length };
}

/**
 * A node of the plugin's path the swimmer has gone past (pure): the body beyond it on the way to the next node (the body's
 * place across, measured along the line from the node to the next, past the node and not past the next by half a block),
 * within 0.6 of that line, its height within 1.5 under and 2 over the body's feet. The plugin counts a node reached only
 * within 0.35 across and 1 of its height, and when it plans again (its way in water is a partial plan, made anew each tick)
 * it starts the way at the node nearest the body unless the body is between it and the next by its rule in three
 * dimensions: a body under the surface after a steep entry, or one just past the node, was turned back to it for up to a
 * second (swim1.itest collect, the second and third fix arms: the way's full plan came with the body 0.47 past its first
 * node and 0.91 under it).
 */
export function passedNode(feet: Vec3Like, node: PathPoint, next: PathPoint): boolean {
  const dx = next.x - node.x;
  const dz = next.z - node.z;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-6) return false;
  const px = feet.x - node.x;
  const pz = feet.z - node.z;
  const t = (px * dx + pz * dz) / len2;
  const lateral = Math.abs(px * dz - pz * dx) / Math.sqrt(len2);
  const over = node.y - feet.y;
  return t > 0 && t < 1 + 0.5 / Math.sqrt(len2) && lateral <= 0.6 && over > -1.5 && over < 2;
}

/**
 * The swim's own plan (swim.ts planSwim) at the surface (pure): its cells are the feet's cells of a body afloat with the eyes
 * out (eyesWet false): the top cell of the water itself, or the one under it (the head's cell the top), or, in a plan begun
 * on land (the bank level with the water: swim1.itest sea-12-xz, the stroke never began), the air cell over the top cell.
 * The stretch of cells from `from` on that are so, as waterStretch counts it, by the surface cell over or under each.
 */
export function swimCellsStretch(blockAt: BlockAt, feet: Vec3Like, cells: readonly PathPoint[], from: number): Stretch | null {
  const points: PathPoint[] = [];
  for (let k = from; k < cells.length; k++) {
    const c = cells[k];
    const at = { x: c.x + 0.5, y: c.y, z: c.z + 0.5 };
    const s = surfaceOver(blockAt, at) ?? surfaceOver(blockAt, { ...at, y: c.y - 1 });
    // Not at the surface: a point under water, which ends the stretch there.
    points.push(s && s.cell >= c.y - 1 && s.cell <= c.y + 1 ? { ...at, y: s.cell } : { ...at, y: c.y - SURFACE_WITHIN - 2 });
  }
  return waterStretch(blockAt, feet, points);
}

/**
 * A cell of the swim's own plan reached (pure): within 0.6 across and, by the feet's height, within 0.7 of it as the line
 * counts (followSwim); with the stroke on, the feet anywhere from 1.2 under the cell's floor to 2 over it (the plan's surface
 * cells are the top cell or the one under it; the pose lies with the feet 0.6 to 0.89 over the top cell's floor, a dive
 * takes them to 0.9 under it).
 */
export function swimCellReached(cell: PathPoint, feet: Vec3Like, stroking: boolean): boolean {
  if (Math.hypot(cell.x + 0.5 - feet.x, cell.z + 0.5 - feet.z) >= 0.6) return false;
  return stroking ? feet.y > cell.y - 1.2 && feet.y < cell.y + 2 : Math.abs(cell.y - feet.y) < 0.7;
}

/** The push a tick in water (the game's 0.02, the input's 0.98); prismarine-physics' in the air (0.02, sprinting 0.026). */
const WATER_PUSH = 0.02;
const AIR_PUSH = 0.02;
const AIR_SPRINT_PUSH = 0.026;

export interface TickStart {
  vel: Vec3Like;
  /** mineflayer's yaw (forward is (-sin yaw, -cos yaw)). */
  yaw: number;
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  sneak: boolean;
  jump: boolean;
  sprint: boolean;
}

/** The push of the keys at `multiplier` across (prismarine-physics' applyHeading, the same frame; shift a third; MIT, THIRD_PARTY_NOTICES.md). */
export function headingPush(start: TickStart, multiplier: number): { x: number; z: number } {
  let strafe = ((start.right ? 1 : 0) - (start.left ? 1 : 0)) * 0.98;
  let forward = ((start.forward ? 1 : 0) - (start.back ? 1 : 0)) * 0.98;
  if (start.sneak) {
    strafe *= 0.3;
    forward *= 0.3;
  }
  const speed = Math.hypot(strafe, forward);
  if (speed < 0.01) return { x: 0, z: 0 };
  const k = multiplier / Math.max(speed, 1);
  const s = strafe * k;
  const f = forward * k;
  const yaw = Math.PI - start.yaw;
  return { x: -(s * Math.cos(yaw) + f * Math.sin(yaw)), z: f * Math.cos(yaw) - s * Math.sin(yaw) };
}

/**
 * The velocity after a tick that prismarine-physics moved in the air but the game in water (pure): the swimmer's pose box
 * was in water at the tick's start while the physics' box was not (the feet 0.6 to 0.89 over a source's floor). The game's
 * movement in water for a sprinting player: the push (0.02 by the input) and the jump's 0.04 on the tick's start velocity, then
 * the drag 0.9 across and 0.8 up and down, no pull down.
 */
export function waterTickVelocity(start: TickStart): { x: number; y: number; z: number } {
  const a = headingPush(start, WATER_PUSH);
  return {
    x: (start.vel.x + a.x) * 0.9,
    y: (start.vel.y + (start.jump ? 0.04 : 0)) * 0.8,
    z: (start.vel.z + a.z) * 0.9
  };
}

/**
 * What the physics' air push put on that tick's move beyond the water's (pure): its move was the start velocity and the
 * air's push (0.026 sprinting), the game's the start velocity and the water's (0.02); taken back where the move was free
 * (the axis' move as the physics made it unclipped), so the body goes as fast as the game's swimmer (3.9 b/s), not 3 %
 * over it. The vertical move is the start velocity's both ways.
 */
export function airPushOver(start: TickStart & { pos: Vec3Like }, end: Vec3Like): { x: number; z: number } {
  const air = headingPush(start, start.sprint ? AIR_SPRINT_PUSH : AIR_PUSH);
  const water = headingPush(start, WATER_PUSH);
  const free = (moved: number, v: number, push: number): boolean => Math.abs(moved - (v + push)) < 1e-6;
  return {
    x: free(end.x - start.pos.x, start.vel.x, air.x) ? air.x - water.x : 0,
    z: free(end.z - start.pos.z, start.vel.z, air.z) ? air.z - water.z : 0
  };
}
