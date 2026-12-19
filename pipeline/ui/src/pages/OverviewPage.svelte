<script lang="ts">
  /* The page a person lands on (docs/plans/dashboard-control.md, stage 2): the
     figures on top, then every server with what runs on it, each process with
     its agents; a process opens in Agents. The dashboard opens here when the
     control service is there (Shell.svelte).

     The figures are the owner's one budget, the ledger of this dashboard's own
     service (/control/usage, as the Usage page reads it), not the chosen
     process's: this page shows every server at once. */
  import OverviewPanel from "../agents/OverviewPanel.svelte";
  import { control } from "../agents/control.svelte";
  import { formatDollars, formatTokens, formatWhole } from "../agents/format";
  import { byServer, listedProcesses } from "../agents/processes";
  import type { UsageReport } from "../agents/types";
  import OverviewControl from "../supervisor/OverviewControl.svelte";
  import PageHeader from "../ui/PageHeader.svelte";
  import StatTile from "../ui/StatTile.svelte";
  import type { Tone } from "../ui/tone";

  let report = $state.raw<UsageReport | null>(null);
  let problem = $state<string | null>(null);

  async function refresh(): Promise<void> {
    try {
      const response = await fetch("/control/usage");
      if (!response.ok) throw new Error(`the usage could not be read (${response.status})`);
      report = (await response.json()) as UsageReport;
      problem = null;
    } catch (error) {
      problem = error instanceof Error ? error.message : String(error);
    }
  }

  // Read while the page is open (it is mounted only then), every 5 s.
  $effect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 5000);
    return () => clearInterval(timer);
  });

  const processes = $derived(listedProcesses(control.peers));
  const servers = $derived(byServer(control.peers).filter((g) => g.key !== "").length);
  const agents = $derived(processes.flatMap((p) => p.summary?.agents ?? []));
  const inGame = $derived(agents.filter((a) => a.online).length);
  const subs = $derived(agents.filter((a) => a.role === "sub").length);

  /* A service before 6v sends no `limited` or `eval` part: all it has is the limit's. */
  const limited = $derived(report ? (report.limited ?? report.total) : null);
  const evalTokens = $derived(report?.eval?.tokens ?? 0);
  const budget = $derived.by(() => {
    if (!report || !limited) return null;
    const { maxTokens, maxDollars } = report.limits;
    const parts: number[] = [];
    const said: string[] = [];
    if (maxTokens !== null && maxTokens > 0) {
      parts.push(limited.tokens / maxTokens);
      said.push(`${formatTokens(limited.tokens)} / ${formatTokens(maxTokens)} tok`);
    }
    if (maxDollars !== null && maxDollars > 0) {
      parts.push(limited.dollars / maxDollars);
      said.push(`${formatDollars(limited.dollars)} / ${formatDollars(maxDollars)}`);
    }
    if (parts.length === 0) return { value: "no limit", note: "set one in Settings", tone: "neutral" as Tone };
    const share = Math.max(...parts);
    const tone: Tone = report.exhausted || share >= 1 ? "bad" : share >= 0.8 ? "warn" : "ok";
    return { value: `${Math.min(999, Math.round(share * 100))}%`, note: report.exhausted ?? said.join(" · "), tone };
  });
  const since = $derived(report ? report.since.slice(0, 16).replace("T", " ") : "");
</script>

<PageHeader title="Overview" note="Every server, what runs on it, and the budget" />

<main class="page">
  <section class="tiles" aria-label="Figures">
    <StatTile label="Processes" value={processes.length} note={servers === 1 ? "on 1 server" : `on ${servers} servers`} />
    <StatTile
      label="Agents in the game"
      value={inGame}
      tone={inGame > 0 ? "ok" : "neutral"}
      note={agents.length === 0 ? "no agent in any process" : `of ${agents.length}${subs > 0 ? `, ${subs} of them sub-agents` : ""}`}
    />
    <StatTile
      label="Tokens since the reset"
      value={report ? formatTokens(report.total.tokens) : "–"}
      note={report ? `${formatWhole(report.total.calls)} calls${evalTokens > 0 ? `, eval runs ${formatTokens(evalTokens)} of them` : ""}` : (problem ?? "loading")}
    />
    <StatTile
      label="Cost since the reset"
      value={report ? formatDollars(report.total.dollars) : "–"}
      note={report ? (since ? `since ${since} UTC` : "") : ""}
    />
    <StatTile label="Budget" value={budget?.value ?? "–"} tone={budget?.tone ?? "neutral"} note={budget?.note ?? "agents and pipeline; eval runs never count"} />
  </section>

  <!-- Stage 5 (docs/plans/dashboard-control.md, "Overview"): on the
       supervisor's page with a paired browser, the pool's servers in a row and
       the presets as quick starts (supervisor/OverviewControl.svelte); on any
       other page, and unpaired, nothing. -->
  <OverviewControl />

  <section class="servers" aria-label="Processes by server">
    <h2 class="section-title">Processes by server</h2>
    <OverviewPanel />
  </section>
</main>

<style>
  .page {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
    padding: var(--space-5);
  }
  .page > :global(*) { flex: 0 0 auto; }
  .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: var(--space-3); }
  .servers { display: flex; flex-direction: column; gap: var(--space-3); }
  .section-title { margin: 0; font-size: var(--text-sm); font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: 0.07em; }
</style>
