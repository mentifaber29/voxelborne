# bench4: 24 whole runs with four models and eight hours each

The owner's request of 2026-12-30 (translated): "put the data of the run into my benchmark page so that I can publish it later."

## The runs

24 whole runs started together on one version of the code (that of 29 December 2026), each on a machine and in a world of its own:
"Complete Minecraft", perception `vanilla`, difficulty easy, eight hours at most, hard spawns refused. They were made to finish
the game, not to be fast (the owner's word): no run was stopped by a rule, none was started again. The owner chose how many runs
each model gets by what the models cost.

| Series | Success | Died | Behind the schedule | Minutes of the successes | Median cost | Cost per success |
| --- | --- | --- | --- | --- | --- | --- |
| `claude-haiku-5-5-2026-12-30` | 6 of 17 | 9 | 2 | 169, 226, 229, 229, 359, 363 | $0.66 | $2.04 |
| `claude-sonnet-5-6-2026-12-30` | 3 of 4 | 1 | 0 | 206, 314, 333 | $4.94 | $7.06 |
| `claude-opus-5-6-2026-12-30` | 2 of 2 | 0 | 0 | 173, 296 | $9.50 | $9.50 |
| `claude-fable-5-2-2026-12-30` | 1 of 1 | 0 | 0 | 472 | $40.81 | $40.81 |

Of the ten deaths eight were in the Nether (five at a fortress, by its blazes and wither skeletons), one in the overworld by
drowning on the way back into the stronghold, and one in the End by the dragon's breath. The two runs behind the schedule had no
7 blaze rods when their eight hours were over.

## What was made

- Four series in `guide/benchmarks/data/`, written by `npm run stats -- export` with `--aim finish`. No code and no page changed: the
  first page, the whole runs' page and the model comparison (a new group, "To finish the game, 8 h at most") draw them by themselves.
- By hand: the notes (how the four belong together, and that one, two or four runs carry no rate), the prices of the three models
  that the project's own table does not have, and `pricesAsOf`. All four models' prices were compared with the provider's page on 2026-12-30.

## What was checked

- A script of its own read the raw traces, the runs' `status.json` and `summary.json` and compared them with the files: seeds, outcomes,
  minutes, the minutes of the Nether, the End and the dragon, the deaths, and each run's calls and tokens. No difference in 24 runs.
- All 27 files together: 1,284 runs, none twice, 53 successes, 54 dragons killed. No batch's or bot's name, path or time of day in the new ones.
- The site built and looked at in the browser: the first page, the comparison, the whole runs' page, wide and on a phone's width: no page
  wider than its window, no error in the console.
- `npm run typecheck`, and the whole unit suite (Node 26): 6,487 of 6,495 passed, 4 skipped, 4 failed: the `clean1` digests that
  failed before the round in the same way (`boatMotion.ts`, `cellBiome`, `stepHeights`, `vanillaTick`).

## Open

- The difficulty is in these traces, unlike in those of the series before.
- 17, 4, 2 and 1 runs: the intervals of the four rates overlap widely, so the series do not show which model is better.
- No run has a link to its evidence yet; the recordings are the owner's and not published.
- The two deaths closest to the goal (the drowning and the breath) are looked into apart from this round.
- Nothing is pushed to the public repository, and the site is not published.
