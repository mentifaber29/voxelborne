// Round 21d on the server (docs/phases/21d.md): z21b's death (4cf14b9f, its own world, 233.1 min, "slain by Enderman" in a warped
// forest of the Nether at (-106, 42, -30)). In mc.findFortress the walk went down a column of twisting vines (vines.ts 19f4's way
// down: the step onto the column crouched, then the slide) from a wart block's top at (-105.5, 50, -26.5). At 13973.0 s, the feet
// at (-105.4, 47.8, -25.3) in the column, defend cut the program for an angry enderman 2.5 off (41542, the hunt's own stare at
// 13936 s had angered it), standing 2.7 below on a netherrack step at (-106.5, 45, -23.6). The fall record: sneak held from that
// tick on, y fixed at 47.7 for 1.65 s (the bot clung to the vines), two blows (20 to 15.6), the second one's push off the column, a
// drop of 4.7 to the floor at (-103.3, 42, -25.7); there three more blows with the shield "up" (14.6 to 8), no blow of the bot's in
// the 6 s of the defend (the iron sword 29 uses left before and after it); fight_close at 8, then climb_away, dead.
// The fixture 21d-z21b-vines (read offline from the run's world, saved after the run): the forest round the column, the wart ledge,
// the enderman's step and the floor of the landing.
//
// Cases (VF21D names them, a comma list, default "walk,ground"; VF21D_REPS the reps of each, default 4; VF21D_ARM "line" or "fix",
// default fix: vineFight.ts vineFightKnobs all off or all on, or a comma list of the knobs on):
//   walk    the run's way: the bot on the wart block's rim at (-105.5, 50, -26.6), facing south, the program the model's walk
//           (mc.goTo to (-103, 45, -21), range 0: the run's plan's end at its fall); an enderman summoned where the run's stood
//           (-106.5, 45, -23.6) before the walk, made angry at the bot (a blow of 1 named the bot's) and held still (its AI off)
//           until a reaction begins (the defend's 3.5 reached with the feet at about 47.8 in the column, as the run's began), then
//           its AI on; the reflexes on; 20 s from then or the bot's death.
//   ground  the bot on the floor beside the columns, where the run's landed (-103.5, 42, -25.5), facing west; the enderman summoned
//           angry where the run's struck from on the floor (-102.5, 42, -24.7); the reflexes on, no program; 20 s.
//   foot    the bot standing on the floor in the column's foot (-105.5, 43, -25.5), the plants round its feet and head, facing
//           east; the enderman as in ground; 20 s.
// The run's kit at 13973 s (its observe): the worn armour (a golden helmet), the worn shield in the off hand and two more, the iron
// sword 29 uses left, cobblestone 118 in hand, the food, the pearls; health 20, food 17; vanilla perception; mob spawning off.
// Measured (one MEASURE line a rep): died, the lowest health, the enderman's blows on the bot (and how many with the shield up),
// the health's drops and the health lost in them,
// the bot's blows on it (its hurts) and the swings sent, killed and when, the seconds with the feet in a climb plant off the ground,
// of those with sneak held (and both from the first reaction's start on), the seconds on the ground with sneak held, the
// seconds from the first reaction to the kill, the reactions (name: outcome). VF21D_OUT a directory for each
// rep's ticks (the feet, the ground, the keys, the cell, the shield, the look, the enderman's place).
// Run with: VF21D_ARM=line npm run test:file -- --keep src/body/vineFight21d.itest.ts
import fs from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { CLIMB_PLANTS } from "./vines";
import { vineFightKnobs } from "./vineFight";

const ONLY = (process.env.VF21D ?? "walk,ground").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.VF21D_REPS ?? 4);
const ARM = (process.env.VF21D_ARM ?? "fix").trim().toLowerCase();
const OUT = process.env.VF21D_OUT ?? "";
const CASE_MS = Number(process.env.VF21D_MS ?? 20_000);
const TAG = "vf21d";

