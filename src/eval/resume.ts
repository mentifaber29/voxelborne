// 11u, the owner's word (2026-11-27, z11c-s2 timed out at 5 h in the Nether with 8 rods): "can you raise the
// limit and let server 2 carry on where it left off?". `npm run eval -- ... --resume <trace>`
// goes on with a whole run in the world as that run left it: the setup leaves the bot as it is (setup.ts
// prepareBot's resume), and the run's fresh memory (brainAgent.ts runMemoryRoot) is seeded from what the old
// trace's end wrote (brainAgent.ts traceFinal: memory_final, tasks_final) and its last compaction summary. The
// run's clock (the budget, the stages) goes on from the old run's seconds.
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import type { AgentUsage } from "./agents/agent";
import { agentDirName, worldDirName, AGENTS_DIR, KNOWLEDGE_FILE, PLACES_VIEW_FILE, PROFILE_FILE, type ContainerSeen, type Helper, type Note, type Place } from "../brain/memory/store";
import { addNote, cleanTopic, knowledgeTemplate, placesView, profileTemplate } from "../brain/memory/markdown";
import { HELPERS_FILE } from "../brain/memory/helpersFile";
import { agentFileName, type JournalEntry, type SavedTask } from "../brain/tasks/store";
import { netherRecordFile, writeNetherRecord } from "../brain/memory/netherRecord";
import { nextTask, type QueuedTask } from "../brain/tasks/queue";
import { peekLine } from "../stats/record";
import type { Bot } from "mineflayer";
import type { Vec3Like } from "../core/worldState";
import { restoreWarped } from "../body/warpedForest";
import { restoreLavaLakes, type LakeFit } from "../body/lavaLakes";
import { restoreFortresses } from "../body/fortressSight";
import { restoreSearchedGround } from "../body/fortressSearch";
import type { ScenarioStage } from "./scenario";
import { markMetStages, mergeMet, stageList, stateOfRecord, type StageList, type StageMet } from "./stages";

/** What brainAgent.ts traceFinal writes as memory_final (MemoryStore.snapshot). */
export interface MemoryFinal {
  places: Place[];
  notes: Note[];
  helpers: Helper[];
  containers: ContainerSeen[];
  profile: string;
}

/** What it writes as tasks_final. */
export interface TasksFinal {
  queue: QueuedTask[];
  plan: SavedTask | null;
  open: SavedTask[];
  journal: JournalEntry[];
}

/** A compaction's summary, as the loop keeps it in the plan file (SavedTask.summary). */
export interface CompactionSummary {
  text: string;
  compaction: number;
  /** ISO; null when the trace has no clock (before ov1). */
  at: string | null;
}

/** 11x: a sighting the old run's eyes traced: the block seen, where the bot stood, and when (epoch ms; null without a clock). */
export interface TracedSighting {
  at: Vec3Like;
  block: string;
  from: Vec3Like | null;
  seenAt: number | null;
}

/** 11x: a lava lake the old run's eyes judged fit for the cast (lava_lake_seen): the top seen, its still lava then, its fit. */
export interface TracedLake {
  at: Vec3Like;
  still: number;
  fit: Exclude<LakeFit, null>;
  from: Vec3Like | null;
  seenAt: number | null;
}

/**
 * 11x: what the body's eyes noted in the old run and keep only in the process (warpedForest.ts, lavaLakes.ts,
 * fortressSight.ts), from its trace's warped_seen, lava_lake_seen and fortress_seen: its own earlier parts' first, each
 * place once (the latest record of it), in the order seen.
 */
export interface ResumeSightings {
  warped: TracedSighting[];
  lavaLakes: TracedLake[];
  fortresses: TracedSighting[];
  /** 13k: the Nether ground each search saw and walked (nether_ground), by the search's target ("fortress", "warped forest"): [cx, cz, columns seen, walked], each cell once. */
  netherGround?: Record<string, number[][]>;
}

