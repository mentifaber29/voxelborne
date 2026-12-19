// ctl6 (the owner's word of 2026-12-15): an agent launched from the Control page with Build tools not off gets what
// `npm run up` gives its agent: the build services started before its container and their addresses in its
// environment. Before, the form sent BRAIN_BUILD alone, and the owner's agent said at its start "design service none
// (PIPELINE_V1_URL is not set ...), planner none". Here with a fake Docker and a recorded look at the services: the
// order of the start, the variables the container gets, each refusal in words, the box's ports, one port for the
// world API.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { LockStatus } from "../server/lock";
import type { ActivityInput } from "./activity";
import { secretValues } from "./config";
import { FakeBox, composeCommand } from "./fakeBox";
import { evalCatalog } from "./evalCatalog";
import { knownProviders, type RunContext } from "./runDescription";
import { Runs, type RunsOptions } from "./runs";
import { Refusal } from "./supervisor";

const KEY = "sk-openai-0123456789";
const CTX: RunContext = { providers: knownProviders({ OPENAI_API_KEY: KEY }, null), maxPlayers: 8, baseUrlSet: false, providersFile: null };
/** A box as compose starts it: the pool's ports, the build services' out, the dashboard and the world API in. */
const READY = "2026-12-14T23:10:48.153Z\nout 25565 25575 8768 8766\nin 8770 18770\n";

interface Made {
  runs: Runs;
  box: FakeBox;
  /** What happened, in order: the look at the services and Docker's changes. */
  order: string[];
  said: string[];
  lines: ActivityInput[];
  services: { problem: string | null; fails: Refusal | null; hold: Promise<void> | null };
}

function make(o: { box?: FakeBox; context?: RunContext; noServices?: boolean } = {}): Made {
  const box = o.box ?? new FakeBox();
  box.readyFile ??= READY;
  let ids = 0;
  const m: Made = { runs: null as unknown as Runs, box, order: [], said: [], lines: [], services: { problem: null, fails: null, hold: null } };
  const docker: RunsOptions["docker"] = async (args, options) => {
    if (args[0] === "compose" && composeCommand(args) === "run") m.order.push("container");
    return box.run(args, options);
  };
  const options: RunsOptions = {
    docker,
    checkout: "C:/checkout",
    composeFile: "C:/checkout/compose.agent.yaml",
    supervisorId: "5e0000000001",
    image: "voxelborne-box:0123456789",
    composeEnv: () => ({ BOX_IMAGE: "voxelborne-box:0123456789", PATH: "x" }),
    context: () => o.context ?? CTX,
    secrets: secretValues({ OPENAI_API_KEY: KEY }, "a".repeat(64)),
    lock: (): LockStatus => ({ state: "free" }),
    server: async () => ({ up: true }),
    envFileExists: () => true,
    codeVersion: () => evalCatalog().version,
    now: () => new Date("2026-12-15T10:00:00.000Z"),
    newId: () => (++ids).toString(16).padStart(12, "a"),
    // An eval's start sets the difficulty first: recorded here, never a real lock or RCON.
    setDifficulty: async (_n, d) => {
      m.order.push(`difficulty ${d}`);
      return "Set the difficulty to Easy";
    },
    ...(o.noServices
      ? {}
      : {
          buildServices: {
            problem: async () => m.services.problem,
            ensure: async (by, so) => {
              m.order.push(`services by ${by}`);
              so.say("started /v1 service; waiting until it answers on 127.0.0.1:8766 (a minute or two the first time)");
              m.said.push((await m.runs.list()).runs[0]?.phase ?? "");
              if (m.services.hold) await m.services.hold;
              if (so.signal.aborted) throw new Refusal(409, "cancelled while /v1 service was starting");
              if (m.services.fails) throw m.services.fails;
            }
          }
        })
  };
  m.runs = new Runs(options);
  m.runs.recordTo((line) => m.lines.push(line));
  return m;
}

/** The variables of the container Docker was asked for, as NAME=value. */
function containerEnv(box: FakeBox, nth = 0): string[] {
  const run = box.changes().filter((a) => a[0] === "compose" && composeCommand(a) === "run")[nth];
  assert.ok(run, "a container was started");
  const out: string[] = [];
  for (let i = 0; i < run.length; i++) if (run[i] === "-e") out.push(run[i + 1]);
  return out;
}
const services = (env: string[]): string[] => env.filter((line) => /^(PIPELINE_|AGENT_WORLD_API_PORT=)/.test(line));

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

