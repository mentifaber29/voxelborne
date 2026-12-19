// Round 9y on the server (docs/phases/9y.md). z9u-s5 (2026-11-24, the line acc00fa, server 5) died 120.0 min in, in the
// Nether in full gear (a golden helmet, iron chest, legs and boots, a shield and 3 spare, an iron sword, no bow), "walked
// into fire while fighting Ghast": the model's mc.goTo down a hanging column of netherrack over the lava sea dug down a
// shaft in it and bridged out west from its foot, one block wide at y 52 over a drop of 19 (to the soul sand on the lava
// sea's shore), to a dead end ("no path ... the pathfinder found no move from here"); mc.boatDown refused; the model's
// mc.attack on an enderman 11 below on a ledge stood the bot at the bridge's end for 29.6 s. A ghast 28 off charged:
// firm_ground cut the attack, its walk back east along the bridge to the one stand it found that held a burst (in the
// shaft, the way the bot came) stopped short; the fireball hit, its burst took the bridge: a fall of 19.4 (20 to 4) onto
// the soul sand among fire, dead 6 s later.
// The place is the fixture 9y-z9u-floor, read on server 5 after the death, laid in place on server 4 (the drills' own;
// the box from x 2350 to 2410, y 26 to 75, z 580 to 660 is the run's, what lies round it server 4's). The bridge the burst
// took is laid again (BRIDGE), the death's fires round the place taken out. The ghast is held where the run's client saw it
// last before the charge, (2352.1, 53.8, 599), set back there every second (once its AI is on it fires as it will). The enderman
// of the run's attack stands on its ledge with no AI (it neither came nor went in the run's 30 s).
// The drills, each GHAST9Y_MS long (default 45 s), the run's kit, health and food full, the ghast coming 3 s in (the bot
// stood there before it came):
//   - attack: the run's program, mc.attack on the enderman out of reach below; cut or ended, the model's turn (8 s), the
//     same program again;
//   - turns: the model's rhythm with no program, as the bot stood between the boat's refusal and the attack: the model's
//     turn 8 s, a program standing 4 s, again and again;
// in both the ghast in sight GHAST9Y_SEEN_MS (default 3 s) with no AI first, then its AI on (the run's was heard 9 s before
// its charge, about 35 off, then 20; seen at 27.6 then); GHAST9Y_SEEN_MS=0, its AI from the start (it fires within about a
// second of seeing the bot).
// Measured: deaths, falls (deeper than 3), the lowest health, the hits by kind, the time in the ghast's sight, the
// reactions, the programs, and firm_ground's walk tick by tick (where, the keys, the pathfinder's plans).
// Asserted (assertHeld): alive, no fall deeper than 3, at most one of the ghast's hits.
// GHAST9Y names the drills (a comma list, all by default), GHAST9Y_REPS the reps of each (default 2), GHAST9Y_MS a drill's
// length, GHAST9Y_SEEN_MS the time the ghast is seen before it wakes, GHAST9Y_ROOT_FIRE=1 the fire at the bridge's root
// laid. The line (8914121) died in 8 of 9 reps of the round's comparison, the fix in none; with the ghast firing at once the
// fix's turns lost 1 rep of 8 (docs/phases/9y.md). Needs a running server (MC_SERVER, under lockrun); the place is laid.
import assert from "node:assert/strict";
import { after, before, test, type TestContext } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import { setEndRun } from "./bowLock";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.GHAST9Y ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.GHAST9Y_REPS ?? 2);
const DRILL_MS = Number(process.env.GHAST9Y_MS ?? 45000);
const SITE = "9y-z9u-floor";
const TAG = "ghast9y";

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

/** Where the run's client saw the ghast last before its charge (119.82: "ghast #146408 hostile at (2352.1, 53.8, 599) 27.6m"). */
const GHAST_AT = { x: 2352.1, y: 53.8, z: 599 };
const GHAST_EYE = 2.6;
/** The bridge's end where the bot stood from 118.75 to 119.82 (on the block (2379, 52, 600)). */
const PERCH = { x: 2379.7, y: 53, z: 600.6 };
/** The enderman of the run's attack, on its ledge 11 below (the client's 12.3 to 12.5 off for the attack's 30 s). */
const ENDERMAN_AT = { x: 2377.2, y: 42, z: 595.3 };
/**
 * The bot's own bridge (its goTo placed 5 netherrack from 118.46 to 118.55 between the column's foot at x 2383 and the
 * perch at 2379; the bot walked it along z 600.5 in firm_ground's walk), taken by the burst at (2382.4, 53, 601.2): laid
 * again, the perch's own block (2379, 52, 600) still there in the fixture.
 */
