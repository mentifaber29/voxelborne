<script lang="ts">
  /* The header's selector: the overview, or one process, grouped by server.
     Choosing swaps the stream behind every view; the page is not reloaded.
     ui2: the Settings page uses it too, where "no process" means the file of
     this dashboard's own service: it says so in `overviewLabel`. */
  import { control, OVERVIEW } from "./control.svelte";
  import { byServer, listed, listedProcesses, processLine } from "./processes";

  let { label = "Showing", overviewLabel, all = false }: {
    label?: string;
    /** The first option's words; by default the overview of all servers. */
    overviewLabel?: string;
    /** ag1: the dashboard's own process (npm run control) too, as the Settings page names its file; Agents lists agents only. */
    all?: boolean;
  } = $props();

  const groups = $derived(byServer(control.peers, { all }));
  const count = $derived(all ? (control.peers?.processes.length ?? 0) : listedProcesses(control.peers).length);
  /* A process that just ended stays chosen until the list says so; until then
     the select still needs an option for it. */
  const missing = $derived(control.target !== OVERVIEW && !control.peers?.processes.some((p) => p.entry.id === control.target && (all || listed(p))));
</script>

<label class="picker">
  <span class="picker-label">{label}</span>
  <select
    value={control.target}
    onchange={(e) => void control.select((e.currentTarget as HTMLSelectElement).value)}
    aria-label="Process shown"
  >
    <option value={OVERVIEW}>{overviewLabel ?? `All servers: overview (${count} process${count === 1 ? "" : "es"})`}</option>
    {#if missing}<option value={control.target}>{control.process?.label ?? control.target}</option>{/if}
    {#each groups as group (group.key)}
      <optgroup label={group.label}>
        {#each group.processes as p (p.entry.id)}
          <option value={p.entry.id}>{processLine(p)}</option>
        {/each}
      </optgroup>
    {/each}
  </select>
</label>

<style>
  .picker { display: flex; align-items: center; gap: var(--space-3); min-width: 0; flex: 0 1 560px; }
  .picker-label { color: var(--muted); font-size: var(--text-xs); font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; white-space: nowrap; }
  .picker select { min-width: 0; font-size: var(--text-sm); }
</style>
