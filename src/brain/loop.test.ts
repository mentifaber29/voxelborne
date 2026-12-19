import assert from "node:assert/strict";
import { test } from "node:test";
import { FakeLlmClient, callTool, lastToolResult, type FakeTurn } from "./llm/fakeClient";
import type { ConversationItem, ToolResultItem } from "./llm/types";
import { Brain, type BrainOptions } from "./loop";
import { LockBusyError } from "./memory/files";
import { MemoryStore } from "./memory/store";
import { NO_TOOL_REMINDER, SYSTEM_PROMPT } from "./prompt";
import { fakeBody, type FakeBody, type ProgramBehaviour } from "./testing/fakeBody";

const PICKAXE = { type: "inventory", item: "wooden_pickaxe", min: 1 };

function setup(script: FakeTurn[], behaviour?: ProgramBehaviour, options: Partial<BrainOptions> = {}) {
  const llm = new FakeLlmClient(script);
  const body = fakeBody(behaviour);
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const brain = new Brain({ llm, body, goal: "Obtain a wooden pickaxe.", trace: (type, data) => traces.push({ type, data }), checkIntervalMs: 20, ...options });
  return { llm, body, brain, traces };
}

const results = (items: readonly ConversationItem[]): ToolResultItem[] => items.filter((i): i is ToolResultItem => i.type === "tool_result");

test("plans, runs a program, has the plan checked and finishes", async () => {
  const { llm, body, brain, traces } = setup(
    [
      callTool("update_plan", { steps: [{ title: "Craft a wooden pickaxe", status: "in_progress", done_when: PICKAXE }] }, { usage: { inputTokens: 5000, cachedInputTokens: 0, outputTokens: 200 } }),
      callTool("run_program", { code: "await mc.craft('wooden_pickaxe'); return mc.inventory();", timeout_seconds: 60 }, { usage: { inputTokens: 5400, cachedInputTokens: 4800, outputTokens: 300 } }),
      callTool("finish", { success: true, summary: "Crafted a wooden pickaxe." }, { usage: { inputTokens: 6500, cachedInputTokens: 5300, outputTokens: 50 } })
    ],
    (_code, world) => {
      world.inventory.wooden_pickaxe = 1;
      return { value: { wooden_pickaxe: 1 }, logs: ["crafted"] };
    }
  );

  const result = await brain.run();
  assert.equal(result.outcome, "finished");
  assert.equal(result.success, true);
  assert.equal(result.summary, "Crafted a wooden pickaxe.");
  assert.equal(result.turns, 3);
  assert.deepEqual(result.usage, { llmCalls: 3, inputTokens: 16900, cachedInputTokens: 10100, outputTokens: 550 });
  assert.deepEqual(brain.usage(), result.usage);

  assert.deepEqual(body.programs, [{ code: "await mc.craft('wooden_pickaxe'); return mc.inventory();", timeoutMs: 60000, helpers: ["pickUpAround", "searchFortress"], standstill: true }], "every program has the built-in helpers (10k: and the standstill watch)");
  const [plan, program, finish] = results(brain.conversation).map((r) => r.output);
  assert.match(plan, /1\. \[in progress\] Craft a wooden pickaxe \(check: inventory wooden_pickaxe 0\/1\)/);
  assert.match(program, /^status: ok/);
  assert.match(program, /returned: \{"wooden_pickaxe":1\}/);
  assert.match(program, /logs \(1\):\n {2}crafted/);
  assert.match(program, /step 1 "Craft a wooden pickaxe" is now done \(inventory wooden_pickaxe 1\/1\)/);
  assert.match(program, /Inventory \(36 free slots\): wooden_pickaxe 1\./);
  assert.equal(finish, "The run ends here.");
  assert.equal(brain.plan.current[0].status, "done");

  // Every request carries the stable system prompt, the tools and the whole conversation so far.
  assert.equal(llm.requests.length, 3);
  for (const request of llm.requests) {
    assert.equal(request.system, SYSTEM_PROMPT);
    assert.deepEqual(request.tools.map((t) => t.name), ["run_program", "update_plan", "observe", "finish", "save_place", "save_note", "save_helper", "recall"]);
  }
  const [first, second, third] = llm.requests;
  assert.equal(first.items.length, 1);
  assert.equal(first.items[0].type, "user");
  assert.match((first.items[0] as { text: string }).text, /^Goal: Obtain a wooden pickaxe\.\n/);
  assert.deepEqual(second.items.slice(0, first.items.length), first.items, "the conversation only grows at the end");
  assert.deepEqual(third.items.slice(0, second.items.length), second.items);
  assert.deepEqual(third.items.map((i) => i.type), ["user", "tool_call", "tool_result", "tool_call", "tool_result"]);

  // The trace has one record per turn and per tool call, with the rendered result; and (ov1) the
  // stored plan after each change of a step's status, for the overlay.
  assert.deepEqual(traces.map((t) => t.type), ["brain_start", "brain_llm", "plan_now", "brain_tool", "brain_llm", "plan_now", "brain_tool", "brain_llm", "brain_tool", "brain_end"]);
  assert.deepEqual(traces.filter((t) => t.type === "plan_now").map((t) => t.data), [
    { steps: [{ title: "Craft a wooden pickaxe", status: "in_progress" }], current: 0 },
    { steps: [{ title: "Craft a wooden pickaxe", status: "done" }], current: null }
  ]);
  const programTrace = traces.find((t) => t.type === "brain_tool" && t.data.tool === "run_program");
  assert.equal(programTrace?.data.result, program);
  assert.deepEqual((programTrace?.data.arguments as { timeout_seconds: number }).timeout_seconds, 60);
  assert.deepEqual(traces[4].data.usage, { inputTokens: 5400, cachedInputTokens: 4800, outputTokens: 300 });
  assert.equal(traces[0].data.system, SYSTEM_PROMPT);
});

