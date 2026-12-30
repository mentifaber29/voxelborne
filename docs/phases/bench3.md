# bench3: the search for a fast run apart, and every success on the Benchmarks pages

The owner's words of 2026-12-29 (translated): "Are all of the 40 or so successful runs I have in the benchmark too?", and "can I
not structure the page more: with all the runs for finding the fastest run it looks as if the end run always failed; can I
have those apart, since they only had a certain aim, speed?"

## What there was

- 18 series with 15 successes. Four series of 96 counted runs were made to finish the game in five hours: 13 did. Fourteen
  series were a search for a run short enough to record as one video: three hours, and in most of them a rule that stopped the slow
  ones. Of their 339 counted runs 2 finished, 184 died and 144 ran out of the three hours; 459 more were stopped. All 18 stood in one
  table, sorted by day, so the page read as if whole runs always failed.
- The successes of the time before, 25 of them, and a comparison of four models were in no series.

## What was made

- **The aim of a series** (`aim` in `src/stats/benchmark.ts`: `finish` or `fast`; `--aim` of the export, `finish` when nobody
  says it). It is checked as every field is, is in the table of all runs beside `selection`, and no comparison mixes the two.
- **A page of its own** (`guide/benchmarks/fast-runs.md`): what is different in that search, the counts of all its versions by model
  with no common rate, and each version with its figures, the rest folded. Its rate is called "Finished within 3 h".
  The page says too that a death is no lack of time: more than half of the counted runs there died.
- **The first page in two parts**, "Can it finish the game?" and "How fast can it finish the game?", under four totals that
  code reckons (`totalsOf`: finished, dragon killed, the fastest success, all runs). Complete series come before picked runs.
- **The whole runs' page** holds the complete series that were made to finish the game, then the dragon kills of the
  development time as picked runs. Its section with a count typed by hand is gone.
- A link to a run opens the folded parts it lies in. The model comparison leaves out a group of one model. The table of
  prices names each price once.
- **Five new series**: 26 dragon kills from 29 November to 13 December 2026 (picked: 25 successes, and one run that ended before
  its way home), and four models of 12 December in the same two worlds, two runs each (one success).

## What was checked

- Unit tests: `src/stats/benchmark.test.ts` (two new) and `src/core/guide.test.ts`; `npm run typecheck`; the site's build.
  The whole unit suite (Node 26): 6,329 of 6,337 passed, 4 skipped, 4 failed: the `clean1` digests that failed before the
  round in the same way (`boatMotion.ts`, `cellBiome`, `stepHeights`, `vanillaTick`).
- A script of its own read the ends of the 34 new runs' raw traces: outcomes and minutes are those of the files. All 23
  files together: 1,260 runs, none twice, 41 successes, 42 dragons killed, no name of a person, batch, path or time of day.
- The starts of the seven picked runs without a seed, read off their traces: set down by command, by day.
- Looked at in the browser, wide and on a phone's width: no page wider than its window; a link to a run in a folded part opens it.

## Open

- Why no rate for the development time: its statistics hold 280 runs that were played to their end, 25 of them successes, but
  they name no model and most of the failed runs' traces are gone. The series' note says these numbers.
- The difficulty of the new series is in no trace: "easy", an eval's default.
- Two runs for each of the four models say next to nothing about which is better; the series' notes say so.
- The project's own price table has no claude-fable-5-2; its series carries the price, read from the provider's page.
