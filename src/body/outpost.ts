// Round 7q, the death of z1t-s2 (2026-11-22, 54.1 min, "shot by Pillager", the line de4fbd6). A pillager outpost at
// about (16627, 10048): the bot met its pillagers at 25 to 27 min (two, a minute apart), went below, came up again at
// 46.4 by mc.gatherFood's climb into the same place, and gatherFood's legs and hunts (chickens 28 off inside it) and
// the model's own goTo took it back there again and again: pillagers 149619 to 150904 (ten in all, new ones coming
// all the time) shot it 8 times at 47, 13 at 50, 7 at 51; by night zombies and skeletons came too, and the flights
// (20 to 35 blocks) ended inside the same crowd. The model's notes knew "pillager outpost"; the body knew nothing.
//
// In vanilla an outpost spawns pillagers inside its bounding box day and night (block light 8 or less: the sky's
// light is no bar), whatever is killed: a player keeps clear of it. So the body notes every pillager it sees (its
// first sighting, near where it spawned) and the outpost's own blocks (a target: a carved pumpkin on a hay bale), and
// an area where pillagers are met over and over (two or more, first seen MEETINGS_APART_MS or more apart; or
// MANY_AT_ONCE at once; or the blocks seen) is an outpost zone: OUTPOST_RADIUS (48) round the middle of what was
// seen, more when they were seen further out (to OUTPOST_RADIUS_MAX). Then:
//  - the model is told once in plain words (a "outpost" event);
//  - mc.goTo into it is refused with the reason (api.ts), unless the model says it means to go there ({outpost: true});
//  - the body's paths cost more inside it while the bot is outside (the pathfinder's step rule): round it, not through;
//  - gatherFood's legs keep out of it, and its prey (and the chicken watcher's chickens) inside it are not hunted;
//  - the flights pick their refuges outside it (reflexes.ts).
// A zone reaches BELOW blocks under its floor: mining under an outpost is no walk into it.
//
// Round 17a, the death of z17b-s2 (2026-12-02, 8.2 min, "shot by Pillager", the line f6d87da5; docs/phases/17a.md): gatherFood's
// legs went west past an outpost (its tower at x 64-79, z 14113-14128, the structure's box x 48-95, z 14097-14144). Its zone
// formed only at -50.8 s, from two pillagers first seen 30 s apart; its middle (99, 14134), where they were seen (they come out
// after the bot), 27 off the tower toward the bot, which stood 36 inside it then. Its targets were in sight from 57 to 75 off
// (the run's way, read on the death world's copy), never within SIGNS_WITHIN; the tower's banners from 45 to 100. The owner's
// word ("outposts are no-go zones: why did it walk in? It should go round; if not, the radius must grow a little"): the
// outpost's blocks noted from SIGNS_FAR in sight, the tower's banners among them; a zone with its blocks seen centred on
// them; the radius 64 (the spawn box's 34 and a pillager's follow range of 32); mc.collect takes nothing inside a zone the bot
// is outside of (the run's collect went back to the trees at its edge). Each behind outpostKnobs.
//
// Round 17a2 (docs/phases/17a2.md), the owner's answer to 17a's first question (2026-12-02, translated): "no, not every wall
// banner counts as an outpost; wall banners shall not be used for the recognition at all". So the banners are out of it
// (outpostKnobs.banners off): no banner enters the blocks seen, the zone's middle or its floor. The rest of 17a stays (its
// targets from SIGNS_FAR, the middle on the outpost's blocks, the radius 64 to 80, collect kept out); the owner: "radius 64 is fine".
//
// Round zone1 (docs/phases/zone1.md), the owner's word of 2026-12-08 (translated): "how does the bot behave about no-go zones
// when it more or less spawns in them, at the world's spawn at the start of an End run or when the portal in the Nether is by a
// bastion: does it leave at once? I had a death by an outpost where it spawned and died shortly after; it should leave such areas
// as fast as it can, at once, above all at the world's spawn". The death: cloud batch clara1, run 05 (seed 8076292985874565138),
// "a pillager" at minute 6; benny1's run 05 in the same world died in its first minute. 7q's walk out (leave_outpost) acted only
// with a pillager within LEAVE_FROM: with none near yet the bot stayed and worked inside the zone (the model's collect and goTo
// inside it are not held) until the outpost's pillagers came. So (zoneLeaveKnobs):
//  - `outpost`: in a known zone, at its height (not mining under it: SURFACE_BELOW), the walk out with or without pillagers about;
//    with pillagers about the side away from them first (leavePoints: never a way toward them, where there is another). Above
//    ground (gatherFood.ts undergroundAt) the zone's column counts as in it whatever its floor: a zone's floor is the lowest of
//    what was seen, and pillagers seen on a hill put the valley beside it more than BELOW under it;
//  - `meantHold`: not after a walk the model meant into the zone ({outpost: true}) while the bot stays by where it ended
//    (MEANT_HOLD_NEAR, MEANT_HOLD_MS): its errand there (7q's walk out with pillagers about as before);
//  - `bastion`: bastion.ts's leave_bastion, the same for a bastion remnant's zone (its 14r portal kept: the walk to the portal
//    and the step in are such meant walks);
//  - `firstDays`: the zone known from one pillager seen in the world's first PATROL_DAY days. The run's world (read on a test
//    server of its seed, harness commands only): the world's spawn (0, 72, 0), a new player put at (0.5, 72, -4.5); the outpost
//    (locate: (48, 64)) its tower's middle (40, 57), 73 from the player, behind a hill up to y 100; no target piece (its feature
//    pieces have none), its banners hidden from the spawn (and not used, 17a2). Nothing of it is in sight from the spawn, so a look
//    round there finds nothing, and its pillagers come into sight one at a time (the drill at the spawn: one in sight in six
//    minutes): the line's zone needs two first seen 30 s apart (or four at once) and did not form at all. A player who knows
//    the game knows a pillager of the first days for an outpost's: the game walks no patrol before day 5 (its patrol spawner
//    asks for the day count of the world's time of day, 5 or more), and a raid is the player's own doing.
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";
import { runGoal } from "./nav";
import { inSightOnly, perceptionOf } from "./perception";
import { blockInSight, entityInSight, eyePosition } from "./sight";

