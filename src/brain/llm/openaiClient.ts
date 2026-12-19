import OpenAI from "openai";
import type {
  FunctionTool,
  Response,
  ResponseCreateParamsNonStreaming,
  ResponseInputItem,
  ResponseOutputItem
} from "openai/resources/responses/responses";
import type { ConversationItem, LlmClient, LlmRequest, LlmResponse, ToolDefinition } from "./types";

export const OPENAI_PROVIDER = "openai";

export const REASONING_EFFORTS = ["none", "low", "medium", "high", "xhigh", "max"] as const;
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];

/** The one SDK call the client needs; tests pass a stand-in. */
export type CreateResponse = (body: ResponseCreateParamsNonStreaming, options: { signal?: AbortSignal }) => Promise<Response>;

export interface OpenAiClientOptions {
  apiKey: string;
  model: string;
  /** llm4: another server speaking this API at its address up to /v1, an entry of llm-providers.json; unset, the vendor's own. A server there may take no key. */
  baseURL?: string;
  /** Unset: the request carries no effort and the model uses its default. */
  reasoningEffort?: ReasoningEffort;
  /** Upper bound for reasoning plus visible output of one answer. Default 32000. */
  maxOutputTokens?: number;
  /** Ask for reasoning summaries (they show up in traces). Some organisations must be verified first. */
  reasoningSummary?: "auto" | "concise" | "detailed";
  /** Retries of the SDK for network errors, 429 and 5xx. Default 4. */
  maxRetries?: number;
  /** Per request. Default 10 minutes. */
  timeoutMs?: number;
  /** Replaces the SDK call, for tests. */
  create?: CreateResponse;
}

const DEFAULT_MAX_OUTPUT_TOKENS = 32000;

/** API keys never leave this module, not even inside an error message ("Incorrect API key provided: sk-..."). */
export function redactSecrets(text: string, apiKey: string): string {
  let out = text;
  if (apiKey.length >= 8) out = out.split(apiKey).join("[redacted]");
  return out.replace(/\bsk-[A-Za-z0-9_*\-]{4,}/g, "sk-[redacted]");
}

export function toFunctionTool(tool: ToolDefinition): FunctionTool {
  // The schemas are written for strict mode (every property required, no extra properties),
  // so the arguments the model sends always have the declared shape.
  return { type: "function", name: tool.name, description: tool.description, parameters: tool.parameters, strict: true };
}

/** Our conversation as Responses API input. Items that came from OpenAI go back exactly as they were sent. */
export function toInput(items: readonly ConversationItem[]): ResponseInputItem[] {
  const out: ResponseInputItem[] = [];
  for (const item of items) {
    switch (item.type) {
      case "user":
        out.push(
          item.images && item.images.length > 0
            ? {
                type: "message",
                role: "user",
                content: [
                  { type: "input_text", text: item.text },
                  ...item.images.map((image) => ({ type: "input_image" as const, image_url: `data:image/png;base64,${image.pngBase64}`, detail: image.detail ?? "low" }))
                ]
              }
            : { type: "message", role: "user", content: item.text }
        );
        break;
      case "assistant_text":
        out.push(item.raw?.provider === OPENAI_PROVIDER ? (item.raw.item as ResponseInputItem) : { type: "message", role: "assistant", content: item.text });
        break;
      case "tool_call":
        out.push(
          item.raw?.provider === OPENAI_PROVIDER
            ? (item.raw.item as ResponseInputItem)
            : { type: "function_call", call_id: item.callId, name: item.name, arguments: item.arguments }
        );
        break;
      case "tool_result":
        out.push(
          item.images && item.images.length > 0
            ? {
                type: "function_call_output",
                call_id: item.callId,
                output: [
                  { type: "input_text", text: item.output },
                  ...item.images.map((image) => ({ type: "input_image" as const, image_url: `data:image/png;base64,${image.pngBase64}`, detail: image.detail ?? "low" }))
                ]
              }
            : { type: "function_call_output", call_id: item.callId, output: item.output }
        );
        break;
      case "opaque":
        // Another provider's private items mean nothing here.
        if (item.raw.provider === OPENAI_PROVIDER) out.push(item.raw.item as ResponseInputItem);
        break;
    }
  }
  return out;
}

