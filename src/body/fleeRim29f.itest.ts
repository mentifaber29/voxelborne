// Round 29f on the server (docs/phases/29f.md): z29f's death (snap-6eb85cfd, 2026-12-13, 327.5 min, "tried to swim in lava to
// escape Wither Skeleton" at (326, 28, -915)) set up at its own place: the fixture 29f-z29f-bridge (read offline from a copy of the
// death world's DIM-1 region r.0.-2.mca) laid at its own coordinates in the Nether. Fortress bridges 31 over the lava sea: an east-west
// bridge (floor y 58, walkway z -908..-906) crossed at x 321..323 by a north-south one (walkway x 321..323, a railing one high at
// x 320 and x 324, floor y 58), which runs north into a hall at z -918..-922.
// The run: at the crossing, health 11.7 and burning, `flee_group` "1 wither_skeleton (nearest 1), 1 blaze (nearest 6.7); weight 1.5
// of 1.5"; its observation: the wither skeleton at (321, 59, -906.5), blazes at (315.7, 60, -903) 6.7, (316.1, 59, -918.1) 11.6,
// (303.3, 59.5, -906.1) 17.4 and (339.3, 60, -918.2) 21.6. The flight's leg went north up the walkway and onto the east railing's top
// at (324, 60, -914); the wither skeleton's blow there knocked the bot to the railing's outer edge, the next one over it: 31.5 into
// the lava, dead.
// The drill: the bot at the flight's start (320.6, 59, -907.4) facing east (yaw -94.6), the run's kit (its observation and hotbar),
// health 11.7, food 17; the wither skeleton with a stone sword where the observation had it; the four blazes held where it had them
// (their movement speed 0, a barrier over each), each glanced at before the reflexes start (the run knew them: its leg's way is the
// away pick with all of them known, read offline). The bot set alight (a fire at its feet a moment) and brought to 11.7, the wither
// skeleton held (NoAI) until the reflexes start. Easy, vanilla perception, spawning off; the reflexes on, no program.
// Arms (FR29F_ARMS "line,fix", alternating rep by rep): `line` fleeRimKnobs.on off, `fix` on. Cases (FR29F_CASES "still,shoot"):
// `still` the blazes without their AI (the flight weighs them where they are, none fires: the flight and the wither skeleton alone),
// `shoot` as the run (they fire). FR29F_REPS the reps of each arm and case (4), FR29F_MS each rep's time (25 s). One MEASURE line a
// rep: died, fell (the falls of 5 or more, where they ended), the lowest health, the blows (the shield up or down), from the
// reflexes' start rimMs (on the ground in a rim cell, fleeRim.ts rimCell, with the wither skeleton within 3) and railMs (on a
// railing's top), the flight's plans (refuges), how the flight ended, where.
//   FR29F_REPS=4 npm run test:file -- --keep src/body/fleeRim29f.itest.ts
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetBastions } from "./bastion";
import { forgetCaution } from "./caution";
import { forgetCooking } from "./cook";
import { recordFalls } from "./fallLog";
import { fleeRimKnobs, rimCell } from "./fleeRim";
import { forgetFortressSightings } from "./fortressSight";
import { howKnown } from "./mobKnown";
import { onFire } from "./threats";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { entityInView } from "./sight";
import { forgetSpawners } from "./spawners";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { armed, summonArmed } from "./testing/spawnHand";

const ARMS = (process.env.FR29F_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
/** `still`: the blazes held without their AI (where the flight weighs them, no fireball: the flight and the wither skeleton alone); `shoot`: as the run, they fire. */
const CASES = (process.env.FR29F_CASES ?? "still,shoot").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.FR29F_REPS ?? 4);
const CASE_MS = Number(process.env.FR29F_MS ?? 25000);
const TAG = "fr29f";

const SITE = readSite("29f-z29f-bridge");
const K = SITE.kept;
const AREA = `x=${K.x0 - 24},y=${K.y0 - 16},z=${K.z0 - 24},dx=${K.x1 - K.x0 + 48},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 48}`;

/** The run's spot at the flight's start (its observation), facing east (its F3 line: yaw -94.6, pitch 0). */
const START = { x: 320.6, y: 59, z: -907.4 };
const START_YAW = -94.6;
/** The wither skeleton #56531 at the flight's start (its observation: 1 off). */
const WITHER_AT = { x: 321, y: 59, z: -906.5 };
/** The blazes of the observation, held where they were: #56187 6.7 off, #56051 11.6, #56188 17.4, #56518 21.6. */
const BLAZES = [
  { x: 315.7, y: 60, z: -903 },
  { x: 316.1, y: 59, z: -918.1 },
  { x: 303.3, y: 59.5, z: -906.1 },
  { x: 339.3, y: 60, z: -918.2 }
];

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let laid = false;
const r1 = (n: number): number => Math.round(n * 10) / 10;
type Fall = { from: { x: number; y: number; z: number }; to: { x: number; y: number; z: number }; blocks: number; landedIn: string; ticks: string[] };
const falls: Fall[] = [];

