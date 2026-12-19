// fuel1 (docs/phases/fuel1.md): the cook reflex beside a program's smelt reads the inventory without the smelt's fuel and
// input (smeltKeep.ts), and a smelt short of them as the furnace is filled is refused in words.
import assert from "node:assert/strict";
import { test } from "node:test";
import { smeltShort, smeltUses, withoutKept } from "./smeltKeep";

test("fuel1: what a smelt uses, its input and its fuel; the input that is its own fuel counted once for each (19i)", () => {
  assert.deepEqual(smeltUses({ name: "raw_iron", count: 3 }, { name: "coal", count: 1 }), { raw_iron: 3, coal: 1 });
  assert.deepEqual(smeltUses({ name: "oak_log", count: 2 }, { name: "oak_log", count: 2 }), { oak_log: 4 });
  assert.deepEqual(smeltUses({ name: "sand", count: 4 }, null), { sand: 4 });
});

test("fuel1: stone1b's run 3: the 1 coal of the smelt is not the cook reflex's; the wood beyond it still is", () => {
  const carried = { raw_iron: 3, coal: 1, porkchop: 8, birch_log: 6, cobblestone: 20 };
  const seen = withoutKept(carried, smeltUses({ name: "raw_iron", count: 3 }, { name: "coal", count: 1 }));
  assert.deepEqual(seen, { porkchop: 8, birch_log: 6, cobblestone: 20 });
  assert.deepEqual(withoutKept(carried, null), carried, "no smelt running: all of it");
  assert.deepEqual(withoutKept({ coal: 5 }, { coal: 2, sand: 3 }), { coal: 3 }, "what is not carried stays out");
});

test("fuel1: a smelt short of its fuel or input as the furnace is filled: the words; all there: null", () => {
  assert.equal(smeltShort({ raw_iron: 3, coal: 1 }, { name: "raw_iron", count: 3 }, { name: "coal", count: 1 }, true), null);
  assert.deepEqual(smeltShort({ raw_iron: 3 }, { name: "raw_iron", count: 3 }, { name: "coal", count: 1 }, true), {
    item: "coal",
    words: "the fuel named for it is gone as the furnace was filled: need 1 coal, have 0; nothing put in (the events say what took it)"
  });
  assert.match(smeltShort({ raw_iron: 3, oak_planks: 1 }, { name: "raw_iron", count: 3 }, { name: "oak_planks", count: 2 }, false)?.words ?? "", /^the fuel chosen for it is gone/);
  assert.deepEqual(smeltShort({ raw_iron: 1, coal: 1 }, { name: "raw_iron", count: 3 }, { name: "coal", count: 1 }, false), {
    item: "raw_iron",
    words: "raw_iron gone as the furnace was filled: need 3 to smelt, have 1"
  });
  // The input its own fuel: 2 logs smelted and 2 burnt need 4.
  assert.equal(smeltShort({ oak_log: 4 }, { name: "oak_log", count: 2 }, { name: "oak_log", count: 2 }, false), null);
  assert.match(smeltShort({ oak_log: 3 }, { name: "oak_log", count: 2 }, { name: "oak_log", count: 2 }, false)?.words ?? "", /need 2 oak_log, have 1/);
});
