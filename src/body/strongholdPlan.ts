// 12e: the pure parts of the stronghold search (strongholdSearch.ts): what a thrown eye of ender says, where the
// lines of the throws cross and how sure that is, where the stronghold's start lies, how many throws the eyes allow.
//
// The vanilla rules behind them (as the game behaves, docs/phases/12e.md):
// - An eye flies from the thrower's position toward the nearest stronghold's locate point, the north-west corner of
//   the chunk its start piece stands in, at y 0 (the chunk's lowest block x and z, y 0).
//   Its target is that point when it is 12 blocks or nearer across, else 12 blocks toward it
//   and 8 up; the eye flies straight toward its target. So a throw is a line through the corner, and a flight
//   shorter than 12 across ends at the corner itself (from above y 0 it dives: its target's y is 0, not the
//   stronghold's depth).
// - The start piece is a spiral staircase 5 by 5 across and 11 high (at the chunk's block 2, 2; the stair's box 5 by 11
//   by 5): 2 to 6 blocks east and south of the corner, the stronghold's top or near it.
// - The whole stronghold is moved down below the sea (the sea at 63, the world's bottom at -64, an offset of 10, the rest
//   random): its top lies between its height span less 63 and 52, its floor no lower than y -62. Before 1.18 the
//   world began at y 0 and strongholds lay between y 1 and 53; since then they reach down into the deepslate.
// - A thrown eye drops back as an item 4 times in 5 (it breaks otherwise); an end portal's 12 frames each hold an eye
//   already 1 time in 10.
import type { Vec3Like } from "../core/worldState";

export interface XZ {
  x: number;
  z: number;
}

/** One throw: the eye's first and last seen positions (unrounded). */
export interface EyeFlight {
  from: Vec3Like;
  to: Vec3Like;
}

/** A throw's line: from where the eye started, the unit direction it flew across. */
export interface EyeLine {
  from: XZ;
  dir: XZ;
}

/** Blocks a chunk is wide: the locate point is on its grid. */
export const CHUNK = 16;
/** An eye whose flight is shorter than this across went to the locate point itself (its target within 12). */
export const NEAR_TRAVEL = 11;
/** A near eye's end this close to a chunk corner is that corner. */
export const CORNER_SNAP = 1.5;
/** The start's staircase: these blocks east and south of the corner (its middle column at START_AT). */
export const START_FROM = 2;
export const START_TO = 6;
export const START_AT = 4;
/** The lowest y a stronghold reaches (the world's floor is -64, the stronghold no lower than 2 above it), and its top at most (the sea at 63, less 10, less 1). */
export const STRONGHOLD_FLOOR = -62;
export const STRONGHOLD_TOP = 52;

/** What a throw says: its line, and the locate point when the eye went to it (a near eye: within 12 across). */
export interface EyeReading {
  line: EyeLine | null;
  travel: number;
  near: XZ | null;
  /** A near eye that went down to it (thrown from above y 0): the dive a player reads as "right below". */
  dove: boolean;
}

export function readEye(f: EyeFlight): EyeReading {
  const dx = f.to.x - f.from.x;
  const dz = f.to.z - f.from.z;
  const travel = Math.hypot(dx, dz);
  const line = travel >= 0.5 ? { from: { x: f.from.x, z: f.from.z }, dir: { x: dx / travel, z: dz / travel } } : null;
  if (travel >= NEAR_TRAVEL) return { line, travel, near: null, dove: false };
  const cx = Math.round(f.to.x / CHUNK) * CHUNK;
  const cz = Math.round(f.to.z / CHUNK) * CHUNK;
  const onCorner = Math.abs(f.to.x - cx) <= CORNER_SNAP && Math.abs(f.to.z - cz) <= CORNER_SNAP;
  const near = onCorner ? { x: cx, z: cz } : { x: Math.round(f.to.x), z: Math.round(f.to.z) };
  return { line, travel, near, dove: f.to.y < f.from.y - 1 };
}

/** The start's staircase column (its middle) for a locate point. */
export function startColumn(corner: XZ): XZ {
  return { x: corner.x + START_AT, z: corner.z + START_AT };
}

/**
 * The direction's error of a throw, in radians: the eye flies straight at its target and its positions come to the
 * client to 1/4096 of a block. Measured on server 6 (12e's record): 4 throws 99 to 500 blocks off, at most 1.0e-5 off the
 * true direction; five times that.
 */
