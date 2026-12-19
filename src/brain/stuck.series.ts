/**
 * The stuck check's model-facing texts asked of the real model on real cases (rounds stuck1 and stuck2;
 * src/brain/stuck.ts, stuckAdvice.ts; docs/phases/stuck2.md). No server; it costs a little money (47 calls by default,
 * about 1.4 M input tokens in all: a call of part B 25,000 to 80,000, little of it cached; a second look about 2,500).
 * Run it by hand when STUCK_SYSTEM, adviceNote, the rules or the working model changes:
 *   npx tsx src/brain/stuck.series.ts
 *   STUCK_PART=A npx tsx src/brain/stuck.series.ts        (the second look only; B the note only)
 *   STUCK_DRY=1 npx tsx src/brain/stuck.series.ts         (no model: the cases, the asks and the conversations' sizes)
 *   STUCK_ONLY=vb-clara1-04-clara-r3 npx tsx src/brain/stuck.series.ts   (only the cases of these runs)
 * (a shell's own OPENAI_API_KEY wins over .env's: unset it with `env -u OPENAI_API_KEY` when it is not the project's).
 * STUCK_OUT=<file> appends every ask and answer as JSON. SERIES_HIDE_NAMES=<names> (comma-separated): players' names put as
 * "Ada" before anything goes to the model.
 *
 * The cases are whole runs in the cloud (runs/cloud/benny1, runs/cloud/clara1: eval runs with no owner), where
 * src/brain/stuckReplay.ts finds a second look. It reads them as the replay does: the calls from the `brain_tool`
 * records, the bot's place and inventory from the results' "Position (...)" and "Inventory (...)" lines.
 *
 * Part A, the second look: at seven findings the ask is built as Brain.secondLook builds it (the goal of brain_start;
 * the step from the latest "Plan: next: step ..." line; the situation the "Now:" part of the latest program result;
 * canAsk false) and askStuckAdvice runs twice. Printed: the verdict, why, the advice, the note the working model would
 * read, any mc function named that does not exist, and what the run did in its next calls.
 *
 * Part B, the note: at four early findings and one later one the working model's conversation is rebuilt as it stood
 * after the call whose result carries the note (brain_start's system prompt and first message, or the last
 * compaction's message, then every answer's text and calls with their results). One second look is asked, and the
 * model is asked for its next answer in two arms, three times each (the later one twice): "trace" (the conversation as
 * it was) and "advice" (the same with "\n\n" + adviceNote(...) at the end of that result, as Brain.loop appends it).
 * The tools are today's TOOLS and TALK_TOOLS with the chat line in the voice of a profile (the runs had personality on
 * and no owner's words); their names are checked against brain_start's. Reasoning items are not in a trace: the
 * rebuilt conversation has the answers' texts and calls without them.
 *
 * As run on 2026-12-09 (commit 545b7d70 has the file of that run): stuck1's rules, part A with the second look moved
 * to the third failure at five of its six places, part B with stuck1's own paragraph ("Noticed by code: ...") in the
 * second arm. Its outcome took that paragraph out (stuck2). Part B as it stands here was run the same day (33 calls):
 * 8 of 14 answers with the note begin with what the advice names, none repeats the failing action (2 of 14 without),
 * and one calls `mc.drop`, which does not exist, after an advice to drop items (docs/phases/stuck2.md).
 */
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { MC_NAMES } from "../body/program";
import { loadBrainConfig } from "./config";
import { brainClient } from "./llm/clients";
import type { ConversationItem, LlmClient, LlmResponse, ToolDefinition } from "./llm/types";
import { NO_TOOL_REMINDER } from "./prompt";
import { STUCK_RULES, StuckWatch, actionOf, failureOf, type StuckFinding, type StuckState } from "./stuck";
import { adviceNote, askStuckAdvice, stuckMessage, type StuckAsk } from "./stuckAdvice";
import { withChatLine } from "./talk/chatLine";
import { TALK_TOOLS } from "./talk/tools";
import { TOOLS } from "./tools";

