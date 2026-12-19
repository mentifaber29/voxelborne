// Round 22e (docs/phases/22e.md), z22f (main 69573e66, 2026-12-07, 150.27 min, a Nether fortress corridor): the group's flight
// from one wither skeleton at hand ran east along the corridor, the wither skeleton at its heels; at x -167 the next leg's pick
// (14j's dead end ahead, deadEnd.ts deadEndAheadReader: the corridor's east part ends over the open air, the junction's arms too)
// passed the dead end over for a refuge "with a way on" 28 steps west, back past the wither skeleton it fled from and toward the
// two skeletons that had dropped out of the group at 19 off. Read offline on the corridor's fixture (22e-z22f-corridor): the pick
// with 14j (-196, 64, 108), without it (-152, 64, 108). Dead 4 s later at x -190, every blow with the shield down.
//
// The owner's word of 2026-12-07 on every flight, translated: "In a flight he must never run toward the danger. He should always
// run away from the danger. If it goes no further, or it is a dead end, he should wall himself in, or pillar up, or fight as a
// last resort, but not run unprotected into the group of mobs." It replaces 5r's rule of 2026-11-18 (a way through or past the
// mobs counts as a way out). Kept of 5r, 10m and 20e: never "0 blocks", another free direction first, then the walls or the dig-in.
//
// So (`fleeAwayKnobs.on`, FLEEAWAY22E=off for the line), in the group's flight (reflexes.ts fleeGroup) no leg, step or new plan
// leads toward or through a known hostile:
// - The mobs: every hostile the reflexes know of (mobKnown.ts: seen, heard with a line, or hitting the bot) within AWAY_RADIUS,
//   but the neutral kinds (threats.ts NEUTRAL: an enderman, a piglin, a zombified piglin), a ghast (it flies; the owner's word:
//   ignored, kept moving) and the dragon (the End fight's), and a small cube (size 1; the owner's word: ignored).
// - A cell is toward one of them (towardWhich) when it is nearer to it than the bot is now, less AWAY_SLACK (a step's wobble),
//   or within AWAY_KEEP of one that is farther; and, for one within AWAY_KEEP, when it lies level with it or beyond it along the
//   line from the bot to it (a way round it on its far side is past it: z22f's corridor, three wide, passed the wither skeleton at
//   two off). A mob more than AWAY_HEIGHT above or below the cell bars nothing there (another floor). The bot's own cell is no way.
// - The refuges are the cells the flight's search reaches by cells none of which is toward one of them (awayBar as the search's
//   `pass`), the leg's walk keeps to such cells (the plugin's exclusion), and a leg whose way ahead (the plugin's live path, its
//   next AWAY_LOOK nodes) comes to lead toward one, read again from where the bot is, is cut and picked anew (wayAheadToward).
// - No refuge away though the terrain has one (the line's pick would have gone toward them): the flight goes no further. A dead
//   end (13u's read, its far end the refuge where the way there is away) gets 14k's pillar or 13u's walls there; elsewhere the
//   walls where it stands (the flight's no-way walls), up a pillar first from wither skeletons none within 14k's clear and no
//   walking shooter in sight (4 high, the ring rule); no blocks or walls that do not close: the fight with the shield up, the
//   last resort.
// - Not from inside them (`fleeAwayKnobs.inside`, FLEEAWAY22E_INSIDE=off for the rule without it; insideThem): the rule keeps the
//   bot from running into a group from outside it. Where it stands among them already (no refuge away, one that strikes within
//   AWAY_INSIDE_REACH), the rule's end was the walls that cannot close and the fight in the middle of them: z22e's place
//   (spawnerCave22e.itest.ts `group`, three zombies at 0.7 to 1.2 round the bot, a skeleton 0.9 to 1.3 off, health 10.7) with the
//   rule on: no refuge away, the walls "1 to place, 3 held, cannot close", the last fight, dead in every rep read (group2) and in
//   group3's; the line's flight out between them (two blows on the way) and its walls a few steps on lived. So that pick is the
//   line's (its refuge, its walk), and the next pick, from where the leg ended, reads the rule again.
import type { Bot } from "mineflayer";
import { cubeSize } from "./cubeFight";
import { knownHostiles } from "./mobKnown";
import { NEUTRAL } from "./threats";

