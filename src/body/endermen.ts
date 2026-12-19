// The enderman watcher (6k). The owner, 2026-11-20: the warped forest is probably the best place for
// ender pearls, but as for the chickens every enderman met on the way should be killed, so that the
// pearls come sooner and the run does not wait for the warped-forest part for all of them. And (the
// same day): killing one should be easy and safe, with the shield, and safer still with a boat placed
// in the angry enderman's way (caught in it, it cannot teleport and is killed easily), the boat
// picked up again after every kill; a boat that cannot be placed must give the trap up at once and
// never block the plain kill; and no enderman while another mob is hostile toward the bot.
//
// A calm enderman in sight (its eyes, or within reach) within ENDERMAN_RANGE, alone (no other
// enderman within GROUP_RANGE of it, none angry about), with nothing else dangerous about (tidy.ts's
// safety rule: no shooter within 24 or in sight, no other hostile within 10, not hurt for 10 s, health
// 16 or more, not burning; and no other hostile mob in sight within OTHERS_SIGHT, none that hit the bot
// in the last OTHERS_HIT_MS), no lava near, not raining in the overworld (an enderman in the rain
// teleports at every drop), and the bot armed for it (a stone or better sword, armour worth
// MIN_ARMOUR points worn): the bot takes it on. Out of reach it looks it in the eyes until it turns
// angry, then looks at its feet (a stared-at enderman stands still, and within 4 blocks teleports
// away) and waits for it to come. With a boat carried it places the boat in the enderman's way once it
// walks toward the bot (within TRAP_WALK (14), the boat 2.1 or more off the bot across, clear of both); the
// enderman that walks into it sits in it, and the bot strikes it from where its blow cannot reach
// (the boat's box and its own widened by 0.83: 1.82 off the boat's middle across). No boat placed (none
// carried, no ground for it in sight and reach, water, a block in the way, the server placing none on
// one click), not caught, or out of the boat: the plain kill, combat.ts's attack, the shield by the
// mob's kind when one is carried (up until its blow lands, then the sword). The pearl (about 1 kill in
// 2) and then the boat are picked up; a boat left (the fight stopped) is fetched by a later reaction.
// One enderman a reaction; the next once health is back at 16. Never in the End (the End pack's
// fight), a fight, the blaze cage, water or a boat. While it fights, the reflexes stop it as any fight
// of theirs (FIGHTS: at the flee health; a dangerous group near: the flight, the owner's flee-first
// rule), and so does its own rule (another hostile in sight or near, a shooter, another angry
// enderman, burning): the reflexes have the bot then. Between programs always; into a program only
// while it walks or waits (goTo, collect, wait), on the ground, digging and building nothing, with the
// enderman within ENDERMAN_CUT_RANGE, as 6f's chickens (docs/phases/6k.md has the measurements). The
// model's mc.attack on an enderman takes the same way (killEnderman, api.ts). ENDERMAN_WATCH
// (off|between|on, default on) and ENDERMAN_TRAP (off|on, default on) are for the measurements.
//
// 11l, the owner's word (2026-11-26): the hunt of calm endermen is a habit of the End run's profile (bowLock.ts isEndRun:
// a task whose ask names the dragon or the End fight, brain/endRun.ts), as the chickens' (chickens.ts): outside an End run
// the watcher takes on no calm enderman, whatever ENDERMAN_WATCH says (an explicit "on" forces nothing); inside one the
// knob narrows it as before (endermanWatch). What stays every agent's: the defence (the reflexes' fight with an angry one,
// endermanFight.ts, and the climb away at low health: reflexes.ts), the gaze guard (gaze.ts), the nook against a group
// (endermanGroup.ts), the model's mc.attack on one (killEnderman: this file's fight, the boat trap included) and
// mc.pearlHunt (pearlHunt.ts: its own judge, mode "on"), the pickup of a kill's pearl (killLoot.ts), and the fetch of a
// boat a trap left (boatToFetch below: mc.attack's and mc.pearlHunt's traps leave boats in any task; the owner: never
// lose one).
//
// 16r, the owner's word (2026-12-02, watching z16c-s3: mc.pearlHunt searched 8 minutes for a warped forest and took on no
// enderman it walked past, the watcher held "a program runs: pearlHunt" at 30 blocks): the watcher runs always while it is
// safe by its own conditions, not only in a walk or a wait (docs/phases/16r.md). With endermanCutKnobs.every it cuts into
// every program's call but NEVER_CUT's (on or in what the call builds or digs, a boat, water, a portal's transit, lava work,
// the blaze cage, a fight, a bed), the bot free and every condition above as before; mc.pearlHunt only while its own judge
// does not take the endermen (ownEndermanJudge: before a forest is reached on its visit its loop fights nothing, nor in a
// place it left, nor on its way back). The End run's profile (11l) stays: outside one no calm enderman is hunted.
//
// 23a (z23c, snap-bb0c2db4, 164.1 min, in lava in the Nether at (2, 31, 177); docs/phases/23a.md): the boat caught the
// enderman on a band of gravel one block thick over the lava sea (air under it, the lava 2 below), and the walk to the stand
// off the boat (fightTrapped) ran with the usual movements: the plugin set a cobblestone at (2, 33, 177) to make the stand's
// floor, the gravel beside it fell at the update, the floor under the bot with it, and the bot went down into the lava within
// a second with no key pressed toward it (the guard: "no key would touch the lava"). The stand walk now goes on foot as the
// fight's approach does (endermanFight.ts onFoot: no block placed; trapStandKnobs.onFoot, ENDER23A_ARMS=line: as before);
// a stand with no floor is not walked to, the caught one struck from where the bot stands. The hunt itself no longer
// begins on such a floor (endermanFight.ts fallingFloorUnder, the narrow place's new case).
//
// near1 (nearEnderman.ts, docs/phases/near1.md; the owner's word of 2026-12-16 after meal1's look at tobycm9's run 13, where the
// hunt took one calm enderman in 17 of those in view): one in a group is taken as one alone (no sweep reaches another, no other
// is called, no look meets another's eyes); one within NEAR_WITHIN that the bot sees some of in front is walked to on foot and
// struck, its eyes not needed and never looked into, where its own place is clear of lava and edges (placeOf), the first blow
// only from a wide footing with no lava about; at full health a hurt of the last 10 s holds no hunt. A far one is looked at as
// before (its eyes, the bot off a narrow place and lava). nearKnobs (NEAR1=off: the line).
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { countInventory, normalizeDimension } from "../core/worldState";
import { itemEntityIds, pickUpNewDrops } from "./blocks";
import { boatCount, breakAndPickUp, carriedBoat, isBoatEntity, placeBoat, placeable, botView } from "./boatDrop";
import { eyesInWater } from "./breathing";
import { angerKnobs } from "./angerLeft";
import { isEndRun } from "./bowLock";
import { cagePhase } from "./cagePhase";
import { callsInFlight, programCode } from "./calls";
import { CUTTABLE_CALLS } from "./chickens";
import { chooseWeapon, type AttackResult } from "./combat";
import type { ActionContext } from "./context";
import { ComingWatch, endermanKnown, facePoint, fightEnderman, mustDropsNear, mustWords, narrowFooting, onFoot, pickUpMustDrops } from "./endermanFight";
import { floatingFloorAt, floatingFloorKnobs } from "./floatingFloor";
import { ActionError } from "./errors";
import { seenInFront, turnToward, vanillaSight } from "./frontSight";
import { ENDERMAN_EYE_HEIGHT, angryByFlag, angryForBody, lineOfSight, stareOnPurpose, stareOver } from "./gaze";
import { equipUnlocked, gained } from "./items";
import { runGoal } from "./nav";
import { nearbyEntities } from "./observe";
import { readyShield, shieldInOffHand } from "./shield";
import { entityInSight, eyePosition } from "./sight";
import { deathOf, isDead, provoke, recentHits } from "./threats";
import { waitingOnPurpose } from "./standstill";
import { SAFE_CLEAR_OF_OTHERS, SAFE_HEALTH, notSafeToTidy, safetyOf, unsafeReason, whileSafe } from "./tidy";
import { entityInReach } from "./vanilla";
import { NEAR_WITHIN, approachCalm, nearKnobs, notSafeToHunt, strikePlaceAt, walkedTo, type NearKnobs } from "./nearEnderman";

export type EndermanMode = "off" | "between" | "on";

/** ENDERMAN_WATCH: off, between (between programs only) or on (also into a program: 16r every call but NEVER_CUT's, the line a walk or a wait; the default). */
export function endermanMode(env: NodeJS.ProcessEnv = process.env): EndermanMode {
  const v = (env.ENDERMAN_WATCH ?? "").trim().toLowerCase();
  return v === "off" || v === "between" ? v : "on";
}

/**
 * 11l: the hunt's mode for a bot: off outside an End run (the owner's word: not by default; ENDERMAN_WATCH=on does not
 * force it on), inside one the knob's (off, between, on: the default).
 */
export function endermanWatch(endRun: boolean, env: NodeJS.ProcessEnv = process.env): EndermanMode {
  return endRun ? endermanMode(env) : "off";
}

