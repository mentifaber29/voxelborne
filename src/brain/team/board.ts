import fs from "node:fs";
import path from "node:path";
import { worldDirName } from "../memory/store";
import { LOCK_STALE_MS, lockHolder, lockHost, withFileLock, writeTextAtomic } from "../memory/files";
import { sameGoal } from "../tasks/store";
import { lookFiles, offLoopKnobs } from "../../core/offLoop";

/**
 * The team's task board: tasks given to the team rather than to one agent, who has claimed which,
 * and how each ended; beside it what each agent last said about itself (where it is, what it
 * carries and does). One file per world, `board.json` beside the queues, shared by every agent of
 * the world and by the commands that post to it; every change is a read, change and write under a
 * lock file, as the queue's. A claim is made under that lock, so of two agents that try at once one
 * gets it. The agent that holds a claim renews it while it runs (`heartbeat`); a claim not renewed
 * for CLAIM_STALE_MS (its agent stopped, or its process died) is free for another to take.
 *
 * 28c4 (docs/phases/28c4.md, the owner's word of 2026-12-13): the board's repeated looks and its heartbeat off the event
 * loop, as 28c3 took the queue's look and the seat's beat off it. In the box the memory directory is a share of Docker
 * Desktop, and a synchronous call into it while it stalls holds the bot's loop (z28b's kick, 28c). With a teammate the
 * agent read this file every 500 ms (its wait's claim check, a board task's watch), the dashboard every second, and the
 * heartbeat read, changed and wrote it under the lock every 5 s. Now:
 * - the looks (`snapshot`, `claimable` and `get` with `looked`) answer what this object knows last and begin one read on
 *   the looks' thread (src/core/offLoop.ts) when none is under way; a read or write of this object at once is known at
 *   once, and a look's read begun before it is not taken;
 * - the heartbeat (`beat`) computes its change on the event loop with the same code as `heartbeat`, from the file as the
 *   look's read found it, and the looks' thread writes it under the board's lock only when the file is still that one (a
 *   compare-and-swap: lock, read, write, unlock in one call there); a file changed meanwhile is read under the lock and
 *   the change computed again, a lock not had within BEAT_LOCK_WAIT_MS skips the beat, a beat while this agent's last one
 *   is under way is skipped and counted, not queued. What it gives up reaches the caller when it lands.
 * Every other change (`claim`, `end`, `cancel`, `post`, `takeOpen`, `bring`, and `heartbeat` itself, the agent's first
 * and last) stays a synchronous read, change and write under the lock, and so do the plain reads (`list`, `get`,
 * `members`, `revision`). Off (offLoopKnobs, BRAIN_FILES_OFF_LOOP=off): every look reads at once and `beat` is `heartbeat`,
 * as on the line (85a32bb3).
 */

export type BoardState = "open" | "claimed" | "done" | "given_up" | "cancelled";

export interface BoardTask {
  /** Short, for chat: "b1", "b2", ... */
  id: string;
  goal: string;
  /** Who put it on the board: an owner, "cli", or the agent that shared a part of its task. */
  postedBy: string;
  /** Who hears how it ended: the owner who gave it; for a part, the agent that shared it. */
  for: string;
  postedAt: string;
  /** For a part: the board task it is a part of. */
  parent?: string;
  /** The chat line it came from: two agents that heard the same line post it once. */
  source?: { from: string; text: string };
  state: BoardState;
  claimedBy?: string;
  claimedAt?: string;
  /** When the claimer last said it is alive. */
  renewedAt?: string;
  endedAt?: string;
  /** "finished", "gave_up", "cancelled by ..." */
  outcome?: string;
  summary?: string;
  /** Agents whose claim ended without the task done; they do not claim it again. */
  tried?: string[];
  /** Claims taken over because they were not renewed. */
  freed?: Array<{ from: string; at: string }>;
}

/** What an agent last said about itself. */
export interface Member {
  name: string;
  seenAt: string;
  position?: { x: number; y: number; z: number };
  dimension?: string;
  health?: number;
  doing?: string;
  carrying?: Record<string, number>;
}

