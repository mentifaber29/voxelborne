// llm1: a live check of a provider's prompt cache, without a Minecraft server. Two requests with the
// agent's real system prompt and tools, the second the first plus one turn: the second must read
// its start from the cache. Prints each call's usage and dollars at the default prices.
//
//   BRAIN_PROVIDER=anthropic BRAIN_MODEL=claude-haiku-5-5 npx tsx src/brain/llm/cacheCheck.ts
//   env -u OPENAI_API_KEY npx tsx src/brain/llm/cacheCheck.ts
//   BRAIN_PROVIDER=<an entry of llm-providers.json> npx tsx src/brain/llm/cacheCheck.ts
//
// Costs a few cents at most (about 2 x 12K input tokens). Exits 1 when the second call read nothing
// from the cache.
import { randomUUID } from "node:crypto";
import { loadBrainConfig } from "../config";
import { SYSTEM_PROMPT } from "../prompt";
import { TOOLS } from "../tools";
import { costOf, modelName } from "../../control/budget";
import { DEFAULT_PRICES } from "../../control/settings";
import { brainClient } from "./clients";
import { isLocal } from "./customProviders";
import type { ConversationItem, LlmUsage } from "./types";

async function main(): Promise<void> {
  const config = loadBrainConfig();
  const llm = brainClient(config);
  const cacheKey = `mc-cache-check-${randomUUID()}`;
  // One tool round as the loop makes them: a call, its result, the next request.
  const items: ConversationItem[] = [{ type: "user", text: "This is a connection check, not a task. Call observe once; after its result answer with the one word: ready." }];
  const show = (n: number, usage: LlmUsage, ms: number): void => {
    const dollars = costOf(DEFAULT_PRICES[modelName(llm.name)], usage);
    console.log(`call ${n}: ${ms} ms, input ${usage.inputTokens} (cached ${usage.cachedInputTokens}, written ${usage.cacheWriteTokens ?? 0}), output ${usage.outputTokens}, ${dollars === null ? "no price" : `$${dollars.toFixed(5)}`}`);
  };
  console.log(`${llm.name}${config.custom ? ` (${config.custom.format} at ${config.custom.baseUrl ?? "the vendor's address"})` : ""}, effort ${config.reasoningEffort ?? "model default"}`);
  let started = Date.now();
  const first = await llm.complete({ system: SYSTEM_PROMPT, tools: TOOLS, items, cacheKey });
  show(1, first.usage, Date.now() - started);
  items.push(...first.items);
  const calls = first.items.filter((item) => item.type === "tool_call");
  console.log(`call 1 called: ${calls.map((call) => call.name).join(", ") || "no tool"}`);
  if (calls.length === 0) items.push({ type: "user", text: "Once more, the one word." });
  for (const call of calls) items.push({ type: "tool_result", callId: call.callId, output: "A connection check: no game here." });
  started = Date.now();
  const second = await llm.complete({ system: SYSTEM_PROMPT, tools: TOOLS, items, cacheKey });
  show(2, second.usage, Date.now() - started);
  const answer = second.items.flatMap((item) => (item.type === "assistant_text" ? [item.text] : [])).join(" ").trim();
  const again = second.items.flatMap((item) => (item.type === "tool_call" ? [item.name] : []));
  console.log(`answer: ${answer || "(no text)"}${again.length > 0 ? `; called ${again.join(", ")}` : ""}`);
  if (second.usage.cachedInputTokens === 0 && (config.provider === "compatible" || isLocal(config.custom?.baseUrl ?? ""))) {
    // llm2: Ollama, LM Studio and llama.cpp reuse the start of a request themselves and count none of it.
    console.log("the server reports no cached tokens (a local server reuses the request's start on its own: compare the two calls' times)");
  } else if (second.usage.cachedInputTokens === 0) {
    console.log("the second call read nothing from the cache");
    process.exitCode = 1;
  } else {
    console.log(`the second call read ${Math.round((100 * second.usage.cachedInputTokens) / second.usage.inputTokens)}% of its input from the cache`);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
