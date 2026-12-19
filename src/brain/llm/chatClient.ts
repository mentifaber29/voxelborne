import OpenAI from "openai";
import type { ChatCompletion, ChatCompletionCreateParamsNonStreaming } from "openai/resources/chat/completions/completions";
import { isLocal } from "./customProviders";
import { redactSecrets, type ReasoningEffort } from "./openaiClient";
import type { ConversationItem, LlmClient, LlmRequest, LlmResponse, LlmUsage, ToolDefinition } from "./types";

/**
 * llm2: OpenAI-compatible Chat Completions behind the LlmClient seam, the format nearly every
 * other provider and every local server speaks:
 * - `openrouter` (BRAIN_PROVIDER=openrouter): hundreds of models through one key. Its extras: the
 *   cache key as `session_id` (sticky routing: the same provider, so its cache, for a
 *   conversation) and `prompt_cache_key`; for Claude models the two cache marks of the Anthropic
 *   client (on the system text, and the top-level automatic one: Claude caches only where asked);
 *   Gemini, OpenAI, DeepSeek and others cache by themselves; strict tools only for OpenAI models
 *   (Claude's strict mode refuses our recursive plan schema, llm1); reasoning effort as
 *   `reasoning.effort`; the dollars OpenRouter charged (`usage.cost`); its `reasoning_details`
 *   kept and sent back unchanged in their turn (Claude's thinking signatures, Gemini's).
 * - `compatible` (BRAIN_PROVIDER=compatible, BRAIN_BASE_URL): any other server, Ollama, LM Studio,
 *   vLLM, llama.cpp, or a paid API. Only the common fields go: no strict, no parallel flag (some
 *   servers refuse `parallel_tool_calls: false`), no output limit unless set (a local model's
 *   context may be small), `reasoning_effort` when set. A server on this machine costs nothing;
 *   its own prefix cache needs only that a request starts with the one before, as ours do.
 *
 * Stateless: every request replays the whole conversation. A tool message carries text only (most
 * servers take no image there); its images follow the run of tool messages as a user message.
 */

export type ChatProvider = "openrouter" | "compatible";

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";

/** The request body as sent: the OpenAI fields and OpenRouter's own. */
export type ChatBody = Record<string, unknown> & { model: string; messages: Array<Record<string, unknown>> };

/** The one SDK call the client needs; tests pass a stand-in. */
export type CreateChat = (body: ChatBody, options: { signal?: AbortSignal }) => Promise<ChatCompletion>;

export interface ChatClientOptions {
  provider: ChatProvider;
  baseURL: string;
  /** OpenRouter's key; a local server takes none (empty). */
  apiKey: string;
  model: string;
  reasoningEffort?: ReasoningEffort;
  /** OpenRouter default 32000, as the other clients; another server none unless set. */
  maxOutputTokens?: number;
  /** Retries of the SDK for network errors, 429 and 5xx. Default 4. */
  maxRetries?: number;
  /** Per request. Default 10 minutes. */
  timeoutMs?: number;
  /** Replaces the SDK call, for tests. */
  create?: CreateChat;
}

const DEFAULT_MAX_OUTPUT_TOKENS = 32000;
const CACHE = { type: "ephemeral" } as const;
/** A note in the trace is a gist, not the whole reasoning of a local model. */
const MAX_NOTE = 2000;

type Message = Record<string, unknown>;

interface AssistantTurn {
  role: "assistant";
  content: string | null;
  tool_calls?: Array<{ id: string; type: "function"; function: { name: string; arguments: string } }>;
  reasoning_details?: unknown;
}

function imagePart(pngBase64: string, detail: "low" | "high" = "low"): Message {
  return { type: "image_url", image_url: { url: `data:image/png;base64,${pngBase64}`, detail } };
}

/**
 * Our conversation as chat messages: the assistant items of one answer are one message (its text,
 * its calls and, from the same provider, its reasoning details); tool results are tool messages,
 * their images in a user message after them.
 */
