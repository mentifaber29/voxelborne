import type { Vec3Like } from "../core/worldState";

/**
 * Stuck check, the model's part: the working model's calls that keep ending the same way with nothing changed (rounds
 * stuck1 and stuck2; the switch and the whole of it: src/core/stuck.ts).
 *
 * The case. Since lim1 an owner's task has no limit of turns or time, and the owner's word with it was that an agent
 * has to notice by itself when it is stuck. Their second word, a day later, was the caution this file is built on: an
 * agent that hangs for a while in hard work and then finds its way (a whole run to the dragon; obsidian that has to be
 * dug by hand) must not be cut, and what could be looked for instead is the bot doing exactly the same several times
 * in a row. So nothing here ends a task or a program. It only says what it saw.
 *
 * What counts, read off the traces at hand on 2026-12-09 (97 whole runs in the cloud, three of them to the dragon's
 * death, and the beach village's three agents). "The same action" alone is no sign: in the three runs that killed the
 * dragon the same program ran three times in a row seven times, each time cut by a reflex (a ghast's fireball, the
 * dragon's landing) and rightly run again, and `wait_build` is called over and over while a build goes on. And the
 * very same program is rare where an agent really hangs: it changes a number and fails the same way. The sign that
 * held is a **failure of the same kind, at the same place, with the same inventory**: of the last `window` calls,
 * `askAt` that ended in an error or at their time limit with the same error code from the same action (goTo
 * unreachable, bridge not_found, a timeout), the bot within `near` blocks of where it was and carrying exactly what it
 * carried. On those traces that is never the case in the three runs that reached the dragon's death, seven times in
 * the beach village's leader (the pit at the shore, turns 58 to 60; a walk that made no progress, turns 258 to 272),
 * and in ten of the other 94 runs, all of which died, gave up or ran out of time.
 *
 * What does not count, by design:
 *  - a call that was interrupted (a reflex, the standstill watch, an owner's line): it is not a round at all;
 *  - a call that ended well, whatever it was: waiting (`mc.wait`, `wait_build`, `wait_agents`) and looking are no
 *    failure, however often they come;
 *  - a failure after which something is different: another place, one item more or less.
 *
 * At `askAt` such calls a second look is asked for (stuckAdvice.ts): at most once per `window` calls for a kind of
 * failure, and after one that said "go on" not for two windows.
 *
 * stuck2 (docs/phases/stuck2.md): stuck1 had a stage before it, a paragraph of code's own at the end of the third such
 * call's result ("Noticed by code: ... The same call again will most likely end the same ..."), and asked for the
 * second look at the fifth. Asked of the real model at five places of whole runs, with and without that paragraph, the
 * paragraph changed nothing for the better: without it the model took another way in 14 of 14 answers, with it in 10
 * of 14 (one the very same call again, two a look round, one a give-up). The second look, asked at the third failure
 * at five of six places, named another way that fitted the place in 12 of 12 answers. So the paragraph is gone and the
 * second look is asked where it stood.
 */
export const STUCK_RULES = {
  /** How many of the latest calls are looked at. */
  window: 8,
  /** So many failures of one kind among them, with nothing changed: the second look. */
  askAt: 3,
  /** The bot is "where it was" within this many blocks on every axis. */
  near: 6
};

/** What the check knows of the bot when a call has ended. */
export interface StuckState {
  /** The inventory as one text, the same for the same items (inventoryKey). */
  inventory: string;
  dimension: string;
  position: Vec3Like;
}

/** One call of the working model as the check sees it. */
export interface StuckRound {
  tool: string;
  /** What was called, short, for the second look: the program's code or the tool's arguments. */
  action: string;
  /** The kind of failure, the same for failures that count as the same; null for a call that did not fail. */
  kind: string | null;
  /** The failure in the result's own words (its error line), or what the call came to. */
  words: string;
  state: StuckState;
}

export interface StuckFinding {
  kind: string;
  /** How many of the last `of` calls failed this way with nothing changed. */
  count: number;
  of: number;
  /** Those calls, oldest first. */
  same: StuckRound[];
  /** All the calls looked at, oldest first. */
  rounds: StuckRound[];
}

const NUMBER = /-?\d+(\.\d+)?/g;

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/** The inventory as a text that is the same for the same items, whatever their order. */
export function inventoryKey(inventory: Record<string, number>): string {
  return Object.entries(inventory)
    .filter(([, count]) => count > 0)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, count]) => `${name} ${count}`)
    .join(", ");
}

