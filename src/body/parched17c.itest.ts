// Round 17c on the server (docs/phases/17c.md, parched.ts): z17d-s5's parched (the line f6d87da5, server 5, 31.6 to 32.2 min of a
// run that died at 52.9). At night on a desert shore, no armour, a stone sword, food 8 and nothing to eat, a parched shot the bot
// from 12.1 blocks while it swam at (-8013.1, 62.6, 13430.6): the defend reflex went for it (two arrows, 19 to 13.5, a third at
// its end, 10.5), then "flee: health 11/20 with parched 2.9 blocks away" ran 18 west in a straight line in its sight (three
// arrows, 10.5 to 3), and at 3 the walls ("break_off ... 1 skeleton in sight"), held 447 s with nothing to eat.
// The place: the fixture 17c-z17d-s5-shore (read offline from a copy of the death world's region file), patched into this server's
// world of the same seed where it was; the bot's later blocks taken out (beforeThePart: the walls of its break-off, the stair it
// dug down to the water at 39.8 min and the cobblestone it pillared there, the stair's cells as the next column east has them).
//
// Cases (PARCHED17C, a comma list; default far,near,armoured; PARCHED17C_ARMS line,fix by default: "line" parchedKnobs off, "fix"
// all on, "lists" the parched in the lists only, "cover" the lists and the Weakness's cover (weakWalls off); 17c2's "c2" all on and
// its weakened flight (parchedKnobs.weakFlee, off in 17c's own arms); PARCHED17C_REPS the reps of each arm, default 4), the vanilla
// profile, the reflexes on, between programs (no model), night, no flight of an earlier rep counted (7q's book):
//   far       the run's start: the bot afloat where the first arrow hit it (-8013.2, 62.6, 13431.2), health 19, food 8, the run's
//             kit (a stone sword, no armour, no food), a parched (a bow) where it shot from (-8014.9, 63, 13442.6); 60 s.
//   near      the low-health moment: the bot where the defend ended (-8014.5, 63, 13434.4), health 10.5, food 7, the parched 3.2
//             south where it stood then (-8014.5, 63, 13437.6), the Weakness of its arrows on the bot as the run had it after
//             three (PARCHED17C_WEAK=off: none); 45 s.
//   armoured  the owner's other case ("with armour and a shield, as against skeletons: block, sprint at it, kill"): far's start in
//             full iron with a shield in the off hand and the run's stone sword; 60 s.
//   sun       not an arm: a parched summoned by day in the open (does it burn, as idle.ts's list would want to know), and one
//             arrow's effect on the bot (the Weakness, its level and time), read once; PARCHED17C=sun.
// Measured (one MEASURE line a rep): died, the lowest health, the arrows that hit and the health lost, the seconds the bot stood in
// the parched's sight within 16 (its eyes to the bot's), the reactions, the parched's end (dead or its health), the bot's end.
// Needs a running server (MC_SERVER, under lockrun); kills only the mobs in the place's box.
import { after, before, test, type TestContext } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { DAMAGE_TYPES } from "../eval/hits";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { noteNightFlights } from "./nightBelow";
import { parchedKnobs } from "./parched";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.PARCHED17C ?? "far,near,armoured").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
type Arm = "line" | "lists" | "cover" | "fix" | "c2";
const ARMS = (process.env.PARCHED17C_ARMS ?? "line,fix").split(",").filter(Boolean) as Arm[];
const REPS = Number(process.env.PARCHED17C_REPS ?? 4);
const WEAK = (process.env.PARCHED17C_WEAK ?? "on").trim().toLowerCase() !== "off";
const TAG = "p17c";

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const f1 = (p: Vec3Like | undefined): string => (p ? `(${r1(p.x)},${r1(p.y)},${r1(p.z)})` : "?");

