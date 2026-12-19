// Round 8v, the owner's word (2026-11-23, translated): "Probably holding the shield up blocks it from attacking properly,
// so it stands in one place and only blocks. ... For a few it makes sense to always keep the shield up until an arrow hits
// (and no further arrow from another one is in the air), then sprint at one skeleton and kill it at once (until it is dead,
// without another skeleton's arrow stopping it; being hit by that one is accepted), then the same again: block, kill, and so
// on. With little health he should run away at once at certain health limits, and when too many stand in a group, avoid
// them at once. In the flight he should zigzag, without the shield reflex blocking the escape ... When his health is really
// critical he should wall himself in as fast as possible if he can, best by placing blocks, not by digging."
//
// So against the walking shooters of the skeleton kind (a skeleton, a stray, a bogged, a parched), and only them: the
// answer by their number and the health (shooterAnswer, pure), the fight's cycle (fightShooters: the shield up until an
// arrow has struck it and none is in the air, then a sprint at one and the sword until it is dead, no shield meanwhile),
// and the flight's zigzag (zigzag). The limits are the round's measurements (docs/phases/8v.md). Before, the guard reflex
// held the shield up standing while a bow was drawn at the bot and the defend reflex's chase raised it at every draw, so
// a skeleton backing off (the game's skeleton walks back from a target within 7.5) was never caught.
import type { Bot } from "mineflayer";
import { goals, type Movements } from "mineflayer-pathfinder";
import type { Entity } from "prismarine-entity";
import type { Vec3 } from "vec3";
import { sleep, type ActionContext } from "./context";
import { cooldownMs, fightingMovements } from "./combat";
import { dropOnTheWay, enterFight } from "./fightEdge";
import { stopNavigation } from "./nav";
import { holdAtRim } from "./rimGuard";
import { drawingAt, incomingProjectile, isProjectile, readyShield, shieldInOffHand, strike, letGoOfJump, takeGuardShield } from "./shield";
import { cycleTakes } from "./piglinBolts";
import { deathOf, isDead } from "./threats";
import { entityInReach } from "./vanilla";

/** The walking shooters of the skeleton kind: the cycle's mobs (pillagers, blazes and ghasts keep their rules). */
export const SKELETON_KINDS: ReadonlySet<string> = new Set(["skeleton", "stray", "bogged", "parched"]);

/**
 * The round's limits (docs/phases/8v.md, measured on easy, full iron or an iron chestplate and boots, a shield, an iron
 * sword): the cycle killed 1 to 8 skeletons at full health every time (the lowest 17.5), and each one cost about 1.4 health
 * in full iron (from 10: 3 of them to 5.9, 5 to 3.1; from 4.6 three of them killed it after two), about 2 with part armour.
 * So it fights while the health is above the walls' plus what the skeletons in sight will cost (`perSkeleton` by the
 * armour); at that or less it runs at once (the owner's "at certain health limits"), and from more than `fightMax` (the
 * most measured) at once whatever the health. At `wallsAt` the walls (4.6 to 20 with three about, one hit; at 10 none).
 * `fight` off gives the line's rules (the guard, the defend's chase, the flight at the low-health branch). `runAt`, set,
 * replaces the limit by count (the measurements' knob).
 */
export const shooterKnobs = {
  fight: (process.env.SKELETON_FIGHT ?? "on").trim().toLowerCase() !== "off",
  /**
   * The flight's zigzag (the owner's word): measured (docs/phases/8v.md, three skeletons at full health, three flights each)
   * it slowed the flight and drew more arrows than a straight one: a step to the side every 9 ticks 17 arrows in 112 s of
   * flight, a 3-tick step every 9 ticks 5 in 75 s, straight 1 in 40 s. So off by default, the owner's to decide;
   * SKELETON_ZIGZAG=on switches it on (the 3-tick shape, zigzagKnobs).
   */
  zigzag: (process.env.SKELETON_ZIGZAG ?? "off").trim().toLowerCase() === "on",
  fightMax: numberKnob(process.env.SKELETON_FIGHT_MAX, 8),
  runAt: process.env.SKELETON_RUN_AT === undefined || process.env.SKELETON_RUN_AT.trim() === "" ? null : numberKnob(process.env.SKELETON_RUN_AT, 0),
  wallsAt: numberKnob(process.env.SKELETON_WALLS_AT, 6),
  /**
   * 8v2 (docs/phases/8v2.md; the owner's word of 2026-12-05 on 20a3's open point 4: "a round of its own, measure first"): the walls at
   * `wallsAt` where the bot stands, both the tick's answer and the cut of a flight from them (reflexes.ts, "critical health: the
   * walls first"). On: 8v's. SKELETON_LOW_WALLS=off, the measure's other arm: no walls at `wallsAt`, the flight on (with a
   * shield, as at the run's health; with none the line's rules), a flight from them not cut for the walls.
   */
  lowWalls: (process.env.SKELETON_LOW_WALLS ?? "on").trim().toLowerCase() !== "off",
  perSkeleton: { full: 1.5, part: 2.5, none: 3 } as Record<"full" | "part" | "none", number>
};

/** The health at or below which the bot runs from `shooters` skeletons with `armour` (pure): the walls' plus their cost. */
export function runAtFor(shooters: number, armour: "full" | "part" | "none", knobs: typeof shooterKnobs = shooterKnobs): number {
  return knobs.runAt ?? knobs.wallsAt + knobs.perSkeleton[armour] * shooters;
}

/** A knob from the environment for the measurements (SKELETON_FIGHT_MAX and the like), else its value. */
function numberKnob(raw: string | undefined, fallback: number): number {
  const v = Number((raw ?? "").trim());
  return raw !== undefined && raw.trim() !== "" && Number.isFinite(v) ? v : fallback;
}

/** A shooter this near in sight counts (a skeleton shoots from 16). */
export const SHOOTER_SIGHT = 16;
/** Another hostile this near (not of the skeleton kind, not a creeper further than its own reflex's range): the other rules. */
export const OTHERS_NEAR = 10;

/**
 * Round 8v3 (docs/phases/8v3.md), the owner's word (2026-12-05, on 19e3's question 5: "a narrow fix would make the
 * two readings agree"). The tick started the cycle with a blaze hovering in sight out of the sword's reach not among the others
 * (reflexes.ts `hittable`: a hovering shooter counts only within reach); the cycle's own stop counted it (every hostile within
 * OTHERS_NEAR in reach or in sight: a blaze's fireballs reach the bot from there) and ended the cycle at its first look ("the
 * other rules now"). 19e3's drill on z19g-s8's fortress (p1c-1: a skeleton on a ledge out of reach, a blaze 5 off, both in
 * sight): 42 starts, each ended at once, 33 cuts of the walk, the portal not reached. `agree`: the start reads the others as
 * the stop does, so a cycle that would end at once is not started; the tick's other rules go on (the blaze's, the line's for
 * the skeleton beside a walk, the walk). Who the bot fights is not changed beyond that. CYCLESTART8V3=off gives the line.
 */
