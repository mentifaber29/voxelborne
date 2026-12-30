// Round 10k, the owner's word (2026-11-25, translated): "Build a watcher that checks the agent all the time
// and throws a kind of wake-up call to the LLM when the agent stands motionless for 30 seconds or so. In a program
// something can always get stuck. A fresh push by the LLM should fix this in general. But it should not apply when it
// really just has to wait, e.g. in the wait skill, while smelting, or waiting for blazes to spawn." And: "just standing
// about must not happen and makes no sense."
//
// The cases (docs/phases/10k.md): z10a-s5 (ec38750) stood 346 s in mc.gatherFood three blocks from its furnace (its
// load out of sight, "no path ... (the pathfinder found no move from here)", cook.ts's wait looping on it), 123 s and
// 57 s in mc.findSpawner beside a fortress (each walk planned 30 s and refused); z10e-s3 stood 55 s six times in a row
// in mc.attack under a magma cube four blocks up; z9w-s3 and z9x-s6 stood 30 to 90 s in findFortress, pearlHunt and
// findSpawner on walks the planner refused one after another.
//
// The rule (pure, `standstill`): while a program runs (Body.runProgram with the watch on: the brain loop's programs),
// the bot's position is noted every STANDSTILL_SAMPLE_MS; it stands when for STANDSTILL_MS of its own time it got less
// than STANDSTILL_MOVE from where it is now. Work in place restarts the window: the items carried changed (a dig, a
// placement, a craft, a meal, a bucket, an arrow shot), a block the bot dug, a mob near it hurt (its hits), another
// dimension. 12k: work undone is none: the items it carried within the last STANDSTILL_MS again, a block dug where it dug
// one within them, items changed with only blocks redone near it (a full block come or gone at cells changed within them
// before). 11t's course drill: on a pillar in a ravine's slot the walk's plan dug its block and placed it again every
// 2.7 s for 263 s, the bot between 147 and 149.25 on the spot, the dug block's drop often off the pillar; never cut.
// Waiting on purpose stops the clock while it lasts (the window's time is the program's own standing): a wait
// the call declared (`waitingOnPurpose`, `beginWait`: mc.wait, the furnace of mc.smelt, the cooking at its station, the
// blaze cage's farming inside the cage, the bed, the heals, the pearl hunt's wait, the dragon's sittings, the model asked
// for the way, ...), the bot asleep, a reflex reaction or meal under way (the walls, the shield's block, the hold to
// heal), one block's long dig (22c2, below). A stop, not a restart: half a second of a hunt's wait between two walks
// refused for 20 s each hides no stand.
// Then the program is cut and its result says so (the brain renders the wake-up, src/brain/render.ts); a cut at the same
// place with the same call within REPEAT_WITHIN_MS is said as such.
//
// 22c2 (docs/phases/22c2.md; 22c's question 2, taken with its recommendation by the owner's standing word): a long dig is a
// wait while it lasts. z22c (the Nether, in its arrival portal, 171 to 215 min) dug the frame's obsidian with an iron
// pickaxe, 41.7 s a block as the game reckons it (no drop: the tool cannot harvest it), and the watch cut 14 programs at
// 30 s, each before its block broke (10 mc.mine, 4 mc.digDown), till the model put a mc.wait beside the dig. So one
// block's dig whose game time (bot.digTime with the tool held and the bot's state at its start; noted under every dig by
// the patched bot.dig, vanilla.ts, into digSpans.ts) is DIG_WAIT_MIN_MS or more stops the clock as a declared wait, from
// its start till it ends (broken, aborted, failed), DIG_WAIT_MARGIN_MS past its game time at most. A dig of seconds is as
// before (its block's break restarts the window). A block dug again and again (aborted and begun anew, or back and dug
// anew) hides no stuck program: a cell gets the game's time for one dig of it and the margin in all its digs of a program
// (`digWait`), then the clock runs as before. Knob `digWaitKnobs.on`, DIGWAIT22C2=off for the line.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { digSpansOf, type DigSpan } from "./digSpans";
import { movedWithin, type Sample } from "./flightStall";

