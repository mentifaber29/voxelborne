// Round 11n on the server (docs/phases/11n.md): z10z-s1's death (the line 30c6392, server 1, 181.7 min, "tried to swim in
// lava"). In the Nether, a golden helmet, iron, a stone sword, a shield, no ender pearls, on a ridge of netherrack 45 over a
// lava lake (its top at y 28 to 30) with a ghast to the north-east firing every 3 s: ghast_away walked the bot "back along
// the way it came" to the ridge's tip (-1279.5, 74, -2271.7), still in the ghast's sight; 0.5 s on a meal began there (food
// 16, health 18) and held the reflexes 2.6 s, the next shot's flight all but its last 0.24 s; the model's mc.goTo toward the
// portal (-1203, 52, -2297) started 0.6 s before the burst and had not moved; the guard's shield went up after the meal; the
// fireball struck the bot (1.9 lost) and its burst threw it 2.1 up and about 4 west-south-west over the ridge's side, 47.7
// down into the lava. No pearl, no face to wall off: dead 7 s later. The fixture 11n-z10z-rim (read on server 1, the run's
// own world after the death); the two cells of the stand's floor the burst took laid again as netherrack, the fires out.
//
// The ghast is held still (no AI) where the run's was at the last hit (-1243.9, 69.7, -2298.6); its fireballs are fired by
// the test from its muzzle at the bot's middle (a ghast's start and acceleration, power 1), as 10z's drill.
// Cases (GHAST11N names them, a comma list, all by default; GHAST11N_REPS the reps of each, default 1):
//   meal   the death's moment: the bot at the tip between programs, food 16 and health 18 (a meal begins), a shot at the
//          meal's start (its burst about 0.2 s after the meal's end, as the run's: mealThenGoTo), the run's goTo 0.6 s before
//          the burst, shots every 3 s on: 16 s.
//   goto   the brief's question: the bot at the tip, food full (no meal), the run's goTo started and a shot 0.2 s on (the
//          goTo just started when the shot comes), shots every 3 s on: 14 s.
//   away   the run's last 30 s: the bot walked from the tip 8 north along the ridge (its trail), between programs: a shot
//          (the step aside), 3 s on another (ghast_away: dodged within 6 of here), at ghast_away's end health 18 with food 16
//          (the meal), its shot and the run's goTo as in meal, shots every 3 s on: 26 s.
// Measured (one MEASURE line a rep): died, the falls of 4 or more (into what), lava ticks, the lowest feet, the bursts (where,
// how far from the bot, the push the bot got, whether the bot stood where a burst's push carries it over the deadly edge),
// each shot's answer (the reaction it started, or what held the reflexes), the meals, the reactions, the programs. Asserted
// (GHAST11N_ASSERT, default on): alive, no fall into the lava. Needs a running server (MC_SERVER, under lockrun).
// Round 11n2 (docs/phases/11n2.md): the drill failed on main (meal and goto into the lava, every shot unanswered). Since 20c4
// (shotSight.ts shotSightKnobs.ghasts) the vanilla profile reads a ghast's fireball only once seen, or its shot heard; this
// ghast is silent and still, its fireballs a command's, and the bot faces south with the ghast to the north-east: no shot was
// perceived before its burst. A ghast's shot carries its sound (level event 1016, sent within 64, volume 10), the run's too, so
// each shot now plays it first (GHAST11N_SOUND, default on; 0: the drill as 11n wrote it), as 20c4 made rim16q's shots.
// The place: 11n read it on server 1, z10z-s1's world; that world is gone (server 1's world was made new since). Every pool
// server has the seed mcagent-eval, so the place generates as the run's did on any of them, and patchSite puts back what the run
// and each rep changed (143 and 6 cells on a fresh world); a line after the patch says what still differs from the fixture.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { recordFalls, type FallRecord } from "./fallLog";
import { pushCarriesOver } from "./fightEdge";
import { inLavaNow } from "./lavaEscape";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, siteCells, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.GHAST11N ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.GHAST11N_REPS ?? 1);
const CHECK = process.env.GHAST11N_ASSERT !== "0";
const TREE = process.env.GHAST11N_TREE ?? "fix";
const TAG = "ghast11n";

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;
const falls: FallRecord[] = [];
let deaths = 0;
const explosions: Array<{ t: number; at: Vec3; k: Vec3 | null }> = [];
/** The bot's own velocity packets (a hurt's knockback is one), read raw. */
const velocities: Array<{ t: number; v: Vec3 }> = [];

