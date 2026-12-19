// Round 8i on the server: a witch at night on open ground. The death of z2g-s3 (2026-11-23, 53.6 min, the line adf8349,
// "EvalBot was killed by Witch using magic"): at night at the surface in full gear (a golden helmet, iron, a shield, a
// stone sword), health 20, food 20, mc.gatherFood was cut by the defend against a zombie 3 off; a witch's poison came,
// the defend was cut ("health 20/20": the poison counted as lost, 7j) and the low-health flight (`flee`) ran 38 blocks
// away from the zombie for its 12 s, the witch after it; then `recover` stood the bot still 11 s, the witch 8 off in
// its sight, waiting to heal while the poison took 1 every 1.25 s; a harming potion (8.7 to 5.7), the poison to 3.8, a
// second harming: dead.
//
// The field (W, 97 by 97 grass on dirt in the sky, barriers round it, no roof, lit so that nothing spawns), at night;
// the bot in its middle in z2g-s3's kit, health 20, the hunger bar 19 or 20 with no saturation (as after a long walk);
// no program (the reflexes alone). Cases:
//  1. "alone": a witch 12 north.
//  2. "zombie": a witch 12 north and a zombie 3 south (a flight from the zombie runs toward the witch).
//  3. "poisoned": the bot poisoned already (Poison I, 45 s: a witch's splash), a witch 12 north.
//  4. "run": z2g-s3's moment at 53.16: poisoned, a zombie 2.5 south, a witch 12 north.
//  5. "hurt": the bot at 10 (no fight for it: out of the witch's sight), a witch 12 north.
// 60 s of reflexes. Asserted: alive, and at the end the witch dead or the bot out of its throw (16 or more off, its
// follow range, or out of its sight).
//  6. "range" (measured, not asserted): a witch that cannot walk (its speed 0) 8, 10, 12, 14 and 16 off, the bot
//     standing (no reflexes, healed between): the potions it throws and those that reach the bot, 15 s each.
// WITCH8I names the cases (a comma list; "alone,zombie,poisoned,run,hurt" by default), WITCH8I_REPS the reps (default 2).
// The same file runs on the line (its imports are the line's too).
// 22e4 (docs/phases/22e4.md, a measure): WITCH8I_HOLD=off runs with 21b's heal_up hold off (healFirst.ts healFirstKnobs.hold), to
// read what the hold costs the cases; the arms of 22e4's own knob are HEALWITCH22E4 (on by default, off: the line).
// 22e6 (docs/phases/22e6.md): its arms are HOLDPOISON22E6 and HOLDFULL22E6 (healFirstKnobs.poison and .full, on by default; both
// off: the line). Each rep's measure line counts the heal_up starts and the meals eaten (the cooked meat carried after the kit
// less that at the end; "died" where the bot died).
// Run with: npx tsx tools/coordinator/lockrun.ts 3 "8i witch" -- npx tsx --test --test-concurrency=1 src/body/witch8i.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import { forgetCaution } from "./caution";
import { healFirstKnobs } from "./healFirst";
import { mobKnown } from "./mobKnown";
import { noteNightFlights } from "./nightBelow";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);

const NAMED = (process.env.WITCH8I ?? "alone,zombie,poisoned,run,hurt").split(",").map((s) => s.trim()).filter(Boolean);
const wanted = (name: string): boolean => NAMED.includes(name);
const REPS = Number(process.env.WITCH8I_REPS ?? 2);
const WATCH_MS = Number(process.env.WITCH8I_MS ?? 60000);
/** 22e4 (a measure): 21b's heal_up hold off with WITCH8I_HOLD=off. */
const HOLD = (process.env.WITCH8I_HOLD ?? "on").trim().toLowerCase() !== "off";
/** Out of a witch's throw at the end: this far from it, or out of its sight (its follow range, vanilla's 16). */
const WITCH_CLEAR = 16;

/** The field's origin (the ground's top at W.y - 1): x and z -FIELD..FIELD. */
const W = { x: 8200, y: 170, z: 8800 };
const FIELD = 48;
const wat = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: W.x + x, y: W.y + y, z: W.z + z });
const r1 = (v: number): number => Math.round(v * 10) / 10;

