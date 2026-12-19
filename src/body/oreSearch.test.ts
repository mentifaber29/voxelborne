// 9w, the owner's word (2026-11-24, z9v-s6): an ore search is mc.stripMine only, not mc.collect of plain rock round the
// bot nor its own mc.mine loops. The guard's condition, case by case from the trace, and what it leaves alone.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { ActionError } from "./errors";
import { MINE_NOTE_AT, PLAIN_ROCK, STONE_ENOUGH, collectRefusal, mineNote, oreStep, refuseRockCollect, rockDigCounter, setTaskStep, stoneCarried, taskStepOf } from "./oreSearch";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const registry = require("prismarine-registry")("1.21.11") as Bot["registry"];

/** z9v-s6's step from 0.8 min on, while it looked for iron. */
const STEP = "Prepare survival kit and mine iron, coal, and materials for a safe Nether trip";

const view = (inventory: Record<string, number>, step: string | null = STEP) => ({ step, inventory });

test("9w: z9v-s6's six collects of rock as an ore search are refused, each with mc.stripMine named", () => {
  // From the trace: the call, and the tool stone carried when it was made.
  const calls: Array<[string, number, Record<string, number>]> = [
    ["stone", 12, { cobblestone: 195 }],
    ["stone", 30, { cobblestone: 207 }],
    ["stone", 50, { cobblestone: 234 }],
    ["deepslate", 20, { cobblestone: 284, cobbled_deepslate: 9 }],
    ["deepslate", 50, { cobblestone: 284, cobbled_deepslate: 29 }],
    ["stone", 30, { cobblestone: 280, cobbled_deepslate: 71 }]
  ];
  for (const [block, count, inventory] of calls) {
    const why = collectRefusal(block, count, [block], view(inventory));
    assert.ok(why, `${block} ${count}`);
    assert.match(why, new RegExp(`^mc\\.collect\\("${block}", ${count}\\) refused: digging plain rock round you finds no ore`));
    assert.match(why, /mc\.stripMine\(\{ want: \{ iron: 20 \} \}\) \(or gold, coal, diamond; lava: true\)/);
    assert.match(why, /A block in your way: mc\.mine it\.$/);
  }
});

test("9w: the early game's few cobblestone in the same step are not refused (z9v-s6 at 1.0 and 1.7 min: collect stone 1, none carried)", () => {
  assert.equal(collectRefusal("stone", 1, ["stone"], view({})), null);
  assert.equal(collectRefusal("stone", 3, ["stone"], view({ cobblestone: 1 })), null, "stone tools");
  assert.equal(collectRefusal("stone", 8, ["stone"], view({ cobblestone: 17 })), null, "a furnace");
  assert.equal(STONE_ENOUGH, 128, "the blaze cage's 128 cobblestone or netherrack (the pack \"nether\")");
  assert.equal(collectRefusal("stone", 30, ["stone"], view({ cobblestone: 100 })), null, "short of the cage's 128: the rock may be wanted for its blocks");
  assert.equal(collectRefusal("stone", 30, ["stone"], view({ cobblestone: STONE_ENOUGH - 1 })), null);
  assert.ok(collectRefusal("stone", 30, ["stone"], view({ cobblestone: STONE_ENOUGH })), "all the packs ask for carried");
});

test("9w: the count is of the stone tools, furnaces and the cage are made of, all kinds together; dirt and other spoil do not count", () => {
  assert.equal(stoneCarried({ cobblestone: 100, cobbled_deepslate: 20, blackstone: 8, dirt: 300, granite: 30 }), 128);
  assert.ok(collectRefusal("stone", 10, ["stone"], view({ cobblestone: 64, cobbled_deepslate: 64 })));
  assert.equal(collectRefusal("stone", 3, ["stone"], view({ dirt: 200, granite: 40, cobblestone: 10 })), null, "200 dirt and 10 cobblestone: the pickaxe's 3 still wanted");
});

test("9w: only a step about what lies underground (9j's words): no plan, building or wood steps are left alone", () => {
  const rich = { cobblestone: 200 };
  assert.equal(collectRefusal("stone", 30, ["stone"], view(rich, null)), null, "no brain or no plan");
  for (const step of ["Build a stone house by the river", "Gather wood, craft starter tools and collect early food", "Collect 256 cobblestone for the wall", "Cast a Nether portal, gather blaze rods and at least 12 ender pearls"]) {
    assert.equal(oreStep(step), false, step);
    assert.equal(collectRefusal("stone", 30, ["stone"], view(rich, step)), null, step);
  }
  for (const step of [STEP, "Mine iron at y 16 for the armour", "Find diamonds at y -53", "Get raw_iron for the shield", "Find a lava lake for the portal", "Strip mining for gold"]) {
    assert.equal(oreStep(step), true, step);
    assert.ok(collectRefusal("deepslate", 20, ["deepslate"], view(rich, step)), step);
  }
});

