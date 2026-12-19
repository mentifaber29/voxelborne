// Round 18e on the server (docs/phases/18e.md, parched.ts parchedKnobs.weakIron and weakStand): the owner's word of 2026-12-03 on
// 17c2's questions. (1) "yes, keep fighting with the iron sword under weakness": weakened so is a hit under 2, the iron sword's 2 under
// Weakness I fights on (the defend, the low-health branch's fight at hand, 8v's cycle, mc.attack). (2) The stands where there is no
// way away fight on weakened while the hit does damage; with a hit of none, 8v's walls and the hold in them till the Weakness is gone.
//
// Cases (WEAK18E, a comma list; default zombie,skeleton,parched,shield,attack,stand2,stand1; WEAK18E_ARMS line,fix alternating;
// WEAK18E_REPS the reps of each arm, default 4):
//   On z17d-s5's place (17c's fixture 17c-z17d-s5-shore, laid as read; 17c2's drill's south beach, sand at y 63), by day, the
//   vanilla profile, the reflexes on, between programs (no model), Weakness I for 30 s by command at the start (a parched's arrow's).
//   Arms: line = weakIron off (17c2 merged: the iron sword's 2 weak), fix = on. z17d-s5's kit with an iron sword besides
//   (chooseWeapon's), no armour, no food; health 20, food 17 (no regeneration).
//   zombie    a zombie (a leather cap: no burning) 4 north; 40 s.
//   skeleton  a skeleton with a bow and a cap 8.1 off north-east; 40 s.
//   parched   a parched with a bow 8.1 off (its arrows weaken again); 45 s.
//   shield    the skeleton's case in full iron with a shield in the off hand (8v's cycle); 40 s.
//   attack    the model's mc.attack at a zombie 2 off with the reflexes off, weakened at the start; 25 s at most.
//   WEAK18E_PLAIN=1: the beach's cases with no Weakness given (the iron sword's full 6; the context of the weakened fight's cost).
//   In the sky arena (its 25 x 25 stone floor), by day, the vanilla profile, the reflexes on: 7l's lone fast striker at low health
//   (loneFast.ts: an iron sword or better, here with a shield, no armour), health 7, food 17, 64 cobblestone, a baby zombie (a
//   leather cap) summoned 6 south; 40 s. Arms: line = weakStand and weakIron off (17c2 merged), fix = both on.
//   stand2    Weakness II for 25 s (the iron sword's 6 less 8: a hit of none; no survival Weakness is II: it stands in for a
//             wooden or golden sword under Weakness I at a stand whose kit asks iron); line: 7l's stand at a hit of none, fix: the walls.
//   stand1    Weakness I for 25 s (the iron sword's 2 does damage): the stand on both arms (the owner's "he should fight").
// Measured (one MEASURE line a rep): died, the lowest health, the hits taken (after the walls closed, for the stands), the bot's
// blows on the mob while weakened and in all, the seconds the mob stood within 3.5 of the bot while weakened, the mob's end, walled.
// Needs a running server (MC_SERVER, under lockrun):
//   npx tsx tools/coordinator/lockrun.ts 8 "18e drill" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/weak18e.itest.ts
import { after, before, test, type TestContext } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { noteNightFlights } from "./nightBelow";
import { parchedKnobs, weaknessOf } from "./parched";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.WEAK18E ?? "zombie,skeleton,parched,shield,attack,stand2,stand1").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
type Arm = "line" | "fix";
const ARMS = (process.env.WEAK18E_ARMS ?? "line,fix").split(",").filter(Boolean) as Arm[];
const REPS = Number(process.env.WEAK18E_REPS ?? 4);
/** The beach's cases unweakened (WEAK18E_PLAIN=1): the iron sword's fight at its full 6, for the measure's context (one code path on both arms). */
const PLAIN = process.env.WEAK18E_PLAIN === "1";
const TAG = "w18e";

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const f1 = (p: Vec3Like | undefined): string => (p ? `(${r1(p.x)},${r1(p.y)},${r1(p.z)})` : "?");

const SITE = readSite("17c-z17d-s5-shore");
const K = SITE.kept;
const BOX = `x=${K.x0 - 16},y=${K.y0},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 30},dz=${K.z1 - K.z0 + 32}`;

