// 5z: where lava is and where it runs, from the blocks alone (pure, for the reflex and for mc.mine).
// The server's rule for "in lava" (what burns), the lava's top in a cell, and where lava let into a
// dug cell runs on: down first, else to the sides, 3 cells from a source in the overworld, 7 in the
// Nether. Two deaths on 2026-11-19 started with mc.mine(pos, { allowLava: true }) beside the feet
// (r1, the coordinator's run R025 at y -56 and 5s's R298): the lava ran into the hole and on
// into the bot's cell.
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";

export interface CellInfo {
  name: string;
  boundingBox: string;
  metadata?: number;
  getProperties?: () => Record<string, unknown>;
  /** The block's collision boxes ([x0, y0, z0, x1, y1, z1] each), as prismarine-block gives them. */
  shapes?: number[][];
}
export type Lookup = (p: Vec3) => CellInfo | null | undefined;

export const SIDES = [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)];
const ROUND = [...SIDES, new Vec3(1, 0, 1), new Vec3(1, 0, -1), new Vec3(-1, 0, 1), new Vec3(-1, 0, -1)];

export const isLava = (b: CellInfo | null | undefined): boolean => b?.name === "lava";
export const isSolid = (b: CellInfo | null | undefined): boolean => b?.boundingBox === "block";

/** A lava block's amount, 1 to 8: a source or a falling column 8, flowing lava 8 less its level. */
export function lavaAmount(b: CellInfo): number {
  const raw = b.getProperties?.().level ?? b.metadata ?? 0;
  const level = Number(raw);
  return level === 0 || level >= 8 || !Number.isFinite(level) ? 8 : 8 - level;
}

/** The y of the lava's top in the cell (the cell's own top with lava over it), or null when no lava is there. */
export function lavaTop(lookup: Lookup, cell: Vec3): number | null {
  const b = lookup(cell);
  if (!b || !isLava(b)) return null;
  if (isLava(lookup(cell.offset(0, 1, 0)))) return cell.y + 1;
  return cell.y + lavaAmount(b) / 9;
}

// ---- lavaedge1: the server's own rule of a box touching lava ----------------------------------------
//
// tobycm1 run 40 (the Nether, 130.3 min): the lava guard let every key go 8 ticks before a lavafall's cell and the body
// slid on to rest with its box 0.0004 inside that cell (by its corner, the cell diagonal to the feet's). Every check here
// shrank the box by 0.001, so the guard took that stop for safe, escape_lava never began, and the server burned the body
// standing still, 20 to 0 in 4.4 s. The rule of the 1.21.11 game (its built-in server too): lava hurts and sets on fire
// only through the check of the cells a body is inside, made for every movement of the tick (from, to; standing still:
// the old position and the new one): the cells are those the box at `to` shrunk by 1e-5 passes from `from`, each once a
// tick, and a fluid cell is entered when the box at `from` moved along to `to` meets the fluid's box, the cell from its
// floor to its height (1 with the same fluid over it, else the amount / 9, in floats): the middle's path against that box
// grown by the half sizes less 1e-7 (in at or past its low side, short of its high side). The tick's fluid reading (the
// box shrunk by 0.001) decides only isInLava's swim and push, not the burn.
// So a box is in lava by more than 1e-5 to a side, and under a lava top by more than 1e-7.

/**
 * lavaedge1: on, every "in lava" here is the server's rule (lavaTouchCell); off, the box shrunk by 0.001 as before (the line).
 * `hurt`: the watch of lava hurts nothing answers (reflexes.ts, lavaHurts.ts). LAVA_EDGE=off: both off, as before the round,
 * for measuring other drills (the cage's, the walls') with the line on the same server.
 */
const lavaEdgeOn = (process.env.LAVA_EDGE ?? "on").trim().toLowerCase() !== "off";
export const lavaEdgeKnobs = { server: lavaEdgeOn, hurt: lavaEdgeOn };
/** The server's shrink of the box for the cells it is in. */
export const INSIDE_SHRINK = 1e-5;
/** The server's margin of a fluid's box met: the half sizes less this. */
export const FLUID_SHRINK = 1e-7;
/** The shrink every check used before lavaedge1. */
const OLD_SHRINK = 0.001;

/** A lava top by cell (the cell's own floor plus its height), or null where no lava is. */
export type LavaTopAt = (x: number, y: number, z: number) => number | null;

