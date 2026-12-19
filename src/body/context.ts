import { AsyncLocalStorage } from "node:async_hooks";
import type { Bot } from "mineflayer";
import { ActionError } from "./errors";
import type { NewBodyEvent } from "./events";

/**
 * 9m: how a holder waits its turn when it may give up: on `signal`'s abort, or after `ms` (the wait only, not the task).
 * Without one the wait is the line's: until the holder before lets go, whatever else happens.
 */
export interface TurnWait {
  signal?: AbortSignal;
  ms?: number;
  /** For the error's words: what waited ("eating cooked_beef"). */
  what?: string;
  /**
   * old3b (handTake.ts, docs/phases/old3b.md): a reaction's own wait, with no `ms` of its own: once the holder before it has not
   * let go this long (it ignores the abort the reaction's start sent it), the hand is taken beside that hold (Mutex.run).
   */
  takeAfterMs?: number;
}

/**
 * 9m: the holds of a mutex the running code is inside of (its async chain: the task of a `run` and all it awaits). A
 * hold is done once its task ended (a timer the task left behind runs on in that chain, but holds nothing any more).
 */
const holds = new AsyncLocalStorage<ReadonlyArray<{ mutex: Mutex; done: boolean }>>();

/**
 * 9m: a wait for the hand from inside the hand's own hold (the same async chain) is given up after this. The mutex is not
 * re-entrant, so a hold that awaits such a wait waits for itself for good (z9g-s6: digDown's step made a pickaxe inside
 * its hold, the craft's hold waited 37 minutes, the run's every later meal, craft and chore with it); one that does not
 * await it (a timer it left running) gets the hand once the hold ends, as before, if that is within the time.
 */
export const NESTED_HOLD_WAIT_MS = 2000;

/**
 * old3b (handTake.ts, docs/phases/old3b.md): the wait a reaction's own asks for the hand get (its signal; with the take, its
 * takeAfterMs), for the async chain the reaction runs in (reflexes.ts react). A program's chain has none.
 */
const reactionWaits = new AsyncLocalStorage<TurnWait>();

/** old3b: runs `fn` with `wait` as the reaction's wait for every ask for the hand in its chain (none: as it was). */
export function withReactionWait<T>(wait: TurnWait | null, fn: () => T): T {
  return wait ? reactionWaits.run(wait, fn) : fn();
}

/**
 * old3b: the wait for an ask for the hand: the caller's, with the reaction's (its signal, and its take where the caller sets no
 * time of its own) while the reaction has not been stopped. An ask after its stop (a clean-up, an await left behind) waits as
 * before.
 */
function waitOf(given: TurnWait | undefined): TurnWait | undefined {
  const asked = reactionWaits.getStore();
  if (!asked || asked.signal?.aborted) return given;
  return { ...asked, ...given, takeAfterMs: given?.ms === undefined ? asked.takeAfterMs : undefined };
}

/** 9m: whether the running code is inside a hold of `mutex` that has not ended (holds). */
export function insideHold(mutex: Mutex): boolean {
  return holds.getStore()?.some((h) => h.mutex === mutex && !h.done) ?? false;
}

/** Runs one holder at a time, in arrival order. */
export class Mutex {
  private tail: Promise<void> = Promise.resolve();
  /** The holds under way (old3b: a taken one beside the hold that did not let go). */
  private holders = 0;
  /** old3b: the hold a reaction took the hand beside (it ignored its abort), until it lets go; null with none. */
  private jam: Promise<void> | null = null;
  /** old3b: the takers beside a jam, one at a time. */
  private takeTail: Promise<void> = Promise.resolve();
  /** old3b: how often a reaction took the hand beside a hold that did not let go (for the measures). */
  takes = 0;

  get locked(): boolean {
    return this.holders > 0;
  }

