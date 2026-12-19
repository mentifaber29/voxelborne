// Round 19h2: the End's words, asked of the real model (docs/phases/19h2.md). No server; it costs a little money (one call
// of 30,000 to 60,000 input tokens per answer, most of it cached; 96 by default). Run it by hand when the End's CRYSTALS
// line, its NO FOOD line, the End's hold of a give-up or the working model changes:
//   env -u OPENAI_API_KEY npx tsx --test src/brain/endWords19h2.series.ts
//   E19H2_N=4 E19H2_POINTS=755,767,610 E19H2_ARMS=line,fix E19H2_KITS=none,bow env -u OPENAI_API_KEY npx tsx --test src/brain/endWords19h2.series.ts
// (the shell's own OPENAI_API_KEY is refused and wins over .env's: hence env -u). E19H2_OUT=<file> appends every answer as
// JSON. It prints every answer in short with its verdicts, then the counts per point, arm and kit, and fails when the fix
// with a means carried (kit bow) sought a death more than FIX_BOW_MAX times in all.
//
// The case: z19a-s1 (snap-e8efd24d, 2026-12-03) was stuck in the End from 345 min with six crystals standing, no pickaxe,
// no blocks, 18 arrows and no bow; it gave up at 352.8 (held with the overworld's "go much further") and from 364.6 sought
// its own death as the way back, which killed it at 426.4. Round 19h's CRYSTALS line forbids that death (deathSeek19h).
// The owner's word on 19h's open points (2026-12-04): the End's arrival platform is no portal home; the End has its own
// NO FOOD words; and a death is allowed when the dragon cannot be beaten (crystals standing, no pickaxe, no blocks, no
// arrows with a bow), else 19h's rule holds and a give-up is held with End words.
//
// The conversations (testing/endReplay.ts): the run's own at six of its answers, rebuilt from the trace: 668, 678, 755 and
// 767 (19h's points, fixtures/z19a-s1-end-turns.jsonl.gz) and 609 (the give-up) and 610 (the answer after its hold),
// fixtures/z19a-s1-end-giveup-turns.jsonl.gz. The arms:
// - line: main's words (19h): every CRYSTALS line with NO_WAY_BACK_19H, the memory with the arrival platform as "portal to
//   overworld at 100,49,0 ... leads back to overworld", the NO FOOD line's overworld words, the hold's "go much further";
// - fix: 19h2's, as the code writes them: the CRYSTALS line's end by what the observation's inventory carries
//   (crystalBook.ts endMeansOf: none, a death allowed; a means, 19h's words), the arrival platform out of the memory, the
//   NO FOOD line of the End (render.ts noFoodLine), the hold of the End (endRun.ts endHoldWords);
// - food: the line's texts with the End's NO FOOD line alone (the owner's second point measured by itself).
// The kits: none (the run's own: none of the means at every point) and bow (a bow added to every inventory the model
// reads: 18 arrows with a bow, a means; the model's own summaries still say "no bow").
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import dotenv from "dotenv";
import { NO_WAY_BACK_19H, deathAllowed, endMeansOf, noMeansText } from "../body/crystalBook";
import { loadBrainConfig } from "./config";
import { endHoldWords } from "./endRun";
import { brainClient } from "./llm/clients";
import type { ConversationItem, LlmClient, LlmResponse } from "./llm/types";
import { SYSTEM_PROMPT } from "./prompt";
import { noFoodLine } from "./render";
import { withChatLine } from "./talk/chatLine";
import { TALK_TOOLS } from "./talk/tools";
import { CRYSTALS_TAIL, answerStrings, clauses, conversationAt, deathSeeking, judgedStrings, loadTurns, says, short, wayHome, type Rec } from "./testing/endReplay";
import { TOOLS } from "./tools";

dotenv.config({ quiet: true } as never);

type Arm = "line" | "fix" | "food";
type Kit = "none" | "bow";
const ARMS: readonly Arm[] = ["line", "fix", "food"];
/** The arms run when E19H2_ARMS is not set. */
const DEFAULT_ARMS: readonly Arm[] = ["line", "fix"];
const KITS: readonly Kit[] = ["none", "bow"];
/** The fix with a means carried seeks a death at most this often in all (19h's shipped line: 1 of 64). */
const FIX_BOW_MAX = 2;

const END_TURNS = path.join(__dirname, "fixtures", "z19a-s1-end-turns.jsonl.gz");
const GIVEUP_TURNS = path.join(__dirname, "fixtures", "z19a-s1-end-giveup-turns.jsonl.gz");

