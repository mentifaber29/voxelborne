// Round 22e7 (docs/phases/22e7.md; 22e5's open point 7): at the flights' no-way end (reflexes.ts noWayEnd) of the away rule, where
// a mob holds a cell of the walls where the bot stands and no side is open, the shielded fight at hand first (caveFlight.ts
// caveFlightKnobs.groupHeld, GROUPHELD22E7; noWayFightFirst), then the walls. z19c-s3's open cave (caveDigIn19c.itest.ts `group`):
// the defend cut at the bar with both zombies at hand, the group's flight from the three skeletons "every way on leads toward
// them", and the walls at the dry start "4 to place, 2 held, cannot close" (22e5's three dead reps) or "6 to place, 1 held, can
// close" (this round's line rep 6, dead): bunker began on the held cells. The pure decision, and the walls' plan on the place as
// those reps had it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { REPLACEABLE } from "./blocks";
import { caveFlightKnobs, noWayFightFirst } from "./caveFlight";
import { readSite, siteLookup } from "./testing/siteFixture";
import { WALL_PLANTS, boxOf, planWalls, type CellLookup } from "./walls";

const side = (state: string) => ({ state });
/** The dead reps' walls (22e5's linecheck rep 2): "4 to place, 2 held, cannot close; east 2 to place, west 2 to place, south a zombie in it, north a zombie in it". */
const HELD2 = { canClose: false, held: 2, sides: [side("fill"), side("fill"), side("held"), side("held")] };
const AT_END = { awayNoWay: true, blocks: true, strikerAtHand: true, plan: HELD2 };

test("22e7: the knob is on by default (GROUPHELD22E7=off: the line)", () => {
  assert.equal(caveFlightKnobs.groupHeld, true);
});

test("22e7: the fight first only at the away rule's end, a cell of the walls held and no side open, a striker at hand, the blocks carried", () => {
  assert.equal(noWayFightFirst(AT_END, true), true);
  assert.equal(noWayFightFirst(AT_END, false), false, "the knob off: the line (the walls begun on the held cells)");
  assert.equal(noWayFightFirst({ ...AT_END, awayNoWay: false }, true), false, "the terrain's end (no way out through the terrain): as before");
  assert.equal(noWayFightFirst({ ...AT_END, blocks: false }, true), false, "no blocks: 22e's last fight as before");
  assert.equal(noWayFightFirst({ ...AT_END, strikerAtHand: false }, true), false, "none at hand to fight: the walls as before");
  assert.equal(noWayFightFirst({ ...AT_END, plan: { ...HELD2, sides: [side("open"), side("fill"), side("held"), side("held")] } }, true), false, "an open side: not the held ones that bar the walls");
  assert.equal(noWayFightFirst({ ...AT_END, plan: { canClose: true, held: 1, sides: [side("held"), side("fill"), side("fill"), side("fill")] } }, true), true, "walls that close with one held (the line's rep 6): the fight first too");
  assert.equal(noWayFightFirst({ ...AT_END, plan: { canClose: true, held: 1, sides: [side("held"), side("fill"), side("fill"), side("fill")] } }, false), false, "the knob off: bunker's strike-out as before");
  assert.equal(noWayFightFirst({ ...AT_END, plan: { canClose: false, held: 1, sides: [side("held"), side("open"), side("fill"), side("fill")] } }, true), false, "one held and a side open: the walls as before");
  assert.equal(noWayFightFirst({ ...AT_END, plan: { canClose: true, held: 0, sides: [side("fill"), side("fill"), side("fill"), side("fill")] } }, true), false, "none held: the walls as before");
  assert.equal(noWayFightFirst({ ...AT_END, plan: { canClose: false, held: 3, sides: [side("closed"), side("held"), side("held"), side("held")] } }, true), true, "three held, the fourth side rock");
});

// z19c-s3's open cave (the fixture 19c-z19c-s3-cave), the drill's `group` case at its dry start.
const look = siteLookup(readSite("19c-z19c-s3-cave"));
const lookup: CellLookup = (x, y, z) => look({ x, y, z } as never);
const zombie = (x: number, y: number, z: number) => ({ name: "zombie", box: boxOf({ x, y, z }, 0.6, 1.95) });
const plan = (feet: { x: number; y: number; z: number }, mobs: ReturnType<typeof zombie>[]) => planWalls(lookup, feet, mobs, (n) => REPLACEABLE.has(n), (n) => WALL_PLANTS.has(n));

test("22e7: on the place, the dead reps' walls held on two sides cannot close, held on one they close; the fight comes first in both", () => {
  // 22e5's linecheck rep 2: the walls at (-8591, 31, -19199), a zombie in the north cell and one in the south (the dry start's cell).
  const feet = { x: -8591, y: 31, z: -19199 };
  const ns = plan(feet, [zombie(-8590.5, 31, -19199.7), zombie(-8590.4, 31, -19197.3)]);
  assert.equal(ns.held, 2);
  assert.equal(ns.canClose, false);
  assert.match(ns.why, /south a zombie in it/);
  assert.match(ns.why, /north a zombie in it/);
  assert.ok(ns.sides.every((s) => s.state !== "open"), ns.why);
  assert.equal(noWayFightFirst({ ...AT_END, plan: ns }, true), true);
  // linecheck rep 3: the same cell, a zombie east and one south.
  const es = plan(feet, [zombie(-8589.4, 31, -19198.6), zombie(-8590.6, 31, -19197.4)]);
  assert.equal(es.held, 2);
  assert.equal(es.canClose, false);
  assert.match(es.why, /east a zombie in it/);
  assert.equal(noWayFightFirst({ ...AT_END, plan: es }, true), true);
  // The line's rep 6: the walls at (-8592, 31, -19197), a zombie in the east cell, the other 1.3 off outside them.
  const e = plan({ x: -8592, y: 31, z: -19197 }, [zombie(-8590.4, 31, -19196.6), zombie(-8590.5, 31, -19194.5)]);
  assert.equal(e.held, 1);
  assert.equal(e.canClose, true);
  assert.match(e.why, /east a zombie in it/);
  assert.equal(noWayFightFirst({ ...AT_END, plan: e }, true), true);
  assert.equal(noWayFightFirst({ ...AT_END, plan: e }, false), false, "the knob off: bunker's strike-out");
  // None in a cell (both outside the walls' cells): the walls as before.
  const none = plan(feet, [zombie(-8588.5, 31, -19198.5), zombie(-8590.5, 31, -19195.5)]);
  assert.equal(none.held, 0);
  assert.equal(noWayFightFirst({ ...AT_END, plan: none }, true), false);
});
