// Stage 7's routes over HTTP (http.ts): the box, the programs and maintenance need a paired browser's key,
// reads too; a program is named by its id of a closed set; a write is JSON with no query; each write is an
// activity line by the time its answer arrives, the refused ones too, with the program it names. What the
// supervisor does with the values is boxControl.ts's and programs.ts's (their own tests). Also: the
// statistics' backfill outcome, npm run hub's one argument, and Runs' word for a box that is down or stopping.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { ACTIVITY_FILE_NAME, Activity } from "./activity";
import { hubArgument, newToken, secretValues } from "./config";
import { startSupervisorServer, type BoxApi, type ProgramsApi, type RunningSupervisorServer, type SupervisorApi } from "./http";
import { backfillOutcome, maintenanceView } from "./maintenance";
import { Pairing } from "./pairing";
import { checkArgs, type Programs } from "./programs";
import { Refusal } from "./supervisor";
import type { ActivityLine, PoolView, ProgramId, ServerSettings } from "./types";

const TOKEN = newToken();
const SECRETS = secretValues({ RCON_PASSWORD: "rcon-secret-4711" }, TOKEN);
const SETTINGS: ServerSettings = { type: "FABRIC", replay: true, seed: "42", difficulty: "easy" };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-supervisor-stage7-"));
const calls: unknown[][] = [];

const pool: SupervisorApi = {
  state: async (): Promise<PoolView> => ({ servers: [], docker: { memoryBytes: 0, fits: 9, serverBytes: 0, running: 0 }, mods: { base: [], replay: [] }, defaults: SETTINGS, settingsFile: "x", problems: [], at: "x" }),
  saveSettings: (n) => ({ n, wanted: SETTINGS }),
  start: async (n) => ({ n, action: "start", message: "starting" }),
  stop: async (n) => ({ n, action: "stop", message: "stopping" }),
  apply: async (n) => ({ n, action: "apply", message: "remade" }),
  logs: async () => {
    throw new Refusal(404, "no log");
  }
};

const box: BoxApi = {
  view: async () => {
    calls.push(["box-view"]);
    return { state: "down", known: true, envFile: true, containers: [], image: { name: "x", present: null, running: null }, startedFrom: null, ownCheckout: null, runs: [], locks: [], busy: null, last: null, dashboardUrl: "http://127.0.0.1:8770", commands: { up: "npm run box:up", down: "npm run box:down" }, problem: null, at: "x" };
  },
  start: async (by) => {
    calls.push(["box-start", by]);
    return { action: "start", accepted: true, message: "starting" };
  },
  stop: async (raw, by) => {
    calls.push(["box-stop", raw, by]);
    if ((raw as { force?: unknown }).force !== true) throw new Refusal(409, "1 run is in the box");
    return { action: "stop", accepted: true, message: "stopping" };
  },
  logs: async (lines) => {
    calls.push(["box-logs", lines]);
    return { lines: ["box-1  | ready"], at: "x" };
  }
};

const programs: ProgramsApi = {
  view: async () => ({ programs: [], models: { design: { provider: "", model: "" }, layout: { provider: "", model: "" } }, up: { command: "npm run up", why: "x" }, servers: [], at: "x" }),
  start: async (id: ProgramId, raw, by) => {
    calls.push(["program-start", id, raw, by]);
    checkArgs(id, raw);
    return { program: id, run: "0a1b2c3d", message: "started" };
  },
  stop: (id) => {
    calls.push(["program-stop", id]);
    throw new Refusal(409, "nothing to stop");
  },
  output: (id, lines) => {
    calls.push(["program-output", id, lines]);
    return { id: "0a1b2c3d", program: id, lines: [], dropped: 0, file: "x", at: "x" };
  },
  maintenance: () => ({ file: null, exists: false, runs: 0, unread: 0, runsDir: "x", backfill: null, outcome: null, problem: null, at: "x" })
};

const activity = new Activity({ dir });
const pairing = new Pairing({ dir });
let server: RunningSupervisorServer;
let bare: RunningSupervisorServer;
let KEY = "";

before(async () => {
  server = await startSupervisorServer({ supervisor: pool, box, programs, activity, pairing, token: TOKEN, port: 0, secrets: SECRETS });
  bare = await startSupervisorServer({ supervisor: pool, activity, pairing, token: TOKEN, port: 0, secrets: SECRETS });
});
after(async () => {
  await server.close();
  await bare.close();
});

