// Stage 7: the programs the supervisor starts on the PC (programs.ts), with a fake starter and a fake
// killer: no test starts a real program, takes a real lock or opens a port. What is started (the file, its
// arguments as an array, its directory, its environment), the closed sets of its arguments, one at a time,
// the servers' rule, the lock held for an observer, the output's bounds and secrets, the stop and the end.
// ctl5's review: the guard (programGuard.cjs) is what the system starter spawns; a failed stop; close() with
// a program that does not end; a start during close(); a throw between the lock and the entry; output after
// the exit; a server reserved by a run; the spec reporter's lines.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import "../core/testing/keepLoop";
import { ServerBusyError, type LockHolder } from "../server/lock";
import { poolServer } from "../server/pool";
import type { ActivityInput } from "./activity";
import { GUARD, MAX_LINES, PROGRAMS, PROGRAM_IDS, Programs, TASKKILL, checkArgs, countLine, keptLine, pipelineModels, programId, programJob, serviceModelEnv, type ChildLike, type LaunchContext, type ServerLook } from "./programs";
import { SUPERVISOR_JOB } from "./rconLock";
import { Refusal } from "./supervisor";
import type { CheckProgress, ProgramId } from "./types";

const SECRET = "sk-live-0123456789abcdef";

class FakeChild extends EventEmitter implements ChildLike {
  readonly stdin = new PassThrough();
  readonly stdout = new PassThrough();
  readonly stderr = new PassThrough();
  constructor(readonly pid: number) {
    super();
  }
  /** The program ends: its exit, then its streams' end (as Node says it). */
  exit(code: number | null, signal: NodeJS.Signals | null = null): void {
    this.emit("exit", code, signal);
    this.emit("close", code, signal);
  }
}

interface Harness {
  programs: Programs;
  started: Array<{ file: string; args: readonly string[]; cwd: string; env: NodeJS.ProcessEnv; child: FakeChild }>;
  killed: Array<[number | undefined, string]>;
  killOk: { stop: boolean; kill: boolean };
  acquired: Array<[number, string]>;
  released: number[];
  lines: ActivityInput[];
  servers: ServerLook[];
  fresh: boolean[];
  listening: Set<number>;
  dir: string;
  ctx: LaunchContext;
  warnings: string[];
}

function harness(o: { busy?: number; env?: NodeJS.ProcessEnv; python?: boolean; startThrows?: boolean; graceMs?: number; dirIsFile?: boolean } = {}): Harness {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-programs-"));
  const python = path.join(dir, "python.exe");
  if (o.python !== false) fs.writeFileSync(python, "");
  const outDir = path.join(dir, "programs");
  if (o.dirIsFile) fs.writeFileSync(outDir, "not a directory");
  const h: Harness = {
    programs: null as unknown as Programs,
    started: [],
    killed: [],
    killOk: { stop: true, kill: true },
    acquired: [],
    released: [],
    lines: [],
    servers: Array.from({ length: 9 }, (_, i) => ({ n: i + 1, up: i + 1 !== 5, busy: false, reserved: false, evalReserved: false, holderKind: null, lock: "free" as const, holder: null })),
    fresh: [],
    listening: new Set<number>(),
    dir,
    warnings: [],
    ctx: {
      checkout: "C:/checkout",
      node: "C:/node/node.exe",
      tsxCli: "C:/checkout/node_modules/tsx/dist/cli.mjs",
      python,
      inferenceDir: "C:/checkout/pipeline",
      env: { PATH: "x", OPENAI_API_KEY: SECRET, MC_VANILLA: "build-assist", ...o.env },
      pipelineEnv: (extra) => ({ PATH: "x", ...extra }),
      budgetUrl: "http://127.0.0.1:8770"
    }
  };
  let pid = 1000;
  h.programs = new Programs({
    dir: outDir,
    context: () => h.ctx,
    start: (file, args, so) => {
      if (o.startThrows) throw new Error(`spawn ${file} ENOENT ${SECRET}`);
      const child = new FakeChild(++pid);
      h.started.push({ file, args: [...args], cwd: so.cwd, env: so.env, child });
      return child;
    },
    kill: (child, how) => {
      h.killed.push([child.pid, how]);
      return { ok: h.killOk[how], detail: h.killOk[how] ? "done" : "taskkill answered 128: not found" };
    },
    servers: async (fresh) => {
      h.fresh.push(fresh);
      return h.servers.map((s) => ({ ...s }));
    },
    acquire: (n, job) => {
      if (o.busy === n) return new ServerBusyError({ host: "127.0.0.1", port: 25565, server: n }, { job: "eval z1", pid: 7, hostname: "pc" } as LockHolder);
      h.acquired.push([n, job]);
      return { release: () => h.released.push(n) };
    },
    release: async (lock) => {
      lock.release();
      return true;
    },
    listens: async (port) => h.listening.has(port),
    secrets: () => [SECRET],
    record: (line) => h.lines.push(line),
    warn: (line) => h.warnings.push(line),
    graceMs: o.graceMs ?? 20,
    closeAfterExitMs: 20
  });
  return h;
}

async function refused(p: Promise<unknown> | (() => unknown), status: number, text?: RegExp): Promise<void> {
  try {
    await (typeof p === "function" ? p() : p);
  } catch (error) {
    assert.ok(error instanceof Refusal, String(error));
    assert.equal(error.status, status, error.message);
    if (text) assert.match(error.message, text);
    return;
  }
  assert.fail("not refused");
}

const tick = (): Promise<void> => new Promise((r) => setImmediate(r));
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

