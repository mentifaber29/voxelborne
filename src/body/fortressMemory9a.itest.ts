// 9a: the fortress search that never left its own ground. Three z1 runs on 6f4ef81 spent 145 to 190 minutes in the
// Nether, called mc.findFortress 35 to 49 times, 5 to 11 of them with `{ direction, fresh: true }` in changing
// directions, and never got more than 168 to 455 blocks from where they came in (none of 210 legs ran its length: each
// turned on a stall, many at one spot). Here, from a Nether column whose nearest fortress is 870 to 1,009 off (the
// arrival as by a portal, n4's setup), the same pattern of calls for a fixed time: a call, `fresh` north, a call,
// `fresh` east, south-east and west (z5d's calls at 164 to 174 minutes), each a sixth of the time. Measured, the same
// on the line's tree and the fix's (this file in both): the farthest from the start, the 16-by-16 cells the feet passed
// (new ground walked), the ground in sight (the cells within 48 of the way, every 2 s), the returns (a cell entered
// again 60 s or more after it was left) and the share of the time on ground walked a minute before, the legs turned
// with no way along them (best progress under 12) and those at the spot of the turn before (within 8), the restarts
// of the legs, the decisions; with FORTRESS_MEMORY_MODEL=1 the brain's navigator with the real model (its decisions,
// images and tokens, per hour of search). Printed: one MEMORY9A line of JSON per start, the trail to
// FORTRESS_MEMORY_OUT (a directory) when set. FORTRESS_MEMORY_SECONDS (default 720), FORTRESS_MEMORY_STARTS ("x,z;x,z",
// empty for none).
// With FORTRESS_MEMORY_WARPED=1 also: a warped forest in sight on the fortress search (the start at 31000,9000 lies by
// one) is kept for the pearl hunt (warpedSightings, what mc.pearlHunt goes to) and named in the result's signs.
// Also with FORTRESS_MEMORY_WARPED=1: a call cut by its own signal, as 9g's stop for a warped forest cuts it (forestFirst.ts)
// and a reflex does: the memory kept where it stood; the next call 200 blocks off (where the hunt took the bot) starts its
// legs again there with the ground and the vantages searched before kept (the line's 160 rule made a new memory).
// FORTRESS_MEMORY_DIRECTIONS=least: each `fresh` call's direction the last result's leastSearchedWays[0] (as the pack
// tells the model: one of them), where the tree gives it (the fix); z5d's own directions otherwise (the line).
// Needs a running server (npm run server:up); servers in the pool by MC_SERVER.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { loadBrainConfig } from "../brain/config";
import { OpenAiClient } from "../brain/llm/openaiClient";
import { ModelNavigator } from "../brain/navigator";
import { arriveAsByPortal } from "../eval/setup";
import { findFortress, forgetSearch, type FindFortressOptions, type FindFortressResult } from "./fortressSearch";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setSearchNavigator } from "./searchChoice";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { holdWhile } from "./testing/walkProfile";
import { resetWarpedForest, warpedSightings } from "./warpedForest";

// 13k: the Nether search asks the navigator only with MC_NETHER_NAVIGATOR=model (the owner's word); this file tests it.
process.env.MC_NETHER_NAVIGATOR ??= "model";

let arena: Arena;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const SECONDS = Number(process.env.FORTRESS_MEMORY_SECONDS ?? 720);
const MODEL = process.env.FORTRESS_MEMORY_MODEL === "1";
const OUT = process.env.FORTRESS_MEMORY_OUT ?? "";
const LABEL = process.env.FORTRESS_MEMORY_LABEL ?? (MODEL ? "model" : "rule");
/** 5p's n4 starts with the nearest fortress 968 and 1,009 off, and one at 870 (all three by locate on server 7). */
const STARTS: Array<{ x: number; z: number }> = (process.env.FORTRESS_MEMORY_STARTS ?? "-19962,2977;-6144,-9217;31000,9000").split(";").filter(Boolean).map((s) => {
  const [x, z] = s.split(",").map(Number);
  return { x, z };
});
/**
 * z5d's pattern at 164 to 174 minutes: a call, then `fresh` with the model's changing directions; FORTRESS_MEMORY_CALLS=8
 * two more of its run (a call, `fresh` south), for a longer time.
 */