  /**
   * 9m (z9g-s6, 125.10 to 125.35 min: the low-health flight's rest waited for the hand to eat, its holder a program's dig
   * that never let go, and a zombie hit the standing bot from 10 to 0; the flight's abort could not end the wait): with
   * `wait`, the wait for the turn ends on the signal's abort ("aborted") or after its ms ("timeout"); the place in the
   * queue is passed on once the holder before lets go, so those after keep their order and their wait.
   * A wait from inside this mutex's own hold (insideHold) ends after NESTED_HOLD_WAIT_MS at most, with an error that says
   * so, not a wait for good.
   */
  async run<T>(task: () => Promise<T>, given?: TurnWait): Promise<T> {
    const nested = insideHold(this);
    const wait = waitOf(given);
    const previous = this.tail;
    let release!: () => void;
    this.tail = new Promise<void>((resolve) => {
      release = resolve;
    });
    // old3b (handTake.ts): a reaction's own wait may take the hand beside a hold that does not let go: at once while a hold
    // already taken beside has not let go, else after its takeAfterMs.
    const take = !nested && wait?.takeAfterMs !== undefined && wait.ms === undefined;
    let taken = false;
    if (take && this.jam) {
      if (wait!.signal?.aborted) {
        void previous.then(release);
        throw new ActionError("aborted", `${wait!.what ? `${wait!.what}: ` : ""}${abortMessage(wait!.signal)} while waiting for the hand`);
      }
      taken = true;
    } else if (nested || (wait && (wait.signal || wait.ms !== undefined || take))) {
      try {
        await waitTurn(previous, nested ? { ...wait, ms: Math.min(wait?.ms ?? NESTED_HOLD_WAIT_MS, NESTED_HOLD_WAIT_MS) } : take ? { ...wait!, ms: wait!.takeAfterMs } : wait!, nested);
      } catch (error) {
        if (!(take && error instanceof ActionError && error.code === "timeout")) {
          void previous.then(release);
          throw error;
        }
        taken = true;
        this.jamOn(previous);
      }
    } else await previous;
    if (!taken) return this.hold(task, release);
    // old3b: taken beside the hold that does not let go, the takers one at a time; this ask's place in the line passed on once
    // that hold has let go and this take is over (no holder after it in the line while it still holds).
    this.takes += 1;
    const before = this.takeTail;
    let done!: () => void;
    this.takeTail = new Promise<void>((resolve) => {
      done = resolve;
    });
    void Promise.all([previous, this.takeTail]).then(release);
    try {
      await before;
      return await this.hold(task);
    } finally {
      done();
    }
  }

  /** The task as a hold of this mutex (holds), `release` its turn's end. */
  private async hold<T>(task: () => Promise<T>, release?: () => void): Promise<T> {
    this.holders += 1;
    const hold = { mutex: this as Mutex, done: false };
    try {
      return await holds.run([...(holds.getStore() ?? []).filter((h) => !h.done), hold], task);
    } finally {
      hold.done = true;
      this.holders -= 1;
      release?.();
    }
  }

  /** old3b: `hold` (the line before a taken ask) as the jam until it lets go. */
  private jamOn(hold: Promise<void>): void {
    if (this.jam) return;
    this.jam = hold;
    void hold.then(() => {
      if (this.jam === hold) this.jam = null;
    });
  }
}

/**
 * 9m: `previous` (the holder before letting go), or an ActionError on the signal's abort or after `wait.ms` (`nested`: a
 * wait from inside its own hold, "failed" with words that say so).
 */
function waitTurn(previous: Promise<void>, wait: TurnWait, nested = false): Promise<void> {
  const { signal, ms } = wait;
  const what = wait.what ? `${wait.what}: ` : "";
  if (signal?.aborted) return Promise.reject(new ActionError("aborted", `${what}${abortMessage(signal)} while waiting for the hand`));
  return new Promise<void>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const done = (fn: () => void): void => {
      if (timer) clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      fn();
    };
    const onAbort = (): void => done(() => reject(new ActionError("aborted", `${what}${abortMessage(signal!)} while waiting for the hand`)));
    signal?.addEventListener("abort", onAbort, { once: true });
    const late = (): ActionError =>
      nested
        ? new ActionError("failed", `${what}asked for the hand from inside its own hold of it: given up after ${Math.round(ms! / 100) / 10} s (a hold that waits for itself waits for good)`)
        : new ActionError("timeout", `${what}the hand was busy for ${Math.round(ms! / 100) / 10} s (another action holds it)`);
    if (ms !== undefined) timer = setTimeout(() => done(() => reject(late())), ms);
    void previous.then(() => done(resolve));
  });
}

