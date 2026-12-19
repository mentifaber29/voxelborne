// The way under water (phase 4o, part C). The pathfinder plans no move down or up through water
// ("dont go underwater" in its moves; 4o.md, A: in a basin 30 deep, a goTo 20 down had no path), so
// under water the bot plans its own way through the water cells, swims it (forward, jump up, shift
// down, as a player does), and takes its air on the way: at the surface where the way passes it,
// from a door where it does not (underwater.ts). Or it digs a dry tunnel under the sea bed, when that
// is safer and not much longer.
import type { Bot } from "mineflayer";
import { goals, Movements } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { columnPull, holdsWater } from "./breathing";
import { carriedOf, doorMaking, knownTo } from "./doorPlan";
import { guarded, sleep, throwIfAborted, waitFor, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { roundPos, runGoal, stopNavigation } from "./nav";
import { equipUnlocked } from "./items";
import { workStart, working } from "./lag";
import { acrossOutOfReach, diveSpot, divePoint, ELDER_WANDER, inside, monumentBox, monumentKnobs, monumentNear, monumentZone, outToEdge, wayRound, zoneNear, type Box } from "./monument";
import { fatigueRefusal } from "./miningFatigue";
import { airFromDoor, airSeconds, doorsCarried, doorSpot, holdAirReflex, readyToWorkUnderWater, secondsToAir, SPRINT_SWIM, SWIM_ACROSS, SWIM_DOWN, SWIM_UP, wantSwimming, waterAbove } from "./underwater";
import { AIR_MARGIN_S, digUnderWater, pocketBreath, pocketSecondsAt, POCKET_STOP_MAX_S } from "./airPocket";
import { diveAim, diveRefusal } from "./lowWater";
import { pathTurn } from "./pathBudget";
import { BREATH_LOW, swimCellReached, swimCellsStretch, swimFastKnobs } from "./swimFast";
import { letGoStroke, legsThrough, strokeOf, strokeThroughLegs, strokeTick } from "./swimStroke";

type BlockAt = (p: Vec3) => Block | null;

/** The air a swim may spend between two breaths, in seconds: the 15 s less a margin for the stop. */
export const AIR_BUDGET = 11;

// 8h: nor a cell of a bubble column over magma (z2f-s2: the model's goTo swam into one, the column pulled the bot 8
// down in a second and a half): it pulls a swimmer down to the magma faster than swimming lifts (2.9 a second with jump
// held, measured), so no way runs through it; a plan that starts in one leaves it sideways.
function open(b: Block | null): boolean {
  return !!b && b.boundingBox === "empty" && !/lava|fire|magma/.test(b.name) && columnPull(b) !== "down";
}

function solid(b: Block | null): boolean {
  return !!b && b.boundingBox === "block";
}

/** The bot's body (feet and head cell) fits the cell, and it is in water there or stands on something. */
export function swimmable(blockAt: BlockAt, c: Vec3): boolean {
  const feet = blockAt(c);
  const head = blockAt(c.offset(0, 1, 0));
  if (!open(feet) || !open(head)) return false;
  // In water, on something, or over the water's surface (the bot floats there: a step off a shore).
  const below = blockAt(c.offset(0, -1, 0));
  return holdsWater(feet) || holdsWater(head) || solid(below) || holdsWater(below);
}

/**
 * The eyes in water with the feet in the cell: water in the head's cell, and over it more water or a
 * ceiling. A bot floating at the surface has its feet in the cell under the top water cell and its
 * eyes (1.62 up) above the water's 0.89, in air. Under a ceiling the head's water is full and the
 * eyes are in it (4o2: a flooded tunnel two high counted as air before).
 */
export function eyesWet(blockAt: BlockAt, c: Vec3): boolean {
  if (!holdsWater(blockAt(c.offset(0, 1, 0)))) return false;
  const over = blockAt(c.offset(0, 2, 0));
  return holdsWater(over) || (!!over && over.boundingBox === "block");
}

/** Seconds for a step, swimming: across and up (or down) at once, the slower of the two. */
export function stepSeconds(dx: number, dy: number, dz: number, wet = true): number {
  const h = Math.hypot(dx, dz);
  // Under water it swims (the swimming pose): across and up or down at once, looking where it goes;
  // straight up or down by jump or shift.
  if (wet) return h > 0 ? Math.max(h / SPRINT_SWIM, dy > 0 ? dy / 3.4 : -dy / SWIM_DOWN) : dy > 0 ? dy / SWIM_UP : -dy / SWIM_DOWN;
  // At the surface (no swimming pose): across 1.9, up with jump at once; down with shift after.
  const across = h / SWIM_ACROSS;
  return dy >= 0 ? Math.max(across, dy / SWIM_UP) : across + -dy / SWIM_DOWN;
}

/** The step's seconds by whether the eyes are under water at its end. */
function stepAt(blockAt: BlockAt, a: Vec3, b: Vec3): number {
  return stepSeconds(b.x - a.x, b.y - a.y, b.z - a.z, eyesWet(blockAt, b));
}

const NEIGHBOURS: Vec3[] = [];
for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) if (dx || dy || dz) NEIGHBOURS.push(new Vec3(dx, dy, dz));

/** A step through no corner: every cell of the box between the two fits the body. */
function stepFits(blockAt: BlockAt, from: Vec3, d: Vec3): boolean {
  for (const ox of d.x ? [0, d.x] : [0]) for (const oy of d.y ? [0, d.y] : [0]) for (const oz of d.z ? [0, d.z] : [0]) {
    if (!ox && !oy && !oz) continue;
    const c = from.offset(ox, oy, oz);
    const feet = blockAt(c);
    const head = blockAt(c.offset(0, 1, 0));
    if (!open(feet) || !open(head)) return false;
  }
  return true;
}

export interface SwimPath {
  cells: Vec3[];
  /** Seconds to swim it. */
  seconds: number;
}

/**
 * The quickest way through water (and air where the bot stands) from `from` to a cell `isGoal`
 * accepts, by the swim's seconds; the eyes under water cost a fifth more, so of two ways as quick
 * the one along the surface. Null when there is none within `maxNodes` cells.
 */
export async function planSwim(blockAt: BlockAt, from: Vec3, toward: Vec3Like, isGoal: (c: Vec3) => boolean, options: { floorBias?: number; maxNodes?: number; wetFactor?: number; maxMs?: number; sliceMs?: number; maxSeconds?: number } = {}): Promise<SwimPath | null> {
  const maxNodes = options.maxNodes ?? 60000;
  const floorBias = options.floorBias ?? 0;
  const wetFactor = options.wetFactor ?? 1.2;
  // A plan held the bot's event loop while it ran: no physics, no reflex (4o: a far ocean run's bot
  // drowned so, then timed out on the server). It searches in slices of 20 ms with the loop let go
  // between, and gives up after 3 s in all.
  const deadline = Date.now() + (options.maxMs ?? 3000);
  const sliceMs = options.sliceMs ?? 20;
  let sliceEnd = Date.now() + sliceMs;
  let endSlice = workStart("the swim's plan");
  try {
  const start = from.floored();
  const k = (c: Vec3): string => `${c.x},${c.y},${c.z}`;
  // The estimate to go: at the swim's own speeds; along the surface (a high wetFactor) at the
  // surface's, or the search spreads over the whole sea before it gets there.
  const surface = wetFactor >= 2;
  // Under water with the eyes' fifth more in it (tight: a dive straight down 30 searched a cone of
  // equal ways for over 400 ms with 0.9 of the bare speed).
  const h = (c: Vec3): number => stepSeconds(toward.x - (c.x + 0.5), toward.y - c.y, toward.z - (c.z + 0.5), !surface) * (surface ? 0.95 : Math.min(wetFactor, 1.2) * 0.95);
  const g = new Map<string, number>([[k(start), 0]]);
  const parent = new Map<string, Vec3>();
  // A binary heap on f.
  const heap: Array<{ c: Vec3; f: number }> = [{ c: start, f: h(start) }];
  const push = (c: Vec3, f: number): void => {
    heap.push({ c, f });
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p].f <= heap[i].f) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = (): { c: Vec3; f: number } | undefined => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length > 0 && last) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l].f < heap[m].f) m = l;
        if (r < heap.length && heap[r].f < heap[m].f) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const closed = new Set<string>();
  let expanded = 0;
  while (heap.length > 0 && expanded < maxNodes) {
    const { c } = pop()!;
    const ck = k(c);
    if (closed.has(ck)) continue;
    closed.add(ck);
    expanded++;
    if (expanded % 50 === 0 && Date.now() > sliceEnd) {
      if (Date.now() > deadline) return null;
      endSlice();
      await new Promise((resolve) => setImmediate(resolve));
      endSlice = workStart("the swim's plan");
      sliceEnd = Date.now() + sliceMs;
    }
    if (isGoal(c)) {
      const cells = [c];
      for (let p = parent.get(ck); p; p = parent.get(k(p))) cells.unshift(p);
      return { cells, seconds: g.get(ck) ?? 0 };
    }
    const gc = g.get(ck) ?? 0;
    // 6i: no way past this many seconds is wanted (the air reflex's quick look for the nearest air).
    if (options.maxSeconds !== undefined && gc > options.maxSeconds) continue;
    for (const d of NEIGHBOURS) {
      const n = c.plus(d);
      const nk = k(n);
      if (closed.has(nk) || !swimmable(blockAt, n) || !stepFits(blockAt, c, d)) continue;
      // Up through air without water or a step to stand on is a jump the bot cannot make.
      if (d.y > 0 && !holdsWater(blockAt(c)) && !holdsWater(blockAt(n)) && !holdsWater(blockAt(c.offset(0, 1, 0)))) continue;
      const wet = eyesWet(blockAt, n);
      // With floorBias: open water far from anything to stand a door on costs more, so a long way
      // under water keeps near the floor, where the air stops can be made.
      const far = wet && floorBias > 0 && !solid(blockAt(n.offset(0, -1, 0))) && !solid(blockAt(n.offset(0, -2, 0)));
      const cost = stepSeconds(d.x, d.y, d.z, wet) * (wet ? wetFactor : 1) + (far ? floorBias : 0);
      const ng = gc + cost;
      if (ng < (g.get(nk) ?? Infinity)) {
        g.set(nk, ng);
        parent.set(nk, c);
        push(n, ng + h(n));
      }
    }
  }
  return null;
  } finally {
    endSlice();
  }
}

/**
 * 8h: a lookup that reads each cell once (a plan looks at a cell for every neighbour, step and corner around it; the
 * bot's blockAt makes a block each time). For the air reaction's look for the nearest air and the dive under a ceiling
 * only: z2f-s2's drills, under the test's load the look's 600 ms ran out short of the air 4.3 s off, which the same look
 * finds in 50 ms over the fixture's array.
 */
function memoBlocks(blockAt: BlockAt): BlockAt {
  const seen = new Map<string, Block | null>();
  return (p) => {
    const key = `${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`;
    let b = seen.get(key);
    if (b === undefined) {
      b = blockAt(p);
      seen.set(key, b);
    }
    return b;
  };
}

/** The stretches of a path with the eyes under water: first and last index, and their seconds. */
export function wetStretches(blockAt: BlockAt, cells: Vec3[]): Array<{ from: number; to: number; seconds: number }> {
  const out: Array<{ from: number; to: number; seconds: number }> = [];
  let cur: { from: number; to: number; seconds: number } | null = null;
  for (let i = 0; i < cells.length; i++) {
    const wet = eyesWet(blockAt, cells[i]);
    const dt = i === 0 ? 0 : stepAt(blockAt, cells[i - 1], cells[i]);
    if (wet) {
      if (!cur) cur = { from: i, to: i, seconds: 0 };
      cur.to = i;
      cur.seconds += dt;
    } else if (cur) {
      cur.seconds += dt;
      out.push(cur);
      cur = null;
    }
  }
  if (cur) out.push(cur);
  return out;
}

/** Door stops a stretch of this many seconds under water needs, at most AIR_BUDGET between breaths. */
export function stopsFor(seconds: number, airAtStart = AIR_BUDGET): number {
  return seconds <= airAtStart ? 0 : Math.ceil((seconds - airAtStart) / AIR_BUDGET);
}

/**
 * Whether stops at most AIR_BUDGET apart can be made along the stretch: a door spot (on or beside
 * the way) every AIR_BUDGET seconds. Returns the indices of the stops, or null when some part of the
 * stretch is longer than that without a spot.
 */
export function doorStops(blockAt: BlockAt, cells: Vec3[], stretch: { from: number; to: number }, airAtStart = AIR_BUDGET): number[] | null {
  const stops: number[] = [];
  let since = 0;
  let budget = airAtStart;
  let lastSpot = -1;
  let sinceSpot = 0;
  for (let i = stretch.from + 1; i <= stretch.to + 1 && i < cells.length; i++) {
    const dt = stepAt(blockAt, cells[i - 1], cells[i]);
    since += dt;
    sinceSpot += dt;
    if (doorSpot(blockAt, { x: cells[i - 1].x + 0.5, y: cells[i - 1].y, z: cells[i - 1].z + 0.5 })) {
      lastSpot = i - 1;
      sinceSpot = dt;
    }
    if (since > budget) {
      if (lastSpot < 0 || stops.includes(lastSpot)) return null;
      stops.push(lastSpot);
      since = sinceSpot;
      budget = AIR_BUDGET;
    }
  }
  return stops;
}

/** Never dug to open a way into water: what will not break, or a container of the world's. */
const NOT_OPENED = /^(bedrock|barrier|obsidian|crying_obsidian|reinforced_deepslate|end_portal_frame|spawner|chest|trapped_chest|barrel)$/;

/**
 * From a dry place to a target in water close by (a drop floating in a flooded cell beside a dry
 * tunnel, 4o2): the solid cells on the straight way, at the feet's and the head's height, before
 * the first water. A player digs them and steps into the water. Null when no water is reached within
 * 5 blocks, or a cell will not break, or (11q) that water lies over the head's cell: dug into from below it falls
 * down the opening onto the bot and fills the way it came by (z11a-s7, 50.2 min: from the top of goTo's tower at
 * y 41, one cell wide, the four cells up to an aquifer's pocket at y 48 dug, its water down the shaft for 38 min).
 */
export function openingToward(blockAt: BlockAt, feet: Vec3Like, target: Vec3Like): Vec3[] | null {
  const from = new Vec3(feet.x, feet.y, feet.z);
  const to = new Vec3(target.x, target.y, target.z);
  const d = to.minus(from);
  const n = Math.max(1, Math.ceil(d.norm() / 0.25));
  const cells: Vec3[] = [];
  const seen = new Set<string>();
  const headY = Math.floor(from.y) + 1;
  for (let k = 1; k <= n; k++) {
    const q = from.plus(d.scaled(k / n));
    if (q.distanceTo(from) > 5) return null;
    let wet = false;
    for (const dy of [0, 1]) {
      const c = q.offset(0, dy, 0).floored();
      const b = blockAt(c);
      if (!b) return null;
      if (holdsWater(b)) {
        if (c.y > headY) return null;
        wet = true;
      } else if (b.boundingBox === "block") {
        if (NOT_OPENED.test(b.name)) return null;
        const key = `${c.x},${c.y},${c.z}`;
        if (!seen.has(key)) {
          seen.add(key);
          cells.push(c);
        }
      }
    }
    if (wet) return cells.length > 0 && cells.length <= 4 ? cells : null;
  }
  return null;
}

/** What a pocket stop needs to know of the bot: its tools and effects (the dig's speed). */
export interface PocketKit {
  items: Array<{ name: string; type: number }>;
  effects?: unknown;
}

/**
 * Without doors (4o2): stops at ceiling pockets dug on the way, at most AIR_BUDGET apart with the
 * pocket's dig counted in (at most POCKET_STOP_MAX_S), at cells on the floor under a ceiling that
 * keeps the water out. The indices of the stops, or null when some part has no such cell in time.
 */
export function pocketStops(blockAt: BlockAt, cells: Vec3[], stretch: { from: number; to: number }, kit: PocketKit, airAtStart = AIR_BUDGET): number[] | null {
  const stops: number[] = [];
  let since = 0;
  let budget = airAtStart - POCKET_STOP_MAX_S;
  let lastSpot = -1;
  let sinceSpot = 0;
  const spot = (c: Vec3): boolean => solid(blockAt(c.offset(0, -1, 0))) && pocketSecondsAt(blockAt, c, kit.items, kit.effects) !== null;
  for (let i = stretch.from + 1; i <= stretch.to + 1 && i < cells.length; i++) {
    const dt = stepAt(blockAt, cells[i - 1], cells[i]);
    since += dt;
    sinceSpot += dt;
    if (spot(cells[i - 1])) {
      lastSpot = i - 1;
      sinceSpot = dt;
    }
    if (since > budget) {
      if (lastSpot < 0 || stops.includes(lastSpot)) return null;
      stops.push(lastSpot);
      since = sinceSpot;
      budget = AIR_BUDGET - POCKET_STOP_MAX_S;
    }
  }
  return stops;
}

export interface SwimResult {
  position: Vec3Like;
  distance: number;
  /** How the bot got its air on the way. */
  air: string[];
  way: "swim" | "tunnel" | "dive";
}

/** The wet seconds from index i to the next cell with the eyes out of water (or to the end). */
function wetAhead(blockAt: BlockAt, cells: Vec3[], i: number): number {
  let t = 0;
  for (let j = i + 1; j < cells.length; j++) {
    t += stepAt(blockAt, cells[j - 1], cells[j]);
    if (!eyesWet(blockAt, cells[j])) return t;
  }
  return t;
}

/** Seconds to the next door spot after index i on the path, and whether there is one before air. */
function nextSpotAhead(blockAt: BlockAt, cells: Vec3[], i: number, isSpot?: (c: Vec3) => boolean): number {
  let t = 0;
  const spot = isSpot ?? ((c: Vec3) => doorSpot(blockAt, { x: c.x + 0.5, y: c.y, z: c.z + 0.5 }) !== null);
  for (let j = i + 1; j < cells.length; j++) {
    t += stepAt(blockAt, cells[j - 1], cells[j]);
    if (!eyesWet(blockAt, cells[j]) || spot(cells[j])) return t;
  }
  return Infinity;
}

