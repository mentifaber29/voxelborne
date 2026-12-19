// Round 8y on the server: the death of z6c-s3 (2026-11-23, 94.89 min, server 3, the line 6ba6aac, "slain by Zombie" at
// (6282, -10, -13870)). In full iron (15 points), a shield in the off hand, a diamond sword and food, in a mineshaft at
// y -10: break_spawner broke a cave spider spawner at (6283, -10, -13872); the defend against a zombie, a spider and a
// skeleton (shot from below) took the bot up a step into the spawner's cobwebs, (6282, -10..-9, -13871..-13870), and
// stopped at health 11. The low-health flight there ("health 11/20 with zombie 1 blocks away") stood: "the way back:
// 0.1 in 1.0 s", "to dry open ground: 0.1 in 1.0 s" (a cobweb lets a bot in it, in the air, about 0.1 a second), no
// pillar (a spider 1.5 off), no walls (the cobwebs round it take no block); the flight's end with the bot standing in
// the webs, the shield down, hit 7 times; the model's goTo cut at once; the next flight at 6 the same; dead at 94.89.
//
// The place is the fixture 8y-z6c-web, read from server 3's region file r.12.-28.mca (saved a second
// after the death; regionSite.ts) and laid in place again (server 3's world is the run's own): the mineshaft's crossing
// with the broken spawner's cobwebs, the cave to the south and west, the lower corridor at y -14 the skeleton stood in.
// The run's kit at 94.717 (its "Tool wear" and inventory; the spoil left out), vanilla perception, health 11.3, food 17,
// at night, easy. The mobs where the run's view at 94.717 had them: zombie #18076 at (6282, -10, -13869.6), spider
// #18034 on the ledge at (6281.7, -9, -13871.3), skeleton #18057 (a bow) below at (6280.7, -14, -13864.3), 7.7 off.
// The reflexes' trail: the run's way from the fall's landing to the webs. The "model" waits (mc.wait). Cases
// (WEB8Y names them, default "web,goto,nook,open"; WEB8Y_REPS the reps, default 2; WEB8Y_MS a case's time, default 30 s):
//  1. "web": the bot in the cobwebs at the run's place (6282.5, -9.3, -13870.2) as the flight began. Asserted: alive.
//  2. "goto": no mobs, health 20, by day; the model's mc.goTo from the crossing's floor north up the mineshaft's corridor
//     through the spawner's cobwebs to (6283, -10, -13878). Asserted: there, and never in a cobweb on the way.
//  3. "nook" (two goals, the owner's word on cobwebs: they count as blocks): the model's goTo with range 0 into the
//     broken spawner's nook beside the webs (6284, -10, -13872) and into its cell (6283, -10, -13872), a web over its
//     head, no mobs, by day. Asserted: there, and never in a cobweb on the way (the line: a diagonal past a web's corner,
//     the box in the web about a second each time).
//  4. "open": the same mobs, the bot on the open floor of the crossing out of the webs (6279.5, -10, -13866.5): the
//     flight moves there. Asserted: no stuck fight (8y's words) in any flight, i.e. the flight where it moves as before.
//  5. "defend" (named only, a measure): the moment before (94.59): the bot on the crossing's floor at (6281.2, -10,
//     -13867.6), health 16.3, the spider beside it, the zombie and the skeleton farther (the run's view then).
// WEB8Y_LOG a file for the tick log (keys, the plugin's state, events).
// Run with: npx tsx tools/coordinator/lockrun.ts 3 "8y web" --limit 40 -- npx tsx --test --test-concurrency=1 src/body/stuckWeb8y.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { forgetSpawners } from "./spawners";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.WEB8Y ?? "web,goto,nook,open").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.WEB8Y_REPS ?? 2);
const CASE_MS = Number(process.env.WEB8Y_MS ?? 30_000);
const LOG = process.env.WEB8Y_LOG ?? "";
const SITE = "8y-z6c-web";
const TAG = "y8";

let arena: Arena;
const h = arenaHelpers(() => arena);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

