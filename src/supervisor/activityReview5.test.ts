// ctl3's review on the activity (activity.ts, http.ts): point 3. Refusals do not push the page's actions
// out (a repeat is one line with a count; past the rate, a browser's refusals are one line); a crash in the
// middle of a line loses neither the next line nor the one before; GET /activity reads further back; a
// preset's lines carry its id, a rename the name before, a replace says so.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { ACTIVITY_FILE_NAME, Activity, PAGE, RATE, checkLine } from "./activity";
import { newToken } from "./config";
import { startSupervisorServer, type RunningSupervisorServer, type SupervisorApi } from "./http";
import { Pairing } from "./pairing";
import { Presets } from "./presets";
import { PresetStarts, presetsApi } from "./presetStart";
import { RunRequestError, checkRun, knownProviders, makeRun, whatOf } from "./runDescription";
import { Refusal } from "./supervisor";
import type { ActivityLine } from "./types";

const tmp = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "mc-activity-review-"));
const OK = { by: "browser-1", action: "server-start", server: 3, outcome: "ok", status: 202 } as const;

test("review 3: a refused request repeated is one line with its count; past the rate a browser's refusals are one line; real actions stay in the first page", () => {
  const a = new Activity({ dir: tmp() });
  a.record({ ...OK });
  a.record({ by: "browser-1", action: "run-start", run: "0123456789ab", kind: "eval", server: 6, outcome: "ok", status: 202 });
  for (let i = 0; i < 150; i++) a.record({ by: "browser-2", action: "preset-cancel", outcome: "refused", status: 409 });
  for (let i = 0; i < 150; i++) a.record({ by: "browser-2", action: i % 2 ? "run-stop" : "run-remove", run: "0123456789ab", outcome: "refused", status: 409 });
  const view = a.view();
  const lines = view.lines;
  assert.ok(lines.length <= RATE + 4, `${lines.length} lines for 302 records: at most the rate, the flood line and the real ones`);
  assert.ok(lines.some((l) => l.action === "run-start" && l.outcome === "ok"), "the real action is shown");
  assert.ok(lines.some((l) => l.action === "server-start"));
  const repeat = lines.find((l) => l.action === "preset-cancel");
  assert.equal(repeat?.count, 150, "150 times, one line");
  const flood = lines.find((l) => l.action === "refused-requests");
  assert.ok(flood && flood.by === "browser-2" && flood.count >= 150 - RATE, `the rest of the refusals in one line (${flood?.count})`);
  assert.equal(fs.readFileSync(a.file, "utf8").split("\n").filter(Boolean).length, lines.length, "the file holds them so too");
});

test("review 3: a line cut off by a crash: a newline first, the next line kept, the fragment read as broken, the line before kept", () => {
  const dir = tmp();
  const first = JSON.stringify({ at: "2026-11-26T00:00:00.000Z", by: "browser-1", action: "server-start", server: 3, run: null, preset: null, browser: null, kind: null, outcome: "ok", status: 202, forced: false, via: null });
  fs.writeFileSync(path.join(dir, ACTIVITY_FILE_NAME), `${first}\n{"at":"2026-11-26T00:00:01.000Z","by":"browser-1","action":"run-st`);
  const a = new Activity({ dir });
  assert.ok(a.record({ by: "browser-2", action: "run-stop", run: "0123456789ab", forced: true, outcome: "ok", status: 202 }));
  const view = a.view();
  assert.deepEqual(view.lines.map((l) => l.action), ["run-stop", "server-start"], "the stop and the line before it, a line of before the review read with the new fields' defaults");
  assert.match(view.problem ?? "", /^1 line of .* did not pass the check/);
  // A file of before this fix, where the next line was glued to the fragment: the line after the fragment is read.
  const glued = tmp();
  fs.writeFileSync(path.join(glued, ACTIVITY_FILE_NAME), `{"at":"2026-11-26T00:00:01.000Z","by":"brow${JSON.stringify({ ...JSON.parse(first), action: "run-remove" })}\n`);
  assert.deepEqual(new Activity({ dir: glued }).view().lines.map((l) => l.action), ["run-remove"]);
});

test("review 3: the list reads further back a page at a time", () => {
  const a = new Activity({ dir: tmp() });
  for (let i = 0; i < PAGE + 30; i++) a.record({ ...OK, server: (i % 9) + 1 });
  const first = a.view();
  assert.equal(first.lines.length, PAGE);
  assert.equal(first.total, PAGE + 30);
  const second = a.view(PAGE);
  assert.equal(second.lines.length, 30);
  assert.equal(second.skip, PAGE);
  assert.equal(second.lines.at(-1)?.server, 1, "the oldest last");
});

