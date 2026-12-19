// Round wall2 (bodyNotes.ts): the walls' notes in the trace of an agent of `npm run agent`, as the eval's runner writes them.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { AGENT_BODY_NOTES, traceBodyNotes } from "./bodyNotes";

const botOf = (): EventEmitter & Bot => new EventEmitter() as EventEmitter & Bot;

test("a walls note is written as the eval writes it: the event's name, { what } (wall2)", () => {
  const bot = botOf();
  const written: Array<[string, Record<string, unknown>]> = [];
  traceBodyNotes(bot, (type, data) => written.push([type, data]));
  // bunker's closing line where the roof stayed open (reflexes.ts bunkerNow).
  bot.emit("walls", "at (1447, 89, 352): walls on 4 of 4 sides where it stood (5 blocks placed; open: over the head (open to the west, south, north over the head wall))");
  bot.emit("pillar", "not written: the eval's alone");
  assert.deepEqual(written, [["walls", { what: "at (1447, 89, 352): walls on 4 of 4 sides where it stood (5 blocks placed; open: over the head (open to the west, south, north over the head wall))" }]]);
  assert.ok(AGENT_BODY_NOTES.includes("walls") && !AGENT_BODY_NOTES.includes("pillar"));
});

test("the lava guard's stops, a walk planned again for one and the lava escape's ways are written too (lip1)", () => {
  const bot = botOf();
  const written: Array<[string, Record<string, unknown>]> = [];
  traceBodyNotes(bot, (type, data) => written.push([type, data]));
  bot.emit("lava_guard", "at 224.21,24.00,-7.50 on the ground (speed 0.056): no key would touch the lava at 223,23,-8 in 4 ticks; every key let go, sneak held");
  bot.emit("lava_replan", "223,24,-8 from 224.21,24.00,-7.50");
  bot.emit("run_left", "out of the water's run to the lava at (223, 23, -8): on foot against the run to dry ground at (226, 24, -6)");
  bot.emit("lava_escape", "at (223, 23, -6), health 9: step to (222, 24, -6) (of step, pillar, walk)");
  assert.deepEqual(written, [
    ["lava_guard", { what: "at 224.21,24.00,-7.50 on the ground (speed 0.056): no key would touch the lava at 223,23,-8 in 4 ticks; every key let go, sneak held" }],
    ["lava_replan", { what: "223,24,-8 from 224.21,24.00,-7.50" }],
    ["run_left", { what: "out of the water's run to the lava at (223, 23, -8): on foot against the run to dry ground at (226, 24, -6)" }],
    ["lava_escape", { what: "at (223, 23, -6), health 9: step to (222, 24, -6) (of step, pillar, walk)" }]
  ]);
  assert.deepEqual([...AGENT_BODY_NOTES], ["walls", "lava_guard", "lava_replan", "run_left", "lava_escape"]);
});

test("stopped: nothing more written; a trace that throws never reaches the body (wall2)", () => {
  const bot = botOf();
  const written: string[] = [];
  const stop = traceBodyNotes(bot, (_type, data) => written.push(String(data.what)));
  bot.emit("walls", "one");
  stop();
  bot.emit("walls", "two");
  assert.deepEqual(written, ["one"]);
  assert.equal(bot.listenerCount("walls"), 0);
  traceBodyNotes(bot, () => {
    throw new Error("the disk is full");
  });
  assert.doesNotThrow(() => bot.emit("walls", "three"));
});
