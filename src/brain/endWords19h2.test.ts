// Round 19h2 (docs/phases/19h2.md): the End's words, the owner's word of 2026-12-04 on 19h's open points (z19a-s1,
// snap-e8efd24d): (1) the End's arrival platform is not remembered as a portal home (memory/recorder.ts
// endArrivalKnobs); (2) the NO FOOD line in the End says the End has no food at all (render.ts noFoodKnobs); (3) a give-up
// in the End is held with the End's words (endRun.ts endHoldWords), a death allowed in them only when nothing carried
// clears a crystal (src/body/crystalBook.ts endMeansOf). Fake body and clock, scripted model.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { BodyEvent, NewBodyEvent } from "../body/events";
import { NO_WAY_BACK_19H, crystalsLineKnobs, crystalsLineText, endMeansOf, freshPillars, noteGone } from "../body/crystalBook";
import { endHoldKnobs, endHoldWords } from "./endRun";
import { FakeLlmClient, callTool, lastToolResult, type FakeTurn } from "./llm/fakeClient";
import { Brain } from "./loop";
import { endArrivalKnobs, MemoryRecorder } from "./memory/recorder";
import { MemoryStore } from "./memory/store";
import { lowHealthLine, noFoodKnobs, noFoodLine, renderEvents } from "./render";
import { fakeBody, fakeObservation } from "./testing/fakeBody";

const clock = (): Date => new Date("2026-12-04T13:00:00Z");

function eventSource() {
  const events: BodyEvent[] = [];
  return {
    events,
    add: (event: NewBodyEvent) => events.push({ t: Date.now(), ...event } as BodyEvent),
    eventCursor: () => events.length,
    eventsSince: (cursor: number) => events.slice(cursor)
  };
}

function withKnob<K extends object, T>(knobs: K, key: keyof K, on: boolean, f: () => T): T {
  const before = knobs[key];
  (knobs as Record<keyof K, unknown>)[key] = on;
  try {
    return f();
  } finally {
    (knobs as Record<keyof K, unknown>)[key] = before;
  }
}

/** z19a-s1's way in at 335.4 min: the stronghold's end portal to the End's platform. */
const WAY_IN: NewBodyEvent = { type: "dimension", from: "overworld", to: "the_end", fromPosition: { x: 15354.5, y: -8, z: 7140.5 }, position: { x: 100.5, y: 49, z: 0.5 } };

test("19h2 (1): the way into the End remembers the end portal only, not the arrival platform as a portal home; the line says the way in is one way", () => {
  assert.equal(endArrivalKnobs.leaveOut, true);
  const memory = MemoryStore.inMemory(clock);
  const source = eventSource();
  const recorder = new MemoryRecorder(memory, source);
  source.add(WAY_IN);
  assert.deepEqual(recorder.sync().map((p) => [p.name, p.dimension, p.note]), [["portal to the_end at 15354,-8,7140", "overworld", "leads to the_end, arriving at 100,49,0"]]);
  assert.ok(!memory.places.some((p) => p.dimension === "the_end"), "nothing in the End");
  assert.equal(renderEvents(source.events), "Events since the last result:\n  - went from overworld at (15354.5, -8, 7140.5) through the end portal to the_end, arrived at (100.5, 49, 0.5) (the end portal remembered; the way in is one way: no portal back stands here); the inventory is kept");
  // A nether portal's trip: both ends, as before.
  source.add({ type: "dimension", from: "overworld", to: "the_nether", fromPosition: { x: 10.5, y: 64, z: 3.5 }, position: { x: 1.5, y: 70, z: 0.5 } });
  assert.deepEqual(recorder.sync().map((p) => p.name), ["portal to the_nether at 10,64,3", "portal to overworld at 1,70,0"]);
  assert.match(renderEvents(source.events.slice(-1)), /\(both portals remembered\)/);
});

