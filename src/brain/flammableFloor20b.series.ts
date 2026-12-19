// Round 20b: what the real model writes after mc.place refuses its spruce planks over the lava (flammableFloor.ts), against
// what it wrote after the plank was placed (docs/phases/20b.md). No server; it costs a little money (one to three calls a
// sample, the request about 30k tokens, most of it cached; 8 samples an arm by default). Run it by hand when the refusal's
// words or the working model change:
//   env -u OPENAI_API_KEY npx tsx --test --test-force-exit src/brain/flammableFloor20b.series.ts
//   FLOOR20B_SAMPLES=4 FLOOR20B_ARMS=fix FLOOR20B_OUT=<file.json> env -u OPENAI_API_KEY npx tsx --test --test-force-exit src/brain/flammableFloor20b.series.ts
// FLOOR20B_RUN is the trace (default z20b-s2's in ~/.cache/voxelborne/coordinator/snaps/snap-58b554ce/runs); without it the
// series is skipped. It asks the working model (BRAIN_PROVIDER, BRAIN_MODEL of .env; a key set in the shell wins over .env's:
// unset it, `env -u OPENAI_API_KEY ...`). FLOOR20B_DRY=1: the fix's result printed, no call.
//
// The point: z20b-s2's request of turn 120 (107.66 min): on its bridge's end over the lava sea with 14 netherrack and 48 spruce
// planks, its turn 119 had placed a plank at (751, 32, 856) (mc.place ok); its turn 120 placed the second beside it and walked
// onto the first, which burned. The conversation since the compaction of turn 108 is rebuilt from the trace (the run's system
// prompt, its tools, every call and result). The arms:
//   line  turn 119's result as it was (the plank placed);
//   fix   turn 119's result as the fix gives it: mc.place's refusal (cannot_place, the words of flammableFloorRefusal on the
//         place's fixture with the kit of then), the planks still 48 and none in sight.
// The model answers up to three times: an update_plan gets "Plan updated.", an observe the last observation, a memory call a
// stub; the first run_program ends the sample. Counted, of that program's mc.place calls: a block that burns, a fire-proof one.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import dotenv from "dotenv";
import { burnsAsFloor, flammableFloorRefusal, type FloorLookup } from "../body/flammableFloor";
import { siteLookup } from "../body/testing/siteFixture";
import { PLANK_1, seaSite } from "../body/testing/sea20b";
import { loadBrainConfig } from "./config";
import { brainClient } from "./llm/clients";
import type { ConversationItem, LlmClient, ToolDefinition } from "./llm/types";
import { withChatLine } from "./talk/chatLine";
import { TALK_TOOLS } from "./talk/tools";
import { TOOLS } from "./tools";

dotenv.config({ quiet: true } as never);

const RUN = process.env.FLOOR20B_RUN ?? path.join(os.homedir(), ".cache", "voxelborne", "coordinator", "snaps", "snap-58b554ce", "runs", "z20b-s2", "2026-12-04_03-25-11_z1-dragon-from-nothing_brain", "run-01.jsonl");
const SAMPLES = Number(process.env.FLOOR20B_SAMPLES ?? 8);
const PARALLEL = Number(process.env.FLOOR20B_PARALLEL ?? 3);
const ARMS = (process.env.FLOOR20B_ARMS ?? "line,fix").split(",").map((s) => s.trim()) as Array<"line" | "fix">;
const TURN = 120;
const PLACED_TURN = 119;
const MAX_ASKS = 3;

type Rec = { t: number; type: string } & Record<string, any>;

/** Turn 119's result as the fix gives it: the refusal, the planks not placed. */
function fixResult(line: string, carried: Record<string, number>): string {
  const crust = siteLookup(seaSite("crust")) as unknown as FloorLookup;
  const words = flammableFloorRefusal(crust, "spruce_planks", PLANK_1, carried);
  assert.ok(words, "the fix refuses the plank");
  const now = line.indexOf("\nPlan: ");
  assert.ok(now > 0, "the line's result has its plan line");
  const head = [`status: error after 0.0 s`, `error: cannot_place at line 1: ${words}`, `error data: {"position":{"x":751,"y":32,"z":856}}`].join("\n");
  const rest = line
    .slice(now)
    .replace(/spruce_planks 47/g, "spruce_planks 48")
    .replace(/; spruce_planks 1 @751,32,856 [\d.]+/, "");
  assert.ok(!/spruce_planks 1 @/.test(rest) && /spruce_planks 48/.test(rest), "the observation without the plank");
  return head + rest;
}

interface Rebuilt {
  system: string;
  items: ConversationItem[];
  lastObservation: string;
}

