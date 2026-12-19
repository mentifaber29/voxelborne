// The overlay's state as a pure function of the trace (ov1): the HUD, the task, the plan step, the
// program and its mc call, the reflexes; old traces read by their fallbacks; the timeline's seek.
import assert from "node:assert/strict";
import { test } from "node:test";
import { activeReflexes, applyRecord, CHAT_KEEP, chatChanges, chatShown, emptyOverlay, OverlayTimeline, parseTrace, programLabel, readClock, reduceRecords, reflexKind, reflexLabel, skillLine, sinceText, type OverlayRecord } from "./state";

const r = (t: number, type: string, data: Record<string, unknown> = {}): OverlayRecord => ({ t, type, ...data });
const sword = { name: "diamond_sword", count: 1, dur: 0.75 };

test("the HUD: overlay_start, then the hotbar, the held slot and the equipment as they change", () => {
  const s = reduceRecords([
    r(10, "overlay_start", { hotbar: [sword, null, { name: "bread", count: 8 }], held: 0, armor: { head: { name: "golden_helmet", count: 1 } }, offhand: { name: "shield", count: 1, dur: 1 }, health: 20, food: 18 }),
    r(20, "hotbar", { slots: [sword, { name: "cobblestone", count: 64 }, { name: "bread", count: 7 }, null, null, null, null, null, { name: "torch", count: 3 }] }),
    r(30, "held", { slot: 8 }),
    r(40, "equipment", { head: { name: "iron_helmet", count: 1, dur: 0.5 }, chest: null, legs: null, feet: { name: "iron_boots", count: 1 }, offhand: null }),
    r(50, "vitals", { health: 13.5, food: 17 })
  ]);
  assert.equal(s.hotbar?.length, 9);
  assert.deepEqual(s.hotbar?.[1], { name: "cobblestone", count: 64 });
  assert.equal(s.hotbar?.[3], null);
  assert.equal(s.held, 8);
  assert.deepEqual(s.armor, { head: { name: "iron_helmet", count: 1, dur: 0.5 }, chest: null, legs: null, feet: { name: "iron_boots", count: 1 } });
  assert.equal(s.offhand, null);
  assert.equal(s.health, 13.5);
  assert.equal(s.food, 17);
  assert.equal(s.t, 50);
  assert.equal(s.has.hud, true);
});

test("a record it does not read leaves the state itself; the state is never changed in place", () => {
  const s = applyRecord(emptyOverlay(), r(5, "held", { slot: 2 }));
  assert.equal(applyRecord(s, r(6, "brain_llm_retry", {})), s);
  assert.equal(applyRecord(s, r(7, "held", { slot: 12 })), s, "a slot outside the hotbar");
  const next = applyRecord(s, r(8, "held", { slot: 4 }));
  assert.equal(s.held, 2);
  assert.equal(next.held, 4);
});

test("the goal, the plan step and the program with its mc calls, from the new records", () => {
  const records = [
    r(0, "run_start", { goal: "the run's goal" }),
    r(100, "agent_task_start", { goal: "Kill the ender dragon", addedBy: "owner" }),
    r(200, "plan_now", { steps: [{ title: "Gather wood", status: "done" }, { title: "Mine iron", status: "in_progress" }, { title: "Go to the Nether", status: "pending" }], current: 1 }),
    r(300, "program_start", { label: "mine the iron vein", calls: ["mine", "goTo"] }),
    r(310, "mc_call", { name: "goTo", phase: "start" }),
    r(400, "mc_call", { name: "mine", phase: "start" })
  ];
  const s = reduceRecords(records);
  assert.deepEqual(s.goal, { text: "Kill the ender dragon", since: 100, by: "owner" });
  assert.equal(s.runGoal, "the run's goal");
  assert.equal(s.plan?.current, 1);
  assert.equal(s.plan?.steps[1].title, "Mine iron");
  assert.deepEqual(skillLine(s), { main: "mc.mine", sub: "mine the iron vein", since: 400 });

  const later = reduceRecords([r(500, "mc_call", { name: "mine", phase: "end" })], s);
  assert.deepEqual(skillLine(later), { main: "mc.goTo", sub: "mine the iron vein", since: 310 });
  const done = reduceRecords([r(600, "mc_call", { name: "goTo", phase: "end" }), r(610, "program_end", { status: "ok" })], later);
  assert.equal(skillLine(done), null);
  // The step keeps its start while the same step stays current; a new one starts it anew.
  const same = applyRecord(done, r(700, "plan_now", { steps: [{ title: "Gather wood", status: "done" }, { title: "Mine iron", status: "in_progress" }, { title: "Go to the Nether", status: "pending" }], current: 1 }));
  assert.equal(same.plan?.since, 200);
  const next = applyRecord(same, r(800, "plan_now", { steps: [{ title: "Gather wood", status: "done" }, { title: "Mine iron", status: "done" }, { title: "Go to the Nether", status: "pending" }], current: 2 }));
  assert.deepEqual([next.plan?.current, next.plan?.since], [2, 800]);
  const ended = applyRecord(next, r(900, "agent_task_end", { outcome: "done" }));
  assert.equal(ended.goal, null);
  assert.equal(ended.plan, null);
});