test("an answer without a tool call gets one reminder; a second one ends the run", async () => {
  const { llm, brain } = setup([{ text: "I will now think about trees." }, { text: "Still thinking." }]);
  const result = await brain.run();
  assert.equal(result.outcome, "gave_up");
  assert.equal(result.success, false);
  assert.match(result.summary, /Still thinking/);
  const reminder = llm.requests[1].items.at(-1);
  assert.deepEqual(reminder, { type: "user", text: NO_TOOL_REMINDER });
});

test("the reminder count starts over after a tool call", async () => {
  const { brain } = setup([{ text: "hm" }, callTool("observe"), { text: "hm again" }, callTool("finish", { success: false, summary: "no trees" })]);
  const result = await brain.run();
  assert.equal(result.outcome, "finished");
  assert.equal(result.summary, "no trees");
});

test("a cut-off answer is named in the reminder", async () => {
  const { llm, brain } = setup([{ incomplete: "max_output_tokens" }, callTool("finish", { success: false, summary: "x" })]);
  await brain.run();
  const reminder = llm.requests[1].items.at(-1) as { text: string };
  assert.match(reminder.text, /cut off \(max_output_tokens\)/);
});

test("bad arguments, unknown tools and invalid plans come back as errors and the run goes on", async () => {
  const { brain, body } = setup([
    { calls: [{ name: "run_program", rawArguments: "{not json" }] },
    callTool("teleport", { x: 1 }),
    callTool("run_program", { code: "  ", timeout_seconds: null }),
    callTool("update_plan", { steps: [{ title: "x", status: "started", done_when: null }] }),
    callTool("update_plan", { steps: [{ title: "x", status: "pending", done_when: { type: "inventory", item: "stick" } }] }),
    callTool("finish", { success: "yes" }),
    callTool("finish", { success: false, summary: "giving up" })
  ]);
  const result = await brain.run();
  assert.equal(result.outcome, "finished");
  const outputs = results(brain.conversation).map((r) => r.output);
  assert.match(outputs[0], /^error: the arguments are not valid JSON/);
  assert.match(outputs[1], /^error: there is no tool "teleport"\. The tools are run_program, update_plan, observe, finish, save_place, save_note, save_helper, recall\./);
  assert.match(outputs[2], /^error: run_program needs code/);
  assert.match(outputs[3], /^error: steps\[0\]\.status must be one of pending, in_progress, done/);
  assert.match(outputs[4], /^error: steps\[0\]\.done_when\.min must be a number >= 0/);
  assert.match(outputs[5], /^error: finish needs success/);
  assert.equal(body.programs.length, 0);
  assert.equal(brain.plan.current.length, 0, "an invalid plan stores nothing");
});

test("a step marked done whose condition does not hold is reported as not done", async () => {
  const { brain } = setup([
    callTool("update_plan", {
      steps: [
        { title: "Get logs", status: "done", done_when: { type: "inventory", item: "*_log", min: 3 } },
        { title: "Look around", status: "done", done_when: null }
      ],
      criterion: "I have looked all around"
    }),
    callTool("finish", { success: false, summary: "x" })
  ]);
  await brain.run();
  const output = results(brain.conversation)[0].output;
  assert.match(output, /1\. \[NOT DONE\] Get logs: you marked it done, but its check fails: inventory \*_log 0\/3\. Kept as in progress\./);
  assert.match(output, /2\. \[done\] Look around \(no check\)/);
  assert.equal(brain.plan.current[0].status, "in_progress");
  assert.equal(brain.plan.current[1].status, "done");
});

