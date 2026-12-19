// 6t: the bare night respawn. In z1j's s6b run (fc68548) the bot died in lava at 110.9 min and respawned at
// its start's spawn point at night with nothing; within 10 minutes a skeleton and a spider killed it twice
// more. Most of it was the arming reflex standing still in a craft that could not finish (windows.ts); the
// rest is the night itself: bare, a spider is faster than the flight and a skeleton shoots it as it runs.
// The owner's rules (6e): a respawn is a fresh start, mobs round it are run from at once, the respawn is at
// the surface. What a player does there, in this order:
//   1. Beside its own bed (the respawn point, nightBed.ts) with no monster within the game's 8: to bed again
//      at once; the night is skipped. The bed routine does it; the respawn point's bed counts as its own and
//      the last life's waits after refused sleeps are forgotten (nightBed.ts).
//   2. A sword's makings carried: the sword (armUp.ts), then the fight is the defend reflex's.
//   3. Monsters near that a flight does not shake (a spider within 10, a skeleton in sight within 16): into a
//      hole for the moment, dug by hand where the ground lets the hand dig (dirt, grass, sand), three down
//      with one of the dug blocks over the head, so that the bot stands in a cell two high, sealed (the idle
//      routine's dig-in, idle.ts). Sealed, the reflexes leave the mobs be (reflexes.ts sealedIn). It holds
//      there a while, then the program has it (the model digs out, or works below ground).
//   4. Otherwise the flight, as before (reflexes.ts, from 10 at night with no armour).
//
// 7y, the death of z1y-s1 (4e533de, 15.7 min, "slain by Husk"): the run began in the badlands with nothing, no tree
// in sight; for 15 minutes the bot carried 3 red sand and 2 sand and nothing else. The night came at 9.6 on the
// desert's coast; from 11.6 on 25 flights ("no weapon and spider 9.7 blocks away (night at the surface ...: from
// 10)", then husks, zombies, a parched), the model walking on between them, until a zombie and three husks caught
// it at 15.7. 6t's hole was for a respawn only, and the run's start is none. So any bot with nothing (no weapon, no
// armour, no sword's makings) at night at the surface with mobs about is in 6t's spot (judgeDigIn):
//   - any mob that walks within BARE_NEAR leads to it, not only a spider or a shooter in sight (z1y's flights from
//     the zombies and husks went on till a group of four caught it); the leads (DIG_IN_LEAD, DIG_IN_LEAD_NARROW) as 6t's;
//   - the hole only with a roof (a block carried that does not fall, or the dirt its own digs give): an open hole
//     lets a narrow mob follow the bot down (6t's measure), and the sand of a desert falls, so roofs nothing;
//   - none here, a hole column with a roof further off (HOLE_FAR) that lies away from every mob, walked to;
//   - none there (terracotta and stone, which the hand does not dig; sand with nothing to roof it): up a pillar out
//     of their reach with the blocks carried, sand and red sand too (pillarUp.ts, 7h's measure: 2 to 3 up, no zombie
//     or husk reaches the top), when all that is about is of the kind a pillar keeps off; else the flight, as before;
//   - held until the day, or until it has a weapon (bareNightIn); after a respawn within RESPAWN_NIGHT_MS 6t's hold
//     (HOLE_HOLD_MS), so that the things lying where it died (gone in 5 minutes) can still be fetched.
// The owner's "no walling in and waiting at good health" is for a bot with something to fight with; this is the
// fresh-start exception, as 6t's.
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { place } from "./blocks";
import { nightHour, thundering } from "./caution";
import { chooseWeapon } from "./combat";
import { sleep, waitFor, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { chooseFood, eat, lastResortFood } from "./food";
import { runGoal, stopNavigation } from "./nav";
import { nearbyEntities } from "./observe";
import { pillar } from "./pillar";
import { pillarOutOfReach, pillarPlanOf, pillarProof } from "./pillarUp";
import { poisonToCome } from "./poison";
import { spawnDigRefusal } from "./spawnCell";
import { recentHits } from "./threats";
import { CLIMB_WAIT_MS, FLUID_CELLS, HOLE_OPEN, POCKET_TOTAL_MAX_MS, digPocket, pocketHere, pocketKnobs, pocketLead, walkerWithin, walkersAbout, type PocketPlan } from "./sandPocket";

/** The time after a respawn the bare night rules hold. */
export const RESPAWN_NIGHT_MS = 120_000;
/** Dug this deep: the feet three down, the head two, the roof in the ground's own level (idle.ts). */
export const HOLE_DEPTH = 3;
/** The hole's column within this many blocks across of the bot. */
export const HOLE_NEAR = 3;
/** Held in the hole at most this long, unless the day comes first. */
export const HOLE_HOLD_MS = 45_000;
/** Dig-ins after one respawn at most: one that a program walked out of is not dug again and again. */
export const MAX_DIG_INS = 2;
/** A spider (it climbs, and runs as fast as a sprint) this near: no flight shakes it. */
export const SPIDER_NEAR = 10;
/** A skeleton in sight this near: it shoots the bot as it runs. */
export const SHOOTER_NEAR = 16;
/** Below this the three digs take too long under a spider's bites: the flight, as before. */
export const DIG_IN_MIN_HEALTH = 10;
/**
 * A spider nearer than this: the flight first (the get-away), the hole once it is this far behind. Two digs by
 * hand (about 2 s) put the bot's box under a mob's reach at the rim; a spider covers about 3 blocks a second.
 * Measured (respawnNight.itest, the first version): dug in with the spider 1.8 off, bitten all through the
 * dig, dead in the hole; the flights that followed kept it alive (a sprint outruns a spider).
 */
export const DIG_IN_LEAD = 6;
/**
 * Any other hostile nearer than this: the flight first. A mob as narrow as a player (a zombie, a skeleton)
 * follows the bot down a hole that is still open: measured (the second version), a skeleton dropped into the
 * hole after the bot, the roof went on over both, and it hit the bot to death in there. The digs and the roof
 * take about 3.5 s; a zombie covers about 2.3 blocks a second.
 */
export const DIG_IN_LEAD_NARROW = 9;
/** 7y: bare at night, any mob that walks this near leads to the hole (the hostiles' list's own reach, reflexes.ts FLEE_DISTANCE). */
export const BARE_NEAR = 16;
/** 7y: a hole column this far across when none within HOLE_NEAR has a roof (walked to, away from every mob). */
export const HOLE_FAR = 10;
/** 7y: shelters (holes, pillars) taken in one night at most when bare: one breached is taken again, not without end. */
export const NIGHT_SHELTERS = 4;
/** 7y: the bare night's pillar puts the feet this far over their floor where 3 blocks are carried (pillarUp.ts `over`). */
export const BARE_PILLAR_OVER = 3;

const CLIMBERS = new Set(["spider", "cave_spider"]);
const SHOOTERS = new Set(["skeleton", "stray", "bogged", "parched"]);
/**
 * 7y: not what leads a bare bot into a hole: a creeper is run from (reflexes.ts, its own branch first), a drowned is the
 * water's rules' (waterThreats.ts, the owner's word: always away from it), and what flies or lives in the water does not
 * walk up to the hole.
 */
const NO_SHELTER_CUE = new Set(["creeper", "drowned", "phantom", "ghast", "blaze", "guardian", "elder_guardian", "shulker", "vex", "bat", "ender_dragon", "wither"]);
/** Dug by hand in a second or less, and dropping itself (or dirt): the hole's three blocks. */
export const HAND_DIGGABLE = new Set(["dirt", "grass_block", "podzol", "coarse_dirt", "rooted_dirt", "mycelium", "mud", "muddy_mangrove_roots", "sand", "red_sand", "clay", "moss_block", "dirt_path", "farmland", "snow_block", "suspicious_sand"]);
/** What goes over the head: never what falls onto it. */
const ROOFS = ["dirt", "coarse_dirt", "rooted_dirt", "mud", "clay", "moss_block", "cobblestone", "cobbled_deepslate", "stone", "netherrack", "oak_planks", "spruce_planks", "birch_planks"];
/** 7y: what the hand's dig of a ground block gives that roofs the hole (grass gives dirt; sand and clay give none that does). */
const ROOF_DROPS: Record<string, string> = { dirt: "dirt", grass_block: "dirt", podzol: "dirt", mycelium: "dirt", dirt_path: "dirt", farmland: "dirt", coarse_dirt: "coarse_dirt", rooted_dirt: "rooted_dirt", mud: "mud", moss_block: "moss_block" };
// 9l: the two moved to sandPocket.ts (its pocket stands on the same cells), the same sets.
const OPEN = HOLE_OPEN;
const FLUIDS = FLUID_CELLS;

/** The entity kinds that walk (mineflayer's `type`): not a dropped item, an arrow or an orb. */
const LIVING = new Set(["hostile", "mob", "animal", "passive", "player", "ambient", "water_creature"]);

const respawns = new WeakMap<object, { at: number; digIns: number }>();
const installed = new WeakSet<object>();

/** Notes each respawn (a death, then the spawn): the bare night rules hold for RESPAWN_NIGHT_MS after it. */
export function watchRespawns(bot: Bot): void {
  if (installed.has(bot)) return;
  installed.add(bot);
  let dead = false;
  bot.on("death", () => {
    dead = true;
  });
  bot.on("spawn", () => {
    if (!dead) return;
    dead = false;
    respawns.set(bot, { at: Date.now(), digIns: 0 });
  });
}

/** For the tests: the respawn noted now (or forgotten with null). */
export function noteRespawn(bot: object, at: number | null): void {
  if (at === null) respawns.delete(bot);
  else respawns.set(bot, { at, digIns: 0 });
}

/** Milliseconds since the last respawn, or null when there was none this session. */
export function sinceRespawn(bot: object, now = Date.now()): number | null {
  const r = respawns.get(bot);
  return r ? now - r.at : null;
}

export interface DigInState {
  sinceRespawnMs: number | null;
  /** Night at the surface of the overworld (caution.ts). */
  night: boolean;
  armour: "none" | "part" | "full";
  armed: boolean;
  /** A sword's makings carried (armUp.ts armingPlan): the sword first. */
  makings: boolean;
  /** Sealed in already (a roof and walls). */
  sealed: boolean;
  /** Dig-ins since the last respawn (6t: MAX_DIG_INS within RESPAWN_NIGHT_MS of it). */
  digIns: number;
  /** 7y: shelters taken this night (NIGHT_SHELTERS), for the bare bot that did not just respawn. */
  tonight?: number;
  hostiles: Array<{ name: string; distance: number; inSight: boolean }>;
}

/** Whether the respawn noted is within RESPAWN_NIGHT_MS: 6t's fresh respawn, with its short hold. */
export function freshRespawn(sinceRespawnMs: number | null): boolean {
  return sinceRespawnMs !== null && sinceRespawnMs <= RESPAWN_NIGHT_MS;
}

/**
 * Whether the bot digs in now, and why (pure, for the tests). 6t: within RESPAWN_NIGHT_MS of a respawn. 7y: any bot with
 * nothing, the run's start too, and any mob that walks within BARE_NEAR, not only a spider or a shooter in sight.
 */
export function judgeDigIn(s: DigInState): string | null {
  if (!s.night || s.armed || s.armour !== "none" || s.sealed || s.makings) return null;
  const fresh = freshRespawn(s.sinceRespawnMs);
  if (fresh ? s.digIns >= MAX_DIG_INS : (s.tonight ?? 0) >= NIGHT_SHELTERS) return null;
  // One too near for the digs: the flight first (the get-away), the hole once it is behind.
  if (s.hostiles.some((e) => e.distance < (CLIMBERS.has(e.name) ? DIG_IN_LEAD : DIG_IN_LEAD_NARROW))) return null;
  const spider = s.hostiles.find((e) => CLIMBERS.has(e.name) && e.distance <= SPIDER_NEAR);
  const shooter = s.hostiles.find((e) => SHOOTERS.has(e.name) && e.distance <= SHOOTER_NEAR && e.inSight);
  const walker = s.hostiles.find((e) => !NO_SHELTER_CUE.has(e.name) && e.distance <= BARE_NEAR);
  const by = spider ?? shooter ?? walker;
  if (!by) return null;
  const what = spider ? `${spider.name} ${spider.distance} blocks away (no flight shakes it)` : shooter ? `${by.name} ${by.distance} blocks away in sight (it shoots the bot as it runs)` : `${by.name} ${by.distance} blocks away (a flight from one at night with nothing only meets the next)`;
  if (fresh) return `respawned ${Math.round((s.sinceRespawnMs ?? 0) / 1000)} s ago at night with nothing, ${what}: into a hole for the moment`;
  return `at night at the surface with nothing (no weapon, no armour, nothing for a sword), ${what}: into a hole, or up a pillar out of their reach, until the day`;
}

// 7j, the death of z1r-s8 (16.3 min): armed (a stone sword) but bare, it came up its stair at night with health 3; at
// the surface two skeletons and a creeper: the group's flight ran 23 blocks under their arrows (3 to 0.5), the
// low-health flight 46 and 46 more, and a skeleton's arrow killed it. A player at 3 at night with shooters about digs
// a hole and puts a block over it rather than run across the open. So, measured against the line's flight
// (sealAll7j.itest "night", docs/phases/7j.md): any bot, not only after a respawn, at night at the surface with no full
// gear, low (LOW_DIG_IN_AT, the poison's still to come counted as lost), a walking shooter in sight within 16, none
// too near for the digs (the 6t leads): the same hole, before the group's flight (an exception to the owner's
// flee-first). `digInKnobs.lowNight` switches it (DIGIN_LOW_NIGHT=on|off).
//
// 7r, the owner's word (2026-11-22, translated): "yes, at low health he may wall himself in and wait; and if he cannot
// heal, he should wait until it is day." So the low dig-in is on by default (DIGIN_LOW_NIGHT=off switches it off), for
// full gear too by the measurement (digInKnobs.lowFull), and
// its hold is the low one (holdLow): in the hole until healed (HEALED_AT), eating there while the bar is under 18; when
// it cannot heal (the bar under 18 and nothing to eat, or the health not rising), until the day.

/** 7j: at or below this health (the poison's still to come counted as lost), the low dig-in at night. */
export const LOW_DIG_IN_AT = 6;
/**
 * 7j: the switch (sealAll7j.itest "night", docs/phases/7j.md): measured for it, the bot armed but bare at 4 at
 * night on open grass with two skeletons set on it 12.8 off: alive 5 of 6 with it (dug in 4 times, 3 of them with
 * nothing lost), 1 of 6 with the line's flights. 7r: on by default, the owner's word; DIGIN_LOW_NIGHT=off switches it off.
 */
export const digInKnobs = {
  lowNight: (process.env.DIGIN_LOW_NIGHT ?? "on").trim().toLowerCase() !== "off",
  /**
   * 7r: full gear at low health digs in too (DIGIN_LOW_FULL=off switches it off). Measured (answers7r.itest "armoured":
   * full iron, a shield and an iron sword at 4 at night, the two skeletons and the creeper): without it 4 of 5 alive, the
   * lowest 1.8, 0, 4, 1.2, 1.2 (the guard stood in the open under the arrows, or the flight ran under them); with it 3 of
   * 3, nothing lost, healed to 16.5 in the hole in 25 s. The owner's word names no gear.
   */
  lowFull: (process.env.DIGIN_LOW_FULL ?? "on").trim().toLowerCase() !== "off"
};

/**
 * 7r: the low hold ends healed at this health (the poison's still to come counted as lost). It is above every flight
 * threshold of the night at the surface (reflexes.ts fleeAt: 12 with no armour, 14 with two hostiles near, its cap), with
 * a skeleton's arrow (2 to 4 on easy) to spare, and the group read asks its most there (readDanger: need 3 from 14).
 * Further to 20 would cost 4 more heals (6 more food points, about 16 s at the bar's 18) for no threshold crossed.
 */
export const HEALED_AT = 16;
/** 7r: the low hold at most this long: the night by caution.ts's hours (12,500 to 500) is 12,000 ticks, 10 minutes at 20 a second. */
export const LOW_HOLD_MS = 600_000;
/** 7r: the reaction's limit beyond the hold: the walk to the column, the three digs and the roof (about 10 s), the meals. */
export const LOW_HOLD_SLACK_MS = 30_000;
/** 7r: the health not risen this long with the bar at 18 or more and no poison on: it does not heal (at 18 a heal comes every 4 s). */
export const HEAL_STALL_MS = 20_000;
/** The bar from which the health regenerates (the game's 18). */
const HEALS_FROM = 18;
/** 7r: a hurt that is not the poison's taking the health to this or less in the hole: near death there (the poison never kills: poison.ts). */
const DYING_AT = 2;

export interface LowDigInState {
  /** Night at the surface of the overworld (caution.ts). */
  night: boolean;
  armour: "none" | "part" | "full";
  /** The health, the poison's still to come taken off (poison.ts). */
  health: number;
  sealed: boolean;
  hostiles: Array<{ name: string; distance: number; inSight: boolean }>;
}

/** 7j: whether a bot low at night at the surface digs in now, and why (pure, for the tests). */
export function judgeLowDigIn(s: LowDigInState): string | null {
  if (!s.night || (s.armour === "full" && !digInKnobs.lowFull) || s.sealed || s.health > LOW_DIG_IN_AT) return null;
  if (s.hostiles.some((e) => e.distance < (CLIMBERS.has(e.name) ? DIG_IN_LEAD : DIG_IN_LEAD_NARROW))) return null;
  const shooters = s.hostiles.filter((e) => SHOOTERS.has(e.name) && e.distance <= SHOOTER_NEAR && e.inSight);
  if (shooters.length === 0) return null;
  const by = shooters[0];
  return `health ${Math.round(s.health * 10) / 10}/20 at night at the surface, ${by.name} ${by.distance} blocks away in sight${shooters.length > 1 ? ` (${shooters.length} shooters)` : ""}: into a hole until healed, not a long run under their arrows`;
}

export interface LowHoldState {
  health: number;
  food: number;
  /** The health the poison will still take (poison.ts). */
  poison: number;
  /** Something to eat carried (the safe food, else the last resort: food.ts). */
  edible: boolean;
  /** Day for the monsters in the open (caution.ts nightHour false). */
  day: boolean;
  /** Milliseconds since the health last rose (or since the hold began). */
  stalledMs: number;
  /** Why the hole no longer shelters the bot (a mob in it, a hit, near death), or null. */
  breach: string | null;
}

export type LowHoldStep = { do: "eat" } | { do: "wait"; cannot: string | null } | { do: "end"; kind: "healed" | "day" | "breach"; why: string };

/**
 * 7r: the low hold's next step (pure, for the tests). Ends at once on a breach; healed at HEALED_AT (the poison's still
 * to come counted as lost), by day or by night (at good health the night is no reason to wait, caution.ts); eats while
 * the bar is under 18 with food carried; when it cannot heal (the bar under 18 and nothing to eat, or the health not
 * risen for HEAL_STALL_MS with the bar at 18 or more and no poison on) it waits until the day, and ends then.
 */
export function lowHoldStep(s: LowHoldState): LowHoldStep {
  if (s.breach) return { do: "end", kind: "breach", why: s.breach };
  const r1 = (v: number): number => Math.round(v * 10) / 10;
  if (s.health - s.poison >= HEALED_AT) return { do: "end", kind: "healed", why: `health ${r1(s.health)}/20: healed` };
  if (s.food < HEALS_FROM && s.edible) return { do: "eat" };
  const cannot = s.food < HEALS_FROM ? `the bar ${s.food}/20 with nothing to eat (no healing under 18)` : s.poison <= 0 && s.stalledMs >= HEAL_STALL_MS ? `the health not risen in ${Math.round(s.stalledMs / 1000)} s at the bar ${s.food}/20` : null;
  if (cannot && s.day) return { do: "end", kind: "day", why: `could not heal (${cannot}); it is day` };
  return { do: "wait", cannot };
}

type Lookup = (p: Vec3Like) => { name: string; boundingBox: string } | null | undefined;

/**
 * The columns to dig the hole in (pure, for the tests), nearest first: a cell within HOLE_NEAR across and
 * a block up or down that the bot can stand in, three blocks under it the hand digs, a solid floor under
 * those, solid walls round the three (no cave beside it, no fluid), and nothing `refused` (the spawn
 * point's floor, spawnCell.ts).
 */
export function holeSpots(lookup: Lookup, feet: Vec3Like, refused: (cell: Vec3Like) => boolean = () => false, near = HOLE_NEAR): Vec3Like[] {
  const at = (x: number, y: number, z: number) => lookup({ x, y, z });
  const open = (x: number, y: number, z: number): boolean => {
    const b = at(x, y, z);
    return !!b && OPEN.has(b.name);
  };
  const solid = (x: number, y: number, z: number): boolean => {
    const b = at(x, y, z);
    return !!b && b.boundingBox === "block" && !FLUIDS.test(b.name);
  };
  const out: Array<Vec3Like & { d: number }> = [];
  for (let dx = -near; dx <= near; dx++) {
    for (let dz = -near; dz <= near; dz++) {
      for (const dy of [0, -1, 1]) {
        const x = feet.x + dx;
        const y = feet.y + dy;
        const z = feet.z + dz;
        if (!open(x, y, z) || !open(x, y + 1, z)) continue;
        let ok = true;
        for (let k = 1; k <= HOLE_DEPTH && ok; k++) {
          const b = at(x, y - k, z);
          ok = !!b && HAND_DIGGABLE.has(b.name) && !refused({ x, y: y - k, z });
          for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (ok && !solid(x + sx, y - k, z + sz)) ok = false;
        }
        if (!ok || !solid(x, y - HOLE_DEPTH - 1, z)) continue;
        out.push({ x, y, z, d: Math.hypot(dx, dz) + Math.abs(dy) * 0.5 });
        break;
      }
    }
  }
  return out.sort((a, b) => a.d - b.d).map(({ x, y, z }) => ({ x, y, z }));
}

/** The dig-ins after the last respawn, counted. */
function countDigIn(bot: object): void {
  const r = respawns.get(bot);
  if (r) r.digIns += 1;
}

export function digInsSinceRespawn(bot: object): number {
  return respawns.get(bot)?.digIns ?? 0;
}

/** The living entity in the hole's column at `here` (the feet's cell up to the roof), other than the bot. */
function inHole(bot: Bot, here: Vec3Like): { name?: string } | undefined {
  return Object.values(bot.entities).find((e) => e !== bot.entity && e.position && LIVING.has(String(e.type)) && Math.abs(e.position.x - (here.x + 0.5)) < 0.5 + (e.width ?? 0.6) / 2 && Math.abs(e.position.z - (here.z + 0.5)) < 0.5 + (e.width ?? 0.6) / 2 && e.position.y >= here.y - 0.5 && e.position.y < here.y + HOLE_DEPTH);
}

/**
 * 7y: onto the middle of the hole's column before the first dig: a bot that walked up stands across two cells, and the
 * dig under its feet leaves it standing on the next one (bareNight7y.itest's grass with the walking stand-in: at x .1 of
 * the cell, "dug under the feet, but did not drop"). pillar.ts's ontoTheMiddle moves the bot only when its middle is over
 * the air. Sneaking (no step off an edge), at most 1.5 s.
 */
async function centreOn(ctx: ActionContext, cell: Vec3Like): Promise<void> {
  const { bot } = ctx;
  const off = (): number => Math.hypot(bot.entity.position.x - (cell.x + 0.5), bot.entity.position.z - (cell.z + 0.5));
  // Within 0.15 of the middle the box (0.3 each way) is inside the cell.
  if (off() < 0.15) return;
  stopNavigation(bot);
  const p = bot.entity.position;
  await bot.look(Math.atan2(-(cell.x + 0.5 - p.x), -(cell.z + 0.5 - p.z)), 0, true);
  bot.setControlState("sneak", true);
  bot.setControlState("forward", true);
  try {
    await waitFor(ctx, () => off() < 0.15, 1500, 10);
  } finally {
    bot.setControlState("forward", false);
    bot.setControlState("sneak", false);
  }
  await waitFor(ctx, () => bot.entity.onGround, 500, 25);
}

/**
 * 7r: the low hold in the hole at `here` (the owner's word): until healed, eating there; when it cannot heal, until the
 * day (lowHoldStep). Ends at once when a mob comes into the hole or hits the bot there, or near death from a hurt that is
 * not the poison's; the reflexes' life-saving reactions (lava, air, fire, a wall at the head) cut it as any reaction.
 * At most LOW_HOLD_MS. Says what happened and what is next, for the model.
 */
export async function holdLow(ctx: ActionContext, here: Vec3Like, options: { walls?: boolean } = {}): Promise<string> {
  // 8v: the same hold in walls of placed blocks (the owner's word: walled in by placing blocks, not by digging).
  const shelter = options.walls ? "walls" : "hole";
  const { bot } = ctx;
  const t0 = Date.now();
  const health0 = bot.health;
  let best = bot.health;
  let risenAt = t0;
  let last = bot.health;
  const meals: string[] = [];
  let cannot: string | null = null;
  let failedMealAt = 0;
  const r1 = (v: number): number => Math.round(v * 10) / 10;
  const poisoned = (): boolean => {
    const id = bot.registry?.effectsByName?.Poison?.id;
    return id !== undefined && !!(bot.entity.effects as unknown as Record<number, unknown> | undefined)?.[id];
  };
  const day = (): boolean => !nightHour(bot.time?.timeOfDay ?? 6000, thundering(bot));
  const out = (what: string): string => {
    const ate = meals.length ? `, ate ${meals.join(", ")}` : "";
    return `held there ${Math.round((Date.now() - t0) / 1000)} s${ate}; health ${r1(health0)} to ${r1(bot.health)}, the bar ${bot.food}/20: ${what}`;
  };
  while (Date.now() - t0 < LOW_HOLD_MS) {
    const now = Date.now();
    if (bot.health > best + 0.01) {
      best = bot.health;
      risenAt = now;
    }
    const mob = inHole(bot, here);
    const hit = recentHits(bot, now - t0 + 1).filter((h) => h.t >= t0).pop();
    const dropped = bot.health < last - 0.01;
    last = bot.health;
    const breach = mob ? `a ${mob.name ?? "mob"} came into the ${shelter}` : hit ? `struck by ${hit.name} in the ${shelter}` : dropped && bot.health <= DYING_AT && !poisoned() ? `health ${r1(bot.health)} and falling, not by the poison: near death in the ${shelter}` : null;
    const food = chooseFood(bot) ?? lastResortFood(bot);
    const step = lowHoldStep({ health: bot.health, food: bot.food, poison: poisonToCome(bot), edible: !!food && now - failedMealAt > 2000, day: day(), stalledMs: now - risenAt, breach });
    if (step.do === "end") {
      if (options.walls) {
        if (step.kind === "healed") return out(`healed${day() ? "" : " (still night: at good health the night is no reason to wait)"}. Out of the walls by digging one (mc.goTo digs its way); the skeletons are fought at hand again`);
        if (step.kind === "day") return out(`${step.why}, the monsters in the open burn now: ${food ? "" : "food first (none carried that heals); "}out of the walls by digging one`);
        return out(`${step.why}: the walls shelter no more, the hold is over (the reflexes have it)`);
      }
      if (step.kind === "healed") return out(`healed${day() ? "" : " (still night: at good health the night is no reason to wait)"}. Carry on below ground from the hole (mine on; mc.goTo digs its way), or dig the roof and a stair up`);
      if (step.kind === "day") return out(`${step.why}, the monsters in the open burn now: ${food ? "" : "food first (none carried that heals); "}out by digging the roof and a stair (mc.goTo digs its way), or carry on below ground`);
      return out(`${step.why}: the hole shelters no more, the hold is over (the reflexes have it)`);
    }
    if (step.do === "eat" && food) {
      try {
        const r = await eat(ctx, food);
        meals.push(r.ate);
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        failedMealAt = Date.now();
      }
      continue;
    }
    if (step.do === "wait") cannot = step.cannot ?? cannot;
    await sleep(ctx, 500);
  }
  return out(`the hold's limit (${LOW_HOLD_MS / 60000} min)${cannot ? `; could not heal (${cannot})` : ""}. ${options.walls ? "Out of the walls by digging one" : "Carry on below ground from the hole, or dig the roof and a stair up"}`);
}

/**
 * Into the hole: to its column, three down by hand, a dug block over the head, then held there until the
 * day or HOLE_HOLD_MS; 7r, `low` (the low dig-in): held until healed, or when it cannot heal until the day (holdLow).
 * Says what it did.
 */
export async function digIn(ctx: ActionContext, options: { low?: boolean } = {}): Promise<string> {
  const { bot } = ctx;
  countDigIn(bot);
  const feet = bot.entity.position.floored();
  const spots = holeSpots((p) => bot.blockAt(new Vec3(p.x, p.y, p.z)), feet, (c) => spawnDigRefusal(bot, c) !== null);
  if (spots.length === 0) throw new ActionError("not_found", `no ground within ${HOLE_NEAR} that the hand digs ${HOLE_DEPTH} down (dirt, grass, sand over a solid floor)`);
  const spot = spots[0];
  if (feet.x !== spot.x || feet.z !== spot.z || feet.y !== spot.y) {
    await runGoal(ctx, new goals.GoalBlock(spot.x, spot.y, spot.z), 5000, `to the hole's column at (${spot.x}, ${spot.y}, ${spot.z})`);
  }
  await centreOn(ctx, spot);
  const dug = await pillar(ctx, -HOLE_DEPTH);
  const here = bot.entity.position.floored();
  // One that came down the hole after the bot is not roofed in with it: out, the flight's.
  const inside = inHole(bot, here);
  if (inside) throw new ActionError("failed", `dug ${dug.dug} down at (${spot.x}, ${spot.y}, ${spot.z}), but a ${inside.name ?? "mob"} came down the hole after the bot: no roof over the two`);
  const items = bot.inventory.items();
  const roof = ROOFS.find((n) => items.some((i) => i.name === n));
  let roofed = "no block to put over the head";
  if (roof) {
    try {
      await place(ctx, roof, { x: here.x, y: here.y + 2, z: here.z });
      roofed = `a ${roof} over the head`;
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      roofed = `no roof (${error instanceof Error ? error.message : String(error)})`;
    }
  }
  if (options.low) return `dug ${dug.dug} down by hand at (${spot.x}, ${spot.y}, ${spot.z}) to (${here.x}, ${here.y}, ${here.z}), ${roofed}; ${await holdLow(ctx, here)}`;
  const t0 = Date.now();
  const day = (): boolean => {
    const t = bot.time?.timeOfDay ?? 6000;
    return t >= 23_000 || t < 12_500;
  };
  while (Date.now() - t0 < HOLE_HOLD_MS && !day()) await sleep(ctx, 500);
  const held = Math.round((Date.now() - t0) / 1000);
  return `dug ${dug.dug} down by hand at (${spot.x}, ${spot.y}, ${spot.z}) to (${here.x}, ${here.y}, ${here.z}), ${roofed}; held there ${held} s${day() ? ", till the day" : ""}: out by digging the roof and a stair (mc.goTo digs its way), or work on below ground`;
}

// ---- 7y: the bare night (z1y-s1: the run's start with nothing) ----

const nights = new WeakMap<object, { night: number; shelters: number }>();

/** The night a game time (ticks, days counted) belongs to: from one dusk (12,000) to the next the same number (pure). */
export function nightOf(time: number): number {
  const tod = ((time % 24000) + 24000) % 24000;
  const day = Math.floor(time / 24000);
  return tod >= 12000 ? day : day - 1;
}

function nightNow(bot: Bot): number {
  const t = Number((bot.time as unknown as { time?: number } | undefined)?.time ?? bot.time?.timeOfDay ?? 0);
  return nightOf(Number.isFinite(t) ? t : 0);
}

/** 7y: the shelters the bare bot took this night (judgeDigIn's `tonight`, at most NIGHT_SHELTERS). */
export function sheltersTonight(bot: Bot): number {
  const n = nights.get(bot);
  return n && n.night === nightNow(bot) ? n.shelters : 0;
}

function countShelter(bot: Bot): void {
  const night = nightNow(bot);
  const n = nights.get(bot);
  nights.set(bot, { night, shelters: n && n.night === night ? n.shelters + 1 : 1 });
}

/** For the tests: the night's shelters forgotten. */
export function forgetShelters(bot: object): void {
  nights.delete(bot);
}

export interface ShelterMob {
  name: string;
  position: Vec3Like;
}

/** The cells the hole's digs take at a column, the top first. */
function dugCells(spot: Vec3Like): Vec3Like[] {
  return Array.from({ length: HOLE_DEPTH }, (_, k) => ({ x: spot.x, y: spot.y - k - 1, z: spot.z }));
}

/**
 * 7y: the hole for the bare night (pure, for the tests): a column of holeSpots's within HOLE_FAR with a roof for it, a
 * block carried that does not fall (`roofCarried`) or what its own digs give (ROOF_DROPS: dirt from grass; sand gives
 * none). The nearest within HOLE_NEAR across; else the nearest further off that lies away from every mob: no nearer to
 * any than the bot is now, and that one's lead (DIG_IN_LEAD, DIG_IN_LEAD_NARROW) and 2 more off. Null: none (the pillar
 * or the flight then).
 */
export function bareHole(lookup: Lookup, feet: Vec3Like, opts: { roofCarried: string | null; mobs: ReadonlyArray<ShelterMob>; refused?: (cell: Vec3Like) => boolean }): { spot: Vec3Like; roof: string; far: boolean } | null {
  const centre = (c: Vec3Like): { x: number; z: number } => ({ x: c.x + 0.5, z: c.z + 0.5 });
  const flat = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);
  const here = centre(feet);
  const refused = opts.refused ?? (() => false);
  const roofOf = (spot: Vec3Like): string | null => opts.roofCarried ?? dugCells(spot).map((c) => ROOF_DROPS[lookup(c)?.name ?? ""]).find(Boolean) ?? null;
  // The near columns first (the common case, a few lookups), the far ring only when none of them has a roof.
  for (const spot of holeSpots(lookup, feet, refused, HOLE_NEAR)) {
    const roof = roofOf(spot);
    if (roof) return { spot, roof, far: false };
  }
  for (const spot of holeSpots(lookup, feet, refused, HOLE_FAR)) {
    if (Math.max(Math.abs(spot.x - feet.x), Math.abs(spot.z - feet.z)) <= HOLE_NEAR) continue;
    const roof = roofOf(spot);
    if (!roof) continue;
    const at = centre(spot);
    if (!opts.mobs.every((m) => flat(at, m.position) >= flat(here, m.position) && flat(at, m.position) >= (CLIMBERS.has(m.name) ? DIG_IN_LEAD : DIG_IN_LEAD_NARROW) + 2)) continue;
    return { spot, roof, far: true };
  }
  return null;
}

