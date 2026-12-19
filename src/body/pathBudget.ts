// w12 (the village run of 2026-11-30, server 6: MrBob and nine sub-agents in one process): the time
// the path searches of a process may compute in, shared among its bots.
//
// The owner watched the bots stutter and took the server for it. The server ran at half a core and
// never fell behind; the agents' process stood at 100 % of its one thread. A CPU profile of 30 s of
// it (65 % busy): 41 % in the pathfinder's neighbours (movements.getNeighbors under nav.ts), the
// block lookups below them (prismarine-block's fromStateId 7.8 %, mineflayer's blockAt 6.2 %), the
// tool choice per dug block 8 %; physics, reflexes and perception together under 5 %.
//
// The cause is how a search takes its time. The plugin gives one search 40 ms of every 50 ms tick
// (tickTimeout), and the body's own whole-way plans (nav.ts stagedGoto, edge.ts, lavaBridge.ts,
// swim.ts, reflexes.ts) run those 40 ms slices back to back with only a zero timeout between: one
// bot planning a long way is the whole thread, for up to 10 s. Alone that is right: a bot that
// plans stands. With ten bots in the process every other bot's physics tick, written 20 times a
// second, waits behind those slices, and two bots planning at once leave nothing.
//
// The rule: in a process with more than one bot, all searches together compute in a share of each
// 50 ms window, the rest is the bots' ticks. The share is what the machine leaves: the thread's
// measured load without the searches (src/core/processLoad.ts) and some headroom taken off the
// whole, so a slow machine or a large team gives the searches less and the ticks stay on time. A
// search is given its slice of what is left of the
// window (grantPath, under every AStar.compute of the process), a loop that plans back to back
// waits for the next window when this one is spent (pathTurn), and the time a search was held back
// does not count against its own time limit, up to as much again (a held-back search is slower, not
// worse). A process with one bot is not touched: every search computes exactly as before.
import { performance } from "node:perf_hooks";
import { onProcessLoad } from "../core/processLoad";

export const pathBudgetKnobs = {
  /** Off: every search computes as the plugin gives it, whatever else runs in the process (the line before w12). */
  on: true,
  /** The window the searches of the process share: a game tick. */
  windowMs: 50,
  /**
   * The share before the thread's load is measured (the first seconds), by the bots of the process:
   * their ticks (physics, reflexes, packets) took about 1 to 2 % of the thread a bot in the village
   * run (its quiet 40 s: 24 % busy with ten bots, searches included). Two bots: 75 %; eleven: 52 %.
   */
  shareByBots: (bots: number): number => 0.85 - 0.03 * bots,
  /** Of the whole thread, kept free beside the searches and the measured rest. */
  headroom: 0.15,
  /** The searches' share is never under this (a bot must still find its way) nor over that. */
  minShare: 0.2,
  maxShare: 0.75,
  /** The least a search is given when the window has room: under this a slice is mostly its own bookkeeping. */
  minSliceMs: 2,
  /** The most one slice takes with other bots in the process: their ticks wait behind a slice, not behind a search. */
  maxSliceMs: 15,
  /** How much of its own time limit a held-back search may be credited at most: it ends after twice the limit. */
  maxCredit: 1
};

const bots = new Set<object>();
let windowStart = 0;
let usedMs = 0;
/** The searches seen lately, to share a window fairly: context -> when it last computed. */
const active = new Map<object, number>();
const ACTIVE_MS = 250;
const credits = new WeakMap<object, number>();
/** The thread's busy share without the searches, smoothed; null until measured. */
let otherBusy: number | null = null;
let spentSinceSample = 0;
let unwatch: (() => void) | null = null;

/** The share of a window the searches get: what the measured rest of the load and the headroom leave. */
export function shareFor(other: number | null, botCount: number): number {
  const k = pathBudgetKnobs;
  const share = other === null ? k.shareByBots(botCount) : 1 - other - k.headroom;
  return Math.min(k.maxShare, Math.max(k.minShare, share));
}

function measured(busy: number, elapsedMs: number): void {
  const paths = elapsedMs > 0 ? spentSinceSample / elapsedMs : 0;
  spentSinceSample = 0;
  if (bots.size <= 1) {
    otherBusy = null;
    return;
  }
  const other = Math.max(0, Math.min(1, busy - paths));
  otherBusy = otherBusy === null ? other : (otherBusy + other) / 2;
}

