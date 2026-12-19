// The supervisor's runs (stage 4) against a recorded Docker (fakeBox.ts): what a start sends to Docker
// and what it refuses, the list with the supervisor's own runs told from others, a restart that finds
// them again, logs, stop, remove and cancel, a lock the box left behind, and that nothing but a run of
// the box is ever stopped or removed. The tests named "review n" hold the points of ctl2's review.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { DockerOptions } from "../server/dockerPool";
import type { LockHolder, LockStatus } from "../server/lock";
import { secretValues } from "./config";
import { FakeBox, boxContainer, composeCommand, dashboardContainer, fakeId, othersRun, poolContainer } from "./fakeBox";
import { knownProviders, type RunContext } from "./runDescription";
import { BOX_HOSTNAME, LABEL, Runs, runName, type RunsOptions, type ServerReadiness } from "./runs";
import { Refusal } from "./supervisor";

const PASSWORD = "rcon-secret-4711";
const KEY = "sk-openai-0123456789";
const SECRETS = secretValues({ RCON_PASSWORD: PASSWORD, OPENAI_API_KEY: KEY }, "a".repeat(64));
const CTX: RunContext = { providers: knownProviders({ OPENAI_API_KEY: KEY }, null), maxPlayers: 8, baseUrlSet: false, providersFile: null };
const HOLDER: LockHolder = { pid: 77, hostname: "pc", processStartedAt: 0, lockedAt: "2026-11-25T03:00:00.000Z", job: `eval z1/brain ${PASSWORD}`, cwd: "/app", server: 3, address: "127.0.0.1:25567", token: "lock-token" };
const ME = "5e0000000001";
const OTHER_SUPERVISOR = "5e0000000002";

interface Setup {
  box: FakeBox;
  runs: Runs;
  make: (more?: Partial<RunsOptions>) => Runs;
}

function setup(o: { up?: number[]; held?: number[]; unreadable?: number[]; locks?: Map<number, LockStatus>; envFile?: boolean; keepEnded?: number; box?: FakeBox; docker?: RunsOptions["docker"]; secrets?: RunsOptions["secrets"] } = {}): Setup {
  const box = o.box ?? new FakeBox();
  let ids = 0;
  const make = (more: Partial<RunsOptions> = {}): Runs =>
    new Runs({
      docker: o.docker ?? box.run,
      checkout: "C:/checkout",
      composeFile: "C:/checkout/compose.agent.yaml",
      supervisorId: ME,
      image: "voxelborne-box:0123456789",
      composeEnv: () => ({ BOX_IMAGE: "voxelborne-box:0123456789", PATH: "x" }),
      context: () => CTX,
      secrets: o.secrets ?? SECRETS,
      lock: (n): LockStatus => {
        if ((o.unreadable ?? []).includes(n)) throw Object.assign(new Error("EISDIR"), { code: "EISDIR" });
        const set = o.locks?.get(n);
        if (set) return set;
        return (o.held ?? []).includes(n) ? { state: "held", holder: { ...HOLDER, server: n } } : { state: "free" };
      },
      server: async (n): Promise<ServerReadiness> => ((o.up ?? [1, 2, 3, 4, 5]).includes(n) ? { up: true } : { up: false, why: `server ${n} is not up: start it on Servers` }),
      envFileExists: () => o.envFile ?? true,
      now: () => new Date("2026-11-26T10:00:00.000Z"),
      newId: () => (++ids).toString(16).padStart(12, "a"),
      keepEnded: o.keepEnded,
      ...more
    });
  return { box, runs: make(), make };
}

async function refusal(work: Promise<unknown> | (() => unknown), status: number, pattern: RegExp): Promise<Refusal> {
  try {
    await (typeof work === "function" ? work() : work);
  } catch (error) {
    assert.ok(error instanceof Refusal, String(error));
    assert.equal(error.status, status, error.message);
    assert.match(error.message, pattern);
    return error;
  }
  assert.fail(`not refused (expected ${status} ${pattern})`);
}

const commands = (box: FakeBox): string[] => box.changes().map((a) => (a[0] === "compose" ? (composeCommand(a) ?? "?") : a[0]));

