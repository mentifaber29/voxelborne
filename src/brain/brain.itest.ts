// Integration test: the agent loop against the real test server, with a scripted LLM that
// sends what a model would. Needs the server (npm run server:up). Run with: npm run test:body
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { openArena, type Arena } from "../body/testing/arena";
import { inventoryCount } from "../body/items";
import { brainBody } from "./brainBody";
import { FakeLlmClient, callTool, lastToolResult } from "./llm/fakeClient";
import { DIRECTOR_PROMPT, Director } from "./director";
import type { LlmRequest, ToolResultItem, UserItem } from "./llm/types";
import { Brain } from "./loop";
import { MemoryStore } from "./memory/store";
import { TaskStore } from "./tasks/store";
import { TaskQueue } from "./tasks/queue";
import { TaskAgent } from "./agent";
import { idleRoutine } from "./idle";

let arena: Arena;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

before(async () => {
  arena = await openArena("BrainTestBot");
});

after(async () => {
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** What a model would write for "make a wooden pickaxe" in a place with a few logs around. */
const WOODEN_PICKAXE_PROGRAM = `
const [tree] = mc.findBlocks("*_log", { maxDistance: 16 });
if (!tree) return "no logs";
for (let tries = 0; (mc.inventory()[tree.name] ?? 0) < 3 && tries < 6; tries++) {
  await mc.collect(tree.name, 1, { maxDistance: 16 });
}
log("logs", mc.inventory()[tree.name]);
await mc.craft(tree.name.replace(/_log$/, "_planks"), 12);
await mc.craft("crafting_table");
await mc.placeNearby("crafting_table");
await mc.craft("stick", 4);
await mc.craft("wooden_pickaxe");
return mc.inventory();
`;

test("a scripted model plans, crafts a wooden pickaxe through run_program, has the plan checked and finishes", async () => {
  // Four logs on the floor, a few blocks from the bot.
  for (const [dx, dz] of [[3, 0], [3, 1], [-3, 0], [0, 3]]) {
    const p = arena.at(dx, 0, dz);
    await arena.cmd(`setblock ${p.x} ${p.y} ${p.z} minecraft:oak_log`);
  }
  await sleep(500);

  const pickaxe = { type: "inventory", item: "wooden_pickaxe", min: 1 };
  const ingot = { type: "inventory", item: "iron_ingot", min: 1 };
  const llm = new FakeLlmClient([
    callTool("update_plan", {
      steps: [
        { title: "Collect 3 logs", status: "in_progress", done_when: { type: "inventory", item: "*_log", min: 3 } },
        { title: "Craft a wooden pickaxe", status: "pending", done_when: pickaxe },
        { title: "Smelt an iron ingot", status: "pending", done_when: ingot }
      ]
    }),
    (request) => {
      assert.match(lastToolResult(request), /1\. \[in progress\] Collect 3 logs \(check: inventory \*_log 0\/3\)/);
      return callTool("run_program", { code: WOODEN_PICKAXE_PROGRAM, timeout_seconds: 240 });
    },
    // The model claims everything is done; the harness checks.
    callTool("update_plan", {
      steps: [
        { title: "Collect 3 logs", status: "done", done_when: { type: "inventory", item: "*_log", min: 3 } },
        { title: "Craft a wooden pickaxe", status: "done", done_when: pickaxe },
        { title: "Smelt an iron ingot", status: "done", done_when: ingot }
      ]
    }),
    callTool("observe"),
    callTool("finish", { success: true, summary: "Crafted a wooden pickaxe." })
  ]);
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const brain = new Brain({ llm, body: brainBody(arena.body), goal: "Obtain a wooden pickaxe.", trace: (type, data) => traces.push({ type, data }) });

  const result = await brain.run();
  assert.equal(result.outcome, "finished");
  assert.equal(result.success, true);
  assert.equal(result.turns, 5);
  assert.equal(llm.turnsUsed, 5);
  assert.equal(inventoryCount(arena.bot, "wooden_pickaxe"), 1, "the pickaxe really is in the inventory");

  const outputs = brain.conversation.filter((i): i is ToolResultItem => i.type === "tool_result").map((i) => i.output);
  assert.equal(outputs.length, 5);
  const [, program, replan, observation] = outputs;

  // The program result: status, logs, the plan steps whose checks held meanwhile, the situation.
  assert.match(program, /^status: ok after \d+\.\d s/, program);
  assert.match(program, /logs \(1\):\n {2}logs 3/);
  assert.match(program, /returned: \{[^}]*"wooden_pickaxe":1/);
  assert.match(program, /step 1 "Collect 3 logs" is now done \(inventory \*_log 3\/3\)/);
  assert.match(program, /step 2 "Craft a wooden pickaxe" is now done \(inventory wooden_pickaxe 1\/1\)/);
  assert.match(program, /next: step 3 "Smelt an iron ingot"/);
  assert.match(program, /\nNow:\nPosition \(\d+(\.\d)?, 200, \d+(\.\d)?\) in overworld/);
  assert.match(program, /Inventory \(\d+ free slots\): [^\n]*wooden_pickaxe 1/);
  // old1 (docs/phases/old1.md): 19g's rule (the owner, 2026-12-03; src/body/tableKit.ts `placed`): a crafting table the program
  // places, the model's own too, is taken back after its use and carried; none stands near afterwards. Before 19g it stood.
  assert.match(program, /reflex station: the crafting table mc\.placeNearby put at \(-?\d+, \d+, -?\d+\), \d+ crafts? at it: took it back after its use/, "the placed table taken back after its use (19g)");
  assert.match(program, /Inventory \(\d+ free slots\): [^\n]*crafting_table 1/, "and carried again");
  assert.doesNotMatch(program, /crafting_table \d+ @/, "none stands among the blocks nearby");

  // Done means checked by code: the logs held earlier (they are planks now), the pickaxe holds,
  // the ingot was never there although the model said so.
  assert.match(replan, /1\. \[done\] Collect 3 logs \(check held earlier: inventory \*_log 0\/3\)/);
  assert.match(replan, /2\. \[done\] Craft a wooden pickaxe \(check holds: inventory wooden_pickaxe 1\/1\)/);
  assert.match(replan, /3\. \[NOT DONE\] Smelt an iron ingot: you marked it done, but its check fails: inventory iron_ingot 0\/1/);
  assert.deepEqual(brain.plan.current.map((s) => s.status), ["done", "done", "in_progress"]);

  assert.match(observation, /^Position .* in overworld/);

  // Every request replayed the whole conversation, and the trace holds every turn.
  assert.equal(llm.requests[4].items.filter((i) => i.type === "tool_result").length, 4);
  assert.deepEqual(traces.filter((t) => t.type === "brain_tool").map((t) => t.data.tool), ["update_plan", "run_program", "update_plan", "observe", "finish"]);
  assert.equal(traces.at(-1)?.type, "brain_end");
});

async function placeLogs(): Promise<void> {
  for (const [dx, dz] of [[3, 0], [3, 1], [-3, 0], [0, 3], [0, -3]]) {
    const p = arena.at(dx, 0, dz);
    await arena.cmd(`setblock ${p.x} ${p.y} ${p.z} minecraft:oak_log`);
  }
  await sleep(500);
}

const outputsOf = (brain: Brain): string[] => brain.conversation.filter((i): i is ToolResultItem => i.type === "tool_result").map((i) => i.output);

test("memory and compaction on the server: a saved helper runs, placed blocks are remembered, a chest is used, the context is compacted", async () => {
  await arena.reset();
  await placeLogs();
  await arena.cmd("give {bot} minecraft:chest 1");
  await sleep(500);
  const memory = MemoryStore.inMemory();
  const big = { usage: { inputTokens: 150000, cachedInputTokens: 140000, outputTokens: 200 } };
  const llm = new FakeLlmClient([
    callTool("update_plan", { steps: [{ title: "Craft a wooden pickaxe", status: "in_progress", done_when: { type: "inventory", item: "wooden_pickaxe", min: 1 } }] }),
    callTool("save_helper", { name: "woodenPickaxe", description: "logs to a wooden pickaxe, placing a table", code: `async () => {${WOODEN_PICKAXE_PROGRAM}}` }),
    callTool("run_program", { code: "return await helpers.woodenPickaxe();", timeout_seconds: 240 }, big),
    // Compaction: the save turn, then the summary.
    { calls: [{ name: "save_place", args: { name: "home", kind: "base", position: null, note: "where the pickaxe was made" } }] },
    { text: "Done: wooden pickaxe. State: at home with planks and a chest in the inventory. Next: store the planks." },
    (request) => {
      assert.equal(request.items.length, 1, "a fresh context after compaction");
      const fresh = (request.items[0] as UserItem).text;
      assert.match(fresh, /Summary of the run so far, written by you:\nDone: wooden pickaxe\./);
      assert.match(fresh, /- home \[base\]/);
      // old1: the table the program placed was taken back (19g), and memory hears of none taken back (docs/phases/19g.md, part 2);
      // the chest placed below is the placed block recorded without being asked.
      assert.doesNotMatch(fresh, /crafting_table at -?\d+,\d+,-?\d+ \[crafting_table\]/, "no record of a table taken back");
      assert.match(fresh, /helpers\.woodenPickaxe: logs to a wooden pickaxe/);
      return callTool("run_program", {
        code: `await mc.placeNearby("chest");\nconst stored = await mc.deposit({ oak_planks: "all" });\nreturn stored.chest.items;`,
        timeout_seconds: 60
      });
    },
    callTool("finish", { success: true, summary: "pickaxe made, planks stored" })
  ]);
  const toolResults: string[] = [];
  const trace = (type: string, data: Record<string, unknown>): void => {
    if (type === "brain_tool") toolResults.push(String(data.result));
  };
  const brain = new Brain({ llm, body: brainBody(arena.body), goal: "Make a wooden pickaxe and store the planks.", memory, compactAtInputTokens: 100000, trace });
  const result = await brain.run();

  assert.equal(result.outcome, "finished");
  assert.equal(result.compactions, 1);
  assert.equal(inventoryCount(arena.bot, "wooden_pickaxe"), 1);
  // After the compaction the conversation holds the new context only; the trace has every result.
  assert.equal(outputsOf(brain).length, 2);
  const outputs = toolResults;
  assert.match(outputs[2], /^status: ok/, outputs[2]);
  // The chest program returns what the chest holds: only planks.
  const chestRun = outputs.find((o) => /^status: ok[\s\S]*\nreturned: \{"oak_planks":\d+\}\n/.test(o));
  assert.ok(chestRun, outputs.join("\n---\n"));
  assert.match(chestRun, /Known places within 64: .*chest at/);
  assert.deepEqual(memory.places.map((p) => p.kind).sort(), ["base", "chest"]);
  assert.equal(inventoryCount(arena.bot, "oak_planks"), 0);
});

test("the director on the server: two milestones in two fresh workers, sharing memory", async () => {
  await arena.reset();
  await placeLogs();
  const memory = MemoryStore.inMemory();
  const director = new FakeLlmClient([
    callTool("set_milestones", {
      milestones: [
        { title: "Get a wooden pickaxe", instruction: "Logs, planks, table, sticks, pickaxe.", done_when: { type: "inventory", item: "wooden_pickaxe", min: 1 } },
        { title: "Have 8 sticks", instruction: "Craft sticks from the planks left.", done_when: { type: "inventory", item: "stick", min: 8 } }
      ]
    }),
    (request) => {
      assert.match(lastToolResult(request), /- DONE: check held: inventory wooden_pickaxe 1\/1/);
      return callTool("run_next");
    },
    (request) => {
      assert.match(lastToolResult(request), /Report on milestone 2 "Have 8 sticks".*\n- DONE: check held: inventory stick \d+\/8/);
      return callTool("finish", { success: true, summary: "both done" });
    }
  ]);
  // old1 (docs/phases/old1.md): before 19g the first worker's placed table stood and was recorded, and the second worker knew it
  // from memory. Since 19g (the owner, 2026-12-03) the table is taken back and carried, and memory hears of none taken back: what
  // the workers share is what the first saves for later milestones, as its prompt asks.
  const worker = new FakeLlmClient([
    callTool("run_program", { code: WOODEN_PICKAXE_PROGRAM, timeout_seconds: 240 }),
    callTool("save_place", { name: "workshop", kind: "base", position: null, note: "where the pickaxe was made" }),
    callTool("finish", { success: true, summary: "pickaxe" }),
    (request) => {
      const first = (request.items[0] as UserItem).text;
      assert.match(first, /Your milestone: 2\. Have 8 sticks/);
      assert.match(first, /- workshop \[base\] .*where the pickaxe was made/, "the second worker knows what the first saved");
      assert.match(first, /Inventory \(\d+ free slots\): [^\n]*crafting_table 1/, "the first worker's table was taken back and is carried (19g)");
      return callTool("run_program", {
        code: `await mc.collect("oak_log", 1, { maxDistance: 16 });\nawait mc.craft("oak_planks", 4);\nawait mc.craft("stick", 8);\nreturn mc.inventory();`,
        timeout_seconds: 90
      });
    },
    callTool("finish", { success: true, summary: "sticks" })
  ]);
  const llm = { name: "fake:routed", complete: (request: LlmRequest) => (request.system === DIRECTOR_PROMPT ? director.complete(request) : worker.complete(request)) };
  const run = new Director({ llm, body: brainBody(arena.body), memory, goal: "Get a wooden pickaxe and 8 sticks." });
  const result = await run.run();
  assert.equal(result.outcome, "finished");
  assert.deepEqual(result.milestones.map((m) => m.status), ["done", "done"]);
  assert.equal(result.workers, 2);
  assert.ok(inventoryCount(arena.bot, "stick") >= 8);
});

test("a plan that lasts, on the server: stopped half way, a new brain on the same files goes on from it, and a chest step is done by a deposit", async () => {
  await arena.reset();
  await placeLogs();
  const chest = arena.at(2, 0, 3);
  await arena.cmd(`setblock ${chest.x} ${chest.y} ${chest.z} minecraft:chest`);
  await sleep(500);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-brain-itest-"));
  const stores = (): { memory: MemoryStore; tasks: TaskStore } => ({ memory: MemoryStore.open(root, "itest"), tasks: TaskStore.open(root, "itest", arena.bot.username) });
  const goal = "Put 4 planks into the chest.";
  const steps = [
    { title: "Collect 3 logs", status: "in_progress", done_when: { type: "inventory", item: "*_log", min: 3 }, note: null },
    { title: "Put 4 planks in the chest", status: "pending", done_when: { type: "chest", pos: chest, item: "*_planks", min: 4 }, note: null }
  ];
  let first!: Brain;
  const one = stores();
  const llm1 = new FakeLlmClient([
    callTool("update_plan", { steps, criterion: null }),
    callTool("run_program", {
      code: `const [tree] = mc.findBlocks("*_log", { maxDistance: 16 });\nfor (let i = 0; (mc.inventory()[tree.name] ?? 0) < 3 && i < 6; i++) await mc.collect(tree.name, 1, { maxDistance: 16 });\nreturn mc.inventory();`,
      timeout_seconds: 120
    }),
    (request) =>
      new Promise((_, reject) => {
        request.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        setTimeout(() => first.stop("stopped by the user"), 20);
      })
  ]);
  first = new Brain({ llm: llm1, body: brainBody(arena.body), goal, ...one });
  assert.equal((await first.run()).outcome, "stopped");
  const saved = JSON.parse(fs.readFileSync(one.tasks.planFile as string, "utf8"));
  assert.deepEqual(saved.steps.map((s: { verified: boolean }) => s.verified), [true, false]);
  assert.equal(saved.sessions[0].how, "stopped");

  const two = stores();
  const llm2 = new FakeLlmClient([
    (request) => {
      const text = (request.items[0] as UserItem).text;
      assert.match(text, /You are resuming this task, not starting it\./);
      assert.match(text, /1\. \[done\] Collect 3 logs\. Was: held just now\. Now: holds \(inventory \*_log [3-9]\/3\)\./);
      assert.match(text, /2\. \[pending\] Put 4 planks in the chest\. Was: never held\. Now: does NOT hold \(chest at \([-\d]+,\d+,[-\d]+\) not looked into yet/);
      return callTool("run_program", {
        code: `const log = Object.keys(mc.inventory()).find((n) => n.endsWith("_log"));\nconst planks = log.replace(/_log$/, "_planks");\nawait mc.craft(planks, 4);\nconst r = await mc.deposit({ [planks]: 4 }, { position: ${JSON.stringify(chest)} });\nreturn r.chest.items;`,
        timeout_seconds: 90
      });
    },
    (request) => {
      const out = lastToolResult(request);
      assert.match(out, /^status: ok/, out);
      assert.match(out, /chest at \([-\d.]+, \d+, [-\d.]+\) holds \w+_planks 4 \(remembered\)/);
      assert.match(out, /step 2 "Put 4 planks in the chest" is now done \(chest at \([-\d]+,\d+,[-\d]+\) held \*_planks 4\/4 when last looked into, just now\)/);
      return callTool("finish", { success: true, summary: "Four planks in the chest.", criterion_observed: null });
    }
  ]);
  const second = new Brain({ llm: llm2, body: brainBody(arena.body), goal, ...two });
  const result = await second.run();
  assert.equal(result.outcome, "finished");
  assert.equal(llm2.turnsUsed, 2, "no step was planned or done again");
  assert.equal(two.tasks.journal.at(-1)?.outcome, "finished");
  assert.equal(two.tasks.journal.at(-1)?.sessions, 2);
  const seen = two.memory.containerAt(chest, "overworld");
  assert.ok(seen && Object.entries(seen.items).some(([name, count]) => name.endsWith("_planks") && count === 4), JSON.stringify(seen));
});

test("a death on the server reaches the journal with the server's own death message", async () => {
  await arena.reset();
  const tasks = TaskStore.inMemory(arena.bot.username);
  const llm = new FakeLlmClient([
    callTool("update_plan", { steps: [{ title: "Find a diamond", status: "in_progress", done_when: { type: "inventory", item: "diamond", min: 1 }, note: null }], criterion: null }),
    () => {
      // The bot dies while its program waits; the server says so in its own words, a moment before the client's death.
      setTimeout(() => void arena.cmd("kill {bot}"), 1500);
      return callTool("run_program", { code: "await mc.wait(6000); return 1;", timeout_seconds: 30 });
    },
    (request) => {
      assert.match(lastToolResult(request), /DIED at/);
      return callTool("finish", { success: false, summary: "Killed while waiting.", criterion_observed: null });
    }
  ]);
  // 6e: a give-up after a death is held while more than 2 min are left; this run's time is less, so it ends.
  const brain = new Brain({ llm, body: brainBody(arena.body), goal: "Obtain a diamond.", tasks, limits: { maxWallMs: 100_000 } });
  await brain.run();
  const entry = tasks.journal[0];
  assert.equal(entry.deaths, 1);
  assert.equal(entry.problems.length, 1, JSON.stringify(entry.problems));
  assert.match(entry.problems[0], new RegExp(`^died at \\(-?[\\d.]+, [\\d.]+, -?[\\d.]+\\) in overworld: ${arena.bot.username} was killed$`), entry.problems[0]);
});

test("the idle routine digs in for the night and comes out in the morning, on real ground", async () => {
  await arena.reset();
  // Ground three deep to dig into: a mound of dirt with the bot on top.
  const lo = arena.at(-1, 0, -1);
  const hi = arena.at(1, 2, 1);
  await arena.cmd(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:dirt`);
  const top = arena.at(0, 3, 0);
  await arena.cmd(`tp {bot} ${top.x + 0.5} ${top.y} ${top.z + 0.5}`);
  await arena.cmd("give {bot} minecraft:stone_pickaxe 1");
  await sleep(1500);
  const body = brainBody(arena.body);
  const traces: Array<Record<string, unknown>> = [];
  const routine = idleRoutine(body, (_type, data) => traces.push(data), 200);
  await arena.cmd("time set 14000");
  await sleep(500);
  const stop = new AbortController();
  const running = routine(stop.signal);
  const deadline = Date.now() + 30000;
  while (!traces.some((t) => t.action === "dig_in") && Date.now() < deadline) await sleep(200);
  const dugIn = traces.find((t) => t.action === "dig_in");
  assert.equal(dugIn?.status, "ok", JSON.stringify(dugIn));
  const p = arena.bot.entity.position;
  assert.equal(Math.floor(p.y), top.y - 3, "three down");
  assert.equal(arena.bot.blockAt(p.offset(0, 2, 0).floored())?.name, "dirt", "a block over the head, in the ground's level");
  await arena.cmd("time set 2000");
  while (!traces.some((t) => t.action === "dig_out") && Date.now() < deadline + 30000) await sleep(200);
  const dugOut = traces.find((t) => t.action === "dig_out");
  assert.equal(dugOut?.status, "ok", JSON.stringify(dugOut));
  assert.equal(Math.floor(arena.bot.entity.position.y), top.y, "back up");
  stop.abort();
  await running;
  await arena.cmd("time set day");
});

/** Waits until a trace with this action has come, at most `ms`; returns it. */
async function traced(traces: Array<Record<string, unknown>>, action: string, ms: number): Promise<Record<string, unknown> | undefined> {
  const deadline = Date.now() + ms;
  while (!traces.some((t) => t.action === action) && Date.now() < deadline) await sleep(200);
  return traces.find((t) => t.action === action);
}

test("on a block with air under it at dusk, the idle routine digs in on ground nearby and spends the night in a roofed hole", async () => {
  await arena.reset();
  // A mound of dirt three deep, and over its middle a single block with air under it: the bot
  // stands on that block, where a dig down finds no floor and no solid column on its level.
  const lo = arena.at(-2, 0, -2);
  const hi = arena.at(2, 2, 2);
  await arena.cmd(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:dirt`);
  const ledge = arena.at(0, 4, 0);
  await arena.cmd(`setblock ${ledge.x} ${ledge.y} ${ledge.z} minecraft:dirt`);
  await arena.cmd(`tp {bot} ${ledge.x + 0.5} ${ledge.y + 1} ${ledge.z + 0.5}`);
  await arena.cmd("give {bot} minecraft:stone_pickaxe 1");
  await sleep(1500);
  const traces: Array<Record<string, unknown>> = [];
  const routine = idleRoutine(brainBody(arena.body), (_type, data) => traces.push(data), 200);
  await arena.cmd("time set 14000");
  await sleep(500);
  const stop = new AbortController();
  const running = routine(stop.signal);
  try {
    const dugIn = await traced(traces, "dig_in", 90000);
    assert.equal(dugIn?.status, "ok", JSON.stringify(dugIn));
    assert.equal((dugIn?.value as { refused?: string } | null)?.refused, undefined, JSON.stringify(dugIn));
    const p = arena.bot.entity.position;
    assert.equal(Math.floor(p.y), arena.origin.y, "three down into the mound, on the floor");
    assert.ok(Math.floor(p.x) !== ledge.x || Math.floor(p.z) !== ledge.z, "not under the ledge");
    assert.equal(arena.bot.blockAt(p.offset(0, 2, 0).floored())?.name, "dirt", "a roof over the head");
  } finally {
    stop.abort();
    await running;
    await arena.cmd("time set day");
  }
});

test("with an empty inventory, in and out again: what it dug is too little for a pillar, so it digs steps into the side", async () => {
  await arena.reset();
  // Dirt on top, stone under it: bare hands get one dirt from the dig and nothing from the stone.
  await arena.cmd(`fill ${arena.at(-2, 0, -2).x} ${arena.at(0, 0, 0).y} ${arena.at(-2, 0, -2).z} ${arena.at(2, 1, 2).x} ${arena.at(2, 1, 2).y} ${arena.at(2, 1, 2).z} minecraft:stone`);
  await arena.cmd(`fill ${arena.at(-2, 2, -2).x} ${arena.at(-2, 2, -2).y} ${arena.at(-2, 2, -2).z} ${arena.at(2, 2, 2).x} ${arena.at(2, 2, 2).y} ${arena.at(2, 2, 2).z} minecraft:dirt`);
  const top = arena.at(0, 3, 0);
  await arena.cmd(`tp {bot} ${top.x + 0.5} ${top.y} ${top.z + 0.5}`);
  await sleep(1500);
  assert.equal(arena.bot.inventory.items().length, 0, "nothing carried");
  const traces: Array<Record<string, unknown>> = [];
  const routine = idleRoutine(brainBody(arena.body), (_type, data) => traces.push(data), 200);
  await arena.cmd("time set 14000");
  await sleep(500);
  const stop = new AbortController();
  const running = routine(stop.signal);
  try {
    const dugIn = await traced(traces, "dig_in", 90000);
    assert.equal(dugIn?.status, "ok", JSON.stringify(dugIn));
    const p = arena.bot.entity.position;
    assert.equal(Math.floor(p.y), top.y - 3, "three down");
    assert.ok(arena.bot.blockAt(p.offset(0, 2, 0).floored())?.name !== "air", "a roof over the head");
    await arena.cmd("time set 2000");
    const dugOut = await traced(traces, "dig_out", 120000);
    assert.equal(dugOut?.status, "ok", JSON.stringify(dugOut));
    assert.ok(((dugOut?.value as { steps?: number } | null)?.steps ?? 0) >= 1, `steps dug into the side: ${JSON.stringify(dugOut)}`);
    assert.equal(Math.floor(arena.bot.entity.position.y), top.y, "back up on the ground");
  } finally {
    stop.abort();
    await running;
    await arena.cmd("time set day");
  }
});

test("a creeper beside the hole at sunrise keeps the bot in until it is gone; then it comes out", async () => {
  await arena.reset();
  const lo = arena.at(-1, 0, -1);
  const hi = arena.at(1, 2, 1);
  await arena.cmd(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:dirt`);
  const top = arena.at(0, 3, 0);
  await arena.cmd(`tp {bot} ${top.x + 0.5} ${top.y} ${top.z + 0.5}`);
  await arena.cmd("give {bot} minecraft:stone_pickaxe 1");
  await sleep(1500);
  const traces: Array<Record<string, unknown>> = [];
  const routine = idleRoutine(brainBody(arena.body), (_type, data) => traces.push(data), 200);
  await arena.cmd("time set 14000");
  await sleep(500);
  const stop = new AbortController();
  const running = routine(stop.signal);
  try {
    const dugIn = await traced(traces, "dig_in", 60000);
    assert.equal(dugIn?.status, "ok", JSON.stringify(dugIn));
    // A creeper that stays where it is (no AI) on the mound, three blocks from the bot in its hole.
    const by = arena.at(1, 3, 0);
    await arena.cmd(`summon minecraft:creeper ${by.x + 0.5} ${by.y} ${by.z + 0.5} {NoAI:1b,PersistenceRequired:1b}`);
    await sleep(1000);
    await arena.cmd("time set 2000");
    const waiting = await traced(traces, "wait_in_hole", 15000);
    assert.match(String(waiting?.detail), /creeper [\d.]+ blocks away: staying in the hole/, JSON.stringify(traces));
    await sleep(6000);
    assert.equal(traces.some((t) => t.action === "dig_out"), false, "not out while the creeper is there");
    assert.equal(Math.floor(arena.bot.entity.position.y), top.y - 3, "still in the hole");
    await arena.cmd(`kill @e[type=minecraft:creeper,x=${by.x},y=${by.y},z=${by.z},distance=..12]`);
    const dugOut = await traced(traces, "dig_out", 60000);
    assert.equal(dugOut?.status, "ok", JSON.stringify(dugOut));
    assert.equal(Math.floor(arena.bot.entity.position.y), top.y, "out once it is gone");
  } finally {
    stop.abort();
    await running;
    await arena.cmd("time set day");
  }
});

test("the staying agent on the server: an urgent task puts the running one aside, which goes on from its plan", async () => {
  await arena.reset();
  await placeLogs();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-agent-itest-"));
  const memory = MemoryStore.open(root, "itest");
  const tasks = TaskStore.open(root, "itest", arena.bot.username);
  const queue = TaskQueue.open(root, "itest", arena.bot.username);
  const command = TaskQueue.open(root, "itest", arena.bot.username);
  const collect = `const [tree] = mc.findBlocks("*_log", { maxDistance: 16 });\nfor (let i = 0; (mc.inventory()[tree.name] ?? 0) < 3 && i < 6; i++) await mc.collect(tree.name, 1, { maxDistance: 16 });\nawait mc.wait(20000);\nreturn mc.inventory();`;
  const scripts: Record<string, FakeLlmClient> = {
    "Make 8 sticks.": new FakeLlmClient([
      callTool("update_plan", {
        steps: [
          { title: "Collect 3 logs", status: "in_progress", done_when: { type: "inventory", item: "*_log", min: 3 }, note: null },
          { title: "Craft 8 sticks", status: "pending", done_when: { type: "inventory", item: "stick", min: 8 }, note: null }
        ],
        criterion: null
      }),
      () => {
        // The urgent task comes from another process once the logs are in, while the program still runs.
        const watch = setInterval(() => {
          const logs = arena.bot.inventory.items().filter((i) => i.name.endsWith("_log")).reduce((n, i) => n + i.count, 0);
          if (logs < 3) return;
          clearInterval(watch);
          command.add({ goal: "Make a crafting table.", priority: "urgent", by: "itest" });
        }, 200);
        return callTool("run_program", { code: collect, timeout_seconds: 120 });
      },
      (request) => {
        const text = (request.items[0] as UserItem).text;
        assert.match(text, /The last one ended just now: set aside: set aside for the urgent task "Make a crafting table\."/);
        assert.match(text, /1\. \[done\] Collect 3 logs\. Was: held/);
        return callTool("run_program", { code: `const log = Object.keys(mc.inventory()).find((n) => n.endsWith("_log"));\nawait mc.craft(log.replace(/_log$/, "_planks"), 4);\nawait mc.craft("stick", 8);\nreturn mc.inventory();`, timeout_seconds: 60 });
      },
      callTool("finish", { success: true, summary: "Sticks.", criterion_observed: null })
    ]),
    "Make a crafting table.": new FakeLlmClient([
      callTool("run_program", { code: `const log = Object.keys(mc.inventory()).find((n) => n.endsWith("_log"));\nawait mc.craft(log.replace(/_log$/, "_planks"), 4);\nawait mc.craft("crafting_table", 1);\nreturn mc.inventory();`, timeout_seconds: 60 }),
      callTool("finish", { success: true, summary: "Table.", criterion_observed: null })
    ])
  };
  const llm = { name: "fake:per-goal", complete: (request: LlmRequest) => scripts[/^Goal: (.*)$/m.exec((request.items[0] as UserItem).text)?.[1] ?? ""].complete(request) };
  const agent = new TaskAgent({ llm, body: brainBody(arena.body), memory, tasks, queue, untilEmpty: true });
  queue.add({ goal: "Make 8 sticks.", by: "itest" });
  const status = await agent.run();
  assert.deepEqual(status.ended.map((e) => [e.goal, e.outcome]), [
    ["Make 8 sticks.", "set_aside"],
    ["Make a crafting table.", "finished"],
    ["Make 8 sticks.", "finished"]
  ]);
  assert.ok(inventoryCount(arena.bot, "crafting_table") >= 1);
  assert.ok(inventoryCount(arena.bot, "stick") >= 8);
  const entry = tasks.journal.find((e) => e.goal === "Make 8 sticks.");
  assert.equal(entry?.outcome, "finished");
  assert.equal(entry?.putAside, 1);
  assert.equal(entry?.sessions, 2);
});
