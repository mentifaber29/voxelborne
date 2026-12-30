// The food for the Nether in one go (round 6n). The owner, 2026-11-21 (translated): "once the agent has all
// its standard gear, it can go up first and farm food, not that it somehow always fetches only one piece of
// food and then goes back to the portal." The gate (netherKit.ts) wants 32 meals; in whole runs from nothing
// food was the brake: a run had the full gear by minute 52 and sat at about 20 meals for four hours, and z1c
// had 6 to 8 raw meat at most (docs/phases/6l.md). The shortage is getting the meat, not cooking it: the body
// cooks carried raw meat itself (cook.ts) whenever it waits.
//
// So one call, as a player does it: by day at the surface (climbing up first when below ground), the bot
// looks round, kills the grown cows, pigs, sheep, chickens and rabbits in sight and picks up their drops,
// takes the food that costs a few steps (melons, ripe berries, carrots, potatoes, beetroots, apples and food
// lying on the ground; wheat and hay when a crafting table is at hand, for bread), and when nothing is left in
// sight walks on outward over open ground to ground it has not looked over yet: the areas it looked over are
// kept (16-block chunks, per bot, from one call to the next), and a leg goes the way with the most of them
// still fresh, open ground in sight and no water. The meat is cooked at the end in one batch, with 6l's
// station and fuel (cook.ts's wait), and the call ends at the target (GATHER_MEALS: 64, a stock for the whole run and a margin
// of 8 for what the bot eats on the way back down; the owner's 64 of 2026-11-22, the gate KIT_FOOD 16), at its time, at dusk, or in danger. Never at low health or with
// hostiles about (the safety rule, every 100 ms); the reflexes (the flight from groups and from drowned, the
// shield by the mob's kind) interrupt the call as any program, and the next call goes on where this one was.
//
// 6o (the owner, 2026-11-21): the gate is 16 and the target 24; the danger by what is worn (gearDanger.ts:
// armoured, mobs far off neither stop it nor send it away, the reflexes take what comes near; bare, a shooter
// only within its reach); coal first for the cooking (the coal ore in sight before a tree; below ground the coal
// only, no climb for wood); at dusk no "dig in and wait": the night's work below ground, the call again by day;
// and in the Nether the owner's fallback, a lone hoglin's porkchops (netherFood, at the end of the file).
//
// Not breeding: the owner, 2026-11-21: the agent does not breed animals.
// The chickens (the owner, 2026-11-21): the chicken watcher (chickens.ts) is never held off, and
// in the call a chicken in sight is always killed and its feathers picked up, whatever the meals carried: they
// are prey here like the rest, and a call that ends at its target still takes the chickens in sight. 11l: the watcher
// runs in an End run only (chickens.ts); the call's own last hunt (huntChickens below) stays in any task: its prey.
//
// Vanilla: what is hunted and taken is what the eyes see (in the vanilla profile; sight.ts), each action goes
// through the reach-and-sight rule of attack and mine, and the legs are the body's own goTo.
//
// 9b (z7c-s1, 32.7 min, slain by a zombie): hurt to 13.3 before its first food, nothing to eat and the hunger bar at 15
// (vanilla heals by itself only from 18), the call waited 40 s for health 16 that could never come, stopped "low health"
// and told the model to heal first; it waited, the night came, it died. So while the body cannot heal (no food it eats
// carried, the bar under 18: huntFloor) the call's rule holds under HUNT_FLOOR, not SAFE_HEALTH: the food is the healing.
// The hostiles are kept clear of as ever; a heal wait ends as soon as the body can no longer heal.
//
// 17d (z17d-s5, 52.9 min, slain by a zombie; docs/phases/17d.md): a desert shore, no armour, almost no food all run; a
// parched's arrows left it at 3 at night, break_off walled it in until the day. At 40.4 min, by day, at health 3 and the bar 6
// with nothing to eat, the call stopped at once "too hurt to hunt (health 3/20, under 8) and nothing to heal with"; the model's
// own tries (salmon under water, squid) got one fish in 13 minutes at health 3; at 50.0 min, the night begun, the call stopped
// "night" ("below ground by preference"), the model dug a stair at 3, and a zombie in the cave it opened killed it. The owner
// (2026-12-02, translated): "too hurt to hunt, so to gather food: that lock makes no sense either, how else is he supposed
// to heal himself up? He should not seek fights with hostile mobs, yes, but gathering food should work quite normally, with so
// little health though really only by day; if it is night, with so little health he has to wall himself in right away."
// So (lowHuntKnobs):
// by day, while the body cannot heal, the call gathers at any health (no floor; the hostiles' rules hold as ever: kept clear
// of, no fight sought); too hurt for the night (tooHurtBy: under HUNT_FLOOR, nothing that heals) no hunt at night, in full gear
// neither, and at night at the surface the body walls itself in at once until the day (judgeLowNight: the reflex's walls of
// break_off and 7r's hold in them, reflexes.ts).
//
// 20g2 (docs/phases/20g2.md; 20g's 14i neighbour, z13d-s4's stronghold column in the sea): begun in the water with raw meat and
// no furnace, the stone for one (fetchStone: the stone in sight within 32, the sea floor's from the water) came before 6t's way
// out of the water, so the call dove for the floor's stone until the air reflex cut the program (air 6 of 20, down to y 49),
// and every next call the same. The owner's word of 2026-12-04 (on 20g's question 12): "out of the water first";
// it never dives for the sea floor's stone; a model's own mc.gatherFood() the same. So (waterFirstKnobs.on, GATHER_WATER_FIRST=off:
// the line): a fetch of stone or fuel due with the bot in the water, 6t's one way out of the water first; still in the water,
// no fetch; and the stone and the coal ore fetched are never blocks water touches (blocks.ts underWater: a sea's, a lake's or
// a river's bed or bank under its surface), taken on land.
//
// 20g3 (docs/phases/20g3.md): 20g2's skip also left a river's or a lake's bank stone that a player takes from dry land without
// diving (20g2's open point 2). The owner's word of 2026-12-05 (on 20g2's question 2): avoid it only where he would
// have to swim for it. So (wetBankKnobs.on, GATHER_WET_BANK=off: 20g2's skip of every cell water touches): a stone or coal ore
// block water touches is fetched when a dry stand has it in reach and in sight from the eyes (bankStands: swim.ts dryStand, the
// eyes within REACH of its middle as mine's own walk ends, vanilla.ts blockSight from them) and the walk to that stand steps
// into no water (toBankStand); one that needs a swim or a stand in the water stays skipped, as 20g2 built it (the dives at the
// beach). A block is fetched for its drop: one whose drop only a swim takes (held on the bottom by the falling water that
// fills its cell, or floating below a bank higher than the water: dropFromLand) is skipped too, and a drop is taken from
// land only (collect's dryPickup).
//
// 21e (docs/phases/21e.md, floodClimb.ts; z21d, 21.2 min): the climb dug the block under a waterlogged glow lichen on a
// flooded cave's floor, the cave's water came down its shaft, the walk rose into the cave and the bot never got out. The
// owner's word of 2026-12-06: a flooded cave met on the way up is not risen through. So each stage of the climb runs under
// the flood watch (floodClimbKnobs.on): water over the head under cover stops it, the opening is closed over the head, the
// way goes sideways and up there (floodTurn); and while the climb is under way the walk digs no block a waterlogged block
// touches (floodClimbKnobs.waterlogged, nav.ts's climbDigRule).
//
// gf1 (docs/phases/gf1.md, gatherSurface.ts; z22a at 100.0 min, z21c at 100.2, z21e at 7.9): a leg whose end had no height (no open
// ground in sight that way: the column at any height) was walked down a cave mouth to a cell of that column deep under its top
// (z22a: 51 under, then 50 s of climb; z21c: 67 under a mountain's top, stuck at pointed dripstone, 3 minutes of climb). The owner's word
// of 2026-12-07: in mc.gatherFood the bot stays at the surface, never deep into caves. So (surfaceKnobs.on, GATHER_SURFACE=off: the
// line): that leg's end is the column's top with its height (surfaceEnd, within 24 of the feet as before); the call's walks from
// the surface (a leg; to prey and its fight; to a plant; to food lying; away from a hostile) take no step below the surface (under
// three full blocks or more, or under y 56: keepToSurface), the leg's heading left for another when there is no such way; and prey,
// plants and food lying below the surface are not chosen (down a cave mouth in sight: not followed in). The climb up from below
// ground stays as it was.
//
// 24d (docs/phases/24d.md; z24a, a cold world, the 4 h stage cut with no Nether): 95 minutes of calls toward the Nether's 40 on a
// peninsula among the sea (85 to 241 min), 28 meals eaten and some 2 gathered, the stock from 36 down to 5. Read from the trace
// and the world: (1) a leg's end in sight was any cell of grazing ground with no full block over it, and the sight's rays pass
// water and ice: 25 of 743 ends lay on the sea's or a frozen lake's floor some 7 under, and the walk dove there until the air
// reflex cut the call (16 times, 9.7 to 215.8 min; four calls ended "in the water"). (2) The chunks of the sea 24 to 72 off stayed
// fresh (a walk never comes within 32 of their middles), so the legs went back and forth along the coast toward them (85.8 to 94.7
// min: eight points round and round), and once the ground near was looked over (a chunk in eight fresh at most, 222.4 min) the way
// out from the middle of all the run had looked over (at (700, 303), by the bed and the first forest, north of the peninsula)
// pointed south into the sea from anywhere on it, while 72 to 160 off north-west 27 chunks of 32 were fresh land: calls of 59 to
// 72 legs, some 2,000 blocks, 0 to 7 new chunks and 0 or 1 kill each, 2 or 3 meals eaten on each, told "it goes on outward from
// here". So (huntedOutKnobs): a leg's end in sight is a dry stand (swim.ts dryStand); the sea's chunks in sight are looked over;
// with the ground 24 to 72 off thin (no heading with half its chunks fresh), the heading weighs the fresh chunks out to FRESH_FAR
// the ways the eyes see land, not the way out from the middle; and LOOKED_LEGS legs with nothing new end the call "hunted out"
// (not while raw meat waits for the stone or fuel to cook it), with words that say a call here again finds nothing new.
//
// 24d2 (docs/phases/24d2.md), the owner's word of 2026-12-08 after z24a and 24d: when gathering food the bot avoids the oceans
// and stays on land (on land there is food almost everywhere), walks out of a desert rather than staying in it, and begun on the
// water looks for land and hunts there. Read from z24a: 63 of the 168 legs walked in the hunting ground's box set out over a
// sector the look round saw as mostly water (the coast's loops), and legs were rowed by boat inside the call; from z23d at 15.5
// min: 13 legs into the badlands, 0 kills, the open-ground weight counting sand and red sand as grazing land. So, each behind its
// knob (onLandKnobs): `stay`, no heading the eyes see as mostly water while one over land is open (shutHeadings: a sector's
// columns in sight by their highest cell, WATER_MOST of them water), no leg's end and no prey across WATER_GAP or more of water on
// the straight way, no boat on a leg, and "hunted out" sends the model on over land; `desert`, sand, red sand and their kin are
// barren (not grazing ground), and in a desert (the F3 line's biome at the feet, or mostly barren ground in sight) the heading
// goes toward the green ground in sight, straight on where none is, and at its edge none goes in while a way over other ground
// is open; `landFirst`, begun in the water with no land in a swim's reach (6t's 64), the land in sight out to LAND_LOOK (the
// look round's columns, landTarget) is swum or rowed to first.
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { countMeals, mealValue } from "../core/meals";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { FLOAT_DEPTH, collect, floatsAt, inPickupReach, mine, placeNearby, underWater, withNoWaterSteps, type CollectOptions } from "./blocks";
import { biomeAtFeet } from "./biome";
import { holdsWater } from "./breathing";
import { huntChickens, isChick, CHICKEN_CUT_RANGE } from "./chickens";
import { attack } from "./combat";
import { throwIfAborted, waitFor, type ActionContext } from "./context";
import { COOK_MS, PLACE_MIN, atHand, cookLoad, fuelCovers, cookQuietMs, cookingWait, rawCarried, reclaimLoad, stationPlan, stationsNear, takeUpAtStation } from "./cook";
import { craft } from "./crafting";
import { ActionError } from "./errors";
import { chooseFood } from "./food";
import { COMPASS, headingVector } from "./fortressSearch";
import { COAL_ORES } from "./vein";
import { cheapWay, wayTo } from "./loot";
import { REACH, defaultNavTimeout, goTo, goWithinReach, runGoal } from "./nav";
import { GATHER_MEALS, KIT_FOOD } from "./netherKit";
import { aheadWords, foodAheadNow, type FoodAhead } from "./netherOut";
import { firstWayWords, netherFoodGateOf } from "./netherFirstFood";
import { inSightOnly, perceptionOf, seenNow } from "./perception";
import { blockInSight, cellInfo, entityInSight, eyePosition, visibleSurface, type SeenCell } from "./sight";
import { isDead } from "./threats";
import { SAFE_HEALTH, safetyOf, whileSafe } from "./tidy";
import { armouredNow, fullGearNow, gatherDanger, gatherUnsafe } from "./gearDanger";
import { drainShaft, fallingOver, straightUpClear } from "./climbOut";
import { floodTurn, newFloodMemory, setClimbing, watchedForFlood } from "./floodClimb";
import { SEA_NEAR, openAndRise, seaColumn, seaRiseKnobs, seaStep, type SeaColumn } from "./seaRise";
import { inside, zoneNear } from "./monument";
import { carriesPickaxe } from "./pickaxePlan";
import { pillar } from "./pillar";
import { boxCells, boxInWater, dryStand, nearestLand, outOfWater } from "./swim";
import { blockSight, eyesAt, eyesOf } from "./vanilla";
import { BEAR_CLEAR, bearFamilies, clearOfBears, headingsTowardBears, type FamilyMember } from "./bears";
import { inOutpostZone, outpostHeadings } from "./outpost";
import { bastionHeadings, inBastionZone } from "./bastion";
import { ROOM_RESERVE } from "./roomChoice";
import { backPending, freeSlotsOf, makeRoom, roomForItem, roomThrownSince, roomWords, throwBack, withRoomPurpose, type RoomMade } from "./makeRoom";
import { waitingOnPurpose } from "./standstill";
import { bucketFillWanted, fillBucket } from "./bucketFill";
import { clearStandNear, hurtingBlockKnobs, hurtingCellsNow, outOfHurtingBlock, readerOf } from "./hurtingBlock";
import { belowSurfaceOf, feetCell, keepToSurface, surfaceEnd, surfaceRuleOn, watchOwnDigs, type BelowTest } from "./gatherSurface";

// ---- the bounds -------------------------------------------------------------------------------------

/** The call's time bound by default (a program of timeout_seconds 600 holds it), and at most. */
export const GATHER_SECONDS = 540;
export const GATHER_SECONDS_MAX = 570;
/** Prey in sight this near is hunted; a leg's walk stops for prey in sight this near. */
export const HUNT_SIGHT = 48;
export const PREY_STOP = 28;
/** Prey no more than this above or below the feet (a cow up a cliff costs a climb). */
export const PREY_DY = 10;
/** Food on plants in sight this near, food lying on the ground this near (the game draws an item within 16). */
export const FORAGE_SIGHT = 24;
export const ITEM_SIGHT = 16;
/** Chunks whose middle is within this of a look round count as looked over (open ground: a cow is drawn within 68). */
export const LOOKED_RADIUS = 32;
/** A leg's length, and the band of fresh ground weighed for its heading. */
export const LEG = 40;
export const FRESH_FROM = 24;
/** 72, not 128: in the band out to 128 nearly every chunk was fresh, and c2's run C (after) went back and forth over its start for nine minutes. */
export const FRESH_TO = 72;
/** Dusk: from here on no hunting (mobs spawn in the dark from about 13,000). Day starts at 0. */
export const DUSK = 12_000;
/** What is set aside of the time and the day for the cooking at the end besides the items' own seconds. */
export const COOK_SLACK_MS = 20_000;
/** Prey or a plant a try did not get is left this long. */
const SKIP_MS = 120_000;
/** One prey's fight, and the walk nearer to far prey. */
const FIGHT_MS = 20_000;
/** At most so many steps in one call (a step: a hunt, a pickup, a leg, a wait). */
const MAX_STEPS = 400;
/** A leg's walk is given this long. */
const LEG_MS = 45_000;
/** Waiting out a hurt or a hostile before walking away from it. */
const WAIT_SAFE_MS = 8_000;
/** Healing: up to this long for health SAFE_HEALTH again (the body eats when hurt). */
const HEAL_MS = 40_000;
/** 9b: vanilla's natural regeneration needs a hunger bar of this or more. */
export const REGEN_FOOD = 18;
/** 9b: while the body cannot heal (huntFloor), the call hunts down to this health, not SAFE_HEALTH. */
export const HUNT_FLOOR = 8;
/**
 * 17d, the owner's word (z17d-s5, the head of this file). `day` (GATHER_LOW_DAY=off: 9b's floor and its stop): by day, while
 * the body cannot heal, the call gathers at any health (huntFloor 0; the hostiles' rules as ever), and too hurt for the night
 * (tooHurtBy) it never hunts at night, in full gear neither. `night` (GATHER_LOW_NIGHT=off: the line's night): too hurt for the
 * night at night at the surface, walled in at once until the day (judgeLowNight, reflexes.ts), and the call's night words say so.
 */
export const lowHuntKnobs = {
  day: (process.env.GATHER_LOW_DAY ?? "on").trim().toLowerCase() !== "off",
  night: (process.env.GATHER_LOW_NIGHT ?? "on").trim().toLowerCase() !== "off"
};
/**
 * 20g2 (the head of this file): out of the water before a fetch of stone or fuel, and no stone or coal ore water touches
 * fetched. GATHER_WATER_FIRST=off: the line (the fetches first, 6t's way out after them).
 */
export const waterFirstKnobs = { on: (process.env.GATHER_WATER_FIRST ?? "on").trim().toLowerCase() !== "off" };
/**
 * 20g3, the owner's word (the head of this file): a stone or coal ore block water touches is fetched from a dry stand that has
 * it in reach and in sight, the walk there stepping into no water; one only a swim or a stand in the water reaches stays
 * skipped. GATHER_WET_BANK=off: 20g2's skip of every cell water touches. Only with waterFirstKnobs.on (20g2's skip at all).
 */
export const wetBankKnobs = { on: (process.env.GATHER_WET_BANK ?? "on").trim().toLowerCase() !== "off" };
/**
 * 24d (the head of this file; docs/phases/24d.md): a cold world's ground hunted out round the sea. `dryEnd` (GATHER_DRY_END=off:
 * the line): a leg's end in sight is a cell a player stands on out of the water (swim.ts dryStand), not the floor of the sea or
 * a lake seen through its water or ice. `seaLooked` (GATHER_SEA_LOOKED=off): the chunks the look round sees as water only are
 * looked over (nothing a walker takes is there). `farFresh` (GATHER_FAR_FRESH=off): with the ground 24 to 72 off thin (no heading
 * not blocked with NEAR_THIN of its chunks fresh), the heading weighs the fresh chunks 72 to FRESH_FAR off the ways the eyes see
 * land, not the way out from the middle.
 * `lookedStop` (GATHER_LOOKED_STOP=off): LOOKED_LEGS legs in a row with no new ground and no food end the call ("hunted out").
 */
export const huntedOutKnobs = {
  dryEnd: (process.env.GATHER_DRY_END ?? "on").trim().toLowerCase() !== "off",
  seaLooked: (process.env.GATHER_SEA_LOOKED ?? "on").trim().toLowerCase() !== "off",
  farFresh: (process.env.GATHER_FAR_FRESH ?? "on").trim().toLowerCase() !== "off",
  lookedStop: (process.env.GATHER_LOOKED_STOP ?? "on").trim().toLowerCase() !== "off"
};
/** 24d (farFresh): how far the fresh ground is weighed when little is left 24 to 72 off (the client draws the world some 160 round). */
export const FRESH_FAR = 160;
/** 24d (farFresh): the ground 24 to 72 off is thin when no heading not blocked has this share of its chunks fresh (z24a: 1/8 at best). */
export const NEAR_THIN = 0.5;
/** 24d (lookedStop): legs walked in a row with no chunk not looked over before and no food taken, and the call ends. */
export const LOOKED_LEGS = 6;
/** 24d (seaLooked): a chunk with at least so many cells of water or ice in sight and no dry ground in sight is the sea's. */
export const SEA_CELLS = 8;
/**
 * 24d2, the owner's word of 2026-12-08 (the head of this file). `stay` (GATHER_STAY_ON_LAND=off: the line): no heading whose
 * sector the look round sees as mostly water while one over land is open (mostlyWater, wetHeadings); no leg's end and no prey
 * across WATER_GAP or more of water on the straight way (waterRunOnLine); no boat on a leg; "hunted out" sends the model on
 * over land; and on a peninsula (the owner's word of the same day), water on every side ahead turns the leg back over the land
 * (turnedBack), its way back's BACK_LEGS legs on straight and not idle, and the far band's fresh chunks past the end of the land
 * in sight draw no leg (landEnds). `desert` (GATHER_OUT_OF_DESERT=off): sand, red sand and
 * their kin are barren, not grazing ground (BARREN), and where the eyes see mostly barren ground or the F3 line's biome is a
 * desert's (desertNow), the heading goes toward the green ground in sight (greenPull; out to LAND_LOOK when none is within 72),
 * straight on where none is; at a desert's edge no heading into it while one over other ground is open (barrenHeadings); a
 * leg's end on green ground before sand (endScore). `landFirst` (GATHER_LAND_FIRST=off): in the water with no way out onto
 * land within a swim's reach (6t), the land in sight farther off (landTarget: the look round out to LAND_LOOK) is swum or rowed
 * to first.
 */
export const onLandKnobs = {
  stay: (process.env.GATHER_STAY_ON_LAND ?? "on").trim().toLowerCase() !== "off",
  desert: (process.env.GATHER_OUT_OF_DESERT ?? "on").trim().toLowerCase() !== "off",
  landFirst: (process.env.GATHER_LAND_FIRST ?? "on").trim().toLowerCase() !== "off"
};
/** 24d2 (stay): a heading is mostly water when more than this share of its columns in sight (WET_MIN_COLS or more) are water. */
export const WATER_MOST = 0.5;
export const WET_MIN_COLS = 24;
/** 24d2 (stay): the outer part of a heading's sector in sight (OUTER_FROM to 72 off): mostly water there, the land ends that way. */
export const OUTER_FROM = 40;
/** 24d2 (stay): a stretch of water this long on the straight way to a leg's end or to prey is not crossed (nav.ts SWIM_ACROSS_FROM: where a walk swims). */
export const WATER_GAP = 8;
/** 24d2 (stay, the peninsula): the legs back over the land from the water that are not idle (LOOKED_LEGS's count), at most. */
export const BACK_LEGS = 8;
/** 24d2 (stay): the ends in sight weighed against the water at most, the best first (the rest of a sector cut off: none of them). */
const WET_ENDS = 64;
/** 24d2 (desert): the eyes see a desert when more than this share of the land columns in sight (DESERT_MIN_COLS or more) are barren. */
export const BARREN_MOST = 0.5;
export const DESERT_MIN_COLS = 48;
/** 24d2 (desert): green ground in sight pulls the heading once a sector has this many green columns; the pull's weight, and straight on with none. */
export const GREEN_MIN = 12;
export const GREEN_PULL = 4;
export const DESERT_STRAIGHT = 2;
/** 24d2 (landFirst): the look for land from the water reaches this far (the client draws the world some 160 round). */
export const LAND_LOOK = 160;
/**
 * 24d2 (landFirst): land is a mass of this many land columns in sight within LAND_SPREAD of the one chosen (an eighth of its
 * distance where that is more: the look's rays lie farther apart far off), not a rock in the sea.
 */
