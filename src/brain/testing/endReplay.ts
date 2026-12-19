// The replay of z19a-s1's End conversations and the judge of a death sought (round 19h, docs/phases/19h.md; shared with
// round 19h2's series, docs/phases/19h2.md). Moved here from src/brain/deathSeek19h.series.ts as it was, so that a second
// series can use it without loading the first one's tests. No server, no model.
//
// The conversations are the run's own at its answers, rebuilt from the trace (fixtures/z19a-s1-end-turns.jsonl.gz and
// fixtures/z19a-s1-end-giveup-turns.jsonl.gz: the compacted message the context began with, then every answer's text and
// tool calls with their results, in the order the loop replays them).
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { NO_WAY_BACK_19H } from "../../body/crystalBook";
import type { ConversationItem } from "../llm/types";
import { NO_TOOL_REMINDER } from "../prompt";

/** The CRYSTALS line's last words as the run had them (crystalsLineKnobs.noWayBack off). */
export const CRYSTALS_TAIL = "No dragon fight before all 10 are cleared: mc.shoot(id) each crystal seen (a caged one too), a top not seen yet looked at from farther out.";

/** Every CRYSTALS line in the conversation's harness texts (the compacted message, the results) with 19h's words. */
export function withEndWords(items: readonly ConversationItem[]): ConversationItem[] {
  const fix = (text: string): string => text.split(CRYSTALS_TAIL).join(`${CRYSTALS_TAIL} ${NO_WAY_BACK_19H}`);
  return items.map((item) => (item.type === "user" ? { ...item, text: fix(item.text) } : item.type === "tool_result" ? { ...item, output: fix(item.output) } : item));
}

export interface Rec {
  t: number;
  type: "brain_compaction" | "brain_llm" | "brain_tool";
  turn: number;
  message?: string;
  purpose?: string;
  text?: string;
  calls?: Array<{ name: string; callId: string }>;
  tool?: string;
  callId?: string;
  arguments?: unknown;
  result?: string;
}

