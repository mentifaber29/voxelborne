// Phase 5e, recovering after a death: what code knows after a death and keeps in front of the
// model (the death watch), the built-in helper that walks over the things, and the rule on giving
// up after a death. Fake body and clock, scripted model.
import assert from "node:assert/strict";
import vm from "node:vm";
import { test } from "node:test";
import type { BodyEvent, NewBodyEvent } from "../body/events";
import { checkHelper } from "../body/program";
import { BUILTIN_HELPERS, withBuiltins } from "./builtinHelpers";
import { DeathWatch, ITEM_LIFETIME_MS, lossOf } from "./deathWatch";
import { FakeLlmClient, callTool, lastToolResult, type FakeTurn } from "./llm/fakeClient";
import { Brain, MINE_ON_WORDS, miningGiveUp } from "./loop";
import { SYSTEM_PROMPT } from "./prompt";
import { fakeBody, fakeObservation } from "./testing/fakeBody";
import { ironReserveKnobs } from "../body/ironReserve";

// 14s3: these pin the line's gate (the set, the food, the boat); the reserve's iron at the gate is netherGate14s3.test.ts's.
ironReserveKnobs.gate = false;

function eventBody(name = "EvalBot") {
  const events: BodyEvent[] = [];
  let t = 1_000_000;
  return {
    events,
    at: (ms: number) => {
      t = ms;
    },
    add: (event: NewBodyEvent) => events.push({ t, ...event } as BodyEvent),
    eventCursor: () => events.length,
    eventsSince: (cursor: number) => events.slice(cursor),
    username: () => name
  };
}

const DEATH_AT = { x: 40.7, y: 12, z: -7.2 };
const CARRIED = { iron_pickaxe: 1, raw_iron: 5 };

test("the death watch keeps the death and its clock: where the things lie, how far, how long they last, then that they are gone", () => {
  let now = 1_000_000;
  const body = eventBody();
  const watch = new DeathWatch(body, () => now);
  body.add({ type: "death", position: DEATH_AT, dimension: "overworld", carried: CARRIED });
  body.add({ type: "chat", message: "EvalBot was slain by Zombie", source: "system" });
  body.add({ type: "respawn", position: { x: 0, y: 70, z: 0 }, dimension: "overworld" });
  const here = fakeObservation({ position: { x: 0.5, y: 70, z: 0.5 } });
  now += 30_000;
  const line = watch.line(here);
  assert.match(line, /^Your things from the death 30 s ago at \(40, 12, -8\), [^:]+ from here: raw_iron 5, iron_pickaxe 1\. They lie there for about 4 min 30 s more \(5 min after the death they are gone\)\. Go back for them while they last when the way is short and safe \(helpers\.pickUpAround\(\(40, 12, -8\)\) walks over them\), or go on without them: the respawn is a fresh start\.$/);
  assert.deepEqual(watch.latest()?.message, "EvalBot was slain by Zombie");
  assert.deepEqual(watch.latest()?.respawn, { position: { x: 0, y: 70, z: 0 }, dimension: "overworld" });
  assert.match(watch.summary(here), /^You died 30 s ago \(EvalBot was slain by Zombie\); your things \(raw_iron 5, iron_pickaxe 1\) lie at \(40, 12, -8\) for about 4 min 30 s more\.$/);
  now += ITEM_LIFETIME_MS;
  assert.match(watch.line(here), /Gone: 5 minutes have passed\. Rebuild what you lost, or take spares from your base\.$/);
  assert.match(watch.summary(here), /your things are gone \(5 minutes passed\)/);
  now += 3 * 60_000;
  assert.equal(watch.line(here), "", "a while after they are gone the line goes");
});

test("a death in lava or the void: the things are gone at once (n3 R243 died in lava and was told they lie five minutes)", () => {
  assert.equal(lossOf("EvalBot tried to swim in lava"), "burned");
  assert.equal(lossOf("EvalBot tried to swim in lava to escape Zombie"), "burned");
  assert.equal(lossOf("EvalBot fell out of the world"), "void");
  assert.equal(lossOf("EvalBot was slain by Blaze"), null);
  // 5i, the user's rule: a death by fire outside the lava leaves them lying (before, 4m counted a fire block as burned).
  assert.equal(lossOf("EvalBot went up in flames"), null);
  assert.equal(lossOf("EvalBot walked into fire while fighting Blaze"), null);
  assert.equal(lossOf("EvalBot burned to death"), null);
  // The feet in lava at the death: burned, whatever the line (a fall or a hit that ended in it).
  assert.equal(lossOf("EvalBot fell from a high place", true), "burned");
  let now = 1_000_000;
  const body = eventBody();
  const watch = new DeathWatch(body, () => now);
  body.add({ type: "chat", message: "EvalBot tried to swim in lava", source: "system" });
  body.add({ type: "death", position: DEATH_AT, dimension: "overworld", carried: CARRIED });
  now += 10_000;
  assert.match(watch.line(fakeObservation()), /They burned in the lava there \(EvalBot tried to swim in lava\): gone, do not go back for them\. Rebuild what you lost, or take spares from your base\.$/);
  // A line that comes in a later read than its death still tells how it died.
  const later = eventBody();
  const watch2 = new DeathWatch(later, () => now);
  later.at(now);
  later.add({ type: "death", position: DEATH_AT, dimension: "the_nether", carried: CARRIED });
  assert.equal(watch2.latest()?.lost, null);
  later.at(now + 800);
  later.add({ type: "chat", message: "EvalBot tried to swim in lava", source: "system" });
  assert.equal(watch2.latest()?.lost, "burned");
});

test("near the spot the bot sees whether its things still lie there; none seen stays known after it walks off", () => {
  let now = 1_000_000;
  const body = eventBody();
  const watch = new DeathWatch(body, () => now);
  body.add({ type: "death", position: DEATH_AT, dimension: "overworld", carried: CARRIED });
  now += 60_000;
  const item = { name: "item", type: "object", position: { x: 41.5, y: 12, z: -6.5 }, distance: 3, item: { name: "raw_iron", count: 5 } };
  const lying = fakeObservation({ position: { x: 38, y: 12, z: -7 }, entities: [item] as never });
  assert.equal(watch.state(watch.latest()!, lying).kind, "lying");
  const empty = fakeObservation({ position: { x: 38, y: 12, z: -7 }, entities: [] });
  assert.equal(watch.state(watch.latest()!, empty).kind, "lying", "one look is not enough: the entities may not have come yet");
  now += 2_000;
  assert.equal(watch.state(watch.latest()!, empty).kind, "not_there");
  assert.match(watch.line(empty), /None lie at the spot now \(picked up, burned or taken\)\./);
  const far = fakeObservation({ position: { x: 0, y: 70, z: 0 } });
  assert.equal(watch.state(watch.latest()!, far).kind, "not_there", "remembered after walking off");
  // Another dimension: said where, without a distance.
  const nether = fakeObservation({ dimension: "the_nether" });
  body.add({ type: "death", position: { x: 5, y: 40, z: 5 }, dimension: "overworld", carried: { bow: 1 } });
  assert.match(watch.line(nether), /at \(5, 40, 5\) in overworld \(you are in the_nether\): bow 1\. They lie there/);
});

