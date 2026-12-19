// One run of a --parallel eval, in a process of its own: its bot's physics and pathfinding get an
// event loop to themselves, as in a run alone, and a crash takes down only this run.
// Started by cli.ts with fork(); gets a WorkerTask over IPC and answers with the run's result.
//
// fw2: or started in the box by the eval's half on the PC (boxRuns.ts), which has made the run's server:
// `worker.ts --task <file> --result <file>`, the task read from the one file and the result written to
// the other (both under runs/, which the box and the PC share). No channel leads into a container.
import fs from "node:fs";
import { RconClient } from "../server/rcon";
import { findAgent } from "./agents";
import { configForServer, configForTestServer, loadEvalConfig } from "./config";
import { runOnce } from "./runner";
import { findScenario } from "./scenarios";
import type { WorldTry } from "./spawnBiomes";
import { NO_USAGE } from "./agents/agent";
import type { RunResult } from "./summary";

export interface WorkerTask {
  scenario: string;
  agent: string;
  run: number;
  /** The pool server of a --parallel run; null for a run on a test server (`testServer`). */
  server: number | null;
  tracePath: string;
  origin?: { x: number; z: number };
  /** fw1: the test server the eval made for the run (src/server/testServers.ts), instead of a pool server. */
  testServer?: number;
  /** fw1: that server's world was made new for this run with this seed: the bot joins as a player does (runner.ts). */
  freshWorldSeed?: string;
  /** biome2: the spawn's biomes are judged before the agent starts: this world's try, of how many, the worlds thrown away before. */
  spawnCheck?: { try: number; of: number; earlier: WorldTry[] };
}

export type WorkerMessage = { type: "result"; result: RunResult };

/** A run that never started; `server` undefined when it never got one. */
export function unstartedResult(task: Pick<WorkerTask, "scenario" | "agent" | "run" | "tracePath">, server: number | null | undefined, error: string): RunResult {
  return {
    scenario: task.scenario,
    agent: task.agent,
    run: task.run,
    outcome: "harness_error",
    seconds: 0,
    deaths: 0,
    usage: NO_USAGE,
    detail: "",
    origin: null,
    tracePath: task.tracePath,
    error,
    ...(server !== undefined ? { server } : {})
  };
}

async function work(task: WorkerTask): Promise<RunResult> {
  const scenario = findScenario(task.scenario);
  const agent = findAgent(task.agent);
  if (!scenario || !agent) return unstartedResult(task, task.server, `unknown scenario or agent: ${task.scenario}/${task.agent}`);
  if (task.testServer === undefined && task.server === null) return unstartedResult(task, null, "the run was given no server");
  const config = task.testServer !== undefined ? configForTestServer(loadEvalConfig(), task.testServer) : configForServer(loadEvalConfig(), task.server as number);
  let rcon: RconClient;
  try {
    rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  } catch (error) {
    return unstartedResult(task, task.server, error instanceof Error ? error.message : String(error));
  }
  try {
    return await runOnce({ scenario, agent, config, rcon, run: task.run, origin: task.origin, tracePath: task.tracePath, ...(task.freshWorldSeed !== undefined ? { freshWorld: { seed: task.freshWorldSeed, ...(task.spawnCheck ? { check: task.spawnCheck } : {}) } } : {}) });
  } finally {
    rcon.close();
  }
}

/** `--task <file> --result <file>` of a run started in the box, or null for a run started with fork(). */
export function taskFiles(argv: readonly string[]): { task: string; result: string } | null {
  const value = (flag: string): string | undefined => {
    const i = argv.indexOf(flag);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const task = value("--task");
  const result = value("--result");
  return task && result ? { task, result } : null;
}

function failed(task: WorkerTask, error: unknown): RunResult {
  return unstartedResult(task, task.server, `the run's process failed: ${error instanceof Error ? error.message : String(error)}`);
}

if (require.main === module) {
  const files = taskFiles(process.argv.slice(2));
  if (files) {
    const task = JSON.parse(fs.readFileSync(files.task, "utf8")) as WorkerTask;
    const answer = (result: RunResult, code: number): void => {
      fs.writeFileSync(files.result, `${JSON.stringify(result)}\n`);
      process.exit(code);
    };
    work(task).then(
      (result) => answer(result, 0),
      (error) => answer(failed(task, error), 1)
    );
  } else {
    // The eval that started this run is gone (killed): its locks are dead, so the server may be
    // someone else's now. The run ends here instead of playing on.
    process.once("disconnect", () => process.exit(1));

    process.once("message", (task: WorkerTask) => {
      work(task).then(
        (result) => process.send?.({ type: "result", result } satisfies WorkerMessage, () => process.exit(0)),
        (error) => process.send?.({ type: "result", result: failed(task, error) } satisfies WorkerMessage, () => process.exit(1))
      );
    });
  }
}
