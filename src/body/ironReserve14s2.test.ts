// Round 14s2 (docs/phases/14s2.md): the owner's iron reserve "taken along at the first mining" (ironBudget.ts ironWantFloor,
// ironReserveKnobs.mine; off: the line). mc.stripMine with iron wanted goes on till the kit's iron still to make, the 12x
// sword's 2 and IRON_RESERVE (8) are carried as raw iron, less the ingots carried. On z14j-s1's inventories (line a1f6ae18,
// server 1): its first strip mine from 18.4 min, its calls of 20, 16, 16 and 8 iron.
import assert from "node:assert/strict";
import { test } from "node:test";
import { stillShort } from "./caves";
import { IRON_RESERVE_LINE as IRON_RESERVE, iron1Knobs, ironReserveKnobs, ironWantFloor } from "./ironBudget";
import { withIronFloor } from "./stripMine";

// 16b: pinned on the line's 8 (IRON_RESERVE_LINE, ironReserveKnobs.sword off), the reserve this round's case was measured with;
// the 10 (the owner's word of 2026-12-01: 2 more for a new sword) is ironReserve16b.test.ts's.
ironReserveKnobs.sword = false;
// iron1: pinned without the first mining's 4 more (iron1Knobs.more off); the 4 are iron1.test.ts's.
iron1Knobs.more = false;

function withKnobs<T>(mine: boolean, reserve: boolean, run: () => T): T {
  const was = { ...ironReserveKnobs };
  ironReserveKnobs.mine = mine;
  ironReserveKnobs.reserve = reserve;
  try {
    return run();
  } finally {
    Object.assign(ironReserveKnobs, was);
  }
}

/** z14j-s1 at 18.4 min, its first mc.stripMine (the trace's state, worn counted): no iron of any kind, no shield. */
const FIRST: Record<string, number> = { leather_chestplate: 1, stone_pickaxe: 4, stone_sword: 1, wooden_pickaxe: 1, wooden_sword: 1, flint: 1, crafting_table: 2, oak_log: 6, oak_planks: 4, cobblestone: 132 };

test("14s2 the knobs' defaults: the reserve 8, mined at the first mining", () => {
  assert.equal(IRON_RESERVE, 8);
  assert.equal(ironReserveKnobs.mine, true);
  assert.equal(ironReserveKnobs.reserve, true);
});

test("14s2 z14j-s1's first strip mine (18.4 min): the kit's 34, the sword's 2 and the reserve's 8: 44 raw iron, not the 20 asked; the line as asked", () => {
  // The kit (betterSword.ts kitNeeds): helmet 5, chestplate 8, leggings 7, boots 4, 3 shields, a bucket 3, a flint and steel 1, the iron pickaxe 3.
  assert.equal(withKnobs(true, true, () => ironWantFloor(FIRST)), 44);
  assert.deepEqual(withKnobs(true, true, () => withIronFloor({ iron: 20 }, FIRST)), { iron: 44 });
  assert.deepEqual(withKnobs(false, true, () => withIronFloor({ iron: 20 }, FIRST)), { iron: 20 }, "the line");
  assert.deepEqual(withKnobs(true, false, () => withIronFloor({ iron: 20 }, FIRST)), { iron: 20 }, "no reserve, nothing mined for it");
  // Asked more than the floor: as asked. Nothing of iron asked (lava, coal): as asked.
  assert.deepEqual(withKnobs(true, true, () => withIronFloor({ iron: 64 }, FIRST)), { iron: 64 });
  assert.deepEqual(withKnobs(true, true, () => withIronFloor({ lava: true }, FIRST)), { lava: true });
  assert.deepEqual(withKnobs(true, true, () => withIronFloor({ coal: 8 }, FIRST)), { coal: 8 });
});

test("14s2 z14j-s1 at 33.9 min with 24 raw iron, its call of 8 (it came back at once on the line): still short of the floor", () => {
  const at = { ...FIRST, raw_iron: 24, stone_pickaxe: 4, wooden_pickaxe: 0, wooden_sword: 0 };
  withKnobs(true, true, () => {
    const want = withIronFloor({ iron: 8 }, at);
    assert.deepEqual(want, { iron: 44 });
    assert.deepEqual(stillShort(want, at, false), ["iron 24 of 44"]);
  });
  assert.deepEqual(withKnobs(false, true, () => stillShort(withIronFloor({ iron: 8 }, at), at, false)), [], "the line: done at once");
});

test("14s2 z14j-s1 at 39.0 min (38 raw iron, 5 ingots, the iron pickaxe and a shield made of 4): the floor met, as its own mining met it", () => {
  const at = { ...FIRST, raw_iron: 38, iron_ingot: 5, iron_pickaxe: 1, shield: 1, stone_pickaxe: 0, wooden_pickaxe: 0, wooden_sword: 0 };
  withKnobs(true, true, () => {
    // The kit: the armour 24, 2 shields more, a bucket 3, a flint and steel 1: 30; the sword 2; the reserve 8; less 5 ingots.
    assert.equal(ironWantFloor(at), 35);
    assert.deepEqual(stillShort(withIronFloor({ iron: 16 }, at), at, false), []);
  });
});

test("14s2 the kit and the reserve in hand: nothing more; the reserve spent: mined again; a sword of iron counts", () => {
  const kit = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, shield: 3, water_bucket: 1, flint_and_steel: 1, iron_pickaxe: 1, iron_sword: 1 };
  withKnobs(true, true, () => {
    assert.equal(ironWantFloor({ ...kit, iron_ingot: 8 }), 0);
    assert.deepEqual(withIronFloor({ iron: 20 }, { ...kit, iron_ingot: 8 }), { iron: 20 }, "as asked");
    assert.equal(ironWantFloor({ ...kit, iron_ingot: 5 }), 3, "a pickaxe made of it: 3 to mine again");
    assert.equal(ironWantFloor({ ...kit, iron_sword: 0, stone_sword: 1 }), 10, "no sword of iron: its 2 and the reserve");
    assert.equal(ironWantFloor({ ...kit, iron_ingot: 12 }), 0);
  });
});