test("reflexes: one takeover at a time, a meal beside it, each ended by its own record", () => {
  let s = reduceRecords([
    r(0, "meal_start", { food: 12 }),
    r(10, "reaction_start", { name: "defend", why: "zombie at hand", limitMs: 8000 }),
    r(20, "reaction_start", { name: "flee", why: "creeper 3 blocks away", limitMs: 10000 })
  ]);
  assert.deepEqual(s.reflexes.map((x) => x.name), ["eat", "flee"]);
  s = reduceRecords([r(30, "reaction_end", { name: "flee", outcome: "done" }), r(40, "meal_end", { ate: "bread" })], s);
  assert.deepEqual(s.reflexes, []);
  assert.equal(s.has.reflexEnd, true);
  // A death ends what the bot was doing.
  s = reduceRecords([r(50, "reaction_start", { name: "escape_lava", why: "in lava" }), r(60, "mc_call", { name: "dig", phase: "start" }), r(70, "death", {})], s);
  assert.deepEqual([s.reflexes.length, s.calls.length, s.deaths], [0, 0, 1]);
});

test("an old trace: a reflex held until its limit, the plan from update_plan, a program from brain_llm", () => {
  const s = reduceRecords([
    r(1000, "reaction_start", { name: "out_of_breath", why: "air 2/20", limitMs: 5000 }),
    r(2000, "brain_llm", { calls: [{ name: "run_program", callId: "a" }] }),
    r(2500, "brain_tool", { tool: "update_plan", arguments: { steps: [{ title: "Find a village", status: "in_progress" }, { title: "Trade", status: "pending" }] } })
  ]);
  assert.equal(activeReflexes(s, 6000).length, 1);
  assert.equal(activeReflexes(s, 7600).length, 0, "past the limit and its grace");
  assert.equal(s.plan?.steps[s.plan.current ?? -1]?.title, "Find a village");
  assert.equal(s.program?.label, "a program");
  const after = applyRecord(s, r(3000, "brain_tool", { tool: "run_program", arguments: { code: "" } }));
  assert.equal(after.program, null);
  // With plan_now in the trace, update_plan's own statuses are not taken over the stored plan.
  const stored = reduceRecords([r(10, "plan_now", { steps: [{ title: "A", status: "in_progress" }], current: 0 }), r(11, "brain_tool", { tool: "update_plan", arguments: { steps: [{ title: "B", status: "in_progress" }] } })]);
  assert.equal(stored.plan?.steps[0].title, "A");
});

test("idle, the build tool's job and the end of the run", () => {
  let s = reduceRecords([r(0, "agent_idle_start", {}), r(5, "build_started", { structure: "cottage" })]);
  assert.deepEqual(s.idle, { since: 0 });
  assert.deepEqual(skillLine(s), { main: "building cottage", sub: null, since: 5 });
  s = reduceRecords([r(9, "agent_idle_end", {}), r(10, "build_ended", {}), r(20, "run_end", {})], s);
  assert.deepEqual([s.idle, s.build, s.ended], [null, null, true]);
});

test("the timeline: the state at any time, records of a team's other bots left out, the clock found", () => {
  const text = [
    JSON.stringify(r(0, "overlay_start", { clock: { epochMs: 1_000_000, gameAge: 4000, timeOfDay: 1000 }, hotbar: [], held: 0 })),
    JSON.stringify(r(50, "run_start", { goal: "g", clock: { epochMs: 1_000_050, t0EpochMs: 1_000_000, gameAge: 4001, timeOfDay: 1001 } })),
    JSON.stringify(r(100, "held", { slot: 3 })),
    JSON.stringify(r(150, "held", { slot: 7, bot: "mate1" })),
    "{cut",
    JSON.stringify(r(200, "reaction_start", { name: "flee", why: "x" })),
    JSON.stringify(r(250, "death", { x: 1, y: 2, z: 3 }))
  ].join("\n");
  const tl = OverlayTimeline.fromText(text);
  assert.equal(tl.at(-1).held, null);
  assert.equal(tl.at(99).held, 0);
  assert.equal(tl.at(100).held, 3);
  assert.equal(tl.at(180).held, 3, "the mate's record is not the root bot's");
  assert.equal(tl.at(220).reflexes[0]?.name, "flee");
  assert.equal(tl.at(260).deaths, 1);
  assert.deepEqual([tl.start, tl.end], [0, 250]);
  assert.deepEqual(tl.clock, { epochMs: 1_000_050, t0EpochMs: 1_000_000, gameAge: 4001, timeOfDay: 1001 });
  assert.deepEqual(tl.marks.map((m) => m.kind), ["reflex", "death"]);
  assert.equal(parseTrace(text).length, 6);
});

test("readClock: t0 from the record's own t when the clock does not say it", () => {
  assert.deepEqual(readClock(r(250, "overlay_start", { clock: { epochMs: 10_250, gameAge: null } })), { epochMs: 10_250, t0EpochMs: 10_000, gameAge: null, timeOfDay: null });
  assert.equal(readClock(r(0, "run_start", {})), null);
});

