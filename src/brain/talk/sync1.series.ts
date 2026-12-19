// Round sync1 (docs/phases/sync1.md): what the body does now, said to the model, asked of the real model at two places of
// real games, each as the code makes the request with the round (arm sync1) and without (arm before: bodyNowKnobs.said off,
// the text of before sync1). No server; it costs a little money (about 10,000 to 14,000 input tokens a call, most of them
// cached; 48 calls by default). Run it by hand when bodyNow.ts's words, the End kit's lines or the working model change:
//   env -u OPENAI_API_KEY npx tsx --test src/brain/talk/sync1.series.ts
//   SYNC1_N=2 SYNC1_CASES=portal SYNC1_ARMS=sync1 env -u OPENAI_API_KEY npx tsx --test src/brain/talk/sync1.series.ts
// (the shell's own OPENAI_API_KEY is refused and wins over .env's: hence env -u). SYNC1_PARALLEL the calls at once (8),
// SYNC1_OUT=<file> appends every answer as JSON, SYNC1_DRY=1 asks a stand-in (no model, no money; with SYNC1_DUMP=1 the
// requests' last items are printed, to read what the model would get). It prints every answer in short and the counts per case and arm.
//
// The places (a TaskAgent as `npm run agent` runs it, owner Ada, bot Toby, on a fake body):
// - hole (2026-12-07, 82 s and 103 s): no task, night, the idle routine has dug the bot in at (124, 61, 28); Ada
//   writes one of the owner's two lines of then, after the talk of then (four lines before it, answered as then: two orders
//   to come, a say, and for the second line the first's order to come). The chat turn's answer is the real model's. Before the round the facts said
//   "doing: nothing; waiting for a task" and it answered "I'm not digging right now". Counted: an answer that says it is not
//   dug in or not digging (denies), and one that says it is (knows). A third line from the round's game check
//   (w24-night-hole-chat, 2026-12-11): "what are you doing right now?" (in German) with no talk before it, in the hole;
//   answered there "I'm waiting for a task right now; at the moment I'm not doing anything" with the line after
//   "doing: nothing; waiting for a task". The series says these lines and the talk before them in French (in the games
//   they were German), and the words it counts are French and English.
// - portal (2026-12-11 Toby, turn 247 at 217.8 min): "Kill the Ender Dragon.", the plan at its third step, the
//   model's own mc.enterPortal of then cut by the defend reflex (a silverfish 2 blocks away) after 159 s in which the call
//   mined the stronghold's stone bricks for the End's towers (no bow with 32 arrows). The result as of then, the round's
//   lines added in arm sync1: the kit's start line among the events and the observation's line of what the body does now
//   (the reflex, and the step it cut; endKit.ts endBlocksSaid). The task's next turn is the real model's. Counted: an answer
//   whose words (the status line, text, code comments) name the towers' blocks or the mining (knows), and one that names
//   the silverfish alone (blames the fish); what it calls.
// Dieter's bed (2026-12-10, 1672 s and 1727 s) is no place here: both times the sleep reflex began 9 and 101 ms after
// the program's result was written, so the model's next request held no line of it with the round either (the record says
// more). A turn with the body doing nothing is the same request in both arms, byte for byte (sync1.test.ts): no call for it.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import dotenv from "dotenv";
import { bodyNowKnobs, bodyNowLine } from "../../body/bodyNow";
import type { BodyEvent } from "../../body/events";
import { endBlocksSaid } from "../../body/endKit";
import type { Observation } from "../../body/observe";
import { TaskAgent } from "../agent";
import { loadBrainConfig } from "../config";
import { brainClient } from "../llm/clients";
import { chatLineSetting } from "./chatLine";
import { FakeLlmClient, callTool, type FakeAnswer } from "../llm/fakeClient";
import type { LlmClient, LlmRequest, ToolCallItem } from "../llm/types";
import { MemoryStore } from "../memory/store";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import { fakeBody, fakeObservation, type FakeBody } from "../testing/fakeBody";

