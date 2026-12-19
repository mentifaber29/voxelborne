// Every control service is a hub (w7b): it lists the registry's processes with their summaries and
// passes /control/peers/<id>/... on to them, the event stream and the writes included.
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
import { Budget } from "./budget";
import { ControlHub } from "./hub";
import { Peers } from "./peers";
import { Registry, serverRef, type Registration } from "./registry";
import { startControlServer, type RunningControlServer } from "./server";
import { AGENT_BOUNDS, readSettings } from "./settings";
import type { ControlState, PeersView, ProcessKind, SettingsView, TaskView } from "./types";

const tempDir = (prefix: string): string => fs.mkdtempSync(path.join(os.tmpdir(), prefix));

interface Proc {
  hub: ControlHub;
  queue: TaskQueue;
  server: RunningControlServer;
  reg: Registration;
  id: string;
  stop(): Promise<void>;
}

/**
 * The registry's clock for these processes: never the same millisecond twice. The list is ordered by
 * when a process registered, then by its (random) id; two registered within one millisecond, as on a
 * fast disk (in the box's /tmp the test failed in one of two runs of the suite), would come in either order.
 */
let lastStart = 0;
const laterEachTime = (): number => (lastStart = Math.max(Date.now(), lastStart + 1));

/** One process with a control service: its agent `agent`, registered in `dir`. */
async function proc(dir: string, agent: string, kind: ProcessKind, label: string, serverPort: number, timeoutMs = 1500): Promise<Proc> {
  const root = tempDir("mc-control-peer-");
  const budget = new Budget({ root });
  const settings = (): SettingsView => {
    const file = readSettings(root);
    return { file: file.file, exists: file.exists, saved: file.settings, effective: null, bounds: { ...AGENT_BOUNDS }, readOnly: false };
  };
  const hub = new ControlHub({ budget, settings });
  const queue = TaskQueue.inMemory(agent);
  hub.addRoot({ name: agent, body: fakeBody(), tasks: TaskStore.inMemory(agent), queue, agent: { status: () => ({ state: "idle", idleSince: 0, task: null, ended: [] }), addTask: (i) => queue.add(i) } });
  const registry = new Registry({ dir, now: laterEachTime });
  let reg: Registration | null = null;
  const peers = new Peers({ registry, selfId: () => reg?.id ?? null, selfSummary: () => hub.summary(), timeoutMs });
  const server = await startControlServer({ hub, budget, root, port: 0, uiDir: null, plannerUrl: "http://127.0.0.1:9", peers });
  const ref = serverRef("127.0.0.1", serverPort);
  reg = registry.register({ port: server.port, kind, label, server: ref, checkout: "/repo" });
  hub.setProcess({ id: reg.id, kind, label, serverRef: ref, server: ref.label });
  const registration = reg;
  return {
    hub,
    queue,
    server,
    reg: registration,
    id: registration.id,
    stop: async () => {
      registration.remove();
      await server.close();
    }
  };
}

function request(port: number, method: string, pathname: string, options: { body?: unknown; headers?: Record<string, string> } = {}): Promise<{ status: number; text: string; json: () => unknown }> {
  return new Promise((resolve, reject) => {
    const body = options.body === undefined ? undefined : JSON.stringify(options.body);
    const req = http.request({ host: "127.0.0.1", port, method, path: pathname, headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...options.headers } }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (c: string) => (text += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text, json: () => JSON.parse(text) }));
    });
    req.on("error", reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

/** Reads an event stream at `pathname` until `until` holds. */
function stream(port: number, pathname: string, until: (got: Array<{ event: string; data: unknown }>) => boolean, onOpen: () => void = () => undefined): Promise<Array<{ event: string; data: unknown }>> {
  return new Promise((resolve, reject) => {
    const got: Array<{ event: string; data: unknown }> = [];
    let buffer = "";
    const req = http.get({ host: "127.0.0.1", port, path: pathname }, (res) => {
      assert.equal(res.statusCode, 200);
      assert.match(String(res.headers["content-type"]), /text\/event-stream/);
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => {
        buffer += chunk;
        let at: number;
        while ((at = buffer.indexOf("\n\n")) !== -1) {
          const lines = buffer.slice(0, at).split("\n");
          buffer = buffer.slice(at + 2);
          const event = lines.find((l) => l.startsWith("event: "))?.slice(7);
          const data = lines.find((l) => l.startsWith("data: "))?.slice(6);
          if (!event || data === undefined) continue;
          got.push({ event, data: JSON.parse(data) });
          if (got.length === 1) onOpen();
          if (until(got)) {
            req.destroy();
            resolve(got);
          }
        }
      });
    });
    req.on("error", (error) => ((error as NodeJS.ErrnoException).code === "ECONNRESET" ? undefined : reject(error)));
    setTimeout(() => {
      req.destroy();
      reject(new Error(`the stream gave only ${got.map((g) => g.event).join(", ")}`));
    }, 4000).unref();
  });
}

