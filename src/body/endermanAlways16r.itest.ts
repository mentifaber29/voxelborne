// Round 16r on the server: the enderman watcher into every program while it is safe by its own conditions (the owner's word
// of 2026-12-02: "the enderman watcher should generally always run under these conditions ... not only in the pearlhunt task";
// docs/phases/16r.md). z16c-s3 at t 6921.9: mc.pearlHunt's search for a warped forest in full gear, a calm enderman alone 30.2
// off in sight, the watcher held "a program runs: pearlHunt" and the search walked on.
//
// The site is in the Nether above its roof (no mob spawns there), a barrier box x -10..80, z -14..14 round S, a floor of
// netherrack at S.y - 1; a wall of netherrack 12 high across it at x 30 with a gap of 3 at its north end; behind it a warped
// forest (x 45..75: nylium, four fungi, its biome) out of sight from the start (7t's "wall" case, without its lava pool and its
// fortress start). The bot at S in the run's Nether kit (a golden helmet and iron: 15 points, an iron sword, an iron and a spare
// stone pickaxe, 3 shields, 2 boats, 20 meals, 7 rods), an End run (the watcher's profile, 11l), the vanilla perception (the run's), the reflexes on. The arms by
// endermanCutKnobs.every: "line" (false: a walk or a wait only, mc.pearlHunt held) and "fix" (true). The enderman is summoned
// once the program's call is in flight (between programs the watcher takes it in either arm). Cases (ENDER16R_CASES, a comma
// list; all by default; ENDER16R_ARMS "line,fix" by default; ENDER16R_REPS reps, default 1):
//  1. "hunt": mc.pearlHunt({ portal: start }) searching for the forest (before one is reached), a calm enderman summoned 16
//     ahead of the bot and 4 aside once the call has walked 6 (ENDER16R_SPOT=fixed: 15 off at once, on the way to the gap): run
//     again whenever a reflex cuts it (as the model does), stopped once the bot is past the wall (the forest reached). Measured:
//     the enderman taken (by which reaction), pearls, seconds to the forest, the lowest health, deaths, boats. The endermen the
//     forest's biome spawns are swept (ENDER16R_WILD=1 keeps them).
//  2. "goto": mc.goTo across the near side past a calm enderman (the line cuts it too): run again until it arrives.
//  3. "fortress": mc.findFortress({ maxSeconds: 60 }) searching from the start (no fortress; it ends at the forest seen through
//     the gap, 9g), a calm enderman summoned as in 1 (fixed: 14 off): run again whenever cut, until it ends.
//  4. "held" (the fix): a calm enderman 12 off held in place (NoAI) and the conditions failing in a call the line never cut:
//     mc.findFortress (run again until the window ends) with a zombie (NoAI) by it, at health 10 just hurt (food 15, nothing to eat:
//     it stays at 10; the Nether's food stop off for it), with no armour worn: no hunt while they fail (25 s each).
//  5. "real": z15f-s6's place (15c's fixture, below), mc.findFortress from where that run's defend began, 14 pearls carried, the
//     enderman summoned on the ground ahead: measured only (the place's rim and its other mobs decide too).
// Run with: npx tsx tools/coordinator/lockrun.ts <n> "16r" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/endermanAlways16r.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { boatCount } from "./boatDrop";
import { setEndRun } from "./bowLock";
import { callsInFlight } from "./calls";
import { endermanCutKnobs, heldLog, resetEndermanWatch } from "./endermen";
import { forgetSearch } from "./fortressSearch";
import { ironReserveKnobs } from "./ironReserve";
import { netherOutKnobs } from "./netherOut";
import { forgetPearlHunt } from "./pearlHunt";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { resetWarpedForest } from "./warpedForest";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";

// 14s3: the kit carries no iron; this file pins 16r's case, not the gate's reserve.
ironReserveKnobs.gate = false;

