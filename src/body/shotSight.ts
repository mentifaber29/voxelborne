// Round 20c4 (docs/phases/20c4.md): the owner's word on 20c3's question 1 (2026-12-05, translated by the
// coordinator): "About the projectiles: make sure the behaviour of now stays possible in open, and in vanilla only on sight, as
// with the fireballs." With his rule of question 99 (2026-12-05): in the vanilla profile the bot reacts only to what a
// real player could see or hear; a shot heard behind while walking: turn and block; reading every projectile from the server's
// data is not vanilla. 20c3 (farBlaze.ts perceivedShotKnobs) made the blaze's small fireball so and left the rest as it was: the
// guard (shield.ts incomingProjectile) read arrows, spectral arrows and tridents within 12 wherever they flew, behind the bot and
// through walls; a bow's draw (drawingAt), a blaze's charge (burstDue) and a ghast's charge (blastFloor.ts ghastShots, jumps.ts)
// were read with a line of sight but no view; the cleanup's wait (tidy.ts FLYING) and the lava bridge's (lavaBridge.ts
// firedAtBot) read every projectile within 32; the ghasts' fireballs (blastFloor.ts ghastShots, ghastHitBack.ts
// fireballComingAt, the guard's walk test, the break-off's near fireball, reflexes.ts onSpawn) and the dragon's (fireball.ts
// fireballComing) wherever they flew, to 64.
//
// So, in the vanilla perception profile only (perception.ts; the open profile reads as before) and not in the blaze cage's phase
// (cagePhase.ts: its build and farm keep their own rules, as 20c3 left them), behind shotSightKnobs (each off: 20c3 as merged):
// - `arrows`: an arrow, a spectral arrow or a trident counts for the guard only once it is seen (projectileSeen: its middle in the
//   view's frustum from the body's look, an open line from the eyes, within the view distance and its draw distance; noted at
//   its spawn, at each physics tick's end and at each read, and kept for its flight: a player follows what he saw), or its shot
//   is heard (the sound the client gets: entity.skeleton.shoot for the skeleton kind, item.crossbow.shoot for a pillager's or a
//   piglin's crossbow, entity.drowned.shoot for a drowned's trident, each sent within 16 at volume 1): out of the view, with an
//   open line to its shooter (a shot behind a full wall is not answered, 20c3's question 3 as built), it is answered as 20c3's
//   blaze's shot is (shield.ts shotComing with the bursts, faceShot: a player's eased turn toward the sound, the shield up)
//   until its arrow is seen, gone, or its flight's time over.
// - `draws`: a bow drawn, a crossbow charged, a blaze's charge (its flame-up) and a ghast's charge count only from a shooter in the
//   view (sight.ts entityInView), or seen there within SEEN_KEPT_MS (mobKnown.ts's KEPT_MS: a glance away does not take from a
//   player what he just saw).
// - `ghasts`: a ghast's fireball counts only once seen, or its shot heard (vanilla's level event 1016, sent within 64 and played
//   at volume 10: heard wherever it comes): out of the view, with an open line to the ghast, the body turns toward the sound
//   (reflexes.ts, 20c3's turn; no shield: 16q's rule) where nothing else holds the head and no walk goes on (8w: beside a walk
//   the walk goes on), so its fireball comes into the view and the ghasts' reads answer it as before.
// - `dragon`: the dragon's fireball the same (its shot's level event 1017, sent within 64).
// - `turnBeside` (docs/phases/20c4.md section 6: two of the ghasts' drills died on the first cut): the turn toward a ghast's or
//   the dragon's shot heard is made beside the reflexes' own meal, a quiet chore (its hand free, no window open) and the guard's
//   shield up, as a player turns while he eats, at his chore or behind his shield (rim16q's pin: a meal on the rim, the fireball
//   unseen till it burst at the bot, 2 of 2 into the lava; ghastDeadEnd9t's turns: early_gear's crafts under the shots, 2 of 2
//   dead); and such a shot is answered where its own line is open, from the shooter's eyes to the bot's eyes or middle through
//   lava (vanilla's ghast shoots only with a line from its eyes to the player's, its fluids not counted), though the shooter's
//   body hides from the bot's eyes (the pin's ghast in the lava sea 11 below the rim: its fireball came out of the lava into the
//   view at 24, every line from the eyes through the lava). A quiet chore that keeps the head from a ghast's shot heard (its hand,
//   its window, or its own looks after the turn) gives way where the line's gave way to the seen fireball, the shot turned to
//   again (reflexes.ts choreUnderHeardGhast; ghastPier13z's pier, z13j-s1's place), and a program standing
//   that steers the head (mc.pearlHunt's look round: rim16q's walk, thrown off the rim) is cut for the turn, not a declared
//   mc.wait (the line's hit back cut it at the fireball's spawn). Off: the first cut.
// - `coverWalk` (section 6): take_cover's walk out of a shooter's sight is not held for an arrow's shot heard only (no arrow seen
//   coming, no bow drawn in the view): the shield up at the sound slowed it to a fifth and the turn steered it back toward the
//   shot (skeletonReach9z's bridge: out of the skeleton's sight in take_cover's time 1 of 3 on the first cut against 2 of 2 on
//   the line); its arrow once seen and a bow drawn in the view as the line. Off: the first cut.
// - `waits`: the cleanup's and the lava bridge's waits take a projectile in flight only once seen (a wither skull, a shulker's
//   bullet too), and a shot heard and still answered.
// - `raiseAtSound`, `raiseAtBlazeSound` (the coordinator's note of 2026-12-05, 20c3's question 2 by the owner's
//   default: both answers measured, the arm with fewer hits, on equal hits the faster walk): on, a shot heard raises the shield
//   as the turn toward it begins (arm A, 20c3 as built); off, the turn only, the shield up once the projectile is seen and would
//   hit (arm B: the line's test within 12, 20c2's walk test for a small fireball beside a walk). Measured on walks with the
//   shooter behind (docs/phases/20c4.md section 5): an arrow's shot arm A (5 hits after a shot heard against 10: an arrow from
//   10 comes in a third of a second, the shield needs a quarter to block), a blaze's arm B (1 hit against 4, the walk 4.75
//   blocks a second against 4.43, the shield up 5.1 s a minute against 10.3: its fireball comes in a second or two, seen in
//   time).
// Round 20c5 (docs/phases/20c5.md): the owner's answer to 20c4's question 5 (2026-12-05, his question 200, translated by
// the coordinator): "No. Programs that steer the head (pearlHunt) are no longer cut at a ghast's shot heard; the look round stops
// for a moment, then the hunt goes on." So `lookPause` (off: 20c4 as merged, the program's cut): a program standing is not cut for
// the turn toward a ghast's or the dragon's shot heard; the turn is made inside it, as beside a declared mc.wait, and a look round
// under way (frontSight.ts sweepHorizon: mc.pearlHunt's) holds while that turn is under way and after it while its shot is still
// answered (its fireball not seen yet, its flight's time not over: bigShotHeard), at most LOOK_HOLD_MS, then goes on (the step
// the turn took made again). The fireball once seen is read as before (16q's hit back beside a program standing, the line's).
// Its follow-up (the review tree's rim16q walk thrown off twice of 8, both by a held shot's fireball seen 40 off and hit back):
// `heldWalk`, such a fireball seen HELD_WALK_S or more before its burst is answered as the line answered it, between programs.
// This file reads only: sight.ts for the view, farBlaze.ts for the fireball's flight and 20c3's small fireball; the readers call it.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { cagePhase } from "./cagePhase";
import { ageAtWay, fireballPerceived } from "./farBlaze";
import { soundName } from "./hearing";
import { withParched } from "./parched";
import { bodyLook, entityInView, eyePosition, inFrustum, lineOfSight, pointsInSight, viewDistance } from "./sight";
import { isDead } from "./threats";

