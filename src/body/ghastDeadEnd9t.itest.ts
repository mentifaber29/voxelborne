// Round 9t on the server (docs/phases/9t.md). z9p-s4 (2026-11-24, the line a9ee15c, server 4) died 231.94 min in, in the
// Nether in full gear (a golden helmet, iron chest, legs and boots, a shield, a stone sword), "walked into fire while
// fighting Ghast": mc.findFortress's leg north ended at a dead end on the lava sea's west shore, a wedge of netherrack
// between a lava stream (north) and the sea (east), the way in a strip one block wide between the two. A ghast over the
// sea about 33 east fired every 3 s for 36 s: the search stood at the dead end for the model's decision twice (3 hits and
// the fires under the bot), the step aside dodged back and forth in the same few cells of the shore across the ghast's line
// (each burst's fire left there), then found no cell clear of the fire and stood with the shield, a meal for the burning
// cut the model's walk away; health 20 to 0.
// The place is the fixture 9t-z9p-ghast, read on server 4 after the death (the run's own world; dumpSite.ts), laid in
// place again there. The fires of the death in the wedge (28, ages 0 to 11) are taken out for the dead end as the bot came
// to it; the craters of the bursts stay. The ghast is held where the run's client saw it all the 36 s, (1740.5, 32, 1459.5),
// a block higher (y 33: a ghast takes a player as its target only within 4 of its height, the bot stands at 36 to 37),
// its AI on, set back there every second (it fires as it will).
// The drills, each GHAST9T_MS long (default 60 s), the run's kit, food 19 with no saturation (as in the run: slow healing):
//   - search: the model's rhythm with the real search: mc.findFortress from the dead end as the ghast comes (the navigator a
//     stub that takes 4 s a decision and gives no answer: the rule decides, as the run's model calls were cut; the ghast's
//     first shots come while the search stands for it); cut or ended, the model's turn (8 s, the reflexes free), then the
//     search again;
//   - turns: the model's rhythm without the search, as from 231.39 (the search cut, the model thinking): the bot between
//     programs at the dead end as the ghast comes, the model's turn 8 s, a program standing 4 s (a decision, wherever the bot
//     is then), again and again.
// Measured: deaths, the lowest health, the hits by kind (the ghast's fireballs and bursts, in fire, on fire, lava), the
// time in the ghast's sight and the time stood still in it, the reactions, the fires stepped into, the search's trail.
// Asserted (assertKeptMoving): alive, at most one of the ghast's hits, never the shield where the bot stood for want of a
// cell aside. The line (acc00fa) died in all 8 reps of the round's comparison, the fix none (docs/phases/9t.md).
// GHAST9T names the drills (a comma list, all by default), GHAST9T_REPS the reps of each (default 2). Needs a running
// server (MC_SERVER, under lockrun), and the run's world at the place (server 4's) or any: the place is laid.
import assert from "node:assert/strict";
import { after, before, test, type TestContext } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import { setEndRun } from "./bowLock";
import { forgetSearch } from "./fortressSearch";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { setSearchNavigator, type DecisionRequest } from "./searchChoice";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

// 13k: the Nether search asks the navigator only with MC_NETHER_NAVIGATOR=model (the owner's word); this file tests it.
process.env.MC_NETHER_NAVIGATOR ??= "model";

const ONLY = (process.env.GHAST9T ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.GHAST9T_REPS ?? 2);
const DRILL_MS = Number(process.env.GHAST9T_MS ?? 60000);
const SITE = "9t-z9p-ghast";
const TAG = "ghast9t";

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

/** Where the run's client saw the ghast all the 36 s (its feet), a block higher (see the head). */
const GHAST_AT = { x: 1740.5, y: 33, z: 1459.5 };
const GHAST_EYE = 2.6;
/** The dead end: where the leg's walk timed out (231.32, "at 1708,37,1463"), on the floor as it was then (see CRATER). */
const DEAD_END = { x: 1707.9, y: 37, z: 1463.5 };
/**
 * The craters the bursts left at the dead end, filled as the floor was when the bot came (it stood at y 37 there): laid
 * open, the lava stream two north (level 3 at 1707,37,1461) flows into them at the lay's block updates (the run's stood
 * still, never updated after the bursts) and took the bot at once in the first try of this file.
 */
