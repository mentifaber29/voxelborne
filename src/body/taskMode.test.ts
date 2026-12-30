// Round mode1 (docs/phases/mode1.md): the task's modes on the body (taskMode.ts) and the first rule that reads them: 15k's
// ancient city zone is off in a task of the deep dark's mode, and only there (ancientCity.ts cityZoneOn).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { DEEP_DARK } from "../core/taskModes";
import { ancientCityKnobs, cityFootprint, cityZoneOn, cityZones, forgetCities, noteCityBlock } from "./ancientCity";
import { bastionZones, refuseIntoBastion } from "./bastion";
import { cityOpen, inTaskMode, setTaskModes, taskModeKnobs, taskModesOf } from "./taskMode";

const WALL: Array<[number, number, number]> = [[0, -50, -10], [0, -40, -6], [0, -50, -2], [0, -40, 2]];

function botAtCity(): Bot {
  const bot = { game: { dimension: "overworld" }, entity: { position: { x: -100, y: -45, z: 0 } } } as unknown as Bot;
  forgetCities(bot);
  for (const [x, y, z] of WALL) noteCityBlock(bot, { x, y, z }, "deepslate_tiles", 1);
  return bot;
}

test("mode1: a bot nobody told has no mode; a task's modes are set at its start and gone with a task that has none", () => {
  const bot = {};
  assert.deepEqual(taskModesOf(bot), []);
  assert.equal(inTaskMode(bot, DEEP_DARK), false);
  assert.equal(cityOpen(bot), false);
  setTaskModes(bot, [DEEP_DARK]);
  assert.deepEqual(taskModesOf(bot), [DEEP_DARK]);
  assert.equal(cityOpen(bot), true);
  assert.equal(cityOpen({}), false, "another bot of the process");
  setTaskModes(bot, []);
  assert.deepEqual(taskModesOf(bot), [], "the next task without the mode");
  assert.equal(cityOpen(bot), false);
});

test("mode1: the ancient city's zone bars a walk in every task but one of the deep dark's mode; what was seen stays noted", () => {
  const bot = botAtCity();
  assert.equal(cityZoneOn(bot), true);
  assert.equal(cityZones(bot).length, 1, "as before the round");
  assert.throws(() => refuseIntoBastion(bot, { x: 0, y: -45, z: 0 }, "goTo (0, 0)", false), /ancient city/);

  setTaskModes(bot, [DEEP_DARK]);
  assert.equal(cityZoneOn(bot), false);
  assert.equal(cityZones(bot).length, 0);
  assert.equal(bastionZones(bot).length, 0, "the paths, the searches and the flights read the same list");
  assert.doesNotThrow(() => refuseIntoBastion(bot, { x: 0, y: -45, z: 0 }, "goTo (0, 0)", false));
  assert.equal(cityFootprint(bot).length, 1, "the sightings are kept");

  setTaskModes(bot, []);
  assert.equal(cityZones(bot).length, 1, "the next task: the zone again");
  assert.throws(() => refuseIntoBastion(bot, { x: 0, y: -45, z: 0 }, "goTo (0, 0)", false), /ancient city/);
});

test("mode1: the knob off is the line: the zone holds in the mode too; 15k's own knob still switches the zone off for all", () => {
  const bot = botAtCity();
  setTaskModes(bot, [DEEP_DARK]);
  taskModeKnobs.cityOpen = false;
  try {
    assert.equal(cityOpen(bot), false);
    assert.equal(cityZones(bot).length, 1);
  } finally {
    taskModeKnobs.cityOpen = true;
  }
  setTaskModes(bot, []);
  ancientCityKnobs.zone = false;
  try {
    assert.equal(cityZoneOn(bot), false);
    assert.equal(cityZones(bot).length, 0);
  } finally {
    ancientCityKnobs.zone = true;
  }
});