function call(method: string, pathname: string, o: { body?: string; key?: string | null; headers?: Record<string, string>; on?: RunningSupervisorServer } = {}): Promise<{ status: number; json: Record<string, unknown>; text: string }> {
  return new Promise((resolve, reject) => {
    const key = o.key === undefined ? KEY : o.key;
    const headers: Record<string, string> = { ...(key ? { "x-supervisor-key": key } : {}), ...(o.body !== undefined ? { "content-type": "application/json" } : {}), ...o.headers };
    const req = http.request({ host: "127.0.0.1", port: (o.on ?? server).port, method, path: `/control/supervisor${pathname}`, headers }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (c: string) => (text += c));
      res.on("end", () => {
        let json: Record<string, unknown> = {};
        try {
          json = JSON.parse(text) as Record<string, unknown>;
        } catch {
          // not JSON
        }
        resolve({ status: res.statusCode ?? 0, json, text });
      });
    });
    req.on("error", reject);
    if (o.body !== undefined) req.write(o.body);
    req.end();
  });
}

const lines = (): ActivityLine[] =>
  fs
    .readFileSync(path.join(dir, ACTIVITY_FILE_NAME), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as ActivityLine);

const ROUTES: Array<[string, string, string?]> = [
  ["GET", "/box"],
  ["GET", "/box/logs?lines=10"],
  ["POST", "/box/start", "{}"],
  ["POST", "/box/stop", "{}"],
  ["GET", "/programs"],
  ["GET", "/maintenance"],
  ["POST", "/programs/test-body/start", JSON.stringify({ server: 1 })],
  ["POST", "/programs/test-body/stop", "{}"],
  ["GET", "/programs/test-body/output?lines=10"]
];

test("every stage 7 route needs a paired browser's key, reads too; without it nothing is done or recorded", async () => {
  const paired = await call("POST", "/pair", { key: null, body: JSON.stringify({ code: pairing.newCode().code }) });
  KEY = String(paired.json.key);
  const n = lines().length;
  for (const [method, route, body] of ROUTES) {
    for (const key of [null, "0".repeat(64), TOKEN]) assert.equal((await call(method, route, { key, body })).status, 401, `${method} ${route}`);
  }
  assert.deepEqual(calls, []);
  assert.equal(lines().length, n);
  // Without the box and the programs given, their routes are none.
  for (const [method, route, body] of ROUTES) assert.equal((await call(method, route, { body, on: bare })).status, 404, `${method} ${route}`);
});

test("a program by its id of the closed set only; methods, bodies and queries refused before anything is asked", async () => {
  for (const id of ["npm", "..%2Ftest-body", "test-body.ts", "TEST-BODY", "cmd.exe"]) assert.equal((await call("POST", `/programs/${id}/start`, { body: "{}" })).status, 404, id);
  assert.equal((await call("POST", "/programs/test-body/run", { body: "{}" })).status, 404);
  assert.equal((await call("POST", "/programs/test-body/start/x", { body: "{}" })).status, 404);
  assert.equal((await call("GET", "/programs/test-body/start")).status, 405);
  assert.equal((await call("POST", "/programs", { body: "{}" })).status, 405);
  assert.equal((await call("GET", "/programs?x=1")).status, 400);
  assert.equal((await call("GET", "/programs/test-body/output?lines=0")).status, 422);
  assert.equal((await call("GET", "/programs/test-body/output?file=x")).status, 400);
  assert.equal((await call("POST", "/programs/test-body/start?x=1", { body: "{}" })).status, 400);
  assert.equal((await call("POST", "/programs/test-body/start", { body: "server=1", headers: { "content-type": "text/plain" } })).status, 415);
  assert.equal((await call("POST", "/programs/test-body/start", { body: "{}", headers: { origin: "http://evil.example" } })).status, 403);
  assert.equal((await call("POST", "/programs/test-body/stop", { body: JSON.stringify({ pid: 4 }) })).status, 422);
  assert.equal((await call("POST", "/box/start", { body: JSON.stringify({ build: false }) })).status, 422);
  assert.equal((await call("GET", "/box/logs?lines=5000")).status, 422);
  assert.equal((await call("GET", "/box?x=1")).status, 400);
  assert.equal((await call("POST", "/box/remove", { body: "{}" })).status, 404);
  assert.equal((await call("GET", "/maintenance/backfill")).status, 404);
  assert.deepEqual(
    calls.filter((c) => c[0] !== "program-start"),
    [],
    "nothing but the program's own check was asked"
  );
});