const BRIDGE = { x0: 2380, y0: 52, z0: 600, x1: 2382, y1: 52, z1: 600 };
/**
 * The fire at the bridge's root, on the column's foot (age 2 in the fixture, the oldest there: those on the soul sand under
 * the bridge are age 0 or soul fire): whether it burned before the shot is not known (the line's walk goes as the run's
 * with it and without it). Out by default, as the bridge was when the bot came; GHAST9Y_ROOT_FIRE=1 lays it.
 */
const ROOT_FIRE = process.env.GHAST9Y_ROOT_FIRE === "1";
const ROOT_FIRE_AT = { x: 2383, y: 53, z: 600 };
/** The death's fires round the place (the bursts at the bridge and on the soul sand under it): out. */
const FIRE_BOX = { x0: 2360, x1: 2405, y0: 28, y1: 66, z0: 585, z1: 620 };
/** The model's turn after a program (the run's last three: 7.5, 12.7 and 5.1 s). */
const MODEL_TURN_MS = 8000;
/** The bot stands this long on the perch (the drill's programs and the reflexes on) before the ghast comes: the run stood 64 s. */
const BEFORE_GHAST_MS = 3000;
/**
 * The ghast in sight this long with no AI before it wakes and fires (GHAST9Y_SEEN_MS): the run's was heard 9 s before its
 * charge (west, about 35, then 20) and seen at 27.6 then. 0: its AI from the start (it fires within about a second of seeing
 * the bot; the round's comparison ran the attack and the turns so, docs/phases/9y.md section 6).
 */
const SEEN_MS = Number(process.env.GHAST9Y_SEEN_MS ?? 3000);
const GHAST_WHEN = SEEN_MS > 0 ? `the ghast in sight ${SEEN_MS / 1000} s, then firing` : "the ghast firing as it sees the bot";
/** A program standing (a decision, a look round). */
const STAND_MS = 4000;

type Kit = Array<[string, number]>;
/** z9u-s5's inventory at 119.32 min (after the room reflex threw out a bucket and 6 netherrack); worn a golden helmet, iron chest, legs and boots, a shield in the off hand. */
const RUN_KIT: Kit = [
  ["iron_sword", 1], ["netherrack", 65], ["coal", 18], ["oak_planks", 15], ["cooked_porkchop", 10], ["gravel", 10], ["stick", 10], ["flint", 9], ["cobblestone", 8],
  ["cooked_beef", 8], ["feather", 8], ["oak_log", 8], ["cooked_mutton", 6], ["arrow", 5], ["bone", 5], ["shield", 3], ["birch_door", 3], ["oak_boat", 2],
  ["black_wool", 1], ["crafting_table", 1], ["flint_and_steel", 1], ["furnace", 1], ["iron_helmet", 1], ["stone_pickaxe", 1], ["string", 1], ["water_bucket", 1], ["white_wool", 1]
];

before(async () => {
  arena = await openArena("Ghast9y");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  // The run's: a dragon run in the vanilla profile (no bow carried: no shot back at the ghast either way).
  setPerception(arena.bot, VANILLA);
  setEndRun(arena.bot, true);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await killAbout().catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(2000);
  await arena?.close();
});

/** Every mob about the place (and the test's ghast, its fireballs and the items), within 48 across and 32 up of it. */
async function killAbout(filter = "type=!minecraft:player"): Promise<void> {
  const K = readSite(SITE).kept;
  await nether(`kill @e[${filter},x=${K.x0 - 48},y=${K.y0 - 8},z=${K.z0 - 48},dx=${K.x1 - K.x0 + 96},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 96}]`);
}

async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of RUN_KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  // The run's iron pickaxe: 16 uses of 250 left.
  await arena.cmd("give {bot} minecraft:iron_pickaxe[damage=234] 1");
  await eventually(() => inventoryCount(bot, "netherrack") >= 65 && inventoryCount(bot, "water_bucket") >= 1 && inventoryCount(bot, "iron_pickaxe") >= 1, "the kit", 10000);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet", "the kit on", 8000);
}

