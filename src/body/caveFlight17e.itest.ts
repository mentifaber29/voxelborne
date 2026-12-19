// Round 17e on the server (docs/phases/17e.md): z17d-s5's death (the line f6d87da5, server 5, 52.9 min, "slain by Zombie" at
// (-7888, 45, 13579)) set up as it happened, at its own place: the fixture 17e-z17d-s5-stair (read offline from a copy of the
// death world's region file, saved after the death) laid at its own coordinates in the test server's overworld (the same seed:
// the cave round the box is the one the seed makes). The model's two mc.digDown stairs: the first south from the surface at
// (-7887, 63, 13555) down to its foot at (-7887, 50, 13578), whose next step opened the cave at (-7887, 50, 13579) (5732 free
// cells); the second north from the stairs' junction (-7887, 56, 13563) to (-7887, 49, 13556), the aquifer beside. The program
// at the end (the model's mc.digDown(42, { direction: "north" })) had the bot on a ledge inside the cave's mouth,
// (-7890.2, 48, 13580.5), when the low-health flight began ("health 3/20 with zombie 6 blocks away"): the zombie below in the
// cave at (-7885.2, 45, 13579.2), a spider 10 off up the cave at (-7885.7, 57.1, 13580.7). The flight's way back (its retreat
// along the trail, the bot's usual walking rules: no mob at hand) towered one cobblestone on the ledge ((-7891, 48, 13580): the
// only block it placed, the death world's), ran east on the stone (-7890, 48, 13579) at y 49 for the plugin's jump over the hole
// at x -7889 up onto the red sandstone (-7888, 49, 13579) and on to the stair's foot; the guard vetoed the jump ("would fall
// 5.3 to its death", one tick after the run-up had carried the box past the stone's rim) and let go with sneak: the body,
// past the rim already, fell 4 onto the cave's floor at y 45, onto the zombie (3 to 0.5, then the fall's 1).
// The fixture's tower block is taken out (BEFORE): the place as the flight met it.
//
// The run's kit then (the observation at the flight's start): no armour, the stone sword (70 of 131), the stone pickaxe (27 of
// 131), a wooden pickaxe and sword, 122 cobblestone and the terracotta, sand and gravel it dug, no food; health 3, food 5;
// night (16300), vanilla perception, easy, spawning off.
// Cases (CAVE17E, a comma list; CAVE17E_REPS the reps of each arm; CAVE17E_ARMS "line,fix", alternating rep by rep):
//   flight  the flight's moment: the bot on the ledge (-7890.2, 48, 13580.5) facing east, its trail (the second stair down
//           and back, the first stair down to its foot, the cave mouth to the ledge), the zombie where it stood (live), the
//           spider where it was (held still: NoAI); the reflexes on, no program. 25 s.
//   notrail the same moment with no way back known (the reflexes' trail empty, as right after their start): the open flight
//           (the cave lock's case: on the line it ran through the cave). 25 s.
//   clutch, clutch0  a flight's walk down a drop of 4 (the owner's exception: the clutch drop, 10j, its block placed in the
//           fall): the death place with the tower block, the bot on the stone (-7889.7, 49, 13579.5) at the hole's rim, the
//           flight's reaction named (setReacting "flee", no reflexes, no mob), its walk (nav.ts runGoal, the bot's own walking
//           rules) to the cave's floor in the hole (-7889, 45, 13579), range 1; `clutch` with the run's 122 cobblestone and the
//           rest of its blocks, `clutch0` with no block at all (the sword, the pickaxes). 12 s. Measured: the fall, the
//           health it cost, the clutch's report, how the walk ended.
// One MEASURE line a rep: died, the lowest health, the falls of 4 or more (from, to), the seconds in the open cave (8u's test
// on the fixture's cells) and the deepest y, the reactions with their outcomes, the guard's lines, the end.
// CAVE17E_PILLAR=on the held flight's pillar first (caveFlight.ts caveFlightKnobs.pillar, off by default).
// Round 17e2 (docs/phases/17e2.md): the arms `line` (17e's switches off), `fix` (on, the held flight's pillar first: 17e2's
// default, the owner's word), `stand` (on, the pillar off: 17e's stand alone). The case `noblocks`: notrail with no block a pillar
// takes and no weapon (cobblestone, andesite, diorite, the swords, planks, logs and the stick taken out: no pillar, no sword made),
// the stand with the hand. Each MEASURE line says the blows taken (`hits`) and which way the flight took (`way`).
// 17e2, two fixes of the setup: the bot no longer dies in it (the drop onto the box as it is laid: resistance for it), and the
// held slot is sent whatever the client thinks it holds. 17e's runs died in every setup, and after a respawn the server holds slot
// 0 while mineflayer keeps its slot: the kit's crafting table (its first slot) went under the feet as the pillar's first block,
// and the second jump's click on the table's top opened it (17e's "second step refused 4 of 4").
// CAVE17E_LOG a file for the tick log (position, ground, the intended and the real keys) of the first 6 s of each rep.
//   npx tsx tools/coordinator/lockrun.ts 7 "17e flight" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/caveFlight17e.itest.ts
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { caveCellTest, inCaveAt } from "./bareCave";
import { caveFlightKnobs } from "./caveFlight";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { forgetCave, forgetCaveCues } from "./caves";
import { lavaGuardKnobs, lavaGuardOf } from "./lavaGuard";
import { goals } from "mineflayer-pathfinder";
import { runGoal, stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, siteLookup } from "./testing/siteFixture";
import { withCells } from "./testing/stair16o";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.CAVE17E ?? "flight").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.CAVE17E_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.CAVE17E_REPS ?? 4);
const LOG = process.env.CAVE17E_LOG ?? "";
const TAG = "cave17e";

