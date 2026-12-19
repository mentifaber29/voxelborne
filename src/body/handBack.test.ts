// Reflexes handing one target back and forth (5j, handBack.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { HAND_BACK_WINDOW_MS, HandBacks } from "./handBack";

test("two reflexes cannot hand the same target back and forth more than twice in 10 s, unless it hit the bot or came into reach", () => {
  const blaze = 7;
  const ledger = new HandBacks();
  // defend, fight_close, defend: each gave up on the blaze out of reach, nothing changed.
  let t = 1000;
  for (const name of ["defend", "fight_close", "defend"]) {
    assert.equal(ledger.mayStart(blaze, t, 0, false), true, `${name} may start`);
    ledger.ended(blaze, name, (t += 1500), false);
    t += 100;
  }
  assert.equal(ledger.mayStart(blaze, t, 0, false), false, "a third hand-back within 10 s: held back");
  assert.equal(ledger.mayStart(8, t, 0, false), true, "another target: free");
  assert.equal(ledger.mayStart(blaze, t, t - 50, false), true, "it hit the bot since: may start");
  assert.equal(ledger.mayStart(blaze, t, 0, true), true, "it came into the sword's reach: may start");
  assert.equal(ledger.mayStart(blaze, t + HAND_BACK_WINDOW_MS, 0, false), true, "10 s on: free again");
  assert.deepEqual(ledger.recent(blaze, t), ["defend", "fight_close", "defend"]);
});

test("in reach at the last end and still: no change, held back", () => {
  const ledger = new HandBacks();
  for (let i = 0; i < 3; i++) ledger.ended(3, "fight_close", 1000 + i * 1000, true);
  assert.equal(ledger.mayStart(3, 3500, 0, true), false);
});
