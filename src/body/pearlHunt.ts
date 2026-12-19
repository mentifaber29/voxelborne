// mc.pearlHunt (round 7t): the ender pearls in the Nether, in the same visit as the rods. The owner, 2026-11-22
// (translated), after the best run's breakdown: "Yes, get the pearls directly in the Nether as well." In that run
// (z1o-open-s7) the bot had its 7 rods at 54 min, looked for warped nylium within 128 blocks once, saw none, went back
// through the portal with no pearl and spent 172 minutes in the overworld for one (docs/phases/7t.md). The owner's
// rules of 2026-11-20: 14 pearls the target, 12 the least (14 since pearl1); the warped forest the best place; every enderman fought
// one at a time (6k's watcher); flee first from groups.
//
// What it does, from where the bot stands (by the fortress after the rods, as a rule):
// - the forest: within reach of the eyes already, or one seen before (warpedForest.ts keeps what the eyes saw), or
//   searched for outward with the fortress search's own machinery (fortressSearch.ts with the forest's blocks as
//   its target: vantage to vantage in sight through the open caverns, the lava bridges, the rim guard, the boat
//   down a drop, no dive to the lava sea); a call cut short goes on with the search where it was;
// - in the forest, an enderman at a time by 6k's rules (endermen.ts judgeEndermenWhy: alone, none angry about, no
//   other mob hostile toward the bot, health 16 or more and not hurt for 10 s, no lava within 4), fought the
//   watcher's way (huntEnderman: the look in its eyes, the boat in its way, the shield; the pearl and the boat picked
//   up); an angry one alone that comes for the bot is fought too; with none to fight it waits a moment and then
//   walks on through the forest to a stand not visited, off lava; it eats between the fights (the bar kept up, the
//   health comes back from a full bar);
// - it stops at the pearls wanted, at its time (in the forest: call it again), or when the food, the health or the
//   gear runs short (a stone sword made when the sword wears out and the stuff for one is carried), and then walks
//   back to the portal it came in by (or says where it is).
// The reflexes stay on all the while; a fight of theirs cuts the call as any reflex does: call it again.
// 9g (the owner's word, 2026-11-24): what is found first comes first; a forest met in the fortress search is hunted at
// once, rods or not (forestFirst.ts). With the pearls in and the rods still short the hunt stays where it is (the
// fortress search goes on from there), not back to the portal. A call that ends other than for its time marks the
// forests it walked: the fortress search is not stopped for them again on this visit (warpedForest.ts).
// 10l (the owner's words of 2026-11-25 watching z10a-s5, docs/phases/10l.md): once a forest was reached on this visit the
// hunt walks round in it on foot (no block placed, no lava bridge, no boat, no pillar's look: the search's onFoot), with
// fewer than WALK_MEALS meals without sprinting; a lone calm enderman whose eyes are in sight within the stare's 64 is
// looked at (its walks and its search watched for one); none on a narrow place (lava or a deadly drop beside the feet);
// an angry one only where the profile knows of it; and a pearl lying is picked up first, room made for it.
// 14h (netherOut.ts, z13u-s3: the hunt went on to 7 meals 439 blocks from its portal, the searches after it to 0, out at 0,
// dead in the overworld): the stop for food at the mark of the way back (6 for the surface and a meal each 80 blocks, at most
// 16), not 7t's fixed 4 (kept under it), then the walk back as before; over the mark nothing changes.
// 16r (the owner's word of 2026-12-02, z16c-s3: 8 minutes of search, no enderman it walked past taken; docs/phases/16r.md):
// before a forest is reached the hunt fights nothing, so there the watcher (endermen.ts) cuts the call for a lone calm one as
// it cuts any program; the call is run again and goes on where it was. In a forest reached its own judge has them as before.
// near1 (nearEnderman.ts, docs/phases/near1.md; the owner's word of 2026-12-16): no group rule (one in a group taken as one
// alone, the walk toward a far one too), a near one walked to and struck without a look in its eyes, no hold for a hurt at full
// health; a far one not looked at for the bot's own place (lava near, a narrow place): a step off first (stepOffStand), then
// the look.
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { countMeals } from "../core/meals";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { sleep, throwIfAborted, type ActionContext } from "./context";
import { biomeAt } from "./biome";
import { onFootMovements } from "./blastFloor";
import { ComingWatch, endermanInView, endermanKnown, mustDropsNear, mustWords, narrowFooting, onFoot, pickUpMustDrops, MUST_PICKUP_MS } from "./endermanFight";
import { craft } from "./crafting";
import { GoalOutOfZones, fortressCooling, fortressFoodKnobs, fortressLockOf, inBastionZone, outOfBastions, withPortalZonesOff, zoneAt, zoneName, zoneOf, type BastionZone } from "./bastion";
import { waiting } from "./cosmetics";
import { SWEEP_DEG, seenInFront, sweepHorizon, vanillaSight } from "./frontSight";
import { waitingOnPurpose } from "./standstill";
import { angryEndermenKnown, angryPairInGear, endermanGroupKnobs, endermanKit, nookAgainst, nookLookupOf, nookPlan } from "./endermanGroup";
import { angerWalkHold } from "./angerLeft";
import { careGearOf } from "./caution";
import { ANGRY_RANGE, angryOther, boatOf, endermanPlace, endermenInSight, huntEnderman, huntUnsafe, judgeEndermenWhy, lavaNear, leftBoats, othersHostile, ownEndermanJudge, unarmedFor, ENDERMAN_RANGE, LAVA_CLEAR, type EndermanCall } from "./endermen";
import { nearKnobs, notSafeToHunt, stepOffStand } from "./nearEnderman";
import { angryForBody } from "./gaze";
import { ActionError } from "./errors";
import { chooseFood, eat } from "./food";
import { noteWalkOut } from "./foodOutBlazes";
import { findFortress, FORTRESS_BLOCKS, type FindFortressResult, type SearchTarget } from "./fortressSearch";
import { compassDirection } from "./hearing";
import { goTo, runGoal, type GoToOptions } from "./nav";
import { bridgelessMovements, walkEndedUnderFire } from "./lavaBridge";
import { nearbyEntities } from "./observe";
import { perceivedFindBlocks, perceivedNearbyEntities } from "./perception";
import { viewDistance, visibleSurface } from "./sight";
import { deathOf, isDead } from "./threats";
import { notSafeToTidy, whileSafe } from "./tidy";
import { aheadBackWords, foodAheadNow, outStopOf, type FoodAhead } from "./netherOut";
import { toolWear } from "./tools";
import { afterPearls, forestBarren, forestHunted, judgeForestHere, judgedNear, keepNetherPortal, leftForestAt, leftForestPlaces, lookForWarped, netherPortalOf, noteWarped, forestSetAside, setAside, sightingFailed, sightingsToHunt, swordLowOf, warpedSightings, SAME_FOREST, BARREN_MS, FOREST_BLOCKS_MIN, FOREST_SPAN, PEARLS_WANTED, RODS_WANTED, WARPED_BIOME, WARPED_BLOCKS } from "./warpedForest";

export { SWORD_LOW, swordLowOf } from "./warpedForest";

/** The search's target: the forest's blocks, no fortress leads, the rule at its decision points. */
export const WARPED_TARGET: SearchTarget = { what: "warped forest", blocks: WARPED_BLOCKS, pattern: "warped_nylium", leads: false, navigator: false };

export interface PearlHuntOptions {
  /** Stop once this many ender pearls are carried (eyes of ender counted as pearls): 14, the run's target. */
  pearls?: number;
  /** Hunt (and search) at most this long, in minutes (8; the whole call within 570 s, the way back in what is left). */
  minutes?: number;
  /** The portal to come back to; else the one the bot came into the Nether by, else one in sight, else where the hunt began. */
  portal?: Vec3Like;
  /** A warped forest seen on the way, to go to first; else the one the body saw last, else it searches. */
  forest?: Vec3Like;
  /** Back to the portal when the hunt stops for food, health or gear, or when the pearls are there with the rods done (9g: the rods still short, it stays for them). */
  back?: boolean;
}

export interface PearlHuntResult {
  /** Pearls carried now (eyes of ender counted), the target, and how many this call brought. */
  pearls: number;
  want: number;
  gained: number;
  /** 9g: blaze rods carried (2 powder a rod): with fewer than 6 the rods are the next work after the pearls. */
  rods: number;
  /** Endermen fought and killed in this call, and the walks on through the forest when none was to be fought. */
  fights: number;
  killed: number;
  roves: number;
  /** The forest the hunt went to, and how it knew of it. */
  forest?: { at: Vec3Like; how: "here" | "seen" | "searched" | "given" };
  /** The search's part of this call, when it searched. */
  search?: { calls: number; seconds: number; walked: number; found: boolean; stoppedBecause?: string; pillarLooks?: number; boatDescents?: number };
  meals: number;
  eaten: number;
  lowestHealth: number;
  /** "pearls", "time", "food: ...", "health: ...", "gear: ...", "not in the Nether", "no warped forest: ...". */
  stoppedBecause: string;
  /** 10a: the forest worked in this call with no enderman in sight (BARREN_MS or more, no fight): left for this visit. */
  left?: string;
  /** The way back to the portal (or where the hunt began): reached, or how far it is and which way. */
  back?: { to: Vec3Like; what: "portal" | "start"; reached: boolean; distance: number; direction: string; why?: string };
  position: Vec3Like;
  seconds: number;
  /** What to do next, in a sentence. */
  next: string;
  log: string[];
}

/** Meals kept for the way back: below this the hunt stops (and goes back). */
export const PEARL_MEALS_FLOOR = 4;
/** The health at or under which the hunt stops when nothing is left to heal with. */
export const PEARL_STOP_HEALTH = 10;
const DEFAULT_MINUTES = 8;
const MAX_SECONDS = 570;
/** Within this of a forest block (or in the biome) the bot is in the forest. */
export const IN_FOREST = 12;
/**
 * The walk on through the forest (the rove): a floor of nylium the eyes see this far off at least and at most, not more
 * than ROVE_DY up or down, no lava within ROVE_LAVA, not within ROVE_VISITED of a place walked to on this visit, kept
 * ROVE_DANGER from a hostile mob or a fortress's block seen (its blazes and wither skeletons held the hunt in z1's
 * forests by the fortress). The scenario runs of 7t: on rings of 10 to 32 with 6 up or down the hunt by the fortress
 * found no stand at all and stood still for 48 of 70 minutes ("no enderman in sight"), its floor 18 below.
 */
export const ROVE_NEAR = 14;
export const ROVE_FAR = 64;
export const ROVE_DY = 24;
export const ROVE_LAVA = 2;
export const ROVE_VISITED = 12;
export const ROVE_DANGER = 12;
/** A lone calm enderman seen this far off or more (beyond the fight's 48, or seen past a group): walked toward first. */
export const ROVE_ENDERMAN_FROM = 30;
export const ROVE_ENDERMAN_TO = 96;
/** 10a: a search for more forest goes on past the blocks this near a patch or a forest left (its sightings 24 apart). */
export const LEFT_IGNORE = 32;
/** With nothing to fight this long, it walks on. */
const IDLE_MS = 6000;
/** near1: steps off a narrow place or away from lava before a look at a far one, at most this many between fights and walks on. */
const STEP_OFFS = 2;
/** near1: one step off takes this long at most. */
const STEP_OFF_MS = 6000;
/**
 * 10l, the owner's word (2026-11-25, translated: "it should just walk around in the forest the whole time and look for
 * endermen, or look at ones that are far away but in its field of view"): in a forest found, a lone calm enderman whose
 * eyes are in sight this far off is looked at (the stare's reach: the game asks it of players within its follow range,
 * 64); the hunt's walks are watched for one every WALK_LOOK_MS and stopped for it.
 */
