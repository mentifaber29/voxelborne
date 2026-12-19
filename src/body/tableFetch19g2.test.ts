// Round 19g2 (docs/phases/19g2.md, tableKit.ts): a table left by a cut is fetched, only with none carried. 19g's open point 1:
// 9i's take-back cut by a reflex (z19a-s1 at 313.96 min, the defend reflex at the program's end: "left it standing (cut while
// digging it; remembered)") left the table standing and nothing went back for it. The owner's word (2026-12-04): fetch
// it when it is near (about 16 blocks) and there is no danger, but only when no crafting table is in the inventory now.
// The pure parts: which left table to fetch, the note a cut makes, where in a program the fetch acts, the early outs of the fetch
// on the bot, the words. The server test is tableFetch19g2.itest.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import type { ActionContext } from "./context";
import { fetchLeftTable, keepTablesFirst, leftTablesOf, noteLeftByCut, releaseTable, tableKeep } from "./crafting";
import { TABLE_FETCH_AGAIN_MS, TABLE_FETCH_NEAR, leftTableToFetch, tableFetchWords, tableKitKnobs, type LeftTable } from "./tableKit";

const FEET = { x: 15316.5, y: 26, z: 7140.5 };
const at = (x: number, y: number, z: number, dimension = "overworld"): LeftTable => ({ at: { x, y, z }, dimension });

test("19g2: the left table to fetch: none carried, in the bot's dimension, within 16, the nearest; with one carried none", () => {
  const view = { tables: 0, feet: FEET, dimension: "overworld", now: 1_000_000 };
  // z19a-s1 320.6 min's table in the shaft, a block off the feet.
  const shaft = at(15315, 27, 7140);
  assert.equal(leftTableToFetch([shaft], view, true).table, shaft);
  assert.match(leftTableToFetch([shaft], view, true).why, /^no crafting table carried, one a cut left 2 blocks away$/);
  // The owner's word: with a table carried the one left stands.
  assert.deepEqual(leftTableToFetch([shaft], { ...view, tables: 1 }, true), { table: null, why: "a crafting table carried: the one left stands" });
  assert.equal(leftTableToFetch([shaft], view, false).table, null, "the line: the fetch off");
  assert.equal(leftTableToFetch([], view, true).why, "no table left by a cut");
  // Another dimension, or beyond 16 (from the feet to the block's middle).
  assert.equal(leftTableToFetch([at(15315, 27, 7140, "the_nether")], view, true).why, "none left in this dimension");
  const far = at(Math.floor(FEET.x) + 17, 26, Math.floor(FEET.z));
  assert.match(leftTableToFetch([far], view, true).why, /^none within 16 \(the nearest 17 blocks away\)$/);
  const edge = at(Math.floor(FEET.x) + TABLE_FETCH_NEAR - 1, 26, Math.floor(FEET.z));
  assert.equal(leftTableToFetch([edge], view, true).table, edge, "15 off: fetched");
  // The nearest of two (313.96's at the surface is not near the shaft).
  const surface = at(15346, 121, 7196);
  const near = at(15320, 26, 7140);
  assert.equal(leftTableToFetch([surface, near, shaft], view, true).table, shaft);
  assert.equal(leftTableToFetch([surface], view, true).table, null);
});

test("19g2: a left table whose way was not found is not planned again for 20 s; the next nearest is", () => {
  const now = 5_000_000;
  const view = { tables: 0, feet: FEET, dimension: "overworld", now };
  const a = { ...at(15315, 27, 7140), noWayAt: now - 1000 };
  const b = at(15320, 26, 7140);
  assert.equal(leftTableToFetch([a], view, true).why, "no way found to it lately");
  assert.equal(leftTableToFetch([a, b], view, true).table, b);
  assert.equal(leftTableToFetch([a], { ...view, now: now - 1000 + TABLE_FETCH_AGAIN_MS }, true).table, a, "tried again after TABLE_FETCH_AGAIN_MS");
});

/** A bot and context: the block at every place, the inventory's slots, the signal (no dig: a dig needs a server). */
function fakeBot(opts: { block?: string; tables?: number; aborted?: boolean; dimension?: string } = {}) {
  const events: Array<Record<string, unknown>> = [];
  const controller = new AbortController();
  if (opts.aborted) controller.abort("reflex defend: zombie 3.4 blocks away");
  const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
  if (opts.tables) slots[36] = { name: "crafting_table", count: opts.tables };
  const blocks = new Map<string, string>();
  const bot = {
    game: { dimension: opts.dimension ?? "minecraft:overworld" },
    entity: { position: new Vec3(FEET.x, FEET.y, FEET.z) },
    blockAt: (p: Vec3) => ({ name: blocks.get(`${p.x},${p.y},${p.z}`) ?? opts.block ?? "crafting_table" }),
    inventory: { slots, items: () => slots.filter((s) => s !== null) }
  };
  const ctx = { bot, signal: controller.signal, hand: undefined, activity: { fighting: false }, report: (e: Record<string, unknown>) => events.push(e) } as unknown as ActionContext;
  return { bot, ctx, events, blocks };
}

