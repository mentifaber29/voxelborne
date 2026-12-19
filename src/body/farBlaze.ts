// Round 20c (docs/phases/20c.md): z20f-s7's death (main 58b554ce, server 7, 2026-12-04, 195.6 min, "shot by Skeleton" under the
// Wither effect at a Nether fortress, 1 blaze rod, the full kit: a golden helmet, iron chestplate, leggings and boots, a shield in
// the off hand, an iron sword). On the fortress's open bridge (-338.5, 53, 970.3) the bot stood through the model's mc.wait(8000).
// A blaze 23 off and 5 up (-351.1, 57.6, 989.3) fired: its small fireball hit with the shield down and no reaction at all (20 to
// 18.4, alight, 16.8 when the fire went out). 8.6 s later its next burst: the guard saw the fireball only 7.1 off (shield.ts
// incomingProjectile looks within SHOT_RANGE 12; the client gets a small fireball's place only every few ticks, at the blaze's
// distance the first in range comes 6 or 7 ticks before the hit), the shield not up at the hit (17.1 to 15.4), alight again down to
// 11.6. Then a skeleton's arrows and a wither skeleton's blow: the defend cut at 10, the group's flight from one wither skeleton and
// one skeleton 8 off (weight 1.5 of the need 1.5 with the wither on) took two more blows with the shield down and the Wither: dead.
//
// The owner's word (2026-12-04, translated): "far blazes are 'seen': when they shoot fireballs at him they see him too,
// so the shield reflexes should apply there as well"; the reflexes act whatever the model's program is, its waits included; and
// approved: no standing burning in a blaze's sight, and the lone wither skeleton by his rule, not an open flight (loneStriker.ts).
//
// So, the pure halves and the notes here, the knobs of the round (each off is the line, 58b554ce):
// - `known`: a blaze whose small fireball comes at the bot (its course within the hit's 1.5 of the body, shield.ts
//   incomingProjectile's test) is known to the reflexes (mobKnown.ts "shot") at any distance, for SHOT_KNOWN_MS: who shoots at the
//   bot sees it. The fireball's shooter is the spawn packet's (objectData: the owner's entity id, as ownArrows.ts reads an arrow's).
// - `shots`: the guard looks for a small fireball coming at the bot within FAR_SHOT_RANGE (the rim watch's range, 11y) while the
//   bot stands (no walk: a raised shield slows a walk to a fifth, beside a walk the guard's ranges are as before; not in the blaze
//   cage's phase, whose build and farm keep their own rules): from the blaze's own place, its course known from the spawn's motion,
//   a second and more before the hit instead of a third.
// - `cover`: hit by a blaze's fireball (the shield down: a blocked one does not hurt) or burning from it, the bot standing (not
//   walking, within a block for COVER_STOOD_MS), no cage of the blazes about it: out of its sight (reflexes.ts take_cover) instead
//   of the line's rule "with a shield the next burst is the guard's". One that walks is not standing in its line.
//
// Round 20c2 (docs/phases/20c2.md): the owner's word on 20c's questions 1 and 3 (2026-12-04, translated). On 20c's
// drill the fix stood 28 of 30 s on the stand in the far blaze's sight, the shield up for each of its bursts, 0 hits; beside a
// walk the guard looked within 12 as before. Q1: "no, after the first salvo walk on, do not stand and let himself be fired at for
// ever". Q3, the far look while walking: "yes, but only when a fireball would hit him ... when it does not hit him, simply ignore
// it". The knobs of the round (walkOnKnobs; all off is 20c as merged, 9019b433):
// - `afterSalvo`: a blaze's salvo came at the bot (each of its fireballs noted as 20c's `known` notes them) and is over, the bot
//   standing (20c's cover's reading: no walk, still for COVER_STOOD_MS, no cage phase): out of its sight (take_cover's way, as
//   20c's cover after a hit), hit or not. The first salvo is blocked standing as 20c built it; the bot does not stand for the
//   next. A walk goes on as it was (nothing stops it for a blaze's salvo). The blaze's sight is read from its eyes (vanilla's,
//   reflexes.ts BLAZE_EYES), the cover built against them: on the bridge its middle's line met the fortress's fence while its
//   eyes saw the bot and shot.
// - `hitsOnly`: beside a walk the guard looks for a small fireball within FAR_SHOT_RANGE too (the far look), but one beyond the
//   walk's SHOT_RANGE 12 counts only when its way meets the walking body (walkHitTicks: its line and its speed by its age,
//   the game's fireball flight, against the body's box widened as the game's hit test widens it and a margin, moved
//   along the walk), within `leadMs` of the hit (the shield blocks 0.25 s after it is up; checked each fireball's update and
//   each reflex tick). One that misses is ignored: no shield, the walk at its pace. Within 12 the line's test as before (a hit
//   within the lead too): the first check of 19e2's FOOD OUT drill with the walk's test within 12 as well died in 1 of 2 reps
//   among the blazes at hand (not read); the owner's question was the far look's. Not in the blaze cage's phase, not under
//   11y's rim watch (their rules as before).
// - `keepCover`: on 20c2's drill the cover after the salvo was dug back by the cleanup between programs (tidy.ts: the blaze 26
//   off, beyond its 24, and out of sight behind the cover: "safe"), the bot in its sight again. While a blaze that shot at the
//   bot within COVER_KEPT_MS lives within FAR_SHOT_RANGE, the cleanup waits (coverKeptFor).
//
// Round 20c3 (docs/phases/20c3.md): the owner's word on 20c2's questions 2 and 3 (2026-12-05, translated). Q2 (his
// number 99): "it should stay vanilla for the vanilla mode, so only see what a real player could see or hear; presumably when,
// walking, he hears fireballs shot behind him he should turn round and block, but reading every fireball in vanilla from the
// server's data and deciding on that is not vanilla". Q3 (100): yes, 20c's cover after a hit reads the blaze's sight from its
// eyes too. Until this round every small fireball the server tracks (to 64) was read wherever it flew: behind the bot, through
// walls, out of the view (20c's far look 40 standing, 20c2's walk test 40, the line's 12, the blaze noted "shot"). The knobs
// (perceivedShotKnobs; all off is 20c2 as merged, 346432df):
// - `vanilla`: in the vanilla perception profile (perception.ts; the open profile reads as before, and so does the blaze cage's
//   phase, its own rules) a small fireball counts only once the bot perceives it: seen (fireballSeen: its middle in the view's
//   frustum with an open line from the eyes, within the view distance and its draw distance; noted each tick at the tick's end
//   and kept for its flight, a player follows what he saw), or heard (shotHeard: vanilla's level event of a blaze's shot, 1018,
//   played at the blaze's cell at volume 2: heard within 32). Only a seen fireball is read for its way (20c's far look, 20c2's
//   walk test, the line's test) and notes its blaze as one that shoots at the bot (`known`, the salvo). A shot heard out of the
//   view with an open line to its place (mobKnown.ts's rule for a sound) is turned to as a player turns (aim.ts, eased, not a
//   snap) with the shield raised (shield.ts shotComing and faceShot), until its fireball is seen (its way decides then, 20c2's
//   test beside a walk), gone, or its flight's time over. A fireball neither seen nor heard is not read.
// - `coverEyes`: 20c's cover after a blaze's hit (reflexes.ts take_cover "shot at by blaze") reads the blaze's sight from its eyes
//   and builds against them (BLAZE_EYES, as 20c2's salvo cover; its middle's line met the bridge's fence while its eyes saw).
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { TURN_DEG_PER_TICK, aimAt } from "./aim";
import { cagePhase } from "./cagePhase";
import { soundName } from "./hearing";
import { bodyLook, eyePosition, inFrustum, lineOfSight, pointsInSight, viewDistance } from "./sight";
import { isDead } from "./threats";

