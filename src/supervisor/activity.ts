// What was done from the page (stage 5 of docs/plans/dashboard-control.md): one line per action a paired
// browser asked for (a server started, stopped, remade, its settings saved; a run started, cancelled,
// stopped, removed; a lock cleared; a preset saved, renamed, deleted, started, its start cancelled; a
// browser paired, unpaired or forgotten), and what came of a start after its 202 (the gate, the build,
// the difficulty, the container, the run's end, a preset's start's end), kept by the supervisor in its
// directory (`activity.jsonl`), which no container can reach.
//
// - A line holds only values the supervisor made or checked: the time, the paired browser's label (or
//   "this PC" for npm run supervisor:pair), the action of a closed set, a server's number, a run's id, a
//   preset's name and the supervisor's id for it (a rename also the name before), a browser's label, a
//   run's kind, the outcome, the HTTP status, whether it was forced, a run's exit code and a count.
//   Never a message, a goal's text, a key or anything of .env; record() checks every field again and
//   drops a line that does not pass, rather than write what it was not made for.
// - Written before the answer is sent, the refused and failed ones too (http.ts), appended at once. A
//   file that does not end in a newline (a crash in the middle of a line) gets one first, so the next line
//   stands on its own; a broken line is read as broken, its neighbours kept.
// - Kept: at most MAX_LINES lines; past MAX_LINES + SLACK the file is written again with its newest
//   MAX_LINES. Shown: PAGE lines at a time, newest first; GET /activity?skip=k reads further back.
// - Refusals do not push the page's actions out (ctl3's review, point 3): a refused or failed line the
//   same as the newest (one browser, one action, one target, one status) is that line with its count
//   raised; and past RATE refused or failed lines of one browser in a minute, its further ones are one
//   "refused-requests" line whose count grows. An action that was done ("ok") is always a line of its
//   own; a paired browser can still push lines out with MAX_LINES real actions.
// - A pairing code's failed tries are not lines: any container can reach the pairing route through
//   host.docker.internal (http.ts logs them once per code).
import fs from "node:fs";
import path from "node:path";
import { isPoolNumber } from "../server/pool";
import { PRESET_ID, PRESET_NAME } from "./presets";
import { PROGRAM_IDS } from "./programIds";
import type { ActivityAction, ActivityLine, ActivityView, ProgramId, RunKind } from "./types";

export const ACTIVITY_FILE_NAME = "activity.jsonl";
export const MAX_LINES = 2000;
const SLACK = 200;
const MAX_READ_BYTES = 2 * 1024 * 1024;
/** Lines GET /activity gives at a time, newest first. */
export const PAGE = 500;
/** @deprecated the page's size: PAGE. */
export const SHOWN_LINES = PAGE;
/** Refused or failed lines of one browser in a minute before the rest are collapsed into one. */
export const RATE = 20;
/** A repeat is collapsed into the newest line only this long after it. */
const REPEAT_MS = 10 * 60 * 1000;

export const ACTIONS: readonly ActivityAction[] = [
  "server-start",
  "server-stop",
  "server-apply",
  "server-settings",
  "server-reset",
  "server-reset-end",
  "recording-start",
  "recording-stop",
  "recording-status",
  "run-recording",
  "run-recording-end",
  "run-start",
  "run-cancel",
  "run-stop",
  "run-remove",
  "lock-clear",
  "run-gate",
  "run-build",
  "run-services",
  "run-difficulty",
  "run-server",
  "run-server-end",
  "run-container",
  "run-ended",
  "preset-save",
  "preset-rename",
  "preset-delete",
  "preset-start",
  "preset-cancel",
  "preset-ended",
  "browser-pair",
  "browser-unpair",
  "browser-forget",
  "refused-requests",
  "box-start",
  "box-stop",
  "box-ended",
  "program-start",
  "program-stop",
  "program-ended"
];

