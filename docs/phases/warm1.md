# warm1: the cache of a task's conversation kept warm while a tool runs

Round of 2026-12-12, before a comparison of Anthropic's models in the cloud (4 x Haiku 5.5, Sonnet 5.5, Opus 5.5 and
Fable 5.2 in one world). The owner asked whether the cache could be kept warm with a request shortly before the 5
minutes, and whether it would pay; then: "yes, build in the keep-alive and test it".

## The case

Anthropic keeps a cached prompt start 5 minutes from its last use, and offers no other lifetime but 1 hour (whose
writes cost 2x instead of 1.25x on every call). OpenAI's models from GPT-5.6 on keep one 30 minutes at least
(OpenAI's prompt caching guide, read 2026-12-12). A program runs up to 10 minutes; after it the request of an
Anthropic conversation reads nothing and writes the whole conversation again at 1.25x the input price.

The gaps in the 24 whole runs of tobyclara1 (gpt-6-luna, 6,050 model calls; the gap from an answer to the next
request of the same task):

| Gap | Calls | Cache hits there (OpenAI) |
|---|---|---|
| under 1 min | 4,797 | 98.1% |
| 1 to 5 min | 1,038 | 98.5% |
| 5 to 10 min | 190 | 98.9% |
| over 10 min | 1 | 100% |

With Anthropic's 5 minutes the 191 calls after 5 minutes would have written their conversation again: 0.44 M tokens a
run on average. A keep-alive 270 s after each request's start (and after each keep-alive's) would have been 10.6 a run,
reading 0.58 M tokens. At Anthropic's prices (claude-api reference of 2026-11-03: reads $0.01 / $0.10 / $0.20 / $0.20,
5-minute writes $0.125 / $2.50 / $5 / $10 per M tokens):

| Model | Keep-alives cost | Writes saved | Net a run |
|---|---|---|---|
| Haiku 5.5 | $0.01 | $0.05 | $0.04 |
| Sonnet 5.5 | $0.06 | $1.05 | $0.99 |
| Opus 5.5 | $0.12 | $2.10 | $1.99 |
| Fable 5.2 | $0.12 | $4.29 | $4.18 |

## The change

- `src/brain/cacheWarm.ts`: `CacheWarmer`. After a request of the task is answered, a timer for 270 s after that
  request's start (`cacheWarmKnobs.afterMs`): a long answer of Fable takes a minute, and the entry was read at the start.
  When it runs out, the request is sent again as `warmOnly`; the next is counted from the keep-alive's start; three in a
  row at most (`most`), then the cache is left to go (a wait for sub-agents or a build). A request of the task, its end
  and a stop end the row; a keep-alive of an old row on its way starts no further one.
- `LlmRequest.warmOnly` and `LlmClient.warms` (`src/brain/llm/types.ts`). Only a client that `warms` is asked: with
  OpenAI, Gemini and the rest nothing changes, every request as before.
- `AnthropicClient` (`src/brain/llm/anthropicClient.ts`) `warms` towards Anthropic's own API (no `baseURL`): a
  `warmOnly` request is the request `complete` would send, every byte the same, with `max_tokens: 0`, through
  `messages.create` (not streamed: the API refuses `max_tokens: 0` with a stream, and the stream is no part of the
  cached start). It reads the entry, renews its 5 minutes and answers nothing.
- The loop (`src/brain/loop.ts`): `ask` quiets the warmer before each request and hands it the request as sent (the
  conversation before the answer) after it; `stop`, `end` and the end of `run` quiet it. `warm` sends through the loop's
  own client, so the owner's budget (`budgetedClient`) and an eval's ledger (`evalClient`) count it as any call; both
  and `pricedClient` pass `warms` on. Its tokens count in the run's totals (a read costs), its call not (no turn of the
  model). Traced as `brain_warm` (`n`, `ms`, `usage`) and `brain_warm_error`.
- `FakeLlmClient` takes `{ warms: true }` and keeps `warmOnly` requests apart from its script.

No setting: `cacheWarmKnobs.on` is the knob for a measurement. Nothing the model reads changes.

## Checks

- Unit tests: `cacheWarm.test.ts` (4, a clock the test drives: 270 s after the request's start and not its answer; 540,
  810, then none; a request of the task or its end stops the row; a late answer warms at once; a failed keep-alive does
  not end the row; an old row's keep-alive on its way starts none), `loopWarm1.test.ts` (3, the loop with the fake
  client at 40 ms: a program of 400 ms gets three, each the request before it as sent, no turn of the script used, the
  reads counted and the calls not, none after the end; a client that does not warm gets none and a short program none;
  a stop ends them), `anthropicClient.test.ts` (2 more: the keep-alive's body is the request's with `max_tokens: 0` on
  the call that does not stream, the same thinking and effort, and it answers nothing; only the own API warms, a
  failure keeps the key out).
- `npm run typecheck` clean. `npm test`: 5,632 tests, 5,624 pass, 4 skipped; the 4 that fail fail on HEAD without the
  round too (`src/supervisor/` 3, `lavaHandover10z` 1).
- `src/brain/llm/warmCheck.ts` against Anthropic's API with the agent's system prompt and tools (16,460 tokens),
  effort high. At once: Haiku 5.5, Sonnet 5.5, Opus 5.5 and Fable 5.2 each took the keep-alive: it read 16,455 to 16,458
  tokens, wrote 0 and answered 0 tokens.
- `warmCheck.ts --wait` with Haiku 5.5: two conversations side by side, each with a system prompt of its own, a request
  and its next turn 545 s later. The kept one got a keep-alive after 271 s (read 16,459, written 0, output 0), and its next
  turn read 16,459 from the cache and wrote 41 (the new turn). The other one read 0 and wrote 16,494: its entry had gone
  after 5 minutes. So the keep-alive renews the 5 minutes.

## Open

- Not seen in a run with a model yet: the comparison batches in the cloud are the first.
- A call beside the work (chat5, `Brain.beside`) reads the conversation's start too and renews it; the warmer does not
  know of it and may send one keep-alive more than needed (a cent).
- Sub-agents and director workers each warm their own conversation; the planning step, the router, the voice and the
  stuck check's second look are single calls and get none.
- A server of Anthropic's format elsewhere (`llm-providers.json` with a `baseUrl`) gets none.
