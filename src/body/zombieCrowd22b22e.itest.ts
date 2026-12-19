// Round 22e on the server (docs/phases/22e.md): z22b's death (main 69573e66, 2026-12-07, 137.4 min, "slain by Zombie" at (773,
// -46, -200)) set up as it happened, at its own place: the fixture 22e-z22b-cave (read offline from a copy of the death world's
// region file r.1.-1.mca) laid at its own coordinates. A deepslate cave sloping down west from (807, -38, -205) to (764, -43,
// -200); the bot's spot (796.7, -36, -202.3) a niche with rock east and north of it, the cave open to the west and south-west.
// The run: full iron and an iron sword, the shield in the off hand, at night; the defend one at a time had killed five zombies
// and a skeleton there; at 12.9 the defend against a zombie villager was cut, "a dangerous group near: 4 zombie (nearest 1.1),
// 1 zombie_villager (nearest 1.7); weight 0 of 2; a crowd: 4 plain mobs at hand" (the zombie villager no kind of the full
// kit's fight, plainCrowd.ts kitKind), and at 11.7 the group's flight began (no rock to dig into within 3 steps), 23 blocks
// west in 14 s with the shield down, ten blows (the last a skeleton's arrow at the cave's west end), dead.
// Cases (ZC22B_CASES "cut,full"): `cut` the run's moment, health 12.9, the four zombies and the zombie villager where the run's
// observation at the flight's start had them (0.6 to 2.4 off, south and west), the run's skeleton at the cave's west end
// (764.5, -43, -200.5), 32 off and out of sight; `full` the same at full health (the full kit's fight 8p and husk1 measured).
// The run's kit (full iron at its wear, the shield at 317/336 and two spare, the iron sword held at 216/250, two iron and two
// stone pickaxes, 128 cobblestone, 40 meals; the hotbar as the run's), food 16, night, vanilla perception, easy, spawning off;
// the reflexes on, no program; the trail of the walk in from the cave's east (the run came that way).
// Arms (ZC22B_ARMS "line,fix", alternating rep by rep): `line` the round's knobs all off (kitKindKnobs.villager, heldCellKnobs,
// fightOnKnobs, fleeAwayKnobs), `fix` all on (the round's defaults). ZC22B_PRE_MS: the mobs at the bot this long with its reflexes held (1000).
// ZC22B_REPS the reps of each arm and case (3), ZC22B_MS each rep's time (40 s), ZC22B_LOG=on a tick log of the first 14 s.
// One MEASURE line a rep: died, the lowest health, the hits taken (and with the shield up), the way out, the zombies killed,
// the health at the end, the reactions with their outcomes and the walls' lines.
//   ZC22B_REPS=3 npm run test:file -- --keep src/body/zombieCrowd22b22e.itest.ts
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
import { placedBlocks } from "./placed";
import { kitKindKnobs } from "./plainCrowd";
import { setReacting } from "./reacting";
import { forgetSpawners } from "./spawners";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite } from "./testing/siteFixture";
import { armed, summonArmed } from "./testing/spawnHand";

const ARMS = (process.env.ZC22B_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const CASES = (process.env.ZC22B_CASES ?? "cut,full").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.ZC22B_REPS ?? 3);
const CASE_MS = Number(process.env.ZC22B_MS ?? 40000);
const PRE_MS = Number(process.env.ZC22B_PRE_MS ?? 1000);
const LOG = (process.env.ZC22B_LOG ?? "off") === "on";
const TAG = "zc22b";

const SITE = readSite("22e-z22b-cave");
const K = SITE.kept;
const AREA = `x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 24},dz=${K.z1 - K.z0 + 32}`;

/** Where the walk that lays the trail begins: the cave's east, where the run's bot came from (807, -38, -205 at 135.2 min). */
const WALK_FROM = { x: 805.5, y: -37, z: -205.5 };
/** The run's spot at the group's flight (137.15 min). */
const START = { x: 796.7, y: -36, z: -202.3 };
/** Facing north (the run's F3: yaw 177.1). */
const START_YAW = 180;
/** The four zombies and the zombie villager as the run's observation at the flight's start had them (each on a floor of its own cell). */
const ZOMBIES = [
  { x: 796.2, y: -36, z: -203.7 },
  { x: 795.5, y: -37, z: -202.5 },
  { x: 796.5, y: -35, z: -204.6 },
  { x: 797.5, y: -36, z: -204.5 }
];
const VILLAGERS = [{ x: 796.5, y: -36, z: -203.25 }];
/** The skeleton whose arrow struck at 137.3 min, from (763.9, -44, -200.5). */
const SKELETONS = [{ x: 764.5, y: -43, z: -200.5 }];
const SETUPS: Record<string, { health: number }> = { cut: { health: 12.9 }, full: { health: 20 } };

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let laid = false;
const r1 = (n: number): number => Math.round(n * 10) / 10;

