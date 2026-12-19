// Round 13t on the server: z13c-s3's death (snap-df303ec1, server 3, 89.9 min, "slain by Enderman" at (1407, 69, 147) in a
// warped forest; a golden helmet, iron chestplate, leggings and boots, the shield, a stone sword: not full gear). Three angry
// endermen 12 off on the slope west of the bot did not come; 10u's hold, capped by 13i at 15 s, left them, and the walk on went
// "to a forest seen before ... 31 blocks west" straight through them: at them in 6 s, the defend cut for the group, the flight
// on foot with the shield down, 8 blows in 8 s, dead.
//
// The same file runs on the line and the fix. The place: the fixture 13t-z13c-s3-forest (read from the death world's copy),
// laid in place; the bot at (1427.5, 67, 162.5), 2 from where it stood from 5346 to 5381 s (there the three are out of its
// sight behind the slope's brow: no hold), the forest judged first from (1429.5, 68, 164.5) as the run's hunt had judged it
// (at the run's own cell 95 of the forest's blocks are in sight: a patch);
// z13c-s3's kit (section 1 of the record), health and food 20, vanilla perception, easy, natural spawning off. Three endermen
// 12 west on the slope (the run's hold: "the nearest 12 off"), on the way west, summoned still, their movement speed held at 0
// (base -1: anger adds 0.15; they did not come in the run either, 35 s), let go, made angry at the bot by a blow of 1 named the
// bot's; once the bot comes within RELEASE_AT of one (or one teleports to it), all three at their own speed again (base 0.3:
// in the run, from the walk's meeting at 5387 s, they struck 8 times in 8 s as the bot fled 14 blocks on foot). The
// model's call as the run's, its forest given where the bot stands: mc.pearlHunt({forest, pearls: 14, minutes: 8}) with the
// standstill watch on, again 2 s after each end. The hunt's memory as the run had it at 5381 s (pearlHunt's seedPearlHunt, a
// test seam put into the line's copy too): the 28 stands its walks on went to on this visit (the trace's lines from 4575 s),
// the forest reached, and the 11 forests its eyes saw (warped_seen, restoreWarped). With them no stand is left near, and the
// line's walk on goes, as the run's, "to a forest seen before at (1395, 81, 157)" across the three. The fixture is the run's
// world over x 1386 to 1484, y 50 to 118, z 56 to 190: the ways west, east and north to the forests seen.
// LEFT13T_REPS (default 1), LEFT13T_MS a rep's time (default 150 s: past the fix's first nook and its next stall), LEFT13T_LOG
// a tick log.
// One MEASURE line a rep: alive, the lowest health, the hits taken (health drops of 1 or more), the nearest the bot came to
// one of the three after the hold left them, moved, the longest still, the reactions, the hunt's lines (distinct).
// Run: npx tsx tools/coordinator/lockrun.ts 8 "13t left" --limit 30 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/leftGroup13t.itest.ts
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
import { forgetPearlHunt, seedPearlHunt } from "./pearlHunt";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { judgeForestHere, resetWarpedForest, restoreWarped } from "./warpedForest";

const REPS = Math.max(1, Number(process.env.LEFT13T_REPS ?? 1));
const CASE_MS = Number(process.env.LEFT13T_MS ?? 150_000);
const LOG = process.env.LEFT13T_LOG ?? "";
const SITE = "13t-z13c-s3-forest";
const TAG = "e13t";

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

/**
 * The bot 2 from where it stood from 5346 to 5381 s, the three in its sight over the slope's brow (from the run's own cell they
 * are not, after the blow's push: no hold); the forest judged first from JUDGE_AT (there the judgement reads 320 or more of
 * the forest's blocks: a forest, as the run's hunt had judged it at 5322 s; at the run's own cell 95, a patch it would walk
 * away from). The three 13 to 14 west on the slope once pushed by the blow (the run's hold: "the nearest 12 off"), on the
 * way west (where the run's walk met them, 5387 s), within 16 (beyond it an angry one teleports toward its target).
 */
const START = { x: 1427.5, y: 67, z: 162.5 };
const JUDGE_AT = { x: 1429.5, y: 68, z: 164.5 };
const FOREST = { x: 1427, y: 66, z: 162 };
const ENDERMEN = [
  { name: "A", at: { x: 1416.5, y: 71, z: 163.5 } },
  { name: "B", at: { x: 1416.5, y: 71, z: 165.5 } },
  { name: "C", at: { x: 1415.5, y: 71, z: 161.5 } }
];