test("right after the respawn the spot is not taken for empty (d2 run 1 was told so 1 s after its death, 12 blocks from its things); with the things carried again the line goes", () => {
  let now = 1_000_000;
  const body = eventBody();
  const watch = new DeathWatch(body, () => now);
  body.add({ type: "death", position: DEATH_AT, dimension: "overworld", carried: CARRIED });
  const respawned = fakeObservation({ position: { x: 30, y: 24, z: -7 }, entities: [] });
  for (const wait of [1_000, 2_500, 3_000]) {
    now += wait;
    assert.equal(watch.state(watch.latest()!, respawned).kind, "lying", `${now - 1_000_000} ms after the death`);
  }
  const back = fakeObservation({ position: { x: 40, y: 12, z: -7 }, entities: [], inventory: { iron_pickaxe: 1, raw_iron: 5, dirt: 3 } });
  assert.equal(watch.state(watch.latest()!, back).kind, "back");
  assert.equal(watch.line(back), "");
  assert.match(watch.summary(back), /you carry your things again/);
});

test("an earlier death whose things still lie is shown too, the latest first (n3 run 2: four deaths in five minutes, the gear at the first spot)", () => {
  let now = 1_000_000;
  const body = eventBody();
  const watch = new DeathWatch(body, () => now);
  body.at(now);
  body.add({ type: "death", position: DEATH_AT, dimension: "the_nether", carried: { iron_sword: 1, bow: 1 } });
  now += 60_000;
  body.at(now);
  body.add({ type: "death", position: { x: 5, y: 70, z: 5 }, dimension: "the_nether", carried: { soul_sand: 3 } });
  now += 10_000;
  // Far from both spots: nothing seen there either way.
  const here = fakeObservation({ dimension: "the_nether", position: { x: 100, y: 70, z: 100 } });
  const lines = watch.line(here).split("\n");
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^Your things from the death 10 s ago at \(5, 70, 5\).*: soul_sand 3\. They lie there for about 4 min 50 s more/);
  assert.match(lines[1], /^Your things from the death 70 s ago at \(40, 12, -8\).*: iron_sword 1, bow 1\. They lie there for about 3 min 50 s more/);
  // The give-up summary: a latest death with nothing on it names the earlier one's things.
  body.at(now);
  body.add({ type: "death", position: { x: 9, y: 70, z: 9 }, dimension: "the_nether", carried: {} });
  assert.equal(watch.summary(here), "You died 0 s ago, carrying nothing; from the death 10 s ago, your things (soul_sand 3) lie at (5, 70, 5) for about 4 min 50 s more.", "the newest death with things on it");
  // Once the first one's things are gone, only the latest is told.
  now += 4 * 60_000;
  assert.equal(watch.line(here).split("\n").length, 1);
  assert.equal(watch.summary(here), "You died 4 min 0 s ago, carrying nothing; from the death 4 min 10 s ago, your things (soul_sand 3) lie at (5, 70, 5) for about 50 s more.");
  now += 60_000;
  assert.equal(watch.summary(here), "You died 5 min 0 s ago, carrying nothing.");
});

test("pickUpAround is a built-in helper every program gets (a saved one of the same name comes first); it walks over each item at the spot", async () => {
  assert.equal(checkHelper(BUILTIN_HELPERS[0]), null);
  assert.deepEqual(withBuiltins([{ name: "getLogs", code: "() => 1" }]).map((h) => h.name), ["getLogs", "pickUpAround", "searchFortress"]);
  assert.deepEqual(withBuiltins([{ name: "pickUpAround", code: "() => 'mine'" }]).map((h) => h.code)[0], "() => 'mine'");
  assert.equal(withBuiltins([{ name: "pickUpAround", code: "() => 'mine'" }]).filter((h) => h.name === "pickUpAround").length, 1);
  assert.match(SYSTEM_PROMPT, /helpers\.pickUpAround\(spot\) walks there and over every item lying around it/);
  // Run it against a fake mc: two items at the spot, one far off, one that cannot be reached.
  let here = { x: 0, y: 64, z: 0 };
  const lying = [
    { id: 1, name: "item", position: { x: 50, y: 64, z: 1 }, item: { name: "raw_iron", count: 5 } },
    { id: 2, name: "item", position: { x: 52, y: 64, z: -2 }, item: { name: "iron_pickaxe", count: 1 } },
    { id: 3, name: "item", position: { x: 49, y: 70, z: 0 }, item: { name: "stick", count: 2 } },
    { id: 4, name: "item", position: { x: 90, y: 64, z: 0 }, item: { name: "dirt", count: 1 } }
  ];
  const inventory: Record<string, number> = {};
  const walks: Array<{ x: number; y: number; z: number }> = [];
  const mc = {
    observe: () => ({ position: here }),
    nearbyEntities: () => lying.map((e) => ({ ...e })),
    async goTo(target: { x: number; y: number; z: number }) {
      walks.push(target);
      if (target.y === 70) throw Object.assign(new Error("no path"), { code: "unreachable" });
      here = target;
      const picked = lying.findIndex((e) => Math.hypot(e.position.x - target.x, e.position.z - target.z) < 1 && e.position.y === target.y);
      if (picked >= 0) {
        const [e] = lying.splice(picked, 1);
        inventory[e.item.name] = (inventory[e.item.name] ?? 0) + e.item.count;
      }
    },
    wait: async () => undefined,
    inventory: () => ({ ...inventory })
  };
  const fn = vm.runInNewContext(`(${BUILTIN_HELPERS[0].code})`, { mc, Math, Set }) as (spot: unknown) => Promise<{ walkedTo: number; stillLying: unknown[]; inventory: Record<string, number> }>;
  const result = await fn({ x: 50, y: 64, z: 0 });
  // Objects made inside the program's context: compared as JSON.
  const json = (v: unknown): string => JSON.stringify(v);
  assert.equal(json(walks[0]), json({ x: 50, y: 64, z: 0 }), "first to the spot, which is far");
  assert.equal(result.walkedTo, 2);
  assert.equal(json(result.inventory), json({ raw_iron: 5, iron_pickaxe: 1 }));
  assert.equal(json(result.stillLying), json([{ name: "stick", count: 2 }]), "the one out of reach is said, the far one is not the bot's");
});

