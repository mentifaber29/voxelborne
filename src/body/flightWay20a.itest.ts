// Round 20a on the server (docs/phases/20a.md): z20e-s6's death (main 58b554ce, server 6, 103.7 min, "slain by Zombie" at
// (-13905, -35, 9975)) set up as it happened, at its own place: the fixture 20a-z20e-s6-cave (read offline from a copy of the
// death world's region file; the live world of server 6 is the same run's world, its region file byte for byte the copy's) laid
// at its own coordinates. The big cave north of the bot (z 9945 to 9965, the zombie dungeon's room to its north-east) and the
// passage the group's flight took south out of it along x -13909 to -13904 to (-13907, -38, 9970), which goes on south-east up a
// climbing crawl to a dead end at (-13894, -31, 9983): the way on from the bot's spot is that crawl, the way back is the big cave
// the zombies came out of.
// The case `stand` is the moment of the first low-health flight at 103.485 min ("health 11/20 with zombie 2.9 blocks away"):
// the bot at (-13907.2, -38, 9969.9), health 11, food 18, the run's kit (full iron at the run's wear, the shield in the off hand,
// the iron sword held, three stone pickaxes and the iron one at 4 uses, 86 cobblestone and 46 cobbled deepslate, 30 meals; the
// hotbar as the run's); its trail the walk from the big cave down the passage (the run's flight came that way); six zombies and
// the skeleton where the observation at 103.494 had them: zombies 2.1, 3, 4.6, 5.2, 6.8 and 13.9 off north, the skeleton 4.6 off
// north (live: it shot the bot there). The case `crowd` is the moment of the last group's flight at 103.573 ("5 zombie (nearest
// 2), 1 skeleton (nearest 9.9); ...; a crowd: 3 plain mobs at hand"), after the fight where it stood: the bot at (-13907.7, -37,
// 9972.6), health 8, five zombies 2 to 5 off north (the run's observation does not have them there: as near as its hurts and the
// group read put them), the skeleton 9.9 off north. Day, vanilla perception, easy, spawning off; the reflexes on, no program.
// Arms (FLIGHT20A_ARMS "line,fix", alternating rep by rep): `line` flightWayKnobs all off, `fix` all on (the round's defaults).
// FLIGHT20A_CASES the cases ("stand,crowd"), FLIGHT20A_REPS the reps of each arm (6), FLIGHT20A_MS each rep's time (40 s),
// FLIGHT20A_LOG=on a tick log of the first 12 s.
// One MEASURE line a rep: died, the lowest health, the blows taken, the flights that ended under 1.5 blocks from where they
// began (alive), the way (walls, dug in, ran),
// walled in at the end, the health at the end, the reactions with their outcomes and the walls' lines.
// Round 20a5 (docs/phases/20a5.md; the owner's 162: 20a4's step to the nook's middle in the other callers of 19c's dig-in): the
// arms `main` (flightWayKnobs on, caveFlightKnobs.nookMiddleAll off: 20a5's line) and `middle` (the same with it on: 20a5's fix);
// every other arm has it on (the module's default). NOOK20A5_DEADEND=off: 20a's dead end read off in those two arms (a drill
// of the dig-ins it comes before: the plain flee's on the way, after the flight, the group read's), on by default (main's). The
// MEASURE's `nooks` (testing/nooks20a5.ts): each nook the bot got into, its caller, how far off its middle the bot stood at the
// step in and at the walls' plan, the sneak, the walls' end, the mouth left open, the hurts in it.
//   MC_SERVER=6 FLIGHT20A_ARMS=main,middle npx tsx tools/coordinator/lockrun.ts 6 "20a5 nooks" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/flightWay20a.itest.ts
//   MC_SERVER=6 npx tsx tools/coordinator/lockrun.ts 6 "20a flight way" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/flightWay20a.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { caveFlightKnobs } from "./caveFlight";
import { forgetCaution } from "./caution";
import { shooterSeeing } from "./climbRule";
import { forgetCave, forgetCaveCues } from "./caves";
import { flightWayKnobs } from "./flightWay";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { wallPlanOf } from "./reflexes";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { watchNooks, type NookWatch } from "./testing/nooks20a5";
import { laySite, patchSite, readSite } from "./testing/siteFixture";
import { armed, summonArmed } from "./testing/spawnHand";

