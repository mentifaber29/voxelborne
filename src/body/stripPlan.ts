// Round 9k: the strip mine's pattern and its decisions, pure (stripMine.ts acts on them).
//
// The owner (2026-11-24, translated): "I once had a strip mine skill; is there such a thing, or how does it do it? Best
// would be a strip mine where it always digs one-wide shafts into the walls left and right at the same time, so as to
// see as many blocks as possible and look out for resources. ... cases where it comes upon lava (at foot height, in the
// floor, at the ceiling and so on: it is to build it shut and turn 90 degrees, or go back when it cannot go on and dig
// along elsewhere a few blocks behind) ... and tests where it looks for lava for the portal, comes upon some, then
// correctly builds up to the lava lake and casts the portal."
//
// The pattern (patternYield below measures it on a grid; stripPlan.test.ts holds the numbers):
//  - a main tunnel one wide and two high along one direction;
//  - every BRANCH_EVERY cells of it a pair of shafts, one left and one right, one wide and one high at the eyes'
//    height (the head's row), BRANCH_DEPTH deep, both dug from the main tunnel's cell without a step: the eyes (1.62
//    over the feet, inside the shaft's row) see every face of a straight shaft at their own height, and its last cell's
//    face is 3.5 from them (a player's reach is 4.5);
//  - every block the digs expose is in sight from where the bot stands: the main tunnel's walls, floor and ceiling,
//    and in each shaft its two walls, its floor and its roof and its end.
// Per period (3 cells of tunnel and its two shafts) that is 14 blocks dug and 44 blocks seen: 3.14 seen a block dug,
// the head's row seen whole between the shafts. Shafts two high (the classic branch mine) see 58 for 22 dug (2.64); one
// high every second cell sees the same blocks twice (2.67); every fourth leaves a column of the head's row unseen
// between them (3.13). Shafts deeper than 4 need a step into a hole one high (none for a player) or a walk in and out; a
// 1x2 tunnel alone sees 3 a block but only its own walls.
// Round strip1 (the owner's word of 2026-12-07, translated: "make the spacing 3 blocks between when he mines ... that
// way he gets on faster overall; and for the lava search alone the side shafts make little sense: if lava is near he
// would hear it, the shafts only drag the lava search out"): shafts every fourth cell, three blocks of rock between
// them (BRANCH_EVERY 4). A period of 4 cells is 16 dug: 4.0 digs a cell of the way against 4.67 (14 % less for the same
// way), 3.13 seen a block dug against 3.15, and one column of the head's row between the shafts goes unseen (81 % of
// that row seen). With lava alone looked for no shafts at all (shaftsFor): lava with open air over it is heard 16 out
// (hearing.ts), a shaft opens 4; the tunnel alone digs 2 a cell.
import type { Vec3Like } from "../core/worldState";

export type Compass = "north" | "south" | "east" | "west";

/** A horizontal unit step along one of the four ways. */
export interface Dir {
  x: number;
  z: number;
}

export const COMPASS: Readonly<Record<Compass, Dir>> = {
  north: { x: 0, z: -1 },
  south: { x: 0, z: 1 },
  east: { x: 1, z: 0 },
  west: { x: -1, z: 0 }
};

export function compassOf(d: Dir): Compass {
  if (d.x > 0) return "east";
  if (d.x < 0) return "west";
  return d.z > 0 ? "south" : "north";
}

/** Facing d, the way to the left (north: west) and to the right. */
// (+ 0: no -0, so that ways compare and print plainly.)
export const leftOf = (d: Dir): Dir => ({ x: d.z + 0, z: -d.x + 0 });
export const rightOf = (d: Dir): Dir => ({ x: -d.z + 0, z: d.x + 0 });
export const backOf = (d: Dir): Dir => ({ x: -d.x + 0, z: -d.z + 0 });
export const sameDir = (a: Dir, b: Dir): boolean => a.x === b.x && a.z === b.z;

/** The way the eyes face (mineflayer's yaw: 0 north, pi/2 west), the nearest of the four. */
export function facingDir(yaw: number): Dir {
  const x = -Math.sin(yaw);
  const z = -Math.cos(yaw);
  return Math.abs(x) >= Math.abs(z) ? { x: x > 0 ? 1 : -1, z: 0 } : { x: 0, z: z > 0 ? 1 : -1 };
}

/** The way a sound heard lies ("north-east" and the like), as one of the four; null for "here", "above", "below". */
export function dirOfWords(direction: string): Dir | null {
  const d = direction.toLowerCase();
  const x = d.includes("east") ? 1 : d.includes("west") ? -1 : 0;
  const z = d.includes("south") ? 1 : d.includes("north") ? -1 : 0;
  if (x !== 0 && z === 0) return { x, z: 0 };
  if (z !== 0 && x === 0) return { x: 0, z };
  if (x !== 0 && z !== 0) return { x, z: 0 };
  return null;
}