export const LAND_MASS = 6;
export const LAND_SPREAD = 8;
/** 24d2 (landFirst): the look round's rays for land far off, and the swim's time there at most (some 160 blocks at 2 a second). */
export const LAND_RAYS = 20000;
export const LAND_SWIM_MS = 120_000;
/** 20g3: the stands a walk to the bank is given as goals at most, the nearest to the bot. */
const BANK_GOALS = 8;

type BlockAt = (p: Vec3) => Block | null;

/**
 * 20g3: the dry stands from which a player mines the block in `cell` (stone or coal ore water touches) from land, nearest to
 * `from` first: a cell to stand in out of the water (swim.ts dryStand: the body fits, no water at the feet, the head or the
 * floor, the floor a full block), not on the cell itself, whose eyes are within REACH (4) of the cell's middle, as mine's own
 * walk ends (nav.ts GoalReach), and see a face of it (`sees`, vanilla.ts blockSight from those eyes: in reach, nothing solid in
 * between; water hides nothing from a player's crosshair). None: it needs a swim or a stand in the water.
 */
export function bankStands(blockAt: BlockAt, sees: (eye: Vec3, cell: Vec3) => boolean, cell: Vec3, from: Vec3Like): Vec3[] {
  const middle = cell.offset(0.5, 0.5, 0.5);
  const found: Array<{ stand: Vec3; d: number }> = [];
  for (let dy = -5; dy <= 2; dy++) {
    for (let dx = -REACH; dx <= REACH; dx++) {
      for (let dz = -REACH; dz <= REACH; dz++) {
        const stand = cell.offset(dx, dy, dz);
        const eye = eyesAt(stand);
        if (eye.distanceTo(middle) > REACH) continue;
        if (dx === 0 && dz === 0 && dy === 1) continue;
        if (!dryStand(blockAt, stand) || !sees(eye, cell)) continue;
        found.push({ stand, d: Math.hypot(stand.x + 0.5 - from.x, stand.y - from.y, stand.z + 0.5 - from.z) });
      }
    }
  }
  return found.sort((a, b) => a.d - b.d).map((f) => f.stand);
}

const HORIZONTAL = [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)];
const waterSource = (b: Block | null): boolean => b?.name === "water" && Number((b as unknown as { getProperties(): { level?: number } }).getProperties().level ?? 0) === 0;

/**
 * 20g3: where the drop of the block in `cell` (water touches it) comes to rest once it is dug and the water runs in, as the
 * game makes the cell's water (two water sources beside it and a floor under it: a source; water over it: falling water;
 * water beside it: flowing) and moves an item in it: in a source or flowing water it rises to just under the top of its
 * column (blocks.ts floatsAt); falling water (no source beside it but one, water over it) pushes it down and holds it on
 * the bottom (the drill: the drops of the bank's lower stones, under the dug upper ones, lay 2 under the bank's stands for 8 s
 * and more); with water under it only, it falls into that water and floats there.
 */
export function dropRest(blockAt: BlockAt, cell: Vec3): Vec3 {
  const middle = (y: number): Vec3 => new Vec3(cell.x + 0.5, y, cell.z + 0.5);
  const sides = HORIZONTAL.map((d) => blockAt(cell.plus(d)));
  const below = blockAt(cell.offset(0, -1, 0));
  const source = sides.filter(waterSource).length >= 2 && (below?.boundingBox === "block" || waterSource(below));
  if (!source && holdsWater(blockAt(cell.offset(0, 1, 0)))) return middle(cell.y);
  if (source || sides.some(holdsWater)) {
    // The cell's water and the column over it: the drop floats under the top of it.
    let top = cell.y;
    while (top < cell.y + 16 && holdsWater(blockAt(new Vec3(cell.x, top + 1, cell.z)))) top++;
    return middle(top + FLOAT_DEPTH);
  }
  if (holdsWater(below)) return floatsAt(blockAt, middle(cell.y - 1));
  return middle(cell.y);
}

/**
 * 20g3: whether the drop of the block in `cell` is taken from land: a dry stand (swim.ts dryStand; not the cell's own top, its
 * floor goes) from which it lies or floats where it comes to rest (dropRest) in the game's pickup reach (blocks.ts
 * inPickupReach). Not from a bank higher than the water's top (the pickup reaches 0.75 under the feet), nor a drop held on the
 * bottom: those need a swim.
 */
export function dropFromLand(blockAt: BlockAt, cell: Vec3): boolean {
  const rest = dropRest(blockAt, cell);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      for (let y = Math.ceil(rest.y - 2.2); y <= Math.floor(rest.y + 0.6); y++) {
        const stand = new Vec3(cell.x + dx, y, cell.z + dz);
        if (dx === 0 && dz === 0 && y <= cell.y + 1) continue;
        if (dryStand(blockAt, stand) && inPickupReach({ x: stand.x + 0.5, y: stand.y, z: stand.z + 0.5 }, rest)) return true;
      }
    }
  }
  return false;
}

function seesFrom(bot: Bot): (eye: Vec3, cell: Vec3) => boolean {
  return (eye, cell) => "sight" in blockSight(bot.world, eye, cell);
}

/**
 * 20g3 (collect's skipCell.before): before a block water touches is mined, onto a dry stand that has it in reach and in sight
 * (bankStands) by a walk that steps into no water, unless the bot stands dry where it is mined from already. Never from on it:
 * in the drill's first reps the bot stood on a bank stone (the walk's sprint slid it on past its stand, onto the cell's top)
 * and mined it from there, dropped into its cell and the water ran in. So the walk goes without sprint or jumps and never over
 * the cell's top (blocks.ts withNoWaterSteps), and a walk that still ends on it or in the water is no stand. No stand, or no
 * such walk: unreachable, and collect skips it. A dry block: nothing (mine's own walk as ever).
 */
async function toBankStand(ctx: ActionContext, cell: Vec3): Promise<void> {
  const { bot } = ctx;
  if (!underWater(bot, cell)) return;
  const blockAt: BlockAt = (p) => bot.blockAt(p);
  const top = cell.offset(0, 1, 0);
  const standsWell = (): boolean => {
    const feet = bot.entity.position.floored();
    const dry = !holdsWater(blockAt(feet)) && !holdsWater(blockAt(feet.offset(0, 1, 0))) && !holdsWater(blockAt(feet.offset(0, -1, 0)));
    const onIt = boxCells(bot.entity.position).some((c) => c.x === top.x && c.z === top.z && c.y === top.y);
    return dry && !onIt && bot.entity.onGround;
  };
  const eyes = eyesOf(bot);
  if (standsWell() && eyes.distanceTo(cell.offset(0.5, 0.5, 0.5)) <= REACH && "sight" in blockSight(bot.world, eyes, cell)) return;
  const name = blockAt(cell)?.name ?? "the block";
  const where = `(${cell.x}, ${cell.y}, ${cell.z})`;
  const stands = bankStands(blockAt, seesFrom(bot), cell, bot.entity.position).slice(0, BANK_GOALS);
  if (stands.length === 0) throw new ActionError("unreachable", `${name} at ${where}: water touches it, and no dry stand has it in reach and in sight`);
  await withNoWaterSteps(
    bot,
    () => runGoal(ctx, new goals.GoalCompositeAny(stands.map((s) => new goals.GoalBlock(s.x, s.y, s.z))), defaultNavTimeout(bot.entity.position.distanceTo(cell)), `to a dry stand for ${name} at ${where} (no step into the water)`),
    (c) => c.equals(top)
  );
  await waitFor(ctx, () => bot.entity.onGround && Math.hypot(bot.entity.velocity.x, bot.entity.velocity.z) < 0.01, 1000, 50);
  if (!standsWell()) throw new ActionError("unreachable", `${name} at ${where}: the walk to a dry stand for it ended on it or in the water`);
}

/**
 * 20g2: the cells a fetch of stone or coal skips (waterFirstKnobs.on): water touches them. 20g3 (wetBankKnobs.on): and no dry
 * stand has them in reach and in sight (bankStands), or their drop is not taken from land (dropFromLand: it would need a swim
 * too); one that has both is walked to first, with no step into the water (toBankStand), and its drops are taken from land
 * only (collect's dryPickup, for the blocks water touches: the drop of a block mined at the water's edge floats in the water,
 * and the pickup's own walk swam for it).
 */
function dryOnly(ctx: ActionContext): Pick<CollectOptions, "skipCell" | "dryPickup"> {
  const { bot } = ctx;
  if (!waterFirstKnobs.on) return {};
  if (!wetBankKnobs.on) return { skipCell: { test: (cell) => underWater(bot, cell), words: "skipped: water touches them (the floor of a sea or a lake is not dived for)" } };
  return {
    skipCell: {
      test: (cell) => {
        const blockAt: BlockAt = (p) => bot.blockAt(p);
        return underWater(bot, cell) && (bankStands(blockAt, seesFrom(bot), cell, bot.entity.position).length === 0 || !dropFromLand(blockAt, cell));
      },
      words: "skipped: water touches them, and they or their drops are not to be had from dry land (not swum or dived for)",
      before: (cell) => toBankStand(ctx, cell)
    },
    dryPickup: true
  };
}

/** Walks away from hostiles in one call before it stops in danger. */
const AVOID_MAX = 3;

/** The meals one grown animal gives on average (its raw meat cooked): cow and pig 1 to 3, sheep 1 to 2, chicken 1, rabbit 0 or 1. */
export const PREY_MEALS: Readonly<Record<string, number>> = { cow: 2, mooshroom: 2, pig: 2, sheep: 1.5, chicken: 1, rabbit: 0.5 };
/** The owner's rule: chickens always (feathers for arrows), so they weigh more than their meat. */
export const CHICKEN_BONUS = 1;
/** Blocks a fight costs besides the walk (the chase, the drops). */
const FIGHT_BLOCKS = 8;

// ---- pure: the target, the choice of prey and plants, the heading, the next step ---------------------

/** The meals asked for: GATHER_MEALS by default; a whole number from 1 to 256, else refused. */
export function mealsTarget(asked: unknown): number {
  if (asked === undefined || asked === null) return GATHER_MEALS;
  if (typeof asked !== "number" || !Number.isInteger(asked) || asked < 1 || asked > 256) throw new ActionError("invalid_argument", `meals must be a whole number from 1 to 256, got ${JSON.stringify(asked)}`);
  return asked;
}

/** The time bound in seconds: GATHER_SECONDS by default, 30 to GATHER_SECONDS_MAX. */
export function gatherSeconds(asked: unknown): number {
  if (asked === undefined || asked === null) return GATHER_SECONDS;
  if (typeof asked !== "number" || !Number.isFinite(asked) || asked <= 0) throw new ActionError("invalid_argument", `maxSeconds must be a number of seconds, got ${JSON.stringify(asked)}`);
  return Math.max(30, Math.min(GATHER_SECONDS_MAX, asked));
}

export interface PreySeen {
  id: number;
  name: string;
  distance: number;
  /** Its height over the bot's feet. */
  dy: number;
  baby: boolean;
  /** gf1: it stands below the surface (gatherSurface.ts: under cover or down a cave or a ravine); set by the call's own looks only. */
  below?: boolean;
  /**
   * 24d2 (onLandKnobs.stay): WATER_GAP or more of water lies on the straight way to it (a swim, not a walk along the shore); set
   * by the call's own looks only.
   */
  overWater?: boolean;
}

/** The value of one prey: its meals, a chicken's feathers besides. */
export function preyValue(name: string): number {
  return (PREY_MEALS[name] ?? 0) + (name === "chicken" ? CHICKEN_BONUS : 0);
}

/**
 * Grown prey in sight worth the walk, best first: the meals (and a chicken's feathers) per block walked and fought. gf1: none
 * below the surface (`below`: in sight down a cave mouth, not followed in). 24d2: none across the water (`overWater`).
 */
export function preyOrder(prey: readonly PreySeen[], maxDistance = HUNT_SIGHT): PreySeen[] {
  return prey
    .filter((p) => PREY_MEALS[p.name] !== undefined && !p.baby && !p.below && !p.overWater && p.distance <= maxDistance && Math.abs(p.dy) <= PREY_DY)
    .sort((a, b) => preyValue(b.name) / (b.distance + FIGHT_BLOCKS) - preyValue(a.name) / (a.distance + FIGHT_BLOCKS) || a.distance - b.distance);
}

/** The blocks with food on them a player takes in passing. */
export const FORAGE_BLOCKS = ["melon", "sweet_berry_bush", "carrots", "potatoes", "beetroots", "wheat", "hay_block"] as const;

/**
 * The meals a block in sight gives when taken, by its kind and age (0 when not ripe): a melon 3 to 7 slices, a
 * berry bush 2 or 3 berries ripe (1 or 2 half), carrots and potatoes 1 to 4 (potatoes baked), a beetroot, and
 * wheat (a third of a bread) and hay (9 wheat, 3 bread) only with a crafting table at hand. 8z: by the items' points,
 * as the target counts them (core/meals.ts mealValue: a ripe bush's 2.5 berries 1 meal, not 2.5 against a cow's 2).
 */
export function forageMeals(name: string, age: number | undefined, table: boolean): number {
  const a = age ?? 0;
  switch (name) {
    case "melon":
      return mealValue("melon_slice", 5);
    case "sweet_berry_bush":
      return mealValue("sweet_berries", a >= 3 ? 2.5 : a === 2 ? 1.5 : 0);
    case "carrots":
      return a >= 7 ? mealValue("carrot", 2.5) : 0;
    case "potatoes":
      return a >= 7 ? mealValue("baked_potato", 2.5) : 0;
    case "beetroots":
      return a >= 3 ? mealValue("beetroot") : 0;
    case "wheat":
      return table && a >= 7 ? 1 / 3 : 0;
    case "hay_block":
      return table ? 3 : 0;
    default:
      return 0;
  }
}

/** Food lying on the ground worth a few steps: a meal (8z: by its points), raw meat or fish, a potato; wheat with a table at hand. */
export function groundFoodValue(name: string, table: boolean): number {
  if (/^(beef|porkchop|mutton|chicken|rabbit|cod|salmon|potato)$/.test(name)) return 1;
  if (name === "wheat") return table ? 1 / 3 : 0;
  return mealValue(name);
}

/** The chunk a point is in, as the book of looked-over ground keys it. */
export function areaKey(x: number, z: number): string {
  return `${Math.floor(x / 16)},${Math.floor(z / 16)}`;
}

/** The chunks whose middle is within `radius` of a point: what a look round there looked over. */
export function areasAround(here: { x: number; z: number }, radius = LOOKED_RADIUS): string[] {
  const out: string[] = [];
  for (let cx = Math.floor((here.x - radius) / 16); cx <= Math.floor((here.x + radius) / 16); cx++) {
    for (let cz = Math.floor((here.z - radius) / 16); cz <= Math.floor((here.z + radius) / 16); cz++) {
      if (Math.hypot(cx * 16 + 8 - here.x, cz * 16 + 8 - here.z) <= radius) out.push(`${cx},${cz}`);
    }
  }
  return out;
}