const CRATER = [
  { x0: 1706, y0: 36, z0: 1462, x1: 1709, y1: 36, z1: 1464 },
  { x0: 1709, y0: 35, z0: 1463, x1: 1709, y1: 35, z1: 1463 }
];

/**
 * 12b (the merge's review, server 4): the fixture with the craters filled (their air and the death's fires in them
 * netherrack, as the fills after the lay leave them), so the lay puts the dead end's floor down with the solid blocks,
 * before its lava. Filled only after the lay, a fill that came 10 ticks or more after the lava stream two north was laid (a
 * loaded server) came after the stream's first spread: it ran south into the open craters and over the dead end within about
 * 2 s of the bot's coming, before the ghast's first shot (server 4: the line's tree 2 of 20 cases, the merge with 12b 3 of
 * 24; with a 1.5 s wait before the fill 3 of 3, and 0 of 3 with the craters filled in the lay).
 */
function withCratersFilled(site: SiteFixture): SiteFixture {
  const K = site.kept;
  const netherrack = site.palette.indexOf("minecraft:netherrack");
  assert.ok(netherrack >= 0, "netherrack in the fixture's palette");
  const open = (i: number): boolean => /^minecraft:(air|fire)(\[|$)/.test(site.palette[i] ?? "");
  const rows = site.rows.map(([y, z, runs]): SiteFixture["rows"][number] => {
    const boxes = CRATER.filter((c) => y >= c.y0 && y <= c.y1 && z >= c.z0 && z <= c.z1);
    if (boxes.length === 0) return [y, z, runs];
    const cells: number[] = [];
    for (const [, length, i] of runs) for (let k = 0; k < length; k++) cells.push(i);
    for (const c of boxes) for (let x = c.x0; x <= c.x1; x++) if (open(cells[x - K.x0])) cells[x - K.x0] = netherrack;
    const out: Array<[number, number, number]> = [];
    cells.forEach((i, dx) => {
      const last = out[out.length - 1];
      if (last && last[2] === i) last[1] += 1;
      else out.push([dx, 1, i]);
    });
    return [y, z, out];
  });
  return { ...site, rows };
}

/** The fires of the death in the wedge (ages 0 to 11): out for the dead end as the bot came to it. */
const WEDGE = { x0: 1688, x1: 1713, y0: 32, y1: 40, z0: 1460, z1: 1480 };
/** The model's turn after a program (the run's: 9.5, 8.3 and 4.3 s). */
const MODEL_TURN_MS = 8000;
/** The search's decision with the model (the run's dead end asks: 3.9 and 2.6 s before cut; its leg end 7.3 s). */
const DECISION_MS = 4000;

type Kit = Array<[string, number]>;
/** z9p-s4's inventory at 231.39 min (the brain's "Now"); worn a golden helmet, iron chest, legs and boots, a shield in the off hand. */
const RUN_KIT: Kit = [
  ["stone_sword", 1], ["cobblestone", 64], ["netherrack", 51], ["gravel", 16], ["arrow", 14], ["gold_nugget", 13], ["cooked_porkchop", 12], ["flint", 11], ["bone", 9],
  ["birch_log", 7], ["raw_copper", 7], ["feather", 6], ["birch_door", 3], ["stick", 3], ["stone_pickaxe", 3], ["birch_planks", 2], ["cooked_chicken", 2], ["iron_boots", 1],
  ["rotten_flesh", 2], ["shield", 1], ["blackstone", 1], ["bow", 1], ["cobbled_deepslate", 1], ["crafting_table", 1], ["flint_and_steel", 1], ["furnace", 1],
  ["iron_helmet", 1], ["iron_pickaxe", 1], ["oak_boat", 1], ["water_bucket", 1]
];

before(async () => {
  arena = await openArena("Ghast9t");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  // The run's: a dragon run in the vanilla profile, the bow kept for the End (14 arrows), so no shot back at the ghast.
  setPerception(arena.bot, VANILLA);
  setEndRun(arena.bot, true);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) {
    setSearchNavigator(arena.bot, null);
    setPerception(arena.bot, OPEN);
  }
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
  await eventually(() => inventoryCount(bot, "netherrack") >= 51 && inventoryCount(bot, "water_bucket") >= 1 && inventoryCount(bot, "cooked_porkchop") >= 12, "the kit", 10000);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet", "the kit on", 8000);
}

/** The place laid afresh (the bursts of a rep dig craters and set fires), the death's fires in the wedge out; the bot waits in the overworld. */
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
  await laySite(nether, withCratersFilled(site));
  const W = WEDGE;
  await nether(`fill ${W.x0} ${W.y0} ${W.z0} ${W.x1} ${W.y1} ${W.z1} minecraft:air replace minecraft:fire`);
  for (const c of CRATER) await nether(`fill ${c.x0} ${c.y0} ${c.z0} ${c.x1} ${c.y1} ${c.z1} minecraft:netherrack replace minecraft:air`);
  await killAbout();
}

