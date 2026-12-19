// Runs one command (a server test, a review script's step) under a pool server's lock, as a job
// does, so that nothing else starts on that server meanwhile; waits while the lock is held.
// Usage: npx tsx tools/coordinator/lockrun.ts <server> <label> [--limit <minutes>] -- <command> [args...]
// The command runs in the current directory with MC_SERVER set. With --limit the command and all it
// started are killed once it has run that long (exit code 124), so a hung test file frees the server
// (6u: stronghold.itest held one for over an hour). The eval CLI takes its own lock: run it directly,
// not under lockrun. The locks live in ~/.cache/voxelborne/locks (MC_LOCK_DIR).
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import dotenv from "dotenv";
import { ServerBusyError, tryAcquire } from "../../src/server/lock";
import { poolServer } from "../../src/server/pool";
import { RconClient } from "../../src/server/rcon";

/** The pool's difficulty (.env's MC_DIFFICULTY, easy by default) before the command: some server tests change it and a killed one never sets it back. */
async function poolDifficulty(port: number): Promise<void> {
  // .env read here only, not into this process's environment, which the command inherits.
  let file: Record<string, string> = {};
  try {
    file = dotenv.parse(fs.readFileSync(".env"));
  } catch {
    // no .env in the current dir: the environment's own
  }
  const wanted = (process.env.MC_DIFFICULTY || file.MC_DIFFICULTY || "easy").toLowerCase();
  const password = process.env.RCON_PASSWORD || file.RCON_PASSWORD;
  if (!password) return;
  try {
    const rcon = await RconClient.connect({ host: "127.0.0.1", port, password, timeoutMs: 4000 });
    try {
      const was = /is (\w+)/.exec(await rcon.send("difficulty"))?.[1]?.toLowerCase();
      if (was !== wanted) {
        await rcon.send(`difficulty ${wanted}`);
        console.error(`lockrun: difficulty was ${was ?? "unknown"}, set to ${wanted}`);
      }
    } finally {
      rcon.close();
    }
  } catch (error) {
    console.error(`lockrun: difficulty not read (${String(error)})`);
  }
}

/**
 * Stops the command and what it started: on Windows the whole tree by taskkill (no signals there, and the
 * shell's children outlive it), elsewhere by the signal. As testBody.ts's stopTree, not imported from there:
 * its import reads .env into this process, which the command inherits.
 */
function stopTree(child: ChildProcess, signal: NodeJS.Signals): void {
  if (process.platform === "win32" && child.pid !== undefined) spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  else child.kill(signal);
}

/**
 * One argument for cmd.exe's command line: with a space or a cmd special in it, quoted (backslashes before a quote and at the
 * end doubled, a quote escaped), else as it is. The shell joins the arguments with spaces, so before this a
 * `--test-name-pattern=a b` ran as `a` (14h's report, 2026-11-30).
 */
export function shellArg(arg: string): string {
  if (!/[\s"&|<>^()]/.test(arg)) return arg;
  return `"${arg.replace(/(\\*)"/g, (_m, slashes: string) => `${slashes}${slashes}\\"`).replace(/(\\+)$/, (_m, slashes: string) => `${slashes}${slashes}`)}"`;
}

/** Runs the command to its end, or kills it and what it started at `limitMs`: its exit code, 124 when killed at the limit. */
function run(command: string, args: string[], server: number, limitMs: number | null): Promise<number> {
  return new Promise((resolve) => {
    // On Windows the .cmd shims (node_modules/.bin/tsx) need a shell; its arguments go quoted (shellArg).
    const windows = process.platform === "win32";
    const child = spawn(command, windows ? args.map(shellArg) : args, { stdio: "inherit", shell: windows, env: { ...process.env, MC_SERVER: String(server) } });
    let killed = false;
    const limit =
      limitMs === null
        ? null
        : setTimeout(() => {
            killed = true;
            console.error(`lockrun: killed at its limit of ${+(limitMs / 60_000).toFixed(2)} min`);
            stopTree(child, "SIGTERM");
            setTimeout(() => { if (child.exitCode === null && child.signalCode === null) stopTree(child, "SIGKILL"); }, 5000).unref();
          }, limitMs);
    const passOn = (): void => stopTree(child, "SIGTERM");
    process.once("SIGTERM", passOn);
    process.once("SIGINT", passOn);
    child.on("error", (error) => {
      console.error(`lockrun: ${error.message}`);
    });
    child.on("exit", (code, signal) => {
      if (limit) clearTimeout(limit);
      process.off("SIGTERM", passOn);
      process.off("SIGINT", passOn);
      resolve(killed ? 124 : code ?? (signal ? 1 : 0));
    });
  });
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  const sepAt = argv.indexOf("--");
  const head = sepAt < 0 ? argv : argv.slice(0, sepAt);
  const [serverArg, label, ...options] = head;
  const [command, ...args] = sepAt < 0 ? [] : argv.slice(sepAt + 1);
  let limitMs: number | null = null;
  for (let i = 0; i < options.length; i++) {
    if (options[i] === "--limit" && i + 1 < options.length && Number(options[i + 1]) > 0) limitMs = Number(options[++i]) * 60_000;
    else throw new Error(`lockrun: unknown option ${options[i]}`);
  }
  if (!serverArg || !label || !command) throw new Error("usage: lockrun.ts <server> <label> [--limit <minutes>] -- <command> [args...]");
  const n = Number(serverArg);
  const s = poolServer(n);
  for (;;) {
    const lock = tryAcquire({ host: "127.0.0.1", port: s.gamePort, server: n }, `coordinator: ${label}`);
    if (lock instanceof ServerBusyError) {
      // Every second (was 15 s until 2026-12-05): a job waiting on a shared server lost the lock to another round's jobs run
      // back to back (19c4's and 14k3's notes); the lock file is cheap to try.
      await new Promise((r) => setTimeout(r, 1_000));
      continue;
    }
    try {
      await poolDifficulty(s.rconPort);
      return await run(command, args, n, limitMs);
    } finally {
      lock.release();
    }
  }
}

main().then((code) => process.exit(code), (error: unknown) => {
  console.error(String(error));
  process.exit(1);
});
