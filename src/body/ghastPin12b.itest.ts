// Round 12b on the server (docs/phases/12b.md): z11e-s1's death (the line f64223f, server 1, 82 min, "burned to death" in the
// Nether, a golden helmet, iron chest, legs and boots, a shield worn and one carried, a stone sword; 64 melon slices, 11 cooked
// mutton, 5 cooked chicken, 4 cooked porkchops). A ghast 38 to 50 off over the lava sea to the south-east fired every 3 s; in
// the last 25 s at the mouth of a pocket under the rock (x -826 to -819, z -299 to -292, its floor at y 37 to 40): two hits, the
// bot burning from -19 s on without a break, each burst's fire at its feet again (in_fire at -8.4 and -5.2 s), ghast_away "out
// of its sight" twice and found again within seconds, a melon slice at food 19, the model's mc.wait(12000) in the ghast's sight
// at -8.6 s, health 20 to 0 in about 23 s. The fixture 12b-z11e-fire (server 1's region file at the death); the place is server
// 1's own (z11e-s1's world, kept), patched from the fixture with its fires out before every rep.
//
// Cases (GHAST12B names them, a comma list, both by default; GHAST12B_REPS the reps of each, default 1):
//   field  the death's last 25 s and on: the bot where the step aside of -26.7 s left it (-824.5, 38, -296.5), the run's kit,
//          health 20 and food 17, a ghast with its AI at the run's distance (summoned at the bot's height, a ghast takes a player
//          as its target only within 4 of its own height; at its first charge held at (-798, 44, -330), 42 to 45 off and 4 to 6
//          over the stands; down to the bot's height again when it has not charged for 8 s, as 10h's drill), the model as the
//          run's: its turn 4 s between programs, then mc.wait(12000) ("to recover from fire damage"), its turn, mc.goTo to
//          (-818, -295) range 2 (the run's "moving clear of nearby fire", back into the pocket's mouth), again; GHAST12B_MS long
//          (default 50 s).
//   meal   the meal while burning (the brief: health over the same 25 s with melon against mutton): in the arena, food 19 and
//          health 10 (no saturation), the reflexes off, the bot set alight (a fire at its feet 1.3 s: a player out of fire
//          lights only after about a second in it) and again every 6 s, 25 s; a meal of GHAST12B_FOOD (melon_slice or
//          cooked_mutton, the one food carried) whenever the bar is under 20, as the eat reflex's "hurt under 14".
// GHAST12B_HOLD_MS: the agent's loop held this long at each burst within 3 of the bot (the run's loop_lag of 264 and 517 ms at
// its last two hits, "during" none): out_of_fire's start comes that much later, and a player lights only after about a second
// in a fire (vanilla: 20 ticks of fire immunity after leaving one). 0 by default.
// Measured (one MEASURE line a rep): died and when, the health each second, the lowest, the hurts by kind, the ticks burning and
// in a fire, the bursts within 3 of the bot, the fireballs and those sent back, the ghast killed, the time from its first shot
// to the bot out of its sight (3 s unseen on end) and the share of the ticks in its sight, the meals, the reactions and their
// ends, the programs and the waits' notes, out_of_fire's ends with the bot in a fire again within 1 s and no burst between.
// Asserted only with GHAST12B_ASSERT=1: alive. Needs a running server (MC_SERVER, under lockrun); the field is server 1's world.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { DAMAGE_TYPES } from "../eval/hits";
import { ghastCharging } from "./blastFloor";
import { eat } from "./food";
import { seenInCell } from "./ghastAway";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.GHAST12B ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.GHAST12B_REPS ?? 1);
const DRILL_MS = Number(process.env.GHAST12B_MS ?? 50000);
const MEAL_MS = 25000;
const CHECK = process.env.GHAST12B_ASSERT === "1";
const TREE = process.env.GHAST12B_TREE ?? "fix";
const FOOD = process.env.GHAST12B_FOOD ?? "";
const TAG = "ghast12b";
const HOLD_MS = Number(process.env.GHAST12B_HOLD_MS ?? 0);
const GHAST_EYE = 2.6;
/** The model's turn between programs (the run's 1.6 to 3.9 s and the chat line). */
const MODEL_TURN_MS = 4000;
/** The ghast back to the bot's height when it has not charged this long. */
const LOST_MS = 8000;

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;

