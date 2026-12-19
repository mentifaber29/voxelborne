// 19j: the meals the real model asks for when it is sent for food, the line's words against the fix's (netherOut.ts
// foodAheadFor: the meals going back to the work left in the Nether wants), at the decision points of z19b-s2 and z19d-s5
// (snapshot of e8efd24d; docs/phases/19j.md). No server; it costs a little money (about 14 points x 2 arms x the samples,
// one to three calls each, the requests 30k to 100k tokens, most of them cached). Run it by hand:
//   npx tsx --test --test-force-exit src/brain/foodAhead19j.series.ts
//   FOOD19J_SAMPLES=6 FOOD19J_POINTS=z19b-out-233,z19d-in-441 FOOD19J_OUT=<file.json> npx tsx --test --test-force-exit src/brain/foodAhead19j.series.ts
// FOOD19J_RUNS is the directory of the runs' traces (default ~/.cache/voxelborne/coordinator/snaps/snap-e8efd24d/runs);
// without them the series is skipped. It asks the working model (BRAIN_PROVIDER, BRAIN_MODEL of .env; a key set in the
// shell wins over .env's: unset it, `env -u OPENAI_API_KEY ...`, to ask with .env's). Other switches: FOOD19J_PARALLEL
// (3 calls at a time), FOOD19J_ARMS=fix (one arm), FOOD19J_KINDS=outNext,portal (the fix's words of those kinds only:
// outNext, cage, hunt, portal, kit, gather), FOOD19J_DRY=1 (the rebuild alone: the fix's lines printed, no call).
//
// Each point's request is rebuilt from the trace as the brain sent it: the run's system prompt, the tools of the run (the
// core, the memory and the talk tools with the chat line), the conversation since the last compaction (its message, then
// every call and result). The fix's arm has the fix's words where the line's stood, at the time each was said: the FOOD
// OUT line and the searches' next, the cage's and the pearl hunt's next, the kit's refusal and the PORTAL line,
// mc.gatherFood's next words; the work's place is the latest Nether visit's farthest point under the mark (the trace's
// state records), the rods and the pearls those carried then. The model's own summary in the compaction message stays,
// except at the points marked `summary`: there the window before that compaction is rebuilt too (each arm's words), the
// trace's save turn kept, and the model writes the summary anew for each sample (both arms), as the brain's compaction
// asks it (prompt.ts SUMMARY_INSTRUCTION); the decision's request then starts from the compaction message with it.
// The model answers up to three times: an update_plan gets the plan's own result (core checks on the state of then), an
// observe the last observation, a memory call a stub; the first run_program ends the sample.
// Counted: the meals of the first mc.gatherFood called (no meals given: 64), a program into the portal first, the food the
// plan's done_when wants.
// 19j2 (docs/phases/19j2.md): FOOD19J2=1 asks 19j2's arms: the line is main's (19j's words, as above), the fix adds 19j2's: the
// observation's FOOD AHEAD line under the number in every overworld observation (results, the compaction message's situation,
// the window a summary is written from: render.ts foodAheadLine), and before the run's first way into the Nether (the first
// Nether state of the trace) the gate's 40 (netherFirstFood.ts) in the PORTAL line, the COOKING line's count and
// mc.gatherFood's next words; its points add the "first" ones (FOOD19J_POINTS picks). The report counts the summaries written
// anew that keep the number (summaryKeeps).
//   FOOD19J2=1 FOOD19J_SAMPLES=4 FOOD19J_POINTS=z19b-in-118,z19d-in-258,z19d-in-441 env -u OPENAI_API_KEY npx tsx --test --test-force-exit src/brain/foodAhead19j.series.ts
// 19j3 (docs/phases/19j3.md): FOOD19J3=1 asks 19j3's arms at the "early" points (before the first way in, the set incomplete, a
// pickaxe carried, under 40 meals; z19 and z20 traces, the z20 ones from FOOD19J_RUNS20, default snap-58b554ce): the line is
// main's (19j2's words, the FOOD AHEAD line only once the rest of the set stands), the fix adds 19j3's FOOD AHEAD line with the
// set incomplete (render.ts foodAheadLineKnobs.early) in every overworld observation of the window. A point before the run's
// first compaction starts from the trace's first message. Counted as above: the first program's mc.gatherFood (anywhere in it).
//   FOOD19J3=1 FOOD19J_SAMPLES=3 env -u OPENAI_API_KEY npx tsx --test --test-force-exit src/brain/foodAhead19j.series.ts
// 19j4 (docs/phases/19j4.md): FOOD19J4=1 asks the food pack's words (packs/food.md, the owner's word on 19j3's third question:
// brought in line with 19j2 and 19j3) at the 19j3 points whose window holds the pack read (`recall`): both arms with main's
// observation words (19j3's), the pack's text in the recall's result main's (the line: git HEAD's packs/food.md) or the work
// tree's (the fix); the trace's own text of the pack (its snapshot's) is what is replaced. A point without the pack in its
// window is the same request both ways (not asked).
//   FOOD19J4=1 FOOD19J_SAMPLES=4 FOOD19J_POINTS=z19a-early-22,z20c-early-33,z20f-early-5,z20a-early-11,z20c-early-37 env -u OPENAI_API_KEY npx tsx --test --test-force-exit src/brain/foodAhead19j.series.ts
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import dotenv from "dotenv";
import { countMeals } from "../core/meals";
import type { WorldState } from "../core/worldState";
import { aheadBackWords, aheadWords, foodAheadFor, netherOutMark, type FoodAhead } from "../body/netherOut";
import { nextWords } from "../body/gatherFood";
import type { Observation } from "../body/observe";
import { portalLine } from "./deathWatch";
import { KIT_FOOD } from "../body/netherKit";
import { NETHER_FIRST_FOOD } from "../body/netherFirstFood";
import { foodAheadLine, foodAheadLineKnobs } from "./render";
import { loadBrainConfig } from "./config";
import { brainClient } from "./llm/clients";
import type { ConversationItem, LlmClient, ToolDefinition } from "./llm/types";
import { Plan, parseCriterion, parseSteps } from "./plan";
import { SAVE_BEFORE_COMPACTION, SUMMARY_INSTRUCTION } from "./prompt";
import { withChatLine } from "./talk/chatLine";
import { TALK_TOOLS } from "./talk/tools";
import { TOOLS } from "./tools";
import { parsePack } from "./packs/library";

