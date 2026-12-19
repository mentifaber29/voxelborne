<script lang="ts">
  /* On the supervisor's own page (ctl1c) with no dashboard behind it: what the
     views of the agents' data would show comes from a dashboard (the box's, or
     one on this PC), and none answers where the supervisor asks. Control works
     without one. */
  import EmptyState from "../ui/EmptyState.svelte";
  import PageHeader from "../ui/PageHeader.svelte";
  import { supervisor } from "./supervisor.svelte";

  let { title }: { title: string } = $props();
</script>

<PageHeader {title} note="Read from a dashboard, which does not answer" />
<main class="page">
  <EmptyState icon="server" title="No dashboard answers">
    <p>
      This page is the supervisor's; it reads the agents' data from the dashboard at
      <code>{supervisor.dashboard ?? "the address SUPERVISOR_DASHBOARD_URL names"}</code>, which does not answer. Start one:
      <code>npm run box:up</code> (the box's dashboard), or <code>npm run control</code> on this PC, then reload. Control works without it.
    </p>
  </EmptyState>
</main>

<style>
  .page { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: var(--space-5); }
</style>
