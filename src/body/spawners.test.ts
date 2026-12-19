import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ABOUT_SPAWNER,
  AT_HAND_MOST,
  EMITS,
  blockLightOf,
  lightPasses,
  PUT_OUT_UNSEEN,
  SPAWNER_REACH,
  cellsOutsideSpawners,
  inReach,
  judgePutOut,
  meansOf,
  offSpawner,
  pickTorchSpot,
  putOutKind,
  spawnCells,
  spawnDataId,
  spawnerAt,
  spawnerText,
  torchLight,
  type Spawner
} from "./spawners";

// z2e-s8's dungeon (8g): the spawner at (17510, 54, 408), the chest 3 south, the death at (17509, 54, 412), the furnace
// over it at the surface (17509, 63, 419), the iron ore 8 east.
const Z2E: Spawner = { x: 17510, y: 54, z: 408, kind: "skeleton", since: 0 };

test("the reach: within 16 of the spawner's middle at its room's level; the furnace over the dungeon is not in it", () => {
  assert.ok(inReach(Z2E, { x: 17509.5, y: 54, z: 411.5 }), "the death's cell");
  assert.ok(inReach(Z2E, { x: 17518.5, y: 54, z: 406.5 }), "the iron ore 8 east");
  assert.ok(!inReach(Z2E, { x: 17509.5, y: 63, z: 419.5 }), "the furnace 9 above, at the surface");
  assert.ok(!inReach(Z2E, { x: 17530.5, y: 54, z: 408.5 }), "20 east");
  assert.ok(Math.abs(offSpawner(Z2E, { x: 17510.5, y: 54.5, z: 424.5 }) - 16) < 1e-9);
  assert.equal(spawnerAt([Z2E], { x: 17512, y: 54, z: 407 }), Z2E);
  assert.equal(spawnerAt([Z2E], { x: 17512, y: 70, z: 407 }), null);
});

test("what is put out: a dungeon's and a mineshaft's kinds, one of no known kind; never a blaze spawner", () => {
  for (const kind of ["zombie", "skeleton", "spider", "cave_spider", null]) assert.ok(putOutKind(kind), String(kind));
  assert.ok(!putOutKind("blaze"));
  assert.ok(!putOutKind("pig"));
});

test("the means: any pickaxe mines it; without one torches, carried or made from coal and sticks (or planks); else none", () => {
  assert.equal(meansOf({ stone_pickaxe: 2, stone_sword: 1 }), "mine");
  assert.equal(meansOf({ wooden_pickaxe: 1, torch: 30 }), "mine");
  assert.equal(meansOf({ torch: 8 }), "torches");
  assert.equal(meansOf({ coal: 2, stick: 1 }), "torches");
  assert.equal(meansOf({ charcoal: 1, oak_planks: 2 }), "torches");
  assert.equal(meansOf({ coal: 3 }), null);
  assert.equal(meansOf({ stone_sword: 1, cobblestone: 64 }), null);
});

test("when it is put out: near (in its reach), in sight or within 6, a means, at most one mob at hand; not kept, lit, a blaze's, or quiet after a try", () => {
  const base = { spawner: Z2E, distance: 4, seen: true, kept: false, means: "mine" as const, atHand: 0, now: 1000, quietUntil: 0 };
  assert.match(judgePutOut(base) ?? "", /a skeleton spawner at \(17510, 54, 408\) 4 off: put out of action \(mined with the pickaxe\), not fought beside/);
  assert.match(judgePutOut({ ...base, means: "torches" }) ?? "", /its room lit with torches/);
  assert.ok(judgePutOut({ ...base, atHand: AT_HAND_MOST }), "one at hand: still");
  assert.equal(judgePutOut({ ...base, atHand: AT_HAND_MOST + 1 }), null, "two at hand: the reflexes first");
  assert.equal(judgePutOut({ ...base, distance: SPAWNER_REACH + 0.5 }), null, "out of its reach");
  assert.equal(judgePutOut({ ...base, distance: 10, seen: false }), null, "not in sight, 10 off");
  assert.ok(judgePutOut({ ...base, distance: PUT_OUT_UNSEEN - 0.5, seen: false }), "not in sight but at hand");
  assert.equal(judgePutOut({ ...base, kept: true }), null);
  assert.equal(judgePutOut({ ...base, spawner: { ...Z2E, lit: true } }), null);
  assert.equal(judgePutOut({ ...base, spawner: { ...Z2E, kind: "blaze" } }), null);
  assert.equal(judgePutOut({ ...base, means: null }), null);
  assert.equal(judgePutOut({ ...base, quietUntil: 2000 }), null);
  assert.equal(judgePutOut({ ...base, spawner: null }), null);
});

