// Round 20e on the server (docs/phases/20e.md): z20a-s1's death (main 58b554ce, server 1, 348.8 min, "shot by Skeleton" at
// (3752, -7, 16283) after 20 cave spider bites in 30 s, full iron, a shield, an iron sword) set up as it happened, at its own place:
// the fixture 20e-z20a-s1-webs (read offline from a copy of the death world's region file r.7.31.mca, saved after the death) laid
// at its own coordinates in the test server's overworld (the same seed: the mineshaft round the box is the one the seed makes).
// Put back as at 348.28 min (atTheStart below): the clutch drop's dirt (3754, -7, 16272) out, and the seven cobwebs the walk cut
// with the stone sword (string 7 to 14, the stone sword 125 to 111 uses, the sword's wear stepping down at 348.37 to 348.61) back
// in the corridor's middle lane x 3752 the bot went down (z 16277 to 16282; which seven of those twelve cells is not in the trace:
// the record says the choice). The cave spider spawner (3752, -7, 16285) with its mob (its first spawn 15 s off: none in sight
// at the start, as in the run, where they were heard "south-west below ~10").
// The bot where break_spawner took it at 348.28: (3758.6, 0, 16279.5) on a mineshaft chain over the upper corridor, facing north,
// the run's kit then (full iron as worn, the shield of 3 uses in the off hand and two more, the iron and stone swords and pickaxes,
// the 36 slots full, the hotbar as the run's), health 20, food 20, at night, vanilla perception, easy, natural spawns off. The
// reflexes on; the "model" runs the run's program again and again (mc.goTo to the cast portal 470 off; the next one a second after
// the last ends, as the run's came). Two cave spiders are summoned by the spawner as break_spawner starts (the run's two that bit
// first, #59752 and #59828); the spawner adds its own.
// Arms (WEB20E_ARMS "line,fix", alternating rep by rep): `line` cobwebKnobs.swordOnly, .cutOut, .dropClear and .handFirst and
// spawnerKnobs.walkGivesWay off, `fix` on (the round's defaults). WEB20E_REPS the reps of each arm (4), WEB20E_MS each rep's time (45 s), WEB20E_LOG=on a
// tick log (every 2 ticks: the feet, ground or air, the webs the box is in, the held item, a dig, the reaction).
// One MEASURE line a rep: died, the lowest health, the blows (by kind, with the shield down), the ticks in a web, the entries into a
// web (when, where, from where, what moved the box: a blow within 1 s, the walk), the spawner broken or not, the reactions.
// 20e2 (docs/phases/20e2.md, the owner's word on 20e's questions 2 and 3): WEB20E_KIT "run" (the run's kit), "nosword" (the run's
// kit without its two swords: the body's arm_up makes an iron sword of its iron and stick at once), "nowood" (nor its stick, planks
// and logs: no sword to be made), "shears" ("nowood" and shears); WEB20E_AT "chain" (where break_spawner took the bot) or "web" (in the
// corridor's webs where the line's box hung, in the air: (3752.7, -6.1, 16279.4), the two cave spiders summoned at once); the arm
// `line2` is 20e's fix with 20e2's knobs off (cobwebKnobs.shears, .walkOut, .mineCutter, .bareHand), `fix` all on. The MEASURE line has
// the time to the box first out of every web (firstOutS).
// 20e3 (docs/phases/20e3.md, the owner's word on 20e2's question 4): the arm `line3` is 20e2's fix with 20e3's knobs off
// (pickaxeFightKnobs.stand, .charge, .webHold, .spawnerHold), `fix1` the stand and the charge alone, `fix` all on (cobwebKnobs.bodyDigs,
// 20e3's other part, is not switched here: on in every arm). The MEASURE line adds the strikes at a mob by the item held, the
// pickaxes' wear (the iron's and the stone's uses lost; null when the bot died, its inventory dropped), the summoned and spawned
// cave spiders killed and the time the second of them died (spidersDeadS), the flights that stood under bites
// (deadEndFlights: the reactions "flee" with a bite taken while the bot had moved under 0.5 in the second before; stillHits
// those bites), and whether the bot reached the corridor's far end (z under 16262: the dead end the line's flights ran to).
//   MC_SERVER=8 WEB20E_KIT=nowood WEB20E_AT=web WEB20E_ARMS=line3,fix WEB20E_REPS=8 npx tsx tools/coordinator/lockrun.ts 8 "20e3 nowood" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/webSpawner20e.itest.ts
// 20e4 (docs/phases/20e4.md, the owner's word on 20e3's questions 3 and 5): the arm `line4` is 20e3's fix with 20e4's knobs off
// (spawnerKnobs.webSide, .webTorches, .webNiches, cobwebKnobs.sightRound: the spawner past its webs; pickaxeFightKnobs.stone: the
// stand's stone pickaxe), `side0` the fix without the spawner's four, `stone0` the fix without the stone pickaxe, `niche0` the fix
// without the niches (the lighting on the empty cells' floors only, as 8g's), `fix` all on (the older arms
// with 20e4's knobs off). WEB20E_PLACE "death" (the place as at 348.28: webs on some of the spawner's sides, none on its west and
// south faces) or "webbed" (site20e.ts webbedAll: the cave round it rock, a web before each face: the torches' case); WEB20E_AT
// "rail" (in the rail corridor south-west of the spawner, in sight of it: (3750.5, -6, 16288.5)); WEB20E_TORCHES the torches given (0);
// WEB20E_PROGRAM=off no program (the reflexes alone); WEB20E_SPIDERS=off none summoned (the spawner's own only); WEB20E_UNTIL=out
// a rep ends once the spawner is broken or its room lit (else at WEB20E_MS). The MEASURE line
// adds the place, when the spawner broke (brokeS), how it was put out (putOut: "side" broken from a side past the webs,
// "lit", "partly lit", "refused", "gave way", "-" no end), the break_spawner ends, the torches set, the spawn cells dark at the start and the
// end (by spawners.ts darkCells), the cobwebs gone round the spawner, and the cave spiders the spawner made (seen, not summoned).
//   MC_SERVER=6 WEB20E_KIT=nowood WEB20E_AT=web WEB20E_ARMS=side0,fix npx tsx tools/coordinator/lockrun.ts 6 "20e4 side" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/webSpawner20e.itest.ts
//   MC_SERVER=6 WEB20E_KIT=nowood WEB20E_AT=web WEB20E_ARMS=stone0,fix npx tsx tools/coordinator/lockrun.ts 6 "20e4 stone" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/webSpawner20e.itest.ts
//   MC_SERVER=6 WEB20E_PLACE=webbed WEB20E_KIT=nowood WEB20E_AT=rail WEB20E_TORCHES=16 WEB20E_PROGRAM=off WEB20E_SPIDERS=off WEB20E_MS=240000 WEB20E_UNTIL=out WEB20E_ARMS=side0,niche0,fix npx tsx tools/coordinator/lockrun.ts 6 "20e4 webbed" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/webSpawner20e.itest.ts
//   MC_SERVER=1 npx tsx tools/coordinator/lockrun.ts 1 "20e webs" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/webSpawner20e.itest.ts
// 20e6 (docs/phases/20e6.md, the owner's word on 20e4's questions 3 and 5): the arm `line6` is 20e4's fix with 20e6's knobs off
// (cobwebKnobs.digPast, .overWebs: the walks' digs behind a web and their moves over one, with no cutter), `fix` all on. The MEASURE
// line adds the digs the dig patch refused for a web on every line (its "web_dig_held" events, digsHeld and their words), the
// walks' plans read move by move (webWalks.ts: plans with a move over a web, overWebPlans, and with a dig a web hides from the
// stand's eyes, hiddenPlans; the moves so, first ten; plans with no way, noPath), the moves webWalks.ts took out of the plans
// (webWalkDrops: dropsOver, dropsHidden, counts of weighings; dropsLast in words), and the feet every 2 s (trail).
//   MC_SERVER=8 WEB20E_KIT=nowood WEB20E_AT=web WEB20E_PROGRAM=off WEB20E_MS=90000 WEB20E_UNTIL=out WEB20E_ARMS=line6,fix npx tsx tools/coordinator/lockrun.ts 8 "20e6 q175" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/webSpawner20e.itest.ts
// 20e5 (docs/phases/20e5.md, the owner's word on 20e4's questions 2 and 4, his 172 and 174): the arm `line5` is 20e4's fix with
// 20e5's knobs off (spawnerKnobs.wallTorches: the wall torches of the lighting past the webs; .fewTorches: a lighting under way
// goes on with fewer than 4 torches; .openSpots: no web or rail taken for a spot), `wall0` the fix without the wall torches,
// `few0` without the fewer torches, `fix` all on (every older arm with 20e5's knobs off). WEB20E_SIDE=off: spawnerKnobs.webSide
// off in every arm (no side stand tried: the lighting past the webs at once, on the place as it was too). The MEASURE line adds
// the torches by kind (torchKinds: "floor", "wall", "niche") with the dark cells before each (torchAt), the spots refused
// (refusedKinds; refusedAt, the first 60 with their words), the lighting's passes (the break_spawner ends with a torch count),
// when its last torch went in (lastTorchS) and when the room was lit (litS).
//   MC_SERVER=5 WEB20E_PLACE=webbed WEB20E_KIT=nowood WEB20E_AT=rail WEB20E_TORCHES=10 WEB20E_PROGRAM=off WEB20E_SPIDERS=off WEB20E_MS=150000 WEB20E_UNTIL=out WEB20E_ARMS=few0,fix npx tsx tools/coordinator/lockrun.ts 5 "20e5 few" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/webSpawner20e.itest.ts
//   MC_SERVER=5 WEB20E_PLACE=webbed WEB20E_KIT=nowood WEB20E_AT=rail WEB20E_TORCHES=16 WEB20E_PROGRAM=off WEB20E_SPIDERS=off WEB20E_MS=180000 WEB20E_UNTIL=out WEB20E_ARMS=line5,wall0,fix npx tsx tools/coordinator/lockrun.ts 5 "20e5 webbed" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/webSpawner20e.itest.ts
//   MC_SERVER=5 WEB20E_PLACE=death WEB20E_SIDE=off WEB20E_KIT=nowood WEB20E_AT=rail WEB20E_TORCHES=24 WEB20E_PROGRAM=off WEB20E_SPIDERS=off WEB20E_MS=180000 WEB20E_UNTIL=out WEB20E_ARMS=line5,fix npx tsx tools/coordinator/lockrun.ts 5 "20e5 death" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/webSpawner20e.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { forgetCave, forgetCaveCues } from "./caves";
import { cobwebKnobs } from "./cobweb";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { pickaxeFightKnobs } from "./pickaxeFight";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { darkCells, forgetSpawners, spawnCells, spawnerKnobs } from "./spawners";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite } from "./testing/siteFixture";
import { SPAWNER, atTheStart, webbedAll } from "./testing/site20e";
import { summonArmed } from "./testing/spawnHand";
import { eyesAt } from "./vanilla";
import { moveOverWeb, webHidesDig, webWalkDrops, type FallAt, type PlanMove } from "./webWalks";

