// Round 25e (docs/phases/25e.md): the way back along the known way, the pure half (trailWalk.ts acts). z25f (snap-dfcd9f95,
// seed 3723088119378524628) found its fortress at 235.4 min after a search of 114 min, about 2769 blocks from its portal; it went
// out for food at 247 along a way it found as it went (about 71 min), and came back in at 407. The model's goTo toward the saved
// fortress then took the straight line from the portal: about 240 blocks west of the way out at z -1426, onto a netherrack cliff
// over a lava sea some 90 across. It bridged out over the sea (25d), a ghast broke the bridge, it fell, and it never reached the
// fortress again. Nothing in the body kept the way it had walked.
//
// The owner, 2026-12-10 (translated): "Yes: when he wants to go back to, for example, a fortress, he should go the known
// way as far as possible, since it is in effect already built out. How exactly is that done over 1000 blocks in the Nether? This
// behaviour would have to be exact to the block, because ways often lead along in very particular places; the y height matters
// too. Above all for long ways in the Nether, where it can happen that he has to go back to the Overworld for food: so fortresses
// and warped forests." A new mechanism, by his own word.
//
// What this half decides (no bot, no server):
// - Record: the cells the feet stood on in the Nether, exact to the block with their y, as they change (trailWalk.ts reads them
//   each tick, whatever moves the bot: a program, a reflex, a skill). A back step onto one of the last few cells cuts the cells
//   since (a wobble at a block's edge, a step into a dead end and out), never more.
// - Simplify: a straight stretch at one height becomes its two ends (every cell between within TRAIL_TOLERANCE of the line
//   between their middles, in order along it, each a step to the next, at most TRAIL_SEGMENT_MAX across). Every cell where the
//   way turns or changes its height stays: the last cell at the old height and the first at the new, a jump's take-off and
//   landing, every rung of a ladder. A thousand blocks of Nether way are some hundreds of points.
// - Break: a fall (TRAIL_FALL or more under the last cell stood on), a teleport (a pearl, a portal: TRAIL_TELEPORT or more in
//   one tick), lava, a ride, a death or leaving the Nether end a piece; the next begins where the feet stand again. A fall's
//   piece keeps where it fell from: the two are linked, down as the fall went, up as a climb (a tower) that costs more.
// - Keep: the pieces of a world, the newest TRAIL_POINTS_MAX points (brain/memory/trails.ts keeps them on disk beside
//   places.json). A death deletes none.
// - Route: every piece is a way in both directions; a point within JOIN_FLAT of another piece's point or straight stretch (one
//   height apart at most) is joined to it, so a way out and a way back that cross, or a search that crossed itself, are one
//   network (a crossing lies mostly between two points of a stretch). The
//   cheapest way through it from a point near the bot (START_FLAT) to a point near the goal (END_FLAT) is the known way. The
//   portal the bot came in by, a fortress, a warped or crimson forest, any place the model saved: every place the bot walked to
//   is on it, so no list of ends is kept.
// - Follow: worth it for a goal FOLLOW_FROM or more off (a walk the plugin plans whole needs none), when the known way is not
//   DETOUR_RATIO times the straight line and more. The walk aims at a point LEG_AHEAD along at most, and only as far as the
//   points between lie on the straight line to it (LEG_LINE): the plugin plans the cells between two points the feet stood on
//   and never cuts the way's corner round a lava pool or a cliff's edge. It rejoins at the nearest point within REJOIN_FLAT and
//   walks a link (a join, a fall's climb) as a leg of its own.
import type { Vec3Like } from "../core/worldState";
import { LOGGED_FALL } from "./fallLog";

/**
 * 25e: `record` the trail of the feet in the Nether (trailWalk.ts watchTrails), `follow` it on a far walk (nav.ts goTo). Both on;
 * TRAIL25E_RECORD=off and TRAIL25E_FOLLOW=off are the line. In a server test's arena (testing/arena.ts openArena) the follow is
 * off unless TRAIL25E_FOLLOW=on: a rep would follow the way an earlier rep walked on the place laid again.
 */
