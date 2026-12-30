// Round 16f: the deep dark: out of a shrieker's reach at the game's first warning; away from a warden that does not attack
// yet, quietly (docs/phases/16f.md).
// The case, z15i-s11 (the line 20e3637f, server 11, 257.8 min, "slain by Warden" at (-13944, -41, -2541); docs/phases/15k.md
// and 15i.md): mc.findStronghold walked the deep dark beside the stronghold, 1.4 from the sculk shrieker at (-13951, -41,
// -2539) at 256.92 min, then east past two more within 8 to 12, broke a spider spawner, fought spiders, ate two meals within 9
// of shriekers and came back within 9 of the first: four warnings in about 50 s, the warden came out by the first shrieker and
// struck at 257.75 (20 to 8.5 through iron), dead 1.1 s later. No ancient city there (15k): the deep dark's own shriekers,
// every one can summon.
// The owner, 2026-12-01, to 15k's proposal for the deep dark ("after the first warning heard, the body walks out of 16 round
// the shrieker that warned and keeps its searches' stands, its cook and its fights out of it until the warnings have died
// down"): "Yes, as proposed"; to 15i's open points (the drill's warden never struck; a quiet flight
// left to him): "Measure + quiet flight" (measure with a warden that really attacks, and a quiet flight, walking or sneaking,
// while the warden is still searching and not attacking).
//
// The game's rules (1.21.11; seen on server 5, the record):
//  - a sculk sensor hears a step, a dig, a block placed, a meal, a blow within 8 (sneaking steps and landings not), a shrieker
//    within 8 of the sensor shrieks; a step on the shrieker too. A shrieker that can summon (the world's own) shrieks only when
//    the warning counts: the player's warning level goes up by one (to 4 at the most), not again within WARN_COOLDOWN_TICKS
//    (10 s), not with a warden within 24 every way of the shrieker (a box 48 across: the final quiet drill's walk 27 from the
//    first warden woke another shrieker, and a second warden came); every player within 16 of the shrieker gets it;
//  - the client gets the shriek as the level event SHRIEK_EVENT (3007) at the shrieker's block, at once; 4.5 s later the
//    reply, the warden's "nearby" sound at the shrieker give or take 10 (close, closer, closest: levels 1 to 3), and the
//    darkness effect within 40; at the fourth a warden comes out of the ground within 5 of the shrieker instead;
//  - the level goes down by one WARN_DECAY_TICKS (10 min) after the last warning, and every 10 min after that.
//  - the warden comes out of the ground (pose EMERGING, 6.7 s, deaf), sniffs (SNIFFING, 4.5 s): the nearest player in a box
//    of WARDEN_SMELLS (24) every way round it (its sensor's box, through walls; 34 across at its corners) is where it goes to
//    look, and gets 35 anger within 6; a vibration it hears within WARDEN_HEARS (16)
//    gets 35 anger (one each 2 s at most), a touch too; the anger falls by 1 a second; at WARDEN_ANGRY (80) it roars (4.2 s,
//    ROARING) and attacks: a blow of 16 on easy (11.5 through iron), its sonic boom through walls. The client reads its pose
//    and its anger (entity data, the heartbeat a player sees and hears quicken).
//
// So the body:
//  - hears the warning (watchShriekers): a shriek within WARN_HEARD_WITHIN of the bot from a shrieker that can summon (as the
//    client holds its state; one it does not know counts), the reply's level when it follows; keeps the level and its decay;
//  - while the level is up, keeps out of the reach (SHRIEKER_REACH, 16 every way: a sensor's 8 and the shrieker's 8) of every
//    shrieker known that can summon (heard shrieking or seen: ancientCity.ts's book): zones of ancientCity.ts's kind
//    (bastion.ts's machinery: mc.goTo refused into them unless {city: true}, the paths, the searches' stands, the flights'
//    refuges), a ball round each shrieker (`ball`), none with deepDarkKnobs.warned off (the line);
//  - at a warning, with the bot in the reach: out of it at once, walking (no sprint, no jump the way does not need, no block
//    broken or placed: deepDarkWalk.ts leaveShriekers), within the 10 s in which no warning counts (pass2: counted from the
//    warning, so a leave that begins later sneaks from its first step: deepDarkKnobs.leaveFromWarning); at the fourth (the warden
//    comes out within SUMMON_SPREAD of the shrieker, deaf while it does) out of its smell from there (SUMMON_CLEAR): the first
//    trial's fix arm left only the reach, 13 from where it came out, and the warden found the bot by its smell; a fight, the
//    cook, a chore that holds the bot in the reach (reflexes.ts SHRIEKER_KEPT_OUT) out of it first; no meal in it but a needed
//    one;
//  - a warden known that does not attack (not roaring, its anger under WARDEN_ANGRY, no blow lately): away from it quietly,
//    sneaking within its hearing and a sensor's, walking beyond, out of its smell (deepDarkWalk.ts quietAway); once it attacks,
//    15i's flight as before (deepDarkKnobs.quiet off: the line, 15i's flight from any warden within 12); its end inside the sonic
//    boom's reach is the record's open point (deepDarkKnobs.boom, off: a flight out of that reach, measured worse);
//  - with a warden known near, its answers before any leave of the shriekers' reach (wardenKnown: no warning counts with one out).
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { normalizeDimension } from "../core/worldState";
import { shriekersSeen } from "./ancientCity";
import type { BastionZone } from "./bastion";
import { soundName } from "./hearing";
import { knownHostiles } from "./mobKnown";
import { carefulFrom } from "./taskMode";
import { recentHits } from "./threats";

