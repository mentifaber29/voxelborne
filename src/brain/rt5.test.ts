// rt5 (docs/phases/rt5.md), the owner's word of 2026-12-13 (no fixed word list decides any more): what the body read
// off the plan step's title with English words is the step router's word now, in the same short call that names the
// step's packs (rt2): whether the step is after what lies in the ground (src/body/oreSearch.ts: the ore search kept
// to mc.stripMine) and whether it is after magma cubes (src/body/smallCubes.ts: small cubes fought, not let be). And
// whether a give-up that is held is over what lies underground (src/brain/loop.ts) is one more short call. The words
// are the net at all three. Fake body, scripted model.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import "../core/testing/keepLoop";
import type { Bot } from "mineflayer";
import { STONE_ENOUGH, collectRefusal, oreStep, searchingWithStone, setStepMarks, setTaskStep, stepMarksOf, type StepMarks } from "../body/oreSearch";
import { cubesWanted, stepWantsCubes } from "../body/smallCubes";
import { FakeLlmClient, callTool, lastToolResult, type FakeTurn } from "./llm/fakeClient";
import { Brain, MINE_ON_WORDS, miningGiveUp, type BrainOptions } from "./loop";
import { MemoryStore } from "./memory/store";
import { shippedPacks } from "./packs/library";
import { TaskRouter, announcing, stepsOf, type TaskRouting } from "./router";
import { partRouter } from "./spawn/hive";
import { GIVE_UP_PROMPT, GIVE_UP_TOOL, giveUpMessage, judgeGiveUp, parseStep, stepPrompt, stepTool, type GiveUpAsk, type StepAsk, type StepPack, type StepRoute, type StepRouting } from "./stepRouter";
import { TaskStore, type SavedTask } from "./tasks/store";
import { fakeBody } from "./testing/fakeBody";

const LIBRARY = shippedPacks();
const PACKS: StepPack[] = LIBRARY.packs.filter((p) => p.when === undefined).map((p) => ({ id: p.id, title: p.title, for: p.for }));
const IRON_ES = "Minar hierro y forjar una armadura";
const WOOD = "Get wood and a crafting table";

test("the step call says the two marks; an answer without them has none", () => {
  const schema = stepTool(PACKS).parameters as { properties: Record<string, { type: string }>; required: string[] };
  assert.deepEqual([schema.properties.underground.type, schema.properties.magma_cubes.type], ["boolean", "boolean"]);
  assert.deepEqual(schema.required, ["reason", "packs", "underground", "magma_cubes"]);
  const prompt = stepPrompt(PACKS);
  assert.match(prompt, /- underground: true when the work of this step includes finding or mining what lies in the ground of the overworld/);
  assert.match(prompt, /- magma_cubes: true only when the work of this step itself is to get magma cream or to kill magma cubes;/);
  assert.match(prompt, /"Kill the ender dragon\."; "Mine iron and forge armor" -> \[\], true, false/);

  assert.deepEqual(parseStep({ reason: "iron", packs: [], underground: true, magma_cubes: false }, PACKS), { packs: [], why: "iron", underground: true, cubes: false });
  // A model without strict tools left one out: neither counts, the title's words decide.
  assert.deepEqual(parseStep({ reason: "iron", packs: [], underground: true }, PACKS), { packs: [], why: "iron" });
  assert.deepEqual(parseStep({ reason: "x", packs: ["nether"], underground: "yes", magma_cubes: false }, PACKS), { packs: ["nether"], why: "x" });
});

