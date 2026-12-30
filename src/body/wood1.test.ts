// wood1 (docs/phases/wood1.md), the owner's word of 2026-12-18: a whole log (4 planks' worth, 8 sticks) kept for the sticks of new
// pickaxes until the End run's first way into the Nether, and 26 logs gathered at the start and on a restock, not 24. The case is
// tobycm14's run 28: two boats of the last planks at 46.9 min, no wood at the portal, no pickaxe from 4.7 minutes after it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CRAFT_KEEP_PICKAXE_WOOD_FIRST, WOOD_RESERVE_MIN, WOOD_RESERVE_TARGET, WOOD_RESERVE_TARGET_LOGS, craftWoodFloor, cutsPickaxeWood, firstOfItsKind, pickaxeWood, pickaxeWoodWords, woodReserveKnobs, woodStartLogs } from "./woodReserve";

type Inv = Record<string, number>;
const step = (before: Inv, delta: Inv): [Inv, Inv] => {
  const after = { ...before };
  for (const [k, v] of Object.entries(delta)) after[k] = (after[k] ?? 0) + v;
  return [before, after];
};
const cuts = (before: Inv, delta: Inv, item: string, own = true, wholeLog = true): boolean => cutsPickaxeWood(...step(before, delta), item, own, true, wholeLog);

/** Run 28 at 46.85 min (state: before craft("acacia_boat", 2)), what a craft of wood looks at. */
const RUN28 = { acacia_planks: 12, stick: 1, acacia_door: 3, shield: 3, iron_sword: 1, stone_sword: 1, stone_axe: 1, stone_pickaxe: 2, iron_pickaxe: 1, crafting_table: 1, smoker: 1 };
const BOAT = { acacia_planks: -5, acacia_boat: 1 };

test("wood1 run 28's boats: the second one is refused and 7 planks stay; on the line both were made and 2 stayed", () => {
  assert.equal(woodReserveKnobs.wholeLog, true);
  assert.equal(pickaxeWood(RUN28), 12.5);
  assert.equal(cuts(RUN28, BOAT, "acacia_boat"), false, "the first boat: the Nether's kit asks for one");
  const [, one] = step(RUN28, BOAT);
  assert.equal(pickaxeWood(one), 7.5);
  assert.equal(cuts(one, BOAT, "acacia_boat"), true, "7.5 to 2.5: under the log");
  assert.equal(cuts(one, BOAT, "acacia_boat", true, false), false, "20f's floor of 2 let it pass, to the plank");
  // What stays makes the sticks of 7 more pickaxes; what stayed in the run made those of 2.
  assert.deepEqual([Math.floor(pickaxeWood(one)), Math.floor(pickaxeWood(step(one, BOAT)[1]))], [7, 2]);
});

test("wood1 the floor: a whole log for the sticks, a table's planks more with none of the bot's own; 20f's without wholeLog", () => {
  assert.equal(CRAFT_KEEP_PICKAXE_WOOD_FIRST, 4);
  assert.deepEqual([craftWoodFloor(true, true), craftWoodFloor(false, true), craftWoodFloor(true), craftWoodFloor(false)], [4, 8, 2, 6]);
  const kit = { shield: 1, crafting_table: 1 };
  assert.equal(cuts({ ...kit, oak_planks: 10 }, { oak_planks: -6, shield: 1 }, "shield"), false, "10 to 4: the log is kept");
  assert.equal(cuts({ ...kit, oak_planks: 9 }, { oak_planks: -6, shield: 1 }, "shield"), true, "9 to 3");
  assert.equal(cuts({ ...kit, oak_planks: 3 }, { oak_planks: -1, oak_button: 1 }, "oak_button"), false, "already under: the crossing only, as 20f");
  assert.equal(cuts({ ...kit, oak_log: 1 }, { oak_log: -1, oak_planks: 4 }, "oak_planks"), false, "a conversion");
  assert.equal(cuts({ ...kit, oak_planks: 4 }, { oak_planks: -2, stick: 4 }, "stick"), false, "a conversion");
  assert.equal(cuts({ ...kit, stick: 8 }, { stick: -2, cobblestone: -3, stone_pickaxe: 1 }, "stone_pickaxe"), false, "what the log is kept for");
  assert.equal(cuts({ shield: 1, oak_planks: 8 }, { oak_planks: -4, crafting_table: 1 }, "crafting_table", false), false);
});

