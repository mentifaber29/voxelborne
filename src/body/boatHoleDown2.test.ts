// Round down2 (docs/phases/down2.md): 18b's boat edge made in a floor (boatHole.ts), in the Overworld from a floor over a drop:
// mode8's C run in small (a stair one block wide cut into rock, ending on the last layer of a hall's ceiling with the hall's
// air under it), where boatDown finds no edge and a made one lands on the hall's floor; how far the floor under the feet stands
// over ground (dropUnderFloor); and when goTo may make one there. The server drill: boatHoleDown2.itest.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { findEdges, refusalHolds, refusalKnobs, type DropView, type Refusal, type ViewBlock } from "./boatDrop";
import { boatHoleKnobs, dropUnderFloor, madeEdgeFits, madeEdges, type FloorCell } from "./boatHole";

const FULL: number[][] = [[0, 0, 0, 1, 1, 1]];
/** Cells that have no collision box: air and the veins that hang under a deep dark's ceiling. */
const OPEN = new Set(["air", "cave_air", "sculk_vein", "lava", "water"]);

/** A world of named cells (air elsewhere inside the box x, z -24..24, y -8..48; unloaded outside it), all in sight. */
function world(cells: Map<string, string>): DropView {
  return {
    block(x: number, y: number, z: number): ViewBlock | null {
      if (Math.abs(x) > 24 || Math.abs(z) > 24 || y < -8 || y > 48) return null;
      const name = cells.get(`${x},${y},${z}`) ?? "air";
      return { name, shapes: OPEN.has(name) ? [] : FULL };
    },
    seen: () => true
  };
}

const cellsOf = (view: DropView): FloorCell => (x, y, z) => {
  const b = view.block(x, y, z);
  return b ? { name: b.name, full: b.shapes.length > 0 } : null;
};

function fill(cells: Map<string, string>, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, name: string): void {
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) cells.set(`${x},${y},${z}`, name);
}

/**
 * mode8's C run in small: a hall's floor of deepslate at y 0, its air 29 high (y 1 to 29, veins hanging at 29 under the
 * ceiling), the ceiling's last layer at y 30, rock over it to y 40; a stair one block wide cut into the rock from (0, 35, -4)
 * down to the bot's cell (0, 31, 0), the step cells three high. The hall's air reaches 12 every way.
 */
function hall(): Map<string, string> {
  const cells = new Map<string, string>();
  fill(cells, -12, 12, 0, 0, -12, 12, "deepslate");
  fill(cells, -12, 12, -3, -1, -12, 12, "deepslate");
  fill(cells, -12, 12, 30, 40, -12, 12, "deepslate");
  fill(cells, -12, 12, 29, 29, -12, 12, "sculk_vein");
  for (let step = 0; step <= 4; step++) fill(cells, 0, 0, 31 + step, 33 + step, -step, -step, "air");
  return cells;
}

const FEET = { x: 0, y: 31, z: 0 };
const GOAL = { x: 0, y: 1, z: 0 };

test("down2: in a stair that comes out in a hall's ceiling the floor round the bot is no edge, and a hole made in it lands on the hall's floor", () => {
  const view = world(hall());
  assert.equal(findEdges(view, FEET).length, 0, "boatDown's edges: none (the floor whole round the bot)");
  const made = madeEdges(view, FEET, 30, { toward: GOAL });
  assert.ok(made.length > 0, "a boat edge to make");
  const best = made[0];
  assert.equal(best.landing.y, 1, `the ride comes to rest on the hall's floor: ${JSON.stringify(best.landing)}`);
  assert.ok(best.drop >= 29, `the whole drop: ${best.drop}`);
  assert.ok(best.hole.every((h) => h.y === 30), "the hole through the ceiling's one layer");
  assert.ok(best.room.every((r) => r.y === 31 || r.y === 32), "the room two high over the floor");
  assert.ok(best.room.length + best.hole.length <= 24, `a few cells dug: ${best.room.length + best.hole.length}`);
});

test("down2: how far the floor under the feet stands over ground", () => {
  const view = world(hall());
  assert.equal(dropUnderFloor(cellsOf(view), { x: 0.5, y: 31, z: 0.5 }, -64), 29, "the hall's 29 under the ceiling (a vein is no ground)");
  assert.equal(dropUnderFloor(cellsOf(view), { x: 0.5, y: 36, z: -4.5 }, -64), 0, "the stair's top step: rock under it");
  const wet = hall();
  wet.set("0,15,0", "water");
  assert.equal(dropUnderFloor(cellsOf(world(wet)), { x: 0.5, y: 31, z: 0.5 }, -64), null, "water under it: not this rule's");
  const hot = hall();
  hot.set("0,1,0", "lava");
  hot.set("0,0,0", "lava");
  hot.set("0,-1,0", "lava");
  assert.equal(dropUnderFloor(cellsOf(world(hot)), { x: 0.5, y: 31, z: 0.5 }, -64), null, "lava under it");
  assert.equal(dropUnderFloor(cellsOf(view), { x: 0.5, y: 1, z: 0.5 }, -64), 0, "the hall's floor: on the ground");
  assert.equal(dropUnderFloor(cellsOf(view), { x: 0.5, y: 20, z: 0.5 }, -64), null, "in the air: no floor");
  assert.equal(dropUnderFloor(cellsOf(view), { x: 30.5, y: 31, z: 0.5 }, -64), null, "not loaded");
});

