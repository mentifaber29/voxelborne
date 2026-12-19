/**
 * The overlay's state as a pure function of the trace (ov1): what the agent holds and wears, and
 * what it is doing (the task, the plan step, the program and its mc call, a reflex), at any time.
 *
 * One reducer for three readers:
 * - the control hub keeps one state per agent from every record it taps (the dashboard's snapshot);
 * - the dashboard applies the hub's streamed records on top of that snapshot, live;
 * - a replay (the dashboard's, or a later video renderer's) folds a trace file into a timeline and
 *   asks it for the state at a time.
 *
 * Pure: no Node, no DOM, no other module of the agent. pipeline/ui bundles this file as it is, so
 * it must stay that way. Times are in whatever clock the records carry: `t` (ms since the trace
 * began) in a trace file, the hub's epoch ms live; the views only ever subtract two of them.
 *
 * Records it reads (written by src/overlay/recorder.ts, the body, the brain and the harness):
 *   overlay_start {clock, hotbar, held, armor, offhand, health, food}  the whole HUD at attach
 *   hotbar {slots}            the 9 hotbar slots, after any change (coalesced)
 *   held {slot}               the selected hotbar slot, 0-8
 *   equipment {head, chest, legs, feet, offhand}
 *   vitals {health, food}     health and food, when either changes (rounded)
 *   state {health, food, dimension, inventory}   the harness's 5 s sample
 *   run_start {goal} · agent_task_start {goal, addedBy} · agent_task_end · brain_start {goal}
 *   agent_idle_start · agent_idle_end · agent_end · run_end
 *   plan_now {steps: [{title, status}], current}   the stored plan after every change
 *   brain_tool {tool: "update_plan", arguments}    the plan, in traces from before plan_now
 *   program_start {label, calls} · program_end {status, ms}
 *   brain_llm {calls} · brain_tool {tool: "run_program"}   a program, in traces from before program_start
 *   mc_call {name, phase: "start" | "end"}         the mc actions in flight (coalesced)
 *   reaction_start {name, why, limitMs} · reaction_end {name, outcome}
 *   meal_start {food} · meal_end {ate}            eating between programs (not a takeover)
 *   build_started {structure} · build_ended        the build tools' job in the background
 *   death
 *   chat {position, message}  a line of the game's chat as the bot's client got it (ov3; the eval's
 *                             runner writes it): "chat" a player's line, "system" the server's
 *   boss_bar {id, action, title, health, color}  a boss bar the bot's client was shown (ov6): "add",
 *                             "remove", "health", "title", "style". Never written by the agent: the
 *                             overlay command reads them from the recording (src/overlay/bossBars.ts)
 */

export interface OverlayItem {
  name: string;
  count: number;
  /** Durability left, 0 to 1, for an item that wears; absent otherwise. */
  dur?: number;
}

export interface OverlayArmor {
  head: OverlayItem | null;
  chest: OverlayItem | null;
  legs: OverlayItem | null;
  feet: OverlayItem | null;
}

export interface OverlayRecord {
  t: number;
  type: string;
  [key: string]: unknown;
}

export interface OverlayPlanStep {
  title: string;
  status: string;
}

export interface OverlayReflex {
  name: string;
  why: string | null;
  since: number;
  /** When a reflex from a trace without reaction_end records is over at the latest: its limit. */
  until: number | null;
}

/** A boss bar at the top of the screen (ov6): its title, its health from 0 to 1, its colour ("pink" for the dragon). */
export interface OverlayBossBar {
  id: string;
  title: string;
  health: number;
  color: string;
}

/** A line of the game's chat (ov3): `at` in the records' own clock, `system` for the server's own lines. */
export interface OverlayChatLine {
  text: string;
  at: number;
  system: boolean;
}

