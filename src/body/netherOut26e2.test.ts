// Round 26e2 (docs/phases/26e2.md): the FOOD OUT reading counts the meals in the body's own cook. z26f (snapshot of 94a8e02d,
// test server 6) at 163.66 min, 1,134 blocks from its portal in the Nether: 15 cooked meals (13 beef, 2 mutton) and 4 raw
// porkchops carried with a furnace and 22 coal, the Nether food watch cutting the pearl hunt to cook them; the result said
// "FOOD OUT: 15 meals, under the mark of 16", the model walked 1,134 blocks back, and 13h's gate at the portal refused it ("the
// kit and food are fine (16 meals)"). The cook's meals (netherFoodWatch.ts cookMealsFrom, cookMealsOf), the reading and its words
// (netherOut.ts), the latch's let-go, and the gate and the fortress lock for a real shortage, as before. Pure, no server.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { renderObservation } from "../brain/render";
import { fortressFoodKnobs } from "./bastion";
import { setEndRun } from "./bowLock";
import { forgetCooking, takeUpAtStation, type CookLoad } from "./cook";
import { exitRefusalOf, exitReadingOf, exitRefused, usedUp } from "./netherExit";
import { cookMealsFrom, cookMealsOf, netherFoodKnobs, type CookMealsState } from "./netherFoodWatch";
import { cookingMeals, forgetOutLatch, outCookKnobs, outLatched, outLine, outReadingOf, outStopOf, outWhy, underMark } from "./netherOut";
import type { Observation } from "./observe";
import { noteNetherArrival } from "./warpedForest";

/** z26f's inventory at 163.66 (the result's line; the armour worn and the shield in the off hand among it). */
const Z26F: Record<string, number> = {
  netherrack: 265, coal: 22, gold_nugget: 14, cooked_beef: 13, arrow: 12, spruce_planks: 9, blaze_rod: 7, flint: 4, iron_ingot: 4, oak_log: 4,
  porkchop: 4, shield: 2, bone: 2, cooked_mutton: 2, nether_wart_block: 2, bow: 1, cobbled_deepslate: 1, crafting_table: 1, crimson_roots: 1,
  diamond_sword: 1, flint_and_steel: 1, furnace: 1, iron_helmet: 1, iron_pickaxe: 1, leather: 1, soul_sand: 1, spruce_boat: 1, stone_sword: 1, string: 1, water_bucket: 1
};
/** z26f's portal of the visit and its place at 163.66. */
const PORTAL = new Vec3(-33, 43, -16);
const AT = new Vec3(208.5, 62, -1123.6);

/** The trace's FOOD OUT line at 163.66 (run-01.jsonl, turn 229's result), word for word. */
const TRACE_LINE =
  "FOOD OUT: 15 meals, under the mark of 16 (the surface's 6 and one for each 80 blocks of the way back). Go out for food now, not at 0: walk to the portal at (-33, 43, -16), 1134 blocks south (mc.goTo it), mc.enterPortal() lets you out, then mc.gatherFood() at the surface with no meals given (it goes on to 64), about 52 at the least before you come back for the 14 pearls still to get (1134 blocks from the portal: 16 to get back out from there, 14.2 for the way in, about 21 for the pearls; with the gate's 16 the food runs out before them); a lone hoglin or a brown and a red mushroom in sight on the way the body takes itself; then back for the rest.";

/** A bot in the Nether at `at` carrying `items`, the armour of z26f worn (slots 5 to 8, the shield in the off hand), the visit's portal noted. */
function fakeBot(items: Record<string, number>, at: Vec3 = AT, portal: Vec3 | null = PORTAL): Bot & EventEmitter {
  const bot = new EventEmitter() as unknown as Bot & EventEmitter;
  const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
  slots[5] = { name: "golden_helmet", count: 1 };
  slots[6] = { name: "iron_chestplate", count: 1 };
  slots[7] = { name: "iron_leggings", count: 1 };
  slots[8] = { name: "iron_boots", count: 1 };
  slots[45] = { name: "shield", count: 1 };
  let i = 9;
  for (const [name, count] of Object.entries(items)) if (count > 0) slots[i++] = { name, count };
  Object.assign(bot, { username: "Toby", game: { dimension: "minecraft:the_nether" }, entity: { position: at, onGround: true, velocity: new Vec3(0, 0, 0), height: 1.8 }, inventory: { slots, items: () => slots.filter(Boolean) }, health: 20, food: 20, entities: {}, players: {} });
  if (portal) noteNetherArrival(bot, portal);
  return bot;
}