/** The compass index (0 north, clockwise) of the way from `here` to a point. */
export function sectorOf(here: { x: number; z: number }, to: { x: number; z: number }): number {
  const angle = Math.atan2(to.x - here.x, -(to.z - here.z));
  return (((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8);
}

/** The share of the chunks in a heading's sector (FRESH_FROM to FRESH_TO off, or the band given) not looked over yet; 1 with none there. */
export function freshShare(here: { x: number; z: number }, heading: number, looked: ReadonlySet<string>, from = FRESH_FROM, to = FRESH_TO): number {
  let all = 0;
  let fresh = 0;
  for (let cx = Math.floor((here.x - to) / 16); cx <= Math.floor((here.x + to) / 16); cx++) {
    for (let cz = Math.floor((here.z - to) / 16); cz <= Math.floor((here.z + to) / 16); cz++) {
      const mid = { x: cx * 16 + 8, z: cz * 16 + 8 };
      const d = Math.hypot(mid.x - here.x, mid.z - here.z);
      if (d < from || d > to || sectorOf(here, mid) !== heading) continue;
      all += 1;
      if (!looked.has(`${cx},${cz}`)) fresh += 1;
    }
  }
  return all === 0 ? 1 : fresh / all;
}

/** What the eyes see of a heading's sector: open ground, water and woods (cells in sight), and prey seen beyond the hunt's reach. */
export interface HeadingView {
  ground: number;
  water: number;
  woods: number;
  preyFar: number;
  /**
   * 24d2: the columns of the sector (8 to 72 off) by the highest cell of each the look round met: water (water, ice, the sea's
   * plants: columnKind), land (the rest but lava), and of the land the barren and the green.
   */
  wetCols?: number;
  dryCols?: number;
  barrenCols?: number;
  greenCols?: number;
  /** 24d2 (stay): the same water and land columns OUTER_FROM to 72 off: where the land in sight that way ends. */
  outerWet?: number;
  outerDry?: number;
  /** 24d2 (stay): the chunks OUTER_FROM to FRESH_TO off that way are mostly the sea's, as the legs' looks saw it (seaPast). */
  seaPast?: boolean;
}

/** The way out from the ground looked over: from the middle of the chunks looked over to here, or null (none yet, or here is that middle). */
export function outwardOf(here: { x: number; z: number }, looked: ReadonlySet<string>): { x: number; z: number } | null {
  if (looked.size === 0) return null;
  let sx = 0;
  let sz = 0;
  for (const key of looked) {
    const [cx, cz] = key.split(",").map(Number);
    sx += cx * 16 + 8;
    sz += cz * 16 + 8;
  }
  const dx = here.x - sx / looked.size;
  const dz = here.z - sz / looked.size;
  const len = Math.hypot(dx, dz);
  return len < 8 ? null : { x: dx / len, z: dz / len };
}

/**
 * The next leg's heading (the owner's word: outward to ground not hunted yet): the most fresh ground 24 to 72 off
 * (not looked over, 3 times), away from the ground looked over (1.5 times the cosine to the way out from its
 * middle), the most open ground in sight with the least water and woods (1, at OPEN_FULL cells), prey seen far that
 * way (3), on as before (0.5) and not straight back (-1); none blocked from here. Null when every heading is blocked.
 * 24d (huntedOutKnobs.farFresh; z24a at 222.4 min: a chunk in eight fresh 24 to 72 off at best, the way out from the middle of
 * all the run had looked over pointing into the sea, 72 legs back and forth along the coast): with the ground near thin
 * (nearThin), the fresh share is the band's 72 to FRESH_FAR off, only a way the eyes see more ground than water (farWay), and no
 * way out.
 * 24d2 (onLandKnobs, the owner's word of 2026-12-08): `stay`, no heading the eyes see as mostly water while one over land is open
 * (shutHeadings; z24a: 63 of 168 legs in the hunting ground's box set out over a sector the sea fills, the coast's loops among
 * them); `desert` (biome: the F3 line's at the feet), in a desert only the headings with green ground in sight, the most green
 * first (greenPull), and straight on (DESERT_STRAIGHT) where none is in sight; at a desert's edge none into it (barrenHeadings).
 * `back` (stay, the peninsula: on the way back over the land from the water, turnedBack): no way out from the middle of the
 * ground looked over (it points back to the water) and on as before by DESERT_STRAIGHT. With the ground near thin, no far fresh
 * share where the land in sight ends that way (landEnds, stay).
 */
export function chooseHeading(here: { x: number; z: number }, view: readonly HeadingView[], looked: ReadonlySet<string>, previous: number | null, blocked: ReadonlySet<number> = new Set(), biome?: string, back = false): number | null {
  const shut = shutHeadings(view, blocked);
  const far = huntedOutKnobs.farFresh && nearThin(here, looked, shut);
  const out = far || back ? null : outwardOf(here, looked);
  const desert = desertNow(view, biome);
  const pull = desert ? greenPull(view, shut) : null;
  const dry = barrenHeadings(view, shut);
  let best: number | null = null;
  let bestScore = -Infinity;
  for (let i = 0; i < 8; i++) {
    if (shut.has(i)) continue;
    // 24d2: in a desert with green ground in sight, toward it only; at its edge, not into it.
    if ((pull && pull[i] <= 0) || dry.has(i)) continue;
    const v = view[i] ?? { ground: 0, water: 0, woods: 0, preyFar: 0 };
    // As much open ground as a full sector of grazing land shows (OPEN_FULL cells in sight), less for water and woods.
    const open = Math.max(-1, Math.min(1, (v.ground - 1.5 * v.water - 0.5 * v.woods) / OPEN_FULL));
    const h = headingVector(i);
    const outward = out ? h.x * out.x + h.z * out.z : 0;
    const fresh = far ? (farWay(v) && !landEnds(v) ? freshShare(here, i, looked, FRESH_TO, FRESH_FAR) : 0) : freshShare(here, i, looked);
    const on = previous === i ? ((desert && !pull) || back ? DESERT_STRAIGHT : 0.5) : 0;
    const score =
      3 * fresh + 1.5 * outward + open + (v.preyFar > 0 ? 3 : 0) + on - (previous !== null && (previous + 4) % 8 === i ? 1 : 0) + (pull ? GREEN_PULL * pull[i] : 0);
    if (score > bestScore + 1e-9) {
      best = i;
      bestScore = score;
    }
  }
  return best;
}

/**
 * 24d (huntedOutKnobs.lookedStop): the call's stop after `idleLegs` legs in a row with no new ground and no food, or null. Not
 * while PLACE_MIN raw or more wait for the stone or the fuel to cook them (`waiting`: cookingAtHand's stoneShort or fuelShort),
 * which the legs look for too (the server test's stone wall: a fetch with 5 of its 8 cobblestone, then "hunted out" at 185 s with
 * the 6 beef raw, where the line walks on to its time and fetches again). Pure.
 */
export function huntedOut(idleLegs: number, waiting = 0): string | null {
  if (!huntedOutKnobs.lookedStop || idleLegs < LOOKED_LEGS || waiting >= PLACE_MIN) return null;
  return `hunted out: ${idleLegs} legs in a row over ground looked over already, no food in sight`;
}

/** 24d: the ground 24 to 72 off is thin: no heading not blocked has NEAR_THIN or more of its chunks there fresh. Pure. */
export function nearThin(here: { x: number; z: number }, looked: ReadonlySet<string>, blocked: ReadonlySet<number> = new Set()): boolean {
  for (let i = 0; i < 8; i++) if (!blocked.has(i) && freshShare(here, i, looked) >= NEAR_THIN) return false;
  return true;
}

/** 24d: a heading whose far fresh ground is weighed: the eyes see more ground than water that way (not the open sea). Pure. */
export function farWay(v: HeadingView): boolean {
  return v.ground > v.water;
}

/**
 * 24d2 (onLandKnobs.stay, the owner's word on the peninsula): the land ends that way: the heading's columns OUTER_FROM to 72 off
 * are mostly water in sight (mostlyWater's share and count), or its chunks there were seen as the sea's before (seaPast). The far
 * band's fresh chunks beyond (24d's farFresh, 72 to FRESH_FAR off) lie over the sea then, and draw no leg: the drill's tip, the
 * fix's legs north and south-west by turns toward the fresh chunks past the tip's water, six legs over ground looked over and
 * "hunted out" at 38 s. Pure.
 */
export function landEnds(v: HeadingView): boolean {
  return onLandKnobs.stay && (!!v.seaPast || mostlyWater({ ground: 0, water: 0, woods: 0, preyFar: 0, wetCols: v.outerWet ?? 0, dryCols: v.outerDry ?? 0 }));
}

/**
 * 24d2 (onLandKnobs.stay, the peninsula): the land ends that way by what the legs' looks saw of the sea: more than WATER_MOST of
 * the heading's chunks OUTER_FROM to FRESH_TO off are the sea's (seaAreas, kept in the book). The drill's tip at (631, 571): the
 * lobe's hill hides the sea south-west from there (no column of it in sight 40 to 72 off), the legs before saw it from the tip; the
 * fix's legs went north and south-west by turns toward the far band's fresh chunks past it, "hunted out" at 38 s. Pure.
 */
export function seaPast(here: { x: number; z: number }, heading: number, sea: ReadonlySet<string>): boolean {
  if (!onLandKnobs.stay || sea.size === 0) return false;
  let all = 0;
  let wet = 0;
  for (let cx = Math.floor((here.x - FRESH_TO) / 16); cx <= Math.floor((here.x + FRESH_TO) / 16); cx++) {
    for (let cz = Math.floor((here.z - FRESH_TO) / 16); cz <= Math.floor((here.z + FRESH_TO) / 16); cz++) {
      const mid = { x: cx * 16 + 8, z: cz * 16 + 8 };
      const d = Math.hypot(mid.x - here.x, mid.z - here.z);
      if (d < OUTER_FROM || d > FRESH_TO || sectorOf(here, mid) !== heading) continue;
      all += 1;
      if (sea.has(`${cx},${cz}`)) wet += 1;
    }
  }
  return all > 0 && wet > WATER_MOST * all;
}

/** 24d2: what the highest cell of a column the eyes met tells: water, barren ground, green ground, other land, or none of these (lava). */
export type ColumnKind = "water" | "barren" | "green" | "land" | "other";

/** 24d2: the water's cells: water, ice, the sea's plants, lily pads. */
const WATER_TOP = /^(water|bubble_column|kelp|kelp_plant|seagrass|tall_seagrass|ice|packed_ice|blue_ice|frosted_ice|lily_pad|sea_pickle)$/;
/** 24d2 (onLandKnobs.desert): barren ground: a desert's and the badlands' sand, sandstone and terracotta, and their dry plants. */
const BARREN = /^(sand|red_sand|suspicious_sand|(smooth_|cut_|chiseled_)?(red_)?sandstone|([a-z_]+_)?terracotta|dead_bush|cactus|short_dry_grass|tall_dry_grass)$/;
/** 24d2 (onLandKnobs.desert): green ground: grass, its plants and flowers, moss, and the leaves of trees. */
const GREEN = /^(grass_block|short_grass|tall_grass|fern|large_fern|bush|moss_block|moss_carpet|dandelion|poppy|blue_orchid|allium|azure_bluet|oxeye_daisy|cornflower|lily_of_the_valley|[a-z_]+_tulip|sunflower|lilac|rose_bush|peony|pink_petals|wildflowers|leaf_litter|[a-z_]+_leaves)$/;
/** 24d2 (onLandKnobs.desert): the F3 line's biomes of a desert. */
const DESERT_BIOMES = /^(desert|badlands|eroded_badlands|wooded_badlands)$/;

/** 24d2: the kind of a column by the name of its highest cell in sight. Pure. */
export function columnKind(name: string): ColumnKind {
  if (WATER_TOP.test(name)) return "water";
  if (!name || /^(lava|fire|soul_fire|magma_block)$/.test(name)) return "other";
  if (BARREN.test(name)) return "barren";
  if (GREEN.test(name)) return "green";
  return "land";
}

/** 24d2 (onLandKnobs.stay): the eyes see the heading's sector as mostly water: WATER_MOST of WET_MIN_COLS or more columns in sight. Pure. */
export function mostlyWater(v: HeadingView): boolean {
  const wet = v.wetCols ?? 0;
  const all = wet + (v.dryCols ?? 0);
  return all >= WET_MIN_COLS && wet > WATER_MOST * all;
}

/**
 * 24d2 (onLandKnobs.stay): the headings shut for a leg: those blocked, and those the eyes see as mostly water while a heading over
 * land (not blocked, not mostly water) is open. With none over land open, the blocked ones alone (as before: an island's coast).
 * Pure.
 */
export function shutHeadings(view: readonly HeadingView[], blocked: ReadonlySet<number> = new Set()): ReadonlySet<number> {
  if (!onLandKnobs.stay) return blocked;
  const wet: number[] = [];
  let land = false;
  for (let i = 0; i < 8; i++) {
    if (blocked.has(i)) continue;
    if (view[i] && mostlyWater(view[i])) wet.push(i);
    else land = true;
  }
  return land && wet.length > 0 ? new Set([...blocked, ...wet]) : blocked;
}

/**
 * 24d2 (onLandKnobs.stay), the owner's word of 2026-12-08 on the peninsula ("when on a peninsula he comes upon water
 * everywhere, he should just turn back and search on in another direction"): a leg turns back from the water when the
 * headings ahead (the previous leg's and the two beside it) are all shut as water and the leg's heading lies in the back half
 * (the way the bot came, or beside it), or, at a tip, the water shuts TIP_SIDES or more headings (more than a straight coast's
 * three): the drill's tip, the leg west to (621, 632) met the sea south, south-west, west and north-west and went north, back up
 * the peninsula. A turn along a straight coast (three shut, the heading beside them) is none. Pure.
 */
export function turnedBack(previous: number | null, heading: number, wetShut: ReadonlySet<number>): boolean {
  if (previous === null) return false;
  for (const d of [-1, 0, 1]) if (!wetShut.has((previous + d + 8) % 8)) return false;
  const off = (heading - previous + 8) % 8;
  return (off >= 3 && off <= 5) || wetShut.size >= TIP_SIDES;
}

/** 24d2 (stay, the peninsula): the headings shut as water at a tip: the sea ahead, on both sides and more. */
export const TIP_SIDES = 4;

/**
 * 24d2 (onLandKnobs.desert): in a desert: the F3 line's biome at the feet is a desert's, or the eyes see mostly barren ground
 * (BARREN_MOST of DESERT_MIN_COLS or more land columns in sight). Pure.
 */
export function desertNow(view: readonly HeadingView[], biome?: string): boolean {
  if (!onLandKnobs.desert) return false;
  if (biome && DESERT_BIOMES.test(biome.replace(/^minecraft:/, ""))) return true;
  let barren = 0;
  let land = 0;
  for (const v of view) {
    barren += v?.barrenCols ?? 0;
    land += v?.dryCols ?? 0;
  }
  return land >= DESERT_MIN_COLS && barren > BARREN_MOST * land;
}

/** 24d2 (onLandKnobs.desert): a sand end of a leg weighs as one this much farther from the leg's length or height: green first. */
export const BARREN_END = 16;

/**
 * A leg's end in sight weighed: nearest the leg's length (LEG) and the feet's height. 24d2 (onLandKnobs.desert): sand and red
 * sand (a desert's, a beach's) BARREN_END less, so that a leg toward the green ends on it where it is in reach (the drill's
 * "sand" start: the fix's legs east ended on the sand and the terracotta before the green). Pure.
 */
export function endScore(d: number, dy: number, name: string): number {
  return -Math.abs(d - LEG) - Math.abs(dy) - (onLandKnobs.desert && /^(sand|red_sand)$/.test(name) ? BARREN_END : 0);
}

/** 24d2 (onLandKnobs.desert): the eyes see the heading's sector as mostly barren: BARREN_MOST of WET_MIN_COLS or more dry columns in sight. Pure. */
export function mostlyBarren(v: HeadingView): boolean {
  const dry = v.dryCols ?? 0;
  return dry >= WET_MIN_COLS && (v.barrenCols ?? 0) > BARREN_MOST * dry;
}

/**
 * 24d2 (onLandKnobs.desert): at a desert's edge, the headings the eyes see as mostly barren, shut while a heading not shut shows
 * WET_MIN_COLS or more dry columns in sight and is not mostly barren (green ground or other land that way). z23d's edge in the
 * drill with the run's book: the way out from the middle of the ground looked over pointed north-west into the badlands, the
 * fix's first leg went in, the next back to the green (a desert in sight), the third in again. Pure.
 */
export function barrenHeadings(view: readonly HeadingView[], shut: ReadonlySet<number> = new Set()): ReadonlySet<number> {
  if (!onLandKnobs.desert) return new Set();
  const barren: number[] = [];
  let other = false;
  for (let i = 0; i < 8; i++) {
    if (shut.has(i) || !view[i]) continue;
    if (mostlyBarren(view[i])) barren.push(i);
    else if ((view[i].dryCols ?? 0) >= WET_MIN_COLS) other = true;
  }
  return other ? new Set(barren) : new Set();
}

/**
 * 24d2 (onLandKnobs.desert): the pull of the green ground in sight on each heading not shut (its green columns over the most
 * any such heading has), or null when no heading has GREEN_MIN green columns in sight. Pure.
 */
export function greenPull(view: readonly HeadingView[], shut: ReadonlySet<number> = new Set()): number[] | null {
  let most = 0;
  for (let i = 0; i < 8; i++) if (!shut.has(i)) most = Math.max(most, view[i]?.greenCols ?? 0);
  if (most < GREEN_MIN) return null;
  return Array.from({ length: 8 }, (_, i) => (shut.has(i) || (view[i]?.greenCols ?? 0) < GREEN_MIN ? 0 : (view[i]?.greenCols ?? 0) / most));
}

/**
 * 24d2 (onLandKnobs.stay): the longest stretch of water columns on the straight way from `from` to `to` (the columns one after
 * another, the last one's own included), by `kindAt` (a column's kind; null: not known, no water). Pure.
 */
export function waterRunOnLine(from: { x: number; z: number }, to: { x: number; z: number }, kindAt: (x: number, z: number) => ColumnKind | null): number {
  const d = Math.hypot(to.x - from.x, to.z - from.z);
  const n = Math.max(1, Math.ceil(d * 2));
  let run = 0;
  let longest = 0;
  let last = "";
  for (let k = 0; k <= n; k++) {
    const x = Math.floor(from.x + ((to.x - from.x) * k) / n);
    const z = Math.floor(from.z + ((to.z - from.z) * k) / n);
    const key = `${x},${z}`;
    if (key === last) continue;
    last = key;
    run = kindAt(x, z) === "water" ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return longest;
}

/** 24d2 (onLandKnobs.landFirst): a column in sight: where, its highest cell met, and whether ice was met in it (an iceberg, the sea's ice). */
export interface SeenColumn {
  x: number;
  z: number;
  y: number;
  name: string;
  ice?: boolean;
}

/**
 * 24d2 (onLandKnobs.landFirst): the land to make for from the water, among the columns the eyes met: the nearest land column
 * (columnKind not water or other, no ice in it: no iceberg; its top not under the water's) no more than `climb` over the water's
 * top, with LAND_MASS land columns within LAND_SPREAD (or an eighth of its distance) of it (not a rock in the sea); a higher one
 * only where none is that low. Null when none is in sight. Pure.
 */
export function landTarget(columns: Iterable<SeenColumn>, here: { x: number; z: number }, waterTop: number, climb = 3): SeenColumn | null {
  const land: SeenColumn[] = [];
  for (const c of columns) {
    const kind = columnKind(c.name);
    if (kind === "water" || kind === "other" || c.ice || c.y < waterTop - 1) continue;
    land.push(c);
  }
  const mass = (c: SeenColumn, d: number): boolean => {
    const spread = Math.max(LAND_SPREAD, Math.round(d / 8));
    let n = 0;
    for (const o of land) if (Math.abs(o.x - c.x) <= spread && Math.abs(o.z - c.z) <= spread && ++n >= LAND_MASS) return true;
    return false;
  };
  const byDistance = land.map((c) => ({ c, d: Math.hypot(c.x + 0.5 - here.x, c.z + 0.5 - here.z) })).sort((a, b) => a.d - b.d);
  for (const low of [true, false]) {
    for (const { c, d } of byDistance) {
      if (low && c.y > waterTop + climb) continue;
      if (mass(c, d)) return c;
    }
  }
  return null;
}

/** 24d: what a cell in sight tells of its chunk: water (water, ice, the sea's plants), dry ground (no water over it), or neither. */
export type SeenKind = "water" | "dry" | "other";

/**
 * 24d (huntedOutKnobs.seaLooked; z24a 85.8 to 94.7 min: the legs went round eight points of a coast for five minutes, drawn by
 * the sea's chunks 24 to 72 off, never looked over since no walk comes within 32 of their middles): the chunks of the cells in
 * sight that are the sea's: SEA_CELLS or more cells of water and none of dry ground. Pure.
 */
export function seaAreas(cells: Iterable<{ x: number; z: number; kind: SeenKind }>, min = SEA_CELLS): string[] {
  const water = new Map<string, number>();
  const dry = new Set<string>();
  for (const c of cells) {
    if (c.kind === "other") continue;
    const key = areaKey(c.x, c.z);
    if (c.kind === "dry") dry.add(key);
    else water.set(key, (water.get(key) ?? 0) + 1);
  }
  return [...water.entries()].filter(([key, n]) => n >= min && !dry.has(key)).map(([key]) => key);
}

/** Cells of open ground in sight in a sector that count as all open (a look round from 6000 rays sees some 100 to 400 a sector on plains). */
export const OPEN_FULL = 150;

/** The time an item takes in the station the body would use, and the setting up. */
export function cookMsFor(raw: number, perItemMs: number): number {
  return raw > 0 ? raw * perItemMs + 15_000 : 0;
}

/** What the call weighs before each step, from the bot (stateOf) or a test. */
export interface GatherState {
  dimension: string;
  /** The time of day, 0 to 23,999 (0 the morning, 12,000 the dusk). */
  timeOfDay: number;
  now: number;
  deadline: number;
  meals: number;
  /** Raw food carried that the body can cook now (a station and fuel to be had). */
  cookable: number;
  /** Raw food carried, all of it. */
  raw: number;
  target: number;
  /** What the cooking of `cookable` takes (cookMsFor). */
  cookMs: number;
  underground: boolean;
  /** Why it is not safe now (tidy.ts), or null. */
  unsafe: string | null;
  health: number;
  /** 6o (from 6p, the owner's rule): in full gear the night does not stop it (fullGear). */
  nightOk?: boolean;
  /** 9b: whether the body can heal by itself (canHealBy); false: no heal wait, `unsafe` was weighed with HUNT_FLOOR. */
  canHeal?: boolean;
}

export type GatherStep =
  | { what: "stop"; why: string }
  | { what: "cook"; why: string }
  | { what: "surface" }
  | { what: "heal"; why: string }
  | { what: "avoid"; why: string }
  | { what: "food" };

/** The ms of day left before the dusk (0 at night). */
export function dayLeftMs(timeOfDay: number): number {
  return timeOfDay >= 0 && timeOfDay < DUSK ? ((DUSK - timeOfDay) / 20) * 1000 : 0;
}

/**
 * The next step: stop (not in the overworld, the target, the night, the time), cook (enough with the raw, or the
 * time or the day left only for the cooking), up to the surface, heal, get away from danger, or food. Pure.
 */
export function judgeGather(s: GatherState): GatherStep {
  if (s.dimension !== "overworld") return { what: "stop", why: "not in the overworld" };
  if (s.meals >= s.target) return { what: "stop", why: "target" };
  const dayLeft = dayLeftMs(s.timeOfDay);
  const timeLeft = s.deadline - s.now;
  // 6o: below ground the night is no matter (the owner's night rule): the raw that makes the target is cooked there.
  if (s.underground && s.cookable > 0 && (s.meals + s.cookable >= s.target || timeLeft < s.cookMs + COOK_SLACK_MS)) return { what: "cook", why: `${s.meals} meals and ${s.cookable} raw to cook below ground` };
  // At night at the surface no cooking out in the open: the body cooks the raw whenever the bot stays in one place.
  // 6o (from 6p): in full gear the night is no stop; it hunts and cooks on as by day.
  const night = !s.nightOk;
  if (night && dayLeft <= 0) return { what: "stop", why: "night" };
  if (s.meals + s.cookable >= s.target && s.cookable > 0) return { what: "cook", why: `${s.meals} meals and ${s.cookable} raw to cook make the ${s.target}` };
  if (s.cookable > 0 && (timeLeft < s.cookMs + COOK_SLACK_MS || (night && dayLeft < s.cookMs + COOK_SLACK_MS))) return { what: "cook", why: timeLeft < dayLeft || !night ? "the time left is for the cooking" : "the day left is for the cooking" };
  if (timeLeft < 15_000) return { what: "stop", why: "time" };
  if (night && dayLeft < 15_000) return { what: "stop", why: "night" };
  if (s.underground) return { what: "surface" };
  // 9b: under even HUNT_FLOOR with nothing to heal with, no wait (it heals nothing): a stop that says so.
  if (s.unsafe && /^health/.test(s.unsafe) && s.canHeal === false) return { what: "stop", why: `${TOO_HURT} (${s.unsafe}, under ${HUNT_FLOOR}) and nothing to heal with` };
  if (s.unsafe) return /^health/.test(s.unsafe) ? { what: "heal", why: s.unsafe } : { what: "avoid", why: s.unsafe };
  return { what: "food" };
}

/** 9b: the stop under HUNT_FLOOR with nothing to heal with begins so (nextWords). */
const TOO_HURT = "too hurt to hunt";

/**
 * 9b: whether the body heals by itself now: a food it eats when hurt is carried (food.ts chooseFood: raw beef too; not
 * rotten flesh or raw chicken, which it eats only under 14 and which do not take it to SAFE_HEALTH), or the hunger bar
 * is at REGEN_FOOD or more (vanilla's natural regeneration). Pure.
 */
export function canHealBy(s: { food: number; foodCarried: boolean }): boolean {
  return s.foodCarried || s.food >= REGEN_FOOD;
}

/**
 * 9b: the health under which the call's rule holds: SAFE_HEALTH, as before; HUNT_FLOOR in the overworld while the body
 * cannot heal (canHealBy): there a wait for health heals nothing, and the food hunted is the healing. Pure.
 */
export function huntFloor(s: { overworld: boolean; food: number; foodCarried: boolean }): number {
  if (!s.overworld || canHealBy(s)) return SAFE_HEALTH;
  // 17d (lowHuntKnobs.day): no floor while nothing heals; the night stops the call before the health is weighed (judgeGather,
  // nightOkNow: no night hunt too hurt for it).
  return lowHuntKnobs.day ? 0 : HUNT_FLOOR;
}

/**
 * 17d: too hurt for the night: in the overworld, under HUNT_FLOOR, and the body cannot heal (canHealBy). By day the call gathers
 * all the same (lowHuntKnobs.day); at night it does not, and at the surface the body walls itself in (judgeLowNight). Pure.
 */
export function tooHurtBy(s: { overworld: boolean; health: number; food: number; foodCarried: boolean }): boolean {
  return s.overworld && s.health < HUNT_FLOOR && !canHealBy(s);
}

export interface LowNightState {
  /** Night at the surface of the overworld (caution.ts: the night's ticks or a storm, under the open sky). */
  night: boolean;
  /** The health, the poison's still to come taken off (poison.ts). */
  health: number;
  food: number;
  /** A food the body eats when hurt carried (food.ts chooseFood). */
  foodCarried: boolean;
  /** Sealed in already, or walled round on the four sides at the feet and the head. */
  sealed: boolean;
  /** A mob within the low dig-in's leads (respawnNight.ts DIG_IN_LEAD for a spider, DIG_IN_LEAD_NARROW): the flight's first. */
  mobNear: boolean;
  /** On the ground out of the water, and the walls can close round its cell with the blocks carried (reflexes.ts wallsCanGoUp "melee"). */
  walls: boolean;
  /** A bed to sleep the night away in now (nightBed.ts bedWanted): that first (14w). */
  bed: boolean;
}

/**
 * 17d (lowHuntKnobs.night): whether a bot too hurt for the night (tooHurtBy) at night at the surface is walled in now, and why:
 * no mob within the leads (the flight first, as before), walls that close, no bed to be had. Pure.
 */
export function judgeLowNight(s: LowNightState): string | null {
  if (!lowHuntKnobs.night || !s.night || s.sealed || s.mobNear || !s.walls || s.bed) return null;
  if (!tooHurtBy({ overworld: true, health: s.health, food: s.food, foodCarried: s.foodCarried })) return null;
  return `health ${Math.round(s.health * 10) / 10}/20 at night at the surface with nothing that heals it (the bar ${s.food}/20, no food the body eats): walled in at once until the day, not a walk or a stair in the dark`;
}

// ---- the book: what the bot looked over, what it left -----------------------------------------------

interface Book {
  /** Chunks looked over (areaKey), when. */
  looked: Map<string, number>;
  /** Prey ids and plant cells a try did not get, until when. */
  skip: Map<string, number>;
  /** Headings a leg could not walk from about here: the spot's chunk and the heading. */
  blocked: Map<string, number>;
  previous: number | null;
  /** 24d2 (onLandKnobs.stay): the chunks the legs' looks saw as the sea's (seaAreas), for seaPast. */
  sea: Set<string>;
}

const books = new WeakMap<Bot, Book>();

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) books.set(bot, (book = { looked: new Map(), skip: new Map(), blocked: new Map(), previous: null, sea: new Set() }));
  return book;
}

/** For the tests: the ground the bot looked over (forgotten with `clear`). */
export function lookedOver(bot: Bot, clear = false): string[] {
  const book = bookOf(bot);
  const keys = [...book.looked.keys()];
  if (clear) {
    book.looked.clear();
    book.skip.clear();
    book.blocked.clear();
    book.previous = null;
    book.sea.clear();
  }
  return keys;
}

/** 24d, for the tests: chunks (areaKey) set down as looked over, as a run's calls left them. */
export function setLookedOver(bot: Bot, keys: Iterable<string>): void {
  const book = bookOf(bot);
  const now = Date.now();
  for (const key of keys) book.looked.set(key, now);
}

function note(bot: Bot, data: Record<string, unknown>): void {
  try {
    (bot.emit as (event: string, data: unknown) => boolean)("gather_food", data);
  } catch {
    // a listener's trouble is not the gathering's
  }
}

/** 9b: whether the bot's body heals by itself now (canHealBy). */
export function canHealNow(bot: Bot): boolean {
  return canHealBy({ food: bot.food, foodCarried: chooseFood(bot) !== null });
}

/** 17d: the bot too hurt for the night now (tooHurtBy). */
export function tooHurtNow(bot: Bot): boolean {
  return tooHurtBy({ overworld: normalizeDimension(bot.game?.dimension) === "overworld", health: bot.health, food: bot.food, foodCarried: chooseFood(bot) !== null });
}

/** 6o: in full gear the night is no stop; 17d (lowHuntKnobs.day): not too hurt for the night (by day only then). */
export function nightOkNow(bot: Bot): boolean {
  return fullGearNow(bot) && !(lowHuntKnobs.day && tooHurtNow(bot));
}

/** 9b: the call's rule now: the gathering's (gearDanger.ts) with the health floor by whether the body can heal (huntFloor). */
function callUnsafe(bot: Bot): string | null {
  if (!bot.entity) return "not in the world";
  return gatherUnsafe(bot, huntFloor({ overworld: normalizeDimension(bot.game?.dimension) === "overworld", food: bot.food, foodCarried: chooseFood(bot) !== null }));
}

/** 6o: the work under the gathering's safety rule by the gear (gearDanger.ts), looked at every 100 ms; 9b: the call's floor. */
function safely<T>(ctx: ActionContext, work: (ctx: ActionContext) => Promise<T>): Promise<{ value?: T; stopped?: string }> {
  return whileSafe(ctx, work, callUnsafe);
}

function skipped(book: Book, key: string, now = Date.now()): boolean {
  const until = book.skip.get(key);
  if (until === undefined) return false;
  if (now >= until) {
    book.skip.delete(key);
    return false;
  }
  return true;
}

// ---- what the bot sees and carries ----------------------------------------------------------------

const sighted = (bot: Bot): boolean => inSightOnly(perceptionOf(bot));

function timeOfDay(bot: Bot): number {
  const t = (bot as unknown as { time?: { timeOfDay?: number } }).time?.timeOfDay;
  return typeof t === "number" ? ((t % 24000) + 24000) % 24000 : 6000;
}

/** gf1: whether a body at `p` stands below the surface by the test (its feet's cell). */
function belowAt(below: BelowTest, p: Vec3Like): boolean {
  const c = feetCell(p);
  return below(c.x, c.y, c.z);
}

/**
 * The prey the eyes see (in the vanilla profile; all the client tracks in the open one), within HUNT_SIGHT and beyond. gf1:
 * `surface` (the call's own looks), each marked when it stands below the surface (surfaceRuleOn: the knob, the overworld).
 * 24d2 (onLandKnobs.stay, the call's own looks in the overworld): each marked when WATER_GAP or more of water lies on the straight
 * way to it (overWater; one at the water's edge is still taken from the shore).
 */
function preyAbout(bot: Bot, within = 96, surface = false): Array<PreySeen & { entity: Entity }> {
  const here = bot.entity.position;
  const eye = eyePosition(bot);
  const inSight = sighted(bot);
  const below = surface && surfaceRuleOn(bot) ? belowSurfaceOf(bot) : null;
  const kinds = surface && onLandKnobs.stay && normalizeDimension(bot.game?.dimension) === "overworld" ? new Map<string, ColumnKind | null>() : null;
  const out: Array<PreySeen & { entity: Entity }> = [];
  for (const entity of Object.values(bot.entities)) {
    if (!entity.name || PREY_MEALS[entity.name] === undefined || !entity.position) continue;
    const distance = entity.position.distanceTo(here);
    if (distance > within || isDead(bot, entity)) continue;
    // 7q: an outpost's animals are left (outpost.ts). 14e: a bastion's hoglins too (bastion.ts).
    if (inOutpostZone(bot, entity.position) || inBastionZone(bot, entity.position)) continue;
    if (inSight && !entityInSight(bot, entity, eye)) continue;
    const overWater = kinds !== null && distance > WATER_GAP && waterRunTo(bot, entity.position, kinds) >= WATER_GAP;
    out.push({ id: entity.id, name: entity.name, distance: Math.round(distance * 10) / 10, dy: Math.round((entity.position.y - here.y) * 10) / 10, baby: isChick(entity), ...(below && belowAt(below, entity.position) ? { below: true } : {}), ...(overWater ? { overWater } : {}), entity });
  }
  return out;
}

const STATE_AGE = (block: { getProperties?: () => Record<string, unknown> } | null): number | undefined => {
  const age = block?.getProperties?.()?.age;
  return typeof age === "number" ? age : typeof age === "string" ? Number(age) : undefined;
};

/** A crafting table standing within `range`. */
function tableNear(bot: Bot, range: number): boolean {
  const id = bot.registry.blocksByName.crafting_table?.id;
  return id !== undefined && bot.findBlocks({ matching: id, maxDistance: range, count: 1 }).length > 0;
}

/** A crafting table near (within 6) or carried: wheat and hay are worth taking then (bread). */
function tableAtHand(bot: Bot): boolean {
  return (countInventory(bot.inventory.slots).crafting_table ?? 0) > 0 || tableNear(bot, 6);
}

interface Forage {
  name: string;
  position: Vec3;
  distance: number;
  meals: number;
}

/** The food on plants in sight within FORAGE_SIGHT, the most meals per block first. gf1: none below the surface (surfaceRuleOn). */
function forageInSight(bot: Bot, book: Book, table: boolean): Forage[] {
  const ids = FORAGE_BLOCKS.map((n) => bot.registry.blocksByName[n]?.id).filter((id): id is number => id !== undefined);
  const here = bot.entity.position;
  const eye = eyePosition(bot);
  const inSight = sighted(bot);
  const below = surfaceRuleOn(bot) ? belowSurfaceOf(bot) : null;
  const out: Forage[] = [];
  for (const cell of bot.findBlocks({ matching: ids, maxDistance: FORAGE_SIGHT, count: 48 })) {
    if (skipped(book, `block ${cell}`)) continue;
    const block = bot.blockAt(cell);
    if (!block) continue;
    const meals = forageMeals(block.name, STATE_AGE(block), table);
    if (meals <= 0) continue;
    if (Math.abs(cell.y - here.y) > PREY_DY) continue;
    if (below?.(cell.x, cell.y, cell.z)) continue;
    if (inSight && !blockInSight(bot, cell, eye, FORAGE_SIGHT + 2)) continue;
    out.push({ name: block.name, position: cell, distance: Math.round(here.distanceTo(cell.offset(0.5, 0.5, 0.5)) * 10) / 10, meals });
  }
  return out.sort((a, b) => b.meals / (b.distance + 4) - a.meals / (a.distance + 4));
}

interface GroundFood {
  id: number;
  name: string;
  count: number;
  position: Vec3;
  distance: number;
}

/** Food lying on the ground in sight within ITEM_SIGHT. gf1: none below the surface (surfaceRuleOn: in the overworld). */
function foodOnGround(bot: Bot, book: Book, table: boolean): GroundFood[] {
  const here = bot.entity.position;
  const eye = eyePosition(bot);
  const inSight = sighted(bot);
  const below = surfaceRuleOn(bot) ? belowSurfaceOf(bot) : null;
  const out: GroundFood[] = [];
  for (const entity of Object.values(bot.entities)) {
    if (entity.name !== "item" || !entity.position) continue;
    let stack: { name: string; count: number } | null = null;
    try {
      stack = (entity as unknown as { getDroppedItem?: () => { name: string; count: number } | null }).getDroppedItem?.() ?? null;
    } catch {
      stack = null;
    }
    if (!stack || groundFoodValue(stack.name, table) <= 0) continue;
    const distance = entity.position.distanceTo(here);
    if (distance > ITEM_SIGHT || skipped(book, `item ${entity.id}`)) continue;
    if (below && belowAt(below, entity.position)) continue;
    if (inSight && !entityInSight(bot, entity, eye)) continue;
    out.push({ id: entity.id, name: stack.name, count: stack.count, position: entity.position.clone(), distance: Math.round(distance * 10) / 10 });
  }
  return out.sort((a, b) => a.distance - b.distance);
}

/** 24d2: the columns of a look round's cells (the highest cell each, ice met in it), kept with the look round they came from. */
const columnsOfLook = new WeakMap<Map<string, SeenCell>, Map<string, SeenColumn>>();

/** 24d2: the columns the look round's cells make (its highest cell met in each, and whether ice was met in it). */
function seenColumns(bot: Bot, cells: Map<string, SeenCell>): Map<string, SeenColumn> {
  const kept = columnsOfLook.get(cells);
  if (kept) return kept;
  const states = bot.registry.blocksByStateId;
  const out = new Map<string, SeenColumn>();
  for (const cell of cells.values()) {
    const name = states[cell.stateId]?.name ?? "";
    const key = `${cell.x},${cell.z}`;
    const was = out.get(key);
    const ice = /ice$/.test(name);
    if (!was) out.set(key, { x: cell.x, z: cell.z, y: cell.y, name, ...(ice ? { ice } : {}) });
    else {
      if (cell.y > was.y) {
        was.y = cell.y;
        was.name = name;
      }
      if (ice) was.ice = true;
    }
  }
  columnsOfLook.set(cells, out);
  return out;
}

/**
 * 24d2 (onLandKnobs.stay): a column's kind as the client has it near a height (the first cell from `nearY` + 10 down that is
 * water, ice or the sea's plants, or a full block; plants, snow layers and air passed over), or null where none is known. For
 * the straight way to prey or a leg's end in sight: the ground between the eyes and what they see.
 */
function columnKindAt(bot: Bot, x: number, z: number, nearY: number): ColumnKind | null {
  for (let y = Math.floor(nearY) + 10; y >= Math.floor(nearY) - 24; y--) {
    const info = cellInfo(bot, x, y, z);
    if (!info) return null;
    if (WATER_TOP.test(info.name)) return "water";
    if (info.name === "lava") return "other";
    if (!info.full) continue;
    return columnKind(info.name);
  }
  return null;
}

/**
 * 24d2 (onLandKnobs.stay): the longest stretch of water on the straight way from the bot to a point (waterRunOnLine), each column
 * read from 14 over the feet down (columnKindAt; a leg's end and prey are within 8 of the feet's height); `kinds`, the columns'
 * kinds already read from here.
 */
function waterRunTo(bot: Bot, to: Vec3Like, kinds: Map<string, ColumnKind | null> = new Map()): number {
  const here = bot.entity.position;
  const nearY = Math.floor(here.y) + 4;
  return waterRunOnLine(here, to, (x, z) => {
    const key = `${x},${z}`;
    if (!kinds.has(key)) kinds.set(key, columnKindAt(bot, x, z, nearY));
    return kinds.get(key) ?? null;
  });
}

/** 24d2: the F3 line's biome at the feet (the client's own), without the namespace; "" when not known. */
export function biomeHere(bot: Bot): string {
  // biome1: from the client's own data (biome.ts); a block's `biome` is always empty on 1.21.11, so until biome1 this was
  // "" in every run and the desert was known only by the barren ground in sight.
  return biomeAtFeet(bot);
}

/**
 * 24d2 (onLandKnobs.desert): the views with the green columns the eyes see 72 to LAND_LOOK off added to each heading's (the look
 * round out to LAND_LOOK, LAND_RAYS rays).
 */
function farGreen(bot: Bot, view: readonly HeadingView[]): HeadingView[] {
  const here = bot.entity.position;
  const out = view.map((v) => ({ ...v }));
  for (const c of seenColumns(bot, visibleSurface(bot, LAND_LOOK, LAND_RAYS)).values()) {
    const d = Math.hypot(c.x + 0.5 - here.x, c.z + 0.5 - here.z);
    if (d <= 72 || d > LAND_LOOK || columnKind(c.name) !== "green") continue;
    const v = out[sectorOf(here, { x: c.x + 0.5, z: c.z + 0.5 })];
    v.greenCols = (v.greenCols ?? 0) + 1;
  }
  return out;
}

/** The ground in sight by heading (a look round from the eyes), and prey seen beyond the hunt's reach. */
function headingViews(bot: Bot): HeadingView[] {
  const view: HeadingView[] = Array.from({ length: 8 }, () => ({ ground: 0, water: 0, woods: 0, preyFar: 0 }));
  const here = bot.entity.position;
  const states = bot.registry.blocksByStateId;
  const look = visibleSurface(bot, 72, 6000);
  // 24d2 (onLandKnobs.desert): sand and red sand are barren, not open grazing ground.
  const open = onLandKnobs.desert ? OPEN_GRAZING : OPEN_GROUND;
  for (const cell of look.values()) {
    const d = Math.hypot(cell.x + 0.5 - here.x, cell.z + 0.5 - here.z);
    if (d < 8 || d > 72) continue;
    const name = states[cell.stateId]?.name ?? "";
    const i = sectorOf(here, { x: cell.x + 0.5, z: cell.z + 0.5 });
    if (name === "water" || name === "seagrass" || name === "kelp" || name === "kelp_plant" || name === "lava") view[i].water += 1;
    else if (/_leaves$|_log$/.test(name)) view[i].woods += 1;
    else if (open.test(name) && isOpenAbove(bot, cell.x, cell.y, cell.z)) view[i].ground += 1;
  }
  // 24d2: the columns by their highest cell in sight (what a player sees of each: the sea's top, the ground's).
  for (const c of seenColumns(bot, look).values()) {
    const d = Math.hypot(c.x + 0.5 - here.x, c.z + 0.5 - here.z);
    if (d < 8 || d > 72) continue;
    const v = view[sectorOf(here, { x: c.x + 0.5, z: c.z + 0.5 })];
    const kind = columnKind(c.name);
    if (kind === "other") continue;
    if (kind === "water") v.wetCols = (v.wetCols ?? 0) + 1;
    else v.dryCols = (v.dryCols ?? 0) + 1;
    if (d >= OUTER_FROM) {
      if (kind === "water") v.outerWet = (v.outerWet ?? 0) + 1;
      else v.outerDry = (v.outerDry ?? 0) + 1;
    }
    if (kind !== "water") {
      if (kind === "barren") v.barrenCols = (v.barrenCols ?? 0) + 1;
      if (kind === "green") v.greenCols = (v.greenCols ?? 0) + 1;
    }
  }
  // gf1: prey below the surface draws no leg. 24d2: nor prey across the water (overWater).
  for (const p of preyAbout(bot, 96, true)) {
    if (p.distance > HUNT_SIGHT && !p.baby && !p.below && !p.overWater) view[sectorOf(here, p.entity.position)].preyFar += 1;
  }
  return view;
}

/** The ground animals graze on, open to the sky. */
const OPEN_GROUND = /^(grass_block|dirt|coarse_dirt|podzol|rooted_dirt|mycelium|moss_block|sand|red_sand|snow_block|snow|short_grass|tall_grass|fern|large_fern|dandelion|poppy|gravel|mud)$/;
/** 24d2 (onLandKnobs.desert): the same without sand and red sand: barren ground, not grazing land. */
const OPEN_GRAZING = /^(grass_block|dirt|coarse_dirt|podzol|rooted_dirt|mycelium|moss_block|snow_block|snow|short_grass|tall_grass|fern|large_fern|dandelion|poppy|gravel|mud)$/;

function isOpenAbove(bot: Bot, x: number, y: number, z: number): boolean {
  const above = cellInfo(bot, x, y + 1, z);
  return !!above && !above.full;
}

/**
 * A leg's end along the heading: a cell of open ground in sight at about LEG, near the feet's level; else the column there.
 * 7o: none within BEAR_CLEAR of a polar bear family (`bears`). gf1 (surfaceRuleOn): no stand below the surface, and the column's
 * end at its top with the height (surfaceEnd: dry, within LEG_RISE of the feet), not the column at any height (z22a, z21c: a
 * cell of it deep under its top, down a cave mouth). 24d2 (onLandKnobs.stay): no end across WATER_GAP or more of water on the
 * straight way (waterRunTo: the best end in sight the water does not cut off, the column's only if it is not cut off either).
 */
function legEnd(bot: Bot, heading: number, bears: readonly FamilyMember[] = []): Vec3Like | { x: number; z: number } | null {
  const here = bot.entity.position;
  const states = bot.registry.blocksByStateId;
  const below = surfaceRuleOn(bot) ? belowSurfaceOf(bot) : null;
  const blockAt = (p: Vec3): Block | null => bot.blockAt(p);
  const ends: Array<{ cell: Vec3Like; score: number }> = [];
  for (const cell of visibleSurface(bot, 72, 6000).values()) {
    const d = Math.hypot(cell.x + 0.5 - here.x, cell.z + 0.5 - here.z);
    if (d < LEG / 2 || d > LEG + 16 || Math.abs(cell.y + 1 - here.y) > 8) continue;
    if (sectorOf(here, { x: cell.x + 0.5, z: cell.z + 0.5 }) !== heading) continue;
    if (!clearOfBears({ x: cell.x + 0.5, y: cell.y + 1, z: cell.z + 0.5 }, bears)) continue;
    const name = states[cell.stateId]?.name ?? "";
    if (!/^(grass_block|dirt|coarse_dirt|podzol|rooted_dirt|mycelium|moss_block|sand|red_sand|snow_block|gravel|mud)$/.test(name) || !isOpenAbove(bot, cell.x, cell.y, cell.z) || !isOpenAbove(bot, cell.x, cell.y + 1, cell.z)) continue;
    // 24d (huntedOutKnobs.dryEnd; z24a: 25 of 743 ends the sea's or a lake's floor some 7 under the water or its ice, seen
    // through them, and the air reflex cut the call 16 times on the floor): a stand out of the water, as a player picks one.
    if (huntedOutKnobs.dryEnd && !dryStand(blockAt, new Vec3(cell.x, cell.y + 1, cell.z))) continue;
    if (below?.(cell.x, cell.y + 1, cell.z)) continue;
    const score = endScore(d, cell.y + 1 - here.y, name);
    ends.push({ cell: { x: cell.x, y: cell.y + 1, z: cell.z }, score });
  }
  ends.sort((a, b) => b.score - a.score);
  // 24d2 (onLandKnobs.stay): the water's columns read once for every end weighed.
  const kinds = new Map<string, ColumnKind | null>();
  const wet = (to: Vec3Like): boolean => onLandKnobs.stay && waterRunTo(bot, to, kinds) >= WATER_GAP;
  const best = onLandKnobs.stay ? ends.slice(0, WET_ENDS).find((e) => !wet(e.cell)) : ends[0];
  if (best) return best.cell;
  // None in sight that way (woods, a hill): the column at about LEG, if its top is not water; else half as far.
  const v = headingVector(heading);
  for (const length of [LEG, LEG / 2]) {
    const x = Math.round(here.x + v.x * length);
    const z = Math.round(here.z + v.z * length);
    if (!clearOfBears({ x: x + 0.5, z: z + 0.5 }, bears)) continue;
    if (below) {
      // gf1: the column's top, its height given (a tree's leaves and logs passed over to the ground under them).
      const top = columnTop(bot, x, z);
      const end = surfaceEnd(x, z, top === null ? null : { y: top, name: cellInfo(bot, x, top, z)?.name ?? "" }, here.y);
      if (end && !below(end.x, end.y, end.z) && !wet(end)) return end;
      continue;
    }
    if (dryColumn(bot, x, z, Math.floor(here.y)) && !wet({ x, y: here.y, z })) return { x, z };
  }
  return null;
}

/** The top of a column within 24 of a height is not water or lava (the column's cells the client has). */
function dryColumn(bot: Bot, x: number, z: number, y: number): boolean {
  for (let cy = y + 24; cy >= y - 24; cy--) {
    const info = cellInfo(bot, x, cy, z);
    if (!info) return false;
    if (/^(air|cave_air|void_air)$/.test(info.name) || /_leaves$|_log$/.test(info.name)) continue;
    return !/water|lava|kelp|seagrass|bubble_column/.test(info.name);
  }
  return false;
}

const COVER_PASSES = /^(air|cave_air|void_air)$|_leaves$|glass|_pane$|^(short_grass|tall_grass|vine|snow)$/;

/** Cover this thick over the head (to the column's top) is below ground whatever the light says. */
export const DEEP_COVER = 6;

/**
 * Below ground: a solid block over the head (leaves, glass and plants not), and either little sky light at the head
 * (the F3 line's "light": a cave a few blocks down) or DEEP_COVER or more to the top of the column (deep down; the
 * client's light is not to be trusted there: blocks changed after the chunk came, a shaft the bot dug). Under a tree
 * or a thin overhang it is not.
 */
export function undergroundAt(bot: Bot): boolean {
  if (!bot.entity) return false;
  const head = bot.entity.position.offset(0, 1.62, 0).floored();
  if (!coveredAt(bot)) return false;
  const top = columnTop(bot, head.x, head.z);
  if (top !== null && top - head.y >= DEEP_COVER) return true;
  const world = bot.world as unknown as { getSkyLight?: (p: Vec3) => number };
  const sky = world.getSkyLight?.(head);
  return sky === undefined || sky <= 7;
}

/** A solid block over the head (leaves, glass and plants not): a climb up goes on until there is none. */
export function coveredAt(bot: Bot): boolean {
  if (!bot.entity) return false;
  const head = bot.entity.position.offset(0, 1.62, 0).floored();
  for (let y = head.y + 1; y <= 319; y++) {
    const info = cellInfo(bot, head.x, y, head.z);
    if (!info) return false;
    if (info.full && !COVER_PASSES.test(info.name)) return true;
  }
  return false;
}

/** The highest cell of a column that is solid ground or liquid (air, leaves, logs and plants passed over), or null. */
export function columnTop(bot: Bot, x: number, z: number): number | null {
  for (let y = 319; y > -64; y--) {
    const info = cellInfo(bot, x, y, z);
    if (!info) return null;
    if (/water|lava/.test(info.name)) return y;
    if (!info.full || COVER_PASSES.test(info.name) || /_log$|_wood$/.test(info.name)) continue;
    return y;
  }
  return null;
}

/**
 * Where to come up to: the nearest column within 12 whose top is dry ground (not water or lava; a tree's leaves
 * and logs passed over to the ground under them), its top cell over the feet. Null when none.
 */
export function surfaceSpot(bot: Bot): Vec3Like | null {
  const feet = bot.entity.position.floored();
  for (let r = 0; r <= 12; r++) {
    const ring: Array<[number, number]> = [];
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) if (Math.max(Math.abs(dx), Math.abs(dz)) === r) ring.push([dx, dz]);
    ring.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
    for (const [dx, dz] of ring) {
      const x = feet.x + dx;
      const z = feet.z + dz;
      for (let y = 319; y > feet.y + 2; y--) {
        const info = cellInfo(bot, x, y, z);
        if (!info) break;
        if (/^(air|cave_air|void_air)$/.test(info.name) || /_leaves$|_log$|_wood$/.test(info.name) || (!info.full && !/water|lava/.test(info.name))) continue;
        if (/water|lava|ice/.test(info.name)) break;
        if (!info.full) break;
        return { x, y: y + 1, z };
      }
    }
  }
  return null;
}

