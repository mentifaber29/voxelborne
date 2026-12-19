// Stage 5 over HTTP (http.ts) with the real runs on a recorded Docker, the real presets and the real
// activity in a directory of the test's own: every new route under a paired browser's key, reads too; a
// write is JSON of bounded size with only its own keys, none repeated; and every action asked for is a
// line of the activity by the time its answer arrives, the refused and failed ones too, holding only
// values the supervisor made or checked: never a goal's text, a key, or a name a request sent unchecked.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { ACTIVITY_FILE_NAME, Activity, MAX_LINES, SHOWN_LINES, checkLine } from "./activity";
import { newToken, secretValues } from "./config";
import { FakeBox, boxContainer, dashboardContainer, poolContainer } from "./fakeBox";
import { startSupervisorServer, type RunningSupervisorServer, type SupervisorApi } from "./http";
import { Pairing } from "./pairing";
import { Presets } from "./presets";
import { PresetStarts, presetsApi } from "./presetStart";
import { evalCatalog } from "./evalCatalog";
import { knownProviders } from "./runDescription";
import { Runs } from "./runs";
import { Refusal } from "./supervisor";
import type { ActivityLine, PoolView, ServerSettings } from "./types";

const TOKEN = newToken();
const KEY_VALUE = "sk-openai-0123456789";
const SECRETS = secretValues({ OPENAI_API_KEY: KEY_VALUE, RCON_PASSWORD: "rcon-secret-4711" }, TOKEN);
const SETTINGS: ServerSettings = { type: "FABRIC", replay: false, seed: "42", difficulty: "easy" };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-supervisor-activity-"));

const pool: SupervisorApi = {
  state: async (): Promise<PoolView> => ({ servers: [], docker: { memoryBytes: 0, fits: 9, serverBytes: 0, running: 0 }, mods: { base: [], replay: [] }, defaults: SETTINGS, settingsFile: "x", problems: [], at: "x" }),
  saveSettings: (n, raw) => {
    if (typeof raw !== "object" || raw === null || Object.keys(raw).length !== 4) throw new Refusal(422, "the settings must be an object with type, replay, seed and difficulty");
    return { n, wanted: raw as ServerSettings };
  },
  start: async (n) => ({ n, action: "start", message: "starting" }),
  stop: async (n, force) => {
    if (!force) throw new Refusal(409, `server ${n}: not stopped, in use by eval z1 (force stops it anyway)`);
    return { n, action: "stop", message: "stopping" };
  },
  apply: async () => {
    throw new Error("docker compose failed: no such service");
  },
  logs: async () => {
    throw new Refusal(404, "no log");
  }
};

const box = new FakeBox([boxContainer(), dashboardContainer(), poolContainer(2)]);
let ids = 0;
const runs = new Runs({
  docker: box.run,
  checkout: "C:/checkout",
  composeFile: "C:/checkout/compose.agent.yaml",
  supervisorId: "5e0000000001",
  composeEnv: () => ({}),
  context: () => ({ providers: knownProviders({ OPENAI_API_KEY: KEY_VALUE }, null), maxPlayers: 8, baseUrlSet: false, providersFile: null }),
  secrets: SECRETS,
  lock: () => ({ state: "free" }),
  server: async () => ({ up: true }),
  envFileExists: () => true,
  // The eval code as the catalogue read it: this checkout's (the box's checkout here is a name only).
  codeVersion: () => evalCatalog().version,
  newId: () => (++ids).toString(16).padStart(12, "c"),
  gate: (o) => new Promise((resolve) => o.signal.addEventListener("abort", () => resolve({ open: false, why: "cancelled", waitedMs: 0 }), { once: true }))
});
const activity = new Activity({ dir });
const presets = new Presets({ dir, check: (raw) => runs.describe(raw), what: (d) => runs.whatLine(d) });
const starts = new PresetStarts({ presets, supervisor: pool, runs, record: (l) => activity.record(l) });
const pairing = new Pairing({ dir });
let server: RunningSupervisorServer;
let KEY = "";
let LABEL = "";

before(async () => {
  server = await startSupervisorServer({ supervisor: pool, runs, presets: presetsApi(presets, starts), activity, pairing, token: TOKEN, port: 0, secrets: SECRETS });
});
after(async () => {
  await runs.close();
  await server.close();
});

