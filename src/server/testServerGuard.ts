// fw3 (the owner, 2026-12-04: "a hard abort should be handled cleanly too"): the guard of a
// claimed test server.
//
// A job that is stopped (Ctrl-C, a kill by SIGTERM) takes its test server down itself. A job that is
// killed outright (kill -9, the terminal's process gone, the machine's memory killer) runs nothing more:
// its server stayed up with its world until the next job claimed the slot and deleted both, and a run of
// it in the box went on playing against that server, spending the model's money (fw2's open point).
//
// So the claiming process starts this one beside itself for each server it claims (testServers.ts
// claimTestServer, option `guard`): a process of its own session, which no Ctrl-C and no kill of the job's
// process group reaches, and which holds the reading end of a pipe from the job. It sleeps on that pipe.
// The job says "released" into it when it has given the server back, and the guard ends. When the pipe
// closes without that word the job is gone, however it went, and the guard does what the job would have
// done (testServers.ts clearAbandoned): the runs' containers stopped, the server down, a whole run's world
// kept beside its trace, the data deleted, the lock tidy.
//
// Not started for a server that is kept up on purpose (--keep), nor by the supervisor: the runs it starts
// are containers that outlive it, and it finds them again when it comes back (src/supervisor/runs.ts).
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { systemDocker } from "./dockerPool";
import { lockDir } from "./lock";
import { clearAbandoned, type AbandonedServer, type Guard, type GuardStarter } from "./testServers";

/** The job's last word to its guard. */
export const RELEASED = "released";

/** Where the guards say what they cleared away: beside the locks' directory. */
export function guardLog(): string {
  return path.join(path.dirname(lockDir()), "test-servers.log");
}

/** Whether what the job said before the pipe closed is its release. */
export function wasReleased(said: string): boolean {
  return said.split(/\r?\n/).some((line) => line.trim() === RELEASED);
}

/** Starts the guard of a claimed server: detached, with a pipe from this process as its only tie. */
export const startGuard: GuardStarter = (server: AbandonedServer): Guard => {
  const child = spawn(process.execPath, ["--import", "tsx", __filename, JSON.stringify(server)], {
    cwd: path.resolve(__dirname, "..", ".."),
    detached: true,
    stdio: ["pipe", "ignore", "ignore"],
    windowsHide: true
  });
  // A guard that could not be started or is gone is no failed job: the next claim clears the slot, as before fw3.
  child.on("error", () => undefined);
  child.stdin?.on("error", () => undefined);
  // Neither the child nor the pipe keeps this process from ending.
  child.unref();
  (child.stdin as unknown as { unref?: () => void } | null)?.unref?.();
  return {
    released: () => {
      try {
        child.stdin?.end(`${RELEASED}\n`);
      } catch {
        // The guard is gone already.
      }
    }
  };
};

function say(line: string): void {
  try {
    const file = guardLog();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, `${new Date().toISOString()} ${line}\n`);
  } catch {
    // Nowhere to say it.
  }
}

if (require.main === module) {
  const server = JSON.parse(process.argv[2] ?? "null") as AbandonedServer;
  // Whatever reaches this process, it stays until the pipe closes.
  for (const signal of ["SIGINT", "SIGHUP", "SIGTERM"] as const) process.on(signal, () => undefined);
  let said = "";
  let ended = false;
  const end = (): void => {
    if (ended) return;
    ended = true;
    if (wasReleased(said)) process.exit(0);
    clearAbandoned(systemDocker, process.env, server).then(
      (done) => {
        say(`${done.why}${done.runs > 0 ? `; ${done.runs} run container(s) stopped` : ""}${done.world ? `; its world is kept in ${done.world}` : ""}`);
        process.exit(0);
      },
      (error) => {
        say(`test server ${server.t} of ${server.job} could not be cleared away: ${error instanceof Error ? error.message.split("\n")[0] : String(error)} (npm run test:servers -- clear)`);
        process.exit(1);
      }
    );
  };
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk: string) => (said += chunk));
  process.stdin.on("end", end);
  process.stdin.on("close", end);
  process.stdin.on("error", end);
}