/** The items carried now with `name` set to `count` (0 takes it out). */
function setItem(bot: Bot, name: string, count: number): void {
  const slots = bot.inventory.slots as Array<{ name: string; count: number } | null>;
  const i = slots.findIndex((s, n) => n >= 9 && n < 45 && s?.name === name);
  if (i >= 0) slots[i] = count > 0 ? { name, count } : null;
  else if (count > 0) slots[slots.findIndex((s, n) => n >= 9 && n < 45 && s === null)] = { name, count };
}

/** z26f's cook as its trace has it (cook_watch at 163.686): the 4 porkchops in the carried furnace, placed, 4 items of coal's fuel. */
function z26fLoad(at: Vec3 = AT): CookLoad {
  return { at: { x: Math.floor(at.x), y: Math.floor(at.y), z: Math.floor(at.z) - 1 }, dimension: "the_nether", kind: "furnace", ours: true, input: "porkchop", count: 4, taken: 0, since: Date.now(), inAtSince: 4, fuelItems: 4 };
}

/** The observation as observe.ts gives it, its FOOD OUT line from outLine (observe.ts foodOutOf), the rest a calm Nether. */
function observed(bot: Bot): Observation {
  const line = outLine(bot);
  return { position: { x: AT.x, y: AT.y, z: AT.z }, dimension: "the_nether", time: { ticks: 6000, phase: "day" }, health: 20, food: 20, oxygen: 20, inWater: false, burning: false, onGround: true, heldItem: null, armor: {}, inventory: {}, freeSlots: 1, tools: [], blocks: [], entities: [], ...(line ? { foodOut: line } : {}) } as unknown as Observation;
}

afterEach(() => {
  outCookKnobs.on = true;
  netherFoodKnobs.watch = "on";
  netherFoodKnobs.retry = "guarded";
});

const state = (inventory: Record<string, number>, more: Partial<CookMealsState> = {}): CookMealsState => ({ inventory, load: null, starting: null, watch: "on", held: false, ...more });

