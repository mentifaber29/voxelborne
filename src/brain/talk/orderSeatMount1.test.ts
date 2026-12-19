// Round mount1 (docs/phases/mount1.md): the seat's two orders in chat. With an owner the order tool has the kinds mount
// and dismount (ORDER_SEAT); an agent with no owner, an eval run's, has the order as before and refuses them. The order's
// program is mc.mount with what the owner named, or with the owner (what they ride), and their own vehicle first.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { TaskAgent } from "../agent";
import { FakeLlmClient, callTool } from "../llm/fakeClient";
import { MemoryStore } from "../memory/store";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import { fakeBody, type FakeBody } from "../testing/fakeBody";
import { CODE_LINE } from "./desk";
import { orderProgram, orderRepeats } from "./orders";
import { ORDER, ORDER_SEAT, TALK_TOOLS } from "./tools";

async function until(test: () => boolean, ms = 4000): Promise<void> {
  const end = Date.now() + ms;
  while (!test() && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
  assert.ok(test(), "waited for it in vain");
}

test("mount1 orderProgram: what the owner named, else the owner (what they ride), their own vehicle first; off again; once each", () => {
  assert.equal(orderProgram({ player: "Ada", kind: "mount" }), 'return await mc.mount("Ada", { with: "Ada" });');
  assert.equal(orderProgram({ player: "Ada", kind: "mount", item: "boat" }), 'return await mc.mount("boat", { with: "Ada" });');
  assert.equal(orderProgram({ player: "Ada", kind: "dismount" }), "return await mc.dismount();");
  assert.equal(orderRepeats({ player: "Ada", kind: "mount" }), 1);
  assert.equal(orderRepeats({ player: "Ada", kind: "dismount" }), 1);
});

test("mount1 the tool: the seat's kinds only in ORDER_SEAT, everything else of the order as it was; the acks are code lines", () => {
  const kinds = (tool: typeof ORDER): string[] => ((tool.parameters as { properties: { kind: { enum: string[] } } }).properties.kind.enum);
  assert.deepEqual(kinds(ORDER), ["come", "follow", "wait", "give"]);
  assert.deepEqual(kinds(ORDER_SEAT), ["come", "follow", "wait", "give", "mount", "dismount"]);
  assert.equal(ORDER_SEAT.name, ORDER.name);
  assert.ok(TALK_TOOLS.includes(ORDER) && !TALK_TOOLS.includes(ORDER_SEAT), "the tools every context has keep the order as it was");
  for (const line of ["Getting in with you.", "Getting onto the horse.", "Getting off."]) assert.ok(CODE_LINE.test(line), line);
});

interface Place {
  body: FakeBody;
  llm: FakeLlmClient;
  agent: TaskAgent;
  root: string;
  spoken: string[];
}

function place(owners: string[], answer: ReturnType<typeof callTool>): Place {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-mount1-order-"));
  const spoken: string[] = [];
  const body: FakeBody = fakeBody(() => ({}));
  body.username = () => "Toby";
  body.speak = async (to, text) => {
    spoken.push(text);
    body.addEvent({ type: "said", text, to });
  };
  body.onlinePlayers = () => ["Toby", "Ada"];
  body.isOnline = () => true;
  const llm = new FakeLlmClient([answer, { text: "" }, { text: "" }, { text: "" }]);
  const agent = new TaskAgent({ llm, body, memory: MemoryStore.open(root, "w"), tasks: TaskStore.open(root, "w", "Toby"), queue: TaskQueue.open(root, "w", "Toby"), owners, pollMs: 15, checkIntervalMs: 10, trace: () => {} });
  return { body, llm, agent, root, spoken };
}

const orderOf = (p: Place): unknown => p.llm.requests[0].tools.find((t) => t.name === "order");

test("mount1: an owner's \"get in\" is the order mount: acked in chat, run as mc.mount with the owner's own vehicle first", async () => {
  const p = place(["Ada"], callTool("order", { player: "Ada", kind: "mount", item: "boat", count: null }));
  const running = p.agent.run();
  try {
    await new Promise((r) => setTimeout(r, 40));
    p.body.addEvent({ type: "heard", from: "Ada", text: "I'm in the boat, get in", whisper: true });
    await until(() => p.body.programs.length === 1);
    assert.deepEqual(orderOf(p), ORDER_SEAT, "with an owner the order has the seat's kinds");
    assert.deepEqual(p.body.programs.map((x) => x.code), ['return await mc.mount("boat", { with: "Ada" });']);
    assert.ok(p.spoken.includes("Getting onto the boat."), JSON.stringify(p.spoken));
  } finally {
    p.agent.stop();
    await running.catch(() => {});
    fs.rmSync(p.root, { recursive: true, force: true });
  }
});

test("mount1: with no owner the order is as before the round, and the seat's kinds are refused", async () => {
  const p = place([], callTool("order", { player: "Ada", kind: "mount", item: null, count: null }));
  const running = p.agent.run();
  try {
    await new Promise((r) => setTimeout(r, 40));
    p.body.addEvent({ type: "heard", from: "Ada", text: "Toby get in", whisper: true });
    await until(() => p.llm.requests.length >= 1);
    assert.deepEqual(orderOf(p), ORDER, "no owner: the order as before");
    await new Promise((r) => setTimeout(r, 150));
    assert.deepEqual(p.body.programs, [], "nothing run");
  } finally {
    p.agent.stop();
    await running.catch(() => {});
    fs.rmSync(p.root, { recursive: true, force: true });
  }
});
