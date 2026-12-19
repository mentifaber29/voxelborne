// warm1: a live check of the keep-alive (src/brain/cacheWarm.ts) against Anthropic's API, without a
// Minecraft server, with the agent's real system prompt and tools.
//
//   BRAIN_PROVIDER=anthropic BRAIN_MODEL=claude-haiku-5-5 npx tsx src/brain/llm/warmCheck.ts
//       the API takes the keep-alive: a request, at once its keep-alive (a read, no output, no write)
//   BRAIN_PROVIDER=anthropic BRAIN_MODEL=claude-haiku-5-5 npx tsx src/brain/llm/warmCheck.ts --wait
//       and it renews the 5 minutes: two conversations side by side, each a request and 9 minutes later
//       its next turn; one gets a keep-alive after 4.5 minutes, the other none. The kept one's next turn
//       must read its start from the cache, the other's must not.
//
// Each conversation has a system prompt of its own (a word before it), so the two share no entry. Costs
// about 2 x 12 K tokens written and read with --wait, half of it without: a fraction of a cent with
// Haiku, about 15 cents with Fable. Exits 1 when a check fails.
import { randomUUID } from "node:crypto";
import { loadBrainConfig } from "../config";
import { SYSTEM_PROMPT } from "../prompt";
import { TOOLS } from "../tools";
import { brainClient } from "./clients";
import type { ConversationItem, LlmClient, LlmRequest, LlmUsage } from "./types";

const WAIT_MS = 270_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const line = (usage: LlmUsage): string => `input ${usage.inputTokens} (read ${usage.cachedInputTokens}, written ${usage.cacheWriteTokens ?? 0}), output ${usage.outputTokens}`;

/** A conversation's first request, answered; and its next turn's request. */
async function opened(llm: LlmClient, label: string): Promise<{ first: LlmRequest; usage: LlmUsage; next: LlmRequest }> {
  const system = `Check ${label} ${randomUUID()}.\n\n${SYSTEM_PROMPT}`;
  const items: ConversationItem[] = [{ type: "user", text: "This is a connection check, not a task. Call observe once; after its result answer with the one word: ready." }];
  const first: LlmRequest = { system, tools: TOOLS, items: [...items] };
  const answer = await llm.complete(first);
  const after = [...items, ...answer.items];
  const calls = answer.items.filter((item) => item.type === "tool_call");
  if (calls.length === 0) after.push({ type: "user", text: "Once more, the one word." });
  for (const call of calls) after.push({ type: "tool_result", callId: call.callId, output: "A connection check: no game here." });
  return { first, usage: answer.usage, next: { system, tools: TOOLS, items: after } };
}

async function main(): Promise<void> {
  const config = loadBrainConfig();
  const llm = brainClient(config);
  const failed: string[] = [];
  const check = (ok: boolean, what: string): void => {
    console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
    if (!ok) failed.push(what);
  };
  console.log(`${llm.name}, effort ${config.reasoningEffort ?? "model default"}, keeps warm: ${llm.warms === true}`);
  if (!llm.warms) {
    console.log("this client keeps no cache warm (only Anthropic's own API does): nothing to check");
    process.exitCode = 1;
    return;
  }

  if (!process.argv.includes("--wait")) {
    const a = await opened(llm, "now");
    console.log(`request:    ${line(a.usage)}`);
    const warm = await llm.complete({ ...a.first, warmOnly: true });
    console.log(`keep-alive: ${line(warm.usage)}`);
    check(warm.items.length === 0 && warm.usage.outputTokens === 0, "the keep-alive answered nothing");
    check(warm.usage.cachedInputTokens > 0 && (warm.usage.cacheWriteTokens ?? 0) === 0, "it read the request's start and wrote nothing");
  } else {
    const [kept, left] = await Promise.all([opened(llm, "kept"), opened(llm, "left")]);
    const startedAt = Date.now();
    console.log(`kept, request: ${line(kept.usage)}`);
    console.log(`left, request: ${line(left.usage)}`);
    console.log(`waiting ${WAIT_MS / 1000} s ...`);
    await sleep(WAIT_MS);
    const warm = await llm.complete({ ...kept.first, warmOnly: true });
    console.log(`kept, keep-alive after ${Math.round((Date.now() - startedAt) / 1000)} s: ${line(warm.usage)}`);
    check(warm.usage.cachedInputTokens > 0 && warm.usage.outputTokens === 0, "the keep-alive read the start, still in the cache after 4.5 minutes");
    console.log(`waiting ${WAIT_MS / 1000} s ...`);
    await sleep(WAIT_MS);
    const [keptNext, leftNext] = await Promise.all([llm.complete(kept.next), llm.complete(left.next)]);
    const seconds = Math.round((Date.now() - startedAt) / 1000);
    console.log(`kept, next turn after ${seconds} s: ${line(keptNext.usage)}`);
    console.log(`left, next turn after ${seconds} s: ${line(leftNext.usage)}`);
    check(keptNext.usage.cachedInputTokens >= 0.9 * kept.usage.inputTokens, "the kept conversation's next turn read its start from the cache, 9 minutes on");
    check(leftNext.usage.cachedInputTokens < 0.5 * left.usage.inputTokens, "the other's did not: its entry was gone after 5 minutes");
  }
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