/** 10k: a program's bot standing this long (no declared wait, no work in place) is cut (the owner: "30 seconds or so"). */
export const STANDSTILL_MS = 30_000;
/**
 * 10k: less than this from where it is now in the window stands. Two, not one: the stuck searches of the traces shuffle a
 * block at each refused walk (z9w-s3 121 to 122 min: 44,46,-276 to 44,47,-275 to 44,47,-274 in 60 s); a real walk, a
 * pillar, a bridge or a tunnel goes further in 30 s (or changes the items).
 */
export const STANDSTILL_MOVE = 2;
/** 10k: the positions are noted this often. */
export const STANDSTILL_SAMPLE_MS = 1000;
/** 10k: an earlier cut within this long, ... */
export const REPEAT_WITHIN_MS = 5 * 60_000;
/** 10k: ... this near (same dimension) and with a call of the same name is the same stand again. */
export const REPEAT_NEAR = 5;
/** 10k: a mob this near the bot hurt counts as its hit (work in place: a fight where it stands). */
export const HIT_NEAR = 5;
/** 12k: a block come or gone this near the bot (across and up or down) is looked at for work redone. */
export const BLOCK_NEAR = 5;
/** 12k: items changed this soon after a block redone near the bot, and no new one, belong to that redone work. */
export const REDONE_MS = 2000;

// ---- declared waits ------------------------------------------------------------------------------------------------

interface Wait {
  why: string;
  /** The wait counts only while this holds (the cooking at its station, the farming inside the cage); absent: always. */
  holds?: () => boolean;
}

const waits = new WeakMap<Bot, Wait[]>();

/** 10k: a wait the call means (mc.wait, a smelt's furnace, ...) begins; the function returned ends it. */
export function beginWait(bot: Bot, why: string, holds?: () => boolean): () => void {
  const list = waits.get(bot) ?? [];
  waits.set(bot, list);
  const wait: Wait = { why, ...(holds ? { holds } : {}) };
  list.push(wait);
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    const i = list.lastIndexOf(wait);
    if (i >= 0) list.splice(i, 1);
  };
}

/** 10k: `work` as a wait the call means: the standstill watch cuts no program while it runs (and `holds`, if given, holds). */
export async function waitingOnPurpose<T>(bot: Bot, why: string, work: () => Promise<T>, holds?: () => boolean): Promise<T> {
  const end = beginWait(bot, why, holds);
  try {
    return await work();
  } finally {
    end();
  }
}

/** 10k: the declared wait under way now (the innermost that holds), or null. */
export function declaredWait(bot: Bot): string | null {
  const list = waits.get(bot);
  if (!list) return null;
  for (let i = list.length - 1; i >= 0; i--) {
    const w = list[i];
    let holds = true;
    try {
      holds = w.holds ? w.holds() : true;
    } catch {
      holds = false;
    }
    if (holds) return w.why;
  }
  return null;
}

// ---- 22c2: a long dig ----------------------------------------------------------------------------------------------

/**
 * 22c2: a dig whose game time is under this is no wait (it restarts the window when its block breaks). Five seconds: the
 * window holds six such digs; 11t's pillar loop (its block dug and placed again every 2.7 s, 12k) and 17k's walk's digs
 * put back (basalt, under a second with a pickaxe) stay below it, so 12k's rule meets them as before.
 */
export const DIG_WAIT_MIN_MS = 5000;
/** 22c2: the dig's wait holds this long past its game time at most (mineflayer ends a dig on its own timer; a busy thread). */
export const DIG_WAIT_MARGIN_MS = 2000;

/** 22c2: the switch (DIGWAIT22C2=off: the line, no dig is a wait), on by default. */
export const digWaitKnobs = { on: (process.env.DIGWAIT22C2 ?? "on").trim().toLowerCase() !== "off" };

export interface DigWaitRead {
  spans: ReadonlyArray<DigSpan>;
  now: number;
  /** The program's start: a dig begun before it is none of the program's. */
  from: number;
  minMs?: number;
  marginMs?: number;
}

