<script setup lang="ts">
// What a page shows while there is nothing to show: said plainly, so that nobody takes a gap for a result.
defineProps<{ what: string }>();
</script>

<template>
  <div class="info custom-block benchmark-empty">
    <p class="custom-block-title">No results published yet</p>
    <p>{{ what }}</p>
  </div>
</template>
