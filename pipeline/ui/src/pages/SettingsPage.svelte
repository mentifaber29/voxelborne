<script lang="ts">
  /* The settings on a page of their own (docs/plans/dashboard-control.md,
     stage 2; before, the right column of the Agents page): agent defaults,
     budget, prices, build presets, in agents/SettingsForm.svelte.

     The settings are a file in one process's memory root: the process chosen
     (here or in Agents: the choice is one), or, with none chosen, this
     dashboard's own service, which is what the overview of before used. The
     first card says whose file the form shows, so a save is never a guess. */
  import BudgetBadge from "../agents/BudgetBadge.svelte";
  import ProcessPicker from "../agents/ProcessPicker.svelte";
  import SettingsForm from "../agents/SettingsForm.svelte";
  import { control, OVERVIEW } from "../agents/control.svelte";
  import { kindText } from "../agents/processes";
  import Badge from "../ui/Badge.svelte";
  import Card from "../ui/Card.svelte";
  import PageHeader from "../ui/PageHeader.svelte";
  import MaintenancePanel from "../supervisor/MaintenancePanel.svelte";

  const own = $derived(control.target === OVERVIEW);
  const peer = $derived(own ? (control.peers?.processes.find((p) => p.self) ?? null) : control.targetPeer);
  const settings = $derived(control.settings);
  const whose = $derived(
    own
      ? "This dashboard's own service"
      : peer
        ? `${peer.entry.label}${peer.entry.server ? ` on ${peer.entry.server.label}` : ""}`
        : (control.process?.label ?? control.target),
  );
  const writes = $derived(
    !settings ? "" : settings.readOnly ? "read-only: this process does not write its settings" : control.remote ? "saved through this page's service" : "saved by this page's service",
  );
</script>

<PageHeader title="Settings" note="Agent defaults, budget, prices and build presets">
  <ProcessPicker label="File of" overviewLabel="This dashboard's own service" all />
  <BudgetBadge />
  <span class="status-line settings-status" title={control.message} style:color={control.messageKind === "error" ? "var(--danger)" : ""}>{control.message}</span>
</PageHeader>

<main class="page">
  <Card title="Whose settings these are" note="Every agent process reads the settings file of its checkout's memory; the process chosen above names the file.">
    {#snippet actions()}
      {#if settings?.readOnly}<Badge tone="warn">read-only</Badge>{/if}
      {#if settings && !settings.exists}<Badge tone="info">not written yet</Badge>{/if}
    {/snippet}
    <dl class="facts whose">
      <dt>Process</dt>
      <dd>{whose}{peer ? ` · ${kindText(peer)}` : ""}</dd>
      {#if peer?.entry.checkout}<dt>Checkout</dt><dd class="mono">{peer.entry.checkout}</dd>{/if}
      <dt>File</dt>
      <dd class="mono">{settings?.file ?? "loading…"}</dd>
      {#if writes}<dt>Writes</dt><dd>{writes}</dd>{/if}
    </dl>
    {#if control.process?.kind === "eval"}
      <p class="eval-note">
        An eval run does not read this file: its settings come from its environment and its scenario,
        and its calls are not counted in the budget. Saving here changes the file for the next
        <code>npm run agent</code> of this checkout.
      </p>
    {/if}
  </Card>

  {#key control.target}<SettingsForm />{/key}

  <!-- Stage 7: Maintenance, on the supervisor's own page with a paired browser only. -->
  <MaintenancePanel />
</main>

<style>
  .page {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding: var(--space-5);
  }
  .page > :global(*) { flex: 0 0 auto; }
  /* One line: the whole of a long answer is in its toast and in the title. */
  .settings-status { max-width: 36ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .whose { grid-template-columns: max-content minmax(0, 1fr); font-size: var(--text-sm); }
  .whose dd { text-align: left; overflow-wrap: anywhere; }
  .mono { font-family: var(--font-mono); font-size: var(--text-xs); }
  .eval-note { margin: 0; padding: var(--space-3) var(--space-4); border: 1px solid var(--warn-line); border-radius: var(--radius-md); background: var(--warn-soft); font-size: var(--text-sm); line-height: 1.5; }
  .eval-note code { background: var(--panel-2); padding: 1px 5px; border-radius: 4px; }
</style>