/** The bot as the low-health flight began (94.717): in the cobwebs, in the air, sinking. */
const WEB = { x: 6282.5, y: -9.3, z: -13870.2 };
/** The crossing's open floor 4 off the webs (the run's bot stood about here at 94.58). */
const FLOOR = { x: 6279.5, y: -10, z: -13866.5 };
/** The cobwebs the bot hung in (the run's view at 94.717: "cobweb 19 @6282,-10,-13871 0"). */
const WEBS: P[] = [
  { x: 6282, y: -10, z: -13871 },
  { x: 6282, y: -10, z: -13870 },
  { x: 6282, y: -9, z: -13871 },
  { x: 6282, y: -9, z: -13870 }
];
/** The mobs of the run's view at 94.717. */
const ZOMBIE = { x: 6282, y: -10, z: -13869.6 };
const SPIDER = { x: 6281.7, y: -9, z: -13871.3 };
const SKELETON = { x: 6280.7, y: -14, z: -13864.3 };
/** The run's way from the water bucket's landing (94.23) to the webs, on the crossing's floor, as the reflexes' trail. */
const TRAIL: P[] = [
  { x: 6274.5, y: -11, z: -13862.5 },
  { x: 6275.5, y: -11, z: -13863.5 },
  { x: 6276.5, y: -10, z: -13865.5 },
  { x: 6276.5, y: -10, z: -13866.5 },
  { x: 6277.5, y: -10, z: -13866.5 },
  { x: 6278.5, y: -10, z: -13866.5 },
  { x: 6279.5, y: -10, z: -13867.5 },
  { x: 6280.5, y: -10, z: -13867.5 },
  { x: 6281.2, y: -10, z: -13868.4 },
  { x: 6281.2, y: -10, z: -13867.6 }
];

before(async () => {
  arena = await openArena("Web8y");
  await arena.cmd("difficulty easy");
});

after(async () => {
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await unloadSite(ow, readSite(SITE)).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await sleep(300);
  await arena.reset();
  walledCells(arena.bot).length = 0;
  placedBlocks(arena.bot).length = 0;
  forgetCaution(arena.bot);
  forgetSpawners(arena.bot);
  for (const e of Object.values(arena.bot.entities)) if (e !== arena.bot.entity) delete arena.bot.entities[e.id];
});

/** Every mob and item of the box but the round's own (the dark mineshaft spawns its own). */
async function clearStrays(): Promise<void> {
  const K = readSite(SITE).kept;
  await ow(`kill @e[type=!minecraft:player,tag=!${TAG},x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 24},dz=${K.z1 - K.z0 + 32}]`).catch(() => undefined);
}

/** The place laid in place (the bot waits at the surface over it meanwhile), at night, the bot at `at`. */
async function layPlace(at: P, inWeb: boolean): Promise<void> {
  const bot = arena.bot;
  const site = readSite(SITE);
  const K = site.kept;
  await ow(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await arena.cmd("effect give {bot} minecraft:resistance 90 4 true");
  await arena.cmd(`execute in minecraft:overworld positioned ${WEB.x} 0 ${WEB.z} positioned over motion_blocking_no_leaves run tp {bot} ~ ~ ~`);
  await eventually(() => bot.entity.position.y > 0 && Math.abs(bot.entity.position.x - WEB.x) < 1 && !!bot.blockAt(new Vec3(WEBS[0].x, WEBS[0].y, WEBS[0].z)), "the bot over the place, its chunks in", 30000);
  await sleep(1000);
  await laySite(ow, site);
  await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await clearStrays();
  await arena.cmd("time set 18600");
  await arena.cmd("weather clear");
  // Facing south as the run's F3 had it (yaw 16.6, pitch 36.6).
  await ow(`tp ${bot.username} ${at.x} ${at.y} ${at.z} 16.6 36.6`);
  await eventually(
    () => bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 0.6 && (inWeb || bot.entity.onGround) && WEBS.every((w) => h.nameAt(w) === "cobweb") && h.nameAt({ x: 6283, y: -10, z: -13872 }) === "air",
    "the bot in its place, the webs at the client",
    20000
  );
  await clearStrays();
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** The run's kit at 94.717 (its "Tool wear" and inventory; the spoil of gravel, stone kinds, bones and the like left out). */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  for (const [slot, item, left] of [["head", "iron_helmet", 121], ["chest", "iron_chestplate", 184], ["legs", "iron_leggings", 181], ["feet", "iron_boots", 139]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 229)}`);
  await arena.cmd(`give {bot} ${worn("diamond_sword", 1498)}`);
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 100)}`);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 43)}`);
  for (let i = 0; i < 2; i++) await arena.cmd("give {bot} minecraft:shield");
  for (const [item, n] of [["cobbled_deepslate", 64], ["cobbled_deepslate", 35], ["cobblestone", 7], ["cooked_beef", 8], ["cooked_porkchop", 8], ["cooked_chicken", 1], ["torch", 4], ["coal", 2], ["spruce_planks", 7], ["oak_log", 6], ["spruce_door", 2], ["water_bucket", 1], ["flint_and_steel", 1], ["furnace", 1], ["spruce_boat", 1], ["spruce_boat", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "iron_helmet" && bot.inventory.slots[8]?.name === "iron_boots" && bot.inventory.items().filter((i) => i.name === "spruce_boat").length === 2 && bot.inventory.items().some((i) => i.name === "diamond_sword"), "the run's kit", 10000);
  const sword = bot.inventory.items().find((i) => i.name === "diamond_sword");
  if (sword) await bot.equip(sword, "hand");
}

/** Health to `to` by magic (through the armour), food to 17 (no regeneration). */
async function hurtTo(to: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 20, "full health", 8000);
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => bot.food <= 17, "food down to the run's 17", 15000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd(`damage {bot} ${20 - to} minecraft:magic`);
  await eventually(() => bot.health <= to + 0.3, `health ${to}`, 5000);
}

