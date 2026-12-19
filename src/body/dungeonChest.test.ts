// Round 10d: a chest in a spawner room out of full gear (dungeonChest.ts, z10d-s3). The owner, 2026-11-25: no hard lock;
// the body blocks the chest only when hostile mobs are there (seen or heard); otherwise the bot may go in, light it up,
// or loot quickly. Pure: the room read (a spawner near, or a dungeon's mossy floor below ground) and the refusal.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { CaveGear } from "./caves";
import { MOSSY_FLOOR, dungeonChestRefusal, spawnerRoom, type RoomFacts } from "./dungeonChest";

const bare: CaveGear = { points: 0, full: false, make: [{ item: "shield", iron: 1, carried: false }, { item: "iron_chestplate", iron: 8, carried: false }, { item: "iron_boots", iron: 4, carried: false }, { item: "iron_leggings", iron: 7, carried: false }] } as CaveGear;
const full: CaveGear = { points: 18, full: true, make: [] };
/** z10d-s3's chest (1795, 13, -14903): its spawner broken, the room's floor mossy (13 within 4 at y 12 in the region copy). */
const z10d = (over: Partial<RoomFacts> = {}): RoomFacts => ({
  chest: { x: 1795, y: 13, z: -14903 },
  spawner: null,
  mossy: 13,
  mobs: [
    { name: "zombie", distance: 5.4, heard: false },
    { name: "drowned", distance: 7.1, heard: false },
    { name: "zombie", distance: 7.6, heard: false }
  ],
  gear: bare,
  ...over
});

test("the room: a spawner near, or a dungeon's mossy floor below ground (its spawner gone); a chest elsewhere is none", () => {
  assert.match(spawnerRoom({ chest: { x: 0, y: 13, z: 0 }, spawner: { x: 0, y: 13, z: 3 }, mossy: 0 }) ?? "", /a spawner at \(0, 13, 3\)/);
  assert.match(spawnerRoom({ chest: { x: 0, y: 13, z: 0 }, spawner: null, mossy: MOSSY_FLOOR }) ?? "", /mossy cobblestone, its spawner gone/);
  assert.equal(spawnerRoom({ chest: { x: 0, y: 13, z: 0 }, spawner: null, mossy: MOSSY_FLOOR - 1 }), null, "a few mossy blocks are no dungeon");
  assert.equal(spawnerRoom({ chest: { x: 0, y: 70, z: 0 }, spawner: null, mossy: 20 }), null, "a mossy floor at the surface (a jungle temple's) is none");
});

test("z10d-s3: out of full gear, mobs at the room: refused, the mobs named, the careful way said", () => {
  const why = dungeonChestRefusal(z10d()) ?? "";
  assert.match(why, /^the chest at \(1795, 13, -14903\) is in a spawner room \(a dungeon's floor of mossy cobblestone, its spawner gone\) with hostiles there \(2 zombies in sight 5 from it, 1 drowned in sight 7 from it\)/);
  assert.match(why, /out of full gear \(0 of 18 points/);
  assert.match(why, /Without gear be careful there: wait till they are gone or dealt with from where you are, then go in, light the room up or loot quickly and leave$/);
});

test("no hard lock: no mob there, or in full gear, or no spawner room: the chest opens", () => {
  assert.equal(dungeonChestRefusal(z10d({ mobs: [] })), null, "no mob: may go in and loot quickly");
  assert.equal(dungeonChestRefusal(z10d({ gear: full })), null, "full gear");
  assert.equal(dungeonChestRefusal(z10d({ mossy: 0 })), null, "a chest in no spawner room");
});

test("a spawner standing in the room and a mob only heard there: refused, the mob said heard", () => {
  const why = dungeonChestRefusal(z10d({ spawner: { x: 1795, y: 13, z: -14906 }, mobs: [{ name: "skeleton", distance: 4, heard: true }] })) ?? "";
  assert.match(why, /a spawner at \(1795, 13, -14906\)\) with hostiles there \(skeletons heard 4 from it\)/);
  // The fix's server test said "2 drowneds": drowned is its own plural. Heard ones are said by kind (a mob's sounds are
  // many: spawnerBare8g's room said "16 skeletons" for its sounds).
  const two = dungeonChestRefusal(z10d({ mobs: [{ name: "drowned", distance: 7.5, heard: false }, { name: "drowned", distance: 8, heard: false }, { name: "witch", distance: 6, heard: true }] })) ?? "";
  assert.match(two, /\(2 drowned in sight 8 from it, witches heard 6 from it\)/);
});
