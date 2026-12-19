// Memory, deaths and compaction in the agent loop, with the scripted LLM and a fake body.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FakeLlmClient, callTool, lastToolResult, type FakeAnswer } from "./llm/fakeClient";
import type { LlmRequest, ToolResultItem, UserItem } from "./llm/types";
import { Brain } from "./loop";
import { MemoryStore } from "./memory/store";
import { SAVE_BEFORE_COMPACTION, SUMMARY_INSTRUCTION } from "./prompt";
import { DEATH_HINT } from "./render";
import { fakeBody } from "./testing/fakeBody";

const outputs = (brain: Brain): string[] => brain.conversation.filter((i): i is ToolResultItem => i.type === "tool_result").map((i) => i.output);
const lastUser = (request: LlmRequest): string => {
  for (let i = request.items.length - 1; i >= 0; i--) {
    const item = request.items[i];
    if (item.type === "user") return item.text;
  }
  return "";
};

test("memory: the digest opens the run, saved helpers reach programs, saved places show up in observations", async () => {
  const memory = MemoryStore.inMemory();
  memory.savePlace({ name: "home", kind: "base", position: { x: 20, y: 64, z: -3 }, dimension: "overworld", note: "chest with food" });
  memory.saveNote("iron", "iron in the cliff east of home");
  const llm = new FakeLlmClient([
    callTool("save_helper", { name: "getLogs", description: "collects n logs", code: "async (n) => mc.collect('*_log', n)" }),
    callTool("run_program", { code: "return await helpers.getLogs(2);", timeout_seconds: null }),
    callTool("save_place", { name: "tree spot", kind: "resource", position: null, note: "birch" }),
    callTool("recall", { query: "iron" }),
    callTool("observe"),
    callTool("finish", { success: false, summary: "x" })
  ]);
  const body = fakeBody();
  const brain = new Brain({ llm, body, goal: "Get logs.", memory });
  await brain.run();

  const first = (llm.requests[0].items[0] as UserItem).text;
  assert.match(first, /^Goal: Get logs\.\n\nMemory \(kept across contexts; recall searches all of it\):\nPlaces, nearest first:\n- home \[base\] \(20, 64, -3\) 10 m E: chest with food\n/);
  assert.match(first, /- iron: iron in the cliff east of home/);
  assert.match(first, /Known places within 64: home \[base\] 10 m E\./, "the first observation lists known places");

  assert.deepEqual(body.programs[0].helpers, ["getLogs", "pickUpAround", "searchFortress"], "the saved helper, then the built-in ones");
  const [helper, , place, recall, observation] = outputs(brain);
  assert.equal(helper, "Saved helper getLogs; programs call it as helpers.getLogs(...).");
  assert.equal(place, 'Saved place "tree spot" [resource] at (10, 64, -4) in overworld.');
  assert.equal(recall, "note iron (just now): iron in the cliff east of home");
  assert.match(observation, /Known places within 64: tree spot \[resource\] here; home \[base\] 10 m E\./);
  assert.deepEqual(memory.places.map((p) => p.name), ["home", "tree spot"]);
});