test("a condition that held while the program ran counts, although the program used the items up", async () => {
  const { brain } = setup(
    [
      callTool("update_plan", {
        steps: [
          { title: "Get 3 logs", status: "in_progress", done_when: { type: "inventory", item: "*_log", min: 3 } },
          { title: "Craft planks", status: "pending", done_when: { type: "inventory", item: "*_planks", min: 12 } }
        ]
      }),
      callTool("run_program", { code: "collect and craft", timeout_seconds: null }),
      callTool("update_plan", {
        steps: [
          { title: "Get 3 logs", status: "done", done_when: { type: "inventory", item: "*_log", min: 3 } },
          { title: "Craft planks", status: "done", done_when: { type: "inventory", item: "*_planks", min: 12 } }
        ]
      }),
      callTool("finish", { success: true, summary: "planks" })
    ],
    async (_code, world) => {
      world.inventory.oak_log = 3;
      await world.sleep(120);
      delete world.inventory.oak_log;
      world.inventory.oak_planks = 12;
      return {};
    }
  );
  await brain.run();
  const [, program, replan] = results(brain.conversation).map((r) => r.output);
  assert.match(program, /step 1 "Get 3 logs" is now done \(inventory \*_log 3\/3\); step 2 "Craft planks" is now done/);
  assert.match(replan, /1\. \[done\] Get 3 logs \(check held earlier: inventory \*_log 0\/3\)/);
  assert.match(replan, /2\. \[done\] Craft planks \(check holds: inventory \*_planks 12\/12\)/);
});

test("finish in the same answer as run_program is refused until the result was read", async () => {
  const { brain, body } = setup([
    {
      calls: [
        { name: "run_program", args: { code: "return 1", timeout_seconds: null } },
        { name: "finish", args: { success: true, summary: "done" } }
      ]
    },
    callTool("finish", { success: true, summary: "now really" })
  ]);
  const result = await brain.run();
  assert.equal(result.summary, "now really");
  assert.equal(body.programs.length, 1);
  const outputs = results(brain.conversation).map((r) => r.output);
  assert.equal(outputs.length, 3, "every call gets a result");
  assert.match(outputs[1], /^error: finish was called in the same answer as run_program/);
});

test("calls after finish in the same answer are skipped", async () => {
  const { brain, body } = setup([
    {
      calls: [
        { name: "finish", args: { success: false, summary: "stop" } },
        { name: "run_program", args: { code: "return 1", timeout_seconds: null } }
      ]
    }
  ]);
  const result = await brain.run();
  assert.equal(result.outcome, "finished");
  assert.equal(body.programs.length, 0);
  assert.match(results(brain.conversation)[1].output, /^skipped/);
});

test("program time limits default to 120 s and stay within 5..600 s", async () => {
  const { brain, body } = setup([
    callTool("run_program", { code: "a", timeout_seconds: null }),
    callTool("run_program", { code: "b", timeout_seconds: 2 }),
    callTool("run_program", { code: "c", timeout_seconds: 5000 }),
    callTool("finish", { success: false, summary: "x" })
  ]);
  await brain.run();
  assert.deepEqual(body.programs.map((p) => p.timeoutMs), [120000, 5000, 600000]);
});

test("events since the last result are reported, player chat is left out", async () => {
  let body!: FakeBody;
  const { brain, body: created } = setup([
    () => {
      body.addEvent({ type: "damage", amount: 2, health: 18 });
      body.addEvent({ type: "damage", amount: 1, health: 17 });
      body.addEvent({ type: "chat", message: "<Bot> hello there", source: "chat" });
      body.addEvent({ type: "chat", message: "Bot has made the advancement [Getting Wood]", source: "system" });
      return callTool("observe");
    },
    (request) => {
      assert.match(lastToolResult(request), /Events since the last result:\n {2}- took 3 damage in 2 hits, health 17\/20\n {2}- server: Bot has made the advancement \[Getting Wood\]/);
      assert.doesNotMatch(lastToolResult(request), /hello there/);
      // Something happens while the model thinks; the next result reports it.
      body.addEvent({ type: "reflex", name: "defend", detail: "attacked by zombie; killed zombie" });
      return callTool("run_program", { code: "return 1", timeout_seconds: null });
    },
    (request) => {
      const output = lastToolResult(request);
      assert.match(output, /reflex defend: attacked by zombie; killed zombie/);
      assert.doesNotMatch(output, /Getting Wood/, "events are reported once");
      return callTool("finish", { success: false, summary: "x" });
    }
  ]);
  body = created;
  const result = await brain.run();
  assert.equal(result.outcome, "finished");
});

