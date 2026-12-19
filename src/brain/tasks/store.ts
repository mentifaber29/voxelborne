import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Condition } from "../../core/conditions";
import { worldDirName } from "../memory/store";
import type { PlanStep } from "../plan";

/**
 * How a task, or a session of it, ended. "stopped" (Ctrl-C, a limit, an error) and "set_aside" (an
 * urgent task came first) leave it open: it goes on from its plan later. "cancelled" is someone's
 * decision; "abandoned" is round 1's word for a task a new goal replaced, kept for old journals and
 * for use without a queue.
 */
export type TaskOutcome = "finished" | "gave_up" | "abandoned" | "stopped" | "set_aside" | "cancelled";

/** Outcomes after which the task goes on later from its plan. */
const STAYS_OPEN: ReadonlySet<TaskOutcome> = new Set(["stopped", "set_aside"]);

/** One context, or one process, that worked on the task. */
export interface SessionRecord {
  startedAt: string;
  /** Absent while the session runs, or when its process died without a word. */
  endedAt?: string;
  /** finished, gave_up, limit or stopped, with the reason for a limit. */
  how?: string;
  /** The session went on from a saved plan. */
  resumed: boolean;
  llmCalls: number;
  deaths: number;
}

/** A director's milestone as saved: what the director wrote and what code checked. */
export interface SavedMilestone {
  title: string;
  instruction: string;
  doneWhen?: Condition;
  status: "pending" | "done" | "failed";
  attempts: number;
  verified: boolean;
  verifiedAt?: string;
  lastCheck?: string;
  /** Worker runs that ended with it not done, as written (two refuse a third). */
  failures?: number;
}

/** The plan file: the task an agent works on in a world. */
export interface SavedTask {
  version: 1;
  id: string;
  agent: string;
  goal: string;
  /** "open" until it ends; a stopped or set aside task stays open. */
  status: "open" | "finished" | "gave_up" | "abandoned" | "cancelled";
  /** What the model said will show the goal is reached, when code cannot check it. */
  criterion?: string;
  startedAt: string;
  updatedAt: string;
  sessions: SessionRecord[];
  steps: PlanStep[];
  /** Under a director: the milestone these steps belong to (its title). */
  stepsFor?: string;
  milestones?: SavedMilestone[];
  /** The model's latest summary of the work, written at a compaction. */
  summary?: { text: string; at: string; compaction: number };
  /** Knowledge packs read for this task (src/brain/packs), first time each: later contexts are told, not given their text. */
  packsRead?: Array<{ id: string; at: string }>;
  /** rt2: the packs the step router named for the step last started on (src/brain/stepRouter.ts), so a context made anew marks them without asking again. */
  stepPacks?: { title: string; packs: string[]; by: "model" | "rules"; underground?: boolean; cubes?: boolean };
}

/** One finished (or stopped) task, for later planning. */
export interface JournalEntry {
  id: string;
  goal: string;
  criterion?: string;
  outcome: TaskOutcome;
  /** What finish claimed; absent when the model never called it. */
  claimedSuccess?: boolean;
  startedAt: string;
  endedAt: string;
  /** Time spent in sessions, over all of them. */
  workedSeconds: number;
  sessions: number;
  deaths: number;
  llmCalls: number;
  steps: { done: number; total: number };
  /** Times an urgent task put it aside. */
  putAside?: number;
  /**
   * What went wrong and stays true, as code saw it, over all sessions: deaths, a limit, an error that
   * ended a session, set aside for another task.
   */
  problems: string[];
  /**
   * What the latest session left, as code saw it when that session ended: steps not done with their
   * tries, a claimed success whose last check never held. Replaced at every session end, so a task
   * finished later does not keep what an earlier, stopped session left open. Absent when nothing.
   */
  atEnd?: string[];
  /** The model's own words: its finish summary, or its last words when it stopped calling tools. */
  summary?: string;
  /** What the model said at finish it observed for the criterion. */
  observed?: string;
}

export interface SessionEnd {
  /** finished, gave_up, limit, stopped, set aside or cancelled, with the reason. */
  how: string;
  outcome: TaskOutcome;
  llmCalls: number;
  deaths: number;
  claimedSuccess?: boolean;
  summary?: string;
  observed?: string;
  /** Lines that stay true: deaths, a limit, an error. Added to the earlier sessions' ones. */
  problems: string[];
  /** The state this session left: steps open, a claim the checks did not bear out. Replaces the earlier session's. */
  atEnd?: string[];
}