test("labels: a program by its first comment or its mc calls, reflexes by name and kind", () => {
  assert.deepEqual(programLabel("// Mine the iron vein below\nawait mc.mine('iron_ore', 3);\nawait mc.goTo(1,2,3);"), { label: "Mine the iron vein below", calls: ["mine", "goTo"] });
  assert.equal(programLabel("await mc.craft('stick', 4); await mc.craft('x'); await mc.equip('a'); await mc.eat();").label, "program: mc.craft, mc.equip, mc.eat");
  // A comment inside the code explains a line, it is no title; the mere looks are left out.
  assert.equal(programLabel("const inv = mc.inventory();\n// what a block gives\nawait mc.goTo(1, 2, 3);\nawait mc.pillar(3);").label, "program: mc.goTo, mc.pillar");
  assert.equal(programLabel("const seen = mc.observe(); return seen;").label, "program: mc.observe");
  assert.equal(programLabel("return 1;").label, "a program");
  assert.equal(reflexLabel("out_of_breath"), "Getting air");
  assert.equal(reflexLabel("some_new_one"), "Some new one");
  assert.deepEqual([reflexKind("flee"), reflexKind("eat"), reflexKind("cook")], ["danger", "need", "chore"]);
  assert.deepEqual([sinceText(0, 12_400), sinceText(0, 185_000), sinceText(0, 3_900_000)], ["12 s", "3 min", "1 h 5 min"]);
});

// ov3: the game's chat in the overlay (ReplayMod renders the world alone, so a video's chat is drawn from the trace).
test("ov3: chat lines are kept as the eval's runner wrote them; the line over the hotbar is none", () => {
  const s = reduceRecords([
    r(100, "chat", { position: "chat", message: "<Toby> I am starting with wood and basic tools." }),
    r(200, "chat", { position: "system", message: "Toby has made the advancement [Stone Age]" }),
    r(300, "chat", { position: "game_info", message: "Sleeping through this night" }),
    r(400, "chat", { position: "chat", message: "   " }),
    r(500, "chat", { position: "chat", message: "<Ada> hi", bot: "Leo" })
  ]);
  assert.deepEqual(s.chat, [
    { text: "<Toby> I am starting with wood and basic tools.", at: 100, system: false },
    { text: "Toby has made the advancement [Stone Age]", at: 200, system: true }
  ]);
  // The records that are no lines leave the state itself: no picture drawn anew for them.
  assert.equal(s.t, 200);
  // A record without its position (a trace of a tool) is a player's line.
  assert.equal(applyRecord(emptyOverlay(), r(7, "chat", { message: "seed 222" })).chat[0].system, false);
});

test("ov3: the state keeps as many lines as the game's closed chat shows", () => {
  const s = reduceRecords(Array.from({ length: CHAT_KEEP + 3 }, (_, i) => r(1000 + i, "chat", { position: "chat", message: `line ${i}` })));
  assert.equal(s.chat.length, CHAT_KEEP);
  assert.equal(s.chat[0].text, "line 3");
  assert.equal(s.chat[CHAT_KEEP - 1].text, `line ${CHAT_KEEP + 2}`);
});

test("ov3: a line is shown for ten seconds, the last of them fading in steps, and then gone", () => {
  const s = reduceRecords([r(1000, "chat", { position: "chat", message: "<Toby> one" }), r(4000, "chat", { position: "system", message: "two" })]);
  assert.deepEqual(chatShown(s, 4000), [{ text: "<Toby> one", system: false, opacity: 1 }, { text: "two", system: true, opacity: 1 }]);
  assert.equal(chatShown(s, 9999)[0].opacity, 1);
  assert.ok(chatShown(s, 10_000)[0].opacity < 1);
  assert.ok(chatShown(s, 10_900)[0].opacity < chatShown(s, 10_000)[0].opacity);
  assert.ok(chatShown(s, 10_999)[0].opacity > 0);
  assert.deepEqual(chatShown(s, 11_000).map((l) => l.text), ["two"]);
  assert.deepEqual(chatShown(s, 14_000), []);
  // Another length: the line's whole time, the fade its last second.
  assert.equal(chatShown(s, 20_000, 30_000).length, 2);
  assert.equal(chatShown(s, 5000, 0.5 * 1000).length, 0);
  // A state from before ov3 (a hub of an older commit) has no lines.
  assert.deepEqual(chatShown({ ...emptyOverlay(), chat: undefined as never }, 5), []);
});

test("ov3: chatChanges names every moment a line looks otherwise", () => {
  for (const visible of [10_000, 4000, 700]) {
    const s = reduceRecords([r(1000, "chat", { position: "chat", message: "x" })]);
    const changes = chatChanges(1000, visible);
    const look = (t: number): string => JSON.stringify(chatShown(s, t, visible));
    let last = look(1000);
    for (let t = 1001; t <= 1000 + visible + 50; t++) {
      const now = look(t);
      if (now !== last) assert.ok(changes.includes(t), `the line changes at ${t} (shown for ${visible} ms), which chatChanges does not name`);
      last = now;
    }
    assert.equal(changes[changes.length - 1], 1000 + visible);
  }
});