/** Up into the air over a cell (a pocket in the ceiling), kept under it, until the air is full; what it did, or null. */
async function riseInto(ctx: ActionContext, cell: Vec3): Promise<string | null> {
  const { bot } = ctx;
  const before = bot.oxygenLevel ?? 0;
  const under = new Vec3(cell.x + 0.5, 0, cell.z + 0.5);
  const wet = (): boolean => holdsWater(bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored()));
  try {
    bot.clearControlStates();
    bot.setControlState("jump", true);
    const deadline = Date.now() + 3000;
    while (wet() && Date.now() < deadline) {
      const p = bot.entity.position;
      const off = Math.hypot(under.x - p.x, under.z - p.z);
      if (off > 0.2) await bot.lookAt(new Vec3(under.x, p.y + 1.62, under.z), true);
      bot.setControlState("forward", off > 0.2);
      await sleep(ctx, 50);
    }
    bot.setControlState("forward", false);
    if (wet()) return null;
    await waitFor(ctx, () => (bot.oxygenLevel ?? 20) >= 19, 5000, 100);
  } finally {
    bot.clearControlStates();
  }
  return `a breath in the pocket at (${cell.x}, ${cell.y + 2}, ${cell.z}): the air ${before} to ${bot.oxygenLevel}/20`;
}

/** 8h: the bot's box (0.6 wide, 1.8 high, as mineflayer's physics moves it, the swimming pose too) with its feet at `q`. */
const BOX_HALF = 0.3;
const BOX_HIGH = 1.8;

/**
 * 8h: the line's box a little wider than the bot's: the follower steers the box at the line, not along it (the water's
 * drift, a turn's swing), and a box that grazes a corner is held there and lifted by the water into a lip over it.
 */
const LINE_MARGIN = 0.05;

/** 8h: no cell the box at `q` (`half` its half width) reaches into is closed to it (a block, lava, a column over magma); pure. */
export function boxOpenAt(blockAt: BlockAt, q: Vec3Like, half = BOX_HALF, ignore?: Set<string>): boolean {
  return closedInBox(blockAt, q, half, ignore, true).length === 0;
}

/** 8h: the cells closed to the box at `q` (`half` its half width), but those in `ignore`; the first only with `first`. */
function closedInBox(blockAt: BlockAt, q: Vec3Like, half: number, ignore?: Set<string>, first = false): string[] {
  const e = 1e-3;
  const out: string[] = [];
  for (let x = Math.floor(q.x - half + e); x <= Math.floor(q.x + half - e); x++) {
    for (let y = Math.floor(q.y + e); y <= Math.floor(q.y + BOX_HIGH - e); y++) {
      for (let z = Math.floor(q.z - half + e); z <= Math.floor(q.z + half - e); z++) {
        const key = `${x},${y},${z}`;
        if (ignore?.has(key) || open(blockAt(new Vec3(x, y, z)))) continue;
        out.push(key);
        if (first) return out;
      }
    }
  }
  return out;
}

/**
 * The segment from `p` to the cell's middle runs through cells the body fits (sampled every 0.3), and (8h, with `box`:
 * the air reaction's swims) the box itself fits all along it (sampled every 0.2, and LINE_MARGIN wider). z2f-s2's last
 * air reaction: the way ran under a lip of stone at the head's height (down a cell, under it, up a column to the air),
 * the follower aimed at a cell past the lip in a line that only a point passed, the box pressed into the corner under
 * the lip for 5 s at 6 of 20 of air (sprint-swimming, the water's lift on a box against a wall raising it into the lip),
 * and the bot drowned three blocks under the air.
 */
export function clearLine(blockAt: BlockAt, p: Vec3, cell: Vec3, box = false): boolean {
  const to = cell.offset(0.5, 0.05, 0.5);
  const d = to.minus(p);
  const n = Math.max(1, Math.ceil(d.norm() / 0.3));
  for (let k = 1; k <= n; k++) {
    const q = p.plus(d.scaled(k / n));
    if (!swimmable(blockAt, q.floored()) && !swimmable(blockAt, q.offset(0, 0.4, 0).floored())) return false;
  }
  if (!box) return true;
  // The margin only for what the box comes near on the way: a wall it touches where it is now (pressed under a ceiling,
  // along a wall) is no reason against a line away from it or along it; the box itself all the way.
  const touching = new Set(closedInBox(blockAt, p, BOX_HALF + LINE_MARGIN));
  const m = Math.max(1, Math.ceil(d.norm() / 0.2));
  for (let k = 1; k <= m; k++) {
    const q = p.plus(d.scaled(k / m));
    if (!boxOpenAt(blockAt, q) || !boxOpenAt(blockAt, q, BOX_HALF + LINE_MARGIN, touching)) return false;
  }
  return true;
}

/** 8h: off the way's lane by this much, a box whose next step is no straight line is steered back into it first. */
const CENTRED = 0.15;
/** 8h: how far on along the lane the steering aims, past the point nearest the box. */
const LANE_AHEAD = 0.3;

/**
 * 8h: where to steer a box `p` off the lane from cell `a` to cell `b` (the line between their middles at the feet's
 * height): the lane's point nearest it, LANE_AHEAD on toward `b`; null when the box is in the lane (within CENTRED).
 */
export function laneTarget(a: Vec3, b: Vec3, p: Vec3Like): Vec3 | null {
  const from = a.offset(0.5, 0, 0.5);
  const ab = b.offset(0.5, 0, 0.5).minus(from);
  const len = ab.norm();
  if (len === 0) return null;
  const t = Math.max(0, Math.min(len, (p.x - from.x) * (ab.x / len) + (p.y - from.y) * (ab.y / len) + (p.z - from.z) * (ab.z / len)));
  const near = from.plus(ab.scaled(t / len));
  if (Math.hypot(near.x - p.x, near.y - p.y, near.z - p.z) <= CENTRED) return null;
  return from.plus(ab.scaled(Math.min(len, t + LANE_AHEAD) / len));
}

/**
 * Swims `cells`, steering at the furthest cell ahead in a clear line: across with forward, up with
 * jump, down with shift (and no forward while much is left to go down: shift slows the swim across
 * to a third). Takes air where it must: when the air left would not last to the next air, and the
 * next door spot ahead is further than the air too (or the air is at 10 or less), a door here
 * (underwater.ts). Without doors it never starts a stretch longer than the air (planned before).
 */
async function followSwim(ctx: ActionContext, cells: Vec3[], air: string[], pockets = false, forAir = false): Promise<"done" | "stuck"> {
  const { bot } = ctx;
  const blockAt: BlockAt = (p) => bot.blockAt(p);
  const doors = doorsCarried(bot) > 0;
  // Its own air stops on the way (doors, or without them ceiling pockets, 4o2): the reflex's early trigger waits.
  const stopping = doors || pockets;
  if (stopping) holdAirReflex(bot, true);
  const kit: PocketKit = { items: bot.inventory.items(), effects: bot.entity.effects };
  const pocketSpot = (c: Vec3): boolean => solid(blockAt(c.offset(0, -1, 0))) && pocketSecondsAt(blockAt, c, kit.items, kit.effects) !== null;
  let i = 0;
  let best = Infinity;
  let progressAt = Date.now();
  let kept = false;
  try {
    for (;;) {
      throwIfAborted(ctx);
      const p = bot.entity.position;
      const last = cells.length - 1;
      // Reached cells: the furthest within reach of the feet, ahead of the last reached.
      // swim1: with the stroke (swimStroke.ts) the body lies in the pose over the plan's surface cells: reached by their head's cell.
      const stroking = strokeOf(bot) === "own";
      for (let j = Math.min(last, i + 8); j > i; j--) {
        const c = cells[j];
        if (swimCellReached(c, p, stroking)) {
          i = j;
          break;
        }
      }
      const end = cells[last];
      if (i === last && stroking && legsThrough(bot)) {
        // swim1: a leg of swimAcross with another after it, ended in the pose: the stroke kept over to the next leg.
        kept = true;
        return "done";
      }
      if (i === last && Math.hypot(end.x + 0.5 - p.x, end.z + 0.5 - p.z) < 0.4 && Math.abs(end.y - p.y) < 0.5) return "done";
      // Under an air pocket in a flooded tunnel's ceiling (one dug on the way in): the plan counts it as
      // air, but swimming level under it gives none. Up into it for a full breath (4o2: the way back
      // passed under one and dug a new pocket at 5 of 20).
      const here = cells[i];
      if (holdsWater(blockAt(here.offset(0, 1, 0))) && solid(blockAt(here.offset(0, 3, 0))) && !eyesWet(blockAt, here) && (bot.oxygenLevel ?? 20) < 18 && holdsWater(bot.blockAt(p.offset(0, 1.62, 0).floored()))) {
        const r = await riseInto(ctx, here);
        if (r) air.push(r);
        progressAt = Date.now();
      }
      // Air on the way.
      if (holdsWater(bot.blockAt(p.offset(0, 1.62, 0).floored())) && stopping) {
        const left = airSeconds(bot.oxygenLevel ?? 20) - 1 - (doors ? 0 : POCKET_STOP_MAX_S);
        const spotHere = doors ? doorSpot(blockAt, p) !== null : pocketSpot(p.floored());
        if (wetAhead(blockAt, cells, i) > left && (nextSpotAhead(blockAt, cells, i, doors ? undefined : pocketSpot) > left - 1.5 || (bot.oxygenLevel ?? 20) <= (doors ? 10 : 14)) && spotHere) {
          letGoStroke(bot, "own");
          bot.clearControlStates();
          const r = doors ? await airFromDoor(ctx) : await pocketBreath(ctx);
          air.push(r.text);
          if (!r.breathed) return "stuck";
          progressAt = Date.now();
          continue;
        }
      }
      // The furthest cell ahead in a clear line, at most 6 on.
      let j = Math.min(last, i + 1);
      for (let k = Math.min(last, i + 6); k > i + 1; k--) {
        if (clearLine(blockAt, p, cells[k], forAir)) {
          j = k;
          break;
        }
      }
      // 8h, the air reaction's swims (`forAir`): not even the next cell in a straight line for the box (off the way by a
      // corner, or risen under a lip): back into the way's lane first, the line between the middles of the cell reached
      // and the next (each step of the plan fits the box along it, stepFits), a little on along it, then on (z2f-s2's
      // drills: the box pressed 2.6 s against a corner past the lip, then 3.6 s up under the next lip, the air going).
      const lane = forAir && j === i + 1 && !clearLine(blockAt, p, cells[j], true) ? laneTarget(cells[i], cells[j], p) : null;
      const centring = lane !== null;
      const target = lane ?? cells[j].offset(0.5, 0, 0.5);
      const across = Math.hypot(target.x - p.x, target.z - p.z);
      const dy = target.y - p.y;
      const d = across + Math.abs(dy) + (last - j) * 0.5;
      if (d < best - 0.2) {
        best = d;
        progressAt = Date.now();
      } else if (Date.now() - progressAt > 3000) return "stuck";
      const yaw = Math.atan2(-(target.x - p.x), -(target.z - p.z));
      const wetEyes = holdsWater(bot.blockAt(p.offset(0, 1.62, 0).floored()));
      if (wetEyes && across >= 1.2 && eyesWet(blockAt, cells[j]) && !centring) {
        // Swimming as a player does under water: sprinting, looking where it goes, up or down at once.
        letGoStroke(bot, "own");
        wantSwimming(bot);
        await bot.look(yaw, Math.max(-1.2, Math.min(1.2, Math.atan2(dy, across))), true);
        bot.setControlState("sneak", false);
        bot.setControlState("jump", false);
        bot.setControlState("sprint", true);
        bot.setControlState("forward", true);
      } else if (swimFastKnobs.ownSwim && !forAir && !centring && (await strokeOwn(bot, cells, i, yaw))) {
        // swim1: at the surface of open water, the plan's cells on at the surface for STROKE_FROM: the stroke swims them.
      } else {
        letGoStroke(bot, "own");
        bot.setControlState("sprint", false);
        // 6i: up through a cell over it, the box kept in the column's middle (off it, the head catches on the
        // rim: a chimney 1 wide in p1's flooded cave took 5.3 s for a plan of 1.2 s, the air down to 1).
        const rising = dy > 0.5 && across < 0.6;
        const within = centring ? CENTRED * 0.6 : rising ? 0.12 : j === last ? 0.25 : 0.35;
        if (across > Math.min(0.15, within)) await bot.look(yaw, 0, true);
        // Shift swims down in water; on land it would hold the bot at an edge it should step off.
        const feetWet = holdsWater(bot.blockAt(p.floored()));
        const down = dy < -0.35 && feetWet;
        // On a ledge with the way down beside it (a lake's shallow shelf by its deep part): sneaking
        // on the ground keeps the body on the ledge's edge, as it keeps a player on a block's, and it
        // never sank (w5c's lake test: stuck at the surface, the body on the shelf by a few
        // hundredths). Off the ledge forward without it; in water the step off is a sinking.
        const ledge = down && bot.entity.onGround && across > 0.05;
        bot.setControlState("sneak", down && !ledge);
        bot.setControlState("forward", ledge || ((across > within || (!feetWet && dy < -0.35)) && !(down && dy < -1.2 && across < 3)));
        // Up, or holding the depth against the sinking. 6i: along the surface (the cell's eyes out of the
        // water) with the eyes under it, jump held, as a player holds the space bar there: the head out,
        // no air lost (z1b A: goTo's crossing legs cut by the air reflex, 19 programs in a run).
        bot.setControlState("jump", dy > 0.15 || (wetEyes && feetWet && dy > -0.9 && !eyesWet(blockAt, cells[j])));
      }
      await sleep(ctx, 50);
    }
  } finally {
    if (!kept) letGoStroke(bot, "own");
    bot.clearControlStates();
    if (kept) {
      bot.setControlState("sprint", true);
      bot.setControlState("forward", true);
    }
    if (stopping) holdAirReflex(bot, false);
  }
}

/**
 * swim1: a tick of the stroke on the swim's own way (followSwim): the body at the surface of open water and the plan's cells
 * from the next on at the surface (swimCellsStretch); the yaw this steering's, forward held. False (nothing set) where it
 * does not swim. A stretch that runs to the plan's end with a leg of swimAcross after it is swum to its end (legsThrough).
 */
async function strokeOwn(bot: Bot, cells: Vec3[], i: number, yaw: number): Promise<boolean> {
  const stretch = swimCellsStretch((p) => bot.blockAt(p), bot.entity.position, cells, i + 1);
  if (!stretch) return false;
  const left = stretch.toEnd && legsThrough(bot) ? Infinity : stretch.left;
  if (Math.abs(bot.entity.yaw - yaw) > 1e-3) await bot.look(yaw, bot.entity.pitch, true);
  if (!strokeTick(bot, left, "own")) return false;
  bot.setControlState("forward", true);
  return true;
}

// 5s: the nearest air through the water, by the swim's own plan. In 5p's r1 R168 (548 s) the
// bot drowned with the whole kit at the foot of a flooded shaft: the program had set a crafting
// table one block under the pool's surface, over the shaft, and the air reflex (at 6 of 20) had no
// way: no ceiling pocket (open air over the table), floating 2 over the floor (no nook, no shaft),
// the trail's last air was the table's cell, and the swim straight up pressed against the table for
// 9 s ("still under water") while the surface lay one block aside. A player swims round the block.

/**
 * 6i: the cells the bot's box (0.6 wide) overlaps at its feet's height, its centre's first. A box off
 * the middle of its cell reaches into the cells beside by up to 0.3: under a block over one of them (a
 * bridge laid in the water's top row, a cave ceiling's corner) the head stops there though the centre's
 * column is open (5m3 g and i: five drownings pinned so, 0.2 under the surface).
 */
export function boxCells(p: Vec3Like): Vec3[] {
  const y = Math.floor(p.y);
  const out: Vec3[] = [new Vec3(Math.floor(p.x), y, Math.floor(p.z))];
  for (const x of [Math.floor(p.x - 0.299), Math.floor(p.x + 0.299)]) {
    for (const z of [Math.floor(p.z - 0.299), Math.floor(p.z + 0.299)]) {
      if (!out.some((c) => c.x === x && c.z === z)) out.push(new Vec3(x, y, z));
    }
  }
  return out;
}

/**
 * 6i: the water over the box's centre opens to the air, but a block over a cell beside that the box
 * reaches into lies between the head and that air: the swim straight up stops at it (5m3 i: pinned at
 * y 41.2 under a corner of diorite, the centre's column open to air at 44).
 */
export function caughtAtEdge(blockAt: BlockAt, p: Vec3Like): boolean {
  const cells = boxCells(p);
  if (cells.length < 2) return false;
  const eye = { x: p.x, y: p.y + 1.62, z: p.z };
  const above = waterAbove(blockAt, eye);
  if (!above.open) return false;
  const airY = Math.floor(eye.y) + above.cells;
  const head = Math.floor(p.y + 1.8);
  return cells.slice(1).some((c) => {
    for (let y = head; y <= airY; y++) if (solid(blockAt(new Vec3(c.x, y, c.z)))) return true;
    return false;
  });
}

/** 8h: the cells the look for the nearest air goes through at most (before, 3000). */
export const AIR_LOOK_NODES = 20000;

/** The plan to the nearest cell where the eyes are out of the water (the surface, or a dry cell), within `maxSeconds`; null when none. */
export async function planToAir(bot: Bot, maxSeconds: number): Promise<SwimPath | null> {
  const blockAt: BlockAt = memoBlocks((p) => bot.blockAt(p));
  const from = bot.entity.position;
  // 6i: the start's own cell gives air (the surface right over it) but the eyes are in the water: the
  // box caught under the edge of a block over a cell beside, or just under the surface. Into the cell's
  // middle and up (before, the start counted as the air found, and there was no plan).
  if (holdsWater(bot.blockAt(from.offset(0, 1.62, 0).floored())) && !eyesWet(blockAt, from.floored())) return { cells: [from.floored()], seconds: 0.6 };
  // 8h: a look round the bot as far as the air lasts (z2f-s2: in a flooded cavern 25 across the air 16 cells and 4.3 s
  // off was beyond 3000 cells; with no air on the trail the reaction found no way and the bot drowned where it was;
  // 6000 reach it, in 40 ms). The look stops at the first air (the nearest), and past `maxSeconds`.
  const plan = await planSwim(blockAt, from, from, (c) => !eyesWet(blockAt, c), { maxNodes: AIR_LOOK_NODES, maxMs: 600, wetFactor: 1, maxSeconds });
  if (plan && plan.cells.length >= 2 && plan.seconds <= maxSeconds) return plan;
  // 7e: in wide water the look round the bot runs out of cells before it reaches air 13 up (z1n-s8: under the sea's ice,
  // two cells from its open water, "none within 4 s"): again, steered at the nearest column of water open to the air.
  const hole = nearestOpenColumn(blockAt, from.offset(0, 1.62, 0));
  if (!hole) return null;
  const steered = await planSwim(blockAt, from, hole, (c) => !eyesWet(blockAt, c), { maxNodes: 3000, maxMs: 400, wetFactor: 1, maxSeconds });
  return steered && steered.cells.length >= 2 && steered.seconds <= maxSeconds ? steered : null;
}

