// Round 21e2 (docs/phases/21e2.md, underwater.ts doorSupportKnobs): a door for air is never set on a door (z21d, snap-4cf14b9f,
// 55.3 min). The pure halves: the game's floor for a door (sturdyTop) on the blocks' own boxes, the door's spot at the run's
// place (the fixture 21e2-z21d-doors: the saved world, the door the run's reaction stood its own on at (-183, 29..30, -180)),
// and the seal's checks of 11q, which keep their own rule.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { readSite, siteLookup } from "./testing/siteFixture";
import { doorReach, doorReachLast, doorSpot, doorSupportKnobs, sealsFirst, sealSpot, sturdyTop } from "./underwater";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const registry = require("prismarine-registry")("1.21.11");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const BlockOf = require("prismarine-block")(registry) as { fromString(state: string, biome: number): Block };
/** A block of the game's data with its own boxes (the properties not named: as fromString picks them). */
const real = (state: string): Block => BlockOf.fromString(`minecraft:${state}`, 0);
const top = (state: string): boolean => sturdyTop(real(state) as unknown as { name: string; boundingBox: string; shapes?: number[][] });

/** Every state of a block, as the game has them. */
function statesOf(name: string): Block[] {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Block = require("prismarine-block")(registry) as { fromStateId(id: number, biome: number): Block };
  const b = registry.blocksByName[name];
  const out: Block[] = [];
  for (let id = b.minStateId; id <= b.maxStateId; id++) out.push(Block.fromStateId(id, 0));
  return out;
}

const SITE = siteLookup(readSite("21e2-z21d-doors"));
const blockAt = (p: Vec3): Block | null => SITE(p) as unknown as Block | null;
/** Where z21d's air reaction began (55.34 min, 8 of 20, 2 doors carried), and the door standing under it. */
const START = { x: -182.3, y: 31.6, z: -179.7 };
const OLD_DOOR = new Vec3(-183, 29, -180);

function withKnob<T>(sturdy: boolean, f: () => T): T {
  const before = doorSupportKnobs.sturdy;
  doorSupportKnobs.sturdy = sturdy;
  try {
    return f();
  } finally {
    doorSupportKnobs.sturdy = before;
  }
}

test("21e2: no half of a door, in any state, is a floor for a door (its box is a block's: the line took it for one)", () => {
  for (const name of ["jungle_door", "oak_door", "iron_door", "copper_door"]) {
    const states = statesOf(name);
    assert.ok(states.length >= 32, name);
    for (const b of states) {
      assert.equal(b.boundingBox, "block", `${name} ${JSON.stringify(b.getProperties())}: the line's floor`);
      assert.equal(sturdyTop(b as unknown as { name: string; boundingBox: string; shapes?: number[][] }), false, `${name} ${JSON.stringify(b.getProperties())}`);
    }
  }
});

test("21e2: the game's floor for a door: a full top (full blocks, a top slab, an upside-down stair, soul sand, mud); not a lower slab, a stair's lower half, a fence, a wall, a pane, bars, a carpet, a trapdoor below or open, a chest, leaves", () => {
  for (const s of ["stone", "dirt", "glass", "cobblestone", "granite", "magma_block", "oak_slab[type=top]", "oak_slab[type=double]", "oak_stairs[half=top,facing=north,shape=straight]", "oak_stairs[half=top,facing=east,shape=outer_left]", "oak_trapdoor[half=top,open=false]", "soul_sand", "mud"]) {
    assert.equal(top(s), true, s);
  }
  for (const s of ["oak_slab[type=bottom]", "oak_stairs[half=bottom,facing=north,shape=straight]", "oak_fence", "cobblestone_wall", "glass_pane", "iron_bars", "white_carpet", "oak_trapdoor[half=bottom,open=false]", "oak_trapdoor[half=top,open=true]", "chest", "oak_leaves", "dirt_path", "farmland", "honey_block", "lantern", "oak_fence_gate[open=true]", "water", "air", "glow_lichen"]) {
    assert.equal(top(s), false, s);
  }
  // A test's plain block (no boxes known) is a full cube, as breathing.ts blockInBox takes one.
  assert.equal(sturdyTop({ name: "stone", boundingBox: "block" }), true);
  assert.equal(sturdyTop(null), false);
});

test("21e2: z21d's place: the door the run's reaction stood its own on is there, open, its upper half's box a block's", () => {
  const lower = blockAt(OLD_DOOR);
  const upper = blockAt(OLD_DOOR.offset(0, 1, 0));
  assert.equal(lower?.name, "jungle_door");
  assert.equal(upper?.name, "jungle_door");
  assert.equal(upper?.getProperties().half, "upper");
  assert.equal(upper?.getProperties().open, true);
  assert.equal(upper?.boundingBox, "block");
  // The cell over it and the one over that are the cave's water: room for a door, as the run's reaction found.
  assert.equal(blockAt(OLD_DOOR.offset(0, 2, 0))?.name, "water");
  assert.equal(blockAt(OLD_DOOR.offset(0, 3, 0))?.name, "water");
});

