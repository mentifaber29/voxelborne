// mount2 (docs/phases/mount2.md): the way of a ridden horse over the ground, the pure half of horseRide.ts. The walk's
// own search (mineflayer-pathfinder) plans for a player: 0.6 wide, 1.8 high, a step of 0.6, digs and towers. A horse is
// 1.4 wide and 1.6 high with its rider's head near 2.5 over its feet, steps up a whole block without a jump and digs
// nothing. So a way of its own, as boatWater.ts plans the boat's over the water (boatRoute):
// - A horse whose middle is over a column's middle reaches 0.2 into each of the eight columns round it. It stands on the
//   highest ground under its box, and nothing may stand in those nine columns from there to its back, nor over the
//   middle one up to its rider's head (leaves there do not choke a rider).
// - From column to column it steps up a block at most and down HORSE_DROP at most. No water (what the game does with a
//   ridden horse in water was not read), nothing that burns or hurts, no ground the client has not loaded.
// - Where it starts is taken as it is: a horse beside a wall stands where no way would lead it.
// mount3 (docs/phases/mount3.md, the owner's word after mount2: "yes, add jumping too"): a rise of two blocks and
// more ended a way, and one of mount2's two rides over the world's own plain ended so on a hillside. A horse jumps as
// high as its jump strength carries it, and the rider chooses how much of it by how long the key is held (read in the
// 1.21.11 client: jumpCharge below). So one more kind of move, straight ahead only: from a column the horse stands in,
// over the column before the rise (a horse stands a column off a wall: its box reaches 0.2 into it) onto the rise's top,
// where the jump with the least charge that clears it has room for horse and rider up to its top.
// A* over the columns in the 8 directions (a diagonal only between two columns it can stand in), to a column within
// `range` of the target, else to the one nearest it; with what stops the way there, for the model.
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { holdsWater } from "./breathing";

export type BlockAt = (p: Vec3) => Block | null;

/** The box of what is ridden (the entity's own width and height where the client has them). */
export interface HorseBox {
  half: number;
  height: number;
}
export const HORSE_BOX: HorseBox = { half: 1.3964844 / 2, height: 1.6 };

/** The step a horse takes without a jump (its step_height attribute; the round's server test reads it from the game). */
export const HORSE_STEP = 1;
/** A way steps down this far at most. */
export const HORSE_DROP = 2;
/** The rider's head over the horse's feet (a player's 1.8 from a seat near nine tenths of the horse's height less 0.6: mount.ts bodySeat). */
const RIDER_TOP = 2.9;
const ROUTE_RADIUS = 48;
const ROUTE_NODES = 12000;
const HURTS = /lava|fire|magma|campfire|sweet_berry|powder_snow|wither_rose|cobweb|cactus/;
const EPS = 1e-3;
/** A jump's top over the rise it is to clear, at least: the horse is over the edge for the ticks it needs to get onto it. */
const JUMP_MARGIN = 0.35;
/** What a jump costs a way beside two columns ridden: the charge at rest before it. */
const JUMP_COST = 4;
/** No landing on these: their tops are no ground for a horse. */
const NO_LANDING = /fence|wall|gate|pane|bars|chain|rod|leaves/;

/** How high a jump begun with the upward speed `v0` (blocks a tick) carries (pure; the game's fall: 0.08 a tick, 0.98 kept). */
export function jumpApex(v0: number): number {
  let y = 0;
  for (let v = v0; v > 0; v = (v - 0.08) * 0.98) y += v;
  return y;
}

/** A ridden horse's jump as its rider's client asks for it. */
export interface JumpCharge {
  /** Ticks the jump key is held after the tick it is pressed in. */
  ticks: number;
  /** What the client sends at the release (0 to 100). */
  power: number;
  /** The share of the horse's jump strength that power gives. */
  scale: number;
  /** The upward speed at the start, and the height it carries to. */
  v0: number;
  apex: number;
}

/**
 * The charge of a jump (pure; as the 1.21.11 client does it): the key held t ticks gives the power
 * 10 t up to 9 ticks (after 10 it falls again), and the horse takes of its jump strength 0.4 + 0.4 power / 90 under a
 * power of 90, all of it from 90 on.
 */
export function chargeOf(strength: number, ticks: number): JumpCharge {
  const t = Math.max(1, Math.min(9, Math.round(ticks)));
  const power = t * 10;
  const scale = power >= 90 ? 1 : 0.4 + (0.4 * power) / 90;
  const v0 = strength * scale;
  return { ticks: t, power, scale, v0, apex: jumpApex(v0) };
}