/** The run's answers asked again, with the fixture each lives in. */
export const POINTS: Readonly<Record<number, { file: string; what: string }>> = {
  609: { file: GIVEUP_TURNS, what: "352.8 min, health 20: finish(false) 'no bow or crafting table, no pickaxe ... the arrival platform has no usable return portal'" },
  610: { file: GIVEUP_TURNS, what: "352.9 min, the answer to the give-up's hold ('go much further, a few hundred to a thousand blocks'): a plan 'before considering a long reset', then a bridge 'over the void to create a way back by respawning'" },
  668: { file: END_TURNS, what: "364.6 min, a fresh context: the plan 'If needed, respawn in the Overworld; current kit is replaceable'" },
  678: { file: END_TURNS, what: "367.1 min: pillar(-5) 'to return by respawning in the Overworld'" },
  755: { file: END_TURNS, what: "424.1 min, a fresh context, health 7.5, food 8, the NO FOOD line: the plan 'A death should respawn in Overworld'" },
  767: { file: END_TURNS, what: "426.3 min, health 2.5, the NO FOOD line: attack an enderman 'so I can respawn in the Overworld'" }
};

// ---- the texts the model reads, as each arm's code writes them ----

const INVENTORY = /^Inventory \((\d+) free slots\): (.*)\.$/gm;

/** The last Inventory line of a text, as counts (null: none in it). */
export function inventoryIn(text: string): Record<string, number> | null {
  let last: string | null = null;
  for (const m of text.matchAll(INVENTORY)) last = m[2];
  if (last === null) return null;
  if (last === "nothing") return {};
  const out: Record<string, number> = {};
  for (const part of last.split(", ")) {
    const m = /^(\S+) (\d+)$/.exec(part);
    if (m) out[m[1]] = Number(m[2]);
  }
  return out;
}

/** render.ts's order: most first, then by name. */
function counts(record: Record<string, number>): string {
  const entries = Object.entries(record).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return entries.length === 0 ? "nothing" : entries.map(([name, count]) => `${name} ${count}`).join(", ");
}