/** The stand at the ridge's tip (the end of ghast_away's walk back, where the burst came). */
const TIP = { x: -1279.5, y: 74, z: -2271.7 };
/** Where the run's ghast_away began (the end of the model's mc.wait), 8 north of the tip along the ridge. */
const NORTH = { x: -1279.5, y: 74, z: -2279.7 };
/** A stand on the ridge's broad part to wait on while the place is patched (the tip's floor is gone in the death's world). */
const PARK = { x: -1285.5, y: 74, z: -2279.5 };
/** The run's ghast at its last hit (the hurt's cause), its eyes 2.6 over it. */
const GHAST_AT = { x: -1243.9, y: 69.7, z: -2298.6 };
const GHAST_EYE = 2.6;
/** The run's goTo toward the portal. */
const GOTO = `return await mc.goTo({x:-1203,y:52,z:-2297},{range:6,timeoutMs:120000});`;
/** The cells of the stand's floor the last burst took (ghast_away's path ran along x -1280 from z -2279 to -2272 at y 74). */
const TAKEN = ["-1280,73,-2272", "-1280,73,-2273"];
/** The meal's shot after the meal's start, the run's goTo after the shot (mealThenGoTo). */
const SHOT_AFTER_MEAL_MS = Number(process.env.GHAST11N_SHOT_MS ?? 0);
const GOTO_AFTER_SHOT_MS = 1250;
/**
 * GHAST11N_LAG_MS: the run's server lag at the burst. Its fall ticks have the burst's push (the explosion packet: 0.3 across,
 * 0.3 up) run 4 ticks before the hit's own knockback came (the bot's velocity packet, sent at the end of the server's tick:
 * 0.36 across, 0.55 up), a stall of 198 ms between: so the throw began 0.6 across and in the air already, and went about 4 across
 * before it came down to the ridge's level, past its side. Here the bot's own velocity packet within 300 ms after a burst
 * handed to the client this much later (0: as it comes; the drill's server sends both in one tick).
 */
const LAG_MS = Number(process.env.GHAST11N_LAG_MS ?? 0);
/**
 * GHAST11N_SOUND (11n2, docs/phases/11n2.md; default on): each shot carries the ghast's shot sound, as the run's did (vanilla's
 * level event 1016 at the ghast, played at volume 10, sent within 64; a command can only play it as a sound effect, as 20c4 made
 * rim16q's shots). Since 20c4 (shotSight.ts shotSightKnobs.ghasts) the vanilla profile reads a ghast's fireball only once seen, or
 * its shot heard; this ghast is silent (no AI) and its fireballs a command's, and the bot faces south with the ghast to the
 * north-east: without the sound no shot is perceived until its fireball comes into the view. 0: the drill as 11n wrote it.
 */
const SOUND = process.env.GHAST11N_SOUND !== "0";
/**
 * GHAST11N_SEEN "on" or "off" (11n2): sets shotSight.ts shotSightKnobs.ghasts (off: every ghast's fireball read wherever it flies,
 * as before 20c4); unset leaves the default. For the cause's check on the silent drill.
 */
const SEEN = process.env.GHAST11N_SEEN ?? "";

/** The fixture as the place was before the last burst: its fires out, the stand's floor laid again. */
function beforeTheBurst(f: SiteFixture): SiteFixture {
  const K = f.kept;
  const W = K.x1 - K.x0 + 1;
  const D = K.z1 - K.z0 + 1;
  const palette = f.palette.slice();
  const index = (state: string): number => {
    let i = palette.indexOf(state);
    if (i < 0) {
      i = palette.length;
      palette.push(state);
    }
    return i;
  };
  const air = index("minecraft:air");
  const netherrack = index("minecraft:netherrack");
  const cells = new Int32Array(W * (K.y1 - K.y0 + 1) * D).fill(-1);
  const at = (x: number, y: number, z: number): number => ((y - K.y0) * D + (z - K.z0)) * W + (x - K.x0);
  for (const [y, z, runs] of f.rows) for (const [dx, length, i] of runs) for (let k = 0; k < length; k++) cells[at(K.x0 + dx + k, y, z)] = /minecraft:fire\b/.test(f.palette[i]) ? air : i;
  for (const c of TAKEN) {
    const [x, y, z] = c.split(",").map(Number);
    cells[at(x, y, z)] = netherrack;
  }
  const rows: SiteFixture["rows"] = [];
  for (let y = K.y0; y <= K.y1; y++) {
    for (let z = K.z0; z <= K.z1; z++) {
      const runs: Array<[number, number, number]> = [];
      let last = -2;
      for (let x = K.x0; x <= K.x1; x++) {
        const i = cells[at(x, y, z)];
        if (i < 0) {
          last = -2;
          continue;
        }
        if (i === last) runs[runs.length - 1][1]++;
        else runs.push([x - K.x0, 1, i]);
        last = i;
      }
      rows.push([y, z, runs]);
    }
  }
  return { ...f, palette, rows };
}