/**
 * 17a (z17b-s2, docs/phases/17a.md): the zone known before the bot is in it, round the outpost itself, wide enough. The
 * switches (each off: the line's 7q rule):
 * - `far`: the outpost's blocks noted in sight within SIGNS_FAR, not only SIGNS_WITHIN;
 * - `banners`: the tower's banners (white wall banners) among the outpost's blocks. 17a2, the owner's word: off ("wall banners
 *   shall not be used for the recognition at all"; a player's own white banner is no outpost), kept as a switch for the server
 *   test's measure of 17a against 17a2 only;
 * - `middle`: a zone with the outpost's blocks seen has its middle there (the pillagers met only widen it);
 * - `wider`: the zone's radius OUTPOST_RADIUS_WIDE (to OUTPOST_RADIUS_WIDE_MAX), not OUTPOST_RADIUS (to OUTPOST_RADIUS_MAX);
 * - `collect`: mc.collect takes no block inside a zone the bot is outside of (as gatherFood's prey).
 */
export const outpostKnobs = { far: true, banners: false, middle: true, wider: true, collect: true };

/**
 * zone1 (docs/phases/zone1.md, the owner's word of 2026-12-08; see the file's head): out of a no-go zone at once. Each off: the line.
 * - `outpost`: leave_outpost in a known outpost zone with or without pillagers about (7q: only with one within LEAVE_FROM), at
 *   the zone's height; with pillagers about the side away from them first;
 * - `bastion`: leave_bastion in a bastion remnant's zone (bastion.ts bastionLeaveWanted), from wherever the bot came to be in it;
 * - `meantHold`: neither walk out while the bot stays by the end of a walk the model meant into the zone ({outpost: true},
 *   {bastion: true}, 14r's walk to the visit's portal and its step in): MEANT_HOLD_NEAR, MEANT_HOLD_MS;
 * - `firstDays`: an outpost zone from one pillager first seen before the world's day PATROL_DAY (zonesOf);
 * - `arrivalLook`: for ARRIVAL_LOOK_MS after the bot came into the Nether the bastion watcher's look for a bastion's blocks has
 *   ARRIVAL_LOOK_RAYS, the searches' look round, not BLOCK_LOOK_RAYS (bastion.ts watchBastions).
 * ZONE1=off: the line (all off).
 */
export const zoneLeaveKnobs = { outpost: process.env.ZONE1 !== "off", bastion: process.env.ZONE1 !== "off", meantHold: process.env.ZONE1 !== "off", firstDays: process.env.ZONE1 !== "off", arrivalLook: process.env.ZONE1 !== "off" };
/** zone1 (zoneLeaveKnobs.firstDays): the game's first day of patrols (its patrol spawner: the world's day count 5 or more); before it a pillager is an outpost's. */
export const PATROL_DAY = 5;
/** zone1: the walk out with no pillager about only at the zone's height: not this far or more under its floor (mining under it, as BELOW's rule). */
export const SURFACE_BELOW = 4;
/** zone1 (zoneLeaveKnobs.meantHold): no walk out within this of where a walk the model meant into the zone ended, for this long at most. */
export const MEANT_HOLD_NEAR = 6;
export const MEANT_HOLD_MS = 120_000;
/** zone1: after a walk out with no pillager about that did not get out, not again before this (7q's LEAVE_AGAIN_MS with them about). */
export const LEAVE_ALONE_AGAIN_MS = 60_000;

/** zone1 (pure): the end of a walk the model meant into a zone holds the walk out: within MEANT_HOLD_NEAR of it, MEANT_HOLD_MS at most. */
export function meantHolds(end: { x: number; y: number; z: number; at: number } | null | undefined, here: { x: number; y: number; z: number }, now: number): boolean {
  if (!end || now - end.at > MEANT_HOLD_MS) return false;
  return Math.hypot(here.x - end.x, here.y - end.y, here.z - end.z) <= MEANT_HOLD_NEAR;
}

/** Kept clear of an outpost's middle by this at least, and at most this when its pillagers were seen further out. */
export const OUTPOST_RADIUS = 48;
export const OUTPOST_RADIUS_MAX = 64;
/**
 * 17a (outpostKnobs.wider): the outpost's spawn box reaches some 34 from its middle (z17b-s2's: x 48-95, z 14097-14144), and a
 * pillager there takes a player within its follow range of 32 as its target: kept 64 clear (the run's death 55 off the middle,
 * its pillagers out to 66), at most 80 when they were seen further out.
 */
