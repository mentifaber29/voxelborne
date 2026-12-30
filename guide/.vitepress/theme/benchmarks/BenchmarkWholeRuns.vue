<script setup lang="ts">
// Each complete series of whole runs that were made to finish the game, in full.
import BenchmarkSeriesList from "./BenchmarkSeriesList.vue";
</script>

<template>
  <BenchmarkSeriesList :pick="(s) => s.aim === 'finish' && s.selection === 'all'" what="Each series of whole runs will stand here with its conditions, the milestones its runs reached, how they ended, and a table of every single run with its seed and its evidence." />
</template>
