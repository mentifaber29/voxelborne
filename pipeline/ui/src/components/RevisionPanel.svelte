<script lang="ts">
  import { activate } from "../lib/clickable";
  import { planner } from "../lib/planner.svelte";
  import InfoTip from "./InfoTip.svelte";
</script>

<section class="panel">
  <div class="panel-head">
    <h2>Revisions</h2>
    <InfoTip label="Revision tools information" left>
      Revise starts a new editable revision. Delete discards the selected
      revision and is refused while it has work in flight or buildings
      standing.
    </InfoTip>
    <!-- Enabled with no revisions at all: that is exactly when a settlement
         needs its first one, and deleting the last one must not be a dead
         end. -->
    <button
      class="ghost"
      type="button"
      disabled={!planner.settlementId}
      onclick={() => planner.newRevision()}
    >Revise</button>
    <button
      class="ghost danger"
      type="button"
      disabled={!planner.canDeletePlan}
      onclick={() => planner.deletePlan()}
    >Delete</button>
  </div>
  <ul class="list" role="listbox" aria-label="Revisions">
    {#each planner.plans as plan (plan.id)}
      <li
        class="item"
        class:is-active={plan.id === planner.plan?.id}
        role="option"
        aria-selected={plan.id === planner.plan?.id}
        tabindex="0"
        onclick={() => planner.selectPlan(plan.id)}
        onkeydown={activate(() => planner.selectPlan(plan.id))}
      >
        <span class="item-name">r{plan.revision}</span>
        <span class="item-sub">{plan.note || ""}</span>
        <span class="item-meta">{plan.status}</span>
      </li>
    {:else}
      <li class="empty">none</li>
    {/each}
  </ul>
</section>