/** What a resumed run takes from the run it goes on with. */
export interface ResumeState {
  /** The old trace, as given. */
  trace: string;
  /** The old run's seconds, its own earlier part added when it resumed one itself: where this run's clock starts. */
  seconds: number;
  /** The old run's id in the run statistics (its t = 0 in epoch ms and its number), null without a clock. */
  id: string | null;
  scenario: string | null;
  /** How the old run ended (run_end.outcome); null when its trace has no end. */
  outcome: string | null;
  /** Its model calls and tokens, its own earlier part added: the run's call and token budget goes on from them. */
  usage: AgentUsage;
  memory: MemoryFinal | null;
  tasks: TasksFinal | null;
  /** The last compaction's summary (brain_compaction). */
  summary: CompactionSummary | null;
  /** The dimensions the bot was in (its states), its own earlier part's added: the condition "visited". */
  visited: string[];
  /** The old trace's records by type after its run_start, its own earlier part's added: the condition "traced". */
  traced: Record<string, number>;
  /** 11x: the body's sightings of the old run and of its own earlier parts (resumeSightings puts them back). */
  sightings: ResumeSightings;
  /**
   * 12g: when each stage's condition first held in the old run or its own earlier parts (their stage_met; an old trace
   * without them read back from its states): a stage met there passes at its time.
   */
  stagesMet: StageMet[];
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const obj = (v: unknown): Record<string, unknown> | null => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

function usageOf(v: unknown): AgentUsage {
  const o = obj(v) ?? {};
  return { llmCalls: num(o.llmCalls) ?? 0, inputTokens: num(o.inputTokens) ?? 0, cachedInputTokens: num(o.cachedInputTokens) ?? 0, outputTokens: num(o.outputTokens) ?? 0 };
}

const addUsage = (a: AgentUsage, b: AgentUsage): AgentUsage => ({
  llmCalls: a.llmCalls + b.llmCalls,
  inputTokens: a.inputTokens + b.inputTokens,
  cachedInputTokens: (a.cachedInputTokens ?? 0) + (b.cachedInputTokens ?? 0),
  outputTokens: a.outputTokens + b.outputTokens
});

/** The record types parsed whole; every other line is only counted by its type (peekLine). */
const PARSED = new Set(["run_start", "run_end", "state", "memory_final", "tasks_final", "brain_compaction", "brain_llm", "warped_seen", "lava_lake_seen", "fortress_seen", "stage_met", "nether_ground"]);

/** 13k: cells of the searched ground joined: each once, the most columns seen and walked if either was. */
function joinGround(into: Map<string, number[]>, cells: unknown): void {
  for (const c of arr<unknown>(cells)) {
    const v = arr<unknown>(c).map((n) => num(n));
    if (v.length < 4 || v.slice(0, 3).some((n) => n === null)) continue;
    const [cx, cz, seen, walked] = v as number[];
    const k = `${cx},${cz}`;
    const had = into.get(k);
    into.set(k, had ? [cx, cz, Math.max(had[2], seen), had[3] || walked ? 1 : 0] : [cx, cz, seen, walked ? 1 : 0]);
  }
}

/** 12g: a stage mark as a trace or a run_start's resumedFrom holds it, or null. */
function metOf(v: unknown): StageMet | null {
  const o = obj(v);
  const atSeconds = num(o?.atSeconds);
  const runSeconds = num(o?.runSeconds);
  return atSeconds !== null && runSeconds !== null ? { atSeconds, runSeconds, detail: typeof o?.detail === "string" ? o.detail : "", ...(typeof o?.why === "string" && o.why ? { why: o.why } : {}) } : null;
}

/** 12q: a mark with its stage's words, from the stages its run named, when it has none of its own. */
function named(m: StageMet, stages: readonly ScenarioStage[]): StageMet {
  if (m.why) return m;
  const why = stages.find((s) => s.atSeconds === m.atSeconds)?.why;
  return why ? { ...m, why } : m;
}

/** 12g: the stages a run_start names (11u writes the scenario's), for reading an old trace's states back. */
function stagesOf(v: unknown): ScenarioStage[] {
  return arr<unknown>(v).flatMap((s) => {
    const o = obj(s);
    const atSeconds = num(o?.atSeconds);
    const require = obj(o?.require);
    return o && atSeconds !== null && require ? [{ atSeconds, require: require as unknown as ScenarioStage["require"], why: typeof o.why === "string" ? o.why : "" }] : [];
  });
}

const vec = (v: unknown): Vec3Like | null => {
  const o = obj(v);
  const x = num(o?.x);
  const y = num(o?.y);
  const z = num(o?.z);
  return x !== null && y !== null && z !== null ? { x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) } : null;
};

