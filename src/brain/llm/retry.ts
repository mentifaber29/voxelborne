/**
 * Model requests that fail on the way, not by the model's or the API's decision: a network error,
 * a DNS failure, a timeout, a rate limit or a server error. They are tried again with a growing
 * wait for some minutes before the task ends (4m: on 16 Nov the network was down for a few minutes,
 * and five runs in a row ended "gave_up" after 62 s with no model call, one after 691 s; the SDK's
 * own few quick retries were used up within the first minute).
 */

/** True for a failure on the way: worth a retry. A refused request (a bad key, a bad request) is not.
 * z16a-s1 (2026-12-02, 144 min in, alive in the Nether): "OpenAI request failed: TypeError: terminated" (undici's body
 * stream cut by the network mid-answer) was not counted and ended the run; it, "other side closed" and UND_ERR_SOCKET are now.
 */
export function transientLlmError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  // A 429 for a used-up quota or billing does not pass in minutes (5f review): not retried.
  if (/insufficient_quota|exceeded your current quota|billing|quota exceeded/i.test(message)) return false;
  return /timed out|timeout|ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|ENETUNREACH|EHOSTUNREACH|socket hang up|fetch failed|getaddrinfo|network|connection error|terminated|other side closed|UND_ERR_SOCKET|request failed: (429|5\d\d)\b|server_error|overloaded/i.test(message);
}

/** The model stayed out of reach for the whole retry time. */
export class LlmUnavailableError extends Error {}

export interface RetryOptions {
  /** How long failures on the way are retried before giving up, from the first. Default 5 minutes. */
  maxMs: number;
  /** The first wait; each next one doubles, up to maxWaitMs. Defaults 5 s and 60 s. */
  firstWaitMs: number;
  maxWaitMs: number;
  /** Stops the waiting (the loop was stopped). */
  signal?: AbortSignal;
  /** Hears of every retry, for the trace. */
  onRetry?: (retry: { attempt: number; waitMs: number; elapsedMs: number; error: string }) => void;
  now?: () => number;
}

export const DEFAULT_RETRY: RetryOptions = { maxMs: 5 * 60_000, firstWaitMs: 5000, maxWaitMs: 60_000 };

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason ?? new Error("aborted"));
    const timer = setTimeout(done, ms);
    function done(): void {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }
    function onAbort(): void {
      clearTimeout(timer);
      reject(signal?.reason ?? new Error("aborted"));
    }
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Runs `request`, trying again after failures on the way (transientLlmError) until `maxMs` from the first have passed. */
export async function withRetry<T>(request: () => Promise<T>, options: Partial<RetryOptions> = {}): Promise<T> {
  const o = { ...DEFAULT_RETRY, ...options };
  const now = o.now ?? Date.now;
  let first: number | null = null;
  let wait = o.firstWaitMs;
  for (let attempt = 1; ; attempt++) {
    try {
      return await request();
    } catch (error) {
      if (o.signal?.aborted || !transientLlmError(error)) throw error;
      const message = error instanceof Error ? error.message : String(error);
      first ??= now();
      const elapsed = now() - first;
      if (elapsed + wait > o.maxMs) {
        throw new LlmUnavailableError(`the model could not be reached for ${Math.round(elapsed / 1000)} s (${attempt} tries): ${message}`);
      }
      o.onRetry?.({ attempt, waitMs: wait, elapsedMs: elapsed, error: message });
      await sleep(wait, o.signal);
      wait = Math.min(o.maxWaitMs, wait * 2);
    }
  }
}