/** A bot over `view`, in `dimension`, its feet at `at`. */
function botOver(view: DropView, dimension: string, at: { x: number; y: number; z: number }): Bot {
  return {
    entity: { position: new Vec3(at.x, at.y, at.z) },
    game: { dimension, minY: -64 },
    blockAt(p: Vec3) {
      const b = view.block(p.x, p.y, p.z);
      return b ? { name: b.name, boundingBox: b.shapes.length > 0 ? "block" : "empty" } : null;
    }
  } as unknown as Bot;
}

test("down2: goTo makes a boat edge in the Overworld only from a floor over a drop, for a goal below, with the knob on", () => {
  const view = world(hall());
  const ceiling = { x: 0.5, y: 31, z: 0.5 };
  assert.equal(madeEdgeFits(botOver(view, "minecraft:overworld", ceiling), GOAL), true, "on the hall's ceiling, the floor under it");
  assert.equal(madeEdgeFits(botOver(view, "minecraft:overworld", ceiling), { x: 20, y: 1, z: -20 }), true, "a goal far across: the walk goes on from the drop's foot");
  assert.equal(madeEdgeFits(botOver(view, "minecraft:overworld", ceiling), { x: 0, y: 28, z: 0 }), false, "less than BOAT_MIN_DROP down");
  assert.equal(madeEdgeFits(botOver(view, "minecraft:overworld", { x: 0.5, y: 36, z: -4.5 }), { x: 0, y: 20, z: -4 }), false, "the stair's top step: rock under the floor");
  assert.equal(madeEdgeFits(botOver(view, "minecraft:the_end", ceiling), GOAL), false, "not in the End");
  boatHoleKnobs.overworld = false;
  try {
    assert.equal(madeEdgeFits(botOver(view, "minecraft:overworld", ceiling), GOAL), false, "the knob off: the line");
  } finally {
    boatHoleKnobs.overworld = true;
  }
  boatHoleKnobs.made = false;
  try {
    assert.equal(madeEdgeFits(botOver(view, "minecraft:overworld", ceiling), GOAL), false, "18b's knob off: none anywhere");
  } finally {
    boatHoleKnobs.made = true;
  }
});

test("down2: in the Nether the made edge is 18b's, as before (the goal straight below; the floor under the feet not read)", () => {
  const view = world(hall());
  const ceiling = { x: 0.5, y: 31, z: 0.5 };
  assert.equal(madeEdgeFits(botOver(view, "minecraft:the_nether", ceiling), GOAL), true);
  assert.equal(madeEdgeFits(botOver(view, "minecraft:the_nether", ceiling), { x: 20, y: 1, z: -20 }), false, "not straight below");
  assert.equal(madeEdgeFits(botOver(view, "minecraft:the_nether", { x: 0.5, y: 2, z: 0.5 }), { x: 0, y: -1, z: 0 }), false, "less than BOAT_MIN_DROP down");
});

test("down2: a refusal remembered holds only for a call judged with the same lowest landing (the C run's goTo for y -47 after one for -40)", () => {
  const at = { x: -12192.5, y: -33, z: -4240.5 };
  const now = 1_000_000;
  const r: Refusal = { at, until: now + 60000, why: "no safe boat drop here: ... it would come down at y -48, under y -46", lowestY: -46 };
  assert.equal(refusalHolds(r, at, now + 26000, { lowestY: -46 }), true, "the same lowest: as before");
  assert.equal(refusalHolds(r, at, now + 26000, { lowestY: -53 }), false, "a goal 7 lower: judged anew");
  assert.equal(refusalHolds(r, at, now + 26000), true, "a caller that does not say: as before");
  assert.equal(refusalHolds(r, { x: at.x + 3, y: at.y, z: at.z }, now + 1000, { lowestY: -46 }), false, "more than 2 off");
  assert.equal(refusalHolds(r, at, now + 61000, { lowestY: -46 }), false, "after the minute");
  assert.equal(refusalHolds(undefined, at, now, { lowestY: -46 }), false);
  const none: Refusal = { at, until: now + 60000, why: "no edge", lowestY: undefined };
  assert.equal(refusalHolds(none, at, now, { lowestY: undefined }), true, "no lowest both times (no goal's height, the Overworld)");
  assert.equal(refusalHolds(none, at, now, { lowestY: -46 }), false);
  refusalKnobs.byLowest = false;
  try {
    assert.equal(refusalHolds(r, at, now + 26000, { lowestY: -53 }), true, "knob off: any refusal at the spot within the minute");
  } finally {
    refusalKnobs.byLowest = true;
  }
});