// z4c-s3's zombie dungeon (8p): the spawner at (-67, -41, 756); the bot in the east wall's gap at (-63.3, -38, 757.5),
// its eyes 4.55 from the spawner (the dig's reach 4.5), five zombies about it (0.5 to 3.4 from its middle), none at hand.
const Z4C: Spawner = { x: -67, y: -41, z: 756, kind: "zombie", since: 0 };

test("8p: not walked to through those about it: a walk needed and more than one of the plain kinds about it; else as before", () => {
  const base = { spawner: Z4C, distance: 4.2, seen: true, kept: false, means: "mine" as const, atHand: 0, now: 1000, quietUntil: 0 };
  assert.equal(judgePutOut({ ...base, walk: true, crowdAbout: 5 }), null, "z4c-s3: five zombies about it, out of the dig's reach");
  assert.equal(judgePutOut({ ...base, walk: true, crowdAbout: 3 }), null, "three (one armed in the round's runs: 4 of 12 walks cost 10.9 to 16.6)");
  assert.equal(judgePutOut({ ...base, walk: true, crowdAbout: AT_HAND_MOST + 1 }), null, "two");
  assert.ok(judgePutOut({ ...base, walk: true, crowdAbout: AT_HAND_MOST }), "one: walked to and mined (8g's way)");
  assert.ok(judgePutOut({ ...base, walk: false, crowdAbout: 5 }), "in the dig's reach from where it stands: mined, whatever is about");
  assert.ok(judgePutOut({ ...base, crowdAbout: 5 }), "no walk said (fleeGroup's no-way branch): as 8g");
  assert.ok(judgePutOut({ ...base, walk: true }), "a walk with nothing about: as 8g");
  assert.equal(ABOUT_SPAWNER, 5);
});

test("the spawn cells: within 4 across, its level and one above and below, empty, two high for a skeleton, one for a spider", () => {
  // A dungeon room 7 by 7 inside (x, z -3..3), 4 high (y 0..3), cobblestone round it and a mossy floor at -1; the spawner at 0.
  const s = { x: 0, y: 0, z: 0 };
  const lookup = (p: { x: number; y: number; z: number }) => {
    if (p.x === 0 && p.y === 0 && p.z === 0) return { name: "spawner", boundingBox: "block" };
    const inside = Math.abs(p.x) <= 3 && Math.abs(p.z) <= 3 && p.y >= 0 && p.y <= 3;
    return inside ? { name: "cave_air", boundingBox: "empty" } : { name: "cobblestone", boundingBox: "block" };
  };
  const cells = spawnCells(lookup, s, "skeleton");
  // 49 cells a level less the spawner's at its level, two levels (y 0 and 1; -1 is the floor).
  assert.equal(cells.length, 48 + 49);
  assert.ok(cells.every((c) => c.y >= 0 && c.y <= 1 && Math.abs(c.x) <= 3 && Math.abs(c.z) <= 3));
  // A ceiling at 2: a skeleton fits on the floor level only, a spider at both.
  const low = (p: { x: number; y: number; z: number }) => (p.y >= 2 ? { name: "stone", boundingBox: "block" } : lookup(p));
  assert.equal(spawnCells(low, s, "skeleton").length, 48);
  assert.equal(spawnCells(low, s, "spider").length, 48 + 49);
  // Water is no cell.
  const wet = (p: { x: number; y: number; z: number }) => (p.y === 0 && p.x === 1 && p.z === 1 ? { name: "water", boundingBox: "empty" } : lookup(p));
  assert.ok(!spawnCells(wet, s, "skeleton").some((c) => c.x === 1 && c.z === 1 && c.y === 0));
});