export const STARE_REACH = 64;
const WALK_LOOK_MS = 500;
/**
 * 11v, the owner's word ("then it has to look round a lot while searching"): the vanilla profile sees a calm enderman only
 * in front, so in a forest found the hunt looks round (frontSight.ts sweepHorizon: 270 degrees at 90 a second) at each
 * stop, every WAIT_LOOK_ROUND_MS while it waits, and every WALK_LOOK_ROUND_MS of a walk (the walk stops for it and goes on).
 */
export const WALK_LOOK_ROUND_MS = 10_000;
export const WAIT_LOOK_ROUND_MS = 8_000;
/**
 * 14l: a walk's WALK_LOOK_ROUND_MS counted from its first step (the bot a block from where it began), not from the goTo's
 * start: its plan is no walking. 14e's server test at z13o-s4's place (docs/phases/14l.md): the way north to the forest out
 * of the bastion's zone lay across a lava stream, goTo's whole-way plan ran out its 10 s (stagedGoto: the plugin's think
 * time), and the look round came due as its first stage began; the walk was stopped, looked round 3 s and began again with
 * a new plan of 10 s: five times in the walk's 65 s, not a step, the walk's end with no error. Off: the line (from the start).
 */
export const walkLookKnobs = { fromFirstStep: true };
/**
 * 14l, the owner's word (2026-11-30, translated): "he should simply leave the fortress and the spawner quite normally, as
 * before, nothing complicated. The zone need not act at once: he should simply go straight out by the fastest way and on to
 * the pearl search, the simplest back through the blaze cage's entrance, so he has no trouble with spawning blazes either.
 * For the zone a small cooloff of 5 minutes or so can run until he is outside." With all the rods carried and the fortress
 * zones not acting yet (bastion.ts fortressCooling: the cooloff), a hunt that begins inside one walks out of the fortress
 * first: the plain walk (no cost on the fortress's blocks while the zones do not act) to the nearest place outside every
 * fortress zone (bastion.ts GoalOutOfZones with that place as its point: planned whole, walked in stages), out of the cage
 * through its wall as the walk digs it, at most `timeoutMs`. Once out the zones act (bastion.ts) and the hunt goes on from
 * there. Off: the hunt from where it stands.
 */
export const fortressLeaveKnobs = { on: true, timeoutMs: 120_000 };
/** 10l: a search the watch stopped says so with this (the loop takes the enderman, the search goes on after). */
const WATCH_STOP = "stopped for: ";
/**
 * 10l: fewer meals than this carried, the hunt walks (no sprint): the owner's word, "to save food it is enough not to
 * sprint (only when it has little)" (sprinting costs 0.1 exhaustion a metre, walking none).
 */
export const WALK_MEALS = 8;
/**
 * An enderman a fight did not kill in this long or more (its time run out: out of reach, across a gap) is left this
 * long, angry or not, unless it comes within ANGRY_AT_HAND; the scenario's run on the walk on's change fought one angry
 * enderman 9 blocks off that neither could reach 24 times in a row (17 minutes, "not killed in 42 s ... still alive
 * after 30 s"), the angry-first rule taking it again each time.
 */
export const LEFT_AFTER_MS = 120_000;
/**
 * 13i (z11z-s3, 166 to 174 min: "held: 2 angry endermen known about: no walk on" again and again, the two 10 and 13 off in a
 * pit 7 below, never coming): 10u's hold for a group of angry ones lasts this long while none comes GATHER_COMING_BY nearer;
 * then they are left a while (LEFT_AFTER_MS, as a fight that did not kill) and the hunt walks on.
 */
export const GATHER_WAIT_MS = 15_000;
export const GATHER_COMING_BY = 2;

/**
 * 13t (z13c-s3, 89.9 min, "slain by Enderman"; iron, the golden helmet, the shield, a stone sword: not full gear): three angry
 * endermen 12 off that did not come; the hold left them after 15 s and the walk on went "to a forest seen before ... 31
 * blocks west" through them: the defend cut for the group, the flight on foot, 8 blows in 8 s, dead. A walk away is no better
 * (the drill: past 16 off all three teleport to the bot within 3 s, then the same flight; 2 of 2 dead). The answer 12l's rule
 * has for such a group (endermanGroup.ts endermanGroupAnswer: no full gear, or more than the count) is the nook, given the time
 * to dig it; the reflex reckons that time from their run at the bot (ENDERMAN_RUN_BPS), which these never make. So at each
 * stall, the hold's own proof that they do not come: the nook where the bot stands (in it already: its own cell, no digs).
 * Not once only: an enderman angry at the bot keeps it as its target unseen (vanilla's look-for-player goal goes on with no
 * line of sight) and its anger with it, so they are as angry after the nook's 45 s (the drill: 2 of 3) and the next stall's
 * walk on would be the run's. With no nook to be had there, held on (no walk on). Pure: the why ("not in full gear", "more
 * than 2 in full gear"), or null for 13i's left and walk on (the fight's group, the knobs' "fight" and "flee").
 */
export function stallNook(s: { angry: number; fullGear: boolean; knob: string; fightMost: number }): string | null {
  if (s.angry < 2 || s.knob === "fight" || s.knob === "flee") return null;
  if (s.knob === "auto" && s.fullGear && s.angry <= s.fightMost) return null;
  return !s.fullGear ? "not in full gear" : s.angry > s.fightMost ? `more than ${s.fightMost} in full gear` : "the knob's nook";
}
export const UNKILLED_AFTER_MS = 5_000;
export const ANGRY_AT_HAND = 3.5;

/** Whether an enderman the hunt left is still left at this distance now. Pure. */
export function stillLeft(leftUntil: ReadonlyMap<number, number>, id: number, distance: number, now = Date.now()): boolean {
  const until = leftUntil.get(id);
  return until !== undefined && now < until && distance > ANGRY_AT_HAND;
}
/** No fight in this long, walking on all the while (3 walks or more): the call ends "quiet" for the model to choose (another forest, or on). */
export const QUIET_MS = 300_000;
/** Looks for forest blocks at most this often (the watcher's look is the same call). */
const LOOK_MS = 3000;
/** The way back gets at least this long when there is any left. */
const BACK_MIN_MS = 15_000;
/** The result's log: its latest lines, each at most this long. */
const LOG_LINES = 12;
const LOG_LINE = 170;

/**
 * Why the hunt stops now (before a fight), or null. Pure, for the unit tests. 14h: `out`, the stop for food at the mark of
 * the way back (netherOut.ts outStopOf: z13u-s3 hunted on to 7 meals 439 blocks from its portal and went out at 0); 7t's
 * fixed floor stays under it (the knob "fixed": the floor alone).
 */
export function huntStop(s: { pearls: number; want: number; meals: number; health: number; canEat: boolean; unarmed: string | null; swordLow: string | null; out?: string | null }): string | null {
  if (s.pearls >= s.want) return "pearls";
  if (s.unarmed) return `gear: ${s.unarmed}`;
  if (s.swordLow) return `gear: ${s.swordLow}`;
  if (s.out) return s.out;
  if (s.meals < PEARL_MEALS_FLOOR) return `food: ${s.meals} meals left, ${PEARL_MEALS_FLOOR} kept for the way back`;
  if (s.health <= PEARL_STOP_HEALTH && !s.canEat) return `health: ${Math.round(s.health)} and nothing to eat`;
  return null;
}

/** Whether a stone sword can be made from what is carried: 2 cobblestone or blackstone, a stick or 2 planks. Pure. */
export function stoneSwordStuff(inv: Record<string, number>): boolean {
  const stone = (inv.cobblestone ?? 0) + (inv.blackstone ?? 0) + (inv.cobbled_deepslate ?? 0);
  const planks = Object.entries(inv).filter(([n]) => n.endsWith("_planks")).reduce((n, [, c]) => n + c, 0);
  const logs = Object.entries(inv).filter(([n]) => /_(log|stem)$/.test(n)).reduce((n, [, c]) => n + c, 0);
  return stone >= 2 && ((inv.stick ?? 0) >= 1 || planks >= 2 || logs >= 1);
}

export interface StandCandidate {
  /** Where the bot would stand (the cell over a floor of nylium). */
  x: number;
  y: number;
  z: number;
  /** Lava within ROVE_LAVA (asked only of the best ones: undefined not asked yet). */
  lava?: boolean;
  /** How far the nearest hostile mob or fortress block seen is from it (none: undefined). */
  danger?: number;
}

/**
 * The floors to walk on to, best first: ROVE_NEAR to ROVE_FAR off across, not more than ROVE_DY up or down, no lava
 * near, not within ROVE_VISITED of a place walked to, not within ROVE_DANGER of a hostile mob or a fortress block seen;
 * the forest not walked yet first (the furthest from those walked to), then a long walk before a short one, little up
 * or down, away from the danger. Pure, for the unit tests.
 */
export function rankStands(candidates: readonly StandCandidate[], here: Vec3Like, visited: readonly Vec3Like[]): StandCandidate[] {
  const scored: Array<{ c: StandCandidate; score: number }> = [];
  for (const c of candidates) {
    const d = Math.hypot(c.x + 0.5 - here.x, c.z + 0.5 - here.z);
    const dy = Math.abs(c.y - here.y);
    if (d < ROVE_NEAR || d > ROVE_FAR || dy > ROVE_DY || c.lava === true) continue;
    if (c.danger !== undefined && c.danger < ROVE_DANGER) continue;
    const away = visited.length === 0 ? 48 : Math.min(48, ...visited.map((v) => Math.hypot(v.x - c.x, v.z - c.z)));
    if (away < ROVE_VISITED) continue;
    const score = away + 0.25 * d - 0.5 * dy + 0.5 * Math.min(c.danger ?? 32, 32);
    scored.push({ c, score });
  }
  return scored.sort((a, b) => b.score - a.score).map((x) => x.c);
}

/** The best stand of rankStands, or null. */
export function chooseStand(candidates: readonly StandCandidate[], here: Vec3Like, visited: readonly Vec3Like[]): StandCandidate | null {
  return rankStands(candidates, here, visited)[0] ?? null;
}

/** A calm enderman seen, and how many others stand within 8 of it. */
export interface SeenEnderman {
  id: number;
  position: Vec3Like;
  distance: number;
  calm: boolean;
  crowd: number;
  /** 11v: false for a calm one the vanilla profile does not see in front (out of the view's frustum): not walked toward. */
  inView?: boolean;
}

/**
 * The lone calm enderman ROVE_ENDERMAN_FROM to ROVE_ENDERMAN_TO off to walk toward (the nearest), or null. 9s: not one
 * with lava by its place (`lavaBy`, the stands' own rule: lavaByCell within ROVE_LAVA): z9r-s3's walk toward one 48 off
 * at (772, 33, -2954), over the lava sea's shore 24 below the forest's floor, ended on the shore with "no path" and
 * "lava near" (no fight there), and the way back up crossed the magma steps where the bot died. Pure but for `lavaBy`.
 */
export function loneFarEnderman(seen: readonly SeenEnderman[], visited: readonly Vec3Like[], lavaBy: (p: Vec3Like) => boolean = () => false): SeenEnderman | null {
  return [...seen]
    .filter((e) => e.calm && e.inView !== false && (nearKnobs.group || e.crowd === 0) && e.distance >= ROVE_ENDERMAN_FROM && e.distance <= ROVE_ENDERMAN_TO)
    .filter((e) => !visited.some((v) => Math.hypot(v.x - e.position.x, v.z - e.position.z) < 6))
    .filter((e) => !lavaBy(e.position))
    .sort((a, b) => a.distance - b.distance)[0] ?? null;
}