const CASES = (process.env.ENDER16R_CASES ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => CASES.length === 0 || CASES.includes(name);
const ARMS = (process.env.ENDER16R_ARMS ?? "line,fix").split(",").filter((a) => a === "line" || a === "fix");
const REPS = Number(process.env.ENDER16R_REPS ?? 1);
/** ENDER16R_SPOT=fixed: the enderman at a fixed spot 15 off once the call is in flight; else "ahead" (once the call walked 6). */
const FIXED = process.env.ENDER16R_SPOT === "fixed";

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;

const S = { x: 3400, y: 150, z: 3400 };
const BOX = { x0: S.x - 10, x1: S.x + 80, y0: S.y - 2, y1: S.y + 14, z0: S.z - 14, z1: S.z + 14 };
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const N = (dx: number, y: number, dz: number): Vec3Like => ({ x: S.x + dx, y, z: S.z + dz });
const fillN = (a: Vec3Like, b: Vec3Like, block: string): Promise<void> => fillIn("the_nether", a, b, `minecraft:${block}`);
const TAG = "ender16r";
const BOX_SEL = `x=${BOX.x0},y=${BOX.y0},z=${BOX.z0},dx=${BOX.x1 - BOX.x0},dy=${BOX.y1 - BOX.y0 + 20},dz=${BOX.z1 - BOX.z0}`;
const AROUND = 160;
const ENDERMEN_AROUND = `type=minecraft:enderman,x=${BOX.x0 - AROUND},y=0,z=${BOX.z0 - AROUND},dx=${BOX.x1 - BOX.x0 + 2 * AROUND},dy=256,dz=${BOX.z1 - BOX.z0 + 2 * AROUND}`;
const FUNGI = [N(52, 0, -6), N(60, 0, 6), N(68, 0, -3), N(57, 0, 10)];
/** Past the wall: the forest reached (its floor from x 45, the hunt's IN_FOREST 12). */
const PAST_WALL = S.x + 36;
const r1 = (v: number): number => Math.round(v * 10) / 10;

let built = false;

/**
 * 5. "real": z15f-s6's place (15c's fixture from its death world: a ledge of warped nylium at y 65, its east side dropping 10,
 * lava at 57 to the north-east), the bot where that run's defend began; 14 pearls carried (no stop of the search for the forest
 * it stands in: 9g's, under 14).
 */
const SITE_15C = "15c-z15f-s6-forest";
const REAL_BOT = { x: -2186.3, y: 66, z: 624.5 };
const REAL_SEL = "x=-2226,y=40,z=585,dx=80,dy=64,dz=80";
let realLaid = false;

/** A cell with room for an enderman (3 high, no liquid) over a full block, from 4 over `p` down to 6 under it; null when none. */
function groundNear(p: Vec3Like): Vec3Like | null {
  const open = (c: Vec3): boolean => {
    const b = arena.bot.blockAt(c);
    return !!b && b.boundingBox === "empty" && !/lava|water|fire/.test(b.name);
  };
  for (let dy = 4; dy >= -6; dy--) {
    const c = new Vec3(p.x, p.y + dy, p.z);
    const under = arena.bot.blockAt(c.offset(0, -1, 0));
    if (under?.boundingBox === "block" && open(c) && open(c.offset(0, 1, 0)) && open(c.offset(0, 2, 0))) return { x: c.x, y: c.y, z: c.z };
  }
  return null;
}

/** The real place laid (once, whole), put back as the fixture has it (each rep), the bot where the defend began. */
async function toReal(): Promise<void> {
  const bot = arena.bot;
  const site = readSite(SITE_15C);
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp ${bot.username} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await sleep(1000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)), "the place at the client", 30000);
  if (!realLaid) {
    await laySite(nether, site);
    realLaid = true;
  }
  await patchSite(nether, site, (p) => bot.blockAt(p));
  await nether(`kill @e[type=!minecraft:player,${REAL_SEL}]`).catch(() => undefined);
  await nether(`tp ${bot.username} ${REAL_BOT.x} ${REAL_BOT.y} ${REAL_BOT.z} 45 0`);
  await eventually(() => bot.entity.onGround && bot.entity.position.distanceTo(new Vec3(REAL_BOT.x, REAL_BOT.y, REAL_BOT.z)) < 1, "the bot on the ledge", 15000);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await sleep(1000);
  await nether(`kill @e[type=!minecraft:player,${REAL_SEL}]`).catch(() => undefined);
}

