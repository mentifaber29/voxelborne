// The control service over HTTP: the state, the stream, the writes and who may make them, the
// dashboard's files, and the planner behind /api.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { TaskQueue } from "../brain/tasks/queue";
import { TaskStore } from "../brain/tasks/store";
import { fakeBody } from "../brain/testing/fakeBody";
import { IconSource } from "../overlay/icons";
import { Budget } from "./budget";
import { ControlHub } from "./hub";
import { startControlServer, type RunningControlServer } from "./server";
import { AGENT_BOUNDS, defaultSettings, readSettings } from "./settings";
import type { ControlState, SettingsSaved, SettingsView } from "./types";

const tempRoot = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "mc-control-server-"));

interface Setup {
  root: string;
  hub: ControlHub;
  queue: TaskQueue;
  server: RunningControlServer;
}

async function setup(options: { readOnly?: boolean; uiDir?: string | null; plannerUrl?: string; icons?: IconSource | null; runStats?: string | null } = {}): Promise<Setup> {
  const root = tempRoot();
  const budget = new Budget({ root });
  const settings = (): SettingsView => {
    const file = readSettings(root);
    return { file: file.file, exists: file.exists, saved: file.settings, effective: null, bounds: { ...AGENT_BOUNDS }, readOnly: options.readOnly ?? false };
  };
  const hub = new ControlHub({ budget, settings });
  const queue = TaskQueue.inMemory("Alex");
  hub.addRoot({ name: "Alex", body: fakeBody(), tasks: TaskStore.inMemory("Alex"), queue, agent: { status: () => ({ state: "idle", idleSince: 0, task: null, ended: [] }), addTask: (i) => queue.add(i) } });
  const server = await startControlServer({ hub, budget, root, port: 0, readOnly: options.readOnly ?? false, uiDir: options.uiDir ?? null, plannerUrl: options.plannerUrl ?? "http://127.0.0.1:9", icons: options.icons ?? null, runStats: options.runStats ?? null });
  return { root, hub, queue, server };
}

/** A request with the headers a browser (or another site) would send. */
function request(port: number, method: string, pathname: string, options: { body?: unknown; headers?: Record<string, string> } = {}): Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string }> {
  return new Promise((resolve, reject) => {
    const body = options.body === undefined ? undefined : typeof options.body === "string" ? options.body : JSON.stringify(options.body);
    const req = http.request({ host: "127.0.0.1", port, method, path: pathname, headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...options.headers } }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (c: string) => (text += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text }));
    });
    req.on("error", reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

/** Opens the event stream and collects its events until `until` says enough. */
function events(port: number, query: string, headers: Record<string, string>, until: (got: Array<{ event: string; id: string | null; data: unknown }>) => boolean): Promise<Array<{ event: string; id: string | null; data: unknown }>> {
  return new Promise((resolve, reject) => {
    const got: Array<{ event: string; id: string | null; data: unknown }> = [];
    let buffer = "";
    const req = http.get({ host: "127.0.0.1", port, path: `/control/events${query}`, headers }, (res) => {
      assert.match(String(res.headers["content-type"]), /text\/event-stream/);
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => {
        buffer += chunk;
        let at: number;
        while ((at = buffer.indexOf("\n\n")) !== -1) {
          const block = buffer.slice(0, at);
          buffer = buffer.slice(at + 2);
          const lines = block.split("\n");
          const event = lines.find((l) => l.startsWith("event: "))?.slice(7);
          const data = lines.find((l) => l.startsWith("data: "))?.slice(6);
          if (!event || data === undefined) continue;
          got.push({ event, id: lines.find((l) => l.startsWith("id: "))?.slice(4) ?? null, data: JSON.parse(data) });
          if (until(got)) {
            req.destroy();
            resolve(got);
          }
        }
      });
    });
    req.on("error", (error) => ((error as NodeJS.ErrnoException).code === "ECONNRESET" ? undefined : reject(error)));
  });
}

