import { ApiError, FunctionCallingConfigMode, GoogleGenAI, ThinkingLevel, type Content, type GenerateContentParameters, type GenerateContentResponse, type Part } from "@google/genai";
import { redactSecrets, type ReasoningEffort } from "./openaiClient";
import type { ConversationItem, LlmClient, LlmRequest, LlmResponse } from "./types";

/**
 * llm3: Google's Gemini API behind the LlmClient seam (BRAIN_PROVIDER=gemini), on generateContent
 * through the official `@google/genai` SDK. Google calls generateContent its legacy API next to the
 * newer Interactions API but supports it fully, and documents for it what a stateless agent needs:
 * how thought signatures go back and what the usage counts. The Interactions API can follow once a
 * live check can pin what its docs leave open.
 *
 * - Stateless: every request replays the whole conversation. The parts Gemini wrote go back
 *   exactly as they came, in their order, each with its `thoughtSignature` (Gemini 3 and 4 answer
 *   a missing signature on a function call of the current turn with a 400).
 * - The function responses of a turn come together, before anything else of that turn (Gemini
 *   wants FC1, FC2, FR1, FR2); a result's images follow them as image parts, which every model
 *   takes (images inside a function response need Gemini 3).
 * - Tools as full JSON Schema (`parametersJsonSchema`; the plan condition's recursion is allowed,
 *   its recursive reference sits in a nullable field and an array without a minimum). Mode AUTO,
 *   NONE for a text-only answer. Gemini has no switch for one call per answer: several calls in an
 *   answer are run in order by the loop, as when a request allows them.
 * - Caching is Gemini's own (implicit, from 2.5): nothing to send, no cache key. A request starts
 *   with the one before, which is all it needs.
 * - Effort as `thinkingLevel` (none -> MINIMAL, max -> XHIGH); a level a model does not have is
 *   the API's 400. Thinking is billed as output.
 */

export const GEMINI_PROVIDER = "gemini";

/** The one SDK call the client needs; tests pass a stand-in. */
export type CreateContent = (params: GenerateContentParameters) => Promise<GenerateContentResponse>;

export interface GeminiClientOptions {
  apiKey: string;
  model: string;
  /** llm4: another server speaking this API at its address without /v1beta, an entry of llm-providers.json; unset, the vendor's own. A server there may take no key. */
  baseURL?: string;
  /** Unset: no thinking level is sent and the model uses its default. */
  reasoningEffort?: ReasoningEffort;
  /** Upper bound for thinking plus visible output of one answer. Default 32000, as the other clients'. */
  maxOutputTokens?: number;
  /** Per request. Default 10 minutes. */
  timeoutMs?: number;
  /** Replaces the SDK call, for tests. */
  create?: CreateContent;
}

const DEFAULT_MAX_OUTPUT_TOKENS = 32000;

const LEVELS: Record<ReasoningEffort, ThinkingLevel> = {
  none: ThinkingLevel.MINIMAL,
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
  high: ThinkingLevel.HIGH,
  xhigh: ThinkingLevel.XHIGH,
  max: ThinkingLevel.XHIGH
};

/** What Gemini's docs name for a function call it did not write (no thought signature of its own). */
const FOREIGN_SIGNATURE = "skip_thought_signature_validator";

let callCounter = 0;

/** The answer's parts as conversation items, each keeping its part (and signature) for replay. */
export function fromParts(parts: readonly Part[]): ConversationItem[] {
  const items: ConversationItem[] = [];
  for (const part of parts) {
    const raw = { provider: GEMINI_PROVIDER, item: part };
    if (part.functionCall) {
      const call = part.functionCall;
      items.push({ type: "tool_call", callId: call.id ?? `gemini-call-${++callCounter}`, name: call.name ?? "", arguments: JSON.stringify(call.args ?? {}), raw });
    } else if (part.thought) {
      const note = (part.text ?? "").trim();
      items.push({ type: "opaque", raw, ...(note ? { note } : {}) });
    } else if (part.text) {
      items.push({ type: "assistant_text", text: part.text, raw });
    } else {
      // An empty text with a signature, or anything else: replayed as it is.
      items.push({ type: "opaque", raw });
    }
  }
  return items;
}

