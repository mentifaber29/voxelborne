# Round llm3 (Windows): Gemini natively

The owner, 2026-11-24: go on with the next providers (llm2's record named Gemini as the next
adapter; through OpenRouter it already worked).

## 1. Which API

Google's docs (aistudio.google.com/docs, read 24 November 2026): the Interactions API is "the
recommended interface for all new projects" since June 2026; generateContent is called legacy but
"fully supported". generateContent's docs say exactly what a stateless agent needs (where thought
signatures sit and that they must go back, what the usage counts); the Interactions docs leave the
signature field of a function call step and whether its input count includes the cached tokens
open. Without a key to pin those live, llm3 uses generateContent; the Interactions API can follow.

## 2. What changed

- **`GeminiClient`** (`src/brain/llm/geminiClient.ts`, official `@google/genai` 3.6.1):
  - stateless; Gemini's parts (thoughts, text, function calls, an empty text with a signature) are
    kept as the items' `raw` and go back verbatim, in order, each with its `thoughtSignature`
    (Gemini 3 and 4 answer a missing one on a function call of the current turn with a 400);
  - a turn's function responses together, before anything else of the turn (Gemini wants FC1, FC2,
    FR1, FR2), each with its call's name and Gemini's id when the call had one (Gemini 2.5 may give
    none: such a call gets an id of ours and its response none); a result's images after the
    responses as image parts, which every model takes (images inside a function response need
    Gemini 3);
  - a function call of another provider gets the stand-in signature Gemini's docs name for calls
    it did not write (`skip_thought_signature_validator`);
  - tools as full JSON Schema (`parametersJsonSchema`): the plan condition's recursion is within
    Gemini's rule (the recursive reference in a nullable field and in an array without a minimum);
    mode AUTO, NONE for the compaction summary; no switch exists for one call per answer, so the
    loop runs several in order;
  - effort as `thinkingLevel` (none MINIMAL, low LOW, medium MEDIUM, high HIGH, xhigh and max
    XHIGH; a level a model lacks is the API's 400; Gemini 4 cannot think less than low);
  - usage: `promptTokenCount` (it includes the cached part) plus `toolUsePromptTokenCount` as input,
    `cachedContentTokenCount` as cached, `candidatesTokenCount` plus `thoughtsTokenCount` as output
    (thinking is billed as output);
  - a cut-off answer (`MAX_TOKENS`) is the loop's `max_output_tokens`, any other finish reason
    (`MALFORMED_FUNCTION_CALL`, `SAFETY`, `MISSING_THOUGHT_SIGNATURE`, ...) its name; a blocked prompt
    an answer without items; errors `Gemini request failed: <status> ...`, the key redacted (429 and
    5xx are retried, 400 and 402 not); the abort signal as the SDK's `abortSignal`.
- **Caching**: Gemini's implicit caching (from 2.5, at least 2,048 or 4,096 tokens by model) needs
  nothing in a request and has no key; a request starts with the one before. On Gemini 4 the whole
  previous request is cached only when the new one adds at least 2,050 tokens, else its last 2,050
  are read again at the input price: a small share of our 20K+ requests.
- **Config**: `BRAIN_PROVIDER=gemini`, `GEMINI_API_KEY`, default model `gemini-3.8-flash`. The model
  guard knows the Gemini family too: a `gemini-...` model with `openai` or `anthropic`, or a `gpt-...`
  or `claude-...` one with `gemini`, is named at start.
- **Prices** (defaults, Gemini's pricing page of 24 November 2026, no write price): gemini-3.8-flash
  $0.75 / $0.075 / $3.75 (doubles on 1 January 2027), gemini-3.5-flash-lite $0.30 / $0.03 / $2.50,
  gemini-3.1-flash-lite $0.25 / $0.025 / $1.50, gemini-2.5-flash-lite $0.10 / $0.01 / $0.40 (the one at
  luna's level, an older model). The Gemini 4 models are left out: Carbon's and Argon's double on
  1 December.

## 3. Tests

- `geminiClient.test.ts` (7): parts to items (signatures kept, an id of ours for a call without);
  the contents (parts verbatim, responses together then images then the turn's text, a call
  without Gemini's id answered without one, other providers' items made plain with the stand-in
  signature); the request (system, JSON Schema tools, AUTO and NONE, thinking level, output limit,
  abort signal, no cache key anywhere); usage; a request is a prefix of the next over four turns;
  cut-off, other finish reasons, a blocked prompt, no answer, a 503 retried and a 400 not, the key
  never in a message; no key; every effort's level.
- `config.test.ts` (+1), `clients.test.ts` (+1).
- `npx tsc --noEmit` green; `npm test` 1632 tests, 1629 pass, 2 skipped, 1 fail: the 6g presenter's
  flaky real-time suite again (`the look round ...`), as in llm1 and llm2.

## 4. Not done

- **No live call**: there is no `GEMINI_API_KEY` in `.env`. With one: `BRAIN_PROVIDER=gemini
  BRAIN_MODEL=gemini-2.5-flash-lite npx tsx src/brain/llm/cacheCheck.ts` (and a Gemini 3 or 4
  model: the thought signatures). llm1 showed that a live call finds what the docs do not say.
- `VALIDATED` mode (Gemini's constrained function calls, the counterpart of strict tools) is left
  for after a live check, which would show whether our schemas pass it.
- The Interactions API (section 1).