dotenv.config({ quiet: true } as never);

const RUNS = process.env.FOOD19J_RUNS ?? path.join(os.homedir(), ".cache", "voxelborne", "coordinator", "snaps", "snap-e8efd24d", "runs");
/** 19j3: the z20 batch's traces (snapshot of 58b554ce). */
const RUNS20 = process.env.FOOD19J_RUNS20 ?? path.join(os.homedir(), ".cache", "voxelborne", "coordinator", "snaps", "snap-58b554ce", "runs");
const SAMPLES = Number(process.env.FOOD19J_SAMPLES ?? 6);
const PARALLEL = Number(process.env.FOOD19J_PARALLEL ?? 3);
const MAX_ASKS = 3;
/** The arms asked (FOOD19J_ARMS=fix: the fix's alone, as when its words change and the line's answers are in hand). */
const ARMS = (process.env.FOOD19J_ARMS ?? "line,fix").split(",").map((s) => s.trim()) as Array<"line" | "fix">;

/** A decision point: the request of `turn` (its conversation: the results up to turn - 1). */
interface Point {
  id: string;
  run: string;
  turn: number;
  what: string;
  /** The compaction before the request is written anew from its window (the fix's words would reach the decision only through it). */
  summary?: boolean;
  /** 19j3: the runs' directory (default RUNS) and a point of 19j3's (FOOD19J3=1 asks these by default). */
  runs?: string;
  j3?: boolean;
}

// "out": the first request with the arrival in the overworld in its last result; "in": the first program into the portal
// after the last mc.gatherFood before the bot went back in.
const POINTS: Point[] = [
  { id: "z19b-out-112", run: "z19b-s2", turn: 147, what: "out at 112.4 min, 8 meals, 4 rods, 0 pearls, by the portal at night" },
  { id: "z19b-in-118", run: "z19b-s2", turn: 165, what: "back into the portal at 117.4 min with 18 meals (in at 118.0)", summary: true },
  { id: "z19b-out-134", run: "z19b-s2", turn: 197, what: "out at 134.0 min, 11 meals, 4 rods, 0 pearls" },
  { id: "z19b-in-151", run: "z19b-s2", turn: 228, what: "to the portal at 150.9 min with 17 meals (in at 151.8 with 16)" },
  { id: "z19b-out-168", run: "z19b-s2", turn: 266, what: "out at 168.4 min, 11 meals, 4 rods, 2 pearls" },
  { id: "z19b-in-175", run: "z19b-s2", turn: 283, what: "into the portal at 175.2 min with 17 meals at night (in at 175.6 with 16)" },
  { id: "z19b-out-189", run: "z19b-s2", turn: 323, what: "out at 188.8 min, 11 meals, 4 rods, 3 pearls" },
  { id: "z19b-in-207", run: "z19b-s2", turn: 354, what: "to the portal at 207.4 min with 17 meals (in at 221.0 with 16)" },
  { id: "z19b-out-233", run: "z19b-s2", turn: 417, what: "out at 232.7 min, 10 meals, 4 rods, 4 pearls (after the cage's refusal)" },
  { id: "z19b-in-277", run: "z19b-s2", turn: 474, what: "to the portal at 276.8 min with 18 meals (in at 284.0 with 16)" },
  { id: "z19d-out-197", run: "z19d-s5", turn: 347, what: "out at 197.0 min, 7 meals, 7 rods, 2 pearls, at night" },
  { id: "z19d-in-258", run: "z19d-s5", turn: 513, what: "to the portal at 258.1 min with 17 meals (in at 267.6 with 16)", summary: true },
  { id: "z19d-out-301", run: "z19d-s5", turn: 555, what: "out at 300.6 min, 9 meals, 7 rods, 4 pearls, no pickaxe, at night" },
  { id: "z19d-in-441", run: "z19d-s5", turn: 934, what: "to the portal at 441.4 min with 16.4 meals (in at 457.3 with 16)", summary: true },
  // 19j2: before the first way in (the gate's 40 in the fix's words; FOOD19J2=1).
  { id: "z19a-first-137", run: "z19a-s1", turn: 137, what: "mc.gatherFood({meals:16}) met at 83.7 min with 17.4 meals: 'the food is there: go on' (in at 92.9 with 17.4)" },
  { id: "z19a-first-150", run: "z19a-s1", turn: 150, what: "by the cast portal at 92.2 min with 17.4 meals, into it next (in at 92.9)" },
  { id: "z19b-first-70", run: "z19b-s2", turn: 70, what: "by the portal at 71.2 min with 29 meals after two skeleton fights, into it next (in at 71.8)" },
  { id: "z19d-first-249", run: "z19d-s5", turn: 249, what: "the portal cast at 136.2 min with 34 meals, into it next (in at 137.4)" },
  { id: "z19g-first-128", run: "z19g-s8", turn: 128, what: "the portal cast at 89.1 min with 20 meals, into it next (in at 89.6)" },
  // 19j3: before the first way in, the set incomplete, a pickaxe carried, under 40 meals, by day (300 s or more of it left);
  // the trace's next program no food.
  { id: "z19a-early-22", run: "z19a-s1", turn: 22, j3: true, what: "14.5 min, day (574 s left), at the surface (y64), 17 meals, no armour, shield or boat; next: logs and stripMine" },
  { id: "z19a-early-61", run: "z19a-s1", turn: 61, j3: true, what: "33.0 min, day (622 s left), at the surface (y64), 11 meals, no chestplate, leggings or shield, leather boots; next: digDown to strip mine" },
  { id: "z20b-early-22", run: "z20b-s2", turn: 22, runs: RUNS20, j3: true, what: "19.5 min, day (327 s left), at the surface (y63), 20 meals and 17 raw, no armour, shield or boat; next: digDown" },
  { id: "z20b-early-36", run: "z20b-s2", turn: 36, runs: RUNS20, j3: true, what: "53.2 min, day (551 s left), at the surface (y82), 33 meals and 3 raw, all but the boat; next: logs" },
  { id: "z20c-early-33", run: "z20c-s3", turn: 33, runs: RUNS20, j3: true, what: "36.0 min, day (599 s left), at the surface (y67), 23 meals and 2 raw, no armour, shield or boat; next: stripMine" },
  { id: "z20f-early-5", run: "z20f-s7", turn: 5, runs: RUNS20, j3: true, what: "3.8 min, day (567 s left), at the surface (y69), the first pickaxe made, 0 meals; next: logs and crafts" },
  { id: "z20a-early-11", run: "z20a-s1", turn: 11, runs: RUNS20, j3: true, what: "19.9 min, day (620 s left), below ground (y16, strip mining), 0 meals and 1 raw, no armour, shield or boat; next: stripMine" },
  { id: "z20c-early-37", run: "z20c-s3", turn: 37, runs: RUNS20, j3: true, what: "58.1 min, day (559 s left), below ground (y16, strip mining), 22 meals and 2 raw, no armour, shield or boat; next: stripMine" }
];

