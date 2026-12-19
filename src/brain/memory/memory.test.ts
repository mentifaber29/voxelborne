import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { BodyEvent, NewBodyEvent } from "../../body/events";
import type { WorldState } from "../../core/worldState";
import { memoryDigest, nearbyPlacesLine, recallText, relativeTo } from "./digest";
import { LockBusyError } from "./files";
import { MemoryRecorder } from "./recorder";
import { MemoryInputError, MemoryStore, worldDirName } from "./store";
import { runMemoryTool } from "./tools";

const NOW = new Date("2026-11-12T10:00:00Z");
const clock = (): Date => NOW;
const here = { position: { x: 0, y: 64, z: 0 }, dimension: "overworld" };

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "mc-memory-test-"));
}

const GET_LOGS = `async (n) => {
  await mc.collect("*_log", n);
  return mc.inventory();
}`;

test("the store keeps places in one directory per world as JSON, the helpers in the root (21h2), and the notes in the agent's knowledge.md", () => {
  const root = tempRoot();
  const memory = MemoryStore.open(root, "127.0.0.1:25565", clock);
  memory.savePlace({ name: "home", kind: "base", position: { x: 10.4, y: 64, z: -3.6 }, dimension: "overworld", note: "by the river" });
  memory.saveNote("iron", "iron in the cliff east of home, y 70");
  memory.saveHelper("getLogs", "collects n logs of the nearest kind", GET_LOGS);

  const dir = path.join(root, worldDirName("127.0.0.1:25565"));
  assert.equal(dir, path.join(root, "127.0.0.1_25565"));
  // 6s: the notes in the agent's own knowledge.md (agents/agent/ for a store opened without a name), places.md to read.
  // 21h2: the helpers are no world's: one helpers.json in the memory root, beside the worlds' directories.
  assert.deepEqual(fs.readdirSync(dir).sort(), ["agents", "places.json", "places.md"]);
  assert.deepEqual(fs.readdirSync(root).sort(), ["127.0.0.1_25565", "helpers.json"]);
  assert.deepEqual(fs.readdirSync(path.join(dir, "agents", "agent")).sort(), ["knowledge.md", "profile.md"]);
  assert.match(fs.readFileSync(path.join(dir, "agents", "agent", "knowledge.md"), "utf8"), /\n## iron\n- \[2026-11-12 10:00:00\] iron in the cliff east of home, y 70\n$/);
  const places = JSON.parse(fs.readFileSync(path.join(dir, "places.json"), "utf8"));
  assert.deepEqual(places, [{ name: "home", kind: "base", position: { x: 10, y: 64, z: -4 }, dimension: "overworld", time: NOW.toISOString(), note: "by the river" }]);
  assert.ok(fs.readFileSync(path.join(root, "helpers.json"), "utf8").includes("collects n logs"), "human-readable JSON");

  // A second store on the same directory (a restart) sees everything.
  const again = MemoryStore.open(root, "127.0.0.1:25565", clock);
  assert.equal(again.places.length, 1);
  assert.equal(again.notes[0].text, "iron in the cliff east of home, y 70");
  assert.equal(again.helpers[0].name, "getLogs");
  // Another world starts with no places; the helpers are there (21h2).
  const other = MemoryStore.open(root, "other-world", clock);
  assert.equal(other.places.length, 0);
  assert.deepEqual(other.helpers.map((h) => h.name), ["getLogs"]);
  assert.equal(fs.readdirSync(dir).filter((f) => f.endsWith(".tmp")).length, 0, "no temporary files left behind");
});

test("same-name places and helpers are replaced; notes keep a history per topic", () => {
  const memory = MemoryStore.inMemory(clock);
  assert.equal(memory.savePlace({ name: "Home", kind: "base", position: { x: 1, y: 2, z: 3 }, dimension: "overworld" }).replaced, false);
  assert.equal(memory.savePlace({ name: "home", kind: "base", position: { x: 4, y: 5, z: 6 }, dimension: "overworld" }).replaced, true);
  assert.deepEqual(memory.places.map((p) => p.position), [{ x: 4, y: 5, z: 6 }]);

  memory.saveNote("iron", "first");
  memory.saveNote("food", "cows north");
  memory.saveNote("Iron", "second");
  assert.deepEqual(memory.latestNotes().map((n) => n.text), ["second", "cows north"]);

  memory.saveHelper("a", "one", "() => 1");
  assert.equal(memory.saveHelper("a", "two", "() => 2").replaced, true);
  assert.equal(memory.helpers.length, 1);
});

test("the store refuses what does not fit, with a message that says why", () => {
  const memory = MemoryStore.inMemory(clock);
  const refuses = (fn: () => unknown, pattern: RegExp): void => assert.throws(fn, (e: unknown) => e instanceof MemoryInputError && pattern.test(e.message));
  refuses(() => memory.savePlace({ name: "x", kind: "castle", position: { x: 0, y: 0, z: 0 }, dimension: "overworld" }), /kind must be one of base, chest/);
  refuses(() => memory.savePlace({ name: "", kind: "base", position: { x: 0, y: 0, z: 0 }, dimension: "overworld" }), /name must be a non-empty string/);
  refuses(() => memory.savePlace({ name: "x", kind: "base", position: { x: 0, y: "a", z: 0 }, dimension: "overworld" }), /position must be/);
  refuses(() => memory.saveNote("t", "x".repeat(1001)), /keep it under 1000/);
  refuses(() => memory.saveHelper("broken", "d", "async () => {"), /the helper does not load: SyntaxError/);
  refuses(() => memory.saveHelper("value", "d", "42"), /not a function expression/);
  refuses(() => memory.saveHelper("two words", "d", "() => 1"), /not a valid helper name/);
  refuses(() => memory.saveHelper("constructor", "d", "() => 1"), /cannot be a helper name/);
  assert.equal(memory.helpers.length, 0);
});

test("a damaged memory file is set aside instead of breaking the run", () => {
  const root = tempRoot();
  const dir = path.join(root, "w");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "notes.json"), "{ not json");
  const memory = MemoryStore.open(root, "w", clock);
  assert.equal(memory.notes.length, 0);
  assert.ok(fs.readdirSync(dir).some((f) => f.startsWith("notes.json.damaged-")));
});