interface HuntMemory {
  /** Where the first call of this visit began. */
  start: Vec3Like;
  /** The stands walked to in the forest. */
  stands: Vec3Like[];
  /** The portal the memory began with (a new portal is a new visit). */
  portal: Vec3Like | null;
  /** Endermen a fight did not kill (it ran its time: out of reach, across a gap), by id: left until then (epoch ms). */
  leftUntil: Map<number, number>;
  /** 10l: a forest reached on this visit: from then on the hunt's walks are on foot (no block placed, no bridge, no boat, no pillar's look). */
  reached: boolean;
  /** 10l: the pearl drops gone for, by id, and how often (one not reached twice is left). */
  pearlTries: Map<number, number>;
}

const memories = new WeakMap<Bot, HuntMemory>();

function memoryOf(bot: Bot, portal: Vec3Like | null): HuntMemory {
  let m = memories.get(bot);
  const here = bot.entity.position;
  const samePortal = (a: Vec3Like | null, b: Vec3Like | null): boolean => (!a && !b) || (!!a && !!b && Math.hypot(a.x - b.x, a.z - b.z) < 4);
  if (!m || !samePortal(m.portal, portal) || Math.hypot(m.start.x - here.x, m.start.z - here.z) > 1500) {
    m = { start: cellOf(here), stands: [], portal, leftUntil: new Map(), reached: false, pearlTries: new Map() };
    memories.set(bot, m);
  }
  return m;
}

/** For tests: the hunt's memory forgotten. */
export function forgetPearlHunt(bot: Bot): void {
  memories.delete(bot);
}

/** For tests (13t): a fresh memory begun where the bot is, with no portal, a run's stands walked to (from its trace) and its forest reached. */
export function seedPearlHunt(bot: Bot, stands: readonly Vec3Like[], reached = true): void {
  memories.delete(bot);
  const m = memoryOf(bot, null);
  m.stands.push(...stands.map(cellOf));
  m.reached = reached;
}

const cellOf = (p: Vec3Like): Vec3Like => ({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) });
const round1 = (n: number): number => Math.round(n * 10) / 10;
const posOf = (bot: Bot): Vec3Like => ({ x: round1(bot.entity.position.x), y: round1(bot.entity.position.y), z: round1(bot.entity.position.z) });
const flat = (a: Vec3Like, b: Vec3Like): number => Math.hypot(a.x - b.x, a.z - b.z);
const at = (p: Vec3Like): string => `(${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)})`;

export function pearlsCarried(bot: Bot): number {
  const inv = countInventory(bot.inventory.slots);
  return (inv.ender_pearl ?? 0) + (inv.ender_eye ?? 0);
}

/** Blaze rods carried, 2 powder a rod. */
export function rodsCarried(bot: Bot): number {
  const inv = countInventory(bot.inventory.slots);
  return (inv.blaze_rod ?? 0) + Math.floor((inv.blaze_powder ?? 0) / 2);
}

/** 9g: whether the hunt over walks back to the portal: for food, health or gear always; with the pearls only when the rods are done too. Pure. */
export function backDue(stoppedBecause: string, rods: number): boolean {
  if (/^(food|health|gear):/.test(stoppedBecause)) return true;
  return stoppedBecause === "pearls" && rods >= RODS_WANTED;
}

/** The bot is in the forest: the biome at its feet, or the forest's blocks (its floor, stems, canopy, plants) within IN_FOREST. */
function inForest(bot: Bot): boolean {
  const feet = bot.entity.position.floored();
  if (biomeAt(bot, feet) === WARPED_BIOME) return true;
  const found = perceivedFindBlocks(bot, "warped_*", { maxDistance: IN_FOREST, count: 1 })[0];
  if (found && WARPED_BLOCKS.has(found.name)) noteWarped(bot, found.position, found.name);
  return !!found;
}

function passable(block: { name: string; boundingBox: string } | null): boolean {
  return !!block && block.boundingBox === "empty" && !/lava|fire|water|portal|cobweb/.test(block.name);
}

/** Lava within `radius` across of a cell, from 2 below to 1 above. */
function lavaByCell(bot: Bot, c: Vec3Like, radius: number): boolean {
  return lavaByCellIn((p) => bot.blockAt(p), c, radius);
}

/** lavaByCell over a lookup (the cell floored), for the unit tests. */
export function lavaByCellIn(lookup: (p: Vec3) => { name: string } | null, c: Vec3Like, radius: number): boolean {
  const x = Math.floor(c.x);
  const y = Math.floor(c.y);
  const z = Math.floor(c.z);
  for (let dy = -2; dy <= 1; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        if (lookup(new Vec3(x + dx, y + dy, z + dz))?.name === "lava") return true;
      }
    }
  }
  return false;
}

/**
 * The forest's floor the eyes see as stands (the look round of sight.ts, the same in either profile: a floor seen, not
 * one through the rock): nylium with room for the body over it, each with how far the nearest hostile mob in sight or
 * fortress block seen is; at most 600, spread over what was seen.
 */
function standsSeen(bot: Bot): StandCandidate[] {
  const states = bot.registry.blocksByStateId;
  // The look round the fortress search and the watcher use too (the same reach and rays: one kept for 3 s serves all).
  const cells = visibleSurface(bot, Math.min(viewDistance(bot), 96));
  const floors: Vec3Like[] = [];
  const bricks: Vec3Like[] = [];
  for (const c of cells.values()) {
    const name = states[c.stateId]?.name;
    if (name === "warped_nylium") floors.push(c);
    else if (name && FORTRESS_BLOCKS.has(name)) bricks.push(c);
  }
  const danger: Vec3Like[] = [...perceivedNearbyEntities(bot, { kind: "hostile", maxDistance: 96 }).filter((e) => e.name !== "enderman").map((e) => e.position), ...bricks.filter((_, i) => i % 4 === 0)];
  const step = Math.max(1, Math.ceil(floors.length / 600));
  const out: StandCandidate[] = [];
  for (let i = 0; i < floors.length; i += step) {
    const stand = overFloor(bot, floors[i]);
    if (!stand) continue;
    const near = danger.length === 0 ? undefined : Math.min(...danger.map((d) => Math.hypot(d.x - stand.x, d.y - stand.y, d.z - stand.z)));
    out.push({ ...stand, ...(near !== undefined ? { danger: near } : {}) });
  }
  return out;
}

/** The best stand seen with no lava by it (the lava asked of the best ones only), or null. 14e: none in a bastion's zone (from inside one, only further out: bastion.ts). */
function nextStand(bot: Bot, visited: readonly Vec3Like[]): StandCandidate | null {
  const ranked = rankStands(outOfBastions(bot, standsSeen(bot), "hunt", 0.5), bot.entity.position, visited);
  for (const c of ranked.slice(0, 12)) if (!lavaByCell(bot, c, ROVE_LAVA)) return c;
  return null;
}

/**
 * The endermen the profile sees within ROVE_ENDERMAN_TO, calm or not, with their crowd (counted over all it sees round).
 * 11v: a calm one marked out of view (inView false) when the vanilla profile does not have it in front.
 */
function endermenSeen(bot: Bot): SeenEnderman[] {
  const seen = perceivedNearbyEntities(bot, { name: "enderman", maxDistance: ROVE_ENDERMAN_TO });
  return seen.map((e) => {
    const entity = bot.entities[e.id];
    const calm = !!entity && !angryForBody(bot, entity);
    const crowd = seen.filter((o) => o.id !== e.id && Math.hypot(o.position.x - e.position.x, o.position.y - e.position.y, o.position.z - e.position.z) <= 8).length;
    return { id: e.id, position: e.position, distance: e.distance, calm, crowd, ...(entity && !seenInFront(bot, entity) ? { inView: false } : {}) };
  });
}

/** The cell over a forest floor block when there is room for the body there, else null. */
function overFloor(bot: Bot, p: Vec3Like): Vec3Like | null {
  const c = { x: p.x, y: p.y + 1, z: p.z };
  return passable(bot.blockAt(new Vec3(c.x, c.y, c.z))) && passable(bot.blockAt(new Vec3(c.x, c.y + 1, c.z))) ? c : null;
}

/**
 * Where to walk to for a forest seen at `p`: over its floor when `p` is the floor (nylium), else over the nylium in
 * the profile's sight nearest to `p` within 24 of it (a stem or a canopy seen far off is no place to stand: its
 * top is the canopy); null when none is seen (then the walk goes to the column, at its ground's height).
 */
function forestGoal(bot: Bot, p: Vec3Like): Vec3Like | null {
  if (bot.blockAt(new Vec3(p.x, p.y, p.z))?.name === "warped_nylium") {
    const over = overFloor(bot, p);
    if (over) return over;
  }
  const reach = Math.min(128, Math.ceil(flat(p, bot.entity.position)) + 24);
  const floors = perceivedFindBlocks(bot, "warped_nylium", { maxDistance: reach, count: 60 })
    .map((f) => ({ f, d: flat(f.position, p) }))
    .filter((x) => x.d <= 24)
    .sort((a, b) => a.d - b.d);
  for (const { f } of floors) {
    const over = overFloor(bot, f.position);
    if (over) return over;
  }
  return null;
}

/** A portal in reach of the profile's findBlocks (the bottom of its opening), or null. */
function portalNear(bot: Bot): Vec3Like | null {
  const found = perceivedFindBlocks(bot, "nether_portal", { maxDistance: 64, count: 1 })[0];
  if (!found) return null;
  let p = new Vec3(found.position.x, found.position.y, found.position.z);
  while (bot.blockAt(p.offset(0, -1, 0))?.name === "nether_portal") p = p.offset(0, -1, 0);
  return { x: p.x, y: p.y, z: p.z };
}

/** 6k's judgement of the endermen in sight, the program's own hunt (not cut, nothing in flight); 10l: within `range` (the stare's 64 in a forest found), none made angry on a narrow place. */
function judge(bot: Bot, range = ENDERMAN_RANGE): EndermanCall | string {
  const endermen = endermenInSight(bot, range);
  return judgeEndermenWhy({
    mode: "on",
    dimension: normalizeDimension(bot.game?.dimension),
    busy: false,
    calls: [],
    ownHunt: false,
    free: true,
    fighting: false,
    caged: false,
    wet: (bot.entity as unknown as { isInWater?: boolean }).isInWater === true,
    riding: !!(bot as unknown as { vehicle?: unknown }).vehicle,
    raining: false,
    unarmed: unarmedFor(Object.keys(countInventory(bot.inventory.slots)), [5, 6, 7, 8].map((s) => bot.inventory.slots[s]?.name ?? null)),
    now: Date.now(),
    quietUntil: 0,
    cutQuietUntil: 0,
    endermen,
    // near1 (nearEnderman.ts notSafeToHunt, `hurtFull`): at full health a hurt of the last 10 s holds no hunt.
    unsafe: () => notSafeToHunt(bot) ?? othersHostile(bot, new Set(endermen.filter((e) => e.trapped).map((e) => e.id))),
    lavaNear: () => lavaNear(bot),
    range,
    narrow: () => narrowFooting(bot),
    // 10u: none taken while another angry one is known (huntUnsafe would stop its stare 0.1 s in, the eyes left on it).
    angryOther: (target) => angryOther(bot, target),
    // near1: a near one's own place (lava, an edge at its feet): not walked to.
    placeOf: (id) => endermanPlace(bot, id)
  });
}