/**
 * 22c2 (pure): the dig that is a declared wait now, or null. The newest dig not ended, begun in the program; its game time
 * `minMs` or more; no longer under way than its game time and the margin; and with the same cell's digs of the program
 * before it (each counted to its end, its own game time and the margin at most) no longer than the game's time for one
 * dig of that block (the longest of theirs) and the margin: a dig aborted and begun again, or a block back and dug again,
 * shares that one dig's time; past it the clock runs.
 */
export function digWait(r: DigWaitRead): DigSpan | null {
  const minMs = r.minMs ?? DIG_WAIT_MIN_MS;
  const marginMs = r.marginMs ?? DIG_WAIT_MARGIN_MS;
  let dig: DigSpan | null = null;
  for (let i = r.spans.length - 1; i >= 0 && !dig; i--) if (r.spans[i].end === undefined) dig = r.spans[i];
  if (!dig || dig.start < r.from || dig.expectedMs < minMs) return null;
  const elapsed = r.now - dig.start;
  if (elapsed < 0 || elapsed > dig.expectedMs + marginMs) return null;
  let oneDig = dig.expectedMs;
  let before = 0;
  for (const s of r.spans) {
    if (s === dig || s.end === undefined || s.cell !== dig.cell || s.start < r.from || s.expectedMs < minMs) continue;
    oneDig = Math.max(oneDig, s.expectedMs);
    before += Math.min(Math.max(0, s.end - s.start), s.expectedMs + marginMs);
  }
  return before + elapsed <= oneDig + marginMs ? dig : null;
}

// ---- the rule ------------------------------------------------------------------------------------------------------

export interface StandstillRead {
  now: number;
  /** The window's start: the program's start or the last work in place. */
  since: number;
  /** The bot's positions since then (the last STANDSTILL_MS at least). */
  samples: ReadonlyArray<Sample>;
  ms?: number;
  move?: number;
  sampleMs?: number;
}

/**
 * 10k (pure): the stand, when the window has run `ms` and the bot got less than `move` from where it is now within it;
 * null otherwise. Half the window's samples at least (a held event loop moves no bot, it is no stand of the program's).
 */
export function standstill(r: StandstillRead): { ms: number; moved: number } | null {
  const ms = r.ms ?? STANDSTILL_MS;
  const move = r.move ?? STANDSTILL_MOVE;
  const sampleMs = r.sampleMs ?? STANDSTILL_SAMPLE_MS;
  if (r.now - r.since < ms) return null;
  const window = r.samples.filter((s) => s.t >= r.since && r.now - s.t <= ms);
  if (window.length < Math.max(2, Math.floor(ms / sampleMs / 2))) return null;
  const moved = movedWithin(window, r.now, ms);
  if (moved >= move) return null;
  return { ms: r.now - r.since, moved };
}

// ---- what a call last said -----------------------------------------------------------------------------------------

/**
 * 10k: the lines the calls write about themselves (eval/runner.ts traces them), for the wake-up's "its last line": what
 * a call was at when it stood (the walk refused, the furnace out of reach). Words only; nothing is decided by them.
 */
export const CALL_LINE_EVENTS: readonly string[] = [
  "gather_food",
  "spawner_search",
  "fortress_search",
  "pearl_hunt",
  "lava_bridge",
  "boat_down",
  "blaze_cage",
  "cave_explore",
  "strip_mine",
  "cook_watch",
  "forest_first",
  "walk_leg"
];

/** 10k: a line that tells of a failure, preferred for the wake-up's "last line" over the latest of any kind. */
const FAILURE_WORDS = /unreachable|no path|no move|failed|cannot|could not|refused|stuck|blocked|no way|timeout|error/i;

export interface CallLine {
  t: number;
  text: string;
}

/** 10k (pure): the line to tell, from the lines since `from`: the latest that tells of a failure, else the latest. */
export function lastWord(lines: ReadonlyArray<CallLine>, from: number): CallLine | null {
  const recent = lines.filter((l) => l.t >= from);
  for (let i = recent.length - 1; i >= 0; i--) if (FAILURE_WORDS.test(recent[i].text)) return recent[i];
  return recent[recent.length - 1] ?? null;
}

