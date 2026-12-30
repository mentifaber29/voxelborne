// The mc calls a program has in flight, by name (6f): what the program is doing right now, for a
// watcher that may cut into a walk but not into a cast, a cage or a craft (chickens.ts). Only a
// program's calls are counted (the api object of runProgram and Body.api); the reflexes' own
// actions are not, they call the body's functions directly.
import type { Bot } from "mineflayer";

const inFlight = new WeakMap<Bot, Map<string, number>>();
/** The code of the program running now (Body.runProgram), for what it is about. */
const running = new WeakMap<Bot, string>();

/** iron1: when the program running now meets its time limit (epoch ms), for a call that fits a step of its own into it. */
const endsAt = new WeakMap<Bot, number>();

/** Notes the program that starts (its code; iron1: `ends`, when its time limit comes) or ends (null). */
export function noteProgram(bot: Bot, code: string | null, ends?: number): void {
  if (code === null) running.delete(bot);
  else running.set(bot, code);
  if (code === null || ends === undefined) endsAt.delete(bot);
  else endsAt.set(bot, ends);
}

/** The code of the program running now, or null. */
export function programCode(bot: Bot): string | null {
  return running.get(bot) ?? null;
}

/** iron1: the ms left of the running program's time limit, or null (no program, or none noted). */
export function programTimeLeft(bot: Bot): number | null {
  const ends = endsAt.get(bot);
  return ends === undefined ? null : Math.max(0, ends - Date.now());
}

/**
 * mode2: asked before each of a program's mc calls begins, by name and with what it was called with (sneakWalk.ts: the
 * crouch a sneaking walk leaves the body in ends at a call that needs it upright). None set, which is every task without
 * that walk: nothing is asked.
 */
const gates = new WeakMap<Bot, (name: string, args: readonly unknown[]) => void>();

export function setCallGate(bot: Bot, gate: ((name: string, args: readonly unknown[]) => void) | null): void {
  if (gate) gates.set(bot, gate);
  else gates.delete(bot);
}

function countsOf(bot: Bot): Map<string, number> {
  let counts = inFlight.get(bot);
  if (!counts) inFlight.set(bot, (counts = new Map()));
  return counts;
}

/**
 * For the trace's overlay records (src/overlay/recorder.ts): an mc call's start and end, as a bot
 * event. Nothing in the body listens; a listener's trouble is not the program's.
 */
function tell(bot: Bot, name: string, phase: "start" | "end"): void {
  try {
    (bot as unknown as { emit?: (event: string, data: unknown) => boolean }).emit?.("mc_call", { name, phase });
  } catch {
    // the trace's trouble only
  }
}

/** The names of the mc calls in flight now (each once), e.g. ["goTo"] or ["castPortal"]. */
export function callsInFlight(bot: Bot): string[] {
  return [...countsOf(bot)].filter(([, n]) => n > 0).map(([name]) => name);
}

/**
 * One turn of the event loop (6t): the timers and the socket's packets get their go. A promise that is
 * already settled resumes its awaiting program in the same turn (a microtask), so a program's loop of calls
 * that each fail at once without a real wait (an `unreachable` that the planning finds without walking)
 * never lets the loop go: cv1's before-arm (6q) held it 16.3 s in 30 such calls of mc.mine, about 540 ms
 * each, and the server dropped the bot ("Timed out", the keep-alive unanswered).
 */
export function loopTurn(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

/**
 * The api with each of its functions counted while the promise it returns is pending; what returns
 * at once (observe, inventory, findBlocks) is not counted. 6t: each call that returns a promise gives
 * the event loop a turn before the program goes on (loopTurn), so that a loop of calls holds it no
 * longer than one call does.
 */
export function trackCalls<T extends object>(bot: Bot, api: T): T {
  const counts = countsOf(bot);
  const out: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(api)) {
    if (typeof value !== "function") {
      out[name] = value;
      continue;
    }
    out[name] = (...args: unknown[]): unknown => {
      gates.get(bot)?.(name, args);
      const result = (value as (...a: unknown[]) => unknown)(...args);
      if (!result || typeof (result as Promise<unknown>).then !== "function") return result;
      counts.set(name, (counts.get(name) ?? 0) + 1);
      tell(bot, name, "start");
      const done = (): void => {
        const n = (counts.get(name) ?? 1) - 1;
        if (n > 0) counts.set(name, n);
        else counts.delete(name);
        tell(bot, name, "end");
      };
      return (result as Promise<unknown>).then(
        async (v) => {
          done();
          await loopTurn();
          return v;
        },
        async (error: unknown) => {
          done();
          // 10k: the failure's words for the standstill watch's wake-up (standstill.ts); nothing else listens.
          try {
            const message = error instanceof Error ? error.message : String(error);
            (bot as unknown as { emit?: (event: string, data: unknown) => boolean }).emit?.("mc_call_error", { name, message });
          } catch {
            // the watch's trouble only
          }
          await loopTurn();
          throw error;
        }
      );
    };
  }
  return out as T;
}