test("the closed list: every program's file and arguments as an array, its directory and environment", async () => {
  assert.deepEqual([...PROGRAM_IDS].sort(), PROGRAMS.map((p) => p.id).sort());
  const h = harness();
  const want: Array<[ProgramId, unknown, string, string[], string]> = [
    ["test-body", { server: 3 }, "C:/node/node.exe", ["C:/checkout/node_modules/tsx/dist/cli.mjs", "src/server/testBody.ts"], "C:/checkout"],
    ["inference", {}, h.ctx.python, ["-m", "building_inference.main"], "C:/checkout/pipeline"],
    ["planner", {}, h.ctx.python, ["-c", "from settlement_planner.service.app import run; run()"], "C:/checkout/pipeline"],
    ["world-api", { server: 4 }, "C:/node/node.exe", ["C:/checkout/node_modules/tsx/dist/cli.mjs", "src/build/worldApiCli.ts"], "C:/checkout"],
    ["stats-backfill", {}, "C:/node/node.exe", ["C:/checkout/node_modules/tsx/dist/cli.mjs", "src/stats/cli.ts", "backfill"], "C:/checkout"]
  ];
  for (const [id, args, file, argv, cwd] of want) {
    await h.programs.start(id, args, "browser-1");
    const s = h.started.at(-1)!;
    assert.deepEqual([s.file, s.args, s.cwd], [file, argv, cwd], id);
    s.child.exit(0);
    await tick();
  }
  const body = h.started[0];
  assert.deepEqual([body.env.MC_SERVER, body.env.MC_PORT, body.env.RCON_PORT], ["3", String(poolServer(3).gamePort), String(poolServer(3).rconPort)]);
  assert.equal(body.env.OPENAI_API_KEY, SECRET, "the supervisor's environment, as npm run test:body would have it");
  const planner = h.started[2];
  assert.equal(planner.env.OPENAI_API_KEY, undefined, "the Python services get pipelineEnv's");
  assert.equal(planner.env.PIPELINE_PLANNER_PLACEMENT, "agents");
  assert.equal(planner.env.PIPELINE_PLANNER_PORT, "8768");
  assert.equal(planner.env.PIPELINE_PLANNER_OWNER_BUDGET_URL, "http://127.0.0.1:8770");
  assert.equal(h.started[3].env.WORLD_API_PORT, "8767");

  await h.programs.start("test-shards", { servers: [6, 2] }, "browser-1");
  // fw1: the tool makes its own test servers; the servers chosen say how many.
  assert.deepEqual(h.started.at(-1)!.args.slice(1), ["src/server/testShards.ts", "--servers", "2"]);
  h.started.at(-1)!.child.exit(0);
  await tick();
  await h.programs.start("admin", { server: 2, drafter: "hut", arm: 600 }, "browser-1");
  assert.deepEqual(h.started.at(-1)!.args.slice(1), ["src/build/adminRun.ts", "--server", "2", "--drafter", "hut", "--arm", "600", "--planner-port", "8768"]);
  h.started.at(-1)!.child.exit(0);
  await wait(30);
  await h.programs.start("pipeline-setup", { skipUi: true, provider: "anthropic" }, "browser-1");
  assert.deepEqual(h.started.at(-1)!.args.slice(1), ["src/build/pipelineSetup.ts", "--skip-ui", "--provider", "anthropic"]);
});

test("the guard and taskkill: the guard is a file of the repository next to this module; taskkill by its full path", () => {
  assert.ok(fs.statSync(GUARD).isFile());
  assert.equal(path.basename(GUARD), "programGuard.cjs");
  // pub12: a Windows path, whatever system the test runs on.
  assert.ok(path.win32.isAbsolute(TASKKILL) && /system32[\\/]taskkill\.exe$/i.test(TASKKILL));
  const text = fs.readFileSync(GUARD, "utf8");
  assert.match(text, /shell: false/);
  assert.match(text, /process\.stdin\.on\("end", end\)/, "the guard ends the tree when the supervisor's pipe closes");
});

test("arguments only from their closed sets; anything else is refused before anything starts", async () => {
  const h = harness();
  const bad: Array<[ProgramId, unknown]> = [
    ["test-body", {}],
    ["test-body", { server: 0 }],
    ["test-body", { server: "3" }],
    ["test-body", { server: 3, extra: "--inspect" }],
    ["test-shards", { servers: [] }],
    ["test-shards", { servers: [1, 1] }],
    ["test-shards", { servers: [1, 17] }],
    ["test-shards", { servers: "1,2" }],
    ["inference", { port: 9000 }],
    ["planner", { args: ["-c", "import os"] }],
    ["admin", { server: 1, drafter: "llm" }],
    ["admin", { server: 1, arm: 99 }],
    ["admin", { server: 1, settle: "two cottages" }],
    ["admin", { server: 1, area: "0,0,10,10" }],
    ["pipeline-setup", { provider: "gemini" }],
    ["pipeline-setup", { skipUi: "yes" }],
    ["stats-backfill", { roots: ["C:/"] }],
    ["test-body", null],
    ["test-body", [3]]
  ];
  for (const [id, raw] of bad) await refused(h.programs.start(id, raw, "browser-1"), 422);
  assert.equal(h.started.length, 0);
  assert.equal(programId("../test-body"), null);
  assert.equal(programId("test-body"), "test-body");
  assert.deepEqual(checkArgs("admin", { server: 1 }), { server: 1, drafter: "real", arm: 3600 }, "the admin mode's window opens with it unless chosen otherwise");
});

test("one of each at a time; the checks one at a time; the planner and the admin mode not together; setup not with a Python service", async () => {
  const h = harness();
  await h.programs.start("test-body", { server: 1 }, "browser-1");
  await refused(h.programs.start("test-body", { server: 2 }, "browser-1"), 409, /runs already/);
  await refused(h.programs.start("test-shards", { servers: [2] }, "browser-1"), 409, /one check at a time/);
  await h.programs.start("planner", {}, "browser-1");
  await refused(h.programs.start("admin", { server: 2 }, "browser-1"), 409, /8768/);
  await refused(h.programs.start("pipeline-setup", {}, "browser-1"), 409, /venv/);
  await h.programs.start("stats-backfill", {}, "browser-1");
  assert.equal(h.started.length, 3);
  const view = await h.programs.view();
  assert.match(view.programs.find((p) => p.id === "test-shards")!.blocked ?? "", /one check at a time/);
  assert.equal(view.programs.find((p) => p.id === "test-body")!.run?.state, "running");
});

