// ag1 (the owner's word of 2026-12-11): more agents from Launch on the Control page where agents play already, as where none
// does. An agent's run on a server an agent process holds sits beside it (`npm run agent -- --beside`, ct3's seat in
// src/server/lock.ts); every other start is as before: one run per server, never beside an eval or an arena run, and a second
// player of a name already in the game is refused (it would end the first one's connection).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { LockHolder, LockStatus } from "../server/lock";
import { secretValues } from "./config";
import { FakeBox, boxContainer, composeCommand, dashboardContainer, othersRun, poolContainer } from "./fakeBox";
import { evalCatalog } from "./evalCatalog";
import { knownProviders, type RunContext } from "./runDescription";
import { Runs, agentNamesOfJob, type RunsOptions } from "./runs";
import { Refusal } from "./supervisor";

const KEY = "sk-openai-0123456789";
const CTX: RunContext = { providers: knownProviders({ OPENAI_API_KEY: KEY }, null), maxPlayers: 8, baseUrlSet: false, providersFile: null };
const holder = (job: string, n = 1): LockHolder => ({ pid: 174, hostname: "box", processStartedAt: 0, lockedAt: "2026-12-11T13:46:29.000Z", job, cwd: "/app", server: n, address: "127.0.0.1:25565", token: "lock-token" });

function make(locks: Map<number, LockStatus>, box: FakeBox = new FakeBox()): Runs {
  let ids = 0;
  const o: RunsOptions = {
    docker: box.run,
    checkout: "C:/checkout",
    composeFile: "C:/checkout/compose.agent.yaml",
    supervisorId: "5e0000000001",
    image: "voxelborne-box:0123456789",
    composeEnv: () => ({ BOX_IMAGE: "voxelborne-box:0123456789", PATH: "x" }),
    context: () => CTX,
    secrets: secretValues({ OPENAI_API_KEY: KEY }, "a".repeat(64)),
    lock: (n): LockStatus => locks.get(n) ?? { state: "free" },
    server: async () => ({ up: true }),
    envFileExists: () => true,
    codeVersion: () => evalCatalog().version,
    now: () => new Date("2026-12-11T20:00:00.000Z"),
    newId: () => (++ids).toString(16).padStart(12, "a")
  };
  return new Runs(o);
}

async function refused(work: Promise<unknown>, pattern: RegExp): Promise<void> {
  try {
    await work;
  } catch (error) {
    assert.ok(error instanceof Refusal, String(error));
    assert.equal(error.status, 409);
    assert.match(error.message, pattern);
    return;
  }
  assert.fail(`not refused (expected ${pattern})`);
}

/** The container's command after the agent's entry. */
function agentArgs(box: FakeBox): string[] {
  const run = box.changes().find((a) => a[0] === "compose" && composeCommand(a) === "run");
  assert.ok(run, "a container was started");
  return run.slice(run.indexOf("src/brain/cli.ts") + 1);
}

test("ag1: the bots of an agent's lock", () => {
  assert.deepEqual(agentNamesOfJob("npm run agent (Toby)"), ["Toby"]);
  assert.deepEqual(agentNamesOfJob("npm run agent (Alex, Sam)"), ["Alex", "Sam"]);
  assert.deepEqual(agentNamesOfJob("eval z1/brain"), []);
});

test("ag1: an agent on a server an agent process holds starts beside it, with --beside", async () => {
  const box = new FakeBox();
  const runs = make(new Map([[1, { state: "held", holder: holder("npm run agent (Toby)") }]]), box);
  await runs.start({ server: 1, bots: ["Ada"], goal: "get wood", buildImage: false }, "browser-1");
  await runs.idle();
  assert.deepEqual(agentArgs(box), ["--bot=Ada", "--goal=get wood", "--out=runs", "--beside"]);
  const listed = (await runs.list()).runs[0];
  assert.match(listed.command ?? "", /--beside/);
});

test("ag1: beside the agent of npm run up's container (another's, its command an agent's)", async () => {
  const box = new FakeBox([boxContainer(), dashboardContainer(), poolContainer(1), othersRun({ server: 1, cmd: ["node", "--import", "tsx", "src/brain/cli.ts", "--bot", "Toby"] })]);
  const runs = make(new Map([[1, { state: "held", holder: holder("npm run agent (Toby)") }]]), box);
  await runs.start({ server: 1, bots: ["Ada"], buildImage: false }, "browser-1");
  await runs.idle();
  assert.equal(agentArgs(box).at(-1), "--beside");
});

test("ag1: the review shows the arguments of a start beside an agent, and none on a free server", () => {
  const runs = make(new Map([[1, { state: "held", holder: holder("npm run agent (Toby)") }]]));
  const beside = runs.preview({ server: 1, bots: ["Ada"], goal: "get wood" });
  assert.deepEqual(beside.args, ["--bot=Ada", "--goal=get wood", "--out=runs", "--beside"]);
  assert.match(beside.command ?? "", /'--beside'$/);
  assert.match(beside.boxCommand ?? "", /'--beside'$/);
  assert.deepEqual(runs.preview({ server: 2, bots: ["Ada"], goal: "get wood" }).args, ["--bot=Ada", "--goal=get wood", "--out=runs"]);
});

test("ag1: a free server is as before: no --beside", async () => {
  const box = new FakeBox();
  const runs = make(new Map(), box);
  await runs.start({ server: 1, bots: ["Ada"], goal: "get wood", buildImage: false }, "browser-1");
  await runs.idle();
  assert.deepEqual(agentArgs(box), ["--bot=Ada", "--goal=get wood", "--out=runs"]);
});

test("ag1: refused as before: beside an eval, an eval or arena beside an agent, a name in the game twice, a recording beside", async () => {
  const evalHeld = new Map<number, LockStatus>([[1, { state: "held", holder: holder("eval z1/brain, 1 run(s)") }]]);
  await refused(make(evalHeld).start({ server: 1, bots: ["Ada"], buildImage: false }, "browser-1"), /server 1 is in use by .*eval z1\/brain.*one run per server/);
  const agentHeld = new Map<number, LockStatus>([[1, { state: "held", holder: holder("npm run agent (Toby, Sam)") }]]);
  await refused(make(agentHeld).start({ kind: "eval", server: 1, scenario: "t1-wooden-pickaxe", buildImage: false }, "browser-1"), /server 1 is in use by .*npm run agent \(Toby, Sam\).*one run per server/);
  await refused(make(agentHeld).start({ server: 1, bots: ["Ada", "toby"], buildImage: false }, "browser-1"), /toby plays on server 1 already .*a name of its own/);
  await refused(make(agentHeld).start({ server: 1, bots: ["Ada"], record: true, buildImage: false }, "browser-1"), /without "Record this run"/);
  // An eval's container plays there (another's, not an agent's): one run per server.
  const evalThere = new FakeBox([boxContainer(), dashboardContainer(), poolContainer(1), othersRun({ server: 1 })]);
  await refused(make(agentHeld, evalThere).start({ server: 1, bots: ["Ada"], buildImage: false }, "browser-1"), /a run of the box plays on server 1 already/);
});
