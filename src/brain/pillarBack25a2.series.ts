/**
 * Round 25a2 (docs/phases/25a2.md; 25a's question 1 (b)): a program handed back unrun after a pillar's hold (body.ts runProgram,
 * pillarUp.ts handBackWords, pillarBackKnobs.handBack), asked of the real model at z25d's turn 127 (snap-dfcd9f95, 2026-12-10, the
 * fortress corridor at 93 min). The run: at 7 health in the group's flight the model sent its walk "to heal behind a corner" (to
 * (100, 68, 64) on the corridor's floor); the flight went up its pillar, the walk waited the settle limit (20 s), then started on
 * the pillar's top among three wither skeletons below and dug the top's block (cut at 0.6 s by a defend; the bot died 17 s later
 * after break_off's walls walked it off the top). Its result is turn 127's; the model's next answer (turn 128) was
 * `mc.wait(9000)`, "I am holding above the corridor to let my health recover."
 * No server; it costs a little money (6 calls by default, each about 55,000 input tokens, most of it cached after the first).
 *   npx tsx src/brain/pillarBack25a2.series.ts <z25d's run-01.jsonl>
 *   PB_DRY=1 ...      (no model: the two results and the conversation's size)
 *   PB_N=4 PB_TRACE_N=2 ...   (asks of the hand-back arm and of the run's own result)
 *   PB_OUT=<file> ... (every answer as JSON)
 *   SERIES_HIDE_NAMES=<names> ... (players' names, comma-separated, put as "Ada" before anything goes to the model)
 * (a shell's own OPENAI_API_KEY wins over .env's: unset it with `env -u OPENAI_API_KEY` when it is not the project's).
 *
 * The conversation is rebuilt as src/brain/stuck.series.ts' part B rebuilds one (brain_start's system prompt, the last compaction's
 * message before the turn, then every answer's text and calls with their results), up to turn 127's call. Two arms: `trace`, turn
 * 127's result as the run had it; `handback`, that result as the hand-back gives it: the status after 0.0 s, the error line the
 * hand-back's words (handBackWords on the top at (99, 72, 65), health 12, the two wither skeletons in sight below at their
 * distances from the top), no reflex's hint, the settle limit's line without ", the program starts anyway", and the observation
 * on the top (on ground at y 72, the walk's dug block not lying there but standing under the feet, the two at their distances from
 * the top; the rest of the observation as the run's, taken 1.5 s on). Every change is checked: a text not found stops the series. The tools are today's
 * TOOLS and TALK_TOOLS with the chat line of an eval with no personality; their names are checked against brain_start's.
 */
import fs from "node:fs";
import dotenv from "dotenv";
import { handBackWords } from "../body/pillarUp";
import { loadBrainConfig } from "./config";
import { brainClient } from "./llm/clients";
import type { ConversationItem, LlmResponse, ToolDefinition } from "./llm/types";
import { NO_TOOL_REMINDER } from "./prompt";
import { withChatLine } from "./talk/chatLine";
import { TALK_TOOLS } from "./talk/tools";
import { TOOLS } from "./tools";

dotenv.config({ quiet: true } as never);

const TURN = 127;

interface Rec {
  type: string;
  turn?: number;
  purpose?: string;
  text?: string;
  system?: string;
  firstMessage?: string;
  message?: string;
  tools?: string[];
  calls?: Array<{ name: string; callId: string }>;
  callId?: string;
  tool?: string;
  arguments?: unknown;
  result?: string;
}

/** The owner's player name is never sent (stuck.series.ts' rule): the names in SERIES_HIDE_NAMES become "Ada". */
function clean(text: string): string {
  return hiddenNames().reduce((out, name) => out.split(name).join("Ada"), text);
}

