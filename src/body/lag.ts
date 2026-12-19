// The bot's event loop held up (phase 4o): while it is, there is no physics and no reflex, and a
// hold of 30 s loses the connection (a far ocean r3 run drowned so). The body's searches that grow
// with open space say what they are while they run (`working`); a watcher measures the loop's lag
// and, for any over the threshold, says what was running then; and the worst lag of every minute.

let current: { label: string; since: number } | null = null;
let lastEnded: { label: string; since: number; ended: number } | null = null;

/** Runs a synchronous piece of work under a label, for the lag watcher. */
export function working<T>(label: string, fn: () => T): T {
  const outer = current;
  current = { label, since: Date.now() };
  try {
    return fn();
  } finally {
    lastEnded = { label: current.label, since: current.since, ended: Date.now() };
    current = outer;
  }
}

/** Marks the start of a synchronous slice of work (an async search between its awaits); call the end before awaiting. */
export function workStart(label: string): () => void {
  const outer = current;
  const mine = { label, since: Date.now() };
  current = mine;
  return () => {
    lastEnded = { label: mine.label, since: mine.since, ended: Date.now() };
    current = outer;
  };
}

/**
 * What ran during the gap from `from` to now: the work still on, or the last that ended in it. 6t: a work
 * that ended in the gap but took little of it is named as the last labelled, not as the cause: cv1's 16.3 s
 * hold (6q) read "the swim's plan (0 ms)", and the hold was 30 block searches and quick fails in a program's
 * loop, none of them labelled.
 */
export function runningSince(from: number, now = Date.now()): string | null {
  if (current) return `${current.label} (for ${now - current.since} ms)`;
  if (lastEnded && lastEnded.ended >= from) {
    const took = lastEnded.ended - lastEnded.since;
    const gap = now - from;
    return took * 4 >= gap ? `${lastEnded.label} (${took} ms)` : `unlabelled work (the last labelled in it: ${lastEnded.label}, ${took} ms)`;
  }
  return null;
}

/** For the tests: the labels forgotten. */
export function forgetWork(): void {
  current = null;
  lastEnded = null;
}

export interface LoopLag {
  /** The longest the loop was held, in ms. */
  ms: number;
  /** What was running then, when known. */
  during: string | null;
}

/**
 * Watches the loop's lag: `onLag` for every hold over `thresholdMs`, `onMinute` with the worst of
 * each minute. Returns the stop.
 */
export function watchLoopLag(onLag: (lag: LoopLag) => void, onMinute: (worst: LoopLag) => void, thresholdMs = 200, tickMs = 50): () => void {
  let expected = Date.now() + tickMs;
  let worst: LoopLag = { ms: 0, during: null };
  let minuteEnds = Date.now() + 60000;
  const timer = setInterval(() => {
    const now = Date.now();
    const lag = now - expected;
    expected = now + tickMs;
    if (lag > thresholdMs) {
      const l = { ms: lag, during: runningSince(now - lag - tickMs) };
      onLag(l);
      if (lag > worst.ms) worst = l;
    } else if (lag > worst.ms) worst = { ms: lag, during: null };
    if (now >= minuteEnds) {
      onMinute(worst);
      worst = { ms: 0, during: null };
      minuteEnds = now + 60000;
    }
  }, tickMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