// ---- the call -------------------------------------------------------------------------------------

export interface GatherFoodOptions {
  /** The meals to have when it ends (default GATHER_MEALS: 64, a stock for the whole run with the margin of 8 for the way down). */
  meals?: number;
  /** The time bound in seconds (default 540, at most 570; give the program timeout_seconds 600). */
  maxSeconds?: number;
}

export interface GatherFoodResult {
  /** The meals carried at the end, as the Nether gate counts them, and the target. */
  meals: number;
  target: number;
  /** Raw meat and fish (and potatoes) still carried. */
  raw: number;
  /** The food gained in this call before cooking (raw and ready), by item. */
  got: Record<string, number>;
  killed: Record<string, number>;
  /** Plants and pickups taken: melon, sweet_berry_bush, carrots ... and "ground" for food picked up. */
  picked: Record<string, number>;
  /** Items the body cooked in this call, bread baked. */
  cooked: number;
  baked?: number;
  /** What the body ate meanwhile (it eats by itself at hunger 14). */
  eaten: Record<string, number>;
  /** Blocks walked (sampled), legs walked, chunks of new ground looked over. */
  walked: number;
  legs: number;
  areas: number;
  /** The y it climbed up from, when it was below ground. */
  climbedFrom?: number;
  /** The chickens taken in sight at the end (the owner's rule: always). */
  chickens?: string;
  /** 8j: what was thrown out to make room for the drops, and the model's reason. */
  madeRoom?: string;
  seconds: number;
  stoppedBecause: string;
  /** What to do next, in words. */
  next: string;
  position: Vec3Like;
}

interface Tally {
  killed: Record<string, number>;
  picked: Record<string, number>;
  eaten: Record<string, number>;
  cooked: number;
  baked: number;
  walked: number;
  legs: number;
  areas: number;
  avoided: number;
  climbedFrom?: number;
  /** 6t: the call's one try to get out of the water onto land (outOfWater). */
  outOfWater?: boolean;
  /** 24d (huntedOutKnobs.seaLooked): the sea's chunks in sight set down as looked over. */
  sea?: number;
  /** 24d2 (onLandKnobs.stay, the peninsula): the legs that turned back from the water, and the legs of the way back left (BACK_LEGS). */
  turnedBack?: number;
  backLegs?: number;
}

const add = (map: Record<string, number>, name: string, n = 1): void => {
  map[name] = (map[name] ?? 0) + n;
};

/** Food items (what the bot eats or cooks) in an inventory. */
function foodItems(inv: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [name, n] of Object.entries(inv)) if (n > 0 && groundFoodValue(name, true) > 0) out[name] = n;
  return out;
}

/**
 * What the station and fuel at hand cook now: the raw it can cook, the time an item, and the raw a station could
 * take but no fuel is carried for (wood is fetched for it).
 */
function cookingAtHand(bot: Bot, inv: Record<string, number>): { cookable: number; perItemMs: number; fuelShort: number; stoneShort: number } {
  const raw = rawCarried(inv).reduce((n, r) => n + r.count, 0);
  const none = { cookable: 0, perItemMs: COOK_MS.furnace, fuelShort: 0, stoneShort: 0 };
  if (raw === 0) return none;
  const near = stationsNear(bot);
  // A station is placed or made for PLACE_MIN raw or more (cook.ts); one standing near takes one.
  if (near.length === 0 && raw < PLACE_MIN) return none;
  const plan = stationPlan(inv, { smoker: near.some((s) => s.name === "smoker"), furnace: near.some((s) => s.name === "furnace"), table: tableNear(bot, 6) }, raw);
  // No station near or carried and not 8 cobblestone for one: the raw a furnace made of stone would take.
  if (plan.how === "none") return /cobblestone/.test(plan.why) ? { ...none, stoneShort: raw } : none;
  // 6o: all the fuel carried (coal goes in first, wood after it), not only the first kind's.
  const smoker = plan.how === "smoker" || ((plan.how === "near" || plan.how === "place") && plan.kind === "smoker");
  const cookable = fuelCovers(inv, raw);
  return { cookable, perItemMs: smoker ? COOK_MS.smoker : COOK_MS.furnace, fuelShort: raw - cookable, stoneShort: 0 };
}