export const ANGLE_SIGMA = 5e-5;
/** A line's error across it is never taken below this many blocks (the eye's positions come to 1/4096 of a block). */
const LATERAL_FLOOR = 0.02;

export interface Fit extends XZ {
  /** The error's standard deviation along its worst and its best axis, in blocks, and the worst axis (unit). */
  sdMajor: number;
  sdMinor: number;
  axis: XZ;
  /** How far along each line the point lies from its throw (negative: behind the throw). */
  along: number[];
}

/**
 * Where the lines cross: the point nearest all of them, each weighed by how far off its throw it lies (an eye seen
 * from near says more across than one from far), with the error that leaves. Null with fewer than two lines or when
 * they are (nearly) parallel. Pure.
 */
export function fitLines(lines: readonly EyeLine[], sigma = ANGLE_SIGMA): Fit | null {
  if (lines.length < 2) return null;
  let p: XZ | null = null;
  let cov: [number, number, number] = [0, 0, 0];
  for (let round = 0; round < 4; round++) {
    let a = 0;
    let b = 0;
    let c = 0;
    let rx = 0;
    let rz = 0;
    for (const l of lines) {
      const nx = -l.dir.z;
      const nz = l.dir.x;
      const dist = p ? Math.max(8, Math.abs((p.x - l.from.x) * l.dir.x + (p.z - l.from.z) * l.dir.z)) : 100;
      const sd = Math.max(LATERAL_FLOOR, dist * sigma);
      const w = 1 / (sd * sd);
      const off = nx * l.from.x + nz * l.from.z;
      a += w * nx * nx;
      b += w * nx * nz;
      c += w * nz * nz;
      rx += w * nx * off;
      rz += w * nz * off;
    }
    const det = a * c - b * b;
    // Nearly parallel: the crossing is not defined well enough to be worth a number.
    if (!(det > 1e-6 * (a + c) * (a + c))) return null;
    p = { x: (c * rx - b * rz) / det, z: (a * rz - b * rx) / det };
    cov = [c / det, -b / det, a / det];
  }
  const point = p as XZ;
  const [sxx, sxz, szz] = cov;
  const mean = (sxx + szz) / 2;
  const spread = Math.sqrt(((sxx - szz) / 2) ** 2 + sxz * sxz);
  const angle = 0.5 * Math.atan2(2 * sxz, sxx - szz);
  return {
    x: point.x,
    z: point.z,
    sdMajor: Math.sqrt(mean + spread),
    sdMinor: Math.sqrt(Math.max(0, mean - spread)),
    axis: { x: Math.cos(angle), z: Math.sin(angle) },
    along: lines.map((l) => (point.x - l.from.x) * l.dir.x + (point.z - l.from.z) * l.dir.z)
  };
}

/** How sure a fit must be for its nearest chunk corner: the corner within this of the point, 2.5 times the error counted in. */
export const SNAP_WITHIN = 7;

/** The chunk corner a fit gives, when it is sure enough (the true point is a corner: one within half a chunk is it). Pure. */
export function snapCorner(fit: Fit): XZ | null {
  const corner = { x: Math.round(fit.x / CHUNK) * CHUNK, z: Math.round(fit.z / CHUNK) * CHUNK };
  const off = Math.max(Math.abs(fit.x - corner.x), Math.abs(fit.z - corner.z));
  return off + 2.5 * fit.sdMajor <= SNAP_WITHIN ? corner : null;
}

/** The nearest chunk corner to a point, sure or not (the best guess when no more throws are allowed). Pure. */
export function nearestCorner(p: XZ): XZ {
  return { x: Math.round(p.x / CHUNK) * CHUNK, z: Math.round(p.z / CHUNK) * CHUNK };
}

/** A fit whose point lies behind a throw by more than this: the lines are not of one stronghold. */
export const BEHIND = 24;

export function behindAThrow(fit: Fit): boolean {
  return fit.along.some((t) => t < -BEHIND);
}

/** The second throw's leg: this far from the first, as far ahead along its line as to the side (45 degrees). */
export const SECOND_LEG = 150;
/** A second throw nearer the first line than this across gives no baseline. */
export const BASELINE_MIN = 40;

