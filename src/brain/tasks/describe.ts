import { ago } from "../plan";
import type { QueuedTask } from "./queue";
import type { JournalEntry, SavedTask } from "./store";

const MAX_DIGEST_ENTRIES = 6;
/** The journal digest goes into every new context; this keeps it to a few hundred tokens. */
export const MAX_JOURNAL_DIGEST_CHARS = 1800;

const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max)}...` : text);

/** Text that a full stop follows: its own closing stop (or spaces) taken off, so it is not doubled. */
const unstopped = (text: string): string => text.replace(/[\s.]+$/, "");

function duration(seconds: number): string {
  if (seconds < 90) return `${Math.round(seconds)} s`;
  const minutes = Math.round(seconds / 60);
  return minutes < 120 ? `${minutes} min` : `${(minutes / 60).toFixed(1)} h`;
}

const OUTCOME_TEXT: Record<JournalEntry["outcome"], string> = {
  finished: "finished",
  gave_up: "gave up",
  abandoned: "abandoned (set aside unfinished)",
  stopped: "stopped from outside, still open",
  set_aside: "put aside for an urgent task, still open",
  cancelled: "cancelled"
};

/** One journal entry as a line: what was asked, how it ended, how long, what went wrong, in whose words. */
export function journalLine(entry: JournalEntry, now: Date, detail: "short" | "full" = "short"): string {
  const claim = entry.claimedSuccess === undefined ? "" : entry.claimedSuccess ? ", success claimed" : ", no success claimed";
  const sessions = entry.sessions > 1 ? ` over ${entry.sessions} sessions` : "";
  const aside = entry.putAside ? `, put aside ${entry.putAside === 1 ? "once" : `${entry.putAside} times`}` : "";
  const deaths = entry.deaths > 0 ? `, ${entry.deaths} death${entry.deaths === 1 ? "" : "s"}` : "";
  const steps = entry.steps.total > 0 ? `, ${entry.steps.done} of ${entry.steps.total} steps done` : "";
  const max = detail === "short" ? 160 : 600;
  const parts = [`${ago(entry.endedAt, now)}: "${clip(entry.goal, 120)}" ${OUTCOME_TEXT[entry.outcome]}${claim}, ${duration(entry.workedSeconds)} of work${sessions}${aside}${deaths}${steps}.`];
  if (entry.criterion) parts.push(`Criterion: ${unstopped(clip(entry.criterion, max))}.`);
  if (entry.observed) parts.push(`Observed: ${unstopped(clip(entry.observed, max))}.`);
  const list = (lines: readonly string[]): string => lines.slice(detail === "short" ? -2 : 0).map((p) => unstopped(clip(p, max))).join("; ");
  if (entry.problems.length > 0) parts.push(`Went wrong: ${list(entry.problems)}.`);
  if (entry.atEnd && entry.atEnd.length > 0) parts.push(`Left at the end: ${list(entry.atEnd)}.`);
  if (entry.summary) parts.push(`Your summary: ${clip(entry.summary, detail === "short" ? 240 : 1200)}`);
  return parts.join(" ");
}

/**
 * The newest journal entries, for the start of every context: what earlier tasks were, how they
 * ended and what went wrong. `except` leaves out the task being worked on.
 */
export function journalDigest(entries: readonly JournalEntry[], now: Date, except?: string): string {
  const shown = entries.filter((e) => e.id !== except);
  if (shown.length === 0) return "Journal of earlier tasks: none yet.";
  const lines = ["Journal of earlier tasks, newest first (recall searches all of it):"];
  let used = lines[0].length;
  let count = 0;
  for (const entry of [...shown].reverse().slice(0, MAX_DIGEST_ENTRIES)) {
    const line = `- ${journalLine(entry, now)}`;
    if (count > 0 && used + line.length > MAX_JOURNAL_DIGEST_CHARS) break;
    lines.push(line);
    used += line.length + 1;
    count += 1;
  }
  if (shown.length > count) lines.push(`- (${shown.length - count} older tasks)`);
  return lines.join("\n");
}

/** Journal entries whose text contains the words of the query, best matches first. */
export function searchJournal(entries: readonly JournalEntry[], words: string[], limit = 5): JournalEntry[] {
  return entries
    .map((entry, index) => {
      const haystack = [entry.goal, entry.outcome, entry.criterion ?? "", entry.observed ?? "", entry.summary ?? "", ...entry.problems, ...(entry.atEnd ?? [])].join(" ").toLowerCase();
      return { entry, index, score: words.filter((w) => haystack.includes(w)).length };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || b.index - a.index)
    .slice(0, limit)
    .map((r) => r.entry);
}

/** What the sessions so far say about a task being resumed: when it began, how long, how the last one ended. */
export function sessionsText(task: SavedTask, now: Date): string {
  const earlier = task.sessions.filter((s) => s.endedAt);
  const worked = earlier.reduce((sum, s) => sum + Math.max(0, (Date.parse(s.endedAt ?? s.startedAt) - Date.parse(s.startedAt)) / 1000), 0);
  const deaths = earlier.reduce((sum, s) => sum + s.deaths, 0);
  const last = earlier[earlier.length - 1];
  const lastText = last ? ` The last one ended ${ago(last.endedAt ?? last.startedAt, now)}: ${last.how ?? "no record of how"}.` : "";
  const deathText = deaths > 0 ? `, with ${deaths} death${deaths === 1 ? "" : "s"}` : "";
  return `It was begun ${ago(task.startedAt, now)} and worked on in ${earlier.length} earlier session${earlier.length === 1 ? "" : "s"}, ${duration(worked)} in all${deathText}.${lastText}`;
}

/** The queue as lines for a person: number, state, goal, priority, who added it when, how it ended. */
export function describeQueue(tasks: readonly QueuedTask[], now: Date): string {
  if (tasks.length === 0) return "The queue is empty.";
  return tasks
    .map((t, i) => {
      const urgent = t.priority === "urgent" ? ", urgent" : "";
      const aside = t.putAside ? `, put aside ${t.putAside === 1 ? "once" : `${t.putAside} times`}` : "";
      const outcome = t.outcome && t.state !== "running" ? `: ${t.outcome}` : "";
      return `${i + 1}. [${t.state.replace("_", " ")}] ${t.goal} (added ${ago(t.addedAt, now)} by ${t.addedBy}${urgent}${aside}; id ${t.id})${outcome}`;
    })
    .join("\n");
}