test("any process's page lists them all, each under its server, with its agents, task and tokens", async () => {
  const dir = tempDir("mc-control-registry-");
  const a = await proc(dir, "Alex", "agent", "npm run agent: Alex", 25573);
  const b = await proc(dir, "EvalBot", "eval", "eval s1-wood/brain, run 1", 25573);
  try {
    b.queue.add({ goal: "Collect 3 oak logs.", by: "harness" });
    b.hub.tap("EvalBot", "brain_start", { llm: "openai/gpt-6-luna" });
    b.hub.tap("EvalBot", "brain_llm", { usage: { inputTokens: 1000, cachedInputTokens: 0, outputTokens: 100 } });
    for (const [from, self] of [[a, a.id], [b, b.id]] as const) {
      const view = (await request(from.server.port, "GET", "/control/peers")).json() as PeersView;
      assert.equal(view.self, self);
      assert.equal(view.registry, dir);
      assert.deepEqual(view.processes.map((p) => [p.entry.id, p.self, p.answering]), [
        [a.id, a.id === self, true],
        [b.id, b.id === self, true]
      ]);
      const evalRun = view.processes[1].summary;
      assert.equal(evalRun?.kind, "eval");
      assert.equal(evalRun?.server?.label, "server 9 (127.0.0.1:25573)");
      assert.deepEqual(evalRun?.agents.map((x) => [x.name, x.role, x.state]), [["EvalBot", "root", "idle"]]);
      assert.equal(evalRun?.usage.inputTokens, 1000);
      assert.equal(evalRun?.usage.llmCalls, 1);
      assert.ok(evalRun?.lastActivity);
    }
  } finally {
    await a.stop();
    await b.stop();
  }
});

test("a chosen process's state, stream and writes go through the page's own service", async () => {
  const dir = tempDir("mc-control-registry-");
  const a = await proc(dir, "Alex", "control", "npm run control", 25573);
  const b = await proc(dir, "Steve", "agent", "npm run agent: Steve", 25573);
  try {
    const own = `http://127.0.0.1:${a.server.port}`;
    const state = (await request(a.server.port, "GET", `/control/peers/${b.id}/state`)).json() as ControlState;
    assert.deepEqual(state.agents.map((x) => x.name), ["Steve"]);
    assert.equal(state.process.id, b.id);
    // its own id, and "self", are this process's own routes
    const mine = (await request(a.server.port, "GET", `/control/peers/${a.id}/state`)).json() as ControlState;
    assert.deepEqual(mine.agents.map((x) => x.name), ["Alex"]);
    assert.equal(((await request(a.server.port, "GET", "/control/peers/self/state")).json() as ControlState).process.id, a.id);

    // the stream: B's state first, then what B's agent writes, as it writes it
    const got = await stream(
      a.server.port,
      `/control/peers/${b.id}/events`,
      (g) => g.some((x) => x.event === "trace"),
      () => b.hub.tap("Steve", "talk_said", { to: "Owner", text: "on my way" })
    );
    assert.equal(got[0].event, "state");
    assert.deepEqual((got[0].data as ControlState).agents.map((x) => x.name), ["Steve"]);
    assert.equal((got.find((x) => x.event === "trace")?.data as { type: string }).type, "talk_said");

    // a task from this page reaches B's queue; the page's Origin is checked here and not sent on
    const added = await request(a.server.port, "POST", `/control/peers/${b.id}/agents/Steve/tasks`, { body: { goal: "Build a hut." }, headers: { Origin: own } });
    assert.equal(added.status, 201, added.text);
    assert.equal((added.json() as { task: TaskView }).task.goal, "Build a hut.");
    assert.deepEqual(b.queue.list().map((t) => t.goal), ["Build a hut."]);
    const foreign = await request(a.server.port, "POST", `/control/peers/${b.id}/agents/Steve/tasks`, { body: { goal: "Dig down." }, headers: { Origin: "https://example.com" } });
    assert.equal(foreign.status, 403);
    const notJson = await request(a.server.port, "POST", `/control/peers/${b.id}/agents/Steve/tasks`, { headers: { Origin: own, "Content-Type": "text/plain" } });
    assert.equal(notJson.status, 415);
    assert.deepEqual(b.queue.list().map((t) => t.goal), ["Build a hut."]);
    // a cancel goes there too
    const id = b.queue.list()[0].id;
    const cancelled = await request(a.server.port, "POST", `/control/peers/${b.id}/agents/Steve/tasks/${id}/cancel`, { body: {}, headers: { Origin: own } });
    assert.equal(cancelled.status, 200, cancelled.text);
    assert.equal(b.queue.list()[0].state, "cancelled");
    // no chain of hubs
    assert.equal((await request(a.server.port, "GET", `/control/peers/${b.id}/peers/${a.id}/state`)).status, 400);
    assert.equal((await request(a.server.port, "GET", "/control/peers/p1-00000000/state")).status, 404);
  } finally {
    await a.stop();
    await b.stop();
  }
});

