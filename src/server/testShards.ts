// npm run test:shards [-- --servers 3] [--keep]: the server tests spread over test servers of the run's
// own. Every server takes the longest file left, runs it on its own, and takes the next. Logs go to
// runs/itest_<time>/, measured times to runs/itest-durations.json, which the next run balances by.
//
// fw1 (the owner, 2026-12-04): the servers are made by this run (testServers.ts: new worlds of the tests'
// seed, difficulty easy), as many as --servers says or as fit into Docker's memory beside what is up (at
// most DEFAULT_SHARDS), and stopped and deleted when their shard is done. Before fw1 the files ran on the
// pool's servers and built into their worlds. `--keep` leaves the servers up for the next run with --keep.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { loadEvalConfig } from "../eval/config";
import { timestampForPath } from "../eval/trace";
import { dockerMemory, systemDocker } from "./dockerPool";
import { DOCKER_HEADROOM_BYTES, SERVER_MEMORY_BYTES } from "./pool";
import { MEASURED_ITEST_SECONDS, expectedSeconds, fileTimeLimits, formatDuration, longestFirst, parseTap, planShards, type TapSummary } from "./shardPlan";
import { REPO_ROOT, claimForTests, itestFiles, startDifficulty, stopTree, testFileEnv, tsx } from "./testBody";
import { MAX_TEST_SERVERS, NoTestServerError, serversUp, testServer, type ClaimedServer } from "./testServers";

/** Without --servers: as many as fit, at most this many (the owner plans tests round four servers). */
const DEFAULT_SHARDS = 4;

const DURATIONS_FILE = path.join(REPO_ROOT, "runs", "itest-durations.json");

interface FileResult {
  file: string;
  server: number;
  seconds: number;
  summary: TapSummary | null;
  exitCode: number | null;
  /** Killed at its time limit (seconds), its result whatever it had printed by then. */
  timedOut?: number;
}

function readDurations(): Record<string, number> {
  try {
    return JSON.parse(fs.readFileSync(DURATIONS_FILE, "utf8")) as Record<string, number>;
  } catch {
    return {};
  }
}