const KINDS: readonly RunKind[] = ["agent", "eval", "arena"];
const OUTCOMES = ["ok", "refused", "failed", "cancelled"] as const;
const BY = /^(browser-\d{1,6}|this PC)$/;
const BROWSER = /^(browser-\d{1,6}|all)$/;
const RUN = /^(?:[0-9a-f]{12}|c-[0-9a-f]{12})$/;
const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const KEYS = ["at", "by", "action", "server", "run", "preset", "presetId", "previous", "replaced", "browser", "kind", "outcome", "status", "forced", "via", "count", "exit", "program"];

/** What a caller gives: the action, who, how it ended; the rest when it has them. */
export type ActivityInput = Pick<ActivityLine, "by" | "action" | "outcome" | "status"> & Partial<Omit<ActivityLine, "by" | "action" | "outcome" | "status" | "at">>;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const nullOr = (v: unknown, ok: (x: unknown) => boolean): boolean => v === null || ok(v);
const str = (re: RegExp) => (x: unknown): boolean => typeof x === "string" && re.test(x);

/** A line as the file keeps it, every field checked; null when one does not pass. A line written before ctl3's review (without the newer fields) reads with their defaults. */
export function checkLine(raw: unknown): ActivityLine | null {
  if (!isRecord(raw)) return null;
  if (Object.keys(raw).some((k) => !KEYS.includes(k))) return null;
  const r = { presetId: null, previous: null, replaced: false, count: 1, exit: null, program: null, ...raw } as Record<string, unknown>;
  const { at, by, action, server, run, preset, presetId, previous, replaced, browser, kind, outcome, status, forced, via, count, exit, program } = r;
  if (!str(TIME)(at) || !str(BY)(by)) return null;
  if (typeof action !== "string" || !(ACTIONS as readonly string[]).includes(action)) return null;
  if (!nullOr(server, isPoolNumber)) return null;
  if (!nullOr(run, str(RUN)) || !nullOr(preset, str(PRESET_NAME)) || !nullOr(presetId, str(PRESET_ID)) || !nullOr(previous, str(PRESET_NAME))) return null;
  if (!nullOr(browser, str(BROWSER)) || !nullOr(kind, (x) => typeof x === "string" && (KINDS as readonly string[]).includes(x))) return null;
  if (typeof outcome !== "string" || !(OUTCOMES as readonly string[]).includes(outcome)) return null;
  if (typeof status !== "number" || !Number.isInteger(status) || status < 100 || status > 599) return null;
  if (typeof forced !== "boolean" || typeof replaced !== "boolean" || !nullOr(via, str(PRESET_NAME))) return null;
  if (typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > 1_000_000_000) return null;
  if (!nullOr(exit, (x) => typeof x === "number" && Number.isInteger(x) && x >= -1 && x <= 255)) return null;
  if (!nullOr(program, (x) => typeof x === "string" && (PROGRAM_IDS as readonly string[]).includes(x))) return null;
  return {
    at: at as string,
    by: by as string,
    action: action as ActivityAction,
    server: server as number | null,
    run: run as string | null,
    preset: preset as string | null,
    presetId: presetId as string | null,
    previous: previous as string | null,
    replaced: replaced as boolean,
    browser: browser as string | null,
    kind: kind as RunKind | null,
    outcome: outcome as ActivityLine["outcome"],
    status: status as number,
    forced: forced as boolean,
    via: via as string | null,
    count: count as number,
    exit: exit as number | null,
    program: program as ProgramId | null
  };
}

/** A line of the file read: whole, or, when a crash glued a fragment before it, the line that follows the fragment. */
function parseLine(text: string): ActivityLine | null {
  try {
    return checkLine(JSON.parse(text));
  } catch {
    const at = text.lastIndexOf('{"at":');
    if (at <= 0) return null;
    try {
      return checkLine(JSON.parse(text.slice(at)));
    } catch {
      return null;
    }
  }
}

