// Round old3b (docs/phases/old3b.md, handTake.ts): a reaction's own asks for the hand (context.ts withReactionWait) end on its
// abort and take the hand beside a holder that does not let go; a program's asks, and an ask after the reaction's stop, are as
// before. The server measure is flightHang9m.itest.ts's "jam" (the hand held for good by another holder).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Mutex, withReactionWait } from "./context";
import { ActionError } from "./errors";
import { TAKE_AFTER_MS, reactionWait } from "./handTake";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** The hand held for good (z9g-s6's digDown, the jam), let go by the returned function. */
function jam(hand: Mutex): () => void {
  let free!: () => void;
  void hand.run(() => new Promise<void>((resolve) => (free = resolve)));
  return () => free();
}

test("old3b: the knob's waits: off none, signal the reaction's signal, take its signal and the take after TAKE_AFTER_MS", () => {
  const signal = new AbortController().signal;
  assert.equal(reactionWait(signal, "off"), null);
  assert.deepEqual(reactionWait(signal, "signal"), { signal });
  assert.deepEqual(reactionWait(signal, "take"), { signal, takeAfterMs: TAKE_AFTER_MS });
  assert.equal(TAKE_AFTER_MS, 1000);
});

test("old3b: in the jam a reaction's ask takes the hand after its wait, every later one at once; the jam still holds after", async () => {
  const hand = new Mutex();
  const free = jam(hand);
  await sleep(10);
  assert.equal(hand.locked, true);
  const controller = new AbortController();
  const t0 = Date.now();
  const placed: number[] = [];
  await withReactionWait({ signal: controller.signal, takeAfterMs: 200 }, async () => {
    // The walls' blocks, one ask each (blocks.ts placeBlock).
    for (let i = 0; i < 4; i++) await hand.run(async () => void placed.push(Date.now() - t0));
  });
  assert.equal(placed.length, 4);
  assert.ok(placed[0] >= 180 && placed[0] < 600, `the first taken after the wait: ${placed[0]} ms`);
  assert.ok(placed[3] - placed[0] < 150, `the later ones at once: ${placed.join(", ")} ms`);
  assert.equal(hand.takes, 4);
  assert.equal(hand.locked, true, "the jam's own hold goes on");
  // A program's ask (no reaction about it) waits for the jam as before, and gets the hand once it lets go.
  let programGot = false;
  const program = hand.run(async () => void (programGot = true));
  await sleep(300);
  assert.equal(programGot, false, "the program's ask waits for the holder before it");
  free();
  await program;
  assert.equal(programGot, true);
  assert.equal(hand.locked, false);
  // The jam let go: a reaction's ask gets the hand in its turn, no take.
  await withReactionWait({ signal: controller.signal, takeAfterMs: 200 }, () => hand.run(async () => undefined));
  assert.equal(hand.takes, 4);
});

test("old3b: the takers beside a jam one at a time", async () => {
  const hand = new Mutex();
  const free = jam(hand);
  const controller = new AbortController();
  const log: string[] = [];
  let inside = 0;
  let most = 0;
  const one = (name: string): Promise<void> =>
    hand.run(async () => {
      inside += 1;
      most = Math.max(most, inside);
      log.push(`${name} in`);
      await sleep(50);
      log.push(`${name} out`);
      inside -= 1;
    });
  await withReactionWait({ signal: controller.signal, takeAfterMs: 100 }, () => Promise.all([one("a"), one("b"), one("c")]));
  assert.equal(most, 1, log.join(", "));
  free();
});

test("old3b: the signal alone: the reaction's abort ends its wait with words that say so; no take", async () => {
  const hand = new Mutex();
  const free = jam(hand);
  const controller = new AbortController();
  const asked = withReactionWait({ signal: controller.signal }, () => hand.run(async () => "placed"));
  setTimeout(() => controller.abort("reflex time limit"), 150);
  await assert.rejects(asked, (e: unknown) => e instanceof ActionError && e.code === "aborted" && /stopped: reflex time limit while waiting for the hand/.test(e.message));
  assert.equal(hand.takes, 0);
  free();
});

test("old3b: an ask after the reaction's stop (a clean-up, an await left behind) waits as before: no take, no abort", async () => {
  const hand = new Mutex();
  let free!: () => void;
  void hand.run(() => new Promise<void>((resolve) => (free = resolve)));
  const controller = new AbortController();
  controller.abort("cut");
  let got = false;
  const later = withReactionWait({ signal: controller.signal, takeAfterMs: 50 }, () => hand.run(async () => void (got = true)));
  await sleep(200);
  assert.equal(got, false, "it waits for the holder before it");
  assert.equal(hand.takes, 0);
  free();
  await later;
  assert.equal(got, true);
});

test("old3b: a caller's own time is kept (the emergency's walk, 500 ms): given up, not taken", async () => {
  const hand = new Mutex();
  const free = jam(hand);
  const controller = new AbortController();
  const asked = withReactionWait({ signal: controller.signal, takeAfterMs: 50 }, () => hand.run(async () => "walked", { signal: controller.signal, ms: 150, what: "the walk" }));
  await assert.rejects(asked, (e: unknown) => e instanceof ActionError && e.code === "timeout" && /^the walk: the hand was busy for 0.2 s/.test(e.message));
  assert.equal(hand.takes, 0);
  free();
});

test("old3b: a holder that lets go in time: the reaction's ask gets the hand in its turn, no take", async () => {
  const hand = new Mutex();
  const holder = hand.run(() => sleep(100));
  const controller = new AbortController();
  const order: string[] = [];
  await withReactionWait({ signal: controller.signal, takeAfterMs: 400 }, () => hand.run(async () => void order.push("reaction")));
  await holder;
  assert.deepEqual(order, ["reaction"]);
  assert.equal(hand.takes, 0);
  assert.equal(hand.locked, false);
});

test("old3b: a program in line after a take while the jam lets go waits for the take's end too (never two holders in the line)", async () => {
  const hand = new Mutex();
  const free = jam(hand);
  const controller = new AbortController();
  let endTake!: () => void;
  const order: string[] = [];
  const taker = withReactionWait({ signal: controller.signal, takeAfterMs: 50 }, () =>
    hand.run(async () => {
      order.push("take in");
      await new Promise<void>((resolve) => (endTake = resolve));
      order.push("take out");
    }),
  );
  await sleep(150);
  assert.deepEqual(order, ["take in"]);
  const program = hand.run(async () => void order.push("program"));
  free();
  await sleep(100);
  assert.deepEqual(order, ["take in"], "the jam let go, the take still holds: the program waits");
  endTake();
  await Promise.all([taker, program]);
  assert.deepEqual(order, ["take in", "take out", "program"]);
  assert.equal(hand.locked, false);
});