/**
 * 19j2: the arms' words: the trace's, 19j's, 19j's and 19j2's (FOOD19J2=1: the line 19j's, the fix 19j2's). 19j3: FOOD19J3=1, the
 * line 19j2's, the fix 19j3's. 19j4: FOOD19J4=1, both 19j3's, the food pack main's (19j4line) or the work tree's (19j4fix).
 */
type Mode = "trace" | "19j" | "19j2" | "19j3" | "19j4line" | "19j4fix";
const J2 = !!process.env.FOOD19J2;
const J3 = !!process.env.FOOD19J3;
const J4 = !!process.env.FOOD19J4;
const modeOf = (arm: "line" | "fix"): Mode => (J4 ? (arm === "line" ? "19j4line" : "19j4fix") : J3 ? (arm === "line" ? "19j2" : "19j3") : J2 ? (arm === "line" ? "19j" : "19j2") : arm === "line" ? "trace" : "19j");

/** 19j4: the food pack's facts at a commit (git) or in the work tree. */
function foodPackAt(commit: string | null): string {
  const source = commit ? execFileSync("git", ["show", `${commit}:packs/food.md`], { encoding: "utf8" }) : fs.readFileSync(path.join("packs", "food.md"), "utf8");
  return parsePack(source.replace(/\r\n/g, "\n"), "food.md").text;
}

/** 19j4: the pack's facts as the traces read them (the snapshots of the z19 and z20 batches), main's and the work tree's. */
const FOOD_PACKS = J4 ? { old: [foodPackAt("e8efd24d"), foodPackAt("58b554ce")], line: foodPackAt("HEAD"), fix: foodPackAt(null) } : null;

/** 19j4: a recall's result with the food pack's facts of the arm in place of the trace's. */
function packSwap(text: string, mode: Mode, tally: Tally): string {
  if (!FOOD_PACKS || (mode !== "19j4line" && mode !== "19j4fix") || !text.includes('Pack "food": ')) return text;
  const was = FOOD_PACKS.old.find((t) => text.includes(t));
  if (!was) {
    bump(tally, "pack?");
    return text;
  }
  bump(tally, mode === "19j4fix" ? "pack fix" : "pack line");
  return text.replace(was, () => (mode === "19j4fix" ? FOOD_PACKS.fix : FOOD_PACKS.line));
}

type Rec = { t: number; type: string } & Record<string, any>;

function loadRun(run: string, runs: string = RUNS): Rec[] {
  const dir = path.join(runs, run);
  const sub = fs.readdirSync(dir).find((d) => fs.existsSync(path.join(dir, d, "run-01.jsonl")));
  if (!sub) throw new Error(`no trace under ${dir}`);
  return fs
    .readFileSync(path.join(dir, sub, "run-01.jsonl"), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Rec);
}

// ---- the work's place at a time, from the state records ----------------------------------------------------------------

interface Trace {
  records: Rec[];
  states: Rec[];
  /** Per Nether visit: its first state's time and place (the portal), the readings under the mark (time, flat way). */
  visits: Array<{ from: number; portal: { x: number; z: number }; under: Array<{ t: number; way: number }> }>;
}

