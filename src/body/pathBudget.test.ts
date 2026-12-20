// w12: the time the path searches of a process share (pathBudget.ts). The pure parts: what a search
// is given of a window, by how many bots and searches there are and by the measured load; what a
// held-back search is credited. The searches themselves need a server (the village run's profile).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { creditSearch, grantPath, joinPathBudget, pathBudgetKnobs, pathBudgetState, pathTurn, resetPathBudget, shareFor, spentPath } from "./pathBudget";

const near = (a: number, b: number, what?: string): void => assert.ok(Math.abs(a - b) < 1e-6, `${what ?? ""} ${a} is not ${b}`);

afterEach(() => {
  resetPathBudget();
  pathBudgetKnobs.on = true;
});

test("a process with one bot is not touched: a search gets all it wants, whatever was spent", () => {
  joinPathBudget({});
  const search = {};
  assert.equal(grantPath(40, search, 1000), 40);
  spentPath(40, 1040);
  assert.equal(grantPath(40, search, 1041), 40, "back to back, as the planning loops run alone");
  assert.equal(pathBudgetState().limited, false);
});

test("with more bots the searches share a part of each 50 ms window, a slice at a time", () => {
  for (let i = 0; i < 10; i++) joinPathBudget({});
  // Ten bots, nothing measured yet: 0.85 - 0.3 = 55 % of 50 ms = 27.5 ms a window.
  near(shareFor(null, 10), 0.55);
  const [a, b] = [{}, {}];
  assert.equal(grantPath(40, a, 1000), 15, "one slice is 15 ms at most: the other bots' ticks wait behind a slice only");
  spentPath(15, 1015);
  near(grantPath(40, b, 1015), 12.5, "what the window has left:");
  spentPath(12.5, 1027.5);
  assert.equal(grantPath(40, a, 1028), 0, "the window is spent");
  assert.equal(grantPath(40, b, 1049), 0);
  near(grantPath(40, a, 1050), 13.75, "the next window, two searches at work, half of it each:");
});

test("a slice that ran over the window's end counts in the next window", () => {
  for (let i = 0; i < 2; i++) joinPathBudget({});
  const s = {};
  assert.equal(grantPath(40, s, 1040), 15);
  spentPath(22, 1062);
  // The window from 1050: 12 ms of it are gone already.
  assert.equal(grantPath(8, s, 1062), 8);
  spentPath(8, 1070);
  assert.equal(grantPath(40, s, 1070), 15, "17.5 ms left of 37.5 (two bots: 75 %)");
});

test("the share is what the measured load leaves: a slow machine or a large team gives the searches less", () => {
  near(shareFor(0.2, 10), 0.65, "the village run, ten bots' ticks a fifth of the thread:");
  assert.ok(Math.abs(shareFor(0.5, 10) - 0.35) < 1e-9, "a machine half as fast");
  assert.equal(shareFor(0.9, 10), 0.2, "never under a fifth: a bot must still find its way");
  assert.equal(shareFor(0, 2), 0.75, "never over three quarters");
  assert.equal(shareFor(null, 2), 0.75);
  near(shareFor(null, 16), 0.37);
  resetPathBudget(0.5);
  for (let i = 0; i < 3; i++) joinPathBudget({});
  assert.ok(Math.abs(pathBudgetState().share - 0.35) < 1e-9);
});

test("the knob off: as before w12", () => {
  for (let i = 0; i < 10; i++) joinPathBudget({});
  pathBudgetKnobs.on = false;
  assert.equal(grantPath(40, {}, 1000), 40);
});

test("a bot that left no longer counts", () => {
  joinPathBudget({});
  const leave = joinPathBudget({});
  assert.equal(pathBudgetState().limited, true);
  leave();
  assert.equal(pathBudgetState().limited, false);
});

test("a held-back search is credited the time it was not given, up to its own limit once more", () => {
  const search = { startTime: 1000, timeout: 100 };
  assert.equal(creditSearch(search, 30), 30);
  assert.equal(search.startTime, 1030);
  assert.equal(creditSearch(search, 90), 70, "100 ms in all: it ends after twice its limit at the latest");
  assert.equal(search.startTime, 1100);
  assert.equal(creditSearch(search, 10), 0);
  assert.equal(creditSearch({ startTime: 0, timeout: Infinity }, 10), 0, "a search with no limit needs none");
});

test("a planning loop's turn: the event loop let go at once while the window has room, else until the next window", async (t) => {
  joinPathBudget({});
  const alone = Date.now();
  await pathTurn();
  assert.ok(Date.now() - alone < 250, "one bot: the zero timeout it always was (a busy machine takes its time over it)");
  joinPathBudget({});
  const search = {};
  const now = performance.now();
  grantPath(40, search, now);
  spentPath(45, now);
  // pub12d: what the turn asks its timer for is read off the call, and the turns go on as a planning loop's do. A timer
  // of Node goes by a clock of whole milliseconds, so it can come a part of a millisecond before the window's end as
  // performance.now() has it. The search is then given nothing and the loop turns once more (nav.ts, edge.ts: while the
  // result is partial). The line before asked for room after the one turn, and failed for it in one CI run of seven.
  const end = now - (now % pathBudgetKnobs.windowMs) + pathBudgetKnobs.windowMs;
  const rest = (at: number): number => Math.max(0, Math.ceil(end - at));
  const timers = t.mock.method(globalThis, "setTimeout");
  const before = performance.now();
  const turn = pathTurn();
  const called = performance.now();
  timers.mock.restore();
  assert.equal(timers.mock.callCount(), 1);
  const asked = Number(timers.mock.calls[0].arguments[1]);
  assert.ok(asked >= rest(called) && asked <= rest(before), `asked for ${asked} ms with ${rest(before)} ms of the window left`);
  await turn;
  const waited = performance.now() - before;
  assert.ok(waited < 200, `waited ${waited} ms`);
  let given = grantPath(40, search, performance.now());
  while (given === 0 && performance.now() - before < 200) {
    await pathTurn();
    given = grantPath(40, search, performance.now());
  }
  assert.ok(given > 0, "the next window has room");
});
