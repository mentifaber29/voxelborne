// Round 22e on the server (docs/phases/22e.md): z22e's death (main 69573e66, 2026-12-07, 93.6 min, "slain by Zombie" at (1052,
// -13, -79)) set up as it happened, at its own place: the fixture 22e-z22e-cave (read offline from a copy of the death world's
// region files) laid at its own coordinates. A big dripstone cave sloping up east to a zombie dungeon (its spawner at (1064, -8,
// -76), noted by hand as the run's body had noted it, laid empty so it spawns nothing); a passage one to three wide along x 1052
// from (1052, -14, -74) north up a step to (1052, -13, -79), where it opens into the cave's floor at (1052, -12, -80).
// The case `group` is the moment the group's flight began at 93.42 min ("3 zombie (nearest 0.6), 1 skeleton (nearest 4.8); weight
// 0.5 of 2; a crowd: 3 plain mobs at hand"): the bot at (1052.7, -14, -74.2), health 10.7, food 16, the run's kit (full iron at the
// run's wear, the shield in the off hand at 279/336, the iron sword held, three stone pickaxes at 19, 128 and 18 uses, 121
// cobblestone and 5 cobbled deepslate, 42 meals; the hotbar as the run's), its trail the walk down the passage from the cave's
// floor north of it (the run came that way); the zombies and the skeletons where the run's observation at 93.42 had them: zombies
// 0.6 off east, 1.7 off north (between the bot and the cave) and 1.9 off south, a skeleton 4.8 off south and the one that shot it
// 3 off south-west. Night, vanilla perception, easy, spawning off; the reflexes on, no program.
// The case `nook` is the moment the run's flight was cut for the dig-in (93.44 min, "dig in at (1052, -13, -77): plan: a cell
// beside dug into the rock (2 dug) at (1051, -13, -77), its mouth 0 steps off; hurt 2 times; for: hit 2 times on the group's
// flight"): the bot at (1052.5, -13, -76.8) at 9.6, a zombie 1.3 off south and one beside it east (the one it had passed), the
// third 2.3 off south, the skeleton 5.3 off south; the reflexes on and at once the group flight's dig-in as its leg cut calls it
// (reflexes.ts digIntoWall, its words and flags), the flight after it as the reflexes read it. The run: the two deepslate cells
// with a stone pickaxe not dug within 4 s under the blows, then the walls with a zombie in a cell, dead.
// CAVE22E_CASES the cases ("group,nook").
// Arms (CAVE22E_ARMS "line,fix", alternating rep by rep): `line` heldCellKnobs, fightOnKnobs and fleeAwayKnobs all off, `fix` all
// on (the round's defaults), `away` the fix with fleeAwayKnobs.inside off. 22e2: `main` the fix with fleeAwayKnobs.plain off (main e8878e76,
// 22e2's line), `fix` with it on. CAVE22E_PRE_MS: the mobs at the bot this long with its reflexes held before they take over (1500).
// CAVE22E_REPS the reps of each arm (4), CAVE22E_MS each rep's time (30 s), CAVE22E_LOG=on a tick log of the first 14 s.
// One MEASURE line a rep: died, the lowest health, the hits taken (and with the shield up), the way out (walls, dug in, ran,
// fought), the health at the end, the reactions with their outcomes and the walls' lines.
// Round 22e3 (docs/phases/22e3.md; 22e2's open question 6, taken by the owner's standing word): in the `nook` case the walls at the
// plain flight's end stood on 3 of 4 sides in 2 of 4 of 22e2's fix reps, a side's clicks refused "where the bot's own body is". The
// arms `e3line` and `e3fix` are `fix` (every knob as main has it) with 22e3's knob off and on (bunkerMiddle.ts
// bunkerMiddleKnobs.on, BUNKER22E3). The lines add, for each walls (bunker's plan line to its end line): the bot's spot off its
// cell's middle at the plan (after the walls' own step to the middle), and each time from then on the body went over the cell's
// edge (off it by more than 0.2, walls.ts KNOCK_OFF) and back, with the last hurt's age and whether it was on the ground; the
// MEASURE's `walls` (each walls' end line: closed on all sides or how many) and `overEdge` (the times over the edge in walls).
//   CAVE22E_ARMS=e3line,e3fix CAVE22E_CASES=nook CAVE22E_REPS=4 npm run test:file -- --keep src/body/spawnerCave22e.itest.ts
// 22e3's case `edge` (CAVE22E_CASES=edge): bunker alone where the nook's plain flight ended in the reps whose walls' start left the
// body over the edge (the first job's rep 2, 22e2's): the bot set down standing at (1037.8, -11, -91.5), 0.3 east of the middle of
// its cell (1037, -11, -92), health 9.6, the nook's kit, no mob; then `bunker` with the plain flight's end's options (noWayEnd's
// `wallsFirst`). Its walk to the middle and what came of it, with no blow to knock the body about. CAVE22E_EDGE_OFF: how far east
// of the middle the bot is set down (0.3; at most 0.49, the cell's own). The case `edgerun`: the same walls, the bot come in as the
// flight came (from the cell east of it, one lower, beside the water's fall: sprinting west, up the step), bunker begun on the tick
// its feet are in the walls' cell no more than EDGE_RUN_AT east of the middle (the flight's end with the body still moving).
//   CAVE22E_ARMS=e3line,e3fix CAVE22E_CASES=edgerun CAVE22E_REPS=8 npm run test:file -- --keep src/body/spawnerCave22e.itest.ts
//   CAVE22E_ARMS=e3line,e3fix CAVE22E_CASES=edge CAVE22E_REPS=8 npm run test:file -- --keep src/body/spawnerCave22e.itest.ts
//   CAVE22E_REPS=4 CAVE22E_CASES=group,nook npm run test:file -- --keep src/body/spawnerCave22e.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { forgetCave, forgetCaveCues } from "./caves";
import { forgetCooking } from "./cook";
import { fightOnKnobs } from "./fightOn";
import { fleeAwayKnobs } from "./fleeAway";
import { heldCellKnobs } from "./heldCell";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { pillarPlanOf } from "./pillarUp";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { bunker, wallPlanOf } from "./reflexes";
import { forgetSpawners, keepSpawner, noteSpawner } from "./spawners";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { bunkerMiddleKnobs } from "./bunkerMiddle";
import { laySite, patchSite, readSite } from "./testing/siteFixture";
import { armed, summonArmed } from "./testing/spawnHand";