/** The lava top as the server reckons it: `y` and the height added as 32-bit floats. */
export function serverTop(y: number, amount: number, sameAbove: boolean): number {
  return sameAbove ? y + 1 : Math.fround(Math.fround(y) + Math.fround(amount / 9));
}

/** The lava tops of `lookup` as the server reckons them (lavaEdgeKnobs.server off: lavaTop's, as before). */
export function lavaTopsOf(lookup: Lookup, server = lavaEdgeKnobs.server): LavaTopAt {
  if (!server) return (x, y, z) => lavaTop(lookup, new Vec3(x, y, z));
  return (x, y, z) => {
    const b = lookup(new Vec3(x, y, z));
    if (!b || !isLava(b)) return null;
    return serverTop(y, lavaAmount(b), isLava(lookup(new Vec3(x, y + 1, z))));
  };
}

export interface TouchOptions {
  /** Where the box was a tick before (the server's movement from there: the path between is looked at too); absent, `pos`. */
  from?: Vec3Like;
  /** The box widened by this to every side (the guard's hair kept off the lava); 0 the server's rule. */
  grow?: number;
  /** The box's height (a player's 1.8). */
  height?: number;
  /** The server's rule whatever lavaEdgeKnobs.server says (lavaHurts.ts standsAtLava: the hurt's watch reads the server's). */
  server?: boolean;
}

/** Whether the line from `a` to `b` meets the box `lo`..`hi` (in at `>=` its low side, `<` its high side at the ends). */
function lineMeets(a: Vec3Like, b: Vec3Like, lo: Vec3Like, hi: Vec3Like): boolean {
  const inside = (p: Vec3Like): boolean => p.x >= lo.x && p.x < hi.x && p.y >= lo.y && p.y < hi.y && p.z >= lo.z && p.z < hi.z;
  if (inside(b) || inside(a)) return true;
  let t0 = 0;
  let t1 = 1;
  for (const axis of ["x", "y", "z"] as const) {
    const d = b[axis] - a[axis];
    if (d === 0) {
      if (a[axis] < lo[axis] || a[axis] > hi[axis]) return false;
      continue;
    }
    let u = (lo[axis] - a[axis]) / d;
    let v = (hi[axis] - a[axis]) / d;
    if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u);
    t1 = Math.min(t1, v);
    if (t0 > t1) return false;
  }
  return true;
}

/**
 * lavaedge1: the lava cell a box at `pos` (0.6 wide, `height` high; moved there from `from`) touches by the server's rule
 * (the comment above), or null. With lavaEdgeKnobs.server off: the box at `pos` shrunk by 0.001 and a lava top at or over
 * its bottom, as before (no path, no growth).
 */
export function lavaTouchCell(topAt: LavaTopAt, pos: Vec3Like, options: TouchOptions = {}): Vec3 | null {
  const h = options.height ?? 1.8;
  if (!(options.server ?? lavaEdgeKnobs.server)) {
    const e = OLD_SHRINK;
    for (let y = Math.floor(pos.y + e); y <= Math.floor(pos.y + h - e); y++) {
      for (let x = Math.floor(pos.x - 0.3 + e); x <= Math.floor(pos.x + 0.3 - e); x++) {
        for (let z = Math.floor(pos.z - 0.3 + e); z <= Math.floor(pos.z + 0.3 - e); z++) {
          const top = topAt(x, y, z);
          if (top !== null && top >= pos.y + e) return new Vec3(x, y, z);
        }
      }
    }
    return null;
  }
  const from = options.from ?? pos;
  const grow = options.grow ?? 0;
  const d = INSIDE_SHRINK - grow;
  const hw = 0.3 - FLUID_SHRINK + grow;
  const hh = h / 2 - FLUID_SHRINK + grow;
  const a = { x: from.x, y: from.y + h / 2, z: from.z };
  const b = { x: pos.x, y: pos.y + h / 2, z: pos.z };
  for (let y = Math.floor(Math.min(from.y, pos.y) + d); y <= Math.floor(Math.max(from.y, pos.y) + h - d); y++) {
    for (let x = Math.floor(Math.min(from.x, pos.x) - 0.3 + d); x <= Math.floor(Math.max(from.x, pos.x) + 0.3 - d); x++) {
      for (let z = Math.floor(Math.min(from.z, pos.z) - 0.3 + d); z <= Math.floor(Math.max(from.z, pos.z) + 0.3 - d); z++) {
        const top = topAt(x, y, z);
        if (top === null) continue;
        if (lineMeets(a, b, { x: x - hw, y: y - hh, z: z - hw }, { x: x + 1 + hw, y: top + hh, z: z + 1 + hw })) return new Vec3(x, y, z);
      }
    }
  }
  return null;
}

