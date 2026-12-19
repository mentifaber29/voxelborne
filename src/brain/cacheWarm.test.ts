// warm1: when the provider's cache of a task's conversation is kept alive (src/brain/cacheWarm.ts), on
// a clock the test drives: 270 s after the start of the request kept warm, then after each keep-alive's
// start, three in a row at most; a request of the task or its end stops the row.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CacheWarmer, cacheWarmKnobs, type WarmClock } from "./cacheWarm";
import type { LlmRequest } from "./llm/types";

const S = 1000;

function manualClock() {
  let now = 0;
  let nextId = 1;
  const timers: Array<{ id: number; at: number; run: () => void }> = [];
  const clock: WarmClock = {
    now: () => now,
    set: (run, ms) => {
      const id = nextId++;
      timers.push({ id, at: now + ms, run });
      return id;
    },
    clear: (handle) => {
      const at = timers.findIndex((t) => t.id === handle);
      if (at >= 0) timers.splice(at, 1);
    }
  };
  const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
  return {
    clock,
    /** Moves the time on by `ms`, running every timer that falls due, in order, and what it awaits. */
    async advance(ms: number): Promise<void> {
      const target = now + ms;
      for (;;) {
        timers.sort((a, b) => a.at - b.at);
        const due = timers[0];
        if (!due || due.at > target) break;
        timers.shift();
        now = due.at;
        due.run();
        await settle();
      }
      now = target;
      await settle();
    },
    set now(value: number) {
      now = value;
    }
  };
}

const request = (text: string): LlmRequest => ({ system: "SYSTEM", tools: [], items: [{ type: "user", text }] });

function warmer(send: (r: LlmRequest, n: number) => Promise<void> = async () => undefined) {
  const time = manualClock();
  const sent: Array<{ text: string; n: number; at: number }> = [];
  const w = new CacheWarmer(async (r, n) => {
    sent.push({ text: (r.items[0] as { text: string }).text, n, at: time.clock.now() });
    await send(r, n);
  }, time.clock);
  return { time, sent, w };
}

test("warm1: the keep-alive goes 270 s after the request's start, not its answer, then from each keep-alive's start, three in a row", async () => {
  assert.deepEqual({ ...cacheWarmKnobs }, { on: true, afterMs: 270 * S, most: 3 });
  const { time, sent, w } = warmer();
  // A long answer: the request started at 0 and was answered a minute later; its start was read at 0.
  time.now = 60 * S;
  w.asked(request("turn 1"), 0);
  await time.advance(209 * S);
  assert.equal(sent.length, 0, "not before 270 s after the start");
  await time.advance(1 * S);
  assert.deepEqual(sent, [{ text: "turn 1", n: 1, at: 270 * S }]);
  await time.advance(3600 * S);
  assert.deepEqual(
    sent.map((s) => [s.n, s.at / S]),
    [
      [1, 270],
      [2, 540],
      [3, 810]
    ],
    "three in a row, then the cache is left to go"
  );
  assert.equal(w.waiting, false);
});

test("warm1: a request of the task, or its end, stops the row; the next request is the one kept warm", async () => {
  const { time, sent, w } = warmer();
  w.asked(request("turn 1"), 0);
  await time.advance(100 * S);
  // The task asks again at 100 s: from its answer on, that request is kept warm.
  w.quiet();
  await time.advance(20 * S);
  w.asked(request("turn 2"), 100 * S);
  await time.advance(400 * S);
  assert.deepEqual(sent, [{ text: "turn 2", n: 1, at: 370 * S }]);
  w.quiet();
  await time.advance(3600 * S);
  assert.equal(sent.length, 1, "the task ended: nothing more");
});

test("warm1: an answer that came later than the time keeps warm at once; a failed keep-alive does not end the row", async () => {
  let fail = true;
  const { time, sent, w } = warmer(async () => {
    if (fail) {
      fail = false;
      throw new Error("529 overloaded");
    }
  });
  time.now = 300 * S;
  w.asked(request("slow"), 0);
  await time.advance(0);
  assert.deepEqual(sent, [{ text: "slow", n: 1, at: 300 * S }], "past 270 s already: at once");
  await time.advance(270 * S);
  assert.deepEqual(
    sent.map((s) => s.n),
    [1, 2],
    "the failure was the send's to say; the row went on"
  );
});

test("warm1: a keep-alive still on its way when the task asks again starts none of its row after it", async () => {
  let release: () => void = () => undefined;
  const { time, sent, w } = warmer(
    (_r, n) =>
      new Promise<void>((resolve) => {
        if (n === 1) release = resolve;
        else resolve();
      })
  );
  w.asked(request("turn 1"), 0);
  await time.advance(270 * S);
  assert.equal(sent.length, 1);
  w.asked(request("turn 2"), 275 * S);
  release();
  await time.advance(300 * S);
  assert.deepEqual(
    sent.map((s) => `${s.text} ${s.n} ${s.at / S}`),
    ["turn 1 1 270", "turn 2 1 545"],
    "the old row's keep-alive ended without a successor"
  );
});