const CALLS: FindFortressOptions[] = [{}, { direction: "north", fresh: true }, {}, { direction: "east", fresh: true }, { direction: "south-east", fresh: true }, { direction: "west", fresh: true }, {}, { direction: "south", fresh: true }].slice(0, Number(process.env.FORTRESS_MEMORY_CALLS ?? 6));

before(async () => {
  arena = await openArena("FortMemBot");
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(2000);
  await arena?.close();
});

async function kit(): Promise<void> {
  await arena.cmd("clear {bot}");
  await arena.cmd(`effect give {bot} minecraft:fire_resistance ${SECONDS + 180} 0 true`);
  await arena.cmd(`effect give {bot} minecraft:resistance ${SECONDS + 180} 4 true`);
  await arena.cmd(`effect give {bot} minecraft:saturation ${SECONDS + 180} 0 true`);
  await arena.cmd("give {bot} minecraft:iron_pickaxe 1");
  await arena.cmd("give {bot} minecraft:cobblestone 64");
  await eventually(() => inventoryCount(arena.bot, "cobblestone") === 64, "the kit", 10000);
}

const cellOf = (x: number, z: number): string => `${Math.floor(x / 16)},${Math.floor(z / 16)}`;

interface Round {
  call: number;
  x: number;
  z: number;
  leg: number;
  progress: number;
}

/**
 * The legs' turns from the trail's round lines (the same on both trees): those with no way along the leg (best progress
 * under 12), those at the spot of the turn before, the restarts. The round a leg turns in prints the old leg's progress
 * with the new leg's number.
 */
function legStats(rounds: readonly Round[]): { turns: number; turnsAt0: number; turnsAtSameSpot: number; restarts: number } {
  let turns = 0;
  let turnsAt0 = 0;
  let turnsAtSameSpot = 0;
  let restarts = 0;
  let best = -Infinity;
  let lastTurn: Round | null = null;
  for (let i = 0; i < rounds.length; i++) {
    const r = rounds[i];
    const prev = rounds[i - 1];
    if (!prev || prev.call !== r.call) {
      // A call's first round at leg 1, 0 along it: the legs started again (a call that goes on prints its progress).
      if (r.leg === 1 && r.progress <= 0) restarts++;
      best = r.progress;
      lastTurn = r;
      continue;
    }
    if (r.leg > prev.leg) {
      turns++;
      if (Math.max(best, prev.progress, r.progress) < 12) turnsAt0++;
      if (lastTurn && Math.hypot(lastTurn.x - r.x, lastTurn.z - r.z) < 8) turnsAtSameSpot++;
      lastTurn = r;
      best = -Infinity;
    } else if (r.leg < prev.leg) {
      restarts += r.leg === 1 ? 1 : 0;
      lastTurn = r;
      best = -Infinity;
    } else best = Math.max(best, r.progress);
  }
  return { turns, turnsAt0, turnsAtSameSpot, restarts };
}

