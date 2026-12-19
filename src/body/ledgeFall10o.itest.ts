// Round 10o (docs/phases/10o.md): z10f-s3's death (line 53f2384, server 3, 152.20 min, "tried to swim in lava") at its own
// place, the Nether at (-1375, 47, 2135), laid again from the fixture read on server 3 after the run (10o-z10f-ledge: x -1410
// to -1345, y 26 to 64, z 2100 to 2170). The fortress search's walk back toward R from a dead end at (-1369.5, 51, 2122.5):
// a step one down into a hole on a ledge over the lava sea, the sprint's speed carried the body over the hole's floor's
// edge, its box against the wall south; the plugin's stop before its next dig set it over the open column (x -1375.5) and
// the stop's guard (nav.ts keepTheRecentringOnTheFloor) took the block beyond the box's face for a floor: 15.9 down into
// the lava sea, dead in 6 s.
// Cases (LEDGE10O=stop,walk,steps,hole,escape; LEDGE10O_REPS=n; LEDGE10O_ASSERT=0 logs only):
//   stop    the body as it landed in the hole (-1375.2, 47, 2135.7: 0.1 of its box on the floor, its face on the wall's),
//           the plugin's stop in the plugin's own place among the tick's listeners (edgeStop.itest's way): on the floor?
//   walk    the search's own walk (fortressSearch.ts searchWalk) from the dead end toward R (-1399, 55, 2170), its hop as
//           the search picks it from the floors in sight: falls, lava, death, where it ends;
//   steps   the same walk from the steps 1.6 s before the fall (-1372.5, 46, 2132.5), the run's way up to the hole;
//   hole    from the run's last stop before the hole (-1373.5, 48, 2134.6) to the hop the search picks from the dead end
//           (-1381, 45, 2136): the run's way through the hole and the wall south;
//   escape  in the lava sea where the body came down (-1375.5, 31, 2135.7), full iron and 18 health as in the run (kept
//           alive by regeneration, which none of the ways reads): the ways escape_lava finds, out in the run's 6 s or not.
// Needs a running server (npm run server:up); servers in the pool by MC_SERVER. Its world must be z10f-s3's (server 3).
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { FallTracker } from "./fallLog";
import { hopToward, searchLook, searchWalk, forgetSearch } from "./fortressSearch";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, readSite } from "./testing/siteFixture";

const ONLY = (process.env.LEDGE10O ?? "stop,walk,steps,hole,escape").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.LEDGE10O_REPS ?? 1);
const CHECK = process.env.LEDGE10O_ASSERT !== "0";
const TREE = process.env.LEDGE10O_TREE ?? "fix";

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const at1 = (n: number): number => Math.round(n * 10) / 10;
const fixture = readSite("10o-z10f-ledge");
const K = fixture.kept;
const AREA = `x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 20},dz=${K.z1 - K.z0}`;

const DEAD_END = { x: -1369.5, y: 51, z: 2122.5 };
const STEPS = { x: -1372.5, y: 46, z: 2132.5 };
const R = { x: -1399, y: 55, z: 2170 };
/** The run's 12 ticks still before the hole (the plugin's dig), and the hop the search picks from the dead end. */
const PAUSE = { x: -1373.5, y: 48, z: 2134.6 };
const HOP = { x: -1381, y: 45, z: 2136, floor: "netherrack" };
const LANDED = { x: -1375.2, y: 47, z: 2135.7 };
const IN_LAVA = { x: -1375.5, y: 31.2, z: 2135.7 };

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`LEDGE10O ${TREE} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("LedgeBot");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await nether(`forceload remove ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  await arena.reset();
  forgetSearch(arena.bot);
});

