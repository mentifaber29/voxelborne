<script lang="ts">
  /* The usage tab (w9): one place for what the model calls cost, over the
     agents and the build pipeline. The owner's ledger since the last reset
     (/control/usage: every agent process of this checkout, the planning step,
     designs through /v1, the pipeline's composer and drafter, told by the
     planner), and beside it each running process's own counters. Since 6v the
     eval runs are in the ledger too (kind "eval", from every checkout), in the
     statistics only: every figure here includes them, marked, and the budget
     shows the limit's spending (agents and pipeline) apart from theirs, which
     the limit never counts. The budget's limits and its reset are here too.
     Charts are plain SVG: the palette is the data-viz reference's dark steps,
     checked against this panel's surface (--viz-1 to --viz-7 in app.css since
     ui2, which Run statistics reads too). */
  import InfoTip from "../components/InfoTip.svelte";
  import Card from "../ui/Card.svelte";
  import Field from "../ui/Field.svelte";
  import StatTile from "../ui/StatTile.svelte";
  import { ask } from "../ui/confirm.svelte";
  import { control } from "./control.svelte";
  import { formatDollars, formatTokens, formatWhole } from "./format";
  import { byServer } from "./processes";
  import type { UsageByModel, UsageKind, UsageReport, UsageRow, UsageView } from "./types";

  let { visible }: { visible: boolean } = $props();

  let report = $state.raw<UsageReport | null>(null);
  let problem = $state<string | null>(null);

  const NO_MINUTE = { calls: 0, tokens: 0, cachedInputTokens: 0, dollars: 0 };
  /* A service started before this build (before 6v) sends no eval part: all
     it has is the limit's. */
  function withEvalPart(r: UsageReport): UsageReport {
    const none = { calls: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, dollars: 0, tokens: 0, unpricedTokens: 0 };
    return { ...r, limited: r.limited ?? r.total, eval: r.eval ?? none, evalByModel: r.evalByModel ?? {}, timeline: r.timeline.map((m) => ({ ...m, eval: m.eval ?? NO_MINUTE })) };
  }

  async function refresh(): Promise<void> {
    try {
      const response = await fetch("/control/usage");
      if (!response.ok) throw new Error(`the usage could not be read (${response.status})`);
      report = withEvalPart((await response.json()) as UsageReport);
      problem = null;
    } catch (error) {
      problem = error instanceof Error ? error.message : String(error);
    }
  }

  // Read while the tab is shown, every 5 s and at every budget change.
  $effect(() => {
    if (!visible) return;
    void refresh();
    const timer = setInterval(() => void refresh(), 5000);
    return () => clearInterval(timer);
  });
  $effect(() => {
    if (visible && control.budget) void refresh();
  });

  const KINDS: Array<{ kind: UsageKind; label: string }> = [
    { kind: "agent", label: "agents" },
    { kind: "planning", label: "planning step" },
    { kind: "design", label: "designs (/v1)" },
    { kind: "composer", label: "pipeline: composer" },
    { kind: "drafter", label: "pipeline: drafter" },
    { kind: "eval", label: "eval runs (not limited)" },
    { kind: "other", label: "other" }
  ];
  const kindLabel = (k: UsageKind): string => KINDS.find((x) => x.kind === k)?.label ?? k;
  /** The eval rows shown before "show all": one a run and bot, so a night of runs is many. */
  const EVAL_ROWS = 8;

  const tokensOf = (u: { inputTokens: number; outputTokens: number }): number => u.inputTokens + u.outputTokens;
  const cachedShare = (u: { inputTokens: number; cachedInputTokens: number }): string => (u.inputTokens > 0 ? `${Math.round((u.cachedInputTokens / u.inputTokens) * 100)}%` : "–");
  const since = $derived(report ? report.since.slice(0, 16).replace("T", " ") : "");

  /* ---- the budget's limits, edited here as in the settings ---- */
  let draftTokens = $state("");
  let draftDollars = $state("");
  let seeded = $state(false);
  $effect(() => {
    const s = control.settings?.saved;
    if (!s || seeded) return;
    draftTokens = s.budget.maxTokens === null ? "" : String(s.budget.maxTokens);
    draftDollars = s.budget.maxDollars === null ? "" : String(s.budget.maxDollars);
    seeded = true;
  });
  const readOnly = $derived(control.settings?.readOnly ?? true);
  async function saveLimits(): Promise<void> {
    const s = control.settings?.saved;
    if (!s) return;
    // A number field binds a number (or null when blank), a seeded one a string.
    const num = (v: string | number | null | undefined): number | null => (v === null || v === undefined || String(v).trim() === "" ? null : Number(v));
    await control.saveSettings({ ...s, budget: { maxTokens: num(draftTokens), maxDollars: num(draftDollars) } });
    void refresh();
  }
  async function reset(): Promise<void> {
    const yes = await ask({
      title: "Count the budget from now?",
      body: "The ledger's figures since the last reset are cleared for every process. The limits stay as they are.",
      confirm: "Reset the budget",
      danger: true,
    });
    if (!yes) return;
    await control.resetBudget();
    void refresh();
  }

  /* ---- the figures ---- */
  // The limit counts the agents and the pipeline (`limited`), never the eval runs.
  const share = $derived.by(() => {
    if (!report) return null;
    const limits = report.limits;
    const parts: number[] = [];
    if (limits.maxTokens !== null && limits.maxTokens > 0) parts.push(report.limited.tokens / limits.maxTokens);
    if (limits.maxDollars !== null && limits.maxDollars > 0) parts.push(report.limited.dollars / limits.maxDollars);
    return parts.length > 0 ? Math.max(...parts) : null;
  });
  const hasEval = $derived((report?.eval.calls ?? 0) > 0);

  const split = $derived.by(() => {
    if (!report) return [];
    const t = report.total;
    const total = tokensOf(t) || 1;
    return [
      { key: "cached", label: "input from the cache", value: t.cachedInputTokens, cls: "s1" },
      { key: "uncached", label: "input, full price", value: Math.max(0, t.inputTokens - t.cachedInputTokens), cls: "s2" },
      { key: "output", label: "output", value: t.outputTokens, cls: "s3" }
    ].map((p) => ({ ...p, share: p.value / total }));
  });

  const models = $derived(report ? Object.entries(report.byModel).sort(([, a], [, b]) => tokensOf(b) - tokensOf(a)) : []);
  const modelMax = $derived(Math.max(1, ...models.map(([, u]) => tokensOf(u))));
  /** A model's eval runs' tokens (the part of its bar that is not under the limit). */
  const evalTokensOf = (model: string): number => {
    const u = report?.evalByModel[model];
    return u ? tokensOf(u) : 0;
  };
  const sourceMax = $derived(Math.max(1, ...(report?.bySource ?? []).map((r) => tokensOf(r.total))));
  const buildingMax = $derived(Math.max(1, ...(report?.byBuilding ?? []).map((r) => tokensOf(r.total))));
  const kindsSeen = $derived(KINDS.filter((k) => (report?.bySource ?? []).some((r) => r.kind === k.kind)));
  const pipelineTokens = $derived((report?.bySource ?? []).filter((r) => r.kind === "composer" || r.kind === "drafter").reduce((n, r) => n + tokensOf(r.total), 0));

  /* The sources: every row of the agents and the pipeline, and the eval
     runs' biggest EVAL_ROWS until all are asked for. */
  let allEval = $state(false);
  const evalRows = $derived((report?.bySource ?? []).filter((r) => r.kind === "eval"));
  const hiddenEval = $derived(allEval ? [] : evalRows.slice(EVAL_ROWS));
  const sources = $derived.by(() => {
    const hidden = new Set(hiddenEval.map((r) => r.key));
    return (report?.bySource ?? []).filter((r) => !hidden.has(r.key));
  });
  const hiddenTokens = $derived(hiddenEval.reduce((n, r) => n + tokensOf(r.total), 0));

  /* ---- tokens over time: cumulative, one minute a point; the eval runs on top ---- */
  let chartWidth = $state(640);
  const CHART_H = 180;
  const PAD = { left: 52, right: 12, top: 12, bottom: 26 };
  const series = $derived.by(() => {
    const points = report?.timeline ?? [];
    let tokens = 0;
    let evalTokens = 0;
    let dollars = 0;
    return points.map((m) => {
      tokens += m.tokens;
      evalTokens += m.eval.tokens;
      dollars += m.dollars;
      return { t: Date.parse(`${m.minute}:00Z`), minute: m.minute, tokens, evalTokens, limited: tokens - evalTokens, dollars, calls: m.calls, evalCalls: m.eval.calls, minuteTokens: m.tokens, minuteEval: m.eval.tokens };
    });
  });
  const geometry = $derived.by(() => {
    const pts = series;
    const w = Math.max(240, chartWidth);
    const innerW = w - PAD.left - PAD.right;
    const innerH = CHART_H - PAD.top - PAD.bottom;
    if (pts.length === 0) return null;
    const t0 = pts[0].t;
    const t1 = Math.max(pts[pts.length - 1].t, t0 + 60_000);
    const yMax = niceMax(pts[pts.length - 1].tokens);
    const x = (t: number) => PAD.left + ((t - t0) / (t1 - t0)) * innerW;
    const y = (v: number) => PAD.top + innerH - (v / yMax) * innerH;
    // A step line: a sum holds until the next minute with calls. Both lines step at the same minutes.
    const steps = (value: (p: (typeof pts)[number]) => number, before: (p: (typeof pts)[number]) => number): Array<[number, number]> => {
      const out: Array<[number, number]> = [[x(t0), y(0)]];
      for (const p of pts) out.push([x(p.t), y(value(p) - before(p))], [x(p.t), y(value(p))]);
      out.push([x(t1), y(value(pts[pts.length - 1]))]);
      return out;
    };
    const total = steps((p) => p.tokens, (p) => p.minuteTokens);
    const limited = steps((p) => p.limited, (p) => p.minuteTokens - p.minuteEval);
    const line = (points: Array<[number, number]>): string => points.map(([px, py], i) => `${i === 0 ? "M" : "L"} ${px} ${py}`).join(" ");
    const d = line(total);
    const dLimited = line(limited);
    // The agents' and the pipeline's area from the baseline; the eval runs' band between the two lines.
    const area = `${dLimited} L ${x(t1)} ${y(0)} Z`;
    const band = `${d} ${[...limited].reverse().map(([px, py]) => `L ${px} ${py}`).join(" ")} Z`;
    const ticksY = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ v: yMax * f, y: y(yMax * f) }));
    const span = t1 - t0;
    // Minutes only: a span of a few minutes gets its two ends, not a middle that repeats one of them.
    const ticksX = (span <= 3 * 60_000 ? [0, 1] : [0, 0.5, 1]).map((f) => ({ t: t0 + span * f, x: x(t0 + span * f) }));
    return { w, d, dLimited, area, band, x, y, ticksY, ticksX, t0, t1 };
  });
  function niceMax(v: number): number {
    if (v <= 0) return 1;
    const p = 10 ** Math.floor(Math.log10(v));
    for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
    return 10 * p;
  }
  const hhmm = (t: number): string => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });

  let hover = $state<{ i: number; x: number } | null>(null);
  function onMove(event: PointerEvent): void {
    const g = geometry;
    if (!g || series.length === 0) return;
    const rect = (event.currentTarget as SVGElement).getBoundingClientRect();
    const px = event.clientX - rect.left;
    let best = 0;
    for (let i = 1; i < series.length; i++) if (Math.abs(g.x(series[i].t) - px) < Math.abs(g.x(series[best].t) - px)) best = i;
    hover = { i: best, x: g.x(series[best].t) };
  }

  /* ---- the processes now: their own counters since they started ---- */
  const processes = $derived(byServer(control.peers, { all: true }));
  const usageTokens = (u: UsageView | undefined) => (u ? u.inputTokens + u.outputTokens : 0);

  let tip = $state<{ text: string; x: number; y: number } | null>(null);
  function showTip(event: PointerEvent, text: string): void {
    const el = event.currentTarget as HTMLElement;
    const host = el.closest(".usage")?.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    tip = { text, x: r.left - (host?.left ?? 0) + Math.min(r.width, 240), y: r.top - (host?.top ?? 0) };
  }
  const rowTip = (r: UsageRow): string =>
    `${r.label} (${kindLabel(r.kind)}): ${formatWhole(tokensOf(r.total))} tokens in ${r.total.calls} calls, ${cachedShare(r.total)} of the input cached, ${formatDollars(r.total.dollars)}; ${Object.keys(r.byModel).join(", ")}`;
  const modelTip = (model: string, u: UsageByModel): string => {
    const e = report?.evalByModel[model];
    const evalPart = e ? `; of them eval runs ${formatWhole(tokensOf(e))} tokens in ${e.calls} calls, ${formatDollars(e.dollars)} (not limited)` : "";
    return `${model}: ${formatWhole(tokensOf(u))} tokens in ${u.calls} calls, ${cachedShare(u)} cached, ${formatDollars(u.dollars)}${evalPart}`;
  };
