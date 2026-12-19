# Round llm1 (Windows): more than one LLM provider, OpenAI unchanged

The owner, 2026-11-24 (the repository is to become open source later):

> many LLM providers (Anthropic, Google, local models, OpenRouter and so on), not only OpenAI; one
> implementation, the provider chosen per run; nothing lost: answer quality, the token and cost
> overview, the other run information, and above all prompt-cache efficiency to keep costs low.

Asked first whether libraries could do it and how caching works per provider; the comparison went
to the owner (section 5), who said: "Yes, build llm1" (own thin adapters, OpenAI and Anthropic now).

## 1. What changed

- **`BRAIN_PROVIDER`** (`openai` default, `anthropic`): `src/brain/config.ts` reads it with the
  provider's key (`OPENAI_API_KEY` or `ANTHROPIC_API_KEY`) and default model (`gpt-6-luna` or
  `claude-opus-5-5`). The planning step uses the same provider. `BRAIN_REASONING_EFFORT=none` (and
  the planner's) is refused with `anthropic`: Claude always thinks, `low` is the least. A
  `BRAIN_MODEL` or `BRAIN_PLANNER_MODEL` of the other provider (`gpt-...` with `anthropic`,
  `claude-...` with `openai`, say one left in `.env`) is refused at start, not at the first call.
- **One factory** (`src/brain/llm/clients.ts`): `brainClient(config)` and `llmClient(config, model,
  effort)` replace the `new OpenAiClient(...)` of `npm run agent` (cli.ts), the eval's `brain` and
  `director` agents (brainAgent.ts), the planning step (plannerClient.ts), the nav study and the
  8j room itest. With `openai` it makes the very client with the very options of before.
- **`AnthropicClient`** (`src/brain/llm/anthropicClient.ts`, official `@anthropic-ai/sdk` 1.13):
  - stateless like the OpenAI client; Claude's blocks (thinking with its signature, text, tool use)
    are kept as the items' `raw` and go back verbatim and in order; consecutive items of one side
    are one message; a user message's tool results first (the API wants it; the loop already
    answers every call before it adds a line, so nothing moves);
  - strict tools within Anthropic's limits, which the live check found (section 6): a tool goes
    `strict: true` in the list's order while at most 20 tools and 16 union-typed parameters
    (`["string", "null"]`, `anyOf`) are strict; a recursive schema (the plan condition's
    `all`/`any`: `update_plan`, `set_milestones`) never, and goes as it is. When Anthropic still
    refuses the strict tools' grammar as too large (its limit is not documented), the client
    halves the strict tools for that tool list and keeps that for the process, so the list's
    requests stay the same bytes. Tools sent without `strict` are checked by our handlers as any
    arguments are. `strictSchemaProblems` checks a schema against the limits; a test runs every
    tool list we send through it;
  - `disable_parallel_tool_use` unless the request allows several calls, `tool_choice: none` for
    the compaction summary;
  - images (the look tool, the fortress search) as base64 PNG blocks in the user message or the
    tool result; OpenAI's `detail` has no counterpart (Claude reads an image at its size);
  - `thinking: adaptive` always, effort as `output_config.effort`, unset sends none (Claude Opus
    5.5's own default is `medium`); the summary display is an option (off, as OpenAI's summaries are);
  - streamed and gathered (`messages.stream(...).finalMessage()`), so 32K output tokens never run
    into the HTTP timeout; the abort signal goes to the SDK; 4 SDK retries, 10 minutes per request;
  - errors as `Anthropic request failed: <status> ...`, the key redacted: a 429, a 5xx (529
    overloaded) and connection errors match `transientLlmError`, a 400 does not;
  - a stop for `max_tokens` is the loop's known `incomplete: "max_output_tokens"`; `refusal`,
    `model_context_window_exceeded` and `pause_turn` are passed on as `incomplete`.
