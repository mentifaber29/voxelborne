/**
 * The seam between the agent loop and an LLM provider. The loop builds and owns the
 * conversation; a client turns it into one request and the answer back into items.
 * Nothing here is specific to one provider.
 */

/** A JSON Schema object. */
export type JsonSchema = Record<string, unknown>;

export interface ToolDefinition {
  name: string;
  description: string;
  /** JSON Schema of the arguments object. */
  parameters: JsonSchema;
}

/**
 * A provider's own item, kept exactly as the provider sent it so it can be replayed
 * verbatim. A client only replays raw items of its own provider.
 */
export interface RawItem {
  provider: string;
  item: unknown;
}

/** A message from the harness to the model: the task, a reminder. */
export interface UserItem {
  type: "user";
  text: string;
  /** Images after the text (5v: the fortress search's views and sketch for a decision), as PNG in base64. */
  images?: Array<{ pngBase64: string; detail?: "low" | "high" }>;
}

/** Text the model wrote, with or without tool calls in the same answer. */
export interface AssistantTextItem {
  type: "assistant_text";
  text: string;
  raw?: RawItem;
}

export interface ToolCallItem {
  type: "tool_call";
  /** Pairs the call with its result. */
  callId: string;
  name: string;
  /** The arguments as the model wrote them: a JSON text, not necessarily valid. */
  arguments: string;
  raw?: RawItem;
}

export interface ToolResultItem {
  type: "tool_result";
  callId: string;
  output: string;
  /** Images that go with the text (5g: the look tool's views), as PNG in base64. */
  images?: Array<{ pngBase64: string; detail?: "low" | "high" }>;
}

/**
 * Something the loop does not interpret but must replay, such as a reasoning item.
 * `note` is a short human-readable gist for traces (a reasoning summary, say).
 */
export interface OpaqueItem {
  type: "opaque";
  raw: RawItem;
  note?: string;
}

export type ConversationItem = UserItem | AssistantTextItem | ToolCallItem | ToolResultItem | OpaqueItem;

export interface LlmUsage {
  /** All input tokens of the request, cached ones included. */
  inputTokens: number;
  /** The part of `inputTokens` that was read from the provider's prompt cache. */
  cachedInputTokens: number;
  /**
   * llm1: the part of `inputTokens` written to the provider's prompt cache, which some providers
   * bill above the input price (Anthropic 1.25x for 5 minutes; OpenAI from GPT-5.6). Absent when
   * the provider reports no write.
   */
  cacheWriteTokens?: number;
  /** Output tokens, reasoning included. */
  outputTokens: number;
  /**
   * llm2: the dollars the provider says the call cost (OpenRouter's `usage.cost`; 0 for a server on
   * this machine). When given, the ledger counts these instead of its price table.
   */
  costDollars?: number;
}

export interface LlmRequest {
  /** The stable instructions; the start of every request, so the provider can cache it. */
  system: string;
  tools: ToolDefinition[];
  /** The whole conversation so far, oldest first. Replayed in full on every request. */
  items: readonly ConversationItem[];
  /** Stays the same for every request of one conversation; a hint for the provider's cache routing. */
  cacheKey?: string;
  /** "none": answer in text only, although the tools stay declared (so the cached prefix stays the same). Default "auto". */
  toolChoice?: "auto" | "none";
  /** Allow several tool calls in one answer. Default false: one call, so each result is seen first. */
  parallelToolCalls?: boolean;
  /**
   * warm1: no answer is asked for. The request only keeps the provider's cache of its start alive
   * (src/brain/cacheWarm.ts): the response has no items and no output, its usage what the read cost.
   * Sent only to a client that `warms`; another would answer it as an ordinary request.
   */
  warmOnly?: boolean;
  signal?: AbortSignal;
}

export interface LlmResponse {
  /** What the model produced, in order. The loop appends these to the conversation as they are. */
  items: ConversationItem[];
  usage: LlmUsage;
  /** Set when the answer was cut short, e.g. "max_output_tokens". */
  incomplete?: string;
}

export interface LlmClient {
  /** Provider and model, for traces, e.g. "openai:gpt-6-luna". */
  readonly name: string;
  complete(request: LlmRequest): Promise<LlmResponse>;
  /** A limit outside the loop (w7: the owner's budget, src/control/budget.ts): why no request may be made now, or null. */
  limit?(): string | null;
  /** llm4: every answer's usage says what the call cost (`costDollars`), so the model needs no price in the settings. */
  readonly selfPriced?: boolean;
  /** warm1: the client takes `warmOnly` requests (Anthropic's own API: a request of no output keeps a cache entry alive). */
  readonly warms?: boolean;
}
