// Round ctl1b: a browser is paired with a one-time code and then acts with its own key; the
// supervisor keeps the keys' hashes only, and the admin token is good for the pairing commands alone.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { newToken } from "./config";
import { startSupervisorServer, type RunningSupervisorServer, type SupervisorApi } from "./http";
import { CODE_ALPHABET, CODE_TRIES, CODE_TTL_MS, PAIRED_FILE_NAME, Pairing, normalCode } from "./pairing";
import { checkSettings } from "./settings";

const tempDir = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "mc-supervisor-pairing-"));

test("a code is two groups of four of an alphabet without look-alikes: 40 bits, typed loosely", () => {
  const pairing = new Pairing({ dir: tempDir() });
  const codes = new Set<string>();
  for (let i = 0; i < 200; i++) {
    const { code } = pairing.newCode();
    assert.match(code, /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
    codes.add(code);
  }
  assert.ok(codes.size > 195, "codes do not repeat");
  assert.equal(CODE_ALPHABET.length ** 8, 2 ** 40);
  for (const ch of "ILOU") assert.ok(!CODE_ALPHABET.includes(ch));
  assert.equal(normalCode(" ab0o-1il2 "), "AB001112");
  assert.equal(normalCode("abcd efgh"), "ABCDEFGH");
  assert.equal(normalCode("ABCD-EFG"), null);
  assert.equal(normalCode("ABCD-EFGU"), null);
});

test("a code pairs once, and the key it gives is kept only as its hash; a restart keeps the browser", () => {
  const dir = tempDir();
  const pairing = new Pairing({ dir });
  const { code } = pairing.newCode();
  const first = pairing.pair(code.toLowerCase());
  assert.ok(first.ok);
  assert.match(first.key, /^[0-9a-f]{64}$/);
  assert.deepEqual(pairing.pair(code), { ok: false }, "used once");
  const file = fs.readFileSync(path.join(dir, PAIRED_FILE_NAME), "utf8");
  assert.ok(!file.includes(first.key), "the key is not in the file");
  assert.match(file, /"hash": "[0-9a-f]{64}"/);
  assert.equal(pairing.check(first.key)?.label, "browser-1");
  const again = new Pairing({ dir });
  assert.equal(again.check(first.key)?.label, "browser-1", "after a restart");
  assert.equal(again.check(first.key.replace(/.$/, (c) => (c === "0" ? "1" : "0"))), null);
  assert.equal(again.check(null), null);
});

test("a code expires after 10 minutes, and dies after 5 wrong tries; a new code ends the one before", () => {
  let now = 1_000_000;
  const pairing = new Pairing({ dir: tempDir(), now: () => now });
  const late = pairing.newCode().code;
  now += CODE_TTL_MS + 1;
  assert.deepEqual(pairing.pair(late), { ok: false });

  const code = pairing.newCode().code;
  for (let i = 0; i < CODE_TRIES - 1; i++) assert.deepEqual(pairing.pair("0000-0000"), { ok: false });
  assert.ok(pairing.pair(code).ok, "four wrong tries leave it");
  const next = pairing.newCode().code;
  for (let i = 0; i < CODE_TRIES; i++) assert.deepEqual(pairing.pair("0000-0000"), i === CODE_TRIES - 1 ? { ok: false, ended: true } : { ok: false });
  assert.deepEqual(pairing.pair(next), { ok: false }, "dead after the fifth");

  const older = pairing.newCode().code;
  const newer = pairing.newCode().code;
  assert.deepEqual(pairing.pair(older), { ok: false });
  assert.ok(pairing.pair(newer).ok);
});

test("forgetting: by label or all, refused at once; a browser can forget itself", () => {
  const pairing = new Pairing({ dir: tempDir() });
  const keys = [1, 2, 3].map(() => {
    const outcome = pairing.pair(pairing.newCode().code);
    assert.ok(outcome.ok);
    return outcome.key;
  });
  assert.deepEqual(pairing.list().map((p) => p.label), ["browser-1", "browser-2", "browser-3"]);
  assert.equal(pairing.forget("browser-2"), 1);
  assert.equal(pairing.check(keys[1]), null);
  assert.ok(pairing.forgetKey(keys[0]));
  assert.equal(pairing.check(keys[0]), null);
  assert.equal(pairing.forget("all"), 1);
  assert.equal(pairing.check(keys[2]), null);
  assert.deepEqual(pairing.list(), []);
});

// Over HTTP.

const fakeSupervisor: SupervisorApi = {
  state: async () => ({ servers: [], docker: { memoryBytes: 0, fits: 0, serverBytes: 0, running: 0 }, mods: { base: [], replay: [] }, defaults: checkSettings({ type: "FABRIC", replay: true, seed: "s", difficulty: "easy" }), settingsFile: "f", problems: [], at: "t" }),
  saveSettings: (n, raw) => ({ n, wanted: checkSettings(raw) }),
  start: async (n) => ({ n, action: "start", message: "" }),
  stop: async (n) => ({ n, action: "stop", message: "" }),
  apply: async (n) => ({ n, action: "apply", message: "" }),
  logs: async (n) => ({ n, container: null, lines: [] })
};

const TOKEN = newToken();
const logged: string[] = [];
let pairing: Pairing;
let server: RunningSupervisorServer;

before(async () => {
  pairing = new Pairing({ dir: tempDir() });
  server = await startSupervisorServer({ supervisor: fakeSupervisor, pairing, token: TOKEN, port: 0, log: (line) => logged.push(line) });
});
after(() => server.close());

function call(method: string, pathname: string, o: { body?: unknown; headers?: Record<string, string> } = {}): Promise<{ status: number; body: Record<string, unknown>; text: string }> {
  return new Promise((resolve, reject) => {
    const text = o.body === undefined ? undefined : typeof o.body === "string" ? o.body : JSON.stringify(o.body);
    const req = http.request({ host: "127.0.0.1", port: server.port, method, path: pathname.startsWith("/admin") || pathname.startsWith("/control/") ? pathname : `/control/supervisor${pathname}`, headers: { ...(text !== undefined ? { "content-type": "application/json" } : {}), ...o.headers } }, (res) => {
      let data = "";
      res.setEncoding("utf8");
      res.on("data", (c: string) => (data += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: JSON.parse(data) as Record<string, unknown>, text: data }));
    });
    req.on("error", reject);
    req.end(text);
  });
}

