// Unit tests of round 18f (docs/phases/18f.md; respawnSlot.ts): after a death, at the spawn that follows it, the client's hotbar
// selection is the new player's (slot 0) and is sent when the client had another; a spawn with no death before it changes nothing.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, describe, test } from "node:test";
import type { Bot } from "mineflayer";
import { alignSlotAfterDeath, RESPAWN_HOTBAR_SLOT, respawnSlotKnobs, slotAfterDeath } from "./respawnSlot";

/** mineflayer's setQuickBarSlot as it is: a packet only when the slot changes. */
function fakeBot(slot: number): { bot: Bot; sent: number[] } {
  const sent: number[] = [];
  const bot = new EventEmitter() as unknown as Bot & { quickBarSlot: number };
  bot.quickBarSlot = slot;
  bot.setQuickBarSlot = (s: number): void => {
    if (bot.quickBarSlot === s) return;
    bot.quickBarSlot = s;
    sent.push(s);
  };
  return { bot, sent };
}

afterEach(() => {
  respawnSlotKnobs.on = true;
});

describe("18f: the held slot after a death", () => {
  test("the new player's slot is 0, as the game's server and client have it; null with the knob off", () => {
    assert.equal(RESPAWN_HOTBAR_SLOT, 0);
    assert.equal(slotAfterDeath(true), 0);
    assert.equal(slotAfterDeath(false), null);
  });

  test("a death, then the spawn: slot 5 becomes 0 and is sent", () => {
    const { bot, sent } = fakeBot(5);
    alignSlotAfterDeath(bot);
    bot.emit("death");
    assert.deepEqual(sent, [], "nothing at the death itself");
    bot.emit("spawn");
    assert.equal(bot.quickBarSlot, 0);
    assert.deepEqual(sent, [0]);
  });

  test("a death with slot 0 held: nothing to send (the game's client sends only a change)", () => {
    const { bot, sent } = fakeBot(0);
    alignSlotAfterDeath(bot);
    bot.emit("death");
    bot.emit("spawn");
    assert.equal(bot.quickBarSlot, 0);
    assert.deepEqual(sent, []);
  });

  test("a spawn with no death before it (the login, a change of world) changes nothing", () => {
    const { bot, sent } = fakeBot(3);
    alignSlotAfterDeath(bot);
    bot.emit("respawn");
    bot.emit("spawn");
    assert.equal(bot.quickBarSlot, 3);
    assert.deepEqual(sent, []);
  });

  test("only the first spawn after a death: a later change of world keeps the slot selected since", () => {
    const { bot, sent } = fakeBot(7);
    alignSlotAfterDeath(bot);
    bot.emit("death");
    bot.emit("spawn");
    bot.setQuickBarSlot(4);
    bot.emit("respawn");
    bot.emit("spawn");
    assert.equal(bot.quickBarSlot, 4);
    assert.deepEqual(sent, [0, 4]);
  });

  test("the knob off: the line, mineflayer's slot kept over the respawn", () => {
    respawnSlotKnobs.on = false;
    const { bot, sent } = fakeBot(5);
    alignSlotAfterDeath(bot);
    bot.emit("death");
    bot.emit("spawn");
    assert.equal(bot.quickBarSlot, 5);
    assert.deepEqual(sent, []);
  });

  test("installed once: a second install adds no second listener", () => {
    const { bot, sent } = fakeBot(6);
    alignSlotAfterDeath(bot);
    alignSlotAfterDeath(bot);
    assert.equal((bot as unknown as EventEmitter).listenerCount("spawn"), 1);
    bot.emit("death");
    bot.emit("spawn");
    assert.deepEqual(sent, [0]);
  });
});
