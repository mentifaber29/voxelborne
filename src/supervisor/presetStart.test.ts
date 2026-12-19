// A preset's start (presetStart.ts), step by step against a recorded pool and recorded runs: the
// settings saved only for a server that is not up and not busy, a server that is up with other settings
// never restarted, the server started and waited for, the server's settings read fresh before the run's
// start as Launch's; each step's refusal stops the rest; a cancel before the run's step; nothing a single
// action refuses (no force, no restart, no second start on a server); an activity line for each step and
// for the end. The tests named "review n" hold the points of ctl3's review.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { ActivityInput } from "./activity";
import { Presets } from "./presets";
import { PresetStarts, planDigest, presetsApi, remadeAtStart, settingsPlan, startBody } from "./presetStart";
import { RunRequestError, checkRun, knownProviders, makeRun, whatOf, type RunContext } from "./runDescription";
import { Refusal } from "./supervisor";
import type { PoolView, ServerSettings, ServerView } from "./types";

const ctx: RunContext = { providers: knownProviders({ OPENAI_API_KEY: "sk-openai-0123456789" }, null), maxPlayers: 8, baseUrlSet: false, providersFile: null };
const check = (raw: unknown) => {
  try {
    return checkRun(raw, ctx);
  } catch (error) {
    if (error instanceof RunRequestError) throw new Refusal(422, error.message);
    throw error;
  }
};
const SETTINGS: ServerSettings = { type: "FABRIC", replay: false, seed: "42", difficulty: "easy" };
const Z1 = { kind: "eval", server: 6, scenario: "z1-dragon-from-nothing", evalAgent: "brain", chat: "on" };

function server(n: number, o: Partial<ServerView> = {}): ServerView {
  return {
    n,
    gamePort: 25564 + n,
    rconPort: 25674 + n,
    container: o.phase === "absent" ? null : `mc-${n}`,
    phase: "healthy",
    status: "running",
    health: "healthy",
    outOfMemorySince: null,
    memory: null,
    cpu: null,
    cpuLimit: null,
    dataDir: `/data/${n}`,
    worldExists: true,
    previousWorld: null,
    foreignWorld: false,
    lock: { state: "free", job: null, pid: null, host: null, cwd: null, since: null, reason: null, text: "free" },
    running: { type: "FABRIC", replay: false, seed: "42", difficulty: "easy", mods: [] },
    wanted: { ...SETTINGS },
    pending: [],
    remake: null,
    busy: null,
    last: null,
    recordings: [],
    ...o
  };
}

const down = (o: Partial<ServerView> = {}): ServerView => server(6, { phase: "absent", running: null, ...o });

/**
 * A pool whose server 6 is `now` until Servers' Start is called; after it, each look takes the next of
 * `afterStart` (the last stays). Every call recorded, and whether a look was fresh.
 */
function world(now: ServerView, afterStart: ServerView[] = [server(6)]) {
  const calls: string[] = [];
  const lines: ActivityInput[] = [];
  const looks: boolean[] = [];
  let started = false;
  const w = {
    now,
    calls,
    lines,
    looks,
    runStarting: false,
    refuseRun: null as Refusal | null,
    holdRun: null as Promise<void> | null
  };
  const supervisor = {
    state: async (o: { fresh?: boolean } = {}): Promise<PoolView> => {
      looks.push(o.fresh === true);
      const s6 = started && afterStart.length > 1 ? (afterStart.shift() as ServerView) : started ? afterStart[0] : w.now;
      return { servers: [s6], docker: { memoryBytes: 0, fits: 9, serverBytes: 0, running: 1 }, mods: { base: [], replay: [] }, defaults: SETTINGS, settingsFile: "x", problems: [], at: "x" };
    },
    saveSettings: (n: number, raw: unknown) => {
      calls.push(`settings ${n} ${JSON.stringify(raw)}`);
      return { n, wanted: raw as ServerSettings };
    },
    start: async (n: number) => {
      calls.push(`start ${n}`);
      started = true;
      return { n, action: "start" as const, message: "starting" };
    }
  };
  const runs = {
    start: async (raw: unknown, by: string) => {
      calls.push(`run ${by} ${JSON.stringify(check(raw).scenario)}`);
      if (w.holdRun) await w.holdRun;
      if (w.refuseRun) throw w.refuseRun;
      return { id: "0123456789ab", action: "start" as const, message: "run 0123456789ab is starting" };
    },
    preview: (raw: unknown) => makeRun(check(raw), 8),
    startingOn: () => w.runStarting
  };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-preset-start-"));
  const presets = new Presets({ dir, check, what: (d) => whatOf(d) });
  const starts = new PresetStarts({ presets, supervisor, runs, record: (l) => lines.push(l), clean: (t) => t.split("sk-openai-0123456789").join("[hidden]"), sleep: async () => undefined, pollMs: 1, serverWaitMs: 60_000 });
  return Object.assign(w, { presets, starts, dir });
}

