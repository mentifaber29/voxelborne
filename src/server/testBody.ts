// npm run test:body: the server tests (src/**/*.itest.ts) one file after the other, as always.
// npm run test:file -- <file> [<file> ...]: the same for the files named.
//
// fw1 (the owner, 2026-12-04): on a test server of the run's own (testServers.ts), made new with the tests'
// seed before the first file and stopped and deleted after the last. Before fw1 they ran on MC_SERVER's
// pool server and built their arena and recorded places into its world. `--keep` leaves the server up for
// the next run with --keep (a start costs a minute or two; its world is then no longer new).
//
// old1 (docs/phases/old1.md): every file starts on the test servers' difficulty (easy), whichever runner starts it, as
// test:shards has made it since 2026-11-21. Before, the files went to one run of node's test runner here, and a file that
// sets another difficulty and leaves it (drowned.itest and water6i.itest set normal; a file stopped before its `after`) gave
// it to every file after it, and a server kept with --keep to the next run's files. So the files run one at a time here
// too, the difficulty set before each; a file that needs another sets it itself and puts it back (castSite, buildMoves).
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { loadEvalConfig } from "../eval/config";
import { mainCheckout, systemDocker } from "./dockerPool";
import { TEST_SEED } from "./pool";
import { RconClient } from "./rcon";
import { startGuard } from "./testServerGuard";
import { NoTestServerError, claimTestServer, type ClaimedServer, type TestServer } from "./testServers";

export const REPO_ROOT = path.resolve(__dirname, "..", "..");
/** tsx's own CLI. node_modules/.bin/tsx is a shell script, which spawn cannot start on Windows, so this node runs the CLI. */
export const TSX_CLI = path.join(REPO_ROOT, "node_modules", "tsx", "dist", "cli.mjs");

/** `tsx <args>` as spawn's command and arguments, on every platform. */
export function tsx(args: string[]): [string, string[]] {
  return [process.execPath, [TSX_CLI, ...args]];
}

/**
 * Stops a child and what it started. tsx runs the test file in a child of its own, which a kill of tsx
 * alone leaves running on Windows (no signals there), so on Windows the whole tree goes by taskkill.
 */
export function stopTree(child: ChildProcess, signal: NodeJS.Signals = "SIGTERM"): void {
  if (process.platform === "win32" && child.pid !== undefined) spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  else child.kill(signal);
}
export const ITEST_GLOB = "src/**/*.itest.ts";

/** Every server test file of the checkout, sorted, with forward slashes. */
export function itestFiles(): string[] {
  return fs.globSync(ITEST_GLOB, { cwd: REPO_ROOT }).map((f) => f.split(path.sep).join("/")).sort();
}

/** The test servers' difficulty: what they are made with, and what every file starts on. */
export const TEST_DIFFICULTY = "easy";

/** A test server for server tests: the tests' seed, difficulty easy (what the tests are written for). */
export async function claimForTests(job: string, keep: boolean, host: string): Promise<ClaimedServer> {
  // fw3: with a guard, so a runner that is killed outright still leaves no server behind.
  return claimTestServer(systemDocker, await mainCheckout(), process.env, { job, seed: TEST_SEED, difficulty: TEST_DIFFICULTY, keep, host, guard: startGuard });
}

/**
 * Sets the server's difficulty to the test servers' own (easy) before a file (test:shards since 2026-11-21, test:body and
 * test:file since old1). Some files change it (castSite and hazards to peaceful, the water tests to normal), and a file
 * killed at its limit never sets it back, so without this a file's result hung on the file run before it on the same
 * server (2026-11-21: survival.itest lost 23 of 45 to a peaceful left by a killed castSite). Returns what it was when that
 * differed, else null.
 */