- **Cache writes in the usage and the dollars**: `LlmUsage.cacheWriteTokens` (optional),
  `ModelPrice.cacheWrite` (optional), `UsageByModel.cacheWriteTokens` (optional, in the ledger once
  a call reported a write). `costOf` prices written tokens at `cacheWrite`, without it at `input`:
  every price of before counts exactly as before. Default prices for `claude-opus-5-5` ($4 / $0.20
  cached / $5 written / $20), `claude-sonnet-5-5` ($2 / $0.10 / $2.50 / $10) and `claude-haiku-5-5`
  ($0.10 / $0.01 / $0.125 / $0.50), Anthropic's list prices of 3 November 2026.
- **The OpenAI client** reads `cache_write_tokens` too, and puts it in the usage only when above 0.
  OpenAI bills writes from GPT-5.6 (1.25x for 30 minutes); whether `gpt-6-luna` is billed so, and
  so whether the ledger's dollars for it missed the extra 0.25x of written tokens, was not checked.
  With the new field the trace's `brain_llm` usage shows it; no default price for luna has a
  `cacheWrite`, so its dollars are as before.
- **A live check**: `npx tsx src/brain/llm/cacheCheck.ts` sends two requests with the agent's real
  system prompt and tools (the second the first plus one turn) and says how much of the second came
  from the cache. A few cents.

## 2. Caching per provider (checked against the docs of 24 November 2026)

| Provider | Automatic? | What a request must say | Price | Usage |
| --- | --- | --- | --- | --- |
| OpenAI | yes, from 1024 tokens | `prompt_cache_key` (routing before GPT-5.6, accounting after) | writes free before GPT-5.6, then 1.25x (30 min) or 2.5x (12 h); reads 0.1x (some 0.05x) | `input_tokens_details.cached_tokens`, `cache_write_tokens` |
| Anthropic | **no** | `cache_control`: per block (up to 4 marks) or top level (moves to the last block) | writes 1.25x (5 min) or 2x (1 h); reads 0.1x, Opus/Sonnet 5.5 0.05x | `input_tokens` is the uncached rest; `cache_creation_input_tokens`, `cache_read_input_tokens` |
| Gemini | yes, implicit from 2.5 (2048-4096 tokens) | nothing; no key; Gemini 4 has no explicit caching | discount on hits | `cachedContentTokenCount` / `total_cached_tokens` |
| OpenRouter | passes the provider's through | Anthropic models need `cache_control`; `session_id` or `prompt_cache_key` keeps the provider | the provider's, 5.5% fee on credits | `cached_tokens`, `cache_write_tokens`, `usage.cost` |
| local servers | their own prefix cache | nothing | free | mostly none |

Our client: one explicit mark on the system text, the top-level automatic mark for the
conversation, both 5 minutes. Measured on 88 z1 runs with their traces still on disk (15,814 model
calls, start to start): median 11.6 s, p90 79 s, p99 272 s, max 618 s; 126 of 15,726 gaps (0.8%)
over 5 minutes, none over an hour; OpenAI served 94.5% of their input from its cache. The 1-hour
mark would make every write 2x instead of 1.25x for those 0.8%.

What the docs say breaks Anthropic's conversation cache once (tools and system stay cached): a
changed `tool_choice` and the first image in a conversation. Measured in the z1-first-100 run of
section 6 (Claude Haiku 5.5), compaction's save step (several calls allowed) read 101,873 of 103,558
input tokens from the cache and its summary (`tool_choice: none`) 103,554 of 104,905: no re-write.
Caches are per model and per workspace; sub-agents with the same system prompt and tools share the
first entry.

## 3. What stays the same for OpenAI

- `src/brain/llm/openaiRequests.test.ts` pins `buildRequest`'s exact JSON (key order included) for
  four cases: a first turn; a whole conversation with images, reasoning items, a foreign item and
  `toolChoice: none`; the save step (several calls, effort, summary, own output limit); a planner
  call without tools. The file was written from 7b40eb1 and committed before any other change.
  `SNAPSHOT_UPDATE=1` rewrites it, for a change that is meant.
- `clients.test.ts`: the factory's OpenAI client builds the same request as one made the old way.
- Without `BRAIN_PROVIDER` the config, the client names (`openai:gpt-6-luna`), the ledger's model
  keys and the eval trace's `brain_config` are as before (`provider` is named there only for
  another provider).

