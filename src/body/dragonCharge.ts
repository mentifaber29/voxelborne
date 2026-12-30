// Round 11r (docs/phases/11r.md): the dragon's charge at the bot (phase 8), and a hole in the end stone against the
// throw of its wings; the body's own walks between the pillars and the portal timed by the dragon's landings.
//
// The death (g3few8-2, line e7ffdb6, "fell out of the world"): the last crystals broken by hand at the pillars, the
// dragon sat on the portal with the bot 39 out; its scan found no player within 20, and at its end it charged the bot as
// the portal fight walked it in under the head across the island's high west ground; two blows of its wings 27 to 29 out
// and the bot was thrown about 120 blocks north, off the island into the void.
//
// The mechanism (1.21.11; the record's section 2):
// - The sitting scan: every tick the nearest player within 20 of the dragon and 10 up or down, in sight, is looked for;
//   after 100 ticks with none, the nearest within 150 in sight (the dragon's cached sight, dragonSight.ts) is charged:
//   phase 8 (the charge at a player) at that player's feet at that tick, a fixed point. It flies there and, once within
//   10 of it, 10 ticks more; then the holding pattern (0).
// - Every tick its own hurt time is 0, each wing's box (4 by 2, 4.5 to the side, 2 up)
//   grown 4 across and 2 up and down and moved 2 down pushes every living thing in it away from the body's middle,
//   4 / d across (d its distance across from there, the push at most 12.6) and 0.2 up, and hurts it 5 (not while it
//   sits; the player's own 10 ticks after a hurt keep the next out). The head's and neck's boxes grown 1 hurt 10.
// - A player's push reaches its client only with a hurt that is not blocked, as one motion packet of the server's
//   velocity; the client moves the bot with it against the blocks: a wall in the way stops the push across.
//
// The rule (the owner's word, 2026-11-27): when the dragon charges the bot away from the portal, the bot digs itself a
// hole 2 deep in the end stone; its walls stop the push across. Ahead of a scan's end that will charge it (the dragon has
// seen the bot, the bot beyond its 20) the hole is dug before the charge: a blow came 1.2 s after the charge began in
// g3few8-2, and the hole takes longer (the record's section 3). On a tower (mc.smashCrystal's) blocks round it where a
// face allows. The walks between the pillars and the portal wait while the dragon lands or sits (walkHeld).
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { place } from "./blocks";
import { LANDING_CLEAR_SECONDS, breathClouds, inCloud, type BreathCloud } from "./breath";
import { mayStandAt } from "./climbRule";
import { sleep, throwIfAborted, waitFor, type ActionContext } from "./context";
import { handRaised } from "./creeper";
import { PERCH_Y, dragonPhase, isDragon, islandY, outOfDragonReach, perchY, perchedDragonNear } from "./dragon";
import { canDrop, dropOffTop, onPillarUp } from "./drops";
import { chooseFood, eat } from "./food";
import { carriesShield, readyShield } from "./shield";
import { isDead, recentHits } from "./threats";
import { blowsOn } from "./chaseStriker";
import { homeKnobs } from "./endExit";
import { SCAN_RANGE, dragonSight, lookReach, onTower } from "./dragonSight";
import { dragonSeen, turnsToDragon } from "./dragonSeen";
import { roundPos, stopNavigation } from "./nav";
import { PILLAR_BLOCKS, stepDownOrWhy, stepUpOrWhy } from "./pillar";
import { reactionGround } from "./reacting";
import { LANDING_OR_SITTING, SCAN_MS } from "./dragonWalks";

export const chargeKnobs = {
  /** The reflex on (the default) or off (DRAGON_CHARGE_HOLE=off: the line's behaviour, for the A/B). */
  on: (process.env.DRAGON_CHARGE_HOLE ?? "on").trim().toLowerCase() !== "off",
  /**
   * How long before a sitting scan's end the bot it will charge digs in (0: only at the charge). The scan's start is
   * noted at the reflex tick (up to 250 ms late), the hole takes about 1.5 to 2 s (the record).
   */
  leadMs: Number(process.env.DRAGON_CHARGE_LEAD_MS ?? 3000),
  /**
   * 25c (docs/phases/25c.md; DRAGON_STRUCK_BLOWS=off: the line): up high "struck by the dragon" is a blow of its own (its
   * wings, its head: the damage's cause the direct source, chaseStriker.ts blowsOn), not a hurt it is only the cause of. The
   * breath's cloud hurts as the dragon's too (indirect magic: the cloud direct, the dragon, its owner, the cause), and the
   * line took that for a strike: z25c at 502.8 min, on pillar 2's top at 100 after its crystal, a fireball's cloud over its
   * stand; out_of_breath was on its walk of 7 away across the top when the cloud's first hit (19.6 to 15.7) set off
   * leave_height, which cut it and walked the bot across the top, sneaking, to an edge past the cloud's middle: four more
   * hits in 4 s, dead with a full water bucket.
   */
  blowsOnly: (process.env.DRAGON_STRUCK_BLOWS ?? "on").trim().toLowerCase() !== "off",
  /**
   * breath1 (docs/phases/breath1.md; DRAGON_HOLE_BREATH1=off: the line): no hole whose bottom lies in the dragon's breath
   * (chargeSite). A run's bot stood at feet 59 over a fireball's cloud lying at 58, one level under it, where the cloud does
   * not reach it; the charge came, the hole two deep took it down into the cloud, and charge_hole, which out_of_breath does
   * not cut, held it there: three hurts of 4 in 3 s, 14.4 to dead.
   */
  breath: (process.env.DRAGON_HOLE_BREATH1 ?? "on").trim().toLowerCase() !== "off"
};

export const CHARGING = 8;
const SCANNING = 6;
/** The hole's depth (the owner's word): 2, deeper on high ground (holeDepth). */
export const CHARGE_HOLE_DEPTH = 2;
/**
 * The feet in the hole at this height or lower: the head (1.8 up) under the wings' box of a charging dragon, which reaches
 * 2 below it. Measured on server 3: at its nearest a charge flew at 67.2 to 70.3 (most 67.4 to 68.5); at the spot with
 * ground at 66 the hole 2 deep left the head at 65.8, in the box of a dragon at 67.6: the push up lifted the bot over the
 * walls in 3 of 4 reps and the push across then threw it 55.6 blocks once. Feet at 63 keep the head at 64.8.
 * 21g: measured on mcagent-eval's island (the dragon setting out from its perch at 68.9); on another island moved with its
 * perch (holeDepth's `perch`, dragon.ts perchY): the charge sets out from the perch and dives at the bot.
 */