export const cycleStartKnobs = { agree: (process.env.CYCLESTART8V3 ?? "on").trim().toLowerCase() !== "off" };

/**
 * 8v3: whether the tick holds back the cycle it answered with (pure): with the knob on and `others` (the hostiles the cycle's
 * stop counts now, by its own reading) not empty, the trace's words naming the nearest; else null (the cycle starts as before).
 */
export function cycleHeld(others: ReadonlyArray<{ name: string; distance: number }>, skeleton: string, knobs: typeof cycleStartKnobs = cycleStartKnobs): string | null {
  if (!knobs.agree || others.length === 0) return null;
  const o = [...others].sort((a, b) => a.distance - b.distance)[0];
  const more = others.length > 1 ? ` (and ${others.length - 1} more)` : "";
  return `8v's cycle not started at the ${skeleton}: ${o.name} ${Math.round(o.distance * 10) / 10} off${more}, within ${OTHERS_NEAR} in reach or in sight, would end it at once (its stop's reading); the other rules`;
}

/**
 * Round 8v4 (docs/phases/8v4.md), the owner's word (2026-12-05, on 8v3's questions 2 and 3; the coordinator's 186
 * and 187). 8v3's drill on the field of a skeleton on a ledge out of reach and a blaze 5 off on its stand:
 * - Q186, "yes, a round": "also hold the cycle's start while a blaze within 10 is known to the reflexes but out of sight just now:
 *   seen within the last seconds, or its fireball came". 8v3's wait case (its fix arm): behind take_cover's two blocks or a block
 *   aside, out of the blaze's sight, both readings counted no other, the cycle started; its kill phase stepped toward the skeleton
 *   out of the cover into the blaze's sight, and its stop ended it 0.7 to 1.5 s later; then the salvo, take_cover, the cycle again,
 *   about every 9 s (12 of the 16 starts). `cycle`: the start held too while a blaze within OTHERS_NEAR is known to the reflexes
 *   (mobKnown.ts: seen within KEPT_MS, its fireball at the bot within farBlaze.ts SHOT_KNOWN_MS, its hit) though the stop's
 *   reading (in reach or in sight) does not count it now. The stop itself is unchanged. `seenMs`: "seen within the last seconds"
 *   read too as the cycle's own reading of the others (its start's and its stop's: in reach or in sight within OTHERS_NEAR)
 *   counting it within this long, the blaze's salvo period (farBlaze.ts SHOT_KNOWN_MS). The drill's cover case with mobKnown
 *   alone (`seenMs` 0): the blaze behind the bot is not in the view while the kill phase faces the skeleton, so the stop's end
 *   left it unknown, and the cycle started again 0.7 to 8.5 s after each end (28 starts in 6 reps against the line's 17).
 * - Q187, "yes, a round": "no defend walk to a skeleton out of reach while a blaze within 10 is in sight". With the cycle held (8v3)
 *   the skeleton's arrow started the defend, which walked to the ledge's foot (5 to 17 s, a step dug into the ledge) and left the
 *   bot there in the blaze's line until the model's next call; there take_cover "found no cover nearby" at each salvo and cut the
 *   model's wait each time (8v3's wait case: 22 take_cover cuts against the line's 3). `defend`: a skeleton of the kind out of
 *   the sword's reach is not the defend's while a blaze within OTHERS_NEAR the reflexes know of is in sight, a shield carried: the
 *   program goes on, the guard's shield beside it (shieldBeside, and between programs the guard) meets the arrows, the blaze's
 *   rules (its cover, its guard) go on. One in the sword's reach is fought as before; another mob at hand is the defend's as with
 *   no attacker. With no shield the line's (the defend's chase, 18d's cover), the owner's to decide.
 * - `defendKnown` (with `defend`; the round's drill, its cover case: behind a wall from the blaze, the cycle held by `cycle`, the
 *   skeleton's arrow started the defend, whose walk to the ledge's foot took the bot out of the cover into the blaze's line): the
 *   defend held too while the blaze within OTHERS_NEAR is known out of sight, as `cycle` reads it. Beyond the owner's "in sight";
 *   measured both ways (docs/phases/8v4.md), a question to him.
 * Off (BESIDEBLAZE8V4_CYCLE=off, BESIDEBLAZE8V4_DEFEND=off): 8v3 as merged. BESIDEBLAZE8V4_DEFEND_KNOWN=off: the defend held for a
 * blaze in sight only. BESIDEBLAZE8V4_SEEN_MS=0: known by mobKnown.ts alone (the round's first series).
 */
export const besideBlazeKnobs = {
  cycle: (process.env.BESIDEBLAZE8V4_CYCLE ?? "on").trim().toLowerCase() !== "off",
  defend: (process.env.BESIDEBLAZE8V4_DEFEND ?? "on").trim().toLowerCase() !== "off",
  defendKnown: (process.env.BESIDEBLAZE8V4_DEFEND_KNOWN ?? "on").trim().toLowerCase() !== "off",
  seenMs: numberKnob(process.env.BESIDEBLAZE8V4_SEEN_MS, 10_000)
};

/** 8v4: a blaze about the bot as the reflexes read it now. */
export interface BlazeBeside {
  name: string;
  distance: number;
  /** In the sword's reach or in sight (the cycle's stop's reading of the others). */
  inSight: boolean;
  /** Known to the reflexes (mobKnown.ts: seen, kept, heard, hit, its shot, in reach), or counted by the cycle's reading of the others within `seenMs`. */
  known: boolean;
}

/**
 * 8v4 (besideBlazeKnobs.seenMs, pure): whether a blaze the cycle's reading of the others last counted at `countedAt` (ms) is still
 * known to the hold at `now`: within `seenMs`; never with `seenMs` 0 (mobKnown.ts alone).
 */
export function blazeCountedLately(countedAt: number | undefined, now: number, knobs: { seenMs: number } = besideBlazeKnobs): boolean {
  return countedAt !== undefined && knobs.seenMs > 0 && now - countedAt <= knobs.seenMs;
}

function nearestBlaze(blazes: ReadonlyArray<BlazeBeside>, inSight: boolean): BlazeBeside | null {
  return [...blazes].filter((b) => b.name === "blaze" && b.known && b.inSight === inSight && b.distance <= OTHERS_NEAR).sort((a, b) => a.distance - b.distance)[0] ?? null;
}

/**
 * 8v4 (Q186): whether the tick holds back the cycle it answered with for a blaze known out of sight (pure): with `cycle` on, a
 * blaze within OTHERS_NEAR the reflexes know of that the stop's reading does not count now (not in reach nor in sight), the
 * trace's words naming it; else null (8v3's reading decides, as before).
 */