/** Where the step aside of -26.7 s left the bot (the ghast's first hit of the end came there at -23.6 s). */
const START = { x: -824.5, y: 38, z: -296.5, yaw: 200 };
/** Out of the ghast's sight (ghast_away's end at -16 s): the bot waits there while the place is patched. */
const PARK = { x: -829.5, y: 42, z: -292.5 };
/** The ghast's hold (the run's hits came from (-793.3, 44.5, -337.7) to (-799.5, 54.4, -330.9)) and its height to find the bot at. */
const GHAST = { x: -798, y: 44, z: -330 };
const DIP_Y = 40;
/** The run's programs, in its order: the model's wait "to recover from fire damage", its walk "clear of nearby fire". */
const PROGRAMS = [`await mc.wait(12000); return "waited";`, `const r = await mc.goTo({x:-818,z:-295},{range:2,timeoutMs:25000}); return r;`];

/** The fixture with its fires out (the place before the bursts of the last 25 s; the run's fires are theirs). */
function firesOut(f: SiteFixture): SiteFixture {
  const palette = f.palette.slice();
  let air = palette.indexOf("minecraft:air");
  if (air < 0) air = palette.push("minecraft:air") - 1;
  const fire = new Set(palette.map((s, i) => (/minecraft:(soul_)?fire\b/.test(s) ? i : -1)).filter((i) => i >= 0));
  const rows: SiteFixture["rows"] = f.rows.map(([y, z, runs]) => {
    const out: Array<[number, number, number]> = [];
    for (const [dx, length, i] of runs) {
      const j = fire.has(i) ? air : i;
      const last = out[out.length - 1];
      if (last && last[2] === j && last[0] + last[1] === dx) last[1] += length;
      else out.push([dx, length, j]);
    }
    return [y, z, out];
  });
  return { ...f, palette, rows };
}

const SITE = firesOut(readSite("12b-z11e-fire"));
const K = SITE.kept;
const BOX = `x=${K.x0 - 40},y=${K.y0 - 10},z=${K.z0 - 40},dx=${K.x1 - K.x0 + 80},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 80}`;

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${TREE} ${name}${FOOD && name === "meal" ? `-${FOOD}` : ""}${HOLD_MS && name === "field" ? `-hold${HOLD_MS}` : ""} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("GhastPinBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  await arena.cmd("weather clear 6000");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await unloadSite((c) => nether(c), SITE).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  stopNavigation(arena.bot);
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.reset();
});

/** The food the run carried at the death (or GHAST12B_FOOD alone). */
function foodKit(): Array<[string, number]> {
  if (FOOD) return [[FOOD, FOOD === "melon_slice" ? 64 : 11]];
  return [["melon_slice", 64], ["cooked_mutton", 11], ["cooked_chicken", 5], ["cooked_porkchop", 4], ["rotten_flesh", 2], ["porkchop", 1]];
}