export const OUTPOST_RADIUS_WIDE = 64;
export const OUTPOST_RADIUS_WIDE_MAX = 80;
/** What was seen this near an area's middle is of that area. */
export const SAME_AREA = 64;
/** ... or within SAME_AREA of one of its own and this of its middle. */
export const AREA_SPREAD = 96;
/** Two pillagers first seen this far apart in time in one area: met over and over (an outpost's, not one patrol's pass). */
export const MEETINGS_APART_MS = 30_000;
/** This many pillagers in one area at once is an outpost's too (a patrol is 2 to 5 and walks on: kept clear of all the same). */
export const MANY_AT_ONCE = 4;
/** Pillagers in sight this near are noted; the outpost's blocks this near. */
export const SEEN_WITHIN = 48;
export const SIGNS_WITHIN = 48;
/** 17a (outpostKnobs.far): the outpost's blocks in sight this far (z17b-s2: its targets seen from 57 to 75, the tower's banners from 45 to 100). */
export const SIGNS_FAR = 96;
/** 17a: a watchtower's banners hang this far over its floor (the template's: at y 80 over its base at 67 in z17b-s2's). */
export const BANNER_OVER_FLOOR = 13;
/** The zone reaches this far under its floor (the lowest pillager seen): below that, mining under it is no walk into it. */
export const BELOW = 16;
/** A path's step inside a zone the bot is outside of costs this much more (the pathfinder's own step is 1). */
export const STEP_COST = 3;
/** The pillagers looked for this often, the blocks this often. */
export const LOOK_MS = 1000;
export const SIGN_LOOK_MS = 5000;

export interface Sighting {
  id: number;
  x: number;
  y: number;
  z: number;
  /** Epoch ms of its first sighting. */
  at: number;
  /** zone1: the world's day (its time of day's count of days) at the first sighting, when the client knew it. */
  day?: number;
}

export interface OutpostSign {
  x: number;
  y: number;
  z: number;
  what: string;
}

export interface OutpostZone {
  x: number;
  /** Its floor: the lowest pillager or block seen. */
  y: number;
  z: number;
  radius: number;
  /** Pillagers met in it (distinct), and the outpost's blocks seen. */
  pillagers: number;
  signs: string[];
  /** The first sighting's epoch ms. */
  since: number;
}

// ---- pure: the zones from what was seen ----------------------------------------------------------------------

/** The unit vector (x, z) of a compass index, 0 north, clockwise (fortressSearch.ts's headingVector, gatherFood's headings). */
function headingVector(index: number): { x: number; z: number } {
  const angle = ((((index % 8) + 8) % 8) * Math.PI) / 4;
  return { x: Math.round(Math.sin(angle) * 1e6) / 1e6 + 0, z: Math.round(-Math.cos(angle) * 1e6) / 1e6 + 0 };
}

interface Area {
  members: Sighting[];
  signs: OutpostSign[];
  mx: number;
  mz: number;
}

function middle(area: Area): void {
  const points = [...area.members, ...area.signs];
  area.mx = points.reduce((s, p) => s + p.x, 0) / points.length;
  area.mz = points.reduce((s, p) => s + p.z, 0) / points.length;
}

/**
 * The outpost zones (pure, for the tests): the sightings (each pillager's first, oldest first) and the blocks seen, as
 * areas of SAME_AREA round their middles; an area is a zone with two or more pillagers first seen MEETINGS_APART_MS
 * apart, MANY_AT_ONCE or more, or one of the outpost's blocks; zone1 (`firstDays`, zoneLeaveKnobs.firstDays): or one pillager first
 * seen before the world's day PATROL_DAY. Its middle the mean of what was seen; its radius
 * OUTPOST_RADIUS, or the farthest of them from the middle and 8 more, up to OUTPOST_RADIUS_MAX.
 * 17a (`knobs`, outpostKnobs): `middle`, with the outpost's blocks seen its middle theirs; `wider`, the radius
 * OUTPOST_RADIUS_WIDE to OUTPOST_RADIUS_WIDE_MAX.
 */
export function zonesOf(sightings: readonly Sighting[], signs: readonly OutpostSign[] = [], knobs: Pick<typeof outpostKnobs, "middle" | "wider"> = outpostKnobs, firstDays = zoneLeaveKnobs.firstDays): OutpostZone[] {
  const areas: Area[] = [];
  // An area takes what is within SAME_AREA of its middle, or of one of its own and within AREA_SPREAD of the middle (an
  // outpost's pillagers come out after the bot up to some 50 blocks: z1t-s2's at 50.3 min, 66 off the middle then).
  const near = (a: Area, p: { x: number; z: number }): boolean => {
    const d = Math.hypot(a.mx - p.x, a.mz - p.z);
    return d <= SAME_AREA || (d <= AREA_SPREAD && [...a.members, ...a.signs].some((m) => Math.hypot(m.x - p.x, m.z - p.z) <= SAME_AREA));
  };
  for (const s of [...sightings].sort((a, b) => a.at - b.at)) {
    const area = areas.find((a) => near(a, s));
    if (area) {
      area.members.push(s);
      middle(area);
    } else areas.push({ members: [s], signs: [], mx: s.x, mz: s.z });
  }
  for (const sign of signs) {
    const area = areas.filter((a) => near(a, sign)).sort((a, b) => Math.hypot(a.mx - sign.x, a.mz - sign.z) - Math.hypot(b.mx - sign.x, b.mz - sign.z))[0];
    if (area) {
      area.signs.push(sign);
      middle(area);
    } else areas.push({ members: [], signs: [sign], mx: sign.x, mz: sign.z });
  }
  const out: OutpostZone[] = [];
  for (const a of areas) {
    const ids = new Set(a.members.map((m) => m.id));
    const times = a.members.map((m) => m.at);
    const apart = times.length >= 2 ? Math.max(...times) - Math.min(...times) : 0;
    const early = firstDays && a.members.some((m) => m.day !== undefined && m.day < PATROL_DAY);
    const zone = a.signs.length > 0 || ids.size >= MANY_AT_ONCE || (ids.size >= 2 && apart >= MEETINGS_APART_MS) || early;
    if (!zone) continue;
    const points = [...a.members, ...a.signs];
    // 17a (outpostKnobs.middle): the outpost's own blocks seen are its middle; the pillagers met (seen where they came out after
    // the bot: z17b-s2's 27 off the tower toward it) only widen it.
    const mid = knobs.middle && a.signs.length > 0 ? { x: a.signs.reduce((n, p) => n + p.x, 0) / a.signs.length, z: a.signs.reduce((n, p) => n + p.z, 0) / a.signs.length } : { x: a.mx, z: a.mz };
    const far = Math.max(0, ...points.map((p) => Math.hypot(p.x - mid.x, p.z - mid.z)));
    const [least, most] = knobs.wider ? [OUTPOST_RADIUS_WIDE, OUTPOST_RADIUS_WIDE_MAX] : [OUTPOST_RADIUS, OUTPOST_RADIUS_MAX];
    out.push({
      x: Math.round(mid.x),
      y: Math.floor(Math.min(...points.map((p) => p.y))),
      z: Math.round(mid.z),
      radius: Math.round(Math.min(most, Math.max(least, far + 8))),
      pillagers: ids.size,
      signs: [...new Set(a.signs.map((s) => s.what))],
      since: Math.min(Date.now(), ...times)
    });
  }
  return out;
}