test("a death is recorded in memory and the result says what to weigh", async () => {
  const memory = MemoryStore.inMemory();
  const body = fakeBody((_code, world) => {
    world.addEvent({ type: "damage", amount: 19, health: 1 });
    world.addEvent({ type: "death", position: { x: 40, y: 12, z: -7 }, dimension: "overworld", carried: { iron_pickaxe: 1, raw_iron: 5 } });
    world.addEvent({ type: "respawn", position: { x: 0, y: 70, z: 0 }, dimension: "overworld" });
    world.inventory = {};
    return {
      status: "interrupted",
      error: { code: "aborted", message: "the program was interrupted: the bot died at (40, 12, -7) in overworld and respawned at (0, 70, 0)." },
      death: { position: { x: 40, y: 12, z: -7 }, dimension: "overworld", carried: { iron_pickaxe: 1, raw_iron: 5 }, respawnedAt: { x: 0, y: 70, z: 0 } }
    };
  });
  const llm = new FakeLlmClient([
    callTool("run_program", { code: "await mc.digDown(10);", timeout_seconds: 300 }),
    (request) => {
      assert.match(lastToolResult(request), /Known places within 64: death at 40,12,-7 \[death\]/);
      assert.match(lastToolResult(request), /Your things from the death 0 s ago at \(40, 12, -7\), [^:]+ from here: raw_iron 5, iron_pickaxe 1\. They lie there for about (4 min 59 s|5 min 0 s) more/);
      return callTool("finish", { success: false, summary: "x" });
    },
    (request) => {
      // A give-up after a death with the time left is held, with the numbers (6e: every one, the respawn a fresh start).
      assert.match(lastToolResult(request), /^Not ended: you give up after a death with \d+ min of this task's time left \(1 death so far\)\. You died 0 s ago; your things \(raw_iron 5, iron_pickaxe 1\) lie at \(40, 12, -7\) for about (4 min 59 s|5 min 0 s) more\./);
      return callTool("finish", { success: true, summary: "rebuilt from the respawn" });
    }
  ]);
  const brain = new Brain({ llm, body, goal: "Mine.", memory });
  await brain.run();
  const result = outputs(brain)[0];
  assert.match(result, /^status: interrupted/);
  assert.match(result, /the bot died at \(40, 12, -7\) in overworld and respawned at \(0, 70, 0\)/);
  assert.ok(result.includes(DEATH_HINT));
  assert.match(result, /DIED at \(40, 12, -7\) in overworld, carrying raw_iron 5, iron_pickaxe 1/);
  const death = memory.places.find((p) => p.kind === "death");
  assert.equal(death?.name, "death at 40,12,-7");
  assert.match(death?.note ?? "", /died carrying iron_pickaxe 1, raw_iron 5/);
});

test("compaction: one save turn, a summary, then a fresh conversation that carries plan, memory and situation", async () => {
  const memory = MemoryStore.inMemory();
  const body = fakeBody((_code, world) => {
    world.inventory.oak_log = (world.inventory.oak_log ?? 0) + 1;
    return {};
  });
  const big = { usage: { inputTokens: 60000, cachedInputTokens: 50000, outputTokens: 100 } };
  const llm = new FakeLlmClient([
    callTool("update_plan", { steps: [{ title: "Get a log", status: "in_progress", done_when: { type: "inventory", item: "*_log", min: 1 } }, { title: "Get ten logs", status: "pending", done_when: { type: "inventory", item: "*_log", min: 10 } }] }),
    callTool("run_program", { code: "collect", timeout_seconds: null }, big),
    // The save turn: memory tools run, anything else is skipped.
    (request) => {
      assert.equal(lastUser(request), SAVE_BEFORE_COMPACTION);
      assert.equal(request.parallelToolCalls, true);
      return {
        calls: [
          { name: "save_note", args: { topic: "trees", text: "birch forest north of spawn" } },
          { name: "run_program", args: { code: "x", timeout_seconds: null } }
        ]
      };
    },
    (request) => {
      assert.equal(lastUser(request), SUMMARY_INSTRUCTION);
      assert.equal(request.toolChoice, "none");
      return { text: "Done: one log. State: by the trees. Learned: collect works. Next: nine more logs." };
    },
    (request) => {
      assert.equal(request.items.length, 1, "the conversation starts over");
      return callTool("observe");
    },
    callTool("finish", { success: false, summary: "stopping" })
  ]);
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const brain = new Brain({ llm, body, goal: "Get ten logs.", memory, compactAtInputTokens: 50000, trace: (type, data) => traces.push({ type, data }) });
  const result = await brain.run();

  assert.equal(result.outcome, "finished");
  assert.equal(result.compactions, 1);
  assert.equal(result.turns, 6, "the save and summary turns count");
  assert.equal(body.programs.length, 1, "the program asked for in the save turn did not run");
  assert.equal(memory.notes[0].text, "birch forest north of spawn");

  const fresh = (llm.requests[4].items[0] as UserItem).text;
  assert.match(fresh, /^Goal: Get ten logs\.\n\nThis context was compacted \(compaction 1\)/);
  assert.match(fresh, /Summary of the run so far, written by you:\nDone: one log\. State: by the trees\./);
  // The plan says, for each step, what was and what is: a fresh context checks it against the world again.
  assert.match(fresh, /\n1\. \[done\] Get a log\. Was: held just now\. Now: holds \(inventory \*_log 1\/1\)\.\n2\. \[pending\] Get ten logs\. Was: never held\. Now: does NOT hold \(inventory \*_log 1\/10\)\./);
  assert.match(fresh, /- trees: birch forest north of spawn/);
  assert.match(fresh, /The situation now:\nPosition .*\n[\s\S]*Inventory \(36 free slots\): oak_log 1\./);
  assert.match(fresh, /Continue from here\.$/);
  // The plan object itself survived: the latched step is still done.
  assert.equal(brain.plan.current[0].status, "done");

  const compaction = traces.find((t) => t.type === "brain_compaction");
  assert.ok(compaction);
  assert.equal(compaction.data.inputTokens, 60000);
  assert.deepEqual(compaction.data.saved, ['Saved note on "trees".']);
  assert.equal(compaction.data.summary, "Done: one log. State: by the trees. Learned: collect works. Next: nine more logs.");
});

test("a long run passes the threshold again and again and still ends where it should", async () => {
  const memory = MemoryStore.inMemory();
  const body = fakeBody((_code, world) => {
    world.inventory.cobblestone = (world.inventory.cobblestone ?? 0) + 1;
    return { value: world.inventory.cobblestone };
  });
  const TARGET = 40;
  let summaries = 0;
  let maxItems = 0;
  // A model whose input grows with the conversation: 1,500 tokens per item.
  const model = (request: LlmRequest): FakeAnswer => {
    maxItems = Math.max(maxItems, request.items.length);
    const usage = { inputTokens: 1500 * request.items.length, cachedInputTokens: 1000 * request.items.length, outputTokens: 80 };
    const said = lastUser(request);
    if (said === SAVE_BEFORE_COMPACTION) return { usage, calls: [{ name: "save_note", args: { topic: "progress", text: `${body.inventory.cobblestone ?? 0} cobblestone so far` } }] };
    if (said === SUMMARY_INSTRUCTION) {
      summaries += 1;
      return { usage, text: `Summary ${summaries}: ${body.inventory.cobblestone ?? 0} cobblestone mined.` };
    }
    if ((body.inventory.cobblestone ?? 0) >= TARGET) return { usage, calls: [{ name: "finish", args: { success: true, summary: "40 cobblestone" } }] };
    if (request.items.length === 1 && !said.includes("compacted")) {
      return { usage, calls: [{ name: "update_plan", args: { steps: [{ title: "Mine 40 cobblestone", status: "in_progress", done_when: { type: "inventory", item: "cobblestone", min: TARGET } }] } }] };
    }
    return { usage, calls: [{ name: "run_program", args: { code: "mine one", timeout_seconds: null } }] };
  };
  const llm = new FakeLlmClient(Array.from({ length: 200 }, () => model));
  const brain = new Brain({ llm, body, goal: "Mine 40 cobblestone.", memory, compactAtInputTokens: 30000 });
  const result = await brain.run();

  assert.equal(result.outcome, "finished");
  assert.equal(result.success, true);
  assert.equal(body.programs.length, TARGET, "no program lost or repeated across compactions");
  assert.ok(result.compactions >= 3, `compactions: ${result.compactions}`);
  assert.equal(summaries, result.compactions);
  // Compaction starts at 20 items (30,000 tokens); the save and summary turns add a few more.
  assert.ok(maxItems <= 30, `the conversation stayed bounded (at most ${maxItems} items)`);
  assert.equal(brain.plan.current[0].status, "done");
  assert.equal(memory.notes.length, result.compactions, "one note per save turn");
  const lastFresh = llm.requests.filter((r) => r.items.length === 1).at(-1)?.items[0] as UserItem;
  assert.match(lastFresh.text, new RegExp(`compaction ${result.compactions}\\)`));
});

test("compaction is off with a threshold of 0, and a summary-less answer still works", async () => {
  const body = fakeBody();
  const big = { usage: { inputTokens: 500000, cachedInputTokens: 0, outputTokens: 1 } };
  const off = new Brain({ llm: new FakeLlmClient([callTool("observe", {}, big), callTool("finish", { success: false, summary: "x" })]), body, goal: "g", compactAtInputTokens: 0 });
  assert.equal((await off.run()).compactions, 0);

  const llm = new FakeLlmClient([callTool("observe", {}, big), { text: "" }, { calls: [{ name: "observe" }] }, callTool("finish", { success: false, summary: "x" })]);
  const brain = new Brain({ llm, body: fakeBody(), goal: "g", compactAtInputTokens: 1000 });
  const result = await brain.run();
  assert.equal(result.compactions, 1);
  assert.match((llm.requests[3].items[0] as UserItem).text, /No summary was written/);
});