/** lavaedge1: whether a lava top stands over feet at `feet` by the server's rule (more than 1.0E-7 over; before: at or over feet + 0.001). */
export function topOverFeet(top: number, feet: number): boolean {
  return lavaEdgeKnobs.server ? top - FLUID_SHRINK > feet : top >= feet + OLD_SHRINK;
}

/**
 * The server's test of a box in lava (what burns): lavaedge1's lavaTouchCell for a box standing at `pos` (0.6 wide, 1.8
 * high); before lavaedge1 the box shrunk by 0.001 and a lava top at or over its bottom (the game's fluid reading,
 * which is the swim's, not the burn's). Unlike the client's own flag (mineflayer's physics: the box shrunk by 0.4
 * in height, set in its tick) it is never left over from before a respawn (r1 and n4 both had an escape_lava at the
 * spawn right after the death in the lava), and it holds over the last 0.3 of a jump out of a pool, where the server
 * still burns.
 */
export function boxInLava(lookup: Lookup, pos: Vec3Like): boolean {
  return lavaTouchCell(lavaTopsOf(lookup), pos) !== null;
}

/** The cells the box at `pos` is in (feet and head, and those beside them it pokes into): lavaedge1, as the server counts them (shrunk by 1.0E-5; before, 0.001). */
export function boxCells(pos: Vec3Like): Vec3[] {
  const e = lavaEdgeKnobs.server ? INSIDE_SHRINK : OLD_SHRINK;
  const cells: Vec3[] = [];
  for (let y = Math.floor(pos.y + e); y <= Math.floor(pos.y + 1.8 - e); y++) {
    for (let x = Math.floor(pos.x - 0.3 + e); x <= Math.floor(pos.x + 0.3 - e); x++) {
      for (let z = Math.floor(pos.z - 0.3 + e); z <= Math.floor(pos.z + 0.3 - e); z++) cells.push(new Vec3(x, y, z));
    }
  }
  return cells;
}

/** How far lava runs over a floor from a source: 3 cells in the overworld, 7 in the Nether. */
export function lavaReach(dimension: string): number {
  return /nether/.test(dimension) ? 7 : 3;
}

/** A cell lava can run into: air, a plant, fire (not water: that turns it to stone; not a solid block). */
function runsInto(b: CellInfo | null | undefined): boolean {
  if (!b) return false;
  if (b.name === "water" || b.name === "bubble_column") return false;
  return b.boundingBox === "empty";
}

const key = (p: Vec3): string => `${p.x},${p.y},${p.z}`;

/**
 * Where lava let into `dug` (the block there gone) runs, as the cells it reaches, `dug` first; empty
 * when no lava would come in (lava only under it). It comes in from lava beside it (then runs on over
 * the floor `reach - 1` more cells) or over it (falling: then `reach` cells from where it lands). From
 * each cell it falls when the cell under it is open, else runs to the four sides. Every way to the
 * sides is taken (the game prefers ways towards a drop): an upper bound of where it goes.
 */
export function lavaRun(lookup: Lookup, dug: Vec3, reach: number, limit = 64): Vec3[] {
  const beside = SIDES.some((s) => isLava(lookup(dug.plus(s))));
  const over = isLava(lookup(dug.offset(0, 1, 0)));
  if (!beside && !over) return [];
  const best = new Map<string, number>();
  const order: Vec3[] = [];
  const queue: Array<{ cell: Vec3; left: number }> = [{ cell: dug, left: over ? reach : reach - 1 }];
  const open = (p: Vec3): boolean => p.equals(dug) || runsInto(lookup(p)) || isLava(lookup(p));
  while (queue.length > 0 && order.length < limit) {
    const { cell, left } = queue.shift()!;
    const k = key(cell);
    if ((best.get(k) ?? -1) >= left) continue;
    if (!best.has(k)) order.push(cell);
    best.set(k, left);
    const under = cell.offset(0, -1, 0);
    const below = lookup(under);
    // Over a lava source it joins it: no fall, and no run to the sides (the game's fluid rule).
    if (isLava(below) && lavaAmount(below!) === 8) continue;
    if (open(under) && cell.y - dug.y > -24) {
      queue.push({ cell: under, left: reach });
      continue;
    }
    if (left <= 0) continue;
    for (const s of SIDES) {
      const next = cell.plus(s);
      if (open(next)) queue.push({ cell: next, left: left - 1 });
    }
  }
  return order;
}

