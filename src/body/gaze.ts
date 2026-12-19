import type { EventEmitter } from "node:events";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { isProvoked } from "./threats";

/**
 * The body never looks an enderman in the eyes (phase 4l). What angers one, as the 1.21.11 server
 * decides it (held to it by gazeRule.itest.ts):
 *
 * - Whether the player stares at it: never while the player wears an item of the tag
 *   gaze_disguise_equipment (the carved pumpkin) on the head. Else the game's look test with
 *   tolerance 0.025, scaled by distance, at the enderman's eye height only: with v the player's view
 *   vector and u the unit vector from the player's eyes to (enderman x, enderman eye y, enderman z),
 *   d that distance, a stare is v·u > 1 − 0.025/d, a cone of half-angle about √(0.05/d) rad: 6.4° at
 *   4 blocks, 3.2° at 16, 2.3° at 32, 1.65° at 60. It also needs the player's line of sight to that
 *   point, a ray against blocks' collision shapes (glass and leaves stop it, water and grass do not).
 * - The enderman's look-for-player goal asks this of the players within its follow range (64; 0.8 of
 *   that for a sneaking one) that it can see itself, every other tick. When it holds, the enderman
 *   turns to the player and sets its "stared_at" flag; when it still holds at the goal's next two
 *   ticks (about 5 game ticks) it takes the player as its target ("creepy"): angry, and it stays
 *   angry for 20 to 39 s. A look that leaves within that time stops it, and the flag goes off.
 *
 * The guard sits under every look of the bot: it rewrites the rotation of each packet that carries
 * one (look, position_look, use_item) so that it is outside every calm enderman's cone, widened for
 * the enderman's movement and the client's late picture of it, and on every tick it moves a look
 * the server already has out of a cone an enderman has walked into. A look the bot asked for and
 * could not have is sent as near to it as the cones allow ("just off the eyes"), and sent as asked
 * once it is free again. Looks at a point on a block's face (digging, placing, using) pick another
 * point of that face that the eyes see, where there is one, so the crosshair stays on the block.
 * Endermen that are already angry are left alone, and nothing is turned while the bot wears a
 * carved pumpkin (the game ignores the stare then).
 *
 * Nor is one the bot fights: a fight with an enderman starts with a look in its eyes (combat.ts
 * stares at one out of reach until it comes down to the bot), so a look aimed at a calm enderman's
 * eyes on purpose (lookAt a point within FIGHT_LOOK of them, which no walk, dig, place or shot does)
 * goes through, and that enderman, like one the bot hits, is left alone for FOUGHT_MS.
 */
export const STARE_TOLERANCE = 0.025;
export const STARE_RANGE = 64;
export const ENDERMAN_EYE_HEIGHT = 2.55;
const EYE_HEIGHT = 1.62;
const SNEAK_EYE_HEIGHT = 1.27;
/** Endermen this far from the eyes are watched: the game's range, and a little for movement. */
const GUARD_RANGE = STARE_RANGE + 2;
/** The guard's cone: the game's tolerance times this (half-angle × 1.58)... */
const GUARD_TOLERANCE_SCALE = 2.5;
/** ...and the angle this many blocks make at the enderman's distance (it moves, the client hears late). */
const GUARD_SLACK_BLOCKS = 0.4;
/** How far outside the guard's cone a turned look ends up. */
const OFF_MARGIN = (0.5 * Math.PI) / 180;
const RING_DEGREES = [1, 2, 3, 5, 8, 12, 18, 25, 35, 50, 70, 90, 120, 150, 180];
const RING_STEPS = 24;
/** Turned looks less than this apart (same enderman, same caller) are one episode. */
const EPISODE_GAP_MS = 1000;
const DEG = Math.PI / 180;
/** A lookAt this close to a calm enderman's eyes is a stare on purpose: the start of a fight. */
const FIGHT_LOOK = 0.35;
/** An enderman fought (stared at on purpose, or hit) is left alone this long. */
const FOUGHT_MS = 30000;

/** The half-angle of the game's cone at this distance from the eyes, in radians. */
export function stareHalfAngle(distance: number): number {
  return Math.acos(Math.max(-1, 1 - STARE_TOLERANCE / Math.max(distance, 1e-6)));
}

/** The half-angle the guard keeps a look out of, in radians. */
export function guardHalfAngle(distance: number): number {
  const d = Math.max(distance, 1e-6);
  return Math.acos(Math.max(-1, 1 - (GUARD_TOLERANCE_SCALE * STARE_TOLERANCE) / d)) + Math.atan(GUARD_SLACK_BLOCKS / d);
}

/** mineflayer's yaw and pitch (radians) as a unit vector. */
export function lookVector(yaw: number, pitch: number): Vec3 {
  return new Vec3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
}

/** A direction as mineflayer's yaw and pitch (radians). */
export function yawPitchOf(dir: Vec3): { yaw: number; pitch: number } {
  const n = dir.norm();
  return { yaw: Math.atan2(-dir.x, -dir.z), pitch: Math.asin(Math.max(-1, Math.min(1, dir.y / n))) };
}

/** A rotation as packets carry it: degrees, the game's yaw (0 south) and pitch (positive down). */
export interface Rotation {
  yaw: number;
  pitch: number;
}

export function packetToVector(r: Rotation): Vec3 {
  return lookVector(Math.PI - r.yaw * DEG, -r.pitch * DEG);
}

