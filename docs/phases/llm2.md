# Round llm2 (Windows): OpenRouter and local models through Chat Completions

The owner, 2026-11-24, after llm1's Claude runs: "you can already go on with the next providers
in parallel, claude more or less works already". The comparison of llm1
(section 5 there) had named the next step: OpenRouter and local models, then Gemini.

## 1. What changed

- **`ChatClient`** (`src/brain/llm/chatClient.ts`) on OpenAI's Chat Completions, the format nearly
  every other provider and every local server speaks, through the `openai` SDK with a base URL
  (no new dependency):
  - stateless; the items of one answer are one assistant message (text, calls); a tool result is a
    tool message with text only (most servers take no image there), its images follow the run of
    tool messages as a user message; a request starts with the one before (a test over four turns);
  - `BRAIN_PROVIDER=openrouter` (`OPENROUTER_API_KEY`, `BRAIN_MODEL` an OpenRouter id such as
    `anthropic/claude-haiku-5-5`):
    - the cache key as `session_id` and `prompt_cache_key`: OpenRouter keeps a conversation on the
      same provider (sticky routing), so on its cache;
    - Claude models (`anthropic/...`) cache only where asked: the cache mark on the system text and
      the top-level automatic one, as the Anthropic client; Gemini, OpenAI, DeepSeek and the others
      cache by themselves;
    - strict tools only for OpenAI models (`openai/...`): Claude's strict mode refuses our recursive
      plan schema and has its own limits (llm1); the handlers check the arguments of the others;
    - `parallel_tool_calls` (false unless the request allows several), `max_completion_tokens`
      32000, `reasoning.effort` when set (`none` too);
    - the reasoning details of an answer (Claude's thinking with its signature, Gemini's) go back
      unchanged in their turn; the reasoning text is a note in the trace;
    - the usage: every input token (`prompt_tokens`), the cached ones, the written ones, and the
      dollars OpenRouter charged (`usage.cost`), which the ledger counts as they are;
    - an error in a 200 answer (OpenRouter passes upstream errors so) is a failure with its code,
      so a 429 or 5xx is retried as any.
  - `BRAIN_PROVIDER=compatible` (`BRAIN_BASE_URL`, `BRAIN_MODEL` the server's model name,
    `BRAIN_API_KEY` only for a server that wants one): Ollama, LM Studio, vLLM, llama.cpp or a paid
    API in the same format. Only the common fields: no strict, no parallel flag (some vLLM parsers
    refuse `parallel_tool_calls: false`), no output limit unless set (a local model's context may be
    small), `reasoning_effort` when set. Reasoning a server returns (`reasoning`,
    `reasoning_content`) is a note only. A server on this machine (localhost, 127.0.0.1, ::1) costs
    $0 in the ledger; its prefix cache needs only that a request starts with the one before.
- **`LlmUsage.costDollars`** (optional): what the provider says a call cost. `costOf` counts it
  instead of the price table when given, so OpenRouter's models need no price there, and an
  Ollama model (whose name has a `:`, which the settings refuse as a price key) counts $0.
- **Config**: `BRAIN_PROVIDER` takes `openrouter` and `compatible`; both need `BRAIN_MODEL`;
  `compatible` needs an http(s) `BRAIN_BASE_URL`; the model-name guard of llm1 stays for `openai` and
  `anthropic` only (OpenRouter's ids name every family).
- **`cacheCheck.ts`** says for a local server that it reports no cached tokens instead of failing.

## 2. Tests

- `chatClient.test.ts` (9): an answer to items (reasoning details for replay, a local server's
  reasoning a note, a refusal); the messages (one assistant message a turn, reasoning details back
  to their provider only, images after the tool messages, other providers' items made plain, no
  empty turn); OpenRouter's request for Claude (cache marks, session id, cache key, parallel flag,
  output limit, effort, no strict), for OpenAI (strict) and Gemini (no marks); a local server's
  request (only the common fields) and its $0; a request is a prefix of the next for both; a cut-off
  answer, an error in a 200 body, a 429 and a failed fetch classified for the retry, the key never
  in a message; no base URL, no OpenRouter key.
- `config.test.ts` (+1), `clients.test.ts` (+1), `budget.test.ts` (+1: a reported cost counts,
  with or without a price, a local $0 over a price).
- `npx tsc --noEmit` green; `npm test` 1623 tests, 1620 pass, 2 skipped, 1 fail: the 6g presenter's
  real-time suite again (`the look round ...`), flaky as in llm1, here with a z1 run and Ollama on
  the machine.

## 3. Live

- **Ollama** (installed on the PC, 0.24.0, `gemma4:26b` already pulled; started only as a server
  for the check, nothing downloaded): `cacheCheck.ts` with `BRAIN_PROVIDER=compatible
  BRAIN_BASE_URL=http://127.0.0.1:11434/v1 BRAIN_MODEL=gemma4:26b`: call 1 113.7 s (loading the
  model into the GPU), 10,389 input tokens, called `observe`; call 2 0.44 s with 10,414 input tokens
  (the server reused the start), answered "ready"; $0 each.
- **An eval run with it** on server 9 (the owner's word: server 9 for the checks), `t2-stone-pickaxe`,
  vanilla, `gemma4:26b`: timeout after 900 s without the stone pickaxe, no death, 31 calls, 707,655
  input tokens (the server counts no cached ones), 28,966 out, $0. The way worked without one
  transport error: plans stored, programs run, results read. The model is too weak for the loop:
  it called tools that do not exist (`update_panemapping`, `run_person_action`, `mclist`), wrote a
  `done_when` as a JSON text (no strict mode here: the handler refused it, the next call was right),
  programs with type and syntax errors, went under water for stone and could not place its table
  there; one answer took 289 s. A local model for this agent needs to be stronger (or the provider
  of a strict mode, which Ollama does not document).
- **OpenRouter**: not run, there is no `OPENROUTER_API_KEY`.

## 4. Not done, next

- An OpenRouter run needs the owner's key in `.env`; then `cacheCheck.ts` with
  `BRAIN_PROVIDER=openrouter BRAIN_MODEL=anthropic/claude-haiku-5-5` (Claude's marks) and an
  `openai/` model (strict tools through OpenRouter, not seen yet).
- `tool_choice: none` (the compaction summary) is not on Ollama's list of supported fields; a model
  that calls a tool there gives no summary, and the compaction goes on with "no summary".
- **Gemini** natively (implicit caching, thought signatures) is the next adapter; through OpenRouter
  it works now.