/** The place as the flight met it: the death's fixture with the flight's one tower block out. */
const SITE17E = "17e-z17d-s5-stair";
const TOWER_BLOCK = { x: -7891, y: 48, z: 13580 };
const DEATH = readSite(SITE17E);
const BEFORE: SiteFixture = withCells(DEATH, [{ ...TOWER_BLOCK, state: "minecraft:air" }]);
const K = DEATH.kept;
const AREA = `x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 24},dz=${K.z1 - K.z0 + 32}`;

const look = siteLookup(BEFORE);
const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => look(new Vec3(x, y, z));
const isCave = caveCellTest(lookup);
const inCave = (p: { x: number; y: number; z: number }): boolean => inCaveAt(isCave, lookup, p.x, p.y, p.z);

/** Where the flight began (the observation at the program's cut), facing east (F3 yaw -94.2). */
const LEDGE = { x: -7890.2, y: 48, z: 13580.5 };
const LEDGE_YAW = -94.2;
const ZOMBIE_AT = { x: -7885.2, y: 45, z: 13579.2 };
const SPIDER_AT = { x: -7885.7, y: 57.1, z: 13580.7 };

/** The trail at the flight's start, oldest first: the second stair down north and back up, the first stair down, the cave mouth. */
function trailPoints(): Array<{ x: number; y: number; z: number }> {
  const X = -7886.5;
  const out: Array<{ x: number; y: number; z: number }> = [];
  const second: Array<[number, number]> = [[56, 13563.5], [55, 13562.5], [54, 13561.5], [53, 13560.5], [52, 13559.5], [51, 13558.5], [50, 13557.5], [49, 13556.5]];
  for (const [y, z] of second) out.push({ x: X, y, z });
  for (const [y, z] of second.slice(0, -1).reverse()) out.push({ x: X, y, z });
  const first: Array<[number, number]> = [[55, 13564.5], [54, 13565.5], [53, 13566.5], [52, 13567.5], [51, 13568.5], [50, 13569.5], [49, 13570.5], [49, 13571.5], [50, 13572.5], [50, 13573.5], [50, 13574.5], [50, 13575.5], [50, 13576.5], [50, 13577.5], [50, 13578.5]];
  for (const [y, z] of first) out.push({ x: X, y, z });
  out.push({ x: -7887.5, y: 50, z: 13579.5 }, { x: -7888.5, y: 50, z: 13579.5 }, { x: -7890.5, y: 49, z: 13579.5 }, { ...LEDGE });
  return out;
}

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let laid = false;
const r1 = (n: number): number => Math.round(n * 10) / 10;