const ARMS = (process.env.CAVE22E_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.CAVE22E_REPS ?? 4);
const CASE_MS = Number(process.env.CAVE22E_MS ?? 30000);
/** The mobs on the bot before its reflexes take over (the run's zombies had been at it for 10 s: the model's mc.attack programs). */
const PRE_MS = Number(process.env.CAVE22E_PRE_MS ?? 1500);
const LOG = (process.env.CAVE22E_LOG ?? "off") === "on";
const CASES = (process.env.CAVE22E_CASES ?? "group,nook").split(",").map((s) => s.trim()).filter(Boolean);
const TAG = "cave22e";
/** 22e3: the arms of main's knobs with 22e3's off (`e3line`) and on (`e3fix`); the knob's default for the others. */
const E3_ARMS: ReadonlySet<string> = new Set(["e3line", "e3fix"]);
const BUNKER22E3_0 = bunkerMiddleKnobs.on;

const SITE = readSite("22e-z22e-cave");
const K = SITE.kept;
const AREA = `x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 24},dz=${K.z1 - K.z0 + 32}`;

/** Where the walk that lays the trail begins: on the cave's floor north of the passage, where the run's bot came from. */
const WALK_FROM = { x: 1054.5, y: -11, z: -81.5 };
/** The run's spot at the group's flight (93.42 min), on the passage's floor. */
const START = { x: 1052.7, y: -14, z: -74.2 };
/** Facing south (the run's F3: yaw 16.2, south). */
const START_YAW = 16;
const SPAWNER = { x: 1064, y: -8, z: -76 };
const ZOMBIES = [
  { x: 1053.5, y: -13, z: -74.5 },
  { x: 1052.5, y: -14, z: -75.8 },
  { x: 1052.5, y: -15, z: -72.6 }
];
/** The case `nook`: the run's spot at the dig-in (93.44 min), facing north, and its mobs (see the header). */
const NOOK_AT = { x: 1052.5, y: -13, z: -76.8 };
const NOOK_ZOMBIES = [
  { x: 1052.5, y: -14, z: -75.5 },
  { x: 1053.5, y: -13, z: -76.5 },
  { x: 1052.5, y: -14, z: -74.5 }
];
/** The group flight's dig-in (reflexes.ts digIntoWall), reached as caveDigIn19c.itest.ts reaches it. */
type DigIn22e = {
  takeOver(name: string, why: string, ms: number, react: (ctx: unknown) => Promise<string>): Promise<void>;
  digIntoWall(ctx: unknown, hits: number, headWords?: string, nookOnlyInSight?: boolean, onIfNot?: boolean, wallsHere?: boolean, flightOn?: boolean): Promise<string>;
};
/** 22e3's case `edge`: where the nook's plain flight ended (the first job's rep 2, 22e2's reps), 0.3 east of its cell's middle (CAVE22E_EDGE_OFF). */
const EDGE_AT = { x: 1037.5 + Number(process.env.CAVE22E_EDGE_OFF ?? 0.3), y: -11, z: -91.5 };
/** 22e3's case `edgerun`: where the run in begins (the cell east of the walls' cell, one lower), and where bunker begins on it. */
const EDGE_RUN_FROM = { x: 1038.5, y: -12, z: -91.5 };
const EDGE_RUN_AT = 0.3;
/** The run's one skeleton (its arrow at 93.41 min from (1051.1, -14.1, -71.7)). */
const SKELETONS = [{ x: 1051.5, y: -15, z: -71.5 }];

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let laid = false;
const r1 = (n: number): number => Math.round(n * 10) / 10;