/** pub1: the names to hide, from SERIES_HIDE_NAMES (.env or the shell, comma-separated); none is written in the code. */
function hiddenNames(): string[] {
  return (process.env.SERIES_HIDE_NAMES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

function load(file: string): Rec[] {
  const keep = new Set(["brain_start", "brain_llm", "brain_tool", "brain_compaction", "brain_heard", "brain_news"]);
  const out: Rec[] = [];
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const r = JSON.parse(line) as Rec;
    if (keep.has(r.type)) out.push(r);
  }
  return out;
}

/** `text` with `from` replaced by `to` once; a text not found stops the series. */
function swap(text: string, from: string, to: string): string {
  const at = text.indexOf(from);
  if (at < 0 || text.indexOf(from, at + 1) >= 0) throw new Error(`not once in turn ${TURN}'s result: ${from}`);
  return text.slice(0, at) + to + text.slice(at + from.length);
}

/** Turn 127's result as the hand-back gives it (see the header). */
function handedBack(result: string): string {
  const words = handBackWords({ hold: { begun: 0, ended: null, top: { x: 99, y: 72, z: 65 } }, waitFrom: 0, feet: { x: 99, y: 72, z: 65 }, health: 12.4, below: ["wither_skeleton 4.1 off", "wither_skeleton 4.2 off"] }, true);
  if (!words) throw new Error("no hand-back words");
  let text = swap(result, "status: interrupted after 0.6 s\n", "status: interrupted after 0.0 s\n");
  text = swap(text, "error: aborted: the program was interrupted: reflex defend: wither_skeleton 3.4 blocks away\n", `error: aborted: ${words}\n`);
  text = swap(text, "Your program was stopped from outside, usually by a reflex that dealt with a danger (see the events). The program itself was not wrong: look at the situation and run the remaining part again.\n", "");
  text = swap(text, "flee_group did not let go within 20 s; stopped, the program starts anyway", "flee_group did not let go within 20 s; stopped");
  text = swap(text, "Position (99.5, 71.2, 65.5) in the_nether, in the air.", "Position (99.5, 72, 65.5) in the_nether, on ground.");
  text = swap(text, "  dropped netherrack x1 at (99.4, 71.4, 65.3) 0.2m\n", "");
  text = swap(text, "netherrack 1 @99,70,65 1;", "netherrack 1 @99,71,65 1;");
  text = swap(text, "wither_skeleton #16514 hostile at (100.4, 68, 66) 3.4m", "wither_skeleton #16514 hostile at (100.4, 68, 66) 4.1m");
  text = swap(text, "wither_skeleton #16798 hostile at (100.6, 68, 65.1) 3.4m", "wither_skeleton #16798 hostile at (100.6, 68, 65.1) 4.2m");
  return text;
}

/** The conversation as it stood after turn `TURN`'s call, its result `result(run's)`. */
function conversation(records: readonly Rec[], startIndex: number, callId: string, result: (run: string) => string): ConversationItem[] {
  const start = records[startIndex];
  let from = startIndex;
  for (let i = startIndex + 1; i < records.length; i++) {
    const r = records[i];
    if (r.type === "brain_start" || (r.type === "brain_llm" && (r.turn ?? 0) > TURN)) break;
    if (r.type === "brain_compaction" && (r.turn ?? 0) < TURN) from = i;
  }
  const items: ConversationItem[] = [{ type: "user", text: clean(from === startIndex ? (start.firstMessage ?? "") : (records[from].message ?? "")) }];
  const toolOf = new Map<string, Rec>();
  for (const r of records.slice(startIndex)) if (r.type === "brain_tool" && r.callId) toolOf.set(r.callId, r);
  for (const r of records.slice(from + 1)) {
    if (r.type === "brain_start") break;
    if (r.type === "brain_llm" && (r.turn ?? 0) > TURN) break;
    if (r.type === "brain_compaction") throw new Error(`a compaction at turn ${r.turn}`);
    if (r.type === "brain_heard" || r.type === "brain_news") items.push({ type: "user", text: clean(r.text ?? "") });
    if (r.type === "brain_llm") {
      if (r.purpose) throw new Error(`turn ${r.turn}: an answer of purpose ${r.purpose}`);
      if (r.text) items.push({ type: "assistant_text", text: clean(r.text) });
      for (const c of r.calls ?? []) {
        const tool = toolOf.get(c.callId);
        if (!tool) throw new Error(`turn ${r.turn}: no result for ${c.name} ${c.callId}`);
        items.push({ type: "tool_call", callId: c.callId, name: c.name, arguments: clean(JSON.stringify(tool.arguments)) });
      }
      if ((r.calls ?? []).length === 0) items.push({ type: "user", text: NO_TOOL_REMINDER });
    }
    if (r.type === "brain_tool") {
      const output = clean(r.result ?? "");
      items.push({ type: "tool_result", callId: r.callId ?? "", output: r.callId === callId ? result(output) : output });
    }
  }
  return items;
}

function oneLine(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length <= max ? t : `${t.slice(0, max - 1)}…`;
}

/** An answer in short: its text, then each call (a program's code, a chat line). */
function answerShort(items: readonly ConversationItem[]): string {
  const parts: string[] = [];
  for (const item of items) {
    if (item.type === "assistant_text" && item.text.trim()) parts.push(`text: ${oneLine(item.text, 200)}`);
    if (item.type !== "tool_call") continue;
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(item.arguments) as Record<string, unknown>;
    } catch {
      args = { raw: item.arguments };
    }
    const { chat, code, ...rest } = args;
    parts.push(`${item.name}: ${typeof code === "string" ? oneLine(code, 400) : oneLine(JSON.stringify(rest), 300)}${chat ? ` [chat: ${oneLine(String(chat), 160)}]` : ""}`);
  }
  return parts.join(" || ") || "(nothing)";
}