// ---- 9l: the early dig-in (z9c-s1, z9f-s6: the desert's bare night; sandPocket.ts) ----

/** 9l: the reaction's limit beyond the hold's for a pocket: its digs (POCKET_TOTAL_MAX_MS), the wait at day and the climb out. */
export const POCKET_SLACK_MS = POCKET_TOTAL_MAX_MS + CLIMB_WAIT_MS + 30_000;

export interface EarlyPocketState {
  /** Night at the surface of the overworld (caution.ts). */
  night: boolean;
  armour: "none" | "part" | "full";
  armed: boolean;
  /** A sword's makings carried (armUp.ts armingPlan). */
  makings: boolean;
  sealed: boolean;
  sinceRespawnMs: number | null;
  /** Shelters taken this night (NIGHT_SHELTERS). */
  tonight: number;
  health: number;
  /** A hole with a roof within HOLE_NEAR (7y's, dug when a mob comes): then no early dig-in. */
  roofedNear: boolean;
  /** The pocket here (sandPocket.ts): its lead, its layer and the ground over it; null where there is none. */
  pocket: { lead: number; layer: string; ground: string } | null;
  /** The hostile mobs within sandPocket.ts POCKET_LEAD_SCAN. */
  mobs: ReadonlyArray<{ name: string; distance: number }>;
}

