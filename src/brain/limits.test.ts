// lim1 (docs/phases/lim1.md): a task of `npm run agent` has no limit of turns, tokens or time of the code's own; the owner's
// budget ends it. The beach village's task of 2026-12-08 ended at "turn limit of 300 reached" with its tower not begun.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FakeLlmClient, callTool, lastToolResult, type FakeTurn } from "./llm/fakeClient";
import { Brain, DEFAULT_LIMITS, OWNER_LIMITS, limitsOf, ownerLimitWords, type BrainOptions } from "./loop";
import { plainData } from "./spawn/hive";
import { fakeBody } from "./testing/fakeBody";

function setup(script: FakeTurn[], options: Partial<BrainOptions> = {}) {
  const llm = new FakeLlmClient(script);
  const body = fakeBody();
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const brain = new Brain({ llm, body, goal: "Build a tall tower.", trace: (type, data) => traces.push({ type, data }), checkIntervalMs: 20, ...options });
  return { llm, body, brain, traces };
}

test("lim1 the limits a loop runs with: the defaults, what is given over them, null as none", () => {
  assert.deepEqual(limitsOf(), DEFAULT_LIMITS);
  assert.deepEqual(limitsOf({}), DEFAULT_LIMITS);
  assert.deepEqual(limitsOf({ maxTurns: 2 }), { ...DEFAULT_LIMITS, maxTurns: 2 });
  assert.deepEqual(limitsOf({ maxWallMs: 1000, restartMs: 500 }), { ...DEFAULT_LIMITS, maxWallMs: 1000, restartMs: 500 });
  const none = limitsOf(OWNER_LIMITS);
  assert.deepEqual([none.maxTurns, none.maxTokens, none.maxWallMs, none.restartMs], [Infinity, Infinity, Infinity, 0]);
  assert.deepEqual(limitsOf({ maxTurns: null }), { ...DEFAULT_LIMITS, maxTurns: Infinity }, "one of them alone");
  assert.deepEqual(limitsOf({ maxTurns: Number.NaN, restartMs: null }), DEFAULT_LIMITS, "not a number: the default");
});

test("lim1 the owner's limits cross to a worker process as they are (JSON has no Infinity): a sub-agent there has none either", () => {
  const crossed = plainData({ limits: OWNER_LIMITS, owners: ["Ada"] }) as { limits: typeof OWNER_LIMITS };
  assert.deepEqual(crossed.limits, { maxTurns: null, maxTokens: null, maxWallMs: null });
  assert.deepEqual(limitsOf(crossed.limits), limitsOf(OWNER_LIMITS));
  // What the line before would have made of it: a limit of 0 turns.
  assert.equal(JSON.parse(JSON.stringify({ maxTurns: Infinity })).maxTurns, null);
});

test("lim1 a task with the owner's limits goes on past 300 turns to its finish", async () => {
  const turns: FakeTurn[] = Array.from({ length: 320 }, () => callTool("observe"));
  const { brain } = setup([...turns, callTool("finish", { success: true, summary: "the tower stands", criterion_observed: "18 high" })], { limits: OWNER_LIMITS });
  const result = await brain.run();
  assert.equal(result.outcome, "finished");
  assert.equal(result.turns, 321);
});

test("lim1 with nothing given a loop keeps the defaults: the same script ends at 300 turns", async () => {
  const turns: FakeTurn[] = Array.from({ length: 320 }, () => callTool("observe"));
  const { brain } = setup(turns);
  const result = await brain.run();
  assert.equal(result.outcome, "limit");
  assert.match(result.summary, /turn limit of 300 reached/);
});

test("lim1 what ends such a task: the owner's budget, said in its own words", async () => {
  const { llm, brain } = setup([callTool("observe"), callTool("observe"), callTool("observe"), callTool("observe")], { limits: OWNER_LIMITS });
  const spent = "the owner's budget is spent: 2,000,000 of 2,000,000 tokens since 2026-12-08 20:00 UTC (raise or reset it in the dashboard)";
  (llm as unknown as { limit: () => string | null }).limit = () => (llm.requests.length >= 2 ? spent : null);
  const result = await brain.run();
  assert.equal(result.outcome, "limit");
  assert.equal(result.summary, spent);
  assert.equal(result.turns, 2);
});

test("lim1 a program of a task with no time limit gets the time it asks for", async () => {
  const { body, brain } = setup([callTool("run_program", { code: "await mc.wait(1)", timeout_seconds: 600 }), callTool("finish", { success: true, summary: "done", criterion_observed: "seen" })], { limits: OWNER_LIMITS });
  await brain.run();
  assert.equal(body.programs[0].timeoutMs, 600_000);
});

test("lim1 a give-up after a death in a task with no time limit is held without a time left to name", async () => {
  const body = fakeBody((code, world) => {
    if (code !== "die") return {};
    world.addEvent({ type: "chat", message: "EvalBot drowned", source: "system" });
    world.addEvent({ type: "death", position: { x: 150, y: 56, z: 41 }, dimension: "overworld", carried: { dirt: 12 } });
    world.addEvent({ type: "respawn", position: { x: 0, y: 70, z: 0 }, dimension: "overworld" });
    world.inventory = {};
    return { status: "interrupted", error: { code: "aborted", message: "the program was interrupted: the bot died" } };
  });
  const held: string[] = [];
  const llm = new FakeLlmClient([
    callTool("run_program", { code: "die", timeout_seconds: null }),
    callTool("finish", { success: false, summary: "drowned, giving up" }),
    (request) => {
      held.push(lastToolResult(request));
      return callTool("run_program", { code: "fine", timeout_seconds: null });
    },
    callTool("finish", { success: true, summary: "went on", criterion_observed: "seen" })
  ]);
  const brain = new Brain({ llm, body: { ...body, username: () => "EvalBot" }, goal: "Build a tall tower.", checkIntervalMs: 10, limits: OWNER_LIMITS });
  const result = await brain.run();
  assert.equal(result.outcome, "finished");
  assert.match(held[0], /^Not ended: you give up after a death \(1 death so far\)\. You died 0 s ago \(EvalBot drowned\)/);
  assert.doesNotMatch(held[0], /Infinity|NaN/);
  assert.match(held[0], /The run does not end by a give-up after a death while the task's time is left: run the first step now\.$/);
});

test("lim1 what the owner reads at the agent's start: the budget that ends a task, or that none is set", () => {
  assert.deepEqual(ownerLimitWords({ maxTokens: 20_000_000, maxDollars: null }), { none: false, line: "A task has no limit of turns, tokens or time of its own. The owner's budget ends it: 20,000,000 tokens (the dashboard's Settings)." });
  assert.equal(ownerLimitWords({ maxTokens: 5_000_000, maxDollars: 7.5 }).line, "A task has no limit of turns, tokens or time of its own. The owner's budget ends it: 5,000,000 tokens or $7.50 (the dashboard's Settings).");
  const none = ownerLimitWords({ maxTokens: null, maxDollars: null });
  assert.equal(none.none, true);
  assert.match(none.line, /No budget is set \(the dashboard's Settings: tokens or dollars\), so nothing but its finish or a stop ends a task/);
});
