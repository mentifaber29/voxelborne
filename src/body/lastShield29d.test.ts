// 29d (docs/phases/29d.md): the shield's ingot before the iron pickaxe's (lastShield.ts shieldIronKnobs, earlyGear.ts shieldPlan),
// on z29d's kit: the last shield worn under 21c's mark, and none left after one was carried; the line (the knob off) against the fix.
import assert from "node:assert/strict";
import { test } from "node:test";
import { EventEmitter } from "node:events";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { earlyGearPlan, forgetGearFailures, gearViewOf, ironBeforeShield, noShieldWords, shieldPlan, type GearView } from "./earlyGear";
import { SHIELD_USES, shieldIronKnobs } from "./lastShield";
import { watchShieldBreak } from "./shield";

const WORN = { head: "golden_helmet", torso: "iron_chestplate", legs: "iron_leggings", feet: "diamond_boots" };
const uses = (n: number): number => n / SHIELD_USES;

/**
 * z29d (snap-6eb85cfd) at 276.20 min, the fortress's nether wart garden: the model's result of 276.198 (the worn pieces and the off
 * hand's shield, 102 of 336, taken out), 2 free slots. No pickaxe of iron or better (four stone ones), a diamond sword.
 */
const Z29D_276: Record<string, number> = {
  furnace: 1, iron_helmet: 1, feather: 8, stick: 3, ender_pearl: 14, cobbled_deepslate: 1, oak_boat: 1, oak_planks: 17, blackstone: 1, raw_gold: 17,
  stone_pickaxe: 4, shroomlight: 1, string: 2, bow: 1, charcoal: 1, oak_door: 3, iron_ingot: 1, arrow: 36, crafting_table: 2, brown_mushroom: 7,
  soul_sand: 3, bone: 2, water_bucket: 1, warped_nylium: 8, netherrack: 227, diamond_sword: 1, cooked_porkchop: 31
};
/** z29d's state record at 291.73 min, 3.6 s after the last shield broke (291.67) on the fortress bridge: none carried, the off hand empty. */
const Z29D_291: Record<string, number> = {
  nether_brick_fence: 1, iron_helmet: 1, feather: 8, stick: 3, blaze_rod: 1, oak_boat: 1, oak_planks: 17, raw_gold: 12, crimson_stem: 4, bone: 2,
  string: 2, stone_pickaxe: 4, charcoal: 1, oak_door: 3, iron_ingot: 1, arrow: 34, crafting_table: 2, brown_mushroom: 7, soul_sand: 3, ender_eye: 14,
  water_bucket: 1, netherrack: 160, bow: 1, diamond_sword: 1, cooked_porkchop: 22
};

const view = (carried: Record<string, number>, more: Partial<GearView> = {}): GearView => ({
  worn: { ...WORN },
  offHand: "shield",
  carried,
  tableNear: false,
  free: 2,
  dimension: "the_nether",
  ...more
});
/** The four stone pickaxes' uses at 276.20 (the result's tool wear: 10, 12, 47 and 122 of 131). */
const PICKS_276 = [10, 12, 47, 122].map((n) => ({ name: "stone_pickaxe", left: n / 131 }));
/** The last shield in the off hand at 102 of 336 (z29d from 275.75 to 276.20). */
const worn276 = (carried: Record<string, number> = Z29D_276, more: Partial<GearView> = {}): GearView =>
  view(carried, { shieldsLeft: [uses(102)], pickaxes: PICKS_276, ...more });
/** The four stone pickaxes' uses at 289.64 (the last tool wear read before the break: 12, 19, 104 and 8 of 131). */
const PICKS_291 = [12, 19, 104, 8].map((n) => ({ name: "stone_pickaxe", left: n / 131 }));
/** None left after the last one broke in the off hand (the view's shieldBroken: shield.ts watchShieldBreak); about 6 slots free (30 stacks). */
const gone291 = (carried: Record<string, number> = Z29D_291, more: Partial<GearView> = {}): GearView =>
  view(carried, { offHand: null, free: 6, shieldsLeft: [], shieldBroken: true, pickaxes: PICKS_291, ...more });

/** The pure decision on the line's arm (shieldIronKnobs.first off). */
function line<T>(f: () => T): T {
  shieldIronKnobs.first = false;
  try {
    return f();
  } finally {
    shieldIronKnobs.first = true;
  }
}

