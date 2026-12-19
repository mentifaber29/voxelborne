// 19j4: the record of the first way into the Nether counted only while the world agrees (netherFirstFood.ts: the world's word,
// the advancement "We Need to Go Deeper" in the bot's advancements packets; firstNetherFoodKnobs.world). The owner's word of
// 2026-12-04 on 19j3's open point 3 (question 72): a fresh world set on the same server read 16 from the old
// world's record. The packets as the pool's server sent them (server 5, 2026-12-04: the join's list before "spawn", a grant, a
// revoke). The record is a fake one here; the file: brain/memory/netherRecord19j4.test.ts. Pure, no server (docs/phases/19j4.md).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { setEndRun } from "./bowLock";
import {
  ENTER_THE_NETHER,
  firstNetherFoodKnobs,
  keepNetherBook,
  netherEnteredOf,
  netherFoodGateOf,
  netherWorldWordAfter,
  netherWorldWordOf,
  setNetherEntered,
  watchNetherWorld,
  type AdvancementsPacket,
  type NetherRecord
} from "./netherFirstFood";

const got = (key: string): { key: string; value: Array<{ criterionIdentifier: string; criterionProgress: unknown }> } => ({ key, value: [{ criterionIdentifier: "c", criterionProgress: [413, 1764874800] }] });
const notGot = (key: string): { key: string; value: Array<{ criterionIdentifier: string; criterionProgress: unknown }> } => ({ key, value: [{ criterionIdentifier: "c", criterionProgress: undefined }] });

/** The list sent at a join: the bot's advancements in this world, with the Nether's or without. */
function joinList(nether: boolean): AdvancementsPacket {
  return { reset: true, identifiers: [], progressMapping: [got("minecraft:story/root"), got("minecraft:story/mine_stone"), ...(nether ? [got(ENTER_THE_NETHER)] : [])] };
}
/** The server grants it (the bot came into the Nether): its progress alone. */
const GRANT: AdvancementsPacket = { reset: false, identifiers: [], progressMapping: [got(ENTER_THE_NETHER)] };
/** A revoke while online: the tree that is no longer visible removed (server 5's packet named ten). */
const REVOKE: AdvancementsPacket = { reset: false, identifiers: ["minecraft:story/root", ENTER_THE_NETHER, "minecraft:story/form_obsidian"], progressMapping: [] };

function fakeRecord(entered: boolean): NetherRecord & { writes: number } {
  const r = {
    file: "nether.Bot.json",
    writes: 0,
    on: entered,
    entered: () => r.on,
    enter: () => {
      r.writes += 1;
      r.on = true;
    }
  };
  return r;
}

/** A bot of the End run with a client whose packets the test sends; watched from its creation (connectBot) unless not. */
function fakeBot(watched = true): Bot & EventEmitter & { _client: EventEmitter } {
  const bot = new EventEmitter() as unknown as Bot & EventEmitter & { _client: EventEmitter };
  Object.assign(bot, { _client: new EventEmitter(), game: { dimension: "overworld" }, inventory: { slots: new Array(46).fill(null) } });
  setEndRun(bot, true);
  if (watched) watchNetherWorld(bot);
  return bot;
}

const turn = (bot: Bot & EventEmitter, dimension: string): void => {
  (bot as unknown as { game: { dimension: string } }).game.dimension = dimension;
  bot.emit("game");
};

test("19j4 the world's word from the advancements packets: the join's list says it whole, a grant and a revoke change it", () => {
  assert.equal(netherWorldWordAfter("unknown", joinList(true)), "in");
  assert.equal(netherWorldWordAfter("unknown", joinList(false)), "out", "a list without it: never in this world");
  assert.equal(netherWorldWordAfter("in", joinList(false)), "out", "a join's list replaces what was");
  assert.equal(netherWorldWordAfter("unknown", { reset: true, identifiers: [], progressMapping: [] }), "out", "a new player's list (server 5: two others, none of the story)");
  assert.equal(netherWorldWordAfter("unknown", { reset: true, progressMapping: [notGot(ENTER_THE_NETHER)] }), "out", "visible, not got");
  assert.equal(netherWorldWordAfter("out", GRANT), "in");
  assert.equal(netherWorldWordAfter("unknown", GRANT), "in");
  assert.equal(netherWorldWordAfter("in", REVOKE), "out");
  assert.equal(netherWorldWordAfter("in", { reset: false, progressMapping: [notGot(ENTER_THE_NETHER)] }), "out", "its progress taken back, still visible");
  const other: AdvancementsPacket = { reset: false, identifiers: ["minecraft:story/lava_bucket"], progressMapping: [got("minecraft:story/smelt_iron")] };
  for (const w of ["in", "out", "unknown"] as const) assert.equal(netherWorldWordAfter(w, other), w, "a packet that does not name it");
  // The watch: from the bot's creation; a packet it cannot read changes nothing.
  const bot = fakeBot();
  assert.equal(netherWorldWordOf(bot), "unknown");
  bot._client.emit("advancements", joinList(true));
  assert.equal(netherWorldWordOf(bot), "in");
  bot._client.emit("advancements", null);
  assert.equal(netherWorldWordOf(bot), "in");
  bot._client.emit("advancements", REVOKE);
  assert.equal(netherWorldWordOf(bot), "out");
  watchNetherWorld(bot);
  bot._client.emit("advancements", GRANT);
  assert.equal(netherWorldWordOf(bot), "in", "watched once");
});