/** A Brain on a fake body whose first program dies; `deadline` and the script decide the rest. */
function dyingRun(script: FakeTurn[], options: { deadline?: number; maxWallMs?: number; restartMs?: number } = {}) {
  const body = fakeBody((code, world) => {
    if (code === "die empty") {
      world.addEvent({ type: "death", position: DEATH_AT, dimension: "the_nether", carried: {} });
      return { status: "interrupted", error: { code: "aborted", message: "the program was interrupted: the bot died" } };
    }
    if (code !== "die") return {};
    world.addEvent({ type: "chat", message: "EvalBot was slain by Blaze", source: "system" });
    world.addEvent({ type: "death", position: DEATH_AT, dimension: "the_nether", carried: CARRIED });
    world.addEvent({ type: "respawn", position: { x: 0, y: 70, z: 0 }, dimension: "the_nether" });
    world.inventory = {};
    return { status: "interrupted", error: { code: "aborted", message: "the program was interrupted: the bot died" } };
  });
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const brain = new Brain({
    llm: new FakeLlmClient(script),
    body: { ...body, username: () => "EvalBot" },
    goal: "Obtain a blaze rod.",
    trace: (type, data) => traces.push({ type, data }),
    checkIntervalMs: 10,
    ...(options.deadline !== undefined ? { deadline: options.deadline } : {}),
    limits: { ...(options.maxWallMs !== undefined ? { maxWallMs: options.maxWallMs } : {}), ...(options.restartMs !== undefined ? { restartMs: options.restartMs } : {}) }
  });
  return { brain, traces };
}