test("19h2 (1): the knob off is the line: the arrival recorded as a portal to the overworld, both portals remembered", () => {
  withKnob(endArrivalKnobs, "leaveOut", false, () => {
    const memory = MemoryStore.inMemory(clock);
    const source = eventSource();
    const recorder = new MemoryRecorder(memory, source);
    source.add(WAY_IN);
    assert.deepEqual(recorder.sync().map((p) => [p.name, p.note]), [
      ["portal to the_end at 15354,-8,7140", "leads to the_end, arriving at 100,49,0"],
      ["portal to overworld at 100,49,0", "leads back to overworld, arriving near 15354,-8,7140"]
    ]);
    assert.match(renderEvents(source.events), /went from overworld at \(15354\.5, -8, 7140\.5\) to the_end, arrived at \(100\.5, 49, 0\.5\) \(both portals remembered\)/);
  });
});

/** z19a-s1's inventory at 424.1 min (the observation before turn 755). */
const Z19A: Record<string, number> = { stick: 34, iron_door: 24, torch: 23, arrow: 18, gravel: 12, warped_roots: 10, feather: 9, string: 6, warped_nylium: 5, oak_door: 4, jungle_door: 3, leather: 2, nether_brick_fence: 2, ender_eye: 1, flint_and_steel: 1, furnace: 1, golden_helmet: 1, iron_bars: 1, iron_boots: 1, iron_chestplate: 1, iron_helmet: 1, iron_ingot: 1, iron_leggings: 1, jungle_boat: 1, shield: 1, stone_sword: 1, warped_fungus: 1, water_bucket: 1, white_dye: 1 };

const END_NO_FOOD =
  "NO FOOD, health 7.5/20: health comes back only while the hunger bar is 18 or more (it is 8), and the End has no food at all (no animals, nothing grows on the island): do not look for any here. Keep the health you have: out of the dragon's path and its breath, away from endermen (do not look at one) and back from the island's edges.";

test("19h2 (2): the NO FOOD line in the End has the End's words; the overworld's and the Nether's as they were", () => {
  assert.equal(noFoodKnobs.endWords, true);
  const o = { health: 7.5, food: 8, inventory: Z19A };
  assert.equal(noFoodLine({ ...o, dimension: "the_end" }), END_NO_FOOD);
  // What the body never eats itself fills the bar in the End: named, with the call.
  assert.equal(noFoodLine({ ...o, dimension: "the_end", inventory: { ...Z19A, rotten_flesh: 5 } }), `${END_NO_FOOD} The rotten_flesh 5 you carry raise the bar: mc.eat("rotten_flesh") (hunger for a while, no harm).`);
  assert.match(noFoodLine({ ...o, dimension: "the_end", inventory: { ...Z19A, chicken: 2, rotten_flesh: 1 } }), /The rotten_flesh 1 and chicken 2 you carry raise the bar: mc\.eat\("rotten_flesh"\)/);
  for (const dimension of ["overworld", "the_nether", undefined]) {
    assert.match(noFoodLine({ ...o, ...(dimension ? { dimension } : {}) }), /^NO FOOD, health 7\.5\/20: health comes back only while the hunger bar is 18 or more \(it is 8\)\. Get food first, before anything else: animals on the surface by day .* in the Nether hoglins drop porkchops/, String(dimension));
  }
  assert.equal(noFoodLine({ ...o, dimension: "the_end", inventory: { bread: 1 } }), "", "food carried: no line");
  assert.equal(noFoodLine({ ...o, dimension: "the_end", health: 12 }), "", "health 12: no line");
  // lowHealthLine still sees the NO FOOD below in the End.
  assert.match(lowHealthLine({ health: 7.5, food: 8, inventory: Z19A, dimension: "the_end", entities: [{ name: "enderman", kind: "hostile", distance: 6 } as never] }), /a wait heals nothing now \(NO FOOD below\)/);
  withKnob(noFoodKnobs, "endWords", false, () => {
    assert.match(noFoodLine({ ...o, dimension: "the_end" }), /Get food first, before anything else: animals on the surface by day/, "the knob off: the line as it was");
  });
});

function sixOpenLine(): string {
  const pillars = freshPillars();
  for (const p of pillars.slice(0, 4)) noteGone(p, "destroyed");
  return crystalsLineText(pillars, null, endMeansOf(Z19A));
}

