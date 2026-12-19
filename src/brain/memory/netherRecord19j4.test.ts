// 19j4: the record of the first way into the Nether on disk (netherRecord.ts, BRAIN_MEMORY_DIR/<host>-<port>/nether.<bot>.json)
// counted only in the world whose advancements say the bot was in (src/body/netherFirstFood.ts, "We Need to Go Deeper"). The
// owner's word of 2026-12-04 on 19j3's open point 3 (question 72): a fresh world set on the same server read 16
// from the old world's record. Written in world A, read in world B on the same host and port: none (40); read in world A
// again: 16; an eval run's fresh memory directory 40 as before; a resumed eval run (11u, 19j3's seed) 16 in its own world.
// Fake bots with the packets the pool's server sent (server 5, 2026-12-04). Pure, no server (docs/phases/19j4.md).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { setEndRun } from "../../body/bowLock";
import { ENTER_THE_NETHER, firstNetherFoodKnobs, keepNetherBook, netherFoodGateOf, watchNetherWorld } from "../../body/netherFirstFood";
import { runMemoryRoot } from "../../eval/agents/brainAgent";
import { seedRunMemory } from "../../eval/resume";
import { TaskStore } from "../tasks/store";
import { netherRecordFile, netherRecordOf, readNetherRecord } from "./netherRecord";

const tempRoot = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "mc-nether19j4-"));
/** Server 5's host and port: one memory directory for every world the server has had. */
const SERVER = "127.0.0.1-25569";
const got = (key: string) => ({ key, value: [{ criterionIdentifier: "c", criterionProgress: [413, 1764874800] }] });

/** A bot joining a world where its advancements hold the Nether's or not (the join's list), watched from its creation. */
function join(world: { nether: boolean }): Bot & EventEmitter & { _client: EventEmitter } {
  const bot = new EventEmitter() as unknown as Bot & EventEmitter & { _client: EventEmitter };
  Object.assign(bot, { _client: new EventEmitter(), game: { dimension: "overworld" }, inventory: { slots: new Array(46).fill(null) } });
  setEndRun(bot, true);
  watchNetherWorld(bot);
  bot._client.emit("advancements", { reset: true, identifiers: [], progressMapping: [got("minecraft:story/root"), ...(world.nether ? [got(ENTER_THE_NETHER)] : [])] });
  return bot;
}

/** The bot's first way into the Nether: the client's dimension turns, the server grants the advancement, home again. */
function wayIn(bot: Bot & EventEmitter & { _client: EventEmitter }, world: { nether: boolean }): void {
  (bot as unknown as { game: { dimension: string } }).game.dimension = "the_nether";
  bot.emit("game");
  world.nether = true;
  bot._client.emit("advancements", { reset: false, identifiers: [], progressMapping: [got(ENTER_THE_NETHER)] });
  (bot as unknown as { game: { dimension: string } }).game.dimension = "overworld";
  bot.emit("game");
}

test("19j4 the record written in world A and read in world B on the same host and port counts as none; read in world A it counts", () => {
  const root = tempRoot();
  const recordOf = () => netherRecordOf(TaskStore.open(root, SERVER, "AgentBot_1"));
  const worldA = { nether: false };
  // World A: npm run agent, the first way in writes the record.
  const a1 = join(worldA);
  keepNetherBook(a1, recordOf());
  assert.equal(netherFoodGateOf(a1), 40);
  wayIn(a1, worldA);
  const file = netherRecordFile(path.join(root, SERVER), "AgentBot_1");
  const written = readNetherRecord(file);
  assert.ok(written, "written at the first way in");
  assert.match(written.note, /It counts only in the world whose advancements say so/);
  // A restart in world A: 16.
  const a2 = join(worldA);
  keepNetherBook(a2, recordOf());
  assert.equal(netherFoodGateOf(a2), 16, "world A after a restart");
  // World B set on the same server (the same memory directory): the bot is new there, the record counts as none.
  const worldB = { nether: false };
  const b1 = join(worldB);
  keepNetherBook(b1, recordOf());
  assert.equal(netherFoodGateOf(b1), 40, "world B: the old world's record");
  // The line (19j3's record whatever the world): 16 in world B.
  firstNetherFoodKnobs.world = false;
  try {
    const line = join({ nether: false });
    keepNetherBook(line, recordOf());
    assert.equal(netherFoodGateOf(line), 16, "the line in world B");
  } finally {
    firstNetherFoodKnobs.world = true;
  }
  // World B's own first way in: 16 from then on, after a restart too; the file is the one there was.
  wayIn(b1, worldB);
  assert.equal(netherFoodGateOf(b1), 16);
  const b2 = join(worldB);
  keepNetherBook(b2, recordOf());
  assert.equal(netherFoodGateOf(b2), 16, "world B after its first way in and a restart");
  assert.equal(readNetherRecord(file)?.firstWayIn, written.firstWayIn);
  // A teammate in world A that never was in: its own record, 40.
  const mate = join({ nether: false });
  keepNetherBook(mate, netherRecordOf(TaskStore.open(root, SERVER, "Alex")));
  assert.equal(netherFoodGateOf(mate), 40);
});

test("19j4 an eval run's fresh memory 40 though EvalBot was in the Nether of the server's world; a resumed run 16 in its world, 40 in another", () => {
  // EvalBot's advancements stay in the server's world from run to run: the world alone says nothing without the record.
  const evalBot = join({ nether: true });
  keepNetherBook(evalBot, netherRecordOf(TaskStore.open(runMemoryRoot(), "eval", "EvalBot")));
  assert.equal(netherFoodGateOf(evalBot), 40);
  // 11u's resume of a run that was in the Nether (19j3's seed): its world says so too, 16.
  const base = { memory: null, tasks: null, summary: null, seconds: 18000, outcome: "timeout", visited: ["overworld", "the_nether"] };
  const root = tempRoot();
  assert.equal(seedRunMemory(root, "eval", "EvalBot", base).nether, true);
  const resumed = join({ nether: true });
  keepNetherBook(resumed, netherRecordOf(TaskStore.open(root, "eval", "EvalBot")));
  assert.equal(netherFoodGateOf(resumed), 16);
  // Its world set anew on the server meanwhile: none.
  const anew = join({ nether: false });
  keepNetherBook(anew, netherRecordOf(TaskStore.open(root, "eval", "EvalBot")));
  assert.equal(netherFoodGateOf(anew), 40);
});