/** The packet rotation of a direction, its yaw the equivalent nearest to `nearYaw`. */
export function vectorToPacket(dir: Vec3, nearYaw: number): Rotation {
  const { yaw, pitch } = yawPitchOf(dir);
  const candidate = 180 - yaw / DEG;
  let delta = (candidate - nearYaw) % 360;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return { yaw: nearYaw + delta, pitch: -pitch / DEG };
}

/** A calm enderman's eyes as seen from one place: the guard keeps looks out of `half` round `axis`. */
export interface StareCone {
  entity: Entity;
  eyes: Vec3;
  axis: Vec3;
  distance: number;
  half: number;
}

function metadataFlag(bot: Bot, entity: Entity, key: string): boolean {
  const keys = (bot.registry?.entitiesByName as Record<string, { metadataKeys?: string[] } | undefined> | undefined)?.enderman?.metadataKeys;
  const at = keys ? keys.indexOf(key) : -1;
  return at >= 0 && (entity.metadata as unknown[] | undefined)?.[at] === true;
}

/** Angry: it has a target (the game's "creepy" flag, the open mouth). */
export function endermanAngry(bot: Bot, entity: Entity): boolean {
  return metadataFlag(bot, entity, "creepy");
}

/** It has noticed a stare and turned to the player (the game's "stared_at" flag). */
export function endermanStaredAt(bot: Bot, entity: Entity): boolean {
  return metadataFlag(bot, entity, "stared_at");
}

// ---- 28a2: one read of "an enderman angry at the bot" -----------------------------------------------------------------------
//
// Round 28a2 (z28e, snap-c8d85c7e, 227.8 min, "slain by Enderman" in a warped forest; docs/phases/28a2.md). The owner's word
// (2026-12-12, translated): an enderman counts as angry at the bot only when it is angry at the bot, not at whatever it has as its
// target: in the End endermen are often angry at the dragon, and the dragon may be behind the bot while one runs toward it. "An
// enderman does not turn angry just so, only when he hit it or stared at it: those criteria are enough" (no approach, no look of
// its head, no teleport toward the bot).
//
// The 1.21.11 server's rules (the enderman with its goals, its anger, the dragon):
// - "creepy" (the open mouth) is on whenever it has a target, whoever that is, and off with none. Its target
//   goals, by priority: 1 the look-for-player goal (the nearest player within its follow range of 64 that it sees and that stares
//   at it or that it is angry at), 2 the hurt-by goal (whoever hurt it last: a player, an endermite, a creeper's blast, the dragon
//   by its wings (5) and head (10) as it flies through, and its breath's cloud, whose owner it is), 3 endermites it sees, 4 the
//   universal anger's reset (a game rule, off by default). The dragon is a target a mob may take (the game refuses the
//   ghast only).
// - "stared_at" is set only when the look-for-player goal starts (a player pending as its target) and cleared only with the
//   target: it is on while that goal holds a player. The goal starts for a player that stares at it or that it
//   is angry at (its persistent anger: the one it last had as target, kept 20 to 39 s after it lost it), and it takes the target
//   from the lower goals: a stare turns an enderman angry at an endermite or the dragon on the player (stareCones below).
// - Hit by a player, the hurt-by goal takes the player at once (creepy), and the look-for-player goal takes over as soon as it
//   sees the player (creepy off for its 3 goal ticks of aggro time, about 0.3 s, stared_at on, then creepy again) and keeps the
//   player while that one lives and may be attacked. Unseen, the hurt-by goal lets go after 15 s (300 ticks).
// So angry at the bot is: (a) provoked by the body's read (threats.ts isProvoked: a blow between them within 30 s, the bot's sweep
// and arrow included), with or without the flag (the game keeps that anger while the flag is down for the hand-over, and the
// line's places counted it so); or (b) the flag with stared_at, its player the bot: tied as the flag rose (the server's look of
// the bot met its eyes within STARE_TIE_MS before; or it was provoked, or read angry at the bot within ANGER_KEPT_MS: the hurt-by
// goal's 15 s unseen and the persistent anger's 39 s, after which it takes the bot again by stared_at alone; or no other player
// is within its follow range, so the bot is the only player it can have). The flag without stared_at (an endermite, the dragon,
// another mob that hurt it) is anger at something else. The 30 s of (a) do not fall short of the game: the flag on without
// stared_at for the bot lasts at most the hurt-by goal's 15 s, and every later anger at the bot comes with stared_at.
// angerReadKnobs.bot (ANGER28A2=off: the line 33c2f132, each place's own read: the flag, or the flag or provoked).

/** 28a2: the shared read of an enderman angry at the bot; off (ANGER28A2=off), each place reads as on the line. */
export const angerReadKnobs = { bot: (process.env.ANGER28A2 ?? "on").trim().toLowerCase() !== "off" };
/** 28a2: a look of the bot on its eyes (the server's, in the guard's cone) this shortly before stared_at rose: the bot's stare. */
export const STARE_TIE_MS = 1500;
/** 28a2: the hurt-by goal's hold on an unseen target (15 s) and the persistent anger after it (39 s at most). */
export const ANGER_KEPT_MS = 54000;
/** 28a2: another player this near an enderman may be the one its look-for-player goal holds (its follow range 64, and a little). */
export const PLAYER_FOLLOW = 66;