/**
 * The fixture as at 31.6 min: the bot's later blocks out. Its break-off's walls round (-8033, 68, 13434) (cobblestone at y 67 to 69)
 * air; at x -8033 from z 13426 to 13433 the stair it dug down to the water at 39.8 min and the 4 cobblestone it pillared at its
 * foot: each cell air or cobblestone with ground on both sides (x -8034 and -8032) as the east one has it.
 */
function beforeThePart(f: SiteFixture): SiteFixture {
  const K = f.kept;
  const W = K.x1 - K.x0 + 1;
  const D = K.z1 - K.z0 + 1;
  const cells = new Int32Array(W * (K.y1 - K.y0 + 1) * D);
  const idx = (x: number, y: number, z: number): number => ((y - K.y0) * D + (z - K.z0)) * W + (x - K.x0);
  for (const [y, z, runs] of f.rows) for (const [dx, len, i] of runs) for (let k = 0; k < len; k++) cells[idx(K.x0 + dx + k, y, z)] = i;
  const palette = f.palette.slice();
  const air = palette.indexOf("minecraft:air");
  const cobble = palette.indexOf("minecraft:cobblestone");
  const open = (i: number): boolean => /:(air|water|seagrass|tall_seagrass|short_grass|dead_bush|tall_dry_grass|short_dry_grass|cactus_flower)\b/.test(palette[i]) || i === cobble;
  for (let y = 66; y <= 70; y++) for (let z = 13433; z <= 13436; z++) for (let x = -8035; x <= -8031; x++) if (cells[idx(x, y, z)] === cobble) cells[idx(x, y, z)] = air;
  for (let z = 13426; z <= 13433; z++) {
    for (let y = 58; y <= 70; y++) {
      const here = cells[idx(-8033, y, z)];
      const west = cells[idx(-8034, y, z)];
      const east = cells[idx(-8032, y, z)];
      if ((here === air || here === cobble) && !open(west) && !open(east)) cells[idx(-8033, y, z)] = east;
    }
  }
  const rows: SiteFixture["rows"] = [];
  for (let y = K.y0; y <= K.y1; y++) {
    for (let z = K.z0; z <= K.z1; z++) {
      const runs: Array<[number, number, number]> = [];
      let last = -1;
      for (let x = K.x0; x <= K.x1; x++) {
        const i = cells[idx(x, y, z)];
        if (i === last) runs[runs.length - 1][1]++;
        else runs.push([x - K.x0, 1, i]);
        last = i;
      }
      rows.push([y, z, runs]);
    }
  }
  return { ...f, palette, rows };
}

const SITE = beforeThePart(readSite("17c-z17d-s5-shore"));
const K = SITE.kept;
const BOX = `x=${K.x0 - 16},y=${K.y0},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 30},dz=${K.z1 - K.z0 + 32}`;

/** Where the first arrow hit the bot (afloat), the parched then; where the defend ended, the parched then (31.76 min). */
const FAR_BOT = { x: -8013.2, y: 62.6, z: 13431.2 };
const FAR_PARCHED = { x: -8014.9, y: 63, z: 13442.6 };
const NEAR_BOT = { x: -8014.5, y: 63, z: 13434.4 };
const NEAR_PARCHED = { x: -8014.5, y: 63, z: 13437.6 };
/** The run's night (time of day at 31.4 min, 14469). */
const NIGHT = 14469;

type Kit = Array<[string, number]>;
/** z17d-s5's inventory at the first arrow (its observe): no armour, no food, the bow with no arrows. */
const RUN_KIT: Kit = [
  ["stone_sword[damage=45]", 1], ["cobblestone", 45], ["gravel", 21], ["sandstone", 19], ["terracotta", 19], ["orange_terracotta", 9], ["diorite", 8], ["sand", 7],
  ["light_gray_terracotta", 5], ["red_sand", 5], ["brown_terracotta", 4], ["oak_log", 4], ["flint", 3], ["oak_planks", 3], ["stick", 3], ["coal", 2], ["rabbit_foot", 2],
  ["rabbit_hide", 2], ["stone_pickaxe[damage=2]", 1], ["stone_pickaxe[damage=110]", 1], ["white_terracotta", 2], ["bow", 1], ["crafting_table", 1], ["oak_boat", 1],
  ["red_terracotta", 1], ["wooden_pickaxe[damage=23]", 1], ["wooden_sword[damage=6]", 1]
];

