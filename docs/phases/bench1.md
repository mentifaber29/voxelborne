# bench1: a Benchmarks part of the guide's site

The owner's request of 2026-12-29 (translated): the site gets a public Benchmarks part with an entry of its own in the
main navigation, which documents what the agent can do so that others can follow it: whole survival runs to the ender
dragon, models compared, rates of success, durations, cost, the conditions and the evidence. It is to help search
engines and research tools find the project. The data lies on several machines and is filled in later; no result is
invented; nothing is published yet.

## What there was

- `src/stats` keeps one record a run: outcome, minutes, milestones, deaths, the version of the code. It said neither
  the model, nor its effort, nor the seed, nor the tokens by model, so two models' runs could not be told apart in it.
- A batch of the cloud lies in a folder with its traces and `status.json`. A run stopped by the watcher's rule
  (`culled`) or lost with its machine has a status alone.
- The site is VitePress over plain Markdown, which has to read on GitHub too.

## What was made

- **The record says what a comparison needs** (`src/stats/record.ts`, extraction 3): `brain` (model, provider, effort,
  personality), `models` (calls and tokens by model, with the calls whose prompt is over 100,000 tokens apart, for
  a provider with a higher price there), `seed`, `goal`, `difficulty`, `budgetCalls`, `spawnCheck`. A trace now has the
  difficulty in its `run_start`; an older one has not, and the export says so.
- **A series** (`src/stats/benchmark.ts`): a set of runs under one set of conditions, one JSON file in
  `guide/benchmarks/data/`. The check knows every field and refuses any other, so nothing gets out that the format does
  not name. The figures are reckoned from it when the site is built and are written nowhere by hand.
- **The export** (`npm run stats -- export`, `src/stats/benchmarkExport.ts`): stores, traces and folders from any
  number of machines into a series. A run is known by its id, so one that is read twice is there once. Runs under
  different conditions are refused with what differs. Left out and said: runs still going, runs taken up again,
  records that name no model. What was written by hand (evidence, prices, title) stays at the next export.
- **Nothing private gets out**: a run's public id is a hash of the statistics' id, its day is in UTC, and no path, label,
  server, bot's name, commit or time of day is taken. The version of the code is given by hand (`--code`), because a
  commit of the private repository leads nowhere for a reader; the export prints the ones it saw.
- **Five pages** (`guide/benchmarks/`) with four parts of the theme (`guide/.vitepress/theme/benchmarks/`), rendered to
  static HTML at the build. On GitHub each part is a sentence that says where the table is.
- **For search engines and research tools** (`guide/.vitepress/meta.ts`): a description for each page from its own first
  paragraph, canonical links, Open Graph, a site map, structured data (the project; a data set only once there is
  data), `llms.txt`, and the data as `runs.json` and `runs.csv`. What names an address needs `GUIDE_SITE`, which the
  workflow sets. A `robots.txt` was left out: crawlers read only the one at a host's root, which a project page has not.

## How it counts

- Every run that was played to its end counts. A run that never started, or was cut off from outside, does not count and
  is shown apart.
- A run stopped early by its operator's rule is neither a success nor a failure (the owner's word of 2026-12-29: those
  batches were made to find the fastest run, not to measure how often the agent gets there; at first such a run counted
  as a failure). The rate of what is left leans to the good side, since it is slow runs that are stopped. So the series
  has to say the rule, the number of stopped runs stands beside every rate, and the series' section says what the rate
  would be had none of them got there. What they cost is in the cost of a success. A PC's runs are named in a file
  `culled.txt` (their labels) in one of the sources, the cloud's by their `status.json`.
- A rate comes with Wilson's 95 % interval. A series of picked runs has none and is in no comparison.
- Models are compared only where the task and all other conditions and the stop rules are the same.
- A cost per success is shown only when the cost of every counted and every stopped run is known.

## What was checked

- Unit tests: `src/stats/benchmark.test.ts` and the guide's (`src/core/guide.test.ts`: the parts' tags on lines of their
  own, a directory's `index.md` as its route).
- The export, dry, on three traces of real whole runs: the one of 2026-12-17 (Claude Haiku 5.5, 163 minutes) comes to
  $0.41, and the three together are refused, with the seven conditions in which they differ.
- The whole unit suite on the owner's Windows machine: 6,317 of 6,330 passed, 5 skipped, 8 failed. Five of the eight are
  path searches with a time limit that ran beside other work, and passed when run again apart from the suite. Three
  (two of a town's site managers, one of a PowerShell line) fail there on `main` without the round as well.
- The dashboard's own type check, which shares the statistics' types.
- The site built with no data and with made-up data that never was in the repository, and looked at in the browser:
  wide, on a phone's width, light and dark.

## Open

- No series is published: the pages say so. The data comes from the owner's machines. (The first ones came with round bench2.)
- The statistics of before the round name no model. Their traces have to be read again
  (`npm run stats -- backfill <folder>`); a record whose trace is gone cannot be used.
- The budget's own reckoning (`src/control/settings.ts`) has no higher price for long prompts, as before.
- The prices are the project's table's until somebody compares them with the providers' pages (`pricesAsOf`).
- The workflow's `GUIDE_SITE` was tried by setting it by hand, not in a run of the workflow.