test("recall finds places, notes and helpers by words, best match first", () => {
  const memory = MemoryStore.inMemory(clock);
  memory.savePlace({ name: "iron cliff", kind: "resource", position: { x: 40, y: 70, z: 0 }, dimension: "overworld", note: "exposed iron ore" });
  memory.savePlace({ name: "home", kind: "base", position: { x: 0, y: 64, z: 0 }, dimension: "overworld" });
  memory.saveNote("iron", "smelt with planks if there is no coal");
  memory.saveHelper("mineIron", "mines iron ore nearby", "async () => 1");
  const found = memory.recall("IRON ore");
  assert.deepEqual(found.places.map((p) => p.name), ["iron cliff"]);
  assert.deepEqual(found.notes.map((n) => n.topic), ["iron"]);
  assert.deepEqual(found.helpers.map((h) => h.name), ["mineIron"]);
  const text = recallText(memory, "iron", here, NOW);
  assert.match(text, /^place iron cliff \[resource\] \(40, 70, 0\) 40 m E, 6 up: exposed iron ore/);
  assert.match(text, /helper helpers\.mineIron: mines iron ore nearby\n {2}code: async \(\) => 1/);
  assert.equal(recallText(memory, "diamond", here, NOW), 'Nothing in memory matches "diamond".');
});

test("directions follow the game: north is -z, east is +x", () => {
  assert.equal(relativeTo({ x: 0, y: 64, z: 0 }, { x: 0, y: 64, z: -10 }).text, "10 m N");
  assert.equal(relativeTo({ x: 0, y: 64, z: 0 }, { x: 10, y: 64, z: 10 }).text, "14 m SE");
  assert.equal(relativeTo({ x: 0, y: 64, z: 0 }, { x: -5, y: 54, z: 0 }).text, "5 m W, 10 down");
  assert.equal(relativeTo({ x: 0, y: 64, z: 0 }, { x: 0, y: 64, z: 0 }).text, "here");
});

