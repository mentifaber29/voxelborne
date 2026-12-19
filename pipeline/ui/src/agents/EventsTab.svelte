<script lang="ts">
  import { brief, clock, pretty } from "./format";
  import type { TraceEventView } from "./types";

  let { records }: { records: TraceEventView[] } = $props();

  /* Typed by the owner, never reseeded. */
  let filter = $state("");

  const shown = $derived.by(() => {
    const f = filter.trim().toLowerCase();
    const list = f ? records.filter((r) => r.type.includes(f) || brief(r.data, 400).toLowerCase().includes(f)) : records;
    return list.slice(-300).reverse();
  });
</script>

<div class="events-bar">
  <input placeholder="filter: a record type (brain_tool, talk_, spawn_, build_) or any text" bind:value={filter} />
</div>
<ul class="list events">
  {#each shown as r (r.seq)}
    <li class="event">
      <details>
        <summary>
          <span class="call-time">{clock(r.at)}</span>
          <span class="event-type">{r.type}</span>
          <span class="event-brief">{brief(r.data)}</span>
        </summary>
        <pre class="program-pre">{pretty(r.data)}</pre>
      </details>
    </li>
  {:else}
    <li class="empty">{filter ? "nothing matches" : "no record yet"}</li>
  {/each}
</ul>

<style>
  .events-bar input { font-size: var(--text-sm); }
  .events { max-height: 64vh; gap: 2px; }
  .event { padding: 4px var(--space-3); border-radius: var(--radius-sm); background: var(--panel-2); }
  .event summary { display: flex; gap: var(--space-3); align-items: baseline; cursor: pointer; list-style: none; }
  .event summary::-webkit-details-marker { display: none; }
  .call-time { color: var(--muted); font-size: var(--text-xs); font-variant-numeric: tabular-nums; }
  .event-type { color: var(--accent); font-size: var(--text-xs); white-space: nowrap; }
  .event-brief { color: var(--muted); font-size: var(--text-xs); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
</style>
