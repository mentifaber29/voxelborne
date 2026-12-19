// Stage 5: an eval's and an arena's run through the supervisor's runs (runs.ts) on a recorded Docker
// (fakeBox.ts): the container's command is the eval's CLI with the description's arguments, no shell;
// the CPU gate first (a gate of the test's own), cancellable and with a longest wait, holding its server
// but not counted among the starts at once; the difficulty after the build and before the last look,
// through the step given (difficulty.test.ts holds the lock and RCON); and the list that shows an eval
// as what it is, its runs ended read from its log, another's eval from its command.
import assert from "node:assert/strict";
import { test } from "node:test";
import { secretValues } from "./config";
import type { GateOptions, GateOutcome } from "./cpuGate";
import { evalCatalog } from "./evalCatalog";
import { FakeBox, boxContainer, composeCommand, dashboardContainer, othersRun, poolContainer } from "./fakeBox";
import { knownProviders, type RunContext } from "./runDescription";
import { LABEL, Runs, evalOfCommand, progressOfLog, type RunsOptions } from "./runs";
import { Refusal } from "./supervisor";
import type { Difficulty } from "./types";

const SECRETS = secretValues({ RCON_PASSWORD: "rcon-secret-4711", OPENAI_API_KEY: "sk-openai-0123456789" }, "a".repeat(64));
const CTX: RunContext = { providers: knownProviders({ OPENAI_API_KEY: "sk-openai-0123456789" }, null), maxPlayers: 8, baseUrlSet: false, providersFile: null };
const Z1 = { kind: "eval", server: 6, scenario: "z1-dragon-from-nothing", evalAgent: "brain", runs: 1, chat: "on", out: "z10l-s6" };

/** A gate the test opens, closes or lets the start cancel; it records what it was asked. */
function gate() {
  const asked: GateOptions[] = [];
  let settle: (o: GateOutcome) => void = () => undefined;
  const fn = (o: GateOptions): Promise<GateOutcome> => {
    asked.push(o);
    o.onCheck?.({ idle: 31, probe: 40, inRow: 0, waitedMs: 0 });
    return new Promise((resolve) => {
      settle = resolve;
      o.signal.addEventListener("abort", () => resolve({ open: false, why: "cancelled", waitedMs: 5 }), { once: true });
    });
  };
  return { fn, asked, open: () => settle({ open: true, waitedMs: 66_000 }), timeout: () => settle({ open: false, why: "timeout", waitedMs: 240 * 60_000 }) };
}

function setup(more: Partial<RunsOptions> = {}, box = new FakeBox([boxContainer(), dashboardContainer(), poolContainer(6)])) {
  let ids = 0;
  const order: string[] = [];
  const difficulty: Array<[number, Difficulty, string]> = [];
  const docker: RunsOptions["docker"] = async (args, options) => {
    if (args[0] === "compose") order.push(composeCommand(args) ?? "?");
    return box.run(args, options);
  };
  const runs = new Runs({
    docker,
    checkout: "C:/checkout",
    composeFile: "C:/checkout/compose.agent.yaml",
    supervisorId: "5e0000000001",
    image: "voxelborne-box:0123456789",
    composeEnv: () => ({}),
    context: () => CTX,
    secrets: SECRETS,
    lock: () => ({ state: "free" }),
    server: async () => ({ up: true }),
    envFileExists: () => true,
  // The eval code as the catalogue read it: this checkout's (the box's checkout here is a name only).
  codeVersion: () => evalCatalog().version,
    newId: () => (++ids).toString(16).padStart(12, "b"),
    setDifficulty: async (n, d, job) => {
      order.push(`difficulty ${d}`);
      difficulty.push([n, d, job]);
      return "Set the difficulty to Easy";
    },
    ...more
  });
  return { runs, box, order, difficulty };
}

const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 20));

test("an eval's start: the gate, the build, the difficulty, then the eval's CLI in the container, no shell", async () => {
  const g = gate();
  const { runs, box, order, difficulty } = setup({ gate: g.fn });
  const accepted = await runs.start(Z1, "browser-1");
  assert.match(accepted.message, /^run b{11}1 is starting: eval z1-dragon-from-nothing with brain on server 6; it waits for the CPU gate first$/);
  await settle();
  assert.deepEqual(order, [], "nothing is built or made while the gate is closed");
  assert.equal(g.asked[0].maxMs, 240 * 60_000, "the longest wait the description says");
  const waiting = (await runs.list()).runs.find((r) => r.id === accepted.id);
  assert.equal(waiting?.state, "starting");
  assert.equal(waiting?.kind, "eval");
  assert.equal(waiting?.cancellable, true);
  assert.match(waiting?.phase ?? "", /^waiting for the CPU gate: 0 of 3 checks in a row passed \(idle 31 %, probe 40\.0\), 0 of at most 240 minutes$/);
  g.open();
  await runs.idle();
  assert.deepEqual(order, ["build", "difficulty easy", "run"], "the difficulty after the build, before the container");
  assert.deepEqual(difficulty, [[6, "easy", `supervisor: difficulty easy before run ${accepted.id}`]]);
  const run = box.calls.map((c) => c.args).find((a) => a[0] === "compose" && composeCommand(a) === "run");
  assert.ok(run);
  const cmd = run.slice(run.indexOf("agent") + 1);
  assert.deepEqual(cmd, ["node", "--import", "tsx", "src/eval/cli.ts", "--scenario=z1-dragon-from-nothing", "--agent=brain", "--runs=1", "--out=runs/z10l-s6"]);
  assert.ok(!run.includes("sh") && !run.includes("-c") && !run.includes("npm"), "no shell, no npm");
  assert.ok(run.includes("BRAIN_CHAT=on") && run.includes("EVAL_BOT_USERNAME=EvalBot") && run.includes("MC_SERVER=6"));
  assert.ok(run.includes(`${LABEL.bots}=EvalBot`), "the eval's bot in the label");
  const view = (await runs.list()).runs.find((r) => r.id === accepted.id);
  assert.equal(view?.kind, "eval");
  assert.deepEqual(view?.eval, { scenario: "z1-dragon-from-nothing", agent: "brain", arena: null, runs: 1, maxSeconds: 36000, maxCalls: 3000 });
  assert.deepEqual(view?.bots, ["EvalBot"]);
  assert.deepEqual(view?.progress, { done: 0, of: 1 }, "running, no run ended yet");
  assert.equal(view?.goal, null);
});

