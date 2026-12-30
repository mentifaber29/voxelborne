// Knowledge packs (phase 5b): the format, the shipped packs, what moved out of the system prompt,
// how the digest lists them and which it marks, reading one through recall, keeping that it was
// read (not its text) for later contexts, and the helpers a pack brings to programs.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { findScenario } from "../../eval/scenarios";
import { FakeLlmClient, callTool } from "../llm/fakeClient";
import type { UserItem } from "../llm/types";
import { Brain } from "../loop";
import { memoryDigest, recallText } from "../memory/digest";
import { MemoryStore } from "../memory/store";
import { kitLines } from "../../body/roomChoice";
import { SYSTEM_PROMPT, TEAM_SYSTEM_PROMPT } from "../prompt";
import { TaskStore } from "../tasks/store";
import { fakeBody } from "../testing/fakeBody";
import { SCENARIOS } from "../../eval/scenarios";
import { PackFormatError, PackLibrary, packText, parsePack, shippedPacks, taskPart, wordsOf } from "./library";

const tmp = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "mc-packs-test-"));

test("a pack file: its fields, its names (the id among them), its helpers checked as saved helpers are", () => {
  const pack = parsePack(
    "---\nid: demo\ntitle: A demo\nfor: trying the format\nnames: Demo_Thing, thing\nscenarios: t0-collect-log\n---\n- a fact.\n\n## Helper twice\nDoubles a number.\n```js\n(n) => n * 2\n```\n",
    "demo.md"
  );
  assert.deepEqual([pack.id, pack.title, pack.for, pack.names, pack.scenarios, pack.text], ["demo", "A demo", "trying the format", ["demo", "demo_thing", "thing"], ["t0-collect-log"], "- a fact."]);
  assert.deepEqual(pack.helpers, [{ name: "twice", description: "Doubles a number.", code: "(n) => n * 2" }]);
  assert.throws(() => parsePack("no front matter", "x.md"), PackFormatError);
  assert.throws(() => parsePack("---\nid: Not One\ntitle: t\nfor: f\n---\n", "x.md"), /must be one lower-case word/);
  assert.throws(() => parsePack("---\nid: x1\ntitle: t\nfor: f\n---\ntext\n## Helper bad\nBroken.\n```js\n(n) => {\n```\n", "x.md"), /helper bad does not load/);
});

test("the shipped packs load, each names scenarios that exist, and their helpers work", () => {
  const library = shippedPacks();
  assert.deepEqual(library.packs.map((p) => p.id).sort(), ["archery", "building", "caves", "deep_dark", "diamonds", "end_fight", "endermen", "food", "iron_golem", "nether", "obsidian", "riding", "settlement", "stronghold", "underwater", "villagers", "wither"]);
  for (const pack of library.packs) {
    assert.ok(pack.scenarios.length > 0, `${pack.id} names the scenarios that measure it`);
    for (const id of pack.scenarios) assert.ok(findScenario(id), `${pack.id}: no scenario ${id}`);
  }
  const crossing = library.helpers().find((h) => h.name === "eyeCrossing");
  assert.ok(crossing);
  // Two throws: from (0, 0) toward north-east and from (100, 0) toward north-west meet at (50, -50).
  const fn = new Function(`return (${crossing.code});`)() as (a: unknown, b: unknown) => { x: number; z: number } | null;
  const s = Math.SQRT1_2;
  assert.deepEqual(fn({ from: { x: 0, z: 0 }, direction: { x: s, z: -s } }, { from: { x: 100, z: 0 }, direction: { x: -s, z: -s } }), { x: 50, z: -50 });
  assert.equal(fn({ from: { x: 0, z: 0 }, direction: { x: 0, z: -1 } }, { from: { x: 10, z: 0 }, direction: { x: 0, z: -1 } }), null, "parallel");
});

test("the specific facts left the system prompt for the packs; what any task uses stayed", () => {
  const packs = shippedPacks().packs.map((p) => p.text).join("\n");
  const moved = [
    "Nether portal: an obsidian frame 4 wide and 5 high",
    "The Nether: no day or night, water evaporates, beds explode.",
    "Wither skeletons (black, in fortress corridors) hit hard",
    "Obsidian: water poured beside still lava",
    "Endermen are neutral until hit (or looked at)",
    "Eyes of ender: blaze_rod -> 2 blaze_powder",
    "End portal: 12 end_portal_frame blocks around a 3 by 3 hole over lava.",
    "Diamonds: diamond_ore and deepslate_diamond_ore need an iron pickaxe."
  ];
  for (const fact of moved) {
    assert.ok(!SYSTEM_PROMPT.includes(fact), `still in the prompt: ${fact}`);
    assert.ok(packs.includes(fact), `in no pack: ${fact}`);
  }
  // 5o: the bow's line went (mc.shoot and mc.attack say the same; its blaze, ghast and enderman words are in the packs).
  // stone1 (the owner's word of 2026-12-13): "Tools wear out:" and "Fights go far better with a sword" cut as no longer needed
  // (the body keeps two pickaxes, the stone sword comes right after the wooden pickaxe); promptStone1.test.ts holds them.
  const stoneLine = (process.env.STONE_FIRST ?? "").trim().toLowerCase() === "line";
  const kept = ["Wood budget:", "furnace = 8 cobblestone", "Iron ore is most common round y 16", "Knowledge packs hold the facts for some kinds of task"];
  for (const line of stoneLine ? [...kept, "Tools wear out:", "Fights go far better with a sword"] : kept) {
    assert.ok(SYSTEM_PROMPT.includes(line), `gone from the prompt: ${line}`);
  }
});

