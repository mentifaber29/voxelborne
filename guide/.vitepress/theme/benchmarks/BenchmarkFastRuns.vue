<script setup lang="ts">
// Each series of the search for a fast run: its figures, and the rest folded, for there are many of them.
import BenchmarkSeriesList from "./BenchmarkSeriesList.vue";
</script>

<template>
  <BenchmarkSeriesList :pick="(s) => s.aim === 'fast'" folded what="Each version that looked for a fast run will stand here with its figures, its conditions and its runs." />
</template>