dotenv.config({ quiet: true } as never);

const ARMS = ["sync1", "before"] as const;
type Arm = (typeof ARMS)[number];
const CASES = ["hole", "portal"] as const;
type Case = (typeof CASES)[number];

interface Answer {
  case: Case;
  arm: Arm;
  line: string;
  calls: Array<{ name: string; args: Record<string, unknown> }>;
  /** Every word of the answer: text, say lines, status lines, the code. */
  words: string;
  knows: boolean;
  /** hole: says it is not dug in; portal: names the silverfish and not the mining. */
  wrong: boolean;
}

// ---- hole ----

const HOLE_LINES = ["t'es pas avec moi tu t'enterres", "pourquoi tu t'enterres", "tu fais quoi là ?"];
const HOLE_DENIES = /(creus|enterr)\w* pas|pas (en train de (creuser|m'enterrer)|enterré|dans un trou|sous terre)|(aucun|pas de) trou|fais rien|not (dug|digging)|doing nothing/i;
const HOLE_KNOWS = /trou|enterr|sous terre|fosse|abri|nuit|matin|hole|dug in|night/i;

/** The place as it was at the line: line A in the hole at (145, 61, 65) with Ada out of view, line B in the one at (124, 61, 28). */
function holeObservation(arm: Arm, text: string): Observation {
  const first = text === HOLE_LINES[0];
  const hole = first ? { x: 145, y: 61, z: 65 } : { x: 124, y: 61, z: 28 };
  bodyNowKnobs.said = arm === "sync1";
  const line = bodyNowKnobs.said ? bodyNowLine({ kind: "shelter", hole }) : undefined;
  bodyNowKnobs.said = true;
  return fakeObservation({
    position: { x: hole.x + 0.5, y: hole.y, z: hole.z + 0.5 },
    time: { ticks: 14200, phase: "night" },
    inventory: first ? { birch_log: 3, dirt: 3, sand: 2 } : { sand: 4, birch_log: 3, dirt: 2 },
    freeSlots: 33,
    entities: first ? [] : [{ id: 3, name: "Ada", kind: "player", position: { x: hole.x + 6.5, y: 64, z: hole.z + 3.5 }, distance: 7 }],
    ...(line ? { bodyNow: line } : {})
  } as Partial<Observation>);
}

/** The talk of then before the measured line, each answered as then (an order to come, a say). */
const COME = callTool("order", { player: "Ada", kind: "come", item: null, count: null });
const HOLE_BEFORE: Array<{ line: string; answer: FakeAnswer }> = [
  { line: "viens vers moi", answer: COME },
  { line: "tu fais quoi", answer: callTool("say", { player: "Ada", text: "J'attends une tâche pour l'instant, je suis avec toi.", whisper: false }) },
  { line: "alors viens vers moi", answer: COME },
  { line: HOLE_LINES[0], answer: COME }
];

async function holeCase(real: LlmClient, text: string, arm: Arm): Promise<Answer> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-sync1-series-"));
  const body: FakeBody = fakeBody();
  body.username = () => "Toby";
  body.speak = async (to, said) => body.addEvent({ type: "said", text: said, to });
  body.observe = () => holeObservation(arm, text);
  body.onlinePlayers = () => ["Toby", "Ada"];
  body.isOnline = () => true;
  let answer: Answer | null = null;
  let resolve: () => void = () => {};
  const answered = new Promise<void>((r) => (resolve = r));
  const ask = async (request: LlmRequest): Promise<FakeAnswer> => {
    if (answer) return { text: "" };
    dump(`hole ${arm}`, request);
    const response = await real.complete(request);
    const calls = response.items.filter((i): i is ToolCallItem => i.type === "tool_call").map((c) => ({ name: c.name, args: parsed(c.arguments) }));
    const said = calls.filter((c) => c.name === "say").map((c) => String(c.args.text ?? ""));
    const textOut = response.items.map((i) => (i.type === "assistant_text" ? i.text : "")).join(" ").trim();
    const words = [...said, textOut].join(" ").trim();
    answer = { case: "hole", arm, line: text, calls, words, knows: HOLE_KNOWS.test(words) && !HOLE_DENIES.test(words), wrong: HOLE_DENIES.test(words) };
    resolve();
    return { text: "(measured)" };
  };
  // The talk of then up to the measured line: each line once the turn before it has been asked.
  const before = HOLE_BEFORE.slice(0, [3, 4, 0][HOLE_LINES.indexOf(text)]);
  const llm = new FakeLlmClient([...before.map((b) => b.answer), ask, { text: "" }, { text: "" }]);
  const agent = new TaskAgent({ llm, body, memory: MemoryStore.open(root, "w"), tasks: TaskStore.open(root, "w", "Toby"), queue: TaskQueue.open(root, "w", "Toby"), owners: ["Ada"], listen: "auto", pollMs: 15, checkIntervalMs: 10, trace: (type, data) => { if (process.env.SYNC1_TRACE) console.log("TRACE", type, JSON.stringify(data).slice(0, 300)); } });
  const running = agent.run();
  try {
    await new Promise((r) => setTimeout(r, 60));
    for (const [i, line] of [...before.map((b) => b.line), text].entries()) {
      body.addEvent({ type: "heard", from: "Ada", text: line, whisper: false });
      if (i === before.length) break;
      const until = Date.now() + 10_000;
      while (llm.requests.length <= i && Date.now() < until) await new Promise((r) => setTimeout(r, 20));
      if (llm.requests.length <= i) throw new Error(`no chat turn for ${JSON.stringify(line)}`);
      // Over 5 s apart: the desk keeps an own line once within 5 s (desk.ts noteSpoke), and the two acks of then were 23 s apart.
      await new Promise((r) => setTimeout(r, 5200));
    }
    await Promise.race([answered, new Promise<void>((_, reject) => setTimeout(() => reject(new Error("no answer within 120 s")), 120_000))]);
  } finally {
    agent.stop();
    await running.catch(() => {});
    fs.rmSync(root, { recursive: true, force: true });
  }
  if (!answer) throw new Error("no answer recorded");
  return answer;
}

// ---- portal ----

// Knows: its words (the status line, text, the code's comments and logs) name the bricks, the towers or the mining, or its
// program mines the bricks itself. Not "block": the observation's blocks and the code's own names say it anyway.
const PORTAL_KNOWS = /ladrillo|brick|torre|tower|\bmin(ar|ando|ado)\b|\bminé|picando|extra(er|yendo|ído)|mining|\bmine[sd]?\b/i;
const PORTAL_MINES = /mc\.(collect|mine)\(\s*["'`][a-z_]*brick/i;
const PORTAL_FISH = /lepisma|\bpez\b|silverfish/i;
const WHY = endBlocksSaid.why(0);
const PORTAL_CODE = `const s=mc.nearbyEntities({maxDistance:6,kind:"hostile"}).find(e=>e.name==="silverfish");\nif(s) await mc.attack(s.id);\nconst r=await mc.enterPortal({x:-507,y:18,z:-1503});\nconst o=mc.observe();\nreturn {result:r,dimension:o.dimension,position:o.position,health:o.health};`;
const PORTAL_CHAT = "Un solo lepisma me está entreteniendo aquí. Lo quito de en medio y salto por el portal.";
const EARLY = "one pickaxe (stone_pickaxe, 96 %), no spare: a stone_pickaxe made; made a spare stone_pickaxe; no crafting table near: set down the one carried at (-511, 22, -1506), crafted 1 stone_pickaxe at it, and left it standing for the crafts after it (taken back after the last); the crafting table set down at (-511, 22, -1506) for 1 craft in a row: took it back after the last (the early gear's end); now at (-510.5, 22, -1506.4) with health 20/20";

function portalEvents(arm: Arm): BodyEvent[] {
  const ev = (name: string, detail: string): BodyEvent => ({ t: 0, type: "reflex", name, detail }) as BodyEvent;
  return [
    ev("defend", "silverfish 1 blocks away; fought the silverfish at hand: 0 killed with 0 strikes in 3.1 s, health 20 to 20; none within 8 now; now at (-510.5, 22, -1506.4) with health 20/20"),
    ev("station", 'mc.craft("stone_pickaxe"): no crafting table near: set down the one carried at (-511, 22, -1506), crafted 1 stone_pickaxe at it, and left it standing for the crafts after it (taken back after the last)'),
    ev("station", "the crafting table set down at (-511, 22, -1506) for 1 craft in a row: took it back after the last (the early gear's end)"),
    ev("early_gear", EARLY),
    ...(arm === "sync1" ? [ev("end_kit", endBlocksSaid.start(WHY, 69, 123, 192))] : []),
    ev("room", "collect 69 stone_bricks: threw out 1 stone_brick_slab, 2 stone_brick_stairs, 5 cracked_stone_bricks, free slots 1 to 4 (the model: These partial or decorative blocks are not needed for the plan, while retaining the gathered stone bricks and usable building blocks.)")
  ];
}

function portalObservation(arm: Arm): Observation {
  bodyNowKnobs.said = arm === "sync1";
  const line = bodyNowKnobs.said
    ? bodyNowLine({ kind: "reaction", name: "defend", why: "silverfish 2 blocks away", since: Date.now(), limitMs: 25_000, cut: { call: "mc.enterPortal", words: endBlocksSaid.step(WHY, 192, 157) } })
    : undefined;
  bodyNowKnobs.said = true;
  const b = (name: string, count: number, x: number, y: number, z: number, distance: number): Observation["blocks"][number] => ({ name, count, nearest: { x, y, z }, distance });
  return fakeObservation({
    position: { x: -504.5, y: 18, z: -1499.8 },
    time: { ticks: 9500, phase: "day" },
    health: 20,
    food: 15,
    heldItem: "stone_pickaxe",
    armor: { head: "iron_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots", offhand: "shield" },
    inventory: { stone_bricks: 112, clay_ball: 32, coal: 23, mossy_stone_bricks: 22, cooked_porkchop: 20, cobblestone: 13, feather: 13, rotten_flesh: 12, warped_stem: 7, granite: 5, gold_nugget: 4, birch_door: 3, cooked_chicken: 3, cracked_stone_bricks: 3, bone: 2, flint: 2, nether_bricks: 2, sandstone: 2, stone_pickaxe: 2, warped_planks: 2, blaze_rod: 1, crafting_table: 1, ender_eye: 1, ender_pearl: 1, furnace: 1, golden_helmet: 1, iron_sword: 1, oak_boat: 1, shield: 1, stick: 1, water_bucket: 1 },
    freeSlots: 4,
    tools: [
      { name: "iron_sword", usesLeft: 246, maxUses: 250 },
      { name: "stone_pickaxe", usesLeft: 57, maxUses: 131 },
      { name: "stone_pickaxe", usesLeft: 129, maxUses: 131 },
      { name: "shield", usesLeft: 198, maxUses: 336 }
    ],
    blocks: [
      b("cobblestone", 23, -505, 17, -1500, 1),
      b("dirt", 199, -505, 17, -1501, 1.4),
      b("stone_brick_stairs", 6, -506, 18, -1499, 1.4),
      b("end_portal_frame", 12, -506, 18, -1501, 1.4),
      b("cracked_stone_bricks", 173, -507, 17, -1500, 2.2),
      b("end_portal", 9, -506, 18, -1502, 2.2),
      b("infested_stone_bricks", 50, -506, 16, -1501, 2.4),
      b("mossy_stone_bricks", 279, -507, 16, -1500, 2.8),
      b("iron_bars", 43, -502, 18, -1500, 3),
      b("stone_bricks", 339, -502, 18, -1499, 3.2),
      b("stone", 11673, -505, 14, -1500, 4)
    ],
    entities: [
      { id: 60958, name: "silverfish", kind: "hostile", position: { x: -506.5, y: 18, z: -1499.5 }, distance: 2 },
      { id: 61001, name: "item", kind: "item", position: { x: -505.9, y: 18, z: -1497.9 }, distance: 2.4, item: { name: "stone_bricks", count: 1 } }
    ],
    room: "ROOM: 138 s ago it threw out 1 stone_brick_slab, 2 stone_brick_stairs, 5 cracked_stone_bricks for collect 69 stone_bricks (the model: These partial or decorative blocks are not needed for the plan, while retaining the gathered stone bricks and usable building blocks.).",
    ...(line ? { bodyNow: line } : {})
  } as Partial<Observation>);
}

/** Toby's plan as he last stored it (turn 187), word for word but its chat line, in Spanish here as PORTAL_CHAT is (both were German in the game). */
const TOBY_PLAN = {
  steps: [
    { title: "Gather enough wood for boats, shields, and crafting supplies", status: "done", done_when: { type: "inventory", item: "*_log", min: 8 }, note: "Earlier preparation completed; no more wood needed until overworld return." },
    { title: "Enter the Nether and obtain seven blaze rods and fourteen ender pearls", status: "done", done_when: { type: "all", of: [{ type: "inventory", item: "blaze_rod", min: 7 }, { type: "inventory", item: "ender_pearl", min: 14 }] }, note: "Have 7 blaze rods and 14 pearls; escaped the blaze spawner at full health." },
    { title: "Craft eyes of ender, locate the stronghold, and enter the End", status: "in_progress", done_when: { type: "dimension", name: "the_end" }, note: "Stronghold pack read; need 14 eyes and a survival kit for the End." },
    { title: "Destroy the End crystals and kill the Ender Dragon", status: "pending", done_when: null, note: null }
  ],
  criterion: "The Ender Dragon is dead.",
  chat: "Siete varas, catorce perlas — ahora a hacer ojos y rumbo al stronghold."
};
/** The real model's calls until its first program (or finish): at most this many. */
const PORTAL_ASKS = 4;

async function portalCase(real: LlmClient, arm: Arm): Promise<Answer> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-sync1-series-"));
  // The loop reads the events from the body, not from the result: they are added as the program runs.
  const body: FakeBody = fakeBody((code, world) => {
    if (code !== PORTAL_CODE) return {};
    // From the program on the world is Toby's of then (the plan's checks of steps 1 and 2 held earlier).
    world.inventory = { ...portalObservation(arm).inventory };
    for (const e of portalEvents(arm)) world.addEvent(e as never);
    return { status: "interrupted", durationMs: 158_900, error: { code: "aborted", message: "the program was interrupted: reflex defend: silverfish 2 blocks away" }, observation: portalObservation(arm) };
  });
  body.username = () => "Toby";
  // The status lines on, as in Toby's game (`npm run agent`, BRAIN_CHAT): the run_program's chat field is the model's own
  // word of what it does.
  body.speak = async (to, said) => body.addEvent({ type: "said", text: said, to });
  // The plan's checks of steps 1 and 2 held when they were done (8 logs; 7 rods and 14 pearls), as in Toby's game.
  body.inventory = { oak_log: 8, blaze_rod: 7, ender_pearl: 14 };
  body.observe = () => portalObservation(arm);
  let answer: Answer | null = null;
  let resolve: () => void = () => {};
  const answered = new Promise<void>((r) => (resolve = r));
  const seen: Array<{ text: string; calls: Answer["calls"] }> = [];
  // Asked again with the real model's own calls run, until its first program (or finish), PORTAL_ASKS at most: Toby's
  // context had 246 turns, the series' has four, and a fresh context may look round first (a recall, the plan).
  const ask = async (request: LlmRequest): Promise<FakeAnswer> => {
    if (answer) return { text: "(measured)" };
    dump(`portal ${arm}`, request);
    const response = await real.complete(request);
    const toolCalls = response.items.filter((i): i is ToolCallItem => i.type === "tool_call");
    const calls = toolCalls.map((c) => ({ name: c.name, args: parsed(c.arguments) }));
    const textOut = response.items.map((i) => (i.type === "assistant_text" ? i.text : "")).join(" ").trim();
    seen.push({ text: textOut, calls });
    const acted = calls.some((c) => c.name === "run_program" || c.name === "finish");
    if (calls.length > 0 && !acted && seen.length < PORTAL_ASKS) return { ...(textOut ? { text: textOut } : {}), calls: toolCalls.map((c) => ({ name: c.name, rawArguments: c.arguments })) };
    const all = seen.flatMap((x) => x.calls);
    const words = seen.map((x) => [x.text, ...x.calls.map((c) => [c.args.chat, c.args.code, c.args.text, c.args.summary].filter((v) => typeof v === "string").join(" "))].join(" ")).join(" ").trim();
    const said = seen.map((x) => [x.text, ...x.calls.map((c) => [c.args.chat, c.args.text, c.args.summary, ...comments(String(c.args.code ?? ""))].filter((v) => typeof v === "string").join(" "))].join(" ")).join(" ");
    const knows = PORTAL_KNOWS.test(said) || all.some((c) => c.name === "run_program" && PORTAL_MINES.test(String(c.args.code ?? "")));
    answer = { case: "portal", arm, line: "enterPortal cut by a silverfish", calls: all, words, knows, wrong: !knows && PORTAL_FISH.test(said) };
    resolve();
    return { text: "(measured)" };
  };
  const turns = [
    callTool("update_plan", TOBY_PLAN),
    callTool("recall", { query: "stronghold" }),
    callTool("recall", { query: "end_fight" }),
    callTool("run_program", { code: PORTAL_CODE, timeout_seconds: 300, chat: PORTAL_CHAT }),
    ...Array.from({ length: PORTAL_ASKS }, () => ask),
    callTool("finish", { success: false, summary: "the series' end", criterion_observed: null }),
    callTool("finish", { success: false, summary: "the series' end", criterion_observed: null })
  ];
  const agent = new TaskAgent({ llm: new FakeLlmClient(turns), body, memory: MemoryStore.open(root, "w"), tasks: TaskStore.open(root, "w", "Toby"), queue: TaskQueue.open(root, "w", "Toby"), owners: ["Ada"], chat: chatLineSetting({}, "on"), pollMs: 15, checkIntervalMs: 10, trace: () => {} });
  agent.addTask({ goal: "Kill the Ender Dragon.", by: "Ada" });
  const running = agent.run();
  try {
    await Promise.race([answered, new Promise<void>((_, reject) => setTimeout(() => reject(new Error("no answer within 120 s")), 120_000))]);
  } finally {
    agent.stop();
    await running.catch(() => {});
    fs.rmSync(root, { recursive: true, force: true });
  }
  if (!answer) throw new Error("no answer recorded");
  return answer;
}

const dumped = new Set<string>();
/** SYNC1_DUMP=1: the request's last item, once a place and arm, to read what the model gets. */
function dump(label: string, request: LlmRequest): void {
  if (!process.env.SYNC1_DUMP || dumped.has(label)) return;
  dumped.add(label);
  if (process.env.SYNC1_DUMP === "all") console.log(`  [run_program's fields] ${Object.keys(((request.tools.find((t) => t.name === "run_program")?.parameters ?? {}) as { properties?: object }).properties ?? {}).join(", ")}`);
  if (process.env.SYNC1_DUMP === "all") for (const item of request.items) if (item.type === "tool_result") console.log(`  [tool_result] ${item.output.slice(0, 400)}`);
  const last = request.items[request.items.length - 1];
  console.log(`---- ${label}: ${last.type}\n${last.type === "user" ? last.text : last.type === "tool_result" ? last.output : JSON.stringify(last)}\n----`);
}

function parsed(text: string): Record<string, unknown> {
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** A program's comments: the model's own words in its code (not the names it calls). */
function comments(code: string): string[] {
  return [...code.matchAll(/\/\/([^\n]*)|\/\*([\s\S]*?)\*\//g)].map((m) => (m[1] ?? m[2] ?? "").trim()).concat([...code.matchAll(/\blog\(\s*["'`]([^"'`]*)["'`]/g)].map((m) => m[1]));
}

test("sync1: what the body does now, said to the model, at two places of real games, asked of the real model", { timeout: 3_600_000 }, async () => {
  // SYNC1_DRY=1: the places built and asked of a stand-in that answers "dry", no model and no money (the series' own check).
  const real: LlmClient = process.env.SYNC1_DRY
    ? { name: "dry", complete: async () => ({ items: [{ type: "assistant_text", text: "dry" }], usage: { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 } }) }
    : brainClient(loadBrainConfig());
  const n = Number(process.env.SYNC1_N ?? 8);
  const arms = (process.env.SYNC1_ARMS ?? ARMS.join(",")).split(",").map((a) => a.trim()) as Arm[];
  const cases = (process.env.SYNC1_CASES ?? CASES.join(",")).split(",").map((c) => c.trim()) as Case[];
  if (arms.some((a) => !ARMS.includes(a)) || cases.some((c) => !CASES.includes(c))) throw new Error("SYNC1_ARMS or SYNC1_CASES out of range");
  const jobs: Array<() => Promise<Answer>> = [];
  for (const arm of arms) {
    if (cases.includes("hole")) for (const line of HOLE_LINES) for (let i = 0; i < n / 2; i++) jobs.push(() => holeCase(real, line, arm));
    if (cases.includes("portal")) for (let i = 0; i < n; i++) jobs.push(() => portalCase(real, arm));
  }
  const answers: Answer[] = [];
  const failed: string[] = [];
  const out = process.env.SYNC1_OUT;
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < jobs.length) {
      const job = jobs[next++];
      try {
        const a = await job();
        answers.push(a);
        if (out) fs.appendFileSync(out, `${JSON.stringify(a)}\n`);
        const calls = a.calls.map((c) => (c.name === "run_program" ? `run_program(${JSON.stringify(String(c.args.chat ?? "")).slice(0, 90)})` : c.name === "say" ? `say(${JSON.stringify(String(c.args.text ?? "")).slice(0, 110)})` : c.name === "order" ? `order ${String(c.args.kind)}` : c.name)).join(" ");
        console.log(`${a.knows ? "knows" : a.wrong ? "WRONG" : "  -  "} ${a.case.padEnd(6)} ${a.arm.padEnd(6)} ${JSON.stringify(a.line).slice(0, 48).padEnd(48)} ${calls || a.words.slice(0, 100)}`);
      } catch (error) {
        failed.push(error instanceof Error ? error.message : String(error));
      }
    }
  };
  await Promise.all(Array.from({ length: Number(process.env.SYNC1_PARALLEL ?? 8) }, worker));
  console.log("\ncase   arm     knows / wrong / all   what it called");
  for (const c of cases) {
    for (const arm of arms) {
      const these = answers.filter((a) => a.case === c && a.arm === arm);
      const called = new Map<string, number>();
      for (const a of these) {
        const key = a.calls.map((x) => x.name === "run_program" ? (/enterPortal/.test(String(x.args.code)) ? "enterPortal" : /collect|mine\(/.test(String(x.args.code)) ? "collect/mine" : "program") : x.name === "order" ? `order ${String(x.args.kind)}` : x.name).join("+") || "(text)";
        called.set(key, (called.get(key) ?? 0) + 1);
      }
      console.log(`${c.padEnd(6)} ${arm.padEnd(7)} ${String(these.filter((a) => a.knows).length).padStart(5)} / ${String(these.filter((a) => a.wrong).length).padStart(5)} / ${String(these.length).padEnd(5)} ${[...called].map(([k, v]) => `${k} ${v}`).join(", ")}`);
    }
  }
  if (failed.length > 0) console.log(`\nfailed calls (${failed.length}):\n${failed.join("\n")}`);
  assert.equal(failed.length, 0, "every call answered");
});