/** ENDERMAN_TRAP: the boat trap on (the default) or off (the plain kill, for the measurements). */
export function trapOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.ENDERMAN_TRAP ?? "").trim().toLowerCase() !== "off";
}

/**
 * An enderman this near (and in sight) is taken on between programs. A look in its eyes reaches it
 * within 64 (the game's range for the stare), and an angry one far off teleports toward its target
 * 16 blocks at a time; so the bound is what the bot sees of it, kept inside the stare's 64.
 */
export const ENDERMAN_RANGE = 48;
/** This near, a program is cut for it (docs/phases/6k.md: what a hunt costs against what a cut costs; 16r: any call but NEVER_CUT's). */
export const ENDERMAN_CUT_RANGE = 32;
/** And no more than this above or below the feet for a cut: the fight's movements build nothing and drop 2 at most. */
export const ENDERMAN_CUT_DY = 8;
/** Another enderman this near the target makes it a group (5f's r2 death: fought with a second one 1.2 blocks off). */
export const GROUP_RANGE = 8;
/** Another angry enderman this near the bot: no new fight (it is the reflexes'). */
export const ANGRY_RANGE = 32;
/** The owner's rule: no other hostile mob in sight this near (a mob that sees the bot comes for it)... */
export const OTHERS_SIGHT = 24;
/** ...and none alive that hit the bot this lately. */
export const OTHERS_HIT_MS = 30_000;
/** Armour points worn at least (iron chestplate and leggings 11, the Nether set 15; leather all over 7). */
export const MIN_ARMOUR = 10;
/** No lava within this across (and 2 below to 1 above the feet): a fight's knockback, a chase's step. */
export const LAVA_CLEAR = 4;
/** The reaction ends at this. */
export const ENDERMAN_HUNT_MS = 60_000;
/** The look in its eyes until it turns angry. */
const STARE_MS = 3_000;
/**
 * 11v: its eyes behind a block this long while looked at (the vanilla profile): the stare is over. The look stays where
 * it was meanwhile (not turned to it through the rock), as a player's waits for it to step out again.
 */
export const STARE_LOST_MS = 1_000;
/** Then the wait for it to come within the shield's reach. */
const COME_MS = 12_000;
/**
 * 13i (z11z-s3: two angry endermen in a pit 7 below, 9 and 13 off, for minutes): an angry one whose distance is not this much
 * shorter within NOT_COMING_MS does not come: the wait for it ends, the fight's own approach (or its end) next.
 */
export const NOT_COMING_BY = 1;
export const NOT_COMING_MS = 4000;
/** 13i: out of reach this long, neither coming nor got to (its distance not NOT_COMING_BY shorter), the hunt's fight ends. */
export const OUT_OF_REACH_END_MS = 6000;
/** 13i: the hunt's (and mc.attack's) fight walks on foot to one out of reach from up to this far (the group's 16). */
export const APPROACH_FROM = 16;
/** Within this it is fought (shield.ts shieldFightFor: a melee mob within 4.5). */
const COME_WITHIN = 4;
/** The fight itself (combat.ts attack). */
const FIGHT_MS = 30_000;
/** One the hunt did not get (it would not turn, it teleported off) is left this long. */
const SKIP_MS = 120_000;
/** No hunt again for this long after one. */
const AGAIN_MS = 5_000;
/** No program cut again for this long after a cut. */
const CUT_AGAIN_MS = 15_000;
/** A program whose code names endermen is the model's own hunt (as 6f's for chickens): left to it. */
const OWN_HUNT = /enderm[ae]n/i;
/**
 * 16r (docs/phases/16r.md): the calls a cut never goes into, whatever the bot's state: on or in what the call builds or digs
 * (pillar, bridge, digDown: its shaft and stair), a boat (boatDown), water (breathe), a portal's transit (enterPortal: in the
 * portal's block, the dimension changing under the fight), lava work (castPortal, obsidian: a cast cut leaves the lava
 * running), the blaze cage (blazeCage, keepSpawner), a fight of the model's (attack, shoot, smashCrystal), a bed (sleep).
 * Every other call is cut as a walk was: the bot free (on the ground, digging, building, sneaking and using the hand for
 * nothing), no lava within 4, no narrow footing, and every other condition of the judge.
 */
export const NEVER_CUT: ReadonlySet<string> = new Set(["pillar", "bridge", "digDown", "boatDown", "breathe", "enterPortal", "castPortal", "obsidian", "blazeCage", "keepSpawner", "attack", "shoot", "smashCrystal", "sleep"]);
/**
 * 16r: `every` true (the owner's word): the cut goes into every call but NEVER_CUT's, mc.pearlHunt while its own judge does
 * not take the endermen; false: the line (6k: a walk or a wait only, CUTTABLE_CALLS), for the server test's arms.
 */
export const endermanCutKnobs = { every: true };
/** 16r: the own judge of the endermen of a call that runs (ownEndermanJudge), by bot. */
const ownJudges = new WeakMap<Bot, () => boolean>();
/** Swords strong enough (40 health: an iron sword 7 hits, a stone one 8, a wooden or golden one 10). */
const SWORDS = /^(netherite|diamond|iron|stone|copper)_sword$/;
/** Armour points by material: helmet, chestplate, leggings, boots. */
const ARMOUR: Record<string, [number, number, number, number]> = {
  leather: [1, 3, 2, 1],
  golden: [2, 5, 3, 1],
  chainmail: [2, 5, 4, 1],
  copper: [2, 4, 3, 1],
  iron: [2, 6, 5, 2],
  diamond: [3, 8, 6, 3],
  netherite: [3, 8, 6, 3]
};
const PIECES = ["helmet", "chestplate", "leggings", "boots"];

// ---- the boat trap -------------------------------------------------------------------------------
/** Half a boat's width (1.375), a player's (0.6) and an enderman's (0.6). */
const BOAT_HALF = 0.6875;
const PLAYER_HALF = 0.3;
const ENDERMAN_HALF = 0.3;
/** A mob's blow reaches its box (with a vehicle's, riding) widened by this across. */
const MOB_REACH = Math.sqrt(2.04) - 0.6;
/** A rider in a boat hits a player whose middle is nearer than this to the boat's middle on both axes. */
export const RIDER_REACH = BOAT_HALF + MOB_REACH + PLAYER_HALF;
/** The boat goes down at least this far off the bot across (out of the caught one's blow, with some room). */
export const TRAP_OFF = 2.1;
/**
 * ...and the enderman, walking toward the bot, within this (beyond 16 it teleports toward its target
 * rather than walking). Measured in 6k's server tests: placed in its way at 14, 3 of 7 caught; at 7, 2
 * of 10; at its feet (within 3.6), 0 of about 8: an angry enderman steps over a boat on land (0.56
 * high, its step 0.6), and the boat seats it only while it is still walking into it.
 */
export const TRAP_WALK = 14;
/** The boat's box this far clear of the enderman's (a boat placed into a mob is refused by the server). */
const TRAP_CLEAR = 0.15;
/** A boat's place this far from the eyes at most (a player's block reach is 4.5). */
const TRAP_REACH = 4.3;
/** Caught in this long after the boat is down, or the plain kill. */
const TRAP_WAIT_MS = 4_000;
/** Where the bot stands to strike the caught one: this far off the boat's middle on one axis. */
const STAND_OFF = 2.5;
/**
 * 23a (z23c, docs/phases/23a.md): the walk to that stand on foot (onFoot: no block placed), as the fight's approach walks.
 * With the usual movements the plugin made the stand's missing floor of a cobblestone beside a band of floating gravel, and
 * the band fell under the bot into the lava. Off: the usual movements (the line).
 */
export const trapStandKnobs = { onFoot: true };
/** The fight at the boat. */
const TRAP_FIGHT_MS = 25_000;
/** Why the watcher holds back is noted at most this often. */
const HELD_NOTE_MS = 5_000;
/** A boat left (the fight stopped) is fetched from this near. */
const FETCH_RANGE = 32;

interface PlacedBoat {
  at: Vec3;
  placedAt: number;
}

interface Book {
  skip: Map<number, number>;
  quietUntil: number;
  cutQuietUntil: number;
  /** Endermen first seen in range and sight (for the record: during a program or between). */
  seen: Set<number>;
  /** The boats the trap placed and has not picked up again, by entity id. */
  boats: Map<number, PlacedBoat>;
  /** Each vehicle's passengers as the server last said (mineflayer keeps no leaving rider's vehicle right). */
  riders: Map<number, number[]>;
  /** Why it last held back with an enderman in sight, when, and the last of those reasons. */
  held: string;
  heldAt: number;
  heldLog: string[];
}

const books = new WeakMap<Bot, Book>();

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) {
    books.set(bot, (book = { skip: new Map(), quietUntil: 0, cutQuietUntil: 0, seen: new Set(), boats: new Map(), riders: new Map(), held: "", heldAt: 0, heldLog: [] }));
    if (typeof bot.on === "function") bot.on("death", () => book!.skip.clear());
    const client = (bot as unknown as { _client?: { on?: (event: string, f: (packet: { entityId: number; passengers: number[] }) => void) => void } })._client;
    client?.on?.("set_passengers", ({ entityId, passengers }) => {
      if (passengers.length === 0) book!.riders.delete(entityId);
      else book!.riders.set(entityId, [...passengers]);
    });
  }
  return book;
}

