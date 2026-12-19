import type { PlanTokens, Tokens } from "./types";

export function formatTokens(count: number | undefined): string {
  const value = Number(count) || 0;
  if (value >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
  if (value >= 1e3) return `${(value / 1e3).toFixed(1)}k`;
  return String(value);
}

/* "minecraft:cobblestone" is a namespace and a block, and only one of them is
   news in a two-column fact list. */
export function shortBlock(name: string | undefined): string {
  return String(name || "").replace(/^minecraft:/, "");
}

/* Absent on plans made before the split was recorded, and on a settlement that
   has not generated anything yet. Both must read as "nothing to say" rather
   than as a 0% hit rate, which would look like a broken cache. */
export function promptCacheFacts(tokens: PlanTokens | undefined): [string, string] | null {
  const prompt = Number(tokens?.promptTokens) || 0;
  if (!prompt || !tokens || !("cacheRead" in tokens)) return null;
  const rate = Number(tokens.cacheHitRate) || 0;
  return [
    "prompt cache",
    `${(rate * 100).toFixed(0)}% of ${formatTokens(prompt)} ` +
      `(read ${formatTokens(tokens.cacheRead)}, wrote ${formatTokens(tokens.cacheWrite)})`,
  ];
}

export function buildCacheSuffix(tokens: Tokens | undefined): string {
  const prompt = Number(tokens?.promptTokens) || 0;
  const read = Number(tokens?.cacheRead) || 0;
  if (!prompt || !read) return "";
  return ` · ${((read / prompt) * 100).toFixed(0)}% cached`;
}
