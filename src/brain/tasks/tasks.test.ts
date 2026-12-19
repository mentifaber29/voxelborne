import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { journalDigest, journalLine, searchJournal, sessionsText } from "./describe";
import { TaskStore, agentFileName, sameGoal, type JournalEntry } from "./store";

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "mc-tasks-test-"));
}

/** A clock the test moves by hand. */
function clock(start = "2026-11-14T10:00:00Z"): { now: () => Date; advance: (seconds: number) => void } {
  let t = Date.parse(start);
  return { now: () => new Date(t), advance: (seconds) => (t += seconds * 1000) };
}

const END = { llmCalls: 0, deaths: 0, problems: [] as string[] };

test("the plan files and the journal live beside the memory files, per agent, as JSON", () => {
  const root = tempRoot();
  const c = clock();
  const tasks = TaskStore.open(root, "127.0.0.1:25565", "Agent Bot/1", c.now);
  const begun = tasks.begin("  Obtain an iron pickaxe. ");
  assert.equal(begun.resumed, false);
  assert.equal(begun.task.goal, "Obtain an iron pickaxe.");
  tasks.startSession(false);
  begun.task.steps = [{ title: "Get logs", status: "done", verified: true, verifiedAt: c.now().toISOString(), doneWhen: { type: "inventory", item: "*_log", min: 3 } }];
  tasks.save();

  const dir = path.join(root, "127.0.0.1_25565");
  assert.equal(agentFileName("Agent Bot/1"), "Agent_Bot_1");
  assert.deepEqual(fs.readdirSync(dir).sort(), ["plans.Agent_Bot_1"]);
  const planFile = path.join(dir, "plans.Agent_Bot_1", `${begun.task.id}.json`);
  assert.equal(tasks.planFile, planFile, "one plan file per task, named by its id");
  const saved = JSON.parse(fs.readFileSync(planFile, "utf8"));
  assert.equal(saved.status, "open");
  assert.equal(saved.steps[0].title, "Get logs");
  assert.equal(saved.sessions.length, 1);
  assert.ok(fs.readFileSync(planFile, "utf8").includes('\n  "goal"'), "human-readable JSON");

  // A stop leaves the task open and writes its journal entry as stopped.
  c.advance(300);
  const stopped = tasks.endSession({ ...END, how: "stopped", outcome: "stopped", llmCalls: 12, deaths: 1, problems: ["died at (1, 2, 3) in overworld"] });
  assert.equal(stopped.outcome, "stopped");
  assert.equal(stopped.workedSeconds, 300);
  assert.equal(stopped.llmCalls, 12);
  assert.equal(tasks.openTask()?.goal, "Obtain an iron pickaxe.");
  assert.deepEqual(fs.readdirSync(dir).sort(), ["journal.Agent_Bot_1.json", "plans.Agent_Bot_1"]);
  assert.equal(fs.readdirSync(path.join(dir, "plans.Agent_Bot_1")).filter((f) => f.endsWith(".tmp")).length, 0);

  // A new process (a new store on the same files) with the same goal goes on with it.
  c.advance(60);
  const again = TaskStore.open(root, "127.0.0.1:25565", "Agent Bot/1", c.now);
  const resumed = again.begin("obtain an  IRON pickaxe.");
  assert.equal(resumed.resumed, true);
  assert.equal(resumed.task.id, begun.task.id);
  assert.equal(resumed.task.steps[0].verified, true);
  again.startSession(true);
  c.advance(120);
  const finished = again.endSession({ ...END, how: "finished", outcome: "finished", llmCalls: 5, claimedSuccess: true, summary: "Made it.", problems: [] });
  assert.equal(finished.sessions, 2);
  assert.equal(finished.workedSeconds, 420);
  assert.equal(finished.llmCalls, 17);
  assert.equal(finished.deaths, 1);
  assert.deepEqual(finished.problems, ["died at (1, 2, 3) in overworld"], "problems of earlier sessions stay");
  assert.equal(again.journal.length, 1, "one entry per task, replaced by the later session");
  assert.equal(again.openTask(), null, "a finished task is closed");
  assert.equal(again.current?.status, "finished");
});