/**
 * 9l: whether the bare bot digs in now, before any mob is on it (pure, for the tests): at night at the surface with
 * nothing (judgeDigIn's bare), on ground that roofs no hole near (sand: 7y's roofed hole does not apply), a pocket here,
 * no mob that could follow it down the shaft within the pocket's lead. Not after a fresh respawn (6t's own), nor past the
 * night's shelters, nor below DIG_IN_MIN_HEALTH (the flight's then, as 7y's).
 */
export function judgeEarlyPocket(s: EarlyPocketState): string | null {
  if (!pocketKnobs.on || !s.night || s.armed || s.armour !== "none" || s.makings || s.sealed) return null;
  if (freshRespawn(s.sinceRespawnMs) || s.tonight >= NIGHT_SHELTERS || s.health < DIG_IN_MIN_HEALTH) return null;
  if (s.roofedNear || !s.pocket) return null;
  if (walkerWithin(s.mobs, s.pocket.lead)) return null;
  return `at night at the surface with nothing (no weapon, no armour, nothing for a sword), ${s.pocket.ground} under the feet that roofs no hole, no mob that could follow the bot down within ${s.pocket.lead}: a pocket under the ${s.pocket.layer} now, before they come, sealed until the day`;
}

/** 9l: a hole with a roof within HOLE_NEAR (a block carried that does not fall, or the dirt its own digs give). */
function roofedHoleNear(bot: Bot): boolean {
  const roofCarried = ROOFS.some((n) => bot.inventory.items().some((i) => i.name === n));
  const lookup: Lookup = (p) => bot.blockAt(new Vec3(p.x, p.y, p.z));
  return holeSpots(lookup, bot.entity.position.floored(), (c) => spawnDigRefusal(bot, c) !== null).some((spot) => roofCarried || dugCells(spot).some((c) => ROOF_DROPS[lookup(c)?.name ?? ""]));
}