/**
 * The one angry enderman within 32 (in sight or not: it comes for the bot either way), nothing else hostile about: the
 * hunt's to fight, not the reflexes' (their defend would cut the call when it strikes). Calm ones beside it are no group
 * here (an enderman's anger is its own; the 6k rule keeps a look in the eyes off two at once). Two or more angry: none
 * (flee first from a group: the reflexes'). The first serves the server test's 7t line (the seen case: a calm one
 * looked at, angry after the look, its fight stopped at once by the next hunt's "another enderman angry 8 blocks
 * away" four times, then the defend reflex's cut).
 */
function angryAlone(bot: Bot, left: ReadonlyMap<number, number> = new Map()): { id: number; distance: number; pair?: boolean } | null {
  const here = bot.entity.position;
  // Every one, the watcher's skip list aside (one left after its look comes back angry); not one the hunt's own fight
  // could not kill lately, unless it is at hand.
  // 10l, the owner's word: in the vanilla profile only one it knows of, and a fight begun only with one in sight (one only
  // heard behind the rock comes by itself), not one through the rock.
  const angry = Object.values(bot.entities).filter((e) => e.name === "enderman" && e.position && !isDead(bot, e) && e.position.distanceTo(here) <= 32 && angryForBody(bot, e) && !boatOf(bot, e) && endermanKnown(bot, e));
  // 13i: two in full gear (12l's count): one at a time, the nearest in view not left first; the other's anger no stop.
  if (angry.length >= 2) return angryOfPair(bot, left);
  if (angry.length === 1 && !endermanInView(bot, angry[0])) return null;
  if (angry.length !== 1) return null;
  const e = angry[0];
  if (stillLeft(left, e.id, e.position.distanceTo(here))) return null;
  // The fight's own rule (huntUnsafe: a blaze or ghast seeing the bot, another mob near): else it stops at once, again
  // and again (the scenario's run 1: 27 hunts of 0.1 s in 5 s, "stopped: blaze in sight 44 blocks away").
  if (huntUnsafe(bot, e.id)) return null;
  return { id: e.id, distance: Math.round(e.position.distanceTo(here) * 10) / 10 };
}

/** 13i: the pair's test the fight asks again at each check (huntUnsafe): still two to the count with the one fought, in full gear. */
const pairStill =
  (fought: number) =>
  (b: Bot): boolean =>
    angryPairInGear(b, 32, fought) !== null;

/**
 * 13i: in full gear with two angry endermen known (endermanGroup.ts angryPairInGear: 12l's count), the one to fight now: the
 * nearest in view, not caught in a boat, not left by the hunt lately (unless at hand), whose fight's rule (huntUnsafe with the
 * pair) does not stop it at once; or null.
 */
function angryOfPair(bot: Bot, left: ReadonlyMap<number, number>): { id: number; distance: number; pair: true } | null {
  const pair = angryPairInGear(bot);
  if (!pair) return null;
  const here = bot.entity.position;
  for (const e of pair) {
    const d = e.position.distanceTo(here);
    if (boatOf(bot, e) || !endermanInView(bot, e) || stillLeft(left, e.id, d)) continue;
    if (huntUnsafe(bot, e.id, pairStill(e.id))) continue;
    return { id: e.id, distance: Math.round(d * 10) / 10, pair: true };
  }
  return null;
}

/** 13i: the angry endermen known within ANGRY_RANGE that the hunt has not left (10u's hold and the walk's watch count these). */
function gatheredNotLeft(bot: Bot, left: ReadonlyMap<number, number>): Entity[] {
  const here = bot.entity.position;
  return angryEndermenKnown(bot, ANGRY_RANGE).filter((e) => !stillLeft(left, e.id, e.position.distanceTo(here)));
}

/**
 * The trap's boats left lying within 32 (a fight stopped, a catch broken off), fetched before the hunt walks on or goes
 * back (the owner: never lose one); the watcher's own fetch (huntEnderman's "boat" call). What it brought back, in words.
 */
async function fetchLeftBoats(ctx: ActionContext): Promise<string | null> {
  const { bot } = ctx;
  const lines: string[] = [];
  for (const id of leftBoats(bot)) {
    const boat = bot.entities[id];
    if (!boat?.position) continue;
    const distance = boat.position.distanceTo(bot.entity.position);
    if (distance > 32 || notSafeToTidy(bot)) continue;
    lines.push(await huntEnderman(ctx, { target: id, distance, cut: false, kind: "boat" }));
  }
  return lines.length ? lines.join("; ") : null;
}

/**
 * 10l: a walk of the hunt. Once a forest was reached on this visit, on foot: no block placed (onFootMovements: no
 * scaffold, no tower), no lava bridge, no boat (the owner: "once it has found a forest it need not build or pillar
 * anywhere, just walk around in the forest"); with fewer than WALK_MEALS meals, no sprint. Watched (`watch`, every
 * WALK_LOOK_MS) for an enderman to look at or an angry one coming: the walk stops for it. Returns why it stopped early, or
 * null; walk errors are thrown as goTo's.
 */
async function huntWalk(ctx: ActionContext, memory: HuntMemory, goal: Vec3Like | { x: number; z: number }, options: GoToOptions, watch: (bot: Bot) => string | null, lookRound?: WalkLookRound): Promise<string | null> {
  const { bot } = ctx;
  const usual = bot.pathfinder.movements;
  const footOnly = memory.reached;
  const walk = !sprintAllowed(countMeals(countInventory(bot.inventory.slots)));
  if (footOnly || walk) {
    const m = footOnly ? huntOnFoot(usual) : (Object.assign(Object.create(Object.getPrototypeOf(usual)), usual) as typeof usual);
    if (walk) (m as unknown as { allowSprinting: boolean }).allowSprinting = false;
    bot.pathfinder.setMovements(m);
  }
  try {
    // 11v: in a forest found (the vanilla profile) the walk stops every WALK_LOOK_ROUND_MS for a look round and goes on to
    // the same goal after it, in what is left of its time; a look round stopped for an enderman to look at ends the walk.
    const looks = memory.reached ? lookRound : undefined;
    const deadline = Date.now() + (options.timeoutMs ?? 60_000);
    for (;;) {
      // 14l: the look round's clock starts at the walk's first step (walkLookKnobs): the plan before it is no walking.
      const legStart = bot.entity.position.clone();
      let legFrom: number | null = walkLookKnobs.fromFirstStep ? null : Date.now();
      const stop = (b: Bot): string | null => {
        const why = watch(b);
        if (why || !looks) return why;
        if (legFrom === null && b.entity.position.distanceTo(legStart) >= 1) legFrom = Date.now();
        return legFrom !== null && Date.now() - legFrom >= looks.every ? LOOK_ROUND_DUE : null;
      };
      const run = await whileSafe(ctx, (c) => goTo(c, goal as Vec3Like, { ...options, timeoutMs: Math.max(1000, deadline - Date.now()), ...(footOnly ? { bridges: false, boat: false } : {}) }), stop);
      if (run.stopped !== LOOK_ROUND_DUE) return run.stopped ?? null;
      const why = await looks!.run();
      if (why) return why;
      if (deadline - Date.now() < 2000) return null;
    }
  } finally {
    if (footOnly || walk) bot.pathfinder.setMovements(usual);
  }
}

/** 11v: a walk's look round: how often (ms of walking), and the look round itself (what stopped it, or null). */
interface WalkLookRound {
  every: number;
  run: () => Promise<string | null>;
}
const LOOK_ROUND_DUE = "a look round due";

/**
 * 14e (the review's red in pearlRoam10l's roam: the seed's forest there borders a bastion remnant, x 4127..4176 z
 * -4226..-4163, five brutes): 14e's set-aside of a forest whose walk got nowhere, and the forest search's ignore of the
 * forests set aside, act only with the bot inside a bastion's zone, where they were made (z13o-s4's way out of the zone,
 * across a lava stream). Outside one, in the roam, the walk east to the forest at (4275, -4140) took no step in 78 s, the
 * forest the bot hunted in was set aside, and the search ignored 110 of its blocks and went on to one 78 off at y 41.
 * `notAtGoal`: nor a walk that reached its goal (inside the zone, the roam's walk to a forest's floor 2 off: "got nowhere (3
 * blocks)", the forest the bot stood in set aside). Off: 14e as reviewed (everywhere, the goal reached or not).
 */
export const huntAsideKnobs = { inZoneOnly: true, notAtGoal: true };

/**
 * 14e (review): the hunt's walks and its search in a forest found build no lava bridge of any kind (10l, the owner: "once
 * it has found a forest it need not build or pillar anywhere, just walk around in the forest"): goTo's `bridges: false` kept
 * out only the plan with bridges, not 5q's straight one over a gap on the way (lavaBridge.ts bridgelessMovements). Kept off
 * the bastion's side of the roam's forest, 14e's hunt roves its east part: there "a lava gap of 3 on the way: the bridge" at
 * (4271, 81, -4206), the review's red. Off: the line's (the straight bridge on the way).
 */
export const huntBridgeKnobs = { none: true };

/** The hunt's on-foot movements (onFootMovements), bridgeless with huntBridgeKnobs. */
function huntOnFoot<M extends object>(usual: M): M {
  const m = onFootMovements(usual);
  return huntBridgeKnobs.none ? bridgelessMovements(m) : m;
}

/** 14e (review): whether 14e's set-aside and its ignore act for a walk or a search from `p` (huntAsideKnobs). */
export function asideActs(bot: Bot, p: Vec3Like): boolean {
  return !huntAsideKnobs.inZoneOnly || inBastionZone(bot, p, "hunt");
}

/**
 * 10l: the forest search (fortressSearch.ts with the forest as its target): once a forest was reached on this visit on foot
 * (the target's onFoot: no pillar's look, no boat descent, no lava bridge; the pathfinder places no block), watched as the
 * walks are (stopped for an enderman to look at: "stopped" then, the search's memory kept for the next).
 */
async function searchOnce(ctx: ActionContext, memory: HuntMemory, maxSeconds: number, target: SearchTarget, watch: (bot: Bot) => string | null): Promise<FindFortressResult> {
  const { bot } = ctx;
  const usual = bot.pathfinder.movements;
  if (memory.reached) bot.pathfinder.setMovements(huntOnFoot(usual));
  const t0 = Date.now();
  // 14e: the forest's blocks in a bastion's zone are none to find (bastion.ts), nor those of a forest set aside now (a walk
  // to it got nowhere: 11t's forestSetAside): the search goes on past them. 14e (review): the latter from inside a zone only.
  const own = target.ignore;
  const aside = asideActs(bot, bot.entity.position) ? warpedSightings(bot).filter((w) => setAside(w)).map((w) => w.at) : [];
  // 14e (review): what these two ignored, said once a search as the bot's "hunt_search_ignored" event (the server test's record; no model reads it).
  const ignored = { zone: 0, aside: 0, first: "" };
  const kept: SearchTarget = {
    ...target,
    ignore: (x, y, z) => {
      if (own?.(x, y, z)) return true;
      const why = inBastionZone(bot, { x, z }, "hunt") ? "zone" : aside.some((a) => Math.hypot(a.x - x, a.z - z) <= SAME_FOREST) ? "aside" : null;
      if (!why) return false;
      ignored[why] += 1;
      ignored.first ||= `${why} (${x}, ${y}, ${z})`;
      return true;
    }
  };
  try {
    const run = await whileSafe(ctx, (c) => findFortress(c, { maxSeconds }, memory.reached ? { ...kept, onFoot: true } : kept), watch);
    if (run.value) return run.value;
    const at = bot.entity.position;
    return { found: false, signs: [], seconds: Math.round((Date.now() - t0) / 100) / 10, walked: 0, vantages: 0, vantagesInSearch: 0, pillarLooks: 0, leg: 0, heading: "", lowestY: Math.floor(at.y), stoppedBecause: `${WATCH_STOP}${run.stopped ?? "?"}`, position: { x: Math.round(at.x), y: Math.round(at.y), z: Math.round(at.z) } };
  } finally {
    if (memory.reached) bot.pathfinder.setMovements(usual);
    if (ignored.first) (bot as unknown as { emit(e: string, s: string): void }).emit("hunt_search_ignored", `${ignored.aside} of a forest set aside (${aside.map((a) => `(${a.x}, ${a.z})`).join(" ") || "none"}), ${ignored.zone} in a bastion's zone; the first ${ignored.first}; in ${Math.round((Date.now() - t0) / 1000)} s, onFoot ${memory.reached}`);
  }
}

