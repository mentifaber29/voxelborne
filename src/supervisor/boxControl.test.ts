// Stage 7: the box from the page (boxControl.ts), against the test Docker (fakeBox.ts): its state, a Start
// as npm run box:up makes it (box.ts's own words and environment), a Stop with npm run box:down's rule and
// the question's runs and locks, the log bounded and with the secrets hidden, npm run hub's step. No real
// Docker. ctl5's review: a Start only on what is known (points 1 and 5), one action at a time (point 8),
// what a Stop binds and looks at again (point 9), the look kept for 5 s (point 4).
import assert from "node:assert/strict";
import { test } from "node:test";
import { boxDirs, boxUpWords } from "../container/box";
import type { ActivityInput } from "./activity";
import { BoxControl, bringBoxUp } from "./boxControl";
import { FakeBox, boxContainer, dashboardContainer, fakeId, othersRun, poolContainer } from "./fakeBox";
import { Refusal } from "./supervisor";
import type { BoxRunView } from "./types";

const SECRET = "sk-box-secret-424242";
const FILE = "C:/checkout/compose.agent.yaml";
const WORKDIR = "com.docker.compose.project.working_dir";

function control(fake: FakeBox, o: { runs?: BoxRunView[]; locks?: Array<{ server: number; job: string }>; env?: boolean } = {}) {
  const made: string[] = [];
  const lines: ActivityInput[] = [];
  const state = { runs: o.runs ?? [], locks: o.locks ?? [], env: o.env ?? true, asked: [] as boolean[] };
  const box = new BoxControl({
    docker: fake.run,
    composeFile: FILE,
    checkout: "C:/checkout",
    composeEnv: () => ({ BOX_IMAGE: "voxelborne-box:abc", OPENAI_API_KEY: SECRET }),
    dirs: () => boxDirs({ memoryDir: "C:/m", ledgerDir: "C:/l", cacheDir: "C:/c", checkout: "C:/checkout" }),
    mkdir: (d) => made.push(d),
    envFileThere: () => state.env,
    runs: async (fresh) => {
      state.asked.push(fresh === true);
      return [...state.runs];
    },
    locks: () => state.locks,
    image: () => "voxelborne-box:abc",
    dashboardUrl: "http://127.0.0.1:8770",
    secrets: () => [SECRET],
    record: (line) => lines.push(line)
  });
  return { box, made, lines, state };
}

async function refused(p: Promise<unknown>, status: number, text?: RegExp): Promise<void> {
  try {
    await p;
  } catch (error) {
    assert.ok(error instanceof Refusal, String(error));
    assert.equal(error.status, status, error.message);
    if (text) assert.match(error.message, text);
    return;
  }
  assert.fail("not refused");
}

const changes = (fake: FakeBox): string[][] => fake.calls.map((c) => c.args).filter((a) => a[0] === "compose" || a[0] === "stop");
/** The checkout as Docker gives it back, written another way than the control's `C:/checkout`: with backslashes on Windows;
 *  elsewhere (pub12: no backslash is a separator there) with a slash at the end. */
const WRITTEN = process.platform === "win32" ? "C:\\checkout" : "C:/checkout/";
const mine = (c: ReturnType<typeof boxContainer>, image = "voxelborne-box:abc", from = WRITTEN) => ({ ...c, Image: image, Labels: { ...c.Labels, [WORKDIR]: from } });

test("the state: up, partly, down; the image the box runs, the checkout it came from; a pool server is never the box's", async () => {
  const fake = new FakeBox([mine(boxContainer(), "voxelborne-box:main", "C:\\main"), mine(dashboardContainer(), "voxelborne-box:main", "C:\\main"), poolContainer(1)]);
  fake.images.add("voxelborne-box:abc");
  const { box } = control(fake);
  const up = await box.view();
  assert.equal(up.state, "up");
  assert.equal(up.known, true);
  assert.deepEqual(up.containers.map((c) => [c.service, c.running]), [["box", true], ["dashboard", true]]);
  assert.deepEqual(up.image, { name: "voxelborne-box:abc", present: true, running: "voxelborne-box:main" });
  assert.deepEqual([up.startedFrom, up.ownCheckout], ["C:\\main", false]);
  fake.containers = [mine(boxContainer()), mine({ ...dashboardContainer(), Running: false, Status: "exited" })];
  const partly = await box.view({ fresh: true });
  assert.deepEqual([partly.state, partly.ownCheckout], ["partly", true], `${WRITTEN} and C:/checkout are one directory`);
  fake.containers = [poolContainer(1)];
  fake.images.clear();
  const down = await box.view({ fresh: true });
  assert.equal(down.state, "down");
  assert.deepEqual(down.image.present, false);
  assert.deepEqual(down.commands, { up: "npm run box:up", down: "npm run box:down" });
});

