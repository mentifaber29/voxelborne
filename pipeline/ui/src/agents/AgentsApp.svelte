<script lang="ts">
  /* The agents of one process (w7): the list on the left (the agents' tree,
     the process's facts), the chosen agent's detail over the rest. ui2: no
     right column any more: the settings have their page, the structures are a
     tab of the detail. With no process chosen ("All servers" in the picker,
     or `#/agents` alone) the page lists every process to choose from, as the
     Overview does. */
  import EmptyState from "../ui/EmptyState.svelte";
  import Badge from "../ui/Badge.svelte";
  import AgentDetail from "./AgentDetail.svelte";
  import AgentList from "./AgentList.svelte";
  import BudgetBadge from "./BudgetBadge.svelte";
  import OverviewPanel from "./OverviewPanel.svelte";
  import ProcessPanel from "./ProcessPanel.svelte";
  import ProcessPicker from "./ProcessPicker.svelte";
  import { control, OVERVIEW } from "./control.svelte";
  import { listedProcesses } from "./processes";

  let { available }: { available: boolean } = $props();

  const streamTone = $derived(control.stream === "live" ? "ok" : control.stream === "absent" ? "bad" : "warn");
  const overview = $derived(control.target === OVERVIEW);
</script>

<header class="topbar">
  <h1>Agents</h1>
  {#if available}<ProcessPicker />{/if}
  <div class="topbar-status">
    {#if available}
      <BudgetBadge />
      <Badge tone={streamTone}>stream: {control.stream}</Badge>
    {/if}
    <span class="status-line" style:color={control.messageKind === "error" ? "var(--danger)" : ""}>{control.message}</span>
  </div>
</header>

{#if !available}
  <main class="agents-absent">
    <EmptyState icon="agents" title="No agent control here">
      <p>
        This page was not served by an agent process, so it has no agents to show. Every
        <code>npm run agent</code>, every eval run and <code>npm run control</code> serves this same
        dashboard, and each lists all of them: <code>npm run control</code> takes
        <a href="http://127.0.0.1:8770/">http://127.0.0.1:8770/</a> when it is free (an agent process
        prints its own address at its start).
      </p>
      <p class="absent-more">The build pipeline's view works here as before: Build pipeline, in the menu on the left.</p>
    </EmptyState>
  </main>
{:else if overview}
  <main class="agents-choose">
    {#if listedProcesses(control.peers).length > 0}<p class="choose-note">Choose a process to see its agents: here, or in the picker above.</p>{/if}
    <OverviewPanel />
  </main>
{:else}
  <main class="agents-layout">
    <aside class="agents-side">
      <AgentList />
      <ProcessPanel />
    </aside>
    <section class="agents-main">
      <AgentDetail />
    </section>
  </main>
{/if}

<style>
  .agents-absent { padding: var(--space-6); max-width: 820px; }
  .agents-absent p { line-height: 1.5; }
  .agents-absent code { background: var(--panel-2); padding: 1px 5px; border-radius: 4px; }
  .agents-absent a { color: var(--accent); }
  .absent-more { margin-top: var(--space-3) !important; }
  .agents-choose { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: var(--space-5); display: flex; flex-direction: column; gap: var(--space-4); }
  .agents-choose > :global(*) { flex: 0 0 auto; }
  .choose-note { margin: 0; color: var(--muted); font-size: var(--text-md); }
  .agents-layout {
    flex: 1 1 auto;
    min-height: 0;
    display: grid;
    grid-template-columns: clamp(280px, 20vw, 360px) minmax(0, 1fr);
    gap: var(--space-4);
    padding: var(--space-4);
  }
  .agents-side, .agents-main { min-height: 0; overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; gap: var(--space-4); }
  .agents-side > :global(*), .agents-main > :global(*) { flex: 0 0 auto; }
</style>