test("the torches: 14 at the torch, one less a block; each next one where it lights the most dark cells; none when none would help", () => {
  assert.equal(torchLight({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }), 14);
  assert.equal(torchLight({ x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 0 }), 12);
  assert.equal(torchLight({ x: 0, y: 0, z: 0 }, { x: 2, y: 1, z: 0 }), 11);
  const dark = [{ x: 3, y: 0, z: 3 }, { x: 2, y: 0, z: 3 }, { x: 3, y: 0, z: 2 }, { x: -3, y: 0, z: -3 }];
  const spots = [{ x: 0, y: 0, z: 0 }, { x: 3, y: 0, z: 3 }, { x: -3, y: 0, z: -3 }];
  assert.deepEqual(pickTorchSpot(spots, dark, { x: 0, y: 0, z: 0 }), { x: 3, y: 0, z: 3 });
  assert.equal(pickTorchSpot([{ x: 0, y: 0, z: 0 }], [{ x: 3, y: 0, z: 3 }], { x: 0, y: 0, z: 0 }), null);
  // A greedy cover of a 7 by 7 room's two spawn levels from its floor and the spawner's top takes a bounded number.
  const room: Array<{ x: number; y: number; z: number }> = [];
  for (let y = 0; y <= 1; y++) for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) if (!(x === 0 && z === 0 && y === 0)) room.push({ x, y, z });
  const floor = room.filter((c) => c.y === 0).concat([{ x: 0, y: 1, z: 0 }]);
  let left = room.slice();
  let torches = 0;
  for (; left.length > 0 && torches < 30; torches++) {
    const spot = pickTorchSpot(floor, left, { x: 0, y: 0, z: 0 });
    assert.ok(spot, `a spot with ${left.length} dark`);
    left = left.filter((c) => torchLight(spot!, c) <= 11);
  }
  assert.equal(left.length, 0);
  assert.ok(torches <= 20, `${torches} torches`);
});

test("the flights' refuges: outside the reach of a spawner that spawns; from inside, 4 further from it; all when none", () => {
  const cells = [
    { x: 17509, y: 54, z: 411 },
    { x: 17516, y: 54, z: 406 },
    { x: 17530, y: 54, z: 408 },
    { x: 17509, y: 63, z: 419 }
  ];
  assert.deepEqual(cellsOutsideSpawners([Z2E], cells, { x: 17540, y: 54, z: 408 }), [cells[2], cells[3]]);
  // From the death's cell (3.2 off): the one east (6.6 off, 3.4 further) is not enough; the far ones are.
  assert.deepEqual(cellsOutsideSpawners([Z2E], cells, { x: 17509.5, y: 54, z: 411.5 }), [cells[2], cells[3]]);
  assert.deepEqual(cellsOutsideSpawners([Z2E], cells.slice(0, 2), { x: 17509.5, y: 54, z: 411.5 }), cells.slice(0, 2));
  assert.deepEqual(cellsOutsideSpawners([], cells, { x: 0, y: 0, z: 0 }), cells);
});

test("the spawner's mob from its block entity's NBT, simplified or not", () => {
  assert.equal(spawnDataId({ SpawnData: { entity: { id: "minecraft:skeleton" } } }), "minecraft:skeleton");
  assert.equal(spawnDataId({ type: "compound", value: { SpawnData: { type: "compound", value: { entity: { type: "compound", value: { id: { type: "string", value: "minecraft:zombie" } } } } } } }), "minecraft:zombie");
  assert.equal(spawnDataId({}), null);
  assert.equal(spawnDataId(undefined), null);
});