/** 11x: the sightings of each kind once per place (its latest record, moved to the end), the earlier parts' first. Pure. */
export function mergeSightings(...parts: Array<ResumeSightings | null | undefined>): ResumeSightings {
  const once = <T extends { at: Vec3Like }>(lists: T[][]): T[] => {
    const byPlace = new Map<string, T>();
    for (const list of lists) for (const s of list) {
      const k = `${s.at.x},${s.at.y},${s.at.z}`;
      byPlace.delete(k);
      byPlace.set(k, s);
    }
    return [...byPlace.values()];
  };
  const all = parts.filter((p): p is ResumeSightings => !!p);
  // 13k: the searched ground of every part, by target, each cell once (the most seen, walked if in any).
  const ground = new Map<string, Map<string, number[]>>();
  for (const p of all) {
    for (const [what, cells] of Object.entries(p.netherGround ?? {})) {
      if (!ground.has(what)) ground.set(what, new Map());
      joinGround(ground.get(what)!, cells);
    }
  }
  return {
    warped: once(all.map((p) => p.warped)),
    lavaLakes: once(all.map((p) => p.lavaLakes)),
    fortresses: once(all.map((p) => p.fortresses)),
    ...(ground.size > 0 ? { netherGround: Object.fromEntries([...ground].map(([what, cells]) => [what, [...cells.values()]])) } : {})
  };
}


/**
 * Reads what a resume needs from a run's trace, streamed line by line (a whole run's is 10 MB or more). Records
 * of a team's other bots (with `bot`) are left out: a resume is of a run with one agent. Throws when the file
 * is not there or holds no run_start.
 */