/** 28a2: what the tie of a stared_at to the bot is read from, at the flag's rise. */
export interface StareTieRead {
  /** Since the server's look of the bot last met its eyes, or null: never seen. */
  metMsAgo: number | null;
  provoked: boolean;
  /** Since it was last read angry at the bot, or null. */
  angryMsAgo: number | null;
  /** Another player (not a spectator nor in creative) within PLAYER_FOLLOW of it. */
  otherPlayerNear: boolean;
}

/** 28a2 (pure): whether the player its look-for-player goal holds (stared_at) is the bot. */
export function staredTie(r: StareTieRead): boolean {
  if (r.metMsAgo !== null && r.metMsAgo <= STARE_TIE_MS) return true;
  if (r.provoked) return true;
  if (r.angryMsAgo !== null && r.angryMsAgo <= ANGER_KEPT_MS) return true;
  return !r.otherPlayerNear;
}

/** 28a2 (pure): angry at the bot: provoked, or a player its target (the flag and stared_at) and that player the bot. */
export function angerAtBot(r: { provoked: boolean; creepy: boolean; staredAt: boolean; tied: boolean }): boolean {
  return r.provoked || (r.creepy && r.staredAt && r.tied);
}

/** 28a2: another player within PLAYER_FOLLOW of the enderman that it may take (not a spectator, not in creative). */
export function otherPlayerNear(bot: Bot, enderman: Entity): boolean {
  if (!enderman.position) return false;
  const players = (bot as unknown as { players?: Record<string, { gamemode?: number } | undefined> }).players ?? {};
  for (const p of Object.values(bot.entities)) {
    if (p === bot.entity || (p as { type?: string }).type !== "player" || !p.position) continue;
    const mode = p.username ? players[p.username]?.gamemode : undefined;
    if (mode === 1 || mode === 3) continue;
    if (p.position.distanceTo(enderman.position) <= PLAYER_FOLLOW) return true;
  }
  return false;
}

/** 28a2: what the bot's gaze state keeps for the tie: the server's look on its eyes, stared_at as last read, the tie, angry at the bot. */
interface AngerBook {
  met: Map<number, number>;
  stared: Map<number, boolean>;
  tied: Map<number, boolean>;
  angry: Map<number, number>;
}

function tieNow(bot: Bot, e: Entity, book: AngerBook | undefined, now: number): boolean {
  const met = book?.met.get(e.id);
  const angry = book?.angry.get(e.id);
  return staredTie({ metMsAgo: met === undefined ? null : now - met, provoked: isProvoked(bot, e), angryMsAgo: angry === undefined ? null : now - angry, otherPlayerNear: otherPlayerNear(bot, e) });
}

/**
 * 28a2: an enderman angry at the bot (see above), whatever the knob says: provoked, or its target a player (creepy and stared_at)
 * tied to the bot. Not an enderman: false.
 */
export function angryAtBot(bot: Bot, e: Entity, now = Date.now()): boolean {
  if (e.name !== "enderman") return false;
  const provoked = isProvoked(bot, e);
  if (provoked) return true;
  const creepy = endermanAngry(bot, e);
  const staredAt = creepy && endermanStaredAt(bot, e);
  if (!staredAt) return false;
  const book = STATES.get(bot)?.anger;
  const tied = book?.tied.get(e.id) ?? tieNow(bot, e, book, now);
  return angerAtBot({ provoked, creepy, staredAt, tied });
}

/** 28a2: the body's read where a place read the flag or provoked: the shared read, or the line's with the knob off. */
export function angryForBody(bot: Bot, e: Entity): boolean {
  return angerReadKnobs.bot ? angryAtBot(bot, e) : endermanAngry(bot, e) || isProvoked(bot, e);
}

/** 28a2: the body's read where a place read the flag alone: the shared read, or the line's with the knob off. */
export function angryByFlag(bot: Bot, e: Entity): boolean {
  return angerReadKnobs.bot ? angryAtBot(bot, e) : endermanAngry(bot, e);
}

/**
 * The cones of the calm endermen in range of `eye` that the bot does not fight. 28a2: calm to the bot: one angry at something else
 * (an endermite, the dragon) is guarded too, for a stare turns it on the bot (its look-for-player goal takes the target from the
 * lower ones); with angerReadKnobs.bot off, every one with the flag is left alone (the line).
 */
export function stareCones(bot: Bot, eye: Vec3): StareCone[] {
  const cones: StareCone[] = [];
  const fought = STATES.get(bot)?.fought;
  const now = Date.now();
  for (const entity of Object.values(bot.entities)) {
    if (entity.name !== "enderman" || !entity.position || entity === bot.entity) continue;
    if ((entity as { isValid?: boolean }).isValid === false) continue;
    if (angryByFlag(bot, entity)) continue;
    if ((fought?.get(entity.id) ?? 0) > now) continue;
    const eyes = entity.position.offset(0, ENDERMAN_EYE_HEIGHT, 0);
    const delta = eyes.minus(eye);
    const distance = delta.norm();
    if (distance > GUARD_RANGE || distance < 0.3) continue;
    cones.push({ entity, eyes, axis: delta.scaled(1 / distance), distance, half: guardHalfAngle(distance) });
  }
  return cones;
}

