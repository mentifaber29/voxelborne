// Round 9g on the server: what is found first in the Nether comes first, and the pearls kept. The owner, 2026-11-24
// (translated): "in the Nether part he should farm the pearls directly when he finds a warped forest ... pearls may not
// be used afterwards, at least 12 to 14 must always be in the inventory", made clear the same day: "not pearls first,
// but what is found first: if it is a fortress, the fortress with the blaze rods; if in the search for a fortress
// (which is still the task on entering the Nether) he finds a warped forest, he should collect the pearls first."
// z7b-s6 met three forests at 174 to 178 min with 0 rods and 0 pearls inside mc.findFortress calls of 560 s and walked
// on past them.
//
// The site is 7t's (netherPearls7t.itest.ts) moved to x 3400: in the Nether above its roof, a barrier box x -10..80,
// z -14..14 round S, a floor of netherrack, at the east end a warped forest (nylium x 45..75, four huge fungi, a pool of
// lava at a corner, its biome set), endermen summoned in it apart. No fortress (no nether bricks) but in "fortress": the
// bot in the run's Nether kit with 0 rods and 0 pearls, the vanilla profile (in sight only), the reflexes on.
// The file names only what the line has too (no 9g module), so the same file runs on the line for the A/B.
// Cases (PEARLS9G: a comma list; all by default; PEARLS9G_REPS reps, default 1):
//  1. "met": forest met during the search -> hunt now. The forest behind a wall of netherrack across the box (a gap of
//     3 at its north end), out of sight from the start: mc.findFortress({ maxSeconds: 90 }) as the model calls it walks
//     and meets it (z7b-s6's case); the fix stops there (stoppedBecause "warped forest", next the hunt), the line
//     searches on;
//  2. "insight": the same with the forest in sight where the search begins (no wall);
//  3. "fortress": fortress met first -> rods as now. 7t's fortress start (a floor of nether bricks and a fence) under
//     the bot, the forest in sight too: the search finds the fortress, not stopped for the forest;
//  4. "flow": as the model follows the results for 8 minutes from the wall's start: findFortress({ maxSeconds: 120 });
//     its next names mc.pearlHunt: the hunt ({ pearls: 2 }) until it ends other than "time"; then findFortress again
//     (not stopped again). Pearls got, the time to the first, where the bot ends (the fix: on from the forest, not back
//     at the start with the rods still to get);
//  5. "hunt": mc.pearlHunt({ pearls: 2, portal: start }) from the start with 0 rods: the line walks back to the start
//     with the pearls, the fix stays in the forest (the fortress search goes on from there);
//  6. "throw": in an End run (the dragon) before the End, 14 pearls carried: mc.useItem("ender_pearl") refused (14
//     kept); 16 carried: thrown (15 left); the End run off (another task), 14 carried: thrown (13 left).
// Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { setEndRun } from "./bowLock";
import { forgetPearlHunt } from "./pearlHunt";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { forgetSearch } from "./fortressSearch";
import { OPEN, VANILLA, setPerception } from "./perception";
import { resetWarpedForest } from "./warpedForest";

const ONLY = (process.env.PEARLS9G ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.PEARLS9G_REPS ?? 1);
const LABEL = process.env.PEARLS9G_LABEL ?? "";

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;

const S = { x: 3400, y: 150, z: 3400 };
const BOX = { x0: S.x - 10, x1: S.x + 80, y0: S.y - 2, y1: S.y + 14, z0: S.z - 14, z1: S.z + 14 };
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const N = (dx: number, y: number, dz: number): Vec3Like => ({ x: S.x + dx, y, z: S.z + dz });
const fillN = (a: Vec3Like, b: Vec3Like, block: string): Promise<void> => fillIn("the_nether", a, b, `minecraft:${block}`);
const TAG = "pearls9g";
const BOX_SEL = `x=${BOX.x0},y=${BOX.y0},z=${BOX.z0},dx=${BOX.x1 - BOX.x0},dy=${BOX.y1 - BOX.y0 + 20},dz=${BOX.z1 - BOX.z0}`;
const FUNGI = [N(52, 0, -6), N(60, 0, 6), N(68, 0, -3), N(57, 0, 10)];
const SPOTS = [N(50, S.y, -10), N(50, S.y, 9), N(60, S.y, -1), N(70, S.y, -10), N(70, S.y, 4), N(62, S.y, 11), N(56, S.y, -8), N(66, S.y, -6)];