test("a look is kept 5 s: many looks, one set of docker calls; Running's list of a moment ago, a start's and a stop's afresh", async () => {
  const fake = new FakeBox([boxContainer(), dashboardContainer()]);
  const { box, state } = control(fake);
  for (let i = 0; i < 10; i++) await box.view();
  assert.equal(fake.calls.filter((c) => c.args[0] === "ps").length, 1);
  assert.deepEqual(state.asked, [false]);
  await box.stop({}, "browser-1");
  await box.idle();
  assert.ok(state.asked.length >= 3 && state.asked.slice(1).every(Boolean), "a stop asks Running afresh, before and again before compose down");
});

test("Start from down: box.ts's directories, compose up with the build, the project named and the file by its full path", async () => {
  const fake = new FakeBox([poolContainer(1)]);
  const { box, made, lines } = control(fake);
  const accepted = await box.start("browser-1");
  assert.match(accepted.message, /image built/);
  await box.idle();
  assert.deepEqual(made, ["C:/m", "C:/l", "C:/c", require("node:path").join("C:/checkout", "runs")]);
  assert.deepEqual(changes(fake), [["compose", "-p", "voxelborne-box", "-f", FILE, ...boxUpWords(false)]]);
  assert.deepEqual(fake.calls.find((c) => c.args[0] === "compose")?.envNames, ["BOX_IMAGE", "OPENAI_API_KEY"], "compose gets box.ts's environment");
  const view = await box.view();
  assert.equal(view.state, "up");
  assert.deepEqual([view.last?.action, view.last?.ok, view.last?.by], ["start", true, "browser-1"]);
  assert.deepEqual(lines, [{ by: "browser-1", action: "box-ended", outcome: "ok", status: 200 }]);
  await refused(box.start("browser-1"), 409, /up already/);
});

test("Start with the box up and its dashboard down: only the dashboard, the box left as it is (its runs keep their network)", async () => {
  const fake = new FakeBox([boxContainer()]);
  const { box } = control(fake);
  assert.match((await box.start("browser-1")).message, /only its dashboard/);
  await box.idle();
  assert.deepEqual(changes(fake), [["compose", "-p", "voxelborne-box", "-f", FILE, "up", "-d", "--no-recreate", "--wait", "dashboard"]]);
});

