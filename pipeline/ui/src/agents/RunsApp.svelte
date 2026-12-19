<script lang="ts">
  /* The Runs tab (stats1): every eval run's record from the run statistics'
     store (/control/runs: ~/.cache/voxelborne/run-stats.jsonl, written at
     each run's end and by `npm run stats -- backfill`), filtered by mode,
     scenario, version and days, as the milestones reached, each run's
     timeline, the progress over runs, the deaths by cause and phase, the Nether
     entry against a death there, the versions, and sortable tables. The
     figures are src/stats/aggregate.ts's, bundled as they are. */
  import InfoTip from "../components/InfoTip.svelte";
  import Badge from "../ui/Badge.svelte";
  import Card from "../ui/Card.svelte";
  import Field from "../ui/Field.svelte";
  import StatTile from "../ui/StatTile.svelte";
  import type { Tone } from "../ui/tone";
  import { formatTokens, formatWhole } from "./format";
  import {
    byVersion,
    countBy,
    deathRows,
    defaultFilter,
    filterRuns,
    freshRuns,
    funnel,
    median,
    netherCorrelation,
    phaseRisk,
    scenariosOf,
    summarize,
    trend,
    versionsOf,
    type DeathRow,
    type RunFilter
  } from "../../../../src/stats/aggregate";
  import { MILESTONES, MILESTONE_LABELS, type Milestone, type RunRecord, type RunStatsView } from "../../../../src/stats/types";
  import NetherScatter from "./runstats/NetherScatter.svelte";
  import RunTimeline from "./runstats/RunTimeline.svelte";
  import TrendChart from "./runstats/TrendChart.svelte";
  import { MILESTONE_VAR, deathGroup, dimensionName, mins, pct, runName, sortRows, startOf, type SortValue } from "./runstats/shared";

  let { visible }: { visible: boolean } = $props();

  let view = $state.raw<RunStatsView | null>(null);
  let problem = $state<string | null>(null);

  async function refresh(): Promise<void> {
    try {
      const response = await fetch("/control/runs");
      if (!response.ok) throw new Error(`the run statistics could not be read (${response.status})`);
      view = (await response.json()) as RunStatsView;
      problem = null;
    } catch (error) {
      problem = error instanceof Error ? error.message : String(error);
    }
  }

  // Read while the tab is shown, every 30 s: a run adds its record at its end.
  $effect(() => {
    if (!visible) return;
    void refresh();
    const timer = setInterval(() => void refresh(), 30_000);
    return () => clearInterval(timer);
  });

  /* ---- the filter, kept in the browser between visits ---- */
  const FILTER_KEY = "runs-tab-filter";
  let filter = $state<RunFilter | null>(null);
  $effect(() => {
    if (filter || !view) return;
    let saved: Partial<RunFilter> = {};
    try {
      saved = JSON.parse(localStorage.getItem(FILTER_KEY) ?? "{}") as Partial<RunFilter>;
    } catch {
      saved = {};
    }
    filter = { ...defaultFilter(view.records), ...saved };
  });
  $effect(() => {
    if (filter) localStorage.setItem(FILTER_KEY, JSON.stringify(filter));
  });
  function resetFilter(): void {
    if (view) filter = defaultFilter(view.records);
  }

  // 11u: a resumed run's record is kept apart (aggregate.ts freshRuns): not in the scenarios' and versions' counts either.
  const all = $derived(freshRuns(view?.records ?? []));
  const runs = $derived(filter ? filterRuns(all, filter) : []);
  const scenarios = $derived(scenariosOf(all));
  const versions = $derived(versionsOf(all).reverse());
  const summary = $derived(summarize(runs));
  const funnelRows = $derived(funnel(runs));
  const deaths = $derived(deathRows(runs));
  const causes = $derived(countBy(deaths, (d) => d.label));
  const causeMax = $derived(Math.max(1, ...causes.map((c) => c.count)));
  const dims = $derived(countBy(deaths, (d) => dimensionName(d.dimension)));
  const risk = $derived(phaseRisk(runs).filter((p) => p.entered > 0));
  const TREND_WINDOW = 8;
  const trendPoints = $derived(trend(runs, TREND_WINDOW));
  const versionRows = $derived(byVersion(runs).reverse());
  const nether = $derived(netherCorrelation(runs));
  const budget = $derived(median(runs.map((r) => r.budgetMinutes).filter((b): b is number => b !== null)) ?? 300);
  const netherRuns = $derived(runs.filter((r) => r.milestones.nether !== undefined).length);
  const running = $derived(runs.filter((r) => r.outcome === "running").length);

  const DIM_CLASS: Record<string, string> = { Overworld: "d-overworld", Nether: "d-nether", End: "d-end" };

  /* ---- the tables, sortable by any column ---- */
  interface Column<T> {
    key: string;
    label: string;
    value: (row: T) => SortValue;
    num?: boolean;
  }
  const milestoneColumns: Array<Column<RunRecord>> = MILESTONES.map((m) => ({ key: m, label: m === "gear" ? "gear" : m, value: (r: RunRecord) => r.milestones[m], num: true }));
  const RUN_COLUMNS: Array<Column<RunRecord>> = [
    { key: "start", label: "start", value: (r) => r.startedAt },
    { key: "run", label: "run", value: (r) => runName(r) },
    { key: "mode", label: "mode", value: (r) => r.mode },
    { key: "version", label: "version", value: (r) => r.version.commit },
    { key: "server", label: "srv", value: (r) => r.server, num: true },
    { key: "outcome", label: "outcome", value: (r) => r.outcome },
    { key: "minutes", label: "min", value: (r) => r.minutes, num: true },
    { key: "deaths", label: "deaths", value: (r) => r.deaths.length, num: true },
    ...milestoneColumns,
    { key: "meals", label: "meals in", value: (r) => r.netherEntry?.gear?.meals, num: true },
    { key: "netherMinutes", label: "Nether min", value: (r) => r.dimensionMinutes.the_nether, num: true },
    { key: "calls", label: "calls", value: (r) => r.usage?.llmCalls, num: true }
  ];
  const DEATH_COLUMNS: Array<Column<DeathRow>> = [
    { key: "start", label: "run start", value: (d) => d.startedAt },
    { key: "run", label: "run", value: (d) => d.runLabel ?? d.runId },
    { key: "minute", label: "min", value: (d) => d.minute, num: true },
    { key: "cause", label: "death message", value: (d) => d.cause ?? `(${d.kind})` },
    { key: "label", label: "cause", value: (d) => d.label },
    { key: "dimension", label: "where", value: (d) => dimensionName(d.dimension) },
    { key: "phase", label: "on the way to", value: (d) => (d.phase === "done" ? "after the dragon" : MILESTONE_LABELS[d.phase]) },
    { key: "pieces", label: "armour", value: (d) => d.gear?.pieces, num: true },
    { key: "shield", label: "shield", value: (d) => (d.gear ? (d.gear.shield ? "yes" : "no") : null) },
    { key: "meals", label: "meals", value: (d) => d.gear?.meals, num: true },
    { key: "health", label: "health", value: (d) => d.health, num: true },
    { key: "mode", label: "mode", value: (d) => d.mode },
    { key: "version", label: "version", value: (d) => d.version }
  ];
  let runSort = $state({ key: "start", desc: true });
  let deathSort = $state({ key: "start", desc: true });
  const sortedRuns = $derived(sortRows(runs, RUN_COLUMNS.find((c) => c.key === runSort.key)?.value ?? ((r) => r.startedAt), runSort.desc));
  const sortedDeaths = $derived(sortRows(deaths, DEATH_COLUMNS.find((c) => c.key === deathSort.key)?.value ?? ((d) => d.startedAt), deathSort.desc));
  function sortBy(state: { key: string; desc: boolean }, key: string): { key: string; desc: boolean } {
    return state.key === key ? { key, desc: !state.desc } : { key, desc: key === "start" || key === "deaths" || key === "minutes" };
  }
  const RUN_ROWS = 40;
  const VERSION_ROWS = 12;
  let allVersions = $state(false);
  const shownVersions = $derived(allVersions ? versionRows : versionRows.slice(0, VERSION_ROWS));
  let allRuns = $state(false);
  const shownRuns = $derived(allRuns ? sortedRuns : sortedRuns.slice(0, RUN_ROWS));

  let tip = $state<{ text: string; x: number; y: number } | null>(null);
  function showTip(event: PointerEvent, text: string): void {
    const el = event.currentTarget as HTMLElement;
    const host = el.closest(".runs")?.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    tip = { text, x: r.left - (host?.left ?? 0) + Math.min(r.width, 240), y: r.top - (host?.top ?? 0) };
  }
  const outcomeTone = (o: string): Tone => (o === "success" ? "ok" : o === "died" ? "bad" : o === "timeout" ? "warn" : o === "stage_cut" ? "info" : "neutral");
