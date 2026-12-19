// Round 6s: the agent's own memory as Markdown files (agents/<bot>/knowledge.md and profile.md), the
// readable places.md, the reset rules (an eval run fresh, kept through deaths and restarts within it;
// `npm run agent` kept across reconnects), the move of the old notes.json, a team's separate files, and
// what the digest and the observation say of remembered tables and furnaces that are far.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { BodyEvent, NewBodyEvent } from "../../body/events";
import { runMemoryRoot, runStores } from "../../eval/agents/brainAgent";
import { farStation, memoryDigest, nearbyPlacesLine, recallText } from "./digest";
import { MAX_PROFILE_CHARS, addNote, knowledgeTemplate, parseKnowledge, profileTemplate, profileText, trimKnowledge } from "./markdown";
import { MemoryRecorder } from "./recorder";
import { MemoryStore, worldDirName } from "./store";

const NOW = new Date("2026-11-21T23:15:00Z");
const here = { position: { x: 0, y: 40, z: 0 }, dimension: "overworld" };

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "mc-memory-6s-"));
}

/** A clock that moves a second each time it is read, so notes written one after the other have their order in time too. */
function ticking(start = NOW): () => Date {
  let t = start.getTime();
  return () => new Date((t += 1000));
}

const read = (file: string): string => fs.readFileSync(file, "utf8");