/** 17c2's south beach (sand at y 63 from x -8024 to -8016, z 13440 to 13453), the lake north, the dunes west. */
const BOT_AT = { x: -8020.5, y: 64, z: 13447.5 };
const ZOMBIE_AT = { x: -8020.5, y: 64, z: 13443.5 };
const SHOOTER_AT = { x: -8016.5, y: 64, z: 13440.5 };
/** Noon. */
const DAY = 6000;

type Kit = Array<[string, number]>;
/** z17d-s5's inventory at the parched's first arrow (17c's drill), an iron sword besides. */
const RUN_KIT: Kit = [
  ["iron_sword", 1],
  ["stone_sword[damage=45]", 1], ["cobblestone", 45], ["gravel", 21], ["sandstone", 19], ["terracotta", 19], ["orange_terracotta", 9], ["diorite", 8], ["sand", 7],
  ["light_gray_terracotta", 5], ["red_sand", 5], ["brown_terracotta", 4], ["oak_log", 4], ["flint", 3], ["oak_planks", 3], ["stick", 3], ["coal", 2], ["rabbit_foot", 2],
  ["rabbit_hide", 2], ["stone_pickaxe[damage=2]", 1], ["stone_pickaxe[damage=110]", 1], ["white_terracotta", 2], ["bow", 1], ["crafting_table", 1], ["oak_boat", 1],
  ["red_terracotta", 1], ["wooden_pickaxe[damage=23]", 1], ["wooden_sword[damage=6]", 1]
];
/** 7l's stand kit in the arena: an iron sword, a shield, the walls' blocks. */
const STAND_KIT: Kit = [["iron_sword", 1], ["cobblestone", 64]];

before(async () => {
  arena = await openArena("Weak18e");
  setPerception(arena.bot, VANILLA);
  await cmd("difficulty easy");
  await cmd("gamerule spawn_mobs false");
});

/** The beach's arms: weakIron. The stands': weakStand and weakIron together (17c2 merged against 18e). */
function applyArm(arm: Arm, stand = false): void {
  parchedKnobs.weakIron = arm === "fix";
  parchedKnobs.weakStand = stand ? arm === "fix" : true;
}

after(async () => {
  applyArm("fix");
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await cmd("gamerule spawn_mobs true").catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await unloadSite((c) => ow(c), SITE).catch(() => undefined);
  await cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function fresh(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  await sleep(300);
}

async function kit(items: Kit, armoured: boolean, shield: boolean): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  if (armoured) {
    for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) await cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  if (shield) {
    await cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
    await readyShield(bot).catch(() => false);
  }
  await eventually(() => inventoryCount(bot, "cobblestone") >= 45 && inventoryCount(bot, "iron_sword") >= 1 && (!shield || bot.inventory.slots[45]?.name === "shield"), "the kit", 10000);
  const held = bot.inventory.items().find((i) => i.name === "cobblestone");
  if (held) await bot.equip(held, "hand").catch(() => undefined);
}

/** The place: the bot over the box first (its chunks at the client), then what differs patched (17c2's). */
async function layThePlace(): Promise<string> {
  const bot = arena.bot;
  const mx = Math.round((K.x0 + K.x1) / 2);
  const mz = Math.round((K.z0 + K.z1) / 2);
  await cmd("effect give {bot} minecraft:slow_falling 600 0 true");
  await ow(`tp {bot} ${mx + 0.5} 110 ${mz + 0.5}`);
  const corners = [new Vec3(K.x0, K.y0, K.z0), new Vec3(K.x1, K.y0, K.z0), new Vec3(K.x0, K.y0, K.z1), new Vec3(K.x1, K.y0, K.z1)];
  await eventually(() => Math.abs(bot.entity.position.x - (mx + 0.5)) < 2 && corners.every((c) => !!bot.blockAt(c)), "the place's chunks in", 60000);
  await sleep(500);
  const rounds = await patchSite(ow, SITE, (p) => bot.blockAt(p), 3, 1500);
  await ow(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await eventually(() => bot.blockAt(new Vec3(-8020, 63, 13447))?.name === "sand" && bot.blockAt(new Vec3(-8020, 64, 13447))?.name === "air", "the beach as read", 8000);
  return `${rounds.reduce((a, b) => a + b, 0)} cells set (${rounds.join(", ")})`;
}

/** Health and food full, then the food down to `food` (its saturation gone with it). */
async function vitals(food: number): Promise<void> {
  const bot = arena.bot;
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000);
  await cmd("effect clear {bot}");
  if (food < 20) {
    await cmd("effect give {bot} minecraft:hunger 20 255 true");
    await eventually(() => bot.food <= food, `food ${food}`, 30000);
    await cmd("effect clear {bot} minecraft:hunger");
  }
}

async function toPlace(p: Vec3Like, yaw: number): Promise<void> {
  const bot = arena.bot;
  await ow(`tp {bot} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => Math.abs(bot.entity.position.x - p.x) < 0.3 && Math.abs(bot.entity.position.z - p.z) < 0.3, "at the place", 15000);
  await cmd("effect clear {bot} minecraft:slow_falling");
}

/** A mob kept and tagged (a cap against the sun for the burning kinds, a bow for the shooters); the entity at the client. */
async function summon(kind: string, p: Vec3Like, baby = false): Promise<Entity> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === kind).map((e) => e.id));
  const bow = kind === "zombie" ? "" : `mainhand:{id:"minecraft:bow",count:1},`;
  const cap = kind === "parched" ? "" : `head:{id:"minecraft:leather_helmet",count:1}`;
  await summonArmed(ow, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,${baby ? "IsBaby:1b," : ""}Tags:["${TAG}"],equipment:{${bow}${cap}}}`);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === kind && !before.has(e.id) && !!e.position && e.position.distanceTo(new Vec3(p.x, p.y, p.z)) < 3)), `the ${kind} at the client`, 10000);
  return found!;
}