const ARMS = (process.env.FLIGHT20A_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const CASES = (process.env.FLIGHT20A_CASES ?? "stand,crowd").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.FLIGHT20A_REPS ?? 6);
const CASE_MS = Number(process.env.FLIGHT20A_MS ?? 40000);
const LOG = (process.env.FLIGHT20A_LOG ?? "off") === "on";
/** 20a5: 20a's dead end read in the arms `main` and `middle` (off: a drill of the dig-ins it comes before). */
const DEADEND20A5 = (process.env.NOOK20A5_DEADEND ?? "on").trim() !== "off";
const TAG = "flight20a";

const SITE = readSite("20a-z20e-s6-cave");
const K = SITE.kept;
const AREA = `x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 24},dz=${K.z1 - K.z0 + 32}`;

/** Where the walk that lays the trail begins: in the big cave, on the run's way down from the dungeon. */
const WALK_FROM = { x: -13895.5, y: -38, z: 9952.5 };
/** The run's spot at the first low-health flight (103.485). */
const START = { x: -13907.2, y: -38, z: 9969.9 };
/** Facing north, back to the cave it came from (the run's yaw then: north-west). */
const START_YAW = 160;
const ZOMBIES = [
  { x: -13906.4, y: -38, z: 9967.9 },
  { x: -13906.3, y: -38, z: 9967 },
  { x: -13905.3, y: -39, z: 9965.7 },
  { x: -13905.2, y: -39, z: 9965.1 },
  { x: -13904.1, y: -39, z: 9963.9 },
  { x: -13900, y: -40, z: 9958 }
];
const SKELETON_AT = { x: -13907.7, y: -38, z: 9965.3 };

interface Case {
  start: { x: number; y: number; z: number };
  yaw: number;
  health: number;
  zombies: ReadonlyArray<{ x: number; y: number; z: number }>;
  skeleton: { x: number; y: number; z: number };
  what: string;
}
const CASE_OF: Record<string, Case> = {
  stand: { start: START, yaw: START_YAW, health: 11, zombies: ZOMBIES, skeleton: SKELETON_AT, what: "z20e-s6's passage, six zombies and a skeleton from the cave behind, health 11, full iron" },
  crowd: {
    start: { x: -13907.7, y: -37, z: 9972.6 },
    yaw: START_YAW,
    health: 8,
    zombies: [
      { x: -13907.5, y: -38, z: 9970.5 },
      { x: -13905.5, y: -37, z: 9971.5 },
      { x: -13906.5, y: -37, z: 9970.3 },
      { x: -13907.5, y: -38, z: 9968.5 },
      { x: -13906.5, y: -38, z: 9967.5 }
    ],
    skeleton: { x: -13904.5, y: -39, z: 9963.5 },
    what: "z20e-s6's passage after the fight where it stood, five zombies at hand and near, the skeleton 9.9 off, health 8, full iron"
  }
};

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let laid = false;
const r1 = (n: number): number => Math.round(n * 10) / 10;

function applyArm(arm: string): void {
  const on = arm !== "line";
  flightWayKnobs.onward = on;
  flightWayKnobs.dig = on;
  flightWayKnobs.deadEnd = on && (DEADEND20A5 || (arm !== "main" && arm !== "middle"));
  // 20a5: the step to the nook's middle in every caller's nook (`main` off: 20a4's, the flight from shooters' only).
  caveFlightKnobs.nookMiddleAll = arm !== "main";
}