function toolsFor(names: readonly string[]): ToolDefinition[] {
  const tools = withChatLine([...TOOLS, ...TALK_TOOLS], null, false);
  const have = tools.map((t) => t.name);
  if (have.join(",") !== names.join(",")) console.log(`   TOOLS DIFFER: trace ${names.join(",")}; here ${have.join(",")}`);
  return tools;
}

async function main(): Promise<void> {
  const file = process.argv[2];
  if (!file) throw new Error("usage: npx tsx src/brain/pillarBack25a2.series.ts <z25d's run-01.jsonl>");
  const dry = !!process.env.PB_DRY;
  const config = loadBrainConfig();
  const llm = dry ? null : brainClient(config);
  console.log(`pillar hand-back series: model ${config.model} (${config.provider}), reasoning effort ${config.reasoningEffort ?? "model default"}${dry ? ", DRY (no model)" : ""}`);
  const records = load(file);
  const answer = records.findIndex((r) => r.type === "brain_llm" && r.turn === TURN);
  if (answer < 0) throw new Error(`no turn ${TURN}`);
  const call = records[answer].calls?.[0];
  if (!call || call.name !== "run_program") throw new Error(`turn ${TURN}: no program`);
  const startIndex = records.slice(0, answer + 1).map((r) => r.type).lastIndexOf("brain_start");
  const start = records[startIndex];
  const trace = conversation(records, startIndex, call.callId, (run) => run);
  const back = conversation(records, startIndex, call.callId, handedBack);
  const runResult = records.find((r) => r.type === "brain_tool" && r.callId === call.callId)?.result ?? "";
  const next = records.find((r) => r.type === "brain_tool" && r.turn === TURN + 1);
  console.log(`\nturn ${TURN}: ${trace.length} items, ${JSON.stringify(trace).length} chars (the hand-back arm ${JSON.stringify(back).length})`);
  console.log(`the call: ${answerShort(trace.filter((i) => i.type === "tool_call").slice(-1))}`);
  console.log(`\n-- the run's result (trace) --\n${clean(runResult).split("\nNow:")[0]}`);
  console.log(`\n-- the hand-back's result --\n${handedBack(clean(runResult))}`);
  console.log(`\nwhat the run did next (turn ${TURN + 1}): ${next ? `${next.tool}: ${oneLine(JSON.stringify(next.arguments), 400)}` : "?"}`);
  const tools = toolsFor(start.tools ?? []);
  if (!llm) return;
  const n = Number(process.env.PB_N ?? 4);
  const traceN = Number(process.env.PB_TRACE_N ?? 2);
  const jobs = [...Array.from({ length: traceN }, (_, i) => ({ arm: "trace", i })), ...Array.from({ length: n }, (_, i) => ({ arm: "handback", i }))];
  const usage = { calls: 0, failed: 0, input: 0, cached: 0, output: 0 };
  const results = await Promise.all(
    jobs.map(async (job) => {
      try {
        const response: LlmResponse = await llm.complete({ system: clean(start.system ?? ""), tools, items: job.arm === "trace" ? trace : back, cacheKey: `pillarback-z25d-${TURN}`, signal: AbortSignal.timeout(180_000) });
        return { ...job, response };
      } catch (error) {
        return { ...job, error: (error instanceof Error ? error.message : String(error)).slice(0, 400) };
      }
    })
  );
  console.log("");
  for (const r of results) {
    usage.calls += 1;
    if ("error" in r) {
      usage.failed += 1;
      console.log(`${r.arm} #${r.i} FAILED: ${r.error}`);
      continue;
    }
    const u = r.response.usage;
    usage.input += u.inputTokens;
    usage.cached += u.cachedInputTokens;
    usage.output += u.outputTokens;
    if (process.env.PB_OUT) fs.appendFileSync(process.env.PB_OUT, `${JSON.stringify({ arm: r.arm, i: r.i, usage: u, items: r.response.items.filter((x) => x.type !== "opaque").map((x) => ({ ...x, raw: undefined })) })}\n`);
    console.log(`${r.arm} #${r.i} (${u.inputTokens} in, ${u.cachedInputTokens} cached, ${u.outputTokens} out): ${answerShort(r.response.items)}`);
  }
  console.log(`\npillar hand-back series: ${usage.calls} model calls (${usage.failed} without an answer), ${usage.input} input tokens (${usage.cached} cached), ${usage.output} output tokens`);
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
}