/** z11e-s1's kit at -24 s (its state line): the armour worn, a shield in the off hand and one carried, the rest as carried. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  const items: Array<[string, number]> = [
    ["stone_sword", 1], ["stone_pickaxe", 2], ["netherrack", 64], ["netherrack", 64], ["netherrack", 46], ["cobblestone", 10], ["cobbled_deepslate", 1],
    ["flint_and_steel", 1], ["bucket", 1], ["water_bucket", 1], ["birch_boat", 1], ["oak_log", 9], ["birch_planks", 1], ["jungle_planks", 1], ["stick", 1],
    ["brown_wool", 2], ["white_wool", 1], ["jungle_door", 3], ["coal", 16], ["gravel", 16], ["feather", 6], ["gold_nugget", 18], ["bamboo", 3], ["shield", 1],
    ...foodKit()
  ];
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && inventoryCount(bot, "stone_sword") >= 1, "the kit on", 10000);
}

/** Health and food full, then the food down to `food` (the saturation spent first) and the health to `health`. */
async function vitals(food = 20, health = 20): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000);
  await arena.cmd("effect clear {bot}");
  if (food < 20) {
    await arena.cmd("effect give {bot} minecraft:hunger 30 255 true");
    await eventually(() => bot.food <= food, `food ${food}`, 40000);
    await arena.cmd("effect clear {bot} minecraft:hunger");
  }
  if (health < 20) {
    await arena.cmd(`damage {bot} ${20 - health} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.1, `health ${health}`, 5000);
  }
}

async function toPlace(p: Vec3Like, yaw = 0): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
}

/** The place as before the bursts: what a rep (or the death) changed put back from the fixture, its fires out. */
async function patchThePlace(): Promise<void> {
  const bot = arena.bot;
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await toPlace(PARK, 0);
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 30000);
  await sleep(1000);
  const set = await patchSite((c) => nether(c), SITE, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  // What lies about now the chunks are in (the run's death left its things there; a rep's drops).
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
}

interface Watch {
  t0: number;
  health: number[];
  minHealth: number;
  hurts: Record<string, { n: number; lost: number }>;
  burningTicks: number;
  fireTicks: number;
  bursts: string[];
  nearBursts: number;
  fireballs: Map<number, { t: number; back: boolean; v0: Vec3 | null; nearest: number; end: string }>;
  ghastKilled: number | null;
  /** The drill's ghast as the client knows it. */
  ghastId: number | null;
  firstShot: number | null;
  outOfSight: number | null;
  seenTicks: number;
  ticks: number;
  meals: string[];
  started: string[];
  ended: string[];
  programs: string[];
  notes: string[];
  backInFire: string[];
  died: boolean;
  diedAt: number | null;
  over: boolean;
}

function theGhast(): Entity | null {
  return (Object.values(arena.bot.entities).find((e) => e.name === "ghast" && e.position) as Entity | undefined) ?? null;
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

/** The watch over a case: `during` runs beside it until `ms` are up or the bot dies. */
async function watch(ms: number, during: (w: Watch) => Promise<void>): Promise<Watch> {
  const bot = arena.bot;
  const t0 = Date.now();
  const w: Watch = { t0, health: [], minHealth: bot.health, hurts: {}, burningTicks: 0, fireTicks: 0, bursts: [], nearBursts: 0, fireballs: new Map(), ghastKilled: null, ghastId: null, firstShot: null, outOfSight: null, seenTicks: 0, ticks: 0, meals: [], started: [], ended: [], programs: [], notes: [], backInFire: [], died: false, diedAt: null, over: false };
  const t = (): number => Date.now() - t0;
  const s = (ms0 = t()): string => (ms0 / 1000).toFixed(2);
  const where = (): string => `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})`;
  let lastBurst = 0;
  let fireOutEnd: number | null = null;
  let unseenSince: number | null = null;
  const onStart = (d: { name: string; why: string }): void => void w.started.push(`${s()} ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 240)}`);
  const onEnd = (d: { name: string; outcome: string }): void => {
    w.ended.push(`${s()} ${d.name} ${where()}: ${String(d.outcome).slice(0, 260)}`);
    if (d.name === "out_of_fire") fireOutEnd = Date.now();
  };
  const onMealStart = (d: { food: number }): void => void w.meals.push(`${s()} start food ${d.food} health ${r1(bot.health)}${onFire(bot.entity) ? " burning" : ""}`);
  const onMealEnd = (d: { ate: string | null }): void => void w.meals.push(`${s()} ate ${d.ate}`);
  const onDamage = (p: { entityId: number; sourceTypeId: number }): void => {
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    const kind = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    const before = bot.health;
    setTimeout(() => {
      const h = (w.hurts[kind] ??= { n: 0, lost: 0 });
      h.n += 1;
      h.lost = r1(h.lost + Math.max(0, before - bot.health));
    }, 150);
  };
  const onBurst = (p: { center?: { x: number; y: number; z: number }; x?: number; y?: number; z?: number }): void => {
    const c = p.center ?? (typeof p.x === "number" ? { x: p.x, y: p.y as number, z: p.z as number } : null);
    if (!c || !bot.entity) return;
    const d = new Vec3(c.x, c.y, c.z).distanceTo(bot.entity.position.offset(0, 0.9, 0));
    lastBurst = Date.now();
    if (d <= 3) {
      w.nearBursts += 1;
      // The run's loop held at its bursts (GHAST12B_HOLD_MS).
      if (HOLD_MS > 0)
        setTimeout(() => {
          const until = Date.now() + HOLD_MS;
          while (Date.now() < until) {
            // the agent's loop held
          }
        }, 0);
    }
    if (w.bursts.length < 40) w.bursts.push(`${s()} ${r1(d)} off the bot at ${where()}`);
  };
  const onDead = (e: Entity): void => {
    if (e.name === "ghast" && e.id === w.ghastId && w.ghastKilled === null) w.ghastKilled = t();
  };
  const onTick = (): void => {
    const e = bot.entity;
    if (!e?.position || bot.health <= 0) return;
    w.ticks += 1;
    w.minHealth = Math.min(w.minHealth, bot.health);
    if (onFire(e)) w.burningTicks += 1;
    const inFire = inFireNow();
    if (inFire) w.fireTicks += 1;
    if (fireOutEnd !== null) {
      if (Date.now() - fireOutEnd > 1000) fireOutEnd = null;
      else if (inFire && lastBurst < fireOutEnd) {
        w.backInFire.push(`${s()} at ${where()}, ${((Date.now() - fireOutEnd) / 1000).toFixed(2)} s after out_of_fire's end`);
        fireOutEnd = null;
      }
    }
    for (const f of Object.values(bot.entities)) {
      if (f.name !== "fireball" || !f.position) continue;
      let r = w.fireballs.get(f.id);
      if (!r) {
        r = { t: t(), back: false, v0: null, nearest: Infinity, end: "" };
        w.fireballs.set(f.id, r);
        if (w.firstShot === null) w.firstShot = t();
      }
      r.nearest = Math.min(r.nearest, f.position.distanceTo(e.position.offset(0, 0.9, 0)));
      if (!r.v0 && f.velocity.norm() > 1e-6) r.v0 = f.velocity.clone();
      if (r.v0 && f.velocity.norm() > 1e-6 && f.velocity.dot(r.v0) < 0) r.back = true;
    }
    const g = theGhast();
    if (g && w.firstShot !== null) {
      const eyes = g.position.offset(0, GHAST_EYE, 0);
      const seen = seenInCell((p) => bot.blockAt(p), eyes, e.position.floored(), e.position.y);
      if (seen) {
        w.seenTicks += 1;
        unseenSince = null;
      } else {
        unseenSince ??= Date.now();
        if (w.outOfSight === null && Date.now() - unseenSince >= 3000) w.outOfSight = unseenSince - t0 - w.firstShot;
      }
    }
  };
  const client = bot._client as unknown as { on(e: string, f: (p: never) => void): void; removeListener(e: string, f: (p: never) => void): void };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("meal_start" as never, onMealStart as never);
  bot.on("meal_end" as never, onMealEnd as never);
  bot.on("entityDead", onDead);
  bot.on("physicsTick", onTick);
  client.on("damage_event", onDamage as never);
  client.on("explosion", onBurst as never);
  const deaths0 = deaths;
  let running: Promise<void> | null = null;
  try {
    running = during(w).catch((error: unknown) => void w.programs.push(`during: ${error instanceof Error ? error.message : String(error)}`));
    let next = Date.now();
    while (t() < ms && deaths === deaths0) {
      if (Date.now() >= next) {
        w.health.push(r1(bot.health));
        next += 1000;
      }
      await sleep(100);
    }
  } finally {
    w.over = true;
    w.died = deaths !== deaths0;
    if (w.died) w.diedAt = t();
    arena.body.interrupt("the case's end");
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
    await Promise.race([running, sleep(5000)]);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("meal_start" as never, onMealStart as never);
    bot.removeListener("meal_end" as never, onMealEnd as never);
    bot.removeListener("entityDead", onDead);
    bot.removeListener("physicsTick", onTick);
    client.removeListener("damage_event", onDamage as never);
    client.removeListener("explosion", onBurst as never);
  }
  return w;
}