/** The boat this enderman sits in (by the server's last word on the boat's passengers), or null. */
export function boatOf(bot: Bot, enderman: Entity): Entity | null {
  const book = bookOf(bot);
  for (const [vehicle, riders] of book.riders) {
    if (!riders.includes(enderman.id)) continue;
    const boat = bot.entities[vehicle];
    return boat && isBoatEntity(boat) ? boat : null;
  }
  return null;
}

/** For the trace (runner.ts): what the watcher saw and did. Nothing in the body reads it. */
function note(bot: Bot, data: Record<string, unknown>): void {
  try {
    (bot.emit as (event: string, data: unknown) => boolean)("enderman_watch", data);
  } catch {
    // a listener's trouble is not the watcher's
  }
}

/** The armour points of what is worn (slots 5 to 8: head, chest, legs, feet). */
export function armourPoints(worn: Array<string | null | undefined>): number {
  let points = 0;
  worn.forEach((name, i) => {
    if (!name) return;
    if (name === "turtle_helmet") {
      points += 2;
      return;
    }
    const m = /^([a-z]+)_([a-z]+)$/.exec(name);
    const at = m ? PIECES.indexOf(m[2]) : -1;
    if (m && at === i && ARMOUR[m[1]]) points += ARMOUR[m[1]][at];
  });
  return points;
}

/** Why the bot is not armed for an enderman (a stone or better sword, MIN_ARMOUR points worn), or null. */
export function unarmedFor(carried: string[], worn: Array<string | null | undefined>): string | null {
  if (!carried.some((name) => SWORDS.test(name))) return "no stone or better sword";
  const points = armourPoints(worn);
  return points < MIN_ARMOUR ? `armour worth ${points} points worn (${MIN_ARMOUR} wanted)` : null;
}

export interface EndermanInSight {
  id: number;
  distance: number;
  /** Its height over the bot's feet. */
  dy: number;
  /** Not angry: no target (the game's creepy flag), not provoked by the bot. 28a2 (gaze.ts angryForBody): not angry at the bot. */
  calm: boolean;
  /** Other endermen within GROUP_RANGE of it. */
  crowd: number;
  /** Caught in a boat (an earlier fight's trap): taken on angry or not, it cannot come nor teleport. */
  trapped?: boolean;
  /** near1: false for one seen without its eyes (in sight and in front within NEAR_WITHIN): walked to, never looked at. */
  eyes?: false;
}

/**
 * The endermen the bot sees within `range`, nearest first, alive and not left (skip); calm or not. near1: one seen without its
 * eyes (endermanSeen's "body") is marked `eyes: false`.
 */
export function endermenInSight(bot: Bot, range: number, now = Date.now(), sees: (bot: Bot, entity: Entity) => boolean | "body" = endermanSeen): EndermanInSight[] {
  const book = bookOf(bot);
  for (const [id, until] of book.skip) if (now >= until) book.skip.delete(id);
  const here = bot.entity.position;
  const all = Object.values(bot.entities).filter((e) => e.name === "enderman" && e.position && !isDead(bot, e));
  const out: EndermanInSight[] = [];
  for (const entity of all) {
    const distance = entity.position.distanceTo(here);
    if (distance > range || book.skip.has(entity.id)) continue;
    const seen = sees(bot, entity);
    if (!seen) continue;
    const crowd = all.filter((o) => o !== entity && o.position.distanceTo(entity.position) <= GROUP_RANGE).length;
    const calm = !angryForBody(bot, entity);
    const trapped = boatOf(bot, entity) !== null;
    out.push({ id: entity.id, distance: Math.round(distance * 10) / 10, dy: Math.round((entity.position.y - here.y) * 10) / 10, calm, crowd, ...(trapped ? { trapped } : {}), ...(seen === "body" ? { eyes: false as const } : {}) });
  }
  return out.sort((a, b) => a.distance - b.distance);
}

/**
 * In sight: its eyes (what a stare needs), or any of it within the sword's reach. 11v: a calm one in the vanilla profile
 * only in front (frontSight.ts seenInFront: some of it in the view's frustum, an open line to it). near1 (`near`): within
 * NEAR_WITHIN some of it in sight and in front is enough ("body": walked to and struck, never looked in the eyes).
 */
export function endermanSeen(bot: Bot, entity: Entity, knobs: Pick<NearKnobs, "near"> = nearKnobs): boolean | "body" {
  if (!entityInSight(bot, entity)) return false;
  const eyes = lineOfSight(bot, eyePosition(bot), entity.position.offset(0, ENDERMAN_EYE_HEIGHT, 0)) || entityInReach(bot, entity).ok;
  const body = !eyes && knobs.near && entity.position.distanceTo(bot.entity.position) <= NEAR_WITHIN;
  if (!eyes && !body) return false;
  if (!seenInFront(bot, entity)) return false;
  return eyes ? true : "body";
}

/**
 * The owner's rule: why another mob counts as hostile toward the bot now (one in `except` aside), or
 * null: a hostile one in sight within OTHERS_SIGHT or within 10 at all (a provoked neutral one, an angry
 * enderman among them), or one still alive that hit the bot within OTHERS_HIT_MS.
 */
export function othersHostile(bot: Bot, except: ReadonlySet<number> = new Set(), now = Date.now()): string | null {
  for (const e of nearbyEntities(bot, { kind: "hostile", maxDistance: OTHERS_SIGHT })) {
    if (except.has(e.id)) continue;
    const entity = bot.entities[e.id];
    if (!entity || isDead(bot, entity)) continue;
    if (e.distance <= SAFE_CLEAR_OF_OTHERS) return `${e.name} ${Math.round(e.distance)} blocks away`;
    if (entityInSight(bot, entity)) return `${e.name} in sight ${Math.round(e.distance)} blocks away`;
  }
  for (const hit of recentHits(bot, OTHERS_HIT_MS, now).reverse()) {
    if (except.has(hit.id)) continue;
    const entity = bot.entities[hit.id];
    if (!entity || isDead(bot, entity) || (entity as { type?: string }).type === "player") continue;
    return `${hit.name} hit the bot ${Math.round((now - hit.t) / 1000)} s ago`;
  }
  return null;
}

/** What the watcher weighs, from the bot (endermenWanted) or a test. */
export interface EndermanWatchState {
  mode: EndermanMode;
  dimension: string;
  /** A program runs; the mc calls it has in flight (calls.ts). */
  busy: boolean;
  calls: string[];
  /** The running program names endermen: the model's own hunt, not cut. */
  ownHunt: boolean;
  /** 16r: a call that runs takes the endermen by its own judge now (ownEndermanJudge: mc.pearlHunt in a forest reached): not cut. */
  ownJudge?: boolean;
  /** On the ground, digging, building, sneaking and using the hand for nothing: a cut does no harm now. */
  free: boolean;
  fighting: boolean;
  caged: boolean;
  wet: boolean;
  riding: boolean;
  raining: boolean;
  /** Why the bot is not armed for it (unarmedFor), or null. */
  unarmed: string | null;
  now: number;
  quietUntil: number;
  cutQuietUntil: number;
  /** The endermen in sight within ENDERMAN_RANGE, nearest first. */
  endermen: EndermanInSight[];
  /** Why it is not safe (tidy.ts's rule, then the owner's: no other mob hostile); asked late, it costs the most. */
  unsafe: () => string | null;
  /** Lava within LAVA_CLEAR; asked last. */
  lavaNear: () => boolean;
  /** 10l: the range of a fight between programs (default ENDERMAN_RANGE; the pearl hunt's look reaches the stare's 64). */
  range?: number;
  /** 10l: why the footing is narrow (lava or a deadly drop beside the feet: no stare there), or null; asked after lavaNear. */
  narrow?: () => string | null;
  /**
   * 10u: another enderman angry at the bot that the profile knows of (in sight, heard or its hit; within ANGRY_RANGE) beside
   * `target`, or null; asked once the target is chosen, before the safety. `endermen` holds those in sight only: one angry
   * behind the bot or behind the rock, only heard, is not among them, and the fight's own rule (huntUnsafe) stopped the
   * stare it began 0.1 to 0.6 s in, its eyes left on the target (z10m-s7, 174.98 to 178.97: four such stares, four more
   * endermen angry, three of them at the bot at 179.0).
   */
  angryOther?: (target: number) => string | null;
  /**
   * near1: why the place of a near one (walked to and struck) is no place for its fight (nearEnderman.ts strikePlaceAt at its
   * feet: lava within LAVA_CLEAR, a narrow footing), or null; asked for each near one in turn, nearest first.
   */
  placeOf?: (id: number) => string | null;
}