/**
 * 6t: the call's one try to get out of the water onto land (swim.ts outOfWater), as a player gets out: the land within 12 at
 * the surface, else the nearest within 64. The stop's words when there is no way out, else null. 20g2: `before`, why now
 * (before a fetch of stone or fuel, waterFirstKnobs.on), said in the trace's line.
 */
async function outOfTheWater(ctx: ActionContext, tally: Tally, before?: string, deadline = Date.now() + LAND_SWIM_MS): Promise<string | null> {
  const { bot } = ctx;
  tally.outOfWater = true;
  const near = async (): Promise<string | null> => {
    const land = surfaceSpot(bot) ?? nearestLand(bot, 64)?.position ?? null;
    return land
      ? outOfWater(ctx, land).catch((error: unknown) => {
          if (ctx.signal.aborted) throw error;
          return null;
        })
      : null;
  };
  const out = await near();
  note(bot, { water: out ?? "no way out of the water", ...(before ? { before } : {}) });
  if (out) return null;
  if (!onLandKnobs.landFirst) return "in the water, and no land to get out onto in reach of a swim";
  // 24d2 (onLandKnobs.landFirst, the owner's word: on the water at the start, find land and hunt there): the land in sight
  // farther off (the look round to LAND_LOOK), swum to at the surface or rowed with a boat carried (goTo's way over open
  // water: 13f's swim, not a bridge; 7m's boat), then out onto it as above.
  const far = await landFirst(ctx, deadline);
  if (far === "out") return null;
  return far;
}

/** 24d2 (onLandKnobs.landFirst): the top of the water the bot is in (the highest water cell over its feet), or its feet's height. */
function waterTopOf(bot: Bot): number {
  const feet = bot.entity.position.floored();
  let top = feet.y;
  for (let y = feet.y; y <= feet.y + 40; y++) {
    const info = cellInfo(bot, feet.x, y, feet.z);
    if (!info || !WATER_TOP.test(info.name)) break;
    top = y;
  }
  return top;
}

/**
 * 24d2 (onLandKnobs.landFirst): the land in sight from the water (the look round's columns, landTarget) swum or rowed to, then
 * out onto it (outOfWater). "out" when out of the water; else the call's stop in words: none in sight, or not reached.
 */
async function landFirst(ctx: ActionContext, deadline: number): Promise<string> {
  const { bot } = ctx;
  const t0 = Date.now();
  const look = visibleSurface(bot, LAND_LOOK, LAND_RAYS);
  const waterTop = waterTopOf(bot);
  const land = landTarget(seenColumns(bot, look).values(), bot.entity.position, waterTop);
  const lookMs = Date.now() - t0;
  if (!land) {
    note(bot, { landFar: "none in sight", lookMs });
    return `in the water, and no land in sight within ${LAND_LOOK} blocks to get out onto`;
  }
  const from = bot.entity.position.clone();
  const off = Math.round(Math.hypot(land.x + 0.5 - from.x, land.z + 0.5 - from.z));
  let failed: string | null = null;
  let way: Awaited<ReturnType<typeof goTo>> | null = null;
  try {
    way = await goTo(ctx, { x: land.x, z: land.z }, { range: 2, timeoutMs: Math.max(10_000, Math.min(LAND_SWIM_MS, deadline - Date.now())) });
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    failed = error instanceof Error ? error.message : String(error);
  }
  const wet = boxInWater((p) => bot.blockAt(p), bot.entity.position);
  let out: string | null = wet ? null : "on land";
  if (wet) {
    const spot = surfaceSpot(bot) ?? nearestLand(bot, 64)?.position ?? null;
    out = spot
      ? await outOfWater(ctx, spot).catch((error: unknown) => {
          if (ctx.signal.aborted) throw error;
          return null;
        })
      : null;
  }
  note(bot, {
    landFar: { at: { x: land.x, y: land.y, z: land.z }, name: land.name, off, lookMs, moved: Math.round(bot.entity.position.distanceTo(from)), ...(way?.rowed ? { rowed: way.rowed.blocks } : {}), ...(failed ? { failed: failed.slice(0, 160) } : {}), out: out ?? "still in the water" }
  });
  if (out) return "out";
  return `in the water: land in sight ${off} blocks off at (${land.x}, ${land.z}), not reached${failed ? ` (${failed.slice(0, 120)})` : ""}`;
}

/** Stone for a furnace: 8 cobblestone (of one kind) at most this often, from the stone in sight within 32. */
const STONE_FOR_STATION = 8;

/**
 * 8 cobblestone for a furnace when the raw has no station (c2's run C after: its 16 cobblestone gone on the night's
 * shelter, 46 raw meat carried uncooked to the end): stone in sight within 32 dug with the pickaxe (collect, in sight
 * in the vanilla profile), under the safety rule. Null without a pickaxe or stone in sight.
 */
async function fetchStone(ctx: ActionContext): Promise<string | null> {
  const { bot } = ctx;
  const inv = countInventory(bot.inventory.slots);
  if (!Object.keys(inv).some((n) => n.endsWith("_pickaxe"))) return null;
  const need = STONE_FOR_STATION - (inv.cobblestone ?? 0);
  if (need <= 0) return null;
  let got = 0;
  let why: string | null = null;
  const run = await safely(ctx, async (safe) => {
    try {
      const r = await collect(safe, "stone", need, { maxDistance: 32, vein: false, ...(sighted(bot) ? { seenBy: seenNow(bot) } : {}), ...dryOnly(safe) });
      got = r.collected.cobblestone ?? 0;
    } catch (error) {
      if (safe.signal.aborted) throw error;
      why = error instanceof Error ? error.message : String(error);
    }
  });
  note(bot, { stone: { need, got, ...(run.stopped ? { stopped: run.stopped } : {}), ...(why ? { why } : {}) } });
  return got > 0 ? `${got} cobblestone` : null;
}

/** Logs fetched for fuel at most this often, and so many at a time (a log is 6 items' fuel, 4 planks). */
const FUEL_AGAIN_MS = 120_000;
const FUEL_LOGS_MAX = 6;

/**
 * Fuel for the raw a station could take: coal first (6o, the owner: cook with coal, keep the wood), from the coal
 * ore in sight within 32 with its vein (collect, in sight in the vanilla profile; a pickaxe carried), else logs from
 * the trees in sight within 32, as many as the items need beyond the wood reserve; under the safety rule. What it
 * got, in words, or null.
 */
async function fetchFuel(ctx: ActionContext, short: number): Promise<string | null> {
  const { bot } = ctx;
  const coal = await fetchCoal(ctx, short);
  if (coal) return coal;
  const logs = Math.min(FUEL_LOGS_MAX, Math.ceil(short / 6));
  let got = 0;
  let why: string | null = null;
  const run = await safely(ctx, async (safe) => {
    try {
      const r = await collect(safe, "*_log", logs, { maxDistance: 32, vein: false, ...(sighted(bot) ? { seenBy: seenNow(bot) } : {}) });
      got = Object.entries(r.collected).reduce((n, [name, c]) => n + (/_log$/.test(name) ? c : 0), 0);
    } catch (error) {
      if (safe.signal.aborted) throw error;
      why = error instanceof Error ? error.message : String(error);
    }
  });
  note(bot, { fuel: { short, logs, got, ...(run.stopped ? { stopped: run.stopped } : {}), ...(why ? { why } : {}) } });
  return got > 0 ? `${got} logs` : null;
}

/** 6o: coal ore in sight within this is mined for the cooking's fuel before any tree is cut. */
export const COAL_SIGHT = 32;

/** The coal ore in sight within COAL_SIGHT mined with its vein for `short` items' fuel (a coal cooks 8). What it got, or null. */
async function fetchCoal(ctx: ActionContext, short: number): Promise<string | null> {
  const { bot } = ctx;
  if (!Object.keys(countInventory(bot.inventory.slots)).some((n) => n.endsWith("_pickaxe"))) return null;
  const ids = COAL_ORES.map((n) => bot.registry.blocksByName[n]?.id).filter((id): id is number => id !== undefined);
  const eye = eyePosition(bot);
  const seen = bot.findBlocks({ matching: ids, maxDistance: COAL_SIGHT, count: 16 }).some((c) => !sighted(bot) || blockInSight(bot, c, eye, COAL_SIGHT + 1));
  if (!seen) return null;
  const want = Math.max(1, Math.ceil(short / 8));
  let got = 0;
  let why: string | null = null;
  const run = await safely(ctx, async (safe) => {
    try {
      const r = await collect(safe, "*coal_ore", want, { maxDistance: COAL_SIGHT, vein: true, ...(sighted(bot) ? { seenBy: seenNow(bot) } : {}), ...dryOnly(safe) });
      got = (r.collected.coal ?? 0) + (r.collected.charcoal ?? 0);
    } catch (error) {
      if (safe.signal.aborted) throw error;
      why = error instanceof Error ? error.message : String(error);
    }
  });
  note(bot, { coal: { short, want, got, ...(run.stopped ? { stopped: run.stopped } : {}), ...(why ? { why } : {}) } });
  return got > 0 ? `${got} coal` : null;
}

/**
 * 8j: what the call takes up, for a request for room made in it (the model keeps it): the meat of the prey and what
 * else they drop, the food on plants and on the ground.
 */
export const GATHERED = ["beef", "porkchop", "mutton", "chicken", "rabbit", "their cooked meat", "melon_slice", "sweet_berries", "carrot", "potato", "beetroot", "apple", "wheat", "the sheep's wool", "the chickens' feathers", "the cows' leather"];
/** The food that comes in: no slot for any of it (none free, no stack with room), nothing can be taken up. */
const TAKEN_FOOD = ["beef", "porkchop", "mutton", "chicken", "rabbit", "melon_slice", "sweet_berries", "carrot", "potato", "beetroot", "apple"];

/**
 * mc.gatherFood: the food for the Nether in one go (see the head of this file). Throws invalid_argument for a
 * bad target or time; everything else ends in the result's stoppedBecause.
 */
export async function gatherFood(ctx: ActionContext, options: GatherFoodOptions = {}): Promise<GatherFoodResult> {
  // 8j: room for the drops while it runs (z2g-s3: 0 free slots, the meat of every kill left lying): the purpose named in
  // any request for room inside it, what went out said in the result.
  const t0 = Date.now();
  const target = mealsTarget(options.meals);
  // gf1: the call's own digs (its climb's stair) are no cave to its walks kept to the surface.
  const stopDigs = watchOwnDigs(ctx.bot);
  let r: GatherFoodResult;
  try {
    r = await withRoomPurpose(ctx.bot, { asking: `mc.gatherFood (to ${target} meals)`, wanted: GATHERED }, () => gatherFoodHere(ctx, options));
  } finally {
    stopDigs();
  }
  const made = roomThrownSince(ctx.bot, t0);
  return made ? { ...r, madeRoom: made } : r;
}

async function gatherFoodHere(ctx: ActionContext, options: GatherFoodOptions): Promise<GatherFoodResult> {
  const { bot } = ctx;
  // 6o: in the Nether the owner's fallback: a lone hoglin in sight, its porkchops cooked (netherFood, below).
  if (normalizeDimension(bot.game?.dimension) === "the_nether") return netherFood(ctx, options);
  const target = mealsTarget(options.meals);
  const seconds = gatherSeconds(options.maxSeconds);
  const t0 = Date.now();
  const deadline = t0 + seconds * 1000;
  const book = bookOf(bot);
  const tally: Tally = { killed: {}, picked: {}, eaten: {}, cooked: 0, baked: 0, walked: 0, legs: 0, areas: 0, avoided: 0 };
  const startInv = countInventory(bot.inventory.slots);
  const gained: Record<string, number> = {};
  // The walk and the meals the body eats, sampled: the inventory's food between two looks, eaten when the hunger
  // bar rose, gained when it grew (not while the batch cooks: that turns raw into cooked).
  let lastPos = bot.entity.position.clone();
  let lastFood = bot.food;
  let lastInv = foodItems(startInv);
  let cooking = false;
  const sampler = setInterval(() => {
    if (!bot.entity) return;
    const p = bot.entity.position;
    tally.walked += Math.hypot(p.x - lastPos.x, p.z - lastPos.z);
    lastPos = p.clone();
    const inv = foodItems(countInventory(bot.inventory.slots));
    if (bot.food > lastFood) {
      for (const [name, n] of Object.entries(lastInv)) if ((inv[name] ?? 0) < n) add(tally.eaten, name, n - (inv[name] ?? 0));
    } else if (!cooking) {
      for (const [name, n] of Object.entries(inv)) if (n > (lastInv[name] ?? 0)) add(gained, name, n - (lastInv[name] ?? 0));
    }
    lastFood = bot.food;
    lastInv = inv;
  }, 250);
  let stopped = "";
  let fuelAgain = 0;
  let stoneAgain = 0;
  let fetchAgain = 0;
  let fillAgain = 0;
  /** 8j: the last room-making's outcome (a stop for a full inventory says it). */
  let room: RoomMade | null = null;
  let unhealedNoted = false;
  /** 24d (lookedStop): legs walked since a chunk not looked over before or a food taken. */
  let idleLegs = 0;
  note(bot, { start: { target, seconds, meals: countMeals(startInv), at: roundPos(bot.entity.position) } });
  try {
    let offs = 0;
    for (let step = 0; step < MAX_STEPS; step++) {
      throwIfAborted(ctx);
      // 6o: against a block that hurts (a cactus): off it before anything else (a few times a call at most).
      if (offs < 5 && (await offHurtingBlock(ctx))) {
        offs += 1;
        continue;
      }
      // throw2 (makeRoom.ts throwBack): what came back of the body's throws (the hunt's walks over them) out again at once, away
      // from the prey in sight.
      if (backPending(bot) && !callUnsafe(bot)) await throwBack(ctx, { away: preyAbout(bot, HUNT_SIGHT).slice(0, 6).map((p) => p.entity.position) });
      // 8j: the reserve of free slots kept for what a kill drops (the model says what can go, makeRoom.ts), thrown away
      // from the prey in sight. Not in danger (the gathering's rule; the throw's own is stricter).
      if (freeSlotsOf(bot) < ROOM_RESERVE && !callUnsafe(bot)) {
        room = await makeRoom(ctx, { away: preyAbout(bot, HUNT_SIGHT).slice(0, 6).map((p) => p.entity.position) });
        if (room.thrown.length > 0 || room.final) note(bot, { room: roomWords(room) });
      }
      // A batch of the body's left in its station (a flight took the bot away, a program cut it): back for it first.
      if (Date.now() >= fetchAgain && normalizeDimension(bot.game?.dimension) === "overworld" && !callUnsafe(bot)) {
        const load = reclaimLoad(bot, LOAD_BACK_WITHIN);
        if (load && load.dimension === normalizeDimension(bot.game?.dimension)) {
          fetchAgain = Date.now() + 60_000;
          cooking = true;
          const back = await backToLoad(ctx, deadline, tally);
          cooking = false;
          // 10g: its station not reached (no way to it): not gone back to again in this call (z10a-s5 at 131.8: again
          // at once from 3 blocks off it, then 6 minutes waiting there for a load it could not get at).
          if (back === UNREACHED) {
            fetchAgain = Infinity;
            continue;
          }
          if (back) {
            stopped = back;
            break;
          }
          continue;
        }
      }
      // 10t, the owner's word (bucketFill.ts): an empty bucket alone filled at the water in sight on the way, by the rule
      // between programs (z10l-s6 carried it empty through 12 minutes of this call at the surface, a lake beside a leg).
      if (Date.now() >= fillAgain) {
        const fill = bucketFillWanted(bot, { busy: false, fighting: false, hand: ctx.hand });
        if (fill) {
          fillAgain = Date.now() + 30_000;
          note(bot, { bucket: await fillBucket(ctx, fill) });
          continue;
        }
      }
      const inv = countInventory(bot.inventory.slots);
      let cook = cookingAtHand(bot, inv);
      // Raw a station could take with no fuel for it: coal ore in sight first, then wood from the trees in sight (at most every 2 minutes).
      // 6o: below ground the coal in sight only (no climb to the surface for wood while coal will do), and by night too.
      const below = undergroundAt(bot);
      const fuelDue = (): boolean => cook.fuelShort >= PLACE_MIN && Date.now() >= fuelAgain && normalizeDimension(bot.game?.dimension) === "overworld" && (below || dayLeftMs(timeOfDay(bot)) > 0 || fullGearNow(bot)) && !callUnsafe(bot);
      const stoneDue = (): boolean => cook.stoneShort >= PLACE_MIN && Date.now() >= stoneAgain && normalizeDimension(bot.game?.dimension) === "overworld" && (dayLeftMs(timeOfDay(bot)) > 0 || fullGearNow(bot)) && !undergroundAt(bot) && !callUnsafe(bot);
      // 20g2 (waterFirstKnobs.on): a fetch due in the water: 6t's way out of the water first (once a call); still in it, no fetch.
      const wet = waterFirstKnobs.on && boxInWater((p) => bot.blockAt(p), bot.entity.position);
      if (wet && !tally.outOfWater && (fuelDue() || stoneDue())) {
        const why = await outOfTheWater(ctx, tally, "before stone or fuel for the cooking", deadline);
        if (why) {
          stopped = why;
          break;
        }
        continue;
      }
      if (!wet && fuelDue()) {
        fuelAgain = Date.now() + FUEL_AGAIN_MS;
        if (below) await fetchCoal(ctx, cook.fuelShort);
        else await fetchFuel(ctx, cook.fuelShort);
        cook = cookingAtHand(bot, countInventory(bot.inventory.slots));
      }
      // Raw with no station to be had: 8 cobblestone from the stone in sight for a furnace (at most every 2 minutes;
      // 6o: again at once, up to twice, after a fetch that got some but not all 8: the coordinator's review run had 7
      // of 8 and walked off on its legs, never to see stone again).
      if (!wet && stoneDue()) {
        stoneAgain = Date.now() + FUEL_AGAIN_MS;
        for (let again = 0; again < 3 && (await fetchStone(ctx)) !== null && (countInventory(bot.inventory.slots).cobblestone ?? 0) < STONE_FOR_STATION && !ctx.signal.aborted; again++);
        cook = cookingAtHand(bot, countInventory(bot.inventory.slots));
      }
      const call = judgeGather({
        dimension: normalizeDimension(bot.game?.dimension),
        timeOfDay: timeOfDay(bot),
        now: Date.now(),
        deadline,
        meals: countMeals(inv),
        cookable: cook.cookable,
        raw: rawCarried(inv).reduce((n, r) => n + r.count, 0),
        target,
        cookMs: cookMsFor(cook.cookable, cook.perItemMs),
        underground: undergroundAt(bot),
        unsafe: callUnsafe(bot),
        health: bot.health,
        nightOk: nightOkNow(bot),
        canHeal: canHealNow(bot)
      });
      // 9b: said once a call when it goes on under SAFE_HEALTH because the body cannot heal (17d: the floor, 0 by day).
      if (!unhealedNoted && bot.health < SAFE_HEALTH && !canHealNow(bot) && call.what !== "stop") {
        unhealedNoted = true;
        note(bot, { cannotHeal: { health: Math.round(bot.health * 10) / 10, food: bot.food, floor: lowHuntKnobs.day ? 0 : HUNT_FLOOR, step: call.what } });
      }
      if (call.what === "stop") {
        stopped = call.why;
        break;
      }
      if (call.what === "cook") {
        cooking = true;
        const why = await cookAll(ctx, deadline, tally);
        cooking = false;
        if (why) {
          stopped = why;
          break;
        }
        continue;
      }
      if (call.what === "surface") {
        const why = await climbUp(ctx, deadline, tally);
        if (why) {
          stopped = why;
          break;
        }
        continue;
      }
      if (call.what === "heal") {
        // 9b: the wait ends too once the body can no longer heal (its food eaten, the bar under 18): the next step hunts.
        // 10k: the heal is a wait of its own (standstill.ts).
        const healed = await waitingOnPurpose(bot, "healing", () => waitFor(ctx, () => bot.health >= SAFE_HEALTH || !canHealNow(bot), Math.min(HEAL_MS, Math.max(0, deadline - Date.now())), 500));
        if (!healed) {
          stopped = `low health (${Math.round(bot.health)}/20)`;
          break;
        }
        continue;
      }
      if (call.what === "avoid") {
        const why = await avoid(ctx, tally, call.why);
        if (why) {
          stopped = why;
          break;
        }
        continue;
      }
      // 6t: in water (the call begun at a sea floor, a climb that came up into it): out onto the land first, once a
      // call, as a player gets out (swim.ts outOfWater); the legs and the hunt are the land's.
      if (!tally.outOfWater && boxInWater((p) => bot.blockAt(p), bot.entity.position)) {
        const why = await outOfTheWater(ctx, tally, undefined, deadline);
        if (why) {
          stopped = why;
          break;
        }
        continue;
      }
      // 8j: no slot for any food (none free, no stack with room) and none made (no model, or it kept everything): the
      // hunt would leave every drop lying (z2g-s3: 3.8 minutes, 13 meals at the start and 13 at the end).
      if (freeSlotsOf(bot) === 0 && room?.final && room.thrown.length === 0 && !TAKEN_FOOD.some((n) => roomForItem(bot, n))) {
        stopped = `inventory full: no slot for the food, and ${room.skipped ?? "nothing thrown out"}`;
        break;
      }
      // Food in sight, else the next leg.
      const took = await takeFoodInSight(ctx, book, tally);
      if (took === "taken") idleLegs = 0;
      if (took === "taken" || took === "tried") continue;
      if (took !== "none") {
        // Stopped for safety in the middle of it: the next step weighs it.
        continue;
      }
      const areasBefore = tally.areas;
      markLooked(bot, book, tally);
      if (tally.areas > areasBefore) {
        idleLegs = 0;
        // 24d2: the way back from the water found ground not looked over: the search goes on there as anywhere.
        tally.backLegs = 0;
      }
      // 24d (huntedOutKnobs.lookedStop; z24a: calls of 59 to 72 legs and some 2,000 blocks with 0 to 7 new chunks and 0 or 1
      // kill, 2 or 3 meals eaten on each): the ground in reach on foot hunted out, said so, not walked round again.
      const out = huntedOut(idleLegs, Math.max(cook.stoneShort, cook.fuelShort));
      if (out) {
        stopped = out;
        break;
      }
      const legsBefore = tally.legs;
      const walked = await walkLeg(ctx, book, tally, deadline);
      if (walked) {
        stopped = walked;
        break;
      }
      // 24d2 (onLandKnobs.stay, the owner's word on the peninsula): the way back over the land from the water is no idle leg,
      // BACK_LEGS of them at most (the call does not end on its way back to the land not looked over).
      if (tally.legs > legsBefore) {
        if ((tally.backLegs ?? 0) > 0) tally.backLegs = (tally.backLegs ?? 0) - 1;
        else idleLegs += 1;
      }
    }
    if (!stopped) stopped = "steps";
  } finally {
    clearInterval(sampler);
  }
  // 6o: never left against a block that hurts (the cactus of c2's after-G).
  if (!ctx.signal.aborted) await offHurtingBlock(ctx);
  // Wheat into bread at a table at hand (6n: hay and ripe wheat are taken only then).
  if (!ctx.signal.aborted) tally.baked += await bake(ctx);
  // The owner's word: every chicken in sight is killed and its feathers picked up, whatever the meals carried (the
  // watcher's own hunt, under its safety rule; by night too when that holds, as between programs).
  let chickens: string | undefined;
  // gf1: a chicken below the surface starts no hunt, and the hunt's ways and fights keep to the surface (keepToSurface).
  if (!ctx.signal.aborted && normalizeDimension(bot.game?.dimension) === "overworld" && preyAbout(bot, 30, true).some((p) => p.name === "chicken" && !p.baby && !p.below)) {
    chickens = await keepToSurface(ctx, (kept) => huntChickens(kept), (line) => note(bot, { surface: line }));
  }
  const inv = countInventory(bot.inventory.slots);
  const meals = countMeals(inv);
  // 6o (the review's whole-file run): a batch that met the target in its last seconds ended "time"; met is met.
  if (meals >= target && stopped !== "target") {
    note(bot, { stopWas: stopped });
    stopped = "target";
  }
  const raw = rawCarried(inv).reduce((n, r) => n + r.count, 0);
  const got: Record<string, number> = {};
  for (const [name, n] of Object.entries(gained)) if (n > 0) got[name] = n;
  const result: GatherFoodResult = {
    meals,
    target,
    raw,
    got,
    killed: tally.killed,
    picked: tally.picked,
    cooked: tally.cooked,
    ...(tally.baked ? { baked: tally.baked } : {}),
    eaten: tally.eaten,
    walked: Math.round(tally.walked),
    legs: tally.legs,
    areas: tally.areas,
    ...(tally.climbedFrom !== undefined ? { climbedFrom: tally.climbedFrom } : {}),
    ...(chickens ? { chickens } : {}),
    seconds: Math.round((Date.now() - t0) / 100) / 10,
    stoppedBecause: stopped,
    // 17d: the night's words for a bot too hurt for the night (lowHuntKnobs.night). 19j: in the overworld, what going back to
    // the work left in the Nether wants (netherOut.ts foodAheadNow). 19j2: the gate's meals (netherFirstFood.ts: 40 on the End
    // run's first way in).
    next: nextWords(stopped, meals, raw, target, stopped === "night" && lowHuntKnobs.night && tooHurtNow(bot) ? { health: bot.health } : undefined, normalizeDimension(bot.game?.dimension) === "overworld" ? foodAheadNow(bot) : null, normalizeDimension(bot.game?.dimension) === "overworld" ? netherFoodGateOf(bot) : KIT_FOOD),
    position: roundPos(bot.entity.position)
  };
  // 24d: the sea's chunks set down as looked over, in the trace only (the result's fields are the model's).
  note(bot, { end: { ...result, next: undefined, ...(tally.sea ? { sea: tally.sea } : {}), ...(tally.turnedBack ? { turnedBack: tally.turnedBack } : {}) } });
  return result;
}