/** 10l: a pearl lying is tried at most this often. */
const MUST_TRIES = 2;

/** The MUST_PICK drops in sight the hunt still tries (MUST_TRIES). */
function pearlsToTry(bot: Bot, memory: HuntMemory): Array<{ id: number; name: string; position: Vec3 }> {
  return mustDropsNear(bot).filter((d) => (memory.pearlTries.get(d.id) ?? 0) < MUST_TRIES);
}

/** 10l: whether the hunt's walks may sprint with this many meals carried. Pure. */
export function sprintAllowed(meals: number): boolean {
  return meals >= WALK_MEALS;
}

/**
 * The pearl hunt (see the file's head). Returns what it did; throws only for a wrong argument or when the program
 * is stopped (a reflex, the time limit), as every action.
 */
/**
 * 14l: the hunt's way out of the fortress first (fortressLeaveKnobs): the walk's words. 19e: mc.goTo's too at FOOD OUT (api.ts,
 * bastion.ts fortressFoodLeaving), the words naming the lock (all the rods, or FOOD OUT). 19e3 (foodOutBlazes.ts noteWalkOut,
 * docs/phases/19e3.md): the walk noted while under way, for the defend's rule with all the rods (a blaze at hand left to it).
 */
export async function leaveFortress(ctx: ActionContext, zones: readonly BastionZone[], until: number): Promise<string> {
  const { bot } = ctx;
  const from = bot.entity.position.clone();
  const t = Date.now();
  let why = "";
  noteWalkOut(bot, true);
  try {
    await runGoal(ctx, new GoalOutOfZones(zones, from), Math.max(5000, Math.min(until - Date.now() - 1000, fortressLeaveKnobs.timeoutMs)), "out of the fortress");
  } catch (error) {
    if (ctx.signal.aborted || !(error instanceof ActionError)) throw error;
    why = `${error.code}: ${error.message.slice(0, 160)}`;
  } finally {
    noteWalkOut(bot, false);
  }
  const p = bot.entity.position;
  const out = zoneAt(zones, p) === null;
  const lock = fortressLockOf(bot) === "food" ? "FOOD OUT, the meals under the mark of the way back; its zone acts once out" : "all the rods carried, its zone not acting yet";
  return `out of the fortress first (${lock}): ${out ? "out" : "not out"} at ${at(p)} after ${Math.round((Date.now() - t) / 1000)} s, ${Math.round(p.distanceTo(from))} from ${at(from)}${why ? `; ${why}` : ""}`;
}

export async function pearlHunt(ctx: ActionContext, options: PearlHuntOptions = {}): Promise<PearlHuntResult> {
  // anger1 (angerLeft.ts, tobyclara1 run 16): an enderman the hunt made angry and lost may come back by teleport; while one is
  // kept the call's walks are in the danger mode (no deadly edge where a way inland is). The hold's lines are the hunt's.
  const release = angerWalkHold(ctx.bot, (line) => {
    try {
      (ctx.bot.emit as (event: string, data: unknown) => boolean)("pearl_hunt", `anger1: ${line}`);
    } catch {
      // a listener's trouble is not the hunt's
    }
  });
  try {
    return await huntPearls(ctx, options);
  } finally {
    release();
  }
}

