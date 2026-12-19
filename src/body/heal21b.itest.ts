// Round 21b on the server (healFirst.ts, docs/phases/21b.md): the owner's word of 2026-12-06 after z21c, z21b and z21g: heal before
// walking on, no melee at low health, no shield against Nether mobs. Line (healFirstKnobs all off) against fix (all on) on the
// real places, read offline from the runs' worlds (regionSite.ts) and laid in place before each rep (14l's laySite):
// - "z21c" (21b-z21c-end, the fortress corridor where z21c died at 153.2 min): the low-health flight's end at (43.5, 60, -165),
//   health 9 with the Wither on, food 15, the run's kit (a golden helmet and iron, a shield, an iron sword, 105 cobblestone);
//   a wither skeleton 2.3 south (the run's fight_close "health 9/20 with wither_skeleton 2.3 blocks away") and a second coming
//   from the corridor's south end (the run's fourth, at 1.1 five seconds on). The model's call: a walk into the room east.
// - "z21c16": the same place at 16 (the corridor's group of 152.7 min met at 16), no Wither, food 20.
// - "z21g" (21b-z21g-wide, the fortress bridge where z21g's last shield broke at 314.26 min, and the fortress 64 blocks west
//   and 61 east of it, so that a flight runs in the run's own fortress, not off the site): the bot at (-606.5, 67, -1587.5),
//   health 19.5, no shield, the run's kit (iron armour worn, an iron sword at 0.18, 40 soul sand and 13 soul soil); two wither
//   skeletons east at 2 and 5 (the run's #50207 and #50206), a third west in the tunnel (#50208, met in the run's flight).
//   The model's call: the run's walk east along the bridge (its fortress walk), within the site.
// - "heal" (the sky arena): health 10, food 17, cooked beef carried, no mob; the model's walk of 28 blocks across the floor. The
//   line walks on at 10 (the meal beside it); the fix holds and heals to 18 first.
// - "ender" (the sky arena at night): z21b's low-health part on plain ground: health 8, food 17, z21b's kit (a golden helmet at
//   0.4 and iron, a shield at 0.19, an iron sword at 0.12, 118 cobblestone), an enderman angry at the bot 2 off.
// Arms (HEAL21B_ARMS, default "line,fix", alternating which comes first): "line" every healFirstKnobs knob off; "fix" all on;
// "bar" only K3's bar; "pillar" only K3's pillar; "walls" only K2; "nobar" all on but K3's bar (z21g's wide site: the bar's flight
// at full health died 1 of 4, the line's defend 0).
// Measured per rep (one MEASURE line): alive, the lowest health, the health at the end, the mobs' blows (shield up or down),
// the bot's strikes, the mobs killed, the reactions; "heal": the health and the seconds at the walk's end.
// Env: HEAL21B_CASE, HEAL21B_REPS (pairs, default 1), HEAL21B_MS (default 60000), HEAL21B_LOG (an event and tick log),
// HEAL21B_FOOD (the heal case's bar, default 17), HEAL21B_SAT (default "little": at a bar of 18 or more no saturation left, a point back every 4 s as in a run after a walk
// (14k2's W14K2_SAT, survival.itest.ts littleSaturation); "arena": the reset's full saturation, 2 a second).
// Run: HEAL21B_CASE=z21c HEAL21B_REPS=4 npm run test:file -- --keep src/body/heal21b.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { forgetFortressSightings } from "./fortressSight";
import { forgetBastions } from "./bastion";
import { healFirstKnobs } from "./healFirst";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;
const CASE = (process.env.HEAL21B_CASE ?? "z21c").trim();
const ARMS = (process.env.HEAL21B_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.HEAL21B_REPS ?? 1));
const CASE_MS = Number(process.env.HEAL21B_MS ?? 60_000);
const LOG = process.env.HEAL21B_LOG ?? "";
const SAT = (process.env.HEAL21B_SAT ?? "little").trim();
/** The heal case's bar (HEAL21B_FOOD, default 17: the meal step eats on the walk too); 20: z21c's walk, no meal, the bar's saturation only. */
const HEAL_FOOD = Number(process.env.HEAL21B_FOOD ?? 17);
const TAG = "h21b";
const MODEL_TURN_MS = 3000;
const NETHER = CASE === "z21c" || CASE === "z21c16" || CASE === "z21g";
const SITE = CASE === "z21g" ? "21b-z21g-wide" : "21b-z21c-end";
const SPAWNERS: P[] = [{ x: -620, y: 70, z: -1602 }];