/** A point in a zone: within its radius across, and not BELOW or more under its floor (a column {x, z} counts as at the surface). */
export function inZone(zone: OutpostZone, p: { x: number; y?: number; z: number }): boolean {
  if (Math.hypot(p.x - zone.x, p.z - zone.z) > zone.radius) return false;
  return typeof p.y !== "number" || p.y >= zone.y - BELOW;
}

/** The zone `p` is in, or null. */
export function zoneAt(zones: readonly OutpostZone[], p: { x: number; y?: number; z: number }): OutpostZone | null {
  return zones.find((z) => inZone(z, p)) ?? null;
}

/**
 * The compass headings (0 north, clockwise: fortressSearch.ts's) a walk of `length` from `here` should not take
 * (pure): from outside a zone, any that comes into one on the way; from inside one, any that goes nearer its middle
 * on the way or does not end at least half the length further from it (out of it, not past its middle or in).
 */
export function headingsIntoZones(zones: readonly OutpostZone[], here: { x: number; y?: number; z: number }, length: number): Set<number> {
  const blocked = new Set<number>();
  if (zones.length === 0) return blocked;
  const inside = zoneAt(zones, here);
  for (let i = 0; i < 8; i++) {
    const v = headingVector(i);
    if (inside) {
      // Out of it: never nearer its middle on the way (not past it), and the end well further off.
      const d = Math.hypot(here.x - inside.x, here.z - inside.z);
      const outward = d < 1 ? 0 : (v.x * (here.x - inside.x) + v.z * (here.z - inside.z)) / d;
      const end = { x: here.x + v.x * length, z: here.z + v.z * length };
      if (outward < -0.1 || Math.hypot(end.x - inside.x, end.z - inside.z) < d + length / 2) blocked.add(i);
      continue;
    }
    for (let t = 4; t <= length + 8; t += 4) {
      const p = { x: here.x + v.x * t, y: here.y, z: here.z + v.z * t };
      if (zones.some((z) => inZone(z, p))) {
        blocked.add(i);
        break;
      }
    }
  }
  return blocked;
}

/**
 * Of a flight's cells, those it may take refuge in (pure): outside every zone; from inside one, those further from its
 * middle than the bot by 4 or more. All of them when that leaves none (a flight is never stopped for a zone).
 */
export function cellsOutside<T extends { x: number; y: number; z: number }>(zones: readonly OutpostZone[], cells: readonly T[], here: { x: number; y: number; z: number }): T[] {
  if (zones.length === 0) return cells as T[];
  const inside = zoneAt(zones, here);
  const kept = cells.filter((c) => {
    const p = { x: c.x + 0.5, y: c.y, z: c.z + 0.5 };
    if (!inside) return !zoneAt(zones, p);
    return Math.hypot(p.x - inside.x, p.z - inside.z) >= Math.hypot(here.x - inside.x, here.z - inside.z) + 4 && zones.every((z) => z === inside || !inZone(z, p));
  });
  return kept.length > 0 ? kept : (cells as T[]);
}

/** The words the model is told once. */
export function zoneText(zone: OutpostZone, now = Date.now()): string {
  const minutes = Math.max(1, Math.round((now - zone.since) / 60_000));
  const seen = [zone.pillagers > 0 ? `${zone.pillagers} pillager${zone.pillagers === 1 ? "" : "s"} met here over ${minutes} min` : null, zone.signs.length ? `its ${zone.signs.join(", ")} seen` : null].filter(Boolean).join("; ");
  return `a pillager outpost about (${zone.x}, ${zone.z}) (${seen}): it spawns pillagers day and night, however many are killed, and they shoot from 8 blocks. The body keeps ${zone.radius} blocks clear of its middle now: gatherFood's legs and hunts and the flights go round it, its animals are left, and mc.goTo into it is refused (pass {outpost: true} only if you mean to go in). Hunt, mine and cook elsewhere`;
}

/** The refusal's words. */
export function zoneRefusal(zone: OutpostZone, what: string): string {
  return `${what}: into the pillager outpost about (${zone.x}, ${zone.z}) (${zone.radius} blocks round it; ${zone.pillagers} pillagers met there): it spawns pillagers day and night and they shoot from 8 blocks. Go elsewhere (a place outside it, or round it), or pass {outpost: true} to mc.goTo if you mean to go in`;
}

// ---- the bot's book -----------------------------------------------------------------------------------------