export const trailKnobs = { record: process.env.TRAIL25E_RECORD !== "off", follow: process.env.TRAIL25E_FOLLOW !== "off" };

/** A cell of the world (its block coordinates): where the feet stood. */
export interface Cell {
  x: number;
  y: number;
  z: number;
}

/** Why a piece began or ended. */
export type TrailBreak = "start" | "arrival" | "respawn" | "fall" | "teleport" | "lava" | "ride" | "death" | "left" | "split" | "off";

export interface TrailPiece {
  id: string;
  /** The bot that walked it. */
  by: string;
  /** When it began and ended (epoch ms); null: still being walked. */
  began: number;
  ended: number | null;
  from: TrailBreak;
  to: TrailBreak | null;
  /** `from` "fall": the cell it fell from (the last point of the piece before). */
  fellFrom?: Cell | null;
  /** The simplified way, in the order walked. */
  points: Cell[];
}

/** The pieces kept on disk (brain/memory/trails.ts): the world's, every agent's. `save` returns what the file holds now. */
export interface TrailStore {
  /** Which file (a world's): another means another world. */
  readonly id: string;
  load(): TrailPiece[];
  save(own: readonly TrailPiece[]): TrailPiece[] | null;
}

/** A cell between two points is dropped when its middle lies within this of the line between theirs (a diagonal's corner cell: 0.71). */
export const TRAIL_TOLERANCE = 0.75;
/** Two points of a straight stretch lie this far apart at most (across): a leg's aim is never farther than that past a point. */
export const TRAIL_SEGMENT_MAX = 12;
/** A step back onto one of this many last cells cuts the cells since (a wobble, a dead end walked into and out of). */
export const STEP_BACK_WINDOW = 8;
/** A landing this far or more under the last cell stood on is a fall (fallLog's 5: the walk's own moves drop 4 at most). */
export const TRAIL_FALL = LOGGED_FALL;
/** A move this long in one tick is a teleport (fallLog's TELEPORT): a pearl, a portal, a respawn. */
export const TRAIL_TELEPORT = 8;
/** A piece being walked is split after this many cells (the next begins on its last). */
export const SPLIT_CELLS = 4096;
/** The points kept of a world, the newest first. */
export const TRAIL_POINTS_MAX = 30000;

/** A walk follows the known way only to a goal this far off or farther (across). */
export const FOLLOW_FROM = 64;
/** ... and only a known way this long at least. */
export const FOLLOW_MIN = 32;
/** The known way begins at a point within this of the bot (across, and up or down). */
export const START_FLAT = 24;
export const START_DY = 6;
/** ... and ends at a point within this of the goal (across, and up or down when the goal has a height). */
export const END_FLAT = 16;
export const END_DY = 8;
/** Points of two pieces (or of one, not next to each other) this near are joined (across; one height apart at most). */
export const JOIN_FLAT = 3;
export const JOIN_DY = 1;
/** A fall's link: its foot this near the cell it fell from (across), and this deep at most (deeper: a fall a climb does not undo). */
export const FALL_LINK_FLAT = 6;
export const FALL_LINK_DY = 12;
/**
 * A known way is followed while it costs no more than this many times the straight line, and this many blocks (z25f's way back
 * from its fortress: about 1.45 times; a walk of 64 is sent 192 round at most).
 */
export const DETOUR_RATIO = 2.5;
export const DETOUR_SLACK = 32;
/** A leg aims this far along the way (blocks) at most; never past a link. */
export const LEG_AHEAD = 16;
/** Standing within this of a point is standing on it (a leg's goal is reached in a cell next to its point: up to 1.6 off). */
export const ON_POINT = 2.25;
/** A leg's aim: the points between within this of the straight line to it (across). */
export const LEG_LINE = 1;
/** After a leg that reached its point, the bot within this of it is on it. */
export const REACHED_NEAR = 3;
/** The bot rejoins the way at the nearest point ahead within this (across, and up or down). */
export const REJOIN_FLAT = 24;
export const REJOIN_DY = 8;
/** ... looked for among the points this far along from where it was, and a few behind. */
export const REJOIN_ALONG = 96;
export const REJOIN_BEHIND = 8;
/** A leg that fails: the walk of today to a point this far along, at most this many times a follow. */
export const DETOUR_AHEAD = 24;
export const DETOURS_MAX = 3;