function summary(w: Watch): Record<string, unknown> {
  const count = (name: string): number => w.started.filter((x) => x.split(" ")[1] === name).length;
  const fbs = [...w.fireballs.values()];
  return {
    died: w.died,
    diedAt: w.diedAt === null ? null : r1(w.diedAt / 1000),
    minHealth: r1(w.minHealth),
    endHealth: w.died ? 0 : r1(arena.bot.health),
    health: w.health.join(" "),
    hurts: w.hurts,
    burningS: r1(w.burningTicks / 20),
    fireTicks: w.fireTicks,
    nearBursts: w.nearBursts,
    fireballs: fbs.length,
    sentBack: fbs.filter((f) => f.back).length,
    ghastKilled: w.ghastKilled === null ? null : r1(w.ghastKilled / 1000),
    firstShot: w.firstShot === null ? null : r1(w.firstShot / 1000),
    outOfSightAfter: w.outOfSight === null ? null : r1(w.outOfSight / 1000),
    seenShare: w.ticks ? Math.round((w.seenTicks / w.ticks) * 100) / 100 : null,
    reactions: Object.fromEntries(["step_aside", "ghast_away", "hit_back", "out_of_fire", "firm_ground", "guard", "eat_burning"].map((n) => [n, count(n)])),
    backInFire: w.backInFire,
    meals: w.meals,
    notes: w.notes,
    programs: w.programs,
    started: w.started,
    ended: w.ended,
    bursts: w.bursts
  };
}