// ---- the pattern ------------------------------------------------------------------------------------

/** A pair of shafts every BRANCH_EVERY cells of the main tunnel: 3 rock between (strip1, the owner's word; 3 till then). */
export const BRANCH_EVERY = 4;
/** Each shaft's depth: its last cell 3.5 from the eyes in the main tunnel (reach 4.5), all of it in sight from there. */
export const BRANCH_DEPTH = 4;
/** The shafts' row over the feet: the head's (the eyes' height). */
export const BRANCH_ROW = 1;

export const cell = (x: number, y: number, z: number): Vec3Like => ({ x, y, z });
export const keyOf = (p: Vec3Like): string => `${p.x},${p.y},${p.z}`;
export const step = (p: Vec3Like, d: Dir, n = 1): Vec3Like => cell(p.x + d.x * n, p.y, p.z + d.z * n);
export const up = (p: Vec3Like, n = 1): Vec3Like => cell(p.x, p.y + n, p.z);

/** The main tunnel's next step from the stand (the feet's cell): its head cell first, then its feet cell. */
export function nextCells(stand: Vec3Like, d: Dir): [Vec3Like, Vec3Like] {
  const a = step(stand, d);
  return [up(a), a];
}

/** One shaft's cells from the stand, nearest first, in the head's row. */
export function shaftCells(stand: Vec3Like, d: Dir, side: "left" | "right", depth = BRANCH_DEPTH): Vec3Like[] {
  const s = side === "left" ? leftOf(d) : rightOf(d);
  const out: Vec3Like[] = [];
  for (let k = 1; k <= depth; k++) out.push(up(step(stand, s, k), BRANCH_ROW));
  return out;
}

/** Where shafts are dug: the tunnel's first cell and every BRANCH_EVERY after it. */
export const shaftsHere = (sinceShafts: number): boolean => sinceShafts >= BRANCH_EVERY;

/**
 * strip1: whether the call digs shafts at all (pure): not with lava the only thing looked for (`lavaAlone`, the knob
 * stripLavaKnobs.noShafts of stripMine.ts): lava near is heard, the shafts only slow the way. Any ore wanted: shafts.
 */
export function shaftsFor(want: { iron?: number; gold?: number; coal?: number; diamond?: number; lava?: boolean }, lavaAlone = true): boolean {
  if (!lavaAlone || want.lava !== true) return true;
  return [want.iron, want.gold, want.coal, want.diamond].some((n) => (n ?? 0) > 0);
}

/** A cell as the call reads it: its block's name, and whether it is a full block (a collision box of a whole cell). */
export type CellRead = (p: Vec3Like) => { name: string; full: boolean } | null;

/**
 * 13b: a floor that holds a player who stands on it: a full block (not lava or water), and a falling one (gravel, sand)
 * only on another full block (a dig beside it lets one with open space under it fall, the player with it).
 */
export function floorHolds(at: Vec3Like, read: CellRead): boolean {
  const b = read(at);
  if (!b || !b.full || b.name === "lava" || WATERS.has(b.name)) return false;
  if (!FALLING.has(b.name)) return true;
  const under = read(up(at, -1));
  return !!under && under.full && under.name !== "lava" && !WATERS.has(under.name);
}

/**
 * 13b: where the eyes look up into a hole an ore left over a shaft's cell `shaft` from (stripMine.ts lookFromUnder).
 * 9k's stand, the shaft's foot: the cell under the shaft (the walk digs it), the eyes in the shaft's cell under the hole;
 * only with a floor that holds under that foot (floorHolds). Without one, the shaft dug over a cave whose roof is the
 * shaft's floor one block thick (z12b-s8 at y 16, the cave from y 15 down to 0), the plugin's way to the foot was a row
 * of those cells under the shaft dug and blocks set under them over the cave, and its digs ran from where the bot stood:
 * on the shaft's floor, which went with it (17 down). A player there stands in the shaft's own cell on its floor, the
 * eyes in the hole: that stand (`foot` false) when the shaft's floor holds; else none (the hole not looked into).
 */
export function holeLookStand(shaft: Vec3Like, read: CellRead): { at: Vec3Like; foot: boolean } | null {
  const foot = up(shaft, -1);
  if (floorHolds(up(foot, -1), read)) return { at: foot, foot: true };
  if (floorHolds(foot, read)) return { at: { ...shaft }, foot: false };
  return null;
}