test("the state and the stream: a state first, the records kept, then each new one as it comes", async () => {
  const { hub, server } = await setup();
  try {
    hub.tap("Alex", "brain_llm", { turn: 1, usage: { inputTokens: 10, cachedInputTokens: 0, outputTokens: 2 } });
    const state = await request(server.port, "GET", "/control/state");
    assert.equal(state.status, 200);
    const body = JSON.parse(state.text) as ControlState;
    assert.equal(body.version, 1);
    assert.equal(body.agents[0].name, "Alex");
    assert.equal(body.agents[0].usage.llmCalls, 1);
    assert.equal(body.lastSeq, 1);

    const live = events(server.port, "?since=0", {}, (got) => got.some((g) => g.event === "trace" && (g.data as { type: string }).type === "talk_said"));
    setTimeout(() => hub.tap("Alex", "talk_said", { to: "Ada", text: "Hello." }), 100);
    const got = await live;
    assert.equal(got[0].event, "state");
    const traces = got.filter((g) => g.event === "trace");
    assert.deepEqual(traces.map((t) => t.id), ["1", "2"], "the kept record, then the new one, each with its seq as the id");
    // A stream that comes back after record 2 (the browser sends Last-Event-ID) gets only what came after.
    hub.tap("Alex", "talk_heard", { from: "Ada", text: "Hi." });
    const again = await events(server.port, "", { "Last-Event-ID": "2" }, (g) => g.some((x) => x.event === "trace"));
    assert.deepEqual(again.filter((g) => g.event === "trace").map((t) => (t.data as { type: string }).type), ["talk_heard"]);
  } finally {
    await server.close();
  }
});

test("settings are saved through the service, checked, and sent to every stream", async () => {
  const { root, server } = await setup();
  try {
    const next = { ...defaultSettings(), agents: { ...defaultSettings().agents, multiagent: true, maxAgents: 3, perception: "vanilla" }, budget: { maxTokens: 5_000_000, maxDollars: 2 } };
    const stream = events(server.port, "", {}, (got) => got.some((g) => g.event === "settings"));
    await new Promise((r) => setTimeout(r, 50));
    const saved = await request(server.port, "PUT", "/control/settings", { body: next });
    assert.equal(saved.status, 200, saved.text);
    const answer = JSON.parse(saved.text) as SettingsSaved;
    assert.equal(answer.settings.saved.agents.maxAgents, 3);
    assert.ok(answer.live.length > 0 && answer.nextStart.length > 0);
    assert.deepEqual(readSettings(root).settings, next);
    const got = await stream;
    assert.equal((got.find((g) => g.event === "settings")?.data as SettingsView).saved.budget.maxDollars, 2);

    const bad = await request(server.port, "PUT", "/control/settings", { body: { agents: { maxAgents: 50 } } });
    assert.equal(bad.status, 422);
    assert.match(JSON.parse(bad.text).detail, /agents\.maxAgents must be a whole number from 2 to 16/);
    assert.deepEqual(readSettings(root).settings, next, "a refused save changes nothing");
    const reset = await request(server.port, "POST", "/control/budget/reset", { body: {} });
    assert.equal(reset.status, 200);
    assert.equal(JSON.parse(reset.text).spent.tokens, 0);
  } finally {
    await server.close();
  }
});

test("writes come only from the dashboard: JSON, its own origin, a loopback host; read-only takes none", async () => {
  const { root, server } = await setup();
  try {
    const settings = defaultSettings();
    // A form on another site can post text/plain without asking the browser first: refused.
    const plain = await request(server.port, "PUT", "/control/settings", { body: JSON.stringify(settings), headers: { "Content-Type": "text/plain" } });
    assert.equal(plain.status, 415);
    const foreign = await request(server.port, "PUT", "/control/settings", { body: settings, headers: { Origin: "https://example.com" } });
    assert.equal(foreign.status, 403);
    assert.match(JSON.parse(foreign.text).detail, /not from https:\/\/example\.com/);
    // A name of someone else's that points at 127.0.0.1 (DNS rebinding) gets nothing, not even the state.
    const rebound = await request(server.port, "GET", "/control/state", { headers: { Host: `evil.example:${server.port}` } });
    assert.equal(rebound.status, 421);
    assert.equal(readSettings(root).exists, false);
    // The page itself and the UI's dev server may write.
    for (const origin of [`http://127.0.0.1:${server.port}`, `http://localhost:${server.port}`, "http://localhost:5173"]) {
      const ok = await request(server.port, "PUT", "/control/settings", { body: settings, headers: { Origin: origin } });
      assert.equal(ok.status, 200, origin);
    }
  } finally {
    await server.close();
  }
  const ro = await setup({ readOnly: true });
  try {
    const refused = await request(ro.server.port, "PUT", "/control/settings", { body: defaultSettings() });
    assert.equal(refused.status, 403);
    assert.match(JSON.parse(refused.text).detail, /read-only/);
    const task = await request(ro.server.port, "POST", "/control/agents/Alex/tasks", { body: { goal: "Craft 4 sticks." } });
    assert.equal(task.status, 403);
    assert.equal(ro.queue.list().length, 0);
    assert.equal((await request(ro.server.port, "GET", "/control/state")).status, 200, "reading stays open");
  } finally {
    await ro.server.close();
  }
});