const ARMS = (process.env.WEB20E_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.WEB20E_REPS ?? 4);
const CASE_MS = Number(process.env.WEB20E_MS ?? 45000);
const LOG = (process.env.WEB20E_LOG ?? "off") === "on";
const KIT = process.env.WEB20E_KIT ?? "run";
const AT = process.env.WEB20E_AT ?? "chain";
/** 20e4: the place ("death" or "webbed"), the torches given, the program run or not, the spiders summoned or not. */
const PLACE = process.env.WEB20E_PLACE ?? "death";
const TORCHES = Number(process.env.WEB20E_TORCHES ?? 0);
const PROGRAM_ON = (process.env.WEB20E_PROGRAM ?? "on") !== "off";
const SUMMON = (process.env.WEB20E_SPIDERS ?? "on") !== "off";
/** 20e4: WEB20E_UNTIL=out ends a rep once the spawner is broken or its room lit (an end "lit the room"), not at WEB20E_MS. */
const UNTIL_OUT = (process.env.WEB20E_UNTIL ?? "") === "out";
/** 20e5: WEB20E_SIDE=off: spawnerKnobs.webSide off in every arm (the lighting past the webs at once). */
const SIDE_OFF = (process.env.WEB20E_SIDE ?? "on") === "off";
const TAG = "web20e";

