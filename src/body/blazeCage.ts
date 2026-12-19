// The blaze cage (5w, the owner's request): a hardcoded farming routine for blaze rods at a fortress
// spawner. The bot walks into the spawner's room, closes it into a cage of solid blocks (the roof
// first, then the walls and the gaps, the entrance last, behind itself: cagePlan.ts), and in there
// kills the blazes the spawner keeps putting inside in melee, aggressively, the shield down, picking
// up the rods; it walls itself in a corner only at a real emergency, heals, and takes that inner wall
// down again so that blazes can spawn. It puts out the fires in its room itself (a fire's light stops
// the spawner: spawnerFacts.itest.ts).
//
// 5y, the owner's direction: before it builds, a few of the spawner's blazes shot with the bow from a
// covered spot in sight of it, outside its 16 where one is (no new blazes come then); on the way in and
// while it builds the owner's standing rules (the shield by mob kind, the flight from a dangerous group
// through or past them, one mob that strikes at hand fought with the shield, the shield against the
// shots), the blocks placed whenever nothing is near or between the fights (fendOff); the full
// suspension of the reflexes (cagePhase.ts "farm": melee without the shield) only once the cage is
// closed. The room 3 high by default; the emergency by the health's fall; the slits beside the top
// row's fence posts closed.
//
// 21a (docs/phases/21a.md), the owner's word of 2026-12-06 after z21e and z21f burned in their cages: the room closed as fast
// as it can be. Armoured and at half its health or over, it is built straight through (no fight, shield or pause of its own for
// the blazes, no flight or shield of the reflexes'); under that it walls itself in at its own cell (never a block into a blaze),
// heals only inside its walls (walled in again where it is when pushed out), and goes on the same way (cageThroughKnobs).
//
// 24c3 (docs/phases/24c3.md): the build's emergency among the blazes at hand in the room. A blaze within the sword's reach in the
// bot's cell or in a cell its walls take there is fought first (its blows come through no wall, push the bot off its stand and
// keep the walls open), the walls are read standing after a jump, and a meal before the walls while it burns is a knob, off
// (the owner's order "wall in, heal, build on"): cageAtHandKnobs.
//
// 24c4 (docs/phases/24c4.md), the owner's word of 2026-12-08 on 24c3's question ("Regarding the burning and the eating, switch
// it on"): burning at MEAL_FIRST_AT (6) or under, the meal before the emergency's walls is on (eat, then wall in, heal, build on;
// otherwise "wall in, heal, build on" as before), and the emergency's walk to its stand after it holds: the shield down
// and the hand held for that walk, raised again at its end (cageStepWalkKnobs).
//
// 25f (docs/phases/25f.md), the owner's word of 2026-12-10 after z25f: with only a few rods left the cage farms them in
// one go, under the mark of the way back too; under 6 meals it is left at once, whatever the rods (cageFinishKnobs).
// 25f2 (docs/phases/25f2.md), the owner's answers of 2026-12-10: the cage is left at 6 meals, not under 6 (the 8x
// reserve for the way out stays: the finish holds only above it); and the build has the same stop at 6 while rods are missing
// (cageBuildFoodKnobs: a long build among the blazes ate 17 meals to 4 and to 0 in the server tests).
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { goals, type Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { carriesBow, holdsBowAndArrows, lineToTarget, neutralInLine, shoot } from "./archery";
import { bowHeldBack } from "./bowLock";
import { place, type PlaceOptions } from "./blocks";
import { healthLost, watchHealthLoss } from "./breakOff";
import { STEW_FREE_SLOTS, chooseFood, eat, stewFirst } from "./food";
import { countMeals, roundMeals } from "../core/meals";
import { countInventory, normalizeDimension } from "../core/worldState";
import { chooseWeapon } from "./combat";
import { sleep, throwIfAborted, waitFor, guarded, insideHold, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { equipUnlocked, inventoryCount } from "./items";
import { goTo, runGoal, stopNavigation } from "./nav";
import { perceivedBlockAt, perceivedFindBlocks } from "./perception";
import { nearbyEntities, type EntityInfo } from "./observe";
import { reachableCells, readMelee } from "./reflexes";
import { guardStep, guardUp, shotComing, endGuard, forgetGuard, shieldInOffHand, strike, letGoOfJump, fightWithShield, shieldKind } from "./shield";
import { mobKnown } from "./mobKnown";
import { usedHand } from "./useSlow";
import { entityInSight } from "./sight";
import { onFire, isDead, lastAttacker } from "./threats";
import { wornOut } from "./caution";
import { poisonToCome } from "./poison";
import { blockSight, eyesAt, eyesOf, entityInReach, faceSight } from "./vanilla";
import { cageFireKnobs, cagePhase, insideCage, setCagePhase } from "./cagePhase";
import { fireCellsAt } from "./wallFire";
import { beginWait, waitingOnPurpose } from "./standstill";
import { findSpawner } from "./spawnerSearch";
import { placedAt } from "./placed";
import { DEFAULT_HEIGHT, EXIT_DROP, simulate, cageExit, interiorOf, rockRoofCells, standingWall, cageExits, cellSight, chooseCageAsync, closing, emergencyWalls, fillable, inBox, key, kindOf, liftWanted, nextSlitFix, nextStep, openSlits, roomClosed, shellOf, closedKind, sideOf, walkInRoom, type CageHeight, type CagePlan, type CellInfo, type CellKind, type V3, type WorldNow, type SightTest, type Step, type CageChoice, type Box, type CellLookup } from "./cagePlan";
import { postHalfWidth } from "./vanilla";
import { stepUpOrWhy } from "./pillar";
import { FEED_MARGIN, SOURCES_MAX, lavaFeeds, lavaIn, lavaWatched, nextLavaFill, type LavaLookup } from "./cageLava";
import { GoalOntoFortress, ontoFortress, standsOnFortress, type OntoResult } from "./fortressAccess";
import { aheadBackWords, foodAheadNow, holdOutLine, outLatched, outReadingOf, type FoodAhead } from "./netherOut";
import { rodsOf } from "../core/runItems";
import { RODS_WANTED } from "./warpedForest";

/** Blocks a cage is built of, in the order they are used: not netherrack before the others (a fire on its top burns for ever), nothing that gives light (it stops the spawner) or falls. */
export const CAGE_BLOCKS = ["cobblestone", "cobbled_deepslate", "blackstone", "nether_bricks", "stone", "deepslate", "andesite", "diorite", "granite", "tuff", "basalt", "polished_basalt", "polished_blackstone", "netherrack", "soul_soil", "dirt"];

export interface BlazeCageOptions {
  /** The spawner's position; else the nearest in sight within 48. */
  spawner?: Vec3Like;
  /** Stop once this many blaze rods are carried (7). */
  rods?: number;
  /** Farm at most this long, in minutes (7; the whole call ends within 570 s, the 600 s a program gets). */
  minutes?: number;
  /** Dig the cage's blocks back afterwards (false: the cage stays). */
  takeDown?: boolean;
  /** The room's clear height to aim at (3, the owner's; 2 where 3 cannot be closed from inside or the blocks do not reach; 4 or 5 when asked). */
  height?: number;
  /** Blazes to shoot with the bow from range before the build (3; 0: none). */
  thin?: number;
  /** 6b: with no spawner given and none in sight, how long to search for one first (seconds, CAGE_SEARCH_S). */
  searchSeconds?: number;
}

/** 9r: the middle wall as built: its plane, its opening, its cells closed and open. */
export interface MiddleWall {
  axis: "x" | "z";
  at: number;
  opening: Vec3Like;
  closed: number;
  open: number;
}

/** The thinning from range before the build (5y). */
export interface Thinned {
  killed: number;
  /** Blazes about the spawner seen while it shot. */
  seen: number;
  arrows: number;
  seconds: number;
  /** From how far off the spawner's middle it shot. */
  from: number;
  /** The spot: "here", or where it walked to (and how covered). */
  spot: string;
  stoppedBecause: string;
}

export interface BlazeCageResult {
  ready: boolean;
  why?: string;
  spawner?: Vec3Like;
  /** The room's clear height planned (the roof this many above the floor); `clear`: as built, the rock inside the room counted. */
  height?: number;
  clear?: number;
  /** What each height would have taken (blocks) and could not close (cells), as weighed from inside. */
  heights?: Array<{ height: number; blocks: number; stuck: number }>;
  built?: { placed: number; alreadyClosed: number; seconds: number; jumps: number; failed: number; blocked?: number; closed: boolean; open?: Vec3Like; slits?: { capped: number; swapped: number; open: number }; middle?: MiddleWall };
  thinned?: Thinned;
  /** The mobs fought near before the cage was closed (5y, fendOff): fights with the shield at one at hand, kills, shields up to a shot. */
  fended?: { fights: number; killed: number; shielded: number };
  hits: { building: number; farming: number; healthLostBuilding: number; healthLostFarming: number };
  killed: number;
  rods: number;
  rodsGained: number;
  emergencies: number;
  firesOut: number;
  mended: number;
  lowestHealth: number;
  seconds: number;
  stoppedBecause: string;
  blocksLeft: number;
  takenDown?: number;
  /** 8x: after a stop for food (stoppedBecause "food: ..."), what to do next, in a sentence. */
  next?: string;
  /** 8x: the way out of the cage after a stop for food, what it did. */
  left?: string;
  /** 9x: lava in the spawner's room at the call: what the fill of its sources did (makeRoomSafe). */
  lava?: LavaMade;
  /** What happened, a line each (at most 40). */
  log: string[];
}

/**
 * 5y, the emergency by the health's fall (5w's open item 1: the walls at health 9, or 12 burning,
 * fired 12 times in one life of n3-cage's second run, 10 to 20 s each, and slowed the build; of 5w's
 * 40 emergencies 38 came burning at 8.2 to 11.9 with 2.7 to 9.7 lost in the 5 s before, mostly the
 * fire's own 1 a second, which a meal holds): walled in at 8 or less always (at 5 the walls came too late in
 * 5w's server test: a blaze's punch and its fire took the rest while the fourth block went in); up to
 * 14 when the last 5 s's loss kept up would take the rest within 10 s (the walls take 2 to 4 s; with 8 s
 * the near spawner's server test under fire walled in at 10 with 7.2 lost and went on down to 0.8 in
 * the walls; over 5w's 40, 10 s fires at 14, 8 s at 5).
 */
export const EMERGENCY_FLOOR = 8;
export const EMERGENCY_UP_TO = 14;
export const EMERGENCY_HORIZON_MS = 10000;
export const LOSS_WINDOW_MS = 5000;

/**
 * 13v (z13b-s2, z13h-s7): the knobs of the emergency's changes, for a measure on one tree (CAGE13V=off: all off): the block
 * over the head on a support where it has no face, the shield to a shot while healed in the walls, the walls kept when the
 * time is up with the health at the floor, and the heal on to full past its 45 s while a mob is in the room.
 */
export const cageKnobs = { overSupport: process.env.CAGE13V !== "off", healShield: process.env.CAGE13V !== "off", keepUnhealed: process.env.CAGE13V !== "off", healOn: process.env.CAGE13V !== "off" };

/**
 * 18k (z18g-s8, 173.2 min, docs/phases/18k.md): the knobs of the build's end (CAGE18K=off: all four off, the line b04da667).
 * `slitEmergency`: the emergency between the steps of the top row's slits (closeSlits) as between the build's blocks. The
 * run's build loop ended by its time (BUILD_MS) a second after its second emergency had healed (the two took 138 of its 150 s,
 * among 3 to 5 blazes no block of the walls went in); the slits were capped next with 3 blazes in the room and no emergency
 * looked for: 20 to 3.9 in 13 s, burning (at 13 with 7 lost in 5 s the rule was due), no third emergency.
 * `healBeforeLeave`: a room not closed is left (8x review's rule) only after the emergency when its rule holds then (walled
 * in where it can leave from, healed to full, out from there): the run left it at 3.9 burning, onto the magma rim outside,
 * and burned to death 3 s later in the break-off's walls ("the walls first, through the fire").
 */
export const cageEndKnobs = { slitEmergency: process.env.CAGE18K !== "off", healBeforeLeave: process.env.CAGE18K !== "off", buildOn: process.env.CAGE18K !== "off", roof: process.env.CAGE18K !== "off" };
/*
 * 18k, the owner's word of 2026-12-03 on z18g-s8: "A cage that could not be finished in the time: he should not just go
 * out but heal up accordingly and finish building, and with it he must not act without regard for his life either, so the
 * normal reflexes should kick in and pause the building accordingly." `buildOn`: the build's time
 * (BUILD_MS) up with closing cells still open, blocks carried and the call's time left (BUILD_ON_MIN_MS): healed first where not
 * healed (the emergency's walls, building: to 16, to full with a blaze in the room, 13v), then the build on for another BUILD_MS.
 * The leave of a room not closed only at the call's end, out of blocks or with no cell left to try. His correction:
 * "While building in, the reflexes should not kick in after all ... above all he should not run away or anything when many
 * blazes are around him right then. Only when he gets low on health should he just wall himself in, heal, build on." So the
 * reflexes stand back in
 * the build as before (cagePhase.ts); the one pause is the emergency, looked for at every step of the build (each pass's top,
 * the room's clearing, the slits and the fires' round: slitEmergency; the build on and the leave: buildOn, healBeforeLeave).
 * And on z18f-s7 ("... place a block directly above himself, and so is really completely walled in and safe; this can also
 * apply to all the wall-in reflexes"): `roof`: the emergency's walls with the cell over the head in a room of any height
 * (before: a room 2 high only), its block against the room's roof over it or, where none is there yet, against a block put on a
 * head-level wall's top in a jump (13v's overSupport), in every emergency of the cage (before: the build's only).
 */
/** 18k: the build is not gone on with less of the call's time left than this (the cage's leave and the return within it). */
const BUILD_ON_MIN_MS = 30000;

/**
 * 18m (z18f-s7, 207.13 min, docs/phases/18m.md), the owner's word of 2026-12-03: "As soon as he has all the rods he
 * wants, and he did not just have to wall himself in because of low health, he should leave the cage at once; the task counts as
 * done then after all; waiting for a blaze only to leave the cage then makes no sense." `leave`: the rods
 * done with no foe with the bot at that moment, the cage is left at once all the same (9r's leave came only with foes in the
 * bot's half); first walled in and healed (the emergency's `leaving`: at a stand it can leave from, to full, out from there) only
 * when the emergency's own rule (emergencyDue: at 8 or under, or a fall that would take the rest within 10 s) is due right then.
 * z18f-s7's call returned "farmed: rods" with the bot at 10.5 inside its closed cage, 2 off the live spawner, no blaze in its
 * half; one spawned in 1.7 off within 2 s, the break-off walled the bot in where it stood beside the spawner, and it died there
 * 70 s later with its 7 rods (18k: the blows through the fence's corner). Not with `takeDown` (its dig from inside is the call's
 * end then). CAGE18M=off: the line c6bef73e.
 */
export const rodsEndKnobs = { leave: process.env.CAGE18M !== "off" };

/**
 * 18m: what the rods' end does (pure, for the unit tests): "walls" (walled in and healed first, then out of the cage), "out" (out
 * at once) or "stay" (the call returns with the bot in the cage). With foes with the bot (9r, the owner of 2026-11-24): under
 * HEALED the walls, else out at once. With none (18m, `leave`): the walls when the emergency's rule is `due`, else out at once;
 * the line (`leave` off) and a call with `takeDown` stay.
 */
export function rodsEndWay(s: { foes: number; health: number; due: boolean; leave: boolean; takeDown: boolean }): "walls" | "out" | "stay" {
  if (s.foes > 0) return s.health < HEALED ? "walls" : "out";
  if (!s.leave || s.takeDown) return "stay";
  return s.due ? "walls" : "out";
}

/**
 * 13v: the head-level wall beside the stand a support for the block over the head goes on (pure): of the four sides at the
 * head's level, one that is a full block (a wall placed or the room's own) or a fence's post (its top a face) with open air
 * over it, the nearest a blaze first (`near`: its distance to the nearest blaze); null with none.
 */
export function overSupport(world: Pick<WorldNow, "full" | "open" | "post">, stand: V3, near: (c: V3) => number): V3 | null {
  const sides = [
    { x: 1, z: 0 },
    { x: -1, z: 0 },
    { x: 0, z: 1 },
    { x: 0, z: -1 }
  ]
    .map((d) => ({ x: stand.x + d.x, y: stand.y + 1, z: stand.z + d.z }))
    .filter((c) => (world.full(c) || !!world.post?.(c)) && world.open({ ...c, y: c.y + 1 }));
  sides.sort((a, b) => near(a) - near(b));
  return sides[0] ?? null;
}

export function emergencyDue(health: number, lostInWindow: number): boolean {
  if (health <= EMERGENCY_FLOOR) return true;
  return health <= EMERGENCY_UP_TO && lostInWindow * (EMERGENCY_HORIZON_MS / LOSS_WINDOW_MS) >= health;
}

/**
 * 21a (z21e, z21f; docs/phases/21a.md), the owner's word of 2026-12-06 on their deaths in the cage: "For the blaze cage we
 * have to see to it that he gets the cage closed as fast as possible, not every shot reflex may interrupt him at it, nor other
 * melee reflexes; one could bring in that he more or less ignores all reflexes as long as he has full health with armour and
 * just builds the cage no matter what happens around him, so until e.g. he has less than half his health, then he walls
 * himself in, heals, and afterwards carries on just the same. Also the walling in should not happen inside a blaze, and to
 * wall in he should not necessarily go into some corner but at his current spot, and in any case always wall in so that he
 * really is walled in and does not end up standing beside it."
 * z21e (109.8 min): 19 of 41 blocks in 63 s, the build's steps long (fendOff's shield fights, the room cleared first among two
 * blazes, the shield to each shot), the emergency due at about 10 taken at 5 inside a step; the second one's corner had a blaze
 * in it, whose blows pushed the bot out; its walls went round the empty corner and the bot healed beside them 65 s, shot from
 * inside and out: dead. z21f (145.2 min): a farm emergency healed to 16 and dug its walls back with 3 blazes in; the next one's
 * corner had a blaze in it, the bot pushed out, dead beside its walls.
 * `through` (off by default: the site test, below; CAGE21A=through turns it on): while the bot is armoured (the four pieces
 *   worn, none worn out: caution.ts wornOut) and its health as the reflexes
 *   count it (less the poison to come, less Wither's share: reflexes.ts fleeAt) is at `mark` or over, the build goes straight
 *   through: no shield fight or strike of fendOff, no clearing of the room first, no shield to a shot before a block, and the
 *   reflexes' flight from a group and their shield stand back (cagePhase.ts `through`, set by the build while armoured). The
 *   emergency is due under the mark (not by emergencyDue's rule), and a step under way is cut the moment the health falls under
 *   it. As ever: lava, the fall break, the head in a wall, air, a fire in the room put out, a meal at 14, a death.
 * `strike`: while through, a mob within the sword's reach struck once between the blocks when the sword is charged (no shield,
 *   no fight, no wait): the blazes at hand knocked back and killed on the way instead of striking the bot unanswered.
 * `here`: the emergency walls in at the bot's own cell, to its middle (a body over a cell's line takes that side's cell from the
 *   walls: place refuses it), no walk to a corner; a step to the cell beside only where its own cannot be closed from inside
 *   (wallInStand) or, with `fewer`, where the step saves 2 or more blocks; the rods' end's stand with a way out kept. No block goes into a cell a mob is in, none is clicked from away.
 * `enclosed`: the heal goes on only with the bot in its walls (walledIn: at its stand, the four sides at the feet and the head
 *   closed, no mob in with it), read every pass: pushed out, walled in again where it is; a side open, placed again, no meal.
 *   And the walls not dug out to the last block into the next emergency (digBackStops): its rule due again while they come
 *   down, the rest kept and walled on at once. The under-fire case with four blazes (blazeCage.itest's far spawner, traced):
 *   healed to 20 among four, then 12 walls of three stands dug back in 13 s while the room's blazes burned it, 20 to 7.4,
 *   the next emergency at 7.4 with five in the room, 2 of 6 walls, dead 2 s later; its rule was due at 11.0, 4 s before.
 * `full`: healed to full before the walls come down (the build's, and the farm's while a mob is in the room), up to 120 s.
 * `melee`: while through, a mob at hand that strikes and is no blaze (a wither skeleton, an angry piglin, a brute: shield.ts
 *   shieldKind melee or axe) fought as before (fendOff's shield fight, the walk stopped for it), and no plain stroke at it
 *   (the server test at z21f's place without it: the wither skeleton in the room struck the bot unanswered while it built,
 *   Wither's share took the effective health under the mark at 13.4, its blows kept the walls open: 3 dead of 4; the line
 *   killed it with 3 blows behind the shield and closed the room in 30 s).
 * `guard`: while through, the skill's own shield to a shot already in flight at the bot before a block (shieldWhileShot, 1.5 s
 *   at most) kept; the reflexes' shield stays back.
 * `clear`: while through, the mobs in the room with the bot cleared as before (two or more, or one with the health under 14:
 *   roomToClearFor; fendOff's fight, the walk stopped for them) and only then built through again. The server test at z21f's
 *   place, whose spawner stands in the room with the bot, without it: the blazes piled up in the room (up to 5), struck the bot
 *   unanswered, and the walls of the emergency would not close among them: 6 dead of 9 (the line 0 of 4).
 * `fewer`: with `here`, a cell a step away where its walls take 2 or more fewer blocks than the bot's own (more than 5 there),
 *   as the line chose, but never one with a mob in it and only one whose walls close from it. The server test at the runs'
 *   places: the own cell's walls wanted 8 blocks (median; 6 to 10) and closed round the bot at once in 42 of 115 emergencies,
 *   the line's corner 6 (4 to 10) in 23 of 33; with `fewer` 21 of 35 (6 blocks, median).
 * The defaults, from the server test at z21e's and z21f's places (blazeCage21a.itest.ts, 4 to 8 reps an arm): the build
 *   through died in 6 of 32 reps (v5, v9 to v11 and all on with `fewer`), every death in an emergency begun under the mark
 *   among blazes at hand; the line in 1 of 16; through off (the line's build with `here`, `enclosed`, `full`) in 2 of 8, and
 *   with `fewer` in 1 of 8 (at the rods' end, on the line's path there). It closed the room sooner at z21e (the median about 75 s against the line's 122 s) and later at
 *   z21f (81 s against 40 s). Off by default; `strike`, `melee`, `guard` and `clear` act only while it goes through.
 * CAGE21A=off: all off (the line 4cf14b9f). CAGE21A=through: all on, the build through too.
 */
export const cageThroughKnobs = { through: process.env.CAGE21A === "through", mark: 10, strike: process.env.CAGE21A !== "off", here: process.env.CAGE21A !== "off", enclosed: process.env.CAGE21A !== "off", full: process.env.CAGE21A !== "off", melee: process.env.CAGE21A !== "off", guard: process.env.CAGE21A !== "off", clear: process.env.CAGE21A !== "off", fewer: process.env.CAGE21A !== "off" };

/**
 * 24c (z24d, 160.0 min, docs/phases/24c.md): the emergency on the way in. z24d called mc.blazeCage 6.3 off its fortress's spawner
 * (-627, 56, -565), beside the room's south wall (its bricks and fences 2 high), burning from a fireball, at 17.5 with food 20.
 * Within the spawner's 16 the way in is under the cage's phase (5y): the reflexes' meal, cover, walls and low-health flight
 * stand back, and a group of blazes alone is no flight's (readDanger: no striker). The room's way in on foot was the fortress's
 * own (west along the soul sand, down the stair room's roof opening, the corridor, the stairs up to the platform: some 40 blocks);
 * the walk (walkFending) went 12 blocks of it in 31 s under four blazes' fireballs, burning between them, 17.5 to 0, with no
 * event of the cage: its emergency is looked for only between the build's blocks (and the room's clearing and slits), never on
 * the walk to the room. Its own rule (emergencyDue) was due at 9570.0 s (health 14, 7 lost in 5 s, burning), again at 9.5 and
 * from 7 on; the owner's word (18k, 21a): the emergency always comes, under the mark walled in where the bot stands with a roof,
 * healed, then on the same way. `emergency`: on the way in under the cage's phase (the walks to the room, its stands and onto
 * its floor's stands) the emergency looked for at each leg and the walk cut for it when due, as between the build's blocks
 * (walled in at the bot's own cell, healed to full with its meals, the walls dug back), then the walk on, the time it held not
 * counted against the walk's. CAGE24C=off: the line 9e7bf1e6.
 */
export const cageWayKnobs = { emergency: process.env.CAGE24C !== "off" };

/** 24c (cageWayKnobs.emergency): whether a walk of the way in looks for the emergency (pure): the knob on, the cage's phase set (the reflexes standing back for it). */
export function wayInEmergency(s: { knob: boolean; caged: boolean }): boolean {
  return s.knob && s.caged;
}

/**
 * 24c2 (docs/phases/24c2.md; 24c's open point 2, z24d, snap-0fa94fb2, 160.0 min): the short way up first. z24d's second call
 * began on the soul sand beside the spawner room's south wall (bricks with fences on top, the slope's edge over a pit), 4.05
 * (side to side) and 1.9 up off the room's nearest stand. The stand walk (walkTo: the cage's movements, 5y: no digging but a
 * fire's punch, no tower, a drop of 3 at most) took the fortress's own way round, west over the soul sand, down the stair room's
 * roof opening, along the corridor and up the platform's steps, about 40 blocks under four blazes' fireballs (24c's drill: in
 * the room 41 to 63 s after the call with 24c's emergencies on the way); 10b's way onto the spawner's floor (fortressAccess.ts
 * ontoFortress: up beside the wall, up through it, the body's walk that builds and digs) came only after the four stand walks
 * had failed (38 s), and from beside the wall it took 3 s (24c's drill, m2 rep 3). `first`: within the spawner's 16, when the
 * first stand walk's way (planned with the cage's movements) is far longer than the straight way (upFirst: over
 * WAY_ROUND_FACTOR times it and over WAY_ROUND_MIN blocks; none of the walk's cost within that, wayBound), ontoFortress first
 * from where the bot stands, the way in's emergency on it (24c's wayIn), then the room's stands on foot; else the stand walks as
 * before. Not from a fortress floor (standsOnFortress): ontoFortress walks nowhere from there (10b: its walk is for a bot off the
 * fortress), and the line's walks follow as they are. 10b's way up after four failed stand walks is kept as it is. The owner's rules for the cage hold: built at once at
 * the spawner, no flight from its blazes. The search is bounded (the plugin's searchRadius): at z24d's place it ends with no
 * way in 61 nodes and 14 to 18 ms, where the whole way round (51 blocks, cost 50) takes 970 nodes and 0.4 s (the drill's
 * probe), and a walk's own plan may take up to 10 s (nav.ts thinkTimeout).
 * CAGE24C2=off: the line 543992e5.
 */
export const cageWayUpKnobs = { first: process.env.CAGE24C2 !== "off" };
/** 24c2: the stand walk's way "far longer" than the straight way: over this many times it (24c's measure) ... */
export const WAY_ROUND_FACTOR = 3;
/** ... and over this many blocks (a way round a step or a fence's end is no detour to climb for). */
export const WAY_ROUND_MIN = 12;
/** 24c2: the search for the first stand walk's way takes at most this long (bounded by wayBound, it ends far sooner). */
const WAY_SEARCH_MS = 1500;

/** 24c2: the most a way to the first stand may cost (the plugin's cost of the walk: a step 1) and not be "far longer" (pure). */
export function wayBound(straight: number): number {
  return Math.max(WAY_ROUND_FACTOR * straight, WAY_ROUND_MIN);
}

/**
 * 24c2 (cageWayUpKnobs.first): whether onto the spawner's floor goes before the stand walks (pure): the knob on, the bot within
 * the spawner's 16 (`near`), off the fortress's floor (`onFortress` false: ontoFortress walks nowhere from a fortress floor), and
 * the first stand walk's way far longer than the straight way to the stand: "none" (no way of
 * the walk's cost within wayBound: the search ran out of ways under it), or a way found (its length) longer than
 * WAY_ROUND_FACTOR times the straight way and than WAY_ROUND_MIN. Null (the search out of its time, nothing known): the line's walks.
 */
export function upFirst(s: { knob: boolean; near: boolean; onFortress: boolean; way: number | "none" | null; straight: number }): boolean {
  if (!s.knob || !s.near || s.onFortress || s.way === null) return false;
  return s.way === "none" || (s.way > WAY_ROUND_FACTOR * s.straight && s.way > WAY_ROUND_MIN);
}

/**
 * 24c3 (docs/phases/24c3.md; 24c2's open points 8 to 10, 24c's point 6, 5y's item 3): the build's emergency among the blazes in
 * the spawner's room. 24c2's drill (BLAZE24C_KNOB=up, its m1 reps 3, 5 and 6) and this round's traced reps: the emergency came
 * with a blaze 0.5 to 1.3 off, in the bot's cell or a cell beside it. 21a's walls first (no fight for a cell) placed 0 to 3 of 9
 * or 10 round it; the blaze struck once a second unanswered (1.4 to 1.9 a blow), its knock-back pushed the bot off its stand
 * (the walls broken off, walled in again a cell on), and after six passes with its cells held "2 sides will not close" walked
 * the bot on past it (10.8 to 6.0, 9.5 to 1.8, 7.0 to 2.2).
 * `atHand`: in the build's emergency at the bot's own cell (`here`; not the rods' end's), a hostile within the sword's reach whose
 *   box is in the bot's cell or in a cell its walls take there (wallCellsOf: the four sides at the feet and the head, the cell
 *   over the head) fought first, before the stand is read: the sword charged (taken into the hand, its charge from then, as the
 *   game counts it), the shield up toward the mob between the strokes; until none is in those cells, AT_HAND_MS at most. In the
 *   heal's walls (keepWalledIn) a pass whose open sides or stand such a mob holds strikes it the same way and is not counted
 *   toward STUCK_PASSES (no walk to another stand past it while it is fought).
 * `ground`: the walls read standing: the first walls' trace line once the roof's support jump has landed (24c2's point 10: read
 *   "not enclosed" in mid-jump), and in the heal a body read out of its walls read again once on the ground (the jump's air was
 *   walled in again at the same stand).
 * `meal` (24c2's point 9): burning at MEAL_FIRST_AT or under, the bar under 20 and food carried, the most saturating meal (12b's
 *   choice) before the walls. Off in 24c3 (the owner's order "wall in, heal, build on"); on since 24c4, the owner's word
 *   of 2026-12-08 ("Regarding the burning and the eating, switch it on": for this one case, eat, then wall in, heal, build on), with
 *   its walk made to hold (cageStepWalkKnobs).
 * CAGE24C3=off: the line 186f6f1d (the meal off too). CAGE24C4=off: the meal off (the line 7f651a3b, with cageStepWalkKnobs).
 */
export const cageAtHandKnobs = { atHand: process.env.CAGE24C3 !== "off", ground: process.env.CAGE24C3 !== "off", meal: process.env.CAGE24C3 !== "off" && process.env.CAGE24C4 !== "off" };
/** 24c3: the fight first at hand (cageAtHandKnobs.atHand) takes at most this long (an iron sword's four strokes at a blaze: about 2.6 s). */
export const AT_HAND_MS = 4000;

/** 24c3 (cageAtHandKnobs.atHand): the cells the emergency's walls take round the bot's cell `here` (pure): its own column at the feet, the head and over the head, the four sides at the feet and the head. */
export function wallCellsOf(here: V3): V3[] {
  const out: V3[] = [here, { ...here, y: here.y + 1 }, { ...here, y: here.y + 2 }];
  for (const dy of [0, 1]) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) out.push({ x: here.x + dx, y: here.y + dy, z: here.z + dz });
  return out;
}

/** 24c3: whether a mob's box (its feet at `p`, `width` wide, `height` high) is in one of `cells` (pure; occupant's test). */
export function boxInCells(p: { x: number; y: number; z: number }, width: number, height: number, cells: ReadonlyArray<V3>): boolean {
  const half = width / 2;
  return cells.some((c) => p.x + half > c.x && p.x - half < c.x + 1 && p.z + half > c.z && p.z - half < c.z + 1 && p.y + height > c.y && p.y < c.y + 1);
}

/** 24c3 (cageAtHandKnobs.atHand): whether the emergency fights the mob at hand first (pure): the knob on, the build's emergency at the bot's own cell, a hostile in reach in its walls' cells, within AT_HAND_MS of the fight's start. */
export function fightFirst(s: { knob: boolean; building: boolean; here: boolean; held: boolean; ms: number }): boolean {
  return s.knob && s.building && s.here && s.held && s.ms < AT_HAND_MS;
}

/**
 * 24c3 (cageAtHandKnobs.meal): the health at or under which a burning bot eats before its walls. The fire takes 1 a second and the
 * walls 2 to 3 s (the drill's walls case from 3.8 to 4.0 alight: 1.2 to 3.0 left at the walls' line, 3 of 5 burned to death
 * after them with no meal; from 7.2 the walls first kept 7.2).
 */
export const MEAL_FIRST_AT = 6;

/** 24c3 (cageAtHandKnobs.meal): whether a meal comes before the emergency's walls (pure): the knob on, the build's emergency, burning at MEAL_FIRST_AT or under, the bar under 20, food carried. */
export function mealBeforeWalls(s: { knob: boolean; building: boolean; burning: boolean; health: number; food: number; hasFood: boolean }): boolean {
  return s.knob && s.building && s.burning && s.health <= MEAL_FIRST_AT && s.food < 20 && s.hasFood;
}

/**
 * 24c4 (docs/phases/24c4.md; 24c3's open point 3): the build's emergency's walk to its stand (21a's `here`: a step aside where the
 * bot's own cell does not close from inside, wallInStand, or to its cell's middle, PLACE_CENTRED) with the shield down.
 * 24c3's drill (blazeCage24c.itest.ts, the walls case on z24d's soul sand slope, its w1 and w2 logs): where the walk began at once
 * (no meal) it got to the cell west in 0.45 s, before the blazes' first burst; begun after a meal (the knob's, or 12v's at the
 * call: 1.6 s), it began about 1.8 s into the emergency, and the guard beside the program (reflexes.ts shieldBeside, 5j: the
 * shield up for a blaze's burst due; the cage's build phase keeps it) raised the shield 0.1 to 0.3 s into the walk (the use in the
 * off hand: the bar was full). A used item slows a walk to a fifth (useSlow.ts): 0.3 of its 0.9 in its 1.5 s, the walk "not
 * there" in 7 of 9 such reps, and the walls went up at the bot's own cell with the body over its line (place refused that side's
 * cells), 2 to 4 of 9, never enclosed, up to 14 fireballs while it healed open. Neither the 1.5 s bound nor the meal's own time
 * held the walk: the meal only put it into the first burst.
 * `shieldDown`: in the build's emergency at the bot's own cell (`building`, not the rods' end's; 21a's `here`), a walk to its
 *   stand wanted: the hand held for the walk (the guard beside the program lets a held hand be: no raise), a shield up lowered at
 *   its start (the guard's or one left up), and at its end raised again where the guard raises for a shot now (the owner's
 *   shield rule: a shield lowered for a short walk is raised again at its end). The walk's bound as before (1.5 s).
 * CAGE24C4=off: the line 7f651a3b (with the meal off). CAGE24C3=off: the line 186f6f1d.
 */
export const cageStepWalkKnobs = { shieldDown: process.env.CAGE24C3 !== "off" && process.env.CAGE24C4 !== "off" };

/** 24c4 (cageStepWalkKnobs.shieldDown): whether the emergency's walk to its stand goes with the shield down and the hand held (pure): the knob on, the build's emergency at the bot's own cell (21a's `here`), a walk wanted (the bot not at its stand's middle). */
export function standWalkShieldDown(s: { knob: boolean; building: boolean; ownCell: boolean; there: boolean }): boolean {
  return s.knob && s.building && s.ownCell && !s.there;
}

/** 24c2: a planned way's length (pure): from `from` to each node in turn, straight between them. */
export function wayLength(from: V3, nodes: ReadonlyArray<V3>): number {
  let length = 0;
  let at = from;
  for (const n of nodes) {
    length += Math.hypot(n.x - at.x, n.y - at.y, n.z - at.z);
    at = n;
  }
  return length;
}

/** 21a (cageThroughKnobs.clear): the line's rule for the room cleared before the next block (pure): two or more mobs in it with the bot, or one with the health under 14. */
export function roomToClearFor(mobs: number, health: number): boolean {
  return mobs >= 2 || (mobs === 1 && health < 14);
}

/** 21a: Wither's share of the health as the reflexes count it (reflexes.ts: the flight's mark 12 withering, against 8). */
export const WITHER_SHARE = 4;

/** 21a: the health as the reflexes count it (pure): less the poison still to come, less Wither's share while withering. */
export function effectiveHealth(health: number, poison: number, withering: boolean): number {
  return health - poison - (withering ? WITHER_SHARE : 0);
}

/** 21a: armoured as the build through reads it (pure): the four pieces worn, none of them worn out (caution.ts wornOut). */
export function armouredFor(pieces: ReadonlyArray<{ maxDurability?: number; durabilityUsed?: number } | null | undefined>): boolean {
  return pieces.length === 4 && pieces.every((p) => !!p && !wornOut(p));
}

/**
 * 21a (cageThroughKnobs.melee): a mob that strikes at hand and is no blaze (pure): within the sword's reach, a shield fight's
 * kind (shield.ts shieldKind: melee or axe). The build through hands it to fendOff's shield fight, as the line does.
 */
export function strikerAmong(mobs: ReadonlyArray<{ name: string; kind: string; inReach: boolean }>): boolean {
  return mobs.some((m) => m.inReach && m.name !== "blaze" && (m.kind === "melee" || m.kind === "axe"));
}

/** 21a: whether the build goes straight through now (pure): the knob on, armoured, the effective health at the mark or over. */
export function buildsThroughNow(s: { knob: boolean; armoured: boolean; effective: number; mark: number }): boolean {
  return s.knob && s.armoured && s.effective >= s.mark;
}

/**
 * 21a: the walls round the bot at `stand` as they stand (pure): `out` the feet not in the stand's cell (pushed out), `sides` the
 * four sides at the feet's and the head's level not closed (`closed`: a full block, a fence, a partial block), `mobIn` a mob in
 * the stand's two cells (`mob`), `over` the cell over the head when open (wanted, not counted as outside the walls).
 */
export function enclosureOf(stand: V3, feet: V3, closed: (p: V3) => boolean, mob: (p: V3) => boolean): { out: boolean; sides: V3[]; mobIn: boolean; over: V3 | null } {
  const out = feet.x !== stand.x || feet.y !== stand.y || feet.z !== stand.z;
  const sides: V3[] = [];
  for (const dy of [0, 1]) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const p = { x: stand.x + dx, y: stand.y + dy, z: stand.z + dz };
      if (!closed(p)) sides.push(p);
    }
  }
  const above = { x: stand.x, y: stand.y + 2, z: stand.z };
  return { out, sides, mobIn: mob(stand) || mob({ ...stand, y: stand.y + 1 }), over: closed(above) ? null : above };
}

