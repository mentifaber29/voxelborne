// Round llm5 (docs/phases/llm5.md): the count of a long prompt against real answers of the provider, with no Minecraft
// server. Five requests of the agent's own Anthropic client with the agent's system prompt and tools: one with no filler
// (to size the others), a conversation of about 20,000 tokens asked twice and one of about 125,000 asked twice (each
// second request is the first with one more turn and reads its start from the cache). For each call it prints the
// provider's usage as it came, the client's usage made of it, and three dollar figures that have to agree: what the
// budget's ledger grew by (what a spending limit counts), costOf at the list's prices, and a reckoning by hand from the
// provider's own token counts at the price set the prompt's length gives. Exits 1 when they differ, when a long prompt
// was not counted at the long prices or a short one was.
//
//   BRAIN_PROVIDER=anthropic BRAIN_MODEL=claude-haiku-5-5 npx tsx src/control/llm5.series.ts
//
// Costs about ten cents with claude-haiku-5-5 (one write of about 125,000 tokens at the long prices). It shows the count,
// not the bill: what the provider charged for a call is in no answer.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { loadBrainConfig } from "../brain/config";
import { AnthropicClient } from "../brain/llm/anthropicClient";
import type { ConversationItem, LlmUsage } from "../brain/llm/types";
import { SYSTEM_PROMPT } from "../brain/prompt";
import { TOOLS } from "../brain/tools";
import { LONG_PROMPT_TOKENS } from "../stats/types";
import { Budget, budgetedClient, costOf, modelName } from "./budget";
import { DEFAULT_PRICES } from "./settings";
import type { PriceTier } from "./types";

/** The provider's own counts of one answer, as its usage has them. */
interface Counts {
  input_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  output_tokens: number;
}

const ASK = "This is a check of how tokens are counted, not a task. Call no tool. Answer with the one word: ready.";
const SHORT_LINES = 1000;
const LONG_AIM = 125_000;

/** `lines` lines of text that say nothing, each different. */
function filler(lines: number): string {
  const out: string[] = [];
  for (let i = 1; i <= lines; i++) out.push(`Note ${i}: cart ${(i * 7) % 97} left yard ${(i * 13) % 31} at step ${i} with ${(i * 5) % 64} stones.`);
  return out.join("\n");
}

function byHand(tier: PriceTier, c: Counts): number {
  const read = c.cache_read_input_tokens ?? 0;
  const written = c.cache_creation_input_tokens ?? 0;
  return (c.input_tokens * tier.input + read * tier.cachedInput + written * (tier.cacheWrite ?? tier.input) + c.output_tokens * tier.output) / 1_000_000;
}

async function main(): Promise<void> {
  const config = loadBrainConfig();
  if (config.provider !== "anthropic") throw new Error("this series asks Anthropic's API: set BRAIN_PROVIDER=anthropic and BRAIN_MODEL");
  const price = DEFAULT_PRICES[config.model];
  if (!price?.long) throw new Error(`the list has no prices for a long prompt of ${config.model}: nothing to measure`);
  const sdk = new Anthropic({ apiKey: config.apiKey });
  const raw: Counts[] = [];
  const client = new AnthropicClient({
    apiKey: config.apiKey,
    model: config.model,
    // The SDK's call as the client makes it, with the provider's usage kept as it came.
    create: async (body, options) => {
      const message = await sdk.messages.stream(body, options).finalMessage();
      raw.push(message.usage as unknown as Counts);
      return message;
    }
  });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "llm5-series-"));
  const budget = new Budget({ root });
  const llm = budgetedClient(client, budget);
  console.log(`${llm.name}: ${JSON.stringify(price)}; a prompt is long over ${LONG_PROMPT_TOKENS} tokens`);

  let wrong = 0;
  let before = 0;
  const call = async (label: string, items: ConversationItem[], expectLong: boolean | null): Promise<{ usage: LlmUsage; items: ConversationItem[] }> => {
    const response = await llm.complete({ system: SYSTEM_PROMPT, tools: TOOLS, items });
    const counts = raw[raw.length - 1]!;
    const prompt = counts.input_tokens + (counts.cache_read_input_tokens ?? 0) + (counts.cache_creation_input_tokens ?? 0);
    const long = prompt > LONG_PROMPT_TOKENS;
    const hand = byHand(long ? price.long! : price, counts);
    const counted = costOf(price, response.usage) ?? Number.NaN;
    const ledger = budget.view().process.dollars - before;
    before = budget.view().process.dollars;
    const agree = Math.abs(counted - hand) < 1e-9 && Math.abs(ledger - hand) < 1e-9 && response.usage.inputTokens === prompt;
    const asExpected = expectLong === null || expectLong === long;
    if (!agree || !asExpected) wrong += 1;
    console.log(`${label}: the provider's usage ${JSON.stringify(counts)}`);
    console.log(
      `${label}: prompt ${prompt} tokens (${long ? "long" : "short"}), the client's usage ${JSON.stringify(response.usage)}; by hand $${hand.toFixed(6)}, costOf $${counted.toFixed(6)}, the ledger $${ledger.toFixed(6)}` +
        `${long ? `; at the short prompt's prices $${byHand(price, counts).toFixed(6)}` : ""}${agree ? "" : "  <-- THEY DIFFER"}${asExpected ? "" : `  <-- EXPECTED ${expectLong ? "long" : "short"}`}`
    );
    return { usage: response.usage, items: response.items };
  };
  const twice = async (label: string, lines: number, expectLong: boolean | null): Promise<number> => {
    const items: ConversationItem[] = [{ type: "user", text: `${lines > 0 ? `${filler(lines)}\n\n` : ""}${ASK}` }];
    const first = await call(`${label} 1`, items, expectLong);
    if (lines === 0) return first.usage.inputTokens;
    items.push(...first.items);
    for (const item of first.items) if (item.type === "tool_call") items.push({ type: "tool_result", callId: item.callId, output: "No game here." });
    items.push({ type: "user", text: "Once more, the one word." });
    await call(`${label} 2`, items, expectLong);
    return first.usage.inputTokens;
  };

  const base = await twice("base", 0, false);
  const short = await twice("short", SHORT_LINES, false);
  const perLine = (short - base) / SHORT_LINES;
  const lines = Math.ceil((LONG_AIM - base) / perLine);
  console.log(`a filler line is ${perLine.toFixed(1)} tokens: ${lines} lines for a prompt of about ${LONG_AIM}`);
  await twice("long", lines, true);

  const view = budget.view();
  console.log(`the ledger in all: $${view.process.dollars.toFixed(6)} for ${modelName(llm.name)}, ${raw.length} calls`);
  fs.rmSync(root, { recursive: true, force: true });
  if (wrong > 0) {
    console.log(`${wrong} call(s) not as expected`);
    process.exitCode = 1;
  } else {
    console.log("every call's count agrees with the reckoning by hand, the long prompts at the long prices");
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