type Mob = [string, P];
/** The mobs of the run's view at 94.717 (the flight's start). */
const AT_FLIGHT: Mob[] = [["zombie", ZOMBIE], ["spider", SPIDER], ["skeleton", SKELETON]];
/** The run's view at 94.59 (the defend's start, "attacked by skeleton from 11 blocks"). */
const AT_DEFEND: Mob[] = [["spider", { x: 6282.2, y: -10, z: -13867.2 }], ["zombie", { x: 6280.5, y: -11, z: -13863.7 }], ["skeleton", { x: 6289.6, y: -11, z: -13860.5 }]];

async function summonMobs(mobs: ReadonlyArray<Mob>): Promise<void> {
  const base = `PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${TAG}"]`;
  for (const [type, p] of mobs) {
    const extra = type === "zombie" ? ",IsBaby:0b" : type === "skeleton" ? `,equipment:{mainhand:{id:"minecraft:bow",count:1}}` : "";
    const out = await summonArmed(ow, `summon minecraft:${type} ${p.x} ${p.y} ${p.z} {${base}${extra}}`);
    assert.match(out, /Summoned/, out);
  }
}

const mobsSeen = (): Array<{ id: number; name: string; position: Vec3 }> =>
  Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && ["zombie", "spider", "skeleton"].includes(e.name ?? "") && e.position && e.isValid !== false && (e as { health?: number }).health !== 0 && e.position.distanceTo(arena.bot.entity.position) <= 32) as Array<{ id: number; name: string; position: Vec3 }>;

/** The cobwebs the bot's box is in now (the game's rule: any cell its box overlaps). */
function websAbout(): string[] {
  const bot = arena.bot;
  const p = bot.entity.position;
  const out: string[] = [];
  for (let x = Math.floor(p.x - 0.3); x <= Math.floor(p.x + 0.3); x++)
    for (let y = Math.floor(p.y); y <= Math.floor(p.y + 1.79); y++)
      for (let z = Math.floor(p.z - 0.3); z <= Math.floor(p.z + 0.3); z++) if (bot.blockAt(new Vec3(x, y, z))?.name === "cobweb") out.push(`${x},${y},${z}`);
  return out;
}

// ---- the watch ----------------------------------------------------------------------------------------------

interface Watched {
  alive: boolean;
  lowest: number;
  started: string[];
  lines: string[];
  track: string[];
  hurts: string[];
  by: Record<string, number>;
  stalls: number;
  left: string;
  end: Vec3;
  /** Physics ticks with the bot's box in a cobweb. */
  webTicks: number;
  /** The first tick in a web: when, where, what moved it. */
  firstWeb: string | null;
  program: string;
}

