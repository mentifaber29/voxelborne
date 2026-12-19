import { createHash } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import type {
  ContentBlock,
  ContentBlockParam,
  ImageBlockParam,
  Message,
  MessageCreateParamsBase,
  MessageParam,
  Tool,
  ToolResultBlockParam
} from "@anthropic-ai/sdk/resources/messages/messages";
import { redactSecrets, type ReasoningEffort } from "./openaiClient";
import type { ConversationItem, JsonSchema, LlmClient, LlmRequest, LlmResponse, LlmUsage, ToolDefinition } from "./types";

/**
 * llm1: the Anthropic Messages API behind the LlmClient seam (BRAIN_PROVIDER=anthropic).
 *
 * Stateless like the OpenAI client: every request replays the whole conversation, and the blocks
 * Claude wrote (thinking with its signature, text, tool use) go back exactly as they came, in their
 * order. The conversation only grows at its end, so each request starts with the one before.
 *
 * Caching is not automatic at Anthropic: a request is cached only where it says so. Two marks:
 * - one on the system text: tools render before it, so tools and system (the stable start of
 *   every request, shared by every agent with the same prompt) are one cache entry;
 * - the request's own top-level mark, which the API puts on the last block: the conversation so
 *   far is written once and read by the next request.
 * Both live 5 minutes from their last use (writes cost 1.25x input, reads 0.1x or less). Measured
 * on 88 z1 runs (llm1): 99.2% of the gaps between two calls are shorter; the 1-hour mark would
 * make every write cost 2x for the rest.
 *
 * warm1: a longer gap (a program of up to 10 minutes, a wait) loses the entry, and the next request
 * writes the whole conversation again at 1.25x. The loop keeps it alive instead (src/brain/cacheWarm.ts):
 * shortly before the 5 minutes it sends its last request once more as `warmOnly`, which goes out with
 * `max_tokens: 0` and not streamed (the API refuses the two together; streaming is no part of the
 * cached start). Such a request reads the entry, renews its 5 minutes and produces nothing, so it costs
 * a cache read alone. Only towards Anthropic's own API (`warms`): what another server of its format does
 * with `max_tokens: 0` nobody knows.
 *
 * Anthropic has no cache key: the cache is the exact prefix within the API key's workspace, so
 * `cacheKey` is not sent.
 */

export const ANTHROPIC_PROVIDER = "anthropic";

/** The one SDK call the client needs; tests pass a stand-in. */
export type CreateMessage = (body: MessageCreateParamsBase, options: { signal?: AbortSignal }) => Promise<Message>;

export interface AnthropicClientOptions {
  apiKey: string;
  model: string;
  /** llm4: another server speaking this API at its address without /v1/messages, an entry of llm-providers.json; unset, the vendor's own. A server there may take no key. */
  baseURL?: string;
  /** Unset: no effort is sent and the model uses its default (medium on Claude Opus 5.5). "none" does not exist: Claude models think adaptively. */
  reasoningEffort?: ReasoningEffort;
  /** Upper bound for thinking plus visible output of one answer. Default 32000, as the OpenAI client's. */
  maxOutputTokens?: number;
  /** "summarized" returns a summary of the thinking (it shows up in traces); unset, the model's default (omitted on current models). Billed the same either way. */
  thinkingDisplay?: "summarized" | "omitted";
  /** Retries of the SDK for network errors, 429 and 5xx. Default 4. */
  maxRetries?: number;
  /** Per request. Default 10 minutes. */
  timeoutMs?: number;
  /** Replaces the SDK call, for tests. */
  create?: CreateMessage;
  /** Replaces the SDK call of a `warmOnly` request (not streamed), for tests. Default: `create` when that is given. */
  warm?: CreateMessage;
}

const DEFAULT_MAX_OUTPUT_TOKENS = 32000;
const CACHE = { type: "ephemeral" } as const;