</script>

<div class="runs" class:is-hidden={!visible}>
  <div class="runs-scroll">
    <Card title="Eval runs" note={view?.file ? `${formatWhole(all.length)} runs in ${view.file}` : undefined}>
      {#snippet info()}
        <InfoTip label="About the run statistics">
          One record per eval run, read from its trace: when it first had the full gear (four armour pieces of iron or better, a golden
          helmet counting, a shield and an iron sword), entered the Nether, found a fortress, had 7 blaze rods and 12 ender pearls
          (eyes counting), entered the End and killed the dragon; each death with its message, place, phase and what it carried.
          Written at each run's end, and for older traces by <code>npm run stats -- backfill &lt;folders&gt;</code>. Minutes count from
          the run's start.
        </InfoTip>
      {/snippet}
      {#if problem}<p class="runs-problem">{problem}</p>{/if}
      {#if view && view.problems.length > 0}<p class="runs-problem">{view.problems.slice(0, 2).join("; ")}</p>{/if}
      {#if filter}
        <form class="filters" onsubmit={(e) => e.preventDefault()}>
          <div class="filter-mode"><Field label="Mode">
            <select bind:value={filter.mode}>
              <option value="all">all</option>
              <option value="vanilla">vanilla</option>
              <option value="open">open</option>
            </select>
          </Field></div>
          <div class="filter-wide"><Field label="Scenario">
            <select bind:value={filter.scenario}>
              <option value="all">all scenarios</option>
              {#each scenarios as s (s.scenario)}<option value={s.scenario}>{s.scenario} ({s.runs})</option>{/each}
            </select>
          </Field></div>
          <div class="filter-wide"><Field label="Version">
            <select bind:value={filter.version}>
              <option value="all">all versions</option>
              {#each versions as v (v.commit)}<option value={v.commit}>{v.commit} · {startOf(v.committedAt ?? v.firstRun)} ({v.runs})</option>{/each}
            </select>
          </Field></div>
          <div class="filter-date"><Field label="From"><input type="date" value={filter.from ?? ""} onchange={(e) => filter && (filter.from = (e.currentTarget as HTMLInputElement).value || null)} /></Field></div>
          <div class="filter-date"><Field label="To"><input type="date" value={filter.to ?? ""} onchange={(e) => filter && (filter.to = (e.currentTarget as HTMLInputElement).value || null)} /></Field></div>
          <label class="filter-check"><input type="checkbox" bind:checked={filter.finishedOnly} /><span>finished runs only</span></label>
          <button type="button" class="ghost" onclick={resetFilter}>Reset</button>
          <span class="filter-count">{runs.length} of {all.length} runs shown</span>
        </form>
      {/if}
    </Card>

    {#if view && all.length === 0}
      <Card label="No runs"><p class="empty">No run recorded yet. A run adds its record at its end; older traces: <code>npm run stats -- backfill &lt;folders&gt;</code>.</p></Card>
    {/if}

    {#if runs.length > 0}
      <section class="kpis" aria-label="Totals">
        <StatTile size="hero" label="runs" value={runs.length}
          note="{summary.finished} finished{running > 0 ? `, ${running} running` : ''}{summary.successes > 0 ? `, ${summary.successes} succeeded` : ''}{summary.stageCuts > 0 ? `, ${summary.stageCuts} cut at a stage` : ''}" />
        <StatTile label="reached the Nether" value={pct(netherRuns / runs.length)} note="{netherRuns} of {runs.length} · median {mins(funnelRows[1].median)}">
          {#snippet lead()}<span class="swatch" style:background={MILESTONE_VAR.nether}></span>{/snippet}
        </StatTile>
        <StatTile size="word" label="furthest" value={summary.best ? MILESTONE_LABELS[summary.best.milestone] : "no milestone"}
          note={summary.best ? `${summary.best.label ?? summary.best.id} at ${summary.best.minute} min` : "none of the runs"} />
        <StatTile label="deaths" value={summary.deaths} note="in {summary.runsWithDeath} of {runs.length} runs ({pct(summary.runsWithDeath / runs.length)})" />
        <StatTile label="median length" value={summary.medianMinutes ?? "–"} unit="min" note="of a budget of {budget} min" />
        <StatTile label="model calls" value={formatWhole(summary.llmCalls / runs.length)} unit="a run" note="{formatWhole(summary.llmCalls)} calls · {formatTokens(summary.tokens)} tokens" />
      </section>

      <div class="runs-grid">
        <Card title="Milestones reached" note="Share of the runs · median minute">
          <ul class="bars">
            {#each funnelRows as row (row.milestone)}
              <li class="bar-row" onpointerenter={(e) => showTip(e, `${row.label}: ${row.reached} of ${runs.length} runs (${pct(row.share)}); median ${mins(row.median)}, fastest ${mins(row.fastest)}`)} onpointerleave={() => (tip = null)}>
                <span class="bar-name"><span class="swatch" style:background={MILESTONE_VAR[row.milestone]}></span>{row.label}</span>
                <span class="bar-track"><span class="bar" style:width="{row.share * 100}%" style:background={MILESTONE_VAR[row.milestone]}></span></span>
                <span class="bar-figure">{pct(row.share)} · {row.reached} · {mins(row.median)}</span>
              </li>
            {/each}
          </ul>
        </Card>

        <Card title="Deaths by cause" note="{deaths.length} death{deaths.length === 1 ? '' : 's'}">
          {#if deaths.length === 0}<p class="empty">No death in the filter.</p>{/if}
          {#if dims.length > 0}
            <div class="segbar" role="img" aria-label="Deaths by dimension: {dims.map((d) => `${d.key} ${d.count}`).join(', ')}">
              {#each dims as d (d.key)}
                <div class="seg {DIM_CLASS[d.key] ?? 'd-other'}" style:flex-grow={d.count} title="{d.key}: {d.count}"><span>{d.key} {d.count}</span></div>
              {/each}
            </div>
          {/if}
          <ul class="bars">
            {#each causes.slice(0, 12) as c (c.key)}
              {@const examples = deaths.filter((d) => d.label === c.key)}
              <li class="bar-row" onpointerenter={(e) => showTip(e, `${deathGroup(c.key)}: ${c.count}; ${[...new Set(examples.map((d) => d.cause ?? d.kind))].slice(0, 3).join(" / ")}; in ${[...new Set(examples.map((d) => dimensionName(d.dimension)))].join(", ")}`)} onpointerleave={() => (tip = null)}>
                <span class="bar-name">{deathGroup(c.key)}</span>
                <span class="bar-track"><span class="bar cause-bar" style:width="{(c.count / causeMax) * 100}%"></span></span>
                <span class="bar-figure">{c.count} · {pct(c.count / deaths.length)}</span>
              </li>
            {/each}
          </ul>
        </Card>
      </div>

      <Card title="Each run, minute by minute">
        {#snippet info()}
          <InfoTip label="About the timeline">
            One row a run, newest at the top: the track is how long it ran (dashed: no end in its trace, still running or stopped from
            outside), a dot where it first reached each milestone, a red cross where it died; the tick is its time budget.
          </InfoTip>
        {/snippet}
        <ul class="legend">
          {#each MILESTONES as m}<li><span class="swatch round" style:background={MILESTONE_VAR[m]}></span>{MILESTONE_LABELS[m]}</li>{/each}
          <li><span class="cross-swatch" aria-hidden="true">✕</span>death</li>
        </ul>
        <RunTimeline {runs} />
      </Card>

      <div class="runs-grid">
        <Card title="Progress over runs">
          {#snippet info()}
            <InfoTip label="About the progress">
              Each run's furthest milestone in the order the runs started (a cross: it died; hollow: no end in its trace). The line is the
              mean of the last {TREND_WINDOW} runs; dotted lines mark where the code version changed.
            </InfoTip>
          {/snippet}
          <TrendChart points={trendPoints} window={TREND_WINDOW} />
        </Card>

        <Card title="Where runs die">
          {#snippet info()}
            <InfoTip label="About the phases">
              A death's phase is the milestone the run was on its way to: the one after the furthest it had reached. The bar is the share of
              the runs that got into the phase and died in it.
            </InfoTip>
          {/snippet}
          <ul class="bars">
            {#each risk as p (p.phase)}
              <li class="bar-row" onpointerenter={(e) => showTip(e, `${p.label}: ${p.entered} runs got here, ${p.died} died here (${p.deaths} death${p.deaths === 1 ? "" : "s"})`)} onpointerleave={() => (tip = null)}>
                <span class="bar-name">{p.phase === "done" ? "after the dragon" : `→ ${MILESTONE_LABELS[p.phase]}`}</span>
                <span class="bar-track"><span class="bar" style:width="{(p.rate ?? 0) * 100}%" style:background={p.phase === "done" ? "var(--muted)" : MILESTONE_VAR[p.phase as Milestone]}></span></span>
                <span class="bar-figure">{p.died} of {p.entered} · {pct(p.rate)}</span>
              </li>
            {/each}
          </ul>
        </Card>
      </div>

      <Card title="Nether entry and death in the Nether" note="{nether.points.length} run{nether.points.length === 1 ? '' : 's'} entered the Nether">
        {#snippet info()}
          <InfoTip label="About the Nether entry">
            Each run that entered the Nether: the minute it first did and the meals it carried then (5 food points a meal), and whether it
            died in the Nether afterwards. Below, the same runs counted by entry time and by meals.
          </InfoTip>
        {/snippet}
        <div class="nether-grid">
          <NetherScatter points={nether.points} {budget} />
          <div class="buckets">
            {#each [{ title: "by entry time", rows: nether.byEntry }, { title: "by meals at the entry", rows: nether.byMeals }] as group (group.title)}
              <table class="runs-table compact">
                <thead><tr><th>{group.title}</th><th class="num">runs</th><th class="num">died there</th><th class="num">rate</th></tr></thead>
                <tbody>
                  {#each group.rows as b (b.label)}
                    <tr><td>{b.label}</td><td class="num">{b.runs}</td><td class="num">{b.diedInNether}</td><td class="num">{pct(b.rate)}</td></tr>
                  {/each}
                </tbody>
              </table>
            {/each}
          </div>
        </div>
      </Card>

      <Card title="By version" note="Newest first; the share of its runs reaching each milestone">
        <div class="table-wrap">
          <table class="runs-table">
            <thead>
              <tr>
                <th>version</th><th>first run</th><th class="num">runs</th>
                {#each MILESTONES as m}<th class="num"><span class="swatch" style:background={MILESTONE_VAR[m]}></span>{m}</th>{/each}
                <th class="num">Nether at</th><th class="num">deaths/run</th><th class="num">median min</th>
              </tr>
            </thead>
            <tbody>
              {#each shownVersions as v (v.commit)}
                <tr>
                  <td title={v.subject ?? ""}><code>{v.commit}</code> {v.subject ? v.subject.slice(0, 48) : ""}</td>
                  <td>{startOf(v.firstRun)}</td>
                  <td class="num">{v.runs}</td>
                  {#each MILESTONES as m}<td class="num" class:is-zero={v.reached[m] === 0}>{pct(v.reached[m])}</td>{/each}
                  <td class="num">{mins(v.medianNether)}</td>
                  <td class="num">{v.deathsPerRun}</td>
                  <td class="num">{v.medianMinutes ?? "–"}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        {#if versionRows.length > VERSION_ROWS}
          <p class="more">
            {#if allVersions}<button type="button" class="ghost" onclick={() => (allVersions = false)}>Show the newest {VERSION_ROWS}</button>
            {:else}{versionRows.length - VERSION_ROWS} older <button type="button" class="ghost" onclick={() => (allVersions = true)}>Show all</button>{/if}
          </p>
        {/if}
      </Card>

      <Card title="Runs" note="A column's head sorts; milestone columns in minutes">
        <div class="table-wrap">
          <table class="runs-table">
            <thead>
              <tr>
                {#each RUN_COLUMNS as c (c.key)}
                  <th class:num={c.num} aria-sort={runSort.key === c.key ? (runSort.desc ? "descending" : "ascending") : "none"}>
                    <button type="button" class="sort" onclick={() => (runSort = sortBy(runSort, c.key))}>
                      {#if (MILESTONES as readonly string[]).includes(c.key)}<span class="swatch" style:background={MILESTONE_VAR[c.key as Milestone]}></span>{/if}{c.label}{runSort.key === c.key ? (runSort.desc ? " ▾" : " ▴") : ""}
                    </button>
                  </th>
                {/each}
              </tr>
            </thead>
            <tbody>
              {#each shownRuns as r (r.id)}
                <tr>
                  <td>{startOf(r.startedAt)}</td>
                  <td title={r.trace.path}>{runName(r)}</td>
                  <td>{r.mode}</td>
                  <td><code>{r.version.commit ?? "?"}</code></td>
                  <td class="num">{r.server ?? "–"}</td>
                  <td><Badge tone={outcomeTone(r.outcome)}>{r.outcome}</Badge></td>
                  <td class="num">{r.minutes}</td>
                  <td class="num" class:is-bad={r.deaths.length > 0}>{r.deaths.length}</td>
                  {#each MILESTONES as m}<td class="num">{r.milestones[m] ?? ""}</td>{/each}
                  <td class="num">{r.netherEntry?.gear?.meals ?? ""}</td>
                  <td class="num">{r.dimensionMinutes.the_nether ?? ""}</td>
                  <td class="num">{r.usage ? formatWhole(r.usage.llmCalls) : ""}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        {#if sortedRuns.length > RUN_ROWS}
          <p class="more">
            {#if allRuns}<button type="button" class="ghost" onclick={() => (allRuns = false)}>Show the first {RUN_ROWS}</button>
            {:else}{sortedRuns.length - RUN_ROWS} more <button type="button" class="ghost" onclick={() => (allRuns = true)}>Show all</button>{/if}
          </p>
        {/if}
      </Card>

      <Card title="Deaths" note="What it carried at the last state before it: worn pieces of the kit, shield, meals">
        {#if deaths.length === 0}<p class="empty">No death in the filter.</p>{:else}
          <div class="table-wrap">
            <table class="runs-table">
              <thead>
                <tr>
                  {#each DEATH_COLUMNS as c (c.key)}
                    <th class:num={c.num} aria-sort={deathSort.key === c.key ? (deathSort.desc ? "descending" : "ascending") : "none"}>
                      <button type="button" class="sort" onclick={() => (deathSort = sortBy(deathSort, c.key))}>{c.label}{deathSort.key === c.key ? (deathSort.desc ? " ▾" : " ▴") : ""}</button>
                    </th>
                  {/each}
                </tr>
              </thead>
              <tbody>
                {#each sortedDeaths as d, i (`${d.runId}-${i}`)}
                  <tr>
                    <td>{startOf(d.startedAt)}</td>
                    <td>{d.runLabel ?? d.runId}</td>
                    <td class="num">{d.minute}</td>
                    <td>{d.cause ?? `(no message; last hurt: ${d.kind})`}</td>
                    <td>{deathGroup(d.label)}</td>
                    <td title={d.at ? `${d.at.x}, ${d.at.y}, ${d.at.z}` : ""}>{dimensionName(d.dimension)}</td>
                    <td>{#if d.phase !== "done"}<span class="swatch" style:background={MILESTONE_VAR[d.phase]}></span>{/if}{d.phase === "done" ? "after the dragon" : MILESTONE_LABELS[d.phase]}</td>
                    <td class="num" title={d.gear?.armour.map((a) => a ?? "none").join(", ") ?? ""}>{d.gear ? `${d.gear.pieces}/4` : ""}</td>
                    <td>{d.gear ? (d.gear.shield ? "yes" : "no") : ""}</td>
                    <td class="num">{d.gear?.meals ?? ""}</td>
                    <td class="num">{d.health ?? ""}</td>
                    <td>{d.mode}</td>
                    <td><code>{d.version ?? "?"}</code></td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {/if}
      </Card>
    {:else if view && all.length > 0}
      <Card label="No match"><p class="empty">No run matches the filter. <button type="button" class="ghost" onclick={resetFilter}>Reset the filter</button></p></Card>
    {/if}
  </div>
  {#if tip}<div class="row-tip" role="tooltip" style:left="{tip.x}px" style:top="{tip.y - 6}px">{tip.text}</div>{/if}
</div>

<style>
  /* The palette is app.css's (--viz-1 to --viz-7, the Usage page's, validated
     there against --panel), one hue a milestone in order. */
  .runs {
    position: relative;
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
  }
  .runs.is-hidden { display: none; }
  .runs-scroll { overflow: auto; padding: var(--space-5) var(--space-5) var(--space-8); display: flex; flex-direction: column; gap: var(--space-4); flex: 1 1 auto; min-height: 0; }
  .runs-scroll > :global(*) { flex: 0 0 auto; }
  .runs-problem { color: var(--warn); margin: 0; }
  .filters { display: flex; flex-wrap: wrap; align-items: end; gap: var(--space-3); }
  .filter-mode { width: 130px; }
  .filter-wide { width: 220px; }
  .filter-date { width: 160px; }
  .filter-check { display: flex; align-items: center; gap: var(--space-2); min-height: var(--control-h); font-size: var(--text-sm); cursor: pointer; }
  .filter-check input { width: 16px; height: 16px; margin: 0; }
  .filter-count { color: var(--muted); font-size: var(--text-sm); min-height: var(--control-h); display: flex; align-items: center; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: var(--space-3); }
  .runs-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(420px, 1fr)); gap: var(--space-4); }
  .nether-grid { display: grid; grid-template-columns: minmax(300px, 3fr) minmax(260px, 2fr); gap: var(--space-4); align-items: start; }
  .buckets { display: flex; flex-direction: column; gap: var(--space-3); margin-top: 30px; }
  .legend { list-style: none; display: flex; flex-wrap: wrap; gap: 6px 16px; padding: 0; margin: 0; font-size: var(--text-sm); color: var(--text); }
  .legend li { display: flex; align-items: center; gap: 6px; }
  .swatch { width: 10px; height: 10px; border-radius: 3px; display: inline-block; margin-right: 5px; vertical-align: -1px; flex: 0 0 auto; }
  .swatch.round { border-radius: 50%; margin-right: 0; }
  .cross-swatch { color: var(--danger); font-weight: 700; font-size: var(--text-sm); }
  .bars { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 6px; }
  .bar-row { display: grid; grid-template-columns: minmax(110px, 2fr) minmax(60px, 3fr) minmax(7rem, 12rem); align-items: center; gap: var(--space-3); padding: 4px 6px; border-radius: var(--radius-sm); font-size: var(--text-sm); }
  .bar-row:hover { background: var(--panel-2); }
  .bar-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: flex; align-items: center; }
  .bar-track { height: 12px; display: block; }
  .bar { display: block; height: 100%; min-width: 2px; border-radius: 0 4px 4px 0; }
  /* One series: a recessive ink, not a hue the dimensions or milestones use (orange is the Nether). */
  .cause-bar { background: var(--muted); }
  .bar-figure { color: var(--muted); font-size: var(--text-xs); font-variant-numeric: tabular-nums; white-space: nowrap; text-align: right; overflow: hidden; text-overflow: ellipsis; }
  .segbar { display: flex; gap: 2px; height: 26px; }
  .seg { min-width: 4px; border-radius: 4px; display: flex; align-items: center; justify-content: center; color: var(--on-fill); font-size: var(--text-xs); font-weight: 600; overflow: hidden; white-space: nowrap; }
  .d-overworld { background: var(--viz-3); }
  .d-nether { background: var(--viz-2); }
  .d-end { background: var(--viz-6); }
  .d-other { background: var(--muted); }
  .table-wrap { overflow-x: auto; }
  .runs-table { width: 100%; border-collapse: collapse; font-size: var(--text-sm); }
  .runs-table th, .runs-table td { text-align: left; padding: 6px var(--space-2); border-bottom: 1px solid var(--line); white-space: nowrap; }
  .runs-table th { color: var(--muted); font-size: var(--text-xs); font-weight: 600; }
  .runs-table .num { text-align: right; font-variant-numeric: tabular-nums; }
  .runs-table td.is-zero { color: var(--muted); }
  .runs-table td.is-bad { color: var(--danger); }
  .runs-table tbody tr:hover { background: var(--panel-2); }
  .runs-table.compact th, .runs-table.compact td { padding: 4px var(--space-2); }
  .runs-table code { font-size: var(--text-xs); }
  button.sort { min-height: 0; padding: 0; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; white-space: nowrap; }
  button.sort:hover { color: var(--text); background: none; }
  .more { margin: 0; color: var(--muted); font-size: var(--text-sm); display: flex; align-items: center; gap: var(--space-2); }
  .row-tip {
    position: absolute;
    pointer-events: none;
    transform: translateY(-100%);
    background: var(--panel-2);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    padding: var(--space-2) var(--space-3);
    font-size: var(--text-sm);
    color: var(--text);
    max-width: 380px;
    z-index: 5;
  }
  .empty { color: var(--muted); margin: 0; }
  @media (max-width: 760px) {
    .nether-grid { grid-template-columns: 1fr; }
    .bar-row { grid-template-columns: 1fr; gap: 2px; }
  }
</style>
