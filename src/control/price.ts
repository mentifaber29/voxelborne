import type { LlmUsage } from "../brain/llm/types";
import type { ModelPrice } from "./types";

/**
 * A model's price and what a call cost at it, for the settings (src/control/settings.ts) and the
 * providers file of llm4 (src/brain/llm/customProviders.ts) alike. Apart from both so the brain's
 * config reads a price without the control part's modules.
 */

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** `{ input, cachedInput, output, cacheWrite? }` in dollars per million tokens; `fail` makes the caller's error. */
export function parseModelPrice(v: unknown, where: string, fail: (message: string) => Error): ModelPrice {
  if (!isRecord(v)) throw fail(`${where} must be { input, cachedInput, output } in dollars per million tokens`);
  const one = (key: "input" | "cachedInput" | "output" | "cacheWrite"): number => {
    const n = v[key];
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0) throw fail(`${where}.${key} must be a number of dollars per million tokens, 0 or more, got ${JSON.stringify(n)}`);
    return n;
  };
  // llm1: the cache write price is optional; without it a written token costs as input.
  return { input: one("input"), cachedInput: one("cachedInput"), output: one("output"), ...(v.cacheWrite !== undefined && v.cacheWrite !== null ? { cacheWrite: one("cacheWrite") } : {}) };
}

/** What one call cost in dollars at these prices, or null when the model has none. */
export function costOf(price: ModelPrice | null | undefined, usage: LlmUsage): number | null {
  // llm2: what the provider charged, when it says so (OpenRouter; a local server's 0).
  if (typeof usage.costDollars === "number" && Number.isFinite(usage.costDollars)) return usage.costDollars;
  if (!price) return null;
  const cached = Math.min(usage.cachedInputTokens, usage.inputTokens);
  // llm1: tokens written to the cache at their own price; without one they cost as input, as before.
  const written = Math.min(usage.cacheWriteTokens ?? 0, usage.inputTokens - cached);
  return ((usage.inputTokens - cached - written) * price.input + cached * price.cachedInput + written * (price.cacheWrite ?? price.input) + usage.outputTokens * price.output) / 1_000_000;
}
