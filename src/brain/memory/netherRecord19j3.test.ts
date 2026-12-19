// 19j3: the first way into the Nether on disk, per world and bot (netherRecord.ts), the owner's word of 2026-12-04:
// BRAIN_MEMORY_DIR/<host>-<port>/nether.<bot>.json beside the journal and the queue; written at the first way in, read by a new
// process (a restart of npm run agent: a new bot object) so the Nether's food gate is 16 then, not the End run's 40
// (src/body/netherFirstFood.ts); none in an eval run's fresh memory directory; a resumed eval run seeded with it when the run
// it goes on with was in the Nether (src/eval/resume.ts). The brain hands it to the body at a task's start (loop.ts).
// Pure, no server (docs/phases/19j3.md).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { setEndRun } from "../../body/bowLock";
import { keepNetherBook, netherFoodGateOf, type NetherRecord } from "../../body/netherFirstFood";
import { runMemoryRoot } from "../../eval/agents/brainAgent";
import { seedRunMemory } from "../../eval/resume";
import { FakeLlmClient, callTool } from "../llm/fakeClient";
import { Brain } from "../loop";
import { TaskStore } from "../tasks/store";
import { fakeBody } from "../testing/fakeBody";
import { netherRecordAt, netherRecordFile, netherRecordOf, readNetherRecord } from "./netherRecord";

const tempRoot = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "mc-nether19j3-"));
const WORLD = "127.0.0.1-25565";

function fakeBot(dimension = "overworld"): Bot & EventEmitter {
  const bot = new EventEmitter() as unknown as Bot & EventEmitter;
  Object.assign(bot, { game: { dimension }, inventory: { slots: new Array(46).fill(null) } });
  setEndRun(bot, true);
  return bot;
}

const turn = (bot: Bot & EventEmitter, dimension: string): void => {
  (bot as unknown as { game: { dimension: string } }).game.dimension = dimension;
  bot.emit("game");
};

test("19j3 the record's file: nether.<bot>.json in the world's directory, beside the journal; written once, read again", () => {
  const root = tempRoot();
  const tasks = TaskStore.open(root, WORLD, "AgentBot_1");
  const record = netherRecordOf(tasks, () => new Date("2026-12-04T17:30:00Z"))!;
  assert.equal(record.file, path.join(root, WORLD, "nether.AgentBot_1.json"));
  assert.equal(path.dirname(record.file), path.dirname(tasks.journalFile!), "beside the journal");
  assert.equal(record.entered(), false);
  record.enter();
  assert.equal(record.entered(), true);
  const saved = JSON.parse(fs.readFileSync(record.file, "utf8"));
  assert.deepEqual({ ...saved, note: undefined }, { version: 1, agent: "AgentBot_1", firstWayIn: "2026-12-04T17:30:00.000Z", note: undefined });
  assert.match(saved.note, /food gate is 16 meals from now on.*Delete this file to have the 40 again/);
  const mtime = fs.statSync(record.file).mtimeMs;
  record.enter();
  assert.equal(fs.statSync(record.file).mtimeMs, mtime, "written once");
  // Read by a new process: the same file.
  assert.equal(netherRecordOf(TaskStore.open(root, WORLD, "AgentBot_1"))!.entered(), true);
  // Per bot and per world.
  assert.equal(netherRecordOf(TaskStore.open(root, WORLD, "Alex"))!.entered(), false, "another bot in the world");
  assert.equal(netherRecordOf(TaskStore.open(root, "127.0.0.1-25566", "AgentBot_1"))!.entered(), false, "another world");
  // A store in memory only (tests, throwaway runs): no record.
  assert.equal(netherRecordOf(TaskStore.inMemory("AgentBot_1")), null);
  // A damaged file: none, kept for a person under another name.
  const damaged = netherRecordFile(path.join(root, WORLD), "Sam");
  fs.writeFileSync(damaged, "{ not json");
  assert.equal(readNetherRecord(damaged), null);
  assert.ok(!fs.existsSync(damaged));
  assert.ok(fs.readdirSync(path.join(root, WORLD)).some((f) => f.startsWith("nether.Sam.json.damaged-")));
  // A write that fails (the directory a file): no throw, not entered.
  const blocked = path.join(root, "blocked");
  fs.writeFileSync(blocked, "a file where the world's directory would be");
  const r = netherRecordAt(path.join(blocked, "nether.X.json"), "X");
  assert.doesNotThrow(() => r.enter());
  assert.equal(r.entered(), false);
});

