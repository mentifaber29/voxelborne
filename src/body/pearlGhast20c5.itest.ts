// Round 20c5 on the server (docs/phases/20c5.md; shotSight.ts shotSightKnobs.lookPause): the owner's answer to 20c4's question 5
// (his 200): a program that steers the head (mc.pearlHunt's look round) is no longer cut at a ghast's shot heard out of the view;
// the look round stops for a moment, the body turns toward the shot, then the hunt goes on. Measured here: a pearl hunt with a
// ghast shooting from out of the view, the cuts, the results handed back (each a model call), the hits and the time to the
// pearls, the line (lookPause off: 20c4 as merged, the hunt cut for the turn) against the fix (on).
// The place: 11v's warped-forest box in the Nether's sky (frontSight11v.itest.ts: barrier walls, a nylium floor, the biome
// warped_forest; here at (5800, 150, -5800), 100 long west to east), the vanilla profile, the run's Nether kit with a Looting III
// sword (11v's). The bot 20 east of the box's west part facing east; a calm enderman 11 north of it (out of the view: found by a
// look round, not by the turn west); a ghast 46 west of the bot and 4 up (beyond the hunt's 24 for another mob hostile in sight,
// where the bot fights the enderman too), held still (NoAI, silent), its shots at the bot by command every PEARL20C5_EVERY_MS
// (3200, rim16q's walk) from 2 s on: its shot's sound first
// (entity.ghast.shoot at volume 10, as rim16q's fire(): vanilla's level event 1016 is played so) and its fireball 4 out of its
// eyes at the bot's middle (power 1, mob_griefing off: no crater, no fire). A ghast killed (its fireball hit back) is summoned
// again before the next shot. mc.pearlHunt is called as the model calls it: again after every end, the model's turn
// PEARL20C5_TURN_MS (3000) between; until the enderman is killed and 6 s on, or PEARL20C5_MS (120 s).
// The arms (PEARL20C5_ARMS, default "line,fix", alternating within a rep; PEARL20C5_REPS, default 4). PEARL20C5_AIM: "bot" (the
// default) each fireball at the bot's middle, so 16q's hit back (beside a program standing) cuts the hunt once it is seen coming,
// in both arms; "miss" each fireball at a point MISS_BY to the bot's side (by turns left and right: a ghast's shot at a hunt that
// walks on, its fireball past the bot), so a shot heard is answered by the turn only and the arms differ in that alone.
// Measured, one MEASURE line a rep and a SUMMARY line an arm: the programs' ends (each a result handed back: a model call) and
// their cuts (for the turn toward a shot heard, by a reaction, other), the turns at a shot heard and the look round's holds, the
// time to the kill and to the first pearl, the pearls, the fireballs' bursts within 6 and the health lost at them, the reactions,
// the ghasts killed, deaths and the lowest health. Not asserted (a measurement).
// Run: npx tsx tools/coordinator/lockrun.ts 3 "20c5 pearl" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/pearlGhast20c5.itest.ts
import { after, before, beforeEach, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { resetEndermanWatch } from "./endermen";
import { forgetSearch } from "./fortressSearch";
import { ghastShieldKnobs } from "./ghastShield";
import { forgetMobs } from "./mobKnown";
import { forgetPearlHunt } from "./pearlHunt";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { forgetShotsHeard, shotSightKnobs } from "./shotSight";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { resetWarpedForest } from "./warpedForest";

const ARMS = (process.env.PEARL20C5_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.PEARL20C5_REPS ?? 4));
const CASE_MS = Number(process.env.PEARL20C5_MS ?? 120_000);
const EVERY_MS = Number(process.env.PEARL20C5_EVERY_MS ?? 3200);
const TURN_MS = Number(process.env.PEARL20C5_TURN_MS ?? 3000);
const AIM = (process.env.PEARL20C5_AIM ?? "bot").trim() === "miss" ? "miss" : "bot";
/** "miss": how far beside the bot's middle a fireball is aimed (across its line from the ghast). */
const MISS_BY = 6;
let shotNo = 0;
const TAG = "pearl20c5";

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const knobsWere = { ...shotSightKnobs };
const answerWayWas = ghastShieldKnobs.answerWay;
const r1 = (n: number): number => Math.round(n * 10) / 10;