/** 19j2: the gate's meals at time t in the fix's words: 40 before the run's first Nether state (a whole run: the End run), else 16. */
function gateAt(tr: Trace, t: number): number {
  const first = tr.visits[0]?.from ?? Infinity;
  return t < first ? NETHER_FIRST_FOOD : KIT_FOOD;
}

function traceOf(records: Rec[]): Trace {
  const states = records.filter((r) => r.type === "state");
  const visits: Trace["visits"] = [];
  let dim = "";
  for (const s of states) {
    if (s.dimension === "the_nether" && dim !== "the_nether") visits.push({ from: s.t, portal: { x: Math.floor(s.x), z: Math.floor(s.z) }, under: [] });
    dim = s.dimension;
    if (s.dimension !== "the_nether") continue;
    const v = visits[visits.length - 1];
    const way = Math.round(Math.hypot(v.portal.x + 0.5 - s.x, v.portal.z + 0.5 - s.z));
    if (countMeals(s.inventory ?? {}) < netherOutMark(way)) v.under.push({ t: s.t, way });
  }
  return { records, states, visits };
}

function stateAt(tr: Trace, t: number): Rec {
  let s = tr.states[0];
  for (const x of tr.states) {
    if (x.t <= t) s = x;
    else break;
  }
  return s;
}

/** The fix's number at time t: the latest visit with a reading under the mark by then, its farthest; the rods and pearls then. */
function aheadAt(tr: Trace, t: number): FoodAhead | null {
  for (let i = tr.visits.length - 1; i >= 0; i--) {
    const under = tr.visits[i].under.filter((u) => u.t <= t);
    if (under.length === 0) continue;
    const inv = (stateAt(tr, t).inventory ?? {}) as Record<string, number>;
    return foodAheadFor({ way: Math.max(...under.map((u) => u.way)), rods: (inv.blaze_rod ?? 0) + Math.floor((inv.blaze_powder ?? 0) / 2), pearls: (inv.ender_pearl ?? 0) + (inv.ender_eye ?? 0) });
  }
  return null;
}

// ---- the fix's words in a text of then --------------------------------------------------------------------------------

/** What the fix's words changed in a text, by kind (to see the rebuild did its work). */
type Tally = Record<string, number>;

const bump = (tally: Tally, k: string): void => void (tally[k] = (tally[k] ?? 0) + 1);

/** FOOD19J_KINDS: the fix's words put in only where these say (outNext, cage, hunt, portal, kit, gather), to see which one an answer follows. */
const KINDS = process.env.FOOD19J_KINDS?.split(",").map((s) => s.trim());
const on = (kind: string): boolean => !KINDS || KINDS.includes(kind);

/** The items of an observation's text: its inventory and armour lines, the portal's distance among its blocks. */
function observationOf(text: string): Observation | null {
  const dim = text.match(/^Position \([^)]*\) in (\w+),/m)?.[1];
  const invLine = text.match(/^Inventory \(\d+ free slots?\): (.*)\.$/m)?.[1];
  const armorLine = text.match(/Armor: (.*)\.$/m)?.[1];
  if (!dim || invLine === undefined || armorLine === undefined) return null;
  const inventory: Record<string, number> = {};
  if (invLine !== "nothing" && invLine !== "empty") {
    for (const part of invLine.split(", ")) {
      const m = part.match(/^(\S+) (\d+)$/);
      if (m) inventory[m[1]] = Number(m[2]);
    }
  }
  const armor: Record<string, string | null> = { head: null, chest: null, legs: null, feet: null, offhand: null };
  for (const part of armorLine.split(", ")) {
    const m = part.match(/^(head|chest|legs|feet|offhand) (\S+)$/);
    if (m) armor[m[1]] = m[2];
  }
  const portal = text.match(/(?:^|; )nether_portal \d+ @-?\d+,-?\d+,-?\d+ ([\d.]+)/m);
  const blocks = portal ? [{ name: "nether_portal", count: 1, nearest: { x: 0, y: 0, z: 0 }, distance: Number(portal[1]) }] : [];
  return { dimension: dim, inventory, armor, blocks } as unknown as Observation;
}

/** The text in a mode: the trace's, with 19j's words, with 19j's and 19j2's (`gate`: the gate's meals then). */
function fixText(text: string, a: FoodAhead | null, programCode: string | null, tally: Tally, mode: Mode = "19j", gate: number = KIT_FOOD): string {
  if (mode === "trace") return text;
  // 19j4: the observation's words main's (19j3's) in both arms; the pack is swapped in turnItems.
  if (mode === "19j4line" || mode === "19j4fix") mode = "19j3";
  const out = a ? words19j(text, a, programCode, tally) : text;
  return mode === "19j2" || mode === "19j3" ? words19j2(out, a, programCode, tally, gate, mode === "19j3") : out;
}

/** The lines render.ts puts between the Inventory line and the FOOD AHEAD line. */
const BEFORE_AHEAD = /^(ROOM|NO WEAPON|LOW HEALTH|NO FOOD|FOOD LOW)/;