interface BoardFile {
  version: 1;
  rev: number;
  /** The number of the next id. */
  next: number;
  tasks: BoardTask[];
  members: Record<string, Member>;
}

/** A claim not renewed this long is free: its agent stopped or died. */
export const CLAIM_STALE_MS = 60_000;
/** A task whose claims ended this many times without it done is given up. */
export const MAX_TRIES = 2;
/** A chat line posted again this soon is the same task (two agents heard it). */
const SAME_LINE_MS = 120_000;
/** Ended tasks kept in the file. */
const MAX_ENDED = 40;

const OPEN: ReadonlySet<BoardState> = new Set(["open", "claimed"]);
export const isOpenOnBoard = (t: BoardTask): boolean => OPEN.has(t.state);

const empty = (): BoardFile => ({ version: 1, rev: 0, next: 1, tasks: [], members: {} });
const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** What a board file's text says (it throws on text that is no JSON): a board, or an empty one for anything else. */
function boardOf(text: string): BoardFile {
  const parsed = JSON.parse(text) as BoardFile;
  if (parsed && Array.isArray(parsed.tasks)) return { ...empty(), ...parsed, members: parsed.members ?? {} };
  return empty();
}

/** The file's text as a change writes it (writeAtomic's). */
const boardText = (file: BoardFile): string => `${JSON.stringify(file, null, 2)}\n`;

/** 28c4: the most a beat waits for the board's lock on the looks' thread; a beat that cannot get it is skipped. */
export const BEAT_LOCK_WAIT_MS = 100;
/** 28c4: how often a beat computes its change again when the file changed under it, at most (then it is skipped). */
const BEAT_TRIES = 3;

/** 28c4: what a member says of itself in a heartbeat. */
export type MemberStatus = Omit<Member, "name" | "seenAt">;

/** 28c4: how the beats of a board object went (the tests' and the record's). */
export interface BeatCounts {
  /** Written. */
  landed: number;
  /** Not begun: the agent's last beat was still under way. */
  skipped: number;
  /** Not written: the lock was not had within BEAT_LOCK_WAIT_MS. */
  busy: number;
  /** Swaps that found the file changed and computed the change again. */
  changed: number;
  /** Not written: the file kept changing, or could not be read or written. */
  failed: number;
  /** Not written: a heartbeat of the same agent at once came after it began (newer). */
  dropped: number;
  /** The longest the lock was held by a beat, and the longest a beat waited for it (ms). */
  heldMs: number;
  waitedMs: number;
}

export class TeamBoard {
  private memory: BoardFile = empty();
  readonly file: string | null;
  /** 28c4: the file as this object knows it last: a look's read, or its own read or write at once (newer than any look begun before). */
  private last: BoardFile | null = null;
  /** 28c4: goes up with each read and write at once (and each beat written): a look begun before one is not taken. */
  private known = 0;
  /** 28c4: the look's read under way (never a second one of this object), with the text it found. */
  private reading: Promise<{ text: string | null } | null> | null = null;
  /** 28c4: each agent's beat under way, by its name in lower case. */
  private beating = new Map<string, Promise<void>>();
  /** 28c4: each agent's heartbeats at once so far: a beat begun before one is dropped (it is older). */
  private atOnce = new Map<string, number>();
  /** 28c4: how the beats went. */
  readonly beats: BeatCounts = { landed: 0, skipped: 0, busy: 0, changed: 0, failed: 0, dropped: 0, heldMs: 0, waitedMs: 0 };

  private constructor(dir: string | null, private readonly now: () => Date) {
    this.file = dir ? path.join(dir, "board.json") : null;
  }

  static open(root: string, world: string, now: () => Date = () => new Date()): TeamBoard {
    const dir = path.join(root, worldDirName(world));
    fs.mkdirSync(dir, { recursive: true });
    return new TeamBoard(dir, now);
  }