/** The game's line of sight: nothing with a collision shape between the two points. */
export function lineOfSight(bot: Bot, from: Vec3, to: Vec3, through: Vec3 | null = null): boolean {
  const delta = to.minus(from);
  const distance = delta.norm();
  if (distance < 1e-6) return true;
  // Without a matcher the ray is tested against each block's shapes (bars, slabs, glass as they are).
  if (!through) return !bot.world.raycast(from, delta.scaled(1 / distance), distance);
  // Seen through one block (one being dug: gone in a moment), the others by their shapes.
  const matcher = (b: { position: Vec3; shapes: number[][] }, iter: { intersect: (shapes: number[][], at: Vec3) => unknown }): boolean => !b.position.equals(through) && iter.intersect(b.shapes, b.position) !== null;
  return !bot.world.raycast(from, delta.scaled(1 / distance), distance, matcher as unknown as (b: unknown) => boolean);
}

/** The block being dug: the guard looks through it, for the moment it breaks opens the line. */
function beingDug(bot: Bot): Vec3 | null {
  return (bot as unknown as { targetDigBlock?: { position?: Vec3 } | null }).targetDigBlock?.position ?? null;
}

type Sees = (cone: StareCone) => boolean;

/** The first cone this look falls in whose enderman the eyes see, or null. */
export function coneHit(dir: Vec3, cones: StareCone[], sees: Sees): StareCone | null {
  for (const c of cones) if (dir.dot(c.axis) > Math.cos(c.half) && sees(c)) return c;
  return null;
}

/** `dir` turned away from `axis` in their plane until it is `angle` from it. */
function toConeEdge(dir: Vec3, axis: Vec3, angle: number): Vec3 {
  let perp = dir.minus(axis.scaled(dir.dot(axis)));
  if (perp.norm() < 1e-6) {
    // Straight at the eyes: down off them, onto the body.
    const down = new Vec3(0, -1, 0);
    perp = down.minus(axis.scaled(down.dot(axis)));
    if (perp.norm() < 1e-6) perp = new Vec3(1, 0, 0);
  }
  perp = perp.scaled(1 / perp.norm());
  return axis.scaled(Math.cos(angle)).plus(perp.scaled(Math.sin(angle)));
}

function basis(dir: Vec3): [Vec3, Vec3] {
  const helper = Math.abs(dir.y) < 0.9 ? new Vec3(0, 1, 0) : new Vec3(1, 0, 0);
  const e1 = dir.cross(helper).normalize();
  const e2 = dir.cross(e1).normalize();
  return [e1, e2];
}

/**
 * The look nearest to `dir` that falls in no cone whose enderman the eyes see: `dir` itself when it
 * is free; else turned just off the cone it falls in (and off the next, if that lands in another);
 * else the nearest free direction on rings round it; else straight down.
 */
export function offTheEyes(dir: Vec3, cones: StareCone[], sees: Sees): Vec3 {
  const unit = dir.scaled(1 / dir.norm());
  let hit = coneHit(unit, cones, sees);
  if (!hit) return unit;
  let v = unit;
  for (let i = 0; i < 4 && hit; i++) {
    v = toConeEdge(v, hit.axis, hit.half + OFF_MARGIN);
    hit = coneHit(v, cones, sees);
  }
  if (!hit) return v;
  const [e1, e2] = basis(unit);
  for (const degrees of RING_DEGREES) {
    const r = degrees * DEG;
    for (let k = 0; k < RING_STEPS; k++) {
      const phi = (2 * Math.PI * k) / RING_STEPS;
      const candidate = unit.scaled(Math.cos(r)).plus(e1.scaled(Math.sin(r) * Math.cos(phi))).plus(e2.scaled(Math.sin(r) * Math.sin(phi)));
      if (!coneHit(candidate, cones, sees)) return candidate;
    }
  }
  return new Vec3(0, -1, 0);
}

/** One stretch of looks turned off one enderman's eyes for one caller. */
export interface GazeEpisode {
  enderman: number;
  source: string;
  looks: number;
  ms: number;
  /** Blocks from the eyes, at the first turned look. */
  distance: number;
  /** How far the asked look was from its eyes, at the first turned look, in degrees. */
  angle: number;
}

interface GazeState {
  enabled: boolean;
  /** The rotation last asked for (by mineflayer's physics, a use, or anything writing packets). */
  wanted: Rotation | null;
  /** The rotation the server has. */
  sent: Rotation | null;
  /** The position the server has. */
  position: Vec3 | null;
  /** 11f: the ground flag of the last movement packet: what the server has; a look the guard sends carries it. */
  onGround: boolean | null;
  /** Who asked for the bot's latest look. */
  source: string;
  turned: Map<string, number>;
  /** Endermen the bot fights, until when. */
  fought: Map<number, number>;
  episode: (GazeEpisode & { startedAt: number; lastAt: number }) | null;
  episodes: GazeEpisode[];
  /** 11f: a use written now goes with its rotation as asked (useAsAimed). */
  asAimed: boolean;
  /** Uses sent as asked that the guard would have turned. */
  keptAsAimed: number;
  /** 28a2: the anger read's book (angryAtBot). */
  anger: AngerBook;
}

const STATES = new WeakMap<Bot, GazeState>();

/** The guard is on unless switched off (GAZE_GUARD=off, or setGazeGuard for a test). */
export function setGazeGuard(bot: Bot, enabled: boolean): void {
  const state = STATES.get(bot);
  if (state) state.enabled = enabled;
}