const knobsWere = { ...healFirstKnobs };
function setArm(arm: string): void {
  Object.assign(healFirstKnobs, knobsWere);
  const on = arm === "fix" || arm === "nobar";
  healFirstKnobs.hold = on;
  healFirstKnobs.walls = on;
  healFirstKnobs.noMelee = on || arm === "walls";
  healFirstKnobs.noShieldBar = arm === "fix" || arm === "bar";
  healFirstKnobs.noShieldPillar = on || arm === "pillar";
}

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const overworld = (c: string): Promise<string> => inDim("overworld", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;

before(async () => {
  arena = await openArena("Heal21b");
  useArena(arena);
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  if (LOG) {
    logFile = LOG;
    fs.writeFileSync(logFile, "");
  }
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  Object.assign(healFirstKnobs, knobsWere);
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await overworld(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (NETHER) {
    await clearSite(readSite(SITE)).catch(() => undefined);
    await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  }
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("time set day").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function clearSite(site: SiteFixture): Promise<void> {
  const K = site.kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 32},y=${K.y0 - 24},z=${K.z0 - 32},dx=${K.x1 - K.x0 + 64},dy=${K.y1 - K.y0 + 48},dz=${K.z1 - K.z0 + 64}]`).catch(() => undefined);
}

function stateString(b: { name: string; getProperties?: () => Record<string, unknown> } | null): string | null {
  if (!b) return null;
  const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
    .map(([k, v]) => `${k}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}
const liquidOf = (s: string): string | null => (/^minecraft:(lava|water)/.test(s) ? s.replace(/\[.*$/, "") : null);
const isSpawner = (x: number, y: number, z: number): boolean => SPAWNERS.some((s) => s.x === x && s.y === y && s.z === z);

/** 14l's layDiff: the fixture's cells the client sees otherwise, set (solids first, liquids last), the spawner as nether bricks. */
async function layDiff(site: SiteFixture): Promise<number> {
  const bot = arena.bot;
  const K = site.kept;
  const solids: string[] = [];
  const liquids: string[] = [];
  let cells = 0;
  for (const [y, z, runs] of site.rows) {
    let run: { x0: number; x1: number; state: string } | null = null;
    const flush = (): void => {
      if (!run) return;
      const cmd = run.x0 === run.x1 ? `setblock ${run.x0} ${y} ${z} ${run.state}` : `fill ${run.x0} ${y} ${z} ${run.x1} ${y} ${z} ${run.state}`;
      (liquidOf(run.state) ? liquids : solids).push(cmd);
      run = null;
    };
    for (const [dx, length, i] of runs) {
      for (let k = 0; k < length; k++) {
        const x = K.x0 + dx + k;
        const want = isSpawner(x, y, z) ? "minecraft:nether_bricks" : site.palette[i];
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the site is not loaded at the client at ${x},${y},${z}`);
        const same = liquidOf(want) ? liquidOf(want) === liquidOf(have) : want === have || (want === "minecraft:air" && have === "minecraft:cave_air") || (want === "minecraft:cave_air" && have === "minecraft:air");
        if (same) {
          flush();
          continue;
        }
        cells++;
        if (run && run.state === want && run.x1 === x - 1) run.x1 = x;
        else {
          flush();
          run = { x0: x, x1: x, state: want };
        }
      }
    }
    flush();
  }
  let n = 0;
  for (const cmd of [...solids, ...liquids]) {
    await nether(cmd);
    if (++n % 400 === 0) await new Promise((r) => setImmediate(r));
  }
  return cells;
}

/** 14l's laySite: the site laid in place, the bot on the Nether's roof over it meanwhile. */
async function laySite(site: SiteFixture): Promise<void> {
  const bot = arena.bot;
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await sleep(1000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the site at the client", 60000);
  for (const [a, b] of [
    [{ x: K.x0 - 1, y: K.y1 + 1, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1 + 2, z: K.z1 + 1 }],
    [{ x: K.x0 - 1, y: K.y0, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1, z: K.z0 - 1 }],
    [{ x: K.x0 - 1, y: K.y0, z: K.z1 + 1 }, { x: K.x1 + 1, y: K.y1, z: K.z1 + 1 }],
    [{ x: K.x0 - 1, y: K.y0, z: K.z0 - 1 }, { x: K.x0 - 1, y: K.y1, z: K.z1 + 1 }],
    [{ x: K.x1 + 1, y: K.y0, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1, z: K.z1 + 1 }]
  ] as Array<[P, P]>) {
    const area = (b.x - a.x + 1) * (b.z - a.z + 1);
    const dy = Math.max(1, Math.floor(32768 / area));
    for (let y = a.y; y <= b.y; y += dy) await nether(`fill ${a.x} ${y} ${a.z} ${b.x} ${Math.min(b.y, y + dy - 1)} ${b.z} minecraft:netherrack replace minecraft:lava`).catch(() => "");
  }
  const t = Date.now();
  const passes: number[] = [];
  for (let pass = 0; pass < 8; pass++) {
    const n = await layDiff(site);
    passes.push(n);
    if (n === 0) break;
    await sleep(2000);
  }
  log(`laid ${site.name} in ${((Date.now() - t) / 1000).toFixed(1)} s (passes ${passes.join(", ")})`);
  if (passes[passes.length - 1] > 400) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  await clearSite(site);
}

function worn(item: string, durability?: number): string {
  if (durability === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - durability)))}]`;
}

interface Kit {
  armour: Array<[string, string, number]>;
  shield: number | null;
  hotbar: Array<[string, number, number | undefined]>;
  more: Array<[string, number]>;
}

/** The runs' kits (their last state and equipment records before the case). */
const KITS: Record<string, Kit> = {
  z21c: {
    armour: [["head", "golden_helmet", 0.77], ["chest", "iron_chestplate", 0.8], ["legs", "iron_leggings", 0.79], ["feet", "iron_boots", 0.76]],
    shield: 0.58,
    hotbar: [["cooked_beef", 12, undefined], ["cooked_porkchop", 14, undefined], ["cobblestone", 41, undefined], ["iron_pickaxe", 1, 0.26], ["iron_sword", 1, 0.2], ["water_bucket", 1, undefined], ["cobblestone", 64, undefined], ["cooked_mutton", 7, undefined]],
    more: [["shield", 2], ["spruce_planks", 23], ["spruce_log", 28], ["netherrack", 7], ["basalt", 8], ["nether_bricks", 3], ["stone_sword", 1], ["iron_helmet", 1], ["coal", 19], ["torch", 10], ["iron_ingot", 10], ["bow", 1], ["arrow", 3]]
  },
  z21g: {
    armour: [["head", "iron_helmet", 0.92], ["chest", "iron_chestplate", 0.49], ["legs", "iron_leggings", 0.45], ["feet", "iron_boots", 0.37]],
    shield: null,
    hotbar: [["cooked_beef", 12, undefined], ["soul_soil", 13, undefined], ["iron_pickaxe", 1, 0.88], ["cooked_porkchop", 9, undefined], ["iron_sword", 1, 0.18], ["netherrack", 5, undefined], ["stone_pickaxe", 1, 0.49]],
    more: [["soul_sand", 40], ["oak_log", 5], ["birch_door", 3], ["crafting_table", 1], ["water_bucket", 1], ["ender_eye", 13], ["arrow", 8], ["coal", 5], ["iron_ingot", 1], ["oak_boat", 2], ["flint", 16]]
  },
  ender: {
    armour: [["head", "golden_helmet", 0.4], ["chest", "iron_chestplate", 0.73], ["legs", "iron_leggings", 0.71], ["feet", "iron_boots", 0.67]],
    shield: 0.19,
    hotbar: [["birch_door", 3, undefined], ["iron_pickaxe", 1, 0.15], ["crafting_table", 1, undefined], ["iron_sword", 1, 0.12], ["cobblestone", 54, undefined], ["melon_slice", 40, undefined], ["cobblestone", 64, undefined], ["oak_boat", 1, undefined]],
    more: [["shield", 2], ["cooked_mutton", 11], ["cooked_porkchop", 11], ["cooked_beef", 9], ["jungle_log", 41], ["oak_planks", 10], ["ender_pearl", 23], ["water_bucket", 1], ["iron_helmet", 1], ["bow", 1], ["arrow", 4]]
  },
  heal: {
    armour: [["head", "iron_helmet", 1], ["chest", "iron_chestplate", 1], ["legs", "iron_leggings", 1], ["feet", "iron_boots", 1]],
    shield: 1,
    hotbar: [["iron_sword", 1, 1], ["cooked_beef", 8, undefined], ["cobblestone", 64, undefined], ["iron_pickaxe", 1, 1]],
    more: []
  }
};

async function giveKit(kit: Kit): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, d] of kit.armour) await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, d)}`);
  if (kit.shield !== null) await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", kit.shield)}`);
  for (let i = 0; i < kit.hotbar.length; i++) {
    const [item, n, d] = kit.hotbar[i];
    await arena.cmd(`item replace entity {bot} hotbar.${i} with ${worn(item, d)} ${n}`);
  }
  for (const [item, n] of kit.more) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  const head = kit.armour[0][1];
  await eventually(() => bot.inventory.slots[5]?.name === head && (kit.shield === null || bot.inventory.slots[45]?.name === "shield"), "the kit", 10000);
  bot.setQuickBarSlot(kit.hotbar.findIndex(([item]) => /sword/.test(item)));
  if (kit.shield !== null) await readyShield(bot).catch(() => false);
}

