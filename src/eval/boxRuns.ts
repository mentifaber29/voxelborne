// fw2 (the owner, 2026-12-04: "so that it works in the box too"): an eval started with `npm run box --`
// runs in new worlds too.
//
// The box has no Docker and gets none: a container that could make containers would be no box. So the
// eval is in two halves. The half on the PC is the eval's own command (cli.ts), started by `npm run box`
// on the PC instead of in a container (src/container/box.ts): it makes each run's server
// (ownServers.ts, testServers.ts), stops it afterwards and keeps a whole run's world beside its trace.
// The half in the box is the run itself: worker.ts in a container of the box's agent service, as every
// command of the box runs, told its server and its trace through a file under runs/ (the one directory
// of traces the box and the PC share) and answering through another. The model's programs run only there.
//
// A server that is named (MC_SERVER, --resume, ...) goes the way it went before: the whole command in
// the box. So does a command of the box that is not `npm run eval`.
//
// Not here: the runs the dashboard's Control page starts (src/supervisor/runs.ts). They name a pool server.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { BOX_CONTAINER, COMPOSE_FILE, REPO_ROOT, RUN_SERVICE, composeEnv, findBox, forwardedNames, runArgs, type RunRequest } from "../container/box";
import { TEST_SLOT_LABEL, testServer, testSlots } from "../server/testSlots";
import type { RunStarter } from "./ownServers";
import type { RunResult } from "./summary";
import type { WorkerTask } from "./worker";

/** How `npm run box` tells the eval's command that it is the PC's half of a run in the box. Not a name the box passes on (box.ts FORWARDED). */
export const BOX_REQUEST_ENV = "BOX_EVAL_REQUEST";
/** The checkout in the box's containers (docker/agent.Dockerfile WORKDIR; compose.agent.yaml mounts ./runs to /app/runs). */
export const BOX_APP_DIR = "/app";
/** The forwarder's ready file in the box's first container (src/container/forwardCli.ts). */
export const BOX_READY_FILE = "/tmp/box.ready";

/** What `npm run box` was given before the command: `-e` variables and whether to build the image first. */
export type BoxRequest = Pick<RunRequest, "env" | "build">;

/** The request of `npm run box`, or null when this eval was not started by it. */
export function boxRequest(env: Record<string, string | undefined>): BoxRequest | null {
  const raw = (env[BOX_REQUEST_ENV] ?? "").trim();
  if (raw === "") return null;
  const value = JSON.parse(raw) as Partial<BoxRequest>;
  if (!Array.isArray(value.env) || !value.env.every((e) => typeof e === "string") || typeof value.build !== "boolean") throw new Error(`${BOX_REQUEST_ENV} is not a request of npm run box`);
  return { env: value.env, build: value.build };
}

/** The words after `npm run eval --` when a command of the box is the eval's, else null. `words`: box.ts containerCommand's. */
export function evalWords(words: readonly string[]): string[] | null {
  if (words[0] !== "npm" || words[1] !== "run" || words[2] !== "eval") return null;
  const rest = words.slice(3);
  return rest[0] === "--" ? rest.slice(1) : rest;
}

/** The environment of the PC's half: the shell's, the `-e NAME=VALUE` of the request over it (they say where the run plays: MC_SERVER), and the request. */
export function hostHalfEnv(shell: NodeJS.ProcessEnv, request: BoxRequest): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...shell };
  for (const e of request.env) {
    const at = e.indexOf("=");
    if (at > 0) env[e.slice(0, at)] = e.slice(at + 1);
  }
  env[BOX_REQUEST_ENV] = JSON.stringify(request);
  return env;
}

/**
 * A path of the PC as the box sees it. Only runs/ of the checkout is in both (compose.agent.yaml), so a
 * path anywhere else throws: a trace written there in the box would be gone with the container.
 */
export function inBoxPath(checkout: string, hostPath: string): string {
  const rel = path.relative(path.join(checkout, "runs"), hostPath);
  if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) throw new Error(`${hostPath} is not under ${path.join(checkout, "runs")}: the box sees only that directory of traces`);
  return `${BOX_APP_DIR}/runs/${rel.split(path.sep).join("/")}`;
}

/** Why an eval in the box cannot write its traces to this directory, or null. */
export function outDirRefusal(checkout: string, outDir: string): string | null {
  try {
    inBoxPath(checkout, path.join(outDir, "x"));
    return null;
  } catch {
    return `--out ${outDir}: a run in the box writes its trace under ${path.join(checkout, "runs")} (the one directory of traces the box and this PC share). Leave --out out, or name a directory under it.`;
  }
}

/** True when the box's forwarder passes on the test servers' ports: its ready file names them (a box started before fw2 has a date there and nothing else). */
export function forwardsTestServers(readyFile: string | null): boolean {
  const line = (readyFile ?? "").split(/\r?\n/).find((l) => l.startsWith("out "));
  if (!line) return false;
  const ports = new Set(line.slice(4).trim().split(/\s+/).map(Number));
  return testSlots().every((t) => ports.has(testServer(t).gamePort) && ports.has(testServer(t).rconPort));
}

export const OLD_BOX =
  "The box that is up was started before it passed on the test servers' ports (25801 to 25808 and 25901 to 25908), so a run in it cannot reach a server made for it. " +
  "Renew it once: npm run box:down, then npm run box:up. (Or name a pool server: MC_SERVER=<n> npm run box -- npm run eval -- ...)";

