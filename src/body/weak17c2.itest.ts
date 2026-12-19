// Round 17c2 on the server (docs/phases/17c2.md, parched.ts weakFlees, parchedKnobs.weakFlee): the owner's word on 17c's open point
// 2, "weakened, the behaviour should be the same as with the parched, under 2 damage does nothing and he should flee": weakened so
// that the weapon's hit is 2 or less, no fight (the defend's chase, the low-health branch's at hand, 8v's cycle, mc.attack), the
// flight. By day (the night's walls are 17c's and stay as they are), on z17d-s5's place (17c's fixture 17c-z17d-s5-shore, laid
// as read: the bot's later blocks of 17c's drill lie 13 and more off the beach used here), on its south beach (sand at y 63).
//
// Cases (WEAK17C2, a comma list; default zombie,skeleton,parched,shield,attack; arms line (weakFlee off: the line with 17c merged) and
// fix (on), alternating; WEAK17C2_REPS the weakened reps of each arm (default 4), WEAK17C2_PLAIN_REPS the unweakened ones (2)),
// the vanilla profile, the reflexes on, between programs (no model), day:
//   zombie    z17d-s5's kit (a stone sword, no armour, no food), health 20, food 17 (no regeneration), a zombie (a leather cap: no
//             burning) 4 north; weakened: Weakness I for 30 s by command at the start (a parched's arrow's); 40 s.
//   skeleton  the same, a skeleton with a bow and a cap 8.1 off north-east; 40 s.
//   parched   the same, a parched with a bow 8.1 off; unweakened at the start its own arrows weaken the bot (17c's measure: Weakness
//             I for 30 s each); weakened: also by command at the start; 45 s.
//   shield    the skeleton's case in full iron with a shield in the off hand (8v's cycle: block, sprint at it, kill); 40 s.
//   attack    the model's mc.attack({ name: "zombie" }) with the reflexes off: weakened at the start (refused, the words read), and
//             unweakened with the Weakness given 1.5 s into the fight (ended, the words read); the zombie at hand.
// Measured (one MEASURE line a rep): died, the lowest health, the hits taken, the bot's blows on the mob while weakened and in all,
// the seconds the mob stood within 3.5 of the bot while weakened, the mob's end (dead, or its health), the reactions.
// Needs a running server (MC_SERVER, under lockrun); kills only the mobs in the place's box.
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

const ONLY = (process.env.WEAK17C2 ?? "zombie,skeleton,parched,shield,attack").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
type Arm = "line" | "fix";
const ARMS = (process.env.WEAK17C2_ARMS ?? "line,fix").split(",").filter(Boolean) as Arm[];
const REPS = Number(process.env.WEAK17C2_REPS ?? 4);
const PLAIN_REPS = Number(process.env.WEAK17C2_PLAIN_REPS ?? 2);
const TAG = "w17c2";

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const f1 = (p: Vec3Like | undefined): string => (p ? `(${r1(p.x)},${r1(p.y)},${r1(p.z)})` : "?");

const SITE = readSite("17c-z17d-s5-shore");
const K = SITE.kept;
const BOX = `x=${K.x0 - 16},y=${K.y0},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 30},dz=${K.z1 - K.z0 + 32}`;

/** The south beach (sand at y 63 from x -8024 to -8016, z 13440 to 13453), the lake north, the dunes west. */
const BOT_AT = { x: -8020.5, y: 64, z: 13447.5 };
const ZOMBIE_AT = { x: -8020.5, y: 64, z: 13443.5 };
const SHOOTER_AT = { x: -8016.5, y: 64, z: 13440.5 };
/** Noon. */
const DAY = 6000;

type Kit = Array<[string, number]>;
/** z17d-s5's inventory at the parched's first arrow (17c's drill): no armour, no food, the bow with no arrows. */
const RUN_KIT: Kit = [
  ["stone_sword[damage=45]", 1], ["cobblestone", 45], ["gravel", 21], ["sandstone", 19], ["terracotta", 19], ["orange_terracotta", 9], ["diorite", 8], ["sand", 7],
  ["light_gray_terracotta", 5], ["red_sand", 5], ["brown_terracotta", 4], ["oak_log", 4], ["flint", 3], ["oak_planks", 3], ["stick", 3], ["coal", 2], ["rabbit_foot", 2],
  ["rabbit_hide", 2], ["stone_pickaxe[damage=2]", 1], ["stone_pickaxe[damage=110]", 1], ["white_terracotta", 2], ["bow", 1], ["crafting_table", 1], ["oak_boat", 1],
  ["red_terracotta", 1], ["wooden_pickaxe[damage=23]", 1], ["wooden_sword[damage=6]", 1]
];

