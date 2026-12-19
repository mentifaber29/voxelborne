// Server test of phase 5h: a root agent on a real body spawns a sub-agent, a second real bot that
// joins the server; they hand each other items with mc.give (each on the other's give list), the
// sub-agent writes to its parent and reports when it ends, and leaves the game. A scripted model,
// no API key. Then the eval's join: a name that played before is made a new player at the world
// spawn. Then (5h3) a vanilla root's sub-agents perceive in vanilla, by the CLI's join and the eval's.
// Run under the server's lock: tsx lockrun.ts <n> <label> -- npx tsx --test src/brain/spawn/spawn.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { openArena, type Arena } from "../../body/testing/arena";
import { loadEvalConfig } from "../../eval/config";
import { connectBot, disconnect } from "../../eval/runner";
import { joinSubAgent } from "../../eval/agents/spawn";
import type { RconClient } from "../../server/rcon";
import { brainBody } from "../brainBody";
import { FakeLlmClient, callTool, lastToolResult, type FakeTurn } from "../llm/fakeClient";
import type { LlmClient, LlmRequest, UserItem } from "../llm/types";
import { MemoryStore } from "../memory/store";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import { Hive } from "./hive";
import { joinServer } from "./join";
import { SPAWN_DEFAULTS } from "./settings";
import { OPEN, VANILLA, observeAs, perceptionOf, setPerception } from "../../body/perception";
import { takeRootPerception } from "../../eval/agents/hiveSession";

let arena: Arena;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

before(async () => {
  arena = await openArena("SpawnTestBot");
  await arena.reset();
});