/** 7e: columns looked at round the eyes, each way across, for the nearest open to the air. */
const HOLE_ACROSS = 8;

/**
 * 7e: the top water cell of the nearest column (within HOLE_ACROSS across, by the swim's seconds) whose water
 * over the eyes' height opens to the air, the eyes' own column too; null when there is none (a flooded cave).
 */
export function nearestOpenColumn(blockAt: BlockAt, eye: Vec3Like): Vec3 | null {
  let best: { at: Vec3; s: number } | null = null;
  for (let dx = -HOLE_ACROSS; dx <= HOLE_ACROSS; dx++) {
    for (let dz = -HOLE_ACROSS; dz <= HOLE_ACROSS; dz++) {
      const p = { x: eye.x + dx, y: eye.y, z: eye.z + dz };
      const above = waterAbove(blockAt, p);
      if (!above.open || above.cells === 0) continue;
      const s = Math.hypot(dx, dz) / SPRINT_SWIM + above.cells / SWIM_UP;
      if (!best || s < best.s) best = { at: new Vec3(Math.floor(p.x) + 0.5, Math.floor(eye.y) + above.cells - 1, Math.floor(p.z) + 0.5), s };
    }
  }
  return best?.at ?? null;
}

/**
 * 6i: up into the air over `cell` with jump held, the box kept in the cell's middle (a box off it is
 * caught under a block beside); true once the eyes are out of the water.
 */
export async function riseCentred(ctx: ActionContext, cell: Vec3Like, timeoutMs: number): Promise<boolean> {
  const { bot } = ctx;
  const wet = (): boolean => holdsWater(bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored()));
  const middle = new Vec3(Math.floor(cell.x) + 0.5, 0, Math.floor(cell.z) + 0.5);
  const deadline = Date.now() + timeoutMs;
  try {
    bot.setControlState("sprint", false);
    bot.setControlState("sneak", false);
    while (wet() && Date.now() < deadline) {
      throwIfAborted(ctx);
      const p = bot.entity.position;
      const off = Math.hypot(middle.x - p.x, middle.z - p.z);
      if (off > 0.12) await bot.lookAt(new Vec3(middle.x, p.y + 1.62, middle.z), true);
      bot.setControlState("forward", off > 0.12);
      bot.setControlState("jump", true);
      await sleep(ctx, 50);
    }
    bot.setControlState("forward", false);
    return !wet();
  } finally {
    bot.clearControlStates();
  }
}

/**
 * Swims the plan to the nearest air (planToAir) and up into it: what it did, or null when it got no
 * air (no plan within the air left and 2 s of the hurt, or stuck on the way). For the air reflex's
 * ways without a door (airPocket.ts, before the pockets) and mc.breathe().
 */
export async function swimToNearestAir(ctx: ActionContext, maxSeconds: number): Promise<string | null> {
  const { bot } = ctx;
  const plan = await planToAir(bot, maxSeconds);
  if (!plan) return null;
  const from = bot.entity.position.clone();
  const end = plan.cells[plan.cells.length - 1];
  const before = bot.oxygenLevel ?? 0;
  const wet = (): boolean => holdsWater(bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored()));
  // 8h: the air reaction's swim: the follower's box line and lane (followSwim's `forAir`).
  const outcome = plan.cells.length > 1 ? await followSwim(ctx, plan.cells, [], false, true) : "done";
  // At the end cell the eyes may be a few tenths under the surface: up with jump, the box kept in the
  // cell's middle (6i: a box off it is caught under the block beside, the bridge's edge or a corner).
  if (wet()) await riseCentred(ctx, end, 2500);
  if (wet()) return null;
  // Held at the surface while the air comes back (no swim pose: jump keeps the head out).
  try {
    bot.setControlState("jump", holdsWater(bot.blockAt(bot.entity.position.floored())));
    await waitFor(ctx, () => (bot.oxygenLevel ?? 20) >= 15, 4000, 100);
  } finally {
    bot.clearControlStates();
  }
  const moved = Math.round(bot.entity.position.distanceTo(from));
  if (plan.cells.length === 1) return `the box caught under the edge of a block over the cell beside: into the middle of its cell (${end.x}, ${end.y}, ${end.z}) and up to air; the air ${before} to ${bot.oxygenLevel}/20`;
  return `swam ${moved} blocks to the nearest air at (${end.x}, ${end.y + 1}, ${end.z}) by the swim's plan (${plan.seconds.toFixed(1)} s, ${outcome === "done" ? "the whole way" : "most of it"}); the air ${before} to ${bot.oxygenLevel}/20`;
}

export interface UnderWaterOptions {
  range?: number;
  /** "swim", "tunnel", "dive" (to the sea bed over the target and down into it, sealed), or (default) by the place. */
  way?: "swim" | "tunnel" | "dive" | "auto";
  timeoutMs?: number;
  /** The goal under water is not left by the way back up (a dive into the sea bed): its stretch counts once. */
  oneWay?: boolean;
  /** Along the surface, the eyes out of the water (the legs across open water): under it costs four times. */
  preferSurface?: boolean;
  /** 6i: no full breath at the surface before the swim (a flight's legs: a drowned that follows gains on every one). */
  noBreathFirst?: boolean;
  /** 8h: the air reaction's way back to air: the follower aims only where its box fits, and steers back into the way's lane. */
  forAir?: boolean;
}

/** A goTo is an under-water one: the target in water, or the bot's eyes in water with the target below them. */
export function underWaterGoTo(bot: Bot, target: Vec3Like): boolean {
  const t = new Vec3(Math.floor(target.x), Math.floor(target.y), Math.floor(target.z));
  // Level with the bot, the pathfinder's own moves through water serve as before 4o (a flooded
  // corridor); a lake it cannot cross falls back to the swim (goTo).
  const level = Math.abs(target.y - bot.entity.position.y) <= 1.2;
  if (!level && (holdsWater(bot.blockAt(t)) || holdsWater(bot.blockAt(t.offset(0, 1, 0))))) return true;
  // Level, but the head under water there under a ceiling (a flooded tunnel two high): the pathfinder
  // keeps the head out of water and got stuck at its edge; the swim with its air stops (4o2).
  if (level && holdsWater(bot.blockAt(t)) && eyesWet((p) => bot.blockAt(p), t)) return true;
  // Or the bot itself there now, the way out of it level (the way back from the far end).
  const feet = bot.entity.position.floored();
  if (level && holdsWater(bot.blockAt(feet)) && eyesWet((p) => bot.blockAt(p), feet)) return true;
  // Under a sea bed (the column over the target opens into water): a dive or a tunnel.
  if (underSeaBed((p) => bot.blockAt(p), t, bot.entity.position)) return true;
  const eye = bot.entity.position.offset(0, 1.62, 0);
  return !level && holdsWater(bot.blockAt(eye.floored())) && target.y < bot.entity.position.y - 1;
}

/**
 * The water a cell is in, if it is open water (w5c): its surface cell nearest the cell (water with
 * open air over it: straight up first, else the nearest a swim through the water finds), and the
 * water cells looked at. `surface` null: water under a ceiling all the way (a flooded cave), or
 * more water than is looked at before a surface comes.
 */
export function openWaterOf(blockAt: BlockAt, cell: Vec3, maxCells = 8000): { surface: Vec3 | null; cells: Set<string> } {
  const key = (c: Vec3): string => `${c.x},${c.y},${c.z}`;
  const start = holdsWater(blockAt(cell)) ? cell : cell.offset(0, 1, 0);
  const cells = new Set<string>();
  if (!holdsWater(blockAt(start))) return { surface: null, cells };
  const isSurface = (c: Vec3): boolean => {
    const over = blockAt(c.offset(0, 1, 0));
    return !!over && over.boundingBox === "empty" && !holdsWater(over) && !/lava|fire/.test(over.name);
  };
  let surface: Vec3 | null = null;
  for (let c = start; holdsWater(blockAt(c)) && c.y < start.y + 64; c = c.offset(0, 1, 0)) {
    if (isSurface(c)) {
      surface = c;
      break;
    }
  }
  const queue: Vec3[] = [start];
  cells.add(key(start));
  for (let i = 0; i < queue.length && cells.size < maxCells; i++) {
    const c = queue[i];
    if (!surface && isSurface(c)) surface = c;
    for (const d of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const n = c.offset(d[0], d[1], d[2]);
      if (cells.has(key(n)) || !holdsWater(blockAt(n))) continue;
      cells.add(key(n));
      queue.push(n);
    }
  }
  return { surface, cells };
}

/**
 * 14t: the knob of closedOverHead's second case, water beside the head that stands over it with no air over any of it
 * (z14h-s5). Off: the line (11q's case alone).
 */
export const floodedCaveKnobs = { beside: true };

/**
 * 11q (pure): why a target in `water` (openWaterOf's look at the water the goal cell is in) is not gone to from a dry
 * place at `feet`: that water has no surface (all of it looked through, no air over any cell) and its lowest cell is over
 * the head's cell, so the only way into it is up from under it, and a way dug up into it lets its water down the way onto
 * the bot (z11a-s7: an aquifer's pocket of 5 cells high over goTo's one-wide tower; the shaft flooded for 38 min). Null
 * otherwise: water with a surface (by land to it, w5c), water reaching down to the head's height or under (opened from the
 * side, 4o2), or more water than was looked at.
 * 14t (floodedCaveKnobs.beside): also water reaching down to the head's height or under (opened from the side) that stands
 * over the head's cell, with no air over any cell looked at, all of it or the first `maxCells`: a flooded cave. z14h-s5,
 * 75.0 min: dry at y 38 at an aquifer's foot (its water to y 48 under rock, 57 in a pocket over it), the model's goTo 2.5
 * west into it; the opening (4o2) dug the two cells beside, the cave's water came into the dry place and down the way the
 * bot came by, and the bot was in that water from then on, 27 minutes of door breaths and swims to the pocket's last cell
 * of air, until it drowned. A flooded tunnel no higher than the head beside a dry nook (4o2's) is not this.
 */
export function closedOverHead(water: { surface: Vec3 | null; cells: Set<string> }, goal: Vec3Like, feet: Vec3Like, maxCells = 8000): string | null {
  if (water.surface || water.cells.size === 0) return null;
  const headY = Math.floor(feet.y) + 1;
  let lowest = Infinity;
  let highest = -Infinity;
  for (const k of water.cells) {
    const y = Number(k.split(",")[1]);
    lowest = Math.min(lowest, y);
    highest = Math.max(highest, y);
  }
  const at = `(${Math.floor(goal.x)}, ${Math.floor(goal.y)}, ${Math.floor(goal.z)})`;
  if (water.cells.size < maxCells && lowest > headY) {
    return `${at} is in water closed in the rock over the bot's head (${water.cells.size} cells of it, the lowest at y ${lowest}, no air over any of it: an aquifer's pocket): a tunnel digs no block next to water, and a way dug up into it from under it lets the water fall down the way onto the bot and fill it (a player does not dig into water over the head); pick a target out of that water (dry rock beside it or over it, the surface) and go round it`;
  }
  if (floodedCaveKnobs.beside && lowest <= headY && highest > headY) {
    const looked = water.cells.size >= maxCells ? `the ${water.cells.size} cells of it nearest` : `all ${water.cells.size} cells of it`;
    return `${at} is in a flooded cave beside the bot: its water stands up to y ${highest}, ${highest - headY} over the head's height, with no air over any of it (${looked}, all under rock): a way opened into it from this dry place lets that water in, onto the bot and down the way it came by, and in it there is no air but a door's (a player does not open a dry place into a flooded cave); pick a target out of that water (dry rock beside it or over it, the surface) and go round it`;
  }
  return null;
}

/**
 * By land, and along a surface, to beside a water's surface cell (w5c): first up out of the water
 * the bot is in when its eyes are in it, then the pathfinder's walk. False when it gets no nearer.
 */
async function toSurface(ctx: ActionContext, surface: Vec3): Promise<boolean> {
  const { bot } = ctx;
  const eyes = (): boolean => holdsWater(bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored()));
  if (eyes()) {
    // 7e: under a ceiling (the sea's ice, a cave's roof) a jump straight up only presses the head against it.
    if (secondsToAir(bot) === null) return false;
    stopNavigation(bot);
    bot.setControlState("jump", true);
    try {
      await waitFor(ctx, () => !eyes(), 10_000, 50);
    } finally {
      bot.setControlState("jump", false);
    }
    if (eyes()) return false;
  }
  // By land is a walk (the windows merge, the coordinator's review): with the usual movements the
  // pathfinder dug its way, 19 blocks of tunnel from a dry nook toward the flooded tunnel's far end;
  // no digging here, and a surface no walk reaches is no way.
  const movements = bot.pathfinder?.movements as (Movements & { canDig: boolean }) | undefined;
  const canDig = movements?.canDig;
  if (movements) movements.canDig = false;
  try {
    await runGoal(ctx, new goals.GoalNear(surface.x + 0.5, surface.y + 1, surface.z + 0.5, 2), 60_000, `to the water's surface at (${surface.x}, ${surface.y}, ${surface.z}) by land`);
    return true;
  } catch (error) {
    if (error instanceof ActionError && error.code === "aborted") throw error;
    return false;
  } finally {
    if (movements && canDig !== undefined) movements.canDig = canDig;
  }
}

/** Movements for a tunnel: no step with water at the feet or the head, digging as usual (never next to water). */
function tunnelMovements(bot: Bot): Movements {
  const usual = bot.pathfinder.movements;
  const m = Object.assign(Object.create(Object.getPrototypeOf(usual)) as Movements, usual);
  (m as unknown as { exclusionAreasStep: Array<(b: { position?: Vec3 }) => number> }).exclusionAreasStep = [
    ...(usual as unknown as { exclusionAreasStep: Array<(b: { position?: Vec3 }) => number> }).exclusionAreasStep,
    (b) => (b.position && (holdsWater(bot.blockAt(b.position)) || holdsWater(bot.blockAt(b.position.offset(0, -1, 0)))) ? 1000 : 0)
  ];
  m.canDig = true;
  m.dontCreateFlow = true;
  return m;
}

/** Seconds a dry tunnel would take by the pathfinder's plan, or null when it finds none in its time. */
export async function tunnelSeconds(bot: Bot, goal: goals.Goal, thinkMs = 3000): Promise<number | null> {
  const m = tunnelMovements(bot);
  type Result = { status: string; path: Array<{ toBreak?: unknown[]; toPlace?: unknown[] }> };
  // In chunks of 40 ms with the event loop let go between (the physics and the reflexes run on).
  const search = (bot.pathfinder as unknown as { getPathFromTo: (m: Movements, from: Vec3, g: goals.Goal, o: object) => Iterable<{ result: Result }> }).getPathFromTo(m, bot.entity.position, goal, { timeout: thinkMs, tickTimeout: 40 });
  let result: Result | null = null;
  let endSlice = workStart("the tunnel's estimate");
  try {
    for (const step of search) {
      result = step.result;
      if (result.status !== "partial") break;
      endSlice();
      await pathTurn();
      endSlice = workStart("the tunnel's estimate");
    }
  } finally {
    endSlice();
  }
  if (!result || result.status !== "success") return null;
  const digs = result.path.reduce((n, p) => n + (p.toBreak?.length ?? 0), 0);
  // About 0.6 s a block dug (an iron pickaxe through stone, the steps between) and 0.25 s a step.
  return result.path.length * 0.25 + digs * 0.6;
}

/**
 * 10q (pure): whether goUnderWater's search for a cell to stand in within `range` of the target can find one: a cell the
 * swim's plan enters (swimmable, or the start's own) within the goal's reach with a solid block under it. False in open
 * water over a deep bed, where that search ran out its 1.5 s for nothing before the plan to any cell in range. A range
 * over 4 is not looked through (true: the search as before).
 */
export function standInRange(blockAt: BlockAt, target: Vec3Like, range: number, from: Vec3Like): boolean {
  const r = Math.max(range, 0.9);
  if (r > 4) return true;
  const start = new Vec3(Math.floor(from.x), Math.floor(from.y), Math.floor(from.z));
  for (let x = Math.floor(target.x - r - 0.5); x <= Math.ceil(target.x + r); x++) {
    for (let y = Math.floor(target.y - r); y <= Math.ceil(target.y + r); y++) {
      for (let z = Math.floor(target.z - r - 0.5); z <= Math.ceil(target.z + r); z++) {
        if (Math.hypot(x + 0.5 - target.x, y - target.y, z + 0.5 - target.z) > r) continue;
        const c = new Vec3(x, y, z);
        if (solid(blockAt(c.offset(0, -1, 0))) && (c.equals(start) || swimmable(blockAt, c))) return true;
      }
    }
  }
  return false;
}

/**
 * To a target under water: swim with air stops, or tunnel under the sea bed. Throws with what is
 * missing when neither is possible (no doors for a swim longer than the air, no dry way).
 */