test("another goal closes the open task as abandoned; a process that died leaves a session without an end", () => {
  const c = clock();
  const tasks = TaskStore.inMemory("bot", c.now);
  tasks.begin("Light the mine.");
  tasks.startSession(false);
  // The process dies here: no endSession.
  c.advance(90);
  const next = tasks.begin("Make a bed.");
  assert.equal(next.resumed, false);
  assert.ok(next.abandoned);
  assert.equal(next.abandoned.outcome, "abandoned");
  assert.equal(next.abandoned.goal, "Light the mine.");
  assert.match(next.abandoned.problems[0], /set aside unfinished for a new task: Make a bed\./);
  assert.equal(tasks.journal.length, 1);
  assert.equal(tasks.openTask()?.goal, "Make a bed.");
  assert.notEqual(next.task.id, next.abandoned.id);

  // The same goal after a dead process: the session gets an end.
  const c2 = clock();
  const store = TaskStore.inMemory("bot", c2.now);
  store.begin("Make a bed.");
  store.startSession(false);
  c2.advance(30);
  store.save();
  c2.advance(600);
  const back = store.begin("Make a bed.");
  assert.equal(back.resumed, true);
  assert.equal(back.task.sessions[0].how, "ended without a record (the process was gone)");
  assert.equal(back.task.sessions[0].endedAt, "2026-11-14T10:00:30.000Z", "it ended, at the latest, when the file was last written");
});

test("sameGoal ignores case and spacing only", () => {
  assert.equal(sameGoal("Obtain a diamond.", " obtain  a DIAMOND. "), true);
  assert.equal(sameGoal("Obtain a diamond.", "Obtain two diamonds."), false);
});

test("a damaged plan file is set aside and the agent starts without it", () => {
  const root = tempRoot();
  const tasks = TaskStore.open(root, "w", "bot");
  tasks.begin("x");
  const id = tasks.current?.id;
  fs.writeFileSync(tasks.planFile as string, "{ not json");
  const reopened = TaskStore.open(root, "w", "bot");
  assert.equal(reopened.openTask(), null);
  assert.ok(fs.readdirSync(path.join(root, "w", "plans.bot")).some((f) => f.startsWith(`${id}.json.damaged-`)));
});

test("round 1's single plan file becomes the first file of the plans directory", () => {
  const root = tempRoot();
  const dir = path.join(root, "w");
  fs.mkdirSync(dir, { recursive: true });
  const old = { version: 1, id: "20261114T153017-0fb6", agent: "bot", goal: "Craft a stone pickaxe.", status: "open", startedAt: "2026-11-14T15:30:17.137Z", updatedAt: "2026-11-14T15:31:34.737Z", sessions: [], steps: [] };
  fs.writeFileSync(path.join(dir, "plan.bot.json"), JSON.stringify(old));
  const tasks = TaskStore.open(root, "w", "bot");
  assert.equal(tasks.openTask()?.id, "20261114T153017-0fb6");
  assert.deepEqual(fs.readdirSync(dir).sort(), ["plans.bot"]);
  assert.equal(tasks.begin("craft a stone pickaxe.").resumed, true);
});

test("tasks of a queue: each by its own id, others left open beside it; set aside and cancelled", () => {
  const c = clock();
  const tasks = TaskStore.inMemory("bot", c.now);
  const a = tasks.beginTask("a", "Mine 8 iron ore.");
  assert.equal(a.resumed, false);
  tasks.startSession(false);
  c.advance(30);
  const aside = tasks.endSession({ ...END, how: "set aside for the urgent task: Make a bed.", outcome: "set_aside" });
  assert.equal(aside.outcome, "set_aside");
  assert.equal(aside.putAside, 1);
  assert.equal(tasks.get("a")?.status, "open");
  tasks.beginTask("u", "Make a bed.");
  tasks.startSession(false);
  tasks.endSession({ ...END, how: "finished", outcome: "finished", claimedSuccess: true, summary: "Bed." });
  assert.equal(tasks.get("a")?.status, "open", "a task begun after it does not touch it");
  assert.deepEqual(tasks.openTasks().map((t) => t.id), ["a"]);
  const again = tasks.beginTask("a", "Mine 8 iron ore.");
  assert.equal(again.resumed, true);
  tasks.startSession(true);
  c.advance(30);
  const done = tasks.endSession({ ...END, how: "finished", outcome: "finished", claimedSuccess: true, summary: "Eight." });
  assert.equal(done.sessions, 2);
  assert.equal(done.putAside, 1, "one entry, put aside once, then finished");
  assert.match(journalLine(done, c.now()), /finished, success claimed, 60 s of work over 2 sessions, put aside once\./);
  // A set aside task someone cancels: closed while not running.
  tasks.beginTask("b", "Light the mine.");
  tasks.startSession(false);
  tasks.endSession({ ...END, how: "set aside", outcome: "set_aside" });
  const cancelled = tasks.closeTask("b", "cancelled", ["cancelled by Dev"]);
  assert.equal(cancelled?.outcome, "cancelled");
  assert.equal(tasks.get("b")?.status, "cancelled");
  assert.equal(tasks.closeTask("b", "cancelled", []), null, "only an open task");
});

function entry(overrides: Partial<JournalEntry>): JournalEntry {
  return {
    id: "t1",
    goal: "Obtain an iron pickaxe.",
    outcome: "finished",
    startedAt: "2026-11-14T09:00:00Z",
    endedAt: "2026-11-14T09:30:00Z",
    workedSeconds: 1500,
    sessions: 1,
    deaths: 0,
    llmCalls: 40,
    steps: { done: 5, total: 5 },
    problems: [],
    ...overrides
  };
}