test("a start: the image built, then one detached container of the box's agent service, named and labelled, the agent started directly", async () => {
  const { box, runs } = setup();
  const goal = `say "hi" and $(rm -rf /)\n-x --director`;
  const accepted = await runs.start({ server: 2, bots: ["Alex", "Sam"], goal, multiagent: true, maxAgents: 6, provider: "openai", model: "gpt-6.1-sol" }, "browser-1");
  assert.deepEqual(accepted, { id: "aaaaaaaaaaa1", action: "start", message: "run aaaaaaaaaaa1 is starting: the team Alex, Sam on server 2; the image is built from the checkout first" });
  await runs.idle();
  const compose = box.changes();
  assert.equal(compose.length, 2);
  assert.deepEqual(compose[0], ["compose", "-p", "voxelborne-box", "-f", "C:/checkout/compose.agent.yaml", "build", "--quiet", "agent"]);
  const request = JSON.stringify((await runs.list()).runs[0].request);
  const run = compose[1];
  const at = run.indexOf("agent");
  assert.deepEqual(run.slice(0, 22), [
    "compose",
    "-p",
    "voxelborne-box",
    "-f",
    "C:/checkout/compose.agent.yaml",
    "run",
    "--detach",
    "--no-deps",
    "--name",
    "voxelborne-run-aaaaaaaaaaa1",
    "--label",
    `voxelborne.run.supervisor=${ME}`,
    "--label",
    "voxelborne.run.id=aaaaaaaaaaa1",
    "--label",
    "voxelborne.run.by=browser-1",
    "--label",
    "voxelborne.run.at=2026-11-26T10:00:00.000Z",
    "--label",
    "voxelborne.run.server=2",
    "--label",
    "voxelborne.run.bots=Alex,Sam"
  ]);
  assert.deepEqual(run.slice(22, 24), ["--label", `voxelborne.run.request=${request}`]);
  const variables = run.slice(24, at).filter((_, i) => i % 2 === 1);
  assert.deepEqual(run.slice(24, at).filter((_, i) => i % 2 === 0), variables.map(() => "-e"));
  for (const v of ["MC_SERVER=2", "BRAIN_PROVIDER=openai", "BRAIN_MODEL=gpt-6.1-sol", "BRAIN_MULTIAGENT=on", "BRAIN_MAX_AGENTS=6", "BRAIN_IDLE_SHELTER=on", "BRAIN_OWNERS=", "BRAIN_LISTEN=auto"]) assert.ok(variables.includes(v), v);
  assert.equal(variables.length, 24, "every option's variable, and nothing else");
  assert.deepEqual(run.slice(at), ["agent", "node", "--import", "tsx", "src/brain/cli.ts", "--bot=Alex", "--bot=Sam", `--goal=${goal}`, "--out=runs"]);
  assert.deepEqual(box.calls.find((c) => c.args[0] === "compose")?.envNames, ["BOX_IMAGE", "PATH"]);
  const second = setup();
  await second.runs.start({ server: 1, bots: ["Bo"], buildImage: false }, "browser-2");
  await second.runs.idle();
  assert.deepEqual(commands(second.box), ["run"], "no build when asked not to");
});

test("the list: the supervisor's own runs told from others; the box, its dashboard and the servers are never runs", async () => {
  const box = new FakeBox([boxContainer(), dashboardContainer(), poolContainer(3), othersRun({ server: 3, cmd: ["npm", "run", "agent", "--", "--bot", "Kim", "--goal", `with ${KEY}`] }), othersRun({ seed: "old", running: false, exitCode: 137 })]);
  const { runs } = setup({ box, up: [1, 2] });
  await runs.start({ server: 1, bots: ["Alex"], goal: `get wood with ${KEY}` }, "browser-1");
  await runs.idle();
  for (const ignore of [false, true]) {
    box.ignoreFilters = ignore;
    const view = await runs.list();
    assert.deepEqual(
      view.runs.map((r) => [r.id, r.ours, r.state, r.server, r.bots.join("+"), r.kind]),
      [
        ["aaaaaaaaaaa1", true, "running", 1, "Alex", "agent"],
        [`c-${fakeId("coordinator").slice(0, 12)}`, false, "running", 3, "Kim", "other"],
        [`c-${fakeId("old").slice(0, 12)}`, false, "ended", null, "", "other"]
      ]
    );
    const own = view.runs[0];
    assert.equal(own.by, "browser-1");
    assert.equal(own.what, "agent Alex: get wood with [hidden]", "a secret typed into the goal is hidden too");
    assert.equal(own.goal, "get wood with [hidden]");
    assert.equal(own.request?.goal, "get wood with [hidden]");
    assert.equal(view.runs[1].what, "npm run agent -- --bot Kim --goal 'with [hidden]'");
    assert.equal(view.runs[2].ended, "exit 137");
    assert.doesNotMatch(JSON.stringify(view), /sk-should-never-show|sk-openai|rcon-secret/);
    assert.deepEqual(view.box, { up: true, problem: null });
  }
});

