// Round 11q (docs/phases/11q.md): z11a-s7's flooded shaft (line 5bbb0b2, server 7, 50.2 to 88.7 min). From its iron-level
// tunnel at y 17 the model sent the bot to (16442, 50, 774) "to daylight"; that cell lies in an aquifer's pocket closed in
// the rock (no air over it). goTo's tunnel towered the bot up the column one wide for its 60 s to y 41; on the timeout its
// opening into the water (4o2, openingToward) dug the four cells up to the pocket's foot at y 48, and the pocket's water fell
// down the shaft onto the bot. With 3 doors carried, each of the 42 air reactions after took a door's breath and left the
// water coming (the seal over the head came only when no door went in); the shaft stayed flooded until the model's own
// cobblestone over the head at 88.7 min. Here, offline on the fixture (11q-z11a-s7-shaft, read from server 7's region file
// after the run, the run's digs round the column put back as rock: testing/shaft11q.ts): the opening refuses water over
// the head; goTo refuses the target at once from the tunnel (closedOverHead); the air reaction seals first (sealsFirst).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { closedOverHead, floodedCaveKnobs, openingToward, openWaterOf } from "./swim";
import { fallingWaterAbove, sealsFirst, sealSpot } from "./underwater";
import { atTheTowerTop, beforeTheTower, POCKET_FOOT_Y, SHAFT, theFloodedShaft, TOWER_TOP_Y, TUNNEL_Y } from "./testing/shaft11q";
import { readSite, siteLookup } from "./testing/siteFixture";
import { dryFloodRefusal } from "./wayOut";

const SITE = readSite("11q-z11a-s7-shaft");
const before = siteLookup(beforeTheTower(SITE)) as unknown as (p: Vec3) => Block | null;
const top = siteLookup(atTheTowerTop(SITE)) as unknown as (p: Vec3) => Block | null;
const flooded = siteLookup(theFloodedShaft(SITE)) as unknown as (p: Vec3) => Block | null;

/** The model's target (mc.goTo({x:16442, y:50, z:774}, {range:2})), and the feet in the tunnel and at the tower's top. */
const TARGET = { x: 16442, y: 50, z: 774 };
const IN_TUNNEL = { x: SHAFT.x + 0.5, y: TUNNEL_Y, z: SHAFT.z + 0.5 };
const AT_TOP = { x: SHAFT.x + 0.5, y: TOWER_TOP_Y, z: SHAFT.z + 0.5 };

test("the place: the tunnel dry, the rock solid up the column to the pocket's foot at y 48, the pocket closed (no air over it)", () => {
  const name = (y: number): string | undefined => before(new Vec3(SHAFT.x, y, SHAFT.z))?.name;
  assert.equal(name(TUNNEL_Y), "air");
  assert.equal(name(TUNNEL_Y + 1), "air");
  for (let y = TUNNEL_Y + 2; y < POCKET_FOOT_Y; y++) assert.equal(before(new Vec3(SHAFT.x, y, SHAFT.z))?.boundingBox, "block", `rock at y ${y}`);
  assert.equal(name(POCKET_FOOT_Y), "water");
  const pocket = openWaterOf(before, new Vec3(TARGET.x, TARGET.y, TARGET.z));
  assert.equal(pocket.surface, null, "no air over any of its cells");
  assert.ok(pocket.cells.size > 20 && pocket.cells.size < 8000, `cells ${pocket.cells.size}`);
  const lowest = Math.min(...[...pocket.cells].map((k) => Number(k.split(",")[1])));
  assert.equal(lowest, 46, "the sheet's foot at x 16429..16439");
});