export async function goUnderWater(ctx: ActionContext, target: Vec3Like, options: UnderWaterOptions = {}): Promise<SwimResult> {
  const { bot } = ctx;
  const range = options.range ?? 1;
  const blockAt: BlockAt = (p) => bot.blockAt(p);
  const goalCell = new Vec3(Math.floor(target.x), Math.floor(target.y), Math.floor(target.z));
  const isGoal = (c: Vec3): boolean => Math.hypot(c.x + 0.5 - target.x, c.y - target.y, c.z + 0.5 - target.z) <= Math.max(range, 0.9);
  const goal = range === 0 ? new goals.GoalBlock(goalCell.x, goalCell.y, goalCell.z) : new goals.GoalNear(target.x, target.y, target.z, range);
  const air: string[] = [];
  // 8h: a target in a bubble column over magma (z2f-s2: the model took one for the way out of a flooded cavern and swam
  // into it twice): no swim ends in one (its cells are closed to the plan), at most beside it, and the result says why.
  const columnNote = columnPull(blockAt(goalCell)) === "down" || columnPull(blockAt(goalCell.offset(0, 1, 0))) === "down" ? `(${goalCell.x}, ${goalCell.y}, ${goalCell.z}) is in a bubble column over magma: it pulls a swimmer down to the magma at its foot, faster than swimming lifts (it gives air, but the magma burns, and there is no way up in it; a column over soul sand pushes up)` : null;
  if (columnNote) air.push(`${columnNote}: not into it, beside it`);
  const doors = doorsCarried(bot);
  let way = options.way ?? "auto";
  // Under a sea bed (the target in the ground with water over it): by default the dive and dig down,
  // which measured faster than the shore tunnel at every distance out from 20 to 170 (4o.md, the
  // sea-bed series), when a block to seal the hole is carried; else the tunnel.
  if (way === "auto" && underSeaBed(blockAt, goalCell, bot.entity.position)) way = bot.inventory.items().some((i) => SEALS.has(i.name)) ? "dive" : "tunnel";
  const done = (w: "swim" | "tunnel" | "dive"): SwimResult => ({ position: roundPos(bot.entity.position), distance: Math.round(bot.entity.position.distanceTo(new Vec3(target.x, target.y, target.z)) * 10) / 10, air, way: w });
  // Under the sea bed: down through the water over it and into the ground there (4o).
  if (way === "dive") {
    // It takes its own air on the way (door breaths at the sea bed): the reflex's early trigger waits.
    holdAirReflex(bot, true);
    try {
      await diveInto(ctx, target, range, air, options.timeoutMs ?? 600000);
    } finally {
      holdAirReflex(bot, false);
    }
    return done("dive");
  }

  // The swim's plan and what it needs: to a cell to stand in if there is one in range (a block is
  // mined five times faster standing than floating); one that needs door stops planned again near the floor.
  const standGoal = (c: Vec3): boolean => isGoal(c) && solid(blockAt(c.offset(0, -1, 0)));
  const wetFactor = options.preferSurface ? 4 : 1.2;
  // 10q: that search only where such a cell is (standInRange): in open water over a deep bed it found none after its 1.5 s,
  // the bot afloat and still (z10k-s5's flight, its swim to the foot of a bank, a drowned at hand).
  const standIn = standInRange(blockAt, target, range, bot.entity.position);
  const plan0 = async (bias: number): Promise<SwimPath | null> => (standIn ? await planSwim(blockAt, bot.entity.position, target, standGoal, { floorBias: bias, maxNodes: 30000, wetFactor, maxMs: 1500 }) : null) ?? planSwim(blockAt, bot.entity.position, target, isGoal, { floorBias: bias, wetFactor });
  let plan = way === "tunnel" ? null : await plan0(0);
  // A target in water from a dry place with a wall between (a drop beside a dry tunnel): the wall
  // dug and the way into the water opened, as a player does, then the swim with its air (4o2).
  const targetWet = holdsWater(blockAt(goalCell)) || holdsWater(blockAt(goalCell.offset(0, 1, 0)));
  const dryNow = !holdsWater(bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored()));
  const openWay = async (): Promise<SwimPath | null> => {
    const cells = openingToward(blockAt, bot.entity.position.offset(0, 0.1, 0), target);
    if (!cells) return null;
    for (const c of cells) await digOpen(ctx, c);
    air.push(`opened the way into the water: dug ${cells.length} (${cells.map((c) => `${c.x},${c.y},${c.z}`).join("; ")})`);
    return plan0(0);
  };
  // A target in open water (its water reaches the air somewhere): never a tunnel to it, a dry tunnel
  // does not reach a cell in open water (it digs nothing next to water). From another water, or
  // with no swim found from here: by land to its surface nearest the target, then the swim from
  // there (w5c, run 5 of the settlement: seagrass in a pond beside the lake the bot was in; the
  // swim found no way, and the tunnel it fell back to dug toward it and got nowhere).
  const water = targetWet && way !== "tunnel" ? openWaterOf(blockAt, goalCell) : null;
  // 11q: a target in water closed in over the head, from a dry place with no swim to it: refused at once, before the
  // tunnel's climb (z11a-s7, 49.2 min: 60 s of a tower up to it, then the opening dug into it from under it). A wider
  // range than the run's 2 may end in dry rock beside it: the tunnel as before (it opens no water over the head).
  // 14t: also a target in a flooded cave beside the head whose water stands over it, no air over any of it (z14h-s5).
  if (!plan && range <= 2 && targetWet && dryNow && water) {
    const closed = closedOverHead(water, goalCell, bot.entity.position);
    if (closed) throw new ActionError("unreachable", closed, { position: roundPos(bot.entity.position) });
  }
  const here = (): Vec3 => bot.entity.position.floored();
  // 7e: a plan that keeps to the water all the way is in that water, though the look round the target's water stopped
  // short of the bot (8000 cells: z1n-s8's sea, 13 down under its ice, was taken for another water, and the way to the
  // surface by land jumped the bot straight up against the ice until it drowned).
  const planWet = (): boolean => !!plan && plan.cells.every((c) => holdsWater(blockAt(c)) || holdsWater(blockAt(c.offset(0, 1, 0))));
  const inThatWater = (): boolean => planWet() || (!!water && (water.cells.has(`${here().x},${here().y},${here().z}`) || water.cells.has(`${here().x},${here().y + 1},${here().z}`)));
  // The windows merge: from a dry place with the water a short wall away (openingToward: within 5,
  // at most 4 cells), 4o2's wall dug first, also when that water has a surface somewhere; w5c's way
  // round by land to the surface only when there is no such wall. (A flooded tunnel's water reaches
  // the air at its dry room, 20 off: by land there and the swim back missed the drop beside the
  // nook, airPocket.itest; w5c's own case, a target from inside another water, never had dryNow.)
  if (!plan && water?.surface && dryNow) plan = await openWay();
  if (water?.surface && (!plan || (!inThatWater() && !dryNow))) {
    if (await toSurface(ctx, water.surface)) {
      air.push(`by land to the water's surface at (${water.surface.x}, ${water.surface.y}, ${water.surface.z}) first`);
      plan = await plan0(0);
    }
  }
  if (!plan && way !== "tunnel" && targetWet && dryNow && !water?.surface) plan = await openWay();
  if (plan && !options.preferSurface && wetStretches(blockAt, plan.cells).some((s) => stopsFor(s.seconds) > 0)) plan = (await plan0(0.4)) ?? plan;
  let swimOk = false;
  let pockets = false;
  let why = "";
  let swimSeconds = Infinity;
  if (plan) {
    swimSeconds = plan.seconds;
    const stretches = wetStretches(blockAt, plan.cells);
    const last = plan.cells.length - 1;
    // The air at the start: the bot's real eyes (floating at the surface they are out of the water
    // though the head's cell holds some), after the wait for a full breath there (below).
    const wetNow = holdsWater(bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored()));
    const startAir = wetNow ? Math.max(0, airSeconds(bot.oxygenLevel ?? 20) - 2) : AIR_BUDGET;
    // What each stretch must last: a first one from under water that ends at air is the way out, the
    // best there is; one that ends at the goal under water is there and back (without doors there is
    // no breath at the goal).
    const airFor = (st: { from: number }, n: number): number => (n === 0 && st.from === 0 ? startAir : AIR_BUDGET);
    // The way out, short of air at its start: with stops on it when they can be made (a pocket, a
    // door), else taken as it is, the best there is (4o2: the way back out of a flooded tunnel took
    // 8 s with 6 of air and hurt, a pocket dug on it would not have).
    const exitKit: PocketKit = { items: bot.inventory.items(), effects: bot.entity.effects };
    const exitStops = (st: { from: number; to: number; seconds: number }): boolean => stopsFor(st.seconds, startAir) > 0 && (doors > 0 ? doorStops(blockAt, plan!.cells, st, startAir) !== null : pocketStops(blockAt, plan!.cells, st, exitKit, startAir) !== null);
    const need = (st: { from: number; to: number; seconds: number }, n: number): number => {
      if (n === 0 && st.from === 0 && wetNow && st.to < last) return exitStops(st) ? st.seconds : 0;
      return st.to === last && doors === 0 && !options.oneWay ? st.seconds * 2 : st.seconds;
    };
    const longest = stretches.reduce((m, st, n) => Math.max(m, need(st, n)), 0);
    const needsStops = stretches.some((st, n) => stopsFor(need(st, n), airFor(st, n)) > 0);
    // Without doors, ceiling pockets dug on the way as the stops, with a pickaxe for the ceiling
    // (4o2: a flooded tunnel 40 long, refused before, is swim, pocket, swim). Counted once each way,
    // as a door is, when a pocket can be dug at the goal's end too.
    const kit: PocketKit = { items: bot.inventory.items(), effects: bot.entity.effects };
    const pocketPlan = (): boolean => {
      if (doors > 0) return false;
      const once = (st: { from: number; to: number; seconds: number }, n: number): number => (n === 0 && st.from === 0 && wetNow && st.to < last && !exitStops(st) ? 0 : st.seconds);
      return stretches.every((st, n) => {
        if (stopsFor(once(st, n), airFor(st, n)) === 0 && !(st.to === last && !options.oneWay && st.seconds * 2 > AIR_BUDGET)) return true;
        if (pocketStops(blockAt, plan.cells, st, kit, airFor(st, n)) === null) return false;
        // A goal under water: a pocket within its last cells, for the work there and the way back.
        if (st.to === last && !options.oneWay) return plan.cells.slice(Math.max(st.from, last - 3)).some((c) => solid(blockAt(c.offset(0, -1, 0))) && pocketSecondsAt(blockAt, c, kit.items, kit.effects) !== null);
        return true;
      });
    };
    if (!needsStops) swimOk = true;
    else if (doors === 0 && pocketPlan()) {
      swimOk = true;
      pockets = true;
      air.push("air stops planned at ceiling pockets dug on the way (no door carried)");
    } else if (doors === 0) {
      // 8a: the door's makings carried, said (doorPlan.ts): the model's mc.craft of it, then the swim with its stops.
      const making = doorMaking(carriedOf(bot), false, knownTo(bot));
      const makings = making ? `; the wood carried makes 3: mc.craft("${making.door}") (6 ${making.planks}, at a crafting table), then this goTo again` : "";
      why = `the way under water is ${Math.round(longest)} s with the eyes in water (there and back, to a goal under water) and the air lasts 15 s; a door gives a breath at every stop (none carried${makings}); without one, go part of the way and mc.breathe() there (an air pocket dug into the ceiling, a wall or the floor)`;
    } else {
      const feasible = stretches.every((st, n) => need(st, n) === 0 || doorStops(blockAt, plan.cells, st, airFor(st, n)) !== null);
      if (feasible) swimOk = true;
      else why = `the way under water has ${Math.round(longest)} s with the eyes in water, and no spot for a door (a block to stand it on) within the air on some of it`;
    }
    // Adding a stop costs about 5 s; the swim's time with them.
    if (swimOk) swimSeconds += stretches.reduce((n, s) => n + stopsFor(s.seconds) * 5, 0);
  } else if (way !== "tunnel") {
    why = columnNote ? `no way through the water to there: ${columnNote}` : "no way through the water to there";
  }

  // The tunnel when asked, when the swim cannot be made, or when the swim needs door stops and the
  // tunnel is not much longer (at most half as long again): dry all the way, nothing to drown in.
  let useTunnel = way === "tunnel" || !swimOk;
  // Not to a cell in open water (w5c, the owner: a tunnel under water toward it makes no sense).
  if (water?.surface && way !== "tunnel") {
    if (!swimOk) throw new ActionError("unreachable", `cannot swim there: ${why || "no way through the water to there"}; no tunnel to a cell in open water`, { doors });
    useTunnel = false;
  }
  if (way === "auto" && !water?.surface && swimOk && plan && wetStretches(blockAt, plan.cells).some((s) => stopsFor(s.seconds) > 0)) {
    const t = await tunnelSeconds(bot, goal);
    if (t !== null && t <= swimSeconds * 1.5) useTunnel = true;
  }
  if (way === "swim" && !swimOk) throw new ActionError("unreachable", `cannot swim there: ${why}`, { doors });

  if (!useTunnel && plan) {
    // From the surface: a full breath first.
    if (!options.noBreathFirst && !holdsWater(bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored())) && (bot.oxygenLevel ?? 20) < (swimFastKnobs.breath && strokeOf(bot) === "own" ? BREATH_LOW : 19)) {
      letGoStroke(bot, "own");
      bot.clearControlStates();
      bot.setControlState("jump", true);
      await waitFor(ctx, () => (bot.oxygenLevel ?? 20) >= 19, 5000, 100);
      bot.clearControlStates();
    }
    const outcome = await followSwim(ctx, plan.cells, air, pockets, options.forAir === true);
    if (outcome === "done") return done("swim");
    // Once more from where it is.
    const again = await plan0(0.4);
    if (again && (await followSwim(ctx, again.cells, air, pockets, options.forAir === true)) === "done") return done("swim");
    throw new ActionError("stuck", `swimming to (${target.x}, ${target.y}, ${target.z}): stuck at ${JSON.stringify(roundPos(bot.entity.position))}${air.length ? `; air: ${air.join("; ")}` : ""}`, { air });
  }

  // The tunnel.
  try {
    await digTunnel(ctx, target, range, options.timeoutMs ?? 600000);
  } catch (error) {
    // A dry tunnel does not reach a target in water: opened into the water from here and swum (4o2).
    if (error instanceof ActionError && error.code !== "aborted" && targetWet && !holdsWater(bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored()))) {
      const opened = (await plan0(0)) ?? (await openWay());
      // There and back in one breath, as the swim's plan counts a goal in water.
      const lasts = opened && wetStretches(blockAt, opened.cells).every((st) => st.seconds * 2 <= AIR_BUDGET);
      if (opened && lasts && (await followSwim(ctx, opened.cells, air)) === "done") return done("swim");
    }
    if (error instanceof ActionError && error.code !== "aborted" && why) throw new ActionError(error.code, `${error.message}; and no swim either: ${why}`, error.data);
    throw error;
  }
  return done("tunnel");
}

/** How far each leg of a tunnel goes: short enough for the pathfinder to plan through solid ground. */
const TUNNEL_LEG = 6;

/**
 * Down a column to `y` or lower: a dig that opens into a room drops the bot past the leg's height,
 * and a goal of that one cell would then ask it to climb back (4o: the sea-bed series' first goTo
 * fell onto a portal frame, 0.8 under the leg's end, and was stuck there 12 s).
 */
export class GoalDownTo extends goals.GoalBlock {
  /** How far off the column (x and z) the end may lie: 1, or wider for a column blocked under the feet (mon1, DOWN_SPREAD). */
  spread = 1;

  heuristic(node: { x: number; y: number; z: number }): number {
    return Math.hypot(this.x - node.x, this.z - node.z) + Math.max(0, node.y - this.y);
  }

  isEnd(node: { x: number; y: number; z: number }): boolean {
    return node.y <= this.y && Math.abs(node.x - this.x) <= this.spread && Math.abs(node.z - this.z) <= this.spread;
  }
}

/**
 * mon1 (monumentKnobs.descentOut): a tunnel to a target in an ocean monument's zone whose leg down failed at the column under the
 * dive's spot (drills 6 and 9: at the zone's west edge, x 3855 to 3863, every leg down from y 18 found no path or did not end
 * in 60 s, liquid beside the cells under it, which the tunnel never digs next to; the dives at 3847 and 3870 went down to
 * y -19): the leg once more, its end anywhere within this of the column, still out of the elders' 50 that near the edge (their
 * wander's margin is 8).
 */
const DOWN_SPREAD = 4;
/**
 * mon1: when the wider leg down fails too (drill 10: water all over a 7 by 7 two under the feet at y 18, an aquifer under the
 * zone's west edge; drill 9: the pathfinder got down 5 east of it), legs across toward the target at the bot's height, each
 * out of the elders' reach all along it (acrossOutOfReach), then down again: at most this many.
 */
const ASIDE_LEGS = 3;

/**
 * A dry tunnel to the target, in legs the pathfinder plans with digging and no step in water (it
 * never digs a block next to water, `dontCreateFlow`): straight down to the target's height first
 * where the bot stands (into the ground, not into the water), then across toward it a leg at a time.
 */
async function digTunnel(ctx: ActionContext, target: Vec3Like, range: number, timeoutMs: number): Promise<void> {
  const { bot } = ctx;
  const usual = bot.pathfinder.movements;
  const deadline = Date.now() + timeoutMs;
  const t = new Vec3(target.x, target.y, target.z);
  const here = (): Vec3 => bot.entity.position;
  // mon1: a target in an ocean monument's zone (its way down outside it): a leg down blocked under the column tried wider once.
  const zone = monumentKnobs.descentOut ? zoneNear(bot, t) : null;
  const spreadDown = zone !== null && inside(zone, t.x, t.z);
  const seen = spreadDown ? monumentNear(bot, t) : null;
  let aside = 0;
  const leg = async (goal: goals.Goal, what: string): Promise<void> => {
    if (Date.now() > deadline) throw new ActionError("timeout", `tunnel to (${target.x}, ${target.y}, ${target.z}): out of time at ${JSON.stringify(roundPos(here()))}`);
    // mon1 (monumentKnobs.fatigue): under the elders' Mining Fatigue the tunnel's digs take minutes a block: not begun.
    const tired = fatigueRefusal(bot, `the tunnel to (${target.x}, ${target.y}, ${target.z}) at ${JSON.stringify(roundPos(here()))}`);
    if (tired) throw new ActionError("cannot_dig", tired);
    const before = here().clone();
    await runGoal(ctx, goal, Math.min(60000, deadline - Date.now()), what);
    // The pathfinder ends an empty path as if it had arrived: no dry step from here at all.
    if (here().distanceTo(before) < 0.5 && !(goal as unknown as { isEnd: (p: Vec3) => boolean }).isEnd(here().floored())) {
      throw new ActionError("unreachable", `tunnel to (${target.x}, ${target.y}, ${target.z}): no dry way on from (${roundPos(here()).x}, ${roundPos(here()).y}, ${roundPos(here()).z})`);
    }
  };
  stopNavigation(bot);
  bot.pathfinder.setMovements(tunnelMovements(bot));
  try {
    // Down to the target's height (a block above its feet), a leg at a time. Sand or gravel under the
    // feet is dug by hand first: the pathfinder plans no dig under a block that falls, and it reads
    // the sand above as still there though its own path digs it first (4o: a sea bed's sand).
    while (here().y > t.y + 0.5) {
      await digOutFalling(ctx, Math.floor(t.y));
      if (here().y <= t.y + 0.5) break;
      const y = Math.max(Math.floor(t.y), Math.floor(here().y) - TUNNEL_LEG);
      try {
        await leg(new GoalDownTo(Math.floor(here().x), y, Math.floor(here().z)), `tunnel down to y ${y}`);
      } catch (error) {
        if (!(error instanceof ActionError) || !(error.code === "unreachable" || error.code === "timeout") || Date.now() > deadline || !spreadDown) throw error;
        const wide = new GoalDownTo(Math.floor(here().x), y, Math.floor(here().z));
        wide.spread = DOWN_SPREAD;
        try {
          await leg(wide, `tunnel down to y ${y} within ${DOWN_SPREAD} of (${Math.floor(here().x)}, ${Math.floor(here().z)})`);
        } catch (again) {
          if (!(again instanceof ActionError) || !(again.code === "unreachable" || again.code === "timeout") || Date.now() > deadline) throw again;
          const across = aside < ASIDE_LEGS ? acrossOutOfReach(seen, here(), t, TUNNEL_LEG) : null;
          if (!across) throw again;
          aside++;
          const at = Math.floor(here().y);
          await leg(new goals.GoalNear(across.x, at, across.z, 1), `tunnel across at y ${at} toward (${target.x}, ${target.y}, ${target.z}), no way down under (${Math.floor(here().x)}, ${Math.floor(here().z)})`);
        }
      }
    }
    // Across, toward the target, at its height.
    while (here().distanceTo(t) > range + 0.5) {
      const d = new Vec3(t.x - here().x, 0, t.z - here().z);
      const flat = d.norm();
      const step = flat <= TUNNEL_LEG ? d : d.scaled(TUNNEL_LEG / flat);
      const next = here().plus(step);
      const last = flat <= TUNNEL_LEG;
      await leg(last ? (range === 0 ? new goals.GoalBlock(Math.floor(t.x), Math.floor(t.y), Math.floor(t.z)) : new goals.GoalNear(t.x, t.y, t.z, range)) : new goals.GoalNear(next.x, t.y, next.z, 1), `tunnel toward (${target.x}, ${target.y}, ${target.z})`);
      if (last) break;
    }
  } finally {
    bot.pathfinder.setMovements(usual);
  }
}