test("journal lines say what was asked, how it ended, how long, what went wrong and in whose words", () => {
  const now = new Date("2026-11-14T10:00:00Z");
  const line = journalLine(
    entry({ claimedSuccess: true, sessions: 2, deaths: 1, problems: ["died at (4, 12, -7) in overworld: Bot was slain by Zombie"], summary: "Iron from the cave east of the start." }),
    now
  );
  assert.equal(
    line,
    '30 min ago: "Obtain an iron pickaxe." finished, success claimed, 25 min of work over 2 sessions, 1 death, 5 of 5 steps done. Went wrong: died at (4, 12, -7) in overworld: Bot was slain by Zombie. Your summary: Iron from the cave east of the start.'
  );
  assert.match(journalLine(entry({ outcome: "stopped", criterion: "torches every 8 blocks", observed: "x" }), now), /stopped from outside, still open.*Criterion: torches every 8 blocks\. Observed: x\./);

  const digest = journalDigest([entry({ id: "a", goal: "first" }), entry({ id: "b", goal: "second", outcome: "gave_up" }), entry({ id: "c", goal: "current" })], now, "c");
  assert.match(digest, /^Journal of earlier tasks, newest first \(recall searches all of it\):\n- 30 min ago: "second" gave up/);
  assert.doesNotMatch(digest, /current/, "the task at hand is left out");
  assert.equal(journalDigest([], now), "Journal of earlier tasks: none yet.");
  const many = journalDigest(Array.from({ length: 12 }, (_, i) => entry({ id: `e${i}`, goal: `task ${i}`, summary: "s".repeat(200) })), now);
  assert.ok(many.length <= 2100, `digest is ${many.length} characters`);
  assert.match(many, /older tasks\)$/);

  const found = searchJournal([entry({ id: "a", goal: "Make a bed", summary: "sheep were far" }), entry({ id: "b", problems: ["lava in the cave"] })], ["lava"]);
  assert.deepEqual(found.map((e) => e.id), ["b"]);
});

test("sessionsText sums up the earlier sessions of a task being resumed", () => {
  const c = clock();
  const tasks = TaskStore.inMemory("bot", c.now);
  const { task } = tasks.begin("Obtain an iron pickaxe.");
  tasks.startSession(false);
  c.advance(240);
  tasks.endSession({ ...END, how: "stopped", outcome: "stopped", deaths: 1 });
  c.advance(120);
  assert.equal(sessionsText(task, c.now()), "It was begun 6 min ago and worked on in 1 earlier session, 4 min in all, with 1 death. The last one ended 2 min ago: stopped.");
});

test("what a session left open is replaced by the next session's end; what stays true is kept", () => {
  const c = clock();
  const tasks = TaskStore.inMemory("bot", c.now);
  tasks.begin("Obtain a stone pickaxe and a furnace.");
  tasks.startSession(false);
  c.advance(60);
  const first = tasks.endSession({ ...END, how: "stopped", outcome: "stopped", problems: ["died at (1, 2, 3) in overworld: bot drowned"], atEnd: ['step 1 "Mine cobblestone" not done after 1 program (0 ok, 1 interrupted)'] });
  assert.deepEqual(first.atEnd, ['step 1 "Mine cobblestone" not done after 1 program (0 ok, 1 interrupted)']);
  tasks.begin("Obtain a stone pickaxe and a furnace.");
  tasks.startSession(true);
  c.advance(60);
  const done = tasks.endSession({ ...END, how: "finished", outcome: "finished", claimedSuccess: true, problems: [], atEnd: [] });
  assert.deepEqual(done.problems, ["died at (1, 2, 3) in overworld: bot drowned"]);
  assert.equal(done.atEnd, undefined);
  // A task set aside keeps what its last session left.
  const other = TaskStore.inMemory("bot", c.now);
  other.begin("Light the mine.");
  other.startSession(false);
  other.endSession({ ...END, how: "stopped", outcome: "stopped", atEnd: ['step 2 "Place torches" not done after 2 programs (1 ok, 1 error)'] });
  const { abandoned } = other.begin("Obtain a stone pickaxe and a furnace.");
  assert.deepEqual(abandoned?.atEnd, ['step 2 "Place torches" not done after 2 programs (1 ok, 1 error)']);
  assert.equal(
    journalLine(abandoned as JournalEntry, c.now()),
    'just now: "Light the mine." abandoned (set aside unfinished), 0 s of work. Went wrong: set aside unfinished for a new task: Obtain a stone pickaxe and a furnace. Left at the end: step 2 "Place torches" not done after 2 programs (1 ok, 1 error).'
  );
});