async function huntPearls(ctx: ActionContext, options: PearlHuntOptions): Promise<PearlHuntResult> {
  const { bot } = ctx;
  throwIfAborted(ctx);
  for (const key of ["pearls", "minutes"] as const) {
    const v = options[key];
    if (v !== undefined && !(typeof v === "number" && Number.isFinite(v) && v > 0)) throw new ActionError("invalid_argument", `pearlHunt ${key} must be a positive number, got ${JSON.stringify(v)}`);
  }
  const t0 = Date.now();
  const callEnd = t0 + MAX_SECONDS * 1000;
  const huntEnd = Math.min(callEnd, t0 + Math.max(0.5, options.minutes ?? DEFAULT_MINUTES) * 60_000);
  const want = Math.min(64, Math.max(1, Math.floor(options.pearls ?? PEARLS_WANTED)));
  const pearlsAt0 = pearlsCarried(bot);
  const log: string[] = [];
  const note = (line: string): void => {
    const stamped = `${Math.round((Date.now() - t0) / 1000)} s: ${line}`;
    // The result's log: the latest lines, short (a program's value is cut at 4,000 characters); the trace has them all.
    log.push(stamped.length > LOG_LINE ? `${stamped.slice(0, LOG_LINE - 3)}...` : stamped);
    if (log.length > LOG_LINES) log.shift();
    try {
      (bot.emit as (event: string, data: unknown) => boolean)("pearl_hunt", stamped);
    } catch {
      // a listener's trouble is not the hunt's
    }
  };
  let lowest = bot.health;
  const onHealth = (): void => {
    lowest = Math.min(lowest, bot.health);
  };
  let fights = 0;
  let killed = 0;
  let roves = 0;
  let eaten = 0;
  let forest: PearlHuntResult["forest"];
  let search: PearlHuntResult["search"];
  const meals = (): number => countMeals(countInventory(bot.inventory.slots));
  const result = (stoppedBecause: string, extra: Partial<PearlHuntResult> = {}): PearlHuntResult => {
    const pearls = pearlsCarried(bot);
    // The order the model reads it in: what it came to first, the log last (a long value is cut from its end).
    return {
      pearls,
      want,
      gained: pearls - pearlsAt0,
      rods: rodsCarried(bot),
      stoppedBecause,
      next: "",
      ...(extra.back ? { back: extra.back } : {}),
      fights,
      killed,
      roves,
      ...(forest ? { forest } : {}),
      ...(search ? { search } : {}),
      meals: meals(),
      eaten,
      lowestHealth: round1(lowest),
      position: posOf(bot),
      seconds: Math.round((Date.now() - t0) / 100) / 10,
      log
    };
  };
  if (normalizeDimension(bot.game?.dimension) !== "the_nether") {
    return { ...result("not in the Nether"), next: "the pearls are hunted in the Nether (a warped forest); in the overworld the endermen come at night in the open (the pack \"endermen\")" };
  }

  // The portal of this visit: given, the one the bot came in by, else one in reach of the eyes (kept as the visit's).
  let portal: Vec3Like | null = options.portal ? cellOf(options.portal) : netherPortalOf(bot);
  if (!portal) portal = portalNear(bot);
  if (portal && (options.portal || !netherPortalOf(bot))) keepNetherPortal(bot, portal);
  const memory = memoryOf(bot, portal);
  let given: Vec3Like | null = options.forest ? cellOf(options.forest) : null;
  // 10l: the hunt's walks and its search in the forest watched for an enderman to look at (within the stare's reach in a
  // forest found) or an angry one coming: stopped for it, the loop takes it. Asked every WALK_LOOK_MS, not every check.
  let watchedAt = 0;
  let watched: string | null = null;
  const watch = (b: Bot): string | null => {
    // Before a forest was reached the hunt fights nothing on its way (the forest branch below has no fight).
    if (!memory.reached) return null;
    if (Date.now() - watchedAt < WALK_LOOK_MS) return watched;
    watchedAt = Date.now();
    const angry = angryAlone(b, memory.leftUntil);
    // 10u: two or more angry ones known about stop the walk (the loop walks on no more then). 13i: not those it left.
    const gathered = gatheredNotLeft(b, memory.leftUntil).length;
    if (gathered >= 2) return (watched = `${gathered} angry endermen known about`);
    // 10a: in a place left (a patch, a forest worked with none met) a calm one does not stop the walk (the loop takes none there).
    const call = angry || leftForestAt(b, b.entity.position) ? null : judge(b, memory.reached ? STARE_REACH : ENDERMAN_RANGE);
    watched = angry ? `an angry enderman ${Math.round(angry.distance)} blocks away` : call && typeof call !== "string" ? `an enderman to look at ${Math.round(call.distance)} blocks away` : null;
    return watched;
  };
  const stoppedFor = (why: string | null): void => {
    if (why) note(`the walk stopped: ${why}`);
    watchedAt = 0;
  };
  // 11v: the looks round of a forest found (the vanilla profile only: the others see all round): ended at once by an angry
  // one alone, a pearl lying, or a calm one to look at (judge: alone, in front, its eyes in sight; not in a place left).
  const looksRound = vanillaSight(bot);
  let lookRounds = 0;
  let lastLookRound = 0;
  let lookedSinceMove = false;
  const lookRoundStop = (b: Bot): string | null => {
    const angry = angryAlone(b, memory.leftUntil);
    if (angry) return `an angry enderman ${Math.round(angry.distance)} blocks away`;
    if (pearlsToTry(b, memory).length > 0) return "a pearl lying";
    if (leftForestAt(b, b.entity.position)) return null;
    const call = judge(b, STARE_REACH);
    return typeof call !== "string" ? `an enderman to look at ${Math.round(call.distance)} blocks away` : null;
  };
  const lookRound = async (when: string): Promise<string | null> => {
    const r = await waitingOnPurpose(bot, "the pearl hunt looking round", () => sweepHorizon(ctx, lookRoundStop));
    lookRounds += 1;
    lastLookRound = Date.now();
    lookedSinceMove = true;
    if (r.stoppedFor) note(`looked round (${when}): stopped after ${r.turned} of ${SWEEP_DEG} degrees for ${r.stoppedFor}`);
    return r.stoppedFor;
  };
  const walkLook = looksRound ? { every: WALK_LOOK_ROUND_MS, run: () => lookRound("walking") } : undefined;
  /** 10a: the time in the forest in this call, and whether an enderman came in sight there (a forest worked with none met is left). */
  let forestMs = 0;
  let endermanMet = false;
  let lastEndermanLook = 0;
  let loopAt = Date.now();

  bot.on("health", onHealth);
  // 14l: with all the rods carried, out of the fortress first (fortressLeaveKnobs), in the call's own try (the health watched).
  // 19e: not at FOOD OUT alone (its lock, bastion.ts fortressFoodKnobs): the walk to the nearest place outside the fortress seen
  // led into its unseen parts at z19g-s8's place (fortressFood19e.itest.ts), unless fortressFoodKnobs.leave.
  const leaving: BastionZone[] = fortressLeaveKnobs.on && (fortressFoodKnobs.leave || fortressLockOf(bot) !== "food") ? fortressCooling(bot) : [];
  let stopped = "";
  let lastLook = 0;
  let idleSince = Date.now();
  let lastWhy = "";
  // near1: the steps off a narrow place or away from lava since the last fight or walk on (STEP_OFFS at most).
  let stepOffs = 0;
  // 13i: 10u's hold for a group: whether one of them comes (GATHER_COMING_BY nearer within GATHER_WAIT_MS).
  const gatherComing = new ComingWatch(GATHER_COMING_BY, GATHER_WAIT_MS);
  // 13t: a stall held on (no nook to be had for a group 12l's rule does not fight): said once until the hold ends.
  let heldOn = false;
  let swordTried = false;
  let forestHereUntil = 0;
  let lastFightAt = Date.now();
  // 16r (endermen.ts ownEndermanJudge, docs/phases/16r.md): while this loop runs with a forest reached on the visit, not in a
  // place left, its own judge takes the endermen and the watcher's cut steps back; before that (the search, the walk to a
  // forest: no fight in them), in a place left and on the way back after the loop the watcher cuts in, as into any program.
  const judgeEnd = ownEndermanJudge(bot, () => memory.reached && !leftForestAt(bot, bot.entity.position));
  try {
    if (leaving.length > 0) note(await leaveFortress(ctx, leaving, huntEnd));
    for (;;) {
      await sleep(ctx, 100);
      const dt = Date.now() - loopAt;
      loopAt = Date.now();
      const inv = countInventory(bot.inventory.slots);
      // The sword worn down: a stone one made from what is carried, once a call; else the hunt stops for it.
      let swordLow = swordLowOf(toolWear(bot));
      if (swordLow && !swordTried && stoneSwordStuff(inv) && !nearbyEntities(bot, { kind: "hostile", maxDistance: 10 }).length) {
        swordTried = true;
        try {
          await craft(ctx, "stone_sword", 1);
          note(`${swordLow}: a stone sword made`);
          swordLow = swordLowOf(toolWear(bot));
        } catch (error) {
          if (ctx.signal.aborted) throw error;
          note(`${swordLow}: no stone sword made (${error instanceof Error ? error.message.slice(0, 120) : String(error)})`);
        }
      }
      const stop = huntStop({
        pearls: pearlsCarried(bot),
        want,
        meals: meals(),
        health: bot.health,
        canEat: !!chooseFood(bot),
        unarmed: unarmedFor(Object.keys(inv), [5, 6, 7, 8].map((s) => bot.inventory.slots[s]?.name ?? null)),
        swordLow,
        out: outStopOf(bot)
      });
      if (stop) {
        stopped = stop;
        break;
      }
      if (Date.now() >= huntEnd) {
        stopped = "time";
        break;
      }
      if (Date.now() - lastFightAt >= QUIET_MS && roves >= 3) {
        stopped = `quiet: no enderman to fight in ${Math.round((Date.now() - lastFightAt) / 60000)} min, ${roves} walks on`;
        break;
      }
      if (Date.now() - lastLook >= LOOK_MS) {
        lastLook = Date.now();
        // The cheap look (the watcher's): its own rays in the vanilla profile only through the walk on's look round.
        lookForWarped(bot, true);
      }
      // 10l, the owner's word ("ALWAYS pick up pearls ... that it does not pick up a pearl must not happen"): a pearl (or a
      // rod, an eye) lying in sight is picked up first, room made for it (the model's choice, else the body's own throw),
      // the hunt waiting for it; one not reached twice is left.
      const lying = pearlsToTry(bot, memory);
      if (lying.length > 0 && !angryAlone(bot, memory.leftUntil)) {
        for (const d of lying) memory.pearlTries.set(d.id, (memory.pearlTries.get(d.id) ?? 0) + 1);
        const pickup = await pickUpMustDrops(ctx, lying[0].position, { radius: 8 });
        note(`${lying.length} ${lying[0].name} lying ${Math.round(lying[0].position.distanceTo(bot.entity.position))} blocks off: ${mustWords(pickup) || "not picked up"}`);
        continue;
      }
      const here = bot.entity.position;

      // 10a: a forest given that was judged a patch or worked with no enderman met is not walked to (the owner's word).
      if (given) {
        const left = leftForestAt(bot, given);
        if (left) {
          note(`the forest given at ${at(given)}: ${left.why}: not walked to; another forest seen, else the search for more`);
          given = null;
        }
      }
      // 10a: in or by a forest not judged yet: the look round that judges it (once a place); a patch, or a forest worked
      // with no enderman met, is no forest to hunt in: on to another, else the search for more.
      const inF = inForest(bot);
      let leftHere: string | null = null;
      if (inF && !given) {
        if (!judgedNear(bot)) {
          const j = judgeForestHere(bot);
          if (j) note(`the forest here: ${j.blocks}${j.forest ? " or more" : ""} of its blocks in sight within ${FOREST_SPAN}: ${j.forest ? "a forest" : `a patch (a forest has ${FOREST_BLOCKS_MIN} or more): no more endermen come to it than elsewhere in the Nether`}`);
        }
        leftHere = leftForestAt(bot, here)?.why ?? null;
      }

      // Not in the forest, or a forest given (by the call, or the search for more of it): to the one given or seen, else the search.
      if (given && flat(given, here) <= IN_FOREST / 2) given = null;
      // 14e: nor one in a bastion's zone, from inside one deeper in (bastion.ts).
      if (given && outOfBastions(bot, [given], "hunt").length === 0) {
        note(`the forest given at ${at(given)} lies in ${zoneName(zoneOf(bot, given, "hunt"))} (or deeper into the one the bot is in): not walked to`);
        given = null;
      }
      // 10l: after a forest was reached, an enderman to look at or an angry one coming (the walks' watch stopped for it) is
      // taken where the bot is, in the forest or at its edge, before the walk on; 10a: a calm one not in a place left (a
      // patch, a forest worked with none met), an angry one anywhere (it comes either way).
      const takeHere = memory.reached && (angryAlone(bot, memory.leftUntil) !== null || (!leftHere && typeof judge(bot, STARE_REACH) !== "string"));
      if (!takeHere && (given || (Date.now() >= forestHereUntil && (!inF || leftHere)))) {
        const seen = given ? { at: given, how: "given" as const } : (() => {
          // 14e: not a forest seen in a bastion's zone (bastion.ts).
          const s = sightingsToHunt(bot).find((x) => outOfBastions(bot, [x.at], "hunt").length > 0) ?? null;
          return s ? { at: s.at, how: "seen" as const } : null;
        })();
        if (seen && flat(seen.at, here) > IN_FOREST / 2) {
          const goal = forestGoal(bot, seen.at);
          const left = huntEnd - Date.now();
          note(`to the forest ${seen.how === "given" ? "given" : "seen"} at ${at(seen.at)}, ${Math.round(flat(seen.at, here))} blocks ${compassDirection(here, seen.at)}${goal ? `, its floor at ${at(goal)}` : ", its floor not in sight: to the column"}`);
          forest = { at: seen.at, how: forest?.how === "searched" ? "searched" : seen.how };
          const from = here.clone();
          try {
            lookedSinceMove = false;
            const why = await huntWalk(ctx, memory, goal ?? { x: seen.at.x, z: seen.at.z }, { range: 3, timeoutMs: Math.max(5000, Math.min(left - 2000, 20000 + flat(seen.at, here) * 900)) }, watch, walkLook);
            stoppedFor(why);
            // 14e (the server test at z13o-s4's place: the way out of a bastion's zone to the forest north lay across a lava
            // stream; the walk ended 65 s later with no error and no step, then the same walk again): a walk to a forest that
            // ended with no stop and got nowhere is one that failed. 14e (review): a walk begun inside a zone, and not one that
            // reached its goal (huntAsideKnobs: the roam's goal floor 2 off, the forest the bot stood in set aside).
            const atGoal = huntAsideKnobs.notAtGoal && flat(goal ?? seen.at, bot.entity.position) <= 4;
            if (!why && !atGoal && bot.entity.position.distanceTo(from) < 6 && flat(seen.at, bot.entity.position) > IN_FOREST && asideActs(bot, from)) {
              note(`the walk there got nowhere (${Math.round(bot.entity.position.distanceTo(from))} blocks): set aside a while`);
              given = null;
              forestSetAside(bot, seen.at);
            }
          } catch (error) {
            // 24b4 (lavaBridge.ts walkEndedUnderFire): a walk ended under a ghast's fire is the program's, not a walk that got nowhere.
            if (ctx.signal.aborted || !(error instanceof ActionError) || walkEndedUnderFire(error)) throw error;
            note(`the walk there: ${error.code}: ${error.message.slice(0, 120)}`);
            if (bot.entity.position.distanceTo(from) < 6) {
              if (given) given = null;
              // 11t: the forest round it set aside a while (its count as before).
              else forestSetAside(bot, seen.at);
            }
          }
          if (given && flat(given, bot.entity.position) <= IN_FOREST) given = null;
          continue;
        }
        const left = huntEnd - Date.now();
        if (left < 20_000) {
          stopped = "time";
          break;
        }
        note(seen ? "the forest seen is here, but none of its floor in sight: the search" : leftHere ? `here ${leftHere}: no other forest seen; the search for more` : "no warped forest in sight or seen: the search outward");
        // 10a: past the patches and the forests worked with none met. 10l: after a forest was reached on this visit, the
        // search too on foot (no pillar's look, no bridge, no boat), watched for an enderman to look at.
        const leftPlaces = leftForestPlaces(bot);
        const r: FindFortressResult = await searchOnce(ctx, memory, Math.floor((left - 5000) / 1000), leftPlaces.length ? { ...WARPED_TARGET, ignore: (x, _y, z) => leftPlaces.some((v) => Math.hypot(v.x - x, v.z - z) <= LEFT_IGNORE) } : WARPED_TARGET, watch);
        search = { calls: (search?.calls ?? 0) + 1, seconds: round1((search?.seconds ?? 0) + r.seconds), walked: (search?.walked ?? 0) + r.walked, found: r.found, pillarLooks: (search?.pillarLooks ?? 0) + (r.pillarLooks ?? 0), boatDescents: (search?.boatDescents ?? 0) + (r.boatDescents ?? 0), ...(r.stoppedBecause ? { stoppedBecause: r.stoppedBecause } : {}) };
        if (r.stoppedBecause?.startsWith(WATCH_STOP)) {
          stoppedFor(r.stoppedBecause.slice(WATCH_STOP.length));
          continue;
        }
        if (r.found && r.at) {
          noteWarped(bot, r.at, r.block ?? "warped_nylium");
          forest = { at: r.at, how: "searched" };
          note(`the search: ${r.block} in sight at ${at(r.at)}, ${r.distance} off ${r.direction}, after ${r.seconds} s and ${r.walked} blocks`);
          // Walked to next round; one found this near is the forest here (the hunt's own looks may not see its floor).
          if (flat(r.at, bot.entity.position) > IN_FOREST / 2) given = cellOf(r.at);
          else forestHereUntil = Date.now() + 60_000;
          continue;
        }
        note(`the search: none in ${r.seconds} s (${r.stoppedBecause ?? "?"})`);
        // 14h: the search's own stop for food at the mark (netherOut.ts) is the hunt's: out, with the walk back.
        stopped = r.stoppedBecause === "time" ? "time" : r.stoppedBecause?.startsWith("food:") ? r.stoppedBecause : `no warped forest: ${r.stoppedBecause ?? "the search ended"}`;
        break;
      }
      forest ??= { at: cellOf(here), how: "here" };
      // 10l: a forest reached (a patch or a forest left is none: 10a); from here on the hunt's walks are on foot.
      if (inF && !leftHere) memory.reached = true;
      // 10a: the time worked in the forest, and whether an enderman came in sight (every LOOK_MS); not in a place left (the
      // 10l walk's stop for an enderman takes one there too).
      if (inF && !leftHere) {
        forestMs += Math.min(dt, 60_000);
        if (!endermanMet && Date.now() - lastEndermanLook >= LOOK_MS) {
          lastEndermanLook = Date.now();
          endermanMet = perceivedNearbyEntities(bot, { name: "enderman", maxDistance: ROVE_ENDERMAN_TO }).length > 0;
        }
      }

      // In the forest. The bar kept up between the fights: the health comes back from a full bar.
      if (bot.food < 20 && (bot.health < 18 || bot.food <= 16) && chooseFood(bot) && !nearbyEntities(bot, { kind: "hostile", maxDistance: 8 }).length) {
        try {
          await eat(ctx);
          eaten += 1;
        } catch (error) {
          if (ctx.signal.aborted) throw error;
        }
        continue;
      }
      // An angry one alone first (one the look made angry after it, say): else a hunt of a calm one beside it stops at once.
      const angry = angryAlone(bot, memory.leftUntil);
      const call = angry ? "an angry enderman" : judge(bot, STARE_REACH);
      const target = typeof call !== "string" ? { target: call.target, distance: call.distance } : angry ? { target: angry.id, distance: angry.distance } : null;
      if (target) {
        const before = pearlsCarried(bot);
        const fightAt = Date.now();
        lastFightAt = fightAt;
        fights += 1;
        // 13i: an angry one's fight asks for the pair (pairStill): a second angry one known in full gear is the next, no stop.
        // The fight is the hunt's: the defend reflex leaves it be (it cuts in otherwise when the angry one comes near);
        // the watcher's rule stops it when another mob turns up, and the flight at low health stays the reflexes'.
        ctx.activity.fighting = true;
        let text: string;
        try {
          text = await huntEnderman(ctx, { target: target.target, distance: target.distance, cut: false, ...(angry && typeof call === "string" ? { pair: pairStill(target.target) } : {}) });
        } finally {
          ctx.activity.fighting = false;
          lookedSinceMove = false;
        }
        throwIfAborted(ctx);
        const dead = !!deathOf(bot, target.target) || (bot.entities[target.target] ? isDead(bot, bot.entities[target.target]) : /^killed/.test(text));
        if (dead) killed += 1;
        note(`${typeof call !== "string" ? "" : angry?.pair ? "one of two angry in full gear: " : "an angry one alone: "}${text}; pearls ${pearlsCarried(bot)} (${pearlsCarried(bot) - before >= 0 ? "+" : ""}${pearlsCarried(bot) - before})`);
        // One its fight did not kill in its time is left a while (angry or not); the watcher's skip list has the calm ones.
        if (!dead && Date.now() - fightAt >= UNKILLED_AFTER_MS) memory.leftUntil.set(target.target, Date.now() + LEFT_AFTER_MS);
        // A fight stopped at once is no fight: a moment's wait, and the idle time runs on (the walk on comes as before).
        if (!dead && Date.now() - fightAt < 1500) {
          await sleep(ctx, 1000);
          continue;
        }
        idleSince = Date.now();
        lastWhy = "";
        stepOffs = 0;
        continue;
      }
      const why = call as string;
      // Said when the reason changes, its numbers aside ("hurt 4 s ago", "hurt 5 s ago" are one).
      const kind = (w: string): string => w.replace(/[0-9.]+/g, "N").replace(/^(no enderman in sight|none within range)$/, "none");
      if (kind(why) !== kind(lastWhy)) {
        note(`held: ${why}`);
        lastWhy = why;
      }
      // near1 (nearEnderman.ts stepOffStand, `stepOff`; the owner's word: "step away from the edge or the lava and then look"):
      // a far one not looked at for the bot's own place: a step to the nearest stand off the edge and the lava first, then the
      // judge again; STEP_OFFS at most before the walk on as before.
      if (nearKnobs.stepOff && memory.reached && (why === "lava near" || why.startsWith("a narrow place")) && stepOffs < STEP_OFFS) {
        const stand = stepOffStand((p) => bot.blockAt(p), bot.entity.position, bot.health, LAVA_CLEAR);
        if (stand) {
          stepOffs += 1;
          note(`${why}: a step off to ${at(stand)}, ${Math.round(flat(stand, bot.entity.position))} blocks ${compassDirection(bot.entity.position, stand)}, before the look`);
          try {
            lookedSinceMove = false;
            await onFoot(ctx, new goals.GoalBlock(stand.x, stand.y, stand.z), STEP_OFF_MS, "a stand off the edge or the lava");
          } catch (error) {
            if (ctx.signal.aborted || !(error instanceof ActionError) || walkEndedUnderFire(error)) throw error;
            note(`the step off: ${error.code}: ${error.message.slice(0, 100)}`);
          }
          continue;
        }
      }
      // Lava by the bot, or nothing to fight for a while (none in sight, a group, a mob or a ghast about): on through the
      // forest. Not while it heals (hurt lately, health, burning, a shot coming): that is waited out where it is.
      const idle = Date.now() - idleSince;
      const healing = /^(hurt |health |burning|a .* coming)/.test(why);
      // 10u (z10m-s7, 178.65 to 178.99: "an angry enderman 14 blocks away: on to the forest's floor not walked yet", two and then
      // three angry about, the walk on a slope over a drop): with two or more angry ones known about, no walk on: they come to
      // the bot where it stands, and the reflexes' answer to the group (endermanGroup.ts) has them there.
      // 13i: not those it left (a fight that did not get to them, a hold they did not come to); the hold at most GATHER_WAIT_MS
      // while none comes nearer: then they are left a while and the hunt walks on (z11z-s3: 8 minutes held, none came).
      const group = memory.reached ? gatheredNotLeft(bot, memory.leftUntil) : [];
      const gathered = group.length;
      // 13t (z13c-s3: "held: 2 ... no walk on" from 5327 s, the stall only at 5377): not started again when the count drops for
      // a moment (one not heard a while), only when none is known.
      if (gathered === 0 || why === "lava near") {
        gatherComing.reset();
        heldOn = false;
      }
      const nearestNow = gathered > 0 ? group[0].position.distanceTo(bot.entity.position) : Number.POSITIVE_INFINITY;
      if (gathered >= 2 && why !== "lava near" && gatherComing.stalled(nearestNow, Date.now())) {
        const heldS = Math.round(gatherComing.since(Date.now()) / 1000);
        // 13t: a group 12l's rule does not fight: the nook where the bot stands (stallNook), at each stall.
        const nookWhy = stallNook({ angry: gathered, fullGear: endermanKit(careGearOf(bot)), knob: endermanGroupKnobs.answer, fightMost: endermanGroupKnobs.fightMost });
        const feet = bot.entity.position;
        const open = bot.entity.onGround && !(bot.entity as unknown as { isInWater?: boolean }).isInWater && !(bot as unknown as { vehicle?: unknown }).vehicle;
        const plan = nookWhy && open ? nookPlan(nookLookupOf(bot), { x: Math.floor(feet.x), y: Math.floor(feet.y + 0.2), z: Math.floor(feet.z) }) : null;
        if (nookWhy && plan) {
          note(`held ${heldS} s: the ${gathered} angry endermen known about do not come (the nearest ${Math.round(nearestNow)} off), ${nookWhy}: into a nook, ${plan.why}`);
          ctx.activity.fighting = true;
          let text: string;
          try {
            // Its hold a wait of the hunt's own (the standstill watch cut the drill's first nook at 30 s).
            text = await waitingOnPurpose(bot, "the pearl hunt in a nook against endermen that do not come", () => nookAgainst(ctx, plan));
          } finally {
            ctx.activity.fighting = false;
            lookedSinceMove = false;
          }
          throwIfAborted(ctx);
          note(`the nook: ${text.slice(0, 240)}`);
          gatherComing.reset();
          idleSince = Date.now();
          lastWhy = "";
          continue;
        }
        if (nookWhy) {
          // 13t: no nook to be had here (v5's drill: out of a nook onto its shaft's filling, none; the walk on then the run's):
          // held on, no walk on: through them is the run's, and past 16 off they teleport in (the drill: 2 of 2 dead).
          if (!heldOn) note(`held ${heldS} s: the ${gathered} angry endermen known about do not come (the nearest ${Math.round(nearestNow)} off), ${nookWhy}, no nook to be had here: held on, no walk on`);
          heldOn = true;
          gatherComing.reset();
          continue;
        }
        for (const e of group) memory.leftUntil.set(e.id, Date.now() + LEFT_AFTER_MS);
        note(`held ${heldS} s: the ${gathered} angry endermen known about do not come (the nearest ${Math.round(nearestNow)} off): left a while, the walk on`);
        gatherComing.reset();
        idleSince = Date.now() - IDLE_MS;
        lastWhy = "";
        continue;
      }
      if (gathered >= 2 && why !== "lava near") {
        if (lastWhy !== "gathered") note(`held: ${gathered} angry endermen known about: no walk on`);
        lastWhy = "gathered";
      } else if (why !== "lava near" && idle >= IDLE_MS && !healing && looksRound && memory.reached && !lookedSinceMove) {
        // 11v: at a stop (a walk's end, a fight's), a look round before the walk on: what it brings into view comes first.
        await lookRound("at a stop");
      } else if (why === "lava near" || (idle >= IDLE_MS && !healing)) {
        idleSince = Date.now();
        const fetched = await fetchLeftBoats(ctx);
        if (fetched) note(fetched);
        // First a lone enderman seen further off (the model's own way in the scenario: each walk toward one brought a
        // kill), then the forest's floor seen not walked yet, away from the fortress's mobs, then a forest seen before.
        // 14e (z13o-s4: the stands 16 from a bastion's bricks seen, then on along its wall to the brute): none of them in a
        // bastion's zone, from inside one only further out (bastion.ts).
        const far = why === "lava near" ? null : loneFarEnderman(endermenSeen(bot).filter((e) => outOfBastions(bot, [e.position], "hunt").length > 0), memory.stands, (p) => lavaByCell(bot, p, ROVE_LAVA));
        const stand = far ? null : nextStand(bot, memory.stands);
        const sighting = far || stand ? null : sightingsToHunt(bot).find((s) => flat(s.at, here) >= 24 && !memory.stands.some((v) => flat(v, s.at) < ROVE_VISITED) && outOfBastions(bot, [s.at], "hunt").length > 0);
        const goal = far ? far.position : stand ? stand : sighting ? (forestGoal(bot, sighting.at) ?? { x: sighting.at.x, y: sighting.at.y + 1, z: sighting.at.z }) : null;
        if (!goal && huntEnd - Date.now() > 30_000) {
          // The forest round here walked over and none other seen: the search for more of it, past what was walked (the
          // fortress search's machinery, the forest's blocks within 24 of the places walked to and of the bot not counted).
          const walked = [...memory.stands, cellOf(here)];
          const leftPlaces = leftForestPlaces(bot);
          const r = await searchOnce(ctx, memory, Math.min(120, Math.floor((huntEnd - Date.now() - 5000) / 1000)), { ...WARPED_TARGET, ignore: (x, _y, z) => walked.some((v) => Math.hypot(v.x - x, v.z - z) <= 24) || leftPlaces.some((v) => Math.hypot(v.x - x, v.z - z) <= LEFT_IGNORE) }, watch);
          search = { calls: (search?.calls ?? 0) + 1, seconds: round1((search?.seconds ?? 0) + r.seconds), walked: (search?.walked ?? 0) + r.walked, found: r.found, pillarLooks: (search?.pillarLooks ?? 0) + (r.pillarLooks ?? 0), boatDescents: (search?.boatDescents ?? 0) + (r.boatDescents ?? 0), ...(r.stoppedBecause ? { stoppedBecause: r.stoppedBecause } : {}) };
          if (r.stoppedBecause?.startsWith(WATCH_STOP)) {
            stoppedFor(r.stoppedBecause.slice(WATCH_STOP.length));
            idleSince = Date.now();
            continue;
          }
          note(`${why}: nothing seen to walk on to; the search for more forest: ${r.found && r.at ? `${r.block} in sight at ${at(r.at)}, ${r.distance} off ${r.direction}` : `none (${r.stoppedBecause ?? "?"})`} after ${r.seconds} s and ${r.walked} blocks`);
          if (r.found && r.at) {
            noteWarped(bot, r.at, r.block ?? "warped_nylium");
            given = cellOf(r.at);
            forestHereUntil = 0;
          }
          idleSince = Date.now();
          continue;
        }
        if (goal) {
          const what = far ? `toward a lone enderman ${Math.round(far.distance)} off` : stand ? "on to the forest's floor not walked yet" : "to a forest seen before";
          note(`${why}: ${what} at ${at(goal)}, ${Math.round(flat(goal, here))} blocks ${compassDirection(here, goal)}`);
          memory.stands.push(cellOf(goal));
          if (memory.stands.length > 80) memory.stands.shift();
          roves += 1;
          stepOffs = 0;
          const walkFrom = here.clone();
          try {
            lookedSinceMove = false;
            stoppedFor(await huntWalk(ctx, memory, goal, { range: far ? 12 : 2, timeoutMs: Math.max(4000, Math.min(huntEnd - Date.now() - 1000, 15000 + flat(goal, here) * 700)) }, watch, walkLook));
          } catch (error) {
            // 24b4: as the walk there's.
            if (ctx.signal.aborted || !(error instanceof ActionError) || walkEndedUnderFire(error)) throw error;
            note(`the walk on: ${error.code}: ${error.message.slice(0, 100)}`);
            // 11t: a forest the walk got nowhere toward is set aside a while (forestSetAside); its count as before.
            if (sighting) {
              if (bot.entity.position.distanceTo(walkFrom) < 6) forestSetAside(bot, sighting.at);
              else sightingFailed(bot, sighting.at);
            }
          }
          continue;
        }
        // Nothing seen to walk on to: the walked places forgotten but the last few, and a look again after the wait.
        memory.stands.splice(0, Math.max(0, memory.stands.length - 4));
      }
      // 11v: a look round while it waits in a forest found (the vanilla profile): at once after a walk or a fight, then every
      // WAIT_LOOK_ROUND_MS; a look round is a wait of its own too. Not with two or more angry ones coming (10u's wait for them).
      if (looksRound && memory.reached && gathered < 2 && (!lookedSinceMove || Date.now() - lastLookRound >= WAIT_LOOK_ROUND_MS)) {
        await lookRound("waiting");
        continue;
      }
      // 10k: the hunt's wait for endermen at the forest (or for the health while it heals): a wait of its own (standstill.ts).
      await waitingOnPurpose(bot, "the pearl hunt waiting for endermen", () => waiting(bot, () => sleep(ctx, 500)));
    }
  } finally {
    judgeEnd();
    bot.removeListener("health", onHealth);
  }

  // 10l2: never over with a pearl lying in sight. The loop's stop for the pearls wanted comes before its pickup of the next
  // pearl lying: in the server test's pickup-end the kill's pickup brought the pearls wanted and the line ended the hunt
  // with a second pearl 9 to 11 off in sight, 8 times of 8. The last pickup, bounded by the call's time.
  const lyingAtEnd = pearlsToTry(bot, memory);
  if (lyingAtEnd.length > 0 && callEnd - Date.now() > 5000) {
    for (const d of lyingAtEnd) memory.pearlTries.set(d.id, (memory.pearlTries.get(d.id) ?? 0) + 1);
    const off = Math.round(lyingAtEnd[0].position.distanceTo(bot.entity.position));
    const pickup = await pickUpMustDrops(ctx, undefined, { timeoutMs: Math.min(MUST_PICKUP_MS, callEnd - Date.now() - 3000) });
    note(`at the end, ${lyingAtEnd.length} ${lyingAtEnd[0].name} lying ${off} blocks off: ${mustWords(pickup) || "not picked up"}`);
  }

  // Back to the portal (or the hunt's start) when the hunt is over: the food, health or gear short, or the pearls there
  // with the rods done (9g: with the rods still short the next work is theirs, from here).
  const over = stopped === "pearls" || /^(food|health|gear):/.test(stopped);
  if (over) {
    const fetched = await fetchLeftBoats(ctx);
    if (fetched) note(fetched);
  }
  // 9g: a hunt that ended other than for its time has worked these forests: the fortress search is not stopped for
  // them again on this visit (it goes on past them).
  if (stopped !== "time") forestHunted(bot, [...memory.stands, cellOf(bot.entity.position)]);
  // 10a: a call that ended for its time after BARREN_MS or more in the forest, no fight and no enderman in sight there: the
  // forest is left for this visit (forests first seen after it are not): the next call goes to another or searches.
  let left: string | undefined;
  if (stopped === "time" && fights === 0 && !endermanMet && forestMs >= BARREN_MS) {
    const minutes = Math.round(forestMs / 60_000);
    forestBarren(bot, [...memory.stands, cellOf(bot.entity.position), ...(forest ? [forest.at] : [])], minutes);
    left = `no enderman in sight in ${minutes} min in this forest: left for this visit`;
    note(left);
  }
  // 14h: the pearls in with the meals under the mark of the way back (z13u-s3 at 157: 12 pearls, 7 meals, 436 blocks): back too.
  const outAtEnd = stopped === "pearls" ? outStopOf(bot) : null;
  const goBack = over && (options.back ?? (backDue(stopped, rodsCarried(bot)) || outAtEnd !== null));
  const to = portal ?? memory.start;
  const what: "portal" | "start" = portal ? "portal" : "start";
  let back: PearlHuntResult["back"];
  if (to) {
    const left = callEnd - Date.now();
    let why: string | undefined;
    if (goBack && left >= BACK_MIN_MS && flat(to, bot.entity.position) > 4) {
      note(`back to the ${what} at ${at(to)}, ${Math.round(flat(to, bot.entity.position))} blocks off`);
      try {
        // 14r: back to a portal in a bastion's or a fortress's zone with those zones' rules off (bastion.ts withPortalZonesOff).
        const walkBack = (): Promise<unknown> => goTo(ctx, to, { range: 3, timeoutMs: left - 2000 });
        await (what === "portal" ? withPortalZonesOff(bot, to, walkBack) : walkBack());
      } catch (error) {
        if (ctx.signal.aborted || !(error instanceof ActionError)) throw error;
        why = `${error.code}: ${error.message.slice(0, 160)}`;
      }
    } else if (goBack && flat(to, bot.entity.position) > 4) why = "no time left in this call";
    const distance = Math.round(bot.entity.position.distanceTo(new Vec3(to.x + 0.5, to.y, to.z + 0.5)));
    back = { to, what, reached: distance <= 5, distance, direction: compassDirection(bot.entity.position, to), ...(why ? { why } : {}) };
  }
  const r = result(stopped, back ? { back } : {});
  if (left) r.left = left;
  // 19j: under the mark, what coming back wants carried in (netherOut.ts foodAheadNow).
  r.next = nextOf({ ...r, out: outAtEnd, ahead: foodAheadNow(bot) });
  note(`stopped: ${stopped}; pearls ${r.pearls} of ${want} (${r.gained >= 0 ? "+" : ""}${r.gained}), ${killed} of ${fights} fights won, ${eaten} meals eaten, ${r.meals} left, lowest health ${r.lowestHealth}${looksRound ? `, ${lookRounds} looks round` : ""}`);
  return r;
}

