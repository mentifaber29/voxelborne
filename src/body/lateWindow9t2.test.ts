// Round 9t2 (docs/phases/9t2.md): 8g's close of a window that comes after its open was given up on, for a furnace's
// open too (windows.ts closeWhenGivenUp, used by cook.ts's station and crafting.ts's smelt). deltaFire11c: out_of_fire's
// cut gave up the wait's furnace open, the window came 0.3 s later and every click after it went into it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { guarded, type ActionContext } from "./context";
import { closeWhenGivenUp } from "./windows";

function later<T>(): { promise: Promise<T>; resolve(value: T): void; reject(error: unknown): void } {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const tick = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

test("9t2: a furnace's window that comes after its open was given up on is closed at once", async () => {
  const opening = later<{ close(): void }>();
  let closed = 0;
  const giveUp = closeWhenGivenUp(opening.promise);
  giveUp();
  opening.resolve({ close: () => void (closed += 1) });
  await tick();
  assert.equal(closed, 1);
});

test("9t2: a window that comes before any give-up is the caller's (not closed); a failed open is let be", async () => {
  const opening = later<{ close(): void }>();
  let closed = 0;
  const giveUp = closeWhenGivenUp(opening.promise);
  opening.resolve({ close: () => void (closed += 1) });
  await tick();
  giveUp();
  await tick();
  assert.equal(closed, 0);
  const failing = later<{ close(): void }>();
  closeWhenGivenUp(failing.promise)();
  failing.reject(new Error("no window"));
  await tick();
});

test("9t2: guarded's cut (the abort) gives the open up, and the window that comes 0.3 s later is closed", async () => {
  const controller = new AbortController();
  const ctx = { signal: controller.signal } as unknown as ActionContext;
  const opening = later<{ close(): void }>();
  let closed = 0;
  const giveUp = closeWhenGivenUp(opening.promise);
  const open = guarded(ctx, opening.promise, { timeoutMs: 8000, what: "opening the furnace", cancel: giveUp });
  controller.abort("reflex out_of_fire: standing in fire");
  await assert.rejects(open, /aborted|out_of_fire/);
  opening.resolve({ close: () => void (closed += 1) });
  await tick();
  assert.equal(closed, 1);
});
