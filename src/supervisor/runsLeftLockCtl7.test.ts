// ctl7 (the owner's word of 2026-12-15): a start clears the lock a killed run of the box left on its server. The case: the
// box and an agent's run in it were stopped together in Docker Desktop. The run shares the box's processes, so it was killed
// outright (exit 137) and its lock stayed. The next day the Launch form said that agent played on the server ("one more agent
// beside npm run agent (Toby)", and a second Toby is refused), and the supervisor refused the start and named a button on
// another page. Now such a lock (held by a process of the box, no run container of the box on the server or possibly on it)
// is cleared by the start that meets it, looked at again at that moment, and the list tells the form that the server is free.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { LockHolder, LockStatus } from "../server/lock";
import type { ActivityInput } from "./activity";
import { secretValues } from "./config";
import { FakeBox, boxContainer, composeCommand, dashboardContainer, othersRun, poolContainer } from "./fakeBox";
import { evalCatalog } from "./evalCatalog";
import { knownProviders, type RunContext } from "./runDescription";
import { BOX_HOSTNAME, Runs, type RunsOptions } from "./runs";
import { Refusal } from "./supervisor";

const KEY = "sk-openai-0123456789";
const CTX: RunContext = { providers: knownProviders({ OPENAI_API_KEY: KEY }, null), maxPlayers: 8, baseUrlSet: false, providersFile: null };
/** The lock of the run that was killed: written inside the box. */
const LEFT: LockHolder = { pid: 2268, hostname: BOX_HOSTNAME, processStartedAt: 0, lockedAt: "2026-12-14T23:17:11.285Z", job: "npm run agent (Toby)", cwd: "/app", server: 1, address: "127.0.0.1:25565", token: "left-token" };

interface Made {
  runs: Runs;
  box: FakeBox;
  locks: Map<number, LockStatus>;
  cleared: Array<[number, string]>;
  lines: ActivityInput[];
}

