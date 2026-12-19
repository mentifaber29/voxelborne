// Round 19g3 (docs/phases/19g3.md, tableKit.ts quiet): the quiet moment fetches a table a cut left near before it makes the kit's
// table of planks. 19g2's open point 1: with 4 planks or more and no table carried, 19g's kit made a new table in the quiet moment
// between programs, before the next program's first call could fetch the one a cut left (z20a-s1 at 106.35 and 317.84 min,
// z20d-s5 at 123.60, z20g-s8 at 101.86: the left table 1.7 to 7.4 blocks off, 4 planks' worth spent each time). The owner's word
// (2026-12-04): fetch the left table near first, by 19g2's rules (within 16, none carried, 7x's danger rule clear).
// The pure parts: the moment's step (fetch first, the make kept), the plan, the view's left table on the bot, the words. The
// server test is tableFetch19g3.itest.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { leftTableNear, leftTablesOf, noteLeftByCut } from "./crafting";
import { earlyGearPlan, type ArmourSlot, type GearView } from "./earlyGear";
import { TABLE_FETCH_NEAR, tableFetchFirstWords, tableKitKnobs, tableKitStep, type LeftNear } from "./tableKit";

const FEET = { x: 15316.5, y: 26, z: 7140.5 };
const SHAFT: LeftNear = { at: { x: 15315, y: 27, z: 7140 }, distance: 1.58 };
const ON = { kit: true, quiet: true };

test("19g3: the quiet moment's kit table: a table a cut left near fetched first, the make kept; no left table, or the knob off: the make as 19g", () => {
  // z19a-s1's shaft after the cut take-back, 4 planks carried: the left one first.
  const fetch = tableKitStep({ birch_planks: 4, stick: 43 }, 10, SHAFT, ON, true);
  assert.deepEqual(fetch.plan, { cut: null, fetch: SHAFT });
  assert.equal(fetch.why, "no crafting table carried, 4 planks: the crafting table a cut left standing at (15315, 27, 7140), 2 blocks away, fetched back instead of making a new one of 4 planks (the kit's table)");
  // z20a-s1 at 106.35 min: a log cut for it (2 planks and 5 oak logs), the left table 3.3 blocks off.
  const log = tableKitStep({ oak_planks: 2, oak_log: 5 }, 10, { at: { x: 3756, y: 28, z: 16321 }, distance: 3.3 }, ON, true);
  assert.deepEqual(log.plan, { cut: { log: "oak_log", planks: "oak_planks" }, fetch: { at: { x: 3756, y: 28, z: 16321 }, distance: 3.3 } });
  assert.match(log.why, /^no crafting table carried, 22 planks' worth of wood: the crafting table a cut left standing at \(3756, 28, 16321\), 3 blocks away, fetched back instead of cutting a oak_log for a new one \(the kit's table\)$/);
  // The line (the knob off) and no left table: 19g's make, its words as before.
  for (const [left, knobs] of [[SHAFT, { kit: true, quiet: false }], [null, ON]] as const) {
    const make = tableKitStep({ birch_planks: 4 }, 10, left, knobs, true);
    assert.deepEqual(make.plan, { cut: null });
    assert.equal(make.why, "no crafting table carried, 4 planks: a crafting table made of 4 planks (the kit's table)");
  }
});

test("19g3: no make in the moment, no fetch in it either: a table carried, under 4 planks (19g2: the program's next call), no room, the kit off", () => {
  assert.equal(tableKitStep({ birch_planks: 20, crafting_table: 1 }, 10, SHAFT, ON, true).plan, null, "a table carried: the one left stands");
  assert.equal(tableKitStep({ birch_planks: 3, stick: 43 }, 10, SHAFT, ON, true).plan, null, "3 planks: the program's next call fetches it");
  assert.equal(tableKitStep({}, 10, SHAFT, ON, true).plan, null, "no wood (19g2's hole): the program's next call fetches it");
  assert.equal(tableKitStep({ birch_planks: 4 }, 0, SHAFT, ON, true).plan, null, "no room");
  assert.equal(tableKitStep({ birch_planks: 4 }, 10, SHAFT, { kit: false, quiet: true }, true).plan, null, "the kit off");
});