const N6: ReadonlyArray<[number, number, number]> = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
export const faceNeighbours = (p: Vec3Like): Vec3Like[] => N6.map(([dx, dy, dz]) => cell(p.x + dx, p.y + dy, p.z + dz));

export interface PatternYield {
  periods: number;
  dug: number;
  seen: number;
  perDug: number;
  /** Of the head's row 1 to `depth` out on both sides, along the middle periods: the share dug or seen. */
  headRowSeen: number;
}

/**
 * The pattern on a grid of rock (pure): a main tunnel along +x, its feet's row y 0 and head's y 1, and every `every`
 * cells shafts `depth` deep on both sides (`rows` [1]: one high at the head's row; [0, 1]: two high). Blocks dug, and the
 * distinct blocks the digs expose (a face against a dug cell), over `periods` periods.
 */
export function patternYield(every: number, depth: number, rows: readonly number[] = [BRANCH_ROW], periods = 20): PatternYield {
  const dug = new Set<string>();
  const length = every * periods;
  for (let x = 0; x < length; x++) {
    dug.add(keyOf(cell(x, 0, 0)));
    dug.add(keyOf(cell(x, 1, 0)));
    if (x % every !== 0) continue;
    for (const side of [1, -1]) for (let k = 1; k <= depth; k++) for (const y of rows) dug.add(keyOf(cell(x, y, side * k)));
  }
  const seen = new Set<string>();
  for (const k of dug) {
    const [x, y, z] = k.split(",").map(Number);
    for (const n of faceNeighbours(cell(x, y, z))) if (!dug.has(keyOf(n))) seen.add(keyOf(n));
  }
  // The head's row between the first and last periods (no ends), 1 to depth out on both sides.
  let row = 0;
  let rowSeen = 0;
  for (let x = every; x < length - every; x++) {
    for (const side of [1, -1]) {
      for (let k = 1; k <= depth; k++) {
        const c = keyOf(cell(x, BRANCH_ROW, side * k));
        row++;
        if (dug.has(c) || seen.has(c)) rowSeen++;
      }
    }
  }
  return { periods, dug: dug.size, seen: seen.size, perDug: Math.round((seen.size / dug.size) * 100) / 100, headRowSeen: Math.round((rowSeen / Math.max(1, row)) * 100) / 100 };
}

// ---- what an opened cell shows ----------------------------------------------------------------------

/** The roles of a dug cell: the main tunnel's next head or feet cell, a shaft's cell, a climb's or a doorway's. */
export type CellRole = "head" | "feet" | "shaft" | "climb" | "doorHead" | "doorFeet";

export interface Neighbour {
  at: Vec3Like;
  name: string;
  /** 10w, lava only: whether it is a lake's (still, not the single source a fall runs out of: lavaKind.ts); unset counts as a lake's. */
  lake?: boolean;
}

const AIRS = new Set(["air", "cave_air", "void_air"]);
const WATERS = new Set(["water", "bubble_column"]);
const FALLING = new Set(["gravel", "sand", "red_sand", "suspicious_gravel", "suspicious_sand"]);
export const isAirName = (name: string | undefined): boolean => name !== undefined && AIRS.has(name);

export interface Opening {
  /** Lava touching the opened cell. */
  lava: Vec3Like[];
  /** 10w: of that lava, a lake's (still, not a spring): what lava looked for is found at or climbed to; the rest is a fall or a stream. */
  lakeLava: Vec3Like[];
  /** All of that lava lies right under the opened cell: it does not run into it. */
  lavaOnlyBelow: boolean;
  water: Vec3Like[];
  /** Open space touching it that the call did not dig (a pocket, a cave, a hole in the floor). */
  open: Vec3Like[];
  /** The open space right under it (the floor gone). */
  openBelow: boolean;
  /** Gravel or sand right over it: it falls in. */
  fallsIn: boolean;
}

/** What touches the opened cell `at` (its face neighbours as seen), `ours`: the cells the call opened itself. Pure. */
export function openingOf(at: Vec3Like, around: readonly Neighbour[], ours: (p: Vec3Like) => boolean): Opening {
  const lava: Vec3Like[] = [];
  const lakeLava: Vec3Like[] = [];
  const water: Vec3Like[] = [];
  const open: Vec3Like[] = [];
  let fallsIn = false;
  for (const n of around) {
    if (n.name === "lava") {
      lava.push(n.at);
      if (n.lake !== false) lakeLava.push(n.at);
    }
    else if (WATERS.has(n.name)) water.push(n.at);
    else if (AIRS.has(n.name) && !ours(n.at)) open.push(n.at);
    else if (FALLING.has(n.name) && n.at.y === at.y + 1 && n.at.x === at.x && n.at.z === at.z) fallsIn = true;
  }
  const below = (p: Vec3Like): boolean => p.x === at.x && p.z === at.z && p.y === at.y - 1;
  return { lava, lakeLava, lavaOnlyBelow: lava.length > 0 && lava.every(below), water, open, openBelow: open.some(below), fallsIn };
}

