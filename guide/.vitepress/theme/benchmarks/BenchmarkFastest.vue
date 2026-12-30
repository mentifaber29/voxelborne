<script setup lang="ts">
// The fastest finishes of all whole runs, whatever they were made for: single runs, so no rate stands here. Those of the
// newest day on the pages are marked.
import { withBase } from "vitepress";
import { AIMS, fastestFinishes } from "../../../../src/stats/benchmark";
import { data } from "./benchmarks.data";
import BenchmarkEmpty from "./BenchmarkEmpty.vue";
import { dollars, duration, effort, seriesLink } from "./format";

const series = data.series.filter((s) => s.wholeRun);
const rows = fastestFinishes(series, 10);
const newest = series.reduce((day, s) => (s.lastDay > day ? s.lastDay : day), "");
const video = (r: (typeof rows)[number]["run"]): string | undefined => r.evidence.find((e) => e.kind === "video")?.url;
</script>

<template>
  <BenchmarkEmpty v-if="rows.length === 0" what="The fastest runs that finished the game will stand here." />
  <table v-else>
    <thead>
      <tr><th></th><th>Time</th><th>Model</th><th>Day</th><th>Aim of the run</th><th>Cost</th></tr>
    </thead>
    <tbody>
      <tr v-for="({ run, series: s }, i) in rows" :key="run.id">
        <td class="benchmark-number">{{ i + 1 }}</td>
        <td class="benchmark-number">
          <a :href="withBase(seriesLink(s, `run-${run.id}`))"><strong>{{ duration(run.minutes) }}</strong></a>
          <template v-if="video(run)"><br /><a class="benchmark-small" :href="video(run)" target="_blank" rel="noreferrer">video</a></template>
        </td>
        <td class="benchmark-name">{{ s.conditions.model }}<br v-if="effort(s.conditions.effort)" /><span class="benchmark-small">{{ effort(s.conditions.effort).slice(2) }}</span></td>
        <td class="benchmark-number">{{ run.day }}<template v-if="run.day === newest"><br /><Badge type="tip" text="newest runs" /></template></td>
        <td>{{ AIMS[s.aim] }}<br /><span class="benchmark-small">limit {{ duration(s.conditions.limitMinutes) }}</span></td>
        <td class="benchmark-number">{{ dollars(run.cost) }}</td>
      </tr>
    </tbody>
  </table>
</template>
