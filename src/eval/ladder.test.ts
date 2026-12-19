// The second ladder: its scenarios, the facts it reads from the server, and the restart half way.
import assert from "node:assert/strict";
import { test } from "node:test";
import { chestKey, evaluate, litKey } from "../core/conditions";
import type { WorldState } from "../core/worldState";
import type { BrainUsage } from "../brain/loop";
import type { AgentStatus } from "../brain/agent";
import { stayingSession, type StayingAgent } from "./agents/brainAgent";
import { finishSettled } from "./runner";
import { chestPartner, gameFactsNeeded, needsGameFacts, readChestCount, readGameFacts, readLight } from "./gameFacts";
import { resolveGoal, resolveRestart, resolveSuccess, resolveTasks } from "./scenario";
import { SCENARIOS, findScenario } from "./scenarios";

const ctx = { botUsername: "EvalBot", origin: { x: 100, y: 64, z: -20 } };

test("the second ladder: four tasks after the dragon's, success read from the game", () => {
  const ids = SCENARIOS.map((s) => s.id);
  const w1At = ids.indexOf("w1-bed-from-sheep");
  assert.deepEqual(ids.slice(w1At, w1At + 4), ["w1-bed-from-sheep", "w2-iron-to-chest", "w3-light-the-mine", "w4-iron-pickaxe-resumed"], "appended after the dragon's, in order");
  const [w1, w2, w3, w4] = ids.slice(w1At, w1At + 4).map((id) => findScenario(id));
  assert.ok(w1 && w2 && w3 && w4);

  assert.deepEqual(resolveSuccess(w1, ctx), { type: "inventory", item: "*_bed", min: 1 });

  // w2: the chest the setup places, named in the goal and read from the server for success.
  assert.match(resolveGoal(w2, ctx), /^Put 8 iron ingots into the chest at x=108, y=64, z=-15\./);
  assert.deepEqual(resolveSuccess(w2, ctx), { type: "chestItems", pos: { x: 108, y: 64, z: -15 }, item: "iron_ingot", min: 8 });
  assert.ok(w2.setup?.commands?.some((c) => c === "execute at {bot} run setblock ~8 ~ ~5 minecraft:chest[facing=west]"));

  // w3: vague on purpose; the check is the light on every tunnel floor cell.
  const goal3 = resolveGoal(w3, ctx);
  assert.match(goal3, /^I need light down in the mine\. Its entrance is at x=103, y=63, z=-20, a few blocks east of you; from there it goes down to the east\./);
  assert.doesNotMatch(goal3, /torch/i, "the goal does not say how");
  const success3 = resolveSuccess(w3, ctx);
  assert.equal(success3.type, "lit");
  if (success3.type === "lit") {
    assert.equal(success3.min, 1);
    assert.equal(success3.cells.length, 40);
    assert.deepEqual(success3.cells[0], { x: 113, y: 54, z: -20 }, "the first tunnel cell, east of the last step");
    assert.deepEqual(success3.cells[39], { x: 152, y: 54, z: -20 });
  }
  // The tunnel's air is carved after both shells, so the shell does not fill the last step.
  const commands = w3.setup?.commands ?? [];
  const lastShell = commands.map((c) => c.endsWith("minecraft:stone")).lastIndexOf(true);
  const firstAir = commands.findIndex((c) => c.endsWith("minecraft:air"));
  assert.ok(lastShell >= 0 && lastShell < firstAir);
  assert.equal(commands.at(-1), "execute at {bot} run fill ~13 ~-10 ~ ~52 ~-9 ~ minecraft:air");

  // w4: t3's task, stopped once the stone pickaxe is there.
  const t3 = findScenario("t3-iron-pickaxe");
  assert.equal(resolveGoal(w4, ctx), t3 && resolveGoal(t3, ctx));
  assert.deepEqual(resolveRestart(w4, ctx), { type: "inventory", item: "stone_pickaxe", min: 1 });
  assert.equal(t3 && resolveRestart(t3, ctx), null);
});

