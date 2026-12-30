// Round pass1 (docs/phases/pass1.md): where a program's walk is sneaked and where the body's chores wait (cityPass.ts), and
// the sneaking walk's movements that dig out of the sculk sensors' hearing (sneakWalk.ts sneakMovements).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Movements } from "mineflayer-pathfinder";
import { DEEP_DARK } from "../core/taskModes";
import { forgetCities, noteCityBlock } from "./ancientCity";
import type { BastionZone } from "./bastion";
import { AGAIN_LEGS, AGAIN_MOVED, HEADED_MS, cityGround, cityHoldsChores, cityHoldsMeal, cityOf, cityPassKnobs, headTo, headedFor, legAgain, passCities, passLeg } from "./cityPass";
import { FORBIDDEN } from "./nav";
import { sneakMovements } from "./sneakWalk";
import { setTaskModes } from "./taskMode";

const WALL: Array<[number, number, number]> = [[0, -50, -10], [0, -40, -6], [0, -50, -2], [0, -40, 2]];

function botAt(x: number, y: number, z: number, city = true): Bot {
  const bot = { game: { dimension: "overworld" }, entity: { position: { x, y, z } } } as unknown as Bot;
  forgetCities(bot);
  if (city) for (const [bx, by, bz] of WALL) noteCityBlock(bot, { x: bx, y: by, z: bz }, "deepslate_tiles", 1);
  return bot;
}

const zone = (over: Partial<BastionZone> = {}): BastionZone => ({ kind: "city", x: 0, z: 0, radius: 148, brutes: 0, blocks: 4, gilded: false, since: 0, top: 2, ...over });

test("pass1: a city's zone is its circle below its top; a shrieker's warned reach, the deep dark's own and a bastion are none", () => {
  const zones = [zone()];
  assert.equal(cityOf(zones, { x: 100, y: -40, z: 0 })?.radius, 148);
  assert.equal(cityOf(zones, { x: 149, y: -40, z: 0 }), null);
  assert.equal(cityOf(zones, { x: 149, y: -40, z: 0 }, 3)?.radius, 148, "a leg ends a little out of it");
  assert.equal(cityOf(zones, { x: 0, y: 70, z: 0 }), null, "over its top: a walk at the surface");
  assert.equal(cityOf([zone({ warned: { level: 1, minutes: 9 }, ball: -40, radius: 16 })], { x: 2, y: -40, z: 0 }), null);
  assert.equal(cityOf([zone({ deep: true, bottom: -50 })], { x: 2, y: -40, z: 0 }), null);
  assert.equal(cityOf([zone({ kind: undefined })], { x: 2, y: -40, z: 0 }), null);
  assert.equal(passLeg(zones, { x: 100, y: -40, z: 0 }), "quiet");
  assert.equal(passLeg(zones, { x: 200, y: -40, z: 0 }), "plain");
  assert.equal(passLeg([], { x: 0, y: -40, z: 0 }), "plain");
});

test("pass1: the body's chores wait on a city's ground, in a task of the deep dark's mode too, and nowhere else", () => {
  const inCity = botAt(40, -45, 0);
  assert.ok(cityGround(inCity));
  assert.match(cityHoldsChores(inCity) ?? "", /on the ground of the ancient city about/);
  setTaskModes(inCity, [DEEP_DARK]);
  assert.match(cityHoldsChores(inCity) ?? "", /ancient city/, "the mode opens the zone for the task's walks, not for the body's chores");
  setTaskModes(inCity, []);
  assert.equal(cityHoldsChores(botAt(400, -45, 0)), null, "out of the circle");
  assert.equal(cityHoldsChores(botAt(40, 64, 0)), null, "at the surface over it");
  assert.equal(cityHoldsChores(botAt(40, -45, 0, false)), null, "no city seen");
  cityPassKnobs.chores = false;
  try {
    assert.equal(cityHoldsChores(inCity), null, "the line");
  } finally {
    cityPassKnobs.chores = true;
  }
});

test("pass1: with no city about the bot, the knob off, or in the deep dark's mode, a walk is the walk as ever", async () => {
  const went = { position: { x: 1, y: 2, z: 3 }, distance: 0 };
  const calls: string[] = [];
  const plain = async (): Promise<typeof went> => {
    calls.push("plain");
    return went;
  };
  const ctxOf = (bot: Bot) => ({ bot, signal: new AbortController().signal }) as never;
  // In a city's zone, the knob off: plain, untouched.
  cityPassKnobs.quiet = false;
  try {
    assert.equal(await passCities(ctxOf(botAt(40, -45, 0)), { x: 300, z: 0 }, 1, undefined, plain), went);
  } finally {
    cityPassKnobs.quiet = true;
  }
  // In the mode: the zone bars nothing, and the walk is the model's to choose.
  const moded = botAt(40, -45, 0);
  setTaskModes(moded, [DEEP_DARK]);
  assert.equal(await passCities(ctxOf(moded), { x: 300, z: 0 }, 1, undefined, plain), went);
  setTaskModes(moded, []);
  assert.deepEqual(calls, ["plain", "plain"]);
});

