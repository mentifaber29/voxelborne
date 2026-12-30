// Round 12m: the reflexes react only to the mobs the bot knows of (docs/phases/12m.md).
//
// The owner, 2026-11-27 (translated): "the creeper reflex, and the others too, should in the vanilla mode only
// fire when the mobs are in the field of view; when they are near but behind a wall they should not fire; in the open mode
// they should." And later: "though, for open rounds too it makes no sense for the reflexes to detect mobs through
// walls. So for the reflexes it makes no sense, otherwise it does. The reflex fixes can simply be the default, not specific
// to the mode." The finding (12e's stronghold drill): the flee reflex ran 77 times from one creeper behind a wall within 6.
//
// So, in every perception profile, a mob is known to the reflexes' triggers when:
// - seen: a part of its body in the view's frustum with an open line to it (sight.ts entityInView, 11v's: FOV 70 at 16:9,
//   the body's look);
// - kept: seen within KEPT_MS (a glance away does not take a mob from a player who just saw it);
// - heard: a sound of it within HEARD_KNOWN_MS at its place (hearing.ts: the sounds the client got, played at the mob: its
//   own by name, its steps at its feet, a creeper's hiss) with an open line from the eyes to it: a player knows the ground
//   round it, so it knows whether a wall stands between it and the sound. A mob heard behind a wall is turned to (the
//   reflexes' look toward a sound), not reacted to;
// - hit: it hurt the bot within HIT_KNOWN_MS (the server names the attacker), wherever it is;
// - fuse: a creeper whose fuse is lit (its swell, its hiss), wherever it is;
// - reach (13e, the owner's word of 2026-11-28: "Should mobs within sword reach count as known even without
//   sight?" "Yes, within reach"): in the sword's reach, vanilla.ts entityInReach (its box within 3 of the eyes and a free
//   line to it): a player at hand with a mob senses it there, in view or not. A mob within 3 behind a full wall is not in
//   reach (no line: the sword cannot hit it, nor it the bot) and stays unknown. z11q-s6: a wither skeleton 1.4 off behind a
//   wall's corner, its open part above the view, unknown for its first second, its blow first, the bot pushed into the lava.
// - shot (20c, farBlaze.ts `known`; the owner's word of 2026-12-04: "'see' far-off blazes when they shoot fireballs
//   at him, after all they see him too"): a blaze whose small fireball came at the bot within SHOT_KNOWN_MS, at any distance.
//   z20f-s7: a blaze 23 off fired at the bot through the model's mc.wait, unknown, no reaction, the fireball's hit with the
//   shield down and the bot alight.
// - warden (mode5, docs/phases/mode5.md; knob mobKnownKnobs.wardenHeard, MODE5=off the line): a warden heard is known,
//   a wall between or not. The rule above was made for a creeper behind a wall that cannot get at the bot; a warden comes
//   by the ways round the wall and booms through it. The round's run at the fourth city of the tests' seed: after a run
//   from it the body stood where the run had ended, the warden came on through the city's halls, the body turned to its
//   steps and sniffs 16 times in 15 s ("heard 16 blocks away" down to 7, "nothing seen there"), no reaction began until
//   it was in sight 6 blocks off, it roared 0.7 s later at 3.6 blocks, and the bot was dead 25 s after that. A warden's
//   own sound within WARDEN_HEARD_MS at its place makes it known, so that 16f's quiet way begins while it is still far.
// Only the triggers read this (a reaction started or cut, the shield turned beside a program). The model's knowledge, the
// observation, findBlocks, and a reaction's own reading of the mobs it answers are as before, in either profile.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { creakingKnobs, creakingLetBe, CREAKING } from "./creaking";
import { isFusing } from "./creeper";
import { blazeShotAtBot, forgetBlazeShots } from "./farBlaze";
import { forgetShotsHeard } from "./shotSight";
import { soundSource, soundsKept } from "./hearing";
import { nearbyEntities, type EntityInfo } from "./observe";
import { perceptionOf } from "./perception";
import { entityInSight, entityInView } from "./sight";
import { recentHits } from "./threats";
import { entityInReach } from "./vanilla";

/** Seen this lately: still known (a glance away). */
export const KEPT_MS = 3000;
/** A sound of it this fresh, ... */
export const HEARD_KNOWN_MS = 3000;
/** ... this near where it is now (the client plays a mob's sound at the mob; it moves on a little meanwhile). */
export const HEARD_NEAR = 3;
/** Its hit this lately: known wherever it is. */
export const HIT_KNOWN_MS = 3000;
/** A look toward a sound: a hostile's sound this fresh, ... */
export const SOUND_TURN_FRESH_MS = 1500;
/** ... from this near (a quiet sound's reach, hearing.ts QUIET_RANGE). */
export const SOUND_TURN_RANGE = 16;