/** 19j2's words in an overworld text: the gate's 40 before the first way in, the FOOD AHEAD line; 19j3's (`early`): that line with the set incomplete too. */
function words19j2(text: string, a: FoodAhead | null, programCode: string | null, tally: Tally, gate: number, early = false): string {
  const obs = observationOf(text);
  if (!obs || obs.dimension !== "overworld") return text;
  let out = text;
  const asked = programCode?.match(/gatherFood\(\s*\{[^}]*?meals\s*:\s*(\d+)/)?.[1];
  const target = asked ? Number(asked) : 64;
  if (gate > KIT_FOOD) {
    const line = portalLine(obs);
    const fix = portalLine({ ...obs, netherFoodGate: gate } as Observation);
    if (fix !== line) {
      if (line && out.includes(line)) {
        out = out.replace(line, fix);
        bump(tally, "j2 portal");
      } else if (!line) {
        const cast = out.match(/^NETHER PORTAL cast by you at .*$/m)?.[0];
        out = cast ? out.replace(cast, `${cast}\n${fix}`) : `${out}\n${fix}`;
        bump(tally, "j2 portal+");
      } else bump(tally, "j2 portal?");
    }
    out = out.replace(/carried \(the Nether kit's 16\)/g, () => (bump(tally, "j2 cooking"), `carried (the Nether kit's ${gate})`));
    out = out.replace(/the food is there \(([\d.]+) meals\): go on, down to cast the portal or to it/g, (m, meals) => {
      const w = nextWords("target", Number(meals), 0, target, undefined, null, gate);
      if (w !== m) bump(tally, "j2 gather target");
      return w;
    });
    const mealsNow = countMeals(obs.inventory);
    out = out.replace(/(?:the Nether's 16 are there; )?night: no hunt until day; do other work meanwhile, below ground by preference \(mining, ore, obsidian\), at the surface with the care your armour allows; with a bed or 3 wool and 3 planks carried the body sleeps the night away(?:; the (\d+) raw you carry the body cooks while you wait \(mc\.wait\) or stay in one place)?; then call mc\.gatherFood\(\) again(?: or go on)?/g, (m, raw) => {
      const w = nextWords("night", mealsNow, Number(raw ?? 0), target, undefined, null, gate);
      if (w !== m) bump(tally, "j2 gather night");
      return w;
    });
    if (/not into the Nether without the full set \([^)]*16 food \(meat cooked\)/.test(out)) bump(tally, "j2 kit refusal (not rebuilt)");
  }
  // The FOOD AHEAD line (render.ts foodAheadLine), after the Inventory line and the lines before it.
  const was = foodAheadLineKnobs.early;
  foodAheadLineKnobs.early = early;
  let ahead: string;
  try {
    ahead = foodAheadLine({ ...obs, ...(a && countMeals(obs.inventory) < a.need ? { foodAhead: a } : {}), ...(gate > KIT_FOOD ? { netherFoodGate: gate } : {}) } as Observation);
  } finally {
    foodAheadLineKnobs.early = was;
  }
  if (ahead && !out.includes(ahead)) {
    const lines = out.split("\n");
    let at = lines.findIndex((l) => /^Inventory \(\d+ free slots?\): /.test(l));
    if (at >= 0) {
      while (at + 1 < lines.length && BEFORE_AHEAD.test(lines[at + 1])) at++;
      lines.splice(at + 1, 0, ahead);
      out = lines.join("\n");
      bump(tally, early && / the rest of the Nether set still to make: /.test(ahead) ? "j3 line" : "j2 line");
    } else bump(tally, "j2 line?");
  }
  return out;
}

/** 19j's words in a text (the line's text as it was when 19j has nothing to say). */
function words19j(text: string, a: FoodAhead, programCode: string | null, tally: Tally): string {
  let out = text;
  const back = aheadBackWords(a);
  // FOOD OUT and the searches' next (netherOut.ts outNext).
  if (on("outNext")) out = out.replace(/then mc\.gatherFood\(\) at the surface; a lone hoglin/g, () => (bump(tally, "outNext"), `then mc.gatherFood() at the surface ${back}; a lone hoglin`));
  // The cage's stop and refusal (blazeCage.ts cageFoodNext).
  if (on("cage")) out = out.replace(/or the overworld's \(mc\.gatherFood\(\) by day\); then come back to this cage/g, () => (bump(tally, "cage"), `or the overworld's (mc.gatherFood() by day), ${back}; then come back to this cage`));
  // The pearl hunt's next under the mark (pearlHunt.ts nextOf).
  if (on("hunt")) out = out.replace(/mc\.gatherFood\(\) at the surface(?=, then back for the (?:rest of the pearls|rods)|")/g, () => (bump(tally, "hunt"), `mc.gatherFood() at the surface ${back}`));
  // The rest is the overworld's.
  const obs = observationOf(out);
  const overworld = obs ? obs.dimension === "overworld" : !/ in the_nether,/.test(out);
  if (!overworld) return out;
  // The PORTAL line by the real function: the line's as it reads in the text, the fix's in its place (or added).
  if (obs && on("portal")) {
    const meals = countMeals(obs.inventory);
    const line = portalLine(obs);
    const fix = meals < a.need ? portalLine({ ...obs, foodAhead: a } as Observation) : line;
    if (fix !== line) {
      if (line && out.includes(line)) {
        out = out.replace(line, fix);
        bump(tally, "portal");
      } else if (!line) {
        const cast = out.match(/^NETHER PORTAL cast by you at .*$/m)?.[0];
        out = cast ? out.replace(cast, `${cast}\n${fix}`) : `${out}\n${fix}`;
        bump(tally, "portal+");
      } else {
        bump(tally, "portal?");
      }
    }
  }
  // The kit's refusal (mc.enterPortal's missing_kit) and a PORTAL line the code reads otherwise now: the make text's food.
  if (on("kit") && !/the gate itself is 16(; the \d+ raw you carry counts, cooked)?; going back for the /.test(out)) {
    out = out.replace(/the gate itself is 16(; the \d+ raw you carry counts, cooked)?(?=[;.])/g, (m) => (bump(tally, "kit"), `${m}; ${aheadWords(a)}`));
  }
  // mc.gatherFood's next words (gatherFood.ts nextWords), in the overworld.
  const asked = programCode?.match(/gatherFood\(\s*\{[^}]*?meals\s*:\s*(\d+)/)?.[1];
  const target = asked ? Number(asked) : 64;
  if (on("gather")) out = out.replace(/the food is there \(([\d.]+) meals\): go on, down to cast the portal or to it/g, (m, meals) => {
    const w = nextWords("target", Number(meals), 0, target, undefined, a);
    if (w !== m) bump(tally, "gather target");
    return w;
  });
  const mealsNow = obs ? countMeals(obs.inventory) : 0;
  if (on("gather")) out = out.replace(/(?:the Nether's 16 are there; )?night: no hunt until day; do other work meanwhile, below ground by preference \(mining, ore, obsidian\), at the surface with the care your armour allows; with a bed or 3 wool and 3 planks carried the body sleeps the night away(?:; the (\d+) raw you carry the body cooks while you wait \(mc\.wait\) or stay in one place)?; then call mc\.gatherFood\(\) again(?: or go on)?/g, (m, raw) => {
    const w = nextWords("night", mealsNow, Number(raw ?? 0), target, undefined, a);
    if (w !== m) bump(tally, "gather night");
    return w;
  });
  if (on("gather")) out = out.replace(/([\d.]+) of (\d+) meals(?:; the (\d+) raw you carry the body cooks while you wait \(mc\.wait\) or stay in one place)?: call mc\.gatherFood\(\) again, it goes on outward from here/g, (m, meals, tgt, raw) => {
    const w = nextWords("time", Number(meals), Number(raw ?? 0), Number(tgt), undefined, a);
    if (w !== m) bump(tally, "gather time");
    return w;
  });
  return out;
}

// ---- the request ------------------------------------------------------------------------------------------------------

interface Rebuilt {
  system: string;
  items: ConversationItem[];
  /** The state of then (the last result's time), for the plan's checks. */
  state: Rec;
  lastObservation: string;
  tally: Tally;
}

/** The turns `from` < turn < `to` of `purpose` as items (each answer's calls, then their results), the fix's words in the fix's arm. */
function turnItems(tr: Trace, from: number, to: number, mode: Mode, tally: Tally, purpose?: string): { items: ConversationItem[]; last: Rec | undefined } {
  const items: ConversationItem[] = [];
  let last: Rec | undefined;
  for (const llm of tr.records.filter((r) => r.type === "brain_llm" && r.purpose === purpose && r.turn > from && r.turn < to)) {
    if (llm.text) items.push({ type: "assistant_text", text: llm.text });
    const tools = tr.records.filter((r) => r.type === "brain_tool" && r.turn === llm.turn);
    for (const c of llm.calls) {
      const tool = tools.find((x) => x.callId === c.callId);
      items.push({ type: "tool_call", callId: c.callId, name: c.name, arguments: JSON.stringify(tool?.arguments ?? {}) });
    }
    for (const c of llm.calls) {
      const tool = tools.find((x) => x.callId === c.callId);
      assert.ok(tool, `no result for turn ${llm.turn}`);
      const code = tool.tool === "run_program" ? String(tool.arguments?.code ?? "") : null;
      const result = tool.tool === "recall" ? packSwap(String(tool.result), mode, tally) : String(tool.result);
      items.push({ type: "tool_result", callId: c.callId, output: fixText(result, aheadAt(tr, tool.t), code, tally, mode, gateAt(tr, tool.t)) });
      last = tool;
    }
  }
  return { items, last };
}

/** The compaction before the point's request. */
function compactionOf(tr: Trace, point: Point): Rec {
  const comp = tr.records.filter((r) => r.type === "brain_compaction" && r.turn < point.turn).pop();
  assert.ok(comp, `${point.id}: no compaction`);
  return comp;
}

/** 19j3: the context the point's request is in: its compaction's message, or before the first compaction the run's first message. */
function contextOf(tr: Trace, point: Point): { message: string; summary: string | null; t: number; turn: number } {
  const comp = tr.records.filter((r) => r.type === "brain_compaction" && r.turn < point.turn).pop();
  if (comp) return { message: String(comp.message), summary: String(comp.summary), t: comp.t, turn: comp.turn };
  const start = tr.records.find((r) => r.type === "brain_start");
  assert.ok(start, `${point.id}: no start`);
  return { message: String(start.firstMessage), summary: null, t: start.t, turn: 0 };
}

/** The request that wrote the compaction's summary: the window before it (from the compaction before), the save turn, the instruction. */
function summaryRequest(tr: Trace, point: Point, mode: Mode): { system: string; items: ConversationItem[]; tally: Tally } {
  const comp = compactionOf(tr, point);
  const prev = tr.records.filter((r) => r.type === "brain_compaction" && r.turn < comp.turn).pop();
  assert.ok(prev, `${point.id}: no compaction before ${comp.turn}`);
  const tally: Tally = {};
  const items: ConversationItem[] = [{ type: "user", text: fixText(prev.message, aheadAt(tr, prev.t), null, tally, mode, gateAt(tr, prev.t)) }];
  items.push(...turnItems(tr, prev.turn, comp.turn, mode, tally).items);
  items.push({ type: "user", text: SAVE_BEFORE_COMPACTION });
  items.push(...turnItems(tr, prev.turn, comp.turn + 1, "trace", {}, "save").items);
  items.push({ type: "user", text: SUMMARY_INSTRUCTION });
  return { system: String(tr.records.find((r) => r.type === "brain_start")?.system), items, tally };
}

function rebuild(tr: Trace, point: Point, mode: Mode, summary?: string): Rebuilt {
  const { records } = tr;
  const start = records.find((r) => r.type === "brain_start");
  const comp = contextOf(tr, point);
  assert.ok(start, `${point.id}: no start`);
  const tally: Tally = {};
  const message = summary !== undefined && comp.summary !== null ? comp.message.replace(comp.summary, summary) : comp.message;
  const items: ConversationItem[] = [{ type: "user", text: fixText(message, aheadAt(tr, comp.t), null, tally, mode, gateAt(tr, comp.t)) }];
  const after = turnItems(tr, comp.turn, point.turn, mode, tally);
  items.push(...after.items);
  const last = after.last;
  assert.ok(last, `${point.id}: no turn after the compaction`);
  const lastText = (items.filter((i) => i.type === "tool_result").pop() as { output: string }).output;
  const now = lastText.indexOf("\nNow:\n");
  return { system: String(start.system), items, state: stateAt(tr, last.t), lastObservation: now >= 0 ? lastText.slice(now + 6) : lastText, tally };
}

function worldStateOf(s: Rec): WorldState {
  return { position: { x: s.x, y: s.y, z: s.z }, dimension: s.dimension, health: s.health, food: s.food, inventory: s.inventory ?? {}, blockAt: () => null, nearestBlock: () => null };
}

const FOOD_ITEM = /cooked|meal|beef|porkchop|mutton|chicken|rabbit|cod|salmon|bread|potato|food|stew|carrot|apple/;

/** The food the plan's done_when wants (the most of its food conditions), or null. */
function planFood(args: unknown): number | null {
  let best: number | null = null;
  const walk = (c: unknown): void => {
    if (!c || typeof c !== "object") return;
    const o = c as Record<string, unknown>;
    if (o.type === "meals" && typeof o.min === "number") best = Math.max(best ?? 0, o.min);
    if (o.type === "inventory" && typeof o.item === "string" && FOOD_ITEM.test(o.item) && typeof o.min === "number") best = Math.max(best ?? 0, o.min);
    for (const v of Object.values(o)) if (Array.isArray(v)) v.forEach(walk);
    if (o.done_when) walk(o.done_when);
  };
  for (const step of ((args as { steps?: unknown[] })?.steps ?? [])) walk((step as { done_when?: unknown }).done_when);
  return best;
}

interface Sample {
  asks: number;
  calls: string[];
  /** The first program's mc.gatherFood meals (64 when none given), null when it calls none. */
  gather: number | null;
  /** The first program goes into the portal (mc.enterPortal) before any mc.gatherFood. */
  portal: boolean;
  plan: number | null;
  code: string | null;
  /** Another call that ended the sample (finish, say...), its arguments. */
  other?: string;
}

async function sample(llm: LlmClient, tools: ToolDefinition[], r: Rebuilt, cacheKey: string): Promise<Sample> {
  const items = [...r.items];
  const out: Sample = { asks: 0, calls: [], gather: null, portal: false, plan: null, code: null };
  const plan = new Plan();
  for (let i = 0; i < MAX_ASKS; i++) {
    const res = await llm.complete({ system: r.system, tools, items, cacheKey });
    out.asks += 1;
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
    if (call.name === "run_program") {
      const code = String(args.code ?? "");
      out.code = code;
      const g = code.search(/mc\.gatherFood\(/);
      const p = code.search(/mc\.enterPortal\(/);
      if (g >= 0) {
        const m = code.slice(g).match(/^mc\.gatherFood\(\s*(\{[^}]*\})?/)?.[1] ?? "";
        const meals = m.match(/meals\s*:\s*(\d+)/)?.[1];
        out.gather = meals ? Number(meals) : 64;
      }
      out.portal = p >= 0 && (g < 0 || p < g);
      break;
    }
    let output: string;
    if (call.name === "update_plan") {
      out.plan = Math.max(out.plan ?? 0, planFood(args) ?? 0) || out.plan;
      try {
        output = plan.update(parseSteps(args), worldStateOf(r.state), parseCriterion(args));
      } catch (error) {
        output = `error: ${error instanceof Error ? error.message : String(error)}`;
      }
    } else if (call.name === "observe") output = r.lastObservation;
    else if (call.name === "recall") output = `Nothing more found for ${JSON.stringify(args.query ?? "")} beyond what this conversation has.`;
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

const median = (xs: number[]): number | null => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

test("19j the meals the model asks for when it is sent for food: the line's words and the fix's", { timeout: 4 * 60 * 60_000, skip: fs.existsSync(RUNS) ? false : `no traces at ${RUNS}` }, async () => {
  const wanted = process.env.FOOD19J_POINTS?.split(",").map((s) => s.trim());
  const points = POINTS.filter((p) => (wanted ? wanted.includes(p.id) : !J3 || p.j3));
  const llm = brainClient(loadBrainConfig());
  const tools = withChatLine([...TOOLS, ...TALK_TOOLS], null);
  const traces = new Map<string, Trace>();
  const report: Array<Record<string, unknown>> = [];
  for (const point of points) {
    if (!traces.has(point.run)) traces.set(point.run, traceOf(loadRun(point.run, point.runs)));
    const tr = traces.get(point.run)!;
    const line = rebuild(tr, point, modeOf("line"));
    const fix = rebuild(tr, point, modeOf("fix"));
    const ahead = aheadAt(tr, line.state.t);
    const summaries = point.summary ? { line: summaryRequest(tr, point, modeOf("line")), fix: summaryRequest(tr, point, modeOf("fix")) } : null;
    if (summaries) for (const [k, v] of Object.entries(summaries.fix.tally)) fix.tally[`summary's ${k}`] = v;
    console.log(`\n== ${point.id}: ${point.what}; the fix's number then: ${ahead ? `${ahead.need} (way ${ahead.way}, mark ${ahead.mark}, ${ahead.wayMeals} way, ${ahead.work} work)` : "none"}; the fix's words put in: ${JSON.stringify(fix.tally)}`);
    // The arms the same (the fix says nothing in this request; 19j2: nothing beyond 19j's).
    const sameItems = JSON.stringify(line.items) === JSON.stringify(fix.items) && (!summaries || JSON.stringify(summaries.line.items) === JSON.stringify(summaries.fix.items));
    if (sameItems) {
      // The fix says nothing in this request (no line of its words in the conversation): both arms the same, not asked.
      console.log("  the same request both ways: not asked");
      report.push({ point: point.id, arm: "both", same: true });
      continue;
    }
    if (process.env.FOOD19J_DRY) {
      // The rebuild alone: the fix's results that differ, a few lines of each.
      fix.items.forEach((item, i) => {
        const was = line.items[i] as { output?: string; text?: string };
        const now = item as { output?: string; text?: string };
        const a = was.output ?? was.text ?? "";
        const b = now.output ?? now.text ?? "";
        if (a === b) return;
        const al = a.split("\n");
        const changed = b.split("\n").filter((l) => !al.includes(l));
        console.log(`  item ${i}/${fix.items.length}: ${changed.map((l) => l.slice(0, 700)).join("\n    ")}`);
      });
      console.log(`  last observation: ${line.lastObservation.split("\n").slice(0, 2).join(" | ")}`);
      continue;
    }
    const arms = { line, fix };
    const jobs = ARMS.flatMap((arm) =>
      Array.from({ length: SAMPLES }, (_, i) => async () => {
        if (!summaries) return { arm, i, s: await sample(llm, tools, arms[arm], `19j-${point.id}-${arm}`), summary: null as string | null };
        // The compaction's summary written anew from this arm's window, then the decision from its message.
        const req = summaries[arm];
        const res = await llm.complete({ system: req.system, tools, items: req.items, toolChoice: "none", cacheKey: `19j-${point.id}-${arm}-summary` });
        const text = res.items.filter((x) => x.type === "assistant_text").map((x) => (x as { text: string }).text).join("\n").trim();
        const r = rebuild(tr, point, modeOf(arm), text || String(compactionOf(tr, point).summary));
        return { arm, i, s: await sample(llm, tools, r, `19j-${point.id}-${arm}-${i}`), summary: text };
      })
    );
    const done = await pool(jobs, PARALLEL);
    for (const arm of ARMS) {
      const ss = done.filter((d) => d.arm === arm).map((d) => d.s);
      const gathers = ss.map((s) => s.gather).filter((g): g is number => g !== null);
      const plans = ss.map((s) => s.plan).filter((p): p is number => p !== null);
      const row = {
        point: point.id,
        arm,
        gather: ss.map((s) => s.gather ?? (s.portal ? "portal" : "-")),
        gatherMedian: median(gathers),
        portalFirst: ss.filter((s) => s.portal).length,
        plan: ss.map((s) => s.plan ?? "-"),
        planMedian: median(plans),
        calls: ss.map((s) => s.calls.join(">")),
        codes: ss.map((s) => (s.code ?? s.other ?? "").replace(/\s+/g, " ").slice(0, 400)),
        summaries: done.filter((d) => d.arm === arm && d.summary).map((d) => d.summary),
        // 19j2: the summaries written anew that keep the number (it, as a word of its own), and those that name 16.
        summaryKeeps: ahead ? done.filter((d) => d.arm === arm && d.summary && new RegExp(`\\b${ahead.need}\\b`).test(d.summary)).length : null,
        summary16: done.filter((d) => d.arm === arm && d.summary && /\b16\b/.test(d.summary)).length
      };
      report.push(row);
      console.log(`  ${arm.padEnd(4)} gatherFood meals ${JSON.stringify(row.gather)} (median ${row.gatherMedian ?? "-"}), into the portal first ${row.portalFirst}/${ss.length}, plan's food ${JSON.stringify(row.plan)}, calls ${JSON.stringify(row.calls)}${row.summaries.length ? `; summaries keeping the number ${row.summaryKeeps ?? "-"}/${row.summaries.length}, naming 16 ${row.summary16}/${row.summaries.length}` : ""}`);
      for (const c of row.codes) console.log(`       ${c}`);
      // What the summaries written anew say of food.
      for (const sm of row.summaries) console.log(`       summary's food: ${(sm ?? "").split(/(?<=[.;])\s+/).filter((x) => /meal|food/i.test(x)).join(" ").slice(0, 400)}`);
    }
  }
  if (process.env.FOOD19J_OUT) fs.writeFileSync(process.env.FOOD19J_OUT, JSON.stringify(report, null, 1));
});