interface Book {
  sightings: Map<number, Sighting>;
  signs: Map<string, OutpostSign>;
  zones: OutpostZone[];
  /** Middles of the zones told already. */
  told: Array<{ x: number; z: number }>;
  /** A walk the model meant into a zone: its rules off until then. */
  allowUntil: number;
  /** zone1: where and when the last walk the model meant into a zone ended (zoneLeaveKnobs.meantHold). */
  meantEnd?: { x: number; y: number; z: number; at: number } | null;
}

const books = new WeakMap<Bot, Book>();

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) books.set(bot, (book = { sightings: new Map(), signs: new Map(), zones: [], told: [], allowUntil: 0, meantEnd: null }));
  return book;
}

function overworld(bot: Bot): boolean {
  return normalizeDimension(bot.game?.dimension) === "overworld";
}

/** The zones known (in the overworld), none while a walk the model meant into one runs. */
export function outpostZones(bot: Bot, now = Date.now()): OutpostZone[] {
  const book = books.get(bot);
  if (!book || book.zones.length === 0 || !overworld(bot) || now < book.allowUntil) return [];
  return book.zones;
}

/** `p` lies in an outpost zone (gatherFood's prey, the chicken watcher's chickens). */
export function inOutpostZone(bot: Bot, p: { x: number; y?: number; z: number }): boolean {
  const zones = outpostZones(bot);
  return zones.length > 0 && zoneAt(zones, p) !== null;
}

/**
 * 17a (outpostKnobs.collect; z17b-s2: out of the zone by leave_outpost, the model's mc.collect("*_log") went back to the trees
 * at its edge, where the pillagers come out): a block inside a zone the bot is outside of is left, as gatherFood's prey there;
 * from inside it (a fight's chase took it in), one nearer its middle than the bot is (out of it, as the paths and the legs).
 */
export function collectKeepsOut(bot: Bot, p: { x: number; y: number; z: number }): boolean {
  if (!outpostKnobs.collect || !bot.entity) return false;
  const zones = outpostZones(bot);
  if (zones.length === 0) return false;
  const cell = { x: p.x + 0.5, y: p.y, z: p.z + 0.5 };
  const zone = zoneAt(zones, cell);
  if (!zone) return false;
  const here = bot.entity.position;
  if (!inZone(zone, { x: here.x, y: here.y, z: here.z })) return true;
  return Math.hypot(cell.x - zone.x, cell.z - zone.z) < Math.hypot(here.x - zone.x, here.z - zone.z);
}

/** gatherFood's hook: the headings a leg of `length` from here should not take. */
export function outpostHeadings(bot: Bot, length: number): Set<number> {
  const zones = outpostZones(bot);
  if (zones.length === 0 || !bot.entity) return new Set();
  const p = bot.entity.position;
  return headingsIntoZones(zones, { x: p.x, y: p.y, z: p.z }, length);
}

/** The flights' hook: the cells to pick a refuge from. */
export function outsideOutposts<T extends { x: number; y: number; z: number }>(bot: Bot, cells: T[]): T[] {
  const zones = outpostZones(bot);
  if (zones.length === 0 || !bot.entity) return cells;
  const p = bot.entity.position;
  return cellsOutside(zones, cells, { x: p.x, y: p.y, z: p.z });
}

/** Throws unreachable when a walk of the model's to `target` goes into a zone the bot is outside of and it did not say it means to. */
export function refuseIntoOutpost(bot: Bot, target: { x: number; y?: number; z: number }, what: string, meant: boolean): void {
  if (meant || !bot.entity) return;
  const zones = outpostZones(bot);
  if (zones.length === 0) return;
  const zone = zoneAt(zones, target);
  if (!zone) return;
  const p = bot.entity.position;
  if (inZone(zone, { x: p.x, y: p.y, z: p.z })) return;
  throw new ActionError("unreachable", zoneRefusal(zone, what), { outpost: { x: zone.x, z: zone.z, radius: zone.radius } });
}

/** A walk the model meant into a zone: the zones' rules off while it runs. */
export async function withOutpostAllowed<T>(bot: Bot, work: () => Promise<T>, ms = 600_000): Promise<T> {
  const book = bookOf(bot);
  book.allowUntil = Date.now() + ms;
  try {
    return await work();
  } finally {
    book.allowUntil = 0;
    // zone1 (zoneLeaveKnobs.meantHold): the walk's end holds the walk out of the zone a while.
    const p = bot.entity?.position;
    book.meantEnd = p ? { x: p.x, y: p.y, z: p.z, at: Date.now() } : null;
  }
}

/** For the tests: a pillager's sighting or a block noted by hand, the zones read again. */
export function noteSighting(bot: Bot, s: Sighting): void {
  const book = bookOf(bot);
  if (!book.sightings.has(s.id)) book.sightings.set(s.id, s);
  book.zones = zonesOf([...book.sightings.values()], [...book.signs.values()]);
}

export function forgetOutposts(bot: Bot): void {
  const book = bookOf(bot);
  book.sightings.clear();
  book.signs.clear();
  book.zones = [];
  book.told.length = 0;
  book.allowUntil = 0;
  book.meantEnd = null;
}

/** The pillagers in sight now, each noted at its first sighting; true when one was new. */
export function lookForPillagers(bot: Bot, now = Date.now()): boolean {
  const book = bookOf(bot);
  const sighted = inSightOnly(perceptionOf(bot));
  const eye = eyePosition(bot);
  const here = bot.entity.position;
  let fresh = false;
  for (const entity of Object.values(bot.entities)) {
    if (entity.name !== "pillager" || !entity.position || book.sightings.has(entity.id)) continue;
    if (entity.position.distanceTo(here) > SEEN_WITHIN) continue;
    if (sighted && !entityInSight(bot, entity, eye, SEEN_WITHIN)) continue;
    // zone1: the world's day at the sighting (zonesOf's firstDays).
    const day = (bot as unknown as { time?: { day?: number } }).time?.day;
    book.sightings.set(entity.id, { id: entity.id, x: entity.position.x, y: entity.position.y, z: entity.position.z, at: now, ...(typeof day === "number" && Number.isFinite(day) ? { day } : {}) });
    fresh = true;
  }
  return fresh;
}