test("pass1: the digging sneak walk digs and sets no block a sculk sensor hears, and the plain one neither digs nor sets", () => {
  const usual = { canDig: true, scafoldingBlocks: [7, 8], exclusionAreasStep: [], exclusionAreasBreak: [], exclusionAreasPlace: [], getMoveDiagonal(): void {} } as unknown as Movements;
  type M = { canDig: boolean; scafoldingBlocks: number[]; allowParkour: boolean; allow1by1towers: boolean; allowSprinting: boolean; exclusionAreasBreak: Array<(b: unknown) => number>; exclusionAreasPlace: Array<(b: unknown) => number> };
  const quiet = sneakMovements(usual, () => "stone") as unknown as M;
  assert.equal(quiet.canDig, false);
  assert.deepEqual(quiet.scafoldingBlocks, []);
  const heardAt = (c: { x: number }): boolean => c.x < 10;
  const digs = sneakMovements(usual, () => "stone", heardAt as never) as unknown as M;
  assert.equal(digs.canDig, true);
  assert.deepEqual(digs.scafoldingBlocks, [7, 8]);
  assert.equal(digs.allowParkour, false);
  assert.equal(digs.allow1by1towers, false);
  assert.equal(digs.allowSprinting, false);
  for (const list of [digs.exclusionAreasBreak, digs.exclusionAreasPlace]) {
    assert.equal(list.length, 1);
    assert.equal(list[0]({ position: { x: 5, y: 0, z: 0 } }), FORBIDDEN, "in a sensor's hearing");
    assert.equal(list[0]({ position: { x: 50, y: 0, z: 0 } }), 0);
  }
  // The usual movements keep their own lists.
  assert.deepEqual((usual as unknown as M).exclusionAreasBreak, []);
});

test("pass1: a goal a walk sneaked toward is headed for, for ten minutes and within 4 blocks; no other place is", () => {
  const bot = {} as never;
  assert.equal(headedFor(bot, { x: 10, z: 20 }, 1000), false);
  headTo(bot, { x: 10, z: 20 }, 1000);
  assert.equal(headedFor(bot, { x: 10, z: 20 }, 2000), true);
  assert.equal(headedFor(bot, { x: 12, z: 23 }, 2000), true, "within 4");
  assert.equal(headedFor(bot, { x: 16, z: 20 }, 2000), false);
  assert.equal(headedFor(bot, { x: 10, z: 20 }, 1000 + HEADED_MS), false, "over");
  headTo(bot, null);
  assert.equal(headedFor(bot, { x: 10, z: 20 }, 2000), false);
});

test("pass1: the body's meal waits on a city's ground with a sculk sensor in hearing; not off that ground, with none near, or with the knob off", () => {
  const withSensor = (bot: Bot, found: boolean): Bot => {
    const asked: number[] = [];
    Object.assign(bot, {
      registry: { blocksByName: { sculk_sensor: { id: 7 }, calibrated_sculk_sensor: { id: 8 } } },
      findBlocks: (o: { matching: number[]; maxDistance: number }) => {
        asked.push(o.maxDistance);
        return found ? [{}] : [];
      },
      asked
    });
    return bot;
  };
  assert.equal(cityHoldsMeal(withSensor(botAt(20, -45, 0), true), 5000), true);
  assert.equal(cityHoldsMeal(withSensor(botAt(20, -45, 0), false), 5000), false);
  // pass2 (sensorsPass2.test.ts) holds the meal on any ground; pass1's line with that knob off.
  cityPassKnobs.sensors = false;
  try {
    assert.equal(cityHoldsMeal(withSensor(botAt(20, -45, 0, false), true), 5000), false, "no city seen");
    assert.equal(cityHoldsMeal(withSensor(botAt(400, -45, 0), true), 5000), false, "off its ground");
  } finally {
    cityPassKnobs.sensors = true;
  }
  // Read once a second.
  const bot = withSensor(botAt(20, -45, 0), true);
  cityHoldsMeal(bot, 5000);
  cityHoldsMeal(bot, 5500);
  assert.equal((bot as unknown as { asked: number[] }).asked.length, 1);
  cityHoldsMeal(bot, 6100);
  assert.equal((bot as unknown as { asked: number[] }).asked.length, 2);
  cityPassKnobs.chores = false;
  try {
    assert.equal(cityHoldsMeal(withSensor(botAt(20, -45, 0), true), 9000), false);
  } finally {
    cityPassKnobs.chores = true;
  }
});

test("pass1: a sneaking leg that got somewhere and stood is begun again, one that got nowhere is not", () => {
  assert.equal(legAgain(AGAIN_MOVED, 0), true);
  assert.equal(legAgain(57, AGAIN_LEGS - 1), true);
  assert.equal(legAgain(AGAIN_MOVED - 0.1, 0), false, "it stands where it began: no way on");
  assert.equal(legAgain(57, AGAIN_LEGS), false, "no leg left");
});