async function fillSite(lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await h.run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

let built = false;

/** The field: grass over dirt four deep over stone, barriers round it (no roof), light blocks of 8 every 5 at 2 over the ground. */
async function field(): Promise<void> {
  const F = FIELD + 1;
  const a = wat(-F, -6, -F);
  const b = wat(F, 8, F);
  await h.run(`forceload add ${a.x} ${a.z} ${b.x} ${b.z}`);
  await killAll();
  if (built) {
    // The ground again, a rep's shafts and roofs filled, what it put up cleared (the lights at 2 kept).
    for (let z0 = -FIELD; z0 <= FIELD; z0 += 20) {
      await fillSite(wat(-FIELD, 0, z0), wat(FIELD, 1, Math.min(FIELD, z0 + 19)), "minecraft:air");
      await fillSite(wat(-FIELD, 3, z0), wat(FIELD, 7, Math.min(FIELD, z0 + 19)), "minecraft:air");
      await fillSite(wat(-FIELD, -5, z0), wat(FIELD, -2, Math.min(FIELD, z0 + 19)), "minecraft:dirt");
      await fillSite(wat(-FIELD, -1, z0), wat(FIELD, -1, Math.min(FIELD, z0 + 19)), "minecraft:grass_block");
    }
    return;
  }
  for (let z0 = -F; z0 <= F; z0 += 20) await fillSite(wat(-F, -6, z0), wat(F, 8, Math.min(F, z0 + 19)), "minecraft:air");
  for (let z0 = -F; z0 <= F; z0 += 20) await fillSite(wat(-F, -6, z0), wat(F, -6, Math.min(F, z0 + 19)), "minecraft:stone");
  for (let z0 = -FIELD; z0 <= FIELD; z0 += 20) {
    await fillSite(wat(-FIELD, -5, z0), wat(FIELD, -2, Math.min(FIELD, z0 + 19)), "minecraft:dirt");
    await fillSite(wat(-FIELD, -1, z0), wat(FIELD, -1, Math.min(FIELD, z0 + 19)), "minecraft:grass_block");
  }
  for (const [lo, hi] of [
    [wat(-F, -5, -F), wat(-F, 6, F)],
    [wat(F, -5, -F), wat(F, 6, F)],
    [wat(-F, -5, -F), wat(F, 6, -F)],
    [wat(-F, -5, F), wat(F, 6, F)]
  ]) await fillSite(lo, hi, "minecraft:barrier");
  for (let x = -FIELD; x <= FIELD; x += 5) for (let z = -FIELD; z <= FIELD; z += 5) {
    const p = wat(x, 2, z);
    await h.run(`setblock ${p.x} ${p.y} ${p.z} minecraft:light[level=8]`);
  }
  built = true;
}

async function killAll(): Promise<void> {
  const F = FIELD + 1;
  const a = wat(-F, -6, -F);
  const b = wat(F, 30, F);
  const box = `x=${a.x},y=${a.y},z=${a.z},dx=${b.x - a.x},dy=${b.y - a.y},dz=${b.z - a.z}`;
  await h.run(`kill @e[type=!minecraft:player,${box}]`).catch(() => undefined);
  await h.run(`kill @e[type=!minecraft:player,${box}]`).catch(() => undefined);
}

async function clearField(): Promise<void> {
  const F = FIELD + 1;
  const a = wat(-F, -6, -F);
  const b = wat(F, 8, F);
  await killAll();
  for (let z0 = -F; z0 <= F; z0 += 20) await fillSite(wat(-F, -6, z0), wat(F, 8, Math.min(F, z0 + 19)), "minecraft:air").catch(() => undefined);
  await h.run(`forceload remove ${a.x} ${a.z} ${b.x} ${b.z}`).catch(() => undefined);
}

/** z2g-s3's kit at 53.08 (its state row): the armour, the shield in the off hand and two more, the stone sword, the food, blocks. */
async function kit(): Promise<void> {
  for (const [slot, item] of [["armor.head", "golden_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) {
    await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  }
  for (const [item, n] of [["stone_sword", 1], ["iron_pickaxe", 1], ["stone_pickaxe", 1], ["cooked_porkchop", 10], ["cooked_chicken", 3], ["cobblestone", 64], ["oak_planks", 27], ["shield", 2], ["bow", 1], ["arrow", 6], ["oak_boat", 1], ["bucket", 1], ["cherry_door", 3], ["torch", 1], ["crafting_table", 1]] as Array<[string, number]>) await h.give(item, n);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield" && arena.bot.inventory.slots[6]?.name === "iron_chestplate", "the armour and the shield on", 5000);
}

/** The hunger bar's saturation spent (z2g-s3's long walk): the hunger effect until it is gone, the bar left at 19 or 20. */
async function drainSaturation(): Promise<string> {
  const bot = arena.bot;
  if ((bot.foodSaturation ?? 0) > 0.5) {
    await arena.cmd("effect give {bot} minecraft:hunger 10 120 true");
    const until = Date.now() + 12000;
    while ((bot.foodSaturation ?? 0) > 0.5 && Date.now() < until) await sleep(25);
    await arena.cmd("effect clear {bot} minecraft:hunger");
  }
  await sleep(300);
  return `food ${bot.food}, saturation ${r1(bot.foodSaturation ?? 0)}`;
}

async function summon(name: string, x: number, z: number): Promise<void> {
  const p = wat(x, 0, z);
  const data = name === "zombie" ? " {IsBaby:0b,PersistenceRequired:1b}" : " {PersistenceRequired:1b}";
  await summonArmed(h.run, `summon minecraft:${name} ${p.x + 0.5} ${p.y} ${p.z + 0.5}${data}`);
}

/** Whether the witch's eyes see the bot's (its line of sight, as the game's: blocks only). */
function witchSees(witch: { position: Vec3; height?: number }): boolean {
  const bot = arena.bot;
  const from = witch.position.offset(0, (witch.height ?? 1.95) * 0.85, 0);
  const eyes = bot.entity.position.offset(0, 1.62, 0);
  const d = from.distanceTo(eyes);
  if (d < 0.5) return true;
  return !bot.world.raycast(from, eyes.minus(from).normalize(), d);
}

interface Outcome {
  deaths: number;
  lowest: number;
  endHealth: number;
  hurts: string[];
  kinds: Record<string, number>;
  started: string[];
  lines: string[];
  witchDead: boolean;
  /** The bot's distance to the witch at the end (null: dead or gone). */
  endDistance: number | null;
  endSeen: boolean | null;
  /** The longest stretch in seconds the bot stood (moved under 1 block) within 10 of the witch, in its sight. */
  stoodInThrow: number;
  start: string;
  end: string;
  /** Each second: the bot's health / the witch's (its metadata's health, when the client has it) / their distance. */
  track: string[];
  /** The bot's swings at the witch, its hurts (the witch's), its drinks (its using flag going up). */
  swings: number;
  witchHurts: number;
  drinks: number;
  /** 22e6: the heal_up starts (21b's K1 hold) and the meals eaten (the cooked meat carried at the start less at the end). */
  healUps: number;
  meals: string;
}

/** 22e6: the kit's cooked meat carried, by name. */
const MEATS = ["cooked_porkchop", "cooked_chicken"];
function meatCarried(): Record<string, number> {
  const n: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) if (MEATS.includes(item.name)) n[item.name] = (n[item.name] ?? 0) + item.count;
  return n;
}

type Case = { witch: [number, number]; zombie?: [number, number]; poisoned?: boolean; health?: number };

async function watch(c: Case): Promise<Outcome> {
  const bot = arena.bot;
  await field();
  await arena.cmd("weather clear");
  const start = wat(0, 0, 0);
  await h.run(`tp ${bot.username} ${start.x + 0.5} ${start.y} ${start.z + 0.5} 0 0`);
  await eventually(() => Math.abs(bot.entity.position.x - (start.x + 0.5)) < 0.3 && Math.abs(bot.entity.position.y - start.y) < 0.1 && bot.entity.onGround, "the bot on the field", 10000);
  await eventually(() => h.nameAt(wat(0, -1, 0)) === "grass_block" && h.nameAt(wat(20, -1, -20)) === "grass_block" && h.nameAt(wat(-30, -1, 30)) === "grass_block", "the field at the client", 40000);
  await kit();
  await arena.cmd("time set 14000");
  await eventually(() => Math.abs(bot.time.timeOfDay - 14000) < 200, "night at the client", 5000);
  const food = await drainSaturation();
  if (c.poisoned) await arena.cmd("effect give {bot} minecraft:poison 45 0");
  // Hurt before (magic: no armour takes any of it), as after a fight.
  if (c.health !== undefined && bot.health > c.health) {
    await arena.cmd(`damage {bot} ${bot.health - c.health} minecraft:magic`);
    await eventually(() => Math.abs(bot.health - c.health!) < 0.6, `the bot at ${c.health}`, 5000);
  }
  forgetCaution(bot);
  const meatBefore = meatCarried();
  await summon("witch", c.witch[0], c.witch[1]);
  if (c.zombie) await summon("zombie", c.zombie[0], c.zombie[1]);
  await eventually(() => Object.values(bot.entities).some((e) => e.name === "witch") && (!c.zombie || Object.values(bot.entities).some((e) => e.name === "zombie")), "the mobs at the client", 5000);
  const witch = Object.values(bot.entities).find((e) => e.name === "witch")!;
  const started: string[] = [];
  const t0 = Date.now();
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${r1((Date.now() - t0) / 1000)} ${data.name}: ${data.why}`);
  };
  let deaths = 0;
  const onDeath = (): void => {
    deaths += 1;
  };
  const hurts: string[] = [];
  const kinds: Record<string, number> = {};
  const onDamage = (packet: { entityId: number; sourceTypeId: number; sourceCauseId: number }): void => {
    if (packet.entityId !== bot.entity?.id) return;
    const kind = DAMAGE_TYPES[packet.sourceTypeId] ?? `type ${packet.sourceTypeId}`;
    kinds[kind] = (kinds[kind] ?? 0) + 1;
    const by = bot.entities[packet.sourceCauseId - 1];
    if (kind !== "magic") hurts.push(`${r1((Date.now() - t0) / 1000)} ${kind}${by ? ` by ${by.name}` : ""} to ${r1(bot.health)}`);
  };
  let swings = 0;
  let witchHurts = 0;
  let drinks = 0;
  let drinking = false;
  const attackBefore = bot.attack.bind(bot);
  (bot as unknown as { attack: (e: unknown, swing?: boolean) => void }).attack = (e: unknown, swing?: boolean) => {
    if (e === witch) swings += 1;
    return (attackBefore as (e: unknown, swing?: boolean) => void)(e, swing);
  };
  const onHurt = (e: unknown): void => {
    if (e === witch) witchHurts += 1;
  };
  const cursor = arena.body.events.cursor();
  bot.on("entityHurt" as never, onHurt as never);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("death", onDeath);
  bot._client.on("damage_event", onDamage as never);
  let lowest = 20;
  const track: string[] = [];
  let tracked = 0;
  let stoodInThrow = 0;
  let standSince: number | null = null;
  let standAt = bot.entity.position.clone();
  const begin = `witch ${r1(witch.position.distanceTo(bot.entity.position))} off${c.zombie ? ", a zombie" : ""}${c.poisoned ? ", poisoned" : ""}${c.health !== undefined ? `, health ${r1(bot.health)}` : ""}; ${food}`;
  arena.body.reflexes.start();
  try {
    while (Date.now() - t0 < WATCH_MS) {
      if (bot.health > 0) lowest = Math.min(lowest, bot.health);
      const alive = bot.entities[witch.id] === witch && witch.isValid !== false;
      const near = alive && bot.health > 0 && witch.position.distanceTo(bot.entity.position) <= 10 && witchSees(witch);
      const still = bot.entity.position.distanceTo(standAt) < 1;
      // The witch's using flag (its metadata index 17 in 1.21): up while it drinks.
      const using = (witch as unknown as { metadata?: unknown[] }).metadata?.[17] === true;
      if (using && !drinking) drinks += 1;
      drinking = using;
      if (Date.now() - t0 >= tracked * 1000) {
        tracked += 1;
        const wh = (witch as unknown as { metadata?: unknown[] }).metadata?.[9];
        // 22e4: "k" where the witch is known to the reflexes (mobKnown.ts: seen, heard, its hit), the reaction under way, the bar under 20.
        track.push(`${r1(bot.health)}/${typeof wh === "number" && alive ? r1(wh) : alive ? "?" : "x"}/${alive ? r1(witch.position.distanceTo(bot.entity.position)) : "-"}${alive && mobKnown(bot, witch) ? "k" : ""}${arena.body.reflexes.reacting ? `:${arena.body.reflexes.reacting}` : ""}${bot.food < 20 ? `@${bot.food}` : ""}`);
      }
      if (near && still) {
        standSince ??= Date.now();
        stoodInThrow = Math.max(stoodInThrow, (Date.now() - standSince) / 1000);
      } else {
        standSince = null;
        standAt = bot.entity.position.clone();
      }
      await sleep(250);
    }
  } finally {
    arena.body.reflexes.stop();
    (bot as unknown as { attack: unknown }).attack = attackBefore;
    bot.removeListener("entityHurt" as never, onHurt as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("death", onDeath);
    bot._client.removeListener("damage_event", onDamage as never);
    await arena.body.reflexes.settled();
  }
  const witchAlive = bot.entities[witch.id] === witch && witch.isValid !== false && bot.health > 0;
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  const meatAfter = meatCarried();
  const meals = deaths > 0 ? "died" : MEATS.map((m) => `${m} ${(meatBefore[m] ?? 0) - (meatAfter[m] ?? 0)}`).join(", ");
  const p = bot.entity.position;
  const outcome: Outcome = {
    deaths,
    lowest: r1(lowest),
    endHealth: r1(bot.health),
    hurts,
    kinds,
    started,
    lines,
    witchDead: !witchAlive && deaths === 0,
    endDistance: witchAlive ? r1(witch.position.distanceTo(p)) : null,
    endSeen: witchAlive ? witchSees(witch) : null,
    stoodInThrow: r1(stoodInThrow),
    start: begin,
    end: `at (${r1(p.x - W.x)}, ${r1(p.y - W.y)}, ${r1(p.z - W.z)}) of the field`,
    track,
    swings,
    witchHurts,
    drinks,
    healUps: started.filter((s) => /^[\d.]+ heal_up:/.test(s)).length,
    meals
  };
  await killAll();
  await arena.cmd("effect clear {bot}");
  return outcome;
}

function report(t: { diagnostic(s: string): void }, kind: string, o: Outcome): void {
  t.diagnostic(`${kind}: ${o.start}; deaths ${o.deaths}, lowest ${o.lowest}, health at the end ${o.endHealth}; the witch ${o.witchDead ? "dead" : `alive, ${o.endDistance} off, ${o.endSeen ? "in sight" : "out of sight"}`}; stood in its throw at most ${o.stoodInThrow} s; ${o.end}; hurts ${JSON.stringify(o.kinds)}`);
  t.diagnostic(`${kind} started (${o.started.length}): ${o.started.map((s) => s.slice(0, 240)).join(" | ")}`);
  t.diagnostic(`${kind} lines: ${o.lines.map((l) => l.slice(0, 700)).join(" | ")}`);
  t.diagnostic(`${kind} hurts: ${o.hurts.join("; ")}`);
  t.diagnostic(`${kind} measure (22e6): heal_up ${o.healUps}, meals ${o.meals}`);
  t.diagnostic(`${kind} track (bot/witch/distance a second, k: the witch known, :the reaction, @the bar under 20): ${o.track.join(" ")}; ${o.swings} swings at the witch, ${o.witchHurts} of its hurts, ${o.drinks} drinks`);
}

function assertOutcome(o: Outcome): void {
  assert.equal(o.deaths, 0, `alive: ${o.hurts.join("; ")}`);
  assert.ok(o.witchDead || (o.endDistance !== null && o.endDistance >= WITCH_CLEAR) || o.endSeen === false, `the witch dead or the bot out of its throw: ${o.endDistance} off, ${o.endSeen ? "in sight" : "out of sight"}`);
}

before(async () => {
  arena = await openArena("WitchBot");
  if (!HOLD) healFirstKnobs.hold = false;
});

after(async () => {
  arena?.body.reflexes.stop();
  await clearField().catch(() => undefined);
  await arena?.cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await arena.reset();
  forgetCaution(arena.bot);
  // The night's flights of the reps before are none of this one's (7q's go_below counts them).
  noteNightFlights(arena.bot, []);
  for (const e of Object.values(arena.bot.entities)) if (e !== arena.bot.entity) delete arena.bot.entities[e.id];
});

const CASES: Array<[string, string, Case]> = [
  ["alone", "a witch 12 off alone", { witch: [0, -12] }],
  ["zombie", "a witch 12 north, a zombie 3 south", { witch: [0, -12], zombie: [0, 3] }],
  ["poisoned", "poisoned already, a witch 12 off", { witch: [0, -12], poisoned: true }],
  ["run", "z2g-s3's moment: poisoned, a zombie 2.5 south, a witch 12 north", { witch: [0, -12], zombie: [0, 2], poisoned: true }],
  ["hurt", "hurt to 10 (under the fight's 14), a witch 12 north", { witch: [0, -12], health: 10 }]
];

describe("a witch at night on open ground (8i, z2g-s3)", () => {
  for (const [name, what, c] of CASES) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`${name} ${rep}: ${what}: alive, the witch dead or the bot out of its throw`, { skip: !wanted(name) }, async (t) => {
        const o = await watch(c);
        report(t, `${name.toUpperCase()} ${rep}`, o);
        assertOutcome(o);
      });
    }
  }

  test("range (measured): a witch that cannot walk 8 to 16 off, the bot standing: its throws and those that reach the bot", { skip: !wanted("range") }, async (t) => {
    const bot = arena.bot;
    await field();
    const start = wat(0, 0, 0);
    await h.run(`tp ${bot.username} ${start.x + 0.5} ${start.y} ${start.z + 0.5} 0 0`);
    await eventually(() => Math.abs(bot.entity.position.x - (start.x + 0.5)) < 0.3 && bot.entity.onGround, "the bot on the field", 10000);
    await arena.cmd("time set 14000");
    const rows: string[] = [];
    for (const d of [8, 10, 12, 14, 16]) {
      await killAll();
      await arena.cmd("effect clear {bot}");
      await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
      await arena.cmd("effect give {bot} minecraft:resistance 30 4 true");
      await summon("witch", 0, -d);
      await eventually(() => Object.values(bot.entities).some((e) => e.name === "witch"), "the witch at the client", 5000);
      await h.run(`attribute @e[type=minecraft:witch,limit=1,sort=nearest,x=${start.x},y=${start.y},z=${start.z}] minecraft:movement_speed base set 0`);
      const seen = new Set<number>();
      const landed: string[] = [];
      const kinds: Record<string, number> = {};
      const onSpawn = (e: { id: number; name?: string; position: Vec3 }): void => {
        if (/potion/.test(e.name ?? "")) seen.add(e.id);
      };
      const onGone = (e: { id: number; name?: string; position: Vec3 }): void => {
        if (seen.has(e.id)) landed.push(`${r1(Math.hypot(e.position.x - bot.entity.position.x, e.position.z - bot.entity.position.z))}`);
      };
      const onDamage = (packet: { entityId: number; sourceTypeId: number }): void => {
        if (packet.entityId !== bot.entity?.id) return;
        const kind = DAMAGE_TYPES[packet.sourceTypeId] ?? `type ${packet.sourceTypeId}`;
        kinds[kind] = (kinds[kind] ?? 0) + 1;
      };
      bot.on("entitySpawn", onSpawn as never);
      bot.on("entityGone", onGone as never);
      bot._client.on("damage_event", onDamage as never);
      const effects = new Set<string>();
      const t0 = Date.now();
      while (Date.now() - t0 < 15000) {
        for (const [id, eff] of Object.entries(bot.entity.effects ?? {})) if (eff) effects.add(String(bot.registry.effects?.[Number(id)]?.name ?? id));
        await sleep(100);
      }
      bot.removeListener("entitySpawn", onSpawn as never);
      bot.removeListener("entityGone", onGone as never);
      bot._client.removeListener("damage_event", onDamage as never);
      const w = Object.values(bot.entities).find((e) => e.name === "witch");
      rows.push(`${d} off (the witch at ${w ? r1(w.position.distanceTo(bot.entity.position)) : "?"}): ${seen.size} thrown, landed ${landed.join(", ") || "none"} blocks from the bot; effects ${[...effects].join(", ") || "none"}; hurts ${JSON.stringify(kinds)}`);
    }
    await killAll();
    await arena.cmd("effect clear {bot}");
    t.diagnostic(`RANGE: ${rows.join(" | ")}`);
  });
});
