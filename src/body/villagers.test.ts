// 6h: a villager's robe read from its metadata, the signs that make a village, and how memory and the
// observation's VILLAGE line take a village the watcher saw (once).
import assert from "node:assert/strict";
import { test } from "node:test";
import { MemoryRecorder } from "../brain/memory/recorder";
import { MemoryStore } from "../brain/memory/store";
import { villageLine } from "../brain/villageLine";
import { renderEvents } from "../brain/render";
import type { BodyEvent } from "./events";
import { isVillage, signKind, signsText } from "./villageWatch";
import { PROFESSIONS, lookText, unemployed, villagerLook } from "./villagers";

const villager = (profession: number | null, level = 1, baby = false): { name: string; metadata: unknown[] } => {
  const metadata: unknown[] = [];
  metadata[16] = baby;
  if (profession !== null) metadata[18] = { villagerType: 2, villagerProfession: profession, level };
  return { name: "villager", metadata };
};

test("the robe: the profession from villager_data (index 18), the level, a child; unemployed is a grown one with none", () => {
  assert.equal(PROFESSIONS[7], "fletcher");
  assert.deepEqual(villagerLook(villager(7, 1) as never), { profession: "fletcher", level: 1, baby: false });
  assert.equal(lookText(villagerLook(villager(7, 2) as never)!), "fletcher (apprentice)");
  assert.equal(lookText(villagerLook(villager(0) as never)!), "unemployed");
  assert.equal(unemployed(villagerLook(villager(0) as never)), true);
  assert.equal(unemployed(villagerLook(villager(11) as never)), false, "a nitwit takes no workstation");
  assert.equal(lookText(villagerLook(villager(11) as never)!), "nitwit");
  assert.equal(unemployed(villagerLook(villager(0, 1, true) as never)), false, "a child takes none");
  assert.equal(lookText(villagerLook(villager(0, 1, true) as never)!), "a child");
  // No metadata yet: unemployed until it says otherwise; an unknown id is named by its number.
  assert.deepEqual(villagerLook(villager(null) as never), { profession: "none", level: 1, baby: false });
  assert.equal(villagerLook(villager(40) as never)?.profession, "profession #40");
  assert.equal(villagerLook({ name: "zombie", metadata: [] } as never), null);
});

test("a village: a villager or a bell, or two kinds of beds, workstations and dirt paths (three paths make a kind)", () => {
  const none = { villager: 0, bell: 0, bed: 0, workstation: 0, dirt_path: 0 };
  assert.equal(isVillage(none), false);
  assert.equal(isVillage({ ...none, villager: 1 }), true);
  assert.equal(isVillage({ ...none, bell: 1 }), true);
  assert.equal(isVillage({ ...none, bed: 3 }), false, "an igloo's or a mansion's bed alone");
  assert.equal(isVillage({ ...none, bed: 1, workstation: 1 }), true);
  assert.equal(isVillage({ ...none, workstation: 1, dirt_path: 2 }), false, "a path of two");
  assert.equal(isVillage({ ...none, workstation: 1, dirt_path: 3 }), true);
  assert.deepEqual(["bell", "red_bed", "fletching_table", "composter", "dirt_path", "barrel", "chest", "crafting_table"].map(signKind), ["bell", "bed", "workstation", "workstation", "dirt_path", "workstation", null, null]);
  assert.equal(
    signsText({ signs: { villager: 3, bell: 1, bed: 4, workstation: 2, dirt_path: 12 }, villagers: { "fletcher (novice)": 1, unemployed: 2 }, workstations: { composter: 1, lectern: 1 } }),
    "3 villagers (fletcher (novice), 2 unemployed), a bell, 4 beds, workstations: composter, lectern, 12 dirt paths"
  );
});

test("a village seen: memory keeps it as a place (once within 128), the events do not repeat it, the VILLAGE line names it once", () => {
  const memory = MemoryStore.inMemory();
  const events: BodyEvent[] = [];
  const source = { eventCursor: () => events.length, eventsSince: (c: number) => events.slice(c) };
  const recorder = new MemoryRecorder(memory, source);
  const seen = (x: number, z: number): BodyEvent => ({ t: Date.now(), type: "village", position: { x, y: 70, z }, dimension: "overworld", distance: 40, signs: { villager: 2, bell: 1, bed: 3, workstation: 1, dirt_path: 9 }, villagers: { unemployed: 1, "farmer (novice)": 1 }, workstations: { composter: 1 }, text: "2 villagers (unemployed, farmer (novice)), a bell, 3 beds, workstations: composter, 9 dirt paths" });
  events.push(seen(100, 200));
  recorder.sync();
  events.push(seen(150, 210));
  recorder.sync();
  const villages = memory.places.filter((p) => p.kind === "village");
  assert.equal(villages.length, 1, "the second is the same village");
  assert.equal(villages[0].name, "village at 100,70,200");
  assert.match(villages[0].note ?? "", /^seen: 2 villagers \(unemployed, farmer \(novice\)\), a bell/);
  assert.equal(renderEvents(events), "", "not in the events: the VILLAGE line says it");
  const named = new Set<string>();
  const line = villageLine(memory.places, { position: { x: 60, y: 70, z: 200 }, dimension: "overworld" }, named);
  assert.equal(line, "VILLAGE at (100, 70, 200), 40 blocks off (remembered): 2 villagers (unemployed, farmer (novice)), a bell, 3 beds, workstations: composter, 9 dirt paths.");
  // 11k, the owner's word (2026-11-26): no arrows traded for the End, so the line no longer says what a fletcher sells.
  assert.doesNotMatch(line, /arrow|fletcher sells/);
  assert.equal(villageLine(memory.places, { position: { x: 60, y: 70, z: 200 }, dimension: "overworld" }, named), "", "once");
  assert.equal(villageLine(memory.places, { position: { x: 60, y: 70, z: 200 }, dimension: "the_nether" }, new Set()), "", "another dimension");
});