const SITE = readSite("21d-z21b-vines");
const K = SITE.kept;
const AREA = `x=${K.x0 - 8},y=${K.y0 - 4},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 24},dz=${K.z1 - K.z0 + 16}`;
/** The wart block's rim the run's walk stepped onto the column from (its fall record's first ticks). */
const RIM = { x: -105.5, y: 50, z: -26.6 };
/** The run's plan's end at the fall (its path_update): the walk's goal. */
const GOAL = { x: -103, y: 45, z: -21 };
/** Where the enderman stood at its first blow (the run's hurt), on the netherrack step 2.7 below the bot. */
const STEP = { x: -106.5, y: 45, z: -23.6 };
/** The floor beside the columns where the run's landed, and the enderman's place at its blow there. */
const FLOOR = { x: -103.5, y: 42, z: -25.5 };
/** The column's foot: the plants grow from the netherrack at 42, the feet's and the head's cells plants. */
const FOOT = { x: -105.5, y: 43, z: -25.5 };
const FLOOR_MOB = { x: -102.5, y: 42, z: -24.7 };
/** Out of the way while the place is put back. */
const PARK = { x: -100.5, y: 60, z: -30.5 };

let arena: Arena;
let laid = false;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;

/** The arm's knobs: "line" all off, "fix" all on, else the named ones on. */
function applyArm(): void {
  const names = Object.keys(vineFightKnobs) as Array<keyof typeof vineFightKnobs>;
  const on = ARM === "fix" ? names : ARM === "line" ? [] : ARM.split(",").map((s) => s.trim());
  for (const k of names) vineFightKnobs[k] = on.includes(k);
}

before(async () => {
  arena = await openArena("VineFight21d");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("gamerule spawn_mobs false");
  await arena.cmd("difficulty easy");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await unloadSite(nether, SITE).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** The place as the run met it: laid once whole, then put back cell by cell. */
async function placeBack(): Promise<number[]> {
  const bot = arena.bot;
  await nether(`tp {bot} ${PARK.x} ${PARK.y} ${PARK.z} 0 0`);
  await eventually(() => String(bot.game?.dimension ?? "").includes("nether") && bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 30000);
  if (!laid) {
    await laySite(nether, SITE);
    laid = true;
    await sleep(2500);
  }
  await nether(`kill @e[type=!minecraft:player,${AREA}]`);
  return patchSite(nether, SITE, (p) => bot.blockAt(p), 3, 1500);
}

function worn(item: string, left?: number): string {
  if (left === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - left)}]`;
}

/** z21b's kit at 13973 s (its observe): the wear in uses left, cobblestone in hand, one free slot. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item, left] of [["head", "golden_helmet", 36], ["chest", "iron_chestplate", 180], ["legs", "iron_leggings", 165], ["feet", "iron_boots", 135]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 68)}`);
  const hotbar: Array<[string, number, number?]> = [["birch_door", 3], ["iron_pickaxe", 1, 38], ["crafting_table", 1], ["oak_planks", 10], ["iron_sword", 1, 29], ["cobblestone", 54], ["melon_slice", 40], ["cobblestone", 64], ["oak_boat", 1]];
  for (let i = 0; i < hotbar.length; i++) await arena.cmd(`item replace entity {bot} hotbar.${i} with ${worn(hotbar[i][0], hotbar[i][2])} ${hotbar[i][1]}`);
  const rest: Array<[string, number]> = [
    ["jungle_log", 41], ["ender_pearl", 16], ["ender_pearl", 7], ["gold_nugget", 25], ["coal", 19], ["cooked_mutton", 11], ["cooked_porkchop", 11], ["iron_ingot", 10], ["cooked_beef", 9],
    ["gravel", 5], ["arrow", 4], ["moss_block", 4], ["oak_log", 4], ["feather", 3], ["raw_iron", 3], ["shield", 1], ["shield", 1], ["brown_wool", 2], ["birch_boat", 1], ["bow", 1],
    ["flint_and_steel", 1], ["furnace", 1], ["iron_helmet", 1], ["stick", 1], ["stone_pickaxe", 1], ["water_bucket", 1]
  ];
  for (const [item, n] of rest) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket"), "the run's kit", 10000);
  bot.setQuickBarSlot(5);
  await readyShield(bot).catch(() => false);
}