  /** 21h: the board in this directory (a world's, or an old one a migration reads). */
  static at(dir: string, now: () => Date = () => new Date()): TeamBoard {
    fs.mkdirSync(dir, { recursive: true });
    return new TeamBoard(dir, now);
  }

  static inMemory(now: () => Date = () => new Date()): TeamBoard {
    return new TeamBoard(null, now);
  }

  /**
   * 21h: the open and claimed tasks taken off this board, to follow the team into another world (src/brain/memory/worlds.ts).
   * What the members said of themselves and the ended tasks stay with this world.
   */
  takeOpen(which: (task: BoardTask) => boolean = () => true): BoardTask[] {
    let taken: BoardTask[] = [];
    // 21h3: `which` names the ones that go (all open and claimed ones without it); the others stay.
    const goes = (t: BoardTask): boolean => isOpenOnBoard(t) && which(t);
    this.change((file) => {
      taken = file.tasks.filter(goes).map((t) => ({ ...t }));
      file.tasks = file.tasks.filter((t) => !goes(t));
      return taken.length > 0;
    });
    return taken;
  }

  /**
   * 21h: tasks another world's board gave up (takeOpen) put on this one as they were, a claim with its claimer, each under
   * this board's next id (a part's parent named by it). One whose goal is open here already is that one. Returns each old id's
   * id here, for the queue tasks that name them.
   */
  bring(tasks: readonly BoardTask[]): Map<string, string> {
    const ids = new Map<string, string>();
    if (tasks.length === 0) return ids;
    this.change((file) => {
      for (const task of tasks) {
        const twin = file.tasks.find((t) => isOpenOnBoard(t) && sameGoal(t.goal, task.goal));
        if (twin) {
          ids.set(task.id, twin.id);
          continue;
        }
        const id = `b${file.next}`;
        file.next += 1;
        const parent = task.parent ? (ids.get(task.parent) ?? task.parent) : undefined;
        file.tasks.push({ ...task, id, ...(parent ? { parent } : {}) });
        ids.set(task.id, id);
      }
    });
    return ids;
  }

  list(): BoardTask[] {
    return this.read().tasks.map((t) => ({ ...t }));
  }

  /** The task of this id. 28c4: `looked`, as last read (a board task's watch: off the event loop). */
  get(id: string, o: { looked?: boolean } = {}): BoardTask | null {
    const task = (o.looked ? this.look() : this.read()).tasks.find((t) => same(t.id, id));
    return task ? { ...task } : null;
  }

  revision(): number {
    return this.read().rev;
  }

  /**
   * The tasks, the members and the revision from one read of the file (the dashboard looks every second). 28c4: as last
   * read, off the event loop (a change of another process one look later, this object's own at once); off: read at once.
   */
  snapshot(): { tasks: BoardTask[]; members: Member[]; revision: number } {
    const file = this.look();
    return { tasks: file.tasks.map((t) => ({ ...t })), members: Object.values(file.members).map((m) => ({ ...m })), revision: file.rev };
  }

  members(): Member[] {
    return Object.values(this.read().members).map((m) => ({ ...m }));
  }

  /** Whether a claim was renewed lately enough to count. */
  isFresh(task: BoardTask, now = this.now()): boolean {
    return task.state === "claimed" && now.getTime() - Date.parse(task.renewedAt ?? task.claimedAt ?? "") <= CLAIM_STALE_MS;
  }