test("the digest lists places nearest first, newest notes and helpers, and stays small", () => {
  const memory = MemoryStore.inMemory(clock);
  assert.match(memoryDigest(memory, here, NOW), /^Memory: empty so far/);
  memory.savePlace({ name: "far chest", kind: "chest", position: { x: 300, y: 64, z: 0 }, dimension: "overworld" });
  memory.savePlace({ name: "home", kind: "base", position: { x: 0, y: 64, z: -20 }, dimension: "overworld" });
  memory.savePlace({ name: "portal", kind: "portal", position: { x: 5, y: 70, z: 5 }, dimension: "the_nether" });
  memory.saveNote("iron", "old text");
  memory.saveNote("iron", "new text");
  memory.saveHelper("getLogs", "collects n logs", GET_LOGS);
  const digest = memoryDigest(memory, here, NOW);
  assert.equal(
    digest,
    [
      "Memory (kept across contexts; recall searches all of it):",
      "Places, nearest first:",
      "- home [base] (0, 64, -20) 20 m N",
      "- far chest [chest] (300, 64, 0) 300 m E",
      "- portal [portal] (5, 70, 5) in the_nether",
      "Knowledge, newest first:",
      "- iron: new text (1 older on this topic)",
      "Helpers, callable in programs:",
      "- helpers.getLogs: collects n logs"
    ].join("\n")
  );

  for (let i = 0; i < 100; i++) {
    memory.savePlace({ name: `spot ${i}`, kind: "resource", position: { x: i, y: 64, z: 0 }, dimension: "overworld", note: "n".repeat(150) });
    memory.saveNote(`topic ${i}`, "t".repeat(400));
  }
  const big = memoryDigest(memory, here, NOW);
  assert.ok(big.length <= 4100, `${big.length} characters`);
  assert.match(big, /more further away/);
  assert.match(big, /more topics/);
});

test("observations list the known places within 64 blocks", () => {
  const memory = MemoryStore.inMemory(clock);
  memory.savePlace({ name: "home", kind: "base", position: { x: 10, y: 64, z: 0 }, dimension: "overworld" });
  memory.savePlace({ name: "far", kind: "resource", position: { x: 100, y: 64, z: 0 }, dimension: "overworld" });
  memory.savePlace({ name: "death at 0,60,5", kind: "death", position: { x: 0, y: 60, z: 5 }, dimension: "overworld", auto: true });
  assert.equal(nearbyPlacesLine(memory, here, 64, 8, NOW), "Known places within 64: death at 0,60,5 [death] 5 m S, 4 down (just now); home [base] 10 m E.");
  assert.equal(nearbyPlacesLine(MemoryStore.inMemory(clock), here), "");
});

function eventSource() {
  const events: BodyEvent[] = [];
  return {
    events,
    add: (event: NewBodyEvent) => events.push({ t: Date.now(), ...event } as BodyEvent),
    eventCursor: () => events.length,
    eventsSince: (cursor: number) => events.slice(cursor)
  };
}

test("the recorder writes deaths and placed work blocks into memory, each once", () => {
  const memory = MemoryStore.inMemory(clock);
  const source = eventSource();
  source.add({ type: "placed", block: "crafting_table", position: { x: 1, y: 64, z: 1 }, dimension: "overworld" });
  const recorder = new MemoryRecorder(memory, source);
  assert.deepEqual(recorder.sync(), [], "what happened before it started is not its business");

  source.add({ type: "placed", block: "red_bed", position: { x: 2, y: 64, z: 2 }, dimension: "overworld" });
  source.add({ type: "placed", block: "barrel", position: { x: 3, y: 64, z: 3 }, dimension: "overworld" });
  source.add({ type: "damage", amount: 4, health: 2 });
  source.add({ type: "death", position: { x: 50.3, y: -40, z: 7.8 }, dimension: "overworld", carried: { iron_pickaxe: 1, cobblestone: 32 } });
  source.add({ type: "respawn", position: { x: 2, y: 65, z: 2 }, dimension: "overworld" });
  const saved = recorder.sync();
  assert.deepEqual(saved.map((p) => [p.name, p.kind]), [
    ["red_bed at 2,64,2", "bed"],
    ["barrel at 3,64,3", "chest"],
    ["death at 50,-40,7", "death"]
  ]);
  assert.equal(saved[2].note, "died carrying iron_pickaxe 1, cobblestone 32; the items despawn about five minutes after death; respawned at 2,65,2");
  assert.ok(saved.every((p) => p.auto));
  assert.deepEqual(recorder.sync(), [], "nothing twice");
});