test("which packs a query names and which fit a goal or the dimension the bot is in", () => {
  const library = shippedPacks();
  const ids = (packs: Array<{ id: string }>): string[] => packs.map((p) => p.id).sort();
  assert.deepEqual([...wordsOf("Obtain blaze rods.")].filter((w) => w.includes("blaze")).sort(), ["blaze", "blaze_rods", "obtain_blaze", "obtain_blaze_rods"]);
  assert.deepEqual(ids(library.named("nether")), ["nether"]);
  assert.deepEqual(ids(library.named("blaze rods")), ["nether"]);
  assert.deepEqual(ids(library.named("how to find the stronghold")), ["stronghold"]);
  assert.deepEqual(ids(library.named("iron ore")), ["caves"], "6q: iron ore is the cave pack's");
  assert.deepEqual(ids(library.named("blue sky")), [], "words that name no pack");
  const fit = (goal: string, dimension: string | null = "overworld"): string[] => library.fitting(goal, dimension).map((f) => f.pack.id).sort();
  // mount1: the riding pack is named by what is ridden and fits a task that asks for a ride; no scenario's goal of before
  // asks for one (a boat in a goal is the Nether's descent or a crossing, both the body's own), so no eval run gets a mark
  // it had not. mount2: v3-ride-to-a-place asks for a ride and is marked (the marks' list below).
  assert.deepEqual(ids(library.named("how do I get into a boat")), ["riding"]);
  assert.deepEqual(ids(library.named("minecart")), ["riding"]);
  assert.deepEqual(fit("Ride along with Ada in her boat."), ["riding"]);
  assert.deepEqual(fit("Mount the horse by the stable and wait there."), ["riding"]);
  for (const scenario of SCENARIOS) {
    if (typeof scenario.goal !== "string") continue;
    assert.equal(fit(scenario.goal).includes("riding"), false, `${scenario.id}: its goal marks the riding pack`);
  }
  assert.deepEqual(fit(findScenario("n2-blaze-rod")!.goal as string, "the_nether"), ["nether"]);
  assert.deepEqual(fit(findScenario("e1-ender-pearls")!.goal as string, "the_nether"), ["endermen", "nether"]);
  assert.deepEqual(fit(findScenario("e3-enter-end")!.goal as string), ["stronghold"], "an end portal room is no nether portal");
  assert.deepEqual(fit(findScenario("e2-find-stronghold")!.goal as string), ["stronghold"]);
  assert.deepEqual(fit(findScenario("k4-diamond-with-iron-kit")!.goal as string), ["diamonds"]);
  assert.deepEqual(fit(findScenario("k5-blaze-rods-and-back")!.goal as string), ["food", "nether", "obsidian"], "k5's diamond pickaxe and water bucket are what it carries, not what it asks for: obsidian and the food (6n) come in as the way into the Nether (before nether), diamonds not at all");
  assert.deepEqual(fit(findScenario("t3-iron-pickaxe")!.goal as string), []);
  assert.deepEqual(fit("Explore the cave under the hill for its iron."), ["caves"], "6q: a goal's cave marks the cave pack");
});