test("point 1: Docker does not answer with the box up: no Start, no compose up; the look says it is not known; the hub starts nothing", async () => {
  const fake = new FakeBox([boxContainer(), dashboardContainer()]);
  fake.down = true;
  const { box, lines } = control(fake);
  await refused(box.start("browser-1"), 503, /Docker did not say the box's state, so it is not started/);
  const view = await box.view();
  assert.deepEqual([view.known, view.state], [false, "down"]);
  assert.equal(view.busy, null, "a refused start leaves nothing busy");
  const said: string[] = [];
  const hubLines: ActivityInput[] = [];
  await bringBoxUp(box, (l) => hubLines.push(l), (l) => said.push(l));
  assert.match(said.join("\n"), /the box's state is not known .*; it is not started/);
  assert.deepEqual(changes(fake), []);
  assert.deepEqual([...lines, ...hubLines], []);
});

test("point 5: no .env in the checkout, or the box's containers another checkout's: refused, nothing started", async () => {
  const noEnv = control(new FakeBox([poolContainer(1)]), { env: false });
  await refused(noEnv.box.start("browser-1"), 409, /there is no \.env in C:\/checkout: npm run box:up refuses so too/);
  const fake = new FakeBox([mine(boxContainer(), "voxelborne-box:main", "C:\\main")]);
  const other = control(fake);
  await refused(other.box.start("browser-1"), 409, /another checkout's \(C:\\main\)/);
  assert.deepEqual(changes(fake), []);
});

test("point 8: two requests at once are one; the second is refused before Docker is asked", async () => {
  const fake = new FakeBox([poolContainer(1)]);
  let release: () => void = () => undefined;
  fake.hold = new Promise<void>((r) => (release = r));
  const { box } = control(fake);
  const both = await Promise.allSettled([box.start("browser-1"), box.start("browser-1"), box.stop({}, "browser-1")]);
  assert.deepEqual(both.map((b) => b.status), ["fulfilled", "rejected", "rejected"]);
  release();
  await box.idle();
  assert.equal(changes(fake).filter((a) => a.includes("up")).length, 1, "one compose up");
});

test("a failed start: said with the secrets hidden, the activity's end failed, the supervisor goes on", async () => {
  const fake = new FakeBox([]);
  fake.composeFails = `pull access denied; key ${SECRET}`;
  const { box, lines } = control(fake);
  await box.start("browser-2");
  await box.idle();
  const view = await box.view();
  assert.equal(view.last?.ok, false);
  assert.match(view.last?.message ?? "", /the box did not come up: .*\[hidden\]/);
  assert.ok(!JSON.stringify(view).includes(SECRET));
  assert.deepEqual(lines.at(-1), { by: "browser-2", action: "box-ended", outcome: "failed", status: 500 });
  assert.equal(view.busy, null);
});

const RUN: BoxRunView = { id: "c-0123456789ab", container: "voxelborne-box-agent-run-0123456789ab", state: "running", ours: false, what: "npm run eval -- -s z1", server: 3 };

test("Stop: refused while a run or a lock of the box is there; a forced stop must name the runs and the locks the question named", async () => {
  const fake = new FakeBox([boxContainer(), dashboardContainer()]);
  const { box, state } = control(fake, { runs: [RUN] });
  await refused(box.stop({}, "browser-1"), 409, /1 run is in the box \(c-0123456789ab\)/);
  await refused(box.stop({ force: true, runs: [] }, "browser-1"), 409, /other runs now than the question named/);
  await refused(box.stop({ force: true, runs: ["c-0123456789ab", "c-ffffffffffff"] }, "browser-1"), 409, /other runs now/);
  state.runs = [];
  state.locks = [{ server: 2, job: "npm run agent" }];
  await refused(box.stop({}, "browser-1"), 409, /holds server 2's lock/);
  await refused(box.stop({ force: true, runs: [] }, "browser-1"), 409, /other servers' locks now than the question named \(2\)/);
  await refused(box.stop({ force: "yes" }, "browser-1"), 422);
  await refused(box.stop({ force: true, runs: ["../x"] }, "browser-1"), 422);
  await refused(box.stop({ force: true, locks: [17] }, "browser-1"), 422);
  await refused(box.stop({ name: "voxelborne-box" }, "browser-1"), 422);
  assert.deepEqual(changes(fake), [], "nothing stopped by a refused request");
});

test("point 9b: every one-off of the project that runs counts, as box:down counts them", async () => {
  const oneoff = { ...othersRun({ seed: "dash-run" }), Labels: { ...othersRun().Labels, "com.docker.compose.service": "dashboard" } };
  const fake = new FakeBox([boxContainer(), dashboardContainer(), oneoff]);
  const { box } = control(fake);
  const id = `c-${fakeId("dash-run").slice(0, 12)}`;
  assert.deepEqual((await box.view()).runs.map((r) => [r.id, r.what]), [[id, "a one-off of the box's dashboard service"]]);
  await refused(box.stop({}, "browser-1"), 409, new RegExp(`1 run is in the box \\(${id}\\)`));
});

test("Stop forced with the runs and the locks named: each run stopped as Ctrl-C does, then compose down", async () => {
  const fake = new FakeBox([boxContainer(), dashboardContainer()]);
  const { box, lines } = control(fake, { runs: [RUN], locks: [{ server: 3, job: "eval z1" }] });
  const accepted = await box.stop({ force: true, runs: ["c-0123456789ab"], locks: [3] }, "browser-1");
  assert.match(accepted.message, /first its 1 run/);
  await box.idle();
  assert.deepEqual(changes(fake), [["stop", RUN.container as string], ["compose", "-p", "voxelborne-box", "-f", FILE, "down"]]);
  assert.equal((await box.view()).state, "down");
  assert.deepEqual(lines.at(-1), { by: "browser-1", action: "box-ended", outcome: "ok", status: 200 });
});

test("point 9c: a run that came into the box while its runs were being stopped: no compose down, said", async () => {
  const fake = new FakeBox([boxContainer(), dashboardContainer()]);
  const { box, state } = control(fake, { runs: [RUN] });
  const newcomer: BoxRunView = { ...RUN, id: "c-aaaaaaaaaaaa", container: "voxelborne-box-agent-run-aaaaaaaaaaaa" };
  fake.beforeStop = () => {
    state.runs = [newcomer];
  };
  await box.stop({ force: true, runs: ["c-0123456789ab"] }, "browser-1");
  await box.idle();
  assert.deepEqual(changes(fake), [["stop", RUN.container as string]], "no compose down");
  const view = await box.view();
  assert.equal(view.last?.ok, false);
  assert.match(view.last?.message ?? "", /the box was not stopped: c-aaaaaaaaaaaa came in it meanwhile; /);
});

test("Stop: a start under way is never cut, forced or not; a box that is not there is no stop", async () => {
  const fake = new FakeBox([boxContainer(), dashboardContainer()]);
  const starting: BoxRunView = { id: "0123456789ab", container: null, state: "starting", ours: true, what: "agent Ada", server: 1 };
  const { box } = control(fake, { runs: [starting] });
  await refused(box.stop({ force: true, runs: ["0123456789ab"] }, "browser-1"), 409, /cancel it on Running first/);
  const none = control(new FakeBox([poolContainer(1)]));
  await refused(none.box.stop({}, "browser-1"), 409, /not up/);
  assert.equal((await none.box.view()).busy, null);
});

test("while it stops, the box says so (Runs starts nothing in it); one action at a time", async () => {
  const fake = new FakeBox([boxContainer(), dashboardContainer()]);
  let release: () => void = () => undefined;
  fake.hold = new Promise<void>((r) => (release = r));
  const { box } = control(fake);
  await box.stop({}, "browser-1");
  assert.equal(box.stopping(), true);
  await refused(box.start("browser-1"), 409, /stopping already/);
  release();
  await box.idle();
  assert.equal(box.stopping(), false);
});

test("npm run hub's step: down, started as the page does, by this PC; up, left as it is", async () => {
  const fake = new FakeBox([poolContainer(1)]);
  const { box, lines } = control(fake);
  const said: string[] = [];
  const hub: ActivityInput[] = [];
  await bringBoxUp(box, (l) => hub.push(l), (l) => said.push(l));
  assert.deepEqual(changes(fake), [["compose", "-p", "voxelborne-box", "-f", FILE, ...boxUpWords(false)]]);
  assert.deepEqual(hub, [{ by: "this PC", action: "box-start", outcome: "ok", status: 202 }]);
  assert.deepEqual(lines, [{ by: "this PC", action: "box-ended", outcome: "ok", status: 200 }]);
  assert.match(said.at(-1) ?? "", /the box and its dashboard are up/);
  await bringBoxUp(box, (l) => hub.push(l), (l) => said.push(l));
  assert.equal(changes(fake).length, 1, "nothing more when it is up");
  assert.match(said.at(-1) ?? "", /are up \(http:\/\/127\.0\.0\.1:8770\)/);
});

test("the log: compose logs of the box and its dashboard, bounded, the secrets hidden", async () => {
  const fake = new FakeBox([boxContainer(), dashboardContainer()]);
  fake.composeLog = ["dashboard-1  | listening on 8770", `box-1  | key ${SECRET}`, "", "\u001b[32mgreen\u001b[0m"];
  const { box } = control(fake);
  const logs = await box.logs(3);
  assert.deepEqual(logs.lines, ["dashboard-1  | listening on 8770", "box-1  | key [hidden]", "green"]);
  assert.deepEqual(fake.calls.at(-1)?.args.slice(5), ["logs", "--no-color", "--tail", "3", "box", "dashboard"]);
});

test("the owner's answer 3: a box another checkout started is not stopped from here; refused, naming it, nothing stopped", async () => {
  const fake = new FakeBox([mine(boxContainer(), "voxelborne-box:main", "C:\main"), mine(dashboardContainer(), "voxelborne-box:main", "C:\main")]);
  const { box } = control(fake);
  await refused(box.stop({}, "browser-1"), 409, /started from another checkout \(C:\main\): it is stopped there \(npm run box:down in that checkout/);
  await refused(box.stop({ force: true, runs: [], locks: [] }, "browser-1"), 409, /another checkout/);
  assert.deepEqual(changes(fake), []);
  assert.equal((await box.view()).busy, null);
});
