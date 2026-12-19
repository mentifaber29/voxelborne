// The supervisor over HTTP: who it answers (the Host, no browser, a paired browser's key; ctl1b) and
// every check of a request before the supervisor sees it.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { newToken, tokenMatches } from "./config";
import { startSupervisorServer, type RunningSupervisorServer, type SupervisorApi } from "./http";
import { Pairing } from "./pairing";
import { checkSettings } from "./settings";
import { Refusal } from "./supervisor";
import type { PoolView } from "./types";

const TOKEN = newToken();
const SECRET = "rcon-secret-4711";

interface Seen {
  calls: string[];
}

function fakeSupervisor(seen: Seen): SupervisorApi {
  return {
    state: async () => {
      seen.calls.push("state");
      return { servers: [], docker: { memoryBytes: 1, fits: 0, serverBytes: 0, running: 0 }, mods: { base: [], replay: [] }, defaults: checkSettings({ type: "FABRIC", replay: true, seed: "s", difficulty: "easy" }), settingsFile: "f", problems: [], at: "t" } satisfies PoolView;
    },
    saveSettings: (n, raw) => {
      const wanted = checkSettings(raw);
      seen.calls.push(`settings ${n}`);
      return { n, wanted };
    },
    start: async (n) => {
      seen.calls.push(`start ${n}`);
      if (n === 8) throw new Error(`boom with ${SECRET}\n    at secretPlace (C:\\code\\x.ts:1:1)`);
      return { n, action: "start", message: "ok" };
    },
    stop: async (n, force) => {
      seen.calls.push(`stop ${n} ${force}`);
      if (!force) throw new Refusal(409, `server ${n}: not stopped, in use`);
      return { n, action: "stop", message: "ok" };
    },
    apply: async (n, force) => {
      seen.calls.push(`apply ${n} ${force}`);
      return { n, action: "apply", message: "ok" };
    },
    logs: async (n, lines) => {
      seen.calls.push(`logs ${n} ${lines}`);
      return { n, container: "c", lines: [] };
    }
  };
}

let server: RunningSupervisorServer;
const seen: Seen = { calls: [] };
const pairing = new Pairing({ dir: fs.mkdtempSync(path.join(os.tmpdir(), "mc-supervisor-http-")) });
let KEY = "";

before(async () => {
  server = await startSupervisorServer({ supervisor: fakeSupervisor(seen), pairing, token: TOKEN, port: 0, secrets: [SECRET] });
  const outcome = pairing.pair(pairing.newCode().code);
  assert.ok(outcome.ok);
  KEY = outcome.key;
});
after(() => server.close());

/** A request with the paired key (`key: null` sends none), and the admin token only when `token` names one. */
function call(method: string, pathname: string, o: { body?: string; headers?: Record<string, string>; key?: string | null; token?: string } = {}): Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string }> {
  return new Promise((resolve, reject) => {
    const key = o.key === undefined ? KEY : o.key;
    const headers: Record<string, string> = { ...(key === null ? {} : { "x-supervisor-key": key }), ...(o.token ? { authorization: `Bearer ${o.token}` } : {}), ...(o.body !== undefined ? { "content-type": "application/json" } : {}), ...o.headers };
    const req = http.request({ host: "127.0.0.1", port: server.port, method, path: pathname.startsWith("/admin") || pathname.startsWith("/control/") ? pathname : `/control/supervisor${pathname}`, headers }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (c: string) => (text += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text }));
    });
    req.on("error", reject);
    if (o.body !== undefined) req.write(o.body);
    req.end();
  });
}

test("the supervisor answers a paired browser's key on 127.0.0.1, with no CORS header", async () => {
  const ok = await call("GET", "/state");
  assert.equal(ok.status, 200);
  assert.equal(JSON.parse(ok.text).settingsFile, "f");
  assert.ok(!Object.keys(ok.headers).some((h) => h.startsWith("access-control-")), "no CORS header");
  assert.equal(ok.headers["cache-control"], "no-store");
  assert.match(server.url, /^http:\/\/127\.0\.0\.1:\d+$/);
});