/**
 * 21a (cageThroughKnobs.enclosed): the emergency's walls dug back no further (pure): its rule due again as they come down (the
 * health, the last 5 s's loss: emergencyDue). The rest kept, walled on by the next pass. Off: the line's, dug to the last.
 */
export function digBackStops(enclosed: boolean, health: number, lostInWindow: number): boolean {
  return enclosed && emergencyDue(health, lostInWindow);
}

/** 21a: walled in (pure): at its stand, every side at the feet and the head closed, no mob in there with it. */
export function walledIn(e: { out: boolean; sides: V3[]; mobIn: boolean }): boolean {
  return !e.out && e.sides.length === 0 && !e.mobIn;
}

/** 21a: how far (cells, side to side) from the bot a floor stand is looked for when neither its cell nor one beside it closes. */
export const WALL_IN_NEAR = 4;

/**
 * 21a (cageThroughKnobs.here): where the emergency walls in (pure): the bot's own cell when the sides its walls need there
 * (`sides`: null where it is no stand) can all go in from it, as the cage's build places them (cagePlan.ts simulate from that one
 * stand), and no mob is in it with the bot (`mobIn`: the owner's "not inside a blaze"); else the cell a step from it (the
 * four beside it on its level, none with a mob in it) where they can, the fewest blocks first; else (on the spawner, on a step,
 * the first server test: walled "in" at a stand on top of the spawner whose sides had no face, healed 24 s with them open) the
 * room's floor stand nearest it, within WALL_IN_NEAR, where they can; else its own cell all the same (`closable` false: what
 * cannot go in is tried again each pass). `fewer` (cageThroughKnobs.fewer): its own cell only unless a cell a step away takes 2
 * or more fewer blocks (and more than 5 at its own), the line's rule, with the mob and the closing checks above.
 */
export function wallInStand(plan: CagePlan, lookup: CellLookup, here: V3, sides: (stand: V3) => V3[] | null, mobIn: (stand: V3) => boolean = () => false, fewer = false): { stand: V3; closable: boolean } | null {
  const closable = (stand: V3, cells: V3[]): boolean =>
    cells.length === 0 || simulate({ ...plan, split: undefined, cells: cells.map((pos) => ({ pos, role: "wall" as const })), stands: [stand] }, lookup, stand).stuck.length === 0;
  const own = sides(here);
  const ownCloses = !!own && !mobIn(here) && closable(here, own);
  if (ownCloses && !fewer) return { stand: here, closable: true };
  let best: { stand: V3; n: number } | null = null;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const s = { x: here.x + dx, y: here.y, z: here.z + dz };
    const cells = sides(s);
    if (!cells || mobIn(s) || (best && cells.length >= best.n) || !closable(s, cells)) continue;
    best = { stand: s, n: cells.length };
  }
  if (ownCloses && (!best || own!.length <= Math.max(5, best.n + 1))) return { stand: here, closable: true };
  if (best) return { stand: best.stand, closable: true };
  const floor = plan.stands
    .filter((s) => s.y === plan.interior.y0 && (s.x !== here.x || s.y !== here.y || s.z !== here.z) && Math.abs(s.x - here.x) + Math.abs(s.z - here.z) <= WALL_IN_NEAR)
    .sort((a, b) => Math.abs(a.x - here.x) + Math.abs(a.z - here.z) + Math.abs(a.y - here.y) - (Math.abs(b.x - here.x) + Math.abs(b.z - here.z) + Math.abs(b.y - here.y)));
  for (const s of floor) {
    const cells = sides(s);
    if (cells && !mobIn(s) && closable(s, cells)) return { stand: s, closable: true };
  }
  return own ? { stand: here, closable: false } : null;
}

/**
 * 27a (z27d, snap-ea5cfa01, 85.6 min, the Nether, "burned to a crisp while fighting Blaze" in mc.blazeCage at the fortress's
 * spawner (-140, 70, -440), an open platform: a rail of one brick with fences on it, nothing over it; docs/phases/27a.md). The
 * owner's word on the cage: never toward a blaze ("not into a blaze", "never toward the danger"). The build placed no block of
 * the cage in its two turns (only the emergencies did): 4 s after the plan and 10 s after the heal at 20, the shield up to the
 * shots between the blocks and beside the walks (each facing one of three blazes: two at the east rail's fences, one 15 off), the
 * walks slowed to a fifth by it, strokes at the blazes within reach; 20 to 9.1 in the second with no block, the emergency there.
 * `step`: a stand other than the bot's own is not walled in at when a mob is in a cell its walls take there (24c3's wallCellsOf:
 *   its column up to over the head, the four sides at the feet and the head), not only its feet and head; the bot's own cell and
 *   the one over it, a side of every step, as before (a mob there is 24c3's fight at hand first). The bot's own cell is read as
 *   before (21a: where it stands). In every choice of wallsHere: the emergency's stand, walled in again when pushed out, and the
 *   stand instead of one whose sides will not close. z27d's emergency began at (-138, 70, -441) at 9.1, burning, four blazes in
 *   the room; its own cell's walls wanted 7 blocks, the cell a step north 5, so 21a's `fewer` took the step, under the blaze the
 *   rim watch saw 3.3 off (in the cell over that stand's head). The walk of 1.4 s went under it, it sank into the step's walls
 *   (blows at 0.7, 1.7 and 2.7 s, 1.9 each: 5.8 of the 9.1), held them open (`mm++xx`: 2 of 6, not enclosed), and the fire took
 *   the rest: dead 6.3 s after the emergency began, walled in 0.8 s before.
 * `salvo` (the owner's word of 2026-12-12, after z27d: the build stops for being shot at only where the bot stands to build, the
 *   switch from the defence back to the blocks quick, before the next salvo; burning, it builds on once the salvo is over, as it
 *   can do nothing against the fire; with more blazes shooting the same): in the build's own passes (not while it goes through,
 *   21a, which has its own) the shield to a shot in flight (fendOff's last answer: while one comes, 1.5 s at most, a pass with no
 *   block) only at the block's stand, before the block (placeStep's, as before), the block at once after it: none between the
 *   blocks and none on the walk to a stand (its fend before each piece of the walk). The rest of the fend as before: a mob at hand
 *   that strikes fought, a blaze within reach struck (the shield up while the sword charges), the walk cut for a mob at hand
 *   (threatAtHand), a fire in the body's cells punched out (chk3c); and the room's clearing, its fires, the meal at 14 and the
 *   emergency (no health's mark changed: the owner's word).
 * `walk` (with `salvo`): the reflexes' shield beside the program stays down while the bot walks in the build's passes
 *   (cagePhase.ts salvoWalk; 5y's shield beside the skill while a shot comes, the owner's direction then, is so on the build's
 *   walks no more: his newest word): raised beside a walk to every shot and burst due, it slowed the walk to a fifth (15l).
 * Measured at z27d's place (docs/phases/27a.md, section 6): `salvo` and `walk` shorten no build and took more fireballs and
 * emergencies than the line (1 room of 3 closed in 150 s against the line's 10 of 15). The coordinator's review: off by default
 * until the owner has weighed the numbers; `step` on.
 * 27a2 (the owner's word of 2026-12-12, after z28: "turn it on, but so that I can turn it off again later"): all three
 * were on by default for a while. 27a3 (his word the same day, told the numbers above: "Then remove this behaviour again if it
 * does no good"): `salvo` and `walk` off again, `step` on. CAGE27A=salvo: all three; CAGE27A=off: all off (the line
 * ea5cfa01). Read when asked, not at the module's load (27a2): a run's container reads .env (src/brain/config.ts) only after the
 * body's modules are loaded, so a CAGE27A of .env was never seen by 27a's knob (and the box passes no CAGE27A of the shell on:
 * src/container/box.ts FORWARDED). A value set on the object (a test's, Object.assign) wins over the variable.
 */
const cage27a = (): string => process.env.CAGE27A ?? "";
const cage27aSet: { step?: boolean; salvo?: boolean; walk?: boolean } = {};
export const cageTowardBlazeKnobs = {
  get step(): boolean {
    return cage27aSet.step ?? cage27a() !== "off";
  },
  set step(on: boolean) {
    cage27aSet.step = on;
  },
  get salvo(): boolean {
    return cage27aSet.salvo ?? cage27a() === "salvo";
  },
  set salvo(on: boolean) {
    cage27aSet.salvo = on;
  },
  get walk(): boolean {
    return cage27aSet.walk ?? cage27a() === "salvo";
  },
  set walk(on: boolean) {
    cage27aSet.walk = on;
  }
};

/**
 * 27a (cageTowardBlazeKnobs.step): the cells a stand's mob test reads (pure): the stand's feet and head (21a's); with `walls`, for a
 * stand other than the bot's own (`here`), every cell its walls take there (wallCellsOf) but the bot's own cell and the one over it.
 */
export function standMobCells(stand: V3, here: V3, walls: boolean): V3[] {
  const own = [stand, { ...stand, y: stand.y + 1 }];
  if (!walls || (stand.x === here.x && stand.y === here.y && stand.z === here.z)) return own;
  const mine = new Set([`${here.x},${here.y},${here.z}`, `${here.x},${here.y + 1},${here.z}`]);
  return wallCellsOf(stand).filter((c) => !mine.has(`${c.x},${c.y},${c.z}`));
}

/** Hurt this far with nothing within the sword's reach: a meal between blows (the health comes back from a full bar). */
const EAT_BETWEEN_AT = 14;
/**
 * In the closed cage, farming (the owner, 2026-11-21): always at full health. A meal whenever the bot is hurt
 * and no blaze is within reach, and the hunger bar kept at 18 or more, where the game regenerates. z1i died
 * at 5 of 7 rods: two hits left it at 14.2, the old bound (14) gave no meal, the bar stood at 17 (no
 * regeneration), and the next wave of blazes killed it from there.
 */
const FARM_FULL = 20;
const FARM_FOOD_KEEP = 18;
const HEALED = 16;

/**
 * 12v (z11s-s5, the owner's word of 2026-11-21: "it goes into the cage with full health"): at the call the hunger bar under
 * FARM_FOOD_KEEP, where the game heals nothing, is filled before the way in (the cage's own meal: a stew first, else the
 * smallest for the gap, which from 17 fills the bar with its saturation). z11s-s5 called it at health 20 and food 17 (a heal's
 * last points had taken the bar to 17): the fireballs and their fire took 20 to 10.6 in 7 s with nothing healed, the group's
 * flight came at 10.6 and ended at 1.8. On its place (blazeCage12v.itest.ts) the bar filled first held the health while its
 * saturation lasted: 6 flights in 22 reps from 13.4 to 18.3, their lowest 8.2 to 15.9 (mean 11.6), against 13 in 17 from 10.5 to
 * 15.4, their lowest 0.8 to 14.4 (mean 6.9) (docs/phases/12v.md).
 * Why, or null. Pure, for the unit tests.
 */
export function startMealWhy(food: number): string | null {
  return food < FARM_FOOD_KEEP ? `the bar at ${food}, under ${FARM_FOOD_KEEP} the game heals nothing: filled before going in (in with full health)` : null;
}

/**
 * 8x: the meals kept for the way out of the cage and back to the portal (or to a lone hoglin and back): the farming
 * stops while this many are still carried, and a call with no more does not start. z5h-s8 (6f4ef81) was slain by a blaze
 * in the cage at 6 of 7 rods: in with 14 meals and a stone sword, all 14 eaten in 4.3 minutes (three blazes inside at
 * every tally, six emergencies), the last emergency's heal held at 15.9 with the bar at 17 and nothing left to eat, its
 * walls dug back with a blaze at them. The pearl hunt keeps 4 for the way back (PEARL_MEALS_FLOOR, 7t: 50 to 300 blocks
 * to the portal and a fight or two on it); the way out of the cage among its blazes takes about 2 more
 * (docs/phases/8x.md).
 */
export const CAGE_MEALS_RESERVE = 6;

/**
 * 14h, the owner (2026-11-29, translated): "it should get the new mark too, for the blaze cages." The mark of
 * the way back (netherOut.ts: 6 for the surface and a meal for each 80 blocks to the visit's portal, at most 16, latched for
 * the visit once the meals went under it) where it is more than the cage's own 6: a cage 460 blocks from its portal keeps
 * 11.8 (z13u-s3's fortress lay 436 to 520 blocks from its portal; its farming would have ended at 6 there and the walk back
 * begun with them). With no portal known on the visit (a start by teleport, the cage's server tests) the cage's 6 as before.
 * The knob `cageFoodKnobs.mark` ("way", the default; "fixed": the line, CAGE_OUT_MARK=fixed).
 */
export const cageFoodKnobs: { mark: "way" | "fixed" } = { mark: process.env.CAGE_OUT_MARK === "fixed" ? "fixed" : "way" };

/** 14h: the meals the cage keeps for a mark of the way back (null: none read): the mark where it is over the cage's 6. Pure. */
export function cageReserve(mark: number | null): number {
  return mark !== null && mark > CAGE_MEALS_RESERVE ? mark : CAGE_MEALS_RESERVE;
}

/** 14h: the cage's reserve now (the mark read, or the visit's latched one, whichever is more), and the way to the portal. */
function cageReserveOf(bot: Bot): { reserve: number; way: number | null } {
  if (cageFoodKnobs.mark !== "way") return { reserve: CAGE_MEALS_RESERVE, way: null };
  const reading = outReadingOf(bot);
  const latched = outLatched(bot);
  const mark = reading || latched ? Math.max(reading?.mark ?? 0, latched?.mark ?? 0) : null;
  return { reserve: cageReserve(mark), way: reading?.way ?? null };
}

/** The meals carried, as the Nether gate counts them (core/meals.ts since 8z: by food points, 5 a meal; a cooked meat or a stew is one), to a tenth. */
function mealsCarried(bot: Bot): number {
  return roundMeals(countMeals(countInventory(bot.inventory.slots)));
}

/**
 * 8x: why the farming stops for food now, or null. Pure, for the unit tests. 14h: `reserve` (cageReserve: the mark of the way
 * back where it is over 6) and the way to the portal it was read with, named.
 */
export function cageFoodStop(meals: number, reserve = CAGE_MEALS_RESERVE, way: number | null = null): string | null {
  if (meals > reserve) return null;
  const mark = reserve > CAGE_MEALS_RESERVE ? ` (the mark of the way back${way !== null ? `: ${way} blocks to it` : ""})` : "";
  return `food: ${meals} meals left, ${reserve} kept for the way out and back to the portal${mark}`;
}

/**
 * 25f (docs/phases/25f.md), the owner's word of 2026-12-10 after z25f (translated): "Yes: when only a few rods are left,
 * he should stay in the cage and get the rest. Except when there are really only very few left, that is fewer than 6: then he
 * must get out at once." z25f (snap-dfcd9f95): the cage 2769 blocks from the visit's portal (the mark of the way back 16)
 * stopped for food at 241.4 min with 3 of 7 rods and 16 meals, a defend in the room got the 4th as the call returned, and the way out for
 * food and back took the rest of the run (233 min; cut at the 8 h stage with 4 rods). The coordinator's reading: "a few rods
 * left" is at most CAGE_FINISH_RODS missing (25d's proposal, the owner's yes), "fewer than 6" is meals: under
 * CAGE_FINISH_MEALS the bot leaves at once, whatever the rods.
 * So, while 1 to CAGE_FINISH_RODS rods are missing (rodsMissing: of the call's rods and of the run's RODS_WANTED, the larger, so
 * that a call for more than the run's 7 is no finish while it lacks more than 3) and more than CAGE_FINISH_MEALS meals are
 * carried (25f2: the owner's "leave at 6"; 25f had "6 or more"), the cage's stop for food and its refusal at the call (cageFoodStopNow: the farm, the build's middle wall and its
 * rock, the emergency's way out) do not come, under the mark of the way back and its FOOD OUT latch too; and while the bot
 * stands at that cage (within SPAWNER_PHASE of its spawner) the observation's FOOD OUT line says nothing (netherOut.ts
 * holdOutLine): the cage called again is the way on. At CAGE_FINISH_MEALS or under, or with more than CAGE_FINISH_RODS missing,
 * everything as before: the mark of 16 for every other case. CAGE_FINISH=off: the line.
 */
export const cageFinishKnobs = { on: (process.env.CAGE_FINISH ?? "on").trim().toLowerCase() !== "off" };
/** 25f: at most this many rods missing count as "a few rods left". */
export const CAGE_FINISH_RODS = 3;
/**
 * 25f: under this many meals the cage is left at once, whatever the rods (the owner's "fewer than 6"). 25f2 (the owner's answer
 * of 2026-12-10, translated: leave at 6, not under 6): the finish holds only with MORE than this many, so the bot
 * leaves with them, the 8x reserve for the way out (CAGE_MEALS_RESERVE, the same 6).
 */
export const CAGE_FINISH_MEALS = 6;

/** 25f (pure): whether the cage farms its last rods on under its mark: 1 to CAGE_FINISH_RODS missing, more than CAGE_FINISH_MEALS meals (25f2). */
export function cageFinishes(s: { meals: number; missing: number }, on = cageFinishKnobs.on): boolean {
  return on && s.missing > 0 && s.missing <= CAGE_FINISH_RODS && s.meals > CAGE_FINISH_MEALS;
}

/** 25f (pure): the rods still missing: the call's (`rodsWanted`, rods carried) and the run's (RODS_WANTED, powder and eyes counted back), the larger. */
export function rodsMissing(inv: Record<string, number>, rodsWanted: number): number {
  return Math.max(rodsWanted - (inv.blaze_rod ?? 0), RODS_WANTED - rodsOf(inv));
}

/** 25f: the bot's latest cage call: its spawner (once known) and the rods it was called for; kept after the call (cageFinishHere). */
const cageCalled = new WeakMap<Bot, { spawner: V3 | null; rodsWanted: number; said: boolean }>();

/** 25f: a cage call's rods wanted and its spawner (null until known), noted at its start (and by a unit test's stand-in call). */
export function noteCageCall(bot: Bot, spawner: V3 | null, rodsWanted: number): void {
  cageCalled.set(bot, { spawner: spawner ? { x: Math.floor(spawner.x), y: Math.floor(spawner.y), z: Math.floor(spawner.z) } : null, rodsWanted, said: false });
}

/** 25f: the finish now, for the latest call's rods wanted (none: the run's RODS_WANTED). */
function finishNow(bot: Bot): { holds: boolean; missing: number; meals: number } {
  const meals = mealsCarried(bot);
  const missing = rodsMissing(countInventory(bot.inventory.slots), cageCalled.get(bot)?.rodsWanted ?? RODS_WANTED);
  return { holds: cageFinishes({ meals, missing }), missing, meals };
}

/**
 * 25f (netherOut.ts holdOutLine): the bot in the Nether at the cage of its latest call (within SPAWNER_PHASE of its spawner) with
 * the finish holding: the FOOD OUT line says nothing there.
 */
export function cageFinishHere(bot: Bot): boolean {
  const call = cageCalled.get(bot);
  if (!call?.spawner || !bot.entity || normalizeDimension(bot.game?.dimension) !== "the_nether") return false;
  if (bot.entity.position.distanceTo(new Vec3(call.spawner.x + 0.5, call.spawner.y + 0.5, call.spawner.z + 0.5)) > SPAWNER_PHASE) return false;
  return finishNow(bot).holds;
}
holdOutLine(cageFinishHere);

/**
 * 25f2 (docs/phases/25f2.md; the coordinator's word after 25f's review, under the owner's "leave at 6" of 2026-12-10):
 * the build's own stop for food. Before, the build of the cage (its placements, from the call's start to "built:") had none:
 * it eats when hurt (EAT_BETWEEN_AT) and in its emergencies, and asked the food stop only at the middle wall, the rock roof and
 * an emergency's way out, none of them in the placements' loop, so a long build among a spawning spawner ate on (the 25f server
 * tests: 17 meals to 4 in a build of 290 s, and to 0 in one of 365 s that ended not closed). Now, between the placements: with
 * rods still to get (fewer carried than the call's) and the meals at 8x's reserve or under (CAGE_MEALS_RESERVE, 6), the build
 * is left as the farm is, through the open wall, the stop said as the farm's ("food: 6 meals left, 6 kept ...") with its next
 * words; the cage remembered for the way back. The way-back mark is not the build's: a cage is not left half built for the way
 * back alone (the farm's and the call's stops keep it). CAGE_BUILD_FOOD=off: the line.
 */
export const cageBuildFoodKnobs = { on: (process.env.CAGE_BUILD_FOOD ?? "on").trim().toLowerCase() !== "off" };

/**
 * 25f2 (pure): the build's stop for food, or null: rods still missing and the meals at CAGE_MEALS_RESERVE or under. Its words are
 * the farm's with the reserve of now (`reserve`, `way`: cageReserveOf, the mark of the way back where it is over 6), as the stop's
 * next words read it (the first server run said "6 kept" in the stop and "16 kept" in its next).
 */
export function cageBuildFoodStop(s: { meals: number; rods: number; rodsWanted: number; reserve?: number; way?: number | null }, on = cageBuildFoodKnobs.on): string | null {
  if (!on || s.rods >= s.rodsWanted || s.meals > CAGE_MEALS_RESERVE) return null;
  return cageFoodStop(s.meals, Math.max(CAGE_MEALS_RESERVE, s.reserve ?? CAGE_MEALS_RESERVE), s.way ?? null);
}

/** 14h: the stop for food now with the cage's reserve of now (cageFoodStop over cageReserveOf). 25f: none while the finish holds. */
export function cageFoodStopNow(bot: Bot): string | null {
  const r = cageReserveOf(bot);
  const stop = cageFoodStop(mealsCarried(bot), r.reserve, r.way);
  if (!stop) return null;
  const finish = finishNow(bot);
  if (!finish.holds) return stop;
  // The trace's line, once a call: the stop the line would have made.
  const call = cageCalled.get(bot);
  if (call && !call.said) {
    call.said = true;
    traceCage(bot, `25f: ${finish.missing} rods missing, ${finish.meals} meals: farmed on, not stopped (the line: ${stop}); out at ${CAGE_FINISH_MEALS} meals`);
  }
  return null;
}

/**
 * 8x: the next step after a stop for food (`out` false: the bot could not leave the cage itself), or at a call refused
 * for it; `mushrooms`: the brown and red mushroom pairs carried (the owner's word: stews from them, a few at a time, no
 * new trip while they last). 19j: `ahead`, what coming back from the overworld wants carried in (netherOut.ts foodAheadNow:
 * z19b-s2 came back to its cage 680 blocks out with 16 five times and was under the 14.5 kept there). Pure, for the unit tests.
 */
export function cageFoodNext(s: { rods: number; rodsWanted: number; meals: number; spawner: V3 | null; out?: boolean; mushrooms?: number; reserve?: number; ahead?: FoodAhead | null }): string {
  // 14h: the reserve of now (the mark of the way back where it is over 6).
  const reserve = s.reserve ?? CAGE_MEALS_RESERVE;
  const call = s.spawner ? `mc.blazeCage({ spawner: { x: ${s.spawner.x}, y: ${s.spawner.y}, z: ${s.spawner.z} } })` : "mc.blazeCage()";
  const where = s.spawner ? ` (remembered: the blaze cage at ${s.spawner.x},${s.spawner.y},${s.spawner.z})` : "";
  const out = s.out === false ? "leave the cage (mc.goTo digs out through its wall), " : "";
  const stews = s.mushrooms
    ? `stews from the ${s.mushrooms} pairs of a brown and a red mushroom carried (a bowl each: mc.craft("bowl", n) from the planks of a crimson or warped stem, then mc.craft("mushroom_stew", n), which makes room for them as far as it goes and as many as the room allows, ${STEW_FREE_SLOTS} slots kept), `
    : `mushroom stew (a brown and a red mushroom, common on the Nether's floor, and a bowl from the planks of a crimson or warped stem; the pack "nether"), `;
  return `${s.rods} of ${s.rodsWanted} rods, ${s.meals} meals left (${reserve} kept for the way out and back to the portal, as meat: the cage eats its stews first): ${out}get food now: ${stews}a lone hoglin here (mc.gatherFood()) or the overworld's (mc.gatherFood() by day)${s.ahead ? `, ${aheadBackWords(s.ahead)}` : ""}; then come back to this cage${where} with more than ${reserve}: ${call} walks in, closes it and farms on (the cage stays)`;
}

/** 8x: the pairs of a brown and a red mushroom carried (a stew each, with a bowl). */
function mushroomPairs(bot: Bot): number {
  return Math.min(inventoryCount(bot, "brown_mushroom"), inventoryCount(bot, "red_mushroom"));
}

const EMERGENCY_MS = 45000;
/**
 * 13v (z13b-s2, z13h-s7): with a mob in the room the emergency's heal goes on past EMERGENCY_MS to full health, up to this:
 * both runs' emergencies ended at their 45 to 52 s partway healed (16.1 and 11.3 of 20; 6 at the second of z13b-s2) and dug
 * their walls back among the room's blazes, and both bots died within seconds of a dig back.
 */
export const EMERGENCY_MAX_MS = 120000;
/** After an emergency that found no stand to wall in at: not tried again for this long. */
const EMERGENCY_AGAIN_MS = 5000;
const BUILD_MS = 150000;
/**
 * 18k: the build's time as the loop reads it (BUILD_MS; a server drill sets it shorter to come to the build's end among the
 * blazes at once, as z18g-s8's two emergencies had used up its 150 s: cageEnd18k.itest.ts). Not a behaviour's knob.
 */
