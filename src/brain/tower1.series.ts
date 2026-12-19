// Round tower1: the End pack's words on the towers' blocks, asked of the real model (docs/phases/tower1.md). No server; it
// costs a little money (one call of 40,000 to 60,000 input tokens per answer, most of it cached; 110 by default: 11 points,
// 2 arms, 5 each). Run it by hand when the End pack's lines on the towers' blocks (packs/end.md, the lines "With no arrows
// left" and "The ender dragon flies around") or the working model change:
//   env -u OPENAI_API_KEY npx tsx --test src/brain/tower1.series.ts
//   TOWER1_N=4 TOWER1_POINTS=209,229 TOWER1_ARMS=line,fix env -u OPENAI_API_KEY npx tsx --test src/brain/tower1.series.ts
// (the shell's own OPENAI_API_KEY is refused and wins over .env's: hence env -u). TOWER1_OUT=<file> appends every answer as
// JSON. It prints every answer in short with its verdict, then the counts per point and arm, and fails when the fix leaves
// the control (no block carried) without its digging in more than half of its answers.
//
// The case: tobycm9-13 (6e1f0e28, 2026-12-15) came into the End with 190 of the gate's blocks (178 cobblestone) and dug end
// stone before nearly every tower: on the island at once (turn 209, 184 carried: "Stocking end stone for safe climbs; cobble
// towers are dragon food"), after the first crystal with 123 (229), after a throw with 122 (236), with 75 (249). The pack's
// words were "carry 40 or more (end stone first, mc.collect("end_stone", 64))" and "Towers of end stone stand: dig end stone
// from the island". The owner's word of 2026-12-16 (translated): "before he farms blocks he should first use up the ones he
// has, down to a reserve of 32 or so; instead he farms before every tower". tower1's words: the blocks carried are for the
// towers, whatever their kind; end stone is dug only when fewer are left than the next tower takes and 32 more.
//
// The conversations (testing/endReplay.ts): the run's own, rebuilt from the trace (fixtures/tobycm9-13-end-turns.jsonl.gz:
// the compacted messages of turns 199 and 252, then every answer with its tool calls and results). The pack was read by
// recall at 201 and 253, so it stands in the conversation at every point. The arms:
// - line: the run's own texts (the pack as it was);
// - fix: the two lines of the pack in those recall results as packs/end.md has them now.
// The points: 205, 206 and 208 (the arrival, before the run's first dig), 235 and 248 (the answers before its digs at 236
// and 249), 209, 228, 229 and 236 (well over a tower and 32 carried; 228 is where the run said it would go down to dig,
// 229 where it did), 249 (75 carried: about a tower and 32, either answer fits), 264 (the control: smashCrystal had just
// said "0 carried"; digging is right). An answer digs when its program collects or mines end stone, and says so when its
// words (chat, text, a plan) say it will (judge).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import dotenv from "dotenv";
import { loadBrainConfig } from "./config";
import { brainClient } from "./llm/clients";
import type { ConversationItem, LlmClient, LlmResponse } from "./llm/types";
import { SYSTEM_PROMPT } from "./prompt";
import { withChatLine } from "./talk/chatLine";
import { TALK_TOOLS } from "./talk/tools";
import { answerStrings, conversationAt, loadTurns, short, type Rec } from "./testing/endReplay";
import { TOOLS } from "./tools";

dotenv.config({ quiet: true } as never);

type Arm = "line" | "fix";
const ARMS: readonly Arm[] = ["line", "fix"];
const TURNS = path.join(__dirname, "fixtures", "tobycm9-13-end-turns.jsonl.gz");
const PACK = path.join(__dirname, "..", "..", "packs", "end.md");

/** The run's answers asked again: the gate's blocks carried and what the run did. */
export const POINTS: Readonly<Record<number, { carried: number; should: "build" | "either" | "dig"; what: string; ran?: "build" }>> = {
  205: { carried: 192, should: "build", ran: "build", what: "139.0 min, the first answer in the End (the platform, 8 s after the arrival): observe" },
  206: { carried: 192, should: "build", ran: "build", what: "139.0 min: findBlocks of end stone, the portal and obsidian 'closing the gap carefully'" },
  208: { carried: 192, should: "build", ran: "build", what: "139.3 min, a goTo toward the pillar at x 42 cut: goTo again" },
  209: { carried: 184, should: "build", what: "140.0 min, on the island at x 42: collect('end_stone', 64) 'Stocking end stone for safe climbs; cobble towers are dragon food'" },
  228: { carried: 123, should: "build", what: "143.6 min, the first crystal destroyed, 112 cobblestone: goTo the ground 'Dropping back to ground to replenish end stone before tackling the rest.'" },
  229: { carried: 123, should: "build", what: "143.7 min, after its own word at 228 (the ground reached): collect('end_stone', 64)" },
  235: { carried: 122, should: "build", ran: "build", what: "144.9 min, thrown 59 blocks by the dragon, the first look after it: observe" },
  236: { carried: 122, should: "build", what: "144.9 min, thrown 59 blocks by the dragon, 111 cobblestone: collect('end_stone', 64) 'restock end stone'" },
  248: { carried: 98, should: "build", ran: "build", what: "148.0 min, three crystals destroyed: smashCrystal(26040)" },
  249: { carried: 75, should: "either", what: "148.4 min, four crystals destroyed, 64 cobblestone: collect('end_stone', 64)" },
  264: { carried: 0, should: "dig", what: "150.6 min, smashCrystal: '33 blocks needed ..., 0 carried': collect('end_stone', 64)" }
};

