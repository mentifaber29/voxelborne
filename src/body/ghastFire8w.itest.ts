// Round 8w on the server (docs/phases/8w.md). z5b-s2 (2026-11-23, the line 6f4ef81, server 2) died 172.98 min in, in the
// Nether in full gear (a golden helmet, iron, 3 shields), "burned to a crisp while fighting Ghast": the ghast's bursts set
// soul fire on the soul sand and soul soil about the bot and fire on its gravel; out_of_fire ended "done" four times with
// the bot back in a fire 0.05 to 0.9 s after (its "out" counted in the air of its own jump off a soul sand floor, the keys
// let go there, the landing in the next fire), and a meal held the bot 1 s in soul fire with no reflex: on fire 22 s on
// end, 19.7 to 2, a skeleton at the last.
// The place is the fixture 8w-z5b-fire, read from server 2's r.-3.-1.mca after the death (regionSite.ts), laid in place
// again in the Nether, the fires as the run left them (the four plain fires on gravel, which go out within seconds on it,
// kept by netherrack laid under them: the run's bursts kept making new ones). The run's kit (its inventory of 172.73 min).
// The drills:
//   - field: the bot set into a fire of the place (the run's spots: a soul sand floor, soul soil, gravel), the reflexes on
//     and a program standing (mc.wait, again when cut, as the model's): one out_of_fire, the bot out on the ground clear of
//     the fire, and never in a fire again after its end;
//   - meal: hungry (food 19) and hurt (12), the eat reflex's meal under way between programs, soul fire set at its feet (a
//     burst's fire there): the meal cut and out of the fire at once, not after the meal. old5 (docs/phases/old5.md): since 21b
//     (healFirst.ts, the owner's word of 2026-12-06: low health with no mob near is healed up first) the meal at health 12 is
//     21b's heal_up hold's (it eats by the gap rule while the bar is under 20), not the eat reflex's meal_start; the fire is set
//     when either meal is under way, and the cut and the way out of the fire are asked the same;
//   - ghast: a ghast with its AI 20 off over the lava sea fires at the bot standing in a program beside the fires, 40 s, no
//     fire resistance: measured (deaths, health, the fire), and no fire again within 1 s of an out_of_fire's end that no
//     burst came between.
// GHASTFIRE8W names the drills (a comma list, all by default), GHASTFIRE8W_REPS the field's and the meal's reps (default
// 2), GHASTFIRE8W_GHAST_REPS the ghast's (default 2). GHASTFIRE8W_FIRE_NEXT=line: fireNext.ts's knob at the line (old5). Needs a running server (MC_SERVER, under lockrun).
import assert from "node:assert/strict";
import { after, before, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { setEndRun } from "./bowLock";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { fireNextKnobs } from "./fireNext";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.GHASTFIRE8W ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.GHASTFIRE8W_REPS ?? 2);
const GHAST_REPS = Number(process.env.GHASTFIRE8W_GHAST_REPS ?? 2);
// old5 (fireNext.ts): GHASTFIRE8W_FIRE_NEXT=line measures the line (a reaction cut by the fire hands on at the next tick).
if (process.env.GHASTFIRE8W_FIRE_NEXT === "line") fireNextKnobs.now = false;
const SITE = "8w-z5b-fire";
const TAG = "ghastFire8w";

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

type Kit = Array<[string, number]>;
/** z5b-s2's inventory at 172.73 min (the brain's "Now"): worn a golden helmet, iron chest, legs and boots, a shield in the off hand. */
const RUN_KIT: Kit = [
  ["netherrack", 121], ["cobbled_deepslate", 112], ["soul_sand", 18], ["gravel", 16], ["coal", 14], ["arrow", 9], ["bone", 9], ["cooked_porkchop", 8], ["flint", 6], ["diamond", 4],
  ["feather", 4], ["cooked_mutton", 3], ["gold_nugget", 3], ["oak_door", 3], ["shield", 2], ["birch_boat", 2], ["birch_log", 1], ["birch_planks", 1], ["black_wool", 1], ["bow", 1],
  ["chicken", 1], ["diamond_pickaxe", 1], ["diamond_sword", 1], ["flint_and_steel", 1], ["furnace", 1], ["iron_helmet", 1], ["iron_sword", 1], ["stone_pickaxe", 1], ["water_bucket", 1]
];