function fmt(p: Vec3Like): string {
  return `(${p.x}, ${p.y}, ${p.z})`;
}

/**
 * Why digging `dug` lets lava onto the bot standing at `pos`, or null: the lava beside or over the
 * block runs into the hole and from there into a cell the bot's box is in; or the block is under the
 * feet with lava under it (the bot drops into it).
 */
export function lavaOntoBot(lookup: Lookup, dug: Vec3, pos: Vec3Like, dimension: string): string | null {
  const cells = boxCells(pos);
  const feetY = Math.floor(pos.y + 0.001);
  const underFeet = dug.y === feetY - 1 && cells.some((c) => c.x === dug.x && c.z === dug.z);
  if (underFeet) {
    for (let dy = 1; dy <= 6; dy++) {
      const b = lookup(dug.offset(0, -dy, 0));
      if (isLava(b)) return `it holds the bot up over lava ${dy} below it`;
      if (!runsInto(b)) break;
    }
  }
  const run = lavaRun(lookup, dug, lavaReach(dimension));
  const hit = run.find((c) => cells.some((b) => b.equals(c)));
  if (!hit) return null;
  const way = hit.equals(dug) ? "the hole is where the bot stands" : `the lava runs into the hole and on into ${hit.y === feetY ? "the cell of the feet" : hit.y === feetY + 1 ? "the cell of the head" : "a cell the bot is in"} at ${fmt(hit)}`;
  return way;
}

/** Lava that comes into the bot's cells (feet `feet`, head over it): beside the feet, beside the head, over the head. */
export function lavaInflow(lookup: Lookup, feet: Vec3): Array<{ cell: Vec3; at: "feet" | "head" | "above" }> {
  const out: Array<{ cell: Vec3; at: "feet" | "head" | "above" }> = [];
  for (const s of SIDES) {
    if (isLava(lookup(feet.plus(s)))) out.push({ cell: feet.plus(s), at: "feet" });
    if (isLava(lookup(feet.plus(s).offset(0, 1, 0)))) out.push({ cell: feet.plus(s).offset(0, 1, 0), at: "head" });
  }
  if (isLava(lookup(feet.offset(0, 2, 0)))) out.push({ cell: feet.offset(0, 2, 0), at: "above" });
  return out;
}

/**
 * 10x: lava beside the open cell over a block, or in that cell (pure): the lava's cell, or null. Dug, the block's cell
 * is a hole under that open cell, and lava at the open cell's level beside it runs over into it and falls into the hole
 * the next time it flows (a plant on the dug block popped with it is enough: its cell's change wakes the lava beside
 * it). The plugin's own dontCreateFlow sees lava over the block and beside it only. z10n-s1 (157.1 min): the pearl hunt's
 * walk tunnelled under a warped forest's floor beside two lava falls' landings, each one cell from the cell over a floor
 * block it dug; the sprouts on those blocks popped, both landings ran over into the trench within a second, and the bot
 * burned in it.
 */
export function lavaBesideTheCellOver(lookup: Lookup, block: Vec3): Vec3 | null {
  const over = block.offset(0, 1, 0);
  const b = lookup(over);
  if (isLava(b)) return over;
  if (!runsInto(b)) return null;
  for (const s of SIDES) {
    const c = over.plus(s);
    if (isLava(lookup(c))) return c;
  }
  return null;
}

/** No lava in the cell, beside it or over it: a bot's cell lava will not come into. */
export function dryCell(lookup: Lookup, cell: Vec3): boolean {
  if (isLava(lookup(cell)) || isLava(lookup(cell.offset(0, 1, 0)))) return false;
  return !SIDES.some((s) => isLava(lookup(cell.plus(s))));
}

/** How many cells further the lava in this block runs over a floor: from a source 3 in the overworld (7 in the Nether), from flowing lava fewer. */
export function lavaRunLeft(b: CellInfo, dimension: string): number {
  const drop = /nether/.test(dimension) ? 1 : 2;
  return Math.max(0, Math.ceil(lavaAmount(b) / drop) - 1);
}

/**
 * Whether lava near `cell` will run into it: lava over it, or lava at its level whose run reaches it
 * over the open cells with a floor between (5z: a bot stepped out of a source onto the floor beside
 * it is in the lava again 1.5 s later; body.itest's "gets out of lava").
 */
