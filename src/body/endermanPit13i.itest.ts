// Round 13i on the server: two angry endermen that do not come, the bot in full gear, mc.pearlHunt (z11z-s3, line c3278ab,
// server 3, 166 to 174 min at (-2219, 64, 609) by a warped forest: the two 9 to 10 and 12 to 13 off, one of them in a pit 7
// below for minutes; the hunt's fight at the one in view "stopped: another enderman angry 13 blocks away" again and again,
// then "held: 2 angry endermen known about: no walk on" until the standstill watch cut it every 30 s; mc.attack stood 30 s;
// the goTo refused its lava bridge with an angry one near. 8 minutes, no blow struck, the bot still.)
//
// The same file runs on the line and the fix. The place: 10u's box in the Nether's sky (warped nylium over netherrack, barrier
// walls, the biome warped forest), the bot in its middle facing north, z11z-s3's kit (a golden helmet, iron chestplate,
// leggings and boots, the shield, an iron sword, stone pickaxes, 6 pearls), health and food 20, vanilla perception, easy,
// natural spawning off. Two endermen, A 10 off north-east, B 12 off north-west, summoned still, their movement speed held at 0
// (they do not come: in the run 25016 stood 9 to 10 off in a hollow 7 below for minutes, angry, in view; the other 12 to 13
// off, heard), let go, then made angry at the bot by a blow of 1 named the bot's: in plain sight both ways, so they stay angry
// and known. (The place was tried first: in pits one wide and two deep they jumped out in a second; three deep their heads
// were out of sight and the line's hunt fought each alone; in cages of bars they lost sight of the bot and calmed in 20 s; on
// pillars in a chasm they walked off the edge, the fall's hurt teleported them, and they came.)
// Cases (ENDER13I, default "still,gap4"):
//  - "still": on the open floor: the bot can walk to them and strike; one struck strikes back.
//  - "gap4": each on a pillar three wide in a chasm four wide dug round it to the box's floor: neither reaches the other.
// The model's rhythm from the run: mc.pearlHunt with the standstill watch on (the brain loop's), 2 s after each end, again.
// ENDER13I_REPS (default 1), ENDER13I_MS a rep's time (default 90 s), ENDER13I_LOG a tick log.
// One MEASURE line a rep: alive, killed of 2, the most moved from the start, the longest stretch within 1 block of one spot,
// the standstill cuts, the reactions, the hunt's lines (distinct).
// Run: npx tsx tools/coordinator/lockrun.ts 5 "13i pit" --limit 30 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/endermanPit13i.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { resetEndermanWatch } from "./endermen";
import { forgetSearch } from "./fortressSearch";
import { forgetPearlHunt } from "./pearlHunt";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import { resetWarpedForest } from "./warpedForest";

const ONLY = (process.env.ENDER13I ?? "still,gap4").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.ENDER13I_REPS ?? 1));
const CASE_MS = Number(process.env.ENDER13I_MS ?? 90_000);
const LOG = process.env.ENDER13I_LOG ?? "";
const TAG = "e13i";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;

// 10u's box in the Nether's sky.
const S = { x: 5200, y: 150, z: -5200 };
const BOX = { x0: S.x - 22, x1: S.x + 40, y0: S.y - 6, y1: S.y + 10, z0: S.z - 16, z1: S.z + 16 };
const BOX_SEL = `x=${BOX.x0},y=${BOX.y0},z=${BOX.z0},dx=${BOX.x1 - BOX.x0},dy=${BOX.y1 - BOX.y0 + 20},dz=${BOX.z1 - BOX.z0}`;
/** The pillars (the enderman stands on the floor's top there). */
const PITS = [
  { name: "A", x: S.x + 6, z: S.z - 8 },
  { name: "B", x: S.x - 8, z: S.z - 9 }
];