export async function startDifficulty(port: number, password: string, host: string, wanted = TEST_DIFFICULTY): Promise<string | null> {
  try {
    const rcon = await RconClient.connect({ host, port, password, timeoutMs: 4000 });
    try {
      const was = /is (\w+)/.exec(await rcon.send("difficulty"))?.[1]?.toLowerCase() ?? null;
      if (was === wanted) return null;
      await rcon.send(`difficulty ${wanted}`);
      return `${was ?? "unknown"}, set to ${wanted}`;
    } finally {
      rcon.close();
    }
  } catch (error) {
    return `not read (${error instanceof Error ? error.message : String(error)})`;
  }
}

/**
 * A test file's environment on a test server: the ports explicitly, and MC_SERVER empty (not unset: the
 * child reads .env again and would take its MC_SERVER), so nothing points the file at another server.
 */
export function testFileEnv(server: TestServer, base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return { ...base, MC_SERVER: "", MC_PORT: String(server.gamePort), RCON_PORT: String(server.rconPort) };
}

/** The arguments of test:body and test:file: `--keep`, the test files named (none: all), and the rest for node's test runner. */
export function testArguments(argv: readonly string[]): { keep: boolean; files: string[]; rest: string[] } {
  const keep = argv.includes("--keep");
  const files = argv.filter((a) => /\.itest\.ts$/.test(a));
  return { keep, files, rest: argv.filter((a) => a !== "--keep" && !files.includes(a)) };
}

async function main(): Promise<number> {
  const config = loadEvalConfig();
  const { keep, files, rest } = testArguments(process.argv.slice(2));
  const list = files.length > 0 ? files : itestFiles();
  let claimed: ClaimedServer;
  try {
    console.log("Making a test server (a new world of the tests' seed; a minute or two)...");
    claimed = await claimForTests(files.length > 0 ? `npm run test:file (${files.length} file(s))` : "npm run test:body", keep, config.mcHost);
  } catch (error) {
    if (!(error instanceof NoTestServerError)) throw error;
    console.error(error.message);
    return 2;
  }
  const s = claimed.server;
  console.log(`Server tests on test server ${s.t} (${config.mcHost}:${s.gamePort})${claimed.reused ? ", left up by a run with --keep" : ""}${keep ? "; it stays up afterwards (--keep)" : ""}`);
  let child: ChildProcess | null = null;
  let stopped = false;
  // Ctrl-C reaches the running file through the terminal, and no file after it starts; a kill of this process is passed on.
  process.once("SIGTERM", () => {
    stopped = true;
    if (child) stopTree(child);
  });
  process.on("SIGINT", () => {
    stopped = true;
  });
  try {
    const failed: string[] = [];
    let ran = 0;
    for (const [i, file] of list.entries()) {
      if (stopped) break;
      // The line the supervisor's progress counts a file by (src/supervisor/programs.ts countLine).
      if (list.length > 1) console.log(`[file ${i + 1}/${list.length}] ${file}`);
      const changed = await startDifficulty(s.rconPort, config.rconPassword, config.mcHost);
      if (changed) console.log(`difficulty before ${file}: ${changed}`);
      // --test-force-exit: a file ends after its last test even when a failed one left a timer running (6u).
      const [command, args] = tsx(["--test", "--test-concurrency=1", "--test-force-exit", file, ...rest]);
      const code = await new Promise<number>((resolve) => {
        const c = spawn(command, args, { cwd: REPO_ROOT, stdio: "inherit", env: testFileEnv(s) });
        child = c;
        c.on("exit", (exit, signal) => resolve(exit ?? (signal ? 1 : 0)));
      });
      child = null;
      ran++;
      if (code !== 0) failed.push(file);
    }
    if (list.length > 1) {
      console.log(`\n${ran} of ${list.length} file(s) run${stopped ? " (stopped)" : ""}: ${failed.length === 0 ? "none failed" : `${failed.length} with a failure:`}`);
      for (const f of failed) console.log(`  ${f}`);
    }
    return failed.length > 0 || stopped ? 1 : 0;
  } finally {
    await claimed.release();
    if (!keep) console.log(`Test server ${s.t}: stopped, its data deleted.`);
  }
}

if (require.main === module) {
  main().then(
    (code) => process.exit(code),
    (error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    }
  );
}
