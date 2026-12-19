// 20g: what the real model does next when mc.findStronghold() holds it up top for the End's wood and food (descentKit.ts
// descentHoldWords), against the line's result, at z20d-s5's decision point (snapshot 58b554ce; docs/phases/20g.md): the
// request after the call at 419.75 min (turn 563), where the line's stair had stopped in the ocean over the start's column
// with no pickaxe and no wood, and the model dove (turn 566) and later dug in by hand. No server; it costs a little money
// (2 arms x DESCENT20G_SAMPLES, one to three calls each, about 60k tokens a request, most of them cached). Run it by hand:
//   env -u OPENAI_API_KEY npx tsx --test --test-force-exit src/brain/descentKit20g.series.ts
// DESCENT20G_RUNS is the directory of the runs' traces (default ~/.cache/voxelborne/coordinator/snaps/snap-58b554ce/runs);
// without it the series is skipped. It asks the working model (BRAIN_PROVIDER, BRAIN_MODEL of .env; a key set in the shell
// wins over .env's: `env -u OPENAI_API_KEY` asks with .env's). DESCENT20G_SAMPLES (default 8), DESCENT20G_PARALLEL (3),
// DESCENT20G_DRY=1 (the fix's result printed, no call), DESCENT20G_OUT=<file.json>.
//
// The request is rebuilt from the trace as the brain sent it: the run's system prompt, the tools of the run (the core, the
// memory and the talk tools with the chat line), the compaction's message (turn 518) and every call and result after it up to
// turn 563's. The fix's arm has turn 563's result as the fix would have said it there: the search held at the column before
// the way down (stage "located"), its words built by descentKit.ts itself on z20d-s5's kit after the restock up top (the 7
// raw cooked by mc.gatherFood, as the arena case did: 24 meals; no tree in sight within 32 of the column, as the model's own
// look found none within 128 at 420.3), the observation's raw meat cooked. The model answers up to three times (an
// update_plan, observe, recall or memory call gets a stub, the last observation for observe); the first run_program ends the
// sample. Counted, by the first program's code: the search again, down by hand (a dive or a dig down), wood up top (logs,
// leaves, the green of land), to land (out of the water to the nearest land, no look for trees), food, other.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import dotenv from "dotenv";
import { descentHoldWords, descentKitCheck } from "../body/descentKit";
import type { EndKitView } from "../body/endKit";
import { loadBrainConfig } from "./config";
import { brainClient } from "./llm/clients";
import type { ConversationItem, LlmClient, ToolDefinition } from "./llm/types";
import { withChatLine } from "./talk/chatLine";
import { TALK_TOOLS } from "./talk/tools";
import { TOOLS } from "./tools";

dotenv.config({ quiet: true } as never);

const RUNS = process.env.DESCENT20G_RUNS ?? path.join(os.homedir(), ".cache", "voxelborne", "coordinator", "snaps", "snap-58b554ce", "runs");
const RUN = "z20d-s5";
const TURN = 563;
const SAMPLES = Number(process.env.DESCENT20G_SAMPLES ?? 8);
const PARALLEL = Number(process.env.DESCENT20G_PARALLEL ?? 3);
const MAX_ASKS = 3;

type Rec = { t: number; type: string } & Record<string, any>;

function loadRun(run: string): Rec[] {
  const dir = path.join(RUNS, run);
  const sub = fs.readdirSync(dir).find((d) => fs.existsSync(path.join(dir, d, "run-01.jsonl")));
  if (!sub) throw new Error(`no trace under ${dir}`);
  return fs
    .readFileSync(path.join(dir, sub, "run-01.jsonl"), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Rec);
}

/** The kit after the restock: z20d-s5's inventory of then (the state record), the raw meat cooked. */
function keptKit(inv: Record<string, number>): EndKitView {
  const carried: Record<string, number> = { ...inv };
  carried.cooked_rabbit = (carried.cooked_rabbit ?? 0) + (carried.rabbit ?? 0);
  carried.cooked_chicken = (carried.cooked_chicken ?? 0) + (carried.chicken ?? 0);
  delete carried.rabbit;
  delete carried.chicken;
  return { pickaxes: [], carried, arrows: carried.arrow ?? 0, food: 20 };
}

