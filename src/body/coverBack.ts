// Round cover1 (docs/phases/cover1.md), cm4gd-03 (main a555372c, 2026-12-14, 87.5 min, the Nether, "Toby withered away"; full
// iron, a golden helmet, an iron sword, a shield, 7 rods, 120 cobblestone and 38 netherrack). On mc.pearlHunt's walk from the
// fortress north-west, 51 blocks from blaze #15040 and walking away from it, the bot stopped to set a block of its bridge and the
// blaze's fireball hit it. take_cover ("shot at by blaze from 52 blocks") found no spot out of the blaze's sight; its wall built
// nothing (the bot stood 0.10 across its cell's border toward the blaze, so the wall's cell held its own body and the first block
// was refused at once: reflexes.ts buildCover); and its last answer, "back the way it came", walked 24 blocks south along the
// trail: 13 nearer the blaze (52 to 39) and onto the two wither skeletons that had stood 17 and 21.6 off by the trail. Two blows,
// a second blaze's fireball, the Wither: dead 10 s after the walk's end.
//
// The owner's word of 2026-12-14 (translated): "yes, take_cover should not run back to the danger." And his rule for every flight
// since 2026-12-07 (22e, fleeAway.ts): always away from the danger, never toward the mobs; where it goes no further, the walls,
// a pillar, or the fight with the shield as the last resort.
//
// So (`coverBackKnobs.away`, COVER1=off for the line), take_cover's walk "back the way it came" (reflexes.ts coverFrom: no spot
// out of the shooter's sight, no wall built) never leads toward the danger:
// - The danger: the shooter the cover is taken from, of any kind; the other shooters the cover reads (coverFrom's `alsoFrom`);
//   and the hostile mobs the reflexes know of (22e2's awayMobsOf: mobKnown.ts, within fleeAway.ts AWAY_RADIUS).
// - Toward (backTowardFrom, read from the trail's end back, point by point): a point the straight way to which comes more than
//   COVER_BACK_SLACK nearer a shooter than the bot stands now (13w's wayNearerShooter with a wider slack: the bot's own spot
//   against its trail's last point wobbles by a block, more after a hit's push); or a point toward a known mob by 22e2's reading
//   (fleeAway.ts towardWhich: nearer one within AWAY_KEEP, or within AWAY_KEEP of one farther, or level with or past one). That
//   point and every older one are no way back; the walk goes to the oldest point after it, as far back as the way keeps away.
// - No point left though the line had one: (1) one leg away (reflexes.ts coverLegAway: of the dry cells the bot can walk to by
//   cells none of which is toward a danger, coverBar, the one farthest gained from the nearest danger soonest, pickAwayCells; at
//   most COVER_AWAY_MS, the walk-back's time); (2) the wall of carried blocks was asked before any walk, as on the line; (3)
//   else no walk: the reaction ends where the bot stands, the guard's shield beside whatever runs next (8v6's `stay`).
//   13w's rule for a walking shooter is kept: with no way back that keeps from it, its own flight (bareFlightFrom) as before.
//
// `coverBackKnobs.wall` (COVER1_WALL=off for the line): the wall where the bot stands across a border. buildCover sets its blocks
// in the cell beside the feet's toward the shooter; a body within 0.3 of that border reaches into that cell, and a block is never
// set into the bot's own body (wayOut.ts placeRefusal). So first onto the middle of the block it stands on, at a sneak
// (caveFlight.ts toNookMiddle, nav.ts supportingCell), then the wall from there (wallInBody).
import { type AwayMob, awayBar, towardWhich } from "./fleeAway";
import { boxColumns } from "./wayOut";

/** cover1's switches (the server test's arms): on by default; COVER1=off, COVER1_WALL=off for the line. */
export const coverBackKnobs = {
  /** take_cover's way back never toward the danger; one leg away, else no walk. */
  away: (process.env.COVER1 ?? "on").trim().toLowerCase() !== "off",
  /** The wall's cell with the bot's own body in it: onto its block's middle first. */
  wall: (process.env.COVER1_WALL ?? "on").trim().toLowerCase() !== "off"
};

/** A way back comes no nearer a shooter than the bot stands now less this (its spot against its trail's last point, a hit's push). */
export const COVER_BACK_SLACK = 2;
/** The walk back's point at least this far off (the line's), and the leg away's cell at least this far across. */
export const COVER_BACK_MIN = 6;
/** The leg away: its search this far across, of at most this many cells. */
export const COVER_AWAY_RADIUS = 16;
export const COVER_AWAY_NODES = 800;
/** The leg away at most this long (the walk back's time). */
export const COVER_AWAY_MS = 6000;
/** The leg away's cell at least this much farther from every danger than the bot stands now. */
export const COVER_AWAY_GAIN = 3;
/** Farther gained than this counts no more: the nearer cell wins. */
export const COVER_AWAY_ENOUGH = 12;

type Across = { x: number; z: number };
type Spot = { x: number; y: number; z: number };

/**
 * Whether the straight way from `from` to `to` comes nearer the shooter at `shooter` than `from` is, by more than `slack` (the
 * closest point of the line, across; 13w's wayNearerShooter). Pure.
 */