/** What the budget stands at, for a log line or the dashboard. */
export function pathBudgetState(): { bots: number; limited: boolean; share: number; otherBusy: number | null } {
  return { bots: bots.size, limited: limited(), share: shareFor(otherBusy, bots.size), otherBusy };
}

/** A bot of this process, from now until the returned function is called (its end). */
export function joinPathBudget(bot: object): () => void {
  bots.add(bot);
  patchSearch();
  unwatch ??= onProcessLoad(measured);
  return () => void bots.delete(bot);
}

/** How many bots share the budget now. */
export function pathBudgetBots(): number {
  return bots.size;
}

function limited(): boolean {
  return pathBudgetKnobs.on && bots.size > 1;
}

function roll(now: number): void {
  const w = pathBudgetKnobs.windowMs;
  if (now - windowStart < w) return;
  windowStart = now - ((now - windowStart) % w);
  usedMs = 0;
}

function budgetMs(): number {
  return pathBudgetKnobs.windowMs * shareFor(otherBusy, bots.size);
}

/**
 * The milliseconds a search that wants `want` may compute now: all of it in a process with one bot;
 * else what the window has left, at most its fair part of the window among the searches at work,
 * and 0 when the window is spent.
 */
export function grantPath(want: number, search: object, now = performance.now()): number {
  if (!limited()) return want;
  roll(now);
  active.set(search, now);
  for (const [s, at] of active) if (now - at > ACTIVE_MS) active.delete(s);
  const budget = budgetMs();
  const left = budget - usedMs;
  if (left < pathBudgetKnobs.minSliceMs) return 0;
  const fair = Math.max(pathBudgetKnobs.minSliceMs, budget / Math.max(1, active.size));
  return Math.min(want, left, fair, pathBudgetKnobs.maxSliceMs);
}

/** A search computed for `ms`, ended at `now`: counted against the window `now` lies in (what ran over into it). */
export function spentPath(ms: number, now = performance.now()): void {
  spentSinceSample += ms;
  if (!limited()) return;
  const before = windowStart;
  roll(now);
  usedMs += windowStart === before ? ms : Math.min(ms, now - windowStart);
}

/**
 * Before a search's next slice, in a loop that plans back to back: the event loop let go, as the
 * zero timeout these loops had; and with more than one bot in the process, until the window has
 * room again.
 */
export function pathTurn(): Promise<void> {
  let wait = 0;
  if (limited()) {
    const now = performance.now();
    roll(now);
    if (budgetMs() - usedMs < pathBudgetKnobs.minSliceMs) wait = Math.max(0, Math.ceil(windowStart + pathBudgetKnobs.windowMs - now));
  }
  return new Promise((resolve) => setTimeout(resolve, wait));
}

interface Search {
  tickTimeout: number;
  startTime: number;
  timeout: number;
  compute(): unknown;
}

/** `ms` a search was held back: not counted against its own time limit, up to maxCredit of that limit in all. */
export function creditSearch(search: { startTime: number; timeout: number }, ms: number): number {
  const had = credits.get(search) ?? 0;
  const most = Number.isFinite(search.timeout) ? search.timeout * pathBudgetKnobs.maxCredit : 0;
  const add = Math.max(0, Math.min(ms, most - had));
  if (add <= 0) return 0;
  search.startTime += add;
  credits.set(search, had + add);
  return add;
}

let patched = false;

/** Every search of the process computes through the budget: the plugin's own per tick, and each planning loop's. */
function patchSearch(): void {
  if (patched) return;
  patched = true;
  // The plugin's own class (its index.js requires the same file): no export of it, so by its path.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const AStar = require("mineflayer-pathfinder/lib/astar") as { prototype: Search };
  const compute = AStar.prototype.compute;
  AStar.prototype.compute = function (this: Search): unknown {
    const began = performance.now();
    if (!limited()) {
      // One bot: the search as the plugin gives it; only its time is noted, for the measure.
      try {
        return compute.call(this);
      } finally {
        spentSinceSample += performance.now() - began;
      }
    }
    const want = this.tickTimeout;
    this.tickTimeout = grantPath(want, this, began);
    try {
      return compute.call(this);
    } finally {
      this.tickTimeout = want;
      const ended = performance.now();
      const took = ended - began;
      spentPath(took, ended);
      creditSearch(this, want - Math.min(want, took));
    }
  };
}

/** For tests: the budget as at the process's start. */
export function resetPathBudget(other: number | null = null): void {
  bots.clear();
  active.clear();
  windowStart = 0;
  usedMs = 0;
  otherBusy = other;
  spentSinceSample = 0;
}