function mobHealth(e: Entity | undefined): string {
  const meta = e?.metadata as unknown[] | undefined;
  return typeof meta?.[9] === "number" ? String(r1(meta[9] as number)) : "?";
}

/** Blocked on all four sides at the feet and the head (reflexes.ts sealedAround's reading). */
function walledNow(): boolean {
  const bot = arena.bot;
  const feet = bot.entity.position.floored();
  return [0, 1].every((dy) => [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) => bot.blockAt(feet.offset(dx, dy, dz))?.boundingBox === "block"));
}

interface Measured {
  died: boolean;
  minHealth: number;
  endHealth: number;
  hurts: number;
  hurtsWalled: number;
  blowsWeak: number;
  blows: number;
  nearWeakS: number;
  weakS: number;
  walledAtS: number | null;
  mob: string;
  end: string;
  reactions: string[];
  lines: string[];
}

async function measure(mob: Entity, ms: number): Promise<Measured> {
  const bot = arena.bot;
  const t0 = Date.now();
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
  const m: Measured = { died: false, minHealth: bot.health, endHealth: bot.health, hurts: 0, hurtsWalled: 0, blowsWeak: 0, blows: 0, nearWeakS: 0, weakS: 0, walledAtS: null, mob: "", end: "", reactions: [], lines: [] };
  let health = bot.health;
  const onHealth = (): void => {
    if (bot.health > 0) m.minHealth = Math.min(m.minHealth, bot.health);
    if (bot.health < health - 0.01) {
      m.hurts += 1;
      if (walledNow()) m.hurtsWalled += 1;
      m.lines.push(`${at()} hurt ${r1(health)} to ${r1(bot.health)} at ${f1(bot.entity?.position)}${weaknessOf(bot) > 0 ? " weak" : ""}${walledNow() ? " walled" : ""}, ${arena.body.reflexes.reacting ?? "no reaction"}`);
    }
    health = bot.health;
  };
  const onDamage = (p: { entityId: number; sourceCauseId?: number; sourceDirectId?: number }): void => {
    if (p.entityId !== mob.id || !bot.entity) return;
    // The cause is sent as the entity's id plus one (0: none).
    if (p.sourceCauseId !== bot.entity.id + 1 && p.sourceDirectId !== bot.entity.id + 1) return;
    m.blows += 1;
    if (weaknessOf(bot) > 0) m.blowsWeak += 1;
  };
  const onDeath = (): void => {
    m.died = true;
    m.lines.push(`${at()} DEATH at ${f1(bot.entity?.position)}`);
  };
  const onStart = (d: { name: string; why: string }): void => void m.reactions.push(`${at()} ${d.name} h${r1(bot.health)} ${f1(bot.entity?.position)}: ${String(d.why).slice(0, 220)}`);
  const onEnd = (d: { name: string; outcome: string }): void => void m.reactions.push(`${at()} end ${d.name} h${r1(bot.health)} ${f1(bot.entity?.position)}: ${String(d.outcome).slice(0, 260)}`);
  bot.on("health", onHealth);
  bot.on("death", onDeath);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot._client.on("damage_event", onDamage);
  let lastSample = 0;
  let last = Date.now();
  try {
    arena.body.reflexes.start();
    while (Date.now() - t0 < ms && !m.died) {
      const now = Date.now();
      const e = bot.entities[mob.id];
      const weak = weaknessOf(bot) > 0;
      if (weak) m.weakS += (now - last) / 1000;
      if (weak && e?.position && bot.entity && e.position.distanceTo(bot.entity.position) <= 3.5) m.nearWeakS += (now - last) / 1000;
      if (m.walledAtS === null && bot.entity && walledNow()) m.walledAtS = r1((now - t0) / 1000);
      last = now;
      if (now - lastSample >= 2000) {
        lastSample = now;
        m.lines.push(`${at()} bot ${f1(bot.entity?.position)} h${r1(bot.health)}${weak ? " weak" : ""}${walledNow() ? " walled" : ""} ${mob.name} ${e?.position ? `${f1(e.position)} ${r1(e.position.distanceTo(bot.entity.position))} off h${mobHealth(e)}` : "gone"}`);
      }
      await sleep(100);
    }
  } finally {
    arena.body.interrupt("the case's end");
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot._client.removeListener("damage_event", onDamage);
    stopNavigation(bot);
    bot.clearControlStates();
  }
  const e = bot.entities[mob.id];
  m.mob = !e || e.isValid === false ? "dead or gone" : `alive, health ${mobHealth(e)} at ${f1(e.position)}`;
  m.end = f1(bot.entity?.position);
  m.minHealth = r1(m.minHealth);
  m.endHealth = r1(bot.health);
  m.nearWeakS = r1(m.nearWeakS);
  m.weakS = r1(m.weakS);
  return m;
}