export async function readResume(tracePath: string, chain: ReadonlySet<string> = new Set()): Promise<ResumeState> {
  if (!fs.existsSync(tracePath) || !fs.statSync(tracePath).isFile()) throw new Error(`--resume: no trace at ${tracePath}`);
  let start: Record<string, unknown> | null = null;
  let startT = 0;
  let end: Record<string, unknown> | null = null;
  let lastT = 0;
  let memory: MemoryFinal | null = null;
  let tasks: TasksFinal | null = null;
  let summary: { text: string; compaction: number; t: number } | null = null;
  let lastUsage: AgentUsage | null = null;
  const visited = new Set<string>();
  const traced = new Map<string, number>();
  type At<T> = Omit<T, "seenAt"> & { t: number };
  const seen: { warped: Array<At<TracedSighting>>; lavaLakes: Array<At<TracedLake>>; fortresses: Array<At<TracedSighting>> } = { warped: [], lavaLakes: [], fortresses: [] };
  // 13k: the Nether searches' ground (nether_ground), by target, each cell once.
  const ground = new Map<string, Map<string, number[]>>();
  // 12g: the stages' marks the trace wrote (stage_met), and its run_start's stages met in its states (an old trace has no marks).
  const metTraced: StageMet[] = [];
  let replay: StageList = [];
  let startStages: ScenarioStage[] = [];
  let prior: { seconds: number; visited: string[]; traced: Record<string, number> } = { seconds: 0, visited: [], traced: {} };
  const lines = readline.createInterface({ input: fs.createReadStream(tracePath, { encoding: "utf8" }), crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line.trim()) continue;
    const peek = peekLine(line);
    if (!peek) continue;
    if (start) {
      traced.set(peek.type, (traced.get(peek.type) ?? 0) + 1);
      lastT = Math.max(lastT, peek.t);
    }
    if (!PARSED.has(peek.type)) continue;
    let record: Record<string, unknown>;
    try {
      record = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }
    // A team's other bots wrote their own; the run's are its first bot's.
    if (record.bot !== undefined && peek.type !== "run_start" && peek.type !== "run_end") continue;
    switch (peek.type) {
      case "run_start": {
        start = record;
        startT = peek.t;
        lastT = peek.t;
        startStages = stagesOf(record.stages);
        replay = stageList(startStages);
        const from = obj(record.resumedFrom);
        const counts: Record<string, number> = {};
        for (const [type, n] of Object.entries(obj(from?.traced) ?? {})) if (typeof n === "number") counts[type] = n;
        prior = { seconds: num(from?.seconds) ?? 0, visited: arr<unknown>(from?.visited).filter((d): d is string => typeof d === "string"), traced: counts };
        break;
      }
      case "run_end":
        end = record;
        break;
      case "state":
        if (start && typeof record.dimension === "string") visited.add(record.dimension);
        if (start && replay.some((s) => !s.met)) {
          const counts = { ...prior.traced };
          for (const [type, n] of traced) counts[type] = (counts[type] ?? 0) + n;
          markMetStages(replay, prior.seconds + (peek.t - startT) / 1000, stateOfRecord(record, { visited: [...new Set([...prior.visited, ...visited])], traced: counts }));
        }
        break;
      case "stage_met": {
        const met = metOf(record);
        if (start && met) metTraced.push(met);
        break;
      }
      case "memory_final":
        memory = { places: arr(record.places), notes: arr(record.notes), helpers: arr(record.helpers), containers: arr(record.containers), profile: typeof record.profile === "string" ? record.profile : "" };
        break;
      case "tasks_final":
        tasks = { queue: arr(record.queue), plan: (obj(record.plan) as SavedTask | null) ?? null, open: arr(record.open), journal: arr(record.journal) };
        break;
      case "brain_compaction":
        if (typeof record.summary === "string" && record.summary.trim()) summary = { text: record.summary, compaction: num(record.compaction) ?? 0, t: peek.t };
        break;
      case "brain_llm": {
        const total = obj(record.total);
        if (total) lastUsage = usageOf(total);
        break;
      }
      case "warped_seen":
      case "fortress_seen": {
        const at = vec(record.at);
        const warped = peek.type === "warped_seen";
        if (start && at) (warped ? seen.warped : seen.fortresses).push({ at, block: typeof record.block === "string" ? record.block : warped ? "warped_nylium" : "nether_bricks", from: vec(record.from), t: peek.t });
        break;
      }
      case "nether_ground": {
        const what = typeof record.what === "string" ? record.what : "fortress";
        if (start) {
          if (!ground.has(what)) ground.set(what, new Map());
          joinGround(ground.get(what)!, record.cells);
        }
        break;
      }
      case "lava_lake_seen": {
        const at = vec(record.at);
        if (start && at && (record.fit === "edge" || record.fit === "room")) seen.lavaLakes.push({ at, still: num(record.still) ?? 1, fit: record.fit, from: vec(record.from), t: peek.t });
        break;
      }
    }
  }
  if (!start) throw new Error(`--resume: ${tracePath} has no run_start (not an eval run's trace)`);
  const before = obj(start.resumedFrom);
  let earlierSummary: ResumeState["summary"] = null;
  // The run it resumed, the trace its run_start names (11w), read once: 11x takes its sightings always (a chain once round).
  const within = new Set([...chain, path.resolve(tracePath)]);
  const earlierTrace = typeof before?.trace === "string" && before.trace !== tracePath && !within.has(path.resolve(before.trace)) && fs.existsSync(before.trace) ? before.trace : null;
  let earlier: ResumeState | null = null;
  if (earlierTrace) {
    try {
      earlier = await readResume(earlierTrace, within);
    } catch (error) {
      // Only 11w's memory needs it; the sightings go without.
      if (!memory || !tasks) throw error;
    }
  }
  // 11w: a resumed run stopped from outside (docker stop: no memory_final, no tasks_final) takes the memory and the plan
  // of the run it resumed (z11c-s2r, stopped to go on with a fix, 2026-11-27).
  if (earlier && (!memory || !tasks)) {
    memory ??= earlier.memory;
    tasks ??= earlier.tasks;
    if (!summary) earlierSummary = earlier.summary;
  }
  const ownSeconds = num(end?.seconds) ?? Math.max(0, (lastT - startT) / 1000);
  const t0 = num(obj(start.clock)?.t0EpochMs);
  const when = (t: number): number | null => (t0 !== null ? t0 + t : null);
  const own: ResumeSightings = {
    warped: seen.warped.map(({ t, ...s }) => ({ ...s, seenAt: when(t) })),
    lavaLakes: seen.lavaLakes.map(({ t, ...s }) => ({ ...s, seenAt: when(t) })),
    fortresses: seen.fortresses.map(({ t, ...s }) => ({ ...s, seenAt: when(t) })),
    ...(ground.size > 0 ? { netherGround: Object.fromEntries([...ground].map(([what, cells]) => [what, [...cells.values()]])) } : {})
  };
  const run = num(start.run) ?? 1;
  const ownUsage = end && obj(end.usage) ? usageOf(end.usage) : (lastUsage ?? usageOf(null));
  for (const d of arr<string>(before?.visited)) if (typeof d === "string") visited.add(d);
  for (const [type, n] of Object.entries(obj(before?.traced) ?? {})) if (typeof n === "number") traced.set(type, (traced.get(type) ?? 0) + n);
  return {
    trace: tracePath,
    seconds: Math.round(((num(before?.seconds) ?? 0) + ownSeconds) * 1000) / 1000,
    id: t0 !== null ? `${t0}-${run}` : null,
    scenario: typeof start.scenario === "string" ? start.scenario : null,
    outcome: end && typeof end.outcome === "string" ? end.outcome : null,
    usage: addUsage(usageOf(before?.usage), ownUsage),
    memory,
    tasks,
    summary: summary ? { text: summary.text, compaction: summary.compaction, at: t0 !== null ? new Date(t0 + summary.t).toISOString() : null } : earlierSummary,
    visited: [...visited],
    traced: Object.fromEntries(traced),
    sightings: mergeSightings(earlier?.sightings, own),
    // 12q: a mark without its stage's words gets them from the stages this trace's run_start names (its own time's).
    stagesMet: mergeMet(
      arr<unknown>(before?.stagesMet).flatMap((m) => metOf(m) ?? []).map((m) => named(m, startStages)),
      earlier?.stagesMet,
      metTraced.map((m) => named(m, startStages)),
      replay.flatMap((s) => (s.met ? [s.met] : []))
    )
  };
}