export interface OverlayState {
  /** The time of the last record applied, null before any. */
  t: number | null;
  /** Live only: the hub's sequence number of the last record applied (0 for a trace file). */
  seq: number;
  /** The 9 hotbar slots; null while the trace has not told them (traces from before ov1). */
  hotbar: Array<OverlayItem | null> | null;
  /** The selected hotbar slot, 0-8. */
  held: number | null;
  armor: OverlayArmor | null;
  offhand: OverlayItem | null;
  health: number | null;
  food: number | null;
  dimension: string | null;
  /** Item counts of the last state sample: all a trace from before ov1 says of the inventory. */
  inventory: Record<string, number> | null;
  /** The main goal: the running task's, else the run's. */
  goal: { text: string; since: number; by: string | null } | null;
  /** The run's own goal, shown when no task runs (an eval run before its agent took the task). */
  runGoal: string | null;
  plan: { steps: OverlayPlanStep[]; current: number | null; since: number } | null;
  /** The program running now; `calls` are the mc actions its code names, in order. */
  program: { label: string; calls: string[]; since: number } | null;
  /** The mc actions in flight, oldest first (a program may await several at once). */
  calls: Array<{ name: string; since: number }>;
  build: { name: string; since: number } | null;
  /** The reflexes acting now, oldest first (one takeover at a time, plus a meal). */
  reflexes: OverlayReflex[];
  idle: { since: number } | null;
  ended: boolean;
  deaths: number;
  /** The last lines of the game's chat, oldest first, `CHAT_KEEP` at most; how long one is shown is the view's (`chatShown`). */
  chat: OverlayChatLine[];
  /** The boss bars shown now, in the order they came (ov6); absent in a state made before ov6. */
  bossBars?: OverlayBossBar[];
  /** Which kinds of records the trace has had: an old trace is read by its fallbacks. */
  has: { plan: boolean; program: boolean; reflexEnd: boolean; hud: boolean };
}

export function emptyOverlay(): OverlayState {
  return {
    t: null,
    seq: 0,
    hotbar: null,
    held: null,
    armor: null,
    offhand: null,
    health: null,
    food: null,
    dimension: null,
    inventory: null,
    goal: null,
    runGoal: null,
    plan: null,
    program: null,
    calls: [],
    build: null,
    reflexes: [],
    idle: null,
    ended: false,
    deaths: 0,
    chat: [],
    bossBars: [],
    has: { plan: false, program: false, reflexEnd: false, hud: false }
  };
}

/** A reflex from an old trace (no reaction_end) is held this much past its limit at most. */
const OLD_REFLEX_GRACE_MS = 1500;
/** The record types the reducer reads; any other leaves the state as it is (the same object). */
export const OVERLAY_TYPES: ReadonlySet<string> = new Set([
  "overlay_start", "hotbar", "held", "equipment", "vitals", "state", "run_start", "brain_start",
  "agent_task_start", "agent_task_end", "agent_idle_start", "agent_idle_end", "agent_end", "run_end",
  "plan_now", "brain_tool", "brain_llm", "program_start", "program_end", "mc_call", "reaction_start",
  "reaction_end", "meal_start", "meal_end", "build_started", "build_ended", "death", "chat", "boss_bar"
]);

/** As many lines as the game's chat shows while it is closed. */
export const CHAT_KEEP = 10;
/** How long the game shows a line of the closed chat (200 ticks), and how long of that it fades. */
export const CHAT_VISIBLE_MS = 10_000;
const CHAT_FADE_MS = 1000;
/** The fade in steps, not frame by frame: a video's overlay is drawn anew at each (src/overlay/videoPlan.ts). */
const CHAT_FADE_STEPS = 5;

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function readItem(v: unknown): OverlayItem | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  const name = str(o.name);
  if (!name) return null;
  const count = num(o.count) ?? 1;
  const dur = num(o.dur);
  return dur === null ? { name, count } : { name, count, dur: Math.max(0, Math.min(1, dur)) };
}

function readSlots(v: unknown): Array<OverlayItem | null> | null {
  if (!Array.isArray(v)) return null;
  const slots: Array<OverlayItem | null> = [];
  for (let i = 0; i < 9; i++) slots.push(readItem(v[i]));
  return slots;
}

function readArmor(o: Record<string, unknown>): OverlayArmor {
  return { head: readItem(o.head), chest: readItem(o.chest), legs: readItem(o.legs), feet: readItem(o.feet) };
}