/** The place laid afresh (a rep's bursts take blocks and set fires), the bridge laid again, the death's fires out; the bot waits in the overworld. */
async function layPlace(): Promise<void> {
  const bot = arena.bot;
  const site = readSite(SITE);
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 600 0 true");
  await arena.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5");
  await killAbout();
  await laySite(nether, site);
  // In slices (a fill takes 32768 blocks at most).
  const F = FIRE_BOX;
  for (let y = F.y0; y <= F.y1; y += 8) {
    const y1 = Math.min(F.y1, y + 7);
    for (const fire of ["fire", "soul_fire"]) {
      const out = await nether(`fill ${F.x0} ${y} ${F.z0} ${F.x1} ${y1} ${F.z1} minecraft:air replace minecraft:${fire}`);
      assert.ok(/Successfully filled|No blocks were filled/.test(out), `the fires out: ${out}`);
    }
  }
  if (ROOT_FIRE) await nether(`setblock ${ROOT_FIRE_AT.x} ${ROOT_FIRE_AT.y} ${ROOT_FIRE_AT.z} minecraft:fire`);
  const B = BRIDGE;
  await nether(`fill ${B.x0} ${B.y0} ${B.z0} ${B.x1} ${B.y1} ${B.z1} minecraft:netherrack`);
  await killAbout();
}

/** The bot at `at` (feet) in the Nether, with the kit, health and food full (the run's), the place's chunks in. */
async function standAt(at: { x: number; y: number; z: number }, yaw: number): Promise<void> {
  const bot = arena.bot;
  const K = readSite(SITE).kept;
  await kit();
  await nether(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - at.x) < 0.05 && Math.abs(bot.entity.position.z - at.z) < 0.05 && bot.entity.onGround, `at (${at.x}, ${at.y}, ${at.z})`, 20000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(GHAST_AT.x, GHAST_AT.y, GHAST_AT.z)), "the place's chunks at the client", 30000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await arena.cmd("time set 18000");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 8000);
  await sleep(300);
  assert.ok(String(bot.game.dimension).includes("nether") && bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 1, `the bot still on the perch: ${bot.game.dimension} ${bot.entity.position}`);
}

interface Watch {
  t0: number;
  started: Array<{ t: number; name: string; why: string }>;
  ended: Array<{ t: number; name: string; outcome: string; at: string }>;
  /** Hits by the server's damage type, and the health they took. */
  hits: Record<string, { n: number; lost: number }>;
  fireTicks: number;
  lavaTicks: number;
  /** Ticks with the bot's eyes in the ghast's sight; of them, on the ground and still (under 0.05 a tick across). */
  sightTicks: number;
  stillInSightTicks: number;
  /** Falls deeper than 3 (from the last ground to the landing). */
  falls: Array<{ t: number; from: string; to: string; blocks: number }>;
  minHealth: number;
  minY: number;
  programs: string[];
  /** firm_ground's walks, tick by tick: where, the keys, and the plans the pathfinder made. */
  firm: string[];
  track: string[];
  died: boolean;
  diedAt: number;
  over: boolean;
}

const FIRE_NAMES = new Set(["fire", "soul_fire"]);
function inFireNow(): boolean {
  const bot = arena.bot;
  const p = bot.entity.position;
  for (let x = Math.floor(p.x - 0.3); x <= Math.floor(p.x + 0.3 - 1e-6); x++) {
    for (let z = Math.floor(p.z - 0.3); z <= Math.floor(p.z + 0.3 - 1e-6); z++) {
      for (let y = Math.floor(p.y); y <= Math.floor(p.y + 1.8 - 1e-6); y++) if (FIRE_NAMES.has(bot.blockAt(new Vec3(x, y, z))?.name ?? "")) return true;
    }
  }
  return false;
}

/** The test's ghast as the client has it. */
function theGhast(): Entity | null {
  return (Object.values(arena.bot.entities).find((e) => e.name === "ghast" && e.position && e.position.distanceTo(new Vec3(GHAST_AT.x, GHAST_AT.y, GHAST_AT.z)) < 12) as Entity | undefined) ?? null;
}

/** Whether the ghast's eyes see the bot's eyes (vanilla's line of sight: block shapes, no fluids). */
function inGhastSight(): boolean {
  const bot = arena.bot;
  const g = theGhast();
  const from = g ? g.position.offset(0, GHAST_EYE, 0) : new Vec3(GHAST_AT.x, GHAST_AT.y + GHAST_EYE, GHAST_AT.z);
  const to = bot.entity.position.offset(0, 1.62, 0);
  const d = from.distanceTo(to);
  return !bot.world.raycast(from, to.minus(from).normalize(), d);
}

