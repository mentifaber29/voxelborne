// ctl4: the team's board in the control service (hub.ts attachBoard, server.ts /control/board): the team's
// tasks with their state, who holds each and what waits, in the state and as an event of its own whenever
// it changes; posted and cancelled as `npm run agent -- --add --team` and `--cancel b<n>` do, under the
// same checks as a task for one agent (JSON, the dashboard's own origin, read-only takes none). The board
// is the real TeamBoard in a directory of the test's own.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { TeamBoard } from "../brain/team/board";
import { Budget } from "./budget";
import { ControlHub } from "./hub";
import { startControlServer } from "./server";
import { AGENT_BOUNDS, readSettings } from "./settings";
import type { BoardTaskView, BoardView, ControlState, SettingsView } from "./types";

async function setup(o: { readOnly?: boolean; team?: boolean; now?: () => number } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-control-board-"));
  const budget = new Budget({ root });
  const settings = (): SettingsView => {
    const file = readSettings(root);
    return { file: file.file, exists: file.exists, saved: file.settings, effective: null, bounds: { ...AGENT_BOUNDS }, readOnly: o.readOnly ?? false };
  };
  const hub = new ControlHub({ budget, settings, ...(o.now ? { now: o.now } : {}) });
  const board = TeamBoard.open(root, "localhost-25570");
  if (o.team !== false) hub.attachBoard(board, ["Alex", "Sam"]);
  const server = await startControlServer({ hub, budget, root, port: 0, readOnly: o.readOnly ?? false, uiDir: null, plannerUrl: "http://127.0.0.1:9" });
  return { hub, board, server };
}

function request(port: number, method: string, pathname: string, o: { body?: string; headers?: Record<string, string> } = {}): Promise<{ status: number; json: unknown }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, method, path: pathname, headers: { ...(o.body !== undefined ? { "Content-Type": "application/json" } : {}), ...o.headers } }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (c: string) => (text += c));
      res.on("end", () => {
        let json: unknown = null;
        try {
          json = JSON.parse(text);
        } catch {
          json = text;
        }
        resolve({ status: res.statusCode ?? 0, json });
      });
    });
    req.on("error", reject);
    if (o.body !== undefined) req.write(o.body);
    req.end();
  });
}

test("the board in the state: each task's state, who holds it, what waits; open ones first; one agent alone has none", async () => {
  const { hub, board, server } = await setup();
  try {
    board.post({ goal: "Build a shelter", by: "Ada" });
    board.post({ goal: "Find iron", by: "cli" });
    board.post({ goal: "Old task", by: "cli" });
    board.claim("Alex", "b1");
    board.heartbeat("Alex", { doing: "placing planks", dimension: "overworld", position: { x: 1, y: 64, z: 2 }, health: 20 });
    board.claim("Sam", "b3");
    board.end("b3", "Sam", { outcome: "finished", summary: "done it" });
    const state = (await request(server.port, "GET", "/control/state")).json as ControlState;
    const view = state.board as BoardView;
    assert.deepEqual(view.team, ["Alex", "Sam"]);
    assert.deepEqual(
      view.tasks.map((t) => [t.id, t.state, t.claimedBy, t.postedBy]),
      [
        ["b1", "claimed", "Alex", "Ada"],
        ["b2", "open", null, "cli"],
        ["b3", "done", "Sam", "cli"]
      ]
    );
    assert.equal(view.tasks[2].summary, "done it");
    assert.deepEqual(view.members.map((m) => [m.name, m.doing]), [["Alex", "placing planks"]]);
    assert.equal(view.claimStaleMs, 60_000);
    assert.deepEqual((await request(server.port, "GET", "/control/board")).json, view);
    hub.stop();
  } finally {
    await server.close();
  }
  const alone = await setup({ team: false });
  try {
    assert.equal(((await request(alone.server.port, "GET", "/control/state")).json as ControlState).board, null);
    assert.equal((await request(alone.server.port, "POST", "/control/board/tasks", { body: JSON.stringify({ goal: "x" }) })).status, 404);
  } finally {
    await alone.server.close();
  }
});

test("an event of its own whenever the board changes, also by another process's write (a look every poll)", async () => {
  const { hub, board, server } = await setup();
  const sent: BoardView[] = [];
  const off = hub.subscribe((event, data) => {
    if (event === "board") sent.push(data as BoardView);
  });
  try {
    hub.lookAll();
    assert.equal(sent.length, 0, "nothing changed since it was attached");
    // Another process (an agent, npm run agent -- --add --team) writes the same file.
    TeamBoard.open(path.dirname(path.dirname(board.file as string)), "localhost-25570").post({ goal: "Gather wood", by: "cli" });
    // 28c4 (docs/phases/28c4.md): the look reads off the event loop, so another process's write is seen a look later.
    hub.lookAll();
    for (let polls = 0; sent.length === 0 && polls < 200; polls++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      hub.lookAll();
    }
    assert.deepEqual(sent.at(-1)?.tasks.map((t) => t.goal), ["Gather wood"]);
    hub.lookAll();
    await new Promise((resolve) => setTimeout(resolve, 50));
    hub.lookAll();
    assert.equal(sent.length, 1, "sent once per change");
  } finally {
    off();
    await server.close();
  }
});