test("ctl6: Build tools on: the services are looked at before the container, and the container gets their addresses", async () => {
  for (const build of ["on", "auto"]) {
    const m = make();
    await m.runs.start({ server: 1, bots: ["Toby"], build, buildImage: false }, "browser-1");
    await m.runs.idle();
    assert.deepEqual(m.order, ["services by browser-1", "container"], build);
    assert.deepEqual(services(containerEnv(m.box)), ["PIPELINE_V1_URL=http://127.0.0.1:8766", "PIPELINE_PLANNER_URL=http://127.0.0.1:8768", "AGENT_WORLD_API_PORT=18770"], build);
    assert.ok(containerEnv(m.box).includes(`BRAIN_BUILD=${build}`));
    // The page reads what the start waits for while the services start.
    assert.deepEqual(m.said, ["started /v1 service; waiting until it answers on 127.0.0.1:8766 (a minute or two the first time)"]);
    const step = m.lines.filter((l) => l.action === "run-services");
    assert.deepEqual(step.map((l) => [l.by, l.outcome, l.server]), [["browser-1", "ok", 1]]);
    assert.equal((await m.runs.list()).runs[0].state, "running");
  }
});

test("ctl6: Build tools off, an eval and an arena run are as before: nothing looked at, nothing given", async () => {
  for (const raw of [{ server: 1, bots: ["Toby"], buildImage: false }, { server: 1, bots: ["Toby"], build: "off", buildImage: false }, { kind: "eval", server: 1, scenario: "t1-wooden-pickaxe", gate: false, buildImage: false }]) {
    const m = make();
    m.services.problem = "the admin mode runs";
    await m.runs.start(raw, "browser-1");
    await m.runs.idle();
    assert.deepEqual(m.order.filter((line) => !line.startsWith("difficulty")), ["container"], JSON.stringify(raw));
    assert.deepEqual(services(containerEnv(m.box)), []);
    assert.ok(!m.box.calls.some((c) => c.args[0] === "exec"), "the box's ports are not asked for");
    assert.deepEqual(m.lines.filter((l) => l.action === "run-services"), []);
  }
});

test("ctl6: the review shows the addresses among the variables and the services among the steps", () => {
  const m = make();
  const on = m.runs.preview({ server: 1, bots: ["Toby"], build: "on" });
  assert.deepEqual(services(on.env.map((e) => `${e.name}=${e.value}`)), ["PIPELINE_V1_URL=http://127.0.0.1:8766", "PIPELINE_PLANNER_URL=http://127.0.0.1:8768", "AGENT_WORLD_API_PORT=18770"]);
  assert.equal(on.before.filter((line) => /Start the build services on this PC unless they answer already/.test(line)).length, 1);
  assert.match(on.boxCommand ?? "", /-e 'PIPELINE_V1_URL=http:\/\/127\.0\.0\.1:8766' -e 'PIPELINE_PLANNER_URL=http:\/\/127\.0\.0\.1:8768' -e 'AGENT_WORLD_API_PORT=18770'/);
  const off = m.runs.preview({ server: 1, bots: ["Toby"] });
  assert.deepEqual(services(off.env.map((e) => `${e.name}=${e.value}`)), []);
  assert.deepEqual(off.before.filter((line) => /build services/.test(line)), []);
  // BOX_WORLD_API_PORT moved the port the box publishes: the run is told that one.
  const moved = make({ context: { ...CTX, worldApiPort: 18771 } });
  assert.ok(moved.runs.preview({ server: 1, bots: ["Toby"], build: "on" }).env.some((e) => e.name === "AGENT_WORLD_API_PORT" && e.value === "18771"));
});

test("ctl6: what stands in the way of the services refuses the launch before anything is started", async () => {
  const m = make();
  m.services.problem = "no Python for the build pipeline at C:/checkout/pipeline/.venv/Scripts/python.exe: run Set up the build pipeline (npm run pipeline:setup) first";
  await refused(m.runs.start({ server: 1, bots: ["Toby"], build: "on", buildImage: false }, "browser-1"), /Build tools are on, so this launch starts the build services, and they cannot be made ready: no Python for the build pipeline .* \(or launch with Build tools off\)/);
  assert.deepEqual(m.order, []);
  assert.deepEqual(m.box.changes(), []);
  assert.deepEqual((await m.runs.list()).runs, [], "no run was taken");
});

test("ctl6: a service that does not come up fails the start in its words; no container is made", async () => {
  const m = make();
  m.services.fails = new Refusal(409, "/v1 service ended before it answered on 127.0.0.1:8766 (exit 1): its output is on its card under Services");
  await m.runs.start({ server: 1, bots: ["Toby"], build: "on", buildImage: false }, "browser-1");
  await m.runs.idle();
  assert.deepEqual(m.order, ["services by browser-1"]);
  assert.deepEqual(m.box.changes(), []);
  const view = (await m.runs.list()).runs[0];
  assert.equal(view.state, "failed");
  assert.match(view.ended ?? "", /\/v1 service ended before it answered on 127\.0\.0\.1:8766 \(exit 1\)/);
  assert.deepEqual(m.lines.filter((l) => l.action === "run-services").map((l) => l.outcome), ["refused"]);
});