function runFile(file: string, server: number, logPath: string, limitSeconds: number): Promise<FileResult> {
  const s = testServer(server);
  const startedAt = Date.now();
  return new Promise((resolve) => {
    const log = fs.openSync(logPath, "a");
    fs.writeSync(log, `\n===== ${file} on test server ${server}, ${new Date().toISOString()}\n`);
    // --test-force-exit: the file's process ends once its last test and hook are done, whatever timer
    // or socket a failed test left behind (6u: stronghold.itest's failed trip left a poll running,
    // and the file never ended).
    const [command, args] = tsx(["--test", "--test-concurrency=1", "--test-force-exit", "--test-reporter=tap", file]);
    const child = spawn(command, args, {
      cwd: REPO_ROOT,
      // The ports explicitly, so nothing in the environment points the file at another server.
      env: testFileEnv(s),
      stdio: ["ignore", "pipe", "pipe"]
    });
    let tap = "";
    child.stdout.on("data", (chunk: Buffer) => {
      tap += chunk.toString("utf8");
      fs.writeSync(log, chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => fs.writeSync(log, chunk));
    // A file that hangs (a bot that never got in, a wait without an end) is killed at its limit, and
    // the shard goes on with the next (4o2).
    let timedOut = false;
    const limit = setTimeout(() => {
      timedOut = true;
      fs.writeSync(log, `\n===== ${file}: killed at its time limit of ${formatDuration(limitSeconds)}\n`);
      stopTree(child, "SIGTERM");
      setTimeout(() => { if (child.exitCode === null && child.signalCode === null) stopTree(child, "SIGKILL"); }, 5000).unref();
    }, limitSeconds * 1000);
    child.on("exit", (code) => {
      clearTimeout(limit);
      fs.closeSync(log);
      resolve({ file, server, seconds: (Date.now() - startedAt) / 1000, summary: parseTap(tap), exitCode: code, ...(timedOut ? { timedOut: limitSeconds } : {}) });
    });
  });
}

/** How many more servers fit into Docker's memory beside the ones that are up (the pool's rule). */
async function roomFor(): Promise<number> {
  const [total, up] = await Promise.all([dockerMemory(systemDocker), serversUp(systemDocker)]);
  return Math.max(0, Math.floor((total - DOCKER_HEADROOM_BYTES) / SERVER_MEMORY_BYTES) - up);
}

async function main(): Promise<number> {
  const { values } = parseArgs({ options: { servers: { type: "string" }, keep: { type: "boolean", default: false }, help: { type: "boolean", short: "h", default: false } } });
  if (values.help) {
    console.log(`Usage: npm run test:shards [-- --servers <count>] [--keep]   (default: as many test servers as fit into Docker's memory, at most ${DEFAULT_SHARDS})`);
    return 0;
  }
  const config = loadEvalConfig();
  const host = config.mcHost;
  let wanted: number;
  if (values.servers !== undefined) {
    wanted = Number(values.servers);
    if (!/^\d+$/.test(values.servers.trim()) || wanted < 1 || wanted > MAX_TEST_SERVERS) {
      console.error(`--servers is the number of test servers to make, 1 to ${MAX_TEST_SERVERS}, got "${values.servers}" (before fw1 it named pool servers; the tests no longer run on those)`);
      return 2;
    }
  } else {
    try {
      wanted = Math.max(1, Math.min(DEFAULT_SHARDS, await roomFor()));
    } catch {
      wanted = 1;
    }
  }
  // One after the other: each claim counts Docker's memory before it makes its server.
  const claims: ClaimedServer[] = [];
  console.log(`Making ${wanted} test server(s) (new worlds of the tests' seed; a minute or two each)...`);
  for (let i = 0; i < wanted; i++) {
    try {
      const claimed = await claimForTests("npm run test:shards", values.keep === true, host);
      claims.push(claimed);
      console.log(`  test server ${claimed.server.t} on ports ${claimed.server.gamePort} and ${claimed.server.rconPort}${claimed.reused ? " (left up by a run with --keep)" : ""}`);
    } catch (error) {
      if (!(error instanceof NoTestServerError)) {
        for (const c of claims) await c.release();
        throw error;
      }
      console.log(`not made: ${error.message}`);
      break;
    }
  }
  const servers = claims.map((c) => c.server.t);
  if (servers.length === 0) {
    console.error("No test server could be made.");
    return 2;
  }
  const given = new Set<number>();
  /** A shard's server back: stopped and deleted (or left up with --keep), once. */
  const giveBack = async (server: number): Promise<void> => {
    if (given.has(server)) return;
    given.add(server);
    await claims.find((c) => c.server.t === server)?.release();
  };

  try {
    const files = itestFiles();
    const measured = readDurations();
    const seconds = expectedSeconds(files, measured, MEASURED_ITEST_SECONDS);
    // A file in neither table gets the mean for the plan, but not for its limit (4p).
    const limits = fileTimeLimits(files, measured, MEASURED_ITEST_SECONDS);
    const plan = planShards(files, seconds, servers);
    const outDir = path.join(REPO_ROOT, "runs", `itest_${timestampForPath()}`);
    fs.mkdirSync(outDir, { recursive: true });
    console.log(`${files.length} test files on ${servers.map((n) => `test server ${n}`).join(", ")}; logs in ${outDir}`);
    console.log(`Expected: ${formatDuration(plan.wallSeconds)} wall (longest file ${plan.floorFile} ${formatDuration(seconds[plan.floorFile ?? ""] ?? 0)})`);
    for (const shard of plan.shards) console.log(`  test server ${shard.server}: ${shard.files.map((f) => path.basename(f)).join(", ")} (${formatDuration(shard.seconds)})`);

    const startedAt = Date.now();
    const queue = longestFirst(files, seconds);
    const results: FileResult[] = [];
    await Promise.all(
      servers.map(async (server) => {
        const s = testServer(server);
        for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
          // The test servers' difficulty before each file (testBody.ts startDifficulty, shared with test:body and test:file since old1).
          const changed = await startDifficulty(s.rconPort, config.rconPassword, host);
          if (changed) {
            console.log(`[server ${server}] difficulty before ${file}: ${changed}`);
            fs.appendFileSync(path.join(outDir, `server-${server}.log`), `
===== difficulty before ${file}: ${changed}
`);
          }
          const result = await runFile(file, server, path.join(outDir, `server-${server}.log`), limits[file]);
          results.push(result);
          const summary = result.summary;
          const counts = summary ? `${summary.pass} passed, ${summary.fail} failed${summary.cancelled ? `, ${summary.cancelled} cancelled` : ""}${summary.skipped ? `, ${summary.skipped} skipped` : ""}` : `no result (exit code ${result.exitCode})`;
          const timeout = result.timedOut ? `; TIMEOUT: killed at its limit of ${formatDuration(result.timedOut)}` : "";
          console.log(`[server ${server}] ${file}: ${counts} in ${formatDuration(result.seconds)}${timeout}`);
          for (const failure of summary?.failures ?? []) console.log(`    not ok: ${failure}`);
        }
        // Its shard done, the server goes (its memory is free for other jobs while the other shards go on).
        await giveBack(server);
      })
    );
    const wall = (Date.now() - startedAt) / 1000;

    // What this run measured, for the next one's balance.
    const durations = { ...readDurations() };
    for (const r of results) if (r.summary && !r.timedOut) durations[r.file] = Math.round(r.seconds);
    fs.mkdirSync(path.dirname(DURATIONS_FILE), { recursive: true });
    fs.writeFileSync(DURATIONS_FILE, `${JSON.stringify(durations, null, 2)}\n`);

    console.log("");
    let pass = 0;
    let fail = 0;
    let broken = 0;
    for (const server of servers) {
      const mine = results.filter((r) => r.server === server);
      const p = mine.reduce((n, r) => n + (r.summary?.pass ?? 0), 0);
      const f = mine.reduce((n, r) => n + (r.summary?.fail ?? 0) + (r.summary?.cancelled ?? 0), 0);
      const b = mine.filter((r) => !r.summary || r.timedOut).length;
      pass += p;
      fail += f;
      broken += b;
      const busy = mine.reduce((n, r) => n + r.seconds, 0);
      console.log(`Shard server ${server}: ${mine.map((r) => path.basename(r.file)).join(", ")} | ${p} passed, ${f} failed${b ? `, ${b} file(s) without a result or timed out` : ""} | ${formatDuration(busy)}`);
    }
    const longest = results.reduce<FileResult | null>((best, r) => (!best || r.seconds > best.seconds ? r : best), null);
    const sum = results.reduce((n, r) => n + r.seconds, 0);
    console.log(
      `Tests ${pass + fail} | passed ${pass} | failed ${fail}${broken ? ` | ${broken} file(s) without a result` : ""} | wall ${formatDuration(wall)} on ${servers.length} server(s), ` +
        `files add up to ${formatDuration(sum)} | floor: ${longest ? `${longest.file} ${formatDuration(longest.seconds)}` : "n/a"}`
    );
    return fail > 0 || broken > 0 ? 1 : 0;
  } finally {
    for (const server of servers) await giveBack(server);
  }
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
);
