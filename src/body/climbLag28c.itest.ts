// 28c (docs/phases/28c.md) on z28b's place: the end of the whole run z28b (series z28 on snap-c8d85c7e, 354.28 min), no death:
// the bot kicked with "disconnect.timeout", the process's event loop held 21.5 s inside mc.findStronghold. The search's second
// throw at (-218, -27, 479) crossed the lines at (608, 1792); "day, the bot below ground: up to the surface first, from y -16"
// (dayUp.ts upFirst, gatherFood.ts climbToSurface): the climb's stages towered a shaft one wide at (-212, -17..-9, 487) with the
// stone pickaxe and cobbled deepslate, and at feet -8 (the second stage's end) the loop stopped for 21.5 s.
// The place: fixtures/sites/28c-z28b-shaft (read offline from the run's world, a copy of r.-1.0.mca: x -226..-198, y -30..84,
// z 473..501, as the run left it), laid where it lies on this test server's world (the tests' seed), put back before each rep.
// In the vanilla profile, the reflexes on, mobs off, the run's kit at 354.28 min (its hotbar as it was, the stone pickaxe at 5
// uses), health 20, the run's day (4709); the bot where the hold began, on its pillar at (-211.5, -8, 487.5). Then the run's
// call, upFirst with the search's deadline left then (265 s), cut after CLIMB28C_SECONDS (default 60).
// Measured (one 28C line a rep): the longest hold of the event loop (lag.ts watchLoopLag, 50 ms ticks), the holds over 1 s, a
// kick, the climb's lines and notes, where the bot ended, the call's end. CLIMB28C_PROFILE=<dir>: a CPU profile of each rep's
// call written there (node:inspector), for the function that held the loop.
// Arms (CLIMB28C_ARMS, default "line,fix"):
// - climb: the climb alone. It held the loop 0.2 s at most (2 reps of 60 s, to y 46): the climb is not what held z28b's.
// - line, fix: the climb with the run's trace beside it as the eval runner has it (overlay/recorder.ts's hotbar, held, ...
//   records and the loop's lags, written as they come) into a share that stalls CLIMB28C_STALL_MS (z28b's 21.5 s) from
//   CLIMB28C_STALL_AT s into the climb (8): every append begun then lands at the stall's end, as z25's five runs' did together
//   (trace.ts). line: the trace appended synchronously (EVAL_TRACE_QUEUED=off, z28b's); fix: queued (trace.ts, 28c).
// Measured (docs/phases/28c.md, 4.2), 60 s a rep: climb 218 and 167 ms, on to y 46; a stall of 21.5 s: line 20.7 to 20.9 s,
// kicked 0 of 3, one climb given up at y 4 after it; fix 34 to 61 ms, 71 to 73 records written in the stall, on to y 36 to 43;
// a stall of 30 s (CLIMB28C_STALL_MS=30000): line 29.2 and 29.3 s, kicked 2 of 2 ("lost connection: Timed out", z28b's words);
// fix 32 and 46 ms, 0 of 2. Every trace's records in order.
// Run with: npm run test:file -- --keep src/body/climbLag28c.itest.ts (CLIMB28C_REPS, CLIMB28C_ARMS, CLIMB28C_SECONDS)
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { Session } from "node:inspector/promises";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { forgetWentBelow, upFirst } from "./dayUp";
import { coveredAt } from "./gatherFood";
import { watchLoopLag } from "./lag";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { TraceWriter, type TraceSink } from "../eval/trace";
import { recordOverlay } from "../overlay/recorder";
import os from "node:os";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite } from "./testing/siteFixture";