test("obsidian for any use is the overworld's obsidian pack, not the nether pack; a Nether goal from the overworld gets both, and in the Nether only its own (5k)", () => {
  const library = shippedPacks();
  const fit = (goal: string, dimension: string | null): string[] => library.fitting(goal, dimension).map((f) => f.pack.id).sort();
  for (const goal of ["Make an enchanting table.", "Craft an ender chest.", "Build a beacon.", "Obtain 10 obsidian."]) {
    assert.deepEqual(fit(goal, "overworld"), ["obsidian"], goal);
  }
  assert.deepEqual(fit("Build a nether portal.", "overworld"), ["food", "nether", "obsidian"]);
  for (const id of ["n0-enter-nether", "r1-six-rods-and-back", "k5-blaze-rods-and-back"]) {
    const goal = findScenario(id)!.goal as string;
    assert.deepEqual(fit(goal, "overworld"), ["food", "nether", "obsidian"], `${id} from the overworld (6n: the food before the descent too)`);
    assert.deepEqual(fit(goal, "the_nether"), ["nether"], `${id} in the Nether: no water there, the obsidian is behind it`);
  }
  const why = library.fitting(findScenario("r1-six-rods-and-back")!.goal as string, "overworld").find((f) => f.pack.id === "obsidian")!.why;
  assert.deepEqual(why, ["before nether"]);
  const k6 = findScenario("k6-rods-back-to-portal")!.goal as (ctx: { botUsername: string; origin: { x: number; y: number; z: number }; mates: string[] }) => string;
  assert.deepEqual(fit(k6({ botUsername: "Bot", origin: { x: 0, y: 64, z: 0 }, mates: [] }), "the_nether"), ["nether"], "the rods carried back from the fortress: no obsidian");
  assert.deepEqual(fit(findScenario("e1-ender-pearls")!.goal as string, "overworld"), ["endermen"], "a pack fitting by the dimension alone brings no pack before it");
  // The nether pack's own text points to it rather than holding it.
  const nether = library.packs.find((p) => p.id === "nether")!;
  assert.match(nether.text, /^- Obsidian for the portal: the pack "obsidian" \(where the lava is, mc\.obsidian\(n\) at the pool\)\.$/m);
  assert.doesNotMatch(nether.text, /below about y -54|water_bucket"/);
  assert.ok(library.packs.find((p) => p.id === "obsidian")!.text.includes("mc.obsidian(n)"));
});

test("the packs of building fit a building or a settlement only, by code, and a run that builds nothing gets no line of them (the merge of the Windows rounds)", () => {
  const library = shippedPacks();
  assert.equal(library.get("building")!.when, "building");
  assert.equal(library.get("settlement")!.when, "settlement");
  const fit = (goal: string): string[] => library.fitting(goal, "overworld").map((f) => f.pack.id).sort();
  assert.deepEqual(fit("Build a small house by the lake."), ["building"]);
  assert.deepEqual(fit("Plan a small settlement with the build planner and build it yourself."), ["building", "settlement"]);
  assert.deepEqual(fit("Build and light a Nether portal using the carried obsidian"), ["food", "nether", "obsidian"]);
  assert.deepEqual(fit("Build a protected blaze cage at the spawner"), ["food", "nether", "obsidian"], "the line's marks, no building");
  assert.ok(!fit("Find a village and trade with a fletcher for arrows").some((id) => id === "building" || id === "settlement"), "a village to trade at");
  const memory = MemoryStore.inMemory(undefined, "Bot").withPacks(library);
  const survival = memoryDigest(memory, null, new Date(), { goal: "Build and light a Nether portal and go through it." });
  assert.doesNotMatch(survival, /\n- (building|settlement):/, "no line of building for a portal");
  assert.match(memoryDigest(memory, null, new Date(), { goal: "Build a cottage here." }), /\n- building: .*\[fits this task: a building to build\]/);
  assert.match(memoryDigest(memory, null, new Date(), { goal: "Get iron.", read: ["building"] }), /\n- building: .*\[read for this task/, "a pack read before stays listed");
  assert.throws(() => parsePack("---\nid: xyz\ntitle: X\nfor: y\nwhen: castles\n---\n- a", "x.md"), /when "castles" is none of building, settlement/);
  assert.throws(() => parsePack("---\nid: xyz\ntitle: X\nfor: y\nwhen: building\ngoals: hut\n---\n- a", "x.md"), /when and goals together/);
});

test("the digest lists the packs by title and 'for' line (not their text), marks the fitting ones and the ones read before; recall gives a pack whole", () => {
  const memory = MemoryStore.inMemory(undefined, "Bot").withPacks(shippedPacks());
  memory.saveNote("blaze fight", "the corner north of the spawner kept me out of sight");
  const here = { position: { x: 0, y: 70, z: 0 }, dimension: "the_nether" };
  const digest = memoryDigest(memory, here, new Date(), { goal: "Obtain a blaze rod.", read: ["stronghold"] });
  assert.match(digest, /^Knowledge packs: facts for some kinds of task, not in your instructions\. Read the one a task needs with recall and its name/);
  assert.match(digest, /\n- nether: The Nether: the portal, fortresses, blazes, wither skeletons\. For building and lighting a Nether portal \(cast with a water bucket at a lava lake, mc\.castPortal: no obsidian mined, no diamonds needed\), .*\[fits this task: blaze, blaze rod, you are in the_nether\]/);
  assert.match(digest, /\n- stronghold: .*\[read for this task in an earlier context, not in this one\]/);
  assert.doesNotMatch(digest, /no day or night/, "no pack's text in the digest");
  assert.match(MemoryStore.inMemory().withPacks(shippedPacks()) && memoryDigest(MemoryStore.inMemory().withPacks(shippedPacks()), null), /Knowledge packs[\s\S]*\n\nMemory: empty so far/, "listed even when memory is empty");
  const read: string[] = [];
  const text = recallText(memory, "blaze", here, new Date(), [], (p) => read.push(p.id));
  assert.deepEqual(read, ["nether"]);
  assert.ok(text.startsWith(`Pack "nether": The Nether`));
  assert.match(text, /no day or night/);
  assert.match(text, /Your own notes on it:\n- blaze fight: the corner north of the spawner/, "the second source: the agent's own notes");
  assert.equal(text.split("the corner north of the spawner").length - 1, 1, "shown with the pack, not again as a plain note (5e part 0)");
  assert.equal(packText(shippedPacks().get("stronghold")!).includes("helpers.eyeCrossing: Where the lines of two eye throws cross"), true);
});

test("a pack read through recall is kept in the plan file as read, traced with its cost; a later context of the task is told, not given the text; programs get its helpers", async () => {
  const root = tmp();
  const body = fakeBody();
  const open = () => ({ memory: MemoryStore.open(root, "w"), tasks: TaskStore.open(root, "w", "Bot") });
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const goal = "Find the stronghold.";
  let stop: () => void = () => undefined;
  const first = new Brain({
    llm: new FakeLlmClient([
      (request) => {
        assert.match((request.items[0] as UserItem).text, /- stronghold: Eyes of ender, the stronghold and the end portal\. For .*\[fits this task: stronghold\]/);
        return callTool("recall", { query: "stronghold" });
      },
      callTool("update_plan", { steps: [{ title: "Throw two eyes", status: "in_progress", done_when: null, note: null }], criterion: "standing by an end portal frame" }),
      callTool("run_program", { code: "return typeof helpers.eyeCrossing", timeout_seconds: null }),
      // Stopped here, as Ctrl-C stops it: the task stays open.
      (request) =>
        new Promise((_, reject) => {
          request.signal?.addEventListener("abort", () => reject(new Error("aborted")));
          stop();
        })
    ]),
    body,
    goal,
    ...open(),
    checkIntervalMs: 10,
    trace: (type, data) => traces.push({ type, data })
  });
  stop = () => first.stop("stopped by the test");
  await first.run();
  const read = traces.find((t) => t.type === "brain_pack_read");
  assert.ok(read, "traced");
  assert.equal(read.data.pack, "stronghold");
  assert.ok((read.data.chars as number) > 500, "with what it cost");
  assert.ok(body.programs[0].helpers.includes("eyeCrossing"), "the pack's helper is in the program");
  const onDisk = TaskStore.open(root, "w", "Bot").openTasks()[0];
  assert.deepEqual(onDisk.packsRead?.map((p) => p.id), ["stronghold"], "in the plan file");
  // The next context of the same task: told the pack was read, without its text.
  let firstOfSecond = "";
  const second = new Brain({
    llm: new FakeLlmClient([
      (request) => {
        firstOfSecond = (request.items[0] as UserItem).text;
        return callTool("finish", { success: false, summary: "enough for the test", criterion_observed: null });
      }
    ]),
    body,
    goal,
    ...open(),
    checkIntervalMs: 10
  });
  await second.run();
  assert.match(firstOfSecond, /You are resuming this task/);
  assert.match(firstOfSecond, /- stronghold: .*\[fits this task: stronghold; read for this task in an earlier context, not in this one\]/);
  assert.doesNotMatch(firstOfSecond, /Two throws from points/, "not its text again");
});

test("a pack already in this conversation is not given whole a second time (n2 run 1 got it three times, once from a recall for 'nether portal coordinates')", async () => {
  const body = fakeBody();
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const outputs: string[] = [];
  const brain = new Brain({
    llm: new FakeLlmClient([
      callTool("recall", { query: "nether" }),
      (request) => {
        outputs.push((request.items[request.items.length - 1] as { output: string }).output);
        return callTool("recall", { query: "nether portal coordinates" });
      },
      (request) => {
        outputs.push((request.items[request.items.length - 1] as { output: string }).output);
        return callTool("finish", { success: false, summary: "test", criterion_observed: null });
      }
    ]),
    body,
    goal: "Obtain a blaze rod.",
    memory: MemoryStore.inMemory().withPacks(shippedPacks()),
    tasks: TaskStore.inMemory(),
    checkIntervalMs: 10,
    trace: (type, data) => traces.push({ type, data })
  });
  await brain.run();
  assert.match(outputs[0], /^Pack "nether": The Nether/);
  assert.match(outputs[1], /^Pack "nether" is in this conversation already \(read above\); its text is not repeated\./);
  assert.doesNotMatch(outputs[1], /no day or night/);
  const reads = traces.filter((t) => t.type === "brain_pack_read").map((t) => [t.data.againInThisContext, t.data.chars === 0]);
  assert.deepEqual(reads, [[false, false], [true, true]], "the second ask is traced as one, at no cost (5e part 0: againInThisContext was always false)");
});

test("a mark means the task asks for what the pack is for, not that its situation mentions a pack's word (5e part 0: g1, g2 and n1 were marked for diamonds)", () => {
  const library = shippedPacks();
  assert.equal(taskPart("Obtain 10 obsidian. You start with a diamond pickaxe. There is a lava pool nearby."), "Obtain 10 obsidian.");
  assert.equal(taskPart("Go to the Nether and get blaze rods. Then make eyes of ender. You have food."), "Go to the Nether and get blaze rods. Then make eyes of ender.");
  assert.equal(taskPart("I need light down in the mine. Its entrance is at x=1, y=2, z=3."), "I need light down in the mine.");
  const ctx = { botUsername: "Bot", origin: { x: 0, y: 64, z: 0 }, mates: ["Bot2"] };
  const marks: Record<string, string[]> = {};
  for (const scenario of SCENARIOS) {
    const goal = typeof scenario.goal === "function" ? scenario.goal(ctx) : scenario.goal;
    const fits = library.fitting(goal, null).map((f) => f.pack.id).sort();
    if (fits.length > 0) marks[scenario.id] = fits;
  }
  assert.deepEqual(marks, {
    // 6q: the portal lit at a lava lake (the obsidian pack points to the cave call for a lake in a cave); the cave pack
    // is marked by a goal's caves only (its measurement: no default way to iron from a fresh spot), so cv1 marks none.
    "cv2-portal-fresh": ["nether", "obsidian"],
    "t4-diamond": ["diamonds"],
    "k4-diamond-with-iron-kit": ["diamonds"],
    "n0-enter-nether": ["nether"],
    "n0-bare-by-portal": ["nether"],
    "n1-obsidian": ["obsidian"],
    "n2-blaze-rod": ["nether"],
    "n3-blaze-rods": ["nether"],
    "n3-cage": ["nether"],
    "n4-find-fortress": ["nether"],
    "e1-ender-pearls": ["endermen"],
    "e2-find-stronghold": ["stronghold"],
    "e3-enter-end": ["stronghold"],
    // sync1: e3's start with the dragon's goal (an end run, so the End kit mines at the portal).
    "e4-portal-kit-said": ["end_fight"],
    "k5-blaze-rods-and-back": ["nether"],
    "k6-rods-back-to-portal": ["nether"],
    "d4-death-at-the-spawner": ["nether"],
    "r1-six-rods-and-back": ["nether"],
    "r1-death-early": ["nether"],
    "p1-portal-from-iron-age": ["nether"],
    "r2-twelve-pearls-warped": ["endermen"],
    "r2-twelve-pearls-night": ["endermen"],
    // 7t: the pearls after the rods, in the same visit.
    "r2-pearls-after-rods": ["endermen", "nether"],
    "r3-eyes-and-stronghold": ["stronghold"],
    "r3-ocean-stronghold": ["stronghold"],
    "r3-ocean-far": ["stronghold"],
    // 6f: the bow and arrows after the Nether.
    "a1-bow-and-arrows": ["archery"],
    // mode4: the deep dark's tasks that ask for another thing there: a Nether portal, a diamond.
    "ac7-city-portal": ["nether", "obsidian"],
    "ac8-city-diamond": ["diamonds"],
    "ac10-over-city-diamond": ["diamonds"],
    // wither1: a nether star names the Nether; the wither's own pack is its mode's (no words).
    "wi1-wither": ["nether"],
    "wi2-nether-star": ["nether"],
    // 6h: the trade run asks for arrows by trading: the bow's pack and the villagers' (the fletcher).
    "t1-arrows-by-trade": ["archery", "villagers"],
    // mount2: the task is a ride.
    "v3-ride-to-a-place": ["riding"],
    // mount3: the same ride with a terrace two high in its way.
    "v4-ride-up-a-terrace": ["riding"],
    // 6n: the food pack, by the goals' own words (food, meals).
    "c1-cooked-food": ["food"],
    "c2-meals-fresh": ["food"],
    // 6o: below ground, raw beef and no fuel: the food pack by its goal (meals), with its coal.
    "c3-cook-below": ["food"],
    "p1-pickaxes-and-food": ["food"],
    "z1-dragon-from-nothing": ["end_fight"],
    // 6l: z1's first 100 minutes, its goal as z1's.
    "z1-first-100": ["end_fight"],
    "g1-end-crystals": ["end_fight"],
    "g2-dragon": ["end_fight"],
    "g3-end-fight": ["end_fight"],
    "g1-no-pumpkin": ["end_fight"],
    "g2-no-pumpkin": ["end_fight"],
    "g3-no-pumpkin": ["end_fight"],
    "g3-lean-kit": ["end_fight"],
    "g3-few-arrows": ["end_fight"],
    // 5h2: the rods and the pearls, both packs (scenarios/spawn.ts).
    "q1-rods-and-pearls": ["endermen", "nether"],
    "q2-rods-and-pearls-3-agents": ["endermen", "nether"],
    // 5u: the fortress arena's levels and drills (scenarios/arena.ts), n3's goal text.
    "f1-arena-easy": ["nether"],
    "f1-arena-medium": ["nether"],
    "f1-arena-hard": ["nether"],
    "f1-arena-natural": ["nether"],
    "f1-drill-withers-open": ["nether"],
    "f1-drill-withers-closed": ["nether"],
    "f1-drill-blazes-bridge": ["nether"],
    "f1-drill-ghast-bridge": ["nether"],
    "f1-drill-magma-lava": ["nether"],
    "f1-drill-fire-low": ["nether"],
    // 5w: the blaze cage's test runs.
    "f1-arena-cage": ["nether"],
    // w3: building with the build tools (scenarios/building.ts).
    "bw3-hut": ["building"],
    "bw3-tower-materials": ["building"],
    "bw4-design-chest": ["building"],
    // w2d: the vanilla test house, carried and from nothing.
    "bw6-cottage": ["building"],
    "bw6-cottage-from-nothing": ["building"],
    // w5b: a settlement from the planner (scenarios/settlement.ts).
    "bw5-settlement": ["building", "settlement"],
    // w6: the same with "use 2 (4) agents".
    "bw6-settlement-2": ["building", "settlement"],
    "bw6-settlement-4": ["building", "settlement"],
    "bw6-homestead": ["building", "settlement"]
  });
  // A recall still finds a pack by its broad names.
  assert.deepEqual(library.named("water bucket").map((p) => p.id), ["obsidian"]);
  assert.deepEqual(library.named("eyes").map((p) => p.id), ["stronghold"]);
});

test("a pack file that does not load is skipped with a word, not the end of every start; a missing pack directory is said once (5e part 0)", () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, "a-good.md"), "---\nid: good\ntitle: Good\nfor: testing\nnames: good\n---\n- a fact.\n");
  fs.writeFileSync(path.join(dir, "b-broken.md"), "no front matter at all");
  fs.writeFileSync(path.join(dir, "c-helper.md"), "---\nid: helperless\ntitle: t\nfor: f\n---\ntext\n## Helper bad\nBroken.\n```js\n(n) => {\n```\n");
  fs.writeFileSync(path.join(dir, "d-again.md"), "---\nid: good\ntitle: Good again\nfor: testing\n---\n- another fact.\n");
  const said: string[] = [];
  const library = shippedPacks({ BRAIN_PACKS_DIR: dir }, (line) => said.push(line));
  assert.deepEqual(library.packs.map((p) => p.id), ["good"]);
  assert.equal(library.packs[0].title, "Good", "the first of an id is kept");
  assert.equal(said.length, 3);
  assert.match(said[0], /^knowledge packs: skipped .*b-broken\.md: /);
  assert.match(said[1], /c-helper\.md: .*helper bad does not load/);
  assert.match(said[2], /d-again\.md: the id "good" is taken/);
  // The same problems are not said again by the next agent of the process.
  shippedPacks({ BRAIN_PACKS_DIR: dir }, (line) => said.push(line));
  assert.equal(said.length, 3);
  const missing = path.join(dir, "no-such-dir");
  const none = shippedPacks({ BRAIN_PACKS_DIR: missing }, (line) => said.push(line));
  assert.deepEqual(none.packs, []);
  assert.match(said[3], /no pack directory at .*no-such-dir: no knowledge packs/);
  shippedPacks({ BRAIN_PACKS_DIR: missing }, (line) => said.push(line));
  assert.equal(said.length, 4, "said once");
  // MemoryStore.open goes on with the good packs (it used to throw for every agent start).
  assert.doesNotThrow(() => PackLibrary.load(dir));
});

