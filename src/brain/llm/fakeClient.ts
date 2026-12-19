import type { ConversationItem, LlmClient, LlmRequest, LlmResponse, LlmUsage } from "./types";

export interface FakeCall {
  name: string;
  /** Sent as JSON. */
  args?: unknown;
  /** Sent as they are, for testing arguments that are not valid JSON. */
  rawArguments?: string;
}

/** What one scripted answer contains. */
export interface FakeAnswer {
  text?: string;
  calls?: FakeCall[];
  /** Becomes an opaque item with this note, like a reasoning item with a summary. */
  reasoning?: string;
  usage?: Partial<LlmUsage>;
  incomplete?: string;
}

/** A fixed answer, or one computed from the request (to look at the last tool result, say). */
export type FakeTurn = FakeAnswer | ((request: LlmRequest) => FakeAnswer | Promise<FakeAnswer>);

export const FAKE_PROVIDER = "fake";

/** Shorthand for an answer that makes one tool call. */
export function callTool(name: string, args: unknown = {}, extra: Omit<FakeAnswer, "calls"> = {}): FakeAnswer {
  return { ...extra, calls: [{ name, args }] };
}

/** The output of the most recent tool result in a request, for turns that react to it. */
export function lastToolResult(request: LlmRequest): string {
  for (let i = request.items.length - 1; i >= 0; i--) {
    const item = request.items[i];
    if (item.type === "tool_result") return item.output;
  }
  return "";
}

/**
 * A scripted LLM for tests: answers each request with the next turn of the script and
 * keeps a copy of every request it got. Running past the end of the script throws.
 */
export class FakeLlmClient implements LlmClient {
  readonly name = "fake:scripted";
  readonly requests: LlmRequest[] = [];
  /** warm1: the `warmOnly` requests, apart from the script's turns (they use none). */
  readonly warmRequests: LlmRequest[] = [];
  readonly warms: boolean;
  private nextCall = 1;
  private turn = 0;

  constructor(
    private readonly script: FakeTurn[],
    options: { warms?: boolean } = {}
  ) {
    this.warms = options.warms === true;
  }

  get turnsUsed(): number {
    return this.turn;
  }

  async complete(request: LlmRequest): Promise<LlmResponse> {
    if (request.signal?.aborted) throw new Error("request aborted");
    if (request.warmOnly) {
      if (!this.warms) throw new Error("fake LLM got a warmOnly request although it does not warm");
      this.warmRequests.push({ ...request, items: request.items.map((item) => ({ ...item })) });
      return { items: [], usage: { inputTokens: 1000, cachedInputTokens: 1000, outputTokens: 0 } };
    }
    // A snapshot: the loop keeps appending to its own list.
    this.requests.push({ ...request, items: request.items.map((item) => ({ ...item })) });
    const step = this.script[this.turn];
    if (step === undefined) {
      throw new Error(`fake LLM script exhausted after ${this.script.length} turns`);
    }
    this.turn += 1;
    const answer = typeof step === "function" ? await step(request) : step;

    const items: ConversationItem[] = [];
    if (answer.reasoning !== undefined) {
      items.push({ type: "opaque", raw: { provider: FAKE_PROVIDER, item: { reasoning: answer.reasoning } }, note: answer.reasoning });
    }
    if (answer.text !== undefined) {
      items.push({ type: "assistant_text", text: answer.text });
    }
    for (const call of answer.calls ?? []) {
      items.push({
        type: "tool_call",
        callId: `call_${this.nextCall++}`,
        name: call.name,
        arguments: call.rawArguments ?? JSON.stringify(call.args ?? {})
      });
    }
    return {
      items,
      usage: { inputTokens: 1000, cachedInputTokens: 0, outputTokens: 100, ...answer.usage },
      ...(answer.incomplete ? { incomplete: answer.incomplete } : {})
    };
  }
}