/** The command of a run's container: the worker with its two files. */
export function workerCommand(taskInBox: string, resultInBox: string): string[] {
  return ["node", "--import", "tsx", "src/eval/worker.ts", "--task", taskInBox, "--result", resultInBox];
}

/** A run's two files beside its trace, on the PC. */
export function runFiles(tracePath: string): { task: string; result: string } {
  const stem = tracePath.replace(/\.jsonl$/, "");
  return { task: `${stem}.task.json`, result: `${stem}.result.json` };
}

export interface BoxedRunOptions {
  checkout: string;
  request: BoxRequest;
  /** The shell's own settings that go into the container (box.ts forwardedNames). */
  forwarded: readonly string[];
  /** docker compose's environment (box.ts composeEnv). */
  env: NodeJS.ProcessEnv;
  /** Starts docker; the tests give their own. */
  start?: (args: string[], options: { cwd: string; env: NodeJS.ProcessEnv }) => ChildProcess;
}

/**
 * A run as a container of the box. The task goes in as a file and the result comes back as one, with the
 * trace's path said as the box sees it and put back as the PC sees it.
 */
export function boxedRun(o: BoxedRunOptions): RunStarter {
  const start = o.start ?? ((args, options) => spawn("docker", args, { ...options, stdio: ["ignore", "pipe", "pipe"], windowsHide: true }));
  return (task: WorkerTask) => {
    const files = runFiles(task.tracePath);
    const inBox: WorkerTask = { ...task, tracePath: inBoxPath(o.checkout, task.tracePath) };
    fs.mkdirSync(path.dirname(files.task), { recursive: true });
    fs.rmSync(files.result, { force: true });
    fs.writeFileSync(files.task, `${JSON.stringify(inBox)}\n`);
    const command = workerCommand(inBoxPath(o.checkout, files.task), inBoxPath(o.checkout, files.result));
    // fw3: the container says which test server it plays on, so that the server's guard stops it with the
    // server when this eval is killed outright (src/server/testServers.ts clearAbandoned).
    const labels: Array<readonly [string, string]> = task.testServer !== undefined ? [[TEST_SLOT_LABEL, String(task.testServer)]] : [];
    const child = start(runArgs({ env: o.request.env, build: false, command }, o.forwarded, [], labels), { cwd: o.checkout, env: o.env });
    return {
      child,
      result: () => {
        let result: RunResult | null = null;
        try {
          result = { ...(JSON.parse(fs.readFileSync(files.result, "utf8")) as RunResult), tracePath: task.tracePath };
        } catch {
          // The container ended without an answer: the caller says so.
        }
        fs.rmSync(files.task, { force: true });
        fs.rmSync(files.result, { force: true });
        return result;
      }
    };
  };
}

function settings(): { file: Record<string, string>; env: NodeJS.ProcessEnv } {
  const envFile = path.join(REPO_ROOT, ".env");
  const file = fs.existsSync(envFile) ? dotenv.parse(fs.readFileSync(envFile)) : {};
  return { file, env: composeEnv(process.env, findBox(), file) as NodeJS.ProcessEnv };
}

function waitFor(child: ChildProcess): Promise<number> {
  return new Promise((resolve) => {
    // Ctrl-C goes to the container through docker; this process waits for it to end.
    const ignore = (): void => undefined;
    process.on("SIGINT", ignore);
    child.on("error", (error) => {
      console.error(`docker could not be started (${error.message}); is Docker installed and running?`);
      resolve(127);
    });
    child.on("exit", (code, signal) => {
      process.off("SIGINT", ignore);
      resolve(code ?? (signal ? 130 : 1));
    });
  });
}

/** The whole eval in the box, as before fw2: for a server that is named. `args`: what followed `npm run eval --`. */
export function wholeEvalInBox(request: BoxRequest, args: readonly string[]): Promise<number> {
  const { file, env } = settings();
  const docker = runArgs({ ...request, command: ["npm", "run", "eval", "--", ...args] }, forwardedNames(process.env, file), ["eval"]);
  return waitFor(spawn("docker", docker, { cwd: REPO_ROOT, env, stdio: "inherit", windowsHide: true }));
}

/**
 * The runs' starter for an eval whose runs play in the box, or why there is none. Looks at the box that is
 * up (it must pass on the test servers' ports) and builds the agent's image once, before the first run,
 * as `npm run box --` does (cached when the code is unchanged).
 */
export async function boxRuns(request: BoxRequest): Promise<{ start: RunStarter } | { refusal: string }> {
  const { file, env } = settings();
  const ready = spawnSync("docker", ["exec", BOX_CONTAINER, "cat", BOX_READY_FILE], { cwd: REPO_ROOT, encoding: "utf8", windowsHide: true });
  if (ready.status !== 0) return { refusal: "The box is not up: npm run box:up" };
  if (!forwardsTestServers(ready.stdout)) return { refusal: OLD_BOX };
  if (request.build) {
    const code = await waitFor(spawn("docker", ["compose", "-f", COMPOSE_FILE, "build", "--quiet", RUN_SERVICE], { cwd: REPO_ROOT, env, stdio: ["ignore", "ignore", "inherit"], windowsHide: true }));
    if (code !== 0) return { refusal: `The box's image could not be built (docker compose build ended with ${code}).` };
  }
  return { start: boxedRun({ checkout: REPO_ROOT, request, forwarded: forwardedNames(process.env, file), env }) };
}