/** Where the second throw goes: ahead and to one side of the first's line, so the lines cross well and no way is lost. Pure. */
export function secondSpot(first: EyeLine, side: 1 | -1, leg = SECOND_LEG): XZ {
  const s = Math.SQRT1_2;
  return {
    x: first.from.x + leg * (first.dir.x * s - side * first.dir.z * s),
    z: first.from.z + leg * (first.dir.z * s + side * first.dir.x * s)
  };
}

/** How far across the first line a point lies (the baseline a throw from it gives). Pure. */
export function across(first: EyeLine, p: XZ): number {
  return Math.abs((p.x - first.from.x) * -first.dir.z + (p.z - first.from.z) * first.dir.x);
}

/** A fit this unsure along its worst axis: the lines are nearly parallel, a throw further to the side first. */
export const PARALLEL_SD = 150;

/**
 * Where the throw at the crossing goes: the fit's point moved off its worst axis (along which the lines leave it unsure)
 * by about that error, so that the eye either goes to the corner itself (within 12) or flies across the old lines at
 * an angle that fixes the point; 4 to 16 off, on the side nearer `here`. Pure.
 */
export function crossingSpot(fit: Fit, here: XZ): XZ {
  const off = Math.min(16, Math.max(4, fit.sdMajor));
  const n = { x: -fit.axis.z, z: fit.axis.x };
  const side = (here.x - fit.x) * n.x + (here.z - fit.z) * n.z >= 0 ? 1 : -1;
  return { x: fit.x + side * off * n.x, z: fit.z + side * off * n.z };
}

/** The walk toward the crossing goes in legs this long, the throw there from within NEAR_WALK. */
export const LEG = 160;
export const NEAR_WALK = 40;

/** The next leg's end toward `to` from `here`, LEG at most. Pure. */
export function legToward(here: XZ, to: XZ, leg = LEG): XZ {
  const dx = to.x - here.x;
  const dz = to.z - here.z;
  const d = Math.hypot(dx, dz);
  if (d <= leg) return { x: to.x, z: to.z };
  return { x: here.x + (dx / d) * leg, z: here.z + (dz / d) * leg };
}

// ---- 14x: the column over the start, both ways -------------------------------------------------------------------
//
// The owner's word (2026-11-30): "the stronghold search should not take so long or fail, nor waste so many
// eyes; after the first localisation one should find it without throwing eyes again ... dig down exactly at those
// coordinates, and if nothing is found, a chunk (16 blocks) in each of the 4 directions, on every level from the lowest
// ... or is there a better way. In any case no throwing eyes again and again when it brings nothing."
// z14d-s4 (line d64ef2a1, server 4): the two throws' lines crossed at (-12880, -6528), the corner itself (the start
// piece's box in the world's own structure data: x -12878..-12874, y 37..47, z -6526..-6522, right under the sea floor).
// The walk came in by a tunnel at y 25 (the sea over it), under the stronghold (its pieces y 23..47, the start's floor at
// y 37), and the stair went only down from there: to y -58, "the corner was wrong". Five eyes thrown near the point by
// hand all went to that corner; four were lost.
// The better way than the owner's levels: the start piece stands in the corner's chunk at 2..6 east and south, always
// (the game's rule: the start at the chunk's block 2, 2; the seed's 83 strongholds of its first six rings, read from
// their structure data: 83 of 83), and the rest is built from its bottom: over its middle no other piece (83 of 83; one
// elsewhere 1 to 4 higher than its top in 15). So one column through the start's 5 by 5, from the highest start floor
// (y 42) to the floor of the world, passes through it: from where the bot comes in, up first (a tunnel or a cave leaves
// the part over the feet unseen; over the 83, come in 1 to 30 under the start's top, up first finds it in 100 %, down
// alone in 54 %), then down.
// The owner, on the way down: "he stays at the spot as before; but digging down, from the first height a
// stronghold can be at, he can dig once in all 4 directions as in the strip mine to see whether he sees its bricks, and
// then every 5 blocks downward; so he should meet bricks at least once?" The probes: at each head row on PROBE_EVERY's
// grid from the strongholds' highest top down to their lowest floor, the strip mine's shafts (one high at the head's
// row, PROBE_DEPTH deep, dug from the stair's stand) north, east, south and west.
// The owner again: "at most once, up at the spot, confirm the position with a throw, but not throw again
// down there when it was confirmed already; once confirmed, throwing eyes of ender should be locked." Confirmed: an eye
// went to the point itself, or the two lines snapped to it (their error leaves no other chunk corner: 0 wrong of 4,000
// simulated pairs per case, at five times the eyes' measured error). Then every throw is locked, the search's and the
// model's mc.useItem. A point only guessed (no eye to spare at the crossing) gets its one eye where the bot reaches its
// column, no more.

