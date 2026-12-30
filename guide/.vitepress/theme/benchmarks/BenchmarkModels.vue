<script setup lang="ts">
// Models side by side, only where the task and every other condition are the same.
import { withBase } from "vitepress";
import { AIMS } from "../../../../src/stats/benchmark";
import { data } from "./benchmarks.data";
import BenchmarkEmpty from "./BenchmarkEmpty.vue";
import BenchmarkRate from "./BenchmarkRate.vue";
import { count, dollars, duration, effort, NONE, seriesLink, tokens } from "./format";

// A group of one model compares nothing; its series stand on their own page. The game played to its end comes first,
// then the newest comparison (the order comparisonGroups gives).
const models = (g: (typeof data.groups)[number]): number => new Set(g.series.map((s) => s.conditions.model)).size;
const groups = data.groups.filter((g) => models(g) > 1).sort((a, b) => Number(a.aim === "fast") - Number(b.aim === "fast"));
const wholeRun = (id: string): boolean => data.series.some((s) => s.id === id && s.wholeRun);
const reached = (s: (typeof groups)[number]["series"][number], milestone: string): string => {
  const row = s.funnel.find((f) => f.milestone === milestone);
  return row && s.funnelRuns > 0 ? `${row.reached} of ${s.funnelRuns}` : NONE;
};
</script>

<template>
  <BenchmarkEmpty v-if="groups.length === 0" what="Series that were made under the same conditions with different models will stand here side by side: rate of success, time, model calls, tokens and cost." />
  <section v-for="(g, i) in groups" v-else :key="i" class="benchmark-series">
    <h3 :id="`comparison-${i + 1}`" tabindex="-1">{{ AIMS[g.aim] }}, {{ duration(g.conditions.limitMinutes) }} at most <a class="header-anchor" :href="`#comparison-${i + 1}`" aria-label="Permalink to this comparison">&#8203;</a></h3>
    <p>
      “{{ g.conditions.goal }}” Perception {{ g.conditions.perception }}, difficulty {{ g.conditions.difficulty }}, {{ duration(g.conditions.limitMinutes) }} a run at most, personality {{ g.conditions.personality ? "on" : "off" }}{{ g.conditions.spawnCheck ? ", hard spawns refused" : "" }}.
      <template v-for="rule in g.stopRules" :key="rule">Stopped early on purpose: {{ rule }}. </template>
    </p>
    <table>
      <thead><tr><th>Model</th><th>Success</th><th>In the End</th><th>Dragon killed</th><th>Median time to success</th></tr></thead>
      <tbody>
        <tr v-for="s in g.series" :key="s.id">
          <td class="benchmark-name"><a v-if="wholeRun(s.id)" :href="withBase(seriesLink(s))">{{ s.conditions.model }}</a><template v-else>{{ s.conditions.model }}</template><br v-if="effort(s.conditions.effort)" /><span class="benchmark-small">{{ effort(s.conditions.effort).slice(2) }}</span></td>
          <td><BenchmarkRate :rate="s.rate" :successes="s.successes" :counted="s.counted" :stopped="s.stopped" /></td>
          <td class="benchmark-number">{{ reached(s, "end") }}</td>
          <td class="benchmark-number">{{ reached(s, "dragon") }}</td>
          <td class="benchmark-number">{{ duration(s.medianMinutes) }}</td>
        </tr>
      </tbody>
    </table>
    <table>
      <thead><tr><th>Model</th><th>Median cost of a run</th><th>Cost per success</th><th>Median tokens</th><th>Median model calls</th><th>Code</th></tr></thead>
      <tbody>
        <tr v-for="s in g.series" :key="s.id">
          <td class="benchmark-name">{{ s.conditions.model }}<br v-if="effort(s.conditions.effort)" /><span class="benchmark-small">{{ effort(s.conditions.effort).slice(2) }}</span></td>
          <td class="benchmark-number">{{ dollars(s.medianCost) }}</td>
          <td class="benchmark-number">{{ dollars(s.costPerSuccess) }}</td>
          <td class="benchmark-number">{{ tokens(s.medianTokens) }}</td>
          <td class="benchmark-number">{{ count(s.medianCalls) }}</td>
          <td>{{ s.code ?? "not stated" }}</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>
