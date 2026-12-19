// Round 22e (docs/phases/22e.md; difficulty.ts): the server's difficulty as the client is told it, where mineflayer's own reading
// stays undefined on 1.21.11 (the packet sends the name, mineflayer reads it as an index).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { difficultyName, difficultyOf, watchDifficulty } from "./difficulty";

test("22e: difficultyName reads the name (1.21.11) and the index (older protocols), nothing else", () => {
  assert.equal(difficultyName("easy"), "easy");
  assert.equal(difficultyName("hard"), "hard");
  assert.equal(difficultyName(1), "easy");
  assert.equal(difficultyName(0), "peaceful");
  assert.equal(difficultyName(3), "hard");
  assert.equal(difficultyName(4), null);
  assert.equal(difficultyName(1.5), null);
  assert.equal(difficultyName("Easy"), null);
  assert.equal(difficultyName(undefined), null);
});

test("22e: the watch takes the server's packet; mineflayer's undefined reading is no answer", () => {
  const client = new EventEmitter();
  // mineflayer's own handler on 1.21.11: difficultyNames["easy"], undefined.
  const bot = { _client: client, game: { difficulty: undefined as unknown } };
  client.on("difficulty", (p: { difficulty: unknown }) => {
    bot.game.difficulty = (["peaceful", "easy", "normal", "hard"] as Record<string, string> & string[])[p.difficulty as never];
  });
  watchDifficulty(bot);
  assert.equal(difficultyOf(bot as unknown as Bot), null);
  client.emit("difficulty", { difficulty: "easy", difficultyLocked: false });
  assert.equal(bot.game.difficulty, undefined);
  assert.equal(difficultyOf(bot as unknown as Bot), "easy");
  client.emit("difficulty", { difficulty: "normal", difficultyLocked: false });
  assert.equal(difficultyOf(bot as unknown as Bot), "normal");
  // Watched once: a second watch adds no second listener.
  watchDifficulty(bot);
  assert.equal(client.listenerCount("difficulty"), 2);
});

test("22e: with no packet watched, mineflayer's reading where it has one (an older protocol), else null; no client, no watch", () => {
  assert.equal(difficultyOf({ game: { difficulty: "hard" } } as unknown as Bot), "hard");
  assert.equal(difficultyOf({ game: {} } as unknown as Bot), null);
  const fake = {};
  watchDifficulty(fake);
  assert.equal((fake as { __difficulty?: boolean }).__difficulty, undefined);
});