/** The arm's knobs: "line" the round's switches off, "fix" on; 17e2: "fix" with the pillar first, "stand" without it. */
function applyArm(arm: string): void {
  const on = arm !== "line";
  lavaGuardKnobs.flightHurting = on;
  caveFlightKnobs.lock = on;
  caveFlightKnobs.stand = on;
  caveFlightKnobs.pillar = arm === "fix";
}

before(async () => {
  arena = await openArena("CaveBot17e");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  console.log(`CAVE17E difficulty: ${await arena.cmd("difficulty")}`);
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

/** The place as `site` has it: laid once whole, then put back cell by cell; no mob or item in it. */
async function placeBack(site: SiteFixture): Promise<number[]> {
  const bot = arena.bot;
  // 17e2: no death by the drop onto the box (a respawn leaves the server's held slot at 0, mineflayer's where it was).
  await arena.cmd("effect give {bot} minecraft:resistance 120 255 true");
  await ow(`tp {bot} -7886.5 ${K.y1 + 25} 13560.5 0 0`);
  await eventually(() => bot.game?.dimension?.includes("overworld") === true && bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 120000);
  if (!laid) {
    await laySite(ow, site);
    laid = true;
    await sleep(2500);
  }
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  const patched = await patchSite(ow, site, (p) => bot.blockAt(p));
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  return patched;
}

function worn(item: string, left: number, max: number): string {
  return `minecraft:${item}[minecraft:damage=${max - left}]`;
}

/** The run's kit at the flight's start (no armour, no food), the bot at `at` facing `yaw`, health `health`, food `food`. */
/** 17e2: what the `noblocks` case takes out of the kit: every block a pillar takes, the swords, and what makes a sword. */
const NO_BLOCKS_OUT = ["cobblestone", "andesite", "diorite", "stone_sword", "wooden_sword", "oak_planks", "oak_log", "stick"];

async function atStart(at: { x: number; y: number; z: number }, yaw: number, health: number, food: number, without: readonly string[] = []): Promise<void> {
  const bot = arena.bot;
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - at.x) < 0.1 && Math.abs(bot.entity.position.z - at.z) < 0.1, "at the start", 10000);
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  // The hotbar as the run's (its hotbar row): the table, the sword, the doors, andesite, rabbit hide, cobblestone, the
  // pickaxe, cobblestone, the wooden sword.
  await h.give("crafting_table", 1);
  await arena.cmd(`give {bot} ${worn("stone_sword", 70, 131)}`);
  await h.give("oak_door", 2);
  await h.give("andesite", 11);
  await h.give("rabbit_hide", 2);
  await h.give("cobblestone", 58);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 27, 131)}`);
  await h.give("cobblestone", 64);
  await arena.cmd(`give {bot} ${worn("wooden_sword", 9, 59)}`);
  const rest: Array<[string, number]> = [
    ["terracotta", 54], ["sand", 53], ["sandstone", 44], ["orange_terracotta", 27], ["gravel", 21], ["light_gray_terracotta", 17], ["oak_planks", 13],
    ["red_sand", 9], ["diorite", 8], ["white_terracotta", 8], ["oak_log", 6], ["brown_terracotta", 4], ["flint", 3], ["yellow_terracotta", 3], ["coal", 2],
    ["rabbit_foot", 2], ["bow", 1], ["red_terracotta", 1], ["stick", 1]
  ];
  for (const [item, n] of rest) await h.give(item, n);
  await arena.cmd(`give {bot} ${worn("wooden_pickaxe", 36, 59)}`);
  await eventually(() => bot.inventory.items().some((i) => i.name === "wooden_pickaxe"), "the kit", 8000);
  for (const item of without) await arena.cmd(`clear {bot} minecraft:${item}`);
  if (without.length > 0) await eventually(() => !bot.inventory.items().some((i) => without.includes(i.name)), "the kit without them", 8000);
  // Holding cobblestone (the run's: its hotbar slot 5).
  // 17e2: the slot sent whatever the client thinks it holds (setQuickBarSlot sends nothing for the slot it has).
  if (bot.quickBarSlot === 5) bot.setQuickBarSlot(4);
  bot.setQuickBarSlot(5);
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
    if (bot.health > health + 0.3) await sleep(600);
  }
  if (bot.health > health + 0.5) throw new Error(`the health ${bot.health} not brought to ${health}`);
  forgetCaution(bot);
  forgetCave(bot);
  forgetCaveCues(bot);
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - at.x) < 0.1, "back at the start", 5000);
  await sleep(300);
}

async function summon(kind: string, p: { x: number; y: number; z: number }, nbt = ""): Promise<void> {
  const out = await summonArmed(ow, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${TAG}"]${nbt ? `,${nbt}` : ""}}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

interface Watch {
  t0: number;
  lines: string[];
  falls: string[];
  minHealth: number;
  /** 17e2: the blows taken (each fall of the health). */
  hits: number;
  caveS: number;
  deepest: number;
  died: boolean;
  log: string[];
  stop(): void;
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const deaths0 = deaths;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?");
  const w: Watch = { t0, lines: [], falls: [], minHealth: bot.health, hits: 0, caveS: 0, deepest: bot.entity.position.y, died: false, log: [], stop: () => undefined };
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  let lastHealth = bot.health;
  const offs = [
    on<{ name: string; why: string }>("reaction_start", (d) => void w.lines.push(`${at()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 160)}`)),
    on<{ name: string; outcome: string }>("reaction_end", (d) => void w.lines.push(`${at()} end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 600)}`)),
    on<string>("lava_guard", (line) => void w.lines.push(`${at()} guard: ${String(line).slice(0, 220)}`)),
    on<string>("cave_explore", (line) => void w.lines.push(`${at()} cave: ${String(line).slice(0, 200)}`)),
    on<string>("pillar", (line) => void w.lines.push(`${at()} pillar: ${String(line).slice(0, 160)}`)),
    on<{ cells: number; refuge: { x: number; y: number; z: number } | null }>("flight_plan", (d) => void w.lines.push(`${at()} flight_plan from ${where()}: ${d.cells} cells, refuge ${d.refuge ? `${d.refuge.x},${d.refuge.y},${d.refuge.z}` : "none"}`)),
    on<unknown>("health", () => {
      if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
      if (bot.health < lastHealth - 0.01) {
        w.hits += 1;
        w.lines.push(`${at()} hurt ${r1(lastHealth)} to ${r1(bot.health)} at ${where()}`);
      }
      lastHealth = bot.health;
    })
  ];
  // Falls by the body's own ticks: the last ground (or water) y, and the landing.
  let ground: Vec3 | null = bot.entity.onGround ? bot.entity.position.clone() : null;
  const guard = lavaGuardOf(bot);
  const keys = (k: Record<string, boolean> | undefined): string => (k ? ["forward", "back", "left", "right", "jump", "sprint", "sneak"].filter((c) => k[c]).map((c) => c[0] + (c === "sprint" ? "p" : c === "sneak" ? "n" : "")).join("") : "?");
  const onTick = (): void => {
    const e = bot.entity as typeof bot.entity & { isInWater?: boolean };
    if (!e?.position || bot.health <= 0) return;
    const p = e.position;
    if (inCave(p)) w.caveS += 0.05;
    w.deepest = Math.min(w.deepest, p.y);
    if (Date.now() - t0 < 6000 && w.log.length < 200) w.log.push(`${at()} ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)} ${e.onGround ? "g" : "a"} v${e.velocity.x.toFixed(3)},${e.velocity.y.toFixed(3)},${e.velocity.z.toFixed(3)} yaw${e.yaw.toFixed(3)} i:${keys(guard?.intended())} r:${keys(guard?.real())}${guard?.blocking() ? " STOP" : ""}`);
    if (e.onGround || e.isInWater) {
      if (ground && ground.y - p.y >= 3.5) w.falls.push(`${r1(ground.y - p.y)} from (${r1(ground.x)},${r1(ground.y)},${r1(ground.z)}) to ${where()} at ${at()}`);
      ground = p.clone();
    }
  };
  bot.on("physicsTick", onTick);
  w.stop = () => {
    for (const off of offs) off();
    bot.removeListener("physicsTick", onTick);
    w.died = deaths > deaths0;
    w.caveS = r1(w.caveS);
    w.deepest = r1(w.deepest);
  };
  return w;
}

function result(arm: string, name: string, rep: number, w: Watch, extra: Record<string, unknown> = {}): void {
  const bot = arena.bot;
  // 17e2: which way the flight took, from the reactions' words.
  const ends = w.lines.filter((l) => / end (flee|flee_group|break_off) /.test(l)).join(" ");
  const way = /up a pillar of \d/.test(ends) ? "pillar" : /fought at hand/.test(ends) ? "stand, fought" : /the stand where it is/.test(ends) ? "stand" : /climbed \d+ of \d+/.test(ends) ? "pillar failed" : /ran \d+ blocks|went \d+ blocks back|the way it came/.test(ends) ? "ran" : /held/.test(ends) ? "held" : w.lines.some((l) => /flight_plan .*refuge none/.test(l)) ? "held, in the stand at the end" : "?";
  const data = { died: w.died, minHealth: r1(w.minHealth), hits: w.hits, way, falls: w.falls, caveS: w.caveS, deepest: w.deepest, end: bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?", ...extra, lines: w.lines };
  console.log(`MEASURE ${TAG} ${arm} ${name} ${rep} ${JSON.stringify(data)}`);
  if (LOG) fs.appendFileSync(LOG, `--- ${arm} ${name} ${rep}\n${w.log.join("\n")}\n`);
}

async function endCase(w: Watch): Promise<void> {
  arena.body.interrupt("the case's end");
  await quiet();
  await sleep(800);
  w.stop();
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
}

async function flightCase(arm: string, rep: number, name = "flight", withTrail = true, without: readonly string[] = []): Promise<void> {
  const bot = arena.bot;
  await quiet();
  applyArm(arm);
  await arena.cmd("time set 16300");
  await placeBack(BEFORE);
  await atStart(LEDGE, LEDGE_YAW, 3, 5, without);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  arena.body.reflexes.start();
  // The trail as the run had it (the reflexes' start forgets the one before).
  const now = Date.now();
  const points = withTrail ? trailPoints() : [];
  (arena.body.reflexes as unknown as { trail: Array<{ x: number; y: number; z: number; t: number; air: boolean }> }).trail = points.map((p, i) => ({ ...p, t: now - (points.length - i) * 1000, air: true }));
  await summon("spider", SPIDER_AT, "NoAI:1b");
  await summon("zombie", ZOMBIE_AT, "IsBaby:0b");
  const w = watch();
  try {
    while (Date.now() - w.t0 < 25000 && bot.health > 0) await sleep(100);
  } finally {
    await endCase(w);
  }
  result(arm, name, rep, w);
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const arm of ARMS) {
    test(`notrail ${arm} ${rep}: the same moment with no way back known (the reflexes' trail empty): the open flight, not into the cave`, { skip: !ONLY.includes("notrail"), timeout: 300_000 }, async () => {
      await flightCase(arm, rep, "notrail", false);
    });
  }
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const arm of ARMS) {
    test(`noblocks ${arm} ${rep}: 17e2: notrail with no block for a pillar and no weapon: held out of the cave, the stand with the hand`, { skip: !ONLY.includes("noblocks"), timeout: 300_000 }, async () => {
      await flightCase(arm, rep, "noblocks", false, NO_BLOCKS_OUT);
    });
  }
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const arm of ARMS) {
    test(`flight ${arm} ${rep}: z17d-s5's low-health flight from the cave mouth's ledge, a zombie below: not into the cave, not dead`, { skip: !ONLY.includes("flight"), timeout: 300_000 }, async () => {
      await flightCase(arm, rep);
    });
  }
}