test("game facts for chests and light: what a condition needs, and the commands that read them", async () => {
  const pos = { x: 5, y: 64, z: 2 };
  const cells = [pos, { x: 6, y: 64, z: 2 }];
  const needs = gameFactsNeeded({ type: "all", of: [{ type: "chestItems", pos, item: "iron_ingot", min: 8 }, { type: "lit", cells, min: 1 }] });
  assert.deepEqual(needs, { endCrystals: false, advancements: [], chests: [{ pos, item: "iron_ingot" }], lit: [{ cells, min: 1 }] });
  assert.equal(needsGameFacts(needs), true);
  assert.equal(needsGameFacts(gameFactsNeeded({ type: "inventory", item: "x", min: 1 })), false);

  // A single chest: one item count, one test for the other half.
  const sent: string[] = [];
  const single = async (command: string): Promise<string> => {
    sent.push(command);
    if (command.includes("if items")) return "Test passed. Count: 23";
    return command.includes("[type=single]") ? "Test passed" : "Test failed";
  };
  assert.equal(await readChestCount(single, pos, "iron_ingot"), 23);
  assert.deepEqual(sent, ["execute in minecraft:overworld if items block 5 64 2 container.* minecraft:iron_ingot", "execute in minecraft:overworld if block 5 64 2 minecraft:chest[type=single]"]);
  // An empty chest is 0, a block that is no container (or not loaded) is unknown.
  assert.equal(await readChestCount(async (c) => (c.includes("if items") ? "Test failed" : "Test passed"), pos, "iron_ingot"), 0);
  assert.equal(await readChestCount(async () => "Source position 5, 64, 2 is not a container", pos, "iron_ingot"), null);

  // A double chest: a left half facing north has its partner to the east (the game's rule), and both count.
  const double = async (command: string): Promise<string> => {
    if (command.includes("if items block 5 64 2")) return "Test passed. Count: 5";
    if (command.includes("if items block 6 64 2")) return "Test passed. Count: 3";
    return command.includes("minecraft:chest[facing=north,type=left]") ? "Test passed" : "Test failed";
  };
  assert.deepEqual(await chestPartner(double, pos), { x: 6, y: 64, z: 2 });
  assert.equal(await readChestCount(double, pos, "iron_ingot"), 8);
  const rightSouth = async (command: string): Promise<string> => (command.includes("minecraft:chest[facing=south,type=right]") ? "Test passed" : "Test failed");
  assert.deepEqual(await chestPartner(rightSouth, pos), { x: 6, y: 64, z: 2 }, "a right half's partner is counterclockwise of its facing");

  // Light: one predicate per cell, as the game counts light at that block.
  const asked: string[] = [];
  const light = await readLight(
    async (command) => {
      asked.push(command);
      return command.includes("positioned 5 64 2") ? "Test passed" : "Test failed";
    },
    cells,
    1
  );
  assert.deepEqual(light, { lit: 1, total: 2 });
  assert.equal(asked[0], 'execute in minecraft:overworld positioned 5 64 2 if predicate {condition:"minecraft:location_check",predicate:{light:{light:{min:1}}}}');
  assert.equal(await readLight(async () => "Unknown predicate", cells, 1), null, "an answer not understood is unknown, not dark");

  const facts = await readGameFacts(double, "Bot", needs);
  assert.equal(facts.chestItems?.[chestKey(pos, "iron_ingot")], 8);
  assert.deepEqual(facts.lit?.[litKey(cells, 1)], { lit: 0, total: 2 });
  const world: WorldState = { position: pos, dimension: "overworld", health: 20, food: 20, inventory: {}, blockAt: () => null, game: facts };
  assert.equal(evaluate({ type: "chestItems", pos, item: "iron_ingot", min: 8 }, world).ok, true);
});

const usage = (calls: number): BrainUsage => ({ llmCalls: calls, inputTokens: calls * 100, cachedInputTokens: 0, outputTokens: calls * 10 });

/** A staying agent that runs until stopped; the test says when it is idle and what ended. */
function fakeAgent(calls: number): StayingAgent & { stopped: string | null; added: string[]; state: AgentStatus } {
  let resolveRun!: (status: AgentStatus) => void;
  const done = new Promise<AgentStatus>((resolve) => {
    resolveRun = resolve;
  });
  const agent = {
    stopped: null as string | null,
    added: [] as string[],
    state: { state: "working", idleSince: null, task: null, ended: [] } as AgentStatus,
    run: () => done,
    stop: (reason: string) => {
      agent.stopped = reason;
      resolveRun(agent.state);
    },
    usage: () => usage(calls),
    status: () => agent.state,
    addTask: (input: { goal: string }) => {
      agent.added.push(input.goal);
      return null;
    }
  };
  return agent;
}