export interface EndermanCall {
  why: string;
  /** It cuts into the running program. */
  cut: boolean;
  target: number;
  distance: number;
  /** "boat": a boat the trap left, to fetch (target is the boat). */
  kind?: "enderman" | "boat";
  /**
   * 13i: the hunt's fight at one of a pair in full gear (endermanGroup.ts angryPairInGear, asked again at each check): the
   * other angry enderman of the pair is no stop (it is the next one); a third one is.
   */
  pair?: (bot: Bot) => boolean;
}

/** Whether to take an enderman on now, and which; null when not. */
export function judgeEndermen(s: EndermanWatchState, knobs: NearKnobs = nearKnobs): EndermanCall | null {
  const r = judgeEndermenWhy(s, knobs);
  return typeof r === "string" ? null : r;
}

/** As judgeEndermen, with the reason when not (for the trace and the tests). */
export function judgeEndermenWhy(s: EndermanWatchState, knobs: NearKnobs = nearKnobs): EndermanCall | string {
  if (s.mode === "off") return "off";
  if (s.dimension !== "overworld" && s.dimension !== "the_nether") return `in ${s.dimension}`;
  if (s.fighting) return "a fight under way";
  if (s.caged) return "the blaze cage";
  if (s.wet) return "in water";
  if (s.riding) return "riding";
  if (s.now < s.quietUntil) return "quiet after a hunt";
  if (s.raining && s.dimension === "overworld") return "rain";
  if (s.endermen.length === 0) return "no enderman in sight";
  if (s.unarmed) return s.unarmed;
  let cut = false;
  if (s.busy) {
    if (s.mode !== "on") return "a program runs (the between mode)";
    if (s.now < s.cutQuietUntil) return "a program runs, cut again too soon";
    if (!s.free) return "a program runs, the bot not free";
    // 16r: every call but NEVER_CUT's (and no call whose own judge takes the endermen now); the line: a walk or a wait.
    const held = cutHeldBy(s.calls, s.ownJudge === true);
    if (held) return `a program runs: ${held}`;
    if (s.ownHunt) return "the program's own hunt";
    cut = true;
  }
  // An angry one about (not one caught in a boat) is the reflexes' (or a group's): no second fight beside it.
  const angry = s.endermen.find((e) => !e.calm && !e.trapped && e.distance <= ANGRY_RANGE);
  if (angry) return `an angry enderman ${Math.round(angry.distance)} blocks away`;
  const within = s.endermen.filter((e) => (e.calm || e.trapped) && (cut ? e.distance <= ENDERMAN_CUT_RANGE && Math.abs(e.dy) <= ENDERMAN_CUT_DY : e.distance <= (s.range ?? ENDERMAN_RANGE)));
  if (within.length === 0) return cut ? "none within the cut's range and height" : "none within range";
  // near1 (nearEnderman.ts): `group`, one in a group taken as one alone; `near`, one within NEAR_WITHIN walked to and struck
  // (its eyes not needed) where its own place is clear (placeOf), nearest first; one further off looked at, its eyes seen.
  const direct = (e: EndermanInSight): boolean => !e.trapped && walkedTo(e.distance, e.calm, knobs);
  const pool = within.filter((e) => (knobs.group || e.crowd === 0) && (e.eyes !== false || direct(e)));
  if (pool.length === 0) return within.some((e) => e.crowd > 0) ? "a group: another enderman by each" : "none within range";
  let target: EndermanInSight | undefined;
  let placeHeld: string | null = null;
  for (const e of pool) {
    const place = direct(e) ? (s.placeOf?.(e.id) ?? null) : null;
    if (place) {
      placeHeld ??= `the enderman ${Math.round(e.distance)} blocks away stands where no fight is to be had: ${place}`;
      continue;
    }
    target = e;
    break;
  }
  if (!target) return placeHeld ?? "none within range";
  // 10u: no look in a calm one's eyes the fight's own rule would stop at once (another angry one known about).
  const other = s.angryOther?.(target.id) ?? null;
  if (other) return other;
  const unsafe = s.unsafe();
  if (unsafe) return unsafe;
  // near1: the bot's own place holds back only a look in a far one's eyes; a near one is walked to (its place asked above).
  if (!direct(target)) {
    if (s.lavaNear()) return "lava near";
    // 10l, the owner's word: no enderman made angry on a narrow place (z10a-s5 died on a lava bridge with one angry).
    const narrow = s.narrow?.();
    if (narrow) return `a narrow place: ${narrow}`;
  }
  const others = s.endermen.length - 1;
  const what = target.trapped ? "an enderman caught in a boat" : "an enderman";
  const company = target.crowd > 0 ? `, ${target.crowd} other${target.crowd === 1 ? "" : "s"} within ${GROUP_RANGE} of it` : ", alone";
  const why = `${what} in sight ${Math.round(target.distance)} blocks away${company}${others > 0 ? ` (${others} other${others === 1 ? "" : "s"} further off)` : ""}${cut ? `, cutting into the program's ${s.calls.join(", ")}` : ""}`;
  return { why, cut, target: target.id, distance: target.distance };
}

/** near1: why a near one's own place is no place for its fight (nearEnderman.ts strikePlaceAt at its feet), or null. */
export function endermanPlace(bot: Bot, id: number): string | null {
  const e = bot.entities[id];
  if (!e?.position) return null;
  return strikePlaceAt((p) => bot.blockAt(p), e.position, bot.health, LAVA_CLEAR);
}

/**
 * Why the running program's calls hold a cut back now (the bot's own state aside), or null. 16r (`every`): a call of
 * NEVER_CUT, or a call whose own judge takes the endermen now (`ownJudge`); the line (6k): any call but a walk or a wait
 * (CUTTABLE_CALLS). None in flight (between two calls, a moment): held, as before. Pure.
 */
export function cutHeldBy(calls: readonly string[], ownJudge: boolean, every = endermanCutKnobs.every): string | null {
  if (calls.length === 0) return "between its calls";
  if (!every) return calls.every((c) => CUTTABLE_CALLS.has(c)) ? null : calls.join(", ");
  const never = calls.filter((c) => NEVER_CUT.has(c));
  if (never.length > 0) return never.join(", ");
  return ownJudge ? `${calls.join(", ")}, its own judge on the endermen` : null;
}

/**
 * 16r: a call that takes the endermen by its own judge says so while it runs (mc.pearlHunt, pearlHunt.ts: `judges` true with a
 * forest reached on its visit, not in a place it left): the watcher's cut steps back while `judges()` holds. Returns the
 * call's end (the judge forgotten, unless another call put its own in meanwhile).
 */
export function ownEndermanJudge(bot: Bot, judges: () => boolean): () => void {
  ownJudges.set(bot, judges);
  return () => {
    if (ownJudges.get(bot) === judges) ownJudges.delete(bot);
  };
}

/** 16r: whether a call's own judge takes the endermen now (ownEndermanJudge); false with none, or one that throws. */
export function ownJudgeNow(bot: Bot): boolean {
  const judges = ownJudges.get(bot);
  if (!judges) return false;
  try {
    return judges() === true;
  } catch {
    return false;
  }
}

/** Lava within LAVA_CLEAR across, from 2 below the feet to 1 above. */
export function lavaNear(bot: Bot, radius = LAVA_CLEAR): boolean {
  const feet = bot.entity.position.floored();
  for (let dy = -2; dy <= 1; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        const name = bot.blockAt(feet.offset(dx, dy, dz))?.name;
        if (name === "lava") return true;
      }
    }
  }
  return false;
}

function wornNames(bot: Bot): Array<string | null> {
  return [5, 6, 7, 8].map((slot) => bot.inventory.slots[slot]?.name ?? null);
}

/** A boat the trap left (no living rider) to fetch now: between programs, when it is safe. */
function boatToFetch(bot: Bot, book: Book): EndermanCall | null {
  const here = bot.entity.position;
  for (const [id, placed] of book.boats) {
    const boat = bot.entities[id];
    if (!boat || !isBoatEntity(boat)) {
      // Gone from where the bot sees it: broken, or the bot far off (kept, it may come back in range).
      if (placed.at.distanceTo(here) <= 12) {
        book.boats.delete(id);
        note(bot, { boat: "gone", at: placed.at });
      }
      continue;
    }
    const riders = (book.riders.get(id) ?? []).filter((r) => bot.entities[r] && !isDead(bot, bot.entities[r]));
    if (riders.length > 0) continue;
    const distance = boat.position.distanceTo(here);
    if (distance > FETCH_RANGE) continue;
    return { why: `the trap's boat left ${Math.round(distance)} blocks away`, cut: false, target: id, distance: Math.round(distance * 10) / 10, kind: "boat" };
  }
  return null;
}

/**
 * The watcher's look this tick (Reflexes.tick, before the chickens): a fight to start, a boat to fetch, or null. The fetch
 * is every agent's (ENDERMAN_WATCH=off aside); the fight with a calm enderman only an End run's (11l).
 */
