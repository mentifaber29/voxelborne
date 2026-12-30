import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { evaluate } from "../core/conditions";
import type { WorldState } from "../core/worldState";
import { findAgent } from "./agents";
import { finishFromResult } from "./agents/brainAgent";
import { resolveGoal, resolveSuccess, resolveTimed } from "./scenario";
import { SCENARIOS, findScenario } from "./scenarios";
import { END_PILLARS, gameFactsNeeded, parseCount, readGameFacts } from "./gameFacts";
import { FOREIGN_NEAR_START, NETHER_FOREIGN_BLOCKS, NoNetherStart, SCRUB_HALF, SCRUB_Y, arrivedNear, bestReturnPortalOffset, fillSlices, fortressScrubBox, parseLocate, randomOrigin, startScrubBox, withNetherRedraws, type ReturnPortalSpot } from "./setup";
import { formatSummary, median, summarize, type Outcome, type RunResult } from "./summary";

function result(outcome: Outcome, seconds: number, extra: Partial<RunResult> = {}): RunResult {
  return {
    scenario: "t0-collect-log",
    agent: "smoke",
    run: 1,
    outcome,
    seconds,
    deaths: 0,
    usage: { llmCalls: 0, inputTokens: 0, outputTokens: 0 },
    detail: "",
    origin: null,
    tracePath: "",
    ...extra
  };
}

test("parseLocate reads biome and structure answers", () => {
  assert.deepEqual(parseLocate("The nearest minecraft:forest is at [-112, 71, 240] (133 blocks away)"), { x: -112, z: 240 });
  assert.deepEqual(parseLocate("The nearest minecraft:village is at [48, ~, -304] (310 blocks away)"), { x: 48, z: -304 });
  assert.equal(parseLocate("Could not find a biome of type \"minecraft:forest\" within reasonable distance"), null);
});

test("randomOrigin stays on the 512 grid", () => {
  const origin = randomOrigin(() => 0.75);
  assert.equal(origin.x % 512, 0);
  assert.equal(origin.z % 512, 0);
  assert.deepEqual(origin, { x: 20 * 512, z: 20 * 512 });
});

test("median", () => {
  assert.equal(median([]), null);
  assert.equal(median([5]), 5);
  assert.equal(median([9, 1, 5]), 5);
  assert.equal(median([4, 1, 3, 2]), 2.5);
});

test("summarize: harness errors do not count against the agent", () => {
  const results = [
    result("success", 10, { deaths: 1, usage: { llmCalls: 3, inputTokens: 100, outputTokens: 20 } }),
    result("success", 30),
    result("timeout", 180, { usage: { llmCalls: 5, inputTokens: 400, outputTokens: 50 } }),
    result("false_claim", 12),
    result("harness_error", 0)
  ];
  const summary = summarize(results);
  assert.equal(summary.runs, 4);
  assert.equal(summary.successes, 2);
  assert.equal(summary.successRate, 0.5);
  assert.equal(summary.medianSecondsToSuccess, 20);
  assert.equal(summary.deaths, 1);
  assert.equal(summary.llmCalls, 8);
  assert.equal(summary.inputTokens, 500);
  assert.equal(summary.outputTokens, 70);
  assert.deepEqual(summary.outcomes, { success: 2, timeout: 1, false_claim: 1, harness_error: 1 });

  const text = formatSummary(summary, results);
  assert.match(text, /Success 2\/4 \(50%\)/);
  assert.match(text, /1 run\(s\) did not start/);
});

test("summarize: no countable runs gives no rate instead of 0%", () => {
  const summary = summarize([result("harness_error", 0)]);
  assert.equal(summary.runs, 0);
  assert.equal(summary.successRate, null);
  assert.match(formatSummary(summary, []), /\(n\/a\)/);
});