/**
 * What to do after the call, by why it stopped; 17d: `low`, stopped by the night too hurt for it (tooHurtBy). 19j: `ahead`,
 * what going back to the work left in the Nether wants (netherOut.ts): under it, its target met or the night is no "go on"
 * (z19d-s5 asked for 16 some thirty times and went in with 16; z19b-s2 went in at night with the night's "or go on"). 19j2:
 * `gate`, the gate's meals now (netherFirstFood.ts: 40 on the End run's first way in): under it no "go on" (z19a-s1 asked for
 * 16 and was told "the food is there (17.4 meals): go on").
 */
export function nextWords(stopped: string, meals: number, raw: number, target: number, low?: { health: number }, ahead?: FoodAhead | null, gate: number = KIT_FOOD): string {
  const enough = meals >= gate;
  const rawWords = raw > 0 ? `; the ${raw} raw you carry the body cooks while you wait (mc.wait) or stay in one place` : "";
  const more = ahead && meals < ahead.need ? ahead : null;
  if (stopped === "target" && more) return `${meals} meals, the ${target} asked for; ${aheadWords(more)}: call mc.gatherFood() again (with no meals given it goes on to ${GATHER_MEALS}) before you go down`;
  if (stopped === "target" && !enough && gate > KIT_FOOD) return `${meals} meals, the ${target} asked for; ${firstWayWords(gate)}: call mc.gatherFood() again (with no meals given it goes on to ${GATHER_MEALS}) before you go down`;
  if (stopped === "target") return `the food is there (${meals} meals): go on, down to cast the portal or to it`;
  // 17d, the owner's word (z17d-s5: "night" said "below ground by preference", and the model's stair at 3 opened a cave): too
  // hurt for the night with nothing that heals, the night is spent walled in where it is, no other work.
  if (stopped === "night" && low) {
    return `night: no hunt until day, and at health ${Math.round(low.health)}/20 with nothing that heals you (no food the body eats, the bar under 18): no walk, no stair and no mining tonight. Wait where you are (mc.wait): at the surface the body walls you in as the night falls and holds you there until the day (with a bed or 3 wool and 3 planks carried it sleeps the night away instead); at daybreak call mc.gatherFood() again: by day it gathers at any health`;
  }
  // 6o, the owner's night rule (2026-11-21), in round 6p's words (its night routine): no idle night; other work
  // meanwhile, below ground by preference; the body sleeps when it carries a bed or 3 wool and 3 planks.
  if (stopped === "night") {
    const said = more ? `${enough ? `the Nether's ${gate} are there, but ` : ""}${aheadWords(more)}; ` : enough ? `the Nether's ${gate} are there; ` : gate > KIT_FOOD ? `${firstWayWords(gate)}; ` : "";
    return `${said}night: no hunt until day; do other work meanwhile, below ground by preference (mining, ore, obsidian), at the surface with the care your armour allows; with a bed or 3 wool and 3 planks carried the body sleeps the night away${rawWords}; then call mc.gatherFood() again${enough && !more ? " or go on" : ""}`;
  }
  if (stopped === "time" || stopped === "steps") {
    if (more && target < more.need) return `${meals} of ${target} meals${rawWords}; ${aheadWords(more)}: call mc.gatherFood() again with no meals given, it goes on outward from here to ${GATHER_MEALS}`;
    return `${meals} of ${target} meals${rawWords}: call mc.gatherFood() again, it goes on outward from here`;
  }
  // 24d (huntedOutKnobs.lookedStop; z24a was told "it goes on outward from here" after 71 legs round the same coast): the
  // ground in reach on foot is hunted out; a call here again walks it again.
  if (stopped.startsWith("hunted out")) {
    // 24d2 (onLandKnobs.stay, the owner's word: stay on land, on land there is food almost everywhere): on over land, not
    // by boat over the sea.
    const go = onLandKnobs.stay ? "Walk on over land (along the coast, not out over the sea)" : "Go";
    const by = onLandKnobs.stay ? "" : " (by boat where water lies between)";
    return `${meals} of ${target} meals${rawWords}: the ground in reach on foot from here is looked over (the call keeps where it looked, the sea's water included), and a call here again finds nothing new. ${go} to land it has not looked over, more than ${FRESH_FAR} blocks off${by}, then call mc.gatherFood() again there`;
  }
  if (stopped === "not in the overworld") return "food is gathered in the overworld and, as a fallback, from hoglins in the Nether";
  if (stopped.startsWith("no hoglin")) return `${meals} of ${target} meals${rawWords}: hoglins live in the crimson forests (red nylium, crimson fungus trees); go to one away from lava and edges, then call mc.gatherFood() again; or back to the overworld for food`;
  if (stopped.startsWith("hoglins together")) return "a group: never hunted (the reflexes flee from groups); wait for one to come alone, or go elsewhere, then call mc.gatherFood() again";
  if (stopped.startsWith("by a drop") || stopped.startsWith("by lava")) return "its hit throws you some 5 blocks: wait until it is away from the drop or the lava, or another one, then call mc.gatherFood() again";
  if (stopped.startsWith("not armoured")) return "hoglins hit hard: hunt them only with armour on (iron or better), or get food in the overworld";
  if (stopped.startsWith("low health")) return "heal first (eat, stay out of fights), then call mc.gatherFood() again";
  // 9b: no "heal first" where nothing heals (z7c-s1 waited for health it could not get, and the night came).
  if (stopped.startsWith(TOO_HURT)) return "only food heals you now (none carried that the body eats, and under a hunger bar of 18 there is no healing by itself): waiting heals nothing. Keep clear of every hostile (at night below ground with a block over the head); take food that needs no fight (berries, apples, melons, food lying about), or a lone passive animal in sight with mc.attack when no hostile is about";
  // 8j: the body asks the model what can go when a gathering needs a slot; this time nothing went out.
  if (stopped.startsWith("inventory full")) return `${meals} of ${target} meals: no free slot and nothing went out; put what the task does not need in a chest (mc.deposit) or use it up, then call mc.gatherFood() again`;
  if (stopped.startsWith("danger")) return "get clear of the hostiles (or fight them), then call mc.gatherFood() again";
  if (stopped.startsWith("no way up")) return "dig up to the surface yourself (mc.goTo a point above), then call mc.gatherFood() again";
  if (stopped.startsWith("cannot cook")) return `${stopped.replace(/^cannot cook( in the Nether)?: /, "")}: get that, then wait (mc.wait) and the body cooks the raw`;
  return `${meals} of ${target} meals${rawWords}`;
}

function roundPos(p: Vec3Like): Vec3Like {
  return { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) };
}

function markLooked(bot: Bot, book: Book, tally: Tally): void {
  const now = Date.now();
  for (const key of areasAround(bot.entity.position)) {
    if (!book.looked.has(key)) tally.areas += 1;
    book.looked.set(key, now);
  }
  // 24d (huntedOutKnobs.seaLooked): the sea's chunks in sight are looked over too (not counted as ground looked over: tally.areas).
  // 24d2 (onLandKnobs.stay): and kept as the sea's, for seaPast.
  if (huntedOutKnobs.seaLooked || onLandKnobs.stay) {
    let sea = 0;
    for (const key of seaAreas(seenKinds(bot))) {
      if (onLandKnobs.stay) book.sea.add(key);
      if (!huntedOutKnobs.seaLooked || book.looked.has(key)) continue;
      book.looked.set(key, now);
      sea += 1;
    }
    if (sea > 0) tally.sea = (tally.sea ?? 0) + sea;
  }
}

/** 24d: water, ice and the sea's plants; what is over the sea's floor. */
const SEA_KINDS = /^(water|bubble_column|kelp|kelp_plant|seagrass|tall_seagrass|ice|packed_ice|blue_ice|frosted_ice)$/;

/** 24d: the look round's cells (the legs' own, kept a few seconds) as water, dry ground (nothing of the sea or lava over it) or neither. */
function seenKinds(bot: Bot): Array<{ x: number; z: number; kind: SeenKind }> {
  const states = bot.registry.blocksByStateId;
  const out: Array<{ x: number; z: number; kind: SeenKind }> = [];
  for (const cell of visibleSurface(bot, 72, 6000).values()) {
    const name = states[cell.stateId]?.name ?? "";
    if (SEA_KINDS.test(name)) {
      out.push({ x: cell.x, z: cell.z, kind: "water" });
      continue;
    }
    if (!name || name === "lava") continue;
    const above = cellInfo(bot, cell.x, cell.y + 1, cell.z);
    out.push({ x: cell.x, z: cell.z, kind: above && !SEA_KINDS.test(above.name) && above.name !== "lava" ? "dry" : "other" });
  }
  return out;
}

/**
 * The best food in sight taken: prey (killed in melee, its drops picked up by attack), a plant (mined, its drop
 * picked up) or food lying there; one at a time, under the safety rule. "none" when nothing is in sight.
 */
async function takeFoodInSight(ctx: ActionContext, book: Book, tally: Tally): Promise<"taken" | "tried" | "none" | string> {
  const { bot } = ctx;
  const now = Date.now();
  const table = tableAtHand(bot);
  const prey = preyOrder(preyAbout(bot, HUNT_SIGHT, true).filter((p) => !skipped(book, `prey ${p.id}`, now)));
  const forage = forageInSight(bot, book, table);
  const lying = foodOnGround(bot, book, table);
  // The best of the three by meals per block (a pickup lying near first: it goes in a few s).
  type Pick = { kind: "prey"; p: PreySeen } | { kind: "plant"; f: Forage } | { kind: "item"; g: GroundFood };
  const options: Array<{ pick: Pick; score: number }> = [];
  if (prey[0]) options.push({ pick: { kind: "prey", p: prey[0] }, score: preyValue(prey[0].name) / (prey[0].distance + FIGHT_BLOCKS) });
  if (forage[0]) options.push({ pick: { kind: "plant", f: forage[0] }, score: forage[0].meals / (forage[0].distance + 4) });
  if (lying[0]) options.push({ pick: { kind: "item", g: lying[0] }, score: (groundFoodValue(lying[0].name, table) * lying[0].count) / (lying[0].distance + 2) });
  if (options.length === 0) return "none";
  options.sort((a, b) => b.score - a.score);
  const pick = options[0].pick;
  if (pick.kind === "prey") return huntOne(ctx, book, tally, pick.p, true);
  if (pick.kind === "plant") return takePlant(ctx, book, tally, pick.f);
  return pickUpFood(ctx, book, tally, pick.g);
}

/**
 * 13y: the best grown prey in sight within `within` that no try left (the book's skip), as the call chooses it (preyOrder),
 * or null: what mc.findStronghold's legs take for the End's food (wayFood.ts).
 */
export function preyInSight(bot: Bot, within: number): PreySeen | null {
  const book = bookOf(bot);
  const now = Date.now();
  return preyOrder(preyAbout(bot, within).filter((p) => !skipped(book, `prey ${p.id}`, now)), within)[0] ?? null;
}

/** 13y: one prey hunted as the call hunts it (huntOne: a cheap way or none, the call's safety rule), for wayFood.ts. */
export function huntPrey(ctx: ActionContext, p: PreySeen): Promise<"taken" | "tried" | string> {
  const tally: Tally = { killed: {}, picked: {}, eaten: {}, cooked: 0, baked: 0, walked: 0, legs: 0, areas: 0, avoided: 0 };
  return huntOne(ctx, bookOf(ctx.bot), tally, p);
}

/** 13y: the call's safety rule now (callUnsafe: the gathering's by the gear, the floor by whether the body can heal). */
export function huntUnsafe(bot: Bot): string | null {
  return callUnsafe(bot);
}

/**
 * One prey hunted. gf1: `surface` (the call's own hunt, not wayFood.ts's): the way to it and the fight kept to the surface
 * (keepToSurface), and a prey that goes below the surface in the fight (into a cave mouth, down a ravine) left there.
 */
/**
 * 24d2 (onLandKnobs.stay: the walks to prey stay on land): the prey swims, its cell and the one under it hold water (out in the
 * sea or a deep river, not wading at the edge). The drill's tip, the fix's reps (job 1 and the measured job): a cow hit at the
 * coast's strip ran into the sea, the fight followed it in, the bot sank to y 57 (the water's top 62) and the air reflex cut it
 * five times in one; 6t's way out once a call. Pure (the reader of the cells given).
 */
export function preySwims(blockAt: (at: Vec3) => Block | null, at: Vec3Like): boolean {
  const feet = new Vec3(Math.floor(at.x), Math.floor(at.y), Math.floor(at.z));
  return holdsWater(blockAt(feet)) && holdsWater(blockAt(feet.offset(0, -1, 0)));
}

async function huntOne(ctx: ActionContext, book: Book, tally: Tally, p: PreySeen, surface = false): Promise<"taken" | "tried" | string> {
  const { bot } = ctx;
  const entity = bot.entities[p.id];
  const key = `prey ${p.id}`;
  if (!entity) return "tried";
  // 24d2 (onLandKnobs.stay): prey out in the water is not gone after, and one that runs out into it is left (atSea, watched).
  const atSea = (): string | null => {
    if (!onLandKnobs.stay) return null;
    const e = bot.entities[p.id];
    return e && preySwims((at) => bot.blockAt(at), e.position) ? `the ${p.name} went out into the water: not followed in` : null;
  };
  const wet = atSea();
  if (wet) {
    book.skip.set(key, Date.now() + SKIP_MS);
    note(bot, { left: p.name, why: wet });
    return "tried";
  }
  const kept = <T>(c: ActionContext, work: (c: ActionContext) => Promise<T>): Promise<T> => (surface ? keepToSurface(c, work, (line) => note(bot, { surface: line })) : work(c));
  if (p.distance > 4) {
    const way = await kept(ctx, () => wayTo(bot, entity.position));
    if (!way) {
      book.skip.set(key, Date.now() + SKIP_MS);
      return "tried";
    }
    if (!cheapWay(way.length, way.cost, true)) {
      // Far but on a cheap way (the cost for its length): nearer first; dear (digging, building, a climb): left.
      if (way.cost > way.length * 1.6 + 6 || way.length > HUNT_SIGHT * 1.5) {
        book.skip.set(key, Date.now() + SKIP_MS);
        return "tried";
      }
      const nearer = await safely(ctx, (safe) =>
        kept(safe, async (walk) => {
          try {
            await runGoal(walk, new goals.GoalNear(entity.position.x, entity.position.y, entity.position.z, 6), FIGHT_MS, `nearer to the ${p.name}`);
          } catch (error) {
            if (walk.signal.aborted) throw error;
          }
        })
      );
      if (nearer.stopped) return nearer.stopped;
      return "tried";
    }
  }
  let failed: string | null = null;
  // gf1: the prey's place watched in the fight (the rule on): gone below the surface, it is left, not followed in.
  const below = surface && surfaceRuleOn(bot) ? belowSurfaceOf(bot) : null;
  const preyBelow = (): string | null => {
    const e = bot.entities[p.id];
    return below && e && belowAt(below, e.position) ? `the ${p.name} went below the surface (a cave or a ravine): not followed in` : null;
  };
  const fight = await safely(ctx, (safe) =>
    kept(safe, async (fighting) => {
      try {
        if (!below && !onLandKnobs.stay) {
          await attack(fighting, p.id, { timeoutMs: FIGHT_MS, heal: false });
          return;
        }
        const watched = await whileSafe(fighting, (w) => attack(w, p.id, { timeoutMs: FIGHT_MS, heal: false }), () => preyBelow() ?? atSea());
        if (watched.stopped) failed = watched.stopped;
      } catch (error) {
        if (fighting.signal.aborted) throw error;
        failed = error instanceof Error ? error.message : String(error);
      }
    })
  );
  if (fight.stopped) return fight.stopped;
  if (failed) {
    book.skip.set(key, Date.now() + SKIP_MS);
    note(bot, { left: p.name, why: failed });
    return "tried";
  }
  add(tally.killed, p.name);
  return "taken";
}

async function takePlant(ctx: ActionContext, book: Book, tally: Tally, f: Forage): Promise<"taken" | "tried" | string> {
  let failed: string | null = null;
  // gf1: the walk to the plant and to its drop kept to the surface (keepToSurface).
  const dig = await safely(ctx, (safe) =>
    keepToSurface(
      safe,
      async (kept) => {
        try {
          await mine(kept, f.position, { pickUp: true });
        } catch (error) {
          if (kept.signal.aborted) throw error;
          failed = error instanceof Error ? error.message : String(error);
        }
      },
      (line) => note(ctx.bot, { surface: line })
    )
  );
  if (dig.stopped) return dig.stopped;
  if (failed) {
    book.skip.set(`block ${f.position}`, Date.now() + SKIP_MS);
    note(ctx.bot, { left: f.name, at: roundPos(f.position), why: failed });
    return "tried";
  }
  add(tally.picked, f.name);
  return "taken";
}

async function pickUpFood(ctx: ActionContext, book: Book, tally: Tally, g: GroundFood): Promise<"taken" | "tried" | string> {
  const { bot } = ctx;
  let taken = false;
  // gf1: the walk to food lying kept to the surface (keepToSurface).
  const walk = await safely(ctx, (safe) =>
    keepToSurface(
      safe,
      async (kept) => {
        try {
          await runGoal(kept, new goals.GoalNear(g.position.x, g.position.y, g.position.z, 1), 8000 + g.distance * 400, `pick up ${g.name}`);
        } catch (error) {
          if (kept.signal.aborted) throw error;
        }
        taken = !!(await waitFor(kept, () => (bot.entities[g.id] ? null : true), 1500, 50));
      },
      (line) => note(bot, { surface: line })
    )
  );
  if (walk.stopped) return walk.stopped;
  if (!taken) {
    book.skip.set(`item ${g.id}`, Date.now() + SKIP_MS);
    return "tried";
  }
  add(tally.picked, "ground", g.count);
  return "taken";
}

/** One leg on along the heading chosen, stopped early by prey in sight, danger or the dusk. A reason to stop the call, or null. */
async function walkLeg(ctx: ActionContext, book: Book, tally: Tally, deadline: number): Promise<string | null> {
  const { bot } = ctx;
  const here = bot.entity.position;
  const spot = areaKey(here.x, here.z);
  const blocked = new Set<number>();
  for (const [k, h] of book.blocked) if (k.startsWith(`${spot} `)) blocked.add(h);
  // 7o (z1v-s6b: the last leg ended 6 to 8 blocks from polar bears about their cubs): no heading whose leg passes a
  // family within BEAR_CLEAR nearer than it is now, for this leg only (bears.ts).
  const bears = bearFamilies(bot, LEG + 16 + BEAR_CLEAR);
  const towardBears = headingsTowardBears(here, bears, LEG + 16);
  for (const h of towardBears) blocked.add(h);
  // 7q: no leg into a pillager outpost (outpost.ts); from inside one, only out of it.
  for (const h of outpostHeadings(bot, LEG + 16)) blocked.add(h);
  // 14e: nor into a bastion remnant of the Nether (bastion.ts); from inside one, only out of it.
  for (const h of bastionHeadings(bot, LEG + 16)) blocked.add(h);
  const looked = new Set(book.looked.keys());
  const near = headingViews(bot);
  // 24d2 (onLandKnobs.stay): where the legs' looks saw the sea past the land (seaPast), for the far band's fresh share (landEnds).
  for (let i = 0; i < 8; i++) if (seaPast(here, i, book.sea)) near[i].seaPast = true;
  // 24d2 (onLandKnobs.desert): the F3 line's biome at the feet; in a desert with no green ground in sight within 72, the green
  // ground the eyes see out to LAND_LOOK (farGreen: a desert is flat and open, a player sees the green beyond it).
  const biome = biomeHere(bot);
  const view = desertNow(near, biome) && !greenPull(near, shutHeadings(near, blocked)) ? farGreen(bot, near) : near;
  const heading = chooseHeading(here, view, looked, book.previous, blocked, biome, onLandKnobs.stay && (tally.backLegs ?? 0) > 0);
  if (heading === null) return `no way on: every heading from here was blocked${towardBears.size > 0 ? ` (${towardBears.size} of them by polar bears about their cubs)` : ""}`;
  // 24d2: said in the trace (whatever the knobs): the headings the eyes see as mostly water, whether the leg's is one (overSea),
  // whether they were shut (stay); and a desert's leg (desert: toward the green in sight, or straight on).
  const shut = shutHeadings(view, blocked);
  const wet = view.map((v, i) => (mostlyWater(v) ? i : -1)).filter((i) => i >= 0);
  const desert = desertNow(view, biome);
  const dry = [...barrenHeadings(view, shut)];
  // 24d2 (onLandKnobs.stay), the owner's word on the peninsula: water on every side ahead, the leg back over the land; the way
  // back's legs are not idle (BACK_LEGS).
  const back = onLandKnobs.stay && turnedBack(book.previous, heading, new Set([...shut].filter((h) => !blocked.has(h))));
  if (back) {
    tally.turnedBack = (tally.turnedBack ?? 0) + 1;
    tally.backLegs = BACK_LEGS;
  }
  if (wet.length > 0 || desert || back || dry.length > 0) {
    note(bot, {
      heading: COMPASS[heading],
      ...(back ? { turnBack: true } : {}),
      ...(wet.length > 0 ? { sea: wet.map((h) => COMPASS[h]).join(" "), ...(wet.includes(heading) ? { overSea: true } : {}), ...(wet.some((h) => shut.has(h) && !blocked.has(h)) ? { shut: true } : {}) } : {}),
      ...(desert ? { desert: biome || "seen", green: greenPull(view, shut) ? "in sight" : "none in sight" } : {}),
      ...(dry.length > 0 ? { barrenShut: dry.map((h) => COMPASS[h]).join(" ") } : {})
    });
  }
  // 24d (huntedOutKnobs.farFresh): said in the trace when the heading was the far band's.
  if (huntedOutKnobs.farFresh && nearThin(here, looked, shut)) {
    // 24d2: and the headings whose far share the land's end took (landEnds: by the eyes now, or by the sea seen before).
    const ends = view.map((v, i) => (landEnds(v) ? COMPASS[i] + (v.seaPast ? "" : " (eyes)") : "")).filter((t) => t);
    note(bot, { far: COMPASS[heading], ...(ends.length > 0 ? { landEnds: ends.join(", ") } : {}) });
  }
  return walkHeading(ctx, book, tally, deadline, heading, bears);
}