/**
 * What to do about an opened cell (pure):
 *  - "go": nothing in the way;
 *  - "seal": lava or water that runs into it (the cell filled again with a carried block at once: lava runs a cell in
 *    1.5 s, water in 0.25 s), or lava under a cell of the way that is not what is looked for: the way there ends;
 *  - "lake": lava looked for, right under a cell at the feet's height of the way: its top one under the stand;
 *  - "climb": lava looked for, at or over the feet's height (it runs in: sealed first): the stand goes up to one over it;
 *  (10w: lava looked for is a lake's lava only, `lakeLava`; a fall or a stream, flowing or the single source it runs out
 *  of, is sealed as lava not looked for, its words saying so);
 *  - "space": open space the call did not dig: a pocket, a cave or a hole under the way (looked at by its size);
 *  - "blocked": nothing to do about it here.
 */
export type Answer = "go" | "seal" | "lake" | "climb" | "space";

export function answerTo(o: Opening, role: CellRole, wantLava: boolean): { act: Answer; why: string } {
  const feetRow = role === "feet" || role === "doorFeet";
  if (o.lava.length > 0) {
    const where = o.lava.map((p) => `(${p.x}, ${p.y}, ${p.z})`).join(", ");
    const lake = wantLava && o.lakeLava.length > 0;
    const fall = wantLava && !lake ? " (flowing: a lava fall or stream, no lake)" : "";
    if (o.lavaOnlyBelow && feetRow) return lake ? { act: "lake", why: `lava under the way at ${where}: its top one under the feet` } : { act: "seal", why: `lava in the floor ahead at ${where}${fall}` };
    if (lake) return { act: "climb", why: `lava at ${o.lakeLava.map((p) => `(${p.x}, ${p.y}, ${p.z})`).join(", ")}, at or over the feet's height: sealed, then up to one over its top` };
    return { act: "seal", why: `lava ${o.lavaOnlyBelow ? "under" : "beside or over"} the opened cell at ${where}${fall}` };
  }
  if (o.water.length > 0) return { act: "seal", why: `water at ${o.water.map((p) => `(${p.x}, ${p.y}, ${p.z})`).join(", ")}` };
  if (o.open.length > 0) return { act: "space", why: `open space at ${o.open.map((p) => `(${p.x}, ${p.y}, ${p.z})`).slice(0, 3).join(", ")}${o.openBelow ? " (under the way)" : ""}` };
  return { act: "go", why: "" };
}

/**
 * A count of connected open cells from the opening at least this large is a cave (else a pocket): 8u's walk guard's own
 * number (bareCave.ts, caves.ts's CAVE_FREE_CELLS), so that what the guard keeps a bot out of the strip mine seals or
 * stops at, and a pocket it walks through is none to the guard either (the server test: 40 called a room of 245 cells
 * a cave that mc.exploreCave saw too little of).
 */
export const CAVE_CELLS = 100;

/** Open space met: "cave" (CAVE_CELLS or more connected), "hole" (a pocket under the way), "pocket" (a small one beside it). */
export function spaceKind(cells: number, openBelow: boolean, role: CellRole): "cave" | "hole" | "pocket" {
  if (cells >= CAVE_CELLS) return "cave";
  return openBelow && (role === "feet" || role === "doorFeet") ? "hole" : "pocket";
}

// ---- turning ----------------------------------------------------------------------------------------

/** Back along the main tunnel before a turn after the way ahead was blocked: the new way's first cells away from it. */
export const TURN_BACK = 2;
/** Back along it again when neither side goes on from a spot ("a few blocks behind"). */
export const BACK_STEP = 4;
/** Spots in a row with no way on before it stops (a dead end all round). */
export const DEAD_ENDS = 4;

/**
 * The ways to try from `from` after the way `d` was blocked (pure): left and right of it, not one tried from here, not
 * one whose first cells touch lava seen (the cells and their face neighbours, 3 out); toward `lead` first (lava heard,
 * when lava is looked for), then the side with fewer of the call's own cells ahead (`oursAhead`), then left on even
 * turns and right on odd ones.
 */