// 5o, the prompt diet: what serves one stage left the system prompt for that stage's pack. Each row
// is [pack, the old prompt's words (gone from it), the pack's words (in its text)]; the two are the
// same where the text moved word for word. For each pack, the goals that need it mark it.
const MOVED_IN_5O: Array<[pack: string, gone: string, kept: string]> = [
  // The End: mc.attack's and mc.shoot's dragon and crystal texts, the dragon reflexes, goTo's breath
  // and drops, the towers (mine, digDown, place, collect), the fall break's detail.
  ["end_fight", "goes under the dragon's head, building up from low ground to the height its head and neck do not reach", "goes under the dragon's head, building up from low ground to the height its head and neck do not reach"],
  ["end_fight", "{ atPortal: true } is the whole fight", "mc.attack(dragonId, { atPortal: true, timeoutMs: 570000 })"],
  ["end_fight", "one hit at arm's length explodes it with the bot beside it", "one hit at arm's length explodes it with the bot beside it"],
  ["end_fight", "where the edge of its pillar hides it the arrow is lobbed to come down onto it", "where the edge of its pillar hides it the arrow is lobbed to come down onto it"],
  ["end_fight", "shoots steeply up through the gap the corner's bars leave", "shoots steeply up through the gap the corner's bars leave"],
  ["end_fight", "It refuses the dragon while it sits on the exit portal (arrows do nothing to it there)", "refuses the dragon while it sits on the exit portal (arrows do nothing to it there)"],
  ["end_fight", "while it sits on the exit portal (as the game has it; often 40 s or more)", "while it sits on the exit portal (as the game has it; often 40 s or more)"],
  ["end_fight", "a walk out of the radius every cloud will have in 15 s, plus 1", "a walk out of the radius every cloud will have in 15 s, plus 1"],
  ["end_fight", "it leaves the reach: down, or away beyond 12.5 blocks from it", "it leaves the reach: down, or away beyond 12.5 blocks from it"],
  ["end_fight", "not even the dragon sitting on the portal", "It never fights, chases, shoots at, hides from or runs from the ender dragon, not even the dragon sitting on the portal: that is left to you."],
  ["end_fight", "It goes round the dragon's breath.", "mc.goTo goes round the breath"],
  ["end_fight", "comes down from a height by dropping with a water landing (up to 60", "comes down from a height by dropping with a water landing (up to 60"],
  ["end_fight", "may bridge across at that height: give a y to come down", "may bridge across at that height: give a y to come down"],
  ["end_fight", "pours the water on the landing block in the last moment", "it is poured on the landing block in the last moment and taken up again"],
  ["end_fight", "takes blocks no lower than where it stands first, so it leaves no pit around the bot", "takes blocks no lower than where it stands first, so it leaves no pit around the bot"],
  ["end_fight", "never walks to a drop that fell: it stays and counts the drop in missedDrops", "never walks to a drop that fell: it stays and counts the drop in missedDrops"],
  ["end_fight", "digs nothing and throws cannot_dig: come down first", "digs nothing and throws cannot_dig: come down first"],
  ["end_fight", "leans out over the edge, sneaking, until that block's side is in sight", "leans out over the edge, sneaking, until that block's side is in sight"],
  ["end_fight", "an enderman more than 4 blocks off,", "an enderman more than 4 blocks off the body climbs away from on a pillar; a closer one it fights"],
  // The Nether: enterPortal's arrival, the lava bridge (5k's text, cut from the reference then), the
  // reflexes against its mobs, the death there, the shield by kind, the portal's light, the fog.
  ["nether", "covers lava within 3 blocks with carried plain blocks, wears a carried golden piece with piglins near", "covers lava within 3 blocks with carried plain blocks, wears a carried golden piece with piglins near"],
  ["nether", "about 4 s in a nether portal", "about 4 s in the portal"],
  ["nether", "Across the lava gap on the straight way, when it is safe; goTo", "mc.bridge({x, z}) bridges across the lava (or a deadly drop) on the straight way"],
  // 13o: the ghast's shot is the bow's own rule now (ghastBow.ts); the blaze's shot back stays.
  ["nether", "shot at by a blaze that is not within reach it shoots back with a bow and arrows", "shot at by a blaze that is not within reach it shoots back with a bow and arrows"],
  ["nether", "Ghasts are not fought (out of reach)", "ghasts are not fought (out of reach)"],
  ["nether", "a wither skeleton more than 4 off while it carries blocks", "a wither skeleton more than 4 off while it carries blocks it climbs away from on a pillar"],
  ["nether", "a blaze within reach it fights when it has a weapon", "a blaze within reach it fights when it has a weapon"],
  ["nether", "a blaze carries charging while its fireballs come", "gives a blaze charging: true while its fireballs come"],
  ["nether", "get back in the overworld what you died with", "get back in the overworld what you died with"],
  ["nether", "a shooter (blaze, skeleton) with the shield up while a shot comes", "In the off hand the body uses it by the mob's kind"],
  ["nether", "at the bottom of the opening of an obsidian frame it lights a nether portal", "Light with mc.useOn(\"flint_and_steel\", the cell at the bottom of the opening)"],
  ["nether", "water evaporates in the_nether", "water evaporates"],
  ["nether", "Use it on blazes and ghasts.", "Blazes and ghasts stay out of reach: shoot them with the bow"],
  ["nether", "in the Nether fog about 80 blocks", "the Nether's fog ends at about 80 blocks"],
  // Endermen: attack's eye, the reflex's climb, the exception to leaving neutral mobs alone, the bow.
  ["endermen", "is first looked in the eye", "first looks it in the eye, which makes it angry and brings it to the bot"],
  ["endermen", "(an enderman teleporting away)", "(an enderman teleporting away)"],
  ["endermen", "Endermen are the exception", "endermen are the exception when you need ender pearls: one at a time"],
  ["endermen", "a closer enderman it fights", "an enderman more than 4 blocks off the body climbs away from on a pillar; a closer one it fights"],
  ["endermen", "Arrows never hit endermen: they teleport out of the way.", "Arrows never hit endermen: they teleport out of the way."],
  // The stronghold: useItem's eye, enterPortal's end portal.
  ["stronghold", "An eye flies about 12 blocks towards the nearest stronghold", "An eye flies about 12 blocks towards the nearest stronghold"],
  ["stronghold", "heading the compass degrees (0 north, 90 east)", "heading the compass degrees (0 north, 90 east)"],
  ["stronghold", "It drops back as an item 4 times in 5", "It drops back as an item 4 times in 5"],
  ["stronghold", "it steps in from a frame beside it", "it steps in from a frame beside it"],
  // Under water: goTo's options and the result, breathe's pocket, collect at the bottom of a lake.
  ["underwater", "{ underWater: \"dive\" } swims out over a target under the sea bed", "mc.goTo(target, { underWater: \"dive\" })"],
  ["underwater", "The result says the way and the air stops.", "the result says the way and the air stops"],
  ["underwater", "water does not rise into it; or into a wall or the floor", "water does not rise into it"],
  ["underwater", "If a reflex keeps surfacing the bot, pick blocks with no water next to them", "If a reflex keeps surfacing the bot, pick blocks with no water next to them"],
  // Obsidian: useOn's obsidian, castPortal's needs.
  ["obsidian", "water poured next to still lava turns that lava into obsidian", "turns the lava it runs over into obsidian"],
  ["obsidian", "at a straight lava edge 4 (or 3) long in sight", "with a straight edge 4 long (or 3, made 4)"],
  ["obsidian", "a water bucket, an empty bucket, 8 blocks, flint and steel (the pack", "It needs one water bucket, 8 blocks"]
];

