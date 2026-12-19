// Stage 6's routes over HTTP (http.ts), on a supervisor the test gives: a world's reset and ServerReplay's
// recordings need a paired browser's key, reads too; a write is JSON with only its own keys and no query;
// each write is an activity line by the time its answer arrives, the refused ones too (ctl4's review,
// point 12). What the supervisor does with the values is supervisor.ts's (worldReset.test.ts, replay.test.ts).
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { ACTIVITY_FILE_NAME, Activity } from "./activity";
import { newToken, secretValues } from "./config";
import { startSupervisorServer, type RunningSupervisorServer, type SupervisorApi } from "./http";
import { Pairing } from "./pairing";
import { chunkAreaOf } from "./replay";
import { Refusal } from "./supervisor";
import type { ActivityLine, PoolView, ServerSettings } from "./types";

const TOKEN = newToken();
const SECRETS = secretValues({ RCON_PASSWORD: "rcon-secret-4711" }, TOKEN);
const SETTINGS: ServerSettings = { type: "FABRIC", replay: true, seed: "42", difficulty: "easy" };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-supervisor-stage6-"));
const calls: Array<[string, number, unknown, string?]> = [];

const pool: SupervisorApi = {
  state: async (): Promise<PoolView> => ({ servers: [], docker: { memoryBytes: 0, fits: 9, serverBytes: 0, running: 0 }, mods: { base: [], replay: [] }, defaults: SETTINGS, settingsFile: "x", problems: [], at: "x" }),
  saveSettings: (n) => ({ n, wanted: SETTINGS }),
  start: async (n) => ({ n, action: "start", message: "starting" }),
  stop: async (n) => ({ n, action: "stop", message: "stopping" }),
  apply: async (n) => ({ n, action: "apply", message: "remade" }),
  logs: async () => {
    throw new Refusal(404, "no log");
  },
  resetWorldFor: async (n, raw, by) => {
    calls.push(["reset", n, raw, by]);
    if ((raw as { previous?: unknown }).previous !== null) throw new Refusal(409, `server ${n} has no world.prev now, unlike when it was asked: ask again`);
    return { n, action: "reset", message: "resetting" };
  },
  recordings: async (n) => {
    calls.push(["recordings", n, null]);
    return { n, installed: true, usable: true, status: null, started: [], dir: "C:/x/recordings", files: [], more: 0, partial: 0, totalBytes: 0, freeBytes: null, problem: null, at: "x" };
  },
  askStatus: async (n) => {
    calls.push(["status", n, null]);
    return { chunks: [], players: false, saving: 0, at: "2026-11-26T09:00:00.000Z" };
  },
  startRecording: async (n, raw, by) => {
    calls.push(["start", n, raw, by]);
    const area = chunkAreaOf(raw);
    return { name: "page", area, since: "x", run: null, state: "recording", waiting: null };
  },
  stopRecording: async (n, raw) => {
    calls.push(["stop", n, raw]);
    if (typeof raw !== "object" || raw === null || Object.keys(raw).some((k) => k !== "name")) throw new Refusal(422, "the body takes only name");
    return { n, stopped: true, message: "stopped" };
  }
};

const activity = new Activity({ dir });
const pairing = new Pairing({ dir });
let server: RunningSupervisorServer;
let KEY = "";

before(async () => {
  server = await startSupervisorServer({ supervisor: pool, activity, pairing, token: TOKEN, port: 0, secrets: SECRETS });
});
after(async () => {
  await server.close();
});