/**
 * Costs of the route: the ground off the way (to the start, from the end), a join, a climb up a drop or a fall's link. The ground
 * off the way three times its length: the server test's first follow (OFF_WAY 2) began 24 off at a point the known way reached
 * over a hump 50 along, the first stretch the plugin's own walk across the cliff's top.
 */
const OFF_WAY_FACTOR = 3;
const JOIN_FACTOR = 1.5;
const JOIN_BASE = 1;
const CLIMB_COST = 3;
const RISE_COST = 4;
/** A point's joins: the nearest this many (points, and stretches). */
const JOINS_PER_POINT = 8;
/** The grid the stretches are looked up in (blocks). */
const SEG_GRID = 16;

const copy = (c: Cell): Cell => ({ x: c.x, y: c.y, z: c.z });
const same = (a: Cell, b: Cell): boolean => a.x === b.x && a.y === b.y && a.z === b.z;
type Across = { x: number; z: number };
const flat = (a: Across, b: Across): number => Math.hypot(a.x - b.x, a.z - b.z);
const dist = (a: Vec3Like, b: Vec3Like): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** A position's distance to a cell (its middle across, its floor up). */
const toCell = (p: Vec3Like, c: Cell): number => Math.hypot(p.x - (c.x + 0.5), p.y - c.y, p.z - (c.z + 0.5));
const flatToCell = (p: Across, c: Cell): number => Math.hypot(p.x - (c.x + 0.5), p.z - (c.z + 0.5));

/**
 * The raw recording's next cell (in place): the same as the last is nothing; one of the last STEP_BACK_WINDOW cut back to (the
 * cells since dropped); else added. What was done.
 */
export function addTrailCell(raw: Cell[], cell: Cell, window = STEP_BACK_WINDOW): "same" | "back" | "added" {
  const n = raw.length;
  if (n > 0 && same(raw[n - 1], cell)) return "same";
  for (let m = 1; m <= window && m < n; m++) {
    if (same(raw[n - 1 - m], cell)) {
      raw.length = n - m;
      return "back";
    }
  }
  raw.push(copy(cell));
  return "added";
}

const unitStep = (a: Cell, b: Cell): boolean => a.y === b.y && Math.abs(a.x - b.x) <= 1 && Math.abs(a.z - b.z) <= 1;

/** Where a cell's middle lies from the segment between two cells' middles: how far off it (across), and how far along (0 to 1). */
function offSegment(a: Cell, b: Cell, c: Cell): { off: number; t: number } {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  if (len2 === 0) return { off: flat(a, c), t: 0 };
  const t = ((c.x - a.x) * dx + (c.z - a.z) * dz) / len2;
  const u = Math.max(0, Math.min(1, t));
  return { off: Math.hypot(a.x + u * dx - c.x, a.z + u * dz - c.z), t };
}

/** Whether cells[i] to cells[j] is one straight stretch at one height (see the file's head). */
function straightRun(cells: readonly Cell[], i: number, j: number): boolean {
  const a = cells[i];
  const b = cells[j];
  if (b.y !== a.y || flat(a, b) > TRAIL_SEGMENT_MAX) return false;
  let lastT = 0;
  for (let k = i + 1; k <= j; k++) {
    if (!unitStep(cells[k - 1], cells[k])) return false;
    if (k === j) break;
    const { off, t } = offSegment(a, b, cells[k]);
    if (off > TRAIL_TOLERANCE || t < lastT - 1e-9 || t > 1 + 1e-9) return false;
    lastT = t;
  }
  return true;
}

/** The way's points: its first and last cell, and the ends of every straight stretch at one height between (the file's head). Pure. */
export function simplifyTrail(cells: readonly Cell[]): Cell[] {
  if (cells.length <= 2) return cells.map(copy);
  const out: Cell[] = [copy(cells[0])];
  let i = 0;
  while (i < cells.length - 1) {
    let k = i + 1;
    while (k + 1 < cells.length && straightRun(cells, i, k + 1)) k++;
    out.push(copy(cells[k]));
    i = k;
  }
  return out;
}