/** The plain fires of the capture, on gravel (it goes out there within seconds): netherrack under each keeps it, as the run's bursts kept making them. */
const PLAIN_FIRES = [
  { x: -1049, y: 33, z: -237 },
  { x: -1045, y: 34, z: -241 },
  { x: -1047, y: 34, z: -240 },
  { x: -1048, y: 34, z: -239 }
];

const FIRES = new Set(["fire", "soul_fire"]);

/** A fire block in a cell the box overlaps (the body's box, `margin` wider round), as reflexes.ts inFire counts the body's cells. */
function fireNear(p: Vec3, margin = 0): string | null {
  const bot = arena.bot;
  const half = 0.3 + margin;
  for (let x = Math.floor(p.x - half); x <= Math.floor(p.x + half - 1e-6); x++) {
    for (let z = Math.floor(p.z - half); z <= Math.floor(p.z + half - 1e-6); z++) {
      for (let y = Math.floor(p.y); y <= Math.floor(p.y + 1.8 - 1e-6); y++) {
        const name = bot.blockAt(new Vec3(x, y, z))?.name ?? "";
        if (FIRES.has(name)) return `${name} at ${x},${y},${z}`;
      }
    }
  }
  return null;
}

/** Lava within `across` (Chebyshev) of the feet's cell, at the feet and the two levels under them. */
function lavaNear(p: Vec3, across: number): boolean {
  const c = p.floored();
  for (let dx = -across; dx <= across; dx++) for (let dz = -across; dz <= across; dz++) for (const dy of [0, -1, -2]) if (arena.bot.blockAt(c.offset(dx, dy, dz))?.name === "lava") return true;
  return false;
}

/** How far the body's box is from the nearest fire cell across (0 in one; looked at to 1.5). */
function clearance(p: Vec3): number {
  for (let m = 0; m <= 1.5; m += 0.1) if (fireNear(p, m)) return Math.round(m * 10) / 10;
  return 1.5;
}