/**
 * 20c3: the perception profile read when asked, not at load: perception.ts imports observe.ts and through it most of the body
 * (nav.ts, blocks.ts, combat.ts), and shield.ts loads this early; a static import ran edge.ts before fightEdge.ts had its
 * constants ("Cannot access 'PUSH_MOBS_DY' before initialization", as voidDeath.ts's crystal book).
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const perception = (): typeof import("./perception") => require("./perception") as typeof import("./perception");

/** 20c's switches (the server test's arms; all off is the line 58b554ce). */
export const farBlazeKnobs = { known: true, shots: true, cover: true };

/**
 * 20c2's switches (docs/phases/20c2.md; all off is 20c as merged): `afterSalvo` out of a blaze's sight after its salvo, the bot
 * standing; `hitsOnly` beside a walk the far look too, beyond 12 the shield only for a small fireball whose way meets the walking
 * body, `leadMs` before its hit;
 * `keepCover` the cleanup (tidy.ts) does not dig the cover back while the blaze that shot is alive within FAR_SHOT_RANGE.
 */
export const walkOnKnobs = { afterSalvo: true, hitsOnly: true, leadMs: 800, keepCover: true };

/**
 * A blaze that shot at the bot is known this long after: a burst every 8.6 s or so (the game's blaze: 100 ticks' rest,
 * 60 ticks' charge, three shots 6 ticks apart; z20f-s7's two bursts 8.6 s apart), so it stays known between its bursts.
 */
export const SHOT_KNOWN_MS = 10_000;
/** The guard's look for a small fireball while the bot stands (shield.ts RIM_SHOT_RANGE, 11y's: a blaze fires within 48, its fireball spawns at it). */
export const FAR_SHOT_RANGE = 40;
/** A fireball's course this near the body's middle comes at it (shield.ts incomingProjectile's test). */
export const SHOT_MISS = 1.5;
/** Standing: within a block of where it stood this long (a walk's pause between its legs is not a stand). */
export const COVER_STOOD_MS = 1500;
/** Hit this lately by the blaze: the cover; alight from it, this long (reflexes.ts BURNING_SHOT_MS, a small fireball's fire lasts 5 s). */
export const COVER_HIT_MS = 3000;
export const COVER_BURNING_MS = 8000;

interface Salvo {
  /** When its first and its last fireball were noted coming at the bot. */
  first: number;
  last: number;
  /** Its fireballs that came at the bot. */
  fireballs: Set<number>;
  /** 20c2: the bot went out of its sight for it (take_cover) or it is past answering. */
  answered: boolean;
}