export const cageTimes = { buildMs: BUILD_MS };
/** The whole call (the thinning, the build, the farm) within the 600 s a program gets. */
const CALL_MS = 570000;
/** 6b: the search for a spawner when none is in sight at the call (its time is the call's: the farming gets the rest of the 570 s). */
export const CAGE_SEARCH_S = 150;
const SWING_MS = 650;
const BREACH_CHECK_MS = 2000;
const STAND_WALK_MS = 4000;
/** 9r: the middle wall's build after the room is closed takes at most this long. */
const MIDDLE_MS = 90000;
/** 9r: a walk in the cage to the middle wall's other side (through its opening) takes at most this long. */
const CROSS_WALK_MS = 4000;
/** From further than this from the room's nearest stand, the body's own way there first. */
const NEAR_ENOUGH = 6;
/** Within this of the spawner the way into its room is the cage phase's already (the spawner's own range). */
const SPAWNER_PHASE = 16;
/** 10b: the walk onto the spawner's floor ends on the fortress's floor this near the spawner (side to side): the room round it. */
const PLATFORM_NEAR = 3;
/** Blocks kept for the emergency walls (4 or 5) when the room is weighed. */
const EMERGENCY_RESERVE = 5;
/** 13l: a few blocks more than the middle wall's own count (a cell placed again, a breach mended while farming). */
const ROCK_MARGIN = 3;
/** 13l: the blocks for the middle wall dug out of the room's own rock take at most this long. */
const ROCK_MS = 60000;

/**
 * 13l (z11z-s3; the owner's cage: a closed room round the spawner with a middle wall that splits its blazes, of carried
 * blocks): the blocks to dig out of the closed room's own rock roof for its middle wall, or 0: the wall's open cells and the
 * emergency's EMERGENCY_RESERVE, ROCK_MARGIN more, less those carried. z11z-s3's room on its place: 25 of the 36 carried, its wall
 * 12 more. Pure, for the unit tests.
 */
export function rockWanted(wallOpen: number, carried: number): number {
  return Math.max(0, wallOpen + EMERGENCY_RESERVE + ROCK_MARGIN - carried);
}
/** The hostiles fendOff looks at. */
const FEND_NEAR = 8;

/** The thinning from range (5y): blazes within this of the spawner's middle are its own. */
const THIN_ABOUT = 12;
/** Shot at from at most this far (a blaze 0.6 wide: the bow's spread still hits at 30). */
const THIN_RANGE = 30;
/** A spot to shoot from: outside the spawner's 16 (no new blazes come while no player is within 16), within this. */
const THIN_NEAR = 16.5;
const THIN_FAR = 26;
const THIN_MS = 45000;
/** No blaze to shoot at for this long: in. */
const THIN_IDLE_MS = 6000;
/** At this health the thinning ends (the way in and the build have the meals and the walls), and earlier on a fast fall. */
const THIN_STOP_HEALTH = 12;
const THIN_ARROWS_MIN = 6;
const THIN_DEFAULT = 3;

/**
 * chk3c (docs/phases/chk3c.md): two narrow rules of the drill's reps, each a switch (CAGE_CHK3C=off: both off, the line).
 * - `keep`: the thinning keeps its spot: a push that moved the bot off the spot's middle (KEEP_OFF) is walked back before the
 *   next shot, and a shot is cut when a push takes it further (KEEP_CUT). The owner's word of 2026-11-27 (11y): a blaze's
 *   fireballs push; the bot does not stand where a push carries it over a deadly edge. The drill's spot (16746, 60, 14536) has a
 *   pit a step off its north edge (16746, 59, 14535) and lava beside the pit's floor (16746, 58, 14534); the fortress's wall west
 *   of the spot turns the fireballs' pushes north. Shot after shot the pushes took the bot from the spot's middle to its edge and
 *   into the pit (chk3c's c02, reps 19 and 20: walled in there at health 9.3; 41 s at the lava's edge with no wall placed, health
 *   down to 4.1) and once on into the lava (chk3b's line rep 8: escape_lava at 8.3, then "fireballed by Blaze" at (16745.4, 59,
 *   14534.5)). A spot with no lava within two cells (tried first) leaves none in the drill's deltas: no thinning at all.
 * - `projectiles`: a projectile in a cell (the thinning's own arrows stuck in the fortress's fences and walls) does not hold the
 *   cell's block back (vanilla: a block is refused only where an entity that blocks building stands; no projectile does).
 *   c02's rep 20: "1 cells left open ((16764, 65, 14542) (arrow in it))", the cage not closed after 270 s.
 */
export const thinChk3cKnobs = { keep: process.env.CAGE_CHK3C !== "off", projectiles: process.env.CAGE_CHK3C !== "off" };

/**
 * chk3c (docs/phases/chk3c.md; CAGE_CHK3C=off: the line): `again`, a fence of the walls' top row dug for its slit (closeSlits)
 * whose cell three tries in a row did not fill is tried again for FILL_AGAIN_MS, the fend and the emergency first between the
 * tries, each failed try said in the trace. The room was closed with the fence; dug and left open it is not (c01's rep 5, the
 * line, "the fence at (16768,65,14537) dug for its slit and its cell not filled: open"; c06's fix rep 8 the same at (16768,65,
 * 14541), the projectiles' rule on): the three tries went within about a second, and the cage left "not closed".
 */
export const slitChk3cKnobs = { again: process.env.CAGE_CHK3C !== "off" };
/** chk3c (slitChk3cKnobs.again): how long a slit's dug cell is tried again after its three tries. */
const FILL_AGAIN_MS = 8000;

/** chk3c (thinChk3cKnobs.keep): off the spot when the feet are this far from its middle (side to side), or under its level (offSpot). */
const KEEP_OFF = 0.35;
/** chk3c: a shot under way is cut when a push takes the feet this far from the spot's middle (the edge's support ends at 0.8). */
const KEEP_CUT = 0.5;

/**
 * chk3c (thinChk3cKnobs.keep, pure): whether feet at `p` are off the spot `stand`: under its level (fallen off it), or more than
 * `by` from its middle side to side. A knock's lift over its middle is no step off it.
 */
export function offSpot(p: { x: number; y: number; z: number }, stand: V3, by: number): boolean {
  return p.y < stand.y - 0.3 || Math.hypot(p.x - (stand.x + 0.5), p.z - (stand.z + 0.5)) > by;
}

const FIRE = new Set(["fire", "soul_fire"]);

function fullCube(block: Block | null): boolean {
  if (!block || block.boundingBox !== "block") return false;
  const shapes = (block as unknown as { shapes?: number[][] }).shapes;
  if (!Array.isArray(shapes) || shapes.length !== 1) return false;
  const [a, b, c, d, e, f] = shapes[0];
  return a === 0 && b === 0 && c === 0 && d === 1 && e === 1 && f === 1;
}

/**
 * 13l: the cells the cage's plans saw, a bot's (its dimension and the cell as the key): what it remembers of a room it stood
 * in. In the vanilla profile a plan sees only from where the bot stands; inside its own walls (z11z-s3's second call: "3: 7
 * blocks, 90 not closable") or in one half of its own split cage (the drill's later calls: the other half's shell unseen, 14
 * to 60 cells "not closable", the room planned 2 high in a 3-high cage) it saw too little of a room it had seen before.
 */
const cageSeen = new WeakMap<Bot, Map<string, CellInfo>>();
/** The most cells remembered (the oldest go first). */
const CAGE_SEEN_MAX = 40000;

/**
 * What the bot knows of a cell: in the vanilla profile what is in sight ("unseen" otherwise); full by the block's real shape.
 * 13l: out of sight, a cell a plan saw before and unchanged since (the bot remembers the room), and a block of its own (it knows
 * what it placed); else unseen.
 */
export function lookupOf(bot: Bot): (x: number, y: number, z: number) => CellInfo | null {
  let memory = cageSeen.get(bot);
  if (!memory) cageSeen.set(bot, (memory = new Map()));
  const seenBefore = memory;
  const dim = String(bot.game?.dimension ?? "");
  return (x, y, z) => {
    const seen = perceivedBlockAt(bot, { x, y, z });
    if (!seen) return null;
    const k = `${dim}:${x},${y},${z}`;
    const live = bot.blockAt(new Vec3(x, y, z));
    if (seen.name === "unseen") {
      if (!live) return { name: "unseen", full: false };
      const before = seenBefore.get(k);
      if ((before && before.name === live.name) || placedAt(bot, live.position)) return { name: live.name, full: fullCube(live) };
      return { name: "unseen", full: false };
    }
    const info = { name: seen.name, full: fullCube(live) };
    seenBefore.delete(k);
    seenBefore.set(k, info);
    if (seenBefore.size > CAGE_SEEN_MAX) seenBefore.delete(seenBefore.keys().next().value as string);
    return info;
  };
}

function liveKind(bot: Bot, p: V3): CellKind {
  const b = bot.blockAt(new Vec3(p.x, p.y, p.z));
  return b ? kindOf({ name: b.name, full: fullCube(b) }) : "unknown";
}

function liveWorld(bot: Bot): WorldNow {
  return {
    full: (p) => fullCube(bot.blockAt(new Vec3(p.x, p.y, p.z))),
    post: (p) => postHalfWidth(bot.blockAt(new Vec3(p.x, p.y, p.z))?.name ?? "") !== null,
    open: (p) => {
      const b = bot.blockAt(new Vec3(p.x, p.y, p.z));
      return !!b && fillable(kindOf({ name: b.name, full: fullCube(b) }));
    }
  };
}

function closedNow(bot: Bot, p: V3): boolean {
  const b = bot.blockAt(new Vec3(p.x, p.y, p.z));
  if (!b) return true;
  return closedKind(kindOf({ name: b.name, full: fullCube(b) }));
}

/** 21a: the cells as they are now, for the cage's plan's sight (cagePlan.ts simulate). */
function liveLookup(bot: Bot): CellLookup {
  return (x, y, z) => {
    const b = bot.blockAt(new Vec3(x, y, z));
    return b ? { name: b.name, full: fullCube(b) } : null;
  };
}

/** 21a: the health as the reflexes count it (effectiveHealth: the poison to come, Wither's share). */
function effectiveHealthOf(bot: Bot): number {
  const wither = bot.registry.effectsByName?.Wither?.id;
  const effects = bot.entity?.effects as unknown as Record<number, unknown> | undefined;
  return effectiveHealth(bot.health, poisonToCome(bot), wither !== undefined && !!effects?.[wither]);
}

/** 21a: the four pieces worn, none worn out (armouredFor). */
function armouredNow(bot: Bot): boolean {
  return armouredFor([5, 6, 7, 8].map((slot) => bot.inventory.slots[slot] as unknown as { maxDurability?: number; durabilityUsed?: number } | null));
}

/** 21a: the flag the build sets on its phase (cageThroughKnobs.through, armoured): the reflexes' flight and shield stand back. */
function throughWanted(bot: Bot): boolean {
  return cageThroughKnobs.through && armouredNow(bot);
}

/** 21a: the build goes straight through now: its phase's flag set, still armoured, the health at the mark or over (buildsThroughNow). */
function buildsThrough(bot: Bot): boolean {
  const c = cagePhase(bot);
  return !!c && c.phase === "build" && !!c.through && buildsThroughNow({ knob: cageThroughKnobs.through, armoured: armouredNow(bot), effective: effectiveHealthOf(bot), mark: cageThroughKnobs.mark });
}

/**
 * 21a: a step of the build through, cut the moment the build stops going through (the health under the mark: the emergency is
 * the next pass's; in z21e it came at 5 with the rule due at about 10, inside a step); "cut" then. Not through: the step as ever.
 * Not in the middle of one of fendOff's shield fights (a striker's, cageThroughKnobs.melee: z21f's place, Wither's share took
 * the health under the mark in the fight, the cut left the wither skeleton alive at the emergency's walls; or the room's,
 * cageThroughKnobs.clear): at the next health event after it. The build's loop runs fendOff's fights outside these steps, uncut
 * (the site test, all on with `fewer`: the emergency 3.5 s after the mark, 9.1 to 5.2; docs/phases/21a.md, open points).
 */
async function throughStep<T>(ctx: ActionContext, run: (sub: ActionContext) => Promise<T>): Promise<T | "cut"> {
  const { bot } = ctx;
  if (!buildsThrough(bot)) return run(ctx);
  const controller = new AbortController();
  const outer = (): void => controller.abort(ctx.signal.reason);
  ctx.signal.addEventListener("abort", outer);
  let cut = false;
  const watch = (): void => {
    if (cut || buildsThrough(bot) || ctx.activity.fighting) return;
    cut = true;
    controller.abort("the health under the cage's mark");
  };
  bot.on("health", watch);
  try {
    return await run({ ...ctx, signal: controller.signal });
  } catch (error) {
    throwIfAborted(ctx);
    if (cut) return "cut";
    throw error;
  } finally {
    bot.removeListener("health", watch);
    ctx.signal.removeEventListener("abort", outer);
  }
}

/** 21a (cageThroughKnobs.melee): one mob that strikes and is no blaze (strikerAmong) at hand now, but in fendOff's breather. */
function strikerAtHand(bot: Bot, fended?: Fended): boolean {
  if (!cageThroughKnobs.melee || (fended?.breatherUntil ?? 0) > Date.now()) return false;
  const mobs = nearbyEntities(bot, { kind: "hostile", maxDistance: 5 }).flatMap((e) => {
    const entity = bot.entities[e.id];
    return entity && !isDead(bot, entity) ? [{ name: entity.name ?? "", kind: shieldKind(entity as never), inReach: entityInReach(bot, entity).ok }] : [];
  });
  return strikerAmong(mobs);
}

/** 21a: a line for the trace only (the cage's `blaze_cage` event), not the call's log the model reads. */
function traceCage(bot: Bot, line: string): void {
  (bot as unknown as { emit(event: string, what: string): void }).emit("blaze_cage", line);
}

function cageBlock(bot: Bot): string | null {
  for (const name of CAGE_BLOCKS) if (inventoryCount(bot, name) > 0) return name;
  return null;
}

function cageBlocksCarried(bot: Bot): number {
  return CAGE_BLOCKS.reduce((n, name) => n + inventoryCount(bot, name), 0);
}

function feetCell(bot: Bot): V3 {
  const p = bot.entity.position;
  return { x: Math.floor(p.x), y: Math.floor(p.y + 0.2), z: Math.floor(p.z) };
}

/** Within the room's box (half a block of slack round it): what the cage holds. */
function inRoom(plan: CagePlan, p: Vec3Like): boolean {
  const b = plan.interior;
  return p.x >= b.x0 - 0.2 && p.x <= b.x1 + 1.2 && p.z >= b.z0 - 0.2 && p.z <= b.z1 + 1.2 && p.y >= b.y0 - 1 && p.y <= b.y1 + 1;
}

/**
 * 9r, the owner (2026-11-24): "he may always go down 3 blocks somewhere, since it does no damage": the cage's walks (the way
 * in, the room, the way out, a spot to shoot from) drop up to 3 (5w had 2: down off the block on the spawner). The landing
 * keeps the body's own rules (nav.ts keepOffLavaAndFire: never into lava or fire), which these movements copy.
 */
export const CAGE_DROP = EXIT_DROP;

/**
 * 15h (z15b-s2 on 20e3637f, server 2, 221.5 min, docs/phases/15h.md): the cage's walks punch out a fire in their way, as the
 * body's other walks do (nav.ts lavaNeverCost: a fire costs FIRE_PUNCH_COST and is put out first), and dig nothing else.
 * Without it (canDig off for the room's walks since 5w) the plugin takes no step through a fire at all: fire is a block it
 * avoids and may only break, and a walk that may break nothing has no move there. z15b-s2's call at its standing cage from
 * the throne's stair, its head in the wall's opening, a fireball's fire on the room's floor in the one cell that leads in:
 * every stand's walk "partial 0" from the step, 76 s on it under the blazes, "could not get in", no cage; its drill's line
 * the same (blazeCage15h.itest.ts). Off: the walks as on 20e3637f.
 */
export const cageWalkKnobs = { punchFire: true, placeCentred: true };

/** The walks' "at the cell's middle" (walkTo): within this of it, side to side. */
const CENTRED = 0.25;
/**
 * 15h: a block's stand within this of its middle (placeStep): the stand's sight was weighed from its middle (cagePlan.ts
 * placement), and at z15b-s2's place the cage's last cell, the entrance over the throne's stair (973, 67, -1886), is seen from
 * the stand its plan takes, the middle wall's opening (975, 67, -1889), only within 0.1 of the middle: the line's walk ended
 * 0.2 off it ("centred" at CENTRED), the click had no face in sight three times, "not closed", and the bot left the open cage
 * (the drill's fix arm 3 of 3 with the fire punched: blazeCage15h.itest.ts doorfire). Off (placeCentred): CENTRED, as on 20e3637f.
 */
export const PLACE_CENTRED = 0.1;

/** 15h: the break rule of the cage's walks: a fire only (the punch out), FORBIDDEN for every other block (no digging). Pure. */
export function cageBreakCost(name: string | undefined): number {
  return name !== undefined && FIRE.has(name) ? 0 : 100;
}

/** No digging (15h: but a fire punched out), towers, bridges or jumps across: a walk on the room's own floor, a drop of up to CAGE_DROP. */
const roomMovements = new WeakMap<Movements, Map<string, Movements>>();
export function cageMovements(usual: Movements, drop = CAGE_DROP): Movements {
  let byDrop = roomMovements.get(usual);
  if (!byDrop) roomMovements.set(usual, (byDrop = new Map()));
  const punch = cageWalkKnobs.punchFire;
  const k = `${drop}:${punch}`;
  let m = byDrop.get(k);
  if (!m) {
    m = Object.assign(Object.create(Object.getPrototypeOf(usual)) as Movements, usual);
    const mm = m as Movements & { scafoldingBlocks: number[] };
    mm.canDig = punch;
    type BreakRule = (block: { name?: string }) => number;
    const breaks = (usual as unknown as { exclusionAreasBreak?: BreakRule[] }).exclusionAreasBreak ?? [];
    if (punch) (mm as unknown as { exclusionAreasBreak: BreakRule[] }).exclusionAreasBreak = [...breaks, (block) => cageBreakCost(block.name)];
    mm.allow1by1towers = false;
    mm.allowParkour = false;
    mm.allowSprinting = false;
    mm.scafoldingBlocks = [];
    mm.maxDropDown = drop;
    byDrop.set(k, m);
  }
  return m;
}

/** A mob that the walk stops for (5y): a hostile within the sword's reach (what fendOff fights; one further off comes into it), not one that strikes in fendOff's breather. */
function threatAtHand(bot: Bot, fended?: Fended): boolean {
  const resting = (fended?.breatherUntil ?? 0) > Date.now();
  for (const e of nearbyEntities(bot, { kind: "hostile", maxDistance: 5 })) {
    const entity = bot.entities[e.id];
    if (!entity || isDead(bot, entity) || (resting && shieldKind(entity as never) === "melee")) continue;
    if (entityInReach(bot, entity).ok) return true;
  }
  return false;
}

/** What a walk does about the mobs near (5y): `fend` deals with them, `cut` says when the walk stops for one. */
interface Fender {
  fend: () => Promise<string | null>;
  cut: () => boolean;
  /** 24c (cageWayKnobs.emergency): the time the fend held the walk for the emergency (its walls and heal), not the walk's own. */
  held?: { ms: number };
}

/**
 * A walk that stops for a mob at hand (5y, the owner's: not blindly on past them): the walk is cut,
 * `fend` deals with it (the shield fight, the sword), and the walk goes on, until `ms`. False when no
 * way was found. chk3c (docs/phases/chk3c.md): `failure`, when given, gets the walk's own error (no path, its time up), so that
 * a caller can say why.
 */
async function walkFending(ctx: ActionContext, goal: goals.Goal, ms: number, what: string, fender: Fender, movements: (usual: Movements) => Movements, walker?: (sub: ActionContext, msLeft: number) => Promise<unknown>, failure?: { error?: string }): Promise<boolean> {
  const { bot } = ctx;
  let until = Date.now() + ms;
  while (Date.now() < until) {
    await sleep(ctx, 0);
    if (goal.isEnd(bot.entity.position.floored() as never)) return true;
    const heldBefore = fender.held?.ms ?? 0;
    if (await fender.fend()) {
      // 24c: the emergency's walls and heal on the way are no part of the walk's own time.
      until += (fender.held?.ms ?? 0) - heldBefore;
      continue;
    }
    const controller = new AbortController();
    const outer = (): void => controller.abort(ctx.signal.reason);
    ctx.signal.addEventListener("abort", outer);
    let cut = false;
    const watch = setInterval(() => {
      if (!cut && fender.cut()) {
        cut = true;
        controller.abort("a mob at hand");
      }
    }, 100);
    const usual = bot.pathfinder.movements;
    bot.pathfinder.setMovements(movements(usual));
    // The walk's own limit: the time left (a goTo may plan a long way).
    const limit = setTimeout(() => controller.abort("the walk's time is up"), Math.max(500, until - Date.now()));
    try {
      const sub = { ...ctx, signal: controller.signal };
      if (walker) await walker(sub, Math.max(500, until - Date.now()));
      else await runGoal(sub, goal, Math.max(500, until - Date.now()), what);
      return true;
    } catch (error) {
      throwIfAborted(ctx);
      if (!cut) {
        // Not cut for a mob: the walk's own failure (no path, its time up); the caller's fallback goes on from there.
        if (walker && !controller.signal.aborted) throw error;
        if (failure) failure.error = error instanceof Error ? error.message : String(error);
        return goal.isEnd(bot.entity.position.floored() as never);
      }
    } finally {
      clearTimeout(limit);
      clearInterval(watch);
      ctx.signal.removeEventListener("abort", outer);
      bot.pathfinder.setMovements(usual);
    }
  }
  return goal.isEnd(bot.entity.position.floored() as never);
}

/**
 * The body's own way to the room: to its stand nearest the way in, else (no path there: the stand seen from above, 9 over
 * it on the fortress's roof in an n3-cage run) to within 3 of the spawner, where the room is planned again.
 */
async function goToRoom(ctx: ActionContext, entry: V3 | null, spawner: V3, fender?: Fender): Promise<void> {
  // 5y: under the cage phase (the reflexes standing back) the body's way too stops for a mob at hand (the fourth n3-cage run
  // on 4a89e2f: its first life hit by a wither skeleton with the shield down on the way in, then a flight from it and two
  // blazes, burned in the flight); without the phase, the reflexes' own as ever.
  const way = async (target: V3, range: number): Promise<void> => {
    if (!fender) {
      await goTo(ctx, target, { range });
      return;
    }
    const goal = range === 0 ? new goals.GoalBlock(target.x, target.y, target.z) : new goals.GoalNear(target.x, target.y, target.z, range);
    const there = await walkFending(ctx, goal, 90000, `the way to (${target.x}, ${target.y}, ${target.z})`, fender, (u) => u, (sub, msLeft) => goTo(sub, target, { range, timeoutMs: msLeft }));
    if (!there) throw new ActionError("timeout", `not at (${target.x}, ${target.y}, ${target.z}) within 90 s`);
  };
  if (entry) {
    try {
      await way(entry, 0);
      return;
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
    }
  }
  await way(spawner, 3);
}

/**
 * 24c2 (cageWayUpKnobs.first): the first stand walk's way as walkTo would walk it (the cage's movements), planned from where the
 * bot stands with its cost bounded by wayBound (the plugin's searchRadius over the start's heuristic): a way found (its length),
 * "none" (no way within the bound), or null (out of WAY_SEARCH_MS); with the search's nodes and time for the trace. In the
 * plugin's slices with the loop let run.
 */
async function standWay(ctx: ActionContext, stand: V3, straight: number): Promise<{ way: number | "none" | null; nodes: number; ms: number }> {
  const { bot } = ctx;
  type Planned = { status: string; path: V3[]; visitedNodes?: number };
  type Planner = { getPathFromTo: (m: Movements, start: Vec3, goal: goals.Goal, o: { timeout: number; searchRadius: number }) => Generator<{ result: Planned }> };
  const planner = bot.pathfinder as unknown as Planner;
  const t0 = Date.now();
  const from = bot.entity.position.clone();
  const goal = new goals.GoalBlock(stand.x, stand.y, stand.z);
  // The plugin's start node (its getPathFromTo): the cell over a block less than full that the feet stand in (soul sand).
  const floored = from.floored();
  const inBlock = bot.blockAt(floored);
  const start = floored.offset(0, inBlock && from.y - floored.y > 0.001 && bot.entity.onGround && inBlock.boundingBox !== "empty" ? 1 : 0, 0);
  const radius = Math.max(0.5, wayBound(straight) - goal.heuristic(start as never));
  const search = planner.getPathFromTo(cageMovements(bot.pathfinder.movements), from, goal, { timeout: WAY_SEARCH_MS, searchRadius: radius });
  let r = search.next().value?.result;
  while (r && r.status === "partial") {
    await sleep(ctx, 0);
    r = search.next().value?.result;
  }
  const way = !r ? null : r.status === "success" ? wayLength({ x: from.x, y: from.y, z: from.z }, r.path) : r.status === "noPath" ? "none" : null;
  return { way, nodes: r?.visitedNodes ?? 0, ms: Date.now() - t0 };
}

/**
 * 24c2 (cageWayUpKnobs.first): onto the spawner's floor from where the bot stands (10b's ontoFortress: the body's walk that
 * builds up beside the wall or digs through it), cut for the way in's fender (24c's wayIn: the emergency when its rule is due,
 * a mob at hand fought) and gone on after it, the fend's time not counted. Throws when it does not get there.
 */
async function upOnto(ctx: ActionContext, spawner: V3, level: number, fender: Fender, ms: number): Promise<OntoResult> {
  const { bot } = ctx;
  const t0 = Date.now();
  const from = bot.entity.position.clone();
  const goal = new GoalOntoFortress((p) => bot.blockAt(p), spawner, level, PLATFORM_NEAR, from);
  const there = await walkFending(ctx, goal as unknown as goals.Goal, ms, `onto the spawner's floor by (${spawner.x}, ${spawner.z})`, fender, (u) => u, (sub, msLeft) =>
    ontoFortress(sub, spawner, level, { radius: PLATFORM_NEAR, timeoutMs: msLeft })
  );
  const p = bot.entity.position;
  if (!there || !standsOnFortress(bot)) throw new ActionError("unreachable", `onto the spawner's floor by (${spawner.x}, ${spawner.z}): at (${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)}) after ${Math.round((Date.now() - t0) / 1000)} s, not on it`);
  return { at: { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, z: Math.round(p.z * 10) / 10 }, rose: Math.round(p.y - from.y), seconds: Math.round((Date.now() - t0) / 100) / 10 };
}

/** To the middle of a feet cell (within `within` of it, side to side), on the room's floor. */
async function walkTo(ctx: ActionContext, cell: V3, ms = STAND_WALK_MS, fend?: Fender, within = CENTRED): Promise<boolean> {
  const { bot } = ctx;
  const here = feetCell(bot);
  const centred = (): boolean => Math.hypot(bot.entity.position.x - (cell.x + 0.5), bot.entity.position.z - (cell.z + 0.5)) < within && Math.floor(bot.entity.position.y + 0.2) === cell.y;
  if (here.x === cell.x && here.z === cell.z && here.y === cell.y && centred()) return true;
  const goal = new goals.GoalBlock(cell.x, cell.y, cell.z);
  if (fend) {
    await walkFending(ctx, goal, ms, `walk to (${cell.x}, ${cell.y}, ${cell.z}) in the cage`, fend, (u) => cageMovements(u));
  } else {
    const usual = bot.pathfinder.movements;
    bot.pathfinder.setMovements(cageMovements(usual));
    try {
      await runGoal(ctx, goal, ms, `walk to (${cell.x}, ${cell.y}, ${cell.z}) in the cage`).catch((error: unknown) => {
        if (error instanceof ActionError && error.code === "aborted") throw error;
      });
    } finally {
      bot.pathfinder.setMovements(usual);
    }
  }
  // The last bit to the cell's middle by hand (the stand's sight was weighed from there).
  const f = feetCell(bot);
  if (f.x === cell.x && f.z === cell.z && !centred()) {
    const target = new Vec3(cell.x + 0.5, bot.entity.position.y, cell.z + 0.5);
    await bot.lookAt(target.offset(0, 1.6, 0), true);
    bot.setControlState("sneak", true);
    bot.setControlState("forward", true);
    try {
      await waitFor(ctx, centred, 800, 10);
    } finally {
      bot.setControlState("forward", false);
      bot.setControlState("sneak", false);
    }
  }
  const g = feetCell(bot);
  return g.x === cell.x && g.z === cell.z && g.y === cell.y;
}

/**
 * A block placed from the top of a jump, as a player puts a block on a face above its standing eyes:
 * looking at the face, jumping, and clicking in the physics tick where the eyes see it (the body's
 * player rule checks the same).
 */
async function jumpPlace(ctx: ActionContext, item: string, support: Vec3, face: Vec3): Promise<boolean> {
  const { bot } = ctx;
  const reference = bot.blockAt(support);
  if (!reference) return false;
  await waitFor(ctx, () => bot.entity.onGround, 1000, 25);
  stopNavigation(bot);
  const dest = support.plus(face);
  const sent = await ctx.hand.run(async () => {
    await equipUnlocked(ctx, item);
    await bot.lookAt(support.offset(0.5 + face.x * 0.5, 0.5 + face.y * 0.5, 0.5 + face.z * 0.5), true);
    return new Promise<boolean>((resolve) => {
      let ticks = 0;
      let done = false;
      const finish = (ok: boolean): void => {
        if (done) return;
        done = true;
        bot.removeListener("physicsTick", onTick);
        bot.setControlState("jump", false);
        clearTimeout(timer);
        resolve(ok);
      };
      const genericPlace = (bot as unknown as { _genericPlace(reference: Block, face: Vec3, options: Record<string, unknown>): Promise<unknown> })._genericPlace;
      const onTick = (): void => {
        ticks++;
        if (ctx.signal.aborted) return finish(false);
        if (ticks > 2 && "sight" in faceSight(bot.world, eyesOf(bot), support, face)) {
          bot.removeListener("physicsTick", onTick);
          bot.setControlState("jump", false);
          genericPlace.call(bot, reference, face, { forceLook: "ignore", swingArm: "right" }).then(
            () => finish(true),
            () => finish(false)
          );
          return;
        }
        if (ticks > 18) finish(false);
      };
      const timer = setTimeout(() => finish(false), 3000);
      bot.on("physicsTick", onTick);
      bot.setControlState("jump", true);
    });
  });
  if (!sent) return false;
  return !!(await waitFor(ctx, () => fullCube(bot.blockAt(dest)), 1500, 50));
}

/**
 * Waits while a shot comes at the bot, the shield up facing it (at most 1.5 s): between blocks under fire.
 * (5x's merge: the cage takes a shot in flight only, as 5y measured it, not 5x's blaze's burst due.)
 */
async function shieldWhileShot(ctx: ActionContext, maxMs = 1500, bursts = false): Promise<void> {
  const { bot } = ctx;
  if (!shotComing(bot, bursts)) return;
  const until = Date.now() + maxMs;
  while (Date.now() < until && shotComing(bot, bursts)) {
    guardStep(bot);
    await sleep(ctx, 50);
  }
  endGuard(bot);
}

interface Tally {
  hits: { building: number; farming: number; healthLostBuilding: number; healthLostFarming: number };
  lowest: number;
}

function blazesOf(bot: Bot, plan: CagePlan): Entity[] {
  return Object.values(bot.entities).filter((e) => e.name === "blaze" && e.position && !isDead(bot, e) && inRoom(plan, e.position));
}

/**
 * Every hostile in the room, blazes and whatever came in before it was closed (the server test on the
 * arena's ground: a magma cube of the basalt deltas on the platform, not fought, killed the bot twice).
 */
function foesOf(bot: Bot, plan: CagePlan): Entity[] {
  const ids = new Set(nearbyEntities(bot, { kind: "hostile", maxDistance: 12 }).map((e) => e.id));
  return Object.values(bot.entities).filter((e) => ids.has(e.id) && e.position && !isDead(bot, e) && inRoom(plan, e.position));
}

/**
 * 13x (z13f-s6 on df303ec1, server 6, 207.0 min, the Nether; docs/phases/13x.md): the weapon a call chose at its start
 * (chooseWeapon: the best carried) broke before the cage was closed. z13f-s6 called mc.blazeCage at its fortress's spawner
 * (-1184, 60, 2011) with the iron sword at 3 uses of 250 and a fresh stone sword beside it, 19 meals, health 20 and 127
 * netherrack; 2 s in the fend's blows at a mob at hand broke the iron sword, the next strike asked for it by name
 * (equipUnlocked: "no iron_sword in the inventory"), and the call ended after 12.3 s with "could not get near: no way to
 * the spawner: no iron_sword in the inventory". The model read that as "blazeCage requires iron_sword", fought the
 * spawner's blazes by hand for 8 minutes (1 rod, 14 of its 19 meals eaten, health down to 3.3 once), its next call was
 * refused on the meals ("only 5 meals: 6 are kept for the way out"), and the walk out for food under two blazes' fire was
 * its death. The farm takes its sword again each pass already (chooseWeapon in its loop); the fights before the room is
 * closed (the fend on the way in, the build and its emergencies, the slits, the middle wall, the takedown: all through
 * strikeFoe and fendOff) take the best weapon carried once the call's is gone, as a player takes the next sword. Off: the
 * call's weapon by name, as on df303ec1 (the drill's A/B, blazeCage13x.itest.ts).
 */
