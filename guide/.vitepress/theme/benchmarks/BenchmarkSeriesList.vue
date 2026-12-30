<script setup lang="ts">
// The whole-run series that a page picks, one after the other.
import { byNewest } from "../../../../src/stats/benchmark";
import { data, type PageSeries } from "./benchmarks.data";
import BenchmarkEmpty from "./BenchmarkEmpty.vue";
import BenchmarkSeries from "./BenchmarkSeries.vue";

const props = defineProps<{ pick: (s: PageSeries) => boolean; what: string; folded?: boolean }>();
// The newest on top. Of the many versions of one search a day has several, told apart by the letter in their id.
const series = data.series.filter((s) => s.wholeRun && props.pick(s)).sort((a, b) => (props.folded ? b.firstDay.localeCompare(a.firstDay) || b.id.localeCompare(a.id) : byNewest(a, b)));
</script>

<template>
  <BenchmarkEmpty v-if="series.length === 0" :what="what" />
  <BenchmarkSeries v-for="s in series" v-else :key="s.id" :series="s" :folded="folded" />
</template>