/** The place laid again from the fixture (the bot out of it in the arena meanwhile), its mobs gone. */
async function layThePlace(): Promise<number> {
  const t0 = Date.now();
  await laySite((c) => nether(c), fixture);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`);
  return Math.round((Date.now() - t0) / 1000);
}

/** z10f-s3's kit at 152 min: full iron with the golden helmet, a shield on, stone pickaxes, netherrack, food. */
async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("stone_pickaxe", 3);
  await h.give("diamond_sword");
  await h.give("shield", 3);
  await h.give("netherrack", 64);
  await h.give("cooked_chicken", 11);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
}

async function toPlace(p: Vec3Like, yaw = 0): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
}

type Listener = (...a: unknown[]) => void;

/** As edgeStop.itest's: the plugin's tick listener wrapped so that, once asked, its fullStop follows it in the same tick. */
function stopInThePluginsPlace(): { stopNow: () => void; restore: () => void } {
  const bot = arena.bot;
  const all = bot.listeners("physicsTick") as Listener[];
  const plugin = all.find((f) => f.name === "monitorMovement");
  assert.ok(plugin, "the pathfinder's physicsTick listener (monitorMovement)");
  let pending = false;
  const wrapped: Listener = (...a) => {
    plugin!(...a);
    if (!pending) return;
    pending = false;
    bot.clearControlStates();
    bot.entity.velocity.x = 0;
    bot.entity.velocity.z = 0;
    const cx = Math.floor(bot.entity.position.x) + 0.5;
    const cz = Math.floor(bot.entity.position.z) + 0.5;
    if (Math.abs(bot.entity.position.x - cx) > 0.2) bot.entity.position.x = cx;
    if (Math.abs(bot.entity.position.z - cz) > 0.2) bot.entity.position.z = cz;
  };
  const swap = (from: Listener, to: Listener): void => {
    const list = bot.listeners("physicsTick") as Listener[];
    bot.removeAllListeners("physicsTick");
    for (const f of list) bot.on("physicsTick", f === from ? to : f);
  };
  swap(plugin!, wrapped);
  return { stopNow: () => (pending = true), restore: () => swap(wrapped, plugin!) };
}

/** What a case saw: falls of 5 or more (fallLog's record), lava escapes, reactions, the lowest y, deaths. */
function watch(): { falls: string[]; escapes: string[]; reactions: string[]; search: string[]; kept: string[]; route: string[]; lowest: () => number; died: () => boolean; stop: () => void } {
  const bot = arena.bot;
  const falls: string[] = [];
  const escapes: string[] = [];
  const reactions: string[] = [];
  const search: string[] = [];
  const kept: string[] = [];
  let lowest = bot.entity.position.y;
  const deaths0 = deaths;
  // fallLog's tracker (the run's fall record), on a listener of its own that goes with the case.
  const tracker = new FallTracker();
  const onFallTick = (): void => {
    const e = bot.entity as typeof bot.entity & { isInLava?: boolean; isInWater?: boolean };
    if (!e?.position) return;
    const f = tracker.step({ gap: 50, x: e.position.x, y: e.position.y, z: e.position.z, ground: e.onGround, liquid: e.isInLava ? "lava" : e.isInWater ? "water" : null, keys: "" });
    if (f) falls.push(`${f.blocks} from ${f.from.x},${f.from.y},${f.from.z} to ${f.to.x},${f.to.y},${f.to.z} into ${f.landedIn}`);
  };
  bot.on("physicsTick", onFallTick);
  const onEscape = (what: string): void => void escapes.push(what);
  const onReaction = (d: { name: string; why: string }): void => void reactions.push(`${d.name}: ${String(d.why).slice(0, 80)}`);
  const onSearch = (line: string): void => void search.push(line);
  const onKept = (what: string): void => void kept.push(String(what));
  const route: string[] = [];
  let ticks = 0;
  const onTick = (): void => {
    lowest = Math.min(lowest, bot.entity.position.y);
    // The way, coarse: a cell each time the body's cell changes.
    const c = bot.entity.position.floored();
    const cell = `${c.x},${c.y},${c.z}`;
    if (ticks++ % 2 === 0 && route[route.length - 1] !== cell) route.push(cell);
  };
  bot.on("lava_escape" as never, onEscape as never);
  bot.on("reaction_start" as never, onReaction as never);
  bot.on("fortress_search" as never, onSearch as never);
  bot.on("recentre_kept" as never, onKept as never);
  bot.on("physicsTick", onTick);
  return {
    falls,
    escapes,
    reactions,
    search,
    kept,
    route,
    lowest: () => lowest,
    died: () => deaths > deaths0,
    stop: () => {
      bot.removeListener("physicsTick", onFallTick);
      bot.removeListener("lava_escape" as never, onEscape as never);
      bot.removeListener("reaction_start" as never, onReaction as never);
      bot.removeListener("fortress_search" as never, onSearch as never);
      bot.removeListener("recentre_kept" as never, onKept as never);
      bot.removeListener("physicsTick", onTick);
    }
  };
}

let laid = false;

for (let rep = 1; rep <= REPS; rep++) {
  test(`stop ${rep}: the body as it landed in the hole, its face on the wall's: the plugin's stop keeps it on the hole's floor`, { skip: !want("stop"), timeout: 300_000 }, async () => {
    const bot = arena.bot;
    if (!laid) {
      const s = await layThePlace();
      laid = true;
      console.log(`LEDGE10O laid the place in ${s} s`);
    }
    // Fire resistance: a fall here ends in the lava sea; the test measures the fall, not the burning.
    await arena.cmd("effect give {bot} minecraft:fire_resistance 120 0 true");
    await toPlace(LANDED);
    await eventually(() => bot.entity.onGround, "on the ground", 10000);
    await sleep(600);
    const p0 = bot.entity.position.clone();
    const w = watch();
    const stop = stopInThePluginsPlace();
    try {
      stop.stopNow();
      await sleep(2500);
    } finally {
      stop.restore();
    }
    w.stop();
    const p = bot.entity.position;
    const fell = w.lowest() < LANDED.y - 0.5;
    result("stop", rep, { start: { x: p0.x, y: p0.y, z: p0.z, faceZ: p0.z + 0.3 }, kept: w.kept, fell, lowest: at1(w.lowest()), now: { x: at1(p.x), y: at1(p.y), z: at1(p.z) }, falls: w.falls });
    // Out of the lava sea for the next case.
    await toPlace({ x: -1374.5, y: 47, z: 2135.5 });
    await arena.cmd("effect clear {bot}");
    if (CHECK) {
      assert.equal(p0.z + 0.3, 2136, "the box's face on the wall's (as in the run)");
      assert.ok(!fell, `fell: lowest y ${w.lowest()}`);
      assert.equal(w.kept.length, 1, "the guard took the stop");
      assert.ok(Math.floor(p.x) === -1375 && Math.floor(p.z) === 2135, `on the hole's floor: ${p}`);
    }
  });

  for (const kind of ["walk", "steps", "hole"] as const) {
    test(`${kind} ${rep}: the search's walk toward R from ${kind === "walk" ? "the dead end" : kind === "steps" ? "the steps" : "the run's last stop before the hole, to the dead end's hop"}: never into the lava sea`, { skip: !want(kind), timeout: 400_000 }, async () => {
      const bot = arena.bot;
      const s = await layThePlace();
      laid = true;
      await kit();
      const start = kind === "walk" ? DEAD_END : kind === "steps" ? STEPS : PAUSE;
      await toPlace(start, kind === "walk" ? 135 : 45);
      await eventually(() => bot.entity.onGround, "on the ground", 10000);
      await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
      await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
      await sleep(1000);
      const here = bot.entity.position.clone();
      const look = searchLook(bot);
      // hole: the hop the search picks from the dead end (-1381, 45, 2136), as the walk that fell went (its way through
      // the hole and the wall south toward x -1380), from the run's last stop before the hole.
      const hop = kind === "hole" ? HOP : hopToward(look.floors, here, R, { visited: [], failed: [] });
      const to = hop ?? { x: R.x, y: R.y, z: R.z, floor: "" };
      const w = watch();
      const deaths0 = deaths;
      arena.body.reflexes.start();
      const t0 = Date.now();
      let outcome: Awaited<ReturnType<typeof searchWalk>> | null = null;
      let error: string | null = null;
      try {
        outcome = await searchWalk(arena.body.context(), to, 40_000, true);
      } catch (e) {
        error = e instanceof Error ? `${e.name}: ${e.message.slice(0, 160)}` : String(e);
      } finally {
        // The reflexes a while after the walk: a lava escape runs to its end.
        const until = Date.now() + 4000;
        while (Date.now() < until && deaths === deaths0) await sleep(250);
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
      }
      w.stop();
      const p = bot.entity.position;
      const lava = w.reactions.filter((r) => r.startsWith("escape_lava")).length;
      result(kind, rep, { laidSeconds: s, hop: hop ? { x: hop.x, y: hop.y, z: hop.z } : null, walk: outcome?.error ?? (outcome ? "ok" : error), seconds: Math.round((Date.now() - t0) / 1000), falls: w.falls, lavaEscapes: lava, escapes: w.escapes.slice(0, 4), kept: w.kept.slice(0, 6), route: w.route.join(" "), died: w.died(), lowest: at1(w.lowest()), at: { x: at1(p.x), y: at1(p.y), z: at1(p.z) }, health: at1(bot.health), search: w.search.slice(-2), reactions: w.reactions.slice(0, 6) });
      if (w.died()) await eventually(() => bot.health > 0 && bot.entity !== undefined, "respawned", 20000).catch(() => undefined);
      // The walk digs: the next stop or escape lays the place again.
      laid = false;
      if (CHECK) {
        assert.ok(!w.died(), "alive");
        assert.equal(lava, 0, "never in the lava");
        assert.ok(!w.falls.some((f) => / into lava$/.test(f)), `no fall into lava: ${w.falls.join("; ")}`);
      }
    });
  }

  test(`escape ${rep}: in the lava sea where the body came down: the ways out, and out in the run's 6 s or not`, { skip: !want("escape"), timeout: 300_000 }, async () => {
    const bot = arena.bot;
    if (!laid) {
      await layThePlace();
      laid = true;
    }
    await kit();
    // Over the landing, then into the lava as the body came down (the run: 18.1 health after the first touch).
    await toPlace({ x: IN_LAVA.x, y: 34, z: IN_LAVA.z });
    // Kept alive by regeneration (a heal each tick outdoes the lava; none of the escape's ways reads it).
    await arena.cmd("effect give {bot} minecraft:regeneration 60 10 true");
    const w = watch();
    arena.body.reflexes.start();
    const t0 = Date.now();
    let inLavaAt: number | null = null;
    let outAt: number | null = null;
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      const e = bot.entity as typeof bot.entity & { isInLava?: boolean };
      if (inLavaAt === null && e.isInLava) inLavaAt = Date.now();
      if (inLavaAt !== null && !e.isInLava && bot.entity.onGround) {
        outAt = Date.now();
        break;
      }
      if (inLavaAt !== null && Date.now() - inLavaAt > 12_000) break;
      await sleep(100);
    }
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    w.stop();
    const p = bot.entity.position;
    const outIn = inLavaAt !== null && outAt !== null ? (outAt - inLavaAt) / 1000 : null;
    result("escape", rep, { inLava: inLavaAt !== null, outAfterSeconds: outIn, within6s: outIn !== null && outIn <= 6, escapes: w.escapes.slice(0, 8), at: { x: at1(p.x), y: at1(p.y), z: at1(p.z) }, seconds: Math.round((Date.now() - t0) / 1000) });
    await toPlace({ x: -1374.5, y: 47, z: 2135.5 });
    await arena.cmd("effect clear {bot}");
    if (CHECK) assert.ok(inLavaAt !== null, "in the lava sea");
  });
}