/** 14x: the switches of the column's scan (off: the line's stair down only, "the corner was wrong" at the floor). */
export const strongholdColumnKnobs = {
  /** The column over the start scanned both ways: up first from under the highest start floor, then down. */
  both: (process.env.STRONGHOLD_COLUMN ?? "on").trim().toLowerCase() !== "off",
  /** The owner's probes on the way down: the strip mine's four shafts at every 5th head row from y 52 down to the lowest floor. */
  probes: (process.env.STRONGHOLD_PROBES ?? "on").trim().toLowerCase() !== "off",
  /** Once the point is confirmed, every eye locked (the search's and the model's mc.useItem); a guessed point gets one at its column. */
  eyeLock: (process.env.STRONGHOLD_EYE_LOCK ?? "on").trim().toLowerCase() !== "off"
};

/** The highest floor a start has (its top at most STRONGHOLD_TOP, its box 11 high): no stronghold block is over it in the column. */
export const START_FLOOR_TOP = STRONGHOLD_TOP - 10;
/** The scan up ends with the feet here: the cell over the head is then above every start's floor. */
export const UP_FEET = START_FLOOR_TOP - 1;

export type ColumnPhase = "up" | "down";

/** Which way the column's scan goes first from where the bot stands in it: up from under the highest start floor, else down. Pure. */
export function firstPhase(feetY: number): ColumnPhase {
  return feetY < UP_FEET ? "up" : "down";
}

/**
 * The owner's probes. Rows: every PROBE_EVERY from STRONGHOLD_TOP (the move below the sea puts a stronghold's top at y 52 at
 * most) down to its lowest floor (y -62); every piece is 5 high or more (its corridors 5, its rooms 7 to 11), so a row
 * every 5 crosses each piece's height. Depth: the strip mine's shafts (stripPlan.ts BRANCH_DEPTH, dug from the stand
 * within the hand's reach), the eyes on the block behind the last: from a stand of the stair (within 1 of the start's
 * middle) that is 5 or 6 off the column, past the start's 5 by 5 (2 off its middle) into the walls of the pieces built
 * against it (from 3 off).
 */
export const PROBE_EVERY = 5;
export const PROBE_DEPTH = 4;

/** Whether the head's row is a probe's row (the grid of PROBE_EVERY down from the strongholds' highest top, to their lowest floor). Pure. */
export function probeRow(headY: number): boolean {
  return headY <= STRONGHOLD_TOP && headY >= STRONGHOLD_FLOOR && (STRONGHOLD_TOP - headY) % PROBE_EVERY === 0;
}

/** The probe rows from a head's row down to the lowest floor (for the words and a drill's count). Pure. */
export function probeRowsBelow(headY: number): number[] {
  const out: number[] = [];
  for (let y = Math.min(headY, STRONGHOLD_TOP); y >= STRONGHOLD_FLOOR; y--) if (probeRow(y)) out.push(y);
  return out;
}

/**
 * 14x: where in the column a walk that comes in under the highest start floor stands (z14d-s4: its tunnel at y 26 to 29,
 * the column's cells under it water from y 16 to 25, an aquifer; a walk to the column without a height went down into it,
 * "no way to the start's column", the air reflex again and again): the lowest feet's y from `feetY` up to UP_FEET with a
 * solid floor, and the feet's and the head's cells not liquid; null when there is none (the walk goes by x and z alone).
 * `read` gives a cell's block name and whether it is a full solid block. Pure.
 */
export function columnStand(read: (y: number) => { name: string; solid: boolean } | null, feetY: number): number | null {
  const liquid = (n: string): boolean => /^(water|lava|bubble_column|flowing_water|flowing_lava)$/.test(n);
  for (let y = feetY; y < UP_FEET; y++) {
    const floor = read(y - 1);
    const feet = read(y);
    const head = read(y + 1);
    if (!floor || !feet || !head) return null;
    if (floor.solid && !liquid(floor.name) && !liquid(feet.name) && !liquid(head.name)) return y;
  }
  return null;
}

export type CornerHow = "the eye went to it" | "the lines" | "a guess, no eye to spare";

