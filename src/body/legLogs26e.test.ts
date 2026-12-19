// Round 26e (docs/phases/26e.md; legLogs.ts judgeEndStems, earlyGear.ts spareStoneShort): the spare pickaxe in the Nether of its
// stems. z26f (line 94a8e02d) carried one pickaxe and no spare from 155.7 min, crimson trunks 2 to 5 blocks off between
// programs at 159.4, 159.5 and 166.2, and 6 logs' worth of wood (4 oak logs, 9 spruce planks): 20f3's take wanted none (over
// LEG_LOGS); from 191.9 it dug by hand. The pure decisions on z26f's own inventories:
// - spareStoneShort: short at 159.4 (iron 68/250, 7 ingots under the reserve, 1 cobbled deepslate), 166.2 (a new iron pickaxe,
//   4 ingots) and 174 (no pickaxe, 1 ingot); not at 154.4 (iron and stone, both with their uses), nor with iron beyond the
//   reserve or 3 stone and a furnace;
// - judgeEndStems: the End run's Nether stems up to SPARE_STEMS_LOGS while the spare is short (z26f at 159.4: 10 of the trunk),
//   LEG_LOGS otherwise (the line: none at 6 logs' worth); the knob off is the line.
import assert from "node:assert/strict";
import { test } from "node:test";
import { spareStoneShort, type GearView } from "./earlyGear";
import { LEG_LOGS, SPARE_STEMS_LOGS, endStemsWanted, judgeEndStems, logsWorth, spareStemsKnobs, type LegLogsWatch } from "./legLogs";