</script>

<div class="usage" class:is-hidden={!visible}>
  <div class="usage-scroll">
    <Card title="Usage since the last reset" note={since ? `since ${since} UTC` : undefined}>
      {#snippet info()}
        <InfoTip label="About the usage">
          The owner's ledger since the last reset: every model call of the agent processes of this checkout (each agent, sub-agents
          included, the planning step, designs through /v1) and of the build pipeline (the composer's settlements and each building's
          draft), which the planner reports when it is started with the control service's address. Eval runs are in it too, from
          every checkout (worktrees and snapshots record here), marked "eval runs": in the statistics only, the limit neither counts
          nor stops them. Dollars are an estimate at the prices in the settings.
        </InfoTip>
      {/snippet}
      {#if problem}<p class="usage-problem">{problem}</p>{/if}
      {#if report?.exhausted}<p class="usage-spent" role="alert"><span aria-hidden="true">■</span> stopped: {report.exhausted}</p>{/if}
      <form class="limits" onsubmit={(e) => { e.preventDefault(); void saveLimits(); }}>
        <Field label="Token limit"><input type="number" min="1" step="1" placeholder="none" bind:value={draftTokens} disabled={readOnly} /></Field>
        <Field label="Dollar limit"><input type="number" min="0.01" step="0.01" placeholder="none" bind:value={draftDollars} disabled={readOnly} /></Field>
        <button class="primary" type="submit" disabled={readOnly}>Save limits</button>
        <button class="danger" type="button" onclick={() => void reset()} disabled={readOnly}>Reset the budget</button>
        <span class="limits-note">One limit for agents and pipeline; it stops both, never an eval run.</span>
      </form>
    </Card>

    {#if report}
      <section class="kpis" aria-label="Totals">
        <StatTile size="hero" label="tokens" value={formatTokens(report.total.tokens)}
          note="{formatWhole(report.total.tokens)} in {formatWhole(report.total.calls)} calls{hasEval ? ', eval runs included' : ''}" />
        <StatTile label="input from the cache" value={cachedShare(report.total)}
          note="{formatTokens(report.total.cachedInputTokens)} of {formatTokens(report.total.inputTokens)}" />
        <StatTile label="estimated cost" value={formatDollars(report.total.dollars)}
          note={report.total.unpricedTokens ? `+ ${formatTokens(report.total.unpricedTokens)} tok without a price` : "at the settings' prices"} />
        <StatTile label="pipeline" value={formatTokens(pipelineTokens)}
          note={report.total.tokens > 0 ? `${Math.round((pipelineTokens / report.total.tokens) * 100)}% of the tokens` : "no calls yet"} />
        <StatTile label="eval runs · not limited" value={formatTokens(report.eval.tokens)}
          note={hasEval ? `${formatWhole(report.eval.calls)} calls · ${formatDollars(report.eval.dollars)}${report.eval.unpricedTokens ? ` + ${formatTokens(report.eval.unpricedTokens)} tok without a price` : ""}` : "none since the reset"}>
          {#snippet lead()}<span class="swatch k-eval" aria-hidden="true"></span>{/snippet}
        </StatTile>
        <StatTile label="budget · agents and pipeline" value={share === null ? "no limit" : `${Math.min(999, Math.round(share * 100))}%`}
          tone={share === null ? "neutral" : share >= 1 ? "bad" : share >= 0.8 ? "warn" : "neutral"}
          note={hasEval ? `eval runs ${formatTokens(report.eval.tokens)} tok · ${formatDollars(report.eval.dollars)}: not counted` : "eval runs are never counted"}>
          {#if share === null}
            <span class="tile-line">spent {formatTokens(report.limited.tokens)} tok · {formatDollars(report.limited.dollars)}; set a limit above</span>
          {:else}
            <div class="meter" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(share * 100)} aria-label="Budget used by the agents and the pipeline">
              <div class="meter-fill" class:is-warn={share >= 0.8 && share < 1} class:is-bad={share >= 1} style:width="{Math.min(100, share * 100)}%"></div>
            </div>
            <span class="tile-line">
              spent
              {report.limits.maxTokens !== null ? `${formatTokens(report.limited.tokens)} / ${formatTokens(report.limits.maxTokens)} tok` : ""}
              {report.limits.maxDollars !== null ? ` ${formatDollars(report.limited.dollars)} / ${formatDollars(report.limits.maxDollars)}` : ""}
            </span>
          {/if}
        </StatTile>
      </section>

      <Card title="Tokens over time" note="Every call, summed by minute{hasEval ? '; the eval runs on top' : ''}">
        {#if hasEval}
          <ul class="legend">
            <li><span class="swatch s1"></span>agents and pipeline (under the limit)</li>
            <li><span class="swatch k-eval"></span>eval runs (not limited)</li>
          </ul>
        {/if}
        <div class="chart" bind:clientWidth={chartWidth}>
          {#if geometry}
            <svg width={geometry.w} height={CHART_H} role="img" aria-label="Tokens since the reset, summed by minute"
              onpointermove={onMove} onpointerleave={() => (hover = null)}>
              {#each geometry.ticksY as tick}
                <line class="grid" x1={PAD.left} x2={geometry.w - PAD.right} y1={tick.y} y2={tick.y} />
                <text class="axis" x={PAD.left - 6} y={tick.y + 4} text-anchor="end">{formatTokens(tick.v)}</text>
              {/each}
              {#each geometry.ticksX as tick, i}
                <text class="axis" x={tick.x} y={CHART_H - 8} text-anchor={i === 0 ? "start" : i === geometry.ticksX.length - 1 ? "end" : "middle"}>{hhmm(tick.t)}</text>
              {/each}
              <path class="area" d={geometry.area} />
              {#if hasEval}
                <defs>
                  <pattern id="usage-eval-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(135)">
                    <line class="hatch-line" x1="0" y1="0" x2="0" y2="6" />
                  </pattern>
                </defs>
                <path class="area-eval" d={geometry.band} />
                <path d={geometry.band} fill="url(#usage-eval-hatch)" />
                <path class="line" d={geometry.dLimited} />
                <path class="line-eval" d={geometry.d} />
              {:else}
                <path class="line" d={geometry.d} />
              {/if}
              {#if hover}
                {@const p = series[hover.i]}
                <line class="cross" x1={hover.x} x2={hover.x} y1={PAD.top} y2={CHART_H - PAD.bottom} />
                <circle class="dot" class:dot-eval={hasEval} cx={hover.x} cy={geometry.y(p.tokens)} r="4" />
              {/if}
            </svg>
            {#if hover}
              {@const p = series[hover.i]}
              <div class="chart-tip" style:left="{Math.min(hover.x + 10, geometry.w - 200)}px" style:top="8px">
                <strong>{hhmm(p.t)}</strong> · {formatWhole(p.tokens)} tokens so far{hasEval ? `, ${formatWhole(p.evalTokens)} of them eval runs` : ""}<br />
                this minute {formatWhole(p.minuteTokens)} in {p.calls} call{p.calls === 1 ? "" : "s"}{p.evalCalls ? ` (${p.evalCalls} eval)` : ""} · {formatDollars(p.dollars)} so far
              </div>
            {/if}
          {:else}
            <p class="empty">No model call since the reset.</p>
          {/if}
        </div>
      </Card>

      <div class="usage-grid">
        <Card title="Input and output">
          <div class="segbar" role="img" aria-label="Tokens by kind: {split.map((p) => `${p.label} ${Math.round(p.share * 100)}%`).join(', ')}">
            {#each split as part (part.key)}
              {#if part.value > 0}
                <div class="seg {part.cls}" style:flex-grow={part.value} title="{part.label}: {formatWhole(part.value)} tokens">
                  {#if part.share >= 0.12}<span>{Math.round(part.share * 100)}%</span>{/if}
                </div>
              {/if}
            {/each}
          </div>
          <ul class="legend">
            {#each split as part (part.key)}
              <li><span class="swatch {part.cls}"></span>{part.label} <span class="legend-figure">{formatTokens(part.value)}</span></li>
            {/each}
          </ul>
        </Card>

        <Card title="By model" note={hasEval ? "The eval runs' part at the end of each bar" : undefined}>
          {#if models.length === 0}<p class="empty">None yet.</p>{/if}
          {#if hasEval && models.length > 0}
            <ul class="legend">
              <li><span class="swatch s1"></span>agents and pipeline</li>
              <li><span class="swatch k-eval"></span>eval runs</li>
            </ul>
          {/if}
          <ul class="bars">
            {#each models as [model, u] (model)}
              {@const evalTokens = evalTokensOf(model)}
              <li class="bar-row" onpointerenter={(e) => showTip(e, modelTip(model, u))} onpointerleave={() => (tip = null)}>
                <span class="bar-name">{model}</span>
                <span class="bar-track bar-stack">
                  {#if tokensOf(u) - evalTokens > 0}<span class="bar s1" style:width="{((tokensOf(u) - evalTokens) / modelMax) * 100}%"></span>{/if}
                  {#if evalTokens > 0}<span class="bar k-eval" style:width="{(evalTokens / modelMax) * 100}%"></span>{/if}
                </span>
                <span class="bar-figure">{formatTokens(tokensOf(u))}{evalTokens > 0 ? ` (${formatTokens(evalTokens)} eval)` : ""} · {u.calls} calls · {formatDollars(u.dollars)}</span>
              </li>
            {/each}
          </ul>
        </Card>
      </div>

      <Card title="By agent and source" note="Who made the calls; an eval run's by run and bot">
        {#if report.bySource.length === 0}<p class="empty">None yet.</p>{/if}
        {#if kindsSeen.length > 1}
          <ul class="legend">
            {#each kindsSeen as k (k.kind)}<li><span class="swatch k-{k.kind}"></span>{k.label}</li>{/each}
          </ul>
        {/if}
        <ul class="bars">
          {#each sources as r (r.key)}
            <li class="bar-row" onpointerenter={(e) => showTip(e, rowTip(r))} onpointerleave={() => (tip = null)}>
              <!-- An eval row's label is long (run, server, start, bot): its kind in one word, the legend says the rest. -->
              <span class="bar-name">{r.label} <span class="bar-kind">{r.kind === "eval" ? "eval" : kindLabel(r.kind)}</span></span>
              <span class="bar-track"><span class="bar k-{r.kind}" style:width="{(tokensOf(r.total) / sourceMax) * 100}%"></span></span>
              <span class="bar-figure">{formatTokens(tokensOf(r.total))} · {r.total.calls} calls · {cachedShare(r.total)} cached · {formatDollars(r.total.dollars)}</span>
            </li>
          {/each}
        </ul>
        {#if hiddenEval.length > 0}
          <p class="more">
            {hiddenEval.length} more eval row{hiddenEval.length === 1 ? "" : "s"} ({formatTokens(hiddenTokens)} tokens)
            <button type="button" class="ghost" onclick={() => (allEval = true)}>Show all</button>
          </p>
        {:else if allEval && evalRows.length > EVAL_ROWS}
          <p class="more"><button type="button" class="ghost" onclick={() => (allEval = false)}>Show the eval runs' first {EVAL_ROWS} only</button></p>
        {/if}
      </Card>

      <Card title="By building" note="{report.byBuilding.length} building{report.byBuilding.length === 1 ? '' : 's'}">
        {#snippet info()}
          <InfoTip label="About the buildings">
            Each building's draft by the pipeline (its plot in a settlement) and each design an agent asked /v1 for, an eval run's
            agent's too (marked "eval run"). A settlement's composition counts under "pipeline: composer" above, not here.
          </InfoTip>
        {/snippet}
        {#if report.byBuilding.length === 0}<p class="empty">No building drafted since the reset.</p>{/if}
        <ul class="bars">
          {#each report.byBuilding as r (r.key)}
            <li class="bar-row" onpointerenter={(e) => showTip(e, rowTip(r))} onpointerleave={() => (tip = null)}>
              <span class="bar-name">{r.label} <span class="bar-kind">{r.kind === "eval" ? "eval" : r.key.split("/")[0]}</span></span>
              <span class="bar-track"><span class="bar {r.kind === 'eval' ? 'k-eval' : 's1'}" style:width="{(tokensOf(r.total) / buildingMax) * 100}%"></span></span>
              <span class="bar-figure">{formatTokens(tokensOf(r.total))} · {r.total.calls} call{r.total.calls === 1 ? "" : "s"} · {formatDollars(r.total.dollars)}</span>
            </li>
          {/each}
        </ul>
      </Card>
    {/if}

    <Card title="Processes and agents now" note="Each process's own count since it started, eval runs included">
      <table class="usage-table">
        <thead><tr><th>server</th><th>process</th><th>agent</th><th class="num">calls</th><th class="num">tokens</th><th class="num">cached</th><th class="num">cost</th></tr></thead>
        <tbody>
          {#each processes as group (group.key)}
            {#each group.processes as p (p.entry.id)}
              {#each p.summary?.agents ?? [] as a (a.name)}
                <tr>
                  <td>{group.label}</td>
                  <td>{p.entry.label}</td>
                  <td>{a.role === "sub" ? "↳ " : ""}{a.name}</td>
                  <td class="num">{formatWhole(a.usage.llmCalls)}</td>
                  <td class="num">{formatTokens(usageTokens(a.usage))}</td>
                  <td class="num">{cachedShare(a.usage)}</td>
                  <td class="num">{formatDollars(a.usage.dollars)}</td>
                </tr>
              {/each}
            {/each}
          {/each}
        </tbody>
      </table>
      {#if processes.length === 0}<p class="empty">No process with a control service is listed.</p>{/if}
    </Card>
  </div>
  {#if tip}<div class="row-tip" role="tooltip" style:left="{tip.x}px" style:top="{tip.y - 6}px">{tip.text}</div>{/if}
</div>

<style>
  /* The palette (--viz-1 to --viz-7, --viz-grid) is app.css's, validated
     there against --panel. 6v: the eval runs take its green (--viz-7), near
     the design kind's aqua and, for deuteranopes, the planning step's orange,
     so every eval mark also carries a hatch and every row its kind in words. */
  .usage {
    position: relative;
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
  }
  .usage.is-hidden { display: none; }
  .usage-scroll { overflow: auto; padding: var(--space-5) var(--space-5) var(--space-8); display: flex; flex-direction: column; gap: var(--space-4); flex: 1 1 auto; min-height: 0; }
  /* A panel keeps its own height (app.css's .panel shrinks in a column otherwise): the column scrolls. */
  .usage-scroll > :global(*) { flex: 0 0 auto; }
  .usage-problem { margin: 0; color: var(--warn); }
  .usage-spent { margin: 0; color: var(--danger); }
  .limits { display: flex; flex-wrap: wrap; align-items: end; gap: var(--space-3); }
  .limits :global(.ui-field) { width: 180px; }
  .limits-note { color: var(--muted); font-size: var(--text-sm); padding-bottom: 8px; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: var(--space-3); }
  .tile-line { color: var(--muted); font-size: var(--text-sm); }
  .meter { height: 8px; margin: 4px 0 2px; border-radius: 4px; background: var(--panel-2); overflow: hidden; }
  .meter-fill { height: 100%; border-radius: 4px; background: var(--viz-1); }
  .meter-fill.is-warn { background: var(--warn); }
  .meter-fill.is-bad { background: var(--danger); }
  .chart { position: relative; width: 100%; }
  .chart svg { display: block; }
  .grid { stroke: var(--viz-grid); stroke-width: 1; }
  .axis { fill: var(--muted); font-size: var(--text-xs); font-variant-numeric: tabular-nums; }
  .area { fill: var(--viz-1); opacity: 0.18; }
  .area-eval { fill: var(--viz-7); opacity: 0.18; }
  .line { fill: none; stroke: var(--viz-1); stroke-width: 2; stroke-linejoin: round; }
  .line-eval { fill: none; stroke: var(--viz-7); stroke-width: 2; stroke-linejoin: round; }
  .cross { stroke: var(--line-strong); stroke-width: 1; }
  .dot { fill: var(--viz-1); stroke: var(--panel); stroke-width: 2; }
  .dot.dot-eval { fill: var(--viz-7); }
  .more { margin: 0; color: var(--muted); font-size: var(--text-sm); display: flex; align-items: center; gap: var(--space-2); }
  .chart-tip, .row-tip {
    position: absolute;
    pointer-events: none;
    background: var(--panel-2);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    padding: var(--space-2) var(--space-3);
    font-size: var(--text-sm);
    color: var(--text);
    max-width: 360px;
    z-index: 5;
  }
  .row-tip { transform: translateY(-100%); }
  .empty { color: var(--muted); margin: 0; }
  .legend-figure, .bar-kind { color: var(--muted); font-size: var(--text-xs); }
  .usage-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: var(--space-4); }
  .segbar { display: flex; gap: 2px; height: 40px; }
  .seg { min-width: 4px; border-radius: 4px; display: flex; align-items: center; justify-content: center; color: var(--on-fill); font-size: var(--text-sm); font-weight: 600; }
  .legend { list-style: none; display: flex; flex-wrap: wrap; gap: 6px 16px; padding: 0; margin: 0; font-size: var(--text-sm); color: var(--text); }
  .legend li { display: flex; align-items: center; gap: 6px; }
  .swatch { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
  .bars { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 6px; }
  /* Each row is its own grid: the figures' column has a fixed width so the bars of all rows start and scale alike. */
  .bar-row { display: grid; grid-template-columns: minmax(90px, 2fr) minmax(60px, 3fr) minmax(8rem, 19rem); align-items: center; gap: var(--space-3); padding: 4px 6px; border-radius: var(--radius-sm); font-size: var(--text-sm); }
  .bar-row:hover, .bar-row:focus { background: var(--panel-2); outline: none; }
  .bar-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .bar-track { height: 12px; display: block; }
  .bar { display: block; height: 100%; min-width: 2px; border-radius: 0 4px 4px 0; }
  /* A bar of two parts (a model's: under the limit, then eval runs): a 2px gap, the round end on the last. */
  .bar-stack { display: flex; gap: 2px; }
  .bar-stack .bar { flex: 0 0 auto; border-radius: 0; }
  .bar-stack .bar:last-child { border-radius: 0 4px 4px 0; }
  .bar-figure { color: var(--muted); font-size: var(--text-xs); font-variant-numeric: tabular-nums; white-space: nowrap; text-align: right; overflow: hidden; text-overflow: ellipsis; }
  .s1, .k-agent { background: var(--viz-1); }
  .s2, .k-planning { background: var(--viz-2); }
  .s3, .k-design { background: var(--viz-3); }
  .k-composer { background: var(--viz-4); }
  .k-drafter { background: var(--viz-5); }
  .k-other { background: var(--viz-6); }
  /* Eval runs: green and a 135° hatch, tone on tone, so they are told from
     the design kind's aqua and (deuteranopia) the planning step's orange
     without colour too. */
  .k-eval {
    background-color: var(--viz-7);
    background-image: repeating-linear-gradient(135deg, rgba(0, 0, 0, 0.32) 0 2px, transparent 2px 6px);
  }
  .hatch-line { stroke: var(--viz-7); stroke-width: 2; opacity: 0.55; }
  .usage-table { width: 100%; border-collapse: collapse; font-size: var(--text-sm); }
  .usage-table th, .usage-table td { text-align: left; padding: 7px var(--space-2); border-bottom: 1px solid var(--line); }
  .usage-table th { color: var(--muted); font-size: var(--text-xs); font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; }
  .usage-table tbody tr:hover { background: var(--panel-2); }
  .usage-table .num { text-align: right; font-variant-numeric: tabular-nums; }
  @media (max-width: 640px) {
    .bar-row { grid-template-columns: 1fr; gap: 2px; }
  }
</style>