/** A program as the model's: its result and its waits' notes (the program's events). */
async function program(w: Watch, code: string, timeoutMs: number): Promise<void> {
  if (w.over || arena.bot.health <= 0) return;
  const from = Date.now();
  const r = await arena.body.runProgram(code, { timeoutMs }).catch((e: unknown) => ({ status: "error", error: { message: String(e) }, events: [] }) as unknown as Awaited<ReturnType<typeof arena.body.runProgram>>);
  const why = String((r as { error?: { message?: string } }).error?.message ?? "").replace(/\s+/g, " ").slice(0, 160);
  w.programs.push(`${((from - w.t0) / 1000).toFixed(1)}+${((Date.now() - from) / 1000).toFixed(1)} s ${code.slice(0, 40)}: ${r.status}${why ? ` (${why})` : ""}`);
  for (const e of r.events ?? []) if (e.type === "reflex" && (e as { name?: string }).name === "ghast_wait") w.notes.push(`${((from - w.t0) / 1000).toFixed(1)} ${(e as { detail?: string }).detail ?? ""}`);
}

/**
 * The ghast while `during` runs (10h's way): summoned at the bot's height at its hold across, its AI on; at its first charge
 * seen by the client set to its hold and held there every second (its shot leaves from there), down to the bot's height when
 * it has not charged for LOST_MS. Killed (a fireball sent back): left so. The other mobs about swept every 3 s.
 */
async function underTheGhast(w: Watch, during: () => Promise<void>): Promise<void> {
  await nether(`kill @e[type=minecraft:ghast,${BOX}]`);
  await sleep(500);
  const before = new Set(Object.values(arena.bot.entities).filter((e) => e.name === "ghast").map((e) => e.id));
  await nether(`summon minecraft:ghast ${GHAST.x} ${DIP_Y} ${GHAST.z} {PersistenceRequired:1b,Tags:["${TAG}"]}`);
  await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "ghast" && !before.has(e.id)), "the ghast at the client", 10000).catch(() => undefined);
  w.ghastId = Object.values(arena.bot.entities).find((e) => e.name === "ghast" && !before.has(e.id))?.id ?? null;
  let up = false;
  let chargedAt = Date.now();
  const watchCharge = (): void => {
    const g = theGhast();
    if (!g || !ghastCharging(g as never)) return;
    chargedAt = Date.now();
    if (!up) {
      up = true;
      void nether(`tp @e[type=minecraft:ghast,tag=${TAG}] ${GHAST.x} ${GHAST.y} ${GHAST.z}`).catch(() => undefined);
    }
  };
  arena.bot.on("physicsTick", watchCharge);
  const hold = setInterval(() => {
    if (w.ghastKilled !== null) return;
    if (up && Date.now() - chargedAt > LOST_MS) up = false;
    void nether(`tp @e[type=minecraft:ghast,tag=${TAG}] ${GHAST.x} ${up ? GHAST.y : DIP_Y} ${GHAST.z}`).catch(() => undefined);
  }, 1000);
  const sweep = setInterval(() => void nether(`kill @e[type=!minecraft:player,type=!minecraft:fireball,type=!minecraft:item,tag=!${TAG},${BOX}]`).catch(() => undefined), 3000);
  try {
    await during();
  } finally {
    arena.bot.removeListener("physicsTick", watchCharge);
    clearInterval(hold);
    clearInterval(sweep);
  }
}