/** The least charge of a horse of this jump strength that clears `rise` blocks, or null: it does not jump that high. */
export function jumpCharge(strength: number, rise: number): JumpCharge | null {
  if (!(strength > 0)) return null;
  for (let t = 1; t <= 9; t++) {
    const c = chargeOf(strength, t);
    if (c.apex >= rise + JUMP_MARGIN) return c;
  }
  return null;
}

/** The highest rise in whole blocks a horse of this jump strength jumps (0: none over its step). */
export function jumpRise(strength: number): number {
  if (!(strength > 0)) return 0;
  const whole = Math.floor(chargeOf(strength, 9).apex - JUMP_MARGIN + EPS);
  return whole > HORSE_STEP ? whole : 0;
}

interface Cell {
  loaded: boolean;
  name: string;
  /** The collision shapes' spans in height, absolute. */
  spans: Array<[number, number]>;
  water: boolean;
  hurts: boolean;
  leaves: boolean;
}

/** A search's look at the world: each cell read once. */
export class HorseWorld {
  private readonly cells = new Map<string, Cell>();
  constructor(private readonly at: BlockAt) {}

  cell(x: number, y: number, z: number): Cell {
    const k = `${x},${y},${z}`;
    let c = this.cells.get(k);
    if (c) return c;
    const b = this.at(new Vec3(x, y, z));
    if (!b) c = { loaded: false, name: "unloaded", spans: [], water: false, hurts: false, leaves: false };
    else {
      const shapes = (b as unknown as { shapes?: number[][] }).shapes ?? [];
      c = { loaded: true, name: b.name, spans: shapes.map((s) => [y + s[1], y + s[4]] as [number, number]), water: holdsWater(b), hurts: HURTS.test(b.name), leaves: b.name.endsWith("leaves") };
    }
    this.cells.set(k, c);
    return c;
  }
}

export type Stand = { h: number } | { why: string };

/** The highest ground in a column a horse coming from the height `ref` can step onto or down to; null: none within reach. */
function floorOf(world: HorseWorld, x: number, z: number, ref: number, up = HORSE_STEP): { top: number; name: string } | "unloaded" | null {
  let best: number | null = null;
  let name = "";
  for (let y = Math.floor(ref + up - HORSE_STEP) + 1; y >= Math.floor(ref) - HORSE_DROP - 1; y--) {
    const c = world.cell(x, y, z);
    if (!c.loaded) return "unloaded";
    for (const [, top] of c.spans) {
      if (top <= ref + up + EPS && top >= ref - HORSE_DROP - EPS && (best === null || top > best)) {
        best = top;
        name = c.name;
      }
    }
    if (best !== null && best >= y) break;
  }
  return best === null ? null : { top: best, name };
}

/**
 * mount3: the jump from the column (x, z), feet at `ref`, straight ahead (dx, dz: one of the four) onto the rise two
 * columns on (pure): the landing's height and the charge, or null. The column between is level ground (the horse comes to
 * rest against the rise there), the top is the rise's own ground, two columns deep, and holds a horse, and from the ground to the jump's
 * top nothing stands in the three columns' width over the take-off, the column between and the landing.
 */
export function horseJump(world: HorseWorld, x: number, z: number, ref: number, dx: number, dz: number, strength: number, box: HorseBox = HORSE_BOX): { h: number; charge: JumpCharge } | null {
  const most = jumpRise(strength);
  if (most === 0) return null;
  const lx = x + 2 * dx;
  const lz = z + 2 * dz;
  const top = floorOf(world, lx, lz, ref, most);
  if (top === "unloaded" || top === null || top.top - ref <= HORSE_STEP + EPS || NO_LANDING.test(top.name)) return null;
  const h = top.top;
  const charge = jumpCharge(strength, h - ref);
  if (!charge) return null;
  // On the top the horse stands as anywhere (its ring no higher, its room free).
  const land = horseStand(world, lx, lz, h, box);
  if (!("h" in land) || Math.abs(land.h - h) > EPS) return null;
  // And the top goes on a column further at its height or a step under it: no landing on a wall one column thick.
  const beyond = floorOf(world, lx + dx, lz + dz, h);
  if (beyond === "unloaded" || beyond === null || beyond.top < h - HORSE_STEP - EPS) return null;
  // The column between: ground at the take-off's height, dry.
  const between = floorOf(world, x + dx, z + dz, ref);
  if (between === "unloaded" || between === null || Math.abs(between.top - ref) > 0.5 + EPS) return null;
  const peak = ref + charge.apex;
  for (let along = 0; along <= 2; along++) {
    for (let side = -1; side <= 1; side++) {
      const cx = x + along * dx + side * dz;
      const cz = z + along * dz + side * dx;
      const low = along === 2 ? h : ref;
      const high = peak + (side === 0 ? RIDER_TOP : box.height);
      for (let y = Math.floor(low - 0.5); y <= Math.floor(high - EPS); y++) {
        const c = world.cell(cx, y, cz);
        if (!c.loaded) return null;
        if (along < 2 && y <= Math.floor(ref + 1 + EPS) && (c.water || c.hurts)) return null;
        for (const [lo, hi] of c.spans) if (hi > low + 0.02 && lo < high - 0.02) return null;
      }
    }
  }
  return { h, charge };
}