export function endermenWanted(bot: Bot, host: { busy: boolean; fighting: boolean; hand: { locked: boolean } }): EndermanCall | null {
  const knob = endermanMode();
  if (knob === "off" || !bot.entity) return null;
  const dimension = normalizeDimension(bot.game?.dimension);
  if (dimension !== "overworld" && dimension !== "the_nether") return null;
  const book = bookOf(bot);
  const now = Date.now();
  // A boat the trap left (a fight stopped): fetched between programs, or cutting into a walk or a wait
  // before the walk takes the bot out of its range (6k's server test: two boats left behind when the
  // night's mobs stopped the fight; the owner's word: never lose one).
  if (book.boats.size > 0 && !host.fighting && now >= book.quietUntil && !(bot as unknown as { vehicle?: unknown }).vehicle) {
    const calls = host.busy ? callsInFlight(bot) : [];
    // 16r: into the calls the hunt cuts into (a trap's boat left in a long call is not walked away from either).
    const cuttable = !host.busy || (knob === "on" && cutHeldBy(calls, ownJudgeNow(bot)) === null && !!bot.entity.onGround && !host.hand.locked);
    const fetch = cuttable ? boatToFetch(bot, book) : null;
    if (fetch && !notSafeToTidy(bot) && !othersHostile(bot)) return { ...fetch, cut: host.busy };
  }
  // 11l, the owner's word: the hunt of calm endermen only in an End run; outside one the watcher looks at none (an angry
  // one is the reflexes', a hunt the model's: mc.attack, mc.pearlHunt).
  const mode = endermanWatch(isEndRun(bot));
  if (mode === "off") return null;
  const endermen = endermenInSight(bot, ENDERMAN_RANGE, now);
  const calls = host.busy ? callsInFlight(bot) : [];
  for (const e of endermen) {
    if (book.seen.has(e.id)) continue;
    book.seen.add(e.id);
    note(bot, { seen: e.id, distance: e.distance, calm: e.calm, crowd: e.crowd, dimension, during: host.busy ? calls.join(",") || "program" : "between" });
  }
  if (endermen.length === 0) return null;
  const pf = bot.pathfinder as unknown as { isBuilding?: () => boolean; isMining?: () => boolean } | undefined;
  const free =
    !!bot.entity.onGround && !bot.targetDigBlock && !pf?.isBuilding?.() && !pf?.isMining?.() && !host.hand.locked && !bot.usingHeldItem && !bot.getControlState?.("sneak");
  const judged = judgeEndermenWhy({
    mode,
    dimension,
    busy: host.busy,
    calls,
    ownHunt: host.busy && OWN_HUNT.test(programCode(bot) ?? ""),
    ownJudge: host.busy && ownJudgeNow(bot),
    free,
    fighting: host.fighting,
    caged: cagePhase(bot) !== null,
    wet: eyesInWater(bot) || (bot.entity as unknown as { isInWater?: boolean }).isInWater === true,
    riding: !!(bot as unknown as { vehicle?: unknown }).vehicle,
    raining: !!bot.isRaining,
    unarmed: unarmedFor(Object.keys(countInventory(bot.inventory.slots)), wornNames(bot)),
    now,
    quietUntil: book.quietUntil,
    cutQuietUntil: book.cutQuietUntil,
    endermen,
    // near1 (nearEnderman.ts notSafeToHunt, `hurtFull`): at full health a hurt of the last 10 s holds no hunt.
    unsafe: () => notSafeToHunt(bot) ?? othersHostile(bot, new Set(endermen.filter((e) => e.trapped).map((e) => e.id))),
    lavaNear: () => lavaNear(bot),
    narrow: () => narrowFooting(bot),
    angryOther: (target) => angryOther(bot, target),
    placeOf: (id) => endermanPlace(bot, id)
  });
  if (typeof judged === "string") {
    // Why it holds back, for the trace and the tests: noted when it changes, at most every 5 s.
    if (judged !== book.held && now - book.heldAt >= HELD_NOTE_MS) {
      book.held = judged;
      book.heldAt = now;
      book.heldLog.push(`${new Date(now).toISOString().slice(11, 19)} ${judged}`);
      if (book.heldLog.length > 50) book.heldLog.shift();
      note(bot, { held: judged, endermen: endermen.length });
    }
    return null;
  }
  book.held = "";
  if (judged.cut) book.cutQuietUntil = now + CUT_AGAIN_MS;
  return judged;
}

/** The watcher's last reasons for holding back (for a test's diagnostics). */
export function heldLog(bot: Bot): string[] {
  return [...bookOf(bot).heldLog];
}

/**
 * Why the fight is to stop, by the watcher's own rule (the reflexes have theirs): the gathering's
 * safety with the target left out and without the hurt and the health it takes (the reflexes end a
 * losing fight at the flee health), the owner's (no other mob hostile toward the bot), and no other
 * angry enderman within ANGRY_RANGE that is not caught in a boat.
 */
export function huntUnsafe(bot: Bot, target: number, pair?: (bot: Bot) => boolean): string | null {
  if (!bot.entity) return "not in the world";
  const except = new Set([target]);
  // 13i: one of a pair fought in full gear: the other angry enderman (its hit too) is the next one, not a stop.
  const paired = pair ? pair(bot) : false;
  if (paired) for (const e of Object.values(bot.entities)) if (e.name === "enderman" && angryForBody(bot, e)) except.add(e.id);
  const why = unsafeReason({ ...safetyOf(bot, except), health: SAFE_HEALTH, msSinceHurt: Number.POSITIVE_INFINITY }) ?? othersHostile(bot, except);
  if (why) return why;
  return paired ? null : angryOther(bot, target);
}

/**
 * Another enderman angry at the bot within ANGRY_RANGE, `target` aside, that the profile knows of (10l), not caught in a boat; why, or
 * null. 28a2 (gaze.ts angryByFlag): angry at the bot, not at an endermite or the dragon (the line: the game's flag alone).
 */
export function angryOther(bot: Bot, target: number): string | null {
  const here = bot.entity.position;
  for (const e of Object.values(bot.entities)) {
    if (e.name !== "enderman" || e.id === target || !e.position || isDead(bot, e)) continue;
    const d = e.position.distanceTo(here);
    // 10l: one the profile knows of (vanilla: in sight, heard, or its hit), not one behind the rock.
    if (d <= ANGRY_RANGE && angryByFlag(bot, e) && !boatOf(bot, e) && endermanKnown(bot, e)) return `another enderman angry ${Math.round(d)} blocks away`;
  }
  return null;
}

async function pause(ctx: ActionContext, ms: number): Promise<void> {
  if (ctx.signal.aborted) throw new ActionError("aborted", String(ctx.signal.reason ?? "aborted"));
  await new Promise((resolve) => setTimeout(resolve, ms));
  if (ctx.signal.aborted) throw new ActionError("aborted", String(ctx.signal.reason ?? "aborted"));
}

/** What the trap did, for the record. */
export interface TrapNote {
  /** Tried at all (a boat carried, the trap on, the enderman coming). */
  tried: boolean;
  /** Why it was given up, if it was. */
  why?: string;
  placed: boolean;
  caught: boolean;
  /** The boat back in the inventory after the fight. */
  back?: boolean;
}

interface Fought {
  killed: boolean;
  /** 10l: the shield fight's own line. */
  fight?: string;
  /** Why it was left (it would not turn, it went off, the fight's error). */
  left?: string;
  error?: unknown;
  stared: boolean;
  /** near1: walked to on foot (a near calm one), no look in its eyes. */
  walked?: boolean;
  pearls: number;
  trap: TrapNote;
  collected: Record<string, number>;
}

const r2 = (v: number): number => Math.round(v * 100) / 100;

/** The larger of the two distances across (x and z): how boxes on the ground clear each other. */
function across(a: { x: number; z: number }, b: { x: number; z: number }): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));
}

/**
 * Where on the line from the bot to the enderman the boat goes (x and z), or why none: TRAP_OFF or
 * more off the bot across (so the caught one cannot reach it from the boat, 1.82), its box TRAP_CLEAR
 * clear of the enderman's, as near the bot as that allows.
 */
export function trapSpot(bot: { x: number; z: number }, enderman: { x: number; z: number }): { x: number; z: number } | string {
  const dx = enderman.x - bot.x;
  const dz = enderman.z - bot.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-6) return "the enderman on the bot";
  for (let a = 1; a <= d; a += 0.05) {
    const p = { x: bot.x + (dx / d) * a, z: bot.z + (dz / d) * a };
    if (across(p, bot) < TRAP_OFF) continue;
    if (across(p, enderman) < BOAT_HALF + ENDERMAN_HALF + TRAP_CLEAR) return `the enderman too near (${d.toFixed(1)} blocks) for a boat between`;
    return p;
  }
  return `the enderman too near (${d.toFixed(1)} blocks) for a boat between`;
}