test("each write is a line with what it names, the refused ones too; the browser's label goes on; a read is no line", async () => {
  calls.length = 0;
  const n = lines().length;
  assert.equal((await call("GET", "/box")).status, 200);
  assert.equal((await call("GET", "/programs")).status, 200);
  assert.equal((await call("GET", "/maintenance")).status, 200);
  const logs = await call("GET", "/box/logs?lines=7");
  assert.equal(logs.status, 200);
  assert.deepEqual(logs.json.lines, ["box-1  | ready"], "the box's own lines are hidden there (boxControl.test.ts)");
  assert.equal(lines().length, n, "reads are no lines");
  assert.equal((await call("POST", "/box/start", { body: "{}" })).status, 202);
  assert.equal((await call("POST", "/box/stop", { body: "{}" })).status, 409);
  assert.equal((await call("POST", "/box/stop", { body: JSON.stringify({ force: true, runs: ["c-0123456789ab"] }) })).status, 202);
  assert.equal((await call("POST", "/programs/test-body/start", { body: JSON.stringify({ server: 4 }) })).status, 202);
  assert.equal((await call("POST", "/programs/test-body/start", { body: JSON.stringify({ server: 4, extra: 1 }) })).status, 422);
  assert.equal((await call("POST", "/programs/admin/start", { body: JSON.stringify({ server: 17 }) })).status, 422);
  assert.equal((await call("POST", "/programs/inference/stop", { body: "{}" })).status, 409);
  const got = lines()
    .slice(n)
    .map((l) => [l.action, l.program, l.server, l.outcome, l.status, l.forced, l.by]);
  assert.deepEqual(got, [
    ["box-start", null, null, "ok", 202, false, "browser-1"],
    ["box-stop", null, null, "refused", 409, false, "browser-1"],
    ["box-stop", null, null, "ok", 202, true, "browser-1"],
    ["program-start", "test-body", 4, "ok", 202, false, "browser-1"],
    ["program-start", "test-body", 4, "refused", 422, false, "browser-1"],
    ["program-start", "admin", null, "refused", 422, false, "browser-1"],
    ["program-stop", "inference", null, "refused", 409, false, "browser-1"]
  ]);
  assert.deepEqual(calls.find((c) => c[0] === "box-start"), ["box-start", "browser-1"]);
  assert.deepEqual(calls.find((c) => c[0] === "box-logs"), ["box-logs", 7]);
  assert.deepEqual(calls.filter((c) => c[0] === "program-start")[0], ["program-start", "test-body", { server: 4 }, "browser-1"]);
});

test("maintenance: the backfill's counts read from its last line; the store counted as the statistics read it", () => {
  assert.deepEqual(backfillOutcome(["3 trace(s) under runs/", "added 2, updated 1, unchanged 0, without a run_start 0, failed 0; the store has 41 run(s)"]), { added: 2, updated: 1, same: 0, skipped: 0, failed: 0, total: 41 });
  assert.equal(backfillOutcome(["  failed  x: oops"]), null);
  const store = path.join(dir, "run-stats.jsonl");
  fs.writeFileSync(store, `${JSON.stringify({ schema: 1, id: "a" })}\n${JSON.stringify({ schema: 1, id: "b" })}\nnot json\n`);
  const fakePrograms = { runView: () => null, output: () => ({ lines: [] }) } as unknown as Programs;
  const view = maintenanceView({ programs: fakePrograms, env: { RUN_STATS_FILE: store }, checkout: "C:/checkout", secrets: () => [] });
  assert.deepEqual([view.file, view.exists, view.runs, view.unread], [path.resolve(store), true, 2, 1]);
  assert.equal(maintenanceView({ programs: fakePrograms, env: { RUN_STATS_FILE: "off" }, checkout: "C:/checkout", secrets: () => [] }).file, null);
});

test("npm run hub: --hub and nothing else", () => {
  assert.equal(hubArgument([]), false);
  assert.equal(hubArgument(["--hub"]), true);
  for (const bad of [["--hub", "--hub"], ["--hub=1"], ["hub"], ["--port", "1"]]) assert.equal(hubArgument(bad), null, bad.join(" "));
});
