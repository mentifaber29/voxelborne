// Round 25f (docs/phases/25f.md, blazeCage.ts cageFinishKnobs): with only a few rods left the cage farms them in one go, under
// the mark of the way back and its FOOD OUT latch too; under 6 meals it is left at once. z25f (snap-dfcd9f95): the cage 2769
// blocks from the visit's portal stopped for food with 3 of 7 rods and 16 meals (the mark 16) and the way out for food and back
// took the rest of the run. The server test is blazeCage25f.itest.ts. 25f2 (docs/phases/25f2.md, the owner's "leave at 6, not
// under 6"): the finish holds only above 6 meals, so the bot leaves with 6; and the build's own stop at 6 while rods are missing.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { CAGE_FINISH_MEALS, CAGE_FINISH_RODS, CAGE_MEALS_RESERVE, cageBuildFoodKnobs, cageBuildFoodStop, cageFinishHere, cageFinishKnobs, cageFinishes, cageFoodStopNow, noteCageCall, rodsMissing } from "./blazeCage";
import { outLatched, outLine } from "./netherOut";
import { RODS_WANTED, noteNetherArrival } from "./warpedForest";

test("25f2 cage finish: on by default; 3 rods missing farms on above 6 meals, 4 missing never; at 6 meals or under never", () => {
  assert.equal(cageFinishKnobs.on, true);
  assert.equal(CAGE_FINISH_RODS, 3);
  assert.equal(CAGE_FINISH_MEALS, 6);
  const rows: Array<[missing: number, meals: number, finish: boolean]> = [
    [3, 5, false], [3, 6, false], [3, 6.2, true], [3, 7, true],
    [4, 5, false], [4, 6, false], [4, 7, false],
    [1, 6, false], [1, 7, true], [1, 5.8, false], [2, 16, true], [0, 16, false], [7, 30, false]
  ];
  for (const [missing, meals, finish] of rows) assert.equal(cageFinishes({ missing, meals }), finish, `${missing} missing, ${meals} meals`);
  // CAGE_FINISH=off: the line.
  assert.equal(cageFinishes({ missing: 3, meals: 7 }, false), false);
});

test("25f cage finish: the rods missing are the call's and the run's, the larger (powder and eyes count back for the run's)", () => {
  assert.equal(RODS_WANTED, 7);
  assert.equal(rodsMissing({ blaze_rod: 4 }, 7), 3);
  assert.equal(rodsMissing({ blaze_rod: 3 }, 7), 4, "z25f at 241.4");
  assert.equal(rodsMissing({ blaze_rod: 4 }, 2), 3, "a call asked for fewer is no finish of the run's rods");
  assert.equal(rodsMissing({ blaze_rod: 6 }, 10), 4, "a call asked for more: its own count");
  assert.equal(rodsMissing({ blaze_rod: 7 }, 7), 0);
  assert.equal(rodsMissing({ blaze_rod: 4, blaze_powder: 2 }, 4), 2, "4 rods and a rod as powder: the run's 2");
});

/** A bot in the Nether at `at` with `meals` cooked beef and `rods` blaze rods, the visit's portal 2800 blocks off (the mark 16). */
function fakeBot(meals: number, rods: number, at: Vec3): Bot & EventEmitter {
  const bot = new EventEmitter() as unknown as Bot & EventEmitter;
  const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
  slots[9] = { name: "iron_sword", count: 1 };
  if (meals > 0) slots[10] = { name: "cooked_beef", count: meals };
  if (rods > 0) slots[11] = { name: "blaze_rod", count: rods };
  Object.assign(bot, { game: { dimension: "minecraft:the_nether" }, entity: { position: at }, inventory: { slots, items: () => slots.filter(Boolean) }, health: 20, food: 20, entities: {} });
  noteNetherArrival(bot, new Vec3(at.x + 2800, at.y, at.z));
  return bot;
}

const SPAWNER = { x: 100, y: 60, z: 100 };
const AT_CAGE = new Vec3(101.5, 60, 101.5);

