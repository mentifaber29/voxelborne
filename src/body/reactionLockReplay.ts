/**
 * rloop1's watch run over traces that exist (reactionLock.ts): what it would have seen in a run, with the class the body uses.
 *
 *   npx tsx src/body/reactionLockReplay.ts <trace.jsonl> [<trace.jsonl> ...] [--quiet]
 *
 * For each trace the reactions found circling, from its `reaction_start`, `reaction_end`, `state`, `vitals` and `hurt` records.
 * `--quiet` prints the traces with a finding and the sums only. This is how a change of the rules is measured before it is
 * armed: the runs that reached their goal have to stay at none.
 *
 * Read from a trace, the signs are less exact than in the body:
 *  - the bot's place, dimension and inventory are the last `state` record's (one every 5 s, whole blocks), its health that
 *    record's or a later `vitals` or `hurt`;
 *  - a blow dealt is read from the reaction's own outcome ("killed it with 3 hits", "after 26 blows"), which is told to the
 *    chain when the reaction ends, so a fight that lands a hit ends its chain one start later than in the body;
 *  - a blow taken on the shield and the mob a reaction is about are in no record: the body's chain ends at them, the replay's
 *    does not.
 * So the replay leans toward finding more than the body would (a chain the body ends at a blocked blow or at another mob goes
 * on here); only the coarse place can cut either way. And it only looks: in the body the first finding holds the reaction, here
 * the circle goes on and is found again every `spanMs`.
 */
import fs from "node:fs";
import { LOCK_RULES, ReactionLocks, type LockSigns } from "./reactionLock";

export interface LockReplayFinding {
  /** Seconds into the trace. */
  t: number;
  name: string;
  why: string;
  starts: number;
  seconds: number;
  at: { x: number; y: number; z: number };
}

export interface LockReplayResult {
  reactions: number;
  findings: LockReplayFinding[];
}

const KINDS = ['"reaction_start"', '"reaction_end"', '"state"', '"vitals"', '"hurt"'];
const HITS = /(?:after|with) (\d+) (?:hits|blows)|after \d+ s and (\d+) blows|killed (?!0 )/g;

/** Whether a reaction's outcome names a blow that landed or a kill. */
export function dealtIn(outcome: string): boolean {
  HITS.lastIndex = 0;
  for (let m = HITS.exec(outcome); m; m = HITS.exec(outcome)) {
    const n = m[1] ?? m[2];
    if (n === undefined || Number(n) > 0) return true;
  }
  return false;
}

/** The watch over one trace's lines. */
export function replayLocks(lines: Iterable<string>, rules: typeof LOCK_RULES = LOCK_RULES): LockReplayResult {
  const locks = new ReactionLocks(rules);
  const result: LockReplayResult = { reactions: 0, findings: [] };
  let state: { position: { x: number; y: number; z: number }; dimension: string; inventory: string } | null = null;
  let health = 20;
  let hurts = 0;
  let dealt = 0;
  for (const line of lines) {
    const head = line.slice(0, 70);
    if (!KINDS.some((kind) => head.includes(kind))) continue;
    let record: Record<string, unknown>;
    try {
      record = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }
    const t = typeof record.t === "number" ? record.t : 0;
    if (record.type === "state") {
      const carried = (record.inventory ?? {}) as Record<string, number>;
      state = {
        position: { x: Number(record.x), y: Number(record.y), z: Number(record.z) },
        dimension: String(record.dimension ?? "unknown"),
        inventory: Object.keys(carried).sort().map((name) => `${name}:${carried[name]}`).join(",")
      };
      if (typeof record.health === "number") health = record.health;
    } else if (record.type === "vitals") {
      if (typeof record.health === "number") health = record.health;
    } else if (record.type === "hurt") {
      hurts += 1;
      const after = Array.isArray(record.health) ? record.health[1] : undefined;
      if (typeof after === "number") health = after;
    } else if (record.type === "reaction_end") {
      if (typeof record.outcome === "string" && dealtIn(record.outcome)) dealt += 1;
      locks.ended(t);
    } else if (record.type === "reaction_start" && typeof record.name === "string" && state) {
      result.reactions += 1;
      const signs: LockSigns = { at: t, position: state.position, dimension: state.dimension, health, inventory: state.inventory, hurts, blocked: 0, dealt, target: null };
      const why = typeof record.why === "string" ? record.why : "";
      const found = locks.started(record.name, why, signs);
      if (found) result.findings.push({ t: Math.round(t / 1000), name: found.name, why: found.why, starts: found.starts, seconds: Math.round(found.seconds), at: found.at });
    }
  }
  return result;
}

function main(): void {
  const args = process.argv.slice(2);
  const quiet = args.includes("--quiet");
  const files = args.filter((a) => !a.startsWith("--"));
  if (files.length === 0) {
    console.error("usage: npx tsx src/body/reactionLockReplay.ts <trace.jsonl> [<trace.jsonl> ...] [--quiet]");
    process.exit(2);
  }
  let traces = 0;
  let withFinding = 0;
  let findings = 0;
  for (const file of files) {
    const result = replayLocks(fs.readFileSync(file, "utf8").split("\n"));
    traces += 1;
    findings += result.findings.length;
    if (result.findings.length > 0) withFinding += 1;
    if (quiet && result.findings.length === 0) continue;
    console.log(`${file}: ${result.reactions} reactions, ${result.findings.length} findings`);
    const first = new Map<string, LockReplayFinding & { times: number; last: number }>();
    for (const f of result.findings) {
      const key = `${f.name}|${f.why.replace(/-?\d+(\.\d+)?/g, "#")}`;
      const seen = first.get(key);
      if (seen) {
        seen.times += 1;
        seen.last = f.t;
      } else first.set(key, { ...f, times: 1, last: f.t });
    }
    for (const f of first.values()) {
      console.log(`  ${f.t} s (${(f.t / 60).toFixed(1)} min): ${f.name} began ${f.starts} times in ${f.seconds} s at (${f.at.x}, ${f.at.y}, ${f.at.z}): ${f.why.slice(0, 110)}${f.times > 1 ? `  [found ${f.times} times, the last at ${f.last} s]` : ""}`);
    }
  }
  console.log(`${traces} traces, ${withFinding} with a finding, ${findings} findings in all`);
}

if (process.argv[1] && /reactionLockReplay\.ts$/.test(process.argv[1])) main();