export const HOLE_FEET_AT_MOST = 63;
const HOLE_MAX_DEPTH = 4;

/** The hole's depth from the standing feet's height: 2, more where the ground is at 66 or higher (the perch less 2.9), at most 4. Pure. */
export function holeDepth(feetY: number, perch: number = PERCH_Y): number {
  return Math.min(HOLE_MAX_DEPTH, Math.max(CHARGE_HOLE_DEPTH, Math.floor(feetY + 0.05) - Math.round(HOLE_FEET_AT_MOST + perch - PERCH_Y)));
}
/** What the hole is dug in: the island's end stone (the dragon does not break it; obsidian takes 9.4 s a block). */
const HOLE_BLOCKS: ReadonlySet<string> = new Set(["end_stone"]);
/** Its walls: blocks the dragon does not break (dragon.ts DRAGON_PROOF_BLOCKS and the pillars' and portal's). */
const WALL_BLOCKS: ReadonlySet<string> = new Set(["end_stone", "obsidian", "crying_obsidian", "bedrock"]);
/** The charge is at the bot when the bot is within this of where it stood as the charge began (the charge's target). */
export const TARGET_NEAR = 8;
/** Without a target noted, the dragon's course within this of the bearing to the bot (degrees). */
export const COURSE_CONE = 35;
/** The dragon has passed: no longer charging, or going away, this far from the bot across. */
export const PASSED_FAR = 14;
/** 12f: after its nearest pass across, this long with it no nearer since, the dragon has gone by as well (dragonPassed). */
export const PASS_SETTLE_MS = 3000;

/**
 * 12f: whether the dragon has passed the bot holding in its hole (or up high), so that it may come out (pure): the charge
 * over (a phase other than 8), and either beyond PASSED_FAR across going away (its course more than a right angle off the
 * bot), or PASS_SETTLE_MS since its nearest pass across with it beyond PASSED_FAR / 2; never while it heads at the bot
 * (its course within 60 degrees) from nearer than twice PASSED_FAR. 11r's rule let the bot out at half PASSED_FAR in the
 * holding pattern, or going away beyond PASSED_FAR in the charge still: in 3 of the 13 holes of its g3d runs the dragon
 * struck the bot 0.6 to 2.4 s after "out again" (twice in the holding pattern 7 to 8 across; once in the charge at 14
 * across, its closest 10.1, which missed its target and came back over the hole: a charge ends only within 10 of it).
 * Up high (`high`, leave_height's wait on a tower) the charge flies low, under the bot: there 11r's release in the charge
 * stays (having come within PASSED_FAR across, going away beyond it), so the bot does not stand on the tower while a
 * charge that missed its high target circles (g3f-fix-1: held the full 14 s at 104, the dragon charging 20 away).
 */
export function dragonPassed(p: { phase: number | null; across: number; off: number | null; sinceNearestMs: number; high?: boolean; nearestAcross?: number }): boolean {
  if (p.phase === CHARGING) return !!p.high && (p.nearestAcross ?? Infinity) < PASSED_FAR && p.off !== null && p.off > 90 && p.across > PASSED_FAR;
  if (p.off !== null && p.off < 60 && p.across < PASSED_FAR * 2) return false;
  const away = p.across > PASSED_FAR && p.off !== null && p.off > 90;
  const settled = p.sinceNearestMs >= PASS_SETTLE_MS && p.across > PASSED_FAR / 2;
  return away || settled;
}
/** The hold in the hole at most (the charge takes 2 to 5 s from its start; a scan's end ahead of it at most the lead). */
const HOLD_MAX_MS = 14000;
/**
 * Up high: the pillars' tops are 76 to 104, the island's own ground by the portal 55 to 70; up here (and within the
 * pillars' ring and a margin across) a bot is on a tower, a pillar or in one, at the height the dragon flies its passes.
 * 21g: on mcagent-eval's island (its perch at 68.9); on another moved with its perch (islandY), as the island's ground is.
 */
export const UP_HIGH_Y = 75;
const PILLARS_WITHIN = 55;
/**
 * At or below this health up high, struck by the dragon, the bot leaves (leave_height): a pass of its wings took 3.2 to
 * 4.8 through iron on easy in g3few8-3 (two blows a pass), one every 8 to 13 s while it strafed a bot it could not see.
 */
export const LOW_UP_HIGH = 12;
/** A blow of the dragon's this recent is the pass the bot leaves after. */
const STRUCK_WITHIN_MS = 3000;
/**
 * Up high the dragon flying at the bot from this near (3D) is coming at it: about a second out at its 0.8 to 1.2 a tick.
 * 40 at first: in the first box run (g3c-fix-1, the record's section 6) nine such triggers cut mc.smashCrystal's climbs,
 * each a drop off the tower or a stop on it; five came with the dragon 30 to 40 away, two with it 4.3 and 11 over the
 * feet (the trace's nearest notes), and one blow followed (18 away, the dragon 2.4 over the feet). So only from near, and
 * only at a height its boxes reach the bot from (boxesReachHeight); a blow up there that this misses is struck_high's.
 */
export const COMING_WITHIN = 25;
/**
 * The dragon's place at most this far below the bot's feet, and this far above, for its boxes to reach the body: each
 * wing's box spans from 2 below its place to 4 above (the part 2 high and 2 up, grown 2 up and down, moved 2 down),
 * the neck's and head's lie within that, and the body stands 1.8 high on the feet: they
 * meet with its place from 4 below the feet to 3.8 above. A pass lower (a charge under a tower top: 6.6 to 16 off, no
 * blow in 15 on server 3) or higher does not touch the bot.
 */
export const COMING_BELOW = 4;
export const COMING_ABOVE = 4;
/** The shield goes up facing the dragon within this (its blows come from 4 to 10 out; the shield needs 5 ticks up). */
const SHIELD_WITHIN = 30;
export const LEAVE_REACTION_MS = 20000;
/** The reaction's limit: the lead, the charge, the hold and the way out. */
export const CHARGE_REACTION_MS = 22000;
/** Inside the scan's 20 by this much (the dragon sits up to a block off the perch). */
const SCAN_MARGIN = 1.5;
/** A dig slower than this a block is no hole in time (an iron pickaxe takes 0.75 s in end stone, a stone one 1.15, the hand 15). */
const DIG_MAX_MS = 1200;