/**
 * One step of a swim straight at a point (a mob in water): sets the controls for the next tick, as
 * the planned swim steers. For a target that moves, called again every tick or two.
 */
export async function swimToward(bot: Bot, point: Vec3Like): Promise<void> {
  const p = bot.entity.position;
  const across = Math.hypot(point.x - p.x, point.z - p.z);
  const dy = point.y - p.y;
  const yaw = Math.atan2(-(point.x - p.x), -(point.z - p.z));
  const wetEyes = holdsWater(bot.blockAt(p.offset(0, 1.62, 0).floored()));
  if (wetEyes && across >= 1.2) {
    wantSwimming(bot);
    await bot.look(yaw, Math.max(-1.2, Math.min(1.2, Math.atan2(dy, across))), true);
    bot.setControlState("sneak", false);
    bot.setControlState("jump", false);
    bot.setControlState("sprint", true);
    bot.setControlState("forward", true);
    return;
  }
  bot.setControlState("sprint", false);
  if (across > 0.15) await bot.look(yaw, 0, true);
  bot.setControlState("sneak", dy < -0.35);
  bot.setControlState("forward", across > 0.5);
  bot.setControlState("jump", dy > 0.15);
}

/** A chase in water: the bot and the target both in water, and the target not level with the bot. */
export function chaseInWater(bot: Bot, target: Vec3Like): boolean {
  const inWater = (p: Vec3Like): boolean => holdsWater(bot.blockAt(new Vec3(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z))));
  return inWater(bot.entity.position) && inWater(target);
}

/** Water on the straight line from the bot to the target (a lake between): the pathfinder cannot swim it. */
export function waterBetween(bot: Bot, target: Vec3Like): boolean {
  const from = bot.entity.position;
  const d = new Vec3(target.x - from.x, target.y - from.y, target.z - from.z);
  const n = Math.min(200, Math.ceil(d.norm()));
  for (let k = 0; k <= n; k++) {
    const q = from.plus(d.scaled(k / Math.max(1, n)));
    if (holdsWater(bot.blockAt(q.floored())) || holdsWater(bot.blockAt(q.offset(0, -1, 0).floored()))) return true;
  }
  return false;
}

/**
 * The longest stretch of water on the straight line to the target, in blocks: the columns whose cell
 * at the bot's height or the one under it holds water, one after another (at most 200 looked at).
 */
export function waterRun(bot: Bot, target: Vec3Like): number {
  const from = bot.entity.position;
  const d = new Vec3(target.x - from.x, 0, target.z - from.z);
  const n = Math.min(200, Math.ceil(d.norm()));
  let run = 0;
  let longest = 0;
  for (let k = 0; k <= n; k++) {
    const q = from.plus(d.scaled(k / Math.max(1, n)));
    const wet = holdsWater(bot.blockAt(q.floored())) || holdsWater(bot.blockAt(q.offset(0, -1, 0).floored()));
    run = wet ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return longest;
}

/** In the water, these make a swim the worse way (a drowned's trident, a guardian's beam, a pufferfish's poison). */
const IN_WATER_THREATS = new Set(["drowned", "guardian", "elder_guardian", "pufferfish"]);

/**
 * Why a swim across to the target is the worse way by default, or null: a hostile in the water within
 * 8 of the way, or lava within a block of it at the water's height (4o2: the bridge then, as before).
 */
export function swimWorse(bot: Bot, target: Vec3Like): string | null {
  const from = bot.entity.position;
  const d = new Vec3(target.x - from.x, 0, target.z - from.z);
  const len = d.norm();
  const along = (p: Vec3Like): number => (len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - from.x) * d.x + (p.z - from.z) * d.z) / (len * len))));
  // 6d: at night (or in rain) drowned come for a player anywhere; one in the water within 32 of the
  // bot is reason enough to try the way by land first (the r1 death of 5m2's review: a goTo across
  // water at night past drowned not yet in sight of the way).
  const night = !bot.time?.isDay || Boolean((bot as Bot & { isRaining?: boolean }).isRaining);
  for (const e of Object.values(bot.entities)) {
    if (!e?.position || e === bot.entity || !IN_WATER_THREATS.has(e.name ?? "")) continue;
    const k = along(e.position);
    const off = Math.hypot(e.position.x - (from.x + d.x * k), e.position.z - (from.z + d.z * k));
    if (off <= 8 && Math.abs(e.position.y - from.y) <= 16 && holdsWater(bot.blockAt(e.position.floored()))) return `${e.name} in the water ${Math.round(off)} from the way`;
    if (night && e.name === "drowned" && e.position.distanceTo(from) <= 32 && holdsWater(bot.blockAt(e.position.floored()))) return `night, a drowned in the water ${Math.round(e.position.distanceTo(from))} off`;
  }
  const n = Math.min(200, Math.ceil(len));
  for (let i = 0; i <= n; i++) {
    const q = from.plus(d.scaled(i / Math.max(1, n))).floored();
    for (let dy = -2; dy <= 0; dy++) for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const b = bot.blockAt(q.offset(dx, dy, dz));
      if (b && (b.name === "lava" || b.name === "magma_block")) return `${b.name} by the way at (${q.x + dx}, ${q.y + dy}, ${q.z + dz})`;
    }
  }
  return null;
}

/** Swims at a moving point (a drop floating up, a mob) until within 0.8 of it, gone, or out of time. */
export async function swimAt(ctx: ActionContext, where: () => Vec3 | null, timeoutMs: number): Promise<boolean> {
  const { bot } = ctx;
  const deadline = Date.now() + timeoutMs;
  try {
    while (Date.now() < deadline) {
      throwIfAborted(ctx);
      const p = where();
      if (!p) return true;
      if (p.distanceTo(bot.entity.position.offset(0, 0.9, 0)) < 0.8) return true;
      // 7e: not down after it, nor under a ceiling at low health, past what the health and the air allow (lowWater.ts).
      if (diveRefusal(bot, p, 0.5)) return false;
      await swimToward(bot, diveAim(bot, p));
      await sleep(ctx, 50);
    }
    return false;
  } finally {
    bot.clearControlStates();
  }
}

/** The top solid block of the column under the water (the sea bed), from the water's surface down; null if not loaded. */
export function seaBedAt(blockAt: BlockAt, x: number, z: number, fromY: number): number | null {
  let inWater = false;
  for (let y = Math.floor(fromY); y > fromY - 160; y--) {
    const b = blockAt(new Vec3(Math.floor(x), y, Math.floor(z)));
    if (!b) return null;
    if (holdsWater(b)) {
      inWater = true;
      continue;
    }
    if (b.boundingBox === "block") return inWater ? y : null;
  }
  return null;
}

/**
 * The water's surface in the column, the water the bot is level with: the y of its top water cell,
 * up from the bot's height while there is water, else down to the first water before anything solid.
 * Null without such water (land, or water only under the ground or over a roof: a leg aimed at water
 * over a ceiling had no way, 4o's lake under an old sea).
 */
export function surfaceAt(blockAt: BlockAt, x: number, z: number, nearY: number): number | null {
  const at = (y: number): Block | null => blockAt(new Vec3(Math.floor(x), y, Math.floor(z)));
  const from = Math.floor(nearY);
  if (holdsWater(at(from))) {
    let y = from;
    while (y < from + 40 && holdsWater(at(y + 1))) y++;
    return y;
  }
  for (let y = from - 1; y > nearY - 40; y--) {
    const b = at(y);
    if (b && holdsWater(b)) return y;
    if (!b || b.boundingBox === "block") return null;
  }
  return null;
}

/**
 * On land: the feet's y of the open cell over a solid block in the column nearest the bot's height
 * (up to 6 over it, 10 under it); null without one. The nearest, not the highest: over a shore the
 * highest was the top of a roof over it (4o2, the crossing series' barrier).
 */
export function groundAt(blockAt: BlockAt, x: number, z: number, nearY: number): number | null {
  const open = (b: Block | null): boolean => !!b && b.boundingBox === "empty" && !holdsWater(b);
  const stand = (y: number): boolean => {
    const c = new Vec3(Math.floor(x), y, Math.floor(z));
    const below = blockAt(c.offset(0, -1, 0));
    return open(blockAt(c)) && open(blockAt(c.offset(0, 1, 0))) && !!below && below.boundingBox === "block";
  };
  const from = Math.floor(nearY);
  for (let d = 0; d <= 10; d++) {
    if (stand(from - d)) return from - d;
    if (d > 0 && d <= 6 && stand(from + d)) return from + d;
  }
  return null;
}

/**
 * Across open water to a column, in legs of at most 20 (the plan sees only loaded
 * cells, and a leg is one breath when it goes under). True when the column is reached; false when
 * a leg finds no way.
 */
export async function swimAcross(ctx: ActionContext, x: number, z: number, range: number, air: string[] = [], why: string[] = []): Promise<boolean> {
  try {
    return await swimLegs(ctx, x, z, range, air, why);
  } finally {
    // swim1: the stroke kept over a leg's end let go with the last leg (swimStroke.ts strokeThroughLegs).
    strokeThroughLegs(ctx.bot, false);
    if (strokeOf(ctx.bot) === "own") {
      letGoStroke(ctx.bot, "own");
      ctx.bot.setControlState("forward", false);
    }
  }
}

async function swimLegs(ctx: ActionContext, x: number, z: number, range: number, air: string[], why: string[]): Promise<boolean> {
  const { bot } = ctx;
  const blockAt: BlockAt = (p) => bot.blockAt(p);
  // Under a ceiling (a flooded tunnel), no surface to swim along: to the column at the bot's height by
  // the swim's plan with its air stops (4o2: a goTo({x, z}) along a flooded tunnel stuck at its start).
  const start = bot.entity.position;
  if (eyesWet(blockAt, start.floored()) && waterAbove(blockAt, start.offset(0, 1.62, 0)).open === false) {
    try {
      const r = await goUnderWater(ctx, { x, y: Math.floor(start.y), z }, { range: Math.max(range, 1.5), way: "swim" });
      air.push(...r.air);
      return true;
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
      why.push(error instanceof Error ? error.message : String(error));
      return false;
    }
  }
  let box: Box | null = null;
  let boxAt = -Infinity;
  for (let legs = 0; legs < 60; legs++) {
    throwIfAborted(ctx);
    const p = bot.entity.position;
    const flat = Math.hypot(x - p.x, z - p.z);
    if (flat <= Math.max(range, 1.5)) return true;
    // An ocean monument on the way (its guardians beam within 16 in sight): by a corner of it, not
    // over it (4o2). Looked for again every 40 blocks swum, as its chunks come in.
    if (Math.abs(legs * 20 - boxAt) >= 40) {
      box = monumentBox(bot);
      boxAt = legs * 20;
      // mon1 (monumentKnobs.endOut): the swim's end out of an ocean monument's zone (its guardians' 16, its elders' 50), at its
      // edge on the side the bot comes from.
      if (monumentKnobs.endOut) {
        const moved = outToEdge(zoneNear(bot, { x, y: p.y, z }), { x, z }, p);
        if (moved.x !== x || moved.z !== z) {
          air.push(`the swim's end (${Math.floor(x)}, ${Math.floor(z)}) lies in an ocean monument's reach: it ends at its edge (${Math.floor(moved.x)}, ${Math.floor(moved.z)})`);
          x = moved.x;
          z = moved.z;
          if (Math.hypot(x - p.x, z - p.z) <= Math.max(range, 1.5)) return true;
        }
      }
    }
    const round = box ? wayRound(box, p, { x, y: p.y, z }) : null;
    const aim = round ?? { x, z };
    if (round && legs === 0) air.push(`round an ocean monument by (${Math.floor(round.x)}, ${Math.floor(round.z)})`);
    const aimFlat = Math.max(0.001, Math.hypot(aim.x - p.x, aim.z - p.z));
    // Legs of 20: swimming under the surface about 5 s of the 15 (28 left 0 to 1 of 20 at the end of some), a full breath at the surface before each.
    const k = Math.min(1, 20 / aimFlat);
    const lx = p.x + (aim.x - p.x) * k;
    const lz = p.z + (aim.z - p.z) * k;
    // The water's top there, or on a shore the ground to stand on (the last leg onto land).
    const top = surfaceAt(blockAt, lx, lz, p.y) ?? groundAt(blockAt, lx, lz, p.y);
    if (top === null) {
      why.push(`no water and no ground to stand on at (${Math.floor(lx)}, ${Math.floor(lz)})`);
      return false;
    }
    // A full breath at the surface before each leg: jump held keeps the head out while the air comes back. swim1: not
    // while the stroke lies at the surface (the eyes out, the air coming back as it swims) unless the air is low.
    if ((bot.oxygenLevel ?? 20) < (swimFastKnobs.breath && strokeOf(bot) === "own" ? BREATH_LOW : 19) && holdsWater(bot.blockAt(p.floored()))) {
      letGoStroke(bot, "own");
      bot.clearControlStates();
      bot.setControlState("jump", true);
      await waitFor(ctx, () => (bot.oxygenLevel ?? 20) >= 19, 6000, 100);
      bot.clearControlStates();
    }
    // swim1: a leg with another after it is swum through its end with the stroke (followSwim keeps it over).
    strokeThroughLegs(bot, swimFastKnobs.ownSwim && (k < 1 || round !== null));
    try {
      const r = await goUnderWater(ctx, { x: Math.floor(lx) + 0.5, y: top, z: Math.floor(lz) + 0.5 }, { range: k < 1 || round ? 3 : Math.max(range, 1.5), way: "swim", preferSurface: true });
      air.push(...r.air);
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
      why.push(error instanceof Error ? error.message : String(error));
      return false;
    }
  }
  why.push("not there after 60 legs");
  return false;
}

/** 8h: the water over a target under the ground (a sea bed's or a flooded cave's floor): the floor's top, the water's top, and what is over it. */
export function waterOverTarget(blockAt: BlockAt, target: Vec3Like): { bed: number; top: number; ceiling: boolean } | null {
  const x = Math.floor(target.x);
  const z = Math.floor(target.z);
  let y = Math.floor(target.y);
  const at = (yy: number): Block | null => blockAt(new Vec3(x, yy, z));
  if (holdsWater(at(y))) return null;
  // Up through the target's own room, then the ground, to the first water over it.
  for (let n = 0; n < 160 && at(y) && !holdsWater(at(y)) && at(y)!.boundingBox !== "block"; n++) y++;
  for (let n = 0; n < 160 && at(y) && !holdsWater(at(y)) && at(y)!.boundingBox === "block"; n++) y++;
  if (!holdsWater(at(y))) return null;
  const bed = y - 1;
  for (let n = 0; n < 160 && holdsWater(at(y + 1)); n++) y++;
  const over = at(y + 1);
  return { bed, top: y, ceiling: !over || over.boundingBox !== "empty" };
}

/**
 * 8h: a dive to a target under the ground whose water has a ceiling over the target's column instead of air (a
 * flooded cave's floor): there is no breath at the water's top, and the swim down, the three cells dug into the floor
 * (at the under-water speed, standing) and the seal are all with the eyes in water. z2f-s2 (46 min): the model's goTo
 * to a dry nook under the floor of a flooded cavern, from the one pocket of air in its ceiling with the air full; the
 * dive's way across "at the surface" swam 3.5 s to the water's top under the stone, held jump there 6 s for a breath
 * that never came, and the air reflex came at 6 of 20 at the far end of the cavern from the pocket; the bot drowned
 * on the way back. Null for a dive from an open surface; else the floor's top and the note for the way, or (no door
 * carried, the way longer than a breath) the refusal's words.
 */
export async function diveUnderCeiling(bot: Bot, target: Vec3Like): Promise<{ bed: number; note: string } | { bed: number; refused: string } | null> {
  const blockAt: BlockAt = memoBlocks((p) => bot.blockAt(p));
  const over = waterOverTarget(blockAt, target);
  if (!over || !over.ceiling) return null;
  const where = `diving to (${target.x}, ${target.y}, ${target.z}): the water over its column is under a ceiling at y ${over.top + 1} (a flooded cave: no air at its top)`;
  const col = { x: Math.floor(target.x) + 0.5, y: over.bed + 1, z: Math.floor(target.z) + 0.5 };
  const isGoal = (c: Vec3): boolean => Math.hypot(c.x + 0.5 - col.x, c.y - col.y, c.z + 0.5 - col.z) <= 0.9;
  const plan = await planSwim(blockAt, bot.entity.position, col, isGoal, { maxNodes: 30000, maxMs: 1500, wetFactor: 1.2 });
  if (!plan) return { bed: over.bed, refused: `${where}, and no way through the water to its floor` };
  const stretches = wetStretches(blockAt, plan.cells);
  const lastStretch = stretches.find((s) => s.to === plan.cells.length - 1);
  const swim = lastStretch?.seconds ?? 0;
  let dig = 0;
  for (let i = 0; i < 3; i++) {
    const b = blockAt(new Vec3(Math.floor(target.x), over.bed - i, Math.floor(target.z)));
    if (b && b.boundingBox === "block") dig += digUnderWater(bot, b).seconds;
  }
  const need = swim + dig + DIVE_SEAL_S;
  const wetNow = holdsWater(bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored()));
  const lasts = (lastStretch?.from === 0 && wetNow ? airSeconds(bot.oxygenLevel ?? 20) : airSeconds(20)) - AIR_MARGIN_S;
  const said = `about ${Math.round(need)} s with the eyes in water (the swim down ${swim.toFixed(1)} s, the dig through the floor ${dig.toFixed(1)} s, the seal ${DIVE_SEAL_S} s)`;
  if (need <= lasts || doorsCarried(bot) > 0) return { bed: over.bed, note: `${where.replace(/^diving to [^:]*: /, "")}: swum down to its floor under water by the swim's plan, ${said}, no breath at its top` };
  const making = doorMaking(carriedOf(bot), false, knownTo(bot));
  const makings = making ? `; the wood carried makes 3: mc.craft("${making.door}") (6 ${making.planks}, at a crafting table), then this goTo again` : "";
  return { bed: over.bed, refused: `${where}, so the swim down to its floor and the dig through it are all under water: ${said}, and the air lasts 15 s; a door gives a breath at every stop (none carried${makings}); else come at it from dry ground (a stair or a tunnel beside the water), or go part of the way and mc.breathe() there` };
}

