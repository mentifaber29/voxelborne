// Round 20a3 on the server (docs/phases/20a3.md): z19c-s3's open cave (the line e8efd24d, server 3, 39.0 min, "slain by Zombie" at
// (-8584, 30, -19186)) at the moment of the group's flight at 38.683, "health 14/20, 7 lost in 5 s, 3 shooters in sight: away from
// them first" (reflexes.ts runFromShooters): the fixture 19c-z19c-s3-cave (read offline from a copy of the death world's region
// file) laid at its own coordinates (the pool servers share the seed: the cave round the box is the one the seed makes). The bot in
// the cave's water at (-8590.3, 31, -19199.3) where the fall left it, food 20, the run's kit (an iron chestplate worn, the shield
// in the off hand, the stone sword held, an iron and a wooden pickaxe, 161 cobblestone and the rest; the hotbar as the run's),
// night; the two zombies of the observation at 38.674 at (-8589.2, 32, -19199.3) and (-8589.9, 31, -19197.4), the three
// skeletons on the cave's floor west at (-8597.2, 31, -19199.9), (-8599.8, 31, -19200) and (-8602, 31, -19199.6), live; health
// 20 brought to 13.5 at once when they are there (the run's 6.5 lost in 1.3 s). Vanilla perception, easy, spawning off; the
// reflexes on, no program. (caveDigIn19c.itest.ts's `group` case, with the measures of this round.)
// The case `heels` (CAVE20A3_CASES=group,heels; the default "group" only), the flight from shooters with zombies at its heels, on
// the same place: the bot at the mouth of the side passage east of the water at (-8585.5, 31, -19198.5), facing west, the two
// zombies at hand west of it in the passage at (-8586.5, 31, -19198.5) and (-8586.5, 31, -19197.5), the three skeletons as in
// `group`, health 20 brought to 13.5 at once: the passage south (the run's way, its dead end where the bot died) away from them,
// the zombies after it (the dig-in on the way, `shooterDig`, where it is hit with one at hand). The case `through`
// (CAVE20A3_CASES=through), a drill of the dig-in on the way in that flight: as `heels`, the zombies in the passage south of the
// bot at (-8585.5, 31, -19196.5) and (-8586.5, 31, -19195.5), on its way away from the skeletons (5r: through them where that is the
// way), so that their blows land on the way. The case `pinned` (CAVE20A3_CASES=pinned), the review's stand (group rep 4: the leg
// after the dig-in's no got nowhere in the cave's water): as `group`, the bot's walk taken by the harness (slowness 7 for the
// case: its walking speed 0; it jumps, turns, places and strikes as ever, and a jump or a blow's knock-back still moves it a
// little), so that no flight leg gets far: what comes after the no.
// Arms (CAVE20A3_ARMS, alternating rep by rep): `line` main's (19c2's upward pick on, caveFlightKnobs.groupAway and .shooterDig
// off), `fix` (groupAway, shooterDig and shooterDigSight on, the round's defaults), `up0` (19c2's groupUp off too: main before 19c2), `away` (groupAway on, shooterDig
// off: the dig-in's share of the fix), `walls` (the fix with shooterDigSight off: 19c's walls where it stands in a shooter's sight),
// `first` (the fix with shooterDigMoves off: the round's first fix, the flight on after the dig-in's no unwatched). CAVE20A3_REPS the reps of each arm
// (4), CAVE20A3_MS each rep's time (40 s).
// The skeletons hold bows (CAVE20A3_BOWS, on): see BOWS below.
// One MEASURE line a rep: died, the lowest health, the hurts by arrow and by melee, each group flight's picks (the refuge, up or not,
// past a skeleton or not as seen from the bot then, witchWays.ts pastWitch's test, or nearer to one than the bot, by more than
// PAST_MARGIN; every skeleton within 32, not only those the flight reads), the nearest the bot came
// to a skeleton in a group flight, dug in or not and when (the dig-in's "walls" lines), walled in at the end, the health at the end,
// the reactions with their outcomes. The review's measure (the coordinator, 2026-12-04): `still`, the stand after each
// dig-in or walls line (a decision: "no walls here", the nook's step, the walls' plan): from the line until the bot is more than
// STILL_WITHIN across from where it was then, the blows at hand that landed, and the seconds from the line to the last of them (a
// nook's or the walls' count too: the mouth's stand is a stand; `stillOut`, the longest after a line that is no nook's or walls').
// CAVE20A3_TRACE=on: a sample of the bot every 250 ms in a group flight (where, moving or not, the controls, in water, held).
// Round 20a4 (docs/phases/20a4.md; the owner's word on 20a3's question 1: at a dead end with the shooters between the bot and the way
// out, dig in or wall up at its far end, not back past them): the arms `main` (main as 20a3 merged it: its fix, all of 20a3's knobs
// on, caveFlightKnobs.shooterEnd and .nookMiddle off; 20a4's line) and `end` (the same with both on: 20a4's fix); every other arm has
// them off. The skeletons are summoned armed (bows1's testing/spawnHand.ts armed(): the spawn's bow in the NBT), still seen
// holding it before the rep goes on. The MEASURE adds `endAt` (the flight's read of that dead end: its flight_plan's `shootersEnd`),
// `endDug` (what came of its dig-in: the flight's outcome) and `endBack` (the way back past a skeleton after that read in the same
// flight: its own way out when the dig-in did nothing, and the picks past one after it); the read's pick reads END and is not
// counted in `pastPicks`.
//   MC_SERVER=3 CAVE20A3_ARMS=main,end CAVE20A3_CASES=heels npx tsx tools/coordinator/lockrun.ts 3 "20a4 shooters" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/caveShooters20a3.itest.ts
// Round 8v2 (docs/phases/8v2.md, the owner's word of 2026-12-05 on 20a3's open point 4: "a round of its own, measure first"): 8v's walls at
// the low cut (shooterFight.ts shooterKnobs.lowWalls). Arms `lowwalls` (main: 20a3's knobs on, as `fix`, and 8v's walls at the
// critical health) and `lowflight` (the same with lowWalls off: no walls at the critical health, the flight on). The case `skel`
// (CAVE20A3_CASES=skel): the `heels` spot with no zombies, health 20 brought to 9 at once with the three skeletons there: 8v's
// flight from them at once (the run's health for three, part armour: 13.5), its arrows down to the low cut; food 19 with no
// saturation (a few points healed, 1 a 4 s). The MEASURE's `low`:
// the first moment of a rep at health 6 or less with a skeleton that sees the bot (climbRule.ts shooterSeeing) and no zombie within
// 10 (where 8v's walls can be the answer), what ran then, and after it the arrows, the blows, the lowest, a death, the seconds a
// skeleton saw the bot; `walls8v`: each of 8v's walls at the critical health (a break_off "walled in at once with blocks"): its
// start, its plan, the four sides shut (feet and head) and the roof on, the arrows and blows from its start until shut, its end;
// `lowFlights`: each flight in their place (the arm `lowflight`, "at the walls' health (the low walls off)").
//   MC_SERVER=3 npx tsx tools/coordinator/lockrun.ts 3 "20a3 shooters" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/caveShooters20a3.itest.ts
// Round 10m4 (docs/phases/10m4.md; the owner's answers 161, 169 and 190 of 2026-12-05): arms `m10m4` (main as merged: 20a3's and
// 20a4's knobs on; the round's three off: the line) and `f10m4` (the round's three on: the fix); one knob alone: `h10m4`
// (flightWay.ts deadEndHeldKnobs.held), `e10m4` (caveFlight.ts caveFlightKnobs.groupEnd), `s10m4` (walls.ts wallStrikerKnobs.sword;
// off by default after the round's measure, on in `f10m4` and `s10m4` as measured).
// Every other arm has them off. The case `crowd` (CAVE20A3_CASES=crowd): `heels` with a third zombie at hand north of the bot
// (CROWD_ZOMBIE): three at hand with the skeletons in sight across the water, the group read's flight (danger.crowd, 5r and 7z),
// not the flight from shooters; at the side passage, the dead end 20a4 read, the zombies about the bot. The case `crowdend`
// (CAVE20A3_CASES=crowdend): the group read's flight at that dead end's far end (END_AT), three zombies at hand, two skeletons with
// bows down the passage between the bot and the way out (END_SKELETONS): the answer 161's case. The case `cell`
// (CAVE20A3_CASES=cell): 8v2's walls of `heels` rep 1 (8v2's record, section 7 point 3: "5 to place, 1 held ... east a zombie in
// it", 7 blows while they went up, dead) on their own: the bot in the middle of (-8587, 30, -19192), a zombie in its east wall
// cell, a second up the passage north (CELL_ZOMBIES), the three skeletons west with bows, health 20 brought to 13.5, then
// reflexes.ts bunker as the flight's walls call it (wallsFirst), the reflexes off, at most CELL_MS. The MEASURE adds `deadEnds`
// (each flight_dead_end and flight_dead_end_held read: its cells, its far end, its words), `walls10m4` (each set of walls from its
// plan line: the plan, the seconds to the 8 cells solid, the blows and arrows until then, how it ended); the cell case's MEASURE
// (`... cell`) the walls' plan, the seconds to the 8 cells solid and to the roof, the blows and arrows until shut and in all, the
// lowest health, a death, the shield's seconds up before shut, the clicks and hits in order.
//   MC_SERVER=11 CAVE20A3_ARMS=m10m4,f10m4 CAVE20A3_CASES=crowd,cell npx tsx tools/coordinator/lockrun.ts 11 "10m4 cave" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/caveShooters20a3.itest.ts
// Round 8v5 (docs/phases/8v5.md; the owner's word of 2026-12-05 on 8v2's open point 2, his Q189): the walls' answer to a hit's
// knock-back out of their cell (walls.ts knockKnobs.answer). Arms `knockoff` (the line), `knockback` (back to the middle of the
// walls' cell) and `knockanew` (the walls planned anew round the cell it was pushed into), each as `lowwalls` (8v's walls at the
// low cut on); every other arm takes the knob as it is. `walls8v` adds the walls' cell (the plan's; anew's), the times and the
// seconds the bot was out of it while they ran, in it at their end or not, and the walls' knock lines.
//   MC_SERVER=6 CAVE20A3_ARMS=knockoff,knockback,knockanew CAVE20A3_CASES=skel npx tsx tools/coordinator/lockrun.ts 6 "8v5 skel" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/caveShooters20a3.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { caveFlightKnobs } from "./caveFlight";
import { shooterSeeing } from "./climbRule";
import { forgetCaution } from "./caution";
import { forgetCave, forgetCaveCues } from "./caves";
import { deadEndHeldKnobs } from "./flightWay";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { bunker } from "./reflexes";
import { shooterKnobs } from "./shooterFight";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite } from "./testing/siteFixture";
import { proveHands, summonArmed } from "./testing/spawnHand";
import { knockKnobs, wallStrikerKnobs, type KnockAnswer } from "./walls";