/**
 * The round's knobs: the warning's reach kept out of (off: the line, no zone and no leaving), the quiet way from a warden (off:
 * 15i's flight), and the measure's arm `boom`, off: the flight from a warden that attacks out of its sonic boom's reach (the
 * open flight to BOOM_CLEAR) instead of 15i's to its SAFE_DISTANCE of 14, inside the boom's 15. Measured worse: from the pocket
 * where 15i's flight ends no cell lay that far, and its legs ran past the warden (dead 4 of 4; the record, open point 1).
 */
export const deepDarkKnobs = {
  warned: true,
  quiet: true,
  boom: false,
  /**
   * pass2 (docs/phases/pass2.md): the leave's walk sneaks once the last warning's 10 s are over, counted from that
   * warning. Off: the line, counted from the leave's own start (a leave begun long after a warning, for a chore or a
   * fight that would have held the bot in the reach, walked its first 10 s and was heard: warnings 3 and 4 of a run).
   */
  leaveFromWarning: (process.env.PASS2 ?? "on").trim().toLowerCase() !== "off",
  /** mode5: the quiet way starts for a warden within QUIET_FROM every way. Off: the line, within QUIET_CLEAR, where it ends too. */
  quietFrom: (process.env.MODE5 ?? "on").trim().toLowerCase() !== "off"
};

/** The level event of a shriek: its sound and particles at the client, at the shrieker's block. */
export const SHRIEK_EVENT = 3007;
/** The reply after a shriek that warned: the warden's "nearby" sounds by the level reached. */
export const WARN_SOUNDS: Readonly<Record<string, number>> = { "entity.warden.nearby_close": 1, "entity.warden.nearby_closer": 2, "entity.warden.nearby_closest": 3 };
/** A reply counts for a shriek heard this lately (it comes 4.5 s after). */
export const REPLY_WITHIN_MS = 8000;
/** The level's way down: one each this many ticks after the last warning (10 min). */
export const WARN_DECAY_TICKS = 12000;
/** No warning counts within this many ticks of one (10 s). */
export const WARN_COOLDOWN_TICKS = 200;
export const MAX_LEVEL = 4;
/** A shrieker's reach: a sensor within 8 of it hears a step within 8; the warning goes to every player within 16 of it. */
export const SHRIEKER_REACH = 16;
/** A shriek this near the bot (the reach and a step) is its warning. */
export const WARN_HEARD_WITHIN = SHRIEKER_REACH + 2;
/** The warden: hears a vibration within this, smells (its sniff's nearest player) within this. */
export const WARDEN_HEARS = 16;
export const WARDEN_SMELLS = 24;
/** Its anger at which it roars and attacks. */
export const WARDEN_ANGRY = 80;
/** The quiet way ends this far from it every way (boxAway: its smell's box and a margin), and starts for a warden known within it. */
export const QUIET_CLEAR = WARDEN_SMELLS + 3;
/** A warden known this near (through the air) may be within QUIET_CLEAR every way (the box's corner). */
export const QUIET_KNOWN = Math.ceil(Math.SQRT2 * QUIET_CLEAR) + 1;
/**
 * mode5 (docs/phases/mode5.md): the quiet way starts for a warden known within this every way, its smell's box and one
 * block, and ends QUIET_CLEAR from it as before. With the start at QUIET_CLEAR too, a warden that searched 26 to 28
 * blocks off began it anew with nearly every step it took: the round's run at the fourth city of the tests' seed had 19
 * quiet ways in 229 s, 15 of them of 0 to 3 blocks, each a cut of the model's program (more of them since a warden heard
 * behind a wall is known). Knob deepDarkKnobs.quietFrom.
 */
