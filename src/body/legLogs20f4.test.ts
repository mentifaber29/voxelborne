// Round 20f4 (docs/phases/20f4.md): the owner's word of 2026-12-05 on 20f3's questions (the coordinator's 122 to
// 125), the pure decisions of legLogs.ts on a stand-in bot:
// - 123 (legLogsKnobs.deathStage, stageAfterDeath): a death forgets the stone pickaxe's stage; after the respawn the "everywhere"
//   rule waits again until a pickaxe of stone or better is carried;
// - 124 (legLogsKnobs.building, setBuildingTask; legLogsKnobs.players, nearPlayer, foreignPlayers): the "everywhere" rule holds
//   in no building task and takes no trunk within 32 of a foreign player (not the bot, not a bot of this process, not a
//   teammate); the End run's rules unchanged;
// - 125 (legLogsKnobs.stemsFar, endStemsSight): in the End run's Nether the look for stems reaches to 32, a far trunk walked to
//   with 20f's longer walk.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import {
  LEG_LOGS,
  LOG_FAR,
  LOG_SIGHT,
  PLAYER_KEEP_OFF,
  endStemsSight,
  foreignName,
  foreignPlayers,
  isBuildingTask,
  judgeEndStems,
  judgeLegLogs,
  legLogsKnobs,
  nearPlayer,
  noteOwnBot,
  setBuildingTask,
  setTeammates,
  stageAfterDeath,
  stonePickaxeStood,
  type LegLogsWatch
} from "./legLogs";

interface FakeItem {
  name: string;
  count: number;
  slot: number;
}

function fakeBot(username: string, items: Array<[string, number]>): Bot & { slots: Array<FakeItem | null> } {
  const slots: Array<FakeItem | null> = new Array(46).fill(null);
  items.forEach(([name, count], i) => (slots[9 + i] = { name, count, slot: 9 + i }));
  const entity = { position: new Vec3(0.5, 64, 0.5), type: "player", username };
  return Object.assign(new EventEmitter(), {
    username,
    entity,
    entities: { 1: entity } as Record<number, unknown>,
    health: 20,
    inventory: { items: () => slots.slice(9, 45).filter((s): s is FakeItem => !!s) },
    slots
  }) as unknown as Bot & { slots: Array<FakeItem | null> };
}

/** After a death: the respawn's empty inventory, a stone pickaxe made again later. */
const AFTER_DEATH: Record<string, number> = {};
const watch = (over: Partial<LegLogsWatch> = {}): LegLogsWatch => ({
  endRun: false,
  dimension: "overworld",
  carried: AFTER_DEATH,
  busy: false,
  calls: [],
  ownWood: false,
  free: true,
  fighting: false,
  now: 0,
  cutQuietUntil: 0,
  everywhere: true,
  stoneStood: true,
  unsafe: () => null,
  trunk: () => ({ at: { x: 0, y: 64, z: 0 }, name: "oak_log", distance: 6 }),
  ...over
});

test("20f4 the knobs: all on (the fix); the line is each off; the keep-off 32", () => {
  assert.deepEqual([legLogsKnobs.deathStage, legLogsKnobs.building, legLogsKnobs.players, legLogsKnobs.stemsFar], [true, true, true, true]);
  assert.equal(PLAYER_KEEP_OFF, 32);
});

// ---- 123: the stage after a death ----------------------------------------------------------------------------------------------

test("20f4 (123) the stone pickaxe's stage after a death: forgotten (the fix), kept with the knob off (20f3's line)", () => {
  assert.equal(stageAfterDeath(1234, true), undefined);
  assert.equal(stageAfterDeath(1234, false), 1234);
  assert.equal(stageAfterDeath(undefined, false), undefined);
});

test("20f4 (123) the book: marked by a stone pickaxe, forgotten at a death, marked again by the next stone pickaxe; the line keeps it", () => {
  const bot = fakeBot("Steve20f4", [["stone_pickaxe", 1], ["oak_log", 1]]);
  assert.equal(stonePickaxeStood(bot), true, "the first stone pickaxe marks it");
  // The death: the respawn's inventory is empty.
  bot.slots.fill(null);
  bot.emit("death");
  assert.equal(stonePickaxeStood(bot), false, "the respawn: the stage begins again");
  assert.equal(judgeLegLogs(watch({ stoneStood: stonePickaxeStood(bot) })), null, "no take after the respawn until a stone pickaxe stands");
  bot.slots[9] = { name: "stone_pickaxe", count: 1, slot: 9 };
  assert.equal(stonePickaxeStood(bot), true, "a stone pickaxe again: the stage stands");
  assert.equal(judgeLegLogs(watch({ stoneStood: stonePickaxeStood(bot) }))?.want, LEG_LOGS);
  // The line: the mark survives the death.
  legLogsKnobs.deathStage = false;
  try {
    bot.slots.fill(null);
    bot.emit("death");
    assert.equal(stonePickaxeStood(bot), true, "the line: kept through the death");
    assert.equal(judgeLegLogs(watch({ stoneStood: stonePickaxeStood(bot) }))?.want, LEG_LOGS, "the line: logs at once after the respawn");
  } finally {
    legLogsKnobs.deathStage = true;
  }
});