/** Two lines are one repeat: the same browser, action, target and outcome. */
const sameAs = (a: ActivityLine, b: ActivityLine): boolean =>
  a.by === b.by && a.action === b.action && a.outcome === b.outcome && a.status === b.status && a.server === b.server && a.run === b.run && a.presetId === b.presetId && a.preset === b.preset && a.browser === b.browser && a.kind === b.kind && a.forced === b.forced && a.via === b.via && a.program === b.program;

export interface ActivityOptions {
  dir: string;
  now?: () => Date;
  /** Where a line that could not be written is said (the supervisor's output). */
  warn?: (line: string) => void;
}

export class Activity {
  readonly file: string;
  private count: number | null = null;
  private problem: string | null = null;
  /** The newest line and where it starts in the file: a repeat of it is written over it. */
  private last: { line: ActivityLine; offset: number } | null = null;
  /** The file's size and that it ends in a newline, as this process last wrote it; null: looked at again (the first line, or after an error). */
  private end: { size: number; newline: boolean } | null = null;
  /** Each browser's refused or failed lines of the last minute. */
  private readonly refusals = new Map<string, number[]>();

  constructor(private readonly o: ActivityOptions) {
    this.file = path.join(o.dir, ACTIVITY_FILE_NAME);
  }

  private nowMs(): number {
    return (this.o.now?.() ?? new Date()).getTime();
  }