const SITE = PLACE === "webbed" ? webbedAll() : atTheStart();
const K = SITE.kept;
const AREA = `x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 24},dz=${K.z1 - K.z0 + 32}`;

/** Where break_spawner took the bot (348.28): on the chain (3758, -1, 16279) over the upper corridor, facing north. */
const START = { x: 3758.6, y: 0, z: 16279.5 };
const START_YAW = 170.9;
const START_PITCH = 13.4;
/** 20e2: where the line's box hung in the webs (webCut20e.test.ts: line 1 at 13.3 s), in the air, sinking. */
const WEB_START = { x: 3752.7, y: -6.1, z: 16279.4 };
/** The run's two cave spiders, summoned by the spawner as break_spawner starts (in the rail corridor south of it). */
const SPIDERS = [
  { x: 3752.5, y: -6, z: 16288.5 },
  { x: 3751.5, y: -6, z: 16288.5 }
];
/** 20e4: in the rail corridor south of the spawner, in sight of its top past the spider corridor's end (WEB20E_AT=rail), facing it. */
const RAIL_START = { x: 3750.5, y: -6, z: 16288.5 };
const RAIL_YAW = -146;
const RAIL_PITCH = 25;
/** 20e4: the cobwebs within this of the spawner counted at the start and the end. */
const WEB_BOX = 6;
/** 20e3: the corridor's far end the line's flights ran to (3752.7, -7, 16260.5): z under this is there. */
const FAR_END_Z = 16262;

/** 20e3: the uses left of each pickaxe carried (by name), for their wear in a rep. */
function pickaxeUses(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const i of arena.bot.inventory.items()) if (i.name.endsWith("_pickaxe")) out[i.name] = (out[i.name] ?? 0) + (i.maxDurability ?? 0) - (i.durabilityUsed ?? 0);
  return out;
}

/** The run's program (turn 475): the walk to the cast portal. */
const PROGRAM = "await mc.goTo({x:3482,y:-55,z:15904},{range:4,timeoutMs:540000}); return {pos:mc.observe().position};";

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let laid = false;
const r1 = (n: number): number => Math.round(n * 10) / 10;
const fmt = (p: { x: number; y: number; z: number }): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

function applyArm(armAsked: string): void {
  // 20e6: `line6` is the fix with 20e6's knobs off.
  const arm = armAsked === "line6" ? "fix" : armAsked;
  cobwebKnobs.digPast = armAsked === "fix";
  cobwebKnobs.overWebs = armAsked === "fix";
  const on = arm !== "line";
  cobwebKnobs.swordOnly = on;
  cobwebKnobs.cutOut = on;
  cobwebKnobs.dropClear = on;
  cobwebKnobs.handFirst = on;
  spawnerKnobs.walkGivesWay = on;
  // 20e2: `line2` is 20e's fix without 20e2's knobs.
  const on2 = arm === "fix" || arm === "line3" || arm === "fix1";
  cobwebKnobs.shears = on2;
  cobwebKnobs.walkOut = on2;
  cobwebKnobs.mineCutter = on2;
  cobwebKnobs.bareHand = on2;
  // 20e3: `line3` is 20e2's fix without 20e3's knobs; `fix1` the stand and its charge without its hold in a web and at a spawner.
  const on3 = arm === "fix" || arm === "fix1";
  pickaxeFightKnobs.stand = on3;
  pickaxeFightKnobs.charge = on3;
  pickaxeFightKnobs.webHold = arm === "fix";
  pickaxeFightKnobs.spawnerHold = arm === "fix";
  // 20e4: `line4` is 20e3's fix without 20e4's knobs, `side0` without the spawner's past the webs, `stone0` without the stone
  // pickaxe; every arm before 20e4's with them off.
  // 20e5: `line5`, `wall0`, `few0` are 20e4's fix with 20e5's knobs (some) off.
  const at5 = arm === "line5" || arm === "wall0" || arm === "few0";
  const at4 = arm === "line4" || arm === "side0" || arm === "stone0" || arm === "niche0" || at5;
  if (at4) {
    cobwebKnobs.shears = true;
    cobwebKnobs.walkOut = true;
    cobwebKnobs.mineCutter = true;
    cobwebKnobs.bareHand = true;
    pickaxeFightKnobs.stand = true;
    pickaxeFightKnobs.charge = true;
    pickaxeFightKnobs.webHold = true;
    pickaxeFightKnobs.spawnerHold = true;
  }
  const side = arm === "fix" || arm === "stone0" || arm === "niche0" || at5;
  spawnerKnobs.webSide = side && !SIDE_OFF;
  spawnerKnobs.webTorches = side;
  spawnerKnobs.webNiches = arm === "fix" || arm === "stone0" || at5;
  cobwebKnobs.sightRound = side;
  pickaxeFightKnobs.stone = arm === "fix" || arm === "side0" || arm === "niche0" || at5;
  // 20e5: the wall torches, the fewer torches of a lighting under way, the spots a torch can be put in.
  spawnerKnobs.wallTorches = arm === "fix" || arm === "few0";
  spawnerKnobs.fewTorches = arm === "fix" || arm === "wall0";
  spawnerKnobs.openSpots = arm === "fix" || arm === "wall0" || arm === "few0";
}