async function endCase(w: Watch): Promise<void> {
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  await sleep(1500);
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`field ${rep}: z11e-s1's pocket mouth under a ghast's fire 43 off, the run's kit and programs (mc.wait, mc.goTo back into it): measured`, { skip: !want("field"), timeout: 300_000 }, async () => {
    const bot = arena.bot;
    await kit();
    await patchThePlace();
    await toPlace(START, START.yaw);
    await eventually(() => bot.entity.onGround, "on the floor", 10000);
    await vitals(17, 20);
    const w = await watch(DRILL_MS, async (w0) => {
      await underTheGhast(w0, async () => {
        arena.body.reflexes.start();
        for (let i = 0; !w0.over && bot.health > 0; i++) {
          const turnEnd = Date.now() + MODEL_TURN_MS;
          while (!w0.over && Date.now() < turnEnd) await sleep(100);
          if (w0.over) break;
          await program(w0, PROGRAMS[i % PROGRAMS.length], 40000);
        }
      });
    });
    result("field", rep, summary(w));
    await endCase(w);
    if (CHECK) assert.ok(!w.died, "alive");
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`meal ${rep}: burning at food 19 and health 10, set alight again every 6 s, a meal of ${FOOD || "(GHAST12B_FOOD)"} whenever the bar is under 20: health over 25 s measured`, { skip: !want("meal") || (FOOD ? false : "GHAST12B_FOOD not set (melon_slice or cooked_mutton): the meal case measures one food a run"), timeout: 180_000 }, async () => {
    assert.ok(FOOD === "melon_slice" || FOOD === "cooked_mutton", "GHAST12B_FOOD: melon_slice or cooked_mutton");
    const bot = arena.bot;
    await kit();
    await vitals(19, 10);
    // In a fire 1.3 s at the feet, then out (a player lights after about a second in a fire: 20 ticks' immunity).
    const light = async (): Promise<void> => {
      const c = bot.entity.position.floored();
      await arena.cmd(`execute in minecraft:overworld run setblock ${c.x} ${c.y} ${c.z} minecraft:fire keep`).catch(() => undefined);
      await sleep(1300);
      await arena.cmd(`execute in minecraft:overworld run fill ${c.x - 1} ${c.y} ${c.z - 1} ${c.x + 1} ${c.y + 1} ${c.z + 1} minecraft:air replace minecraft:fire`).catch(() => undefined);
    };
    await light();
    await eventually(() => onFire(bot.entity), "alight", 5000);
    const w = await watch(MEAL_MS, async (w0) => {
      const ctx = arena.body.context(new AbortController().signal);
      const lights = [6000, 12000, 18000];
      while (!w0.over && bot.health > 0) {
        if (lights.length > 0 && Date.now() >= w0.t0 + lights[0]) {
          lights.shift();
          await light();
          continue;
        }
        // The eat reflex's "hurt under 14 with the bar under 20" (reflexes.ts), the one food carried.
        if (bot.food < 20 && bot.health < 14) {
          const food0 = bot.food;
          w0.meals.push(`${((Date.now() - w0.t0) / 1000).toFixed(2)} start food ${food0} health ${r1(bot.health)}${onFire(bot.entity) ? " burning" : ""}`);
          const r = await eat(ctx, FOOD).catch((e: unknown) => ({ ate: `failed: ${String(e).slice(0, 80)}`, food: bot.food }));
          w0.meals.push(`${((Date.now() - w0.t0) / 1000).toFixed(2)} ate ${r.ate}, food ${r.food}`);
          continue;
        }
        await sleep(100);
      }
    });
    result("meal", rep, summary(w));
    await endCase(w);
    if (CHECK) assert.ok(!w.died, "alive");
  });
}