/** The stands z13c-s3's walks on went to on this visit, 4575 to 5362 s (the trace's "not walked yet" and "seen before" lines). */
const RUN_STANDS: P[] = [
  [1446, 86, 99], [1416, 88, 124], [1372, 84, 95], [1411, 85, 77], [1367, 89, 123], [1400, 89, 103], [1423, 84, 93],
  [1390, 81, 88], [1433, 85, 114], [1408, 82, 90], [1391, 81, 134], [1413, 90, 180], [1428, 85, 65], [1430, 86, 81],
  [1373, 83, 80], [1343, 93, 108], [1340, 94, 92], [1358, 95, 108], [1331, 96, 101], [1382, 81, 102], [1406, 82, 140],
  [1438, 70, 141], [1408, 72, 160], [1424, 65, 145], [1438, 66, 167], [1446, 64, 153], [1427, 56, 133], [1444, 83, 178]
].map(([x, y, z]) => ({ x, y, z }));
/** The forests z13c-s3's eyes saw on this visit (its warped_seen: when in s, where, the block, where from). */
const RUN_SEEN: Array<[number, P, string, P]> = (
  [
    [4455, [1443, 60, 67], "warped_wart_block", [1507, 54, 29]],
    [4500, [1423, 58, 54], "warped_wart_block", [1471, 43, 55]],
    [4626, [1430, 83, 109], "warped_nylium", [1429, 83, 109]],
    [4677, [1414, 82, 85], "warped_nylium", [1414, 83, 84]],
    [4925, [1413, 84, 127], "warped_nylium", [1412, 84, 126]],
    [4985, [1395, 80, 157], "warped_nylium", [1394, 81, 157]],
    [5061, [1381, 82, 82], "warped_nylium", [1382, 82, 81]],
    [5069, [1357, 86, 93], "warped_nylium", [1356, 87, 93]],
    [5146, [1332, 95, 103], "warped_nylium", [1333, 96, 102]],
    [5218, [1381, 68, 112], "warped_nylium", [1380, 69, 111]],
    [5322, [1420, 68, 158], "warped_nylium", [1421, 67, 156]]
  ] as Array<[number, number[], string, number[]]>
).map(([t, a, b, f]) => [t, { x: a[0], y: a[1], z: a[2] }, b, { x: f[0], y: f[1], z: f[2] }]);
const RUN_NOW = 5381;
/** Within this of one of them after the left, the three go at their own speed (the run's: they came at the bot once it was at them). */
const RELEASE_AT = 5;

before(async () => {
  arena = await openArena("Ender13t");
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
  await clearSite().catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob and item of the site and round it. */
async function clearSite(): Promise<void> {
  const K = readSite(SITE).kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 24},y=${K.y0 - 16},z=${K.z0 - 24},dx=${K.x1 - K.x0 + 48},dy=${K.y1 - K.y0 + 32},dz=${K.z1 - K.z0 + 48}]`).catch(() => undefined);
}

/** A block's state as dumpSite.ts writes it. */
function stateString(b: { name: string; getProperties?: () => Record<string, unknown> } | null): string | null {
  if (!b) return null;
  const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
    .map(([k, v]) => `${k}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}
