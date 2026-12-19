import fs from "node:fs";
import path from "node:path";
import { worldDirName } from "../memory/store";
import { agentFileName, newTaskId, sameGoal } from "./store";
import { withFileLock, writeAtomic } from "../memory/files";
import { lookFiles, offLoopKnobs } from "../../core/offLoop";

export type Priority = "normal" | "urgent";

/**
 * Where a task stands in the queue.
 * - waiting: not started, or added again after it stopped.
 * - running: the agent works on it; also what a task stays in when its process ended (Ctrl-C), so
 *   the next start goes on with it first.
 * - set_aside: an urgent task put it aside; it goes on from its plan before any normal task waiting.
 * - stopped: a limit or an error ended its work; open, but not taken again by itself (adding the
 *   same goal again, or `--resume`, puts it back).
 * - done: finished, or given up by the model (`outcome` says which).
 * - cancelled: someone took it off the queue.
 */
export type QueueState = "waiting" | "running" | "set_aside" | "stopped" | "done" | "cancelled";

/** sub3: the most of an owner's own words kept with a task, in characters. */
export const SAID_CLIP = 800;

export interface QueuedTask {
  /** Also the id of its plan file and journal entry. */
  id: string;
  goal: string;
  priority: Priority;
  addedAt: string;
  /** Who added it, as free text for now: "cli", "harness", later a player's name. */
  addedBy: string;
  state: QueueState;
  startedAt?: string;
  endedAt?: string;
  /** How its work ended last: "finished", "gave_up", "limit: ...", "error: ...", "cancelled by ...". */
  outcome?: string;
  /** Times an urgent task put it aside. */
  putAside?: number;
  /**
   * Set when a task that has a plan is cancelled: its plan and journal entry are the agent's to
   * close (the agent's process is the only writer of those), and it does so the next time it looks.
   */
  closePending?: boolean;
  /** The team board's task this is (src/brain/team/board.ts): claimed there, and ended there too. */
  board?: string;
  /**
   * sub3: the owner's own words in chat that this task was made of, as they wrote them (a line each,
   * the latest last). The goal is the chat model's sentence for them, and what it leaves out ("feel
   * free to use 4 sub-agents for it") is read here: by the router, for the number of agents asked for.
   */
  said?: string;
}

interface QueueFile {
  version: 1;
  agent: string;
  /** Goes up with every write: a running agent compares it to notice a change without reading all of it. */
  rev: number;
  tasks: QueuedTask[];
}

/** Ended tasks kept in the queue file; the journal has the rest. */
const MAX_ENDED = 30;

const OPEN: ReadonlySet<QueueState> = new Set(["waiting", "running", "set_aside", "stopped"]);

export function isOpen(task: QueuedTask): boolean {
  return OPEN.has(task.state);
}


/**
 * Which task to work on next. A task left running by a process that ended goes on first; then urgent
 * tasks, the oldest first; then a task an urgent one put aside; then normal tasks, the oldest first.
 */
export function nextTask(tasks: readonly QueuedTask[]): QueuedTask | null {
  const byAdded = (a: QueuedTask, b: QueuedTask): number => a.addedAt.localeCompare(b.addedAt);
  const running = tasks.find((t) => t.state === "running");
  if (running) return running;
  const waiting = tasks.filter((t) => t.state === "waiting").sort(byAdded);
  return waiting.find((t) => t.priority === "urgent") ?? tasks.find((t) => t.state === "set_aside") ?? waiting[0] ?? null;
}

/** What a queue file's text says: its tasks, or an empty queue for anything that is not one (as `read` takes it). */
function queueOf(text: string, agent: string): QueueFile {
  const parsed = JSON.parse(text) as QueueFile;
  return parsed && Array.isArray(parsed.tasks) ? parsed : { version: 1, agent, rev: 0, tasks: [] };
}

/**
 * The queue of an agent's tasks in a world, `queue.<agent>.json` beside its plan files: what is to
 * be done, in what order, and where each task stands. Several processes use it at once (the agent
 * that works it, a command that adds or cancels a task), so every change is a read, change and write
 * under a lock file of a few milliseconds. Without a directory it lives in memory only.
 *
 * 28c3 (docs/phases/28c3.md): the looks that come again and again (the agent's every pollMs, the dashboard's every
 * second) read with `looked` and `lookedRevision`: off the event loop, the last answer kept while a read is under way
 * (src/core/offLoop.ts). `list`, `revision`, `next` and every change read and write at once, as before.
 */
export class TaskQueue {
  private memory: QueueFile;
  readonly file: string | null;
  /** 28c3: the file as this object knows it last: a look's read, or its own read or write (newer than any look begun before). */
  private last: QueueFile | null = null;
  /** 28c3: goes up with each read and write at once: a look begun before one is not taken (it may have read an older file). */
  private known = 0;
  /** 28c3: a look under way (waiting for its turn or reading): never a second one of this queue. */
  private looking = false;