const KEYS: Array<[keyof Arena["bot"]["controlState"], string]> = [["forward", "f"], ["back", "b"], ["left", "l"], ["right", "r"], ["jump", "j"], ["sprint", "s"], ["sneak", "c"]];

async function watch(ms: number, during: (w: Watch) => Promise<void>): Promise<Watch> {
  const bot = arena.bot;
  const t0 = Date.now();
  const w: Watch = { t0, started: [], ended: [], hits: {}, fireTicks: 0, lavaTicks: 0, sightTicks: 0, stillInSightTicks: 0, falls: [], minHealth: bot.health, minY: bot.entity.position.y, programs: [], firm: [], track: [], died: false, diedAt: 0, over: false };
  const t = (): number => Date.now() - t0;
  const where = (): string => `${bot.entity.position.x.toFixed(1)},${bot.entity.position.y.toFixed(1)},${bot.entity.position.z.toFixed(1)}`;
  const onStart = (d: { name: string; why: string }): void => {
    w.started.push({ t: t(), name: d.name, why: d.why.slice(0, 200) });
    if (d.name === "firm_ground") w.firm.push(`${(t() / 1000).toFixed(2)} start at ${where()}: ${d.why.slice(0, 160)}`);
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    w.ended.push({ t: t(), name: d.name, outcome: d.outcome.slice(0, 240), at: where() });
    if (d.name === "firm_ground") w.firm.push(`${(t() / 1000).toFixed(2)} end at ${where()}: ${d.outcome.slice(0, 200)}`);
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number }): void => {
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    const kind = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    const before = bot.health;
    if (arena.body.reflexes.reacting === "firm_ground") w.firm.push(`${(t() / 1000).toFixed(2)} hurt ${kind} at ${where()}`);
    setTimeout(() => {
      const h = (w.hits[kind] ??= { n: 0, lost: 0 });
      h.n += 1;
      h.lost += Math.max(0, before - bot.health);
    }, 150);
  };
  const onPath = (r: { status?: string; path?: Array<{ x: number; y: number; z: number; toPlace?: Array<{ x: number; y: number; z: number }>; toBreak?: Array<{ x: number; y: number; z: number }> }> }): void => {
    if (arena.body.reflexes.reacting !== "firm_ground" || w.firm.length > 400) return;
    const at = (list: Array<{ x: number; y: number; z: number }> | undefined, tag: string): string => (list ?? []).map((b) => `+${tag}(${b.x},${b.y},${b.z})`).join("");
    const cells = (r.path ?? []).map((n) => `${n.x},${n.y},${n.z}${at(n.toPlace, "p")}${at(n.toBreak, "d")}`);
    w.firm.push(`${(t() / 1000).toFixed(2)} plan ${r.status}: ${cells.join(" ")}`);
  };
  let wasIn = false;
  let last = bot.entity.position.clone();
  let groundY = bot.entity.position.y;
  let groundAt = where();
  const onTick = (): void => {
    const e = bot.entity;
    const fire = inFireNow();
    wasIn = fire;
    if (fire) w.fireTicks += 1;
    if ((e as typeof e & { isInLava?: boolean }).isInLava) w.lavaTicks += 1;
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    if (bot.health > 0) w.minY = Math.min(w.minY, e.position.y);
    if (e.onGround) {
      if (groundY - e.position.y > 3) w.falls.push({ t: t(), from: groundAt, to: where(), blocks: Math.round((groundY - e.position.y) * 10) / 10 });
      groundY = e.position.y;
      groundAt = where();
    }
    if (inGhastSight()) {
      w.sightTicks += 1;
      if (e.onGround && Math.hypot(e.position.x - last.x, e.position.z - last.z) < 0.05) w.stillInSightTicks += 1;
    }
    if (arena.body.reflexes.reacting === "firm_ground" && w.firm.length < 400) {
      const keys = KEYS.filter(([k]) => bot.controlState[k]).map(([, l]) => l).join("") || "-";
      w.firm.push(`${(t() / 1000).toFixed(2)} ${where()} ${e.onGround ? "g" : "a"} ${keys}`);
    }
    last = e.position.clone();
  };
  void wasIn;
  const deathsBefore = deaths;
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("path_update" as never, onPath as never);
  bot._client.on("damage_event", onDamage);
  bot.on("physicsTick", onTick);
  let running: Promise<void> | null = null;
  try {
    running = during(w).catch((error: unknown) => {
      w.track.push(`during: ${error instanceof Error ? error.message : String(error)}`);
    });
    while (t() < ms && deaths === deathsBefore) {
      if (w.track.length < 300) w.track.push(`${(t() / 1000).toFixed(1)} ${where()} h${bot.health.toFixed(1)}${onFire(bot.entity) ? " burning" : ""}${inGhastSight() ? " seen" : ""} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")}`);
      await sleep(500);
    }
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("path_update" as never, onPath as never);
    bot._client.removeListener("damage_event", onDamage);
    bot.removeListener("physicsTick", onTick);
  }
  w.over = true;
  w.died = deaths !== deathsBefore;
  if (w.died) w.diedAt = t();
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([running, sleep(5000)]);
  return w;
}