/** The bar brought down to `food` or under (Hunger, then cleared). */
async function setFood(food: number): Promise<void> {
  const bot = arena.bot;
  for (let i = 0; i < 80 && bot.food > food; i++) {
    await arena.cmd("effect give {bot} minecraft:hunger 1 120 true");
    await sleep(250);
  }
  await arena.cmd("effect clear {bot} minecraft:hunger");
}

const mobsOf = (name: string): Entity[] => Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && e.name === name && e.position && e.isValid !== false && (e as { health?: number }).health !== 0) as Entity[];

/** The registry's damage types in id order (12x's list). */
const DAMAGE_TYPES = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];

function uuidInts(uuid: string): string {
  const hex = uuid.replace(/-/g, "");
  const ints = [0, 1, 2, 3].map((i) => {
    const v = parseInt(hex.slice(i * 8, i * 8 + 8), 16);
    return v > 0x7fffffff ? v - 0x100000000 : v;
  });
  return `[I;${ints.join(",")}]`;
}

interface Setup {
  start: P;
  health: number;
  food: number;
  wither: boolean;
  kit: Kit;
  program: string;
  mobs: () => Promise<void>;
  foe: string;
  dim: (c: string) => Promise<string>;
}

async function wither(at: P, name: string): Promise<void> {
  const out = await summonArmed(nether, `summon minecraft:wither_skeleton ${at.x} ${at.y} ${at.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"],equipment:{mainhand:{id:"minecraft:stone_sword",count:1}}}`);
  assert.match(out, /Summoned/, out);
}