test("19h2 (3): a give-up in the End is held with the End's words: no means, a death allowed; a means, it still clears the crystals and no death; all cleared, the fight", () => {
  assert.equal(endHoldKnobs.on, true);
  const crystals = sixOpenLine();
  const none = endHoldWords({ dimension: "the_end", inventory: Z19A, crystals });
  assert.equal(
    none,
    "In the End only the dragon's death opens the way home: no portal leads back before it. Nothing you carry clears a crystal (no pickaxe and none to be made, 0 of the 16 blocks a tower takes, 18 arrows and no bow), and nothing in the End makes one: the dragon cannot be beaten from here, so a death is allowed now as the way back (the CRYSTALS line): you respawn in the overworld with nothing, restock there and come back through the end portal.\nPlan it again from what you carry and see now (update_plan) and run the first step now."
  );
  const bow = endHoldWords({ dimension: "the_end", inventory: { ...Z19A, bow: 1 }, crystals });
  assert.equal(
    bow,
    "In the End only the dragon's death opens the way home: no portal leads back before it. Dying on purpose is no way: it loses all you carry and may end the run. What you carry still clears the crystals: 18 arrows and a bow (mc.shoot(id)). Keep alive first: out of the dragon's path and its breath, away from endermen, back from the edges. Then the open pillars of the CRYSTALS line one at a time, then the dragon.\nPlan it again from what you carry and see now (update_plan) and run the first step now."
  );
  const all = freshPillars();
  for (const p of all) noteGone(p, "seen empty");
  assert.match(endHoldWords({ dimension: "the_end", inventory: Z19A, crystals: crystalsLineText(all, null) }) ?? "", /^In the End only the dragon's death opens the way home: no portal leads back before it\. Every pillar is cleared: the dragon fight is what is left \(the end_fight pack\)\. Keep alive first/);
  for (const words of [none, bow]) assert.doesNotMatch(words ?? "", /go much further|a few hundred to a thousand|fresh start/);
  const noLine = endHoldWords({ dimension: "the_end", inventory: Z19A }) ?? "";
  assert.ok(noLine.includes("Dying on purpose is no way") && noLine.includes("Make do with what is here.") && !noLine.includes("Every pillar is cleared"), `no CRYSTALS line read: no death allowed, no fight said open: ${noLine}`);
  assert.equal(endHoldWords({ dimension: "overworld", inventory: Z19A, crystals }), null, "out of the End: the holds' words as they were");
  assert.equal(endHoldWords({ dimension: "the_nether", inventory: Z19A }), null);
  withKnob(endHoldKnobs, "on", false, () => assert.equal(endHoldWords({ dimension: "the_end", inventory: Z19A, crystals }), null, "the knob off"));
  // The CRYSTALS line's knob off: no death allowed in the hold either (the two say the same).
  withKnob(crystalsLineKnobs, "noMeansDeath", false, () => {
    const off = endHoldWords({ dimension: "the_end", inventory: Z19A, crystals: crystalsLineText(freshPillars(), null, endMeansOf(Z19A)) }) ?? "";
    assert.match(off, /Dying on purpose is no way: it loses all you carry and may end the run\. Keep alive first: .* Make do with what is here\.\n/);
    assert.ok(crystalsLineText(freshPillars(), null, endMeansOf(Z19A)).endsWith(NO_WAY_BACK_19H));
  });
});

/** A whole run in the End (z19a-s1 at 352.8 min: no means, six pillars open); `inventory` what the bot carries. */
function endRun(script: FakeTurn[], inventory: Record<string, number>, options: { die?: boolean } = {}) {
  const body = fakeBody((code, world) => {
    if (code !== "die") return {};
    world.addEvent({ type: "chat", message: "EvalBot was slain by Enderman", source: "system" });
    world.addEvent({ type: "death", position: { x: 40.5, y: 60, z: 10.5 }, dimension: "the_end", carried: {} });
    world.addEvent({ type: "respawn", position: { x: 0, y: 70, z: 0 }, dimension: "overworld" });
    return { status: "interrupted", error: { code: "aborted", message: "the program was interrupted: the bot died" } };
  });
  body.inventory = { ...inventory };
  const observe = () => fakeObservation({ dimension: "the_end", position: { x: 100.4, y: 55, z: -0.4 }, inventory: { ...body.inventory }, crystals: sixOpenLine() });
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const brain = new Brain({
    llm: new FakeLlmClient(script),
    body: { ...body, observe, username: () => "EvalBot" },
    goal: "Kill the ender dragon.",
    trace: (type, data) => traces.push({ type, data }),
    checkIntervalMs: 10,
    deadline: Date.now() + (options.die ? 60 : 300) * 60_000
  });
  return { brain, traces };
}

test("19h2 (3): the whole run's hold in the End answers with the End's words, not the far walk (z19a-s1's give-up at 352.8 min)", async () => {
  const held: string[] = [];
  const { brain, traces } = endRun(
    [
      callTool("run_program", { code: "fine", timeout_seconds: null }),
      callTool("finish", { success: false, summary: "no bow, table, pickaxe or tower blocks in the End; the arrival platform has no usable return portal" }),
      (request) => {
        held.push(lastToolResult(request));
        return callTool("run_program", { code: "fine", timeout_seconds: null });
      },
      callTool("finish", { success: true, summary: "went on", criterion_observed: "x" })
    ],
    Z19A
  );
  assert.equal((await brain.run()).summary, "went on");
  assert.match(held[0], /^Not ended: you give up with \d+ min of this run's time left\. The goal is the whole game\.\nIn the End only the dragon's death opens the way home: no portal leads back before it\. Nothing you carry clears a crystal \(no pickaxe and none to be made, 0 of the 16 blocks a tower takes, 18 arrows and no bow\), and nothing in the End makes one: the dragon cannot be beaten from here, so a death is allowed now as the way back/);
  assert.doesNotMatch(held[0], /go much further|a few hundred to a thousand|mine on/);
  assert.deepEqual(traces.filter((t) => t.type === "brain_give_up_held").map((t) => [t.data.wholeRun, t.data.end]), [[true, true]]);
});

test("19h2 (3): the whole run's hold in the End with a bow carried: the crystals still cleared, no death; the knob off: the overworld's words", async () => {
  const held: string[] = [];
  const turns = (): FakeTurn[] => [
    callTool("run_program", { code: "fine", timeout_seconds: null }),
    callTool("finish", { success: false, summary: "stuck in the End" }),
    (request) => {
      held.push(lastToolResult(request));
      return callTool("run_program", { code: "fine", timeout_seconds: null });
    },
    callTool("finish", { success: true, summary: "went on", criterion_observed: "x" })
  ];
  await endRun(turns(), { ...Z19A, bow: 1 }).brain.run();
  assert.match(held[0], /\nIn the End only the dragon's death opens the way home: no portal leads back before it\. Dying on purpose is no way: it loses all you carry and may end the run\. What you carry still clears the crystals: 18 arrows and a bow \(mc\.shoot\(id\)\)\./);
  const before = endHoldKnobs.on;
  endHoldKnobs.on = false;
  try {
    await endRun(turns(), Z19A).brain.run();
  } finally {
    endHoldKnobs.on = before;
  }
  assert.match(held[1], /go much further, a few hundred to a thousand blocks/, "the knob off: the line's words");
});

test("19h2 (3): a give-up in the End after a death is held with the End's words, not the fresh start's", async () => {
  const held: string[] = [];
  const { brain, traces } = endRun(
    [
      callTool("run_program", { code: "die", timeout_seconds: null }),
      callTool("finish", { success: false, summary: "stuck" }),
      (request) => {
        held.push(lastToolResult(request));
        return callTool("run_program", { code: "fine", timeout_seconds: null });
      },
      callTool("finish", { success: true, summary: "went on", criterion_observed: "x" })
    ],
    { ...Z19A, bow: 1 },
    { die: true }
  );
  await brain.run();
  assert.match(held[0], /^Not ended: you give up after a death with \d+ min of this task's time left \(1 death so far\)\. You died 0 s ago \(EvalBot was slain by Enderman\)/);
  assert.match(held[0], /\nIn the End only the dragon's death opens the way home: no portal leads back before it\. Dying on purpose is no way/);
  assert.doesNotMatch(held[0], /A respawn is a fresh start/);
  assert.deepEqual(traces.filter((t) => t.type === "brain_give_up_held").map((t) => t.data.end), [true]);
});