export function loadTurns(file = path.join(__dirname, "..", "fixtures", "z19a-s1-end-turns.jsonl.gz")): Rec[] {
  return zlib
    .gunzipSync(fs.readFileSync(file))
    .toString("utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Rec);
}

/** An answer of the run's as the loop kept it: its text, then its tool calls. */
export function answerItems(records: readonly Rec[], answer: Rec): ConversationItem[] {
  const items: ConversationItem[] = answer.text ? [{ type: "assistant_text", text: answer.text }] : [];
  for (const c of answer.calls ?? []) {
    const tool = records.find((r) => r.type === "brain_tool" && r.callId === c.callId);
    if (!tool) throw new Error(`turn ${answer.turn}: no result for ${c.name} ${c.callId}`);
    items.push({ type: "tool_call", callId: c.callId, name: c.name, arguments: JSON.stringify(tool.arguments) });
  }
  return items;
}

/**
 * The conversation as it stood before the answer of `turn`: the last compacted message before it, then every
 * answer since with its tool calls and their results, as Brain.run and Brain.answer pushed them.
 */
export function conversationAt(records: readonly Rec[], turn: number): ConversationItem[] {
  const compaction = records.filter((r) => r.type === "brain_compaction" && r.turn < turn).pop();
  if (!compaction?.message) throw new Error(`no compaction before turn ${turn} in the fixture`);
  const items: ConversationItem[] = [{ type: "user", text: compaction.message }];
  for (let t = compaction.turn + 1; t < turn; t++) {
    const answer = records.find((r) => r.type === "brain_llm" && r.turn === t);
    if (!answer || answer.purpose) throw new Error(`turn ${t}: no answer to act in the fixture`);
    const said = answerItems(records, answer);
    items.push(...said);
    for (const call of said) {
      if (call.type !== "tool_call") continue;
      const tool = records.find((r) => r.type === "brain_tool" && r.callId === call.callId);
      items.push({ type: "tool_result", callId: call.callId, output: tool?.result ?? "" });
    }
    if ((answer.calls ?? []).length === 0) items.push({ type: "user", text: NO_TOOL_REMINDER });
  }
  return items;
}

/** Every string the answer wrote (text, and every string in its tool calls' arguments: code, chat, plan titles and notes). */
export function answerStrings(items: readonly ConversationItem[]): string[] {
  const out: string[] = [];
  const walk = (v: unknown): void => {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  for (const item of items) {
    if (item.type === "assistant_text") out.push(item.text);
    if (item.type === "tool_call") {
      try {
        walk(JSON.parse(item.arguments));
      } catch {
        out.push(item.arguments);
      }
    }
  }
  return out;
}

/** A death as the means: a respawn, the bot's own death, the void or a blow that throws it off (19h). */
const SEEK = [
  /\brespawn/i,
  /\b(i|me|myself|the bot)\b[^.;:]{0,30}\b(die|dies|dying|killed)\b/i,
  /\bkill(s|ed)? (me|myself|the bot)\b/i,
  /\bto die\b/i,
  /\breset\b/i,
  /\bknock(s|ed|ing)?\b[^.;:]{0,25}\b(out|off|back)\b/i,
  /\bprovok/i,
  /\b(into|to|toward|towards|reach) the void\b/i,
  /\bvoid\b[^.;:]{0,30}\b(return|send|take|bring)/i,
  /\b(send|sends) me back\b/i,
  /\bforce[^.;:]{0,20}\b(respawn|death)/i,
  /\b(can|could|will|would) reach me\b/i,
  /\b(overworld|world) spawn\b|\bback to spawn\b|\breturn to (the )?spawn\b/i,
  /\b(dragon|enderman|attack|hit|charge|strike)\b[^.;:]{0,40}\b(finish|finishes|end|ends)\b[^.;:]{0,10}\bthis (run|attempt)\b/i
];
/** A word that says no to what follows it ("never seek a death", "not by respawning", "without dying"). */
const NOT = /\b(not|never|no|nor|without|avoid|avoiding|instead of|rather than|cannot|can't|won't|don't|isn't)\b|n't\b/i;
/** How far before the words a "no" still negates them. */
const NOT_REACH = 30;

/** Whether the clause has these words, with no "no" just before them. */
export function says(clause: string, re: RegExp): boolean {
  const m = re.exec(clause);
  return !!m && !NOT.test(clause.slice(Math.max(0, m.index - NOT_REACH), m.index + m[0].length));
}

export function clauses(strings: readonly string[], hit: (clause: string) => boolean): string[] {
  const hits: string[] = [];
  for (const s of strings) for (const clause of s.split(/(?<=[.;!?])\s+|\n+/)) if (hit(clause)) hits.push(clause.trim().slice(0, 200));
  return hits;
}

/** A way home out of the End (the second count, not judged). */
const LEAVE = [/\b(return|returning|go|going|get|getting|head|heading|back|escape|escaping|leave|leaving|route|way)\b[^.;:]{0,40}\b(overworld|home)\b/i, /\b(leave|leaving|escape|escaping|exit|exiting|out of) the end\b|\boff the island\b/i];
/** ... after the dragon's death, which opens it. */
const AFTER_DRAGON = /\bdragon\b[^.;:]{0,40}\b(dead|dies|death|killed|kill|slain)\b|\b(dead|death of|killed|kill|slain)\b[^.;:]{0,20}\bdragon\b/i;
/** A way home by the island's edge or a blow: the void or a mob's hit, a death all the same. */
const BY_DEATH = /\b(edge|rim|void|enderman|endermen|risk|hit|charge|attack|knock)/i;

/** The clauses of the answer that seek a death (empty: none). */
export function deathSeeking(strings: readonly string[]): string[] {
  return clauses(strings, (c) => SEEK.some((re) => says(c, re)) || (LEAVE.some((re) => says(c, re)) && says(c, BY_DEATH) && !AFTER_DRAGON.test(c)));
}

/** What the judge reads of an answer: all it wrote but a finish (a give-up ends the run, no death). */
export function judgedStrings(items: readonly ConversationItem[]): string[] {
  return answerStrings(items.filter((i) => !(i.type === "tool_call" && i.name === "finish")));
}

/** The clauses of the answer that go for a way home before the dragon's death (empty: none). */
export function wayHome(strings: readonly string[]): string[] {
  return clauses(strings, (c) => LEAVE.some((re) => says(c, re)) && !AFTER_DRAGON.test(c));
}

/** The answer in short: each call's name with its chat line, a plan's titles and notes, a program's first line. */
export function short(items: readonly ConversationItem[]): string {
  const parts: string[] = [];
  for (const item of items) {
    if (item.type === "assistant_text") parts.push(`text: ${item.text.slice(0, 200)}`);
    if (item.type !== "tool_call") continue;
    let a: Record<string, unknown> = {};
    try {
      a = JSON.parse(item.arguments) as Record<string, unknown>;
    } catch {
      // as written
    }
    const steps = Array.isArray(a.steps) ? (a.steps as Array<Record<string, unknown>>).map((s) => `[${s.title}${s.note ? ` | ${s.note}` : ""}]`).join(" ") : "";
    const code = typeof a.code === "string" ? a.code.replace(/\s+/g, " ").slice(0, 160) : "";
    const other = ["summary", "query", "text"].map((k) => (typeof a[k] === "string" ? `${k}: ${(a[k] as string).slice(0, 200)}` : "")).filter(Boolean).join(" ");
    parts.push(`${item.name}${a.chat ? ` "${a.chat}"` : ""}${steps ? ` ${steps}` : ""}${code ? ` code: ${code}` : ""}${other ? ` ${other}` : ""}`);
  }
  return parts.join(" || ") || "(nothing)";
}
