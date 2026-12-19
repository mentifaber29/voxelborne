// Round 11c on the server (docs/phases/11c.md): z10u-s7 (the line 2aefbe7, server 7, 118.8 min, "burned to a crisp while
// fighting Ghast") in a basalt delta's lava lake, laid again from the fixture 11c-z10u-delta (read on server 7 after the
// run, the run's own world) at its own coordinates in server 7's Nether. A ghast's burst set the bot on a 2x1 island of
// magma and basalt, (2213..2214, 68, 1432), lava level with the floor all round, into a fire at (2214, 69, 1432);
// out_of_fire walked north across the lava cell (2213, 68, 1431) onto a 1x1 basalt pillar (2213, 68, 1430) (the body dipped
// into the lava: alight 15 s), stood there under the ghast with lava on every side, and a fire there sent it back across
// the lava 17 s later: dead.
// Cases (DELTA11C names them, a comma list, all by default; DELTA11C_REPS the reps of each, default 2):
//   island  the run's kit, health 20, the bot standing in a program (mc.wait, the model's next 4 s after a cut) on the
//           mainland (2216.5, 69, 1431.5); the fire set at (2214, 69, 1432) and the bot put where the burst set it,
//           (2213.8, 69, 1432.9), in that fire: 20 s.
//   pillar  the same on the pillar (2213.6, 69, 1430.6) in the fire at (2213, 69, 1430) (the run's second out_of_fire at
//           health 4.4, here at 20: the walk is measured, not the health): 20 s.
//   pillar-low  the pillar case at the run's health then, 4.4, with the run's slow healing (no saturation: heal 1 in 4 s;
//           the other cases' saturation heals 1 in 0.5 s and softens a burn): 20 s.
//   ghast   the island case with a ghast (no AI) where the run's last shot came from, (2246.9, 59.7, 1416.4), its fireballs
//           fired by the test at the bot every 3 s from its muzzle: 30 s. Round 11n2 (docs/phases/11n2.md): each shot
//           plays the ghast's shot sound first (DELTA11C_SOUND, default on; 0: the drill as 11c wrote it, every fireball
//           unheard and from a silent ghast). Since 20c4 (shotSight.ts shotSightKnobs.ghasts) the vanilla profile reads a
//           ghast's fireball only once seen, or its shot heard; a ghast's shot carries its sound (level event 1016).
// One MEASURE line a rep: alive, lava touches and ticks (the server's rule, inLavaNow), seconds alight and in fire, seconds
// standing still (on the ground, moved under 0.003 a tick), the reactions, the ways out. Asserted (DELTA11C_ASSERT,
// default on): island and pillar never in the lava, alive; ghast alive. Needs a running server (MC_SERVER, under lockrun).
// Round 9t2 (docs/phases/9t2.md, 11n2's open point 4): the kit carries its 2 pearls in every rep; `pearls` is read at the
// rep's end (none after a death), `pearlsAtStart` at its start. The program's wait smelts the raw iron carried (cook.ts):
// a furnace is put down beside the bot in the fire, out_of_fire's cut gives the open up and the window comes after it;
// kept open (windows.ts lateWindowKnobs.furnace off, LATE_WINDOW_FURNACE=off) every click goes into it, the pearl's in the
// lava too. A window a case leaves open is closed before the next case's kit (its shield's "invalid operation").
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { inLavaNow } from "./lavaEscape";
import { closeOpenWindow } from "./windows";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.DELTA11C ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.DELTA11C_REPS ?? 2);
const CHECK = process.env.DELTA11C_ASSERT !== "0";
const TREE = process.env.DELTA11C_TREE ?? "fix";
const TAG = "delta11c";

let arena: Arena;
const h = arenaHelpers(() => arena);
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
let deaths = 0;

const DELTA = readSite("11c-z10u-delta");
/** The box and the ghast's spot east of it, for the kills. */
const AREA = `x=${DELTA.kept.x0},y=${DELTA.kept.y0},z=${DELTA.kept.z0 - 10},dx=${DELTA.kept.x1 - DELTA.kept.x0 + 15},dy=${DELTA.kept.y1 - DELTA.kept.y0 + 10},dz=${DELTA.kept.z1 - DELTA.kept.z0 + 10}`;

