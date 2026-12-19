# Round llm4 (Windows): own providers

The owner, 2026-11-24: build the use of own LLM models as providers, before the live checks of
OpenRouter and Gemini. Asked what that means, the owner picked own provider entries: a file with
any number of providers (name, API format, address, key variable, models and prices), one picked
per run with `BRAIN_PROVIDER=<name>`. Before, `compatible` took one server per run from
`BRAIN_BASE_URL`, only in the Chat Completions format, and a model name with `:` (`gemma4:26b`)
could not get a price in the dashboard.

## 1. What changed

- **The file** (`llm-providers.json` beside `.env`, from the working directory as `.env` is;
  `BRAIN_PROVIDERS_FILE` names another; not in git, `llm-providers.example.json` is):
  `{ "providers": { "<name>": { "format", "baseUrl", "keyVariable", "model", "prices" } } }`,
  read and checked in `src/brain/llm/customProviders.ts`:
  - `format`: `chat` (Chat Completions), `responses` (OpenAI's Responses API), `anthropic` (the
    Messages API) or `gemini` (generateContent): the clients of llm1 to llm3, nothing new on the
    wire;
  - `baseUrl`: needed for `chat`; for the others the vendor's address unless set (a second OpenAI
    account, a proxy, an Anthropic-compatible API such as DeepSeek's);
  - `keyVariable`: the name of the variable in `.env` that holds the key; the file holds no key
    (a key put there by mistake is refused as no variable name, and not echoed); without one the
    server takes none;
  - `model`: the model without `BRAIN_MODEL`;
  - `prices`: by the server's model name, `:` and `/` allowed, as the settings' prices (with
    `cacheWrite`);
  - names: lowercase letters, digits, `-`, `_`, `.`; a built-in provider's name is refused, an
    unknown field too (`baseURL` for `baseUrl`), each with the entry and field named.
- **Config** (`src/brain/config.ts`): a `BRAIN_PROVIDER` that is no built-in provider is looked up
  in the file, read only then (a broken file never touches a built-in run); an unknown name lists
  the file's entries. The entry's key variable is needed when named (`brain agent needs
  DEEPSEEK_API_KEY in .env (BRAIN_PROVIDER=deepseek, from <file>)`), its model or `BRAIN_MODEL`;
  no model-family guard (the server decides what it serves); effort `none` is refused for the
  `anthropic` format as for Claude. `BrainConfig.custom` carries the entry.
- **Clients** (`src/brain/llm/clients.ts`): `customClient` makes the format's client at the
  entry's address, named `<entry>:<model>` in traces and the ledger. OpenAI's, Anthropic's and
  Gemini's clients took no address before: each has an optional `baseURL` now, and with one no key
  is needed (the SDK gets a stand-in). The built-in clients are made as before: the OpenAI requests
  are still pinned byte for byte (`openaiRequests.test.ts`).
  - Gemini's SDK leaves the API version out at another address (`/v1/models/...`, found by the
    test server): it is set to Google's own `v1beta` there.
  - Anthropic's SDK 1.x sends the key as `Authorization: Bearer`, not `x-api-key`; Ollama and the
    Anthropic-compatible APIs of DeepSeek and others are documented with that token.