const WORN = { head: "golden_helmet", torso: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" };
/** z26f's kit beside the pickaxes and their makings (166.15 min's inventory, less what is set per case). */
const KIT: Record<string, number> = {
  netherrack: 64, coal: 21, gold_nugget: 14, cooked_beef: 13, arrow: 12, blaze_rod: 7, flint: 4, shield: 3, bone: 2, cooked_mutton: 2, bow: 1,
  crafting_table: 1, diamond_sword: 1, flint_and_steel: 1, furnace: 1, iron_helmet: 1, leather: 1, spruce_boat: 1, stone_sword: 1, string: 1, water_bucket: 1
};
const WOOD_159 = { oak_log: 4, spruce_planks: 9, stick: 2 };

function view(carried: Record<string, number>, pickaxes: Array<{ name: string; left: number }>): { v: GearView; all: Record<string, number> } {
  const withPicks = { ...carried };
  for (const p of pickaxes) withPicks[p.name] = (withPicks[p.name] ?? 0) + 1;
  const v: GearView = { worn: { ...WORN }, offHand: "shield", carried: withPicks, tableNear: false, free: 0, pickaxes, dimension: "the_nether" };
  const all: Record<string, number> = { ...withPicks, shield: (withPicks.shield ?? 0) + 1 };
  for (const w of Object.values(WORN)) all[w] = (all[w] ?? 0) + 1;
  return { v, all };
}

const watch = (over: Partial<LegLogsWatch> = {}): LegLogsWatch => ({
  endRun: true,
  dimension: "the_nether",
  carried: { ...KIT, ...WOOD_159, iron_ingot: 7, cobbled_deepslate: 1, iron_pickaxe: 1 },
  busy: false,
  calls: [],
  ownWood: false,
  free: true,
  fighting: false,
  now: 1_000_000,
  cutQuietUntil: 0,
  unsafe: () => null,
  trunk: () => ({ at: { x: 150, y: 42, z: -938 }, name: "crimson_stem", distance: 2 }),
  ...over
});

test("26e: z26f's wood is 6 logs' worth (over 20f3's LEG_LOGS, under SPARE_STEMS_LOGS)", () => {
  assert.equal(logsWorth(WOOD_159), 6);
  assert.ok(LEG_LOGS <= 6 && SPARE_STEMS_LOGS > 6);
});

test("26e spareStoneShort: z26f at 154.4 (iron 183/250 and stone 31/131): two of stone or better, not short", () => {
  const { v, all } = view({ ...KIT, ...WOOD_159, iron_ingot: 7, cobbled_deepslate: 1 }, [{ name: "iron_pickaxe", left: 183 / 250 }, { name: "stone_pickaxe", left: 31 / 131 }]);
  assert.equal(spareStoneShort(v, all), false);
});

test("26e spareStoneShort: z26f at 159.4 (iron 68/250, 7 ingots under the reserve, 1 cobbled deepslate): short", () => {
  const { v, all } = view({ ...KIT, ...WOOD_159, iron_ingot: 7, cobbled_deepslate: 1 }, [{ name: "iron_pickaxe", left: 68 / 250 }]);
  assert.equal(spareStoneShort(v, all), true);
});

test("26e spareStoneShort: z26f at 166.2 (a new iron pickaxe 143/250, 4 ingots) and 174 (none, 1 ingot) and a wooden one only: short", () => {
  const a = view({ ...KIT, ...WOOD_159, iron_ingot: 4, cobbled_deepslate: 1 }, [{ name: "iron_pickaxe", left: 143 / 250 }]);
  assert.equal(spareStoneShort(a.v, a.all), true);
  const b = view({ ...KIT, oak_log: 4, spruce_planks: 7, stick: 2, iron_ingot: 1, cobbled_deepslate: 1 }, []);
  assert.equal(spareStoneShort(b.v, b.all), true);
  const c = view({ ...KIT, oak_log: 3, oak_planks: 4, spruce_planks: 4, iron_ingot: 1, cobbled_deepslate: 1 }, [{ name: "wooden_pickaxe", left: 1 }]);
  assert.equal(spareStoneShort(c.v, c.all), true);
});

test("26e spareStoneShort: a spare of iron beyond the reserve, or of 3 stone with a furnace carried: not short", () => {
  const iron = view({ ...KIT, ...WOOD_159, iron_ingot: 13, cobbled_deepslate: 1 }, [{ name: "iron_pickaxe", left: 0.5 }]);
  assert.equal(spareStoneShort(iron.v, iron.all), false);
  const stone = view({ ...KIT, ...WOOD_159, iron_ingot: 7, cobblestone: 3 }, [{ name: "iron_pickaxe", left: 0.5 }]);
  assert.equal(spareStoneShort(stone.v, stone.all), false);
  const blackstone = view({ ...KIT, ...WOOD_159, iron_ingot: 4, blackstone: 5 }, [{ name: "iron_pickaxe", left: 0.5 }]);
  assert.equal(spareStoneShort(blackstone.v, blackstone.all), false);
});

test("26e endStemsWanted: SPARE_STEMS_LOGS while the spare is short and the knob on, else LEG_LOGS", () => {
  assert.equal(endStemsWanted(true, true), SPARE_STEMS_LOGS);
  assert.equal(endStemsWanted(false, true), LEG_LOGS);
  assert.equal(endStemsWanted(true, false), LEG_LOGS);
  assert.equal(typeof spareStemsKnobs.on, "boolean");
});

test("26e judgeEndStems: z26f at 159.4 with the spare short: the crimson trunk 2 off, 10 of it (to 16 logs' worth)", () => {
  const was = spareStemsKnobs.on;
  try {
    spareStemsKnobs.on = true;
    const call = judgeEndStems(watch({ spareShort: true }));
    assert.ok(call, "a take");
    assert.equal(call.want, SPARE_STEMS_LOGS - 6);
    assert.equal(call.stems, true);
    assert.equal(call.name, "crimson_stem");
    assert.match(call.why, /16 wanted while the spare pickaxe is short/);
    assert.match(call.forWhat ?? "", /wooden pickaxes/);
  } finally {
    spareStemsKnobs.on = was;
  }
});

test("26e judgeEndStems: the line (knob off) and a spare not short take none at 6 logs' worth; under 4 the 20f3 take as before", () => {
  const was = spareStemsKnobs.on;
  try {
    spareStemsKnobs.on = false;
    assert.equal(judgeEndStems(watch({ spareShort: true })), null);
    spareStemsKnobs.on = true;
    assert.equal(judgeEndStems(watch({ spareShort: false })), null);
    assert.equal(judgeEndStems(watch()), null);
    const few = judgeEndStems(watch({ spareShort: false, carried: { ...KIT, spruce_planks: 5, iron_pickaxe: 2 } }));
    assert.ok(few);
    assert.equal(few.want, LEG_LOGS - 1);
    assert.match(few.why, /4 wanted always/);
  } finally {
    spareStemsKnobs.on = was;
  }
});

test("26e judgeEndStems: the spare's take keeps 20f3's moment (no take in a fight, in a pickaxe hunt's program, or unsafe) and is the End run's only", () => {
  assert.equal(judgeEndStems(watch({ spareShort: true, fighting: true })), null);
  assert.equal(judgeEndStems(watch({ spareShort: true, busy: true, calls: ["pearlHunt"] })), null);
  assert.equal(judgeEndStems(watch({ spareShort: true, unsafe: () => "a hoglin near" })), null);
  assert.equal(judgeEndStems(watch({ spareShort: true, endRun: false })), null);
  assert.equal(judgeEndStems(watch({ spareShort: true, dimension: "overworld" })), null);
  const cut = judgeEndStems(watch({ spareShort: true, busy: true, calls: ["goTo"] }));
  assert.ok(cut?.cut, "a walk cut, as 20f3's");
});