before(async () => {
  arena = await openArena("Parched17c");
  setPerception(arena.bot, VANILLA);
  await cmd("difficulty easy");
  await cmd("gamerule spawn_mobs false");
});

/**
 * The arm's knobs (parched.ts): "line" all off, "lists" the lists only, "cover" with the Weakness's cover, "fix" 17c's all on; 17c2
 * (docs/phases/17c2.md): "c2" 17c's and its weakened flight (weakFlee, the defaults), off in 17c's own arms.
 */
function applyArm(arm: Arm): void {
  parchedKnobs.shooter = arm !== "line";
  parchedKnobs.weakCover = arm === "cover" || arm === "fix" || arm === "c2";
  parchedKnobs.weakWalls = arm === "fix" || arm === "c2";
  parchedKnobs.weakFlee = arm === "c2";
}

after(async () => {
  applyArm("c2");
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
  // The run held cobblestone.
  const held = bot.inventory.items().find((i) => i.name === "cobblestone");
  if (held) await bot.equip(held, "hand").catch(() => undefined);
}

/** The place as at 31.6 min: the bot over the box first (its chunks at the client), then what differs patched. */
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
  await eventually(() => bot.blockAt(new Vec3(-8033, 68, 13434))?.name === "air" && bot.blockAt(new Vec3(-8033, 65, 13430))?.name === "sand", "the place as at 31.6 min", 8000);
  return `${rounds.reduce((a, b) => a + b, 0)} cells set (${rounds.join(", ")})`;
}

/** Health and food full, then the food down to `food` (its saturation gone with it) and the health to `health`. */
async function vitals(health: number, food: number): Promise<void> {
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
  if (health < 20) {
    await cmd(`damage {bot} ${r1(20 - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.1, `health ${health}`, 5000);
  }
}

async function toPlace(p: Vec3Like, yaw: number): Promise<void> {
  const bot = arena.bot;
  await ow(`tp {bot} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => Math.abs(bot.entity.position.x - p.x) < 0.3 && Math.abs(bot.entity.position.z - p.z) < 0.3, "at the place", 15000);
  await cmd("effect clear {bot} minecraft:slow_falling");
}

/** A parched with a bow (with data a summoned one gets no bow of its own), kept, tagged; the entity at the client. */
async function summonParched(p: Vec3Like): Promise<Entity> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "parched").map((e) => e.id));
  await summonArmed(ow, `summon minecraft:parched ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,Tags:["${TAG}"],equipment:{mainhand:{id:"minecraft:bow",count:1}}}`);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === "parched" && !before.has(e.id) && !!e.position && e.position.distanceTo(new Vec3(p.x, p.y, p.z)) < 3)), "the parched at the client", 10000);
  return found!;
}

/** Its eyes to the bot's eyes, nothing solid between (the parched's sight of the bot). */
function seesTheBot(parched: Entity | undefined): boolean {
  const bot = arena.bot;
  if (!parched?.position || !bot.entity) return false;
  const from = parched.position.offset(0, (parched.height ?? 1.99) * 0.85, 0);
  const to = bot.entity.position.offset(0, 1.62, 0);
  const d = from.distanceTo(to);
  if (d > 16) return false;
  return d < 0.5 || !bot.world.raycast(from, to.minus(from).normalize(), d);
}

function effectsNow(): string {
  const bot = arena.bot;
  const effects = (bot.entity?.effects ?? {}) as unknown as Record<string, { id: number; amplifier: number; duration: number }>;
  const reg = bot.registry as unknown as { effects?: Record<number, { name: string }> };
  return Object.values(effects).map((e) => `${reg.effects?.[e.id]?.name ?? e.id} ${e.amplifier + 1} ${r1(e.duration / 20)} s`).join(", ") || "none";
}

