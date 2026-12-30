// Round pass2 (docs/phases/pass2.md): the body's chores and its meal wait with a sculk sensor in hearing on any ground,
// the walk out of the shriekers' reach sneaks once the warning's 10 s are over, and a sneaking walk whose time ran out
// says that. The cases are a model's first runs at four ancient cities (docs/phases/mode4.md).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { forgetCities, noteCityBlock } from "./ancientCity";
import { LOUD_CLEAR, LOUD_CLEAR_CALIBRATED, LOUD_CLEAR_SHRIEKER, cityGround, cityHoldsChores, cityHoldsMeal, cityPassKnobs, sensorHearsWork, timeUpText } from "./cityPass";
import { WARN_COOLDOWN_TICKS, forgetWarnings, lastWarningAt, leaveSneaksAt, noteShriek } from "./deepDark";

const IDS: Record<string, number> = { sculk_sensor: 7, calibrated_sculk_sensor: 8, sculk_shrieker: 9 };

/** A bot at a place with the blocks of `near` found within their distance: name to how far. */
function botAt(x: number, y: number, z: number, near: Record<string, number> = {}, dimension = "overworld"): Bot & { asked: Array<{ id: number; within: number }> } {
  const asked: Array<{ id: number; within: number }> = [];
  const position = { x, y, z };
  const bot = {
    game: { dimension, difficulty: "easy" },
    entity: { position },
    registry: { blocksByName: Object.fromEntries(Object.entries(IDS).map(([name, id]) => [name, { id }])) },
    findBlocks: (o: { matching: number[]; maxDistance: number }) => {
      for (const id of o.matching) asked.push({ id, within: o.maxDistance });
      const name = Object.keys(IDS).find((n) => o.matching.includes(IDS[n]!) && near[n] !== undefined && near[n]! <= o.maxDistance);
      return name ? [{ distanceTo: () => near[name]! }] : [];
    },
    asked
  } as unknown as Bot & { asked: Array<{ id: number; within: number }> };
  forgetCities(bot);
  forgetWarnings(bot);
  return bot;
}

test("pass2: the body's chores wait with a sculk sensor in hearing where no city's ground is known, by the sensor's kind", () => {
  // The stand of the runs at the third city: sculk and gold ore, nothing of the city seen yet.
  const beside = botAt(-12257, -22, -4208, { sculk_sensor: 6 });
  assert.equal(cityGround(beside), null);
  assert.match(cityHoldsChores(beside, 1000) ?? "", /^a sculk sensor 6 blocks off: what the body cooks, digs, sets, crafts or gathers here is heard by it/);
  assert.equal(cityHoldsChores(botAt(0, -22, 0, {}), 1000), null, "none near");
  assert.equal(cityHoldsChores(botAt(0, -22, 0, { sculk_sensor: LOUD_CLEAR + 1 }), 1000), null, "beyond a sensor's hearing and a chore's reach");
  assert.match(cityHoldsChores(botAt(0, -22, 0, { calibrated_sculk_sensor: LOUD_CLEAR_CALIBRATED - 1 }), 1000) ?? "", /^a calibrated sculk sensor 21 blocks off/);
  assert.match(cityHoldsChores(botAt(0, -22, 0, { sculk_shrieker: LOUD_CLEAR_SHRIEKER - 1 }), 1000) ?? "", /^a sculk shrieker 5 blocks off/);
  assert.equal(cityHoldsChores(botAt(0, -22, 0, { sculk_shrieker: 12 }), 1000), null, "a shrieker hears nothing: only one a step could land on");
});

test("pass2: not out of the overworld, not with a knob off; on a city's ground pass1's words stay", () => {
  assert.equal(cityHoldsChores(botAt(0, 40, 0, { sculk_sensor: 3 }, "the_nether"), 1000), null);
  const beside = botAt(0, -22, 0, { sculk_sensor: 3 });
  cityPassKnobs.sensors = false;
  try {
    assert.equal(cityHoldsChores(beside, 1000), null, "the line: a city's ground only");
    assert.equal(sensorHearsWork(beside, 1000), null);
  } finally {
    cityPassKnobs.sensors = true;
  }
  cityPassKnobs.chores = false;
  try {
    assert.equal(cityHoldsChores(beside, 1000), null, "pass1's knob holds both");
  } finally {
    cityPassKnobs.chores = true;
  }
  const inCity = botAt(40, -45, 0, { sculk_sensor: 3 });
  for (const [bx, by, bz] of [[0, -50, -10], [0, -40, -6], [0, -50, -2], [0, -40, 2]]) noteCityBlock(inCity, { x: bx!, y: by!, z: bz! }, "deepslate_tiles", 1);
  assert.match(cityHoldsChores(inCity, 1000) ?? "", /^on the ground of the ancient city about/);
  assert.equal(inCity.asked.length, 0, "the ground answers first: no look for a sensor");
});