/** The top of the ground the boat goes on at (x, z): a full block at the feet's level or one below or above, room over it. */
function trapGround(bot: Bot, at: { x: number; z: number }): { floor: Vec3; aim: Vec3 } | string {
  const feetY = Math.floor(bot.entity.position.y + 0.01);
  for (const y of [feetY - 1, feetY - 2, feetY]) {
    const floor = new Vec3(Math.floor(at.x), y, Math.floor(at.z));
    const block = bot.blockAt(floor);
    const above = bot.blockAt(floor.offset(0, 1, 0));
    if (!block || !above) return "the ground there is not loaded";
    if (block.name === "water" || above.name === "water" || block.name === "lava" || above.name === "lava") return `${above.name === "water" || block.name === "water" ? "water" : "lava"} where the boat would go`;
    if (block.boundingBox !== "block") continue;
    const shapes = (block as unknown as { shapes?: number[][] }).shapes ?? [];
    const top = Math.max(0, ...shapes.map((s) => s[4]));
    if (top < 0.99 || above.boundingBox === "block") continue;
    const aim = new Vec3(at.x, y + 1, at.z);
    const room = placeable(botView(bot, false), aim);
    if (room) return room;
    return { floor, aim };
  }
  return "no flat ground for the boat between the bot and the enderman";
}

/**
 * The trap: a boat placed on the ground in the angry enderman's way (it walks toward the bot), one
 * click; the server placing none, or nothing that fits, gives the trap up at once. Then up to
 * TRAP_WAIT_MS for it to walk into the boat (the server seats a mob that touches a boat no player
 * steers). Returns what happened; the boat (if placed) is in the book until it is picked up.
 */
async function setTrap(ctx: ActionContext, entity: Entity, trap: TrapNote): Promise<Entity | null> {
  const { bot } = ctx;
  const book = bookOf(bot);
  trap.tried = true;
  const boatName = carriedBoat(bot);
  if (!boatName) {
    trap.why = "no boat carried";
    return null;
  }
  if (eyesInWater(bot) || (bot.entity as unknown as { isInWater?: boolean }).isInWater) {
    trap.why = "the bot in water";
    return null;
  }
  const spot = trapSpot(bot.entity.position, entity.position);
  if (typeof spot === "string") {
    trap.why = spot;
    return null;
  }
  const ground = trapGround(bot, spot);
  if (typeof ground === "string") {
    trap.why = ground;
    return null;
  }
  if (eyePosition(bot).distanceTo(ground.aim) > TRAP_REACH) {
    trap.why = `the boat's place ${eyePosition(bot).distanceTo(ground.aim).toFixed(1)} from the eyes, beyond reach`;
    return null;
  }
  let boat: Entity;
  try {
    boat = await placeBoat(ctx, { floor: ground.floor }, ground.aim, boatName, 1);
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    trap.why = error instanceof Error ? error.message.replace(/^boatDown: /, "") : String(error);
    return null;
  }
  trap.placed = true;
  book.boats.set(boat.id, { at: boat.position.clone(), placedAt: Date.now() });
  note(bot, { trap: "placed", boat: boat.id, at: { x: r2(boat.position.x), y: r2(boat.position.y), z: r2(boat.position.z) }, enderman: { x: r2(entity.position.x), z: r2(entity.position.z) } });
  const weapon = chooseWeapon(bot);
  if (weapon) await equipUnlocked(ctx, weapon).catch(() => undefined);
  const until = Date.now() + TRAP_WAIT_MS;
  let face: Vec3 | null = entity.position.clone();
  while (Date.now() < until) {
    if (boatOf(bot, entity)?.id === boat.id) {
      trap.caught = true;
      return boat;
    }
    if (!bot.entities[entity.id] || isDead(bot, entity)) break;
    // At the bot already (it went round the boat): the plain kill.
    if (across(entity.position, bot.entity.position) < 1.6) break;
    // 11v: in the vanilla profile faced where it is seen (or at hand), else where it was heard or seen last.
    face = facePoint(bot, entity, face);
    if (face) await bot.lookAt(face.offset(0, 0.1, 0), true);
    await pause(ctx, 50);
  }
  trap.why = "it did not walk into the boat";
  return boat;
}

/** Strikes the enderman caught in `boat` from STAND_OFF off the boat's middle, out of its blow; true when it died. */
async function fightTrapped(ctx: ActionContext, entity: Entity, boat: Entity, timeoutMs = TRAP_FIGHT_MS): Promise<boolean> {
  const { bot } = ctx;
  const weapon = chooseWeapon(bot);
  if (weapon && bot.heldItem?.name !== weapon) await equipUnlocked(ctx, weapon);
  const until = Date.now() + timeoutMs;
  let lastSwing = 0;
  let movedAt = 0;
  while (Date.now() < until) {
    if (deathOf(bot, entity.id) || isDead(bot, entity)) return true;
    if (!bot.entities[entity.id]) return false;
    if (boatOf(bot, entity)?.id !== boat.id) return false;
    const off = across(bot.entity.position, boat.position);
    const reach = entityInReach(bot, entity);
    // Within its blow, or out of the sword's reach: to a stand STAND_OFF off on the axis toward the bot.
    if ((off < RIDER_REACH + 0.1 || !reach.ok) && Date.now() - movedAt > 1500) {
      movedAt = Date.now();
      const dx = bot.entity.position.x - boat.position.x;
      const dz = bot.entity.position.z - boat.position.z;
      const along = new Vec3(boat.position.x + Math.sign(dx || 1) * STAND_OFF, bot.entity.position.y, boat.position.z);
      const aside = new Vec3(boat.position.x, bot.entity.position.y, boat.position.z + Math.sign(dz || 1) * STAND_OFF);
      const stands = Math.abs(dx) >= Math.abs(dz) ? [along, aside] : [aside, along];
      // 23a (floatingFloor.ts, floatingFloorKnobs.stepOff; the owner's word after z23c): no stand over a floating falling block
      // (the bot would stand still on it): the other axis's, else no walk (the strike from where it is, in reach).
      const stand = floatingFloorKnobs.stepOff ? stands.find((s) => !floatingFloorAt((p) => bot.blockAt(p), s)) : stands[0];
      if (stand) {
        const standGoal = new goals.GoalBlock(Math.floor(stand.x), Math.floor(stand.y + 0.01), Math.floor(stand.z));
        const walk = trapStandKnobs.onFoot ? onFoot(ctx, standGoal, 3000, "a stand off the caught enderman") : runGoal(ctx, standGoal, 3000, "a stand off the caught enderman");
        await walk.catch((error: unknown) => {
          if (error instanceof ActionError && error.code === "aborted") throw error;
        });
        continue;
      }
    }
    if (reach.ok && Date.now() - lastSwing >= 650) {
      await bot.lookAt(reach.point, true);
      try {
        bot.attack(entity);
        lastSwing = Date.now();
      } catch {
        // turned out of reach: the next round
      }
    }
    await pause(ctx, 50);
  }
  return false;
}

/** After the fight: the boat broken and picked up (when nothing sits in it), the count checked. */
async function fetchBoat(ctx: ActionContext, boat: Entity, trap?: TrapNote): Promise<boolean> {
  const { bot } = ctx;
  const book = bookOf(bot);
  const riders = (book.riders.get(boat.id) ?? []).filter((r) => bot.entities[r] && !isDead(bot, bot.entities[r]));
  if (riders.length > 0 || !bot.entities[boat.id]) return false;
  const before = boatCount(bot);
  const back = await breakAndPickUp(ctx, boat, before + 1).catch((error: unknown) => {
    if (ctx.signal.aborted) throw error;
    return false;
  });
  if (!bot.entities[boat.id]) book.boats.delete(boat.id);
  if (trap) trap.back = back;
  note(bot, { boat: back ? "back" : "not back", id: boat.id, boats: boatCount(bot) });
  return back;
}

/**
 * One enderman: out of reach, a look in its eyes until it turns angry (STARE_MS), then a look at its
 * feet while it comes (COME_MS), the boat trap set in its way once it walks; caught, the fight at the
 * boat; else the fight (combat.ts attack, the shield rule within 4.5). The drops and the boat picked up.
 */