async function watch(label: string, ms: number, program: string | null, trail: boolean): Promise<Watched> {
  const bot = arena.bot;
  let lowest = bot.health;
  let died = false;
  const t0 = Date.now();
  const secs = (): number => r1((Date.now() - t0) / 1000);
  const started: string[] = [];
  const ticks: string[] = [];
  const note = (line: string): void => {
    if (ticks.length < 8000) ticks.push(`${secs()} ${line}`);
  };
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${secs()} ${data.name} (h${r1(bot.health)}): ${String(data.why).slice(0, 200)}`);
    note(`REACTION ${data.name}: ${String(data.why).slice(0, 300)}`);
  };
  const onDeath = (): void => {
    died = true;
  };
  const hurts: string[] = [];
  const by: Record<string, number> = {};
  let lastHurt = -99;
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const d = data as { damage: string; cause: { name?: string } | null; health: number[]; reaction: string | null; at: number[]; shield?: string };
    const who = d.cause?.name ?? d.damage;
    by[who] = (by[who] ?? 0) + 1;
    lastHurt = secs();
    const text = `${secs()}s ${who} ${d.health[0]}->${d.health[1]} at ${fmt({ x: d.at[0], y: d.at[1], z: d.at[2] })} ${d.reaction ?? "-"} shield ${d.shield ?? "?"}`;
    hurts.push(text);
    note(`HURT ${text}`);
  });
  let stalls = 0;
  const events = ["flight_plan", "flight_stall", "pillar", "walls", "step_held", "wedged_replan", "staged_walk"];
  const listeners = events.map((name) => {
    const fn = (...a: unknown[]): void => {
      if (name === "flight_stall") stalls += 1;
      note(`EVENT ${name} ${JSON.stringify(a[0] ?? null)?.slice(0, 300)}`);
    };
    bot.on(name as never, fn as never);
    return [name, fn] as const;
  });
  let last = "";
  let n = 0;
  let webTicks = 0;
  let firstWeb: string | null = null;
  let prev = bot.entity.position.clone();
  const onTick = (): void => {
    const p = bot.entity.position;
    const c = bot.controlState;
    const keys = (["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const).filter((k) => c[k]).map((k) => k[0]).join("") || "-";
    const pf = bot.pathfinder;
    const state = `${pf.isMoving() ? "M" : ""}${pf.isMining() ? "D" : ""}${bot.usingHeldItem ? "U" : ""}${bot.entity.onGround ? "g" : "a"}` || "-";
    const webs = websAbout();
    if (webs.length > 0) {
      webTicks += 1;
      if (!firstWeb) firstWeb = `${secs()} s at ${fmt(p)} from ${fmt(prev)} in ${webs.join(" ")}; keys ${keys} ${state} ${arena.body.reflexes.reacting ?? "no reaction"}; last hurt ${lastHurt} s`;
    }
    prev = p.clone();
    if (!LOG) return;
    const line = `keys ${keys} ${state} held ${bot.heldItem?.name ?? "-"} ${arena.body.reflexes.reacting ?? "-"}${webs.length ? ` WEB ${webs.join(" ")}` : ""}`;
    if (line !== last || n % 10 === 0) note(`${fmt(p)} h${r1(bot.health)} ${line}; ${mobsSeen().map((e) => `${e.name} ${r1(e.position.distanceTo(p))}`).join(" ")}`);
    last = line;
    n += 1;
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.once("death", onDeath);
  bot.on("physicsTick", onTick);
  const cursor = arena.body.events.cursor();
  const track: string[] = [];
  let strays = 0;
  let outcome = "";
  try {
    arena.body.reflexes.start();
    const now = Date.now();
    (arena.body.reflexes as unknown as { trail: unknown[] }).trail = trail ? TRAIL.map((p, i) => ({ ...p, t: now - (TRAIL.length - i) * 400, air: true })) : [];
    const runOne = async (code: string): Promise<string> => {
      const r = await arena.body.runProgram(code, { timeoutMs: Math.max(1000, ms - (Date.now() - t0)) });
      const err = r.error as { code?: string; message?: string } | undefined;
      return `${secs()}s ${r.status}${err ? ` ${err.code}: ${String(err.message).slice(0, 300)}` : ""}${r.value !== undefined ? ` -> ${JSON.stringify(r.value).slice(0, 300)}` : ""}`;
    };
    let programDone = false;
    const model = (async (): Promise<void> => {
      const out: string[] = [];
      if (program) {
        out.push(await runOne(program).catch((e: unknown) => `threw ${String(e)}`));
        programDone = true;
      }
      let k = 0;
      while (!program && Date.now() - t0 < ms - 500 && !died && k++ < 40) out.push(await runOne("await mc.wait(5000); return mc.observe().position;").catch((e: unknown) => `threw ${String(e)}`));
      outcome = out.slice(0, 8).join(" || ");
    })();
    let lastTrack = 0;
    while (Date.now() - t0 < ms && !died && !programDone) {
      lowest = Math.min(lowest, bot.health);
      if (Date.now() - lastTrack >= 1000 && track.length < 120) {
        lastTrack = Date.now();
        const p = bot.entity.position;
        track.push(`${secs()}s ${fmt(p)} h${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"} [${mobsSeen().map((e) => `${e.name} ${r1(e.position.distanceTo(p))}`).join(" ")}]`);
        if (++strays % 2 === 0) void clearStrays();
      }
      await sleep(100);
    }
    arena.body.interrupt("the case's time is up");
    await Promise.race([model, sleep(3000)]);
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("death", onDeath);
    bot.removeListener("physicsTick", onTick);
    for (const [name, fn] of listeners) bot.removeListener(name as never, fn as never);
    stopHits(bot);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  if (LOG) fs.appendFileSync(LOG, `\n==== ${label} ====\n${started.join("\n")}\n-- lines\n${lines.join("\n")}\n-- program\n${outcome}\n-- ticks\n${ticks.join("\n")}\n`);
  const left = ["zombie", "spider", "skeleton"].map((k) => `${k} ${mobsSeen().filter((e) => e.name === k).length}`).join(", ");
  return { alive: !died, lowest: died ? 0 : r1(lowest), started, lines, track, hurts, by, stalls, left, end: bot.entity.position.clone(), webTicks, firstWeb, program: outcome };
}