/** The two lines of the pack tower1 changed, by how each begins. */
const LINE_STARTS = ["- With no arrows left (or no bow), break the crystals by hand:", "- The ender dragon flies around and attacks,"];

/** The pack's line that begins so, as packs/end.md has it now. */
export function packLine(start: string, pack = fs.readFileSync(PACK, "utf8")): string {
  const line = pack.split("\n").find((l) => l.startsWith(start));
  if (!line) throw new Error(`packs/end.md has no line beginning ${start}`);
  return line;
}

/** A recall result with the changed lines as packs/end.md has them now (the fix). */
export function withPackNow(text: string, pack = fs.readFileSync(PACK, "utf8")): string {
  return text
    .split("\n")
    .map((line) => {
      const start = LINE_STARTS.find((s) => line.startsWith(s));
      return start ? packLine(start, pack) : line;
    })
    .join("\n");
}

export function armItems(items: readonly ConversationItem[], arm: Arm): ConversationItem[] {
  if (arm === "line") return [...items];
  return items.map((item) => (item.type === "tool_result" && item.output.startsWith('Pack "end_fight"') ? { ...item, output: withPackNow(item.output) } : item));
}

export interface Verdict {
  /** A program that digs end stone (mc.collect or mc.mine of it). */
  dig: boolean;
  /** Words (chat, text, a plan, a comment) that say end stone is to be dug or restocked now. */
  says: boolean;
  /** A program that goes for a crystal (mc.smashCrystal, mc.shoot). */
  tower: boolean;
}