export function toChatMessages(provider: ChatProvider, items: readonly ConversationItem[]): Message[] {
  const out: Message[] = [];
  let turn: AssistantTurn | null = null;
  let images: Message[] = [];
  const close = (): void => {
    if (turn && turn.content === null && !turn.tool_calls) turn.content = "";
    turn = null;
  };
  const flushImages = (): void => {
    if (images.length > 0) out.push({ role: "user", content: images });
    images = [];
  };
  const open = (): AssistantTurn => {
    if (!turn) {
      flushImages();
      turn = { role: "assistant", content: null };
      out.push(turn as unknown as Message);
    }
    return turn;
  };
  for (const item of items) {
    switch (item.type) {
      case "user":
        close();
        flushImages();
        out.push({ role: "user", content: item.images && item.images.length > 0 ? [{ type: "text", text: item.text }, ...item.images.map((i) => imagePart(i.pngBase64, i.detail))] : item.text });
        break;
      case "assistant_text": {
        const t = open();
        t.content = t.content ? `${t.content}\n${item.text}` : item.text;
        break;
      }
      case "tool_call":
        (open().tool_calls ??= []).push({ id: item.callId, type: "function", function: { name: item.name, arguments: item.arguments } });
        break;
      case "opaque": {
        // Reasoning details go back to the provider that wrote them; nothing else is replayed.
        const raw = item.raw.item as { reasoning_details?: unknown } | null;
        if (item.raw.provider === provider && raw?.reasoning_details !== undefined) open().reasoning_details = raw.reasoning_details;
        break;
      }
      case "tool_result":
        close();
        out.push({ role: "tool", tool_call_id: item.callId, content: item.output });
        if (item.images && item.images.length > 0) images.push({ type: "text", text: `The images of the result of ${item.callId}:` }, ...item.images.map((i) => imagePart(i.pngBase64, i.detail)));
        break;
    }
  }
  close();
  flushImages();
  return out;
}

/** The answer's message as our items; reasoning details kept for replay, the reasoning text a note. */
export function fromChat(provider: ChatProvider, message: Record<string, unknown>): ConversationItem[] {
  const items: ConversationItem[] = [];
  const reasoning = [message.reasoning, message.reasoning_content].find((r): r is string => typeof r === "string" && r.trim() !== "");
  const details = provider === "openrouter" && Array.isArray(message.reasoning_details) && message.reasoning_details.length > 0 ? message.reasoning_details : undefined;
  if (details || reasoning) {
    const note = reasoning?.trim().slice(0, MAX_NOTE);
    items.push({ type: "opaque", raw: { provider, item: details ? { reasoning_details: details } : {} }, ...(note ? { note } : {}) });
  }
  if (typeof message.content === "string" && message.content !== "") items.push({ type: "assistant_text", text: message.content });
  if (typeof message.refusal === "string" && message.refusal) items.push({ type: "assistant_text", text: `[refusal] ${message.refusal}` });
  const calls = Array.isArray(message.tool_calls) ? (message.tool_calls as Array<{ id: string; function: { name: string; arguments: string } }>) : [];
  for (const call of calls) items.push({ type: "tool_call", callId: call.id, name: call.function.name, arguments: call.function.arguments });
  return items;
}

/** OpenAI-compatible Chat Completions behind the LlmClient seam. */
export class ChatClient implements LlmClient {
  readonly name: string;
  /** llm4: OpenRouter says what a call cost, a local server costs nothing: neither needs a price. */
  readonly selfPriced: boolean;
  private readonly create: CreateChat;
  private readonly label: string;

  constructor(private readonly options: ChatClientOptions) {
    if (!options.baseURL) throw new Error("ChatClient needs a base URL (BRAIN_BASE_URL)");
    if (options.provider === "openrouter" && !options.apiKey && !options.create) throw new Error("ChatClient needs an API key for OpenRouter (OPENROUTER_API_KEY)");
    this.name = `${options.provider}:${options.model}`;
    this.label = options.provider === "openrouter" ? "OpenRouter" : "Chat API";
    this.selfPriced = options.provider === "openrouter" || isLocal(options.baseURL);
    if (options.create) {
      this.create = options.create;
    } else {
      // A local server wants no key, the SDK one: any text does.
      const sdk = new OpenAI({ apiKey: options.apiKey || "none", baseURL: options.baseURL, maxRetries: options.maxRetries ?? 4, timeout: options.timeoutMs ?? 600000 });
      this.create = (body, requestOptions) => sdk.chat.completions.create(body as unknown as ChatCompletionCreateParamsNonStreaming, requestOptions);
    }
  }

  private get openrouter(): boolean {
    return this.options.provider === "openrouter";
  }

  /** Claude through OpenRouter caches only where a request says so. */
  private get claude(): boolean {
    return this.openrouter && this.options.model.startsWith("anthropic/");
  }