function report(t: { diagnostic(s: string): void }, label: string, o: Watched): void {
  t.diagnostic(`${label}: ${o.alive ? `alive, lowest ${o.lowest}` : "DEAD"}; ${o.hurts.length} hurts (${Object.entries(o.by).map(([k, v]) => `${v} ${k}`).join(", ") || "none"}); ${o.stalls} stalls; ${o.webTicks} ticks in a web (first: ${o.firstWeb ?? "none"}); left ${o.left}; the bot at ${fmt(o.end)}`);
  t.diagnostic(`${label} started: ${o.started.join(" | ") || "none"}`);
  t.diagnostic(`${label} lines: ${o.lines.map((l) => l.slice(0, 700)).join(" | ") || "none"}`);
  t.diagnostic(`${label} hurts: ${o.hurts.join("; ") || "none"}`);
  t.diagnostic(`${label} track: ${o.track.join("; ")}`);
  if (o.program) t.diagnostic(`${label} program: ${o.program}`);
}

interface RepSpec {
  at: P;
  inWeb: boolean;
  health: number;
  mobs: ReadonlyArray<Mob>;
  program?: string;
  trail?: boolean;
  day?: boolean;
}

async function rep(label: string, spec: RepSpec, t: { diagnostic(s: string): void }): Promise<Watched> {
  const bot = arena.bot;
  // Each rep from an empty inventory (a rep the bot lived through keeps its kit otherwise).
  await arena.reset();
  await layPlace(spec.at, spec.inWeb);
  await runKit();
  setPerception(bot, VANILLA);
  forgetCaution(bot);
  forgetSpawners(bot);
  await hurtTo(spec.health);
  if (spec.day) await arena.cmd("time set 6000");
  // Back to the place (the hurt's wait let the bot sink in the web).
  await ow(`tp ${bot.username} ${spec.at.x} ${spec.at.y} ${spec.at.z} 16.6 36.6`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(spec.at.x, spec.at.y, spec.at.z)) < 0.6, "the bot in its place again", 8000);
  await clearStrays();
  await summonMobs(spec.mobs);
  await eventually(() => mobsSeen().length >= spec.mobs.length, "the mobs at the client", 8000);
  t.diagnostic(`${label} start: the bot at ${fmt(bot.entity.position)} health ${r1(bot.health)} food ${bot.food}; ${mobsSeen().map((e) => `${e.name} ${fmt(e.position)} ${r1(e.position.distanceTo(bot.entity.position))}`).join(", ") || "no mobs"}`);
  const o = await watch(label, CASE_MS, spec.program ?? null, spec.trail !== false);
  report(t, label, o);
  await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (bot.health <= 0 || !o.alive) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return o;
}

/** 8y's words for the fight where the flight stood (stuckFight.ts fightWhereStuck). */
const STUCK_FIGHT = /fought where it stood/;

function summary(t: { diagnostic(s: string): void }, name: string, all: Watched[]): void {
  t.diagnostic(`SUMMARY ${name}: alive ${all.filter((o) => o.alive).length}/${all.length}; lowest ${all.map((o) => o.lowest).join(", ")}; hurts ${all.map((o) => o.hurts.length).join(", ")}; stalls ${all.map((o) => o.stalls).join(", ")}; web ticks ${all.map((o) => o.webTicks).join(", ")}; stuck fights ${all.map((o) => o.lines.filter((l) => STUCK_FIGHT.test(l)).length).join(", ")}; left ${all.map((o) => o.left).join(" / ")}`);
}