export function lavaWillReach(lookup: Lookup, cell: Vec3, dimension: string, maxSteps = 7): boolean {
  if (isLava(lookup(cell)) || isLava(lookup(cell.offset(0, 1, 0)))) return true;
  // 12u: lava beside the cell over it, on a floor (not falling), runs into that open cell, the nearest drop for it, and falls
  // in. z11p-s3: escape_lava's step into the hole (1,3,1) dug beside the bot's own lava cell (0,3,2), the run's lava there 1.5 s
  // later; on the place the step "did not take" 8 times of 8 (1.9 to 2.7 s), the pillar after it.
  const over = cell.offset(0, 1, 0);
  if (runsInto(lookup(over))) {
    for (const s of SIDES) {
      const n = over.plus(s);
      const b = lookup(n);
      if (!isLava(b) || lavaRunLeft(b!, dimension) < 1) continue;
      const under = lookup(n.offset(0, -1, 0));
      if (!(runsInto(under) && !isLava(under))) return true;
    }
  }
  const seen = new Set<string>([key(cell)]);
  let frontier = [cell];
  for (let d = 0; d < maxSteps && frontier.length > 0; d++) {
    const next: Vec3[] = [];
    for (const c of frontier) {
      for (const s of SIDES) {
        const n = c.plus(s);
        const k = key(n);
        if (seen.has(k)) continue;
        seen.add(k);
        const b = lookup(n);
        if (isLava(b)) {
          if (lavaRunLeft(b!, dimension) >= d + 1) return true;
          continue;
        }
        // Lava runs on only over a floor (over a hole it falls) and through open cells.
        if (runsInto(b) && isSolid(lookup(n.offset(0, -1, 0)))) next.push(n);
      }
    }
    frontier = next;
  }
  return false;
}

/**
 * 6d: a diagonal step that passes a corner of lava or fire (pure). The box (0.6 wide) on the way from
 * a cell's middle to the diagonal one's crosses into both cells beside the way by up to 0.3; the
 * pathfinder takes the move when one of them is free, so the other may be lava. Lava at the feet's or
 * the head's height there (from the lower of the two feet to a block over the higher head) is
 * touched: one touch sets a player alight for 15 s (the coordinator's p1 on 5m2, R275, 27.7 min:
 * bare, a goTo down a cave's stair beside a lava fall, 4 for the lava and 15 for the fire; again at
 * 29.9 min, burned to death). The two cells beside the way at those heights: lava or fire in any.
 */
export function diagonalPastLava(lookup: Lookup, node: Vec3Like, dir: { x: number; z: number }, nextY: number): Vec3 | null {
  const lo = Math.min(node.y, nextY);
  const hi = Math.max(node.y, nextY) + 2;
  for (const [sx, sz] of [
    [dir.x, 0],
    [0, dir.z]
  ]) {
    for (let y = lo; y <= hi; y++) {
      const c = new Vec3(node.x + sx, y, node.z + sz);
      const b = lookup(c);
      if (b && (isLava(b) || b.name === "fire" || b.name === "soul_fire")) return c;
    }
  }
  return null;
}

// ---- 6z: the water's run at a lava edge ------------------------------------------------------------
//
// z1m-open-s7 (the line 52b6d4d, 53.9 to 54.5 min): water running west over a lava lake's top (turned
// to obsidian under it), its last cell (level 7) beside the lake's open lava, one lower. The client's
// physics (prismarine-physics, which moves the bot: the server takes its moves) pushes a box in water
// 0.014 a tick along the flow of the water cells it is in; in water a walk adds 0.02 (a sneak 0.006),
// so a bot standing in the run drifts down it at up to 1.4 blocks a second, walks up it at about 0.5
// and sneaks up it not at all. Five escapes stepped out onto the run's last cell and were carried
// back into the lava about a second after each.

// waterDepth, waterFlow, boxWater and boxPush write prismarine-physics' water current again (MIT; THIRD_PARTY_NOTICES.md).

/** A water block's depth as the client's physics reads it (getRenderedDepth): 0 a source or falling water, 1 to 7 running; -1 no water. */
export function waterDepth(b: CellInfo | null | undefined): number {
  if (!b || b.name !== "water") return -1;
  const level = Number(b.getProperties?.().level ?? b.metadata ?? 0);
  return !Number.isFinite(level) || level >= 8 ? 0 : level;
}

