// ctl1b, after the second review: forgetting reaches a running supervisor, the start says a code only
// when it should, a failed try is logged once per code, a try costs the same with or without a code,
// and a file that cannot be read for a moment loses no paired browser; labels are not given twice.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { newToken, writeToken } from "./config";
import { startSupervisorServer, type SupervisorApi } from "./http";
import { pairCommand } from "./pairCli";
import { CODE_TRIES, PAIRED_FILE_NAME, Pairing, startupPairing } from "./pairing";
import { checkSettings } from "./settings";

const tempDir = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "mc-pairing-review-"));

const fake: SupervisorApi = {
  state: async () => ({ servers: [], docker: { memoryBytes: 0, fits: 0, serverBytes: 0, running: 0 }, mods: { base: [], replay: [] }, defaults: checkSettings({ type: "FABRIC", replay: true, seed: "s", difficulty: "easy" }), settingsFile: "f", problems: [], at: "t" }),
  saveSettings: (n, raw) => ({ n, wanted: checkSettings(raw) }),
  start: async (n) => ({ n, action: "start", message: "" }),
  stop: async (n) => ({ n, action: "stop", message: "" }),
  apply: async (n) => ({ n, action: "apply", message: "" }),
  logs: async (n) => ({ n, container: null, lines: [] })
};

function call(port: number, method: string, pathname: string, o: { body?: unknown; headers?: Record<string, string> } = {}): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const text = o.body === undefined ? undefined : JSON.stringify(o.body);
    const req = http.request({ host: "127.0.0.1", port, method, path: pathname.startsWith("/admin") || pathname.startsWith("/control/") ? pathname : `/control/supervisor${pathname}`, agent: false, headers: { ...(text !== undefined ? { "content-type": "application/json" } : {}), ...o.headers } }, (res) => {
      let data = "";
      res.setEncoding("utf8");
      res.on("data", (c: string) => (data += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: data ? (JSON.parse(data) as Record<string, unknown>) : {} }));
    });
    req.on("error", reject);
    req.end(text);
  });
}

async function cli(argv: string[], o: { port: number; dir: string; token: string | null; timeoutMs?: number }): Promise<{ code: number; out: string[]; err: string[] }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await pairCommand(argv, { env: {}, ...o, out: (l) => out.push(l), err: (l) => err.push(l) });
  return { code, out, err };
}

/** A port nothing listens on. */
async function closedPort(): Promise<number> {
  const s = http.createServer();
  await new Promise<void>((resolve) => s.listen(0, "127.0.0.1", () => resolve()));
  const port = (s.address() as AddressInfo).port;
  await new Promise<void>((resolve) => s.close(() => resolve()));
  return port;
}