before(async () => {
  arena = await openArena("Ender16rBot");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  endermanCutKnobs.every = true;
  if (arena) {
    setPerception(arena.bot, OPEN);
    setEndRun(arena.bot, false);
  }
  await nether(`kill @e[${ENDERMEN_AROUND}]`).catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`).catch(() => undefined);
  await nether(`forceload remove ${BOX.x0} ${BOX.z0} ${BOX.x1} ${BOX.z1}`).catch(() => undefined);
  if (realLaid) {
    await nether(`kill @e[type=!minecraft:player,${REAL_SEL}]`).catch(() => undefined);
    await unloadSite(nether, readSite(SITE_15C)).catch(() => undefined);
  }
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
  await arena.reset();
  forgetPearlHunt(arena.bot);
  forgetSearch(arena.bot);
  resetWarpedForest(arena.bot);
  resetEndermanWatch(arena.bot);
  setEndRun(arena.bot, true);
  endermanCutKnobs.every = true;
});

async function build(): Promise<void> {
  if (built) return;
  const { x0, x1, y0, y1, z0, z1 } = BOX;
  await nether(`forceload add ${x0} ${z0} ${x1} ${z1}`);
  for (const [a, b] of [[y0, y0], [y1, y1]]) await fillN({ x: x0, y: a, z: z0 }, { x: x1, y: b, z: z1 }, "barrier");
  await fillN({ x: x0, y: y0, z: z0 }, { x: x0, y: y1, z: z1 }, "barrier");
  await fillN({ x: x1, y: y0, z: z0 }, { x: x1, y: y1, z: z1 }, "barrier");
  await fillN({ x: x0, y: y0, z: z0 }, { x: x1, y: y1, z: z0 }, "barrier");
  await fillN({ x: x0, y: y0, z: z1 }, { x: x1, y: y1, z: z1 }, "barrier");
  const mid = S.x + 35;
  await fillN({ x: x0 + 1, y: y0 + 1, z: z0 + 1 }, { x: mid, y: y1 - 1, z: z1 - 1 }, "air");
  await fillN({ x: mid + 1, y: y0 + 1, z: z0 + 1 }, { x: x1 - 1, y: y1 - 1, z: z1 - 1 }, "air");
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`);
  await fillN({ x: x0 + 1, y: S.y - 1, z: z0 + 1 }, { x: x1 - 1, y: S.y - 1, z: z1 - 1 }, "netherrack");
  await fillN(N(45, S.y - 1, -12), N(75, S.y - 1, 12), "warped_nylium");
  await nether(`fillbiome ${S.x + 44} ${S.y - 1} ${S.z - 13} ${S.x + 79} ${S.y + 13} ${S.z + 13} minecraft:warped_forest`);
  for (const f of FUNGI) {
    await fillN({ x: f.x - 1, y: S.y + 5, z: f.z - 1 }, { x: f.x + 1, y: S.y + 6, z: f.z + 1 }, "warped_wart_block");
    await fillN({ x: f.x, y: S.y, z: f.z }, { x: f.x, y: S.y + 4, z: f.z }, "warped_stem");
    await nether(`setblock ${f.x} ${S.y + 6} ${f.z} minecraft:shroomlight`);
  }
  // Across the box at x 30, 12 high, the gap of 3 at its north end (z -13..-11).
  await fillN(N(30, S.y, -10), N(31, S.y + 12, 13), "netherrack");
  built = true;
}