/** The way's length through its points (blocks). Pure. */
export function trailLength(points: readonly Cell[]): number {
  let n = 0;
  for (let i = 1; i < points.length; i++) n += dist(points[i - 1], points[i]);
  return n;
}

/** The points as text for the file: "x,y,z x,y,z ...". Pure. */
export function encodePoints(points: readonly Cell[]): string {
  return points.map((p) => `${p.x},${p.y},${p.z}`).join(" ");
}

/** The points read back (what does not read as three whole numbers left out). Pure. */
export function decodePoints(text: string): Cell[] {
  const out: Cell[] = [];
  for (const part of String(text ?? "").trim().split(/\s+/)) {
    const v = part.split(",").map(Number);
    if (v.length === 3 && v.every((n) => Number.isInteger(n))) out.push({ x: v[0], y: v[1], z: v[2] });
  }
  return out;
}

/** The newest pieces whose points come to `max` at most (a piece being walked is newest). Pure. */
export function prunePieces(pieces: readonly TrailPiece[], max = TRAIL_POINTS_MAX): TrailPiece[] {
  const newest = [...pieces].sort((a, b) => (b.ended ?? Infinity) - (a.ended ?? Infinity) || b.began - a.began);
  const kept: TrailPiece[] = [];
  let points = 0;
  for (const p of newest) {
    if (points + p.points.length > max) continue;
    points += p.points.length;
    kept.push(p);
  }
  return kept.sort((a, b) => a.began - b.began);
}

/** How a route's point is reached from the one before it. */
export type RouteVia = "start" | "walk" | "climb" | "join" | "fall" | "rise";

export interface RoutePoint extends Cell {
  via: RouteVia;
}

export interface TrailRoute {
  points: RoutePoint[];
  /** The way's length up to each point (blocks), from the first. */
  along: number[];
  /** The way's length (blocks) and its cost (with the ground to its start and from its end, the joins and climbs weighed). */
  length: number;
  cost: number;
  /** The bot to the first point, the last point to the goal. */
  startOff: number;
  endOff: number;
}

/** The goal of a walk: a height or none. */
export interface TrailGoal {
  x: number;
  y: number | null;
  z: number;
}

/** A binary heap of (cost, node). */
class Heap {
  private readonly costs: number[] = [];
  private readonly nodes: number[] = [];
  get size(): number {
    return this.costs.length;
  }
  push(cost: number, node: number): void {
    const c = this.costs;
    const n = this.nodes;
    c.push(cost);
    n.push(node);
    let i = c.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (c[p] <= c[i]) break;
      [c[p], c[i]] = [c[i], c[p]];
      [n[p], n[i]] = [n[i], n[p]];
      i = p;
    }
  }
  pop(): { cost: number; node: number } {
    const c = this.costs;
    const n = this.nodes;
    const top = { cost: c[0], node: n[0] };
    const lastC = c.pop() as number;
    const lastN = n.pop() as number;
    if (c.length > 0) {
      c[0] = lastC;
      n[0] = lastN;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < c.length && c[l] < c[m]) m = l;
        if (r < c.length && c[r] < c[m]) m = r;
        if (m === i) break;
        [c[m], c[i]] = [c[i], c[m]];
        [n[m], n[i]] = [n[i], n[m]];
        i = m;
      }
    }
    return top;
  }
}

/**
 * The known way from `from` to `goal` through the pieces (the file's head: every piece both ways, joins, a fall's link), or null
 * when no point lies within START_FLAT of the bot or END_FLAT of the goal, or none of those joins to one of these. Pure.
 */