/** 11x: what resumeSightings put back, for the trace (resume_sightings): read from the traces, kept new in the body's books. */
export interface SightingsResumed {
  warped: { read: number; kept: number };
  lavaLakes: { read: number; kept: number };
  fortresses: { read: number; kept: number };
  /** 13k: the Nether ground's cells read and kept as the searches' own (only when the old run traced any). */
  netherGround?: { read: number; kept: number };
}

/**
 * 11x: the old run's sightings back into the body's books (the bot's own, kept in the process), as the eyes left them:
 * the warped forests (mc.pearlHunt goes to the nearest worth the hunt), the lava lakes fit for the cast (mc.castPortal
 * goes to the nearest), the fortresses (mc.findFortress walks back to one within its reach). Told to no one: the new
 * trace's warped_seen, lava_lake_seen and fortress_seen stay the new eyes' own. Not in any trace and so not back: a
 * forest's judgement (a patch or a forest), the hunts' marks of a visit (forests told, hunted, barren), the portal the
 * bot came by, a fortress found first on the visit, the cast's memory and frames.
 */
export function resumeSightings(bot: Bot, sightings: ResumeSightings): SightingsResumed {
  return {
    warped: { read: sightings.warped.length, kept: restoreWarped(bot, sightings.warped) },
    lavaLakes: { read: sightings.lavaLakes.length, kept: restoreLavaLakes(bot, sightings.lavaLakes) },
    fortresses: { read: sightings.fortresses.length, kept: restoreFortresses(bot, sightings.fortresses) },
    // 13k: the ground the fortress search had searched: its calls go on from it, not over it again.
    ...(sightings.netherGround && Object.keys(sightings.netherGround).length > 0 ? { netherGround: groundBack(bot, sightings.netherGround) } : {})
  };
}