/**
 * 20c4: the perception profile read when asked (as farBlaze.ts reads it: perception.ts imports observe.ts and through it most of
 * the body, and shield.ts loads this early).
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const perception = (): typeof import("./perception") => require("./perception") as typeof import("./perception");

/**
 * 20c4's switches (docs/phases/20c4.md; all off but the two `raise...` on is 20c3 as merged, 3142c453); 20c5's `lookPause`
 * (docs/phases/20c5.md; off: 20c4 as merged, c6361645), `heldWalk` and `unseenInView` (its follow-up; off: 6c7f9700; heldShotWalks,
 * bigShotHeardUnseen).
 */
export const shotSightKnobs = { arrows: true, draws: true, ghasts: true, dragon: true, waits: true, raiseAtSound: true, raiseAtBlazeSound: false, turnBeside: true, coverWalk: true, lookPause: true, heldWalk: true, unseenInView: true };

/** What a projectile is to the reads: an arrow's kind (the guard's), a ghast's fireball, the dragon's, another (the waits' only). */
export type ShotFamily = "arrow" | "ghast" | "dragon" | "other";

const FAMILY: Readonly<Record<string, ShotFamily>> = { arrow: "arrow", spectral_arrow: "arrow", trident: "arrow", fireball: "ghast", dragon_fireball: "dragon", wither_skull: "other", shulker_bullet: "other" };

/**
 * How far the client draws each (the game's render distance for an entity, at the default entity distance): an arrow's or a trident's box
 * (0.5) times 10 times 64; a hurting projectile's box times 4 times 64 (a ghast's and the dragon's fireball 1, a wither skull
 * 0.3125); a shulker's bullet its box (0.3125) times 64. The view distance caps them all.
 */
export const DRAWN_WITHIN: Readonly<Record<string, number>> = { arrow: 320, spectral_arrow: 320, trident: 320, fireball: 256, dragon_fireball: 256, wither_skull: 80, shulker_bullet: 20 };