/**
 * What a call's result says of a failure: "skip" for a call that is no round (interrupted from outside), null for one
 * that did not fail, else the kind and the result's own words. Read from the text the model reads, so that a trace
 * can be read the same way afterwards (stuckReplay.ts).
 *
 * A program: its status line and its error line, "error: <code>[ at line n]: <message>". The kind is the status, the
 * code and the message's first word, which is the action that failed where an action did ("goTo", "bridge"): the same
 * walk to another target is the same kind, a walk with no path and a walk that made no progress are not. Any other
 * tool: a result that begins with "error", its first line with the numbers taken out.
 */
export function failureOf(tool: string, output: string): { kind: string; words: string } | "skip" | null {
  const first = output.split("\n", 1)[0] ?? "";
  if (tool === "run_program") {
    const status = /^status: (\w+)/.exec(first)?.[1];
    if (status === "interrupted") return "skip";
    if (status === "error" || status === "timeout") {
      const line = /^error: (.*)$/m.exec(output)?.[1] ?? status;
      const parsed = /^(\w+)(?: at line \d+)?: (.*)$/.exec(line);
      const code = parsed?.[1] ?? status;
      const word = /^[A-Za-z_]+/.exec(parsed?.[2] ?? "")?.[0] ?? "";
      return { kind: `program ${status} ${code} ${word}`.trim(), words: clip(line, 200) };
    }
    if (status) return null;
  }
  if (!/^error\b/.test(first)) return null;
  return { kind: `${tool} ${clip(first.replace(NUMBER, "#"), 100)}`, words: clip(first, 200) };
}

/** The call in short, for the second look: a program's code on one line, a tool's arguments without its chat line. */
export function actionOf(tool: string, args: unknown, max = 400): string {
  if (tool === "run_program" && typeof args === "object" && args !== null && typeof (args as { code?: unknown }).code === "string") {
    return clip((args as { code: string }).code.replace(/\s+/g, " ").trim(), max);
  }
  if (typeof args === "object" && args !== null && !Array.isArray(args)) {
    const { chat: _chat, ...rest } = args as Record<string, unknown>;
    return clip(`${tool} ${JSON.stringify(rest)}`, max);
  }
  return clip(`${tool} ${typeof args === "string" ? args : JSON.stringify(args ?? {})}`, max);
}

function unchanged(a: StuckState, b: StuckState, near: number): boolean {
  if (a.inventory !== b.inventory || a.dimension !== b.dimension) return false;
  return Math.abs(a.position.x - b.position.x) <= near && Math.abs(a.position.y - b.position.y) <= near && Math.abs(a.position.z - b.position.z) <= near;
}

interface Said {
  ask: number;
  quietUntil: number;
}

/** The watch of one task's calls. Pure: it is told each call that ended and says what it found. */
export class StuckWatch {
  private rounds: StuckRound[] = [];
  private count = 0;
  private readonly said = new Map<string, Said>();

  constructor(private readonly rules: typeof STUCK_RULES = STUCK_RULES) {}

  /** A call ended. A finding when its failure is at least the `askAt`th of its kind with nothing changed, once a window. */
  note(round: StuckRound): StuckFinding | null {
    const { window, askAt, near } = this.rules;
    this.count += 1;
    this.rounds.push(round);
    if (this.rounds.length > window) this.rounds.splice(0, this.rounds.length - window);
    if (round.kind === null) return null;
    const same = this.rounds.filter((r) => r.kind === round.kind && unchanged(r.state, round.state, near));
    if (same.length < askAt) return null;
    const said = this.said.get(round.kind) ?? { ask: -Infinity, quietUntil: -Infinity };
    this.said.set(round.kind, said);
    if (this.count < said.quietUntil || this.count - said.ask < window) return null;
    said.ask = this.count;
    return { kind: round.kind, count: same.length, of: this.rounds.length, same, rounds: [...this.rounds] };
  }

  /** The second look said "go on": nothing more about this kind for two windows. */
  quiet(kind: string): void {
    const said = this.said.get(kind);
    if (said) said.quietUntil = this.count + 2 * this.rules.window;
  }

  /** How many calls it was told. */
  get seen(): number {
    return this.count;
  }
}