export const QUIET_FROM = WARDEN_SMELLS + 1;
/** Within how far every way a warden known that does not attack starts the quiet way. Pure. */
export function quietStartsWithin(fixed = deepDarkKnobs.quietFrom): number {
  return fixed ? QUIET_FROM : QUIET_CLEAR;
}
/** The warden comes out of the ground within this of the shrieker that gave the fourth warning. */
export const SUMMON_SPREAD = 5;
/** At the fourth warning the leave goes this far every way from the shrieker: out of the smell of a warden by it. */
export const SUMMON_CLEAR = WARDEN_SMELLS + SUMMON_SPREAD + 3;
/** The fourth warning this lately: the warden comes out by its shrieker. */
export const SUMMON_MS = 30000;
/**
 * Within this the quiet way sneaks: its hearing, a sculk sensor's 8 (a sensor that hears a step clicks, and the warden hears
 * the click within 16 of it as the bot's: the second trial's walk 22 and 15 from it raised its anger to 33 and 62) and 2.
 */
export const SENSOR_HEARS = 8;
export const SNEAK_WITHIN = WARDEN_HEARS + SENSOR_HEARS + 2;
/**
 * Its sonic boom reaches 15 across and 20 up, through walls, armour and shield (6 on
 * easy). The flight from a warden that attacks ends this far off (the reach and 1) and starts for one known nearer: the attack
 * drill's 15i flight ended 14 off, where the bot stood under a boom each 5 s until it died; a first version's 18 (the reach
 * and 3) found no cell that far in the pocket where it ended, and its legs ran past the warden (section 4 of the record).
 */
export const BOOM_ACROSS = 15;
export const BOOM_CLEAR = BOOM_ACROSS + 1;
/** A blow of it this lately: it attacks. */
export const WARDEN_HIT_MS = 3000;
/** The warden's poses (the entity's pose, 1.21.11's numbering, read on the server). */
export const POSE = { ROARING: 11, SNIFFING: 12, EMERGING: 13, DIGGING: 14 } as const;
/** The entity data's places: the pose (Entity) and the warden's anger (its client_anger_level). */
const POSE_INDEX = 6;
const ANGER_INDEX = 16;

type P = { x: number; y?: number; z: number };
type P3 = { x: number; y: number; z: number };

// ---- pure ----------------------------------------------------------------------------------------------------

/** The way every way (the largest of across, along, up): the warden's smell is a box (its sensor's). Pure. */
export function boxAway(a: P3, b: P3): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.z - b.z));
}

export interface Warnings {
  /** The level as of the last warning (the reply's when heard, else counted). */
  level: number;
  /** When the last warning came: the world's age in ticks (null where the client had none: then by `lastMs`). */
  lastTick: number | null;
  lastMs: number;
}

/** The level now: the last one less one for each WARN_DECAY_TICKS since it came. Pure. */
export function levelAt(w: Warnings, nowTick: number | null, nowMs: number): number {
  if (w.level <= 0) return 0;
  const since = w.lastTick !== null && nowTick !== null ? nowTick - w.lastTick : (nowMs - w.lastMs) / 50;
  return Math.max(0, w.level - Math.floor(Math.max(0, since) / WARN_DECAY_TICKS));
}

/** Minutes until the level is down to 0 (no warning more). Pure. */
export function minutesLeft(w: Warnings, nowTick: number | null, nowMs: number): number {
  const level = levelAt(w, nowTick, nowMs);
  if (level <= 0) return 0;
  const since = w.lastTick !== null && nowTick !== null ? nowTick - w.lastTick : (nowMs - w.lastMs) / 50;
  return Math.max(1, Math.ceil((w.level * WARN_DECAY_TICKS - Math.max(0, since)) / 1200));
}