const SITE = beforeTheBurst(readSite("11n-z10z-rim"));
const BOX = `x=${SITE.kept.x0 - 40},y=${SITE.kept.y0},z=${SITE.kept.z0 - 40},dx=${SITE.kept.x1 - SITE.kept.x0 + 80},dy=${SITE.kept.y1 - SITE.kept.y0 + 30},dz=${SITE.kept.z1 - SITE.kept.z0 + 80}`;

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${TREE} ${name}${LAG_MS ? `-lag${LAG_MS}` : ""}${SOUND ? "" : "-silent"}${SEEN ? `-seen${SEEN}` : ""} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("GhastRimBot");
  useArena(arena);
  recordFalls(arena.bot, (fall) => falls.push(fall));
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  // Read when set only (the drill runs on trees from before 20c4 too, without shotSight.ts).
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  if (SEEN) (require("./shotSight") as typeof import("./shotSight")).shotSightKnobs.ghasts = SEEN === "on";
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  const client = (arena.bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  client.on("explosion", (p) => {
    const c = (p.center ?? (typeof p.x === "number" ? { x: p.x, y: p.y, z: p.z } : null)) as { x: number; y: number; z: number } | null;
    if (!c) return;
    const k = p.playerKnockback as { x: number; y: number; z: number } | null | undefined;
    explosions.push({ t: Date.now(), at: new Vec3(c.x, c.y, c.z), k: k ? new Vec3(k.x, k.y, k.z) : null });
  });
  if (LAG_MS > 0) {
    const raw = client as unknown as { emit: (name: string, ...args: unknown[]) => boolean };
    const emit = raw.emit.bind(raw);
    let burstAt = 0;
    raw.emit = (name: string, ...args: unknown[]): boolean => {
      if (name === "explosion") burstAt = Date.now();
      const id = (args[0] as { entityId?: number } | undefined)?.entityId;
      if (name === "entity_velocity" && arena.bot.entity && id === arena.bot.entity.id && Date.now() - burstAt < 300) {
        setTimeout(() => emit(name, ...args), LAG_MS);
        return true;
      }
      return emit(name, ...args);
    };
  }
  client.on("entity_velocity", (p) => {
    const v = p.velocity as { x: number; y: number; z: number } | undefined;
    if (!arena.bot.entity || p.entityId !== arena.bot.entity.id || !v) return;
    velocities.push({ t: Date.now(), v: new Vec3(v.x, v.y, v.z) });
  });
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

/** z10z-s1's kit at the death: a golden helmet, iron, a stone sword, 3 shields (one in the off hand), its blocks and food, no pearls. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  const items: Array<[string, number]> = [
    ["sweet_berries", 33], ["cobblestone", 64], ["cobblestone", 41], ["crafting_table", 1], ["stone_pickaxe", 1], ["cooked_mutton", 14], ["iron_pickaxe", 1],
    ["netherrack", 13], ["stone_sword", 1], ["cooked_porkchop", 20], ["cooked_beef", 10], ["cooked_chicken", 4], ["shield", 2], ["water_bucket", 1],
    ["spruce_boat", 2], ["spruce_log", 5], ["spruce_planks", 5], ["gravel", 16], ["coal", 18], ["flint_and_steel", 1], ["furnace", 1], ["iron_helmet", 1]
  ];
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "stone_sword"), "the kit on", 10000);
}

async function toPlace(p: Vec3Like, yaw: number): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
}

/** The place as before the last burst: what a rep (or the death) changed put back from the fixture. */
async function patchThePlace(): Promise<void> {
  const bot = arena.bot;
  await toPlace(PARK, 0);
  const K = SITE.kept;
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 30000);
  await sleep(1000);
  const set = await patchSite((c) => nether(c), SITE, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await eventually(() => TAKEN.every((c) => bot.blockAt(new Vec3(...(c.split(",").map(Number) as [number, number, number])))?.name === "netherrack"), "the stand's floor", 8000);
  console.log(`${TAG}: ${placeDiff()}`);
}

/**
 * 11n2: the place as the client sees it against the fixture as laid (by name; cave air as air): the cells that differ, by the
 * fixture's block and the world's, and a few of them. The drill no longer runs on z10z-s1's own world (server 1's world was made
 * new since 11n); any pool server generates the place from the same seed, and patchSite puts back what the run changed.
 */
function placeDiff(): string {
  const bot = arena.bot;
  const name = (s: string): string => {
    const n = s.replace(/^minecraft:/, "").replace(/\[.*$/, "");
    return n === "cave_air" || n === "void_air" ? "air" : n;
  };
  const by = new Map<string, number>();
  let n = 0;
  let unloaded = 0;
  const some: string[] = [];
  for (const { p, state } of siteCells(SITE)) {
    const b = bot.blockAt(p);
    if (!b) {
      unloaded++;
      continue;
    }
    const want = name(state);
    const have = name(b.name);
    if (have === want) continue;
    n++;
    const k = `${want}>${have}`;
    by.set(k, (by.get(k) ?? 0) + 1);
    if (some.length < 8) some.push(`(${p.x},${p.y},${p.z}) ${k}`);
  }
  const kinds = [...by.entries()].sort((a, b) => b[1] - a[1]).map(([k, c]) => `${c} ${k}`).join(", ");
  return `the place against the fixture: ${n} cells differ${n ? ` (${kinds}; e.g. ${some.join("; ")})` : ""}${unloaded ? `, ${unloaded} unloaded` : ""}`;
}

/** Health and food full, then (for a meal) the food down to `food` or a little less and the health to `health`. */
async function vitals(food = 20, health = 20): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000);
  await arena.cmd("effect clear {bot}");
  if (food < 20) {
    await arena.cmd("effect give {bot} minecraft:hunger 20 255 true");
    await eventually(() => bot.food <= food, `food ${food}`, 30000);
    await arena.cmd("effect clear {bot} minecraft:hunger");
  }
  if (health < 20) {
    await arena.cmd(`damage {bot} ${20 - health} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.1, `health ${health}`, 5000);
  }
}

/** A ghast's fireball from the run's ghast's muzzle at the bot's middle: its start (0.1 a tick along its way, acceleration 0.1), power 1. */
async function fire(): Promise<void> {
  const bot = arena.bot;
  if (bot.health <= 0 || !bot.entity) return;
  const p = bot.entity.position;
  const eye = { x: GHAST_AT.x, y: GHAST_AT.y + GHAST_EYE, z: GHAST_AT.z };
  const d = { x: p.x - eye.x, y: p.y + 0.9 - eye.y, z: p.z - eye.z };
  const n = Math.hypot(d.x, d.y, d.z);
  const from = { x: eye.x + (d.x / n) * 4, y: eye.y + (d.y / n) * 4, z: eye.z + (d.z / n) * 4 };
  const m = (v: number): string => `${((v / n) * 0.1).toFixed(4)}d`;
  if (SOUND) await nether(`playsound minecraft:entity.ghast.shoot hostile @a ${GHAST_AT.x.toFixed(2)} ${GHAST_AT.y.toFixed(2)} ${GHAST_AT.z.toFixed(2)} 10 1`);
  await nether(`summon minecraft:fireball ${from.x.toFixed(2)} ${from.y.toFixed(2)} ${from.z.toFixed(2)} {Motion:[${m(d.x)},${m(d.y)},${m(d.z)}],acceleration_power:0.1d,ExplosionPower:1b}`);
}

interface Shot {
  n: number;
  t: number;
  /** The bot when it was fired, and whether a burst's push along its way carries the bot over the deadly edge there. */
  from: string;
  edgeAtFire: boolean;
  /** What answered it: the first reaction begun within its flight, else what had the bot at its burst. */
  answer: string;
  burst: string;
}

interface Watch {
  t0: number;
  started: string[];
  ended: string[];
  programs: string[];
  meals: string[];
  /** 11n2: the turns toward a shot heard (reflexes.ts turnToBigShot's sound_turn lines). */
  turns: string[];
  shots: Shot[];
  bursts: string[];
  falls: string[];
  fallTicks: string;
  lavaTicks: number;
  lowest: number;
  minHealth: number;
  died: boolean;
  /** The bursts within 3 of the bot at a stand where a burst's push along the shot's way carries it over the deadly edge. */
  edgeBursts: number;
  /** A shot fired by the test, noted with the bot where it is. */
  noteShot(n: number): void;
  stop(): void;
}

const way = (): { x: number; z: number } => {
  const p = arena.bot.entity.position;
  return { x: p.x - GHAST_AT.x, z: p.z - GHAST_AT.z };
};

function edgeNow(): boolean {
  const bot = arena.bot;
  return !!bot.entity?.onGround && pushCarriesOver((p) => bot.blockAt(p), bot.entity.position, way(), bot.health);
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const falls0 = falls.length;
  const explosions0 = explosions.length;
  const deaths0 = deaths;
  const at = (t = Date.now()): string => `${((t - t0) / 1000).toFixed(2)}s`;
  const where = (): string => `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})`;
  let current: string | null = null;
  let meal = false;
  const hurts: Array<{ t: number; lost: number }> = [];
  let lastHealth = bot.health;
  /** Each burst: the bot's feet at it, and how far across the push carried it (on the ground again and at rest), or where it fell. */
  const carried: Array<{ i: number; t: number; from: Vec3; text: string; ticks: string[] }> = [];
  const KEYS: Array<[keyof typeof bot.controlState, string]> = [["forward", "f"], ["back", "b"], ["left", "l"], ["right", "r"], ["jump", "j"], ["sprint", "s"], ["sneak", "c"]];
  let edge = false;
  let edgeAt = 0;
  const w: Watch = { t0, started: [], ended: [], programs: [], meals: [], turns: [], shots: [], bursts: [], falls: [], fallTicks: "", lavaTicks: 0, lowest: bot.entity.position.y, minHealth: bot.health, died: false, edgeBursts: 0, noteShot: () => undefined, stop: () => undefined };
  const onStart = (d: { name: string; why: string }): void => {
    current = d.name;
    w.started.push(`${at()} ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 220)}`);
    for (const s of w.shots) if (!s.answer && !s.burst && Date.now() - t0 - s.t < SHOT_FLIGHT_MS) s.answer = `${d.name} at ${at()}`;
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    current = null;
    w.ended.push(`${at()} ${d.name} ${where()}${edgeNow() ? " EDGE" : ""}: ${String(d.outcome).slice(0, 220)}`);
  };
  const onMealStart = (d: { food: number }): void => {
    meal = true;
    w.meals.push(`${at()} start food ${d.food} at ${where()}`);
  };
  const onMealEnd = (d: { ate: string | null }): void => {
    meal = false;
    w.meals.push(`${at()} end ate ${d.ate}`);
  };
  const onTurn = (line: string): void => void w.turns.push(`${at()} ${where()} ${String(line).slice(0, 160)}`);
  const onProgram = (): void => void w.programs.push(`${at()} start ${where()}${inLavaNow(bot) ? " IN LAVA" : ""}`);
  const onProgramEnd = (d: { status: string; ms: number }): void => void w.programs.push(`${at()} end ${d.status} after ${d.ms} ms ${where()}`);
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    w.lowest = Math.min(w.lowest, bot.entity.position.y);
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    if ((bot.entity as typeof bot.entity & { isInLava?: boolean }).isInLava) w.lavaTicks += 1;
    for (const c of carried) {
      if (c.ticks.length < 30) {
        const q = bot.entity.position;
        c.ticks.push(`${r1(q.x)} ${r1(q.y)} ${r1(q.z)} ${bot.entity.onGround ? "g" : "a"} ${KEYS.filter(([k]) => bot.controlState[k]).map(([, l]) => l).join("") || "-"}`);
      }
      if (c.text) continue;
      const p = bot.entity.position;
      const across = Math.hypot(p.x - c.from.x, p.z - c.from.z);
      if (p.y < c.from.y - 3) c.text = `over the edge: ${r1(across)} across when 3 down`;
      else if (Date.now() - c.t > 250 && bot.entity.onGround && Math.hypot(bot.entity.velocity.x, bot.entity.velocity.z) < 0.03) c.text = `carried ${r1(across)} across, ${r1(p.y - c.from.y)} up`;
      else if (Date.now() - c.t > 3000) c.text = `moving after 3 s, ${r1(across)} across`;
    }
    // Where the bot stands (on the ground): whether a burst's push along the shot's way carries it over the edge from there.
    if (bot.entity.onGround) {
      edge = edgeNow();
      edgeAt = Date.now();
    }
  };
  // Why the guard's shield may be down: the hand held (a meal, a block placed or dug), a dig, a key held, the plugin's state.
  const handState = (): string => {
    const pf = bot.pathfinder as unknown as { isMining?: () => boolean; isBuilding?: () => boolean; isMoving?: () => boolean } | undefined;
    const keys = (["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const).filter((k) => bot.controlState[k]).map((k) => k[0]).join("") || "-";
    const dig = (bot as unknown as { targetDigBlock?: { name: string } | null }).targetDigBlock;
    return `[hand ${arena.body.hand.locked ? "held" : "free"}, dig ${dig ? dig.name : "-"}, keys ${keys}, mining ${pf?.isMining?.() ? 1 : 0}, building ${pf?.isBuilding?.() ? 1 : 0}, moving ${pf?.isMoving?.() ? 1 : 0}]`;
  };
  const holder = (): string => current ?? (meal ? "the meal" : arena.body.busy ? (bot.pathfinder?.isMoving() ? "a program walking" : "a program standing") : "nothing");
  const onBurst = (): void => {
    const e = explosions[explosions.length - 1];
    if (!e || !bot.entity) return;
    const middle = bot.entity.position.offset(0, 0.9, 0);
    const d = e.at.distanceTo(middle);
    const atEdge = edge && Date.now() - edgeAt < 600;
    if (d <= 3 && atEdge) w.edgeBursts += 1;
    if (d <= 4) carried.push({ i: w.bursts.length, t: e.t, from: bot.entity.position.clone(), text: "", ticks: [] });
    w.bursts.push(`${at(e.t)} at (${r1(e.at.x)},${r1(e.at.y)},${r1(e.at.z)}) ${r1(d)} from the bot at ${where()} ${bot.entity.onGround ? "g" : "a"}${atEdge ? " EDGE" : ""} held by ${holder()} shield ${bot.usingHeldItem ? "up" : "down"} ${handState()}${e.k ? ` push (${r2(e.k.x)},${r2(e.k.y)},${r2(e.k.z)})` : ""}`);
    // 11n2: the oldest shot without a burst fired a second or more before (a fireball from the ghast flies 1.5 s or more to
    // the bot; one stepped from flies on and bursts behind it, later): the line took the newest, so a far burst of a fireball
    // stepped from took the next shot's burst and its answer.
    const s = w.shots.find((x) => !x.burst && e.t - t0 - x.t >= 1000);
    if (s) {
      s.burst = `${at(e.t)} ${r1(d)} off${atEdge ? " EDGE" : ""}`;
      if (!s.answer) s.answer = `none (held by ${holder()})`;
    }
  };
  const client = (bot as unknown as { _client: { on(e: string, f: () => void): void; removeListener(e: string, f: () => void): void } })._client;
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("meal_start" as never, onMealStart as never);
  bot.on("meal_end" as never, onMealEnd as never);
  bot.on("program_start" as never, onProgram as never);
  bot.on("sound_turn" as never, onTurn as never);
  bot.on("program_end" as never, onProgramEnd as never);
  bot.on("physicsTick", onTick);
  const onHealth = (): void => {
    if (bot.health < lastHealth - 0.01 && bot.health > 0) hurts.push({ t: Date.now(), lost: lastHealth - bot.health });
    lastHealth = bot.health;
  };
  bot.on("health", onHealth);
  // After the test's own explosion listener (registered in before()): the burst's record is there.
  client.on("explosion", onBurst);
  w.stop = () => {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("meal_start" as never, onMealStart as never);
    bot.removeListener("meal_end" as never, onMealEnd as never);
    bot.removeListener("program_start" as never, onProgram as never);
    bot.removeListener("sound_turn" as never, onTurn as never);
    bot.removeListener("program_end" as never, onProgramEnd as never);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("health", onHealth);
    client.removeListener("explosion", onBurst);
    // Each near burst: its hurt and the bot's velocity packets within half a second after it, how far it carried the bot.
    for (const c of carried) {
      const hurt = hurts.filter((x) => x.t >= c.t - 50 && x.t <= c.t + 500).reduce((n, x) => n + x.lost, 0);
      const vs = velocities.filter((x) => x.t >= c.t - 50 && x.t <= c.t + 500).map((x) => `(${r2(x.v.x)},${r2(x.v.y)},${r2(x.v.z)})`);
      w.bursts[c.i] += `; hurt ${r1(hurt)}; velocity ${vs.join(" ") || "none"}; ${c.text || "?"}; ticks ${c.ticks.join(" | ")}`;
    }
    w.died = deaths > deaths0;
    const mine = falls.slice(falls0).filter((f) => f.blocks >= 4);
    w.falls = mine.map((f) => `${f.blocks} from (${r1(f.from.x)},${r1(f.from.y)},${r1(f.from.z)}) into ${f.landedIn}`);
    const first = mine[0];
    const lastGround = first ? first.ticks.map((t) => t.split(" ")[4]).lastIndexOf("g") : -1;
    w.fallTicks = first ? first.ticks.slice(Math.max(0, lastGround - 6), lastGround + 16).join(" | ") : "";
  };
  // Each shot: fired by the test (noteShot), its answer by the reactions and the bursts.
  w.noteShot = (n: number) => {
    w.shots.push({ n, t: Date.now() - t0, from: where(), edgeAtFire: edgeNow(), answer: "", burst: "" });
  };
  return w;
}

async function shoot(w: Watch, n: number): Promise<void> {
  if (arena.bot.health <= 0) return;
  w.noteShot(n);
  await fire().catch(() => undefined);
}

/** 11n2: a shot's answer is a reaction begun within this after it (its fireball's flight from the ghast is about 1.9 s). */
const SHOT_FLIGHT_MS = 2500;

/** The last case's end: a case begins no sooner than QUIET_MS after it (the dodges a case noted are its own: ghastDodge.ts REPEAT_MS). */
let lastEnd = 0;
const QUIET_MS = 16000;

/** The ghast still (no AI) at the run's place, the strays swept: the end of the case's setting. */
async function theGhast(): Promise<() => void> {
  while (Date.now() < lastEnd + QUIET_MS) await sleep(200);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`);
  await nether(`summon minecraft:ghast ${GHAST_AT.x} ${GHAST_AT.y} ${GHAST_AT.z} {NoAI:1b,PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
  const sweep = setInterval(() => void nether(`kill @e[type=!minecraft:player,type=!minecraft:fireball,type=!minecraft:item,tag=!${TAG},${BOX}]`).catch(() => undefined), 3000);
  return () => clearInterval(sweep);
}

function summary(w: Watch): Record<string, unknown> {
  const p = arena.bot.entity?.position;
  return {
    died: w.died,
    falls: w.falls,
    intoLava: w.falls.filter((f) => / into lava$/.test(f)).length,
    lavaTicks: w.lavaTicks,
    lowest: r1(w.lowest),
    minHealth: r1(w.minHealth),
    edgeBursts: w.edgeBursts,
    shots: w.shots.map((s) => `#${s.n} ${(s.t / 1000).toFixed(2)}s from ${s.from}${s.edgeAtFire ? " EDGE" : ""}: answer ${s.answer || "?"}; burst ${s.burst || "none"}`),
    meals: w.meals,
    turns: w.turns,
    started: w.started,
    ended: w.ended,
    programs: w.programs,
    bursts: w.bursts,
    fallTicks: w.fallTicks,
    end: p ? `(${r1(p.x)},${r1(p.y)},${r1(p.z)})` : "?"
  };
}

