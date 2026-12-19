// Round swall1: whether the working model gives plan_settlement its `wall` when the task asks for a wall round the
// settlement, and null when it does not (docs/phases/swall1.md). No server; it costs a little money (one to three calls a
// sample, the request about 15k tokens, most of it cached; 5 samples an arm by default). Run it by hand when
// plan_settlement's description, its `wall` argument or the working model change:
//   env -u OPENAI_API_KEY npx tsx --test --test-force-exit src/build/swall1.series.ts
//   SWALL1_SAMPLES=3 SWALL1_ARMS=wall SWALL1_OUT=<file.json> env -u OPENAI_API_KEY npx tsx --test --test-force-exit src/build/swall1.series.ts
// It asks the working model (BRAIN_PROVIDER, BRAIN_MODEL of .env; a key set in the shell wins over .env's: unset it).
//
// The places are the owner's two tasks of 2026-12-15, each rebuilt from its trace up to the turn of its first
// plan_settlement (the run's system prompt and first message, every call and result before that turn), with the tools as
// the code makes them now:
//   wall   the later of the two traces (RUNS.wall below): "Build a fishing village here with 10 buildings, including a massive
//          town hall, a huge church sized for 100 people, a horse stable, a market square, and a wall around the entire
//          village." In the run the wall went into the description and no wall was planned.
//   plain  the earlier trace (RUNS.plain below): the same village with no wall asked for.
// The model answers up to three times: an update_plan gets "Plan updated.", an observe the run's last observation, any
// other tool a stub; the first plan_settlement ends the sample. Without a trace its arm is skipped.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import dotenv from "dotenv";
import type { Bot } from "mineflayer";
import { buildToolDefinitions, type BuildBody } from "./agentTools";
import { blockDataFor } from "./blockData";
import { StructureLibrary } from "./library";
import { PackageTools, wallAsked } from "./packageTools";
import { PlannerClient } from "./planner";
import { loadBrainConfig } from "../brain/config";
import { brainClient } from "../brain/llm/clients";
import type { ConversationItem, LlmClient, ToolDefinition } from "../brain/llm/types";
import { SPAWN_TOOLS } from "../brain/spawn/tools";
import { withChatLine } from "../brain/talk/chatLine";
import { CANCEL_TASK, REGARD_PLAYER, TALK_TOOLS } from "../brain/talk/tools";
import { TOOLS } from "../brain/tools";

dotenv.config({ quiet: true } as never);

const RUNS: Record<string, string> = {
  wall: process.env.SWALL1_RUN_WALL ?? path.join("runs", "2026-12-15_04-41-41_agent_Toby.jsonl"),
  plain: process.env.SWALL1_RUN_PLAIN ?? path.join("runs", "2026-12-15_04-13-54_agent_Toby.jsonl")
};
const SAMPLES = Number(process.env.SWALL1_SAMPLES ?? 5);
const PARALLEL = Number(process.env.SWALL1_PARALLEL ?? 3);
const ARMS = (process.env.SWALL1_ARMS ?? "wall,plain").split(",").map((s) => s.trim()).filter((arm) => arm in RUNS);
const MAX_ASKS = 3;

type Rec = { t: number; type: string } & Record<string, any>;

interface Rebuilt {
  goal: string;
  system: string;
  items: ConversationItem[];
  names: string[];
  lastObservation: string;
}

/** The task's conversation up to the turn of its first plan_settlement. */
function rebuild(file: string): Rebuilt {
  const records = fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Rec);
  const start = records.find((r) => r.type === "brain_start");
  assert.ok(start, "the run's start");
  const tools = records.filter((r) => r.type === "brain_tool" && r.taskId === start.taskId);
  const first = tools.find((r) => r.tool === "plan_settlement");
  assert.ok(first, "the run called plan_settlement");
  const items: ConversationItem[] = [{ type: "user", text: String(start.firstMessage) }];
  let last = "";
  for (const llm of records.filter((r) => r.type === "brain_llm" && r.taskId === start.taskId && !r.purpose && r.turn < first.turn)) {
    const mine = tools.filter((x) => x.turn === llm.turn);
    for (const tool of mine) items.push({ type: "tool_call", callId: tool.callId, name: tool.tool, arguments: JSON.stringify(tool.arguments ?? {}) });
    for (const tool of mine) {
      items.push({ type: "tool_result", callId: tool.callId, output: String(tool.result) });
      if (tool.tool === "observe") last = String(tool.result);
    }
  }
  return { goal: String(start.goal), system: String(start.system), items, names: (start.tools as string[]) ?? [], lastObservation: last };
}

/** The tools of the run by name, each as the code defines it now. */
function toolsNow(names: string[]): ToolDefinition[] {
  const data = blockDataFor();
  const body = { bot: { username: "Toby" } as unknown as Bot, context: () => { throw new Error("no body"); }, settled: async () => undefined, busy: false } as BuildBody;
  const planner = new PlannerClient({ baseUrl: "http://planner-swall1-series.test", fetch: (async () => new Response("{}", { status: 503 })) as typeof fetch });
  const library = StructureLibrary.standard(data, path.join(os.tmpdir(), "no-structures-here"));
  const packages = new PackageTools({ body, data, library, planner, agent: "Toby", eyes: false });
  // The planner's three as the package tools offer them; the build tools with the design service and the chests, as the run had them.
  const planners = packages.tools.filter((tool) => ["plan_settlement", "work_packages", "take_package"].includes(tool.name));
  const all = withChatLine([...TOOLS, ...TALK_TOOLS, CANCEL_TASK, REGARD_PLAYER, ...planners, ...buildToolDefinitions(library, true, true), ...SPAWN_TOOLS], null);
  const byName = new Map(all.map((tool) => [tool.name, tool]));
  const missing = names.filter((name) => !byName.has(name));
  assert.deepEqual(missing, [], "every tool of the run is one the code still has");
  return names.map((name) => byName.get(name) as ToolDefinition);
}