/** 9l: judgeEarlyPocket on the bot's world now: the why, or null. */
export function earlyPocketWhy(bot: Bot, s: Pick<EarlyPocketState, "night" | "armour" | "armed" | "makings" | "sealed">): string | null {
  if (!pocketKnobs.on || !s.night || s.armed || s.armour !== "none" || s.makings || s.sealed || !bot.entity) return null;
  const sinceRespawnMs = sinceRespawn(bot);
  if (freshRespawn(sinceRespawnMs) || bot.health < DIG_IN_MIN_HEALTH || sheltersTonight(bot) >= NIGHT_SHELTERS) return null;
  if (roofedHoleNear(bot)) return null;
  const plan: PocketPlan | null = pocketHere(bot, (c) => spawnDigRefusal(bot, c) !== null);
  const under = bot.blockAt(bot.entity.position.floored().offset(0, -1, 0))?.name ?? "the ground";
  return judgeEarlyPocket({ ...s, sinceRespawnMs, tonight: sheltersTonight(bot), health: bot.health, roofedNear: false, pocket: plan ? { lead: pocketLead(plan.seenMs), layer: plan.layer, ground: under } : null, mobs: walkersAbout(bot) });
}

/** Poisoned now (the poison never kills: poison.ts). */
function poisonedNow(bot: Bot): boolean {
  const id = bot.registry?.effectsByName?.Poison?.id;
  return id !== undefined && !!(bot.entity.effects as unknown as Record<number, unknown> | undefined)?.[id];
}

