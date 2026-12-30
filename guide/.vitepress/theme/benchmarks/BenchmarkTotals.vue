<script setup lang="ts">
// What all published whole runs come to, in four figures: counts, never a rate over series of different conditions.
import { withBase } from "vitepress";
import { totalsOf } from "../../../../src/stats/benchmark";
import { data } from "./benchmarks.data";
import BenchmarkEmpty from "./BenchmarkEmpty.vue";
import { count, duration, plural, seriesLink } from "./format";

const whole = data.series.filter((s) => s.wholeRun);
const all = totalsOf(whole);
const fast = totalsOf(whole.filter((s) => s.aim === "fast"));
const first = whole.find((s) => s.id === all.fastest?.series);
</script>

<template>
  <BenchmarkEmpty v-if="whole.length === 0" what="The number of runs, of dragons killed and the fastest success will stand here." />
  <div v-else class="benchmark-tiles benchmark-totals">
    <div class="benchmark-tile"><span class="benchmark-tile-label">Finished the game</span><span class="benchmark-tile-value">{{ plural(all.successes, "run") }}</span><span class="benchmark-small">dragon dead, bot home again</span></div>
    <div class="benchmark-tile"><span class="benchmark-tile-label">Killed the dragon</span><span class="benchmark-tile-value">{{ plural(all.kills, "run") }}</span><span class="benchmark-small">home again or not</span></div>
    <div class="benchmark-tile"><span class="benchmark-tile-label">Fastest success</span><span class="benchmark-tile-value"><a v-if="first && all.fastest" :href="withBase(seriesLink(first, `run-${all.fastest.id}`))">{{ duration(all.fastest.minutes) }}</a><template v-else>{{ duration(null) }}</template></span><span class="benchmark-small">from an empty inventory</span></div>
    <div class="benchmark-tile"><span class="benchmark-tile-label">Runs on these pages</span><span class="benchmark-tile-value">{{ count(all.runs) }}</span><span class="benchmark-small">{{ count(fast.runs) }} of them in the search for a fast one</span></div>
  </div>
</template>