  private toTool(tool: ToolDefinition): Message {
    // Strict only for OpenAI models through OpenRouter: our schemas are made for OpenAI's strict mode.
    const strict = this.openrouter && this.options.model.startsWith("openai/");
    return { type: "function", function: { name: tool.name, description: tool.description, parameters: tool.parameters, ...(strict ? { strict: true } : {}) } };
  }

  buildRequest(request: LlmRequest): ChatBody {
    const { reasoningEffort, maxOutputTokens } = this.options;
    const system: Message = this.claude ? { role: "system", content: [{ type: "text", text: request.system, cache_control: CACHE }] } : { role: "system", content: request.system };
    const tools = request.tools.map((tool) => this.toTool(tool));
    const body: ChatBody = { model: this.options.model, messages: [...(request.system ? [system] : []), ...toChatMessages(this.options.provider, request.items)] };
    if (tools.length > 0) {
      body.tools = tools;
      body.tool_choice = request.toolChoice ?? "auto";
      // One call per answer unless asked otherwise; only OpenRouter is sure to take the flag.
      if (this.openrouter) body.parallel_tool_calls = request.parallelToolCalls ?? false;
    }
    if (this.openrouter) {
      body.max_completion_tokens = maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS;
      if (reasoningEffort) body.reasoning = { effort: reasoningEffort };
      if (request.cacheKey) {
        body.session_id = request.cacheKey;
        body.prompt_cache_key = request.cacheKey;
      }
      if (this.claude) body.cache_control = CACHE;
    } else {
      if (maxOutputTokens) body.max_tokens = maxOutputTokens;
      if (reasoningEffort) body.reasoning_effort = reasoningEffort;
    }
    body.stream = false;
    return body;
  }

  async complete(request: LlmRequest): Promise<LlmResponse> {
    let response: ChatCompletion & { error?: { code?: unknown; message?: string } };
    try {
      response = await this.create(this.buildRequest(request), request.signal ? { signal: request.signal } : {});
    } catch (error) {
      throw new Error(`${this.label} request failed: ${this.describe(error)}`);
    }
    // OpenRouter can answer 200 with an error from upstream.
    if (response.error) throw new Error(`${this.label} request failed: ${redactSecrets(`${String(response.error.code ?? "error")} ${response.error.message ?? "no details"}`, this.options.apiKey)}`);
    const choice = response.choices?.[0];
    if (!choice?.message) throw new Error(`${this.label} response failed: no answer`);
    return {
      items: fromChat(this.options.provider, choice.message as unknown as Record<string, unknown>),
      usage: this.usageOf(response.usage as (Record<string, unknown> & { prompt_tokens?: number; completion_tokens?: number }) | undefined),
      ...(choice.finish_reason === "length" ? { incomplete: "max_output_tokens" } : choice.finish_reason === "content_filter" ? { incomplete: "content_filter" } : {})
    };
  }

  private usageOf(usage: (Record<string, unknown> & { prompt_tokens?: number; completion_tokens?: number }) | undefined): LlmUsage {
    const details = (usage?.prompt_tokens_details ?? {}) as { cached_tokens?: number; cache_write_tokens?: number };
    // DeepSeek names its cache hits on its own.
    const cached = details.cached_tokens ?? (typeof usage?.prompt_cache_hit_tokens === "number" ? usage.prompt_cache_hit_tokens : 0);
    const written = details.cache_write_tokens ?? 0;
    const cost = this.openrouter ? (typeof usage?.cost === "number" ? usage.cost : undefined) : isLocal(this.options.baseURL) ? 0 : undefined;
    return {
      // prompt_tokens counts every input token, the cached ones included (OpenAI's way).
      inputTokens: usage?.prompt_tokens ?? 0,
      cachedInputTokens: cached,
      ...(written > 0 ? { cacheWriteTokens: written } : {}),
      outputTokens: usage?.completion_tokens ?? 0,
      ...(cost !== undefined ? { costDollars: cost } : {})
    };
  }

  private describe(error: unknown): string {
    if (error instanceof OpenAI.APIError) return redactSecrets(`${error.status ?? "no status"} ${error.message}`, this.options.apiKey);
    return redactSecrets(error instanceof Error ? `${error.name}: ${error.message}` : String(error), this.options.apiKey);
  }
}