test("c1: the gold block carried back into the room, not only carried", () => {
  const scenario = findScenario("c1-flooded-cave");
  assert.ok(scenario);
  // The spread point at the block (100, 70, -20)'s middle; the setup's tp 1.5 west and 0.5 south of
  // it, 32 down: the bot at (99.0, 38, -19.0), its block the origin.
  const origin = { x: 99, y: 38, z: -19 };
  const success = resolveSuccess(scenario, { botUsername: "EvalBot", origin });
  const at = (x: number, z: number, gold = 1, y = 38): WorldState => ({ position: { x, y, z }, dimension: "overworld", health: 20, food: 20, inventory: gold ? { gold_block: gold } : {}, blockAt: () => null });
  // The room: blocks x 97 to 100, z -21 to -19 (the fill's ~-3 to ~0 and ~-1 to ~1 from 100.5, -19.5).
  for (const [x, z] of [[99, -19], [97.3, -20.7], [100.7, -20.7], [97.3, -18.3], [100.7, -18.3]]) assert.equal(evaluate(success, at(x, z)).ok, true, `${x}, ${z}`);
  assert.equal(evaluate(success, at(100.7, -18.3, 1, 39.25)).ok, true, "a jump in the room's corner");
  assert.equal(evaluate(success, at(99, -19, 0)).ok, false, "no gold");
  // In the tunnel (blocks x 101 to 140 at z -20): its mouth only.
  assert.equal(evaluate(success, at(102.5, -19.5)).ok, false, "2 into the tunnel");
  assert.equal(evaluate(success, at(140.5, -19.5)).ok, false, "at the gold's end");
});

test("6e: no scenario sets a spawn point of its own (the owner's word: a respawn at the surface, as a player's); the setup's at the surface start, a Nether start's anchor or the arena's shore is the one", () => {
  const own = SCENARIOS.filter((s) => (s.setup?.commands ?? []).some((c) => /\bspawnpoint\b/.test(c))).map((s) => s.id);
  assert.deepEqual(own, [], "c1's room 32 down was the last");
});

test("scenario ids are unique and every scenario has a time budget", () => {
  const ids = SCENARIOS.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const s of SCENARIOS) {
    assert.ok(s.budget.maxSeconds > 0, s.id);
  }
});

test("b0 derives goal text and success condition from the start position", () => {
  const scenario = findScenario("b0-place-block-at");
  assert.ok(scenario);
  const ctx = { botUsername: "EvalBot", origin: { x: 10, y: 70, z: -5 } };
  assert.match(resolveGoal(scenario, ctx), /x=13, y=72, z=-5/);

  const success = resolveSuccess(scenario, ctx);
  const world = (block: string | null): WorldState => ({
    position: { x: 10, y: 70, z: -5 },
    dimension: "overworld",
    health: 20,
    food: 20,
    inventory: {},
    blockAt: (pos) => (pos.x === 13 && pos.y === 72 && pos.z === -5 ? block : "air")
  });
  assert.equal(evaluate(success, world("air")).ok, false);
  assert.equal(evaluate(success, world("cobblestone")).ok, true);
});

test("summarize adds up cached input tokens and the summary shows them", () => {
  const results = [
    result("success", 10, { agent: "brain", usage: { llmCalls: 4, inputTokens: 20000, cachedInputTokens: 15000, outputTokens: 900 } }),
    result("gave_up", 20, { agent: "brain", usage: { llmCalls: 2, inputTokens: 8000, cachedInputTokens: 4000, outputTokens: 300 } }),
    // Agents that do not know about caching leave the field out.
    result("timeout", 30, { agent: "brain", usage: { llmCalls: 1, inputTokens: 100, outputTokens: 10 } })
  ];
  const summary = summarize(results);
  assert.equal(summary.inputTokens, 28100);
  assert.equal(summary.cachedInputTokens, 19000);
  assert.match(formatSummary(summary, results), /tokens in 28100 \(cached 19000\) out 1210/);
});