test("a session on a staying agent: tasks go in, idle comes out, a restart starts the next generation; usage and ends count both", async () => {
  const agents: Array<ReturnType<typeof fakeAgent>> = [];
  let ended = 0;
  const session = stayingSession(
    (generation) => {
      const agent = fakeAgent(generation === 0 ? 7 : 3);
      agents.push(agent);
      return agent;
    },
    () => (ended += 1)
  );
  assert.deepEqual(session.usage(), usage(7));
  session.addTask?.({ goal: "Make a bed.", urgent: true });
  assert.deepEqual(agents[0].added, ["Make a bed."]);
  agents[0].state = { state: "idle", idleSince: 1234, task: null, ended: [{ id: "a", goal: "Make a bed.", outcome: "finished", claimedSuccess: true, summary: "Bed.", at: 1 }] };
  assert.deepEqual(session.status?.(), { idleSince: 1234, ended: agents[0].state.ended });
  assert.ok(session.restart);
  await session.restart();
  assert.equal(agents.length, 2);
  assert.equal(agents[0].stopped, "stopped by the user");
  assert.deepEqual(session.usage(), { llmCalls: 10, inputTokens: 1000, cachedInputTokens: 0, outputTokens: 100 });
  assert.equal(session.status?.().ended.length, 1, "the first generation's ends stay");
  assert.equal(session.status?.().idleSince, null);
  await session.stop();
  assert.equal(agents[1].stopped, "the run ended");
  assert.equal(ended, 1, "the run's end is traced once");
});

test("after a finish, a run with success read from the server waits for a read that started after it", () => {
  const finishSeenAt = 10_000;
  assert.equal(finishSettled({ now: 11_000, finishSeenAt, needsFacts: false, factsReadStartedAt: null }), false, "the grace first");
  assert.equal(finishSettled({ now: 11_600, finishSeenAt, needsFacts: false, factsReadStartedAt: null }), true);
  // w2's script deposited at 272.0 s and finished at once: the last read had started before.
  assert.equal(finishSettled({ now: 11_600, finishSeenAt, needsFacts: true, factsReadStartedAt: 9_500 }), false);
  assert.equal(finishSettled({ now: 11_600, finishSeenAt, needsFacts: true, factsReadStartedAt: 10_750 }), true);
  assert.equal(finishSettled({ now: 25_000, finishSeenAt, needsFacts: true, factsReadStartedAt: 9_500 }), true, "not for ever");
});

test("round 2's scenarios: tasks added while the agent runs, at a time or on a condition; a night to live through", () => {
  const ids = SCENARIOS.map((s) => s.id);
  const w5At = ids.indexOf("w5-two-tasks-in-order");
  assert.deepEqual(ids.slice(w5At, w5At + 5), ["w5-two-tasks-in-order", "w6-urgent-interrupts", "w7-idle-night-then-task", "w8-night-idle", "w9-night-idle-bare"]);
  const [w5, w6, w7, w8, w9] = ids.slice(w5At, w5At + 5).map((id) => findScenario(id));
  assert.ok(w5 && w6 && w7 && w8 && w9);
  assert.equal(w9.setup?.give, undefined, "nothing at all");
  assert.equal(w9.survive, true);
  const chest = "Put 8 cobblestone into the chest at x=108, y=64, z=-15.";
  assert.deepEqual(resolveTasks(w5, ctx), [{ goal: chest, urgent: false, afterSeconds: 20 }]);
  assert.deepEqual(resolveTasks(w6, ctx), [{ goal: chest, urgent: true, when: { type: "inventory", item: "stone_pickaxe", min: 1 } }]);
  assert.deepEqual(resolveTasks(w7, ctx), [{ goal: chest, urgent: false, afterSeconds: 700 }]);
  assert.equal(w7.setup?.time, "12000", "dusk");
  assert.deepEqual(resolveTasks(w8, ctx), []);
  assert.equal(resolveGoal(w8, ctx), "", "nothing to do");
  assert.equal(w8.survive, true);
  for (const s of [w5, w6, w7]) {
    const success = resolveSuccess(s, ctx);
    assert.equal(success.type, "all");
    assert.ok(JSON.stringify(success).includes('"chestItems"'), `${s.id} reads the chest from the server`);
    assert.ok(s.setup?.commands?.some((c) => c.includes("setblock ~8 ~ ~5 minecraft:chest")), `${s.id} places the chest`);
  }
  assert.deepEqual(resolveTasks(findScenario("t3-iron-pickaxe") as never, ctx), []);
});