test("the body: a model's word of the step over the title's words, the words where none was said", () => {
  // The ore search (9w): a Spanish step has no English word, and the model says it is after ore.
  const carried = { cobblestone: STONE_ENOUGH + 30 };
  assert.equal(oreStep(IRON_ES), false, "the words are English");
  assert.equal(searchingWithStone({ step: IRON_ES, inventory: carried }), false);
  assert.equal(searchingWithStone({ step: IRON_ES, inventory: carried, underground: true }), true);
  assert.match(collectRefusal("stone", 30, ["stone"], { step: IRON_ES, inventory: carried, underground: true }) ?? "", /refused: digging plain rock round you finds no ore/);
  // The other way: a title with a word of the list that is no search ("a golden helmet" names gold).
  const HELMET = "Trade gold with piglins for pearls";
  assert.equal(oreStep(HELMET), true);
  assert.equal(searchingWithStone({ step: HELMET, inventory: carried, underground: false }), false);
  assert.equal(searchingWithStone({ step: HELMET, inventory: carried }), true, "no model's word: the words, as before");
  assert.equal(searchingWithStone({ step: IRON_ES, inventory: { cobblestone: 20 }, underground: true }), false, "the stone carried still counts");

  // The body's readers on a bot.
  const bot = {} as Bot;
  let marks: StepMarks | null = null;
  setTaskStep(bot, () => "Kill magma cubes for magma cream");
  assert.equal(stepMarksOf(bot), null);
  assert.equal(stepWantsCubes(bot), true, "no marks: the title's words");
  setStepMarks(bot, () => marks);
  assert.equal(stepWantsCubes(bot), true, "the reader says none: the words");
  marks = { underground: false, cubes: false };
  assert.equal(stepWantsCubes(bot), false, "the model's word counts");
  setTaskStep(bot, () => "Conseguir crema de magma para la poción");
  assert.equal(cubesWanted("Conseguir crema de magma para la poción"), false);
  marks = { underground: false, cubes: true };
  assert.equal(stepWantsCubes(bot), true);
  setStepMarks(bot, () => {
    throw new Error("the brain is gone");
  });
  assert.equal(stepMarksOf(bot), null, "a reader that fails is none");
  setStepMarks(bot, null);
  assert.equal(stepWantsCubes(bot), false, "taken back: the words of the Spanish title");
});

/** A step router that answers by the step's title, and a give-up judge. */
function steps(byTitle: Record<string, Partial<StepRoute>>, giveUp?: StepRouting["giveUp"]): StepRouting & { asks: StepAsk[] } {
  const asks: StepAsk[] = [];
  return {
    asks,
    step: async (a) => (asks.push(a), { packs: [], by: "model", why: "the test's word", ...(byTitle[a.steps[a.at]?.title ?? ""] ?? {}) }),
    ...(giveUp ? { giveUp } : {})
  };
}

const plan = (first: string, second = "Kill the ender dragon") => ({
  steps: [
    { title: first, status: "in_progress", done_when: { type: "inventory", item: "raw_iron", min: 20 }, note: null },
    { title: second, status: "pending", done_when: null, note: null }
  ],
  criterion: "The ender dragon is dead."
});

function brainWith(script: FakeTurn[], options: Partial<BrainOptions> = {}) {
  const body = fakeBody(() => ({}));
  const readers: Array<(() => StepMarks | null) | null> = [];
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const brain = new Brain({
    llm: new FakeLlmClient(script),
    body: { ...body, setStepMarks: (read) => void readers.push(read) },
    goal: "Mata al dragón del End.",
    memory: MemoryStore.inMemory().withPacks(LIBRARY),
    trace: (type, data) => traces.push({ type, data }),
    checkIntervalMs: 10,
    ...options
  });
  return { brain, readers, traces };
}

test("the loop hands the body the model's marks of the step worked on, and none where no model said them", async () => {
  const seen: Array<StepMarks | null> = [];
  const held: { readers?: Array<(() => StepMarks | null) | null> } = {};
  const now = (): StepMarks | null => held.readers?.[0]?.() ?? null;
  const router = steps({ [IRON_ES]: { underground: true, cubes: false }, [WOOD]: { by: "rules", why: "the call failed" } });
  const { brain, readers, traces } = brainWith(
    [
      () => (seen.push(now()), callTool("update_plan", plan(IRON_ES))),
      () => (seen.push(now()), callTool("update_plan", plan(WOOD))),
      () => (seen.push(now()), callTool("finish", { success: false, summary: "enough", criterion_observed: null }))
    ],
    { steps: router }
  );
  held.readers = readers;
  await brain.run();
  assert.equal(typeof readers[0], "function", "the reader is given at the task's start");
  assert.equal(readers[readers.length - 1], null, "and taken back at its end");
  assert.deepEqual(seen, [null, { underground: true, cubes: false }, null], "no plan: none; the Spanish iron step: the model's; a step the words answered: none");
  const marks = traces.filter((t) => t.type === "brain_step_packs").map((t) => [t.data.step, t.data.underground ?? null, t.data.cubes ?? null, t.data.by]);
  assert.deepEqual(marks, [[IRON_ES, true, false, "model"], [WOOD, null, null, "rules"]]);

  // Without a step router the reader says none: the body reads the words as before.
  const plain = brainWith([callTool("update_plan", plan("Mine iron")), () => (seen.push(plain.readers[0]?.() ?? null), callTool("finish", { success: false, summary: "enough", criterion_observed: null }))]);
  await plain.brain.run();
  assert.equal(seen[seen.length - 1], null);

  // A task taken up again: the marks kept in the plan file serve the body before any call of the new loop.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-rt5-test-"));
  const open = () => ({ memory: MemoryStore.open(root, "world").withPacks(LIBRARY), tasks: TaskStore.open(root, "world", "Bot") });
  let one!: Brain;
  const hang: FakeTurn = (request) =>
    new Promise((_, reject) => {
      request.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      setTimeout(() => one.stop("stopped by the user"), 5);
    });
  const stores = open();
  one = brainWith([callTool("update_plan", plan(IRON_ES)), hang], { steps: steps({ [IRON_ES]: { underground: true, cubes: false } }), ...stores }).brain;
  assert.equal((await one.run()).outcome, "stopped");
  const saved = JSON.parse(fs.readFileSync(stores.tasks.planFile as string, "utf8")) as SavedTask;
  assert.deepEqual([saved.stepPacks?.title, saved.stepPacks?.underground, saved.stepPacks?.cubes, saved.stepPacks?.by], [IRON_ES, true, false, "model"]);
  const later = steps({});
  const again = brainWith([() => (seen.push(again.readers[0]?.() ?? null), callTool("finish", { success: false, summary: "enough", criterion_observed: null }))], { steps: later, ...open() });
  await again.brain.run();
  assert.deepEqual(seen[seen.length - 1], { underground: true, cubes: false });
  assert.equal(later.asks.length, 0, "nothing asked for the step the file knows");
});