export const cageWeaponKnobs = { rechoose: true };

/** 13x: the weapon to fight with: the call's while it is carried, else the best carried; none at all: the call's (its missing_item as before). Pure. */
export function weaponToUse(chosen: string, chosenCarried: boolean, best: string | null, rechoose: boolean = cageWeaponKnobs.rechoose): string {
  if (!rechoose || chosenCarried) return chosen;
  return best ?? chosen;
}

/** 13x: weaponToUse on the bot's inventory now. */
function weaponNow(bot: Bot, chosen: string): string {
  return weaponToUse(chosen, inventoryCount(bot, chosen) > 0, chooseWeapon(bot));
}

/** A full-charge sword hit at a mob within reach; true when one was struck. */
async function strikeFoe(ctx: ActionContext, foe: Entity, chosen: string, last: { at: number }): Promise<boolean> {
  const { bot } = ctx;
  if (Date.now() - last.at < SWING_MS) return false;
  if (!entityInReach(bot, foe).ok) return false;
  const weapon = weaponNow(bot, chosen);
  if (bot.heldItem?.name !== weapon) await equipUnlocked(ctx, weapon);
  await bot.lookAt(foe.position.offset(0, (foe.height ?? 1.8) * 0.6, 0), true);
  if (!entityInReach(bot, foe).ok) return false;
  try {
    // With a zombified piglin (or another mob to spare) in the sweep's reach, the hit off the ground
    // (shield.ts strike: vanilla sweeps only from a hit on the ground; n3-cage's second run: a group of
    // zombified piglins turned on the bot in its cage).
    let made = strike(bot, foe);
    for (let i = 0; !made && i < 12; i++) {
      await sleep(ctx, 50);
      if (!entityInReach(bot, foe).ok) {
        letGoOfJump(bot);
        return false;
      }
      made = strike(bot, foe);
    }
    if (!made) {
      letGoOfJump(bot);
      return false;
    }
  } catch {
    return false;
  }
  last.at = Date.now();
  return true;
}

/**
 * Between the sword's charges while it builds (and at an emergency): the shield up facing the mob at
 * hand until the sword is charged again (650 ms at most), then down for the blow. The owner's "no
 * shield" is the farm's; the build under fire raises it (the second arena run: eight blows in 8 s on
 * the spawner's platform while it placed and struck, the shield down).
 */
async function shieldUntilCharged(ctx: ActionContext, foe: Entity, last: { at: number }): Promise<void> {
  const { bot } = ctx;
  const wait = SWING_MS - (Date.now() - last.at);
  if (wait <= 0 || !shieldInOffHand(bot) || ctx.hand.locked) {
    await sleep(ctx, Math.max(30, Math.min(wait, 200)));
    return;
  }
  await bot.lookAt(foe.position.offset(0, (foe.height ?? 1.8) * 0.6, 0), true);
  if (!bot.usingHeldItem) bot.activateItem(true);
  try {
    await sleep(ctx, wait);
  } finally {
    if (bot.usingHeldItem) bot.deactivateItem();
  }
}

/** 24c3 (cageAtHandKnobs.atHand): a hostile within the sword's reach whose box is in one of `cells`, the nearest first; null when none. */
function heldAtHand(bot: Bot, cells: ReadonlyArray<V3>): Entity | null {
  for (const info of nearbyEntities(bot, { kind: "hostile", maxDistance: FEND_NEAR })) {
    const e = bot.entities[info.id];
    if (!e || !e.position || isDead(bot, e) || !entityInReach(bot, e).ok) continue;
    if (boxInCells(e.position, e.width ?? 0.6, e.height ?? 1.8, cells)) return e;
  }
  return null;
}

/**
 * 24c3 (cageAtHandKnobs.atHand): one stroke at the mob at hand with the sword charged: taken into the hand when another item is
 * held (the game's charge begins again at the switch: a stroke at once strikes at a fifth), the shield up toward the mob until it
 * is charged; whether a stroke was struck.
 */
async function strikeCharged(ctx: ActionContext, foe: Entity, weapon: string, swing: { at: number }): Promise<boolean> {
  const { bot } = ctx;
  const w = weaponNow(bot, weapon);
  if (bot.heldItem?.name !== w) {
    try {
      await equipUnlocked(ctx, w);
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
      await sleep(ctx, 50);
      return false;
    }
    swing.at = Math.max(swing.at, Date.now());
  }
  if (await strikeFoe(ctx, foe, weapon, swing)) return true;
  await shieldUntilCharged(ctx, foe, swing);
  return false;
}

/**
 * 24c3 (cageAtHandKnobs.atHand): before the build's emergency walls in at the bot's own cell, a hostile within the sword's reach
 * in its cell or a cell its walls take there (wallCellsOf) fought until none is (fightFirst: AT_HAND_MS at most); the strokes struck.
 */
async function fightAtHandFirst(ctx: ActionContext, weapon: string, swing: { at: number }, building: boolean): Promise<number> {
  const { bot } = ctx;
  if (!cageAtHandKnobs.atHand || !cageThroughKnobs.here || !building) return 0;
  const from = Date.now();
  const health = bot.health;
  let struck = 0;
  let fought = false;
  for (;;) {
    throwIfAborted(ctx);
    const foe = heldAtHand(bot, wallCellsOf(feetCell(bot)));
    if (!foe || !fightFirst({ knob: true, building, here: true, held: true, ms: Date.now() - from })) break;
    fought = true;
    if (await strikeCharged(ctx, foe, weapon, swing)) struck++;
  }
  if (fought) traceCage(bot, `emergency: fought at hand first, ${struck} strokes in ${((Date.now() - from) / 1000).toFixed(1)} s, health ${health.toFixed(1)} to ${bot.health.toFixed(1)}${heldAtHand(bot, wallCellsOf(feetCell(bot))) ? ", still held" : ""}`);
  return struck;
}

interface Fended {
  fights: number;
  killed: number;
  shielded: number;
  /** After a shield fight that left the mob alive (it did not swing: no window for the sword), a block goes in before the next, unless it hits the bot. */
  breatherUntil?: number;
}

/** Cells held by a mob: waited out this long from the last block placed (5y). */
const BLOCKED_WAIT_MS = 45000;

/** The breather after such a fight (5y, the first server test: four fights of 8 s at a wither skeleton behind the fence, 1 hit each, no block meanwhile). */
const BREATHER_MS = 2500;

/**
 * 5y, the owner's standing rules near the cage while it is open (the thinning, the way in, the build;
 * the owner: "on the way there and while building he should not just blindly ignore blazes and others,
 * but still fight or fend them off in the near surroundings, and in between build whenever possible"):
 * a mob that strikes at hand (a wither skeleton, an angry piglin: readMelee) fought with the shield
 * between its swings; a blaze or a plain mob (a magma cube) within the sword's reach struck, the shield
 * up between the charges; a shot coming at the bot: the shield up facing it. A dangerous group is run
 * from by the reflexes (cagePhase "build": their flight runs beside the skill and cuts the call). What
 * it did, or null when nothing near asked for it.
 */
async function fendOff(ctx: ActionContext, weapon: string, last: { at: number }, struck: Set<number>, fended: Fended, how: { shots?: boolean } = {}): Promise<string | null> {
  const { bot } = ctx;
  const hostiles = nearbyEntities(bot, { kind: "hostile", maxDistance: FEND_NEAR });
  if (hostiles.length) {
    const canHurt = (e: EntityInfo): boolean => {
      const entity = bot.entities[e.id];
      return !!entity && (entityInReach(bot, entity).ok || entityInSight(bot, entity));
    };
    const hit = lastAttacker(bot);
    const melee = readMelee(hostiles, (e) => shieldKind((bot.entities[e.id] ?? e) as never), canHurt, hit && Date.now() - hit.t < 3000 ? hit : null);
    const inReach = hostiles.map((e) => bot.entities[e.id]).filter((e): e is Entity => !!e && !isDead(bot, e) && entityInReach(bot, e).ok);
    const atHand = melee.atHand ? bot.entities[melee.atHand.id] : inReach.find((e) => shieldKind(e as never) === "melee");
    const hitNow = !!hit && Date.now() - hit.t < 1500;
    const resting = (fended.breatherUntil ?? 0) > Date.now() && !hitNow;
    if (atHand && !isDead(bot, atHand) && entityInReach(bot, atHand).ok && !resting) {
      ctx.activity.fighting = true;
      try {
        const r = await fightWithShield(ctx, atHand.id, weaponNow(bot, weapon), 8000);
        struck.add(atHand.id);
        fended.fights++;
        if (r.killed) fended.killed++;
        else fended.breatherUntil = Date.now() + BREATHER_MS;
        return `${atHand.name} at hand: ${r.text}`;
      } finally {
        ctx.activity.fighting = false;
      }
    }
    // In the breather the one that strikes is left to its shield fight after the block (no plain hit at it: the owner's rule).
    const foe = inReach.find((e) => !(resting && shieldKind(e as never) === "melee"));
    if (foe) {
      if (await strikeFoe(ctx, foe, weapon, last)) {
        struck.add(foe.id);
        return `struck ${foe.name}`;
      }
      if (shieldKind(foe as never) === "projectile") await shieldUntilCharged(ctx, foe, last);
      else await sleep(ctx, 50);
      return `${foe.name} within reach`;
    }
  }
  // 27a (cageTowardBlazeKnobs.salvo): the build's pass leaves the shot to the stand's shield before the block (placeStep).
  if (how.shots !== false && shotComing(bot, false)) {
    fended.shielded++;
    await shieldWhileShot(ctx);
    return "the shield up to a shot";
  }
  return null;
}

/** Every fire in the room punched out (its light stops the spawner; it burns the bot): the ones at the feet first. */
async function putOutFires(ctx: ActionContext, plan: CagePlan, stop?: () => boolean): Promise<number> {
  const { bot } = ctx;
  const b = plan.interior;
  const fires: Vec3[] = [];
  for (let x = b.x0; x <= b.x1; x++) for (let y = b.y0; y <= b.y1; y++) for (let z = b.z0; z <= b.z1; z++) {
    const p = new Vec3(x, y, z);
    if (FIRE.has(bot.blockAt(p)?.name ?? "")) fires.push(p);
  }
  if (!fires.length) return 0;
  const feet = bot.entity.position;
  fires.sort((a, c) => a.offset(0.5, 0, 0.5).distanceTo(feet) - c.offset(0.5, 0, 0.5).distanceTo(feet));
  let out = 0;
  for (const p of fires) {
    throwIfAborted(ctx);
    // 18k: an emergency due (the build's caller's `stop`): the rest of the fires after it.
    if (stop?.()) break;
    const block = bot.blockAt(p);
    if (!block || !FIRE.has(block.name)) continue;
    // 9r: or beyond the middle wall (out of sight: to its half, through the opening).
    if (block.position.offset(0.5, 0.5, 0.5).distanceTo(eyesOf(bot)) > 4.4 || acrossTheWall(plan, bot, p)) {
      const stand = nearestStand(plan, liveWorld(bot), { x: p.x, y: plan.interior.y0, z: p.z }, true);
      if (stand) await walkTo(ctx, stand, acrossTheWall(plan, bot, stand) ? CROSS_WALK_MS : 2500);
    }
    try {
      await ctx.hand.run(() => guarded(ctx, bot.dig(block, true), { timeoutMs: 1500, what: "punching out a fire" }));
      out++;
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
    }
  }
  return out;
}

function nearestStand(plan: CagePlan, world: WorldNow, to: Vec3Like, allowSame = false): V3 | null {
  return standsByDistance(plan, world, to, allowSame)[0] ?? null;
}

/**
 * The floor's stands, the nearest to `to` first (nearestStand's). 9r: with the middle wall, a stand in `to`'s own half first
 * (one across the wall from it is no nearer for all its straight distance), and the opening's only for what is in its plane
 * (a stand there is in sight of both halves).
 */
function standsByDistance(plan: CagePlan, world: WorldNow, to: Vec3Like, allowSame = false): V3[] {
  const found: Array<{ s: V3; d: number }> = [];
  const split = plan.split;
  const toSide = split ? sideOf(split, to) : 0;
  for (const s of plan.stands) {
    if (s.y !== plan.interior.y0) continue;
    if (!world.open(s) || !world.open({ ...s, y: s.y + 1 }) || !world.full({ ...s, y: s.y - 1 })) continue;
    const d = Math.hypot(s.x + 0.5 - to.x, s.z + 0.5 - to.z);
    if (!allowSame && d < 0.6) continue;
    const side = split ? sideOf(split, s) : 0;
    const across = toSide !== 0 && side === -toSide ? 10 : toSide !== 0 && side === 0 ? 1.5 : 0;
    found.push({ s, d: d + across });
  }
  return found.sort((a, b) => a.d - b.d).map((f) => f.s);
}

/** The room's clear height as built: the air above the floor beside the spawner, the rock inside counted. */
function clearHeight(bot: Bot, plan: CagePlan): number {
  let best = 0;
  for (const s of plan.stands.filter((p) => p.y === plan.interior.y0)) {
    let h = 0;
    while (h < 8 && fillable(kindOf({ name: bot.blockAt(new Vec3(s.x, s.y + h, s.z))?.name ?? "stone", full: false }))) h++;
    best = Math.max(best, h);
  }
  return best;
}

/** 9r: the middle wall's cells open now (none planned: null). */
function middleOpen(bot: Bot, plan: CagePlan): V3[] | null {
  return plan.split ? plan.split.wall.filter((p) => !closedNow(bot, p)) : null;
}

/** 9r: the middle wall as it stands now, for the result. */
function middleWallNow(bot: Bot, plan: CagePlan): MiddleWall | undefined {
  const open = middleOpen(bot, plan);
  if (!plan.split || !open) return undefined;
  return { axis: plan.split.axis, at: plan.split.at, opening: plan.split.opening, closed: plan.split.wall.length - open.length, open: open.length };
}

/** 9r: the bot's side of the middle wall (0: none planned, or in its opening). */
function sideOfBot(bot: Bot, plan: CagePlan): -1 | 0 | 1 {
  return plan.split ? sideOf(plan.split, bot.entity.position) : 0;
}

/** 9r: the foes with the bot: those in its half of a split room (and in the wall's plane), all of them when it stands in the opening or the room has no middle wall. */
function withBot(bot: Bot, plan: CagePlan, foes: Entity[]): Entity[] {
  const mine = sideOfBot(bot, plan);
  if (!plan.split || mine === 0) return foes;
  const split = plan.split;
  return foes.filter((e) => sideOf(split, e.position) !== -mine);
}

/** 9r: whether a stand (or a cell) is across the middle wall from the bot (the walk there goes through the opening). */
function acrossTheWall(plan: CagePlan, bot: Bot, stand: V3): boolean {
  const mine = sideOfBot(bot, plan);
  return !!plan.split && mine !== 0 && sideOf(plan.split, stand) === -mine;
}

/** 9r: a cell of the middle wall (kept: not dug back as a helper, an emergency's wall or a block in the room's air). */
function inMiddleWall(plan: CagePlan, p: V3): boolean {
  return !!plan.split && plan.split.wall.some((w) => w.x === p.x && w.y === p.y && w.z === p.z);
}

/** The plan's shell cells closed now: what the farming watches stays so. */
function closedShell(bot: Bot, plan: CagePlan): V3[] {
  return shellOf(plan.interior).map((c) => c.pos).filter((p) => closedNow(bot, p));
}

/** Onto the spawner and up on a block put on it under the feet (a jump and a click, as a player pillars): the eyes 2 above the floor. */
async function liftUp(ctx: ActionContext, plan: CagePlan): Promise<string> {
  const { bot } = ctx;
  const top = { x: plan.spawner.x, y: plan.spawner.y + 1, z: plan.spawner.z };
  // The step beside the spawner first: the stair back up onto the block on it.
  const step = plan.cells.find((c) => c.role === "step");
  const item = cageBlock(bot);
  if (step && item && liveWorld(bot).open(step.pos)) {
    const from = nearestStand(plan, liveWorld(bot), { x: step.pos.x + 0.5, y: step.pos.y, z: step.pos.z + 0.5 });
    if (from) await walkTo(ctx, from, 3000);
    await placeInRoom(ctx, item, new Vec3(step.pos.x, step.pos.y, step.pos.z));
  }
  if (!(await walkTo(ctx, top, 4000))) return "could not step onto the spawner";
  const why = await stepUpOrWhy(ctx);
  return why ?? "up";
}

/** A mob whose box is in the cell (a block cannot go where one is: the server refuses it). */
function occupant(bot: Bot, cell: V3): Entity | null {
  for (const e of Object.values(bot.entities)) {
    if (!e.position || e === bot.entity || e.type === "player" || e.type === "object" || e.name === "item" || e.name === "experience_orb") continue;
    // chk3c (thinChk3cKnobs.projectiles): an arrow stuck in the cell (the thinning's own) holds no block back, as in vanilla.
    if (thinChk3cKnobs.projectiles && e.type === "projectile") continue;
    const half = (e.width ?? 0.6) / 2;
    const h = e.height ?? 1.8;
    if (e.position.x + half > cell.x && e.position.x - half < cell.x + 1 && e.position.z + half > cell.z && e.position.z - half < cell.z + 1 && e.position.y + h > cell.y && e.position.y < cell.y + 1) return e;
  }
  return null;
}

/** One step of the build: walk to its stand, the shield up while a shot comes (not inside the closed cage: `shield` false, 9r), then the block. "blocked": a mob in the cell (struck when within reach). */
async function placeStep(ctx: ActionContext, step: Step, weapon?: string, last?: { at: number }, fend?: Fender, shield = true): Promise<"placed" | "blocked" | "failed"> {
  const { bot } = ctx;
  const item = cageBlock(bot);
  if (!item) throw new ActionError("missing_item", "no blocks left for the cage");
  const inTheWay = occupant(bot, step.cell.pos);
  if (inTheWay) {
    // A hostile in the cell (in the wall's place, outside the room too) is struck; a neutral one is waited out.
    const hostile = nearbyEntities(bot, { kind: "hostile", maxDistance: 8 }).some((e) => e.id === inTheWay.id);
    if (hostile && weapon && last) await strikeFoe(ctx, inTheWay, weapon, last);
    return "blocked";
  }
  if (!(await walkTo(ctx, step.stand, STAND_WALK_MS, fend, cageWalkKnobs.placeCentred ? PLACE_CENTRED : CENTRED))) return "failed";
  // 21a (cageThroughKnobs.through): no shield to a shot while the build goes through, but the skill's own before a block
  // (cageThroughKnobs.guard).
  if (shield && (!buildsThrough(bot) || cageThroughKnobs.guard)) await shieldWhileShot(ctx);
  forgetGuard(bot);
  if (bot.usingHeldItem) bot.deactivateItem();
  if (occupant(bot, step.cell.pos)) return "blocked";
  const cell = new Vec3(step.cell.pos.x, step.cell.pos.y, step.cell.pos.z);
  const ok = step.jump ? await jumpPlace(ctx, item, new Vec3(step.support.x, step.support.y, step.support.z), new Vec3(step.face.x, step.face.y, step.face.z)) : await placeInRoom(ctx, item, cell);
  if (ok) return "placed";
  return occupant(bot, step.cell.pos) ? "blocked" : "failed";
}

/** The body's place, its walk (when the stand's eyes do not quite see the face) on the room's floor only: no digging the cage. */
async function placeInRoom(ctx: ActionContext, item: string, cell: Vec3, options: PlaceOptions = {}): Promise<boolean> {
  const { bot } = ctx;
  const usual = bot.pathfinder.movements;
  bot.pathfinder.setMovements(cageMovements(usual));
  try {
    await place(ctx, item, cell, options);
    return true;
  } catch (error) {
    if (error instanceof ActionError && error.code === "aborted") throw error;
    return false;
  } finally {
    bot.pathfinder.setMovements(usual);
  }
}

function arrowsCarried(bot: Bot): number {
  return inventoryCount(bot, "arrow");
}

/** A solid block over the head (within 3) and the solid sides at the head: how covered a cell is (0 to 4). */
function coverOf(bot: Bot, c: V3): number {
  const solid = (x: number, y: number, z: number): boolean => bot.blockAt(new Vec3(x, y, z))?.boundingBox === "block";
  let roof = 0;
  for (let dy = 2; dy <= 4; dy++) if (solid(c.x, c.y + dy, c.z)) roof = 2;
  const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dz]) => solid(c.x + dx, c.y + 1, c.z + dz)).length;
  return roof + Math.min(2, sides * 0.5);
}

/**
 * A spot to shoot from (5y): on foot from here (no digging or blocks), 16.5 to 26 from the spawner's
 * middle (outside its 16: no new blazes come while no player is within 16; spawnerFacts.itest), no
 * lava beside it, the air over the spawner in sight from its eyes; a roof over the head and walls
 * beside it first (fewer blazes see it there), then the nearest.
 */
function spotToShootFrom(bot: Bot, centre: Vec3): { cell: V3; cover: number; steps: number } | null {
  const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => {
    const b = bot.blockAt(new Vec3(x, y, z));
    return b ? { name: b.name, boundingBox: b.boundingBox } : null;
  };
  const cells = reachableCells(lookup, feetCell(bot), 1500, 30);
  let best: { cell: V3; cover: number; steps: number } | null = null;
  let bestScore = Infinity;
  const lavaBeside = (c: V3): boolean => {
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const dy of [-1, 0]) if (bot.blockAt(new Vec3(c.x + dx, c.y + dy, c.z + dz))?.name === "lava") return true;
    return false;
  };
  for (const c of cells) {
    if (c.hot) continue;
    const eye = new Vec3(c.x + 0.5, c.y + 1.62, c.z + 0.5);
    const d = eye.distanceTo(centre);
    if (d < THIN_NEAR || d > THIN_FAR) continue;
    const cover = coverOf(bot, c);
    const score = c.steps * 0.5 - cover * 3;
    if (score >= bestScore) continue;
    // Not beside lava (a fireball's knock or its fire there), and the spawner's air in sight.
    if (lavaBeside(c) || bot.world.raycast(eye, centre.minus(eye).normalize(), d)) continue;
    best = { cell: { x: c.x, y: c.y, z: c.z }, cover, steps: c.steps };
    bestScore = score;
  }
  return best;
}

/**
 * 5y, the owner: "before he builds he should maybe first kill a few blazes from a distance". With the
 * bow, from here when it is outside the spawner's 16 within range and a blaze of the spawner's is in an
 * arrow's line, else from a covered spot in sight of the spawner found on foot (spotToShootFrom): the
 * blazes about the spawner (within 12 of its middle) shot one by one, 3 arrows a time, the owner's
 * standing rules between the shots (fendOff), a meal when hurt; until `want` are dead, none is in a
 * line for 6 s, 45 s are up, the arrows are out or the health is down to 10. Then in.
 */
async function thinFromRange(ctx: ActionContext, spawner: V3, want: number, fender: Fender): Promise<Thinned> {
  const { bot } = ctx;
  const t0 = Date.now();
  const centre = new Vec3(spawner.x + 0.5, spawner.y + 1.5, spawner.z + 0.5);
  const about = (): Entity[] => Object.values(bot.entities).filter((e) => e.name === "blaze" && e.position && !isDead(bot, e) && e.position.distanceTo(centre) <= THIN_ABOUT);
  const seen = new Set<number>();
  const shootable = (): Entity[] =>
    about()
      .filter((e) => {
        seen.add(e.id);
        return e.position.distanceTo(bot.entity.position) <= THIN_RANGE && lineToTarget(bot, e) && !neutralInLine(bot, e);
      })
      .sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position));
  const done = (stoppedBecause: string, spot: string, killed = 0, arrows = 0): Thinned => ({ killed, seen: seen.size, arrows, seconds: Math.round((Date.now() - t0) / 100) / 10, from: Math.round(bot.entity.position.distanceTo(centre) * 10) / 10, spot, stoppedBecause });
  if (!about().length) return done("no blaze about the spawner", "here");
  let spot = "here";
  // chk3c (thinChk3cKnobs.keep): the spot walked to, kept (pushed off it, back onto its middle).
  let stand: V3 | null = null;
  const offStand = (by: number): boolean => !!stand && offSpot(bot.entity.position, stand, by);
  const pushedOff = async (): Promise<"on" | "back" | "not back"> => {
    if (!thinChk3cKnobs.keep || !offStand(KEEP_OFF)) return "on";
    const p = bot.entity.position;
    const from = `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`;
    const back = await walkTo(ctx, stand!, STAND_WALK_MS, fender, CENTRED);
    traceCage(bot, `the thinning: pushed off its spot to ${from}, ${back ? "back on it" : "not back on it"}`);
    return back ? "back" : "not back";
  };
  const d = bot.entity.position.offset(0, 1.62, 0).distanceTo(centre);
  if (!(d >= THIN_NEAR && d <= THIN_FAR && shootable().length)) {
    const found = spotToShootFrom(bot, centre);
    // Only from outside the spawner's 16 (the first n3-cage run on 87ed41d: shooting from 7.8 off among five blazes, the
    // shield down while the bow was drawn, health 20 to 8.1 in 13 s): with no such spot on foot, no thinning; the build's
    // sword and shield take the blazes that come.
    if (!found) return done("no spot outside the spawner's 16 in sight of it on foot", "here");
    const goal = new goals.GoalBlock(found.cell.x, found.cell.y, found.cell.z);
    // chk3c (docs/phases/chk3c.md): the walk's own error said in the stop's reason (3 of 22 reps in chk3b stopped here within 5 s,
    // the reason unknown).
    const failure: { error?: string } = {};
    const there = await walkFending(ctx, goal, 15000, "to a spot to shoot from", fender, (u) => cageMovements(u), undefined, failure);
    if (!there) return done(`the way to the spot (${found.cell.x}, ${found.cell.y}, ${found.cell.z}) not walked${failure.error ? `: ${failure.error.slice(0, 160)}` : ""}`, "here");
    spot = `(${found.cell.x}, ${found.cell.y}, ${found.cell.z}), ${found.steps} steps, cover ${found.cover} of 4`;
    stand = found.cell;
  }
  let killed = 0;
  let arrows = 0;
  let idleSince = 0;
  let stoppedBecause = "time";
  while (Date.now() - t0 < THIN_MS) {
    await sleep(ctx, 0);
    if (killed >= want) {
      stoppedBecause = "enough killed";
      break;
    }
    // Hurt, or the health falling fast (the emergency's rule): in, to the build's walls and meals.
    const lost = Math.round(healthLost(bot, LOSS_WINDOW_MS) * 10) / 10;
    if (bot.health <= THIN_STOP_HEALTH || emergencyDue(bot.health + EMERGENCY_FLOOR - THIN_STOP_HEALTH, lost)) {
      stoppedBecause = `health ${bot.health.toFixed(1)}, ${lost} lost in 5 s`;
      break;
    }
    if (arrowsCarried(bot) === 0 || !carriesBow(bot)) {
      stoppedBecause = "no arrows";
      break;
    }
    if (await fender.fend()) continue;
    // chk3c (thinChk3cKnobs.keep): pushed off the spot, back onto its middle before anything else (the stop when it cannot).
    const kept = await pushedOff();
    if (kept === "not back") {
      stoppedBecause = "pushed off its spot and not back on it";
      break;
    }
    if (kept === "back") continue;
    if (bot.health <= EAT_BETWEEN_AT && bot.food < 20 && chooseFood(bot) && !shotComing(bot, false)) {
      // chk3c: cut for a fire at its feet (the fend punches it out at the next pass).
      await cutForFire(ctx, (sub) => eat(sub, stewFirst(bot))).catch((error: unknown) => {
        if (error instanceof ActionError && error.code === "aborted") throw error;
      });
      continue;
    }
    const target = shootable()[0];
    if (!target) {
      idleSince ||= Date.now();
      if (Date.now() - idleSince >= THIN_IDLE_MS) {
        stoppedBecause = "none in a line";
        break;
      }
      await sleep(ctx, 250);
      continue;
    }
    idleSince = 0;
    const before = arrowsCarried(bot);
    try {
      // chk3c: cut for a fire at its feet (the fend punches it out at the next pass; 2 of chk3c's 41 line reps of the drill stood
      // in one here until out_of_fire cut the call), and (thinChk3cKnobs.keep) when a push takes the feet KEEP_CUT off the spot.
      const r = await cutForFire(ctx, (sub) => shoot(sub, target, { shots: 3, timeoutMs: 7000, waitForLineMs: 800, moveForLine: false, heal: false }), () => thinChk3cKnobs.keep && offStand(KEEP_CUT));
      if (r?.killed) killed++;
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
    }
    arrows += Math.max(0, before - arrowsCarried(bot));
  }
  // Healed at the spot before it goes in (outside the 16 no new blazes come; the fifth n3-cage run on 4a89e2f went in at 8
  // from its spot, walled in six times in the build and did not close the cage before the time was up): meals until 16, at
  // most 30 s, the owner's rules between; not when the fire or the blows keep it from rising.
  let healed = "";
  if (spot !== "here" && bot.health < HEALED) {
    const from = bot.health;
    const until = Date.now() + 30000;
    let lastRise = Date.now();
    let high = bot.health;
    while (Date.now() < until && bot.health < HEALED) {
      await sleep(ctx, 0);
      if (bot.health > high) {
        high = bot.health;
        lastRise = Date.now();
      }
      if (Date.now() - lastRise > 10000) break;
      if (await fender.fend()) continue;
      if ((await pushedOff()) !== "on") continue;
      if (bot.food < 20 && chooseFood(bot) && !shotComing(bot, false)) {
        await cutForFire(ctx, (sub) => eat(sub, stewFirst(bot))).catch((error: unknown) => {
          if (error instanceof ActionError && error.code === "aborted") throw error;
        });
      }
      await sleep(ctx, 250);
    }
    healed = `; healed there ${from.toFixed(1)} to ${bot.health.toFixed(1)}`;
  }
  return done(`${stoppedBecause}${healed}`, spot, killed, arrows);
}