/** A shriek heard: the warnings after it (a level more, none within the cooldown of the last one). Pure. */
export function afterShriek(w: Warnings, nowTick: number | null, nowMs: number): Warnings {
  const since = w.lastTick !== null && nowTick !== null ? nowTick - w.lastTick : (nowMs - w.lastMs) / 50;
  const level = levelAt(w, nowTick, nowMs);
  if (level > 0 && since < WARN_COOLDOWN_TICKS) return w;
  return { level: Math.min(MAX_LEVEL, level + 1), lastTick: nowTick, lastMs: nowMs };
}

/**
 * When a leave's walk begins to sneak (ms; pure): at the end of the 10 s after a warning in which none counts (a little
 * before it), counted from that warning (pass2) or, with none known or `fromWarning` off, from the leave's own start.
 */
export function leaveSneaksAt(leaveStart: number, warnedAt: number, fromWarning: boolean): number {
  return (fromWarning && warnedAt > 0 ? warnedAt : leaveStart) + WARN_COOLDOWN_TICKS * 50 - 500;
}

/** The reply's level, or null for any other sound. Pure. */
export function replyLevel(sound: string): number | null {
  return WARN_SOUNDS[sound.replace(/^minecraft:/, "")] ?? null;
}

/**
 * The reach of the shriekers (pure): a ball of SHRIEKER_REACH round each, in ancientCity.ts's kind (bastion.ts measures a
 * point with a height by its way to the middle through the air: `ball`), its top and bottom the ball's. `level` and `minutes`
 * for the words.
 */
export function shriekerZonesOf(shriekers: readonly P3[], level: number, minutes: number, since: number): BastionZone[] {
  return shriekers.map((s) => ({
    kind: "city" as const,
    deep: true,
    x: s.x + 0.5,
    z: s.z + 0.5,
    ball: s.y + 0.5,
    radius: SHRIEKER_REACH,
    top: s.y + 0.5 + SHRIEKER_REACH,
    bottom: s.y + 0.5 - SHRIEKER_REACH,
    brutes: 0,
    blocks: 0,
    gilded: false,
    shriekers: 1,
    wardens: 0,
    since,
    warned: { level, minutes }
  }));
}

/** A warden's state as the client reads it: pose, anger, its last blow at the bot. */
export interface WardenRead {
  pose?: number;
  anger?: number;
  /** Ms since its last blow at the bot (Infinity: none). */
  hitMs?: number;
}

/** It attacks (pure): roaring, its anger at the attack's, or its blow lately. */
export function wardenAttacking(w: WardenRead): boolean {
  return w.pose === POSE.ROARING || (w.anger ?? 0) >= WARDEN_ANGRY || (w.hitMs ?? Infinity) <= WARDEN_HIT_MS;
}

/** It hears nothing (pure): coming out of the ground or going back into it. */
export function wardenDeaf(w: WardenRead): boolean {
  return w.pose === POSE.EMERGING || w.pose === POSE.DIGGING;
}

/** What it does, in words (pure). */
export function wardenWords(w: WardenRead): string {
  const what = w.pose === POSE.EMERGING ? "coming out of the ground" : w.pose === POSE.DIGGING ? "going back into the ground" : w.pose === POSE.SNIFFING ? "sniffing" : "searching";
  return `${what}, its anger ${w.anger ?? 0} of the ${WARDEN_ANGRY} at which it attacks`;
}

/** The quiet way's pace at `distance` from it (pure): sneaking within its hearing (and a margin) unless it hears nothing, else walking. */
export function quietPace(distance: number, w: WardenRead): "sneak" | "walk" {
  return distance <= SNEAK_WITHIN && !wardenDeaf(w) ? "sneak" : "walk";
}

/**
 * The quiet way's goal of `cells` (pure): the nearest by the way (`steps`) `clear` or more every way (boxAway) from `from`
 * (the warden; at the fourth warning its shrieker), outside `keep` (the shriekers' reach); none such: the farthest from it of
 * those further than the bot by 4.
 */
export function quietGoal<T extends P3 & { steps: number }>(cells: readonly T[], from: P3, here: P3, keep: (c: T) => boolean = () => true, clear = QUIET_CLEAR): T | null {
  const d = (c: P3): number => boxAway({ x: c.x + 0.5, y: c.y, z: c.z + 0.5 }, from);
  let best: T | null = null;
  for (const c of cells) if (d(c) >= clear && keep(c) && (!best || c.steps < best.steps)) best = c;
  if (best) return best;
  const now = boxAway(here, from);
  let far: T | null = null;
  for (const c of cells) if (d(c) >= now + 4 && keep(c) && (!far || d(c) > d(far))) far = c;
  return far;
}