export function cycleHeldByBlaze(blazes: ReadonlyArray<BlazeBeside>, skeleton: string, knobs: typeof besideBlazeKnobs = besideBlazeKnobs): string | null {
  if (!knobs.cycle) return null;
  const b = nearestBlaze(blazes, false);
  if (!b) return null;
  return `8v's cycle not started at the ${skeleton}: a blaze ${Math.round(b.distance * 10) / 10} off known out of sight (seen a moment ago or its fireball came), within ${OTHERS_NEAR}: its kill phase would step into its line; the other rules`;
}

/**
 * 8v4 (Q187): whether the defend at `target` is held for a blaze (pure): with `defend` on, a skeleton of the kind out of the sword's
 * reach, a shield carried, a blaze within OTHERS_NEAR the reflexes know of in sight (with `defendKnown`, or known out of sight): the
 * trace's words; else null (the defend as before).
 */
export function defendHeldByBlaze(s: { target: string; inReach: boolean; shield: boolean; blazes: ReadonlyArray<BlazeBeside> }, knobs: typeof besideBlazeKnobs = besideBlazeKnobs): string | null {
  if (!knobs.defend || !SKELETON_KINDS.has(s.target) || s.inReach || !s.shield) return null;
  const seen = nearestBlaze(s.blazes, true);
  const b = seen ?? (knobs.defendKnown ? nearestBlaze(s.blazes, false) : null);
  if (!b) return null;
  return `no defend walk at the ${s.target} out of the sword's reach: a blaze ${Math.round(b.distance * 10) / 10} off ${seen ? "in sight" : "known out of sight"} within ${OTHERS_NEAR}; the program on, the shield beside it`;
}

/**
 * Round 8v6 (docs/phases/8v6.md), the owner's word (2026-12-05, on 8v4's questions 3 and 4: "follow the recommendation").
 * With 8v4's hold (defendHeldByBlaze) the bot no longer walked at a skeleton out of the sword's reach across a blaze's line, but it
 * stayed where the model's program left it, in the lane between the skeleton on its ledge and the blaze on its stand: the cycle
 * held for the blaze (8v3, 8v4), the defend held, 9z's take_cover not started (the skeleton never marked out of reach on foot: the
 * cycle's reach read and 18d's no-way mark come only from a cycle or a chase that ran), 18d's cover only with no shield; the
 * guard's shield beside the program toward the shot it reads first (a skeleton's draw only in the view in the vanilla profile, else
 * the blaze's burst due), the skeleton's arrows from behind. 8v4's drill, its wait case: the hits 47 against the line's 11 (the
 * skeleton's 30 against 6), the lowest 10.8.
 * - `cover` (Q3, "a small round: cover from the skeleton while held"): while the defend at such a skeleton is held for a blaze, its
 *   arrow on the bot (the defend's attacker) with the bot in its sight (from its eyes) and standing (the owner's "instead of standing
 *   in the open lane"; 20c's and 20c2's covers' reading: no walk under way, still for farBlaze.ts COVER_STOOD_MS) is answered by
 *   take_cover from it, take_cover's way: the nearest spot out of its sight among the trail's points and the cells round the bot,
 *   out of the sight of the blazes within OTHERS_NEAR the reflexes know of too (18j's `alsoFrom`), none whose way leads nearer it
 *   (13w's coverSide); with none a wall of carried blocks toward it where the bot stands (placed from there, no walk into a
 *   position to click: buildCover's `stay`); with neither the bot stays (coverFrom's
 *   `stay`: no walk back along the trail nor 13w's flight from a walking shooter; the drill's second measure, a wait rep: no spot
 *   and no wall, the walk ran the field 10 s in the blaze's line). Never a walk at it. A walk under way
 *   walks on past them (8v4's hold alone; the drill's first fix rep of the walk: the cover cut it, 14.3 s to the goal against 5.1).
 * - `answerHit` (Q4): answer_hit's chase ("turned to it and fought it": once in 36 reps of 8v4's fix, 8 s walking at the skeleton
 *   out of reach, burning, 16 to 12) held under the same condition (defendHeldByBlaze): out of its sight instead, as 9z's answer_hit
 *   at a skeleton out of reach on foot.
 * `cover` is off by default (BESIDEBLAZE8V6_COVER=on turns it on), the owner's rule for a knob that measures worse than the line:
 * the drill's measure (8 reps a case an arm, docs/phases/8v6.md) found the bot out of the skeleton's sight in 8 of its 66 covers (a
 * wall of 2 does not hide it from a skeleton up on a ledge, a spot out of both sights is rare in the lane), its cover case worse
 * (hits 35 against 24, the model's programs cut 34 against 21), its wait case better (hits 41 against 61, 128 s in the blaze's
 * line against 238). `answerHit` on (BESIDEBLAZE8V6_ANSWER_HIT=off: answer_hit's chase as in 8v4).
 */
export const heldCoverKnobs = {
  cover: (process.env.BESIDEBLAZE8V6_COVER ?? "off").trim().toLowerCase() === "on",
  answerHit: (process.env.BESIDEBLAZE8V6_ANSWER_HIT ?? "on").trim().toLowerCase() !== "off"
};

/**
 * 8v6 (pure): whether a skeleton whose defend (or answer_hit's chase) is held for a blaze (`held`: defendHeldByBlaze's words, else
 * null) is answered by take_cover from it. The defend's: with `cover`, its arrow on the bot (`shotBy`) with the bot in its sight
 * (`inItsSight`) and standing (`standing`: no walk under way, still for COVER_STOOD_MS); answer_hit's: with `answerHit`, its
 * unanswered hits being the reason already.
 */
export function coverWhileHeld(s: { held: string | null; via: "defend" | "answer_hit"; shotBy?: boolean; inItsSight?: boolean; standing?: boolean }, knobs: typeof heldCoverKnobs = heldCoverKnobs): boolean {
  if (!s.held) return false;
  if (s.via === "answer_hit") return knobs.answerHit;
  return knobs.cover && !!s.shotBy && !!s.inItsSight && !!s.standing;
}

export interface ShooterState {
  /** The walking shooters of the skeleton kind in sight within SHOOTER_SIGHT (or that hit the bot within 3 s). */
  shooters: number;
  /** 17a (pillagers.ts cycleKinds): of them pillagers (in the cycle with armour and a shield), for the words. */
  pillagers?: number;
  /** bows3 (piglinBolts.ts): of them piglins with crossbows (in the cycle with armour and a shield), for the words. */
  piglins?: number;
  /** Other hostiles within OTHERS_NEAR that can reach the bot (not a creeper: its reflex is before this). */
  others: number;
  /** The health, less the poison still to come. */
  health: number;
  /** The armour by the care's read (caution.ts armourOf: the shield's points with it). Absent: full. */
  armour?: "full" | "part" | "none";
  /** A sword or an axe carried, and a shield. */
  armed: boolean;
  shield: boolean;
  /** Blocks carried for the walls, and the walls can go up where it stands. */
  walls: boolean;
  /**
   * One of them is on the bot: a bow drawn at it or an arrow coming, a hit by one within 3 s, or one within ENGAGED_NEAR.
   * The fight starts only then (a skeleton in sight that has not turned on the bot does not cut a program); the flight
   * and the walls do not wait for it. Absent: engaged.
   */
  engaged?: boolean;
}

