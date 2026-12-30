// path1 (docs/phases/path1.md): the long path searches of a run in its trace. Why it exists: in down2's second wave a mc.goTo
// stood 30 s twice and was cut by the standstill watch (10k) before its boat was looked at, and the trace had no line of what
// it searched meanwhile: the searches of a walk were never recorded.
//
// It only listens. The walk's own searches come from the path library's events; the searches the body runs beside them (a
// whole way planned, nav.ts stagedWalk; a plan with lava bridges, lavaBridge.ts) from a pass-through round getPathFromTo that
// hands every slice on as it came. Nothing here sets a goal, a key or a limit.
//
// One record a goal, and only where the searching for it came to MIN_SEARCH_MS or more: a walk's plans of milliseconds,
// nearly all of them, leave none. `again` counts what made the search begin anew with none of its results taken to the end:
// the library's own reason for a reset ("block_updated", "stuck", ...), or "unsaid" (it says none while it has no way yet:
// a chunk that came in, for one). Each such beginning has the whole time limit before it again. `stuck` counts the library's
// "stuck" resets, a search under way or not (its next step not reached in 3.5 s): a goal with STUCK_SAID of them has a record
// however short its searches were (a body set back by an overloaded server walks against the same block till it is cut).
import type { Bot } from "mineflayer";

/** A goal searched for less than this (all its searches together) leaves no record. */
export const MIN_SEARCH_MS = 2000;
/** This many "stuck" resets for one goal are said, whatever its searches took. */
export const STUCK_SAID = 2;
/** A search of the body's own that got no slice for this long was left by its caller (a program cut, a walk stopped). */
export const LEFT_AFTER_MS = 1000;

export interface SearchRecord {
  /** "walk": the walk's own searches for its goal; "plan": a way planned beside it; "bridges": such a plan with lava bridges. */
  by: "walk" | "plan" | "bridges";
  /** The goal: its place and range, or its kind. */
  to: string;
  /** Where the bot was as the first search began. */
  from: string;
  /** All its searches together, in ms. */
  ms: number;
  /** How many searches were begun. */
  searches: number;
  /** Why a search under way began anew, counted; absent when none did. */
  again?: Record<string, number>;
  /** How often the walk's next step was not reached in time; absent when it always was. */
  stuck?: number;
  /** How the last one ended: "success", "noPath", "timeout", or "left" (ended from outside while under way). */
  status: string;
  /** Moves of the last way, and the cells looked at. */
  moves: number;
  nodes: number;
}

/** What the library says of a search's slice. */
export interface Slice {
  status?: string;
  time?: number;
  visitedNodes?: number;
  path?: { length: number };
  context?: unknown;
}

/** One goal's searches, added up (pure). */
export class SearchTally {
  private readonly again = new Map<string, number>();
  private context: unknown;
  private status = "";
  private closedMs = 0;
  private currentMs = 0;
  private searches = 0;
  private moves = 0;
  private nodes = 0;
  private reason: string | null = null;
  private stuck = 0;

  constructor(
    private readonly by: SearchRecord["by"],
    private readonly to: string,
    private readonly from: string
  ) {}

  /** The library dropped what it had, and why. */
  reset(reason: string): void {
    this.reason = reason;
    if (reason === "stuck") this.stuck += 1;
  }

  slice(s: Slice): void {
    if (this.searches === 0 || s.context !== this.context) {
      if (this.searches > 0 && this.status === "partial") {
        const why = this.reason ?? "unsaid";
        this.again.set(why, (this.again.get(why) ?? 0) + 1);
      }
      this.closedMs += this.currentMs;
      this.context = s.context;
      this.searches += 1;
    }
    this.reason = null;
    this.currentMs = s.time ?? 0;
    this.status = s.status ?? "";
    this.moves = s.path?.length ?? 0;
    this.nodes = s.visitedNodes ?? 0;
  }

  get underWay(): boolean {
    return this.status === "partial";
  }

  /** The record, or null when the searching was short and the walk not stuck. */
  record(minMs = MIN_SEARCH_MS): SearchRecord | null {
    const ms = Math.round(this.closedMs + this.currentMs);
    if (this.searches === 0 || (ms < minMs && this.stuck < STUCK_SAID)) return null;
    return {
      by: this.by,
      to: this.to,
      from: this.from,
      ms,
      searches: this.searches,
      ...(this.again.size > 0 ? { again: Object.fromEntries(this.again) } : {}),
      ...(this.stuck > 0 ? { stuck: this.stuck } : {}),
      status: this.status === "partial" ? "left" : this.status,
      moves: this.moves,
      nodes: this.nodes
    };
  }
}