  /**
   * Puts a task on the board. One that is open already (the same goal, or the same chat line
   * posted by another agent within two minutes) is not added twice; `added` says which.
   */
  post(input: { goal: string; by: string; for?: string; parent?: string; source?: { from: string; text: string } }): { task: BoardTask; added: boolean } {
    const goal = input.goal.trim();
    if (!goal) throw new Error("a board task needs a goal");
    let result!: { task: BoardTask; added: boolean };
    this.change((file) => {
      const now = this.now();
      const twin = file.tasks.find(
        (t) =>
          isOpenOnBoard(t) &&
          (sameGoal(t.goal, goal) || (input.source && t.source && same(t.source.from, input.source.from) && t.source.text === input.source.text && now.getTime() - Date.parse(t.postedAt) <= SAME_LINE_MS))
      );
      if (twin) {
        result = { task: { ...twin }, added: false };
        return;
      }
      const task: BoardTask = {
        id: `b${file.next}`,
        goal,
        postedBy: input.by.trim() || "unknown",
        for: (input.for ?? input.by).trim() || "unknown",
        postedAt: now.toISOString(),
        state: "open",
        ...(input.parent ? { parent: input.parent } : {}),
        ...(input.source ? { source: { from: input.source.from, text: input.source.text.slice(0, 256) } } : {})
      };
      file.next += 1;
      file.tasks.push(task);
      result = { task: { ...task }, added: true };
    });
    return result;
  }

  /**
   * The tasks `agent` may claim now: open ones, and claims nobody renewed, that it did not try before; oldest first.
   * 28c4: `looked`, from the file as last read (the agent's wait decides from it whether to try a claim; the claim reads
   * the file at once under the lock).
   */
  claimable(agent: string, o: { now?: Date; looked?: boolean } = {}): BoardTask[] {
    const now = o.now ?? this.now();
    return (o.looked ? this.look() : this.read()).tasks.filter((t) => this.mayClaim(t, agent, now)).map((t) => ({ ...t }));
  }

  /**
   * Claims a task for `agent`: the one with this id, or the oldest it may claim. Null when there is
   * none (or someone else got it first). A claim nobody renewed is taken over, and that is noted.
   */
  claim(agent: string, id?: string): BoardTask | null {
    let result: BoardTask | null = null;
    this.change((file) => {
      const now = this.now();
      const task = file.tasks.find((t) => (id === undefined || same(t.id, id)) && this.mayClaim(t, agent, now));
      if (!task) return;
      if (task.state === "claimed" && task.claimedBy && !same(task.claimedBy, agent)) {
        task.freed = [...(task.freed ?? []), { from: task.claimedBy, at: now.toISOString() }];
      }
      task.state = "claimed";
      task.claimedBy = agent;
      task.claimedAt = now.toISOString();
      task.renewedAt = now.toISOString();
      result = { ...task };
    });
    return result;
  }

  /**
   * The agent is alive: its claims are renewed and what it says about itself is kept. A task let go
   * that no member who has not tried it can take any more (none seen within CLAIM_STALE_MS) is given
   * up here; those are returned, for whoever gave them to hear.
   */
  heartbeat(agent: string, status: MemberStatus = {}): BoardTask[] {
    const key = agent.toLowerCase();
    this.atOnce.set(key, (this.atOnce.get(key) ?? 0) + 1);
    let gaveUp: BoardTask[] = [];
    this.change((file) => {
      gaveUp = this.renew(file, agent, status);
      return gaveUp.length > 0;
    });
    return gaveUp;
  }

  /** The heartbeat's change: `agent`'s claims renewed, what it says of itself kept, orphans given up (returned). */
  private renew(file: BoardFile, agent: string, status: MemberStatus): BoardTask[] {
    const now = this.now().toISOString();
    for (const task of file.tasks) {
      if (task.state === "claimed" && task.claimedBy && same(task.claimedBy, agent)) task.renewedAt = now;
    }
    file.members[agent] = { name: agent, seenAt: now, ...status };
    return this.giveUpOrphans(file);
  }

