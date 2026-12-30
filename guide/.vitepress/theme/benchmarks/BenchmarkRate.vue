<script setup lang="ts">
// A rate of success with its 95 % interval: the dot is what was measured, the band where the rate may well lie. Runs
// stopped on purpose are in no rate, so their number always stands with it.
import { computed } from "vue";
import { percent } from "./format";

const props = defineProps<{ rate: { share: number; low: number; high: number } | null; successes: number; counted: number; stopped: number }>();
const band = computed(() => (props.rate ? { left: `${props.rate.low * 100}%`, width: `${(props.rate.high - props.rate.low) * 100}%` } : {}));
</script>

<template>
  <div class="benchmark-rate">
    <template v-if="rate">
      <span class="benchmark-rate-text"><strong>{{ percent(rate.share) }}</strong> ({{ successes }} of {{ counted }})</span>
      <span class="benchmark-range" aria-hidden="true">
        <span class="benchmark-range-band" :style="band"></span>
        <span class="benchmark-range-dot" :style="{ left: `${rate.share * 100}%` }"></span>
      </span>
      <span class="benchmark-small">95% interval {{ percent(rate.low) }} to {{ percent(rate.high) }}</span>
    </template>
    <span v-else-if="counted === 0">No run played to its end</span>
    <template v-else>
      <span class="benchmark-rate-text"><strong>{{ successes }}</strong> of {{ counted }} picked runs</span>
      <span class="benchmark-small">no rate: the others are not here</span>
    </template>
    <span v-if="stopped > 0" class="benchmark-small">{{ stopped }} more stopped early</span>
  </div>
</template>
