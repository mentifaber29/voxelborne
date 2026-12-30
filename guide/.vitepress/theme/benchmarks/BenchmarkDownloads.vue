<script setup lang="ts">
// The data behind the pages, as files at addresses that stay.
import { withBase } from "vitepress";
import { data } from "./benchmarks.data";
import BenchmarkEmpty from "./BenchmarkEmpty.vue";
import { plural } from "./format";

const runs = data.series.reduce((n, s) => n + s.runs.length, 0);
// Many series of one model share their prices: each price stands once, with the number of series it is used in.
const prices = (() => {
  const rows = new Map<string, { key: string; series: number; model: string; price: (typeof data.series)[number]["prices"][string]; asOf: string | null }>();
  for (const s of data.series) {
    for (const [model, price] of Object.entries(s.prices)) {
      const key = JSON.stringify([model, price, s.pricesAsOf]);
      rows.set(key, { key, series: (rows.get(key)?.series ?? 0) + 1, model, price, asOf: s.pricesAsOf });
    }
  }
  return [...rows.values()].sort((a, b) => a.model.localeCompare(b.model));
})();
</script>

<template>
  <BenchmarkEmpty v-if="data.series.length === 0" what="The files will be offered here with the first series." />
  <template v-else>
    <ul>
      <li><a :href="withBase('/benchmarks/runs.json')" target="_self">runs.json</a>: {{ data.series.length === 1 ? "the one series" : `all ${data.series.length} series` }} with {{ plural(runs, "run") }}, in the format below</li>
      <li><a :href="withBase('/benchmarks/runs.csv')" target="_self">runs.csv</a>: one line for each run, for a spreadsheet</li>
    </ul>
    <p>The prices the cost is reckoned from, in dollars per million tokens:</p>
    <table>
      <thead><tr><th>Model</th><th>Input</th><th>Cached input</th><th>Cache write</th><th>Output</th><th>Compared with the provider's page</th><th>Used in</th></tr></thead>
      <tbody>
        <template v-for="p in prices" :key="p.key">
          <tr>
            <td class="benchmark-name">{{ p.model }}</td>
            <td class="benchmark-number">${{ p.price.input }}</td><td class="benchmark-number">${{ p.price.cachedInput }}</td><td class="benchmark-number">{{ p.price.cacheWrite === undefined ? "as input" : `$${p.price.cacheWrite}` }}</td><td class="benchmark-number">${{ p.price.output }}</td>
            <td class="benchmark-number">{{ p.asOf ?? "not yet" }}</td><td class="benchmark-number">{{ p.series }} series</td>
          </tr>
          <tr v-if="p.price.long">
            <td>{{ p.model }}, prompts over 100,000 tokens</td>
            <td class="benchmark-number">${{ p.price.long.input }}</td><td class="benchmark-number">${{ p.price.long.cachedInput }}</td><td class="benchmark-number">{{ p.price.long.cacheWrite === undefined ? "as input" : `$${p.price.long.cacheWrite}` }}</td><td class="benchmark-number">${{ p.price.long.output }}</td>
            <td class="benchmark-number">{{ p.asOf ?? "not yet" }}</td><td class="benchmark-number">{{ p.series }} series</td>
          </tr>
        </template>
      </tbody>
    </table>
  </template>
</template>
