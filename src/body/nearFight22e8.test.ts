// Round 22e8 (docs/phases/22e8.md; 22e7's open point 2 and the gap its review found): at the flights' no-way end (reflexes.ts
// noWayEnd) of the away rule, (1) no cell of the walls held but a plain striker within WALLS_BEYOND (healFirst.ts, 21b's mark)
// where the walls close: the shielded fight at hand first too (caveFlight.ts caveFlightKnobs.nearFight, NEARFIGHT22E8;
// noWayFightFirst's `near`); (2) after the fights with none at hand and a known plain striker within STAND_NEAR, the walls' plan
// and the strikers read again for NOWAY_AGAIN_MS, one back at hand fought again (caveFlightKnobs.fightAgain, NEARFIGHT22E8_AGAIN;
// noWayWatchAgain). z19c-s3's open cave (caveDigIn19c.itest.ts `group`): 22e7's fix's two deaths with no cell
// held (job G rep 7: a zombie 0.1 off, in the bot's own cell, "6 to place, 0 held, can close"), and the review's rep 2 (the second
// zombie swept off at the kill, then in the east cell of the walls bunker had begun: "7 to place, 1 held, can close"). The pure
// decisions, and the walls' plan on the place as those reps had it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { REPLACEABLE } from "./blocks";
import { CAVE_MOUTH_FIGHTS, NOWAY_AGAIN_MS, STAND_NEAR, caveFlightKnobs, noWayFightFirst, noWayWatchAgain } from "./caveFlight";
import { WALLS_BEYOND } from "./healFirst";
import { readSite, siteLookup } from "./testing/siteFixture";
import { WALL_PLANTS, boxOf, planWalls, type CellLookup } from "./walls";

const side = (state: string) => ({ state });
/** 22e7's job G rep 7's walls: "6 to place, 0 held, can close". */
const NONE_HELD = { canClose: true, held: 0, sides: [side("fill"), side("fill"), side("fill"), side("fill")] };
const NEAR_END = { awayNoWay: true, blocks: true, strikerAtHand: true, strikerAt: 0.1, beyond: WALLS_BEYOND, plan: NONE_HELD };

test("22e8: both knobs on by default (NEARFIGHT22E8=off: the line); the read again lasts a second", () => {
  assert.equal(caveFlightKnobs.nearFight, true);
  assert.equal(caveFlightKnobs.fightAgain, true);
  assert.equal(WALLS_BEYOND, 2.5);
  assert.equal(NOWAY_AGAIN_MS, 1000);
});

test("22e8: none held, a striker within WALLS_BEYOND where the walls close: the fight first (nearFight)", () => {
  assert.equal(noWayFightFirst(NEAR_END, true, true), true, "a zombie 0.1 off, in the bot's own cell (job G rep 7)");
  assert.equal(noWayFightFirst(NEAR_END, true, false), false, "the knob off: the walls as 22e7 has them");
  assert.equal(noWayFightFirst(NEAR_END, false, true), true, "22e7's knob off: the near rule alone");
  assert.equal(noWayFightFirst({ ...NEAR_END, strikerAt: 2.5 }, true, true), true, "at the mark");
  assert.equal(noWayFightFirst({ ...NEAR_END, strikerAt: 2.6 }, true, true), false, "beyond it: the walls (21b's mark)");
  assert.equal(noWayFightFirst({ ...NEAR_END, strikerAt: null }, true, true), false, "no distance read: the walls");
  assert.equal(noWayFightFirst({ ...NEAR_END, beyond: undefined }, true, true), false, "no mark given: never");
  assert.equal(noWayFightFirst({ ...NEAR_END, awayNoWay: false }, true, true), false, "the terrain's end: as before");
  assert.equal(noWayFightFirst({ ...NEAR_END, blocks: false }, true, true), false, "no blocks: 22e's last fight as before");
  assert.equal(noWayFightFirst({ ...NEAR_END, strikerAtHand: false }, true, true), false, "none at hand to fight");
  assert.equal(noWayFightFirst({ ...NEAR_END, plan: { canClose: false, held: 0, sides: [side("open"), side("fill"), side("fill"), side("fill")] } }, true, true), false, "a side open, the walls cannot close: as before");
  // 22e7's rule holds as it was, the near one aside.
  const held2 = { canClose: false, held: 2, sides: [side("fill"), side("fill"), side("held"), side("held")] };
  assert.equal(noWayFightFirst({ ...NEAR_END, strikerAt: 2.9, plan: held2 }, true, false), true, "two held, no side open: 22e7's");
  assert.equal(noWayFightFirst({ ...NEAR_END, strikerAt: 2.9, plan: held2 }, false, true), false, "22e7's off and the striker beyond the mark: the walls");
  assert.equal(noWayFightFirst({ awayNoWay: true, blocks: true, strikerAtHand: true, plan: held2 }, true), true, "22e7's call (no distance): as before");
});