test("no key, a wrong one, or the admin token alone: 401 that says to pair, and the supervisor is not asked", async () => {
  const before = seen.calls.length;
  for (const key of [null, "", "x", KEY.slice(0, 63), `${KEY}0`, KEY.toUpperCase(), "d".repeat(64), TOKEN]) {
    const r = await call("GET", "/state", { key });
    assert.equal(r.status, 401, String(key));
    assert.equal(JSON.parse(r.text).pair, true);
    assert.ok(!r.text.includes(KEY) && !r.text.includes(TOKEN));
  }
  // The admin token is good for the pairing commands only, never for the pool.
  assert.equal((await call("GET", "/state", { key: null, token: TOKEN })).status, 401);
  assert.equal((await call("GET", "/servers/3/logs", { key: null, token: TOKEN })).status, 401);
  assert.equal((await call("POST", "/servers/9/start", { key: null, token: TOKEN, body: "{}" })).status, 401);
  assert.equal((await call("POST", "/servers/9/start", { key: "wrong", body: "{}" })).status, 401);
  assert.equal(seen.calls.length, before);
  assert.equal(tokenMatches(TOKEN, TOKEN), true);
  assert.equal(tokenMatches(undefined, TOKEN), false);
});

test("another Host is refused before anything else; an Origin other than its own is refused (ctl1c)", async () => {
  for (const host of ["evil.example", `evil.example:${server.port}`, "127.0.0.1", `127.0.0.1:${server.port + 1}`, `192.168.1.5:${server.port}`]) {
    assert.equal((await call("GET", "/state", { headers: { host } })).status, 421, host);
  }
  assert.equal((await call("GET", "/state", { headers: { host: `localhost:${server.port}` } })).status, 200);
  // ctl1c: the page is the supervisor's own, so its own Origin is taken; any other is refused.
  for (const origin of [`http://127.0.0.1:${server.port + 1}`, "http://evil.example", "null", "http://127.0.0.1:5173", `https://127.0.0.1:${server.port}`]) {
    const r = await call("GET", "/state", { headers: { origin } });
    assert.equal(r.status, 403, origin);
    assert.ok(!("access-control-allow-origin" in r.headers));
  }
  // [::1] is not its own: it listens on IPv4 only (third review).
  assert.equal((await call("GET", "/state", { headers: { origin: `http://[::1]:${server.port}` } })).status, 403);
  assert.equal((await call("GET", "/state", { headers: { host: `[::1]:${server.port}` } })).status, 421);
  for (const origin of [`http://127.0.0.1:${server.port}`, `http://localhost:${server.port}`]) {
    assert.equal((await call("GET", "/state", { headers: { origin } })).status, 200, origin);
  }
});

test("a server's number is 1 to 16 written plainly; unknown routes and methods are refused", async () => {
  for (const p of ["/servers/0/logs", "/servers/17/logs", "/servers/09/logs", "/servers/012/logs", "/servers/%39/logs", "/servers/-1/logs", "/servers/9/exec", "/servers/9", "/state/x", "/", "/servers/9/logs/x"]) {
    assert.equal((await call("GET", p)).status, 404, p);
  }
  assert.equal((await call("GET", "/servers/9/start")).status, 405);
  assert.equal((await call("POST", "/state", { body: "{}" })).status, 405);
  assert.equal((await call("DELETE", "/servers/9/settings")).status, 405);
  assert.equal((await call("GET", "/state?cmd=rm")).status, 400);
  assert.equal((await call("POST", "/servers/9/start?force=1", { body: "{}" })).status, 400);
});