interface Book {
  /** Each small fireball's shooter (the spawn packet's objectData), by the fireball's id. */
  owners: Map<number, number>;
  /** When a fireball of each blaze last came at the bot, by the blaze's id. */
  shots: Map<number, number>;
  /** 20c2: each blaze's last salvo at the bot, by the blaze's id. */
  salvos: Map<number, Salvo>;
  /** 20c3: each small fireball's spawn (its place, when), by its id, while it flies. */
  live: Map<number, { x: number; y: number; z: number; t: number }>;
  /** 20c3: when each small fireball was first seen (the vanilla profile's reading), by its id. */
  seen: Map<number, number>;
  /** 20c3: the blazes' shots heard, oldest first. */
  heard: HeardShot[];
}

const books = new WeakMap<Bot, Book>();

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) books.set(bot, (book = { owners: new Map(), shots: new Map(), salvos: new Map(), live: new Map(), seen: new Map(), heard: [] }));
  return book;
}

/** The shooter's id a projectile's spawn packet names (objectData; 0 for none), or undefined. Pure. */
export function ownerOf(packet: { objectData?: unknown }): number | undefined {
  return typeof packet.objectData === "number" && packet.objectData > 0 ? packet.objectData : undefined;
}

/** Keeps each small fireball's shooter from its spawn packet, from now on (once per bot; reflexes.ts installs it). */
export function watchBlazeShots(bot: Bot): void {
  if (books.has(bot)) return;
  const book = bookOf(bot);
  const type = bot.registry?.entitiesByName?.small_fireball?.id;
  const client = bot._client as typeof bot._client | undefined;
  client?.on("spawn_entity", (packet: { entityId: number; type: number; objectData?: unknown; x?: unknown; y?: unknown; z?: unknown }) => {
    if (type === undefined || packet.type !== type) return;
    const owner = ownerOf(packet);
    if (owner !== undefined) book.owners.set(packet.entityId, owner);
    // 20c3: its spawn's place and time, paired with a shot heard there.
    if (typeof packet.x === "number" && typeof packet.y === "number" && typeof packet.z === "number") noteFireballSpawn(book, packet.entityId, { x: packet.x, y: packet.y, z: packet.z });
  });
  // 20c3: a blaze's shot as the client hears it (vanilla's level event, played at the blaze's cell).
  client?.on("world_event", (packet: { effectId?: number; location?: Vec3Like }) => {
    try {
      if (packet.effectId !== BLAZE_SHOOT_EVENT || !packet.location || !noteShotHeard(bot, packet.location)) return;
      (bot.emit as (event: string, data: unknown) => boolean)("blaze_shot_heard", { cell: packet.location });
    } catch {
      // a sound misread is no reason to stop listening
    }
  });
  // 20c3: the same shot as a sound effect (entity.blaze.shoot played at the place: a command's playsound, a server that sends it
  // so; vanilla sends the level event above), at the cell it was played in.
  client?.on("sound_effect", (packet: { sound?: { soundId?: number; data?: { soundName?: string } }; soundId?: number; x?: number; y?: number; z?: number }) => {
    try {
      if (typeof packet.x !== "number" || typeof packet.y !== "number" || typeof packet.z !== "number") return;
      if (soundName(bot, packet.sound as never, packet.soundId)?.replace(/^minecraft:/, "") !== BLAZE_SHOOT_SOUND) return;
      const cell = { x: Math.floor(packet.x / 8), y: Math.floor(packet.y / 8), z: Math.floor(packet.z / 8) };
      if (!noteShotHeard(bot, cell)) return;
      (bot.emit as (event: string, data: unknown) => boolean)("blaze_shot_heard", { cell });
    } catch {
      // a sound misread is no reason to stop listening
    }
  });
  // 20c3: each tick, at its end (the looks of the tick set: the pathfinder's, an aim's step), the small fireballs in the view noted
  // as seen, in the vanilla profile.
  bot.on("physicsTick", () => {
    if (book.live.size === 0 || !perceivedOnly(bot)) return;
    queueMicrotask(() => {
      for (const id of book.live.keys()) {
        const e = bot.entities?.[id];
        if (e && !book.seen.has(id)) fireballSeen(bot, e);
      }
    });
  });
  bot.on("entityGone", (entity: Entity) => {
    book.owners.delete(entity.id);
    book.live.delete(entity.id);
    book.seen.delete(entity.id);
  });
}

/** The entity that shot this small fireball, when its spawn was seen; else undefined. */
export function fireballShooter(bot: Bot, fireball: { id: number }): Entity | undefined {
  const owner = books.get(bot)?.owners.get(fireball.id);
  return owner === undefined ? undefined : bot.entities[owner];
}

/** Notes that this small fireball comes at the bot now: its shooter, when a blaze, has shot at it (`known`). */
export function noteShotAt(bot: Bot, fireball: { id: number }, now = Date.now()): void {
  const shooter = fireballShooter(bot, fireball);
  if (shooter?.name !== "blaze") return;
  const book = bookOf(bot);
  book.shots.set(shooter.id, now);
  // 20c2: its salvo: a new one after SALVO_GAP_MS without a fireball at the bot.
  const salvo = book.salvos.get(shooter.id);
  if (!salvo || now - salvo.last > SALVO_GAP_MS) book.salvos.set(shooter.id, { first: now, last: now, fireballs: new Set([fireball.id]), answered: false });
  else {
    salvo.last = now;
    salvo.fireballs.add(fireball.id);
  }
}

