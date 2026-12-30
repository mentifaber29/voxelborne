<script setup lang="ts">
// The search for a fast run, by model over all its versions: how its runs ended, as counts. No rate: the versions differ,
// and a run that was stopped or ran out of its short time says nothing about whether it would have finished.
import { withBase } from "vitepress";
import { totalsByModel } from "../../../../src/stats/benchmark";
import { data } from "./benchmarks.data";
import BenchmarkEmpty from "./BenchmarkEmpty.vue";
import { count, duration, effort, seriesLink } from "./format";

const series = data.series.filter((s) => s.wholeRun && s.aim === "fast");
const models = totalsByModel(series);
const link = (t: (typeof models)[number]): string => {
  const of = series.find((s) => s.id === t.fastest?.series);
  return of && t.fastest ? withBase(seriesLink(of, `run-${t.fastest.id}`)) : "";
};
</script>

<template>
  <BenchmarkEmpty v-if="models.length === 0" what="The runs that looked for a fast finish will stand here by model, with how they ended and the fastest of them." />
  <table v-else>
    <thead>
      <tr><th>Model</th><th>Finished in time</th><th>Died</th><th>Time was up</th><th>Other ends</th><th>Stopped early</th></tr>
    </thead>
    <tbody>
      <tr v-for="t in models" :key="t.model + t.effort">
        <td class="benchmark-name">{{ t.model }}<br /><span class="benchmark-small">{{ count(t.series) }} versions{{ effort(t.effort) }}</span></td>
        <td class="benchmark-number">
          {{ count(t.successes) }} of {{ count(t.counted) }}
          <template v-if="t.fastest"><br /><span class="benchmark-small">fastest <a :href="link(t)">{{ duration(t.fastest.minutes) }}</a></span></template>
        </td>
        <td class="benchmark-number">{{ count(t.died) }}</td>
        <td class="benchmark-number">{{ count(t.timeout) }}</td>
        <td class="benchmark-number">{{ count(t.other) }}</td>
        <td class="benchmark-number">{{ count(t.stopped) }}</td>
      </tr>
    </tbody>
  </table>
</template>