function argsOf(argumentsText: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(argumentsText);
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const image = (pngBase64: string): Part => ({ inlineData: { mimeType: "image/png", data: pngBase64 } });

/**
 * Our conversation as Gemini contents: consecutive items of one side are one content (the model's
 * turn; the function responses and what the harness says after them). Gemini's parts go back
 * verbatim; a response gets the name of its call and Gemini's id when the call had one.
 */
export function toContents(items: readonly ConversationItem[]): Content[] {
  const calls = new Map<string, { name: string; id?: string }>();
  for (const item of items) {
    if (item.type !== "tool_call") continue;
    const own = item.raw?.provider === GEMINI_PROVIDER ? (item.raw.item as Part).functionCall : undefined;
    calls.set(item.callId, { name: item.name, ...(own ? (own.id ? { id: own.id } : {}) : { id: item.callId }) });
  }
  const out: Content[] = [];
  let images: Part[] = [];
  const add = (role: "user" | "model", part: Part): void => {
    const last = out[out.length - 1];
    if (last && last.role === role) (last.parts ??= []).push(part);
    else out.push({ role, parts: [part] });
  };
  const flushImages = (): void => {
    for (const part of images) add("user", part);
    images = [];
  };
  for (const item of items) {
    if (item.type !== "tool_result") flushImages();
    switch (item.type) {
      case "user":
        if (item.text) add("user", { text: item.text });
        for (const picture of item.images ?? []) add("user", image(picture.pngBase64));
        break;
      case "assistant_text":
        if (item.raw?.provider === GEMINI_PROVIDER) add("model", item.raw.item as Part);
        else if (item.text) add("model", { text: item.text });
        break;
      case "tool_call":
        add("model", item.raw?.provider === GEMINI_PROVIDER ? (item.raw.item as Part) : { functionCall: { id: item.callId, name: item.name, args: argsOf(item.arguments) }, thoughtSignature: FOREIGN_SIGNATURE });
        break;
      case "opaque":
        // Gemini's own thoughts and signed parts; another provider's private items mean nothing here.
        if (item.raw.provider === GEMINI_PROVIDER) add("model", item.raw.item as Part);
        break;
      case "tool_result": {
        const call = calls.get(item.callId) ?? { name: "unknown", id: item.callId };
        add("user", { functionResponse: { ...(call.id ? { id: call.id } : {}), name: call.name, response: { output: item.output } } });
        if (item.images && item.images.length > 0) images.push({ text: `The images of the result of ${item.callId}:` }, ...item.images.map((picture) => image(picture.pngBase64)));
        break;
      }
    }
  }
  flushImages();
  return out;
}

/** Gemini's API (generateContent) behind the LlmClient seam. */
export class GeminiClient implements LlmClient {
  readonly name: string;
  private readonly create: CreateContent;

  constructor(private readonly options: GeminiClientOptions) {
    if (!options.apiKey && !options.create && !options.baseURL) throw new Error("GeminiClient needs an API key (GEMINI_API_KEY)");
    this.name = `${GEMINI_PROVIDER}:${options.model}`;
    if (options.create) {
      this.create = options.create;
    } else {
      // Our own retry (src/brain/llm/retry.ts) waits out failures on the way; the SDK keeps its default.
      // llm4: at another address the SDK leaves out the API version Google's own has: the same path there.
      const sdk = new GoogleGenAI({ apiKey: options.apiKey || "none", httpOptions: { timeout: options.timeoutMs ?? 600000, ...(options.baseURL ? { baseUrl: options.baseURL, apiVersion: "v1beta" } : {}) } });
      this.create = (params) => sdk.models.generateContent(params);
    }
  }

  buildRequest(request: LlmRequest): GenerateContentParameters {
    const { reasoningEffort } = this.options;
    return {
      model: this.options.model,
      contents: toContents(request.items),
      config: {
        ...(request.system ? { systemInstruction: request.system } : {}),
        ...(request.tools.length > 0
          ? {
              tools: [{ functionDeclarations: request.tools.map((tool) => ({ name: tool.name, description: tool.description, parametersJsonSchema: tool.parameters })) }],
              toolConfig: { functionCallingConfig: { mode: request.toolChoice === "none" ? FunctionCallingConfigMode.NONE : FunctionCallingConfigMode.AUTO } }
            }
          : {}),
        maxOutputTokens: this.options.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
        ...(reasoningEffort ? { thinkingConfig: { thinkingLevel: LEVELS[reasoningEffort] } } : {})
      }
    };
  }

  async complete(request: LlmRequest): Promise<LlmResponse> {
    const params = this.buildRequest(request);
    if (request.signal) params.config = { ...params.config, abortSignal: request.signal };
    let response: GenerateContentResponse;
    try {
      response = await this.create(params);
    } catch (error) {
      throw new Error(`Gemini request failed: ${this.describe(error)}`);
    }
    const usage = response.usageMetadata;
    const counted = {
      // promptTokenCount includes the cached part; thinking is billed as output.
      inputTokens: (usage?.promptTokenCount ?? 0) + (usage?.toolUsePromptTokenCount ?? 0),
      cachedInputTokens: usage?.cachedContentTokenCount ?? 0,
      outputTokens: (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0)
    };
    const candidate = response.candidates?.[0];
    if (!candidate) {
      const blocked = response.promptFeedback?.blockReason;
      if (blocked) return { items: [], usage: counted, incomplete: `blocked: ${blocked}` };
      throw new Error("Gemini response failed: no answer");
    }
    const reason = candidate.finishReason;
    const incomplete = !reason || reason === "STOP" ? undefined : reason === "MAX_TOKENS" ? "max_output_tokens" : String(reason).toLowerCase();
    return { items: fromParts(candidate.content?.parts ?? []), usage: counted, ...(incomplete ? { incomplete } : {}) };
  }

  private describe(error: unknown): string {
    if (error instanceof ApiError) return redactSecrets(`${error.status} ${error.message}`, this.options.apiKey);
    return redactSecrets(error instanceof Error ? `${error.name}: ${error.message}` : String(error), this.options.apiKey);
  }
}