/** The bot at `at` (feet) in the Nether, with the kit, health full and food 19 with no saturation (the run's), the place's chunks in. */
async function standAt(at: { x: number; y: number; z: number }, yaw: number): Promise<void> {
  const bot = arena.bot;
  const K = readSite(SITE).kept;
  await kit();
  await nether(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - at.x) < 0.05 && Math.abs(bot.entity.position.z - at.z) < 0.05 && bot.entity.onGround, `at (${at.x}, ${at.y}, ${at.z})`, 20000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(GHAST_AT.x, GHAST_AT.y, GHAST_AT.z)), "the place's chunks at the client", 30000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
  await eventually(() => bot.food <= 19, "food 19", 20000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd("time set 18000");
  await eventually(() => bot.health >= 20, "health full", 8000);
  await sleep(300);
  // The lay's lava settled away from the bot (a death here respawns it in the overworld: the drill would watch nothing).
  assert.ok(String(bot.game.dimension).includes("nether") && bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 1, `the bot still at the dead end: ${bot.game.dimension} ${bot.entity.position}`);
}

interface Watch {
  t0: number;
  started: Array<{ t: number; name: string; why: string }>;
  ended: Array<{ t: number; name: string; outcome: string; at: string }>;
  /** Hits by the server's damage type, and the health they took. */
  hits: Record<string, { n: number; lost: number }>;
  fireTicks: number;
  burningTicks: number;
  /** Ticks with the bot's eyes in the ghast's sight; of them, on the ground and still (under 0.05 a tick across). */
  sightTicks: number;
  stillInSightTicks: number;
  /** Each step into a fire, by what had the bot. */
  entries: Record<string, number>;
  lavaTicks: number;
  minHealth: number;
  programs: string[];
  decisions: Array<{ t: number; why: string; at: string }>;
  /** The search's own trail lines (fortressSearch.ts trail). */
  search: string[];
  track: string[];
  died: boolean;
  diedAt: number;
  /** The watch is over (a death or its time): the drill's programs stop (a search left running walked the next drill's bot away). */
  over: boolean;
}