const NAME = "Climb28cBot";
const SITE = readSite("28c-z28b-shaft");
const K = SITE.kept;
const AREA = `x=${K.x0 - 8},y=${K.y0 - 16},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 32},dz=${K.z1 - K.z0 + 16}`;
/** Where the hold began: on the pillar's top block (-212, -9, 487), the feet's cell (-212, -8, 487). */
const START = { x: -211.5, y: -8, z: 487.5 };
const ARMS = (process.env.CLIMB28C_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.CLIMB28C_REPS ?? 2);
const SECONDS = Number(process.env.CLIMB28C_SECONDS ?? 60);
const PROFILE = process.env.CLIMB28C_PROFILE ?? "";
/** The share's stall: from this far into the climb, this long (z28b's hold: 21514 ms). */
const STALL_AT_MS = Number(process.env.CLIMB28C_STALL_AT ?? 8) * 1000;
const STALL_MS = Number(process.env.CLIMB28C_STALL_MS ?? 21500);
/** The search's deadline left at the hold (maxSeconds 500 from 350.04 min; the hold at 353.95). */
const DEADLINE_MS = 265_000;
/** z28b's time of day at the hold (night_watch 4049 at 353.74 min, 4709 at the kick). */
const DAY = 4100;

let arena: Arena;
let laid = false;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const say = (data: Record<string, unknown>): void => console.log(`28C ${JSON.stringify(data)}`);