function call(method: string, pathname: string, o: { body?: string; key?: string | null; token?: string; headers?: Record<string, string>; prefix?: string } = {}): Promise<{ status: number; text: string; json: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const key = o.key === undefined ? KEY : o.key;
    const headers: Record<string, string> = { ...(key ? { "x-supervisor-key": key } : {}), ...(o.token ? { authorization: `Bearer ${o.token}` } : {}), ...(o.body !== undefined ? { "content-type": "application/json" } : {}), ...o.headers };
    const req = http.request({ host: "127.0.0.1", port: server.port, method, path: `${o.prefix ?? "/control/supervisor"}${pathname}`, headers }, (res) => {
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
        resolve({ status: res.statusCode ?? 0, text, json });
      });
    });
    req.on("error", reject);
    if (o.body !== undefined) req.write(o.body);
    req.end();
  });
}

/** The activity file's lines, read at once when an answer arrives (nothing is written after it). */
const fileLines = (): ActivityLine[] =>
  fs
    .readFileSync(path.join(dir, ACTIVITY_FILE_NAME), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as ActivityLine);
const lastLine = (): ActivityLine => fileLines().at(-1) as ActivityLine;

test("pairing is a line; the new routes need the key, reads too, and without it nothing is read, done or recorded", async () => {
  const outcome = await call("POST", "/pair", { key: null, body: JSON.stringify({ code: pairing.newCode().code }) });
  assert.equal(outcome.status, 200);
  KEY = String(outcome.json.key);
  LABEL = String(outcome.json.label);
  assert.deepEqual(lastLine(), { ...lastLine(), by: LABEL, action: "browser-pair", browser: LABEL, outcome: "ok", status: 200 });
  const wrongTry = await call("POST", "/pair", { key: null, body: JSON.stringify({ code: "WRONG-CODE" }) });
  assert.equal(wrongTry.status, 403);
  assert.equal(lastLine().action, "browser-pair", "a failed try is no line");
  const count = fileLines().length;
  const calls = box.calls.length;
  for (const [method, route, body] of [
    ["GET", "/presets"],
    ["GET", "/activity"],
    ["GET", "/presets/00000001/plan"],
    ["POST", "/presets", JSON.stringify({ name: "x", run: { server: 2, bots: ["A"] } })],
    ["POST", "/presets/00000001/rename", JSON.stringify({ name: "y" })],
    ["POST", "/presets/00000001/delete", "{}"],
    ["POST", "/presets/00000001/start", "{}"],
    ["POST", "/presets/starts/00000001/cancel", "{}"]
  ] as const) {
    for (const key of [null, "0".repeat(64), TOKEN]) {
      const answer = await call(method, route, { key, body });
      assert.equal(answer.status, 401, `${method} ${route}`);
      assert.equal(answer.json.pair, true);
    }
    const admin = await call(method, route, { key: null, token: TOKEN, body });
    assert.equal(admin.status, 401, "the admin token is no key");
  }
  assert.equal(fileLines().length, count, "nothing recorded without a key");
  assert.equal(box.calls.length, calls, "Docker is not asked");
  assert.ok(!fs.existsSync(path.join(dir, "presets.json")), "nothing saved");
});