function applyArm(arm: string): void {
  // `line`: the round's knobs off (heldCell.ts part one, fightOn.ts part two, fleeAway.ts the away rule); `fix`: on.
  const on = arm !== "line";
  fleeAwayKnobs.on = on;
  // `away`: the fix but the away rule's pick from inside them (fleeAway.ts insideThem) off: the rule as group2 measured it.
  fleeAwayKnobs.inside = on && arm !== "away";
  // 22e2 (docs/phases/22e2.md): `main` 22e's fix (main e8878e76) with the plain flight not under the rule (fleeAwayKnobs.plain off),
  // 22e2's line; `fix` with it.
  fleeAwayKnobs.plain = on && arm !== "main";
  heldCellKnobs.nookBlows = on;
  heldCellKnobs.noWallsHeld = on;
  heldCellKnobs.heldFirst = on;
  fightOnKnobs.on = on;
  // 22e3: `e3line` and `e3fix` the fix (main's knobs) with 22e3's off and on; every other arm the module's default.
  bunkerMiddleKnobs.on = E3_ARMS.has(arm) ? arm === "e3fix" : BUNKER22E3_0;
}

before(async () => {
  arena = await openArena("CaveBot22e");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  console.log(`CAVE22E difficulty: ${await arena.cmd("difficulty")}`);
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

/** The place as the death left it: laid once whole, then put back cell by cell; no mob or item in it. */
async function placeBack(): Promise<number[]> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:resistance 120 255 true");
  // Above the ground (the box's top is rock: an in-wall hurt there sets the head reflex off at the walk's start).
  await ow(`tp {bot} ${WALK_FROM.x} 300 ${WALK_FROM.z} 0 0`);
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

/** The run's kit at 93.42 (its observation there; the hotbar in the run's order), food `food`. */
async function kit(food: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  // The hotbar as the run's at 93.27: furnace, crafting_table, cobblestone 57, cobblestone 64, stone_pickaxe (19 uses),
  // melon_slice 6, iron_sword (214 uses), stone_pickaxe (128), stone_pickaxe (18).
  await h.give("furnace", 1);
  await eventually(() => bot.inventory.slots[36]?.name === "furnace", "slot 0", 8000);
  await h.give("crafting_table", 1);
  await h.give("cobblestone", 57);
  await eventually(() => bot.inventory.slots[38]?.name === "cobblestone", "slot 2", 8000);
  await arena.cmd("item replace entity {bot} hotbar.3 with minecraft:cobblestone 64");
  await arena.cmd(`item replace entity {bot} hotbar.4 with ${worn("stone_pickaxe", 19, 131)}`);
  await arena.cmd("item replace entity {bot} hotbar.5 with minecraft:melon_slice 6");
  await arena.cmd(`item replace entity {bot} hotbar.6 with ${worn("iron_sword", 214, 250)}`);
  await arena.cmd(`item replace entity {bot} hotbar.7 with ${worn("stone_pickaxe", 128, 131)}`);
  await arena.cmd(`item replace entity {bot} hotbar.8 with ${worn("stone_pickaxe", 18, 131)}`);
  await eventually(() => bot.inventory.slots[44]?.name === "stone_pickaxe", "the hotbar", 8000);
  await arena.cmd(`give {bot} ${worn("stone_sword", 58, 131)}`);
  await arena.cmd(`give {bot} ${worn("flint_and_steel", 64, 64)}`);
  await arena.cmd("give {bot} minecraft:shield 1");
  const rest: Array<[string, number]> = [
    ["cooked_beef", 28], ["oak_log", 15], ["raw_copper", 15], ["arrow", 9], ["bone", 5], ["cobbled_deepslate", 5], ["cooked_porkchop", 5],
    ["cooked_mutton", 4], ["flint", 4], ["string", 4], ["acacia_door", 3], ["raw_iron", 3], ["stick", 3], ["feather", 2], ["iron_ingot", 2],
    ["acacia_boat", 1], ["light_gray_wool", 1], ["oak_boat", 1], ["water_bucket", 1]
  ];
  for (const [item, n] of rest) await h.give(item, n);
  await arena.cmd(`item replace entity {bot} armor.head with ${worn("iron_helmet", 153, 165)}`);
  await arena.cmd(`item replace entity {bot} armor.chest with ${worn("iron_chestplate", 224, 240)}`);
  await arena.cmd(`item replace entity {bot} armor.legs with ${worn("iron_leggings", 209, 225)}`);
  await arena.cmd(`item replace entity {bot} armor.feet with ${worn("iron_boots", 179, 195)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 279, 336)}`);
  await eventually(() => bot.inventory.slots[5]?.name === "iron_helmet" && bot.inventory.slots[8]?.name === "iron_boots" && bot.inventory.slots[45]?.name === "shield", "the armour and the shield", 8000);
  if (bot.quickBarSlot === 6) bot.setQuickBarSlot(0);
  bot.setQuickBarSlot(6);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000).catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:hunger 20 255 true");
  await eventually(() => bot.food <= food, `food ${food}`, 30000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
}

/** Health brought down to `health` by magic. */
async function healthTo(health: number): Promise<void> {
  const bot = arena.bot;
  for (let attempt = 0; attempt < 3 && bot.health > health + 0.3; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.3, `health ${health}`, 3000).catch(() => undefined);
    if (bot.health > health + 0.5) await sleep(600);
  }
  if (bot.health > health + 0.5) throw new Error(`the health ${bot.health} not brought to ${health}`);
}

/** At the walk's start with the kit; the reflexes on, the walk down the passage to the case's spot lays the trail. */
async function walkIn(at: { x: number; y: number; z: number }, yaw: number): Promise<number> {
  const bot = arena.bot;
  await ow(`tp {bot} ${WALK_FROM.x} ${WALK_FROM.y} ${WALK_FROM.z} 180 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - WALK_FROM.x) < 0.1 && Math.abs(bot.entity.position.z - WALK_FROM.z) < 0.1, "at the walk's start", 10000);
  forgetCaution(bot);
  forgetCave(bot);
  forgetCaveCues(bot);
  forgetSpawners(bot);
  // 22e2 (docs/phases/22e2.md, part C; 22e's open question 9): nothing of an earlier rep's furnace (the cook reflex's loads), and
  // the dungeon's spawner left be until the case notes it as the run's body had (the review's group rep 2: the walk in seen it 12.9
  // off and break_spawner took the walk over; forgetSpawners alone does not stop a fresh sighting).
  forgetCooking(bot);
  keepSpawner(bot, SPAWNER);
  arena.body.reflexes.start();
  (arena.body.reflexes as unknown as { trail: unknown[] }).trail = [];
  const r = await arena.body.runProgram(`return await mc.goTo({ x: ${Math.floor(at.x)}, y: ${at.y}, z: ${Math.floor(at.z)} }, { range: 0, timeoutMs: 40000 });`, { timeoutMs: 45000 });
  if (r.status !== "ok") throw new Error(`the walk in: ${r.status} ${String((r.error as { message?: string } | undefined)?.message ?? "")}`);
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - at.x) < 0.1 && Math.abs(bot.entity.position.z - at.z) < 0.1, "at the start", 10000);
  return (arena.body.reflexes as unknown as { trail: unknown[] }).trail.length;
}

async function summon(kind: string, p: { x: number; y: number; z: number }, nbt = ""): Promise<void> {
  // bows1: a skeleton with its bow (spawnHand.ts summonArmed).
  const out = await summonArmed(ow, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} ${armed(kind, `{PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${TAG}"]${nbt ? `,${nbt}` : ""}}`)}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

interface Watch {
  t0: number;
  lines: string[];
  ticks: string[];
  minHealth: number;
  hits: number;
  /** Hurts with the shield up at the moment (its blow still came through: from the side or behind). */
  shieldHits: number;
  died: boolean;
  /** 22e3: each walls' end line (closed or how many sides), and the times the body went over its cell's edge in walls. */
  walls: string[];
  overEdge: number;
  stop(): void;
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const deaths0 = deaths;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?");
  const w: Watch = { t0, lines: [], ticks: [], minHealth: bot.health, hits: 0, shieldHits: 0, died: false, walls: [], overEdge: 0, stop: () => undefined };
  // 22e3: the walls' cell (bunker's plan line to its end line) and the body over its edge (off the middle by more than 0.2).
  let wallsCell: { x: number; y: number; z: number } | null = null;
  let over = false;
  let lastHurt = 0;
  const offOf = (c: { x: number; z: number }): number => (bot.entity ? Math.max(Math.abs(bot.entity.position.x - (c.x + 0.5)), Math.abs(bot.entity.position.z - (c.z + 0.5))) : 0);
  const offAt = (c: { x: number; z: number }): string => (bot.entity ? `(${(bot.entity.position.x - c.x - 0.5).toFixed(2)},${(bot.entity.position.z - c.z - 0.5).toFixed(2)})` : "?");
  const edgeTimer = setInterval(() => {
    if (!wallsCell || !bot.entity || bot.health <= 0) return;
    const off = offOf(wallsCell);
    if (!over && off > 0.2) {
      over = true;
      w.overEdge += 1;
      w.lines.push(`${at()} OVER the edge: off ${off.toFixed(2)} ${offAt(wallsCell)} ${bot.entity.onGround ? "on the ground" : "in the air"}${lastHurt ? `, hurt ${((Date.now() - lastHurt) / 1000).toFixed(1)} s ago` : ""}`);
    } else if (over && off <= 0.2) {
      over = false;
      w.lines.push(`${at()} BACK in its cell: off ${off.toFixed(2)} ${offAt(wallsCell)}`);
    }
  }, 50);
  let tick = 0;
  const onTick = (): void => {
    if (!LOG || tick++ % 2 !== 0 || Date.now() - t0 > 14000 || !bot.entity) return;
    const dig = (bot as unknown as { targetDigBlock?: { position: Vec3 } }).targetDigBlock;
    const near = Object.values(bot.entities).filter((e) => e !== bot.entity && e.position && e.name === "zombie" && e.position.distanceTo(bot.entity.position) < 4).map((e) => `z(${r1(e.position.x)},${r1(e.position.y)},${r1(e.position.z)})`);
    w.ticks.push(`${at()} ${where()} ${bot.entity.onGround ? "g" : "a"} ${bot.heldItem?.name ?? "-"}${bot.usingHeldItem ? " USE" : ""}${dig ? ` dig ${dig.position.x},${dig.position.y},${dig.position.z}` : ""} ${near.join(" ")}`);
  };
  bot.on("physicsTick", onTick);
  // The dig's own time at its start (mineflayer's dig reads digTime once, then waits that long), on the ground or not.
  const digTime = bot.digTime.bind(bot);
  bot.digTime = (block) => {
    const ms = digTime(block);
    if (LOG) w.lines.push(`${at()} digTime ${block?.name ?? "?"} at ${block?.position ?? "?"}: ${ms} ms, ${bot.entity?.onGround ? "on the ground" : "in the air"} at ${where()}`);
    return ms;
  };
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  let lastHealth = bot.health;
  const body = arena.body as unknown as { addEvent(name: string, detail: string): void };
  const addEvent = body.addEvent;
  body.addEvent = function (name: string, detail: string): void {
    w.lines.push(`${at()} event ${name}: ${detail.slice(0, 1500)}`);
    addEvent.call(this, name, detail);
  };
  const offs = [
    () => {
      body.addEvent = addEvent;
      bot.digTime = digTime;
    },
    on<{ name: string; why: string }>("reaction_start", (d) => {
      w.lines.push(`${at()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 200)}`);
      // 22e2 (the review's question: why no pillar at the nook's flight's end): the pillar's and the walls' plans where it stands.
      if (d.name === "fight_close" || d.name === "flee" || d.name === "break_off" || d.name === "pillar_up") {
        try {
          const pp = pillarPlanOf(bot);
          const wp = wallPlanOf(bot);
          w.lines.push(`${at()} plans: pillar ${pp.ok ? "ok" : "no"} (${pp.why.slice(0, 120)}; ${pp.dig.length} to dig over the head), walls ${wp.canClose ? "close" : "do not close"} (${wp.held} held; ${wp.why.slice(0, 120)})`);
        } catch (error) {
          w.lines.push(`${at()} plans: ${String(error).slice(0, 120)}`);
        }
      }
    }),
    on<{ name: string; outcome: string }>("reaction_end", (d) => void w.lines.push(`${at()} end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 900)}`)),
    on<string>("walls", (line) => {
      const l = String(line);
      w.lines.push(`${at()} walls: ${l.slice(0, 600)}`);
      // 22e3: bunker's plan line opens its walls (after its own step to the middle), its end line closes them.
      const plan = /^at \((-?\d+), (-?\d+), (-?\d+)\): plan: /.exec(l);
      if (plan) {
        wallsCell = { x: Number(plan[1]), y: Number(plan[2]), z: Number(plan[3]) };
        over = false;
        w.lines.push(`${at()} WALLS at the plan: off ${offOf(wallsCell).toFixed(2)} ${offAt(wallsCell)}`);
      } else if (/^at \(.*\): (walled in where it stood|walls on \d of 4 sides)/.test(l)) {
        w.walls.push(/walled in where it stood/.test(l) ? "closed" : (/walls on (\d) of 4 sides/.exec(l)?.[0] ?? "?"));
        wallsCell = null;
      }
    }),
    on<string>("pillar", (line) => void w.lines.push(`${at()} pillar: ${String(line).slice(0, 160)}`)),
    on<unknown>("flight_dead_end", (d) => void w.lines.push(`${at()} flight_dead_end ${JSON.stringify(d).slice(0, 300)}`)),
    on<string>("flight_inside", (d) => void w.lines.push(`${at()} flight_inside (the line's pick from among them): ${String(d).slice(0, 200)} at ${where()}`)),
    on<string>("flight_away", (d) => void w.lines.push(`${at()} flight_away: ${String(d).slice(0, 200)} at ${where()}`)),
    on<unknown>("flight_plan", (d) => void w.lines.push(`${at()} flight_plan ${JSON.stringify(d).slice(0, 300)} at ${where()}`)),
    on<unknown>("health", () => {
      if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
      if (bot.health < lastHealth - 0.01) {
        lastHurt = Date.now();
        w.hits += 1;
        if (bot.usingHeldItem) w.shieldHits += 1;
        w.lines.push(`${at()} hurt ${r1(lastHealth)} to ${r1(bot.health)} at ${where()}${bot.usingHeldItem ? " (shield up)" : ""}`);
      }
      lastHealth = bot.health;
    })
  ];
  w.stop = () => {
    for (const off of offs) off();
    clearInterval(edgeTimer);
    bot.removeListener("physicsTick", onTick);
    w.died = deaths > deaths0;
  };
  return w;
}

function result(name: string, arm: string, rep: number, w: Watch, extra: Record<string, unknown>): void {
  const bot = arena.bot;
  if (bot.entity) {
    const near = Object.values(bot.entities).filter((e) => e !== bot.entity && e.position && e.position.distanceTo(bot.entity.position) < 6).map((e) => `${e.name} (${e.position.x.toFixed(1)},${e.position.y.toFixed(1)},${e.position.z.toFixed(1)})`);
    w.lines.push(`end: the bot at (${bot.entity.position.x.toFixed(2)},${bot.entity.position.y.toFixed(2)},${bot.entity.position.z.toFixed(2)}), near: ${near.join(", ")}`);
  }
  const ends = w.lines.filter((l) => / end \w+ /.test(l) || / walls: /.test(l)).join(" ");
  const way = / walls: dig in at [^;]*: in a nook at/.test(ends) ? "dug in" : /walled in|walls: .*placed/.test(ends) ? "walls" : /up a pillar of \d/.test(ends) ? "pillar" : /ran \d+ blocks/.test(ends) ? "ran" : "?";
  const data = { died: w.died, minHealth: r1(w.minHealth), hits: w.hits, shieldHits: w.shieldHits, way, walls: w.walls, overEdge: w.overEdge, bunkerMiddle: bunkerMiddleKnobs.on, health: w.died ? 0 : r1(bot.health), end: bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?", ...extra, lines: w.lines, ...(LOG ? { ticks: w.ticks } : {}) };
  console.log(`MEASURE ${TAG} ${arm} ${name} ${rep} ${JSON.stringify(data)}`);
}

async function groupCase(name: string, arm: string, rep: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  applyArm(arm);
  // The run's night (388 s to the day).
  await arena.cmd("time set 16240");
  await placeBack();
  await ow(`tp {bot} ${WALK_FROM.x} ${WALK_FROM.y} ${WALK_FROM.z} 180 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - WALK_FROM.x) < 0.1, "at the walk's start", 10000);
  await kit(16);
  const trail = await walkIn(START, START_YAW);
  await healthTo(10.7);
  await arena.cmd("effect clear {bot}");
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  // The mobs at the bot first with the reflexes held (the run's had been at it for 10 s), the bot unhurt meanwhile; then the
  // reflexes on with the trail of the walk in kept.
  const reflexes = arena.body.reflexes as unknown as { trail: unknown[] };
  const trailOf = reflexes.trail.slice();
  if (PRE_MS > 0) {
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    await arena.cmd("effect give {bot} minecraft:resistance 30 255 true");
  }
  // The watch from before the mobs (a reaction may start while the last is summoned).
  const w = watch();
  for (const z of ZOMBIES) await summon("zombie", z, "IsBaby:0b");
  for (const s of SKELETONS) await summon("skeleton", s);
  if (PRE_MS > 0) {
    await sleep(PRE_MS);
    await arena.cmd("effect clear {bot} minecraft:resistance");
    arena.body.reflexes.start();
    reflexes.trail = trailOf;
    w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s the reflexes on (the mobs ${PRE_MS} ms at the bot before)`);
  }
  // The run's body had seen the dungeon's spawner (its "reflex spawner" line at 93.13 min, a zombie spawner 9 blocks off): noted
  // once the group is about (before it, the spawner's own reflex would take the bot to it).
  // 22e2: the walk in's keep dropped first (forgetSpawners), then noted as the run's body had it.
  forgetSpawners(bot);
  noteSpawner(bot, { ...SPAWNER, kind: "zombie", since: Date.now() });
  try {
    while (Date.now() - w.t0 < CASE_MS && bot.health > 0) await sleep(100);
  } finally {
    arena.body.interrupt("the case's end");
    await quiet();
    await sleep(800);
    w.stop();
    result(name, arm, rep, w, { trail });
    await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
    if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  }
}

/** The case `nook` (see the header): the place and the mobs, the reflexes on and at once the group flight's dig-in. */
async function nookCase(arm: string, rep: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  applyArm(arm);
  await arena.cmd("time set 16240");
  await placeBack();
  await ow(`tp {bot} ${WALK_FROM.x} ${WALK_FROM.y} ${WALK_FROM.z} 180 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - WALK_FROM.x) < 0.1, "at the walk's start", 10000);
  await kit(16);
  const trail = await walkIn(NOOK_AT, 180);
  await healthTo(9.6);
  await arena.cmd("effect clear {bot}");
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  const reflexes = arena.body.reflexes as unknown as { trail: unknown[] };
  const trailOf = reflexes.trail.slice();
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.cmd("effect give {bot} minecraft:resistance 30 255 true");
  const w = watch();
  for (const z of NOOK_ZOMBIES) await summon("zombie", z, "IsBaby:0b");
  for (const s of SKELETONS) await summon("skeleton", s);
  await eventually(() => Object.values(bot.entities).filter((e) => e.name === "zombie" && !!e.position && !!bot.entity && e.position.distanceTo(bot.entity.position) < 2.5).length >= 2, "two zombies at hand", 5000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  // 22e2: the walk in's keep dropped first (forgetSpawners), then noted as the run's body had it.
  forgetSpawners(bot);
  noteSpawner(bot, { ...SPAWNER, kind: "zombie", since: Date.now() });
  // The reflexes and the dig-in in one turn (no tick between), the flight's words and flags as the group's flight passes them.
  arena.body.reflexes.start();
  reflexes.trail = trailOf;
  const r = arena.body.reflexes as unknown as DigIn22e;
  w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s the reflexes on and the group flight's dig-in at once`);
  void r.takeOver("flee_group", "22e drill: the group flight's dig-in at once", 90000, (ctx) => r.digIntoWall(ctx, 2, "hit 2 times on the group's flight, a mob that strikes at hand, below ground", false, false, true, true));
  try {
    while (Date.now() - w.t0 < CASE_MS && bot.health > 0) await sleep(100);
  } finally {
    arena.body.interrupt("the case's end");
    await quiet();
    await sleep(800);
    w.stop();
    result("nook", arm, rep, w, { trail });
    await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
    if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  }
}

/** 22e3's case `edge` (see the header): bunker alone, the bot standing 0.3 off its cell's middle, no mob. */
async function edgeCase(arm: string, rep: number, run = false): Promise<void> {
  const bot = arena.bot;
  await quiet();
  applyArm(arm);
  await arena.cmd("time set 16240");
  await placeBack();
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  const from = run ? EDGE_RUN_FROM : EDGE_AT;
  await ow(`tp {bot} ${from.x} ${from.y} ${from.z} 90 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - from.x) < 0.02 && Math.abs(bot.entity.position.z - from.z) < 0.02, "at the edge's spot", 10000);
  await kit(16);
  await healthTo(9.6);
  await arena.cmd("effect clear {bot}");
  await sleep(300);
  const w = watch();
  const r = arena.body.reflexes as unknown as DigIn22e;
  if (run) {
    // Sprinting west up the step into the walls' cell; bunker on the tick the feet are in it within EDGE_RUN_AT of the middle.
    await bot.lookAt(new Vec3(1030, bot.entity.position.y + 1.62, from.z), true);
    const inCell = (): boolean => {
      const p = bot.entity.position;
      return Math.floor(p.x) === 1037 && Math.floor(p.y + 0.01) === -11 && Math.floor(p.z) === -92 && p.x <= 1037.5 + EDGE_RUN_AT;
    };
    const there = new Promise<boolean>((resolve) => {
      const until = Date.now() + 3000;
      const onTick = (): void => {
        if (inCell() || Date.now() > until) {
          bot.removeListener("physicsTick", onTick);
          resolve(inCell());
        }
      };
      bot.on("physicsTick", onTick);
    });
    bot.setControlState("sprint", true);
    bot.setControlState("forward", true);
    bot.setControlState("jump", true);
    const got = await there;
    const v = bot.entity.velocity;
    w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s the run in ${got ? "in the walls' cell" : "NOT in the walls' cell"} at (${bot.entity.position.x.toFixed(2)}, ${bot.entity.position.y.toFixed(2)}, ${bot.entity.position.z.toFixed(2)}), moving (${v.x.toFixed(2)}, ${v.y.toFixed(2)}, ${v.z.toFixed(2)}) a tick`);
  }
  w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s bunker at once from (${bot.entity.position.x.toFixed(2)}, ${bot.entity.position.z.toFixed(2)})`);
  void r.takeOver("flee", "22e3 drill: the walls where it stands", 60000, (ctx) => bunker(ctx as never, { wallsFirst: true }));
  try {
    while (Date.now() - w.t0 < CASE_MS && bot.health > 0 && w.walls.length === 0) await sleep(100);
    await sleep(500);
  } finally {
    arena.body.interrupt("the case's end");
    await quiet();
    await sleep(800);
    w.stop();
    result(run ? "edgerun" : "edge", arm, rep, w, {});
    if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  }
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const name of CASES) {
    for (const arm of ARMS) {
      if (name === "group") {
        test(`group ${arm} ${rep}: z22e's passage by the zombie dungeon, three zombies and two skeletons, health 10.7, full iron`, { timeout: 300_000 }, async () => {
          await groupCase("group", arm, rep);
        });
      } else if (name === "edge") {
        test(`edge ${arm} ${rep}: bunker alone 0.3 off its cell's middle where the nook's flight ended, no mob (22e3)`, { timeout: 300_000 }, async () => {
          await edgeCase(arm, rep);
        });
      } else if (name === "edgerun") {
        test(`edgerun ${arm} ${rep}: bunker begun on the run in, up the step into its cell where the nook's flight ended, no mob (22e3)`, { timeout: 300_000 }, async () => {
          await edgeCase(arm, rep, true);
        });
      } else if (name === "nook") {
        test(`nook ${arm} ${rep}: z22e's dig-in on the group's flight, three zombies and a skeleton, health 9.6, full iron`, { timeout: 300_000 }, async () => {
          await nookCase(arm, rep);
        });
      }
    }
  }
}