function readSteps(v: unknown): OverlayPlanStep[] | null {
  if (!Array.isArray(v)) return null;
  const steps: OverlayPlanStep[] = [];
  for (const s of v) {
    if (typeof s !== "object" || s === null) continue;
    const o = s as Record<string, unknown>;
    const title = str(o.title);
    if (title) steps.push({ title, status: str(o.status) ?? "pending" });
  }
  return steps;
}

/** The step programs work on: the first in progress, else the first not done (as Plan.currentIndex). */
export function currentStep(steps: readonly OverlayPlanStep[]): number | null {
  const at = steps.findIndex((s) => s.status === "in_progress");
  const index = at >= 0 ? at : steps.findIndex((s) => s.status !== "done");
  return index >= 0 ? index : null;
}

function withPlan(s: OverlayState, steps: OverlayPlanStep[], current: number | null, t: number): OverlayState {
  const before = s.plan;
  const sameStep = before && current !== null && before.current === current && before.steps[current]?.title === steps[current]?.title;
  return { ...s, plan: { steps, current, since: sameStep ? before.since : t } };
}

/** The boss bars after one `boss_bar` record (ov6); a change of a bar not shown changes nothing. */
function withBossBar(s: OverlayState, r: OverlayRecord): OverlayState {
  const id = str(r.id);
  if (!id) return s;
  const bars = s.bossBars ?? [];
  const at = bars.findIndex((b) => b.id === id);
  const health = num(r.health);
  const fit = (h: number) => Math.max(0, Math.min(1, h));
  switch (str(r.action)) {
    case "add": {
      const bar = { id, title: str(r.title) ?? "", health: fit(health ?? 1), color: str(r.color) ?? "pink" };
      return { ...s, bossBars: at < 0 ? [...bars, bar] : bars.map((b, i) => (i === at ? bar : b)) };
    }
    case "remove":
      return at < 0 ? s : { ...s, bossBars: bars.filter((b) => b.id !== id) };
    case "health":
      return at < 0 || health === null ? s : { ...s, bossBars: bars.map((b, i) => (i === at ? { ...b, health: fit(health) } : b)) };
    case "title":
      return at < 0 ? s : { ...s, bossBars: bars.map((b, i) => (i === at ? { ...b, title: str(r.title) ?? b.title } : b)) };
    case "style":
      return at < 0 ? s : { ...s, bossBars: bars.map((b, i) => (i === at ? { ...b, color: str(r.color) ?? b.color } : b)) };
    default:
      return s;
  }
}

function withoutActivity(s: OverlayState): OverlayState {
  return { ...s, program: null, calls: [], reflexes: [], build: null };
}

/** The state after one record. Pure: `s` is not changed; a record it does not read returns `s` itself. */
export function applyRecord(s: OverlayState, r: OverlayRecord, seq = 0): OverlayState {
  if (!OVERLAY_TYPES.has(r.type)) return s;
  const t = r.t;
  const next = reduce(s, r, t);
  if (next === s) return s;
  return { ...next, t, seq: seq || next.seq };
}