/** The water's push in a cell, the client's getFlow: a unit vector (falling water's mostly down), zero in still water or none. */
export function waterFlow(lookup: Lookup, cell: Vec3): Vec3 {
  const here = lookup(cell);
  const cur = waterDepth(here);
  if (cur < 0) return new Vec3(0, 0, 0);
  let fx = 0;
  let fz = 0;
  for (const [dx, dz] of [
    [0, 1],
    [-1, 0],
    [0, -1],
    [1, 0]
  ]) {
    const adj = lookup(cell.offset(dx, 0, dz));
    const depth = waterDepth(adj);
    if (depth < 0) {
      if (adj && adj.boundingBox !== "empty") {
        const below = waterDepth(lookup(cell.offset(dx, -1, dz)));
        if (below >= 0) {
          fx += dx * (below - (cur - 8));
          fz += dz * (below - (cur - 8));
        }
      }
    } else {
      fx += dx * (depth - cur);
      fz += dz * (depth - cur);
    }
  }
  let fy = 0;
  const raw = Number(here?.getProperties?.().level ?? here?.metadata ?? 0);
  if (raw >= 8) {
    const len = Math.hypot(fx, fz);
    const walled = SIDES.some((s) => lookup(cell.plus(s))?.boundingBox === "block" || lookup(cell.plus(s).offset(0, 1, 0))?.boundingBox === "block");
    if (walled) {
      if (len > 0) {
        fx /= len;
        fz /= len;
      }
      fy = -6;
    }
  }
  const len = Math.hypot(fx, fy, fz);
  return len > 0 ? new Vec3(fx / len, fy / len, fz / len) : new Vec3(0, 0, 0);
}

/** The water cells the client's physics finds a box at `pos` in (the box shrunk by 0.001 to the sides and 0.401 in height). */
export function boxWater(lookup: Lookup, pos: Vec3Like): Vec3[] {
  const out: Vec3[] = [];
  for (let y = Math.floor(pos.y + 0.401); y <= Math.floor(pos.y + 1.399); y++) {
    for (let x = Math.floor(pos.x - 0.299); x <= Math.floor(pos.x + 0.299); x++) {
      for (let z = Math.floor(pos.z - 0.299); z <= Math.floor(pos.z + 0.299); z++) {
        const c = new Vec3(x, y, z);
        if (waterDepth(lookup(c)) >= 0) out.push(c);
      }
    }
  }
  return out;
}

/** The water's push on a box at `pos`: the sum of its cells' flows, a unit vector, or zero (out of water, or still water). */
export function boxPush(lookup: Lookup, pos: Vec3Like): Vec3 {
  const sum = new Vec3(0, 0, 0);
  for (const c of boxWater(lookup, pos)) sum.add(waterFlow(lookup, c));
  const len = Math.hypot(sum.x, sum.y, sum.z);
  return len > 0 ? sum.scaled(1 / len) : sum;
}

/** The columns a box at `pos` (0.6 wide) stands over. */
function boxColumns(pos: Vec3Like): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let x = Math.floor(pos.x - 0.299); x <= Math.floor(pos.x + 0.299); x++) for (let z = Math.floor(pos.z - 0.299); z <= Math.floor(pos.z + 0.299); z++) out.push([x, z]);
  return out;
}

export interface WaterPull {
  /** The lava cell the run carries the box into (at the feet's level, or the one under it with no floor over it). */
  lava: Vec3;
  /** The run's last cell the box was in before it. */
  from: Vec3;
  /** How far the box drifts to it. */
  blocks: number;
}

/**
 * 6z: whether the water's run carries a bot standing still in it at `pos` into lava (pure): the box
 * moved down the run in steps of 0.1 along the push of the water cells it is in, on over the run's
 * edge about 0.15 past them (the glide); lava at the feet's level in the box's cells, or the box
 * over no floor with lava under it (the lake's top one lower), is where it ends. Null when the run
 * ends on a floor, at a wall, over a drop with no lava, or the box is not in running water.
 */