function applyArm(arm: string): void {
  fleeRimKnobs.on = arm !== "line";
}

before(async () => {
  arena = await openArena("FleeRim29f");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
  });
  recordFalls(arena.bot, (fall) => falls.push(fall));
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  applyArm("fix");
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await unloadSite(nether, SITE).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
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

/** The place as the death left it: laid once whole (the server's own lava round the box kept out), then put back cell by cell. */
async function placeBack(): Promise<number[]> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:resistance 600 255 true");
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the box at the client", 120000);
  if (!laid) {
    // 14o's ring (witherFlight22e.itest.ts): where the server's own Nether holds lava round the box and over it, netherrack.
    const ring: Array<[{ x: number; y: number; z: number }, { x: number; y: number; z: number }]> = [
      [{ x: K.x0 - 1, y: K.y1 + 1, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1 + 2, z: K.z1 + 1 }],
      [{ x: K.x0 - 1, y: K.y0, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1, z: K.z0 - 1 }],
      [{ x: K.x0 - 1, y: K.y0, z: K.z1 + 1 }, { x: K.x1 + 1, y: K.y1, z: K.z1 + 1 }],
      [{ x: K.x0 - 1, y: K.y0, z: K.z0 - 1 }, { x: K.x0 - 1, y: K.y1, z: K.z1 + 1 }],
      [{ x: K.x1 + 1, y: K.y0, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1, z: K.z1 + 1 }]
    ];
    for (const [a, b] of ring) {
      const area = (b.x - a.x + 1) * (b.z - a.z + 1);
      const dy = Math.max(1, Math.floor(32768 / area));
      for (let y = a.y; y <= b.y; y += dy) await nether(`fill ${a.x} ${y} ${a.z} ${b.x} ${Math.min(b.y, y + dy - 1)} ${b.z} minecraft:netherrack replace minecraft:lava`).catch(() => "");
    }
    await laySite(nether, SITE);
    laid = true;
    await sleep(2500);
  }
  await nether(`kill @e[type=!minecraft:player,${AREA}]`);
  const patched = await patchSite(nether, SITE, (p) => bot.blockAt(p));
  await nether(`kill @e[type=!minecraft:player,${AREA}]`);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  return patched;
}

function worn(item: string, left: number, max: number): string {
  return `minecraft:${item}[minecraft:damage=${max - left}]`;
}

/** z29f's kit at the flight's start (its observation's inventory and wear, its last hotbar record), food `food`. */
async function kit(food: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  const hotbar: string[] = [
    "minecraft:cooked_beef 9",
    "minecraft:netherrack 55",
    "minecraft:netherrack 64",
    `${worn("wooden_pickaxe", 5, 59)} 1`,
    "minecraft:cooked_porkchop 11",
    "minecraft:netherrack 64",
    `${worn("diamond_sword", 1093, 1561)} 1`,
    "minecraft:crafting_table 1",
    `${worn("wooden_pickaxe", 53, 59)} 1`
  ];
  for (let i = 0; i < hotbar.length; i++) await arena.cmd(`item replace entity {bot} hotbar.${i} with ${hotbar[i]}`);
  await eventually(() => bot.inventory.slots[44]?.name === "wooden_pickaxe", "the hotbar", 8000);
  await arena.cmd(`give {bot} ${worn("stone_sword", 78, 131)}`);
  await arena.cmd(`give {bot} ${worn("bow", 383, 384)}`);
  await arena.cmd(`give {bot} ${worn("flint_and_steel", 63, 64)}`);
  await arena.cmd("give {bot} minecraft:water_bucket 1");
  await arena.cmd("give {bot} minecraft:dark_oak_boat 1");
  await arena.cmd("give {bot} minecraft:furnace 1");
  const rest: Array<[string, number]> = [
    ["coal", 23], ["ender_pearl", 15], ["string", 11], ["gravel", 8], ["nether_bricks", 5], ["birch_log", 4], ["bone", 4], ["dark_oak_door", 3],
    ["raw_gold", 3], ["stick", 3], ["basalt", 2], ["flint", 2], ["iron_ingot", 2], ["birch_planks", 1], ["blackstone", 1], ["blaze_rod", 1], ["white_wool", 1]
  ];
  for (const [item, n] of rest) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd(`item replace entity {bot} armor.head with ${worn("golden_helmet", 28, 77)}`);
  await arena.cmd(`item replace entity {bot} armor.chest with ${worn("iron_chestplate", 90, 240)}`);
  await arena.cmd(`item replace entity {bot} armor.legs with ${worn("iron_leggings", 75, 225)}`);
  await arena.cmd(`item replace entity {bot} armor.feet with ${worn("diamond_boots", 305, 429)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 112, 336)}`);
  await eventually(() => bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.slots[8]?.name === "diamond_boots" && bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "white_wool"), "the armour, the shield and the rest", 8000);
  // The run held the diamond sword (its observation).
  bot.setQuickBarSlot(6);
  await readyShield(bot).catch(() => false);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000).catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:hunger 20 255 true");
  await eventually(() => bot.food <= food, `food ${food}`, 30000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
}