before(async () => {
  arena = await openArena("FleeBot20a");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  console.log(`FLIGHT20A difficulty: ${await arena.cmd("difficulty")}`);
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

/** The run's kit at 103.49 (its observation there; the hotbar in the run's order), food `food`. */
async function kit(food: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  // The hotbar as the run's at 103.40: stone_pickaxe (98 %), iron_sword (89 %), crafting_table, (empty), stone_pickaxe (15 %),
  // water_bucket, cooked_mutton 10, flint_and_steel, cobblestone 64.
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 129, 131)}`);
  await eventually(() => bot.inventory.slots[36]?.name === "stone_pickaxe", "slot 0", 8000);
  await arena.cmd(`give {bot} ${worn("iron_sword", 223, 250)}`);
  await eventually(() => bot.inventory.slots[37]?.name === "iron_sword", "slot 1", 8000);
  await h.give("crafting_table", 1);
  await h.give("carrot", 1);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 19, 131)}`);
  await h.give("water_bucket", 1);
  await h.give("cooked_mutton", 10);
  await arena.cmd(`give {bot} ${worn("flint_and_steel", 63, 64)}`);
  await h.give("cobblestone", 64);
  await eventually(() => bot.inventory.slots[44]?.name === "cobblestone", "the hotbar", 8000);
  await arena.cmd("item replace entity {bot} hotbar.3 with minecraft:air");
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 131, 131)}`);
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 4, 250)}`);
  await arena.cmd(`give {bot} ${worn("stone_sword", 74, 131)}`);
  await arena.cmd(`give {bot} ${worn("bow", 5, 384)}`);
  const rest: Array<[string, number]> = [
    ["cobblestone", 22], ["arrow", 49], ["cobbled_deepslate", 46], ["gravel", 16], ["coal", 13], ["cooked_porkchop", 9], ["redstone", 9],
    ["cherry_log", 8], ["rotten_flesh", 8], ["cooked_beef", 6], ["cooked_chicken", 5], ["bone", 3], ["cherry_door", 3], ["cherry_planks", 2],
    ["feather", 2], ["iron_ingot", 2], ["raw_iron", 2], ["stick", 2], ["cherry_boat", 1], ["furnace", 1], ["torch", 1], ["white_bed", 1]
  ];
  for (const [item, n] of rest) await h.give(item, n);
  await arena.cmd(`item replace entity {bot} armor.head with ${worn("iron_helmet", 153, 165)}`);
  await arena.cmd(`item replace entity {bot} armor.chest with ${worn("iron_chestplate", 199, 240)}`);
  await arena.cmd(`item replace entity {bot} armor.legs with ${worn("iron_leggings", 184, 225)}`);
  await arena.cmd(`item replace entity {bot} armor.feet with ${worn("iron_boots", 154, 195)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 229, 336)}`);
  await eventually(() => bot.inventory.slots[5]?.name === "iron_helmet" && bot.inventory.slots[8]?.name === "iron_boots" && bot.inventory.slots[45]?.name === "shield", "the armour and the shield", 8000);
  if (bot.quickBarSlot === 1) bot.setQuickBarSlot(0);
  bot.setQuickBarSlot(1);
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
async function walkIn(at: Case["start"], yaw: number): Promise<number> {
  const bot = arena.bot;
  await ow(`tp {bot} ${WALK_FROM.x} ${WALK_FROM.y} ${WALK_FROM.z} 180 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - WALK_FROM.x) < 0.1 && Math.abs(bot.entity.position.z - WALK_FROM.z) < 0.1, "at the walk's start", 10000);
  forgetCaution(bot);
  forgetCave(bot);
  forgetCaveCues(bot);
  arena.body.reflexes.start();
  (arena.body.reflexes as unknown as { trail: unknown[] }).trail = [];
  const r = await arena.body.runProgram(`return await mc.goTo({ x: ${Math.floor(at.x)}, y: ${at.y}, z: ${Math.floor(at.z)} }, { range: 0, timeoutMs: 40000 });`, { timeoutMs: 45000 });
  if (r.status !== "ok") throw new Error(`the walk in: ${r.status} ${String((r.error as { message?: string } | undefined)?.message ?? "")}`);
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - at.x) < 0.1 && Math.abs(bot.entity.position.z - at.z) < 0.1, "at the start", 10000);
  return (arena.body.reflexes as unknown as { trail: unknown[] }).trail.length;
}

async function summon(kind: string, p: { x: number; y: number; z: number }, nbt = ""): Promise<void> {
  // bows1 (docs/phases/bows1.md): a skeleton with its bow (a /summon with NBT gives none: it struck at hand before, 20a2's section 6).
  const out = await summonArmed(ow, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} ${armed(kind, `{PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${TAG}"]${nbt ? `,${nbt}` : ""}}`)}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

interface Watch {
  t0: number;
  lines: string[];
  ticks: string[];
  minHealth: number;
  hits: number;
  zero: number;
  flights: number;
  died: boolean;
  /** 20a5: the nooks the bot got into (testing/nooks20a5.ts). */
  nooks: NookWatch;
  stop(): void;
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const deaths0 = deaths;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?");
  const w: Watch = { t0, lines: [], ticks: [], minHealth: bot.health, hits: 0, zero: 0, flights: 0, died: false, nooks: watchNooks(bot, arena.body), stop: () => undefined };
  let tick = 0;
  const onTick = (): void => {
    if (!LOG || tick++ % 4 !== 0 || Date.now() - t0 > 12000 || !bot.entity) return;
    const dig = (bot as unknown as { targetDigBlock?: { position: Vec3 } }).targetDigBlock;
    w.ticks.push(`${at()} ${where()} ${bot.entity.onGround ? "g" : "a"} ${bot.heldItem?.name ?? "-"}${bot.usingHeldItem ? " use" : ""}${dig ? ` dig ${dig.position.x},${dig.position.y},${dig.position.z}` : ""}`);
  };
  bot.on("physicsTick", onTick);
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  let lastHealth = bot.health;
  // A flight's way: from where it began to where it ended (under 1.5, flightWay.ts BACK_NO_GAIN: it got nowhere).
  let flightFrom: Vec3 | null = null;
  // The reactions' whole words (the trace's reaction_end keeps 200 characters).
  const body = arena.body as unknown as { addEvent(name: string, detail: string): void };
  const addEvent = body.addEvent;
  body.addEvent = function (name: string, detail: string): void {
    w.lines.push(`${at()} event ${name}: ${detail.slice(0, 1500)}`);
    addEvent.call(this, name, detail);
  };
  const offs = [
    () => {
      body.addEvent = addEvent;
    },
    on<{ name: string; why: string }>("reaction_start", (d) => {
      if (d.name === "flee" || d.name === "flee_group") {
        w.flights += 1;
        flightFrom = bot.entity?.position.clone() ?? null;
      }
      w.lines.push(`${at()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 200)}`);
    }),
    on<{ name: string; outcome: string }>("reaction_end", (d) => {
      if ((d.name === "flee" || d.name === "flee_group") && flightFrom && bot.entity && bot.health > 0 && bot.entity.position.distanceTo(flightFrom) < 1.5) w.zero += 1;
      w.lines.push(`${at()} end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 900)}`);
    }),
    on<string>("walls", (line) => void w.lines.push(`${at()} walls: ${String(line).slice(0, 600)}`)),
    on<string>("pillar", (line) => void w.lines.push(`${at()} pillar: ${String(line).slice(0, 160)}`)),
    on<unknown>("flight_dead_end", (d) => void w.lines.push(`${at()} flight_dead_end ${JSON.stringify(d).slice(0, 300)}`)),
    on<unknown>("flight_plan", (d) => {
      if (!LOG || !bot.entity) return;
      // What the dead end's read asks (reflexes.ts deadEndOfFlight): a shooter seeing the bot, the hostiles round it.
      const seen = shooterSeeing(bot);
      const near = Object.values(bot.entities).filter((e) => e !== bot.entity && e.position && (e.name === "zombie" || e.name === "skeleton") && e.position.distanceTo(bot.entity.position) < 16).map((e) => `${(e.name ?? "?")[0]}(${r1(e.position.x)},${r1(e.position.y)},${r1(e.position.z)})`);
      w.lines.push(`${at()} flight_plan ${JSON.stringify(d).slice(0, 200)} at ${where()}${seen ? `; seen by ${seen.name ?? "?"}` : ""}; ${near.join(" ")}`);
    }),
    on<unknown>("health", () => {
      if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
      if (bot.health < lastHealth - 0.01) {
        w.hits += 1;
        w.lines.push(`${at()} hurt ${r1(lastHealth)} to ${r1(bot.health)} at ${where()}${bot.usingHeldItem ? " (shield up)" : ""}`);
      }
      lastHealth = bot.health;
    })
  ];
  w.stop = () => {
    for (const off of offs) off();
    // 20a5: after the addEvent hook above (it wraps the nooks' own).
    w.nooks.stop();
    bot.removeListener("physicsTick", onTick);
    w.died = deaths > deaths0;
  };
  return w;
}

/** Walled on its four sides at the feet and the head (reflexes.ts sealedAround), and the cell over the head solid. */
function shutIn(): boolean {
  const bot = arena.bot;
  if (!bot.entity || bot.health <= 0) return false;
  const feet = bot.entity.position.floored();
  const solid = (dx: number, dy: number, dz: number): boolean => bot.blockAt(feet.offset(dx, dy, dz))?.boundingBox === "block";
  return solid(0, 2, 0) && [0, 1].every((dy) => solid(1, dy, 0) && solid(-1, dy, 0) && solid(0, dy, 1) && solid(0, dy, -1));
}

function result(name: string, arm: string, rep: number, w: Watch, extra: Record<string, unknown>): void {
  const bot = arena.bot;
  if (LOG && bot.entity) {
    const near = Object.values(bot.entities).filter((e) => e !== bot.entity && e.position && e.position.distanceTo(bot.entity.position) < 4).map((e) => `${e.name} (${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)})`);
    w.lines.push(`end: the bot at (${bot.entity.position.x.toFixed(3)},${bot.entity.position.y.toFixed(3)},${bot.entity.position.z.toFixed(3)}), near: ${near.join(", ")}`);
  }
  const ends = w.lines.filter((l) => / end (flee|flee_group|break_off|fight_close|defend|dig_in) /.test(l) || / walls: /.test(l)).join(" ");
  const way = / walls: dig in at [^;]*: in a nook at/.test(ends) ? "dug in" : /walled in|walls: .*placed/.test(ends) ? "walls" : /up a pillar of \d/.test(ends) ? "pillar" : /ran \d+ blocks/.test(ends) ? "ran" : "?";
  const data = { died: w.died, minHealth: r1(w.minHealth), hits: w.hits, flights: w.flights, zero: w.zero, way, nooks: w.nooks.nooks, nookMiddleAll: caveFlightKnobs.nookMiddleAll, deadEnd: flightWayKnobs.deadEnd, shut: !w.died && shutIn(), health: w.died ? 0 : r1(bot.health), end: bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?", ...extra, lines: w.lines, ...(LOG ? { ticks: w.ticks } : {}) };
  console.log(`MEASURE ${TAG} ${arm} ${name} ${rep} ${JSON.stringify(data)}`);
}

async function standCase(name: string, arm: string, rep: number): Promise<void> {
  const c = CASE_OF[name];
  const bot = arena.bot;
  await quiet();
  applyArm(arm);
  await arena.cmd("time set 5000");
  await placeBack();
  await ow(`tp {bot} ${WALK_FROM.x} ${WALK_FROM.y} ${WALK_FROM.z} 180 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - WALK_FROM.x) < 0.1, "at the walk's start", 10000);
  await kit(18);
  const trail = await walkIn(c.start, c.yaw);
  await healthTo(c.health);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  const plan = wallPlanOf(bot);
  // The watch from before the mobs (a reaction may start while the last is summoned).
  const w = watch();
  for (const z of c.zombies) await summon("zombie", z, "IsBaby:0b");
  await summon("skeleton", c.skeleton);
  try {
    while (Date.now() - w.t0 < CASE_MS && bot.health > 0) await sleep(100);
  } finally {
    arena.body.interrupt("the case's end");
    await quiet();
    await sleep(800);
    w.stop();
    result(name, arm, rep, w, { trail, wallsAtStart: `${plan.canClose ? "close" : "open"} held ${plan.held} (${plan.why ?? ""})` });
    await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
    if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  }
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const name of CASES) {
    for (const arm of ARMS) {
      test(`${name} ${arm} ${rep}: ${CASE_OF[name].what}`, { timeout: 300_000 }, async () => {
        await standCase(name, arm, rep);
      });
    }
  }
}