before(async () => {
  arena = await openArena("Pearls9gBot");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  setPerception(arena.bot, OPEN);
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
  // A reset that did not settle (an item picked up as the bot left the Nether) is tried once more.
  await arena.reset().catch(async () => {
    await sleep(3000);
    await arena.reset();
  });
  forgetPearlHunt(arena.bot);
  forgetSearch(arena.bot);
  resetWarpedForest(arena.bot);
});

async function build(wall: boolean, fortress = false): Promise<void> {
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
  // The biome of the rest set back (a run before may have left the forest's biome here: the box is the same).
  await nether(`fillbiome ${x0} ${y0} ${z0} ${S.x + 43} ${y1} ${z1} minecraft:nether_wastes`);
  await fillN(N(45, S.y - 1, -12), N(75, S.y - 1, 12), "warped_nylium");
  await nether(`fillbiome ${S.x + 44} ${S.y - 1} ${S.z - 13} ${S.x + 79} ${S.y + 13} ${S.z + 13} minecraft:warped_forest`);
  for (const f of FUNGI) {
    await fillN({ x: f.x - 1, y: S.y + 5, z: f.z - 1 }, { x: f.x + 1, y: S.y + 6, z: f.z + 1 }, "warped_wart_block");
    await fillN({ x: f.x, y: S.y, z: f.z }, { x: f.x, y: S.y + 4, z: f.z }, "warped_stem");
    await nether(`setblock ${f.x} ${S.y + 6} ${f.z} minecraft:shroomlight`);
  }
  await fillN(N(73, S.y - 1, 10), N(74, S.y - 1, 11), "lava");
  if (wall) await fillN(N(30, S.y, -10), N(31, S.y + 12, 13), "netherrack");
  if (fortress) {
    // 7t's fortress start: a 5 by 5 floor of nether bricks under the bot and a fence along its west side.
    await fillN(N(-2, S.y - 1, -2), N(2, S.y - 1, 2), "nether_bricks");
    await fillN(N(-2, S.y, -2), N(-2, S.y, 2), "nether_brick_fence");
  } else {
    // A fortress case before leaves its bricks at the client now and then (flow 1 after fortress 2 found them at 0.1 s):
    // the start's floor set again, and seen so at the client.
    await fillN(N(-2, S.y - 1, -2), N(2, S.y - 1, 2), "netherrack");
    await fillN(N(-2, S.y, -2), N(-2, S.y, 2), "air");
  }
}

/** The run's Nether kit with no rods (the armour worn by command, the shield in the off hand). */
async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("iron_sword");
  await h.give("iron_pickaxe");
  await h.give("shield", 3);
  await h.give("oak_boat", 2);
  await h.give("cooked_beef", 16);
  await h.give("cobblestone", 32);
  await h.give("netherrack", 64);
  await h.give("oak_log", 8);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield" && arena.bot.inventory.slots[5]?.name === "golden_helmet", "the kit on");
}

async function toStart(fortress = false): Promise<void> {
  const bot = arena.bot;
  // In sight only from the first moment at the start (the open profile, the case before's, sees through the wall).
  setPerception(bot, VANILLA);
  await nether(`tp ${bot.username} ${S.x + 0.5} ${S.y} ${S.z + 0.5} -90 0`);
  await eventually(
    () => String(bot.game.dimension).includes("nether") && bot.entity.onGround && Math.abs(bot.entity.position.x - (S.x + 0.5)) < 0.4 && Math.abs(bot.entity.position.y - S.y) < 0.3 && bot.blockAt(new Vec3(S.x + 60, S.y - 1, S.z))?.name === "warped_nylium" && (bot.blockAt(new Vec3(S.x, S.y - 1, S.z))?.name === "nether_bricks") === fortress && (bot.blockAt(new Vec3(S.x - 2, S.y, S.z))?.name === "nether_brick_fence") === fortress,
    "at the start, the site at the client",
    30000
  );
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  // sight.ts keeps a look round 3 s for the same eye cell: a case begun within 3 s of the one before at the same start read
  // its blocks (flow 1 after fortress 2 found the bricks set back to netherrack, 2.4 s on), and the watcher noted the
  // forest from that look, seen there without the wall. The look's time let run out, then what was noted forgotten.
  await sleep(3500);
  resetWarpedForest(bot);
}

async function summonEndermen(n: number): Promise<void> {
  for (const p of SPOTS.slice(0, n)) await nether(`summon minecraft:enderman ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b,Tags:["${TAG}"]}`);
}

