// spoil1 (supply.ts setStore, SupplyResult.noRoom; docs/phases/spoil1.md): Toby's market hall of 2026-12-15 (BUILD_SUPPLY=given,
// 3 free slots, the inventory full of dug dirt, sand, leaf litter and gravel, no chest near). What the command would have given
// and had no room for is said as no room, not as "No chest near held"; a store that cannot be set is tried again only later.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { Supply, supplyKnobs } from "./supply";

function fullBot(): object {
  const items = [
    ...Array.from({ length: 12 }, () => ({ name: "dirt", count: 64 })),
    ...Array.from({ length: 7 }, () => ({ name: "sand", count: 64 })),
    ...Array.from({ length: 4 }, () => ({ name: "leaf_litter", count: 64 })),
    { name: "gravel", count: 28 },
    { name: "stone_pickaxe", count: 1 }
  ];
  return {
    entity: { position: new Vec3(299, 71, 48) },
    registry: { blocksByName: { chest: { id: 1 }, barrel: { id: 2 } }, itemsByName: {} },
    findBlocks: () => [],
    inventory: { items: () => items, emptySlotCount: () => 3 },
    blockAt: () => null
  };
}

test("spoil1 given by command and no room for it: said as no room, not as a chest that held none; the store tried once, not at every call", async () => {
  const bot = fullBot();
  const events: Array<Record<string, unknown>> = [];
  const gave: string[] = [];
  // The command answers and nothing comes (the inventory has no room): neither the chest nor the blocks.
  const supply = new Supply(bot as never, { log: (e) => events.push(e), give: async (item, n) => void gave.push(`${item} ${n}`) });
  const ctx = { bot, signal: new AbortController().signal } as never;
  const r = await supply.ensure(ctx, { oak_stairs: 173, cobblestone: 128 }, []);
  assert.deepEqual(r.noRoom, { oak_stairs: 173, cobblestone: 128 });
  assert.deepEqual(r.lacking, {}, "nothing lacks: the command gives anything");
  assert.deepEqual(gave, ["chest 1"], "a chest for the spoils asked for, the blocks not (no slot beyond the drops' 3)");
  assert.ok(events.some((e) => e.type === "supply_store_none" && /did not come/.test(String(e.why))), JSON.stringify(events));
  await supply.ensure(ctx, { oak_stairs: 173 }, []);
  assert.deepEqual(gave, ["chest 1"], "no second try at once");
});

test("spoil1 the knob off: the line before (no store, no chest asked for, the rest as lacking)", async () => {
  supplyKnobs.setStore = false;
  try {
    const bot = fullBot();
    const gave: string[] = [];
    const supply = new Supply(bot as never, { give: async (item, n) => void gave.push(`${item} ${n}`) });
    const r = await supply.ensure({ bot, signal: new AbortController().signal } as never, { oak_stairs: 173 }, []);
    assert.deepEqual(r.noRoom, {});
    assert.deepEqual(r.lacking, { oak_stairs: 173 });
    assert.deepEqual(gave, []);
  } finally {
    supplyKnobs.setStore = true;
  }
});
