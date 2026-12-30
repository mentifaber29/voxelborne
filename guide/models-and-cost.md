# Models and cost

Which model plays, how to use another one or a server of your own, and how to keep the spending
in hand.

## Choosing a provider

Two lines of `.env` choose who answers the model calls: `BRAIN_PROVIDER` and the key of that
provider. Only the key of the provider in use is needed.

| `BRAIN_PROVIDER` | Key in `.env` | Model when `BRAIN_MODEL` is empty |
| --- | --- | --- |
| `openai` (the default) | `OPENAI_API_KEY` | `gpt-6-luna` |
| `anthropic` | `ANTHROPIC_API_KEY` | `claude-opus-5-5` |
| `gemini` | `GEMINI_API_KEY` | `gemini-3.8-flash` |
| `openrouter` | `OPENROUTER_API_KEY` | none: name one in `BRAIN_MODEL` |
| `compatible` | `BRAIN_API_KEY`, when the server asks for one | none: name one in `BRAIN_MODEL` |

Two more lines tune it:

- `BRAIN_MODEL` names another model of the provider.
- `BRAIN_REASONING_EFFORT` sets how hard the model thinks: `none`, `low`, `medium`, `high`,
  `xhigh` or `max`. Empty is the model's own default. With `anthropic`, `low` is the least.

The model has to support tool calls: every action of the agent is one.

## A server of your own

`compatible` is any server that speaks OpenAI's chat format, for example Ollama or LM Studio:

```ini
BRAIN_PROVIDER=compatible
BRAIN_BASE_URL=http://127.0.0.1:11434/v1
BRAIN_MODEL=<a model your server has>
```

The agent's container reaches a model server on your PC at the same address. A box that already
runs passes a new address on only after `npm run box:down` and a new start.

For more than one such server, or one that speaks another format, describe them in a file
`llm-providers.json` beside `.env`. Copy `llm-providers.example.json` to start. Each entry has a
name and a format (`chat`, `responses`, `anthropic` or `gemini`), and as needed an address (always
for `chat`), a default model, the name of the variable in `.env` that holds its key (none for a
server that takes no key), and prices (without them a server on your PC costs nothing):

```json
{
  "providers": {
    "my-server": {
      "format": "chat",
      "baseUrl": "http://192.168.1.20:8000/v1",
      "keyVariable": "MY_SERVER_API_KEY",
      "model": "<a model the server has>"
    }
  }
}
```

`BRAIN_PROVIDER=my-server` then picks it. The file holds no key, only the variable's name.

## Smaller models for side jobs

Besides the model that plays, a few short calls do side jobs. Each uses the playing model unless
you name another; a small, fast model is enough for them.

| Setting | Side job |
| --- | --- |
| `BRAIN_ROUTER_MODEL` | Reads each new task once and decides which optional tools it gets, names the knowledge packs for each new step of a plan, decides for whom a chat line is meant, and puts short chat lines into the agent's voice. |
| `BRAIN_PLANNER_MODEL` | Decides whether a task is split among sub-agents. |

## What a run costs

Cost depends on the model and on how long the task runs. Two things help to estimate:

- A short task is a handful of model calls: one short test run took five calls in three and a
  half minutes.
- Most whole runs that finished the game took between three and a half and five hours and 330 to 520
  model calls. What they cost with each model is in the [model comparison](./benchmarks/models.md).
  Every call sends the conversation so far, up to 100,000 tokens before it is compacted
  (`BRAIN_COMPACT_AT_TOKENS`); most of that is read from the provider's prompt cache at a lower
  price.

The dashboard's **Usage** view shows what was spent, by agent, by model and over time.

## The spending limit

Set a limit before a long task: dashboard, **Settings**, **Budget**. It takes a number of tokens,
a number of dollars, or both.

- It is one hard limit over every model call of the agents and of the build pipeline, counted
  since you last reset it, across restarts.
- A task that meets the limit ends as stopped and keeps its plan. Raise the limit or reset the
  count, then start the agent with `--resume` to go on.
- Dollars are counted at the prices in **Settings**, **Prices**. The list has the default models;
  edit it for others. A model without a price is counted in tokens only, so a dollar limit cannot
  stop it: give it a price or a token limit.
- A provider's higher price for a long prompt is counted where the list has it. Claude Haiku 5.5
  costs five times as much in a call whose prompt is over 100,000 tokens, and a conversation
  reaches that length before each compaction: the list has both sets of prices for it. For
  another model with such prices, save the settings once and give the model's entry under
  `prices` in `memory/settings.json` a `long` with the same fields, the prices of a prompt over
  100,000 tokens; without it every call counts at the one price.
- Eval runs are counted in **Usage** and never stopped by the limit: a scenario has a budget of
  its own.

> [!WARNING]
> With no limit set, nothing but the task's own end or your stop ends the spending. A task that
> goes in circles keeps spending until then. Set a limit at your provider as well: that one holds
> even when this project has a bug.

## Checking the prompt cache

A provider whose prompt cache does not work makes every call several times dearer. This check
sends two requests and says whether the second one read its start from the cache. It needs no
Minecraft server and costs a few cents at most:

```bash
npx tsx src/brain/llm/cacheCheck.ts
```

It uses the provider and model of your `.env`.