test("3: --forget reaches the running supervisor; on the file only when nothing listens, said as for the next start", async () => {
  const dir = tempDir();
  const token = newToken();
  writeToken(path.join(dir, "token"), token);
  const pairing = new Pairing({ dir });
  const server = await startSupervisorServer({ supervisor: fake, pairing, token, port: 0 });
  try {
    const one = pairing.pair(pairing.newCode().code);
    assert.ok(one.ok);
    const r = await cli(["--forget", "browser-1"], { port: server.port, dir, token });
    assert.equal(r.code, 0);
    assert.match(r.out.join(), /refused from now on/);
    assert.equal((await call(server.port, "GET", "/state", { headers: { "x-supervisor-key": one.key } })).status, 401);

    // A supervisor that does not take this token (another one's directory): nothing changed, and said so.
    const two = pairing.pair(pairing.newCode().code);
    assert.ok(two.ok);
    const before = fs.readFileSync(path.join(dir, PAIRED_FILE_NAME), "utf8");
    const wrong = await cli(["--forget", "all"], { port: server.port, dir, token: newToken() });
    assert.equal(wrong.code, 1);
    assert.match(wrong.err.join(), /does not take the admin token.*Nothing was changed/);
    assert.equal(fs.readFileSync(path.join(dir, PAIRED_FILE_NAME), "utf8"), before);
    assert.equal((await call(server.port, "GET", "/state", { headers: { "x-supervisor-key": two.key } })).status, 200);
  } finally {
    await server.close();
  }

  // Something that listens and does not answer in time: no fallback to the file.
  const silent = http.createServer(() => undefined);
  await new Promise<void>((resolve) => silent.listen(0, "127.0.0.1", () => resolve()));
  try {
    const slow = await cli(["--forget", "all"], { port: (silent.address() as AddressInfo).port, dir, token, timeoutMs: 300 });
    assert.equal(slow.code, 1);
    assert.match(slow.err.join(), /did not answer properly.*Nothing was changed/);
    assert.equal(new Pairing({ dir }).list().length, 1);
  } finally {
    silent.closeAllConnections();
    await new Promise<void>((resolve) => silent.close(() => resolve()));
  }

  // Nothing listens: the file, and the words say when it holds.
  const off = await cli(["--forget", "all"], { port: await closedPort(), dir, token });
  assert.equal(off.code, 0);
  assert.match(off.out.join(), /applies at the supervisor's next start/);
  assert.equal(new Pairing({ dir }).list().length, 0);
});

test("3: a running supervisor reads the file again when it changed, so a forget on the file holds within a moment", () => {
  const dir = tempDir();
  const running = new Pairing({ dir });
  const one = running.pair(running.newCode().code);
  assert.ok(one.ok);
  assert.ok(running.check(one.key));
  new Pairing({ dir }).forget("browser-1");
  assert.equal(running.check(one.key), null);
});

test("5: a code at the start only when no browser is paired, and only to a terminal", () => {
  let made = 0;
  const newCode = (): { code: string } => (made++, { code: "ABCD-EFGH" });
  const link = (code: string): string => `http://127.0.0.1:8770/#/control/pair/${code}`;
  const first = startupPairing({ paired: 0, terminal: true, newCode, link });
  assert.equal(made, 1);
  assert.match(first.join("\n"), /#\/control\/pair\/ABCD-EFGH/);
  const piped = startupPairing({ paired: 0, terminal: false, newCode, link });
  assert.equal(made, 1, "no code made for a pipe");
  assert.ok(!piped.join().includes("ABCD") && /npm run supervisor:pair gives one/.test(piped.join()));
  const paired = startupPairing({ paired: 2, terminal: true, newCode, link });
  assert.equal(made, 1, "no code made when a browser is paired");
  assert.match(paired.join(), /npm run supervisor:pair/);
});

test("6: failed tries are logged once per code, and the end of a code once", async () => {
  const pairing = new Pairing({ dir: tempDir() });
  const logged: string[] = [];
  const server = await startSupervisorServer({ supervisor: fake, pairing, token: newToken(), port: 0, log: (l) => logged.push(l) });
  try {
    for (let i = 0; i < 40; i++) await call(server.port, "POST", "/pair", { body: { code: "x" } });
    assert.equal(logged.filter((l) => l.includes("failed")).length, 1, "none alive: one line");
    pairing.newCode();
    for (let i = 0; i < CODE_TRIES + 10; i++) await call(server.port, "POST", "/pair", { body: { code: "2222-2222" } });
    assert.equal(logged.filter((l) => l.includes("failed")).length, 2, "a new code: one more line");
    assert.equal(logged.filter((l) => l.includes("ended after 5 wrong tries")).length, 1);
  } finally {
    await server.close();
  }
});

test("7: a try with no code alive does the same comparison as one with a code", () => {
  const pairing = new Pairing({ dir: tempDir() });
  const real = crypto.timingSafeEqual;
  let compared = 0;
  (crypto as { timingSafeEqual: typeof real }).timingSafeEqual = (a, b) => (compared++, real(a, b));
  try {
    pairing.pair("2222-2222");
    assert.equal(compared, 1, "no code alive: compared against a dummy");
    pairing.newCode();
    pairing.pair("2222-2222");
    assert.equal(compared, 2);
  } finally {
    (crypto as { timingSafeEqual: typeof real }).timingSafeEqual = real;
  }
});

test("8: a file that cannot be read for a moment: no pairing and no forget (the code kept), no browser lost", () => {
  const dir = tempDir();
  const pairing = new Pairing({ dir });
  const first = pairing.pair(pairing.newCode().code);
  assert.ok(first.ok);
  const file = path.join(dir, PAIRED_FILE_NAME);
  const good = fs.readFileSync(file, "utf8");
  fs.writeFileSync(file, good.slice(0, good.length - 5));
  const { code } = pairing.newCode();
  assert.deepEqual(pairing.pair(code), { ok: false, unavailable: true });
  assert.throws(() => pairing.forget("all"), /cannot be read now/);
  assert.ok(pairing.check(first.key), "the paired browser is kept while the file cannot be read");
  fs.writeFileSync(file, good);
  const second = pairing.pair(code);
  assert.ok(second.ok, "the code was not spent");
  assert.deepEqual(pairing.list().map((p) => p.label), ["browser-1", "browser-2"]);
  assert.ok(pairing.check(first.key));
});

test("8: a missing file is no browser paired; a label is never given twice, also after forgetting all", () => {
  const dir = tempDir();
  const pairing = new Pairing({ dir });
  const a = pairing.pair(pairing.newCode().code);
  assert.ok(a.ok && a.label === "browser-1");
  pairing.forget("all");
  const b = pairing.pair(pairing.newCode().code);
  assert.ok(b.ok);
  assert.equal(b.label, "browser-2");
  fs.rmSync(path.join(dir, PAIRED_FILE_NAME));
  assert.equal(pairing.check(b.key), null, "the file deleted: nothing paired");
  const c = pairing.pair(pairing.newCode().code);
  assert.ok(c.ok);
});

test("the pairing route says 503 while the file cannot be read, and spends nothing of the code", async () => {
  const dir = tempDir();
  const pairing = new Pairing({ dir });
  const server = await startSupervisorServer({ supervisor: fake, pairing, token: newToken(), port: 0 });
  try {
    fs.writeFileSync(path.join(dir, PAIRED_FILE_NAME), "{");
    const { code } = pairing.newCode();
    for (let i = 0; i < CODE_TRIES + 1; i++) assert.equal((await call(server.port, "POST", "/pair", { body: { code: "2222-2222" } })).status, 503);
    fs.writeFileSync(path.join(dir, PAIRED_FILE_NAME), JSON.stringify({ version: 2, next: 1, paired: [] }));
    assert.equal((await call(server.port, "POST", "/pair", { body: { code } })).status, 200);
  } finally {
    await server.close();
  }
});