export function trailRoute(pieces: ReadonlyArray<Pick<TrailPiece, "points" | "from" | "fellFrom">>, from: Vec3Like, goal: TrailGoal): TrailRoute | null {
  const nodes: Cell[] = [];
  const pieceOf: number[] = [];
  const indexOf: number[] = [];
  const starts: number[] = [];
  pieces.forEach((piece, p) => {
    starts.push(nodes.length);
    piece.points.forEach((c, i) => {
      nodes.push(c);
      pieceOf.push(p);
      indexOf.push(i);
    });
  });
  const n = nodes.length;
  if (n === 0) return null;
  const sources: Array<{ node: number; cost: number }> = [];
  const ends = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const c = nodes[i];
    if (flatToCell(from, c) <= START_FLAT && Math.abs(from.y - c.y) <= START_DY) sources.push({ node: i, cost: OFF_WAY_FACTOR * toCell(from, c) });
    const across = flatToCell(goal, c);
    if (across <= END_FLAT && (goal.y === null || Math.abs(goal.y - c.y) <= END_DY)) ends.set(i, OFF_WAY_FACTOR * (goal.y === null ? across : toCell(goal as Vec3Like, c)));
  }
  if (sources.length === 0 || ends.size === 0) return null;

  // The edges: to, cost, via.
  const edges: Array<Array<[number, number, RouteVia]>> = Array.from({ length: n }, () => []);
  for (let i = 1; i < n; i++) {
    if (pieceOf[i] !== pieceOf[i - 1]) continue;
    const a = nodes[i - 1];
    const b = nodes[i];
    const d = dist(a, b);
    // Up a drop of two or more (as walked: down) is a climb.
    edges[i - 1].push([i, d + (a.y - b.y < -1 ? CLIMB_COST * (b.y - a.y - 1) : 0), a.y - b.y < -1 ? "climb" : "walk"]);
    edges[i].push([i - 1, d + (b.y - a.y < -1 ? CLIMB_COST * (a.y - b.y - 1) : 0), b.y - a.y < -1 ? "climb" : "walk"]);
  }
  // A fall's link: from the cell it fell from (a point of another piece) to the piece's first point.
  const at = new Map<string, number[]>();
  const key = (c: Cell): string => `${c.x},${c.y},${c.z}`;
  for (let i = 0; i < n; i++) {
    const k = key(nodes[i]);
    const list = at.get(k);
    if (list) list.push(i);
    else at.set(k, [i]);
  }
  pieces.forEach((piece, p) => {
    if (piece.from !== "fall" || !piece.fellFrom || piece.points.length === 0) return;
    const foot = starts[p];
    const top = (at.get(key(piece.fellFrom)) ?? []).filter((i) => pieceOf[i] !== p);
    for (const t of top) {
      const dy = nodes[t].y - nodes[foot].y;
      const across = flat(nodes[t], nodes[foot]);
      if (dy <= 0 || dy > FALL_LINK_DY || across > FALL_LINK_FLAT) continue;
      edges[t].push([foot, dist(nodes[t], nodes[foot]), "fall"]);
      edges[foot].push([t, across + RISE_COST * dy, "rise"]);
    }
  });
  // Joins: points within JOIN_FLAT across and JOIN_DY up or down, of another piece or not next to each other.
  const grid = new Map<string, number[]>();
  const g = (x: number, z: number): string => `${Math.floor(x / JOIN_FLAT)},${Math.floor(z / JOIN_FLAT)}`;
  for (let i = 0; i < n; i++) {
    const k = g(nodes[i].x, nodes[i].z);
    const list = grid.get(k);
    if (list) list.push(i);
    else grid.set(k, [i]);
  }
  for (let i = 0; i < n; i++) {
    const c = nodes[i];
    const gx = Math.floor(c.x / JOIN_FLAT);
    const gz = Math.floor(c.z / JOIN_FLAT);
    const near: Array<[number, number]> = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (const j of grid.get(`${gx + dx},${gz + dz}`) ?? []) {
          if (j === i) continue;
          if (pieceOf[j] === pieceOf[i] && Math.abs(indexOf[j] - indexOf[i]) <= 1) continue;
          const o = nodes[j];
          if (Math.abs(o.y - c.y) > JOIN_DY) continue;
          const across = flat(c, o);
          if (across > JOIN_FLAT) continue;
          near.push([j, dist(c, o)]);
        }
      }
    }
    near.sort((a, b) => a[1] - b[1]);
    for (const [j, d] of near.slice(0, JOINS_PER_POINT)) edges[i].push([j, JOIN_FACTOR * d + JOIN_BASE, "join"]);
  }
  // Joins to a straight stretch (two points of a piece at one height): a point within JOIN_FLAT of it, to both its ends, the
  // cost to where it is nearest and along the stretch from there. Both ways.
  const segGrid = new Map<string, number[]>();
  for (let s = 0; s + 1 < n; s++) {
    if (pieceOf[s + 1] !== pieceOf[s] || nodes[s].y !== nodes[s + 1].y) continue;
    const a = nodes[s];
    const b = nodes[s + 1];
    for (let gx = Math.floor((Math.min(a.x, b.x) - JOIN_FLAT) / SEG_GRID); gx <= Math.floor((Math.max(a.x, b.x) + JOIN_FLAT) / SEG_GRID); gx++) {
      for (let gz = Math.floor((Math.min(a.z, b.z) - JOIN_FLAT) / SEG_GRID); gz <= Math.floor((Math.max(a.z, b.z) + JOIN_FLAT) / SEG_GRID); gz++) {
        const k = `${gx},${gz}`;
        const list = segGrid.get(k);
        if (list) list.push(s);
        else segGrid.set(k, [s]);
      }
    }
  }
  for (let i = 0; i < n; i++) {
    const c = nodes[i];
    const near: Array<[number, number, number]> = [];
    for (const s of segGrid.get(`${Math.floor(c.x / SEG_GRID)},${Math.floor(c.z / SEG_GRID)}`) ?? []) {
      // Not a stretch the point begins or ends, nor its neighbours'.
      if (pieceOf[s] === pieceOf[i] && s >= i - 2 && s <= i + 1) continue;
      const a = nodes[s];
      if (Math.abs(c.y - a.y) > JOIN_DY) continue;
      const { off, t } = offSegment(a, nodes[s + 1], c);
      if (off > JOIN_FLAT) continue;
      near.push([s, off, Math.max(0, Math.min(1, t))]);
    }
    near.sort((a, b) => a[1] - b[1]);
    for (const [s, off, u] of near.slice(0, JOINS_PER_POINT)) {
      const a = nodes[s];
      const b = nodes[s + 1];
      const length = flat(a, b);
      const base = JOIN_FACTOR * Math.hypot(off, c.y - a.y) + JOIN_BASE;
      edges[i].push([s, base + u * length, "join"], [s + 1, base + (1 - u) * length, "join"]);
      edges[s].push([i, base + u * length, "join"]);
      edges[s + 1].push([i, base + (1 - u) * length, "join"]);
    }
  }

  // Dijkstra from every start, to the cheapest end (its cost to the goal added).
  const best = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const via: RouteVia[] = new Array(n).fill("start");
  const heap = new Heap();
  for (const s of sources) {
    if (s.cost < best[s.node]) {
      best[s.node] = s.cost;
      heap.push(s.cost, s.node);
    }
  }
  let end = -1;
  let endCost = Infinity;
  while (heap.size > 0) {
    const { cost, node } = heap.pop();
    if (cost > best[node]) continue;
    if (cost >= endCost) break;
    const tail = ends.get(node);
    if (tail !== undefined && cost + tail < endCost) {
      endCost = cost + tail;
      end = node;
    }
    for (const [to, c, v] of edges[node]) {
      const next = cost + c;
      if (next < best[to]) {
        best[to] = next;
        prev[to] = node;
        via[to] = v;
        heap.push(next, to);
      }
    }
  }
  if (end < 0) return null;
  const chain: number[] = [];
  for (let i = end; i >= 0; i = prev[i]) chain.push(i);
  chain.reverse();
  const points: RoutePoint[] = chain.map((i, k) => ({ ...copy(nodes[i]), via: k === 0 ? "start" : via[i] }));
  const along: number[] = [0];
  for (let k = 1; k < points.length; k++) along.push(along[k - 1] + dist(points[k - 1], points[k]));
  const last = points[points.length - 1];
  return {
    points,
    along,
    length: along[along.length - 1],
    cost: endCost,
    startOff: toCell(from, points[0]),
    endOff: goal.y === null ? flatToCell(goal, last) : toCell(goal as Vec3Like, last)
  };
}