  /** The file's last MAX_READ_BYTES at most, as lines; a first line cut by the bound is left out. */
  private readTail(): string[] {
    let fd: number;
    try {
      fd = fs.openSync(this.file, "r");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
    try {
      const stat = fs.fstatSync(fd);
      if (!stat.isFile()) throw new Error("the activity's place holds something that is not a file");
      const length = Math.min(stat.size, MAX_READ_BYTES);
      const buffer = Buffer.alloc(length);
      let read = 0;
      while (read < length) {
        const n = fs.readSync(fd, buffer, read, length - read, stat.size - length + read);
        if (n === 0) break;
        read += n;
      }
      const lines = buffer.subarray(0, read).toString("utf8").split("\n");
      if (stat.size > length) lines.shift();
      return lines.filter((l) => l.trim() !== "");
    } finally {
      fs.closeSync(fd);
    }
  }

  /** The file's size and whether it ends in a newline (an empty file does). */
  private tail(): { size: number; newline: boolean } {
    let fd: number;
    try {
      fd = fs.openSync(this.file, "r");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return { size: 0, newline: true };
      throw error;
    }
    try {
      const size = fs.fstatSync(fd).size;
      if (size === 0) return { size, newline: true };
      const byte = Buffer.alloc(1);
      fs.readSync(fd, byte, 0, 1, size - 1);
      return { size, newline: byte[0] === 0x0a };
    } finally {
      fs.closeSync(fd);
    }
  }

  /** The newest MAX_LINES lines that check, written whole (a temporary file, then renamed). */
  private trim(): void {
    const kept = this.readTail()
      .map(parseLine)
      .filter((l): l is ActivityLine => l !== null)
      .slice(-MAX_LINES);
    const temp = `${this.file}.${process.pid}.tmp`;
    try {
      fs.writeFileSync(temp, kept.map((l) => `${JSON.stringify(l)}\n`).join(""), { mode: 0o600 });
      fs.renameSync(temp, this.file);
    } finally {
      fs.rmSync(temp, { force: true });
    }
    this.count = kept.length;
    this.last = null;
    this.end = null;
  }

  /** Appends a line, a newline first when the file does not end in one; returns where the line starts. */
  private append(line: ActivityLine): number {
    const { size, newline } = this.end ?? this.tail();
    const lead = newline ? "" : "\n";
    const text = `${lead}${JSON.stringify(line)}\n`;
    this.end = null;
    fs.appendFileSync(this.file, text, { mode: 0o600 });
    this.end = { size: size + Buffer.byteLength(text), newline: true };
    return size + Buffer.byteLength(lead);
  }

  /** Writes `line` over the newest line (a repeat of it): the file cut where that line starts, the line appended. */
  private rewriteLast(line: ActivityLine): void {
    const last = this.last as { offset: number };
    const text = `${JSON.stringify(line)}\n`;
    this.end = null;
    fs.truncateSync(this.file, last.offset);
    fs.appendFileSync(this.file, text);
    this.end = { size: last.offset + Buffer.byteLength(text), newline: true };
  }

  /** Whether one more refusal of this browser is past the rate (and counts it). */
  private overRate(by: string, now: number): boolean {
    const times = (this.refusals.get(by) ?? []).filter((t) => now - t < 60_000);
    times.push(now);
    this.refusals.set(by, times);
    if (this.refusals.size > 1000) this.refusals.clear();
    return times.length > RATE;
  }

  /**
   * One line, written at once (before the answer is sent): a repeat of the newest refused line raises its
   * count; past the rate, a browser's refusals are one line. A field that does not pass drops the line; a
   * line that cannot be written is said in the supervisor's output and on the page, and never stops the
   * action's answer.
   */
  record(input: ActivityInput): ActivityLine | null {
    const now = this.nowMs();
    const base = { server: null, run: null, preset: null, presetId: null, previous: null, replaced: false, browser: null, kind: null, forced: false, via: null, count: 1, exit: null, program: null };
    let line = checkLine({ ...base, ...input, at: new Date(now).toISOString() });
    if (!line) {
      this.o.warn?.(`an activity line of ${input.action} did not pass its check and was not written`);
      return null;
    }
    try {
      fs.mkdirSync(this.o.dir, { recursive: true, mode: 0o700 });
      if (this.count === null) this.count = this.readTail().length;
      const prior = this.last?.line;
      const fresh = (p: ActivityLine): boolean => now - Date.parse(p.at) < REPEAT_MS && this.end !== null;
      // A repeat of the newest line raises its count; else, past the rate, a browser's refusals become one line.
      if (line.outcome !== "ok" && !(prior && sameAs(prior, line) && fresh(prior)) && this.overRate(line.by, now)) {
        line = { ...base, at: line.at, by: line.by, action: "refused-requests", outcome: "refused", status: line.status, count: 1 };
      }
      const repeat = prior && line.outcome !== "ok" && (sameAs(prior, line) || (line.action === "refused-requests" && prior.action === "refused-requests" && prior.by === line.by)) && fresh(prior);
      if (repeat && prior) {
        line = { ...line, count: prior.count + 1 };
        this.rewriteLast(line);
        this.last = { line, offset: (this.last as { offset: number }).offset };
      } else {
        const offset = this.append(line);
        this.last = { line, offset };
        this.count++;
        if (this.count > MAX_LINES + SLACK) this.trim();
      }
      this.problem = null;
    } catch (error) {
      this.problem = `${this.file} could not be written (${(error as NodeJS.ErrnoException).code ?? "an error"}): the last actions are not in it`;
      this.o.warn?.(this.problem);
    }
    return line;
  }

  /** A page of lines, newest first, after the newest `skip`; each checked again as it is read. */
  view(skip = 0, page = PAGE): ActivityView {
    let raw: string[] = [];
    let problem = this.problem;
    try {
      raw = this.readTail();
    } catch (error) {
      problem = `${this.file} cannot be read (${(error as NodeJS.ErrnoException).code ?? (error instanceof Error ? error.message : "an error")})`;
    }
    const all: ActivityLine[] = [];
    let broken = 0;
    for (let i = raw.length - 1; i >= 0; i--) {
      const line = parseLine(raw[i]);
      if (line) all.push(line);
      else broken++;
    }
    if (broken > 0 && !problem) problem = `${broken} line${broken === 1 ? "" : "s"} of ${this.file} did not pass the check and ${broken === 1 ? "is" : "are"} not shown`;
    return { lines: all.slice(skip, skip + page), max: MAX_LINES, skip, page, total: all.length, problem };
  }
}