## 4. Tests

- `anthropicClient.test.ts` (12): blocks to items and back; messages per side, verbatim replay,
  tool results first, foreign items made plain; the request's cache marks, tools, choice, thinking,
  effort; usage summed (`input + written + read`); a request is a byte prefix of the next one over
  four turns (what the cache matches); cut-off and refusal; errors redacted and classified for the
  retry; no key, no effort none; every tool list we send within the strict limits, its strict
  tools passing the check, recursive ones not strict, the union count equal to Anthropic's (17 for
  the worker's biggest list without `update_plan`); the grammar refusal halving the strict tools
  (19, 9, 4), kept per list, another list and another 400 untouched.
- `clients.test.ts` (2), `config.test.ts` (+1), `budget.test.ts` (+2: cache-write price, ledger
  rows), `settings.test.ts` (+3 asserts: the optional price kept, a bad one refused),
  `openaiClient.test.ts` (+1: a reported write in the usage, none left out),
  `openaiRequests.test.ts` (1).
- `npm test`: see section 6.

## 5. The comparison the owner got (step 1)

- **Vercel AI SDK** (`ai` 7.x, `@ai-sdk/*`): many providers, usage with cache reads and writes,
  images in tool results, abort, retries. But it is a second translation layer under ours: cache
  marks, effort, `store`/`include` and signatures stay provider options we would write anyway; its
  OpenAI defaults differ (`store` true, parallel calls on, reasoning summary "detailed"); a major
  release can change the request bytes silently (cache hits and eval comparability).
- **pi-ai** (MIT): one API with costs per call; own message format, coarse cache control, the
  package just changed its name.
- **OpenRouter**: one key for hundreds of models, costs per request; a fee and a third party in
  the data path. Fits as one provider behind the OpenAI client (it has a Responses API).
- **LiteLLM**: Python, for us only a proxy container; rather for the pipeline's Python side.
- Picked: own thin adapters behind `LlmClient`, the official SDKs, the bytes in our hands.

## 6. Results

