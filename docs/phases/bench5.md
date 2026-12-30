# bench5: the newest runs on top, and the texts after the runs of 30 December 2026

The owner's request of 2026-12-30 (translated): "On the benchmark page you can also order the runs so that the newest are on top
and the older ones below. If there are still notes that the bot often dies in its runs: in this batch 50% succeeded, so such notes
should not stand there any more. Look too whether the other docs, the README and so on are all up to date."

## The order

- Series: the newest day first, of one day the one with more counted runs (`byNewest` in `src/stats/benchmark.ts`); before, the
  series with the most runs stood on top. It holds for the first page's table and the whole runs' page. Picked runs stay after the
  complete series (bench3), whatever their day. The versions of the search for a fast run were newest first already.
- The runs of a series: the newest day first (the oldest before). This is the order of `runs.csv` too.
- The model comparison: the comparison with the newest series first, those of the search for a fast run last as before. Within a
  comparison the best rate stays on top.

## The texts

- "Most whole runs still end at their first death" is gone from the README, the guide's first page and Evals and replays. In its
  place stands the measured figure: 12 of 24 whole runs of the newest measurement finished the game, with four Claude models and
  eight hours a run. The models are named with it, because the rate is theirs: 6 of 17 with the smallest, 6 of 7 with the other
  three, and no such series was made with the default model.
- The count of dragon kills is that of the Benchmarks pages: at least 54 as of 30 December 2026 (at least 40 as of 17 December before).
- What a finished whole run takes, from the 53 runs on the pages: half of them between 213 and 304 minutes and between 331 and 515
  model calls (the guide said four to five hours and some 500 calls).
- Runs in the cloud: the machines taken away are those of two early batches; of the 24 runs on ordinary machines none was cut off.
- The README leads to the Benchmarks pages. About 140 scenarios (141; 130 before). `AGENTS.md`: the status, the known gap of the
  whole run with its figures, the counts of files and tests, the pages' order.
- Data and evidence names all that is written into a series' file by hand.
- Left as they are: the warnings that the agent digs, fights and dies in the user's world and changes it (a warning about the
  world, not about its skill), "Expect deaths" for the warden and the ancient city, and Troubleshooting's "It died".

## What was checked

- The README and every page of the guide were read, with the code's changes since the last full comparison (pub5, 19 December)
  beside them: in the commands, the dashboard, the chat and the settings only mode13 changed what a user sees since, and its pages
  were changed with it. The setup skill was not read again; its test holds its commands, settings and paths, and nothing it names changed.
- A unit test for the three orders; the guide's tests (commands, settings, links); the site built and looked at in the browser.
- `npm run typecheck`, and the whole unit suite: 6,488 of 6,496 passed, 4 skipped, 4 failed: the `clean1` digests that failed on this
  machine before the round (`docs/phases/bench4.md`).

## Open

- Nothing is pushed or published.
- The project's price list (`DEFAULT_PRICES`) and the default models (`PROVIDER_DEFAULTS`) do not have the three newer models: with one
  of them the dashboard counts tokens and no dollars until a price is set. A decision of the owner's; the guide says it as it is.