/** The leave's goal of `cells` (pure): the nearest by the way outside every zone of `zones` (inZone), or null. */
export function leaveGoal<T extends P3 & { steps: number }>(cells: readonly T[], out: (c: T) => boolean): T | null {
  let best: T | null = null;
  for (const c of cells) if ((!best || c.steps < best.steps) && out(c)) best = c;
  return best;
}

// ---- the bot's book --------------------------------------------------------------------------------------------

interface Book {
  warnings: Warnings;
  /** The shriekers heard shrieking within reach (the block). */
  heard: Map<string, P3 & { at: number }>;
  /** The last shriek heard within reach (ms; a reply counts after it), and its shrieker. */
  shriekAt: number;
  lastShrieker?: P3;
  /** A warning the leave has not answered yet (ms; 0 none). */
  fresh: number;
  /** The darkness's last coming (ms), for the trace and the test. */
  darkAt: number;
  zones: { at: number; list: BastionZone[] } | null;
  watching?: boolean;
}

const books = new WeakMap<Bot, Book>();

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) books.set(bot, (book = { warnings: { level: 0, lastTick: null, lastMs: 0 }, heard: new Map(), shriekAt: 0, fresh: 0, darkAt: 0, zones: null }));
  return book;
}

function ageOf(bot: Bot): number | null {
  const age = (bot as unknown as { time?: { age?: number | null } }).time?.age;
  return typeof age === "number" && Number.isFinite(age) ? age : null;
}

function overworld(bot: Bot): boolean {
  return normalizeDimension(bot.game?.dimension) === "overworld";
}

/** The warning level now (0 with none, or decayed). */
export function warningLevel(bot: Bot, now = Date.now()): number {
  const book = books.get(bot);
  return book ? levelAt(book.warnings, ageOf(bot), now) : 0;
}

/** What the trace and the test read: the level, the shriekers heard, the minutes left, the last darkness. */
export function warningState(bot: Bot, now = Date.now()): { level: number; heard: number; minutes: number; darkAt: number } {
  const book = books.get(bot);
  if (!book) return { level: 0, heard: 0, minutes: 0, darkAt: 0 };
  return { level: levelAt(book.warnings, ageOf(bot), now), heard: book.heard.size, minutes: minutesLeft(book.warnings, ageOf(bot), now), darkAt: book.darkAt };
}

/** At the fourth warning within SUMMON_MS: the shrieker by which the warden comes out (its block's middle); else null. */
export function summonedBy(bot: Bot, now = Date.now()): P3 | null {
  const book = books.get(bot);
  if (!book?.lastShrieker || levelAt(book.warnings, ageOf(bot), now) < MAX_LEVEL || now - book.warnings.lastMs > SUMMON_MS) return null;
  return { x: book.lastShrieker.x + 0.5, y: book.lastShrieker.y + 0.5, z: book.lastShrieker.z + 0.5 };
}

/** When the last warning the body heard counted (ms), or 0 with none. */
export function lastWarningAt(bot: Bot): number {
  const book = books.get(bot);
  return book && book.warnings.level > 0 ? book.warnings.lastMs : 0;
}

/** A warning the leave has not answered yet (its ms), or 0. */
export function freshWarning(bot: Bot): number {
  return books.get(bot)?.fresh ?? 0;
}

/** The leave took the warning up. */
export function answerWarning(bot: Bot): void {
  const book = books.get(bot);
  if (book) book.fresh = 0;
}

/** Forgotten (tests; a fresh bot's tracker starts at 0). */
export function forgetWarnings(bot: Bot): void {
  books.delete(bot);
}

/**
 * The shriekers' reach while the warnings are up (deepDarkKnobs.warned, the overworld): a ball round each shrieker heard
 * shrieking or seen that can summon. Kept a moment (the paths ask for every step).
 */
export function warnedZones(bot: Bot, now = Date.now()): BastionZone[] {
  if (!deepDarkKnobs.warned || !overworld(bot)) return [];
  const book = books.get(bot);
  if (!book || book.warnings.level <= 0) return [];
  if (book.zones && now - book.zones.at < 500) return book.zones.list;
  const level = levelAt(book.warnings, ageOf(bot), now);
  let list: BastionZone[] = [];
  // mode11 (taskMode.ts carefulFrom): from the first warning in every task, from the third in the deep dark's mode.
  if (level >= carefulFrom(bot)) {
    const all = new Map<string, P3>();
    for (const [k, s] of book.heard) all.set(k, s);
    for (const s of shriekersSeen(bot)) all.set(`${s.x},${s.y},${s.z}`, s);
    list = shriekerZonesOf([...all.values()], level, minutesLeft(book.warnings, ageOf(bot), now), book.warnings.lastMs);
  }
  book.zones = { at: now, list };
  return list;
}