function reduce(s: OverlayState, r: OverlayRecord, t: number): OverlayState {
  switch (r.type) {
    case "overlay_start":
      return {
        ...s,
        hotbar: readSlots(r.hotbar) ?? s.hotbar,
        held: num(r.held) ?? s.held,
        armor: typeof r.armor === "object" && r.armor !== null ? readArmor(r.armor as Record<string, unknown>) : s.armor,
        offhand: "offhand" in r ? readItem(r.offhand) : s.offhand,
        health: num(r.health) ?? s.health,
        food: num(r.food) ?? s.food,
        dimension: str(r.dimension) ?? s.dimension,
        has: { ...s.has, hud: true }
      };
    case "hotbar": {
      const slots = readSlots(r.slots);
      return slots ? { ...s, hotbar: slots, has: { ...s.has, hud: true } } : s;
    }
    case "held": {
      const slot = num(r.slot);
      return slot !== null && slot >= 0 && slot <= 8 ? { ...s, held: slot } : s;
    }
    case "equipment":
      return { ...s, armor: readArmor(r), offhand: readItem(r.offhand) };
    case "vitals":
      return { ...s, health: num(r.health) ?? s.health, food: num(r.food) ?? s.food };
    case "state": {
      const inventory = typeof r.inventory === "object" && r.inventory !== null ? (r.inventory as Record<string, number>) : s.inventory;
      return { ...s, health: num(r.health) ?? s.health, food: num(r.food) ?? s.food, dimension: str(r.dimension) ?? s.dimension, inventory };
    }
    case "run_start": {
      const goal = str(r.goal);
      return { ...s, runGoal: goal ?? s.runGoal, ended: false };
    }
    case "brain_start": {
      // The goal its loop was given: the task's, also in a trace without agent_task_start.
      const goal = str(r.goal);
      if (!goal || s.goal?.text === goal) return s;
      return { ...s, goal: { text: goal, since: t, by: s.goal?.by ?? null }, idle: null };
    }
    case "agent_task_start": {
      const goal = str(r.goal);
      if (!goal) return s;
      return { ...s, goal: { text: goal, since: t, by: str(r.addedBy) }, plan: null, idle: null, ended: false };
    }
    case "agent_task_end":
      return { ...s, goal: null, plan: null, program: null, calls: [] };
    case "agent_idle_start":
      return { ...s, idle: { since: t } };
    case "agent_idle_end":
      return { ...s, idle: null };
    case "agent_end":
    case "run_end":
      return { ...withoutActivity(s), goal: null, plan: null, idle: null, ended: true };
    case "plan_now": {
      const steps = readSteps(r.steps);
      if (!steps) return s;
      const current = num(r.current);
      const next = withPlan(s, steps, current !== null && current >= 0 && current < steps.length ? current : currentStep(steps), t);
      return { ...next, has: { ...next.has, plan: true } };
    }
    case "brain_tool": {
      const tool = str(r.tool);
      if (tool === "update_plan" && !s.has.plan) {
        const args = typeof r.arguments === "object" && r.arguments !== null ? (r.arguments as Record<string, unknown>) : {};
        const steps = readSteps(args.steps);
        return steps ? withPlan(s, steps, currentStep(steps), t) : s;
      }
      if (tool === "run_program" && !s.has.program && s.program) return { ...s, program: null };
      return s;
    }
    case "brain_llm": {
      if (s.has.program || !Array.isArray(r.calls)) return s;
      const runs = r.calls.some((c) => typeof c === "object" && c !== null && (c as { name?: unknown }).name === "run_program");
      return runs ? { ...s, program: { label: "a program", calls: [], since: t } } : s;
    }
    case "program_start": {
      const calls = Array.isArray(r.calls) ? r.calls.filter((c): c is string => typeof c === "string") : [];
      return { ...s, program: { label: str(r.label) ?? "a program", calls, since: t }, calls: [], has: { ...s.has, program: true } };
    }
    case "program_end":
      return { ...s, program: null, calls: [], has: { ...s.has, program: true } };
    case "mc_call": {
      const name = str(r.name);
      if (!name) return s;
      if (r.phase === "start") return { ...s, calls: [...s.calls, { name, since: t }] };
      const at = s.calls.map((c) => c.name).lastIndexOf(name);
      return at === -1 ? s : { ...s, calls: s.calls.filter((_, i) => i !== at) };
    }
    case "reaction_start": {
      const name = str(r.name);
      if (!name) return s;
      const limit = num(r.limitMs);
      // One takeover at a time: a new one ends the one before (the meal stays its own).
      const kept = s.reflexes.filter((x) => x.name === "eat" && name !== "eat");
      return { ...s, reflexes: [...kept, { name, why: str(r.why), since: t, until: limit === null ? null : t + limit + OLD_REFLEX_GRACE_MS }] };
    }
    case "reaction_end": {
      const name = str(r.name);
      return { ...s, reflexes: s.reflexes.filter((x) => x.name !== name), has: { ...s.has, reflexEnd: true } };
    }
    case "meal_start":
      return { ...s, reflexes: [...s.reflexes.filter((x) => x.name !== "eat"), { name: "eat", why: num(r.food) === null ? null : `food ${num(r.food)}/20`, since: t, until: null }] };
    case "meal_end":
      return { ...s, reflexes: s.reflexes.filter((x) => x.name !== "eat") };
    case "build_started":
      return { ...s, build: { name: str(r.structure) ?? str(r.name) ?? "a structure", since: t } };
    case "build_ended":
      return { ...s, build: null };
    case "death":
      return { ...s, deaths: s.deaths + 1, reflexes: [], calls: [] };
    case "chat": {
      // "game_info" is the line over the hotbar, not the chat.
      const text = str(r.message);
      const position = str(r.position) ?? "chat";
      if (!text || position === "game_info") return s;
      return { ...s, chat: [...(s.chat ?? []).slice(-(CHAT_KEEP - 1)), { text: text.trim(), at: t, system: position !== "chat" }] };
    }
    case "boss_bar":
      return withBossBar(s, r);
    default:
      return s;
  }
}