test("a wrong try answers as a code that is not there or expired, and names neither", async () => {
  const none = await call("POST", "/pair", { body: { code: "ABCD-EFGH" } });
  pairing.newCode();
  const wrong = await call("POST", "/pair", { body: { code: "ABCD-EFGH" } });
  assert.deepEqual([wrong.status, wrong.text], [none.status, none.text]);
  assert.equal(wrong.status, 403);
  assert.equal(wrong.body.pair, true);
});

test("the pairing route takes {code} alone, a text of at most 32 characters, through no browser and no other host", async () => {
  for (const body of [{}, { code: 12345678 }, { code: "" }, { code: "x".repeat(33) }, { code: "ABCD-EFGH", label: "mine" }, [], JSON.stringify("ABCD-EFGH")]) {
    assert.equal((await call("POST", "/pair", { body })).status, 422, JSON.stringify(body));
  }
  assert.equal((await call("POST", "/pair", { body: "{}", headers: { "content-type": "text/plain" } })).status, 415);
  assert.equal((await call("GET", "/pair")).status, 405);
  assert.equal((await call("POST", "/pair", { body: { code: "ABCD-EFGH" }, headers: { origin: "http://127.0.0.1:8770" } })).status, 403);
  assert.equal((await call("POST", "/pair", { body: { code: "ABCD-EFGH" }, headers: { host: "evil.example" } })).status, 421);
});

test("the key comes once, in the pairing's answer; never in a log line, never taken from a URL", async () => {
  logged.length = 0;
  const { code } = pairing.newCode();
  const paired = await call("POST", "/pair", { body: { code } });
  assert.equal(paired.status, 200);
  const key = String(paired.body.key);
  assert.deepEqual(Object.keys(paired.body).sort(), ["key", "label"]);
  assert.ok(logged.length > 0);
  assert.ok(logged.every((line) => !line.includes(key) && !line.includes(code) && !line.includes(code.replace("-", ""))), logged.join("\n"));
  const state = await call("GET", "/state", { headers: { "x-supervisor-key": key } });
  assert.equal(state.status, 200);
  assert.ok(!state.text.includes(key));
  assert.equal((await call("GET", `/state?key=${key}`)).status, 401, "a key in the query is no key");
  assert.equal((await call("GET", "/state", { headers: { authorization: `Bearer ${key}` } })).status, 401, "nor as a bearer");
});

test("the admin token makes codes, lists and forgets; a key does not, and the answers hold no hash", async () => {
  const admin = { authorization: `Bearer ${TOKEN}` };
  const outcome = pairing.pair(pairing.newCode().code);
  assert.ok(outcome.ok);
  const asKey = { "x-supervisor-key": outcome.key };
  assert.equal((await call("POST", "/admin/code", { body: {}, headers: asKey })).status, 401);
  assert.equal((await call("GET", "/admin/paired", { headers: asKey })).status, 401);
  assert.equal((await call("GET", "/admin/paired")).status, 401);
  const code = await call("POST", "/admin/code", { body: {}, headers: admin });
  assert.equal(code.status, 200);
  assert.match(String(code.body.code), /^[0-9A-Z]{4}-[0-9A-Z]{4}$/);
  const list = await call("GET", "/admin/paired", { headers: admin });
  assert.equal(list.status, 200);
  assert.ok(!/[0-9a-f]{64}/.test(list.text), "no hash in the list");
  assert.equal((await call("POST", "/admin/forget", { body: { which: "../../x" }, headers: admin })).status, 422);
  assert.equal((await call("POST", "/admin/forget", { body: { which: outcome.label }, headers: admin })).status, 200);
  assert.equal((await call("GET", "/state", { headers: asKey })).status, 401, "forgotten: refused at once");
});