interface Measured {
  died: boolean;
  minHealth: number;
  arrows: number;
  lost: number;
  inSightS: number;
  parched: string;
  end: string;
  weakness: string[];
  reactions: string[];
  lines: string[];
}

async function measure(parched: Entity, ms: number): Promise<Measured> {
  const bot = arena.bot;
  const t0 = Date.now();
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
  const m: Measured = { died: false, minHealth: bot.health, arrows: 0, lost: 0, inSightS: 0, parched: "", end: "", weakness: [], reactions: [], lines: [] };
  let health = bot.health;
  const onHealth = (): void => {
    if (bot.health > 0) m.minHealth = Math.min(m.minHealth, bot.health);
    if (bot.health < health - 0.01) {
      m.lost += health - bot.health;
      m.lines.push(`${at()} hurt ${r1(health)} to ${r1(bot.health)} at ${f1(bot.entity?.position)}, ${arena.body.reflexes.reacting ?? "no reaction"}`);
    }
    health = bot.health;
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number }): void => {
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    if (type === "arrow") {
      m.arrows += 1;
      setTimeout(() => void m.weakness.push(`${at()} ${effectsNow()}`), 300);
    }
  };
  const onDeath = (): void => {
    m.died = true;
    m.lines.push(`${at()} DEATH at ${f1(bot.entity?.position)}`);
  };
  const onStart = (d: { name: string; why: string }): void => void m.reactions.push(`${at()} ${d.name} h${r1(bot.health)} ${f1(bot.entity?.position)}: ${String(d.why).slice(0, 150)}`);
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
      const p = bot.entities[parched.id];
      if (seesTheBot(p)) m.inSightS += (now - last) / 1000;
      last = now;
      if (now - lastSample >= 2000) {
        lastSample = now;
        m.lines.push(`${at()} bot ${f1(bot.entity?.position)} h${r1(bot.health)} parched ${p ? `${f1(p.position)} ${r1(p.position.distanceTo(bot.entity.position))} off${seesTheBot(p) ? " sees" : ""}` : "gone"}`);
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
  const p = bot.entities[parched.id];
  const meta = p?.metadata as unknown[] | undefined;
  m.parched = !p || p.isValid === false ? "dead or gone" : `alive, health ${typeof meta?.[9] === "number" ? r1(meta[9] as number) : "?"} at ${f1(p.position)}`;
  m.end = f1(bot.entity?.position);
  m.lost = r1(m.lost);
  m.minHealth = r1(m.minHealth);
  m.inSightS = r1(m.inSightS);
  return m;
}

function say(t: TestContext, name: string, arm: string, rep: number, m: Measured): void {
  const line = { died: m.died, minHealth: m.minHealth, arrows: m.arrows, lost: m.lost, inSightS: m.inSightS, parched: m.parched, end: m.end };
  console.log(`MEASURE parched17c ${name} ${arm} ${rep} ${JSON.stringify(line)}`);
  t.diagnostic(`MEASURE ${name} ${arm} rep ${rep}: ${JSON.stringify(line)}`);
  t.diagnostic(`${name} ${arm} rep ${rep} reactions: ${m.reactions.join(" | ")}`);
  t.diagnostic(`${name} ${arm} rep ${rep} weakness: ${m.weakness.join(" | ")}`);
  t.diagnostic(`${name} ${arm} rep ${rep} lines: ${m.lines.join(" | ")}`);
}

interface Case {
  bot: Vec3Like;
  yaw: number;
  parched: Vec3Like;
  health: number;
  food: number;
  armoured: boolean;
  weak: boolean;
  ms: number;
}