/** 8h: placing the seal and the water under it running off (DRAIN_S of airPocket.ts, and a place). */
const DIVE_SEAL_S = 2;

/**
 * Down to a target under the sea bed the way a player does it from over it: across at the surface
 * to the column, a breath, down to the sea bed, three blocks dug down into it (the air for the dig
 * from a door when carried), the hole sealed over the head with a carried block so the water left in
 * it runs off, and from there a dry tunnel to the target (`digTunnel`).
 */
async function diveInto(ctx: ActionContext, target: Vec3Like, range: number, air: string[], timeoutMs: number): Promise<void> {
  const { bot } = ctx;
  const blockAt: BlockAt = (p) => bot.blockAt(p);
  const deadline = Date.now() + timeoutMs;
  // 8h: the water over the target's column under a ceiling (a flooded cave): no breath at its top, the dive is a swim
  // under water all the way (diveUnderCeiling); within the air it goes there by the swim's plan, else it is refused.
  // mon1 (monumentKnobs.fatigue, miningFatigue.ts): no dive into the sea bed under the elders' Mining Fatigue: its digs under
  // water would outlast the air (stone with an iron pickaxe 694 s), so it is not begun.
  const tired = fatigueRefusal(bot, `diving to (${target.x}, ${target.y}, ${target.z})`);
  if (tired) throw new ActionError("cannot_dig", tired);
  // Not into an ocean monument's guardians: the dive point out at its edge when the target's column
  // is in it (or within their 16), and the tunnel under the sea bed from there (4o2). Looked for
  // again once there, its chunks loaded by then. mon1 (monumentKnobs.descentOut): out of its whole zone, the elders' 50 too
  // (their Mining Fatigue stops the dig), on the side the bot comes from (no swim through the zone to the far edge).
  const diveAt = (): Vec3Like => (monumentKnobs.descentOut ? diveSpot(monumentZone(monumentNear(bot, target)), target, bot.entity.position) : divePoint(monumentBox(bot), target));
  let dive = diveAt();
  // mon1 (descentOut): a dive point moved out of a monument's zone is the dive's column, the target reached by the tunnel
  // from there under the sea bed: the water over the target's own column is not the dive's (drill 5: an aquifer at y 1 to
  // 10 under the monument's middle, under a ceiling, refused the dive at the zone's edge as a flooded cave's).
  const outside = monumentKnobs.descentOut && (dive.x !== target.x || dive.z !== target.z);
  const roofed = outside ? null : await diveUnderCeiling(bot, target);
  if (roofed && "refused" in roofed) throw new ActionError("unreachable", roofed.refused, { doors: doorsCarried(bot) });
  if (roofed) air.push(roofed.note);
  // mon1 (descentOut): at the dive point already, under the water too (a dive cut there, a reflex's door breath, taken up
  // again): down from where the bot is (drill 6: the swim's way across from the sea bed found none, and the search stopped).
  // Under the water within the zone's margin for the elders' wander of the point (the edge moved past the bot with an elder
  // since the dive began), the same (drill 11: from the sea bed 5 off the moved point the swim across found none, twice).
  const off = Math.hypot(dive.x - bot.entity.position.x, dive.z - bot.entity.position.z);
  const wet = holdsWater(bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored()));
  const there = outside && (off <= 3 || (wet && off <= ELDER_WANDER));
  if (!roofed && !there) {
    if (!(await swimAcross(ctx, dive.x, dive.z, 2, air))) throw new ActionError("unreachable", `diving to (${target.x}, ${target.y}, ${target.z}): no way across the water to its column`);
    const moved = diveAt();
    if (Math.hypot(moved.x - dive.x, moved.z - dive.z) > 2) {
      dive = moved;
      if (!(await swimAcross(ctx, dive.x, dive.z, 2, air))) throw new ActionError("unreachable", `diving to (${target.x}, ${target.y}, ${target.z}): no way across the water beside the monument`);
    }
    if (dive.x !== target.x || dive.z !== target.z) air.push(`dived at (${Math.floor(dive.x)}, ${Math.floor(dive.z)}), out of an ocean monument's ${monumentKnobs.descentOut ? "reach (its guardians' 16, its elder guardians' 50)" : "guardians' reach"}, ${Math.round(Math.hypot(dive.x - target.x, dive.z - target.z))} from the target's column`);
  }
  // Under a ceiling the swim goes to the bed over the target's own column (diveUnderCeiling counted that way).
  const p = roofed ? new Vec3(target.x, bot.entity.position.y, target.z) : bot.entity.position;
  const bed = roofed ? roofed.bed : seaBedAt(blockAt, p.x, p.z, p.y + 1);
  if (bed === null) throw new ActionError("unreachable", `diving to (${target.x}, ${target.y}, ${target.z}): no sea bed under (${Math.floor(p.x)}, ${Math.floor(p.z)}) in sight`);
  const fill = bot.inventory.items().find((i) => SEALS.has(i.name));
  if (!fill) throw new ActionError("missing_item", "diving into the sea bed seals the hole over the head with a block: carry cobblestone, dirt or stone");
  // A full breath first, then down to the sea bed: one way, the dig follows. 8h: not under a ceiling (diveUnderCeiling
  // counted the dive from the air there is): jump held at the water's top gave none there, for 6 s (z2f-s2).
  if (!roofed && (bot.oxygenLevel ?? 20) < 19) {
    bot.clearControlStates();
    bot.setControlState("jump", true);
    await waitFor(ctx, () => (bot.oxygenLevel ?? 20) >= 19, 6000, 100);
    bot.clearControlStates();
  }
  const down = await goUnderWater(ctx, { x: Math.floor(p.x) + 0.5, y: bed + 1, z: Math.floor(p.z) + 0.5 }, { range: 0.8, way: "swim", oneWay: true });
  air.push(...down.air);
  const col = bot.entity.position.floored();
  // Three down, each dug standing at the bottom of the hole (five times slower in water, not 25). The
  // air for all three and the seal at once: there is no way back up to count.
  for (let i = 0; i < 3; i++) {
    throwIfAborted(ctx);
    const cell = col.offset(0, -1 - i, 0).offset(0, bed + 1 - col.y, 0);
    const block = blockAt(cell);
    if (!block || block.boundingBox !== "block") continue;
    if (block.name === "lava" || block.hardness === null || block.hardness < 0) throw new ActionError("cannot_dig", `diving into the sea bed: ${block.name} at (${cell.x}, ${cell.y}, ${cell.z})`);
    const left = [0, 1, 2].slice(i).map((k) => blockAt(col.offset(0, bed - col.y - k, 0)));
    const note = await readyToWorkUnderWater(ctx, () => left.reduce((n, b) => n + (b && b.boundingBox === "block" ? bot.digTime(b) / 1000 : 0), 0) + 1.5, { upSeconds: 0 });
    if (note) air.push(note);
    await ctx.hand.run(async () => {
      const tool = bestToolFor(bot, block);
      if (tool) await equipUnlocked(ctx, tool);
      stopNavigation(bot);
      await guarded(ctx, bot.dig(block, true), { timeoutMs: bot.digTime(block) + 5000, cancel: () => bot.stopDigging(), what: `digging ${block.name}` });
    });
    // Down into it.
    await waitFor(ctx, () => bot.entity.position.y < cell.y + 0.2 && bot.entity.onGround, 3000, 50);
  }
  // Sealed over the head: the cell at the sea bed's top, against a side of the hole.
  const seal = col.offset(0, bed - col.y, 0);
  const sealed = await ctx.hand.run(async () => {
    await equipUnlocked(ctx, fill.name);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const side = blockAt(seal.offset(dx, 0, dz));
      if (!side || side.boundingBox !== "block") continue;
      try {
        await bot.lookAt(seal.offset(0.5 + dx * 0.45, 0.5, 0.5 + dz * 0.45), true);
        await guarded(ctx, bot.placeBlock(side, new Vec3(-dx, 0, -dz)), { timeoutMs: 4000, what: `sealing with ${fill.name}` });
        return true;
      } catch (error) {
        if (ctx.signal.aborted) throw error;
      }
    }
    return false;
  });
  if (!sealed) throw new ActionError("failed", `diving into the sea bed: could not seal the hole at (${seal.x}, ${seal.y}, ${seal.z})`);
  // The water left under the seal runs off (it has no source any more): about a second, the head's
  // cell first, then the feet's.
  const dry = (dy: number): boolean => !holdsWater(bot.blockAt(bot.entity.position.offset(0, dy, 0).floored()));
  await waitFor(ctx, () => dry(0.1) && dry(1.62), 6000, 100);
  air.push(`dug ${bed - Math.floor(bot.entity.position.y) + 1} into the sea bed at (${col.x}, ${bed}, ${col.z}) and sealed it over the head`);
  await digTunnel(ctx, target, range, Math.max(10000, deadline - Date.now()));
}

/** Blocks for the seal over the hole. */
const SEALS = new Set(["cobblestone", "dirt", "stone", "cobbled_deepslate", "netherrack", "end_stone", "andesite", "diorite", "granite", "sandstone", "oak_planks"]);

/** Digs a cell to open a way (standing dry: at the dry speed). */
async function digOpen(ctx: ActionContext, cell: Vec3, what = "into the water"): Promise<void> {
  const { bot } = ctx;
  const block = bot.blockAt(cell);
  if (!block || block.boundingBox !== "block") return;
  await ctx.hand.run(async () => {
    const tool = bestToolFor(bot, block);
    if (tool) await equipUnlocked(ctx, tool);
    stopNavigation(bot);
    await guarded(ctx, bot.dig(block, true), { timeoutMs: bot.digTime(block) + 5000, cancel: () => bot.stopDigging(), what: `digging ${block.name} ${what}` });
  });
}

/** The carried tool that digs the block fastest (a pickaxe for stone), or null for the hand. */
function bestToolFor(bot: Bot, block: Block): string | null {
  let best: { name: string; ms: number } | null = null;
  for (const item of bot.inventory.items()) {
    if (!/_(pickaxe|shovel|axe)$/.test(item.name)) continue;
    const ms = block.digTime(item.type, false, false, false, [], bot.entity.effects);
    if (!best || ms < best.ms) best = { name: item.name, ms };
  }
  return best?.name ?? null;
}

/**
 * The nearest dry land: a column whose top within 40 below to 20 above the bot is a solid block
 * with air over it (not under water), searched in rings out to `maxDistance` among the loaded
 * columns. Null when none is loaded within it (the render distance is about 160 blocks).
 */
export function nearestLand(bot: Bot, maxDistance = 160): { position: Vec3Like; distance: number } | null {
  return working("nearestLand", () => scanForLand(bot, maxDistance));
}

function scanForLand(bot: Bot, maxDistance: number): { position: Vec3Like; distance: number } | null {
  const p = bot.entity.position.floored();
  const isLand = (x: number, z: number): number | null => {
    for (let y = p.y + 20; y >= p.y - 40; y--) {
      const b = bot.blockAt(new Vec3(x, y, z));
      if (!b) return null;
      if (b.boundingBox === "empty" && !holdsWater(b)) continue;
      if (holdsWater(b)) return null;
      return y;
    }
    return null;
  };
  // 6i: from the water, land it climbs out onto first (a top at most a block over the water's surface):
  // 6f a1 was given its own bridge two over the water, 2 off, and drowned beside it trying to get up.
  // A higher shore (a cliff, a bridge) only when there is none of that within the search.
  let top: number | null = null;
  if (holdsWater(bot.blockAt(p))) {
    top = p.y;
    for (let k = 0; k < 40 && holdsWater(bot.blockAt(new Vec3(p.x, top + 1, p.z))); k++) top++;
  }
  let high: { position: Vec3Like; distance: number } | null = null;
  // Rings 3 apart, a column every 3 along them, and at most 300 ms (the event loop waits meanwhile).
  const deadline = Date.now() + 300;
  for (let r = 2; r <= maxDistance && Date.now() < deadline; r += 3) {
    const steps = Math.max(8, Math.ceil((2 * Math.PI * r) / 3));
    let best: { position: Vec3Like; distance: number } | null = null;
    for (let k = 0; k < steps; k++) {
      const a = (2 * Math.PI * k) / steps;
      const x = Math.floor(p.x + Math.cos(a) * r);
      const z = Math.floor(p.z + Math.sin(a) * r);
      const y = isLand(x, z);
      if (y === null) continue;
      const d = Math.hypot(x + 0.5 - bot.entity.position.x, z + 0.5 - bot.entity.position.z);
      const found = { position: { x, y: y + 1, z }, distance: Math.round(d) };
      if (top !== null && y > top + 1) {
        if (!high || d < high.distance) high = found;
        continue;
      }
      if (!best || d < best.distance) best = found;
    }
    if (best) return best;
  }
  return high;
}

const FALLING = /^(sand|red_sand|gravel|suspicious_sand|suspicious_gravel|.*_concrete_powder)$/;

/** Digs the falling blocks (sand, gravel) under the feet one by one, down to `lowest` at most, standing on each. */
async function digOutFalling(ctx: ActionContext, lowest: number): Promise<void> {
  const { bot } = ctx;
  for (let i = 0; i < 24; i++) {
    throwIfAborted(ctx);
    const feet = bot.entity.position.floored();
    const below = bot.blockAt(feet.offset(0, -1, 0));
    if (!below || !FALLING.test(below.name) || feet.y - 1 < lowest) return;
    // Not into water or lava under it.
    const under = bot.blockAt(feet.offset(0, -2, 0));
    if (under && (holdsWater(under) || under.name === "lava")) return;
    await ctx.hand.run(async () => {
      const tool = bestToolFor(bot, below);
      if (tool) await equipUnlocked(ctx, tool);
      stopNavigation(bot);
      await guarded(ctx, bot.dig(below, true), { timeoutMs: bot.digTime(below) + 5000, cancel: () => bot.stopDigging(), what: `digging ${below.name}` });
    });
    await waitFor(ctx, () => bot.entity.position.y < feet.y - 0.8 && bot.entity.onGround, 3000, 50);
  }
}

/**
 * Under a sea bed: the column over the target opens into water, not air (through the ground above
 * it, up to 160). Caves on the way count as open: air first means land (or a cave) over it.
 */
export function underSeaBed(blockAt: BlockAt, cell: Vec3, from?: Vec3Like): boolean {
  // The room the target is in (a stronghold's) first, then the ground, then what is over it.
  let ground = false;
  let ceiling: number | null = null;
  for (let dy = 0; dy <= 160; dy++) {
    const b = blockAt(cell.offset(0, dy, 0));
    if (!b) return false;
    // 8f: from below the ground over the target's room (`from` under its first solid cell) the way is no dive down
    // through the sea over it: z2c-s7's goTo from the hole at its stair's foot, the aquifer under the stair, to the dry
    // step a block over the water, 15 of rock and a pond over it at y 51, dived into the aquifer and dug its floor
    // (38.19 and 38.78 min), the eyes under for 10 s each time until the air reflex came.
    // 12e: nor from under the water's own bottom, in the ground beside the target's room (the seed's stronghold at
    // (5648, 768): an aquifer in the rock at y 12 to 16 over a corridor at y 4 to 6, its ceiling at 7; from the room
    // beside it at y 7 every walk into that corridor "dived" and failed: no way down into water that lies over the bot).
    if (holdsWater(b)) return ground && (from === undefined || ceiling === null || (from.y >= ceiling && from.y >= cell.y + dy - 1));
    if (b.boundingBox === "block") {
      if (!ground) ceiling = cell.y + dy;
      ground = true;
    } else if (ground) return false;
  }
  return false;
}

// 6m: out of the water onto the land. In z1g a goTo from a seat in a stream's waterfall to the land
// over it made no progress, and goTo's fallback (goUnderWater, a swim to the target itself) had "no way
// through the water to there": the swim's plan goes through water and along level ground, never up a dry
// slope, so a target up the bank is out of its reach however near the bank is. A player swims to the bank
// first and out onto it, up and over where it is one high (the game lifts a swimmer pressed against a
// block with room over it), or digs a step into a higher bank; then walks on from dry ground, clear of
// the stream's current.

const SIDES4: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * 6m: a cell to stand in out of the water: the body fits, no water in the feet's, the head's or the
 * floor's cell, the floor a full block that does not burn. A box at the cell's middle is in it alone.
 */
export function dryStand(blockAt: BlockAt, c: Vec3): boolean {
  const feet = blockAt(c);
  const head = blockAt(c.offset(0, 1, 0));
  const floor = blockAt(c.offset(0, -1, 0));
  return open(feet) && open(head) && !holdsWater(feet) && !holdsWater(head) && solid(floor) && !holdsWater(floor) && !/magma|campfire/.test(floor?.name ?? "");
}

/**
 * 6m: a dry stand with no water beside it at the feet's or the head's height either: a box that stops
 * off the cell's middle (the walk's stops are 0.35 wide) does not lean into a stream's current there.
 */
export function clearOfWater(blockAt: BlockAt, c: Vec3): boolean {
  return dryStand(blockAt, c) && SIDES4.every(([dx, dz]) => !holdsWater(blockAt(c.offset(dx, 0, dz))) && !holdsWater(blockAt(c.offset(dx, 1, dz))));
}

/** 6m: water in a cell the bot's box (0.6 wide) touches from its feet to its head, or in one under its feet. */
export function boxInWater(blockAt: BlockAt, p: Vec3Like): boolean {
  for (const c of boxCells(p)) {
    for (let y = Math.floor(p.y) - 1; y <= Math.floor(p.y + 1.79); y++) if (holdsWater(blockAt(new Vec3(c.x, y, c.z)))) return true;
  }
  return false;
}

function diggable(b: Block | null): boolean {
  return !!b && b.boundingBox === "block" && !NOT_OPENED.test(b.name) && b.hardness !== null && b.hardness >= 0 && b.hardness < 20;
}