function applyArm(arm: string): void {
  // `line`: the round's knobs off (plainCrowd.ts kitKindKnobs.villager, heldCell.ts part one, fightOn.ts part two, fleeAway.ts); `fix`: on.
  const on = arm !== "line";
  fleeAwayKnobs.on = on;
  kitKindKnobs.villager = on;
  heldCellKnobs.nookBlows = on;
  heldCellKnobs.noWallsHeld = on;
  heldCellKnobs.heldFirst = on;
  fightOnKnobs.on = on;
}

before(async () => {
  arena = await openArena("CrowdBot22b");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  console.log(`ZC22B difficulty: ${await arena.cmd("difficulty")}`);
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

/** The run's kit at 137.15 min (its observation there; the hotbar in the run's order), food `food`. */
async function kit(food: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  // The hotbar as the run's: iron_sword (216 uses), rotten_flesh 4, arrow 2, stone_pickaxe (129), cooked_mutton 2,
  // cobblestone 64, cooked_beef 21, stone_pickaxe (1), cobblestone 64.
  await arena.cmd(`item replace entity {bot} hotbar.0 with ${worn("iron_sword", 216, 250)}`);
  await arena.cmd("item replace entity {bot} hotbar.1 with minecraft:rotten_flesh 4");
  await arena.cmd("item replace entity {bot} hotbar.2 with minecraft:arrow 2");
  await arena.cmd(`item replace entity {bot} hotbar.3 with ${worn("stone_pickaxe", 129, 131)}`);
  await arena.cmd("item replace entity {bot} hotbar.4 with minecraft:cooked_mutton 2");
  await arena.cmd("item replace entity {bot} hotbar.5 with minecraft:cobblestone 64");
  await arena.cmd("item replace entity {bot} hotbar.6 with minecraft:cooked_beef 21");
  await arena.cmd(`item replace entity {bot} hotbar.7 with ${worn("stone_pickaxe", 1, 131)}`);
  await arena.cmd("item replace entity {bot} hotbar.8 with minecraft:cobblestone 64");
  await eventually(() => bot.inventory.slots[44]?.name === "cobblestone", "the hotbar", 8000);
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 33, 250)}`);
  await arena.cmd("give {bot} minecraft:iron_pickaxe 1");
  await arena.cmd(`give {bot} ${worn("stone_sword", 98, 131)}`);
  await arena.cmd(`give {bot} ${worn("flint_and_steel", 63, 64)}`);
  await arena.cmd(`give {bot} ${worn("leather_helmet", 47, 55)}`);
  await arena.cmd("give {bot} minecraft:shield 1");
  await arena.cmd("give {bot} minecraft:shield 1");
  const rest: Array<[string, number]> = [
    ["clay_ball", 52], ["coal", 20], ["cooked_porkchop", 17], ["spruce_log", 15], ["flint", 10], ["raw_iron", 3], ["spruce_door", 3],
    ["spruce_planks", 3], ["spruce_boat", 2], ["crafting_table", 1], ["furnace", 1], ["iron_ingot", 1], ["water_bucket", 1]
  ];
  for (const [item, n] of rest) await h.give(item, n);
  await arena.cmd(`item replace entity {bot} armor.head with ${worn("iron_helmet", 153, 165)}`);
  await arena.cmd(`item replace entity {bot} armor.chest with ${worn("iron_chestplate", 220, 240)}`);
  await arena.cmd(`item replace entity {bot} armor.legs with ${worn("iron_leggings", 205, 225)}`);
  await arena.cmd(`item replace entity {bot} armor.feet with ${worn("iron_boots", 175, 195)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 317, 336)}`);
  await eventually(() => bot.inventory.slots[5]?.name === "iron_helmet" && bot.inventory.slots[8]?.name === "iron_boots" && bot.inventory.slots[45]?.name === "shield", "the armour and the shield", 8000);
  if (bot.quickBarSlot === 0) bot.setQuickBarSlot(1);
  bot.setQuickBarSlot(0);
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

/** At the walk's start with the kit; the reflexes on, the walk west to the case's spot lays the trail. */
async function walkIn(at: { x: number; y: number; z: number }, yaw: number): Promise<number> {
  const bot = arena.bot;
  await ow(`tp {bot} ${WALK_FROM.x} ${WALK_FROM.y} ${WALK_FROM.z} 180 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - WALK_FROM.x) < 0.1 && Math.abs(bot.entity.position.z - WALK_FROM.z) < 0.1, "at the walk's start", 10000);
  forgetCaution(bot);
  forgetCave(bot);
  forgetCaveCues(bot);
  forgetSpawners(bot);
  // 22e2 (docs/phases/22e2.md, part C; 22e's open question 9): nothing of an earlier rep's furnace (the cook reflex's loads: z22b's
  // `full` line rep 3 walked in to the furnace an earlier rep had left).
  forgetCooking(bot);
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
  stop(): void;
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const deaths0 = deaths;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?");
  const w: Watch = { t0, lines: [], ticks: [], minHealth: bot.health, hits: 0, shieldHits: 0, died: false, stop: () => undefined };
  let tick = 0;
  const onTick = (): void => {
    if (!LOG || tick++ % 2 !== 0 || Date.now() - t0 > 14000 || !bot.entity) return;
    const dig = (bot as unknown as { targetDigBlock?: { position: Vec3 } }).targetDigBlock;
    const near = Object.values(bot.entities).filter((e) => e !== bot.entity && e.position && (e.name === "zombie" || e.name === "zombie_villager") && e.position.distanceTo(bot.entity.position) < 4).map((e) => `z(${r1(e.position.x)},${r1(e.position.y)},${r1(e.position.z)})`);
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
    on<{ name: string; why: string }>("reaction_start", (d) => void w.lines.push(`${at()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 200)}`)),
    on<{ name: string; outcome: string }>("reaction_end", (d) => void w.lines.push(`${at()} end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 900)}`)),
    on<string>("walls", (line) => void w.lines.push(`${at()} walls: ${String(line).slice(0, 600)}`)),
    on<string>("pillar", (line) => void w.lines.push(`${at()} pillar: ${String(line).slice(0, 160)}`)),
    on<unknown>("flight_dead_end", (d) => void w.lines.push(`${at()} flight_dead_end ${JSON.stringify(d).slice(0, 300)}`)),
    on<unknown>("flight_plan", (d) => void w.lines.push(`${at()} flight_plan ${JSON.stringify(d).slice(0, 300)} at ${where()}`)),
    on<unknown>("health", () => {
      if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
      if (bot.health < lastHealth - 0.01) {
        w.hits += 1;
        if (bot.usingHeldItem) w.shieldHits += 1;
        w.lines.push(`${at()} hurt ${r1(lastHealth)} to ${r1(bot.health)} at ${where()}${bot.usingHeldItem ? " (shield up)" : ""}`);
      }
      lastHealth = bot.health;
    })
  ];
  w.stop = () => {
    for (const off of offs) off();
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
  const data = { died: w.died, minHealth: r1(w.minHealth), hits: w.hits, shieldHits: w.shieldHits, way, health: w.died ? 0 : r1(bot.health), end: bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?", ...extra, lines: w.lines, ...(LOG ? { ticks: w.ticks } : {}) };
  console.log(`MEASURE ${TAG} ${arm} ${name} ${rep} ${JSON.stringify(data)}`);
}

async function crowdCase(name: string, arm: string, rep: number): Promise<void> {
  const bot = arena.bot;
  const setup = SETUPS[name];
  if (!setup) throw new Error(`no case ${name}`);
  await quiet();
  applyArm(arm);
  // The run's night (505 s to the day).
  await arena.cmd("time set 13900");
  await placeBack();
  await ow(`tp {bot} ${WALK_FROM.x} ${WALK_FROM.y} ${WALK_FROM.z} 90 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - WALK_FROM.x) < 0.1, "at the walk's start", 10000);
  await kit(16);
  const trail = await walkIn(START, START_YAW);
  if (setup.health < 20) await healthTo(setup.health);
  await arena.cmd("effect clear {bot}");
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  const reflexes = arena.body.reflexes as unknown as { trail: unknown[] };
  const trailOf = reflexes.trail.slice();
  if (PRE_MS > 0) {
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    await arena.cmd("effect give {bot} minecraft:resistance 30 255 true");
  }
  const w = watch();
  for (const z of ZOMBIES) await summon("zombie", z, "IsBaby:0b");
  for (const v of VILLAGERS) await summon("zombie_villager", v, "IsBaby:0b");
  for (const s of SKELETONS) await summon("skeleton", s);
  if (PRE_MS > 0) {
    await sleep(PRE_MS);
    await arena.cmd("effect clear {bot} minecraft:resistance");
    arena.body.reflexes.start();
    reflexes.trail = trailOf;
    w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s the reflexes on (the mobs ${PRE_MS} ms at the bot before)`);
  }
  const alive = async (): Promise<number> => {
    const out = await ow(`execute if entity @e[tag=${TAG},type=!minecraft:skeleton]`).catch(() => "");
    const m = /(\d+)/.exec(out);
    return /passed/i.test(out) && m ? Number(m[1]) : 0;
  };
  let left = ZOMBIES.length + VILLAGERS.length;
  try {
    while (Date.now() - w.t0 < CASE_MS && bot.health > 0) {
      await sleep(500);
      left = await alive();
      // All the crowd dead and the bot unhurt for a while: the case is over.
      if (left === 0) break;
    }
  } finally {
    arena.body.interrupt("the case's end");
    await quiet();
    await sleep(800);
    w.stop();
    result(name, arm, rep, w, { trail, crowdLeft: left, seconds: r1((Date.now() - w.t0) / 1000) });
    await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
    if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  }
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const name of CASES) {
    for (const arm of ARMS) {
      test(`${name} ${arm} ${rep}: z22b's cave, four zombies and a zombie villager at hand, health ${SETUPS[name]?.health}, full iron`, { timeout: 300_000 }, async () => {
        await crowdCase(name, arm, rep);
      });
    }
  }
}