export interface ChargeBook {
  dragonId: number;
  phase: number | null;
  /** The bot's feet at the last note of a scan (6). */
  scanFeet: Vec3Like | null;
  /** The scan under way: its first note (a quarter second late at most). */
  scanSince: number | null;
  /** The charge under way: first noted when, the bot's feet at the scan's last note (its target, to a quarter second). */
  charge: { since: number; target: Vec3Like | null; nearest: number } | null;
  /** The dragon's place at the last note and the one before, for its course. */
  last: { at: number; x: number; z: number } | null;
  course: { x: number; z: number } | null;
  /** The threats met already (their keys, the last few): a sitting's scan end and its charge are met once. */
  answered: string[];
  /** The dragon flying at the bot up high (its course at it, within COMING_WITHIN, at a height its boxes reach it from): since when, while it lasts. */
  coming: { since: number } | null;
}

const books = new WeakMap<Bot, ChargeBook>();

function dragonIn(bot: Bot): Entity | null {
  if (normalizeDimension(bot.game?.dimension) !== "the_end") return null;
  return Object.values(bot.entities).find((e) => isDragon(e) && !!e.position) ?? null;
}

export function chargeBook(bot: Bot): ChargeBook | null {
  return books.get(bot) ?? null;
}

/** For the tests: forget what was noted. */
export function resetChargeBook(bot: Bot): void {
  books.delete(bot);
}

/**
 * Notes the dragon's phase, its course and the bot's place (the reflexes' tick, every quarter second, whatever runs): the
 * bot's feet through a scan, and at the first note of a charge after it, those feet as the charge's target.
 */
export function noteCharge(bot: Bot, now = Date.now()): ChargeBook | null {
  const dragon = dragonIn(bot);
  let b = books.get(bot) ?? null;
  if (!dragon || !bot.entity) return b;
  if (!b || b.dragonId !== dragon.id) {
    b = { dragonId: dragon.id, phase: null, scanFeet: null, scanSince: null, charge: null, last: null, course: null, answered: [], coming: null };
    books.set(bot, b);
  }
  const phase = dragonPhase(bot, dragon);
  const p = dragon.position;
  if (b.last && now > b.last.at) {
    const s = (now - b.last.at) / 1000;
    b.course = { x: (p.x - b.last.x) / s, z: (p.z - b.last.z) / s };
  }
  b.last = { at: now, x: p.x, z: p.z };
  const feet = bot.entity.position;
  if (phase === SCANNING) {
    if (b.phase !== SCANNING || b.scanSince === null) b.scanSince = now;
    b.scanFeet = roundPos(feet);
  } else b.scanSince = null;
  if (phase === CHARGING) {
    if (b.phase !== CHARGING || !b.charge) b.charge = { since: now, target: b.phase === SCANNING && b.scanFeet ? b.scanFeet : null, nearest: Infinity };
    // The nearest it came across in this charge: it has passed only after it came near (server test 1: it leaves the
    // perch with its landing's speed, often pointing away from the bot, 38 out).
    b.charge.nearest = Math.min(b.charge.nearest, Math.hypot(feet.x - p.x, feet.z - p.z));
  } else b.charge = null;
  if (phase !== SCANNING && phase !== CHARGING) b.scanFeet = null;
  // 11r, the owner's word: up high the dragon flying at the bot (any flight but its landing and sitting), course at it;
  // from near and at a height its boxes reach the bot from: a pass far off, above or below cuts no climb.
  const off = courseOff(b.course, p, feet);
  const at = phase !== null && !LANDING_OR_SITTING.has(phase) && off !== null && off <= COURSE_CONE && feet.distanceTo(p) <= COMING_WITHIN && boxesReachHeight(p.y, feet.y);
  b.coming = at && (upHigh(bot) || onTower(bot)) ? (b.coming ?? { since: now }) : null;
  b.phase = phase;
  return b;
}

/**
 * 25c (chargeKnobs.blowsOnly): the dragon's own blows on the bot within STRUCK_WITHIN_MS (its wings' and head's: the damage's
 * cause the direct source), oldest first; its breath's hurts (the cloud direct) are none of them.
 */
export function dragonBlows(bot: Bot, dragonId: number, now = Date.now()): Array<{ t: number }> {
  return blowsOn(bot).filter((b) => b.id === dragonId && now - b.t <= STRUCK_WITHIN_MS);
}

/** Marks a threat met (meetCharge), so that the same scan's end or charge does not start the reaction again. */
export function markAnswered(bot: Bot, key: string): void {
  const b = books.get(bot);
  if (!b || b.answered.includes(key)) return;
  b.answered.push(key);
  if (b.answered.length > 8) b.answered.shift();
}

export interface ChargeThreat {
  /**
   * "charge": the dragon charging at the bot now; "scan_end": its scan's end, which will charge the bot, is near;
   * "struck_high": its blow on the bot up high (a tower, a pillar: g3few8-3); "coming_high": the dragon flying at the bot
   * up high from near, at its height (the owner's word, 2026-11-27: not to stand on the tower then).
   */
  kind: "charge" | "scan_end" | "struck_high" | "coming_high";
  /** Up high (a tower, a pillar or in one): met by leave_height (the drop, else the shield and the cover), not a hole. */
  high: boolean;
  why: string;
  dragonId: number;
  /** The sitting or charge it is about (a scan's start or a charge's first note), so that one is met once. */
  key: string;
  /** For scan_end: when the scan ends (its start noted plus SCAN_MS). */
  endsAt?: number;
}

/** Up high in the End (UP_HIGH_Y, within the pillars' ring and a margin): on a tower, a pillar or in one. */
export function upHigh(bot: Bot): boolean {
  if (normalizeDimension(bot.game?.dimension) !== "the_end" || !bot.entity) return false;
  const p = bot.entity.position;
  return p.y >= islandY(bot, UP_HIGH_Y) && Math.hypot(p.x, p.z) <= PILLARS_WITHIN;
}

/** The dragon's height within its boxes' reach of the bot's body (COMING_BELOW under the feet to COMING_ABOVE over them). Pure. */
export function boxesReachHeight(dragonY: number, feetY: number): boolean {
  const over = dragonY - feetY;
  return over >= -COMING_BELOW && over <= COMING_ABOVE;
}