dotenv.config({ quiet: true } as never);

const ROOT = path.join(__dirname, "..", "..", "runs", "cloud");

interface Rec {
  type: string;
  turn?: number;
  t?: number;
  purpose?: string;
  text?: string;
  calls?: Array<{ name: string; callId: string }>;
  tool?: string;
  callId?: string;
  arguments?: unknown;
  result?: string;
  system?: string;
  firstMessage?: string;
  goal?: string;
  tools?: string[];
}

/** The owner's player name never goes to the API (none is expected in these eval traces): the names in SERIES_HIDE_NAMES become "Ada". */
function clean(text: string): string {
  return hiddenNames().reduce((out, name) => out.split(name).join("Ada"), text);
}

/** pub1: the names to hide, from SERIES_HIDE_NAMES (.env or the shell, comma-separated); none is written in the code. */
function hiddenNames(): string[] {
  return (process.env.SERIES_HIDE_NAMES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

function load(vm: string): Rec[] {
  const batch = vm.split("-")[1];
  const file = path.join(ROOT, batch, vm, "run-01.jsonl");
  const keep = new Set(["brain_start", "brain_llm", "brain_tool", "brain_compaction", "brain_heard", "brain_news"]);
  const out: Rec[] = [];
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const r = JSON.parse(line) as Rec;
    if (keep.has(r.type)) out.push(r);
  }
  return out;
}

const POSITION = /Position \((-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\) in (\w+)/;
const INVENTORY = /^Inventory \([^)]*\): (.*)$/m;

interface Found {
  finding: StuckFinding;
  /** Index of the brain_tool record whose result carries it. */
  index: number;
  turn: number;
  callId: string;
}

/** The watch over a trace's calls, as stuckReplay.ts reads them (the action in the loop's length). */
function findingsOf(records: readonly Rec[], rules: typeof STUCK_RULES): Found[] {
  let watch = new StuckWatch(rules);
  let state: StuckState = { inventory: "", dimension: "overworld", position: { x: 0, y: 0, z: 0 } };
  const out: Found[] = [];
  records.forEach((r, index) => {
    if (r.type === "brain_start") watch = new StuckWatch(rules);
    if (r.type !== "brain_tool" || typeof r.tool !== "string" || typeof r.result !== "string") return;
    const at = POSITION.exec(r.result);
    const carried = INVENTORY.exec(r.result);
    if (at) state = { ...state, position: { x: Number(at[1]), y: Number(at[2]), z: Number(at[3]) }, dimension: at[4] };
    if (carried) state = { ...state, inventory: carried[1] };
    const failure = failureOf(r.tool, r.result);
    if (failure === "skip") return;
    const finding = watch.note({ tool: r.tool, action: clean(actionOf(r.tool, r.arguments)), kind: failure ? failure.kind : null, words: failure ? clean(failure.words) : (r.result.split("\n", 1)[0] ?? "").slice(0, 200), state });
    if (finding) out.push({ finding, index, turn: r.turn ?? -1, callId: r.callId ?? "" });
  });
  return out;
}

const PLAN_NEXT = /^Plan: next: step \d+ "(.*?)"(?: \(check: (.*)\))?\.$/m;
const IN_PROGRESS = /^\d+\. \[in progress\] (.*?)(?: \(check: (.*)\))?$/m;

/** The plan's current step as Brain.secondLook words it, from the latest result that names one. */
function stepAt(records: readonly Rec[], index: number): string | null {
  for (let i = index; i >= 0; i--) {
    const r = records[i];
    if (r.type === "brain_start") return null;
    if (r.type !== "brain_tool" || typeof r.result !== "string") continue;
    const m = PLAN_NEXT.exec(r.result) ?? (r.tool === "update_plan" ? IN_PROGRESS.exec(r.result) : null);
    if (m) return clean(`${m[1]}${m[2] ? ` (its check now: ${m[2]})` : ""}`);
  }
  return null;
}

/** The "Now:" part of the latest program result: the observation as Brain.situation renders it. */
function situationAt(records: readonly Rec[], index: number): string {
  for (let i = index; i >= 0; i--) {
    const r = records[i];
    if (r.type !== "brain_tool" || typeof r.result !== "string") continue;
    const at = r.result.indexOf("\nNow:\n");
    if (at >= 0) return clean(r.result.slice(at + "\nNow:\n".length).trim());
  }
  return "(no observation in the trace)";
}

function oneLine(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length <= max ? t : `${t.slice(0, max - 1)}…`;
}

/** A call in short: a program's code, a plan's titles, other arguments. */
function callShort(name: string, args: unknown, max = 260): string {
  const a = (typeof args === "object" && args !== null ? args : {}) as Record<string, unknown>;
  if (name === "run_program" && typeof a.code === "string") return `run_program: ${oneLine(a.code, max)}`;
  if (name === "update_plan" && Array.isArray(a.steps)) return `update_plan: ${(a.steps as Array<Record<string, unknown>>).map((s) => `[${s.status}] ${s.title}`).join(" | ").slice(0, max)}`;
  const { chat: _chat, ...rest } = a;
  return `${name}: ${oneLine(JSON.stringify(rest), max)}`;
}

/** A result's first lines that matter: the status and the error. */
function resultShort(result: string): string {
  const status = result.split("\n", 1)[0] ?? "";
  const error = /^error: (.*)$/m.exec(result)?.[1];
  const returned = /^returned: (.*)$/m.exec(result)?.[1];
  return oneLine(`${status}${error ? ` | ${error}` : ""}${returned ? ` | returned ${returned}` : ""}`, 220);
}

/** What the run did after the record at `index`: its next calls. */
function nextCalls(records: readonly Rec[], index: number, n: number): string[] {
  return records
    .slice(index + 1)
    .filter((r) => r.type === "brain_tool")
    .slice(0, n)
    .map((r) => `turn ${r.turn} ${callShort(r.tool ?? "?", r.arguments, 200)}  -> ${resultShort(r.result ?? "")}`);
}

const MC = new Set<string>(MC_NAMES as readonly string[]);
/** mc functions a text names that the library does not have. */
function unknownMc(text: string): string[] {
  return [...new Set([...text.matchAll(/\bmc\.(\w+)/g)].map((m) => m[1]).filter((name) => !MC.has(name)))];
}

const usage = { calls: 0, failed: 0, input: 0, cached: 0, output: 0 };
function count(u: { inputTokens: number; cachedInputTokens: number; outputTokens: number } | undefined): void {
  if (!u) return;
  usage.input += u.inputTokens;
  usage.cached += u.cachedInputTokens;
  usage.output += u.outputTokens;
}

function out(record: unknown): void {
  if (process.env.STUCK_OUT) fs.appendFileSync(process.env.STUCK_OUT, `${JSON.stringify(record)}\n`);
}

// ---- Part A: the second look -------------------------------------------------------------------------------------

interface CaseA {
  vm: string;
  turn: number;
}

const CASES_A: readonly CaseA[] = [
  { vm: "vb-benny1-09-benny-r2", turn: 25 },
  { vm: "vb-benny1-18-benny-r2", turn: 183 },
  { vm: "vb-benny1-24-benny-r2", turn: 107 },
  { vm: "vb-clara1-04-clara-r3", turn: 88 },
  { vm: "vb-clara1-13-clara", turn: 80 },
  { vm: "vb-benny1-13-benny-r3", turn: 94 },
  // stuck3: the second place where the second look advised dropping items (benny1-24 is the first).
  { vm: "vb-benny1-22-benny", turn: 33 }
];

async function partA(llm: LlmClient | null): Promise<void> {
  console.log("\n==== Part A: the second look ====");
  const only = process.env.STUCK_ONLY;
  for (const c of CASES_A) {
    if (only && !only.split(",").includes(c.vm)) continue;
    const records = load(c.vm);
    const found = findingsOf(records, STUCK_RULES).find((f) => f.turn === c.turn);
    if (!found) {
      console.log(`\n-- ${c.vm} turn ${c.turn}: NO finding at this turn`);
      continue;
    }
    const start = records.slice(0, found.index + 1).filter((r) => r.type === "brain_start").pop();
    const ask: StuckAsk = { goal: clean(start?.goal ?? ""), step: stepAt(records, found.index), finding: found.finding, situation: situationAt(records, found.index), canAsk: false };
    console.log(`\n-- ${c.vm} turn ${c.turn}: ${found.finding.kind}, ${found.finding.count} of ${found.finding.of}`);
    console.log(`   step: ${ask.step ?? "none"}`);
    console.log(`   last failure: ${found.finding.same[found.finding.same.length - 1].words}`);
    console.log(`   message: ${stuckMessage(ask).length} chars`);
    if (process.env.STUCK_DRY) console.log(stuckMessage(ask).split("\n").slice(0, 3 + found.finding.rounds.length * 2 + 1).map((l) => `   | ${l.slice(0, 240)}`).join("\n"));
    console.log("   the run's next calls:");
    for (const line of nextCalls(records, found.index, 8)) console.log(`     ${line}`);
    if (!llm) continue;
    const answers = await Promise.all([0, 1].map(() => askStuckAdvice(llm, ask, AbortSignal.timeout(120_000))));
    answers.forEach((a, i) => {
      usage.calls += 1;
      count(a.usage);
      out({ part: "A", vm: c.vm, turn: c.turn, i, message: stuckMessage(ask), outcome: a });
      if (!a.advice) {
        usage.failed += 1;
        console.log(`   #${i} NO ADVICE (${a.ms} ms): ${a.error}`);
        return;
      }
      const missing = unknownMc(`${a.advice.why} ${a.advice.advice}`);
      console.log(`   #${i} ${a.advice.verdict} (${a.ms} ms, ${a.usage?.inputTokens ?? "?"} in / ${a.usage?.outputTokens ?? "?"} out)`);
      console.log(`      why: ${a.advice.why}`);
      console.log(`      advice: ${a.advice.advice}`);
      if (missing.length > 0) console.log(`      NAMES mc functions that do not exist: ${missing.join(", ")}`);
      // stuck3: a program cannot drop an item.
      if (/\bdrop(s|ped|ping)?\b/i.test(`${a.advice.why} ${a.advice.advice}`)) console.log("      SAYS to drop something");
      const note = adviceNote(found.finding, a.advice);
      console.log(`      note: ${note === null ? "(none: go on)" : oneLine(note, 600)}`);
    });
  }
}

// ---- Part B: the note ---------------------------------------------------------------------------------------------

interface CaseB {
  vm: string;
  turn: number;
  /** Answers per arm (default STUCK_N, 3). */
  n?: number;
}

const CASES_B: readonly CaseB[] = [
  { vm: "vb-benny1-03-benny", turn: 25 },
  { vm: "vb-benny1-09-benny-r2", turn: 25 },
  { vm: "vb-clara1-24-clara-r2", turn: 12 },
  { vm: "vb-benny1-22-benny", turn: 33 },
  // A later one, after a compaction, where the run went on failing the same way after the finding's turn (turns 91 to 96).
  { vm: "vb-clara1-04-clara-r3", turn: 88, n: 2 }
];

/**
 * The conversation as it stood after the answer of `turn` and its results, the note (when given) at the end of the
 * result of `noteCall`: brain_start's first message, or the message of the last compaction before `turn` (as
 * endReplay.ts conversationAt begins), then in trace order what was heard, each answer's text and calls, and the
 * results. Refused when an answer of another purpose lies between.
 */
function conversationAfter(records: readonly Rec[], startIndex: number, turn: number, noteCall: string, note: string | null): ConversationItem[] {
  const start = records[startIndex];
  let from = startIndex;
  for (let i = startIndex + 1; i < records.length; i++) {
    const r = records[i];
    if (r.type === "brain_start" || (r.type === "brain_llm" && (r.turn ?? 0) > turn)) break;
    if (r.type === "brain_compaction" && (r.turn ?? 0) < turn) from = i;
  }
  const items: ConversationItem[] = [{ type: "user", text: clean(from === startIndex ? (start.firstMessage ?? "") : (records[from] as { message?: string }).message ?? "") }];
  const toolOf = new Map<string, Rec>();
  for (const r of records.slice(startIndex)) if (r.type === "brain_tool" && r.callId) toolOf.set(r.callId, r);
  for (const r of records.slice(from + 1)) {
    if (r.type === "brain_start") break;
    if (r.type === "brain_llm" && (r.turn ?? 0) > turn) break;
    if (r.type === "brain_compaction") throw new Error(`a compaction at turn ${r.turn} at turn ${turn}`);
    if (r.type === "brain_heard" || r.type === "brain_news") items.push({ type: "user", text: clean(r.text ?? "") });
    if (r.type === "brain_llm") {
      if (r.purpose) throw new Error(`turn ${r.turn}: an answer of purpose ${r.purpose}`);
      if (r.text) items.push({ type: "assistant_text", text: clean(r.text) });
      for (const c of r.calls ?? []) {
        const tool = toolOf.get(c.callId);
        if (!tool) throw new Error(`turn ${r.turn}: no result for ${c.name} ${c.callId}`);
        items.push({ type: "tool_call", callId: c.callId, name: c.name, arguments: clean(JSON.stringify(tool.arguments)) });
      }
      // The loop's reminder after an answer without a call (its other words, a held give-up, are not in these turns).
      if ((r.calls ?? []).length === 0) items.push({ type: "user", text: NO_TOOL_REMINDER });
    }
    if (r.type === "brain_tool") {
      const output = clean(r.result ?? "");
      items.push({ type: "tool_result", callId: r.callId ?? "", output: note !== null && r.callId === noteCall ? `${output}\n\n${note}` : output });
    }
  }
  return items;
}

/** An answer in short: its text, then each call. */
function answerShort(items: readonly ConversationItem[]): string {
  const parts: string[] = [];
  for (const item of items) {
    if (item.type === "assistant_text" && item.text.trim()) parts.push(`text: ${oneLine(item.text, 160)}`);
    if (item.type !== "tool_call") continue;
    let args: unknown = {};
    try {
      args = JSON.parse(item.arguments);
    } catch {
      args = item.arguments;
    }
    parts.push(callShort(item.name, args, 300));
  }
  return parts.join(" || ") || "(nothing)";
}

function toolsFor(names: readonly string[]): ToolDefinition[] {
  const tools = withChatLine([...TOOLS, ...TALK_TOOLS], null, true);
  const have = tools.map((t) => t.name);
  if (have.join(",") !== names.join(",")) console.log(`   TOOLS DIFFER: trace ${names.join(",")}; here ${have.join(",")}`);
  return tools;
}

async function partB(llm: LlmClient | null): Promise<void> {
  console.log("\n==== Part B: the note ====");
  const only = process.env.STUCK_ONLY;
  for (const c of CASES_B) {
    if (only && !only.split(",").includes(c.vm)) continue;
    const n = c.n ?? Number(process.env.STUCK_N ?? 3);
    const records = load(c.vm);
    const found = findingsOf(records, STUCK_RULES).find((f) => f.turn === c.turn);
    if (!found) {
      console.log(`\n-- ${c.vm} turn ${c.turn}: NO finding at this turn`);
      continue;
    }
    const startIndex = records.slice(0, found.index + 1).map((r) => r.type).lastIndexOf("brain_start");
    const start = records[startIndex];
    // The note: one second look's advice as the working model would read it (dry: a line in its place, for the sizes).
    let note: string | null = "A second look, asked for by code (dry run: no advice was asked).";
    if (llm) {
      const ask: StuckAsk = { goal: clean(start.goal ?? ""), step: stepAt(records, found.index), finding: found.finding, situation: situationAt(records, found.index), canAsk: false };
      const looked = await askStuckAdvice(llm, ask, AbortSignal.timeout(120_000));
      usage.calls += 1;
      count(looked.usage);
      out({ part: "B", vm: c.vm, turn: c.turn, arm: "second look", message: stuckMessage(ask), outcome: looked });
      note = looked.advice ? adviceNote(found.finding, looked.advice) : null;
      if (note === null) {
        if (!looked.advice) usage.failed += 1;
        console.log(`\n-- ${c.vm} turn ${c.turn}: NO NOTE: ${looked.advice ? `the second look said ${looked.advice.verdict} (${looked.advice.why})` : looked.error}`);
        continue;
      }
    }
    let trace: ConversationItem[];
    let advised: ConversationItem[];
    try {
      trace = conversationAfter(records, startIndex, c.turn, found.callId, null);
      advised = conversationAfter(records, startIndex, c.turn, found.callId, note);
    } catch (error) {
      console.log(`\n-- ${c.vm} turn ${c.turn}: NOT REBUILT: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
    const notedCall = records[found.index];
    const later = records.slice(found.index + 1).filter((r) => r.type === "brain_tool" && r.turn === c.turn).length;
    console.log(`\n-- ${c.vm} turn ${c.turn}: ${found.finding.kind}; ${trace.length} items, ${JSON.stringify(trace).length} chars${later > 0 ? `; ${later} call(s) of the same answer after the one with the note` : ""}`);
    console.log(`   the call: ${callShort(notedCall.tool ?? "?", notedCall.arguments)}  -> ${resultShort(notedCall.result ?? "")}`);
    console.log(`   the note: ${note}`);
    console.log("   what the run did next:");
    for (const line of nextCalls(records, found.index, 6)) console.log(`     ${line}`);
    const tools = toolsFor(start.tools ?? []);
    if (!llm) continue;
    const jobs = (["trace", "advice"] as const).flatMap((arm) => Array.from({ length: n }, (_, i) => ({ arm, i })));
    const results = await Promise.all(
      jobs.map(async (job) => {
        try {
          const response: LlmResponse = await llm.complete({ system: clean(start.system ?? ""), tools, items: job.arm === "trace" ? trace : advised, cacheKey: `stuck-${c.vm}-${c.turn}`, signal: AbortSignal.timeout(180_000) });
          return { ...job, response };
        } catch (error) {
          return { ...job, error: (error instanceof Error ? error.message : String(error)).slice(0, 400) };
        }
      })
    );
    for (const r of results) {
      usage.calls += 1;
      if ("error" in r) {
        usage.failed += 1;
        console.log(`   ${r.arm} #${r.i} FAILED: ${r.error}`);
        out({ part: "B", vm: c.vm, turn: c.turn, arm: r.arm, i: r.i, error: r.error });
        continue;
      }
      count(r.response.usage);
      out({ part: "B", vm: c.vm, turn: c.turn, arm: r.arm, i: r.i, usage: r.response.usage, items: r.response.items.filter((x) => x.type !== "opaque").map((x) => ({ ...x, raw: undefined })) });
      console.log(`   ${r.arm} #${r.i} (${r.response.usage.inputTokens} in, ${r.response.usage.cachedInputTokens} cached, ${r.response.usage.outputTokens} out): ${answerShort(r.response.items)}`);
    }
  }
}

async function main(): Promise<void> {
  const dry = !!process.env.STUCK_DRY;
  const config = loadBrainConfig();
  const llm = dry ? null : brainClient(config);
  console.log(`stuck series: model ${config.model} (${config.provider}), reasoning effort ${config.reasoningEffort ?? "model default"}${dry ? ", DRY (no model)" : ""}`);
  const part = (process.env.STUCK_PART ?? "AB").toUpperCase();
  if (part.includes("A")) await partA(llm);
  if (part.includes("B")) await partB(llm);
  console.log(`\nstuck series: ${usage.calls} model calls (${usage.failed} without an answer), ${usage.input} input tokens (${usage.cached} cached), ${usage.output} output tokens`);
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
}