  /**
   * 28c4: the heartbeat off the event loop (TaskAgent's, every few seconds): the same change as `heartbeat`, computed here
   * from the file as the look's read found it and written on the looks' thread under the board's lock, only when the file
   * is still that one (src/core/offLoop.ts swapLocked). A file changed meanwhile: the change again from it, BEAT_TRIES times
   * at most. A lock not had within BEAT_LOCK_WAIT_MS: not written (`failed` says why); the next beat tries again. A beat
   * while this agent's last one is under way is skipped and counted, not queued. What it gives up is told to `heard` when
   * it lands. Off (offLoopKnobs), or a board in memory: `heartbeat`, at once (its error thrown, as before).
   */
  beat(agent: string, status: MemberStatus, heard: (gaveUp: BoardTask[]) => void, failed: (why: string) => void = () => undefined): void {
    if (!this.file || !offLoopKnobs.on) {
      heard(this.heartbeat(agent, status));
      return;
    }
    const key = agent.toLowerCase();
    if (this.beating.has(key)) {
      this.beats.skipped += 1;
      return;
    }
    const under: Promise<void> = this.beatOffLoop(this.file, agent, key, status)
      .then(
        (went) => {
          if (went.gaveUp.length > 0) heard(went.gaveUp);
          if (went.missed) failed(went.missed);
        },
        (error: unknown) => {
          this.beats.failed += 1;
          failed(error instanceof Error ? error.message : String(error));
        }
      )
      .catch(() => undefined)
      .finally(() => {
        if (this.beating.get(key) === under) this.beating.delete(key);
      });
    this.beating.set(key, under);
  }

  /** 28c4: resolves once `agent`'s beat under way has landed (at once when none is), waiting `waitMs` at most. */
  async beatSettled(agent: string, waitMs = 2000): Promise<void> {
    const under = this.beating.get(agent.toLowerCase());
    if (!under) return;
    let timer: NodeJS.Timeout | null = null;
    await Promise.race([under, new Promise<void>((resolve) => (timer = setTimeout(resolve, waitMs)))]);
    if (timer) clearTimeout(timer);
  }

  /** 28c4: one beat: the change computed from the file as read off the loop, then swapped in under the lock there. */
  private async beatOffLoop(target: string, agent: string, key: string, status: MemberStatus): Promise<{ gaveUp: BoardTask[]; missed?: string }> {
    const atOnce = this.atOnce.get(key) ?? 0;
    const seen = await this.lookAgain(target);
    if (!seen) {
      this.beats.failed += 1;
      return { gaveUp: [], missed: "the board could not be read" };
    }
    let expected = seen.text;
    for (let attempt = 0; attempt < BEAT_TRIES; attempt++) {
      if ((this.atOnce.get(key) ?? 0) !== atOnce) {
        this.beats.dropped += 1;
        return { gaveUp: [] };
      }
      let file: BoardFile;
      try {
        file = expected === null ? empty() : boardOf(expected);
      } catch {
        // Not readable: what the line's change does with it (read() gives an empty board, written over it).
        file = empty();
      }
      let gaveUp: BoardTask[] = [];
      this.applyChange(file, (f) => {
        gaveUp = this.renew(f, agent, status);
        return gaveUp.length > 0;
      });
      const known = this.known;
      const answer = await lookFiles.swapLocked(target, expected, boardText(file), { holder: lockHolder(), host: lockHost(), waitMs: BEAT_LOCK_WAIT_MS, staleMs: LOCK_STALE_MS });
      this.beats.waitedMs = Math.max(this.beats.waitedMs, answer.waitedMs);
      if (answer.done || answer.why === "changed") this.beats.heldMs = Math.max(this.beats.heldMs, answer.heldMs);
      if (answer.done) {
        this.beats.landed += 1;
        // What it wrote is the newest unless a read or write at once came while it was under way.
        if (this.known === known) this.knew(file);
        return { gaveUp };
      }
      if (answer.why === "busy") {
        this.beats.busy += 1;
        return { gaveUp: [], missed: `${target} stayed locked for ${BEAT_LOCK_WAIT_MS} ms (the heartbeat's turn is skipped)` };
      }
      this.beats.changed += 1;
      expected = answer.text;
    }
    this.beats.failed += 1;
    return { gaveUp: [], missed: `${target} changed under the heartbeat ${BEAT_TRIES} times (its turn is skipped)` };
  }

  /** Whether a member that has not tried this task was seen lately enough to take it. */
  private someoneElse(file: BoardFile, task: BoardTask): boolean {
    const now = this.now().getTime();
    return Object.values(file.members).some((m) => !(task.tried ?? []).some((t) => same(t, m.name)) && now - Date.parse(m.seenAt) <= CLAIM_STALE_MS);
  }