test("a write is JSON of at most 16 KiB with only its own keys and types", async () => {
  assert.equal((await call("POST", "/servers/9/start", { body: "{}", headers: { "content-type": "text/plain" } })).status, 415);
  assert.equal((await call("POST", "/servers/9/start", { headers: { "content-type": "application/x-www-form-urlencoded" }, body: "a=b" })).status, 415);
  assert.equal((await call("POST", "/servers/9/start", { body: "{" })).status, 400);
  assert.equal((await call("POST", "/servers/9/start", { body: JSON.stringify({ pad: "x".repeat(17 * 1024) }) })).status, 413);
  assert.equal((await call("POST", "/servers/9/start", { body: JSON.stringify({ image: "evil" }) })).status, 422);
  assert.equal((await call("POST", "/servers/9/stop", { body: JSON.stringify({ force: "yes" }) })).status, 422);
  assert.equal((await call("POST", "/servers/9/stop", { body: JSON.stringify({ force: true, command: "rm -rf /" }) })).status, 422);
  assert.equal((await call("POST", "/servers/9/apply", { body: "[]" })).status, 422);
  assert.equal((await call("PUT", "/servers/9/settings", { body: JSON.stringify({ type: "FABRIC", replay: true, seed: "$(id)", difficulty: "easy" }) })).status, 422);
  assert.equal((await call("PUT", "/servers/9/settings", { body: JSON.stringify({ type: "FABRIC", replay: true, seed: "s", difficulty: "easy", composeFile: "/x" }) })).status, 422);
  const saved = await call("PUT", "/servers/9/settings", { body: JSON.stringify({ type: "VANILLA", replay: false, seed: "-42", difficulty: "hard" }) });
  assert.equal(saved.status, 200);
  assert.deepEqual(JSON.parse(saved.text), { n: 9, wanted: { type: "VANILLA", replay: false, seed: "-42", difficulty: "hard" } });
  assert.equal((await call("POST", "/servers/9/start", { body: "" })).status, 202);
  assert.equal((await call("POST", "/servers/9/stop", { body: "{}" })).status, 409, "the lock's refusal comes back as it is");
  assert.equal((await call("POST", "/servers/9/stop", { body: JSON.stringify({ force: true }) })).status, 202);
  assert.equal((await call("POST", "/servers/9/apply", { body: JSON.stringify({ force: false }) })).status, 202);
  assert.deepEqual(seen.calls.filter((c) => /^(start|stop|apply|settings) 9/.test(c)), ["settings 9", "start 9", "stop 9 false", "stop 9 true", "apply 9 false"]);
});

test("the log's lines are 1 to 1,000 (200 when not named); nothing else in its query", async () => {
  assert.equal((await call("GET", "/servers/3/logs")).status, 200);
  assert.equal((await call("GET", "/servers/3/logs?lines=1000")).status, 200);
  for (const q of ["lines=0", "lines=1001", "lines=-5", "lines=1e3", "lines=abc", "lines=99999"]) assert.equal((await call("GET", `/servers/3/logs?${q}`)).status, 422, q);
  assert.equal((await call("GET", "/servers/3/logs?lines=5&since=0")).status, 400);
  assert.deepEqual(seen.calls.filter((c) => c.startsWith("logs 3")), ["logs 3 200", "logs 3 1000"]);
});

test("an error is one line, without a stack and without a secret", async () => {
  const r = await call("POST", "/servers/8/start", { body: "{}" });
  assert.equal(r.status, 500);
  const { detail } = JSON.parse(r.text) as { detail: string };
  assert.ok(!detail.includes(SECRET), detail);
  assert.ok(!detail.includes(TOKEN));
  assert.ok(!/\n/.test(detail));
  assert.deepEqual(Object.keys(JSON.parse(r.text)), ["detail"]);
});

test("review 10: a route named like an object's own member is no route; it listens on 127.0.0.1 itself", async () => {
  for (const name of ["constructor", "toString", "__proto__", "hasOwnProperty", "valueOf"]) {
    assert.equal((await call("POST", `/servers/9/${name}`, { body: "{}" })).status, 404, name);
  }
  assert.equal(server.address, "127.0.0.1");
});

test("review 5: an error's stack lines and secrets stay out, also inside its message and across the cut", async () => {
  const r = await call("POST", "/servers/8/start", { body: "{}" });
  const { detail } = JSON.parse(r.text) as { detail: string };
  assert.ok(!/secretPlace|x\.ts:1:1|\bat\s/.test(detail), detail);
  assert.ok(!detail.includes(SECRET.slice(0, 6)));
});
