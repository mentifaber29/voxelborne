# bench6: the fastest finishes of all runs in one table

The owner's request of 2026-12-30 (translated): "Should the two fastest runs of the batch not stand out a little more on the
benchmark page, so that it at least says somewhere how fast they were? Under the 'how fast can it finish' point, or wherever it
makes sense?"

## The case

The first page answered "How fast can it finish the game?" with the runs of the search for a fast run alone (bench3). The two
fastest runs of 30 December 2026 were made to finish the game, with eight hours to do it in, and took 2 h 49 min
(claude-haiku-5-5) and 2 h 53 min (claude-opus-5-6): the second and the fifth fastest finish of all runs on the pages. That stood
only in their rows on the whole runs' page.

## The change

- A table of the ten fastest finishes stands first under "How fast can it finish the game?" (`BenchmarkFastest.vue`,
  `fastestFinishes` in `src/stats/benchmark.ts`): the time, linked to the run's row, a video where the run has one, model, day,
  what the run was made for with its limit, and cost. The runs of the newest day on the pages are marked, so the mark moves on with
  the next batch by itself.
- It mixes the runs made to finish the game with those of the search for a fast run, which bench3 keeps apart. That holds for rates
  and comparisons. A single finish is a time on the clock whatever the run was made for, no rate stands in the table, and the text
  under it says that most runs take longer.
- The first page's table of series says the fastest finish under the median, where a series has more than one.
- `guide/benchmarks/fast-runs.md` leads to the table.

## Checks

- A unit test for the order: successes only, the newer of two equally fast ones first, all series together.
- The typecheck, the tests of the statistics and of the guide, the site built, and the page looked at wide and at a phone's width:
  each link of the two tables leads to a row that is there.
