# Model comparison

Which large language model plays best, and at what price? Here the same agent works on the same
task with different models. Everything but the model is the same within a comparison: the task, the
perception, the difficulty, the limits and the rules for stopping a run early.

## Same task, different models

Only series with at least two models under the same conditions are here. Runs that were made to
finish the game are never compared with those of the [search for a fast run](./fast-runs.md).

<BenchmarkModels>The comparison is shown on the website, drawn from the files in `guide/benchmarks/data`.</BenchmarkModels>

## Reading the comparison

- **Success** counts every run that was played to its end; runs stopped on purpose stand beside it,
  and only series with the same rule for that are compared. The interval says how far the measured rate may
  be from the real one, by the number of runs alone.
- **Median time to success** is of the successful runs only.
- **Median cost of a run** is of all counted runs whose tokens are known. A run that dies early is
  cheap, so a low median can mean that a model fails fast.
- **Cost per success** is the more telling figure: what all the runs of a series cost together,
  the failed and the stopped ones too, divided by its successes.
- **The worlds differ.** Each run has a world of its own, and some worlds are easier than others.
  Many runs even this out, few do not.
- **The code can differ.** The column "Code" names the version that played. The agent changes often,
  so two models are best compared on the same version.

Which models the agent can use, and how to set them, is on
[Models and cost](../models-and-cost.md).
