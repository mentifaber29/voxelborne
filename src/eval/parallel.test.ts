import assert from "node:assert/strict";
import { test } from "node:test";
import { planServers, spreadRuns, type Candidate } from "./parallel";
import type { Outcome, RunResult } from "./summary";
import { BEHIND_STREAK, digestTicks, formatTicks, parseTickQuery, sampleBehind, type TickSample } from "./ticks";

function result(run: number, server: number, outcome: Outcome = "success", error?: string): RunResult {
  return {
    scenario: "t0-collect-log",
    agent: "smoke",
    run,
    outcome,
    seconds: 1,
    deaths: 0,
    usage: { llmCalls: 0, inputTokens: 0, outputTokens: 0 },
    detail: "",
    origin: null,
    tracePath: "",
    server,
    ...(error ? { error } : {})
  };
}

const pool: Candidate[] = [
  { n: 1, state: "free" },
  { n: 2, state: "locked", holder: "npm run test:body (pid 7)" },
  { n: 3, state: "free" },
  { n: 4, state: "down" }
];

test("planServers takes free servers only, at most one per run", () => {
  assert.deepEqual(planServers(2, 5, pool), { servers: [1, 3], note: null });
  assert.deepEqual(planServers(4, 1, pool), { servers: [1], note: null });
  assert.deepEqual(planServers(2, 5, pool, 3).servers, [3, 1]);
  assert.deepEqual(planServers(2, 5, pool, 2).servers, [1, 3], "a locked preferred server is not used");
});

test("planServers says when fewer servers are free than asked for", () => {
  const plan = planServers(3, 3, pool);
  assert.deepEqual(plan.servers, [1, 3]);
  assert.match(plan.note ?? "", /asked for 3 servers, 2 free: server 1, server 3; server 2 in use by npm run test:body \(pid 7\)/);
  const none = planServers(2, 2, [{ n: 1, state: "down" }]);
  assert.deepEqual(none.servers, []);
  assert.match(none.note ?? "", /no free server/);
});

test("spreadRuns: every run once, each server one run at a time, results in run order", async () => {
  const busy = new Set<number>();
  const order: string[] = [];
  const results = await spreadRuns(
    [1, 2, 3, 4, 5],
    [1, 3],
    async (run, server) => {
      assert.ok(!busy.has(server), `server ${server} runs one run at a time`);
      busy.add(server);
      order.push(`${run}@${server}`);
      await new Promise((resolve) => setTimeout(resolve, run === 1 ? 30 : 5));
      busy.delete(server);
      return result(run, server);
    },
    async () => true,
    (run, reason) => result(run, 0, "harness_error", reason)
  );
  assert.deepEqual(results.map((r) => r.run), [1, 2, 3, 4, 5]);
  // Run 1 is slow, so server 3 takes runs 2 to 4 meanwhile.
  assert.deepEqual(order.slice(0, 2), ["1@1", "2@3"]);
  assert.ok(results.filter((r) => r.server === 3).length >= 3);
});

test("spreadRuns: a server that fails takes down only its own run, the others take the rest", async () => {
  const retired: number[] = [];
  const done: number[] = [];
  const results = await spreadRuns(
    [1, 2, 3, 4],
    [1, 2],
    async (run, server) => {
      await new Promise((resolve) => setTimeout(resolve, server === 2 ? 1 : 10));
      return server === 2 ? result(run, server, "disconnected", "socket closed") : result(run, server);
    },
    async (server) => server !== 2,
    (run, reason) => result(run, 0, "harness_error", reason),
    { retired: (server) => retired.push(server), done: (server) => done.push(server) }
  );
  assert.deepEqual(retired, [2]);
  assert.deepEqual(done, [2, 1], "each server is let go once, the retired one first");
  assert.deepEqual(results.map((r) => [r.run, r.server, r.outcome]), [
    [1, 1, "success"],
    [2, 2, "disconnected"],
    [3, 1, "success"],
    [4, 1, "success"]
  ]);
});

test("spreadRuns: a run that fails on a server that still answers does not retire it", async () => {
  const results = await spreadRuns(
    [1, 2],
    [1],
    async (run, server) => result(run, server, run === 1 ? "harness_error" : "success"),
    async () => true,
    (run, reason) => result(run, 0, "harness_error", reason)
  );
  assert.deepEqual(results.map((r) => r.outcome), ["harness_error", "success"]);
});

test("spreadRuns: runs left when every server is gone come back as harness errors", async () => {
  const results = await spreadRuns(
    [1, 2, 3],
    [1],
    async (run, server) => result(run, server, "harness_error", "RCON: connection closed"),
    async () => false,
    (run, reason) => result(run, 0, "harness_error", reason)
  );
  assert.equal(results.length, 3);
  assert.match(results[2].error ?? "", /no server left \(server 1 after run 1: RCON: connection closed\)/);
});

const QUERY =
  "The game is running normallyTarget tick rate: 20.0 per second.\n\u001b[0mAverage time per tick: 8.1ms (Target: 50.0ms)Percentiles: P50: 7.9ms P95: 9.4ms P99: 614.2ms. Sample: 100\n";

test("parseTickQuery reads 1.21.11's answer", () => {
  assert.deepEqual(parseTickQuery(QUERY), { avgMs: 8.1, targetMs: 50, p50Ms: 7.9, p95Ms: 9.4, p99Ms: 614.2, sample: 100, status: "running normally" });
  const lagging = parseTickQuery(
    "The game is running, but can't keep up with the current tick rateTarget tick rate: 20.0 per second.\n\u001b[0mAverage time per tick: 81.1ms (Target: 50.0ms)Percentiles: P50: 4.2ms P95: 400.4ms P99: 1801.8ms. Sample: 100"
  );
  assert.equal(lagging?.status, "running, but can't keep up with the current tick rate");
  assert.equal(lagging?.avgMs, 81.1);
  assert.equal(parseTickQuery("Unknown or incomplete command, see below for error"), null);
});

function tick(avgMs: number, p99Ms = avgMs * 1.5): TickSample {
  return { avgMs, targetMs: 50, p50Ms: avgMs, p95Ms: avgMs, p99Ms, sample: 100, status: "running normally" };
}

test("fell behind: a run of samples over budget marks it, one spike does not", () => {
  assert.equal(sampleBehind(tick(50)), false);
  assert.equal(sampleBehind(tick(50.1)), true);
  // The chunks of a start spot: one slow tick, a P99 far over budget, the mean well under it.
  const start = digestTicks([tick(27.8, 1431), tick(7), tick(8), tick(6)]);
  assert.equal(start.fellBehind, false);
  assert.equal(start.maxP99Ms, 1431);
  // One sample over budget is a moment, not a slow server.
  assert.equal(digestTicks([tick(8), tick(70), tick(9), tick(80), tick(8)]).fellBehind, false);
  const slow = digestTicks([tick(8), ...Array.from({ length: BEHIND_STREAK }, () => tick(95)), tick(9)]);
  assert.equal(slow.fellBehind, true);
  assert.equal(slow.longestBehindStreak, BEHIND_STREAK);
  assert.match(formatTicks(slow), /SERVER FELL BEHIND/);
  assert.equal(digestTicks([]).meanAvgMs, null);
  assert.equal(formatTicks(undefined), "tick n/a");
});
