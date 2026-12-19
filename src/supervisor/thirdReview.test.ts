// ctl1c after its third review: a download's name keeps its kind's extension, an upstream that stays
// silent or breaks off holds nothing up, a PNG is kept long only on an image route, a file of paired
// browsers of before counts for nothing, and the page's files survive a build that runs meanwhile.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { PEER_KINDS, downloadName, imageCache, passOn } from "../control/answerFilter";
import { servePage } from "../control/staticPage";
import { newToken } from "./config";
import { startSupervisorServer, type RunningSupervisorServer, type SupervisorApi } from "./http";
import { PAIRED_FILE_NAME, Pairing } from "./pairing";
import { checkSettings } from "./settings";

const tempDir = (prefix: string): string => fs.mkdtempSync(path.join(os.tmpdir(), prefix));

const fake: SupervisorApi = {
  state: async () => ({ servers: [], docker: { memoryBytes: 0, fits: 0, serverBytes: 0, running: 0 }, mods: { base: [], replay: [] }, defaults: checkSettings({ type: "FABRIC", replay: true, seed: "s", difficulty: "easy" }), settingsFile: "f", problems: [], at: "t" }),
  saveSettings: (n, raw) => ({ n, wanted: checkSettings(raw) }),
  start: async (n) => ({ n, action: "start", message: "" }),
  stop: async (n) => ({ n, action: "stop", message: "" }),
  apply: async (n) => ({ n, action: "apply", message: "" }),
  logs: async (n) => ({ n, container: null, lines: [] })
};

/** A dashboard behind the supervisor that answers by path, as a program in a container could. */
let mode = "";
let dash: net.Server;
let sup: RunningSupervisorServer;
const sockets = new Set<net.Socket>();

before(async () => {
  dash = net.createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.once("data", (chunk) => {
      const url = /^[A-Z]+ (\S+)/.exec(chunk.toString("latin1"))?.[1] ?? "";
      const answer = (head: string, body: string): void => void socket.end(`HTTP/1.1 ${head}\r\nContent-Length: ${Buffer.byteLength(body)}\r\nConnection: close\r\n\r\n${body}`);
      if (url.endsWith("/trace-cmd")) return answer('200 OK\r\nContent-Type: application/x-ndjson\r\nContent-Disposition: attachment; filename="trace.cmd"', "echo");
      if (url.endsWith("/trace-ok")) return answer('200 OK\r\nContent-Type: application/x-ndjson\r\nContent-Disposition: attachment; filename="Steve-1.ndjson"', "{}\n");
      if (url.endsWith("/state")) return answer("200 OK\r\nContent-Type: image/png\r\nCache-Control: public, max-age=99999999, immutable", "x");
      if (url.includes("/icons/")) return answer("200 OK\r\nContent-Type: image/png\r\nCache-Control: public, max-age=99999999, immutable", "x");
      if (mode === "cut") {
        socket.write("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 1000\r\n\r\n{\"half\":");
        setTimeout(() => socket.destroy(), 50);
      }
      // "stall": accepted, never answered
    });
  });
  await new Promise<void>((resolve) => dash.listen(0, "127.0.0.1", () => resolve()));
  const port = (dash.address() as AddressInfo).port;
  sup = await startSupervisorServer({ supervisor: fake, pairing: new Pairing({ dir: tempDir("mc-third-sup-") }), token: newToken(), port: 0, dashboard: { hostname: "127.0.0.1", port, url: `http://127.0.0.1:${port}` }, planner: null, uiDir: null });
});

after(async () => {
  for (const s of sockets) s.destroy();
  await new Promise<void>((resolve) => dash.close(() => resolve()));
  await sup.close();
});

/** A request that reports how it ended: answered whole, broken off, or nothing within `waitMs`. */
function ask(port: number, pathname: string, waitMs: number): Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string; ended: "whole" | "broken" | "waiting" }> {
  return new Promise((resolve) => {
    let status = 0;
    let headers: http.IncomingHttpHeaders = {};
    let text = "";
    const req = http.get({ host: "127.0.0.1", port, path: pathname, agent: false }, (res) => {
      status = res.statusCode ?? 0;
      headers = res.headers;
      res.setEncoding("utf8");
      res.on("data", (c: string) => (text += c));
      res.on("end", () => finish("whole"));
      res.on("aborted", () => finish("broken"));
      res.on("error", () => finish("broken"));
    });
    req.on("error", () => finish("broken"));
    const timer = setTimeout(() => finish("waiting"), waitMs);
    let done = false;
    function finish(ended: "whole" | "broken" | "waiting"): void {
      if (done) return;
      done = true;
      clearTimeout(timer);
      req.destroy();
      resolve({ status, headers, text, ended });
    }
  });
}

test("1: a download keeps the upstream's name only with its kind's extension", async () => {
  assert.equal(downloadName('attachment; filename="trace.cmd"', "ndjson"), "trace.ndjson");
  assert.equal(downloadName('attachment; filename="trace.html"', "ndjson"), "trace.ndjson");
  assert.equal(downloadName('attachment; filename="Steve-1.ndjson"', "ndjson"), "Steve-1.ndjson");
  assert.equal(downloadName('inline; filename="run-01.jsonl"', "ndjson"), "run-01.jsonl", "the agent's own trace files");
  assert.equal(downloadName('inline; filename="run.jsonl.cmd"', "ndjson"), "trace.ndjson");
  assert.equal(downloadName('attachment; filename=".ndjson"', "ndjson"), "trace.ndjson");
  assert.equal(downloadName("attachment; filename*=UTF-8''x.cmd; filename=y.ndjson", "ndjson"), "y.ndjson");
  assert.equal(downloadName('attachment; filename="pk.hta"', "octet"), "download.bin");
  assert.equal(downloadName('attachment; filename="pk1.schem"', "octet"), "pk1.schem");
  assert.equal(downloadName(undefined, "octet"), "download.bin");
  const cmd = await ask(sup.port, "/control/agents/Steve/trace-cmd", 3000);
  assert.equal(cmd.headers["content-disposition"], 'attachment; filename="trace.ndjson"');
  const ok = await ask(sup.port, "/control/agents/Steve/trace-ok", 3000);
  assert.equal(ok.headers["content-disposition"], 'attachment; filename="Steve-1.ndjson"');
});