async function healed(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000).catch(() => undefined);
  // The run's food 17: three hunger points off (saturation 0 first, then exhaustion).
  await arena.cmd("effect give {bot} minecraft:hunger 3 120 true");
  await eventually(() => bot.food <= 17, "food 17", 8000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
}

function creepy(e: Entity): boolean {
  const keys = (arena.bot.registry.entitiesByName as Record<string, { metadataKeys?: string[] } | undefined>).enderman?.metadataKeys;
  const i = keys ? keys.indexOf("creepy") : -1;
  return i >= 0 && (e.metadata as unknown[] | undefined)?.[i] === true;
}

/**
 * An enderman at `at`, made angry at the bot by a blow of 1 named the bot's (no teleport: a living attacker); `still` with its AI
 * off (it stands where summoned until `wake`).
 */
async function summonAngry(at: { x: number; y: number; z: number }, still = false): Promise<Entity> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "enderman").map((e) => e.id));
  const out = await nether(`summon minecraft:enderman ${at.x} ${at.y} ${at.z} {PersistenceRequired:1b,Tags:["${TAG}"]${still ? ",NoAI:1b" : ""}}`);
  if (!/Summoned/.test(out)) throw new Error(out);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === "enderman" && !before.has(e.id) && e.position && e.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 3)), "the enderman at the client", 10000);
  for (let i = 0; i < 4 && !creepy(bot.entities[found!.id] ?? found!); i++) {
    await nether(`damage @e[type=minecraft:enderman,tag=${TAG},limit=1] 1 minecraft:player_attack by ${bot.username}`);
    await eventually(() => !!bot.entities[found!.id] && creepy(bot.entities[found!.id]), "the enderman angry at the bot", 1500).catch(() => undefined);
  }
  return bot.entities[found!.id] ?? found!;
}

/** The still enderman's AI on: it comes and strikes. */
async function wake(): Promise<void> {
  await nether(`data merge entity @e[type=minecraft:enderman,tag=${TAG},limit=1] {NoAI:0b}`);
}

interface Measure {
  died: boolean;
  lowest: number;
  hits: number;
  hitsShieldUp: number;
  /** The health's drops (every hurt, whoever's: a damage_event can come without its cause). */
  hurts: number;
  /** The health lost in those drops (the natural regeneration between them not counted). */
  damage: number;
  blows: number;
  swings: number;
  killed: boolean;
  killedAtS: number | null;
  vineS: number;
  vineSneakS: number;
  groundSneakS: number;
  /** From the first reaction's start: in the plants off the ground, and so with sneak held; the fight's length to the kill. */
  fightVineS: number;
  fightVineSneakS: number;
  /** From the first reaction's start: the feet in a plant, on the ground or not. */
  fightPlantS: number;
  fightToKillS: number | null;
  reactions: string[];
}