before(async () => {
  arena = await openArena("WebBot20e");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  console.log(`WEB20E difficulty: ${await arena.cmd("difficulty")}`);
});

after(async () => {
  applyArm("fix");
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

/** The place as at 348.28: laid once whole, then put back cell by cell; the spawner with its mob; no mob or item in it. */
async function placeBack(): Promise<number[]> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:resistance 120 255 true");
  // Up in the open air over the place (its hills reach past y 60: a tp into the rock is in-wall hurts, and free_head digs
  // round the eyes at the start of the rep), falling slowly while the place is put back.
  await arena.cmd("effect give {bot} minecraft:slow_falling 120 0 true");
  await ow(`tp {bot} ${START.x} 250 ${START.z} 0 0`);
  await eventually(() => bot.game?.dimension?.includes("overworld") === true && bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 120000);
  if (!laid) {
    await laySite(ow, SITE);
    laid = true;
    await sleep(2500);
    // 20e4: the client's light as the server has it now: the chunks came with the light of what an earlier job left there
    // (torches; the server sends no light update for a block set), so away out of sight and back for them anew.
    await ow(`tp {bot} ${START.x + 2000} 250 ${START.z} 0 0`);
    await eventually(() => bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) === null, "the place unloaded", 60000).catch(() => undefined);
    await ow(`tp {bot} ${START.x} 250 ${START.z} 0 0`);
    await eventually(() => bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen again", 120000);
  }
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  const patched = await patchSite(ow, SITE, (p) => bot.blockAt(p));
  // The spawner with its mob (laySite sets an empty one), its first spawn 15 s off.
  await ow(`setblock ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} minecraft:air`);
  await ow(`setblock ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} minecraft:spawner{SpawnData:{entity:{id:"minecraft:cave_spider"}},Delay:300s}`);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  return patched;
}

function worn(item: string, left: number, max: number): string {
  return `minecraft:${item}[minecraft:damage=${max - left}]`;
}

/** The run's kit at 348.28 (its "Tool wear" and inventory, 36 slots, the hotbar as the run's), health 20, food 20. */
async function atStart(): Promise<void> {
  const bot = arena.bot;
  await ow(`tp {bot} ${START.x} ${START.y} ${START.z} ${START_YAW} ${START_PITCH}`);
  await eventually(() => Math.abs(bot.entity.position.x - START.x) < 0.1 && Math.abs(bot.entity.position.z - START.z) < 0.1, "at the start", 10000);
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  // The hotbar as the run's (348.34): cobblestone 64 and 54, dirt 5, the stone pickaxe, the water bucket, netherrack 64,
  // cooked mutton 22, the iron pickaxe, the crafting table.
  await h.give("cobblestone", 64);
  await h.give("cobblestone", 54);
  await h.give("dirt", 5);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 53, 131)}`);
  await eventually(() => bot.inventory.items().some((i) => i.name === "stone_pickaxe"), "the stone pickaxe", 8000);
  await h.give("water_bucket", 1);
  await h.give("netherrack", 64);
  await h.give("cooked_mutton", 22);
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 200, 250)}`);
  await eventually(() => bot.inventory.items().some((i) => i.name === "iron_pickaxe"), "the iron pickaxe", 8000);
  await h.give("crafting_table", 1);
  const rest: Array<[string, number]> = [
    ["arrow", 23], ["ender_pearl", 18], ["cooked_beef", 17], ["iron_ingot", 15], ["coal", 10], ["cooked_porkchop", 8], ["oak_log", 8], ["string", 7],
    ["shield", 2], ["spruce_door", 3], ["oak_boat", 2], ["rotten_flesh", 2], ["flint", 1], ["furnace", 1], ["gravel", 1], ["oak_planks", 1], ["smoker", 1], ["stick", 1]
  ];
  // 20e2: WEB20E_KIT "nowood" or "shears": nothing to make a sword of (armUp.ts: arm_up makes one of the iron and the stick).
  const noWood = KIT === "nowood" || KIT === "shears";
  for (const [item, n] of rest) if (!noWood || !["oak_log", "oak_planks", "stick"].includes(item)) await h.give(item, n);
  // 20e4: WEB20E_TORCHES torches (the kit "nowood" has three slots free).
  if (TORCHES > 0) await h.give("torch", TORCHES);
  // 20e2: WEB20E_KIT "nosword" or "shears": the two swords left out (with "shears", shears of 238 uses given instead).
  const swords: Array<[string, number, number]> = KIT === "run" ? [["iron_sword", 235, 250], ["stone_sword", 125, 131]] : KIT === "shears" ? [["shears", 238, 238]] : [];
  for (const [item, left, max] of [["bow", 302, 384], ["bow", 381, 384], ["flint_and_steel", 63, 64], ["golden_helmet", 3, 77], ...swords] as Array<[string, number, number]>) {
    await arena.cmd(`give {bot} ${worn(item, left, max)}`);
  }
  for (const [slot, item, left, max] of [["head", "iron_helmet", 111, 165], ["chest", "iron_chestplate", 103, 240], ["legs", "iron_leggings", 88, 225], ["feet", "iron_boots", 58, 195]] as Array<[string, string, number, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left, max)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 3, 336)}`);
  await eventually(
    () => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "iron_helmet" && bot.inventory.slots[8]?.name === "iron_boots" && bot.inventory.items().some((i) => i.name === (KIT === "run" ? "stone_sword" : KIT === "shears" ? "shears" : "golden_helmet")) && bot.inventory.items().filter((i) => i.name === "bow").length === 2,
    "the run's kit",
    10000
  );
  // Holding the stone pickaxe (the run's "Holding stone_pickaxe", the hotbar's fourth slot).
  if (bot.quickBarSlot === 3) bot.setQuickBarSlot(0);
  bot.setQuickBarSlot(3);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000).catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  forgetCaution(bot);
  forgetCave(bot);
  forgetCaveCues(bot);
  forgetSpawners(bot);
  await ow(`tp {bot} ${START.x} ${START.y} ${START.z} ${START_YAW} ${START_PITCH}`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - START.x) < 0.1, "back at the start", 5000);
  await sleep(300);
}

async function summon(kind: string, p: { x: number; y: number; z: number }): Promise<void> {
  const out = await summonArmed(ow, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,Tags:["${TAG}"]}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

/** The cobwebs the bot's box is in now (the game's rule: any cell its box overlaps). */
function websAbout(): string[] {
  const bot = arena.bot;
  const p = bot.entity.position;
  const out: string[] = [];
  const e = 1e-3;
  for (let x = Math.floor(p.x - 0.3 + e); x <= Math.floor(p.x + 0.3 - e); x++)
    for (let y = Math.floor(p.y + e); y <= Math.floor(p.y + 1.8 - e); y++)
      for (let z = Math.floor(p.z - 0.3 + e); z <= Math.floor(p.z + 0.3 - e); z++) if (bot.blockAt(new Vec3(x, y, z))?.name === "cobweb") out.push(`${x},${y},${z}`);
  return out;
}

interface Watch {
  t0: number;
  lines: string[];
  ticks: string[];
  entries: string[];
  minHealth: number;
  hits: number;
  by: Record<string, number>;
  shieldDown: number;
  webTicks: number;
  /** The longest stay in webs, in ticks (a twentieth of a second each). */
  longestWeb: number;
  /** Reactions started, by name. */
  started: Record<string, number>;
  /** 20e2: when the box was first out of every web (ms from the start), or null. */
  firstOut: number | null;
  /** 20e3: the strikes at a mob, by the item held. */
  strikes: Record<string, number>;
  /** 20e3: the summoned cave spiders' deaths (ms from the start), as the client saw them. */
  spiderDeaths: number[];
  /** 20e3: whether the feet reached the corridor's far end (z under FAR_END_Z). */
  farEnd: boolean;
  /** 20e3: the hits taken in a flight standing still (moved under 0.5 in the second before: flightStall.ts STILL_MOVE), by flight. */
  stills: number[];
  /** 20e4: when the client first read the spawner's cell not a spawner (ms from the start), or null. */
  broke: number | null;
  /** 20e4: the torches lightSpawner set (its "spawner_torch" events), and where and when. */
  torchAt: string[];
  torches: number;
  /** 20e5: the torches by kind (the event's `how`: "floor", "wall", "niche"), and when the last went in (ms from the start). */
  torchKinds: Record<string, number>;
  lastTorch: number | null;
  /** 20e5: the spots the lighting refused ("spawner_torch_refused"), by kind, and their words. */
  refusedKinds: Record<string, number>;
  refusedAt: string[];
  /** 20e4: the cave spiders the client saw, by entity id. */
  spiders: Set<number>;
  /** 20e4: break_spawner's ends, their words whole (to 700). */
  ends: string[];
  /** 20e6: the dig patch's refusals for a web on every line (web_dig_held), their words. */
  digsHeld: string[];
  drops0: { over: number; hidden: number };
  /** 20e6: the plans (path_update) with a move over a web, with a dig a web hides from the stand's eyes, with no way; the moves so. */
  plans: number;
  overWebPlans: number;
  hiddenPlans: number;
  noPath: number;
  webMoves: string[];
  /** 20e6: the feet every 2 s. */
  trail: string[];
  died: boolean;
  stop(): void;
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  // 20e6: the moves webWalks.ts took out of the plans in this rep (counts of weighings), the last few in words.
  const drops0 = { over: webWalkDrops.over, hidden: webWalkDrops.hidden };
  webWalkDrops.last.length = 0;
  const deaths0 = deaths;
  const secs = (): string => ((Date.now() - t0) / 1000).toFixed(2);
  const where = (): string => (bot.entity?.position ? fmt(bot.entity.position) : "?");
  const w: Watch = { t0, lines: [], ticks: [], entries: [], minHealth: bot.health, hits: 0, by: {}, shieldDown: 0, webTicks: 0, longestWeb: 0, started: {}, firstOut: null, strikes: {}, spiderDeaths: [], farEnd: false, stills: [], broke: null, torches: 0, torchAt: [], torchKinds: {}, lastTorch: null, refusedKinds: {}, refusedAt: [], spiders: new Set<number>(), ends: [], digsHeld: [], plans: 0, overWebPlans: 0, hiddenPlans: 0, noPath: 0, webMoves: [], trail: [], drops0, died: false, stop: () => undefined };
  // 20e3: every strike at a mob counted by the held item (the bot's own attack, whoever calls it).
  const attack0 = bot.attack.bind(bot);
  (bot as unknown as { attack: typeof bot.attack }).attack = ((target: Parameters<typeof bot.attack>[0], ...rest: unknown[]) => {
    const held = bot.heldItem?.name ?? "hand";
    w.strikes[held] = (w.strikes[held] ?? 0) + 1;
    return (attack0 as (...a: unknown[]) => unknown)(target, ...rest);
  }) as typeof bot.attack;
  const onDead = (e: { name?: string; id: number }): void => {
    if (e.name === "cave_spider") w.spiderDeaths.push(Date.now() - t0);
  };
  bot.on("entityDead", onDead as never);
  // 20e4: the cave spiders seen (those about at the start were killed before it).
  const onSpawn = (e: { name?: string; id: number }): void => {
    if (e.name === "cave_spider") w.spiders.add(e.id);
  };
  bot.on("entitySpawn", onSpawn as never);
  const spawnerCell = new Vec3(SPAWNER.x, SPAWNER.y, SPAWNER.z);
  // 20e3: the feet of the last two seconds, for the hits standing still.
  const trail: Array<{ t: number; p: Vec3 }> = [];
  let lastHurt = -1e9;
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const d = data as { damage: string; cause: { name?: string } | null; health: number[]; reaction: string | null; at: number[]; shield?: string };
    const who = d.cause?.name ?? d.damage;
    w.by[who] = (w.by[who] ?? 0) + 1;
    if (d.shield === "down") w.shieldDown += 1;
    lastHurt = Date.now();
    // 20e3: a hit in a flight with the bot moved under 0.5 in the second before (flightStall.ts's "standing still").
    if (d.reaction === "flee" && w.stills.length > 0) {
      const now = bot.entity?.position;
      const moved = now ? Math.max(0, ...trail.filter((s) => Date.now() - s.t <= 1000).map((s) => s.p.distanceTo(now))) : 1;
      if (moved < 0.5) w.stills[w.stills.length - 1] += 1;
    }
    w.lines.push(`${secs()}s HURT ${who} ${d.health[0]}->${d.health[1]} at ${fmt({ x: d.at[0], y: d.at[1], z: d.at[2] })} ${d.reaction ?? "-"} shield ${d.shield ?? "?"}`);
  });
  // 20e6: the walks' plans read move by move with webWalks.ts's rules (the world as the client has it now).
  const fallAt: FallAt = (x, y, z) => {
    const b = bot.blockAt(new Vec3(x, y, z));
    if (!b) return "stop";
    if (b.name === "cobweb") return "web";
    return b.boundingBox !== "empty" || b.name === "water" || b.name === "lava" ? "stop" : "open";
  };
  const isWeb = (x: number, y: number, z: number): boolean => bot.blockAt(new Vec3(x, y, z))?.name === "cobweb";
  const onPath = (r: { status?: string; path?: PlanMove[] }): void => {
    w.plans += 1;
    if (r.status === "noPath") w.noPath += 1;
    const p = bot.entity?.position;
    if (!p || !r.path) return;
    let prev: PlanMove = { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) };
    let over = false;
    let hidden = false;
    for (const node of r.path) {
      // The plan's nodes as cells: the plugin moves a node to its cell's middle once planned (postProcessPath).
      const n: PlanMove = { ...node, x: Math.floor(node.x), y: Math.floor(node.y), z: Math.floor(node.z) };
      const web = moveOverWeb(fallAt, prev, n);
      const hides = (n.toBreak ?? []).map((b) => ({ b, web: webHidesDig(isWeb, eyesAt(prev), b) })).find((d) => d.web !== null);
      if (web || hides) {
        if (web) over = true;
        if (hides) hidden = true;
        const tag = `${secs()}s ${prev.x},${prev.y},${prev.z}->${n.x},${n.y},${n.z}${web ? ` over web ${web.x},${web.y},${web.z}` : ""}${hides ? ` dig ${hides.b.x},${hides.b.y},${hides.b.z} behind web ${hides.web!.x},${hides.web!.y},${hides.web!.z}` : ""}`;
        if (w.webMoves.length < 10 && !w.webMoves.some((m) => m.replace(/^[\d.]+s /, "") === tag.replace(/^[\d.]+s /, ""))) w.webMoves.push(tag);
      }
      prev = n;
    }
    if (over) w.overWebPlans += 1;
    if (hidden) w.hiddenPlans += 1;
  };
  bot.on("path_update" as never, onPath as never);
  const onHeld = (what: unknown): void => void w.digsHeld.push(`${secs()}s ${String(what).slice(0, 200)}`);
  bot.on("web_dig_held" as never, onHeld as never);
  let tick = 0;
  let run = 0;
  let inWeb: string[] = [];
  let prev = bot.entity.position.clone();
  const onTick = (): void => {
    if (!bot.entity) return;
    const p = bot.entity.position;
    const webs = websAbout();
    if (p.z < FAR_END_Z) w.farEnd = true;
    if (w.broke === null) {
      const sp = bot.blockAt(spawnerCell);
      if (sp && sp.name !== "spawner") w.broke = Date.now() - t0;
    }
    trail.push({ t: Date.now(), p: p.clone() });
    while (trail.length > 0 && Date.now() - trail[0].t > 2000) trail.shift();
    if (tick % 40 === 0) w.trail.push(`${secs()} ${fmt(p)}`);
    if (webs.length > 0) w.webTicks += 1;
    else if (w.firstOut === null) w.firstOut = Date.now() - t0;
    run = webs.length > 0 ? run + 1 : 0;
    w.longestWeb = Math.max(w.longestWeb, run);
    const reacting = arena.body.reflexes.reacting ?? "-";
    const dig = (bot as unknown as { targetDigBlock?: { position: Vec3; name: string } }).targetDigBlock;
    const fresh = webs.filter((c) => !inWeb.includes(c));
    if (fresh.length > 0 && w.entries.length < 40) {
      const v = bot.entity.velocity;
      const since = Date.now() - lastHurt;
      w.entries.push(`${secs()}s into ${fresh.join(" ")} at ${fmt(p)} from ${fmt(prev)} v(${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)}) ${bot.entity.onGround ? "ground" : "air"} ${reacting} ${bot.pathfinder.isMoving() ? "walking" : "-"}${dig ? ` digging ${dig.name}` : ""}; ${since < 1000 ? `a blow ${since} ms before` : "no blow within 1 s"}`);
    }
    inWeb = webs;
    prev = p.clone();
    if (LOG && tick % 2 === 0) {
      const c = bot.controlState;
      const keys = (["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const).filter((k) => c[k]).map((k) => k[0]).join("") || "-";
      w.ticks.push(`${secs()} ${fmt(p)} ${bot.entity.onGround ? "g" : "a"} ${keys} ${bot.heldItem?.name ?? "-"} ${reacting}${dig ? ` dig ${dig.name} ${dig.position.x},${dig.position.y},${dig.position.z}` : ""}${webs.length ? ` WEB ${webs.join(" ")}` : ""} h${r1(bot.health)}`);
    }
    tick += 1;
  };
  bot.on("physicsTick", onTick);
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  const offs = [
    on<{ name: string }>("reaction_start", (d) => void (w.started[d.name] = (w.started[d.name] ?? 0) + 1)),
    on<{ name: string; why: string }>("reaction_start", (d) => void w.lines.push(`${secs()}s start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 200)}`)),
    on<{ name: string; outcome: string }>("reaction_end", (d) => void w.lines.push(`${secs()}s end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 400)}`)),
    on<{ name: string }>("reaction_start", (d) => {
      if (d.name === "flee") w.stills.push(0);
    }),
    on<{ at?: { x: number; y: number; z: number }; how?: string; dark?: number }>("spawner_torch", (d) => {
      w.torches += 1;
      w.lastTorch = Date.now() - t0;
      const how = d?.how ?? "floor";
      w.torchKinds[how] = (w.torchKinds[how] ?? 0) + 1;
      if (d?.at) w.torchAt.push(`${secs()}s ${d.at.x},${d.at.y},${d.at.z} ${how} dark ${d.dark ?? "?"}`);
    }),
    on<{ at?: { x: number; y: number; z: number }; how?: string; why?: string }>("spawner_torch_refused", (d) => {
      const how = d?.how ?? "floor";
      w.refusedKinds[how] = (w.refusedKinds[how] ?? 0) + 1;
      if (d?.at && w.refusedAt.length < 60) w.refusedAt.push(`${secs()}s ${d.at.x},${d.at.y},${d.at.z} ${how}: ${String(d.why ?? "").slice(0, 140)}`);
    }),
    on<{ name: string; outcome: string }>("reaction_end", (d) => {
      if (d.name === "break_spawner") w.ends.push(`${secs()}s ${String(d.outcome).slice(0, 700)}`);
    }),
    on<unknown>("health", () => {
      if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    })
  ];
  w.stop = () => {
    (bot as unknown as { attack: typeof bot.attack }).attack = attack0 as typeof bot.attack;
    bot.removeListener("entityDead", onDead as never);
    bot.removeListener("entitySpawn", onSpawn as never);
    bot.removeListener("path_update" as never, onPath as never);
    bot.removeListener("web_dig_held" as never, onHeld as never);
    for (const off of offs) off();
    bot.removeListener("physicsTick", onTick);
    stopHits(bot);
    w.died = deaths > deaths0;
    w.hits = Object.values(w.by).reduce((a, b) => a + b, 0);
  };
  return w;
}

async function webCase(arm: string, rep: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  applyArm(arm);
  await arena.cmd("time set 13700");
  await placeBack();
  await atStart();
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  // 20e2 (WEB20E_AT=web): into the corridor's webs where the line's box hung, the spiders summoned at once.
  if (AT === "web") {
    await ow(`tp {bot} ${WEB_START.x} ${WEB_START.y} ${WEB_START.z} ${START_YAW} ${START_PITCH}`);
    await eventually(() => Math.abs(bot.entity.position.x - WEB_START.x) < 0.1 && Math.abs(bot.entity.position.z - WEB_START.z) < 0.1, "in the webs", 10000);
  }
  // 20e4 (WEB20E_AT=rail): in the rail corridor, in sight of the spawner.
  if (AT === "rail") {
    await ow(`tp {bot} ${RAIL_START.x} ${RAIL_START.y} ${RAIL_START.z} ${RAIL_YAW} ${RAIL_PITCH}`);
    await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - RAIL_START.x) < 0.1 && Math.abs(bot.entity.position.z - RAIL_START.z) < 0.1, "in the rail corridor", 10000);
  }
  const uses0 = pickaxeUses();
  const cellsOf = (): Array<{ x: number; y: number; z: number }> => spawnCells((q) => bot.blockAt(new Vec3(q.x, q.y, q.z)), SPAWNER, "cave_spider");
  const cells0 = cellsOf();
  const dark0 = darkCells(bot, SPAWNER, cells0).length;
  const websNow = (): number => {
    let n = 0;
    for (let x = SPAWNER.x - WEB_BOX; x <= SPAWNER.x + WEB_BOX; x++)
      for (let y = SPAWNER.y - WEB_BOX; y <= SPAWNER.y + WEB_BOX; y++)
        for (let z = SPAWNER.z - WEB_BOX; z <= SPAWNER.z + WEB_BOX; z++) if (bot.blockAt(new Vec3(x, y, z))?.name === "cobweb") n += 1;
    return n;
  };
  const webs0 = websNow();
  // 20e4: the reflexes' events whole (the trace's reaction_end keeps 200 characters).
  const cursor = arena.body.events.cursor();
  const w = watch();
  let summoned = AT === "web" || !SUMMON;
  if (summoned && SUMMON) await Promise.all(SPIDERS.map((p) => summon("cave_spider", p))).catch((e: unknown) => w.lines.push(`summon failed: ${String(e)}`));
  const onStart = (d: { name: string }): void => {
    if (d.name !== "break_spawner" || summoned) return;
    summoned = true;
    void Promise.all(SPIDERS.map((p) => summon("cave_spider", p))).catch((e: unknown) => w.lines.push(`summon failed: ${String(e)}`));
  };
  bot.on("reaction_start" as never, onStart as never);
  arena.body.reflexes.start();
  const programs: string[] = [];
  const deaths0 = deaths;
  const model = (async (): Promise<void> => {
    while (PROGRAM_ON && Date.now() - w.t0 < CASE_MS - 1000 && bot.health > 0 && deaths === deaths0) {
      const left = CASE_MS - (Date.now() - w.t0);
      if (left < 1000) break;
      const r = await arena.body.runProgram(PROGRAM, { timeoutMs: left }).catch((e: unknown) => ({ status: "threw", error: { message: String(e) } }) as { status: string; error?: { message?: string } });
      const err = (r as { error?: { code?: string; message?: string } }).error;
      programs.push(`${((Date.now() - w.t0) / 1000).toFixed(1)}s ${r.status}${err ? `: ${String(err.message).slice(0, 160)}` : ""}`);
      if (bot.health <= 0) break;
      await sleep(1000);
    }
  })();
  try {
    const out = (): boolean => UNTIL_OUT && (w.broke !== null || w.ends.some((e) => /lit the room/.test(e)));
    while (Date.now() - w.t0 < CASE_MS && bot.health > 0 && !out()) await sleep(100);
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    arena.body.interrupt("the case's end");
    await Promise.race([model, sleep(3000)]);
    await quiet();
    await sleep(800);
    w.stop();
    // Null when the bot walked off and the client no longer has the place (not known).
    const spawnerNow = bot.blockAt(new Vec3(SPAWNER.x, SPAWNER.y, SPAWNER.z));
    const broken = spawnerNow ? spawnerNow.name !== "spawner" : null;
    const uses1 = pickaxeUses();
    const stills = w.stills;
    // 20e4: how break_spawner put it out (its ends' words, spawners.ts).
    const full = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" && e.name === "break_spawner" ? [String(e.detail).slice(0, 900)] : []));
    const ends = w.ends;
    const how = (t: string): string => (/from its \w+ face, past every cobweb/.test(t) ? "side" : /^broke /.test(t) ? "broke" : /gives way/.test(t) ? "gave way" : /lit the room/.test(t) ? "lit" : /torches round/.test(t) ? "partly lit" : /behind a cobweb|not put out/.test(t) ? "refused" : "other");
    const cells1 = spawnerNow ? cellsOf() : [];
    const data = {
      place: PLACE,
      died: w.died,
      putOut: ends.length === 0 ? "-" : ends.map((e) => how(e.replace(/^[\d.]+s /, ""))).join(","),
      brokeS: w.broke === null ? null : r1(w.broke / 1000),
      torches: w.torches,
      torchKinds: w.torchKinds,
      refusedKinds: w.refusedKinds,
      refusedAt: w.refusedAt,
      passes: ends.filter((e) => /\d+ torches/.test(e)).length,
      lastTorchS: w.lastTorch === null ? null : r1(w.lastTorch / 1000),
      litS: ((): number | null => {
        const lit = ends.find((e) => /lit the room/.test(e));
        return lit ? Number(lit.replace(/s .*$/s, "")) : null;
      })(),
      torchAt: w.torchAt,
      dark: { start: `${dark0}/${cells0.length}`, end: spawnerNow && !broken ? `${darkCells(bot, SPAWNER, cells1).length}/${cells1.length}` : null },
      darkAt: spawnerNow && !broken ? darkCells(bot, SPAWNER, cells1).map((c) => `${c.x},${c.y},${c.z} ${bot.blockAt(new Vec3(c.x, c.y, c.z))?.name ?? "?"}`) : null,
      websGone: spawnerNow ? webs0 - websNow() : null,
      spidersSpawned: Math.max(0, w.spiders.size - (SUMMON ? SPIDERS.length : 0)),
      ends,
      endsFull: full,
      minHealth: r1(w.minHealth),
      strikes: w.strikes,
      pickaxeWear: w.died ? null : Object.fromEntries(Object.keys(uses0).map((k) => [k, uses0[k] - (uses1[k] ?? 0)])),
      spidersKilled: w.spiderDeaths.length,
      spidersDeadS: w.spiderDeaths.length >= SPIDERS.length ? r1(w.spiderDeaths[SPIDERS.length - 1] / 1000) : null,
      deadEndFlights: stills.filter((n) => n > 0).length,
      stillHits: stills.reduce((a, b) => a + b, 0),
      farEnd: w.farEnd,
      hits: w.hits,
      by: w.by,
      shieldDown: w.shieldDown,
      webTicks: w.webTicks,
      firstOutS: w.firstOut === null ? null : r1(w.firstOut / 1000),
      longestWebS: r1(w.longestWeb / 20),
      started: w.started,
      walkCuts: w.lines.filter((l) => /the walk to the spawner gives way/.test(l)).length,
      digsHeld: w.digsHeld.length,
      digsHeldAt: w.digsHeld.slice(0, 8),
      plans: w.plans,
      overWebPlans: w.overWebPlans,
      hiddenPlans: w.hiddenPlans,
      noPath: w.noPath,
      dropsOver: webWalkDrops.over - w.drops0.over,
      dropsHidden: webWalkDrops.hidden - w.drops0.hidden,
      dropsLast: webWalkDrops.last.slice(),
      webMoves: w.webMoves,
      trail: w.trail,
      spawnerBroken: broken,
      end: bot.entity?.position ? fmt(bot.entity.position) : "?",
      entries: w.entries,
      programs: programs.slice(0, 10),
      lines: w.lines,
      ...(LOG ? { ticks: w.ticks } : {})
    };
    console.log(`MEASURE ${TAG} ${arm} ${rep} ${KIT} ${AT} ${JSON.stringify(data)}`);
    await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
    if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  }
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const arm of ARMS) {
    test(`webs ${arm} ${rep}: z20a-s1's cave spider spawner through its cobwebs, from the mineshaft above, in full iron: not stuck, not dead`, { timeout: 300_000 }, async () => {
      await webCase(arm, rep);
    });
  }
}
