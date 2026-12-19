// Round 20d4 (docs/phases/20d4.md, stationBack.ts stationBackKnobs.spare): the owner's 142 of 2026-12-05, against 20d3's
// recommendation: the body's other take-backs of its own stations (9i's at a program's end, 6s's, 7x's furnace) spare obsidian
// and a portal's frame now: they walk round, else leave the station. The pure parts: what a take-back's dig spares, which of its
// refusals sends it round on foot, the words when no way round is found. The server tests are stationBack20d4.itest.ts (the sky
// arena) and netherGold15a.itest.ts hback (GOLD20D4_ARMS: the arrival portal's frame).
import assert from "node:assert/strict";
import { test } from "node:test";
import { ActionError } from "./errors";
import { STATION_SPARED, sparedMet, stationBackKnobs, stationBackSpare, stationRoundWords } from "./stationBack";
import { TABLE_FETCH_SPARED } from "./tableKit";

test("20d4 stationBackSpare: with the knob every take-back spares obsidian and crying obsidian; the line spares only what its caller passes (20d3's fetch)", () => {
  assert.deepEqual([...STATION_SPARED].sort(), ["crying_obsidian", "obsidian"]);
  assert.deepEqual(STATION_SPARED, TABLE_FETCH_SPARED, "20d3's list, the same for every take-back");
  // The portal block and an End portal's frame cannot be dug at all (blocks.ts's undiggable check): not listed.
  assert.ok(!STATION_SPARED.includes("nether_portal") && !STATION_SPARED.includes("end_portal_frame"));
  assert.deepEqual(stationBackSpare(undefined, true), STATION_SPARED, "9i's, 6s's, 7x's, the cook's, the bed's: no spare of their own");
  assert.deepEqual([...(stationBackSpare(TABLE_FETCH_SPARED, true) ?? [])].sort(), ["crying_obsidian", "obsidian"], "20d3's fetch: its own, once");
  assert.deepEqual([...(stationBackSpare(["netherrack"], true) ?? [])].sort(), ["crying_obsidian", "netherrack", "obsidian"]);
  assert.equal(stationBackSpare(undefined, false), undefined, "the line: the take-backs dig whatever lies in the way");
  assert.deepEqual(stationBackSpare(TABLE_FETCH_SPARED, false), TABLE_FETCH_SPARED, "the line keeps 20d3's fetch as it was");
});

test("20d4 sparedMet: only a dig refused at a spared block in the way (blocks.ts clearLineTo) sends the take-back round on foot", () => {
  // As clearLineTo throws it (20d3's refusal).
  const refused = new ActionError("cannot_dig", "crafting_table at (1080, 100, 1026) is behind obsidian at (1077, 101, 1025), which is not broken for it", { inTheWay: { name: "obsidian", position: { x: 1077, y: 101, z: 1025 } } });
  assert.deepEqual(sparedMet(refused, STATION_SPARED), { name: "obsidian", position: { x: 1077, y: 101, z: 1025 } });
  const crying = new ActionError("cannot_dig", "furnace at (3, 0, 0) is behind crying_obsidian at (2, 0, 0), which is not broken for it", { inTheWay: { name: "crying_obsidian", position: { x: 2, y: 0, z: 0 } } });
  assert.equal(sparedMet(crying, STATION_SPARED)?.name, "crying_obsidian");
  // Bedrock, lava, a dig over a fall, six dug in the way: the dig's own refusals as before (not spared, not walked round).
  const bedrock = new ActionError("cannot_dig", "crafting_table at (3, 0, 0) is behind bedrock at (2, 0, 0), which cannot be dug", { inTheWay: { name: "bedrock", position: { x: 2, y: 0, z: 0 } } });
  assert.equal(sparedMet(bedrock, STATION_SPARED), null);
  const many = new ActionError("cannot_dig", "crafting_table at (9, 0, 0) is behind stone at (3, 0, 0) after 6 dug in the way", { inTheWay: { name: "stone", position: { x: 3, y: 0, z: 0 } } });
  assert.equal(sparedMet(many, STATION_SPARED), null);
  assert.equal(sparedMet(new ActionError("unreachable", "reach crafting_table at (6, 0, 0): no path from (0, 0, 0)", { position: { x: 0, y: 0, z: 0 } }), STATION_SPARED), null, "the walk to reach found no way (it breaks no obsidian): left as any failed dig");
  assert.equal(sparedMet(new Error("aborted"), STATION_SPARED), null);
  assert.equal(sparedMet(refused, undefined), null, "the line spares nothing: nothing to walk round");
  assert.equal(sparedMet(refused, ["netherrack"]), null);
  assert.equal(sparedMet(new ActionError("cannot_dig", "no data"), STATION_SPARED), null);
});

test("20d4 stationRoundWords: the station, the spared block in the way, and why no stand in sight was reached", () => {
  assert.equal(
    stationRoundWords("crafting_table", { x: 3, y: 64, z: 0 }, { name: "obsidian", position: { x: 2, y: 64, z: 0 } }, "walk round to the crafting_table: no path from (0, 64, 0)"),
    "crafting_table at (3, 64, 0) is behind obsidian at (2, 64, 0), which is not broken for it, and no way round on foot to where it is in sight (walk round to the crafting_table: no path from (0, 64, 0))"
  );
});

test("20d4 the knob: on by default (STATION_BACK_SPARE=off: the line)", () => {
  const line = (process.env.STATION_BACK_SPARE ?? "").trim().toLowerCase() === "off";
  assert.equal(stationBackKnobs.spare, !line);
  assert.deepEqual(stationBackSpare(), line ? undefined : STATION_SPARED);
});