function say(t: TestContext, name: string, arm: string, rep: number, m: Measured): void {
  const line = { died: m.died, minHealth: m.minHealth, endHealth: m.endHealth, hurts: m.hurts, hurtsWalled: m.hurtsWalled, blowsWeak: m.blowsWeak, blows: m.blows, nearWeakS: m.nearWeakS, weakS: m.weakS, walledAtS: m.walledAtS, mob: m.mob, end: m.end };
  console.log(`MEASURE weak18e ${name} ${arm} ${rep} ${JSON.stringify(line)}`);
  t.diagnostic(`MEASURE ${name} ${arm} rep ${rep}: ${JSON.stringify(line)}`);
  t.diagnostic(`${name} ${arm} rep ${rep} reactions: ${m.reactions.join(" | ")}`);
  t.diagnostic(`${name} ${arm} rep ${rep} lines: ${m.lines.join(" | ")}`);
}

interface Case {
  mob: string;
  at: Vec3Like;
  armoured: boolean;
  ms: number;
}

const CASES: Record<string, Case> = {
  zombie: { mob: "zombie", at: ZOMBIE_AT, armoured: false, ms: 40000 },
  skeleton: { mob: "skeleton", at: SHOOTER_AT, armoured: false, ms: 40000 },
  parched: { mob: "parched", at: SHOOTER_AT, armoured: false, ms: 45000 },
  shield: { mob: "skeleton", at: SHOOTER_AT, armoured: true, ms: 40000 }
};

async function setUp(t: TestContext, c: Case, label: string): Promise<void> {
  await fresh();
  applyArm("fix");
  t.diagnostic(`${label}: the place: ${await layThePlace()}`);
  await kit(RUN_KIT, c.armoured, c.armoured);
  await cmd(`time set ${DAY}`);
  await cmd("weather clear");
  await toPlace(BOT_AT, 180);
  await vitals(17);
  noteNightFlights(arena.bot, []);
}