test("19j4 the record counts in the world that says so: the same world after a restart 16, another world 40, the line 16 in both", () => {
  for (const arm of ["fix", "line"] as const) {
    firstNetherFoodKnobs.world = arm === "fix";
    try {
      // The same world: the join's list holds it.
      const same = fakeBot();
      same._client.emit("advancements", joinList(true));
      keepNetherBook(same, fakeRecord(true));
      assert.equal(netherFoodGateOf(same), 16, `${arm}: the same world`);
      // Another world on the same server (the same memory directory): the bot's list there has not got it.
      const other = fakeBot();
      other._client.emit("advancements", joinList(false));
      const record = fakeRecord(true);
      keepNetherBook(other, record);
      assert.equal(netherEnteredOf(other), arm === "line", `${arm}: another world`);
      assert.equal(netherFoodGateOf(other), arm === "fix" ? 40 : 16);
      // Its first way in there: the book says so (16); the record says so already, not written again.
      turn(other, "the_nether");
      other._client.emit("advancements", GRANT);
      turn(other, "overworld");
      assert.equal(netherFoodGateOf(other), 16, `${arm}: after the first way in of the new world`);
      assert.equal(record.writes, 0);
    } finally {
      firstNetherFoodKnobs.world = true;
    }
  }
});

test("19j4 before the world's list came the record alone (19j3); the list read whenever it comes; no record, no word: 40", () => {
  // Not watched from its creation (no join list seen): the record alone, as 19j3.
  const late = fakeBot(false);
  keepNetherBook(late, fakeRecord(true));
  assert.equal(netherWorldWordOf(late), "unknown");
  assert.equal(netherFoodGateOf(late), 16);
  // Watched, the record handed over before the list came: 16 until it says otherwise, then 40; a grant (another way: the server's)
  // 16 again; a revoke 40.
  const bot = fakeBot();
  keepNetherBook(bot, fakeRecord(true));
  assert.equal(netherFoodGateOf(bot), 16, "no list yet");
  bot._client.emit("advancements", joinList(false));
  assert.equal(netherFoodGateOf(bot), 40);
  bot._client.emit("advancements", GRANT);
  assert.equal(netherFoodGateOf(bot), 16);
  bot._client.emit("advancements", REVOKE);
  assert.equal(netherFoodGateOf(bot), 40);
  // The world alone says nothing: without a record (an eval run's fresh memory, EvalBot's advancement from older runs) 40.
  const evalBot = fakeBot();
  evalBot._client.emit("advancements", joinList(true));
  keepNetherBook(evalBot, null);
  assert.equal(netherFoodGateOf(evalBot), 40);
  keepNetherBook(evalBot, fakeRecord(false));
  assert.equal(netherFoodGateOf(evalBot), 40, "a record that says never in");
  // The record's knob off (19j3's line): nothing read, whatever the world.
  firstNetherFoodKnobs.disk = false;
  try {
    const off = fakeBot();
    off._client.emit("advancements", joinList(true));
    keepNetherBook(off, fakeRecord(true));
    assert.equal(netherFoodGateOf(off), 40);
  } finally {
    firstNetherFoodKnobs.disk = true;
  }
  // The tests' reset (19j2's itest): not entered, the record's word too.
  const reset = fakeBot();
  reset._client.emit("advancements", joinList(true));
  keepNetherBook(reset, fakeRecord(true));
  setNetherEntered(reset, false);
  assert.equal(netherFoodGateOf(reset), 40);
});
