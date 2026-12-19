// Waits that may not hold the bot forever (5m). In r1's vanilla run a program never started: Body
// waits for the reflexes to let go before each program, and a reflex reaction that did not end held
// that wait for over 7 minutes, the program's own time limit never in play (the bot stood in a door
// under water, no event at all). Every such wait now has a limit.

/** Waits for each in turn, all within `limitMs`; returns the names of those still pending at the limit (empty when all ended). */
export async function settleWithin(waits: Array<{ name: string; wait: () => Promise<unknown> | null | undefined }>, limitMs: number): Promise<string[]> {
  const until = Date.now() + limitMs;
  const late: string[] = [];
  for (const { name, wait } of waits) {
    for (;;) {
      const p = wait();
      if (!p) break;
      const left = until - Date.now();
      if (left <= 0) {
        late.push(name);
        break;
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      const ended = await Promise.race([
        p.then(
          () => true,
          () => true
        ),
        new Promise<boolean>((resolve) => {
          timer = setTimeout(() => resolve(false), left);
        })
      ]);
      clearTimeout(timer);
      if (!ended) {
        late.push(name);
        break;
      }
    }
  }
  return late;
}

/** What a reaction that did not end at its limit ends with. */
export const NOT_ENDED = "did not end at its time limit (an await in it ignored the abort): ended here";

/**
 * `work`, or once `signal` aborts and `graceMs` more pass without it ending, NOT_ENDED (5m): a
 * reflex's reaction that ignores its abort still ends at its limit plus the grace, so the reflexes,
 * and the program after them, are not held up for good.
 */
export async function endsAtLimit<T>(work: Promise<T>, signal: AbortSignal, graceMs: number): Promise<T | typeof NOT_ENDED> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<typeof NOT_ENDED>((resolve) => {
    const arm = (): void => {
      timer = setTimeout(() => resolve(NOT_ENDED), graceMs);
    };
    if (signal.aborted) arm();
    else signal.addEventListener("abort", arm, { once: true });
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}
