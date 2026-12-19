import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { holdIdle, idleHeld } from "./holds";
import { idleRoutine } from "../brain/idle";
import type { BrainBody } from "../brain/brainBody";

test("a build holds the idle routines off the body: by reason, until each is let go", () => {
  const bot = {} as Bot;
  assert.equal(idleHeld(bot), null);
  holdIdle(bot, "a build runs", true);
  assert.equal(idleHeld(bot), "a build runs");
  holdIdle(bot, "another", true);
  holdIdle(bot, "a build runs", false);
  assert.equal(idleHeld(bot), "another");
  holdIdle(bot, "another", false);
  assert.equal(idleHeld(bot), null);
  assert.equal(idleHeld({} as Bot), null, "each bot its own");
});

test("the night shelter does nothing while a build runs in the background: it waits, said once", async () => {
  const events: Array<Record<string, unknown>> = [];
  let held: string | null = "a build runs";
  let looked = 0;
  const stop = new AbortController();
  const body = {
    idleHeld: () => held,
    observe: () => {
      looked += 1;
      if (held) throw new Error("the shelter must not look while held");
      stop.abort();
      throw new Error("the end of this test");
    }
  } as unknown as BrainBody;
  const run = idleRoutine(body, (_type, data) => events.push(data), 5, 5)(stop.signal);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(looked, 0);
  assert.deepEqual(events.map((e) => e.action), ["held"]);
  held = null;
  await assert.rejects(run, /the end of this test/);
  assert.ok(looked > 0, "it looks again once the build ended");
});