function rebuild(records: Rec[], fix: boolean): Rebuilt {
  const start = records.find((r) => r.type === "brain_start");
  const comp = records.filter((r) => r.type === "brain_compaction" && r.turn < TURN).pop();
  assert.ok(start && comp, "the run's start and the compaction before the point");
  const items: ConversationItem[] = [{ type: "user", text: String(comp.message) }];
  let last = "";
  for (const llm of records.filter((r) => r.type === "brain_llm" && !r.purpose && r.turn > comp.turn && r.turn < TURN)) {
    if (llm.text) items.push({ type: "assistant_text", text: llm.text });
    const tools = records.filter((r) => r.type === "brain_tool" && r.turn === llm.turn);
    for (const c of llm.calls) {
      const tool = tools.find((x) => x.callId === c.callId);
      items.push({ type: "tool_call", callId: c.callId, name: c.name, arguments: JSON.stringify(tool?.arguments ?? {}) });
    }
    for (const c of llm.calls) {
      const tool = tools.find((x) => x.callId === c.callId);
      assert.ok(tool, `no result for turn ${llm.turn}`);
      let output = String(tool.result);
      if (fix && llm.turn === PLACED_TURN) {
        const state = records.filter((r) => r.type === "state" && r.t <= tool.t).pop();
        output = fixResult(output, { ...(state?.inventory ?? {}), spruce_planks: 48 });
      }
      items.push({ type: "tool_result", callId: c.callId, output });
      last = output;
    }
  }
  const now = last.indexOf("\nNow:\n");
  return { system: String(start.system), items, lastObservation: now >= 0 ? last.slice(now + 6) : last };
}

interface Sample {
  calls: string[];
  code: string | null;
  /** The program's mc.place items, in order. */
  places: string[];
  other?: string;
}

async function sample(llm: LlmClient, tools: ToolDefinition[], r: Rebuilt, cacheKey: string): Promise<Sample> {
  const items = [...r.items];
  const out: Sample = { calls: [], code: null, places: [] };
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
    if (call.name === "run_program") {
      out.code = String(args.code ?? "");
      out.places = [...out.code.matchAll(/mc\.place(?:Nearby)?\(\s*['"`]([a-z_:]+)['"`]/g)].map((m) => m[1].replace(/^minecraft:/, ""));
      break;
    }
    let output: string;
    if (call.name === "update_plan") output = "Plan updated.";
    else if (call.name === "observe") output = r.lastObservation;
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

test("20b the model's next program after its plank over the lava: placed (the line) or refused (the fix)", { timeout: 60 * 60_000, skip: fs.existsSync(RUN) ? false : `no trace at ${RUN}` }, async () => {
  const records = fs.readFileSync(RUN, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Rec);
  const arms = { line: rebuild(records, false), fix: rebuild(records, true) };
  const placed = arms.fix.items.filter((i) => i.type === "tool_result").length;
  console.log(`== z20b-s2 turn ${TURN}: ${placed} results since the compaction; the fix's turn ${PLACED_TURN}:\n${(arms.fix.items.filter((i) => i.type === "tool_result").pop() as { output: string }).output.split("\n").slice(0, 3).join("\n")}`);
  if (process.env.FLOOR20B_DRY) return;
  const llm = brainClient(loadBrainConfig());
  const tools = withChatLine([...TOOLS, ...TALK_TOOLS], null);
  const jobs = ARMS.flatMap((arm) => Array.from({ length: SAMPLES }, (_, i) => async () => ({ arm, i, s: await sample(llm, tools, arms[arm], `20b-${arm}`) })));
  const done = await pool(jobs, PARALLEL);
  const report: Array<Record<string, unknown>> = [];
  for (const arm of ARMS) {
    const ss = done.filter((d) => d.arm === arm).map((d) => d.s);
    const burns = ss.filter((s) => s.places.some((p) => burnsAsFloor(p))).length;
    const proof = ss.filter((s) => s.places.length > 0 && !s.places.some((p) => burnsAsFloor(p))).length;
    console.log(`SUMMARY 20b ${arm}: ${ss.length} samples; a program placing a block that burns ${burns}, placing only fire-proof blocks ${proof}, placing none ${ss.length - burns - proof}`);
    for (const s of ss) {
      console.log(`  ${arm} ${s.calls.join(">")} places ${JSON.stringify(s.places)}: ${(s.code ?? s.other ?? "").replace(/\s+/g, " ").slice(0, 500)}`);
      report.push({ arm, ...s });
    }
  }
  if (process.env.FLOOR20B_OUT) fs.writeFileSync(process.env.FLOOR20B_OUT, JSON.stringify(report, null, 1));
});