/** A shooter seen in the view this lately still counts for its draw (mobKnown.ts KEPT_MS: a glance away). */
export const SEEN_KEPT_MS = 3000;

/** Vanilla's level events (world_event's effectId) of a ghast's shot and of the dragon's. */
export const GHAST_SHOOT_EVENT = 1016;
export const DRAGON_SHOOT_EVENT = 1017;
/** The server sends a level event to the players within this (64); played at volume 10, it is heard so far. */
export const LEVEL_EVENT_RANGE = 64;

interface ShotSound {
  family: Exclude<ShotFamily, "other">;
  /** The shooters it is played for. */
  kinds: ReadonlySet<string>;
  /** The shooter is within this of the sound's place (it is played at the shooter's feet the tick it shoots). */
  near: number;
  /** Its projectile spawns within this of the sound's place (an arrow at the shooter's eyes; a ghast's fireball 4 ahead of it, 2.5 up; the dragon's at its head). */
  pairNear: number;
}

/**
 * The shots' sounds as the client gets them (minecraft-data 1.21.11: no stray, bogged or parched shoot sound, the skeleton's is
 * theirs too). A ghast's and the dragon's come as level events (below); as sound effects only by a command's playsound.
 */
export const SHOT_SOUNDS: Readonly<Record<string, ShotSound>> = {
  "entity.skeleton.shoot": { family: "arrow", kinds: withParched(["skeleton", "stray", "bogged"]), near: 3, pairNear: 2.5 },
  "item.crossbow.shoot": { family: "arrow", kinds: new Set(["pillager", "piglin"]), near: 3, pairNear: 2.5 },
  "entity.drowned.shoot": { family: "arrow", kinds: new Set(["drowned"]), near: 3, pairNear: 2.5 },
  "entity.ghast.shoot": { family: "ghast", kinds: new Set(["ghast"]), near: 4, pairNear: 6 },
  "entity.ender_dragon.shoot": { family: "dragon", kinds: new Set(["ender_dragon"]), near: 10, pairNear: 12 }
};

/** A heard shot's projectile: spawned this near in time to the sound (both go out in the shooter's tick). */
export const HEARD_PAIR_MS = 600;
/** A heard shot is answered for its projectile's flight from the sound's place and this more (farBlaze.ts HEARD_SLACK_MS). */
export const HEARD_SLACK_MS = 400;
/** An arrow's speed, blocks a tick, the least of a shot (a skeleton's 1.6, a mob's crossbow 1.6, a drowned's trident 1.6; drag and gravity a little). */
const ARROW_SPEED = 1.5;

interface Live {
  family: ShotFamily;
  x: number;
  y: number;
  z: number;
  t: number;
}

interface HeardShot {
  t: number;
  sound: string;
  family: Exclude<ShotFamily, "other">;
  kinds: ReadonlySet<string>;
  near: number;
  pairNear: number;
  /** The sound's place, and how far from the eyes when heard. */
  point: Vec3Like;
  distance: number;
  /** Out of the view's frustum when heard (one in the view is seen with its projectile). */
  outOfView: boolean;
  /** Its projectile, paired by place and time, once known. */
  projectile?: number;
  closed: boolean;
}

interface Book {
  /** The projectiles of FAMILY in flight, by id: their spawn. */
  live: Map<number, Live>;
  /** When each was first seen. */
  seen: Map<number, number>;
  /** The shots heard, oldest first. */
  heard: HeardShot[];
  /** When each shooter was last in the view (for its draw or charge). */
  views: Map<number, number>;
}

const books = new WeakMap<Bot, Book>();

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) books.set(bot, (book = { live: new Map(), seen: new Map(), heard: [], views: new Map() }));
  return book;
}

function apart(a: Vec3Like, b: Vec3Like): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/** A projectile kind's family, or null for one this file does not read (a small fireball is 20c3's). */
export function familyOf(name: string | undefined): ShotFamily | null {
  return name ? (FAMILY[name] ?? null) : null;
}

function knobOf(family: ShotFamily): boolean {
  return family === "arrow" ? shotSightKnobs.arrows : family === "ghast" ? shotSightKnobs.ghasts : family === "dragon" ? shotSightKnobs.dragon : shotSightKnobs.waits;
}

/** 20c4: the vanilla perception profile, not in the blaze cage's phase (20c3's perceivedOnly without its knob). */
export function vanillaShots(bot: Bot): boolean {
  return perception().perceptionOf(bot).mode === "vanilla" && cagePhase(bot) === null;
}

/** 20c4: whether a projectile of this family counts only once perceived now: its knob on and vanillaShots. */
export function perceivedOnlyFor(bot: Bot, family: ShotFamily): boolean {
  return knobOf(family) && vanillaShots(bot);
}