test("26e2 the cook's meals (pure): z26f's 4 raw porkchops with a furnace and coal, the load in the furnace, and what the watch's cook does not take", () => {
  assert.deepEqual(cookMealsFrom(state(Z26F)), { load: 0, raw: 4 }, "163.66: the 4 raw porkchops, the furnace and 22 coal carried");
  const placed = { ...Z26F, porkchop: 0, furnace: 0 };
  assert.deepEqual(cookMealsFrom(state(placed, { load: { input: "porkchop", items: 4, kind: "furnace" } })), { load: 4, raw: 0 }, "163.69 to 164.14: the 4 in the placed furnace");
  assert.deepEqual(cookMealsFrom(state({ ...placed, porkchop: 2 }, { load: { input: "porkchop", items: 2, kind: "furnace" } })), { load: 2, raw: 2 }, "the raw carried beside the load: its station is there");
  assert.deepEqual(cookMealsFrom(state({ ...Z26F, furnace: 0 })), { load: 0, raw: 0 }, "no furnace or smoker carried and not 8 stone for one: the watch cannot cook it");
  assert.deepEqual(cookMealsFrom(state({ ...Z26F, furnace: 0, cobblestone: 8 })), { load: 0, raw: 4 }, "8 cobblestone and the table carried: a furnace made");
  assert.deepEqual(cookMealsFrom(state({ ...Z26F, coal: 0 })), { load: 0, raw: 0 }, "no fuel (z26f's wood is under the reserve's 32 planks: none of it burns)");
  assert.deepEqual(cookMealsFrom(state({ ...Z26F, porkchop: 0, beef: 3, mutton: 2, potato: 1 })), { load: 0, raw: 6 }, "every raw food the cook takes: a meal each cooked");
  assert.deepEqual(cookMealsFrom(state({ ...Z26F, coal: 1, porkchop: 12 })), { load: 0, raw: 8 }, "as far as the fuel carried cooks: a coal 8");
  assert.deepEqual(cookMealsFrom(state(Z26F, { watch: "off" })), { load: 0, raw: 0 }, "the watch off (its line): the raw not taken between programs");
  assert.deepEqual(cookMealsFrom(state(Z26F, { held: true })), { load: 0, raw: 0 }, "the cook held as fruitless: not taken now");
  assert.deepEqual(cookMealsFrom(state(placed, { watch: "off", load: { input: "porkchop", items: 4, kind: "furnace" } })), { load: 4, raw: 0 }, "a load under way counts whatever the watch");
  assert.deepEqual(cookMealsFrom(state(placed, { load: { input: "raw_iron", items: 4, kind: "furnace" } })), { load: 0, raw: 0 }, "an ore's load is no food");
  // The start under way (cook.ts cookStarting): the drill's first fix arm read FOOD OUT for 0.8 s between the plan and the load.
  assert.deepEqual(cookMealsFrom(state({ ...Z26F, furnace: 0 }, { starting: Z26F })), { load: 4, raw: 0 }, "the furnace set down, the porkchops still carried: what the start was given");
  assert.deepEqual(cookMealsFrom(state(placed, { starting: Z26F })), { load: 4, raw: 0 }, "the porkchops in the furnace, its load not set yet: the same 4");
  assert.deepEqual(cookMealsFrom(state(placed, { starting: Z26F, watch: "off", held: true })), { load: 4, raw: 0 }, "a start under way counts whatever the watch");
  assert.deepEqual(cookMealsFrom(state({ ...placed, porkchop: 2 }, { starting: Z26F, load: { input: "porkchop", items: 2, kind: "furnace" } })), { load: 2, raw: 2 }, "its load set: the load and the raw carried, the start no more");
  assert.deepEqual(cookMealsFrom(state(placed, { starting: { ...Z26F, coal: 0 } })), { load: 0, raw: 0 }, "a start with no fuel carried cooks nothing");
  assert.equal(cookingMeals({ load: 4, raw: 2 }), 6);
  assert.equal(cookingMeals({ load: 4, raw: 2 }, false), 0, "the knob off: the line");
  assert.equal(cookingMeals(null), 0);
  assert.equal(underMark({ meals: 15, mark: 16, cooking: 4 }), false);
  assert.equal(underMark({ meals: 15, mark: 16, cooking: 0 }), true);
  assert.equal(underMark({ meals: 15, mark: 16 }), true, "no cook given: the cooked alone, as before");
  assert.equal(underMark({ meals: 12, mark: 16, cooking: 4 }), false, "the mark itself is kept");
});

test("26e2 the words: the cook's meals named only where they count; else word for word as before", () => {
  assert.equal(outWhy({ meals: 15, mark: 16, way: 1134 }), "food: 15 meals left, under the mark of 16 kept for the way back (1134 blocks to the portal) and the surface's 6");
  assert.equal(outWhy({ meals: 15, mark: 16, way: 1134, cooking: 0 }), "food: 15 meals left, under the mark of 16 kept for the way back (1134 blocks to the portal) and the surface's 6");
  assert.equal(outWhy({ meals: 15, mark: 16, way: 1134, cooking: 4 }), null, "15 and 4 in the cook: not under 16");
  assert.equal(outWhy({ meals: 10, mark: 16, way: 1134, cooking: 4 }), "food: 10 meals left and 4 in the body's cook, under the mark of 16 kept for the way back (1134 blocks to the portal) and the surface's 6");
});