const BARE: Record<ArmourSlot, string | null> = { head: null, torso: null, legs: null, feet: null };
const IRON: Record<ArmourSlot, string | null> = { head: "iron_helmet", torso: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" };
const view = (carried: Record<string, number>, more: Partial<GearView> = {}): GearView => ({ worn: { ...IRON }, offHand: "shield", carried, tableNear: false, free: 10, ...more });

test("19g3: the early gear's plan: the view's left table fetched first and alone in its moment; the first tier first; none, the make", (t) => {
  // 19g4 (tableKit.ts hold): 19g3's line pinned with the knob off; the moment without a make is tableKit19g4.test.ts's.
  const hold = tableKitKnobs.hold;
  tableKitKnobs.hold = false;
  t.after(() => {
    tableKitKnobs.hold = hold;
  });
  const { plan, why } = earlyGearPlan(view({ birch_planks: 4, stick: 43, cobblestone: 125, stone_pickaxe: 1 }, { leftTable: SHAFT }));
  assert.deepEqual(plan?.table, { cut: null, fetch: SHAFT });
  assert.deepEqual([plan?.wear, plan?.shield, plan?.leather], [[], null, []]);
  assert.match(why, /fetched back instead of making a new one of 4 planks \(the kit's table\)$/);
  // The first tier (what is carried put on) first: no table this moment.
  const wear = earlyGearPlan(view({ birch_planks: 4, iron_boots: 1 }, { worn: { ...BARE }, offHand: "shield", leftTable: SHAFT }));
  assert.equal(wear.plan?.table, undefined);
  // No left table near (the view's null: beyond 16, danger, none noted): 19g's make.
  const make = earlyGearPlan(view({ birch_planks: 4 }, { leftTable: null }));
  assert.deepEqual(make.plan?.table, { cut: null });
  assert.equal(make.why, "no crafting table carried, 4 planks: a crafting table made of 4 planks (the kit's table)");
});

/** A bot: the block at every place, the inventory's slots, its dimension. */
function fakeBot(opts: { tables?: number; dimension?: string; at?: { x: number; y: number; z: number } } = {}) {
  const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
  if (opts.tables) slots[36] = { name: "crafting_table", count: opts.tables };
  const blocks = new Map<string, string>();
  const at = opts.at ?? FEET;
  const bot = {
    game: { dimension: opts.dimension ?? "minecraft:overworld" },
    entity: { position: new Vec3(at.x, at.y, at.z) },
    blockAt: (p: Vec3) => ({ name: blocks.get(`${p.x},${p.y},${p.z}`) ?? "crafting_table" }),
    inventory: { slots, items: () => slots.filter((s) => s !== null) }
  };
  return { bot: bot as never, blocks };
}

test("19g3: the view's left table (leftTableNear): 19g2's rules but the way; reads only", () => {
  const safe = (): null => null;
  const shaft = fakeBot();
  noteLeftByCut(shaft.bot, SHAFT.at, "overworld");
  const near = leftTableNear(shaft.bot, true, safe);
  assert.deepEqual(near?.at, SHAFT.at);
  assert.ok(near && Math.abs(near.distance - Math.hypot(1, 1.5, 0)) < 1e-9, String(near?.distance));
  // 7x's danger rule (cook.ts backUnsafe): held, nothing to fetch, the make goes on (as before).
  let asked: unknown = null;
  assert.equal(leftTableNear(shaft.bot, true, (_bot, load) => ((asked = load.at), "zombie 6 blocks from the station")), null);
  assert.deepEqual(asked, SHAFT.at, "the danger read about the bot and the table");
  // The line: the knob off.
  assert.equal(leftTableNear(shaft.bot, false, safe), null);
  // The owner's word: with a table carried the one left stands.
  const carried = fakeBot({ tables: 1 });
  noteLeftByCut(carried.bot, SHAFT.at, "overworld");
  assert.equal(leftTableNear(carried.bot, true, safe), null);
  // Gone (dug by a program, broken): not fetched; the view forgets nothing (the fetch does).
  const gone = fakeBot();
  noteLeftByCut(gone.bot, SHAFT.at, "overworld");
  gone.blocks.set("15315,27,7140", "air");
  assert.equal(leftTableNear(gone.bot, true, safe), null);
  assert.equal(leftTablesOf(gone.bot).length, 1);
  // Another dimension; beyond 16 (the far case: 24.8 blocks off).
  const nether = fakeBot({ dimension: "minecraft:the_nether" });
  noteLeftByCut(nether.bot, SHAFT.at, "overworld");
  assert.equal(leftTableNear(nether.bot, true, safe), null);
  const far = fakeBot({ at: { x: SHAFT.at.x + 0.5 + 17.5, y: SHAFT.at.y, z: SHAFT.at.z + 0.5 + 17.5 } });
  noteLeftByCut(far.bot, SHAFT.at, "overworld");
  assert.equal(leftTableNear(far.bot, true, safe), null);
  const edge = fakeBot({ at: { x: SHAFT.at.x + 0.5 + TABLE_FETCH_NEAR - 1, y: SHAFT.at.y, z: SHAFT.at.z + 0.5 } });
  noteLeftByCut(edge.bot, SHAFT.at, "overworld");
  assert.ok(leftTableNear(edge.bot, true, safe), "15 off: fetched");
  // None noted: nothing read.
  assert.equal(leftTableNear(fakeBot().bot, true, () => assert.fail("no danger read without a table noted")), null);
});

test("19g3: the words (the early gear's why the model reads)", () => {
  assert.equal(tableFetchFirstWords({ at: { x: 1872, y: 65, z: 1008 }, distance: 7.4 }, { cut: { log: "acacia_log", planks: "acacia_planks" } }), "the crafting table a cut left standing at (1872, 65, 1008), 7 blocks away, fetched back instead of cutting a acacia_log for a new one (the kit's table)");
  assert.equal(tableFetchFirstWords({ at: { x: 520, y: 57, z: -1033 }, distance: 1.7 }, { cut: null }), "the crafting table a cut left standing at (520, 57, -1033), 2 blocks away, fetched back instead of making a new one of 4 planks (the kit's table)");
});