test("ctl6: a start cancelled while the services start makes no container", async () => {
  const m = make();
  let release = (): void => undefined;
  m.services.hold = new Promise((resolve) => (release = resolve));
  await m.runs.start({ server: 1, bots: ["Toby"], build: "on", buildImage: false }, "browser-1");
  for (let i = 0; i < 100 && m.order.length === 0; i++) await new Promise((r) => setTimeout(r, 2));
  assert.match(m.runs.cancel("aaaaaaaaaaa1").message, /is cancelled: no container is made/);
  release();
  await m.runs.idle();
  assert.deepEqual(m.order, ["services by browser-1"]);
  assert.deepEqual(m.box.changes(), []);
  assert.equal((await m.runs.list()).runs[0].state, "failed");
});

test("ctl6: a box that passes the services' ports on not, or the world API's port in not, is refused in words", async () => {
  const noOut = make();
  noOut.box.readyFile = "2026-12-08T10:00:00.000Z\nout 25565 25575\nin 8770 18770\n";
  await noOut.runs.start({ server: 1, bots: ["Toby"], build: "on", buildImage: false }, "browser-1");
  await noOut.runs.idle();
  const first = (await noOut.runs.list()).runs[0];
  assert.equal(first.state, "failed");
  assert.match(first.ended ?? "", /the box does not pass on port 8766 and 8768 to this PC \(the build services'\): it was started with other ports .* stop the box and start it again from its card, then launch again; or launch with Build tools off/);
  assert.deepEqual(noOut.order, [], "no service is started for a box that cannot reach it");
  assert.deepEqual(noOut.box.changes(), []);

  const noIn = make();
  noIn.box.readyFile = "2026-12-08T10:00:00.000Z\nout 25565 25575 8768 8766\nin 8770\n";
  await noIn.runs.start({ server: 1, bots: ["Toby"], build: "on", buildImage: false }, "browser-1");
  await noIn.runs.idle();
  assert.match((await noIn.runs.list()).runs[0].ended ?? "", /the box does not pass on port 18770 into the box \(the agent's world API, which the planner reads\)/);

  // Only the planner's port is missing (BOX_OUT_PORTS=8766 in .env).
  const one = make();
  one.box.readyFile = "x\nout 25565 8766\nin 8770 18770\n";
  await one.runs.start({ server: 1, bots: ["Toby"], build: "on", buildImage: false }, "browser-1");
  await one.runs.idle();
  assert.match((await one.runs.list()).runs[0].ended ?? "", /does not pass on port 8768 to this PC/);

  // A box that cannot be read (an older image, no file) is not refused: the run starts.
  const unread = make();
  unread.box.readyFile = "";
  await unread.runs.start({ server: 1, bots: ["Toby"], build: "on", buildImage: false }, "browser-1");
  await unread.runs.idle();
  assert.deepEqual(unread.order, ["services by browser-1", "container"]);
});

test("ctl6: the box has one port for the world API: a second run that builds gets the addresses and no port", async () => {
  const m = make();
  await m.runs.start({ server: 1, bots: ["Toby"], build: "on", buildImage: false }, "browser-1");
  await m.runs.idle();
  await m.runs.start({ server: 3, bots: ["Leo"], build: "on", buildImage: false }, "browser-1");
  await m.runs.idle();
  assert.deepEqual(services(containerEnv(m.box, 0)), ["PIPELINE_V1_URL=http://127.0.0.1:8766", "PIPELINE_PLANNER_URL=http://127.0.0.1:8768", "AGENT_WORLD_API_PORT=18770"]);
  assert.deepEqual(services(containerEnv(m.box, 1)), ["PIPELINE_V1_URL=http://127.0.0.1:8766", "PIPELINE_PLANNER_URL=http://127.0.0.1:8768", "AGENT_WORLD_API_PORT="], "set and empty: .env's value does not fill it in");
  // Once the first has ended, the port is free for the next.
  await m.runs.stop("aaaaaaaaaaa1", false);
  await m.runs.start({ server: 1, bots: ["Ada"], build: "on", buildImage: false }, "browser-1");
  await m.runs.idle();
  assert.ok(containerEnv(m.box, 2).includes("AGENT_WORLD_API_PORT=18770"));
});

test("ctl6: a supervisor with no programs gives the addresses and starts nothing", async () => {
  const m = make({ noServices: true });
  await m.runs.start({ server: 1, bots: ["Toby"], build: "on", buildImage: false }, "browser-1");
  await m.runs.idle();
  assert.deepEqual(m.order, ["container"]);
  assert.ok(containerEnv(m.box).includes("PIPELINE_V1_URL=http://127.0.0.1:8766"));
});