before(async () => {
  arena = await openArena(NAME);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  try {
    arena?.body.reflexes.stop();
    if (arena) setPerception(arena.bot, OPEN);
    await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
    await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
    await ow(`forceload remove ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
    await arena?.reset().catch(() => undefined);
    await arena?.close();
  } catch {
    // the bot kicked at the end
  }
});

/** The bot still in the game (a kick of a rep ends it): else joined again. */
async function joined(): Promise<void> {
  const client = (arena.bot as unknown as { _client?: { ended?: boolean; socket?: { destroyed?: boolean } } })._client;
  if (arena.bot.entity && client && !client.ended && !client.socket?.destroyed) return;
  say({ rejoin: "the bot is out of the game (kicked): joins again" });
  try {
    arena.body.reflexes.stop();
    await arena.close();
  } catch {
    // gone already
  }
  await sleep(3000);
  arena = await openArena(NAME);
  setPerception(arena.bot, VANILLA);
}

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** The place as the run left it (laid once whole, then put back cell by cell); no mob, no item. */
async function placeBack(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("gamemode spectator {bot}");
  await ow(`tp {bot} ${START.x} ${K.y1 + 6} ${START.z} 0 0`);
  await eventually(() => bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 120000);
  if (!laid) {
    const t = Date.now();
    const n = await laySite(ow, SITE);
    laid = true;
    say({ laid: n, s: r1((Date.now() - t) / 1000) });
    await sleep(2500);
  }
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  const set = await patchSite(ow, SITE, (p) => bot.blockAt(p));
  await ow(`kill @e[type=minecraft:item,${AREA}]`);
  say({ putBack: set, feet: bot.blockAt(new Vec3(-212, -8, 487))?.name, under: bot.blockAt(new Vec3(-212, -9, 487))?.name, over: bot.blockAt(new Vec3(-212, -6, 487))?.name });
  placedBlocks(bot).length = 0;
}

/** z28b's kit at 354.28 min (its state, hotbar and equipment records), worn and held as there. */
async function kitUp(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  const hotbar = ["netherrack 55", "ender_eye 13", "netherrack 64", "netherrack 3", "stone_pickaxe[damage=126] 1", "cooked_porkchop 7", "netherrack 64", "cobbled_deepslate 12", "cooked_beef 6"];
  for (let i = 0; i < hotbar.length; i++) await arena.cmd(`item replace entity {bot} hotbar.${i} with minecraft:${hotbar[i]}`);
  const rest: Array<[string, number]> = [
    ["string", 7], ["dark_oak_log", 11], ["shield", 1], ["iron_ingot", 4], ["warped_nylium", 2], ["golden_helmet", 1], ["ender_pearl", 4], ["gold_nugget", 44], ["stick", 2],
    ["arrow", 22], ["dark_oak_door", 3], ["bow", 1], ["dark_oak_boat", 2], ["diamond_sword", 1], ["water_bucket", 1], ["feather", 13], ["tuff", 64], ["tuff", 2], ["furnace", 1],
    ["basalt", 1], ["soul_sand", 1], ["smooth_basalt", 1], ["coal", 23], ["gravel", 14], ["diamond_pickaxe", 1], ["netherrack", 64], ["netherrack", 64], ["netherrack", 58]
  ];
  for (const [item, n] of rest) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:iron_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate[damage=166]");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings[damage=164]");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:diamond_boots[damage=112]");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield[damage=71]");
  await eventually(() => bot.inventory.items().some((i) => i.name === "diamond_pickaxe") && bot.inventory.items().some((i) => i.name === "cobbled_deepslate"), "the kit", 15000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  bot.setQuickBarSlot(7);
}

async function placeAt(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("gamemode survival {bot}");
  for (let attempt = 0; ; attempt++) {
    await ow(`tp {bot} ${START.x} ${START.y} ${START.z} 0 0`);
    const there = await eventually(() => Math.abs(bot.entity.position.x - START.x) < 0.3 && Math.abs(bot.entity.position.z - START.z) < 0.3 && Math.abs(bot.entity.position.y - START.y) < 0.1 && bot.entity.onGround, "on the pillar", 5000).then(() => true, () => false);
    if (there) return;
    if (attempt >= 3) throw new Error(`not at the start: at ${bot.entity.position}`);
    await sleep(500);
  }
}

/** A CPU profile of `work` written to PROFILE (when set): the functions that held the loop. */
async function profiled<T>(file: string, work: () => Promise<T>): Promise<T> {
  if (!PROFILE) return work();
  const session = new Session();
  session.connect();
  await session.post("Profiler.enable");
  await session.post("Profiler.setSamplingInterval", { interval: 500 });
  await session.post("Profiler.start");
  try {
    return await work();
  } finally {
    const { profile } = await session.post("Profiler.stop");
    fs.mkdirSync(PROFILE, { recursive: true });
    fs.writeFileSync(path.join(PROFILE, file), JSON.stringify(profile));
    session.disconnect();
  }
}

/** The share stalled from `from` to `to` (epoch ms): an append begun then lands at `to` (trace28c.test.ts's stand-in). */
function stalledShare(from: number, to: number): TraceSink {
  const wait = (): number => {
    const now = Date.now();
    return now >= from && now < to ? to - now : 0;
  };
  return {
    appendSync(file, data) {
      const ms = wait();
      if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
      fs.appendFileSync(file, data);
    },
    append(file, data, done) {
      setTimeout(() => fs.appendFile(file, data, (error) => done(error ?? null)), wait());
    }
  };
}

interface Traced {
  records: number;
  inOrder: boolean;
  inStall: number;
  lags: number[];
}

interface Rep {
  arm: string;
  rep: number;
  maxHoldMs: number;
  holdsOver1s: number;
  kicked: string | null;
  seconds: number;
  ended: string;
  end: string;
  surface: boolean;
  lines: string[];
  trace: Traced | null;
}

async function oneRep(arm: string, rep: number): Promise<Rep> {
  await joined();
  await quiet();
  await placeBack();
  await kitUp();
  await ow(`time set ${DAY}`);
  await placeAt();
  await sleep(1000);
  const bot = arena.bot;
  forgetWentBelow(bot);
  arena.body.reflexes.start();
  let maxHoldMs = 0;
  let holdsOver1s = 0;
  const stopLag = watchLoopLag(
    (lag) => {
      maxHoldMs = Math.max(maxHoldMs, lag.ms);
      if (lag.ms > 1000) holdsOver1s++;
    },
    () => undefined,
    0
  );
  const seen: { kicked: string | null } = { kicked: null };
  const onKick = (reason: unknown): void => void (seen.kicked = typeof reason === "string" ? reason.slice(0, 200) : JSON.stringify(reason).slice(0, 200));
  const onEnd = (why: unknown): void => void (seen.kicked ??= `end: ${String(why).slice(0, 120)}`);
  bot.on("kicked", onKick);
  bot.on("end", onEnd);
  const lines: string[] = [];
  const t0 = Date.now();
  const s = (): number => r1((Date.now() - t0) / 1000);
  const onUp = (data: unknown): void => {
    const line = `${s()} s ${JSON.stringify(data).slice(0, 300)}`;
    lines.push(line);
    console.log(`28C   day_up ${line}`);
  };
  bot.on("day_up" as never, onUp as never);
  // line, fix: the run's trace beside the climb (runner.ts: recordOverlay into the trace, lagTrace.ts's records) into the stalled share.
  const traceFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "climb28c-")), "run-01.jsonl");
  const stallFrom = t0 + STALL_AT_MS;
  const trace = arm === "climb" ? null : new TraceWriter(traceFile, { queued: arm === "fix", sink: stalledShare(stallFrom, stallFrom + STALL_MS) });
  const stopOverlay = trace ? recordOverlay(bot, (type, data) => trace.write(type, data), { t0EpochMs: trace.startedAt }) : null;
  const stopTraceLag = trace
    ? watchLoopLag(
        (lag) => trace.write("loop_lag", { ms: lag.ms, during: lag.during }),
        (worst) => trace.write("loop_lag_minute", { worstMs: worst.ms, during: worst.during })
      )
    : null;
  const stop = new AbortController();
  const cut = setTimeout(() => stop.abort("the rep's time is up"), SECONDS * 1000);
  let ended = "returned";
  try {
    await profiled(`climb28c-${arm}-${rep}.cpuprofile`, () =>
      upFirst(arena.body.context(stop.signal), Date.now() + DEADLINE_MS, (line) => {
        lines.push(`${s()} s step: ${line.slice(0, 300)}`);
        console.log(`28C   step ${s()} s: ${line.slice(0, 300)}`);
      })
    );
  } catch (error) {
    ended = `threw: ${error instanceof Error ? error.message.slice(0, 200) : String(error)}`;
  } finally {
    clearTimeout(cut);
    stopLag();
    stopOverlay?.();
    stopTraceLag?.();
    bot.removeListener("day_up" as never, onUp as never);
    bot.removeListener("kicked", onKick);
    bot.removeListener("end", onEnd);
  }
  const seconds = s();
  const p = bot.entity?.position;
  const surface = !!bot.entity && !coveredAt(bot);
  let traced: Traced | null = null;
  if (trace) {
    await trace.flush();
    const recs = fs.readFileSync(traceFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { t: number; type: string; ms?: number });
    const from = stallFrom - trace.startedAt;
    traced = {
      records: recs.length,
      inOrder: recs.every((x, i) => i === 0 || x.t >= recs[i - 1].t),
      inStall: recs.filter((x) => x.t > from + 100 && x.t < from + STALL_MS - 100).length,
      lags: recs.filter((x) => x.type === "loop_lag" && (x.ms ?? 0) >= 1000).map((x) => x.ms ?? 0)
    };
  }
  const r: Rep = { arm, rep, maxHoldMs, holdsOver1s, kicked: seen.kicked, seconds, ended, end: p ? `(${r1(p.x)}, ${r1(p.y)}, ${r1(p.z)})` : "?", surface, lines: lines.slice(0, 40), trace: traced };
  say({ arm, rep, maxHoldMs, holdsOver1s, kicked: seen.kicked, seconds, ended, end: r.end, surface, trace: traced });
  await quiet().catch(() => undefined);
  return r;
}

for (const arm of ARMS) {
  test(`28c: the climb up from z28b's pillar at (-212, -8, 487), ${arm} (${REPS} reps)`, { timeout: REPS * (SECONDS + 400) * 1000 }, async () => {
    const reps: Rep[] = [];
    for (let rep = 1; rep <= REPS; rep++) reps.push(await oneRep(arm, rep));
    say({ arm, summary: reps.map((r) => ({ rep: r.rep, maxHoldMs: r.maxHoldMs, kicked: r.kicked !== null, end: r.end, surface: r.surface, records: r.trace?.records ?? null, inStall: r.trace?.inStall ?? null })) });
    for (const r of reps) {
      if (arm === "line") assert.ok(r.maxHoldMs >= STALL_MS - 5000, `rep ${r.rep}: the stalled share held the line's loop ${r.maxHoldMs} ms`);
      if (arm !== "fix" && arm !== "climb") continue;
      assert.ok(r.maxHoldMs < 1000, `rep ${r.rep}: the loop held ${r.maxHoldMs} ms`);
      assert.equal(r.kicked, null, `rep ${r.rep}: kicked`);
      if (arm === "fix") {
        assert.ok(r.trace && r.trace.inOrder, `rep ${r.rep}: the trace's records in order`);
        assert.ok(r.trace && r.trace.inStall > 0, `rep ${r.rep}: records written while the share stalled`);
      }
    }
  });
}