before(async () => {
  arena = await openArena("Ender13i");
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
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`).catch(() => undefined);
  await nether(`forceload remove ${BOX.x0} ${BOX.z0} ${BOX.x1} ${BOX.z1}`).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function buildBox(gap: number): Promise<void> {
  const { x0, x1, y0, y1, z0, z1 } = BOX;
  const fillN = (a: P, b: P, block: string): Promise<void> => fillIn("the_nether", a, b, `minecraft:${block}`);
  await nether(`forceload add ${x0} ${z0} ${x1} ${z1}`);
  for (let y = y0; y <= y1; y++) {
    await fillN({ x: x0, y, z: z0 }, { x: x1, y, z: z1 }, "barrier");
    if (y === y0 || y === y1) continue;
    const inner = y < S.y - 1 ? "netherrack" : y === S.y - 1 ? "warped_nylium" : "air";
    await fillN({ x: x0 + 1, y, z: z0 + 1 }, { x: x1 - 1, y, z: z1 - 1 }, inner);
  }
  for (const p of PITS) {
    // The chasm round the pillar, down to the box's barrier floor, `gap` wide.
    // The pillar three wide in the chasm (on one wide the anger's blow pushed them off).
    if (gap === 0) continue;
    await nether(`fill ${p.x - 1 - gap} ${BOX.y0 + 1} ${p.z - 1 - gap} ${p.x + 1 + gap} ${S.y - 1} ${p.z + 1 + gap} minecraft:air`);
    await nether(`fill ${p.x - 1} ${BOX.y0 + 1} ${p.z - 1} ${p.x + 1} ${S.y - 2} ${p.z + 1} minecraft:netherrack`);
    await nether(`fill ${p.x - 1} ${S.y - 1} ${p.z - 1} ${p.x + 1} ${S.y - 1} ${p.z + 1} minecraft:warped_nylium`);
  }
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`);
  await nether(`fillbiome ${x0} ${y0} ${z0} ${x1} ${y1} ${z1} minecraft:warped_forest`);
}

/** The cells at Chebyshev distance r round (0, 0). */
function ring(r: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) if (Math.max(Math.abs(dx), Math.abs(dz)) === r) out.push([dx, dz]);
  return out;
}

function worn(item: string, left?: number): string {
  if (left === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
}

/** z11z-s3's kit at 10050 s (the run's state, hotbar and equipment lines). */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 0.78], ["chest", "iron_chestplate", 0.83], ["legs", "iron_leggings", 0.82], ["feet", "iron_boots", 0.79]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 0.76)}`);
  const hotbar: Array<[string, number, number | undefined]> = [["netherrack", 4, undefined], ["iron_sword", 1, 0.84], ["crafting_table", 1, undefined], ["stone_pickaxe", 1, 0.56], ["cooked_beef", 13, undefined], ["cobbled_deepslate", 11, undefined], ["cooked_porkchop", 11, undefined], ["water_bucket", 1, undefined], ["tuff", 11, undefined]];
  for (let i = 0; i < hotbar.length; i++) {
    const [item, n, left] = hotbar[i];
    await arena.cmd(`item replace entity {bot} hotbar.${i} with ${worn(item, left)} ${n}`);
  }
  for (const [item, n] of [["netherrack", 64], ["shield", 1], ["stone_pickaxe", 1], ["ender_pearl", 6], ["oak_boat", 1], ["oak_log", 3], ["iron_helmet", 1], ["bow", 1], ["arrow", 8], ["raw_iron", 41], ["raw_gold", 12], ["birch_door", 3], ["stick", 3]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && pearlsOf(bot) === 6 && bot.inventory.items().some((i) => i.name === "stick"), "the run's kit", 10000);
  bot.setQuickBarSlot(1);
  await readyShield(bot).catch(() => false);
}

const pearlsOf = (bot: Bot): number => bot.inventory.items().filter((i) => i.name === "ender_pearl").reduce((n, i) => n + i.count, 0);

async function summonEnderman(p: P, name: string, extra = ""): Promise<Entity> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "enderman").map((e) => e.id));
  const out = await nether(`summon minecraft:enderman ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"]${extra ? `,${extra}` : ""}}`);
  assert.match(out, /Summoned/, out);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === "enderman" && !before.has(e.id) && e.position && e.position.distanceTo(new Vec3(p.x, p.y, p.z)) < 4)), `enderman ${name} at the client`, 10000);
  return found!;
}