const ARMS = (process.env.CAVE20A3_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const CASES = (process.env.CAVE20A3_CASES ?? "group").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.CAVE20A3_REPS ?? 4);
const CASE_MS = Number(process.env.CAVE20A3_MS ?? 40000);
/**
 * The skeletons' bows (CAVE20A3_BOWS, on): a mob summoned with NBT gets no spawn equipment, so a
 * summoned skeleton holds nothing and strikes at hand (round 20a2's finding, the coordinator's note of 2026-12-04): each is given a
 * bow (`item replace`, the server's skeleton then takes its ranged goal) and the client must see it held. `off`: bowless, as this
 * file's first measures (docs/phases/20a3.md, section 4). bows2 (docs/phases/bows2.md): the summon goes through summonArmed, which
 * gives the bow already and reads it back; bowless now takes SPAWN_HAND=off with CAVE20A3_BOWS=off.
 */
const BOWS = (process.env.CAVE20A3_BOWS ?? "on").trim().toLowerCase() !== "off";
const TAG = "cave20a3";
/** The samples of the bot in a group flight (CAVE20A3_TRACE=on). */
const TRACE = (process.env.CAVE20A3_TRACE ?? "off").trim().toLowerCase() === "on";
/** A stretch of standing still: the bot within this of one spot (blocks, across). */
const STILL_WITHIN = 1;

const SITE = readSite("19c-z19c-s3-cave");
const K = SITE.kept;
const AREA = `x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 24},dz=${K.z1 - K.z0 + 32}`;

/** The group's flight at 38.683, where it began (the cave's water under the fall), facing north-east. */
const GROUP_AT = { x: -8590.3, y: 31, z: -19199.3 };
const GROUP_YAW = -150;
const GROUP_ZOMBIES = [
  { x: -8589.2, y: 32, z: -19199.3 },
  { x: -8589.9, y: 31, z: -19197.4 }
];
/** `heels`: the side passage's mouth east of the water, facing west; the zombies west of the bot in the passage. */
const HEELS_AT = { x: -8585.5, y: 31, z: -19198.5 };
const HEELS_YAW = 90;
const HEELS_ZOMBIES = [
  { x: -8586.5, y: 31, z: -19198.5 },
  { x: -8586.5, y: 31, z: -19197.5 }
];
/** `through`: the zombies in the passage south of the bot, on its way away from the skeletons. */
const THROUGH_ZOMBIES = [
  { x: -8585.5, y: 31, z: -19196.5 },
  { x: -8586.5, y: 31, z: -19195.5 }
];
/** 10m4's `crowd`: the third zombie, at hand north of the bot at the heels spot (in the passage's north end). */
const CROWD_ZOMBIE = { x: -8585.5, y: 31, z: -19199.6 };
/**
 * 10m4's `crowdend`: the group read's flight at the side passage's dead end (20a4's place, where its flight from shooters dug in):
 * the bot in the far end's chamber at (-8582, 31, -19181), facing north, three zombies at hand west, north and north-west of it,
 * two skeletons with bows down the passage north-west (between the bot and the way out), in its sight.
 */
const END_AT = { x: -8581.5, y: 31, z: -19180.5 };
const END_YAW = 180;
const END_ZOMBIES = [
  { x: -8582.5, y: 31, z: -19180.5 },
  { x: -8581.5, y: 31, z: -19181.5 },
  { x: -8582.5, y: 31, z: -19181.5 }
];
const END_SKELETONS = [
  { x: -8584.5, y: 30, z: -19184.5 },
  { x: -8585.5, y: 30, z: -19186.5 }
];
/** 10m4's `cell`: 8v2's walls in the side passage, the bot in the middle of (-8587, 30, -19192), facing west. */
const CELL_AT = { x: -8586.5, y: 30, z: -19191.5 };
const CELL_YAW = 90;
/** 10m4's `cell`: a zombie in the east wall cell, a second up the passage north (at hand a few seconds on). */
const CELL_ZOMBIES = [
  { x: -8585.5, y: 30, z: -19191.5 },
  { x: -8586.5, y: 30, z: -19194.5 }
];
/** 10m4's `cell`: the walls' time at most (ms; bunker's hold after them ends here too). */
const CELL_MS = Number(process.env.CAVE10M4_CELL_MS ?? 25000);
const GROUP_SKELETONS = [
  { x: -8597.2, y: 31, z: -19199.9 },
  { x: -8599.8, y: 31, z: -19200 },
  { x: -8602, y: 31, z: -19199.6 }
];
const SHOOTERS = new Set(["skeleton", "stray", "bogged"]);
/** The MEASURE's flag of a pick past a skeleton or nearer to one: by more than this (blocks). */
const PAST_MARGIN = 0.5;