/** 20c4: whether a draw or a charge counts only from a shooter in the view (`draws`, vanillaShots). */
export function drawsInView(bot: Bot): boolean {
  return shotSightKnobs.draws && vanillaShots(bot);
}

/** 20c4: whether the projectile is in the view now: its middle in the frustum, an open line from the eyes, within the view distance and its draw distance. */
export function projectileInView(bot: Bot, e: Entity): boolean {
  if (!e.position || !bot.entity) return false;
  const eye = eyePosition(bot);
  const at = e.position.offset(0, (e.height ?? 0.5) / 2, 0);
  if (eye.distanceTo(at) > Math.min(viewDistance(bot), DRAWN_WITHIN[e.name ?? ""] ?? 64)) return false;
  return inFrustum(eye, bodyLook(bot), at) && lineOfSight(bot, eye, at);
}

/** 20c4: whether the projectile has been seen in its flight: noted the first time it is in the view, kept after. */
export function projectileSeen(bot: Bot, e: Entity, now = Date.now()): boolean {
  const book = bookOf(bot);
  if (book.seen.has(e.id)) return true;
  if (!projectileInView(bot, e)) return false;
  // 20c5 (`lookPause`, docs/phases/20c5.md): the fireball of a ghast's or the dragon's shot heard that holds a look round, seen
  // now for the first time (out of the forest's leaves 10 off, rim16q's walk), whoever reads it first (a tick's end below, the
  // look round's wait, the tick): "big_shot_seen", the reflexes' tick at once (reflexes.ts), as a fireball seen at its spawn
  // wakes it (onSpawn); else its answer waited for the next tick, a quarter second, at 0.3 s from its burst (rim16q's walk 2:
  // the look round's wait read it first, no hit back, thrown off the rim).
  const held = heldShotOf(bot, book, e.id, now);
  book.seen.set(e.id, now);
  // Its shot heard: the sight reads its way from now on.
  for (const h of book.heard) if (h.projectile === e.id) h.closed = true;
  if (held) {
    noteHeldSeen(bot, e.id, now);
    queueMicrotask(() => {
      try {
        (bot.emit as (event: string, data: unknown) => boolean)("big_shot_seen", null);
      } catch {
        // the reflexes' trouble only
      }
    });
  }
  return true;
}

/**
 * 20c4: whether a projectile counts for the bot's reads: a small fireball by 20c3 (farBlaze.ts fireballPerceived); another of
 * FAMILY always outside the vanilla profile, in the cage's phase and with its knob off (as before), else only once seen. A kind of
 * no family (a snowball, an egg) as before.
 */
export function projectilePerceived(bot: Bot, e: Entity, now = Date.now()): boolean {
  if (e.name === "small_fireball") return fireballPerceived(bot, e, now);
  const family = familyOf(e.name);
  if (family === null || !perceivedOnlyFor(bot, family)) return true;
  return projectileSeen(bot, e, now);
}

/**
 * 20c4 (`draws`): whether a shooter's draw or charge is seen: the shooter in the view now (sight.ts entityInView; noted), or there
 * within SEEN_KEPT_MS. Outside the vanilla profile (and with the knob off) always true: the caller's own sight test as before.
 */
export function drawSeen(bot: Bot, e: Entity, now = Date.now()): boolean {
  if (!drawsInView(bot)) return true;
  const book = bookOf(bot);
  if (entityInView(bot, e)) {
    book.views.set(e.id, now);
    return true;
  }
  const t = book.views.get(e.id);
  return t !== undefined && now - t <= SEEN_KEPT_MS;
}

/** A projectile's spawn noted (its place, when), paired with a shot heard there just before, and noted as seen when in the view. */
function noteSpawn(bot: Bot, book: Book, e: Entity, now = Date.now()): void {
  const family = familyOf(e.name);
  if (family === null || !e.position) return;
  book.live.set(e.id, { family, x: e.position.x, y: e.position.y, z: e.position.z, t: now });
  if (book.live.size > 128) for (const [k, v] of book.live) if (now - v.t > 10_000) book.live.delete(k);
  for (let i = book.heard.length - 1; i >= 0; i--) {
    const h = book.heard[i];
    if (h.projectile !== undefined || h.closed || h.family !== family || now - h.t > HEARD_PAIR_MS || apart(h.point, e.position) > h.pairNear) continue;
    h.projectile = e.id;
    break;
  }
  // In the view at its spawn: seen (a shot from a shooter in the view is seen leaving it).
  if (perceivedOnlyFor(bot, family)) projectileSeen(bot, e, now);
}

/**
 * 20c4: a shot heard at `point` (the sound's place) noted, when within `range` of the eyes (else not heard: false); paired with
 * its projectile when that spawned first.
 */