/**
 * The outpost's own blocks in sight: a target (a carved pumpkin on a hay bale); true when one was new. 17a: within SIGNS_FAR
 * (outpostKnobs.far), and the watchtower's banners (outpostKnobs.banners: white wall banners; a banner's floor the tower's,
 * BANNER_OVER_FLOOR under it; 17a2: off, no banner at all).
 */
export function lookForSigns(bot: Bot): boolean {
  const book = bookOf(bot);
  const pumpkin = bot.registry.blocksByName.carved_pumpkin?.id;
  const banner = outpostKnobs.banners ? bot.registry.blocksByName.white_wall_banner?.id : undefined;
  const ids = [pumpkin, banner].filter((id): id is number => id !== undefined);
  if (ids.length === 0) return false;
  const reach = outpostKnobs.far ? SIGNS_FAR : SIGNS_WITHIN;
  const sighted = inSightOnly(perceptionOf(bot));
  const eye = eyePosition(bot);
  let fresh = false;
  for (const cell of bot.findBlocks({ matching: ids, maxDistance: reach, count: 24 }) as Vec3[]) {
    const key = `${cell.x},${cell.y},${cell.z}`;
    if (book.signs.has(key)) continue;
    const isBanner = banner !== undefined && bot.blockAt(cell)?.type === banner;
    if (!isBanner && bot.blockAt(cell.offset(0, -1, 0))?.name !== "hay_block") continue;
    if (sighted && !blockInSight(bot, cell, eye, reach + 2)) continue;
    book.signs.set(key, isBanner ? { x: cell.x, y: cell.y - BANNER_OVER_FLOOR, z: cell.z, what: "watchtower's banner (a white wall banner)" } : { x: cell.x, y: cell.y, z: cell.z, what: "target (a carved pumpkin on a hay bale)" });
    fresh = true;
  }
  return fresh;
}

/**
 * Looks every LOOK_MS in the overworld (the blocks every SIGN_LOOK_MS) and tells each new zone once through
 * `report`; the trace gets "outpost_zone". Stops when the bot ends.
 */
export function watchOutposts(bot: Bot, report: (detail: string, zone: OutpostZone) => void): void {
  if (books.has(bot) && (books.get(bot) as Book & { watching?: boolean }).watching) return;
  const book = bookOf(bot) as Book & { watching?: boolean };
  book.watching = true;
  let lastSigns = 0;
  let stopped = false;
  const look = (): void => {
    try {
      if (!bot.entity?.position || !overworld(bot)) return;
      const now = Date.now();
      let fresh = lookForPillagers(bot, now);
      if (now - lastSigns >= SIGN_LOOK_MS) {
        lastSigns = now;
        fresh = lookForSigns(bot) || fresh;
      }
      if (!fresh) return;
      book.zones = zonesOf([...book.sightings.values()], [...book.signs.values()]);
      for (const zone of book.zones) {
        if (book.told.some((t) => Math.hypot(t.x - zone.x, t.z - zone.z) <= SAME_AREA)) continue;
        book.told.push({ x: zone.x, z: zone.z });
        report(zoneText(zone, now), zone);
        try {
          (bot.emit as (event: string, data: unknown) => boolean)("outpost_zone", { ...zone });
        } catch {
          // the trace's trouble only
        }
      }
    } catch {
      // a look that failed is no reason to stop looking
    }
  };
  const timer = setInterval(() => {
    if (!stopped) look();
  }, LOOK_MS);
  timer.unref?.();
  bot.once("end", () => {
    stopped = true;
    clearInterval(timer);
    book.watching = false;
  });
}

/**
 * The body's paths round the zones (install once, with the body): a step inside a zone the bot is outside of costs
 * STEP_COST more (the pathfinder's exclusion rule, as breath.ts's clouds); from inside one, out of it freely.
 */
export function keepPathsOutOfOutposts(bot: Bot): void {
  const movements = bot.pathfinder?.movements as unknown as { exclusionAreasStep?: Array<(block: { position?: Vec3Like }) => number> } | undefined;
  if (!movements?.exclusionAreasStep) return;
  let cached: { at: number; zones: OutpostZone[]; inside: boolean } = { at: 0, zones: [], inside: false };
  movements.exclusionAreasStep.push((block) => {
    if (!block.position || !bot.entity) return 0;
    const now = Date.now();
    if (now - cached.at > 250) {
      const zones = outpostZones(bot, now);
      const p = bot.entity.position;
      cached = { at: now, zones, inside: zones.length > 0 && zoneAt(zones, { x: p.x, y: p.y, z: p.z }) !== null };
    }
    if (cached.zones.length === 0 || cached.inside) return 0;
    return zoneAt(cached.zones, block.position) ? STEP_COST : 0;
  });
}

// ---- out of it: the reflex (reflexes.ts's tick) ----------------------------------------------------------------
// Found in this round's server test ("outpost", the first run): with the zone known, gatherFood's legs went outward, but
// each leg was cut at once by the defend reflex, which went after every pillager that shot from up to 16 blocks (the
// shooter's rule), deeper into the zone, as at 47 to 50 min of z1t-s2; new ones came all the while, and the bot died
// there (17 pillager hits after the first meetings). Inside a zone a player does not go after them: he leaves it.