/**
 * The hole's hold, sealed (7y; 6t's before held HOLE_HOLD_MS or till the day): until the day, a weapon in hand, or
 * `holdMs`; at once on a breach (a mob in the hole, a hit there, near death from a hurt that is not the poison's). Eats
 * while the bar is under 18 with food carried. Says what happened and what is next, for the model.
 */
async function holdInHole(ctx: ActionContext, here: Vec3Like, holdMs: number): Promise<string> {
  const { bot } = ctx;
  const t0 = Date.now();
  const health0 = bot.health;
  let last = bot.health;
  const meals: string[] = [];
  let failedMealAt = 0;
  const r1 = (v: number): number => Math.round(v * 10) / 10;
  const day = (): boolean => !nightHour(bot.time?.timeOfDay ?? 6000, thundering(bot));
  const out = (what: string): string => `held there ${Math.round((Date.now() - t0) / 1000)} s${meals.length ? `, ate ${meals.join(", ")}` : ""}; health ${r1(health0)} to ${r1(bot.health)}: ${what}`;
  const onward = "out by digging the roof and a stair (mc.goTo digs its way), or work on below ground";
  while (Date.now() - t0 < holdMs) {
    const now = Date.now();
    const mob = inHole(bot, here);
    const hit = recentHits(bot, now - t0 + 1).filter((h) => h.t >= t0).pop();
    const dropped = bot.health < last - 0.01;
    last = bot.health;
    if (mob) return out(`a ${mob.name ?? "mob"} came into the hole: it shelters no more (the reflexes have it)`);
    if (hit) return out(`struck by ${hit.name} in the hole: it shelters no more (the reflexes have it)`);
    if (dropped && bot.health <= DYING_AT && !poisonedNow(bot)) return out(`health ${r1(bot.health)} and falling, not by the poison: near death in the hole`);
    if (day()) return out(`the day came, the monsters in the open burn now (husks and those under cover do not): ${onward}`);
    const weapon = chooseWeapon(bot);
    if (weapon) return out(`a ${weapon} in hand: ${onward}`);
    const food = chooseFood(bot) ?? lastResortFood(bot);
    if (bot.food < HEALS_FROM && food && now - failedMealAt > 2000) {
      try {
        meals.push((await eat(ctx, food)).ate);
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        failedMealAt = Date.now();
      }
      continue;
    }
    await sleep(ctx, 500);
  }
  return out(`the hold's ${Math.round(holdMs / 1000)} s: ${onward}`);
}

