import type { LlmRequest } from "./llm/types";

/**
 * warm1: keeps the provider's cache of a task's conversation alive while the task waits for a tool.
 *
 * Anthropic keeps a cached start 5 minutes from its last use (src/brain/llm/anthropicClient.ts). A
 * program may run 10 minutes, and a wait longer: the request after such a gap reads nothing and writes
 * the whole conversation again, 1.25x its input price. In the 24 whole runs of tobyclara1 (gpt-6-luna,
 * whose cache holds 30 minutes) 3% of the calls came after more than 5 minutes, on average 0.44 M tokens
 * a run that Anthropic's cache would have written anew: about $4.30 a run with Claude Fable 5.2, $2.10
 * with Opus 5.5, $1.05 with Sonnet 5.5.
 *
 * So a request of the task's conversation is sent once more as `warmOnly` shortly before its entry
 * would go: the API reads it, renews its 5 minutes and answers nothing (a cache read alone, about a
 * cent for 55 K tokens with Fable). The same request, byte for byte: it reads what the last one wrote
 * and writes nothing. Counted from that request's start, when its start was read, not from its answer
 * (a long answer of Fable takes a minute). After a keep-alive the next counts from the keep-alive's
 * start. A request of the task ends the row; `most` in a row, and the cache is left to go (a long
 * wait: the task's sub-agents, a build).
 *
 * Only a client that `warms` (Anthropic's own API) is asked; with any other nothing changes. The
 * owner's word (2026-12-12): build it before the comparison of Anthropic's models in the cloud.
 */
export const cacheWarmKnobs = {
  /** Off: no request is kept warm, as before warm1. */
  on: true,
  /** After the start of the last request: under Anthropic's 5 minutes, with room for the way there. */
  afterMs: 270_000,
  /** Keep-alives in a row with no request of the task between them. */
  most: 3
};

/** The clock and timers, so that a test can drive them. */
export interface WarmClock {
  now(): number;
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const REAL_CLOCK: WarmClock = {
  now: () => Date.now(),
  set: (run, ms) => {
    const handle = setTimeout(run, ms);
    // A process whose work is done is not held open for a keep-alive.
    handle.unref?.();
    return handle;
  },
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>)
};

/** Sends one keep-alive of a request. It says itself what came of it; a failure must not throw. */
export type SendWarm = (request: LlmRequest, n: number) => Promise<void>;

export class CacheWarmer {
  private handle: unknown = null;
  /** Grows with every request and every stop: a keep-alive of an older row does nothing more. */
  private row = 0;

  constructor(
    private readonly send: SendWarm,
    private readonly clock: WarmClock = REAL_CLOCK
  ) {}

  /** A request of the task that started at `startedAt` was answered: from now on its start is kept warm. */
  asked(request: LlmRequest, startedAt: number): void {
    this.quiet();
    this.schedule(request, startedAt, 1, this.row);
  }

  /** No keep-alive from now on: a request of the task goes out, or the task ends. */
  quiet(): void {
    this.row += 1;
    if (this.handle !== null) this.clock.clear(this.handle);
    this.handle = null;
  }

  /** Whether a keep-alive waits for its time (tests). */
  get waiting(): boolean {
    return this.handle !== null;
  }

  private schedule(request: LlmRequest, readAt: number, n: number, row: number): void {
    if (n > cacheWarmKnobs.most) return;
    const due = Math.max(0, readAt + cacheWarmKnobs.afterMs - this.clock.now());
    this.handle = this.clock.set(() => {
      this.handle = null;
      if (row !== this.row) return;
      const startedAt = this.clock.now();
      void this.send(request, n)
        .catch(() => undefined)
        .then(() => {
          if (row === this.row) this.schedule(request, startedAt, n + 1, row);
        });
    }, due);
  }
}