/** Whether a fireball of this blaze came at the bot within `within` ms (the knob `known` on). */
export function blazeShotAtBot(bot: Bot, blazeId: number, now = Date.now(), within = SHOT_KNOWN_MS): boolean {
  if (!farBlazeKnobs.known) return false;
  const t = books.get(bot)?.shots.get(blazeId);
  return t !== undefined && now - t <= within;
}

/** What is remembered of the blazes' shots forgotten (tests; a death). The fireballs' shooters stay (they come with their spawns). */
export function forgetBlazeShots(bot: Bot): void {
  books.get(bot)?.shots.clear();
  books.get(bot)?.salvos.clear();
  // 20c3: the shots heard (the fireballs seen stay with their flights).
  books.get(bot)?.heard.splice(0);
}

/** Whether a projectile at `toBot` (the body's middle less its place) moving `v` comes at the body: on its way to it, its course within `miss`. Pure. */
export function comesAt(toBot: { x: number; y: number; z: number }, v: { x: number; y: number; z: number }, miss = SHOT_MISS): boolean {
  const speed = Math.hypot(v.x, v.y, v.z);
  if (speed < 0.05) return false;
  const along = (toBot.x * v.x + toBot.y * v.y + toBot.z * v.z) / speed;
  if (along <= 0) return false;
  const distance = Math.hypot(toBot.x, toBot.y, toBot.z);
  return Math.sqrt(Math.max(0, distance * distance - along * along)) <= miss;
}

/** A walk under way (ghastDodge.ts walkingNow's reading: the pathfinder moving or a movement key held; no keys read: none held). */
export function walkingNow(bot: Bot): boolean {
  const c = bot.controlState as Partial<Bot["controlState"]> | undefined;
  return !!(bot as { pathfinder?: { isMoving(): boolean } }).pathfinder?.isMoving() || !!(c && (c.forward || c.back || c.left || c.right));
}

/** The bot stands for the guard's far look (`shots`): no walk under way, not in the blaze cage's phase (cagePhase.ts). */
export function standsForShots(bot: Bot): boolean {
  return !walkingNow(bot) && cagePhase(bot) === null;
}

/**
 * The guard's range for a small fireball (pure): the rim watch's (11y) or, with `shots` on and the bot standing (standsForShots),
 * FAR_SHOT_RANGE; else `near` (shield.ts SHOT_RANGE).
 */
export function smallFireballRange(rim: boolean, standing: boolean, near: number): number {
  return rim || (farBlazeKnobs.shots && standing) ? FAR_SHOT_RANGE : near;
}

export interface CoverRead {
  /** The last hit's shooter is a blaze, and how long ago it hit (ms). */
  hitByBlaze: boolean;
  sinceHitMs: number;
  /** Alight now. */
  burning: boolean;
  /** A walk under way now (walkingNow). */
  walking: boolean;
  /** How long the bot has stood within a block of where it stands (the reflexes' trail: ms since its last point). */
  stoodMs: number;
  /** The blaze cage's phase is on (cagePhase.ts: its skill builds or farms; the owner's exception holds there). */
  cage: boolean;
}

/**
 * 20c, `cover` (pure): hit by a blaze's fireball within COVER_HIT_MS, or alight within COVER_BURNING_MS of it, the bot standing
 * (not walking, still for COVER_STOOD_MS) and not in the blaze cage's phase: the line's "with a shield the next burst is the
 * guard's" no longer holds the bot in the blaze's line; out of its sight (take_cover's other conditions as before: in its sight,
 * beyond the defend's reach, no second shooter in sight, not in a walled stand).
 */
export function coverFromBlaze(r: CoverRead): boolean {
  if (!farBlazeKnobs.cover || !r.hitByBlaze || r.walking || r.cage || r.stoodMs < COVER_STOOD_MS) return false;
  return r.sinceHitMs <= COVER_HIT_MS || (r.burning && r.sinceHitMs <= COVER_BURNING_MS);
}

// ---- 20c2: walk on after the first salvo (`afterSalvo`) ------------------------------------------------------------------

/** A blaze's fireballs at the bot this far apart begin a new salvo (vanilla's burst: three 6 ticks apart, the next 160 ticks on). */
export const SALVO_GAP_MS = 2000;
/** Its salvo is over when none of its fireballs came at the bot for this long (each is noted while it flies, 0.3 s apart). */
export const SALVO_QUIET_MS = 700;
/** A salvo over this long ago is no reason to move any more (its next comes some 8.6 s after: read again then). */
export const SALVO_COVER_MS = 5000;

/** The latest salvo of a blaze at the bot that is not answered: the blaze, how long since its last fireball came, how many came. */
export function salvoAtBot(bot: Bot, now = Date.now()): { id: number; sinceMs: number; fireballs: number } | null {
  let best: { id: number; sinceMs: number; fireballs: number } | null = null;
  for (const [id, salvo] of books.get(bot)?.salvos ?? []) {
    if (salvo.answered) continue;
    const sinceMs = now - salvo.last;
    if (!best || sinceMs < best.sinceMs) best = { id, sinceMs, fireballs: salvo.fireballs.size };
  }
  return best;
}