/** The run's Nether kit (z16c-s3's at the case: a golden helmet and iron, an iron sword, 3 shields, 2 boats). */
async function kit(o: { armour?: boolean; meals?: number; rods?: number } = {}): Promise<void> {
  if (o.armour !== false) {
    for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
      await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
    }
  }
  await h.give("iron_sword");
  await h.give("iron_pickaxe");
  // A spare (z16c-s3 carried one in its End kit): else the early gear (earlyGear.ts) makes one of the cobblestone, a chore that cuts the call.
  await h.give("stone_pickaxe");
  await h.give("shield", 3);
  await h.give("oak_boat", 2);
  if ((o.meals ?? 20) > 0) await h.give("cooked_beef", o.meals ?? 20);
  await h.give("cobblestone", 32);
  await h.give("oak_log", 8);
  if ((o.rods ?? 7) > 0) await h.give("blaze_rod", o.rods ?? 7);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield" && (o.armour === false || arena.bot.inventory.slots[5]?.name === "golden_helmet"), "the kit on");
}

async function toStart(): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${S.x + 0.5} ${S.y} ${S.z + 0.5} -90 0`);
  await eventually(
    () => String(bot.game.dimension).includes("nether") && bot.entity.onGround && Math.abs(bot.entity.position.x - (S.x + 0.5)) < 0.4 && Math.abs(bot.entity.position.y - S.y) < 0.3 && bot.blockAt(new Vec3(S.x + 60, S.y - 1, S.z))?.name === "warped_nylium" && bot.blockAt(new Vec3(S.x + 30, S.y + 3, S.z))?.name === "netherrack",
    "at the start, the site at the client",
    30000
  );
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await sleep(1000);
  await nether(`kill @e[${ENDERMEN_AROUND}]`).catch(() => undefined);
  // An earlier rep's pearls and boats lying: not this rep's.
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`).catch(() => undefined);
}

/**
 * The vanilla profile (the run's), and what the open one noted before forgotten: its look through the wall at the start
 * notes the forest (7t's wall case, 13h's review), and the hunt would walk to it with no search.
 */
function vanillaNow(): void {
  setPerception(arena.bot, VANILLA);
  resetWarpedForest(arena.bot);
}

const endermen = (): Entity[] => Object.values(arena.bot.entities).filter((e) => e.name === "enderman" && (e as { health?: number }).health !== 0);

async function summonEnderman(p: Vec3Like, nbt = `{PersistenceRequired:1b,Tags:["${TAG}"]}`): Promise<Entity> {
  const known = new Set(endermen().map((e) => e.id));
  await nether(`summon minecraft:enderman ${p.x + 0.5} ${p.y} ${p.z + 0.5} ${nbt}`);
  let found: Entity | undefined;
  await eventually(() => (found = endermen().find((e) => !known.has(e.id))) !== undefined, `the enderman at ${p.x},${p.y},${p.z}`, 8000);
  return found!;
}

interface Rep {
  case: string;
  arm: string;
  seconds: number;
  calls: number;
  cuts: string[];
  reactions: string[];
  /** The enderman killed, by which reaction ("endermen" the watcher's, else the reflex that did), and when (s). */
  killed: boolean;
  killedBy: string | null;
  killedAt: number | null;
  pearls: number;
  boats: number;
  lowest: number;
  died: boolean;
  /** The case's own end: the forest reached (hunt), arrived (goto), the search's end (fortress). */
  done: string;
  held: string[];
  /** "ahead": where the enderman came (from S) and where the bot was, when (s). */
  summoned?: { at: { x: number; z: number }; bot: { x: number; z: number }; s: number };
  /** The search's trail (fortressSearch.ts): its lines, and its "legs again" (a search begun anew: none wanted after a cut). */
  search: { lines: number; legsAgain: number };
}

/**
 * One program as the model calls it: run, and again whenever a reflex cut it, until `finished` says it is over or `ms`
 * passed. The enderman summoned once the first call is in flight. The Nether's own mobs swept every 3 s.
 */
