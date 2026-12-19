// clean1: written anew from a description of its behaviour (docs/phases/clean1.md).
//
// A small, pure model of how a box the size of a player moves among full cubes in one game tick:
// how far a move gets before the box would enter a cube, one axis after the other; how the box
// rises onto a block when its horizontal move is blocked; and one tick of walking (the push of the
// input, the move with its collisions, what is kept of the velocity, gravity and the slowing down).
// The world is a callback that says, for an integer cell, whether a full cube fills it.
//
// Why exactly this: the tests take it as their reference for movement on full blocks. Unit tests
// hold the body's own walking physics against it on a run over a hole one block wide, and a server
// test predicts with it whether a pushed body ends up across such a hole or in it, and compares
// that with what a game server does. Near a boundary (a box exactly at a face, a block exactly at
// the step height) one rounding flips the outcome, so every number here is exact, not close: the
// float32 rounding points, the tolerances 1e-7 and 1e-5, the velocity cut at 0.003, which
// comparisons are strict, the order of the axes and which candidate height wins. Only tests import
// it; nothing that runs in play does.

/** The world: whether a full cube fills the cell (x, y, z). Only the answer's truth is read. */
export type Solid = (x: number, y: number, z: number) => boolean;

/** An axis-aligned box by its six faces. */
export interface Box {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export type V3 = { x: number; y: number; z: number };
type Axis = "x" | "y" | "z";

/** Half the width of the body's box. */
export const HALF_WIDTH = 0.3;
/** The height of the body's box. */
export const HEIGHT = 1.8;
/** The highest edge the body walks up onto without a jump: a float32 value. */
export const STEP = Math.fround(0.6);

/** Faces nearer than this touch, and a displacement smaller than this is none. */
const TOUCH = 1e-7;
/** How far under its feet a body that did not land feels for ground when it tries a step. */
const FEEL_BELOW = 1e-5;
/** A tick counts a horizontal move as made when it missed the wanted one by less than this. */
const MADE = 1e-5;
/** A velocity component smaller than this is dropped at the start of a tick. */
const VELOCITY_CUT = 0.003;
/** Taken off the vertical velocity in every tick. */
const GRAVITY = 0.08;
/** f32(0.98): the vertical drag of a tick, and the factor on the walk's push. */
const F98 = Math.fround(0.98);
/** What a tick keeps of the horizontal velocity: on the ground f32(f32(0.6) * 0.91), in the air f32(0.91). */
const KEEP_ON_GROUND = Math.fround(Math.fround(0.6) * 0.91);
const KEEP_IN_AIR = Math.fround(0.91);
/** The walk's push in a tick: a float32 rate for each case times F98, the product in double. */
const PUSH_GROUND_WALK = F98 * Math.fround(0.1);
const PUSH_GROUND_SPRINT = F98 * Math.fround(0.13);
const PUSH_AIR_WALK = F98 * Math.fround(0.02);
const PUSH_AIR_SPRINT = F98 * Math.fround(0.025999999);

/** The two axes across a move along an axis. */
const ACROSS: Record<Axis, readonly [Axis, Axis]> = { x: ["y", "z"], y: ["x", "z"], z: ["x", "y"] };
/** The order a move takes its axes in: y first, then the larger of x and z (x on a tie). */
const X_FIRST: readonly Axis[] = ["y", "x", "z"];
const Z_FIRST: readonly Axis[] = ["y", "z", "x"];

function low(b: Box, a: Axis): number {
  return a === "x" ? b.minX : a === "y" ? b.minY : b.minZ;
}

function high(b: Box, a: Axis): number {
  return a === "x" ? b.maxX : a === "y" ? b.maxY : b.maxZ;
}

/** A new box: every face of b plus the matching component, one addition each, also of +0. */
function shifted(b: Box, tx: number, ty: number, tz: number): Box {
  return {
    minX: b.minX + tx,
    minY: b.minY + ty,
    minZ: b.minZ + tz,
    maxX: b.maxX + tx,
    maxY: b.maxY + ty,
    maxZ: b.maxZ + tz,
  };
}

/** A new box: b grown toward t, on each axis only the face on t's side moved (none for 0 or NaN). */
function grown(b: Box, tx: number, ty: number, tz: number): Box {
  let { minX, minY, minZ, maxX, maxY, maxZ } = b;
  if (tx < 0) minX = minX + tx;
  else if (tx > 0) maxX = maxX + tx;
  if (ty < 0) minY = minY + ty;
  else if (ty > 0) maxY = maxY + ty;
  if (tz < 0) minZ = minZ + tz;
  else if (tz > 0) maxZ = maxZ + tz;
  return { minX, minY, minZ, maxX, maxY, maxZ };
}

/** The box of a body whose feet stand at p. */
export function boxAt(p: V3): Box {
  return {
    minX: p.x - HALF_WIDTH,
    minY: p.y,
    minZ: p.z - HALF_WIDTH,
    maxX: p.x + HALF_WIDTH,
    maxY: p.y + HEIGHT,
    maxZ: p.z + HALF_WIDTH,
  };
}

/**
 * The full cubes that share room with b. Every cell from one layer below the box's lowest cell to
 * one above its highest (the faces widened by 1e-7 before the floor) is asked once, x outermost
 * and z innermost; a solid one is kept when its cube overlaps the box itself strictly on all three
 * axes, so a cube that only touches is not kept.
 */
export function cellsIn(solid: Solid, b: Box): Box[] {
  const { minX, minY, minZ, maxX, maxY, maxZ } = b;
  const x0 = Math.floor(minX - TOUCH) - 1;
  const x1 = Math.floor(maxX + TOUCH) + 1;
  const y0 = Math.floor(minY - TOUCH) - 1;
  const y1 = Math.floor(maxY + TOUCH) + 1;
  const z0 = Math.floor(minZ - TOUCH) - 1;
  const z1 = Math.floor(maxZ + TOUCH) + 1;
  const cubes: Box[] = [];
  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        if (!solid(x, y, z)) continue;
        if (x + 1 > minX && x < maxX && y + 1 > minY && y < maxY && z + 1 > minZ && z < maxZ) {
          cubes.push({ minX: x, minY: y, minZ: z, maxX: x + 1, maxY: y + 1, maxZ: z + 1 });
        }
      }
    }
  }
  return cubes;
}