function lineText(event: string, data: unknown): string {
  let body: string;
  if (typeof data === "string") body = data;
  else {
    try {
      body = JSON.stringify(data) ?? String(data);
    } catch {
      body = String(data);
    }
  }
  const text = `${event}: ${body}`;
  return text.length > 300 ? `${text.slice(0, 300)}...` : text;
}

// ---- the report and the repeats ------------------------------------------------------------------------------------

export interface StandstillReport {
  /** How long the bot stood (the window, its waits on purpose not counted), in s. */
  seconds: number;
  /** How far it got from where it stands in that window. */
  moved: number;
  position: Vec3Like;
  dimension: string;
  /** The mc calls in flight as it was cut (calls.ts), each once; empty between calls. */
  calls: string[];
  /** How long the program had run, in s. */
  programSeconds: number;
  /** What a call last said (CALL_LINE_EVENTS) or a call of the program last failed with, and how long before the cut. */
  lastLine?: { text: string; secondsAgo: number };
  /** Earlier cuts at this place with a call of the same name (REPEAT_WITHIN_MS, REPEAT_NEAR): how many, the first how long ago. */
  again?: { times: number; minutesAgo: number };
}

interface PastCut {
  t: number;
  position: Vec3Like;
  dimension: string;
  calls: string[];
}

const pastCuts = new WeakMap<Bot, PastCut[]>();

/** 10k (pure): the earlier cuts that make this one a repeat: within `within` ms, `near` blocks, same dimension, a call in common (or none both). */
export function repeatsOf(past: ReadonlyArray<PastCut>, cut: PastCut, within = REPEAT_WITHIN_MS, near = REPEAT_NEAR): PastCut[] {
  return past.filter((p) => {
    if (cut.t - p.t > within || cut.t < p.t || p.dimension !== cut.dimension) return false;
    if (Math.hypot(p.position.x - cut.position.x, p.position.y - cut.position.y, p.position.z - cut.position.z) > near) return false;
    if (p.calls.length === 0 && cut.calls.length === 0) return true;
    return p.calls.some((c) => cut.calls.includes(c));
  });
}

/**
 * 10k, the coordinator's review (rev10k: the first cut fell between two refused walks, the second inside one, and the
 * repeat was missed): the calls a cut is matched by. Between calls, the call its last line names (a failure the calls
 * write about themselves, "mc.goTo failed: ...") within `freshMs` stands in for the call in flight.
 */
export function callsToMatch(calls: ReadonlyArray<string>, lastLine: { text: string; t: number } | null | undefined, now: number, freshMs = 5000): string[] {
  if (calls.length > 0) return [...calls];
  if (!lastLine || now - lastLine.t > freshMs) return [];
  const m = /^mc\.(\w+)/.exec(lastLine.text);
  return m ? [m[1]] : [];
}

const fmt = (p: Vec3Like): string => `(${p.x}, ${p.y}, ${p.z})`;
const callNames = (calls: ReadonlyArray<string>): string => (calls.length > 0 ? calls.map((c) => `mc.${c}`).join(" and ") : "no mc call (between calls)");

/** 10k: the interrupt's reason (the program's error says "the program was interrupted: " before it). Facts only. */
export function standstillWords(r: StandstillReport): string {
  const line = r.lastLine ? `; its last line ${r.lastLine.secondsAgo} s before: ${r.lastLine.text}` : "";
  const again = r.again ? `; stopped so at this place ${r.again.times === 1 ? "once" : `${r.again.times} times`} before, ${r.again.minutesAgo} min ago, with the same call` : "";
  return `standstill: the bot stood still ${r.seconds} s (moved ${r.moved.toFixed(1)} blocks) at ${fmt(r.position)} in the ${r.dimension} in ${callNames(r.calls)}, outside any wait of its own${line}${again}`;
}

// ---- the watch -----------------------------------------------------------------------------------------------------