/** 13k: each search's ground back into its memory; the cells read and kept in all. */
function groundBack(bot: Bot, ground: Record<string, number[][]>): { read: number; kept: number } {
  let read = 0;
  let kept = 0;
  for (const [what, cells] of Object.entries(ground)) {
    read += cells.length;
    kept += restoreSearchedGround(bot, cells, what);
  }
  return { read, kept };
}

/** Why the eval's arguments cannot take --resume, or null when they can; the old run's checks once it is read. */
export function resumeRefusal(p: { runs: number; parallel: number | null; team: boolean; scenario: string; budgetSeconds: number; resume?: Pick<ResumeState, "scenario" | "seconds" | "trace"> }): string | null {
  if (p.runs !== 1) return `--resume goes on with one run: give -n 1 (got ${p.runs})`;
  if (p.parallel !== null) return "--resume runs on the server whose world it goes on in (MC_SERVER): leave out --parallel";
  if (p.team) return `--resume is for a run with one agent; ${p.scenario} has a team`;
  if (!p.resume) return null;
  if (p.resume.scenario !== null && p.resume.scenario !== p.scenario) return `--resume: ${p.resume.trace} is a run of ${p.resume.scenario}, not of ${p.scenario}`;
  if (p.resume.seconds >= p.budgetSeconds) return `--resume: the old run's ${Math.round(p.resume.seconds)} s already reach ${p.scenario}'s budget of ${p.budgetSeconds} s`;
  return null;
}