/** Worn on the head, the game ignores the stare (the item tag gaze_disguise_equipment). */
export function wearsDisguise(bot: Bot): boolean {
  return bot.inventory?.slots?.[5]?.name === "carved_pumpkin";
}

function guarding(bot: Bot, state: GazeState): boolean {
  if (!state.enabled || wearsDisguise(bot)) return false;
  const mode = bot.game?.gameMode;
  if (mode === "creative" || mode === "spectator") return false;
  return bot.entity?.position !== undefined && (bot.health ?? 20) > 0;
}

/** The eyes where the server has the bot. */
function serverEyes(bot: Bot, state: GazeState): Vec3 {
  const feet = state.position ?? bot.entity.position;
  return feet.offset(0, bot.getControlState("sneak") ? SNEAK_EYE_HEIGHT : EYE_HEIGHT, 0);
}

/** The bot's eyes as the client has them (what lookAt aims from). */
function clientEyes(bot: Bot): Vec3 {
  return bot.entity.position.offset(0, (bot.entity as { eyeHeight?: number }).eyeHeight ?? EYE_HEIGHT, 0);
}

function memoSight(bot: Bot, eye: Vec3, through: Vec3 | null = beingDug(bot)): Sees {
  const memo = new Map<StareCone, boolean>();
  return (c) => {
    let seen = memo.get(c);
    if (seen === undefined) {
      seen = lineOfSight(bot, eye, c.eyes, through);
      memo.set(c, seen);
    }
    return seen;
  };
}

/**
 * The calm enderman whose eyes a look along this yaw and pitch (mineflayer's radians) from the
 * bot's eyes would meet in the guard's cone, or null; null too while the guard stands aside. For an
 * action that should wait rather than have its look turned (a bow shot along that line).
 */
export function gazeMeetsEnderman(bot: Bot, yaw: number, pitch: number): Entity | null {
  const state = STATES.get(bot);
  if (!state || !guarding(bot, state)) return null;
  const eye = clientEyes(bot);
  const cones = stareCones(bot, eye);
  if (cones.length === 0) return null;
  return coneHit(lookVector(yaw, pitch), cones, memoSight(bot, eye))?.entity ?? null;
}

/** Where the server has the bot looking against one enderman's eyes, for a trace. */
export function gazeAt(bot: Bot, enderman: Entity): { angle: number; stareCone: number; guardCone: number; distance: number; sight: boolean; turned: boolean; source: string } | null {
  const state = STATES.get(bot);
  if (!state?.sent || !enderman.position) return null;
  const eye = serverEyes(bot, state);
  const eyes = enderman.position.offset(0, ENDERMAN_EYE_HEIGHT, 0);
  const delta = eyes.minus(eye);
  const distance = delta.norm();
  const dir = packetToVector(state.sent);
  const angle = Math.acos(Math.max(-1, Math.min(1, dir.dot(delta.scaled(1 / distance)))));
  const round = (v: number): number => Math.round(v * 100) / 100;
  return {
    angle: round(angle / DEG),
    stareCone: round(stareHalfAngle(distance) / DEG),
    guardCone: round(guardHalfAngle(distance) / DEG),
    distance: round(distance),
    sight: lineOfSight(bot, eye, eyes),
    turned: state.wanted !== null && !sameRotation(state.wanted, state.sent),
    source: state.source
  };
}

/** Looks turned so far, by who asked for them, the episodes ended so far, and the uses kept as aimed (useAsAimed). */
export function gazeReport(bot: Bot): { enabled: boolean; turned: Record<string, number>; episodes: GazeEpisode[]; keptAsAimed: number } {
  const state = STATES.get(bot);
  if (!state) return { enabled: false, turned: {}, episodes: [], keptAsAimed: 0 };
  return { enabled: state.enabled, turned: Object.fromEntries(state.turned), episodes: [...state.episodes], keptAsAimed: state.keptAsAimed };
}

/**
 * 11f: the use (use_item) written while `use` runs goes with the rotation asked, not turned off a calm enderman's eyes:
 * the fall reflex's bucket, poured on the landing block and taken up again. In g3few-s2 an enderman stood on the
 * landing block; the bot falling onto it looked down at its feet 11.7° from its eyes, 1.5 blocks off, inside the
 * guard's cone (31° there: the game's 10.5°, widened for its movement), and the guard turned the bucket's rotation
 * 20° aside: the server poured the water a block beside the landing, the bot landed on end stone from 17 (20 -> 6).
 * The look the server has is turned off the eyes again on the next tick (the tick's own guard), so the use's look is
 * held one tick at most: an enderman takes a player as its target only when the stare holds over its goal's next two
 * checks (about 5 ticks). Nothing else is exempt.
 */
export function useAsAimed<T>(bot: Bot, use: () => T): T {
  const state = STATES.get(bot);
  if (!state) return use();
  const before = state.asAimed;
  state.asAimed = true;
  try {
    return use();
  } finally {
    state.asAimed = before;
  }
}

/**
 * 11v: a stare on purpose made by a turn (the vanilla profile's stare turns the look in steps, frontSight.ts, not by a
 * lookAt at the eyes): the enderman is the bot's fight, its cone left alone for FOUGHT_MS, as a lookAt at its eyes does.
 */
export function stareOnPurpose(bot: Bot, id: number): void {
  STATES.get(bot)?.fought.set(id, Date.now() + FOUGHT_MS);
}