const S = { x: 5800, y: 150, z: -5800 };
const BOX = { x0: S.x - 30, x1: S.x + 70, y0: S.y - 2, y1: S.y + 12, z0: S.z - 14, z1: S.z + 14 };
const BOX_SEL = `x=${BOX.x0},y=${BOX.y0},z=${BOX.z0},dx=${BOX.x1 - BOX.x0},dy=${BOX.y1 - BOX.y0 + 20},dz=${BOX.z1 - BOX.z0}`;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const N = (dx: number, dy: number, dz: number): Vec3Like => ({ x: S.x + dx, y: S.y + dy, z: S.z + dz });
const fillN = (a: Vec3Like, b: Vec3Like, block: string): Promise<void> => fillIn("the_nether", a, b, `minecraft:${block}`);
/** Where the bot stands at the start (facing east). */
const START = N(20, 0, 0);
/** The ghast's feet (its box 4 wide, y 4 to 8 over its feet: 46 west of the bot), and its eyes 2.6 over them. */
const GHAST = N(-25.5, 4, 0.5);
const GHAST_EYE = 2.6;
/** The calm enderman: 11 north of the bot (90 degrees off the look east and the turn west). */
const ENDER = N(20, 0, -11);
const explosions: Array<{ t: number; at: Vec3 }> = [];

before(async () => {
  arena = await openArena("Pearl20c5");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  await arena.cmd("gamerule mob_griefing false");
  const client = (arena.bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  client.on("explosion", (p) => {
    const c = (p.center ?? (typeof p.x === "number" ? { x: p.x, y: p.y, z: p.z } : null)) as { x: number; y: number; z: number } | null;
    if (c) explosions.push({ t: Date.now(), at: new Vec3(c.x, c.y, c.z) });
  });
  console.log(`${TAG}: arms ${ARMS.join(",")}, ${REPS} reps, ${CASE_MS} ms, shots every ${EVERY_MS} ms aimed at ${AIM === "miss" ? `${MISS_BY} beside the bot` : "the bot"}, the model's turn ${TURN_MS} ms`);
});

after(async () => {
  arena?.body.reflexes.stop();
  Object.assign(shotSightKnobs, knobsWere);
  ghastShieldKnobs.answerWay = answerWayWas;
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule mob_griefing true").catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`).catch(() => undefined);
  await nether(`forceload remove ${BOX.x0} ${BOX.z0} ${BOX.x1} ${BOX.z1}`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  setPerception(arena.bot, OPEN);
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.reset();
  forgetPearlHunt(arena.bot);
  forgetSearch(arena.bot);
  resetWarpedForest(arena.bot);
  resetEndermanWatch(arena.bot);
  forgetShotsHeard(arena.bot);
  forgetMobs(arena.bot);
});

/** 11v's box (frontSight11v.itest.ts buildBox) at S. */
async function buildBox(): Promise<void> {
  const { x0, x1, y0, y1, z0, z1 } = BOX;
  await nether(`forceload add ${x0} ${z0} ${x1} ${z1}`);
  for (const [a, b] of [[y0, y0], [y1, y1]]) await fillN({ x: x0, y: a, z: z0 }, { x: x1, y: b, z: z1 }, "barrier");
  await fillN({ x: x0, y: y0, z: z0 }, { x: x0, y: y1, z: z1 }, "barrier");
  await fillN({ x: x1, y: y0, z: z0 }, { x: x1, y: y1, z: z1 }, "barrier");
  await fillN({ x: x0, y: y0, z: z0 }, { x: x1, y: y1, z: z0 }, "barrier");
  await fillN({ x: x0, y: y0, z: z1 }, { x: x1, y: y1, z: z1 }, "barrier");
  // The air in two halves (a fill's most is 32,768 blocks).
  await fillN({ x: x0 + 1, y: y0 + 1, z: z0 + 1 }, { x: S.x + 20, y: y1 - 1, z: z1 - 1 }, "air");
  await fillN({ x: S.x + 21, y: y0 + 1, z: z0 + 1 }, { x: x1 - 1, y: y1 - 1, z: z1 - 1 }, "air");
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`);
  await fillN({ x: x0 + 1, y: S.y - 1, z: z0 + 1 }, { x: x1 - 1, y: S.y - 1, z: z1 - 1 }, "warped_nylium");
  await nether(`fillbiome ${x0} ${y0} ${z0} ${x1} ${y1} ${z1} minecraft:warped_forest`);
}

/** The bot at START facing east (the game's yaw -90), health and food full. */
async function toBox(): Promise<void> {
  const bot = arena.bot;
  const p = START;
  await nether(`tp ${bot.username} ${p.x + 0.5} ${p.y} ${p.z + 0.5} -90 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.onGround && Math.abs(bot.entity.position.x - (p.x + 0.5)) < 0.5 && bot.blockAt(bot.entity.position.offset(0, -1, 0))?.name === "warped_nylium", "in the box", 30000);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await sleep(800);
}

let lootingSword: string | null = null;
async function giveLootingSword(): Promise<void> {
  const forms = lootingSword ? [lootingSword] : ['diamond_sword[minecraft:enchantments={"minecraft:looting":3}]', 'diamond_sword[minecraft:enchantments={levels:{"minecraft:looting":3}}]'];
  for (const form of forms) {
    const out = await arena.cmd(`give {bot} minecraft:${form} 1`);
    if (/Gave/.test(out)) {
      lootingSword = form;
      await eventually(() => arena.bot.inventory.items().some((i) => i.name === "diamond_sword"), "the sword");
      return;
    }
  }
  await h.give("diamond_sword");
}

/** 11v's Nether kit: armour worn by command, the shield in the off hand, a Looting III sword, 16 meals. */
async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await giveLootingSword();
  await h.give("iron_pickaxe");
  await h.give("shield", 3);
  await h.give("cooked_beef", 16);
  await h.give("cobblestone", 48);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
}