test("22e8: after a fight none at hand, the plan read again only with one fought, fewer than CAVE_MOUTH_FIGHTS, and a known striker within STAND_NEAR", () => {
  assert.equal(noWayWatchAgain({ fought: 1, comingAt: 3.4 }, true), true, "the review's rep 2: the second zombie swept off beyond reach");
  assert.equal(noWayWatchAgain({ fought: 1, comingAt: 3.4 }, false), false, "the knob off: the walls at once");
  assert.equal(noWayWatchAgain({ fought: 0, comingAt: 3.4 }, true), false, "no fight yet: the walls (or the first decision) as before");
  assert.equal(noWayWatchAgain({ fought: CAVE_MOUTH_FIGHTS, comingAt: 1 }, true), false, "CAVE_MOUTH_FIGHTS fought: the walls");
  assert.equal(noWayWatchAgain({ fought: 2, comingAt: STAND_NEAR }, true), true, "at the stand's near");
  assert.equal(noWayWatchAgain({ fought: 2, comingAt: STAND_NEAR + 0.1 }, true), false, "beyond it: none coming");
  assert.equal(noWayWatchAgain({ fought: 1, comingAt: null }, true), false, "none known near: the walls at once");
});

// z19c-s3's open cave (the fixture 19c-z19c-s3-cave), the drill's `group` case.
const look = siteLookup(readSite("19c-z19c-s3-cave"));
const lookup: CellLookup = (x, y, z) => look({ x, y, z } as never);
const zombie = (x: number, y: number, z: number) => ({ name: "zombie", box: boxOf({ x, y, z }, 0.6, 1.95) });
const plan = (feet: { x: number; y: number; z: number }, mobs: ReturnType<typeof zombie>[]) => planWalls(lookup, feet, mobs, (n) => REPLACEABLE.has(n), (n) => WALL_PLANTS.has(n));

test("22e8: on the place, job G rep 7's walls held no cell with a zombie in the bot's own cell; the review's rep 2 read again had the east cell held", () => {
  // 22e7's job G fix rep 7: the bot at (-8589.32, 31, -19198.59), a zombie 0.1 off (-0.12, -0.11), the other 2.8 off (-0.48, 2.81).
  const g7 = plan({ x: -8590, y: 31, z: -19199 }, [zombie(-8589.44, 31, -19198.7), zombie(-8589.8, 31, -19195.78)]);
  assert.equal(g7.held, 0, g7.why);
  assert.equal(g7.canClose, true, g7.why);
  assert.equal(noWayFightFirst({ ...NEAR_END, plan: g7 }, true, false), false, "22e7: the walls with the zombie in the bot's cell (dead)");
  assert.equal(noWayFightFirst({ ...NEAR_END, plan: g7 }, true, true), true, "22e8: the fight first");
  // The review's rep 2 (22e7's g7fix): after the kill the walls at (-8591, 31, -19197) free; 0.75 s later the second zombie in
  // the east cell ("7 to place, 1 held, can close; east a zombie in it").
  const feet = { x: -8591, y: 31, z: -19197 };
  const before = plan(feet, [zombie(-8587.6, 31, -19196.8)]);
  assert.equal(before.held, 0, before.why);
  assert.equal(noWayFightFirst({ ...NEAR_END, strikerAtHand: false, strikerAt: null, plan: before }, true, true), false, "none at hand at the kill");
  assert.equal(noWayWatchAgain({ fought: 1, comingAt: 3.4 }, true), true, "so the plan read again");
  const after = plan(feet, [zombie(-8589.3, 31, -19196.6)]);
  assert.equal(after.held, 1, after.why);
  assert.equal(after.canClose, true, after.why);
  assert.match(after.why, /east a zombie in it/);
  assert.equal(noWayFightFirst({ ...NEAR_END, strikerAt: 1.5, plan: after }, true, true), true, "held again: the fight again");
});