export async function blazeCage(ctx: ActionContext, options: BlazeCageOptions = {}): Promise<BlazeCageResult> {
  const { bot } = ctx;
  const t0 = Date.now();
  const rodsWanted = Math.max(1, Math.floor(options.rods ?? 7));
  const minutes = Math.max(0.2, Math.min(60, options.minutes ?? 7));
  const thinWanted = Math.max(0, Math.min(8, Math.floor(options.thin ?? THIN_DEFAULT)));
  const rodsAtStart = inventoryCount(bot, "blaze_rod");
  // 25f: this call's rods wanted (the finish's count) and, once known, its spawner.
  noteCageCall(bot, options.spawner ?? null, rodsWanted);
  const log: string[] = [];
  const note = (line: string): void => {
    const stamped = `${Math.round((Date.now() - t0) / 1000)} s: ${line}`;
    if (log.length < 40) log.push(stamped);
    (bot as unknown as { emit(event: string, what: string): void }).emit("blaze_cage", stamped);
  };
  const tally: Tally = { hits: { building: 0, farming: 0, healthLostBuilding: 0, healthLostFarming: 0 }, lowest: bot.health };
  const fended: Fended = { fights: 0, killed: 0, shielded: 0 };
  let thinned: Thinned | undefined;
  let lava: LavaMade | undefined;
  const result = (fields: Partial<BlazeCageResult> & { stoppedBecause: string }): BlazeCageResult => ({
    ready: true,
    hits: tally.hits,
    killed: 0,
    rods: inventoryCount(bot, "blaze_rod"),
    rodsGained: inventoryCount(bot, "blaze_rod") - rodsAtStart,
    emergencies: 0,
    firesOut: 0,
    mended: 0,
    lowestHealth: Math.round(tally.lowest * 10) / 10,
    seconds: Math.round((Date.now() - t0) / 100) / 10,
    blocksLeft: cageBlocksCarried(bot),
    log,
    ...(thinned ? { thinned } : {}),
    ...(lava ? { lava } : {}),
    ...(fended.fights || fended.shielded ? { fended: { ...fended } } : {}),
    ...fields
  });
  const refuse = (why: string): BlazeCageResult => ({ ...result({ stoppedBecause: "refused" }), ready: false, why });

  const weapon = chooseWeapon(bot);
  if (!weapon) return refuse("no sword or axe: the cage's fight is the sword's");
  const armour = [5, 6, 7, 8].filter((slot) => !!bot.inventory.slots[slot]).length;
  if (armour < 2) return refuse("no armour on (mc.wearArmor() first): the blazes punch and burn");
  if (!chooseFood(bot)) return refuse("no food: healing in the cage is the hunger bar's");
  // 8x: not among the blazes with no more than the meals kept for the way out.
  // 14h: the reserve the mark of the way back where it is over 6 (cageReserveOf).
  if (cageFoodStopNow(bot)) {
    const given = options.spawner ? { x: Math.floor(options.spawner.x), y: Math.floor(options.spawner.y), z: Math.floor(options.spawner.z) } : null;
    const { reserve, way } = cageReserveOf(bot);
    const mark = reserve > CAGE_MEALS_RESERVE ? ` (the mark of the way back${way !== null ? `: ${way} blocks to it` : ""})` : "";
    return { ...refuse(`only ${mealsCarried(bot)} meals: ${reserve} are kept for the way out and back to the portal${mark}`), next: cageFoodNext({ rods: rodsAtStart, rodsWanted, meals: mealsCarried(bot), spawner: given, mushrooms: mushroomPairs(bot), reserve, ahead: foodAheadNow(bot) }) };
  }

  // The spawner: given, or the nearest in sight.
  let spawner: V3;
  if (options.spawner) {
    spawner = { x: Math.floor(options.spawner.x), y: Math.floor(options.spawner.y), z: Math.floor(options.spawner.z) };
    if (bot.blockAt(new Vec3(spawner.x, spawner.y, spawner.z))?.name !== "spawner") return refuse(`no spawner at (${spawner.x}, ${spawner.y}, ${spawner.z})`);
  } else {
    const found = perceivedFindBlocks(bot, "spawner", { maxDistance: 48, count: 1 })[0];
    if (found) spawner = { x: found.position.x, y: found.position.y, z: found.position.z };
    else {
      // 6b: none in sight (the coordinator's r1 on the merged line: a fortress found, its spawner never
      // seen in the vanilla profile, the cage never called): found first, as mc.findSpawner does it.
      // 14h: the cage's own food rule (its reserve, read at the call's start: cageReserveOf), not the search's stop.
      const search = await findSpawner(ctx, { maxSeconds: options.searchSeconds ?? CAGE_SEARCH_S }, { foodStop: false });
      note(`no spawner in sight: searched ${search.seconds} s, ${search.walks} walks: ${search.found ? `found at (${search.spawner!.x}, ${search.spawner!.y}, ${search.spawner!.z}), ${search.distance} off` : `none (${search.stoppedBecause}${search.lead ? `; the readings point ${search.lead}` : ""})`}`);
      if (!search.found || !search.spawner) {
        return refuse(`no spawner in sight within 48, and none brought into sight in ${search.seconds} s (${search.stoppedBecause}${search.lead ? `; the pie chart's readings point ${search.lead}` : ""}): call it again to search on, or mc.findSpawner({ maxSeconds: 300 })`);
      }
      spawner = { x: search.spawner.x, y: search.spawner.y, z: search.spawner.z };
    }
  }

  const called = cageCalled.get(bot);
  if (called) called.spawner = { x: spawner.x, y: spawner.y, z: spawner.z };
  const approach = bot.entity.position.clone();
  const want = (options.height === 2 || options.height === 3 || options.height === 4 || options.height === 5 ? options.height : DEFAULT_HEIGHT) as CageHeight;
  // 6g: planned in slices, the event loop given back every 40 ms (cagePlan.ts chooseCageAsync): at a
  // spawner 48 off the plan held it 19 to 27 s and the server timed the bot out.
  // 9r: with the middle wall (the owner's), where it can go in and the blocks reach (cagePlan.ts chooseCage's split).
  const choose = (from?: Vec3Like): Promise<CageChoice> => chooseCageAsync(lookupOf(bot), spawner, from, { height: want, blocks: Math.max(0, cageBlocksCarried(bot) - EMERGENCY_RESERVE), split: true });
  let plan: CagePlan = (await choose(approach)).plan;
  // 9x: lava inside the room: its sources stopped first (makeRoomSafe, in the call's try below), else refused as before. In sight
  // (the plan's), or by the place's shape as the walks and the lava rules read it: from where a call starts the eyes can miss
  // it (the first throne rep: a call after an off_magma cut planned the room dry, walked in and built among the lava).
  const lavaAtCall = plan.lavaInside[0] ?? lavaIn(lavaLookupOf(bot), plan.interior)[0] ?? null;

  // The health's fall over the last 5 s (the emergency's rule): the body's ledger, watched from here on.
  watchHealthLoss(bot);
  let lastHealth = bot.health;
  let phase: "build" | "farm" = "build";
  const onHealth = (): void => {
    if (bot.health < lastHealth) {
      const lost = lastHealth - bot.health;
      if (phase === "build") {
        tally.hits.building++;
        tally.hits.healthLostBuilding += lost;
      } else {
        tally.hits.farming++;
        tally.hits.healthLostFarming += lost;
      }
    }
    lastHealth = bot.health;
    tally.lowest = Math.min(tally.lowest, bot.health);
  };
  let killed = 0;
  const otherKilled: string[] = [];
  const struck = new Set<number>();
  const onDead = (e: Entity): void => {
    if (e.name === "blaze" && struck.has(e.id)) killed++;
    else if (struck.has(e.id)) otherKilled.push(e.name ?? "?");
  };
  bot.on("health", onHealth);
  bot.on("entityDead", onDead);
  let emergencies = 0;
  let emergencyQuietUntil = 0;
  let firesOut = 0;
  let mended = 0;
  let jumps = 0;
  let failedPlacements = 0;
  let blocked = 0;
  let placed = 0;
  const placedCells: V3[] = [];
  const last = { at: 0 };
  /**
   * 21a (cageThroughKnobs.strike): while the build goes through, a mob within the sword's reach struck once between the blocks
   * when the sword is charged (strikeFoe), the nearest first: no shield, no fight, no wait for the charge, no walk cut for it
   * (the first server test without it: the blazes at hand struck the bot unanswered, 20 to 10 in 4 s, the room closed with
   * five in it, 3 dead of 5). A mob that strikes and is no blaze is fendOff's (cageThroughKnobs.melee): no plain stroke at it.
   */
  const striker = (e: Entity): boolean => cageThroughKnobs.melee && strikerAmong([{ name: e.name ?? "", kind: shieldKind(e as never), inReach: true }]);
  const strikeThrough = async (): Promise<string | null> => {
    if (!cageThroughKnobs.strike) return null;
    const me = bot.entity.position;
    const inReach = nearbyEntities(bot, { kind: "hostile", maxDistance: FEND_NEAR })
      .map((e) => bot.entities[e.id])
      .filter((e): e is Entity => !!e && !isDead(bot, e) && !striker(e) && entityInReach(bot, e).ok)
      .sort((a, b) => a.position.distanceTo(me) - b.position.distanceTo(me));
    for (const foe of inReach) {
      if (await strikeFoe(ctx, foe, weapon, last)) {
        struck.add(foe.id);
        return `struck ${foe.name}`;
      }
    }
    return null;
  };
  /** 21a (cageThroughKnobs.clear): the mobs in the room with the bot (its own half once the middle wall stands whole) to clear first. */
  const roomToClear = (): boolean => {
    if (!cageThroughKnobs.clear) return false;
    const all = foesOf(bot, plan);
    return roomToClearFor((plan.split && middleOpen(bot, plan)?.length === 0 ? withBot(bot, plan, all) : all).length, bot.health);
  };
  /** 21a: built through now: buildsThrough, and no mobs in the room with the bot to clear first (cageThroughKnobs.clear). */
  const throughNow = (): boolean => buildsThrough(bot) && !roomToClear();
  // 21a (cageThroughKnobs.through): none of it while the build goes through but a stroke at hand (the walks and the steps not
  // stopped for a mob); a mob that strikes and is no blaze fought as before (cageThroughKnobs.melee: strikerAtHand), and the
  // room's mobs with the bot (cageThroughKnobs.clear).
  // chk3c (cagePhase.ts cageFireKnobs.own): a fire in the bot's cells punched out first, wherever the bot stands (the thinning's
  // spot, the way in, the build), and a walk cut for it; the fend's answer is the rest's as before (the fire is no line of the log).
  const fend: Fender = {
    fend: async () => {
      if (cageFireKnobs.own) await fireInBodyOut(ctx);
      return throughNow() && !strikerAtHand(bot, fended) ? strikeThrough() : fendOff(ctx, weapon, last, struck, fended);
    },
    cut: () => (cageFireKnobs.own && fireInBody(bot)) || (throughNow() ? strikerAtHand(bot, fended) : threatAtHand(bot, fended))
  };
  /**
   * 27a (cageTowardBlazeKnobs.salvo): the build's own fend, between its blocks and on the walk to a block's stand: the line's but
   * the shield to a shot (that is the stand's, before the block: placeStep).
   */
  const buildFend: Fender = {
    fend: async () => {
      if (!cageTowardBlazeKnobs.salvo || throughNow()) return fend.fend();
      if (cageFireKnobs.own) await fireInBodyOut(ctx);
      return fendOff(ctx, weapon, last, struck, fended, { shots: false });
    },
    cut: () => fend.cut()
  };
  /** The emergency now (5y: by the health's fall), or null. */
  const emergencyNow = (): string | null => {
    if (Date.now() < emergencyQuietUntil) return null;
    const lost = Math.round(healthLost(bot, LOSS_WINDOW_MS) * 10) / 10;
    // 21a (cageThroughKnobs.through): while the build goes through (its phase's flag, armoured), due under the mark alone.
    const marked = phase === "build" && !!cagePhase(bot)?.through && armouredNow(bot);
    if (marked ? effectiveHealthOf(bot) >= cageThroughKnobs.mark : !emergencyDue(bot.health, lost)) return null;
    // 9r: the blazes then (in the room, and with the bot in its half): the walls come by the health alone (the owner's answer).
    const blazesNow = blazesOf(bot, plan);
    return `health ${bot.health.toFixed(1)}${onFire(bot.entity) ? ", burning" : ""}, ${lost} lost in 5 s (${blazesNow.length} blazes in the room${plan.split ? `, ${withBot(bot, plan, blazesNow).length} with the bot` : ""})`;
  };
  /**
   * 24c (cageWayKnobs.emergency): the walks of the way in under the cage's phase (the reflexes standing back): the emergency
   * first when its rule is due (the walk cut for it), as between the build's blocks; then the owner's standing rules (fend).
   */
  const wayHeld = { ms: 0 };
  const wayDue = (): string | null => (wayInEmergency({ knob: cageWayKnobs.emergency, caged: cagePhase(bot) !== null }) ? emergencyNow() : null);
  const wayIn: Fender = {
    fend: async () => {
      const why = wayDue();
      if (!why) return fend.fend();
      const from = Date.now();
      try {
        emergencies++;
        const done = await emergency(ctx, plan, weapon, last, { building: true });
        if (done.startsWith("no stand")) emergencyQuietUntil = Date.now() + EMERGENCY_AGAIN_MS;
        note(`emergency on the way in at ${why}: ${done}`);
        return "the emergency";
      } finally {
        wayHeld.ms += Date.now() - from;
      }
    },
    cut: () => wayDue() !== null || fend.cut(),
    held: wayHeld
  };
  /** 10k: the farming's declared wait (standstill.ts), ended with the call. */
  let endFarmWait: (() => void) | null = null;
  try {
    // 12v: in with a bar that heals (startMealWhy): before going in (a call from inside the room has the cage's own order: the
    // emergency first, its meals), when nothing at hand or coming asks for the sword or the shield first; within the spawner's
    // 16 under the cage's phase, as the rest of the way in (no reaction but the life-saving ones and the group's flight cuts the
    // call for its blazes: the suite's emergency case, a call at health 7 in the closed room, was cut by fight_close in its meal).
    const startMeal = inBox(feetCell(bot), plan.interior) ? null : startMealWhy(bot.food);
    if (startMeal && chooseFood(bot) && !threatAtHand(bot) && !shotComing(bot, false)) {
      if (bot.entity.position.distanceTo(new Vec3(spawner.x + 0.5, spawner.y + 0.5, spawner.z + 0.5)) <= SPAWNER_PHASE) setCagePhase(bot, "build", plan.interior);
      const from = bot.food;
      await eat(ctx, stewFirst(bot)).then(
        (r) => note(`${startMeal}: ate ${r.ate}, food ${from} to ${bot.food}`),
        (error: unknown) => {
          if (error instanceof ActionError && error.code === "aborted") throw error;
          note(`${startMeal}: no meal (${error instanceof Error ? error.message.slice(0, 80) : String(error)})`);
        }
      );
    }
    // 9x: lava in the spawner's room (z9d-s5's throne, 9n): the room made safe as a player does it, the lava's sources that
    // feed its air, walls and roof filled with carried blocks from stands not beside lava, the rest drained; then the cage
    // as before. Where it cannot be (lava from further off, too much, no stand, too few blocks), refused with the reason.
    if (lavaAtCall) {
      const at = `(${lavaAtCall.x}, ${lavaAtCall.y}, ${lavaAtCall.z})`;
      // Within the spawner's 16 the cage's phase, as on the way in (the owner's standing rules: fendOff).
      if (bot.entity.position.distanceTo(new Vec3(spawner.x + 0.5, spawner.y + 0.5, spawner.z + 0.5)) <= SPAWNER_PHASE) setCagePhase(bot, "build", plan.interior);
      lava = await makeRoomSafe(ctx, plan, fend, note, t0 + CALL_MS);
      note(`lava inside the spawner's room at ${at}: ${lava.safe ? "made safe" : "not made safe"}: ${lava.text}`);
      if (!lava.safe) return refuse(`lava inside the spawner's room at ${at}: ${lava.text}`);
      plan = (await choose(bot.entity.position.clone())).plan;
      if (plan.lavaInside.length) return refuse(`lava inside the spawner's room at (${plan.lavaInside[0].x}, ${plan.lavaInside[0].y}, ${plan.lavaInside[0].z}) after its sources were stopped`);
    }
    const inside = inBox(feetCell(bot), plan.interior);
    // The thinning from range (5y): the cage phase from here on (the reflexes' flight from a group and
    // the shield beside; the rest is fendOff's), not when the bot is in the room already.
    if (!inside && thinWanted > 0 && carriesBow(bot) && arrowsCarried(bot) >= THIN_ARROWS_MIN) {
      setCagePhase(bot, "build", plan.interior);
      thinned = await thinFromRange(ctx, spawner, thinWanted, fend);
      note(`thinned from range: ${thinned.killed} of ${thinned.seen} blazes about the spawner killed with ${thinned.arrows} arrows in ${thinned.seconds} s, ${thinned.from} off its middle, from ${thinned.spot} (${thinned.stoppedBecause})`);
    } else if (!inside && thinWanted > 0 && holdsBowAndArrows(bot) && arrowsCarried(bot) >= THIN_ARROWS_MIN) {
      // 6h: the bow kept for the End (bowLock.ts): no thinning from range, said why.
      const held = bowHeldBack(bot, "the cage's thinning from range");
      if (held) note(`no thinning from range: ${held}`);
    }
    // Into the room: the stand nearest the way in. From further than a few steps (or with its floor not
    // in sight yet) the body's own way to the spawner first, the reflexes as ever on it; the cage phase
    // from within the spawner's 16 (the reflexes' flight and the shield beside, the rest fendOff's).
    let cameFrom: Vec3 | undefined;
    if (!inBox(feetCell(bot), plan.interior)) {
      let entry = nearestStand(plan, liveWorld(bot), bot.entity.position, true);
      const far = !entry || Math.hypot(entry.x + 0.5 - bot.entity.position.x, entry.z + 0.5 - bot.entity.position.z) > NEAR_ENOUGH || Math.abs(entry.y - bot.entity.position.y) > 3;
      if (far) {
        // Within the spawner's 16 (its blazes about) the cage phase from here on: the last of the way in
        // is the cage's (the first arena run: its call cut 3 s in by defend at a blaze, 11 off the spawner).
        // After a thinning that shot or walked (it may have walked out of the 16 to shoot), the way back in is the cage's
        // too (the first server test of it: the phase dropped for the walk back, defend took a blaze 2.8 off and cut the call).
        const thinnedHere = !!thinned && !/^no (blaze|spot)/.test(thinned.stoppedBecause);
        const near = thinnedHere || bot.entity.position.distanceTo(new Vec3(spawner.x + 0.5, spawner.y + 0.5, spawner.z + 0.5)) <= SPAWNER_PHASE;
        if (near) setCagePhase(bot, "build", plan.interior);
        else setCagePhase(bot, null);
        try {
          if (near) {
            // A short way: walked with the owner's rules on it (a mob at hand stops the walk and is fought).
            const target = entry ?? spawner;
            const goal = entry ? new goals.GoalBlock(entry.x, entry.y, entry.z) : new goals.GoalNear(spawner.x, spawner.y, spawner.z, 3);
            // 24c (cageWayKnobs.emergency): the emergency on it too (wayIn).
            if (!(await walkFending(ctx, goal, 40000, `to the spawner's room at (${target.x}, ${target.y}, ${target.z})`, wayIn, (u) => u))) await goToRoom(ctx, entry, spawner, wayIn);
          } else await goToRoom(ctx, entry, spawner);
        } catch (error) {
          if (error instanceof ActionError && error.code === "aborted") throw error;
          return { ...result({ stoppedBecause: "could not get near" }), ready: false, spawner, height: plan.height, why: `no way to the spawner: ${error instanceof Error ? error.message : String(error)}` };
        }
        plan = (await choose(bot.entity.position.clone())).plan;
        entry = nearestStand(plan, liveWorld(bot), bot.entity.position, true);
      }
      cameFrom = bot.entity.position.clone();
      setCagePhase(bot, "build", plan.interior);
      let walkedIn = false;
      // 24c2 (cageWayUpKnobs.first): within the spawner's 16, the first stand's walk far round (z24d: some 40 blocks by the
      // fortress's own way under four blazes, from beside the room's wall): onto the spawner's floor first where the bot stands
      // (10b's way up), the way in's emergency on it; then its stands on foot. Not up: the stand walks as before.
      if (entry && cageWayUpKnobs.first && !standsOnFortress(bot) && bot.entity.position.distanceTo(new Vec3(spawner.x + 0.5, spawner.y + 0.5, spawner.z + 0.5)) <= SPAWNER_PHASE) {
        const p = bot.entity.position;
        const straight = Math.hypot(entry.x + 0.5 - p.x, entry.y - p.y, entry.z + 0.5 - p.z);
        const { way, nodes, ms } = await standWay(ctx, entry, straight);
        const round = `the way to the room's stand at (${entry.x}, ${entry.y}, ${entry.z}) on foot ${way === null ? "not known" : way === "none" ? `over ${Math.round(wayBound(straight))} blocks` : `${Math.round(way)} blocks`}, ${straight.toFixed(1)} straight`;
        traceCage(bot, `${round} (${nodes} nodes in ${ms} ms)`);
        if (upFirst({ knob: cageWayUpKnobs.first, near: true, onFortress: false, way, straight })) {
          try {
            const onto = await upOnto(ctx, spawner, plan.interior.y0, wayIn, 45000);
            note(`${round}: onto the spawner's floor first, at (${onto.at.x}, ${onto.at.y}, ${onto.at.z}) (${onto.rose >= 0 ? `${onto.rose} up` : `${-onto.rose} down`}, ${onto.seconds} s)`);
            plan = (await choose(bot.entity.position.clone())).plan;
            cameFrom = bot.entity.position.clone();
            entry = nearestStand(plan, liveWorld(bot), bot.entity.position, true);
            for (const [i, s] of (entry ? [entry, ...standsByDistance(plan, liveWorld(bot), bot.entity.position, true).filter((x) => key(x) !== key(entry!))] : []).slice(0, 4).entries()) {
              if (await walkTo(ctx, s, i === 0 ? 20000 : 6000, wayIn)) {
                walkedIn = true;
                break;
              }
            }
          } catch (error) {
            if (error instanceof ActionError && error.code === "aborted") throw error;
            note(`${round}: onto the spawner's floor first: ${error instanceof Error ? error.message.slice(0, 160) : String(error)}`);
          }
        }
      }
      // 8x review: the next stands when the nearest cannot be reached on foot (an emergency's walls kept in the room when the
      // bot left for food: the stand beyond them is the nearest from outside, the one inside the opening is not; the
      // server test's way back in, "could not get in" at 0.1 s), up to four.
      for (const [i, stand] of (!walkedIn && entry ? [entry, ...standsByDistance(plan, liveWorld(bot), bot.entity.position, true).filter((s) => key(s) !== key(entry!))] : []).slice(0, 4).entries()) {
        if (await walkTo(ctx, stand, i === 0 ? 20000 : 6000, wayIn)) {
          walkedIn = true;
          break;
        }
      }
      if (!walkedIn) {
        // 10b (z9x-s6 at 246.8 min: in a hole of its own in the throne's brick pillar, 3 under its top, "could not get in"
        // after 79 s; the model then walked about the spawner among 10 blazes): onto the spawner's floor as onto any part of
        // the fortress (fortressAccess.ts: up beside it, up through it, or down; the body's walk, digging where no way leads),
        // then its stands on foot again.
        try {
          const onto = await ontoFortress(ctx, spawner, plan.interior.y0, { radius: PLATFORM_NEAR, timeoutMs: 45000 });
          note(`onto the spawner's floor at (${onto.at.x}, ${onto.at.y}, ${onto.at.z}) (${onto.rose >= 0 ? `${onto.rose} up` : `${-onto.rose} down`}, ${onto.seconds} s)`);
          plan = (await choose(bot.entity.position.clone())).plan;
          cameFrom = bot.entity.position.clone();
          const stand = nearestStand(plan, liveWorld(bot), bot.entity.position, true);
          for (const [i, s] of (stand ? [stand, ...standsByDistance(plan, liveWorld(bot), bot.entity.position, true).filter((x) => key(x) !== key(stand))] : []).slice(0, 4).entries()) {
            if (await walkTo(ctx, s, i === 0 ? 20000 : 6000, wayIn)) {
              walkedIn = true;
              break;
            }
          }
        } catch (error) {
          if (error instanceof ActionError && error.code === "aborted") throw error;
          note(`onto the spawner's floor: ${error instanceof Error ? error.message.slice(0, 160) : String(error)}`);
        }
      }
      if (!walkedIn) {
        return { ...result({ stoppedBecause: "could not get in" }), ready: false, spawner, height: plan.height, why: "no way in to the spawner's floor, on foot nor by building up or digging to it from here" };
      }
    }
    // Planned again from inside, where the whole room is in sight.
    let choice = await choose(cameFrom);
    plan = choice.plan;
    // 9x: the room made safe at the call, dry still (a still source the way in woke would pour into it).
    if (lavaAtCall) {
      const back = plan.lavaInside[0] ?? lavaIn(lavaLookupOf(bot), plan.interior)[0];
      if (back) return refuse(`lava inside the spawner's room at (${back.x}, ${back.y}, ${back.z}) again after its sources were stopped`);
    }
    const planLine = (c: CageChoice): string => {
      const middle = c.plan.split ? `; a middle wall at ${c.plan.split.axis} ${c.plan.split.at} (${c.split?.blocks ?? 0} blocks), its opening at (${key(c.plan.split.opening)})` : `; no middle wall${c.split?.why ? ` (${c.split.why})` : ""}`;
      return `a room ${c.plan.height} high (${c.heights.map((h) => `${h.height}: ${h.blocks} blocks${h.stuck ? `, ${h.stuck} not closable` : ""}`).join("; ")}; ${cageBlocksCarried(bot)} carried)${middle}`;
    };
    note(`planned ${planLine(choice)}`);
    // 21a (cageThroughKnobs.through): the build through from here, armoured (the reflexes' flight and shield stand back).
    setCagePhase(bot, "build", plan.interior, throughWanted(bot));
    /** Between clearRoom's digs as between the build's blocks: a real emergency first, then the mobs at hand (fendOff). */
    const between = (what: string) => async (): Promise<boolean> => {
      const why = emergencyNow();
      if (why) {
        emergencies++;
        const done = await emergency(ctx, plan, weapon, last, { building: true });
        if (done.startsWith("no stand")) emergencyQuietUntil = Date.now() + EMERGENCY_AGAIN_MS;
        note(`emergency while ${what} at ${why}: ${done}`);
      }
      let fought = false;
      for (let i = 0; i < 4 && (await fend.fend()); i++) {
        fought = true;
        await sleep(ctx, 20);
      }
      return !!why || fought;
    };
    // 8x: blocks of its own in the room's air (an emergency's walls kept when the bot left for food from that corner) dug
    // out before the build: they wall off the stands by the opening it left by (the server test: "walk failed" at every try
    // to close it, the cage left open). As the farming's start does (clearRoom).
    if (inBox(feetCell(bot), plan.interior)) {
      // 13l: the air of the room as high as wanted (a room planned 2 high from inside the walls left the block over the head
      // of a 3-high emergency, which then hid a cell of the 3-high room's wall from every stand: "3: 30 blocks, 1 not closable").
      const air: CagePlan = plan.height >= want ? plan : { ...plan, interior: interiorOf(spawner, want) };
      const cleared = await clearRoom(ctx, air, async () => void (await between("clearing the room")()));
      if (cleared) {
        note(`${cleared} blocks of its own dug out of the room's air before the build`);
        // 13l (z11z-s3): planned again with them out. Its call began in the room's corner inside its own break-off walls, and
        // the plan from in there saw none of the room ("3: 7 blocks, 90 not closable; 2: 4 blocks, 79 not closable"; no stand
        // but its own, no opening for the middle wall); the build then stood 120 s in that corner among five blazes. With the
        // walls out the room closes 3 high from inside (blazeCage13l.itest.ts, docs/phases/13l.md).
        choice = await choose(cameFrom);
        plan = choice.plan;
        note(`planned again with them out: ${planLine(choice)}`);
        setCagePhase(bot, "build", plan.interior, throughWanted(bot));
      }
    }
    const heights = choice.heights.map((h) => ({ height: h.height, blocks: h.blocks, stuck: h.stuck }));
    const need = plan.cells.filter((c) => closing(c) && liveWorld(bot).open(c.pos)).length;
    if (cageBlocksCarried(bot) < need) {
      return { ...result({ stoppedBecause: "too few blocks" }), ready: false, spawner, height: plan.height, why: `the cage takes ${need} blocks and ${cageBlocksCarried(bot)} are carried (cobblestone or netherrack: mc.collect("netherrack", ${need + 8 - cageBlocksCarried(bot)}) away from the spawner first)` };
    }
    const alreadyClosed = shellOf(plan.interior).length - plan.cells.length;

    // The build: the roof first, then the walls and the gaps, the entrance last; the mobs near first.
    const world = liveWorld(bot);
    const sight: SightTest = (eye, support, face) => "sight" in faceSight(bot.world, new Vec3(eye.x, eye.y, eye.z), new Vec3(support.x, support.y, support.z), new Vec3(face.x, face.y, face.z));
    const skip = new Set<string>();
    const tries = new Map<string, number>();
    let buildUntil = Math.min(Date.now() + cageTimes.buildMs, t0 + CALL_MS);
    let passes = 0;
    // 5y: one go at the block on the spawner (5w's n3-cage run under the rock: refused, "basalt above
    // the head", and tried again in a loop with no wait until the server dropped the bot).
    let liftRefused = false;
    let fends = 0;
    let lastPlacedAt = Date.now();
    const lastOutcome = new Map<string, "placed" | "blocked" | "failed">();
    // 9r: the middle wall after the room is closed (buildMiddleWall, below): its cells take the stands in its plane, the
    // spawner's top among them, which the walls over the entrance and the slits are placed from (cagePlan.ts simulate).
    const closingPlan: CagePlan = plan.split ? { ...plan, cells: plan.cells.filter((c) => c.role !== "middle") } : plan;
    // 25f2: the build's own stop for food (cageBuildFoodStop), when it came; an emergency of the build ended with its walls
    // kept (at the reserve: its own exit's rule), the leave from there.
    let buildFood: string | null = null;
    let buildWalled = false;
    // 18k (cageEndKnobs.buildOn, the owner's word): the build's time up with the room open: healed first, then on.
    let buildOns = 0;
    const buildOn = async (): Promise<boolean> => {
      if (!cageEndKnobs.buildOn || t0 + CALL_MS - Date.now() < BUILD_ON_MIN_MS || !cageBlock(bot)) return false;
      const open = closingPlan.cells.filter((c) => closing(c) && world.open(c.pos)).length;
      if (!open) return false;
      buildOns++;
      let healed = "";
      if (bot.health < HEALED || onFire(bot.entity)) {
        emergencies++;
        const done = await emergency(ctx, plan, weapon, last, { building: true });
        if (done.startsWith("no stand")) emergencyQuietUntil = Date.now() + EMERGENCY_AGAIN_MS;
        healed = `; healed first: ${done}`;
      }
      buildUntil = Math.min(Date.now() + cageTimes.buildMs, t0 + CALL_MS);
      note(`the build's time up with ${open} cells open: built on (${buildOns})${healed}`);
      return true;
    };
    for (;;) {
      if (Date.now() >= buildUntil && !(await buildOn())) break;
      // Every pass yields to the network (defect 1 of 5w's review: a pass with nothing awaited for real
      // starved the keepalive, 31 s of loop lag, the bot kicked).
      await sleep(ctx, 0);
      throwIfAborted(ctx);
      // 21a: the build through while armoured (a piece broken: the line's build from here). 27a (cageTowardBlazeKnobs.salvo): the
      // build's own passes, no shield beside its walks (cagePhase.ts salvoWalk).
      setCagePhase(bot, "build", plan.interior, throughWanted(bot), cageTowardBlazeKnobs.salvo && cageTowardBlazeKnobs.walk);
      // A real emergency while it builds too (blazes there already): walled in, healed, the walls dug back.
      const why = emergencyNow();
      if (why) {
        emergencies++;
        const what = await emergency(ctx, plan, weapon, last, { building: true });
        if (what.startsWith("no stand")) emergencyQuietUntil = Date.now() + EMERGENCY_AGAIN_MS;
        note(`emergency while building at ${why}: ${what}`);
        buildWalled = what.endsWith("out from here)");
        continue;
      }
      // 25f2 (cageBuildFoodKnobs): the meals down to 8x's reserve with rods still to get: the build is left (after a due
      // emergency, which heals with them), as the farm is.
      buildFood = cageBuildFoodStop({ meals: mealsCarried(bot), rods: inventoryCount(bot, "blaze_rod"), rodsWanted, ...cageReserveOf(bot) });
      if (buildFood) break;
      // 18k (cageEndKnobs.slitEmergency): the fires' round ended for an emergency due meanwhile (it comes at the next pass's top).
      firesOut += await putOutFires(ctx, plan, () => cageEndKnobs.slitEmergency && emergencyNow() !== null);
      // The owner's standing rules first: one mob that strikes at hand fought with the shield, a blaze
      // or a plain mob within reach struck, the shield up to a shot (the flight from a group is the
      // reflexes'); the blocks between.
      const fought = await buildFend.fend();
      if (fought) {
        if (++fends <= 6 && !/within reach|shield up/.test(fought)) note(`fended off: ${fought}`);
        await sleep(ctx, 20);
        continue;
      }
      // Two or more blazes in the room (or one, hurt): the room cleared first, the sword at them as when
      // farming (the first arena runs: placing on among three or four, burning, 20 to 0 in 14 s). 9r: with the middle wall
      // standing whole, the bot's own half (those beyond it reach it only by the opening).
      const inRoomAll = foesOf(bot, plan);
      const inRoomNow = plan.split && middleOpen(bot, plan)?.length === 0 ? withBot(bot, plan, inRoomAll) : inRoomAll;
      // 21a (cageThroughKnobs.through): not while the build goes through (but the room's mobs with the bot: cageThroughKnobs.clear).
      if (!throughNow() && (inRoomNow.length >= 2 || (inRoomNow.length === 1 && bot.health < 14))) {
        const nearest = inRoomNow.sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position))[0];
        const stand = nearestStand(plan, world, nearest.position, true);
        if (stand) await walkTo(ctx, stand, 1500);
        await shieldWhileShot(ctx, 300);
        await sleep(ctx, 30);
        continue;
      }
      // Hurt and nothing at hand: a meal (the health comes back from a full bar).
      if (bot.health <= EAT_BETWEEN_AT && bot.food < 20 && chooseFood(bot)) {
        await eat(ctx, stewFirst(bot)).catch((error: unknown) => {
          if (error instanceof ActionError && error.code === "aborted") throw error;
        });
      }
      // A room higher than 3: on to the block on the spawner, for the eyes above the walls' top.
      if (!liftRefused && liftWanted(plan, world, sight)) {
        const up = await liftUp(ctx, plan);
        note(`up onto the spawner and a block on it: ${up}`);
        if (up !== "up") liftRefused = true;
        continue;
      }
      let step = nextStep(closingPlan, world, sight, feetCell(bot), skip);
      // 5y: the cells given up on only because a mob is in them (a blaze hovering in a wall's cell outside: the server
      // test under fire, 36 tries in 11 s, then "not closed"): waited out up to 45 s from the last block placed, the mob
      // struck within reach or shot with the bow, and tried again.
      const blockedOnly = skip.size > 0 && [...skip].every((k) => lastOutcome.get(k) === "blocked");
      if (!step && skip.size && (passes < 2 || (blockedOnly && Date.now() - lastPlacedAt < BLOCKED_WAIT_MS))) {
        // A second go at the cells given up on (a mob that stood in one is gone, a block since gives a face).
        passes++;
        if (passes <= 2) note(`again at ${skip.size} cells given up on`);
        else if (passes === 3) note(`waiting out the mobs in ${skip.size} cells (at most ${BLOCKED_WAIT_MS / 1000} s from the last block)`);
        // 10k: the mobs waited out of the cells is a wait of its own (standstill.ts).
        if (blockedOnly) await waitingOnPurpose(bot, "the cage's cells waited free of mobs", () => clearCells(ctx, [...skip], weapon, last, struck));
        skip.clear();
        tries.clear();
        step = nextStep(closingPlan, world, sight, feetCell(bot), skip);
      }
      // The block on the spawner as a last resort only for a room 4 high and with the room clear (the
      // second arena run: up on the spawner of the near room, 3 clear under the rock, among blazes).
      if (!step && !liftRefused && plan.height >= 4 && foesOf(bot, plan).length === 0 && liftWanted(plan, world)) {
        const up = await liftUp(ctx, plan);
        note(`up onto the spawner and a block on it: ${up}`);
        if (up !== "up") liftRefused = true;
        continue;
      }
      if (!step) break;
      if (!cageBlock(bot)) break;
      // 21a: a step of the build through is cut when the health falls under the mark: the emergency next.
      const stepped = await throughStep(ctx, (sub) => placeStep(sub, step, weapon, last, buildFend));
      if (stepped === "cut") continue;
      const outcome = stepped;
      const k = key(step.cell.pos);
      lastOutcome.set(k, outcome);
      if (outcome === "placed") {
        lastPlacedAt = Date.now();
        placed++;
        placedCells.push(step.cell.pos);
        if (step.jump) jumps++;
      } else {
        if (outcome === "failed") failedPlacements++;
        else blocked++;
        const n = (tries.get(k) ?? 0) + (outcome === "failed" ? 1 : 0.25);
        tries.set(k, n);
        if (n >= 3) {
          skip.add(k);
          if (passes < 2) note(`gave up for now on the ${step.cell.role} at (${k}) (${outcome})`);
        }
        if (outcome === "blocked") await sleep(ctx, 150);
      }
      await sleep(ctx, 20);
    }
    // The block on the spawner and the step beside it dug back (a room 3 high or more): the spawner's room.
    for (const role of ["step", "lift"] as const) {
      const helper = plan.cells.find((c) => c.role === role);
      if (!helper || !world.full(helper.pos)) continue;
      // 9r: the block on the spawner (or a step) in the middle wall's plane is the wall's own.
      if (inMiddleWall(plan, helper.pos)) continue;
      const floor = nearestStand(plan, world, { x: helper.pos.x + 0.5, y: plan.interior.y0, z: helper.pos.z + 0.5 });
      if (feetCell(bot).y > plan.interior.y0 && floor) await walkTo(ctx, floor, 3000);
      const block = bot.blockAt(new Vec3(helper.pos.x, helper.pos.y, helper.pos.z));
      if (block && fullCube(block)) note(`the ${role === "lift" ? "block on the spawner" : "step beside it"} ${(await digBack(ctx, block)) ? "dug back" : "left (not dug)"}`);
    }
    // 5y: the slits beside the fence posts of the walls' top row (5w's open item 3): a cap over each,
    // else the fence dug and a full block put in its cell.
    // 18k (cageEndKnobs.slitEmergency): a real emergency between the slits' steps too (the build's own rule).
    const slitEmergency = async (): Promise<boolean> => {
      if (!cageEndKnobs.slitEmergency) return false;
      const why = emergencyNow();
      if (!why) return false;
      emergencies++;
      const done = await emergency(ctx, plan, weapon, last, { building: true });
      if (done.startsWith("no stand")) emergencyQuietUntil = Date.now() + EMERGENCY_AGAIN_MS;
      note(`emergency while closing the slits at ${why}: ${done}`);
      return true;
    };
    // 25f2: no more building after the build's stop for food.
    const slits = buildFood ? { capped: 0, swapped: 0, open: 0 } : await closeSlits(ctx, plan, world, sight, weapon, last, fend, note, slitEmergency);
    // 21a: the build through ends with the closing: the leave of a room not closed as before (the reflexes' flight and shield).
    setCagePhase(bot, "build", plan.interior);
    const closure = roomClosed(plan.interior, (p) => closedNow(bot, p));
    const middleBuilt = middleWallNow(bot, plan);
    const built: NonNullable<BlazeCageResult["built"]> = { placed: placed + slits.capped + slits.swapped, alreadyClosed, seconds: Math.round((Date.now() - t0) / 100) / 10, jumps, failed: failedPlacements, blocked, closed: closure.closed, ...(closure.leak ? { open: closure.leak } : {}), slits, ...(middleBuilt ? { middle: middleBuilt } : {}) };
    note(`built: ${built.placed} placed in ${built.seconds} s, ${closure.closed ? "closed" : "not closed"}${slits.capped || slits.swapped || slits.open ? ` (the top row's fence slits: ${slits.capped} capped, ${slits.swapped} fences swapped for a block, ${slits.open} open)` : ""}${middleBuilt && !middleBuilt.open ? ", the middle wall whole" : ""}, ${killed} killed meanwhile, health ${bot.health.toFixed(1)}, lowest ${tally.lowest.toFixed(1)}`);
    // 25f2 (cageBuildFoodKnobs): the build stopped for food: out of the cage as the farm's stop for food leaves (8x: through the
    // wall, from an emergency's walls kept where it ended at the reserve; 18k: a due emergency first, walled in where it can
    // leave from), the cage remembered for the way back to the rest of the rods, the stop's next words.
    if (buildFood) {
      let left: { left: boolean; text: string; out?: V3 } | undefined;
      if (inBox(feetCell(bot), plan.interior)) {
        let kept = buildWalled;
        const due = kept || !cageEndKnobs.healBeforeLeave ? null : emergencyNow();
        if (due) {
          emergencies++;
          const what = await emergency(ctx, plan, weapon, last, { leaving: true, building: true, leavingWhy: "the build stopped for food" });
          if (what.startsWith("no stand")) emergencyQuietUntil = Date.now() + EMERGENCY_AGAIN_MS;
          note(`the build stopped for food, an emergency before leaving at ${due}: ${what}`);
          kept = what.endsWith("out from here)");
        }
        left = await leaveCage(ctx, plan, kept);
        note(left.text);
      }
      ctx.report?.({ type: "cage", position: spawner, dimension: normalizeDimension(bot.game?.dimension), rods: inventoryCount(bot, "blaze_rod"), wanted: rodsWanted, meals: mealsCarried(bot), entry: left?.out ?? null });
      const next = cageFoodNext({ rods: inventoryCount(bot, "blaze_rod"), rodsWanted, meals: mealsCarried(bot), spawner, out: left ? left.left : true, mushrooms: mushroomPairs(bot), reserve: cageReserveOf(bot).reserve, ahead: foodAheadNow(bot) });
      const why = `the build stopped for food (${buildFood})${left ? `; ${left.text}` : ""}`;
      // The reason first (program.ts: a long build's log would cut it off the model's preview).
      return Object.assign({ ready: false, stoppedBecause: buildFood, why, next, ...(left ? { left: left.text } : {}) }, result({ stoppedBecause: buildFood, killed, emergencies, firesOut }), { ready: false, spawner, height: plan.height, heights, built, why, next, ...(left ? { left: left.text } : {}) });
    }
    if (!closure.closed) {
      const leftOpen = plan.cells.filter((c) => closing(c) && world.open(c.pos)).map((c) => `(${c.pos.x}, ${c.pos.y}, ${c.pos.z})${occupant(bot, c.pos) ? ` (${occupant(bot, c.pos)?.name} in it)` : ""}`);
      // 8x review (the owner's rule: never closed with a cell open): the bot does not stay in an open cage among its
      // spawner's blazes; out by the way the leave for food takes (through an open cell when there is one), said.
      let out = "";
      if (inBox(feetCell(bot), plan.interior)) {
        // 18k (cageEndKnobs.healBeforeLeave): due by the emergency's rule now (low, or the health falling fast: burning among
        // the blazes), walled in where it can leave from and healed first (9r's `leaving`), out from there.
        const due = cageEndKnobs.healBeforeLeave ? emergencyNow() : null;
        let kept = false;
        if (due) {
          emergencies++;
          const what = await emergency(ctx, plan, weapon, last, { leaving: true, building: true, leavingWhy: "the room not closed" });
          if (what.startsWith("no stand")) emergencyQuietUntil = Date.now() + EMERGENCY_AGAIN_MS;
          note(`not closed, an emergency before leaving at ${due}: ${what}`);
          kept = what.endsWith("out from here)");
        }
        const left = await leaveCage(ctx, plan, kept);
        note(left.text);
        out = left.left ? `; ${left.text}` : `; still in the open room (${left.text})`;
      }
      const why = `the cage could not be closed from inside: ${leftOpen.length} cells left open (${leftOpen.slice(0, 6).join(", ")})${cageBlock(bot) ? "" : "; out of blocks"}${liftRefused ? "; no stand on the spawner (no room over the head)" : ""}${out}`;
      // The reason first (a long build's log would cut it off the model's preview: program.ts).
      return Object.assign({ ready: false, stoppedBecause: "not closed", why }, result({ stoppedBecause: "not closed", killed, emergencies, firesOut }), { ready: false, spawner, height: plan.height, heights, built, why });
    }

    // Farming: the shield down, the sword at every blaze in the room; the reflexes stand back.
    phase = "farm";
    setCagePhase(bot, "farm", plan.interior);
    // 10k: the farming inside the closed cage waits for the spawns: a wait of its own (standstill.ts), only while inside it.
    endFarmWait = beginWait(bot, "the blaze cage's farming (the spawns waited for)", () => {
      const c = cagePhase(bot);
      return !!c && c.phase === "farm" && insideCage(bot, c);
    });
    endGuard(bot);
    if (bot.usingHeldItem) bot.deactivateItem();
    // The room's air back: blocks of the bot's own left inside it (an emergency's walls a cut call left).
    const cleared = await clearRoom(ctx, plan);
    if (cleared) note(`${cleared} blocks of its own dug out of the room's air`);
    /** 8x: an emergency ended at the reserve with its walls kept: the leave goes from there. */
    let walledIn = false;
    /** The farm's emergency hook (the middle wall's build, 13l's dig in the roof): a real emergency, walled in and healed. */
    const farmEmergency = (what: string) => async (): Promise<boolean> => {
      const why = emergencyNow();
      if (!why) return false;
      emergencies++;
      const done = await emergency(ctx, plan, weapon, last);
      if (done.startsWith("no stand")) emergencyQuietUntil = Date.now() + EMERGENCY_AGAIN_MS;
      note(`emergency while ${what} at ${why}: ${done}`);
      if (done.endsWith("out from here)")) walledIn = true;
      return true;
    };
    // 13l (z11z-s3: "no middle wall (55 blocks with it, 28 to spare)"; the owner's cage is a closed room with its middle wall):
    // the wall left out for the blocks alone, its blocks dug out of the room's own rock roof from inside the closed room
    // (rockRoofCells: each a pocket of one cell, the room stays closed), then the room planned with its wall. Not before the
    // build: the drill's gather round the open room took the bot onto the throne's stair among the blazes (cut by out_of_fire
    // four times, walled in there by break_off, then "could not get in"; docs/phases/13l.md).
    if (!plan.split && choice.split?.wanted) {
      const withWall = (await chooseCageAsync(lookupOf(bot), spawner, cameFrom, { height: plan.height, split: true })).plan;
      const split = withWall.split;
      if (split && withWall.height === plan.height) {
        const wallOpen = split.wall.filter((p) => world.open(p) && !world.full(p)).length;
        const short = rockWanted(wallOpen, cageBlocksCarried(bot));
        if (short > 0) {
          const from = cageBlocksCarried(bot);
          const rock = await digRock(ctx, withWall, short, weapon, last, struck, farmEmergency("digging the roof's rock for the middle wall"), Math.min(t0 + CALL_MS, Date.now() + ROCK_MS));
          note(`the middle wall's ${wallOpen} blocks: ${from} carried, ${EMERGENCY_RESERVE} kept for the emergency; ${rock.dug} dug out of the roof's rock in ${rock.seconds} s (${rock.why}); ${cageBlocksCarried(bot)} carried`);
        }
        if (cageBlocksCarried(bot) - EMERGENCY_RESERVE >= wallOpen) plan = withWall;
      }
    }
    // 9r, the owner: the wall through the middle, from inside the closed cage (its rule: melee, no shield), the blazes near
    // fought first, the blocks placed when nothing is near; a real emergency as while farming.
    if (plan.split && middleOpen(bot, plan)?.length) {
      const middle = await buildMiddleWall(ctx, plan, world, sight, weapon, last, struck, farmEmergency("building the middle wall"), () => Math.min(t0 + CALL_MS, Date.now() + MIDDLE_MS));
      placed += middle.placed;
      built.placed += middle.placed;
      built.middle = middleWallNow(bot, plan);
      note(`the middle wall: ${middle.placed} placed in ${middle.seconds} s, ${built.middle?.open ? `${built.middle.open} cells open (${middle.why})` : "whole"}, ${killed} killed meanwhile, health ${bot.health.toFixed(1)}`);
    }
    const shell = closedShell(bot, plan);
    let lastBreachCheck = Date.now();
    const farmUntil = Math.min(Date.now() + minutes * 60000, t0 + CALL_MS);
    let stoppedBecause = "time";
    let lastTally = Date.now();
    let lastInside = Date.now();
    let killedAtTally = killed;
    /** 9r: the middle wall's cells placed while farming, and the tries at each. */
    let middleMended = 0;
    const middleTries = new Map<string, number>();
    /** 9r: the bot's walks through the middle wall's opening (its side changed). */
    let crossings = 0;
    let lastSide = sideOfBot(bot, plan);
    while (true) {
      await sleep(ctx, 0);
      throwIfAborted(ctx);
      // Every 30 s a line: the blazes in the room, those outside it the spawner counts (within 4 of it,
      // through the walls: 6 of them stop it), the kills and the rods.
      if (blazesOf(bot, plan).length) lastInside = Date.now();
      const sideNow = sideOfBot(bot, plan);
      if (sideNow !== 0 && lastSide !== 0 && sideNow !== lastSide) crossings++;
      if (sideNow !== 0) lastSide = sideNow;
      if (Date.now() - lastTally >= 30000) {
        lastTally = Date.now();
        const outsideCounted = Object.values(bot.entities).filter((e) => e.name === "blaze" && e.position && !isDead(bot, e) && !inRoom(plan, e.position) && Math.abs(e.position.x - (spawner.x + 0.5)) < 4.8 && Math.abs(e.position.z - (spawner.z + 0.5)) < 4.8 && e.position.y > spawner.y - 5.8 && e.position.y < spawner.y + 5).length;
        const halves = plan.split ? ` (${withBot(bot, plan, blazesOf(bot, plan)).length} with the bot, ${crossings} walks through the middle wall)` : "";
        note(`farming: ${killed - killedAtTally} killed in 30 s, ${inventoryCount(bot, "blaze_rod")} rods, health ${bot.health.toFixed(1)}, food ${bot.food}; ${blazesOf(bot, plan).length} blazes inside${halves}, ${outsideCounted} outside within the spawner's count, none inside for ${Math.round((Date.now() - lastInside) / 1000)} s`);
        killedAtTally = killed;
      }
      if (inventoryCount(bot, "blaze_rod") >= rodsWanted) {
        stoppedBecause = "rods";
        break;
      }
      if (Date.now() >= farmUntil) break;
      const sword = chooseWeapon(bot);
      if (!sword) {
        stoppedBecause = "no sword left";
        break;
      }
      // A real emergency (5y: by the health's fall): walled in a corner, healed, the inner wall taken down again.
      const why = emergencyNow();
      if (why) {
        if (!chooseFood(bot) && bot.food < 18) {
          stoppedBecause = "no food left at low health";
          break;
        }
        emergencies++;
        const what = await emergency(ctx, plan, sword, last);
        if (what.startsWith("no stand")) emergencyQuietUntil = Date.now() + EMERGENCY_AGAIN_MS;
        note(`emergency at ${why}: ${what}`);
        if (what.endsWith("out from here)")) walledIn = true;
        continue;
      }
      // 8x: the meals down to the reserve: the farming ends (the bot leaves the cage below), the rest kept for the way out
      // and back to the portal; after a due emergency, which heals with them.
      const foodStop = cageFoodStopNow(bot);
      if (foodStop) {
        stoppedBecause = foodStop;
        break;
      }
      firesOut += await putOutFires(ctx, plan);
      // The cage still closed: a cell opened (a ghast's blast) is placed again, or the farming ends.
      if (Date.now() - lastBreachCheck >= BREACH_CHECK_MS) {
        lastBreachCheck = Date.now();
        // 9r: a cell of the middle wall still open (a blaze stood in it while it was built), placed when nothing is at hand
        // and the blocks reach (3 tries a cell).
        const gap = middleOpen(bot, plan)?.find((p) => (middleTries.get(key(p)) ?? 0) < 3);
        if (gap && cageBlocksCarried(bot) > EMERGENCY_RESERVE && !foesOf(bot, plan).some((b) => entityInReach(bot, b).ok)) {
          const s = nextStep({ ...plan, cells: [{ pos: gap, role: "middle" }] }, world, sight, feetCell(bot));
          const outcome = s ? await placeStep(ctx, s, sword, last, undefined, false) : "failed";
          if (outcome === "placed") middleMended++;
          else middleTries.set(key(gap), (middleTries.get(key(gap)) ?? 0) + 1);
        }
        const opened = shell.filter((p) => !closedNow(bot, p));
        if (opened.length) {
          let mendedNow = 0;
          for (const p of opened) {
            const s = nextStep({ ...plan, cells: [{ pos: p, role: "wall" }] }, world, sight, feetCell(bot));
            if (s && (await placeStep(ctx, s, sword, last)) === "placed") mendedNow++;
          }
          mended += mendedNow;
          note(`${opened.length} cells of the cage open, ${mendedNow} mended`);
          if (shell.some((p) => !closedNow(bot, p))) {
            stoppedBecause = "breached";
            break;
          }
        }
      }
      // 9r, the owner: the farming goes to the half with blazes and fights them there: the bot's own half's first (the
      // nearest), the other half's once its own is clear, through the opening.
      const blazes = foesOf(bot, plan).sort((a, b) => walkInRoom(bot.entity.position, a.position, plan.split) - walkInRoom(bot.entity.position, b.position, plan.split));
      const target = withBot(bot, plan, blazes)[0] ?? blazes[0];
      // Hurt, none within reach: a meal first, back to full health (so it seldom comes to the emergency).
      if (bot.health < FARM_FULL && bot.food < 20 && chooseFood(bot) && !blazes.some((b) => entityInReach(bot, b).ok)) {
        await eat(ctx, stewFirst(bot)).catch((error: unknown) => {
          if (error instanceof ActionError && error.code === "aborted") throw error;
        });
        await sleep(ctx, 50);
        continue;
      }
      if (target) {
        if (await strikeFoe(ctx, target, sword, last)) {
          struck.add(target.id);
        } else if (!entityInReach(bot, target).ok) {
          // Closer: the stand nearest it (9r: in its half; across the middle wall, the walk through the opening).
          const stand = nearestStand(plan, world, target.position, true);
          if (stand) await walkTo(ctx, stand, acrossTheWall(plan, bot, stand) ? CROSS_WALK_MS : 1500);
        }
        await sleep(ctx, 50);
        continue;
      }
      // No blaze inside: the rods lying in the room, then a meal when it is due.
      const rod = Object.values(bot.entities).find((e) => e.name === "item" && e.position && inRoom(plan, e.position) && (e as unknown as { getDroppedItem?: () => { name: string } | null }).getDroppedItem?.()?.name === "blaze_rod");
      if (rod) {
        const stand = nearestStand(plan, world, rod.position, true);
        if (stand) await walkTo(ctx, stand, acrossTheWall(plan, bot, stand) ? CROSS_WALK_MS : 2500);
        await sleep(ctx, 150);
        continue;
      }
      if ((bot.food < FARM_FOOD_KEEP || (bot.health < FARM_FULL && bot.food < 20)) && chooseFood(bot)) {
        await eat(ctx, stewFirst(bot)).catch((error: unknown) => {
          if (error instanceof ActionError && error.code === "aborted") throw error;
        });
        await sleep(ctx, 50);
        continue;
      }
      await sleep(ctx, 100);
    }

    // The rods still lying in the room picked up before it returns (5 s at most).
    const sweepUntil = Date.now() + 5000;
    while (stoppedBecause !== "rods" && !walledIn && Date.now() < sweepUntil) {
      const rod = Object.values(bot.entities).find((e) => e.name === "item" && e.position && inRoom(plan, e.position) && (e as unknown as { getDroppedItem?: () => { name: string } | null }).getDroppedItem?.()?.name === "blaze_rod");
      if (!rod) break;
      const stand = nearestStand(plan, world, rod.position, true);
      if (!stand || !(await walkTo(ctx, stand, acrossTheWall(plan, bot, stand) ? CROSS_WALK_MS : 2000))) break;
      await sleep(ctx, 200);
    }
    note(`farmed: ${stoppedBecause}, ${killed} blazes killed, ${inventoryCount(bot, "blaze_rod")} rods carried, ${emergencies} emergencies, lowest ${tally.lowest.toFixed(1)}${plan.split ? `; ${crossings} walks through the middle wall${middleMended ? `, ${middleMended} of its cells placed` : ""}` : ""}`);
    // 8x, the owner's word: out of the cage for food (no takedown: it stays for the way back in).
    let left: { left: boolean; text: string; out?: V3 } | undefined;
    if (stoppedBecause.startsWith("food: ")) {
      left = await leaveCage(ctx, plan, walledIn);
      note(left.text);
      // The owner: the cage remembered (memory keeps it as a place), the way back to the rest of the rods.
      ctx.report?.({ type: "cage", position: spawner, dimension: normalizeDimension(bot.game?.dimension), rods: inventoryCount(bot, "blaze_rod"), wanted: rodsWanted, meals: mealsCarried(bot), entry: left.out ?? null });
    }
    // 9r (z9q-s7 on a9ee15c: the 7th rod came at 166.85 min while an emergency's walls were dug back unhealed, and the call
    // returned at health 8.2 with 6 blazes inside; break_off's walls "cannot close; east a blaze in it, north a blaze in
    // it", dead 7 s later): the rods done with foes in the bot's room: not back to them. The owner (2026-11-24): healed (not
    // critical), out at once with no fight on, a blaze is soon killed anyway; hurt, first walled in and healed (to full, the
    // owner's full health in the cage), then out. Out as 8x leaves: through the cage's wall (beside the walls where it can),
    // a drop of up to 3, never onto lava or fire. "Healed" is the cage's own: HEALED, the emergency's mark.
    if (stoppedBecause === "rods" && !left) {
      const around = withBot(bot, plan, foesOf(bot, plan));
      // 18m: the emergency's own rule read with no foe with the bot (with foes 9r's mark, HEALED).
      const due = around.length ? null : emergencyNow();
      const way = rodsEndWay({ foes: around.length, health: bot.health, due: due !== null, leave: rodsEndKnobs.leave, takeDown: !!options.takeDown });
      if (around.length) {
        const at = `health ${bot.health.toFixed(1)}${onFire(bot.entity) ? ", burning" : ""}, ${around.length} ${around.length === 1 ? "foe" : "foes"} with the bot`;
        if (way === "walls") {
          emergencies++;
          const what = await emergency(ctx, plan, chooseWeapon(bot) ?? weapon, last, { leaving: true });
          note(`the rods done at ${at}: ${what}`);
          left = await leaveCage(ctx, plan, what.endsWith("out from here)"));
        } else {
          note(`the rods done at ${at}: healed, out at once`);
          left = await leaveCage(ctx, plan);
        }
        note(left.text);
      } else if (way !== "stay") {
        // 18m (rodsEndKnobs.leave, the owner's word): no foe with the bot at that moment: out at once all the same, not left in
        // the cage beside its spawner for the next blaze. The emergency first only when its rule is due now (low, or the
        // health falling fast), as 18k's leave of a room not closed: walled in where it can leave from, healed, out from there.
        let kept = walledIn;
        if (way === "walls" && due) {
          emergencies++;
          const what = await emergency(ctx, plan, chooseWeapon(bot) ?? weapon, last, { leaving: true });
          note(`the rods done at ${due}, no foe with the bot: ${what}`);
          kept = what.endsWith("out from here)");
        } else note(`the rods done at health ${bot.health.toFixed(1)}${onFire(bot.entity) ? ", burning" : ""}, no foe with the bot: out at once`);
        left = await leaveCage(ctx, plan, kept);
        note(left.text);
      }
    }
    let takenDown: number | undefined;
    if (options.takeDown) takenDown = await takeDown(ctx, plan);
    if (otherKilled.length) note(`killed in the room besides blazes: ${otherKilled.join(", ")}`);
    const next = left && stoppedBecause.startsWith("food: ") ? { next: cageFoodNext({ rods: inventoryCount(bot, "blaze_rod"), rodsWanted, meals: mealsCarried(bot), spawner, out: left.left, mushrooms: mushroomPairs(bot), reserve: cageReserveOf(bot).reserve, ahead: foodAheadNow(bot) }), left: left.text } : left ? { left: left.text } : {};
    const full = { ...result({ stoppedBecause, killed, emergencies, firesOut, mended }), spawner, height: plan.height, clear: clearHeight(bot, plan), heights, built, ...(takenDown !== undefined ? { takenDown } : {}), ...next };
    // 8x: the words first: a program's value over 4000 characters reaches the model as a preview of its start (program.ts),
    // and a long call's 40 log lines would cut the stop's reason and its next off.
    return Object.assign({ ready: full.ready, stoppedBecause, ...next }, full);
  } finally {
    // The cage phase only while a call runs: cleared however the call ends (returned, cut, thrown).
    setCagePhase(bot, null);
    endFarmWait?.();
    bot.removeListener("health", onHealth);
    bot.removeListener("entityDead", onDead);
    stopNavigation(bot);
  }
}

/** 9x: what the fill of the lava's sources did (BlazeCageResult.lava). */
export interface LavaMade {
  safe: boolean;
  /** The sources found feeding the room at the start. */
  sources: number;
  /** Blocks put into lava. */
  placed: number;
  seconds: number;
  text: string;
}

/** 9x: the lava's fill takes at most this long (the call's 570 s leave the build and the farm the rest). */
const LAVA_MS = 150000;
/** 9x: after the last block into lava, what lava is left round the room drains within this (the Nether's: a level a 0.5 s). */
const DRAIN_MS = 12000;
/** 9x: tries at one source (each from another stand) before it is given up on. */
const LAVA_TRIES = 3;
/** 9x: a fill from a pool's rim (or leaning out over it) not with a hostile this near (its blow knocks): fended off or waited for. */
const RIM_CLEAR = 5;

/** 9x: the cells as the lava's fill reads them: the place's shape (as the pathfinder and the lava rules read it), the lava's level. */
function lavaLookupOf(bot: Bot): LavaLookup {
  const seen = new Map<string, ReturnType<LavaLookup>>();
  return (p) => {
    const k = key(p);
    if (seen.has(k)) return seen.get(k) ?? null;
    const b = bot.blockAt(new Vec3(p.x, p.y, p.z));
    const info = b ? { name: b.name, level: b.name === "lava" ? Number((b.getProperties() as { level?: unknown }).level ?? 0) : null, full: fullCube(b) } : null;
    seen.set(k, info);
    return info;
  };
}

/** 9x: to a stand for the lava's fill: the body's way from further off, then the cage's walk to the cell's middle (no digging). */
async function toLavaStand(ctx: ActionContext, stand: V3, fend: Fender): Promise<boolean> {
  const { bot } = ctx;
  const p = bot.entity.position;
  if (Math.hypot(stand.x + 0.5 - p.x, stand.z + 0.5 - p.z) > NEAR_ENOUGH || Math.abs(stand.y - Math.floor(p.y + 0.2)) > 2) {
    try {
      await walkFending(ctx, new goals.GoalNear(stand.x, stand.y, stand.z, 1), 40000, `the way to (${stand.x}, ${stand.y}, ${stand.z}) to stop the lava from`, fend, (u) => u, (sub, msLeft) => goTo(sub, stand, { range: 1, timeoutMs: msLeft }));
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
    }
  }
  return walkTo(ctx, stand, 6000, fend);
}

/**
 * 9x: the spawner's room made safe from its lava, as a player does it: the sources that feed the lava in its air, walls and
 * roof (cageLava.ts lavaFeeds) each filled with a carried block, from a stand the bot can stand in that is not beside lava
 * (no lava at the body's height round it nor over its head; a pool's rim one lower allowed, placed sneaking there), whose
 * eyes see a face to place against (nextLavaFill), the cheapest walk first; the owner's standing rules between the blocks
 * (fendOff), the shield up to a shot, no fill from a rim with a hostile within 5. The world read again after each block
 * (a flow changes, a still source a block woke pours): until no lava is left in the room's air, walls and roof (the
 * flow left without a source drains), or it cannot be: lava traced from beyond FEED_MARGIN of the room, more than
 * SOURCES_MAX sources, too few blocks for them and the cage, no stand for any source left, LAVA_MS.
 */
async function makeRoomSafe(ctx: ActionContext, plan: CagePlan, fend: Fender, note: (line: string) => void, callEnd: number): Promise<LavaMade> {
  const { bot } = ctx;
  const t0 = Date.now();
  const until = Math.min(t0 + LAVA_MS, callEnd);
  const sight: SightTest = (eye, support, face) => "sight" in faceSight(bot.world, new Vec3(eye.x, eye.y, eye.z), new Vec3(support.x, support.y, support.z), new Vec3(face.x, face.y, face.z));
  const skipCells = new Set<string>();
  const skipStands = new Set<string>();
  const tries = new Map<string, number>();
  let placed = 0;
  let sources = -1;
  let lastFill = Date.now();
  let lines = 0;
  const seconds = (): number => Math.round((Date.now() - t0) / 100) / 10;
  const done = (safe: boolean, text: string): LavaMade => ({ safe, sources: Math.max(0, sources), placed, seconds: seconds(), text });
  while (Date.now() < until) {
    await sleep(ctx, 0);
    throwIfAborted(ctx);
    const lookup = lavaLookupOf(bot);
    const left = lavaWatched(lookup, plan.interior);
    if (!left.length) return done(true, `${placed} blocks into the lava's sources (${Math.max(0, sources)} feeding it) in ${seconds()} s, its air, walls and roof dry`);
    const feeds = lavaFeeds(lookup, plan.interior);
    if (sources < 0) sources = feeds.sources.length;
    if (feeds.beyond) return done(false, `its lava comes from further off (traced to (${feeds.beyond.x}, ${feeds.beyond.y}, ${feeds.beyond.z}), more than ${FEED_MARGIN} from the room): not stopped`);
    if (feeds.sources.length > SOURCES_MAX) return done(false, `too much lava: ${feeds.sources.length} sources feed the room (${SOURCES_MAX} at most)`);
    // The blocks: one a source, the cage's cells still open, the emergency's kept back.
    const wanted = new Set([...feeds.sources.map(key), ...plan.cells.filter((c) => closing(c) && liveWorld(bot).open(c.pos)).map((c) => key(c.pos))]);
    if (cageBlocksCarried(bot) < wanted.size + EMERGENCY_RESERVE) return done(false, `too few blocks: ${cageBlocksCarried(bot)} carried, its ${feeds.sources.length} lava sources and the cage take ${wanted.size} (${EMERGENCY_RESERVE} kept for the emergency)`);
    if (!feeds.sources.length) {
      if (Date.now() - lastFill > DRAIN_MS) return done(false, `${left.length} lava cells in and round the room did not drain in ${DRAIN_MS / 1000} s, fed by no source traced`);
      await sleep(ctx, 250);
      continue;
    }
    // The owner's standing rules first (fendOff): a mob at hand fought, the shield up to a shot.
    if (await fend.fend()) {
      await sleep(ctx, 20);
      continue;
    }
    const fill = nextLavaFill(lookup, sight, feeds.sources, feetCell(bot), skipCells, skipStands);
    if (!fill) {
      // A flow still settling after a block: a moment more.
      if (Date.now() - lastFill < 2000) {
        await sleep(ctx, 300);
        continue;
      }
      return done(false, `no stand to stop its lava from: of its ${feeds.sources.length} sources (${feeds.sources.slice(0, 4).map((c) => `(${key(c)})`).join(", ")}) none has a face to place against in sight from a stand within reach that is not beside lava (${placed} placed)`);
    }
    // Not over a pool's rim with a hostile near (a blow knocks the bot into the lava): fended off or waited for.
    if ((fill.rim || fill.lean) && nearbyEntities(bot, { kind: "hostile", maxDistance: RIM_CLEAR }).length) {
      await shieldWhileShot(ctx, 400);
      await sleep(ctx, 150);
      continue;
    }
    const item = cageBlock(bot);
    if (!item) return done(false, `out of blocks (${placed} placed)`);
    if (!(await toLavaStand(ctx, fill.stand, fend))) {
      skipStands.add(key(fill.stand));
      if (lines++ < 8) note(`the lava's fill: (${key(fill.stand)}) not reached on foot`);
      continue;
    }
    if (fill.rim || fill.lean) {
      // Sneaking: no step off the rim; the eyes the plan's (lower), once the server has the crouch (mineflayer's eyeHeight).
      bot.setControlState("sneak", true);
      await waitFor(ctx, () => ((bot.entity as unknown as { eyeHeight?: number }).eyeHeight ?? 1.62) < 1.4, 600, 25);
    }
    let why = "";
    try {
      await shieldWhileShot(ctx);
      forgetGuard(bot);
      if (bot.usingHeldItem) bot.deactivateItem();
      await place(ctx, item, new Vec3(fill.cell.x, fill.cell.y, fill.cell.z), { stayPut: true });
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
      why = error instanceof Error ? error.message : String(error);
    } finally {
      bot.setControlState("sneak", false);
    }
    const k = key(fill.cell);
    if (!why) {
      placed++;
      lastFill = Date.now();
      if (lines++ < 8) note(`the lava's fill: a block into the source at (${k}) from (${key(fill.stand)})${fill.rim ? " on the pool's rim, sneaking" : ""}${fill.lean ? ", leaning out" : ""}`);
    } else {
      tries.set(k, (tries.get(k) ?? 0) + 1);
      skipStands.add(key(fill.stand));
      if ((tries.get(k) ?? 0) >= LAVA_TRIES) skipCells.add(k);
      if (lines++ < 8) note(`the lava's fill at (${k}) from (${key(fill.stand)}) failed: ${why.slice(0, 140)}`);
    }
    await sleep(ctx, 300);
  }
  return done(false, `its lava not stopped within ${LAVA_MS / 1000} s (${placed} blocks placed)`);
}

/**
 * 9r, the owner (2026-11-24): the wall through the cage's middle, with its opening 2 high, built from inside the closed room
 * (the room's own build first: cagePlan.ts simulate's order): per pass a real emergency first (`emergencyHook`), the fires
 * out, a foe within reach struck (the closed cage's rule: melee, no shield), two or more in the room (one when hurt)
 * walked to, a meal when hurt with none at hand, else the next cell (nextStep over the wall's open cells, a cell held by a
 * mob tried again, three goes a cell); the blocks for the emergency's walls kept. Until the wall is whole, nothing more can
 * be placed, or `until`.
 */
async function buildMiddleWall(ctx: ActionContext, plan: CagePlan, world: WorldNow, sight: SightTest, weapon: string, last: { at: number }, struck: Set<number>, emergencyHook: () => Promise<boolean>, until: () => number): Promise<{ placed: number; seconds: number; why: string }> {
  const { bot } = ctx;
  const t0 = Date.now();
  const end = until();
  const tries = new Map<string, number>();
  const lastOutcome = new Map<string, string>();
  /**
   * Stands a block failed from: not used again. The quiet builds' cell over the opening failed from the spawner's top every
   * time (5 of 5, and the suite's quiet build; likely the bot there, off its middle, with its body in the cell beside its
   * head, the place refused into its own body); from a floor stand it goes in (the farm's mending placed it so each time).
   */
  const badStands = new Set<string>();
  let placed = 0;
  let why = "time";
  while (Date.now() < end) {
    await sleep(ctx, 0);
    throwIfAborted(ctx);
    const open = middleOpen(bot, plan) ?? [];
    if (!open.length) {
      why = "whole";
      break;
    }
    if (await emergencyHook()) continue;
    // 8x's stop for food comes first: the farming's loop stops at once and the bot leaves.
    if (cageFoodStopNow(bot)) {
      why = "the meals at the reserve";
      break;
    }
    await putOutFires(ctx, plan);
    // Every foe in the room (the wall not whole yet: one beyond its plane may still reach the bot through a gap).
    const foes = foesOf(bot, plan).sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position));
    const atHand = foes.find((e) => entityInReach(bot, e).ok);
    if (atHand) {
      if (await strikeFoe(ctx, atHand, weapon, last)) struck.add(atHand.id);
      await sleep(ctx, 50);
      continue;
    }
    if (foes.length >= 2 || (foes.length === 1 && bot.health < EAT_BETWEEN_AT)) {
      const stand = nearestStand(plan, world, foes[0].position, true);
      if (stand) await walkTo(ctx, stand, 1500);
      await sleep(ctx, 50);
      continue;
    }
    if (bot.health < FARM_FULL && bot.food < 20 && chooseFood(bot)) {
      await eat(ctx, stewFirst(bot)).catch((error: unknown) => {
        if (error instanceof ActionError && error.code === "aborted") throw error;
      });
      continue;
    }
    if (cageBlocksCarried(bot) <= EMERGENCY_RESERVE) {
      why = `${cageBlocksCarried(bot)} blocks left, kept for the emergency's walls`;
      break;
    }
    const skip = new Set([...tries].filter(([, n]) => n >= 3).map(([k]) => k));
    const step = nextStep({ ...plan, stands: plan.stands.filter((st) => !badStands.has(key(st))), cells: open.map((pos) => ({ pos, role: "middle" as const })) }, world, sight, feetCell(bot), skip);
    if (!step) {
      why = skip.size ? `${skip.size} cells given up on: ${[...skip].map((k) => `(${k}) ${lastOutcome.get(k) ?? ""}`).join(", ")}` : "no stand reaches its cells";
      break;
    }
    const outcome = await placeStep(ctx, step, weapon, last, undefined, false);
    const k = key(step.cell.pos);
    lastOutcome.set(k, `${outcome} from (${key(step.stand)})${step.jump ? " jumping" : ""}`);
    if (outcome === "failed") badStands.add(key(step.stand));
    if (outcome === "placed") placed++;
    else tries.set(k, (tries.get(k) ?? 0) + (outcome === "failed" ? 1 : 0.5));
    if (outcome === "blocked") await sleep(ctx, 150);
    await sleep(ctx, 20);
  }
  return { placed, seconds: Math.round((Date.now() - t0) / 100) / 10, why };
}

