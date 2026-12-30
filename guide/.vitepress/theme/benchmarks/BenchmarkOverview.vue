<script setup lang="ts">
// The series made to finish the game, in one table: the newest first, picked runs last. The search for a fast run
// has a table of its own (BenchmarkFastTotals): its short limit and its stopped runs would read here as failures.
import { withBase } from "vitepress";
import { byNewest } from "../../../../src/stats/benchmark";
import { data } from "./benchmarks.data";
import BenchmarkEmpty from "./BenchmarkEmpty.vue";
import BenchmarkRate from "./BenchmarkRate.vue";
import { dollars, duration, effort, seriesLink } from "./format";

const series = data.series.filter((s) => s.aim === "finish").sort((a, b) => Number(b.wholeRun) - Number(a.wholeRun) || byNewest(a, b));
</script>

<template>
  <BenchmarkEmpty v-if="series.length === 0" what="Each series of runs will stand here with its number of runs, its rate of success, its time and its cost." />
  <table v-else>
    <thead>
      <tr><th>Series</th><th>Success</th><th>Median time to success</th><th>Median cost of a run</th></tr>
    </thead>
    <tbody>
      <tr v-for="s in series" :key="s.id">
        <td>
          <a v-if="s.wholeRun" :href="withBase(seriesLink(s))">{{ s.title }}</a>
          <template v-else>{{ s.title }}</template>
          <br /><span class="benchmark-small">{{ s.conditions.model }}{{ effort(s.conditions.effort) }}<br />at most {{ duration(s.conditions.limitMinutes) }} a run</span>
        </td>
        <td><BenchmarkRate :rate="s.rate" :successes="s.successes" :counted="s.counted" :stopped="s.stopped" /></td>
        <td class="benchmark-number">
          {{ duration(s.medianMinutes) }}
          <template v-if="s.fastest && s.successes > 1"><br /><span class="benchmark-small">fastest <a :href="withBase(seriesLink(s, `run-${s.fastest.id}`))">{{ duration(s.fastest.minutes) }}</a></span></template>
        </td>
        <td class="benchmark-number">{{ dollars(s.medianCost) }}</td>
      </tr>
    </tbody>
  </table>
</template>