/** Pillagers this near (in the zone or by it) make the walk out of it; one this near is fought where it is (the defend reflex). */
export const LEAVE_FROM = 32;
export const LEAVE_AT_HAND = 3;
/** The walk ends this far past the zone's edge. */
export const LEAVE_PAST = 12;
/** After a walk out that did not get out, not again before this. */
export const LEAVE_AGAIN_MS = 15_000;

/**
 * Whether the bot walks out of a zone now, and why (pure, for the tests). zone1 (`alone`, zoneLeaveKnobs.outpost): with no pillager
 * within LEAVE_FROM too, at the zone's height (`surface`), not by the end of a walk the model meant into it (`held`), nor within
 * the quiet after such a walk out that did not get out (`aloneQuietUntil`).
 */
export function judgeLeave(s: { zone: OutpostZone | null; hostiles: ReadonlyArray<{ name: string; distance: number }>; low: boolean; now: number; quietUntil: number; alone?: boolean; surface?: boolean; held?: boolean; aloneQuietUntil?: number }): string | null {
  if (!s.zone || s.low || s.now < s.quietUntil) return null;
  const pillagers = s.hostiles.filter((e) => e.name === "pillager" && e.distance <= LEAVE_FROM);
  if (pillagers.length === 0) {
    // zone1: none about yet: out of it before they come (a fight at hand first, as with them).
    if (!s.alone || s.surface === false || s.held || s.now < (s.aloneQuietUntil ?? 0) || s.hostiles.some((e) => e.distance <= LEAVE_AT_HAND)) return null;
    return `in the pillager outpost about (${s.zone.x}, ${s.zone.z}), no pillager about yet: out of it at once, before they come (it spawns them day and night)`;
  }
  if (s.hostiles.some((e) => e.distance <= LEAVE_AT_HAND)) return null;
  const nearest = Math.min(...pillagers.map((e) => e.distance));
  return `in the pillager outpost about (${s.zone.x}, ${s.zone.z}), ${pillagers.length} pillager${pillagers.length === 1 ? "" : "s"} about (the nearest ${Math.round(nearest * 10) / 10} off): out of it, not after them (it spawns more)`;
}

const leaveQuiet = new WeakMap<Bot, number>();
/** zone1: the quiet after a walk out with no pillager about that did not get out. */
const leaveAloneQuiet = new WeakMap<Bot, number>();

/**
 * zone1: below ground, by the caller's `below` (reflexes.ts passes gatherFood.ts undergroundAt: this file cannot import gatherFood.ts,
 * whose imports come back to it); none given, or one that throws (a unit test's bot), is above ground.
 */
function isUnderground(below: (() => boolean) | undefined): boolean {
  try {
    return below?.() ?? false;
  } catch {
    return false;
  }
}

/**
 * The tick's question: out of a zone now, or null. `low`: at the health the bot runs instead of fighting. zone1: `below`, whether
 * the bot is below ground (asked only in a zone's column).
 */
export function leaveWanted(bot: Bot, hostiles: ReadonlyArray<{ name: string; distance: number }>, low: boolean, now = Date.now(), below?: () => boolean): string | null {
  const zones = outpostZones(bot, now);
  if (zones.length === 0 || !bot.entity) return null;
  const p = bot.entity.position;
  const here = { x: p.x, y: p.y, z: p.z };
  // zone1 (zoneLeaveKnobs.outpost): above ground (gatherFood.ts undergroundAt: no cover over the head, or the sky's light) the
  // bot in a zone's column is in it, whatever its floor: a floor read off pillagers on a hill (clara1 05's: seen at y 91 to 101
  // on the hill between the spawn at y 72 and the tower) put the valley under it.
  const inHere = zoneAt(zones, here);
  const column = inHere ?? (zoneLeaveKnobs.outpost ? zoneAt(zones, { x: p.x, z: p.z }) : null);
  const above = column !== null && zoneLeaveKnobs.outpost && !isUnderground(below);
  const zone = inHere ?? (above ? column : null);
  // zone1 (zoneLeaveKnobs): with no pillager about too, at the surface (above ground, or at the zone's height), not by a meant walk's end.
  const alone = zoneLeaveKnobs.outpost;
  const held = alone && zoneLeaveKnobs.meantHold && meantHolds(books.get(bot)?.meantEnd, here, now);
  return judgeLeave({ zone, hostiles, low, now, quietUntil: leaveQuiet.get(bot) ?? 0, alone, surface: zone ? above || p.y >= zone.y - SURFACE_BELOW : false, held, aloneQuietUntil: leaveAloneQuiet.get(bot) ?? 0 });
}

/**
 * The points a walk out goes to (pure): LEAVE_PAST past the zone's edge, straight out from its middle first, then 45 and
 * 90 degrees either side; from its very middle, away from the pillagers (`away`), else east. zone1 (`awayFirst`,
 * zoneLeaveKnobs.outpost): with pillagers about (`away`), the side away from them first: the points whose way from `here` runs
 * most nearly away from them first, none whose way runs toward them (nearer than square to `away`) while another is left.
 */
export function leavePoints(zone: OutpostZone, here: { x: number; z: number }, away?: { x: number; z: number }, awayFirst = false): Array<{ x: number; z: number }> {
  const points = straightOutPoints(zone, here, away);
  if (!awayFirst || !away || Math.hypot(away.x, away.z) < 1e-6) return points;
  const al = Math.hypot(away.x, away.z);
  const cos = (p: { x: number; z: number }): number => {
    const d = Math.hypot(p.x - here.x, p.z - here.z);
    return d < 1e-6 ? 1 : ((p.x - here.x) * away.x + (p.z - here.z) * away.z) / (d * al);
  };
  const kept = points.filter((p) => cos(p) >= 0);
  return (kept.length > 0 ? kept : points).map((p, i) => ({ p, i })).sort((a, b) => cos(b.p) - cos(a.p) || a.i - b.i).map((e) => e.p);
}

