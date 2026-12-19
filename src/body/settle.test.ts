// A wait for the reflexes (or a death's recovery) before a program has a limit (5m: r1 vanilla held
// one for 7 minutes and more).
import assert from "node:assert/strict";
import { test } from "node:test";
import { settleWithin } from "./settle";

test("a wait that never ends is left at the limit, named; waits that end are waited for", async () => {
  const started = Date.now();
  let calls = 0;
  const late = await settleWithin(
    [
      { name: "a death's recovery", wait: () => (calls++ < 2 ? new Promise((r) => setTimeout(r, 20)) : null) },
      { name: "a reflex", wait: () => new Promise(() => undefined) },
      { name: "a fall", wait: () => null }
    ],
    300
  );
  const took = Date.now() - started;
  assert.deepEqual(late, ["a reflex"]);
  assert.ok(took >= 280 && took < 1000, `left at the limit: ${took} ms`);
  assert.deepEqual(await settleWithin([{ name: "x", wait: () => Promise.resolve() }].slice(0, 0), 100), []);
});

test("a reaction that ignores its abort ends at its limit plus the grace; the wait for it then lets the next program run", async () => {
  const { endsAtLimit, NOT_ENDED } = await import("./settle");
  const controller = new AbortController();
  setTimeout(() => controller.abort("reflex time limit"), 100);
  const started = Date.now();
  // The reaction: never ends, whatever its abort says.
  const reaction = endsAtLimit(new Promise<string>(() => undefined), controller.signal, 150);
  // The program's wait for the reflexes, with its own longer limit: it is not the one that ends it.
  let ended = false;
  void reaction.then(() => {
    ended = true;
  });
  const late = await settleWithin([{ name: "a reflex", wait: () => (ended ? null : reaction) }], 5000);
  const took = Date.now() - started;
  assert.deepEqual(late, [], "the reaction ended: the next program runs");
  assert.equal(await reaction, NOT_ENDED);
  assert.ok(took >= 240 && took < 1000, `at the limit plus the grace: ${took} ms`);
  // One that ends by itself ends as it does.
  const quick = new AbortController();
  assert.equal(await endsAtLimit(Promise.resolve("done"), quick.signal, 150), "done");
});
