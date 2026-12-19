<script lang="ts">
  import { planner } from "../lib/planner.svelte";
  import type { Build } from "../lib/types";
  import JobRow from "./JobRow.svelte";

  let { onopen }: { onopen: (build: Build) => void } = $props();

  const keyById = $derived(new Map(planner.plots.map((plot) => [plot.id, plot.key])));
</script>

<section class="panel">
  <div class="panel-head">
    <h2>History</h2>
    <span class="item-meta">{planner.standing ? `${planner.standing} in world` : ""}</span>
  </div>
  <ul class="list list-jobs" role="listbox" aria-label="History">
    {#each planner.builds as build (build.id)}
      <JobRow {build} plotKey={keyById.get(build.plotId) || build.plotId} {onopen} />
    {:else}
      <li class="empty">nothing has run yet</li>
    {/each}
  </ul>
</section>