/** A shriek heard (the listener, the tests): at the shrieker's block `cell`; true when it was the bot's warning. */
export function noteShriek(bot: Bot, cell: P3, now = Date.now(), summon?: boolean): boolean {
  if (!overworld(bot) || !bot.entity) return false;
  // On peaceful a shrieker warns nobody (it shrieks all the same).
  if (bot.game?.difficulty === "peaceful") return false;
  const p = bot.entity.position;
  if (Math.hypot(cell.x + 0.5 - p.x, cell.y + 0.5 - p.y, cell.z + 0.5 - p.z) > WARN_HEARD_WITHIN) return false;
  // One that cannot summon (a catalyst's) shrieks for nothing; one whose state the client does not hold counts.
  if ((summon ?? canSummonAt(bot, cell)) === false) return false;
  const book = bookOf(bot);
  book.heard.set(`${cell.x},${cell.y},${cell.z}`, { x: cell.x, y: cell.y, z: cell.z, at: now });
  book.shriekAt = now;
  book.lastShrieker = { x: cell.x, y: cell.y, z: cell.z };
  const before = book.warnings;
  book.warnings = afterShriek(before, ageOf(bot), now);
  book.zones = null;
  if (book.warnings === before) return false;
  book.fresh = now;
  return true;
}

/** The reply heard (the listener, the tests): its level, after a shriek heard within REPLY_WITHIN_MS; true when it counted. */
export function noteReply(bot: Bot, sound: string, now = Date.now()): boolean {
  const level = replyLevel(sound);
  const book = books.get(bot);
  if (level === null || !book || now - book.shriekAt > REPLY_WITHIN_MS) return false;
  book.warnings = { ...book.warnings, level };
  book.zones = null;
  return true;
}

export function canSummonAt(bot: Bot, cell: P3): boolean | undefined {
  try {
    const block = bot.blockAt(new Vec3(cell.x, cell.y, cell.z));
    if (block?.name !== "sculk_shrieker") return undefined;
    const v = (block.getProperties?.() as Record<string, unknown> | undefined)?.can_summon;
    return v === true || v === "true" ? true : v === false || v === "false" ? false : undefined;
  } catch {
    return undefined;
  }
}

/** The words of a warning (the model reads them once a warning: a reflex event). */
export function warningText(level: number, cell: P3, distance: number, minutes: number, shriekers: number, careful = 1): string {
  // mode11: the deep dark's mode, where the first two change nothing of what the body does.
  if (level < careful) {
    return `a sculk shrieker shrieked at (${cell.x}, ${cell.y}, ${cell.z}), ${Math.round(distance)} off: warning ${level} of 4. No warden comes at this one: go on with your work, and be quieter (mc.sneakTo; nothing dug, no block but wool set beside a sculk sensor). ${careful - level === 1 ? "The next one is the last before a warden's" : `The fourth brings a warden, and from warning ${careful} on the body keeps out of the shriekers' reach`}; one falls away after 10 minutes without another`;
  }
  const call = level >= MAX_LEVEL ? "the fourth: a warden comes out of the ground by it now" : `warning ${level} of 4 (at the fourth a warden comes, which hits for 10 or more through iron and hears every step)`;
  return `a sculk shrieker shrieked at (${cell.x}, ${cell.y}, ${cell.z}), ${Math.round(distance)} off: ${call}. Until the warnings die down (about ${minutes} min) the body keeps out of the reach of the ${shriekers} shrieker${shriekers === 1 ? "" : "s"} known (${SHRIEKER_REACH} blocks round each): no stand, fight, cooking or meal in it, and mc.goTo into it is refused (pass {city: true} only if your target lies there and there is no other way)`;
}

/**
 * Hears the warnings (the overworld): the shriek's level event within WARN_HEARD_WITHIN, the reply's sound, the darkness;
 * tells each warning once through `report`. Once per bot.
 */