export interface StandstillOptions {
  /** Hears the report once the bot stood: the body interrupts the program there. */
  onCut: (report: StandstillReport) => void;
  /** The mc calls in flight (calls.ts callsInFlight). */
  calls: () => string[];
  /** A reflex reaction, a fall or a meal under way: the bot is the reflexes' (the program's clock stops). */
  reflexBusy: () => boolean;
  /** The program's start (for programSeconds). */
  programStart?: number;
  now?: () => number;
  ms?: number;
  move?: number;
  sampleMs?: number;
  /** No timer: the caller ticks (the tests). */
  manual?: boolean;
}

/**
 * 10k: one program's watch. `start()` notes the bot every sampleMs; `tick()` is one look (public for the tests). It
 * fires once, then stops itself.
 */
export class StandstillWatch {
  /** The samples on the watch's own clock: the time outside the waits (`clock`). */
  private samples: Sample[] = [];
  private since = 0;
  /** The program's standing time so far: the real time, less the waits on purpose. */
  private clock = 0;
  private lastLook: number;
  /** The real time the window last restarted (the last line is looked for from 30 s before it). */
  private sinceReal: number;
  private timer: NodeJS.Timeout | null = null;
  private fired = false;
  private items = "";
  private dimension = "";
  private dug = false;
  private hit = false;
  /** 12k: the items carried at each look and the cells dug, with when (real ms), the last `ms` of them: undone work is none. */
  private carriedSeen: Array<{ t: number; items: string }> = [];
  private dugSeen: Array<{ t: number; cell: string }> = [];
  /** 12k: the cells near the bot whose full block came or went, with when (real ms): a change at one again is work redone. */
  private changedSeen: Array<{ t: number; cell: string }> = [];
  /** When (real ms) a block near last changed at a cell new to the window, at one changed before in it. */
  private freshBlockAt = -Infinity;
  private redoneBlockAt = -Infinity;
  private lines: CallLine[] = [];
  private readonly now: () => number;
  private readonly ms: number;
  private readonly move: number;
  private readonly sampleMs: number;
  private readonly started: number;
  private readonly unhook: Array<() => void> = [];
  /** star1: puts the listener for the blocks dug back when it was taken away (null before the start and after the stop). */
  private listenDug: (() => void) | null = null;
  /** What restarted the window at the last look, or null (the tests). */
  lastWork: string | null = null;

  constructor(private readonly bot: Bot, private readonly options: StandstillOptions) {
    this.now = options.now ?? Date.now;
    this.ms = options.ms ?? STANDSTILL_MS;
    this.move = options.move ?? STANDSTILL_MOVE;
    this.sampleMs = options.sampleMs ?? STANDSTILL_SAMPLE_MS;
    this.lastLook = this.now();
    this.sinceReal = this.lastLook;
    this.started = options.programStart ?? this.lastLook;
  }

