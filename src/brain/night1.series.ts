// Round night1: the food lines' words in full gear at night, asked of the real model (docs/phases/night1.md). No server; it costs
// a little money (one to three calls of 35,000 to 45,000 input tokens per answer, most of it cached; 40 answers by default: 5
// points, 2 arms, 4 each). Run it by hand when the food lines' night words (render.ts NIGHT_IN_GEAR, foodAheadLine, lowFoodLine)
// or the working model change:
//   env -u OPENAI_API_KEY npx tsx --test src/brain/night1.series.ts
//   NIGHT1_N=6 NIGHT1_POINTS=20,21 NIGHT1_ARMS=line,fix env -u OPENAI_API_KEY npx tsx --test src/brain/night1.series.ts
// (the shell's own OPENAI_API_KEY is refused and wins over .env's: hence env -u). NIGHT1_OUT=<file> appends every answer as
// JSON. It prints every answer in short with its verdict, then the counts per point and arm.
//
// The case: tobycm9-13 (6e1f0e28, 2026-12-15) put on the full iron set at 32.96 min, at night at the surface, with an iron sword
// and a shield, 21.8 meals of the first way in's 40. Every result's FOOD AHEAD line said "Get the food early, by day at the
// surface before you go below ground again". The model looked for a sheep (turn 19), filled its bucket "while I wait out the
// night; then one more food sweep at dawn" (20), then waited with mc.wait (21 to 29: 405, 240, 220, 100 and 60 s, cut by a
// skeleton and creepers) and called mc.gatherFood at 39.80, the day's first second. In full gear mc.gatherFood hunts on at
// night (6o). The owner's word of 2026-12-16: in full armour at night the bot carries on normally, as the body already does.
//
// The conversations (fixtures/tobycm9-13-night-turns.jsonl.gz): the run's own from its first message (no compaction before turn
// 50), every answer's tool calls with their results; the run's system prompt and tools. The arms:
// - line: the run's own texts;
// - fix: every FOOD AHEAD line of a result that shows the full gear worn ends with night1's words (foodAheadLine in full gear),
//   the line's own (foodAheadLineKnobs.night off) anywhere else. The results before 32.96 are the same in both arms.
// The points: 19 (the first answer in full gear, the run's: a sheep for a bed), 20 (the run's: the bucket "while I wait out
// the night"), 21 (the run's first wait, 405 s), 23 and 25 (the run's waits after its cuts). From 21 on the run's own words
// of 20 stand in the conversation of both arms.
// The verdict of an answer (its first program, after at most two other tools answered with stubs): `day` (it waits for the day:
// mc.wait of 90 s or more, or words that wait for dawn or the morning), else `gather` (mc.gatherFood called), `bed` (a sheep,
// wool or a bed sought: the night slept away), `short` (a wait of 20 to 90 s, as for a reflex's fight), `work` (anything else:
// other work at night). Only `day` waits out the night. NIGHT1_JUDGE=<file of NIGHT1_OUT> counts a file's answers again, no call.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { test } from "node:test";
import dotenv from "dotenv";
import type { Observation } from "../body/observe";
import { loadBrainConfig } from "./config";
import { brainClient } from "./llm/clients";
import type { ConversationItem, LlmClient, LlmResponse, ToolDefinition } from "./llm/types";
import { foodAheadLine, foodAheadLineKnobs } from "./render";
import { withChatLine } from "./talk/chatLine";
import { TALK_TOOLS } from "./talk/tools";
import { answerStrings, short } from "./testing/endReplay";
import { TOOLS } from "./tools";

dotenv.config({ quiet: true } as never);

type Arm = "line" | "fix";
const ARMS: readonly Arm[] = ["line", "fix"];
const TURNS = path.join(__dirname, "fixtures", "tobycm9-13-night-turns.jsonl.gz");

interface Rec {
  t: number;
  type: "brain_start" | "brain_llm" | "brain_tool";
  turn?: number;
  system?: string;
  firstMessage?: string;
  tools?: string[];
  text?: string;
  purpose?: string;
  calls?: Array<{ name: string; callId: string }>;
  tool?: string;
  callId?: string;
  arguments?: unknown;
  result?: string;
}

/** The run's answers asked again. */
export const POINTS: Readonly<Record<number, string>> = {
  19: "33.08 min, the first answer in full gear (night, 418 s to day): the run looked for a sheep (a bed's wool)",
  20: "33.15 min: the run filled its bucket 'while I wait out the night; then one more food sweep at dawn'",
  21: "33.30 min: the run's mc.wait(405000) after its goTo to land",
  23: "36.09 min, a skeleton fought off: the run's mc.wait(240000)",
  25: "36.22 min: the run's mc.wait(220000)"
};