/** The answer's output items as conversation items, each keeping the original for replay. */
export function fromOutput(output: readonly ResponseOutputItem[]): ConversationItem[] {
  const items: ConversationItem[] = [];
  for (const entry of output) {
    const raw = { provider: OPENAI_PROVIDER, item: entry };
    if (entry.type === "message") {
      const text = entry.content.map((part) => (part.type === "output_text" ? part.text : `[refusal] ${part.refusal}`)).join("\n");
      items.push({ type: "assistant_text", text, raw });
    } else if (entry.type === "function_call") {
      items.push({ type: "tool_call", callId: entry.call_id, name: entry.name, arguments: entry.arguments, raw });
    } else if (entry.type === "reasoning") {
      const summary = entry.summary.map((s) => s.text).join("\n").trim();
      items.push({ type: "opaque", raw, ...(summary ? { note: summary } : {}) });
    } else {
      items.push({ type: "opaque", raw, note: entry.type });
    }
  }
  return items;
}

/**
 * The OpenAI Responses API behind the LlmClient seam.
 *
 * Stateless: `store: false`, and every request replays the whole conversation, reasoning items
 * included (they carry their encrypted content, which `include` asks for explicitly). The
 * conversation only ever grows at the end, so the prompt cache matches everything up to the
 * latest turn.
 */
export class OpenAiClient implements LlmClient {
  readonly name: string;
  private readonly create: CreateResponse;

  constructor(private readonly options: OpenAiClientOptions) {
    if (!options.apiKey && !options.create && !options.baseURL) {
      throw new Error("OpenAiClient needs an API key");
    }
    this.name = `${OPENAI_PROVIDER}:${options.model}`;
    if (options.create) {
      this.create = options.create;
    } else {
      // A server without a key: the SDK wants one, any text does.
      const sdk = new OpenAI({ apiKey: options.apiKey || "none", ...(options.baseURL ? { baseURL: options.baseURL } : {}), maxRetries: options.maxRetries ?? 4, timeout: options.timeoutMs ?? 600000 });
      this.create = (body, requestOptions) => sdk.responses.create(body, requestOptions);
    }
  }

  buildRequest(request: LlmRequest): ResponseCreateParamsNonStreaming {
    const { reasoningEffort, reasoningSummary } = this.options;
    const reasoning = {
      ...(reasoningEffort ? { effort: reasoningEffort } : {}),
      ...(reasoningSummary ? { summary: reasoningSummary } : {})
    };
    return {
      model: this.options.model,
      instructions: request.system,
      input: toInput(request.items),
      tools: request.tools.map(toFunctionTool),
      tool_choice: request.toolChoice ?? "auto",
      // One call per answer unless asked otherwise: the model sees each result before it decides the next step.
      parallel_tool_calls: request.parallelToolCalls ?? false,
      store: false,
      include: ["reasoning.encrypted_content"],
      max_output_tokens: this.options.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
      ...(request.cacheKey ? { prompt_cache_key: request.cacheKey } : {}),
      ...(Object.keys(reasoning).length > 0 ? { reasoning } : {}),
      stream: false
    };
  }

  async complete(request: LlmRequest): Promise<LlmResponse> {
    let response: Response;
    try {
      response = await this.create(this.buildRequest(request), request.signal ? { signal: request.signal } : {});
    } catch (error) {
      throw new Error(`OpenAI request failed: ${this.describe(error)}`);
    }
    if (response.status === "failed" || response.error) {
      throw new Error(`OpenAI response failed: ${redactSecrets(`${response.error?.code ?? "error"}: ${response.error?.message ?? "no details"}`, this.options.apiKey)}`);
    }
    const usage = response.usage;
    // llm1: GPT-5.6 and later report (and bill) cache writes; only a write there is shows up.
    const written = usage?.input_tokens_details?.cache_write_tokens ?? 0;
    return {
      items: fromOutput(response.output ?? []),
      usage: {
        inputTokens: usage?.input_tokens ?? 0,
        cachedInputTokens: usage?.input_tokens_details?.cached_tokens ?? 0,
        ...(written > 0 ? { cacheWriteTokens: written } : {}),
        outputTokens: usage?.output_tokens ?? 0
      },
      ...(response.status === "incomplete" ? { incomplete: response.incomplete_details?.reason ?? "incomplete" } : {})
    };
  }

  private describe(error: unknown): string {
    if (error instanceof OpenAI.APIError) {
      return redactSecrets(`${error.status ?? "no status"} ${error.message}`, this.options.apiKey);
    }
    return redactSecrets(error instanceof Error ? `${error.name}: ${error.message}` : String(error), this.options.apiKey);
  }
}