test("a start at the gate holds its server but not a place among the starts at once; cancel ends the wait at once", async () => {
  const g = gate();
  const box = new FakeBox([boxContainer(), dashboardContainer(), poolContainer(6), poolContainer(7), poolContainer(8)]);
  const { runs, order } = setup({ gate: g.fn }, box);
  const a = await runs.start({ ...Z1, server: 6 }, "browser-1");
  const b = await runs.start({ ...Z1, server: 7 }, "browser-1");
  await settle();
  const listed = await runs.list();
  assert.equal(listed.starting, 0, "two at the gate count for nothing");
  await assert.rejects(runs.start({ ...Z1, server: 6 }, "browser-1"), (e: unknown) => e instanceof Refusal && e.status === 409 && /a run is starting on server 6 already/.test(e.message));
  // An agent's start still has its place.
  const agent = await runs.start({ server: 8, bots: ["Alex"], buildImage: false }, "browser-1");
  // Not idle(): the two at the gate wait until they are cancelled.
  for (let i = 0; i < 100 && !order.includes("run"); i++) await settle();
  assert.equal((await runs.list()).runs.find((r) => r.id === agent.id)?.state, "running");
  runs.cancel(a.id);
  runs.cancel(b.id);
  await runs.idle();
  assert.deepEqual(order, ["run"], "only the agent's container: no build, no container for the cancelled ones");
  const failed = (await runs.list()).runs.filter((r) => r.id === a.id || r.id === b.id);
  assert.deepEqual(failed.map((r) => r.state), ["failed", "failed"]);
  assert.match(failed[0].ended ?? "", /cancelled while it waited for the CPU gate/);
});

test("the gate's longest wait: the start fails and nothing is built or made", async () => {
  const g = gate();
  const { runs, order } = setup({ gate: g.fn });
  const a = await runs.start({ ...Z1, gateMinutes: 5 }, "browser-1");
  await settle();
  assert.equal(g.asked[0].maxMs, 5 * 60_000);
  g.timeout();
  await runs.idle();
  assert.deepEqual(order, []);
  assert.match((await runs.list()).runs.find((r) => r.id === a.id)?.ended ?? "", /the CPU gate did not open within 5 minutes: nothing was started/);
});

test("without the gate and the difficulty an eval starts as an agent does; the supervisor's end cancels a wait at the gate", async () => {
  const { runs, order, difficulty } = setup({ gate: async () => assert.fail("no gate") });
  await runs.start({ ...Z1, gate: false, difficulty: "", buildImage: false }, "browser-1");
  await runs.idle();
  assert.deepEqual(order, ["run"]);
  assert.deepEqual(difficulty, []);
  const g = gate();
  const two = setup({ gate: g.fn });
  const a = await two.runs.start(Z1, "browser-1");
  await settle();
  await two.runs.close();
  assert.deepEqual(two.order, [], "no build and no container after the end");
  assert.equal((await two.runs.list()).runs.find((r) => r.id === a.id)?.state, "failed");
});

test("a difficulty refused (another job took the lock): no container; the server is looked at again after it", async () => {
  const busy = setup({
    gate: async () => ({ open: true, waitedMs: 0 }),
    setDifficulty: async () => {
      throw new Refusal(409, "server 6 is in use by eval x: its difficulty was not set, and the run does not start");
    }
  });
  const a = await busy.runs.start(Z1, "browser-1");
  await busy.runs.idle();
  assert.deepEqual(busy.order, ["build"]);
  assert.match((await busy.runs.list()).runs.find((r) => r.id === a.id)?.ended ?? "", /its difficulty was not set/);
  // A lock taken by another job between the difficulty and the container: the last look refuses it.
  let looks = 0;
  const late = setup({
    gate: async () => ({ open: true, waitedMs: 0 }),
    lock: () => (looks++ >= 2 ? { state: "held", holder: { pid: 9, hostname: "pc", processStartedAt: 0, lockedAt: "x", job: "coordinator: test", cwd: "/", server: 6, address: "x", token: "t" } } : { state: "free" })
  });
  const b = await late.runs.start(Z1, "browser-1");
  await late.runs.idle();
  assert.deepEqual(late.order, ["build", "difficulty easy"]);
  assert.match((await late.runs.list()).runs.find((r) => r.id === b.id)?.ended ?? "", /server 6 is in use by coordinator: test/);
});