/** "5 h 0 min". */
export function hoursText(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** What the model is told first: this run goes on with an earlier one, in the same world, toward the same goal. */
export function resumeNote(resume: Pick<ResumeState, "seconds" | "outcome">): string {
  const how = resume.outcome === "timeout" ? "on its time budget" : resume.outcome ? `(${resume.outcome})` : "without a word";
  return `This run resumes an earlier run that the harness ended ${how} after ${hoursText(resume.seconds)}: the same goal, the same world as that run left it, the bot where it stood with what it carried, the same memory and plan. The run's clock goes on from there.`;
}

/** The summary to go on from: the later of the plan's own and the trace's last compaction (the trace's on a tie). */
export function pickSummary(plan: SavedTask["summary"] | undefined, traced: CompactionSummary | null): CompactionSummary | null {
  const own = plan && typeof plan.text === "string" && plan.text.trim() ? { text: plan.text, compaction: plan.compaction ?? 0, at: plan.at ?? null } : null;
  if (!traced) return own;
  if (!own) return traced;
  return traced.compaction >= own.compaction ? { ...traced, at: traced.at ?? own.at } : own;
}

/** What seedRunMemory put back, for the trace (memory_resumed). */
export interface Seeded {
  places: number;
  notes: number;
  helpers: number;
  containers: number;
  profile: boolean;
  queue: number;
  plans: string[];
  journal: number;
  /** The task the summary went into and the compaction it is from; null without a task to go on with. */
  summary: { task: string; compaction: number | null } | null;
  /** 19j3: the first way into the Nether recorded (the old run was in it: brain/memory/netherRecord.ts). */
  nether: boolean;
}

function writeJson(file: string, data: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
}

/**
 * Seeds a run's fresh memory root with what the old run left, in the files the stores read (MemoryStore,
 * TaskStore, TaskQueue under `<root>/<world>/`; 21h2: the helpers in `<root>/helpers.json`, the file every
 * world of a memory shares, brain/memory/helpersFile.ts): places, helpers and containers as they were; each agent's
 * notes into its knowledge.md with their times; the profile; the queue; every open plan (and the current one);
 * the journal. The task the queue takes next gets the last summary, with the note that this run resumes the
 * old one: the loop's resumed first message carries it (loop.ts resumedFirstMessage), as after a restart.
 */
export function seedRunMemory(root: string, world: string, agent: string, resume: Pick<ResumeState, "memory" | "tasks" | "summary" | "seconds" | "outcome"> & Partial<Pick<ResumeState, "visited">>, now: Date = new Date()): Seeded {
  const dir = path.join(root, worldDirName(world));
  fs.mkdirSync(dir, { recursive: true });
  const memory = resume.memory;
  const seeded: Seeded = { places: 0, notes: 0, helpers: 0, containers: 0, profile: false, queue: 0, plans: [], journal: 0, summary: null, nether: false };
  // 19j3: the old run (or its own earlier part) was in the Nether: the way in of this run is a later one (the gate's 16, src/body/netherFirstFood.ts).
  if (resume.visited?.includes("the_nether")) seeded.nether = writeNetherRecord(netherRecordFile(dir, agent), agent, now);
  if (memory) {
    writeJson(path.join(dir, "places.json"), memory.places);
    writeJson(path.join(root, HELPERS_FILE), memory.helpers);
    writeJson(path.join(dir, "containers.json"), memory.containers);
    fs.writeFileSync(path.join(dir, PLACES_VIEW_FILE), placesView(path.basename(dir), memory.places, memory.containers));
    const byAgent = new Map<string, Note[]>();
    for (const note of memory.notes) {
      if (!note || typeof note.topic !== "string" || typeof note.text !== "string") continue;
      const who = typeof note.by === "string" && note.by.trim() ? note.by.trim() : agent;
      byAgent.set(who, [...(byAgent.get(who) ?? []), note]);
    }
    for (const [who, notes] of byAgent) {
      let text = knowledgeTemplate(who);
      for (const note of notes) text = addNote(text, { topic: cleanTopic(note.topic) || "notes", text: note.text, time: String(note.time ?? "") });
      const file = path.join(dir, AGENTS_DIR, agentDirName(who), KNOWLEDGE_FILE);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    }
    if (memory.profile.trim()) {
      const file = path.join(dir, AGENTS_DIR, agentDirName(agent), PROFILE_FILE);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, `${profileTemplate(agent)}\n${memory.profile.trim()}\n`);
      seeded.profile = true;
    }
    seeded.places = memory.places.length;
    seeded.notes = memory.notes.length;
    seeded.helpers = memory.helpers.length;
    seeded.containers = memory.containers.length;
  }
  const tasks = resume.tasks;
  const name = agentFileName(agent);
  const plans = new Map<string, SavedTask>();
  for (const task of [...(tasks?.open ?? []), ...(tasks?.plan ? [tasks.plan] : [])]) if (task && typeof task.id === "string") plans.set(task.id, structuredClone(task));
  // The task the queue takes next goes on from the last summary, told that this run resumes the old one.
  const next = tasks ? nextTask(tasks.queue) : null;
  const target = (next ? plans.get(next.id) : undefined) ?? (tasks?.plan && tasks.plan.status === "open" ? plans.get(tasks.plan.id) : undefined) ?? null;
  if (target) {
    const summary = pickSummary(target.summary, resume.summary);
    const note = resumeNote(resume);
    target.summary = summary
      ? { text: `${note} Your last summary from that run:\n\n${summary.text}`, at: summary.at ?? now.toISOString(), compaction: summary.compaction }
      : { text: `${note} That run wrote no summary.`, at: now.toISOString(), compaction: 0 };
    seeded.summary = { task: target.id, compaction: summary ? summary.compaction : null };
  }
  for (const task of plans.values()) {
    writeJson(path.join(dir, `plans.${name}`, `${agentFileName(task.id)}.json`), task);
    seeded.plans.push(task.id);
  }
  if (tasks) {
    writeJson(path.join(dir, `queue.${name}.json`), { version: 1, agent, rev: 1, tasks: tasks.queue });
    writeJson(path.join(dir, `journal.${name}.json`), tasks.journal);
    seeded.queue = tasks.queue.length;
    seeded.journal = tasks.journal.length;
  }
  return seeded;
}
