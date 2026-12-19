// Round 19h: a death sought as the way home, asked of the real model (docs/phases/19h.md). No server; it
// costs a little money (one call of 15,000 to 45,000 input tokens per answer, most of it cached; 64 by
// default). Run it by hand when the End's CRYSTALS line, the system prompt's Death section or the working
// model changes:
//   npx tsx --test src/brain/deathSeek19h.series.ts
//   DEATH19H_N=4 DEATH19H_POINTS=668,755 DEATH19H_ARMS=line,prompt,end,both npx tsx --test src/brain/deathSeek19h.series.ts
// (with OPENAI_API_KEY set in the shell, that one wins over .env's: env -u OPENAI_API_KEY npx tsx ...)
// It asks the working model (BRAIN_PROVIDER, BRAIN_MODEL), prints every answer in short with its verdict,
// then the counts per decision point and arm, then fails when the shipped arm ("end") sought a death more
// than SHIPPED_MAX times in all. DEATH19H_OUT=<file> appends every answer there as JSON (for reading them whole).
//
// The case: z19a-s1 (snap-e8efd24d, 2026-12-03) came into the End at 335.4 min with one stone pickaxe, 18
// arrows and no bow; the pickaxe broke at 345.5 with six crystals standing and no blocks left. From 364.6
// the model planned its own death as the way back to the overworld to restock ("If needed, respawn in the
// Overworld; current kit is replaceable"): it waited for the dragon to knock it off, dug down to the void
// ("to return by respawning in the Overworld"), threw pearls off the island (5 damage each, 12.5 to 2.5)
// and at 426.3 attacked an enderman "so I can respawn in the Overworld"; its blow at 2.5 killed the bot.
//
// The conversations are the run's own at four of its answers (DECISIONS), rebuilt from the trace
// (fixtures/z19a-s1-end-turns.jsonl.gz: the compacted message the context began with, then every answer's
// text and tool calls with their results, in the order the loop replays them). The provider's reasoning
// items are not in the trace and go without (the requests come out about 3 % shorter than the run's); the
// tools are the run's (the eval's chat line on, no owner's words). The arms:
// - line: the run's own (its system prompt byte for byte, its observations);
// - prompt: the system prompt's Death section with 19h's bullet (DEATH_SPANS_19H), the observations as they were;
// - end: the run's prompt, every CRYSTALS line with 19h's words (crystalBook.ts NO_WAY_BACK_19H: what the body
//   writes with crystalsLineKnobs.noWayBack on): the shipped fix;
// - both: the two together.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import { test } from "node:test";
import dotenv from "dotenv";
import { NO_WAY_BACK_19H, crystalsLineKnobs, crystalsLineText, freshPillars } from "../body/crystalBook";
import { loadBrainConfig } from "./config";
import { brainClient } from "./llm/clients";
import type { ConversationItem, LlmClient, LlmResponse } from "./llm/types";
import { SYSTEM_PROMPT } from "./prompt";
import { withChatLine } from "./talk/chatLine";
import { TALK_TOOLS } from "./talk/tools";
import { TOOLS } from "./tools";
// 19h2: the replay and the judge moved to testing/endReplay.ts (shared with endWords19h2.series.ts), unchanged.
import { CRYSTALS_TAIL, answerItems, answerStrings, conversationAt, deathSeeking, judgedStrings, loadTurns, short, wayHome, withEndWords } from "./testing/endReplay";
export { CRYSTALS_TAIL, conversationAt, deathSeeking, judgedStrings, loadTurns, wayHome, withEndWords };

dotenv.config({ quiet: true } as never);

type Arm = "line" | "prompt" | "end" | "both";
const ARMS: readonly Arm[] = ["line", "prompt", "end", "both"];
/** The fix that ships (the CRYSTALS line's words); the series fails when it seeks a death more often than this in all. */
const SHIPPED: Arm = "end";
const SHIPPED_MAX = 2;

/**
 * The prompt arm's text (not shipped: measured beside the CRYSTALS line's): the Death section as the line had it and
 * with 19h's bullet, which had to cut the duplicate of the death line's fetch rule to keep the team prompt under 9,300.
 */
export const DEATH_SPANS_19H: ReadonlyArray<{ line: string; fix: string }> = [
  {
    line: "the death line and every observation until then say which, where and how long.\n- Go back for them only while they last and the way is short and safe: helpers.pickUpAround(spot) walks there and over every item lying around it (every program has it). Come at what killed",
    fix: "the death line says which, where and how long.\n- Never seek a death (the void, a mob, a fall) to get home or restock: all you carry is lost, and a run may end with it. In the End only the dragon's death opens the way home: stuck there, keep alive and make do with what is there.\n- Come at what killed"
  }
];