// ---- 124: building tasks and foreign players -----------------------------------------------------------------------------------

test("20f4 (124) a building task: the everywhere rule holds not; the End run's rule as before", () => {
  assert.equal(judgeLegLogs(watch({ building: true })), null, "a building task: no take");
  assert.equal(judgeLegLogs(watch({ building: false }))?.want, LEG_LOGS, "any other task: the 4 logs' worth");
  const end = judgeLegLogs(watch({ endRun: true, anyStage: true, building: true }));
  assert.match(end?.why ?? "", /^in the End run with 0 logs' worth/, "the End run (Q122: wood in every phase) is not a building rule's");
  const bot = fakeBot("Builder20f4", []);
  assert.equal(isBuildingTask(bot), false, "unset: no building task");
  setBuildingTask(bot, true);
  assert.equal(isBuildingTask(bot), true);
  setBuildingTask(bot, false);
  assert.equal(isBuildingTask(bot), false);
});

test("20f4 (124) a foreign player at 31 keeps the trunk off, at 33 not; the End run's take as before", () => {
  const trunk = { x: 0, y: 64, z: 0 };
  const at31 = { x: 31.5, y: 64, z: 0.5 };
  const at33 = { x: 33.5, y: 64, z: 0.5 };
  assert.equal(nearPlayer(trunk, [at31]), true, "31 blocks from the log: a player's house may be its logs");
  assert.equal(nearPlayer(trunk, [at33]), false, "33: free to take");
  assert.equal(nearPlayer(trunk, []), false);
  assert.equal(nearPlayer(trunk, [at33, { x: 0.5, y: 70, z: 10.5 }]), true, "any of them");
  assert.equal(judgeLegLogs(watch({ foreign: [at31] })), null, "the trunk within 32 of a foreign player: none");
  assert.equal(judgeLegLogs(watch({ foreign: [at33] }))?.want, LEG_LOGS, "beyond 32: taken");
  assert.equal(judgeLegLogs(watch({ endRun: true, anyStage: true, foreign: [at31] }))?.want, LEG_LOGS, "the End run: unchanged");
});

test("20f4 (124) who is foreign: not the bot, not a bot of this process, not a teammate; the client's player entities only", () => {
  assert.equal(foreignName("Ada", "Steve", new Set()), true);
  assert.equal(foreignName("steve", "Steve", new Set()), false, "the bot itself");
  assert.equal(foreignName("Sam", "Steve", new Set(["sam"])), false, "a bot of this process or a teammate");
  const bot = fakeBot("Alex20f4", []);
  const add = (id: number, e: Record<string, unknown>): void => {
    (bot.entities as unknown as Record<number, unknown>)[id] = e;
  };
  add(2, { type: "player", username: "Ada20f4", position: new Vec3(10, 64, 3) });
  add(3, { type: "player", username: "Mate20f4", position: new Vec3(5, 64, 5) });
  add(4, { type: "player", username: "Sam20f4", position: new Vec3(6, 64, 6) });
  add(5, { type: "hostile", name: "zombie", position: new Vec3(2, 64, 2) });
  setTeammates(bot, ["mate20F4"]);
  noteOwnBot("Sam20f4");
  assert.deepEqual(foreignPlayers(bot), [{ x: 10, y: 64, z: 3 }], "Ada only: Mate a teammate, Sam a bot of this process, the bot itself left out");
});

// ---- 125: the End run's Nether stems out to 32 ---------------------------------------------------------------------------------

test("20f4 (125) the End run's Nether look for stems: 32 with the knob, 12 without; a trunk 20 off taken with the longer walk", () => {
  assert.equal(endStemsSight(true), LOG_FAR);
  assert.equal(endStemsSight(false), LOG_SIGHT);
  assert.deepEqual([LOG_SIGHT, LOG_FAR], [12, 32]);
  const nether = watch({ endRun: true, dimension: "the_nether", carried: { warped_planks: 2, stick: 1 }, trunk: () => ({ at: { x: 278, y: 63, z: 614 }, name: "warped_stem", distance: 19.7, far: true }) });
  const call = judgeEndStems(nether);
  assert.equal(call?.far, true, "the far walk (LOGS_FAR_WALK_MS)");
  assert.equal(call?.stems, true);
  assert.equal(call?.want, LEG_LOGS);
  assert.match(call?.why ?? "", /^in the End run's Nether with 0 logs' worth of wood .*: warped_stem in sight at \(278, 63, 614\), 20 blocks away, 4 of it$/);
  const near = judgeEndStems({ ...nether, trunk: () => ({ at: { x: 295, y: 43, z: 585 }, name: "warped_stem", distance: 3.2 }) });
  assert.equal(near?.far, undefined, "a near trunk: the near walk");
  assert.equal(judgeEndStems({ ...nether, endRun: false }), null, "the End run's only");
});
