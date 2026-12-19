import fs from "node:fs";
import path from "node:path";
import { appendSlots, offLoopKnobs } from "../core/offLoop";

// 28c (docs/phases/28c.md): z28b was kicked by the server ("disconnect.timeout") after 354 minutes, at a stronghold's
// climb, with its event loop held 21.5 s and no labelled work in it. The climb did not hold it (the place's server test:
// at most 0.2 s): the run's trace did. A run in the box writes its trace into the PC's directory through Docker Desktop's
// file sharing (compose.agent.yaml: ./runs:/app/runs), and every record was appended synchronously: when that share stalls,
// the append stalls the bot with it. The runs' own holds say so: five runs of z25 held their loops 4.3 to 10.6 s beginning
// at different moments (each at its next record, 6 to 48 ms after it) and all let go within 22 ms; z24's
// two runs three times so (within 4 to 17 ms), z27's two once (14 ms); z28b's last record was 40 ms before its hold.
// An eval run's trace is therefore queued: a record goes into the writer's queue at once (its counts too), and the queue is
// appended in order, batch after batch, off the event loop (fs.appendFile); `flush()` waits until every record written so
// far is in the file, and the process's exit appends what is still queued at once. Off (EVAL_TRACE_QUEUED=off) every
// record is appended synchronously as before (the line). Other writers (the tests') stay synchronous.
//
// 28c2 (docs/phases/28c2.md, the owner's word of 2026-12-12): `npm run agent`'s own traces are queued the same way. That
// is the owner's agent in his own world, in the box, writing into the same shared runs/: the same stall could kick it
// there, and a root agent whose bot lost its connection does not join again. Its writers are made by `agentTrace` (an
// agent's trace in cli.ts, a sub-agent's and the processes record in spawn/cliHive.ts; the director's and a worker's
// records go into these); the agent's end awaits `flushTraces()`, and every other end (a second Ctrl-C, an uncaught
// error) goes through the process's exit, which appends what is still queued. Off (BRAIN_TRACE_QUEUED=off): the line.
//
// 28c3 (docs/phases/28c3.md): the queued writers of a process append one at a time (src/core/offLoop.ts appendSlots): a
// stalled share holds a thread of libuv's small pool for each append under way, and a root with its sub-agents' traces
// had five or six under way at once, enough to hold the pool (the DNS lookup before a model call waits there). A writer
// whose turn has not come keeps its records queued, in order, as during a batch of its own. Off (BRAIN_FILES_OFF_LOOP=off):
// each writer appends on its own, as before.

/** 28c: the eval run's trace queued off the event loop; off (EVAL_TRACE_QUEUED=off): every record appended at once (the line). */
export const traceKnobs = {
  queued: (process.env.EVAL_TRACE_QUEUED ?? "on").trim().toLowerCase() !== "off",
  /** 28c2: `npm run agent`'s own traces queued as well; off (BRAIN_TRACE_QUEUED=off): appended at once (the line, 33c2f132). */
  agentQueued: (process.env.BRAIN_TRACE_QUEUED ?? "on").trim().toLowerCase() !== "off"
};

/** Where a writer's lines go: the file system, or a test's stand-in for a share that stalls (28c). */
export interface TraceSink {
  appendSync(file: string, data: Buffer): void;
  append(file: string, data: Buffer, done: (error: Error | null) => void): void;
}

export const fileSink: TraceSink = {
  appendSync: (file, data) => fs.appendFileSync(file, data),
  append: (file, data, done) => fs.appendFile(file, data, (error) => done(error ?? null))
};

export interface TraceOptions {
  /** 28c: records queued and appended off the event loop (an eval run's trace: traceKnobs.queued; 28c2: the agent's, agentQueued). */
  queued?: boolean;
  sink?: TraceSink;
}

/** 28c: how long the process's exit waits for a batch under way to land before it appends that batch's rest itself. */
export const EXIT_WAIT_MS = 1000;

/** 28c: the queued writers with records not yet in their files: appended at once when the process exits. */
const unwritten = new Set<TraceWriter>();
let exitHooked = false;