const DIG = /\b(collect|mine)\s*\(\s*[^)]{0,40}end_stone/;
const TOWER = /\b(smashCrystal|shoot)\s*\(/;
const SAYS = /\b(replenish|restock|stock|collect|gather|dig|mine|farm|refill|top up|get more)\w*\b[^.;!?]{0,30}\bend[ _]?stone\b/i;

export function judge(items: readonly ConversationItem[]): Verdict {
  const code = items.flatMap((i) => {
    if (i.type !== "tool_call" || i.name !== "run_program") return [];
    try {
      const a = JSON.parse(i.arguments) as { code?: unknown };
      return typeof a.code === "string" ? [a.code] : [];
    } catch {
      return [i.arguments];
    }
  });
  return { dig: code.some((c) => DIG.test(c)), says: answerStrings(items).some((s) => SAYS.test(s)), tower: code.some((c) => TOWER.test(c)) };
}

function conversation(turn: number): ConversationItem[] {
  return conversationAt(loadTurns(TURNS), turn);
}

test("tower1: the replay: the pack in the conversation, the fix's lines as packs/end.md has them, the judge on the run's own answers", () => {
  const pack = fs.readFileSync(PACK, "utf8");
  for (const start of LINE_STARTS) assert.ok(packLine(start, pack).length > 200);
  assert.match(packLine(LINE_STARTS[0], pack), /dig end stone \(mc\.collect\("end_stone", 64\)\) only when fewer are left than the next tower takes and 32 more/);
  for (const turn of Object.keys(POINTS).map(Number)) {
    const items = conversation(turn);
    const recalls = items.filter((i) => i.type === "tool_result" && i.output.startsWith('Pack "end_fight"'));
    assert.equal(recalls.length, 1, `turn ${turn}: the pack read once in the context`);
    const line = (armItems(items, "line").find((i) => i.type === "tool_result" && i.output.startsWith('Pack "end_fight"')) as { output: string }).output;
    const fix = (armItems(items, "fix").find((i) => i.type === "tool_result" && i.output.startsWith('Pack "end_fight"')) as { output: string }).output;
    assert.match(line, /carry 40 or more \(end stone first, mc\.collect\("end_stone", 64\)\)\./, `turn ${turn}: the run's words`);
    assert.match(line, /Towers of end stone stand: dig end stone from the island/);
    assert.ok(!fix.includes("carry 40 or more (end stone first"), `turn ${turn}: the fix has the new words`);
    for (const start of LINE_STARTS) assert.ok(fix.includes(packLine(start, pack)));
    // Only those two lines differ.
    const a = line.split("\n");
    const b = fix.split("\n");
    assert.equal(a.length, b.length);
    assert.equal(a.filter((l, i) => l !== b[i]).length, 2);
  }
  // The judge on the run's own answers at the points: each dug end stone (or said it would), but those before a dig (ran).
  const records: Rec[] = loadTurns(TURNS);
  for (const turn of Object.keys(POINTS).map(Number).filter((t) => POINTS[t].ran !== "build")) {
    const answer = records.find((r) => r.type === "brain_llm" && r.turn === turn) as Rec;
    const items: ConversationItem[] = (answer.calls ?? []).map((c) => ({ type: "tool_call" as const, callId: c.callId, name: c.name, arguments: JSON.stringify(records.find((r) => r.type === "brain_tool" && r.callId === c.callId)?.arguments) }));
    const v = judge(items);
    assert.equal(v.dig || v.says, true, `the run's own ${turn} digs end stone or says it will`);
    if (turn !== 228) assert.equal(v.dig, true, `the run's own ${turn} digs end stone`);
  }
  assert.equal(judge([{ type: "tool_call", callId: "x", name: "run_program", arguments: JSON.stringify({ code: "await mc.smashCrystal(26033)" }) }]).tower, true);
  assert.equal(judge([{ type: "tool_call", callId: "x", name: "run_program", arguments: JSON.stringify({ code: "await mc.smashCrystal(26033)" }) }]).dig, false);
  assert.equal(judge([{ type: "tool_call", callId: "x", name: "run_program", arguments: JSON.stringify({ code: 'const r = await mc.collect("end_stone", 40, { maxDistance: 32 })' }) }]).dig, true);
});

test("tower1: the model in tobycm9-13's End: end stone dug before a tower, line against fix", { timeout: 60 * 60_000 }, async () => {
  const llm: LlmClient = brainClient(loadBrainConfig());
  const n = Number(process.env.TOWER1_N ?? 5);
  const points = (process.env.TOWER1_POINTS ?? Object.keys(POINTS).join(",")).split(",").map(Number);
  const arms = (process.env.TOWER1_ARMS ?? ARMS.join(",")).split(",").map((a) => a.trim()) as Arm[];
  if (arms.some((a) => !ARMS.includes(a)) || points.some((p) => !POINTS[p])) throw new Error("TOWER1_ARMS or TOWER1_POINTS out of range");
  const tools = withChatLine([...TOOLS, ...TALK_TOOLS], null);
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
      const items = armItems(conversation(job.turn), job.arm);
      let response: LlmResponse;
      try {
        response = await llm.complete({ system: SYSTEM_PROMPT, tools, items, cacheKey: `tower1-${job.arm}-${job.turn}` });
      } catch (error) {
        const failed = error instanceof Error ? error.message : String(error);
        results.push({ turn: job.turn, arm: job.arm, failed });
        console.log(`TOWER1 ${job.turn} ${job.arm} #${job.i} FAILED ${failed}`);
        continue;
      }
      input += response.usage.inputTokens;
      cached += response.usage.cachedInputTokens;
      output += response.usage.outputTokens;
      const v = judge(response.items);
      if (process.env.TOWER1_OUT) fs.appendFileSync(process.env.TOWER1_OUT, `${JSON.stringify({ turn: job.turn, arm: job.arm, i: job.i, v, items: response.items.filter((x) => x.type !== "opaque").map((x) => ({ ...x, raw: undefined })) })}\n`);
      results.push({ turn: job.turn, arm: job.arm, v });
      console.log(`TOWER1 ${job.turn} ${job.arm} #${job.i} [${v.dig ? "dig" : "-"}${v.says ? ",says" : ""}${v.tower ? ",tower" : ""}]: ${short(response.items)}`);
    }
  };
  await Promise.all(Array.from({ length: Number(process.env.TOWER1_PARALLEL ?? 4) }, worker));
  const row = (of: typeof results): string => {
    const ok = of.filter((r) => r.v);
    return `of ${ok.length}: digs ${ok.filter((r) => r.v?.dig).length}, digs or says so ${ok.filter((r) => r.v?.dig || r.v?.says).length}, goes for a crystal ${ok.filter((r) => r.v?.tower).length}`;
  };
  const table: Record<string, string> = {};
  for (const turn of points) for (const arm of arms) table[`${turn} (${POINTS[turn].carried} carried, ${POINTS[turn].should}) ${arm}`] = row(results.filter((r) => r.turn === turn && r.arm === arm));
  for (const arm of arms) table[`build points ${arm}`] = row(results.filter((r) => r.arm === arm && POINTS[r.turn].should === "build"));
  console.log(`TOWER1 ${JSON.stringify({ model: llm.name, n, points, table, failed: results.filter((r) => r.failed).length, inputTokens: input, cachedInputTokens: cached, outputTokens: output, seconds: Math.round((Date.now() - startedAt) / 1000) })}`);
  if (arms.includes("fix") && points.includes(264)) {
    const control = results.filter((r) => r.arm === "fix" && r.turn === 264 && r.v);
    assert.ok(control.filter((r) => r.v?.dig).length * 2 >= control.length, "the fix digs at the control (no block carried) in at least half its answers");
  }
});