test("events before the run started are not reported", async () => {
  const llm = new FakeLlmClient([callTool("observe"), callTool("finish", { success: false, summary: "x" })]);
  const body = fakeBody();
  body.addEvent({ type: "damage", amount: 5, health: 15 });
  const brain = new Brain({ llm, body, goal: "g" });
  await brain.run();
  assert.doesNotMatch(results(brain.conversation)[0].output, /damage/);
});

test("an interrupted program is explained as such", async () => {
  const { brain } = setup(
    [callTool("run_program", { code: "long", timeout_seconds: null }), callTool("finish", { success: false, summary: "x" })],
    (_code, world) => {
      world.addEvent({ type: "reflex", name: "flee", detail: "creeper 4 blocks away; got 15 blocks away" });
      return { status: "interrupted", error: { code: "aborted", message: "the program was interrupted: reflex flee: creeper 4 blocks away" } };
    }
  );
  await brain.run();
  const output = results(brain.conversation)[0].output;
  assert.match(output, /^status: interrupted/);
  assert.match(output, /error: aborted: the program was interrupted: reflex flee/);
  assert.match(output, /stopped from outside, usually by a reflex/);
  assert.match(output, /reflex flee: creeper 4 blocks away; got 15 blocks away/);
});

test("10k: a program the standstill watch cut wakes the model with the wake-up, not the reflex's hint", async () => {
  const report = { seconds: 30, moved: 0, position: { x: 3304, y: 71, z: 8143 }, dimension: "overworld", calls: ["gatherFood"], programSeconds: 168, lastLine: { text: "gather_food: no path (the pathfinder found no move from here)", secondsAgo: 31 } };
  const { brain, llm } = setup(
    [callTool("run_program", { code: "await mc.gatherFood({meals:64})", timeout_seconds: 600 }), callTool("observe"), callTool("finish", { success: false, summary: "x" })],
    () => ({
      status: "interrupted",
      error: { code: "aborted", message: "the program was interrupted: standstill: the bot stood still 30 s (moved 0.0 blocks) at (3304, 71, 8143) in the overworld in mc.gatherFood, outside any wait of its own; its last line 31 s before: gather_food: no path (the pathfinder found no move from here) (a reflex word)" },
      standstill: report
    })
  );
  await brain.run();
  const output = results(brain.conversation)[0].output;
  assert.match(output, /^status: interrupted/);
  assert.match(output, /error: aborted: the program was interrupted: standstill: the bot stood still 30 s/);
  assert.match(output, /Woken by the standstill watch: the bot stood still 30 s in mc\.gatherFood/);
  assert.doesNotMatch(output, /stopped from outside, usually by a reflex/, "not the reflex's hint, though its last line says reflex");
  assert.equal(llm.requests.length >= 2, true, "the model asked again at once with the result");
});

test("the turn limit ends the run", async () => {
  const { brain } = setup([callTool("observe"), callTool("observe"), callTool("observe")], undefined, { limits: { maxTurns: 2 } });
  const result = await brain.run();
  assert.equal(result.outcome, "limit");
  assert.match(result.summary, /turn limit of 2/);
  assert.equal(result.turns, 2);
});

test("the token limit ends the run", async () => {
  const { brain } = setup([callTool("observe", {}, { usage: { inputTokens: 900, outputTokens: 200 } }), callTool("observe")], undefined, { limits: { maxTokens: 1000 } });
  const result = await brain.run();
  assert.equal(result.outcome, "limit");
  assert.match(result.summary, /token limit of 1000 reached \(1100 used\)/);
});

test("the wall clock caps the program time and ends the run", async () => {
  const { brain, body } = setup(
    [callTool("run_program", { code: "slow", timeout_seconds: 600 }), callTool("observe")],
    async (_code, world) => {
      await world.sleep(150);
      return {};
    },
    { limits: { maxWallMs: 100 } }
  );
  const result = await brain.run();
  assert.equal(result.outcome, "limit");
  assert.match(result.summary, /time limit/);
  assert.ok(body.programs[0].timeoutMs <= 1000, `program time limit ${body.programs[0].timeoutMs}`);
});