before(async () => {
  arena = await openArena("Weak17c2");
  setPerception(arena.bot, VANILLA);
  await cmd("difficulty easy");
  await cmd("gamerule spawn_mobs false");
});

function applyArm(arm: Arm): void {
  parchedKnobs.weakFlee = arm === "fix";
}

after(async () => {
  applyArm("fix");
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await cmd("gamerule spawn_mobs true").catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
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

async function kit(items: Kit, armoured: boolean): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  if (armoured) {
    for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) await cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
    await cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
    await readyShield(bot).catch(() => false);
  }
  await eventually(() => inventoryCount(bot, "cobblestone") >= 45 && inventoryCount(bot, "stone_sword") >= 1 && (!armoured || bot.inventory.slots[45]?.name === "shield"), "the kit", 10000);
  const held = bot.inventory.items().find((i) => i.name === "cobblestone");
  if (held) await bot.equip(held, "hand").catch(() => undefined);
}

/** The place: the bot over the box first (its chunks at the client), then what differs patched. */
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
async function summon(kind: string, p: Vec3Like): Promise<Entity> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === kind).map((e) => e.id));
  const bow = kind === "zombie" ? "" : `mainhand:{id:"minecraft:bow",count:1},`;
  const cap = kind === "parched" ? "" : `head:{id:"minecraft:leather_helmet",count:1}`;
  await summonArmed(ow, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,Tags:["${TAG}"],equipment:{${bow}${cap}}}`);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === kind && !before.has(e.id) && !!e.position && e.position.distanceTo(new Vec3(p.x, p.y, p.z)) < 3)), `the ${kind} at the client`, 10000);
  return found!;
}

function mobHealth(e: Entity | undefined): string {
  const meta = e?.metadata as unknown[] | undefined;
  return typeof meta?.[9] === "number" ? String(r1(meta[9] as number)) : "?";
}

interface Measured {
  died: boolean;
  minHealth: number;
  hurts: number;
  blowsWeak: number;
  blows: number;
  nearWeakS: number;
  weakS: number;
  mob: string;
  end: string;
  reactions: string[];
  lines: string[];
}

async function measure(mob: Entity, ms: number): Promise<Measured> {
  const bot = arena.bot;
  const t0 = Date.now();
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
  const m: Measured = { died: false, minHealth: bot.health, hurts: 0, blowsWeak: 0, blows: 0, nearWeakS: 0, weakS: 0, mob: "", end: "", reactions: [], lines: [] };
  let health = bot.health;
  const onHealth = (): void => {
    if (bot.health > 0) m.minHealth = Math.min(m.minHealth, bot.health);
    if (bot.health < health - 0.01) {
      m.hurts += 1;
      m.lines.push(`${at()} hurt ${r1(health)} to ${r1(bot.health)} at ${f1(bot.entity?.position)}${weaknessOf(bot) > 0 ? " weak" : ""}, ${arena.body.reflexes.reacting ?? "no reaction"}`);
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
  const onStart = (d: { name: string; why: string }): void => void m.reactions.push(`${at()} ${d.name} h${r1(bot.health)} ${f1(bot.entity?.position)}: ${String(d.why).slice(0, 160)}`);
  const onEnd = (d: { name: string; outcome: string }): void => void m.reactions.push(`${at()} end ${d.name} h${r1(bot.health)} ${f1(bot.entity?.position)}: ${String(d.outcome).slice(0, 200)}`);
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
      last = now;
      if (now - lastSample >= 2000) {
        lastSample = now;
        m.lines.push(`${at()} bot ${f1(bot.entity?.position)} h${r1(bot.health)}${weak ? " weak" : ""} ${mob.name} ${e?.position ? `${f1(e.position)} ${r1(e.position.distanceTo(bot.entity.position))} off h${mobHealth(e)}` : "gone"}`);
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
  m.nearWeakS = r1(m.nearWeakS);
  m.weakS = r1(m.weakS);
  return m;
}

function say(t: TestContext, name: string, arm: string, weak: boolean, rep: number, m: Measured): void {
  const line = { died: m.died, minHealth: m.minHealth, hurts: m.hurts, blowsWeak: m.blowsWeak, blows: m.blows, nearWeakS: m.nearWeakS, weakS: m.weakS, mob: m.mob, end: m.end };
  const w = weak ? "weak" : "plain";
  console.log(`MEASURE weak17c2 ${name} ${w} ${arm} ${rep} ${JSON.stringify(line)}`);
  t.diagnostic(`MEASURE ${name} ${w} ${arm} rep ${rep}: ${JSON.stringify(line)}`);
  t.diagnostic(`${name} ${w} ${arm} rep ${rep} reactions: ${m.reactions.join(" | ")}`);
  t.diagnostic(`${name} ${w} ${arm} rep ${rep} lines: ${m.lines.join(" | ")}`);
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
  await kit(RUN_KIT, c.armoured);
  await cmd(`time set ${DAY}`);
  await cmd("weather clear");
  await toPlace(BOT_AT, 180);
  await vitals(17);
  noteNightFlights(arena.bot, []);
}

for (const [name, c] of Object.entries(CASES)) {
  test(`17c2 ${name}: weakened by day on z17d-s5's beach, line against fix (and unweakened)`, { skip: !want(name), timeout: 3_600_000 }, async (t) => {
    const plan: Array<{ weak: boolean; rep: number }> = [];
    for (let rep = 1; rep <= Math.max(REPS, PLAIN_REPS); rep++) {
      if (rep <= REPS) plan.push({ weak: true, rep });
      if (rep <= PLAIN_REPS) plan.push({ weak: false, rep });
    }
    for (const { weak, rep } of plan) {
      for (const arm of ARMS) {
        await setUp(t, c, `${name} ${weak ? "weak" : "plain"} ${arm} rep ${rep}`);
        if (weak) await cmd("effect give {bot} minecraft:weakness 30 0 true");
        applyArm(arm);
        const mob = await summon(c.mob, c.at);
        const m = await measure(mob, c.ms);
        say(t, name, arm, weak, rep, m);
        await ow(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
        await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
        applyArm("fix");
      }
    }
  });
}