/** In a hole: blocks on all four sides at the feet's level and the one above (the body's box held across). Pure. */
export function inHole(lookup: (x: number, y: number, z: number) => Block | null, feet: Vec3Like): boolean {
  const x = Math.floor(feet.x);
  const y = Math.floor(feet.y + 0.05);
  const z = Math.floor(feet.z);
  return [0, 1].every((dy) =>
    [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ].every(([dx, dz]) => lookup(x + dx, y + dy, z + dz)?.boundingBox === "block")
  );
}

const SIDES: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
];

/**
 * Where the hole goes (pure): the column the bot stands in, else one of the eight round it (the nearest to the body's
 * middle first), whose two blocks under the feet are end stone, with a solid floor under them and dragon-proof walls on
 * all four sides of both (never the portal's bedrock, the pillars' obsidian, a block of the bot's own or a thin rim over
 * the void). `cell` is the standing cell (the feet's), null with why not. breath1: `clear`, one more thing asked of a column
 * (chargeSite's second look); without it every column is.
 */
export function holeSite(
  lookup: (x: number, y: number, z: number) => Block | null,
  feet: Vec3Like,
  perch: number = PERCH_Y,
  clear: (cell: Vec3Like, depth: number) => boolean = () => true
): { cell: Vec3Like; own: boolean; depth: number } | { why: string } {
  const fx = Math.floor(feet.x);
  const fy = Math.floor(feet.y + 0.05);
  const fz = Math.floor(feet.z);
  const name = (x: number, y: number, z: number): string | null => lookup(x, y, z)?.name ?? null;
  const solidAt = (x: number, y: number, z: number): boolean => lookup(x, y, z)?.boundingBox === "block";
  const depth = holeDepth(fy, perch);
  const why = (x: number, z: number, own: boolean): string | null => {
    if (!own && (solidAt(x, fy, z) || solidAt(x, fy + 1, z) || !solidAt(x, fy - 1, z))) return "no stand there";
    for (let k = 1; k <= depth; k++) {
      const n = name(x, fy - k, z);
      if (!n || !HOLE_BLOCKS.has(n)) return `${n ?? "nothing"} ${k} under the feet, not end stone`;
      for (const [dx, dz] of SIDES) {
        const w = name(x + dx, fy - k, z + dz);
        if (!w || !WALL_BLOCKS.has(w)) return `${w ?? "air"} for a wall ${k} down`;
      }
    }
    if (!solidAt(x, fy - depth - 1, z)) return "no floor under the hole";
    if (!clear({ x, y: fy, z }, depth)) return "not clear";
    return null;
  };
  const own = why(fx, fz, true);
  if (own === null) return { cell: { x: fx, y: fy, z: fz }, own: true, depth };
  const round: Array<{ x: number; z: number; d: number }> = [];
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      if (dx === 0 && dz === 0) continue;
      round.push({ x: fx + dx, z: fz + dz, d: Math.hypot(fx + dx + 0.5 - feet.x, fz + dz + 0.5 - feet.z) });
    }
  }
  round.sort((a, b) => a.d - b.d);
  for (const c of round) if (why(c.x, c.z, false) === null) return { cell: { x: c.x, y: fy, z: c.z }, own: false, depth };
  return { why: `the ground under the feet: ${own}` };
}

/**
 * breath1: where the hole goes with the dragon's breath about (pure): the line's place (holeSite) unless its bottom, where
 * the bot is held for up to HOLD_MAX_MS, lies in a cloud by the radius the cloud has by then. That is a cloud one or two
 * levels under the feet: the bot stands over it unhurt and would dig itself into it. Then the nearest of the columns round
 * it that is clear of every cloud from the stand to the bottom; with none, no hole (meetCharge: blocks round the bot where
 * it stands). A cloud on the feet's own level stays the line's: two deep the head is under it, and the hole is the way out
 * of it. So is a stand that a cloud reaches as well: no better place there. With no cloud about: the line's, always.
 */
export function chargeSite(lookup: (x: number, y: number, z: number) => Block | null, feet: Vec3Like, clouds: readonly BreathCloud[], perch: number = PERCH_Y): ReturnType<typeof holeSite> {
  const site = holeSite(lookup, feet, perch);
  if (!chargeKnobs.breath || clouds.length === 0 || "why" in site) return site;
  const breathed = (p: Vec3Like): boolean => clouds.some((c) => inCloud(c, p, HOLD_MAX_MS / 1000));
  const down = (cell: Vec3Like, k: number): Vec3Like => ({ x: cell.x + 0.5, y: cell.y - k, z: cell.z + 0.5 });
  if (!breathed(down(site.cell, site.depth))) return site;
  const beside = holeSite(lookup, feet, perch, (cell, depth) => {
    for (let k = 0; k <= depth; k++) if (breathed(down(cell, k))) return false;
    return true;
  });
  if (!("why" in beside)) return beside;
  if (breathed(feet)) return site;
  return { why: `the dragon's breath lies where its bottom would be, at y ${site.cell.y - site.depth}, and round it: over it here the bot is out of its reach` };
}