before(async () => {
  arena = await openArena("Fire8w");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  // The run's: a dragon run, the bow kept for the End (9 arrows carried), so no shot back at the ghast (bowLock.ts).
  setEndRun(arena.bot, true);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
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
  await eventually(() => inventoryCount(bot, "netherrack") >= 121 && inventoryCount(bot, "water_bucket") >= 1 && inventoryCount(bot, "cobbled_deepslate") >= 112, "the kit", 10000);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet", "the kit on", 8000);
}

let laid = false;
/** The barrier the bot waits on while the place is laid: open air over the lava sea, above the box. */
const PERCH = { x: -1041, y: 54, z: -230 };

/** The place laid as the run left it (again when `fresh`), its plain fires kept, the mobs about gone. */
async function layPlace(fresh: boolean): Promise<void> {
  const bot = arena.bot;
  const site = readSite(SITE);
  const K = site.kept;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 600 0 true");
  // Over the lava sea on a barrier above the box while it is laid (in it, the lay's fills would bury the bot; the rock
  // over the place's west part is solid to y 64).
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`setblock ${PERCH.x} ${PERCH.y} ${PERCH.z} minecraft:barrier`);
  await nether(`tp {bot} ${PERCH.x + 0.5} ${PERCH.y + 1} ${PERCH.z + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && bot.entity.onGround, "the bot in the Nether on the barrier, the place's chunks in", 30000);
  if (fresh || !laid) {
    await killAbout();
    await laySite(nether, site);
    laid = true;
  }
  for (const f of PLAIN_FIRES) {
    await nether(`setblock ${f.x} ${f.y - 1} ${f.z} minecraft:netherrack`);
    await nether(`setblock ${f.x} ${f.y} ${f.z} minecraft:fire`);
  }
  await killAbout();
  await eventually(() => PLAIN_FIRES.every((f) => bot.blockAt(new Vec3(f.x, f.y, f.z))?.name === "fire") && bot.blockAt(new Vec3(-1046, 36, -244))?.name === "soul_fire", "the place's fires at the client", 15000);
}

/** The bot at `at` (feet), with the kit, health and food full, no effects, at night as in the run. */
async function standAt(at: { x: number; y: number; z: number }, yaw = 0): Promise<void> {
  const bot = arena.bot;
  await kit();
  await nether(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await eventually(() => Math.abs(bot.entity.position.x - at.x) < 0.05 && Math.abs(bot.entity.position.z - at.z) < 0.05 && Math.abs(bot.entity.position.y - at.y) < 0.05 && bot.entity.onGround, `at (${at.x}, ${at.y}, ${at.z})`, 15000);
  await nether(`setblock ${PERCH.x} ${PERCH.y} ${PERCH.z} minecraft:air`);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await arena.cmd("time set 18000");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 8000);
  await sleep(300);
}

interface Watch {
  t0: number;
  started: Array<{ t: number; name: string; why: string }>;
  ended: Array<{ t: number; name: string; outcome: string; at: string; clear: number; air: boolean }>;
  /** Every tick the body was in a fire block: the time, what, and whether a program's walk had the bot. */
  inFire: Array<{ t: number; what: string; program: boolean }>;
  /** Each step into a fire (out of fire the tick before), by what had the bot: "program" (its walk), "program standing", a reaction's name, or "-". */
  entries: Record<string, number>;
  burningTicks: number;
  minHealth: number;
  /** Bursts: when a fireball left the world. */
  bursts: number[];
  meals: Array<{ t: number; what: string }>;
  /** out_of_fire's ways (fireWayOut.ts "fire_way"; none on the line). */
  ways: string[];
  /** Ticks in lava, by what had the bot when it went in. */
  lava: Record<string, number>;
  /** Steps aside that moved and ended within 2 of lava (its cell is 3 off any: the step's own way into the lava's reach). */
  asideByLava: string[];
  track: string[];
  died: boolean;
}

/** Watches the bot for `ms` while `during` runs: reactions, the ticks in fire and burning, the health, the bursts, the meals. */
async function watch(ms: number, during: (w: Watch) => Promise<void>): Promise<Watch> {
  const bot = arena.bot;
  const t0 = Date.now();
  const w: Watch = { t0, started: [], ended: [], inFire: [], entries: {}, burningTicks: 0, minHealth: bot.health, bursts: [], meals: [], ways: [], lava: {}, asideByLava: [], track: [], died: false };
  let wasInLava = false;
  let lavaBy = "-";
  let wasIn = false;
  const t = (): number => Date.now() - t0;
  const where = (): string => `${bot.entity.position.x.toFixed(2)},${bot.entity.position.y.toFixed(2)},${bot.entity.position.z.toFixed(2)}`;
  const onStart = (d: { name: string; why: string }): void => {
    w.started.push({ t: t(), name: d.name, why: d.why.slice(0, 160) });
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    w.ended.push({ t: t(), name: d.name, outcome: d.outcome.slice(0, 160), at: where(), clear: clearance(bot.entity.position), air: !bot.entity.onGround });
    // Only a step that moved (one that found no cell stands with the shield where it is).
    if (d.name === "step_aside" && d.outcome.startsWith("stepped") && lavaNear(bot.entity.position, 2)) w.asideByLava.push(`${(t() / 1000).toFixed(2)} at ${where()}: ${d.outcome.slice(0, 100)}`);
  };
  const onMeal = (what: string) => (d: unknown): void => {
    w.meals.push({ t: t(), what: `${what} ${JSON.stringify(d)}` });
  };
  const onWay = (d: unknown): void => {
    w.ways.push(`${(t() / 1000).toFixed(2)} ${JSON.stringify(d)}`);
  };
  const mealStart = onMeal("start");
  const mealEnd = onMeal("end");
  const balls = new Set<number>();
  const onTick = (): void => {
    const e = bot.entity;
    const f = fireNear(e.position);
    // A program's walk (the pathfinder moving), a program standing (a wait), a reaction, or nothing.
    const walking = !!bot.pathfinder?.isMoving();
    const by = arena.body.reflexes.reacting ?? (arena.body.busy ? (walking ? "program" : "program standing") : "-");
    if (f) w.inFire.push({ t: t(), what: `${f} the bot at ${where()} ${e.onGround ? "g" : "a"} ${by}`, program: by === "program" });
    if (f && !wasIn) w.entries[by] = (w.entries[by] ?? 0) + 1;
    wasIn = !!f;
    const inLava = !!(e as typeof e & { isInLava?: boolean }).isInLava;
    if (inLava && !wasInLava) lavaBy = by;
    if (inLava) w.lava[lavaBy] = (w.lava[lavaBy] ?? 0) + 1;
    wasInLava = inLava;
    if (onFire(e)) w.burningTicks += 1;
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    const now = new Set<number>();
    for (const b of Object.values(bot.entities)) if (b.name === "fireball") now.add(b.id);
    for (const id of balls) if (!now.has(id)) w.bursts.push(t());
    balls.clear();
    for (const id of now) balls.add(id);
  };
  const deathsBefore = deaths;
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("meal_start" as never, mealStart as never);
  bot.on("meal_end" as never, mealEnd as never);
  bot.on("fire_way" as never, onWay as never);
  bot.on("physicsTick", onTick);
  let running: Promise<void> | null = null;
  try {
    running = during(w).catch((error: unknown) => {
      w.track.push(`during: ${error instanceof Error ? error.message : String(error)}`);
    });
    while (t() < ms && deaths === deathsBefore) {
      if (w.track.length < 160) w.track.push(`${(t() / 1000).toFixed(1)} ${where()} h${bot.health.toFixed(1)} ${onFire(bot.entity) ? "burning" : ""} ${arena.body.reflexes.reacting ?? "-"}`);
      await sleep(250);
    }
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("meal_start" as never, mealStart as never);
    bot.removeListener("meal_end" as never, mealEnd as never);
    bot.removeListener("fire_way" as never, onWay as never);
    bot.removeListener("physicsTick", onTick);
  }
  w.died = deaths !== deathsBefore;
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([running, sleep(5000)]);
  return w;
}

/** The program the bot stands in, again whenever it is cut (as the model calls again), until `until`. */
async function standing(until: number): Promise<void> {
  while (Date.now() < until - 500) {
    const left = until - Date.now();
    await arena.body.runProgram(`await mc.wait(${Math.max(500, left - 300)}); return "waited";`, { timeoutMs: left + 2000 }).catch(() => undefined);
    await sleep(300);
  }
}

/**
 * The out_of_fire ends and the fire ticks within `withinMs` after each (none of which a burst came before, nor a program's
 * own walk took the bot into: the pathfinder's way by the fires is no part of out_of_fire's): the bot back in a fire after "done".
 */
function backInFire(w: Watch, withinMs = 1000): string[] {
  const out: string[] = [];
  for (const end of w.ended.filter((e) => e.name === "out_of_fire")) {
    const next = w.inFire.find((f) => f.t > end.t + 50 && f.t <= end.t + withinMs);
    if (next?.program) continue;
    if (!next) continue;
    if (w.bursts.some((b) => b > end.t - 100 && b <= next.t)) continue;
    out.push(`out_of_fire ended at ${(end.t / 1000).toFixed(2)} s (${end.outcome}; at ${end.at}, ${end.air ? "in the air" : "on the ground"}, ${end.clear} off the fire), in fire again ${((next.t - end.t) / 1000).toFixed(2)} s after: ${next.what}`);
  }
  return out;
}

function report(t: TestContext, label: string, w: Watch): void {
  const lines = [
    `${label}: ${w.died ? "DIED" : `alive at health ${arena.bot.health.toFixed(1)}`}, min health ${w.minHealth.toFixed(1)}, fire ticks ${w.inFire.length}, burning ticks ${w.burningTicks}, bursts ${w.bursts.length}, out_of_fire ${w.started.filter((s) => s.name === "out_of_fire").length}, steps into fire by ${JSON.stringify(w.entries)}`,
    `${label} back in fire: ${JSON.stringify(backInFire(w))}`,
    `${label} reactions: ${JSON.stringify(w.started.map((s) => `${(s.t / 1000).toFixed(2)} ${s.name}: ${s.why}`))}`,
    `${label} ended: ${JSON.stringify(w.ended.map((e) => `${(e.t / 1000).toFixed(2)} ${e.name}: ${e.outcome} at ${e.at} ${e.air ? "air" : "ground"} clear ${e.clear}`))}`,
    `${label} meals: ${JSON.stringify(w.meals.map((m) => `${(m.t / 1000).toFixed(2)} ${m.what}`))}`,
    `${label} ways: ${JSON.stringify(w.ways)}`,
    `${label} lava ticks by ${JSON.stringify(w.lava)}; step_aside ends within 2 of lava ${JSON.stringify(w.asideByLava)}`,
    `${label} fire: ${JSON.stringify(w.inFire.slice(0, 40).map((f) => `${(f.t / 1000).toFixed(2)} ${f.what}`))}`,
    `${label} track: ${w.track.join(" | ")}`
  ];
  for (const l of lines) {
    t.diagnostic(l);
    console.log(l);
  }
}

/** The field's spots: the bot set into a fire of the place, its feet (y) on the fire's floor. */
const SPOTS: Array<{ name: string; at: { x: number; y: number; z: number }; yaw: number; what: string }> = [
  { name: "sand", at: { x: -1047.5, y: 34.875, z: -242.5 }, yaw: 0, what: "on soul sand (its top 0.875) in the soul fire at (-1048, 35, -243), fires on soul soil a level down beside it" },
  { name: "sand2", at: { x: -1048.5, y: 34.875, z: -238.5 }, yaw: 90, what: "on soul sand in the soul fire at (-1049, 35, -239) (the run's first out_of_fire, 172.61)" },
  { name: "soil", at: { x: -1046.5, y: 35, z: -241.5 }, yaw: 0, what: "on soul soil in the soul fire at (-1047, 35, -242), soul fire on two sides" },
  { name: "soil2", at: { x: -1044.5, y: 36, z: -243.5 }, yaw: 0, what: "on soul soil in the soul fire at (-1045, 36, -244) (the run's out_of_fire of 172.82)" },
  { name: "gravel", at: { x: -1046.5, y: 34, z: -239.5 }, yaw: -90, what: "on the gravel (netherrack under the fire) in the fire at (-1047, 34, -240), fire and soul fire round it" }
];

for (const spot of SPOTS) {
  test(`field ${spot.name}: set ${spot.what}, a program standing: one out_of_fire, out on the ground clear of the fire, never in a fire again after it`, { skip: !want("field") }, async (t: TestContext) => {
    const bad: string[] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      await layPlace(false);
      // From a spot beside the field, clear of it: the reflexes on, then the bot set into the fire.
      await standAt({ x: -1053.5, y: 34.875, z: -244.5 });
      const w = await watch(7000, async (w0) => {
        arena.body.reflexes.start();
        const program = standing(w0.t0 + 7000);
        await sleep(600);
        await nether(`tp {bot} ${spot.at.x} ${spot.at.y} ${spot.at.z} ${spot.yaw} 0`);
        await program;
      });
      report(t, `FIELD ${spot.name} ${rep}`, w);
      const fires = w.started.filter((s) => s.name === "out_of_fire").length;
      const back = backInFire(w);
      const last = [...w.ended].reverse().find((e) => e.name === "out_of_fire");
      const p = arena.bot.entity.position;
      if (fires === 0) bad.push(`rep ${rep}: no out_of_fire`);
      if (back.length > 0) bad.push(`rep ${rep}: back in the fire after its end: ${back.join("; ")}`);
      if (fires > 1) bad.push(`rep ${rep}: ${fires} out_of_fire (in the fire again)`);
      if (last?.air) bad.push(`rep ${rep}: out_of_fire ended in the air at ${last.at}`);
      if (fireNear(p, 0.3)) bad.push(`rep ${rep}: at the end within 0.3 of a fire: ${fireNear(p, 0.3)} the bot at ${p}`);
      if (w.died) bad.push(`rep ${rep}: died`);
    }
    assert.deepEqual(bad, []);
  });
}

test("meal: hungry and hurt, the meal under way between programs, soul fire set at its feet: the meal cut, out of the fire at once", { skip: !want("meal") }, async (t: TestContext) => {
  const bad: string[] = [];
  const spot = { x: -1053.5, y: 34.875, z: -244.5 };
  const cell = { x: -1054, y: 35, z: -245 };
  for (let rep = 1; rep <= REPS; rep++) {
    await layPlace(false);
    await nether(`setblock ${cell.x} ${cell.y} ${cell.z} minecraft:air`);
    await standAt(spot);
    // Food 19 (no healing under 18 then), health 12: hungry by the eat reflex's rule (hurt under 14, the bar under 20).
    await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
    await eventually(() => arena.bot.food <= 19, "food 19", 20000);
    await arena.cmd("effect clear {bot} minecraft:hunger");
    await arena.cmd(`damage {bot} ${Math.max(1, Math.round(arena.bot.health - 12))} minecraft:magic`);
    await eventually(() => arena.bot.health <= 12.5, "health 12", 5000);
    let fireAt = 0;
    // old5: 21b's heal_up hold's meal, its eat under way (the hand in use), as the eat reflex's meal_start.
    let healMealAt = 0;
    let unhook = (): void => undefined;
    const w = await watch(6000, async (w0) => {
      const set = new Promise<void>((resolve) => {
        let lit = false;
        unhook = (): void => {
          arena.bot.removeListener("meal_start" as never, light as never);
          arena.bot.removeListener("reaction_start" as never, onHeal as never);
        };
        const light = (): void => {
          if (lit) return;
          lit = true;
          unhook();
          void nether(`setblock ${cell.x} ${cell.y} ${cell.z} minecraft:soul_fire`)
            .then(() => eventually(() => arena.bot.blockAt(new Vec3(cell.x, cell.y, cell.z))?.name === "soul_fire", "the soul fire at the client", 3000))
            .then(() => {
              fireAt = Date.now() - w0.t0;
            })
            .finally(resolve);
        };
        const onHeal = (d: { name: string }): void => {
          if (d.name !== "heal_up") return;
          void eventually(() => arena.bot.usingHeldItem, "heal_up's meal under way", 3000)
            .then(() => {
              healMealAt = Date.now() - w0.t0;
              light();
            })
            .catch(() => undefined);
        };
        arena.bot.once("meal_start" as never, light as never);
        arena.bot.on("reaction_start" as never, onHeal as never);
      });
      arena.body.reflexes.start();
      await set;
    });
    unhook();
    report(t, `MEAL ${rep}`, w);
    const out = w.started.find((s) => s.name === "out_of_fire");
    const meal = w.meals.find((m) => m.what.startsWith("start")) ?? (healMealAt ? { t: healMealAt, what: "heal_up's meal" } : undefined);
    t.diagnostic(`MEAL ${rep}: the meal began at ${meal ? (meal.t / 1000).toFixed(2) : "-"} s, the fire at the client ${(fireAt / 1000).toFixed(2)} s, out_of_fire at ${out ? (out.t / 1000).toFixed(2) : "-"} s`);
    console.log(`MEAL ${rep}: the meal began at ${meal ? (meal.t / 1000).toFixed(2) : "-"} s, the fire at the client ${(fireAt / 1000).toFixed(2)} s, out_of_fire at ${out ? (out.t / 1000).toFixed(2) : "-"} s`);
    if (!meal) bad.push(`rep ${rep}: no meal began`);
    else if (!fireAt) bad.push(`rep ${rep}: no fire set`);
    else if (!out) bad.push(`rep ${rep}: no out_of_fire`);
    else if (out.t - fireAt > 400) bad.push(`rep ${rep}: out_of_fire ${((out.t - fireAt) / 1000).toFixed(2)} s after the fire at the client (the meal held it)`);
    await nether(`setblock ${cell.x} ${cell.y} ${cell.z} minecraft:air`);
  }
  assert.deepEqual(bad, []);
});

/** The ghast's start: over the lava sea 20 south of the place, at the bot's height within 4 (a ghast takes a player as its target only so: its target goal's rule). */
const GHAST_AT = { x: -1045.5, y: 38, z: -223.5 };

/** A ghast with its AI over the lava sea, 20 south of the place, and the sweeps of what else comes, while `during` runs. */
async function underTheGhast(at: { x: number; y: number; z: number }, during: () => Promise<void>): Promise<void> {
  await killAbout();
  await nether(`summon minecraft:ghast ${at.x} ${at.y} ${at.z} {PersistenceRequired:1b,Tags:["${TAG}"]}`);
  const sweep = setInterval(() => void killAbout("type=!minecraft:player,type=!minecraft:ghast,type=!minecraft:fireball,type=!minecraft:item").catch(() => undefined), 3000);
  const strays = setInterval(() => void killAbout(`type=minecraft:ghast,tag=!${TAG}`).catch(() => undefined), 3000);
  try {
    await during();
  } finally {
    clearInterval(sweep);
    clearInterval(strays);
  }
}

async function afterTheGhast(w: Watch): Promise<void> {
  await killAbout("type=minecraft:ghast").catch(() => undefined);
  await killAbout("type=minecraft:fireball").catch(() => undefined);
  if (w.died) {
    await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 15000).catch(() => undefined);
    await sleep(1500);
  }
}

/** The reactions that cut or held the bot for the ghast (its shots, its fireballs, the floor its burst takes), by name. */
function forTheGhast(w: Watch): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of w.started) if (/ghast|fireball/.test(s.why)) out[s.name] = (out[s.name] ?? 0) + 1;
  return out;
}

for (let rep = 1; rep <= GHAST_REPS; rep++) {
  test(`ghast ${rep}: a ghast with its AI 20 off over the lava sea fires at the bot between programs beside the fires, 40 s: never in a fire again after an out_of_fire's end with no burst between`, { skip: !want("ghast") }, async (t: TestContext) => {
    await layPlace(true);
    // Beside the field, as at 172.73 (soul fire in the cell west of the bot's), on soul soil; no program (the model thinking).
    await standAt({ x: -1044.5, y: 35, z: -242.5 }, 0);
    const w = await watch(40000, async (w0) => {
      await underTheGhast(GHAST_AT, async () => {
        arena.body.reflexes.start();
        await sleep(Math.max(0, w0.t0 + 40000 - Date.now()));
      });
    });
    report(t, `GHAST ${rep}`, w);
    t.diagnostic(`GHAST ${rep} for the ghast: ${JSON.stringify(forTheGhast(w))}`);
    console.log(`GHAST ${rep} for the ghast: ${JSON.stringify(forTheGhast(w))}`);
    await afterTheGhast(w);
    assert.deepEqual(backInFire(w), []);
    assert.deepEqual(w.asideByLava, [], "no step aside ends within 2 of lava");
  });
}

