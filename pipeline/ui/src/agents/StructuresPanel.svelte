<script lang="ts">
  /* The process's structures, as its agents' traces report them (w3/w4).
     ui2: a tab of the agent's detail instead of a column of its own; it still
     lists every agent's, the open agent's first. */
  import { control } from "./control.svelte";
  import { ago, formatPos } from "./format";

  let { agent }: { agent: string } = $props();

  const list = $derived(
    [...control.structures].sort((a, b) => Number(b.agent === agent) - Number(a.agent === agent) || b.updatedAt - a.updatedAt),
  );
  const billText = (bill: Record<string, number>) =>
    Object.entries(bill)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([item, n]) => `${n} ${item}`)
      .join(", ");
</script>

<ul class="list structures">
  {#each list as s (s.agent + s.id)}
    <li class="item structure" class:is-other={s.agent !== agent}>
      <div class="structure-head">
        <span class="item-name">{s.name ?? s.id}</span>
        <span class="item-zone">{s.status}</span>
        <span class="item-meta">{s.agent} · {ago(s.updatedAt, control.tick)}</span>
      </div>
      {#if s.progress}
        <div class="structure-bar" title="{s.progress.done} of {s.progress.total} steps"><div style:width="{s.progress.total ? (s.progress.done / s.progress.total) * 100 : 0}%"></div></div>
      {/if}
      <div class="structure-line">
        {#if s.origin}at {formatPos(s.origin)}{/if}
        {#if s.size} · {s.size.x}×{s.size.y}×{s.size.z}{/if}
        {#if s.preset} · preset {s.preset}{/if}
        {#if s.source} · from {s.source}{/if}
      </div>
      {#if s.bill}<div class="structure-line">needs {billText(s.bill)}</div>{/if}
      {#if s.detail}<div class="structure-line">{s.detail}</div>{/if}
    </li>
  {:else}
    <li class="empty">
      None yet. An agent's structures show here as its trace reports them: what it asked the build
      pipeline for, what was generated, where it goes and how far the build is (the agent builds
      through tools from round w3, and asks the pipeline from w4). The pipeline's own builds are
      in the Build pipeline view.
    </li>
  {/each}
</ul>

<style>
  .structures { max-height: 60vh; gap: 6px; }
  .structure { flex-direction: column; align-items: stretch; gap: 6px; cursor: default; }
  .structure.is-other { opacity: 0.85; }
  .structure-head { display: flex; align-items: baseline; gap: var(--space-2); }
  .structure-bar { height: 6px; border-radius: 3px; background: var(--bg); overflow: hidden; }
  .structure-bar div { height: 100%; background: var(--s-applied); }
  .structure-line { color: var(--muted); font-size: var(--text-sm); }
  .empty { line-height: 1.5; }
</style>
