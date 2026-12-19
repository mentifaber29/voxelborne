import { costOf } from "../../control/price";
import type { ModelPrice } from "../../control/types";
import type { BrainConfig, LlmProvider } from "../config";
import { AnthropicClient } from "./anthropicClient";
import { ChatClient, OPENROUTER_BASE_URL } from "./chatClient";
import { type CustomProvider, isLocal } from "./customProviders";
import { GeminiClient } from "./geminiClient";
import { OpenAiClient, type ReasoningEffort } from "./openaiClient";
import type { LlmClient, LlmRequest, LlmResponse } from "./types";

/**
 * llm1: the model client of BRAIN_PROVIDER, for the working model or the planning step's. With
 * openai it is the very client of before, made with the very options of before, so its requests
 * are unchanged (src/brain/llm/openaiRequests.test.ts pins them). llm2: openrouter and compatible
 * through Chat Completions (src/brain/llm/chatClient.ts). llm4: an entry of the providers file.
 */
export function llmClient(config: Pick<BrainConfig, "provider" | "custom" | "apiKey" | "baseUrl">, model: string, reasoningEffort?: ReasoningEffort): LlmClient {
  if (config.custom) return customClient(config.custom, config.apiKey, model, reasoningEffort);
  const effort = reasoningEffort ? { reasoningEffort } : {};
  const provider = config.provider as LlmProvider;
  switch (provider) {
    case "openai":
      return new OpenAiClient({ apiKey: config.apiKey, model, ...effort });
    case "anthropic":
      return new AnthropicClient({ apiKey: config.apiKey, model, ...effort });
    case "gemini":
      return new GeminiClient({ apiKey: config.apiKey, model, ...effort });
    case "openrouter":
      return new ChatClient({ provider: "openrouter", baseURL: OPENROUTER_BASE_URL, apiKey: config.apiKey, model, ...effort });
    case "compatible":
      return new ChatClient({ provider: "compatible", baseURL: config.baseUrl ?? "", apiKey: config.apiKey, model, ...effort });
    default:
      throw new Error(`no client for BRAIN_PROVIDER=${String(provider)}`);
  }
}

/** The working model's client: BRAIN_MODEL at BRAIN_REASONING_EFFORT. */
export function brainClient(config: BrainConfig): LlmClient {
  return llmClient(config, config.model, config.reasoningEffort);
}

/**
 * llm4: the client of an entry of llm-providers.json: its format's client of llm1 to llm3 at the
 * entry's address, named `<entry>:<model>` in traces and the ledger, its calls priced at the entry's
 * price for the model. Without one a server on this machine costs nothing, and one elsewhere is
 * priced by the settings as any model.
 */
export function customClient(entry: CustomProvider, apiKey: string, model: string, reasoningEffort?: ReasoningEffort): LlmClient {
  const effort = reasoningEffort ? { reasoningEffort } : {};
  const at = entry.baseUrl ? { baseURL: entry.baseUrl } : {};
  let inner: LlmClient;
  switch (entry.format) {
    case "chat":
      inner = new ChatClient({ provider: "compatible", baseURL: entry.baseUrl ?? "", apiKey, model, ...effort });
      break;
    case "responses":
      inner = new OpenAiClient({ apiKey, model, ...at, ...effort });
      break;
    case "anthropic":
      inner = new AnthropicClient({ apiKey, model, ...at, ...effort });
      break;
    case "gemini":
      inner = new GeminiClient({ apiKey, model, ...at, ...effort });
      break;
  }
  return pricedClient(`${entry.name}:${model}`, inner, entry.prices[model] ?? null, entry.baseUrl !== undefined && isLocal(entry.baseUrl));
}

/** `inner` under another name, each answer's usage with what it cost at `price` (or nothing, on this machine). */
export function pricedClient(name: string, inner: LlmClient, price: ModelPrice | null, local: boolean): LlmClient {
  const priced = (response: LlmResponse): LlmResponse => {
    if (!price && !local) return response;
    // The entry's price, never a cost the inner client put in (a local chat server's 0).
    const { costDollars: _inner, ...usage } = response.usage;
    return { ...response, usage: { ...usage, costDollars: price ? (costOf(price, usage) ?? 0) : 0 } };
  };
  return {
    name,
    ...(price || local || inner.selfPriced ? { selfPriced: true } : {}),
    ...(inner.warms ? { warms: true } : {}),
    complete: async (request: LlmRequest) => priced(await inner.complete(request))
  };
}