test("9w: every plain rock of the overworld is refused; ore, the Nether's and the End's blocks, cobblestone and earth are not", () => {
  const rich = { cobblestone: 200 };
  for (const name of PLAIN_ROCK) assert.ok(collectRefusal(name, 20, [name], view(rich)), name);
  for (const name of ["iron_ore", "deepslate_iron_ore", "coal_ore", "netherrack", "blackstone", "basalt", "end_stone", "cobblestone", "cobbled_deepslate", "dirt", "gravel", "sand", "obsidian", "oak_log"]) {
    assert.equal(collectRefusal(name, 20, [name], view(rich)), null, name);
  }
  // A wildcard: refused only when every block it names is plain rock.
  assert.equal(collectRefusal("*stone", 20, ["stone", "cobblestone", "sandstone", "blackstone"], view(rich)), null);
  assert.equal(collectRefusal("*deepslate", 20, ["deepslate", "deepslate_iron_ore", "cobbled_deepslate"], view(rich)), null);
  assert.equal(collectRefusal("stone", 20, [], view(rich)), null, "a name that names nothing: collect's own error");
});

test("9w: refuseRockCollect resolves the name as collect does and throws invalid_argument with what it read; anything else passes", () => {
  const bot = fakeBot({ cobblestone: 195 });
  setTaskStep(bot, () => STEP);
  assert.throws(
    () => refuseRockCollect(bot, "minecraft:stone", 30),
    (e: unknown) => e instanceof ActionError && e.code === "invalid_argument" && /^mc\.collect\("stone", 30\) refused/.test(e.message) && e.data.use === "mc.stripMine" && e.data.stoneCarried === 195
  );
  assert.throws(() => refuseRockCollect(bot, "tuff", 5), /refused/);
  refuseRockCollect(bot, "*_iron_ore", 30);
  refuseRockCollect(bot, "netherrack", 40);
  refuseRockCollect(bot, "no_such_block", 3);
  refuseRockCollect(bot, 42, 3);
  setTaskStep(bot, () => "Gather wood, craft starter tools");
  refuseRockCollect(bot, "stone", 30);
  setTaskStep(bot, null);
  refuseRockCollect(bot, "stone", 30);
  setTaskStep(bot, () => {
    throw new Error("a reader that fails");
  });
  assert.equal(taskStepOf(bot), null, "a failing reader is no step");
  refuseRockCollect(bot, "stone", 30);
});

test("9w: the mc.mine note: from the 6th plain rock of one program, once, only at the same condition", () => {
  assert.equal(MINE_NOTE_AT, 6);
  assert.equal(mineNote(5, view({ cobblestone: 200 })), null);
  const note = mineNote(6, view({ cobblestone: 200 }));
  assert.ok(note);
  assert.match(note, /^6 plain rock blocks dug with mc\.mine in this program while the step looks for ore \("Prepare survival kit/);
  assert.match(note, /Look for ore with mc\.stripMine\(\{ want: \{ iron: 20 \} \}\)/);
  assert.match(note, /mc\.mine is for an ore in sight or a block in the way\.$/);
  assert.equal(mineNote(6, view({ cobblestone: 17 })), null, "z9v-s6 at 2.5 min: 16 stone by mc.mine for its stone tools, 1 cobblestone carried before");
  assert.equal(mineNote(9, view({ cobblestone: 200 }, "Dig out a room for the base")), null);
});

test("9w: rockDigCounter counts a program's plain rock only, says the note once at the 6th, and a new program counts anew", () => {
  const bot = fakeBot({ cobblestone: 201 });
  setTaskStep(bot, () => STEP);
  const dig = rockDigCounter(bot);
  // z9v-s6's turn 34 (19.0 min): its loop dug stone and met lapis; the 6th stone says it.
  const said: Array<string | null> = ["stone", "stone", "lapis_ore", "granite", "stone", undefined, "cobblestone", "stone", "andesite", "stone", "stone", "stone"].map((n) => dig(n));
  const at = said.flatMap((s, i) => (s ? [i] : []));
  assert.deepEqual(at, [8], "the 6th plain rock (stone, stone, granite, stone, stone, andesite) and no other");
  // A doorway (2) and a block in the way: no note.
  const door = rockDigCounter(bot);
  assert.equal(door("stone"), null);
  assert.equal(door("stone"), null);
  assert.equal(door("iron_ore"), null);
  // The next program counts anew.
  const next = rockDigCounter(bot);
  const again = Array.from({ length: 7 }, () => next("deepslate")).filter(Boolean);
  assert.equal(again.length, 1);
  // The stack reached only after the 6th: the note at the first dig that holds it.
  const poor = fakeBot({ cobblestone: 124 });
  setTaskStep(poor, () => STEP);
  const late = rockDigCounter(poor);
  for (let i = 0; i < 7; i++) assert.equal(late("stone"), null);
  (poor.inventory.slots as unknown as Array<{ name: string; count: number } | null>)[10] = { name: "cobblestone", count: 4 };
  assert.ok(late("stone"), "128 carried now");
  assert.equal(late("stone"), null, "once");
});

/** A bot with the inventory given (the main inventory's slots from 9) and the 1.21.11 registry. */
function fakeBot(items: Record<string, number>): Bot {
  const slots: Array<{ name: string; count: number } | null> = Array.from({ length: 46 }, () => null);
  let i = 9;
  for (const [name, count] of Object.entries(items)) slots[i++] = { name, count };
  return { registry, inventory: { slots } } as unknown as Bot;
}