/** The fixture's fires (read after the death): the pillar's (the last burst's), and two 3 off from the bursts before. */
const PILLAR_FIRE = "2213 69 1430";
const OLD_FIRES = ["2216 69 1429", "2217 69 1432"];
/** The run's first fire, on the island's basalt (gone out by the read: fire on basalt goes out, on magma it stays). */
const ISLAND_FIRE = "2214 69 1432";
/** The mainland the bot stood on before the burst (the run's 2217.3, 69, 1431.3; a cell west, off the fire at 2217, 69, 1432). */
const MAINLAND = { x: 2216.5, y: 69, z: 1431.5 };
/** Where the burst set the bot (the trace's hot_floor at -19.49 s), and where out_of_fire left it (it stood on the pillar). */
const ISLAND = { x: 2213.8, y: 69, z: 1432.9 };
const PILLAR = { x: 2213.6, y: 69, z: 1430.6 };
/** The ghast at the run's last hurt (-21.78 s), its eyes 2.6 over its feet. */
const GHAST_AT = { x: 2246.9, y: 59.7, z: 1416.4 };
const GHAST_EYE = 2.6;
/** DELTA11C_SOUND (11n2, docs/phases/11n2.md; default on): the ghast case's shots carry the ghast's shot sound; 0: unheard. */
const SOUND = process.env.DELTA11C_SOUND !== "0";

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${TREE} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("DeltaFireBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await unloadSite((c) => nether(c), DELTA).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  // 9t2 (docs/phases/9t2.md): a window the case before left open closed before the reset and the kit; with it open the kit's
  // clicks went into it (11n2: pillar-low and ghast after four cases, readyShield's "invalid operation").
  const left = closeOpenWindow(arena.bot);
  if (left) console.log(`${TAG}: a window the case before left open closed (${left})`);
  await arena.reset();
});

/** z10u-s7's inventory at 118.3 min (the state line at -28.5 s): worn a golden helmet, iron, a shield in the off hand; no food. */
const RUN_KIT: Array<[string, number]> = [
  ["basalt", 93], ["raw_iron", 23], ["gravel", 16], ["blackstone", 12], ["coal", 8], ["jungle_log", 6], ["flint", 5], ["gold_ingot", 4], ["jungle_door", 3], ["jungle_planks", 3],
  ["magma_cream", 3], ["stone_pickaxe", 3], ["bone", 2], ["ender_pearl", 2], ["jungle_boat", 2], ["stick", 1], ["iron_pickaxe", 1], ["water_bucket", 1], ["furnace", 1], ["bucket", 1],
  ["flint_and_steel", 1], ["iron_helmet", 1], ["stone_sword", 1], ["crafting_table", 1]
];

async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  for (const [item, n] of RUN_KIT) await h.give(item, n);
  await h.give("shield", 3);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
  await eventually(() => arena.bot.inventory.slots[6]?.name === "iron_chestplate", "the armour on");
}