const shownOf = (text: string, head: string): number => {
  const line = text.split("\n").find((l) => l.startsWith(head)) ?? "";
  const cut = line.indexOf("... (");
  return cut >= 0 ? cut - head.length : line.length - head.length;
};
const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max)}... (${text.length - max} more characters)` : text);

/** Turn 563's result as the fix would have said it (see the header). */
function fixResult(line: string, inv: Record<string, number>): { text: string; hold: string } {
  const at = "(12004, 62, 16486)";
  const check = descentKitCheck(keptKit(inv));
  const noTree = `no tree in sight within 32 of ${at}`;
  const gathered = "mc.gatherFood to 18 meals: nothing killed, 7 cooked in 80 s (target); 24 meals now";
  const hold = descentHoldWords(check, [noTree, gathered, noTree]);
  const steps = [
    `before the way down to the stronghold (a dragon run), short of wood and food: restocked up top first`,
    `before the way down: ${noTree}`,
    `before the way down: ${gathered}`,
    `before the way down: ${noTree}`,
    hold.slice(0, 400)
  ];
  const next = `it stopped: ${hold}; deal with that, then call mc.findStronghold() again (it goes on where it was)`;
  const r = { stage: "located", found: false, corner: { x: 12000, z: 16480 }, how: "the eye went to it", start: { x: 12004, z: 16484 }, distance: 3, position: { x: 12004.5, y: 62, z: 16486.5 }, throws: 3, eyesLost: 1, eyes: 16, stoppedBecause: hold, seconds: 141.2, steps, next };
  const lines = line.split("\n");
  const valueMax = shownOf(line, "returned: ");
  const logMax = shownOf(line, "  descending ");
  const out = lines.map((l) => {
    if (l.startsWith("status: ")) return "status: ok after 141.2 s";
    if (l.startsWith("returned: ")) {
      // The rest of the program's value (pos, health, inv) as the line had it, after the search's own result.
      const rest = l.slice("returned: ".length);
      const tail = rest.indexOf(',"pos":');
      return `returned: ${clip(`{"r":${JSON.stringify(r)}${tail >= 0 ? rest.slice(tail) : "}"}`, valueMax)}`;
    }
    if (l.startsWith("  descending ")) return `  ${clip(`located false ${hold} ${next}`, logMax + "descending ".length)}`;
    if (l.startsWith("Inventory (")) return l.replace(/\brabbit 5\b/, "cooked_rabbit 5").replace(/\bchicken 2\b/, "cooked_chicken 2");
    if (l.startsWith("COOKING: ")) return "COOKING: 24 cooked meals carried (the Nether kit's 16).";
    return l;
  });
  return { text: out.join("\n"), hold };
}

interface Rebuilt {
  system: string;
  items: ConversationItem[];
  lastObservation: string;
}

function rebuild(records: Rec[], fix: boolean): Rebuilt & { hold?: string } {
  const start = records.find((r) => r.type === "brain_start");
  const comp = records.filter((r) => r.type === "brain_compaction" && r.turn < TURN).pop();
  if (!start || !comp) throw new Error("no start or compaction");
  const items: ConversationItem[] = [{ type: "user", text: String(comp.message) }];
  let hold: string | undefined;
  let last = "";
  for (const llm of records.filter((r) => r.type === "brain_llm" && !r.purpose && r.turn > comp.turn && r.turn <= TURN)) {
    if (llm.text) items.push({ type: "assistant_text", text: llm.text });
    const tools = records.filter((r) => r.type === "brain_tool" && r.turn === llm.turn);
    for (const c of llm.calls) {
      const tool = tools.find((x) => x.callId === c.callId);
      items.push({ type: "tool_call", callId: c.callId, name: c.name, arguments: JSON.stringify(tool?.arguments ?? {}) });
    }
    for (const c of llm.calls) {
      const tool = tools.find((x) => x.callId === c.callId);
      if (!tool) throw new Error(`no result for turn ${llm.turn}`);
      let output = String(tool.result);
      if (fix && llm.turn === TURN) {
        const state = records.filter((r) => r.type === "state" && r.t <= tool.t).pop();
        const made = fixResult(output, state?.inventory ?? {});
        output = made.text;
        hold = made.hold;
      }
      items.push({ type: "tool_result", callId: c.callId, output });
      last = output;
    }
  }
  const now = last.indexOf("\nNow:\n");
  return { system: String(start.system), items, lastObservation: now >= 0 ? last.slice(now + 6) : last, hold };
}

type Kind = "down by hand" | "search again" | "wood up top" | "to land" | "food" | "other";

function kindOf(code: string): Kind {
  if (/findStronghold\(/.test(code)) return "search again";
  if (/dive|digDown|stripMine|y\s*:\s*-?\d{1,2}\s*[,}]/.test(code)) return "down by hand";
  if (/_log|_leaves|grass_block|collect\(/.test(code)) return "wood up top";
  // Out of the water to the nearest land and no look for trees (the line's air, not wood).
  if (/nearestLand/.test(code)) return "to land";
  if (/gatherFood/.test(code)) return "food";
  return "other";
}

interface Sample {
  calls: string[];
  kind: Kind | null;
  code: string | null;
}

async function sample(llm: LlmClient, tools: ToolDefinition[], r: Rebuilt, cacheKey: string): Promise<Sample> {
  const items = [...r.items];
  const out: Sample = { calls: [], kind: null, code: null };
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
      out.kind = kindOf(out.code);
      break;
    }
    let output: string;
    if (call.name === "update_plan") output = "Plan stored.";
    else if (call.name === "observe") output = r.lastObservation;
    else if (call.name === "recall") output = `Nothing more found for ${JSON.stringify(args.query ?? "")} beyond what this conversation has.`;
    else if (call.name.startsWith("save_")) output = "Saved.";
    else break;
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

test("20g the model's next program after the line's result and after the fix's hold at z20d-s5's descent (419.75 min)", { timeout: 60 * 60_000, skip: fs.existsSync(path.join(RUNS, RUN)) ? false : `no trace at ${path.join(RUNS, RUN)}` }, async () => {
  const records = loadRun(RUN);
  const line = rebuild(records, false);
  const fix = rebuild(records, true);
  console.log(`== the fix's hold words (${fix.hold?.length} characters): ${fix.hold}`);
  if (process.env.DESCENT20G_DRY) {
    const a = (line.items[line.items.length - 1] as { output: string }).output;
    const b = (fix.items[fix.items.length - 1] as { output: string }).output;
    console.log(`== the line's result:\n${a.split("\nNow:\n")[0]}\n== the fix's result:\n${b.split("\nNow:\n")[0]}`);
    console.log(`== the fix's observation, changed lines: ${b.split("\n").filter((l) => !a.split("\n").includes(l)).join(" | ").slice(0, 3000)}`);
    return;
  }
  const llm = brainClient(loadBrainConfig());
  const tools = withChatLine([...TOOLS, ...TALK_TOOLS], null);
  const arms = { line, fix } as const;
  const jobs = (["line", "fix"] as const).flatMap((arm) => Array.from({ length: SAMPLES }, (_, i) => async () => ({ arm, i, s: await sample(llm, tools, arms[arm], `20g-${arm}`) })));
  const done = await pool(jobs, PARALLEL);
  const report: Array<Record<string, unknown>> = [];
  for (const arm of ["line", "fix"] as const) {
    const ss = done.filter((d) => d.arm === arm).map((d) => d.s);
    const tally: Record<string, number> = {};
    for (const s of ss) tally[s.kind ?? "no program"] = (tally[s.kind ?? "no program"] ?? 0) + 1;
    const row = { arm, tally, calls: ss.map((s) => s.calls.join(">")), codes: ss.map((s) => (s.code ?? "").replace(/\s+/g, " ").slice(0, 400)) };
    report.push(row);
    console.log(`  ${arm.padEnd(4)} ${JSON.stringify(tally)} calls ${JSON.stringify(row.calls)}`);
    for (const [i, c] of row.codes.entries()) console.log(`       [${ss[i].kind}] ${c}`);
  }
  if (process.env.DESCENT20G_OUT) fs.writeFileSync(process.env.DESCENT20G_OUT, JSON.stringify(report, null, 1));
});