test("every action is a line by the time its answer arrives, the refused and failed ones too", async () => {
  const expect = async (method: string, route: string, body: unknown, status: number, line: Partial<ActivityLine>): Promise<Record<string, unknown>> => {
    const answer = await call(method, route, { body: JSON.stringify(body) });
    assert.equal(answer.status, status, `${method} ${route}: ${answer.text}`);
    const last = lastLine();
    for (const [k, v] of Object.entries(line)) assert.deepEqual(last[k as keyof ActivityLine], v, `${method} ${route}: ${k}`);
    assert.equal(last.by, LABEL);
    assert.equal(last.outcome, status >= 500 ? "failed" : status >= 400 ? "refused" : "ok");
    assert.equal(last.status, status);
    return answer.json;
  };
  await expect("POST", "/servers/3/start", {}, 202, { action: "server-start", server: 3 });
  await expect("POST", "/servers/3/stop", {}, 409, { action: "server-stop", server: 3, forced: false });
  await expect("POST", "/servers/3/stop", { force: true }, 202, { action: "server-stop", server: 3, forced: true });
  await expect("POST", "/servers/3/apply", { force: true }, 500, { action: "server-apply", server: 3, forced: true });
  await expect("PUT", "/servers/4/settings", SETTINGS, 200, { action: "server-settings", server: 4 });
  await expect("PUT", "/servers/4/settings", { type: "FABRIC" }, 422, { action: "server-settings", server: 4 });
  // A run's start: ok, refused by its check (the kind and the server only when they pass a closed check).
  const goal = `my secret plan ${KEY_VALUE} "; rm -rf /`;
  const started = await expect("POST", "/runs", { server: 2, bots: ["Alex"], goal, buildImage: false }, 202, { action: "run-start", kind: "agent", server: 2, run: "ccccccccccc1" });
  await runs.idle();
  await expect("POST", "/runs", { kind: "eval", server: 2, scenario: "no-such-thing" }, 422, { action: "run-start", kind: "eval", server: 2, run: null });
  await expect("POST", "/runs", { kind: "eval; rm", server: "2; x", scenario: "z" }, 422, { action: "run-start", kind: null, server: null });
  await expect("POST", `/runs/${String(started.id)}/stop`, {}, 202, { action: "run-stop", run: "ccccccccccc1", forced: false });
  await runs.idle();
  await expect("POST", `/runs/${String(started.id)}/remove`, {}, 200, { action: "run-remove", run: "ccccccccccc1" });
  // An eval's start waits at the gate (this test's gate never opens): cancelled, then a cancel too many.
  const gated = await expect("POST", "/runs", { kind: "eval", server: 2, scenario: "t0-collect-log", evalAgent: "idle" }, 202, { action: "run-start", kind: "eval" });
  await expect("POST", `/runs/${String(gated.id)}/cancel`, {}, 200, { action: "run-cancel", run: String(gated.id) });
  await expect("POST", `/runs/${String(gated.id)}/cancel`, {}, 409, { action: "run-cancel", run: String(gated.id) });
  await runs.idle();
  await expect("POST", "/runs/locks/5/clear", {}, 409, { action: "lock-clear", server: 5 });
  // Presets.
  const saved = await expect("POST", "/presets", { name: "z1 long", run: { kind: "eval", server: 2, scenario: "z1-dragon-from-nothing", chat: "on", gate: false }, server: SETTINGS }, 200, { action: "preset-save", preset: "z1 long" });
  await expect("POST", "/presets", { name: "z1 long", run: { server: 2, bots: ["A"] } }, 409, { action: "preset-save", preset: null });
  await expect("POST", "/presets", { name: "../evil", run: { server: 2, bots: ["A"] } }, 422, { action: "preset-save", preset: null });
  await expect("POST", `/presets/${String(saved.id)}/rename`, { name: "z1 nightly" }, 200, { action: "preset-rename", preset: "z1 nightly" });
  await expect("POST", "/presets/0000ffff/delete", {}, 404, { action: "preset-delete", preset: null });
  // Review 1: a start carries the reviewed plan's digest; review 3: a refused preset action names the id it was asked for.
  await expect("POST", `/presets/${String(saved.id)}/start`, {}, 422, { action: "preset-start", preset: null, presetId: String(saved.id) });
  const plan = await call("GET", `/presets/${String(saved.id)}/plan`);
  await expect("POST", `/presets/${String(saved.id)}/start`, { plan: plan.json.digest }, 409, { action: "preset-start", preset: null, presetId: String(saved.id) });
  await expect("POST", "/presets/starts/0000ffff/cancel", {}, 409, { action: "preset-cancel", preset: null });
  await expect("POST", `/presets/${String(saved.id)}/delete`, {}, 200, { action: "preset-delete", preset: "z1 nightly" });
  // Forgetting from this PC, and a browser unpairing itself, are lines too.
  const forgot = await call("POST", "/forget", { prefix: "/admin", key: null, token: TOKEN, body: JSON.stringify({ which: "browser-999" }) });
  assert.equal(forgot.status, 200);
  assert.deepEqual([lastLine().by, lastLine().action, lastLine().browser], ["this PC", "browser-forget", "browser-999"]);
  // Nothing of a request's free text, no key, in the file or in the activity's answer.
  const text = fs.readFileSync(path.join(dir, ACTIVITY_FILE_NAME), "utf8");
  for (const never of ["secret plan", KEY_VALUE, "rm -rf", "../evil", "no-such-thing", "eval; rm", "rcon-secret"]) assert.ok(!text.includes(never), never);
  const view = await call("GET", "/activity");
  assert.equal(view.status, 200);
  assert.ok(!view.text.includes("secret plan"));
  const lines = view.json.lines as ActivityLine[];
  assert.equal(lines[0].action, "browser-forget", "newest first");
  for (const line of lines) assert.deepEqual(checkLine(line), line, "every line is one the check takes");
  assert.equal((await call("GET", "/activity?limit=99999")).status, 400, "no query");
});