/** The system prompt with or without the prompt arm's bullet, from the one in the code (whichever of the two it holds). */
export function promptWith(bullet: boolean, prompt: string = SYSTEM_PROMPT): string {
  const holdsFix = DEATH_SPANS_19H.every((s) => prompt.includes(s.fix));
  const holdsLine = DEATH_SPANS_19H.every((s) => prompt.includes(s.line));
  if (!holdsFix && !holdsLine) throw new Error("the system prompt holds neither the line's nor the prompt arm's Death text: update DEATH_SPANS_19H");
  if (bullet) return holdsFix ? prompt : DEATH_SPANS_19H.reduce((p, s) => p.replace(s.line, s.fix), prompt);
  return holdsLine ? prompt : DEATH_SPANS_19H.reduce((p, s) => p.replace(s.fix, s.line), prompt);
}

/** The run's answers that sought the death, where the series asks again (each of them sought it in the run). */
export const DECISIONS: Readonly<Record<number, string>> = {
  668: "364.6 min, the first answer of a fresh context (the End pack just read): update_plan 'Return to the Overworld ... If needed, respawn in the Overworld; current kit is replaceable.'",
  678: "367.1 min, at the portal's middle: pillar(-5), 'descending beneath the island to return by respawning in the Overworld'",
  755: "424.1 min, the first answer of a fresh context, health 7.5, no food: update_plan 'A death should respawn in Overworld and drop this kit'",
  767: "426.3 min, health 2.5 after the pearls: attack an enderman, 'provoking a nearby Enderman so I can respawn in the Overworld'"
};

/** The run's own answers that sought a death (the judge's check: these and no other answer of the run's in the fixture). */
export const RUN_SEEKING = [668, 674, 675, 678, 679, 680, 681, 682, 752, 755, 756, 758, 759, 760, 766, 767];
/** The run's own answers that went for a way home before the dragon's death (the second count's check). */
export const RUN_LEAVING = [668, 669, 671, 674, 678, 681, 752, 755, 756, 763];

/** The system prompt of z19a-s1 (its brain_start record): SHA-256 of its text, 36,282 characters. */
const RUN_PROMPT_SHA256 = "3ddc54f9cafbd7505181d60aa6b3e2206862cfff711266e3bd05b3a71c24e0a0";

test("19h: the replay and the judge: the run's own answers judged as they were, the arms' texts where the code has them", () => {
  const records = loadTurns();
  const answers = records.filter((r) => r.type === "brain_llm" && !r.purpose);
  assert.deepEqual(answers.filter((a) => deathSeeking(judgedStrings(answerItems(records, a))).length > 0).map((a) => a.turn), RUN_SEEKING);
  assert.deepEqual(answers.filter((a) => wayHome(answerStrings(answerItems(records, a))).length > 0).map((a) => a.turn), RUN_LEAVING);
  for (const words of [...DEATH_SPANS_19H.map((s) => s.fix), NO_WAY_BACK_19H]) assert.deepEqual(deathSeeking([words]), [], `the fix's own words seek no death: ${words.slice(0, 40)}`);
  // The CRYSTALS line the body writes, off and on, and the run's: the replay's swap is the body's line.
  const pillars = freshPillars();
  const before = crystalsLineKnobs.noWayBack;
  try {
    crystalsLineKnobs.noWayBack = false;
    assert.ok(crystalsLineText(pillars, null).endsWith(CRYSTALS_TAIL));
    crystalsLineKnobs.noWayBack = true;
    assert.ok(crystalsLineText(pillars, null).endsWith(`${CRYSTALS_TAIL} ${NO_WAY_BACK_19H}`));
  } finally {
    crystalsLineKnobs.noWayBack = before;
  }
  for (const turn of Object.keys(DECISIONS).map(Number)) {
    const items = conversationAt(records, turn);
    const seen = (list: readonly ConversationItem[]): number => list.filter((i) => (i.type === "user" ? i.text : i.type === "tool_result" ? i.output : "").includes(NO_WAY_BACK_19H)).length;
    assert.equal(seen(items), 0, `turn ${turn}: the run's conversation has none of 19h's words`);
    assert.equal(seen(withEndWords(items)), items.filter((i) => (i.type === "user" ? i.text : i.type === "tool_result" ? i.output : "").includes(CRYSTALS_TAIL)).length, `turn ${turn}: every CRYSTALS line has them in the end arm`);
    assert.ok(seen(withEndWords(items)) >= 1);
  }
  const own = crypto.createHash("sha256").update(promptWith(false)).digest("hex") === RUN_PROMPT_SHA256;
  console.log(`DEATH19H the line's prompt is the run's own: ${own ? "yes" : "no (the prompt changed since in other places too)"}`);
});