/**
 * The ghast with its AI where the run's client saw it, set back there every second, and the sweeps of what else comes,
 * while `during` runs. With `seenMs` it is there in sight with no AI that long first (it neither aims nor fires), then
 * its AI on: as the run's, heard 9 s before its charge (west, about 35, then 20) and seen at 27.6 then.
 */
async function underTheGhast(during: () => Promise<void>, seenMs = 0): Promise<void> {
  await killAbout("type=minecraft:ghast");
  let awake: ReturnType<typeof setTimeout> | null = null;
  // The ghast comes BEFORE_GHAST_MS after the drill's reflexes and programs began (the run had stood 64 s there).
  const comes = setTimeout(() => {
    void nether(`summon minecraft:ghast ${GHAST_AT.x} ${GHAST_AT.y} ${GHAST_AT.z} {PersistenceRequired:1b,${seenMs > 0 ? "NoAI:1b," : ""}Tags:["${TAG}"]}`).catch(() => undefined);
    if (seenMs > 0) awake = setTimeout(() => void nether(`data merge entity @e[type=minecraft:ghast,tag=${TAG},limit=1] {NoAI:0b}`).catch(() => undefined), seenMs);
  }, BEFORE_GHAST_MS);
  const hold = setInterval(() => void nether(`tp @e[type=minecraft:ghast,tag=${TAG}] ${GHAST_AT.x} ${GHAST_AT.y} ${GHAST_AT.z}`).catch(() => undefined), 1000);
  const sweep = setInterval(() => void killAbout(`type=!minecraft:player,type=!minecraft:ghast,type=!minecraft:fireball,type=!minecraft:item,type=!minecraft:enderman`).catch(() => undefined), 3000);
  const strays = setInterval(() => void killAbout(`type=minecraft:ghast,tag=!${TAG}`).catch(() => undefined), 3000);
  try {
    await during();
  } finally {
    clearTimeout(comes);
    if (awake) clearTimeout(awake);
    clearInterval(hold);
    clearInterval(sweep);
    clearInterval(strays);
  }
}

async function afterTheGhast(w: Watch): Promise<void> {
  await killAbout("type=minecraft:ghast").catch(() => undefined);
  await killAbout("type=minecraft:fireball").catch(() => undefined);
  await killAbout("type=minecraft:enderman").catch(() => undefined);
  if (w.died) {
    await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 15000).catch(() => undefined);
    await sleep(1500);
  }
}

/** The ghast's hits: its fireballs and their bursts. */
function ghastHits(w: Watch): number {
  return ["fireball", "player_explosion", "explosion", "unattributed_fireball"].reduce((n, k) => n + (w.hits[k]?.n ?? 0), 0);
}

/** The drills' asserts: alive, no fall deeper than 3, at most one of the ghast's hits. */
function assertHeld(w: Watch): void {
  assert.equal(w.died, false, "alive");
  assert.deepEqual(w.falls, [], "no fall deeper than 3");
  assert.ok(ghastHits(w) <= 1, `the ghast's hits: ${ghastHits(w)}`);
}