export function waterPullsIntoLava(lookup: Lookup, pos: Vec3Like, maxBlocks = 10): WaterPull | null {
  const feetY = Math.floor(pos.y + 0.2);
  let q = new Vec3(pos.x, feetY, pos.z);
  let dir = boxPush(lookup, q);
  if (Math.hypot(dir.x, dir.z) < 0.05) return null;
  let from: Vec3 | null = null;
  let glide = 0;
  const step = 0.1;
  for (let i = 1; i * step <= maxBlocks; i++) {
    const h = Math.hypot(dir.x, dir.z);
    q = q.offset((dir.x / h) * step, 0, (dir.z / h) * step);
    let floor = false;
    let lavaUnder: Vec3 | null = null;
    for (const [x, z] of boxColumns(q)) {
      const feet = new Vec3(x, feetY, z);
      if (isLava(lookup(feet))) return { lava: feet, from: from ?? feet, blocks: Math.round(i * step * 10) / 10 };
      if (isSolid(lookup(feet)) || isSolid(lookup(feet.offset(0, 1, 0)))) return null;
      const under = lookup(feet.offset(0, -1, 0));
      if (isSolid(under)) floor = true;
      else if (isLava(under)) lavaUnder ??= feet.offset(0, -1, 0);
    }
    if (!floor) return lavaUnder ? { lava: lavaUnder, from: from ?? lavaUnder, blocks: Math.round(i * step * 10) / 10 } : null;
    const water = boxWater(lookup, q);
    if (water.length > 0) {
      from = water.find((c) => c.y === feetY) ?? water[0];
      const next = boxPush(lookup, q);
      if (Math.hypot(next.x, next.z) >= 0.05) dir = next;
      glide = 0;
    } else {
      glide += step;
      if (glide > 0.15) return null;
    }
  }
  return null;
}

/**
 * 6d: running lava beside a cell at its own height (pure): a cell of the eight round it of flowing or
 * falling lava (level 1 or more) at the cell's level. Asked for the feet's and the head's cells of a step, so a
 * stream at the body's height beside the way: the box drifts 0.2 to 0.3 off a cell's middle on a
 * stair or at a turn and touches it (the coordinator's p1 on 5m2, R275, the cave's stair beside
 * a lava fall: on the line, the server test walked into it at (-2590, 23, 6363) and (-2587, 20, 6364)).
 * A source beside (a lake's top at the floor's level) is not this: a box over the floor does not reach it.
 */
export function lavaStreamBeside(lookup: Lookup, cell: Vec3): boolean {
  // The diagonal ones too: at a turn the box swings 0.2 past the node toward the corner (the after
  // tree's server test, the walk at health 6.2: into (-2590, 23, 6363) from a turn at (-2591, 23, 6364)).
  for (const s of ROUND) {
    const b = lookup(cell.plus(s));
    if (!b || !isLava(b)) continue;
    const raw = Number(b.getProperties?.().level ?? b.metadata ?? 0);
    if (Number.isFinite(raw) && raw >= 1) return true;
  }
  return false;
}

/** 9v: the top of a block's collision boxes over its own cell (1 for a full block, soul sand's 0.875); null with none. */
export function floorTop(b: CellInfo | null | undefined): number | null {
  if (!b || b.boundingBox !== "block") return null;
  if (!b.shapes || b.shapes.length === 0) return 1;
  return Math.max(...b.shapes.map((s) => s[4]));
}

/**
 * 9v: lava beside a cell at its floor's level whose top stands over the feet there (pure): the cell's floor lower than
 * a full block (soul sand: its top 0.875) and, in the eight cells round it at the floor's level, lava whose top
 * (lavaTop: a source's 8/9, 0.889) is over the feet (boxInLava's test, lavaedge1: topOverFeet).
 * lavaStreamBeside's reading (6d) holds here too: the box stands 0.2 off the next cell, swings 0.2 to 0.3 past a node at
 * a turn, crosses a corner on a diagonal and is centred on a cell's corner after a dig (the plugin's raw corners, 8q);
 * a source beside is "not this" only where the feet stand over its top, as on any full block. z9s-s6, a soul sand
 * valley's floor at the lava sea's level, calm: in lava on the plan's diagonal past a source's corner, out again, and
 * in again 0.5 s into the next walk; burned to death.
 */
export function lavaOverTheFeetBeside(lookup: Lookup, cell: Vec3): boolean {
  const under = cell.offset(0, -1, 0);
  const top = floorTop(lookup(under));
  if (top === null || top >= 1) return false;
  const feet = under.y + top;
  for (const s of ROUND) {
    const lava = lavaTopsOf(lookup)(under.x + s.x, under.y, under.z + s.z);
    if (lava !== null && topOverFeet(lava, feet)) return true;
  }
  return false;
}