/** 11v: a stare over with the enderman calm: its cone guarded again at once (a look round must not meet its eyes after). */
export function stareOver(bot: Bot, id: number): void {
  STATES.get(bot)?.fought.delete(id);
}

function sameRotation(a: Rotation, b: Rotation): boolean {
  return Math.abs(a.yaw - b.yaw) < 1e-3 && Math.abs(a.pitch - b.pitch) < 1e-3;
}

/**
 * Who called for a look: the first frame outside the look's own plumbing (this module, mineflayer's
 * physics, the reach rules' wrappers), named by its file and line, with mineflayer's plugin or the
 * pathfinder it went through.
 */
function callerTag(): string {
  const limit = Error.stackTraceLimit;
  Error.stackTraceLimit = 30;
  const stack = new Error().stack ?? "";
  Error.stackTraceLimit = limit;
  let via = "";
  for (const line of stack.split("\n").slice(1)) {
    if (line.includes("/body/gaze.ts") || line.includes("/body/vanilla.ts") || line.includes("/mineflayer/lib/plugins/physics.js")) continue;
    if (line.includes("mineflayer-pathfinder")) return via ? `${via} (pathfinder)` : "pathfinder";
    const plugin = /\/mineflayer\/lib\/plugins\/(\w+)\.js/.exec(line);
    if (plugin) {
      via ||= plugin[1];
      continue;
    }
    const source = /\/src\/([\w./-]+\.ts):(\d+)/.exec(line);
    if (source) return via ? `${via} (${source[1]}:${source[2]})` : `${source[1]}:${source[2]}`;
  }
  return via || "unknown";
}

/** The block face a look point lies on: the point on a face plane, or a block's middle (its faces turned to the eyes). */
function facesAt(point: Vec3, eye: Vec3): Array<{ block: Vec3; axis: "x" | "y" | "z"; plane: number }> {
  const near = (v: number, t: number): boolean => Math.abs(v - t) < 1e-6;
  const axes = ["x", "y", "z"] as const;
  const out: Array<{ block: Vec3; axis: "x" | "y" | "z"; plane: number }> = [];
  const middle = axes.every((a) => near(point[a] - Math.floor(point[a]), 0.5));
  if (middle) {
    const block = point.floored();
    for (const a of axes) {
      if (eye[a] < block[a]) out.push({ block, axis: a, plane: block[a] });
      else if (eye[a] > block[a] + 1) out.push({ block, axis: a, plane: block[a] + 1 });
    }
    return out;
  }
  for (const a of axes) {
    const plane = Math.round(point[a]);
    if (!near(point[a], plane)) continue;
    const block = point.floored();
    block[a] = eye[a] < plane ? plane : plane - 1;
    if (axes.some((o) => o !== a && near(point[o], Math.round(point[o])))) continue;
    out.push({ block, axis: a, plane });
  }
  return out;
}

const FACE_GRID = [0.1, 0.3, 0.5, 0.7, 0.9];

/**
 * For a look at a point on a block's face that would meet an enderman's eyes: the point of that face
 * (or of the block's other faces turned to the eyes, for a look at its middle) that the eyes see,
 * with no enderman's eyes in the way, nearest to the asked one; null when the asked one is free or
 * there is none.
 */
export function freePointOnFace(bot: Bot, point: Vec3, eye = clientEyes(bot), digging = false): Vec3 | null {
  const cones = stareCones(bot, eye);
  if (cones.length === 0) return null;
  // For a dig, the block itself is seen through: when it breaks, the look is still on its face.
  const faces = facesAt(point, eye);
  const sees = memoSight(bot, eye, digging && faces.length > 0 ? faces[0].block : beingDug(bot));
  const asked = point.minus(eye);
  if (asked.norm() < 1e-6 || !coneHit(asked.scaled(1 / asked.norm()), cones, sees)) return null;
  const askedDir = asked.scaled(1 / asked.norm());
  let best: { p: Vec3; score: number } | null = null;
  for (const face of faces) {
    const others = (["x", "y", "z"] as const).filter((a) => a !== face.axis);
    for (const u of FACE_GRID) {
      for (const w of FACE_GRID) {
        const p = face.block.clone();
        p[face.axis] = face.plane;
        p[others[0]] = face.block[others[0]] + u;
        p[others[1]] = face.block[others[1]] + w;
        const delta = p.minus(eye);
        const distance = delta.norm();
        const dir = delta.scaled(1 / distance);
        if (coneHit(dir, cones, sees)) continue;
        const hit = bot.world.raycast(eye, dir, distance + 0.01) as { position: Vec3 } | null;
        const target = bot.blockAt(face.block);
        const seen = hit ? hit.position.equals(face.block) : !!target && (!target.shapes || target.shapes.length === 0);
        if (!seen) continue;
        const score = dir.dot(askedDir);
        if (!best || score > best.score) best = { p, score };
      }
    }
  }
  return best?.p ?? null;
}

/**
 * 8b: the point of a face to aim a click at (aim.ts) when the asked one would meet a calm enderman's eyes, as the
 * guard's own lookAt picks it (freePointOnFace); null when the asked one is free or the guard stands aside.
 */
export function gazeFreePoint(bot: Bot, point: Vec3, digging = false): Vec3 | null {
  const state = STATES.get(bot);
  if (!state || !guarding(bot, state)) return null;
  return freePointOnFace(bot, point, clientEyes(bot), digging);
}

