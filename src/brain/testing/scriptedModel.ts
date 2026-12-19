// mp1: a scripted model behind HTTP, for runs whose agents are in processes of their own.
//
// A unit test hands its agents a FakeLlmClient. A team over several processes (src/brain/spawn/
// workers.ts) cannot be handed one: each worker process builds its model client from the
// environment, as `npm run agent` does. This is a server in the OpenAI-compatible format on
// 127.0.0.1 (BRAIN_PROVIDER=compatible, BRAIN_BASE_URL its address): every request is answered with
// the one tool call `decide` names. No key, no cost; the real client, retry and budget code run.
import http from "node:http";
import type { AddressInfo } from "node:net";

export interface ScriptedRequest {
  /** The names of the tools the request offers. */
  tools: string[];
  /** The first user message (a task's opening with its "Goal: ..." line, the planning step's "Task: ..."). */
  first: string;
  /** Every user message and tool answer so far, in order. */
  texts: string[];
  /** The latest tool answer, or "" before any. */
  lastTool: string;
  /** How many requests with this first message came before this one. */
  turn: number;
}

export interface ScriptedCall {
  tool: string;
  args: unknown;
}

export interface ScriptedModel {
  /** For BRAIN_BASE_URL. */
  url: string;
  readonly requests: number;
  close(): Promise<void>;
}

interface ChatMessage {
  role: string;
  content: unknown;
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((part) => (typeof part === "object" && part !== null && typeof (part as { text?: unknown }).text === "string" ? (part as { text: string }).text : "")).join("");
  return "";
}

/** `port` 0 (the default): any free one. */
export function scriptedModel(decide: (request: ScriptedRequest) => ScriptedCall | Promise<ScriptedCall>, port = 0): Promise<ScriptedModel> {
  const turns = new Map<string, number>();
  let requests = 0;
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      void (async () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { messages?: ChatMessage[]; tools?: Array<{ function?: { name?: string } }> };
          const messages = body.messages ?? [];
          const said = messages.filter((m) => m.role === "user" || m.role === "tool");
          const first = textOf(messages.find((m) => m.role === "user")?.content);
          const turn = turns.get(first) ?? 0;
          turns.set(first, turn + 1);
          requests += 1;
          const call = await decide({
            tools: (body.tools ?? []).map((t) => t.function?.name ?? ""),
            first,
            texts: said.map((m) => textOf(m.content)),
            lastTool: textOf([...messages].reverse().find((m) => m.role === "tool")?.content),
            turn
          });
          const answer = {
            id: `scripted-${requests}`,
            object: "chat.completion",
            created: Math.floor(Date.now() / 1000),
            model: "scripted",
            choices: [{ index: 0, finish_reason: "tool_calls", message: { role: "assistant", content: null, tool_calls: [{ id: `call_${requests}`, type: "function", function: { name: call.tool, arguments: JSON.stringify(call.args ?? {}) } }] } }],
            usage: { prompt_tokens: 1000, completion_tokens: 20, total_tokens: 1020 }
          };
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify(answer));
        } catch (error) {
          res.writeHead(500, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: { message: error instanceof Error ? error.message : String(error) } }));
        }
      })();
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        url: `http://127.0.0.1:${port}/v1`,
        get requests() {
          return requests;
        },
        close: () =>
          new Promise<void>((done) => {
            server.closeAllConnections?.();
            server.close(() => done());
          })
      });
    });
  });
}