/** A skeleton this near is on the bot (the fight starts). */
export const ENGAGED_NEAR = 6;

export type ShooterAnswer = { answer: "walls" | "flee" | "fight"; why: string } | null;

/**
 * 8v: the answer to skeletons about (pure, for the tests): at critical health the walls (blocks carried, else the line's
 * rules: the night's dig-in, the flight); then, a shield carried: more than fightMax the flight at once; at the run's
 * health for their number (runAtFor) the flight; else, armed, the fight's cycle. Null where the line's rules hold (no skeleton, another mob near, no sword or shield).
 */
export function shooterAnswer(s: ShooterState, knobs: typeof shooterKnobs = shooterKnobs): ShooterAnswer {
  if (!knobs.fight || s.shooters === 0 || s.others > 0) return null;
  const p = s.pillagers ?? 0;
  // bows3: the crossbow piglins named too (piglinBolts.ts); with none the words as before.
  const g = s.piglins ?? 0;
  const k = s.shooters - p - g;
  const named = [k > 0 ? `${k} skeleton${k === 1 ? "" : "s"}` : "", p > 0 ? `${p} pillager${p === 1 ? "" : "s"}` : "", g > 0 ? `${g} crossbow piglin${g === 1 ? "" : "s"}` : ""].filter(Boolean);
  const n = p === 0 && g === 0 ? `${s.shooters} skeleton${s.shooters === 1 ? "" : "s"} in sight` : `${named.join(" and ")} in sight`;
  const h = Math.round(s.health * 10) / 10;
  const weave = knobs.zigzag ? ", zigzag" : "";
  if (s.health <= knobs.wallsAt) {
    if (!s.walls) return null;
    if (knobs.lowWalls) return { answer: "walls", why: `health ${h}/20 with ${n}: walled in at once with blocks, not a run under their arrows` };
    // 8v2 (lowWalls off, the measure's other arm): where the walls would go up, the flight in their place (with a shield; with
    // none the line's rules).
    return s.shield ? { answer: "flee", why: `health ${h}/20 with ${n}, at the walls' health (the low walls off): away from them at once${weave}` } : null;
  }
  // The flight and the cycle for a bot with a shield (the owner's block and kill); without one the line's rules (cover from
  // a lone shooter out of its sight, 5f; the group's flight, 6x): survival.itest's "shot at low health by a skeleton 10 off".
  if (!s.shield) return null;
  if (s.shooters > knobs.fightMax) return { answer: "flee", why: `${n} (more than ${knobs.fightMax}): away from the group at once${weave}` };
  const runAt = runAtFor(s.shooters, s.armour ?? "full", knobs);
  if (s.health <= runAt) return { answer: "flee", why: `health ${h}/20 with ${n} (run at ${Math.round(runAt * 10) / 10} for them): away from them at once${weave}` };
  if (!s.armed || s.engaged === false) return null;
  return { answer: "fight", why: `${n}: the shield up until an arrow strikes it, then at one with the sword until it is dead` };
}

/** The block phase ends this long after the last draw or arrow with none since (all of them between shots): at one then. */
export const QUIET_MS = 700;
/** The block phase at most this long (a skeleton out of line shoots nothing): at one then. */
export const BLOCK_MAX_MS = 4000;
/** One kill at most this long: then the shield again. */
export const KILL_MS = 8000;
/** A target out of sight and out of reach this long: lost. */
export const LOST_MS = 2500;

/**
 * Whether the block phase is over (pure): an arrow struck the shield and none is in the air at the bot; or nothing drawn
 * at it and nothing in the air for QUIET_MS; or BLOCK_MAX_MS up.
 */
export function blockOver(s: { struck: boolean; inAir: boolean; drawn: boolean; quietMs: number; ms: number }): "struck" | "quiet" | "long" | null {
  if (s.struck && !s.inAir) return "struck";
  if (!s.inAir && !s.drawn && s.quietMs >= QUIET_MS) return "quiet";
  if (s.ms >= BLOCK_MAX_MS) return "long";
  return null;
}

/**
 * The skeletons of the kind about in sight within SHOOTER_SIGHT, nearest first. 17a: `kinds`, the cycle's (pillagers.ts cycleKinds).
 * bows3 (piglinBolts.ts cycleTakes): a piglin, in the kinds with piglinBoltKnobs.cycle only, with a crossbow and hostile only.
 */
export function skeletonsAbout(bot: Bot, seen: (e: Entity) => boolean, kinds: ReadonlySet<string> = SKELETON_KINDS): Entity[] {
  const me = bot.entity.position;
  return Object.values(bot.entities)
    .filter((e) => e !== bot.entity && !!e.name && cycleTakes(bot, kinds, e) && !!e.position && !isDead(bot, e) && e.isValid !== false && e.position.distanceTo(me) <= SHOOTER_SIGHT && seen(e))
    .sort((a, b) => a.position.distanceTo(me) - b.position.distanceTo(me));
}

function shieldUsed(bot: Bot): number {
  const s = bot.inventory.slots[45] as unknown as { name?: string; durabilityUsed?: number } | null;
  return s?.name === "shield" ? (s.durabilityUsed ?? 0) : -1;
}

/**
 * The fight's cycle (8v): block, then kill one, again until none is about or `stop` says why not (the health, their
 * number, another mob near) or `maxMs` is up. Returns what it did.
 * 9z (z9v-s6): only at a skeleton it can get to. One across a gap the fight's walk does not take, with no way to it on
 * foot by the kill phase's moves and jumps (reachOf), is not stood at: when every one in sight is so, the cycle ends at
 * once, each named to `outOfReach`, the words starting OUT_OF_REACH (the caller takes the bot out of its sight). One
 * whose planned way did not take the bot there (the kill phase lost it standing) counts so from then.
 */
