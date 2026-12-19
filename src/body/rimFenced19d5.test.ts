// Round 19d5 (docs/phases/19d5.md): the defend reflex keeps a cell the rim guard fenced while its fence stands (rimFence.ts
// rimNoStandKnobs.keep: fencedCellHeld, fencedCellKept), and its own rim guard gets 19d4's fence of the window after the swings
// (rimNoStandKnobs.defend). Offline: on z11a's corner (the fixture 11p-z11a-rim), off_the_rim's fence of 2 at the corner's cell
// (2069, 97, 93), as 19d4's pair drill set it; where the bot stands in it or not, the fence whole, dug back or cut short.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { fencedCellHeld, fencedCellKept, fencedCellsOf, noteFenced, rimNoStandKnobs, type FencedCell } from "./rimFence";
import { readSite, siteLookup } from "./testing/siteFixture";

type Cell = { name: string; boundingBox: string };
const Z11A = siteLookup(readSite("11p-z11a-rim")) as unknown as (p: Vec3) => Cell | null;
const COBBLE: Cell = { name: "cobblestone", boundingBox: "block" };
const AIR: Cell = { name: "air", boundingBox: "empty" };

/** z11a's rim with `blocks` set (and `air` taken out). */
function withBlocks(blocks: ReadonlyArray<{ x: number; y: number; z: number }>, air: ReadonlyArray<{ x: number; y: number; z: number }> = []): (p: Vec3) => Cell | null {
  const key = (p: { x: number; y: number; z: number }): string => `${p.x},${p.y},${p.z}`;
  const put = new Set(blocks.map(key));
  const gone = new Set(air.map(key));
  return (p) => {
    const k = key({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) });
    if (gone.has(k)) return AIR;
    if (put.has(k)) return COBBLE;
    return Z11A(p);
  };
}

/** off_the_rim's fence at z11a's corner in 19d4's pair drill: "fenced it with 2 cobblestone at (2068, 97, 93), (2069, 97, 92)". */
const OWN = { x: 2069, y: 97, z: 93 };
const WEST = { x: 2068, y: 97, z: 93 };
const NORTH = { x: 2069, y: 97, z: 92 };
const CORNER: FencedCell = { own: OWN, plan: [WEST, NORTH], placed: [WEST, NORTH] };
/** Where the defend reflexes began in 19d4's two such deaths (ab2 pair 1, ab3 pair 1): (0.6, 0, 0.4) and (0.2, 0, 0.4) off the corner. */
const DEFEND_FEET = [
  { x: 2069.7, y: 97, z: 93.45 },
  { x: 2069.3, y: 97, z: 93.45 }
];

test("19d5 the knobs: on by default (the owner's word on 19d4's first and fifth questions)", () => {
  assert.equal(rimNoStandKnobs.keep, true);
  assert.equal(rimNoStandKnobs.defend, true);
  assert.equal(rimNoStandKnobs.fence, true, "the defend's early fence is behind 19d4's `fence` too");
});

test("19d5 fencedCellHeld: z11a's corner cell with off_the_rim's fence of 2 standing, the feet where 19d4's defend reflexes began: held", () => {
  assert.equal(Z11A(new Vec3(WEST.x, WEST.y, WEST.z))?.boundingBox, "empty", "the fixture: the fence's cells open");
  assert.equal(Z11A(new Vec3(NORTH.x, NORTH.y, NORTH.z))?.boundingBox, "empty");
  const fenced = withBlocks([WEST, NORTH]);
  for (const feet of DEFEND_FEET) assert.deepEqual(fencedCellHeld(fenced, feet, [CORNER])?.own, OWN, `feet at (${feet.x}, ${feet.y}, ${feet.z})`);
});

test("19d5 fencedCellHeld: not held one up on the stand (2069, 98, 94), nor with a block of the fence dug back, nor for a fence that never had a block put in", () => {
  const fenced = withBlocks([WEST, NORTH]);
  assert.equal(fencedCellHeld(fenced, { x: 2069.9, y: 98, z: 94.15 }, [CORNER]), null, "on the stand one up (19d4's deaths: the step out of the fenced cell)");
  assert.equal(fencedCellHeld(withBlocks([WEST]), DEFEND_FEET[0], [CORNER]), null, "(2069, 97, 92) dug back: the fence does not stand");
  assert.equal(fencedCellHeld(fenced, DEFEND_FEET[0], [{ own: OWN, plan: [WEST, NORTH], placed: [] }]), null, "no block of it went in");
  assert.equal(fencedCellHeld(fenced, DEFEND_FEET[0], []), null, "no fence noted");
  assert.equal(fencedCellHeld(fenced, { x: 2066.5, y: 98, z: 96.5 }, [CORNER]), null, "on the plateau, another cell");
});