test("17c2 attack: the model's mc.attack weakened (refused) and weakened in the fight (ended), line against fix: what it reads", { skip: !want("attack"), timeout: 1_800_000 }, async (t) => {
  const bot = arena.bot;
  const reps = Math.max(1, Math.min(REPS, 2));
  for (let rep = 1; rep <= reps; rep++) {
    for (const when of ["start", "in the fight"] as const) {
      for (const arm of ARMS) {
        await setUp(t, CASES.zombie, `attack ${when} ${arm} rep ${rep}`);
        if (when === "start") await cmd("effect give {bot} minecraft:weakness 30 0 true");
        applyArm(arm);
        arena.body.reflexes.stop();
        const mob = await summon("zombie", { x: BOT_AT.x, y: BOT_AT.y, z: BOT_AT.z - 2 });
        let health = bot.health;
        let minHealth = bot.health;
        const onHealth = (): void => {
          if (bot.health > 0) minHealth = Math.min(minHealth, bot.health);
          health = bot.health;
        };
        bot.on("health", onHealth);
        const later = when === "in the fight" ? setTimeout(() => void cmd("effect give {bot} minecraft:weakness 30 0 true").catch(() => undefined), 1500) : null;
        const t0 = Date.now();
        const result = await arena.body.runProgram(`const r = await mc.attack(${mob.id}, { timeoutMs: 25000 }); log(JSON.stringify(r));`, { timeoutMs: 40000 });
        if (later) clearTimeout(later);
        bot.removeListener("health", onHealth);
        const e = bot.entities[mob.id];
        const line = { status: result.status, s: r1((Date.now() - t0) / 1000), error: result.error ? `${result.error.code}: ${result.error.message}` : null, logs: result.logs.join(" ").slice(0, 200), died: !!result.death, minHealth: r1(minHealth), health: r1(health), zombie: !e || e.isValid === false ? "dead or gone" : `alive, health ${mobHealth(e)}` };
        console.log(`MEASURE weak17c2 attack ${when.replace(/ /g, "_")} ${arm} ${rep} ${JSON.stringify(line)}`);
        t.diagnostic(`MEASURE attack ${when} ${arm} rep ${rep}: ${JSON.stringify(line)}`);
        await ow(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
        await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
        applyArm("fix");
      }
    }
  }
});