async function fightOne(ctx: ActionContext, id: number, o: { heal?: boolean; fightMs?: number } = {}): Promise<Fought> {
  const { bot } = ctx;
  const trap: TrapNote = { tried: false, placed: false, caught: false };
  const entity = bot.entities[id];
  let walked = false;
  const empty = (left: string, stared = false): Fought => ({ killed: false, left, stared, pearls: 0, trap, collected: {}, ...(walked ? { walked } : {}) });
  if (!entity || isDead(bot, entity)) return empty("gone before the fight");
  let stared = false;
  const before = countInventory(bot.inventory.slots);
  const knownDrops = itemEntityIds(bot);
  let lastKnown = entity.position.clone();
  const near = (): boolean => entity.position.distanceTo(bot.entity.position) <= COME_WITHIN || entityInReach(bot, entity).ok;
  let boat: Entity | null = boatOf(bot, entity);
  if (boat) trap.caught = true;
  let killed = false;
  let error: unknown;
  let foughtText = "";
  try {
    // near1 (nearEnderman.ts, `near`): a calm one within NEAR_WITHIN is walked to on foot until it is in the sword's reach, its
    // eyes never looked into (the owner: for near ones the look is not needed). Not got to, one whose eyes are in sight from
    // where the walk ended is looked at as a far one is (the eval's first try: one 14 off walked toward 4.3 s, "no nearer",
    // and left where the line had stared at it), with the far one's rules for the bot's place; else it is left (the skip list).
    if (!boat && !near() && walkedTo(entity.position.distanceTo(bot.entity.position), !angryForBody(bot, entity))) {
      walked = true;
      const why = await approachCalm(ctx, entity);
      if (why) {
        const there = !!bot.entities[id] && !isDead(bot, entity);
        if (!there || angryForBody(bot, entity) || !lineOfSight(bot, eyePosition(bot), entity.position.offset(0, ENDERMAN_EYE_HEIGHT, 0))) return empty(why);
        if (lavaNear(bot)) return empty(`${why}; no look in its eyes with lava near`);
      }
    }
    if (!boat && !near()) {
      // 10l, the owner's word: no enderman made angry on a narrow place (lava or a deadly drop beside the feet).
      const narrow = !angryForBody(bot, entity) ? narrowFooting(bot) : null;
      if (narrow) return empty(`no look in its eyes on a narrow place (${narrow})`);
      stared = true;
      // 11v, the owner's word: in the vanilla profile the look is turned to its eyes as a player turns it (eased, at a
      // hand's speed: frontSight.ts turnToward), not snapped there, and held on them only while they are in sight (the
      // game's own rule for the stare: the player's line of sight to its eyes). The look of 3 s counts from the turn's end.
      const vanilla = vanillaSight(bot);
      let until = Date.now() + STARE_MS;
      let turned = false;
      let lostSince = 0;
      let lost = false;
      const eyesOf = (): Vec3 => entity.position.offset(0, ENDERMAN_EYE_HEIGHT, 0);
      try {
        while (!angryByFlag(bot, entity) && !near() && Date.now() < until) {
          if (!bot.entities[id] || isDead(bot, entity)) return empty("gone while looked at", stared);
          if (vanilla) {
            if (!lineOfSight(bot, eyePosition(bot), eyesOf())) {
              // Its eyes behind a block: the look stays where it is (not on its eyes through the rock); over after a moment.
              lostSince ||= Date.now();
              if (Date.now() - lostSince >= STARE_LOST_MS) {
                lost = true;
                break;
              }
            } else {
              lostSince = 0;
              stareOnPurpose(bot, id);
              const t = Date.now();
              const ticks = await turnToward(bot, eyesOf(), ctx.signal);
              if (ticks > 2) until += Date.now() - t;
            }
          } else await bot.lookAt(eyesOf(), true);
          // 10k: the stare is a wait of its own (standstill.ts).
          await waitingOnPurpose(bot, "the stare at an enderman", () => pause(ctx, 100));
        }
        turned = angryByFlag(bot, entity) || near();
      } finally {
        // 10u (z10m-s7): a stare that ends with it calm (stopped from outside, given up, gone) takes the eyes off its eyes at
        // once. The hunt's stop rule cut four stares 0.1 to 0.6 s in and nothing turned the head after: the game's 5 ticks
        // of a look were met in the hunt's wait of a second after each, and each of the four turned angry.
        if (!turned) await lookOffEyes(bot, entity);
      }
      if (!turned) return empty(lost ? "its eyes went out of sight while looked at" : "it did not turn on the bot in a look of 3 s", stared);
      // Angry now: the reflexes take it for hostile; its eyes are left (stared at it stands, within 4 it teleports off).
      provoke(bot, entity);
      const comes = Date.now() + COME_MS;
      let face: Vec3 | null = entity.position.clone();
      // 13i: one that does not come is not waited for (its distance not NOT_COMING_BY shorter within NOT_COMING_MS).
      const coming = new ComingWatch(NOT_COMING_BY, NOT_COMING_MS);
      while (!near() && Date.now() < comes) {
        if (!bot.entities[id] || isDead(bot, entity)) break;
        if (coming.stalled(entity.position.distanceTo(bot.entity.position), Date.now())) break;
        // 10l: only where the profile knows it (vanilla: in sight, heard, its hit); out of sight it is not turned to.
        const known = endermanKnown(bot, entity);
        if (known) lastKnown = entity.position.clone();
        // 11v: faced where it is seen (or at hand), else where it was heard or seen last; not through the rock.
        if (known) face = facePoint(bot, entity, face);
        // Walking toward the bot (within TRAP_WALK it no longer teleports toward it): the boat in its way.
        if (known && trapOn() && !trap.tried && entity.position.distanceTo(bot.entity.position) <= TRAP_WALK) {
          boat = await setTrap(ctx, entity, trap);
          if (trap.caught) break;
          continue;
        }
        // 10l: the shield up as it comes near (its blow at arrival lands before a shield raised then is up: 5 ticks).
        if (known && entity.position.distanceTo(bot.entity.position) <= 7 && (trap.tried || !trapOn()) && !bot.usingHeldItem && (shieldInOffHand(bot) || (await readyShield(bot).catch(() => false)))) bot.activateItem(true);
        await bot.lookAt((vanilla ? (face ?? lastKnown) : known ? entity.position : lastKnown).offset(0, 0.1, 0), true);
        await pause(ctx, 100);
      }
    }
    if (boat && trap.caught && bot.entities[id] && !isDead(bot, entity)) {
      lastKnown = entity.position.clone();
      killed = await fightTrapped(ctx, entity, boat, o.fightMs ?? TRAP_FIGHT_MS);
      if (killed) lastKnown = entity.position.clone();
    }
    if (!killed && bot.entities[id] && !isDead(bot, entity)) {
      // A calm one at hand: the first blow is the bot's (the shield fight waits for its swing, and a calm one
      // never swings; a look in its eyes this near would send it off as it turns).
      if (!angryForBody(bot, entity)) {
        // near1: that blow only from a wide footing with no lava about (a walk to a near one may end at an edge or by lava).
        const place = nearKnobs.near ? strikePlaceAt((p) => bot.blockAt(p), bot.entity.position, bot.health, LAVA_CLEAR) : null;
        if (place) return empty(`no first blow from here: ${place}`, stared);
        await firstBlow(ctx, entity);
      }
      // 10l, the owner's word: the shield up until its blow lands, the sword at once after it (endermanFight.ts); known
      // only by the profile's rule, no chase through the rock, no step on a narrow place.
      // 13i: one out of reach that neither comes nor is got to on foot ends the fight (the hunt leaves it a while); one that
      // does not come is walked to on foot from up to APPROACH_FROM (the drill's two stood 12 and 14 off, the run's 9 to 10).
      // anger1 (angerLeft.ts, tobyclara1 run 16): the hunt's fight steps out of the enderman's push where its blow carries the bot
      // over a deadly edge (16q's step, as fight_close's), at its start and after each of its swings.
      const fought = await fightEnderman(ctx, id, { timeoutMs: o.fightMs ?? FIGHT_MS, notComingMs: OUT_OF_REACH_END_MS, approachWithin: APPROACH_FROM, rimStep: angerKnobs.step });
      foughtText = fought.text;
      killed = fought.killed || !!deathOf(bot, id) || isDead(bot, entity);
    } else if (!killed && (deathOf(bot, id) || isDead(bot, entity))) killed = true;
  } catch (e) {
    if (ctx.signal.aborted) throw e;
    error = e;
  }
  if (killed) {
    // The drops of a kill at the boat (attack picks up its own; again does no harm).
    await waitForGone(ctx, id);
    await pickUpNewDrops(ctx, lastKnown, knownDrops).catch((e: unknown) => {
      if (ctx.signal.aborted) throw e;
    });
  }
  if (boat && bot.entities[boat.id]) await fetchBoat(ctx, boat, trap);
  const collected = gained(before, countInventory(bot.inventory.slots));
  const pearls = collected.ender_pearl ?? 0;
  if (!killed) return { killed: false, left: error instanceof Error ? error.message : error ? String(error) : foughtText || "it lives", error, stared, pearls, trap, collected, ...(walked ? { walked } : {}) };
  return { killed: true, stared, pearls, trap, collected, ...(walked ? { walked } : {}), ...(foughtText ? { fight: foughtText } : {}) };
}

/**
 * 10u: the eyes off an enderman's eyes: at its feet (the angle to its eyes from there, 2.45 / d, stays wider than the
 * game's stare, 0.025 / d off the line, at any distance under 120), or down at the ground when it is gone. Never throws.
 */
export async function lookOffEyes(bot: Bot, entity: Entity | undefined): Promise<void> {
  try {
    if (entity?.position && bot.entities[entity.id]) {
      if (vanillaSight(bot)) {
        // 11v: the stare over with it calm: its cone guarded again (a look round after must not meet its eyes); with its
        // eyes behind a block there is no stare to end and nothing to turn to through the rock.
        stareOver(bot, entity.id);
        if (!lineOfSight(bot, eyePosition(bot), entity.position.offset(0, ENDERMAN_EYE_HEIGHT, 0))) return;
      }
      await bot.lookAt(entity.position.offset(0, 0.1, 0), true);
    } else if (bot.entity) await bot.look(bot.entity.yaw, -0.8, true);
  } catch {
    // the look is the cosmetic part of a fight that ended: nothing to stop for
  }
}

async function waitForGone(ctx: ActionContext, id: number): Promise<void> {
  const until = Date.now() + 1500;
  while (ctx.bot.entities[id] && Date.now() < until) await pause(ctx, 50);
}