/**
 * 6m: a step a player digs into a bank too high to climb out onto from the water (its top two or more
 * over the water's top cell): the bank's cell one over the water's top dug, and the one over that when
 * solid, so that the block under them, level with the water's top, is a step one high to get up and out
 * onto. The water cell to dig from (the water's top beside the step, open air over it), the cells to dig
 * and the step's cell; the nearest to `from` and the target together. Null when none is within `radius`.
 * Not where water would run in. shaft1 (`falling`, pitKnobs.falling): sand or gravel over the step comes down into it
 * as it is dug and is dug again there, block by block (`falls`: how many, MAX_FALLS at most, nothing that falls and no
 * water or lava over or beside them); before, such a bank was none to dig a step into, and a beach's pit had no other.
 */
export function stepToDig(blockAt: BlockAt, from: Vec3Like, toward: Vec3Like, radius = 4, falling = pitKnobs.falling): { water: Vec3; dig: Vec3[]; stand: Vec3; falls?: number } | null {
  const base = new Vec3(Math.floor(from.x), Math.floor(from.y), Math.floor(from.z));
  const liquid = (b: Block | null): boolean => holdsWater(b) || /lava/.test(b?.name ?? "");
  let best: { water: Vec3; dig: Vec3[]; stand: Vec3; score: number; falls: number } | null = null;
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dy = -3; dy <= 2; dy++) {
        const water = base.offset(dx, dy, dz);
        const over = blockAt(water.offset(0, 1, 0));
        if (!holdsWater(blockAt(water)) || !open(over) || holdsWater(over)) continue;
        for (const [sx, sz] of SIDES4) {
          const floor = water.offset(sx, 0, sz);
          const stand = floor.offset(0, 1, 0);
          if (!solid(blockAt(floor)) || holdsWater(blockAt(floor)) || dryStand(blockAt, stand)) continue;
          const body = [stand, stand.offset(0, 1, 0)];
          const dig = body.filter((c) => solid(blockAt(c)));
          if (dig.length === 0 || !dig.every((c) => diggable(blockAt(c)))) continue;
          if (!body.every((c) => solid(blockAt(c)) || (open(blockAt(c)) && !holdsWater(blockAt(c))))) continue;
          const over = stand.offset(0, 2, 0);
          const top = blockAt(over);
          let falls = 0;
          if (FALLING.test(top?.name ?? "")) {
            if (!falling) continue;
            while (falls < MAX_FALLS && FALLING.test(blockAt(over.offset(0, falls, 0))?.name ?? "")) falls++;
            const last = blockAt(over.offset(0, falls, 0));
            if (FALLING.test(last?.name ?? "") || liquid(last)) continue;
            let wet = false;
            for (let k = 0; k < falls && !wet; k++) wet = SIDES4.some(([ax, az]) => liquid(blockAt(over.offset(ax, k, az))));
            if (wet) continue;
          } else if (holdsWater(top)) continue;
          if (body.some((c) => SIDES4.some(([ax, az]) => holdsWater(blockAt(c.offset(ax, 0, az)))))) continue;
          // Each block that comes down is one more dig: behind a bank of the same place that needs none.
          const score = Math.hypot(water.x + 0.5 - from.x, water.y - from.y, water.z + 0.5 - from.z) + Math.hypot(stand.x + 0.5 - toward.x, stand.y - toward.y, stand.z + 0.5 - toward.z) + falls;
          if (!best || score < best.score) best = { water, dig, stand, score, falls };
        }
      }
    }
  }
  return best ? { water: best.water, dig: best.dig, stand: best.stand, ...(best.falls > 0 ? { falls: best.falls } : {}) } : null;
}

/**
 * shaft1 (the beach village, 2026-12-08: one builder drowned in a pit its own walk had dug under a beach, the next one
 * was shut into the same pit under its own foundation; docs/phases/shaft1.md): the knobs of the way out of a flooded pit,
 * each off for the line of before.
 *  - `top`: with no way out from where the bot is, up to the water's top first (the nearest cell of water with air over it
 *    that the swim reaches), and the step set or dug looked for from there. Before, both were looked for round the bot's
 *    own cell (a step to dig no more than two over it, a step to set in its own column): at a pit's floor, none.
 *  - `falling`: a step dug into a bank with sand or gravel over it (stepToDig).
 *  - `lid`: water with no air over any of it (a pit built over): the blocks over it dug from below (lidToOpen).
 */
export const pitKnobs = { top: true, falling: true, lid: true };

/** shaft1: at most this many blocks of sand or gravel come down into a step dug under them. */
export const MAX_FALLS = 6;
/** shaft1: a lid over flooded water is dug when it is no thicker than this. */
export const LID_MAX = 3;
/** shaft1: water of more cells than this is no pit (a flooded cave: the air reflex's ways and the door's air). */
export const PIT_CELLS = 600;

export interface LidWay {
  /** The water's top cell under the lid: the head's cell of a bot pressed up under it. */
  head: Vec3;
  /** The lid's cells, from the one over the water up; over the last one air. */
  dig: Vec3[];
  /** The feet's cell on the floor under the lid when its lowest block is in reach from there (a dig standing: a fifth of the time afloat); else null. */
  floor: Vec3 | null;
}

/**
 * shaft1 (pure): the lid over a flooded pit. The water the bot is in has no air over any of its cells (all of it looked
 * at: PIT_CELLS at most, more is a flooded cave) and over one of its top cells stand one to LID_MAX blocks with air over
 * them: full blocks that can be dug, none that falls (sand over the lid would come down the water onto the bot), with no
 * water or lava beside them (it would come in). The body fits under the lid (the cell under the water's top open too).
 * A player shut into water digs that lid from below: after its first block the head is in the air of that block's cell.
 * The thinnest lid, of those the nearest to `from`; null when there is none, or the water has a surface.
 * Dieter's pit (D-t 1785 to 1899 s): the water of his builder's dug stair at (150 to 151, 56 to 60, 41), over its top
 * cell (151, 60, 41) the two dirt of his own foundation at (151, 61 to 62, 41) and air at (151, 63, 41); six goTo ended
 * "no path ...; and swimming: cannot swim there", until the model mined the two dirt by hand.
 */
export function lidToOpen(blockAt: BlockAt, from: Vec3Like, maxCells = PIT_CELLS): LidWay | null {
  const start = new Vec3(Math.floor(from.x), Math.floor(from.y), Math.floor(from.z));
  const water = openWaterOf(blockAt, start, maxCells);
  if (water.surface || water.cells.size === 0 || water.cells.size >= maxCells) return null;
  const liquid = (b: Block | null): boolean => holdsWater(b) || /lava/.test(b?.name ?? "");
  const dryOpen = (b: Block | null): boolean => open(b) && !holdsWater(b);
  let best: (LidWay & { score: number }) | null = null;
  for (const k of water.cells) {
    const [x, y, z] = k.split(",").map(Number);
    const head = new Vec3(x, y, z);
    if (holdsWater(blockAt(head.offset(0, 1, 0))) || !open(blockAt(head)) || !open(blockAt(head.offset(0, -1, 0)))) continue;
    const dig: Vec3[] = [];
    let ok = false;
    for (let up = 1; up <= LID_MAX + 1; up++) {
      const c = head.offset(0, up, 0);
      const b = blockAt(c);
      if (dryOpen(b)) {
        ok = dig.length > 0;
        break;
      }
      if (up > LID_MAX || !diggable(b) || FALLING.test(b?.name ?? "") || SIDES4.some(([ax, az]) => liquid(blockAt(c.offset(ax, 0, az))))) break;
      dig.push(c);
    }
    if (!ok) continue;
    // The floor under the lid, straight down the water: standing there the dig is a fifth of the time afloat.
    let feet = head.offset(0, -1, 0);
    for (let n = 0; n < 8 && open(blockAt(feet.offset(0, -1, 0))) && holdsWater(blockAt(feet.offset(0, -1, 0))); n++) feet = feet.offset(0, -1, 0);
    const floor = solid(blockAt(feet.offset(0, -1, 0))) && dig[0].y - (feet.y + 1.62) <= LID_REACH ? feet : null;
    const score = dig.length * 4 + (floor ? 0 : 3) + Math.hypot(x + 0.5 - from.x, y - from.y, z + 0.5 - from.z);
    if (!best || score < best.score) best = { head, dig, floor, score };
  }
  return best ? { head: best.head, dig: best.dig, floor: best.floor } : null;
}

/** shaft1: the lid's lowest block is dug from the floor when its under side is no further over the eyes than this (the reach is 4.5). */
const LID_REACH = 3.6;

/** shaft1 (pure): a cell of water with air over it: the water's top, where a swimmer has its eyes out. */
export function waterTop(blockAt: BlockAt, c: Vec3): boolean {
  const over = blockAt(c.offset(0, 1, 0));
  return holdsWater(blockAt(c)) && open(blockAt(c)) && open(over) && !holdsWater(over);
}

/** 8f: a source of water (level 0, or a waterlogged block): it keeps a cell let open beside it full. */
function waterSource(b: Block | null): boolean {
  if (!holdsWater(b)) return false;
  const props = (b?.getProperties?.() ?? {}) as { level?: number | string; waterlogged?: boolean };
  return props.waterlogged === true || props.level === undefined || Number(props.level) === 0;
}

export interface RiseStep {
  /** The block dug: a source beside it at its height comes in, and the water's top rises a cell. */
  dig: Vec3;
  /** The water's top cell before. */
  top: number;
  /** The dry stand the swim gets out onto from the risen water. */
  stand: Vec3;
}

/**
 * 8f: out of a hole one cell across over water under a ceiling, the bank one too high all round: z2c-s7's stair foot,
 * (-16256, 28 to 30, 13179) open over the aquifer's top at (-16256, 27, 13179), the stair's lowest dry step a cell over
 * the water's top, every cell at the water's top round the hole water (stepToDig finds no floor to dig a step over,
 * stepToPlace no second cell to swim at and no bank to click on). A player there digs the block beside the air over the
 * water that holds a source back (z2c-s7: the stair's own seal at (-16256, 28, 13178)): the water comes in at that
 * height, its top rises a cell, and a bank one over the old top is level with the new one, which the swim climbs out
 * onto. Only where the air over the head goes on two cells over the new top (wayOut.ts airStaysOver: no drowning), the
 * block diggable and nothing that falls over it, the dug cell a source of its own then (two sources beside it): the
 * climb is out of it onto a dry stand beside it, its floor level with it, and the swim's plan through the water as it
 * will be (that cell and the air over the hole beside it water) reaches that stand. The nearest to `toward` of those;
 * null when there is none.
 */
export async function riseToBank(blockAt: BlockAt, from: Vec3Like, toward: Vec3Like): Promise<RiseStep | null> {
  const x = Math.floor(from.x);
  const z = Math.floor(from.z);
  let top = Math.floor(from.y);
  if (!holdsWater(blockAt(new Vec3(x, top, z)))) top -= 1;
  for (let k = 0; k < 40 && holdsWater(blockAt(new Vec3(x, top + 1, z))); k++) top++;
  if (!holdsWater(blockAt(new Vec3(x, top, z)))) return null;
  const dry = (c: Vec3): boolean => open(blockAt(c)) && !holdsWater(blockAt(c));
  // The air over the hole: the cell over the water's top that the water will come into, and two over it.
  const over = new Vec3(x, top + 1, z);
  if (![0, 1, 2].every((k) => dry(over.offset(0, k, 0)))) return null;
  let best: (RiseStep & { score: number }) | null = null;
  for (const [sx, sz] of SIDES4) {
    const dig = over.offset(sx, 0, sz);
    const b = blockAt(dig);
    if (!diggable(b) || FALLING.test(b?.name ?? "") || FALLING.test(blockAt(dig.offset(0, 1, 0))?.name ?? "")) continue;
    // The dug cell a source of its own (the game's rule: two sources beside it, a source or a full block under it): its
    // top is a source's, and the swim climbs out of it onto a floor level with it. Beside one source only it would hold
    // a flow, its top lower, too low for the climb onto the same floor.
    const sources = SIDES4.map(([ax, az]) => dig.offset(ax, 0, az)).filter((q) => !q.equals(over) && waterSource(blockAt(q)));
    const under = blockAt(dig.offset(0, -1, 0));
    if (sources.length < 2 || !(waterSource(under) || solid(under))) continue;
    const source = blockAt(sources[0]);
    if ([...SIDES4.map(([ax, az]) => dig.offset(ax, 0, az)), dig.offset(0, 1, 0), dig.offset(0, -1, 0)].some((n) => /lava/.test(blockAt(n)?.name ?? ""))) continue;
    // The water as it will be: the dug cell and the air over the hole beside it.
    const wet = new Set([dig.toString(), over.toString()]);
    const later: BlockAt = (p) => (wet.has(p.toString()) ? source : blockAt(p));
    // The stands the climb out of the new source reaches: beside it, their floor level with it.
    const stands = new Set(SIDES4.map(([ax, az]) => dig.offset(ax, 1, az)).filter((s) => !holdsWater(later(s.offset(0, -1, 0))) && dryStand(later, s)).map((s) => s.toString()));
    if (stands.size === 0) continue;
    const way = await planSwim(later, new Vec3(x + 0.5, top + 1, z + 0.5), toward, (c) => stands.has(c.toString()), { maxNodes: 3000, maxMs: 400 });
    if (!way) continue;
    const stand = way.cells[way.cells.length - 1];
    const score = Math.hypot(stand.x + 0.5 - toward.x, stand.y - toward.y, stand.z + 0.5 - toward.z) + way.seconds;
    if (!best || score < best.score) best = { dig, top, stand, score };
  }
  return best ? { dig: best.dig, top: best.top, stand: best.stand } : null;
}

/**
 * 7m: the blocks a step out of the water is set of, in the order they are used: the pillar's (stone and
 * earth: cobblestone, dirt, netherrack ...), then planks, then logs (wood is the reserve, but a way out
 * of the water at night is worth a plank). Nothing that falls (sand, gravel: into the water), no crafting
 * table (it is set down to work at, and taken back).
 */
export const STEP_BLOCK_EXTRA = /^(oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|pale_oak|bamboo|crimson|warped)_(planks|log|wood|stem)$|^bamboo_block$/;

/** 7m: the carried block for a step out of the water, or null. */
export function stepBlock(bot: Bot, pillar: readonly string[]): string | null {
  const items = bot.inventory.items();
  for (const name of pillar) if (items.some((i) => i.name === name)) return name;
  const wood = items.filter((i) => STEP_BLOCK_EXTRA.test(i.name)).sort((a, b) => Number(/_planks$/.test(b.name)) - Number(/_planks$/.test(a.name)));
  return wood[0]?.name ?? null;
}

export interface StepToPlace {
  /** The water cell (the water's top, open air over it) the bot sets the blocks from. */
  water: Vec3;
  /** The cells the blocks go in, in that order: the first in the water's top cell beside the bank, the second (a bank two over) one over the water beside it along the bank. */
  cells: Vec3[];
  /** The bank's stand the step leads up to; for a bank three or more over the water (`tall`) the step's own top. */
  stand: Vec3;
  /** 13f: a bank three or more over the water: one block, the bot onto it out of the water, the walk's tower up from there. */
  tall?: boolean;
}

/**
 * 7m: a step a player sets against a bank too high to climb out onto from the water. The swim climbs out
 * only onto land level with the water (a floor in the water's top cell: 6m's "bank one high"); z1t-s3 swam
 * against an iceberg of packed ice two over that until the drowned killed it. The step starts in the water's
 * top cell beside the bank (a carried block clicked against the bank's face there, under the water's
 * surface), its top level with the water: the swim's climb. A bank one over that is a step up from it; a
 * bank two over gets a second block one higher beside the first along the bank, against the bank's face too:
 * a stair of two. Each block's cell and the room over it free, the bank's stand a dry stand, the water cell
 * to set them from beside the first block's cell (not the second's: the bot's head would be in its cell
 * from under it), at the water's top `top`, open air two over it, each face in reach and in sight from the
 * eyes there (`sees`). The nearest to `from` and the target together; null when none is within `radius`.
 * 13f (no bridge over open water any more: the walk swims to such a bank's foot), with `tallBank` (the walk's way out only,
 * nav.ts walkOutOfWater): against a bank three or more over the water one block as for a bank one over, its stand the block's own top (out of the water onto it; the walk towers up
 * beside the bank from there, a tower on a block, no bridge), behind every lower bank in reach (TALL_STEP_PENALTY).
 */
export function stepToPlace(blockAt: BlockAt, from: Vec3Like, toward: Vec3Like, top: number, sees: (eye: Vec3, against: Vec3, face: Vec3) => boolean, radius = 4, tallBank = false): StepToPlace | null {
  const bx = Math.floor(from.x);
  const bz = Math.floor(from.z);
  let best: (StepToPlace & { score: number }) | null = null;
  const dry = (c: Vec3): boolean => open(blockAt(c)) && !holdsWater(blockAt(c));
  // A top water cell: water there, open dry air two over it.
  const topWater = (c: Vec3): boolean => holdsWater(blockAt(c)) && !holdsWater(blockAt(c.offset(0, 1, 0))) && dry(c.offset(0, 1, 0)) && dry(c.offset(0, 2, 0));
  const bankSolid = (c: Vec3): boolean => solid(blockAt(c)) && !holdsWater(blockAt(c));
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dz = -radius; dz <= radius; dz++) {
      const first = new Vec3(bx + dx, top, bz + dz);
      if (!topWater(first)) continue;
      for (const [sx, sz] of SIDES4) {
        const bank = first.offset(sx, 0, sz);
        if (!bankSolid(bank)) continue;
        // The bank's stand over it: one over the water's top (a step up from the first block) or two (the stair).
        const one = dryStand(blockAt, bank.offset(0, 2, 0)) && bankSolid(bank.offset(0, 1, 0));
        const two = !one && bankSolid(bank.offset(0, 1, 0)) && bankSolid(bank.offset(0, 2, 0)) && dryStand(blockAt, bank.offset(0, 3, 0));
        const tall = tallBank && !one && !two && [1, 2, 3].every((dy) => bankSolid(bank.offset(0, dy, 0)));
        if (!one && !two && !tall) continue;
        const plans: Array<{ cells: Vec3[]; faces: Array<{ against: Vec3; face: Vec3 }>; stand: Vec3; tall?: boolean }> = [];
        if (one) plans.push({ cells: [first], faces: [{ against: bank, face: new Vec3(-sx, 0, -sz) }], stand: bank.offset(0, 2, 0) });
        else if (tall) plans.push({ cells: [first], faces: [{ against: bank, face: new Vec3(-sx, 0, -sz) }], stand: first.offset(0, 1, 0), tall: true });
        else {
          // The second block beside the first along the bank, one over the water, its bank two high too.
          for (const [tx, tz] of [[sz, sx], [-sz, -sx]] as Array<[number, number]>) {
            const second = first.offset(tx, 1, tz);
            const bank2 = second.offset(sx, 0, sz);
            if (!holdsWater(blockAt(second.offset(0, -1, 0))) || !dry(second) || !dry(second.offset(0, 1, 0)) || !dry(second.offset(0, 2, 0))) continue;
            if (!bankSolid(bank2) || !bankSolid(bank2.offset(0, 1, 0)) || !dryStand(blockAt, bank2.offset(0, 2, 0))) continue;
            plans.push({ cells: [first, second], faces: [{ against: bank, face: new Vec3(-sx, 0, -sz) }, { against: bank2, face: new Vec3(-sx, 0, -sz) }], stand: bank2.offset(0, 2, 0) });
          }
        }
        for (const plan of plans) {
          for (const [wx, wz] of SIDES4) {
            if (wx === sx && wz === sz) continue;
            const water = first.offset(wx, 0, wz);
            if (plan.cells.some((c) => c.x === water.x && c.z === water.z) || !topWater(water)) continue;
            // The eyes of a swimmer floating there: the feet about half a cell into the water's top cell.
            const eye = new Vec3(water.x + 0.5, water.y + 0.45 + 1.62, water.z + 0.5);
            if (!plan.faces.every((f) => sees(eye, f.against, f.face))) continue;
            const score = Math.hypot(water.x + 0.5 - from.x, water.z + 0.5 - from.z) + Math.hypot(plan.stand.x + 0.5 - toward.x, plan.stand.y - toward.y, plan.stand.z + 0.5 - toward.z) + (plan.cells.length - 1) * 2 + (plan.tall ? TALL_STEP_PENALTY : 0);
            if (!best || score < best.score) best = { water, cells: plan.cells, stand: plan.stand, score, ...(plan.tall ? { tall: true } : {}) };
          }
        }
      }
    }
  }
  return best ? { water: best.water, cells: best.cells, stand: best.stand, ...(best.tall ? { tall: true } : {}) } : null;
}