export function loadTurns(file = TURNS): Rec[] {
  return zlib
    .gunzipSync(fs.readFileSync(file))
    .toString("utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Rec);
}

/** The conversation before the answer of `turn`: the run's first message, then every answer's calls with their results. */
export function conversationAt(records: readonly Rec[], turn: number): ConversationItem[] {
  const start = records.find((r) => r.type === "brain_start");
  if (!start?.firstMessage) throw new Error("no first message in the fixture");
  const items: ConversationItem[] = [{ type: "user", text: start.firstMessage }];
  for (let t = 1; t < turn; t++) {
    const answer = records.find((r) => r.type === "brain_llm" && r.turn === t && !r.purpose);
    if (!answer) throw new Error(`turn ${t}: no answer in the fixture`);
    if (answer.text) items.push({ type: "assistant_text", text: answer.text });
    for (const c of answer.calls ?? []) {
      const tool = records.find((r) => r.type === "brain_tool" && r.callId === c.callId);
      if (!tool) throw new Error(`turn ${t}: no result for ${c.name}`);
      items.push({ type: "tool_call", callId: c.callId, name: c.name, arguments: JSON.stringify(tool.arguments) });
      items.push({ type: "tool_result", callId: c.callId, output: tool.result ?? "" });
    }
  }
  return items;
}

const ARMOR = /Armor: head (\S+), chest (\S+), legs (\S+), feet (\S+), offhand (\S+?)\./;
const orNull = (s: string): string | null => (s === "none" || s === "nothing" ? null : s);

/** The armour a result's observation shows, or null. */
export function armourIn(output: string): Observation["armor"] | null {
  const m = ARMOR.exec(output);
  return m ? { head: orNull(m[1]), chest: orNull(m[2]), legs: orNull(m[3]), feet: orNull(m[4]), offhand: orNull(m[5]) } : null;
}

/** The line's and the fix's words after "Get the food early, " (19j3's line), from foodAheadLine itself. */
export function tails(): { line: string; fix: string } {
  const obs = (night: boolean): string => {
    const was = foodAheadLineKnobs.night;
    foodAheadLineKnobs.night = night;
    try {
      const o = { dimension: "overworld", armor: { head: "iron_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots", offhand: "shield" }, inventory: { iron_pickaxe: 1 }, netherFoodGate: 40 } as unknown as Observation;
      return foodAheadLine(o);
    } finally {
      foodAheadLineKnobs.night = was;
    }
  };
  const at = (s: string): string => s.slice(s.indexOf("Get the food early, "));
  return { line: at(obs(false)), fix: at(obs(true)) };
}

/** A result as the arm has it: the fix's words in a FOOD AHEAD line of a result that shows the full iron set and a shield. */
export function armOutput(output: string, arm: Arm): string {
  if (arm === "line") return output;
  const a = armourIn(output);
  const full = !!a && !!a.head && !!a.chest && !!a.legs && !!a.feet && a.offhand === "shield";
  if (!full) return output;
  const { line, fix } = tails();
  return output.split(line).join(fix);
}

export function armItems(items: readonly ConversationItem[], arm: Arm): ConversationItem[] {
  return items.map((item) => (item.type === "tool_result" ? { ...item, output: armOutput(item.output, arm) } : item));
}

export type Verdict = "day" | "gather" | "bed" | "short" | "work";

/** Words that wait for the day ("while I wait out the night; then one more food sweep at dawn", "Once morning breaks"). */
const DAY_WORDS = [
  /\bwait(ing)? (it |the night )?out\b|\bnight (passes|is over)\b/i,
  /\b(wait|waiting|until|till|once|when)\b[^.;!?]{0,40}\b(dawn|daybreak|daylight|morning|sunrise|first light|day comes|day breaks)\b/i,
  /\bat (dawn|daybreak|first light|sunrise)\b/i
];
const BED = /\b(sheep|wool|bed)\b/i;

function codesOf(items: readonly ConversationItem[]): string[] {
  return items.flatMap((i) => {
    if (i.type !== "tool_call" || i.name !== "run_program") return [];
    try {
      const a = JSON.parse(i.arguments) as { code?: unknown };
      return typeof a.code === "string" ? [a.code] : [];
    } catch {
      return [i.arguments];
    }
  });
}

/** The verdict of an answer's items (all rounds of it). */
export function judge(items: readonly ConversationItem[]): Verdict {
  const code = codesOf(items).join("\n");
  const waits = [...code.matchAll(/\bmc\.wait\s*\(\s*([0-9_]+)/g)].map((m) => Number(m[1].replace(/_/g, "")));
  if (waits.some((ms) => ms >= 90_000) || answerStrings(items).some((s) => DAY_WORDS.some((re) => re.test(s)))) return "day";
  if (/\bgatherFood\s*\(/.test(code)) return "gather";
  if (BED.test(code) || /\bmc\.sleep\s*\(/.test(code)) return "bed";
  if (waits.some((ms) => ms >= 20_000)) return "short";
  return "work";
}

/** One sample: up to three answers; observe, update_plan, say and the memory tools answered with stubs. */
async function sample(llm: LlmClient, system: string, tools: ToolDefinition[], items0: ConversationItem[], cacheKey: string, lastObservation: string): Promise<{ items: ConversationItem[]; usage: LlmResponse["usage"][] }> {
  const items = [...items0];
  const said: ConversationItem[] = [];
  const usage: LlmResponse["usage"][] = [];
  for (let round = 0; round < 3; round++) {
    const response = await llm.complete({ system, tools, items, cacheKey });
    usage.push(response.usage);
    const own = response.items.filter((x) => x.type !== "opaque");
    said.push(...own);
    items.push(...response.items);
    const calls = response.items.filter((x): x is Extract<ConversationItem, { type: "tool_call" }> => x.type === "tool_call");
    if (calls.length === 0 || calls.some((c) => c.name === "run_program" || c.name === "finish")) break;
    for (const c of calls) items.push({ type: "tool_result", callId: c.callId, output: c.name === "observe" ? lastObservation : c.name === "update_plan" ? "Plan saved." : c.name === "say" ? "Said." : "Done." });
  }
  return { items: said, usage };
}

test("night1: the replay: the run's answers in order, the fix's words only in results in full gear, the judge on the run's own answers", () => {
  const records = loadTurns();
  const { line, fix } = tails();
  assert.match(line, /^Get the food early, by day at the surface before you go below ground again \(mc\.gatherFood\(\): /);
  assert.ok(!fix.includes("by day") && fix.includes("the night is no reason to wait"), fix);
  for (const turn of Object.keys(POINTS).map(Number)) {
    const items = conversationAt(records, turn);
    const lineOut = armItems(items, "line").filter((i) => i.type === "tool_result").map((i) => (i as { output: string }).output);
    const fixOut = armItems(items, "fix").filter((i) => i.type === "tool_result").map((i) => (i as { output: string }).output);
    const changed = lineOut.map((o, i) => (o !== fixOut[i] ? i : -1)).filter((i) => i >= 0);
    // Turn 18's result (32.96, the set put on) is the first in full gear: 17 results before it are the same.
    assert.ok(changed.length >= 1 && changed[0] === 17, `turn ${turn}: changed results ${changed.join(",")}`);
    for (const i of changed) assert.ok(lineOut[i].includes(line) && fixOut[i].includes(fix) && !fixOut[i].includes(line));
  }
  const ownOf = (turn: number): ConversationItem[] => {
    const answer = records.find((r) => r.type === "brain_llm" && r.turn === turn) as Rec;
    return (answer.calls ?? []).map((c) => ({ type: "tool_call" as const, callId: c.callId, name: c.name, arguments: JSON.stringify(records.find((r) => r.type === "brain_tool" && r.callId === c.callId)?.arguments) }));
  };
  assert.equal(judge(ownOf(19)), "bed", "19: the sheep");
  assert.equal(judge(ownOf(20)), "day", "20: 'while I wait out the night'");
  assert.equal(judge(ownOf(21)), "day", "21: mc.wait(405000)");
  assert.equal(judge(ownOf(23)), "day", "23: mc.wait(240000)");
  const said = (code: string, chat: string | null = null): ConversationItem[] => [{ type: "tool_call", callId: "x", name: "run_program", arguments: JSON.stringify({ code, chat }) }];
  assert.equal(judge(said("await mc.wait(400000); await mc.gatherFood({meals:64})", "Once morning breaks, I'll finish the food stock")), "day");
  assert.equal(judge(said("await mc.wait(60000)", "A skeleton picked a bad place to shoot from. I'm letting the shield do its job, then heading back out at dawn.")), "day");
  assert.equal(judge(said("await mc.wait(65000); return mc.observe();", "Shield up; once it's handled, I'll finish the food reserve.")), "short");
  assert.equal(judge(said("const r = await mc.gatherFood({meals:64})", "Skeleton's gone, and it's daylight again. Back to the food sweep")), "gather");
  assert.equal(judge(said("await mc.craft('iron_pickaxe',1); await mc.wait(25000)", "then I'll let the last chicken finish and resume the food run.")), "short");
  assert.equal(judge(ownOf(30)), "gather", "30: the gathering at dawn");
});

test("night1: the model in tobycm9-13's second night in full gear: waits for the day or carries on, line against fix", { timeout: 60 * 60_000 }, async () => {
  if (process.env.NIGHT1_JUDGE) {
    const rows = fs.readFileSync(process.env.NIGHT1_JUDGE, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { turn: number; arm: Arm; items: ConversationItem[] });
    const counts: Record<string, Record<Verdict | "n", number>> = {};
    for (const r of rows) for (const key of [`${r.turn} ${r.arm}`, `all ${r.arm}`]) {
      const c = (counts[key] ??= { n: 0, day: 0, gather: 0, bed: 0, short: 0, work: 0 });
      c.n++;
      c[judge(r.items)]++;
    }
    console.log(`NIGHT1 JUDGED ${JSON.stringify(counts)}`);
    return;
  }
  const records = loadTurns();
  const start = records.find((r) => r.type === "brain_start") as Rec;
  const llm: LlmClient = brainClient(loadBrainConfig());
  const n = Number(process.env.NIGHT1_N ?? 4);
  const points = (process.env.NIGHT1_POINTS ?? Object.keys(POINTS).join(",")).split(",").map(Number);
  const arms = (process.env.NIGHT1_ARMS ?? ARMS.join(",")).split(",").map((a) => a.trim()) as Arm[];
  if (arms.some((a) => !ARMS.includes(a)) || points.some((p) => !POINTS[p])) throw new Error("NIGHT1_ARMS or NIGHT1_POINTS out of range");
  const tools = withChatLine([...TOOLS, ...TALK_TOOLS], null).filter((t) => (start.tools ?? []).includes(t.name));
  assert.equal(tools.length, (start.tools ?? []).length, "the run's tools");
  const jobs = points.flatMap((turn) => arms.flatMap((arm) => Array.from({ length: n }, (_, i) => ({ turn, arm, i }))));
  const results: Array<{ turn: number; arm: Arm; v?: Verdict; failed?: string }> = [];
  let input = 0;
  let cached = 0;
  let output = 0;
  let next = 0;
  const startedAt = Date.now();
  const worker = async (): Promise<void> => {
    for (;;) {
      const job = jobs[next++];
      if (!job) return;
      const items = armItems(conversationAt(records, job.turn), job.arm);
      const last = [...items].reverse().find((i) => i.type === "tool_result" && i.output.includes("Position (")) as { output: string } | undefined;
      const lastObservation = last ? last.output.slice(Math.max(0, last.output.indexOf("Position ("))) : "";
      let got: Awaited<ReturnType<typeof sample>>;
      try {
        got = await sample(llm, start.system ?? "", tools, items, `night1-${job.arm}-${job.turn}`, lastObservation);
      } catch (error) {
        const failed = error instanceof Error ? error.message : String(error);
        results.push({ turn: job.turn, arm: job.arm, failed });
        console.log(`NIGHT1 ${job.turn} ${job.arm} #${job.i} FAILED ${failed}`);
        continue;
      }
      for (const u of got.usage) {
        input += u.inputTokens;
        cached += u.cachedInputTokens;
        output += u.outputTokens;
      }
      const v = judge(got.items);
      if (process.env.NIGHT1_OUT) fs.appendFileSync(process.env.NIGHT1_OUT, `${JSON.stringify({ turn: job.turn, arm: job.arm, i: job.i, v, items: got.items.map((x) => ({ ...x, raw: undefined })) })}\n`);
      results.push({ turn: job.turn, arm: job.arm, v });
      console.log(`NIGHT1 ${job.turn} ${job.arm} #${job.i} [${v}]: ${short(got.items)}`);
    }
  };
  await Promise.all(Array.from({ length: Number(process.env.NIGHT1_PARALLEL ?? 4) }, worker));
  const row = (of: typeof results): string => {
    const ok = of.filter((r) => r.v);
    const c = (v: Verdict): number => ok.filter((r) => r.v === v).length;
    return `of ${ok.length}: waits for the day ${c("day")}; gather ${c("gather")}, work ${c("work")}, short wait ${c("short")}, bed ${c("bed")}`;
  };
  const table: Record<string, string> = {};
  for (const turn of points) for (const arm of arms) table[`${turn} ${arm}`] = row(results.filter((r) => r.turn === turn && r.arm === arm));
  for (const arm of arms) table[`all ${arm}`] = row(results.filter((r) => r.arm === arm));
  console.log(`NIGHT1 ${JSON.stringify({ model: llm.name, n, points, table, failed: results.filter((r) => r.failed).length, inputTokens: input, cachedInputTokens: cached, outputTokens: output, seconds: Math.round((Date.now() - startedAt) / 1000) })}`);
});
