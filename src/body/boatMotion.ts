// clean1: written anew from a description of its behaviour (docs/phases/clean1.md).
//
// Predicts how a boat moves in a world of blocks, one tick at a time: what it sits on or in (land, air, water,
// under still or under flowing water), how its speeds are damped, pulled down and lifted, how the rider's four
// keys turn and push it, and how far its box gets before solid blocks stop it. Beside the tick it answers the
// three questions the status is made of (the ground's friction beneath it, the water standing at its floor, the
// status itself) and gives the box.
//
// The body's boat rides and the steering from a boat's seat feed each state it returns into the next tick, so a
// difference in the last bit of one tick grows over a ride. Each sum and product therefore keeps the order it has
// here, the axes are moved in a fixed order and the cells are asked of the world in a fixed order. A cell that is
// not loaded is never guessed at: the tick then marks the state unknown. Nothing is kept between calls.

export type Shape = number[];

export interface BoatBlock {
  name: string;
  shapes: Shape[];
  friction: number;
  speedScale: number;
  water?: number;
  source?: boolean;
}

export type BoatWorld = (x: number, y: number, z: number) => BoatBlock | null;

export interface BoatInput {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
}

export type BoatMedium = "on_land" | "in_air" | "in_water" | "under_water" | "under_flowing_water";

export interface BoatState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  turnRate: number;
  onGround: boolean;
  status: BoatMedium;
  waterLine?: number;
  unknown?: boolean;
  blockedSideways?: boolean;
}