const count = (name: string): number => arena.bot.inventory.items().filter((i) => i.name === name).reduce((n, i) => n + i.count, 0);
const rel = (): string => {
  const p = arena.bot.entity.position;
  return `(${(p.x - S.x).toFixed(1)}, ${p.y.toFixed(1)}, ${(p.z - S.z).toFixed(1)})`;
};
const short = (v: unknown): string => (JSON.stringify(v, (k, x) => (k === "log" || k === "decisions" || k === "open" ? undefined : x)) ?? "").slice(0, 700);

interface Call {
  what: string;
  at: number;
  status: string;
  value?: Record<string, unknown>;
  error?: string;
}

/** The program as the model sends it, with the Nether's own mobs in the box swept every 3 s and the reflexes on. */
async function program(code: string, timeoutMs: number, t0: number, calls: Call[], what: string): Promise<Call> {
  const r = await arena.body.runProgram(code, { timeoutMs });
  const call: Call = { what, at: Math.round((Date.now() - t0) / 1000), status: r.status, ...(r.value && typeof r.value === "object" ? { value: r.value as Record<string, unknown> } : {}), ...(r.error ? { error: `${r.error.code}: ${r.error.message.slice(0, 200)}` } : {}) };
  calls.push(call);
  console.log(`${LABEL} ${what} @${call.at}s ${call.status} ${call.error ?? ""} ${short(call.value)}`);
  return call;
}

