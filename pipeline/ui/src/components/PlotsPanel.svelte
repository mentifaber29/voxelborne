<script lang="ts">
  import { planner } from "../lib/planner.svelte";
  import InfoTip from "./InfoTip.svelte";
  import PlotRow from "./PlotRow.svelte";

  let { onadd, oncompose }: { onadd: () => void; oncompose: () => void } = $props();
</script>

<section class="panel panel-grow">
  <div class="panel-head">
    <h2>Plots</h2>
    <InfoTip label="Plot tools information">
      Compose proposes buildings with one paid LLM call. Roads routes and paves
      connections for free — a road is geometry. Wall, for a settlement created
      with one, lays its pieces and a street through each gate, after the
      roads: laying the roads again takes them off, and Release lays a missing
      wall itself. Draw road lets you draw one
      yourself: click each point it runs through, double-click or press Enter
      to finish, Backspace to take the last point back, Esc to cancel. Two
      points leave the line between them to the router; more are the shape of
      the road. The two ends snap to a doorway when you point near one, and
      nothing else does — a road across open ground never has to touch a
      building at all. A road already on the map can be dragged, and dragging
      it away from a door detaches it. Add creates one building manually.
    </InfoTip>
    <button class="ghost" type="button" disabled={!planner.canCompose}
            onclick={oncompose}>Compose</button>
    <button class="ghost" type="button" disabled={!planner.canLayRoads}
            onclick={() => planner.layRoads()}>Roads</button>
    {#if planner.settlement?.wall}
      <button class="ghost" type="button" disabled={!planner.canLayWall}
              onclick={() => planner.layWall()}>Wall</button>
    {/if}
    <button class="ghost" type="button" class:is-active={Boolean(planner.drawRoad)}
            disabled={!planner.canDrawRoad}
            onclick={() => planner.toggleDrawRoad()}>Draw road</button>
    <button class="ghost" type="button" disabled={!planner.editable}
            onclick={onadd}>Add</button>
  </div>

  <ul class="list list-plots" role="listbox" aria-label="Plots">
    {#each planner.plots as plot (plot.id)}
      <PlotRow
        {plot}
        active={plot.key === planner.selectedKey}
        onselect={(key) => planner.select(key)}
      />
    {:else}
      <li class="empty">no buildings yet</li>
    {/each}
  </ul>
</section>