  /** Open tasks that every member still about has tried: given up, with why. */
  private giveUpOrphans(file: BoardFile): BoardTask[] {
    const out: BoardTask[] = [];
    for (const task of file.tasks) {
      if (task.state !== "open" || !(task.tried ?? []).length || this.someoneElse(file, task)) continue;
      task.state = "given_up";
      task.outcome = `gave_up: no member of the team who has not tried it is about (tried by ${(task.tried ?? []).join(", ")})`;
      task.endedAt = this.now().toISOString();
      this.closeParts(file, task.id, `the task it is a part of (${task.id}) was given up`);
      out.push({ ...task });
    }
    return out;
  }

  /**
   * The claimer's work ended. finished: done. gave_up, or stopped by a limit or an error: the claim
   * is let go so a teammate may try; after MAX_TRIES such ends the task is given up. Returns the
   * task as it is now, or null when `agent` did not hold it.
   */
  end(id: string, agent: string, how: { outcome: "finished" | "gave_up" | "stopped"; summary?: string }): BoardTask | null {
    let result: BoardTask | null = null;
    this.change((file) => {
      const task = file.tasks.find((t) => same(t.id, id));
      if (!task || task.state !== "claimed" || !task.claimedBy || !same(task.claimedBy, agent)) return;
      const now = this.now().toISOString();
      if (how.summary) task.summary = how.summary.slice(0, 400);
      if (how.outcome === "finished") {
        task.state = "done";
        task.outcome = "finished";
        task.endedAt = now;
      } else {
        task.tried = [...new Set([...(task.tried ?? []), agent])];
        delete task.claimedBy;
        delete task.claimedAt;
        delete task.renewedAt;
        if (task.tried.length >= MAX_TRIES) {
          task.state = "given_up";
          task.outcome = how.outcome === "gave_up" ? "gave_up" : "stopped";
          task.endedAt = now;
        } else {
          task.state = "open";
          // Nobody else about to take it: it would stay open for ever.
          this.giveUpOrphans(file);
        }
      }
      // A part nobody has taken is not needed once the task it belongs to has ended.
      if (task.state === "done" || task.state === "given_up") this.closeParts(file, task.id, `the task it is a part of (${task.id}) ended`);
      result = { ...task };
    });
    return result;
  }

  /** Takes a task off the board; its claimer stops it when it looks. Null when there is no such open task. */
  cancel(id: string, by: string): BoardTask | null {
    let result: BoardTask | null = null;
    this.change((file) => {
      const task = file.tasks.find((t) => same(t.id, id));
      if (!task || !isOpenOnBoard(task)) return;
      task.state = "cancelled";
      task.outcome = `cancelled by ${by}`;
      task.endedAt = this.now().toISOString();
      this.closeParts(file, task.id, `the task it is a part of (${task.id}) was cancelled`);
      result = { ...task };
    });
    return result;
  }

  private closeParts(file: BoardFile, parent: string, why: string): void {
    for (const part of file.tasks) {
      if (part.parent && same(part.parent, parent) && part.state === "open") {
        part.state = "cancelled";
        part.outcome = `cancelled: ${why}`;
        part.endedAt = this.now().toISOString();
      }
    }
  }

  private mayClaim(task: BoardTask, agent: string, now: Date): boolean {
    if ((task.tried ?? []).some((a) => same(a, agent))) return false;
    if (task.state === "open") return true;
    return task.state === "claimed" && !!task.claimedBy && !same(task.claimedBy, agent) && !this.isFresh(task, now);
  }

  private read(): BoardFile {
    if (!this.file) return this.memory;
    return this.knew(this.readFile(this.file));
  }