test("pass2: the look for a sensor is made once a second, and a bot with no world yet hears of nothing", () => {
  const bot = botAt(0, -22, 0, { sculk_sensor: 6 });
  sensorHearsWork(bot, 5000);
  const first = bot.asked.length;
  assert.ok(first > 0);
  sensorHearsWork(bot, 5400);
  cityHoldsChores(bot, 5900);
  assert.equal(bot.asked.length, first);
  sensorHearsWork(bot, 6100);
  assert.ok(bot.asked.length > first);
  const bare = { game: { dimension: "overworld" }, entity: { position: { x: 0, y: 0, z: 0 } } } as unknown as Bot;
  assert.equal(sensorHearsWork(bare, 1000), null);
  assert.equal(cityHoldsChores(bare, 1000), null);
});

test("pass2: the body's meal waits with a sculk sensor in hearing on any ground of the overworld", () => {
  assert.equal(cityHoldsMeal(botAt(-12257, -22, -4208, { sculk_sensor: 6 }), 5000), true, "no city seen");
  assert.equal(cityHoldsMeal(botAt(0, -22, 0, {}), 5000), false);
  assert.equal(cityHoldsMeal(botAt(0, -22, 0, { sculk_sensor: 12 }), 5000), false, "a meal is heard as a step is: not that far");
  assert.equal(cityHoldsMeal(botAt(0, 40, 0, { sculk_sensor: 6 }, "the_nether"), 5000), false);
});

test("pass2: a leave's walk sneaks from the end of the warning's 10 s, counted from the warning", () => {
  const cooldown = WARN_COOLDOWN_TICKS * 50;
  // The leave begins with the warning: walking for the 10 s in which none counts, as before.
  assert.equal(leaveSneaksAt(100_000, 100_000, true), 100_000 + cooldown - 500);
  // The run's case: a chore wanted to begin in the reach 23 s after the warning. The line walked another 9.5 s and was heard.
  assert.equal(leaveSneaksAt(123_000, 100_000, false), 123_000 + cooldown - 500, "the line");
  assert.ok(leaveSneaksAt(123_000, 100_000, true) <= 123_000, "sneaking from its first step");
  // No warning known to the body (the leave is another's): from its own start.
  assert.equal(leaveSneaksAt(123_000, 0, true), 123_000 + cooldown - 500);
});

test("pass2: the body's book says when its last warning counted", () => {
  const bot = botAt(0, -41, 0);
  assert.equal(lastWarningAt(bot), 0);
  assert.equal(noteShriek(bot, { x: 3, y: -41, z: 0 }, 50_000, true), true);
  assert.equal(lastWarningAt(bot), 50_000);
  // A second shriek within the 10 s counts for nothing and moves nothing.
  assert.equal(noteShriek(bot, { x: 3, y: -41, z: 0 }, 54_000, true), false);
  assert.equal(lastWarningAt(bot), 50_000);
  assert.equal(noteShriek(bot, { x: 3, y: -41, z: 0 }, 62_000, true), true);
  assert.equal(lastWarningAt(bot), 62_000);
});

test("pass2: a sneaking walk whose time ran out says what it did and that the same call goes on", () => {
  // The run's case: 195 blocks sneaked in 203 s of the 200 the program had asked for, then "did not finish within 1 s" and "Another way".
  const text = timeUpText({ x: -13446, z: -2560 }, 200_000, { x: -13589, z: -2541 }, { blocks: 195.4, seconds: 203.2 }, { x: -13533.5, y: -48.1, z: -2555.5 });
  assert.match(text, /^the walk to \(-13446, -2560\) did not finish within the 200 s it was given/);
  assert.match(text, /195 blocks sneaked in 203 s \(1\.0 blocks a second\), 88 blocks are left from \(-13534, -49, -2556\)/);
  assert.match(text, /No way was lost: mc\.goTo to the same place goes on from here/);
  assert.doesNotMatch(text, /Another way|within 1 s/);
  assert.doesNotMatch(timeUpText({ x: 0, z: 0 }, 60_000, { x: 0, z: 0 }, { blocks: 2, seconds: 3 }, { x: 5, y: -40, z: 0 }), /blocks a second/, "no pace from a few seconds");
});