/** The result's next step, in a sentence. Pure, for the unit tests. 19j: `ahead`, said under the mark only (netherOut.ts aheadBackWords). */
export function nextOf(r: Pick<PearlHuntResult, "stoppedBecause" | "pearls" | "want" | "back" | "meals"> & { rods?: number; left?: string; out?: string | null; ahead?: FoodAhead | null }): string {
  const gather = `mc.gatherFood() at the surface${r.ahead ? ` ${aheadBackWords(r.ahead)}` : ""}`;
  const where = r.back ? (r.back.reached ? `at the ${r.back.what} now` : `the ${r.back.what} at (${r.back.to.x}, ${r.back.to.y}, ${r.back.to.z}) is ${r.back.distance} blocks ${r.back.direction}${r.back.why ? ` (${r.back.why})` : ""}`) : "";
  // 14h: the pearls in, the meals under the mark of the way back (netherOut.ts): out for food first, the rods after.
  if (r.stoppedBecause === "pearls" && r.out) return `${r.pearls} pearls, ${r.meals} meals, under the mark of the way back: ${where ? `${where}; ` : ""}out for food now, not at 0: ${r.back?.reached ? "mc.enterPortal() lets you out" : "on to the portal (mc.goTo it) and mc.enterPortal()"}, ${gather}${r.rods !== undefined && r.rods < RODS_WANTED ? ", then back for the rods" : ""}`;
  // 9g: the pearls of a forest met in the fortress search: the rods next, the search going on from here (the way out after them).
  if (r.stoppedBecause === "pearls" && r.rods !== undefined && r.rods < RODS_WANTED) return `${r.pearls} pearls; the rods next (${r.rods} carried): ${afterPearls(r.rods).replace(/^after them /, "")}${where ? `; for the way out later, ${where}` : ""}`;
  if (r.stoppedBecause === "pearls") return `${r.pearls} pearls: ${where ? `${where}; ` : ""}${r.back?.reached ? "mc.enterPortal() goes home" : "go to the portal (mc.pearlHunt() again walks back) and through it"}`;
  if (r.stoppedBecause === "time" && r.left) return `${r.left}; call mc.pearlHunt() again: it goes to another forest seen, else searches for more (${r.pearls} of ${r.want})`;
  if (r.stoppedBecause === "time") return `call mc.pearlHunt() again: it goes on where it is (${r.pearls} of ${r.want})`;
  // 14h: under the mark of the way back (netherOut.ts) the way out; a lone hoglin or a mushroom pair in sight the body takes itself.
  if (r.stoppedBecause.startsWith("food") && / under the mark /.test(r.stoppedBecause)) return `${r.meals} meals: ${where ? `${where}; ` : ""}out for food now, not at 0: ${r.back?.reached ? "mc.enterPortal() lets you out" : "on to the portal (mc.goTo it) and mc.enterPortal()"}, ${gather}, then back for the rest of the pearls (a lone hoglin or a brown and a red mushroom in sight on the way the body takes itself)`;
  if (r.stoppedBecause.startsWith("food")) return `${r.meals} meals: ${where ? `${where}; ` : ""}food first: a lone hoglin here (mc.gatherFood(), the pack "nether"), or the overworld's (mc.gatherFood() by day), then back for the rest of the pearls`;
  if (r.stoppedBecause.startsWith("gear")) return `${where ? `${where}; ` : ""}make or fetch what is short (a stone sword: 2 cobblestone or blackstone and a stick), then call it again`;
  if (r.stoppedBecause.startsWith("health")) return `${where ? `${where}; ` : ""}heal first (food), then call it again`;
  if (r.stoppedBecause.startsWith("no warped forest")) return "call it again with { forest: {x, y, z} } for a forest you saw, or go on searching (call it again)";
  if (r.stoppedBecause.startsWith("quiet")) return `none to fight here for a while (${r.pearls} of ${r.want}): call it again (it walks on and searches for more of the forest), or with { forest: {x, y, z} } for another forest you saw`;
  return where;
}