/** mode5: a warden's own sound this fresh makes it known through walls (its steps come twice a second, its sniffs every few). */
export const WARDEN_HEARD_MS = 5000;
export const mobKnownKnobs = { wardenHeard: (process.env.MODE5 ?? "on").trim().toLowerCase() !== "off" };

export type KnownHow = "seen" | "kept" | "heard" | "hit" | "fuse" | "reach" | "shot";

/** A mob whose sounds are another kind's (the cave spider plays the spider's). */
const SOUNDS_OF: Readonly<Record<string, string>> = { cave_spider: "spider" };
/** A step's sound (a block's own: block.stone.step), played at the walker's feet. */
const STEP = /\.step$/;
/** A death's sound: the mob that made it is gone, so it is no other mob's at that place (the drill: a mob killed where the next stood). */
const DEATH = /\.death$/;
/** Never turned to by a sound: an enderman's look is 11v's (a look at its eyes angers it), the dragon is the program's. */
const NOT_TURNED_TO = new Set(["enderman", "ender_dragon"]);

const seenAt = new WeakMap<Bot, Map<number, number>>();
/** One tick's answers (the same mob is asked by several triggers within a tick). */
const asked = new WeakMap<Bot, { at: number; how: Map<number, KnownHow | null> }>();
const ASKED_FOR_MS = 40;

function seenMap(bot: Bot): Map<number, number> {
  let map = seenAt.get(bot);
  if (!map) {
    map = new Map();
    seenAt.set(bot, map);
  }
  return map;
}

/** What is remembered of the sight of mobs, and the tick's answers, forgotten (tests; a death). */
export function forgetMobs(bot: Bot): void {
  seenAt.delete(bot);
  asked.delete(bot);
  forgetBlazeShots(bot);
  // 20c4 (shotSight.ts): the shots heard and the shooters in view.
  forgetShotsHeard(bot);
}

function distance(a: Vec3Like, b: Vec3Like): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/** The latest sound of this mob within `withinMs` at its place: one of its own (by name) or a step within HEARD_NEAR; or null. */
export function soundOf(bot: Bot, entity: Entity, now = Date.now(), withinMs = HEARD_KNOWN_MS): { t: number; name: string; position: Vec3Like } | null {
  if (!entity.position || !entity.name) return null;
  const own = SOUNDS_OF[entity.name] ?? entity.name;
  let best: { t: number; name: string; position: Vec3Like } | null = null;
  for (const s of soundsKept(bot)) {
    if (now - s.t > withinMs || (best && s.t < best.t)) continue;
    if (DEATH.test(s.name) || distance(s.position, entity.position) > HEARD_NEAR) continue;
    const source = soundSource(s.name);
    if (source !== own && source !== entity.name && !STEP.test(s.name)) continue;
    best = s;
  }
  return best;
}

/** How the reflexes know this mob now (the rules above), or null when they do not. */
export function howKnown(bot: Bot, entity: Entity | undefined, now = Date.now()): KnownHow | null {
  if (!entity?.position || !bot.entity) return null;
  let cache = asked.get(bot);
  if (!cache || Math.abs(now - cache.at) > ASKED_FOR_MS) {
    cache = { at: now, how: new Map() };
    asked.set(bot, cache);
  }
  const before = cache.how.get(entity.id);
  if (before !== undefined) return before;
  const how = readHow(bot, entity, now);
  cache.how.set(entity.id, how);
  return how;
}

function readHow(bot: Bot, entity: Entity, now: number): KnownHow | null {
  // In view first: the sight is noted whatever else makes it known.
  if (entityInView(bot, entity)) {
    seenMap(bot).set(entity.id, now);
    return "seen";
  }
  if (recentHits(bot, HIT_KNOWN_MS, now).some((h) => h.id === entity.id)) return "hit";
  // 20c: a blaze that shoots at the bot sees it, wherever it is (farBlaze.ts).
  if (entity.name === "blaze" && blazeShotAtBot(bot, entity.id, now)) return "shot";
  if (entity.name === "creeper" && isFusing(bot, entity)) return "fuse";
  // 13e: in the sword's reach, in view or not; remembered as a sight is (KEPT_MS), so one that steps out of reach behind the
  // bot is not lost at once.
  if (entityInReach(bot, entity).ok) {
    seenMap(bot).set(entity.id, now);
    return "reach";
  }
  const at = seenMap(bot).get(entity.id);
  if (at !== undefined && now - at <= KEPT_MS) return "kept";
  if (soundOf(bot, entity, now) && entityInSight(bot, entity)) return "heard";
  // mode5: a warden heard, whatever stands between.
  if (mobKnownKnobs.wardenHeard && entity.name === "warden" && soundOf(bot, entity, now, WARDEN_HEARD_MS)) return "heard";
  return null;
}