test("19d5 fencedCellHeld: a fence cut short does not stand until its rest is in (the next fence's plan), then it does", () => {
  const cut: FencedCell = { own: OWN, plan: [WEST, NORTH], placed: [WEST] };
  assert.equal(fencedCellHeld(withBlocks([WEST]), DEFEND_FEET[0], [cut]), null, "the rest after the next blow: not in yet");
  const rest: FencedCell = { own: OWN, plan: [NORTH], placed: [WEST, NORTH] };
  assert.deepEqual(fencedCellHeld(withBlocks([WEST, NORTH]), DEFEND_FEET[0], [rest])?.own, OWN, "its rest in by the next fence");
});

/** A bot on z11a's rim with the fence's blocks, a shield in the off hand. */
function botAt(feet: { x: number; y: number; z: number }, lookup: (p: Vec3) => Cell | null, onGround = true): Bot & EventEmitter {
  const slots: Array<{ name: string } | null> = [];
  slots[45] = { name: "shield" };
  return Object.assign(new EventEmitter(), {
    entity: { id: 1, position: new Vec3(feet.x, feet.y, feet.z), onGround },
    entities: {},
    blockAt: (p: Vec3) => lookup(p),
    inventory: { slots, items: () => [{ name: "cobblestone" }] }
  }) as unknown as Bot & EventEmitter;
}

test("19d5 noteFenced: a cut fence and its rest after the next blow make one fenced cell, the blocks put in by both", () => {
  const bot = botAt(DEFEND_FEET[0], withBlocks([WEST, NORTH]));
  noteFenced(bot, new Vec3(OWN.x, OWN.y, OWN.z), [new Vec3(WEST.x, WEST.y, WEST.z), new Vec3(NORTH.x, NORTH.y, NORTH.z)], [new Vec3(WEST.x, WEST.y, WEST.z)]);
  noteFenced(bot, new Vec3(OWN.x, OWN.y, OWN.z), [new Vec3(NORTH.x, NORTH.y, NORTH.z)], [new Vec3(NORTH.x, NORTH.y, NORTH.z)]);
  const cells = fencedCellsOf(bot);
  assert.equal(cells.length, 1);
  assert.deepEqual(cells[0].own, OWN);
  assert.deepEqual(cells[0].plan, [NORTH]);
  assert.deepEqual(cells[0].placed, [WEST, NORTH]);
  for (let i = 0; i < 20; i++) noteFenced(bot, new Vec3(3000 + i, 64, 0), [], []);
  assert.equal(fencedCellsOf(bot).length, 16, "the latest 16 kept");
  assert.equal(fencedCellsOf(bot).some((c) => c.own.x === OWN.x && c.own.z === OWN.z), false, "the oldest forgotten");
});

test("19d5 fencedCellKept: its words and a rim_fence line in the fenced cell with a hoglin and a shield; nothing for another kind, in the air, with the fence dug back or the knob off", () => {
  const lookup = withBlocks([WEST, NORTH]);
  const bot = botAt(DEFEND_FEET[0], lookup);
  noteFenced(bot, new Vec3(OWN.x, OWN.y, OWN.z), [new Vec3(WEST.x, WEST.y, WEST.z), new Vec3(NORTH.x, NORTH.y, NORTH.z)], [new Vec3(WEST.x, WEST.y, WEST.z), new Vec3(NORTH.x, NORTH.y, NORTH.z)]);
  const lines: string[] = [];
  bot.on("rim_fence", (w: string) => lines.push(w));
  assert.equal(fencedCellKept(bot, { name: "hoglin" }), "in the cell it fenced at (2069, 97, 93), its fence standing: no step out of it");
  assert.deepEqual(lines, ["kept: in the cell it fenced at (2069, 97, 93), its fence standing: no step out of it"]);
  assert.match(fencedCellKept(bot, { name: "zoglin" }), /in the cell it fenced/);
  assert.equal(fencedCellKept(bot, { name: "piglin_brute" }), "", "not a kind the fence is against: the line's step");
  const air = botAt({ x: 2069.7, y: 97.31, z: 93.45 }, lookup, false);
  noteFenced(air, new Vec3(OWN.x, OWN.y, OWN.z), [new Vec3(WEST.x, WEST.y, WEST.z)], [new Vec3(WEST.x, WEST.y, WEST.z)]);
  assert.equal(fencedCellKept(air, { name: "hoglin" }), "", "in the air (a blow's lift): the line's (whose step waits for the ground)");
  const dug = botAt(DEFEND_FEET[0], withBlocks([WEST]));
  noteFenced(dug, new Vec3(OWN.x, OWN.y, OWN.z), [new Vec3(WEST.x, WEST.y, WEST.z), new Vec3(NORTH.x, NORTH.y, NORTH.z)], [new Vec3(WEST.x, WEST.y, WEST.z), new Vec3(NORTH.x, NORTH.y, NORTH.z)]);
  assert.equal(fencedCellKept(dug, { name: "hoglin" }), "", "a block of the fence gone");
  rimNoStandKnobs.keep = false;
  try {
    assert.equal(fencedCellKept(bot, { name: "hoglin" }), "", "the knob off: 19d4's line");
  } finally {
    rimNoStandKnobs.keep = true;
  }
});
