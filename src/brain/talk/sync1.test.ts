// sync1 (docs/phases/sync1.md): the observation's line of what the body does now (src/body/bodyNow.ts) where the model reads
// it: the observation of a program's result and of a turn, and the facts of a chat message (the doing line), which the call
// beside the work (chat5) and a task's next turn with heard lines carry too (talker.ts heardText). With no line nothing differs.
// The case: 2026-12-07 at 103 s, dug in by the idle routine at (124, 61, 28), the facts "doing: nothing; waiting for a
// task", the answer "I'm not digging right now". Fake body, scripted LLM.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { bodyNowLine } from "../../body/bodyNow";
import type { Observation } from "../../body/observe";
import { TaskAgent } from "../agent";
import { FakeLlmClient } from "../llm/fakeClient";
import type { LlmClient, LlmRequest } from "../llm/types";
import { MemoryStore } from "../memory/store";
import { renderObservation } from "../render";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import { fakeBody, fakeObservation } from "../testing/fakeBody";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const HOLE = bodyNowLine({ kind: "shelter", hole: { x: 124, y: 61, z: 28 } });

/** The message of the chat turn that answers one line of Ada's, for a waiting bot that observes `seen`. */
async function chatMessage(seen: Partial<Observation>): Promise<string> {
  const body = fakeBody();
  body.username = () => "Bot";
  body.speak = async () => undefined;
  body.observe = () => fakeObservation(seen);
  const client = new FakeLlmClient([{ calls: [] }]);
  const requests: LlmRequest[] = [];
  const llm: LlmClient = { name: "fake:sync1", complete: (request) => (requests.push({ ...request, items: [...request.items] }), client.complete(request)) };
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-sync1-test-"));
  const agent = new TaskAgent({ llm, body, memory: MemoryStore.open(root, "w"), tasks: TaskStore.open(root, "w", "Bot"), queue: TaskQueue.open(root, "w", "Bot"), owners: ["Ada"], pollMs: 15, checkIntervalMs: 10 });
  const running = agent.run();
  try {
    await sleep(40);
    body.addEvent({ type: "heard", from: "Ada", text: "why are you digging yourself in", whisper: true });
    const deadline = Date.now() + 5000;
    while (requests.length === 0) {
      if (Date.now() > deadline) throw new Error("no chat turn within 5 s");
      await sleep(10);
    }
  } finally {
    agent.stop();
    await running;
  }
  const last = requests[0].items[requests[0].items.length - 1];
  return last.type === "user" ? last.text : "";
}

test("sync1: the observation's line stands under health and food, and only when the body does something", () => {
  const plain = renderObservation(fakeObservation({}));
  assert.doesNotMatch(plain, /Your body now/);
  const dug = renderObservation(fakeObservation({ bodyNow: HOLE }));
  const lines = dug.split("\n");
  assert.equal(lines[1], "Health 20/20, food 20/20.");
  assert.equal(lines[2], HOLE);
  // Without the line the text is the old one, line for line.
  assert.equal(lines.filter((l) => l !== HOLE).join("\n"), plain);
});

test("sync1: the chat facts' doing line says what the body does now (2026-12-07: dug in while it waited)", async () => {
  const message = await chatMessage({ position: { x: 124.5, y: 61, z: 28.5 }, time: { ticks: 14000, phase: "night" }, bodyNow: HOLE });
  // The game check (w24-night-hole-chat): with "doing: nothing" before it, "what are you doing right now?" was answered "I'm not
  // doing anything right now" (4 of 6 in the series); so no "nothing" while the body does something (6 of 6 named the hole).
  assert.ok(message.includes(`\n- doing: no task, so only what your body does by itself: ${HOLE}\n`), message);
});

test("sync1: with the body doing nothing the doing line is the old one", async () => {
  const message = await chatMessage({});
  assert.ok(message.includes("\n- doing: nothing; waiting for a task\n"), message);
  assert.doesNotMatch(message, /Your body now/);
});
