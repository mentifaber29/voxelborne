// Round 26b (docs/phases/26b.md): in the Nether the shield carried takes the off hand back from whatever else is in it (z26d: the
// model's mc.equip("iron_sword", "off-hand") left the off hand without a shield for the last two minutes, three shields carried).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { readyShield, shieldBackWords, shieldTakesOffHand, watchShieldBreak } from "./shield";

test("26b: an empty off hand always takes the shield; in the Nether one that holds another item too; never over a shield", () => {
  assert.equal(shieldTakesOffHand(null, "overworld", true), true, "empty, the overworld (5r)");
  assert.equal(shieldTakesOffHand(null, "the_nether", false), true, "empty, the knob off: the line");
  assert.equal(shieldTakesOffHand("iron_sword", "the_nether", true), true, "z26d: the sword in the off hand in the Nether");
  assert.equal(shieldTakesOffHand("iron_sword", "minecraft:the_nether", true), true, "the dimension's id with its namespace");
  assert.equal(shieldTakesOffHand("torch", "the_nether", true), true, "anything else in the Nether");
  assert.equal(shieldTakesOffHand("iron_sword", "the_nether", false), false, "the knob off: the line leaves it");
  assert.equal(shieldTakesOffHand("iron_sword", "overworld", true), false, "the overworld: as before");
  assert.equal(shieldTakesOffHand("torch", "the_end", true), false, "the End: as before");
  assert.equal(shieldTakesOffHand("shield", "the_nether", true), false, "a shield there already");
});

test("26b: the words of a shield put back name the item and the rule, short", () => {
  const words = shieldBackWords("iron_sword");
  assert.equal(words, "the shield back in the off hand in place of the iron_sword (in the Nether the off hand keeps the shield)");
  assert.ok(words.length < 120);
});

/** A bot with an inventory (`offHand` in slot 45, `shields` shields from slot 10, the sword in the hotbar) whose equip swaps as mineflayer's. */
function fakeBot(offHand: string | null, shields: number, dimension: string) {
  const slots: Array<{ name: string; count: number; slot: number } | null> = new Array(46).fill(null);
  slots[45] = offHand ? { name: offHand, count: 1, slot: 45 } : null;
  for (let i = 0; i < shields; i++) slots[10 + i] = { name: "shield", count: 1, slot: 10 + i };
  slots[36] = { name: "cobbled_deepslate", count: 26, slot: 36 };
  const inventory = Object.assign(new EventEmitter(), { slots, items: () => slots.slice(9, 45).filter((s): s is NonNullable<typeof s> => s !== null) });
  const calls: string[] = [];
  const bot = {
    entity: { id: 7 },
    health: 20,
    game: { dimension },
    _client: new EventEmitter(),
    inventory,
    async equip(item: { slot: number; name: string; count: number }, where: string) {
      calls.push(`equip ${item.name} ${item.slot} ${where}`);
      // mineflayer's moveSlotItem: the item into the off hand, what was there into the item's slot.
      const was = slots[45];
      slots[45] = { ...item, slot: 45 };
      slots[item.slot] = was ? { ...was, slot: item.slot } : null;
    }
  };
  return { bot: bot as unknown as Bot, calls, slots };
}

test("26b: z26d's off hand in the Nether: the shield back, the sword in the shield's slot (found for the fight's main hand), said once", async () => {
  const f = fakeBot("iron_sword", 3, "the_nether");
  const said: string[] = [];
  const stop = watchShieldBreak(f.bot, (text) => said.push(text));
  try {
    assert.equal(await readyShield(f.bot), true);
    assert.deepEqual(f.calls, ["equip shield 10 off-hand"]);
    assert.equal(f.slots[45]?.name, "shield");
    assert.equal(f.slots[10]?.name, "iron_sword", "the sword where the shield was: in the inventory, where the fight looks for its weapon");
    assert.deepEqual(said, [shieldBackWords("iron_sword")]);
    // On again: nothing to do, nothing said.
    assert.equal(await readyShield(f.bot), true);
    assert.equal(f.calls.length, 1);
    assert.equal(said.length, 1);
  } finally {
    stop();
  }
});

test("26b: an empty off hand takes the shield as before, with no words (5r's own)", async () => {
  const f = fakeBot(null, 1, "the_nether");
  const said: string[] = [];
  const stop = watchShieldBreak(f.bot, (text) => said.push(text));
  try {
    assert.equal(await readyShield(f.bot), true);
    assert.deepEqual(f.calls, ["equip shield 10 off-hand"]);
    assert.deepEqual(said, []);
  } finally {
    stop();
  }
});

test("26b: outside the Nether, or with the knob off there, an off hand that holds another item is left (the line)", async () => {
  const over = fakeBot("iron_sword", 3, "overworld");
  assert.equal(await readyShield(over.bot), false);
  assert.deepEqual(over.calls, []);
  assert.equal(over.slots[45]?.name, "iron_sword");
  const { shieldBackKnobs } = await import("./shield");
  const was = shieldBackKnobs.nether;
  shieldBackKnobs.nether = false;
  try {
    const line = fakeBot("iron_sword", 3, "the_nether");
    assert.equal(await readyShield(line.bot), false);
    assert.deepEqual(line.calls, []);
  } finally {
    shieldBackKnobs.nether = was;
  }
});

test("26b: no shield carried: nothing taken from the off hand, in the Nether too", async () => {
  const f = fakeBot("iron_sword", 0, "the_nether");
  assert.equal(await readyShield(f.bot), false);
  assert.deepEqual(f.calls, []);
});