/**
 * How much of the displacement d along the axis box b can make before it would enter one of the
 * shapes. A shape counts when it reaches more than 1e-7 into the box across the move; a face up to
 * 1e-7 inside the box still stops it. Before each shape a displacement under 1e-7 ends it as +0.
 */
export function collideAxis(axis: Axis, b: Box, shapes: readonly Box[], d: number): number {
  const [p, q] = ACROSS[axis];
  const pLow = low(b, p) + TOUCH;
  const pHigh = high(b, p) - TOUCH;
  const qLow = low(b, q) + TOUCH;
  const qHigh = high(b, q) - TOUCH;
  const front = high(b, axis);
  const back = low(b, axis);
  let t = d;
  for (let i = 0; i < shapes.length; i++) {
    if (Math.abs(t) < TOUCH) return 0;
    const s = shapes[i];
    if (!(high(s, p) > pLow && low(s, p) < pHigh && high(s, q) > qLow && low(s, q) < qHigh)) continue;
    if (t > 0) {
      const gap = low(s, axis) - front;
      if (gap >= -TOUCH) t = Math.min(t, gap);
    } else {
      const gap = high(s, axis) - back;
      if (gap <= TOUCH) t = Math.max(t, gap);
    }
  }
  return t;
}

/**
 * The move m of box b against the shapes, one axis after the other: y, then the larger of x and z
 * (x on a tie), each from where the axes before it left the box. A zero component is not moved.
 * With no shapes the move is a copy of m.
 */
export function collideMove(m: V3, b: Box, shapes: readonly Box[]): V3 {
  if (shapes.length === 0) return { ...m };
  const made: V3 = { x: 0, y: 0, z: 0 };
  const order = Math.abs(m.x) < Math.abs(m.z) ? Z_FIRST : X_FIRST;
  for (const a of order) {
    const want = m[a];
    if (want === 0) continue;
    made[a] = collideAxis(a, shifted(b, made.x, made.y, made.z), shapes, want);
  }
  return made;
}

/**
 * The heights over the box's feet to try for a step up, in ascending order: the shapes' bottom and
 * top faces as float32 heights, each at most `step` and not below the feet, none equal to `moved`
 * and none twice. A bottom over the step ends its shape before its top is looked at.
 */