test("the owner's tasks for an agent: added and cancelled; a bad goal or name is refused", async () => {
  const { queue, server } = await setup();
  try {
    const added = await request(server.port, "POST", "/control/agents/Alex/tasks", { body: { goal: "Craft 4 sticks.", urgent: true } });
    assert.equal(added.status, 201, added.text);
    const { task } = JSON.parse(added.text) as { task: { id: string; priority: string; addedBy: string } };
    assert.equal(task.priority, "urgent");
    assert.equal(task.addedBy, "dashboard");
    assert.equal(queue.list()[0].goal, "Craft 4 sticks.");
    const cancelled = await request(server.port, "POST", `/control/agents/Alex/tasks/${task.id}/cancel`, { body: {} });
    assert.equal(cancelled.status, 200);
    assert.equal(queue.list()[0].state, "cancelled");
    assert.equal((await request(server.port, "POST", "/control/agents/Alex/tasks", { body: { goal: "  " } })).status, 422);
    assert.equal((await request(server.port, "POST", "/control/agents/Nobody/tasks", { body: { goal: "x" } })).status, 404);
    assert.equal((await request(server.port, "GET", "/control/nothing")).status, 404);
  } finally {
    await server.close();
  }
});

test("the dashboard's files are served from the build, nothing outside it; without a build a page says how", async () => {
  const bare = await setup({ uiDir: null });
  try {
    const page = await request(bare.server.port, "GET", "/");
    assert.equal(page.status, 200);
    assert.match(page.text, /npm run build/);
  } finally {
    await bare.server.close();
  }
  const ui = fs.mkdtempSync(path.join(os.tmpdir(), "mc-control-ui-"));
  fs.mkdirSync(path.join(ui, "assets"));
  fs.writeFileSync(path.join(ui, "index.html"), "<title>Voxelborne</title>");
  fs.writeFileSync(path.join(ui, "assets", "index-abc.js"), "console.log(1)");
  fs.writeFileSync(path.join(path.dirname(ui), "secret-beside-the-build.txt"), "no");
  const built = await setup({ uiDir: ui });
  try {
    assert.match((await request(built.server.port, "GET", "/")).text, /Voxelborne/);
    const js = await request(built.server.port, "GET", "/static/assets/index-abc.js");
    assert.equal(js.status, 200);
    assert.match(String(js.headers["content-type"]), /text\/javascript/);
    assert.match(String(js.headers["cache-control"]), /immutable/);
    assert.equal((await request(built.server.port, "GET", "/static/..%2Fsecret-beside-the-build.txt")).status, 404);
    assert.equal((await request(built.server.port, "GET", "/static/%2e%2e/secret-beside-the-build.txt")).status, 404);
    assert.equal((await request(built.server.port, "GET", "/static/nothing.js")).status, 404);
  } finally {
    await built.server.close();
  }
});

test("/api goes to the planner and back, its stream too; a planner that is not there is a 502 that says so", async () => {
  const seen: Array<{ method: string; url: string; host: string; origin: string | undefined; body: string }> = [];
  const planner = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c: Buffer) => (body += c.toString()));
    req.on("end", () => {
      seen.push({ method: req.method ?? "", url: req.url ?? "", host: req.headers.host ?? "", origin: req.headers.origin, body });
      if (req.url === "/api/events") {
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        res.write("event: plot.updated\ndata: {}\n\n");
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ settlements: [] }));
    });
  });
  await new Promise<void>((r) => planner.listen(0, "127.0.0.1", () => r()));
  const plannerPort = (planner.address() as AddressInfo).port;
  const { server } = await setup({ plannerUrl: `http://127.0.0.1:${plannerPort}` });
  try {
    const list = await request(server.port, "GET", "/api/settlements?limit=5");
    assert.equal(list.status, 200);
    assert.deepEqual(JSON.parse(list.text), { settlements: [] });
    const post = await request(server.port, "POST", "/api/settlements", { body: { name: "x" }, headers: { Origin: `http://127.0.0.1:${server.port}` } });
    assert.equal(post.status, 200);
    assert.equal(seen.at(-1)?.body, JSON.stringify({ name: "x" }));
    assert.equal(seen.at(-1)?.host, `127.0.0.1:${plannerPort}`);
    assert.equal(seen.at(-1)?.origin, undefined);
    assert.equal((await request(server.port, "POST", "/api/settlements", { body: {}, headers: { Origin: "https://example.com" } })).status, 403, "the planner gets no writes from other sites through here");
    // The planner's own event stream comes through as it is written.
    const firstChunk = await new Promise<string>((resolve, reject) => {
      const req = http.get({ host: "127.0.0.1", port: server.port, path: "/api/events" }, (res) => {
        res.setEncoding("utf8");
        res.once("data", (c: string) => {
          resolve(c);
          req.destroy();
        });
      });
      req.on("error", (e) => ((e as NodeJS.ErrnoException).code === "ECONNRESET" ? undefined : reject(e)));
    });
    assert.match(firstChunk, /plot\.updated/);
  } finally {
    await server.close();
    planner.closeAllConnections();
    await new Promise<void>((r) => planner.close(() => r()));
  }
  const nobody = await setup({ plannerUrl: "http://127.0.0.1:9" });
  try {
    const down = await request(nobody.server.port, "GET", "/api/settlements");
    assert.equal(down.status, 502);
    assert.match(JSON.parse(down.text).detail, /the planner does not answer at http:\/\/127\.0\.0\.1:9/);
  } finally {
    await nobody.server.close();
  }
});