export async function fightShooters(ctx: ActionContext, opts: { weapon: string | null; seen: (e: Entity) => boolean; stop: () => string | null; maxMs: number; outOfReach?: (target: Entity, why: string, noWay?: boolean) => void; kinds?: ReadonlySet<string> }): Promise<string> {
  const { bot } = ctx;
  // 17a: the kinds fought (pillagers.ts cycleKinds: with armour and a shield the pillager too).
  const about = (): Entity[] => skeletonsAbout(bot, opts.seen, opts.kinds);
  const t0 = Date.now();
  let kills = 0;
  let rounds = 0;
  let hurts = 0;
  let health = bot.health;
  const onHealth = (): void => {
    if (bot.health < health - 0.01) hurts += 1;
    health = bot.health;
  };
  bot.on("health", onHealth);
  const from = bot.health;
  // How each block phase ended: an arrow struck (or passed) with none in the air, a quiet (none drawn, none in the air), the limit.
  const ends = { struck: 0, quiet: 0, long: 0 };
  const said = (why: string): string => `${why}; ${kills} killed in ${rounds} round${rounds === 1 ? "" : "s"} (the shield up till ${ends.struck} arrow${ends.struck === 1 ? "" : "s"} came, ${ends.quiet} quiet, ${ends.long} at its limit), hit ${hurts} times, health ${Math.round(from)} to ${Math.round(bot.health)}`;
  await readyShield(bot).catch(() => false);
  // shield2 (shield.ts shieldHoldKnobs, docs/phases/shield2.md): the guard's shield up as the fight begins is the fight's.
  takeGuardShield(bot);
  const lower = (): void => {
    if (bot.usingHeldItem && shieldInOffHand(bot)) bot.deactivateItem();
  };
  // 9z: each skeleton's reach as planned, kept while neither it nor the bot has moved REPLAN_MOVED since.
  const usual = bot.pathfinder.movements;
  const reach = new Map<number, ReachRead & { from: Vec3; at: Vec3 }>();
  // 18d (noWayKnobs.cycle): the ones a kill phase lost standing with no way on, no drop on the straight way to them: their
  // reach asked of the pathfinder whatever the drop (reachOf's noWay).
  const noWay = new Set<number>();
  const reachNow = async (e: Entity): Promise<ReachRead> => {
    const known = reach.get(e.id);
    if (known && known.from.distanceTo(bot.entity.position) < REPLAN_MOVED && known.at.distanceTo(e.position) < REPLAN_MOVED) return known;
    const read = { ...(await reachOf(bot, e, usual, noWay.has(e.id))), from: bot.entity.position.clone(), at: e.position.clone() };
    reach.set(e.id, read);
    return read;
  };
  // The nearest in sight the bot can get to, with its read; or, with none, the words for those in sight (each named).
  const pick = async (): Promise<{ target: Entity; read: ReachRead } | { none: string } | null> => {
    const inSight = about();
    if (inSight.length === 0) return null;
    const out: Array<{ e: Entity; why: string }> = [];
    for (const e of inSight) {
      const read = await reachNow(e);
      if (read.why === null) return { target: e, read };
      out.push({ e, why: read.why });
    }
    for (const o of out) opts.outOfReach?.(o.e, o.why, noWay.has(o.e.id));
    const first = out[0];
    const more = out.length > 1 ? ` (and ${out.length - 1} more)` : "";
    return { none: `${OUT_OF_REACH}: ${first.e.name ?? "skeleton"} ${Math.round(first.e.position.distanceTo(bot.entity.position) * 10) / 10} off, ${first.why}${more}` };
  };
  try {
    while (Date.now() - t0 < opts.maxMs) {
      const why = opts.stop();
      if (why) return said(why);
      if (about().length === 0) return said("none in sight any more");
      // 9z: not a round of the shield and the sword at skeletons it cannot get to (z9v-s6: the kill phase stood with the
      // shield down for want of a way, and every arrow came in it). The shield up toward the nearest while that is asked.
      const nearest = about()[0];
      if (nearest) await bot.lookAt(nearest.position.offset(0, 1.5, 0), true);
      if (shieldInOffHand(bot) && !bot.usingHeldItem) bot.activateItem(true);
      const first = await pick();
      if (first && "none" in first) return said(first.none);
      rounds += 1;
      // ---- the shield up, facing what comes, until an arrow has struck it and none is in the air ----
      const used0 = shieldUsed(bot);
      const blockFrom = Date.now();
      let quietSince = Date.now();
      // An arrow seen coming at the bot with the shield up: once none comes any more, it has struck the shield (or passed).
      // The shield's wear says it too, but on easy an arrow under 3 damage wears no shield (vanilla's blocking).
      let arrowCame = false;
      let over: ReturnType<typeof blockOver> = null;
      while (!over) {
        const stopWhy = opts.stop();
        if (stopWhy) return said(stopWhy);
        const arrow = incomingProjectile(bot);
        const drawn = drawingAt(bot);
        if (arrow || drawn) quietSince = Date.now();
        if (arrow && bot.usingHeldItem) arrowCame = true;
        const face = arrow ? arrow.position : drawn ? drawn.position.offset(0, (drawn.height ?? 1.8) * 0.85, 0) : about()[0]?.position.offset(0, 1.5, 0);
        if (face) await bot.lookAt(face, true);
        if (shieldInOffHand(bot) && !bot.usingHeldItem) bot.activateItem(true);
        const struck = arrowCame || (used0 >= 0 && shieldUsed(bot) > used0);
        over = blockOver({ struck, inAir: arrow !== null && isProjectile(arrow), drawn: drawn !== null, quietMs: Date.now() - quietSince, ms: Date.now() - blockFrom });
        if (!over) await sleep(ctx, 50);
      }
      ends[over] += 1;
      // ---- at one with the sword, the shield down, until it is dead ----
      // 9z: the nearest it can get to (planned again where it or the bot moved), the shield up while that is asked.
      const chosen = await pick();
      lower();
      if (!chosen) continue;
      if ("none" in chosen) return said(chosen.none);
      const target = chosen.target;
      const across = chosen.read.across;
      const killed = await killOne(ctx, target, opts.weapon, opts.stop, across !== null);
      if (killed === "killed") kills += 1;
      else if ((killed === "lost" || killed === "stood") && across !== null && bot.entities[target.id]) {
        // 9z: across a gap, its planned way did not take the bot there (a jump the step or rim guard held, the way gone):
        // out of reach from here, as the pathfinder's no way.
        reach.set(target.id, { across, why: `across a drop of ${across}, its way did not take the bot there (stood ${LOST_MS / 1000} s with no way on)`, from: bot.entity.position.clone(), at: target.position.clone() });
      } else if (killed === "stood" && noWayKnobs.cycle && bot.entities[target.id]) {
        // 18d: no drop on the straight way (on a pillar, behind lava), the kill phase stood with no way on, and the pathfinder
        // asked finds none within the kill's walk (reachOf whatever the drop): out of reach on foot as 9z's across a drop (the
        // owner's "give up on a skeleton there is no way to"). A way found: the line's (the shield again, then at it again).
        const read = await reachOf(bot, target, usual, true);
        if (read.why !== null && bot.entities[target.id]) {
          noWay.add(target.id);
          reach.set(target.id, { across: read.across, why: `${read.why} (the kill phase stood ${LOST_MS / 1000} s with no way on)`, from: bot.entity.position.clone(), at: target.position.clone() });
        }
      } else if (killed === "held" && bot.entities[target.id]) {
        // pig1 (heldWayKnobs, tobycm1 run 07-r5): the kill phase's way planned on and the bot standing out of reach under it (a
        // guard of the walk holding its step): out of reach from here as 9z's, not the next round's 8 s with the shield down.
        reach.set(target.id, { across, why: `its way held where the bot stands (stood ${LOST_MS / 1000} s with the way planned on)`, from: bot.entity.position.clone(), at: target.position.clone() });
      } else if (killed !== "lost" && killed !== "stood" && killed !== "long") return said(killed);
    }
    return said(`${Math.round(opts.maxMs / 1000)} s up`);
  } finally {
    bot.removeListener("health", onHealth);
    lower();
    letGoOfJump(bot);
    stopNavigation(bot);
  }
}