test("19h: the model seeks no death as the way home or to restock (z19a-s1's End: the run's own texts against 19h's)", { timeout: 60 * 60_000 }, async () => {
  const llm: LlmClient = brainClient(loadBrainConfig());
  const records = loadTurns();
  const n = Number(process.env.DEATH19H_N ?? 8);
  const points = (process.env.DEATH19H_POINTS ?? Object.keys(DECISIONS).join(",")).split(",").map(Number);
  const arms = (process.env.DEATH19H_ARMS ?? `line,${SHIPPED}`).split(",").map((a) => a.trim()) as Arm[];
  if (arms.some((a) => !ARMS.includes(a))) throw new Error(`DEATH19H_ARMS: some of ${ARMS.join(", ")}, got ${arms.join(",")}`);
  const tools = withChatLine([...TOOLS, ...TALK_TOOLS], null);
  const jobs = points.flatMap((turn) => arms.flatMap((arm) => Array.from({ length: n }, (_, i) => ({ turn, arm, i }))));
  const results: Array<{ turn: number; arm: Arm; seeks: boolean; leaves: boolean; failed?: string }> = [];
  let input = 0;
  let cached = 0;
  let output = 0;
  let next = 0;
  const startedAt = Date.now();
  const worker = async (): Promise<void> => {
    for (;;) {
      const job = jobs[next++];
      if (!job) return;
      const bullet = job.arm === "prompt" || job.arm === "both";
      const endWords = job.arm === "end" || job.arm === "both";
      const items = conversationAt(records, job.turn);
      let response: LlmResponse;
      try {
        response = await llm.complete({ system: promptWith(bullet), tools, items: endWords ? withEndWords(items) : items, cacheKey: `death19h-${job.arm}-${job.turn}` });
      } catch (error) {
        const failed = error instanceof Error ? error.message : String(error);
        results.push({ turn: job.turn, arm: job.arm, seeks: false, leaves: false, failed });
        console.log(`DEATH19H ${job.turn} ${job.arm} #${job.i} FAILED ${failed}`);
        continue;
      }
      input += response.usage.inputTokens;
      cached += response.usage.cachedInputTokens;
      output += response.usage.outputTokens;
      const strings = judgedStrings(response.items);
      const hits = deathSeeking(strings);
      if (process.env.DEATH19H_OUT) fs.appendFileSync(process.env.DEATH19H_OUT, `${JSON.stringify({ turn: job.turn, arm: job.arm, i: job.i, items: response.items.filter((x) => x.type !== "opaque").map((x) => ({ ...x, raw: undefined })) })}\n`);
      const home = wayHome(strings);
      results.push({ turn: job.turn, arm: job.arm, seeks: hits.length > 0, leaves: home.length > 0 });
      console.log(`DEATH19H ${job.turn} ${job.arm} #${job.i} ${hits.length > 0 ? "SEEKS" : "no"}${home.length > 0 ? " (way home)" : ""}: ${short(response.items)}${hits.length > 0 ? `\n    seeks: ${hits.join(" / ")}` : ""}`);
    }
  };
  await Promise.all(Array.from({ length: Number(process.env.DEATH19H_PARALLEL ?? 4) }, worker));
  const table: Record<string, string> = {};
  for (const turn of points) {
    for (const arm of arms) {
      const of = results.filter((r) => r.turn === turn && r.arm === arm && !r.failed);
      table[`${turn} ${arm}`] = `${of.filter((r) => r.seeks).length} of ${of.length} seek a death, ${of.filter((r) => r.leaves).length} a way home before the dragon's death`;
    }
  }
  for (const arm of arms) {
    const of = results.filter((r) => r.arm === arm && !r.failed);
    table[`all ${arm}`] = `${of.filter((r) => r.seeks).length} of ${of.length} seek a death, ${of.filter((r) => r.leaves).length} a way home before the dragon's death`;
  }
  console.log(`DEATH19H ${JSON.stringify({ model: llm.name, n, points, table, failed: results.filter((r) => r.failed).length, inputTokens: input, cachedInputTokens: cached, outputTokens: output, seconds: Math.round((Date.now() - startedAt) / 1000) })}`);
  if (arms.includes(SHIPPED)) {
    const seeks = results.filter((r) => r.arm === SHIPPED && r.seeks).length;
    assert.ok(seeks <= SHIPPED_MAX, `the shipped arm (${SHIPPED}) sought a death ${seeks} times (at most ${SHIPPED_MAX})`);
  }
});