/**
 * Anthropic's limits for strict tools in one request, found by llm1's live check (400s that name
 * them): at most 20 strict tools and at most 16 parameters with a union type (a type list such as
 * ["string", "null"], or anyOf) over all of them; and a recursive schema (the plan condition's
 * all/any) is refused, even unrolled 2 levels deep ("the compiled grammar is too large").
 */
export const STRICT_TOOL_LIMIT = 20;
export const STRICT_UNION_LIMIT = 16;

const REF_PREFIX = "#/$defs/";

function refsIn(node: unknown, into: Set<string>): Set<string> {
  if (Array.isArray(node)) for (const child of node) refsIn(child, into);
  else if (node !== null && typeof node === "object") {
    for (const [key, value] of Object.entries(node)) {
      if (key === "$ref" && typeof value === "string" && value.startsWith(REF_PREFIX)) into.add(value.slice(REF_PREFIX.length));
      else refsIn(value, into);
    }
  }
  return into;
}

/** The definitions of `defs` that reach themselves through $refs. */
function recursiveDefs(defs: Record<string, unknown>): Set<string> {
  const out = new Set<string>();
  for (const name of Object.keys(defs)) {
    const seen = new Set<string>();
    const todo = [...refsIn(defs[name], new Set())];
    while (todo.length > 0) {
      const next = todo.pop() as string;
      if (next === name) {
        out.add(name);
        break;
      }
      if (seen.has(next) || !(next in defs)) continue;
      seen.add(next);
      todo.push(...refsIn(defs[next], new Set()));
    }
  }
  return out;
}

/** Parameters with a union type (a type list, or anyOf) anywhere in a schema, its definitions included: what Anthropic counts. */
export function unionParameters(schema: unknown): number {
  if (Array.isArray(schema)) return schema.reduce((n: number, child) => n + unionParameters(child), 0);
  if (schema === null || typeof schema !== "object") return 0;
  const node = schema as Record<string, unknown>;
  const own = (Array.isArray(node.type) && node.type.length > 1) || Array.isArray(node.anyOf) ? 1 : 0;
  return own + Object.entries(node).reduce((n, [key, value]) => n + (key === "enum" || key === "required" ? 0 : unionParameters(value)), 0);
}

/**
 * The tools as sent. Our schemas are written for strict mode (every property required, no extra
 * properties; strictSchemaProblems says what Anthropic's would refuse), and a tool goes strict, in
 * the list's order, while Anthropic's limits allow; a recursive schema never does. The rest go as
 * they are without `strict`: Claude follows the schema then without the guarantee, and our tool
 * handlers check the arguments as they check any. The same tool list always gives the same tools,
 * so the cached start of a conversation's requests stays the same. `maxStrict` caps the strict
 * tools further (the client's answer to a grammar Anthropic found too large).
 */
export function toTools(tools: readonly ToolDefinition[], maxStrict = STRICT_TOOL_LIMIT): Tool[] {
  let strictTools = 0;
  let unions = 0;
  return tools.map((tool) => {
    const defs = tool.parameters.$defs as Record<string, unknown> | undefined;
    const recursive = defs ? recursiveDefs(defs).size > 0 : false;
    const own = unionParameters(tool.parameters);
    const strict = !recursive && strictTools < Math.min(STRICT_TOOL_LIMIT, maxStrict) && unions + own <= STRICT_UNION_LIMIT;
    if (strict) {
      strictTools += 1;
      unions += own;
    }
    return { name: tool.name, description: tool.description, input_schema: tool.parameters as Tool["input_schema"], ...(strict ? { strict: true } : {}) };
  });
}


function image(pngBase64: string): ImageBlockParam {
  // OpenAI's `detail` has no counterpart: Claude reads an image at its size.
  return { type: "image", source: { type: "base64", media_type: "image/png", data: pngBase64 } };
}