test("goTo from the tunnel: the target in the closed pocket over the head is refused at once (closedOverHead)", () => {
  const pocket = openWaterOf(before, new Vec3(TARGET.x, TARGET.y, TARGET.z));
  const why = closedOverHead(pocket, TARGET, IN_TUNNEL);
  assert.ok(why, "refused");
  assert.match(why!, /\(16442, 50, 774\) is in water closed in the rock over the bot's head .*the lowest at y 46.*pick a target out of that water/);
  // From the top of the tower (the line's spot after its 60 s) the same.
  assert.ok(closedOverHead(openWaterOf(top, new Vec3(TARGET.x, TARGET.y, TARGET.z)), TARGET, AT_TOP));
  // Not with the head at the water's lowest height: opened from the side there (4o2's case). 14t: that water stands 9 over
  // the head with no air over it, a flooded cave beside the head (floodedCaveKnobs.beside); with the knob off, the line.
  floodedCaveKnobs.beside = false;
  try {
    assert.equal(closedOverHead(pocket, TARGET, { x: 16440.5, y: 45, z: 773.5 }), null);
  } finally {
    floodedCaveKnobs.beside = true;
  }
  assert.match(closedOverHead(pocket, TARGET, { x: 16440.5, y: 45, z: 773.5 }) ?? "", /is in a flooded cave beside the bot: its water stands up to y 55, 9 over the head's height/);
  // Not water with a surface (w5c: by land to it), nor more than was looked at.
  assert.equal(closedOverHead({ surface: new Vec3(0, 64, 0), cells: pocket.cells }, TARGET, IN_TUNNEL), null);
  assert.equal(closedOverHead(pocket, TARGET, IN_TUNNEL, pocket.cells.size), null);
});

test("the opening into the water: none up into water over the head (the run's four cells from the tower's top)", () => {
  // The leg's 60 s ran out with the bot in a tower jump (its feet over 42; the trace: +5 cobblestone at y 41 after the
  // tower's last dig): from there the line's opening dug (16442, 44..47, 774), its limit of 4, the pocket's foot within 5,
  // and the water fell down the shaft (the line's openingToward on this fixture: those 4 cells from 42.1 and 42.3, none
  // from 41.1 and 41.6, out of its reach of 5).
  for (const y of [42.1, 42.3, AT_TOP.y + 0.1]) assert.equal(openingToward(top, { x: AT_TOP.x, y, z: AT_TOP.z }, TARGET), null, `from ${y}`);
  // A faster pickaxe takes the tower to its last dry step, the feet at 45 (the cell over the head, 47, touches the pocket):
  // the line's opening was then the one cell 47.
  const higher = (p: Vec3): Block | null => (p.x === SHAFT.x && p.z === SHAFT.z && p.y >= 44 && p.y <= 46 ? make("air") : top(p));
  assert.equal(openingToward(higher, { x: AT_TOP.x, y: 45.1, z: AT_TOP.z }, TARGET), null, "from the tower's last dry step");
});

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromProperties(name: string, props: Record<string, unknown>, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */
const blocks = new Map<string, Block>();
function make(name: string, level = 0): Block {
  const key = `${name}:${level}`;
  let b = blocks.get(key);
  if (!b) {
    b = BlockFor.fromProperties(name, name === "water" ? { level } : {}, 0);
    blocks.set(key, b);
  }
  return b;
}

test("the opening into the water: still dug at the feet's and the head's height beside (4o2), not one higher", () => {
  // A dry nook at z 2 (x 0, y 1 and 2), stone at z 1, the water at z 0: at y 1 and 2 (the head's height), or at y 3 only.
  const world = (waterYs: number[]) => (p: Vec3): Block => {
    if (p.x === 0 && p.z === 2 && (p.y === 1 || p.y === 2)) return make("air");
    if (p.z <= 0 && waterYs.includes(p.y)) return make("water");
    return make("stone");
  };
  const feet = { x: 0.5, y: 1.1, z: 2.5 };
  assert.deepEqual(openingToward(world([1, 2]), feet, { x: 0.5, y: 1, z: 0.5 })?.map((c) => [c.x, c.y, c.z]), [[0, 1, 1], [0, 2, 1]]);
  assert.deepEqual(openingToward(world([2]), feet, { x: 0.5, y: 2, z: 0.5 })?.map((c) => [c.x, c.y, c.z]), [[0, 1, 1], [0, 2, 1], [0, 1, 0]], "water at the head's height only");
  assert.equal(openingToward(world([3, 4]), feet, { x: 0.5, y: 3, z: -0.5 }), null, "water over the head's cell");
});

test("the flooded shaft: the air reaction seals over the head first (sealsFirst), at the run's spot", () => {
  const eye = { x: AT_TOP.x, y: AT_TOP.y + 1.62, z: AT_TOP.z };
  assert.equal(fallingWaterAbove(flooded, eye), true, "the pocket's water falling down the column");
  const spot = sealSpot(flooded, eye);
  assert.deepEqual(spot && [spot.over.x, spot.over.y, spot.over.z], [SHAFT.x, TOWER_TOP_Y + 2, SHAFT.z], "the cell over the head");
  assert.equal(sealsFirst(flooded, AT_TOP), true);
  // Lower in the shaft (the model's goTo back down took the water with it to y 29): the same.
  const lower = (p: Vec3): Block | null => (p.x === SHAFT.x && p.z === SHAFT.z && p.y >= 29 && p.y < POCKET_FOOT_Y ? make("water", 8) : flooded(p));
  assert.equal(sealsFirst(lower, { x: AT_TOP.x, y: 29, z: AT_TOP.z }), true);
});

test("mc.mine, dry in the shaft: not the block under the pocket over the head (the run's second flood, 59.4 min)", () => {
  // The model's pillar in the column at z 772 (its feet at 45 on its top, the cells to 47 dug by hand), the stone at 48
  // under the pocket's water at 49: the run dug it and the shaft flooded again.
  const shaft = (p: Vec3): Block | null => (p.x === SHAFT.x && p.z === 772 && p.y >= 45 && p.y <= 47 ? make("air") : p.x === SHAFT.x && p.z === 772 && p.y === 44 ? make("cobblestone") : before(p));
  const feet = { x: SHAFT.x + 0.5, y: 45, z: 772.5 };
  assert.equal(shaft(new Vec3(SHAFT.x, 49, 772))?.name, "water");
  assert.match(dryFloodRefusal(shaft, feet, { x: SHAFT.x, y: 48, z: 772 }) ?? "", /digging \(16442, 48, 772\) over the bot's head lets the water at \(16442, 49, 772\) fall down onto it/);
  // The stone at 47 had no water at it: dug as before. Nor a cell beside the column, nor with the bot in the water (floodRefusal's).
  const lower = (p: Vec3): Block | null => (p.x === SHAFT.x && p.z === 772 && p.y === 47 ? make("stone") : shaft(p));
  assert.equal(dryFloodRefusal(lower, feet, { x: SHAFT.x, y: 47, z: 772 }), null);
  assert.equal(dryFloodRefusal(shaft, feet, { x: SHAFT.x + 1, y: 48, z: 772 }), null, "not over the head");
  const wet = (p: Vec3): Block | null => (p.x === SHAFT.x && p.z === 772 && p.y >= 45 && p.y <= 47 ? make("water", 8) : shaft(p));
  assert.equal(dryFloodRefusal(wet, feet, { x: SHAFT.x, y: 48, z: 772 }), null, "in the water");
  const capped = (p: Vec3): Block | null => (p.x === SHAFT.x && p.z === 772 && p.y === 47 ? make("stone") : shaft(p));
  assert.equal(dryFloodRefusal(capped, feet, { x: SHAFT.x, y: 48, z: 772 }), null, "a block between: the water stays shut over it");
});

test("sealsFirst: not in still water, nor where the head's sides are open (a waterfall in a cave), nor off its floor, nor dry", () => {
  // A hole one wide in stone (x 0, z 0), water in it from y 60 to 70, air over; the feet on its floor (stone at 59).
  const feet = { x: 0.5, y: 60, z: 0.5 };
  const hole = (level: number) => (p: Vec3): Block => (p.x === 0 && p.z === 0 ? (p.y >= 60 && p.y <= 70 ? make("water", level) : p.y > 70 ? make("air") : make("stone")) : make("stone"));
  assert.equal(sealsFirst(hole(8), feet), true, "falling water in a hole of its own");
  assert.equal(sealsFirst(hole(0), feet), false, "still sources: sealing drains nothing");
  const open = (p: Vec3): Block => (p.x === 1 && p.y >= 60 && p.y <= 70 ? make("air") : hole(8)(p));
  assert.equal(sealsFirst(open, feet), false, "a side open at the head");
  assert.equal(sealsFirst(hole(8), { x: 0.5, y: 64, z: 0.5 }), false, "up the shaft, its floor 4 under the feet: it would fall down it");
  const dry = (p: Vec3): Block => (p.x === 0 && p.z === 0 && p.y >= 60 && p.y <= 62 ? make("air") : hole(8)(p));
  assert.equal(sealsFirst(dry, feet), false, "the eyes out of the water");
});