test("the words: what it does, what ends it, broken or lit up and not fought beside, how to keep it; a kept one and a blaze's left be", () => {
  const told = spawnerText(Z2E, 9.4, false);
  assert.match(told, /^a skeleton spawner at \(17510, 54, 408\) \(9 blocks off\): while a player is within 16 blocks of it, it spawns up to 4 skeletons every 10 to 40 s/);
  assert.match(told, /A block on it does not stop it/);
  assert.match(told, /mines it with a pickaxe \(under 2 s with a stone one; it drops nothing\), or without one lights the room with torches/);
  assert.match(told, /not fought beside/);
  assert.match(told, /mc\.keepSpawner\(\{x: 17510, y: 54, z: 408\}\)/);
  assert.match(spawnerText(Z2E, 9, true), /kept \(mc\.keepSpawner\): the body leaves it be$/);
  assert.match(spawnerText({ ...Z2E, kind: "blaze" }, 9, false), /the body leaves it be$/);
});

test("the block light as the client works it out: a torch 14 at its cell, one less a block, not through a full block; the brightest of two", () => {
  const wall = (p: { x: number; y: number; z: number }) => !(p.x === 2 && p.y === 0);
  const cells = [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 1, y: 1, z: 0 }, { x: 3, y: 0, z: 0 }, { x: 0, y: 0, z: 5 }];
  const light = blockLightOf(wall, [{ x: 0, y: 0, z: 0, level: 14 }], cells);
  assert.equal(light.get("0,0,0"), 14);
  assert.equal(light.get("1,0,0"), 13);
  assert.equal(light.get("1,1,0"), 12);
  // Round the wall at x 2 (y 0): over it, 3 steps more than straight.
  assert.equal(light.get("3,0,0"), 9);
  assert.equal(light.get("0,0,5"), 9);
  const two = blockLightOf(() => true, [{ x: 0, y: 0, z: 0, level: 14 }, { x: 0, y: 0, z: 6, level: 14 }], cells);
  assert.equal(two.get("0,0,5"), 13);
  assert.ok(lightPasses({ name: "cave_air", boundingBox: "empty" }));
  assert.ok(lightPasses({ name: "spawner", boundingBox: "block" }));
  assert.ok(lightPasses({ name: "chest", boundingBox: "block" }));
  assert.ok(!lightPasses({ name: "cobblestone", boundingBox: "block" }));
  assert.ok(!lightPasses(null));
  assert.equal(EMITS.torch, 14);
});

test("8o: a silverfish spawner (the stronghold portal room's) is put out too, mined only: torches do not stop silverfish", () => {
  const portal: Spawner = { x: 1240, y: 30, z: -820, kind: "silverfish", since: 0 };
  assert.ok(putOutKind("silverfish"));
  const base = { spawner: portal, distance: 6, seen: true, kept: false, means: "mine" as const, atHand: 0, now: 1000, quietUntil: 0 };
  assert.match(judgePutOut(base) ?? "", /a silverfish spawner at \(1240, 30, -820\) 6 off: put out of action \(mined with the pickaxe\)/);
  assert.equal(judgePutOut({ ...base, means: "torches" }), null, "torches: they spawn at any light");
  assert.equal(judgePutOut({ ...base, atHand: AT_HAND_MOST + 1 }), null, "two at hand: the reflexes first, as any spawner");
  assert.equal(judgePutOut({ ...base, kept: true }), null);
  assert.match(spawnerText(portal, 6, false), /mines it with a pickaxe .*torches do not stop silverfish, they spawn at any light/);
  // The dungeon kinds and the blaze's as before.
  assert.match(judgePutOut({ ...base, spawner: Z2E, means: "torches" }) ?? "", /its room lit with torches/);
  assert.equal(judgePutOut({ ...base, spawner: { ...portal, kind: "blaze" } }), null);
});