/**
 * 13l: `want` blocks dug out of the closed room's own rock roof (cagePlan.ts rockRoofCells), in the farm's order as the middle
 * wall's build (buildMiddleWall): a real emergency first, the fires out, a foe within reach struck, two or more in the room (one
 * when hurt) walked to, a meal when hurt, else the next cell from the nearest stand whose eyes reach it, dug by hand and its drop
 * picked up from the floor's stand nearest it (the cage's walk: the drill's first try dug with mine, whose pickup towered up
 * on the spawner into the pocket it had dug). Until `want` more are carried. What it did.
 */
async function digRock(ctx: ActionContext, plan: CagePlan, want: number, weapon: string, last: { at: number }, struck: Set<number>, emergencyHook: () => Promise<boolean>, end: number): Promise<{ dug: number; seconds: number; why: string }> {
  const { bot } = ctx;
  const t0 = Date.now();
  const world = liveWorld(bot);
  const tried = new Set<string>();
  const goal = cageBlocksCarried(bot) + want;
  let dug = 0;
  let why = "time";
  while (Date.now() < end) {
    await sleep(ctx, 0);
    throwIfAborted(ctx);
    if (cageBlocksCarried(bot) >= goal) {
      why = "enough";
      break;
    }
    if (await emergencyHook()) continue;
    if (cageFoodStopNow(bot)) {
      why = "the meals at the reserve";
      break;
    }
    await putOutFires(ctx, plan);
    const foes = foesOf(bot, plan).sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position));
    const atHand = foes.find((e) => entityInReach(bot, e).ok);
    if (atHand) {
      if (await strikeFoe(ctx, atHand, weapon, last)) struck.add(atHand.id);
      await sleep(ctx, 50);
      continue;
    }
    if (foes.length >= 2 || (foes.length === 1 && bot.health < EAT_BETWEEN_AT)) {
      const stand = nearestStand(plan, world, foes[0].position, true);
      if (stand) await walkTo(ctx, stand, 1500);
      await sleep(ctx, 50);
      continue;
    }
    if (bot.health < FARM_FULL && bot.food < 20 && chooseFood(bot)) {
      await eat(ctx, stewFirst(bot)).catch((error: unknown) => {
        if (error instanceof ActionError && error.code === "aborted") throw error;
      });
      continue;
    }
    const cells = rockRoofCells((p) => liveKind(bot, p), (p) => bot.blockAt(new Vec3(p.x, p.y, p.z))?.name ?? "", plan.interior, (name) => CAGE_BLOCKS.includes(name), plan.split).filter((c) => !tried.has(key(c)));
    if (!cells.length) {
      why = "no more cells of the roof's rock to dig without opening the room";
      break;
    }
    // The cell and the stand: the nearest cell a stand's eyes reach (its underside in sight), from the nearest such stand.
    const here = bot.entity.position;
    let pick: { cell: V3; stand: V3 } | null = null;
    for (const cell of cells.sort((a, b) => Math.hypot(a.x + 0.5 - here.x, a.z + 0.5 - here.z) - Math.hypot(b.x + 0.5 - here.x, b.z + 0.5 - here.z))) {
      const stand = standsByDistance(plan, world, { x: cell.x + 0.5, y: plan.interior.y0, z: cell.z + 0.5 }, true).find((st) => st.y === plan.interior.y0 && "sight" in blockSight(bot.world, eyesAt(st), new Vec3(cell.x, cell.y, cell.z)));
      if (stand) {
        pick = { cell, stand };
        break;
      }
      tried.add(key(cell));
    }
    if (!pick) {
      why = "no stand reaches the roof's cells left";
      break;
    }
    tried.add(key(pick.cell));
    await walkTo(ctx, pick.stand, STAND_WALK_MS);
    const target = new Vec3(pick.cell.x, pick.cell.y, pick.cell.z);
    const block = bot.blockAt(target);
    if (!block || !("sight" in blockSight(bot.world, eyesOf(bot), target))) continue;
    if (!(await digBack(ctx, block))) continue;
    dug++;
    // What the eyes see of the pocket from under it (its top above all) remembered (lookupOf): a later call's plan then counts it
    // closed (the drill's next call planned the pockets as roof to place, never having seen over them, and filled 7 of its 9
    // blocks back in).
    const look = lookupOf(bot);
    for (const [dx, dy, dz] of [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 0, 0]]) look(target.x + dx, target.y + dy, target.z + dz);
    // Its drop falls into the room: picked up from the floor's stand nearest where it lies.
    await sleep(ctx, 500);
    const drop = Object.values(bot.entities)
      .filter((e) => e.name === "item" && !!e.position && Math.abs(e.position.x - (target.x + 0.5)) < 1.6 && Math.abs(e.position.z - (target.z + 0.5)) < 1.6 && e.position.y < target.y)
      .sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position))[0];
    if (drop && drop.position.distanceTo(bot.entity.position) > 1.2) {
      const stand = nearestStand(plan, world, drop.position, true);
      if (stand) await walkTo(ctx, stand, 2500);
      await sleep(ctx, 250);
    }
  }
  return { dug, seconds: Math.round((Date.now() - t0) / 100) / 10, why };
}

