// fw2: an eval started with `npm run box --`: the PC's half makes the servers, the runs play in the box.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import type { ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { forwardedNames } from "../container/box";
import { boxRules } from "../container/portForward";
import { testServer, testSlots } from "../server/testSlots";
import { BOX_REQUEST_ENV, OLD_BOX, boxRequest, boxedRun, evalWords, forwardsTestServers, hostHalfEnv, inBoxPath, outDirRefusal, runFiles, workerCommand } from "./boxRuns";
import type { RunResult } from "./summary";
import { taskFiles, unstartedResult, type WorkerTask } from "./worker";

const scratch = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "fw2-"));

test("fw2: which command of the box is an eval's, and what the PC's half is told", () => {
  assert.deepEqual(evalWords(["npm", "run", "eval", "--", "-s", "t1", "-a", "brain"]), ["-s", "t1", "-a", "brain"]);
  assert.deepEqual(evalWords(["npm", "run", "eval"]), []);
  assert.equal(evalWords(["npm", "run", "agent", "--", "--goal", "x"]), null);
  assert.equal(evalWords(["npx", "tsx", "src/eval/cli.ts"]), null);

  const env = hostHalfEnv({ PATH: "/bin", MC_SERVER: "" }, { env: ["MC_SERVER=3", "CAVE", "X=a=b"], build: false });
  // -e NAME=VALUE says where the run plays, so the PC's half reads it too; -e NAME is the shell's own.
  assert.equal(env.MC_SERVER, "3");
  assert.equal(env.X, "a=b");
  assert.equal(env.CAVE, undefined);
  assert.deepEqual(boxRequest(env), { env: ["MC_SERVER=3", "CAVE", "X=a=b"], build: false });
  assert.equal(boxRequest({}), null);
  assert.equal(boxRequest({ [BOX_REQUEST_ENV]: " " }), null);
  assert.throws(() => boxRequest({ [BOX_REQUEST_ENV]: '{"env":"x"}' }));
  // The request stays on the PC: in a container it would make the eval there look for Docker.
  assert.deepEqual(forwardedNames({ [BOX_REQUEST_ENV]: "{}", EVAL_BOT_USERNAME: "Clara" }, {}), ["EVAL_BOT_USERNAME"]);
});

test("fw2: a trace's path as the box sees it; only runs/ of the checkout is in both", () => {
  const checkout = path.join(path.sep, "home", "me", "repo");
  assert.equal(inBoxPath(checkout, path.join(checkout, "runs", "2026_z1_brain", "run-01.jsonl")), "/app/runs/2026_z1_brain/run-01.jsonl");
  for (const outside of [path.join(checkout, "runs"), path.join(checkout, "runsX", "a"), path.join(checkout, "src", "a"), path.join(path.sep, "tmp", "a")]) assert.throws(() => inBoxPath(checkout, outside), /the box sees only/, outside);
  assert.equal(outDirRefusal(checkout, path.join(checkout, "runs")), null);
  assert.equal(outDirRefusal(checkout, path.join(checkout, "runs", "zp1")), null);
  assert.match(outDirRefusal(checkout, path.join(path.sep, "tmp", "out")) ?? "", /Leave --out out/);
});

test("fw2: the box's forwarder passes on every test server's ports, and a box of before is told apart", () => {
  const out = boxRules({}, []).map((r) => r.listenPort);
  for (const t of testSlots()) assert.ok(out.includes(testServer(t).gamePort) && out.includes(testServer(t).rconPort), `test server ${t}`);
  assert.equal(forwardsTestServers(`2026-12-04T15:00:00.000Z\nout ${out.join(" ")}\n`), true);
  // Before fw2 the file held the date alone.
  assert.equal(forwardsTestServers("2026-12-04T15:00:00.000Z\n"), false);
  assert.equal(forwardsTestServers(null), false);
  assert.equal(forwardsTestServers(`x\nout ${out.filter((p) => p !== testServer(8).rconPort).join(" ")}\n`), false);
  assert.match(OLD_BOX, /npm run box:down, then npm run box:up/);
});

test("fw2: a run in the box: the task in as a file, docker compose run with the worker, the result back with the PC's path", () => {
  const checkout = scratch();
  const tracePath = path.join(checkout, "runs", "2026_z1_smoke", "run-02.jsonl");
  const task: WorkerTask = { scenario: "z1-dragon-from-nothing", agent: "smoke", run: 2, server: null, tracePath, testServer: 3, freshWorldSeed: "-42" };
  const started: Array<{ args: string[]; cwd: string; env: NodeJS.ProcessEnv }> = [];
  const child = new EventEmitter() as unknown as ChildProcess;
  const start = boxedRun({
    checkout,
    request: { env: ["CAVE=1"], build: true },
    forwarded: ["EVAL_BOT_USERNAME"],
    env: { BOX_IMAGE: "voxelborne-box:test" },
    start: (args, options) => {
      started.push({ args, ...options });
      return child;
    }
  });
  const run = start(task);
  assert.equal(run.child, child);
  const files = runFiles(tracePath);
  assert.deepEqual(files, { task: path.join(checkout, "runs", "2026_z1_smoke", "run-02.task.json"), result: path.join(checkout, "runs", "2026_z1_smoke", "run-02.result.json") });
  // What the container reads: its own path of the trace, the server and the seed as they are.
  assert.deepEqual(JSON.parse(fs.readFileSync(files.task, "utf8")), { ...task, tracePath: "/app/runs/2026_z1_smoke/run-02.jsonl" });
  assert.deepEqual(started, [
    {
      // The image was built once before the first run (boxRuns), so no run builds it. fw3: the container
      // carries its test server's label, by which the server's guard finds it when the eval is killed outright.
      args: ["compose", "-f", "compose.agent.yaml", "run", "--rm", "--no-deps", "--label", "voxelborne.test.slot=3", "-e", "EVAL_BOT_USERNAME", "-e", "CAVE=1", "agent", ...workerCommand("/app/runs/2026_z1_smoke/run-02.task.json", "/app/runs/2026_z1_smoke/run-02.result.json")],
      cwd: checkout,
      env: { BOX_IMAGE: "voxelborne-box:test" }
    }
  ]);
  assert.deepEqual(taskFiles(started[0].args.slice(started[0].args.indexOf("agent") + 1)), { task: "/app/runs/2026_z1_smoke/run-02.task.json", result: "/app/runs/2026_z1_smoke/run-02.result.json" });
  assert.equal(taskFiles(["src/eval/worker.ts"]), null);

  // The container's answer, with the trace's path as the box has it.
  const answered: RunResult = { ...unstartedResult({ ...task, tracePath: "/app/runs/2026_z1_smoke/run-02.jsonl" }, null, ""), outcome: "died", seconds: 832 };
  fs.writeFileSync(files.result, JSON.stringify(answered));
  assert.deepEqual(run.result(), { ...answered, tracePath });
  assert.ok(!fs.existsSync(files.task) && !fs.existsSync(files.result), "the two files are gone with the run");

  // A container that ended without an answer.
  const silent = start({ ...task, run: 3, tracePath: path.join(checkout, "runs", "2026_z1_smoke", "run-03.jsonl") });
  assert.equal(silent.result(), null);
  // An answer left by an earlier try of the same run is not this run's.
  fs.writeFileSync(runFiles(tracePath).result, JSON.stringify(answered));
  assert.equal(start(task).result(), null);
  // A trace outside runs/ never starts a container.
  assert.throws(() => start({ ...task, tracePath: path.join(os.tmpdir(), "run-01.jsonl") }), /the box sees only/);
  assert.equal(started.length, 3);
});