test("29d z29d at 276.20: the last shield at 102 of 336, 1 ingot, 17 oak planks, 2 tables, stone pickaxes: the line keeps the ingot, the fix makes it", () => {
  assert.equal(shieldIronKnobs.first, true, "the knob's default: on");
  const was = line(() => shieldPlan(worn276()));
  assert.deepEqual(was, { plan: null, why: "the last shield 30 % left (102 of 336 uses), 1 iron ingot kept for the iron_pickaxe (3)" });
  assert.equal(line(() => earlyGearPlan(worn276())).plan, null, "the line's quiet moment: nothing to do");
  const now = shieldPlan(worn276());
  assert.ok(now.plan, now.why);
  assert.deepEqual(now.plan, { kind: "oak", iron: 1, renew: { left: uses(102) } });
  // 21c's own words, as for an iron pickaxe carried: no new words in this case.
  assert.equal(now.why, "the last shield 30 % left (102 of 336 uses), 1 iron ingot carried");
  const whole = earlyGearPlan(worn276());
  assert.ok(whole.plan, whole.why);
  assert.deepEqual(whole.plan.wear, []);
  assert.equal(
    whole.why,
    "the last shield 30 % left (102 of 336 uses), 1 iron ingot carried: a new shield made of 1 iron ingot and 6 oak_planks before it breaks, into the off hand (the worn one carried as the spare)"
  );
  // The order before a shield: the iron pickaxe's 3 on the line, nothing on the fix (a diamond sword: 16i's sword not wanted).
  assert.deepEqual(ironBeforeShield({ ...Z29D_276, ...Object.fromEntries(Object.values(WORN).map((n) => [n, 1])), shield: 1 }), { ingots: 3, words: "the iron_pickaxe (3)" });
  assert.deepEqual(ironBeforeShield(Z29D_276, false), { ingots: 0, words: "" });
});

test("29d z29d at 291.73: no shield left after the last one broke: the line keeps the ingot for the iron pickaxe, the fix makes one", () => {
  const was = line(() => shieldPlan(gone291()));
  assert.deepEqual(was, { plan: null, why: "1 iron ingot kept for the iron pickaxe (3)" });
  const now = shieldPlan(gone291());
  assert.ok(now.plan, now.why);
  assert.deepEqual(now.plan, { kind: "oak", iron: 1 });
  // The new case's words (named in the record).
  assert.equal(now.why, "1 iron ingot carried (the shield gone: a new one before the iron pickaxe)");
  const whole = earlyGearPlan(gone291());
  assert.ok(whole.plan, whole.why);
  assert.equal(whole.why, "no shield, 1 iron ingot carried (the shield gone: a new one before the iron pickaxe): one made of 1 iron ingot and 6 oak_planks, into the off hand");
  // The Nether's status line: the line says why none is made; the fix says nothing (the body makes it).
  assert.equal(
    line(() => noShieldWords(gone291())),
    "No shield: nothing blocks a blow, an arrow or a blaze's fire (the Nether kit carries 3). One takes 1 iron ingot and 6 planks (any kinds) at a crafting table; none can be made now: 1 iron ingot kept for the iron pickaxe (3)."
  );
  assert.equal(noShieldWords(gone291()), null);
});

test("29d the first shield of the early game (none broken since the spawn) keeps 7f's rule on both arms", () => {
  for (const arm of ["line", "fix"]) {
    const run = <T>(f: () => T): T => (arm === "line" ? line(f) : f());
    for (const iron of [1, 2, 3]) {
      const first = view({ ...Z29D_291, iron_ingot: iron }, { offHand: null, free: 6 });
      assert.deepEqual(run(() => shieldPlan(first)), { plan: null, why: `${iron} iron ingot${iron === 1 ? "" : "s"} kept for the iron pickaxe (3)` }, `${arm} ${iron}`);
      // shieldBroken false (read: none broke yet): the same.
      assert.equal(run(() => shieldPlan({ ...first, shieldBroken: false })).plan, null, `${arm} ${iron} shieldBroken false`);
    }
    const four = run(() => shieldPlan(view({ ...Z29D_291, iron_ingot: 4 }, { offHand: null, free: 6 })));
    assert.equal(four.why, "4 iron ingots carried (3 left for the iron pickaxe)", arm);
  }
});