/**
 * The mobs in cells the build waits on (5y): a hostile within the sword's reach struck, a blaze or another in an
 * arrow's line shot (2 arrows), else a moment's wait (a mob that is not hostile is waited out).
 */
async function clearCells(ctx: ActionContext, cells: string[], weapon: string, last: { at: number }, struck: Set<number>): Promise<void> {
  const { bot } = ctx;
  const hostile = new Set(nearbyEntities(bot, { kind: "hostile", maxDistance: 16 }).map((e) => e.id));
  for (const k of cells) {
    const [x, y, z] = k.split(",").map(Number);
    const mob = occupant(bot, { x, y, z });
    if (!mob || !hostile.has(mob.id)) continue;
    if (entityInReach(bot, mob).ok) {
      if (await strikeFoe(ctx, mob, weapon, last)) struck.add(mob.id);
    } else if (carriesBow(bot) && lineToTarget(bot, mob) && !neutralInLine(bot, mob)) {
      try {
        await shoot(ctx, mob, { shots: 2, timeoutMs: 4000, waitForLineMs: 500, moveForLine: false, heal: false });
        struck.add(mob.id);
      } catch (error) {
        if (error instanceof ActionError && error.code === "aborted") throw error;
      }
    }
  }
  await sleep(ctx, 500);
}

/**
 * The slits (5y): every cap over a fence of the walls' top row placed where a stand reaches it, else
 * that fence dug (from inside, within reach) and a full block put in its cell; at most 24 tries. What
 * it closed, and how many are still open.
 */
async function closeSlits(ctx: ActionContext, plan: CagePlan, world: WorldNow, sight: SightTest, weapon: string, last: { at: number }, fend: Fender, note: (line: string) => void, emergencyFirst?: () => Promise<boolean>): Promise<{ capped: number; swapped: number; open: number }> {
  const { bot } = ctx;
  const skip = new Set<string>();
  let capped = 0;
  let swapped = 0;
  const sightDug = (dug: V3): SightTest => cellSight((p) => (key(p) === key(dug) ? "open" : liveKind(bot, p)));
  for (let i = 0; i < 24 && openSlits(plan, world).length > skip.size; i++) {
    await sleep(ctx, 0);
    throwIfAborted(ctx);
    if (!cageBlock(bot)) break;
    // 18k: a real emergency first (cageEndKnobs.slitEmergency), as between the build's blocks.
    if (emergencyFirst && (await emergencyFirst())) continue;
    if (await fend.fend()) continue;
    const fix = nextSlitFix(plan, world, sight, sightDug, feetCell(bot), skip);
    if (!fix) break;
    if (!fix.dig) {
      if ((await placeStep(ctx, fix.step, weapon, last, fend)) === "placed") capped++;
      else skip.add(key(fix.cap.pos));
      continue;
    }
    const fence = bot.blockAt(new Vec3(fix.dig.x, fix.dig.y, fix.dig.z));
    if (!fence || !(await walkTo(ctx, fix.step.stand, STAND_WALK_MS, fend)) || !(await digBack(ctx, fence))) {
      skip.add(key(fix.cap.pos));
      continue;
    }
    await waitFor(ctx, () => world.open(fix.dig!), 1500, 50);
    // The block into the fence's cell, as the eyes see it now that it is open.
    const live = nextStep({ ...plan, cells: [{ pos: fix.dig, role: "wall" }] }, world, sight, feetCell(bot));
    let ok = false;
    // chk3c (slitChk3cKnobs.again): after the three tries, again until FILL_AGAIN_MS is over (the fend and the emergency first).
    let againUntil = slitChk3cKnobs.again ? Date.now() + FILL_AGAIN_MS : 0;
    const failedTries: string[] = [];
    for (let attempt = 0; !ok; attempt++) {
      const late = attempt >= 3;
      if (late && Date.now() >= againUntil) break;
      if (late) {
        throwIfAborted(ctx);
        if (emergencyFirst && (await emergencyFirst())) {
          // Walled in and healed meanwhile (its walls dug back): a few tries more from here.
          againUntil = Math.max(againUntil, Date.now() + 2000);
          continue;
        }
        if (!(await fend.fend())) await sleep(ctx, 300);
      }
      const step = attempt === 0 && live ? live : nextStep({ ...plan, cells: [{ pos: fix.dig, role: "wall" }] }, world, sight, feetCell(bot));
      if (!step) {
        failedTries.push("no stand");
        if (slitChk3cKnobs.again) continue;
        break;
      }
      const placedNow = await placeStep(ctx, step, weapon, last, fend);
      ok = placedNow === "placed";
      if (!ok) {
        const inIt = occupant(bot, fix.dig);
        failedTries.push(`${placedNow}${inIt ? ` (${inIt.name})` : ""}`);
      }
    }
    if (failedTries.length) traceCage(bot, `the slit's cell at (${key(fix.dig)}): ${failedTries.length} tries failed (${failedTries.slice(0, 8).join(", ")}${failedTries.length > 8 ? ", ..." : ""}), ${ok ? "filled at the next" : "not filled"}`);
    if (ok) swapped++;
    else note(`the fence at (${key(fix.dig)}) dug for its slit and its cell not filled: open`);
    skip.add(key(fix.cap.pos));
  }
  return { capped, swapped, open: openSlits(plan, world).length };
}

/** The bot's own blocks inside the room's air dug back (the block on the spawner of a room 2 high stays: the roof's start; 9r: the middle wall stays); how many. */
async function clearRoom(ctx: ActionContext, plan: CagePlan, between?: () => Promise<void>): Promise<number> {
  const { bot } = ctx;
  const seed = plan.cells.find((c) => c.role === "seed");
  const b = plan.interior;
  // 13l: a middle wall standing is kept whatever the plan says (cagePlan.ts standingWall).
  const standing = standingWall((p) => closedNow(bot, p), plan.spawner, b);
  const inStanding = (p: V3): boolean => !!standing && standing.cells.some((w) => w.x === p.x && w.y === p.y && w.z === p.z);
  let dug = 0;
  for (let x = b.x0; x <= b.x1; x++) for (let y = b.y0; y <= b.y1; y++) for (let z = b.z0; z <= b.z1; z++) {
    if (seed && seed.pos.x === x && seed.pos.y === y && seed.pos.z === z) continue;
    if (inMiddleWall(plan, { x, y, z }) || inStanding({ x, y, z })) continue;
    const p = new Vec3(x, y, z);
    if (!placedAt(bot, p)) continue;
    const block = bot.blockAt(p);
    if (!block || !fullCube(block)) continue;
    throwIfAborted(ctx);
    // 8x review: the clear before a build (blazes in the open room) fends between its digs, as the build between its blocks.
    if (between) await between();
    if (!fullCube(bot.blockAt(p))) continue;
    if (block.position.offset(0.5, 0.5, 0.5).distanceTo(eyesOf(bot)) > 4.3 || acrossTheWall(plan, bot, { x, y, z })) {
      const stand = nearestStand(plan, liveWorld(bot), { x: x + 0.5, y, z: z + 0.5 }, true);
      if (stand) await walkTo(ctx, stand, acrossTheWall(plan, bot, stand) ? CROSS_WALK_MS : 2500);
    }
    if (await digBack(ctx, block)) dug++;
    await sleep(ctx, 0);
  }
  return dug;
}

/** 21a (cageThroughKnobs.here): the emergency's walls placed from the stand only (no walk, no lean), a refusal said at once. */
const HERE_PLACE: PlaceOptions = { stayPut: true, noLean: true, quickRefusal: true };
/** 21a (cageThroughKnobs.enclosed): the passes with nothing placed before a side that will not go in is let be. */
const STUCK_PASSES = 6;

/** 24c4: whether the bot stands at `cell`'s middle as walkTo reads it at PLACE_CENTRED (no walk wanted). */
function atStandMiddle(bot: Bot, cell: V3): boolean {
  const p = bot.entity.position;
  return Math.hypot(p.x - (cell.x + 0.5), p.z - (cell.z + 0.5)) < PLACE_CENTRED && Math.floor(p.y + 0.2) === cell.y;
}

/** 24c4 (cageStepWalkKnobs.shieldDown): a shield up in the off hand lowered (the guard's, or one left up); whether one was. */
function lowerShieldForWalk(bot: Bot): boolean {
  if (guardUp(bot)) {
    endGuard(bot);
    return true;
  }
  if (usedHand(bot) === "off" && shieldInOffHand(bot)) {
    bot.deactivateItem();
    return true;
  }
  return false;
}

/**
 * 21a (cageThroughKnobs.here): the emergency's walk to its stand (a step aside, or its cell's middle), 1.5 s at most; whether the
 * bot got there. 24c4 (cageStepWalkKnobs.shieldDown, standWalkShieldDown): in the build's emergency, with the shield down and the
 * hand held for it, raised again at its end where the guard raises for a shot now. Its trace line either way: where to, got there
 * or not, in what time, the shield's ticks up during it, lowered or raised.
 */
async function emergencyStandWalk(ctx: ActionContext, stand: V3, building: boolean): Promise<boolean> {
  const { bot } = ctx;
  if (atStandMiddle(bot, stand)) return true;
  const from = feetCell(bot);
  const aside = from.x !== stand.x || from.y !== stand.y || from.z !== stand.z;
  const t0 = Date.now();
  let ticks = 0;
  let upTicks = 0;
  const onTick = (): void => {
    ticks++;
    if (usedHand(bot) === "off") upTicks++;
  };
  bot.on("physicsTick", onTick);
  let lowered = false;
  let raised = false;
  let there = false;
  try {
    const walk = (): Promise<boolean> => walkTo(ctx, stand, 1500, undefined, PLACE_CENTRED);
    if (standWalkShieldDown({ knob: cageStepWalkKnobs.shieldDown, building, ownCell: true, there: false })) {
      const held = async (): Promise<boolean> => {
        lowered = lowerShieldForWalk(bot);
        return walk();
      };
      // Inside a hold of the hand already (the guard lets it be): lowered and walked; else the hand taken for the walk.
      there = insideHold(ctx.hand)
        ? await held()
        : await ctx.hand.run(held, { signal: ctx.signal, ms: 500, what: "the emergency's walk to its stand" }).catch((error: unknown) => {
            // The hand held by another a moment too long: the walk as before.
            if (error instanceof ActionError && (error.code === "timeout" || error.code === "failed")) return walk();
            throw error;
          });
      // The owner's shield rule: lowered for a short walk, raised again at its end (where the guard raises for a shot now).
      raised = shieldInOffHand(bot) && guardStep(bot, (e) => mobKnown(bot, e));
    } else there = await walk();
  } finally {
    bot.removeListener("physicsTick", onTick);
  }
  traceCage(bot, `emergency: the walk to (${key(stand)}), ${aside ? "a step aside" : "its cell's middle"}, ${there ? "got there" : "not there"} in ${((Date.now() - t0) / 1000).toFixed(1)} s, the shield up ${upTicks} of ${ticks} ticks${lowered ? ", lowered for it" : ""}${raised ? ", raised again at its end" : ""}`);
  return there;
}

/**
 * 21a: the emergency's walls where the bot is (wallInStand; `step` false: its own cell only); null where it is no stand. `avoid`:
 * stands whose walls would not close in the event (passed over as one with a mob in it).
 */
function wallsHere(bot: Bot, plan: CagePlan, at: V3, step = true, avoid?: ReadonlySet<string>): { stand: V3; cells: V3[] } | null {
  const world = liveWorld(bot);
  const sides = (s: V3): V3[] | null => {
    const w = emergencyWalls(plan, world, s);
    return w ? w.cells.filter((c) => c.y !== s.y + 2) : null;
  };
  // 27a (cageTowardBlazeKnobs.step): a stand other than its own never with a mob in a cell its walls take there (standMobCells).
  const passed: string[] = [];
  const mobIn = (s: V3): boolean => {
    if (avoid?.has(key(s))) return true;
    let mob: Entity | null = null;
    for (const c of standMobCells(s, at, cageTowardBlazeKnobs.step)) if ((mob = occupant(bot, c))) break;
    if (mob && !occupant(bot, s) && !occupant(bot, { ...s, y: s.y + 1 }) && passed.length < 3) passed.push(`(${key(s)}): ${mob.name ?? "a mob"} at (${mob.position.x.toFixed(1)}, ${mob.position.y.toFixed(1)}, ${mob.position.z.toFixed(1)})`);
    return !!mob;
  };
  const chosen = step ? wallInStand(plan, liveLookup(bot), at, sides, mobIn, cageThroughKnobs.fewer) : sides(at) ? { stand: at, closable: false } : null;
  if (passed.length) traceCage(bot, `emergency: passed over from (${key(at)}), a mob in a cell its walls take there: ${passed.join("; ")}`);
  return chosen ? emergencyWalls(plan, world, chosen.stand) : null;
}

/**
 * The emergency: walled in where the fewest blocks do it, the hunger bar topped up until healed and the fire out, the inner
 * walls dug back; what it did. `leaving` (9r, the rods done among blazes): at a stand the bot can leave the cage from (the
 * cage's wall beside it, cageExit) where there is one in its half, healed to full (the owner: full health in the cage), the
 * walls kept when it can leave from there. 21a (cageThroughKnobs): at its own cell, never into a mob, healed only in its walls.
 */
async function emergency(ctx: ActionContext, plan: CagePlan, weapon: string, swing: { at: number }, options: { leaving?: boolean; building?: boolean; leavingWhy?: string } = {}): Promise<string> {
  // 10k: walled in until healed is a wait of its own (standstill.ts; z10a-s5: 38 s walled in at health 6.6 to 16.1).
  return waitingOnPurpose(ctx.bot, "walled in until healed (the cage's emergency)", () => emergencyNow(ctx, plan, weapon, swing, options));
}