/** The goals that need each pack's moved text, and the dimension the bot starts in. */
const RECALLED_BY: Record<string, Array<[scenario: string, dimension: string | null]>> = {
  end_fight: [["g1-end-crystals", null], ["g2-dragon", null], ["g3-end-fight", null], ["g1-no-pumpkin", null], ["g2-no-pumpkin", null], ["g3-no-pumpkin", null], ["z1-dragon-from-nothing", null]],
  nether: [["n0-enter-nether", null], ["k5-blaze-rods-and-back", null], ["r1-six-rods-and-back", null], ["k6-rods-back-to-portal", null], ["n2-blaze-rod", null], ["n3-blaze-rods", null], ["d4-death-at-the-spawner", null], ["r2-twelve-pearls-warped", "the_nether"]],
  endermen: [["e1-ender-pearls", null], ["r2-twelve-pearls-warped", null], ["r2-twelve-pearls-night", null]],
  // 11k: and the whole dragon run while the bot is not in the End yet (before end_fight; the arrows on the way).
  stronghold: [["e2-find-stronghold", null], ["e3-enter-end", null], ["r3-eyes-and-stronghold", null], ["r3-ocean-stronghold", null], ["z1-dragon-from-nothing", "overworld"], ["z1-dragon-from-nothing", "the_nether"]],
  // No scenario's ask names the water (r3-ocean's "under the ocean" is its situation): a goal that does.
  underwater: [],
  // 6f: its own scenario (11k: no longer the dragon run's, which needs no count of arrows).
  archery: [["a1-bow-and-arrows", null]],
  obsidian: [["n1-obsidian", null], ["n0-enter-nether", "overworld"], ["r1-six-rods-and-back", "overworld"], ["k5-blaze-rods-and-back", "overworld"]]
};