test("25f cage finish on a bot: 4 of 7 rods and 14 meals under the mark of 16: no stop, no FOOD OUT line at the cage; away from it the line", () => {
  const lines: string[] = [];
  const bot = fakeBot(14, 4, AT_CAGE);
  bot.on("blaze_cage", (line: string) => lines.push(line));
  noteCageCall(bot, SPAWNER, 7);
  assert.equal(cageFoodStopNow(bot), null, "the finish: farmed on");
  assert.deepEqual(outLatched(bot), { mark: 16 }, "the latch is set as before");
  assert.equal(cageFinishHere(bot), true);
  assert.equal(outLine(bot), "", "no FOOD OUT at the cage: the cage called again is the way on");
  assert.equal(cageFoodStopNow(bot), null);
  assert.equal(lines.length, 1, "the trace's line once a call");
  assert.match(lines[0], /^25f: 3 rods missing, 14 meals: farmed on, not stopped \(the line: food: 14 meals left, 16 kept for the way out and back to the portal/);
  // 20 blocks off the cage (past its 16): the line as before.
  bot.entity.position = new Vec3(121.5, 60, 101.5);
  assert.equal(cageFinishHere(bot), false);
  assert.match(outLine(bot), /^FOOD OUT: 14 meals, under the mark of 16/);
  bot.entity.position = AT_CAGE.clone();
  // The line (CAGE_FINISH=off): the stop and the line at the cage.
  cageFinishKnobs.on = false;
  try {
    assert.match(cageFoodStopNow(bot) ?? "", /^food: 14 meals left, 16 kept for the way out and back to the portal/);
    assert.match(outLine(bot), /^FOOD OUT: 14 meals/);
  } finally {
    cageFinishKnobs.on = true;
  }
});

test("25f2 cage finish on a bot: 4 rods missing stops as before; 6 meals stops at once whatever the rods; 7 meals with 3 missing farms on", () => {
  const four = fakeBot(15, 3, AT_CAGE);
  noteCageCall(four, SPAWNER, 7);
  assert.match(cageFoodStopNow(four) ?? "", /^food: 15 meals left, 16 kept/);
  assert.match(outLine(four), /^FOOD OUT: 15 meals/);
  const six = fakeBot(6, 6, AT_CAGE);
  noteCageCall(six, SPAWNER, 7);
  assert.match(cageFoodStopNow(six) ?? "", /^food: 6 meals left, 16 kept/, "1 rod missing, 6 meals: out at once (25f2)");
  assert.match(outLine(six), /^FOOD OUT: 6 meals/);
  const seven = fakeBot(7, 4, AT_CAGE);
  noteCageCall(seven, SPAWNER, 7);
  assert.equal(cageFoodStopNow(seven), null);
  // The bot eats on in the cage: at 6 the stop (25f2; 25f's at 5).
  (seven.inventory.slots as Array<{ name: string; count: number } | null>)[10] = { name: "cooked_beef", count: 6 };
  assert.match(cageFoodStopNow(seven) ?? "", /^food: 6 meals left/);
  // A call for 2 rods with 4 carried: the run's 3 missing count (the farm itself ends at once at its 2: "rods").
  const fewer = fakeBot(10, 4, AT_CAGE);
  noteCageCall(fewer, SPAWNER, 2);
  assert.equal(cageFoodStopNow(fewer), null);
  // No call yet (the line's start of a call reads the run's 7): no spawner known, no line held.
  const none = fakeBot(10, 4, AT_CAGE);
  assert.equal(cageFinishHere(none), false);
  assert.match(outLine(none), /^FOOD OUT: 10 meals/);
});

test("25f2 the build's stop for food: rods missing and the meals at the 8x reserve (6) or under; the way-back mark not the build's", () => {
  assert.equal(cageBuildFoodKnobs.on, true);
  assert.equal(CAGE_MEALS_RESERVE, 6);
  assert.equal(cageBuildFoodStop({ meals: 7, rods: 0, rodsWanted: 7 }), null);
  assert.equal(cageBuildFoodStop({ meals: 6.2, rods: 4, rodsWanted: 7 }), null);
  assert.match(cageBuildFoodStop({ meals: 6, rods: 0, rodsWanted: 7 }) ?? "", /^food: 6 meals left, 6 kept for the way out and back to the portal$/);
  assert.match(cageBuildFoodStop({ meals: 4, rods: 6, rodsWanted: 7 }) ?? "", /^food: 4 meals left/);
  assert.equal(cageBuildFoodStop({ meals: 4, rods: 7, rodsWanted: 7 }), null, "the rods got (a call for them): the build goes on");
  assert.equal(cageBuildFoodStop({ meals: 0, rods: 1, rodsWanted: 1 }), null);
  // The words with the reserve of now (the mark of the way back), as the stop's next words read it; the stop itself at 6 still.
  assert.match(cageBuildFoodStop({ meals: 6, rods: 4, rodsWanted: 7, reserve: 16, way: 2800 }) ?? "", /^food: 6 meals left, 16 kept for the way out and back to the portal \(the mark of the way back: 2800 blocks to it\)$/);
  assert.equal(cageBuildFoodStop({ meals: 13, rods: 4, rodsWanted: 7, reserve: 16, way: 2800 }), null, "under the mark, over 6: the build goes on");
  // CAGE_BUILD_FOOD=off: the line (no stop in the build).
  assert.equal(cageBuildFoodStop({ meals: 4, rods: 0, rodsWanted: 7 }, false), null);
});