const MAX_JOURNAL = 200;
/** Plan files of ended tasks kept on disk; the journal keeps their record after that. */
const MAX_CLOSED_PLANS = 50;
const MAX_PROBLEMS = 8;
const MAX_TEXT = 1200;

const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max)}...` : text);

/** Two goals are the same task when they differ only in case and spacing. */
export function sameGoal(a: string, b: string): boolean {
  const norm = (s: string): string => s.trim().replace(/\s+/g, " ").toLowerCase();
  return norm(a) === norm(b);
}

function writeAtomic(file: string, data: unknown): void {
  const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`);
  fs.renameSync(tmp, file);
}

function readJson(file: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as unknown;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    // A damaged file is kept for a human to look at; the agent starts without it instead of failing.
    fs.renameSync(file, `${file}.damaged-${Date.now()}`);
    return null;
  }
}

function isTask(value: unknown): value is SavedTask {
  const v = value as Partial<SavedTask> | null;
  return !!v && v.version === 1 && typeof v.goal === "string" && typeof v.id === "string" && Array.isArray(v.steps) && Array.isArray(v.sessions);
}

/** The file name part for an agent: its bot's name, made safe. */
export function agentFileName(agent: string): string {
  return agent.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 40) || "agent";
}

const seconds = (from: string, to: string): number => Math.max(0, (Date.parse(to) - Date.parse(from)) / 1000);

/**
 * A task's id: when it was made (to the second), and six random hex digits, drawn again while
 * `taken` says the id is in use. The queue gives its tasks these too. (5f: with four digits, 41 tasks
 * added within one second, as a test does, shared an id about 1 time in 100, and a queue test saw
 * two tasks waiting where one was.)
 */
export function newTaskId(now: Date, taken: (id: string) => boolean = () => false): string {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\..*$/, "");
  for (;;) {
    const id = `${stamp}-${randomBytes(3).toString("hex")}`;
    if (!taken(id)) return id;
  }
}

/**
 * The tasks an agent works on and the journal of the ones before, per agent (the bot's name) and
 * world, beside the memory files: one plan file per task in `plans.<agent>/<task id>.json`, and
 * `journal.<agent>.json`, human-readable JSON written atomically on every change. One task is the
 * current one (the one this process works on); others stay open beside it when they were stopped
 * or set aside, each with its plan. Only the agent's own process writes these files. Without a
 * directory it lives in memory only.
 */
export class TaskStore {
  private readonly tasks = new Map<string, SavedTask>();
  private task: SavedTask | null = null;
  private entries: JournalEntry[];
  readonly plansDir: string | null;
  readonly journalFile: string | null;

  private constructor(readonly dir: string | null, readonly agent: string, private readonly now: () => Date) {
    const name = agentFileName(agent);
    this.plansDir = dir ? path.join(dir, `plans.${name}`) : null;
    this.journalFile = dir ? path.join(dir, `journal.${name}.json`) : null;
    if (dir && this.plansDir) {
      fs.mkdirSync(this.plansDir, { recursive: true });
      // Round 1 kept one plan file per agent; it becomes the first file of the directory.
      const old = path.join(dir, `plan.${name}.json`);
      const saved = readJson(old);
      if (isTask(saved)) writeAtomic(path.join(this.plansDir, `${saved.id}.json`), saved);
      if (fs.existsSync(old)) fs.rmSync(old);
      for (const file of fs.readdirSync(this.plansDir).filter((f) => f.endsWith(".json"))) {
        const task = readJson(path.join(this.plansDir, file));
        if (isTask(task)) this.tasks.set(task.id, task);
      }
    }
    const journal = this.journalFile ? readJson(this.journalFile) : null;
    this.entries = Array.isArray(journal) ? (journal as JournalEntry[]) : [];
  }

  /** Opens (and creates) the files of one agent in one world under `root`, as MemoryStore.open does. */
  static open(root: string, world: string, agent: string, now: () => Date = () => new Date()): TaskStore {
    const dir = path.join(root, worldDirName(world));
    fs.mkdirSync(dir, { recursive: true });
    return new TaskStore(dir, agent, now);
  }