export function wayNearer(from: Across, to: Across, shooter: Across, slack = COVER_BACK_SLACK): boolean {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const length2 = dx * dx + dz * dz;
  if (length2 < 1e-6) return false;
  const now = Math.hypot(shooter.x - from.x, shooter.z - from.z);
  const t = Math.max(0, Math.min(1, ((shooter.x - from.x) * dx + (shooter.z - from.z) * dz) / length2));
  return Math.hypot(from.x + dx * t - shooter.x, from.z + dz * t - shooter.z) < now - slack;
}

/** What a way back leads toward: the trail's point it does so at, and the shooter (its index in the list) or the known mob. */
export interface BackToward {
  index: number;
  shooter: number | null;
  mob: AwayMob | null;
}

/**
 * Of `trail` (its points in order, the last where the bot is), the first point, from the end back, that leads toward a danger,
 * read from `here`: toward one of `shooters` (wayNearer) or toward one of `mobs` (22e2's towardWhich on the point's cell). It and
 * every point before it are no way back. Null where none does. Pure.
 */
export function backTowardFrom(here: Spot, trail: ReadonlyArray<Spot>, shooters: ReadonlyArray<Across>, mobs: ReadonlyArray<AwayMob>): BackToward | null {
  const fx = Math.floor(here.x);
  const fz = Math.floor(here.z);
  for (let i = trail.length - 1; i >= 0; i--) {
    const p = trail[i];
    const shooter = shooters.findIndex((s) => wayNearer(here, p, s));
    if (shooter >= 0) return { index: i, shooter, mob: null };
    const cell = { x: Math.floor(p.x), y: Math.floor(p.y + 0.05), z: Math.floor(p.z) };
    if (cell.x === fx && cell.z === fz) continue;
    const mob = towardWhich(here, cell, mobs);
    if (mob) return { index: i, shooter: null, mob };
  }
  return null;
}

/**
 * The leg away's shut cells: true for a cell toward a danger from `here` (a cell's middle more than COVER_BACK_SLACK nearer one
 * of `shooters` than the bot is now, or 22e2's awayBar for `mobs`); the bot's own cell never. Pure.
 */
export function coverBar(here: Spot, shooters: ReadonlyArray<Across>, mobs: ReadonlyArray<AwayMob>): (x: number, y: number, z: number) => boolean {
  const fx = Math.floor(here.x);
  const fy = Math.floor(here.y + 0.05);
  const fz = Math.floor(here.z);
  const now = shooters.map((s) => Math.hypot(s.x - here.x, s.z - here.z));
  const mobBar = mobs.length ? awayBar(here, mobs) : null;
  return (x, y, z) => {
    if (x === fx && z === fz && Math.abs(y - fy) <= 1) return false;
    if (shooters.some((s, i) => Math.hypot(x + 0.5 - s.x, z + 0.5 - s.z) < now[i] - COVER_BACK_SLACK)) return true;
    return mobBar ? mobBar(x, y, z) : false;
  };
}

/** How much farther a cell is from the nearest-gained of `dangers` than `here` is (the least over them; 99 with none). Pure. */
export function gainFrom(here: Across, cell: Across, dangers: ReadonlyArray<Across>): number {
  let least = 99;
  for (const d of dangers) least = Math.min(least, Math.hypot(cell.x + 0.5 - d.x, cell.z + 0.5 - d.z) - Math.hypot(here.x - d.x, here.z - d.z));
  return least;
}

/**
 * The leg away's cells, the best first (pure): of `cells` (the search's, each with its steps), those no bad floor (`hot`), at least
 * COVER_BACK_MIN across from `here` and at least COVER_AWAY_GAIN farther from every one of `dangers` (the shooters' eyes and the
 * known mobs, across) than the bot is now; the farthest gained (up to COVER_AWAY_ENOUGH) less a quarter for each step there.
 */
export function pickAwayCells<T extends { x: number; y: number; z: number; steps: number; hot?: boolean }>(cells: ReadonlyArray<T>, here: Across, dangers: ReadonlyArray<Across>): T[] {
  const scored: Array<{ c: T; score: number }> = [];
  for (const c of cells) {
    if (c.hot || Math.hypot(c.x + 0.5 - here.x, c.z + 0.5 - here.z) < COVER_BACK_MIN) continue;
    const gain = gainFrom(here, c, dangers);
    if (gain < COVER_AWAY_GAIN) continue;
    scored.push({ c, score: Math.min(gain, COVER_AWAY_ENOUGH) - c.steps / 4 });
  }
  // A stable sort: of equals the first found (the fewest steps).
  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.c);
}

/** What the way back leads toward, in words: "the blaze", "another shooter", "wither_skeleton 17 blocks away". Pure. */
export function towardWords(toward: BackToward, here: Across, shooterName: string): string {
  if (toward.mob) return `${toward.mob.name} ${Math.round(Math.hypot(toward.mob.x - here.x, toward.mob.z - here.z))} blocks away`;
  return toward.shooter === 0 ? `the ${shooterName}` : "another shooter";
}

/**
 * `wall`: whether the bot's box at `position` reaches into the column of the wall's cell `wall` (a block is not set into its own
 * body: wayOut.ts placeRefusal). Pure.
 */
export function wallInBody(position: Spot, wall: Across): boolean {
  return boxColumns(position).some(([x, z]) => x === wall.x && z === wall.z);
}