test("21e2: z21d's door spot from where the reaction began: the line's is the bot's own cell over the door (as the run's), the fix's the cell beside on stone", () => {
  const at = (r: { cell: Vec3; own: boolean } | null): string => (r ? `(${r.cell.x}, ${r.cell.y}, ${r.cell.z})${r.own ? " own" : ""} on ${blockAt(r.cell.offset(0, -1, 0))?.name}` : "none");
  // The reaction's reach (airFromDoor, deep, doorFloorKnobs.far: at 8 of 20 with health 20) and 6i's.
  const far = doorReachLast(8, 20);
  for (const feet of [START, { ...START, y: 32.2 }, { x: -182.5, y: 31, z: -179.5 }]) {
    assert.equal(withKnob(false, () => at(doorSpot(blockAt, feet, far, far))), "(-183, 31, -180) own on jungle_door", `line from ${JSON.stringify(feet)}`);
    assert.equal(withKnob(false, () => at(doorSpot(blockAt, feet, doorReach(8)))), "(-183, 31, -180) own on jungle_door");
    assert.equal(withKnob(true, () => at(doorSpot(blockAt, feet, far, far))), "(-183, 31, -179) on stone", `fix from ${JSON.stringify(feet)}`);
    assert.equal(withKnob(true, () => at(doorSpot(blockAt, feet, doorReach(8)))), "(-183, 31, -179) on stone");
  }
  // Where no door stands under the bot both read the same: the run's earlier breaths at (-185, 32, -180) on dirt.
  const there = { x: -184.5, y: 32, z: -179.5 };
  assert.equal(withKnob(false, () => at(doorSpot(blockAt, there, far, far))), withKnob(true, () => at(doorSpot(blockAt, there, far, far))));
  assert.equal(withKnob(true, () => at(doorSpot(blockAt, there, far, far))), "(-185, 32, -180) own on dirt");
});

test("21e2: a door standing in water under the bot (a plain pool): the line's spot is over it, the fix's on the floor beside; with no other floor in reach, none", () => {
  const door = real("jungle_door[half=upper,facing=south,open=true,hinge=left]");
  const doorLow = real("jungle_door[half=lower,facing=south,open=true,hinge=left]");
  const water = real("water[level=0]");
  const stone = real("stone");
  // Water from y 1 to 10 over a stone floor at 0, a door standing at (0, 1..2, 0); `walls`: stone round the column (no floor beside).
  const pool = (walls: boolean) => (p: Vec3): Block | null => {
    if (p.y <= 0) return stone;
    if (p.x === 0 && p.z === 0 && p.y === 1) return doorLow;
    if (p.x === 0 && p.z === 0 && p.y === 2) return door;
    if (walls && (p.x !== 0 || p.z !== 0) && p.y <= 6) return stone;
    return p.y <= 10 ? water : null;
  };
  const feet = { x: 0.5, y: 3.4, z: 0.5 };
  assert.deepEqual(withKnob(false, () => doorSpot(pool(false), feet)), { cell: new Vec3(0, 3, 0), own: true });
  const fix = withKnob(true, () => doorSpot(pool(false), feet));
  assert.equal(fix?.own, false);
  assert.equal(fix?.cell.y, 1);
  assert.equal(pool(false)(fix!.cell.offset(0, -1, 0))?.name, "stone");
  // In a shaft of its own over the door: the line's spot over the door, the fix's none (the reaction's other ways then).
  assert.deepEqual(withKnob(false, () => doorSpot(pool(true), feet)), { cell: new Vec3(0, 3, 0), own: true });
  assert.equal(withKnob(true, () => doorSpot(pool(true), feet)), null);
});

test("21e2: the seal's checks (11q sealSpot, sealsFirst) keep their rule: the same with the knob off and on, a door's half a wall as before", () => {
  const stone = real("stone");
  const falling = real("water[level=8]");
  const door = real("jungle_door[half=upper,facing=east,open=false]");
  // A hole one wide: the feet at (0, 1, 0) on stone, the head at 2 walled by stone and a door's half on the east, falling water down it.
  const hole = (p: Vec3): Block | null => {
    if (p.y <= 0) return stone;
    if (p.x === 0 && p.z === 0) return falling;
    if (p.x === 1 && p.z === 0 && p.y === 2) return door;
    return stone;
  };
  const feet = { x: 0.5, y: 1, z: 0.5 };
  const eye = { x: 0.5, y: 2.62, z: 0.5 };
  const line = withKnob(false, () => [sealSpot(hole, eye), sealsFirst(hole, feet)]);
  const fix = withKnob(true, () => [sealSpot(hole, eye), sealsFirst(hole, feet)]);
  assert.deepEqual(fix, line);
  assert.ok(line[0], "a seal's spot over the head");
  assert.equal(line[1], true);
});