test("26e2 z26f at 163.66: 15 meals with 4 raw porkchops in the cook: no FOOD OUT, no stop, no latch; the line said FOOD OUT word for word as the trace", () => {
  const bot = fakeBot(Z26F);
  const r = outReadingOf(bot);
  assert.equal(r?.way, 1134);
  assert.equal(r?.mark, 16);
  assert.equal(r?.meals, 15);
  assert.equal(r?.cooking, 4);
  assert.equal(outLine(bot), "", "no FOOD OUT");
  assert.equal(outStopOf(bot), null, "the hunt and the searches not stopped for food");
  assert.equal(outLatched(bot), null, "nothing latched: no exit for food, no fortress lock for food");
  assert.doesNotMatch(renderObservation(observed(bot)), /FOOD OUT/, "the rendered observation has no FOOD OUT line");
  // The line (the knob off): the trace's own line, word for word.
  outCookKnobs.on = false;
  const line = fakeBot(Z26F);
  assert.equal(outLine(line), TRACE_LINE);
  assert.match(renderObservation(observed(line)), /\nFOOD OUT: 15 meals, under the mark of 16 /, "rendered as the model read it");
  assert.match(outStopOf(line) ?? "", /^food: 15 meals left, under the mark of 16 kept for the way back \(1134 blocks to the portal\)/);
  assert.deepEqual(outLatched(line), { mark: 16 });
});

test("26e2 z26f's cook under way (163.69 to 164.14: the 4 porkchops in the placed furnace) and after its cut (164.17: 17 meals, 2 raw)", () => {
  const bot = fakeBot({ ...Z26F, porkchop: 0, furnace: 0 });
  try {
    assert.equal(takeUpAtStation(bot, z26fLoad()), true, "the load under way");
    assert.deepEqual(cookMealsOf(bot), { load: 4, raw: 0 });
    assert.equal(outReadingOf(bot)?.cooking, 4);
    assert.equal(outLine(bot), "");
    assert.equal(outLatched(bot), null);
    // The line: FOOD OUT while the porkchops cook.
    outCookKnobs.on = false;
    assert.match(outLine(bot), /^FOOD OUT: 15 meals, under the mark of 16 /);
  } finally {
    forgetCooking(bot);
  }
  // The model's walk cut the cook: 2 cooked taken out, 2 raw back, the furnace dug back. 17 meals: no line in either arm.
  for (const on of [true, false]) {
    outCookKnobs.on = on;
    const after = fakeBot({ ...Z26F, porkchop: 2, cooked_porkchop: 2 });
    assert.equal(outLine(after), "", `17 meals, knob ${on}`);
    assert.equal(outLatched(after), null);
  }
});

test("26e2 15 meals with nothing cooking: FOOD OUT as before, word for word", () => {
  const none = { ...Z26F, porkchop: 0 };
  const fix = outLine(fakeBot(none));
  outCookKnobs.on = false;
  assert.equal(fix, outLine(fakeBot(none)), "the same line with the knob on and off");
  assert.equal(fix, TRACE_LINE, "the trace's line");
  outCookKnobs.on = true;
  // Raw meat the watch's cook cannot take: no furnace and no stone for one, or no fuel, or the watch off: out as before.
  for (const [what, items] of [["no furnace", { ...Z26F, furnace: 0 }], ["no fuel", { ...Z26F, coal: 0 }]] as const) {
    const bot = fakeBot(items);
    assert.equal(outReadingOf(bot)?.cooking, 0, what);
    assert.equal(outLine(bot), TRACE_LINE, what);
    assert.deepEqual(outLatched(bot), { mark: 16 }, what);
  }
  netherFoodKnobs.watch = "off";
  assert.equal(outLine(fakeBot(Z26F)), TRACE_LINE, "the watch off: the raw not taken");
});

test("26e2 latched, then back to 17: let go; and let go once the body's cook takes the raw meat (the line: only once it is cooked)", () => {
  for (const on of [true, false]) {
    outCookKnobs.on = on;
    const bot = fakeBot({ ...Z26F, porkchop: 0 });
    assert.deepEqual(outLatched(bot), { mark: 16 }, `15 meals, nothing cooking, knob ${on}: latched`);
    // Walked 300 blocks toward the portal: the mark there 16 still (834 blocks); the latch kept.
    setItem(bot, "cooked_porkchop", 2);
    assert.equal(outLatched(bot), null, `17 meals: let go, knob ${on}`);
    assert.equal(outLine(bot), "");
  }
  // The latch, then 4 raw porkchops picked up (a hoglin's), the furnace and coal carried: the fix lets go at once, the line holds it.
  for (const on of [true, false]) {
    outCookKnobs.on = on;
    const bot = fakeBot({ ...Z26F, porkchop: 0 });
    assert.deepEqual(outLatched(bot), { mark: 16 });
    setItem(bot, "porkchop", 4);
    if (on) assert.equal(outLatched(bot), null, "the fix: 15 and 4 in the cook, let go");
    else assert.deepEqual(outLatched(bot), { mark: 16 }, "the line: latched until they are cooked");
    forgetOutLatch(bot);
  }
});