test("a restart of the supervisor finds its runs again, from the containers alone", async () => {
  const { runs, make } = setup();
  await runs.start({ server: 4, bots: ["Alex", "Sam"], goal: "build a house", vanilla: "build-assist", buildPlace: "remote" }, "browser-3");
  await runs.idle();
  const before = await runs.list();
  const again = await make().list();
  assert.deepEqual(again.runs, before.runs);
  assert.equal(again.runs[0].ours, true);
  assert.equal(again.runs[0].request?.buildPlace, "remote");
  // A label that does not check makes another's run.
  const box = new FakeBox([boxContainer(), { ...othersRun({ seed: "forged" }), Labels: { ...othersRun().Labels, [LABEL.mine]: ME, [LABEL.id]: "bbbbbbbbbbbb", [LABEL.request]: JSON.stringify({ server: 1, bots: ["A"], image: "x" }) }, Name: "/voxelborne-run-bbbbbbbbbbbb" }]);
  const forged = await setup({ box }).runs.list();
  assert.equal(forged.runs[0].ours, false);
  assert.match(forged.runs[0].id, /^c-/);
});

test("review 6: a second supervisor's runs are another's: listed with its id, stopped only with force, never pruned", async () => {
  const box = new FakeBox([boxContainer()]);
  const first = setup({ box }).make({ supervisorId: OTHER_SUPERVISOR, newId: () => "bbbbbbbbbbb1", keepEnded: 0 });
  await first.start({ server: 1, bots: ["Alex"], buildImage: false }, "browser-1");
  await first.idle();
  const mine = setup({ box, keepEnded: 0 }).runs;
  const theirs = (await mine.list()).runs[0];
  assert.equal(theirs.ours, false);
  assert.equal(theirs.otherSupervisor, OTHER_SUPERVISOR);
  assert.match(theirs.id, /^c-[0-9a-f]{12}$/);
  assert.equal(theirs.what, "agent Alex", "its description still reads");
  await refusal(mine.stop(theirs.id, false), 409, /not started by this supervisor .*force stops it anyway/);
  await first.stop("bbbbbbbbbbb1", false);
  await first.idle();
  // My own start prunes my ended runs (keepEnded 0) and leaves the other supervisor's.
  await mine.start({ server: 2, bots: ["Bo"], buildImage: false }, "browser-1");
  await mine.idle();
  assert.ok(box.containers.some((c) => c.Name === "/voxelborne-run-bbbbbbbbbbb1"), "the other supervisor's ended run stays");
  await refusal(mine.remove(theirs.id, false), 409, /force removes it anyway/);
});