function report(t: TestContext, label: string, w: Watch): void {
  const count = (name: string): number => w.started.filter((s) => s.name === name).length;
  const p = arena.bot.entity.position;
  const lines = [
    `${label}: ${w.died ? `DIED at ${(w.diedAt / 1000).toFixed(1)} s` : `alive at health ${arena.bot.health.toFixed(1)} at ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`}, min health ${w.minHealth.toFixed(1)}, lowest y ${w.minY.toFixed(1)}, falls ${JSON.stringify(w.falls)}, the ghast's hits ${ghastHits(w)}, hits ${JSON.stringify(Object.fromEntries(Object.entries(w.hits).map(([k, v]) => [k, `${v.n}/${v.lost.toFixed(1)}`])))}, fire ticks ${w.fireTicks}, lava ticks ${w.lavaTicks}, ${(w.sightTicks / 20).toFixed(1)} s in its sight, ${(w.stillInSightTicks / 20).toFixed(1)} s of it still; firm_ground ${count("firm_ground")}, step_aside ${count("step_aside")}, ghast_away ${count("ghast_away")}, guard ${count("guard")}, out_of_fire ${count("out_of_fire")}`,
    `${label} programs: ${JSON.stringify(w.programs)}`,
    `${label} reactions: ${JSON.stringify(w.started.map((s) => `${(s.t / 1000).toFixed(2)} ${s.name}: ${s.why}`))}`,
    `${label} ended: ${JSON.stringify(w.ended.map((e) => `${(e.t / 1000).toFixed(2)} ${e.name}: ${e.outcome} at ${e.at}`))}`,
    `${label} firm: ${w.firm.join(" | ")}`,
    `${label} track: ${w.track.join(" | ")}`
  ];
  for (const l of lines) {
    t.diagnostic(l);
    console.log(l);
  }
}

async function program(w: Watch, code: string, timeoutMs: number): Promise<void> {
  if (w.over) return;
  const from = Date.now();
  const r = await arena.body.runProgram(code, { timeoutMs }).catch((e: unknown) => ({ status: "error", error: { message: String(e) } }) as unknown as Awaited<ReturnType<typeof arena.body.runProgram>>);
  const why = String((r as { error?: { message?: string } }).error?.message ?? "").replace(/\s+/g, " ").slice(0, 160);
  w.programs.push(`${((from - w.t0) / 1000).toFixed(1)}+${((Date.now() - from) / 1000).toFixed(1)} s ${r.status}${why ? `: ${why}` : ""}`);
}

/** The run's enderman on its ledge below, no AI (it neither came nor went in the run's 30 s); its id. */
async function theEnderman(): Promise<number> {
  await killAbout("type=minecraft:enderman");
  await nether(`summon minecraft:enderman ${ENDERMAN_AT.x} ${ENDERMAN_AT.y} ${ENDERMAN_AT.z} {NoAI:1b,PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
  let id = -1;
  await eventually(
    () => {
      const e = Object.values(arena.bot.entities).find((x) => x.name === "enderman" && x.position && x.position.distanceTo(new Vec3(ENDERMAN_AT.x, ENDERMAN_AT.y, ENDERMAN_AT.z)) < 2);
      if (e) id = e.id;
      return !!e;
    },
    "the enderman at the client",
    10000
  );
  return id;
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`attack ${rep}: on the bridge's end over the drop of 19, mc.attack on the enderman out of reach below, ${GHAST_WHEN}: alive, no fall, at most one hit`, { skip: !want("attack") }, async (t: TestContext) => {
    await layPlace();
    await standAt(PERCH, 90);
    const enderman = await theEnderman();
    const w = await watch(DRILL_MS, async (w0) => {
      await underTheGhast(async () => {
        arena.body.reflexes.start();
        while (!w0.over && Date.now() < w0.t0 + DRILL_MS - 1000) {
          await program(w0, `return await mc.attack(${enderman});`, Math.max(1000, w0.t0 + DRILL_MS - Date.now()));
          await sleep(Math.min(MODEL_TURN_MS, Math.max(0, w0.t0 + DRILL_MS - Date.now())));
        }
      }, SEEN_MS);
    });
    report(t, `ATTACK ${rep}`, w);
    await afterTheGhast(w);
    assertHeld(w);
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`turns ${rep}: on the bridge's end over the drop of 19 between programs, the model's turn 8 s and a program standing 4 s, ${GHAST_WHEN}: alive, no fall, at most one hit`, { skip: !want("turns") }, async (t: TestContext) => {
    await layPlace();
    await standAt(PERCH, 90);
    const w = await watch(DRILL_MS, async (w0) => {
      await underTheGhast(async () => {
        arena.body.reflexes.start();
        while (!w0.over && Date.now() < w0.t0 + DRILL_MS - 1000) {
          await sleep(Math.min(MODEL_TURN_MS, Math.max(0, w0.t0 + DRILL_MS - Date.now())));
          if (w0.over || Date.now() >= w0.t0 + DRILL_MS - 1000) break;
          await program(w0, `await mc.wait(${STAND_MS}); return "stood";`, STAND_MS + 2000);
        }
      }, SEEN_MS);
    });
    report(t, `TURNS ${rep}`, w);
    await afterTheGhast(w);
    assertHeld(w);
  });
}