/** The stone at the hole's rim (feet 49), the hole's floor (feet 45) the walk goes to. */
const RIM = { x: -7889.7, y: 49, z: 13579.5 };
const HOLE_FLOOR = { x: -7889, y: 45, z: 13579 };

async function clutchCase(arm: string, rep: number, blocks: boolean): Promise<void> {
  const bot = arena.bot;
  await quiet();
  applyArm(arm);
  await placeBack(DEATH);
  await atStart(RIM, -90, 3, 5);
  if (!blocks) {
    // Nothing to place: the tools only.
    await arena.cmd("clear {bot}");
    await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
    await arena.cmd(`give {bot} ${worn("stone_sword", 70, 131)}`);
    await arena.cmd(`give {bot} ${worn("stone_pickaxe", 27, 131)}`);
    await arena.cmd(`give {bot} ${worn("wooden_pickaxe", 36, 59)}`);
    await eventually(() => bot.inventory.items().length === 3, "the tools", 8000);
    stopNavigation(bot);
    bot.clearControlStates();
    await ow(`tp {bot} ${RIM.x} ${RIM.y} ${RIM.z} -90 0`);
    await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - RIM.x) < 0.1 && Math.abs(bot.entity.position.y - RIM.y) < 0.1, "on the rim", 8000);
    await sleep(500);
  }
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  const health0 = bot.health;
  const scaffold = (bot.pathfinder.movements as unknown as { countScaffoldingItems(): number }).countScaffoldingItems();
  const clutchLines: string[] = [];
  const onClutch = (line: string): void => void clutchLines.push(String(line).slice(0, 220));
  bot.on("clutch_drop" as never, onClutch as never);
  const w = watch();
  setReacting(bot, "flee");
  let walked = "ok";
  try {
    await runGoal(arena.body.context(), new goals.GoalNear(HOLE_FLOOR.x, HOLE_FLOOR.y, HOLE_FLOOR.z, 1), 12000, "flee to the hole's floor").catch((e: unknown) => {
      walked = String(e instanceof Error ? e.message : e).slice(0, 220);
    });
    await sleep(1500);
  } finally {
    setReacting(bot, null);
    bot.removeListener("clutch_drop" as never, onClutch as never);
    await endCase(w);
  }
  result(arm, blocks ? "clutch" : "clutch0", rep, w, { walked, scaffold, cost: r1(health0 - Math.max(0, w.minHealth)), clutch: clutchLines });
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const arm of ARMS) {
    test(`clutch ${arm} ${rep}: a flight's walk down the hole's 4 with blocks carried: the clutch drop, its block in the fall (the owner's exception)`, { skip: !ONLY.includes("clutch"), timeout: 300_000 }, async () => {
      await clutchCase(arm, rep, true);
    });
    test(`clutch0 ${arm} ${rep}: a flight's walk down the hole's 4 with no block carried: no drop of 4`, { skip: !ONLY.includes("clutch0"), timeout: 300_000 }, async () => {
      await clutchCase(arm, rep, false);
    });
  }
}