/**
 * 28a2: one tick of the anger read's book: where the server has the bot's look against each enderman's eyes (the guard's cone, the
 * game's widened for the head's late yaw and its movement, with the line of sight), stared_at's rise and the tie read then, and
 * which ones read angry at the bot now. The ones the client no longer has are dropped (their spawn brings their flags again).
 */
function readAnger(bot: Bot, state: GazeState): void {
  const me = bot.entity?.position;
  if (!me) return;
  const book = state.anger;
  const now = Date.now();
  const eye = serverEyes(bot, state);
  const dir = state.sent ? packetToVector(state.sent) : null;
  for (const e of Object.values(bot.entities)) {
    if (e.name !== "enderman" || !e.position || e === bot.entity) continue;
    if (dir) {
      const eyes = e.position.offset(0, ENDERMAN_EYE_HEIGHT, 0);
      const delta = eyes.minus(eye);
      const d = delta.norm();
      if (d > 0.3 && d <= GUARD_RANGE && dir.dot(delta.scaled(1 / d)) > Math.cos(guardHalfAngle(d)) && lineOfSight(bot, eye, eyes)) book.met.set(e.id, now);
    }
    const stared = endermanStaredAt(bot, e);
    if (stared && !book.stared.get(e.id)) book.tied.set(e.id, tieNow(bot, e, book, now));
    if (!stared) book.tied.delete(e.id);
    book.stared.set(e.id, stared);
    if (angryAtBot(bot, e, now)) book.angry.set(e.id, now);
  }
  for (const id of book.stared.keys()) if (!bot.entities[id]) {
    book.stared.delete(id);
    book.tied.delete(id);
  }
  for (const [id, t] of book.met) if (now - t > STARE_TIE_MS) book.met.delete(id);
  for (const [id, t] of book.angry) if (now - t > ANGER_KEPT_MS) book.angry.delete(id);
}

/** 28a2: the tie of each enderman with stared_at on, as the book has it (a test's and the record's). */
export function angerBook(bot: Bot): { tied: Record<number, boolean>; angry: number[]; met: number[] } {
  const book = STATES.get(bot)?.anger;
  if (!book) return { tied: {}, angry: [], met: [] };
  return { tied: Object.fromEntries(book.tied), angry: [...book.angry.keys()], met: [...book.met.keys()] };
}

/**
 * Puts the guard under every look of this bot. Called once per bot, with the reach rules
 * (vanilla.ts), so it covers our actions, the reflexes, the pathfinder and mineflayer's own looks.
 */