describe("9a: the fortress search's memory over a stay of many calls, far from any fortress", () => {
  const lines: string[] = [];
  after(() => {
    for (const l of lines) console.log(l);
  });
  for (const column of STARTS) {
    test(`from ${column.x},${column.z}: ${SECONDS} s of z5d's calls (${LABEL})`, async () => {
      await arena.reset();
      await arena.cmd("effect give {bot} minecraft:resistance 60 4 true");
      await arena.cmd("effect give {bot} minecraft:fire_resistance 60 0 true");
      const why = await arriveAsByPortal(arena.bot, (c) => arena.cmd(c), column);
      assert.equal(why, null, `the arrival by ${column.x},${column.z}`);
      await kit();
      const bot = arena.bot;
      const start = bot.entity.position.clone();
      await nether(`kill @e[type=!minecraft:player,distance=..48,x=${Math.floor(start.x)},y=${Math.floor(start.y)},z=${Math.floor(start.z)}]`);
      forgetSearch(bot);
      await sleep(3000);
      // The ground: the cells the feet passed (first entered, last left), the returns, the cells within 48 of the way.
      const t0 = Date.now();
      const firstIn = new Map<string, number>();
      const leftAt = new Map<string, number>();
      const swath = new Set<string>();
      let current = cellOf(start.x, start.z);
      firstIn.set(current, t0);
      let returns = 0;
      let samples = 0;
      let onOldGround = 0;
      let farthest = 0;
      let ticks = 0;
      const sampler = setInterval(() => {
        const p = bot.entity.position;
        const now = Date.now();
        farthest = Math.max(farthest, Math.hypot(p.x - start.x, p.z - start.z));
        const c = cellOf(p.x, p.z);
        if (c !== current) {
          leftAt.set(current, now);
          const left = leftAt.get(c);
          if (left !== undefined && now - left >= 60_000) returns++;
          if (!firstIn.has(c)) firstIn.set(c, now);
          current = c;
        }
        if (ticks++ % 4 === 0) {
          samples++;
          if (now - (firstIn.get(c) ?? now) >= 60_000) onOldGround++;
          for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) if (Math.hypot(dx * 16, dz * 16) <= 48) swath.add(cellOf(p.x + dx * 16, p.z + dz * 16));
        }
      }, 500);
      // The trail: the rounds (leg, progress), the decisions.
      const trail: string[] = [];
      const rounds: Round[] = [];
      let call = 0;
      const onTrail = (...a: unknown[]): void => {
        const text = String(a[0]);
        trail.push(`${((Date.now() - t0) / 1000).toFixed(1)} [${call}] ${text}`);
        const m = /^round at (-?\d+),(-?\d+),(-?\d+): \d+ floors in sight, leg (\d+) [a-z-]+ (-?\d+) of \d+/.exec(text);
        if (m) rounds.push({ call, x: Number(m[1]), z: Number(m[3]), leg: Number(m[4]), progress: Number(m[5]) });
      };
      bot.on("fortress_search" as never, onTrail as never);
      // The brain's navigator with the real model (the run's own model and effort), counted as the brain counts it.
      const cost = { decisions: 0, images: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
      const stop = new AbortController();
      if (MODEL) {
        const config = loadBrainConfig();
        const llm = new OpenAiClient({ apiKey: config.apiKey, model: config.model, ...(config.reasoningEffort ? { reasoningEffort: config.reasoningEffort } : {}) });
        setSearchNavigator(
          bot,
          new ModelNavigator({
            llm,
            signal: stop.signal,
            count: (usage, images) => {
              cost.decisions += 1;
              cost.images += images;
              cost.inputTokens += usage.inputTokens;
              cost.cachedInputTokens += usage.cachedInputTokens;
              cost.outputTokens += usage.outputTokens;
            },
            trace: () => undefined
          })
        );
      }
      const results: Array<Partial<FindFortressResult> & { error?: string }> = [];
      let worst = 0;
      let found: FindFortressResult | null = null;
      try {
        for (const options of CALLS) {
          call++;
          const left = SECONDS - (Date.now() - t0) / 1000;
          if (left < 15) break;
          const seconds = Math.max(10, Math.min(left, SECONDS / CALLS.length));
          try {
            const last = results[results.length - 1] as { leastSearchedWays?: string[] } | undefined;
            const least = process.env.FORTRESS_MEMORY_DIRECTIONS === "least" && options.fresh ? last?.leastSearchedWays?.[0] : undefined;
            const { value: r, worstMs } = await holdWhile(() => findFortress(arena.body.context(), { ...options, ...(least ? { direction: least } : {}), maxSeconds: seconds }));
            worst = Math.max(worst, worstMs);
            results.push(r);
            if (r.found) {
              found = r;
              break;
            }
          } catch (error) {
            results.push({ error: error instanceof Error ? error.message.slice(0, 160) : String(error) });
          }
        }
      } finally {
        clearInterval(sampler);
        stop.abort();
        setSearchNavigator(bot, null);
        bot.removeListener("fortress_search" as never, onTrail as never);
      }
      const seconds = (Date.now() - t0) / 1000;
      const legs = legStats(rounds);
      const decided = trail.flatMap((l) => {
        const m = /decisions (\d+) \((\d+) by the model\)/.exec(l);
        return m ? [[Number(m[1]), Number(m[2])]] : [];
      });
      const hours = seconds / 3600;
      const record = {
        label: LABEL,
        start: column,
        at: { x: Math.floor(start.x), y: Math.floor(start.y), z: Math.floor(start.z) },
        seconds: Math.round(seconds),
        found: found ? { block: found.block, at: found.at, distance: found.distance } : null,
        farthest: Math.round(farthest),
        walkedCells: firstIn.size,
        swathCells: swath.size,
        returns,
        oldGroundShare: samples > 0 ? Math.round((onOldGround / samples) * 100) / 100 : 0,
        walked: results.reduce((n, r) => n + (r.walked ?? 0), 0),
        rounds: rounds.length,
        ...legs,
        decisions: decided.reduce((n, d) => n + d[0], 0),
        byModel: decided.reduce((n, d) => n + d[1], 0),
        ...(MODEL ? { cost, perHour: { decisions: Math.round(cost.decisions / hours), images: Math.round(cost.images / hours), calls: Math.round((cost.decisions + cost.images) / hours), inputTokens: Math.round(cost.inputTokens / hours), outputTokens: Math.round(cost.outputTokens / hours) } } : {}),
        calls: results.map((r) => (r.error ? `error ${r.error}` : `${r.found ? "found" : r.stoppedBecause} ${r.seconds} s, walked ${r.walked}, leg ${r.leg} ${r.heading}`)),
        loopHeldMs: worst
      };
      const line = `MEMORY9A ${JSON.stringify(record)}`;
      lines.push(line);
      console.log(line);
      if (OUT) {
        fs.mkdirSync(OUT, { recursive: true });
        fs.writeFileSync(path.join(OUT, `${LABEL}_${column.x}_${column.z}.trail.txt`), `${line}\n${trail.join("\n")}\n`);
      }
      assert.ok(worst < 1500, `the event loop held ${worst} ms`);
    });
  }
});