test("an arena run: the arena's CLI with its level first and the agent as two words", async () => {
  const { runs, box } = setup();
  await runs.start({ kind: "arena", server: 6, arena: "withers-open", evalAgent: "brain", gate: false, difficulty: "", buildImage: false }, "browser-1");
  await runs.idle();
  const run = box.calls.map((c) => c.args).find((a) => a[0] === "compose" && composeCommand(a) === "run");
  assert.ok(run);
  assert.deepEqual(run.slice(run.indexOf("agent") + 1), ["node", "--import", "tsx", "src/eval/arena/cli.ts", "withers-open", "--agent", "brain", "--runs=1", "--out=runs"]);
  const view = (await runs.list()).runs[0];
  assert.equal(view.kind, "arena");
  assert.equal(view.eval?.arena, "withers-open");
  assert.equal(view.eval?.scenario, "f1-drill-withers-open");
});

test("another's eval is shown as what it is, from its command; its runs ended from its log's run i/n lines", async () => {
  const theirs = othersRun({ server: 7, cmd: ["npm", "run", "eval", "--", "-s", "z1-dragon-from-nothing", "-a", "brain", "-n", "3", "--out", "runs/z10l-s6"] });
  theirs.stdout = ["2026-11-26T09:00:00.000000001Z Scenario z1-dragon-from-nothing: ...", "2026-11-26T09:10:00.000000001Z   run 1/3: died after 512.0s (lava)", "2026-11-26T09:20:00.000000001Z   run 2/3: success after 600.1s (-)"];
  const { runs } = setup({}, new FakeBox([boxContainer(), dashboardContainer(), theirs]));
  const view = (await runs.list()).runs[0];
  assert.equal(view.kind, "other");
  assert.deepEqual(view.eval, { scenario: "z1-dragon-from-nothing", agent: "brain", arena: null, runs: 3, maxSeconds: 36000, maxCalls: 3000 });
  assert.deepEqual(view.progress, { done: 2, of: 3 });
  const catalog = evalCatalog();
  assert.deepEqual(evalOfCommand(["node", "--import", "tsx", "src/eval/cli.ts", "--scenario=t0-collect-log", "--agent=idle"], catalog)?.scenario, "t0-collect-log");
  assert.deepEqual(evalOfCommand(["npm", "run", "arena", "--", "hard", "--runs", "2"], catalog), { scenario: "f1-arena-hard", agent: "brain", arena: "hard", runs: 2, maxSeconds: 2100, maxCalls: 350 });
  assert.equal(evalOfCommand(["npm", "run", "eval", "--", "-s", "no-such-scenario", "-a", "brain"], catalog), null, "a scenario outside the registry says nothing");
  assert.equal(evalOfCommand(["npm", "run", "agent", "--", "--bot", "Alex"], catalog), null);
  assert.deepEqual(progressOfLog(["[run 2 server 4]   run 2/5 (server 4): success after 1.0s (-)", "  run 1/5 (server 3): died after 1.0s (x)"]), { done: 2, of: 5 });
  assert.equal(progressOfLog(["a chat line: run 3/2: x"]), null, "never more done than there are");
});

test("the owner's answer 1, the other way: while this supervisor's world API observes a server, no eval or arena run starts there; an agent's does", async () => {
  let observed = 6;
  const { runs, order } = setup({ observerOn: (n) => n === observed });
  await assert.rejects(runs.start({ ...Z1, gate: false, difficulty: "", buildImage: false }, "browser-1"), /world API observes server 6.*an eval run does not start there/);
  await assert.rejects(runs.start({ kind: "arena", server: 6, arena: "withers-open", evalAgent: "brain", gate: false, difficulty: "", buildImage: false }, "browser-1"), /an arena run does not start there/);
  assert.deepEqual(order, []);
  await runs.start({ server: 6, bots: ["Ada"], buildImage: false }, "browser-1");
  await runs.idle();
  assert.deepEqual(order, ["run"], "an agent's run starts beside the observer");
  assert.equal(runs.evalStartingOn(6), false);
  assert.equal(await runs.evalPlaysOn(6), false, "an agent's run plays there, not an eval");
  // A start at the gate looks again before its container: an observer started meanwhile stops it.
  observed = 0;
  const g = gate();
  const two = setup({ gate: g.fn, observerOn: (n) => n === observed });
  await two.runs.start(Z1, "browser-1");
  assert.equal(two.runs.evalStartingOn(6), true);
  observed = 6;
  g.open();
  await two.runs.idle();
  assert.ok(!two.order.includes("run"), "no container for the eval once the server is observed (its image may be built)");
});
