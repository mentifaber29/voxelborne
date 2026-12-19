<script lang="ts">
  /* The chosen process's facts: what it is, where it plays, what it runs on. */
  import Card from "../ui/Card.svelte";
  import { control } from "./control.svelte";
  import { ago } from "./format";

  const p = $derived(control.process);
</script>

<Card title="Process" note={p?.label || undefined}>
  {#if p}
    <dl class="facts process-facts">
      <dt>kind</dt><dd>{p.kind === "eval" ? "eval run" : p.kind === "control" ? "dashboard only" : "npm run agent"}</dd>
      <dt>server</dt><dd>{p.server ?? "none (npm run control)"}</dd>
      {#if p.world}<dt>world</dt><dd>{p.world}</dd>{/if}
      <dt>model</dt><dd>{p.model ?? "–"}</dd>
      {#if p.plannerModel}<dt>planner</dt><dd>{p.plannerModel}</dd>{/if}
      <dt>perception</dt><dd>{p.perception ?? "–"}</dd>
      <dt>started</dt><dd title={new Date(p.startedAt).toLocaleString()}>{ago(p.startedAt, control.tick)}</dd>
      <dt>pid</dt><dd>{p.pid}</dd>
      <dt>writes</dt><dd>{p.readOnly ? "read-only" : control.remote ? "through this page's service" : "allowed from this page"}</dd>
    </dl>
    {#if p.spawn}<p class="process-spawn">{p.spawn}</p>{/if}
  {:else}
    <p class="empty">no process</p>
  {/if}
</Card>

<style>
  .process-facts { font-size: var(--text-sm); }
  .process-facts dd { overflow-wrap: anywhere; }
  .process-spawn { margin: 0; color: var(--muted); font-size: var(--text-xs); line-height: 1.45; overflow-wrap: anywhere; }
</style>