const liquidOf = (s: string): string | null => (/^minecraft:(lava|water)/.test(s) ? s.replace(/\[.*$/, "") : null);

/** The fixture's cells the world (the client's view) holds otherwise, set (solids and air first, liquids last): 10p's layDiff. */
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
        const want = site.palette[i];
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the site is not loaded at the client at ${x},${y},${z}`);
        const same = liquidOf(want) ? liquidOf(want) === liquidOf(have) : want === have || (want === "minecraft:air" && have === "minecraft:cave_air");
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
  for (const cmd of [...solids, ...liquids]) await nether(cmd);
  return cells;
}

/** The site laid in place (the bot waiting on the Nether's roof over it meanwhile, its chunks at the client). */
async function laySite(): Promise<void> {
  const bot = arena.bot;
  const site: SiteFixture = readSite(SITE);
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 120 4 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await sleep(1000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the site at the client", 30000);
  const t = Date.now();
  const passes: number[] = [];
  for (let pass = 0; pass < 4; pass++) {
    const n = await layDiff(site);
    passes.push(n);
    if (n === 0) break;
    await sleep(2000);
  }
  log(`laid in ${((Date.now() - t) / 1000).toFixed(1)} s (passes ${passes.join(", ")})`);
  if (passes[passes.length - 1] > 50) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  await clearSite();
}

function worn(item: string, left?: number): string {
  if (left === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
}

/** z13c-s3's kit at 5300 s (the run's state, hotbar and equipment lines): a stone sword in the hand, the shield in the off hand. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 0.66], ["chest", "iron_chestplate", 0.85], ["legs", "iron_leggings", 0.84], ["feet", "iron_boots", 0.81]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 0.38)}`);
  const hotbar: Array<[string, number, number | undefined]> = [["stone_pickaxe", 1, 0.08], ["crafting_table", 1, undefined], ["ender_pearl", 5, undefined], ["oak_boat", 1, undefined], ["melon_slice", 43, undefined], ["stone_sword", 1, 0.94], ["cooked_mutton", 11, undefined], ["stone_sword", 1, 0.14], ["stone_pickaxe", 1, 0.37]];
  for (let i = 0; i < hotbar.length; i++) {
    const [item, n, left] = hotbar[i];
    await arena.cmd(`item replace entity {bot} hotbar.${i} with ${worn(item, left)} ${n}`);
  }
  for (const [item, n] of [["shield", 3], ["stone_pickaxe", 1], ["netherrack", 64], ["netherrack", 18], ["cobblestone", 38], ["oak_boat", 1], ["oak_planks", 12], ["jungle_door", 3], ["gravel", 16], ["cooked_beef", 7], ["cooked_porkchop", 2], ["coal", 14], ["water_bucket", 1], ["flint_and_steel", 1], ["iron_helmet", 1], ["furnace", 1], ["gold_ingot", 2], ["gold_nugget", 4], ["brown_bed", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && pearlsOf(bot) === 5 && bot.inventory.items().some((i) => i.name === "brown_bed"), "the run's kit", 10000);
  bot.setQuickBarSlot(5);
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
  hits: number;
  leftAt: number;
  nearestAfter: number;
  releasedAt: number;
  way: string;
  reactions: Record<string, number>;
  lines: string[];
  ended: string[];
  seconds: number;
}

async function runCase(name: string, rep: number): Promise<Outcome> {
  const bot = arena.bot;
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
  await laySite();
  await runKit();
  const start = new Vec3(START.x, START.y, START.z);
  // The run's memory at 5381 s: the forests seen (as old as they were then), the forest judged from JUDGE_AT, then the bot in
  // its place, facing west toward them (as the run's hold had them in view), with the stands walked to and the forest reached.
  const kept = restoreWarped(bot, RUN_SEEN.map(([t, at, block, from]) => ({ at, block, from, seenAt: Date.now() - (RUN_NOW - t) * 1000 })));
  const judgeAt = new Vec3(JUDGE_AT.x, JUDGE_AT.y, JUDGE_AT.z);
  await nether(`tp {bot} ${judgeAt.x} ${judgeAt.y} ${judgeAt.z} 90 0`);
  await eventually(() => bot.entity.position.distanceTo(judgeAt) < 0.6 && bot.entity.onGround, "the bot where the forest is judged", 20000);
  await sleep(1000);
  const judged = judgeForestHere(bot);
  await nether(`tp {bot} ${start.x} ${start.y} ${start.z} 90 0`);
  await eventually(() => bot.entity.position.distanceTo(start) < 0.6 && bot.entity.onGround, "the bot in its place", 20000);
  seedPearlHunt(bot, RUN_STANDS);
  log(`the run's memory: ${RUN_STANDS.length} stands, ${kept} forests seen, the forest judged ${judged ? `${judged.blocks} ${judged.forest ? "a forest" : "a patch"}` : "not"}`);
  await clearSite();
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
  let hits = 0;
  let was = bot.health;
  let leftAt = -1;
  let nearestAfter = Number.POSITIVE_INFINITY;
  let way = "";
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
    if (leftAt < 0 && /do not come /.test(line)) leftAt = sec();
    // The first walk on after the left: where to (the line's "seen before" across them, the fix's way off them).
    const walk = /: ((?:on to|to a forest|toward|away from)[^:]*? at \(-?\d+, -?\d+, -?\d+\))/.exec(line) ?? /(into a nook, [^:;]*)/.exec(line);
    if (leftAt >= 0 && !way && walk) way = walk[1].replace("on to the forest's floor not walked yet", "a stand").replace(/ angry endermen left/, "");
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
    if (bot.health <= was - 1) hits += 1;
    was = bot.health;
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
  for (const p of ENDERMEN) ents.set(p.name, await summonEnderman(p.at, p.name, "NoAI:1b"));
  // They do not come: their movement speed's base -1 (anger adds 0.15 to it: at 0 they still crept up at a block a second;
  // the value is held at 0 then). The goals run: they turn to the bot and strike one within reach.
  for (const p of ENDERMEN) log(`${p.name} speed ${await nether(`attribute @e[type=minecraft:enderman,tag=${TAG}${p.name},limit=1] minecraft:movement_speed base set -1`)}`);
  for (const p of ENDERMEN) await nether(`data merge entity @e[type=minecraft:enderman,tag=${TAG}${p.name},limit=1] {NoAI:0b}`);
  await sleep(500);
  for (const p of ENDERMEN) log(`${sec().toFixed(2)} ${p.name} angry by a blow ${await anger(p.name, ents.get(p.name)!, 1000)}`);
  await sleep(1500);
  arena.body.reflexes.start();
  log(`${sec().toFixed(2)} the start`);
  const model = (async (): Promise<void> => {
    while (!over && deaths === deathsBefore) {
      const r = await arena.body.runProgram(`return await mc.pearlHunt({ forest: { x: ${FOREST.x}, y: ${FOREST.y}, z: ${FOREST.z} }, pearls: 14, minutes: 8 });`, { timeoutMs: 600_000, standstill: true }).catch((error: unknown) => ({ status: "error", error: { code: "x", message: String(error) } }));
      log(`${sec().toFixed(2)} PROGRAM pearlHunt: ${(r as { status: string }).status} ${JSON.stringify((r as { error?: unknown }).error ?? "").slice(0, 200)}`);
      if (over || deaths !== deathsBefore) break;
      await sleep(2000);
    }
  })();
  let moved = 0;
  let releasedAt = -1;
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
      // After the hold's stall: how near the bot comes to one of them; within RELEASE_AT (at any time), the three at their own speed.
      if (leftAt >= 0) for (const q of ENDERMEN) {
        const e = bot.entities[ents.get(q.name)!.id];
        if (e?.position) nearestAfter = Math.min(nearestAfter, e.position.distanceTo(p));
      }
      let nearestNow = Number.POSITIVE_INFINITY;
      for (const q of ENDERMEN) {
        const e = bot.entities[ents.get(q.name)!.id];
        if (e?.position) nearestNow = Math.min(nearestNow, e.position.distanceTo(p));
      }
      if (releasedAt < 0 && nearestNow < RELEASE_AT) {
        releasedAt = sec();
        for (const q of ENDERMEN) await nether(`attribute @e[type=minecraft:enderman,tag=${TAG}${q.name},limit=1] minecraft:movement_speed base set 0.3`).catch(() => "");
        log(`${sec().toFixed(2)} RELEASED: the three at their own speed (nearest ${r1(nearestNow)})`);
      }
      const alive = ENDERMEN.filter((q) => {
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
  for (const p of ENDERMEN) if (!/passed/i.test(await nether(`execute if entity @e[type=minecraft:enderman,tag=${TAG}${p.name}]`).catch(() => "passed"))) killed += 1;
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
  return { died, by, lowest: died ? 0 : r1(lowest), hits, leftAt: r1(leftAt), releasedAt: r1(releasedAt), way: way || "none", nearestAfter: Number.isFinite(nearestAfter) ? r1(nearestAfter) : -1, killed, moved: r1(moved), longestStill: r1(longestStill), standstills, reactions, lines, ended, seconds: r1(seconds) };
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`13t rep ${rep}: three angry endermen left by the hold, z13c-s3's place and kit, mc.pearlHunt`, { timeout: CASE_MS + 300_000 }, async () => {
    const o = await runCase("site", rep);
    const r = Object.entries(o.reactions).map(([k, v]) => `${k} ${v}`).join(", ") || "none";
    const out = [
      `MEASURE site rep ${rep}: ${o.died ? `DIED (${o.by})` : "alive"}, lowest ${o.lowest}, hits ${o.hits}, stall at ${o.leftAt} s, way ${o.way}, nearest after ${o.nearestAfter}, let go at ${o.releasedAt} s, killed ${o.killed} of 3, moved ${o.moved}, longest still ${o.longestStill} s, standstill cuts ${o.standstills}, reactions ${r}, ${o.seconds} s`,
      `  hunt: ${o.lines.join(" | ")}`,
      `  ended: ${o.ended.join(" | ")}`
    ];
    for (const l of out) {
      console.log(l);
      log(l);
    }
  });
}