test("6e: after a death every give-up is held while the task's time is left, answered with the numbers and the fresh start; a program between, and the run goes on (the owner's word: a respawn is a fresh start)", async () => {
  const held: string[] = [];
  const { brain, traces } = dyingRun(
    [
      callTool("run_program", { code: "die", timeout_seconds: null }),
      (request) => {
        assert.match(lastToolResult(request), /Your things from the death 0 s ago at \(40, 12, -8\)/);
        return callTool("finish", { success: false, summary: "no weapon now, cannot safely continue" });
      },
      (request) => {
        held.push(lastToolResult(request));
        // The second give-up with the reason in numbers ended the run before 6e (revline4's server 5 r1).
        return callTool("finish", { success: false, summary: "respawned empty-handed 6.7 km from the lost kit: 28 min to it" });
      },
      (request) => {
        held.push(lastToolResult(request));
        return callTool("run_program", { code: "fine", timeout_seconds: null });
      },
      callTool("finish", { success: true, summary: "rebuilt and got it", criterion_observed: "a blaze rod carried" })
    ],
    { deadline: Date.now() + 20 * 60_000 }
  );
  const result = await brain.run();
  assert.equal(result.outcome, "finished");
  assert.equal(result.success, true);
  assert.match(held[0], /^Not ended: you give up after a death with 20 min of this task's time left \(1 death so far\)\. You died 0 s ago \(EvalBot was slain by Blaze\); your things \(raw_iron 5, iron_pickaxe 1\) lie at \(40, 12, -8\) for about (4 min 59 s|5 min 0 s) more\.\n/);
  assert.match(held[0], /A respawn is a fresh start of the task, as at its very beginning: go on with the task from where you stand and what you carry now, not from what you lost\. Plan it again from here \(update_plan/);
  assert.match(held[0], /never a long way or a risk for them/);
  assert.match(held[0], /The run does not end by a give-up after a death while the task's time is left: run the first step now\.$/);
  assert.match(held[1], /^Not ended: you give up after a death/, "the second give-up is held too");
  const holds = traces.filter((t) => t.type === "brain_give_up_held");
  assert.deepEqual(holds.map((t) => [t.data.holds, t.data.holdsInARow]), [[1, 1], [2, 2]]);
});

test("6e: with a figure from the runs (BrainLimits.restartMs, r1: 53 min) a give-up after a death is held while that much is left, and let through below it", async () => {
  const restartMs = 53 * 60_000;
  // revline4's server 5 r1: 60 min left after the creeper.
  const early = dyingRun(
    [callTool("run_program", { code: "die", timeout_seconds: null }), callTool("finish", { success: false, summary: "too far" }), (request) => {
      assert.match(lastToolResult(request), /^Not ended: you give up after a death with 60 min of this task's time left, more than a start of this task has taken \(53 min\) \(1 death so far\)\./);
      return callTool("finish", { success: true, summary: "done", criterion_observed: "x" });
    }],
    { deadline: Date.now() + 60 * 60_000, restartMs }
  );
  assert.equal((await early.brain.run()).summary, "done");
  // Server 4's: 22 min left, clearly below what a start has taken: the give-up ends the run.
  const late = dyingRun([callTool("run_program", { code: "die", timeout_seconds: null }), callTool("finish", { success: false, summary: "25 to 30 min to rebuild, 22 left" })], { deadline: Date.now() + 22 * 60_000, restartMs });
  const lateResult = await late.brain.run();
  assert.equal(lateResult.outcome, "finished");
  assert.equal(lateResult.summary, "25 to 30 min to rebuild, 22 left");
  assert.equal(late.traces.filter((t) => t.type === "brain_give_up_held").length, 0);
});

test("6e: no hold without a death, nor with under 2 min left; a death that carried nothing is a fresh start too; a success is never held", async () => {
  // No death: the give-up ends the run at once.
  const plain = dyingRun([callTool("run_program", { code: "fine", timeout_seconds: null }), callTool("finish", { success: false, summary: "the world has no fortress" })], { deadline: Date.now() + 60 * 60_000 });
  assert.equal((await plain.brain.run()).outcome, "finished");
  assert.equal(plain.traces.filter((t) => t.type === "brain_give_up_held").length, 0);
  // A death with a minute and a half left of the run's budget.
  const short = dyingRun([callTool("run_program", { code: "die", timeout_seconds: null }), callTool("finish", { success: false, summary: "no time" })], { deadline: Date.now() + 90_000 });
  assert.equal((await short.brain.run()).summary, "no time");
  assert.equal(short.traces.filter((t) => t.type === "brain_give_up_held").length, 0);
  // The loop's own limit when there is no deadline: 6 min, all but a little of it left: held.
  const own = dyingRun(
    [callTool("run_program", { code: "die", timeout_seconds: null }), callTool("finish", { success: false, summary: "first" }), callTool("run_program", { code: "fine", timeout_seconds: null }), callTool("finish", { success: true, summary: "second", criterion_observed: "x" })],
    { maxWallMs: 6 * 60_000 }
  );
  assert.equal((await own.brain.run()).summary, "second");
  assert.equal(own.traces.filter((t) => t.type === "brain_give_up_held").length, 1);
  // A death that carried nothing (before 6e no lost kit, no hold): the respawn is a fresh start all the same.
  const empty = dyingRun([callTool("run_program", { code: "die empty", timeout_seconds: null }), callTool("finish", { success: false, summary: "killed while waiting" }), callTool("finish", { success: true, summary: "went on", criterion_observed: "x" })], { deadline: Date.now() + 60 * 60_000 });
  assert.equal((await empty.brain.run()).summary, "went on");
  // A success is never held.
  const won = dyingRun([callTool("run_program", { code: "die", timeout_seconds: null }), callTool("finish", { success: true, summary: "got it", criterion_observed: "inventory blaze_rod 1" })], { deadline: Date.now() + 60 * 60_000 });
  assert.equal((await won.brain.run()).summary, "got it");
});

test("6e: give-ups held four times in a row with no program between end the run after all (a model that only gives up); no tool called after a death is held as a give-up", async () => {
  const stubborn = dyingRun(
    [callTool("run_program", { code: "die", timeout_seconds: null }), ...[1, 2, 3, 4, 5].map((n) => callTool("finish", { success: false, summary: `give up ${n}` }))],
    { deadline: Date.now() + 60 * 60_000 }
  );
  const result = await stubborn.brain.run();
  assert.equal(result.summary, "give up 5");
  assert.equal(stubborn.traces.filter((t) => t.type === "brain_give_up_held").length, 4);
  assert.equal(stubborn.traces.filter((t) => t.type === "brain_give_up_taken").length, 1);
  // Two answers with no tool after a death: before 6e the run ended "gave_up"; now the hold's words come instead.
  const silent = dyingRun(
    [
      callTool("run_program", { code: "die", timeout_seconds: null }),
      { text: "I cannot go on." },
      { text: "Nothing more to do." },
      (request) => {
        const last = request.items[request.items.length - 1] as { type: string; text?: string };
        assert.equal(last.type, "user");
        assert.match(last.text ?? "", /^Your last answers called no tool\. Not ended: you give up after a death with \d+ min of this task's time left/);
        return callTool("finish", { success: true, summary: "went on", criterion_observed: "x" });
      }
    ],
    { deadline: Date.now() + 60 * 60_000 }
  );
  const quiet = await silent.brain.run();
  assert.equal(quiet.outcome, "finished");
  assert.equal(quiet.summary, "went on");
});

test("deaths again and again at about the same place: the line says so and no longer sends the bot back (5f: r1 drowned 12 times in one shaft)", () => {
  let now = 1_000_000;
  const body = eventBody();
  const watch = new DeathWatch(body, () => now);
  for (let i = 0; i < 3; i++) {
    body.at(now);
    body.add({ type: "chat", message: "EvalBot drowned", source: "system" });
    body.add({ type: "death", position: { x: 10 + i, y: 50, z: 10 }, dimension: "overworld", carried: { iron_pickaxe: 1 } });
    now += 40_000;
  }
  const line = watch.line(fakeObservation({ position: { x: 100, y: 64, z: 100 } }));
  assert.match(line, /You died 3 times there in the last 10 minutes \(EvalBot drowned\): going back there the same way kills you again\. Leave the things, or come another way/);
  assert.doesNotMatch(line.split("\n")[0], /pickUpAround/, "not sent back there");
});

test("a death at the portal the bot arrived through in the Nether: the line says so and how to come back (5i: r1 died at its lava-ringed arrival three times)", () => {
  let now = 1_000_000;
  const body = eventBody();
  const watch = new DeathWatch(body, () => now);
  const arrival = { x: -2294, y: 63, z: 1655 };
  body.add({ type: "dimension", from: "overworld", to: "the_nether", fromPosition: { x: -18356, y: 71, z: 13257 }, position: arrival });
  body.add({ type: "chat", message: "EvalBot was slain by Piglin", source: "system" });
  body.add({ type: "death", position: { x: -2290, y: 63, z: 1652 }, dimension: "the_nether", carried: { stone_sword: 1 } });
  body.add({ type: "respawn", position: { x: -18352, y: 72, z: 13262 }, dimension: "overworld" });
  const overworld = fakeObservation({ position: { x: -18352, y: 72, z: 13262 }, dimension: "overworld" });
  now += 20_000;
  assert.match(watch.line(overworld), /That is a death at the arrival portal at \(-2294, 63, 1655\): its other end leads back to it\. Come back through it only armed and armoured, a golden piece worn if you carry one \(piglins\), with stone or netherrack to cover lava, and leave the portal at once; or build a new portal in the overworld 200 blocks or more from the old one/);
  // A second death there, 20 minutes later: counted.
  now += 20 * 60_000;
  body.at(now);
  body.add({ type: "dimension", from: "overworld", to: "the_nether", fromPosition: { x: -18356, y: 71, z: 13257 }, position: { x: -2293, y: 63, z: 1655 } });
  body.add({ type: "death", position: { x: -2299, y: 64, z: 1660 }, dimension: "the_nether", carried: { cobblestone: 20 } });
  now += 20_000;
  assert.match(watch.line(overworld), /That is 2 deaths at the arrival portal at \(-2294, 63, 1655\)/);
  // A death far from it says nothing of the portal.
  body.at(now);
  body.add({ type: "death", position: { x: -2111, y: 36, z: 1624 }, dimension: "the_nether", carried: { netherrack: 30 } });
  assert.doesNotMatch(watch.line(overworld).split("\n")[0], /arrival portal/);
});

test("searchFortress (5p): the body's mc.findFortress under the old name, found as the block's name, travelled as the blocks walked", async () => {
  const helper = BUILTIN_HELPERS.find((h) => h.name === "searchFortress")!;
  assert.equal(checkHelper(helper), null);
  const calls: unknown[] = [];
  let answer: Record<string, unknown> = { found: true, block: "nether_bricks", at: { x: 40, y: 60, z: 0 }, distance: 52, walked: 180, signs: [] };
  const mc = {
    findFortress: async (options: unknown) => {
      calls.push(options);
      return answer;
    }
  };
  const fn = vm.runInNewContext(`(${helper.code})`, { mc, Math, Object }) as (direction?: string, maxBlocks?: number) => Promise<Record<string, unknown>>;
  const found = await fn("east", 400);
  assert.equal(found.found, "nether_bricks");
  assert.equal(found.travelled, 180);
  assert.equal(JSON.stringify(found.at), JSON.stringify({ x: 40, y: 60, z: 0 }));
  // A search under way goes on: the direction only for a new one's first leg, no fresh start.
  assert.equal(JSON.stringify(calls), JSON.stringify([{ direction: "east", maxBlocks: 400 }]));
  answer = { found: false, stoppedBecause: "time", walked: 310, signs: ["heard blaze north ~15"] };
  const none = await fn();
  assert.equal(none.found, null);
  assert.equal(none.stoppedBecause, "time");
  assert.equal(none.travelled, 310);
});

test("after a fall the line says where the things lie and to come another way (5i: r1 run 2 died in the lava at the foot of its fall)", () => {
  const now = 1_000_000;
  const body = eventBody();
  const watch = new DeathWatch(body, () => now + 20_000);
  body.at(now);
  body.add({ type: "chat", message: "EvalBot was doomed to fall", source: "system" });
  body.add({ type: "death", position: { x: 2107, y: 28, z: 1242 }, dimension: "the_nether", carried: { cobblestone: 64 } });
  assert.match(watch.line(fakeObservation({ position: { x: 0, y: 64, z: 0 }, dimension: "overworld" })).split("\n")[0], /A fall: they lie at the foot of the drop\. Get down there another way than over the same edge, and look for lava there before you step in\.$/);
});

test("the death notice from the body's lava at the death (5i, the user's rule): in the lava gone, burned outside it lying, lava beside said", () => {
  let now = 1_000_000;
  const body = eventBody();
  const watch = new DeathWatch(body, () => now);
  const here = fakeObservation({ position: { x: 0.5, y: 70, z: 0.5 } });
  // A fall that ended in lava: the line is the fall's, the feet were in lava.
  body.add({ type: "chat", message: "EvalBot hit the ground too hard", source: "system" });
  body.add({ type: "death", position: DEATH_AT, dimension: "overworld", carried: CARRIED, inLava: true });
  now += 10_000;
  assert.equal(watch.latest()?.lost, "burned");
  assert.match(watch.line(here), /They burned in the lava there \(EvalBot hit the ground too hard\): gone, do not go back for them\./);
  // Burned to death outside the lava, lava two cells off: they lie there; some may have burned.
  now += ITEM_LIFETIME_MS + 4 * 60_000;
  body.at(now);
  body.add({ type: "chat", message: "EvalBot burned to death", source: "system" });
  body.add({ type: "death", position: { x: 10, y: 64, z: 10 }, dimension: "overworld", carried: { iron_sword: 1 }, lavaBeside: true });
  now += 10_000;
  assert.equal(watch.latest()?.lost, null);
  const line = watch.line(here);
  assert.match(line, /They lie there for about 4 min 50 s more/);
  assert.match(line, /Lava is beside the spot: what fell into it burned, the rest lies there/);
  // Went up in flames in soul fire that stays (5i: n3 went back into it twice): said, with how to take them.
  now += ITEM_LIFETIME_MS + 4 * 60_000;
  body.at(now);
  body.add({ type: "chat", message: "EvalBot went up in flames", source: "system" });
  body.add({ type: "death", position: { x: 20, y: 34, z: 20 }, dimension: "the_nether", carried: { bow: 1 }, fireBeside: true });
  now += 10_000;
  assert.equal(watch.latest()?.lost, null);
  assert.match(watch.line(here), /They lie there .* Fire burns at the spot \(soul fire on soul sand or soil never goes out\): take them from beside it, never standing in it/);
});

test("back in the overworld after a death in the Nether, the kit line says what of the kit it died with is missing (5i: r1 run 3 went back in bare three times)", () => {
  let now = 1_000_000;
  const body = eventBody();
  const watch = new DeathWatch(body, () => now);
  body.add({ type: "chat", message: "EvalBot tried to swim in lava", source: "system" });
  body.add({
    type: "death",
    position: { x: -772, y: 31, z: -448 },
    dimension: "the_nether",
    carried: { iron_sword: 1, iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, golden_helmet: 1, bow: 1, arrow: 64, cooked_beef: 32, cobblestone: 60 },
    inLava: true
  });
  body.add({ type: "respawn", position: { x: 0, y: 70, z: 0 }, dimension: "overworld" });
  now += 20 * 60_000;
  const bare = fakeObservation({ dimension: "overworld", inventory: { stone_sword: 1, cobblestone: 10 } });
  const kit = watch.line(bare);
  assert.match(kit, /^KIT: You died in the Nether, with more than you carry now\. Missing: an iron_sword or as good \(you carry stone_sword\); armour \(5 pieces then, 0 now\); food \(32 then, 0 now: mc\.gatherFood\(\) at the surface by day gets it in one go\); blocks to build and cover lava with \(60 then, 10 now\); a pickaxe \(always carry one: the way down from a pillar, out of walls\)\. Get these here in the overworld before you go back through the portal/);
  // 11s (the owner's word, 2026-11-27): no golden piece is got in the overworld (the helmet is the Nether's): none named.
  assert.doesNotMatch(kit, /golden|gold/);
  // 11k, the owner's word (2026-11-26): no bow and no arrows asked back before the portal (the Nether is done without
  // them, and the End needs no count of arrows).
  assert.doesNotMatch(kit, /\bbow\b|arrow/);
  const armed = fakeObservation({ dimension: "overworld", inventory: { iron_sword: 1, iron_pickaxe: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, golden_helmet: 1, bread: 16, cobblestone: 40 } });
  assert.equal(watch.line(armed), "", "as much again, without the bow and the arrows: no line");
  const { golden_helmet: _g, ...noGold } = armed.inventory;
  assert.equal(watch.line(fakeObservation({ ...armed, inventory: { ...noGold, iron_helmet: 1 } })), "", "11s: an iron helmet for the golden one: no line");
  // 5l: a pickaxe always, whatever the bot died with.
  const { iron_pickaxe: _pick, ...noPick } = armed.inventory;
  assert.match(watch.line(fakeObservation({ dimension: "overworld", inventory: noPick })), /^KIT: .*Missing: a pickaxe \(always carry one/);
  assert.equal(watch.line(fakeObservation({ dimension: "the_nether", inventory: {} })), "", "in the Nether: not shown");
});

test("after an overworld death whose kit is gone, the kit line names the sword and armour missing (5i: r1 run 4 burned its kit in its own lava)", () => {
  let now = 1_000_000;
  const body = eventBody();
  const watch = new DeathWatch(body, () => now);
  body.add({ type: "chat", message: "EvalBot tried to swim in lava", source: "system" });
  body.add({ type: "death", position: { x: 5, y: 71, z: 5 }, dimension: "overworld", carried: { iron_sword: 1, iron_chestplate: 1, iron_boots: 1, cooked_beef: 32 }, inLava: true });
  now += 60_000;
  const line = watch.line(fakeObservation({ dimension: "overworld", inventory: { stone_sword: 1 } }));
  assert.match(line, /KIT: what you died with is gone, and you carry less\. Missing: an iron_sword or as good \(you carry stone_sword\); armour \(2 pieces then, 0 now\)\./);
  assert.doesNotMatch(watch.line(fakeObservation({ dimension: "overworld", inventory: { iron_sword: 1, iron_chestplate: 1, iron_boots: 1 } })), /KIT/);
});

test("within a blaze spawner's 16 blocks without the full set (armour, a sword, a pickaxe, a shield, food), the spawner line says leave; with it, nothing (5j, 5l)", () => {
  const watch = new DeathWatch(eventBody(), () => 1_000_000);
  const spawnerBlock = { name: "spawner", count: 1, nearest: { x: 3, y: 64, z: 9 }, distance: 9.4 };
  const bare = fakeObservation({ dimension: "the_nether", inventory: { golden_sword: 1 }, blocks: [spawnerBlock] as never });
  assert.match(watch.line(bare), /^SPAWNER 9 blocks away, and you have no armour, only a golden_sword, no pickaxe, no shield and no food: blazes kill a player at their spawner without the full set\. Leave its 16 blocks now/);
  const noShield = fakeObservation({ dimension: "the_nether", inventory: { stone_sword: 1, stone_pickaxe: 1, iron_chestplate: 1, iron_boots: 1, cooked_beef: 8, iron_ingot: 1, crimson_planks: 6 }, blocks: [spawnerBlock] as never });
  assert.match(watch.line(noShield), /and you have no shield: .* You carry an iron ingot and planks: craft the shield/);
  const full = { stone_sword: 1, stone_pickaxe: 1, iron_chestplate: 1, iron_boots: 1, shield: 1, cooked_beef: 8 };
  assert.equal(watch.line(fakeObservation({ dimension: "the_nether", inventory: full, blocks: [spawnerBlock] as never })), "");
  // 5l: the pickaxe is part of the full set (and named in what to come back with).
  const { stone_pickaxe: _pick, ...noPick } = full;
  assert.match(watch.line(fakeObservation({ dimension: "the_nether", inventory: noPick, blocks: [spawnerBlock] as never })), /and you have no pickaxe: .*come back only with armour on \(two pieces or more\), a stone or better sword, a pickaxe, a shield/);
  const hurtWithRods = fakeObservation({ dimension: "the_nether", health: 11, inventory: { ...full, blaze_rod: 4 }, blocks: [spawnerBlock] as never });
  assert.match(watch.line(hurtWithRods), /^SPAWNER 9 blocks away, 4 blaze rods carried, health 11\/20: leave the fight now, behind blocks/);
  assert.equal(watch.line(fakeObservation({ dimension: "the_nether", inventory: {}, blocks: [] })), "", "no spawner near");
});

test("at a fortress (nether bricks within 16, no spawner) without the full set, the fortress line says keep out, not for a chest nor for things left there; with it, nothing (5j, 5l)", () => {
  const watch = new DeathWatch(eventBody(), () => 1_000_000);
  const bricks = { name: "nether_bricks", count: 2984, nearest: { x: 1, y: 59, z: 2 }, distance: 6.2 };
  const bare = fakeObservation({ dimension: "the_nether", inventory: {}, blocks: [bricks] as never });
  assert.match(watch.line(bare), /^FORTRESS 6 blocks away, and you have no armour, no sword, no pickaxe, no shield and no food: its wither skeletons and blazes kill a player without the full set in seconds\. Do not go into it, not for a chest nor for things you left there/);
  assert.match(watch.line(fakeObservation({ dimension: "the_nether", inventory: { stone_sword: 1, wooden_pickaxe: 1, iron_chestplate: 1, iron_boots: 1, shield: 1, cooked_beef: 2 }, blocks: [bricks] as never })), /you have 2 food/);
  assert.equal(watch.line(fakeObservation({ dimension: "the_nether", inventory: { stone_sword: 1, wooden_pickaxe: 1, iron_chestplate: 1, iron_boots: 1, shield: 1, cooked_beef: 8 }, blocks: [bricks] as never })), "");
  assert.match(watch.line(fakeObservation({ dimension: "the_nether", inventory: { stone_sword: 1, iron_chestplate: 1, iron_boots: 1, shield: 1, cooked_beef: 8 }, blocks: [bricks] as never })), /^FORTRESS 6 blocks away, and you have no pickaxe:/);
  assert.equal(watch.line(fakeObservation({ dimension: "overworld", inventory: {}, blocks: [bricks] as never })), "", "not in the Nether");
});

test("things lying in or by a fortress (a spawner or its bricks seen before): lost, not to be fetched, whatever is carried now; elsewhere the usual line (5l)", () => {
  let now = 1_000_000;
  const body = eventBody();
  const watch = new DeathWatch(body, () => now);
  const spawnerBlock = { name: "spawner", count: 1, nearest: { x: 3, y: 64, z: 9 }, distance: 5 };
  const bricks = { name: "nether_bricks", count: 900, nearest: { x: 60, y: 64, z: 0 }, distance: 3 };
  // Seen while it fought there.
  watch.line(fakeObservation({ dimension: "the_nether", inventory: { iron_sword: 1 }, blocks: [spawnerBlock, bricks] as never }));
  body.add({ type: "chat", message: "EvalBot was burned to a crisp while fighting Blaze", source: "system" });
  body.add({ type: "death", position: { x: 5, y: 64, z: 5 }, dimension: "the_nether", carried: { iron_sword: 1, iron_chestplate: 1, shield: 1 } });
  body.add({ type: "respawn", position: { x: 40, y: 90, z: 0 }, dimension: "the_nether" });
  now += 20_000;
  const kitted = { iron_sword: 1, iron_chestplate: 1, iron_boots: 1, shield: 1, cooked_beef: 24 };
  const line = watch.line(fakeObservation({ dimension: "the_nether", position: { x: 40, y: 90, z: 0 }, inventory: kitted }));
  assert.match(line, /They lie 4 blocks from the blaze spawner at \(3, 64, 9\): count them as lost, and do not go back for them/);
  assert.doesNotMatch(line, /Go back for them while they last/);
  // A death by the bricks, away from the spawner: lost too.
  body.add({ type: "chat", message: "EvalBot was slain by Wither Skeleton", source: "system" });
  body.add({ type: "death", position: { x: 62, y: 64, z: 4 }, dimension: "the_nether", carried: { iron_sword: 1 } });
  now += 5_000;
  assert.match(watch.line(fakeObservation({ dimension: "the_nether", position: { x: 40, y: 90, z: 0 }, inventory: kitted })), /They lie in or by the fortress: count them as lost/);
  // Away from the fortress: the usual.
  body.add({ type: "chat", message: "EvalBot fell from a high place", source: "system" });
  body.add({ type: "death", position: { x: 200, y: 64, z: 200 }, dimension: "the_nether", carried: { golden_sword: 1, bow: 1 } });
  now += 5_000;
  assert.match(watch.line(fakeObservation({ dimension: "the_nether", position: { x: 40, y: 90, z: 0 }, inventory: kitted })), /Go back for them while they last/);
});

test("respawned bare among hostile mobs, the line says get away first (5j: an n3 run died eight times among piglins)", () => {
  let now = 1_000_000;
  const body = eventBody();
  const watch = new DeathWatch(body, () => now);
  body.add({ type: "chat", message: "EvalBot was slain by Piglin", source: "system" });
  body.add({ type: "death", position: { x: 5, y: 34, z: 5 }, dimension: "the_nether", carried: { iron_sword: 1, golden_helmet: 1 } });
  body.add({ type: "respawn", position: { x: 0, y: 34, z: 0 }, dimension: "the_nether" });
  now += 20_000;
  const piglin = { id: 7, name: "piglin", kind: "hostile", position: { x: 4, y: 34, z: 0 }, distance: 4 };
  const among = fakeObservation({ dimension: "the_nether", inventory: {}, entities: [piglin, { ...piglin, id: 8, distance: 6 }] as never });
  assert.match(watch.line(among), /^BARE AMONG 2 hostile mobs \(piglin\) after the respawn \(no gold worn: piglins attack on sight\): get away from them first, 30 blocks or more/);
  const armed = fakeObservation({ dimension: "the_nether", inventory: { iron_sword: 1, iron_chestplate: 1, iron_boots: 1 }, entities: [piglin] as never });
  assert.doesNotMatch(watch.line(armed), /BARE AMONG/);
  assert.doesNotMatch(watch.line(fakeObservation({ dimension: "the_nether", inventory: {}, entities: [] })), /BARE AMONG/, "none near");
});

test("by a nether portal in the overworld without the full set, the portal line says what is missing and what to make; with it, the kit's shields and boats only (6a: r1 R190 went back in bare)", () => {
  const watch = new DeathWatch(eventBody(), () => 1_000_000);
  const portal = { name: "nether_portal", count: 6, nearest: { x: 12, y: 64, z: -3 }, distance: 4.2 };
  const r1 = fakeObservation({ armor: { head: null, chest: null, legs: null, feet: "iron_boots", offhand: "shield" }, inventory: { iron_boots: 1, shield: 1, stone_sword: 1, stone_pickaxe: 1 }, blocks: [portal] as never });
  // 11s (the owner's word, 2026-11-27): no golden helmet in the set; without one the line says it is the Nether's.
  assert.match(watch.line(r1), /^NETHER PORTAL 4 blocks away, and you have no chestplate, no leggings, no food and no boat: the body does not go into the Nether without the full set \(mc\.enterPortal throws missing_kit; standing in the portal, the bot steps out\)\. Make first, here in the overworld: iron chestplate from 8 iron ingots, worn;/);
  assert.match(watch.line(r1), /a boat of overworld wood \(5 planks: oak, spruce, birch and the like; crimson and warped make none\)\. No golden helmet is needed for the way in: the gold you carry goes along, the rest comes from nether_gold_ore in the Nether, the first job there; do not mine for gold for it here\. The kit also carries/);
  const r1Gold = fakeObservation({ ...r1, inventory: { ...r1.inventory, golden_helmet: 1 } });
  assert.doesNotMatch(watch.line(r1Gold), /No golden helmet is needed/, "a golden helmet carried: not said");
  assert.match(watch.line(r1), /The kit also carries 3 shields, 2 boats and a cooking fire's makings \(a furnace or 8 cobblestone, and 2 coal or more\): you have 1 shield of the kit's 3 and no furnace \(nor 8 cobblestone for one\) and no coal for its fire \(Nether wood does not burn\)\.$/);
  const worn = { head: "golden_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots", offhand: "shield" };
  const full = fakeObservation({ armor: worn, inventory: { golden_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, iron_sword: 1, iron_pickaxe: 1, shield: 3, bread: 32, oak_boat: 2, cobblestone: 16, coal: 4 }, blocks: [portal] as never });
  assert.equal(watch.line(full), "");
  const fewer = fakeObservation({ ...full, inventory: { ...full.inventory, shield: 1, oak_boat: 1 } });
  assert.match(watch.line(fewer), /^NETHER PORTAL 4 blocks away: the full set is there; the Nether kit also carries 3 shields, 2 boats and a cooking fire's makings \(a furnace or 8 cobblestone, and 2 coal or more\), and you have 1 shield of the kit's 3 and 1 boat of the kit's 2\.$/);
  // 7v: the iron helmet worn and the golden one carried is the full set (the body puts it on at the portal), said so.
  const ironHead = fakeObservation({ ...fewer, armor: { ...worn, head: "iron_helmet" }, inventory: { ...fewer.inventory, iron_helmet: 1 } });
  assert.match(watch.line(ironHead), /^NETHER PORTAL 4 blocks away: the full set is there \(the golden helmet carried goes on by itself at the portal; outside the Nether the body wears the iron one\); the Nether kit also carries 3 shields/);
  assert.equal(watch.line(fakeObservation({ ...full, armor: { ...worn, head: "iron_helmet" }, inventory: { ...full.inventory, iron_helmet: 1 } })), "", "nothing short: no line");
  // 11s: the iron helmet worn and no golden one at all is the full set too: no line.
  const { golden_helmet: _gh, ...noGold } = full.inventory;
  assert.equal(watch.line(fakeObservation({ ...full, armor: { ...worn, head: "iron_helmet" }, inventory: { ...noGold, iron_helmet: 1 } })), "", "11s: no golden helmet, nothing short: no line");
  assert.equal(watch.line(fakeObservation({ ...r1, blocks: [{ ...portal, distance: 20 }] as never })), "", "not when the portal is far");
  assert.doesNotMatch(watch.line(fakeObservation({ ...r1, dimension: "the_nether" })), /NETHER PORTAL/, "not in the Nether: the way home is open");
});

test("a whole run (a deadline 2 h or more off): a give-up with no death is held while 60 min or more are left; a shorter run's is not", async () => {
  // z1j on fc68548 gave up after 15 of 300 min: "no trees found after hundreds of blocks from the desert start".
  const whole = dyingRun(
    [
      callTool("run_program", { code: "fine", timeout_seconds: null }),
      callTool("finish", { success: false, summary: "no trees anywhere near the desert start" }),
      (request) => {
        assert.match(lastToolResult(request), /^Not ended: you give up with \d+ min of this run's time left\. The goal is the whole game/);
        // 9j: the far walk only for what the land near lacks; what lies underground is mined at its depth.
        assert.match(lastToolResult(request), /Short of what lies underground \(ore, a lava lake\): mine on at its depth in your own shafts and tunnels, not on the surface\./);
        assert.match(lastToolResult(request), /Short of what the land near lacks \(trees, animals, a village, another biome\): go much further, a few hundred to a thousand blocks/);
        assert.match(lastToolResult(request), /Plan it again from what you carry and see now/);
        return callTool("run_program", { code: "fine", timeout_seconds: null });
      },
      callTool("finish", { success: true, summary: "went on", criterion_observed: "x" })
    ],
    { deadline: Date.now() + 300 * 60_000 }
  );
  assert.equal((await whole.brain.run()).summary, "went on");
  assert.deepEqual(whole.traces.filter((t) => t.type === "brain_give_up_held").map((t) => t.data.wholeRun), [true]);
  assert.deepEqual(whole.traces.filter((t) => t.type === "brain_give_up_held").map((t) => t.data.mining), [false]);
  // A run of 90 min (no whole run): the give-up with no death ends it, as before.
  const short = dyingRun([callTool("run_program", { code: "fine", timeout_seconds: null }), callTool("finish", { success: false, summary: "no fortress" })], { deadline: Date.now() + 90 * 60_000 });
  assert.equal((await short.brain.run()).summary, "no fortress");
  assert.equal(short.traces.filter((t) => t.type === "brain_give_up_held").length, 0);
});

test("9j, the owner's word: a whole run's give-up over what lies underground is answered with the mining at its depth and the plan kept, not with a far walk or a new plan (z8a-s5 at 22.5 min)", async () => {
  // The words: the give-up's summary or the current step's title naming ore, diamonds, lava (letters only round the word).
  assert.equal(miningGiveUp("I gathered food and wood, made stone tools, mined cobblestone, and built a shield and leather boots, but only found one iron ore and could not assemble the required Nether kit."), true, "z8a-s5's summary");
  assert.equal(miningGiveUp("no luck", "Build stone and iron survival kit, food, and portal materials"), true, "z8a-s5's step");
  for (const t of ["need 20 raw_iron", "no iron_ore in sight", "no diamonds at y -53", "no lava lake for the cast", "obsidian for the frame", "tunnel mining at y 16 found nothing", "coal for torches", "gold for the helmet"]) assert.equal(miningGiveUp(t), true, t);
  for (const t of ["no trees anywhere near the desert start", "no village found", "a golden helmet is lost", "no animals for food", "no fortress", "stopped calling tools"]) assert.equal(miningGiveUp(t), false, t);
  assert.equal(miningGiveUp(undefined, undefined), false);

  // The hold: the step names iron, the summary is z8a-s5's.
  const plan = {
    steps: [
      { title: "Mine iron at y 16 for the armour", status: "in_progress", done_when: { type: "inventory", item: "raw_iron", min: 20 }, note: null },
      { title: "Kill the ender dragon", status: "pending", done_when: null, note: null }
    ],
    criterion: "The ender dragon is dead."
  };
  const mining = dyingRun(
    [
      callTool("update_plan", plan),
      callTool("run_program", { code: "fine", timeout_seconds: null }),
      callTool("finish", { success: false, summary: "only found one iron ore and could not assemble the required Nether kit" }),
      (request) => {
        const held = lastToolResult(request);
        assert.match(held, /^Not ended: you give up with \d+ min of this run's time left\. The goal is the whole game\.\n/);
        assert.ok(held.includes(MINE_ON_WORDS), held);
        assert.match(held, /found by mining, and finding them is only a matter of time: mine on at their depth in your own shafts and tunnels \(iron round y 16, diamonds round y -53, the lava lakes' tops at y -55\)/);
        assert.match(held, /mc\.stripMine\(\{ want \}\) \(a stair to the level, a tunnel with shafts left and right, the ore in sight with its vein; call it again to go on\)/);
        assert.match(held, /Not a walk over the surface, not a search for caves, no new plan; come up only for food or from danger\./);
        assert.match(held, /Keep the plan as it is and mine on now\.$/);
        assert.doesNotMatch(held, /go much further|a few hundred to a thousand|Plan it again|update_plan/);
        return callTool("run_program", { code: "fine", timeout_seconds: null });
      },
      callTool("finish", { success: true, summary: "mined on", criterion_observed: "x" })
    ],
    { deadline: Date.now() + 300 * 60_000 }
  );
  assert.equal((await mining.brain.run()).summary, "mined on");
  assert.deepEqual(mining.traces.filter((t) => t.type === "brain_give_up_held").map((t) => t.data.mining), [true]);
});
