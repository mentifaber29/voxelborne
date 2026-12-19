// What a series' model calls cost (round en1): each series the measurements run (router.series.ts, the two tests of
// stepRouter.series.ts, talk/rt6.series.ts's ruling and the leader's turn, talk/rt7.series.ts, talk/addressee.series.ts)
// prints one line at the end of each test,
//   COST <series>/<test> calls=<n> fresh=<n> cacheRead=<n> cacheWrite=<n> output=<n> over100k=<n> usd=<x.xxxx>
// so that a round's measurements say what they cost. For the series only: no module of the agent imports this file.
//
// What a call's usage says (LlmUsage, src/brain/llm/types.ts): `inputTokens` is all the input of the request, the
// cache's included; `cachedInputTokens` the part read from the cache; `cacheWriteTokens` the part written to it (absent
// where the provider says no write); `outputTokens` the output, the thinking included. The Anthropic client fills it so
// (`usageOf` in src/brain/llm/anthropicClient.ts: input_tokens + cache_read_input_tokens + cache_creation_input_tokens),
// so the fresh input, billed at the input price, is inputTokens - cachedInputTokens - cacheWriteTokens: the API's own
// input_tokens. `calls` counts the answers: a call that failed or was cut gave no usage to count.
//
// The prices are claude-haiku-5-5's, in dollars a million tokens: fresh input 0.10, cache read 0.01, cache write 0.125,
// output 0.50 (thinking included); a request whose prompt (all its input) is over 100,000 tokens costs five times all
// four, and the line counts such requests (over100k). The four are DEFAULT_PRICES' for that model in
// src/control/settings.ts. src/control/price.ts holds no table: its costOf reckons one price for every request, so the
// ledger leaves the long prompt's price out (the loop compacts at 100K). Another model's calls are counted in tokens,
// and the line says usd=?.
import type { LlmClient, LlmRequest, LlmUsage } from "../llm/types";

/** claude-haiku-5-5, dollars a million tokens. */
export const HAIKU_PRICES = { fresh: 0.1, cacheRead: 0.01, cacheWrite: 0.125, output: 0.5 } as const;
/** A prompt of more input tokens than this costs LONG_PROMPT_FACTOR times every price. */
export const LONG_PROMPT_TOKENS = 100_000;
export const LONG_PROMPT_FACTOR = 5;

/** Whether a client's name (`<provider>:<model>`, a model of OpenRouter's `<maker>/<model>`) names claude-haiku-5-5, a dated id of it too. */
export function haikuPriced(name: string): boolean {
  const model = name.slice(name.lastIndexOf(":") + 1);
  return /(^|\/)claude-haiku-5-5(-\d{8})?$/.test(model);
}

export interface UsageSplit {
  fresh: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
}

/** A call's tokens by what each costs. */
export function splitUsage(usage: LlmUsage): UsageSplit {
  const cacheRead = Math.max(0, usage.cachedInputTokens);
  const cacheWrite = Math.max(0, usage.cacheWriteTokens ?? 0);
  return { fresh: Math.max(0, usage.inputTokens - cacheRead - cacheWrite), cacheRead, cacheWrite, output: Math.max(0, usage.outputTokens) };
}

export function longPrompt(usage: LlmUsage): boolean {
  return usage.inputTokens > LONG_PROMPT_TOKENS;
}

/** What one call of claude-haiku-5-5 cost, in dollars. */
export function haikuDollars(usage: LlmUsage): number {
  const s = splitUsage(usage);
  const dollars = (s.fresh * HAIKU_PRICES.fresh + s.cacheRead * HAIKU_PRICES.cacheRead + s.cacheWrite * HAIKU_PRICES.cacheWrite + s.output * HAIKU_PRICES.output) / 1_000_000;
  return longPrompt(usage) ? dollars * LONG_PROMPT_FACTOR : dollars;
}

/** The calls of one test: wrap its clients, then print `line()` at the test's end. */
export class SeriesCost {
  calls = 0;
  fresh = 0;
  cacheRead = 0;
  cacheWrite = 0;
  output = 0;
  over100k = 0;
  private dollars = 0;
  private unpriced = false;

  constructor(
    readonly series: string,
    readonly test: string
  ) {}

  /** One answered call of the model `model` (a client's name). */
  add(model: string, usage: LlmUsage): void {
    const s = splitUsage(usage);
    this.calls += 1;
    this.fresh += s.fresh;
    this.cacheRead += s.cacheRead;
    this.cacheWrite += s.cacheWrite;
    this.output += s.output;
    if (longPrompt(usage)) this.over100k += 1;
    if (haikuPriced(model)) this.dollars += haikuDollars(usage);
    else this.unpriced = true;
  }

  /** `llm` as it is, each answer's usage counted here. */
  wrap(llm: LlmClient): LlmClient {
    return {
      name: llm.name,
      complete: async (request: LlmRequest) => {
        const response = await llm.complete(request);
        this.add(llm.name, response.usage);
        return response;
      },
      ...(llm.limit ? { limit: () => llm.limit?.() ?? null } : {}),
      ...(llm.selfPriced ? { selfPriced: true } : {}),
      ...(llm.warms ? { warms: true } : {})
    };
  }

  /** The dollars so far, or null when a call of another model than claude-haiku-5-5 was counted. */
  get usd(): number | null {
    return this.unpriced ? null : this.dollars;
  }

  line(): string {
    const usd = this.usd;
    return `COST ${this.series}/${this.test} calls=${this.calls} fresh=${this.fresh} cacheRead=${this.cacheRead} cacheWrite=${this.cacheWrite} output=${this.output} over100k=${this.over100k} usd=${usd === null ? "?" : usd.toFixed(4)}`;
  }
}