/** 14x: the point confirmed: an eye went to it itself (one of the search's, or one thrown by hand there), or the lines snapped to it. Pure. */
export function pointConfirmed(corner: { how: CornerHow } | undefined, nearEyes: number): boolean {
  if (!corner) return false;
  return corner.how !== "a guess, no eye to spare" || nearEyes > 0;
}

/**
 * 14x: why no eye may be thrown now, or null when one may: the point confirmed (pointConfirmed), or a guessed point's one
 * eye at its column thrown already. `here` only for the words. Pure.
 */
export function eyeLockRefusal(corner: (XZ & { how: CornerHow }) | undefined, nearEyes: number, confirmTried: boolean, here: XZ): string | null {
  if (!corner) return null;
  const confirmed = pointConfirmed(corner, nearEyes);
  if (!confirmed && !confirmTried) return null;
  const start = startColumn(corner);
  const off = Math.round(Math.hypot(here.x - start.x, here.z - start.z));
  const why = !confirmed
    ? "a guess (no eye was to spare), its one eye at the start's column thrown already"
    : corner.how === "the eye went to it" || nearEyes > 0
      ? "an eye went to it itself"
      : "the lines of the throws cross on it, their error leaving no other chunk corner";
  return `the eyes are locked: the stronghold's point (${corner.x}, ${corner.z}) is ${confirmed ? "confirmed" : "held"} (${why}); another eye (${off} blocks from its start) only points at it again and breaks 1 time in 5, and the 12 frames need the eyes. The start, a spiral staircase 5 by 5, is in the column at (${start.x}, ${start.z}) somewhere between y ${STRONGHOLD_FLOOR + 10} and ${STRONGHOLD_TOP}: mc.findStronghold() searches that column itself, up and down from where the bot is`;
}

// ---- the eyes ---------------------------------------------------------------------------------------------------

export const FRAMES = 12;
const FRAME_FULL = 0.1;
const EYE_BREAKS = 0.2;

function choose(n: number, k: number): number {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

/** The chance that `eyes` carried fall short of the portal's empty frames after `throws` more throws (each breaks 1 in 5). Pure. */
export function shortChance(eyes: number, throws: number): number {
  let p = 0;
  for (let lost = 0; lost <= throws; lost++) {
    const pl = choose(throws, lost) * EYE_BREAKS ** lost * (1 - EYE_BREAKS) ** (throws - lost);
    const left = eyes - lost;
    // Short when more frames are empty than eyes are left.
    let pe = 0;
    for (let empty = Math.max(0, left + 1); empty <= FRAMES; empty++) pe += choose(FRAMES, empty) * (1 - FRAME_FULL) ** empty * FRAME_FULL ** (FRAMES - empty);
    p += pl * pe;
  }
  return p;
}

/**
 * Whether a throw may be made: one the search cannot go on without (the first two, a side throw when the lines are
 * nearly parallel, one for a throw that showed no flight) whenever an eye is carried; any other (at the crossing,
 * after it) only while 13 or more are carried, so that 12 are left for the frames even when it breaks. Pure.
 */
export function throwAllowed(eyes: number, needed: boolean): boolean {
  if (eyes <= 0) return false;
  return needed || eyes > FRAMES;
}

// ---- the stronghold's blocks --------------------------------------------------------------------------------------

/** What a stronghold is built of (its walls, doors, cells, library and portal room): stone bricks underground are it. */
export const STRONGHOLD_BLOCKS: ReadonlySet<string> = new Set([
  "stone_bricks",
  "mossy_stone_bricks",
  "cracked_stone_bricks",
  "chiseled_stone_bricks",
  "infested_stone_bricks",
  "infested_mossy_stone_bricks",
  "infested_cracked_stone_bricks",
  "infested_chiseled_stone_bricks",
  "stone_brick_stairs",
  "stone_brick_slab",
  "stone_brick_wall",
  "smooth_stone_slab",
  "iron_bars",
  "iron_door",
  "oak_door",
  "bookshelf",
  "end_portal_frame"
]);

/** The spiral staircase's ways in turn: a step each way keeps it on 2 by 2 columns inside the start's 5 by 5. */
export const SPIRAL = ["north", "east", "south", "west"] as const;
export type SpiralWay = (typeof SPIRAL)[number];

export function nextSpiral(way: string): SpiralWay {
  const i = SPIRAL.indexOf(way as SpiralWay);
  return SPIRAL[(i + 1) % SPIRAL.length];
}