const CASES: Record<string, Case> = {
  far: { bot: FAR_BOT, yaw: 37.7, parched: FAR_PARCHED, health: 19, food: 8, armoured: false, weak: false, ms: 60000 },
  near: { bot: NEAR_BOT, yaw: 0, parched: NEAR_PARCHED, health: 10.5, food: 7, armoured: false, weak: WEAK, ms: 45000 },
  armoured: { bot: FAR_BOT, yaw: 37.7, parched: FAR_PARCHED, health: 19, food: 8, armoured: true, weak: false, ms: 60000 }
};

for (const [name, c] of Object.entries(CASES)) {
  test(`17c ${name}: z17d-s5's parched on its shore at night, line against fix`, { skip: !want(name), timeout: 3_600_000 }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) {
      for (const arm of ARMS) {
        await fresh();
        applyArm("fix");
        t.diagnostic(`${name} ${arm} rep ${rep}: the place: ${await layThePlace()}`);
        await kit(RUN_KIT, c.armoured);
        await cmd(`time set ${NIGHT}`);
        await cmd("weather clear");
        await toPlace(c.bot, c.yaw);
        await vitals(c.health, c.food);
        // The run's Weakness after three of its arrows (PARCHED17C_WEAK; the sun probe reads an arrow's).
        if (c.weak) await cmd("effect give {bot} minecraft:weakness 30 0 true");
        // 7q's count of the night's flights (nightBelow.ts) is the process's: an earlier rep's flights are none of this one's.
        noteNightFlights(arena.bot, []);
        applyArm(arm);
        const parched = await summonParched(c.parched);
        const m = await measure(parched, c.ms);
        say(t, name, arm, rep, m);
        await ow(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
        await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
        applyArm("fix");
      }
    }
  });
}

test("17c sun: a parched by day in the open, and its arrow's effect", { skip: !want("sun"), timeout: 600_000 }, async (t) => {
  const bot = arena.bot;
  await fresh();
  t.diagnostic(`the place: ${await layThePlace()}`);
  await kit(RUN_KIT, false);
  await cmd("time set 6000");
  await cmd("weather clear");
  await toPlace(FAR_BOT, 37.7);
  await vitals(20, 20);
  const parched = await summonParched(FAR_PARCHED);
  await sleep(6000);
  const p = bot.entities[parched.id];
  const meta = p?.metadata as unknown[] | undefined;
  const flags = typeof meta?.[0] === "number" ? (meta[0] as number) : -1;
  t.diagnostic(`SUN parched by day 6 s in the open: on fire ${flags >= 0 ? (flags & 1) === 1 : "?"}, health ${typeof meta?.[9] === "number" ? r1(meta[9] as number) : "?"}, alive ${!!p && p.isValid !== false}`);
  // Its arrow: the reflexes off, the bot stands; the first hit's effects read.
  const hit = { at: 0 };
  const onDamage = (pk: { entityId: number; sourceTypeId: number }): void => {
    if (bot.entity && pk.entityId === bot.entity.id && DAMAGE_TYPES[pk.sourceTypeId] === "arrow" && !hit.at) hit.at = Date.now();
  };
  bot._client.on("damage_event", onDamage);
  const drawFlags: number[] = [];
  const t0 = Date.now();
  while (!hit.at && Date.now() - t0 < 40000) {
    const q = bot.entities[parched.id];
    const f8 = (q?.metadata as unknown[] | undefined)?.[8];
    if (typeof f8 === "number" && (f8 & 1) === 1 && drawFlags.length < 50) drawFlags.push(Date.now() - t0);
    await sleep(50);
  }
  bot._client.removeListener("damage_event", onDamage);
  await sleep(400);
  t.diagnostic(`SUN arrow: ${hit.at ? `hit after ${r1((hit.at - t0) / 1000)} s` : "no hit in 40 s"}; the bot's effects: ${effectsNow()}; the parched's hand-active flag seen ${drawFlags.length} times (first at ${drawFlags[0] ?? "-"} ms)`);
  await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
});