/** Why a walk from `from` to `goal` does not follow the route (see the file's head), or null when it does. Pure. */
export function followWhyNot(route: TrailRoute | null, from: Vec3Like, goal: TrailGoal): string | null {
  const straight = flat(from, goal);
  if (straight < FOLLOW_FROM) return `the goal ${Math.round(straight)} off, under ${FOLLOW_FROM}`;
  if (!route) return "no known way from near here to near the goal";
  if (route.length < FOLLOW_MIN) return `the known way ${Math.round(route.length)} long, under ${FOLLOW_MIN}`;
  if (route.cost > DETOUR_RATIO * straight + DETOUR_SLACK) return `the known way ${Math.round(route.length)} long, the straight line ${Math.round(straight)}`;
  return null;
}

/** A leg of the follow: the point the bot stands at (or rejoins at), and the point it aims at. */
export interface LegChoice {
  at: number;
  aim: number;
  /** Not on the way: the leg walks to `at` (the nearest point ahead). */
  rejoin: boolean;
}

/** Whether the points between `a` and `b` lie within LEG_LINE of the straight line between them (across). */
function inLine(points: readonly Cell[], a: number, b: number): boolean {
  for (let k = a + 1; k < b; k++) if (offSegment(points[a], points[b], points[k]).off > LEG_LINE) return false;
  return true;
}