test("19j3 a restart of npm run agent: the first process writes the record at its first way in, the next one's gate is 16; an eval run's fresh memory 40", () => {
  const root = tempRoot();
  // The first process: the End run, never in the Nether, the record handed over at the task's start.
  const bot1 = fakeBot();
  keepNetherBook(bot1, netherRecordOf(TaskStore.open(root, WORLD, "AgentBot_1")));
  assert.equal(netherFoodGateOf(bot1), 40);
  turn(bot1, "the_nether");
  assert.ok(fs.existsSync(netherRecordFile(path.join(root, WORLD), "AgentBot_1")), "written at the first way in");
  // A restart: a new process, a new bot object; the brain hands over the record of the same world and bot.
  const bot2 = fakeBot();
  assert.equal(netherFoodGateOf(bot2), 40, "the process's own book alone (19j2's open point 2)");
  keepNetherBook(bot2, netherRecordOf(TaskStore.open(root, WORLD, "AgentBot_1")));
  assert.equal(netherFoodGateOf(bot2), 16);
  // A teammate in the same world never was in: its own record, 40.
  const mate = fakeBot();
  keepNetherBook(mate, netherRecordOf(TaskStore.open(root, WORLD, "Alex")));
  assert.equal(netherFoodGateOf(mate), 40);
  // An eval run: a fresh memory directory of its own (brainAgent.ts runMemoryRoot), nothing there.
  const evalBot = fakeBot();
  keepNetherBook(evalBot, netherRecordOf(TaskStore.open(runMemoryRoot(), "eval", "AgentBot_1")));
  assert.equal(netherFoodGateOf(evalBot), 40);
});

test("19j3 the brain hands the record over at a task's start (loop.ts, beside the End run's mode); a store in memory hands none", async () => {
  const handed = async (tasks?: TaskStore): Promise<Array<NetherRecord | null>> => {
    const body = fakeBody();
    const calls: Array<NetherRecord | null> = [];
    body.keepNetherRecord = (record) => calls.push(record);
    const llm = new FakeLlmClient([callTool("finish", { success: true, summary: "Done.", criterion_observed: null })]);
    await new Brain({ llm, body, goal: "Kill the ender dragon.", checkIntervalMs: 20, ...(tasks ? { tasks } : {}) }).run();
    return calls;
  };
  const root = tempRoot();
  const onDisk = await handed(TaskStore.open(root, WORLD, "AgentBot_1"));
  assert.equal(onDisk.length, 1);
  assert.equal(onDisk[0]?.file, path.join(root, WORLD, "nether.AgentBot_1.json"));
  assert.deepEqual(await handed(), [null]);
});

test("19j3 a resumed eval run (11u): the record seeded when the run it goes on with was in the Nether, none when not", () => {
  const base = { memory: null, tasks: null, summary: null, seconds: 18000, outcome: "timeout" };
  const root = tempRoot();
  const seeded = seedRunMemory(root, "eval", "EvalBot", { ...base, visited: ["overworld", "the_nether"] }, new Date("2026-12-04T18:00:00Z"));
  assert.equal(seeded.nether, true);
  assert.equal(readNetherRecord(netherRecordFile(path.join(root, "eval"), "EvalBot"))?.firstWayIn, "2026-12-04T18:00:00.000Z");
  const bot = fakeBot();
  keepNetherBook(bot, netherRecordOf(TaskStore.open(root, "eval", "EvalBot")));
  assert.equal(netherFoodGateOf(bot), 16);
  const other = tempRoot();
  assert.equal(seedRunMemory(other, "eval", "EvalBot", { ...base, visited: ["overworld"] }).nether, false);
  assert.ok(!fs.existsSync(netherRecordFile(path.join(other, "eval"), "EvalBot")));
  assert.equal(seedRunMemory(other, "eval", "EvalBot", base).nether, false, "an old resume state without the dimensions");
});