/** Degrees between the dragon's course across and the bearing from it to the bot (null when it moves under 2 a second across). */
export function courseOff(course: { x: number; z: number } | null, dragon: Vec3Like, bot: Vec3Like): number | null {
  if (!course || Math.hypot(course.x, course.z) < 2) return null;
  const to = { x: bot.x - dragon.x, z: bot.z - dragon.z };
  const n = Math.hypot(to.x, to.z) || 1;
  const cos = (course.x * to.x + course.z * to.z) / (Math.hypot(course.x, course.z) * n);
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

/**
 * The charge at the bot (phase 8) or a scan's end that will charge it, if either is near: the reflex's trigger.
 * - charge: phase 8, the bot within TARGET_NEAR of its target (its feet at the scan's last note), or, with none noted, the
 *   dragon's course within COURSE_CONE of it; and it has not passed (its course towards the bot, or still within the
 *   target's reach).
 * - scan_end: phase 6 with its look at the bot "seen" (its cache charges it at the end; a look still to come is
 *   dragonSight.ts's: a bot in a hole then is hidden from it for good), the bot beyond the scan's 20 (or 10 up or down)
 *   and within 150, not walking into the 20 before the end, the end within the lead.
 * Not for a bot in a hole already, nor with the knob off. Every charge at the bot qualifies: the bot is beyond the
 * scan's 20 then, and the push outward from the dragon coming from the portal throws 40 to 120 blocks (g3few8-2), past
 * the island's rim (80 and more out) from 20 out.
 */
export function chargeThreat(bot: Bot, now = Date.now()): ChargeThreat | null {
  if (!chargeKnobs.on || !bot.entity) return null;
  const dragon = dragonIn(bot);
  const b = books.get(bot);
  if (!dragon || !b || b.dragonId !== dragon.id) return null;
  // 21f (endExit.ts homeKnobs.inPortal): a dead dragon charges no one. Killed in its scan (phase 6) it keeps that phase
  // through its 10 s death and runs none of it; the hole held the bot out of the exit portal's basin for all of it (21f's drill).
  if (homeKnobs.inPortal && isDead(bot, dragon)) return null;
  const phase = dragonPhase(bot, dragon);
  const feet = bot.entity.position;
  const high = upHigh(bot) || onTower(bot);
  const across = Math.hypot(feet.x - dragon.position.x, feet.z - dragon.position.z);
  // Up high something to do (leave_height): a drop (a full water bucket), the shield, or a meal at low health.
  const canAct = high && (bot.health <= LOW_UP_HIGH || canDrop(bot) || carriesShield(bot));
  // g3few8-3: up high, struck: off it between its passes (whatever its phase: a strafe at a bot it cannot see never ends),
  // at once with the bucket full (the owner's word), at low health a meal at least.
  // 25c (chargeKnobs.blowsOnly): its own blow, not its breath's hurt.
  const struck = high && canAct ? (chargeKnobs.blowsOnly ? dragonBlows(bot, dragon.id, now) : recentHits(bot, STRUCK_WITHIN_MS, now).filter((h) => h.name === "ender_dragon")).pop() : undefined;
  if (struck && !b.answered.includes(`struck:${struck.t}`)) {
    return {
      kind: "struck_high",
      high: true,
      dragonId: dragon.id,
      key: `struck:${struck.t}`,
      why: `struck by the dragon up here at health ${Math.round(bot.health)}/20 (feet at ${Math.floor(feet.y)}): its wings and head hurt through blocks, and a dragon that cannot see the bot up here flies through it again and again (g3few8-3: inside a pillar, 15 to 0 in four passes), so down off it between its passes`
    };
  }
  // The owner's word (2026-11-27): up high, the dragon flying at the bot: down at once with the bucket full, else the shield up.
  if (high && canAct && b.coming && phase !== CHARGING && !b.answered.includes(`coming:${b.coming.since}`)) {
    const over = dragon.position.y - feet.y;
    return {
      kind: "coming_high",
      high: true,
      dragonId: dragon.id,
      key: `coming:${b.coming.since}`,
      why: `the dragon is flying at the bot up here (phase ${phase}, ${Math.round(feet.distanceTo(dragon.position))} away, ${Math.abs(over).toFixed(1)} ${over >= 0 ? "above" : "below"} the feet at ${Math.floor(feet.y)}): a bot standing on a tower in its way is struck or thrown, so down with the water bucket at once, else the shield up toward it`
    };
  }
  // A hole: only on the ground, and not for a bot in one already.
  if (!high && inHole((x, y, z) => bot.blockAt(new Vec3(x, y, z)), feet)) return null;
  if (phase === CHARGING && b.charge) {
    const target = b.charge.target;
    const off = courseOff(b.course, dragon.position, feet);
    const atBot = target ? Math.hypot(feet.x - target.x, feet.z - target.z) <= TARGET_NEAR : off !== null && off <= COURSE_CONE;
    // Passed: it came within the push's reach across, and now goes away (more than a right angle off) beyond it.
    const passed = b.charge.nearest < PASSED_FAR && off !== null && off > 90 && across > PASSED_FAR;
    const key = `charge:${b.charge.since}`;
    if (!atBot || passed || b.answered.includes(key)) return null;
    return {
      kind: "charge",
      high,
      dragonId: dragon.id,
      key,
      why: `the dragon is charging the bot (phase 8, ${Math.round(across)} away across${target ? `, at where the bot stood as its scan ended` : `, its course ${Math.round(off ?? 0)} degrees off the bot`}): its wings throw what they touch far (g3few8-2: 120 blocks, off the island), and a hole 2 deep stops that`
    };
  }
  if (phase === SCANNING && chargeKnobs.leadMs > 0) {
    // MINECRAFT 1.21.11 (dragonSight.ts): the look cached "seen" is what makes the charge at the scan's end certain (and a
    // bot hidden in a hole at a first look is never seen again). Without the bug the look is fresh at each scan's end: the
    // bot in the hole is not seen and not charged, and this reads whether it is in sight now instead.
    const sight = dragonSight(bot);
    if (!sight || sight.dragonId !== dragon.id || sight.look !== "seen" || b.scanSince === null) return null;
    const key = `scan:${b.scanSince}`;
    if (b.answered.includes(key)) return null;
    const endsAt = b.scanSince + SCAN_MS;
    const left = endsAt - now;
    if (left > chargeKnobs.leadMs || left < -1000) return null;
    const reach = lookReach(feet, dragon.position, !!bot.getControlState?.("sneak"));
    if (reach.scan || !reach.charge) return null;
    // Walking into its 20 in time (the portal fight's walk in, which goes only so): left to it.
    const v = bot.entity.velocity;
    const closing = v ? (-(v.x * (feet.x - dragon.position.x) + v.z * (feet.z - dragon.position.z)) / (across || 1)) * 20 : 0;
    if (closing > 1 && reach.distance - closing * Math.max(0, left / 1000) <= SCAN_RANGE - SCAN_MARGIN) return null;
    return {
      kind: "scan_end",
      high,
      dragonId: dragon.id,
      key,
      endsAt,
      why: `the dragon sitting on the portal scans for a player within ${SCAN_RANGE} and finds none; at its scan's end in ${(Math.max(0, left) / 1000).toFixed(1)} s it charges the bot (${Math.round(reach.distance)} away, seen by it): its wings throw what they touch far (g3few8-2: 120 blocks, off the island), so a hole 2 deep first`
    };
  }
  return null;
}

/** The blocks the bot builds with on a tower, end stone first (pillar.ts). */
function buildBlock(bot: Bot): string | null {
  const items = bot.inventory.items();
  return PILLAR_BLOCKS.find((n) => items.some((i) => i.name === n)) ?? null;
}

/** The cells round the feet and head on a tower, the side away from the dragon first (its push is away from it). Pure. */
export function towerCells(feet: Vec3Like, dragon: Vec3Like): Vec3Like[] {
  const x = Math.floor(feet.x);
  const y = Math.floor(feet.y + 0.05);
  const z = Math.floor(feet.z);
  const away = { x: feet.x - dragon.x, z: feet.z - dragon.z };
  const sides = [...SIDES].sort((a, b) => b[0] * away.x + b[1] * away.z - (a[0] * away.x + a[1] * away.z));
  const cells: Vec3Like[] = [];
  for (const [dx, dz] of sides) for (const dy of [0, 1]) cells.push({ x: x + dx, y: y + dy, z: z + dz });
  return cells;
}

/**
 * Onto the middle of a cell (its own or one beside), forward without the pathfinder: within 0.1 of the middle, the drift
 * settled, the box (0.3 each way) is inside the cell, so the dig under it drops the bot. Measured (the death replay and
 * the stands, server 3): a bot that had walked stood across two cells and the dig under its middle left it on the next
 * one's edge ("did not drop"); a step aside at a walk drifted 0.25 past the middle after the keys were let go, and once
 * passed beside the middle and walked on 4 blocks. So aimed again every tick, sneaking for the last half block (no drift
 * to speak of), at most 1.8 s. True when there.
 */
async function stepOnto(ctx: ActionContext, cell: Vec3Like): Promise<boolean> {
  const { bot } = ctx;
  const target = { x: cell.x + 0.5, z: cell.z + 0.5 };
  const off = (): number => Math.hypot(bot.entity.position.x - target.x, bot.entity.position.z - target.z);
  stopNavigation(bot);
  const t0 = Date.now();
  try {
    while (off() >= 0.1 && Date.now() - t0 < 1800) {
      throwIfAborted(ctx);
      const p = bot.entity.position;
      await bot.look(Math.atan2(-(target.x - p.x), -(target.z - p.z)), 0, true);
      bot.setControlState("sneak", off() < 0.5);
      bot.setControlState("forward", true);
      await sleep(ctx, 50);
    }
  } finally {
    bot.setControlState("forward", false);
    bot.setControlState("sneak", false);
  }
  await waitFor(ctx, () => bot.entity.onGround && Math.hypot(bot.entity.velocity?.x ?? 0, bot.entity.velocity?.z ?? 0) < 0.01, 500, 25);
  return off() < 0.18 && Math.floor(bot.entity.position.x) === cell.x && Math.floor(bot.entity.position.z) === cell.z;
}

/** The dragon of this charge, if the client still has it. */
function dragonOf(bot: Bot, id: number): Entity | null {
  const d = bot.entities[id];
  return d && isDragon(d) && d.position ? d : null;
}

/** The cell a place is in (its block coordinates). */
function cellOf(p: Vec3Like): Vec3Like {
  return { x: Math.floor(p.x), y: Math.floor(p.y + 0.05), z: Math.floor(p.z) };
}

/**
 * The shield against the dragon's wings and head (the tower case's decision, 11r): raised in the off hand, facing the
 * dragon's place (its blows' source), while it is within SHIELD_WITHIN. A blow blocked hurts nothing and marks no hurt,
 * so the server sends the bot none of the push.
 * The shield blocks a source in front only, and only 5 ticks after it went up (1.21.5's blocks_attacks): faced every
 * tick, raised early. `tick` each 50 ms; `down` at the end. Null when no shield is carried.
 * dive1 (docs/phases/dive1.md, dragonSeen.ts diveKnobs.seenOnly; the owner's word, 2026-12-14): the look is turned to
 * the dragon only while the eyes see it (an open line to one of its boxes). Not seen (in the hole, inside the blocks
 * round a stand), the look stays where it is, and the shield goes up all the same. Off: the line, which faced the
 * dragon's place through the end stone every tick.
 */
export function shieldGuard(bot: Bot): { tick: (dragon: Entity | null) => Promise<void>; down: () => void; used: () => boolean } | null {
  if (!carriesShield(bot)) return null;
  let ready: Promise<boolean> | null = null;
  let raised = false;
  let used = false;
  return {
    tick: async (dragon) => {
      if (!dragon || bot.entity.position.distanceTo(dragon.position) > SHIELD_WITHIN) {
        if (raised) bot.deactivateItem();
        raised = false;
        return;
      }
      ready ??= readyShield(bot).catch(() => false);
      if (!(await ready)) return;
      if (turnsToDragon(() => dragonSeen(bot, dragon))) {
        const eyes = bot.entity.position.offset(0, 1.62, 0);
        const d = dragon.position.offset(0, 1.5, 0).minus(eyes);
        await bot.look(Math.atan2(-d.x, -d.z), Math.atan2(d.y, Math.hypot(d.x, d.z)), true).catch(() => undefined);
      }
      if (!raised || !handRaised(bot)) {
        bot.activateItem(true);
        raised = true;
        used = true;
      }
    },
    down: () => {
      if (raised) bot.deactivateItem();
      raised = false;
    },
    used: () => used
  };
}

/**
 * The hold: until the dragon has passed (charging no more, or going away out of the push's reach across), or, dug ahead
 * of a scan's end, until it is clear no charge came (another phase than 6 and 8: its scan runs on while the server is
 * slow, 100 of its ticks), at most HOLD_MAX_MS; the shield up facing it when one is carried (shieldGuard). The charge
 * it sees is marked met (markAnswered). Says what it saw: the charge, the dragon's closest, the hurt, whether the bot
 * left `cell` (thrown: more than 1.2 from its middle across, or 1.5 up).
 */
async function holdForPass(ctx: ActionContext, threat: ChargeThreat, cell: Vec3Like): Promise<{ text: string; charged: boolean; thrown: boolean }> {
  const { bot } = ctx;
  const t0 = Date.now();
  let charged = threat.kind !== "scan_end";
  let closest = Infinity;
  let thrown = false;
  let health = bot.health;
  let hurt = 0;
  let nearestAcross = Infinity;
  let nearestAt = t0;
  const guard = shieldGuard(bot);
  const done = (text: string): { text: string; charged: boolean; thrown: boolean } => {
    guard?.down();
    return { text: `${text}${guard?.used() ? ", the shield up facing it" : ""}`, charged, thrown };
  };
  try {
    for (;;) {
      throwIfAborted(ctx);
      const now = Date.now();
      const dragon = dragonOf(bot, threat.dragonId);
      if (!dragon) return done(`the dragon gone from sight after ${((now - t0) / 1000).toFixed(1)} s`);
      const p = bot.entity.position;
      if (Math.hypot(p.x - (cell.x + 0.5), p.z - (cell.z + 0.5)) > 1.2 || p.y > cell.y + 1.5) thrown = true;
      if (bot.health < health) hurt += health - bot.health;
      health = bot.health;
      const phase = dragonPhase(bot, dragon);
      const across = Math.hypot(p.x - dragon.position.x, p.z - dragon.position.z);
      closest = Math.min(closest, Math.hypot(p.x - dragon.position.x, p.y - dragon.position.y, p.z - dragon.position.z));
      const close = Number.isFinite(closest) ? `, its closest ${closest.toFixed(1)}` : "";
      const hurtWords = hurt > 0 ? `, ${hurt.toFixed(1)} hurt` : "";
      const b = books.get(bot);
      if (phase === CHARGING) {
        charged = true;
        if (b?.charge) markAnswered(bot, `charge:${b.charge.since}`);
      }
      const off = courseOff(b?.course ?? null, dragon.position, p);
      // Passed (12f, dragonPassed): the charge over, and beyond the push's reach across going away, or a while after its
      // nearest pass; not coming back at the bot. Not by its course alone at the charge's start (server test 1: it left the
      // perch pointing away, 38 out, and the bot climbed out at once and was thrown when it came).
      if (across < nearestAcross) {
        nearestAcross = across;
        nearestAt = now;
      }
      const passed = dragonPassed({ phase, across, off, sinceNearestMs: now - nearestAt, high: threat.high, nearestAcross });
      if (charged && passed) return done(`the dragon ${threat.kind === "struck_high" ? "went by" : "charged and passed"} (phase ${phase} now, ${Math.round(across)} away${close}${hurtWords})`);
      if (!charged && phase !== SCANNING && phase !== CHARGING) return done(`no charge came: the dragon went on to phase ${phase}${close}`);
      if (now - t0 > HOLD_MAX_MS) return done(`held ${HOLD_MAX_MS / 1000} s, the dragon in phase ${phase} ${Math.round(across)} away${close}${hurtWords}`);
      await guard?.tick(dragon);
      await sleep(ctx, 50);
    }
  } finally {
    guard?.down();
  }
}

/**
 * No hole (on a tower, on obsidian, a block of the bot's own, a thin rim): blocks round the feet and the head where a face
 * allows, the side away from the dragon first, while the charging dragon is farther than its push's reach; then held there
 * (the cover kept, the shield up when carried) until it has passed. From a tower's top only a face beside the pillar or a
 * block of the bot's own is there to place against. Cover stops the throw across, not the blows: the dragon's boxes reach
 * through blocks (g3few8-3).
 */
async function coverHere(ctx: ActionContext, threat: ChargeThreat, where: string): Promise<string> {
  const { bot } = ctx;
  const dragon = dragonOf(bot, threat.dragonId);
  const cell = cellOf(bot.entity.position);
  let placed = 0;
  let tried = 0;
  if (dragon) {
    for (const c of towerCells(bot.entity.position, dragon.position)) {
      throwIfAborted(ctx);
      const d = dragonOf(bot, threat.dragonId);
      if (d && dragonPhase(bot, d) === CHARGING && Math.hypot(d.position.x - bot.entity.position.x, d.position.z - bot.entity.position.z) < 10) break;
      if (bot.blockAt(new Vec3(c.x, c.y, c.z))?.boundingBox === "block") continue;
      const block = buildBlock(bot);
      if (!block) break;
      tried++;
      try {
        // place takes the hand itself (blocks.ts).
        await place(ctx, block, c, { stayPut: true });
        placed++;
      } catch (error) {
        if (ctx.signal.aborted) throw error;
      }
    }
  }
  const hold = await holdForPass(ctx, threat, cell);
  return `${where} at (${cell.x}, ${cell.y}, ${cell.z}): ${placed} of ${tried} blocks round it placed, the rest with no face to place against; held there: ${hold.text}${hold.thrown ? "; THROWN" : ""}. The program was cut for it: go on`;
}

/** A drop off here the water clutch catches, out of the clouds and a sitting dragon's reach (crystalHand.ts comeDown's). */
async function dropOff(ctx: ActionContext): Promise<{ taken: string | null; why: string }> {
  const { bot } = ctx;
  if (!canDrop(bot)) return { taken: null, why: "no full water bucket" };
  const clouds = breathClouds(bot);
  const sitting = perchedDragonNear(bot);
  // 12f: off the bot's own cell, else across the top to its nearest edge (dropOffTop; the owner's word: the drop, however
  // high). Not the dig out of a pillar: that is the program's (mc.goTo), longer than this reaction.
  const account = await dropOffTop(ctx, (d) => clouds.every((c) => !inCloud(c, d.prediction.feet, LANDING_CLEAR_SECONDS)) && (!sitting || outOfDragonReach(sitting, d.prediction.feet)), { digOut: false });
  if (!account || account.startsWith("no edge of the top")) return { taken: null, why: account ?? "no full water bucket" };
  return { taken: account, why: "" };
}

/**
 * The tower case (leave_height): up high (a tower, a pillar or in one) with the dragon coming at the bot, charging it, or
 * just after its blow. The owner's word (2026-11-27): not to stand there then; down at once with the water bucket, else at
 * least the shield toward it. A pass under way (the dragon within PASSED_FAR across) is waited out first with the shield
 * up (a drop through its wings is a throw in the air), and so is a charge (it flies below a bot up there; a drop then lands
 * in its way); then a drop off the edge the water clutch catches (crystalHand.ts
 * comeDown's); with none (no full bucket, no open edge: inside a pillar), a meal at low health (the saturation heals some
 * 8 before the next pass), then blocks round it where a face allows and the shield up through its pass (coverHere). The
 * cover stops the throw across, not the blows: the dragon's boxes reach through blocks, and a strafe at a bot it cannot
 * see never ends (g3few8-3).
 */
export async function leaveHeight(ctx: ActionContext, threat: ChargeThreat): Promise<string> {
  const { bot } = ctx;
  markAnswered(bot, threat.key);
  const from = cellOf(bot.entity.position);
  const health0 = bot.health;
  let waited = "";
  const dragon = dragonOf(bot, threat.dragonId);
  if (threat.kind === "charge" || threat.kind === "scan_end") {
    // A charge flies at the bot's feet but barely climbs (fly speed 3 clamps only the slope; measured, a charge at a bot on
    // a tower top at 89, 30 to 40 out, passed 6.6 to 16 off at 73 to 82, no blow in 15), and a drop at its start lands the
    // bot in its way at the tower's foot (measured: 3 of 5 then struck and thrown 15 to 42). So up there it is waited out
    // (the shield up), and the drop comes after it.
    waited = `the charge waited out up here (it flies low): ${(await holdForPass(ctx, threat, from)).text}; `;
  } else if (dragon && Math.hypot(dragon.position.x - bot.entity.position.x, dragon.position.z - bot.entity.position.z) < PASSED_FAR) {
    waited = `the pass under way waited out: ${(await holdForPass(ctx, { ...threat, kind: "struck_high" }, from)).text}; `;
  }
  await waitFor(ctx, () => bot.entity.onGround, 1000, 25);
  const { taken: dropped, why: noDrop } = await dropOff(ctx);
  // 12f: with the water bucket the way down off a pillar is the drop off its edge (from inside one, out sideways to it first:
  // the program's mc.goTo, mc.pillar(-n) and mc.digDown do both); digging down stays the way without water.
  const advice = `a dragon that cannot see the bot up here flies through it again and again (its strafe fires only at a bot in sight, then flies off): come out where it sees you, or down to the island${onPillarUp(bot) ? "; with the water bucket the way down off a pillar is the drop off its edge (mc.goTo, mc.pillar(-n) and mc.digDown take it first), not a dig down through it: obsidian takes 9.4 s a block, and the blows reach through it" : ""}`;
  if (dropped) return `${waited}down from (${from.x}, ${from.y}, ${from.z}) at health ${Math.round(health0)}: ${dropped}. The program was cut for it: go on (mc.smashCrystal climbs again, the bucket filled at the water left first)`;
  let meal = `no drop the water clutch catches from here (${noDrop})`;
  if (bot.health <= LOW_UP_HIGH && bot.food < 20 && chooseFood(bot)) {
    try {
      // eat takes the hand itself (food.ts).
      const r = await eat(ctx);
      meal += `; ate ${r.ate} (the bar ${r.food}/20: its saturation heals between the passes)`;
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      meal += `; the meal failed (${error instanceof Error ? error.message : String(error)})`;
    }
  }
  const covered = threat.kind === "struck_high" ? null : await coverHere(ctx, threat, "up high");
  return `${waited}up high at (${from.x}, ${from.y}, ${from.z}), health ${Math.round(health0)} to ${Math.round(bot.health)}: ${meal}${covered ? `; ${covered}` : ". The program was cut for it"}: ${advice}; mc.goTo a spot on the island (off a pillar it drops off the top's edge with the water bucket, from inside one after digging out sideways to its edge), or out of the pillar into the open first`;
}

/**
 * The reaction (charge_hole): a hole 2 deep under the feet (or a step aside) in the end stone with the best pickaxe, the
 * bot in it until the dragon has passed (the shield up when carried), then out again by a block under the feet each jump
 * (the end stone it dug). Up high (a tower, a pillar or in one): leaveHeight; with no hole to be had (obsidian, a block of
 * its own, no pickaxe that digs end stone in DIG_MAX_MS): coverHere. Says what it did, for the model, who goes on.
 */
export async function meetCharge(ctx: ActionContext, threat: ChargeThreat): Promise<string> {
  const { bot } = ctx;
  const t0 = Date.now();
  markAnswered(bot, threat.key);
  if (threat.high) return leaveHeight(ctx, threat);
  await waitFor(ctx, () => bot.entity.onGround, 600, 25);
  if (onTower(bot)) return coverHere(ctx, threat, "on a tower");
  const site = chargeSite((x, y, z) => bot.blockAt(new Vec3(x, y, z)), bot.entity.position, breathClouds(bot), perchY(bot));
  if ("why" in site) return coverHere(ctx, threat, `no hole to dig (${site.why})`);
  const was = bot.entity.position.clone();
  if (!(await stepOnto(ctx, site.cell))) return coverHere(ctx, threat, `the step onto the hole's column at (${site.cell.x}, ${site.cell.y}, ${site.cell.z}) did not take`);
  const centred = bot.entity.position.clone();
  let dug = 0;
  let stop = "";
  const cell = { ...site.cell };
  for (let k = 0; k < site.depth; k++) {
    const why = await ctx.hand.run(() => stepDownOrWhy(ctx, DIG_MAX_MS));
    if (why) {
      // What held the bot up (the death replay's "did not drop"): where it was, and the blocks under and round its feet.
      const q = bot.entity.position;
      const f = (v: Vec3Like): string => `(${v.x.toFixed(2)}, ${v.y.toFixed(2)}, ${v.z.toFixed(2)})`;
      const under = (dx: number, dz: number): string => bot.blockAt(new Vec3(cell.x + dx, cell.y - 1 - dug, cell.z + dz))?.name ?? "?";
      stop = `; the dig stopped after ${dug}: ${why} [from ${f(was)}, centred ${f(centred)}, now ${f(q)} ${bot.entity.onGround ? "on ground" : "in the air"}, under ${under(0, 0)}, beside ${under(1, 0)}/${under(-1, 0)}/${under(0, 1)}/${under(0, -1)}, moving ${bot.pathfinder?.isMoving?.() ? "yes" : "no"}]`;
      break;
    }
    dug++;
  }
  const dugMs = Date.now() - t0;
  if (dug === 0) return coverHere(ctx, threat, `no hole dug (${stop.replace(/^; /, "")})`);
  const hold = await holdForPass(ctx, threat, { x: cell.x, y: cell.y - dug, z: cell.z });
  // Out: back up the hole by a block under the feet each jump (the end stone it dug; pillar.ts), to the ground it began on
  // (the climb rule, 5l: never more than three above that).
  let up = 0;
  let upWhy = "";
  if (!hold.thrown) {
    for (let k = 0; k < dug; k++) {
      const next = Math.floor(bot.entity.position.y + 0.2) + 1;
      const why = mayStandAt(reactionGround(bot), next) ? await ctx.hand.run(() => stepUpOrWhy(ctx)) : "three above the ground it began on";
      if (why) {
        upWhy = `; out of it stopped after ${up}: ${why} (mc.goTo digs its way out)`;
        break;
      }
      up++;
    }
  }
  const where = `at (${cell.x}, ${cell.y}, ${cell.z})${site.own ? "" : " a step aside"}`;
  const after = hold.thrown ? "THROWN out of the hole" : up === dug ? "out again" : `${up} of ${dug} back up`;
  return `dug ${dug} down ${where} in ${(dugMs / 1000).toFixed(1)} s${stop}; ${hold.text}; ${after}${upWhy}. The program was cut for it: go on`;
}