test("8x: the blaze cage left for food is remembered, one place a spawner (the owner: to get the rest of the rods again easily)", () => {
  const memory = MemoryStore.inMemory(clock);
  const source = eventSource();
  const recorder = new MemoryRecorder(memory, source);
  source.add({ type: "cage", position: { x: 1173, y: 74, z: 1781 }, dimension: "the_nether", rods: 3, wanted: 7, meals: 6, entry: { x: 1176, y: 74, z: 1781 } });
  const [first] = recorder.sync();
  assert.deepEqual([first.name, first.kind, first.dimension, first.auto], ["blaze cage at 1173,74,1781", "resource", "the_nether", true]);
  assert.deepEqual(first.position, { x: 1173, y: 74, z: 1781 });
  assert.equal(first.note, "the blaze cage round this spawner, left for food at 3 of 7 rods with 6 meals; the way in: its opened wall by 1176,74,1781; it stands: mc.blazeCage({ spawner: { x: 1173, y: 74, z: 1781 } }) walks in, closes it and farms on");
  // Left again later: the same place, its note the newest.
  source.add({ type: "cage", position: { x: 1173, y: 74, z: 1781 }, dimension: "the_nether", rods: 5, wanted: 7, meals: 6, entry: null });
  recorder.sync();
  const cages = memory.places.filter((p) => p.name.startsWith("blaze cage"));
  assert.equal(cages.length, 1);
  assert.match(cages[0].note ?? "", /^the blaze cage round this spawner, left for food at 5 of 7 rods with 6 meals; it stands: /);
});

test("9c: a nether portal mc.castPortal lit (reported as placed) is kept as a portal place", () => {
  const memory = MemoryStore.inMemory(clock);
  const source = eventSource();
  const recorder = new MemoryRecorder(memory, source);
  source.add({ type: "placed", block: "nether_portal", position: { x: 15886, y: -55, z: 13728 }, dimension: "overworld" });
  assert.deepEqual(recorder.sync().map((p) => [p.name, p.kind, p.dimension]), [["nether_portal at 15886,-55,13728", "portal", "overworld"]]);
});

test("the recorder keeps both ends of a portal trip, each in its own dimension", () => {
  const memory = MemoryStore.inMemory(clock);
  const source = eventSource();
  const recorder = new MemoryRecorder(memory, source);
  source.add({ type: "dimension", from: "overworld", to: "the_nether", fromPosition: { x: 100.4, y: 64, z: -20.6 }, position: { x: 12.5, y: 70, z: -3.5 } });
  source.add({ type: "death", position: { x: 30, y: 70, z: 0 }, dimension: "the_nether", carried: { blaze_rod: 1 } });
  source.add({ type: "respawn", position: { x: 0, y: 65, z: 0 }, dimension: "overworld" });
  const saved = recorder.sync();
  assert.deepEqual(
    saved.map((p) => [p.name, p.kind, p.dimension, p.note]),
    [
      ["portal to the_nether at 100,64,-21", "portal", "overworld", "leads to the_nether, arriving at 12,70,-4"],
      ["portal to overworld at 12,70,-4", "portal", "the_nether", "leads back to overworld, arriving near 100,64,-21"],
      ["death at 30,70,0", "death", "the_nether", "died carrying blaze_rod 1; the items despawn about five minutes after death; respawned at 0,65,0 in overworld"]
    ]
  );
});

test("memory tools answer in text and default a place to where the bot stands", () => {
  const memory = MemoryStore.inMemory(clock);
  const world = (): WorldState => ({ position: { x: 7.6, y: 63, z: -2.2 }, dimension: "overworld", health: 20, food: 20, inventory: {}, blockAt: () => "air" });
  assert.equal(runMemoryTool("save_place", { name: "home", kind: "base", position: null, note: null }, memory, world), 'Saved place "home" [base] at (7, 63, -3) in overworld.');
  assert.equal(runMemoryTool("save_place", { name: "home", kind: "base", position: { x: 1, y: 2, z: 3 }, note: "moved" }, memory, world), 'Replaced place "home" [base] at (1, 2, 3) in overworld.');
  assert.equal(runMemoryTool("save_note", { topic: "lava", text: "lava lake at y -55 under home" }, memory, world), 'Saved note on "lava".');
  assert.equal(runMemoryTool("save_helper", { name: "getLogs", description: "collects logs", code: GET_LOGS }, memory, world), "Saved helper getLogs; programs call it as helpers.getLogs(...).");
  assert.match(runMemoryTool("save_helper", { name: "bad", description: "x", code: "(" }, memory, world), /^error: the helper does not load: SyntaxError.*Nothing was saved\.$/);
  assert.match(runMemoryTool("recall", { query: "lava" }, memory, world), /^note lava \(just now\): lava lake at y -55 under home$/);
  assert.match(runMemoryTool("recall", { query: "" }, memory, world), /^error: query must be a non-empty string/);
});