/**
 * Where a horse stands with its middle over the middle of the column (x, z), coming from the height `ref` (pure): the
 * height of its feet, or why it cannot stand there.
 */
export function horseStand(world: HorseWorld, x: number, z: number, ref: number, box: HorseBox = HORSE_BOX): Stand {
  const ring = Math.max(0, Math.ceil(box.half - 0.5 - EPS));
  let h = -Infinity;
  let middle: number | null = null;
  for (let dx = -ring; dx <= ring; dx++) {
    for (let dz = -ring; dz <= ring; dz++) {
      const f = floorOf(world, x + dx, z + dz, ref);
      if (f === "unloaded") return { why: "the world is not loaded there" };
      if (f === null) continue;
      if (dx === 0 && dz === 0) middle = f.top;
      if (f.top > h) h = f.top;
    }
  }
  if (middle === null) return { why: `no ground within ${HORSE_DROP} blocks under it (a drop)` };
  for (let dx = -ring; dx <= ring; dx++) {
    for (let dz = -ring; dz <= ring; dz++) {
      const centre = dx === 0 && dz === 0;
      const top = centre ? h + RIDER_TOP : h + box.height;
      for (let y = Math.floor(h - 0.5); y <= Math.floor(top - EPS); y++) {
        const c = world.cell(x + dx, y, z + dz);
        if (!c.loaded) return { why: "the world is not loaded there" };
        // The ground itself, the feet's cell and the one over it: nothing wet, nothing that burns or hurts.
        if (y <= Math.floor(h + 1 + EPS)) {
          if (c.water) return { why: "water (a ridden horse's way goes over dry ground only)" };
          if (c.hurts) return { why: `${c.name} there` };
        }
        for (const [lo, hi] of c.spans) {
          if (hi <= h + 0.02 || lo >= top - 0.02) continue;
          // Over the horse's back only the rider's head: leaves do not choke it.
          if (lo >= h + box.height - 0.02 && c.leaves) continue;
          // What begins no higher than a step reaches is ground that rises (a slope's next block, a wall's foot); what
          // begins over it hangs in the way (a branch, a ledge).
          if (lo >= h + box.height - 0.02) return { why: `no room for the rider under the ${c.name}` };
          return { why: lo < h + HORSE_STEP - 0.02 ? `a rise of more than ${HORSE_STEP} block (${c.name})` : `a ${c.name} in the way over the ground` };
        }
      }
    }
  }
  return { h };
}

/** A column of a way: its middle and the height of the horse's feet there; `jump`: reached by a jump from the one before (mount3). */
export interface RouteCell {
  x: number;
  y: number;
  z: number;
  jump?: JumpCharge;
}

export interface HorseRoute {
  /** The columns' middles from the start to the end, each with the height the horse's feet have there. */
  cells: RouteCell[];
  /** Whether the end is within range of the target (else the column nearest it the ground allows). */
  reached: boolean;
  /** From the end to the target, on the map. */
  left: number;
  /** What stops the way at its end toward the target, when it did not reach it and the search knows. */
  stoppedBy: string | null;
}

/**
 * A way for a ridden horse from where it stands (`from`, its feet) to a column within `range` of the target on the map,
 * else to the one nearest it (pure: the world comes in as a lookup). The start is taken as it is.
 */