- `npx tsc --noEmit` green.
- `npm test`: 1609 tests, 1607 pass, 2 skipped (as before), 0 fail. A second run after the
  model-name guard: 1606 pass, 1 fail, the 6g presenter's real-time tick test (`lookAt resolves on
  the same tick ...`, src/body/cosmetics.test.ts), which is flaky on untouched 7b40eb1 too (chat1's
  record); its file alone: 20 of 20, then 19 of 20. After the live check's fixes: 1611 tests,
  1608 pass, 2 skipped, 1 fail, again in that real-time suite (`the look round: slow turns ...`
  this time); its file alone again 20 of 20, then 19 of 20.
- The OpenAI snapshot holds on the finished round: the OpenAI path sends what it sent before.

**The live check** (the owner put an `ANTHROPIC_API_KEY` in `.env`, 2026-11-24; no server; about
$0.12 in all):

1. The first call was refused: `tools.1.custom: Invalid schema: Circular reference detected in
   schema definitions: condition -> condition` (`update_plan`'s condition, `all`/`any` of
   conditions). Unit tests could not see it: `strictSchemaProblems` did not follow `$defs` then.
2. Unrolling the recursion (in real plans: 1,116 of 1,324 conditions one level, 206 two, 1 three,
   1 four) was refused as well: "The compiled grammar is too large" from 2 levels on, even for
   `update_plan` alone. Sent without `strict`, the recursive schema passes as it is.
3. Probes with small requests (Claude Haiku 5.5): 21 strict tools: "The maximum number of strict
   tools supported is 20"; the worker's biggest list (its tools, look, sub-agent and build tools):
   "too many parameters with union types (17 ...) (limit: 16 parameters with unions)", and with
   that kept, still "the compiled grammar is too large". Hence the selection and the halving of
   section 1. Every list we send, through the client: the worker's biggest 9 strict of 21 (halved
   once from 19), the director 2 of 3, the talker 4 of 4, the planning step, the navigator and the
   room advisor 1 of 1; the plain worker list (`TOOLS`) 7 of 8, uncapped.
4. `cacheCheck.ts`, one tool round as the loop makes it (call `observe`, its result, the next
   request), the agent's real system prompt and tools (15.7K tokens):

| Model | Call 1 | Call 2 |
| --- | --- | --- |
| Claude Haiku 5.5 (first run, no tool round) | 15,729 in, 15,725 written, 1.9 s, $0.0020 | 15,725 of 15,830 read (99%), 101 written, 0.6 s, $0.00017 |
| Claude Opus 5.5 (first run, no tool round) | 15,725 written, 1.7 s, $0.0787 | 15,725 of 15,743 read, 14 written, 0.7 s, $0.0033 |
| Claude Haiku 5.5, tool round | 15,625 read (tools and system from the run before), `observe` | 15,727 of 15,770 read, 1.0 s, called `finish` |
| Claude Opus 5.5, tool round | 15,625 read, `observe`, 2.0 s, $0.0041 | 15,727 of 15,770 read, 1.8 s, $0.0049, answered "ready" |

   Thinking blocks with their signatures (Opus 5.5 always thinks), a tool call and its result went
   back without a complaint; the second request read everything up to its new turn. A later
   process with the same system prompt and tools reads that start from the cache (call 1 of the
   tool rounds).

**Eval runs on server 9** (the owner's word: server 9, started for it alone; Claude Haiku 5.5, which
costs as `gpt-6-luna`; vanilla perception as the z1 runs of the line):

- `t2-stone-pickaxe`: success in 252 s, 13 calls, 344,363 input tokens of which 308,366 cached
  (89.5%), 35,969 written, 4,285 out, $0.0097 in the ledger (eval part, model `claude-haiku-5-5`,
  written tokens kept). No retry, no refused call, `update_plan` without strict well formed.
- `z1-first-100`: gave up after 61 min, no death: the model called `finish` (success false): "Spawn
  is almost all ocean; land is small and has no reachable iron ...; air limits under water kept
  interrupting every mining program". 87 calls, 4,932,184 input tokens, 4,776,400 cached (96.8%),
  155,602 written, 40,458 out: $0.0875 (the same tokens at luna's prices $0.0836: the write premium
  added 5%); median call 3.3 s, p90 6.1 s. One compaction (section 2: its two requests read the
  conversation from the cache). Firsts: stone pickaxe 11.9 min, coal 29.5, cooked cod 48, raw iron
  60.4. For comparison, luna's 34 vanilla z1 runs since 23 November in their first 100 minutes:
  stone pickaxe in 33 (median 5.2 min), iron pickaxe in 26 (median 25 min), shield in 28; 10 died;
  147 calls on average. One run on an ocean spawn says little of Claude's play; that it gave up
  where luna's runs go on is worth a look with more runs.
- At 3:40-6:03 min of that run gatherFood's legs led onto the seabed (y 47) and goTo did not get the
  bot up from there; the air reflex placed one of the doors early_gear had made (6 times) until it
  swam up. Body code, the same for any model; noted for the coordinator.

## 7. Not done, next

- **More Claude runs**: one z1 run on an ocean spawn; a few on ordinary spots would say how Haiku 5.5
  plays against luna.
- **The dashboard** shows no column for the cache write price: a price added there has none, and
  its written tokens count at the input price (a quarter less than Anthropic bills them). The
  default prices have it; `settings.json` takes it by hand (`"cacheWrite": 5`). The settings file's
  own `prices`, once saved, replace the defaults, so a Claude model needs its price added there.
- **Claude Haiku 5.5** costs $0.50 / $2.50 above 100K prompt tokens; one price cannot say it (the
  loop compacts at 100K).
- **llm2**: OpenRouter and local models (Ollama >= 0.13.3 and LM Studio >= 0.3.29 have a stateless
  `/v1/responses` with tools) through the OpenAI client with a base URL, a switch for the fields a
  local server does not know, `cache_control` for Claude models on OpenRouter. Then Gemini as a
  third adapter (implicit caching, thought signatures).
- the pipeline's Python services (composer, drafter) and the designs through `/v1` still speak OpenAI only.