export function noteShotSound(bot: Bot, sound: string, point: Vec3Like, range: number, now = Date.now()): boolean {
  const kind = SHOT_SOUNDS[sound];
  if (!kind || !bot.entity?.position) return false;
  const eye = eyePosition(bot);
  const distance = apart(eye, point);
  if (distance > range) return false;
  const book = bookOf(bot);
  const shot: HeardShot = { t: now, sound, family: kind.family, kinds: kind.kinds, near: kind.near, pairNear: kind.pairNear, point: { x: point.x, y: point.y, z: point.z }, distance, outOfView: !inFrustum(eye, bodyLook(bot), point), closed: false };
  for (const [id, f] of book.live) {
    if (f.family !== kind.family || Math.abs(now - f.t) > HEARD_PAIR_MS || apart(f, point) > kind.pairNear || book.seen.has(id) || book.heard.some((h) => h.projectile === id)) continue;
    shot.projectile = id;
    break;
  }
  book.heard.push(shot);
  while (book.heard.length > 0 && (book.heard.length > 24 || now - book.heard[0].t > 10_000)) book.heard.shift();
  return true;
}

/**
 * 20c4: keeps the projectiles' spawns and sight and the shots heard, from now on (once per bot; reflexes.ts installs it). Emits
 * "shot_heard" on the bot for each shot heard (the reflexes answer it as it comes).
 */
export function watchShots(bot: Bot): void {
  if (books.has(bot) || typeof bot.on !== "function") return;
  const book = bookOf(bot);
  const heard = (sound: string, point: Vec3Like, range: number): void => {
    if (!noteShotSound(bot, sound, point, range)) return;
    (bot.emit as (event: string, data: unknown) => boolean)("shot_heard", { sound, point });
  };
  bot.on("entitySpawn", (e: Entity) => {
    try {
      noteSpawn(bot, book, e);
    } catch {
      // a misread spawn is no reason to stop watching
    }
  });
  const client = bot._client as typeof bot._client | undefined;
  client?.on("sound_effect", (packet: { sound?: { soundId?: number; data?: { soundName?: string } }; soundId?: number; x?: number; y?: number; z?: number; volume?: number }) => {
    try {
      if (typeof packet.x !== "number" || typeof packet.y !== "number" || typeof packet.z !== "number") return;
      const name = soundName(bot, packet.sound as never, packet.soundId)?.replace(/^minecraft:/, "");
      if (!name || !SHOT_SOUNDS[name]) return;
      // hearing.ts: a sound carries 16, 16 times its volume above 1.
      const volume = typeof packet.volume === "number" && packet.volume > 1 ? packet.volume : 1;
      heard(name, { x: packet.x / 8, y: packet.y / 8, z: packet.z / 8 }, 16 * volume);
    } catch {
      // a sound misread is no reason to stop listening
    }
  });
  client?.on("world_event", (packet: { effectId?: number; location?: Vec3Like }) => {
    try {
      if (!packet.location) return;
      const sound = packet.effectId === GHAST_SHOOT_EVENT ? "entity.ghast.shoot" : packet.effectId === DRAGON_SHOOT_EVENT ? "entity.ender_dragon.shoot" : null;
      if (!sound) return;
      heard(sound, { x: packet.location.x + 0.5, y: packet.location.y + 0.5, z: packet.location.z + 0.5 }, LEVEL_EVENT_RANGE);
    } catch {
      // a sound misread is no reason to stop listening
    }
  });
  // At each tick's end (the looks of the tick set: the pathfinder's, an aim's step), the projectiles in the view noted as seen.
  bot.on("physicsTick", () => {
    if (book.live.size === 0 || !vanillaShots(bot)) return;
    queueMicrotask(() => {
      for (const [id, f] of book.live) {
        if (book.seen.has(id) || !perceivedOnlyFor(bot, f.family)) continue;
        const e = bot.entities?.[id];
        if (e) projectileSeen(bot, e);
      }
    });
  });
  bot.on("entityGone", (e: Entity) => {
    book.live.delete(e.id);
    book.seen.delete(e.id);
    book.views.delete(e.id);
  });
}

/** 20c4: a shot heard and answered now: its shooter, the sound's place to turn to, when it came, how far, the sound. */
export interface HeardAnswer {
  shooter: Entity;
  point: Vec3;
  t: number;
  distance: number;
  sound: string;
  family: Exclude<ShotFamily, "other">;
}

/** The living shooter of the shot's kinds nearest the sound's place, within its `near`; else undefined. */
function shooterAt(bot: Bot, h: HeardShot): Entity | undefined {
  let best: Entity | undefined;
  let bestDistance = h.near;
  for (const e of Object.values(bot.entities ?? {})) {
    if (!e.name || !h.kinds.has(e.name) || !e.position || e === bot.entity || isDead(bot, e) || (e as { isValid?: boolean }).isValid === false) continue;
    const d = apart(e.position, h.point);
    if (d <= bestDistance) {
      best = e;
      bestDistance = d;
    }
  }
  return best;
}