/** Alight from a fire set at the feet a moment (blazeFlee11g.itest.ts), then the health to `health` (the fire's hurt made up first). */
async function alightAt(health: number): Promise<void> {
  const bot = arena.bot;
  const f = bot.entity.position.floored();
  await nether(`setblock ${f.x} ${f.y} ${f.z} minecraft:fire`);
  await eventually(() => onFire(bot.entity), "alight", 3000).catch(() => undefined);
  await nether(`setblock ${f.x} ${f.y} ${f.z} minecraft:air`);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 19.9, "healed", 3000).catch(() => undefined);
  await arena.cmd(`damage {bot} ${(bot.health - health).toFixed(1)} minecraft:starve`);
  await eventually(() => bot.health <= health + 0.3, `health ${health}`, 5000).catch(() => undefined);
}

interface Watch {
  t0: number;
  lines: string[];
  minHealth: number;
  blows: number;
  blowsUp: number;
  fireballs: number;
  stepHeld: number;
  /** 29f: after the reflexes' start, ms on the ground in a rim cell (fleeRim.ts rimCell) with the wither skeleton within 3. */
  rimMs: number;
  /** 29f: after the reflexes' start, ms on the ground on a railing's top (y 60 at x 320 or 324, z -917 to -909). */
  railMs: number;
  /** Set when the reflexes start. */
  on: boolean;
  died: boolean;
  stop(): void;
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const deaths0 = deaths;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?");
  const w: Watch = { t0, lines: [], minHealth: bot.health, blows: 0, blowsUp: 0, fireballs: 0, stepHeld: 0, rimMs: 0, railMs: 0, on: false, died: false, stop: () => undefined };
  let rimSaid = 0;
  const rimLook = setInterval(() => {
    if (!w.on || !bot.entity || bot.health <= 0) return;
    const p = bot.entity.position;
    const f = p.floored();
    if (bot.entity.onGround && f.y === 60 && (f.x === 320 || f.x === 324) && f.z >= -917 && f.z <= -909) w.railMs += 100;
    const skeleton = Object.values(bot.entities).find((e) => e.name === "wither_skeleton" && e.position && e.isValid !== false);
    const d = skeleton ? skeleton.position.distanceTo(p) : Infinity;
    if (!bot.entity.onGround || d > 3 || !rimCell((c) => bot.blockAt(c), { x: f.x, y: f.y, z: f.z }, bot.health)) return;
    w.rimMs += 100;
    if (Date.now() - rimSaid >= 1000) {
      rimSaid = Date.now();
      const keys = (["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const).filter((k) => bot.getControlState(k)).join("+") || "none";
      w.lines.push(`${at()} rim stand at ${where()} h${r1(bot.health)}, the wither skeleton ${r1(d)} off at (${r1(skeleton!.position.x)},${r1(skeleton!.position.y)},${r1(skeleton!.position.z)}), keys ${keys}, the shield ${bot.usingHeldItem ? "up" : "down"}`);
    }
  }, 100);
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  let lastHealth = bot.health;
  const body = arena.body as unknown as { addEvent(name: string, detail: string): void };
  const addEvent = body.addEvent;
  body.addEvent = function (name: string, detail: string): void {
    if (!/^(reflex)$/.test(name)) w.lines.push(`${at()} event ${name}: ${detail.slice(0, 500)}`);
    addEvent.call(this, name, detail);
  };
  const onDamage = (p: { entityId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    if (cause?.name === "blaze") {
      w.fireballs += 1;
      w.lines.push(`${at()} blaze hit (shield ${bot.usingHeldItem ? "up" : "down"}) at ${where()}`);
      return;
    }
    if (cause?.name !== "wither_skeleton") return;
    w.blows += 1;
    if (bot.usingHeldItem) w.blowsUp += 1;
    w.lines.push(`${at()} blow (shield ${bot.usingHeldItem ? "up" : "down"}) at ${where()} from (${r1(cause.position.x)},${r1(cause.position.y)},${r1(cause.position.z)})`);
  };
  bot._client.on("damage_event", onDamage);
  let lastPath = "";
  const offs = [
    () => {
      body.addEvent = addEvent;
      bot._client.removeListener("damage_event", onDamage);
      clearInterval(rimLook);
    },
    on<{ name: string; why: string }>("reaction_start", (d) => void w.lines.push(`${at()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 200)}`)),
    on<{ name: string; outcome: string }>("reaction_end", (d) => void w.lines.push(`${at()} end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 900)}`)),
    on<string>("walls", (line) => void w.lines.push(`${at()} walls: ${String(line).slice(0, 300)}`)),
    on<string>("step_held", (line) => {
      w.stepHeld += 1;
      if (w.stepHeld <= 3 || w.stepHeld % 10 === 0) w.lines.push(`${at()} step_held (${w.stepHeld}): ${String(line).slice(0, 160)}`);
    }),
    on<string>("edge_hold", (line) => void w.lines.push(`${at()} edge_hold: ${String(line).slice(0, 160)}`)),
    on<string>("flee_rim", (line) => void w.lines.push(`${at()} flee_rim: ${String(line).slice(0, 300)}`)),
    on<unknown>("flight_dead_end", (d) => void w.lines.push(`${at()} flight_dead_end ${JSON.stringify(d).slice(0, 300)}`)),
    on<unknown>("flight_inside", (d) => void w.lines.push(`${at()} flight_inside ${JSON.stringify(d).slice(0, 200)}`)),
    on<unknown>("flight_away", (d) => void w.lines.push(`${at()} flight_away ${JSON.stringify(d).slice(0, 300)}`)),
    on<unknown>("flight_plan", (d) => void w.lines.push(`${at()} flight_plan ${JSON.stringify(d).slice(0, 300)} at ${where()}`)),
    on<{ status: string; path: Array<{ x: number; y: number; z: number }> }>("path_update", (r) => {
      const last = r.path.length ? r.path[r.path.length - 1] : null;
      const text = `${r.status} ${r.path.length} to ${last ? `${Math.floor(last.x)},${Math.floor(last.y)},${Math.floor(last.z)}` : "-"}`;
      if (text !== lastPath) w.lines.push(`${at()} path ${text} at ${where()}`);
      lastPath = text;
    }),
    on<unknown>("health", () => {
      if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
      if (bot.health < lastHealth - 0.01) w.lines.push(`${at()} hurt ${r1(lastHealth)} to ${r1(bot.health)} at ${where()}${bot.usingHeldItem ? " (shield up)" : ""}`);
      lastHealth = bot.health;
    })
  ];
  w.stop = () => {
    for (const off of offs) off();
    w.died = deaths > deaths0;
  };
  return w;
}

/** The blaze nearest `p` (the one summoned there). */
function blazeAt(p: { x: number; y: number; z: number }): Entity | undefined {
  const bot = arena.bot;
  return Object.values(bot.entities).filter((e) => e.name === "blaze" && e.position).sort((a, b) => a.position.distanceTo(new Vec3(p.x, p.y, p.z)) - b.position.distanceTo(new Vec3(p.x, p.y, p.z)))[0];
}

async function rimCase(arm: string, kase: string, rep: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  applyArm(arm);
  await placeBack();
  await kit(17);
  await nether(`tp {bot} ${START.x} ${START.y} ${START.z} ${START_YAW} 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - START.x) < 0.1 && Math.abs(bot.entity.position.z - START.z) < 0.1, "at the start", 15000);
  forgetCaution(bot);
  forgetSpawners(bot);
  forgetCooking(bot);
  forgetBastions(bot);
  forgetFortressSightings(bot);
  await arena.cmd("effect clear {bot}");
  await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await arena.cmd("effect give {bot} minecraft:resistance 30 255 true");
  const columns = [304, 320, 336].flatMap((x) => [-928, -912, -896].map((z) => new Vec3(x, 59, z)));
  await eventually(() => columns.every((c) => bot.blockAt(c) !== null), "the bridges' chunks", 20000).catch(() => undefined);
  const w = watch();
  const falls0 = falls.length;
  // The blazes held where the run had them (wallsHeld28b.itest.ts's way: movement speed 0, a barrier over each).
  for (const b of BLAZES) {
    await nether(`fill ${Math.floor(b.x) - 1} ${Math.floor(b.y) + 3} ${Math.floor(b.z) - 1} ${Math.floor(b.x) + 1} ${Math.floor(b.y) + 3} ${Math.floor(b.z) + 1} minecraft:barrier replace minecraft:air`);
    const out = await nether(`summon minecraft:blaze ${b.x} ${b.y} ${b.z} {PersistenceRequired:1b,${kase === "still" ? "NoAI:1b," : ""}Tags:["${TAG}"]}`);
    if (!/Summoned/.test(out)) throw new Error(out);
  }
  await nether(`attribute @e[type=minecraft:blaze,tag=${TAG}] minecraft:movement_speed base set 0`).catch(() => undefined);
  // Held still (NoAI) until the reflexes start: the run's flight began with it 1 off and its blow 1 s before.
  const out = await summonArmed(nether, `summon minecraft:wither_skeleton ${WITHER_AT.x} ${WITHER_AT.y} ${WITHER_AT.z} ${armed("wither_skeleton", `{PersistenceRequired:1b,CanPickUpLoot:0b,NoAI:1b,Tags:["${TAG}"]}`)}`);
  if (!/Summoned/.test(out)) throw new Error(out);
  await sleep(600);
  // The run knew the blazes (its leg's way is the away pick with all four known): a glance at each, then east again.
  for (const b of BLAZES) {
    const e = blazeAt(b);
    if (!e) continue;
    await bot.lookAt(e.position.offset(0, 0.9, 0), true);
    await sleep(60);
    w.lines.push(`glance at blaze (${r1(e.position.x)},${r1(e.position.y)},${r1(e.position.z)}): ${howKnown(bot, e) ?? "unknown"} (view ${entityInView(bot, e)})`);
  }
  await bot.look(Math.PI - (START_YAW * Math.PI) / 180, 0, true);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  // The run's bot burned (the blaze's fireball 12 s before): alight, then health 11.7.
  await alightAt(11.7);
  w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s the reflexes on at ${bot.entity.position} h${r1(bot.health)} food ${bot.food}${onFire(bot.entity) ? " alight" : " NOT alight"}`);
  await nether(`data merge entity @e[type=minecraft:wither_skeleton,tag=${TAG},limit=1] {NoAI:0b}`);
  w.on = true;
  arena.body.reflexes.start();
  try {
    while (Date.now() - w.t0 < CASE_MS && bot.health > 0) await sleep(500);
  } finally {
    arena.body.interrupt("the case's end");
    await quiet();
    await sleep(800);
    w.stop();
    const near = bot.entity ? Object.values(bot.entities).filter((e) => e !== bot.entity && e.position && e.position.distanceTo(bot.entity.position) < 8).map((e) => `${e.name} ${r1(e.position.distanceTo(bot.entity.position))}`) : [];
    const fell = falls.slice(falls0).map((f) => `${f.blocks} from (${f.from.x},${f.from.y},${f.from.z}) into ${f.landedIn}`);
    const ends = w.lines.filter((l) => / end flee_group /.test(l)).join(" ");
    const way = /up a pillar/.test(ends) ? "pillar" : /walled in|walls/.test(ends) ? "walls" : /last resort/.test(ends) ? "fight" : /ran \d+ blocks/.test(ends) ? "ran" : /in lava/.test(ends) ? "lava" : "?";
    const data = { died: w.died, fell, minHealth: r1(w.minHealth), blows: w.blows, blowsUp: w.blowsUp, fireballs: w.fireballs, stepHeld: w.stepHeld, rimMs: w.rimMs, railMs: w.railMs, way, health: w.died ? 0 : r1(bot.health), end: bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?", near: near.join(", "), seconds: r1((Date.now() - w.t0) / 1000), lines: w.lines };
    console.log(`MEASURE ${TAG} ${arm}-${kase} ${rep} ${JSON.stringify(data)}`);
    await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
    for (const b of BLAZES) await nether(`fill ${Math.floor(b.x) - 1} ${Math.floor(b.y) + 3} ${Math.floor(b.z) - 1} ${Math.floor(b.x) + 1} ${Math.floor(b.y) + 3} ${Math.floor(b.z) + 1} minecraft:air replace minecraft:barrier`).catch(() => undefined);
    if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  }
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const kase of CASES) {
    for (const arm of rep % 2 === 1 ? ARMS : [...ARMS].reverse()) {
      test(`z29f ${arm} ${kase} ${rep}: the bridge's flight from a wither skeleton at hand, four blazes about (${kase}), health 11.7 alight`, { timeout: 400_000 }, async () => {
        await rimCase(arm, kase, rep);
      });
    }
  }
}