test("4: a PNG is kept long only on an image route, and at most a day", async () => {
  assert.equal(imageCache("/control/icons/diamond", "public, max-age=3600"), "public, max-age=3600");
  assert.equal(imageCache("/control/peers/p1-a/agents/Steve/decisions/3/images/0", "private, max-age=86400, immutable"), "private, max-age=86400");
  assert.equal(imageCache("/control/textures/block/stone.png", "public, max-age=99999999, immutable"), "public, max-age=86400");
  for (const p of ["/control/state", "/control/runs", "/control/agents/Steve/trace", "/control/icons"]) assert.equal(imageCache(p, "public, max-age=3600"), "no-store", p);
  const state = await ask(sup.port, "/control/state", 3000);
  assert.equal(state.headers["cache-control"], "no-store");
  const icon = await ask(sup.port, "/control/icons/diamond", 3000);
  assert.equal(icon.headers["cache-control"], "public, max-age=86400");
});

test("3: an upstream that stays silent is a 502 within its limit; one that breaks off its body breaks the answer off", async () => {
  // Through passOn with short limits (the supervisor's are HEADERS_MS and BODY_MS).
  const port = (dash.address() as AddressInfo).port;
  const front = http.createServer((req, res) => {
    passOn({ req, res, hostname: "127.0.0.1", port, path: req.url ?? "/", allowed: PEER_KINDS, who: "the test dashboard", headersMs: 300, bodyMs: 300, fail: (status, detail) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ detail }));
    } });
  });
  await new Promise<void>((resolve) => front.listen(0, "127.0.0.1", () => resolve()));
  const frontPort = (front.address() as AddressInfo).port;
  try {
    mode = "stall";
    const stalled = await ask(frontPort, "/control/anything", 3000);
    assert.equal(stalled.ended, "whole");
    assert.equal(stalled.status, 502);
    assert.match(JSON.parse(stalled.text).detail, /no answer within 0\.3 s/);
    mode = "cut";
    const cut = await ask(frontPort, "/control/anything", 3000);
    assert.equal(cut.status, 200);
    assert.equal(cut.ended, "broken", "the answer is broken off, not left open");
  } finally {
    front.closeAllConnections();
    await new Promise<void>((resolve) => front.close(() => resolve()));
  }
  // And through the supervisor itself: a cut body breaks its answer off too.
  mode = "cut";
  const viaSupervisor = await ask(sup.port, "/control/anything", 3000);
  assert.equal(viaSupervisor.ended, "broken");
});

test("5: a file of paired browsers of before ctl1c counts for nothing; pairing writes version 2", () => {
  const dir = tempDir("mc-third-v1-");
  const key = "a".repeat(64);
  const hash = crypto.createHash("sha256").update(key).digest("hex");
  fs.writeFileSync(path.join(dir, PAIRED_FILE_NAME), JSON.stringify({ version: 1, next: 2, paired: [{ label: "browser-1", hash, at: "2026-11-25T20:00:00.000Z" }] }));
  const pairing = new Pairing({ dir });
  assert.equal(pairing.oldFile, true);
  assert.equal(pairing.check(key), null, "a key paired in ctl1b is refused");
  assert.deepEqual(pairing.list(), []);
  const fresh = pairing.pair(pairing.newCode().code);
  assert.ok(fresh.ok);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, PAIRED_FILE_NAME), "utf8")).version, 2);
  assert.equal(new Pairing({ dir }).oldFile, false);
});

test("6: the page's files: a read that fails (a build running) breaks the answer off, the service goes on; NTFS spellings are no files", async () => {
  const dir = tempDir("mc-third-ui-");
  fs.mkdirSync(path.join(dir, "assets"));
  fs.writeFileSync(path.join(dir, "index.html"), "<!doctype html>");
  fs.writeFileSync(path.join(dir, "assets", "main.js"), "export {}");
  const failures: number[] = [];
  const server = http.createServer((req, res) => servePage(req, res, new URL(req.url ?? "/", "http://x.invalid"), { uiDir: dir, headers: {}, fail: (r, status) => (failures.push(status), r.writeHead(status).end()) }));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as AddressInfo).port;
  const real = fs.createReadStream;
  try {
    // The file is there when it is looked at and gone when it is read.
    (fs as { createReadStream: typeof real }).createReadStream = ((file: fs.PathLike) => real(`${String(file)}.gone`)) as typeof real;
    const broken = await ask(port, "/static/assets/main.js", 3000);
    assert.equal(broken.ended, "broken");
    (fs as { createReadStream: typeof real }).createReadStream = real;
    assert.equal((await ask(port, "/static/assets/main.js", 3000)).text, "export {}", "the service still answers");
    for (const p of ["/static/index.html::$DATA", "/static/INDEX~1.HTM", "/static/assets::$INDEX_ALLOCATION"]) assert.equal((await ask(port, p, 3000)).status, 404, p);
  } finally {
    (fs as { createReadStream: typeof real }).createReadStream = real;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