test("t3 asks for an iron pickaxe from nothing, with a generous budget", () => {
  const scenario = findScenario("t3-iron-pickaxe");
  assert.ok(scenario);
  const ctx = { botUsername: "EvalBot", origin: { x: 0, y: 70, z: 0 } };
  assert.deepEqual(resolveSuccess(scenario, ctx), { type: "inventory", item: "iron_pickaxe", min: 1 });
  assert.match(resolveGoal(scenario, ctx), /iron pickaxe/i);
  const t2 = findScenario("t2-stone-pickaxe");
  assert.ok(t2 && scenario.budget.maxSeconds > t2.budget.maxSeconds && (scenario.budget.maxLlmCalls ?? 0) > (t2.budget.maxLlmCalls ?? 0));
});

test("the brain agent is registered and fails fast without an API key", async () => {
  const agent = findAgent("brain");
  assert.ok(agent);
  const saved = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "";
  try {
    await assert.rejects(agent.start({ bot: {} as Bot, goal: "g", trace: () => undefined }), /brain agent needs OPENAI_API_KEY in \.env/);
  } finally {
    if (saved === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = saved;
  }
});

test("the brain's result maps onto the harness's finish", () => {
  const usage = { llmCalls: 1, inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 };
  const base = { turns: 1, usage, success: false, summary: "", compactions: 0 };
  assert.deepEqual(finishFromResult({ ...base, outcome: "finished", success: true, summary: "made it" }), { claimedSuccess: true, note: "made it" });
  assert.deepEqual(finishFromResult({ ...base, outcome: "finished", success: false, summary: "no iron" }), { claimedSuccess: false, note: "no iron" });
  assert.deepEqual(finishFromResult({ ...base, outcome: "gave_up", summary: "stopped calling tools" }), { claimedSuccess: false, note: "gave up: stopped calling tools" });
  assert.deepEqual(finishFromResult({ ...base, outcome: "limit", summary: "turn limit of 300 reached" }), { claimedSuccess: false, note: "brain limit: turn limit of 300 reached" });
  assert.deepEqual(finishFromResult({ ...base, outcome: "stopped", summary: "x" }), { claimedSuccess: false, note: "stopped" });
});

test("diamond scenarios: from nothing, from an iron kit, and a death scenario with a timed kill", () => {
  const ctx = { botUsername: "EvalBot", origin: { x: 0, y: 70, z: 0 } };
  const t4 = findScenario("t4-diamond");
  const k4 = findScenario("k4-diamond-with-iron-kit");
  const d1 = findScenario("d1-death-iron-pickaxe");
  assert.ok(t4 && k4 && d1);
  assert.deepEqual(resolveSuccess(t4, ctx), { type: "inventory", item: "diamond", min: 1 });
  assert.deepEqual(resolveSuccess(k4, ctx), { type: "inventory", item: "diamond", min: 1 });
  assert.ok(t4.budget.maxSeconds >= 3600 && (t4.budget.maxLlmCalls ?? 0) >= 500);
  assert.ok(k4.setup?.give?.some((g) => g.item === "minecraft:iron_pickaxe"));
  assert.deepEqual(d1.timed, [{ afterSeconds: 45, command: "kill {bot}" }]);
  assert.deepEqual(resolveSuccess(d1, ctx), { type: "inventory", item: "iron_pickaxe", min: 1 });
});

test("Nether scenarios: a portal, obsidian, a blaze rod from a Nether start, and the whole trip from an iron kit", () => {
  const ctx = { botUsername: "EvalBot", origin: { x: 0, y: 70, z: 0 } };
  const [n0, n1, n2, k5] = ["n0-enter-nether", "n1-obsidian", "n2-blaze-rod", "k5-blaze-rods-and-back"].map((id) => findScenario(id));
  assert.ok(n0 && n1 && n2 && k5);
  assert.deepEqual(resolveSuccess(n0, ctx), { type: "dimension", name: "the_nether" });
  assert.equal(n0.setup?.give?.find((g) => g.item === "minecraft:obsidian")?.count, 14);
  assert.deepEqual(resolveSuccess(n1, ctx), { type: "inventory", item: "obsidian", min: 10 });
  assert.ok(n1.setup?.commands?.some((c) => c.includes("minecraft:lava")), "n1 lays a lava pool");
  assert.deepEqual(n2.setup?.nether, { nearStructure: "minecraft:fortress", range: 48 });
  assert.ok(k5.budget.maxSeconds >= 3600);
  // k5 needs both at once: the rod, and being back in the overworld with it.
  const state = (dimension: string, rods: number): WorldState => ({ position: { x: 0, y: 70, z: 0 }, dimension, health: 20, food: 20, inventory: rods ? { blaze_rod: rods } : {}, blockAt: () => null });
  const k5Success = resolveSuccess(k5, ctx);
  assert.equal(evaluate(k5Success, state("the_nether", 1)).ok, false);
  assert.equal(evaluate(k5Success, state("overworld", 0)).ok, false);
  assert.equal(evaluate(k5Success, state("overworld", 1)).ok, true);
});

test("4a scenarios: bow kits, a warped forest, a stronghold to find and the portal room", () => {
  const ctx = { botUsername: "EvalBot", origin: { x: 0, y: 70, z: 0 } };
  const [n2, n3, e1, e2, e3] = ["n2-blaze-rod", "n3-blaze-rods", "e1-ender-pearls", "e2-find-stronghold", "e3-enter-end"].map((id) => findScenario(id));
  assert.ok(n2 && n3 && e1 && e2 && e3);
  for (const s of [n2, n3, e1]) {
    assert.equal(s.setup?.give?.find((g) => g.item === "minecraft:arrow")?.count, 64, `${s.id} has 64 arrows`);
    assert.ok(s.setup?.give?.some((g) => g.item === "minecraft:bow"), `${s.id} has a bow`);
  }
  assert.deepEqual(resolveSuccess(n3, ctx), { type: "inventory", item: "blaze_rod", min: 7 });
  assert.equal(e1.setup?.nether?.biome, "minecraft:warped_forest");
  assert.deepEqual(resolveSuccess(e2, ctx), { type: "blockNear", block: "end_portal_frame", range: 16 });
  assert.deepEqual(e2.setup?.strongholdDistance, [250, 400]);
  assert.equal(e2.setup?.give?.find((g) => g.item === "minecraft:ender_eye")?.count, 16);
  assert.equal(e3.setup?.portalRoom, true);
  assert.deepEqual(resolveSuccess(e3, ctx), { type: "dimension", name: "the_end" });
});

test("the director agent is registered and fails fast without an API key", async () => {
  const agent = findAgent("director");
  assert.ok(agent);
  const saved = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "";
  try {
    await assert.rejects(agent.start({ bot: {} as Bot, goal: "g", trace: () => undefined }), /needs OPENAI_API_KEY in \.env/);
  } finally {
    if (saved === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = saved;
  }
});

test("a random Nether start with no fit spot near its structure moves on to another one; a requested origin does not", async () => {
  const tried: Array<{ x: number; z: number }> = [];
  const noneNearTheFirst = async (centre: { x: number; z: number }): Promise<void> => {
    tried.push(centre);
    if (tried.length === 1) throw new NoNetherStart("could not find a safe start");
  };
  let drawn = 0;
  const draw = (): { x: number; z: number } => ({ x: 1000 * ++drawn, z: 0 });
  await withNetherRedraws({ x: 0, z: 0 }, true, noneNearTheFirst, () => undefined, draw);
  assert.deepEqual(tried, [{ x: 0, z: 0 }, { x: 1000, z: 0 }]);

  tried.length = 0;
  await assert.rejects(withNetherRedraws({ x: 0, z: 0 }, false, noneNearTheFirst, () => undefined, draw), NoNetherStart);
  assert.equal(tried.length, 1);

  // Three structures at most, and other errors are not retried.
  const never = async (): Promise<void> => {
    throw new NoNetherStart("none");
  };
  let calls = 0;
  await assert.rejects(withNetherRedraws({ x: 0, z: 0 }, true, async () => (calls++, never()), () => undefined, draw), NoNetherStart);
  assert.equal(calls, 3);
  calls = 0;
  await assert.rejects(withNetherRedraws({ x: 0, z: 0 }, true, async () => (calls++, Promise.reject(new Error("rcon"))), () => undefined, draw), /rcon/);
  assert.equal(calls, 1);
});

test("game facts: what a condition needs, the pillar ring, and reading counts over RCON", async () => {
  assert.deepEqual(gameFactsNeeded({ type: "all", of: [{ type: "endCrystals", max: 0 }, { type: "advancement", id: "minecraft:end/kill_dragon" }, { type: "dimension", name: "the_end" }] }), {
    endCrystals: true,
    advancements: ["minecraft:end/kill_dragon"]
  });
  assert.deepEqual(gameFactsNeeded({ type: "inventory", item: "blaze_rod", min: 1 }), { endCrystals: false, advancements: [] });
  // The positions the game's pillars stand at (seen on our server: crystals at 42,0 and 33,24 and -12,-40).
  assert.equal(END_PILLARS.length, 10);
  assert.deepEqual(END_PILLARS[0], { x: 42, z: 0 });
  assert.deepEqual(END_PILLARS[1], { x: 33, z: 24 });
  assert.equal(parseCount("Test passed. Count: 7"), 7);
  assert.equal(parseCount("Test failed"), 0);
  const unloaded = await readGameFacts(async (c) => (c.includes("if loaded") ? "Test failed" : "Test passed. Count: 0"), "Bot", { endCrystals: true, advancements: [] });
  assert.equal(unloaded.endCrystals, null, "not loaded is not zero");
  const loaded = await readGameFacts(async (c) => (c.includes("if loaded") ? "Test passed" : c.includes("end_crystal") ? "Test passed. Count: 4" : "Test failed"), "Bot", { endCrystals: true, advancements: ["minecraft:end/kill_dragon"] });
  assert.deepEqual(loaded, { endCrystals: 4, advancements: { "minecraft:end/kill_dragon": false } });
});

test("the death scenarios (5e): kills on a condition, d3's lava death and spares, d4's latest time", () => {
  const ctx = { botUsername: "EvalBot", origin: { x: 0, y: 70, z: 0 } };
  const d2 = findScenario("d2-death-at-the-iron")!;
  const d3 = findScenario("d3-death-in-lava-spares-at-base")!;
  const d4 = findScenario("d4-death-at-the-spawner")!;
  assert.equal(resolveTimed(findScenario("d1-death-iron-pickaxe")!, ctx)[0].when, undefined, "d1's kill stays at a set time");
  const [kill2] = resolveTimed(d2, ctx);
  assert.deepEqual(kill2.commands, ["kill EvalBot"]);
  const iron = (inventory: Record<string, number>): boolean => evaluate(kill2.when!, { position: { x: 0, y: 0, z: 0 }, dimension: "overworld", health: 20, food: 20, inventory, blockAt: () => "air" }).ok;
  assert.equal(iron({ raw_iron: 1 }), false);
  assert.equal(iron({ raw_iron: 2 }), true);
  assert.equal(iron({ iron_ingot: 1 }), true);
  const [lava] = resolveTimed(d3, ctx);
  assert.ok(lava.commands.includes("damage EvalBot 1000 minecraft:lava"), "a lava death: the death line says so");
  assert.ok(lava.commands.indexOf("damage EvalBot 1000 minecraft:lava") > lava.commands.findIndex((c) => c.endsWith("fill ~ ~ ~ ~ ~1 ~ minecraft:lava")), "the lava is there before the death");
  assert.match(lava.commands[lava.commands.length - 1], /^kill @e\[type=minecraft:marker,tag=d3_death\]$/);
  assert.match(resolveGoal(d3, ctx), /the chest at x=8, y=70, z=5 holds spares of that kit\.$/);
  assert.equal(d3.setup?.commands?.filter((c) => c.includes("item replace block ~8 ~ ~5")).length, d3.setup?.give?.length, "the chest holds a copy of the kit");
  const [kill4] = resolveTimed(d4, ctx);
  assert.deepEqual([kill4.when, kill4.latestSeconds], [{ type: "blockNear", block: "spawner", range: 24 }, 360]);
  assert.deepEqual(resolveSuccess(d4, ctx), resolveSuccess(findScenario("n2-blaze-rod")!, ctx));
  // n2's goal since 5l says too that the kit comes again at each respawn; d4's death is the bare one.
  assert.ok(resolveGoal(findScenario("n2-blaze-rod")!, ctx).startsWith(resolveGoal(d4, ctx)), "n2's start and goal");
  assert.equal(findScenario("n2-blaze-rod")!.setup?.rekitOnRespawn, true);
  assert.equal(d4.setup?.rekitOnRespawn, undefined, "d4: the kit lies at the spawner, none given again");
});

test("an agent whose last task ended in an error (the model out of reach) is an agent_error, not a give-up (4m)", async () => {
  const { finishOfLastTask, outcomeOfFinish } = await import("./agents/agent");
  const error = finishOfLastTask({ goal: "Obtain 7 blaze rods.", outcome: "error: the model could not be reached for 300 s (9 tries): OpenAI request failed: no status Request timed out.", summary: "" });
  assert.equal(outcomeOfFinish(error), "agent_error");
  assert.match(error.error ?? "", /^error: the model could not be reached/);
  assert.equal(outcomeOfFinish(finishOfLastTask({ goal: "x", outcome: "gave_up", claimedSuccess: false, summary: "no rods" })), "gave_up");
  assert.equal(outcomeOfFinish(finishOfLastTask({ goal: "x", outcome: "finished", claimedSuccess: true, summary: "done" })), "false_claim");
});

test("a run of hours is not ended by the agent's own limits before its budget; a short one keeps the defaults (5f)", async () => {
  const { limitsForBudget } = await import("./agents/brainAgent");
  const long = limitsForBudget({ maxSeconds: 5 * 3600, maxLlmCalls: 3000 });
  assert.equal(long.limits.maxTurns, 3000);
  assert.ok((long.limits.maxWallMs ?? 0) > 5 * 3600 * 1000);
  assert.ok((long.limits.maxTokens ?? 0) >= 3000 * 100_000);
  assert.ok((long.directorLimits.maxWallMs ?? 0) > 5 * 3600 * 1000);
  assert.ok((long.directorLimits.maxWorkers ?? 0) >= 15);
  const short = limitsForBudget({ maxSeconds: 600, maxLlmCalls: 100 });
  assert.deepEqual(short.limits, { maxTurns: 300, maxTokens: 30_000_000, maxWallMs: 2 * 3600 * 1000 });
  assert.equal(short.directorLimits.maxWallMs, 3 * 3600 * 1000);
});

test("6e: a scenario's restartSeconds (the fastest start in the runs) becomes the loop's restartMs; r1 has its 3,184 s, z1 none (a give-up after a death held while any time is left)", async () => {
  const { limitsForBudget } = await import("./agents/brainAgent");
  const r1 = findScenario("r1-six-rods-and-back");
  assert.equal(r1?.budget.restartSeconds, 3184);
  assert.equal(limitsForBudget(r1!.budget).limits.restartMs, 3_184_000);
  const z1 = findScenario("z1-dragon-from-nothing");
  assert.equal(z1?.budget.restartSeconds, undefined);
  assert.equal(limitsForBudget(z1!.budget).limits.restartMs, undefined, "the loop's default, 0");
});

test("perception: the eval's default stays open; the whole run z1 asks for vanilla, and (5p) the fortress search n4 and (5t) the boat descent n5, only they (5g)", async () => {
  const { EVAL_DEFAULT_PERCEPTION } = await import("./runner");
  const { resolvePerception } = await import("../body/perception");
  assert.equal(EVAL_DEFAULT_PERCEPTION, "open");
  const z1 = findScenario("z1-dragon-from-nothing");
  assert.equal(z1?.perception, "vanilla");
  // 6f: the leg of the whole run from the Nether to the bow and arrows sees what a player sees too; 6h: the trade run by a village too;
  // 6l: z1's first 100 minutes as z1; 6o: c3 below ground; 6q: the caves' two measurements (iron, a portal at a lava lake) from a fresh spot.
  // 9w: sm1, how the model looks for ore from a pocket at y 16.
  // mode1 to mode4: the deep dark's ten (an ancient city is known by what is seen and heard there); wither1: the wither's two.
  assert.deepEqual(SCENARIOS.filter((s) => s.perception !== undefined).map((s) => s.id), ["n4-find-fortress", "n6-gold-helmet-nuggets", "n5-boat-down", "a1-bow-and-arrows", "t1-arrows-by-trade", "c2-meals-fresh", "cv1-iron-fresh", "cv2-portal-fresh", "sm1-iron-at-y16", "c3-cook-below", "z1-dragon-from-nothing", "z1-complete-minecraft", "z1-first-100", "ac1-warden", "ac2-city-centre", "ac3-city-pass", "ac4-city-chest", "ac5-warden-called", "ac6-city-through", "ac7-city-portal", "ac8-city-diamond", "ac9-city-leave", "ac10-over-city-diamond", "wi1-wither", "wi2-nether-star"]);
  const env = {} as NodeJS.ProcessEnv;
  assert.deepEqual(resolvePerception({ env, scenario: z1?.perception, fallback: EVAL_DEFAULT_PERCEPTION }), { perception: { mode: "vanilla" }, from: "scenario" });
  assert.deepEqual(resolvePerception({ env, scenario: findScenario("n2-blaze-rod")?.perception, fallback: EVAL_DEFAULT_PERCEPTION }), { perception: { mode: "open" }, from: "default" });
});

test("k6's return portal: the first offset that passes; when none does, the best tried (no lava under, most ground, least lava on the way, earlier)", () => {
  const spot = (offset: number, ground: number, lavaUnder = false, lavaWay = 0): ReturnPortalSpot => ({ offset, ground, lavaUnder, lavaWay });
  // The review's k6 run (5m): none of the seven passed; 170 had the most ground.
  const k6 = [spot(150, 1), spot(140, 0), spot(160, 2), spot(130, 1), spot(170, 4), spot(120, 2), spot(180, 3)];
  assert.deepEqual(bestReturnPortalOffset(k6), { offset: 170, chosen: "best" });
  assert.deepEqual(bestReturnPortalOffset([spot(150, 1), spot(140, 5, false, 2)]), { offset: 140, chosen: "passed" });
  // Lava under loses to any spot without it, whatever its ground.
  assert.deepEqual(bestReturnPortalOffset([spot(150, 5, true), spot(140, 0, false, 9)]), { offset: 140, chosen: "best" });
  // Then the least lava on the way; a tie goes to the earlier offset.
  assert.deepEqual(bestReturnPortalOffset([spot(150, 3, false, 6), spot(140, 3, false, 4), spot(160, 3, false, 4)]), { offset: 140, chosen: "best" });
  assert.deepEqual(bestReturnPortalOffset([spot(150, 2), spot(140, 2)]), { offset: 150, chosen: "best" });
});

test("round a fortress, what earlier runs left is cleared before the start (5l): a box 96 across over the fortress's heights, in fills under the game's limit, of blocks no Nether makes", () => {
  const box = fortressScrubBox({ x: 10720, z: 14528 });
  assert.deepEqual([box.x1 - box.x0 + 1, box.z1 - box.z0 + 1], [96, 96], "96 across");
  assert.ok(box.x0 <= 10720 - SCRUB_HALF && box.x1 >= 10720 + SCRUB_HALF - 1 && box.z0 <= 14528 - SCRUB_HALF, "round the fortress");
  assert.deepEqual([box.y0, box.y1], [SCRUB_Y.y0, SCRUB_Y.y1]);
  assert.ok(box.y0 > 31 && box.y1 >= 100, "above the lava sea, up to the starts' highest (100) and the towers");
  // Every fill within 32768 blocks, and together they cover the box once.
  const slices = fillSlices(box).map((s) => s.split(" ").map(Number));
  const volume = (b: number[]): number => (b[3] - b[0] + 1) * (b[4] - b[1] + 1) * (b[5] - b[2] + 1);
  for (const s of slices) assert.ok(volume(s) <= 32768, `a fill of ${volume(s)} blocks`);
  assert.equal(slices.reduce((n, s) => n + volume(s), 0), (box.x1 - box.x0 + 1) * (box.y1 - box.y0 + 1) * (box.z1 - box.z0 + 1));
  assert.ok(slices.every((s) => s[0] >= box.x0 && s[3] <= box.x1 && s[1] >= box.y0 && s[4] <= box.y1 && s[2] >= box.z0 && s[5] <= box.z1), "within the box");
  // The start's own box: round the feet, its heights, within one fill.
  const start = startScrubBox({ x: 100, y: 70, z: -50 });
  assert.deepEqual([start.x0, start.x1, start.z0, start.z1, start.y0, start.y1], [88, 112, -62, -38, 62, 82]);
  assert.equal(fillSlices(start).length, 1);
  // The blocks: the kit's and earlier starts', none the Nether generates (a fortress, a bastion, the ground).
  for (const name of ["minecraft:cobblestone", "minecraft:cobbled_deepslate", "#minecraft:dirt", "#minecraft:planks", "minecraft:torch", "minecraft:wall_torch", "minecraft:respawn_anchor"]) assert.ok(NETHER_FOREIGN_BLOCKS.includes(name), name);
  for (const name of ["netherrack", "nether_bricks", "nether_brick_fence", "blackstone", "basalt", "soul_sand", "soul_soil", "magma_block", "glowstone", "gravel", "obsidian", "spawner", "chest", "crimson_nylium", "nether_wart_block", "lava"]) {
    assert.ok(!NETHER_FOREIGN_BLOCKS.some((b) => b.replace(/^#?minecraft:/, "") === name), `${name} stays`);
  }
  // Chests only round the start: the fortress's own loot chests stay.
  assert.deepEqual(FOREIGN_NEAR_START, ["minecraft:chest"]);
});

test("arrivedNear: spreadplayers' range bounds each axis, so a spot near the square's corner is near", () => {
  const at = (x: number, z: number) => ({ entity: { position: { x, z } } });
  // z1g on ba80481: range 128, the bot at dx 112, dz -122 (166 off in a straight line).
  assert.ok(arrivedNear(at(19568, -16506), 19456, -16384, 128));
  assert.ok(arrivedNear(at(19456 + 152, -16384 - 152), 19456, -16384, 128), "the corner with the slack");
  assert.ok(!arrivedNear(at(19456 + 153, -16384), 19456, -16384, 128), "past the slack on one axis");
  assert.ok(!arrivedNear(at(0, 0), 19456, -16384, 128), "a late respawn at the world spawn");
});

test("the owner's whole runs end at the first death (stopOnDeath, 2026-11-22; 19h4: not at one he allows in the End); other scenarios go on", () => {
  assert.equal(findScenario("z1-dragon-from-nothing")?.stopOnDeath, true);
  assert.equal(findScenario("z1-first-100")?.stopOnDeath, true);
  assert.equal(findScenario("n2-blaze-rod")?.stopOnDeath, undefined);
});