test("19g2: a take-back cut leaves the table noted for the fetch (9i's and 19g's placed); one left in another dimension (no cut) is not", async () => {
  // z19a-s1 313.96 min: the defend reflex cut the take-back at the program's end.
  const cut = fakeBot({ aborted: true });
  const keep = tableKeep();
  keep.kept = { at: new Vec3(15346, 121, 7196), dimension: "overworld", crafts: 1 };
  assert.match((await releaseTable(cut.ctx, keep, "the program's end")) ?? "", /left it standing \(stopped; remembered\)/);
  assert.deepEqual(leftTablesOf(cut.bot as never), [{ at: { x: 15346, y: 121, z: 7196 }, dimension: "overworld" }]);
  // 19g's placed table, cut the same way: noted too, newest first.
  keep.kept = { at: new Vec3(15315, 27, 7140), dimension: "overworld", crafts: 1, by: "mc.place" };
  await releaseTable(cut.ctx, keep, "the program's end");
  assert.deepEqual(leftTablesOf(cut.bot as never).map((l) => l.at), [{ x: 15315, y: 27, z: 7140 }, { x: 15346, y: 121, z: 7196 }]);
  // Not a cut: left in the other dimension (the bot went through a portal) is remembered, not noted.
  const nether = fakeBot({ dimension: "minecraft:the_nether" });
  keep.kept = { at: new Vec3(1, 70, 2), dimension: "overworld", crafts: 2 };
  await releaseTable(nether.ctx, keep, "the program's end");
  assert.deepEqual(leftTablesOf(nether.bot as never), []);
  // The same place noted twice is one entry; at most 4 kept.
  const many = fakeBot();
  for (let i = 0; i < 6; i++) noteLeftByCut(many.bot as never, { x: i, y: 64, z: 0 }, "overworld");
  noteLeftByCut(many.bot as never, { x: 5, y: 64, z: 0 }, "overworld");
  assert.deepEqual(leftTablesOf(many.bot as never).map((l) => l.at.x), [5, 4, 3, 2]);
});

test("19g2: the fetch's early outs on the bot: a table carried, the knob off, the program cut: nothing done, the note kept; a table gone: forgotten", async () => {
  const carried = fakeBot({ tables: 1 });
  noteLeftByCut(carried.bot as never, { x: 15315, y: 27, z: 7140 }, "overworld");
  assert.equal(await fetchLeftTable(carried.ctx, "before mc.goTo"), null);
  assert.equal(leftTablesOf(carried.bot as never).length, 1, "a table carried: the one left stands, still noted");
  assert.deepEqual(carried.events, []);

  const off = fakeBot();
  noteLeftByCut(off.bot as never, { x: 15315, y: 27, z: 7140 }, "overworld");
  const was = tableKitKnobs.fetch;
  tableKitKnobs.fetch = false;
  try {
    assert.equal(await fetchLeftTable(off.ctx, "before mc.goTo"), null, "the line");
  } finally {
    tableKitKnobs.fetch = was;
  }
  const cut = fakeBot({ aborted: true });
  noteLeftByCut(cut.bot as never, { x: 15315, y: 27, z: 7140 }, "overworld");
  assert.equal(await fetchLeftTable(cut.ctx, "the program's end"), null, "the program cut: no fetch");
  assert.equal(leftTablesOf(cut.bot as never).length, 1);

  // Dug by the program itself (or broken): no longer there, forgotten.
  const gone = fakeBot();
  noteLeftByCut(gone.bot as never, { x: 15315, y: 27, z: 7140 }, "overworld");
  gone.blocks.set("15315,27,7140", "air");
  assert.equal(await fetchLeftTable(gone.ctx, "before mc.goTo"), null);
  assert.deepEqual(leftTablesOf(gone.bot as never), []);
});

test("19g2: in a program the fetch acts where 9i's take-back does: before a call that is not a craft or a look, when no table is kept", async () => {
  const { ctx } = fakeBot();
  const keep = tableKeep();
  const order: string[] = [];
  const api = keepTablesFirst(
    ctx,
    keep,
    {
      craft: async () => {
        order.push("craft");
        if (!keep.kept) keep.kept = { at: new Vec3(0, 64, 1), dimension: "overworld", crafts: 1 };
      },
      inventory: () => ({}),
      findBlocks: () => [],
      goTo: async () => {
        order.push("goTo");
      },
      wait: async () => {
        order.push("wait");
      }
    },
    async (_ctx, k, when) => {
      order.push(`back (${when})`);
      if (k) k.kept = null;
      return "";
    },
    async (_ctx, when) => {
      order.push(`fetch (${when})`);
      return null;
    }
  );
  api.inventory();
  api.findBlocks();
  await api.wait();
  await api.craft();
  await api.goTo();
  await api.goTo();
  assert.deepEqual(order, ["fetch (before mc.wait)", "wait", "craft", "back (before mc.goTo)", "goTo", "fetch (before mc.goTo)", "goTo"], "the looks and the craft never fetch; a kept table is taken back instead");
});

test("19g2: the fetch's words (a station line the model reads)", () => {
  assert.equal(
    tableFetchWords({ x: 15315, y: 27, z: 7140 }, 1.6, "took it back", "before mc.findStronghold"),
    "the crafting table a cut left standing at (15315, 27, 7140), 2 blocks away: fetched it back (no crafting table carried; the kit keeps one) (before mc.findStronghold)"
  );
  assert.equal(
    tableFetchWords({ x: 1, y: 2, z: 3 }, 9.4, "left it standing (cut while digging it; remembered)", "before mc.goTo"),
    "the crafting table a cut left standing at (1, 2, 3), 9 blocks away: left it standing (cut while digging it; remembered) (before mc.goTo)"
  );
});
