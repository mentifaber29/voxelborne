// fw3: an eval of the Control page in a world of its own (runs.ts, ownWorlds.ts) on a recorded Docker
// (fakeBox.ts) and servers a test stands in for: the description (no pool server, what it refuses), the
// server made before the container and told to the eval, the server removed when the container has
// ended with a whole run's world kept beside its trace, a start that fails past the server, and a
// supervisor that starts again.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { NoTestServerError, testServer, type ClaimedServer } from "../server/testServers";
import { TEST_SEED } from "../server/pool";
import { TEST_SLOT_LABEL } from "../server/testSlots";
import { secretValues } from "./config";
import { evalCatalog } from "./evalCatalog";
import { FakeBox, boxContainer, composeCommand, dashboardContainer, poolContainer } from "./fakeBox";
import { OLD_BOX_FOR_PAGE, worldPlace, worldWithoutTrace, type OwnServers } from "./ownWorlds";
import { RunRequestError, checkRun, knownProviders, makeRun, ownWorld, runVariables, whatOf, type RunContext } from "./runDescription";
import { LABEL, Runs, type RunsOptions } from "./runs";
import { Refusal } from "./supervisor";
import type { ActivityLine } from "./types";

const SECRETS = secretValues({ RCON_PASSWORD: "rcon-secret-4711", OPENAI_API_KEY: "sk-openai-0123456789" }, "a".repeat(64));
const CTX: RunContext = { providers: knownProviders({ OPENAI_API_KEY: "sk-openai-0123456789" }, null), maxPlayers: 8, baseUrlSet: false, providersFile: null };
/** A whole run and a short scenario, each in a new world, with nothing before the container. */
const WHOLE = { kind: "eval", world: "new", scenario: "z1-dragon-from-nothing", evalAgent: "brain", gate: false, buildImage: false };
const SHORT = { kind: "eval", world: "new", scenario: "t1-wooden-pickaxe", evalAgent: "script", gate: false, buildImage: false };
const SEED = "-5021543703708682467";

interface Servers extends OwnServers {
  events: string[];
  claims: Array<{ job: string; seed: string; difficulty: string; keepWorldAt: string | undefined }>;
  releases: Array<{ t: number; keepWorldAt: string | undefined }>;
  adopts: Array<{ t: number; seed: string; onlyWithSeed: boolean }>;
  box: string | null;
  room: boolean;
  /** Slots whose adoption is refused (another job's by now, or no server of the seed). */
  taken: Set<number>;
}

function servers(): Servers {
  let next = 1;
  const held = (s: Servers, t: number, seed: string): ClaimedServer => ({
    server: testServer(t),
    seed,
    reused: false,
    release: async (r = {}) => {
      s.events.push(`release ${t}`);
      s.releases.push({ t, keepWorldAt: r.keepWorldAt });
      return { world: r.keepWorldAt ?? null };
    }
  });
  const s: Servers = {
    events: [],
    claims: [],
    releases: [],
    adopts: [],
    box: null,
    room: true,
    taken: new Set(),
    boxProblem: async () => s.box,
    claim: async (o) => {
      if (!s.room) throw new NoTestServerError("no room for a test server: 3 server(s) are up and Docker has 7.7 GiB");
      const t = ++next;
      s.events.push(`claim ${t}`);
      s.claims.push({ job: o.job, seed: o.seed, difficulty: o.difficulty, keepWorldAt: o.ifGone?.keepWorldAt });
      return held(s, t, o.seed);
    },
    adopt: async (o) => {
      s.adopts.push({ t: o.t, seed: o.seed, onlyWithSeed: o.onlyWithSeed });
      return s.taken.has(o.t) ? null : held(s, o.t, o.seed);
    }
  };
  return s;
}

