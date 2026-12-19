<script lang="ts">
  import { activate } from "../lib/clickable";
  import { planner } from "../lib/planner.svelte";
  import InfoTip from "./InfoTip.svelte";

  let { onnew }: { onnew: () => void } = $props();
</script>

<section class="panel">
  <div class="panel-head">
    <h2>Settlements</h2>
    <InfoTip label="Settlement tools information" left>
      New creates and surveys a settlement area. Delete removes the selected
      settlement and every revision in it, but is refused while any of its
      buildings still stand.
    </InfoTip>
    <button class="ghost" type="button" onclick={onnew}>New</button>
    <button
      class="ghost danger"
      type="button"
      disabled={!planner.settlementId}
      onclick={() => planner.deleteSettlement()}
    >Delete</button>
  </div>
  <ul class="list" role="listbox" aria-label="Settlements">
    {#each planner.settlements as settlement (settlement.id)}
      <li
        class="item"
        class:is-active={settlement.id === planner.settlementId}
        role="option"
        aria-selected={settlement.id === planner.settlementId}
        tabindex="0"
        onclick={() => planner.selectSettlement(settlement.id)}
        onkeydown={activate(() => planner.selectSettlement(settlement.id))}
      >
        <span class="item-name">{settlement.name}</span>
        <span class="item-meta">{settlement.size[0]}×{settlement.size[1]}</span>
      </li>
    {:else}
      <li class="empty">none yet</li>
    {/each}
  </ul>
</section>