describe("9a: a warped forest seen on the fortress search", () => {
  test("kept for the pearl hunt and named in the result's signs", { skip: process.env.FORTRESS_MEMORY_WARPED !== "1" }, async () => {
    await arena.reset();
    await arena.cmd("effect give {bot} minecraft:resistance 60 4 true");
    await arena.cmd("effect give {bot} minecraft:fire_resistance 60 0 true");
    // By the forest at 31054,45,9000 (seen from the start in the runs of this file).
    const why = await arriveAsByPortal(arena.bot, (c) => arena.cmd(c), { x: 31000, z: 9000 });
    assert.equal(why, null);
    await kit();
    const bot = arena.bot;
    forgetSearch(bot);
    resetWarpedForest(bot);
    await sleep(1000);
    // Only the search's own looks: the body's watcher, every 4 s, may note it too; whichever notes it, it is kept.
    const r = await findFortress(arena.body.context(), { maxSeconds: 30 });
    const kept = warpedSightings(bot);
    console.log(`WARPED9A signs ${JSON.stringify(r.signs)}; kept ${JSON.stringify(kept.map((k) => k.at))}; groundSearched ${r.groundSearched}; leastSearchedWays ${JSON.stringify(r.leastSearchedWays)}`);
    assert.ok(kept.length >= 1, "a forest kept");
    assert.ok(r.signs.some((x) => /^a warped forest seen at -?\d+,-?\d+,-?\d+ \(\d+ blocks [a-z-]+ of here\): kept for mc\.pearlHunt$/.test(x)), r.signs.join(" | "));
    assert.ok((r.groundSearched ?? 0) > 0 && (r.leastSearchedWays ?? []).length > 0);
    // A second call names it no more (it was known before the call).
    const again = await findFortress(arena.body.context(), { maxSeconds: 10 });
    assert.ok(!again.signs.some((x) => x.startsWith("a warped forest seen at") && kept.some((k) => x.includes(`${k.at.x},${k.at.y},${k.at.z}`))), again.signs.join(" | "));
  });
});