/**
 * The reflexes active at `now`: a trace from before reaction_end holds each one until its limit
 * at most (and until the next takeover, which the reducer already does).
 */
export function activeReflexes(s: OverlayState, now: number): OverlayReflex[] {
  if (s.has.reflexEnd) return s.reflexes;
  return s.reflexes.filter((x) => x.until === null || x.until >= now);
}

/** A chat line as a view draws it at a moment: `opacity` 1, or less while it fades. */
export interface ShownChatLine {
  text: string;
  system: boolean;
  opacity: number;
}

function chatFade(visibleMs: number): { from: number; step: number } {
  const fade = Math.min(CHAT_FADE_MS, visibleMs);
  return { from: visibleMs - fade, step: fade / CHAT_FADE_STEPS };
}

/**
 * The chat lines on the screen at `now`, oldest first: each for `visibleMs` after it came, the
 * last second of that fading in steps, as the game's closed chat does. (A state from before ov3,
 * a hub of an older commit, has no lines.)
 */
export function chatShown(s: OverlayState, now: number, visibleMs = CHAT_VISIBLE_MS): ShownChatLine[] {
  const { from, step } = chatFade(visibleMs);
  const out: ShownChatLine[] = [];
  for (const line of s.chat ?? []) {
    const age = Math.max(0, now - line.at);
    if (age >= visibleMs) continue;
    const k = age < from || step <= 0 ? -1 : Math.min(CHAT_FADE_STEPS - 1, Math.floor((age - from) / step));
    out.push({ text: line.text, system: line.system, opacity: k < 0 ? 1 : (CHAT_FADE_STEPS - k) / (CHAT_FADE_STEPS + 1) });
  }
  return out;
}

/** The times at which a line that came at `at` looks otherwise than just before: each step of its fade, and its end. */
export function chatChanges(at: number, visibleMs = CHAT_VISIBLE_MS): number[] {
  const { from, step } = chatFade(visibleMs);
  if (step <= 0) return [at + visibleMs];
  const out: number[] = [];
  for (let k = 0; k <= CHAT_FADE_STEPS; k++) out.push(at + from + k * step);
  return out;
}

/**
 * In a trace file, records of a team's other bots carry their name in `bot`: they are not the root
 * bot's. (The hub sorts records by `bot` into each agent's own state, so it reads them all.)
 */
function ownRecord(r: OverlayRecord): boolean {
  return !(typeof r.bot === "string" && r.bot.trim());
}

/** Folds records (oldest first) into the state after the last of them. */
export function reduceRecords(records: Iterable<OverlayRecord>, from: OverlayState = emptyOverlay()): OverlayState {
  let s = from;
  for (const r of records) if (ownRecord(r)) s = applyRecord(s, r);
  return s;
}

/** Parses a JSONL trace; a line that is not a record (a cut last line) is skipped. */
export function parseTrace(text: string): OverlayRecord[] {
  const out: OverlayRecord[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line) as OverlayRecord;
      if (r && typeof r.t === "number" && typeof r.type === "string") out.push(r);
    } catch {
      // a line cut by a crash
    }
  }
  return out;
}

/** The run's anchor for a video (run_start.clock, else overlay_start.clock): see docs/phases/ov1.md. */
export interface TraceClock {
  /** Epoch ms of the record's own `t`. */
  epochMs: number;
  /** Epoch ms of t = 0. */
  t0EpochMs: number;
  /** The world's age in ticks as the client had it then (update_time), null before the first. */
  gameAge: number | null;
  /** The day time in ticks, null before the first update_time. */
  timeOfDay: number | null;
}