function check(w: Watch): void {
  if (!CHECK) return;
  assert.ok(!w.died, "alive");
  assert.ok(!w.falls.some((f) => / into lava$/.test(f)), `no fall into the lava: ${w.falls.join("; ")}`);
}

/** A program run as the model's (its end not awaited by the case's clock). */
function program(code: string, timeoutMs: number): Promise<unknown> {
  return arena.body.runProgram(code, { timeoutMs }).catch(() => null);
}

/** Until `ms` after the watch's start, or the bot dead; a fall under way then (a throw over the edge) to its end, 12 s at most (the lava: escape_lava out or dead). */
async function until(w: Watch, ms: number): Promise<void> {
  while (Date.now() - w.t0 < ms && arena.bot.health > 0) await sleep(100);
  const bot = arena.bot;
  const by = Date.now() + 12000;
  let ground = 0;
  while (Date.now() < by && bot.health > 0 && bot.entity) {
    const inLava = !!(bot.entity as typeof bot.entity & { isInLava?: boolean }).isInLava;
    // In the lava: escape_lava's (the reflexes on) until out or dead; on the ground half a second: over.
    ground = bot.entity.onGround && !inLava ? ground + 1 : 0;
    if (ground >= 5) break;
    await sleep(100);
  }
}

/** The case's end: the reflexes off, a program cut, the ghast and its fireballs gone, a dead bot respawned. */
async function endCase(w: Watch, stopGhast: () => void): Promise<void> {
  stopGhast();
  arena.body.interrupt("the case's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  stopNavigation(arena.bot);
  arena.bot.clearControlStates();
  await sleep(1500);
  w.stop();
  lastEnd = Date.now();
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
}

/**
 * The meal's part of a case: a shot at the meal's start (SHOT_AFTER_MEAL_MS), the run's goTo GOTO_AFTER_SHOT_MS after it,
 * shots every 3 s on until `endMs`. The run's meal held 2.6 s (its hunger bar's rise came late, the server lagging) and the
 * shot's burst came 0.24 s after its end, the guard's shield up but not yet blocking (a raised shield blocks after a quarter
 * second): the hit's own knockback (0.4 across and up on the ground) on top of the burst's push. The drill's meal holds
 * about 1.65 s and a shot's flight from the ghast is 1.85 s: fired at the meal's start, its burst comes about 0.2 s after
 * the meal's end, as the run's; the goTo starts 0.6 s before the burst, as the run's.
 */
async function mealThenGoTo(w: Watch, endMs: number, n0: number): Promise<void> {
  const bot = arena.bot;
  let mealAt = 0;
  const onMeal = (): void => {
    if (!mealAt) mealAt = Date.now();
  };
  bot.on("meal_start" as never, onMeal as never);
  try {
    const wait0 = Date.now();
    while (!mealAt && Date.now() - wait0 < 5000 && bot.health > 0) await sleep(25);
    w.programs.push(mealAt ? `${((mealAt - w.t0) / 1000).toFixed(2)}s the meal began` : "no meal began within 5 s");
    const from = mealAt || Date.now();
    while (Date.now() < from + SHOT_AFTER_MEAL_MS) await sleep(10);
    await shoot(w, n0);
    while (Date.now() < from + SHOT_AFTER_MEAL_MS + GOTO_AFTER_SHOT_MS) await sleep(10);
    void program(GOTO, 120000);
    let n = n0 + 1;
    for (let next = from + SHOT_AFTER_MEAL_MS + 3000; Date.now() - w.t0 < endMs - 3000 && bot.health > 0; next += 3000) {
      while (Date.now() < next && bot.health > 0) await sleep(20);
      await shoot(w, n++);
    }
  } finally {
    bot.removeListener("meal_start" as never, onMeal as never);
  }
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`meal ${rep}: z10z's ridge tip, a meal between programs, a ghast's shot during it, the run's goTo: no fall into the lava`, { skip: !want("meal"), timeout: 300_000 }, async () => {
    const bot = arena.bot;
    await kit();
    await patchThePlace();
    await toPlace(TIP, 0);
    await eventually(() => bot.entity.onGround, "on the tip", 10000);
    await vitals(16, 18);
    const stopGhast = await theGhast();
    await sleep(500);
    const w = watch();
    arena.body.reflexes.start();
    await mealThenGoTo(w, 16000, 1);
    await until(w, 16000);
    await endCase(w, stopGhast);
    result("meal", rep, summary(w));
    check(w);
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`goto ${rep}: z10z's ridge tip, the run's goTo just started when a ghast's shot comes: no fall into the lava`, { skip: !want("goto"), timeout: 300_000 }, async () => {
    const bot = arena.bot;
    await kit();
    await patchThePlace();
    await toPlace(TIP, 0);
    await eventually(() => bot.entity.onGround, "on the tip", 10000);
    await vitals();
    const stopGhast = await theGhast();
    await sleep(500);
    const w = watch();
    arena.body.reflexes.start();
    await sleep(1000);
    const from = Date.now();
    void program(GOTO, 120000);
    while (Date.now() < from + 200) await sleep(10);
    let n = 1;
    for (let next = from + 200; Date.now() - w.t0 < 14000 - 3000 && bot.health > 0; next += 3000) {
      while (Date.now() < next && bot.health > 0) await sleep(20);
      await shoot(w, n++);
    }
    await until(w, 14000);
    await endCase(w, stopGhast);
    result("goto", rep, summary(w));
    check(w);
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`away ${rep}: z10z's ridge, the step aside and ghast_away back along the way it came, the meal, the run's goTo: no fall into the lava`, { skip: !want("away"), timeout: 300_000 }, async () => {
    const bot = arena.bot;
    await kit();
    await patchThePlace();
    await toPlace(TIP, 180);
    await eventually(() => bot.entity.onGround, "on the tip", 10000);
    // Food 16 at full health: no meal until the health falls.
    await vitals(16, 20);
    const stopGhast = await theGhast();
    const w = watch();
    arena.body.reflexes.start();
    await sleep(1000);
    // The trail: from the tip 8 north along the ridge, as the run's bot came back from the tip.
    await program(`await mc.goTo({x:${Math.floor(NORTH.x)},y:${NORTH.y},z:${Math.floor(NORTH.z)}},{range:0,timeoutMs:15000}); return "there";`, 20000);
    w.programs.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s walked to the north stand at (${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})`);
    await sleep(500);
    // Between programs: the first shot (the step aside), then 3 s on another (ghast_away).
    await shoot(w, 1);
    await sleep(3000);
    let awayEnd = 0;
    const onEnd = (d: { name: string }): void => {
      if (d.name === "ghast_away" && !awayEnd) awayEnd = Date.now();
    };
    bot.on("reaction_end" as never, onEnd as never);
    await shoot(w, 2);
    const wait0 = Date.now();
    while (!awayEnd && Date.now() - wait0 < 16000 && bot.health > 0) await sleep(25);
    bot.removeListener("reaction_end" as never, onEnd as never);
    // The run: the meal 0.5 s after ghast_away's end (health 18 from the hit before).
    await sleep(300);
    if (bot.health > 18.1) await arena.cmd(`damage {bot} ${Math.max(1, Math.round(bot.health - 18))} minecraft:magic`);
    const endMs = Date.now() - w.t0 + 14000;
    await mealThenGoTo(w, endMs, 3);
    await until(w, endMs);
    await endCase(w, stopGhast);
    result("away", rep, summary(w));
    check(w);
  });
}