async function emergencyNow(ctx: ActionContext, plan: CagePlan, weapon: string, swing: { at: number }, options: { leaving?: boolean; building?: boolean; leavingWhy?: string } = {}): Promise<string> {
  const { bot } = ctx;
  const t0 = Date.now();
  // 21a: the emergency's start for the trace (its note comes at its end: a death inside one left no line, z21e and z21f).
  // 24c3: the mobs at hand at its start for the trace (docs/phases/24c3.md: the blazes at hand in the room).
  const atHandThen = nearbyEntities(bot, { kind: "hostile", maxDistance: 3 }).map((e) => `${e.name} ${e.distance.toFixed(1)}`);
  traceCage(bot, `emergency begun at (${key(feetCell(bot))}), health ${bot.health.toFixed(1)}${onFire(bot.entity) ? ", burning" : ""}, ${foesOf(bot, plan).length} in the room${atHandThen.length ? `, at hand ${atHandThen.join(", ")}` : ""}`);
  // 21a (cageThroughKnobs.here): the cell read standing (a blow's knock-back in the air reads the one over it).
  if (cageThroughKnobs.here) await waitFor(ctx, () => bot.entity.onGround, 1000, 25);
  // 24c3 (cageAtHandKnobs.atHand): a hostile within the sword's reach in the bot's cell or a cell its walls take there fought first
  // (its blows come through no wall and push the bot off its stand; the walls cannot close with it in them).
  const buildingHere = !!options.building && !options.leaving;
  const firstStruck = await fightAtHandFirst(ctx, weapon, swing, buildingHere);
  // 24c3 (cageAtHandKnobs.meal, off by default): burning at MEAL_FIRST_AT or under with room in the bar, the most saturating meal
  // before the walls.
  let mealFirst = 0;
  if (mealBeforeWalls({ knob: cageAtHandKnobs.meal, building: buildingHere, burning: onFire(bot.entity), health: bot.health, food: bot.food, hasFood: chooseFood(bot, false, "saturation") !== null })) {
    const was = bot.health;
    await eat(ctx, chooseFood(bot, false, "saturation") ?? undefined).then(
      () => void mealFirst++,
      (error: unknown) => {
        if (error instanceof ActionError && error.code === "aborted") throw error;
      }
    );
    traceCage(bot, `emergency: a meal before the walls (${mealFirst ? "eaten" : "not eaten"}), health ${was.toFixed(1)} to ${bot.health.toFixed(1)}`);
  }
  if ((firstStruck > 0 || mealFirst > 0) && cageThroughKnobs.here) await waitFor(ctx, () => bot.entity.onGround, 1000, 25);
  const world = liveWorld(bot);
  const here = feetCell(bot);
  const atHere = inBox(here, plan.interior) ? emergencyWalls(plan, world, here) : null;
  // 9r: a corner in the bot's own half of a split room (not through the opening among the other half's blazes).
  const mine = sideOfBot(bot, plan);
  const ownHalf = (s: V3): boolean => !plan.split || mine === 0 || sideOf(plan.split, s) === mine;
  const best = emergencyWalls(plan, world, undefined, plan.split && mine !== 0 ? ownHalf : undefined);
  // 9r, leaving: the stand in its half with a way out beside it, the fewest walls and the shortest walk (2 a cell) first.
  let leavingFrom: { stand: V3; cells: V3[] } | null = null;
  if (options.leaving) {
    const kinds = exitKinds(bot);
    let bestScore = Infinity;
    for (const s of plan.stands) {
      if (s.y !== plan.interior.y0 || !ownHalf(s) || !cageExit(plan.interior, kinds, s, s, plan.split)) continue;
      const walls = emergencyWalls(plan, world, s);
      if (!walls) continue;
      const score = walls.cells.length + 2 * walkInRoom({ x: here.x + 0.5, z: here.z + 0.5 }, { x: s.x + 0.5, z: s.z + 0.5 }, plan.split);
      if (score < bestScore) {
        bestScore = score;
        leavingFrom = walls;
      }
    }
  }
  // Where it stands unless a corner a step away takes fewer blocks: no walk at critical health when it can be helped.
  let pick = leavingFrom ?? (atHere && (!best || atHere.cells.length <= Math.max(5, best.cells.length + 1)) ? atHere : best);
  // 21a (cageThroughKnobs.here, the owner's word: "at his current spot"): where it stands (a step beside only where its
  // own cell cannot be closed from inside: wallInStand), no corner (z21e and z21f: the corner's walls went up round a blaze's
  // cell, its blows pushed the bot out); the rods' end's stand with a way out as before.
  const ownCell = cageThroughKnobs.here && !leavingFrom;
  if (ownCell) pick = wallsHere(bot, plan, here) ?? pick;
  if (!pick) return "no stand to wall in at";
  if (ownCell) {
    // To its cell's middle: a body over a cell's line takes that side's cell from the walls (place refuses it).
    // 24c4 (cageStepWalkKnobs.shieldDown): in the build's emergency with the shield down and the hand held for the walk.
    if (!(await emergencyStandWalk(ctx, pick.stand, buildingHere))) pick = wallsHere(bot, plan, feetCell(bot), false) ?? pick;
  } else if ((pick.stand.x !== here.x || pick.stand.z !== here.z) && !(await walkTo(ctx, pick.stand, 2500))) {
    // 9r: walled in only where it stands. The walk there failed (the rods' end repro: the stand with a way out two cells off,
    // a blaze in the way; its walls went up round the empty stand, the bot beside them among five, "not left"): here then.
    const now = feetCell(bot);
    const there = inBox(now, plan.interior) ? emergencyWalls(plan, liveWorld(bot), now) : null;
    if (!there) return "no stand reached to wall in at";
    pick = there;
  }
  // 21a: the stand walled in at (moved where the bot is walled in again: cageThroughKnobs.enclosed).
  const at: { stand: V3; cells: V3[] } = { stand: pick.stand, cells: pick.cells };
  // Over the head too where the roof is not there yet (a room 2 high still being built).
  const over = { ...at.stand, y: at.stand.y + 2 };
  // 18k (cageEndKnobs.roof, the owner's word: "really completely walled in"): in a room of any height.
  const cells = (plan.height === 2 || cageEndKnobs.roof) && world.open(over) && !world.full(over) ? [...at.cells, over] : at.cells;
  // The sides towards the blazes first: their punches and their line of sight cut soonest.
  const blazesNow = foesOf(bot, plan);
  const nearBlaze = (c: V3): number => Math.min(99, ...blazesNow.map((b) => Math.hypot(b.position.x - (c.x + 0.5), b.position.y - c.y, b.position.z - (c.z + 0.5))));
  // By the column's nearness to a blaze, each column bottom up (a block goes on the one under it); over the head last.
  const col = (c: V3): number => (c.x === at.stand.x && c.z === at.stand.z ? 100 : nearBlaze({ ...c, y: at.stand.y }));
  cells.sort((a, b) => col(a) - col(b) || a.y - b.y);
  const walls: V3[] = [];
  let struckThen = firstStruck;
  /** 24c3: the first walls' outcome cell by cell, for the trace: + placed, m a mob in the cell, x refused, o the bot out of its stand, - no block. */
  const firstWalls: string[] = [];
  const wallsFrom = Date.now();
  // A blaze in a wall's cell or within reach is fought, not waited out: in the first arena run one
  // stood in the cell beside the bot (its wall could not go in) and punched it for 23 s while it ate.
  // 21a (cageThroughKnobs.here): walled in where it is, which may be out of the room (z21f's place: a wither skeleton's blows
  // knocked the bot out of the open room and down 3, walled in there; the skeleton beside it, not the room's, struck it 12
  // times unanswered: dead), any hostile at hand, the room's or not.
  const atHandOf = (): Entity[] =>
    cageThroughKnobs.here
      ? nearbyEntities(bot, { kind: "hostile", maxDistance: FEND_NEAR })
          .map((e) => bot.entities[e.id])
          .filter((e): e is Entity => !!e && !!e.position && !isDead(bot, e))
      : foesOf(bot, plan);
  const fightAtHand = async (): Promise<boolean> => {
    const blaze = atHandOf().find((b) => entityInReach(bot, b).ok);
    if (!blaze) return false;
    if (await strikeFoe(ctx, blaze, weapon, swing)) struckThen++;
    else await shieldUntilCharged(ctx, blaze, swing);
    return true;
  };
  for (const cell of cells) {
    throwIfAborted(ctx);
    const item = cageBlock(bot);
    if (!item) {
      firstWalls.push("-");
      break;
    }
    if (ownCell) {
      // 21a (here): the walls first, no fight for a cell (the first server test: 3 s at a blaze for each of its cells, 13 s
      // from 9.7 to 5 with the blaze's blows pushing the bot 2.5 off its stand, dead). Pushed out of its cell: the walls follow
      // it (the heal's keepWalledIn). Never a block into a mob's cell (tried again each pass), none clicked from away.
      if (key(feetCell(bot)) !== key(at.stand)) {
        firstWalls.push("o");
        break;
      }
      if (occupant(bot, cell)) {
        firstWalls.push("m");
        continue;
      }
    } else {
      // A blaze in the cell: struck until it is gone from it (3 s at most), then the block.
      const blockedUntil = Date.now() + 3000;
      while (occupant(bot, cell) && Date.now() < blockedUntil) if (!(await fightAtHand())) await sleep(ctx, 100);
    }
    if (await placeInRoom(ctx, item, new Vec3(cell.x, cell.y, cell.z), ownCell ? HERE_PLACE : {})) {
      walls.push(cell);
      firstWalls.push("+");
    } else firstWalls.push("x");
  }
  const firstWallsLine = `${key(at.stand) === key(here) ? "its own cell" : `from (${key(here)})`}, stood at ${((wallsFrom - t0) / 1000).toFixed(1)} s, ${firstWalls.join("") || "none"} in ${((Date.now() - wallsFrom) / 1000).toFixed(1)} s`;
  // 13v: this round's four changes act only in the build's emergencies (`building`: where both runs died); the closed cage's
  // (the farm's, the middle wall's, the rods' end's) are as before (blazeCageSplit9r's rods' end: with them, 3 reds of 4 in the
  // review and 2 deaths of 4 cases after the heal-on alone was taken out: the shield up for every burst due among four
  // blazes at the rods' end, no blow at the one that came to hand).
  // 13v (z13b-s2, 130.7 min): the cell over the head of a room whose roof is not built yet has no face of its own (the open
  // spawner platform: air beside it and over it): its block went in nowhere, and a blaze hovering 2 to 4 over the walls' top
  // shot down into the walls three times. A block on top of a head-level wall beside it first (from a jump: the wall's top is
  // over the standing eyes), then the cell over the head against that block's side; both dug back with the walls.
  const overCell = cells.find((c) => c.y === at.stand.y + 2 && c.x === at.stand.x && c.z === at.stand.z);
  // 21a (cageThroughKnobs.enclosed): from the stand only (a jump for the support of a stand the bot was knocked off is no wall
  // round it; z21f's place: a fireball knocked it a cell off its stand while its walls went up, at 9.9 and burning): pushed
  // out, the heal's walls where it is first (keepWalledIn). And only with its sides whole: the site test's final line-vs-fix
  // run at z21f's place, 7 of 9 walls in with a blaze in the head-level cell south, the jump landed the bot on that side's
  // wall at the feet, out of its walls among two blazes at 7.6: dead in 4 s. The sides open: the roof's jump is the heal's,
  // once walled in (`roofTried`).
  const sidesWhole = (): boolean => enclosureOf(at.stand, feetCell(bot), (p) => closedNow(bot, p), (p) => !!occupant(bot, p)).sides.length === 0;
  const atStand = !cageThroughKnobs.enclosed || (key(feetCell(bot)) === key(at.stand) && sidesWhole());
  /** 21a: the stands whose roof's support jump was tried (once a stand). */
  const roofTried = new Set<string>();
  let jumped = false;
  if (atStand && overCell && !walls.some((w) => key(w) === key(overCell)) && liveWorld(bot).open(overCell) && cageKnobs.overSupport && (!!options.building || cageEndKnobs.roof)) {
    roofTried.add(key(at.stand));
    const support = overSupport(liveWorld(bot), at.stand, (c) => nearBlaze({ ...c, y: at.stand.y }));
    const item = cageBlock(bot);
    jumped = !!support && !!item;
    if (support && item && (await jumpPlace(ctx, item, new Vec3(support.x, support.y, support.z), new Vec3(0, 1, 0)))) {
      walls.push({ x: support.x, y: support.y + 1, z: support.z });
      const next = cageBlock(bot);
      if (next && (await placeInRoom(ctx, next, new Vec3(overCell.x, overCell.y, overCell.z)))) walls.push(overCell);
    }
  }
  // 24c3 (cageAtHandKnobs.ground): the walls read standing (24c2's point 10: "not enclosed" read in the jump's air).
  if (jumped && cageAtHandKnobs.ground) await waitFor(ctx, () => bot.entity.onGround, 1000, 25);
  const from = bot.health;
  // Healed: the hunger bar kept full (the health comes back from it), the fire out; a blaze at hand fought first.
  const until = Date.now() + EMERGENCY_MS;
  let meals = mealFirst;
  const healTo = options.leaving ? FARM_FULL : HEALED;
  // 13v: a mob in the room (a blaze in either half): healed to full before the walls come down (the owner: full health in the
  // cage), and the heal on past its 45 s for that, up to EMERGENCY_MAX_MS.
  const hardUntil = Date.now() + EMERGENCY_MAX_MS;
  // Only while the room is built (`building`: the build's and its clearing's emergencies, where both runs died): not the closed
  // cage's (the farm's, the middle wall's: walled in longer, its blazes pile up for the rods' end: blazeCageSplit9r's review,
  // 3 reds of 4 with it there), nor the rods' end's (`leaving`, 9r: its own mark is full health already).
  const foesIn = (): boolean => cageKnobs.healOn && !!options.building && !options.leaving && foesOf(bot, plan).length > 0;
  // 21a (cageThroughKnobs.full): to full before the walls come down, up to EMERGENCY_MAX_MS: the build's always (it goes on
  // through from there: the owner's "full health"), the farm's while a mob is in the room (z21f: dug back at 16 among 3).
  const toFull = (): boolean => cageThroughKnobs.full && !options.leaving && (!!options.building || foesOf(bot, plan).length > 0);
  const mark = (): number => (foesIn() || toFull() ? FARM_FULL : healTo);
  const enclosure = (): ReturnType<typeof enclosureOf> => enclosureOf(at.stand, feetCell(bot), (p) => closedNow(bot, p), (p) => !!occupant(bot, p));
  traceCage(bot, `emergency walled in at (${key(at.stand)}) with ${walls.length} of ${cells.length} blocks, health ${bot.health.toFixed(1)}, ${walledIn(enclosure()) ? "enclosed" : "not enclosed"} (${firstWallsLine})`);
  let rewalls = 0;
  let stuckPasses = 0;
  /** 21a: the blocks its walls wanted, a new stand's added (the note's "of"). */
  let wanted = cells.length;
  /** 21a: the stands whose walls would not close in the event: not chosen again in this emergency. */
  const givenUp = new Set<string>();
  /**
   * 21a (cageThroughKnobs.enclosed): "in" with the bot in its walls (walledIn), "wait" when not, after walling again: pushed out
   * of its cell, walled in where it is now (here: wallsHere); a side open, placed from the stand (never into a mob's cell). A side
   * that will not go in from the stand (no face it sees, a mob that stays) after STUCK_PASSES passes with nothing placed: walled
   * in at the nearest stand whose walls do close (wallInStand, this one passed over), walked to; only where none is left, the heal
   * at the stand with that side tried again each pass; never with the bot out of its cell.
   */
  const keepWalledIn = async (): Promise<"in" | "wait"> => {
    let e = enclosure();
    if (walledIn(e)) {
      stuckPasses = 0;
      return "in";
    }
    if (e.out) {
      await waitFor(ctx, () => bot.entity.onGround, 1000, 25);
      // 24c3 (cageAtHandKnobs.ground): read again standing (the roof's support jump's air read as out: walled in again at the same stand).
      if (cageAtHandKnobs.ground) e = enclosure();
    }
    if (e.out) {
      const now = feetCell(bot);
      const again = cageThroughKnobs.here ? wallsHere(bot, plan, now, true, givenUp) : emergencyWalls(plan, liveWorld(bot), now);
      if (again) {
        traceCage(bot, `emergency: out of its walls at (${key(at.stand)}), walled in again at (${key(again.stand)}), health ${bot.health.toFixed(1)}`);
        at.stand = again.stand;
        at.cells = again.cells;
        wanted += again.cells.length;
        rewalls++;
        stuckPasses = 0;
      }
    }
    if (Math.hypot(bot.entity.position.x - (at.stand.x + 0.5), bot.entity.position.z - (at.stand.z + 0.5)) >= CENTRED) await walkTo(ctx, at.stand, 1500, undefined, PLACE_CENTRED);
    e = enclosure();
    // 21a v12: a stand it could not be walked into is passed over as one whose walls will not close (the site test's z21e rep:
    // the walk to the stand chosen instead failed at once, the next pass chose it again, 2,116 times in 118 s with the bot
    // healing beside it); the next pass walls in where it is.
    if (e.out) {
      givenUp.add(key(at.stand));
      await sleep(ctx, 100);
      return "wait";
    }
    let went = 0;
    for (const c of [...e.sides].sort((a, b) => col(a) - col(b) || a.y - b.y)) {
      if (occupant(bot, c)) continue;
      const item = cageBlock(bot);
      if (!item) break;
      if (await placeInRoom(ctx, item, new Vec3(c.x, c.y, c.z), HERE_PLACE)) {
        walls.push(c);
        went++;
      }
    }
    e = enclosure();
    if (walledIn(e)) {
      stuckPasses = 0;
      return "in";
    }
    if (went) return "wait";
    // 24c3 (cageAtHandKnobs.atHand): an open side or the stand held by a hostile within reach: struck (the sword charged, the shield
    // up till then); a pass with a stroke is not counted as stuck (no walk to another stand past the mob while it is fought).
    if (cageAtHandKnobs.atHand && cageThroughKnobs.here && buildingHere && !e.out) {
      const holder = heldAtHand(bot, [...e.sides, at.stand, { ...at.stand, y: at.stand.y + 1 }]);
      if (holder && (await strikeCharged(ctx, holder, weapon, swing))) {
        struckThen++;
        return "wait";
      }
    }
    if (++stuckPasses >= STUCK_PASSES && !e.out) {
      givenUp.add(key(at.stand));
      const elsewhere = cageThroughKnobs.here ? wallsHere(bot, plan, at.stand, true, givenUp) : null;
      if (elsewhere && !givenUp.has(key(elsewhere.stand))) {
        traceCage(bot, `emergency: ${e.sides.length} sides will not close at (${key(at.stand)}), walled in at (${key(elsewhere.stand)}) instead, health ${bot.health.toFixed(1)}`);
        at.stand = elsewhere.stand;
        at.cells = elsewhere.cells;
        wanted += elsewhere.cells.length;
        rewalls++;
        stuckPasses = 0;
        await walkTo(ctx, at.stand, 2500, undefined, PLACE_CENTRED);
        return "wait";
      }
      return "in";
    }
    await sleep(ctx, 150);
    return "wait";
  };
  while ((Date.now() < until || ((foesIn() || toFull()) && Date.now() < hardUntil)) && (bot.health < mark() || onFire(bot.entity))) {
    // A yield every pass (a meal that fails at once, a wall that is refused at once: no pass without a wait).
    await sleep(ctx, 0);
    throwIfAborted(ctx);
    // 9r: a fire in its own cells first (nothing else puts it out in the walls, and the bot burns on in it).
    if (await fireAtFeetOut(ctx)) continue;
    // 21a (cageThroughKnobs.enclosed): healed only in its walls (z21e: 65 s beside them, burning, shot from inside and out); the
    // walls before the blaze at hand (a wall between cuts its blows: it strikes only what it sees), a stroke at it between passes.
    if (cageThroughKnobs.enclosed && (await keepWalledIn()) === "wait") {
      await fightAtHand();
      continue;
    }
    if (await fightAtHand()) continue;
    // 13v (z13b-s2): a shot in flight or a blaze's burst due at the bot in its walls: the shield up toward it (the run's second
    // emergency: 45 s walled in at health 2.7 to 7, a blaze 2.8 off over the walls' top shot in three times, the shield down at
    // each; one came in the middle of a meal).
    if (cageKnobs.healShield && !!options.building && shotComing(bot, true)) {
      await shieldWhileShot(ctx, 1500, true);
      continue;
    }
    // A wall that could not go in (a blaze stood there): again now. 21a (cageThroughKnobs.enclosed): the sides are keepWalledIn's;
    // here the cell over the head of the stand it is walled at now, clicked from there.
    const overNow = cageThroughKnobs.enclosed ? enclosure().over : null;
    // 21a (cageThroughKnobs.enclosed): the roof's support from a jump (13v) once the bot is walled in at this stand, once a
    // stand: not with a side open (above).
    if (overNow && !roofTried.has(key(at.stand)) && cageKnobs.overSupport && (!!options.building || cageEndKnobs.roof) && liveWorld(bot).open(overNow) && !occupant(bot, overNow) && walledIn(enclosure())) {
      roofTried.add(key(at.stand));
      const support = overSupport(liveWorld(bot), at.stand, (c) => nearBlaze({ ...c, y: at.stand.y }));
      const item = cageBlock(bot);
      if (support && item && (await jumpPlace(ctx, item, new Vec3(support.x, support.y, support.z), new Vec3(0, 1, 0)))) {
        walls.push({ x: support.x, y: support.y + 1, z: support.z });
        const next = cageBlock(bot);
        if (next && (await placeInRoom(ctx, next, new Vec3(overNow.x, overNow.y, overNow.z), HERE_PLACE))) walls.push(overNow);
      }
      continue;
    }
    const gap = cageThroughKnobs.enclosed ? (overNow && liveWorld(bot).open(overNow) && !occupant(bot, overNow) ? overNow : undefined) : cells.find((c) => !walls.some((w) => key(w) === key(c)) && liveWorld(bot).open(c) && !occupant(bot, c));
    if (gap && cageBlock(bot) && (await placeInRoom(ctx, cageBlock(bot)!, new Vec3(gap.x, gap.y, gap.z), cageThroughKnobs.enclosed ? HERE_PLACE : {}))) {
      walls.push(gap);
      continue;
    }
    if (bot.food < 20 && chooseFood(bot)) {
      await eat(ctx, stewFirst(bot)).then(
        () => void meals++,
        (error: unknown) => {
          if (error instanceof ActionError && error.code === "aborted") throw error;
        }
      );
      await sleep(ctx, 50);
    } else await sleep(ctx, 250);
  }
  const healed = bot.health;
  traceCage(bot, `emergency healed at (${key(at.stand)}): health ${healed.toFixed(1)}${rewalls ? `, walled in again ${rewalls} times` : ""}`);
  // 13v (z13b-s2): the time up with the health still at the floor or under it (EMERGENCY_FLOOR): the walls kept, not dug back
  // (the run's second emergency dug them back at 6 with the blaze 2.8 off: its next fireball and the fire, dead in 4 s). The
  // next pass's emergency walls on at the same stand and heals on.
  if (cageKnobs.keepUnhealed && !!options.building && !options.leaving && healed <= EMERGENCY_FLOOR && bot.health > 0) {
    return `walled in at (${at.stand.x}, ${at.stand.y}, ${at.stand.z}) with ${walls.length} of ${wanted} blocks, ${struckThen} hits at a blaze at hand, ${meals} meals, health ${from.toFixed(1)} to ${healed.toFixed(1)} in ${Math.round((Date.now() - t0) / 1000)} s, the walls kept (not healed past ${EMERGENCY_FLOOR}: walled on)`;
  }
  // 8x: ended with the meals at the reserve, and a way out from this stand through the cage's wall: the walls kept (the
  // farming stops and the bot leaves from here; the server test: the walls dug back among six blazes, 16.7 to 2.5, dead in
  // the next emergency). The next call digs the room's air back (clearRoom).
  if ((options.leaving || cageFoodStopNow(bot)) && cageExit(plan.interior, exitKinds(bot), at.stand, at.stand, plan.split)) {
    return `walled in at (${at.stand.x}, ${at.stand.y}, ${at.stand.z}) with ${walls.length} of ${wanted} blocks, ${struckThen} hits at a blaze at hand, ${meals} meals, health ${from.toFixed(1)} to ${healed.toFixed(1)} in ${Math.round((Date.now() - t0) / 1000)} s, the walls kept (${options.leaving ? (options.leavingWhy ?? "the rods done") : "the meals at the reserve"}: out from here)`;
  }
  // The inner walls taken down again: the room's air back for the spawner.
  let dug = 0;
  for (const cell of [...walls].reverse()) {
    throwIfAborted(ctx);
    // 8x: a blaze at hand struck before each wall goes, as while walling in and healing (z5h-s8's last blows came while its
    // walls were dug back with a blaze at them; the server tests: 16.6 to 2.6 and dead among six, food carried).
    for (let i = 0; i < 8 && (await fightAtHand()); i++) await sleep(ctx, 30);
    // 21a (cageThroughKnobs.enclosed): the emergency due again as the walls come down: the rest kept, walled on by the next pass
    // (the under-fire case with four blazes: 12 dug back in 13 s among them, 20 to 7.4, dead in the next walls; due at 11.0).
    if (digBackStops(cageThroughKnobs.enclosed, bot.health, healthLost(bot, LOSS_WINDOW_MS))) {
      return `walled in at (${at.stand.x}, ${at.stand.y}, ${at.stand.z}) with ${walls.length} of ${wanted} blocks, ${struckThen} hits at a blaze at hand, ${meals} meals, health ${from.toFixed(1)} to ${healed.toFixed(1)} in ${Math.round((Date.now() - t0) / 1000)} s, ${dug} dug back, the rest kept (the emergency due again at health ${bot.health.toFixed(1)}: walled on)`;
    }
    // 9r: a wall that went into the middle wall's cell (one still open) is the middle wall's now. 21a (cageThroughKnobs.here): not
    // while the room is built (`building`): walled in at its own cell, the bot stood in the middle wall's plane far more often
    // than in a corner, and the walls kept there (one over the spawner, the stand for the walls' top row) left the room "not
    // closed" in 2 of 8 server-test runs, both after an emergency at (54, 74, -150).
    if (inMiddleWall(plan, cell) && !(cageThroughKnobs.here && options.building)) continue;
    const block = bot.blockAt(new Vec3(cell.x, cell.y, cell.z));
    if (!block || !fullCube(block)) continue;
    // 21a: the walls of a stand it was pushed from, out of reach of this one: from the stand nearest them.
    if (rewalls > 0 && block.position.offset(0.5, 0.5, 0.5).distanceTo(eyesOf(bot)) > 4.3) {
      const near = nearestStand(plan, liveWorld(bot), { x: cell.x + 0.5, y: cell.y, z: cell.z + 0.5 }, true);
      if (near) await walkTo(ctx, near, 2500);
    }
    if (await digBack(ctx, block)) dug++;
  }
  return `walled in at (${at.stand.x}, ${at.stand.y}, ${at.stand.z}) with ${walls.length} of ${wanted} blocks, ${struckThen} hits at a blaze at hand, ${meals} meals, health ${from.toFixed(1)} to ${healed.toFixed(1)} in ${Math.round((Date.now() - t0) / 1000)} s, ${dug} dug back`;
}

/** chk3c: a fire in the cells the bot's body is in, as the game counts them (the reflexes' inFire: wallFire.ts fireCellsAt). */
function fireInBody(bot: Bot): boolean {
  return !!bot.entity && fireCellsAt((x, y, z) => FIRE.has(bot.blockAt(new Vec3(x, y, z))?.name ?? ""), bot.entity.position).length > 0;
}

/**
 * chk3c (cagePhase.ts cageFireKnobs.own): a fire in the bot's body's cells punched out where it stands (one hit, as fireAtFeetOut
 * and a player do), said in the trace only; whether one was.
 */
async function fireInBodyOut(ctx: ActionContext): Promise<boolean> {
  const { bot } = ctx;
  if (!bot.entity) return false;
  for (const cell of fireCellsAt((x, y, z) => FIRE.has(bot.blockAt(new Vec3(x, y, z))?.name ?? ""), bot.entity.position)) {
    const block = bot.blockAt(cell);
    if (!block || !FIRE.has(block.name)) continue;
    try {
      await ctx.hand.run(() => guarded(ctx, bot.dig(block, true), { timeoutMs: 1500, what: "punching out the fire at its feet" }));
      traceCage(bot, `the fire at (${cell.x},${cell.y},${cell.z}) in the bot's cells punched out (${cagePhase(bot)?.phase ?? "no"} phase)`);
      return true;
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
    }
  }
  return false;
}

/**
 * chk3c (cagePhase.ts cageFireKnobs.own): `act` cut when a fire comes into the bot's cells, so that the fend after it punches the
 * fire out before the reflexes' out_of_fire (standing back a moment under the build's phase) cuts the call; or when `also` says
 * so (thinChk3cKnobs.keep: pushed off the thinning's spot). Null when cut so.
 */
async function cutForFire<T>(ctx: ActionContext, act: (sub: ActionContext) => Promise<T>, also?: () => boolean): Promise<T | null> {
  if (!cageFireKnobs.own && !also) return act(ctx);
  const { bot } = ctx;
  throwIfAborted(ctx);
  const controller = new AbortController();
  const outer = (): void => controller.abort(ctx.signal.reason);
  ctx.signal.addEventListener("abort", outer);
  let cut = false;
  const watch = setInterval(() => {
    if (!cut && ((cageFireKnobs.own && fireInBody(bot)) || !!also?.())) {
      cut = true;
      controller.abort("a fire at its feet, or pushed off its spot");
    }
  }, 100);
  try {
    return await act({ ...ctx, signal: controller.signal });
  } catch (error) {
    throwIfAborted(ctx);
    if (cut) return null;
    throw error;
  } finally {
    clearInterval(watch);
    ctx.signal.removeEventListener("abort", outer);
  }
}

/**
 * 9r: a fire in the cells the bot's body is in, punched out; whether one was. Walled in, nothing else puts it out: the cage's
 * phase holds the reflexes' out_of_fire back (the skill's own), the walls keep the bot in it, and the emergency's heal goes
 * on while the bot burns (the rods' end repro, the fix's 8th run: walled in with a fire at its feet, "went up in flames",
 * 23 hurts in fire). The farm and the middle wall's build put out every fire in the room each pass (putOutFires).
 */
async function fireAtFeetOut(ctx: ActionContext): Promise<boolean> {
  const { bot } = ctx;
  const p = bot.entity.position;
  const seen = new Set<string>();
  for (const dx of [-0.3, 0.3]) for (const dz of [-0.3, 0.3]) for (const dy of [0.1, 1.2]) {
    const c = new Vec3(Math.floor(p.x + dx), Math.floor(p.y + dy), Math.floor(p.z + dz));
    if (seen.has(c.toString())) continue;
    seen.add(c.toString());
    const block = bot.blockAt(c);
    if (!block || !FIRE.has(block.name)) continue;
    try {
      await ctx.hand.run(() => guarded(ctx, bot.dig(block, true), { timeoutMs: 1500, what: "punching out the fire at its feet" }));
      return true;
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
    }
  }
  return false;
}

/** 8x: the cells as the way out reads them: fire is open to kindOf (a block goes in there), not a cell to step into. */
function exitKinds(bot: Bot): (p: V3) => CellKind {
  return (p) => {
    const b = bot.blockAt(new Vec3(p.x, p.y, p.z));
    if (!b) return "unknown";
    if (FIRE.has(b.name)) return "partial";
    return kindOf({ name: b.name, full: fullCube(b) });
  };
}

/**
 * 8x, the owner's word (2026-11-23): "as soon as there is no food left, leave the cage, get food and come back". Out on
 * foot through a wall's column (cagePlan.ts cageExit: the fewest blocks to dig, the nearest): to the stand inside it, its
 * blocks dug, out onto the floor outside (down a drop of up to EXIT_DROP). A flight (the owner's: from a group away first,
 * through them): no stop for a blaze at hand (the server test: walks that fought 5 or 6 blazes at hand never arrived).
 * Still in the farm's phase (the reflexes stand back: in the closed room a group's flight has nowhere to go); they are
 * back once the call returns. The cage is not taken down: the next call walks in by the opening and closes it.
 */
async function leaveCage(ctx: ActionContext, plan: CagePlan, walledIn = false): Promise<{ left: boolean; text: string; out?: V3 }> {
  const { bot } = ctx;
  const kindAt = exitKinds(bot);
  // Walled in by an emergency that ended at the reserve: out from that stand, its walls kept between the bot and the blazes.
  // 9r: with the middle wall, a column in the bot's own half before one through the opening (cageExits' walk); walled in
  // with no way out from where it stands, the nearest as when not walled in.
  let exits = cageExits(plan.interior, kindAt, feetCell(bot), walledIn ? feetCell(bot) : undefined, plan.split);
  if (!exits.length && walledIn) exits = cageExits(plan.interior, kindAt, feetCell(bot), undefined, plan.split);
  if (!exits.length) return { left: false, text: "not left: no wall with a floor outside it to leave by on foot" };
  // The next way out when a stand cannot be reached (blocks of its own between: the review's test, the leave from an open
  // cage with an emergency's walls kept in it), up to three; 9r: and when the walk out of a column dug open did not get out
  // (the healed leave at the near spawner, blazeCage.itest on 0b9ca73: "not out at (16707, 61, 14570) (2 dug)").
  const shell = { x0: plan.interior.x0 - 1, x1: plan.interior.x1 + 1, y0: plan.interior.y0 - 1, y1: plan.interior.y1 + 1, z0: plan.interior.z0 - 1, z1: plan.interior.z1 + 1 };
  let text = `not at the wall's inside at (${exits[0].inner.x}, ${exits[0].inner.y}, ${exits[0].inner.z}) nor at the next ${Math.min(2, exits.length - 1)}`;
  let lastOut: V3 | undefined;
  for (const exit of exits.slice(0, 3)) {
    if (!(await walkTo(ctx, exit.inner, 6000))) continue;
    const at = `(${exit.out.x}, ${exit.out.y}, ${exit.out.z})`;
    let dug = 0;
    for (const w of [exit.head, exit.feet]) {
      for (let i = 0; i < 3 && kindAt(w) !== "open"; i++) {
        throwIfAborted(ctx);
        const block = bot.blockAt(new Vec3(w.x, w.y, w.z));
        if (block && (await digBack(ctx, block))) dug++;
      }
    }
    // Near the cell outside (a drop may land a block off it), the shell left behind.
    const usual = bot.pathfinder.movements;
    bot.pathfinder.setMovements(cageMovements(usual, EXIT_DROP));
    let why = "";
    try {
      await runGoal(ctx, new goals.GoalNear(exit.out.x, exit.out.y, exit.out.z, 1), 10000, `out of the cage to ${at}`).catch((error: unknown) => {
        if (error instanceof ActionError && error.code === "aborted") throw error;
        why = error instanceof Error ? error.message.slice(0, 120) : String(error).slice(0, 120);
      });
    } finally {
      bot.pathfinder.setMovements(usual);
    }
    if (!inBox(feetCell(bot), shell)) return { left: true, text: `left the cage through its wall to ${at} (${dug} dug)`, out: exit.out };
    text = `not out at ${at} (${dug} dug${why ? `; ${why}` : ""})`;
    lastOut = exit.out;
  }
  return { left: false, text: `not left: ${text}`, ...(lastOut ? { out: lastOut } : {}) };
}

async function digBack(ctx: ActionContext, block: Block): Promise<boolean> {
  const { bot } = ctx;
  const pick = ["netherite_pickaxe", "diamond_pickaxe", "iron_pickaxe", "stone_pickaxe", "golden_pickaxe", "wooden_pickaxe"].find((p) => inventoryCount(bot, p) > 0);
  try {
    await ctx.hand.run(async () => {
      if (pick) await equipUnlocked(ctx, pick);
      await guarded(ctx, bot.dig(block, true), { timeoutMs: 10000, what: `digging ${block.name} back` });
    });
    return true;
  } catch (error) {
    if (error instanceof ActionError && error.code === "aborted") throw error;
    return false;
  }
}

/**
 * The cage's own blocks dug back from inside (the ones the body placed in its shell and on the
 * spawner, by any call: placed.ts keeps them): the block on the spawner and the walls, the roof, the
 * way in last; how many. Not for use among a spawning spawner (5w: its final server test burned to
 * death digging the cage down with the spawner on): the default leaves the cage.
 */
async function takeDown(ctx: ActionContext, plan: CagePlan): Promise<number> {
  const { bot } = ctx;
  const cells = [...shellOf(plan.interior).map((c) => c.pos), { x: plan.spawner.x, y: plan.spawner.y + 1, z: plan.spawner.z }, ...(plan.split?.wall.filter((p) => p.y !== plan.spawner.y + 1 || p.x !== plan.spawner.x || p.z !== plan.spawner.z) ?? [])].filter((p) => placedAt(bot, new Vec3(p.x, p.y, p.z)));
  const rank = (p: V3): number => {
    const c = plan.cells.find((x) => key(x.pos) === key(p));
    if (c?.role === "entrance") return 3;
    // 9r: the middle wall first (from inside, the room whole round it).
    if (inMiddleWall(plan, p)) return 0;
    return p.y >= plan.interior.y1 + 1 ? 2 : 1;
  };
  const order = [...cells].sort((a, b) => rank(a) - rank(b));
  let dug = 0;
  const until = Date.now() + 90000;
  const weapon = chooseWeapon(bot);
  const swing = { at: 0 };
  for (const p of order) {
    if (Date.now() > until) break;
    throwIfAborted(ctx);
    // The spawner spawns on while the bot digs (the server test: down to health 4.5 digging 65): a blaze at hand first.
    for (let i = 0; i < 40 && weapon; i++) {
      const blaze = foesOf(bot, plan).find((b) => entityInReach(bot, b).ok);
      if (!blaze) break;
      await strikeFoe(ctx, blaze, weapon, swing);
      await sleep(ctx, 100);
    }
    const block = bot.blockAt(new Vec3(p.x, p.y, p.z));
    if (!block || !fullCube(block)) continue;
    if (block.position.offset(0.5, 0.5, 0.5).distanceTo(eyesOf(bot)) > 4.3 || acrossTheWall(plan, bot, p)) {
      const stand = nearestStand(plan, liveWorld(bot), { x: p.x + 0.5, y: p.y, z: p.z + 0.5 }, true);
      if (stand) await walkTo(ctx, stand, acrossTheWall(plan, bot, stand) ? CROSS_WALK_MS : 2500);
    }
    if (await digBack(ctx, block)) dug++;
    await sleep(ctx, 20);
  }
  // The drops inside picked up on the way out.
  await sleep(ctx, 500);
  return dug;
}