function call(method: string, pathname: string, o: { body?: string; key?: string | null; headers?: Record<string, string> } = {}): Promise<{ status: number; json: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const key = o.key === undefined ? KEY : o.key;
    const headers: Record<string, string> = { ...(key ? { "x-supervisor-key": key } : {}), ...(o.body !== undefined ? { "content-type": "application/json" } : {}), ...o.headers };
    const req = http.request({ host: "127.0.0.1", port: server.port, method, path: `/control/supervisor${pathname}`, headers }, (res) => {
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
        resolve({ status: res.statusCode ?? 0, json });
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
  ["GET", "/servers/9/recordings"],
  ["POST", "/servers/9/recordings/status", "{}"],
  ["POST", "/servers/9/recordings/start", JSON.stringify({ cx: 0, cz: 0, radius: 2, dimension: "minecraft:overworld" })],
  ["POST", "/servers/9/recordings/stop", "{}"],
  ["POST", "/servers/9/reset", JSON.stringify({ previous: null })]
];

test("every new route needs a paired browser's key, reads too; without it nothing is done or recorded", async () => {
  const paired = await call("POST", "/pair", { key: null, body: JSON.stringify({ code: pairing.newCode().code }) });
  KEY = String(paired.json.key);
  const before = lines().length;
  for (const [method, route, body] of ROUTES) {
    for (const key of [null, "0".repeat(64), TOKEN]) assert.equal((await call(method, route, { key, body })).status, 401, `${method} ${route}`);
  }
  assert.deepEqual(calls, []);
  assert.equal(lines().length, before);
});

test("methods, bodies, queries and fields: refused before the supervisor is asked; each write is a line, the refused ones too", async () => {
  assert.equal((await call("POST", "/servers/9/recordings", { body: "{}" })).status, 405);
  assert.equal((await call("GET", "/servers/9/recordings/status")).status, 405);
  assert.equal((await call("GET", "/servers/9/recordings?x=1")).status, 400);
  assert.equal((await call("POST", "/servers/9/recordings/delete", { body: "{}" })).status, 404);
  assert.equal((await call("POST", "/servers/17/recordings/start", { body: "{}" })).status, 404);
  assert.equal((await call("GET", "/servers/9/reset")).status, 405);
  assert.equal((await call("POST", "/servers/9/recordings/status", { body: "x=1", headers: { "content-type": "text/plain" } })).status, 415);
  assert.equal((await call("POST", "/servers/9/recordings/status?x=1", { body: "{}" })).status, 400);
  assert.equal((await call("POST", "/servers/9/recordings/status", { body: JSON.stringify({ force: true }) })).status, 422);
  assert.equal((await call("POST", "/servers/9/recordings/start", { body: JSON.stringify({ cx: 0, cz: 0, radius: 2, dimension: "minecraft:overworld", name: "x" }) })).status, 422);
  assert.equal((await call("POST", "/servers/9/recordings/stop", { body: JSON.stringify({ name: "page", force: true }) })).status, 422);
  assert.equal((await call("POST", "/servers/9/recordings/start", { body: "{}", headers: { origin: "http://evil.example" } })).status, 403);
  assert.deepEqual(calls.filter((c) => c[0] === "status"), [], "the status was never asked (a body with a key it does not take, or another type, is refused first)");

  const n = lines().length;
  assert.equal((await call("GET", "/servers/9/recordings")).status, 200);
  assert.equal(lines().length, n, "a read is no line");
  assert.equal((await call("POST", "/servers/9/recordings/status", { body: "{}" })).status, 200);
  assert.equal((await call("POST", "/servers/9/recordings/start", { body: JSON.stringify({ cx: 3, cz: -1, radius: 2, dimension: "minecraft:the_end" }) })).status, 200);
  assert.equal((await call("POST", "/servers/9/recordings/stop", { body: JSON.stringify({ name: "page" }) })).status, 200);
  assert.equal((await call("POST", "/servers/9/reset", { body: JSON.stringify({ previous: null }) })).status, 202);
  assert.equal((await call("POST", "/servers/9/reset", { body: JSON.stringify({ previous: "2026-11-26T02:13:00.000Z" }) })).status, 409);
  const got = lines().slice(n).map((l) => [l.action, l.server, l.outcome, l.status, l.by]);
  assert.deepEqual(got, [
    ["recording-status", 9, "ok", 200, "browser-1"],
    ["recording-start", 9, "ok", 200, "browser-1"],
    ["recording-stop", 9, "ok", 200, "browser-1"],
    ["server-reset", 9, "ok", 202, "browser-1"],
    ["server-reset", 9, "refused", 409, "browser-1"]
  ]);
  assert.deepEqual(calls.filter((c) => c[0] === "start").at(-1)?.slice(2), [{ cx: 3, cz: -1, radius: 2, dimension: "minecraft:the_end" }, "browser-1"], "the browser's label goes to the supervisor");
  assert.deepEqual(calls.filter((c) => c[0] === "reset")[0]?.slice(2), [{ previous: null }, "browser-1"]);
  assert.ok(!fs.readFileSync(path.join(dir, ACTIVITY_FILE_NAME), "utf8").includes("rcon-secret"));
});