  /** Hooks the bot's events and starts the timer. */
  start(): this {
    const bot = this.bot;
    const onDug = (block?: { position?: { x: number; y: number; z: number } }): void => {
      // 12k: a block dug where it dug one within the window again is no work (a dig undoing a placement undoing a dig).
      const p = block?.position;
      if (p) {
        const cell = `${p.x},${p.y},${p.z}`;
        const t = this.now();
        this.dugSeen = this.dugSeen.filter((d) => t - d.t <= this.ms);
        const again = this.dugSeen.some((d) => d.cell === cell);
        this.dugSeen.push({ t, cell });
        if (again) return;
      }
      this.dug = true;
    };
    const onHurt = (entity: Entity): void => {
      const me = bot.entity;
      if (!me || !entity || entity === me || entity.type === "player" || !entity.position) return;
      if (entity.position.distanceTo(me.position) <= HIT_NEAR) this.hit = true;
    };
    // 12k: a full block come or gone near the bot: new to the window, or at a cell changed in it before (work redone: the
    // drop of a block dug again can fly off a pillar's top, so the items go down at every cycle of such a loop).
    const onBlock = (old: { position?: { x: number; y: number; z: number }; boundingBox?: string } | null, now: { position?: { x: number; y: number; z: number }; boundingBox?: string } | null): void => {
      const p = now?.position;
      const me = bot.entity?.position;
      if (!old || !now || !p || !me || (old.boundingBox === "block") === (now.boundingBox === "block")) return;
      if (Math.abs(p.x + 0.5 - me.x) > BLOCK_NEAR || Math.abs(p.y - me.y) > BLOCK_NEAR || Math.abs(p.z + 0.5 - me.z) > BLOCK_NEAR) return;
      const cell = `${p.x},${p.y},${p.z}`;
      const t = this.now();
      this.changedSeen = this.changedSeen.filter((c) => t - c.t <= this.ms);
      if (this.changedSeen.some((c) => c.cell === cell)) this.redoneBlockAt = t;
      else this.freshBlockAt = t;
      this.changedSeen.push({ t, cell });
    };
    bot.on("blockUpdate", onBlock as never);
    this.unhook.push(() => bot.removeListener("blockUpdate", onBlock as never));
    // star1 (docs/phases/star1.md): mineflayer-pathfinder's reset while digging takes every diggingCompleted listener away (13b,
    // fallLog.ts), this one too: from then on no block dug counted, and with a full inventory (the items the same) the room of
    // the wither's fight, some 50 blocks dug from one spot, was cut as a stand. Put back at each look when gone.
    this.listenDug = (): void => {
      if (!bot.listeners("diggingCompleted").includes(onDug as never)) bot.on("diggingCompleted", onDug);
    };
    this.listenDug();
    bot.on("entityHurt", onHurt);
    this.unhook.push(() => bot.removeListener("diggingCompleted", onDug), () => bot.removeListener("entityHurt", onHurt));
    for (const event of CALL_LINE_EVENTS) {
      const onLine = (data: unknown): void => this.noteLine(lineText(event, data));
      (bot as unknown as { on(e: string, l: (d: unknown) => void): void }).on(event, onLine);
      this.unhook.push(() => (bot as unknown as { removeListener(e: string, l: (d: unknown) => void): void }).removeListener(event, onLine));
    }
    // A call of the program that failed (calls.ts): its words, as the calls' own lines.
    const onCallError = (data: { name: string; message: string }): void => this.noteLine(`mc.${data.name} failed: ${data.message.slice(0, 260)}`);
    (bot as unknown as { on(e: string, l: (d: { name: string; message: string }) => void): void }).on("mc_call_error", onCallError);
    this.unhook.push(() => (bot as unknown as { removeListener(e: string, l: (d: { name: string; message: string }) => void): void }).removeListener("mc_call_error", onCallError));
    this.tick();
    if (!this.options.manual) this.timer = setInterval(() => this.tick(), this.sampleMs);
    return this;
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.listenDug = null;
    for (const off of this.unhook.splice(0)) off();
  }

  noteLine(text: string): void {
    this.lines.push({ t: this.now(), text });
    if (this.lines.length > 40) this.lines.shift();
  }