/**
 * One skeleton chased at a sprint and struck until it is dead: "killed", "lost" (gone, or 9z's stand on a jump's way),
 * "stood" (18d: lost standing, the pathfinder with no way on, more than 4 off, for LOST_MS; the line's "lost"), "held"
 * (pig1: out of reach and standing for LOST_MS while the pathfinder walks a way, no dig under way), "long", or `stop`'s
 * reason. 9z: `jumps` (one across a gap, a way to it planned): the chase with the pathfinder's jumps across a gap
 * (chaseMovements).
 */
async function killOne(ctx: ActionContext, target: Entity, weapon: string | null, stop: () => string | null, jumps = false): Promise<string> {
  const { bot } = ctx;
  if (weapon && bot.heldItem?.name !== weapon) {
    const item = bot.inventory.items().find((i) => i.name === weapon);
    if (item) await bot.equip(item, "hand").catch(() => undefined);
  }
  const usual = bot.pathfinder.movements;
  const leave = enterFight(bot);
  const atRim = (): void => void holdAtRim(bot);
  bot.on("physicsTick", atRim);
  const pause = cooldownMs(weapon);
  const start = Date.now();
  let lastSwing = 0;
  let lostSince = 0;
  // 9z: at one across a gap, a stand on the way counts too (the pathfinder still "moving" with a jump the step or rim
  // guard holds back): where the bot was LOST_MS ago.
  let stood = { at: bot.entity.position.clone(), t: Date.now() };
  // pig1 (heldWayKnobs): where the bot stood out of reach with the way planned on, and since when.
  let held = { at: bot.entity.position.clone(), t: Date.now() };
  try {
    bot.pathfinder.setMovements(jumps ? chaseMovements(bot, usual) : fightingMovements(usual));
    bot.pathfinder.setGoal(new goals.GoalFollow(target, 1.5), true);
    while (Date.now() - start < KILL_MS) {
      if (deathOf(bot, target.id) || isDead(bot, target) || !bot.entities[target.id]) return deathOf(bot, target.id) || isDead(bot, target) ? "killed" : "lost";
      const why = stop();
      if (why) return why;
      const reach = entityInReach(bot, target);
      if (reach.ok) {
        lostSince = 0;
        if (Date.now() - lastSwing >= pause) {
          await bot.lookAt(reach.point, true);
          if (strike(bot, target)) lastSwing = Date.now();
        }
      } else if (!bot.pathfinder.isMoving() && target.position.distanceTo(bot.entity.position) > 4) {
        lostSince ||= Date.now();
        if (Date.now() - lostSince > LOST_MS) return "stood";
      } else lostSince = 0;
      if (jumps && !reach.ok) {
        if (bot.entity.position.distanceTo(stood.at) >= 0.5) stood = { at: bot.entity.position.clone(), t: Date.now() };
        else if (Date.now() - stood.t > LOST_MS) return "lost";
      } else if (heldWayKnobs.cycle) {
        // pig1 (tobycm1 run 07-r5): the pathfinder "moving" while a guard holds its step (step_held, sprint after sprint at
        // one spot), the bot standing: not 18d's "stood" (that one reads the pathfinder idle), so each round ran its 8 s here.
        if (reach.ok || !bot.pathfinder.isMoving() || bot.targetDigBlock || bot.entity.position.distanceTo(held.at) >= 0.5) held = { at: bot.entity.position.clone(), t: Date.now() };
        else if (Date.now() - held.t > LOST_MS) return "held";
      }
      await sleep(ctx, 50);
    }
    return "long";
  } finally {
    bot.removeListener("physicsTick", atRim);
    leave();
    stopNavigation(bot);
    bot.pathfinder.setMovements(usual);
    letGoOfJump(bot);
  }
}

// ---- 9z: a skeleton out of reach on foot -------------------------------------------------------------------------
//
// Round 9z, the owner's word (2026-11-24, z9v-s6, translated): "it was stuck in a fight with a skeleton that shot at it
// while it stood on a bridge it had built itself over a ravine; it could not get at the skeleton, it was too far ...
// when it cannot get to a skeleton it should go back, not stand for minutes looking at it, partly with the shield down,
// not attacking because it is too far, while the fight-skeletons skill blocks every other action." And:
// "at a gap one block wide he should just jump over the hole to attack the skeleton; only when he is so far off that he
// cannot jump over should he go back; build both cases in."
//
// In z9v-s6 the bot stood at the end of its own bridge, one wide, nine long, over a chamber 16 deep, the skeleton in a
// nook of the far wall 7.6 off across a gap of 4. The cycle's kill phase followed it with the fight's moves (no blocks,
// no jumps, no drop over 2): the pathfinder found no way, the bot stood 2.5 s with the shield down ("lost"), blocked
// again until the skeleton's quiet, and again: in step with its shots (every 3 s on easy), 14 of its 15 arrows came in
// the kill phase's stand. The cycle ran its 45 s, the tick started it again at once, and each of the model's programs
// was cut by it within a second (the program waits 20 s for a reaction, then stops it: "it held up the next program").

/** The fight's walk takes no drop deeper than this (combat.ts fightingMovements: maxDropDown). */
const FIGHT_STEP_DOWN = 2;
/** 9z: a drop this deep on the straight way to a skeleton (fightEdge.ts dropOnTheWay) puts it across a gap the fight's walk does not take. */
export const ACROSS_DROP = FIGHT_STEP_DOWN + 1;
/** 9z: the way the kill phase walks in its time: KILL_MS at 4 blocks a second (a walk's pace with its turns). */
export const KILL_WALK = (KILL_MS / 1000) * 4;
/** 9z: the plan of the way to a skeleton takes at most this (the pathfinder's own search, in its 40 ms slices). */
export const REACH_PLAN_MS = 1000;
/** 9z: a reach read holds while neither the bot nor the skeleton has moved this far since; then it is planned again. */
export const REPLAN_MOVED = 2;
/** 9z: the reflexes ask the pathfinder again about a skeleton out of reach at most this often. */
export const REASK_MS = 3000;
/** The kill phase's follow keeps this near (GoalFollow), the plan's goal too. */
const FOLLOW_RANGE = 1.5;
/** 9z: the words that start a cycle's end for want of a skeleton it can get to. */
export const OUT_OF_REACH = "out of reach on foot";