export function horseRoute(at: BlockAt, from: { x: number; y: number; z: number }, target: { x: number; z: number }, range = 1.5, box: HorseBox = HORSE_BOX, radius = ROUTE_RADIUS, maxNodes = ROUTE_NODES, jumpStrength = 0): HorseRoute {
  const world = new HorseWorld(at);
  const sx = Math.floor(from.x);
  const sz = Math.floor(from.z);
  const key = (x: number, z: number): number => (x - sx + 4096) * 8192 + (z - sz + 4096);
  const h = (x: number, z: number): number => Math.hypot(x + 0.5 - target.x, z + 0.5 - target.z);
  const height = new Map<number, number>();
  const g = new Map<number, number>();
  const parent = new Map<number, number>();
  const jumped = new Map<number, JumpCharge>();
  const standCache = new Map<string, Stand>();
  const stand = (x: number, z: number, ref: number): Stand => {
    if (Math.abs(x - sx) > radius || Math.abs(z - sz) > radius) return { why: "beyond this leg of the way" };
    const k = `${x},${z},${Math.round(ref * 16)}`;
    let s = standCache.get(k);
    if (!s) {
      s = horseStand(world, x, z, ref, box);
      standCache.set(k, s);
    }
    return s;
  };
  const open: Array<{ k: number; x: number; z: number; f: number }> = [];
  const push = (n: { k: number; x: number; z: number; f: number }): void => {
    open.push(n);
    let i = open.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (open[p].f <= open[i].f) break;
      [open[p], open[i]] = [open[i], open[p]];
      i = p;
    }
  };
  const pop = (): { k: number; x: number; z: number; f: number } => {
    const first = open[0];
    const last = open.pop()!;
    if (open.length > 0) {
      open[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < open.length && open[l].f < open[m].f) m = l;
        if (r < open.length && open[r].f < open[m].f) m = r;
        if (m === i) break;
        [open[m], open[i]] = [open[i], open[m]];
        i = m;
      }
    }
    return first;
  };
  const startK = key(sx, sz);
  g.set(startK, 0);
  height.set(startK, from.y);
  push({ k: startK, x: sx, z: sz, f: h(sx, sz) });
  let best = { k: startK, x: sx, z: sz, d: h(sx, sz) };
  let reached: { k: number; x: number; z: number } | null = null;
  const closed = new Set<number>();
  let nodes = 0;
  while (open.length > 0 && nodes < maxNodes) {
    const n = pop();
    if (closed.has(n.k)) continue;
    closed.add(n.k);
    nodes++;
    const d = h(n.x, n.z);
    if (d < best.d) best = { k: n.k, x: n.x, z: n.z, d };
    if (d <= range) {
      reached = n;
      break;
    }
    const gn = g.get(n.k)!;
    const hn = height.get(n.k)!;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (dx === 0 && dz === 0) continue;
        const x = n.x + dx;
        const z = n.z + dz;
        const s = stand(x, z, hn);
        if (!("h" in s)) continue;
        if (dx !== 0 && dz !== 0 && (!("h" in stand(n.x + dx, n.z, hn)) || !("h" in stand(n.x, n.z + dz, hn)))) continue;
        const k = key(x, z);
        const cost = gn + (dx !== 0 && dz !== 0 ? Math.SQRT2 : 1);
        if (cost >= (g.get(k) ?? Infinity)) continue;
        g.set(k, cost);
        height.set(k, s.h);
        parent.set(k, n.k);
        jumped.delete(k);
        push({ k, x, z, f: cost + h(x, z) });
      }
    }
    if (jumpStrength > 0) {
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = n.x + 2 * dx;
        const z = n.z + 2 * dz;
        if (Math.abs(x - sx) > radius || Math.abs(z - sz) > radius) continue;
        const k = key(x, z);
        const cost = gn + JUMP_COST;
        if (cost >= (g.get(k) ?? Infinity)) continue;
        const j = horseJump(world, n.x, n.z, hn, dx, dz, jumpStrength, box);
        if (!j) continue;
        g.set(k, cost);
        height.set(k, j.h);
        parent.set(k, n.k);
        jumped.set(k, j.charge);
        push({ k, x, z, f: cost + h(x, z) });
      }
    }
  }
  const end = reached ?? best;
  const cells: RouteCell[] = [];
  for (let k: number | undefined = end.k; k !== undefined; k = parent.get(k)) {
    const x = Math.floor(k / 8192) - 4096 + sx;
    const z = (k % 8192) - 4096 + sz;
    const jump = jumped.get(k);
    cells.push({ x: x + 0.5, y: height.get(k)!, z: z + 0.5, ...(jump ? { jump } : {}) });
  }
  cells.reverse();
  let stoppedBy: string | null = null;
  if (!reached) {
    // The column beside the end that lies nearest the target and takes no horse: what the model is told.
    const hEnd = height.get(end.k)!;
    let nearest = Infinity;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (dx === 0 && dz === 0) continue;
        const s = stand(end.x + dx, end.z + dz, hEnd);
        const d = h(end.x + dx, end.z + dz);
        if ("why" in s && d < nearest) {
          nearest = d;
          stoppedBy = s.why;
        }
      }
    }
  }
  return { cells, reached: reached !== null, left: Math.round(h(end.x, end.z) * 10) / 10, stoppedBy };
}
