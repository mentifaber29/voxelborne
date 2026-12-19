<script lang="ts">
  import { activate } from "../lib/clickable";
  import { statusColour } from "../lib/status";
  import type { Plot } from "../lib/types";

  /* What app.js builds in paintPlotRow() with clear(), el() and append(). The
     markup is the same markup; what is gone is having to say when to redraw
     it. */
  let { plot, active, onselect }: {
    plot: Plot;
    active: boolean;
    onselect: (key: string) => void;
  } = $props();

  const meta = $derived(
    plot.placed && plot.origin
      ? `${plot.origin[0]},${plot.origin[2]}`
      : plot.rejection || "unplaced",
  );
</script>

<li
  class="item"
  class:is-active={active}
  title={plot.statusDetail || plot.prompt}
  role="option"
  aria-selected={active}
  tabindex="0"
  onclick={() => onselect(plot.key)}
  onkeydown={activate(() => onselect(plot.key))}
>
  <i
    class="item-dot"
    style:background={plot.placed ? statusColour(plot.status) : "var(--s-unplaced)"}
  ></i>
  <span class="item-name">{plot.key}</span>
  {#if plot.status === "building"}
    <span class="item-badge">building</span>
  {/if}
  <!-- The district, when the abstract stage put it in one. It says more about
       why a building is where it is than its coordinates do, and the
       coordinates are on the map anyway. A road has no district; what it has
       is being a road. -->
  {#if plot.kind !== "building"}
    <span class="item-zone">{plot.kind}</span>
  {:else if plot.zone}
    <span class="item-zone">{plot.zone}</span>
  {/if}
  <span class="item-meta">{meta}</span>
</li>