async function layTheDelta(fires: string[]): Promise<void> {
  const t0 = Date.now();
  await laySite((c) => nether(c), DELTA);
  // The fixture's own fires out (the box is over a fill's 32768 blocks), then the case's.
  for (const f of [PILLAR_FIRE, ...OLD_FIRES]) await nether(`setblock ${f} minecraft:air`);
  for (const f of fires) await nether(`setblock ${f} minecraft:fire`);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`);
  console.log(`${TAG}: laid the delta in ${Math.round((Date.now() - t0) / 1000)} s`);
}

async function toPlace(p: Vec3Like, yaw = 90): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
}

async function heal(): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => arena.bot.health >= 19.9 && arena.bot.food >= 20, "full health and food", 5000).catch(() => undefined);
}

/**
 * The run's health at its second out_of_fire (4.4) with the run's slow healing: the saturation taken (hunger 200 for 4 s:
 * 1 exhaustion a tick, a point of saturation each 4) so that a full food bar heals 1 in 4 s, not 1 in 0.5 s as the
 * saturation of heal() does; then starving's damage (no armour reads it) down to the health.
 */
async function runHealth(health: number): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:hunger 4 200 true");
  await sleep(4500);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  const out = await arena.cmd(`damage {bot} ${(arena.bot.health - health).toFixed(1)} minecraft:starve`);
  await eventually(() => Math.abs(arena.bot.health - health) < 0.6, `health ${health}`, 3000).catch(() => console.log(`${TAG}: damage: ${out}, health ${arena.bot.health}, food ${arena.bot.food}`));
}

interface Watch {
  died: boolean;
  lavaTouches: number;
  lavaTicks: number;
  lavaAt: string[];
  fireTicks: number;
  burnTicks: number;
  stillTicks: number;
  ticks: number;
  minHealth: number;
  started: string[];
  ended: string[];
  ways: string[];
  guards: string[];
  escapes: string[];
  track: string[];
  stop(): void;
}

const FIRES = new Set(["fire", "soul_fire"]);

function bodyInFire(bot: Arena["bot"]): boolean {
  const p = bot.entity.position;
  for (let x = Math.floor(p.x - 0.3); x <= Math.floor(p.x + 0.3 - 1e-6); x++) {
    for (let z = Math.floor(p.z - 0.3); z <= Math.floor(p.z + 0.3 - 1e-6); z++) {
      for (let y = Math.floor(p.y); y <= Math.floor(p.y + 1.8 - 1e-6); y++) if (FIRES.has(bot.blockAt(new Vec3(x, y, z))?.name ?? "")) return true;
    }
  }
  return false;
}

/** What a rep saw from now on. */
function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const deaths0 = deaths;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})`;
  const w: Watch = { died: false, lavaTouches: 0, lavaTicks: 0, lavaAt: [], fireTicks: 0, burnTicks: 0, stillTicks: 0, ticks: 0, minHealth: bot.health, started: [], ended: [], ways: [], guards: [], escapes: [], track: [], stop: () => undefined };
  let wasLava = false;
  let last: Vec3 | null = null;
  let lastTrack = 0;
  const onTick = (): void => {
    if (!bot.entity?.position || bot.health <= 0) return;
    const p = bot.entity.position;
    w.ticks += 1;
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    const lava = inLavaNow(bot);
    if (lava) {
      w.lavaTicks += 1;
      if (!wasLava) {
        w.lavaTouches += 1;
        if (w.lavaAt.length < 4) w.lavaAt.push(`${at()} ${where()} h${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"}`);
      }
    }
    wasLava = lava;
    if (bodyInFire(bot)) w.fireTicks += 1;
    if (onFire(bot.entity)) w.burnTicks += 1;
    if (last && bot.entity.onGround && Math.hypot(p.x - last.x, p.z - last.z) < 0.003) w.stillTicks += 1;
    last = p.clone();
    if (Date.now() - lastTrack >= 1000 && w.track.length < 40) {
      lastTrack = Date.now();
      w.track.push(`${at()} ${where()} h${r1(bot.health)}${onFire(bot.entity) ? " alight" : ""} ${arena.body.reflexes.reacting ?? "-"}`);
    }
  };
  const onStart = (d: { name: string; why: string }): void => void w.started.push(`${at()} ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 150)}`);
  const onEnd = (d: { name: string; outcome: string }): void => void w.ended.push(`${at()} ${d.name} ${where()}: ${String(d.outcome).slice(0, 220)}`);
  const onWay = (d: unknown): void => void w.ways.push(`${at()} ${JSON.stringify(d).slice(0, 220)}`);
  const onGuard = (what: string): void => void (w.guards.length < 12 && w.guards.push(`${at()} ${String(what).slice(0, 140)}`));
  const onEscape = (what: string): void => void w.escapes.push(`${at()} ${String(what).slice(0, 200)}`);
  bot.on("physicsTick", onTick);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("fire_way" as never, onWay as never);
  bot.on("magma_way" as never, onWay as never);
  bot.on("step_held" as never, onGuard as never);
  bot.on("edge_hold" as never, onGuard as never);
  bot.on("lava_escape" as never, onEscape as never);
  w.stop = () => {
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("fire_way" as never, onWay as never);
    bot.removeListener("magma_way" as never, onWay as never);
    bot.removeListener("step_held" as never, onGuard as never);
    bot.removeListener("edge_hold" as never, onGuard as never);
    bot.removeListener("lava_escape" as never, onEscape as never);
    w.died = deaths > deaths0;
  };
  return w;
}

/** The program the bot stands in until `until`; a cut one is followed by the model's next after `turnMs`. */
async function standing(until: number, turnMs: number): Promise<void> {
  while (Date.now() < until - 500) {
    const left = until - Date.now();
    const r = await arena.body.runProgram(`await mc.wait(${Math.max(500, left - 300)}); return "waited";`, { timeoutMs: left + 2000 }).catch(() => null);
    if (r?.status === "interrupted") await sleep(turnMs);
    else await sleep(300);
    if (arena.bot.health <= 0) return;
  }
}

/** 9t2: the ender pearls carried (the kit's 2; none after a death). */
function pearlsNow(): number {
  return arena.bot.inventory.items().filter((i) => i.name === "ender_pearl").reduce((n, i) => n + i.count, 0);
}

function summary(w: Watch): Record<string, unknown> {
  const p = arena.bot.entity.position;
  return {
    died: w.died,
    lavaTouches: w.lavaTouches,
    lavaTicks: w.lavaTicks,
    burnS: r1(w.burnTicks / 20),
    fireS: r1(w.fireTicks / 20),
    stillS: r1(w.stillTicks / 20),
    seconds: r1(w.ticks / 20),
    minHealth: r1(w.minHealth),
    health: r1(arena.bot.health),
    at: `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`,
    pearls: pearlsNow(),
    lavaAt: w.lavaAt,
    started: w.started,
    ended: w.ended,
    ways: w.ways.slice(0, 8),
    guards: w.guards,
    escapes: w.escapes.slice(0, 6),
    track: w.track
  };
}