test("a held give-up: the model says whether it is over what lies underground; the words where it cannot be asked", async () => {
  const SPANISH = "Aquí no encuentro hierro, solo he visto piedra y carbón.";
  assert.equal(miningGiveUp("No encuentro hierro.", "Forjar la armadura"), false, "the words are English");
  const whole = { deadline: Date.now() + 300 * 60_000 };
  const run = async (summary: string, title: string, giveUp: StepRouting["giveUp"] | undefined, check: (held: string) => void): Promise<Array<Record<string, unknown>>> => {
    const { brain, traces } = brainWith(
      [
        callTool("update_plan", plan(title)),
        callTool("run_program", { code: "fine", timeout_seconds: null }),
        callTool("finish", { success: false, summary }),
        (request) => (check(lastToolResult(request)), callTool("finish", { success: true, summary: "went on", criterion_observed: "x" }))
      ],
      { ...whole, ...(giveUp === null ? {} : { steps: steps({}, giveUp) }) }
    );
    assert.equal((await brain.run()).summary, "went on");
    return traces.filter((t) => t.type === "brain_give_up_held").map((t) => t.data);
  };
  // The model: a Spanish give-up over iron is a mining give-up.
  const asked: GiveUpAsk[] = [];
  const yes: StepRouting["giveUp"] = async (ask) => (asked.push(ask), { underground: true, by: "model", why: "no iron found" });
  const a = await run(SPANISH, "Forjar la armadura", yes, (held) => assert.ok(held.includes(MINE_ON_WORDS), held));
  assert.deepEqual(a.map((d) => [d.mining, d.miningBy]), [[true, "model"]]);
  assert.deepEqual(asked, [{ goal: "Mata al dragón del End.", step: "Forjar la armadura", summary: SPANISH, fallback: false }]);
  // The model says no where the words would say yes ("a golden helmet is lost" names gold): the far walk's words.
  const no: StepRouting["giveUp"] = async () => ({ underground: false, by: "model", why: "a lost helmet" });
  const b = await run("My golden helmet is lost and I cannot go on.", "Hunt endermen", no, (held) => {
    assert.ok(!held.includes(MINE_ON_WORDS), held);
    assert.match(held, /a hard start is a reason to change the way, not to stop\./);
  });
  assert.deepEqual(b.map((d) => [d.mining, d.miningBy]), [[false, "model"]]);
  // The judge fails or throws: the words, as before.
  const down: StepRouting["giveUp"] = async (ask) => ({ underground: ask.fallback, by: "rules", why: "the model could not be asked" });
  const c = await run("only found one iron ore", "Prepare the kit", down, (held) => assert.ok(held.includes(MINE_ON_WORDS), held));
  assert.deepEqual(c.map((d) => [d.mining, d.miningBy]), [[true, "rules"]]);
  const broken: StepRouting["giveUp"] = async () => Promise.reject(new Error("no answer"));
  const d = await run("only found one iron ore", "Prepare the kit", broken, (held) => assert.ok(held.includes(MINE_ON_WORDS), held));
  assert.deepEqual(d.map((x) => [x.mining, x.miningBy]), [[true, "rules"]]);
  // A step router without the judge: the words.
  const e = await run(SPANISH, "Forjar la armadura", undefined, (held) => assert.ok(!held.includes(MINE_ON_WORDS), held));
  assert.deepEqual(e.map((x) => [x.mining, x.miningBy]), [[false, "rules"]]);
});