  private constructor(dir: string | null, readonly agent: string, private readonly now: () => Date) {
    this.file = dir ? path.join(dir, `queue.${agentFileName(agent)}.json`) : null;
    this.memory = { version: 1, agent, rev: 0, tasks: [] };
  }

  static open(root: string, world: string, agent: string, now: () => Date = () => new Date()): TaskQueue {
    const dir = path.join(root, worldDirName(world));
    fs.mkdirSync(dir, { recursive: true });
    return new TaskQueue(dir, agent, now);
  }

  /** 21h: the queue of `agent` in this directory (a world's, or an old one a migration reads), made when missing. */
  static at(dir: string, agent: string, now: () => Date = () => new Date()): TaskQueue {
    fs.mkdirSync(dir, { recursive: true });
    return new TaskQueue(dir, agent, now);
  }

  static inMemory(agent = "agent", now: () => Date = () => new Date()): TaskQueue {
    return new TaskQueue(null, agent, now);
  }

  /** Every task in the file, in the order they were added. */
  list(): QueuedTask[] {
    return this.read().tasks.map((t) => ({ ...t }));
  }

  /** The number that changes with every write; cheap to compare. */
  revision(): number {
    return this.read().rev;
  }

  get(id: string): QueuedTask | null {
    return this.list().find((t) => t.id === id) ?? null;
  }

  /**
   * 28c3: every task as last read, for a look that comes again and again (the agent's watch of its queue, the
   * dashboard's look): it never waits for the file. A read of it is begun off the event loop when none is under way, and
   * its answer is the next look's: a change of the file is seen one look later than `list()` sees it, a change this
   * object made itself at once. Off (offLoopKnobs): `list()`.
   */
  looked(): QueuedTask[] {
    return this.look().tasks.map((t) => ({ ...t }));
  }

  /** 28c3: the revision as last read (`looked`); off: `revision()`. */
  lookedRevision(): number {
    return this.look().rev;
  }

  next(): QueuedTask | null {
    return nextTask(this.read().tasks);
  }

  /**
   * Adds a task. A goal that is open in the queue already is not added twice: that task stays, an
   * urgent add makes it urgent, and a stopped one waits again. `added` says which.
   */
  add(input: { goal: string; priority?: Priority; by?: string; board?: string; said?: string }): { task: QueuedTask; added: boolean } {
    const goal = input.goal.trim();
    const said = input.said?.trim().slice(0, SAID_CLIP) || undefined;
    if (!goal) throw new Error("a task needs a goal");
    const priority = input.priority ?? "normal";
    let result!: { task: QueuedTask; added: boolean };
    this.change((file) => {
      const same = file.tasks.find((t) => isOpen(t) && sameGoal(t.goal, goal));
      if (same) {
        if (priority === "urgent") same.priority = "urgent";
        if (same.state === "stopped") same.state = "waiting";
        if (input.board) same.board = input.board;
        if (said) same.said = said;
        result = { task: { ...same }, added: false };
        return;
      }
      const at = this.now();
      const task: QueuedTask = { id: newTaskId(at, (id) => file.tasks.some((t) => t.id === id)), goal, priority, addedAt: at.toISOString(), addedBy: input.by?.trim() || "unknown", state: "waiting", ...(input.board ? { board: input.board } : {}), ...(said ? { said } : {}) };
      file.tasks.push(task);
      result = { task: { ...task }, added: true };
    });
    return result;
  }

  /**
   * Cancels a task by its id, or by its number in `list()` counted from 1. A task that never started
   * is simply cancelled; one with a plan is marked for the agent to close (`closePending`). Null when
   * there is no such open task.
   */
  cancel(which: string, by = "unknown"): QueuedTask | null {
    let result: QueuedTask | null = null;
    this.change((file) => {
      const n = /^\d+$/.test(which) ? Number(which) : NaN;
      const task = Number.isInteger(n) && n >= 1 && n <= file.tasks.length ? file.tasks[n - 1] : file.tasks.find((t) => t.id === which);
      if (!task || !isOpen(task)) return;
      const started = task.state !== "waiting" || task.startedAt !== undefined;
      task.state = "cancelled";
      task.outcome = `cancelled by ${by}`;
      task.endedAt = this.now().toISOString();
      if (started) task.closePending = true;
      result = { ...task };
    });
    return result;
  }

  /** Puts stopped tasks back to waiting (`--resume`); returns how many. */
  resumeStopped(): number {
    let count = 0;
    this.change((file) => {
      for (const task of file.tasks.filter((t) => t.state === "stopped")) {
        task.state = "waiting";
        count += 1;
      }
    });
    return count;
  }