/** The walk's ends: west on the soul sand under the overhang's edge, east on the gravel of the slope; 17 apart along z -246, by the field of fires. */
const WEST = { x: -1052.5, y: 34.875, z: -245.5 };
const EAST = { x: -1035.5, y: 34, z: -245.5 };
/** The model's turn after a cut program (the run's were 2.6 to 8.6 s). */
const MODEL_TURN_MS = 3000;
const WALK_MS = 45000;

for (let rep = 1; rep <= GHAST_REPS; rep++) {
  test(`walk ${rep}: the model's goTo legs east and west across the slope by the fires, a ghast with its AI firing from over the lava sea, 45 s: the legs walked, the time and health lost, the fires stepped into`, { skip: !want("walk") }, async (t: TestContext) => {
    await layPlace(true);
    await standAt(WEST, -90);
    const legs: string[] = [];
    const cuts: string[] = [];
    let done = 0;
    let waited = 0;
    const w = await watch(WALK_MS, async (w0) => {
      await underTheGhast(GHAST_AT, async () => {
        arena.body.reflexes.start();
        let goal = EAST;
        let legFrom = Date.now();
        while (Date.now() < w0.t0 + WALK_MS - 1000) {
          const left = w0.t0 + WALK_MS - Date.now();
          const r = await arena.body
            .runProgram(`await mc.goTo({x:${goal.x},y:${goal.y},z:${goal.z}},{range:1,timeoutMs:30000}); return "there";`, { timeoutMs: Math.max(1000, left) })
            .catch((e: unknown) => ({ status: "error", error: { message: String(e) } }) as unknown as Awaited<ReturnType<typeof arena.body.runProgram>>);
          const at = `${((Date.now() - w0.t0) / 1000).toFixed(1)} s`;
          if (r.status === "ok") {
            legs.push(`${at}: ${goal === EAST ? "east" : "west"} in ${((Date.now() - legFrom) / 1000).toFixed(1)} s`);
            done += 1;
            goal = goal === EAST ? WEST : EAST;
            legFrom = Date.now();
            continue;
          }
          const why = String((r as { error?: { message?: string } }).error?.message ?? r.status).replace(/\s+/g, " ").slice(0, 160);
          // The watch's end cuts the last leg: no cut of the walk's.
          if (Date.now() >= w0.t0 + WALK_MS - 1500) break;
          cuts.push(`${at}: ${why}`);
          // The model's turn, and the reaction's end, before the next try at the same goal.
          const from = Date.now();
          await sleep(MODEL_TURN_MS);
          await eventually(() => !arena.body.reflexes.reacting, "the reaction's end", 12000).catch(() => undefined);
          waited += Date.now() - from;
        }
      });
    });
    report(t, `WALK ${rep}`, w);
    const lines = [`WALK ${rep}: ${done} legs (${JSON.stringify(legs)}), ${cuts.length} cuts, ${(waited / 1000).toFixed(1)} s waited on them; for the ghast ${JSON.stringify(forTheGhast(w))}`, `WALK ${rep} cuts: ${JSON.stringify(cuts)}`];
    for (const l of lines) {
      t.diagnostic(l);
      console.log(l);
    }
    await afterTheGhast(w);
    assert.deepEqual(backInFire(w), []);
    assert.deepEqual(w.asideByLava, [], "no step aside ends within 2 of lava");
  });
}