/** What every action needs: the bot, a way to be stopped, and exclusive use of the bot's hand. */
export interface ActionContext {
  bot: Bot;
  signal: AbortSignal;
  /**
   * Held while an action depends on the item in hand (digging, placing, attacking, eating).
   * The eat reflex takes it too, so it never swaps the pickaxe out in the middle of a dig.
   */
  hand: Mutex;
  /** Shared with the reflexes, so they do not start a second fight on top of a running one. */
  activity: { fighting: boolean; atDragonHead?: number; portalFight?: boolean; breathSprintUntil?: number };
  /** Where actions report what they did that others should know about, e.g. a placed chest. */
  report?: (event: NewBodyEvent) => void;
}

export function throwIfAborted(ctx: ActionContext): void {
  if (ctx.signal.aborted) {
    throw new ActionError("aborted", abortMessage(ctx.signal));
  }
}

function abortMessage(signal: AbortSignal): string {
  const reason = signal.reason;
  return typeof reason === "string" && reason ? `stopped: ${reason}` : "stopped";
}

/**
 * strike1 (docs/phases/strike1.md; tobycm1 run 25). guarded's argument is an operation that has already started (`bot.dig(...)`).
 * When the context was aborted before guarded ran, guarded threw at once and never called `cancel`, so the operation went on with
 * no one watching it. In run 25 the defend took the body over 106 ms into a program's mc.pillar(20), and the pillar's dig of the
 * block over the head began after the abort and went on through the whole defend: 5.5 s of stone with the sword in hand, dig1's
 * watch keeping the look on the ceiling, xh2's gate holding every hit at the zombie 0.6 off. There the stop that guarded asked was
 * lost (digStop.ts). This is the second way to the same dig, found in the round's drills: an abort that comes while `mine` awaits
 * the pickaxe's equip, so that `bot.dig` is called after it. Now an aborted context cancels the operation at once, as an abort a
 * moment later would. Knob guardedKnobs.cancelAtEntry (STRIKE1_ENTRY=off: thrown alone, the line).
 */
export const guardedKnobs = { cancelAtEntry: (process.env.STRIKE1_ENTRY ?? "on").trim().toLowerCase() !== "off" };

/**
 * Waits for `promise`, but gives up when the context is aborted or `timeoutMs` passes.
 * `cancel` must make the underlying operation stop (e.g. `bot.pathfinder.stop()`).
 */
export function guarded<T>(
  ctx: ActionContext,
  promise: Promise<T>,
  options: { timeoutMs?: number; cancel?: () => void; what: string }
): Promise<T> {
  // Caught before anything can throw (5r): an operation already started (bot.consume() in eat) with the
  // signal aborted meanwhile was left unhandled here, and mineflayer's next consume rejected it with
  // "Consuming cancelled", which crashed a run's process (the G run).
  promise.catch(() => undefined);
  // strike1: started for a context aborted already: stopped as it would be had the abort come a moment later.
  if (ctx.signal.aborted && guardedKnobs.cancelAtEntry) {
    try {
      options.cancel?.();
    } catch {
      // cancelling is best effort
    }
  }
  throwIfAborted(ctx);
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void): void => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      ctx.signal.removeEventListener("abort", onAbort);
      fn();
    };
    const cancel = (): void => {
      try {
        options.cancel?.();
      } catch {
        // cancelling is best effort
      }
    };
    const onAbort = (): void => {
      cancel();
      finish(() => reject(new ActionError("aborted", abortMessage(ctx.signal))));
    };
    const timer =
      options.timeoutMs === undefined
        ? null
        : setTimeout(() => {
            cancel();
            finish(() => reject(new ActionError("timeout", `${options.what} did not finish within ${Math.round(options.timeoutMs! / 1000)} s`)));
          }, options.timeoutMs);

    ctx.signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => finish(() => resolve(value)),
      (error) => finish(() => reject(error))
    );
    // The operation may reject later, after we already gave up on it.
    promise.catch(() => undefined);
  });
}

export function sleep(ctx: ActionContext, ms: number): Promise<void> {
  return guarded(ctx, new Promise<void>((resolve) => setTimeout(resolve, ms)), { what: "wait" });
}

/** Polls until `check` returns something truthy; returns null on timeout. */
export async function waitFor<T>(ctx: ActionContext, check: () => T | null | undefined | false, timeoutMs: number, intervalMs = 100): Promise<T | null> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = check();
    if (value) return value;
    if (Date.now() >= deadline) return null;
    await sleep(ctx, intervalMs);
  }
}