/** witchWays.ts pastWitch with a margin: `c` farther along the line from `here` to a shooter than the shooter by more than `margin`. */
function pastBy(here: { x: number; z: number }, c: { x: number; z: number }, shooters: ReadonlyArray<{ x: number; z: number }>, margin: number): boolean {
  return shooters.some((s) => {
    const d = Math.hypot(s.x - here.x, s.z - here.z);
    if (d < 0.5) return false;
    const along = ((c.x + 0.5 - here.x) * (s.x - here.x) + (c.z + 0.5 - here.z) * (s.z - here.z)) / d;
    return along > d + margin;
  });
}

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let laid = false;
const r1 = (n: number): number => Math.round(n * 10) / 10;
/** 8v5: the knob as the process has it, for the arms that do not set it. */
const KNOCK_DEFAULT: KnockAnswer = knockKnobs.answer;

function applyArm(arm: string): void {
  // 8v2: `lowwalls` and `lowflight` are main's 20a3 knobs (as `fix`), 8v's low walls on and off.
  // 8v5: `knockoff`, `knockback` and `knockanew` as `lowwalls`, the walls' answer to a knock out of their cell off, back, anew.
  const knock = arm === "knockoff" || arm === "knockback" || arm === "knockanew";
  const fix = arm === "fix" || arm === "lowwalls" || arm === "lowflight" || knock;
  // 10m4: main as merged in `m10m4`, `f10m4` and the one-knob arms (20a3's and 20a4's knobs on), the round's knobs as the arm says.
  const main10m4 = /^[mfhes]10m4$/.test(arm);
  const on10m4 = (k: string): boolean => arm === "f10m4" || arm === `${k}10m4`;
  caveFlightKnobs.up = true;
  caveFlightKnobs.digIn = true;
  caveFlightKnobs.groupUp = arm !== "up0";
  // 20a4: `main` and `end` are 20a3's fix (main); `first` is the fix with shooterDigMoves off (it had groupAway and shooterDig off too).
  // 8v2: `lowwalls` and `lowflight` as `fix` (20a4's knobs off, as 8v2 measured them).
  caveFlightKnobs.groupAway = fix || main10m4 || ["away", "walls", "first", "main", "end"].includes(arm);
  caveFlightKnobs.shooterDig = fix || main10m4 || ["walls", "first", "main", "end"].includes(arm);
  caveFlightKnobs.shooterDigSight = arm !== "walls";
  caveFlightKnobs.shooterDigMoves = arm !== "first";
  // 20a4: the dead end's dig-in at its far end and the step to the nook's back before its walls in the arm `end` only.
  caveFlightKnobs.shooterEnd = arm === "end" || main10m4;
  caveFlightKnobs.nookMiddle = arm === "end" || main10m4;
  // 10m4: the round's three knobs.
  deadEndHeldKnobs.held = on10m4("h");
  caveFlightKnobs.groupEnd = on10m4("e");
  wallStrikerKnobs.sword = on10m4("s");
  // 8v2: 8v's walls at the low cut, off in `lowflight` only.
  shooterKnobs.lowWalls = arm !== "lowflight";
  // 8v5: the knock's answer by the arm.
  knockKnobs.answer = arm === "knockoff" ? "off" : arm === "knockback" ? "back" : arm === "knockanew" ? "anew" : KNOCK_DEFAULT;
}

before(async () => {
  arena = await openArena("CaveBot20a3");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  console.log(`CAVE20A3 difficulty: ${await arena.cmd("difficulty")}`);
});

after(async () => {
  applyArm("fix");
  shooterKnobs.lowWalls = true;
  knockKnobs.answer = KNOCK_DEFAULT;
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("time set 1000").catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await ow(`forceload remove ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** The place as the death left it: laid once whole, then put back cell by cell; no mob or item in it. */
async function placeBack(): Promise<number[]> {
  const bot = arena.bot;
  // 17e2's: no death by the drop onto the box (a respawn leaves the server's held slot at 0, mineflayer's where it was).
  await arena.cmd("effect give {bot} minecraft:resistance 120 255 true");
  await ow(`tp {bot} ${GROUP_AT.x} ${K.y1 + 30} ${GROUP_AT.z} 0 0`);
  await eventually(() => bot.game?.dimension?.includes("overworld") === true && bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 120000);
  if (!laid) {
    await laySite(ow, SITE);
    laid = true;
    await sleep(2500);
  }
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  const patched = await patchSite(ow, SITE, (p) => bot.blockAt(p));
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  return patched;
}

function worn(item: string, left: number, max: number): string {
  return `minecraft:${item}[minecraft:damage=${max - left}]`;
}

/** The run's kit (its inventory at the death, the hotbar in the run's order; caveDigIn19c.itest.ts's), health `health`, food `food`. */
async function atStart(health: number, food: number, START = GROUP_AT, START_YAW = GROUP_YAW): Promise<void> {
  const bot = arena.bot;
  // The group's start is in the water (not on the ground there).
  const settled = (): boolean => bot.entity.onGround || !!(bot.entity as unknown as { isInWater?: boolean }).isInWater;
  await ow(`tp {bot} ${START.x} ${START.y} ${START.z} ${START_YAW} 0`);
  await eventually(() => settled() && Math.abs(bot.entity.position.x - START.x) < 0.1 && Math.abs(bot.entity.position.z - START.z) < 0.1, "at the start", 10000);
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  // The hotbar as the run's: cobblestone 33, dirt 8, the stone sword (42 %), a feather, the furnace, the smoker, cobblestone
  // 64 and 64, the wooden pickaxe (46 %).
  await h.give("cobblestone", 33);
  await h.give("dirt", 8);
  await arena.cmd(`give {bot} ${worn("stone_sword", 55, 131)}`);
  await h.give("feather", 1);
  await h.give("furnace", 1);
  await h.give("smoker", 1);
  await h.give("cobblestone", 64);
  await h.give("cobblestone", 64);
  await arena.cmd(`give {bot} ${worn("wooden_pickaxe", 27, 59)}`);
  await eventually(() => bot.inventory.items().some((i) => i.name === "wooden_pickaxe"), "the hotbar", 8000);
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 200, 250)}`);
  const rest: Array<[string, number]> = [
    ["spruce_log", 13], ["spruce_planks", 4], ["spruce_door", 3], ["stick", 3], ["andesite", 33], ["spruce_sapling", 2], ["gravel", 1], ["sand", 26],
    ["diorite", 50], ["rabbit_foot", 2], ["rabbit_hide", 7], ["raw_copper", 13], ["sandstone", 9], ["chicken", 1], ["granite", 18], ["crafting_table", 2],
    ["cooked_rabbit", 3], ["rotten_flesh", 2], ["coal", 20]
  ];
  for (const [item, n] of rest) await h.give(item, n);
  await arena.cmd(`item replace entity {bot} armor.chest with ${worn("iron_chestplate", 226, 240)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 333, 336)}`);
  await eventually(() => !!bot.inventory.slots[6] && bot.inventory.slots[6]!.name === "iron_chestplate" && bot.inventory.slots[45]?.name === "shield", "the chestplate and the shield", 8000);
  // Holding the sword (the run's slot 2 in the defend).
  if (bot.quickBarSlot === 2) bot.setQuickBarSlot(1);
  bot.setQuickBarSlot(2);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000).catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:hunger 20 255 true");
  await eventually(() => bot.food <= food, `food ${food}`, 30000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await sleep(1200);
  for (let attempt = 0; attempt < 3 && bot.health > health + 0.3; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.3, `health ${health}`, 3000).catch(() => undefined);
    if (bot.health > health + 0.5) await sleep(600);
  }
  if (bot.health > health + 0.5) throw new Error(`the health ${bot.health} not brought to ${health}`);
  forgetCaution(bot);
  forgetCave(bot);
  forgetCaveCues(bot);
  await ow(`tp {bot} ${START.x} ${START.y} ${START.z} ${START_YAW} 0`);
  await eventually(() => settled() && Math.abs(bot.entity.position.x - START.x) < 0.1, "back at the start", 5000);
  await sleep(300);
}