/** An open line from the eyes to the shooter: to its eyes (its shot's line), or to a point of its body (mobKnown.ts's heard). */
function shooterInLine(bot: Bot, eye: Vec3, e: Entity, range: number): boolean {
  const h = e.height ?? 1.8;
  if (lineOfSight(bot, eye, e.position.offset(0, h * 0.85, 0))) return true;
  return pointsInSight(bot, e.position, h, eye, range);
}

/** A ghast's eyes over its feet (the game's ghast: 2.6 of its 4); another shooter's at 0.85 of its height. */
const GHAST_EYE = 2.6;

/**
 * 20c4 (`turnBeside`): the shot's own line open, from the shooter's eyes to the bot's eyes or middle, through lava (vanilla's ghast
 * shoots only with a line from its eyes to the player's eyes, its fluids not counted): its fireball can come at the bot though
 * its body hides from the bot's eyes, a ghast in the lava sea below the rim (rim16q's pin: 11 below, its fireball out of the lava
 * and into the view at 24).
 */
function shotLineOpen(bot: Bot, eye: Vec3, e: Entity): boolean {
  const from = e.position.offset(0, e.name === "ghast" ? GHAST_EYE : (e.height ?? 1.8) * 0.85, 0);
  return lineOfSight(bot, from, eye, undefined, true) || lineOfSight(bot, from, bot.entity.position.offset(0, 0.9, 0), undefined, true);
}

/** The projectile's flight's time from the sound's place (ms): an arrow at ARROW_SPEED, a hurting projectile by its acceleration (farBlaze.ts ageAtWay). */
function flightMs(h: HeardShot): number {
  return (h.family === "arrow" ? h.distance / ARROW_SPEED : ageAtWay(h.distance)) * 50;
}

/**
 * The latest shot heard of these families still answered: heard out of the view, its projectile not seen yet (then its way is the
 * sight's) nor gone, within its flight's time and HEARD_SLACK_MS, its shooter within its `near` of the sound's place with an open
 * line from the eyes (a shot behind a wall is not answered: its projectile meets the wall). Else null.
 */
function answered(bot: Bot, families: ReadonlyArray<Exclude<ShotFamily, "other">>, now: number, unseenInView = false): HeardAnswer | null {
  if (!bot.entity?.position) return null;
  const book = books.get(bot);
  if (!book || book.heard.length === 0) return null;
  const eye = eyePosition(bot);
  for (let i = book.heard.length - 1; i >= 0; i--) {
    const h = book.heard[i];
    if (h.closed || !families.includes(h.family)) continue;
    if (now - h.t > flightMs(h) + HEARD_SLACK_MS) {
      h.closed = true;
      continue;
    }
    if (h.projectile !== undefined) {
      const p = bot.entities?.[h.projectile];
      if (!p || projectileSeen(bot, p, now)) {
        h.closed = true;
        continue;
      }
    }
    // 20c5 (`unseenInView`): one heard in the view whose projectile, paired with it, is not seen (out of the view's edge, or
    // behind leaves) is answered as one out of the view.
    if (!h.outOfView && !(unseenInView && h.projectile !== undefined)) continue;
    const shooter = shooterAt(bot, h);
    const big = h.family === "ghast" || h.family === "dragon";
    if (!shooter || !(shooterInLine(bot, eye, shooter, h.distance + h.near + 2) || (big && shotSightKnobs.turnBeside && shotLineOpen(bot, eye, shooter)))) continue;
    return { shooter, point: new Vec3(h.point.x, h.point.y + 0.9, h.point.z), t: h.t, distance: h.distance, sound: h.sound, family: h.family };
  }
  return null;
}

/** 20c4 (`arrows`): the latest shot of a bow, a crossbow or a drowned's trident heard and still answered, in the vanilla profile; else null. */
export function arrowShotHeard(bot: Bot, now = Date.now()): HeardAnswer | null {
  return perceivedOnlyFor(bot, "arrow") ? answered(bot, ["arrow"], now) : null;
}

/** 20c4: the arrow's shot heard answered now when this shooter shot it, else null. */
export function arrowShotHeardFrom(bot: Bot, id: number, now = Date.now()): HeardAnswer | null {
  const heard = arrowShotHeard(bot, now);
  return heard && heard.shooter.id === id ? heard : null;
}

/** 20c4 (`ghasts`, `dragon`): the latest ghast's or dragon's shot heard and still answered, in the vanilla profile; else null. */
export function bigShotHeard(bot: Bot, now = Date.now()): HeardAnswer | null {
  const families: Array<"ghast" | "dragon"> = [];
  if (perceivedOnlyFor(bot, "ghast")) families.push("ghast");
  if (perceivedOnlyFor(bot, "dragon")) families.push("dragon");
  return families.length > 0 ? answered(bot, families, now) : null;
}