test("a look into a chest is recorded by code: its contents, a place for it, and both in the digest", () => {
  const root = tempRoot();
  const memory = MemoryStore.open(root, "w", clock);
  const events: BodyEvent[] = [];
  const recorder = new MemoryRecorder(memory, { eventCursor: () => events.length, eventsSince: (c) => events.slice(c) });
  const add = (e: NewBodyEvent): void => {
    events.push({ t: 0, ...e } as BodyEvent);
  };
  add({ type: "container", block: "chest", position: { x: 4, y: 64, z: 0 }, dimension: "overworld", items: { iron_ingot: 8, coal: 3 } });
  const saved = recorder.sync();
  assert.deepEqual(saved.map((p) => p.name), ["chest at 4,64,0"]);
  assert.deepEqual(memory.containerAt({ x: 4.6, y: 64, z: 0.2 }, "overworld")?.items, { iron_ingot: 8, coal: 3 });
  assert.equal(memory.containerAt({ x: 4, y: 64, z: 0 }, "the_nether"), null);
  // A second look replaces the first; a chest that is a place already gets no second place.
  add({ type: "container", block: "chest", position: { x: 4, y: 64, z: 0 }, dimension: "overworld", items: {} });
  assert.deepEqual(recorder.sync(), []);
  assert.equal(memory.containers.length, 1);
  assert.match(memoryDigest(memory, here, NOW), /- chest at 4,64,0 \[chest\] \(4, 64, 0\) 4 m E; was empty when looked into just now/);
  assert.equal(MemoryStore.open(root, "w", clock).containers.length, 1, "kept on disk");
  assert.ok(fs.readdirSync(path.join(root, "w")).includes("containers.json"));
});

test("the recorder at a busy lock: what it saved stays, the event it was at and the rest wait for the next sync, nothing throws (5e part 0)", () => {
  const memory = MemoryStore.inMemory(clock);
  const source = eventSource();
  const busy: string[] = [];
  const recorder = new MemoryRecorder(memory, source, (message) => busy.push(message));
  source.add({ type: "placed", block: "crafting_table", position: { x: 1, y: 64, z: 1 }, dimension: "overworld" });
  source.add({ type: "death", position: { x: 50, y: -40, z: 7 }, dimension: "overworld", carried: { iron_pickaxe: 1 } });
  source.add({ type: "respawn", position: { x: 2, y: 65, z: 2 }, dimension: "overworld" });
  source.add({ type: "placed", block: "furnace", position: { x: 3, y: 64, z: 3 }, dimension: "overworld" });
  const save = memory.savePlace.bind(memory);
  let fail = 1;
  memory.savePlace = ((input) => {
    if (input.kind === "death" && fail-- > 0) throw new LockBusyError("memory.json is locked by another process");
    return save(input);
  }) as typeof memory.savePlace;
  assert.deepEqual(recorder.sync().map((p) => p.kind), ["crafting_table"]);
  assert.deepEqual(busy, ["memory.json is locked by another process"]);
  assert.deepEqual(recorder.sync().map((p) => p.kind), ["death", "furnace"], "the death waited, with its respawn");
  assert.match(memory.places.find((p) => p.kind === "death")!.note ?? "", /respawned at 2,65,2/);
  assert.deepEqual(recorder.sync(), []);
  memory.savePlace = (() => {
    throw new Error("something else");
  }) as typeof memory.savePlace;
  source.add({ type: "placed", block: "chest", position: { x: 4, y: 64, z: 4 }, dimension: "overworld" });
  assert.throws(() => recorder.sync(), /something else/, "only a busy lock waits");
});