test("stop() during a program interrupts it and ends the run", async () => {
  const { brain, body } = setup(
    [callTool("run_program", { code: "forever", timeout_seconds: 600 }), callTool("observe")],
    async (_code, world) => {
      await world.sleep(60000);
      return {};
    }
  );
  const running = brain.run();
  await new Promise((resolve) => setTimeout(resolve, 30));
  brain.stop("the run ended");
  const result = await running;
  assert.equal(result.outcome, "stopped");
  assert.deepEqual(body.interrupts, ["the run ended"]);
  assert.match(results(brain.conversation)[0].output, /^status: interrupted/);
});

test("stop() during an LLM call ends the run without an error", async () => {
  let release!: () => void;
  const { brain } = setup([
    (request) =>
      new Promise((_, reject) => {
        release = () => reject(new Error("aborted"));
        request.signal?.addEventListener("abort", () => release());
      })
  ]);
  const running = brain.run();
  await new Promise((resolve) => setTimeout(resolve, 20));
  brain.stop();
  const result = await running;
  assert.equal(result.outcome, "stopped");
  assert.equal(result.turns, 0);
});

test("an LLM failure rejects the run and is traced", async () => {
  const { brain, traces } = setup([
    () => {
      throw new Error("OpenAI request failed: 400 boom");
    }
  ]);
  await assert.rejects(brain.run(), /400 boom/);
  assert.equal(traces.at(-1)?.type, "brain_llm_error");
});

test("the cache key is passed with every request", async () => {
  const { llm, brain } = setup([callTool("observe"), callTool("finish", { success: false, summary: "x" })], undefined, { cacheKey: "run-42" });
  await brain.run();
  assert.deepEqual(llm.requests.map((r) => r.cacheKey), ["run-42", "run-42"]);
});

test("reasoning notes and assistant text show up in the trace", async () => {
  const { brain, traces } = setup([{ reasoning: "Trees are close.", text: "Going for the tree.", calls: [{ name: "finish", args: { success: false, summary: "x" } }] }]);
  await brain.run();
  const turn = traces.find((t) => t.type === "brain_llm");
  assert.deepEqual(turn?.data.notes, ["Trees are close."]);
  assert.equal(turn?.data.text, "Going for the tree.");
  // Opaque items stay in the conversation, in order, for replay.
  assert.deepEqual(brain.conversation.slice(1, 4).map((i) => i.type), ["opaque", "assistant_text", "tool_call"]);
});

test("a condition is checked the moment the inventory changes, not only on the timer", async () => {
  const { brain } = setup(
    [
      callTool("update_plan", { steps: [{ title: "Get 3 logs", status: "in_progress", done_when: { type: "inventory", item: "*_log", min: 3 } }] }),
      callTool("run_program", { code: "collect and craft at once", timeout_seconds: null }),
      callTool("finish", { success: true, summary: "x" })
    ],
    (_code, world) => {
      // The logs exist for no time at all before a craft uses them up.
      world.inventory.oak_log = 3;
      world.inventoryChanged();
      delete world.inventory.oak_log;
      world.inventory.oak_planks = 12;
      world.inventoryChanged();
      return {};
    },
    { checkIntervalMs: 60000 }
  );
  await brain.run();
  assert.match(results(brain.conversation)[1].output, /step 1 "Get 3 logs" is now done \(inventory \*_log 3\/3\)/);
});

test("a busy memory lock after a program and at the start leaves the result and the task alone (5e part 0)", async () => {
  const memory = MemoryStore.inMemory();
  const save = memory.savePlace.bind(memory);
  let busy = 2;
  memory.savePlace = ((input) => {
    if (busy-- > 0) throw new LockBusyError("memory.json is locked by another process");
    return save(input);
  }) as typeof memory.savePlace;
  const outputs: string[] = [];
  const { body, brain, traces } = setup(
    [
      callTool("run_program", { code: "craft", timeout_seconds: 60 }),
      (request) => {
        outputs.push(lastToolResult(request));
        return callTool("finish", { success: true, summary: "made it", criterion_observed: "inventory has wooden_pickaxe 1" });
      }
    ],
    (code, world) => {
      world.addEvent({ type: "placed", block: "crafting_table", position: { x: 1, y: 64, z: 1 }, dimension: "overworld" });
      world.inventory.wooden_pickaxe = 1;
      return { logs: ["crafted"] };
    },
    { memory }
  );
  body.addEvent({ type: "placed", block: "furnace", position: { x: 2, y: 64, z: 2 }, dimension: "overworld" });
  const result = await brain.run();
  assert.equal(result.outcome, "finished");
  assert.match(outputs[0], /^status: ok/, "the program's own result, not a tool error");
  assert.ok(traces.some((t) => t.type === "brain_lock_busy"));
  assert.ok(memory.places.some((p) => p.kind === "crafting_table"), "recorded once the lock was free");
});