test("5o: the texts that serve one stage left the system prompt for that stage's pack, and the goals that need them mark it", () => {
  const library = shippedPacks();
  const ctx = { botUsername: "Bot", origin: { x: 0, y: 64, z: 0 }, mates: [] as string[] };
  for (const [id, gone, kept] of MOVED_IN_5O) {
    const pack = library.get(id);
    assert.ok(pack, id);
    assert.ok(!SYSTEM_PROMPT.includes(gone), `still in the prompt: ${gone}`);
    assert.ok(pack.text.includes(kept), `not in the pack "${id}": ${kept}`);
  }
  for (const [id, goals] of Object.entries(RECALLED_BY)) {
    for (const [scenarioId, dimension] of goals) {
      const scenario = findScenario(scenarioId);
      assert.ok(scenario, scenarioId);
      const goal = typeof scenario.goal === "function" ? scenario.goal(ctx) : scenario.goal;
      assert.ok(library.fitting(goal, dimension).some((f) => f.pack.id === id), `${scenarioId} (in ${dimension ?? "any dimension"}) does not mark the pack "${id}"`);
    }
  }
  assert.ok(library.fitting("Get the gold block from the sea bed.", "overworld").some((f) => f.pack.id === "underwater"));
  // The End in the End: the dimension marks it too, whatever the goal says.
  assert.ok(library.fitting("Come back with an elytra.", "the_end").some((f) => f.pack.id === "end_fight"));
});

test("5o: every pack the system prompt points to exists, and each pack that got a text is named where its function or reflex is", () => {
  const ids = new Set(shippedPacks().packs.map((p) => p.id));
  const named = [...SYSTEM_PROMPT.matchAll(/\bpacks? "([a-z_]+)"(?: and "([a-z_]+)")?/g)].flatMap((m) => [m[1], m[2]]).filter(Boolean);
  // The reflexes' line: "... in the pack "nether", about endermen in "endermen", about the ender dragon ... in "end_fight"".
  named.push(...[...SYSTEM_PROMPT.matchAll(/\bin "([a-z_]+)"/g)].map((m) => m[1]));
  for (const id of named) assert.ok(ids.has(id), `the prompt names a pack "${id}" that does not exist`);
  for (const id of ["end_fight", "nether", "endermen", "stronghold", "obsidian", "underwater"]) assert.ok(named.includes(id), `the prompt does not point to "${id}"`);
  const entry = (name: string): string => SYSTEM_PROMPT.split("\n").find((l) => l.startsWith(`- await mc.${name}(`)) ?? "";
  assert.match(entry("attack"), /the pack "end_fight"/);
  assert.match(entry("attack"), /the pack "nether"/);
  assert.match(entry("shoot"), /the pack "end_fight"/);
  assert.match(entry("bridge"), /the pack "nether"/);
  assert.match(entry("castPortal"), /the pack "obsidian"/);
  assert.match(entry("obsidian"), /the pack "obsidian"/);
  assert.match(entry("useItem"), /the pack "stronghold"/);
  assert.match(entry("enterPortal"), /the packs "nether" and "stronghold"/);
  assert.match(entry("goTo"), /the pack "underwater"/);
});