test("29d with an iron pickaxe carried: as before on both arms (the shield from the first ingot, the line's words)", () => {
  const pick = { ...Z29D_291, iron_pickaxe: 1 };
  for (const arm of ["line", "fix"]) {
    const run = <T>(f: () => T): T => (arm === "line" ? line(f) : f());
    assert.equal(run(() => shieldPlan(gone291(pick))).why, "1 iron ingot and an iron pickaxe carried", arm);
    assert.equal(run(() => shieldPlan(view(pick, { offHand: null, free: 6 }))).why, "1 iron ingot and an iron pickaxe carried", `${arm} the first shield`);
    const last = run(() => shieldPlan(worn276({ ...Z29D_276, iron_pickaxe: 1 })));
    assert.ok(last.plan, arm);
    assert.equal(last.why, "the last shield 30 % left (102 of 336 uses), 1 iron ingot carried", arm);
  }
});

test("29d with no usable sword: 16i's iron sword keeps its place before the shield (the last one worn, and none left)", () => {
  // A golden sword is no usable one (swordBreak.ts usableSword); no pickaxe of iron.
  const golden = (iron: number, at: Record<string, number>): Record<string, number> => ({ ...at, diamond_sword: 0, golden_sword: 1, iron_ingot: iron });
  // The last shield worn: the line keeps 5 (the sword's 2 and the pickaxe's 3); the fix the sword's 2.
  assert.equal(line(() => shieldPlan(worn276(golden(5, Z29D_276)))).why, "the last shield 30 % left (102 of 336 uses), 5 iron ingots kept for the iron_sword (2) and the iron_pickaxe (3)");
  assert.equal(shieldPlan(worn276(golden(2, Z29D_276))).why, "the last shield 30 % left (102 of 336 uses), 2 iron ingots kept for the iron_sword (2)");
  const three = shieldPlan(worn276(golden(3, Z29D_276)));
  assert.ok(three.plan, three.why);
  assert.equal(three.why, "the last shield 30 % left (102 of 336 uses), 3 iron ingots carried (2 kept for the iron_sword (2))");
  // None left after one: the line keeps 1 to 3 for the pickaxe; the fix keeps 1 and 2 for the sword, makes it of the third.
  assert.equal(line(() => shieldPlan(gone291(golden(3, Z29D_291)))).why, "3 iron ingots kept for the iron pickaxe (3)");
  assert.deepEqual(shieldPlan(gone291(golden(1, Z29D_291))), { plan: null, why: "1 iron ingot kept for the iron_sword (2)" });
  assert.deepEqual(shieldPlan(gone291(golden(2, Z29D_291))), { plan: null, why: "2 iron ingots kept for the iron_sword (2)" });
  const gone3 = shieldPlan(gone291(golden(3, Z29D_291)));
  assert.ok(gone3.plan, gone3.why);
  assert.equal(gone3.why, "3 iron ingots carried (the shield gone: a new one before the iron pickaxe; 2 kept for the iron_sword (2))");
  // 2 ingots with none left: the moment's second tier makes 16i's sword (the budget's order), not the shield.
  const second = earlyGearPlan(gone291(golden(2, Z29D_291)));
  assert.ok(second.plan, second.why);
  assert.equal(second.plan.shield, null);
  assert.deepEqual(second.plan.iron?.map((m) => m.item), ["iron_sword"]);
  // 4 ingots, none left: the line's own case (made, 7f's words), on both arms.
  for (const arm of ["line", "fix"]) {
    const run = <T>(f: () => T): T => (arm === "line" ? line(f) : f());
    assert.equal(run(() => shieldPlan(gone291(golden(4, Z29D_291)))).why, "4 iron ingots carried (3 left for the iron pickaxe)", arm);
  }
});

test("29d what else holds the shield back holds it on the fix too: no ingot, no planks, no table, two shields", () => {
  assert.deepEqual(shieldPlan(gone291({ ...Z29D_291, iron_ingot: 0 })), { plan: null, why: "no iron ingot" });
  assert.deepEqual(shieldPlan(worn276({ ...Z29D_276, iron_ingot: 0 })), { plan: null, why: "the last shield 30 % left (102 of 336 uses), no iron ingot" });
  assert.equal(shieldPlan(gone291({ ...Z29D_291, oak_planks: 0, crimson_stem: 0, stick: 0 })).plan, null);
  assert.equal(shieldPlan(gone291({ ...Z29D_291, crafting_table: 0, oak_planks: 6, crimson_stem: 0 })).plan, null);
  assert.ok(shieldPlan(gone291({ ...Z29D_291, crafting_table: 0, oak_planks: 6, crimson_stem: 0 }, { tableNear: true })).plan);
  // Two shields (the worn one and a spare): none, as before.
  assert.deepEqual(shieldPlan(worn276({ ...Z29D_276, shield: 1 }, { shieldsLeft: [uses(102), 1] })), { plan: null, why: "a shield carried" });
});