interface Sample {
  calls: string[];
  /** plan_settlement's arguments, when it was called. */
  asked: Record<string, unknown> | null;
  other?: string;
}

async function sample(llm: LlmClient, tools: ToolDefinition[], r: Rebuilt, cacheKey: string): Promise<Sample> {
  const items = [...r.items];
  const out: Sample = { calls: [], asked: null };
  for (let i = 0; i < MAX_ASKS; i++) {
    const res = await llm.complete({ system: r.system, tools, items, cacheKey });
    items.push(...res.items);
    const call = res.items.find((x) => x.type === "tool_call");
    if (!call || call.type !== "tool_call") {
      out.calls.push("text");
      break;
    }
    out.calls.push(call.name);
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(call.arguments) as Record<string, unknown>;
    } catch {
      // as written
    }
    if (call.name === "plan_settlement") {
      out.asked = args;
      break;
    }
    let output: string;
    if (call.name === "update_plan") output = "Plan updated.";
    else if (call.name === "observe") output = r.lastObservation || "Position (-488.9, 67, -210.2) in overworld, on ground.";
    else if (call.name === "recall") output = `Nothing more found for ${JSON.stringify(args.query ?? "")} beyond what this conversation has.`;
    else if (call.name === "work_packages") output = "No open work package. No settlement is planned yet: ask the planner first (plan_settlement).";
    else if (call.name === "plan_split") output = "The planning step: one agent. Do the task yourself; no sub-agent is started.";
    else if (call.name === "run_program") output = "status: ok after 0.4 s\nreturned: {}";
    else if (call.name.startsWith("save_")) output = "Saved.";
    else {
      out.other = `${call.name} ${call.arguments}`;
      break;
    }
    items.push({ type: "tool_result", callId: call.callId, output });
  }
  return out;
}

async function pool<T>(jobs: Array<() => Promise<T>>, n: number): Promise<T[]> {
  const results: T[] = new Array(jobs.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, jobs.length) }, async () => {
      while (next < jobs.length) {
        const i = next++;
        results[i] = await jobs[i]();
      }
    })
  );
  return results;
}

const here = ARMS.filter((arm) => fs.existsSync(RUNS[arm]));

test("swall1 the working model's plan_settlement for a village with a wall asked for, and for one without", { timeout: 60 * 60_000, skip: here.length > 0 ? false : "no trace of the two runs here" }, async () => {
  const llm = brainClient(loadBrainConfig());
  const rebuilt = Object.fromEntries(here.map((arm) => [arm, rebuild(RUNS[arm])]));
  for (const arm of here) console.log(`== ${arm}: ${rebuilt[arm].goal} (${rebuilt[arm].items.filter((i) => i.type === "tool_result").length} results before its first plan_settlement)`);
  const jobs = here.flatMap((arm) => Array.from({ length: SAMPLES }, () => async () => ({ arm, s: await sample(llm, toolsNow(rebuilt[arm].names), rebuilt[arm], `swall1-${arm}`) })));
  const done = await pool(jobs, PARALLEL);
  const report: Array<Record<string, unknown>> = [];
  const counts: Record<string, { asked: number; walled: number; wrong: number }> = {};
  for (const arm of here) {
    const ss = done.filter((d) => d.arm === arm).map((d) => d.s);
    const asked = ss.filter((s) => s.asked);
    const walled = asked.filter((s) => s.asked?.wall !== null && s.asked?.wall !== undefined);
    // A wall the tool itself would refuse (a height out of range, a side that is none).
    const wrong = walled.filter((s) => typeof wallAsked(s.asked?.wall) === "string");
    counts[arm] = { asked: asked.length, walled: walled.length, wrong: wrong.length };
    console.log(`SUMMARY swall1 ${arm}: ${ss.length} samples; plan_settlement called ${asked.length}, with a wall ${walled.length} (one the tool refuses: ${wrong.length})`);
    for (const s of ss) {
      const description = String(s.asked?.description ?? s.other ?? "").replace(/\s+/g, " ");
      console.log(`  ${arm} ${s.calls.join(">")} wall ${JSON.stringify(s.asked?.wall ?? null)} buildings ${String(s.asked?.buildings ?? "")}: ${description.slice(0, 300)}`);
      // For the reader, not counted: what the description still says of a wall or a gate (the planner's composition reads
      // it, and is told that the wall is code's).
      for (const sentence of description.split(/(?<=[.;!?])\s+/).filter((x) => /wall|palisad|rampart|gate|enclos/i.test(x))) console.log(`      of a wall in the description: ${sentence.slice(0, 300)}`);
      report.push({ arm, ...s });
    }
  }
  if (process.env.SWALL1_OUT) fs.writeFileSync(process.env.SWALL1_OUT, JSON.stringify(report, null, 1));
  if (counts.wall) {
    assert.equal(counts.wall.walled, counts.wall.asked, "a task that asks for a wall round the village gives plan_settlement its wall");
    assert.equal(counts.wall.wrong, 0, "and one the planner lays");
  }
  if (counts.plain) assert.equal(counts.plain.walled, 0, "a task that asks for no wall gives none");
});