function make(o: { box?: FakeBox; clearLock?: RunsOptions["clearLock"]; lock?: RunsOptions["lock"] } = {}): Made {
  const box = o.box ?? new FakeBox();
  const locks = new Map<number, LockStatus>([[1, { state: "held", holder: LEFT }]]);
  const cleared: Array<[number, string]> = [];
  const lines: ActivityInput[] = [];
  let ids = 0;
  const runs = new Runs({
    docker: box.run,
    checkout: "C:/checkout",
    composeFile: "C:/checkout/compose.agent.yaml",
    supervisorId: "5e0000000001",
    image: "voxelborne-box:0123456789",
    composeEnv: () => ({ BOX_IMAGE: "voxelborne-box:0123456789", PATH: "x" }),
    context: () => CTX,
    secrets: secretValues({ OPENAI_API_KEY: KEY }, "a".repeat(64)),
    lock: o.lock ?? ((n): LockStatus => locks.get(n) ?? { state: "free" }),
    clearLock:
      o.clearLock ??
      ((n, expected) => {
        cleared.push([n, expected.token]);
        locks.delete(n);
        return true;
      }),
    record: (line) => lines.push(line),
    server: async () => ({ up: true }),
    envFileExists: () => true,
    codeVersion: () => evalCatalog().version,
    now: () => new Date("2026-12-15T03:05:00.000Z"),
    newId: () => (++ids).toString(16).padStart(12, "a")
  });
  return { runs, box, locks, cleared, lines };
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

const started = (box: FakeBox): number => box.changes().filter((a) => a[0] === "compose" && composeCommand(a) === "run").length;
const clears = (lines: ActivityInput[]): ActivityInput[] => lines.filter((l) => l.action === "lock-clear");

test("ctl7: the start clears the lock a killed run of the box left, and the agent of the same name starts alone", async () => {
  const m = make();
  // What the form is told: the lock is one a start clears, so the server is free to it.
  assert.deepEqual((await m.runs.list()).boxLocks, [{ server: 1, job: "npm run agent (Toby)", since: "2026-12-14T23:17:11.285Z", startClears: true }]);
  // The review after that list: no agent is there to sit beside.
  assert.deepEqual(m.runs.preview({ server: 1, bots: ["Toby"], goal: "get wood" }).args, ["--bot=Toby", "--goal=get wood", "--out=runs"]);
  // Before: 409 "held by a process of the box ..., but no run container of the box is on it ... Clear it on Running".
  await m.runs.start({ server: 1, bots: ["Toby"], goal: "get wood", buildImage: false }, "browser-1");
  await m.runs.idle();
  assert.deepEqual(m.cleared, [[1, "left-token"]], "that lock, once");
  assert.deepEqual(agentArgs(m.box), ["--bot=Toby", "--goal=get wood", "--out=runs"], "no --beside: nobody plays there");
  assert.deepEqual(clears(m.lines), [{ by: "browser-1", action: "lock-clear", server: 1, run: "aaaaaaaaaaa1", kind: "agent", outcome: "ok", status: 200 }]);
  assert.deepEqual((await m.runs.list()).boxLocks, []);
});

test("ctl7: an eval's start clears it too", async () => {
  const m = make();
  // Before: an eval was refused as on a server in use.
  await m.runs.start({ kind: "eval", server: 1, scenario: "t0-collect-log", evalAgent: "idle", buildImage: false, difficulty: "", gate: false }, "browser-1");
  await m.runs.idle();
  assert.deepEqual(m.cleared, [[1, "left-token"]]);
  assert.equal(started(m.box), 1);
});

test("ctl7: nothing is cleared while a run of the box is, or may be, on the server", async () => {
  const never = (): boolean => assert.fail("never cleared");
  // Another's run whose server is not known may be the lock's holder.
  const unknown = make({ box: new FakeBox([boxContainer(), dashboardContainer(), poolContainer(1), othersRun({ seed: "unknown" })]), clearLock: never });
  assert.deepEqual((await unknown.runs.list()).boxLocks, []);
  await refused(unknown.runs.start({ server: 1, bots: ["Toby"], buildImage: false }, "browser-1"), /Toby plays on server 1 already .*a name of its own/);
  // An agent's own container on that server: the start sits beside it, as since ag1.
  const there = make({ box: new FakeBox([boxContainer(), dashboardContainer(), poolContainer(1), othersRun({ server: 1, cmd: ["node", "--import", "tsx", "src/brain/cli.ts", "--bot", "Toby"] })]), clearLock: never });
  await there.runs.start({ server: 1, bots: ["Ada"], buildImage: false }, "browser-1");
  await there.runs.idle();
  assert.equal(agentArgs(there.box).at(-1), "--beside");
  assert.deepEqual(clears(there.lines), []);
});

test("ctl7: a run that came onto the server between the two looks keeps its lock", async () => {
  const box = new FakeBox();
  // The start's list of containers is read before the lock; this run's container is there from the lock's reading on.
  let read = 0;
  const m = make({
    box,
    clearLock: () => assert.fail("never cleared"),
    lock: (n) => {
      if (n === 1 && ++read === 1) box.containers.push(othersRun({ server: 1, cmd: ["node", "--import", "tsx", "src/brain/cli.ts", "--bot", "Toby"] }));
      return n === 1 ? { state: "held", holder: LEFT } : { state: "free" };
    }
  });
  await refused(m.runs.start({ server: 1, bots: ["Toby"], buildImage: false }, "browser-1"), /a run of the box came onto server 1 while its lock was looked at .*start again/);
  assert.equal(started(m.box), 0);
  assert.deepEqual(clears(m.lines), []);
});

test("ctl7: a lock that changed while it was cleared: refused when it is still held, the start goes on when it is free", async () => {
  const held = make({ clearLock: () => false });
  await refused(held.runs.start({ server: 1, bots: ["Toby"], buildImage: false }, "browser-1"), /server 1's lock, left by a run of the box that was killed .*changed while this start cleared it: start again, or clear it on Running/);
  assert.equal(started(held.box), 0);
  assert.deepEqual(clears(held.lines), [{ by: "browser-1", action: "lock-clear", server: 1, run: "aaaaaaaaaaa1", kind: "agent", outcome: "failed", status: 409 }]);
  // Its holder gave it back at that moment: free, and nothing was cleared by the start.
  const given = make();
  const back = make({
    box: given.box,
    clearLock: () => {
      back.locks.delete(1);
      return false;
    }
  });
  await back.runs.start({ server: 1, bots: ["Toby"], buildImage: false }, "browser-1");
  await back.runs.idle();
  assert.equal(started(back.box), 1);
  assert.deepEqual(clears(back.lines), []);
});