/** The model's walk up the mineshaft's corridor through the spawner's webs (goto). */
const GOAL = { x: 6283, y: -10, z: -13878 };
const GOTO = `const r = await mc.goTo({x: ${GOAL.x}, y: ${GOAL.y}, z: ${GOAL.z}}, {range: 1, timeoutMs: 40000}); return {r, at: mc.observe().position};`;

describe("z6c-s3: the low-health flight in a mineshaft's cobwebs, a zombie, a spider and a skeleton about (8y)", () => {
  test("web: the bot in the cobwebs at health 11.3 as the run's flight began: alive", { skip: !want("web"), timeout: 1_800_000 }, async (t) => {
    const all: Watched[] = [];
    for (let i = 0; i < REPS; i++) all.push(await rep(`WEB rep ${i + 1}`, { at: WEB, inWeb: true, health: 11.3, mobs: AT_FLIGHT }, t));
    summary(t, "web", all);
    for (const o of all) assert.ok(o.alive, "alive");
  });

  test("goto: the model's goTo up the corridor through the spawner's webs, no mobs: there, never in a web", { skip: !want("goto"), timeout: 1_800_000 }, async (t) => {
    const all: Watched[] = [];
    for (let i = 0; i < REPS; i++) all.push(await rep(`GOTO rep ${i + 1}`, { at: FLOOR, inWeb: false, health: 20, mobs: [], program: GOTO, trail: false, day: true }, t));
    summary(t, "goto", all);
    for (const o of all) {
      assert.ok(o.end.distanceTo(new Vec3(GOAL.x + 0.5, GOAL.y, GOAL.z + 0.5)) <= 2.5, `there: ${fmt(o.end)}; ${o.program}`);
      assert.equal(o.webTicks, 0, `never in a cobweb on the way (first: ${o.firstWeb})`);
    }
  });

  test("open: the same mobs, the bot on the crossing's open floor: the flight moves, no stuck fight", { skip: !want("open"), timeout: 1_800_000 }, async (t) => {
    const all: Watched[] = [];
    for (let i = 0; i < REPS; i++) all.push(await rep(`OPEN rep ${i + 1}`, { at: FLOOR, inWeb: false, health: 11.3, mobs: AT_FLIGHT }, t));
    summary(t, "open", all);
    for (const o of all) assert.ok(!o.lines.some((l) => /^flee/.test(l) && STUCK_FIGHT.test(l)) || o.stalls >= 2, "no stuck fight where the flight did not stand still twice");
  });

  test("nook and cell: the model's goTo into the broken spawner's nook beside the webs (6284, -10, -13872) and into its cell (6283, -10, -13872, a web over it), no mobs: there, never in a web", { skip: !want("nook"), timeout: 1_800_000 }, async (t) => {
    const all: Array<[P, Watched]> = [];
    for (const [name, goal] of [["NOOK", { x: 6284, y: -10, z: -13872 }], ["CELL", { x: 6283, y: -10, z: -13872 }]] as Array<[string, P]>) {
      const some: Watched[] = [];
      const code = `const r = await mc.goTo({x: ${goal.x}, y: ${goal.y}, z: ${goal.z}}, {range: 0, timeoutMs: 40000}); return {r, at: mc.observe().position};`;
      for (let i = 0; i < REPS; i++) some.push(await rep(`${name} rep ${i + 1}`, { at: FLOOR, inWeb: false, health: 20, mobs: [], program: code, trail: false, day: true }, t));
      summary(t, name.toLowerCase(), some);
      for (const o of some) all.push([goal, o]);
    }
    for (const [goal, o] of all) {
      assert.ok(o.end.distanceTo(new Vec3(goal.x + 0.5, goal.y, goal.z + 0.5)) <= 1, `there: ${fmt(o.end)}; ${o.program}`);
      assert.equal(o.webTicks, 0, `never in a cobweb on the way (first: ${o.firstWeb})`);
    }
  });

  test("defend: the moment before (94.59), the spider beside the bot, the zombie and the skeleton farther: a measure", { skip: !want("defend"), timeout: 1_800_000 }, async (t) => {
    const all: Watched[] = [];
    for (let i = 0; i < REPS; i++) all.push(await rep(`DEFEND rep ${i + 1}`, { at: { x: 6281.2, y: -10, z: -13867.6 }, inWeb: false, health: 16.3, mobs: AT_DEFEND }, t));
    summary(t, "defend", all);
  });
});