function setupOf(): Setup {
  const o = arena.origin;
  if (CASE === "z21c" || CASE === "z21c16") {
    return {
      start: { x: 43.5, y: 60, z: -165.5 },
      health: CASE === "z21c" ? 9 : 16,
      food: CASE === "z21c" ? 15 : 20,
      wither: CASE === "z21c",
      kit: KITS.z21c,
      program: "const r = await mc.goTo({ x: 52, y: 60, z: -166 }, { range: 1, timeoutMs: 120000 });\nreturn { position: r.position };",
      mobs: async () => {
        await wither({ x: 43.0, y: 60, z: -162.9 }, "a");
        await wither({ x: 41.5, y: 60, z: -158.5 }, "b");
      },
      foe: "wither_skeleton",
      dim: nether
    };
  }
  if (CASE === "z21g") {
    return {
      start: { x: -606.5, y: 67, z: -1587.5 },
      health: 19.5,
      food: 20,
      wither: false,
      kit: KITS.z21g,
      program: "const r = await mc.goTo({ x: -592, y: 67, z: -1589 }, { range: 1, timeoutMs: 120000, fortress: true });\nreturn { position: r.position };",
      mobs: async () => {
        await wither({ x: -604.5, y: 67, z: -1588.5 }, "a");
        await wither({ x: -601.5, y: 67, z: -1589.5 }, "b");
        await wither({ x: -640.5, y: 67, z: -1588.5 }, "c");
      },
      foe: "wither_skeleton",
      dim: nether
    };
  }
  if (CASE === "ender") {
    return {
      start: { x: o.x + 0.5, y: o.y, z: o.z + 0.5 },
      health: 8,
      food: 17,
      wither: false,
      kit: KITS.ender,
      program: `const r = await mc.goTo({ x: ${o.x + 10}, y: ${o.y}, z: ${o.z - 10} }, { range: 1, timeoutMs: 120000 });\nreturn { position: r.position };`,
      mobs: async () => {
        const uuid = (arena.bot.player as unknown as { uuid: string }).uuid;
        const out = await overworld(`summon minecraft:enderman ${o.x + 2.5} ${o.y} ${o.z + 0.5} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}e"],angry_at:${uuidInts(uuid)},AngerTime:1200}`);
        assert.match(out, /Summoned/, out);
        await sleep(300);
        await overworld(`damage @e[type=minecraft:enderman,tag=${TAG}e,limit=1] 1 minecraft:player_attack by ${arena.bot.username}`);
      },
      foe: "enderman",
      dim: overworld
    };
  }
  return {
    start: { x: o.x - 9.5, y: o.y, z: o.z - 9.5 },
    health: 10,
    food: HEAL_FOOD,
    wither: false,
    kit: KITS.heal,
    program: `const r = await mc.goTo({ x: ${o.x + 10}, y: ${o.y}, z: ${o.z + 10} }, { range: 1, timeoutMs: 120000 });\nreturn { position: r.position };`,
    mobs: async () => undefined,
    foe: "zombie",
    dim: overworld
  };
}