export interface Box {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export const BOAT_WIDTH = 1.375;
export const BOAT_HEIGHT = 0.5625;
export const BOAT_GRAVITY = 0.04;
export const BOAT_FORWARD = 0.04;
export const EPS = 1e-7;

export const NO_INPUT: BoatInput = { forward: false, back: false, left: false, right: false };

/** From the box's centre to a side (exact). */
const HALF = BOAT_WIDTH / 2;
/** What the back key and a turn alone push. */
const BACK_PUSH = 0.005;
const TURN_PUSH = 0.005;
/** The lift per boat height of depth at which the boat's floor lies below the surface. */
const LIFT_SCALE = BOAT_GRAVITY / 0.65;
/** The part of the lifted speed that is kept. */
const LIFT_KEEP = 0.75;
/** The lift under still water. */
const STILL_LIFT = 0.01;
/** Damping in the air, afloat and beneath flowing water; beneath still water. */
const OPEN_DAMPING = 0.9;
const STILL_DAMPING = 0.45;
/** The small pull under flowing water: there a boat sinks slowly. */
const FLOW_PULL = 0.0007;
/** The thin margin of the ground strip, the bottom check and the cover check. */
const MARGIN = 0.001;
/** How far over the found surface a falling boat is set down. */
const SET_DOWN = 0.101;
/** Depths of the cell read for a bounce and of the cell read for the speed factor under the boat. */
const BOUNCE_DEPTH = 0.2;
const SPEED_DEPTH = 0.500001;
/** What a slime block gives back of a fall. */
const BOUNCE = 0.8;
/** From here on adding 1 to an index no longer moves it. */
const TWO_53 = 9007199254740992;

/** The box of a boat whose bottom centre is at (x, y, z). */
export function boatBox(x: number, y: number, z: number): Box {
  return {
    minX: x - HALF,
    minY: y,
    minZ: z - HALF,
    maxX: x + HALF,
    maxY: y + BOAT_HEIGHT,
    maxZ: z + HALF,
  };
}

/** How high water stands in a loaded cell: none counts as 0. */
function waterOf(block: BoatBlock): number {
  return block.water ?? 0;
}

/** A cell's speed factor: 1 for a cell not loaded or a block that names none. */
function speedOf(block: BoatBlock | null): number {
  return block ? block.speedScale ?? 1 : 1;
}

/** A loop from first to last (both included) that can never end: it stays at an index or never passes last. */
function neverEnds(first: number, last: number): boolean {
  return first <= last && (first === -Infinity || last === Infinity || (last >= TWO_53 && first < TWO_53));
}

/**
 * Hands each cell round a region to `take`, x outermost, then z, then y innermost, with one layer more below
 * than the region reaches. Stops at the first cell that is not loaded and says false. `doomed` tells `take`
 * that the walk has been found never to end, so that nothing it gathers can be used.
 */
function cellsRound(
  world: BoatWorld,
  lowX: number,
  lowY: number,
  lowZ: number,
  highX: number,
  highY: number,
  highZ: number,
  take: (i: number, j: number, k: number, block: BoatBlock, doomed: boolean) => void,
): boolean {
  const i0 = Math.floor(lowX - EPS);
  const i1 = Math.floor(highX + EPS);
  const k0 = Math.floor(lowZ - EPS);
  const k1 = Math.floor(highZ + EPS);
  const j0 = Math.floor(lowY - EPS) - 1;
  const j1 = Math.floor(highY + EPS);
  let doomed = neverEnds(i0, i1) || neverEnds(k0, k1) || neverEnds(j0, j1);
  for (let i = i0; i <= i1; ) {
    for (let k = k0; k <= k1; ) {
      for (let j = j0; j <= j1; ) {
        const block = world(i, j, k);
        if (!block) return false;
        take(i, j, k, block, doomed);
        const nextJ = j + 1;
        if (nextJ === j) doomed = true;
        j = nextJ;
      }
      const nextK = k + 1;
      if (nextK === k) doomed = true;
      k = nextK;
    }
    const nextI = i + 1;
    if (nextI === i) doomed = true;
    i = nextI;
  }
  return true;
}

/** The solid boxes round a region, six numbers each (low x, y, z, high x, y, z) in the order met; null if a cell of the region is not loaded. */
function solidsRound(
  world: BoatWorld,
  lowX: number,
  lowY: number,
  lowZ: number,
  highX: number,
  highY: number,
  highZ: number,
): number[] | null {
  const solids: number[] = [];
  const loaded = cellsRound(world, lowX, lowY, lowZ, highX, highY, highZ, (i, j, k, block, doomed) => {
    if (doomed) return;
    const shapes = block.shapes;
    for (let n = 0; n < shapes.length; n++) {
      const s = shapes[n];
      solids.push(i + s[0], j + s[1], k + s[2], i + s[3], j + s[4], k + s[5]);
    }
  });
  return loaded ? solids : null;
}

/**
 * The part of the move `want` along `axis` (0 x, 1 y, 2 z) that the box `b` (low x, y, z, high x, y, z) can make
 * before the solid boxes stop it. Only a solid box that overlaps the box by more than EPS on both other axes counts.
 */
function allowance(solids: number[], b: number[], axis: number, want: number): number {
  if (Math.abs(want) < EPS) return 0;
  const p = axis === 0 ? 1 : 0;
  const q = axis === 2 ? 1 : 2;
  const pLow = b[p] + EPS;
  const pHigh = b[p + 3] - EPS;
  const qLow = b[q] + EPS;
  const qHigh = b[q + 3] - EPS;
  const low = b[axis];
  const high = b[axis + 3];
  let a = want;
  for (let n = 0; n < solids.length; n += 6) {
    if (!(solids[n + p] < pHigh && solids[n + p + 3] > pLow)) continue;
    if (!(solids[n + q] < qHigh && solids[n + q + 3] > qLow)) continue;
    if (a > 0 && solids[n + axis] >= high - EPS) {
      a = Math.min(a, solids[n + axis] - high);
    } else if (a < 0 && solids[n + axis + 3] <= low + EPS) {
      a = Math.max(a, solids[n + axis + 3] - low);
    }
  }
  return Math.abs(a) < EPS ? 0 : a;
}

/** Moves the box `b` by `by` along `axis`. */
function shift(b: number[], axis: number, by: number): void {
  b[axis] = b[axis] + by;
  b[axis + 3] = b[axis + 3] + by;
}

/** Whether the boat's box at (x, y, z) is clear of every solid box by more than EPS; not when a cell round it is not loaded. */
function freeAt(world: BoatWorld, x: number, y: number, z: number): boolean {
  const lowX = x - HALF;
  const lowY = y;
  const lowZ = z - HALF;
  const highX = x + HALF;
  const highY = y + BOAT_HEIGHT;
  const highZ = z + HALF;
  let free = true;
  const loaded = cellsRound(world, lowX, lowY, lowZ, highX, highY, highZ, (i, j, k, block) => {
    if (!free) return;
    const shapes = block.shapes;
    for (let n = 0; n < shapes.length; n++) {
      const s = shapes[n];
      if (
        i + s[0] < highX - EPS &&
        i + s[3] > lowX + EPS &&
        j + s[1] < highY - EPS &&
        j + s[4] > lowY + EPS &&
        k + s[2] < highZ - EPS &&
        k + s[5] > lowZ + EPS
      ) {
        free = false;
        return;
      }
    }
  });
  return loaded && free;
}

/**
 * The average friction over the cells right beneath the box at (x, y, z): each cell with a solid box in the thin
 * strip under the box counts once. +0 when none does; null if a cell round the strip is not loaded.
 */
export function floorFriction(world: BoatWorld, x: number, y: number, z: number): number | null {
  const lowX = x - HALF;
  const lowY = y - MARGIN;
  const lowZ = z - HALF;
  const highX = x + HALF;
  const highY = y;
  const highZ = z + HALF;
  let sum = 0;
  let count = 0;
  const loaded = cellsRound(world, lowX, lowY, lowZ, highX, highY, highZ, (i, j, k, block) => {
    const shapes = block.shapes;
    for (let n = 0; n < shapes.length; n++) {
      const s = shapes[n];
      if (
        i + s[0] < highX &&
        i + s[3] > lowX &&
        j + s[1] < highY &&
        j + s[4] > lowY &&
        k + s[2] < highZ &&
        k + s[5] > lowZ
      ) {
        sum = sum + block.friction;
        count = count + 1;
        return;
      }
    }
  });
  if (!loaded) return null;
  return count === 0 ? 0 : sum / count;
}

/**
 * The water at the bottom of the box at (x, y, z): the highest water surface in the cells there, and if the
 * bottom lies below one of them. Null if one of the cells is not loaded.
 */
export function waterUnder(world: BoatWorld, x: number, y: number, z: number): { inside: boolean; level: number } | null {
  const i0 = Math.floor(x - HALF);
  const i1 = Math.ceil(x + HALF);
  const j0 = Math.floor(y);
  const j1 = Math.ceil(y + MARGIN);
  const k0 = Math.floor(z - HALF);
  const k1 = Math.ceil(z + HALF);
  let level = -Infinity;
  let inside = false;
  for (let i = i0; i < i1; i = i + 1) {
    for (let j = j0; j < j1; j = j + 1) {
      for (let k = k0; k < k1; k = k + 1) {
        const block = world(i, j, k);
        if (!block) return null;
        const h = waterOf(block);
        if (h <= 0) continue;
        level = Math.max(level, j + h);
        if (y < j + h) inside = true;
      }
    }
  }
  return { inside, level };
}

const NOT_LOADED = 0;
const NOT_COVERED = 1;
const UNDER_STILL = 2;
const UNDER_FLOWING = 3;

/** Whether water covers the box's top at (x, y, z), and which water; flowing water ends the scan at once. */
function coverOf(world: BoatWorld, x: number, y: number, z: number): number {
  const top = y + BOAT_HEIGHT;
  const reach = top + MARGIN;
  const i0 = Math.floor(x - HALF);
  const i1 = Math.ceil(x + HALF);
  const j0 = Math.floor(top);
  const j1 = Math.ceil(reach);
  const k0 = Math.floor(z - HALF);
  const k1 = Math.ceil(z + HALF);
  let still = false;
  for (let i = i0; i < i1; i = i + 1) {
    for (let j = j0; j < j1; j = j + 1) {
      for (let k = k0; k < k1; k = k + 1) {
        const block = world(i, j, k);
        if (!block) return NOT_LOADED;
        const h = waterOf(block);
        if (h > 0 && reach < j + h) {
          if (!block.source) return UNDER_FLOWING;
          still = true;
        }
      }
    }
  }
  return still ? UNDER_STILL : NOT_COVERED;
}

/**
 * What the boat at (x, y, z) is on or in: under water (still or flowing) if water covers its top; failing that,
 * in water if its bottom is below a surface; failing that, on land where the ground under it has a friction above
 * 0; and otherwise airborne. Null if a cell it needs is not loaded.
 */
export function boatMedium(
  world: BoatWorld,
  x: number,
  y: number,
  z: number,
): { status: BoatMedium; waterLine?: number; friction: number } | null {
  const cover = coverOf(world, x, y, z);
  if (cover === NOT_LOADED) return null;
  if (cover === UNDER_FLOWING) return { status: "under_flowing_water", waterLine: y + BOAT_HEIGHT, friction: 0 };
  if (cover === UNDER_STILL) return { status: "under_water", waterLine: y + BOAT_HEIGHT, friction: 0 };
  const bottom = waterUnder(world, x, y, z);
  if (bottom === null) return null;
  if (bottom.inside) return { status: "in_water", waterLine: bottom.level, friction: 0 };
  const friction = floorFriction(world, x, y, z);
  if (friction === null) return null;
  if (friction > 0) return { status: "on_land", friction };
  return { status: "in_air", friction };
}

/**
 * Where the water's surface is for a boat falling into it from (x, y, z) at the vertical speed v: the first
 * layer of cells from its top down the fall that is not full of water. A cell not loaded counts as dry.
 */
function surfaceOf(world: BoatWorld, x: number, y: number, z: number, v: number): number {
  const top = y + BOAT_HEIGHT;
  const end = Math.ceil(top - v);
  const i0 = Math.floor(x - HALF);
  const i1 = Math.ceil(x + HALF);
  const k0 = Math.floor(z - HALF);
  const k1 = Math.ceil(z + HALF);
  for (let j = Math.floor(top); j < end; j = j + 1) {
    let fill = 0;
    layer: for (let i = i0; i < i1; i = i + 1) {
      for (let k = k0; k < k1; k = k + 1) {
        const block = world(i, j, k);
        if (block) fill = Math.max(fill, waterOf(block));
        if (!(fill < 1)) break layer;
      }
    }
    if (fill < 1) return j + fill;
  }
  return end + 1;
}

/**
 * One tick of the boat in `state` with the rider's keys `input`. A state that cannot be known, because a cell
 * the tick needs is not loaded, comes back as a copy marked unknown.
 */
export function boatTick(state: BoatState, input: BoatInput, world: BoatWorld): BoatState {
  const now = boatMedium(world, state.x, state.y, state.z);
  if (now === null) return { ...state, unknown: true };
  let status: BoatMedium = now.status;
  let level: number | null | undefined = now.waterLine ?? state.waterLine;

  let vx: number;
  let vy: number;
  let vz: number;
  let turn: number;
  let startY: number;
  if (
    state.status === "in_air" &&
    (now.status === "in_water" || now.status === "under_water" || now.status === "under_flowing_water")
  ) {
    // A fall onto water: set down at the surface where there is room, the speeds kept as they were.
    const surface = surfaceOf(world, state.x, state.y, state.z, state.vy);
    const setDown = (surface - BOAT_HEIGHT) + SET_DOWN;
    if (freeAt(world, state.x, setDown, state.z)) {
      startY = setDown;
      vy = 0;
    } else {
      startY = state.y;
      vy = state.vy;
    }
    level = state.y + BOAT_HEIGHT;
    status = "in_water";
    vx = state.vx;
    vz = state.vz;
    turn = state.turnRate;
  } else {
    let pull = -BOAT_GRAVITY;
    let damping = OPEN_DAMPING;
    let lift = 0;
    if (status === "on_land") {
      damping = now.friction;
    } else if (status === "in_water") {
      lift = ((now.waterLine as number) - state.y) / BOAT_HEIGHT;
    } else if (status === "under_flowing_water") {
      pull = -FLOW_PULL;
    } else if (status === "under_water") {
      lift = STILL_LIFT;
      damping = STILL_DAMPING;
    }
    vx = state.vx * damping;
    vz = state.vz * damping;
    turn = state.turnRate * damping;
    vy = state.vy + pull;
    if (lift > 0) vy = (vy + lift * LIFT_SCALE) * LIFT_KEEP;
    startY = state.y;
  }

  // The keys: right and left each turn it, forward and back push along the yaw, a turn alone pushes a little.
  if (input.left) turn = turn - 1;
  if (input.right) turn = turn + 1;
  let push = 0;
  if (input.right !== input.left && !input.forward && !input.back) push = push + TURN_PUSH;
  const yaw = state.yaw + turn;
  if (input.forward) push = push + BOAT_FORWARD;
  if (input.back) push = push - BACK_PUSH;
  const angle = (yaw * Math.PI) / 180;
  vx = vx + Math.sin(-angle) * push;
  vz = vz + Math.cos(angle) * push;

  // The move: vertical first, then the faster flat axis (x on a tie), each against the same solid boxes.
  const b = [state.x - HALF, startY, state.z - HALF, state.x + HALF, startY + BOAT_HEIGHT, state.z + HALF];
  const solids = solidsRound(
    world,
    Math.min(b[0], b[0] + vx),
    Math.min(b[1], b[1] + vy),
    Math.min(b[2], b[2] + vz),
    Math.max(b[3], b[3] + vx),
    Math.max(b[4], b[4] + vy),
    Math.max(b[5], b[5] + vz),
  );
  if (solids === null) return { ...state, unknown: true };
  const dy = allowance(solids, b, 1, vy);
  shift(b, 1, dy);
  let dx: number;
  let dz: number;
  if (Math.abs(vx) < Math.abs(vz)) {
    dz = allowance(solids, b, 2, vz);
    shift(b, 2, dz);
    dx = allowance(solids, b, 0, vx);
    shift(b, 0, dx);
  } else {
    dx = allowance(solids, b, 0, vx);
    shift(b, 0, dx);
    dz = allowance(solids, b, 2, vz);
    shift(b, 2, dz);
  }
  const x = state.x + dx;
  const y = startY + dy;
  const z = state.z + dz;

  // After the move: a speed that was cut is lost, a fall onto slime bounces, the block under the boat slows it.
  const hitY = dy !== vy;
  const hitX = dx !== vx;
  const hitZ = dz !== vz;
  const onGround = hitY && vy < 0;
  if (hitX) vx = 0;
  if (hitZ) vz = 0;
  if (hitY) {
    const below = world(Math.floor(x), Math.floor(y - BOUNCE_DEPTH), Math.floor(z));
    vy = below && below.name === "slime_block" && vy < 0 ? -vy * BOUNCE : 0;
  }
  const at = world(Math.floor(x), Math.floor(y), Math.floor(z));
  let factor = speedOf(at);
  if (factor === 1 && !(at && waterOf(at) > 0)) {
    factor = speedOf(world(Math.floor(x), Math.floor(y - SPEED_DEPTH), Math.floor(z)));
  }
  vx = vx * factor;
  vz = vz * factor;

  const next: BoatState = { x, y, z, vx, vy, vz, yaw, turnRate: turn, onGround, status };
  if (level !== undefined) next.waterLine = level as number;
  next.blockedSideways = hitX || hitZ;
  return next;
}
