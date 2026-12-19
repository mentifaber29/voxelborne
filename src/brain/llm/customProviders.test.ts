// llm4: the owner's own providers (llm-providers.json): the file read and checked, and each format's
// client at the entry's address through its real SDK, against a server of this test.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { LLM_PROVIDERS } from "../config";
import { customClient, pricedClient } from "./clients";
import { type CustomProvider, isLocal, parseCustomProviders, providersFile, readCustomProviders } from "./customProviders";
import type { LlmClient, LlmRequest } from "./types";

const parse = (providers: unknown): Record<string, CustomProvider> => parseCustomProviders({ providers }, "llm-providers.json", LLM_PROVIDERS);

test("llm4: a providers file's entries, each field checked, the key only by its variable's name", () => {
  const entries = parse({
    vllm: { format: "chat", baseUrl: " http://192.168.1.20:8000/v1 ", model: "qwen3-32b" },
    deepseek: { format: "anthropic", baseUrl: "https://api.deepseek.com/anthropic", keyVariable: "DEEPSEEK_API_KEY", model: "deepseek-chat", prices: { "deepseek-chat": { input: 0.28, cachedInput: 0.028, output: 0.42 } } },
    "second-openai": { format: "responses", keyVariable: "OPENAI_SECOND_KEY" },
    "gemini.proxy": { format: "gemini", baseUrl: "https://proxy.example.com", prices: { "gemma4:26b": { input: 0, cachedInput: 0, output: 0, cacheWrite: 0 } } }
  });
  assert.deepEqual(entries.vllm, { name: "vllm", format: "chat", baseUrl: "http://192.168.1.20:8000/v1", model: "qwen3-32b", prices: {} });
  assert.deepEqual(entries.deepseek.prices, { "deepseek-chat": { input: 0.28, cachedInput: 0.028, output: 0.42 } });
  assert.deepEqual(entries["second-openai"], { name: "second-openai", format: "responses", keyVariable: "OPENAI_SECOND_KEY", prices: {} }, "the vendor's own address");
  assert.ok(entries["gemini.proxy"].prices["gemma4:26b"], "a server's model names may have : and /");

  const refused: [unknown, RegExp][] = [
    [{ openai: { format: "chat", baseUrl: "http://h/v1" } }, /"openai" is a built-in provider/],
    [{ Vllm: { format: "chat", baseUrl: "http://h/v1" } }, /"Vllm" is not a provider name/],
    [{ "my box": { format: "chat", baseUrl: "http://h/v1" } }, /"my box" is not a provider name/],
    [{ x: "chat" }, /x must be an object/],
    [{ x: { baseUrl: "http://h/v1" } }, /x\.format must be one of chat, responses, anthropic, gemini, got null/],
    [{ x: { format: "ollama", baseUrl: "http://h/v1" } }, /x\.format must be one of .*got "ollama"/],
    [{ x: { format: "chat" } }, /x\.baseUrl is needed for the chat format/],
    [{ x: { format: "chat", baseUrl: "127.0.0.1:8000/v1" } }, /x\.baseUrl must be an http\(s\) address/],
    [{ x: { format: "chat", baseURL: "http://h/v1" } }, /x: unknown field "baseURL" \(the fields: format, baseUrl, keyVariable, model, prices\)/],
    [{ x: { format: "anthropic", keyVariable: "sk-ant-abc123" } }, /x\.keyVariable must be the name of a variable in \.env/],
    [{ x: { format: "anthropic", model: "" } }, /x\.model must be a text/],
    [{ x: { format: "anthropic", prices: { m: { input: 1, output: 2 } } } }, /x\.prices\.m\.cachedInput must be a number/],
    [{ x: { format: "anthropic", prices: [] } }, /x\.prices must be an object/]
  ];
  for (const [providers, message] of refused) assert.throws(() => parse(providers), message, JSON.stringify(providers));
  assert.throws(() => parseCustomProviders({ vllm: {} }, "f.json", LLM_PROVIDERS), /^Error: f\.json: must be \{ "providers"/);
  // The message names the variable, never a key put there by mistake.
  assert.throws(() => parse({ x: { format: "anthropic", keyVariable: "sk-ant-secret-value" } }), (e: unknown) => e instanceof Error && !e.message.includes("sk-ant-secret-value"));
});

test("llm4: no file is no entries; a file that is no JSON says where; the file is found from the working directory", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-llm-providers-"));
  assert.equal(readCustomProviders(path.join(dir, "llm-providers.json"), LLM_PROVIDERS), null);
  const broken = path.join(dir, "broken.json");
  fs.writeFileSync(broken, "{ providers: }");
  assert.throws(() => readCustomProviders(broken, LLM_PROVIDERS), (e: unknown) => e instanceof Error && e.message.startsWith(`${broken}: not JSON`));
  const good = path.join(dir, "good.json");
  fs.writeFileSync(good, JSON.stringify({ providers: { box: { format: "chat", baseUrl: "http://127.0.0.1:1234/v1" } } }));
  assert.deepEqual(Object.keys(readCustomProviders(good, LLM_PROVIDERS) ?? {}), ["box"]);
  assert.equal(providersFile({}), path.resolve("llm-providers.json"));
  assert.equal(providersFile({ BRAIN_PROVIDERS_FILE: good }), good);
  assert.equal(providersFile({ BRAIN_PROVIDERS_FILE: "config/mine.json" }), path.resolve("config", "mine.json"));
  assert.deepEqual(["http://127.0.0.1:8000/v1", "http://localhost:11434", "http://[::1]:1234/v1", "http://192.168.1.20:8000/v1", "https://api.deepseek.com"].map(isLocal), [true, true, true, false, false]);
});