test("6f and 11k, the owner's word: the bow and arrows in their own pack, no longer marked for a dragon run (the End needs no count of arrows); the stronghold pack is, until the End, and says how the feathers become arrows once the eyes are thrown", () => {
  const library = shippedPacks();
  const archery = library.get("archery")!;
  const stronghold = library.get("stronghold")!;
  const fit = (goal: string, dimension: string | null): string[] => library.fitting(goal, dimension).map((f) => f.pack.id).sort();
  const z1 = findScenario("z1-dragon-from-nothing")!.goal as string;
  assert.deepEqual(fit(z1, "overworld"), ["end_fight", "stronghold"]);
  assert.deepEqual(fit(z1, "the_nether"), ["end_fight", "nether", "stronghold"]);
  assert.deepEqual(library.fitting(z1, "overworld").find((f) => f.pack.id === "stronghold")!.why, ["before end_fight"]);
  assert.deepEqual(fit(z1, "the_end"), ["end_fight"], "in the End the stronghold is behind");
  for (const id of ["g1-end-crystals", "g2-dragon", "g3-end-fight", "g3-few-arrows"]) assert.deepEqual(fit(findScenario(id)!.goal as string, "the_end"), ["end_fight"], id);
  for (const id of ["r1-six-rods-and-back", "p1-portal-from-iron-age", "n0-enter-nether"]) assert.ok(!fit(findScenario(id)!.goal as string, "overworld").includes("archery"), `${id}: the Nether is done without a bow`);
  assert.deepEqual(fit("Make a bow and some arrows.", "overworld"), ["archery"]);
  assert.deepEqual(library.named("feathers").map((p) => p.id), ["archery"]);
  assert.deepEqual(library.named("chickens").map((p) => p.id), ["archery"]);
  // The archery pack's facts: no count for the End and no hunt, the lock, the recipes, where string, feathers and flint
  // come from (no trip for string), the skeleton's arrows, the watcher.
  for (const fact of [
    "The End needs no count of arrows (the owner's word, 11k)",
    "In a run for the dragon no hunt for arrows: no chasing chickens or skeletons for them, no trading with villagers",
    "A task that asks for a bow or arrows gets them as below",
    "For a task that asks for a bow: the spiders at night at the surface",
    "In any other task the body leaves chickens alone",
    "made into arrows once the eyes of ender are thrown, on the way to the stronghold (the pack \"stronghold\")",
    "no arrow is shot outside the End while fewer than 64 are carried",
    "a bow is 3 sticks and 3 string",
    "arrows are 1 flint, 1 stick and 1 feather for 4",
    "no trip into caves and no wait for the night only for string",
    "keep the feathers it brings; no hunt for more",
    "a gravel block mined gives flint 1 time in 10",
    "The arrows a skeleton shoots cannot be picked up",
    "a grown chicken in sight within 30 blocks",
    "into a program's walk or wait (goTo, collect, wait) for one within 16"
  ]) assert.ok(archery.text.includes(fact), `not in the pack: ${fact}`);
  assert.deepEqual(archery.helpers.map((h) => h.name), ["flintFromGravel"]);
  // The way to the End's arrows (the stronghold pack): after the two throws, the feathers carried, flint from gravel at
  // the surface with a short look, and in without it when none was seen.
  for (const fact of [
    "the End needs no count of arrows",
    "Once the two eyes are thrown, make the feathers carried into arrows on the walk to the crossing",
    "mc.craft(\"arrow\", 4 * n)",
    "gravel, which lies at the surface by rivers, lakes and beaches: a short look at the stops of the walk, not a search",
    "helpers.flintFromGravel(flint wanted) (the pack \"archery\")",
    "None seen by the time the way into the stronghold is open (the crossing reached): go in without; no detour, no wait, no other hunt for arrows."
  ]) assert.ok(stronghold.text.includes(fact), `not in the stronghold pack: ${fact}`);
  assert.deepEqual(stronghold.before, ["end_fight"]);
  assert.deepEqual(archery.before, []);
  assert.match(library.get("end_fight")!.text, /^- No count of arrows is needed \(the owner's word, 11k\)[^\n]*the pack "stronghold"[^\n]*broken by hand/m);
  assert.match(library.get("end_fight")!.text, /^- With no arrows left \(or no bow\), break the crystals by hand: mc\.smashCrystal\(id\)/m);
  assert.match(library.get("nether")!.text, /^- No bow and arrows are needed here \(the owner's choice[^\n]*without a bow it skips its thinning from range[^\n]*The End needs no count of arrows[^\n]*the pack "stronghold"/m);
  assert.match(library.get("villagers")!.text, /Not on the way to the End: it needs no count of arrows, and none are traded for it/);
});

test("11k, the owner's word: nothing the model reads says the End needs arrows (the packs, the system prompts, the room request's kit)", () => {
  const library = shippedPacks();
  const texts: Array<[string, string]> = [
    ...library.packs.map((p): [string, string] => [`the pack "${p.id}"`, `${p.title}\n${p.for}\n${p.text}\n${p.helpers.map((h) => h.description).join("\n")}`]),
    ["the system prompt", SYSTEM_PROMPT],
    ["the team prompt", TEAM_SYSTEM_PROMPT],
    ["the room request's kit", kitLines().join("\n")]
  ];
  // What the old texts said (6f, 6h): a count to bring, to gather or to trade for before the End.
  const gone = [/\b\d+ arrows or more\b/i, /\ba bow and \d+ arrows\b/i, /\bgather (arrows|to \d+)/i, /\barrows for the End\b/i, /\bEnd's arrows\b/i, /\binto the End: a bow\b/i, /\bfor the End: a bow\b/i, /\bfor the End's crystals and the dragon\b/i];
  for (const [where, text] of texts) for (const re of gone) assert.doesNotMatch(text, re, `${where}: ${re}`);
  // Trading for arrows is the villagers pack's own skill, named nowhere else.
  for (const pack of library.packs.filter((p) => p.id !== "villagers")) assert.doesNotMatch(pack.text, /mc\.trade\(/, pack.id);
});

test("11k: the stronghold pack's arrow step names helpers.flintFromGravel, and a dragon run's program has it with only the stronghold pack read (every pack's helpers go to every program)", async () => {
  const root = tmp();
  const body = fakeBody();
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const goal = findScenario("z1-dragon-from-nothing")!.goal as string;
  let stop: () => void = () => undefined;
  const brain = new Brain({
    llm: new FakeLlmClient([
      callTool("recall", { query: "stronghold" }),
      callTool("update_plan", { steps: [{ title: "Throw two eyes, then the feathers into arrows on the walk", status: "in_progress", done_when: null, note: null }], criterion: "the ender dragon dead" }),
      callTool("run_program", { code: "return typeof helpers.flintFromGravel", timeout_seconds: null }),
      (request) =>
        new Promise((_, reject) => {
          request.signal?.addEventListener("abort", () => reject(new Error("aborted")));
          stop();
        })
    ]),
    body,
    goal,
    memory: MemoryStore.open(root, "w"),
    tasks: TaskStore.open(root, "w", "Bot"),
    checkIntervalMs: 10,
    trace: (type, data) => traces.push({ type, data })
  });
  stop = () => brain.stop("stopped by the test");
  await brain.run();
  assert.deepEqual(traces.filter((t) => t.type === "brain_pack_read").map((t) => t.data.pack), ["stronghold"], "the archery pack not read");
  assert.ok(body.programs[0].helpers.includes("flintFromGravel"), `the archery pack's helper is in the program: ${body.programs[0].helpers.join(", ")}`);
  assert.ok(body.programs[0].helpers.includes("eyeCrossing"));
  assert.match(packText(shippedPacks().get("stronghold")!), /helpers\.flintFromGravel\(flint wanted\)/);
});

test("9j, the owner's word: ore and lava lakes are found by mining at their depth in the bot's own shafts and tunnels; caves only in full gear and only one the mining opens; no far guessed walks for ore; mine on, no new plan or give-up", () => {
  // The prompt's facts line and the example (every context).
  const facts = SYSTEM_PROMPT.split("\n").find((l) => l.startsWith("- Iron ore is most common round y 16")) ?? "";
  for (const words of [
    "diamonds round y -53 (the pack \"diamonds\"), the lava lakes' tops at y -55",
    // 9w, the owner's word (z9v-s6): ore is looked for with mc.stripMine only, not mc.collect of stone nor the model's own mc.mine loops.
    "Ore and lava lakes are found by mining at their depth with mc.stripMine (the example below)",
    "not on the surface, not by looking for caves, not by far guessed walks (known places and what is in sight are fine), not by mc.collect of stone round you or loops of your own mc.mine.",
    "It is only a matter of time: mine on there until you have it, with no new plan and no give-up because nothing turned up yet; come up only for food or from danger.",
    "A cave only in full gear, and only one your mining opens (mc.exploreCave)."
  ]) assert.ok(facts.includes(words), `not in the prompt's ore line: ${words}`);
  assert.doesNotMatch(SYSTEM_PROMPT, /only ore in sight counts: on cliffs, in ravines and caves/, "the old line sent the model to the surface and to caves");
  assert.doesNotMatch(SYSTEM_PROMPT, /open caves, a look round/, "the vanilla line no longer sends it into caves to find things");
  // 9k: the example is the strip mine (9j's model check: a one-wide tunnel of goTo legs found about 1 iron in 360 blocks).
  // 9w: its heading says what it is for (what the call does is in its API line), and collect's line says it is not for ore.
  assert.match(SYSTEM_PROMPT, /Look for iron, or any ore \(timeout_seconds 360\):\n```js\nconst r = await mc\.stripMine\(\{ want: \{ iron: 12 \} \}\);/);
  assert.match(SYSTEM_PROMPT, /mc\.collect\(block, count = 1, .* Not to look for ore \(it digs a room round you\): mc\.stripMine\./);
  assert.match(SYSTEM_PROMPT, /- await mc\.exploreCave\(.*Through a cave your mining opened \(in it or at its mouth\)/);

  const library = shippedPacks();
  // The caves pack: its title and for line are in every context's digest.
  const caves = library.get("caves")!;
  assert.equal(caves.title, "Caves: only in full gear, and only one your own mining opened by chance (mc.exploreCave)");
  assert.match(caves.for, /^a cave your stair or tunnel opened while you mined \(you are in it or at its mouth\), in full gear: .*Never a thing to look for: ore and lava lakes are found by mining at their depth in your own shafts and tunnels$/);
  const z1 = findScenario("z1-dragon-from-nothing")!.goal as string;
  const digest = memoryDigest(MemoryStore.inMemory(undefined, "Bot").withPacks(library), { position: { x: 0, y: 64, z: 0 }, dimension: "overworld" }, new Date(), { goal: z1 });
  assert.match(digest, /\n- caves: Caves: only in full gear, and only one your own mining opened by chance \(mc\.exploreCave\)\. For .*Never a thing to look for: ore and lava lakes are found by mining/, "z1 sees the rule though the pack is not marked for it");
  for (const words of [
    "- When: in full gear, below ground, a cave your own stair or tunnel opened by chance",
    "- Preferred, in full gear, when your mining opens one while you look for ore",
    "- Never looked for (the owner's rule): not from the surface, not by far guessed walks, not by digging to find one.",
    "Ore and lava lakes are found by mining at their depth in your own shafts and tunnels, in full gear or not (without it always so)",
    // 9w: mc.stripMine only; 9j's way by hand (a tunnel of goTo legs) is gone.
    "with mc.stripMine({ want }) (below): not by mc.collect of stone round you (a room shows only its walls; refused with 128 cobblestone and the like carried) nor by your own mc.mine and mc.blockAt tunnel loops",
    "It is only a matter of time: mine on there, with no new plan and no give-up because nothing turned up yet; up only for food or from danger.",
    "Looking for a cave took longer than mining (the owner's cave tests).",
    "- Only in full gear (the owner's rule)"
  ]) assert.ok(caves.text.includes(words), `not in the pack "caves": ${words}`);
  assert.doesNotMatch(caves.text, /dig: true/, "digging to look for a cave is no longer offered");
  assert.doesNotMatch(caves.text, /goTo legs|or by hand/, "9w: no ore search by hand");
  assert.doesNotMatch(caves.text, /a cave in sight, or one your stair/, "a cave seen from the surface is not one to explore");

  // Diamonds and the lava lakes for the cast: the same rule.
  const diamonds = library.get("diamonds")!.text;
  assert.match(diamonds, /- Found by mining, as all ore: at the level in your own shafts and tunnels, not by looking for caves or by far guessed walks \(a cave your tunnel opens, in full gear only: mc\.exploreCave\(\{ want: \{ diamond: 3 \} \}\), the pack "caves"\)\. It is only a matter of time: mine on at the level until you have them, with no new plan and no give-up because nothing turned up yet; up only for food or from danger\./);
  // 9w: the strip mine only, no tunnel of goTo legs by hand.
  assert.match(diamonds, /mc\.stripMine\(\{ want: \{ diamond: 3 \} \}\) digs there and a tunnel with shafts in one call, .*not mc\.collect of rock round you nor your own mc\.mine loops/);
  assert.doesNotMatch(diamonds, /leg after leg|by hand/);
  const obsidian = library.get("obsidian")!.text;
  assert.match(obsidian, /A lake for the cast is found as ore is, by mining at its depth in your own shafts and tunnels \(mc\.digDown\(-54\), then mc\.castPortal\(\), below\), not by looking for caves or by far guessed walks \(a pool or a lake in sight is fine\); it is only a matter of time: no new plan and no give-up because none turned up yet\./);
  assert.match(obsidian, /In a cave your mining opened \(or one you are in\), in full gear: mc\.exploreCave\(\{ want: \{ lava: true \} \}\)/);
  assert.doesNotMatch(obsidian, /Already in a cave \(or with its mouth in sight\)/);
});