test("written as the CLI does: post (once per goal) and cancel, from the dashboard's own origin as JSON; read-only and a wrong id take nothing", async () => {
  const { board, server } = await setup();
  try {
    const posted = await request(server.port, "POST", "/control/board/tasks", { body: JSON.stringify({ goal: "  Mine 20 iron  " }) });
    assert.equal(posted.status, 201);
    const { task, added } = posted.json as { task: BoardTaskView; added: boolean };
    assert.deepEqual([task.id, task.goal, task.state, task.postedBy, added], ["b1", "Mine 20 iron", "open", "dashboard", true]);
    const twice = (await request(server.port, "POST", "/control/board/tasks", { body: JSON.stringify({ goal: "Mine 20 iron" }) })).json as { added: boolean };
    assert.equal(twice.added, false, "the same open goal is not posted twice");
    for (const bad of [{}, { goal: "" }, { goal: "x".repeat(2001) }, { goal: 7 }]) assert.equal((await request(server.port, "POST", "/control/board/tasks", { body: JSON.stringify(bad) })).status, 422);
    assert.equal((await request(server.port, "POST", "/control/board/tasks", { body: JSON.stringify({ goal: "x" }), headers: { Origin: "http://evil.example" } })).status, 403);
    assert.equal((await request(server.port, "POST", "/control/board/tasks", { body: "goal=x", headers: { "Content-Type": "text/plain" } })).status, 415);
    assert.equal((await request(server.port, "POST", "/control/board/tasks/b9/cancel", { body: "{}" })).status, 404);
    assert.equal((await request(server.port, "POST", "/control/board/tasks/..%2Fx/cancel", { body: "{}" })).status, 404);
    const cancelled = await request(server.port, "POST", "/control/board/tasks/b1/cancel", { body: "{}" });
    assert.equal(cancelled.status, 200);
    assert.deepEqual([(cancelled.json as BoardTaskView).state, (cancelled.json as BoardTaskView).outcome], ["cancelled", "cancelled by dashboard"]);
    assert.equal(board.get("b1")?.state, "cancelled", "the file says so, for the agents");
    assert.equal((await request(server.port, "POST", "/control/board/tasks/b1/cancel", { body: "{}" })).status, 404, "an ended task is not cancelled again");
  } finally {
    await server.close();
  }
  const ro = await setup({ readOnly: true });
  try {
    assert.equal((await request(ro.server.port, "POST", "/control/board/tasks", { body: JSON.stringify({ goal: "x" }) })).status, 403);
    assert.equal(ro.board.list().length, 0);
  } finally {
    await ro.server.close();
  }
});

test("review, point 10: a heartbeat alone is no change (one read of the file per look); a claim gone stale is; names are cut; open tasks are bounded and counted", async () => {
  let offset = 0;
  const { hub, board, server } = await setup({ now: () => Date.now() + offset });
  const reads: number[] = [];
  const snapshot = board.snapshot.bind(board);
  board.snapshot = () => (reads.push(1), snapshot());
  const sent: BoardView[] = [];
  const off = hub.subscribe((event, data) => {
    if (event === "board") sent.push(data as BoardView);
  });
  try {
    board.post({ goal: "Gather wood", by: "x".repeat(80) });
    board.claim("Alex", "b1");
    board.heartbeat("Alex", { doing: "walking", position: { x: 0, y: 64, z: 0 }, health: 20 });
    hub.lookAll();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].tasks[0].postedBy.length, 41, "a name cut to 40 characters");
    assert.equal(sent[0].tasks[0].fresh, true);
    reads.length = 0;
    hub.lookAll();
    assert.equal(reads.length, 1, "one read of the file per look");
    board.heartbeat("Alex", { doing: "walking", position: { x: 5, y: 64, z: 5 }, health: 18 });
    hub.lookAll();
    assert.equal(sent.length, 1, "a heartbeat (a renewed claim, a member's place and time) is not sent");
    board.heartbeat("Alex", { doing: "chopping" });
    hub.lookAll();
    assert.equal(sent.length, 2, "what an agent says it does is");
    offset += 61_000;
    hub.lookAll();
    assert.equal(sent.at(-1)?.tasks[0].fresh, false, "a claim not renewed went stale: sent");
    for (let i = 0; i < 105; i++) board.post({ goal: `task ${i}`, by: "cli" });
    const view = hub.boardView() as BoardView;
    assert.equal(view.tasks.filter((t) => t.state === "open" || t.state === "claimed").length, 100);
    assert.equal(view.moreOpen, 6);
  } finally {
    off();
    await server.close();
  }
});