test("wood1 no new gate: the first sword, axe, shield or boat goes by 20f's floor, a second one by the log's", () => {
  for (const item of ["stone_sword", "stone_axe", "shield", "oak_boat", "bamboo_raft", "birch_chest_boat"]) assert.equal(firstOfItsKind({ oak_planks: 8, crafting_table: 1 }, item), true, item);
  assert.equal(firstOfItsKind({ wooden_sword: 1 }, "iron_sword"), false);
  assert.equal(firstOfItsKind({ stone_pickaxe: 2 }, "stone_axe"), true, "a pickaxe is no axe");
  assert.equal(firstOfItsKind({ birch_boat: 1 }, "oak_boat"), false, "a boat of any wood");
  assert.equal(firstOfItsKind({ birch_boat: 0 }, "oak_boat"), true);
  for (const item of ["smoker", "chest", "torch", "bow", "oak_door"]) assert.equal(firstOfItsKind({}, item), false, item);
  // 8 planks and a table, no boat: the Nether's gate asks for one, so it is made (3 left), as before the round.
  assert.equal(cuts({ oak_planks: 8, crafting_table: 1 }, { oak_planks: -5, oak_boat: 1 }, "oak_boat"), false);
  assert.equal(cuts({ oak_planks: 6, crafting_table: 1 }, { oak_planks: -5, oak_boat: 1 }, "oak_boat"), true, "6 to 1: 20f's own floor holds it still");
});

test("wood1 the start's 4 logs (stone1): the stone tools after the wooden pickaxe are made with the log kept as without it", () => {
  // 16 planks: the table 4, the wooden pickaxe 3 and 2 sticks, the stone pickaxe 2 sticks, the body's spare 2, the axe 2, the sword 1.
  let inv: Inv = { oak_planks: 3, stick: 6, crafting_table: 1, wooden_pickaxe: 1, stone_pickaxe: 1, cobblestone: 8 };
  inv = step(inv, { stick: -2, cobblestone: -3, stone_pickaxe: 1 })[1];
  assert.equal(cuts(inv, { stick: -2, cobblestone: -3, stone_axe: 1 }, "stone_axe"), false);
  inv = step(inv, { stick: -2, cobblestone: -3, stone_axe: 1 })[1];
  assert.equal(pickaxeWood(inv), 4);
  assert.equal(cuts(inv, { stick: -1, cobblestone: -2, stone_sword: 1 }, "stone_sword"), false, "4 to 3.5: the first sword");
});

test("wood1 the words: go on without the craft, no way back up for wood; 20f's words without the log", () => {
  assert.equal(pickaxeWoodWords(true, true), "the last 4 planks' worth of wood (a stick counts half) is kept for the sticks of new pickaxes in the Nether: go on without this craft and do not go back up for wood; only with a tree in reach take a log or two first");
  assert.match(pickaxeWoodWords(false, true), /^the last 8 planks' worth of wood \(a stick counts half\) is kept for the sticks of new pickaxes in the Nether and a crafting table: go on/);
  assert.match(pickaxeWoodWords(true), /^the last 2 planks' worth .* two more pickaxes' sticks: get more wood first/);
});

test("wood1 the starting wood: 26 logs, two more than 18j's 24; the floor of 8 logs is unchanged", () => {
  assert.deepEqual([woodStartLogs("on"), woodStartLogs(""), woodStartLogs("18j"), woodStartLogs("line")], [26, 26, 24, 16]);
  if (!process.env.WOOD_START) assert.deepEqual([WOOD_RESERVE_TARGET_LOGS, WOOD_RESERVE_TARGET], [26, 104]);
  assert.equal(WOOD_RESERVE_MIN, 32);
});