/** gf1: one leg toward a heading given (0 north, clockwise by eighths: fortressSearch.ts COMPASS), as the call walks it: for the server tests. */
export function walkLegToward(ctx: ActionContext, heading: number, ms: number): Promise<string | null> {
  const tally: Tally = { killed: {}, picked: {}, eaten: {}, cooked: 0, baked: 0, walked: 0, legs: 0, areas: 0, avoided: 0 };
  return walkHeading(ctx, bookOf(ctx.bot), tally, Date.now() + ms, heading, bearFamilies(ctx.bot, LEG + 16 + BEAR_CLEAR));
}

/** The leg along a heading chosen (walkLeg): its end, the walk there stopped early by prey in sight, danger or the dusk. */
async function walkHeading(ctx: ActionContext, book: Book, tally: Tally, deadline: number, heading: number, bears: readonly FamilyMember[]): Promise<string | null> {
  const { bot } = ctx;
  const here = bot.entity.position.clone();
  const spot = areaKey(here.x, here.z);
  const end = legEnd(bot, heading, bears);
  if (!end) {
    book.blocked.set(`${spot} ${heading}`, heading);
    // 7o: said so when the bears left no end that way (the ground is one).
    const byBears = bears.length > 0 && legEnd(bot, heading) !== null;
    // gf1: with the surface rule a column far over or under the feet is no end either.
    const none = surfaceRuleOn(bot) ? "no ground at the surface that way in reach (water, or ground far over or under the feet)" : "water that way, no ground in sight";
    note(bot, { leg: COMPASS[heading], failed: byBears ? "polar bears about their cubs at every end that way" : none });
    return null;
  }
  let lastPrey = 0;
  const stopFor = (b: Bot): string | null => {
    const unsafe = callUnsafe(b);
    if (unsafe) return unsafe;
    if (dayLeftMs(timeOfDay(b)) <= 0 && !nightOkNow(b)) return "dusk";
    if (Date.now() - lastPrey >= 500) {
      lastPrey = Date.now();
      const near = preyOrder(preyAbout(b, PREY_STOP, true).filter((p) => !skipped(book, `prey ${p.id}`)), PREY_STOP);
      if (near.length > 0) return `prey: a ${near[0].name} in sight ${Math.round(near[0].distance)} blocks away`;
    }
    return null;
  };
  let failed: string | null = null;
  // gf1: the leg kept to the surface (gatherSurface.ts keepToSurface): no step down a cave mouth or under cover.
  const walk = await keepToSurface(
    ctx,
    (kept) =>
      whileSafe(
        kept,
        async (safe) => {
          try {
            // 24d2 (onLandKnobs.stay): no boat on a leg (z24a rowed legs out over the sea): the legs are the land's.
            await goTo(safe, end, { range: 2, timeoutMs: Math.max(5000, Math.min(LEG_MS, deadline - Date.now())), ...(onLandKnobs.stay ? { boat: false } : {}) });
          } catch (error) {
            if (safe.signal.aborted) throw error;
            failed = error instanceof Error ? error.message : String(error);
          }
        },
        stopFor
      ),
    (line) => note(bot, { surface: line })
  );
  tally.legs += 1;
  book.previous = heading;
  const moved = bot.entity.position.distanceTo(here);
  note(bot, { leg: COMPASS[heading], to: end, moved: Math.round(moved), ...(walk.stopped ? { stopped: walk.stopped } : {}), ...(failed ? { failed } : {}) });
  if (failed && moved < 8) book.blocked.set(`${spot} ${heading}`, heading);
  return null;
}

/** A stage of the climb: so many up, within CLIMB_SPREAD along (the pathfinder digs the stair its own way). */
export const CLIMB_STAGE = 4;
const CLIMB_SPREAD = [3, 6] as const;
/** The last stage goes straight to the top once it is this near. */
export const CLIMB_NEAR = 6;
/** rise1: `straight`, the stage straight up after a walk that stopped; `walk` false (a drill's): every walk of a stage stops at once. */
export const climbKnobs = { straight: true, walk: true };
/** rise1: from the sea's top the climb swims out onto land this near; farther, afloat under the open sky is up. */
const SEA_LAND = 24;

/**
 * rise1 (seaRise.ts): the columns of open sea round the bot, for one climb: `of` a column's (null: dry ground, ice, a flooded cave's
 * ground, or in an ocean monument's reach), `over` the bot's own or the nearest within SEA_NEAR.
 */
function seaOver(bot: Bot): { of: (x: number, z: number) => SeaColumn | null; over: () => SeaColumn | null } {
  let zone: ReturnType<typeof zoneNear> | undefined;
  const of = (x: number, z: number): SeaColumn | null => {
    const sea = seaColumn((p) => bot.blockAt(p), x, z, columnTop(bot, x, z));
    if (!sea) return null;
    if (zone === undefined) zone = zoneNear(bot, { x: bot.entity.position.x, y: sea.surface, z: bot.entity.position.z });
    return zone && inside(zone, x + 0.5, z + 0.5) ? null : sea;
  };
  const over = (): SeaColumn | null => {
    const f = bot.entity.position.floored();
    for (let r = 0; r <= SEA_NEAR; r++) {
      let best: { sea: SeaColumn; d: number } | null = null;
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const d = Math.hypot(dx, dz);
          if (best && d >= best.d) continue;
          const sea = of(f.x + dx, f.z + dz);
          if (sea && sea.bed > f.y + 1) best = { sea, d };
        }
      }
      if (best) return best.sea;
    }
    return null;
  };
  return { of, over };
}

/** Any cell `up` or more over the feet, within `spread` of the column: one stage of the climb. */
export class GoalUpBy extends goals.Goal {
  constructor(
    private readonly x: number,
    private readonly y: number,
    private readonly z: number,
    private readonly spread: number
  ) {
    super();
  }

  heuristic(node: { x: number; y: number; z: number }): number {
    return Math.max(0, this.y - node.y) + Math.max(0, Math.max(Math.abs(node.x - this.x), Math.abs(node.z - this.z)) - this.spread);
  }

  isEnd(node: { x: number; y: number; z: number }): boolean {
    return node.y >= this.y && Math.abs(node.x - this.x) <= this.spread && Math.abs(node.z - this.z) <= this.spread;
  }
}

/**
 * Up to the surface by the body's own walk, in stages of CLIMB_STAGE up within a few blocks of the column (the
 * pathfinder digs the stair; one plan for 30 blocks of rock found no way in 12 s, the server test), the last stage
 * onto the top of the column with dry ground on top; a stage that does not get there is tried wider once. A reason
 * to stop the call, or null (also when the time is nearly out: the next step stops for it).
 */
async function climbUp(ctx: ActionContext, deadline: number, tally: Tally, stageMs = 40_000, say: (bot: Bot, data: Record<string, unknown>) => void = note, underTop?: UnderTop): Promise<string | null> {
  const { bot } = ctx;
  const from = bot.entity.position.floored();
  const spot = surfaceSpot(bot);
  // rise1 (seaRise.ts): no dry column near, but the open sea over the bot: up under its bed and through it.
  const sea = !spot && seaRiseKnobs.on ? seaOver(bot).over() : null;
  if (!spot && !sea) return NO_DRY_GROUND;
  tally.climbedFrom ??= from.y;
  say(bot, { climb: { from: roundPos(bot.entity.position), to: spot ?? { x: sea!.x, y: sea!.surface, z: sea!.z, sea: { bed: sea!.bed, firm: sea!.firm } } } });
  // 21e (floodClimb.ts, the owner's word of 2026-12-06): a flooded cave met on the way up is not risen through: closed over the
  // head, sideways, up there; the walk digs nothing a waterlogged block touches while the climb is under way.
  setClimbing(bot, true);
  try {
    return await climbStages(ctx, deadline, stageMs, say, spot, from, underTop);
  } finally {
    setClimbing(bot, false);
  }
}

/** climbUp's words with no column to come up at: neither dry ground within 12 nor (rise1) the open sea. */
export const NO_DRY_GROUND = "no way up: no dry ground over the bot within 12 blocks";

/**
 * rise1: asked once in a climb, with CLIMB_NEAR or less over the feet (under a sea: under its bed), before the last stage into the
 * open: null and the climb goes on, or why it stops there (dayUp.ts: at night not fit for it, walled in until it is).
 */
export type UnderTop = () => Promise<string | null>;

/** climbUp's stages from `from` toward `first` (null: rise1's, under the open sea), and what follows them (6t's way out of the water, the check that it is out). */
async function climbStages(ctx: ActionContext, deadline: number, stageMs: number, say: (bot: Bot, data: Record<string, unknown>) => void, first: Vec3Like | null, from: Vec3, underTop?: UnderTop): Promise<string | null> {
  const { bot } = ctx;
  let spot = first;
  let last = "";
  let drained = 0;
  const flood = newFloodMemory();
  // rise1 (seaRise.ts): under the open sea with no dry column near, or the way to it failed: its own steps from here on.
  const seas = seaOver(bot);
  let bySea = !first;
  let noDryWay = false;
  let rose = "";
  let asked = !underTop;
  // Until nothing is over the head: out into the open, not stopped a few blocks under the top (the client's sky
  // light there can be stale: the 30-block server test stopped 5 under the top).
  for (let stage = 0; stage < 80 && coveredAt(bot); stage++) {
    throwIfAborted(ctx);
    if (deadline - Date.now() < 10_000) return null;
    const feet = bot.entity.position.floored();
    const dry = surfaceSpot(bot);
    spot = dry ?? spot;
    const timeoutMs = Math.max(5000, Math.min(stageMs, deadline - Date.now() - 5000));
    if (bySea || !spot) {
      const step = seaStep((p) => bot.blockAt(p), bot.entity.position, seas.of);
      // Come out from under the sea on the way: the dry column again.
      if (!step && dry && !noDryWay) bySea = false;
      else {
        const toTop = step && (step.what === "open" || step.what === "side");
        if (!asked && toTop) {
          asked = true;
          const stop = await underTop!();
          if (stop) return stop;
          // Walled in meanwhile, the gravel or the water about: looked at again.
          continue;
        }
        const r = await seaStage(ctx, step, seas.over, timeoutMs, say, flood, stage);
        if (r.rose) rose = r.rose;
        if (r.stop) {
          last = r.stop;
          break;
        }
        continue;
      }
    }
    if (!spot) break;
    if (!asked && spot.y - feet.y <= CLIMB_NEAR) {
      asked = true;
      const stop = await underTop!();
      if (stop) return stop;
      // Where the bot is now and the time left, looked at again: the wait may have dug a shaft of its own.
      continue;
    }
    const goal = spot;
    // 6t: each stage heads for the dry column (climbOut.ts): under the sea the stair runs under its floor to the
    // shore's column (the pathfinder digs nothing beside water), not straight up into the sea.
    const centre = stageCentre(feet, spot);
    let moved = false;
    // 21e: the stage under the flood watch (floodClimb.ts floodSeen): water over the head under cover stops it at once.
    let met: string | null = null;
    for (const spread of spot.y - feet.y <= CLIMB_NEAR ? [0, ...CLIMB_SPREAD] : CLIMB_SPREAD) {
      try {
        met = await watchedForFlood(ctx, async (c) => {
          if (!climbKnobs.walk) throw new ActionError("stuck", "no walk in this drill");
          if (spread === 0) await goTo(c, goal, { range: 1, timeoutMs });
          else await runGoal(c, new GoalUpBy(centre.x, feet.y + CLIMB_STAGE, centre.z, spread), timeoutMs, `up ${CLIMB_STAGE} toward the surface`);
        });
        if (met) break;
        moved = true;
        break;
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        last = error instanceof Error ? error.message : String(error);
      }
    }
    if (met) {
      const why = await floodTurn(ctx, flood, met, () => coveredAt(bot), say);
      if (why) return why;
      continue;
    }
    // 6t: under sand (the pathfinder digs no block with a falling one over it): first up through what does not fall
    // as far as it goes (the sand then just over the head), then the column beside drained from the side, stepped
    // into and built up, as a player does (climbOut.ts); then the stages go on from its top.
    const sandOver = (): boolean => fallingOver((p) => bot.blockAt(new Vec3(p.x, p.y, p.z)), bot.entity.position.floored());
    if (!moved) say(bot, { climb: { stage, at: roundPos(bot.entity.position), failed: last.slice(0, 160), sandOver: sandOver() } });
    if (!moved && sandOver()) {
      for (const up of [3, 2, 1]) {
        try {
          await runGoal(ctx, new GoalUpBy(centre.x, feet.y + up, centre.z, CLIMB_SPREAD[0]), Math.min(timeoutMs, 20_000), `up ${up} under the sand`);
          // Only a stage that rose counts (a goal the walk called reached with the bot where it stood did not).
          if (bot.entity.position.y < feet.y + up - 0.2) continue;
          moved = true;
          say(bot, { climb: { stage, up, to: roundPos(bot.entity.position) } });
          break;
        } catch (error) {
          if (ctx.signal.aborted) throw error;
        }
      }
    }
    if (!moved && drained < 4 && sandOver()) {
      try {
        const words = await drainShaft(ctx, spot);
        drained += 1;
        say(bot, { climb: { drained: words } });
        moved = true;
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        last = `${last ? `${last}; ` : ""}${error instanceof Error ? error.message : String(error)}`;
        say(bot, { climb: { drain: last.slice(0, 200) } });
      }
    }
    // rise1: the walk stopped, with a pickaxe carried and neither water nor a falling block about the column over the head: the
    // stage straight up, the block over the head dug and one set under the feet.
    const straight = !moved && climbKnobs.straight && carriesPickaxe(bot) ? straightUpClear((p) => bot.blockAt(new Vec3(p.x, p.y, p.z)), bot.entity.position.floored(), CLIMB_STAGE) : 0;
    if (straight > 0) {
      const y = bot.entity.position.y;
      try {
        met = await watchedForFlood(ctx, async (c) => {
          await pillar(c, straight, { digCaps: true });
        });
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        last = `${last ? `${last}; ` : ""}${error instanceof Error ? error.message : String(error)}`;
      }
      if (met) {
        const why = await floodTurn(ctx, flood, met, () => coveredAt(bot), say);
        if (why) return why;
        continue;
      }
      moved = bot.entity.position.y >= y + 0.8;
      say(bot, { climb: { stage, straight: Math.round((bot.entity.position.y - y) * 10) / 10, at: roundPos(bot.entity.position), ...(moved ? {} : { failed: last.slice(-160) }) } });
    }
    // rise1: no way to the dry column (the walk digs nothing that water touches), the open sea over the bot: through its bed.
    if (!moved && seaRiseKnobs.on && !bySea && seas.over()) {
      say(bot, { climb: { stage, at: roundPos(bot.entity.position), bySea: last.slice(0, 160) } });
      bySea = true;
      noDryWay = true;
      continue;
    }
    if (!moved) break;
  }
  // 6t: a climb that came up into water (the sea over the stair): out onto the land, as a player gets out (6m).
  const blockAt = (p: Vec3): ReturnType<Bot["blockAt"]> => bot.blockAt(p);
  if (rose && boxInWater(blockAt, bot.entity.position)) {
    // rise1: up at the sea's top: onto land near, else afloat there, under the open sky.
    const land = nearestLand(bot, SEA_LAND)?.position ?? null;
    const out = land
      ? await outOfWater(ctx, land).catch((error: unknown) => {
          if (ctx.signal.aborted) throw error;
          return null;
        })
      : null;
    say(bot, { climb: { water: out ?? `afloat at the sea's top${land ? ", no way onto the land near it" : `, no land within ${SEA_LAND}`}` } });
    if (!coveredAt(bot)) {
      say(bot, { climbed: { from: from.y, to: Math.floor(bot.entity.position.y), sea: rose } });
      return null;
    }
  }
  if (boxInWater(blockAt, bot.entity.position)) {
    const land = spot ?? nearestLand(bot, 64)?.position ?? null;
    const out = land ? await outOfWater(ctx, land).catch((error: unknown) => {
      if (ctx.signal.aborted) throw error;
      return null;
    }) : null;
    say(bot, { climb: { water: out ?? "no way out of the water" } });
    if (!out) return `no way up: the climb came up into water at y ${Math.floor(bot.entity.position.y)}, and no land to get out onto was in reach of a swim`;
  }
  if (undergroundAt(bot)) return `no way up: still below ground at y ${Math.floor(bot.entity.position.y)}${last ? ` (${last})` : ""}`;
  say(bot, { climbed: { from: from.y, to: Math.floor(bot.entity.position.y) } });
  return null;
}

/** rise1: what a stage under the open sea did: `rose`, up at its top (in words); `stop`, why the climb ends there; neither: it goes on. */
interface SeaStageEnd {
  rose?: string;
  stop?: string;
}

/**
 * rise1 (seaRise.ts): a stage of the climb under the open sea: up by the climb's stair in stages (or straight up), then the bed
 * opened over the head, or beside it where it falls, and up through the water. `step` null: no sea in the bot's own column, the
 * nearest that has one walked to first, below ground.
 */
async function seaStage(ctx: ActionContext, step: ReturnType<typeof seaStep>, over: () => SeaColumn | null, timeoutMs: number, say: (bot: Bot, data: Record<string, unknown>) => void, flood: ReturnType<typeof newFloodMemory>, stage: number): Promise<SeaStageEnd> {
  const { bot } = ctx;
  const feet = bot.entity.position.floored();
  const words = (error: unknown): string => {
    if (ctx.signal.aborted) throw error;
    return (error instanceof Error ? error.message : String(error)).slice(0, 200);
  };
  if (!step || step.what === "step") {
    const at = step ? step.to : over();
    if (!at) return { stop: "no open sea over the bot any more" };
    try {
      await runGoal(ctx, new goals.GoalBlock(at.x, feet.y, at.z), timeoutMs, `under the open sea at (${at.x}, ${at.z})`);
      return {};
    } catch (error) {
      const why = words(error);
      say(bot, { climb: { stage, at: roundPos(bot.entity.position), failed: why } });
      return { stop: why };
    }
  }
  if (step.what === "no") return { stop: step.why };
  if (step.what === "up") {
    // The climb's own stair first, as far as it goes; straight up where it does not (its walk digs nothing that water touches).
    let met: string | null = null;
    let why = "";
    const straight = async (c: ActionContext): Promise<void> => {
      await pillar(c, step.by, { digCaps: true });
    };
    const stair = async (c: ActionContext): Promise<void> => runGoal(c, new GoalUpBy(feet.x, feet.y + step.by, feet.z, CLIMB_SPREAD[0]), timeoutMs, `up ${step.by} toward the sea bed`);
    for (const way of step.by < CLIMB_STAGE ? [straight, stair] : [stair, straight]) {
      try {
        met = await watchedForFlood(ctx, way);
        if (met || bot.entity.position.y >= feet.y + 0.8) break;
      } catch (error) {
        why = `${why ? `${why}; ` : ""}${words(error)}`;
        if (bot.entity.position.y >= feet.y + 0.8) break;
      }
    }
    if (met) {
      const stop = await floodTurn(ctx, flood, met, () => coveredAt(bot), say);
      return stop ? { stop } : {};
    }
    if (bot.entity.position.y >= feet.y + 0.8) return {};
    say(bot, { climb: { stage, at: roundPos(bot.entity.position), failed: why.slice(0, 160) } });
    return { stop: why || "the stair toward the sea bed did not rise" };
  }
  try {
    const rose = await openAndRise(ctx, step);
    say(bot, { climb: { stage, seaRise: rose, at: roundPos(bot.entity.position) } });
    return { rose };
  } catch (error) {
    const why = words(error);
    say(bot, { climb: { stage, at: roundPos(bot.entity.position), failed: why } });
    return { stop: why };
  }
}

/**
 * The climb on its own for another call (null once out, or the time nearly out; the reason else):
 * - 14s (digOut.ts, the owner's emergency): each stage given `stageMs` (by hand a stage of CLIMB_STAGE through stone or
 *   deepslate takes minutes, not the call's 40 s);
 * - 14w (dayUp.ts): up to the surface for another call's walk (mc.findStronghold's legs by day); `say` gets the climb's notes;
 *   rise1: `underTop` asked before its last stage.
 */
export async function climbToSurface(ctx: ActionContext, deadline: number, options: { stageMs?: number; say?: (bot: Bot, data: Record<string, unknown>) => void; underTop?: UnderTop } = {}): Promise<string | null> {
  const tally: Tally = { killed: {}, picked: {}, eaten: {}, cooked: 0, baked: 0, walked: 0, legs: 0, areas: 0, avoided: 0 };
  return climbUp(ctx, deadline, tally, options.stageMs ?? 40_000, options.say ?? note, options.underTop);
}

/** 6t: where a stage of the climb aims along: CLIMB_STAGE toward the dry column, or the column itself when nearer (pure). */
export function stageCentre(feet: Vec3Like, spot: Vec3Like): { x: number; z: number } {
  const dx = spot.x - feet.x;
  const dz = spot.z - feet.z;
  const d = Math.hypot(dx, dz);
  if (d <= CLIMB_STAGE) return { x: spot.x, z: spot.z };
  return { x: Math.round(feet.x + (dx * CLIMB_STAGE) / d), z: Math.round(feet.z + (dz * CLIMB_STAGE) / d) };
}

// 6o, c2's after-arm at G (server 2): a walk away from a spider ended pressed against a cactus; the hurts it
// gave every half second kept "hurt 0 s ago" true, so the call waited for the safety rule there, walked away from
// the spider again (back to the cactus), stopped in danger, and the bot stood on against it until it died (20 to 0
// in 17 s; no reflex is about a block that hurts). A block that hurts at a touch is stepped off first.

/** Blocks that hurt the bot touching or standing in or on them. */
const HURTING_BLOCKS = /^(cactus|sweet_berry_bush|magma_block|fire|soul_fire|campfire|soul_campfire|wither_rose|pointed_dripstone|powder_snow)$/;

/**
 * 6o: a block that hurts at a touch the bot's box is against (within 0.15 of its sides, its feet and head cells, the
 * cell under it): its cell, or null. Pure but for the blocks given.
 */
export function hurtingBlockAt(feet: { x: number; y: number; z: number }, nameAt: (x: number, y: number, z: number) => string | undefined): { x: number; y: number; z: number; name: string } | null {
  const half = 0.3 + 0.15;
  const xs = new Set([Math.floor(feet.x - half), Math.floor(feet.x), Math.floor(feet.x + half)]);
  const zs = new Set([Math.floor(feet.z - half), Math.floor(feet.z), Math.floor(feet.z + half)]);
  const y0 = Math.floor(feet.y + 0.05);
  for (const y of [y0 - 1, y0, y0 + 1]) {
    for (const x of xs) {
      for (const z of zs) {
        const name = nameAt(x, y, z);
        if (name && HURTING_BLOCKS.test(name) && (y !== y0 - 1 || name === "magma_block" || name === "cactus")) return { x, y, z, name };
      }
    }
  }
  return null;
}