async function measure(label: { case: string; arm: string }, code: string, call: string, spot: Vec3Like | "ahead", ms: number, finished: (r: { status: string; value?: unknown }) => string | null, extra: { watchDone?: () => string | null; nbt?: string; real?: boolean } = {}): Promise<Rep> {
  const bot = arena.bot;
  const { watchDone, nbt, real } = extra;
  const sel = real ? REAL_SEL : BOX_SEL;
  endermanCutKnobs.every = label.arm === "fix";
  const rep: Rep = { ...label, seconds: 0, calls: 0, cuts: [], reactions: [], killed: false, killedBy: null, killedAt: null, pearls: 0, boats: 0, lowest: bot.health, died: false, done: "", held: [], search: { lines: 0, legsAgain: 0 } };
  const t0 = Date.now();
  const onStart = (d: { name: string; why: string }): void => {
    if (rep.reactions.length < 40) rep.reactions.push(`${r1((Date.now() - t0) / 1000)}s ${d.name}: ${d.why.slice(0, 150)}`);
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    if (rep.reactions.length < 40) rep.reactions.push(`${r1((Date.now() - t0) / 1000)}s end ${d.name}: ${d.outcome.slice(0, 200)}`);
  };
  const onHealth = (): void => {
    rep.lowest = Math.min(rep.lowest, bot.health);
  };
  const onTrail = (line: string): void => {
    rep.search.lines += 1;
    if (/legs again/.test(line)) rep.search.legsAgain += 1;
  };
  const deathsBefore = deaths;
  bot.on("fortress_search" as never, onTrail as never);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("health", onHealth);
  // 16r: the endermen the forest's biome spawns too (ENDER16R_WILD=1 keeps them: a forest's own seen through the gap before it is reached).
  const sweep = setInterval(() => {
    void nether(`kill @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:enderman,type=!#minecraft:boat,${sel}]`).catch(() => undefined);
    if (process.env.ENDER16R_WILD !== "1") void nether(`kill @e[type=minecraft:enderman,tag=!${TAG},${sel}]`).catch(() => undefined);
  }, 3000);
  let target: Entity | null = null;
  let current = "";
  const killWatch = setInterval(() => {
    if (!target || rep.killed) return;
    const e = bot.entities[target.id];
    if (!e || (e as { health?: number }).health === 0) {
      rep.killed = true;
      rep.killedAt = r1((Date.now() - t0) / 1000);
      rep.killedBy = arena.body.reflexes.reacting ?? current ?? null;
    }
  }, 100);
  let doneWatch: ReturnType<typeof setInterval> | null = null;
  arena.body.reflexes.start();
  try {
    let first = true;
    while (Date.now() - t0 < ms && deaths === deathsBefore && !rep.done) {
      rep.calls += 1;
      const running = arena.body.runProgram(code, { timeoutMs: Math.min(600_000, ms - (Date.now() - t0) + 5000) });
      current = `program ${call}`;
      if (first) {
        first = false;
        await eventually(() => callsInFlight(bot).includes(call), `the ${call} under way`, 15000);
        // "ahead": once the call has walked 6 from the start, 16 further on its way and 4 aside, on the near side of the wall.
        let at: Vec3Like = spot === "ahead" ? N(16, S.y, 0) : spot;
        if (spot === "ahead") {
          const from = bot.entity.position.clone();
          await eventually(() => Math.hypot(bot.entity.position.x - from.x, bot.entity.position.z - from.z) >= 6, "the call walking", 30000).catch(() => undefined);
          const p = bot.entity.position;
          // No walk in 30 s (a pillar look, a long plan): east, the box's way.
          const d = Math.hypot(p.x - from.x, p.z - from.z);
          const ux = d >= 3 ? (p.x - from.x) / d : 1;
          const uz = d >= 3 ? (p.z - from.z) / d : 0;
          if (real) {
            // The real place: the ground under that spot (a cell with room for an enderman, 3 high, over a full block).
            at = groundNear({ x: Math.floor(p.x + 16 * ux - 4 * uz), y: Math.floor(p.y), z: Math.floor(p.z + 16 * uz + 4 * ux) }) ?? { x: Math.floor(p.x + 12 * ux), y: Math.floor(p.y), z: Math.floor(p.z + 12 * uz) };
            rep.summoned = { at: { x: at.x, z: at.z }, bot: { x: r1(p.x), z: r1(p.z) }, s: r1((Date.now() - t0) / 1000) };
          } else {
            at = { x: Math.round(Math.min(S.x + 27, Math.max(S.x - 8, p.x + 16 * ux - 4 * uz))), y: S.y, z: Math.round(Math.min(S.z + 12, Math.max(S.z - 12, p.z + 16 * uz + 4 * ux))) };
            rep.summoned = { at: { x: at.x - S.x, z: at.z - S.z }, bot: { x: r1(p.x - S.x), z: r1(p.z - S.z) }, s: r1((Date.now() - t0) / 1000) };
          }
        }
        target = await summonEnderman(at, nbt);
        if (watchDone) {
          doneWatch = setInterval(() => {
            const why = watchDone();
            if (why && !rep.done) {
              rep.done = why;
              arena.body.interrupt(`16r: ${why}`);
            }
          }, 250);
        }
      }
      const r = await running;
      current = "";
      if (rep.done) break;
      const end = finished(r);
      if (end) {
        rep.done = end;
        break;
      }
      rep.cuts.push(`${r1((Date.now() - t0) / 1000)}s ${r.status}: ${r.error ? `${r.error.code}: ${r.error.message.slice(0, 140)}` : JSON.stringify(r.value).slice(0, 140)}`);
      // The model's turn, short; the reactions that cut it end first (the body waits for them anyway).
      await sleep(500);
    }
    await eventually(() => arena.body.reflexes.reacting === null, "the reactions over", 30000).catch(() => undefined);
  } finally {
    clearInterval(sweep);
    clearInterval(killWatch);
    if (doneWatch) clearInterval(doneWatch);
    bot.removeListener("fortress_search" as never, onTrail as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("health", onHealth);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    endermanCutKnobs.every = true;
  }
  rep.died = deaths !== deathsBefore;
  rep.seconds = r1((Date.now() - t0) / 1000);
  rep.pearls = bot.inventory.items().filter((i) => i.name === "ender_pearl").reduce((n, i) => n + i.count, 0);
  rep.boats = boatCount(bot);
  rep.lowest = r1(rep.lowest);
  rep.held = heldLog(bot).slice(-6);
  if (!rep.killed && target && !bot.entities[target.id]) rep.killed = true;
  console.log(`ROW16R ${JSON.stringify(rep)}`);
  return rep;
}

const cutInto = (rep: Rep, call: string): boolean => rep.reactions.some((x) => x.includes(" endermen: ") && x.includes(`cutting into the program's ${call}`));

describe("16r: the enderman watcher into every program while it is safe", () => {
  for (let rep = 1; rep <= REPS; rep++) {
    for (const arm of ARMS) {
      test(`hunt ${arm} ${rep}: mc.pearlHunt's search before a forest, a calm enderman 15 off on the way`, { skip: !want("hunt"), timeout: 600_000 }, async () => {
        await build();
        await kit();
        await toStart();
        vanillaNow();
        let row: Rep;
        try {
          row = await measure({ case: "hunt", arm }, `return await mc.pearlHunt({ pearls: 14, minutes: 6, portal: { x: ${S.x}, y: ${S.y}, z: ${S.z} } });`, "pearlHunt", FIXED ? N(14, S.y, -5) : "ahead", 300_000, (r) => (r.status === "ok" ? `the hunt ended: ${JSON.stringify((r.value as { stoppedBecause?: string })?.stoppedBecause)}` : null), { watchDone: () => (arena.bot.entity.position.x >= PAST_WALL ? "past the wall: the forest reached" : null) });
        } finally {
          setPerception(arena.bot, OPEN);
        }
        assert.ok(!row.died, "alive");
        assert.equal(row.boats, 2, "both boats back");
        if (arm === "fix") assert.ok(cutInto(row, "pearlHunt") && row.killed, `the watcher cut the search for it and killed it: ${JSON.stringify(row)}`);
        else assert.ok(!cutInto(row, "pearlHunt"), `the line never cuts mc.pearlHunt: ${JSON.stringify(row)}`);
      });
    }
  }

  for (let rep = 1; rep <= REPS; rep++) {
    for (const arm of ARMS) {
      test(`goto ${arm} ${rep}: a walk across the near side past a calm enderman (the line cuts it too)`, { skip: !want("goto"), timeout: 300_000 }, async () => {
        await build();
        await kit();
        await toStart();
        vanillaNow();
        const goal = N(26, S.y, 9);
        let row: Rep;
        try {
          row = await measure({ case: "goto", arm }, `return await mc.goTo({ x: ${goal.x}, y: ${goal.y}, z: ${goal.z} }, { range: 1, timeoutMs: 40000 });`, "goTo", N(12, S.y, -3), 150_000, (r) => (r.status === "ok" ? "arrived" : null));
        } finally {
          setPerception(arena.bot, OPEN);
        }
        assert.ok(!row.died, "alive");
        assert.equal(row.done, "arrived", JSON.stringify(row));
        assert.ok(cutInto(row, "goTo"), `cut in either arm: ${JSON.stringify(row)}`);
      });
    }
  }

  for (let rep = 1; rep <= REPS; rep++) {
    for (const arm of ARMS) {
      test(`fortress ${arm} ${rep}: mc.findFortress searching, a calm enderman 14 off`, { skip: !want("fortress"), timeout: 600_000 }, async () => {
        await build();
        await kit({ rods: 0 });
        await toStart();
        vanillaNow();
        let row: Rep;
        try {
          row = await measure({ case: "fortress", arm }, "return await mc.findFortress({ maxSeconds: 60 });", "findFortress", FIXED ? N(14, S.y, 1) : "ahead", 240_000, (r) => (r.status === "ok" ? `the search ended: ${JSON.stringify((r.value as { stoppedBecause?: string; found?: boolean })?.stoppedBecause ?? (r.value as { found?: boolean })?.found)}` : null));
        } finally {
          setPerception(arena.bot, OPEN);
        }
        assert.ok(!row.died, "alive");
        assert.equal(row.boats, 2, "both boats back");
        if (arm === "fix") assert.ok(cutInto(row, "findFortress") && row.killed, `the watcher cut the search for it and killed it: ${JSON.stringify(row)}`);
        else assert.ok(!cutInto(row, "findFortress"), `the line never cuts mc.findFortress: ${JSON.stringify(row)}`);
      });
    }
  }

  for (let rep = 1; rep <= REPS; rep++) {
    for (const arm of ARMS) {
      test(`real ${arm} ${rep}: z15f-s6's place (a forest ledge, its drop and lava), mc.findFortress searching, a calm enderman ahead`, { skip: !want("real"), timeout: 600_000 }, async () => {
        await kit({ rods: 0 });
        await h.give("ender_pearl", 14);
        await toReal();
        vanillaNow();
        let row: Rep;
        try {
          row = await measure({ case: "real", arm }, "return await mc.findFortress({ maxSeconds: 40 });", "findFortress", "ahead", 150_000, (r) => (r.status === "ok" ? `the search ended: ${JSON.stringify((r.value as { stoppedBecause?: string })?.stoppedBecause ?? (r.value as { found?: boolean })?.found)}` : null), { real: true });
        } finally {
          setPerception(arena.bot, OPEN);
        }
        assert.ok(!row.died, "alive");
        assert.equal(row.boats, 2, "both boats back");
        if (arm === "line") assert.ok(!cutInto(row, "findFortress"), `the line never cuts mc.findFortress: ${JSON.stringify(row)}`);
      });
    }
  }

  // The conditions failing in a call the line never cut, the enderman held where it stands (NoAI: it does not walk off from
  // the zombie or out of sight); every reaction's start with the health then and the seconds since the hurt.
  const heldCases: Array<{ name: string; call: string; code: string; setup: () => Promise<void> }> = [
    {
      name: "a zombie by it, in sight 12 off",
      call: "findFortress",
      code: "return await mc.findFortress({ maxSeconds: 20 });",
      setup: async () => {
        await kit({ rods: 0 });
        await toStart();
        await nether(`summon minecraft:zombie ${S.x + 12.5} ${S.y} ${S.z + 3.5} {NoAI:1b,PersistenceRequired:1b,Tags:["${TAG}"]}`);
        await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "zombie"), "the zombie", 8000);
      }
    },
    {
      name: "health 10 (hurt), food 15, nothing to eat",
      call: "findFortress",
      code: "return await mc.findFortress({ maxSeconds: 20 });",
      setup: async () => {
        // No meal: the health stays at 10 (no regeneration under 18); the search's stop for food at the way back's mark (14h)
        // off for it (netherOutKnobs "fixed"), its own stop for the health is at 8.
        netherOutKnobs.mark = "fixed";
        await kit({ rods: 0, meals: 0 });
        await toStart();
        await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
        await eventually(() => arena.bot.food <= 15, "food down", 15000);
        await arena.cmd("effect clear {bot} minecraft:hunger");
        await arena.cmd(`damage {bot} ${Math.round(arena.bot.health - 10)} minecraft:generic`);
        await eventually(() => arena.bot.health <= 10.5, "health 10");
        hurtAt = Date.now();
        // Faced east again (the idle looks turned it while the hunger worked): the enderman comes in front of it.
        await nether(`tp ${arena.bot.username} ${S.x + 0.5} ${S.y} ${S.z + 0.5} -90 0`);
        await sleep(500);
      }
    },
    {
      name: "no armour worn",
      call: "findFortress",
      code: "return await mc.findFortress({ maxSeconds: 20 });",
      setup: async () => {
        await kit({ rods: 0, armour: false });
        await toStart();
      }
    }
  ];
  let hurtAt = 0;
  for (const c of heldCases) {
    test(`held (fix): mc.${c.call} with a calm enderman 12 off and ${c.name}: no hunt while it holds`, { skip: !want("held") || !ARMS.includes("fix"), timeout: 300_000 }, async () => {
      await build();
      hurtAt = 0;
      await c.setup();
      vanillaNow();
      const starts: Array<{ health: number; sinceHurt: number | null }> = [];
      const onStart = (d: { name: string }): void => {
        if (d.name === "endermen") starts.push({ health: r1(arena.bot.health), sinceHurt: hurtAt ? r1((Date.now() - hurtAt) / 1000) : null });
      };
      arena.bot.on("reaction_start" as never, onStart as never);
      let row: Rep;
      try {
        // Run again until the window ends (a search that ends early, as the model would call it again).
        row = await measure({ case: `held: ${c.name}`, arm: "fix" }, c.code, c.call, N(12, S.y, 0), 25_000, () => null, { nbt: `{PersistenceRequired:1b,NoAI:1b,Tags:["${TAG}"]}` });
      } finally {
        netherOutKnobs.mark = "way";
        arena.bot.removeListener("reaction_start" as never, onStart as never);
        setPerception(arena.bot, OPEN);
        await nether(`kill @e[type=minecraft:zombie,${BOX_SEL}]`).catch(() => undefined);
      }
      console.log(`HELD16R ${JSON.stringify({ case: c.name, starts, held: row.held })}`);
      if (c.name.startsWith("health")) assert.ok(starts.every((x) => x.health >= 16 && (x.sinceHurt ?? 99) >= 10), `a hunt only at 16 or more, 10 s after the hurt: ${JSON.stringify({ starts, row })}`);
      else assert.equal(starts.length, 0, `no hunt: ${JSON.stringify(row)}`);
    });
  }
});