/** 7q's points (leavePoints): straight out first, then 45 and 90 degrees either side. Pure. */
function straightOutPoints(zone: OutpostZone, here: { x: number; z: number }, away?: { x: number; z: number }): Array<{ x: number; z: number }> {
  let dx = here.x - zone.x;
  let dz = here.z - zone.z;
  let len = Math.hypot(dx, dz);
  if (len < 2) {
    dx = away?.x ?? 1;
    dz = away?.z ?? 0;
    len = Math.hypot(dx, dz) || 1;
  }
  const base = Math.atan2(dz / len, dx / len);
  const r = zone.radius + LEAVE_PAST;
  return [0, 45, -45, 90, -90].map((deg) => {
    const a = base + (deg * Math.PI) / 180;
    return { x: Math.round(zone.x + Math.cos(a) * r), z: Math.round(zone.z + Math.sin(a) * r) };
  });
}

/**
 * Out of the zone the bot is in: sprinting, no digging or placing, to a point past its edge (leavePoints, the next one
 * when a walk gets nowhere), ended once 8 past the edge or at low health (`low`, read as it goes). Says what it did.
 */
export async function leaveOutpost(ctx: ActionContext, options: { low: () => boolean; walk?: (to: { x: number; z: number }, signal: AbortSignal) => Promise<void>; below?: () => boolean }): Promise<string> {
  const walk = options.walk ?? ((to, signal) => walkOut({ ...ctx, signal }, to));
  const { bot } = ctx;
  const zones = outpostZones(bot);
  const p0 = bot.entity.position;
  // zone1: above ground the zone's column, as leaveWanted reads it.
  const zone = zoneAt(zones, { x: p0.x, y: p0.y, z: p0.z }) ?? (zoneLeaveKnobs.outpost && !isUnderground(options.below) ? zoneAt(zones, { x: p0.x, z: p0.z }) : null);
  if (!zone) return "not in an outpost's zone";
  const off = (): number => Math.hypot(bot.entity.position.x - zone.x, bot.entity.position.z - zone.z);
  const from = Math.round(off());
  const pillagers = Object.values(bot.entities).filter((e) => e.name === "pillager" && e.position && e.position.distanceTo(bot.entity.position) <= LEAVE_FROM);
  const away = pillagers.length ? { x: p0.x - pillagers.reduce((s, e) => s + e.position.x, 0) / pillagers.length, z: p0.z - pillagers.reduce((s, e) => s + e.position.z, 0) / pillagers.length } : undefined;
  let why = "";
  // zone1 (zoneLeaveKnobs.outpost): with pillagers about, the side away from them first.
  const points = leavePoints(zone, { x: p0.x, z: p0.z }, away, zoneLeaveKnobs.outpost);
  // Each point again while a walk to it gets on (a leg's time up on the way), the next once one gets nowhere.
  for (let i = 0, tries = 0; i < points.length && tries < 8; tries++) {
    const to = points[i];
    if (off() >= zone.radius + 8 || options.low()) break;
    const before = bot.entity.position.clone();
    const leg = new AbortController();
    const onAbort = (): void => leg.abort(ctx.signal.reason);
    ctx.signal.addEventListener("abort", onAbort, { once: true });
    const watch = setInterval(() => {
      if (off() >= zone.radius + 8 || options.low()) leg.abort("out");
    }, 200);
    try {
      await walk(to, leg.signal);
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      if (!leg.signal.aborted) why = error instanceof Error ? error.message.slice(0, 100) : String(error);
    } finally {
      clearInterval(watch);
      ctx.signal.removeEventListener("abort", onAbort);
    }
    if (bot.entity.position.distanceTo(before) < 6) i += 1;
  }
  const now = Math.round(off());
  if (now < zone.radius) leaveQuiet.set(bot, Date.now() + LEAVE_AGAIN_MS);
  // zone1: one with no pillager about that did not get out, not again for longer (a program between).
  if (now < zone.radius && pillagers.length === 0) leaveAloneQuiet.set(bot, Date.now() + LEAVE_ALONE_AGAIN_MS);
  const out = now >= zone.radius;
  return `${out ? "out of" : "not out of"} the pillager outpost about (${zone.x}, ${zone.z}): ${from} to ${now} from its middle (its edge ${zone.radius})${options.low() ? ", stopped at low health" : ""}${!out && why ? `; ${why}` : ""}${out ? "; keep out of it: hunt, mine and cook elsewhere" : ""}`;
}

/** The walk out: sprinting, no digging or placing (a copy of the movements, as the flights'), to within 3 of a column. */
export async function walkOut(ctx: ActionContext, to: { x: number; z: number }): Promise<void> {
  const { bot } = ctx;
  const usual = bot.pathfinder.movements;
  const m = Object.assign(Object.create(Object.getPrototypeOf(usual)) as typeof usual, usual) as typeof usual & { canDig: boolean; allow1by1towers: boolean; allowSprinting: boolean; scafoldingBlocks: number[] };
  m.canDig = false;
  m.allow1by1towers = false;
  m.allowSprinting = true;
  m.scafoldingBlocks = [];
  bot.pathfinder.setMovements(m);
  try {
    await runGoal(ctx, new goals.GoalNearXZ(to.x, to.z, 3), 20_000, "out of the pillager outpost");
  } finally {
    bot.pathfinder.setMovements(usual);
  }
}