export function readClock(r: OverlayRecord): TraceClock | null {
  const c = r.clock;
  if (typeof c !== "object" || c === null) return null;
  const o = c as Record<string, unknown>;
  const epochMs = num(o.epochMs);
  if (epochMs === null) return null;
  return { epochMs, t0EpochMs: num(o.t0EpochMs) ?? epochMs - r.t, gameAge: num(o.gameAge), timeOfDay: num(o.timeOfDay) };
}

/**
 * A trace folded once into the states after each record the overlay reads; `at(t)` is a binary
 * search. States share their unchanged parts, so a long trace costs little more than its records.
 */
export class OverlayTimeline {
  readonly times: number[] = [];
  readonly states: OverlayState[] = [];
  readonly start: number;
  readonly end: number;
  readonly clock: TraceClock | null;
  /** Times worth a mark on a scrub bar: tasks, reflexes, deaths. */
  readonly marks: Array<{ t: number; kind: "task" | "reflex" | "death" | "program"; label: string }> = [];

  constructor(records: readonly OverlayRecord[]) {
    const sorted = [...records].sort((a, b) => a.t - b.t);
    let s = emptyOverlay();
    let clock: TraceClock | null = null;
    for (const r of sorted) {
      if (r.type === "run_start" || (r.type === "overlay_start" && !clock)) clock = readClock(r) ?? clock;
      if (!ownRecord(r)) continue;
      const next = applyRecord(s, r);
      if (next === s) continue;
      s = next;
      if (this.times.length > 0 && this.times[this.times.length - 1] === r.t) this.states[this.states.length - 1] = s;
      else {
        this.times.push(r.t);
        this.states.push(s);
      }
      if (r.type === "agent_task_start") this.marks.push({ t: r.t, kind: "task", label: String(r.goal ?? "task") });
      else if (r.type === "reaction_start") this.marks.push({ t: r.t, kind: "reflex", label: reflexLabel(String(r.name ?? "")) });
      else if (r.type === "death") this.marks.push({ t: r.t, kind: "death", label: "death" });
    }
    this.clock = clock;
    this.start = sorted[0]?.t ?? 0;
    this.end = sorted[sorted.length - 1]?.t ?? 0;
  }

  static fromText(text: string): OverlayTimeline {
    return new OverlayTimeline(parseTrace(text));
  }