/** 22e's switch (the server test's arms): on by default, FLEEAWAY22E=off for the line. */
export const fleeAwayKnobs = {
  on: (process.env.FLEEAWAY22E ?? "on").trim().toLowerCase() !== "off",
  /** Not from inside them: the line's pick where the bot stands among them (insideThem). */
  inside: (process.env.FLEEAWAY22E_INSIDE ?? "on").trim().toLowerCase() !== "off",
  /**
   * 22e2 (docs/phases/22e2.md): the plain flight (reflexes.ts flee: its way back, its legs to dry open ground, its legs by
   * direction) under the same rule; on by default, FLEEAWAY22E2=off for the line (the group's flight alone, as 22e left it).
   */
  plain: (process.env.FLEEAWAY22E2 ?? "on").trim().toLowerCase() !== "off"
};

/** One that strikes this near: the bot is among them (2.5, heldCell.ts WALLS_BEYOND: 21b's mark for its low walls). */
export const AWAY_INSIDE_REACH = 2.5;

/**
 * 22e (pure): at the rule's end (no refuge away from them), whether the bot stands inside them: one of `strikers` (their
 * distances: the group's that strike, not the shooters) within AWAY_INSIDE_REACH.
 */
export function insideThem(strikers: ReadonlyArray<number>): boolean {
  return strikers.some((d) => d <= AWAY_INSIDE_REACH);
}

/** One farther than this: a way comes no nearer to it than this (less AWAY_SLACK). One this near: nor level with it or past it. */
export const AWAY_KEEP = 8;
/** A way comes no nearer to one than the bot is now less this (a step's wobble, a cell's centre against the bot's spot). */
export const AWAY_SLACK = 0.5;
/** Level with one within AWAY_KEEP: this short of it along the line from the bot (at least AWAY_PAST_MIN out from the bot). */
export const AWAY_PAST = 1;
export const AWAY_PAST_MIN = 0.5;
/** One more than this above or below a cell's feet bars nothing there (another floor of the place). */
export const AWAY_HEIGHT = 3;
/** The known hostiles read for it, this near. */
export const AWAY_RADIUS = 24;
/** The leg's live path: this many of its next nodes read. */
export const AWAY_LOOK = 10;
/** Kinds no flight keeps away from: they fly (a ghast), the End fight has them (the dragon). Besides threats.ts NEUTRAL. */
export const AWAY_SKIPS: ReadonlySet<string> = new Set(["ghast", "ender_dragon"]);

export interface AwayMob {
  name: string;
  x: number;
  y: number;
  z: number;
}

type Spot = { x: number; y: number; z: number };

/** Whether a known hostile of `name` (a cube of `size`) counts for the rule (pure). */
export function awayCounts(name: string, size = 0): boolean {
  if (NEUTRAL.has(name) || AWAY_SKIPS.has(name)) return false;
  if ((name === "slime" || name === "magma_cube") && size <= 1) return false;
  return true;
}

/**
 * The mob a cell (`cell`: its block coordinates, the feet's) would lead toward from `from` (the bot's spot), else null (pure).
 */
export function towardWhich<T extends AwayMob>(from: Spot, cell: Spot, mobs: ReadonlyArray<T>): T | null {
  const cx = cell.x + 0.5;
  const cz = cell.z + 0.5;
  for (const m of mobs) {
    if (Math.abs(cell.y - Math.floor(m.y + 0.05)) > AWAY_HEIGHT) continue;
    const d0 = Math.hypot(m.x - from.x, m.z - from.z);
    const d = Math.hypot(m.x - cx, m.z - cz);
    if (d < Math.min(d0, AWAY_KEEP) - AWAY_SLACK) return m;
    if (d0 < AWAY_KEEP && d0 > 1e-3) {
      const along = ((cx - from.x) * (m.x - from.x) + (cz - from.z) * (m.z - from.z)) / d0;
      if (along >= Math.max(d0 - AWAY_PAST, AWAY_PAST_MIN)) return m;
    }
  }
  return null;
}

/** The search's `pass` turned round: true for a cell toward one of `mobs` from `from`; the bot's own cell never (pure). */
export function awayBar(from: Spot, mobs: ReadonlyArray<AwayMob>): (x: number, y: number, z: number) => boolean {
  const fx = Math.floor(from.x);
  const fy = Math.floor(from.y + 0.05);
  const fz = Math.floor(from.z);
  return (x, y, z) => !(x === fx && z === fz && Math.abs(y - fy) <= 1) && towardWhich(from, { x, y, z }, mobs) !== null;
}

