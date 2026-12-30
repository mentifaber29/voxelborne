// path1: the record of a run's long path searches (searchLog.ts): what it adds up, and that it only listens.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { SearchTally, goalWords, watchSearches, type SearchRecord, type Slice } from "./searchLog";

const slice = (context: unknown, status: string, time: number, nodes = 10, moves = 0): Slice => ({ context, status, time, visitedNodes: nodes, path: { length: moves } });

test("path1: a goal's searches added up, each beginning anew counted with its reason", () => {
  const tally = new SearchTally("walk", "1,2,3 within 8", "0,64,0");
  const [a, b, c] = [{}, {}, {}];
  tally.slice(slice(a, "partial", 40));
  tally.slice(slice(a, "partial", 3500));
  tally.reset("stuck");
  tally.slice(slice(b, "partial", 40));
  tally.slice(slice(b, "partial", 6000));
  // The library says nothing where it has no way yet.
  tally.slice(slice(c, "partial", 40));
  tally.slice(slice(c, "timeout", 10_000, 18_000, 1));
  assert.deepEqual(tally.record(), { by: "walk", to: "1,2,3 within 8", from: "0,64,0", ms: 19_500, searches: 3, again: { stuck: 1, unsaid: 1 }, stuck: 1, status: "timeout", moves: 1, nodes: 18_000 });
});

test("path1: a plan made anew after one that ended is no beginning anew, and short searching leaves no record", () => {
  const tally = new SearchTally("walk", "1,2,3", "0,64,0");
  tally.slice(slice({}, "success", 5));
  tally.reset("block_updated");
  tally.slice(slice({}, "success", 7));
  assert.equal(tally.record(), null);
  assert.deepEqual(tally.record(0), { by: "walk", to: "1,2,3", from: "0,64,0", ms: 12, searches: 2, status: "success", moves: 0, nodes: 10 });
});

test("path1: a goal's words", () => {
  assert.equal(goalWords({ x: -15669.5, y: -50, z: -4020, rangeSq: 64 }), "-15670,-50,-4020 within 8");
  assert.equal(goalWords({ x: 4, z: 5 }), "4,5");
  assert.equal(goalWords(new (class GoalReach {})()), "GoalReach");
  assert.equal(goalWords(null), "none");
});

function fakeBot(steps: Slice[]): { bot: EventEmitter & { pathfinder: { getPathFromTo: (...a: unknown[]) => Generator<{ result: Slice }> } }; own: unknown; asked: unknown[][] } {
  const asked: unknown[][] = [];
  const own = function* (...a: unknown[]): Generator<{ result: Slice }> {
    asked.push(a);
    for (const result of steps) yield { result };
  };
  const bot = Object.assign(new EventEmitter(), { entity: { position: { x: 0.5, y: 64, z: -0.5 } }, pathfinder: { getPathFromTo: own } });
  return { bot, own, asked };
}

test("path1: the walk's own searches come from the events, one record a goal; the same goal set again is the same", () => {
  const { bot } = fakeBot([]);
  const records: SearchRecord[] = [];
  const stop = watchSearches(bot as never, (r) => records.push(r));
  const goal = { x: 1, y: 2, z: 3, rangeSq: 9 };
  const [a, b] = [{}, {}];
  bot.emit("goal_updated", goal);
  bot.emit("path_update", slice(a, "partial", 9000));
  bot.emit("goal_updated", goal);
  bot.emit("path_update", slice(b, "partial", 4000));
  // A program cut: the goal taken away under a search.
  bot.emit("goal_updated", null);
  assert.deepEqual(records, [{ by: "walk", to: "1,2,3 within 3", from: "0,64,-1", ms: 13_000, searches: 2, again: { "goal set again": 1 }, status: "left", moves: 0, nodes: 10 }]);
  bot.emit("goal_updated", goal);
  bot.emit("path_update", slice({}, "success", 3));
  bot.emit("goal_reached", goal);
  stop();
  assert.equal(records.length, 1, "a plan of milliseconds leaves none");
  assert.equal(bot.eventNames().length, 0, "nothing listens any more");
});

test("path1: a search beside the walk is handed on slice by slice as it came, and put back as it was", () => {
  const context = {};
  const steps = [slice(context, "partial", 40), slice(context, "partial", 3000), slice(context, "noPath", 6000, 99)];
  const { bot, own, asked } = fakeBot(steps);
  const records: SearchRecord[] = [];
  const stop = watchSearches(bot as never, (r) => records.push(r));
  const got = [...bot.pathfinder.getPathFromTo("m", "start", { x: 1, y: 2, z: 3 }, { timeout: 6000, optimizePath: false })].map((s) => s.result);
  assert.ok(got.length === 3 && got.every((g, i) => g === steps[i]), "the very same slices");
  assert.deepEqual(asked, [["m", "start", { x: 1, y: 2, z: 3 }, { timeout: 6000, optimizePath: false }]]);
  assert.deepEqual(records.map((r) => [r.by, r.ms, r.status, r.nodes]), [["bridges", 6000, "noPath", 99]]);
  // The library's own (no limit named) is passed through as it is.
  const plain = bot.pathfinder.getPathFromTo("m", "start", {}, { timeout: undefined });
  plain.next();
  assert.equal(records.length, 1);
  // One left by its caller is said when the listening ends, at the latest.
  const left = bot.pathfinder.getPathFromTo("m", "start", { x: 1, y: 2, z: 3 }, { timeout: 10_000 });
  left.next();
  left.next();
  stop();
  assert.deepEqual(records.slice(1).map((r) => [r.by, r.ms, r.status]), [["plan", 3000, "left"]]);
  assert.equal(bot.pathfinder.getPathFromTo, own);
});

test("path1: the path library loaded after the listening began is taken at the walk's first goal", () => {
  const { bot } = fakeBot([slice({}, "timeout", 10_000)]);
  const { pathfinder } = bot;
  delete (bot as { pathfinder?: unknown }).pathfinder;
  const records: SearchRecord[] = [];
  const stop = watchSearches(bot as never, (r) => records.push(r));
  bot.pathfinder = pathfinder;
  bot.emit("goal_updated", null);
  bot.pathfinder.getPathFromTo("m", "start", { x: 1, y: 2, z: 3 }, { timeout: 10_000 }).next();
  stop();
  assert.deepEqual(records.map((r) => [r.by, r.status]), [["plan", "timeout"]]);
});

test("path1: a walk stuck at one step again and again is said, however short its searches", () => {
  const tally = new SearchTally("walk", "1,2,3", "0,64,0");
  tally.slice(slice({}, "success", 40, 5, 3));
  tally.reset("stuck");
  tally.slice(slice({}, "success", 40, 5, 3));
  assert.equal(tally.record(), null, "once is every walk's");
  tally.reset("stuck");
  tally.slice(slice({}, "success", 40, 5, 3));
  assert.deepEqual(tally.record(), { by: "walk", to: "1,2,3", from: "0,64,0", ms: 120, searches: 3, stuck: 2, status: "success", moves: 3, nodes: 5 });
});
