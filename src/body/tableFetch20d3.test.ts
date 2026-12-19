// Round 20d3 (docs/phases/20d3.md, tableKit.ts tableKitKnobs.round): the owner's 109 of 2026-12-05, a table a cut left that the
// fetch reaches only through obsidian or a portal's frame: never break obsidian or a portal's frame for it; walk round it; else a
// new table of the 4 planks kept (19g4). The pure parts: the fetch's way (tableFetchWay), what it spares, the words of a walk round
// that came to nothing. The server test is netherGold15a.itest.ts hbroken with GOLD20D3_ARMS (and GOLD20D3_WALL).
import assert from "node:assert/strict";
import { test } from "node:test";
import { TABLE_FETCH_SPARED, tableFetchWay, tableKitKnobs, tableRoundWhy } from "./tableKit";

test("20d3 tableFetchWay: with round the fetch walks round on foot and spares obsidian; the line no walk of its own, nothing spared", () => {
  assert.deepEqual(tableFetchWay(true), { walk: true, spare: TABLE_FETCH_SPARED });
  assert.deepEqual(tableFetchWay(false), { walk: false });
  assert.ok(TABLE_FETCH_SPARED.includes("obsidian"));
  assert.ok(TABLE_FETCH_SPARED.includes("crying_obsidian"));
  // The portal block and an End portal's frame cannot be dug at all (blocks.ts's undiggable check): not listed.
  assert.ok(!TABLE_FETCH_SPARED.includes("nether_portal"));
  assert.ok(!TABLE_FETCH_SPARED.includes("end_portal_frame"));
});

test("20d3 tableRoundWhy: the walk's failure named, and the rule", () => {
  assert.equal(
    tableRoundWhy("no path to the goal"),
    "no way round to it in sight on foot (no path to the goal); obsidian and a portal's frame are never broken for it"
  );
});

test("20d3 the knob: on by default (TABLE_KIT_ROUND=off or TABLE_KIT=line: the line)", () => {
  const line = (process.env.TABLE_KIT ?? "").trim().toLowerCase() === "line" || (process.env.TABLE_KIT_ROUND ?? "").trim().toLowerCase() === "off";
  assert.equal(tableKitKnobs.round, !line);
  assert.deepEqual(tableFetchWay(), tableFetchWay(tableKitKnobs.round));
});