/**
 * The mob the way ahead leads toward (pure): of the plugin's live path (`path`, its nodes in order, block coordinates), the
 * nodes after the one nearest the bot (`here`), the next AWAY_LOOK, the first toward one of `mobs` read from `here`; else null.
 */
export function wayAheadToward<T extends AwayMob>(here: Spot, path: ReadonlyArray<Spot>, mobs: ReadonlyArray<T>): T | null {
  if (path.length === 0 || mobs.length === 0) return null;
  let nearest = 0;
  let best = Infinity;
  for (let i = 0; i < path.length; i++) {
    const d = Math.hypot(path[i].x + 0.5 - here.x, path[i].y - here.y, path[i].z + 0.5 - here.z);
    if (d < best) {
      best = d;
      nearest = i;
    }
  }
  const fx = Math.floor(here.x);
  const fz = Math.floor(here.z);
  for (let i = nearest + 1; i < Math.min(path.length, nearest + 1 + AWAY_LOOK); i++) {
    const n = { x: Math.floor(path[i].x), y: Math.floor(path[i].y + 0.05), z: Math.floor(path[i].z) };
    if (n.x === fx && n.z === fz) continue;
    const m = towardWhich(here, n, mobs);
    if (m) return m;
  }
  return null;
}

/** 22e2: a leg by direction is read this often across (its cells along the line, at the feet's level). */
export const AWAY_LEG_STEP = 2;

/**
 * 22e2 (pure; the plain flight's legs by direction, reflexes.ts fleeWith): the mob a straight leg from `from` to `end` (block
 * coordinates across) leads toward, read from `from` at its cells every AWAY_LEG_STEP across at the feet's level (towardWhich),
 * else null. The bot's own cell is no way.
 */
export function legToward<T extends AwayMob>(from: Spot, end: { x: number; z: number }, mobs: ReadonlyArray<T>): T | null {
  if (mobs.length === 0) return null;
  const ex = end.x + 0.5 - from.x;
  const ez = end.z + 0.5 - from.z;
  const n = Math.max(1, Math.ceil(Math.hypot(ex, ez) / AWAY_LEG_STEP));
  const fx = Math.floor(from.x);
  const fy = Math.floor(from.y + 0.05);
  const fz = Math.floor(from.z);
  for (let i = 1; i <= n; i++) {
    const cell = { x: Math.floor(from.x + (ex * i) / n), y: fy, z: Math.floor(from.z + (ez * i) / n) };
    if (cell.x === fx && cell.z === fz) continue;
    const m = towardWhich(from, cell, mobs);
    if (m) return m;
  }
  return null;
}

/**
 * 22e2 (pure; the plain flight's way back, reflexes.ts retreat and wayBack): of `trail` (its points in order, the last where the
 * bot is), the index of the first point, from the end back, that leads toward one of `mobs`, read from `here` (towardWhich on the
 * point's cell): it and every point before it are no way back. -1 where none does.
 */
export function trailTowardFrom(here: Spot, trail: ReadonlyArray<Spot>, mobs: ReadonlyArray<AwayMob>): number {
  if (mobs.length === 0) return -1;
  const fx = Math.floor(here.x);
  const fz = Math.floor(here.z);
  for (let i = trail.length - 1; i >= 0; i--) {
    const cell = { x: Math.floor(trail[i].x), y: Math.floor(trail[i].y + 0.05), z: Math.floor(trail[i].z) };
    if (cell.x === fx && cell.z === fz) continue;
    if (towardWhich(here, cell, mobs)) return i;
  }
  return -1;
}

/** The known hostiles the rule keeps away from, now (AWAY_RADIUS, awayCounts). */
export function awayMobsOf(bot: Bot): AwayMob[] {
  return knownHostiles(bot, AWAY_RADIUS)
    .filter((e) => awayCounts(e.name, cubeSize(bot.entities[e.id] as never)))
    .map((e) => ({ name: e.name, x: e.position.x, y: e.position.y, z: e.position.z }));
}

/** The mobs in a line: "wither_skeleton 1.1, skeleton 19.4". */
export function awayWords(from: Spot, mobs: ReadonlyArray<AwayMob>): string {
  return mobs
    .map((m) => ({ name: m.name, d: Math.round(Math.hypot(m.x - from.x, m.z - from.z) * 10) / 10 }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 4)
    .map((m) => `${m.name} ${m.d}`)
    .join(", ");
}
