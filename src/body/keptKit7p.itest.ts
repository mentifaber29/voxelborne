// Round 7p, the kept kit on the server (docs/phases/7p.md, section 6; the owner's word of 2026-11-22: a spare pickaxe
// always carried, armour replaced before it breaks). z1o-open-s7 (b06a5eb), the best run so far, was without any
// pickaxe 70 of its 294 minutes after its iron one broke at 37, and died with its armour at 5 to 23 %.
//  1. a stone pickaxe at 25 of its 131 uses (19 %), 16 cobblestone, sticks and a crafting table near, the reflexes on:
//     a quiet moment, then one program mines a wall of 30 stone, then another quiet moment. On the line the pickaxe
//     breaks at the 25th and the rest is not mined, no pickaxe after; since 7p a spare is made in the first quiet
//     moment, used once the first goes under 15 %, the wall mined, a spare in hand, and a new spare made after.
//  2. an iron helmet and iron boots at 3 % worn, 9 iron ingots and a crafting table: new ones made and put on between
//     programs; a golden helmet at 5 % and 5 gold ingots: a new golden one; iron boots at 3 % with 1 ingot and 3 raw
//     iron: none made, the status says what is worn, how much is left and what a new one needs.
// Needs a running server (MC_SERVER, under lockrun).
import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("KeptKitBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The share of its uses an item has left (tools.ts's usesLeftShare, here so that the line runs this file too). */
const usesLeftShare = (item: { maxDurability?: number; durabilityUsed?: number }): number => ((item.maxDurability ?? 0) > 0 ? Math.max(0, item.maxDurability! - (item.durabilityUsed ?? 0)) / item.maxDurability! : 1);
/** tools.ts's WORN_TOOL. */
const WORN_TOOL = 0.15;
const reflexLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
/** The pickaxes carried, each with its share of uses left. */
const pickaxes = (): Array<{ name: string; left: number }> =>
  arena.bot.inventory
    .items()
    .filter((i) => i.name.endsWith("_pickaxe"))
    .map((i) => ({ name: i.name, left: Math.round(usesLeftShare(i) * 1000) / 1000 }));
const slotLeft = (slot: number): { name: string | null; left: number } => {
  const item = arena.bot.inventory.slots[slot];
  return { name: item?.name ?? null, left: item ? Math.round(usesLeftShare(item) * 1000) / 1000 : 0 };
};
/** Waits until the reflexes have been quiet (no reaction) for `ms` in a row, or `max`. */
async function quiet(ms: number, max: number): Promise<void> {
  const until = Date.now() + max;
  let since = Date.now();
  while (Date.now() < until) {
    if (arena.body.reflexes.reacting !== null) since = Date.now();
    else if (Date.now() - since >= ms) return;
    await sleep(200);
  }
}

describe("a spare pickaxe always carried", () => {
  test("a stone pickaxe at 25 uses, a wall of 30 stone mined: the spare used once it is worn, a new spare made after", async (t: TestContext) => {
    await arena.reset();
    const table = arena.at(-2, 0, 2);
    await ow(`setblock ${table.x} ${table.y} ${table.z} minecraft:crafting_table`);
    // The wall: 15 long, 2 high, 3 east of the bot.
    const w0 = arena.at(3, 0, -7);
    await ow(`fill ${w0.x} ${w0.y} ${w0.z} ${w0.x} ${w0.y + 1} ${w0.z + 14} minecraft:stone`);
    await arena.cmd("give {bot} minecraft:stone_pickaxe[damage=106] 1");
    for (const [item, n] of [["cobblestone", 16], ["stick", 4], ["stone_sword", 1], ["cooked_beef", 8]] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
    await eventually(() => pickaxes().length === 1 && inventoryCount(arena.bot, "stick") === 4, "the kit", 8000);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    let out: Awaited<ReturnType<Arena["body"]["runProgram"]>> | undefined;
    const before0 = pickaxes();
    let beforeProgram: Array<{ name: string; left: number }> = [];
    let afterProgram: Array<{ name: string; left: number }> = [];
    let held = "";
    try {
      // A quiet moment between programs (the body's early kit looks every 5 s).
      await sleep(8000);
      await quiet(2000, 20000);
      beforeProgram = pickaxes();
      const cells = [];
      for (let dz = 0; dz <= 14; dz++) for (const dy of [1, 0]) cells.push({ x: w0.x, y: w0.y + dy, z: w0.z + dz });
      out = await arena.body.runProgram(`const cells = ${JSON.stringify(cells)}; let n = 0; for (const c of cells) { await mc.mine(c); n++; } return n;`, { timeoutMs: 150000 });
      afterProgram = pickaxes();
      held = `${arena.bot.heldItem?.name ?? "nothing"} ${arena.bot.heldItem ? usesLeftShare(arena.bot.heldItem).toFixed(2) : ""}`;
      // The next quiet moment.
      await sleep(8000);
      await quiet(2000, 20000);
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const end = pickaxes();
    const lines = reflexLines(cursor).filter((l) => /^early_gear/.test(l));
    t.diagnostic(`pickaxes at the start ${JSON.stringify(before0)}, before the program ${JSON.stringify(beforeProgram)}, after it ${JSON.stringify(afterProgram)} (held ${held}), at the end ${JSON.stringify(end)}; the program: ${out?.status} ${JSON.stringify(out?.value ?? out?.error).slice(0, 300)}\n  ${lines.join("\n  ")}`);
    assert.equal(out?.status, "ok", `the wall not mined: ${JSON.stringify(out?.error)}`);
    assert.equal(out?.value, 30);
    assert.ok(beforeProgram.filter((p) => p.left >= WORN_TOOL).length >= 2, `a spare before the program: ${JSON.stringify(beforeProgram)}`);
    assert.match(held, /^stone_pickaxe/, `the spare in hand: ${held}`);
    assert.ok(end.filter((p) => p.name === "stone_pickaxe" && p.left >= WORN_TOOL).length >= 2, `two not worn at the end: ${JSON.stringify(end)}`);
    assert.ok(lines.filter((l) => /a stone_pickaxe made/.test(l)).length >= 2, lines.join(" | "));
  });
});

describe("armour replaced before it breaks", () => {
  /** The arena, a crafting table near, the pieces worn as given ([slot, item with its damage]), what is carried. */
  async function wearing(pieces: Array<[string, string]>, carried: Array<[string, number]>): Promise<void> {
    await arena.reset();
    const table = arena.at(-2, 0, 2);
    await ow(`setblock ${table.x} ${table.y} ${table.z} minecraft:crafting_table`);
    for (const [slot, item] of pieces) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
    for (const [item, n] of carried) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
    // A shield in the off hand and two stone pickaxes: nothing else for the quiet moment to make.
    await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
    await arena.cmd("give {bot} minecraft:stone_pickaxe 2");
    await eventually(() => pieces.every(([slot]) => arena.bot.inventory.slots[{ head: 5, chest: 6, legs: 7, feet: 8 }[slot as "head"]] !== null) && arena.bot.inventory.slots[45]?.name === "shield", "worn", 8000);
    await sleep(500);
  }

  test("an iron helmet and iron boots at 3 %, 9 iron ingots: new ones made and worn between programs", async (t: TestContext) => {
    await wearing(
      [
        ["head", "iron_helmet[damage=160]"],
        ["feet", "iron_boots[damage=190]"]
      ],
      [["iron_ingot", 9], ["stone_sword", 1]]
    );
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    try {
      await eventually(() => slotLeft(5).left > 0.9 && slotLeft(8).left > 0.9, "new pieces worn", 40000).catch(() => undefined);
      await quiet(1500, 15000);
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const lines = reflexLines(cursor).filter((l) => /^early_gear/.test(l));
    t.diagnostic(`head ${JSON.stringify(slotLeft(5))}, feet ${JSON.stringify(slotLeft(8))}, iron ingots ${inventoryCount(arena.bot, "iron_ingot")}, helmets carried ${inventoryCount(arena.bot, "iron_helmet")}, boots carried ${inventoryCount(arena.bot, "iron_boots")}; ${lines.join(" | ")}`);
    assert.deepEqual(slotLeft(5), { name: "iron_helmet", left: 1 });
    assert.deepEqual(slotLeft(8), { name: "iron_boots", left: 1 });
    assert.equal(inventoryCount(arena.bot, "iron_ingot"), 0);
    assert.ok(lines.some((l) => /iron_helmet worn down to 3 %/.test(l) && /iron_boots worn down to 3 %/.test(l)), lines.join(" | "));
  });

  test("a golden helmet at 5 % and 5 gold ingots (6 iron ingots too): a new golden helmet (the Nether's gate), not an iron one", async (t: TestContext) => {
    await wearing([["head", "golden_helmet[damage=73]"]], [["gold_ingot", 5], ["iron_ingot", 6], ["stone_sword", 1]]);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    try {
      await eventually(() => slotLeft(5).left > 0.9, "a new helmet worn", 40000).catch(() => undefined);
      await quiet(1500, 15000);
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const lines = reflexLines(cursor).filter((l) => /^early_gear/.test(l));
    t.diagnostic(`head ${JSON.stringify(slotLeft(5))}, gold ${inventoryCount(arena.bot, "gold_ingot")}, iron ${inventoryCount(arena.bot, "iron_ingot")}; ${lines.join(" | ")}`);
    assert.deepEqual(slotLeft(5), { name: "golden_helmet", left: 1 });
    assert.equal(inventoryCount(arena.bot, "gold_ingot"), 0);
    // The iron is the budget's (7p: an iron pickaxe of it, ironBudget.ts), never an iron helmet for the golden head.
    assert.equal(inventoryCount(arena.bot, "iron_helmet"), 0, "no iron helmet");
  });

  test("iron boots at 3 % with 1 iron ingot and 3 raw iron: none made, the status says what is worn and what it needs", async (t: TestContext) => {
    await wearing([["feet", "iron_boots[damage=190]"]], [["iron_ingot", 1], ["raw_iron", 3], ["stone_sword", 1]]);
    arena.body.reflexes.start();
    let kit = "";
    try {
      await sleep(7000);
      await quiet(1500, 15000);
      const out = await arena.body.runProgram("return mc.observe().kit ?? null;", { timeoutMs: 10000 });
      kit = String(out.value ?? "");
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    t.diagnostic(`feet ${JSON.stringify(slotLeft(8))}; kit line: ${kit}`);
    assert.equal(slotLeft(8).name, "iron_boots");
    assert.ok(slotLeft(8).left < 0.05, "the worn boots still on");
    assert.match(kit, /iron_boots 3 % left: a new one needs 4 iron_ingot \(1 carried, smelt raw_iron \(3 carried\)\)/);
  });
});