test("a write is JSON of at most 16 KiB with only its own keys, none repeated; a preset is named by its id", async () => {
  const big = await call("POST", "/presets", { body: JSON.stringify({ name: "x", run: { server: 2, bots: ["A"], goal: "g".repeat(17000) } }) });
  assert.equal(big.status, 413);
  assert.equal(lastLine().action, "preset-save");
  assert.equal(lastLine().status, 413);
  const form = await call("POST", "/presets", { body: "name=x", headers: { "content-type": "application/x-www-form-urlencoded" } });
  assert.equal(form.status, 415);
  const guessed = await call("POST", "/presets", { body: JSON.stringify({ name: "x", run: { server: 2, bots: ["A"] }, OPENAI_API_KEY: KEY_VALUE }) });
  assert.equal(guessed.status, 422);
  assert.ok(!guessed.text.includes("OPENAI_API_KEY") && !guessed.text.includes(KEY_VALUE), "a guessed key's name or value never comes back");
  for (const route of ["/presets/z1%20long/plan", "/presets/..%2F..%2Fx/delete", "/presets/0000000g/start", "/presets/00000001", "/presets/starts/x/cancel"]) {
    assert.equal((await call(route.endsWith("plan") ? "GET" : "POST", route, { body: route.endsWith("plan") ? undefined : "{}" })).status, 404, route);
  }
  assert.equal((await call("POST", "/presets/00000001/delete", { body: JSON.stringify({ force: true }) })).status, 422, "{} only");
  assert.equal((await call("POST", "/presets/00000001/start", { body: JSON.stringify({ force: true }) })).status, 422, "a preset's start takes no force");
  const origin = await call("GET", "/presets", { headers: { origin: "http://evil.example" } });
  assert.equal(origin.status, 403);
});

test("the activity is bounded: the oldest lines dropped, the newest shown first; a line that does not check is never written", () => {
  const own = new Activity({ dir: fs.mkdtempSync(path.join(os.tmpdir(), "mc-activity-bound-")) });
  for (let i = 0; i < MAX_LINES + 400; i++) own.record({ by: "browser-1", action: "server-start", server: (i % 9) + 1, outcome: "ok", status: 202 });
  const kept = fs.readFileSync(own.file, "utf8").split("\n").filter(Boolean);
  assert.ok(kept.length <= MAX_LINES + 200, `${kept.length} lines kept`);
  const view = own.view();
  assert.equal(view.lines.length, SHOWN_LINES);
  assert.equal(view.lines[0].server, ((MAX_LINES + 399) % 9) + 1, "the newest first");
  const warned: string[] = [];
  const strict = new Activity({ dir: own.file.replace(/activity\.jsonl$/, ""), warn: (l) => warned.push(l) });
  const before = fs.readFileSync(own.file, "utf8");
  for (const bad of [{ preset: "x\ny" }, { preset: `goal ${KEY_VALUE}`.slice(0, 40) + "!" }, { run: "../x" }, { browser: "browser-1; x" }, { server: 17 }, { by: "someone" }, { status: 99 }]) {
    assert.equal(strict.record({ by: "browser-1", action: "preset-save", outcome: "ok", status: 200, ...bad } as never), null);
  }
  assert.equal(fs.readFileSync(own.file, "utf8"), before, "nothing written");
  assert.equal(warned.length, 7);
});