export function stepHeights(b: Box, shapes: readonly Box[], step: number, moved: number): number[] {
  const feet = b.minY;
  const heights = new Set<number>();
  // One face; false when it lies over the step, which ends its shape.
  const take = (face: number): boolean => {
    const e = Math.fround(face - feet);
    if (e < 0 || e === moved) return true;
    if (e > step) return false;
    heights.add(e);
    return true;
  };
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    if (take(s.minY)) take(s.maxY);
  }
  return Array.from(heights).sort((u, v) => u - v);
}

export interface Collided {
  move: V3;
  stepped: boolean;
}

/**
 * The move m of box b against the world. When the move landed or the body stood on the ground
 * before, and the move was blocked on x or z, the box tries to rise onto the block by up to `step`
 * and keeps the first height that carries it farther horizontally.
 */
export function vanillaCollide(solid: Solid, b: Box, m: V3, onGroundBefore: boolean, step = STEP): Collided {
  const near = cellsIn(solid, grown(b, m.x, m.y, m.z));
  const plain = m.x * m.x + m.y * m.y + m.z * m.z === 0 ? { ...m } : collideMove(m, b, near);
  const blockedX = m.x !== plain.x;
  const blockedY = m.y !== plain.y;
  const blockedZ = m.z !== plain.z;
  const landed = blockedY && m.y < 0;
  if (!(step > 0 && (landed || onGroundBefore) && (blockedX || blockedZ))) return { move: plain, stepped: false };

  // The step starts where a landing move came down to, else where the box stands.
  const base = landed ? shifted(b, 0, plain.y, 0) : b;
  const lift = grown(base, m.x, step, m.z);
  if (!landed) lift.minY = lift.minY - FEEL_BELOW;
  const around = cellsIn(solid, lift);
  const reach = plain.x * plain.x + plain.z * plain.z;
  for (const e of stepHeights(base, around, step, Math.fround(plain.y))) {
    const trial = collideMove({ x: m.x, y: e, z: m.z }, base, around);
    if (trial.x * trial.x + trial.z * trial.z > reach) {
      return { move: { x: trial.x, y: trial.y + (b.minY - base.minY), z: trial.z }, stepped: true };
    }
  }
  return { move: plain, stepped: false };
}

export interface VanillaState {
  pos: V3;
  vel: V3;
  onGround: boolean;
}

export interface Walk {
  forward: boolean;
  sprint: boolean;
  yaw: number;
}

/**
 * One tick of a walking body: small velocity parts dropped, the walk's push added (yaw 0 toward
 * +z, -π/2 toward +x), the move against the world with the step up, then the velocity of the
 * next tick: a blocked axis stops, gravity and drag act, and the rest is slowed down.
 */
export function vanillaTick(solid: Solid, s: VanillaState, w: Walk): { state: VanillaState; stepped: boolean } {
  const u = { ...s.vel };
  if (Math.abs(u.x) < VELOCITY_CUT) u.x = 0;
  if (Math.abs(u.y) < VELOCITY_CUT) u.y = 0;
  if (Math.abs(u.z) < VELOCITY_CUT) u.z = 0;
  if (w.forward) {
    const push = s.onGround
      ? w.sprint ? PUSH_GROUND_SPRINT : PUSH_GROUND_WALK
      : w.sprint ? PUSH_AIR_SPRINT : PUSH_AIR_WALK;
    u.x = u.x - push * Math.sin(w.yaw);
    u.z = u.z + push * Math.cos(w.yaw);
  }

  const hit = vanillaCollide(solid, boxAt(s.pos), u, s.onGround);
  const n = hit.move;
  const pos = { x: s.pos.x + n.x, y: s.pos.y + n.y, z: s.pos.z + n.z };

  const stopX = !(Math.abs(n.x - u.x) < MADE);
  const stopZ = !(Math.abs(n.z - u.z) < MADE);
  const stopY = u.y !== n.y;
  const onGround = stopY && u.y < 0;
  const keep = s.onGround ? KEEP_ON_GROUND : KEEP_IN_AIR;
  const vel = {
    x: (stopX ? 0 : u.x) * keep,
    y: ((stopY ? 0 : u.y) - GRAVITY) * F98,
    z: (stopZ ? 0 : u.z) * keep,
  };
  return { state: { pos, vel, onGround }, stepped: hit.stepped };
}

/** The same tick with no walk input. */
export function vanillaDrift(solid: Solid, s: VanillaState): { state: VanillaState; stepped: boolean } {
  return vanillaTick(solid, s, { forward: false, sprint: false, yaw: 0 });
}