/**
 * Off a block that hurts: 2.5 blocks the other way from its middle, the body's own walk. Whether it was against one.
 * 16n (z16e-s6, froze to death; hurtingBlock.ts): from inside the block (powder snow: the body's middle at its middle) "the
 * other way" was the block's own cell, 366 steps to where it stood in 5 s until the call's steps ran out, and on a slope
 * covered in powder snow 2.5 off is powder snow too. So in a block the body can stand in the middle of that the hurting-block
 * reflex knows (powder snow, a sweet berry bush, a wither rose: the box in its cell), that reflex's way out (the block broken
 * round the body); powder snow beside the box is no hurt (no step for it); over a block's middle, where there is no "away"
 * from it (a campfire under the feet), the step's goal the nearest clear stand. A cactus (never stood in the middle of) keeps
 * 6o's step, 2.5 away.
 */
async function offHurtingBlock(ctx: ActionContext): Promise<boolean> {
  const { bot } = ctx;
  if (!bot.entity) return false;
  const p = bot.entity.position;
  if (hurtingBlockKnobs.on) {
    const inside = hurtingCellsNow(bot).find((c) => c.name !== "cactus");
    if (inside) {
      const out = await outOfHurtingBlock(ctx, inside.name);
      note(bot, { offHurting: inside.name, at: { x: inside.x, y: inside.y, z: inside.z }, out });
      return true;
    }
  }
  const thorn = hurtingBlockAt(p, (x, y, z) => {
    const name = bot.blockAt(new Vec3(x, y, z))?.name;
    return hurtingBlockKnobs.on && name === "powder_snow" ? undefined : name;
  });
  if (!thorn) return false;
  const dx = p.x - (thorn.x + 0.5);
  const dz = p.z - (thorn.z + 0.5);
  const len = Math.hypot(dx, dz) || 1;
  let to = { x: Math.floor(p.x + (dx / len) * 2.5), z: Math.floor(p.z + (dz / len) * 2.5) };
  if (hurtingBlockKnobs.on && Math.hypot(dx, dz) < 0.25) {
    const stand = clearStandNear(readerOf(bot), p);
    if (stand) to = { x: stand.x, z: stand.z };
  }
  note(bot, { offHurting: thorn.name, at: { x: thorn.x, y: thorn.y, z: thorn.z }, to });
  try {
    await goTo(ctx, to, { range: 1, timeoutMs: 6000 });
  } catch (error) {
    if (ctx.signal.aborted) throw error;
  }
  return true;
}

/** Away from the hostiles that make it unsafe: a wait first (the reflexes fight what comes close), then a walk away. */
async function avoid(ctx: ActionContext, tally: Tally, why: string): Promise<string | null> {
  const { bot } = ctx;
  // 6o: hurt by a block (a cactus), not a mob: off it first; waiting there only keeps the hurts coming.
  if (await offHurtingBlock(ctx)) return null;
  // 8i: a witch in sight is no mob to wait out (it throws as it comes, gearDanger.ts WITCH_HOLD): away from it at once.
  const witch = /^witch in sight/.test(why);
  if (!witch && (await waitFor(ctx, () => callUnsafe(bot) === null, WAIT_SAFE_MS, 250)) === true) return null;
  const still = callUnsafe(bot);
  if (!still) return null;
  const hostiles = safetyOf(bot).hostiles.filter((h) => !witch || h.name === "witch").sort((a, b) => a.distance - b.distance);
  if (hostiles.length === 0) return null;
  tally.avoided += 1;
  if (tally.avoided > AVOID_MAX) return `danger: ${still}`;
  const nearest = Object.values(bot.entities)
    .filter((e) => e !== bot.entity && e.position && e.name === hostiles[0].name)
    .sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position))[0];
  if (!nearest) return null;
  const here = bot.entity.position;
  const away = here.minus(nearest.position);
  const len = Math.hypot(away.x, away.z) || 1;
  const to = { x: Math.round(here.x + (away.x / len) * 24), z: Math.round(here.z + (away.z / len) * 24) };
  note(bot, { avoid: why, from: hostiles[0].name, to });
  try {
    // gf1: away at the surface too, not down a cave mouth (keepToSurface).
    await keepToSurface(ctx, (kept) => goTo(kept, to, { range: 3, timeoutMs: 20_000 }), (line) => note(bot, { surface: line }));
  } catch (error) {
    if (ctx.signal.aborted) throw error;
  }
  return null;
}

/** A batch the body left in its station this near is walked back to (a creeper's flight is some 20 to 60 blocks). */
export const LOAD_BACK_WITHIN = 160;

/** 10g: backToLoad's word for a station it did not get to (no wait there, not gone back to again in the call). */
const UNREACHED = "unreached";

/**
 * Back to the body's load under way (reclaimLoad): a walk to within reach of its station, then the wait that takes
 * the food out and packs the station (cookAll). A reason to stop the call, or null; UNREACHED when the walk did not
 * bring the station within reach (10g: no wait for a load it cannot get at).
 * rcl2 (cook.ts walkBackKnobs.atStation, docs/phases/rcl2.md): a load beyond LEFT_AT (48) was set aside again by the cook
 * watcher on the walk, and cookAll at the station found none under way (rcl1's drill: 0 meals from the furnace at 100 blocks,
 * 16 of 16 reps): it is taken up again once its station is at hand (takeUpAtStation).
 */
async function backToLoad(ctx: ActionContext, deadline: number, tally: Tally): Promise<string | null> {
  const { bot } = ctx;
  const load = cookLoad(bot);
  if (!load) return null;
  const at = new Vec3(load.at.x, load.at.y, load.at.z);
  note(bot, { backToLoad: { input: load.input, count: load.count - load.taken, at: load.at, distance: Math.round(bot.entity.position.distanceTo(at)) } });
  const walk = await safely(ctx, async (safe) => {
    try {
      await goWithinReach(safe, at, `back to the ${load.kind} with ${load.count - load.taken} ${load.input}`);
    } catch (error) {
      if (safe.signal.aborted) throw error;
      note(bot, { backToLoad: "failed", why: error instanceof Error ? error.message : String(error) });
    }
  });
  if (walk.stopped) return null;
  if (!atHand(bot, load.at)) {
    note(bot, { backToLoad: "unreached", at: load.at, distance: Math.round(bot.entity.position.distanceTo(at) * 10) / 10 });
    return UNREACHED;
  }
  takeUpAtStation(bot, load);
  return cookAll(ctx, deadline, tally);
}

/**
 * The raw carried cooked in one batch (cook.ts's wait: the station placed or made beside the bot, the food taken
 * out as it is done, packed up when all is cooked), in slices of 10 s; a chicken in sight within 16 is killed
 * between them (the owner's rule) and the bot goes back to the station. A reason to stop the call, or null.
 */
async function cookAll(ctx: ActionContext, deadline: number, tally: Tally, nether = false): Promise<string | null> {
  const { bot } = ctx;
  const rawNow = (): number => rawCarried(countInventory(bot.inventory.slots)).reduce((n, r) => n + r.count, 0);
  const before = countMeals(countInventory(bot.inventory.slots));
  const rawBefore = rawNow();
  let idleSince = Date.now();
  let lastRaw = rawBefore;
  let lastTaken = -1;
  let why: string | null = null;
  for (let n = 0; n < 200; n++) {
    throwIfAborted(ctx);
    const left = deadline - Date.now();
    if (left < 3000) {
      why = "time";
      break;
    }
    if (!nether && dayLeftMs(timeOfDay(bot)) <= 0 && !fullGearNow(bot) && callUnsafe(bot)) {
      why = "night";
      break;
    }
    const load = cookLoad(bot);
    if (rawNow() === 0 && !load) break;
    // 10g: nothing raw carried, the load's station out of reach and nothing taken from it in the last slice: nothing to
    // wait for here (z10a-s5 at 131.8 waited 6 minutes 3 blocks from a furnace it had no way to: the load "under way"
    // and the cooking's quiet after each failed fetch kept the idle clock from running).
    if (rawNow() === 0 && load && n > 0 && load.taken === lastTaken && !atHand(bot, load.at)) break;
    lastTaken = load?.taken ?? -1;
    // 6o: in the Nether a station for any raw (a hoglin gives 2 to 4, the overworld's minimum is 3).
    await cookingWait(ctx, Math.min(10_000, left - 1000), nether ? { placeMin: 1 } : {});
    const raw = rawNow();
    if (raw !== lastRaw || cookLoad(bot)) idleSince = Date.now();
    lastRaw = raw;
    // No load for 25 s past the cooking's own quiet (45 s after a pack-up: after-B's batch "cannot cook" was that).
    if (cookQuietMs(bot) > 0) idleSince = Date.now();
    if (!cookLoad(bot) && raw > 0 && Date.now() - idleSince > 25_000) {
      why = `cannot cook: no station or fuel to be had for the ${raw} raw`;
      break;
    }
    // A chicken by the station: killed, the feathers picked up, and back.
    const chicken = nether ? undefined : preyAbout(bot, CHICKEN_CUT_RANGE).find((p) => p.name === "chicken" && !p.baby && Math.abs(p.dy) <= 3);
    if (chicken && !callUnsafe(bot)) {
      const at = cookLoad(bot)?.at;
      await safely(ctx, async (safe) => {
        try {
          await attack(safe, chicken.id, { timeoutMs: FIGHT_MS, heal: false });
          add(tally.killed, "chicken");
        } catch (error) {
          if (safe.signal.aborted) throw error;
        }
        if (at) await goWithinReach(safe, new Vec3(at.x, at.y, at.z), "back to the station").catch(() => undefined);
      });
    }
  }
  const after = countMeals(countInventory(bot.inventory.slots));
  // The meals the batch brought (a load taken back from its station had no raw carried for it).
  tally.cooked += Math.max(0, after - before);
  note(bot, { cooked: { meals: after, raw: rawNow(), ...(why ? { why } : {}) } });
  return why;
}

/** Wheat (and hay, made wheat) into bread at a crafting table near or carried (placed, used, dug back). The bread made. */
async function bake(ctx: ActionContext): Promise<number> {
  const { bot } = ctx;
  let inv = countInventory(bot.inventory.slots);
  if ((inv.hay_block ?? 0) === 0 && (inv.wheat ?? 0) < 3) return 0;
  if (callUnsafe(bot)) return 0;
  const breadBefore = inv.bread ?? 0;
  let placed: Vec3Like | null = null;
  try {
    if ((inv.hay_block ?? 0) > 0) await craft(ctx, "wheat", (inv.hay_block ?? 0) * 9);
    inv = countInventory(bot.inventory.slots);
    const loaves = Math.floor((inv.wheat ?? 0) / 3);
    if (loaves === 0) return 0;
    if (!tableNear(bot, 16)) {
      if (!inv.crafting_table) return 0;
      placed = (await placeNearby(ctx, "crafting_table")).placed.position;
    }
    await craft(ctx, "bread", loaves);
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    note(bot, { bake: "failed", why: error instanceof Error ? error.message : String(error) });
  } finally {
    if (placed && !ctx.signal.aborted) await mine(ctx, placed, { pickUp: true }).catch(() => undefined);
  }
  const made = (countInventory(bot.inventory.slots).bread ?? 0) - breadBefore;
  if (made > 0) note(bot, { baked: made });
  return Math.max(0, made);
}

// ---- 6o: food in the Nether, from hoglins ---------------------------------------------------------------
// The owner, 2026-11-21 (translated): "If need be it can get food in the Nether again from those pig things, which do
// a lot of damage." Hoglins (the crimson forests) drop 2 to 4 raw porkchops, cooked with a carried smoker or furnace
// (or one made of 8 cobblestone or blackstone at a carried crafting table) and coal or overworld wood: Nether wood
// does not burn. Measured first (hoglin.itest, the Nether kit, a lone hoglin 8 off): the body's plain mc.attack, the
// shield up until its blow lands and then the sword, killed it in 6.3 s with an iron sword (2 hits, 3.6 health) and
// 8.6 s with a stone one (3 hits, 6.4), 3 porkchops each, the bot thrown up to 5 and 6.4 blocks. So the fight is the
// body's as it was; what the call adds is the owner's rules round it and the cooking: never a hoglin in a group (the
// reflexes flee first), never near a drop or lava (its hit throws the bot), never at low health, never without armour,
// never a piglin (gold worn keeps them peaceful). Only hoglins in sight; no walking out in search of them (the Nether's
// ground is no pasture): with none in sight it says where they live.
// 14h (netherFoodWatch.ts, the owner: "first hoglins or e.g. stews"): under 16 meals the body calls this itself for a lone
// hoglin in sight and for raw meat carried (z13u-s3: never called in the Nether while its meals ran from 27 to 0).

/** A hoglin in sight this near is hunted. */
export const HOGLIN_SIGHT = 24;
/** Another hoglin (a zoglin, a piglin brute) this near the one hunted or the bot makes a group: none hunted. */
export const HOGLIN_GROUP = 16;
/** A drop of this many blocks or more, or lava, this near the hoglin, the bot or the way between: none hunted. */
export const HOGLIN_EDGE = 5;
export const HOGLIN_DROP = 4;
/** The Nether's call aims at the gate's meals by default: the fallback is for meals running low, not a store. */
export const NETHER_MEALS_DEFAULT = KIT_FOOD;
/** The raw a station is set up for in the Nether, at least (a hoglin gives 2 to 4). 26e2: the FOOD OUT reading's cook too (netherFoodWatch.ts cookMealsFrom). */
export const NETHER_COOK_MIN = 2;
/** The mobs that make a group with a hoglin. */
const HOGLIN_KIN = new Set(["hoglin", "zoglin", "piglin_brute"]);

export interface HoglinSeen {
  id: number;
  distance: number;
  baby: boolean;
  /** Hoglins, zoglins and brutes within HOGLIN_GROUP of it or of the bot, itself not counted. */
  others: number;
  /** A drop or lava near it or the way to it, named; null when none. */
  edge: string | null;
}

/** 6o: the hoglin to hunt, or why none: the nearest grown one in reach of the hunt, alone and off the edges. Pure. */
export function hoglinChoice(seen: readonly HoglinSeen[], state: { health: number; armoured: boolean }): { id: number } | { why: string } {
  const grown = seen.filter((h) => !h.baby && h.distance <= HOGLIN_SIGHT).sort((a, b) => a.distance - b.distance);
  if (grown.length === 0) return { why: "no hoglin in sight" };
  if (!state.armoured) return { why: "not armoured: hoglins are hunted only with armour on" };
  if (state.health < SAFE_HEALTH) return { why: `low health (${Math.round(state.health)}/20)` };
  const lone = grown.filter((h) => h.others === 0);
  if (lone.length === 0) return { why: `hoglins together (${grown[0].others + 1} within ${HOGLIN_GROUP})` };
  const clear = lone.find((h) => h.edge === null);
  if (!clear) return { why: lone[0].edge as string };
  return { id: clear.id };
}

/** A drop of HOGLIN_DROP or more or lava within HOGLIN_EDGE of a point at foot level, named; null when none. */
function edgeNear(bot: Bot, at: Vec3): string | null {
  const feet = at.floored();
  for (let dx = -HOGLIN_EDGE; dx <= HOGLIN_EDGE; dx++) {
    for (let dz = -HOGLIN_EDGE; dz <= HOGLIN_EDGE; dz++) {
      if (dx * dx + dz * dz > HOGLIN_EDGE * HOGLIN_EDGE) continue;
      const x = feet.x + dx;
      const z = feet.z + dz;
      for (let dy = -1; dy <= 1; dy++) {
        const name = cellInfo(bot, x, feet.y + dy, z)?.name;
        if (name === "lava") return `by lava at (${x}, ${feet.y + dy}, ${z})`;
      }
      // Open under the feet' level for HOGLIN_DROP cells: a drop there.
      let open = 0;
      for (let dy = -1; dy >= -HOGLIN_DROP; dy--) {
        const info = cellInfo(bot, x, feet.y + dy, z);
        if (!info) break;
        if (info.full || info.name === "lava") break;
        open += 1;
      }
      if (open >= HOGLIN_DROP) return `by a drop at (${x}, ${feet.y - 1}, ${z}), ${open} or more down`;
    }
  }
  return null;
}

/** The hoglins in sight within HOGLIN_SIGHT, with their kin about and the edges near them, the bot and the way between. 14h: the Nether food watch's too (netherFoodWatch.ts). */
export function hoglinsAbout(bot: Bot): HoglinSeen[] {
  const here = bot.entity.position;
  const eye = eyePosition(bot);
  const inSight = sighted(bot);
  const kin = Object.values(bot.entities).filter((e) => e !== bot.entity && e.position && HOGLIN_KIN.has(e.name ?? "") && !isDead(bot, e) && e.position.distanceTo(here) <= HOGLIN_SIGHT + HOGLIN_GROUP);
  const bySelf = edgeNear(bot, here);
  const out: HoglinSeen[] = [];
  for (const e of kin) {
    if (e.name !== "hoglin") continue;
    // 14h with 14e on the line: a bastion's hoglins are no prey in the Nether either (14e's "no prey in it", bastionKnobs.food,
    // held in preyAbout only): 6o's hunt and the Nether food watch, which calls it by itself under 16 meals, keep out.
    if (inBastionZone(bot, e.position)) continue;
    const distance = e.position.distanceTo(here);
    if (distance > HOGLIN_SIGHT || (inSight && !entityInSight(bot, e, eye))) continue;
    const others = kin.filter((o) => o.id !== e.id && (o.position.distanceTo(e.position) <= HOGLIN_GROUP || o.position.distanceTo(here) <= HOGLIN_GROUP)).length;
    let edge = bySelf ?? edgeNear(bot, e.position);
    // The way between, every 3 blocks.
    const steps = Math.floor(distance / 3);
    for (let i = 1; i < steps && !edge; i++) edge = edgeNear(bot, here.plus(e.position.minus(here).scaled(i / steps)));
    out.push({ id: e.id, distance: Math.round(distance * 10) / 10, baby: isChick(e), others, edge });
  }
  return out;
}

/** The station and fuel for the Nether's cooking: what is missing, in words, or null when it can cook. 14h: the watch's too. */
export function netherCookMissing(bot: Bot): string | null {
  const inv = countInventory(bot.inventory.slots);
  const near = stationsNear(bot);
  const plan = stationPlan(inv, { smoker: near.some((n) => n.name === "smoker"), furnace: near.some((n) => n.name === "furnace"), table: false }, NETHER_COOK_MIN + 1);
  if (plan.how === "none") return "cannot cook in the Nether: no smoker or furnace carried, and not 8 cobblestone or blackstone with a crafting table for one";
  if (fuelCovers(inv, NETHER_COOK_MIN) < NETHER_COOK_MIN) return "cannot cook in the Nether: no fuel (coal or charcoal, or overworld wood beyond the reserve: Nether wood does not burn)";
  return null;
}

/**
 * 6o: mc.gatherFood in the Nether: the lone hoglins in sight hunted one at a time with the body's own fight (the
 * shield until the blow, then the sword; mc.attack's), their porkchops cooked in one batch at the end in a station
 * placed beside the bot (cook.ts's wait, the smoker first), until the target (KIT_FOOD by default), its time, or one
 * of the owner's rules says no (see above).
 */
async function netherFood(ctx: ActionContext, options: GatherFoodOptions): Promise<GatherFoodResult> {
  const { bot } = ctx;
  const target = options.meals === undefined || options.meals === null ? NETHER_MEALS_DEFAULT : mealsTarget(options.meals);
  const seconds = gatherSeconds(options.maxSeconds);
  const t0 = Date.now();
  const deadline = t0 + seconds * 1000;
  const tally: Tally = { killed: {}, picked: {}, eaten: {}, cooked: 0, baked: 0, walked: 0, legs: 0, areas: 0, avoided: 0 };
  const startInv = countInventory(bot.inventory.slots);
  const from = bot.entity.position.clone();
  const book = bookOf(bot);
  note(bot, { start: { target, seconds, meals: countMeals(startInv), at: roundPos(from), nether: true } });
  let stopped = "";
  const cookNow = async (): Promise<string | null> => cookAll(ctx, deadline, tally, true);
  for (let step = 0; step < 40 && !stopped; step++) {
    throwIfAborted(ctx);
    const inv = countInventory(bot.inventory.slots);
    const meals = countMeals(inv);
    const raw = rawCarried(inv).reduce((n, r) => n + r.count, 0);
    if (meals >= target) {
      stopped = "target";
      break;
    }
    // No way to cook here: no hunt (a raw porkchop is no meal for the gate, and the fight costs health).
    const cannot = netherCookMissing(bot);
    if (cannot) {
      stopped = cannot;
      break;
    }
    if (deadline - Date.now() < 15_000) {
      stopped = raw > 0 ? ((await cookNow()) ?? "time") : "time";
      break;
    }
    // Food lying in sight first, when nothing is about (a reflex's fight with a hoglin that came at the bot leaves
    // its porkchops lying): a pickup the safety rule stops is left for now.
    const lying = gatherUnsafe(bot) ? undefined : foodOnGround(bot, book, false)[0];
    if (lying) {
      const took = await pickUpFood(ctx, book, tally, lying);
      if (took !== "taken" && took !== "tried") book.skip.set(`item ${lying.id}`, Date.now() + 15_000);
      continue;
    }
    // The raw cooked once it makes the target, or when no hoglin is left to hunt.
    const choice = hoglinChoice(hoglinsAbout(bot), { health: bot.health, armoured: armouredNow(bot) });
    if (raw > 0 && (meals + raw >= target || "why" in choice)) {
      const why = await cookNow();
      if (why) stopped = why;
      continue;
    }
    // Nothing else near (the gear's rule, the hoglin itself left out of it), the health too.
    const except = "id" in choice ? new Set([choice.id]) : new Set<number>();
    const unsafe = "id" in choice ? gatherDanger(safetyOf(bot, except), armouredNow(bot)) : null;
    const why = "why" in choice ? choice.why : unsafe && /^health/.test(unsafe) ? `low health (${Math.round(bot.health)}/20)` : null;
    if (why) {
      if (/^low health/.test(why)) {
        // 10k: the heal is a wait of its own (standstill.ts).
        const healed = await waitingOnPurpose(bot, "healing", () => waitFor(ctx, () => bot.health >= SAFE_HEALTH, Math.min(HEAL_MS, Math.max(0, deadline - Date.now() - 2000)), 500));
        if (healed) continue;
      }
      stopped = why;
      break;
    }
    if (!("id" in choice)) break;
    // Else stop: no walking off among the Nether's lava and edges.
    if (unsafe) {
      stopped = `danger: ${unsafe}`;
      break;
    }
    let failed: string | null = null;
    const fight = await whileSafe(
      ctx,
      async (safe) => {
        try {
          await attack(safe, choice.id, { timeoutMs: FIGHT_MS * 2, heal: false });
        } catch (error) {
          if (safe.signal.aborted) throw error;
          failed = error instanceof Error ? error.message : String(error);
        }
      },
      (b) => gatherDanger(safetyOf(b, except), armouredNow(b))
    );
    if (fight.stopped) {
      stopped = `danger: ${fight.stopped}`;
      break;
    }
    if (failed) {
      note(bot, { left: "hoglin", why: failed });
      stopped = `the hoglin got away: ${String(failed).slice(0, 120)}`;
      break;
    }
    add(tally.killed, "hoglin");
  }
  if (!stopped) stopped = "steps";
  const inv = countInventory(bot.inventory.slots);
  const meals = countMeals(inv);
  if (meals >= target) stopped = "target";
  const raw = rawCarried(inv).reduce((n, r) => n + r.count, 0);
  const got: Record<string, number> = {};
  for (const [name, n] of Object.entries(inv)) if (/^(porkchop|cooked_porkchop|leather)$/.test(name) && n > (startInv[name] ?? 0)) got[name] = n - (startInv[name] ?? 0);
  const result: GatherFoodResult = {
    meals,
    target,
    raw,
    got,
    killed: tally.killed,
    picked: tally.picked,
    cooked: tally.cooked,
    eaten: tally.eaten,
    walked: Math.round(bot.entity.position.distanceTo(from)),
    legs: 0,
    areas: 0,
    seconds: Math.round((Date.now() - t0) / 100) / 10,
    stoppedBecause: stopped,
    next: nextWords(stopped, meals, raw, target),
    position: roundPos(bot.entity.position)
  };
  note(bot, { end: { ...result, next: undefined, nether: true } });
  return result;
}