/**
 * 20c5 (`unseenInView`, docs/phases/20c5.md, its follow-up): as bigShotHeard, and a ghast's or the dragon's shot heard in the
 * view whose fireball, paired with it, is not seen: 20c4 took a shot heard in the view as seen with its projectile, but on
 * rim16q's walk the sound's place was in the view's edge (the look round sweeping on) or the fireball behind the forest's leaves,
 * and nothing held the look round: the fireball came unseen and burst at the bot twice, the second threw it off (8.6 down). For
 * the turn inside a program standing (reflexes.ts turnToBigShot) and its hold (lookRoundHeld), with `lookPause` on. Else null.
 */
export function bigShotHeardUnseen(bot: Bot, now = Date.now()): HeardAnswer | null {
  if (!shotSightKnobs.unseenInView || !shotSightKnobs.lookPause) return null;
  const families: Array<"ghast" | "dragon"> = [];
  if (perceivedOnlyFor(bot, "ghast")) families.push("ghast");
  if (perceivedOnlyFor(bot, "dragon")) families.push("dragon");
  return families.length > 0 ? answered(bot, families, now, true) : null;
}

/**
 * 20c5 (`lookPause`): a look round waits for a turn toward a ghast's or the dragon's shot heard at most this long from the turn's
 * start (the shot's answer lasts its fireball's flight from the sound's place, about 2.6 s from 64, and HEARD_SLACK_MS).
 */
export const LOOK_HOLD_MS = 4000;

interface LookHold {
  /** The shot's time (its sound's). */
  t: number;
  /** The turn's start. */
  since: number;
  /** The turn's aim ended (there, or taken by a newer aim). */
  turned: boolean;
}

const lookHolds = new WeakMap<Bot, LookHold>();

/** 20c5: whether projectile `id` is the fireball of a shot heard still open while a look round is held for a shot (lookPause on). */
function heldShotOf(bot: Bot, book: Book, id: number, now = Date.now()): boolean {
  const hold = lookHolds.get(bot);
  if (!hold || !shotSightKnobs.lookPause || now - hold.since > LOOK_HOLD_MS) return false;
  return book.heard.some((h) => h.projectile === id && !h.closed && h.t >= hold.t);
}

/**
 * 20c5 (`lookPause`): the turn toward a ghast's or the dragon's shot heard (its time `t`) made inside a program standing
 * (reflexes.ts turnToBigShot; `turn` its aim, farBlaze.ts turnToShotHeard): a look round holds for it (lookRoundHeld).
 */
export function holdLookRound(bot: Bot, t: number, turn: Promise<unknown>, now = Date.now()): void {
  const hold: LookHold = { t, since: now, turned: false };
  lookHolds.set(bot, hold);
  const ended = (): void => {
    hold.turned = true;
  };
  turn.then(ended, ended);
}

/**
 * 20c5 (`lookPause`): whether a look round (frontSight.ts sweepHorizon) waits now: the turn toward a ghast's or the dragon's shot
 * heard made inside the program is under way, or after it that shot (or a later one) is still answered (bigShotHeard: its fireball
 * not seen yet, its flight's time not over, its shooter there), within LOOK_HOLD_MS of the turn's start. With the knob off none.
 */
export function lookRoundHeld(bot: Bot, now = Date.now()): boolean {
  const hold = lookHolds.get(bot);
  if (!hold) return false;
  if (!shotSightKnobs.lookPause || now - hold.since > LOOK_HOLD_MS) {
    lookHolds.delete(bot);
    return false;
  }
  if (!hold.turned) return true;
  const heard = bigShotHeard(bot, now) ?? bigShotHeardUnseen(bot, now);
  if (heard && heard.t >= hold.t) return true;
  lookHolds.delete(bot);
  return false;
}

/**
 * 20c5 (`heldWalk`, docs/phases/20c5.md, its follow-up): a held shot's fireball seen this long or more before its burst is
 * answered as between programs (8w's step aside, 9t's ghast_away), not by 16q's hit back beside the program standing. The line
 * answered these so (its program cut for the turn): never thrown off rim16q's rim by one seen far (1.8 to 1.9 s), once by one
 * seen 0.8 s before its burst out of the leaves (the step aside), where the hit back held in every rep. The hit back's swing
 * meets a ball at the bot within a tick or two of the server's (the review tree's load: one swing struck nothing, the ball burst
 * at the bot, thrown 7.8 down).
 */
export const HELD_WALK_S = 1.2;

/** 20c5 (`heldWalk`): the fireballs first seen while a look round was held for their shot, and when. */
const heldSeen = new WeakMap<Bot, Map<number, number>>();
/** 20c5: a fireball seen held is remembered this long (a ghast's flies 2.6 s from 64). */
const HELD_SEEN_MS = 6000;

function noteHeldSeen(bot: Bot, id: number, now: number): void {
  let m = heldSeen.get(bot);
  if (!m) heldSeen.set(bot, (m = new Map()));
  for (const [k, t] of m) if (now - t > HELD_SEEN_MS) m.delete(k);
  m.set(id, now);
}