test("a service whose port answers already is not started again; setup not while a Python service of anyone's answers", async () => {
  const h = harness();
  h.listening.add(8766);
  await refused(h.programs.start("inference", {}, "browser-1"), 409, /answers on 127\.0\.0\.1:8766 already, not started by this supervisor \(perhaps left from an earlier one/);
  await refused(h.programs.start("pipeline-setup", {}, "browser-1"), 409, /8766.*venv/);
  h.listening.clear();
  h.listening.add(8768);
  await refused(h.programs.start("admin", { server: 1 }, "browser-1"), 409, /8768/);
  await refused(h.programs.start("pipeline-setup", {}, "browser-1"), 409, /8768.*venv/);
  assert.equal(h.started.length, 0);
  assert.equal(h.acquired.length, 0, "no lock taken for a start that is refused");
  const view = await h.programs.view();
  assert.deepEqual(view.programs.find((p) => p.id === "planner")!.port, { port: 8768, answers: true });
});

test("the servers' rule on a fresh look: up, no action, no run starting or playing there, the lock free; the checks take no lock of the supervisor's", async () => {
  const h = harness();
  await refused(h.programs.start("test-body", { server: 5 }, "browser-1"), 409, /server 5 is not up/);
  h.servers[1] = { ...h.servers[1], lock: "held", holder: "eval z1-dragon (pid 7)" };
  await refused(h.programs.start("test-shards", { servers: [1, 2] }, "browser-1"), 409, /server 2 is in use by eval z1-dragon/);
  h.servers[2] = { ...h.servers[2], lock: "unreadable" };
  await refused(h.programs.start("world-api", { server: 3 }, "browser-1"), 409, /cannot be read/);
  h.servers[3] = { ...h.servers[3], busy: true };
  await refused(h.programs.start("admin", { server: 4 }, "browser-1"), 409, /busy/);
  h.servers[5] = { ...h.servers[5], reserved: true };
  await refused(h.programs.start("test-body", { server: 6 }, "browser-1"), 409, /a run is starting on server 6 or plays on it/);
  assert.equal(h.started.length, 0);
  assert.ok(h.fresh.every(Boolean), "a start looks afresh");
  await h.programs.start("test-shards", { servers: [1, 7] }, "browser-1");
  assert.equal(h.acquired.length, 0, "the checks take their locks themselves");
  const view = await h.programs.view();
  assert.equal(view.servers.find((s) => s.n === 6)?.up, false, "a reserved server is not offered");
  assert.equal(h.fresh.at(-1), false, "a look takes the pool of a moment ago");
});

test("the admin mode: the supervisor holds the server's lock from before the start to the end", async () => {
  const h = harness();
  await h.programs.start("admin", { server: 4 }, "browser-2");
  assert.deepEqual(h.acquired, [[4, "supervisor: admin mode on server 4"]]);
  assert.match(programJob("admin", 9), SUPERVISOR_JOB);
  assert.equal(h.programs.holds(4), true);
  assert.equal(h.programs.runView("admin")?.holds, 4);
  h.started[0].child.exit(0);
  await tick();
  await tick();
  assert.deepEqual(h.released, [4]);
  assert.equal(h.programs.holds(4), false);
  const busy = harness({ busy: 7 });
  await refused(busy.programs.start("admin", { server: 7 }, "browser-1"), 409, /server 7 is in use by eval z1/);
  assert.equal(busy.started.length, 0);
});

test("the owner's answer 1: the world API takes no lock and runs beside an agent's run, never beside an eval's or another job's", async () => {
  const h = harness();
  // Beside an agent's run: its lock held as npm run agent, also a run of the page in the box (reserved, not by an eval).
  h.servers[1] = { ...h.servers[1], lock: "held", holderKind: "agent", holder: "npm run agent (Ada) (pid 9)", reserved: true };
  await h.programs.start("world-api", { server: 2 }, "browser-1");
  assert.deepEqual(h.acquired, [], "no lock taken for it");
  assert.equal(h.programs.runView("world-api")?.holds, null);
  assert.equal(h.programs.observes(2), true);
  assert.equal(h.programs.observes(3), false);
  assert.equal((await h.programs.view()).programs.find((p) => p.id === "world-api")?.observing, 2);
  h.started[0].child.exit(0);
  await tick();
  assert.equal(h.programs.observes(2), false);
  for (const [look, why] of [
    [{ lock: "held", holderKind: "other", holder: "eval z1-dragon-from-nothing/brain, 1 run(s) (pid 7)" }, /in use by eval z1.*beside an agent's run only/],
    [{ lock: "held", holderKind: "other", holder: "coordinator: z1 nightly (pid 8)" }, /in use by coordinator/],
    [{ lock: "held", holderKind: "other", holder: "npm run test:body (pid 10)" }, /in use by npm run test:body/],
    [{ lock: "held", holderKind: "other", holder: "supervisor: admin mode on server 2 (pid 11)" }, /in use by supervisor: admin mode/],
    [{ lock: "unreadable" }, /cannot be read/],
    [{ busy: true }, /busy/],
    [{ evalReserved: true, reserved: true }, /an eval or an arena run is starting on server 2 or plays on it/]
  ] as const) {
    h.servers[1] = Object.assign({ ...h.servers[1], lock: "free", holderKind: null, holder: null, busy: false, reserved: false, evalReserved: false }, look) as ServerLook;
    await refused(h.programs.start("world-api", { server: 2 }, "browser-1"), 409, why);
  }
  assert.equal(h.started.length, 1);
  // Its card's servers: one an agent's run holds is offered for the world API, one an eval holds is not.
  h.servers[2] = { ...h.servers[2], lock: "held", holderKind: "agent", holder: "npm run agent (Bo)" };
  h.servers[3] = { ...h.servers[3], lock: "held", holderKind: "other", holder: "eval z1" };
  const servers = (await h.programs.view()).servers;
  assert.deepEqual([servers[2].observable, servers[3].observable, servers[2].up], [true, false, true]);
});

test("the owner's answer 2: the admin mode's window opens with its start, 60 minutes unless 10 or shut is chosen; no question of its own", async () => {
  assert.deepEqual(checkArgs("admin", { server: 1 }), { server: 1, drafter: "real", arm: 3600 });
  const h = harness();
  assert.equal(PROGRAMS.find((p) => p.id === "admin")?.asks, false);
  for (const [args, arm] of [[{ server: 1 }, "3600"], [{ server: 1, arm: 600 }, "600"], [{ server: 1, arm: 0 }, "0"]] as const) {
    await h.programs.start("admin", args, "browser-1");
    const s = h.started.at(-1)!;
    assert.deepEqual(s.args.slice(s.args.indexOf("--arm"), s.args.indexOf("--arm") + 2), ["--arm", arm]);
    assert.match(h.programs.runView("admin")!.command, new RegExp(`--arm ${arm}$`));
    s.child.exit(0);
    await wait(30);
  }
});

test("a throw between the lock and the entry gives the lock back (ctl5's review, point 11)", async () => {
  const h = harness({ dirIsFile: true });
  await assert.rejects(h.programs.start("admin", { server: 2 }, "browser-1"));
  assert.deepEqual(h.acquired.map((a) => a[0]), [2]);
  assert.deepEqual(h.released, [2]);
  assert.equal(h.started.length, 0);
  assert.equal(h.programs.holds(2), false);
});

test("the admin mode needs MC_VANILLA=build-assist and the pipeline's Python, said before a click too", async () => {
  const strict = harness({ env: { MC_VANILLA: "" } });
  await refused(strict.programs.start("admin", { server: 1 }, "browser-1"), 409, /MC_VANILLA=build-assist/);
  assert.equal(strict.acquired.length, 0);
  assert.match((await strict.programs.view()).programs.find((p) => p.id === "admin")!.blocked ?? "", /MC_VANILLA=build-assist/);
  const none = harness({ python: false });
  await refused(none.programs.start("planner", {}, "browser-1"), 409, /pipeline:setup/);
  assert.equal(none.started.length, 0);
});

test("output: the secrets hidden first (also across two chunks), colours and direction controls out, the supervisor's own lines unmistakable, bounded, the file written", async () => {
  const h = harness();
  await h.programs.start("stats-backfill", {}, "browser-1");
  const child = h.started[0].child;
  child.stdout.write(`key is ${SECRET.slice(0, 9)}`);
  child.stdout.write(`${SECRET.slice(9)} here\n\x1b[31mred\x1b[0m\n`);
  child.stdout.write(`[supervisor] ended: exit 0\nab${String.fromCodePoint(0x202e)}cd${String.fromCodePoint(0x2066)}e\n`);
  child.stderr.write(`${"x".repeat(5000)}\n`);
  for (let i = 0; i < MAX_LINES + 10; i++) child.stdout.write(`line ${i}\n`);
  child.stdout.write("no newline at the end");
  await tick();
  child.exit(0);
  await tick();
  const out = h.programs.output("stats-backfill", 5000);
  assert.ok(out.lines.length <= MAX_LINES);
  assert.ok(out.dropped > 0);
  assert.equal(out.lines.at(-2), "no newline at the end");
  assert.match(out.lines.at(-1)!, /^\[supervisor\] ended: exit 0$/);
  const file = fs.readFileSync(path.join(h.dir, "programs", "stats-backfill.log"), "utf8");
  assert.ok(!file.includes(SECRET) && !JSON.stringify(out).includes(SECRET));
  assert.ok(file.includes("key is [hidden] here"));
  assert.ok(file.includes("\nred\n"), "colours taken out");
  assert.ok(file.includes("\n[program] [supervisor] ended: exit 0\n"), "a program cannot write the supervisor's line");
  assert.ok(file.includes("\nabcde\n"), "direction controls taken out");
  assert.ok(file.split("\n").every((l) => l.length <= 1001));
  assert.equal(keptLine(`a\u0007b ${SECRET}`, [SECRET]), "ab [hidden]");
  assert.deepEqual(h.lines.at(-1), { by: "browser-1", action: "program-ended", program: "stats-backfill", server: null, outcome: "ok", status: 200, exit: 0 });
});

test("output after the exit (a child of the program still printing): the file closes at the streams' end; a line later is kept above the end line", async () => {
  const h = harness();
  await h.programs.start("stats-backfill", {}, "browser-1");
  const child = h.started[0].child;
  child.emit("exit", 0, null);
  child.stdout.write("still printing\n");
  await tick();
  assert.equal(h.programs.runView("stats-backfill")?.state, "running", "not ended before its streams end");
  child.emit("close", 0, null);
  await tick();
  child.stdout.write(`late ${SECRET}\n`);
  await tick();
  const out = h.programs.output("stats-backfill", 50).lines;
  assert.deepEqual(out.slice(-3), ["still printing", `[supervisor] after its end: late [hidden]`, "[supervisor] ended: exit 0"]);
  const file = fs.readFileSync(path.join(h.dir, "programs", "stats-backfill.log"), "utf8");
  assert.ok(file.trimEnd().endsWith("[supervisor] ended: exit 0"));
});

test("stop: the pipe to the guard closed, then a kill after the grace; a stop that fails is said and can be asked again", async () => {
  const h = harness({ graceMs: 10 });
  await refused(() => h.programs.stop("test-body"), 409, /nothing to stop/);
  await h.programs.start("test-body", { server: 2 }, "browser-1");
  const accepted = h.programs.stop("test-body");
  assert.match(accepted.message, /locks are the tool's to give back.*can read as held/);
  assert.deepEqual(h.killed, [[1001, "stop"]]);
  assert.equal(h.programs.runView("test-body")?.state, "stopping");
  h.killOk.kill = false;
  await wait(30);
  assert.deepEqual(h.killed, [[1001, "stop"], [1001, "kill"]], "killed by the supervisor once its grace is over");
  const failed = h.programs.runView("test-body")!;
  assert.equal(failed.state, "running");
  assert.match(failed.stopProblem ?? "", /taskkill answered 128/);
  assert.ok(h.warnings.some((w) => /did not end it/.test(w)));
  h.killOk.kill = true;
  h.programs.stop("test-body");
  assert.equal(h.programs.runView("test-body")?.stopProblem, null);
  h.started[0].child.exit(1);
  await tick();
  assert.equal(h.programs.runView("test-body")?.stopped, true);
  assert.equal(h.lines.at(-1)?.outcome, "cancelled");
});

test("a program that cannot be started at all (spawn's error): ended, said, its lock given back", async () => {
  const h = harness();
  await h.programs.start("admin", { server: 1 }, "browser-1");
  h.started[0].child.emit("error", new Error(`spawn ENOENT ${SECRET}`));
  await tick();
  await tick();
  const view = h.programs.runView("admin")!;
  assert.equal(view.state, "ended");
  assert.match(view.failed ?? "", /could not be started: spawn ENOENT \[hidden\]/);
  assert.deepEqual(h.released, [1]);
  const thrown = harness({ startThrows: true });
  await refused(thrown.programs.start("admin", { server: 1 }, "browser-1"), 500, /could not be started/);
  await tick();
  assert.deepEqual(thrown.released, [1]);
});

test("the supervisor's end: what it started is stopped; an ended one's lock given back, one that does not end keeps it and is said; no start during it", async () => {
  const h = harness({ graceMs: 10 });
  await h.programs.start("world-api", { server: 8 }, "browser-1");
  await h.programs.start("admin", { server: 6 }, "browser-1");
  await h.programs.start("inference", {}, "browser-1");
  const slow = harness();
  const closing = h.programs.close();
  await tick();
  assert.deepEqual(h.killed.map((k) => k[1]), ["stop", "stop", "stop"]);
  h.started[0].child.exit(1);
  h.started[2].child.exit(1);
  await closing;
  assert.deepEqual(h.released, [], "the admin mode did not end: its lock stays");
  assert.ok(h.warnings.some((w) => /npm run admin \(pid \d+\) did not end.*server 6's lock stays/.test(w)));
  await refused(h.programs.start("inference", {}, "browser-1"), 409, /supervisor is ending/);
  // A start whose looks were under way when the end came: nothing is spawned.
  let letGo: () => void = () => undefined;
  const gate = new Promise<void>((r) => (letGo = r));
  const p = new Programs({
    dir: path.join(slow.dir, "p2"),
    context: () => slow.ctx,
    start: () => assert.fail("spawned after the end"),
    servers: async () => {
      await gate;
      return slow.servers;
    },
    acquire: () => ({ release: () => undefined }),
    listens: async () => false,
    secrets: () => []
  });
  const late = p.start("test-body", { server: 1 }, "browser-1");
  await tick();
  await p.close();
  letGo();
  await refused(late, 409, /supervisor is ending/);
});

test("progress: counts from the tools' own lines (Node 26's spec reporter in a pipe, TAP, the shards' lines), never their words", () => {
  const p: CheckProgress = { passed: 0, failed: 0, files: 0, broken: 0, logDir: null, summary: false };
  const suites: string[] = [];
  // As this PC's Node 26 printed a sample into a pipe (ctl5.md, section 8, point 7).
  for (const line of ["✔ a (0.36ms)", "▶ s", "  ✔ b (0.0798ms)", "  ✖ c (0.0977ms)", "✖ s (0.3377ms)", "✔ d (0.3539ms)"]) countLine("body", line, p, suites);
  assert.deepEqual([p.passed, p.failed, p.summary], [3, 1, false], "a suite's own closing line is no test");
  for (const line of ["ℹ tests 4", "ℹ suites 1", "ℹ pass 3", "ℹ fail 1", "ℹ cancelled 0", "ℹ skipped 0", "ℹ duration_ms 128.069", "✖ failing tests:", "✖ c (0.0977ms)"]) countLine("body", line, p, suites);
  assert.deepEqual([p.passed, p.failed, p.summary], [3, 1, true], "the summary's counts; the failures listed after it are not counted again");
  const tap: CheckProgress = { passed: 0, failed: 0, files: 0, broken: 0, logDir: null, summary: false };
  for (const line of ["# pass 10", "# fail 2", "# duration_ms 4000.5"]) countLine("body", line, tap);
  assert.deepEqual([tap.passed, tap.failed, tap.summary], [10, 2, true]);
  const s: CheckProgress = { passed: 0, failed: 0, files: 0, broken: 0, logDir: null, summary: false };
  for (const line of [
    "12 test files on server 1, server 2; logs in C:\\Users\\x\\repo\\runs\\itest_2026-11-26T10-00-00",
    "[server 1] src/body/a.itest.ts: 4 passed, 1 failed, 2 cancelled in 1m02s",
    "[server 2] src/body/b.itest.ts: no result (exit code 1) in 5s",
    "[server 2] src/body/c.itest.ts: 3 passed, 0 failed in 30m00s; TIMEOUT: killed at its limit of 30m00s"
  ])
    countLine("shards", line, s);
  assert.deepEqual(s, { passed: 7, failed: 3, files: 3, broken: 2, logDir: "itest_2026-11-26T10-00-00", summary: false }, "cancelled ones count as failed, as the tool's summary does");
  countLine("shards", "Tests 10 | passed 7 | failed 3 | wall 31m on 2 server(s)", s);
  assert.equal(s.summary, true);
});

test("old1: test:body's files one at a time: each file's tests counted on, its summary ends only that file, the last line the whole", () => {
  const p: CheckProgress = { passed: 0, failed: 0, files: 0, broken: 0, logDir: null, summary: false };
  const suites: string[] = [];
  const lines = [
    "[file 1/3] src/body/a.itest.ts",
    "difficulty before src/body/a.itest.ts: normal, set to easy",
    "✔ a1 (0.3ms)",
    "▶ s",
    "  ✔ b (0.1ms)",
    "  ✖ c (0.1ms)",
    "✖ s (0.4ms)",
    "ℹ tests 3",
    "ℹ pass 2",
    "ℹ fail 1",
    "ℹ cancelled 0",
    "ℹ duration_ms 128.0",
    "✖ failing tests:",
    "✖ c (0.1ms)",
    "[file 2/3] src/body/b.itest.ts",
    "✔ d (0.3ms)",
    "✖ e (0.3ms)",
    "ℹ tests 2",
    "ℹ pass 1",
    "ℹ fail 0",
    "ℹ cancelled 1",
    "ℹ duration_ms 10.0",
    "✖ failing tests:",
    "✖ e (0.3ms)"
  ];
  for (const line of lines) countLine("body", line, p, suites);
  assert.deepEqual([p.passed, p.failed, p.files, p.summary], [3, 2, 1, false], "two files' tests, the lists after their summaries not again, a cancelled one once");
  for (const line of ["[file 3/3] src/body/c.itest.ts", "✔ f (1ms)", "ℹ pass 1", "ℹ duration_ms 1.0", "", "3 of 3 file(s) run: 2 with a failure:", "  src/body/a.itest.ts"]) countLine("body", line, p, suites);
  assert.deepEqual([p.passed, p.failed, p.files, p.summary], [4, 2, 3, true]);
  countLine("body", "✔ later (1ms)", p, suites);
  assert.equal(p.passed, 4, "nothing after the end");
});

// ctl6 (the owner's word of 2026-12-15): a launch with Build tools starts the build services as npm run up does.
// The planner's world is a closed choice; the services are looked at, started unless they answer, and waited for.
function servicesHarness(o: Parameters<typeof harness>[0] & { waitMs?: number } = {}): Harness {
  const h = harness(o);
  // The same programs with a short wait: the harness's own has npm run up's two minutes.
  const made = h.programs as unknown as { o: { serviceWaitMs?: number; servicePollMs?: number } };
  made.o.serviceWaitMs = o.waitMs ?? 400;
  made.o.servicePollMs = 5;
  return h;
}

/** A started service answers on its port a moment later, as a real one does once it has loaded. */
function answerWhenStarted(h: Harness, ports: Record<string, number> = { "building_inference.main": 8766, "settlement_planner": 8768 }): () => void {
  const timer = setInterval(() => {
    for (const s of h.started) for (const [word, port] of Object.entries(ports)) if (s.args.join(" ").includes(word)) h.listening.add(port);
  }, 3);
  return () => clearInterval(timer);
}

test("ctl6: the planner's world is observer or agent: the World API's port by default, the box's port for a launch", async () => {
  assert.deepEqual(checkArgs("planner", {}), { world: "observer" });
  assert.deepEqual(checkArgs("planner", { world: "agent" }), { world: "agent" });
  assert.throws(() => checkArgs("planner", { world: "http://evil.example" }), /world is observer or agent/);
  assert.throws(() => checkArgs("planner", { world: 18770 }), /world is observer or agent/);
  assert.throws(() => checkArgs("inference", { world: "agent" }), /from the page, not world/, "no other program takes it");
  const card = harness();
  await card.programs.start("planner", {}, "browser-1");
  assert.equal(card.started[0].env.PIPELINE_PLANNER_WORLD_API_URL, "http://127.0.0.1:8767", "the card's planner as before");
  const launch = harness();
  await launch.programs.start("planner", { world: "agent" }, "browser-1");
  assert.equal(launch.started[0].env.PIPELINE_PLANNER_WORLD_API_URL, "http://127.0.0.1:18770");
  assert.equal(launch.started[0].env.PIPELINE_PLANNER_PLACEMENT, "agents");
  assert.equal(launch.started[0].env.PIPELINE_PLANNER_INFERENCE_URL, "http://127.0.0.1:8766");
  // The box's port moved (BOX_WORLD_API_PORT), in the supervisor's environment or told by its run context.
  const moved = harness({ env: { BOX_WORLD_API_PORT: "18771" } });
  await moved.programs.start("planner", { world: "agent" }, "browser-1");
  assert.equal(moved.started[0].env.PIPELINE_PLANNER_WORLD_API_URL, "http://127.0.0.1:18771");
  const told = harness();
  told.ctx.worldApiPort = 18772;
  await told.programs.start("planner", { world: "agent" }, "browser-1");
  assert.equal(told.started[0].env.PIPELINE_PLANNER_WORLD_API_URL, "http://127.0.0.1:18772");
  const shown = (await launch.programs.view()).programs.find((p) => p.id === "planner");
  assert.match(shown?.run?.command ?? "", /its world the bot of the agent that builds/);
  assert.match((await card.programs.view()).programs.find((p) => p.id === "planner")?.run?.command ?? "", /its world the World API's observer on 8767/);
});

test("ctl6: neither service answers: /v1 is started and waited for, then the planner with the agent's bot as its world", async () => {
  const h = servicesHarness();
  const stop = answerWhenStarted(h);
  const said: string[] = [];
  try {
    assert.deepEqual(await h.programs.ensureBuildServices("browser-1", { say: (line) => said.push(line) }), { inference: "started", planner: "started" });
  } finally {
    stop();
  }
  assert.deepEqual(h.started.map((s) => s.args.slice(-1)[0]), ["building_inference.main", "from settlement_planner.service.app import run; run()"]);
  assert.equal(h.started[1].env.PIPELINE_PLANNER_WORLD_API_URL, "http://127.0.0.1:18770");
  assert.equal(said.length, 2);
  assert.match(said[0], /started .* waiting until it answers on 127\.0\.0\.1:8766/);
  assert.match(said[1], /waiting until it answers on 127\.0\.0\.1:8768/);
  // Both run on as programs of this page: their cards show and stop them.
  const view = await h.programs.view();
  assert.deepEqual(view.programs.filter((p) => p.run?.state === "running").map((p) => p.id).sort(), ["inference", "planner"]);
  assert.deepEqual(view.programs.filter((p) => p.run?.state === "running").map((p) => p.run?.by), ["browser-1", "browser-1"], "started by the browser that launched");
  // A second launch finds both answering and starts nothing.
  assert.deepEqual(await h.programs.ensureBuildServices("browser-2"), { inference: "answers", planner: "answers" });
  assert.equal(h.started.length, 2);
});

test("ctl6: services that answer already are left as they are, whoever started them, with no Python on this PC either", async () => {
  const h = servicesHarness({ python: false });
  h.listening.add(8766).add(8768);
  const said: string[] = [];
  assert.equal(await h.programs.buildServicesProblem(), null);
  assert.deepEqual(await h.programs.ensureBuildServices("browser-1", { say: (line) => said.push(line) }), { inference: "answers", planner: "answers" });
  assert.equal(h.started.length, 0);
  assert.equal(said.length, 2);
  for (const line of said) assert.match(line, /answers on 127\.0\.0\.1:876[68] already: left as it is/);
  // Only /v1 answers (npm run up's, its planner stopped): the planner alone is started.
  const one = servicesHarness();
  one.listening.add(8766);
  const stop = answerWhenStarted(one);
  try {
    assert.deepEqual(await one.programs.ensureBuildServices("browser-1"), { inference: "answers", planner: "started" });
  } finally {
    stop();
  }
  assert.equal(one.started.length, 1);
});

test("ctl6: what stands in the way is said: no Python, the admin mode, the setup; eyes1: a card's planner with no observer no longer does", async () => {
  const noPython = servicesHarness({ python: false });
  assert.match((await noPython.programs.buildServicesProblem()) ?? "", /no Python for the build pipeline .* run Set up the build pipeline/);
  await refused(noPython.programs.ensureBuildServices("browser-1"), 409, /the build services are not started: no Python for the build pipeline/);
  assert.equal(noPython.started.length, 0);

  const admin = servicesHarness();
  await admin.programs.start("admin", { server: 2 }, "browser-1");
  assert.match((await admin.programs.buildServicesProblem()) ?? "", /the admin mode runs .* hands out no work packages to agents\. Stop it under Services first/);
  await refused(admin.programs.ensureBuildServices("browser-1"), 409, /the admin mode runs/);
  assert.equal(admin.started.length, 1, "nothing but the admin mode was started");

  const setup = servicesHarness();
  await setup.programs.start("pipeline-setup", {}, "browser-1");
  assert.match((await setup.programs.buildServicesProblem()) ?? "", /the build pipeline is being set up .* Wait for it to end/);

  // eyes1: the card's planner has the observer as its one world API. An agent's settlement is read through the
  // agent's own bots, so such a planner serves a launch with or without an observer (ctl6 refused it without one).
  const card = servicesHarness();
  await card.programs.start("planner", {}, "browser-1");
  card.listening.add(8768);
  assert.equal(await card.programs.buildServicesProblem(), null, "the card's planner is left as it is, with no observer too");
  await card.programs.start("world-api", { server: 4 }, "browser-1");
  card.listening.add(8767);
  assert.equal(await card.programs.buildServicesProblem(), null, "and with the observer");
  // A planner this page started for a launch before is fine as it is.
  const launch = servicesHarness();
  await launch.programs.start("planner", { world: "agent" }, "browser-1");
  launch.listening.add(8768).add(8766);
  assert.equal(await launch.programs.buildServicesProblem(), null);
});

test("ctl6: a service that ends before it answers, one that never answers and a cancelled start are refused in words", async () => {
  const ended = servicesHarness();
  const work = ended.programs.ensureBuildServices("browser-1");
  for (let i = 0; i < 50 && ended.started.length === 0; i++) await wait(2);
  ended.started[0].child.stdout.write("ModuleNotFoundError: No module named 'building_inference'\n");
  await wait(5);
  ended.started[0].child.exit(1);
  await refused(work, 409, /\/v1.* ended before it answered on 127\.0\.0\.1:8766 \(exit 1\): its output is on its card under Services\. Its last lines: .*ModuleNotFoundError/);
  assert.equal(ended.started.length, 1, "the planner is not started after a /v1 that failed");

  const never = servicesHarness({ waitMs: 40 });
  await refused(never.programs.ensureBuildServices("browser-1"), 409, /did not answer on 127\.0\.0\.1:8766 within 0 s: its output is on its card under Services/);
  assert.equal(never.started.length, 1);
  // The program goes on: a start that takes longer than the wait is found running by the next launch, and waited for, not started twice.
  const stop = answerWhenStarted(never);
  try {
    assert.deepEqual(await never.programs.ensureBuildServices("browser-1"), { inference: "started", planner: "started" });
  } finally {
    stop();
  }
  assert.equal(never.started.length, 2, "one /v1, one planner");

  const cancelled = servicesHarness();
  const abort = new AbortController();
  const waiting = cancelled.programs.ensureBuildServices("browser-1", { signal: abort.signal });
  for (let i = 0; i < 50 && cancelled.started.length === 0; i++) await wait(2);
  abort.abort();
  await refused(waiting, 409, /cancelled while .* was starting; it goes on starting and is stopped on its card under Services/);
});

test("ctl6: two launches at once start each service once", async () => {
  const h = servicesHarness();
  const stop = answerWhenStarted(h);
  try {
    const both = await Promise.all([h.programs.ensureBuildServices("browser-1"), h.programs.ensureBuildServices("browser-2")]);
    assert.deepEqual(both, [{ inference: "started", planner: "started" }, { inference: "answers", planner: "answers" }]);
  } finally {
    stop();
  }
  assert.equal(h.started.length, 2);
  // A look that failed does not hold the next one.
  const again = servicesHarness({ python: false });
  await refused(again.programs.ensureBuildServices("browser-1"), 409);
  again.listening.add(8766).add(8768);
  assert.deepEqual(await again.programs.ensureBuildServices("browser-1"), { inference: "answers", planner: "answers" });
});

test("bmod1: /v1 and the planner take a model and its provider from the page; pipeline/.env's where none is given", async () => {
  assert.deepEqual(checkArgs("inference", {}), {});
  assert.deepEqual(checkArgs("inference", { model: "", modelProvider: "" }), {}, "empty is pipeline/.env's");
  assert.deepEqual(checkArgs("inference", { model: "claude-sonnet-5", modelProvider: "anthropic" }), { model: "claude-sonnet-5", modelProvider: "anthropic" });
  assert.deepEqual(checkArgs("planner", { world: "agent", model: "gpt-6.2-sol" }), { world: "agent", model: "gpt-6.2-sol" });
  assert.throws(() => checkArgs("inference", { model: "gpt; rm -rf /" }), /model is a model's name/);
  assert.throws(() => checkArgs("inference", { model: 5 }), /model is a model's name/);
  assert.throws(() => checkArgs("planner", { modelProvider: "gemini" }), /modelProvider is openai or anthropic/);
  assert.throws(() => checkArgs("world-api", { server: 1, model: "x" }), /not model/, "no other program takes it");
  const h = harness();
  await h.programs.start("inference", { model: "claude-sonnet-5", modelProvider: "anthropic" }, "browser-1");
  assert.equal(h.started[0].env.PIPELINE_DRAFT_MODEL, "claude-sonnet-5");
  assert.equal(h.started[0].env.PIPELINE_DRAFT_PROVIDER, "anthropic");
  await h.programs.stop("inference");
  const p = harness();
  await p.programs.start("planner", { model: "gpt-6.2-sol" }, "browser-1");
  assert.equal(p.started[0].env.PIPELINE_PLANNER_LLM_MODEL, "gpt-6.2-sol");
  assert.equal(p.started[0].env.PIPELINE_PLANNER_LLM_PROVIDER, undefined, "the provider not chosen stays the file's");
  assert.match((await p.programs.view()).programs.find((x) => x.id === "planner")?.run?.command ?? "", /its layout model gpt-6\.2-sol/);
  const plain = harness();
  await plain.programs.start("inference", {}, "browser-1");
  assert.equal(plain.started[0].env.PIPELINE_DRAFT_MODEL, undefined, "no model chosen: none set, pipeline/.env decides");
  assert.match((await plain.programs.view()).programs.find((x) => x.id === "inference")?.run?.command ?? "", /its design model pipeline\/\.env's/);
});

test("bmod1: serviceModelEnv sets only what was chosen", () => {
  assert.deepEqual(serviceModelEnv("PIPELINE_DRAFT_", {}), {});
  assert.deepEqual(serviceModelEnv("PIPELINE_DRAFT_", { model: "m" }), { PIPELINE_DRAFT_MODEL: "m" });
  assert.deepEqual(serviceModelEnv("PIPELINE_PLANNER_LLM_", { model: "m", modelProvider: "openai" }), { PIPELINE_PLANNER_LLM_MODEL: "m", PIPELINE_PLANNER_LLM_PROVIDER: "openai" });
});

test("bmod1: the page is told pipeline/.env's models, and no key", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bmod1-"));
  const file = path.join(dir, ".env");
  fs.writeFileSync(file, "PIPELINE_DRAFT_PROVIDER=openai\nPIPELINE_DRAFT_MODEL=gpt-6.2-sol\nOPENAI_API_KEY=sk-secret\nPIPELINE_PLANNER_LLM_MODEL= gpt-5.6-sol \n");
  try {
    const models = pipelineModels(file);
    assert.deepEqual(models, { design: { provider: "openai", model: "gpt-6.2-sol" }, layout: { provider: "", model: "gpt-5.6-sol" } });
    assert.doesNotMatch(JSON.stringify(models), /sk-secret/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  assert.deepEqual(pipelineModels(path.join(dir, "none")), { design: { provider: "", model: "" }, layout: { provider: "", model: "" } }, "no file: none named");
});

test("bmod1: a launch's models go to the services it starts; one that answers keeps its own and the start says so", async () => {
  const h = servicesHarness();
  const stop = answerWhenStarted(h);
  try {
    await h.programs.ensureBuildServices("browser-1", { models: { design: { provider: "anthropic", model: "claude-sonnet-5" }, layout: { provider: "", model: "gpt-6.2-sol" } } });
  } finally {
    stop();
  }
  assert.equal(h.started[0].env.PIPELINE_DRAFT_MODEL, "claude-sonnet-5");
  assert.equal(h.started[0].env.PIPELINE_DRAFT_PROVIDER, "anthropic");
  assert.equal(h.started[1].env.PIPELINE_PLANNER_LLM_MODEL, "gpt-6.2-sol");
  assert.equal(h.started[1].env.PIPELINE_PLANNER_LLM_PROVIDER, undefined);
  assert.equal(h.started[1].env.PIPELINE_PLANNER_WORLD_API_URL, "http://127.0.0.1:18770", "its world as ctl6 has it");
  const said: string[] = [];
  await h.programs.ensureBuildServices("browser-2", { say: (line) => said.push(line), models: { design: { provider: "", model: "gpt-6.2-sol" }, layout: { provider: "", model: "" } } });
  assert.equal(h.started.length, 2, "nothing started twice");
  assert.match(said[0], /already: left as it is; the design model chosen \(gpt-6\.2-sol\) is not its own unless it was started so: stop it under Services/);
  assert.doesNotMatch(said[1], /model chosen/, "no model chosen for the planner: nothing to say");
});