test("w9: the pipeline tells its calls (checked field by field), asks before a call, and the usage tab reads it all", async () => {
  const { root, server } = await setup({ readOnly: true });
  try {
    const told = await request(server.port, "POST", "/control/usage", { body: { model: "gpt-6-luna", inputTokens: 5000, cachedInputTokens: 4000, outputTokens: 900, source: { kind: "drafter", who: "cottage-one", building: "plan_1/cottage-one", label: "cottage-one (building)" } } });
    assert.equal(told.status, 200, told.text);
    const bad = await request(server.port, "POST", "/control/usage", { body: { model: "gpt-6-luna", inputTokens: -1, outputTokens: 1, source: { kind: "drafter", who: "x" } } });
    assert.equal(bad.status, 422);
    assert.match(bad.text, /inputTokens must be a whole number/);
    const kind = await request(server.port, "POST", "/control/usage", { body: { model: "m", inputTokens: 1, outputTokens: 1, source: { kind: "magic", who: "x" } } });
    assert.equal(kind.status, 422);
    const elsewhere = await request(server.port, "POST", "/control/usage", { body: { model: "m", inputTokens: 1, outputTokens: 1, source: { kind: "drafter", who: "x" } }, headers: { Origin: "http://evil.test" } });
    assert.equal(elsewhere.status, 403);
    const report = JSON.parse((await request(server.port, "GET", "/control/usage")).text) as { total: { calls: number; tokens: number }; byBuilding: Array<{ key: string }> };
    assert.equal(report.total.calls, 1);
    assert.equal(report.total.tokens, 5900);
    assert.deepEqual(report.byBuilding.map((b) => b.key), ["plan_1/cottage-one"]);
    assert.deepEqual(JSON.parse((await request(server.port, "GET", "/control/budget/allow")).text), { allowed: true, reason: null });
    // A limit under what is spent: the planner is told no.
    fs.writeFileSync(path.join(root, "settings.json"), JSON.stringify({ ...defaultSettings(), budget: { maxTokens: 1000, maxDollars: null } }));
    const no = JSON.parse((await request(server.port, "GET", "/control/budget/allow")).text) as { allowed: boolean; reason: string };
    assert.equal(no.allowed, false);
    assert.match(no.reason, /the owner's budget is spent: 5,900 of 1,000 tokens/);
  } finally {
    await server.close();
  }
});

test("ov1: the overlay page from the build, the icons from the jar (none without one)", async () => {
  const ui = fs.mkdtempSync(path.join(os.tmpdir(), "mc-control-ui-"));
  fs.writeFileSync(path.join(ui, "index.html"), "<title>Voxelborne</title>");
  fs.writeFileSync(path.join(ui, "overlay.html"), "<title>Agent overlay</title>");
  const icons = { icon: (name: string) => (name === "stone_sword" ? Buffer.from("PNG") : null), texture: () => null } as unknown as IconSource;
  const built = await setup({ uiDir: ui, icons });
  const bare = await setup({ uiDir: ui, icons: null });
  try {
    assert.match((await request(built.server.port, "GET", "/overlay?agent=Alex")).text, /Agent overlay/);
    const icon = await request(built.server.port, "GET", "/control/icons/stone_sword.png");
    assert.equal(icon.status, 200);
    assert.equal(icon.headers["content-type"], "image/png");
    assert.equal((await request(built.server.port, "GET", "/control/icons/dirt")).status, 404);
    assert.match((await request(bare.server.port, "GET", "/control/icons/stone_sword")).text, /no Minecraft client jar/);
  } finally {
    await built.server.close();
    await bare.server.close();
  }
});

test("ov3b: the game's font from the jar: its table as JSON, its pictures as textures; none without a jar", async () => {
  const table = { providers: [{ texture: "font/ascii", height: 8, ascent: 7, rows: [["a", "b"]] }], advances: { " ": 4 } };
  const icons = { icon: () => null, texture: (ref: string) => (ref === "font/ascii" ? Buffer.from("PNG") : null), fontTable: () => table } as unknown as IconSource;
  const noFont = { icon: () => null, texture: () => null, fontTable: () => null } as unknown as IconSource;
  const withJar = await setup({ icons });
  const oldJar = await setup({ icons: noFont });
  const bare = await setup({ icons: null });
  try {
    const font = await request(withJar.server.port, "GET", "/control/font");
    assert.equal(font.status, 200);
    assert.deepEqual(JSON.parse(font.text), table);
    assert.equal((await request(withJar.server.port, "GET", "/control/textures/font/ascii")).headers["content-type"], "image/png");
    assert.equal((await request(oldJar.server.port, "GET", "/control/font")).status, 404);
    const none = await request(bare.server.port, "GET", "/control/font");
    assert.equal(none.status, 404);
    assert.match(none.text, /no Minecraft client jar/);
  } finally {
    await withJar.server.close();
    await oldJar.server.close();
    await bare.server.close();
  }
});

test("stats1: the run statistics for the Runs tab, read from the store at each request; none when it is off", async () => {
  const file = path.join(tempRoot(), "run-stats.jsonl");
  const line = (id: string, outcome: string) => JSON.stringify({ schema: 1, id, outcome, scenario: "z1-dragon-from-nothing" });
  fs.writeFileSync(file, `${line("a", "running")}\n${line("b", "died")}\n${line("a", "timeout")}\nnot json\n`);
  const kept = await setup({ runStats: file });
  const off = await setup({ runStats: null });
  try {
    const view = JSON.parse((await request(kept.server.port, "GET", "/control/runs")).text) as { file: string; records: Array<{ id: string; outcome: string }>; problems: string[] };
    assert.equal(view.file, file);
    assert.deepEqual(view.records.map((r) => [r.id, r.outcome]), [["a", "timeout"], ["b", "died"]]);
    assert.deepEqual(view.problems, ["line 4: not JSON"]);
    fs.appendFileSync(file, `${line("c", "success")}\n`);
    assert.equal((JSON.parse((await request(kept.server.port, "GET", "/control/runs")).text) as { records: unknown[] }).records.length, 3);
    const none = JSON.parse((await request(off.server.port, "GET", "/control/runs")).text) as { file: null; records: unknown[]; problems: string[] };
    assert.equal(none.file, null);
    assert.deepEqual(none.records, []);
  } finally {
    await kept.server.close();
    await off.server.close();
  }
});

test("nav1: an agent's navigator decisions and their images; an image not held is a 404 that says why", async () => {
  const s = await setup();
  try {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(300, 1)]);
    s.hub.tap("Alex", "brain_navigate", { why: "dead end", n: 1, options: ["A: open floor 20 off east"], answer: { choice: "A", how: "walk", reason: "open" }, images: [{ what: "the view north", bytes: png.length }] });
    s.hub.tap("Alex", "brain_navigate_images", { n: 1, images: [{ what: "the view north", pngBase64: png.toString("base64") }] });
    const list = JSON.parse((await request(s.server.port, "GET", "/control/agents/Alex/decisions")).text) as Array<{ id: number; chosenOption: string }>;
    assert.deepEqual(list.map((d) => [d.id, d.chosenOption]), [[1, "A"]]);
    const image = await request(s.server.port, "GET", "/control/agents/Alex/decisions/1/images/0?p=123");
    assert.equal(image.status, 200);
    assert.equal(image.headers["content-type"], "image/png");
    assert.equal(Number(image.headers["content-length"]), png.length);
    const missing = await request(s.server.port, "GET", "/control/agents/Alex/decisions/1/images/1");
    assert.equal(missing.status, 404);
    assert.match(missing.text, /only the latest decisions' are held/);
    assert.equal((await request(s.server.port, "GET", "/control/agents/Alex/decisions/x/images/0")).status, 404);
    // Through the peers' path, as the page asks a process it shows.
    assert.equal((await request(s.server.port, "GET", "/control/peers/self/agents/Alex/decisions/1/images/0")).status, 200);
    const state = JSON.parse((await request(s.server.port, "GET", "/control/state")).text) as ControlState;
    assert.equal(state.decisions?.length, 1);
  } finally {
    await s.server.close();
  }
});