export function watchShriekers(bot: Bot, report: (detail: string) => void): void {
  const book = bookOf(bot);
  if (book.watching) return;
  book.watching = true;
  const client = bot._client as unknown as { on(event: string, f: (packet: never) => void): void; removeListener(event: string, f: (packet: never) => void): void };
  const onEvent = (packet: { effectId: number; location?: P3 }): void => {
    try {
      if (packet.effectId !== SHRIEK_EVENT || !packet.location) return;
      const cell = { x: packet.location.x, y: packet.location.y, z: packet.location.z };
      if (!noteShriek(bot, cell)) return;
      const p = bot.entity.position;
      const now = Date.now();
      const state = warningState(bot, now);
      report(warningText(state.level, cell, Math.hypot(cell.x + 0.5 - p.x, cell.y + 0.5 - p.y, cell.z + 0.5 - p.z), state.minutes, warnedZones(bot, now).length || 1, carefulFrom(bot)));
      (bot.emit as (event: string, data: unknown) => boolean)("shrieker_warning", { cell, level: state.level });
    } catch {
      // a warning misread is no reason to stop listening
    }
  };
  const onSound = (packet: { sound?: { soundId?: number; data?: { soundName?: string } }; soundId?: number }): void => {
    try {
      const name = soundName(bot, packet.sound, packet.soundId);
      if (name && noteReply(bot, name)) (bot.emit as (event: string, data: unknown) => boolean)("shrieker_reply", { sound: name, level: book.warnings.level });
    } catch {
      // as above
    }
  };
  const onEffect = (packet: { entityId: number; effectId: number }): void => {
    if (bot.entity && packet.entityId === bot.entity.id && bot.registry.effectsByName?.Darkness?.id === packet.effectId) book.darkAt = Date.now();
  };
  client.on("world_event", onEvent as never);
  client.on("sound_effect", onSound as never);
  client.on("entity_effect", onEffect as never);
  bot.once("end", () => {
    client.removeListener("world_event", onEvent as never);
    client.removeListener("sound_effect", onSound as never);
    client.removeListener("entity_effect", onEffect as never);
    book.watching = false;
  });
}

// ---- the warden as the client reads it -------------------------------------------------------------------------

/** A warden's pose, anger and last blow at the bot, from what the client holds. */
export function readWarden(bot: Bot, entity: Entity, now = Date.now()): WardenRead {
  const md = (entity as unknown as { metadata?: unknown[] }).metadata ?? [];
  const pose = typeof md[POSE_INDEX] === "number" ? (md[POSE_INDEX] as number) : undefined;
  const anger = typeof md[ANGER_INDEX] === "number" ? (md[ANGER_INDEX] as number) : undefined;
  const hit = recentHits(bot, WARDEN_HIT_MS * 4, now).filter((h) => h.id === entity.id);
  const hitMs = hit.length > 0 ? now - Math.max(...hit.map((h) => h.t)) : Infinity;
  return { pose, anger, hitMs };
}

/** Whether `entity` (a warden) attacks now, as the client reads it. */
export function attacksNow(bot: Bot, entity: Entity | undefined, now = Date.now()): boolean {
  return !!entity && wardenAttacking(readWarden(bot, entity, now));
}

/**
 * A warden the reflexes know within `range` (mobKnown.ts), or null. With one out no warning counts (the game's: none with a
 * warden within 24 every way of the shrieker), and the warden's own answers come first (the quiet way, 15i's flight): the attack drill's second rep, a
 * shriek heard 13 from an angry warden, the leave walked the bot back to it and it died.
 */
export function wardenKnown(bot: Bot, range = QUIET_KNOWN): { id: number; distance: number } | null {
  const w = knownHostiles(bot, range, "warden")[0];
  return w ? { id: w.id, distance: w.distance } : null;
}

/** Whether `p` lies in a shrieker's reach kept out of now. */
export function inWarnedReach(bot: Bot, p: P, now = Date.now()): boolean {
  const zones = warnedZones(bot, now);
  if (zones.length === 0) return false;
  return zones.some((z) => inBall(z, p));
}

/** In a ball zone (as bastion.ts's inZone for these): the way through the air with a height, across without. Pure. */
export function inBall(zone: BastionZone, p: P): boolean {
  const dy = typeof p.y === "number" && zone.ball !== undefined ? p.y - zone.ball : 0;
  return Math.hypot(p.x - zone.x, dy, p.z - zone.z) <= zone.radius;
}