  /**
   * 21h: open tasks taken out of this queue, to follow the agent into another world (src/brain/memory/worlds.ts). The ended
   * ones stay with the world they ended in. 21h3: `which` names the ones that go (all open ones without it); the others stay.
   */
  takeOpen(which: (task: QueuedTask) => boolean = () => true): QueuedTask[] {
    let taken: QueuedTask[] = [];
    const goes = (t: QueuedTask): boolean => isOpen(t) && which(t);
    this.change((file) => {
      taken = file.tasks.filter(goes).map((t) => ({ ...t }));
      file.tasks = file.tasks.filter((t) => !goes(t));
    });
    return taken;
  }

  /**
   * 21h: tasks another world's queue gave up (takeOpen) put into this one as they were, at the end. A task of the same id,
   * or an open one of the same goal, is here already and stays as it is: those are not brought. Returns the ones brought.
   */
  bring(tasks: readonly QueuedTask[]): QueuedTask[] {
    const brought: QueuedTask[] = [];
    if (tasks.length === 0) return brought;
    this.change((file) => {
      for (const task of tasks) {
        if (file.tasks.some((t) => t.id === task.id || (isOpen(t) && sameGoal(t.goal, task.goal)))) continue;
        file.tasks.push({ ...task });
        brought.push({ ...task });
      }
    });
    return brought;
  }

  /** Changes one task (the agent's bookkeeping); null when it is not there. */
  update(id: string, change: (task: QueuedTask) => void): QueuedTask | null {
    let result: QueuedTask | null = null;
    this.change((file) => {
      const task = file.tasks.find((t) => t.id === id);
      if (!task) return;
      change(task);
      result = { ...task };
    });
    return result;
  }

  private read(): QueueFile {
    if (!this.file) return this.memory;
    return this.knew(this.readFile(this.file));
  }

  private readFile(file: string): QueueFile {
    try {
      return queueOf(fs.readFileSync(file, "utf8"), this.agent);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return { version: 1, agent: this.agent, rev: 0, tasks: [] };
      // Read while another process renamed it into place, or damaged: one more try, then empty.
      try {
        return JSON.parse(fs.readFileSync(file, "utf8")) as QueueFile;
      } catch {
        return { version: 1, agent: this.agent, rev: 0, tasks: [] };
      }
    }
  }

  /** 28c3: what a read or write at once found or left: the looks' answer from now on (a copy: a caller may change its own). */
  private knew(file: QueueFile): QueueFile {
    if (!offLoopKnobs.on) return file;
    this.last = structuredClone(file);
    this.known += 1;
    return file;
  }

  /** 28c3: the answer of the last read (begun again here when none is under way); the first look of all reads at once. */
  private look(): QueueFile {
    if (!this.file || !offLoopKnobs.on || this.last === null) return this.read();
    this.lookAgain(this.file);
    return this.last;
  }

  /**
   * 28c3: one read of the file off the event loop, in its turn on the looks' thread (src/core/offLoop.ts). Its answer is
   * kept unless a read or write at once came after it began. A file that is gone is an empty queue, as `read` has it; a
   * read that fails otherwise (a file half renamed, damaged) keeps the last answer, and the next look reads again.
   */
  private lookAgain(file: string): void {
    if (this.looking) return;
    this.looking = true;
    const known = this.known;
    const keep = (answer: QueueFile): void => {
      if (this.known === known) this.last = answer;
    };
    lookFiles
      .readFile(file)
      .then(
        (text) => {
          try {
            keep(queueOf(text, this.agent));
          } catch {
            // not readable now: the last answer stands
          }
        },
        (error: unknown) => {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") keep({ version: 1, agent: this.agent, rev: 0, tasks: [] });
        }
      )
      .finally(() => {
        this.looking = false;
      });
  }

  /** Read, change and write under the lock (src/brain/memory/files.ts); ended tasks beyond MAX_ENDED drop out (the journal has them). */
  private change(apply: (file: QueueFile) => void): void {
    const write = (): void => {
      // 28c3: read here without telling the looks: they learn the file once it is written (a write that fails changed nothing).
      const file = this.file ? this.readFile(this.file) : this.read();
      apply(file);
      const ended = file.tasks.filter((t) => !isOpen(t) && !t.closePending);
      const drop = new Set(ended.slice(0, Math.max(0, ended.length - MAX_ENDED)));
      file.tasks = file.tasks.filter((t) => !drop.has(t));
      file.rev += 1;
      if (this.file) {
        writeAtomic(this.file, file);
        this.knew(file);
      } else this.memory = file;
    };
    if (this.file) withFileLock(this.file, write);
    else write();
  }
}