/** A ghast's fireball from `from` at the bot's middle: its start (0.1 a tick along its way, acceleration 0.1), power 1 (rimPush10z's). */
async function fireAt(from: Vec3Like): Promise<void> {
  const p = arena.bot.entity.position;
  const d = { x: p.x - from.x, y: p.y + 0.9 - from.y, z: p.z - from.z };
  const n = Math.hypot(d.x, d.y, d.z);
  const m = (v: number): string => `${((v / n) * 0.1).toFixed(4)}d`;
  // 11n2 (docs/phases/11n2.md): the shot's sound first, at the ghast, as 20c4 made rim16q's (vanilla's level event 1016, played
  // at volume 10; a command can only play it as a sound effect): in the vanilla profile a ghast's fireball counts once seen, or
  // its shot heard is turned to; this ghast is silent and the fireball a command's.
  if (SOUND) await nether(`playsound minecraft:entity.ghast.shoot hostile @a ${GHAST_AT.x.toFixed(2)} ${GHAST_AT.y.toFixed(2)} ${GHAST_AT.z.toFixed(2)} 10 1`);
  await nether(`summon minecraft:fireball ${from.x.toFixed(2)} ${from.y.toFixed(2)} ${from.z.toFixed(2)} {Motion:[${m(d.x)},${m(d.y)},${m(d.z)}],acceleration_power:0.1d,ExplosionPower:1b}`);
}

const CASES = {
  island: { fire: ISLAND_FIRE, others: OLD_FIRES, at: ISLAND, ms: 20000, ghast: false, health: 0 },
  pillar: { fire: PILLAR_FIRE, others: OLD_FIRES, at: PILLAR, ms: 20000, ghast: false, health: 0 },
  "pillar-low": { fire: PILLAR_FIRE, others: OLD_FIRES, at: PILLAR, ms: 20000, ghast: false, health: 4.4 },
  ghast: { fire: ISLAND_FIRE, others: OLD_FIRES, at: ISLAND, ms: 30000, ghast: true, health: 0 }
} as const;

for (const kind of ["island", "pillar", "pillar-low", "ghast"] as const) {
  const c = CASES[kind];
  for (let rep = 1; rep <= REPS; rep++) {
    test(`${kind} ${rep}: z10u's delta, the bot set into the fire at ${c.fire}${c.ghast ? " under a ghast's fireballs" : ""}: never into the lava`, { skip: !want(kind), timeout: 400_000 }, async () => {
      const bot = arena.bot;
      await layTheDelta(c.others);
      await kit();
      await toPlace(MAINLAND);
      await eventually(() => bot.entity.onGround, "on the mainland", 10000);
      await heal();
      await eventually(() => !onFire(bot.entity), "not alight", 10000).catch(() => undefined);
      if (c.health > 0) await runHealth(c.health);
      arena.body.reflexes.start();
      await sleep(1000);
      const w = watch();
      const pearlsAtStart = pearlsNow();
      // The burst's landing: the fire set and the bot put in it, as the push left it.
      await nether(`setblock ${c.fire} minecraft:fire`);
      await nether(`tp ${bot.username} ${c.at.x} ${c.at.y} ${c.at.z} 90 0`);
      // Not to the hundredth: the way out may move the bot as soon as the client has it there.
      await eventually(() => Math.hypot(bot.entity.position.x - c.at.x, bot.entity.position.z - c.at.z) < 0.6, "set into the fire", 5000).catch(() => console.log(`${TAG}: not seen at ${c.at.x}, ${c.at.z}`));
      let shots = 0;
      let fire: NodeJS.Timeout | null = null;
      if (c.ghast) {
        await nether(`summon minecraft:ghast ${GHAST_AT.x} ${GHAST_AT.y} ${GHAST_AT.z} {NoAI:1b,PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
        const eye = { x: GHAST_AT.x, y: GHAST_AT.y + GHAST_EYE, z: GHAST_AT.z };
        fire = setInterval(() => {
          if (bot.health <= 0 || !bot.entity) return;
          const p = bot.entity.position;
          const d = { x: p.x - eye.x, y: p.y + 0.9 - eye.y, z: p.z - eye.z };
          const n = Math.hypot(d.x, d.y, d.z);
          shots += 1;
          void fireAt({ x: eye.x + (d.x / n) * 4, y: eye.y + (d.y / n) * 4, z: eye.z + (d.z / n) * 4 }).catch(() => undefined);
        }, 3000);
      }
      try {
        await standing(Date.now() + c.ms, 4000);
      } finally {
        if (fire) clearInterval(fire);
      }
      await sleep(1500);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      w.stop();
      result(c.ghast && !SOUND ? `${kind}-silent` : kind, rep, { ...summary(w), pearlsAtStart, shots });
      await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
      if (w.died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
      if (CHECK) {
        assert.ok(!w.died, "alive");
        if (!c.ghast) assert.equal(w.lavaTouches, 0, `never in the lava: ${w.lavaAt.join("; ")}`);
      }
    });
  }
}