/** A goal in a few words: its place and range, or its kind (pure). */
export function goalWords(goal: unknown): string {
  const g = goal as { x?: unknown; y?: unknown; z?: unknown; rangeSq?: unknown; constructor?: { name?: string } } | null | undefined;
  if (!g) return "none";
  const at = [g.x, g.y, g.z].filter((n): n is number => typeof n === "number").map((n) => Math.floor(n));
  if (at.length === 0) return g.constructor?.name ?? "a goal";
  return `${at.join(",")}${typeof g.rangeSq === "number" && g.rangeSq > 0 ? ` within ${Math.round(Math.sqrt(g.rangeSq))}` : ""}`;
}

type PathOptions = { timeout?: number; optimizePath?: boolean };
type Step = { result: Slice };
type FromTo = (movements: unknown, start: unknown, goal: unknown, options?: PathOptions) => Generator<Step>;

/** Listens to a bot's searches and hands on one record a goal searched for long; returns what stops the listening. */
export function watchSearches(bot: Bot, write: (record: SearchRecord) => void): () => void {
  const at = (): string => {
    const p = bot.entity?.position;
    return p ? `${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}` : "?";
  };
  const say = (tally: SearchTally | null): void => {
    const record = tally?.record();
    if (record) write(record);
  };
  const events = bot as unknown as { on(e: string, f: (...a: never[]) => void): void; removeListener(e: string, f: (...a: never[]) => void): void };
  let walk: SearchTally | null = null;
  let walkGoal: unknown = null;
  const endWalk = (): void => {
    const ended = walk;
    walk = null;
    walkGoal = null;
    say(ended);
  };
  const onGoal = (goal: unknown): void => {
    passOn();
    // The same goal set again (nav.ts's plans again from where the bot stands) is the same walk's searching.
    if (goal && goal === walkGoal) return walk?.reset("goal set again");
    endWalk();
    if (!goal) return;
    walk = new SearchTally("walk", goalWords(goal), at());
    walkGoal = goal;
  };
  const onReset = (reason: unknown): void => walk?.reset(String(reason));
  const onPlan = (results: Slice): void => walk?.slice(results);

  const beside = new Set<{ tally: SearchTally; seen: number }>();
  let pathfinder: { getPathFromTo: FromTo } | undefined;
  let own: FromTo | undefined;
  const passed: FromTo = function (this: unknown, movements, start, goal, options) {
    const search = own!.call(this, movements, start, goal, options);
    // The library's own searches (getPathTo names no limit) come as events.
    if (options?.timeout === undefined) return search;
    const open = { tally: new SearchTally(options.optimizePath === false ? "bridges" : "plan", goalWords(goal), at()), seen: Date.now() };
    beside.add(open);
    return (function* (): Generator<Step> {
      for (const step of search) {
        open.seen = Date.now();
        open.tally.slice(step.result);
        if (!open.tally.underWay && beside.delete(open)) say(open.tally);
        yield step;
      }
    })();
  };
  // The library is loaded with the body (nav.ts setupNavigation), after the runner's listeners: taken when it is there, at a
  // walk's first goal at the latest.
  const passOn = (): void => {
    if (own || !bot.pathfinder) return;
    pathfinder = bot.pathfinder as unknown as { getPathFromTo: FromTo };
    own = pathfinder.getPathFromTo;
    pathfinder.getPathFromTo = passed;
  };
  passOn();
  const sweep = setInterval(() => {
    passOn();
    const now = Date.now();
    for (const open of beside) {
      if (now - open.seen < LEFT_AFTER_MS) continue;
      beside.delete(open);
      say(open.tally);
    }
  }, LEFT_AFTER_MS);
  sweep.unref?.();

  events.on("goal_updated", onGoal as never);
  events.on("goal_reached", endWalk as never);
  events.on("path_stop", endWalk as never);
  events.on("path_reset", onReset as never);
  events.on("path_update", onPlan as never);
  return () => {
    clearInterval(sweep);
    events.removeListener("goal_updated", onGoal as never);
    events.removeListener("goal_reached", endWalk as never);
    events.removeListener("path_stop", endWalk as never);
    events.removeListener("path_reset", onReset as never);
    events.removeListener("path_update", onPlan as never);
    if (pathfinder && own && pathfinder.getPathFromTo === passed) pathfinder.getPathFromTo = own;
    endWalk();
    for (const open of beside) say(open.tally);
    beside.clear();
  };
}
