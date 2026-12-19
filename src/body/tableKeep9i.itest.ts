// Server test of round 9i (crafting.ts TableKeep). The owner's word (2026-11-24): crafting several things in a row, the
// bot is not to dig its table up after each one; it leaves it standing and takes it back after the last craft. A
// program crafting 4 table items in a row (planks and sticks in the grid between) with the table carried: on the line
// the table was set down and dug up 4 times (about 4.4 s a dig); now once each, after the last craft, at the program's
// end, and the table is carried again. The take-back on a cut is the unit test's (crafting.test.ts).
// Run with: npx tsx tools/coordinator/lockrun.ts <n> "9i keep" --limit 15 -- npx tsx --test --test-concurrency=1 src/body/tableKeep9i.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Block } from "prismarine-block";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const carried = (): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
};

before(async () => {
  arena = await openArena("TableKeepBot");
});

after(async () => {
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  await arena.reset();
});

describe("crafts in a row keep the table set down for them (9i)", () => {
  test("a program crafting 4 table items in a row with the carried table: set down once, dug once after the last, carried again", { timeout: 120000 }, async (t) => {
    // 20f (woodReserve.ts cutsPickaxeWood): a third log, so the shield's 6 planks are not the program's last wood (two pickaxes'
    // sticks are kept from the model's crafts); it is carried after.
    for (const [item, n] of [["crafting_table", 1], ["oak_log", 3], ["cobblestone", 5], ["iron_ingot", 4]] as const) await h.give(item, n);
    // The table's placings (a crafting_table block appearing) and digs (cook.ts digBack's note), counted as they happen.
    let placings = 0;
    const digs: number[] = [];
    const onBlock = (old: Block | null, now: Block): void => {
      if (now?.name === "crafting_table" && old?.name !== "crafting_table") placings += 1;
    };
    const onNote = (data: { dug?: string; mineMs?: number }): void => {
      if (data?.dug === "crafting_table") digs.push(data.mineMs ?? 0);
    };
    arena.bot.on("blockUpdate", onBlock);
    arena.bot.on("cook_watch" as never, onNote as never);
    const code = [
      'await mc.craft("oak_planks", 8);',
      'await mc.craft("stick", 4);',
      'await mc.craft("stone_pickaxe");',
      'await mc.craft("stone_sword");',
      'await mc.craft("shield");',
      'await mc.craft("bucket");',
      "return mc.inventory();"
    ].join("\n");
    let out: Awaited<ReturnType<Arena["body"]["runProgram"]>>;
    try {
      out = await arena.body.runProgram(code, { timeoutMs: 90000 });
    } finally {
      arena.bot.removeListener("blockUpdate", onBlock);
      arena.bot.removeListener("cook_watch" as never, onNote as never);
    }
    const said = out.events.flatMap((e) => (e.type === "reflex" && e.name === "station" ? [e.detail] : []));
    const placed = out.events.flatMap((e) => (e.type === "placed" ? [e.block] : []));
    const standing = arena.bot.findBlocks({ matching: arena.bot.registry.blocksByName.crafting_table.id, maxDistance: 12, count: 4 });
    t.diagnostic(JSON.stringify({ seconds: out.durationMs / 1000, placings, digs: digs.length, digMs: digs, status: out.status, error: out.error, value: out.value, carried: carried(), standing: standing.length, said, placed }));
    assert.equal(out.status, "ok", JSON.stringify(out.error));
    const want = { oak_log: 1, stone_pickaxe: 1, stone_sword: 1, shield: 1, bucket: 1, stick: 1, crafting_table: 1 };
    assert.deepEqual(carried(), want, "every item made, the table carried again");
    assert.deepEqual(out.value, want, "the program's own mc.inventory() counts the table kept standing as carried");
    assert.equal(placings, 1, "the table set down once for the 4 crafts");
    assert.equal(digs.length, 1, "and dug up once, after the last");
    assert.equal(standing.length, 0, "none left standing");
    assert.deepEqual(placed, [], "memory hears of no table left");
    assert.equal(said.length, 2, said.join("\n"));
    assert.match(said[0], /^mc\.craft\("stone_pickaxe"\): no crafting table near: set down the one carried at \(.+\), crafted 1 stone_pickaxe at it, and left it standing for the crafts after it \(taken back after the last\)$/);
    assert.match(said[1], /^the crafting table set down at \(.+\) for 4 crafts in a row: took it back after the last \(the program's end\)$/);
  });
});