/** A bot of slots (bucketFill10t.test.ts's gearBot) whose client and inventory emit, for 5r's break watch (shield.ts watchShieldBreak). */
function gearBot(items: Array<[string, number]>): Bot {
  const slots: unknown[] = new Array(46).fill(null);
  items.forEach(([name, count], i) => (slots[9 + i] = { name, count, maxDurability: 0, slot: 9 + i }));
  const cell = (name: string, box: string) => ({ name, boundingBox: box, getProperties: () => ({}) });
  const inventory = Object.assign(new EventEmitter(), { slots, inventoryStart: 9, inventoryEnd: 45, items: () => slots.slice(9, 45).filter(Boolean) });
  return {
    _client: new EventEmitter(),
    inventory,
    health: 20,
    heldItem: null,
    usingHeldItem: false,
    entities: {},
    deactivateItem: () => undefined,
    registry: { blocksByName: { water: { id: 1 }, crafting_table: { id: 2 } }, foodsByName: {} },
    game: { dimension: "the_nether" },
    entity: { id: 1, position: new Vec3(0.5, 64, 0.5), onGround: true },
    findBlock: () => null,
    findBlocks: () => [],
    blockAt: (p: Vec3) => (p.y >= 64 ? cell("air", "empty") : cell("netherrack", "block"))
  } as unknown as Bot;
}

const shieldAt = (used: number) => ({ name: "shield", count: 1, maxDurability: SHIELD_USES, durabilityUsed: used, slot: 45 });

test("29d gearViewOf reads a shield broken in the off hand since the spawn (5r's watch); one taken off whole is none; a respawn forgets it", () => {
  const kit: Array<[string, number]> = [["iron_ingot", 1], ["oak_planks", 17], ["crafting_table", 2], ["stone_pickaxe", 1], ["diamond_sword", 1]];
  const bot = gearBot(kit);
  const reports: string[] = [];
  const stop = watchShieldBreak(bot, (text) => reports.push(text));
  const slots = bot.inventory.slots as unknown[];
  const emptied = (used: number): void => {
    slots[45] = null;
    (bot.inventory as unknown as EventEmitter).emit("updateSlot", 45, shieldAt(used), null);
  };
  try {
    // None broke yet: the first shield's rule.
    assert.equal(gearViewOf(bot).shieldBroken, false);
    assert.equal(shieldPlan(gearViewOf(bot)).why, "1 iron ingot kept for the iron pickaxe (3)");
    // The shield in the off hand at 102 of 336 (234 used): 21c's last one under the mark, made on the fix.
    slots[45] = shieldAt(234);
    const worn = gearViewOf(bot);
    assert.equal(worn.shieldBroken, false);
    assert.deepEqual(worn.shieldsLeft, [uses(102)]);
    assert.ok(shieldPlan(worn).plan);
    assert.equal(line(() => shieldPlan(worn)).plan, null);
    // Taken off whole (into a chest, say): no break, the first shield's rule.
    emptied(0);
    assert.equal(gearViewOf(bot).shieldBroken, false);
    assert.equal(shieldPlan(gearViewOf(bot)).why, "1 iron ingot kept for the iron pickaxe (3)");
    // Worn to 2 of 336 and gone from the off hand: a break (shield.ts shieldBroke, WORN_AT), none carried to swap on.
    slots[45] = shieldAt(334);
    emptied(334);
    const gone = gearViewOf(bot);
    assert.equal(gone.shieldBroken, true);
    assert.equal(shieldPlan(gone).why, "1 iron ingot carried (the shield gone: a new one before the iron pickaxe)");
    assert.equal(line(() => shieldPlan(gone)).why, "1 iron ingot kept for the iron pickaxe (3)");
    // A death and the respawn (reflexes.ts onDeath: forgetGearFailures): a fresh start, the first shield's rule again.
    forgetGearFailures(bot);
    assert.equal(gearViewOf(bot).shieldBroken, false);
    assert.equal(shieldPlan(gearViewOf(bot)).why, "1 iron ingot kept for the iron pickaxe (3)");
  } finally {
    stop();
  }
});
