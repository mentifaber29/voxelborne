<script setup lang="ts">
// Whole runs that were picked for what they show: apart from the complete series, and with no rate.
import BenchmarkSeriesList from "./BenchmarkSeriesList.vue";
</script>

<template>
  <BenchmarkSeriesList :pick="(s) => s.aim === 'finish' && s.selection === 'selected'" what="Runs that were picked for what they show will stand here, each with its seed and its evidence." />
</template>