  static inMemory(agent = "agent", now: () => Date = () => new Date()): TaskStore {
    return new TaskStore(null, agent, now);
  }

  clockNow(): Date {
    return this.now();
  }

  /** The task this process works on, open or ended. */
  get current(): SavedTask | null {
    return this.task;
  }

  /** The current task's plan file. */
  get planFile(): string | null {
    return this.task ? this.fileOf(this.task.id) : null;
  }

  /** A task by its id, open or ended (while its plan file is kept). */
  get(id: string): SavedTask | null {
    return this.tasks.get(id) ?? null;
  }

  /** Every open task, the latest updated first. */
  openTasks(): SavedTask[] {
    return [...this.tasks.values()].filter((t) => t.status === "open").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  /** The current task if it is open, else the open task updated last: what round 1's single plan file held. */
  openTask(): SavedTask | null {
    if (this.task && this.task.status === "open") return this.task;
    return this.openTasks()[0] ?? null;
  }

  get journal(): readonly JournalEntry[] {
    return this.entries;
  }

  /**
   * Starts work on `goal` without a queue, as round 1 did: an open task with the same goal goes on;
   * open tasks with another goal are closed as abandoned in the journal and a new one starts.
   */
  begin(goal: string): { task: SavedTask; resumed: boolean; abandoned: JournalEntry | null } {
    const same = this.openTasks().find((t) => sameGoal(t.goal, goal));
    if (same) {
      this.closeDeadSession(same);
      this.task = same;
      return { task: same, resumed: true, abandoned: null };
    }
    let abandoned: JournalEntry | null = null;
    for (const open of this.openTasks()) {
      this.closeDeadSession(open);
      abandoned = this.writeEntry(open, { outcome: "abandoned", problems: [`set aside unfinished for a new task: ${clip(goal.trim(), 160)}`] });
      open.status = "abandoned";
      this.write(open);
    }
    return { task: this.create(newTaskId(this.now(), (id) => this.tasks.has(id)), goal), resumed: false, abandoned };
  }

  /**
   * Starts work on the task with this id (a queue's task): its open plan goes on if there is one,
   * otherwise a new plan starts under that id. Other open tasks are left as they are.
   */
  beginTask(id: string, goal: string): { task: SavedTask; resumed: boolean } {
    const known = this.tasks.get(id);
    if (known && known.status === "open") {
      this.closeDeadSession(known);
      this.task = known;
      return { task: known, resumed: known.sessions.length > 0 || known.steps.length > 0 };
    }
    return { task: this.create(id, goal), resumed: false };
  }

  /** Opens a session on the current task. */
  startSession(resumed: boolean): SessionRecord {
    const task = this.require();
    const session: SessionRecord = { startedAt: this.now().toISOString(), resumed, llmCalls: 0, deaths: 0 };
    task.sessions.push(session);
    this.save();
    return session;
  }

  /** Writes the current task's plan file. */
  save(): void {
    if (this.task) this.write(this.task);
  }

  /**
   * Ends the current session and writes the task's journal entry, replacing the one an earlier
   * session of the same task wrote. "stopped" and "set_aside" leave the task open; the others close it.
   */
  endSession(end: SessionEnd): JournalEntry {
    const task = this.require();
    const session = task.sessions[task.sessions.length - 1];
    if (session && !session.endedAt) {
      session.endedAt = this.now().toISOString();
      session.how = end.how;
      session.llmCalls = end.llmCalls;
      session.deaths = end.deaths;
    }
    if (!STAYS_OPEN.has(end.outcome)) task.status = end.outcome as SavedTask["status"];
    const entry = this.writeEntry(task, end);
    this.save();
    this.prune();
    return entry;
  }

  /**
   * Closes an open task that is not running (a stopped or set aside one someone cancelled): its plan
   * file says so and its journal entry gets the outcome. Null when there is no such open task.
   */
  closeTask(id: string, outcome: "cancelled" | "abandoned", problems: string[]): JournalEntry | null {
    const task = this.tasks.get(id);
    if (!task || task.status !== "open") return null;
    this.closeDeadSession(task);
    const entry = this.writeEntry(task, { outcome, problems });
    task.status = outcome;
    this.write(task);
    this.prune();
    return entry;
  }

  private create(id: string, goal: string): SavedTask {
    const at = this.now().toISOString();
    this.task = { version: 1, id, agent: this.agent, goal: goal.trim(), status: "open", startedAt: at, updatedAt: at, sessions: [], steps: [] };
    this.tasks.set(id, this.task);
    this.save();
    return this.task;
  }

  private fileOf(id: string): string | null {
    return this.plansDir ? path.join(this.plansDir, `${agentFileName(id)}.json`) : null;
  }

  private write(task: SavedTask): void {
    task.updatedAt = this.now().toISOString();
    const file = this.fileOf(task.id);
    if (file) writeAtomic(file, task);
  }

  /** Plan files of ended tasks beyond the last MAX_CLOSED_PLANS go; their journal entries stay. */
  private prune(): void {
    const closed = [...this.tasks.values()].filter((t) => t.status !== "open" && t !== this.task).sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
    for (const task of closed.slice(0, Math.max(0, closed.length - MAX_CLOSED_PLANS))) {
      this.tasks.delete(task.id);
      const file = this.fileOf(task.id);
      if (file) fs.rmSync(file, { force: true });
    }
  }

  private require(): SavedTask {
    if (!this.task) throw new Error("no task: call begin first");
    return this.task;
  }

  /** A session whose process died has no end; it ended, at the latest, when the file was last written. */
  private closeDeadSession(task: SavedTask): void {
    const last = task.sessions[task.sessions.length - 1];
    if (last && !last.endedAt) {
      last.endedAt = task.updatedAt;
      last.how = "ended without a record (the process was gone)";
    }
  }

  private writeEntry(task: SavedTask, end: Partial<SessionEnd> & { outcome: TaskOutcome; problems: string[] }): JournalEntry {
    const at = this.now().toISOString();
    const previous = this.entries.find((e) => e.id === task.id);
    const worked = task.sessions.reduce((sum, s) => sum + seconds(s.startedAt, s.endedAt ?? at), 0);
    const problems = [...(previous?.problems ?? []), ...end.problems.map((p) => clip(p, 300))].slice(-MAX_PROBLEMS);
    // A session's end says what it left; one that is no session end (a task closed while not running) keeps the last one's.
    const atEnd = (end.atEnd ?? previous?.atEnd ?? []).map((p) => clip(p, 300)).slice(0, MAX_PROBLEMS);
    const putAside = (previous?.putAside ?? 0) + (end.outcome === "set_aside" ? 1 : 0);
    const keepsSummary = end.outcome === "abandoned" || end.outcome === "cancelled" || end.outcome === "set_aside";
    const entry: JournalEntry = {
      id: task.id,
      goal: task.goal,
      ...(task.criterion ? { criterion: task.criterion } : {}),
      outcome: end.outcome,
      ...(end.claimedSuccess !== undefined ? { claimedSuccess: end.claimedSuccess } : {}),
      startedAt: task.startedAt,
      endedAt: at,
      workedSeconds: Math.round(worked),
      sessions: task.sessions.length,
      deaths: task.sessions.reduce((sum, s) => sum + s.deaths, 0),
      llmCalls: task.sessions.reduce((sum, s) => sum + s.llmCalls, 0),
      steps: { done: task.steps.filter((s) => s.status === "done").length, total: task.steps.length },
      ...(putAside > 0 ? { putAside } : {}),
      problems,
      ...(atEnd.length > 0 ? { atEnd } : {}),
      ...(end.summary ? { summary: clip(end.summary.trim(), MAX_TEXT) } : previous?.summary && keepsSummary ? { summary: previous.summary } : {}),
      ...(end.observed ? { observed: clip(end.observed.trim(), MAX_TEXT) } : {})
    };
    const index = this.entries.findIndex((e) => e.id === task.id);
    if (index >= 0) this.entries.splice(index, 1);
    this.entries.push(entry);
    if (this.entries.length > MAX_JOURNAL) this.entries.splice(0, this.entries.length - MAX_JOURNAL);
    if (this.journalFile) writeAtomic(this.journalFile, this.entries);
    return entry;
  }
}