function setup(more: Partial<RunsOptions> = {}, box = new FakeBox([boxContainer(), dashboardContainer(), poolContainer(6)])) {
  let ids = 0;
  const own = servers();
  const checkout = fs.mkdtempSync(path.join(os.tmpdir(), "fw3-supervisor-"));
  const activity: Array<Pick<ActivityLine, "action" | "outcome" | "server">> = [];
  const asked: number[] = [];
  const docker: RunsOptions["docker"] = async (args, options) => {
    if (args[0] === "compose" && composeCommand(args) === "run") own.events.push("container");
    return box.run(args, options);
  };
  const options: RunsOptions = {
    docker,
    checkout,
    composeFile: path.join(checkout, "compose.agent.yaml"),
    supervisorId: "5e0000000001",
    image: "voxelborne-box:0123456789",
    composeEnv: () => ({}),
    context: () => CTX,
    secrets: SECRETS,
    lock: () => ({ state: "free" }),
    // A pool server's readiness: never asked for a run in a world of its own.
    server: async (n) => {
      asked.push(n);
      return { up: true };
    },
    envFileExists: () => true,
    codeVersion: () => evalCatalog().version,
    newId: () => (++ids).toString(16).padStart(12, "b"),
    newSeed: () => SEED,
    ownServers: own,
    ownServerCheckMs: 3_600_000,
    record: (line) => activity.push({ action: line.action, outcome: line.outcome, server: line.server ?? null }),
    ...more
  };
  return { runs: new Runs(options), options, box, own, checkout, activity, asked };
}

/** The container of a run, as the fake box holds it. */
const containerOf = (box: FakeBox, id: string) => box.containers.find((c) => c.Labels[LABEL.id] === id);
function end(box: FakeBox, id: string, exitCode = 0): void {
  const c = containerOf(box, id);
  assert.ok(c);
  c.Running = false;
  c.Status = "exited";
  c.ExitCode = exitCode;
  c.FinishedAt = new Date(Date.now() + 1000).toISOString();
}