/**
 * The next leg from `here`, the bot having got to the route's point `from` (see the file's head): on a point (the farthest of
 * those within ON_POINT among the points REJOIN_ALONG on and REJOIN_BEHIND back; `reached`, the point the last leg reached, when
 * the bot is within REACHED_NEAR of it), the aim LEG_AHEAD along at most, the points between on the line to it (LEG_LINE), and
 * never past a link (a link is a leg of its own); off it, the nearest of those points within REJOIN_FLAT and REJOIN_DY is
 * rejoined. "end": the route's end reached; null: the way lost (none within reach). Pure.
 */
export function nextLeg(route: Pick<TrailRoute, "points" | "along">, from: number, here: Vec3Like, reached: number | null = null): LegChoice | null | "end" {
  const { points, along } = route;
  const last = points.length - 1;
  const lo = Math.max(0, from - REJOIN_BEHIND);
  let on = -1;
  let near = -1;
  let nearD = Infinity;
  for (let k = lo; k <= last; k++) {
    if (k > from && along[k] - along[from] > REJOIN_ALONG) break;
    const c = points[k];
    const d = toCell(here, c);
    if (d <= ON_POINT) on = k;
    if (flatToCell(here, c) <= REJOIN_FLAT && Math.abs(here.y - c.y) <= REJOIN_DY && d < nearD) {
      nearD = d;
      near = k;
    }
  }
  if (reached !== null && reached > on && reached <= last && toCell(here, points[reached]) <= REACHED_NEAR) on = reached;
  if (on === last) return "end";
  if (on < 0) return near < 0 ? null : { at: near, aim: near, rejoin: true };
  // A link next is a leg of its own.
  if (points[on + 1].via !== "walk") return { at: on, aim: on + 1, rejoin: false };
  let aim = on + 1;
  while (aim + 1 <= last && points[aim + 1].via === "walk" && along[aim + 1] - along[on] <= LEG_AHEAD && inLine(points, on, aim + 1)) aim++;
  return { at: on, aim, rejoin: false };
}

/** The point DETOUR_AHEAD along from `at` (or the last). Pure. */
export function detourAim(route: Pick<TrailRoute, "points" | "along">, at: number): number {
  const last = route.points.length - 1;
  let k = at;
  while (k < last && route.along[k] - route.along[at] < DETOUR_AHEAD) k++;
  return k;
}

/** The words of the walk's result (25e: the only line the model reads of it). Pure. */
export function trailWords(walked: number, total: number, lost: string | null): string {
  const done = `followed the known way: ${Math.round(walked)} of ${Math.round(total)} blocks`;
  return lost ? `${done}; then lost it (${lost}), on from there as before` : done;
}
