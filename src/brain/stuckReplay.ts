/**
 * The stuck check run over traces that exist (round stuck1; src/core/stuck.ts): what it would have seen in a run, with
 * the functions the agent uses (stuck.ts StuckWatch, src/body/reactionLoop.ts ReactionLoops), and no model.
 *
 *   npx tsx src/brain/stuckReplay.ts <trace.jsonl> [<trace.jsonl> ...] [--quiet]
 *
 * For each trace: the second looks of the model's part (from the `brain_tool` records: the call and the
 * result the model read) and the chores found circling (from the `reaction_start` records). `--quiet` prints the
 * traces with a finding and the sums only. This is how a change of the rules is measured before it is armed: the runs
 * that reached their goal have to stay at none.
 *
 * Read from a trace, two things are less exact than in the agent: the bot's place and inventory are taken from the
 * last program's result (the agent reads them when the call has ended), and a reaction's place from the last record
 * that names one (old traces have none in `reaction_start`; a chore whose place is not known counts as on the spot,
 * so the replay finds a little more than the agent would, never less).
 */
import fs from "node:fs";
import { LOOP_RULES, ReactionLoops } from "../body/reactionLoop";
import { WARDEN_CHORES } from "../body/wardenFlight";
import type { Vec3Like } from "../core/worldState";
import { StuckWatch, actionOf, failureOf, type StuckState } from "./stuck";

export interface ReplayFinding {
  part: "model" | "body";
  /** Seconds into the trace. */
  t: number;
  turn?: number;
  stage: string;
  what: string;
  count: number;
}

export interface ReplayResult {
  calls: number;
  reactions: number;
  findings: ReplayFinding[];
}

const POSITION = /Position \((-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\) in (\w+)/;
const INVENTORY = /^Inventory \([^)]*\): (.*)$/m;
const FEET = /^(-?\d+),(-?\d+),(-?\d+)$/;

/** The check over one trace's lines. */
export function replayStuck(lines: Iterable<string>): ReplayResult {
  let watch = new StuckWatch();
  const loops = new ReactionLoops();
  let state: StuckState = { inventory: "", dimension: "overworld", position: { x: 0, y: 0, z: 0 } };
  let place: Vec3Like | null = null;
  const result: ReplayResult = { calls: 0, reactions: 0, findings: [] };
  for (const line of lines) {
    if (!line.trim()) continue;
    let record: Record<string, unknown>;
    try {
      record = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }
    const t = typeof record.t === "number" ? record.t : 0;
    if (typeof record.feet === "string") {
      const feet = FEET.exec(record.feet);
      if (feet) place = { x: Number(feet[1]), y: Number(feet[2]), z: Number(feet[3]) };
    }
    if (record.type === "brain_start") watch = new StuckWatch();
    if (record.type === "brain_tool" && typeof record.tool === "string" && typeof record.result === "string") {
      result.calls += 1;
      const output = record.result;
      const at = POSITION.exec(output);
      const carried = INVENTORY.exec(output);
      if (at) {
        state = { ...state, position: { x: Number(at[1]), y: Number(at[2]), z: Number(at[3]) }, dimension: at[4] };
        place = state.position;
      }
      if (carried) state = { ...state, inventory: carried[1] };
      const failure = failureOf(record.tool, output);
      if (failure === "skip") continue;
      const found = watch.note({ tool: record.tool, action: actionOf(record.tool, record.arguments, 160), kind: failure ? failure.kind : null, words: failure ? failure.words : "", state });
      if (found) result.findings.push({ part: "model", t: t / 1000, ...(typeof record.turn === "number" ? { turn: record.turn } : {}), stage: "ask", what: `${found.kind}: ${found.same[found.same.length - 1].words.slice(0, 110)}`, count: found.count });
    }
    if (record.type === "reaction_start" && typeof record.name === "string" && WARDEN_CHORES.has(record.name)) {
      result.reactions += 1;
      const why = typeof record.why === "string" ? record.why : "";
      const found = loops.started(record.name, why, t, place ?? { x: 0, y: 0, z: 0 });
      if (found) result.findings.push({ part: "body", t: t / 1000, stage: "hold", what: `${found.name}: ${why.slice(0, 110)}`, count: found.starts });
    }
  }
  return result;
}

function main(argv: string[]): void {
  const quiet = argv.includes("--quiet");
  const files = argv.filter((a) => !a.startsWith("--"));
  if (files.length === 0) {
    console.error("usage: npx tsx src/brain/stuckReplay.ts <trace.jsonl> [<trace.jsonl> ...] [--quiet]");
    process.exit(2);
  }
  let withModel = 0;
  let withBody = 0;
  const sums = { ask: 0, hold: 0 };
  for (const file of files) {
    const result = replayStuck(fs.readFileSync(file, "utf8").split("\n"));
    const model = result.findings.filter((f) => f.part === "model");
    const body = result.findings.filter((f) => f.part === "body");
    if (model.length > 0) withModel += 1;
    if (body.length > 0) withBody += 1;
    for (const f of result.findings) sums[f.stage as keyof typeof sums] += 1;
    if (quiet && result.findings.length === 0) continue;
    console.log(`${file}: ${result.calls} calls, ${result.reactions} chores begun; ${model.length} second looks, ${body.length} chores held`);
    for (const f of result.findings) console.log(`  ${Math.round(f.t)} s${f.turn !== undefined ? ` turn ${f.turn}` : ""} ${f.stage} (${f.count}${f.part === "body" ? ` starts in ${LOOP_RULES.withinMs / 60_000} min` : ""}): ${f.what}`);
  }
  console.log(`${files.length} traces: ${withModel} with a second look (${sums.ask} second looks), ${withBody} with a chore held (${sums.hold} holds)`);
}

if (require.main === module) main(process.argv.slice(2));