/** One rep's watch from `t0`: every tick, the hurts both ways, the reactions; `stop` ends it. */
function watch(mobId: () => number | null, t0: number) {
  const bot = arena.bot;
  const ticks: string[] = [];
  const reactions: string[] = [];
  let lowest = bot.health;
  let hits = 0;
  let hitsShieldUp = 0;
  let hurts = 0;
  let damage = 0;
  let lastHealth = bot.health;
  let blows = 0;
  let swings = 0;
  let killedAt: number | null = null;
  let vineTicks = 0;
  let vineSneakTicks = 0;
  let groundSneakTicks = 0;
  let fightVineTicks = 0;
  let fightVineSneakTicks = 0;
  let fightPlantTicks = 0;
  let reactedAt: number | null = null;
  const deaths0 = deaths;
  const plants = new Set(CLIMB_PLANTS);
  const client = (bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void; removeListener(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  const onDamage = (p: Record<string, unknown>): void => {
    const id = mobId();
    if (p.entityId === bot.entity?.id && id !== null && Number(p.sourceCauseId ?? 0) - 1 === id) {
      hits += 1;
      if ((bot as unknown as { usingHeldItem?: boolean }).usingHeldItem) hitsShieldUp += 1;
      ticks.push(`${((Date.now() - t0) / 1000).toFixed(2)} HIT health ${bot.health.toFixed(1)} using ${(bot as unknown as { usingHeldItem?: boolean }).usingHeldItem}`);
    }
    if (id !== null && p.entityId === id) {
      blows += 1;
      ticks.push(`${((Date.now() - t0) / 1000).toFixed(2)} BLOW on the enderman`);
    }
  };
  client.on("damage_event", onDamage);
  const attack = bot.attack.bind(bot);
  bot.attack = ((target: Entity) => {
    if (target?.id === mobId()) swings += 1;
    ticks.push(`${((Date.now() - t0) / 1000).toFixed(2)} ATTACK ${target?.name} ${target?.id}`);
    return attack(target);
  }) as typeof bot.attack;
  const onStart = (d: { name: string; why?: string }): void => {
    reactedAt ??= Date.now();
    reactions.push(`${d.name} (${String(d.why ?? "").slice(0, 50)})`);
    ticks.push(`${((Date.now() - t0) / 1000).toFixed(2)} REACTION ${d.name}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    reactions.push(`${d.name} ended: ${String(d.outcome ?? "").slice(0, 110)}`);
    ticks.push(`${((Date.now() - t0) / 1000).toFixed(2)} END ${d.name}: ${d.outcome}`);
  };
  const onWord = (what: string) => (s: unknown): void => void ticks.push(`${((Date.now() - t0) / 1000).toFixed(2)} ${what} ${String(s).slice(0, 200)}`);
  const words: Array<[string, (s: unknown) => void]> = ["climb_hold", "step_held", "edge_hold", "lava_guard", "vine_fight"].map((w) => [w, onWord(w)]);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  for (const [w, f] of words) bot.on(w as never, f as never);
  const onTick = (): void => {
    const e = bot.entity as (typeof bot.entity & { isInWater?: boolean }) | undefined;
    if (!e?.position) return;
    lowest = Math.min(lowest, bot.health);
    if (bot.health < lastHealth - 0.01) {
      hurts += 1;
      damage += lastHealth - bot.health;
    }
    lastHealth = bot.health;
    const id = mobId();
    const mob = id !== null ? bot.entities[id] : undefined;
    if (id !== null && killedAt === null && (!mob || mob.isValid === false || (mob.metadata as unknown[] | undefined)?.[9] === 0)) killedAt = Date.now();
    const feet = bot.blockAt(e.position.floored())?.name ?? "?";
    const inPlant = plants.has(feet);
    const c = bot.controlState;
    if (inPlant && !e.onGround) {
      vineTicks += 1;
      if (c.sneak) vineSneakTicks += 1;
      if (reactedAt !== null) {
        fightVineTicks += 1;
        if (c.sneak) fightVineSneakTicks += 1;
      }
    }
    if (e.onGround && c.sneak) groundSneakTicks += 1;
    if (inPlant && reactedAt !== null) fightPlantTicks += 1;
    const keys = (["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const).filter((k) => c[k]).map((k) => (k === "sneak" ? "c" : k === "sprint" ? "s" : k[0])).join("") || "-";
    ticks.push(`${((Date.now() - t0) / 1000).toFixed(2)} ${r2(e.position.x)},${r2(e.position.y)},${r2(e.position.z)} ${e.onGround ? "g" : "a"} ${keys} ${feet} use=${(bot as unknown as { usingHeldItem?: boolean }).usingHeldItem ? 1 : 0} held=${bot.heldItem?.name ?? "-"} yaw=${Math.round((e.yaw * 180) / Math.PI)} pitch=${Math.round((e.pitch * 180) / Math.PI)} hp=${bot.health.toFixed(1)}${mob?.position ? ` mob=${r2(mob.position.x)},${r2(mob.position.y)},${r2(mob.position.z)} d=${r2(mob.position.distanceTo(e.position))}` : ""}`);
  };
  bot.on("physicsTick", onTick);
  return {
    note: (s: string): void => void ticks.push(`${((Date.now() - t0) / 1000).toFixed(2)} ${s}`),
    stop(): Measure & { ticks: string[] } {
      bot.removeListener("physicsTick", onTick);
      client.removeListener("damage_event", onDamage);
      bot.attack = attack as typeof bot.attack;
      bot.removeListener("reaction_start" as never, onStart as never);
      bot.removeListener("reaction_end" as never, onEnd as never);
      for (const [w, f] of words) bot.removeListener(w as never, f as never);
      return {
        died: deaths > deaths0,
        lowest: r1(lowest),
        hits,
        hitsShieldUp,
        hurts,
        damage: r1(damage),
        blows,
        swings,
        killed: killedAt !== null,
        killedAtS: killedAt !== null ? r1((killedAt - t0) / 1000) : null,
        vineS: r1(vineTicks / 20),
        vineSneakS: r1(vineSneakTicks / 20),
        groundSneakS: r1(groundSneakTicks / 20),
        fightVineS: r1(fightVineTicks / 20),
        fightVineSneakS: r1(fightVineSneakTicks / 20),
        fightPlantS: r1(fightPlantTicks / 20),
        fightToKillS: killedAt !== null && reactedAt !== null ? r1((killedAt - reactedAt) / 1000) : null,
        reactions,
        ticks
      };
    }
  };
}

function report(name: string, rep: number, m: Measure & { ticks: string[] }, extra: Record<string, unknown>): void {
  const { ticks, ...data } = m;
  console.log(`MEASURE ${TAG} ${ARM} ${name} ${rep} ${JSON.stringify({ ...data, ...extra })}`);
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, `${TAG}-${ARM}-${name}-${rep}.txt`), ticks.join("\n"));
  }
}

/** Waits for the case's end: its time, the bot's death, or 2 s after the enderman's death. */
async function caseEnd(m: { killedAt: () => boolean }, t0: number): Promise<void> {
  const deaths0 = deaths;
  let killedSince: number | null = null;
  while (Date.now() - t0 < CASE_MS && deaths === deaths0) {
    if (m.killedAt()) killedSince ??= Date.now();
    if (killedSince !== null && Date.now() - killedSince > 2000) break;
    await sleep(100);
  }
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`21d walk ${rep}: the run's walk down the twisting vines, an angry enderman on the step below as the feet pass 48.6: out of the vines, the fight`, { skip: !ONLY.includes("walk"), timeout: 300_000 }, async () => {
    const bot = arena.bot;
    await quiet();
    applyArm();
    setPerception(bot, VANILLA);
    const patched = await placeBack();
    await nether(`tp {bot} ${RIM.x} ${RIM.y} ${RIM.z} 0 0`);
    await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - RIM.x) < 0.05 && Math.abs(bot.entity.position.z - RIM.z) < 0.05, "on the rim", 10000);
    await runKit();
    await healed();
    for (const e of Object.values(bot.entities)) if (e !== bot.entity && e.name === "enderman") delete bot.entities[e.id];
    // The enderman on its step before the walk, angry at the bot and still (the run's had been angered by the hunt's stare 20 s
    // before, and stood below as the bot came down).
    const mob = await summonAngry(STEP, true);
    await sleep(500);
    const t0 = Date.now();
    const w = watch(() => mob.id, t0);
    let reacted = false;
    const onReaction = (): void => {
      reacted = true;
    };
    bot.on("reaction_start" as never, onReaction as never);
    arena.body.reflexes.start();
    const program = arena.body.runProgram(`const r = await mc.goTo({ x: ${GOAL.x}, y: ${GOAL.y}, z: ${GOAL.z} }, { range: 0, timeoutMs: 30000 });
return { position: r.position };`, { timeoutMs: 40000 });
    let walkEnded = false;
    void program.then(() => {
      walkEnded = true;
    });
    // The run's defend began with the feet at 47.8 in the column, the enderman 2.5 off: here the still one on its step is within
    // the defend's 3.5 from about there; its AI on once a reaction begins (or the walk ends).
    while (!reacted && !walkEnded && Date.now() - t0 < 20000) await sleep(10);
    const at = bot.entity.position.clone();
    const where = `${r2(at.x)},${r2(at.y)},${r2(at.z)} in ${bot.blockAt(at.floored())?.name}`;
    const how = reacted || walkEnded ? "a reaction cut the walk" : "no reaction in 20 s";
    w.note(`WAKE with the feet at ${where} (${how})`);
    bot.removeListener("reaction_start" as never, onReaction as never);
    await wake();
    const woke = Date.now();
    await caseEnd({ killedAt: () => !bot.entities[mob.id] }, woke);
    const m = w.stop();
    const result = await Promise.race([program, sleep(3000).then(() => null)]);
    await quiet();
    report("walk", rep, m, { woke: where, how, program: result ? `${result.status}${result.error ? `: ${JSON.stringify(result.error).slice(0, 100)}` : ""}` : "running", patched });
    if (m.died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
    await nether(`kill @e[type=minecraft:enderman,tag=${TAG}]`).catch(() => undefined);
  });

  test(`21d ground ${rep}: on the floor beside the columns where the run's landed, an angry enderman at hand: the fight`, { skip: !ONLY.includes("ground"), timeout: 300_000 }, async () => {
    const bot = arena.bot;
    await quiet();
    applyArm();
    setPerception(bot, VANILLA);
    const patched = await placeBack();
    await nether(`tp {bot} ${FLOOR.x} ${FLOOR.y} ${FLOOR.z} 90 0`);
    await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - FLOOR.x) < 0.05 && Math.abs(bot.entity.position.z - FLOOR.z) < 0.05, "on the floor", 10000);
    await runKit();
    await healed();
    for (const e of Object.values(bot.entities)) if (e !== bot.entity && e.name === "enderman") delete bot.entities[e.id];
    arena.body.reflexes.start();
    let mob: Entity | null = null;
    const t0 = Date.now();
    const w = watch(() => mob?.id ?? null, t0);
    mob = await summonAngry(FLOOR_MOB);
    await caseEnd({ killedAt: () => !mob || !bot.entities[mob.id] }, t0);
    const m = w.stop();
    await quiet();
    report("ground", rep, m, { patched });
    if (m.died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
    await nether(`kill @e[type=minecraft:enderman,tag=${TAG}]`).catch(() => undefined);
  });

  test(`21d foot ${rep}: standing in the column's foot on the floor, an angry enderman at hand: out of the plants, the fight`, { skip: !ONLY.includes("foot"), timeout: 300_000 }, async () => {
    const bot = arena.bot;
    await quiet();
    applyArm();
    setPerception(bot, VANILLA);
    const patched = await placeBack();
    await nether(`tp {bot} ${FOOT.x} ${FOOT.y} ${FOOT.z} -90 0`);
    await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - FOOT.x) < 0.05 && Math.abs(bot.entity.position.z - FOOT.z) < 0.05, "in the foot", 10000);
    await runKit();
    await healed();
    for (const e of Object.values(bot.entities)) if (e !== bot.entity && e.name === "enderman") delete bot.entities[e.id];
    const feet = bot.blockAt(bot.entity.position.floored())?.name;
    arena.body.reflexes.start();
    let mob: Entity | null = null;
    const t0 = Date.now();
    const w = watch(() => mob?.id ?? null, t0);
    mob = await summonAngry(FLOOR_MOB);
    await caseEnd({ killedAt: () => !mob || !bot.entities[mob.id] }, t0);
    const m = w.stop();
    const end = bot.blockAt(bot.entity.position.floored())?.name;
    await quiet();
    report("foot", rep, m, { feet, end, patched });
    if (m.died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
    await nether(`kill @e[type=minecraft:enderman,tag=${TAG}]`).catch(() => undefined);
  });
}