describe("9a: the memory over a cut call, as 9g's stop for a warped forest cuts it", () => {
  test("cut by its own signal, then 200 off: the legs again from there, the ground and the vantages searched before kept", { skip: process.env.FORTRESS_MEMORY_WARPED !== "1" }, async () => {
    await arena.reset();
    await arena.cmd("effect give {bot} minecraft:resistance 60 4 true");
    await arena.cmd("effect give {bot} minecraft:fire_resistance 60 0 true");
    const why = await arriveAsByPortal(arena.bot, (c) => arena.cmd(c), { x: -19962, z: 2977 });
    assert.equal(why, null);
    await kit();
    const bot = arena.bot;
    forgetSearch(bot);
    await sleep(1000);
    const lines: string[] = [];
    const onTrail = (...a: unknown[]): void => void lines.push(String(a[0]));
    bot.on("fortress_search" as never, onTrail as never);
    try {
      // The cut: 9g's stop aborts the search's signal (forestFirst.ts), as a reflex's does.
      const stop = new AbortController();
      const timer = setTimeout(() => stop.abort("a warped forest met: its pearls first"), 60_000);
      await assert.rejects(findFortress(arena.body.context(stop.signal), { maxSeconds: 120 }));
      clearTimeout(timer);
      // Where it stood: a call there goes on (no legs again), with what it had searched.
      const there = await findFortress(arena.body.context(), { maxSeconds: 10 });
      assert.ok(!lines.some((l) => l.startsWith("legs again")), lines.filter((l) => l.startsWith("legs again")).join(" | "));
      assert.ok((there.groundSearched ?? 0) > 0 && there.vantagesInSearch > 0, `kept where it stood: ${there.groundSearched} cells, ${there.vantagesInSearch} vantages`);
      // The hunt takes the bot 200 off; the next call starts its legs there and keeps the ground and the vantages.
      const away = { x: Math.floor(bot.entity.position.x) + 200, z: Math.floor(bot.entity.position.z) };
      assert.equal(await arriveAsByPortal(bot, (c) => arena.cmd(c), away), null);
      await sleep(1000);
      const after = await findFortress(arena.body.context(), { maxSeconds: 15 });
      const again = lines.find((l) => l.startsWith("legs again"));
      console.log(`CUT9A there: ${there.groundSearched} cells, ${there.vantagesInSearch} vantages; after 200 off: ${after.groundSearched} cells, ${after.vantagesInSearch} vantages; ${again}`);
      assert.match(again ?? "", /^legs again from .* \(far from where the last call ended\), the ground searched before kept: \d+ cells of 16 searched/);
      assert.ok(after.vantagesInSearch >= there.vantagesInSearch, `the vantages kept: ${there.vantagesInSearch} then ${after.vantagesInSearch}`);
      assert.ok((after.groundSearched ?? 0) >= (there.groundSearched ?? 0), `the ground kept: ${there.groundSearched} then ${after.groundSearched}`);
    } finally {
      bot.removeListener("fortress_search" as never, onTrail as never);
    }
  });
});