/** The ground under the feet in words, for why there is no hole. */
function groundWords(bot: Bot, roofCarried: string | null): string {
  const under = bot.blockAt(bot.entity.position.floored().offset(0, -1, 0))?.name ?? "nothing";
  if (!HAND_DIGGABLE.has(under)) return `${under} under the feet, which the hand does not dig`;
  return roofCarried ? `${under} under the feet, too thin or open beside it` : `${under} under the feet, and nothing carried or dug there that does not fall to put over the head`;
}

/**
 * 7y: the bare night's shelter (judgeDigIn): the hole with a roof (bareHole), walked to when it lies further off, the
 * roof put on, held until the day or a weapon (holdInHole); else, with no such hole, up a pillar out of their reach with
 * the blocks carried, sand too (pillarUp.ts), when all about is of the kind a pillar keeps off, held there the same and
 * not come down by itself. `fresh` (6t's respawn within RESPAWN_NIGHT_MS): held HOLE_HOLD_MS at most, the things where it
 * died still to fetch. Throws when there is neither (not_found) or the pillar did not go up: the flight then.
 */
export async function bareNightIn(ctx: ActionContext, options: { fresh?: boolean; early?: boolean; gain?: (ctx: ActionContext, safe: number) => Promise<string> } = {}): Promise<string> {
  const { bot } = ctx;
  const holdMs = options.fresh ? HOLE_HOLD_MS : LOW_HOLD_MS;
  const feet = bot.entity.position.floored();
  const roofCarried = ROOFS.find((n) => bot.inventory.items().some((i) => i.name === n)) ?? null;
  const mobs = nearbyEntities(bot, { kind: "hostile", maxDistance: BARE_NEAR + 8 });
  const hole = bareHole((p) => bot.blockAt(new Vec3(p.x, p.y, p.z)), feet, { roofCarried, mobs, refused: (c) => spawnDigRefusal(bot, c) !== null });
  if (hole) {
    countShelter(bot);
    countDigIn(bot);
    const { spot } = hole;
    if (feet.x !== spot.x || feet.z !== spot.z || feet.y !== spot.y) {
      await runGoal(ctx, new goals.GoalBlock(spot.x, spot.y, spot.z), hole.far ? 8000 : 5000, `to the hole's column at (${spot.x}, ${spot.y}, ${spot.z})`);
    }
    await centreOn(ctx, spot);
    const dug = await pillar(ctx, -HOLE_DEPTH);
    const here = bot.entity.position.floored();
    const inside = inHole(bot, here);
    if (inside) throw new ActionError("failed", `dug ${dug.dug} down at (${spot.x}, ${spot.y}, ${spot.z}), but a ${inside.name ?? "mob"} came down the hole after the bot: no roof over the two`);
    const roof = ROOFS.find((n) => bot.inventory.items().some((i) => i.name === n));
    let roofed = "no block to put over the head";
    if (roof) {
      try {
        await place(ctx, roof, { x: here.x, y: here.y + 2, z: here.z });
        roofed = `a ${roof} over the head`;
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        roofed = `no roof (${error instanceof Error ? error.message : String(error)})`;
      }
    }
    const walked = hole.far ? `, ${Math.round(Math.hypot(spot.x - feet.x, spot.z - feet.z))} off on the side away from them` : "";
    return `dug ${dug.dug} down by hand at (${spot.x}, ${spot.y}, ${spot.z})${walked} to (${here.x}, ${here.y}, ${here.z}), ${roofed}; ${await holdInHole(ctx, here, holdMs)}`;
  }
  const ground = groundWords(bot, roofCarried);
  // 9l (sandPocket.ts): no hole with a roof (a desert's sand roofs nothing): a pocket under the layer below it, sealed with
  // two blocks, when no mob that could follow the bot down is within its lead. Not after a fresh respawn (its things to
  // fetch: 6t's short hold, and the pocket's way out is a climb).
  const refused = (c: Vec3Like): boolean => spawnDigRefusal(bot, c) !== null;
  let pocket = !options.fresh && pocketKnobs.on ? pocketHere(bot, refused) : null;
  let follower = pocket ? walkerWithin(walkersAbout(bot), pocketLead(pocket.seenMs)) : null;
  // 9l, the coordinator's third point: a flight from 10 ends 14 off and the ones it ran from come again (z9f-s6: 15 flights
  // from one zombie, back at 10 each time 2 to 4 s later), so the pocket's lead never opens by itself. One flight that gains
  // it (the flight's end at the lead), then the pocket where it ends, when there is one and none is within its lead there.
  let gained = "";
  if (pocket && follower && options.gain) {
    gained = `${follower.name} ${follower.distance} off within the pocket's lead of ${pocketLead(pocket.seenMs)}: ${await options.gain(ctx, pocketLead(pocket.seenMs) + 1)}; `;
    pocket = pocketHere(bot, refused);
    follower = pocket ? walkerWithin(walkersAbout(bot), pocketLead(pocket.seenMs)) : null;
  }
  if (pocket && !follower) {
    countShelter(bot);
    countDigIn(bot);
    const day = (): boolean => !nightHour(bot.time?.timeOfDay ?? 6000, thundering(bot));
    const text = await digPocket(ctx, pocket, holdMs, { centre: centreOn, hold: (c, here, ms) => holdInHole(c, here, ms), day });
    return `no hole the hand digs with a roof within ${HOLE_FAR} (${ground}); ${gained}a pocket under the ${pocket.layer} instead: ${text}`;
  }
  const noPocket = pocket && follower ? `a pocket under the ${pocket.layer} wants no ${follower.name} within ${pocketLead(pocket.seenMs)} (one ${follower.distance} off)` : "no pocket under it either (no layer the hand digs under the sand, or water or a cave beside it)";
  if (options.early) throw new ActionError("not_found", `no hole the hand digs with a roof within ${HOLE_FAR} (${ground}), ${gained}and ${noPocket}`);
  // No hole with a roof: up a pillar out of their reach, when all about is of the kind a pillar keeps off (PILLAR_PROOF).
  // 3 over their floor where the blocks allow (a zombie jumping at the foot reaches a top 2 over it: bareNight7y.itest), else 2.
  const high = pillarPlanOf(bot, BARE_NEAR, { falling: true, over: BARE_PILLAR_OVER });
  const plan = high.ok ? high : pillarPlanOf(bot, BARE_NEAR, { falling: true });
  if (!plan.ok) throw new ActionError("not_found", `no hole the hand digs with a roof within ${HOLE_FAR} (${ground}), ${gained}${noPocket}, and no pillar out of their reach (${plan.why})`);
  countShelter(bot);
  const day = (): boolean => !nightHour(bot.time?.timeOfDay ?? 6000, thundering(bot));
  const up = await pillarOutOfReach(ctx, { near: BARE_NEAR, holdMs, falling: true, ...(high.ok ? { over: BARE_PILLAR_OVER } : {}), stay: true, until: () => (day() ? "the day came" : chooseWeapon(bot) ? "a weapon in hand" : null) });
  if (!up.up) throw new ActionError("failed", `no hole the hand digs with a roof within ${HOLE_FAR} (${ground}), and the pillar did not go up: ${up.text}`);
  return `no hole the hand digs with a roof within ${HOLE_FAR} (${ground}); ${gained}against ${[...new Set(mobs.filter((m) => pillarProof(m.name)).map((m) => m.name))].join(" and ") || "them"}: ${up.text}`;
}