async function summon(kind: string, p: { x: number; y: number; z: number }, nbt = ""): Promise<void> {
  const out = await summonArmed(ow, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${TAG}"]${nbt ? `,${nbt}` : ""}}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

interface Watch {
  t0: number;
  lines: string[];
  minHealth: number;
  arrows: number;
  melee: number;
  other: number;
  died: boolean;
  /** Each group flight's picks: the refuge, up or not, and past a shooter (or nearer to one) as seen from the bot then. */
  picks: string[];
  /** Picks past a shooter or nearer to one than the bot then. */
  pastPicks: number;
  /** The nearest the bot came to a skeleton while a group flight ran. */
  nearestShooter: number;
  /** The first dig-in line's time (s), and whether it got into a nook. */
  digAt: number | null;
  nook: boolean;
  /** The skeletons seen holding a bow at the client when the rep began. */
  bows: number;
  /** From the dig-in's first line on: the stretches stood within STILL_WITHIN of a spot with a blow at hand landing (s, blows, after what). */
  still: string[];
  /** The longest of them (s), and the longest out of a nook (the last dig-in line no "in a nook"). */
  stillMax: number;
  stillOut: number;
  /** 20a4: the time (s) of the flight's read of a dead end with the shooters between (flight_plan's `shootersEnd`), what its dig-in came to, and the picks past a skeleton after it in that flight. */
  endAt: number | null;
  endDug: string | null;
  endBack: number;
  /** 8v2: the low moment (health 6 or less, a skeleton sees the bot, no zombie within 10) and after it. */
  low: { at: number; running: string; health: number; arrows: number; blows: number; lowest: number; seenS: number } | null;
  /** 8v2: 8v's walls at the critical health, each. */
  walls8v: Array<{ at: number; why: string; plan: string; sidesAt: number | null; shutAt: number | null; arrows: number; blows: number; endAt: number | null; end: string; feet: string; outs: number; outS: number; inAtEnd: boolean | null; steps: string[] }>;
  /** 8v2: the flights in their place (lowWalls off), each. */
  lowFlights: Array<{ at: number; arrows: number; blows: number; endAt: number | null; end: string }>;
  /** 10m4: the dead ends read (flight_dead_end, flight_dead_end_held), each with its time. */
  deadEnds: string[];
  /** 10m4: each set of walls from its plan line: the plan, the seconds to the 8 cells solid, the blows and arrows until then, its end. */
  walls10m4: Array<{ at: number; plan: string; closedAt: number | null; blows: number; arrows: number; end: string }>;
  /** The case's end: the stretch open now closed, no more counted. */
  freeze(): void;
  stop(): void;
}

function skeletons(): Array<{ x: number; y: number; z: number }> {
  const bot = arena.bot;
  return Object.values(bot.entities).filter((e) => e !== bot.entity && !!e.position && SHOOTERS.has(e.name ?? "") && e.position.distanceTo(bot.entity.position) < 32).map((e) => ({ x: e.position.x, y: e.position.y, z: e.position.z }));
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const deaths0 = deaths;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?");
  const w: Watch = { t0, lines: [], minHealth: bot.health, arrows: 0, melee: 0, other: 0, died: false, picks: [], pastPicks: 0, nearestShooter: Infinity, digAt: null, nook: false, bows: 0, still: [], stillMax: 0, stillOut: 0, endAt: null, endDug: null, endBack: 0, low: null, walls8v: [], lowFlights: [], deadEnds: [], walls10m4: [], freeze: () => undefined, stop: () => undefined };
  // 10m4: the walls now (from their plan line until the reaction that built them ends).
  let walls10m4Now: Watch["walls10m4"][number] | null = null;
  // 20a4: in the flight that read the dead end (till its end), the picks after the read; whether the read's own way out was past one.
  let endFlight = false;
  let endPast = false;
  // 8v2: the low moment, the walls at the critical health and the flights in their place.
  const secs = (): number => r1((Date.now() - t0) / 1000);
  let walls8vNow: Watch["walls8v"][number] | null = null;
  let flightNow: Watch["lowFlights"][number] | null = null;
  // 8v5: the walls' cell now and out of it now.
  let wallsFeet: { x: number; y: number; z: number } | null = null;
  let outNow = false;
  const outOf = (p: { x: number; z: number }): boolean => !!wallsFeet && (Math.floor(p.x) !== wallsFeet.x || Math.floor(p.z) !== wallsFeet.z);
  let lastLowSample = Date.now();
  const lowTimer = setInterval(() => {
    if (!bot.entity || bot.health <= 0) return;
    const now = Date.now();
    const seen = !frozen && shooterSeeing(bot, (n) => SHOOTERS.has(n)) !== null;
    if (w.low === null) {
      const zombieNear = Object.values(bot.entities).some((e) => e.name === "zombie" && !!e.position && e.position.distanceTo(bot.entity.position) <= 10);
      if (!frozen && bot.health <= 6 && seen && !zombieNear) {
        w.low = { at: secs(), running: arena.body.reflexes.reacting ?? "-", health: r1(bot.health), arrows: 0, blows: 0, lowest: bot.health, seenS: 0 };
        w.lines.push(`${at()} LOW h${r1(bot.health)} running ${w.low.running} at ${where()}`);
      }
    } else if (seen) w.low.seenS = r1(w.low.seenS + (now - lastLowSample) / 1000);
    lastLowSample = now;
    if (walls10m4Now && !frozen && walls10m4Now.closedAt === null && sides4()) walls10m4Now.closedAt = r1(secs() - walls10m4Now.at);
    if (walls8vNow && !frozen) {
      // 8v5: out of the walls' cell (another column) while they run, and the seconds out of it.
      const out = outOf(bot.entity.position);
      if (out && !outNow) {
        walls8vNow.outs += 1;
        w.lines.push(`${at()} OUT of the walls' cell to ${where()} h${r1(bot.health)}`);
      }
      if (out) walls8vNow.outS = r1(walls8vNow.outS + 0.1);
      else if (outNow) w.lines.push(`${at()} IN the walls' cell again at ${where()}`);
      outNow = out;
      if (walls8vNow.sidesAt === null && sides4()) walls8vNow.sidesAt = r1(secs() - walls8vNow.at);
      if (walls8vNow.shutAt === null && shutIn()) walls8vNow.shutAt = r1(secs() - walls8vNow.at);
      // Every 0.5 s in them: where the skeletons stand from the bot (dx, dy, dz), whether one sees it, the sides and the roof.
      if (now - lastWallsSample >= 500) {
        lastWallsSample = now;
        const me = bot.entity.position;
        const sk = Object.values(bot.entities).filter((e) => e !== bot.entity && !!e.position && SHOOTERS.has(e.name ?? "") && e.position.distanceTo(me) < 20).map((e) => `(${r1(e.position.x - me.x)},${r1(e.position.y - me.y)},${r1(e.position.z - me.z)})`);
        w.lines.push(`${at()} WS ${where()} h${r1(bot.health)} sides ${sides4() ? "shut" : "open"} roof ${shutIn() ? "on" : "off"} seen ${seen ? "yes" : "no"} skeletons ${sk.join(" ")}`);
      }
    }
  }, 100);
  let lastWallsSample = 0;
  let inGroupFlight = false;
  const near = setInterval(() => {
    if (!inGroupFlight || !bot.entity || bot.health <= 0) return;
    for (const s of skeletons()) w.nearestShooter = Math.min(w.nearestShooter, Math.hypot(s.x - bot.entity.position.x, s.z - bot.entity.position.z));
  }, 100);
  // The stand-still stretches (the review's measure): from the dig-in's first line on, a spot and the blows at hand there.
  // In the nook made (from its "in a nook at" line to the next dig-in's plan): the stand there is the mouth's.
  let nookNow = false;
  let frozen = false;
  let anchor: { x: number; z: number; t: number; blows: number; last: number; after: string; nook: boolean } | null = null;
  const closeStill = (): void => {
    if (anchor && anchor.blows > 0) {
      const secs = (anchor.last - anchor.t) / 1000;
      w.stillMax = Math.max(w.stillMax, r1(secs));
      if (!anchor.nook) w.stillOut = Math.max(w.stillOut, r1(secs));
      w.still.push(`${((anchor.t - t0) / 1000).toFixed(1)}s ${secs.toFixed(1)} s ${anchor.blows} blows at (${r1(anchor.x)},${r1(anchor.z)})${anchor.nook ? " in the nook" : ""} after: ${anchor.after.slice(0, 140)}`);
    }
    anchor = null;
  };
  const still = setInterval(() => {
    if (frozen || !anchor || !bot.entity || bot.health <= 0) return;
    const p = bot.entity.position;
    if (Math.hypot(p.x - anchor.x, p.z - anchor.z) > STILL_WITHIN) closeStill();
  }, 100);
  /** A dig-in or walls line: the stand after it watched from here. */
  const decided = (line: string): void => {
    if (frozen || !bot.entity || bot.health <= 0) return;
    closeStill();
    anchor = { x: bot.entity.position.x, z: bot.entity.position.z, t: Date.now(), blows: 0, last: Date.now(), after: line, nook: nookNow };
  };
  const sampler = TRACE
    ? setInterval(() => {
        if (!inGroupFlight || !bot.entity || bot.health <= 0) return;
        const e = bot.entity as unknown as { velocity: { x: number; z: number }; isInWater?: boolean; onGround: boolean };
        const ctl = (["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const).filter((k) => bot.getControlState(k)).map((k) => k[0]).join("");
        const zs = Object.values(bot.entities).filter((m) => m.name === "zombie" && !!m.position).map((m) => r1(m.position.distanceTo(bot.entity.position))).sort((a, b) => a - b);
        const pf = bot.pathfinder as unknown as { isMoving(): boolean; goal: unknown };
        w.lines.push(`${at()} S ${where()} v${r1(Math.hypot(e.velocity.x, e.velocity.z) * 20)} ${pf.isMoving() ? "mv" : "--"} ${pf.goal ? "goal" : "nogoal"} ctl:${ctl || "-"} ${e.isInWater ? "water" : e.onGround ? "ground" : "air"} ${bot.heldItem?.name ?? "hand"}${bot.usingHeldItem ? " use" : ""} zombies ${zs.join(",")}`);
      }, 250)
    : null;
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  let lastHealth = bot.health;
  const offs = [
    on<{ name: string; why: string }>("reaction_start", (d) => {
      if (d.name === "flee_group") inGroupFlight = true;
      if (!frozen && d.name === "break_off" && /walled in at once with blocks/.test(String(d.why))) {
        walls8vNow = { at: secs(), why: String(d.why).slice(0, 120), plan: "", sidesAt: null, shutAt: null, arrows: 0, blows: 0, endAt: null, end: "", feet: "", outs: 0, outS: 0, inAtEnd: null, steps: [] };
        w.walls8v.push(walls8vNow);
        wallsFeet = null;
        outNow = false;
      }
      if (!frozen && d.name === "flee_group" && /the low walls off/.test(String(d.why))) {
        flightNow = { at: secs(), arrows: 0, blows: 0, endAt: null, end: "" };
        w.lowFlights.push(flightNow);
      }
      w.lines.push(`${at()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 160)}`);
    }),
    on<{ name: string; outcome: string }>("reaction_end", (d) => {
      if (d.name === "flee_group") inGroupFlight = false;
      if (walls10m4Now) {
        walls10m4Now.end = `${d.name}: ${String(d.outcome).slice(0, 240)}`;
        walls10m4Now = null;
      }
      // 20a4: what the dead end's dig-in came to (its head in the flight's outcome), once.
      if (d.name === "flee_group" && endFlight && w.endDug === null) {
        const o = String(d.outcome);
        const i = o.indexOf("a dead end, the shooters between");
        w.endDug = i >= 0 ? o.slice(i, i + 260) : `nothing (the flight on): ${o.slice(0, 200)}`;
        // Its dig-in did nothing: the flight on took the read's own way out.
        if (i < 0 && endPast) w.endBack += 1;
      }
      if (d.name === "flee_group") endFlight = false;
      if (walls8vNow && d.name === "break_off") {
        walls8vNow.endAt = r1(secs() - walls8vNow.at);
        walls8vNow.end = String(d.outcome).slice(0, 300);
        walls8vNow.inAtEnd = wallsFeet && bot.entity ? !outOf(bot.entity.position) : null;
        walls8vNow = null;
        wallsFeet = null;
        outNow = false;
      }
      if (flightNow && d.name === "flee_group") {
        flightNow.endAt = r1(secs() - flightNow.at);
        flightNow.end = String(d.outcome).slice(0, 300);
        flightNow = null;
      }
      w.lines.push(`${at()} end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 700)}`);
    }),
    on<{ refuge: { x: number; y: number; z: number } | null; upFrom?: number; up?: boolean; awayFrom?: number; away?: number; shootersEnd?: boolean }>("flight_plan", (d) => {
      if (!bot.entity) return;
      const here = { x: bot.entity.position.x, z: bot.entity.position.z };
      const sk = skeletons();
      const r = d.refuge;
      // Past one (along the line to it farther than it by more than PAST_MARGIN) or nearer to one (by more than PAST_MARGIN) than the
      // bot then: a skeleton 1 to 2 off beside the bot is no flag for a refuge 15 off by the rounding of their positions.
      const past = !!r && sk.length > 0 && (pastBy(here, r, sk, PAST_MARGIN) || sk.some((s) => Math.hypot(r.x + 0.5 - s.x, r.z + 0.5 - s.z) < Math.hypot(here.x - s.x, here.z - s.z) - PAST_MARGIN));
      // 20a4: the dead end's read (its refuge the way out it does not take, unless its dig-in did nothing: then the next pick).
      if (d.shootersEnd) {
        if (w.endAt === null) w.endAt = (Date.now() - t0) / 1000;
        endFlight = true;
        endPast = past;
      } else if (past) {
        w.pastPicks += 1;
        if (endFlight) w.endBack += 1;
      }
      const pick = r ? `(${r.x},${r.y},${r.z})${d.upFrom !== undefined ? ` up ${d.up ? "yes" : "none"} from ${d.upFrom}` : ""}${d.awayFrom ? ` away ${d.away}` : ""}${past ? " PAST" : ""}${d.shootersEnd ? " END" : ""}` : "none";
      w.picks.push(`${at()} ${where()} ${pick}; skeletons ${sk.map((s) => `(${r1(s.x)},${r1(s.y)},${r1(s.z)})`).join(" ")}`);
    }),
    on<string>("walls", (line) => {
      const l = String(line);
      if (/^dig in at /.test(l) && w.digAt === null) w.digAt = (Date.now() - t0) / 1000;
      if (walls8vNow && !walls8vNow.plan && / plan: /.test(l)) walls8vNow.plan = l.replace(/^.*? plan: /, "").slice(0, 160);
      // 10m4: bunker's plan line ("at (x, y, z): plan: ..."), the walls going up from here.
      if (!frozen && /^at \(.*?\): plan: /.test(l)) {
        if (walls10m4Now) walls10m4Now.end = "another walls' plan";
        walls10m4Now = { at: secs(), plan: l.slice(0, 220), closedAt: null, blows: 0, arrows: 0, end: "" };
        w.walls10m4.push(walls10m4Now);
      }
      // 8v5: the walls' cell from their plan's line, and anew's after a knock; the walls' knock lines.
      const planAt = /^at \((-?\d+), (-?\d+), (-?\d+)\): plan: /.exec(l);
      if (walls8vNow && planAt && !wallsFeet) {
        wallsFeet = { x: Number(planAt[1]), y: Number(planAt[2]), z: Number(planAt[3]) };
        walls8vNow.feet = `(${wallsFeet.x}, ${wallsFeet.y}, ${wallsFeet.z})`;
      }
      const anewAt = /planned anew round \((-?\d+), (-?\d+), (-?\d+)\)/.exec(l);
      if (walls8vNow && anewAt) {
        wallsFeet = { x: Number(anewAt[1]), y: Number(anewAt[2]), z: Number(anewAt[3]) };
        walls8vNow.feet += ` then (${wallsFeet.x}, ${wallsFeet.y}, ${wallsFeet.z})`;
      }
      if (walls8vNow && /knocked out of its cell/.test(l)) walls8vNow.steps.push(`${secs()}s ${l.replace(/^at \([^)]*\): /, "").slice(0, 200)}`);
      if (/: in a nook at /.test(l)) w.nook = true;
      if (/: in a nook at /.test(l)) nookNow = true;
      else if (/^dig in at .*: plan: /.test(l)) nookNow = false;
      decided(l);
      w.lines.push(`${at()} walls: ${l.slice(0, 600)}`);
    }),
    on<string>("pillar", (line) => void w.lines.push(`${at()} pillar: ${String(line).slice(0, 160)}`)),
    // 10m4: the dead ends read and those dropped as held.
    on<unknown>("flight_dead_end", (d) => void w.deadEnds.push(`${at()} DEADEND ${JSON.stringify(d).slice(0, 300)}`)),
    on<unknown>("flight_dead_end_held", (d) => void w.deadEnds.push(`${at()} HELD ${JSON.stringify(d).slice(0, 400)}`)),
    // The hurts by the server's damage_event (chaseStriker.ts blowOf's reading; the packet's ids one up): an arrow is a hurt whose
    // direct source is not its cause (a skeleton's own blow, bowless, is a blow).
    ((): (() => void) => {
      const client = (bot as unknown as { _client: { on(e: string, f: (p: never) => void): void; removeListener(e: string, f: (p: never) => void): void } })._client;
      const onDamage = (p: { entityId: number; sourceCauseId?: number; sourceDirectId?: number }): void => {
        if (!bot.entity || p.entityId !== bot.entity.id) return;
        const cause = Number(p.sourceCauseId ?? 0) - 1;
        const direct = Number(p.sourceDirectId ?? 0) - 1;
        const n = cause >= 0 ? (bot.entities[cause]?.name ?? "?") : "";
        const shot = cause >= 0 && direct >= 0 && direct !== cause;
        // 8v2: after the low moment; in 8v's walls until shut; in a flight in their place.
        const arrow = shot && SHOOTERS.has(n);
        const blow = cause >= 0 && !shot;
        if (!frozen && w.low) {
          if (arrow) w.low.arrows += 1;
          else if (blow) w.low.blows += 1;
        }
        if (!frozen && walls8vNow && walls8vNow.shutAt === null) {
          if (arrow) walls8vNow.arrows += 1;
          else if (blow) walls8vNow.blows += 1;
        }
        if (!frozen && flightNow) {
          if (arrow) flightNow.arrows += 1;
          else if (blow) flightNow.blows += 1;
        }
        if (!frozen && walls10m4Now && walls10m4Now.closedAt === null) {
          if (arrow) walls10m4Now.arrows += 1;
          else if (blow) walls10m4Now.blows += 1;
        }
        if (shot && SHOOTERS.has(n)) w.arrows += 1;
        else if (cause >= 0 && !shot) {
          w.melee += 1;
          if (anchor && !frozen) {
            anchor.blows += 1;
            anchor.last = Date.now();
          }
        } else w.other += 1;
        w.lines.push(`${at()} hurt by ${n || "-"} ${shot ? "arrow" : cause >= 0 ? "blow" : "other"} at ${where()} h${r1(bot.health)}`);
      };
      client.on("damage_event", onDamage as never);
      return () => client.removeListener("damage_event", onDamage as never);
    })(),
    // A death ends the stretch there.
    on<unknown>("death", () => {
      if (!frozen) closeStill();
    }),
    on<unknown>("health", () => {
      if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
      if (!frozen && w.low) w.low.lowest = Math.min(w.low.lowest, Math.max(0, bot.health));
      lastHealth = bot.health;
    })
  ];
  w.freeze = () => {
    if (!frozen) closeStill();
    frozen = true;
  };
  w.stop = () => {
    for (const off of offs) off();
    clearInterval(near);
    clearInterval(still);
    clearInterval(lowTimer);
    if (sampler) clearInterval(sampler);
    w.freeze();
    w.died = deaths > deaths0;
    void lastHealth;
  };
  return w;
}

/** 8v2: walled on its four sides at the feet and the head (reflexes.ts sealedAround), the roof aside. */
function sides4(): boolean {
  const bot = arena.bot;
  if (!bot.entity || bot.health <= 0) return false;
  const feet = bot.entity.position.floored();
  const solid = (dx: number, dy: number, dz: number): boolean => bot.blockAt(feet.offset(dx, dy, dz))?.boundingBox === "block";
  return [0, 1].every((dy) => solid(1, dy, 0) && solid(-1, dy, 0) && solid(0, dy, 1) && solid(0, dy, -1));
}

/** Walled on its four sides at the feet and the head (reflexes.ts sealedAround), and the cell over the head solid. */
function shutIn(): boolean {
  const bot = arena.bot;
  if (!bot.entity || bot.health <= 0) return false;
  const feet = bot.entity.position.floored();
  const solid = (dx: number, dy: number, dz: number): boolean => bot.blockAt(feet.offset(dx, dy, dz))?.boundingBox === "block";
  return solid(0, 2, 0) && [0, 1].every((dy) => solid(1, dy, 0) && solid(-1, dy, 0) && solid(0, dy, 1) && solid(0, dy, -1));
}

function result(arm: string, rep: number, w: Watch): void {
  const bot = arena.bot;
  const data = {
    died: w.died,
    minHealth: r1(w.minHealth),
    arrows: w.arrows,
    melee: w.melee,
    other: w.other,
    pastPicks: w.pastPicks,
    nearestShooter: Number.isFinite(w.nearestShooter) ? r1(w.nearestShooter) : null,
    digAt: w.digAt === null ? null : r1(w.digAt),
    nook: w.nook,
    shut: !w.died && shutIn(),
    health: w.died ? 0 : r1(bot.health),
    end: bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?",
    bows: w.bows,
    stillMax: w.stillMax,
    stillOut: w.stillOut,
    endAt: w.endAt === null ? null : r1(w.endAt),
    endDug: w.endDug,
    endBack: w.endBack,
    low: w.low ? { ...w.low, lowest: r1(w.low.lowest), died: w.died } : null,
    walls8v: w.walls8v,
    lowFlights: w.lowFlights,
    deadEnds: w.deadEnds,
    walls10m4: w.walls10m4,
    still: w.still,
    picks: w.picks,
    lines: w.lines
  };
  console.log(`MEASURE ${TAG} ${arm} ${rep} ${JSON.stringify(data)}`);
}

async function groupCase(arm: string, rep: number, kind = "group"): Promise<void> {
  const bot = arena.bot;
  // 8v2's `skel`: the heels spot, no zombies.
  // 10m4's `crowd`: the heels spot, a third zombie.
  const heels = kind === "heels" || kind === "through" || kind === "skel" || kind === "crowd";
  // 10m4's `crowdend`: the side passage's far end, its own zombies and skeletons.
  const atEnd = kind === "crowdend";
  const skeletons = atEnd ? END_SKELETONS : GROUP_SKELETONS;
  await quiet();
  applyArm(arm);
  await arena.cmd("time set 22000");
  await placeBack();
  // 8v2's `skel`: food 19 with no saturation (healing 1 a 4 s for a few points; at food 20 with the saturation the bot healed out of
  // the low cut's reach on the flight's first leg, the pilot).
  await atStart(20, kind === "skel" ? 19 : 20, atEnd ? END_AT : heels ? HEELS_AT : GROUP_AT, atEnd ? END_YAW : heels ? HEELS_YAW : GROUP_YAW);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  arena.body.reflexes.start();
  const w = watch();
  for (const z of kind === "skel" ? [] : atEnd ? END_ZOMBIES : kind === "through" ? THROUGH_ZOMBIES : kind === "crowd" ? [...HEELS_ZOMBIES, CROWD_ZOMBIE] : heels ? HEELS_ZOMBIES : GROUP_ZOMBIES) await summon("zombie", z, "IsBaby:0b");
  for (const s of skeletons) await summon("skeleton", s);
  const armed = (): number => Object.values(bot.entities).filter((e) => e.name === "skeleton" && !!e.position && e.position.distanceTo(bot.entity.position) < 40 && (e as unknown as { heldItem?: { name?: string } | null }).heldItem?.name === "bow").length;
  if (BOWS) {
    await ow(`item replace entity @e[type=minecraft:skeleton,tag=${TAG}] weapon.mainhand with minecraft:bow`);
    await proveHands(ow, `@e[type=minecraft:skeleton,tag=${TAG}]`, "bow");
    await eventually(() => armed() >= skeletons.length, "the skeletons' bows seen", 5000);
  } else {
    // As summoned (the first measures): what they hold, seen at the client a second on.
    await sleep(1000);
  }
  w.bows = armed();
  // The run's loss before the flight (an arrow 20 to 17.1, a zombie's blow 15.6 to 13.5 within 1.3 s: "7 lost in 5 s"), at once.
  // `pinned`: no leg gets anywhere (the review's water hole): the walk's speed 0 for the case.
  if (kind === "pinned") await arena.cmd(`effect give {bot} minecraft:slowness ${Math.ceil(CASE_MS / 1000) + 5} 6 true`);
  // 8v2's `skel`: to 9 (8v's flight at once, the low cut by their arrows).
  await arena.cmd(`damage {bot} ${kind === "skel" ? 11 : 6.5} minecraft:magic`);
  try {
    while (Date.now() - w.t0 < CASE_MS && bot.health > 0) await sleep(100);
  } finally {
    w.freeze();
    arena.body.interrupt("the case's end");
    await quiet();
    await sleep(800);
    w.stop();
    result(kind === "group" ? arm : `${arm} ${kind}`, rep, w);
    await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
    if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  }
}

/**
 * 10m4's `cell`: 8v2's walls with a zombie in a wall cell, on their own (the reflexes off): reflexes.ts bunker as the flight's
 * walls call it (wallsFirst), at most CELL_MS. One MEASURE line: the walls' plan, the seconds to the 8 cells solid (`closedAt`)
 * and to the roof too (`shutAt`), the blows and arrows until the 8 were solid and in all, the lowest health, a death, the
 * shield's seconds up before the 8 were solid, the clicks and hits in order, bunker's words.
 */
async function cellCase(arm: string, rep: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  applyArm(arm);
  await arena.cmd("time set 22000");
  await placeBack();
  await atStart(20, 20, CELL_AT, CELL_YAW);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  for (const s of GROUP_SKELETONS) await summon("skeleton", s);
  const armed = (): number => Object.values(bot.entities).filter((e) => e.name === "skeleton" && !!e.position && e.position.distanceTo(bot.entity.position) < 40 && (e as unknown as { heldItem?: { name?: string } | null }).heldItem?.name === "bow").length;
  if (BOWS) {
    await ow(`item replace entity @e[type=minecraft:skeleton,tag=${TAG}] weapon.mainhand with minecraft:bow`);
    await proveHands(ow, `@e[type=minecraft:skeleton,tag=${TAG}]`, "bow");
    await eventually(() => armed() >= GROUP_SKELETONS.length, "the skeletons' bows seen", 5000);
  }
  // Back to the cell's middle (the bows' second), then the zombies and the run's loss.
  await ow(`tp {bot} ${CELL_AT.x} ${CELL_AT.y} ${CELL_AT.z} ${CELL_YAW} 0`);
  await eventually(() => Math.abs(bot.entity.position.x - CELL_AT.x) < 0.1 && Math.abs(bot.entity.position.z - CELL_AT.z) < 0.1 && bot.entity.onGround, "in the cell", 5000);
  for (const z of CELL_ZOMBIES) await summon("zombie", z, "IsBaby:0b");
  await eventually(() => Object.values(bot.entities).filter((e) => e.name === "zombie" && !!e.position && e.position.distanceTo(bot.entity.position) < 6).length >= CELL_ZOMBIES.length, "the zombies seen", 5000);
  await arena.cmd("damage {bot} 6.5 minecraft:magic");
  await eventually(() => bot.health <= 14, "health 13.5", 3000).catch(() => undefined);
  const feet = new Vec3(Math.floor(CELL_AT.x), CELL_AT.y, Math.floor(CELL_AT.z));
  const cells = [0, 1].flatMap((dy) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => feet.offset(dx, dy, dz)));
  const solid = (c: Vec3): boolean => bot.blockAt(c)?.boundingBox === "block";
  const t0 = Date.now();
  const stamp = (): string => ((Date.now() - t0) / 1000).toFixed(2);
  const lines: string[] = [];
  let died = false;
  let closedAt: number | null = null;
  let shutAt: number | null = null;
  let blowsShut = 0;
  let arrowsShut = 0;
  let blows = 0;
  let arrows = 0;
  let shieldMs = 0;
  let lowest = bot.health;
  const healthFrom = bot.health;
  const onDeath = (): void => {
    died = true;
  };
  const onWalls = (line: string): void => void lines.push(`${stamp()} walls: ${String(line).slice(0, 300)}`);
  const client = (bot as unknown as { _client: { on(e: string, f: (p: never) => void): void; removeListener(e: string, f: (p: never) => void): void } })._client;
  let landed = 0;
  const onDamage = (p: { entityId: number; sourceCauseId?: number; sourceDirectId?: number }): void => {
    if (bot.entity && p.entityId !== bot.entity.id && Number(p.sourceCauseId ?? 0) - 1 === bot.entity.id) {
      // The bot's hits that landed (the server's damage event at the mob), with the mob's health as the server sends it.
      landed += 1;
      const mob = bot.entities[p.entityId] as unknown as { name?: string; metadata?: unknown[] } | undefined;
      setTimeout(() => lines.push(`${stamp()} landed at ${mob?.name ?? "?"}, its health ${String(mob?.metadata?.[9] ?? "?")}`), 100);
      return;
    }
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    const cause = Number(p.sourceCauseId ?? 0) - 1;
    const direct = Number(p.sourceDirectId ?? 0) - 1;
    const n = cause >= 0 ? (bot.entities[cause]?.name ?? "?") : "";
    const shot = cause >= 0 && direct >= 0 && direct !== cause;
    if (shot) arrows += 1;
    else if (cause >= 0) blows += 1;
    if (shutAt === null && closedAt === null) {
      if (shot) arrowsShut += 1;
      else if (cause >= 0) blowsShut += 1;
    }
    setTimeout(() => lines.push(`${stamp()} hurt by ${n || "-"} ${shot ? "arrow" : cause >= 0 ? "blow" : "other"}, to ${bot.health.toFixed(1)}, walls ${cells.filter(solid).length}/8, shield ${bot.usingHeldItem ? "up" : "down"}`), 100);
  };
  const raw = bot as unknown as { placeBlock: (ref: { position: Vec3 }, face: Vec3) => Promise<unknown>; attack: (target: { name?: string; position: Vec3 }, swing?: boolean) => void };
  const place = raw.placeBlock;
  const attack = raw.attack;
  raw.placeBlock = async (ref, face) => {
    const cell = ref.position.plus(face);
    lines.push(`${stamp()} click at ${cell}`);
    try {
      return await place.call(bot, ref, face);
    } finally {
      setTimeout(() => {
        if (!solid(cell)) lines.push(`${stamp()} the click at ${cell} has no block 1 s on`);
      }, 1000);
    }
  };
  raw.attack = (target, swing) => {
    lines.push(`${stamp()} hit at ${target.name} ${target.position.distanceTo(bot.entity.position).toFixed(1)} off, ${bot.heldItem?.name ?? "the hand"} in hand`);
    return attack.call(bot, target, swing);
  };
  bot.on("death", onDeath);
  bot.on("walls" as never, onWalls as never);
  client.on("damage_event", onDamage as never);
  let last = Date.now();
  const sampler = setInterval(() => {
    const now = Date.now();
    if (bot.entity && bot.health > 0) {
      lowest = Math.min(lowest, bot.health);
      if (closedAt === null && bot.usingHeldItem) shieldMs += now - last;
      if (closedAt === null && cells.every(solid)) {
        closedAt = (now - t0) / 1000;
        lines.push(`${stamp()} the 8 wall cells solid, health ${bot.health.toFixed(1)}`);
      }
      if (shutAt === null && shutIn()) shutAt = (now - t0) / 1000;
    }
    last = now;
  }, 50);
  let text = "";
  try {
    text = await bunker(arena.body.context(AbortSignal.timeout(CELL_MS)), { wallsFirst: true }).catch((e: unknown) => `ended: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    await sleep(600);
    clearInterval(sampler);
    raw.placeBlock = place;
    raw.attack = attack;
    bot.removeListener("death", onDeath);
    bot.removeListener("walls" as never, onWalls as never);
    client.removeListener("damage_event", onDamage as never);
    bot.clearControlStates();
    if (bot.usingHeldItem) bot.deactivateItem();
  }
  const data = {
    died,
    healthFrom: r1(healthFrom),
    lowest: r1(Math.max(0, lowest)),
    health: died ? 0 : r1(bot.health),
    closedAt: closedAt === null ? null : r1(closedAt),
    shutAt: shutAt === null ? null : r1(shutAt),
    open: cells.filter((c) => !solid(c)).length,
    blowsShut,
    arrowsShut,
    blows,
    arrows,
    shieldS: r1(shieldMs / 1000),
    seconds: r1((Date.now() - t0) / 1000),
    landed,
    text: text.slice(0, 500),
    lines
  };
  console.log(`MEASURE ${TAG} ${arm} cell ${rep} ${JSON.stringify(data)}`);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  if (died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const arm of CASES.includes("group") ? ARMS : []) {
    test(`20a3 ${arm} ${rep}: z19c-s3's open cave, two zombies at hand and three skeletons west, health 13.5, an iron chestplate: the group's flight not past the skeletons, the dig-in when hit on the way`, { timeout: 300_000 }, async () => {
      await groupCase(arm, rep);
    });
  }
  for (const arm of CASES.includes("through") ? ARMS : []) {
    test(`20a3 through ${arm} ${rep}: z19c-s3's side passage, two zombies on the way south, three skeletons across the water, health 13.5: hit on the way, into the wall`, { timeout: 300_000 }, async () => {
      await groupCase(arm, rep, "through");
    });
  }
  for (const arm of CASES.includes("pinned") ? ARMS : []) {
    test(`20a3 pinned ${arm} ${rep}: z19c-s3's open cave as the group's, the walk's speed 0: after the dig-in's no in a shooter's sight, no standing under blows`, { timeout: 300_000 }, async () => {
      await groupCase(arm, rep, "pinned");
    });
  }
  for (const arm of CASES.includes("skel") ? ARMS : []) {
    test(`8v2 skel ${arm} ${rep}: z19c-s3's side passage's mouth, no zombies, three skeletons with bows across the water, health 9: 8v's flight from them, at the low cut the walls (lowwalls) or the flight on (lowflight); 8v5: a knock out of the walls' cell answered (knockback, knockanew) or not (knockoff)`, { timeout: 300_000 }, async () => {
      await groupCase(arm, rep, "skel");
    });
  }
  for (const arm of CASES.includes("crowd") ? ARMS : []) {
    test(`10m4 crowd ${arm} ${rep}: z19c-s3's side passage, three zombies at hand, three skeletons across the water, health 13.5: the group read's flight, not walled in among them, at the dead end into the wall, not back past the skeletons`, { timeout: 300_000 }, async () => {
      await groupCase(arm, rep, "crowd");
    });
  }
  for (const arm of CASES.includes("crowdend") ? ARMS : []) {
    test(`10m4 crowdend ${arm} ${rep}: z19c-s3's side passage's far end, three zombies at hand, two skeletons down the passage between the bot and the way out, health 13.5: the group read's flight into the wall at the far end, not back past them`, { timeout: 300_000 }, async () => {
      await groupCase(arm, rep, "crowdend");
    });
  }
  for (const arm of CASES.includes("cell") ? ARMS : []) {
    test(`10m4 cell ${arm} ${rep}: z19c-s3's side passage, the walls at (-8587, 30, -19192) with a zombie in the east wall cell, three skeletons west, health 13.5: the walls' time and blows`, { timeout: 300_000 }, async () => {
      await cellCase(arm, rep);
    });
  }
  for (const arm of CASES.includes("heels") ? ARMS : []) {
    test(`20a3 heels ${arm} ${rep}: z19c-s3's side passage, two zombies at hand west, three skeletons across the water, health 13.5: away from them south, the dig-in when hit on the way`, { timeout: 300_000 }, async () => {
      await groupCase(arm, rep, "heels");
    });
  }
}