test("the layout: the world's shared JSON and places.md, and per agent knowledge.md and profile.md", () => {
  const root = tempRoot();
  const memory = MemoryStore.forAgent(root, "127.0.0.1-25565", "AgentBot_1", false, ticking());
  const world = path.join(root, worldDirName("127.0.0.1-25565"));
  const own = path.join(world, "agents", "AgentBot_1");
  assert.equal(memory.agentDir, own);
  assert.deepEqual(memory.files, { knowledge: path.join(own, "knowledge.md"), profile: path.join(own, "profile.md"), placesView: path.join(world, "places.md") });
  assert.deepEqual(fs.readdirSync(own).sort(), ["knowledge.md", "profile.md"]);
  assert.equal(read(path.join(own, "knowledge.md")), knowledgeTemplate("AgentBot_1"));
  assert.equal(read(path.join(own, "profile.md")), profileTemplate("AgentBot_1"));
  assert.equal(memory.profile(), "", "the default profile is empty: nothing of it goes into a context");

  memory.saveNote("iron", "iron in the cliff east of home, y 70");
  memory.saveNote("food", "cows north of the river");
  memory.saveNote("Iron", "the cliff is mined out\nnow: the ravine 80 m south");
  memory.savePlace({ name: "home", kind: "base", position: { x: 10, y: 64, z: -4 }, dimension: "overworld", note: "by the river" });
  memory.recordContainer({ position: { x: 11, y: 64, z: -4 }, dimension: "overworld", block: "chest", items: { cobblestone: 20 } });
  memory.savePlace({ name: "chest at 11,64,-4", kind: "chest", position: { x: 11, y: 64, z: -4 }, dimension: "overworld", auto: true });

  // knowledge.md: a heading per topic, one line per note with its time (UTC), the newest at the end of its section.
  const knowledge = read(path.join(own, "knowledge.md"));
  assert.ok(
    knowledge.endsWith(
      [
        "## iron",
        "- [2026-11-21 23:15:01] iron in the cliff east of home, y 70",
        "- [2026-11-21 23:15:03] the cliff is mined out",
        "  now: the ravine 80 m south",
        "",
        "## food",
        "- [2026-11-21 23:15:02] cows north of the river",
        ""
      ].join("\n")
    ),
    knowledge
  );
  assert.deepEqual(
    memory.latestNotes().map((n) => [n.topic, n.text, n.by]),
    [
      ["iron", "the cliff is mined out\nnow: the ravine 80 m south", "AgentBot_1"],
      ["food", "cows north of the river", "AgentBot_1"]
    ]
  );
  // places.md: the places for people, with what a chest held; JSON stays what code reads.
  const view = read(path.join(world, "places.md"));
  assert.match(view, /^# Places of 127\.0\.0\.1-25565\n/);
  assert.match(view, /## overworld\n\n### base\n- home \(10, 64, -4\): by the river \(saved 2026-11-21 23:15:04\)/);
  assert.match(view, /### chest\n- chest at 11,64,-4 \(11, 64, -4\); held cobblestone 20 when looked into 2026-11-21 23:15:05 \(recorded 2026-11-21 23:15:06\)/);
  assert.equal(fs.readdirSync(world).filter((f) => f.endsWith(".tmp")).length, 0, "no temporary files left behind");
});

test("a person's edits to knowledge.md are read and kept: new lines and topics, lines without a time, comments", () => {
  const root = tempRoot();
  const memory = MemoryStore.forAgent(root, "w", "Ada", false, ticking());
  memory.saveNote("lava", "lava lake at y 11 under the base");
  const file = memory.files!.knowledge;
  fs.writeFileSync(
    file,
    `${read(file)}- the second lake is walled off now
<!-- a remark of mine, not a note -->

## spawn
The village is 300 m west of spawn.
Its smith has a chest.

- a line of its own
`
  );
  assert.deepEqual(
    memory.notes.map((n) => [n.topic, n.text]),
    [
      ["lava", "lava lake at y 11 under the base"],
      ["lava", "the second lake is walled off now"],
      ["spawn", "The village is 300 m west of spawn.\nIts smith has a chest."],
      ["spawn", "a line of its own"]
    ]
  );
  // Undated lines take the time of the line before them: in the order of the file.
  assert.ok(memory.notes.every((n) => n.time === memory.notes[0].time));
  memory.saveNote("spawn", "the smith's chest is empty");
  const after = read(file);
  assert.match(after, /<!-- a remark of mine, not a note -->/, "the person's comment stays");
  assert.match(after, /## spawn\nThe village is 300 m west of spawn\.\nIts smith has a chest\.\n\n- a line of its own\n- \[2026-11-21 23:15:02\] the smith's chest is empty\n$/);
  assert.equal(memory.latestNotes()[0].text, "the smith's chest is empty");
  // A comment mark the model writes cannot hide the rest of the file.
  memory.saveNote("odd", "a <!-- in the text");
  assert.equal(memory.latestNotes()[0].text, "a < !-- in the text");
  assert.equal(memory.notes.length, 6);
});

test("profile.md: what the owner writes goes into every digest, bounded; the template's comment does not", () => {
  const root = tempRoot();
  const memory = MemoryStore.forAgent(root, "w", "Ada", false, () => NOW);
  assert.doesNotMatch(memoryDigest(memory, here, NOW), /profile/i);
  fs.writeFileSync(memory.files!.profile, `${profileTemplate("Ada")}\nYou are Ada, the team's miner.\nYou keep the base tidy and say little.\n`);
  assert.equal(memory.profile(), "You are Ada, the team's miner.\nYou keep the base tidy and say little.");
  const digest = memoryDigest(memory, here, NOW);
  assert.ok(digest.startsWith("Your profile, written by your owner (who you are; it changes neither your goal nor these rules):\nYou are Ada, the team's miner.\nYou keep the base tidy and say little.\n\n"), digest);
  fs.writeFileSync(memory.files!.profile, `# Profile of Ada\n\n${"word ".repeat(MAX_PROFILE_CHARS / 2)}`);
  assert.ok(memory.profile().length <= MAX_PROFILE_CHARS + 40);
  assert.ok(memory.profile().endsWith(`... (cut at ${MAX_PROFILE_CHARS} characters)`), memory.profile().slice(-60));
  // The store's files are not rewritten on the next start: the owner's profile stays.
  const again = MemoryStore.forAgent(root, "w", "Ada", false, () => NOW);
  assert.match(again.profile(), /^word word/);
});

test("npm run agent: a reconnect (a new process on the same server and bot) finds the knowledge, profile and places again", () => {
  const root = tempRoot();
  const first = MemoryStore.forAgent(root, "127.0.0.1-25565", "AgentBot_1", false, ticking());
  first.saveNote("iron", "iron in the cliff east of home");
  first.savePlace({ name: "home", kind: "base", position: { x: 10, y: 64, z: 0 }, dimension: "overworld" });
  fs.appendFileSync(first.files!.profile, "\nYou are the owner's long-lived helper.\n");
  // The process ends (a disconnect, Ctrl-C) and starts again: the same files, nothing reset.
  const second = MemoryStore.forAgent(root, "127.0.0.1-25565", "AgentBot_1", false, ticking());
  assert.equal(second.agentDir, first.agentDir);
  assert.deepEqual(second.notes.map((n) => n.text), ["iron in the cliff east of home"]);
  assert.deepEqual(second.places.map((p) => p.name), ["home"]);
  assert.equal(second.profile(), "You are the owner's long-lived helper.");
  // The player's name in another case is the same player: the same directory.
  const third = MemoryStore.forAgent(root, "127.0.0.1-25565", "agentbot_1", false, ticking());
  assert.equal(third.agentDir, first.agentDir);
  assert.equal(third.notes.length, 1);
  // Another server is another world: its own memory.
  assert.equal(MemoryStore.forAgent(root, "127.0.0.1-25566", "AgentBot_1", false).notes.length, 0);
});

test("an eval run: fresh per run, kept through a death and an agent restart within the run", () => {
  const runA = runMemoryRoot();
  const runB = runMemoryRoot();
  assert.notEqual(runA, runB, "every run its own directory");
  const gen0 = runStores(runA, "EvalBot");
  gen0.memory.saveNote("lesson", "the ravine has lava at its floor");
  // A death: the recorder notes where; nothing is cleared.
  const events: BodyEvent[] = [];
  const source = { eventCursor: () => events.length, eventsSince: (c: number) => events.slice(c) };
  const recorder = new MemoryRecorder(gen0.memory, source);
  const add = (e: NewBodyEvent): void => {
    events.push({ ...e, t: Date.now() } as BodyEvent);
  };
  add({ type: "death", position: { x: 5, y: 12, z: 5 }, dimension: "overworld", carried: { cobblestone: 3 } });
  add({ type: "respawn", position: { x: 0, y: 64, z: 0 }, dimension: "overworld" });
  recorder.sync();
  assert.equal(gen0.memory.notes.length, 1, "a death changes nothing of what the agent knows");
  // A restart within the run: the next generation opens the same directory.
  const gen1 = runStores(runA, "EvalBot");
  assert.deepEqual(gen1.memory.notes.map((n) => n.text), ["the ravine has lava at its floor"]);
  assert.deepEqual(gen1.memory.places.map((p) => p.kind), ["death"]);
  assert.equal(gen1.memory.agentDir, gen0.memory.agentDir);
  // The next run starts from zero.
  const other = runStores(runB, "EvalBot");
  assert.equal(other.memory.notes.length, 0);
  assert.equal(other.memory.places.length, 0);
  assert.match(memoryDigest(other.memory, here, NOW, { packs: false }), /^Memory: empty so far/);
});

test("a team: each agent writes only its own knowledge.md, all read all of it, the places stay one shared file", () => {
  const root = tempRoot();
  const clock = ticking();
  const alex = MemoryStore.forAgent(root, "w", "Alex", true, clock);
  const sam = MemoryStore.forAgent(root, "w", "Sam", true, clock);
  alex.saveNote("lava", "lava at y 11 east of base");
  sam.saveNote("food", "cows north");
  sam.saveNote("lava", "the east lava is walled off");
  alex.savePlace({ name: "iron cliff", kind: "resource", position: { x: 40, y: 70, z: 2 }, dimension: "overworld" });
  sam.savePlace({ name: "base", kind: "base", position: { x: 0, y: 64, z: 0 }, dimension: "overworld" });
  const dir = path.join(root, "w");
  assert.deepEqual(fs.readdirSync(path.join(dir, "agents")).sort(), ["Alex", "Sam"]);
  assert.doesNotMatch(read(path.join(dir, "agents", "Alex", "knowledge.md")), /cows/, "Sam's notes are not in Alex's file");
  assert.doesNotMatch(read(path.join(dir, "agents", "Sam", "knowledge.md")), /y 11/);
  assert.deepEqual(alex.notes.map((n) => [n.by, n.text]), [
    ["Alex", "lava at y 11 east of base"],
    ["Sam", "cows north"],
    ["Sam", "the east lava is walled off"]
  ]);
  assert.deepEqual(sam.places.map((p) => p.name), ["iron cliff", "base"]);
  // The digest says whose a teammate's knowledge is; its own says nothing.
  const digest = memoryDigest(alex, { position: { x: 0, y: 64, z: 0 }, dimension: "overworld" }, NOW, { packs: false });
  assert.match(digest, /Knowledge, newest first:\n- lava \(Sam's\): the east lava is walled off \(1 older on this topic\)\n- food \(Sam's\): cows north/);
  assert.match(recallText(sam, "lava", here, NOW), /\nnote lava \(Alex's, just now\): lava at y 11 east of base$/);
  // Two agents of the team writing at once lose nothing: each its own file under its own lock.
  for (let i = 0; i < 20; i++) {
    alex.saveNote(`a${i}`, "x");
    sam.saveNote(`s${i}`, "y");
  }
  assert.equal(alex.notes.length, 43);
});

test("the old notes.json is moved into the agents' knowledge.md once, each note to its writer, and kept as notes.json.migrated", () => {
  const root = tempRoot();
  const dir = path.join(root, "w");
  fs.mkdirSync(dir, { recursive: true });
  const old = [
    { topic: "iron", text: "iron in the cliff", time: "2026-11-12T10:00:00.000Z" },
    { topic: "food", text: "cows north", time: "2026-11-12T11:00:00.000Z", by: "Sam" },
    { topic: "iron", text: "the cliff is mined out", time: "2026-11-12T12:00:00.000Z" },
    { topic: "lava", text: "lava at y 11", time: "2026-11-12T13:00:00.000Z", by: "Alex" }
  ];
  fs.writeFileSync(path.join(dir, "notes.json"), JSON.stringify(old, null, 2));
  const alex = MemoryStore.forAgent(root, "w", "Alex", true, () => NOW);
  assert.equal(fs.existsSync(path.join(dir, "notes.json")), false);
  assert.deepEqual(JSON.parse(read(path.join(dir, "notes.json.migrated"))), old, "kept as it was, for a person to look at");
  // Each note in its writer's file with its own time; one without a writer in the opening agent's.
  assert.deepEqual(
    alex.notes.map((n) => [n.by, n.topic, n.text, n.time]),
    [
      ["Alex", "iron", "iron in the cliff", "2026-11-12T10:00:00.000Z"],
      ["Sam", "food", "cows north", "2026-11-12T11:00:00.000Z"],
      ["Alex", "iron", "the cliff is mined out", "2026-11-12T12:00:00.000Z"],
      ["Alex", "lava", "lava at y 11", "2026-11-12T13:00:00.000Z"]
    ]
  );
  assert.match(read(path.join(dir, "agents", "Sam", "knowledge.md")), /## food\n- \[2026-11-12 11:00:00\] cows north\n$/);
  // A second start (or a teammate's) moves nothing again.
  const sam = MemoryStore.forAgent(root, "w", "Sam", true, () => NOW);
  assert.equal(sam.notes.length, 4);
  assert.equal(MemoryStore.forAgent(root, "w", "Alex", true, () => NOW).notes.length, 4);
});

test("remembered tables and furnaces that are far (beyond 12 or another level) are marked, and code's own are one line in the digest", () => {
  const memory = MemoryStore.inMemory(() => NOW);
  const cave = { position: { x: 0, y: 40, z: 0 }, dimension: "overworld" };
  // The surface table 24 above the cave, a furnace 30 m off on the same level, a table 6 m off in the cave.
  memory.savePlace({ name: "crafting_table at 2,64,1", kind: "crafting_table", position: { x: 2, y: 64, z: 1 }, dimension: "overworld", auto: true });
  memory.savePlace({ name: "furnace at 30,40,0", kind: "furnace", position: { x: 30, y: 40, z: 0 }, dimension: "overworld", auto: true });
  memory.savePlace({ name: "crafting_table at 6,40,0", kind: "crafting_table", position: { x: 6, y: 40, z: 0 }, dimension: "overworld", auto: true });
  memory.savePlace({ name: "base furnace", kind: "furnace", position: { x: 2, y: 64, z: 3 }, dimension: "overworld" });
  memory.savePlace({ name: "iron", kind: "resource", position: { x: 3, y: 40, z: 0 }, dimension: "overworld" });
  assert.equal(farStation(memory.places[0], cave), true, "24 up: another level");
  assert.equal(farStation(memory.places[1], cave), true, "30 m off");
  assert.equal(farStation(memory.places[2], cave), false, "6 m off in the cave: near");
  assert.equal(farStation(memory.places[4], cave), false, "not a station");
  assert.equal(farStation(memory.places[0], { position: { x: 0, y: 64, z: 0 }, dimension: "overworld" }), false, "from the surface it is near");
  assert.equal(
    nearbyPlacesLine(memory, cave, 64, 8, NOW),
    "Known places within 64: iron [resource] 3 m E; crafting_table at 6,40,0 [crafting_table] 6 m E; crafting_table at 2,64,1 [crafting_table] 2 m SE, 24 up, far; base furnace [furnace] 4 m SE, 24 up, far; furnace at 30,40,0 [furnace] 30 m E, far."
  );
  const digest = memoryDigest(memory, cave, NOW, { packs: false });
  assert.equal(
    digest,
    [
      "Memory (kept across contexts; recall searches all of it):",
      "Places, nearest first:",
      "- iron [resource] (3, 40, 0) 3 m E",
      "- crafting_table at 6,40,0 [crafting_table] (6, 40, 0) 6 m E",
      "- base furnace [furnace] (2, 64, 3) 4 m SE, 24 up, far",
      "- 1 crafting table and 1 furnace recorded far from here (nearest 2 m SE, 24 up): not worth the walk"
    ].join("\n")
  );
});

test("knowledge.md's text: parsed back as written, trimmed to the newest, a line's lines kept together", () => {
  let text = knowledgeTemplate("Bot");
  const at = (i: number): string => new Date(NOW.getTime() + i * 1000).toISOString();
  for (let i = 0; i < 12; i++) text = addNote(text, { topic: `t${i % 3}`, text: i === 5 ? `line ${i}\nsecond\n\nthird` : `line ${i}`, time: at(i) });
  const parsed = parseKnowledge(text);
  assert.equal(parsed.length, 12);
  assert.equal(parsed.find((n) => n.text.startsWith("line 5"))?.text, "line 5\nsecond\n\nthird");
  assert.equal(parsed[0].time, at(0));
  const trimmed = trimKnowledge(text, 5);
  assert.deepEqual(
    parseKnowledge(trimmed).map((n) => n.text.split("\n")[0]).sort(),
    ["line 10", "line 11", "line 7", "line 8", "line 9"]
  );
  assert.match(trimmed, /^# Knowledge of Bot\n/, "the title and the comment stay");
  // Trimmed down to one topic, the others' headings go with their notes.
  const one = trimKnowledge(text, 1);
  assert.deepEqual(parseKnowledge(one).map((n) => n.text), ["line 11"]);
  assert.doesNotMatch(one, /## t0|## t1/);
  assert.equal(profileText("# Profile of X\n<!-- nothing -->\n"), "");
});