- **Costs**: `pricedClient` puts what a call cost at the entry's price into its usage
  (`costDollars`, which the ledger counts as OpenRouter's since llm2), the entry's price before a
  local chat server's 0; without a price a server on this machine costs $0, one elsewhere is priced
  by the settings by its model name, as any model.
  - `LlmClient.selfPriced`: a client whose usage says what each call cost (an entry with a price
    or on this machine, OpenRouter, a local `compatible` server). Such a model needs no price in
    the settings under a dollar limit; before, an OpenRouter or local model stopped `npm run
    agent` at start with "no price" (`Budget.use`, `unpricedModels`).
  - `cli.ts` names the planning step's model with its provider to the budget, as the working
    model: the budget cuts a name at its first `:`, so a bare `qwen3:32b` was `32b`.
  - `src/control/price.ts`: the price parser and `costOf`, shared by the settings and the
    providers file (`budget.ts` still exports `costOf`).
- **Run information**: an eval run's `brain_config` trace names the entry with its format and
  address (`providerFormat`, `providerBaseUrl`), the file may change later; `cacheCheck.ts` prints
  the entry's format and address, and a local entry's server, which counts no cached tokens, gets
  the note instead of a failure.

## 2. Tests

- `customProviders.test.ts` (5): the file's fields and every refusal; no file, a file that is no
  JSON, the file's place; each format through its real SDK against a server of the test (the path
  at the entry's address, the entry's key in its header, the answer, usage and the cost at the
  entry's price; a server here without key and price costs $0); the entry's price before the inner
  client's cost; the example file parses.
- `config.test.ts` (+1), `clients.test.ts` (+1 and `selfPriced` of the chat client), `budget.test.ts`
  (+1: a self-priced model under a dollar limit).
- `npx tsc --noEmit` green; `npm test` 1639 tests, 1637 pass, 2 skipped, none failed (the 6g
  presenter's flaky real-time suite passed this time); the example file's test, written after,
  green on its own.

## 3. Live

Ollama 0.24.0 with `gemma4:26b` (on the PC since llm2; started only as a server for the check,
stopped after, nothing downloaded), `cacheCheck.ts` with `BRAIN_PROVIDERS_FILE` on a file in the
scratchpad:

| Entry | Format, address | Call 1 | Call 2 | Answer |
| --- | --- | --- | --- | --- |
| `ollama` | chat, `http://127.0.0.1:11434/v1` | 13.6 s (model loading), 10,389 in, `observe` | 0.78 s, 10,414 in | ready |
| `ollama-responses` | responses, `http://127.0.0.1:11434/v1` | 0.67 s, 10,389 in, `observe` | 0.45 s, 10,463 in | ready |
| `ollama-anthropic` | anthropic, `http://127.0.0.1:11434` | 0.54 s, 10,389 in, `observe` | 0.61 s, 10,445 in | ready |

All three again with `BRAIN_REASONING_EFFORT=low` (Chat's `reasoning_effort`, the Responses
API's `reasoning`, Anthropic's `output_config.effort` and adaptive thinking): all taken, all
"ready". The anthropic entry with a price of $0.10 / $0.01 / $0.40 in the file: call 1 $0.00106
(10,389 in and 59 out at that price), where the other two, without one, cost $0 on this machine.
Ollama counts no cached tokens in any format.

## 4. A z1 run with Gemma on server 9

The owner, 2026-11-24: a real run with the local model on server 9, about 20 minutes, to see what
it does and whether something fails. `z1-first-100`, vanilla, the `ollama` entry (chat format,
`gemma4:26b`), Ollama with a 64K context (`OLLAMA_CONTEXT_LENGTH=65536`, the model fully on the
GPU, 21 GB), `BRAIN_COMPACT_AT_TOKENS=48000` below it, effort the model's default; capped at 20.5
minutes with `timeout` (the eval has no shorter limit). Trace:
`runs/llm4/2026-11-24_z1-first-100_brain/run-01.jsonl` (not in git).

- **What it did** (11:45 until the end below): a plan of 8 steps to the dragon (the first refused
  for a `done_when` type `entity`, the next right), wood, a wooden pickaxe at 1:00, a stone pickaxe
  at 1:42 (the luna baseline's median: 5.2 min), `gatherFood` for 6 min (2 chickens, a rabbit,
  feathers), a furnace, 65 cobblestone, 5 coal, down to y=40 by `digDown`, iron ore found there
  and saved as a place; no iron mined, no sword (the hint said so at every result), no death.
- **The model**: 30 calls in 11:45, median 4.0 s, the longest 23 s; 888,258 input tokens, the
  largest request 50,304; $0. No transport error. One compaction at 48,497 tokens, at 11:22: its
  save step stored the place, its summary was written, the work went on.
- **Its mistakes, each answered by a tool result**: 9 of 29 tool calls: two ReferenceErrors
  (`iron`, `plans` not defined), a block named `"{name: 'bell'}"`, too few planks for sticks, a log
  or a block no longer there, and twice the full-gear lock on ways into open caves (as meant).
  Several programs did nothing (findBlocks without a result, then conditions), "ok after 0.0 s".
- **The end: the agent process crashed at 11:45.** The 25th program defined `async function
  main() {...}` and called `main();` without `await`: the program returned at once ("ok after
  0.0 s") while `main()` ran on; its `mc.goTo(3473, 41, 15026)` (numbers instead of `{x, y, z}`)
  started 10 ms before the program's end and was refused with `invalid_argument`. Nothing waited
  for `main()`'s promise, so its rejection was unhandled, and Node ends a process on an unhandled
  rejection: programs run in a `vm` context of the agent's own process (`src/body/program.ts`),
  so the whole eval process ended (the trace's last line at 705 s, the crash printed by Node). The
  body stops what a program leaves running (`controller.abort("program ended")`, `body.ts`), but
  a rejection of a promise the program let go still reaches the process. luna's programs await at
  the top level; Gemma's 24 programs before did too.

## 5. The fix: what a program lets go of cannot end the process

The owner: fix it here. In `src/body/program.ts`:

- **The guard**: one `unhandledRejection` listener, set at the first program. A rejected promise
  whose prototype is a program context's own `Promise.prototype` (an async function's promise has
  its realm's, so `main()`'s, a helper's and every `mc` call's of the sandbox) is the program's:
  while it runs, a log line `a call not awaited failed: <error>`, after its end nothing. Any other
  rejection goes Node's way: with no other listener, the agent's case, it is thrown and ends the
  process as before (with one, node:test's, that listener decides, as before).
- **After the end**: a call that is answered, or made, after the program has its outcome never
  returns, so code it let go of goes no further and throws nothing more (before, the next answer,
  the body's "aborted" refusal included, resumed it); its log lines no longer change the reported
  result. The body already stops the action itself (`controller.abort("program ended")`).
- **The model is told**: a call still unanswered when a program ends (ok or error, not a timeout
  or interrupt, where that is the point) gives the line `mc.goTo was still running when the program
  ended (not awaited): it was stopped with the program. Await every mc call, and a function that
  makes them (await main(), not main()).` Before, such a program said "ok after 0.0 s".
- Tests (`program.test.ts`, +2): the line and the stop, in this process; the crash's three shapes
  (main() not awaited failing after the end, a call not awaited failing while the program runs,
  main() failing while the program waits) in a child process, which lives on and gets the log
  lines; and a rejection that is no program's still ends the child. Without the fix the child
  ended as the agent did (`goTo target must be {x, y, z} with finite numbers, got 3473`, Node's
  exit). The test runner counts any unhandled rejection as a failure of its own, so a child
  process is the place to show the process living on.
- `npx tsc --noEmit` green; `program.test.ts` 20 of 20; `npm test` 1642 tests, 1640 pass, 2
  skipped, none failed.

### The run again, with the fix

The owner: run it again. The same setup (`runs/llm4/2026-11-24_z1-first-100_brain`):
`gave_up` after 7:02, no crash, no death, 8 calls, a plan of 7 steps, a wooden pickaxe, no stone
pickaxe yet. No program left a call running this time, so the fix had nothing to do; what ended
the run lies in Ollama:

- **Gemma's tool calls that Ollama could not read**: three times (turns 1, 7 and 8) Ollama logged
  `gemma4 tool call parsing failed ... repair failed to produce valid JSON arguments` on a call of
  `update_plan`: Gemma 4 writes its calls in its own syntax (`call:update_plan{criterion:<|"|>...`,
  `<|"|>` its quote), and Ollama 0.24's parser failed on the plan's nested arguments. Ollama then
  answers with neither a call nor text. The loop takes that as an answer without a tool: after the
  first a reminder, after two in a row the task ends as given up ("stopped calling tools"), as
  meant for a model that stopped. Turn 1's failure was followed by a good call; turns 7 and 8 came
  in a row. The first run had none of these (one answer without a call, followed by a call).
- **A request that ended in HTTP 500 after 5m2s** (turn 4), without a line in Ollama's log; the
  client's retry had the answer 7.4 s later (the call took 310 s in all).

So Gemma through Ollama: fast enough, the protocol right, the agent's programs and compaction
fine; what stops it is the model's own mistakes (the first run) and the tool-call parsing of
Ollama for Gemma 4 (the second). A model whose calls Ollama reads reliably (for example one that
writes calls as JSON) or another server's parser would be the next thing to try.

### Qwen 3.8 instead, on Ollama 0.40

The owner picked `qwen3.8:27b` (Qwen 3.8, 27B dense, tools and thinking, 18 GB) from a
proposal. Ollama 0.24.0 could not pull it (`412: requires a newer version of Ollama`), so with the
owner's word Ollama was updated to 0.40.18 (`OllamaSetup.exe` from ollama.com, signed by Ollama
Inc., installed over 0.24; `gemma4:26b` kept; its autostart was there before). The model fits
fully on the GPU with the 64K context (17 GB).

- **Live check** (`cacheCheck.ts`): call 1 30 s (11,427 tokens, thinking), `observe`; call 2
  0.74 s with 11,423 of 11,466 input tokens read from the cache: Ollama 0.40 reports cached tokens
  in Chat Completions' usage, which 0.24 did not.
- **z1, 20 minutes** (`runs/llm4/2026-11-24_z1-first-100_brain`, the same setup): ran
  to the cap without a crash or death, health and food 20 at the end.
  - 30 calls, median 2.7 s, the longest 12.6 s; 900,298 input tokens, **94.7% read from the
    cache**; the largest request 47,824 tokens (no compaction, just under its 48,000); $0.
  - Ollama: no tool call it could not read, no answer other than 200.
  - What it did: a plan of 8 steps; wood; a stone pickaxe at about 4:09 (luna's median 5.2 min); a
    stone and a wooden sword; looked up the food pack (`recall`) and then used `gatherFood`: 12
    cooked porkchops, 2 cooked chicken, 2 cooked mutton, a smoker; down to y=34 by `digDown`; 7 raw
    iron, 36 raw copper, 174 cobblestone, 2 coal; no iron smelted yet at 20 minutes (luna's median
    for the iron pickaxe: 25 min).
  - Its mistakes, 9 of 30 tool calls, each answered by the tool: a `done_when` type (right at the
    next call), planks miscounted, no stone in sight, too little fuel, no spot for the furnace,
    `digDown` refused on a perch, a dig timeout, twice the full-gear lock on a way into an open
    cave.

Qwen 3.8 through Ollama 0.40 is the first local model that played this agent as meant for 20
minutes: its calls read, its programs mostly right, the cache used, no crash.

## 6. Not done

- The `gemini` format against another address is tested only against the test's server: no
  server here speaks Gemini's API.
- A paid API behind an entry (DeepSeek's Anthropic format, a second OpenAI key) was not run: no
  key for one is in `.env`.
- Entries are not editable in the dashboard; the file is.