/** One hit with the best weapon, where a player's would land (the reach rule), off its eyes. */
async function firstBlow(ctx: ActionContext, entity: Entity): Promise<void> {
  const { bot } = ctx;
  const weapon = chooseWeapon(bot);
  if (weapon && bot.heldItem?.name !== weapon) await equipUnlocked(ctx, weapon);
  const until = Date.now() + 3000;
  while (Date.now() < until && bot.entities[entity.id] && !isDead(bot, entity)) {
    const reach = entityInReach(bot, entity);
    if (reach.ok) {
      await bot.lookAt(reach.point, true);
      provoke(bot, entity);
      try {
        bot.attack(entity);
      } catch {
        // out of reach as it turned: the fight below goes to it
      }
      return;
    }
    await pause(ctx, 100);
  }
}

/** Takes on the enderman the watcher chose (call.target), while the watcher's own rule holds (huntUnsafe); or fetches a boat left. */
export async function huntEnderman(ctx: ActionContext, call: Pick<EndermanCall, "target" | "distance" | "cut" | "kind" | "pair">): Promise<string> {
  const { bot } = ctx;
  const book = bookOf(bot);
  if (call.kind === "boat") {
    const boat = bot.entities[call.target];
    try {
      const back = boat ? await fetchBoat(ctx, boat) : false;
      return back ? `the trap's boat picked up again (${boatCount(bot)} carried)` : `the trap's boat not picked up (${boatCount(bot)} carried)`;
    } finally {
      book.quietUntil = Date.now() + AGAIN_MS;
    }
  }
  const t0 = Date.now();
  const from = bot.health;
  const boatsFrom = boatCount(bot);
  let lowest = bot.health;
  const track = (): void => {
    lowest = Math.min(lowest, bot.health);
  };
  bot.on("health", track);
  let fought: Fought | undefined;
  let stopped: string | null = null;
  const lastSeen = bot.entities[call.target]?.position?.clone() ?? null;
  let pickup: Awaited<ReturnType<typeof pickUpMustDrops>> | null = null;
  try {
    const run = await whileSafe(ctx, (safe) => fightOne(safe, call.target), (b) => huntUnsafe(b, call.target, call.pair));
    if (run.stopped) stopped = run.stopped;
    fought = run.value;
    // 10l, the owner's word ("ALWAYS pick up pearls"): the pearl of a kill picked up whatever stopped the fight's own
    // pickup (z10a-s5 at 203.0: the kill's room request for it was aborted with the fight by "wither_skeleton 24 blocks
    // away", and the hunt walked on), room made for it (makeRoom.ts must), the call waiting for it.
    const died = deathOf(bot, call.target);
    if ((fought?.killed || died) && !ctx.signal.aborted) {
      const at = died?.position ?? bot.entities[call.target]?.position ?? lastSeen;
      if (at && mustDropsNear(bot, at, 8).length > 0) pickup = await pickUpMustDrops(ctx, at, { radius: 8 });
      if (fought && !fought.killed && died) fought.killed = true;
    }
  } catch (error) {
    // The reaction stopped from outside (its time, the flee health, a dangerous group, a death): said, not thrown.
    if (!ctx.signal.aborted) throw error;
    stopped = String(ctx.signal.reason ?? "stopped");
  } finally {
    bot.removeListener("health", track);
    book.quietUntil = Date.now() + AGAIN_MS;
  }
  if (fought && pickup) fought.pearls += pickup.picked.ender_pearl ?? 0;
  // 10l: "no pearl dropped" only when none lies where it died (z10a-s5 said it of pearls left lying for want of a slot).
  const lying = fought?.killed ? mustDropsNear(bot, deathOf(bot, call.target)?.position ?? lastSeen ?? bot.entity.position, 8).filter((d) => d.name === "ender_pearl") : [];
  if (fought && !fought.killed) book.skip.set(call.target, Date.now() + SKIP_MS);
  const seconds = Math.round((Date.now() - t0) / 100) / 10;
  const r1 = (v: number): number => Math.round(v * 10) / 10;
  const trap = fought?.trap;
  note(bot, {
    hunt: call.cut ? "cut" : "between",
    target: call.target,
    distance: call.distance,
    killed: !!fought?.killed,
    pearls: fought?.pearls ?? 0,
    stared: !!fought?.stared,
    ...(fought?.walked ? { walked: true } : {}),
    trap: trap ?? null,
    boats: { from: boatsFrom, to: boatCount(bot) },
    health: { from: r1(from), lowest: r1(lowest), to: r1(bot.health) },
    seconds,
    left: fought?.left ?? null,
    stopped,
    ...(fought?.fight ? { fight: fought.fight } : {}),
    ...(pickup ? { pickup: { picked: pickup.picked, left: pickup.left, room: pickup.room } } : {}),
    ...(lying.length ? { pearlsLying: lying.length } : {})
  });
  const health = `health ${Math.round(from)} to ${Math.round(bot.health)} (lowest ${Math.round(lowest)})`;
  const trapText = !trap?.tried ? "" : trap.caught ? `, caught in a boat${trap.back === false ? " (the boat not picked up yet)" : ""}` : trap.placed ? `, the boat placed but not walked into (${trap.back === false ? "not picked up yet" : "picked up again"})` : `, no boat trap (${trap.why})`;
  const pearlText = fought && fought.pearls > 0 ? `picked up ${fought.pearls} ender_pearl` : lying.length > 0 ? `an ender_pearl lying at (${Math.round(lying[0].position.x)}, ${Math.round(lying[0].position.y)}, ${Math.round(lying[0].position.z)}) not picked up${pickup ? ` (${mustWords(pickup)})` : ""}` : "no pearl dropped";
  if (fought?.killed) return `killed the enderman ${Math.round(call.distance)} blocks away in ${seconds} s${trapText}, ${pearlText}${pickup && fought.pearls > 0 && pickup.room.length ? ` (room: ${pickup.room.join("; ")})` : ""}; ${health}`;
  return `the enderman ${Math.round(call.distance)} blocks away not killed in ${seconds} s${trapText}: ${stopped ? `stopped: ${stopped}` : (fought?.left ?? "")}; ${health}`;
}

/**
 * The model's mc.attack on an enderman (api.ts): the watcher's way (the look, the trap, the shield),
 * refused while another mob is hostile toward the bot (the owner's rule) unless this one is angry at
 * the bot already, and stopped (thrown) the moment another one turns up: the reflexes have the bot then.
 */
export async function killEnderman(ctx: ActionContext, id: number, options: { timeoutMs?: number; heal?: boolean } = {}): Promise<AttackResult & { trapped?: boolean }> {
  const { bot } = ctx;
  const entity = bot.entities[id];
  if (!entity) throw new ActionError("not_found", `no entity with id ${id} nearby`);
  const calm = !angryForBody(bot, entity);
  const others = (b: Bot): string | null => othersHostile(b, new Set([id])) ?? angryOther(b, id);
  if (calm) {
    const why = others(bot);
    if (why) throw new ActionError("failed", `no fight with an enderman while another mob is hostile toward the bot (${why}): deal with that one first, or wait`);
  }
  const run = await whileSafe(ctx, (safe) => fightOne(safe, id, { heal: options.heal ?? true, fightMs: options.timeoutMs ?? 60000 }), (b) => (calm ? others(b) : null));
  if (run.stopped) throw new ActionError("failed", `the fight with the enderman stopped: ${run.stopped}; the reflexes deal with it`);
  const fought = run.value!;
  if (!fought.killed) {
    if (fought.error instanceof ActionError) throw fought.error;
    throw new ActionError("failed", `the enderman lives: ${fought.left ?? "the fight ended"}`);
  }
  return { killed: "enderman", collected: fought.collected, ...(fought.trap.caught ? { trapped: true } : {}) };
}

/**
 * The enderman an mc.attack target names (an id, or { name: "enderman" } for the nearest within its
 * maxDistance, 16), in the overworld or the Nether; null for anything else (the End's endermen are
 * the End pack's, fought as before).
 */
export function endermanTarget(bot: Bot, target: unknown): number | null {
  const dimension = normalizeDimension(bot.game?.dimension);
  if (dimension !== "overworld" && dimension !== "the_nether") return null;
  if (typeof target === "number") return bot.entities[target]?.name === "enderman" ? target : null;
  const spec = target as { name?: unknown; maxDistance?: number } | null;
  if (!spec || spec.name !== "enderman") return null;
  return nearbyEntities(bot, { name: "enderman", maxDistance: spec.maxDistance ?? 16 })[0]?.id ?? null;
}

/** For a test: the book's skip list, quiet times and boats cleared. */
export function resetEndermanWatch(bot: Bot): void {
  books.delete(bot);
}

/** The trap's boats not picked up yet (for a test and the record). */
export function boatsOut(bot: Bot): number {
  return bookOf(bot).boats.size;
}

/** The ids of the trap's boats not picked up yet. */
export function leftBoats(bot: Bot): number[] {
  return [...bookOf(bot).boats.keys()];
}