test("the give-up's call: a strict tool, the agent's words and its step, never in the way; every wrapper of the router passes it on", async () => {
  const schema = GIVE_UP_TOOL.parameters as { required: string[]; additionalProperties: boolean };
  assert.deepEqual([GIVE_UP_TOOL.name, schema.required, schema.additionalProperties], ["judge_give_up", ["reason", "underground"], false]);
  assert.match(GIVE_UP_PROMPT, /answer by calling judge_give_up\./);
  assert.match(GIVE_UP_PROMPT, /The agent's words and its plan step come in any language\./);
  const ask: GiveUpAsk = { goal: "Kill the ender dragon.", step: "Mine iron", summary: "No  iron\nanywhere.", fallback: false };
  assert.equal(giveUpMessage(ask), 'The task: "Kill the ender dragon."\nThe plan step the agent is on: "Mine iron"\nWhat the agent says as it gives up: "No iron anywhere."');
  assert.match(giveUpMessage({ ...ask, step: null }), /The plan step the agent is on: none \(it has no plan\)/);

  const llm = new FakeLlmClient([callTool("judge_give_up", { reason: "no iron", underground: true }, { usage: { inputTokens: 500, cachedInputTokens: 400, outputTokens: 12 } })]);
  const ruling = await judgeGiveUp(llm, ask, { cacheKey: "k" });
  assert.deepEqual([ruling.underground, ruling.by, ruling.why, ruling.model], [true, "model", "no iron", llm.name]);
  assert.deepEqual([llm.requests[0].system, llm.requests[0].tools.map((t) => t.name), llm.requests[0].cacheKey], [GIVE_UP_PROMPT, ["judge_give_up"], "k"]);
  // No call of the tool, a broken answer, a failure, a slow call, no budget: the words' answer, and it says so.
  for (const turn of [{ text: "It is about iron." }, callTool("judge_give_up", { reason: "x" })] as FakeTurn[]) {
    const none = await judgeGiveUp(new FakeLlmClient([turn]), { ...ask, fallback: true });
    assert.deepEqual([none.underground, none.by], [true, "rules"]);
  }
  const failed = await judgeGiveUp({ name: "fake:down", complete: async () => Promise.reject(new Error("down")) }, ask);
  assert.deepEqual([failed.underground, failed.by], [false, "rules"]);
  assert.match(failed.why, /could not be asked \(down\)/);
  const slow = await judgeGiveUp({ name: "fake:slow", complete: (request) => new Promise((_resolve, reject) => request.signal?.addEventListener("abort", () => reject(new Error("aborted")))) }, { ...ask, fallback: true }, { timeoutMs: 20 });
  assert.deepEqual([slow.underground, slow.by], [true, "rules"]);
  const broke = await judgeGiveUp({ name: "fake:broke", complete: async () => Promise.reject(new Error("never")), limit: () => "the budget is spent" }, ask);
  assert.match(broke.why, /was not asked \(the budget is spent\)/);

  // The router of a process, and what wraps it: the console's, a part's, a task's loop.
  const router = new TaskRouter({ llm: new FakeLlmClient([callTool("judge_give_up", { reason: "no iron", underground: true }), callTool("judge_give_up", { reason: "no iron", underground: true }), callTool("judge_give_up", { reason: "no iron", underground: true }), callTool("judge_give_up", { reason: "no iron", underground: true })]) });
  assert.equal((await router.giveUp(ask)).by, "model");
  assert.equal((await announcing(router, () => undefined).giveUp?.(ask))?.underground, true);
  assert.equal((await partRouter(router, { goal: "Kill the ender dragon." }).giveUp?.(ask))?.underground, true);
  assert.equal((await stepsOf(router)?.giveUp?.(ask))?.underground, true);
  const bare: TaskRouting = { route: router.route.bind(router) };
  assert.equal(stepsOf(bare), null, "a routing without a step call gives the loop none");
  assert.equal(stepsOf({ ...bare, step: (a) => router.step(a) })?.giveUp, undefined);
});