async function withSweep<T>(run: () => Promise<T>): Promise<T> {
  const sweep = setInterval(() => void nether(`kill @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:enderman,type=!#minecraft:boat,${BOX_SEL}]`).catch(() => undefined), 3000);
  const lines: string[] = [];
  const onLine = (l: unknown): void => {
    if (lines.length < 200) lines.push(typeof l === "string" ? l : JSON.stringify(l));
  };
  for (const e of ["forest_first", "warped_seen", "pearl_kept"]) arena.bot.on(e as never, onLine as never);
  arena.body.reflexes.start();
  try {
    return await run();
  } finally {
    clearInterval(sweep);
    for (const e of ["forest_first", "warped_seen", "pearl_kept"]) arena.bot.removeListener(e as never, onLine as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    if (lines.length) console.log(`${LABEL} events: ${lines.map((l) => l.slice(0, 200)).join(" | ")}`);
  }
}

describe("9g: what is found first comes first in the Nether; the pearls kept", () => {
  for (let rep = 1; rep <= REPS; rep++) {
    for (const wall of [true, false]) {
      const name = wall ? "met" : "insight";
      test(`${name} ${rep}: forest met during the search -> hunt now: 0 rods, 0 pearls, mc.findFortress with the forest ${wall ? "met on the way behind a wall" : "in sight where it begins"}`, { skip: !want(name), timeout: 600_000 }, async () => {
        await build(wall);
        await kit();
        await toStart();
        await summonEndermen(6);
        setPerception(arena.bot, VANILLA);
        const calls: Call[] = [];
        const t0 = Date.now();
        try {
          await withSweep(() => program("return await mc.findFortress({ maxSeconds: 90 });", 120_000, t0, calls, `${name.toUpperCase()} ${rep} findFortress`));
        } finally {
          setPerception(arena.bot, OPEN);
        }
        const v = calls[0]?.value ?? {};
        console.log(`${LABEL} ${name.toUpperCase()} ${rep} RESULT: stoppedBecause ${String(v.stoppedBecause)}, ${String(v.seconds)} s, walked ${String(v.walked)}, at ${rel()}, alive ${deaths === 0}, next ${String(v.next ?? "-").slice(0, 160)}`);
        assert.equal(calls[0]?.status, "ok", calls[0]?.error);
        assert.equal(v.stoppedBecause, "warped forest", "stopped for the forest");
        assert.match(String(v.next), /mc\.pearlHunt\(\)/);
      });
    }
  }

  for (let rep = 1; rep <= REPS; rep++) {
    test(`fortress ${rep}: fortress met first -> rods as now: nether bricks under the bot, the forest in sight too: the search finds the fortress`, { skip: !want("fortress"), timeout: 600_000 }, async () => {
      await build(false, true);
      await kit();
      await toStart(true);
      await summonEndermen(6);
      setPerception(arena.bot, VANILLA);
      const calls: Call[] = [];
      const t0 = Date.now();
      // The watcher's look first (the forest noted before the search begins), as in a run that saw both.
      await sleep(5000);
      try {
        await withSweep(() => program("return await mc.findFortress({ maxSeconds: 90 });", 120_000, t0, calls, `FORTRESS ${rep} findFortress`));
      } finally {
        setPerception(arena.bot, OPEN);
      }
      const v = calls[0]?.value ?? {};
      console.log(`${LABEL} FORTRESS ${rep} RESULT: found ${String(v.found)} ${String(v.block ?? "")}, stoppedBecause ${String(v.stoppedBecause ?? "-")}, ${String(v.seconds)} s, at ${rel()}`);
      assert.equal(calls[0]?.status, "ok", calls[0]?.error);
      assert.equal(v.found, true, "the fortress found first");
      assert.notEqual(v.stoppedBecause, "warped forest");
    });
  }

  for (let rep = 1; rep <= REPS; rep++) {
    test(`flow ${rep}: the results followed for 8 minutes: the search, the hunt when next says so, the search again`, { skip: !want("flow"), timeout: 900_000 }, async () => {
      await build(true);
      await kit();
      await toStart();
      await summonEndermen(6);
      setPerception(arena.bot, VANILLA);
      const deathsBefore = deaths;
      const calls: Call[] = [];
      const t0 = Date.now();
      const ms = 480_000;
      let firstPearlAt: number | null = null;
      let hunts = 0;
      let searches = 0;
      const onCollect = (): void => {
        if (firstPearlAt === null && count("ender_pearl") > 0) firstPearlAt = Math.round((Date.now() - t0) / 1000);
      };
      const poll = setInterval(onCollect, 1000);
      try {
        await withSweep(async () => {
          let hunting = false;
          while (Date.now() - t0 < ms && deaths === deathsBefore) {
            const left = ms - (Date.now() - t0);
            if (hunting) {
              hunts += 1;
              const c = await program("return await mc.pearlHunt({ pearls: 2 });", Math.min(600_000, left + 5000), t0, calls, `FLOW ${rep} pearlHunt`);
              // As the model does: again while it ends for its time or a reflex cut it; else back to the search.
              if (c.status === "ok" && c.value?.stoppedBecause !== "time") hunting = false;
            } else {
              searches += 1;
              const c = await program("return await mc.findFortress({ maxSeconds: 120 });", Math.min(150_000, left + 5000), t0, calls, `FLOW ${rep} findFortress`);
              if (c.status === "ok" && /mc\.pearlHunt\(\)/.test(String(c.value?.next ?? ""))) hunting = true;
              if (c.status === "ok" && c.value?.found) break;
              // The search over (time, no way on) with nothing new: what the model would read next is the same search.
              if (c.status === "ok" && searches >= 3 && !hunting && count("ender_pearl") >= 2) break;
            }
            await sleep(500);
          }
        });
      } finally {
        clearInterval(poll);
        setPerception(arena.bot, OPEN);
      }
      onCollect();
      const startDistance = arena.bot.entity.position.distanceTo(new Vec3(S.x + 0.5, S.y, S.z + 0.5));
      console.log(`${LABEL} FLOW ${rep} RESULT: pearls ${count("ender_pearl")}, first pearl at ${firstPearlAt ?? "-"} s, ${hunts} hunt calls, ${searches} searches, ${Math.round((Date.now() - t0) / 1000)} s, at ${rel()} (${startDistance.toFixed(0)} from the start), alive ${deaths === deathsBefore}, health ${arena.bot.health.toFixed(1)}`);
      assert.ok(deaths === deathsBefore, "alive");
      assert.ok(count("ender_pearl") >= 2, `2 pearls or more: ${count("ender_pearl")}`);
      const hunt = calls.filter((c) => c.what.includes("pearlHunt") && c.value?.stoppedBecause === "pearls").pop();
      assert.ok(hunt, "a hunt ended with the pearls");
      assert.ok(!((hunt.value?.log as string[] | undefined) ?? []).some((l) => /back to the/.test(l)), "the rods still to get: no walk back");
      assert.match(String(hunt.value?.next), /the fortress search goes on/);
      const after = calls.slice(calls.indexOf(hunt) + 1).find((c) => c.what.includes("findFortress"));
      if (after) assert.notEqual(after.value?.stoppedBecause, "warped forest", "stopped once a visit for a forest: the search after the pearls goes on");
    });
  }

  for (let rep = 1; rep <= REPS; rep++) {
    test(`hunt ${rep}: 0 rods, the hunt for 2 pearls from the start (its portal): back there, or (9g) stays, the search going on from there`, { skip: !want("hunt"), timeout: 900_000 }, async () => {
      await build(false);
      await kit();
      await toStart();
      await summonEndermen(6);
      setPerception(arena.bot, VANILLA);
      const deathsBefore = deaths;
      const calls: Call[] = [];
      const t0 = Date.now();
      try {
        await withSweep(async () => {
          while (Date.now() - t0 < 600_000 && deaths === deathsBefore) {
            const c = await program(`return await mc.pearlHunt({ pearls: 2, portal: { x: ${S.x}, y: ${S.y}, z: ${S.z} } });`, 600_000, t0, calls, `HUNT ${rep} pearlHunt`);
            if (c.status === "ok" && c.value?.stoppedBecause !== "time") break;
            await sleep(500);
          }
        });
      } finally {
        setPerception(arena.bot, OPEN);
      }
      const last = calls[calls.length - 1]?.value ?? {};
      const startDistance = arena.bot.entity.position.distanceTo(new Vec3(S.x + 0.5, S.y, S.z + 0.5));
      console.log(`${LABEL} HUNT ${rep} RESULT: pearls ${count("ender_pearl")}, ${Math.round((Date.now() - t0) / 1000)} s, ${calls.length} calls, stoppedBecause ${String(last.stoppedBecause)}, at ${rel()} (${startDistance.toFixed(0)} from the start), back ${JSON.stringify(last.back)}, next ${String(last.next).slice(0, 200)}, alive ${deaths === deathsBefore}`);
      assert.ok(deaths === deathsBefore, "alive");
      assert.ok(count("ender_pearl") >= 2, `2 pearls or more: ${count("ender_pearl")}`);
      assert.equal(last.stoppedBecause, "pearls");
      assert.ok(startDistance > 20, "not walked back to the start with the rods still to get");
      assert.match(String(last.next), /the fortress search goes on/);
    });
  }

  for (let rep = 1; rep <= REPS; rep++) {
    test(`throw ${rep}: an End run before the End: 14 pearls carried, a throw refused; 16 carried, thrown; not an End run: 14, thrown`, { skip: !want("throw"), timeout: 300_000 }, async () => {
      await build(false);
      await kit();
      await toStart();
      await h.give("ender_pearl", 14);
      await eventually(() => count("ender_pearl") === 14, "14 pearls");
      const calls: Call[] = [];
      const t0 = Date.now();
      const toward = `{ x: ${S.x + 12}, y: ${S.y}, z: ${S.z} }`;
      const thrown = (what: string): Promise<Call> => withSweep(() => program(`return await mc.useItem("ender_pearl", { toward: ${toward} });`, 30_000, t0, calls, `THROW ${rep} ${what}`));
      // The brain sets it for a goal that names the dragon (bowLock.ts); the line has the same flag.
      setEndRun(arena.bot, true);
      let kept: Call;
      let beyond: Call;
      let other: Call;
      let after14: number;
      let after16: number;
      let moved: number;
      try {
        kept = await thrown("End run, 14");
        await sleep(1500);
        after14 = count("ender_pearl");
        await h.give("ender_pearl", 2);
        await eventually(() => count("ender_pearl") === after14 + 2, "2 more");
        const from = arena.bot.entity.position.clone();
        beyond = await thrown(`End run, ${after14 + 2}`);
        await sleep(2500);
        moved = arena.bot.entity.position.distanceTo(from);
        after16 = count("ender_pearl");
      } finally {
        setEndRun(arena.bot, false);
      }
      // Another task: no floor. Down to 14 first (one more given away by command), then a throw.
      await arena.cmd(`clear {bot} minecraft:ender_pearl ${Math.max(0, count("ender_pearl") - 14)}`);
      await eventually(() => count("ender_pearl") === 14, "14 again");
      other = await thrown("not an End run, 14");
      await sleep(2500);
      const afterOther = count("ender_pearl");
      console.log(`${LABEL} THROW ${rep} RESULT: End run with 14: ${kept.status} ${kept.error ?? ""}, ${after14} left; with ${after14 + 2}: ${beyond.status} ${beyond.error ?? ""}, ${after16} left, moved ${moved.toFixed(1)}; not an End run with 14: ${other.status} ${other.error ?? ""}, ${afterOther} left`);
      assert.equal(kept.status, "error");
      assert.match(kept.error ?? "", /^missing_item: ender_pearl not thrown: you carry 14 ender pearls/);
      assert.equal(after14, 14, "none spent");
      // A pearl's landing now and then brings an endermite, and the defend reflex cuts the program after the throw: the
      // pearls carried tell whether it went (rep 3 of the first run).
      const wentOrCut = (c: Call): boolean => c.status === "ok" || (c.status === "interrupted" && /reflex/.test(c.error ?? ""));
      assert.ok(wentOrCut(beyond), beyond.error);
      assert.equal(after16, 15, "one thrown of 16");
      assert.ok(wentOrCut(other), other.error);
      assert.equal(afterOther, 13, "not an End run: thrown under 14");
    });
  }
});