test("checkLine: the new fields from their sets only", () => {
  const line: ActivityLine = { at: "2026-11-26T00:00:00.000Z", by: "browser-1", action: "preset-rename", server: null, run: null, preset: "z1 nightly", presetId: "0a1b2c3d", previous: "z1 long", replaced: false, browser: null, kind: null, outcome: "ok", status: 200, forced: false, via: null, count: 1, exit: null, program: null };
  assert.deepEqual(checkLine(line), line);
  for (const bad of [{ presetId: "../x" }, { previous: "a/b" }, { count: 0 }, { count: 1.5 }, { exit: 300 }, { outcome: "maybe" }, { replaced: "yes" }, { action: "run-exec" }, { program: "npm" }, { program: "../x" }]) assert.equal(checkLine({ ...line, ...bad }), null, JSON.stringify(bad));
});

// Over HTTP: the preset's id, the name before a rename, a replace, and ?skip.
const TOKEN = newToken();
const dir = tmp();
const ctx = { providers: knownProviders({ OPENAI_API_KEY: "sk-openai-0123456789" }, null), maxPlayers: 8, baseUrlSet: false, providersFile: null };
const check = (raw: unknown) => {
  try {
    return checkRun(raw, ctx);
  } catch (error) {
    if (error instanceof RunRequestError) throw new Refusal(422, error.message);
    throw error;
  }
};
const unused = (): never => {
  throw new Error("not asked");
};
const pool: SupervisorApi = { state: unused, saveSettings: unused, start: unused, stop: unused, apply: unused, logs: unused };
const activity = new Activity({ dir });
const presets = new Presets({ dir, check, what: (d) => whatOf(d) });
const starts = new PresetStarts({ presets, supervisor: pool, runs: { start: unused, preview: (raw) => makeRun(check(raw), 8) } });
const pairing = new Pairing({ dir });
let server: RunningSupervisorServer;
let KEY = "";

before(async () => {
  server = await startSupervisorServer({ supervisor: pool, presets: presetsApi(presets, starts), activity, pairing, token: TOKEN, port: 0 });
  const outcome = pairing.pair(pairing.newCode().code);
  assert.ok(outcome.ok);
  KEY = outcome.key;
});
after(() => server.close());

function call(method: string, pathname: string, body?: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: server.port, method, path: `/control/supervisor${pathname}`, headers: { "x-supervisor-key": KEY, ...(body !== undefined ? { "content-type": "application/json" } : {}) } }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (c: string) => (text += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, json: JSON.parse(text || "{}") as Record<string, unknown> }));
    });
    req.on("error", reject);
    if (body !== undefined) req.write(JSON.stringify(body));
    req.end();
  });
}

test("review 3, over HTTP: a preset's lines carry its id; a rename the name before; a replace says it replaced; a refused action the id asked for", async () => {
  const run = { server: 2, bots: ["Alex"] };
  const saved = await call("POST", "/presets", { name: "z1 long", run });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  const id = String(saved.json.id);
  await call("POST", "/presets", { name: "z1 long", run: { ...run, goal: "wood" }, replace: true });
  await call("POST", `/presets/${id}/rename`, { name: "z1 nightly" });
  await call("POST", "/presets/0000ffff/delete", {});
  const lines = (await call("GET", "/activity")).json.lines as ActivityLine[];
  assert.deepEqual(
    lines.slice(0, 4).map((l) => [l.action, l.outcome, l.preset, l.presetId, l.previous, l.replaced]),
    [
      ["preset-delete", "refused", null, "0000ffff", null, false],
      ["preset-rename", "ok", "z1 nightly", id, "z1 long", false],
      ["preset-save", "ok", "z1 long", id, null, true],
      ["preset-save", "ok", "z1 long", id, null, false]
    ]
  );
  const page = await call("GET", "/activity?skip=2");
  assert.equal(page.status, 200);
  assert.equal((page.json.lines as ActivityLine[])[0].action, "preset-save");
  for (const q of ["?skip=-1", "?skip=x", "?skip=99999", "?skip=1&limit=2"]) assert.ok([400, 422].includes((await call("GET", `/activity${q}`)).status), q);
});