test("fw3: the description: an eval in a new world names no pool server; one that does not say where it plays names one, as before", () => {
  const d = checkRun(WHOLE, CTX);
  assert.equal(d.world, "new");
  assert.equal(d.server, 0);
  assert.equal(ownWorld(d), true);
  assert.equal(checkRun({ ...WHOLE, server: 0 }, CTX).server, 0);
  assert.deepEqual(runVariables(d).find((v) => v.name === "MC_SERVER"), { name: "MC_SERVER", value: "" }, "sent empty, so .env's names none");
  assert.match(whatOf(d), /^eval z1-dragon-from-nothing with the agent brain, 1 run, in a new world$/);
  const made = makeRun(d, 8);
  assert.match(made.before.join("\n"), /a world of a random seed that nobody has loaded[\s\S]*remove the server; its world is kept beside the run's trace/);
  assert.doesNotMatch(made.before.join("\n"), /lock|server 0/);
  assert.match(makeRun(checkRun(SHORT, CTX), 8).before.join("\n"), /a new world of the tests' seed[\s\S]*remove the server and its world\./);

  // Before fw3, a preset, a run's label read back: no word of the world, a pool server.
  const old = checkRun({ kind: "eval", server: 6, scenario: "z1-dragon-from-nothing", evalAgent: "brain" }, CTX);
  assert.equal(old.world, "server");
  assert.equal(ownWorld(old), false);
  assert.deepEqual(runVariables(old).find((v) => v.name === "MC_SERVER"), { name: "MC_SERVER", value: "6" });
  assert.doesNotMatch(whatOf(old), /new world/);
  assert.throws(() => checkRun({ kind: "eval", scenario: "z1-dragon-from-nothing", evalAgent: "brain" }, CTX), (e: unknown) => e instanceof RunRequestError && /server is needed/.test(e.message));

  const refused = (raw: Record<string, unknown>, why: RegExp): void => void assert.throws(() => checkRun(raw, CTX), (e: unknown) => e instanceof RunRequestError && why.test(e.message), JSON.stringify(raw));
  refused({ ...WHOLE, server: 6 }, /names no pool server/);
  refused({ ...WHOLE, record: true }, /is not recorded/);
  refused({ ...WHOLE, runs: 2 }, /one run per start in a new world/);
  refused({ ...WHOLE, origin: "100,200" }, /starts at the world's spawn/);
  refused({ ...WHOLE, server: 6, world: "fresh" }, /World \(world\) is one of/);
  refused({ kind: "arena", server: 6, arena: evalCatalog().arena[0].name, evalAgent: "brain", world: "new" }, /World \(world\) is no option of an arena run/);
  refused({ server: 6, bots: ["Alex"], world: "new" }, /World \(world\) is no option of an agent's run/);
  // A short scenario takes several runs and an origin on its one server.
  assert.equal(checkRun({ ...SHORT, runs: 3, origin: "100,200" }, CTX).runs, 3);
  assert.equal(evalCatalog().scenarios.find((s) => s.id === "z1-dragon-from-nothing")?.wholeRun, true);
  assert.equal(evalCatalog().scenarios.find((s) => s.id === "t1-wooden-pickaxe")?.wholeRun, false);
});

test("fw3: a whole run in a new world: the server made before the container and told to the eval, no pool server asked; removed when the container has ended, the world kept beside its trace", async () => {
  const { runs, box, own, checkout, activity, asked } = setup();
  const accepted = await runs.start(WHOLE, "browser-1");
  assert.match(accepted.message, /is starting: eval z1-dragon-from-nothing with brain in a new world, on a server made for it$/);
  await runs.idle();
  assert.deepEqual(own.events, ["claim 2", "container"]);
  assert.deepEqual(asked, [], "no pool server's readiness or lock");
  assert.deepEqual(own.claims, [{ job: `supervisor: run ${accepted.id} in a world of its own`, seed: SEED, difficulty: "easy", keepWorldAt: worldWithoutTrace(path.join(checkout, "runs"), SEED) }]);
  const run = box.calls.map((c) => c.args).find((a) => a[0] === "compose" && composeCommand(a) === "run");
  assert.ok(run);
  for (const word of ["EVAL_GIVEN_SERVER=2", `EVAL_GIVEN_SEED=${SEED}`, "MC_SERVER=", `${TEST_SLOT_LABEL}=2`, `${LABEL.seed}=${SEED}`, `${LABEL.server}=0`]) assert.ok(run.includes(word), word);
  assert.deepEqual(run.slice(run.indexOf("agent") + 1), ["node", "--import", "tsx", "src/eval/cli.ts", "--scenario=z1-dragon-from-nothing", "--agent=brain", "--runs=1", "--out=runs"]);
  const view = (await runs.list()).runs.find((r) => r.id === accepted.id);
  assert.equal(view?.state, "running");
  assert.equal(view?.server, null);
  assert.deepEqual(view?.ownWorld, { testServer: 2, seed: SEED });
  assert.equal(view?.request?.world, "new");
  await runs.idle();
  assert.deepEqual(own.releases, [], "its server stands while it runs");

  // The eval wrote its trace somewhere under runs/; the run ends.
  const trace = path.join(checkout, "runs", "2026-12-04_20-00-00_z1-dragon-from-nothing_brain", "run-01.jsonl");
  fs.mkdirSync(path.dirname(trace), { recursive: true });
  fs.writeFileSync(trace, `{"t":0,"type":"trace_start"}\n{"t":5,"type":"fresh_world","seed":"${SEED}","server":"test server 2"}\n`);
  end(box, accepted.id, 1);
  await runs.list();
  await runs.idle();
  const world = trace.replace(/\.jsonl$/, ".world");
  assert.deepEqual(own.releases, [{ t: 2, keepWorldAt: world }]);
  const note = JSON.parse(fs.readFileSync(`${world}.json`, "utf8")) as Record<string, unknown>;
  assert.deepEqual({ scenario: note.scenario, agent: note.agent, seed: note.seed, ended: note.ended, trace: note.trace, supervisorRun: note.supervisorRun }, { scenario: "z1-dragon-from-nothing", agent: "brain", seed: SEED, ended: "exit 1", trace, supervisorRun: accepted.id });
  await runs.list();
  await runs.idle();
  assert.equal(own.releases.length, 1, "once");
  assert.deepEqual(activity.filter((a) => a.action.startsWith("run-server")), [{ action: "run-server", outcome: "ok", server: null }, { action: "run-server-end", outcome: "ok", server: null }]);
  assert.ok(activity.every((a) => a.server === null), "no line names a pool server");
  await runs.close();
});

test("fw3: a short scenario in a new world: a server of the tests' seed, no seed told, nothing kept; two such starts do not hold each other", async () => {
  const { runs, box, own } = setup();
  const a = await runs.start({ ...SHORT, difficulty: "normal" }, "browser-1");
  const b = await runs.start(SHORT, "browser-1");
  await runs.idle();
  assert.deepEqual(own.claims.map((c) => [c.seed, c.difficulty, c.keepWorldAt]), [[TEST_SEED, "normal", undefined], [TEST_SEED, "easy", undefined]]);
  const made = box.calls.map((c) => c.args).filter((x) => x[0] === "compose" && composeCommand(x) === "run");
  assert.equal(made.length, 2);
  assert.ok(made[0].includes("EVAL_GIVEN_SERVER=2") && made[1].includes("EVAL_GIVEN_SERVER=3"));
  assert.ok(!made.some((m) => m.some((w) => w.startsWith("EVAL_GIVEN_SEED=") || w.startsWith(`${LABEL.seed}=`))));
  end(box, a.id);
  await runs.list();
  await runs.idle();
  assert.deepEqual(own.releases, [{ t: 2, keepWorldAt: undefined }], "only the ended run's");
  assert.deepEqual((await runs.list()).runs.find((r) => r.id === b.id)?.ownWorld, { testServer: 3, seed: null });
  await runs.close();
});

test("fw3: no server, no run: no room in Docker, a box that does not pass on the test servers' ports; a container that does not start gives its server back", async () => {
  const none = setup();
  none.own.room = false;
  const a = await none.runs.start(WHOLE, "browser-1");
  await none.runs.idle();
  const failed = (await none.runs.list()).runs.find((r) => r.id === a.id);
  assert.equal(failed?.state, "failed");
  assert.match(failed?.ended ?? "", /no server could be made for the run: no room for a test server/);
  assert.ok(!none.own.events.includes("container"));
  assert.deepEqual(none.activity.find((x) => x.action === "run-server"), { action: "run-server", outcome: "refused", server: null });

  const old = setup();
  old.own.box = OLD_BOX_FOR_PAGE;
  await assert.rejects(old.runs.start(WHOLE, "browser-1"), (e: unknown) => e instanceof Refusal && e.status === 409 && /started before it passed on the test servers' ports/.test(e.message));
  assert.deepEqual(old.own.events, []);

  const broken = setup();
  broken.box.composeFails = "Error response from daemon: no such image";
  const c = await broken.runs.start(WHOLE, "browser-1");
  await broken.runs.idle();
  assert.deepEqual(broken.own.events, ["claim 2", "container", "release 2"], "the server made for it goes again");
  assert.equal(broken.own.releases[0].keepWorldAt, worldWithoutTrace(path.join(broken.checkout, "runs"), SEED), "no trace names the seed: the place under runs/ named after it");
  assert.equal((await broken.runs.list()).runs.find((r) => r.id === c.id)?.state, "failed");
});

test("fw3: a start cancelled while its server is made takes the server down again", async () => {
  const s = setup();
  let made: () => void = () => undefined;
  const claim = s.own.claim;
  s.own.claim = async (o) => {
    await new Promise<void>((resolve) => (made = resolve));
    return claim(o);
  };
  const a = await s.runs.start(WHOLE, "browser-1");
  await new Promise((r) => setTimeout(r, 20));
  assert.match((await s.runs.list()).runs.find((r) => r.id === a.id)?.phase ?? "", /^making the run's server: a world of the random seed -5021543703708682467/);
  s.runs.cancel(a.id);
  made();
  await s.runs.idle();
  assert.deepEqual(s.own.events, ["claim 2", "release 2"]);
  assert.match((await s.runs.list()).runs.find((r) => r.id === a.id)?.ended ?? "", /cancelled before its container was made/);
});

test("fw3: the supervisor started again: a run that still plays keeps its server and gives it up at its end; a whole run that ended meanwhile is tidied at once, if the server is still its own", async () => {
  const first = setup();
  const running = await first.runs.start(WHOLE, "browser-1");
  const ended = await first.runs.start({ ...WHOLE, botName: "Clara" }, "browser-1");
  await first.runs.idle();
  const short = await first.runs.start(SHORT, "browser-1");
  await first.runs.idle();
  await first.runs.close();
  end(first.box, ended.id);
  end(first.box, short.id);

  // Another Runs over the same Docker and checkout, with the same supervisor's id.
  const own = servers();
  own.taken.add(4);
  const again = new Runs({ ...first.options, ownServers: own, record: undefined });
  await again.resumeOwn();
  await again.idle();
  assert.deepEqual(own.adopts, [
    { t: 2, seed: SEED, onlyWithSeed: false },
    { t: 3, seed: SEED, onlyWithSeed: true }
  ], "the short run that ended is the next claim's to clear");
  assert.deepEqual(own.releases, [{ t: 3, keepWorldAt: worldPlace(path.join(first.checkout, "runs"), SEED, 0) }]);
  end(first.box, running.id);
  await again.list();
  await again.idle();
  assert.deepEqual(own.releases.map((r) => r.t), [3, 2]);
  await again.close();
});