/** 20c5 (`heldWalk`): whether a fireball first seen while a look round was held for its shot (`seenHeld`) and `eta` s from its burst is answered as between programs. Pure. */
export function heldWalkWanted(seenHeld: boolean, eta: number, on = shotSightKnobs.heldWalk && shotSightKnobs.lookPause): boolean {
  return on && seenHeld && eta >= HELD_WALK_S;
}

/**
 * 20c5 (`heldWalk`): whether this ghast's shot coming at the bot beside a program standing (reflexes.ts, blastFloor.ts GhastShot:
 * its fireball, the seconds to its burst) is answered as between programs: its fireball first seen while a look round was held for
 * its shot (projectileSeen), HELD_WALK_S or more before its burst.
 */
export function heldShotWalks(bot: Bot, shot: { fireball: Entity | null; eta: number }, now = Date.now()): boolean {
  const t = shot.fireball ? heldSeen.get(bot)?.get(shot.fireball.id) : undefined;
  return heldWalkWanted(t !== undefined && now - t <= HELD_SEEN_MS, shot.eta);
}

/** 24b2: a ghast's shot heard whose fireball flies in the lava (ghastShotThroughLava): what the answers that move the bot read. */
export interface LavaShotHeard {
  shooter: Entity;
  /** The sound's place (the ghast's at the shot). */
  point: Vec3;
  /** The shooter's eyes now. */
  eyes: Vec3;
  /** When it was heard, and how far from the bot's eyes then. */
  t: number;
  distance: number;
  /** Its fireball's flight from the sound's place to the bot, by 20c4's reckoning (farBlaze.ts ageAtWay): ms after the sound. */
  flightMs: number;
  /** Its fireball, paired with the sound, when known. */
  projectile?: number;
}

/**
 * 24b2 (docs/phases/24b2.md; z24e, snap-0fa94fb2, 135.5 min, burned to death at a soul sand valley's lava lake): a ghast's shot
 * heard whose shot's line, from the shooter's eyes to the bot's eyes or middle, is open only through lava (sight.ts lineOfSight
 * with `throughFluids`, closed without): its fireball flies in the lava, hidden from the eyes as from a player's, and comes into
 * sight only as it leaves the lava (z24e: 6 to 9 from the bot, 0.2 to 0.3 s before each burst; four hits with no answer, the
 * fifth pushed the bot into the lava). The owner's principle (2026-12-04, 20c3, 20c4): whoever shoots at him, he sees; the shot is
 * heard. The latest such shot still in its fireball's flight (20c4's flightMs, HEARD_SLACK_MS), its fireball not seen yet (seen:
 * the sight's, as before), its shooter within the sound's `near`; in or out of the view (20c4's turn needs it out of the view:
 * z24e's bot faced the lake). Only in the vanilla profile with `ghasts` on (else the fireball is read wherever it flies). Its
 * answers are the ones that move the bot (ghastDodge.ts lavaShotKnobs), never the hit back, which needs the ball seen. Reads only.
 */
export function ghastShotThroughLava(bot: Bot, now = Date.now()): LavaShotHeard | null {
  if (!bot.entity?.position || !perceivedOnlyFor(bot, "ghast")) return null;
  const book = books.get(bot);
  if (!book || book.heard.length === 0) return null;
  const eye = eyePosition(bot);
  const middle = bot.entity.position.offset(0, 0.9, 0);
  for (let i = book.heard.length - 1; i >= 0; i--) {
    const h = book.heard[i];
    if (h.closed || h.family !== "ghast") continue;
    const flight = flightMs(h);
    if (now - h.t > flight + HEARD_SLACK_MS) continue;
    if (h.projectile !== undefined) {
      const p = bot.entities?.[h.projectile];
      if (!p || projectileSeen(bot, p, now)) continue;
    }
    const shooter = shooterAt(bot, h);
    if (!shooter) continue;
    const eyes = shooter.position.offset(0, GHAST_EYE, 0);
    const open = lineOfSight(bot, eyes, eye, undefined, true) || lineOfSight(bot, eyes, middle, undefined, true);
    if (!open || lineOfSight(bot, eyes, eye) || lineOfSight(bot, eyes, middle)) continue;
    return { shooter, point: new Vec3(h.point.x, h.point.y, h.point.z), eyes, t: h.t, distance: h.distance, flightMs: flight, ...(h.projectile !== undefined ? { projectile: h.projectile } : {}) };
  }
  return null;
}

/** What is remembered of the shots heard and the shooters in view forgotten (tests; a death). The projectiles seen stay with their flights. */
export function forgetShotsHeard(bot: Bot): void {
  lookHolds.delete(bot);
  heldSeen.delete(bot);
  const book = books.get(bot);
  if (!book) return;
  book.heard.splice(0);
  book.views.clear();
}