/** 20c2, `keepCover`: a blaze's shot at the bot this recent keeps the cover against it (its bursts come 8.6 s apart while it sees the bot). */
export const COVER_KEPT_MS = 60_000;

/**
 * 20c2, `keepCover`: why the cleanup waits: a blaze that shot at the bot within COVER_KEPT_MS is alive within FAR_SHOT_RANGE
 * (out of sight behind the cover it is no less there); null when none is (or the knob is off).
 */
export function coverKeptFor(bot: Bot, now = Date.now()): string | null {
  if (!walkOnKnobs.keepCover || !bot.entity?.position) return null;
  for (const [id, t] of books.get(bot)?.shots ?? []) {
    if (now - t > COVER_KEPT_MS) continue;
    const blaze = bot.entities[id];
    if (!blaze?.position || blaze.name !== "blaze" || (blaze as { isValid?: boolean }).isValid === false) continue;
    const d = blaze.position.distanceTo(bot.entity.position);
    if (d <= FAR_SHOT_RANGE) return `a blaze that shot at it ${Math.round(d)} blocks away`;
  }
  return null;
}

/** The blaze's last salvo answered (the bot out of its sight for it): not read again; its next salvo is a new one. */
export function answerSalvo(bot: Bot, id: number): void {
  const salvo = books.get(bot)?.salvos.get(id);
  if (salvo) salvo.answered = true;
}

export interface SalvoRead {
  /** Since the salvo's last fireball came at the bot (ms). */
  sinceSalvoMs: number;
  /** A shot coming at the bot now (the shield's: a projectile, a bow drawn, a burst due). */
  shotComing: boolean;
  /** A walk under way now (walkingNow). */
  walking: boolean;
  /** How long the bot has stood within a block of where it stands (the reflexes' trail). */
  stoodMs: number;
  /** The blaze cage's phase is on (its own rules). */
  cage: boolean;
}

/**
 * 20c2, `afterSalvo` (pure): a blaze's salvo at the bot is over (SALVO_QUIET_MS without a fireball of it, nothing coming now)
 * within SALVO_COVER_MS, the bot standing (20c's cover's reading: no walk, still for COVER_STOOD_MS, no cage phase): out of its
 * sight before its next salvo, hit or not (20c's cover only after a hit or a fire).
 */
export function coverAfterSalvo(r: SalvoRead): boolean {
  if (!walkOnKnobs.afterSalvo || r.shotComing || r.walking || r.cage || r.stoodMs < COVER_STOOD_MS) return false;
  return r.sinceSalvoMs >= SALVO_QUIET_MS && r.sinceSalvoMs <= SALVO_COVER_MS;
}

// ---- 20c2: beside a walk the shield only for a fireball that would hit (`hitsOnly`) ----------------------------------------

/**
 * A small fireball's speed (blocks a tick) `age` ticks after its spawn. The game's fireball (1.21.11): spawned at
 * 0.1 along its way (its acceleration), each tick moved by its speed, then (speed + 0.1) * 0.95 (the inertia): 1.9 - 1.8 * 0.95^n.
 * Its way is straight. (20c's drill: 23 blocks in 1.25 to 1.35 s, the model's 26 ticks.)
 */
export function fireballSpeed(age: number): number {
  return 1.9 - 1.8 * Math.pow(0.95, Math.max(0, age));
}

/** Its way from the spawn after `age` ticks: the speeds before summed, 1.9 n - 36 (1 - 0.95^n). */
export function fireballWay(age: number): number {
  const n = Math.max(0, age);
  return 1.9 * n - 36 * (1 - Math.pow(0.95, n));
}

