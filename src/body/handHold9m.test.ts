// Round 9m: the hand's mutex and a wait from inside its own hold (context.ts insideHold, NESTED_HOLD_WAIT_MS). In z9g-s6
// digDown's step made a pickaxe inside its hold of the hand and the craft's hold waited for it for good (88.37 min to the
// death at 125.35). The server test is pickaxeHold9m.itest.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Mutex, NESTED_HOLD_WAIT_MS, insideHold } from "./context";
import { ActionError } from "./errors";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

test("a hold that waits for the hand inside itself: the inner wait given up after NESTED_HOLD_WAIT_MS with words that say so, not for good", async () => {
  assert.equal(NESTED_HOLD_WAIT_MS, 2000);
  const hand = new Mutex();
  const t0 = Date.now();
  let inner: unknown = null;
  const outer = await hand.run(async () => {
    assert.equal(insideHold(hand), true);
    // digDown's step: the pickaxe's craft takes the hand inside the step's hold.
    await hand.run(async () => "crafted", { what: "crafting stone_pickaxe" }).catch((e: unknown) => (inner = e));
    return "the step went on";
  });
  const ms = Date.now() - t0;
  assert.equal(outer, "the step went on");
  assert.ok(inner instanceof ActionError && inner.code === "failed", String(inner));
  assert.match((inner as Error).message, /^crafting stone_pickaxe: asked for the hand from inside its own hold of it: given up after 2 s/);
  assert.ok(ms >= 1900 && ms < 3000, `${ms} ms`);
  assert.equal(hand.locked, false, "the hand free after");
  assert.equal(insideHold(hand), false, "outside the hold");
  // And the hand serves the next holder at once.
  assert.equal(await hand.run(async () => 3), 3);
});

test("not nested: another chain's wait, a timer the hold left behind, another mutex", async () => {
  const hand = new Mutex();
  const other = new Mutex();
  const order: string[] = [];
  // Another chain waits as long as the holder holds (2.5 s here, past the nested limit): no error.
  const holder = hand.run(async () => {
    order.push("holder");
    assert.equal(await other.run(async () => insideHold(other)), true, "another mutex inside a hold of the hand: its own hold");
    await sleep(2500);
  });
  await sleep(10);
  assert.equal(insideHold(hand), false, "the test's own chain holds nothing");
  const waiter = hand.run(async () => void order.push("waiter"));
  await holder;
  await waiter;
  assert.deepEqual(order, ["holder", "waiter"]);
  // A timer started inside a hold that fires after it ended: holds nothing any more, gets the hand as anyone.
  let late: Promise<string> | null = null;
  await hand.run(async () => {
    setTimeout(() => (late = hand.run(async () => "the timer's turn")), 50);
  });
  await sleep(120);
  assert.equal(await late, "the timer's turn");
  // A timer that fires while the hold still runs (not awaited by it): waits and gets the hand once the hold ends, within the limit.
  let early: Promise<string> | null = null;
  await hand.run(async () => {
    setTimeout(() => (early = hand.run(async () => "after the hold")), 10);
    await sleep(400);
  });
  assert.equal(await early, "after the hold");
});