function inputOf(argumentsText: string): unknown {
  try {
    const parsed: unknown = JSON.parse(argumentsText);
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Our conversation as Messages API messages: consecutive items of one side are one message (a
 * turn's thinking, text and tool use; the tool results and what the harness says after them).
 * Blocks that came from Anthropic go back verbatim; other items in API shape.
 */
export function toMessages(items: readonly ConversationItem[]): MessageParam[] {
  const out: Array<{ role: "user" | "assistant"; content: ContentBlockParam[] }> = [];
  const add = (role: "user" | "assistant", block: ContentBlockParam): void => {
    const last = out[out.length - 1];
    if (last && last.role === role) last.content.push(block);
    else out.push({ role, content: [block] });
  };
  for (const item of items) {
    const own = "raw" in item && item.raw?.provider === ANTHROPIC_PROVIDER;
    switch (item.type) {
      case "user":
        // The API refuses empty text blocks.
        if (item.text) add("user", { type: "text", text: item.text });
        for (const picture of item.images ?? []) add("user", image(picture.pngBase64));
        break;
      case "assistant_text":
        if (own) add("assistant", item.raw?.item as ContentBlockParam);
        else if (item.text) add("assistant", { type: "text", text: item.text });
        break;
      case "tool_call":
        add("assistant", own ? (item.raw?.item as ContentBlockParam) : { type: "tool_use", id: item.callId, name: item.name, input: inputOf(item.arguments) });
        break;
      case "tool_result": {
        const result: ToolResultBlockParam = { type: "tool_result", tool_use_id: item.callId };
        if (item.images && item.images.length > 0) result.content = [{ type: "text", text: item.output || "(no text)" }, ...item.images.map((picture) => image(picture.pngBase64))];
        else if (item.output) result.content = item.output;
        add("user", result);
        break;
      }
      case "opaque":
        // Claude's thinking blocks; another provider's private items mean nothing here.
        if (item.raw.provider === ANTHROPIC_PROVIDER) add("assistant", item.raw.item as ContentBlockParam);
        break;
    }
  }
  // The API wants a user message's tool results before anything else in it. The loop answers every
  // call before it adds a line of its own, so this changes nothing there; it only keeps a request valid.
  for (const message of out) {
    if (message.role !== "user") continue;
    const results = message.content.filter((block) => block.type === "tool_result");
    if (results.length > 0) message.content = [...results, ...message.content.filter((block) => block.type !== "tool_result")];
  }
  return out;
}

/** The answer's blocks as conversation items, each keeping the block for replay. */
export function fromContent(content: readonly ContentBlock[]): ConversationItem[] {
  const items: ConversationItem[] = [];
  for (const block of content) {
    const raw = { provider: ANTHROPIC_PROVIDER, item: block };
    if (block.type === "text") {
      items.push({ type: "assistant_text", text: block.text, raw });
    } else if (block.type === "tool_use") {
      items.push({ type: "tool_call", callId: block.id, name: block.name, arguments: JSON.stringify(block.input), raw });
    } else if (block.type === "thinking") {
      const note = block.thinking.trim();
      items.push({ type: "opaque", raw, ...(note ? { note } : {}) });
    } else {
      items.push({ type: "opaque", raw, note: block.type });
    }
  }
  return items;
}

/** An answer's usage in the seam's terms. */
function usageOf(message: Message): LlmUsage {
  const usage = message.usage;
  const read = usage?.cache_read_input_tokens ?? 0;
  const written = usage?.cache_creation_input_tokens ?? 0;
  return {
    // input_tokens is only what was neither read from nor written to the cache.
    inputTokens: (usage?.input_tokens ?? 0) + read + written,
    cachedInputTokens: read,
    ...(written > 0 ? { cacheWriteTokens: written } : {}),
    outputTokens: usage?.output_tokens ?? 0
  };
}

/** What the API says of a cut-off answer, in the words the loop already knows from OpenAI. */
function incompleteOf(stopReason: Message["stop_reason"]): string | undefined {
  if (stopReason === "max_tokens") return "max_output_tokens";
  if (stopReason === "refusal" || stopReason === "model_context_window_exceeded" || stopReason === "pause_turn") return stopReason;
  return undefined;
}

const SUPPORTED_KEYWORDS = new Set(["type", "properties", "required", "additionalProperties", "items", "enum", "const", "anyOf", "allOf", "$ref", "$defs", "definitions", "description", "title", "format"]);

/**
 * What Anthropic's strict tool use would refuse in a tool's schema (no numeric or length limits, no
 * recursion, every object closed), in the terms our schemas are written in: every object lists all
 * its properties as required. Empty when the schema passes.
 */
export function strictSchemaProblems(schema: JsonSchema, where = ""): string[] {
  const problems: string[] = [];
  const at = (path: string): string => (where ? `${where}.${path}` : path);
  const here = where || "the schema";
  for (const key of Object.keys(schema)) if (!SUPPORTED_KEYWORDS.has(key)) problems.push(`${here}: ${key} is not supported`);
  const type = schema.type;
  const isObject = type === "object" || (Array.isArray(type) && type.includes("object"));
  if (isObject) {
    if (schema.additionalProperties !== false) problems.push(`${here}: an object needs additionalProperties: false`);
    const properties = (schema.properties ?? {}) as Record<string, JsonSchema>;
    if (!Array.isArray(schema.required)) problems.push(`${here}: an object needs required`);
    else for (const name of Object.keys(properties)) if (!schema.required.includes(name)) problems.push(`${here}: required misses ${name}`);
    for (const [name, property] of Object.entries(properties)) problems.push(...strictSchemaProblems(property, at(`properties.${name}`)));
  }
  if (schema.items && typeof schema.items === "object") problems.push(...strictSchemaProblems(schema.items as JsonSchema, at("items")));
  for (const key of ["anyOf", "allOf"] as const) {
    const options = schema[key];
    if (Array.isArray(options)) options.forEach((option, i) => problems.push(...strictSchemaProblems(option as JsonSchema, at(`${key}.${i}`))));
  }
  const defs = schema.$defs as Record<string, JsonSchema> | undefined;
  if (defs) {
    for (const name of recursiveDefs(defs)) problems.push(`${here}: $defs.${name} is recursive`);
    for (const [name, body] of Object.entries(defs)) problems.push(...strictSchemaProblems(body, at(`$defs.${name}`)));
  }
  return problems;
}

/** A 400 for the strict tools' grammar: too large, too many unions or strict tools (Anthropic's words). */
export function strictGrammarRefused(error: unknown): boolean {
  return error instanceof Anthropic.APIError && error.status === 400 && /compiled grammar is too large|too many parameters with union types|too many strict tools/i.test(error.message);
}

/** The Anthropic Messages API behind the LlmClient seam. */
export class AnthropicClient implements LlmClient {
  readonly name: string;
  /** warm1: Anthropic's own API only (no `baseURL`). */
  readonly warms: boolean;
  private readonly create: CreateMessage;
  private readonly warm: CreateMessage;
  /**
   * Per tool list (its JSON's hash): how many tools may go strict, after Anthropic refused more as
   * too large a grammar (llm1: the worker's 21 tools with build and sub-agent tools; the size that
   * passes is not documented). Halved per refusal and kept for the process, so every later request
   * with the list sends the same tools.
   */
  private readonly strictCaps = new Map<string, number>();

  constructor(private readonly options: AnthropicClientOptions) {
    if (!options.apiKey && !options.create && !options.baseURL) {
      throw new Error("AnthropicClient needs an API key");
    }
    if (options.reasoningEffort === "none") {
      throw new Error("Claude models have no reasoning effort none: they think adaptively; low is the least");
    }
    this.name = `${ANTHROPIC_PROVIDER}:${options.model}`;
    this.warms = !options.baseURL;
    if (options.create) {
      this.create = options.create;
      this.warm = options.warm ?? options.create;
    } else {
      const sdk = new Anthropic({ apiKey: options.apiKey || "none", ...(options.baseURL ? { baseURL: options.baseURL } : {}), maxRetries: options.maxRetries ?? 4, timeout: options.timeoutMs ?? 600000 });
      // Streamed and gathered: a long answer must not run into the HTTP timeout of a plain request.
      this.create = (body, requestOptions) => sdk.messages.stream(body, requestOptions).finalMessage();
      // warm1: no answer comes, so no stream is needed, and `max_tokens: 0` is refused with one.
      this.warm = options.warm ?? ((body, requestOptions) => sdk.messages.create({ ...body, stream: false }, requestOptions));
    }
  }

  private toolsKey(tools: readonly ToolDefinition[]): string {
    return createHash("sha256").update(JSON.stringify(tools)).digest("hex");
  }

  /** The strict cap for a tool list, when Anthropic refused its grammar before. */
  strictCap(tools: readonly ToolDefinition[]): number | undefined {
    return this.strictCaps.get(this.toolsKey(tools));
  }

  buildRequest(request: LlmRequest): MessageCreateParamsBase {
    const { reasoningEffort, thinkingDisplay } = this.options;
    const tools = toTools(request.tools, this.strictCap(request.tools));
    return {
      model: this.options.model,
      max_tokens: this.options.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
      ...(request.system ? { system: [{ type: "text" as const, text: request.system, cache_control: CACHE }] } : {}),
      messages: toMessages(request.items),
      ...(tools.length > 0
        ? {
            tools,
            // One call per answer unless asked otherwise: the model sees each result before it decides the next step.
            tool_choice: request.toolChoice === "none" ? { type: "none" as const } : { type: "auto" as const, ...(request.parallelToolCalls ? {} : { disable_parallel_tool_use: true }) }
          }
        : {}),
      cache_control: CACHE,
      thinking: { type: "adaptive", ...(thinkingDisplay ? { display: thinkingDisplay } : {}) },
      ...(reasoningEffort && reasoningEffort !== "none" ? { output_config: { effort: reasoningEffort } } : {})
    };
  }

  async complete(request: LlmRequest): Promise<LlmResponse> {
    if (request.warmOnly) return this.keepWarm(request);
    let message: Message;
    for (;;) {
      const body = this.buildRequest(request);
      try {
        message = await this.create(body, request.signal ? { signal: request.signal } : {});
        break;
      } catch (error) {
        const strict = (body.tools ?? []).filter((tool) => (tool as Tool).strict).length;
        // The grammar of the strict tools refused (nothing billed): half of them strict, then again.
        if (strictGrammarRefused(error) && strict > 0) {
          this.strictCaps.set(this.toolsKey(request.tools), Math.floor(strict / 2));
          continue;
        }
        throw new Error(`Anthropic request failed: ${this.describe(error)}`);
      }
    }
    const incomplete = incompleteOf(message.stop_reason);
    return {
      items: fromContent(message.content ?? []),
      usage: usageOf(message),
      ...(incomplete ? { incomplete } : {})
    };
  }

  /**
   * warm1: the request as `complete` would send it, every byte of its cached start the same, but with
   * `max_tokens: 0`: the API reads the cache up to the request's marks, renews their 5 minutes and
   * answers nothing. What it read (and wrote, where an entry was gone already) is the usage.
   */
  private async keepWarm(request: LlmRequest): Promise<LlmResponse> {
    if (!this.warms) throw new Error(`${this.name} keeps no cache warm: only Anthropic's own API takes a request of no output`);
    const body: MessageCreateParamsBase = { ...this.buildRequest(request), max_tokens: 0 };
    let message: Message;
    try {
      message = await this.warm(body, request.signal ? { signal: request.signal } : {});
    } catch (error) {
      throw new Error(`Anthropic keep-warm request failed: ${this.describe(error)}`);
    }
    return { items: [], usage: usageOf(message) };
  }

  private describe(error: unknown): string {
    if (error instanceof Anthropic.APIError) {
      return redactSecrets(`${error.status ?? "no status"} ${error.message}`, this.options.apiKey);
    }
    return redactSecrets(error instanceof Error ? `${error.name}: ${error.message}` : String(error), this.options.apiKey);
  }
}