/** The page's way: the plan read, then the start with its digest. */
async function go(w: ReturnType<typeof world>, id: string, by = "browser-1") {
  return w.starts.start(id, by, (await w.starts.plan(id)).digest);
}

const states = (s: PresetStarts) => s.list()[0].steps.map((x) => `${x.step}:${x.state}`);

test("a stopped server: its settings saved, started, waited for until healthy, read fresh, then the run as Launch starts it", async () => {
  const w = world(down({ wanted: { ...SETTINGS, difficulty: "normal" } }), [server(6, { phase: "starting", running: null }), server(6)]);
  const { id } = w.presets.save({ name: "z1 long", run: Z1, server: SETTINGS }, "browser-1");
  const plan = await w.starts.plan(id);
  assert.equal(plan.blocked, null);
  assert.deepEqual(plan.steps.map((s) => `${s.step}:${s.state}`), ["check:will", "settings:will", "server:will", "run:will"]);
  assert.match(plan.preview?.money ?? "", /not stopped by the budget's limit/);
  assert.deepEqual(w.calls, [], "a plan starts nothing");
  const started = await w.starts.start(id, "browser-1", plan.digest);
  await w.starts.idle();
  assert.equal(started.name, "z1 long");
  assert.deepEqual(w.calls, [`settings 6 ${JSON.stringify(SETTINGS)}`, "start 6", 'run browser-1 "z1-dragon-from-nothing"']);
  assert.deepEqual(states(w.starts), ["check:done", "settings:done", "server:done", "run:done"]);
  assert.equal(w.starts.list()[0].runId, "0123456789ab");
  assert.equal(w.starts.list()[0].state, "done");
  assert.deepEqual(
    w.lines.map((l) => [l.action, l.outcome, l.server, l.via ?? null, l.run ?? null, l.presetId ?? null]),
    [
      ["server-settings", "ok", 6, "z1 long", null, id],
      ["server-start", "ok", 6, "z1 long", null, id],
      ["run-start", "ok", 6, "z1 long", "0123456789ab", id],
      ["preset-ended", "ok", 6, null, "0123456789ab", id]
    ]
  );
  assert.ok(w.looks.slice(2).every(Boolean), "every look of the steps is fresh");
});

test("a server that is up with other settings is never restarted: the start is refused before any step", async () => {
  const w = world(server(6, { running: { type: "VANILLA", replay: false, seed: "42", difficulty: "hard", mods: [] } }));
  const { id } = w.presets.save({ name: "fabric z1", run: Z1, server: SETTINGS }, "browser-1");
  const plan = await w.starts.plan(id);
  assert.match(plan.blocked ?? "", /server 6 is up with other settings \(type, difficulty\): restart it with them on Servers, or stop it; a preset never restarts a server that is up/);
  await assert.rejects(w.starts.start(id, "browser-1", plan.digest), (e: unknown) => e instanceof Refusal && e.status === 409 && /starts nothing now/.test(e.message));
  assert.deepEqual(w.calls, []);
  assert.deepEqual(w.starts.list(), []);
});

test("an up server with the same settings, or a preset without settings: only the run's start", async () => {
  const w = world(server(6));
  const { id } = w.presets.save({ name: "same", run: Z1, server: SETTINGS }, "browser-1");
  const plan = await w.starts.plan(id);
  assert.deepEqual(plan.steps.map((s) => `${s.step}:${s.state}`), ["check:will", "settings:skip", "server:skip", "run:will"]);
  await w.starts.start(id, "browser-1", plan.digest);
  await w.starts.idle();
  assert.deepEqual(w.calls, ['run browser-1 "z1-dragon-from-nothing"']);
  // The world's seed is said only for a world not made yet.
  const seeded = world(server(6, { running: { type: "FABRIC", replay: false, seed: "999", difficulty: "easy", mods: [] } }));
  const s = seeded.presets.save({ name: "seeded", run: Z1, server: SETTINGS }, "browser-1");
  assert.equal((await seeded.starts.plan(s.id)).blocked, null);
});

test("a server whose lock another job holds: the plan says the run is blocked, and nothing starts", async () => {
  const w = world(server(6, { lock: { state: "held", job: "coordinator: rev10p", pid: 4, host: "pc", cwd: "/", since: "x", reason: null, text: "locked" } }));
  const { id } = w.presets.save({ name: "held", run: Z1 }, "browser-1");
  const plan = await w.starts.plan(id);
  assert.equal(plan.blocked, "server 6 is in use by coordinator: rev10p: one run per server");
  await assert.rejects(w.starts.start(id, "browser-1", plan.digest), /starts nothing now/);
  assert.deepEqual(w.calls, []);
});

test("each step's refusal stops the rest: an unhealthy server, the run's own refusal (its secrets hidden)", async () => {
  const unhealthy = world(down(), [server(6, { phase: "unhealthy" })]);
  const a = unhealthy.presets.save({ name: "a", run: Z1 }, "browser-1");
  await go(unhealthy, a.id);
  await unhealthy.starts.idle();
  assert.deepEqual(states(unhealthy.starts), ["check:done", "settings:skipped", "server:failed", "run:cancelled"]);
  assert.match(unhealthy.starts.list()[0].steps[2].line, /server 6 is unhealthy: look at its log on Servers/);
  assert.ok(!unhealthy.calls.some((c) => c.startsWith("run")));
  const refused = world(server(6));
  const b = refused.presets.save({ name: "b", run: Z1 }, "browser-1");
  refused.refuseRun = new Refusal(409, "server 6 is in use by eval z1/brain sk-openai-0123456789: one run per server");
  await go(refused, b.id);
  await refused.starts.idle();
  assert.deepEqual(states(refused.starts), ["check:done", "settings:skipped", "server:skipped", "run:failed"]);
  assert.equal(refused.starts.list()[0].state, "failed");
  assert.ok(!JSON.stringify(refused.starts.list()).includes("sk-openai"), "review 11: a step's error is shown with its secrets hidden");
  assert.deepEqual(refused.lines.map((l) => [l.action, l.outcome, l.status]), [["run-start", "refused", 409], ["preset-ended", "failed", 409]]);
});

test("a cancel before the run's step: no further step; while the server starts it goes on starting, and says so", async () => {
  let release: () => void = () => undefined;
  const w = world(down(), [server(6, { phase: "starting", running: null })]);
  (w.starts as unknown as { o: { sleep: (ms: number, s: AbortSignal) => Promise<void> } }).o.sleep = (_ms, signal) =>
    new Promise((resolve) => {
      release = resolve;
      if (signal.aborted) return resolve();
      signal.addEventListener("abort", () => resolve(), { once: true });
    });
  const { id } = w.presets.save({ name: "slow", run: Z1 }, "browser-1");
  const started = await go(w, id);
  for (let i = 0; i < 50 && !w.calls.includes("start 6"); i++) await new Promise((r) => setTimeout(r, 5));
  const cancelled = w.starts.cancel(started.id);
  assert.match(cancelled.message, /no further step is taken/);
  assert.throws(() => w.starts.cancel(started.id), /it is cancelled already|no start of a preset/);
  release();
  await w.starts.idle();
  assert.equal(w.starts.list()[0].state, "cancelled");
  assert.deepEqual(states(w.starts), ["check:done", "settings:skipped", "server:cancelled", "run:cancelled"]);
  assert.match(w.starts.list()[0].steps[2].line, /it goes on starting/);
  assert.deepEqual(w.calls, ["start 6"], "no run");
  assert.equal(w.lines.at(-1)?.action, "preset-ended");
  assert.equal(w.lines.at(-1)?.outcome, "cancelled");
});

test("a preset that no longer passes starts nothing; nor does a broken entry", async () => {
  const w = world(server(6));
  const { id } = w.presets.save({ name: "z", run: Z1 }, "browser-1");
  const file = path.join(w.dir, "presets.json");
  const body = JSON.parse(fs.readFileSync(file, "utf8"));
  body.presets[0].run.scenario = "no-such-scenario";
  fs.writeFileSync(file, JSON.stringify(body));
  const plan = await w.starts.plan(id);
  assert.match(plan.blocked ?? "", /no longer passes Launch's check: Scenario/);
  await assert.rejects(w.starts.start(id, "browser-1", plan.digest), /starts nothing now/);
  body.presets[0].run = "x";
  fs.writeFileSync(file, JSON.stringify(body));
  await assert.rejects(w.starts.plan(id), /cannot be read as a preset/);
  assert.deepEqual(w.calls, []);
});

test("review 1: a preset replaced after its review starts nothing; nor does one whose server went down meanwhile", async () => {
  const w = world(server(6));
  const { id } = w.presets.save({ name: "nightly", run: { kind: "eval", server: 6, scenario: "t0-collect-log", evalAgent: "idle", gate: false, difficulty: "" } }, "browser-1");
  const reviewed = await w.starts.plan(id);
  w.presets.save({ name: "nightly", replace: true, run: { ...Z1, runs: 20, difficulty: "hard" } }, "browser-1");
  await assert.rejects(w.starts.start(id, "browser-1", reviewed.digest), (e: unknown) => e instanceof Refusal && e.status === 409 && /changed since it was reviewed: nothing was started; read its review again/.test(e.message));
  // The server went down while the review was open: the plan now has a server step the question never named.
  const v = world(server(6));
  const p = v.presets.save({ name: "p", run: Z1, server: SETTINGS }, "browser-1");
  const seen = await v.starts.plan(p.id);
  v.now = down();
  await assert.rejects(v.starts.start(p.id, "browser-1", seen.digest), /changed since it was reviewed/);
  assert.deepEqual([...w.calls, ...v.calls], [], "no settings saved, no server started, no run");
  // The digest is the revision and every step as shown; the body takes only it.
  assert.equal(seen.digest, planDigest(seen.preset.revision, seen.steps));
  assert.equal(startBody({ plan: seen.digest }), seen.digest);
  for (const bad of [{}, { plan: "x" }, { plan: seen.digest, force: true }, [], null]) assert.throws(() => startBody(bad), /the body takes only plan|plan is the reviewed plan's digest/);
  const api = presetsApi(v.presets, v.starts);
  await assert.rejects(api.start(p.id, "browser-1", {}), /plan is the reviewed plan's digest/);
});

test("review 2: two presets on one server started together: the second is refused; a run starting there refuses a preset too", async () => {
  const w = world(down(), [server(6, { running: { type: "VANILLA", replay: false, seed: "B", difficulty: "hard", mods: [] } })]);
  const A = w.presets.save({ name: "A", run: Z1, server: { ...SETTINGS, seed: "seed-of-A" } }, "browser-1");
  const B = w.presets.save({ name: "B", run: { ...Z1, scenario: "t0-collect-log" }, server: { type: "VANILLA", replay: false, seed: "B", difficulty: "hard" } }, "browser-1");
  const [planA, planB] = await Promise.all([w.starts.plan(A.id), w.starts.plan(B.id)]);
  const outcomes = await Promise.allSettled([w.starts.start(A.id, "browser-1", planA.digest), w.starts.start(B.id, "browser-1", planB.digest)]);
  assert.deepEqual(outcomes.map((o) => o.status), ["fulfilled", "rejected"]);
  assert.match(String((outcomes[1] as PromiseRejectedResult).reason), /the preset A is starting on server 6: one start per server/);
  await w.starts.idle();
  // A's server came up with other settings than A's (here: as if B's had been given meanwhile): A's run does not start.
  assert.deepEqual(states(w.starts), ["check:done", "settings:done", "server:done", "run:failed"]);
  assert.match(w.starts.list()[0].steps[3].line, /server 6 runs with other settings than the preset's \(type, difficulty\): the run does not start/);
  assert.ok(!w.calls.some((c) => c.startsWith("run")));
  // A run's start under way on the server (Launch's): a preset's start is refused.
  const v = world(server(6));
  v.runStarting = true;
  const C = v.presets.save({ name: "C", run: Z1 }, "browser-1");
  const plan = await v.starts.plan(C.id);
  assert.match(plan.blocked ?? "", /a run is starting on server 6: one start per server/);
  await assert.rejects(v.starts.start(C.id, "browser-1", plan.digest), /a run is starting on server 6/);
});

test("review 2: the settings' step waits for nothing and acts on nothing while the server has an action under way", async () => {
  const busy = down({ busy: { action: "start", since: "2026-11-26T02:00:00.000Z" }, wanted: { ...SETTINGS, seed: "other" } });
  const w = world(busy);
  const { id } = w.presets.save({ name: "busy", run: Z1, server: SETTINGS }, "browser-1");
  const plan = await w.starts.plan(id);
  assert.match(plan.blocked ?? "", /server 6 is busy: start since/);
  // Busy only by the time the step looks: the step fails, nothing saved.
  const v = world(down({ wanted: { ...SETTINGS, seed: "other" } }));
  const p = v.presets.save({ name: "later", run: Z1, server: SETTINGS }, "browser-1");
  const seen = await v.starts.plan(p.id);
  const started = v.starts.start(p.id, "browser-1", seen.digest);
  v.now = busy;
  await started;
  await v.starts.idle();
  assert.equal(v.starts.list()[0].steps[1].state, "failed");
  assert.deepEqual(v.calls, []);
});

test("review 10: once the run's step began, the preset's cancel is refused (the run is cancelled as a run)", async () => {
  const w = world(server(6));
  let let_go: () => void = () => undefined;
  w.holdRun = new Promise<void>((r) => (let_go = r));
  const { id } = w.presets.save({ name: "z1", run: Z1 }, "browser-1");
  const started = await go(w, id);
  for (let i = 0; i < 50 && !w.calls.some((c) => c.startsWith("run")); i++) await new Promise((r) => setTimeout(r, 5));
  assert.equal(w.starts.list()[0].cancellable, false);
  assert.throws(() => w.starts.cancel(started.id), /run is being started: cancel or stop it as a run on Running/);
  let_go();
  await w.starts.idle();
  assert.equal(w.starts.list()[0].state, "done");
});

test("review 9: close() cancels the starts under way and takes no new one", async () => {
  let release: () => void = () => undefined;
  const w = world(down(), [server(6, { phase: "starting", running: null })]);
  (w.starts as unknown as { o: { sleep: (ms: number, s: AbortSignal) => Promise<void> } }).o.sleep = (_ms, signal) =>
    new Promise((resolve) => {
      release = resolve;
      if (signal.aborted) return resolve();
      signal.addEventListener("abort", () => resolve(), { once: true });
    });
  const { id } = w.presets.save({ name: "slow", run: Z1 }, "browser-1");
  const plan = await w.starts.plan(id);
  await w.starts.start(id, "browser-1", plan.digest);
  for (let i = 0; i < 50 && !w.calls.includes("start 6"); i++) await new Promise((r) => setTimeout(r, 5));
  await w.starts.close();
  release();
  assert.equal(w.starts.list()[0].state, "cancelled");
  assert.ok(!w.calls.some((c) => c.startsWith("run")), "no run after the end");
  await assert.rejects(w.starts.start(id, "browser-1", plan.digest), (e: unknown) => e instanceof Refusal && e.status === 503);
});

test("ctl1d: the plan's start line says when compose makes the server's container again, and what for", () => {
  const view = { name: "VIEW_DISTANCE", from: "10", to: "12", hidden: false };
  const stopped = (o: Partial<ServerView> = {}): ServerView => server(6, { phase: "stopped", status: "exited", health: null, ...o });
  // As compose would make it, and the preset's settings are the container's: nothing to say.
  assert.equal(remadeAtStart(stopped({ remake: { differs: false, changes: [] } }), SETTINGS), "");
  // compose.yaml changed since it was made (the live test's case).
  assert.equal(remadeAtStart(stopped({ remake: { differs: true, changes: [view] } }), SETTINGS), "; compose makes its container again for it (VIEW_DISTANCE 10 → 12), its world stays");
  // The preset's settings are not the container's: said by the setting, the seed too (compose remakes for it; the world keeps its own).
  assert.equal(remadeAtStart(stopped({ remake: null }), { ...SETTINGS, difficulty: "hard", seed: "7" }), "; compose makes its container again for it (seed, difficulty), its world stays");
  // A preset without settings goes by the server's own.
  assert.equal(remadeAtStart(stopped({ wanted: { ...SETTINGS, replay: true }, remake: { differs: true, changes: [{ name: "MODRINTH_PROJECTS", from: "a:1", to: "a:1,b:2", hidden: false }, view] } }), null), "; compose makes its container again for it (ServerReplay, VIEW_DISTANCE 10 → 12), its world stays");
  // The hash differs and no variable does.
  assert.equal(remadeAtStart(stopped({ remake: { differs: true, changes: [] } }), null), "; compose makes its container again for it (what changed in compose.yaml or .env since it was made), its world stays");
  // No container, and one a start leaves as it is: compose makes nothing again.
  assert.equal(remadeAtStart(server(6, { phase: "absent", running: null, remake: null }), { ...SETTINGS, difficulty: "hard" }), "");
  assert.equal(remadeAtStart(stopped({ foreignWorld: true, remake: { differs: true, changes: [view] } }), SETTINGS), "");
});

test("ctl1d: a stopped container whose world is another checkout's cannot be given a preset's settings: blocked before anything starts", () => {
  // A start of it is `docker start`, which applies nothing: the plan says so before the server is started.
  const foreign = server(6, { phase: "stopped", status: "exited", health: null, foreignWorld: true });
  const blocked = settingsPlan(6, { ...SETTINGS, difficulty: "hard" }, foreign);
  assert.equal(blocked.state, "blocked");
  assert.match(blocked.line, /^server 6's container keeps its world in another checkout: .* the preset's \(difficulty\) cannot be given to it from here$/);
  // The same settings as the container's: nothing to apply, nothing blocked.
  assert.equal(settingsPlan(6, SETTINGS, foreign).state, "skip");
  // This checkout's world (also when Docker writes its directory another way): saved, and the start applies them.
  assert.equal(settingsPlan(6, { ...SETTINGS, difficulty: "hard" }, { ...foreign, foreignWorld: false }).state, "will");
});