function creepy(bot: Bot, e: Entity): boolean {
  const keys = (bot.registry.entitiesByName as Record<string, { metadataKeys?: string[] } | undefined>).enderman?.metadataKeys;
  const i = keys ? keys.indexOf("creepy") : -1;
  return i >= 0 && (e.metadata as unknown[] | undefined)?.[i] === true;
}

async function anger(name: string, e: Entity, waitMs = 3000): Promise<boolean> {
  const bot = arena.bot;
  for (let i = 0; i < 4; i++) {
    await nether(`damage @e[type=minecraft:enderman,tag=${TAG}${name},limit=1] 1 minecraft:player_attack by ${bot.username}`);
    try {
      await eventually(() => !!bot.entities[e.id] && creepy(bot, bot.entities[e.id]), `${name} angry at the bot`, waitMs);
      return true;
    } catch {
      // again
    }
  }
  return false;
}

interface Outcome {
  died: boolean;
  by: string;
  lowest: number;
  killed: number;
  moved: number;
  longestStill: number;
  standstills: number;
  reactions: Record<string, number>;
  lines: string[];
  ended: string[];
  seconds: number;
}

async function runCase(name: string, rep: number): Promise<Outcome> {
  const bot = arena.bot;
  const gap = name === "gap4" ? 4 : 0;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  forgetPearlHunt(bot);
  forgetSearch(bot);
  resetWarpedForest(bot);
  resetEndermanWatch(bot);
  await nether(`forceload add ${BOX.x0} ${BOX.z0} ${BOX.x1} ${BOX.z1}`);
  await nether(`tp {bot} ${S.x + 0.5} ${S.y + 30} ${S.z + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether"), "in the Nether", 20000);
  await buildBox(gap);
  await runKit();
  const start = new Vec3(S.x + 0.5, S.y, S.z + 0.5);
  await nether(`tp {bot} ${start.x} ${start.y} ${start.z} 180 0`);
  await eventually(() => bot.entity.position.distanceTo(start) < 0.6 && bot.entity.onGround, "the bot in its place", 20000);
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20, "full health", 8000);
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && e.name === "enderman") delete bot.entities[e.id];
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const reactions: Record<string, number> = {};
  const ended: string[] = [];
  const lines: string[] = [];
  const seenLines = new Set<string>();
  let standstills = 0;
  let lowest = bot.health;
  let by = "";
  const deathsBefore = deaths;
  let over = false;
  const onStart = (d: { name: string; why: string }): void => {
    reactions[d.name] = (reactions[d.name] ?? 0) + 1;
    log(`${sec().toFixed(2)} START ${d.name}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    ended.push(`${sec().toFixed(1)} ${d.name}: ${String(d.outcome ?? "").slice(0, 160)}`);
    log(`${sec().toFixed(2)} END ${d.name}: ${String(d.outcome ?? "")}`);
  };
  const onLine = (line: string): void => {
    const kind = line.replace(/^\d+ s: /, "").replace(/[0-9.]+/g, "N");
    if (!seenLines.has(kind) && lines.length < 40) {
      seenLines.add(kind);
      lines.push(`${sec().toFixed(1)} ${line.slice(0, 170)}`);
    }
    log(`${sec().toFixed(2)} HUNT ${line}`);
  };
  const onStandstill = (): void => {
    standstills += 1;
    log(`${sec().toFixed(2)} STANDSTILL`);
  };
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|doomed|hit the ground|blown|burn|lava|withered/.test(text)) by = text;
  };
  let ticks = 0;
  const onTick = (): void => {
    ticks += 1;
    if (!logFile || ticks % 10 !== 0 || !bot.entity?.position) return;
    const en = Object.values(bot.entities).filter((e) => e.name === "enderman" && e.position).map((s) => `${s.id}${creepy(bot, s) ? "!" : ""}@${fmt(s.position)}/${r1(s.position.distanceTo(bot.entity.position))}`).join(" ");
    log(`${sec().toFixed(2)} T ${fmt(bot.entity.position)} ${bot.usingHeldItem ? "USE" : ""} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} h ${r1(bot.health)} | ${en}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("pearl_hunt" as never, onLine as never);
  bot.on("standstill" as never, onStandstill as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  log(`==== ${name} rep ${rep} at ${fmt(bot.entity.position)}`);
  const ents = new Map<string, Entity>();
  for (const p of PITS) ents.set(p.name, await summonEnderman({ x: p.x + 0.5, y: S.y, z: p.z + 0.5 }, p.name, "NoAI:1b"));
  // They do not come: their movement speed's base -1 (anger adds 0.15 to it: at 0 they still crept up at a block a second;
  // the value is held at 0 then). The goals run: they turn to the bot and strike one within reach.
  for (const p of PITS) log(`${p.name} speed ${await nether(`attribute @e[type=minecraft:enderman,tag=${TAG}${p.name},limit=1] minecraft:movement_speed base set -1`)}`);
  for (const p of PITS) await nether(`data merge entity @e[type=minecraft:enderman,tag=${TAG}${p.name},limit=1] {NoAI:0b}`);
  await sleep(500);
  for (const p of PITS) log(`${sec().toFixed(2)} ${p.name} angry by a blow ${await anger(p.name, ents.get(p.name)!, 1000)}`);
  await sleep(1500);
  arena.body.reflexes.start();
  log(`${sec().toFixed(2)} the start`);
  const model = (async (): Promise<void> => {
    while (!over && deaths === deathsBefore) {
      const r = await arena.body.runProgram(`return await mc.pearlHunt({ pearls: 12, minutes: 8 });`, { timeoutMs: 600_000, standstill: true }).catch((error: unknown) => ({ status: "error", error: { code: "x", message: String(error) } }));
      log(`${sec().toFixed(2)} PROGRAM pearlHunt: ${(r as { status: string }).status} ${JSON.stringify((r as { error?: unknown }).error ?? "").slice(0, 200)}`);
      if (over || deaths !== deathsBefore) break;
      await sleep(2000);
    }
  })();
  let moved = 0;
  let stillFrom = start.clone();
  let stillSince = Date.now();
  let longestStill = 0;
  try {
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore) {
      const p = bot.entity.position;
      moved = Math.max(moved, Math.hypot(p.x - start.x, p.z - start.z));
      if (p.distanceTo(stillFrom) > 1) {
        stillFrom = p.clone();
        stillSince = Date.now();
      }
      longestStill = Math.max(longestStill, (Date.now() - stillSince) / 1000);
      const alive = PITS.filter((q) => {
        const e = bot.entities[ents.get(q.name)!.id];
        return e && e.isValid !== false;
      });
      if (alive.length === 0) {
        await sleep(3000);
        break;
      }
      await sleep(200);
    }
  } finally {
    over = true;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("pearl_hunt" as never, onLine as never);
    bot.removeListener("standstill" as never, onStandstill as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot.removeListener("physicsTick", onTick);
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  let killed = 0;
  for (const p of PITS) if (!/passed/i.test(await nether(`execute if entity @e[type=minecraft:enderman,tag=${TAG}${p.name}]`).catch(() => "passed"))) killed += 1;
  let modelDone = false;
  void model.finally(() => {
    modelDone = true;
  });
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  for (let i = 0; i < 40 && !modelDone; i++) {
    arena.body.interrupt("the test's watch is over");
    await sleep(250);
  }
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return { died, by, lowest: died ? 0 : r1(lowest), killed, moved: r1(moved), longestStill: r1(longestStill), standstills, reactions, lines, ended, seconds: r1(seconds) };
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const name of ["still", "gap4"]) {
    if (!ONLY.includes(name)) continue;
    test(`13i ${name} rep ${rep}: two angry endermen that do not come, full gear, mc.pearlHunt`, { timeout: CASE_MS + 240_000 }, async () => {
      const o = await runCase(name, rep);
      const r = Object.entries(o.reactions).map(([k, v]) => `${k} ${v}`).join(", ") || "none";
      const out = [
        `MEASURE ${name} rep ${rep}: ${o.died ? `DIED (${o.by})` : "alive"}, lowest ${o.lowest}, killed ${o.killed} of 2, moved ${o.moved}, longest still ${o.longestStill} s, standstill cuts ${o.standstills}, reactions ${r}, ${o.seconds} s`,
        `  hunt: ${o.lines.join(" | ")}`,
        `  ended: ${o.ended.join(" | ")}`
      ];
      for (const l of out) {
        console.log(l);
        log(l);
      }
    });
  }
}