// ---- 18d: a skeleton with no way to it ----------------------------------------------------------------------------
//
// Round 18d, the owner's word (2026-12-03, on 17a2's open point 4, translated: "a skeleton there is no way to, he should give
// up on: not just stand there and let himself be shot"), docs/phases/18d.md. 17a gave the pillager the give-up (pillagers.ts
// closeInWanted: 3 s out of reach, then out of its sight); a skeleton had none. With no way to it (on a pillar, across a gap,
// behind lava) the pathfinder walks the bot to the nearest it gets (its best node) and stops there, out of the sword's reach:
// the defend reflex's chase (combat.ts attack) stood there until its 8 s were up, and the next arrow started it again; 8v's
// cycle lost it standing (killOne, LOST_MS) and blocked again, again and again, unless 9z's drop lay on the straight way.
// So, each behind a switch of noWayKnobs (off: the line's):
// - `defend`: the defend's chase at a skeleton of the kind (SKELETON_KINDS) gives up after NO_WAY_MS stood out of reach short
//   of the follow's goal (combat.ts noWayStep: the pathfinder's best node reached, or the rim guard holding the path's last
//   step), and the bot goes out of its sight (take_cover's way; a shield carried is raised toward its shots beside the walk,
//   and in the chase before). The skeleton is noted in 9z's book (OutOfReach, noWay): no defend at it again while the
//   pathfinder finds no way, and with no shield carried each arrow of it on the bot is met by take_cover (reflexes.ts), not
//   by the chase back to where the way ends. The owner's skeleton rules otherwise as they were: the chase at one it can get
//   to, the cycle with a shield.
// - Both: 18d's covers read the skeleton's sight from its eyes (reflexes.ts SKELETON_EYES, 1.74 over its feet), not from its
//   middle as take_cover does for every shooter: from a pillar the middle, 0.75 lower, hid cells beside its base its eyes see.
// - `cycle`: 8v's cycle: a kill phase lost standing (no way on, the skeleton more than 4 off) with the pathfinder then asked
//   finding no way within the kill's walk (reachOf whatever the drop: noWay) counts as out of reach on foot as 9z's across a
//   drop did, the drop or not: the cycle ends, the bot out of its sight (9z's take_cover), the mark held while the pathfinder
//   still finds no way to it. (Without the ask a stand under a ledge with a way round it was given up: skeletons8v's
//   up2wallx2, killed by 31 s instead of 10 to 14.)
export const noWayKnobs = { defend: true, cycle: true };

// ---- pig1: a way planned the bot does not get along --------------------------------------------------------------------
//
// Round pig1 (docs/phases/pig1.md), tobycm1 run 07-r5: in a basalt delta a crossbow piglin stood 6 off and one below, lava in the
// cell between. The pathfinder had a way to it, and a guard of the walk held its step there (step_held: "sprinting it would miss
// its landing; walked", again and again at one spot): the bot stood with the pathfinder "moving". 18d's "stood" reads the
// pathfinder idle and 9z's stand is for a chase with jumps only, so each kill phase ran its KILL_MS with the shield down and the
// cycle began the next round: 43 s at one spot (7763 to 7806 s), six bolts with the shield down (15.7 to 8.5), two programs held up.
// So with `cycle` on a kill phase out of reach that stands LOST_MS while the pathfinder walks (no dig under way) ends "held", and
// the cycle reads the piglin (the skeleton) out of reach from there as 9z's: its end, then out of its sight (take_cover), the mark
// held while neither moves. PIG1_HELD=off: the line.
export const heldWayKnobs = { cycle: process.env.PIG1_HELD !== "off" };
/** 18d: the defend's chase stood this long out of reach with no way on gives up (the pillager's CLOSE_OUT_OF_REACH_MS). */
export const NO_WAY_MS = 3000;

/** 9z: whether the bot can get to a skeleton: `across` the drop on the straight way to it (null: none), `why` it cannot (null: it can). */
export interface ReachRead {
  across: number | null;
  why: string | null;
}

type Node = { x: number; y: number; z: number };

/**
 * 9z, the owner's word ("a gap one wide: jump over the hole"): the kill phase's moves at a skeleton across a gap, a way on
 * foot. The fight's (combat.ts fightingMovements: no blocks, no towers, no drop over 2, and since 10c the simple jumps:
 * over a gap one wide to the same level, one down or one up), no digging (a chase walks and jumps, it does not tunnel round
 * a ravine: on z9v-s6's place the search with digging ran its time out through the rock and found the jump of bridge1 in
 * none of it). 9z took the plugin's jumps (long ones too) only over a column the health outlives with 7b's margin; 10c,
 * the owner's word ("simple jumps always, a gap one wide above all"): the simple jump at any depth, no long one (nav.ts
 * keepOffLavaAndFire's filters with it: none through running water onto ground, lava never a landing; jumps.ts: no hostile
 * at the landing; the take-off waits for a shot coming over a deadly gap). A copy each time: nothing else's moves change.
 */
export function chaseMovements(_bot: Bot, usual: Movements): Movements {
  const fight = fightingMovements(usual);
  const m = Object.assign(Object.create(Object.getPrototypeOf(fight)) as Movements, fight);
  m.canDig = false;
  return m;
}

type Planned = { status: string; path: Node[] };
type Planning = { getPathFromTo(movements: Movements, start: Vec3, goal: goals.Goal, options: { timeout: number }): Generator<{ result: Planned }> };

/** 9z: the pathfinder's way to `target` (within FOLLOW_RANGE, the kill phase's follow) by `movements`, planned within `ms`: its answer and the way's length. */
export async function wayTo(bot: Bot, target: Entity, movements: Movements, ms = REACH_PLAN_MS): Promise<{ status: string; length: number }> {
  const gen = (bot.pathfinder as unknown as Planning).getPathFromTo(movements, bot.entity.position, new goals.GoalFollow(target, FOLLOW_RANGE), { timeout: ms });
  let r = gen.next().value?.result;
  while (r && r.status === "partial") {
    await new Promise((resolve) => setImmediate(resolve));
    r = gen.next().value?.result;
  }
  if (!r) return { status: "noPath", length: 0 };
  let length = 0;
  let last: Node = bot.entity.position.floored();
  for (const n of r.path) {
    length += Math.hypot(n.x - last.x, n.y - last.y, n.z - last.z);
    last = n;
  }
  return { status: r.status, length };
}