for (const [name, c] of Object.entries(CASES)) {
  test(`18e ${name}: weakened (Weakness I) by day on z17d-s5's beach with an iron sword, line (2 weak) against fix (2 fights)`, { skip: !want(name), timeout: 3_600_000 }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) {
      for (const arm of ARMS) {
        await setUp(t, c, `${name} ${arm} rep ${rep}`);
        if (!PLAIN) await cmd("effect give {bot} minecraft:weakness 30 0 true");
        applyArm(arm);
        const mob = await summon(c.mob, c.at);
        const m = await measure(mob, c.ms);
        say(t, PLAIN ? `${name}-plain` : name, arm, rep, m);
        await ow(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
        await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
        applyArm("fix");
      }
    }
  });
}

test("18e attack: the model's mc.attack weakened (Weakness I) with an iron sword, line (refused) against fix (fought)", { skip: !want("attack"), timeout: 1_800_000 }, async (t) => {
  const bot = arena.bot;
  for (let rep = 1; rep <= REPS; rep++) {
    for (const arm of ARMS) {
      await setUp(t, CASES.zombie, `attack ${arm} rep ${rep}`);
      await cmd("effect give {bot} minecraft:weakness 30 0 true");
      applyArm(arm);
      arena.body.reflexes.stop();
      const mob = await summon("zombie", { x: BOT_AT.x, y: BOT_AT.y, z: BOT_AT.z - 2 });
      let minHealth = bot.health;
      const onHealth = (): void => {
        if (bot.health > 0) minHealth = Math.min(minHealth, bot.health);
      };
      bot.on("health", onHealth);
      const t0 = Date.now();
      const result = await arena.body.runProgram(`const r = await mc.attack(${mob.id}, { timeoutMs: 25000 }); log(JSON.stringify(r));`, { timeoutMs: 40000 });
      bot.removeListener("health", onHealth);
      const e = bot.entities[mob.id];
      const line = { status: result.status, s: r1((Date.now() - t0) / 1000), error: result.error ? `${result.error.code}: ${result.error.message}` : null, logs: result.logs.join(" ").slice(0, 200), died: !!result.death, minHealth: r1(minHealth), zombie: !e || e.isValid === false ? "dead or gone" : `alive, health ${mobHealth(e)}` };
      console.log(`MEASURE weak18e attack ${arm} ${rep} ${JSON.stringify(line)}`);
      t.diagnostic(`MEASURE attack ${arm} rep ${rep}: ${JSON.stringify(line)}`);
      await ow(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
      await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
      applyArm("fix");
    }
  }
});

// ---- (2) the stands: 7l's lone fast striker in the sky arena ----------------------------------------------------------------

/** The bot's health set to `health` by a hurt of the rest (generic damage, no armour worn). */
async function healthTo(health: number): Promise<void> {
  const bot = arena.bot;
  const by = Math.round((bot.health - health) * 10) / 10;
  if (by > 0) await cmd(`damage {bot} ${by} minecraft:generic`);
  await eventually(() => Math.abs(bot.health - health) < 0.6, `health ${health}`, 8000);
}

for (const [name, level] of [["stand2", 1], ["stand1", 0]] as const) {
  test(`18e ${name}: 7l's lone fast striker at low health weakened (Weakness ${level + 1}), an iron sword and a shield, line (17c2) against fix (18e)`, { skip: !want(name), timeout: 3_600_000 }, async (t) => {
    const bot = arena.bot;
    for (let rep = 1; rep <= REPS; rep++) {
      for (const arm of ARMS) {
        await fresh();
        applyArm("fix", true);
        await arena.reset();
        await cmd(`time set ${DAY}`);
        await cmd("weather clear");
        await kit(STAND_KIT, false, true);
        await vitals(17);
        await healthTo(7);
        await cmd(`effect give {bot} minecraft:weakness 25 ${level} true`);
        await eventually(() => weaknessOf(bot) === level + 1, "weakened", 5000);
        applyArm(arm, true);
        const o = arena.origin;
        const mob = await summon("zombie", { x: o.x + 0.5, y: o.y, z: o.z + 6.5 }, true);
        const m = await measure(mob, 40000);
        say(t, name, arm, rep, m);
        await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
        applyArm("fix", true);
      }
    }
  });
}