/** Whether the reflexes know this mob now. */
export function mobKnown(bot: Bot, entity: Entity | undefined, now = Date.now()): boolean {
  return howKnown(bot, entity, now) !== null;
}

/** The entries of a list (nearbyEntities') whose mob the reflexes know now. */
export function knownOnly<T extends { id: number }>(bot: Bot, list: ReadonlyArray<T>, now = Date.now()): T[] {
  return list.filter((e) => mobKnown(bot, bot.entities[e.id], now));
}

/**
 * nearbyEntities' hostiles within `maxDistance` (nearest first) that the reflexes know now. 26a (creaking.ts creakingKnobs.on,
 * docs/phases/26a.md): not a creaking bound to its heart (nothing hurts it: no fight, flight or danger read counts it; the
 * reflexes' face_creaking answers it). In the vanilla profile every creaking is taken as bound (creakingKnobs.shown: what a player
 * knows; the server's bit unread), in open its entity data says.
 */
export function knownHostiles(bot: Bot, maxDistance: number, name?: string, now = Date.now()): EntityInfo[] {
  return knownOnly(bot, nearbyEntities(bot, { kind: "hostile", maxDistance, ...(name ? { name } : {}) }), now).filter((e) => !creakingLetBe(bot.entities[e.id], perceptionOf(bot).mode));
}

/** The ids of the hostiles within `maxDistance` the reflexes do not know now (to leave out of a safety read). */
export function unknownHostileIds(bot: Bot, maxDistance: number, now = Date.now()): Set<number> {
  return new Set(nearbyEntities(bot, { kind: "hostile", maxDistance }).filter((e) => !mobKnown(bot, bot.entities[e.id], now)).map((e) => e.id));
}

/** The tick's note of the sight: every hostile within `range` in view now is remembered as seen (KEPT_MS). */
export function noteSight(bot: Bot, now = Date.now(), range = 32): void {
  if (!bot.entity) return;
  // howKnown notes the ones in view (and keeps the tick's answers for the triggers that ask next).
  for (const e of nearbyEntities(bot, { kind: "hostile", maxDistance: range })) howKnown(bot, bot.entities[e.id], now);
  const map = seenMap(bot);
  for (const [id, t] of map) if (now - t > KEPT_MS * 4 || !bot.entities[id]) map.delete(id);
}

export interface SoundToTurnTo {
  id: number;
  name: string;
  /** Where the sound came from (its body's middle), the point to turn to. */
  point: Vec3;
  /** When it was heard (a sound turned to once is not turned to again), and the sound. */
  t: number;
  sound: string;
  distance: number;
}

/**
 * A hostile heard that the eyes do not see now: the freshest sound (within SOUND_TURN_FRESH_MS, newer than `after`) of a
 * hostile within SOUND_TURN_RANGE that is not in view, not an enderman nor the dragon; or null. The point is the sound's
 * place, not where the mob is now: a player turns to where it heard it.
 */
export function soundToTurnTo(bot: Bot, after: number, now = Date.now()): SoundToTurnTo | null {
  if (!bot.entity) return null;
  let best: SoundToTurnTo | null = null;
  for (const e of nearbyEntities(bot, { kind: "hostile", maxDistance: SOUND_TURN_RANGE })) {
    // 26a (creaking.ts creakingKnobs.noTurn): nor a creaking (a look within 12 wakes it; z26e turned to one twice before it came).
    if (NOT_TURNED_TO.has(e.name) || (creakingKnobs.noTurn && e.name === CREAKING)) continue;
    const entity = bot.entities[e.id];
    if (!entity) continue;
    const s = soundOf(bot, entity, now, SOUND_TURN_FRESH_MS);
    if (!s || s.t <= after || (best && s.t <= best.t)) continue;
    if (entityInView(bot, entity)) continue;
    best = { id: e.id, name: e.name, point: new Vec3(s.position.x, s.position.y + (entity.height ?? 1.8) / 2, s.position.z), t: s.t, sound: s.name, distance: e.distance };
  }
  return best;
}