test("refused starts: the box down, the server down, its lock held or unreadable, a run on it, too many starts, no .env, a description that does not check", async () => {
  const noBox = new FakeBox([{ ...boxContainer(), Running: false, Status: "exited" }]);
  await refusal(setup({ box: noBox }).runs.start({ server: 1, bots: ["A"] }, "browser-1"), 409, /the box is not up: start it from the box's card \(Overview or Running\), or with npm run box:up/);
  // Stage 7: while the page stops the box, no run starts in it (boxControl.ts), though Docker still says it runs.
  const stopping = setup();
  await refusal(stopping.make({ boxStopping: () => true }).start({ server: 1, bots: ["A"] }, "browser-1"), 409, /the box is being stopped from the page/);
  assert.deepEqual(stopping.box.changes(), []);
  await refusal(setup({ up: [] }).runs.start({ server: 6, bots: ["A"] }, "browser-1"), 409, /server 6 is not up: start it on Servers/);
  const held = await refusal(setup({ held: [3] }).runs.start({ server: 3, bots: ["A"] }, "browser-1"), 409, /server 3 is in use by .*eval z1\/brain.*one run per server/);
  assert.doesNotMatch(held.message, /rcon-se/);
  await refusal(setup({ unreadable: [3] }).runs.start({ server: 3, bots: ["A"] }, "browser-1"), 409, /lock file cannot be read/);
  await refusal(setup({ envFile: false }).runs.start({ server: 1, bots: ["A"] }, "browser-1"), 409, /has no \.env: copy \.env\.example/);
  await refusal(setup().runs.start({ server: 1, bots: ["A"], extra: 1 }, "browser-1"), 422, /no option of a run/);
  await refusal(setup().runs.start({ server: 1, bots: ["A"] }, "not-a-browser"), 400, /paired browser/);
  const busy = new FakeBox([boxContainer(), othersRun({ server: 2 })]);
  await refusal(setup({ box: busy }).runs.start({ server: 2, bots: ["A"] }, "browser-1"), 409, /plays on server 2 already \(another's\)/);
  const s = setup();
  await s.runs.start({ server: 1, bots: ["A"] }, "browser-1");
  await s.runs.idle();
  await refusal(s.runs.start({ server: 1, bots: ["B"] }, "browser-1"), 409, /plays on server 1 already \(run aaaaaaaaaaa1\)/);
  const slow = setup();
  let release = (): void => undefined;
  slow.box.hold = new Promise((resolve) => (release = resolve));
  await slow.runs.start({ server: 1, bots: ["A"] }, "browser-1");
  await refusal(slow.runs.start({ server: 1, bots: ["B"] }, "browser-1"), 409, /starting on server 1 already/);
  await slow.runs.start({ server: 2, bots: ["B"] }, "browser-1");
  await refusal(slow.runs.start({ server: 3, bots: ["C"] }, "browser-1"), 429, /2 runs are starting already/);
  assert.deepEqual((await slow.runs.list()).runs.map((r) => [r.id, r.state, r.cancellable]), [["aaaaaaaaaaa1", "starting", true], ["aaaaaaaaaaa2", "starting", true]]);
  release();
  await slow.runs.idle();
  assert.deepEqual(commands(slow.box), ["build", "build", "run", "run"]);
});

test("review 9: a lock file that is no lock (garbage, too large, a directory) is refused as unreadable; the holder's secrets hidden before the cut", async () => {
  const garbage: LockStatus = { state: "dead", holder: null, reason: "the lock file is unreadable" };
  await refusal(setup({ locks: new Map([[1, garbage]]) }).runs.start({ server: 1, bots: ["A"] }, "browser-1"), 409, /server 1: its lock file cannot be read \(the lock file is unreadable\)/);
  // A dead lock with a holder (its process gone) is no obstacle: the agent takes it over.
  const gone: LockStatus = { state: "dead", holder: { ...HOLDER }, reason: "process 77 is gone" };
  const ok = setup({ locks: new Map([[1, gone]]) });
  await ok.runs.start({ server: 1, bots: ["A"], buildImage: false }, "browser-1");
  await ok.runs.idle();
  assert.deepEqual(commands(ok.box), ["run"]);
  // A secret right across the 400th character: hidden first, so none of it shows.
  const long: LockStatus = { state: "held", holder: { ...HOLDER, job: `${"j".repeat(380)}${PASSWORD}` } };
  const refused = await refusal(setup({ locks: new Map([[1, long]]) }).runs.start({ server: 1, bots: ["A"] }, "browser-1"), 409, /in use by/);
  assert.doesNotMatch(refused.message, /rcon|4711/);
});

test("review 9: two starts for one server in the same moment: one is refused at once, one container is made", async () => {
  const { box, runs } = setup();
  const outcomes = await Promise.allSettled([runs.start({ server: 1, bots: ["A"], buildImage: false }, "browser-1"), runs.start({ server: 1, bots: ["B"], buildImage: false }, "browser-1")]);
  assert.deepEqual(outcomes.map((o) => o.status), ["fulfilled", "rejected"]);
  assert.match(((outcomes[1] as PromiseRejectedResult).reason as Error).message, /starting on server 1 already/);
  await runs.idle();
  assert.deepEqual(commands(box), ["run"]);
  const three = setup();
  let release = (): void => undefined;
  three.box.hold = new Promise((resolve) => (release = resolve));
  const at = await Promise.allSettled([1, 2, 3].map((n) => three.runs.start({ server: n, bots: [`B${n}`], buildImage: false }, "browser-1")));
  assert.equal(at.filter((o) => o.status === "fulfilled").length, 2);
  release();
  await three.runs.idle();
});

test("review 2: a list Docker cannot give is an error, never an empty list: the page says so and a start is refused", async () => {
  const box = new FakeBox([boxContainer(), othersRun({ server: 2 })]);
  const failing = (stdout: string) => async (args: string[], options: DockerOptions = {}) => {
    if (args[0] === "inspect" && args[1] !== "--format") throw Object.assign(new Error("Command failed: docker inspect ...\nspawnSync docker ETIMEDOUT"), { stdout, stderr: "", killed: true });
    return box.run(args, options);
  };
  for (const stdout of ["", "not json", "{}"]) {
    const { runs } = setup({ box, docker: failing(stdout) });
    await assert.rejects(runs.list(), /Docker did not list the box's runs/);
    await assert.rejects(runs.start({ server: 2, bots: ["A"], buildImage: false }, "browser-1"), /Docker did not list the box's runs/);
  }
  assert.deepEqual(commands(box), [], "nothing was started");
  // A container removed between the two calls: docker prints the others and fails; that is read.
  const partly = setup({ box, docker: failing(JSON.stringify([])) });
  assert.deepEqual((await partly.runs.list()).runs, []);
});

test("review 5: a container that was made but never started is said so, removed by Remove, and pruned", async () => {
  const { box, runs } = setup({ keepEnded: 5 });
  await runs.start({ server: 1, bots: ["A"], buildImage: false }, "browser-1");
  await runs.idle();
  const c = box.containers.find((x) => x.Name === "/voxelborne-run-aaaaaaaaaaa1");
  assert.ok(c);
  Object.assign(c, { Running: false, Status: "created", StartedAt: "0001-01-01T00:00:00Z" });
  const view = (await runs.list()).runs[0];
  assert.equal(view.state, "failed");
  assert.equal(view.ended, "its container was made but never started: remove it");
  await refusal(runs.stop("aaaaaaaaaaa1", false), 409, /never started: remove it/);
  assert.deepEqual(await runs.remove("aaaaaaaaaaa1", false), { id: "aaaaaaaaaaa1", action: "remove", message: "run aaaaaaaaaaa1 removed, its log with it" });
  // And a start prunes one left so.
  await runs.start({ server: 2, bots: ["B"], buildImage: false }, "browser-1");
  await runs.idle();
  const d = box.containers.find((x) => x.Name === "/voxelborne-run-aaaaaaaaaaa2");
  assert.ok(d);
  Object.assign(d, { Running: false, Status: "created" });
  await runs.start({ server: 3, bots: ["C"], buildImage: false }, "browser-1");
  await runs.idle();
  assert.ok(!box.containers.some((x) => x.Name === "/voxelborne-run-aaaaaaaaaaa2"), "pruned at the next start");
});

test("review 7: a start can be cancelled until its container is made; the supervisor's end cancels instead of starting", async () => {
  const s = setup();
  let release = (): void => undefined;
  s.box.hold = new Promise((resolve) => (release = resolve));
  await s.runs.start({ server: 1, bots: ["A"] }, "browser-1");
  await refusal(() => s.runs.stop("aaaaaaaaaaa1", false), 404, /cancel its start instead/);
  await refusal(() => s.runs.remove("aaaaaaaaaaa1", false), 409, /cancel its start instead/);
  assert.match(s.runs.cancel("aaaaaaaaaaa1").message, /is cancelled: no container is made/);
  await refusal(() => s.runs.cancel("aaaaaaaaaaa1"), 409, /cancelled already/);
  release();
  await s.runs.idle();
  assert.deepEqual(commands(s.box), ["build"], "the build ran to its end; no container");
  const view = (await s.runs.list()).runs[0];
  assert.equal(view.state, "failed");
  assert.match(view.ended ?? "", /cancelled before its container was made/);
  await refusal(() => s.runs.cancel("aaaaaaaaaaa1"), 409, /no start of this run is under way/);
  await refusal(() => s.runs.cancel("voxelborne-box"), 409, /no start/);
  // The supervisor's end: what it waits for makes no container.
  const t = setup();
  let go = (): void => undefined;
  t.box.hold = new Promise((resolve) => (go = resolve));
  await t.runs.start({ server: 1, bots: ["A"] }, "browser-1");
  const ended = t.runs.close();
  go();
  await ended;
  assert.deepEqual(commands(t.box), ["build"]);
});

test("review 7: a lock a process of the box left behind is said as such and cleared on request, re-checked at that moment, only that file", async () => {
  const boxHolder: LockHolder = { ...HOLDER, hostname: BOX_HOSTNAME, job: "npm run agent (A)", pid: 4242 };
  const locks = new Map<number, LockStatus>([
    [1, { state: "held", holder: boxHolder }],
    [2, { state: "held", holder: { ...boxHolder, server: 2 } }],
    [3, { state: "held", holder: { ...HOLDER } }]
  ]);
  const cleared: Array<[number, string]> = [];
  // Server 2 has a run of the box on it; server 3's lock is the PC's.
  const box = new FakeBox([boxContainer(), othersRun({ server: 2 })]);
  const s = setup({ box, locks });
  const runs = s.make({
    clearLock: (n, expected) => {
      cleared.push([n, expected.token]);
      locks.delete(n);
      return true;
    }
  });
  // ctl7: a start on server 1 would clear it itself (runsLeftLockCtl7.test.ts); the button stays for a lock no start meets.
  assert.deepEqual((await runs.list()).boxLocks, [{ server: 1, job: "npm run agent (A)", since: "2026-11-25T03:00:00.000Z", startClears: true }]);
  await refusal(runs.clearBoxLock(2), 409, /not one a process of the box left behind/);
  await refusal(runs.clearBoxLock(3), 409, /not one a process of the box left behind/);
  await refusal(runs.clearBoxLock(17), 404, /1 to 16/);
  // Another's run whose server is not known may be on any server: then nothing is offered or cleared.
  const unknown = new FakeBox([boxContainer(), othersRun({ seed: "unknown" })]);
  const careful = setup({ box: unknown, locks }).make({ clearLock: () => assert.fail("never cleared") });
  assert.deepEqual((await careful.list()).boxLocks, []);
  await refusal(careful.clearBoxLock(1), 409, /not one a process of the box left behind/);
  assert.deepEqual(await runs.clearBoxLock(1), { id: "server-1", action: "clear-lock", message: "server 1's lock, left by a process of the box, is cleared" });
  assert.deepEqual(cleared, [[1, "lock-token"]]);
  // The file changed meanwhile: nothing.
  locks.set(1, { state: "held", holder: boxHolder });
  await refusal(s.make({ clearLock: () => false }).clearBoxLock(1), 409, /changed meanwhile/);
});

test("a start that fails is in the list with Docker's words, its secrets hidden, and can be removed", async () => {
  const { box, runs } = setup();
  box.composeFails = `failed to solve: secret ${KEY} leaked\n    at build (x.ts:1:1)`;
  await runs.start({ server: 1, bots: ["A"] }, "browser-1");
  await runs.idle();
  const view = await runs.list();
  assert.equal(view.runs[0].state, "failed");
  assert.match(view.runs[0].ended ?? "", /^it never started: .*failed to solve: secret \[hidden\] leaked$/);
  assert.equal((await runs.logs("aaaaaaaaaaa1", 10)).lines.length, 1);
  assert.deepEqual(await runs.remove("aaaaaaaaaaa1", false), { id: "aaaaaaaaaaa1", action: "remove", message: "run aaaaaaaaaaa1 removed from the list" });
  assert.equal((await runs.list()).runs.length, 0);
});

test("the server is looked at again after the image's build: a lock taken meanwhile stops the start before its container", async () => {
  const held: number[] = [];
  const s = setup({ held });
  s.box.beforeRun = () => held.push(2);
  await s.runs.start({ server: 2, bots: ["A"] }, "browser-1");
  await s.runs.idle();
  assert.deepEqual(commands(s.box), ["build"], "built, then refused: no container");
  assert.match((await s.runs.list()).runs[0].ended ?? "", /server 2 is in use by .*one run per server/);
});

test("stop: the supervisor's own as Ctrl-C; another's only with force; something that is no run never", async () => {
  const box = new FakeBox([boxContainer(), dashboardContainer(), poolContainer(1), othersRun({ server: 3 })]);
  const { runs } = setup({ box });
  await runs.start({ server: 1, bots: ["Alex"] }, "browser-1");
  await runs.idle();
  const own = box.containers.find((c) => c.Name === "/voxelborne-run-aaaaaaaaaaa1");
  assert.ok(own);
  const other = `c-${fakeId("coordinator").slice(0, 12)}`;
  await refusal(runs.stop(other, false), 409, /was not started by this supervisor \(npm run eval -- -s z1-dragon-from-nothing.*force stops it anyway/);
  const tries = ["voxelborne-box", "voxelborne-box-dashboard-1", "voxelborne-server-mc-1", `c-${fakeId("box").slice(0, 12)}`, `c-${fakeId("dashboard").slice(0, 12)}`, `c-${fakeId("pool-1").slice(0, 12)}`, fakeId("box"), fakeId("box").slice(0, 12), "../voxelborne-box", "c-", "", "aaaaaaaaaaa9"];
  for (const ignore of [false, true]) {
    box.ignoreFilters = ignore;
    for (const id of tries) {
      await refusal(runs.stop(id, true), 404, /no such run/);
      await refusal(runs.remove(id, true), 404, /no such run/);
    }
  }
  assert.deepEqual(box.changes().filter((a) => a[0] !== "compose"), [], "nothing was stopped or removed");
  assert.match((await runs.stop("aaaaaaaaaaa1", false)).message, /stopping as by Ctrl-C/);
  await runs.idle();
  assert.deepEqual(box.changes().at(-1), ["stop", own.Id], "by the container's full id from the list");
  await refusal(runs.stop("aaaaaaaaaaa1", false), 409, /has ended/);
  await runs.stop(other, true);
  await runs.idle();
  assert.deepEqual(box.changes().at(-1), ["stop", fakeId("coordinator")]);
  for (const c of [boxContainer(), dashboardContainer(), poolContainer(1)]) assert.equal(box.byId(c.Id)?.Running, true, c.Name);
});

test("remove: an ended run only, another's only with force; the newest ended runs of the supervisor's are kept", async () => {
  const box = new FakeBox([boxContainer(), othersRun({ seed: "ended", running: false })]);
  const { runs } = setup({ box, keepEnded: 1 });
  await runs.start({ server: 1, bots: ["A"] }, "browser-1");
  await runs.idle();
  await refusal(runs.remove("aaaaaaaaaaa1", false), 409, /has not ended: stop it first/);
  await refusal(runs.remove(`c-${fakeId("ended").slice(0, 12)}`, false), 409, /force removes it anyway/);
  await runs.stop("aaaaaaaaaaa1", false);
  await runs.idle();
  await runs.start({ server: 1, bots: ["B"] }, "browser-1");
  await runs.idle();
  await runs.stop("aaaaaaaaaaa2", false);
  await runs.idle();
  await runs.start({ server: 1, bots: ["C"] }, "browser-1");
  await runs.idle();
  assert.deepEqual((await runs.list()).runs.map((r) => `${r.id} ${r.state}`), ["aaaaaaaaaaa3 running", "aaaaaaaaaaa2 ended", `c-${fakeId("ended").slice(0, 12)} ended`]);
  await runs.remove("aaaaaaaaaaa2", false);
  await runs.remove(`c-${fakeId("ended").slice(0, 12)}`, true);
  assert.deepEqual((await runs.list()).runs.map((r) => r.id), ["aaaaaaaaaaa3"]);
});

test("a run's log: both streams in the order written, bounded, every secret hidden before a line is cut", async () => {
  const run = othersRun();
  run.stdout = ["2026-11-26T10:00:01.5Z first", `2026-11-26T10:00:03.000000001Z third with ${KEY}`, `2026-11-26T10:00:04Z ${"x".repeat(995)}${PASSWORD}`];
  run.stderr = ["2026-11-26T10:00:02.25Z second (stderr)"];
  const { runs } = setup({ box: new FakeBox([boxContainer(), run]) });
  const id = `c-${fakeId("coordinator").slice(0, 12)}`;
  const view = await runs.logs(id, 1000);
  assert.deepEqual(view.lines.slice(0, 3), ["first", "second (stderr)", "third with [hidden]"]);
  assert.equal(view.lines[3], `${"x".repeat(995)}[hidd …`);
  assert.equal((await runs.logs(id, 2)).lines.length, 2);
  for (const lines of [0, 1001, 1.5]) await refusal(runs.logs(id, lines), 422, /1 to 1000/);
  await refusal(runs.logs("voxelborne-box", 10), 404, /no such run/);
});

test("review 9: a log of lines too long for the buffer is cut and said, not an error", async () => {
  const box = new FakeBox([boxContainer(), othersRun()]);
  const docker = async (args: string[], options: DockerOptions = {}) => {
    if (args[0] === "logs") throw Object.assign(new Error("stdout maxBuffer length exceeded"), { code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER", stdout: `2026-11-26T10:00:01Z ${"y".repeat(5000)}\n2026-11-26T10:00:02Z partial`, stderr: "" });
    return box.run(args, options);
  };
  const view = await setup({ box, docker }).runs.logs(`c-${fakeId("coordinator").slice(0, 12)}`, 1000);
  assert.equal(view.lines.length, 3);
  assert.equal(view.lines[0].length, 1002);
  assert.match(view.lines[2], /more than 8 MiB: cut there/);
  const other = async (args: string[], options: DockerOptions = {}) => {
    if (args[0] === "logs") throw new Error("daemon gone");
    return box.run(args, options);
  };
  await assert.rejects(setup({ box, docker: other }).runs.logs(`c-${fakeId("coordinator").slice(0, 12)}`, 10), /daemon gone/);
});

test("review 3: the values hidden are asked for at each use: a key changed since the start is hidden", async () => {
  let secrets: string[] = ["old-key-0000"];
  const run = othersRun();
  run.stdout = ["2026-11-26T10:00:01Z 401 with new-key-1111 and old-key-0000"];
  const { runs } = setup({ box: new FakeBox([boxContainer(), run]), secrets: () => secrets });
  const id = `c-${fakeId("coordinator").slice(0, 12)}`;
  assert.deepEqual((await runs.logs(id, 10)).lines, ["401 with new-key-1111 and [hidden]"]);
  secrets = ["new-key-1111", "old-key-0000"];
  assert.deepEqual((await runs.logs(id, 10)).lines, ["401 with [hidden] and [hidden]"]);
});

test("review 9: the image named is the one compose runs (BOX_IMAGE of its environment), and the runs carry the project by -p", async () => {
  const s = setup();
  const runs = s.make({ composeEnv: () => ({ BOX_IMAGE: "voxelborne-box:fromshell", COMPOSE_PROJECT_NAME: "elsewhere" }) });
  assert.equal(runs.options().image, "voxelborne-box:fromshell");
  await runs.start({ server: 1, bots: ["A"] }, "browser-1");
  await runs.idle();
  for (const call of s.box.changes()) assert.deepEqual(call.slice(0, 3), ["compose", "-p", "voxelborne-box"]);
  assert.equal((await runs.list()).runs[0].ours, true);
  assert.equal(runName("aaaaaaaaaaa1"), "voxelborne-run-aaaaaaaaaaa1");
});
