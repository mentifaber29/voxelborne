# Benchmarks

How often does an LLM agent finish Minecraft in survival on its own, how long does it take, and
what does it cost? These pages document what Voxelborne has been measured to do: whole runs from
an empty inventory to the ender dragon, models compared under the same conditions, and the
evidence for each run.

## Results

<BenchmarkTotals>The totals are shown on the website, reckoned from the files in `guide/benchmarks/data`.</BenchmarkTotals>

### Can it finish the game?

These runs had one aim, to finish the game, and hours to do it in. The newest stand on top: the
agent changes often, so the older series below describe older versions of it.

<BenchmarkOverview>The table is shown on the website, drawn from the files in `guide/benchmarks/data`.</BenchmarkOverview>

A **series** is a set of runs made with one model under one set of conditions. Its rate of success
counts every run that was played to its end, the failed ones too, and comes with a 95% interval:
with few runs the interval is wide, and two rates whose intervals overlap widely are no proof that
one model is better. Runs that were [stopped on purpose](./method.md#the-rate-of-success) are
listed beside it. **Picked runs** have no rate, because the runs that failed beside them are not in
the series.

### How fast can it finish the game?

The ten fastest finishes of all runs on these pages, whatever the runs were made for:

<BenchmarkFastest>The table is shown on the website, drawn from the files in `guide/benchmarks/data`.</BenchmarkFastest>

These are single runs, and most runs take longer: how often a model gets there stands in the table
above. Runs that were made to finish the game had no reason to hurry, and some of them are among the
fastest all the same.

Most runs of December 2026 were a [search for a fast run](./fast-runs.md): three hours for the
whole game, and slow runs stopped on the way. They ask another question than the runs above, so
they stand apart, as counts over many versions of the code.

<BenchmarkFastTotals>The table is shown on the website, drawn from the files in `guide/benchmarks/data`.</BenchmarkFastTotals>

## What is here

- [Whole survival runs](./whole-runs.md): from nothing to the dragon and home again. How far the
  runs came, how they ended, what they died from, and every single run.
- [Search for a fast run](./fast-runs.md): the runs that had three hours for the whole game, version
  by version.
- [Model comparison](./models.md): the same task with different models.
- [How it is measured](./method.md): the conditions, what counts as a success, what the figures
  leave out, and how the cost is reckoned.
- [Data and evidence](./data.md): the data to download, the format, and how to play a run's world
  again.

## How to read the figures

- **They are of the whole agent**, not of the model alone. The model plans and writes the
  programs. The project's code gives it the library of game actions, the knowledge packs and the
  reflexes that react to danger between its decisions ([How it works](../how-it-works.md)).
- **Success is checked by code** on the game's world, never by the model's word.
- **A figure belongs to its conditions.** Difficulty, perception, time limit and version of the
  code stand with each series. Results of other projects were made under other conditions, and a
  fixed or searched seed, a prepared world or a peaceful difficulty changes the task.
- **Nothing is filled in.** Where a figure is not known, there is a dash.