/** The age (ticks) at which its way from the spawn is `way` (fireballWay's inverse). */
export function ageAtWay(way: number): number {
  if (way <= 0) return 0;
  let lo = 0;
  let hi = 400;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (fireballWay(mid) < way) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** The age (ticks) at which its speed is `speed` (fireballSpeed's inverse; 0 at or under the spawn's 0.1). */
export function ageAtSpeed(speed: number): number {
  if (speed <= 0.1) return 0;
  if (speed >= 1.899) return 200;
  return Math.log((1.9 - speed) / 1.8) / Math.log(0.95);
}

/** The game's widening of the body's box in a projectile's hit test: 0.3. */
export const HIT_INFLATE = 0.3;
/** 20c2: the body's box widened by this more for the guess (the walk's turns, the place's lag). */
export const WALK_HIT_MARGIN = 0.3;
/** 20c2: the body's place along its walk taken this many ticks either way of the fireball's tick (its timing's error). */
export const WALK_HIT_SLACK = 3;
/** A player's half width and height. */
const BODY_HALF = 0.3;
const BODY_HEIGHT = 1.8;

/** A small fireball now: where it is (its place brought on to now), its way (a unit vector), its age (ticks since its spawn). */
export interface WalkShot {
  at: Vec3Like;
  dir: Vec3Like;
  age: number;
}

/** The walking body now: its feet and its pace across (blocks a tick). */
export interface Walker {
  feet: Vec3Like;
  vx: number;
  vz: number;
}

/** Whether the segment a..b meets the box lo..hi (the slab test). Pure. */
export function segmentMeetsBox(a: Vec3Like, b: Vec3Like, lo: Vec3Like, hi: Vec3Like): boolean {
  let t0 = 0;
  let t1 = 1;
  for (const k of ["x", "y", "z"] as const) {
    const d = b[k] - a[k];
    if (Math.abs(d) < 1e-9) {
      if (a[k] < lo[k] || a[k] > hi[k]) return false;
      continue;
    }
    let u0 = (lo[k] - a[k]) / d;
    let u1 = (hi[k] - a[k]) / d;
    if (u0 > u1) [u0, u1] = [u1, u0];
    t0 = Math.max(t0, u0);
    t1 = Math.min(t1, u1);
    if (t0 > t1) return false;
  }
  return true;
}

/**
 * 20c2 (pure): in how many ticks the small fireball's way meets the walking body, or null when it misses: tick by tick its move
 * (the segment vanilla tests a hit along) against the body's box at that tick, widened by HIT_INFLATE and `margin`, spanning its
 * places `slack` ticks either way along the walk; done when it is 3 past the body.
 */
export function walkHitTicks(shot: WalkShot, walker: Walker, margin = WALK_HIT_MARGIN, slack = WALK_HIT_SLACK, maxTicks = 80): number | null {
  const half = BODY_HALF + HIT_INFLATE + margin;
  const base = fireballWay(shot.age);
  const { at, dir } = shot;
  const { feet, vx, vz } = walker;
  const lowY = feet.y - HIT_INFLATE - margin;
  const highY = feet.y + BODY_HEIGHT + HIT_INFLATE + margin;
  for (let k = 0; k < maxTicks; k++) {
    const s0 = fireballWay(shot.age + k) - base;
    const s1 = fireballWay(shot.age + k + 1) - base;
    const a = { x: at.x + dir.x * s0, y: at.y + dir.y * s0, z: at.z + dir.z * s0 };
    const b = { x: at.x + dir.x * s1, y: at.y + dir.y * s1, z: at.z + dir.z * s1 };
    const x0 = feet.x + vx * (k - slack);
    const x1 = feet.x + vx * (k + 1 + slack);
    const z0 = feet.z + vz * (k - slack);
    const z1 = feet.z + vz * (k + 1 + slack);
    if (segmentMeetsBox(a, b, { x: Math.min(x0, x1) - half, y: lowY, z: Math.min(z0, z1) - half }, { x: Math.max(x0, x1) + half, y: highY, z: Math.max(z0, z1) + half })) return k;
    // Past the body by 3 along its way: it missed.
    const cx = feet.x + vx * k;
    const cz = feet.z + vz * k;
    if ((b.x - cx) * dir.x + (b.y - (feet.y + BODY_HEIGHT / 2)) * dir.y + (b.z - cz) * dir.z > 3) break;
  }
  return null;
}

/** 20c2 (pure): whether a fireball meeting the walking body in `ticks` raises the shield now (`hitsOnly`'s lead). */
export function raiseForWalkHit(ticks: number | null, leadMs = walkOnKnobs.leadMs): boolean {
  return ticks !== null && ticks * 50 <= leadMs;
}

/**
 * 20c2: the walking body for `hitsOnly`'s reading, or null where the guard reads as before: the knob off, 11y's rim watch on
 * (`rim`), no walk under way, the blaze cage's phase.
 */
export function walkerOf(bot: Bot, rim: boolean): Walker | null {
  if (!walkOnKnobs.hitsOnly || rim || !walkingNow(bot) || cagePhase(bot) !== null) return null;
  const e = bot.entity;
  if (!e?.position) return null;
  const v = (e.velocity ?? { x: 0, z: 0 }) as { x: number; z: number };
  return { feet: { x: e.position.x, y: e.position.y, z: e.position.z }, vx: Number.isFinite(v.x) ? v.x : 0, vz: Number.isFinite(v.z) ? v.z : 0 };
}

// ---- 20c3: in the vanilla perception a small fireball counts when seen or heard (`vanilla`), the cover's eyes (`coverEyes`) ---

/**
 * 20c3's switches (docs/phases/20c3.md; all off is 20c2 as merged, 346432df): `vanilla` in the vanilla perception profile a small
 * fireball counts only once seen, or its shot heard (fireballPerceived, shotHeard); `coverEyes` 20c's cover after a blaze's hit
 * reads the blaze's sight from its eyes and builds against them (reflexes.ts BLAZE_EYES), as 20c2's cover after a salvo.
 */
export const perceivedShotKnobs = { vanilla: true, coverEyes: true };

/** The game's level event of a blaze's shot: the client plays entity.blaze.shoot at its cell. */
export const BLAZE_SHOOT_EVENT = 1018;
/** The sound itself, heard the same when it comes as a sound effect (a command's playsound; vanilla sends the level event). */
export const BLAZE_SHOOT_SOUND = "entity.blaze.shoot";
/** The client plays it at volume 2: heard within 2 x 16 (a sound carries 16 times its volume above 1, hearing.ts). */
export const SHOT_HEARD_RANGE = 32;
/** A small fireball is drawn within this (the game's fireball: 4 x its box's 0.3125 x 64). */
export const FIREBALL_SEEN_WITHIN = 80;
/** A heard shot's fireball: spawned this near the sound's place (the blaze's cell; it spawns at the blaze's middle and 0.5 up)... */
export const HEARD_PAIR_NEAR = 2.5;
/** ...and this near in time (the sound goes out in the blaze's tick, the spawn with the tracker's update). */
export const HEARD_PAIR_MS = 600;
/** A heard shot is answered for its fireball's flight from the sound's place (fireballWay) and this more. */
export const HEARD_SLACK_MS = 400;
/** The blaze that shot: within this of the sound's place (mobKnown.ts HEARD_NEAR). */
const HEARD_BLAZE_NEAR = 3;
/** A blaze's eyes over its feet (vanilla's 1.53: it shoots with its eyes' line to the target; reflexes.ts BLAZE_EYES). */
const BLAZE_EYE_HEIGHT = 1.53;

interface HeardShot {
  t: number;
  /** The sound's place: the middle of the blaze's cell, and the cell. */
  point: Vec3Like;
  cell: Vec3Like;
  /** From the eyes when heard. */
  distance: number;
  /** Out of the view's frustum when heard (a shot heard behind or aside; one in view is seen with its fireball). */
  outOfView: boolean;
  /** Its fireball, paired by place and time, once known. */
  fireball?: number;
  closed: boolean;
}

function apart(a: Vec3Like, b: Vec3Like): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/**
 * 20c3: whether the bot reads small fireballs by its perception: the vanilla profile with the knob on, not in the blaze cage's
 * phase (cagePhase.ts: its build and farm keep their own rules and reads, as 20c's and 20c2's knobs leave them).
 */
export function perceivedOnly(bot: Bot): boolean {
  return perceivedShotKnobs.vanilla && perception().perceptionOf(bot).mode === "vanilla" && cagePhase(bot) === null;
}

/**
 * 20c3: whether the small fireball is in the view now: its middle in the view's frustum (sight.ts inFrustum, the body's look) with
 * an open line from the eyes, within the view distance and its own draw distance (FIREBALL_SEEN_WITHIN).
 */
export function fireballInView(bot: Bot, e: Entity): boolean {
  if (!e.position || !bot.entity) return false;
  const eye = eyePosition(bot);
  const at = e.position.offset(0, (e.height ?? 0.3125) / 2, 0);
  if (eye.distanceTo(at) > Math.min(viewDistance(bot), FIREBALL_SEEN_WITHIN)) return false;
  return inFrustum(eye, bodyLook(bot), at) && lineOfSight(bot, eye, at);
}

/** 20c3: whether the small fireball has been seen in its flight: noted the first time it is in the view, kept after (a player follows it). */
export function fireballSeen(bot: Bot, e: Entity, now = Date.now()): boolean {
  const book = bookOf(bot);
  if (book.seen.has(e.id)) return true;
  if (!fireballInView(bot, e)) return false;
  book.seen.set(e.id, now);
  // Its shot heard: the sight reads its way from now on.
  for (const h of book.heard) if (h.fireball === e.id) h.closed = true;
  return true;
}

/**
 * 20c3: whether a small fireball counts for the bot's reads (its way, its blaze noted): always outside the vanilla profile (and with
 * the knob off, in the cage's phase), as before; in it only once seen (fireballSeen). Its shot heard is shotHeard's.
 */
export function fireballPerceived(bot: Bot, e: Entity, now = Date.now()): boolean {
  return !perceivedOnly(bot) || fireballSeen(bot, e, now);
}

/** A small fireball's spawn noted (its place, when), and paired with a shot heard there just before. */
function noteFireballSpawn(book: Book, id: number, at: Vec3Like, now = Date.now()): void {
  book.live.set(id, { x: at.x, y: at.y, z: at.z, t: now });
  if (book.live.size > 64) for (const [k, v] of book.live) if (now - v.t > 10_000) book.live.delete(k);
  for (let i = book.heard.length - 1; i >= 0; i--) {
    const h = book.heard[i];
    if (h.fireball !== undefined || h.closed || now - h.t > HEARD_PAIR_MS || apart(h.point, at) > HEARD_PAIR_NEAR) continue;
    h.fireball = id;
    return;
  }
}

/**
 * 20c3: a blaze's shot heard at `cell` (the level event's place) noted, when within SHOT_HEARD_RANGE of the eyes (else not heard:
 * false); paired with its fireball when that spawned first.
 */
export function noteShotHeard(bot: Bot, cell: Vec3Like, now = Date.now()): boolean {
  if (!bot.entity?.position) return false;
  const point = { x: cell.x + 0.5, y: cell.y + 0.5, z: cell.z + 0.5 };
  const eye = eyePosition(bot);
  const distance = apart(eye, point);
  if (distance > SHOT_HEARD_RANGE) return false;
  const book = bookOf(bot);
  const shot: HeardShot = { t: now, point, cell: { x: cell.x, y: cell.y, z: cell.z }, distance, outOfView: !inFrustum(eye, bodyLook(bot), point), closed: false };
  for (const [id, f] of book.live) {
    if (Math.abs(now - f.t) > HEARD_PAIR_MS || apart(f, point) > HEARD_PAIR_NEAR || book.heard.some((h) => h.fireball === id)) continue;
    shot.fireball = id;
    break;
  }
  book.heard.push(shot);
  while (book.heard.length > 0 && (book.heard.length > 12 || now - book.heard[0].t > 10_000)) book.heard.shift();
  return true;
}

/** 20c3: a blaze's shot heard and answered now: the blaze, the sound's place to turn to, when it came, how far. */
export interface ShotHeard {
  blaze: Entity;
  point: Vec3;
  t: number;
  distance: number;
}

/**
 * Whether an open line runs from the eyes to the blaze that shot: to its eyes (it shot along its eyes' line to the bot), or to a
 * point of its body (sight.ts pointsInSight, as mobKnown.ts's heard). The cell's middle under it is not asked: on 20c's bridge its
 * line met the fortress's fence while the blaze's eyes saw the bot and its fireball came through (the probe's far stand).
 */
function blazeInLine(bot: Bot, eye: Vec3, blaze: Entity): boolean {
  if (lineOfSight(bot, eye, blaze.position.offset(0, BLAZE_EYE_HEIGHT, 0))) return true;
  return pointsInSight(bot, blaze.position, blaze.height ?? 1.8, eye, SHOT_HEARD_RANGE + HEARD_BLAZE_NEAR);
}

/** The living blaze nearest the sound's place, within HEARD_BLAZE_NEAR; else undefined. */
function blazeAt(bot: Bot, point: Vec3Like): Entity | undefined {
  let best: Entity | undefined;
  let bestDistance = HEARD_BLAZE_NEAR;
  for (const e of Object.values(bot.entities ?? {})) {
    if (e.name !== "blaze" || !e.position || isDead(bot, e) || (e as { isValid?: boolean }).isValid === false) continue;
    const d = apart(e.position, point);
    if (d <= bestDistance) {
      best = e;
      bestDistance = d;
    }
  }
  return best;
}

/**
 * 20c3 (`vanilla`): the latest blaze's shot heard that is still answered: in the vanilla profile (perceivedOnly), heard out of the
 * view, an open line from the eyes to the blaze that shot (blazeInLine; a shot behind a wall is not answered, mobKnown.ts's rule
 * for a sound: its fireball meets the wall), its fireball not seen
 * yet (then its way is the sight's) nor gone, within its flight's time from the sound's place (fireballWay) and HEARD_SLACK_MS,
 * the blaze that shot within HEARD_BLAZE_NEAR of it. Else null.
 */
export function shotHeard(bot: Bot, now = Date.now()): ShotHeard | null {
  if (!perceivedOnly(bot) || !bot.entity?.position) return null;
  const book = books.get(bot);
  if (!book || book.heard.length === 0) return null;
  const eye = eyePosition(bot);
  for (let i = book.heard.length - 1; i >= 0; i--) {
    const h = book.heard[i];
    if (h.closed) continue;
    if (now - h.t > ageAtWay(h.distance) * 50 + HEARD_SLACK_MS) {
      h.closed = true;
      continue;
    }
    if (h.fireball !== undefined) {
      const f = bot.entities[h.fireball];
      if (!f || fireballSeen(bot, f, now)) {
        h.closed = true;
        continue;
      }
    }
    if (!h.outOfView) continue;
    const blaze = blazeAt(bot, h.point);
    if (!blaze || !blazeInLine(bot, eye, blaze)) continue;
    return { blaze, point: new Vec3(h.point.x, h.point.y, h.point.z), t: h.t, distance: h.distance };
  }
  return null;
}

/** 20c3: the shot heard answered now when this blaze shot it (shotHeard), else null. */
export function shotHeardFrom(bot: Bot, id: number, now = Date.now()): ShotHeard | null {
  const heard = shotHeard(bot, now);
  return heard && heard.blaze.id === id ? heard : null;
}

const turns = new WeakMap<Bot, { t: number; done: boolean; promise: Promise<unknown> }>();

/**
 * 20c3: the look turned toward a heard shot's place as a player turns it (aim.ts: eased, at most TURN_DEG_PER_TICK a tick, the
 * sent looks a tick apart), not snapped; one turn at a time per shot, again while it is answered and the turn has ended.
 * 20c4 (shotSight.ts): an arrow's, a ghast's or the dragon's shot heard is turned to the same.
 * 30f (docs/phases/30f.md): `keep`, the ticks its last look is set again (aim.ts AimOptions.keep); 0 for every turn but the one
 * beside a wedged walk (reflexes.ts turnToBigShot).
 */
export function turnToShotHeard(bot: Bot, heard: Pick<ShotHeard, "t" | "point">, keep = 0): Promise<unknown> {
  const turn = turns.get(bot);
  if (turn && turn.t === heard.t && !turn.done) return turn.promise;
  const next: { t: number; done: boolean; promise: Promise<unknown> } = { t: heard.t, done: false, promise: Promise.resolve() };
  next.promise = aimAt(bot, heard.point, { perTick: TURN_DEG_PER_TICK, settle: 0, ease: true, keep })
    .catch(() => 0)
    .finally(() => {
      next.done = true;
    });
  turns.set(bot, next);
  return next.promise;
}
