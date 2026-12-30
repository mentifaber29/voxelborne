import type { LlmUsage } from "../brain/llm/types";
import { LONG_PROMPT_TOKENS } from "../stats/types";
import type { ModelPrice, PriceTier } from "./types";

/**
 * A model's price and what a call cost at it, for the settings (src/control/settings.ts) and the
 * providers file of llm4 (src/brain/llm/customProviders.ts) alike. Apart from both so the brain's
 * config reads a price without the control part's modules.
 */

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * `{ input, cachedInput, output, cacheWrite?, long? }` in dollars per million tokens; `fail` makes the caller's error.
 * llm5: `long` is the same four for a call whose prompt is over LONG_PROMPT_TOKENS.
 */
export function parseModelPrice(v: unknown, where: string, fail: (message: string) => Error): ModelPrice {
  const tier = (from: unknown, at: string): PriceTier => {
    if (!isRecord(from)) throw fail(`${at} must be { input, cachedInput, output } in dollars per million tokens`);
    const one = (key: "input" | "cachedInput" | "output" | "cacheWrite"): number => {
      const n = from[key];
      if (typeof n !== "number" || !Number.isFinite(n) || n < 0) throw fail(`${at}.${key} must be a number of dollars per million tokens, 0 or more, got ${JSON.stringify(n)}`);
      return n;
    };
    // llm1: the cache write price is optional; without it a written token costs as input.
    return { input: one("input"), cachedInput: one("cachedInput"), output: one("output"), ...(from.cacheWrite !== undefined && from.cacheWrite !== null ? { cacheWrite: one("cacheWrite") } : {}) };
  };
  const price: ModelPrice = tier(v, where);
  const long = (v as Record<string, unknown>).long;
  if (long !== undefined && long !== null) price.long = tier(long, `${where}.long`);
  return price;
}

/** What tokens cost in dollars at one set of prices. */
export function tierCost(tier: PriceTier, usage: Pick<LlmUsage, "inputTokens" | "cachedInputTokens" | "outputTokens" | "cacheWriteTokens">): number {
  const cached = Math.min(usage.cachedInputTokens, usage.inputTokens);
  // llm1: tokens written to the cache at their own price; without one they cost as input, as before.
  const written = Math.min(usage.cacheWriteTokens ?? 0, usage.inputTokens - cached);
  return ((usage.inputTokens - cached - written) * tier.input + cached * tier.cachedInput + written * (tier.cacheWrite ?? tier.input) + usage.outputTokens * tier.output) / 1_000_000;
}

/**
 * What one call cost in dollars at these prices, or null when the model has none. One call's usage only: the tokens of
 * several calls added up say nothing of how long each prompt was (tierCost reckons such a sum, a tier at a time).
 */
export function costOf(price: ModelPrice | null | undefined, usage: LlmUsage): number | null {
  // llm2: what the provider charged, when it says so (OpenRouter; a local server's 0).
  if (typeof usage.costDollars === "number" && Number.isFinite(usage.costDollars)) return usage.costDollars;
  if (!price) return null;
  // llm5 (docs/phases/llm5.md): a call whose prompt is over LONG_PROMPT_TOKENS at the model's prices for such a call, where
  // it has them. Before, every call was reckoned at the short prompt's prices, and a dollar limit counted too little.
  return tierCost(price.long && usage.inputTokens > LONG_PROMPT_TOKENS ? price.long : price, usage);
}