export function turnWays(d: Dir, from: Vec3Like, tried: readonly Dir[], lavaSeen: (p: Vec3Like) => boolean, oursAhead: (way: Dir) => number, turns: number, lead?: Dir | null): Dir[] {
  const ways = [leftOf(d), rightOf(d)].filter((w) => !tried.some((t) => sameDir(t, w)));
  const nearLava = (w: Dir): boolean => {
    for (let k = 1; k <= 3; k++) {
      for (const dy of [0, 1]) {
        const c = up(step(from, w, k), dy);
        if (lavaSeen(c) || faceNeighbours(c).some(lavaSeen)) return true;
      }
    }
    return false;
  };
  return ways
    .filter((w) => !nearLava(w))
    .map((w, i) => ({ w, score: (lead && sameDir(lead, w) ? 100 : 0) - oursAhead(w) * 2 + ((turns + i) % 2 === 0 ? 1 : 0) }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.w);
}

// ---- the tunnel of before, after a flight (9p) ------------------------------------------------------------
// The death of z9l-s6 (2026-11-24): bare at y 16, the tunnel's last cell beside a cave; 2 zombies and a skeleton came
// out of it, the group flight ran 18 west along the tunnel and sealed the passage at its end (3 of them shut off behind
// it); 25 s later the call again went "on in the tunnel of before" there: the walk back 17 blocks to the seal, the digs
// on beside it into the same cave and the same group, shot dead in the next flight. A call goes on in its tunnel only
// while nothing is known at the tunnel's end; else it starts a new one from where the bot stands, away from them. Not a
// lock: the call's own choice at its start, made again at every call on what is known then.

/** A flight's seal (sealBehind.ts) younger than this, at the tunnel's end or on the way back to it, holds the resume. */
export const RESUME_SEAL_MS = 60_000;
/** A seal's cell within this of the tunnel's last cell is at its end (the run: 1.4, the passage beside it). */
export const RESUME_SEAL_NEAR = 3;
/** A seal's cell within this of a cell of the tunnel between the bot and its end is on the way back (the server test: in the tunnel, one short of its end). */
export const RESUME_WAY_NEAR = 2;
/** A hostile in sight within this of the tunnel's last cell. */
export const RESUME_SEEN_NEAR = 10;
/** A hostile heard (not its hurt or death) within this long, from within RESUME_HEARD_NEAR of the tunnel's last cell, while the bot is more than RESUME_HEARD_AWAY from it (not its own fight's place). */
export const RESUME_HEARD_MS = 20_000;
export const RESUME_HEARD_NEAR = 8;
export const RESUME_HEARD_AWAY = 4;

export interface ResumeFacts {
  /** The tunnel's last cell (where a call again would go on). */
  end: Vec3Like;
  /** The bot's feet cell. */
  bot: Vec3Like;
  /** The tunnel's cells in order (its trail), the last one `end`. */
  trail: readonly Vec3Like[];
  /** Flights' seals still in place: their cells, how long ago, how many mobs they shut off. */
  seals: ReadonlyArray<{ cells: readonly Vec3Like[]; agoMs: number; shut: number }>;
  /** Hostiles in sight now, where they stand. */
  seen: ReadonlyArray<{ name: string; at: Vec3Like }>;
  /** Hostile sounds heard (ambient, steps, shots; not hurt or death), where and how long ago. */
  heard: ReadonlyArray<{ what: string; at: Vec3Like; agoMs: number }>;
}

const dist = (a: Vec3Like, b: Vec3Like): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/**
 * Why the tunnel of before is not gone on with now (pure), and what it is away from; null to go on in it:
 *  - a flight's seal younger than RESUME_SEAL_MS at the tunnel's end (within RESUME_SEAL_NEAR of its last cell) or on the
 *    way back to it (within RESUME_WAY_NEAR of a tunnel cell from the one nearest the bot to the last): the tunnel's end is
 *    where the bot ran from;
 *  - a hostile in sight within RESUME_SEEN_NEAR of the tunnel's last cell;
 *  - a hostile heard there (within RESUME_HEARD_NEAR, the last RESUME_HEARD_MS) while the bot is away from it.
 */
export function resumeHeld(f: ResumeFacts): { why: string; from: Vec3Like[] } | null {
  const why: string[] = [];
  const from: Vec3Like[] = [];
  let nearest = 0;
  for (let i = 1; i < f.trail.length; i++) if (dist(f.trail[i], f.bot) < dist(f.trail[nearest], f.bot)) nearest = i;
  const way = f.trail.slice(nearest);
  const seal = f.seals
    .filter((s) => s.agoMs <= RESUME_SEAL_MS)
    .find((s) => s.cells.some((c) => dist(c, f.end) <= RESUME_SEAL_NEAR || way.some((t) => dist(c, t) <= RESUME_WAY_NEAR)));
  if (seal) {
    const c = seal.cells[0];
    why.push(`a flight sealed it off ${Math.round(seal.agoMs / 1000)} s ago at (${c.x}, ${c.y}, ${c.z})${seal.shut > 0 ? ` against ${seal.shut} of the mobs it ran from` : ""}`);
    from.push(...seal.cells);
  }
  const seen = f.seen.filter((e) => dist(e.at, f.end) <= RESUME_SEEN_NEAR);
  if (seen.length > 0) {
    why.push(`${namesOf(seen.map((e) => e.name))} in sight there`);
    from.push(...seen.map((e) => e.at));
  }
  const heard = dist(f.bot, f.end) > RESUME_HEARD_AWAY ? f.heard.filter((h) => h.agoMs <= RESUME_HEARD_MS && dist(h.at, f.end) <= RESUME_HEARD_NEAR) : [];
  if (heard.length > 0) {
    why.push(`${namesOf(heard.map((h) => h.what))} heard there in the last ${Math.round(RESUME_HEARD_MS / 1000)} s`);
    from.push(...heard.map((h) => h.at));
  }
  return why.length > 0 ? { why: why.join("; "), from } : null;
}

const namesOf = (names: readonly string[]): string => [...new Set(names)].join(", ");

/** The open cells ahead that cost a way its score (an own tunnel or open space: no new rock to see). */
export const AWAY_OPEN_LOOK = 8;
const AWAY_OPEN_COST = 0.2;
/** A way within this of straight at them (its cosine to the way away from them under this) is toward them. */
const AWAY_TOWARD = -0.25;

/**
 * The new tunnel's ways from the bot's cell, away from `from` (pure), best first: never toward them (more than about
 * 105 degrees from straight away), the most away first, less for each open cell at the feet's row in the first
 * AWAY_OPEN_LOOK ahead (`openAhead`: its own tunnel of before, open space: a new tunnel is for rock not seen), none whose
 * first cells touch lava seen (as a turn's). Ties in the order north, east, south, west.
 */
export function awayWays(bot: Vec3Like, from: readonly Vec3Like[], openAhead: (w: Dir) => number, lavaSeen: (p: Vec3Like) => boolean): Dir[] {
  const cx = from.length > 0 ? from.reduce((s, p) => s + p.x + 0.5, 0) / from.length : bot.x + 0.5;
  const cz = from.length > 0 ? from.reduce((s, p) => s + p.z + 0.5, 0) / from.length : bot.z + 0.5;
  const ax = bot.x + 0.5 - cx;
  const az = bot.z + 0.5 - cz;
  const len = Math.hypot(ax, az);
  const nearLava = (w: Dir): boolean => {
    for (let k = 1; k <= 3; k++) {
      for (const dy of [0, 1]) {
        const c = up(step(bot, w, k), dy);
        if (lavaSeen(c) || faceNeighbours(c).some(lavaSeen)) return true;
      }
    }
    return false;
  };
  return [COMPASS.north, COMPASS.east, COMPASS.south, COMPASS.west]
    .map((w) => ({ w, cos: len >= 0.5 ? (w.x * ax + w.z * az) / len : 0 }))
    .filter((s) => s.cos >= AWAY_TOWARD && !nearLava(s.w))
    .map((s) => ({ w: s.w, score: s.cos - AWAY_OPEN_COST * Math.min(AWAY_OPEN_LOOK, openAhead(s.w)) }))
    .sort((a, b) => b.score - a.score)
    .map((s) => s.w);
}

// ---- the level ----------------------------------------------------------------------------------------

export type WantKind = "iron" | "gold" | "coal" | "diamond" | "lava";

/**
 * The feet's level for what is looked for (the packs' numbers): iron round y 16; gold -16; coal 40; diamonds -53 (they
 * get more common down to the bedrock, but below y -54 every cave is lava up to y -55: at -53 the tunnel's floor is above
 * it); lava -54 (one over the deep lakes' top at -55, their surface below the doorway).
 */
export const LEVELS: Readonly<Record<WantKind, number>> = { iron: 16, gold: -16, coal: 40, diamond: -53, lava: -54 };
/** The overworld's lowest feet's level: below it is bedrock (digDown's own). */
export const LOWEST_LEVEL = -58;
/** Within this of the level the tunnel starts where the bot stands. */
export const LEVEL_SLACK = 2;

/** The level for the kinds still short, in this order of need: lava, diamond, gold, iron, coal. */
export function levelFor(short: readonly WantKind[]): number {
  for (const k of ["lava", "diamond", "gold", "iron", "coal"] as const) if (short.includes(k)) return LEVELS[k];
  return LEVELS.iron;
}

// ---- 16p: the stair started again a few blocks on -------------------------------------------------------------

/**
 * 16p (docs/phases/16p.md), the owner's word of 2026-12-02 ("Yes, start again by itself"): when the strip mine's stair down
 * stops for water round its step, an open cave under its next step (out of full gear: 13n2's and 10d's stop stays, the stair
 * never goes into it) or a perch, the strip mine itself walks a few blocks on to solid ground and starts its stair again
 * there, a bounded number of times, until it is at its level. z16f-s7 (the line ad423e5a) had no iron after 50 minutes:
 * its stair stopped at an open cave at y 33 (15.5 min), at water all round at y 53 (20.9) and y 62 (30.4), and on a perch
 * at the start (31.5); each stop ended the call, and the model spent its time elsewhere.
 * Why a stop of the stair (digDown's) is one to start again from, or null (pure): the cave (`cave`: the step refused at an
 * open cave), a perch (digDown's refusal at the start, or its stop on the way), every direction blocked with water among
 * them (`water`), or else with an open drop of more than 3 under a step among them (`drop`: a cave under the stair's foot, its
 * floors laid and still open space every way: the server test's water62 at y 45). Lava alone, the step limit, an attack, a
 * step that did not happen: not this round's (the stop as before).
 */
export type RestartWhy = "water" | "cave" | "drop" | "perch" | "nest";

export interface StairStop {
  stoppedBecause?: string;
  tried?: ReadonlyArray<{ problem: string }>;
  /** The step refused by the cave guard (digDown's `cave`). */
  cave?: boolean;
  /** What digDown threw, when it threw. */
  error?: { code: string; message: string };
}

export function restartWhy(s: StairStop): RestartWhy | null {
  if (s.error) return s.error.code === "cannot_dig" && /a perch with a fall/.test(s.error.message) ? "perch" : null;
  if (s.cave) return "cave";
  const why = s.stoppedBecause ?? "";
  if (/^the bot stands on a perch/.test(why)) return "perch";
  if (!/^every direction is blocked here/.test(why)) return null;
  const problems = (s.tried ?? []).map((t) => t.problem);
  // nest1 (nest.ts): the way ahead lies in a nest of spawners' reach.
  if (problems.some((p) => /^a nest's reach/.test(p))) return "nest";
  if (problems.some((p) => /^(water|bubble_column) at/.test(p))) return "water";
  if (problems.some((p) => /^an open drop of more than/.test(p))) return "drop";
  return null;
}

/** 16p: at most so many new starts of the stair in a call. */
export const STAIR_RESTARTS = 3;
/**
 * 16p: the n-th new start at least n times this (horizontally) from every stop so far: z16f-s7's aquifer at y 44..52 (the
 * server test's water53) lies under 40 blocks of the stair's way, and a new start 5, 10 or 15 from the latest stop alone kept
 * landing over it, its stops wandering in it.
 */
export const RESTART_AWAY = 5;
/** 16p: the stands looked for within this (each way) of the bot, along open ground it can walk. */
export const RESTART_LOOK = 20;
/**
 * 16p: the stair in legs of at most so many steps, the worn pickaxes' making between them: a step digs three cells, so a
 * leg wears a pickaxe by 30 or so, under the strip mine's reserve of 40 (caves.ts PICKAXE_RESERVE). z16f-s7's first stair
 * (10.2 min) wore its stone and wooden pickaxe out on the way down (97 uses for 63 steps), and in the one-wide stair with no
 * pickaxe left no spot could be dug for the table: "missing_tool" at a copper ore at y 46.
 */
export const STAIR_LEG = 10;

export interface StandCandidate {
  at: Vec3Like;
  /** The walk there in blocks (the path's length). */
  walk: number;
}

/**
 * 16p: the stand to start the stair again from (pure): of the candidates (feet cells on solid ground the bot can walk to),
 * the nearest by the walk that lies at least `n` x RESTART_AWAY from the stop and from every stop before (`earlier`), and
 * that `fit` takes (a floor that holds, open cells for the body, no perch); null when none.
 */
export function restartStand(cands: readonly StandCandidate[], stop: Vec3Like, earlier: readonly Vec3Like[], n: number, fit: (p: Vec3Like) => boolean): StandCandidate | null {
  const far = (a: Vec3Like, b: Vec3Like): number => Math.hypot(a.x - b.x, a.z - b.z);
  return [...cands].filter((c) => far(c.at, stop) >= RESTART_AWAY * n && earlier.every((q) => far(c.at, q) >= RESTART_AWAY * n) && fit(c.at)).sort((a, b) => a.walk - b.walk)[0] ?? null;
}

/**
 * 16p: the new stair's ways from the stand, best first (pure): away from every stop so far (awayWays: never toward them as a
 * whole), and not within 45 degrees of the way to any one of them while another way is left (the server test's water62: a way
 * "away" from two stops' middle ran south onto the second, the cave under it, 10 blocks off); none whose first step digs the
 * floor of the way back up the stair (`backUnder`: digDown's wayBackUnder refuses it).
 */
export function restartWays(stand: Vec3Like, stops: readonly Vec3Like[], backUnder: (w: Dir) => boolean): Dir[] {
  const ways = awayWays(stand, stops, () => 0, () => false).filter((w) => !backUnder(w));
  const toward = (w: Dir, q: Vec3Like): boolean => {
    const dx = q.x - stand.x;
    const dz = q.z - stand.z;
    const len = Math.hypot(dx, dz);
    return len >= 0.5 && (w.x * dx + w.z * dz) / len >= TOWARD_ONE;
  };
  const clear = ways.filter((w) => !stops.some((q) => toward(w, q)));
  return clear.length > 0 ? clear : ways;
}

/** 16p: a way this close to the way to a stop (its cosine: 45 degrees) heads at it. */
const TOWARD_ONE = Math.SQRT1_2;

// ---- 16a: the Nether's gold strip digs only netherrack ------------------------------------------------------

/**
 * 16a, the owner's word of 2026-12-01 (netherGold.ts has it whole): the gold strip in the Nether digs "through netherrack ...
 * not in other rock such as basalt". Netherrack, its nylium top (crimson, warped: netherrack under a grass of its own) and the
 * ores the game sets into netherrack (nether gold ore only replaces netherrack, as the quartz ore does). Basalt, blackstone,
 * magma, soul sand and soil, gravel, glowstone and the rest are other rock: no gold ore lies in them.
 */
export const NETHERRACK_ROCK: ReadonlySet<string> = new Set(["netherrack", "crimson_nylium", "warped_nylium", "nether_gold_ore", "nether_quartz_ore"]);

/** 16a: a cell the gold strip leaves (pure): a full block of other rock. Open cells, plants and the like are not rock. */
export const otherRock = (name: string, fullBlock: boolean): boolean => fullBlock && !NETHERRACK_ROCK.has(name);

// ---- the time --------------------------------------------------------------------------------------------

export const STRIP_SECONDS = 300;
export const STRIP_SECONDS_MAX = 570;

// ---- what to say after a call -----------------------------------------------------------------------------

export interface StripFacts {
  stoppedBecause: string;
  short: readonly string[];
  lava?: { at: Vec3Like; stand: Vec3Like } | null;
  lavaWanted: boolean;
  castDone?: boolean;
  wayBack: { to: Vec3Like; blocks: number };
  level: number;
}

/** The `next` of the result: what to do after this call (pure). */
export function stripNext(f: StripFacts): string {
  const back = ` (the way back: ${f.wayBack.blocks} blocks to (${f.wayBack.to.x}, ${f.wayBack.to.y}, ${f.wayBack.to.z}), the stair up)`;
  const s = f.stoppedBecause;
  if (f.lava && f.lavaWanted && !f.castDone) return `lava for the cast is in sight from here, its top one under the feet: mc.castPortal() right here, timeout_seconds 600${back}`;
  if (f.short.length === 0) return `all of it is carried: on with the plan (smelt the raw ore)${back}`;
  if (/^a cave opened/.test(s)) return `in full gear the cave goes first: mc.exploreCave({ want }) through it for ${f.short.join(", ")}; or call mc.stripMine again to mine on in the tunnel${back}`;
  if (/^low health|^under attack/.test(s)) return `deal with the danger or heal first (eat, mc.wait while the body heals, or back up the tunnel), then call mc.stripMine again: it goes on where it was${back}`;
  if (/^no food/.test(s)) return `get food first (mc.gatherFood() at the surface), then come back down and call mc.stripMine again${back}`;
  if (/^the pickaxes? (is|are) worn|^no pickaxe/.test(s)) return `make a pickaxe (3 cobblestone or cobbled_deepslate and 2 sticks), then call mc.stripMine again; keep one for the way back${back}`;
  if (/^the inventory is full/.test(s)) return `make room (store or throw out what the task does not need), then call mc.stripMine again${back}`;
  if (/^a dead end/.test(s)) return `move 10 or more blocks along the level (mc.goTo), or dig down a few blocks (mc.digDown(${f.level - 4})), and call mc.stripMine again there; still short ${f.short.join(", ")}`;
  if (/^the stair/.test(s)) return `${s.replace(/^[^:]*: /, "")}; then call mc.stripMine again`;
  return `call mc.stripMine again to mine on (it goes on where it was): still short ${f.short.join(", ")}${back}`;
}