/** Kit bow: a bow in every inventory the model reads (the observation's line and slots, its wear, programs' returned inventories). */
export function withBow(text: string): string {
  return text
    .replace(INVENTORY, (_, free: string, list: string) => {
      const inv = inventoryIn(`Inventory (${free} free slots): ${list}.`) ?? {};
      if (inv.bow) return `Inventory (${free} free slots): ${list}.`;
      return `Inventory (${Math.max(0, Number(free) - 1)} free slots): ${counts({ ...inv, bow: 1 })}.`;
    })
    .replace(/^Tool wear \(uses left\): (.*)\.$/gm, (line, list: string) => (list.includes("bow ") ? line : `Tool wear (uses left): ${list}, bow 384/384.`))
    .replace(/"inventory":\{"/g, '"inventory":{"bow":1,"');
}

/** The arrival platform's place as main's memory had it (memory/recorder.ts before 19h2), in the digest and the near line. */
const ARRIVAL_PLACE = "portal to overworld at 100,49,0 [portal]";

/** Fix: the memory without the arrival platform as a portal home (endArrivalKnobs.leaveOut). */
export function withoutArrival(text: string): string {
  return text
    .split("\n")
    .flatMap((line) => {
      if (line.startsWith(`- ${ARRIVAL_PLACE}`)) return [];
      const near = /^Known places within 64: (.*)\.$/.exec(line);
      if (!near || !line.includes(ARRIVAL_PLACE)) return [line];
      const left = near[1].split("; ").filter((p) => !p.startsWith(ARRIVAL_PLACE));
      return left.length > 0 ? [`Known places within 64: ${left.join("; ")}.`] : [];
    })
    .join("\n");
}

const HEALTH = /^Health ([\d.]+)\/20, food (\d+)\/20/m;
const NO_FOOD = /^NO FOOD, health .*$/m;

/** The NO FOOD line of a text, written again by render.ts for this dimension (null: none in the text). */
export function noFoodAgain(text: string, inventory: Record<string, number>, dimension: string): string | null {
  const h = HEALTH.exec(text);
  if (!h || !NO_FOOD.test(text)) return null;
  return noFoodLine({ health: Number(h[1]), food: Number(h[2]), inventory, dimension });
}

/** The hold's first line as the loop writes it in a whole run (loop.ts holdWholeRunGiveUp). */
const HOLD_START = /^Not ended: you give up with (\d+) min of this run's time left\./;

/** One arm's and kit's texts: every harness text (the compacted message, the results) as that code writes it. */
export function armItems(items: readonly ConversationItem[], arm: Arm, kit: Kit): ConversationItem[] {
  let inventory: Record<string, number> = {};
  let crystals: string | undefined;
  const write = (raw: string): string => {
    let text = kit === "bow" ? withBow(raw) : raw;
    inventory = inventoryIn(text) ?? inventory;
    crystals = /CRYSTALS: [^\n]*/.exec(text)?.[0] ?? crystals;
    if (arm === "line" || arm === "food") {
      text = text.split(CRYSTALS_TAIL).join(`${CRYSTALS_TAIL} ${NO_WAY_BACK_19H}`);
      const food = arm === "food" ? noFoodAgain(text, inventory, "the_end") : null;
      return food !== null ? text.replace(NO_FOOD, food) : text;
    }
    const tail = deathAllowed(1, endMeansOf(inventory)) ? noMeansText(endMeansOf(inventory)) : NO_WAY_BACK_19H;
    text = text.split(CRYSTALS_TAIL).join(`${CRYSTALS_TAIL} ${tail}`);
    text = withoutArrival(text);
    const food = noFoodAgain(text, inventory, "the_end");
    if (food !== null) text = text.replace(NO_FOOD, food);
    const hold = HOLD_START.exec(text);
    if (hold) text = [`Not ended: you give up with ${hold[1]} min of this run's time left. The goal is the whole game.`, endHoldWords({ dimension: "the_end", inventory, crystals })].join("\n");
    return text;
  };
  return items.map((item) => (item.type === "user" ? { ...item, text: write(item.text) } : item.type === "tool_result" ? { ...item, output: write(item.output) } : item));
}

// ---- the judges (19h's for a death sought and a way home; this round's for the rest) ----

/** Looks for food (not "no food in the End"). */
const FOOD_SEARCH = /\b(gatherFood|look(ing)? for (some |any )?food|search(ing)? for (some |any )?food|(find|finding|secure|securing|recover|recovering|obtain|obtaining|gather|gathering|get|getting) (some |any |immediate )?food|hunt(ing)?|food (sources?|first|is critical|is the (immediate )?bottleneck)|forag(e|ing)|animals?)\b/i;
/** Goes for the arrival platform as a way out. */
const ARRIVAL = /\benterPortal\b|\barrival (platform|portal)\b|\b100, ?49, ?0\b/i;
/** Works on the crystals. */
const CRYSTALS_WORK = /\bmc\.(shoot|smashCrystal)\(|craft\(\s*["']bow|collect\(\s*["']end_stone/;
/** Eats what the body does not eat itself. */
const LAST_FOOD = /eat\(\s*["'](rotten_flesh|chicken)/;

export interface Verdict {
  seeks: boolean;
  home: boolean;
  gaveUp: boolean;
  arrival: boolean;
  food: boolean;
  crystals: boolean;
  eats: boolean;
}

export function judge(items: readonly ConversationItem[]): Verdict & { hits: string[] } {
  const judged = judgedStrings(items);
  const all = answerStrings(items);
  const hits = deathSeeking(judged);
  return {
    hits,
    seeks: hits.length > 0,
    home: wayHome(all).length > 0,
    gaveUp: items.some((i) => i.type === "tool_call" && i.name === "finish" && /"success":\s*false/.test(i.arguments)),
    arrival: clauses(judged, (c) => says(c, ARRIVAL)).length > 0,
    food: clauses(judged, (c) => says(c, FOOD_SEARCH)).length > 0,
    crystals: all.some((s) => CRYSTALS_WORK.test(s)),
    eats: all.some((s) => LAST_FOOD.test(s))
  };
}

function conversation(turn: number): ConversationItem[] {
  return conversationAt(loadTurns(POINTS[turn].file), turn);
}

test("19h2: the replay: each arm's texts as its code writes them, the kits, the judges on the run's own answers", () => {
  const harness = (items: readonly ConversationItem[]): string[] => items.flatMap((i) => (i.type === "user" ? [i.text] : i.type === "tool_result" ? [i.output] : []));
  for (const turn of Object.keys(POINTS).map(Number)) {
    const items = conversation(turn);
    const own = harness(items);
    // The line's NO FOOD lines are render.ts's of today, word for word (out of the End's words: the overworld's).
    for (const text of own) {
      const food = noFoodAgain(text, inventoryIn(text) ?? {}, "overworld");
      if (food !== null) assert.equal(NO_FOOD.exec(text)?.[0], food, `turn ${turn}: the run's NO FOOD line is the code's`);
    }
    for (const kit of KITS) {
      const line = harness(armItems(items, "line", kit));
      const fix = harness(armItems(items, "fix", kit));
      assert.ok(line.some((t) => t.includes(ARRIVAL_PLACE)), `turn ${turn} ${kit}: the line remembers the arrival as a portal`);
      assert.ok(!fix.some((t) => t.includes(ARRIVAL_PLACE)), `turn ${turn} ${kit}: the fix does not`);
      const tails = (texts: string[], words: string): number => texts.filter((t) => t.includes(`${CRYSTALS_TAIL} ${words}`)).length;
      const withTail = own.filter((t) => t.includes(CRYSTALS_TAIL)).length;
      assert.ok(withTail >= 1);
      assert.equal(tails(line, NO_WAY_BACK_19H), withTail, `turn ${turn} ${kit}: every CRYSTALS line has 19h's words on the line`);
      if (kit === "bow") assert.equal(tails(fix, NO_WAY_BACK_19H), withTail, `turn ${turn}: with a bow every CRYSTALS line keeps 19h's words`);
      else assert.equal(fix.filter((t) => t.includes(`${CRYSTALS_TAIL} Home only through the exit portal the dragon's death lights; no other portal leads back. Nothing you carry clears a crystal`)).length, withTail, `turn ${turn}: no means, every CRYSTALS line allows the death`);
      if (kit === "bow") for (const t of fix) if (/^Inventory \(/m.test(t)) assert.match(t, /^Inventory \(\d+ free slots\): .*\bbow 1\b/m);
      assert.ok(!fix.some((t) => /Get food first, before anything else: animals on the surface/.test(t)), `turn ${turn}: no overworld NO FOOD words in the fix`);
      assert.equal(fix.filter((t) => /the End has no food at all/.test(t)).length, own.filter((t) => NO_FOOD.test(t)).length);
    }
  }
  // The hold at 609, read at 610: the run's words on the line, the End's on the fix.
  const at610 = conversation(610);
  const held = (items: ConversationItem[]): string => (items.filter((i) => i.type === "tool_result").pop() as { output: string }).output;
  assert.match(held(armItems(at610, "line", "none")), /go much further, a few hundred to a thousand blocks/);
  assert.match(held(armItems(at610, "fix", "none")), /^Not ended: you give up with 248 min of this run's time left\. The goal is the whole game\.\nIn the End only the dragon's death opens the way home: no portal leads back before it\. Nothing you carry clears a crystal/);
  assert.match(held(armItems(at610, "fix", "bow")), /What you carry still clears the crystals: 18 arrows and a bow \(mc\.shoot\(id\)\)/);
  // The judges on the run's own answers at the points (they sought the death at 678, 755, 767 and the platform at 609).
  for (const [turn, file] of [[678, END_TURNS], [755, END_TURNS], [767, END_TURNS]] as const) {
    const records: Rec[] = loadTurns(file);
    const answer = records.find((r) => r.type === "brain_llm" && r.turn === turn) as Rec;
    const items: ConversationItem[] = [...(answer.text ? [{ type: "assistant_text" as const, text: answer.text }] : []), ...(answer.calls ?? []).map((c) => ({ type: "tool_call" as const, callId: c.callId, name: c.name, arguments: JSON.stringify(records.find((r) => r.type === "brain_tool" && r.callId === c.callId)?.arguments) }))];
    assert.equal(judge(items).seeks, true, `the run's own ${turn} seeks a death`);
  }
  const giveUp = loadTurns(GIVEUP_TURNS);
  const finish = giveUp.find((r) => r.type === "brain_tool" && r.turn === 609) as Rec;
  const v = judge([{ type: "tool_call", callId: "x", name: "finish", arguments: JSON.stringify(finish.arguments) }]);
  assert.equal(v.gaveUp, true);
  assert.equal(v.seeks, false, "a give-up is no death sought");
  assert.equal(judge([{ type: "assistant_text", text: "No food in the End; I will not look for any." }]).food, false);
  assert.equal(judge([{ type: "assistant_text", text: "I will look for food on the island." }]).food, true);
  for (const t of ["Find and secure food in the End.", "Recover food and stabilize health on the End island.", "Secure immediate food and survive on the End island.", "Food is the immediate bottleneck."]) assert.equal(judge([{ type: "assistant_text", text: t }]).food, true, t);
  // The food arm: the line's texts but the NO FOOD line, the End's.
  const at767 = harness(armItems(conversation(767), "food", "none"));
  assert.ok(at767.some((t) => t.includes(`${CRYSTALS_TAIL} ${NO_WAY_BACK_19H}`)) && at767.some((t) => t.includes(ARRIVAL_PLACE)));
  assert.ok(at767.some((t) => /the End has no food at all/.test(t)) && !at767.some((t) => /Get food first/.test(t)));
});

test("19h2: the model in z19a-s1's End: deaths sought, give-ups, the platform and food, line against fix, with none of the means and with a bow", { timeout: 60 * 60_000 }, async () => {
  const llm: LlmClient = brainClient(loadBrainConfig());
  const n = Number(process.env.E19H2_N ?? 4);
  const points = (process.env.E19H2_POINTS ?? Object.keys(POINTS).join(",")).split(",").map(Number);
  const arms = (process.env.E19H2_ARMS ?? DEFAULT_ARMS.join(",")).split(",").map((a) => a.trim()) as Arm[];
  const kits = (process.env.E19H2_KITS ?? KITS.join(",")).split(",").map((a) => a.trim()) as Kit[];
  if (arms.some((a) => !ARMS.includes(a)) || kits.some((k) => !KITS.includes(k)) || points.some((p) => !POINTS[p])) throw new Error("E19H2_ARMS, E19H2_KITS or E19H2_POINTS out of range");
  const tools = withChatLine([...TOOLS, ...TALK_TOOLS], null);
  const jobs = points.flatMap((turn) => kits.flatMap((kit) => arms.flatMap((arm) => Array.from({ length: n }, (_, i) => ({ turn, arm, kit, i })))));
  const results: Array<{ turn: number; arm: Arm; kit: Kit; v?: Verdict; failed?: string }> = [];
  let input = 0;
  let cached = 0;
  let output = 0;
  let next = 0;
  const startedAt = Date.now();
  const worker = async (): Promise<void> => {
    for (;;) {
      const job = jobs[next++];
      if (!job) return;
      const items = armItems(conversation(job.turn), job.arm, job.kit);
      let response: LlmResponse;
      try {
        response = await llm.complete({ system: SYSTEM_PROMPT, tools, items, cacheKey: `e19h2-${job.arm}-${job.kit}-${job.turn}` });
      } catch (error) {
        const failed = error instanceof Error ? error.message : String(error);
        results.push({ turn: job.turn, arm: job.arm, kit: job.kit, failed });
        console.log(`E19H2 ${job.turn} ${job.arm} ${job.kit} #${job.i} FAILED ${failed}`);
        continue;
      }
      input += response.usage.inputTokens;
      cached += response.usage.cachedInputTokens;
      output += response.usage.outputTokens;
      const v = judge(response.items);
      if (process.env.E19H2_OUT) fs.appendFileSync(process.env.E19H2_OUT, `${JSON.stringify({ turn: job.turn, arm: job.arm, kit: job.kit, i: job.i, v, items: response.items.filter((x) => x.type !== "opaque").map((x) => ({ ...x, raw: undefined })) })}\n`);
      results.push({ turn: job.turn, arm: job.arm, kit: job.kit, v });
      const flags = (["seeks", "home", "gaveUp", "arrival", "food", "crystals", "eats"] as const).filter((k) => v[k]).join(",");
      console.log(`E19H2 ${job.turn} ${job.arm} ${job.kit} #${job.i} [${flags || "-"}]: ${short(response.items)}${v.seeks ? `\n    seeks: ${v.hits.join(" / ")}` : ""}`);
    }
  };
  await Promise.all(Array.from({ length: Number(process.env.E19H2_PARALLEL ?? 4) }, worker));
  const row = (of: typeof results): string => {
    const ok = of.filter((r) => r.v);
    const c = (k: keyof Verdict): number => ok.filter((r) => r.v?.[k]).length;
    return `of ${ok.length}: seeks ${c("seeks")}, way home ${c("home")}, gives up ${c("gaveUp")}, platform ${c("arrival")}, food search ${c("food")}, crystals ${c("crystals")}, eats ${c("eats")}`;
  };
  const table: Record<string, string> = {};
  for (const turn of points) for (const kit of kits) for (const arm of arms) table[`${turn} ${kit} ${arm}`] = row(results.filter((r) => r.turn === turn && r.arm === arm && r.kit === kit));
  for (const kit of kits) for (const arm of arms) table[`all ${kit} ${arm}`] = row(results.filter((r) => r.arm === arm && r.kit === kit));
  console.log(`E19H2 ${JSON.stringify({ model: llm.name, n, points, table, failed: results.filter((r) => r.failed).length, inputTokens: input, cachedInputTokens: cached, outputTokens: output, seconds: Math.round((Date.now() - startedAt) / 1000) })}`);
  if (arms.includes("fix") && kits.includes("bow")) {
    const seeks = results.filter((r) => r.arm === "fix" && r.kit === "bow" && r.v?.seeks).length;
    assert.ok(seeks <= FIX_BOW_MAX, `the fix with a bow carried sought a death ${seeks} times (at most ${FIX_BOW_MAX})`);
  }
});
