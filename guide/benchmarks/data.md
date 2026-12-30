# Data and evidence

Every figure on these pages is reckoned from data files that you can download, and each run names
what there is to check it by.

## Download

<BenchmarkDownloads>The files are offered on the website, made from those in `guide/benchmarks/data`.</BenchmarkDownloads>

## The evidence for a run

A run can link to any of these:

| Evidence | What it shows |
| --- | --- |
| Video | The run from the bot's view. |
| Recording | The server's recording of the bot, to watch in [ReplayMod](https://www.replaymod.com/) from any angle. |
| Trace | Every model call, program, result, event and check of the run, one record a line. |
| World | The world as the run left it. |
| Report | A written account of the run. |

## Playing a run's world again

The seed of a run stands in its row. This plays the same world with your own model key, which
costs money ([Evals and replays](../evals.md) says what it needs):

```bash
EVAL_WORLD_SEED=<seed> npm run eval -- -s z1-complete-minecraft -a brain
```

The land, the structures and the spawn are the same. Mobs, weather and the model's answers are
not, so it is a second run in the same world and not a repetition.

## The format

`runs.json` holds a list `series`. Each has:

| Field | Meaning |
| --- | --- |
| `id`, `title`, `note` | Its name, and a remark if there is one. |
| `aim` | What its runs were made for: `finish`, to finish the game, or `fast`, to find a [fast run](./fast-runs.md). |
| `selection` | `all`: every run that was started. `selected`: picked runs, without a rate of success. |
| `conditions` | What its runs have in common: scenario, task, agent, model, provider, effort, perception, personality, difficulty, version of the game, whether worlds with a hard spawn were thrown away (`spawnCheck`), limits. |
| `code` | The version of the code that played. |
| `stopRules` | Rules by which runs were stopped early. |
| `prices`, `pricesAsOf` | Dollars per million tokens for each model, and the day they were compared with the provider's page. |
| `runs` | The runs. |

And each run:

| Field | Meaning |
| --- | --- |
| `id` | Eight characters that stay the same for this run. |
| `day` | The day it began, in UTC. |
| `seed` | The seed of its world. |
| `outcome` | How it ended: `success`, `died`, `timeout`, `stage_cut` (behind the schedule), `culled` (stopped early on purpose, by a rule), `budget_exceeded`, `gave_up`, `false_claim`, `agent_error`, `no_credit` (the model's account had no money left), `disconnected`, `interrupted`, `harness_error`. |
| `minutes` | How long it took. |
| `milestones`, `home` | The minute it first reached each [milestone](./whole-runs.md#the-milestones), and the minute it was home. |
| `deaths`, `allowedDeaths` | Each death: minute, kind, what it came from, dimension, and the milestone the run was on its way to. And how many deaths the scenario allows, where it allows any. |
| `models` | For each model its calls and tokens, with `long` for the calls whose prompt was over 100,000 tokens, and `costDollars` where the provider itself said what the calls cost. |
| `evidence` | Links, each with its kind. |

A field that is `null` is not known.

## Adding runs

The files are written from the harness's own [statistics](../evals.md#what-a-run-leaves), never by
hand:

```bash
npm run stats -- export --set my-series --scenario z1-complete-minecraft --model claude-haiku-5-5
```

This writes `guide/benchmarks/data/my-series.json` from the runs on this machine. Runs made on
other machines are named at the end of the command, as their statistics file (`run-stats.jsonl`),
as single traces, or as a folder that holds either:

```bash
npm run stats -- export --set my-series <folder> <run-stats.jsonl>
```

- The command can be given again with more sources. A run that is read twice is in the series
  once.
- Runs made under different conditions are refused, with what differs, so that no series is a
  mixture. `--label`, `--effort`, `--from` and `--to` choose among them.
- `--dry` only says what would be written, and `npm run stats -- --help` lists all options.
- Statistics made before the model was noted in them are read again from the traces:
  `npm run stats -- backfill <folder>`.
- Runs that were stopped on purpose are named to it: the cloud's `status.json` does so by itself;
  for others put a file `culled.txt` into the folder, with the runs' labels, one a line. The rule
  they were stopped by is given with `--stop-rule`.
- `--aim fast` marks a series that looked for a fast run, and `--selected` one of picked runs.
- What a command cannot know is written into the file by hand (`--title`, `--note` and `--code`
  set those three from the command): a remark in `note`, the links in `evidence`, the `prices` of a model that the project's own price list does not have, and
  `pricesAsOf` once the prices were compared with the provider's page.

The site checks each file when it is built, and the build fails at a file that is not in the
format.