interface Outcome {
  arm: string;
  died: boolean;
  by: string;
  lowest: number;
  end: number;
  blowsUp: number;
  blowsDown: number;
  witherHurts: number;
  strikes: number;
  killed: number;
  walkEnd: number;
  walkHealth: number;
  reactions: string;
  where: string;
  seconds: number;
}

async function runRep(arm: string, rep: number): Promise<Outcome> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  forgetBastions(bot);
  forgetFortressSightings(bot);
  const s = setupOf();
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await overworld(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (NETHER) await laySite(readSite(SITE));
  else {
    await arena.reset();
    await arena.cmd(CASE === "ender" ? "time set midnight" : "time set day");
  }
  await giveKit(s.kit);
  await s.dim(`tp {bot} ${s.start.x} ${s.start.y} ${s.start.z} 0 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(s.start.x, s.start.y, s.start.z)) < 0.8 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
  if (s.food < 20) await setFood(s.food);
  if (SAT === "little" && bot.food >= 18) {
    await arena.cmd("effect give {bot} minecraft:hunger 3 255 true");
    await sleep(3200);
    await arena.cmd("effect clear {bot} minecraft:hunger");
  }
  if (s.health < 20) await arena.cmd(`damage {bot} ${20 - s.health} minecraft:generic_kill`);
  await eventually(() => Math.abs(bot.health - s.health) < 0.6, `health ${s.health}`, 5000).catch(() => undefined);
  if (s.wither) await arena.cmd("effect give {bot} minecraft:wither 8 0");
  if (NETHER) await clearSite(readSite(SITE));
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && (e.name === s.foe || e.name === "wither_skeleton")) delete bot.entities[e.id];
  setArm(arm);
  if (arena.body.busy) {
    arena.body.interrupt("the rep's start");
    await eventually(() => !arena.body.busy, "the rep before's program ended", 20000).catch(() => undefined);
  }
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const deathsBefore = deaths;
  let lowest = bot.health;
  let blowsUp = 0;
  let blowsDown = 0;
  let witherHurts = 0;
  let strikes = 0;
  let by = "";
  let walkEnd = -1;
  let walkHealth = -1;
  const reactions: Record<string, number> = {};
  const onStart = (d: { name: string; why: string }): void => {
    reactions[d.name] = (reactions[d.name] ?? 0) + 1;
    log(`${sec().toFixed(2)} START ${d.name}: ${d.why} (h ${r1(bot.health)} food ${bot.food})`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => log(`${sec().toFixed(2)} END ${d.name}: ${String(d.outcome ?? "")} (h ${r1(bot.health)})`);
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    if (cause && cause.name === s.foe) {
      if (bot.usingHeldItem) blowsUp += 1;
      else blowsDown += 1;
      log(`${sec().toFixed(2)} BLOW shield ${bot.usingHeldItem ? "up" : "down"} at ${fmt(bot.entity.position)} from ${cause.id} ${fmt(cause.position)} h ${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"}`);
    } else if (DAMAGE_TYPES[p.sourceTypeId] === "wither") witherHurts += 1;
    else log(`${sec().toFixed(2)} HURT ${cause?.name ?? "-"} ${DAMAGE_TYPES[p.sourceTypeId] ?? p.sourceTypeId}`);
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|doomed|hit the ground|blown|burn|lava|withered/.test(text)) by = text;
  };
  const attack = bot.attack.bind(bot) as unknown as (...args: unknown[]) => unknown;
  (bot as unknown as { attack: (...args: unknown[]) => unknown }).attack = (...args: unknown[]): unknown => {
    if ((args[0] as { name?: string })?.name === s.foe) strikes += 1;
    return attack(...args);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot._client.on("damage_event", onDamage);
  log(`==== ${CASE} rep ${rep} arm ${arm} knobs ${JSON.stringify(healFirstKnobs)} at ${fmt(bot.entity.position)} health ${r1(bot.health)} food ${bot.food}`);
  await s.mobs();
  await eventually(() => CASE === "heal" || mobsOf(s.foe).length > 0, "the mobs at the client", 5000).catch(() => undefined);
  const ids = new Set(mobsOf(s.foe).map((e) => e.id));
  let killed = 0;
  const onDead = (e: { id: number }): void => {
    if (ids.has(e.id)) {
      ids.delete(e.id);
      killed += 1;
      log(`${sec().toFixed(2)} KILLED ${e.id}`);
    }
  };
  bot.on("entityDead", onDead as never);
  let over = false;
  arena.body.reflexes.start();
  const model = (async (): Promise<void> => {
    await sleep(500);
    while (!over && deaths === deathsBefore) {
      const r = await arena.body.runProgram(s.program, { timeoutMs: 240_000 }).catch((error: unknown) => ({ status: "error", error: { message: String(error) } }));
      log(`${sec().toFixed(2)} PROGRAM ${(r as { status: string }).status} ${JSON.stringify((r as { error?: unknown }).error ?? (r as { value?: unknown }).value ?? "").slice(0, 300)} h ${r1(bot.health)}`);
      if (over || deaths !== deathsBefore) break;
      if ((r as { status: string }).status === "ok" && walkEnd < 0) {
        walkEnd = r1(sec());
        walkHealth = r1(bot.health);
        if (CASE === "heal") break;
      }
      await sleep(MODEL_TURN_MS);
    }
  })();
  let tick = 0;
  try {
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore && !(CASE === "heal" && walkEnd >= 0)) {
      const p = bot.entity.position;
      if (tick % 4 === 0) {
        const mobs = mobsOf(s.foe).map((e) => `${e.id}@${fmt(e.position)}/${r1(e.position.distanceTo(p))}`).join(" ");
        log(`${sec().toFixed(2)} T ${fmt(p)} h${r1(bot.health)} f${bot.food} ${bot.entity.onGround ? "G" : "A"} ${bot.usingHeldItem ? "USE" : ""} hand ${bot.heldItem?.name ?? "-"} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} | ${mobs}`);
      }
      tick++;
      await sleep(250);
    }
  } finally {
    over = true;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot._client.removeListener("damage_event", onDamage);
    bot.removeListener("entityDead", onDead as never);
    (bot as unknown as { attack: unknown }).attack = attack;
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  const where = fmt(bot.entity.position);
  const end = died ? 0 : r1(bot.health);
  arena.body.interrupt("the rep's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(10000)]);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await overworld(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  const out: Outcome = {
    arm,
    died,
    by,
    lowest: died ? 0 : r1(lowest),
    end,
    blowsUp,
    blowsDown,
    witherHurts,
    strikes,
    killed,
    walkEnd,
    walkHealth,
    reactions: Object.entries(reactions)
      .map(([k, v]) => `${k} ${v}`)
      .join(", "),
    where,
    seconds: r1(seconds)
  };
  const line = `MEASURE ${CASE} rep ${rep} ${JSON.stringify(out)}`;
  console.log(line);
  log(line);
  return out;
}

test("21b: heal before fighting, no melee at low health, no shield against Nether mobs, the line against the fix", { timeout: 6 * 3600_000 }, async (t) => {
  const all: Outcome[] = [];
  for (let rep = 1; rep <= REPS; rep++) {
    for (const arm of rep % 2 === 1 ? ARMS : [...ARMS].reverse()) all.push(await runRep(arm, rep));
  }
  for (const arm of ARMS) {
    const of = all.filter((o) => o.arm === arm);
    const line = `SUMMARY ${CASE} ${arm}: ${of.length} reps, ${of.filter((o) => o.died).length} died, lowest ${of.map((o) => o.lowest).join("/")}, end ${of.map((o) => o.end).join("/")}, blows ${of.map((o) => `${o.blowsUp + o.blowsDown}(${o.blowsDown}d)`).join("/")}, strikes ${of.map((o) => o.strikes).join("/")}, killed ${of.map((o) => o.killed).join("/")}, walk ${of.map((o) => `${o.walkEnd}s@${o.walkHealth}`).join("/")}`;
    console.log(line);
    log(line);
    t.diagnostic(line);
  }
});