const FIRES = new Set(["fire", "soul_fire"]);
function inFireNow(): boolean {
  const bot = arena.bot;
  const p = bot.entity.position;
  for (let x = Math.floor(p.x - 0.3); x <= Math.floor(p.x + 0.3 - 1e-6); x++) {
    for (let z = Math.floor(p.z - 0.3); z <= Math.floor(p.z + 0.3 - 1e-6); z++) {
      for (let y = Math.floor(p.y); y <= Math.floor(p.y + 1.8 - 1e-6); y++) if (FIRES.has(bot.blockAt(new Vec3(x, y, z))?.name ?? "")) return true;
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

async function watch(ms: number, during: (w: Watch) => Promise<void>): Promise<Watch> {
  const bot = arena.bot;
  const t0 = Date.now();
  const w: Watch = { t0, started: [], ended: [], hits: {}, fireTicks: 0, burningTicks: 0, sightTicks: 0, stillInSightTicks: 0, entries: {}, lavaTicks: 0, minHealth: bot.health, programs: [], decisions: [], search: [], track: [], died: false, diedAt: 0, over: false };
  const t = (): number => Date.now() - t0;
  const where = (): string => `${bot.entity.position.x.toFixed(1)},${bot.entity.position.y.toFixed(1)},${bot.entity.position.z.toFixed(1)}`;
  const onStart = (d: { name: string; why: string }): void => {
    w.started.push({ t: t(), name: d.name, why: d.why.slice(0, 160) });
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    w.ended.push({ t: t(), name: d.name, outcome: d.outcome.slice(0, 200), at: where() });
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number }): void => {
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    const kind = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    const before = bot.health;
    setTimeout(() => {
      const h = (w.hits[kind] ??= { n: 0, lost: 0 });
      h.n += 1;
      h.lost += Math.max(0, before - bot.health);
    }, 150);
  };
  let wasIn = false;
  let last = bot.entity.position.clone();
  const onTick = (): void => {
    const e = bot.entity;
    const fire = inFireNow();
    const by = arena.body.reflexes.reacting ?? (arena.body.busy ? (bot.pathfinder?.isMoving() ? "program" : "program standing") : "-");
    if (fire) w.fireTicks += 1;
    if (fire && !wasIn) w.entries[by] = (w.entries[by] ?? 0) + 1;
    wasIn = fire;
    if ((e as typeof e & { isInLava?: boolean }).isInLava) w.lavaTicks += 1;
    if (onFire(e)) w.burningTicks += 1;
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    if (inGhastSight()) {
      w.sightTicks += 1;
      if (e.onGround && Math.hypot(e.position.x - last.x, e.position.z - last.z) < 0.05) w.stillInSightTicks += 1;
    }
    last = e.position.clone();
  };
  const onSearch = (line: string): void => {
    if (w.search.length < 200) w.search.push(`${(t() / 1000).toFixed(1)} ${String(line).slice(0, 220)}`);
  };
  const deathsBefore = deaths;
  bot.on("fortress_search" as never, onSearch as never);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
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
    bot.removeListener("fortress_search" as never, onSearch as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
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

/** The ghast with its AI where the run's was, set back there every second, and the sweeps of what else comes, while `during` runs. */
async function underTheGhast(during: () => Promise<void>): Promise<void> {
  await killAbout();
  await nether(`summon minecraft:ghast ${GHAST_AT.x} ${GHAST_AT.y} ${GHAST_AT.z} {PersistenceRequired:1b,Tags:["${TAG}"]}`);
  const hold = setInterval(() => void nether(`tp @e[type=minecraft:ghast,tag=${TAG}] ${GHAST_AT.x} ${GHAST_AT.y} ${GHAST_AT.z}`).catch(() => undefined), 1000);
  const sweep = setInterval(() => void killAbout(`type=!minecraft:player,type=!minecraft:ghast,type=!minecraft:fireball,type=!minecraft:item`).catch(() => undefined), 3000);
  const strays = setInterval(() => void killAbout(`type=minecraft:ghast,tag=!${TAG}`).catch(() => undefined), 3000);
  try {
    await during();
  } finally {
    clearInterval(hold);
    clearInterval(sweep);
    clearInterval(strays);
  }
}

async function afterTheGhast(w: Watch): Promise<void> {
  setSearchNavigator(arena.bot, null);
  await killAbout("type=minecraft:ghast").catch(() => undefined);
  await killAbout("type=minecraft:fireball").catch(() => undefined);
  if (w.died) {
    await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 15000).catch(() => undefined);
    await sleep(1500);
  }
}

/** The search's navigator: the model's time for a decision, no answer (the rule decides). */
function stubNavigator(w: Watch): void {
  const bot = arena.bot;
  setSearchNavigator(bot, {
    allowance: () => 2,
    choose: async (request: DecisionRequest, signal: AbortSignal) => {
      const p = bot.entity.position;
      w.decisions.push({ t: Date.now() - w.t0, why: request.why, at: `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}` });
      const started = Date.now();
      while (Date.now() - started < DECISION_MS && !signal.aborted) await sleep(50);
      return { answer: null, ms: Date.now() - started, inputTokens: 0, outputTokens: 0, error: signal.aborted ? "aborted" : "the test's stub: no answer" };
    }
  });
}

/** The ghast's hits: its fireballs and their bursts. */
function ghastHits(w: Watch): number {
  return ["fireball", "player_explosion", "explosion", "unattributed_fireball"].reduce((n, k) => n + (w.hits[k]?.n ?? 0), 0);
}

/** The bot's own stands with the shield where it was, for want of a cell aside from a ghast's shot (8w's answer; the line's at the dead end). */
function shieldsInPlace(w: Watch): string[] {
  return w.ended.filter((e) => /no cell aside clear of fire, lava and drops: shield raised/.test(e.outcome)).map((e) => `${(e.t / 1000).toFixed(2)} ${e.name}: ${e.outcome}`);
}

/** The drills' asserts: alive, at most one of the ghast's hits, never the shield where it stood for want of a cell aside (there is ground out of the ghast's sight here). */
function assertKeptMoving(w: Watch): void {
  assert.equal(w.died, false, "alive");
  assert.deepEqual(shieldsInPlace(w), [], "no shield where it stood for want of a cell aside");
  assert.ok(ghastHits(w) <= 1, `the ghast's hits: ${ghastHits(w)}`);
}

function sightSeconds(w: Watch): string {
  return `${(w.sightTicks / 20).toFixed(1)} s in its sight, ${(w.stillInSightTicks / 20).toFixed(1)} s of it still`;
}

function report(t: TestContext, label: string, w: Watch): void {
  const count = (name: string): number => w.started.filter((s) => s.name === name).length;
  const lines = [
    `${label}: ${w.died ? `DIED at ${(w.diedAt / 1000).toFixed(1)} s` : `alive at health ${arena.bot.health.toFixed(1)}`}, min health ${w.minHealth.toFixed(1)}, the ghast's hits ${ghastHits(w)}, hits ${JSON.stringify(Object.fromEntries(Object.entries(w.hits).map(([k, v]) => [k, `${v.n}/${v.lost.toFixed(1)}`])))}, fire ticks ${w.fireTicks}, lava ticks ${w.lavaTicks}, ${sightSeconds(w)}; step_aside ${count("step_aside")}, ghast_away ${count("ghast_away")}, guard ${count("guard")}, out_of_fire ${count("out_of_fire")}; into fire by ${JSON.stringify(w.entries)}`,
    `${label} programs: ${JSON.stringify(w.programs)}`,
    `${label} decisions: ${JSON.stringify(w.decisions.map((d) => `${(d.t / 1000).toFixed(1)} ${d.why} at ${d.at}`))}`,
    `${label} search: ${JSON.stringify(w.search)}`,
    `${label} reactions: ${JSON.stringify(w.started.map((s) => `${(s.t / 1000).toFixed(2)} ${s.name}: ${s.why}`))}`,
    `${label} ended: ${JSON.stringify(w.ended.map((e) => `${(e.t / 1000).toFixed(2)} ${e.name}: ${e.outcome} at ${e.at}`))}`,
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
  const why = String((r as { error?: { message?: string } }).error?.message ?? "").replace(/\s+/g, " ").slice(0, 140);
  w.programs.push(`${((from - w.t0) / 1000).toFixed(1)}+${((Date.now() - from) / 1000).toFixed(1)} s ${r.status}${why ? `: ${why}` : ""}`);
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`search ${rep}: mc.findFortress from the dead end, the ghast firing from over the lava sea, the model's turns between: alive, kept moving (no shield where it stood, at most one hit)`, { skip: !want("search") }, async (t: TestContext) => {
    await layPlace();
    forgetSearch(arena.bot);
    await standAt(DEAD_END, 90);
    const w = await watch(DRILL_MS, async (w0) => {
      stubNavigator(w0);
      await underTheGhast(async () => {
        arena.body.reflexes.start();
        let first = true;
        while (!w0.over && Date.now() < w0.t0 + DRILL_MS - 1000) {
          const left = w0.t0 + DRILL_MS - Date.now();
          await program(w0, `const r = await mc.findFortress({ maxSeconds: ${first ? 560 : 400} }); return r.stoppedBecause;`, Math.max(1000, left));
          first = false;
          await sleep(Math.min(MODEL_TURN_MS, Math.max(0, w0.t0 + DRILL_MS - Date.now())));
        }
      });
    });
    report(t, `SEARCH ${rep}`, w);
    await afterTheGhast(w);
    assertKeptMoving(w);
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`turns ${rep}: between programs at the dead end, the model's turn 8 s and a program standing 4 s again and again, the ghast firing: alive, kept moving (no shield where it stood, at most one hit)`, { skip: !want("turns") }, async (t: TestContext) => {
    await layPlace();
    await standAt(DEAD_END, 90);
    const w = await watch(DRILL_MS, async (w0) => {
      await underTheGhast(async () => {
        arena.body.reflexes.start();
        while (!w0.over && Date.now() < w0.t0 + DRILL_MS - 1000) {
          await sleep(Math.min(MODEL_TURN_MS, Math.max(0, w0.t0 + DRILL_MS - Date.now())));
          if (w0.over || Date.now() >= w0.t0 + DRILL_MS - 1000) break;
          await program(w0, `await mc.wait(${DECISION_MS}); return "stood";`, DECISION_MS + 2000);
        }
      });
    });
    report(t, `TURNS ${rep}`, w);
    await afterTheGhast(w);
    assertKeptMoving(w);
  });
}