  private readFile(target: string): BoardFile {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return boardOf(fs.readFileSync(target, "utf8"));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return empty();
        // read while another process renamed it into place: once more
      }
    }
    return empty();
  }

  /** 28c4: what a read or write at once found or left: the looks' answer from now on (a copy: a caller may change its own). */
  private knew(file: BoardFile): BoardFile {
    if (!offLoopKnobs.on) return file;
    this.last = structuredClone(file);
    this.known += 1;
    return file;
  }

  /** 28c4: the answer of the last read (begun again here when none is under way); the first look of all reads at once. */
  private look(): BoardFile {
    if (!this.file || !offLoopKnobs.on || this.last === null) return this.read();
    void this.lookAgain(this.file);
    return this.last;
  }

  /**
   * 28c4: one read of the file off the event loop, on the looks' thread (src/core/offLoop.ts), unless one is under way
   * (then that one's). Its answer is kept unless a read or write at once came after it began. A file that is gone is an
   * empty board, as `read` has it; a text that is no board keeps the last answer. The text found goes to a beat waiting
   * for it (null: no file); null for a read that failed otherwise.
   */
  private lookAgain(target: string): Promise<{ text: string | null } | null> {
    if (this.reading) return this.reading;
    const known = this.known;
    const reading = lookFiles.readFile(target).then(
      (text): { text: string | null } => {
        if (this.known === known) {
          try {
            this.last = boardOf(text);
          } catch {
            // not readable now: the last answer stands
          }
        }
        return { text };
      },
      (error: unknown) => {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") return null;
        if (this.known === known) this.last = empty();
        return { text: null };
      }
    );
    this.reading = reading;
    void reading.finally(() => {
      if (this.reading === reading) this.reading = null;
    });
    return reading;
  }

  /** The change on a file read: `apply`, ended tasks beyond MAX_ENDED out, the revision up unless `apply` returns false. */
  private applyChange(file: BoardFile, apply: (file: BoardFile) => void | boolean): void {
    const bump = apply(file) !== false;
    const ended = file.tasks.filter((t) => !isOpenOnBoard(t));
    const drop = new Set(ended.slice(0, Math.max(0, ended.length - MAX_ENDED)));
    file.tasks = file.tasks.filter((t) => !drop.has(t));
    if (bump) file.rev += 1;
  }

  /**
   * Read, change and write under the lock; ended tasks beyond MAX_ENDED drop out. The revision goes
   * up (a change others should notice) unless `apply` returns false.
   */
  private change(apply: (file: BoardFile) => void | boolean): void {
    if (!this.file) {
      const file = structuredClone(this.memory);
      this.applyChange(file, apply);
      this.memory = file;
      return;
    }
    const target = this.file;
    withFileLock(target, () => {
      // 28c4: read here without telling the looks: they learn the file once it is written (a write that fails changed nothing).
      const file = this.readFile(target);
      this.applyChange(file, apply);
      writeTextAtomic(target, boardText(file));
      this.knew(file);
    });
  }
}

/** The board as lines for a person or a model: id, state, goal, who gave it, who has it. */
export function describeBoard(tasks: readonly BoardTask[], self: string | null, now: Date, board?: TeamBoard): string {
  if (tasks.length === 0) return "The team's board is empty.";
  return tasks
    .map((t) => {
      const who = (name: string): string => (self && same(name, self) ? "you" : name);
      const part = t.parent ? `, a part of ${t.parent}` : "";
      let state: string;
      if (t.state === "claimed") {
        const stale = board && !board.isFresh(t, now) ? ", not renewed: free to take over" : "";
        state = `claimed by ${who(t.claimedBy ?? "?")}${stale}`;
      } else if (t.state === "open") {
        state = t.tried?.length ? `open again (tried by ${t.tried.map(who).join(", ")})` : "open";
      } else {
        state = `${t.state.replace("_", " ")}${t.claimedBy ? ` by ${who(t.claimedBy)}` : ""}${t.summary ? `: ${t.summary.slice(0, 120)}` : ""}`;
      }
      return `${t.id} [${state}] ${t.goal} (from ${who(t.postedBy)}${t.for !== t.postedBy ? ` for ${who(t.for)}` : ""}${part})`;
    })
    .join("\n");
}