export function guardGaze(bot: Bot): void {
  if (STATES.has(bot)) return;
  const state: GazeState = {
    enabled: (process.env.GAZE_GUARD ?? "").trim().toLowerCase() !== "off",
    wanted: null,
    sent: null,
    position: null,
    onGround: null,
    source: "unknown",
    turned: new Map(),
    fought: new Map(),
    episode: null,
    episodes: [],
    asAimed: false,
    keptAsAimed: 0,
    anger: { met: new Map(), stared: new Map(), tied: new Map(), angry: new Map() }
  };
  STATES.set(bot, state);
  // 28a2: the anger read's book, every tick (the guard on or not).
  bot.on("physicsTick", () => readAnger(bot, state));

  const note = (cone: StareCone, dir: Vec3, source: string): void => {
    const now = Date.now();
    state.turned.set(source, (state.turned.get(source) ?? 0) + 1);
    const e = state.episode;
    if (e && e.enderman === cone.entity.id && e.source === source && now - e.lastAt < EPISODE_GAP_MS) {
      e.looks += 1;
      e.lastAt = now;
      return;
    }
    closeEpisode();
    const angle = Math.acos(Math.max(-1, Math.min(1, dir.dot(cone.axis)))) / DEG;
    state.episode = { enderman: cone.entity.id, source, looks: 1, ms: 0, distance: Math.round(cone.distance * 10) / 10, angle: Math.round(angle * 10) / 10, startedAt: now, lastAt: now };
  };
  const closeEpisode = (): void => {
    const e = state.episode;
    if (!e) return;
    state.episode = null;
    const episode: GazeEpisode = { enderman: e.enderman, source: e.source, looks: e.looks, ms: e.lastAt - e.startedAt, distance: e.distance, angle: e.angle };
    if (state.episodes.length < 500) state.episodes.push(episode);
    (bot as unknown as EventEmitter).emit("gazeTurned", episode);
  };

  /** The rotation to send for an asked one: itself, or the nearest free one (noted under `record`). */
  const guard = (asked: Rotation, record: string | null): Rotation => {
    if (!guarding(bot, state)) return asked;
    const eye = serverEyes(bot, state);
    const cones = stareCones(bot, eye);
    if (cones.length === 0) return asked;
    const sees = memoSight(bot, eye);
    const dir = packetToVector(asked);
    const hit = coneHit(dir, cones, sees);
    if (!hit) return asked;
    if (record !== null) note(hit, dir, record);
    return vectorToPacket(offTheEyes(dir, cones, sees), asked.yaw);
  };

  const client = bot._client as unknown as { write: (name: string, params: Record<string, unknown>) => void };
  const write = client.write.bind(client);
  client.write = (name: string, params: Record<string, unknown>): void => {
    if (name === "position" || name === "position_look" || name === "look" || name === "flying") {
      const ground = (params.flags as { onGround?: unknown } | undefined)?.onGround ?? params.onGround;
      if (typeof ground === "boolean") state.onGround = ground;
    }
    if ((name === "look" || name === "position_look") && typeof params.yaw === "number" && typeof params.pitch === "number") {
      if (name === "position_look") state.position = new Vec3(params.x as number, params.y as number, params.z as number);
      const wanted = { yaw: params.yaw, pitch: params.pitch };
      state.wanted = wanted;
      const prev = state.sent;
      let safe = guard(wanted, state.source);
      // The server sees a player's view with its head's yaw, which follows the sent yaw a tick late
      // (4n, measured at 60 blocks: a turn of yaw and pitch at once was noticed from 1.0 to 1.6 of
      // the cone, the yaw first and then the pitch only within it). So for a tick the view is the old
      // yaw with the new pitch: if that meets a cone, the yaw goes first, the pitch on the next tick.
      if (prev && Math.abs(prev.pitch - safe.pitch) > 1e-3 && Math.abs(prev.yaw - safe.yaw) > 1e-3) {
        const between = { yaw: prev.yaw, pitch: safe.pitch };
        const yawFirst = { yaw: safe.yaw, pitch: prev.pitch };
        if (guard(between, null) !== between && guard(yawFirst, null) === yawFirst) {
          state.turned.set(`${state.source} [yaw first]`, (state.turned.get(`${state.source} [yaw first]`) ?? 0) + 1);
          safe = yawFirst;
        }
      }
      state.sent = safe;
      // A copy: mineflayer keeps the object it passed as its record of what it sent.
      if (safe !== wanted) params = { ...params, yaw: safe.yaw, pitch: safe.pitch };
    } else if (name === "position" && typeof params.x === "number") {
      state.position = new Vec3(params.x, params.y as number, params.z as number);
    } else if (name === "use_item" && params.rotation && typeof (params.rotation as { x?: unknown }).x === "number") {
      // The server turns the player to a use's rotation (a bow drawn, food, a bucket).
      const rotation = params.rotation as { x: number; y: number };
      const wanted = { yaw: rotation.x, pitch: rotation.y };
      state.wanted = wanted;
      // 11f: the fall reflex's bucket goes as aimed (useAsAimed); the next tick turns the held look off the eyes.
      if (state.asAimed && guard(wanted, null) !== wanted) state.keptAsAimed += 1;
      const safe = state.asAimed ? wanted : guard(wanted, state.source);
      state.sent = safe;
      if (safe !== wanted) params = { ...params, rotation: { x: safe.yaw, y: safe.pitch } };
    }
    write(name, params);
  };

  const sendLook = (r: Rotation): void => {
    state.sent = r;
    // 11f: the ground flag the server has, not the client's of this tick: the tick's handler sends this look after the
    // physics moved the bot and before the tick's position goes, so on a landing tick the client's flag is already true
    // while the server still has the bot in the air. A water clutch's landing died of it: the look said "on the ground"
    // a block and a half over the water just poured (fall damage there), before the position into the water came.
    const onGround = state.onGround ?? bot.entity?.onGround ?? false;
    write("look", { yaw: r.yaw, pitch: r.pitch, onGround, flags: { onGround, hasHorizontalCollision: undefined } });
  };

  bot.on("physicsTick", () => {
    if (state.episode && Date.now() - state.episode.lastAt >= EPISODE_GAP_MS) closeEpisode();
    if (!state.sent || !state.wanted) return;
    // An enderman walked into the look the server has (or the bot moved): turn it off its eyes now.
    if (guard(state.sent, null) !== state.sent) {
      sendLook(guard(state.wanted, `${state.source} [held]`));
      return;
    }
    // The look the bot asked for is free again: give it to it.
    if (!sameRotation(state.sent, state.wanted) && guard(state.wanted, null) === state.wanted) sendLook(state.wanted);
  });

  // Who asks for each look, for the record of turned ones.
  const look = bot.look.bind(bot);
  bot.look = (yaw: number, pitch: number, force?: boolean): Promise<void> => {
    state.source = callerTag();
    return look(yaw, pitch, force);
  };
  // A look at a block's face that would meet an enderman's eyes takes another point of the face.
  const lookAt = bot.lookAt.bind(bot);
  bot.lookAt = (point: Vec3, force?: boolean): Promise<void> => {
    if (point) {
      // Its eyes on purpose: a fight begins (combat.ts's stare).
      for (const e of Object.values(bot.entities)) {
        if (e.name === "enderman" && e.position && e.position.offset(0, ENDERMAN_EYE_HEIGHT, 0).distanceTo(point) <= FIGHT_LOOK) state.fought.set(e.id, Date.now() + FOUGHT_MS);
      }
    }
    const free = guarding(bot, state) && point ? freePointOnFace(bot, point, clientEyes(bot), callerTag().startsWith("digging")) : null;
    return lookAt(free ?? point, force);
  };
  // One the bot hits is fought.
  const raw = bot as unknown as { attack: (target: Entity, swing?: boolean) => void };
  const attack = raw.attack.bind(bot);
  raw.attack = (target, swing) => {
    if (target?.name === "enderman") state.fought.set(target.id, Date.now() + FOUGHT_MS);
    attack(target, swing);
  };
}