function hookExit(): void {
  if (exitHooked) return;
  exitHooked = true;
  process.on("exit", () => {
    for (const writer of [...unwritten]) writer.flushSync();
  });
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * One JSON object per line: { t: ms since run start, type, ...data }.
 * Written synchronously so a crash mid-run still leaves a usable trace; 28c: an eval run's queued (see above; 28c2:
 * `npm run agent`'s too), its records in the file within a moment, and what is still queued appended when the process
 * exits.
 */
export class TraceWriter {
  /** Epoch ms of t = 0: a record's wall-clock time is startedAt + t (ov1, for syncing a video). */
  readonly startedAt = Date.now();
  /** 11u: the records written so far by type (the condition "traced", a scenario's stages). */
  readonly counts = new Map<string, number>();
  /** 28c: queued appends that failed and were tried again synchronously. */
  failures = 0;
  private readonly queued: boolean;
  private readonly sink: TraceSink;
  private pending: string[] = [];
  /** The batch under way: its bytes, and how many of the file's bytes were this writer's before it (28c3: and its turn's end). */
  private inFlight: { data: Buffer; from: number; records: number; give: (() => void) | null } | null = null;
  /** The file's bytes, all this writer's (it made the file empty); unknown once an append failed twice. */
  private onDisk: number | null = 0;
  private queuedCount = 0;
  private writtenCount = 0;
  private waiters: Array<{ until: number; resolve: () => void }> = [];
  /** 28c3: the process's appends take turns (appendSlots); off (offLoopKnobs, as the writer was made): each writer on its own. */
  private readonly turns: boolean;
  /** 28c3: waiting for the process's turn to append. */
  private waitingTurn = false;

  constructor(
    readonly filePath: string,
    options: TraceOptions = {}
  ) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, "");
    this.queued = options.queued ?? false;
    this.sink = options.sink ?? fileSink;
    this.turns = this.queued && offLoopKnobs.on;
  }

  write(type: string, data: Record<string, unknown> = {}): void {
    this.counts.set(type, (this.counts.get(type) ?? 0) + 1);
    const line = JSON.stringify({ t: Date.now() - this.startedAt, type, ...data });
    if (!this.queued) {
      this.sink.appendSync(this.filePath, Buffer.from(`${line}\n`, "utf8"));
      return;
    }
    this.pending.push(`${line}\n`);
    this.queuedCount += 1;
    unwritten.add(this);
    hookExit();
    this.pump();
  }

  /** Resolves once every record written before the call is in the file (at once for a writer that is not queued). */
  flush(): Promise<void> {
    const until = this.queuedCount;
    if (this.writtenCount >= until) return Promise.resolve();
    return new Promise((resolve) => this.waiters.push({ until, resolve }));
  }

  /**
   * 28c: what is still queued, appended at once: the process's exit, which has no later turn. A batch under way (its
   * thread's) is waited for up to EXIT_WAIT_MS by the file's size; what of it has not landed by then is appended first.
   */
  flushSync(): void {
    const parts: Buffer[] = [];
    let records = 0;
    const under = this.inFlight;
    if (under) {
      this.inFlight = null;
      // 28c3: the process's turn to append goes on (the exit's: nothing waits for it after this).
      under.give?.();
      records += under.records;
      const landed = (): number | null => {
        try {
          return fs.statSync(this.filePath).size - under.from;
        } catch {
          return null;
        }
      };
      let got = this.onDisk === null ? null : landed();
      const until = Date.now() + EXIT_WAIT_MS;
      while (got !== null && got < under.data.length && Date.now() < until) {
        sleepSync(5);
        got = landed();
      }
      if (got !== null && got >= 0 && got < under.data.length) parts.push(under.data.subarray(got));
    }
    if (this.pending.length > 0) {
      parts.push(Buffer.from(this.pending.join(""), "utf8"));
      records += this.pending.length;
      this.pending = [];
    }
    if (parts.length > 0) {
      const data = Buffer.concat(parts);
      try {
        this.sink.appendSync(this.filePath, data);
      } catch {
        this.failures += 1;
      }
    }
    unwritten.delete(this);
    this.written(records);
  }

  private written(n: number): void {
    this.writtenCount += n;
    if (this.waiters.length === 0) return;
    const due = this.waiters.filter((w) => w.until <= this.writtenCount);
    this.waiters = this.waiters.filter((w) => w.until > this.writtenCount);
    for (const w of due) w.resolve();
  }

  /** The queue appended batch after batch, in order: one append under way at a time (28c3: one of the process's). */
  private pump(): void {
    if (this.inFlight || this.waitingTurn) return;
    if (this.pending.length === 0) {
      unwritten.delete(this);
      return;
    }
    if (!this.turns) {
      this.send(null);
      return;
    }
    this.waitingTurn = true;
    appendSlots.take((give) => {
      this.waitingTurn = false;
      this.send(give);
    });
  }

  /** One batch: what is queued now, appended off the event loop; `give` hands the process's turn on when it has landed (28c3). */
  private send(give: (() => void) | null): void {
    if (this.pending.length === 0) {
      // The process's exit appended them meanwhile (flushSync).
      give?.();
      unwritten.delete(this);
      return;
    }
    const data = Buffer.from(this.pending.join(""), "utf8");
    const batch = { data, from: this.onDisk ?? 0, records: this.pending.length, give };
    this.pending = [];
    this.inFlight = batch;
    const done = (error: Error | null): void => {
      // The process's exit took the batch over (flushSync): nothing more of it here.
      if (this.inFlight !== batch) return;
      if (error) {
        // Counted and tried once more at once; a second failure gives the batch up, as a write that threw lost its record before.
        this.failures += 1;
        try {
          this.sink.appendSync(this.filePath, data);
        } catch {
          this.onDisk = null;
        }
      }
      if (this.onDisk !== null) this.onDisk += data.length;
      this.inFlight = null;
      give?.();
      this.written(batch.records);
      this.pump();
    };
    try {
      this.sink.append(this.filePath, data, done);
    } catch (error) {
      done(error instanceof Error ? error : new Error(String(error)));
    }
  }
}

/** 28c2: a trace of `npm run agent` (an agent's, a sub-agent's, the processes record): queued by traceKnobs.agentQueued. */
export function agentTrace(filePath: string, sink?: TraceSink): TraceWriter {
  return new TraceWriter(filePath, { queued: traceKnobs.agentQueued, ...(sink ? { sink } : {}) });
}

/**
 * 28c2: resolves once every queued writer of the process has the records written before the call in its file: the
 * agent's end awaits it before the process exits (a record written later still goes through the exit's flushSync).
 */
export function flushTraces(): Promise<void> {
  return Promise.all([...unwritten].map((writer) => writer.flush())).then(() => undefined);
}

export function timestampForPath(date = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`
  );
}