/**
 * 9z: whether the bot can get to `target` on foot, the pathfinder's answer. Out of reach: in the sword's reach no; else
 * across a drop the fight's walk does not take (deeper than its 2) on the straight way to it (fightEdge.ts dropOnTheWay,
 * 7b's look: a wall on the way is no gap: a skeleton up on a ledge is the cycle's as in 8v), and the pathfinder, with the
 * kill phase's moves and jumps (chaseMovements), has no way to within its follow's range: none at all, none found in
 * REACH_PLAN_MS, or only one longer than the kill phase walks in its time (KILL_WALK).
 */
export async function reachOf(bot: Bot, target: Entity, usual: Movements, noWay = false): Promise<ReachRead> {
  if (!target.position || entityInReach(bot, target).ok) return { across: null, why: null };
  const across = dropOnTheWay((p) => bot.blockAt(p), bot.entity.position, target.position, ACROSS_DROP);
  // 18d (noWayKnobs.cycle): one a kill phase lost standing with no way on is asked of the pathfinder whatever the drop.
  if (across === null && !noWay) return { across: null, why: null };
  const way = await wayTo(bot, target, chaseMovements(bot, usual));
  const over = across === null ? "" : `across a drop of ${across}, `;
  if (way.status === "success" && way.length <= KILL_WALK) return { across, why: null };
  if (way.status === "success") return { across, why: `${over}its way round ${Math.round(way.length)} blocks, longer than the kill's walk (${KILL_WALK})` };
  if (way.status === "noPath") return { across, why: `${over}no way to it on foot or by a jump` };
  return { across, why: `${over}no way to it found in ${REACH_PLAN_MS / 1000} s` };
}

/** 9z: a skeleton the cycle found out of reach on foot, as the reflexes keep it. */
export interface ReachMark {
  id: number;
  why: string;
  /** Where the bot and it were when the pathfinder last said so. */
  from: Vec3;
  at: Vec3;
  /** Taken out of its sight once for it (the reflexes' cover). */
  covered: boolean;
  /** 18d: made by a kill phase lost with no way on and no drop on the straight way: asked again of the pathfinder whatever the drop. */
  noWay?: boolean;
}

/**
 * 9z: the skeletons the cycle found out of reach on foot, kept while the bot stays out of their reach, so that the
 * cycle does not start again at once for one it cannot get to (z9v-s6: five times, each cutting the model's program).
 * A mark holds while the skeleton is about and out of the sword's reach; where the bot or it has moved REPLAN_MOVED
 * since, the pathfinder is asked again beside whatever runs (reachOf; the mark holds meanwhile), and a way found ends it.
 */
export class OutOfReach {
  private readonly marks = new Map<number, ReachMark>();
  private asking = false;
  /** When the pathfinder was last asked again (at most one ask a REASK_MS: a plan takes up to REACH_PLAN_MS of the loop). */
  private askedAt = 0;

  constructor(private readonly bot: Bot) {}

  note(target: Entity, why: string, noWay = false): void {
    const was = this.marks.get(target.id);
    this.marks.set(target.id, { id: target.id, why, from: this.bot.entity.position.clone(), at: target.position.clone(), covered: was?.covered ?? false, ...(noWay ? { noWay } : {}) });
  }

  forget(): void {
    this.marks.clear();
  }

  /** The mark on `id` while it holds, else null (and gone). */
  holds(id: number): ReachMark | null {
    const mark = this.marks.get(id);
    if (!mark) return null;
    const { bot } = this;
    const e = bot.entities[id];
    if (!e?.position || isDead(bot, e) || e.isValid === false || entityInReach(bot, e).ok) {
      this.marks.delete(id);
      return null;
    }
    if (!this.asking && Date.now() - this.askedAt >= REASK_MS && (mark.from.distanceTo(bot.entity.position) >= REPLAN_MOVED || mark.at.distanceTo(e.position) >= REPLAN_MOVED)) {
      this.asking = true;
      this.askedAt = Date.now();
      const from = bot.entity.position.clone();
      const at = e.position.clone();
      void reachOf(bot, e, bot.pathfinder.movements, mark.noWay === true)
        .then((read) => {
          if (this.marks.get(id) !== mark) return;
          if (read.why === null) this.marks.delete(id);
          else Object.assign(mark, { why: read.why, from, at });
        })
        .catch(() => undefined)
        .finally(() => {
          this.asking = false;
        });
    }
    return mark;
  }

  /** Every skeleton in `about` out of reach (its mark holding): the nearest's mark; else null. */
  all(about: readonly Entity[]): ReachMark | null {
    if (about.length === 0) return null;
    let first: ReachMark | null = null;
    for (const e of about) {
      const mark = this.holds(e.id);
      if (!mark) return null;
      first ??= mark;
    }
    return first;
  }
}

// ---- the flight's zigzag ------------------------------------------------------------------------------------------

/** A side step's length in ticks: left this long, right this long (a player's weave, about half a second each). */
export const ZIGZAG_TICKS = 9;
/** The weave's shape for the measurements: a side step `on` ticks, then `off` ticks straight, the sides in turn (SKELETON_ZIGZAG_ON, _OFF). */
export const zigzagKnobs = { on: numberKnob(process.env.SKELETON_ZIGZAG_ON, 3), off: numberKnob(process.env.SKELETON_ZIGZAG_OFF, 6) };

/** The side the zigzag steps to at `tick` (pure): -1 left, 1 right, 0 straight (between the steps when `off` is set). */
export function zigzagSide(tick: number, on = zigzagKnobs.on, off = zigzagKnobs.off): -1 | 0 | 1 {
  const period = Math.max(1, on + off);
  if (tick % period >= on) return 0;
  return Math.floor(tick / period) % 2 === 0 ? -1 : 1;
}

/**
 * The zigzag beside a flight's walk (8v, the owner's word): the pathfinder keeps the way (forward, the sprint, the jumps);
 * a side key is held in turn, left then right, so the arrows aimed at where the bot was miss. Only on the ground, only
 * where the cell to that side is a floor the feet can take (no drop, no fluid, nothing solid there): else no side step.
 * Returns the function that stops it.
 */
export function zigzag(bot: Bot, safeSide: (side: -1 | 1) => boolean): () => void {
  let tick = 0;
  let held: "left" | "right" | null = null;
  const release = (): void => {
    if (held) bot.setControlState(held, false);
    held = null;
  };
  const onTick = (): void => {
    tick += 1;
    const moving = bot.pathfinder?.isMoving?.() ?? false;
    if (!moving || !bot.entity.onGround) {
      release();
      return;
    }
    const side = zigzagSide(tick);
    if (side === 0) {
      release();
      return;
    }
    const key = side < 0 ? "left" : "right";
    if (!safeSide(side)) {
      release();
      return;
    }
    if (held !== key) {
      release();
      bot.setControlState(key, true);
      held = key;
    }
  };
  bot.on("physicsTick", onTick);
  return () => {
    bot.removeListener("physicsTick", onTick);
    release();
  };
}
