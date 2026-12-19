<script lang="ts">
  /* Settings, Maintenance (stage 7): the run statistics' store as
     `npm run stats -- where` and `list` say it, and its backfill of this
     checkout's runs/ (`npm run stats -- backfill`), started by the supervisor
     with no path from the page. Shown on the supervisor's own page to a paired
     browser only; read when the page opens and on Refresh. */
  import Badge from "../ui/Badge.svelte";
  import Card from "../ui/Card.svelte";
  import Icon from "../ui/Icon.svelte";
  import { toast } from "../ui/toast.svelte";
  import OutputPanel from "./OutputPanel.svelte";
  import { supervisor } from "./supervisor.svelte";
  import type { MaintenanceView } from "./types";

  let { readOnly = false }: { readOnly?: boolean } = $props();

  let view = $state.raw<MaintenanceView | null>(null);
  let problem = $state<string | null>(null);
  let showOutput = $state(false);
  const shown = $derived(supervisor.here === true && supervisor.paired && !supervisor.needsPairing);

  // Settings is not the Control page: whether this page is the supervisor's is asked here too (once for the page).
  $effect(() => void supervisor.hello());

  async function refresh(): Promise<void> {
    if (!(await supervisor.hello())) return;
    const answer = await supervisor.maintenance();
    if (answer.ok && answer.value) {
      view = answer.value;
      problem = null;
    } else problem = answer.detail;
  }

  $effect(() => {
    if (!shown) return;
    void refresh();
    // While a backfill runs, its state is read again every few seconds.
    const timer = setInterval(() => {
      if (view?.backfill?.state === "running" || view?.backfill?.state === "stopping") void refresh();
    }, 3000);
    return () => clearInterval(timer);
  });

  async function backfill(): Promise<void> {
    const answer = await supervisor.startProgram("stats-backfill", {});
    toast(answer.ok ? "The backfill runs" : `Not started: ${answer.detail}`, answer.ok ? "ok" : "error");
    void refresh();
  }
</script>

{#if shown}
  <Card title="Maintenance" note="The run statistics' store (npm run stats), filled from this checkout's runs/">
    {#snippet actions()}
      <button type="button" class="ghost" aria-label="Refresh" onclick={() => void refresh()}><Icon name="refresh" size={16} /></button>
    {/snippet}
    {#if problem && !view}
      <p class="problem">{problem}</p>
    {:else if view}
      <dl class="facts">
        <dt>Store</dt><dd>{#if view.file}<code>{view.file}</code>{view.exists ? "" : " (not written yet)"}{:else}switched off (RUN_STATS_FILE=off){/if}</dd>
        <dt>Runs in it</dt><dd>{view.runs.toLocaleString("en-GB")}{view.unread > 0 ? `; ${view.unread} line${view.unread === 1 ? "" : "s"} not read` : ""}</dd>
        <dt>Backfill reads</dt><dd><code>{view.runsDir}</code></dd>
        {#if view.backfill}
          <dt>Last backfill</dt>
          <dd>
            <Badge tone={view.backfill.state !== "ended" ? "info" : view.backfill.exit === 0 ? "ok" : "bad"}>{view.backfill.state === "ended" ? `ended, exit ${view.backfill.exit ?? view.backfill.signal ?? "?"}` : view.backfill.state}</Badge>
            {new Date(view.backfill.at).toLocaleString()} by {view.backfill.by}
            {#if view.outcome}<br />added {view.outcome.added}, updated {view.outcome.updated}, unchanged {view.outcome.same}, without a start {view.outcome.skipped}, failed {view.outcome.failed}; the store has {view.outcome.total}{/if}
          </dd>
        {/if}
      </dl>
      {#if view.problem}<p class="problem">{view.problem}</p>{/if}
      <div class="buttons">
        <button type="button" class="primary" disabled={readOnly || !view.file || view.backfill?.state === "running"} onclick={() => void backfill()}><Icon name="play" size={16} /> Backfill from runs/</button>
        {#if view.backfill}<button type="button" class="ghost" onclick={() => (showOutput = !showOutput)}>{showOutput ? "Hide output" : "Output"}</button>{/if}
      </div>
      <p class="quiet">A run the store has as it is stays untouched, so a backfill can run again at any time.</p>
    {:else}
      <p class="quiet">Asking the supervisor…</p>
    {/if}
  </Card>
  {#if showOutput && view?.backfill}
    <OutputPanel title="Backfill: output" load={(n) => supervisor.programOutput("stats-backfill", n)} live={view.backfill.state !== "ended"} onclose={() => (showOutput = false)} />
  {/if}
{/if}

<style>
  .facts { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: var(--space-1) var(--space-4); margin: 0; font-size: var(--text-sm); }
  .facts dt { color: var(--muted); }
  .facts dd { margin: 0; overflow-wrap: anywhere; }
  .problem { margin: 0; color: var(--danger); font-size: var(--text-sm); }
  .buttons { display: flex; gap: var(--space-2); flex-wrap: wrap; }
  .quiet { margin: 0; color: var(--muted); font-size: var(--text-xs); }
  code { font-size: var(--text-xs); }
  button { display: inline-flex; align-items: center; gap: var(--space-2); }
</style>