  /** The state at `t`: after every record at or before it. */
  at(t: number): OverlayState {
    let lo = 0;
    let hi = this.times.length - 1;
    let found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (this.times[mid] <= t) {
        found = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return found === -1 ? emptyOverlay() : this.states[found];
  }
}

// ---- What the views say --------------------------------------------------------------------------

/** Each reflex's name as the overlay shows it (src/body/reflexes.ts, waterThreats.ts); others by their name. */
export const REFLEX_LABELS: Readonly<Record<string, string>> = {
  answer_hit: "Answering a hit",
  arm_up: "Arming up",
  // 7a: the better sword between programs (betterSword.ts).
  better_sword: "Making a better sword",
  // dia1: the diamonds carried made into gear between programs (diamondGear.ts).
  diamond_gear: "Making diamond gear",
  break_off: "Breaking off",
  chickens: "Chicken hunt",
  clean_up: "Cleaning up",
  climb_away: "Climbing away",
  cook: "Cooking",
  defend: "Defending",
  dodge_fireball: "Dodging a fireball",
  // 7f: armour and a shield put on or made from what is carried, between programs (earlyGear.ts).
  early_gear: "Gearing up",
  // 14m: home through the End's exit portal after the dragon (endExit.ts).
  end_exit: "Home through the exit portal",
  eat: "Eating",
  eat_burning: "Eating while burning",
  endermen: "Enderman fight",
  spiders: "Spider hunt",
  leg_gravel: "Gravel on the way",
  // 10t: an empty bucket filled at water in sight (bucketFill.ts).
  fill_bucket: "Filling the bucket",
  escape_lava: "Lava escape",
  fight_close: "Fighting at hand",
  fight_cubes: "Fighting magma cubes",
  flee: "Fleeing",
  flee_drowned: "Fleeing drowned",
  flee_group: "Fleeing a group",
  free_head: "Freeing its head",
  gather: "Gathering drops",
  guard: "Guarding (shield)",
  // 21b: the hold to heal up with no mob near (healFirst.ts).
  heal_up: "Healing up",
  junk_out: "Throwing out junk",
  // lip1: out of a run of water that carries the body to lava (runLip.ts).
  leave_run: "Out of the water's run",
  // 14h: the Nether food at hand under 16 meals (netherFoodWatch.ts).
  nether_food: "Nether food",
  off_magma: "Off the magma",
  out_of_breath: "Getting air",
  out_of_dragon_reach: "Out of the dragon's reach",
  out_of_fire: "Out of the fire",
  out_of_portal: "Out of the portal",
  // 21b: the pillar out of reach instead of the melee (healFirst.ts).
  pillar_up: "Pillaring up",
  put_out_fire: "Putting out fire",
  shoot_back: "Shooting back",
  // 6p: the bed between programs (nightBed.ts).
  sleep: "Sleeping the night away",
  surface: "Surfacing",
  swim_away: "Swimming away",
  take_cover: "Taking cover"
};

/** The kind of a reflex, for its colour: a danger, the body's own need, or a chore between programs. */
export function reflexKind(name: string): "danger" | "need" | "chore" {
  if (["cook", "chickens", "gather", "pick_up", "boat_back", "junk_out", "clean_up", "arm_up", "better_sword", "diamond_gear", "early_gear", "endermen", "spiders", "sleep", "fill_bucket", "leg_logs", "leg_gravel", "end_exit", "nether_food", "dig_out", "nether_gold"].includes(name)) return "chore";
  if (["eat", "eat_burning", "out_of_breath", "surface", "escape_lava", "out_of_fire", "put_out_fire", "off_magma", "free_head", "out_of_portal", "leave_run"].includes(name)) return "need";
  return "danger";
}

export function reflexLabel(name: string): string {
  return REFLEX_LABELS[name] ?? (name ? name.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase()) : "Reflex");
}

/** What the agent's hands do now, the most specific first: the mc action, else the program, else a build. */
export function skillLine(s: OverlayState): { main: string; sub: string | null; since: number } | null {
  const call = s.calls[s.calls.length - 1];
  if (call) return { main: `mc.${call.name}`, sub: s.program ? s.program.label : null, since: call.since };
  if (s.program) return { main: s.program.label, sub: s.program.calls.length > 0 ? s.program.calls.map((c) => `mc.${c}`).join(" · ") : null, since: s.program.since };
  if (s.build) return { main: `building ${s.build.name}`, sub: null, since: s.build.since };
  return null;
}

/** "12 s", "3 min", "1 h 5 min": how long since `since`, at `now`. */
export function sinceText(since: number, now: number): string {
  const s = Math.max(0, Math.round((now - since) / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

/** mc functions that only look (they return at once): left out of a program's label. */
const LOOKS = new Set(["observe", "inventory", "blockAt", "findBlocks", "entities", "position", "log", "nearby", "health", "food", "time"]);

/**
 * A program's short label from its code: a comment on its first line (a title the code gives
 * itself), else the mc actions it names, the mere looks left out.
 */
export function programLabel(code: string): { label: string; calls: string[] } {
  const calls: string[] = [];
  for (const m of code.matchAll(/\bmc\.([A-Za-z_]\w*)\s*\(/g)) if (!calls.includes(m[1]) && calls.length < 8) calls.push(m[1]);
  const first = code.split("\n").find((line) => line.trim() !== "") ?? "";
  const comment = /^\s*(?:\/\/\s*(.+)|\/\*+\s*([^*\n]+))/.exec(first);
  const said = (comment?.[1] ?? comment?.[2] ?? "").trim().replace(/\s+/g, " ");
  const acts = calls.filter((c) => !LOOKS.has(c));
  const shown = acts.length > 0 ? acts : calls;
  const label = said ? (said.length > 80 ? `${said.slice(0, 79)}…` : said) : shown.length > 0 ? `program: ${shown.slice(0, 3).map((c) => `mc.${c}`).join(", ")}${shown.length > 3 ? ", …" : ""}` : "a program";
  return { label, calls };
}