  /** What restarts the window now (work in place) or stops its clock (a wait on purpose, the reflexes). Null: neither. */
  private work(): { what: string; kind: "work" | "wait" } | null {
    const bot = this.bot;
    const dimension = normalizeDimension(bot.game?.dimension);
    const items = JSON.stringify(Object.entries(countInventory(bot.inventory.slots)).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
    const was = { items: this.items, dimension: this.dimension };
    this.items = items;
    this.dimension = dimension;
    // 12k: items carried within the window before are no change (a block dug and placed again carries the same items).
    const t = this.now();
    this.carriedSeen = this.carriedSeen.filter((s) => t - s.t <= this.ms);
    const carriedBefore = this.carriedSeen.some((s) => s.items === items);
    this.carriedSeen.push({ t, items });
    // 12k: and items changed with nothing but blocks redone near the bot within REDONE_MS (a dig and a placement at cells
    // changed before in the window; the block and the items come in separate packets) is work redone, whatever they come to.
    const redoneOnly = t - this.redoneBlockAt <= REDONE_MS && t - this.freshBlockAt > REDONE_MS;
    const dug = this.dug;
    const hit = this.hit;
    this.dug = false;
    this.hit = false;
    if (was.dimension && was.dimension !== dimension) return { what: "another dimension", kind: "work" };
    if (was.items && was.items !== items && !carriedBefore && !redoneOnly) return { what: "the items changed", kind: "work" };
    if (dug) return { what: "a block dug", kind: "work" };
    if (hit) return { what: "a mob near hurt", kind: "work" };
    if ((bot as unknown as { isSleeping?: boolean }).isSleeping) return { what: "asleep", kind: "wait" };
    if (this.options.reflexBusy()) return { what: "the reflexes", kind: "wait" };
    const wait = declaredWait(bot);
    if (wait) return { what: `a wait: ${wait}`, kind: "wait" };
    // 22c2: one block's long dig under way (digWait).
    const dig = digWaitKnobs.on ? digWait({ spans: digSpansOf(bot), now: t, from: this.started }) : null;
    if (dig) return { what: `a wait: the dig of ${dig.name} (${(dig.expectedMs / 1000).toFixed(1)} s)`, kind: "wait" };
    return null;
  }

  tick(): void {
    if (this.fired) return;
    this.listenDug?.();
    const bot = this.bot;
    if (!bot.entity) return;
    const real = this.now();
    const step = Math.max(0, real - this.lastLook);
    this.lastLook = real;
    const p = bot.entity.position;
    const work = this.work();
    this.lastWork = work?.what ?? null;
    // A wait on purpose: the clock stops (nothing noted, nothing forgotten).
    if (work?.kind === "wait") return;
    this.clock += step;
    const now = this.clock;
    const here: Sample = { t: now, x: p.x, y: p.y, z: p.z };
    if (work) {
      this.since = now;
      this.sinceReal = real;
      this.samples = [here];
      return;
    }
    this.samples.push(here);
    const keep = this.ms + 2 * this.sampleMs;
    while (this.samples.length > 0 && now - this.samples[0].t > keep) this.samples.shift();
    const stood = standstill({ now, since: this.since, samples: this.samples, ms: this.ms, move: this.move, sampleMs: this.sampleMs });
    if (!stood) return;
    this.fired = true;
    this.stop();
    // The block it stands in, as a player reads it.
    const position = { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) };
    const dimension = normalizeDimension(bot.game?.dimension);
    const calls = this.options.calls();
    const word = lastWord(this.lines, this.sinceReal - this.ms);
    const past = pastCuts.get(bot) ?? [];
    pastCuts.set(bot, past);
    const cut: PastCut = { t: real, position, dimension, calls: callsToMatch(calls, word, real) };
    const repeats = repeatsOf(past, cut);
    past.push(cut);
    while (past.length > 20) past.shift();
    const report: StandstillReport = {
      seconds: Math.round(stood.ms / 1000),
      moved: Math.round(stood.moved * 10) / 10,
      position,
      dimension,
      calls,
      programSeconds: Math.round((real - this.started) / 1000),
      ...(word ? { lastLine: { text: word.text, secondsAgo: Math.max(0, Math.round((real - word.t) / 1000)) } } : {}),
      ...(repeats.length > 0 ? { again: { times: repeats.length, minutesAgo: Math.max(1, Math.round((real - repeats[0].t) / 60_000)) } } : {})
    };
    this.options.onCut(report);
  }
}

/**
 * 10k: whether a program is watched: the caller's word (the brain loop's programs), unless MC_STANDSTILL says otherwise
 * ("off": none, "on": every program, for the server tests of the exempt waits).
 */
export function standstillOn(asked: boolean | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  const word = (env.MC_STANDSTILL ?? "").trim().toLowerCase();
  if (word === "off") return false;
  if (word === "on") return true;
  return asked === true;
}

/** 10k: forgets the cuts noted for a bot (the tests). */
export function forgetStandstills(bot: Bot): void {
  pastCuts.delete(bot);
}