/** 13f: a step against a bank three or more over the water weighs this much more than one against a lower bank in reach. */
export const TALL_STEP_PENALTY = 8;

/**
 * 6m: onto the middle of a dry cell (within 0.15), sneaking as a player does at a bank's edge: a box off
 * the middle can lean into the stream beside it. True when there.
 */
async function ontoItsMiddle(ctx: ActionContext, cell: Vec3): Promise<boolean> {
  const { bot } = ctx;
  const middle = cell.offset(0.5, 0, 0.5);
  const off = (): number => Math.hypot(bot.entity.position.x - middle.x, bot.entity.position.z - middle.z);
  await waitFor(ctx, () => bot.entity.onGround, 1000, 25);
  if (off() <= 0.15) return true;
  try {
    const p = bot.entity.position;
    await bot.look(Math.atan2(-(middle.x - p.x), -(middle.z - p.z)), 0, true);
    bot.setControlState("sneak", true);
    bot.setControlState("forward", true);
    await waitFor(ctx, () => off() <= 0.15, 1500, 10);
  } finally {
    bot.setControlState("forward", false);
    bot.setControlState("sneak", false);
  }
  return off() <= 0.15;
}

export interface OutOfWaterOptions {
  /** Only a cell this accepts (a goal's): the end of a walk moved off the stream within its goal. */
  accept?: (c: Vec3) => boolean;
  /** A step dug into a bank too high to climb out onto (default true). */
  dig?: boolean;
  /** 7m: a carried block set as a step against a bank too high to climb out onto (default true), before a step is dug. */
  place?: boolean;
  /** How the air was had on the way (the swim's stops). */
  air?: string[];
  /** 13f: a step set against a bank three or more over the water too (stepToPlace's `tall`; default false): the walk's way out (nav.ts walkOutOfWater). */
  tall?: boolean;
}

/**
 * 7m: carried blocks set as a step against a bank too high to climb out onto (stepToPlace), from the water
 * cell beside it: swum to at the surface, each block placed by a player's click on the bank's face
 * (blocks.ts place). What it did, or null (too few blocks, no such bank within 4, the swim or a click did
 * not work).
 */
async function setStep(ctx: ActionContext, toward: Vec3Like, accept: (c: Vec3) => boolean, air: string[], tall = false): Promise<string | null> {
  const { bot } = ctx;
  const blockAt: BlockAt = (p) => bot.blockAt(p);
  const { PILLAR_BLOCKS } = await import("./pillar");
  const block = stepBlock(bot, PILLAR_BLOCKS);
  if (!block) return null;
  // The water's top over the bot (it may have sunk some way under it).
  const p = bot.entity.position;
  let top = Math.floor(p.y);
  if (!holdsWater(blockAt(new Vec3(Math.floor(p.x), top, Math.floor(p.z))))) top -= 1;
  for (let k = 0; k < 40 && holdsWater(blockAt(new Vec3(Math.floor(p.x), top + 1, Math.floor(p.z)))); k++) top++;
  if (!holdsWater(blockAt(new Vec3(Math.floor(p.x), top, Math.floor(p.z))))) return null;
  const { faceSight } = await import("./vanilla");
  const sees = (eye: Vec3, against: Vec3, face: Vec3): boolean => "sight" in faceSight(bot.world, eye, against, face);
  const step = stepToPlace(blockAt, p, toward, top, sees, 4, tall);
  if (!step || !(accept(step.stand) || accept(step.cells[0].offset(0, 1, 0)))) return null;
  const carried = bot.inventory.items().filter((i) => i.name === block).reduce((n, i) => n + i.count, 0);
  const blocks = carried >= step.cells.length ? [block, block] : [block, stepBlock({ inventory: { items: () => bot.inventory.items().filter((i) => i.name !== block) } } as unknown as Bot, PILLAR_BLOCKS)];
  if (blocks.slice(0, step.cells.length).some((b) => !b)) return null;
  const here = bot.entity.position.floored();
  if (!(here.x === step.water.x && here.z === step.water.z && Math.abs(here.y - step.water.y) <= 1)) {
    const to = await planSwim(blockAt, bot.entity.position, step.water, (c) => c.x === step.water.x && c.z === step.water.z && Math.abs(c.y - step.water.y) <= 1, { maxNodes: 4000, maxMs: 600 });
    if (!to || (to.cells.length > 1 && (await followSwim(ctx, to.cells, air)) !== "done")) return null;
  }
  // Up at the surface for the clicks (the eyes over the water: the faces in sight as planned).
  bot.setControlState("jump", true);
  await waitFor(ctx, () => !holdsWater(bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored())), 2000, 50);
  const { place } = await import("./blocks");
  try {
    for (let i = 0; i < step.cells.length; i++) await place(ctx, blocks[i] as string, step.cells[i]);
  } catch (error) {
    if (error instanceof ActionError && error.code === "aborted") throw error;
    return null;
  } finally {
    bot.setControlState("jump", false);
  }
  const at = (c: Vec3): string => `(${c.x}, ${c.y}, ${c.z})`;
  if (step.tall) return `set ${blocks[0]} at ${at(step.cells[0])} in the water against the bank as a step (the bank three or more over the water: up from the step)`;
  return step.cells.length === 1 ? `set ${blocks[0]} at ${at(step.cells[0])} in the water against the bank as a step (the bank one over the water)` : `set ${blocks[0]} at ${at(step.cells[0])} and ${blocks[1]} at ${at(step.cells[1])} against the bank as a stair (the bank two over the water)`;
}

/** shaft1: a block dug afloat, jump held through the dig (the eyes out of the water where there is air over it). */
async function digAfloat(ctx: ActionContext, cell: Vec3, what: string, afloat = true): Promise<void> {
  const { bot } = ctx;
  const block = bot.blockAt(cell);
  if (!block || block.boundingBox !== "block") return;
  try {
    await ctx.hand.run(async () => {
      const tool = bestToolFor(bot, block);
      if (tool) await equipUnlocked(ctx, tool);
      stopNavigation(bot);
      if (afloat) bot.setControlState("jump", true);
      await guarded(ctx, bot.dig(block, true), { timeoutMs: bot.digTime(block) + 5000, cancel: () => bot.stopDigging(), what: `digging ${block.name} ${what}` });
    });
  } finally {
    if (afloat) bot.setControlState("jump", false);
  }
}

/** shaft1: sand or gravel on its way down near the cell has landed (2 s at most). */
async function fallenIn(ctx: ActionContext, cell: Vec3): Promise<void> {
  const { bot } = ctx;
  const falling = (): boolean => Object.values(bot.entities).some((e) => e.name === "falling_block" && Math.hypot(e.position.x - cell.x - 0.5, e.position.z - cell.z - 0.5) < 1.5 && Math.abs(e.position.y - cell.y) < MAX_FALLS + 3);
  await sleep(ctx, 250);
  await waitFor(ctx, () => !falling(), 2000, 50);
  await sleep(ctx, 100);
}

/**
 * shaft1: the step's two cells dug open from the water beside it, afloat: the lower one first, and again each time sand
 * or gravel has come down into it, until both are open. True when they are.
 */
async function digStepOpen(ctx: ActionContext, stand: Vec3): Promise<boolean> {
  const { bot } = ctx;
  const body = [stand, stand.offset(0, 1, 0)];
  for (let i = 0; i < 2 + MAX_FALLS + 2; i++) {
    throwIfAborted(ctx);
    const next = body.find((c) => solid(bot.blockAt(c)));
    if (!next) return true;
    const comes = FALLING.test(bot.blockAt(next.offset(0, 1, 0))?.name ?? "");
    await digAfloat(ctx, next, "for a step out of the water");
    if (comes) await fallenIn(ctx, next);
  }
  return body.every((c) => !solid(bot.blockAt(c)));
}

/**
 * shaft1: up to the water's top, the nearest cell of water with air over it that the swim reaches (pitKnobs.top). What it
 * did; null when the bot is there, or the swim reaches none.
 */
async function upToTheTop(ctx: ActionContext, toward: Vec3Like, air: string[]): Promise<string | null> {
  const { bot } = ctx;
  const blockAt: BlockAt = (p) => bot.blockAt(p);
  const here = bot.entity.position.floored();
  if (waterTop(blockAt, here) || waterTop(blockAt, here.offset(0, -1, 0))) return null;
  const way = await planSwim(blockAt, bot.entity.position, toward, (c) => waterTop(blockAt, c), { maxNodes: 6000, maxMs: 800 });
  if (!way || way.cells.length < 2) return null;
  if ((await followSwim(ctx, way.cells, air)) !== "done") return null;
  const end = way.cells[way.cells.length - 1];
  // Afloat there, the eyes out: the looks for a step are from the water's top.
  bot.setControlState("jump", true);
  try {
    await waitFor(ctx, () => !holdsWater(bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored())), 2000, 50);
  } finally {
    bot.setControlState("jump", false);
  }
  return `swam up to the water's top at (${end.x}, ${end.y}, ${end.z})`;
}

/**
 * shaft1: the lid over a flooded pit dug from below (lidToOpen, pitKnobs.lid): to the floor under it when the lid is in
 * reach from there (else up under it), its lowest block with the air that is left (not begun when the air is short for
 * the swim and the dig: the air reflex's ways first), the head into that block's air, then the blocks over it. What it
 * did; null when there is no such lid or it did not open.
 */
async function openLid(ctx: ActionContext, toward: Vec3Like, air: string[]): Promise<string | null> {
  const { bot } = ctx;
  const blockAt: BlockAt = (p) => bot.blockAt(p);
  const lid = lidToOpen(blockAt, bot.entity.position);
  if (!lid) return null;
  const first = bot.blockAt(lid.dig[0]);
  if (!first) return null;
  const under = lid.floor ?? lid.head.offset(0, -1, 0);
  const to = await planSwim(blockAt, bot.entity.position, toward, (c) => c.equals(under), { maxNodes: 4000, maxMs: 600 });
  if (!to) return null;
  const { digFloating } = await import("./airPocket");
  const seconds = lid.floor ? digUnderWater(bot, first).seconds : digFloating(bot, first).seconds;
  if (eyesWet(blockAt, bot.entity.position.floored()) && to.seconds + seconds + AIR_MARGIN_S > airSeconds(bot.oxygenLevel ?? 20)) return null;
  if (to.cells.length > 1 && (await followSwim(ctx, to.cells, air)) !== "done") return null;
  const names: string[] = [];
  try {
    for (const cell of lid.dig) {
      throwIfAborted(ctx);
      const was = bot.blockAt(cell)?.name ?? "block";
      // From the floor while the block is in reach from there and the air lasts for its dig; else afloat under it, after
      // the first block with the head in that block's air.
      const block = bot.blockAt(cell);
      const standing = !!lid.floor && !!block && cell.y - (lid.floor.y + 1.62) <= LID_REACH && (names.length === 0 || digUnderWater(bot, block).seconds + AIR_MARGIN_S <= airSeconds(bot.oxygenLevel ?? 20));
      if (standing) {
        bot.clearControlStates();
        await waitFor(ctx, () => bot.entity.onGround, 2500, 50);
      } else if (names.length > 0) {
        bot.setControlState("jump", true);
        await waitFor(ctx, () => !holdsWater(bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored())), 4000, 50);
      }
      await digAfloat(ctx, cell, "over the water to open it to the air", !standing);
      if (solid(bot.blockAt(cell))) return null;
      names.push(was);
    }
  } catch (error) {
    if (ctx.signal.aborted || (error instanceof ActionError && error.code === "aborted")) throw error;
    return null;
  }
  const at = lid.dig[0];
  return `dug the ${names.join(" and ")} over the water at (${at.x}, ${at.y}${lid.dig.length > 1 ? ` to ${lid.dig[lid.dig.length - 1].y}` : ""}, ${at.z}) from below (water shut in with no air over it; air over the lid)`;
}

/**
 * 6m: from water onto dry land toward `toward`, as a player gets out: by the swim's plan to the nearest
 * cell clear of the water (else any dry stand) the way to the target, up and out over the bank where it
 * is one high; where none is, a step dug into the bank first (stepToDig). Then onto the middle of the
 * cell, the box out of the stream's current. What it did, or null when the bot was not in water or
 * found no way out.
 * shaft1 (pitKnobs): out of a flooded pit too. With no way out from where the bot is: the lid over water that has no air
 * over it dug from below (openLid), then up to the water's top (upToTheTop), and the step set or dug from there; a step
 * dug under sand or gravel is dug until the last of it has come down (digStepOpen).
 */
export async function outOfWater(ctx: ActionContext, toward: Vec3Like, options: OutOfWaterOptions = {}): Promise<string | null> {
  const { bot } = ctx;
  const blockAt: BlockAt = (p) => bot.blockAt(p);
  if (!boxInWater(blockAt, bot.entity.position)) return null;
  const accept = options.accept ?? ((): boolean => true);
  const air = options.air ?? [];
  const plan = async (): Promise<SwimPath | null> =>
    (await planSwim(blockAt, bot.entity.position, toward, (c) => accept(c) && clearOfWater(blockAt, c), { maxNodes: 6000, maxMs: 800 })) ??
    planSwim(blockAt, bot.entity.position, toward, (c) => accept(c) && dryStand(blockAt, c), { maxNodes: 6000, maxMs: 800 });
  let way = await plan();
  let dug = "";
  if (!way && pitKnobs.lid && options.dig !== false) {
    const opened = await openLid(ctx, toward, air);
    if (opened) {
      dug = `${opened}, `;
      way = await plan();
    }
  }
  if (!way && pitKnobs.top) {
    const up = await upToTheTop(ctx, toward, air);
    if (up) {
      dug += `${up}, `;
      way = await plan();
    }
  }
  // 7m: a carried block set as a step against the high bank first (a click, where a dig of packed ice
  // from the water takes seconds: the game slows a dig five times off the ground).
  if (!way && options.place !== false) {
    const set = await setStep(ctx, toward, accept, air, options.tall === true);
    if (set) {
      dug += `${set}, `;
      way = await plan();
    }
  }
  if (!way && options.dig !== false) {
    const step = stepToDig(blockAt, bot.entity.position, toward);
    if (step && accept(step.stand)) {
      const to = await planSwim(blockAt, bot.entity.position, step.water, (c) => c.equals(step.water), { maxNodes: 3000, maxMs: 500 });
      if (!to || (to.cells.length > 1 && (await followSwim(ctx, to.cells, air)) !== "done")) return null;
      if (pitKnobs.falling) {
        if (!(await digStepOpen(ctx, step.stand))) return null;
      } else for (const c of step.dig) await digOpen(ctx, c, "for a step out of the water");
      dug += `dug a step into the bank at (${step.stand.x}, ${step.stand.y}, ${step.stand.z})${step.falls ? ` (${step.falls} of sand or gravel over it dug as they came down)` : ""}, `;
      way = await plan();
    } else if (!step) {
      // 8f: a hole one cell across under a ceiling: the block holding a source back beside the air over the water dug,
      // the water's top up a cell to a bank level with it (riseToBank).
      const rise = await riseToBank(blockAt, bot.entity.position, toward);
      if (!rise || !accept(rise.stand)) return null;
      const over = new Vec3(Math.floor(bot.entity.position.x), rise.top + 1, Math.floor(bot.entity.position.z));
      const was = blockAt(rise.dig)?.name ?? "block";
      const block = bot.blockAt(rise.dig);
      if (!block) return null;
      // Afloat with the eyes out for the dig (off the ground: five times slower), jump held after the hand's stop.
      try {
        await ctx.hand.run(async () => {
          const tool = bestToolFor(bot, block);
          if (tool) await equipUnlocked(ctx, tool);
          stopNavigation(bot);
          bot.setControlState("jump", true);
          await guarded(ctx, bot.dig(block, true), { timeoutMs: bot.digTime(block) + 5000, cancel: () => bot.stopDigging(), what: `digging ${block.name} to let the water up a cell to the bank` });
        });
        await waitFor(ctx, () => holdsWater(bot.blockAt(over)), 2500, 50);
      } finally {
        bot.setControlState("jump", false);
      }
      dug += `dug the ${was} at (${rise.dig.x}, ${rise.dig.y}, ${rise.dig.z}) to let the water up a cell to the bank (a hole one across, the bank one over the water all round), `;
      way = await plan();
    } else return null;
  }
  if (!way) return null;
  let outcome = way.cells.length > 1 ? await followSwim(ctx, way.cells, air) : "done";
  if (outcome !== "done") {
    const again = await plan();
    if (again) {
      way = again;
      outcome = again.cells.length > 1 ? await followSwim(ctx, again.cells, air) : "done";
    }
  }
  if (outcome !== "done") return null;
  const end = way.cells[way.cells.length - 1];
  await ontoItsMiddle(ctx, end);
  if (boxInWater(blockAt, bot.entity.position)) return null;
  return `${dug}out of the water onto dry ground at (${end.x}, ${end.y}, ${end.z})`;
}