async function summonEnderman(p: Vec3Like): Promise<Entity> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "enderman").map((e) => e.id));
  await nether(`summon minecraft:enderman ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b,Tags:["${TAG}"]}`);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === "enderman" && !before.has(e.id) && e.position && e.position.distanceTo(new Vec3(p.x + 0.5, p.y, p.z + 0.5)) < 4)), "the enderman at the client", 10000);
  return found!;
}

const ghastHere = (): Entity | undefined => Object.values(arena.bot.entities).find((e) => e.name === "ghast" && e.position && e.position.distanceTo(new Vec3(GHAST.x, GHAST.y, GHAST.z)) < 3);

async function summonGhast(): Promise<void> {
  await nether(`summon minecraft:ghast ${GHAST.x} ${GHAST.y} ${GHAST.z} {NoAI:1b,PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
  await eventually(() => !!ghastHere(), "the ghast at the client", 10000);
}

/** The ghast's shot at the bot's middle: its sound (rim16q's fire()), its fireball 4 out of its eyes, 0.1 a tick, power 1. */
async function fire(): Promise<void> {
  const bot = arena.bot;
  if (bot.health <= 0 || !bot.entity) return;
  const p = bot.entity.position;
  const eye = { x: GHAST.x, y: GHAST.y + GHAST_EYE, z: GHAST.z };
  // "miss": the aim MISS_BY across the ghast's line to the bot (left and right by turns).
  const flat = Math.hypot(p.x - eye.x, p.z - eye.z) || 1;
  const side = AIM === "miss" ? (shotNo++ % 2 === 0 ? MISS_BY : -MISS_BY) : 0;
  const aim = { x: p.x + (-(p.z - eye.z) / flat) * side, z: p.z + ((p.x - eye.x) / flat) * side };
  const d = { x: aim.x - eye.x, y: p.y + 0.9 - eye.y, z: aim.z - eye.z };
  const n = Math.hypot(d.x, d.y, d.z);
  const from = { x: eye.x + (d.x / n) * 4, y: eye.y + (d.y / n) * 4, z: eye.z + (d.z / n) * 4 };
  const m = (v: number): string => `${((v / n) * 0.1).toFixed(4)}d`;
  await nether(`playsound minecraft:entity.ghast.shoot hostile @a ${GHAST.x.toFixed(2)} ${GHAST.y.toFixed(2)} ${GHAST.z.toFixed(2)} 10 1`);
  await nether(`summon minecraft:fireball ${from.x.toFixed(2)} ${from.y.toFixed(2)} ${from.z.toFixed(2)} {Motion:[${m(d.x)},${m(d.y)},${m(d.z)}],acceleration_power:0.1d,ExplosionPower:1b}`);
}

/** The Nether's own mobs in the box swept (not the case's, the fireballs and items). */
async function sweepBox(): Promise<void> {
  await nether(`kill @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:fireball,tag=!${TAG},${BOX_SEL}]`).catch(() => undefined);
}

const pearls = (): number => arena.bot.inventory.items().filter((i) => i.name === "ender_pearl").reduce((n, i) => n + i.count, 0);

interface Out {
  arm: string;
  rep: number;
  died: boolean;
  lowest: number;
  lost: number;
  killedS: number | null;
  firstPearlS: number | null;
  pearls: number;
  programs: number;
  turnCuts: number;
  reflexCuts: number;
  otherCuts: number;
  shots: number;
  turns: number;
  held: number;
  burstsNear: number;
  lostAtBursts: number;
  ghastsKilled: number;
  reactions: Record<string, number>;
  ends: string[];
  lines: string[];
}
const outs: Out[] = [];

async function pearlCase(arm: string, rep: number): Promise<void> {
  const bot = arena.bot;
  shotSightKnobs.lookPause = arm !== "line";
  // 20c5's follow-up (docs/phases/20c5.md): the line is main as merged (16q's hit back as it was), the fix the round's knobs.
  shotSightKnobs.heldWalk = arm !== "line";
  shotSightKnobs.unseenInView = arm !== "line";
  ghastShieldKnobs.answerWay = arm !== "line";
  await buildBox();
  await toBox();
  await kit();
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`).catch(() => undefined);
  const e = await summonEnderman(ENDER);
  await summonGhast();
  setPerception(bot, VANILLA);
  const pearls0 = pearls();
  const deaths0 = deaths;
  const explosions0 = explosions.length;
  const t0 = Date.now();
  const at = (t = Date.now()): string => `${((t - t0) / 1000).toFixed(2)}s`;
  const out: Out = { arm, rep, died: false, lowest: bot.health, lost: 0, killedS: null, firstPearlS: null, pearls: 0, programs: 0, turnCuts: 0, reflexCuts: 0, otherCuts: 0, shots: 0, turns: 0, held: 0, burstsNear: 0, lostAtBursts: 0, ghastsKilled: 0, reactions: {}, ends: [], lines: [] };
  const line = (s: string): void => void (out.lines.length < 160 && out.lines.push(`${at()} ${s}`));
  let lastHealth = bot.health;
  const hurts: Array<{ t: number; lost: number }> = [];
  const onHealth = (): void => {
    if (bot.health > 0) out.lowest = Math.min(out.lowest, bot.health);
    if (bot.health < lastHealth - 0.01) {
      hurts.push({ t: Date.now(), lost: lastHealth - bot.health });
      out.lost += lastHealth - bot.health;
      line(`hurt ${r1(lastHealth)} to ${r1(bot.health)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "a program" : "nothing")}`);
    }
    lastHealth = bot.health;
    if (out.firstPearlS === null && pearls() > pearls0) out.firstPearlS = r1((Date.now() - t0) / 1000);
  };
  const onTurn = (s: string): void => {
    if (/^turning toward a ghast's shot heard/.test(s)) out.turns += 1;
    if (/^the look round held/.test(s)) out.held += 1;
    line(`sound_turn: ${s}`);
  };
  const onReaction = (d: { name: string; why: string }): void => {
    out.reactions[d.name] = (out.reactions[d.name] ?? 0) + 1;
    line(`reaction ${d.name}: ${String(d.why).slice(0, 140)}`);
  };
  const onHunt = (s: string): void => line(`hunt: ${String(s).slice(0, 150)}`);
  const onCollect = (): void => {
    if (out.firstPearlS === null && pearls() > pearls0) out.firstPearlS = r1((Date.now() - t0) / 1000);
  };
  let killed = 0;
  const onGone = (g: Entity): void => {
    if (g.id === e.id && !killed) killed = Date.now();
  };
  bot.on("health", onHealth);
  bot.on("sound_turn" as never, onTurn as never);
  bot.on("reaction_start" as never, onReaction as never);
  bot.on("pearl_hunt" as never, onHunt as never);
  bot.on("playerCollect" as never, onCollect as never);
  bot.on("entityGone", onGone);
  const sweeper = setInterval(() => void sweepBox(), 3000);
  // The first pearl's time read every 200 ms too (the pickup is not always told by playerCollect or a health packet).
  const pearlWatch = setInterval(onCollect, 200);
  arena.body.reflexes.start();
  let over = false;
  const done = (): boolean => over || deaths > deaths0 || Date.now() - t0 >= CASE_MS || (killed > 0 && Date.now() - killed > 6000);
  // The model's way: the hunt called again after every end, its turn TURN_MS between.
  const model = (async () => {
    while (!done()) {
      const program = arena.body.runProgram(`return await mc.pearlHunt({ pearls: ${pearls0 + 8}, minutes: 2 });`, { timeoutMs: CASE_MS + 10_000 });
      const watcher = setInterval(() => {
        if (done()) arena.body.interrupt("the case is over");
      }, 250);
      let r: Awaited<typeof program> | null = null;
      try {
        r = await program.catch(() => null);
      } finally {
        clearInterval(watcher);
      }
      if (!r) continue;
      const why = r.status === "interrupted" ? (r.error?.message ?? "").replace(/^the program was interrupted: /, "") : "";
      if (why === "the case is over") break;
      out.programs += 1;
      if (/shot heard .* out of the view: the turn toward it/.test(why)) out.turnCuts += 1;
      else if (why.startsWith("reflex ")) out.reflexCuts += 1;
      else if (r.status === "interrupted") out.otherCuts += 1;
      const value = r.status === "ok" && r.value && typeof r.value === "object" ? (r.value as { stoppedBecause?: string }).stoppedBecause : null;
      out.ends.push(`${at()} ${r.status}${why ? `: ${why.slice(0, 120)}` : value ? ` (${value})` : r.error ? `: ${r.error.code} ${r.error.message.slice(0, 100)}` : ""}`);
      const t = Date.now() + TURN_MS;
      while (!done() && Date.now() < t) await sleep(50);
      while (!done() && arena.body.reflexes.reacting !== null) await sleep(50);
    }
  })();
  try {
    for (let next = t0 + 2000; !done(); next += EVERY_MS) {
      while (Date.now() < next && !done()) await sleep(20);
      if (done()) break;
      if (!ghastHere()) {
        out.ghastsKilled += 1;
        line("the ghast gone (hit back): summoned again");
        await summonGhast().catch(() => undefined);
      }
      out.shots += 1;
      line(`shot from the ghast at the bot at (${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)}) facing ${Math.round((bot.entity.yaw * 180) / Math.PI)}`);
      await fire().catch(() => undefined);
    }
  } finally {
    over = true;
    arena.body.interrupt("the case is over");
    await model;
    clearInterval(sweeper);
    clearInterval(pearlWatch);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.removeListener("health", onHealth);
    bot.removeListener("sound_turn" as never, onTurn as never);
    bot.removeListener("reaction_start" as never, onReaction as never);
    bot.removeListener("pearl_hunt" as never, onHunt as never);
    bot.removeListener("playerCollect" as never, onCollect as never);
    bot.removeListener("entityGone", onGone);
    setPerception(bot, OPEN);
  }
  // The bursts within 6 of the bot, and the health lost within 300 ms after each.
  for (const x of explosions.slice(explosions0)) {
    const near = bot.entity ? x.at.distanceTo(bot.entity.position) : 99;
    if (near > 6 && !hurts.some((h2) => h2.t >= x.t && h2.t - x.t <= 300)) continue;
    out.burstsNear += 1;
    out.lostAtBursts += hurts.filter((h2) => h2.t >= x.t && h2.t - x.t <= 300).reduce((n, h2) => n + h2.lost, 0);
  }
  out.died = deaths > deaths0;
  out.killedS = killed > 0 ? r1((killed - t0) / 1000) : null;
  out.pearls = pearls() - pearls0;
  out.lost = r1(out.lost);
  out.lostAtBursts = r1(out.lostAtBursts);
  out.lowest = r1(out.lowest);
  outs.push(out);
  console.log(`MEASURE ${TAG} ${AIM} ${arm} ${rep} ${JSON.stringify(out)}`);
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`).catch(() => undefined);
  if (out.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const arm of ARMS) {
    test(`pearl ${arm} ${rep}: mc.pearlHunt in a warped box, a calm enderman aside, a ghast shooting (at ${AIM === "miss" ? "a point beside " : ""}the bot) from out of the view every ${EVERY_MS} ms`, { timeout: CASE_MS + 180_000 }, async () => {
      await pearlCase(arm, rep);
    });
  }
}

test("summary", () => {
  for (const arm of ARMS) {
    const mine = outs.filter((o) => o.arm === arm);
    if (mine.length === 0) continue;
    const sum = (f: (o: Out) => number): number => mine.reduce((n, o) => n + f(o), 0);
    const kills = mine.filter((o) => o.killedS !== null).map((o) => o.killedS as number);
    console.log(`SUMMARY ${TAG} ${AIM} ${arm} ${JSON.stringify({
      reps: mine.length,
      died: mine.filter((o) => o.died).length,
      killed: kills.length,
      killedS: kills,
      firstPearlS: mine.map((o) => o.firstPearlS),
      pearls: sum((o) => o.pearls),
      programs: sum((o) => o.programs),
      turnCuts: sum((o) => o.turnCuts),
      reflexCuts: sum((o) => o.reflexCuts),
      otherCuts: sum((o) => o.otherCuts),
      shots: sum((o) => o.shots),
      turns: sum((o) => o.turns),
      held: sum((o) => o.held),
      burstsNear: sum((o) => o.burstsNear),
      lostAtBursts: r1(sum((o) => o.lostAtBursts)),
      lost: r1(sum((o) => o.lost)),
      lowest: Math.min(...mine.map((o) => o.lowest)),
      ghastsKilled: sum((o) => o.ghastsKilled)
    })}`);
  }
});