test("llm4: the example file of the repository is a valid providers file", () => {
  const example = readCustomProviders(path.join(__dirname, "..", "..", "..", "llm-providers.example.json"), LLM_PROVIDERS);
  assert.deepEqual(Object.keys(example ?? {}), ["ollama", "ollama-anthropic", "vllm", "deepseek", "second-openai"]);
  assert.equal(Object.values(example ?? {}).every((entry) => !/sk-|AIza/.test(JSON.stringify(entry))), true, "no key in it");
});

/** A server answering each format's request as its API would, recording what came in. */
async function fakeServer(): Promise<{ base: string; seen: { url: string; headers: http.IncomingHttpHeaders; body: Record<string, unknown> }[]; close: () => Promise<void> }> {
  const seen: { url: string; headers: http.IncomingHttpHeaders; body: Record<string, unknown> }[] = [];
  const server = http.createServer((req, res) => {
    let text = "";
    req.on("data", (chunk: Buffer) => (text += chunk.toString()));
    req.on("end", () => {
      const body = JSON.parse(text || "{}") as Record<string, unknown>;
      seen.push({ url: req.url ?? "", headers: req.headers, body });
      const json = (value: unknown): void => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(value));
      };
      if (req.url === "/v1/chat/completions") {
        json({ id: "c1", object: "chat.completion", created: 1, model: body.model, choices: [{ index: 0, message: { role: "assistant", content: "ok" }, finish_reason: "stop" }], usage: { prompt_tokens: 1000, completion_tokens: 20, prompt_tokens_details: { cached_tokens: 800 } } });
      } else if (req.url === "/v1/responses") {
        json({ id: "r1", object: "response", created_at: 1, model: body.model, status: "completed", output: [{ type: "message", id: "m1", role: "assistant", status: "completed", content: [{ type: "output_text", text: "ok", annotations: [] }] }], usage: { input_tokens: 1000, input_tokens_details: { cached_tokens: 800 }, output_tokens: 20, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 1020 } });
      } else if (req.url === "/v1/messages") {
        res.writeHead(200, { "content-type": "text/event-stream" });
        const events: [string, unknown][] = [
          ["message_start", { type: "message_start", message: { id: "msg1", type: "message", role: "assistant", model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 200, cache_read_input_tokens: 800, cache_creation_input_tokens: 0, output_tokens: 1 } } }],
          ["content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }],
          ["content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "ok" } }],
          ["content_block_stop", { type: "content_block_stop", index: 0 }],
          ["message_delta", { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 20 } }],
          ["message_stop", { type: "message_stop" }]
        ];
        res.end(events.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join(""));
      } else if (/^\/v1beta\/models\/[^/]+:generateContent/.test(req.url ?? "")) {
        json({ candidates: [{ content: { role: "model", parts: [{ text: "ok" }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 1000, cachedContentTokenCount: 800, candidatesTokenCount: 20, totalTokenCount: 1020 } });
      } else {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { message: `no ${req.url}` } }));
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return { base: `http://127.0.0.1:${port}`, seen, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

const ASK: LlmRequest = { system: "S", tools: [], items: [{ type: "user", text: "hi" }], cacheKey: "k" };
const PRICE = { input: 1, cachedInput: 0.1, output: 2 };

test("llm4: each format's client goes to the entry's address with its key, is named after the entry and priced at its price", async () => {
  const server = await fakeServer();
  try {
    const cases: { format: CustomProvider["format"]; baseUrl: string; path: RegExp; key: (h: http.IncomingHttpHeaders) => unknown }[] = [
      { format: "chat", baseUrl: `${server.base}/v1`, path: /^\/v1\/chat\/completions$/, key: (h) => h.authorization },
      { format: "responses", baseUrl: `${server.base}/v1`, path: /^\/v1\/responses$/, key: (h) => h.authorization },
      // The Anthropic SDK 1.x sends the key as a bearer token.
      { format: "anthropic", baseUrl: server.base, path: /^\/v1\/messages$/, key: (h) => h["x-api-key"] ?? h.authorization },
      { format: "gemini", baseUrl: server.base, path: /^\/v1beta\/models\/m-1:generateContent$/, key: (h) => h["x-goog-api-key"] }
    ];
    for (const c of cases) {
      const entry: CustomProvider = { name: `my-${c.format}`, format: c.format, baseUrl: c.baseUrl, keyVariable: "MY_KEY", prices: { "m-1": PRICE } };
      const client = customClient(entry, "sk-my-test-key", "m-1");
      assert.equal(client.name, `my-${c.format}:m-1`);
      assert.equal(client.selfPriced, true);
      const answer = await client.complete(ASK);
      const request = server.seen.at(-1);
      assert.ok(request && c.path.test(request.url), `${c.format}: ${request?.url}`);
      const key = String(c.key(request.headers));
      assert.ok(key === "sk-my-test-key" || key === "Bearer sk-my-test-key", `${c.format}: the entry's key, got ${key}`);
      assert.equal(request.body.model ?? "m-1", "m-1");
      assert.deepEqual(answer.items.filter((item) => item.type === "assistant_text").map((item) => (item.type === "assistant_text" ? item.text : "")), ["ok"]);
      assert.deepEqual([answer.usage.inputTokens, answer.usage.cachedInputTokens, answer.usage.outputTokens], [1000, 800, 20], c.format);
      // 200 uncached at $1, 800 cached at $0.10, 20 out at $2 per million.
      assert.ok(Math.abs((answer.usage.costDollars ?? -1) - (200 * 1 + 800 * 0.1 + 20 * 2) / 1e6) < 1e-12, `${c.format}: ${answer.usage.costDollars}`);
    }
    // A server without a key, on this machine, without a price: it costs nothing.
    const free = customClient({ name: "box", format: "anthropic", baseUrl: server.base, prices: {} }, "", "m-2");
    assert.equal((await free.complete(ASK)).usage.costDollars, 0);
    assert.equal(free.selfPriced, true);
  } finally {
    await server.close();
  }
});

test("llm4: the entry's price wins over the inner client's cost; elsewhere without a price the call is the settings' to price", async () => {
  const inner = (costDollars?: number, selfPriced = false): LlmClient => ({
    name: "compatible:m",
    ...(selfPriced ? { selfPriced } : {}),
    complete: async () => ({ items: [], usage: { inputTokens: 1_000_000, cachedInputTokens: 0, outputTokens: 0, ...(costDollars !== undefined ? { costDollars } : {}) } })
  });
  assert.equal((await pricedClient("box:m", inner(0, true), PRICE, true).complete(ASK)).usage.costDollars, 1, "a price for a local server counts");
  assert.equal((await pricedClient("box:m", inner(), null, true).complete(ASK)).usage.costDollars, 0);
  const remote = pricedClient("vllm:m", inner(), null, false);
  assert.equal("costDollars" in (await remote.complete(ASK)).usage, false);
  assert.equal(remote.selfPriced, undefined, "the settings' price counts, or the model is unpriced");
  assert.equal(pricedClient("x:m", inner(0.5, true), null, false).selfPriced, true, "an inner client that says its cost");
});