test("a process that ends leaves the list; one that is busy stays, marked, with its last summary", async () => {
  const dir = tempDir("mc-control-registry-");
  const a = await proc(dir, "Alex", "agent", "npm run agent: Alex", 25573, 300);
  // The list is by start time, then by the random id: on a fast machine both start in one millisecond.
  await new Promise((r) => setTimeout(r, 5));
  const b = await proc(dir, "Steve", "eval", "eval s1/brain, run 1", 25573);
  // a service that has stopped answering: its process lives, its port takes the connection and says nothing
  const hanging = http.createServer(() => undefined);
  await new Promise<void>((resolve) => hanging.listen(0, "127.0.0.1", resolve));
  const registry = new Registry({ dir });
  await new Promise((r) => setTimeout(r, 5));
  const stuck = registry.register({ port: (hanging.address() as AddressInfo).port, kind: "eval", label: "stuck", server: null, checkout: "/repo" });
  try {
    const first = (await request(a.server.port, "GET", "/control/peers")).json() as PeersView;
    assert.deepEqual(first.processes.map((p) => [p.entry.label, p.answering]), [
      ["npm run agent: Alex", true],
      ["eval s1/brain, run 1", true],
      ["stuck", false]
    ]);
    assert.match(first.processes[2].problem ?? "", /busy: no answer within 0\.3 s/);

    // B's service closes while its file is still there (the process is closing): left out at once
    await b.server.close();
    const second = (await request(a.server.port, "GET", "/control/peers")).json() as PeersView;
    assert.deepEqual(second.processes.map((p) => p.entry.label), ["npm run agent: Alex", "stuck"]);
    const gone = await request(a.server.port, "GET", `/control/peers/${b.id}/state`);
    assert.equal(gone.status, 502);
    assert.match((gone.json() as { detail: string }).detail, /does not answer on port \d+/);
    // and once its file is removed, it is no process at all
    b.reg.remove();
    assert.equal((await request(a.server.port, "GET", `/control/peers/${b.id}/state`)).status, 404);

    // a port that answers as another process is not that process
    const imposter = await proc(tempDir("mc-control-registry-"), "Other", "agent", "other", 25565);
    try {
      fs.writeFileSync(path.join(dir, "p1-feedface.json"), JSON.stringify({ ...imposter.reg.entry(), id: "p1-feedface", pid: process.pid }));
      const third = (await request(a.server.port, "GET", "/control/peers")).json() as PeersView;
      assert.deepEqual(third.processes.map((p) => p.entry.label), ["npm run agent: Alex", "stuck"]);
    } finally {
      fs.rmSync(path.join(dir, "p1-feedface.json"), { force: true });
      await imposter.stop();
    }
  } finally {
    stuck.remove();
    hanging.closeAllConnections();
    hanging.close();
    await a.stop();
    await b.stop().catch(() => undefined);
  }
});
