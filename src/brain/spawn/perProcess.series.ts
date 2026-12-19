// mp1: how many working bots one process carries, measured: the figure behind
// BRAIN_AGENTS_PER_PROCESS's default (src/brain/spawn/settings.ts).
//
// No model and no cost: K bots join a pool server as new players, in this one process, each with
// its body and reflexes as a sub-agent has them, and each runs programs in a row that walk some
// tens of blocks and dig a little, the work a team's thread is filled by (the path searches; the
// village run of 2026-11-30). For each size the thread's busy share and how late the event loop
// came round are measured over the stage.
//
// Run it by hand, on a pool server nothing else holds:
//   npx tsx tools/coordinator/lockrun.ts <server> per-process -- npx tsx src/brain/spawn/perProcess.series.ts
//   SWEEP_SIZES=2,4,6,8,10 SWEEP_SECONDS=120   (the defaults)
// The server has to take the bots (MC_MAX_PLAYERS). It prints one line per size.
import { monitorEventLoopDelay, performance } from "node:perf_hooks";
import { loadEvalConfig } from "../../eval/config";
import { joinServer } from "./join";
import type { JoinedBody } from "./hive";

const sizes = (process.env.SWEEP_SIZES ?? "2,4,6,8,10").split(",").map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0);
const seconds = Number(process.env.SWEEP_SECONDS ?? "120");
const WARM_UP_MS = 15_000;
/** How far from where the first bot joined a bot's walks go. */
const REACH = 40;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

interface Worker {
  name: string;
  joined: JoinedBody;
  programs: number;
  failed: number;
  stop: boolean;
  done: Promise<void>;
}

/** One program after another until told to stop: a walk to a point round the anchor, then a little digging. */
async function work(w: Worker, anchor: { x: number; z: number }): Promise<void> {
  while (!w.stop) {
    const x = Math.round(anchor.x + (Math.random() * 2 - 1) * REACH);
    const z = Math.round(anchor.z + (Math.random() * 2 - 1) * REACH);
    const code = `
      try { await mc.goTo({ x: ${x}, z: ${z} }, { range: 2, timeoutMs: 40000 }); } catch (e) { log("walk: " + e.message); }
      for (const name of ["dirt", "grass_block", "sand"]) {
        try { await mc.collect(name, 2, { maxDistance: 10 }); break; } catch (e) { log("dig " + name + ": " + e.message); }
      }`;
    try {
      const result = await w.joined.body.runProgram(code, { timeoutMs: 90_000 });
      w.programs += 1;
      if (result.status !== "ok") w.failed += 1;
    } catch {
      w.failed += 1;
      await sleep(1000);
    }
  }
}

async function main(): Promise<void> {
  const config = loadEvalConfig();
  const workers: Worker[] = [];
  let anchor: { x: number; z: number } | null = null;
  console.log(`per process: sizes ${sizes.join(", ")}, ${seconds} s each, on ${config.mcHost}:${config.mcPort}, pid ${process.pid}`);
  console.log("bots | busy % | late p50 ms | late p99 ms | late max ms | cpu % | programs (failed) | rss MB");
  try {
    for (const size of sizes) {
      while (workers.length < size) {
        const name = `Sweep_${workers.length + 1}`;
        const joined = await joinServer(config, name, () => undefined);
        const at = joined.body.snapshot().position;
        anchor ??= { x: at.x, z: at.z };
        const w: Worker = { name, joined, programs: 0, failed: 0, stop: false, done: Promise.resolve() };
        w.done = work(w, anchor);
        workers.push(w);
        await sleep(500);
      }
      await sleep(WARM_UP_MS);
      const before = workers.map((w) => ({ programs: w.programs, failed: w.failed }));
      const elu = performance.eventLoopUtilization();
      const cpu = process.cpuUsage();
      const started = performance.now();
      const delay = monitorEventLoopDelay({ resolution: 10 });
      delay.enable();
      await sleep(seconds * 1000);
      delay.disable();
      const busy = performance.eventLoopUtilization(performance.eventLoopUtilization(), elu).utilization;
      const used = process.cpuUsage(cpu);
      const elapsed = performance.now() - started;
      const ms = (ns: number): string => Math.max(0, ns / 1e6 - 10).toFixed(1);
      const programs = workers.reduce((sum, w, i) => sum + w.programs - (before[i]?.programs ?? 0), 0);
      const failed = workers.reduce((sum, w, i) => sum + w.failed - (before[i]?.failed ?? 0), 0);
      console.log(
        `${String(size).padStart(4)} | ${(busy * 100).toFixed(1).padStart(6)} | ${ms(delay.percentile(50)).padStart(11)} | ${ms(delay.percentile(99)).padStart(11)} | ${ms(delay.max).padStart(11)} | ${(((used.user + used.system) / 1000 / elapsed) * 100).toFixed(1).padStart(5)} | ${programs} (${failed}) | ${Math.round(process.memoryUsage().rss / 1e6)}`
      );
    }
  } finally {
    for (const w of workers) {
      w.stop = true;
      w.joined.body.interrupt("the sweep ends");
    }
    await Promise.race([Promise.all(workers.map((w) => w.done)), sleep(10_000)]);
    await Promise.all(workers.map((w) => w.joined.leave().catch(() => undefined)));
  }
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    console.error(error);
    process.exit(1);
  }
);