after(async () => {
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const goalOf = (r: LlmRequest): string => /^Goal: (.*)$/m.exec((r.items[0] as UserItem).text)?.[1] ?? "";
function router(scripts: Record<string, FakeTurn[]>): LlmClient {
  const clients = Object.fromEntries(Object.entries(scripts).map(([goal, turns]) => [goal, new FakeLlmClient(turns)]));
  return {
    name: "fake:spawn-itest",
    complete: (request) => {
      const client = clients[goalOf(request)];
      if (!client) throw new Error(`no script for "${goalOf(request)}"`);
      return client.complete(request);
    }
  };
}

/** Everything the model has read so far in this context: the messages and the tools' answers. */
const readSoFar = (r: LlmRequest): string => r.items.map((i) => (i.type === "user" ? i.text : i.type === "tool_result" ? i.output : "")).join("\n");

/** The parent waits until the message and the report have come (in a wait, or before a turn), then finishes. */
function waitOrFinish(r: LlmRequest) {
  const seen = readSoFar(r);
  if (!/ended its task/.test(seen)) return callTool("wait_agents", { agents: null, timeout_seconds: 90 });
  assert.match(seen, /SpawnTestBot_s1 \(your sub-agent, on "Take the 3 cobblestone[^"]*"\) wrote: "I have the 3 cobblestone\."/);
  assert.match(seen, /SpawnTestBot_s1 ended its task "Take the 3 cobblestone[^"]*": it finished, and says it succeeded after \d+ s, \d+ model calls\. Its summary: "Gave 1 cobblestone back\."\. It is at \(82\d\d, 200, 82\d\d\) in overworld, [^,]+ of you, health 20, carrying cobblestone 2\. It leaves the game now/);
  return callTool("finish", { success: true, summary: "Lent and got one back.", criterion_observed: null });
}

test("two real bots: the root spawns a sub-agent, they hand each other items, it writes, reports and leaves", { timeout: 180_000 }, async () => {
  const config = loadEvalConfig();
  await arena.cmd("give {bot} minecraft:cobblestone 3");
  await sleep(800);
  const child = "SpawnTestBot_s1";
  const MAIN = "Lend the sub-agent 3 cobblestone and have one back.";
  const PART = "Take the 3 cobblestone SpawnTestBot hands you and give 1 of them back to it.";
  const llm = router({
    [MAIN]: [
      callTool("plan_split", { reason: "a part for a helper", expected_minutes: 30 }),
      (r) => {
        assert.match(lastToolResult(r), /\n- SpawnTestBot_s1 for "Take the 3 cobblestone[^"]*" \(about 10 min; it needs: 3 cobblestone from SpawnTestBot; it hands over: 1 cobblestone to SpawnTestBot\): joined at \(82\d\d, 200, 82\d\d\)/);
        return callTool("run_program", { code: `return await mc.give(${JSON.stringify(child)}, "cobblestone", 3);`, timeout_seconds: 60 });
      },
      (r) => {
        assert.match(lastToolResult(r), /status: ok/i, `the parent may give its sub-agent items: ${lastToolResult(r)}`);
        return waitOrFinish(r);
      },
      waitOrFinish,
      waitOrFinish,
      waitOrFinish
    ],
    [PART]: [
      callTool("run_program", { code: "for (let i = 0; i < 60 && (mc.inventory().cobblestone ?? 0) < 3; i++) await mc.wait(500); return mc.inventory();", timeout_seconds: 60 }),
      (r) => {
        assert.match(lastToolResult(r), /cobblestone/);
        assert.match((r.items[0] as UserItem).text, /You are a sub-agent \(depth 1\): SpawnTestBot spawned you for this task/);
        return callTool("message_agent", { agent: "parent", text: "I have the 3 cobblestone." });
      },
      callTool("run_program", { code: `return await mc.give("SpawnTestBot", "cobblestone", 1);`, timeout_seconds: 60 }),
      (r) => {
        assert.match(lastToolResult(r), /status: ok/i, `the sub-agent may give its parent items: ${lastToolResult(r)}`);
        return callTool("finish", { success: true, summary: "Gave 1 cobblestone back.", criterion_observed: null });
      }
    ]
  });
  const joined: string[] = [];
  // The planning step, scripted: the lending part for a sub-agent (round 2: no spawn without a plan).
  const planner: LlmClient = {
    name: "fake:planner",
    complete: async () => ({
      items: [{ type: "tool_call", callId: "plan_1", name: "submit_plan", arguments: JSON.stringify({ decision: "split", reason: "a part for a helper", expected_minutes_alone: 30, parts_count: 2, independent: true, parts: [{ goal: "Hand the sub-agent 3 cobblestone.", who: "parent", expected_minutes: 10, needs_from_others: null, hands_over: "3 cobblestone", steps: null }, { goal: PART, who: "sub_agent", expected_minutes: 10, needs_from_others: "3 cobblestone from SpawnTestBot", hands_over: "1 cobblestone to SpawnTestBot", steps: null }], expected_minutes_split: 10, fewer_agents_because: null }) }],
      usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 }
    })
  };
  const hive = new Hive({
    settings: { ...SPAWN_DEFAULTS, on: true },
    planner,
    // As npm run agent joins one; then the test puts it into the arena, 4 blocks east of the root.
    join: async (name) => {
      const j = await joinServer(config, name);
      joined.push(name);
      const p = arena.at(4, 0, 0);
      await arena.cmd(`execute in minecraft:overworld run tp ${name} ${p.x + 0.5} ${p.y} ${p.z + 0.5}`);
      await arena.cmd(`clear ${name}`);
      await sleep(1500);
      return j;
    },
    stores: (name) => ({ memory: MemoryStore.inMemory(undefined, name), tasks: TaskStore.inMemory(name), queue: TaskQueue.inMemory(name) }),
    traceFor: () => () => undefined
  });
  const queue = TaskQueue.inMemory("SpawnTestBot");
  queue.add({ goal: MAIN, by: "test" });
  const agent = hive.root({ llm, body: brainBody(arena.body), memory: MemoryStore.inMemory(undefined, "SpawnTestBot"), tasks: TaskStore.inMemory("SpawnTestBot"), queue, untilEmpty: true, talk: false });
  try {
    const status = await agent.run();
    assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"], status.ended.map((e) => e.summary).join(" | "));
    for (let i = 0; i < 50 && hive.subAgents().some((s) => s.state !== "ended"); i++) await sleep(100);
    assert.deepEqual(hive.subAgents().map((s) => [s.name, s.state, s.outcome]), [[child, "ended", "finished"]]);
    assert.deepEqual(joined, [child]);
    await sleep(1000);
    assert.equal(Object.keys(arena.bot.players).some((n) => n === child), false, "it left the game");
    assert.equal(arena.bot.inventory.items().filter((i) => i.name === "cobblestone").reduce((n, i) => n + i.count, 0), 1, "one came back");
  } finally {
    agent.stop("the test ended");
    await hive.stop("the test ended");
  }
});

test("the eval's join: a name that played before comes back as a new player, at the world spawn with nothing", { timeout: 90_000 }, async () => {
  const config = loadEvalConfig();
  const name = "SpawnTestBot_s2";
  // It played before: somewhere else, with things.
  const before = await connectBot({ ...config, botUsername: name });
  before.on("error", () => undefined);
  await sleep(1000);
  const p = arena.at(-4, 0, 0);
  await arena.cmd(`execute in minecraft:overworld run tp ${name} ${p.x + 0.5} ${p.y} ${p.z + 0.5}`);
  await arena.cmd(`give ${name} minecraft:dirt 5`);
  await sleep(1000);
  await disconnect(before);
  // The harness's RCON is the arena's own connection (a second one would mix the replies).
  const rcon = { send: (command: string) => arena.cmd(command) } as unknown as RconClient;
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  let deaths = 0;
  const bot = await joinSubAgent({ config, rcon, trace: (type, data) => traces.push({ type, data }), onDeath: () => void (deaths += 1) }, name);
  try {
    const spawn = bot.spawnPoint;
    const at = bot.entity.position;
    assert.ok(Math.hypot(at.x - spawn.x, at.z - spawn.z) < 28, `at the world spawn: ${at} against ${spawn}; ${JSON.stringify(traces.filter((t) => t.type === "subagent_rcon").map((t) => t.data))}`);
    assert.equal(bot.inventory.items().length, 0, "nothing in its inventory");
    assert.equal(bot.game.gameMode, "survival");
    assert.ok(traces.some((t) => t.type === "subagent_ready"));
    assert.ok(traces.filter((t) => t.type === "subagent_rcon").every((t) => String(t.data.command).includes(name)), "every command names this bot only");
    assert.equal(deaths, 0);
  } finally {
    await disconnect(bot);
  }
});

test("a vanilla root's sub-agent perceives as a player (5h3): in sight only, hearing and F3; by the CLI's join and by the eval's", { timeout: 120_000 }, async () => {
  const config = loadEvalConfig();
  // An ore walled in stone, 9 blocks west of where the sub-agent will stand: the server has it, a player does not see it.
  const lo = arena.at(-6, 0, -1);
  const hi = arena.at(-4, 2, 1);
  const ore = arena.at(-5, 1, 0);
  await arena.cmd(`execute in minecraft:overworld run fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:stone`);
  await arena.cmd(`execute in minecraft:overworld run setblock ${ore.x} ${ore.y} ${ore.z} minecraft:diamond_ore`);
  setPerception(arena.bot, VANILLA);
  let cliChild: Awaited<ReturnType<typeof joinServer>> | null = null;
  let evalChild: Awaited<ReturnType<typeof connectBot>> | null = null;
  try {
    // The CLI's join, given the root's profile as cliHive gives it.
    cliChild = await joinServer(config, "SpawnTestBot_s3", undefined, perceptionOf(arena.bot));
    const p = arena.at(4, 0, 0);
    await arena.cmd(`execute in minecraft:overworld run tp SpawnTestBot_s3 ${p.x + 0.5} ${p.y} ${p.z + 0.5}`);
    await sleep(2500);
    const seen = cliChild.body.observe();
    assert.equal(seen.perception?.mode, "vanilla", "the sub-agent's observation is a player's");
    assert.ok(seen.f3, "with the debug screen's lines");
    assert.ok(Array.isArray(seen.heard), "and hearing");
    const found = await cliChild.body.runProgram(`return mc.findBlocks("diamond_ore", { maxDistance: 16 });`, { timeoutMs: 10_000 });
    assert.equal(found.status, "ok", JSON.stringify(found.error));
    assert.deepEqual(found.value, [], "the walled ore is not in sight");
    const id = arena.bot.registry.blocksByName.diamond_ore.id;
    assert.equal(arena.bot.findBlocks({ matching: id, maxDistance: 32 }).length, 1, "the ore is there (the client's own scan sees through walls)");
    // The eval's join: the harness's new player, then the root's profile (hiveSession.ts).
    const rcon = { send: (command: string) => arena.cmd(command) } as unknown as RconClient;
    evalChild = await joinSubAgent({ config, rcon, trace: () => undefined, onDeath: () => undefined }, "SpawnTestBot_s4");
    assert.deepEqual(takeRootPerception(arena.bot, evalChild), { mode: "vanilla" });
    await sleep(1500);
    const evalSeen = observeAs(evalChild);
    assert.equal(evalSeen.perception?.mode, "vanilla");
    assert.ok(evalSeen.f3);
  } finally {
    setPerception(arena.bot, OPEN);
    await cliChild?.leave();
    await disconnect(evalChild);
  }
});