test("26e2 a real shortage: FOOD OUT, the latch, the gate's way out and the fortress lock as before", () => {
  // 10 cooked meals and 4 raw porkchops, 1,134 blocks from the portal: 14 with the cook's, under the mark of 16.
  const short = { ...Z26F, cooked_beef: 8 };
  for (const on of [true, false]) {
    outCookKnobs.on = on;
    const bot = fakeBot(short);
    setEndRun(bot, true);
    const line = outLine(bot);
    if (on) assert.match(line, /^FOOD OUT: 10 meals and 4 in the body's cook, under the mark of 16 \(the surface's 6 and one for each 80 blocks of the way back\)\. Go out for food now, not at 0: walk to the portal at \(-33, 43, -16\), 1134 blocks south/);
    else assert.match(line, /^FOOD OUT: 10 meals, under the mark of 16 \(the surface's 6/);
    assert.match(outStopOf(bot) ?? "", on ? /^food: 10 meals left and 4 in the body's cook, under the mark of 16/ : /^food: 10 meals left, under the mark of 16/);
    const latched = outLatched(bot);
    assert.deepEqual(latched, { mark: 16 }, `latched, knob ${on}`);
    // 19e's fortress lock reads the latch (bastion.ts fortressZonesOn: fortressFoodKnobs.lock && outLatched(bot) !== null).
    assert.equal(fortressFoodKnobs.lock && latched !== null, true, "the fortress locked for food");
    // 13h's gate at the portal: the food's exception at the latched mark, the way out open.
    bot.entity.position = new Vec3(-32.5, 43, -15.5);
    assert.deepEqual(outLatched(bot), { mark: 16 }, "the latch kept at the portal (the mark there 6)");
    assert.equal(exitRefusalOf(bot), null, `the way out open at the portal, knob ${on}`);
    const view = { worn: { head: "golden_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" }, items: short };
    assert.equal(usedUp({ ...exitReadingOf(view, "the_nether", false), outMark: 16 }), "10 meals, under the mark of 16 for the way back");
  }
  // 13h's own 6 at the portal counts the cooked alone: 5 cooked and 20 raw with a furnace and coal go out.
  outCookKnobs.on = true;
  const five = { ...Z26F, cooked_beef: 3, porkchop: 20 };
  const bot = fakeBot(five, new Vec3(-32.5, 43, -15.5));
  setEndRun(bot, true);
  assert.equal(outLine(bot), "", "at the portal: 5 and 20 in the cook, over the mark there");
  assert.equal(exitRefusalOf(bot), null, "the gate's own 6 meals: out");
});

test("26e2 z26f at the portal (185.57, 16 meals): the gate refuses, as it did; with the fix no FOOD OUT had sent it there", () => {
  const bot = fakeBot({ ...Z26F, cooked_beef: 13, cooked_mutton: 1, cooked_porkchop: 2, porkchop: 0 }, new Vec3(-32.5, 43, -15.5));
  setEndRun(bot, true);
  const refusal = exitRefusalOf(bot);
  // The trace's said "0 of 12"; the least is 14 since pearl1.
  assert.match(refusal ?? "", /^Not out of the Nether: its work is open \(ender pearls 0 of 14\) and the kit and food are fine \(16 meals\)/, "the trace's refusal");
  // At 163.66 with the fix: no latch, and the gate there would refuse too: the line and the gate agree.
  const far = fakeBot(Z26F);
  setEndRun(far, true);
  assert.equal(outLine(far), "");
  assert.match(exitRefusalOf(far) ?? "", /the kit and food are fine \(15 meals\)/);
  // The line: FOOD OUT at 163.66 and the gate open there (the latch); gone, and the gate refusing, once the cook brought 17.
  outCookKnobs.on = false;
  const line = fakeBot(Z26F);
  setEndRun(line, true);
  assert.notEqual(outLine(line), "");
  assert.equal(exitRefusalOf(line), null);
});
