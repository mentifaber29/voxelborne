<script lang="ts">
  /* stats1: every run on one minute axis, newest at the top: its length as a
     track, a dot where it reached each milestone (the milestones' hues), a
     cross where it died. A row's tooltip says the whole run. */
  import { MILESTONES, MILESTONE_LABELS, type RunRecord } from "../../../../../src/stats/types";
  import { MILESTONE_VAR, dimensionName, mins, runName, startOf } from "./shared";

  let { runs }: { runs: RunRecord[] } = $props();

  const ROW = 20;
  const LEFT = 132;
  const RIGHT = 14;
  const AXIS_H = 22;
  /** About the tooltip's height (four lines). */
  const TIP_H = 78;
  let width = $state(800);

  const ordered = $derived([...runs].sort((a, b) => b.startedAt.localeCompare(a.startedAt)));
  const xMax = $derived(Math.max(60, ...runs.map((r) => Math.max(r.minutes, r.budgetMinutes ?? 0))));
  const w = $derived(Math.max(360, width));
  const x = (m: number): number => LEFT + (Math.max(0, m) / xMax) * (w - LEFT - RIGHT);
  const ticks = $derived.by(() => {
    const step = xMax > 240 ? 60 : xMax > 90 ? 30 : 10;
    const out: number[] = [];
    for (let m = 0; m <= xMax + 0.01; m += step) out.push(m);
    return out;
  });
  const height = $derived(ordered.length * ROW + 6);

  let hover = $state<{ i: number; y: number } | null>(null);
  function tipOf(r: RunRecord): string {
    const reached = MILESTONES.filter((m) => r.milestones[m] !== undefined).map((m) => `${MILESTONE_LABELS[m]} ${r.milestones[m]}`);
    const deaths = r.deaths.map((d) => `${d.minute} min ${d.cause ?? d.label} (${dimensionName(d.dimension)})`);
    return [
      `${runName(r)} · ${startOf(r.startedAt)} · ${r.mode} · ${r.version.commit ?? "version unknown"}${r.server !== null ? ` · server ${r.server}` : ""}`,
      `${r.outcome} after ${mins(r.minutes)}`,
      reached.length > 0 ? `reached: ${reached.join(", ")} min` : "no milestone",
      deaths.length > 0 ? `died: ${deaths.join("; ")}` : "no death"
    ].join("\n");
  }
</script>

<div class="timeline" bind:clientWidth={width}>
  <svg class="axis-row" width={w} height={AXIS_H} aria-hidden="true">
    {#each ticks as m}
      <text class="axis" x={x(m)} y={AXIS_H - 7} text-anchor={m === 0 ? "start" : "middle"}>{m === 0 ? "0 min" : m}</text>
    {/each}
  </svg>
  <div class="timeline-scroll">
    <svg width={w} height={height} role="img" aria-label="Each run's milestones and deaths by minute, newest first" onpointerleave={() => (hover = null)}>
      {#each ticks as m}
        <line class="grid" x1={x(m)} x2={x(m)} y1="0" y2={height} />
      {/each}
      {#each ordered as r, i (r.id)}
        {@const y = i * ROW + ROW / 2}
        <!-- The whole row takes the pointer: its marks lie over the hit area and would keep it from it. -->
        <g class="run-row" class:is-hover={hover?.i === i} onpointerenter={() => (hover = { i, y: i * ROW })} role="presentation">
          <rect class="row-hit" x="0" y={i * ROW} width={w} height={ROW} />
          <text class="row-label" x={LEFT - 8} y={y + 4} text-anchor="end">{runName(r).slice(0, 18)}</text>
          {#if r.budgetMinutes !== null}
            <line class="budget" x1={x(r.budgetMinutes)} x2={x(r.budgetMinutes)} y1={y - 5} y2={y + 5} />
          {/if}
          <line class="track" class:is-open={r.outcome === "running" || r.outcome === "aborted"} x1={x(0)} x2={x(r.minutes)} y1={y} y2={y} />
          {#each MILESTONES as m}
            {#if r.milestones[m] !== undefined}
              <circle class="mark" cx={x(r.milestones[m] as number)} cy={y} r="4.5" style:fill={MILESTONE_VAR[m]} />
            {/if}
          {/each}
          {#each r.deaths as d}
            <g class="death" transform="translate({x(d.minute)}, {y})">
              <line x1="-4.5" y1="-4.5" x2="4.5" y2="4.5" />
              <line x1="-4.5" y1="4.5" x2="4.5" y2="-4.5" />
            </g>
          {/each}
        </g>
      {/each}
    </svg>
    {#if hover && ordered[hover.i]}
      <!-- Under the row, or over it for the last rows, so the scroll box does not cut it. -->
      <div class="chart-tip" style:top="{hover.y + ROW + TIP_H > height ? Math.max(0, hover.y - TIP_H) : hover.y + ROW + 2}px" style:left="{LEFT}px">{tipOf(ordered[hover.i])}</div>
    {/if}
  </div>
  {#if ordered.length === 0}<p class="empty">No run in the filter.</p>{/if}
</div>

<style>
  .timeline { position: relative; width: 100%; }
  .timeline svg { display: block; }
  .timeline-scroll { position: relative; max-height: 520px; overflow-y: auto; overflow-x: hidden; }
  .grid { stroke: var(--viz-grid); stroke-width: 1; }
  .axis { fill: var(--muted); font-size: var(--text-xs); font-variant-numeric: tabular-nums; }
  .row-label { fill: var(--text); font-size: var(--text-xs); }
  .row-hit { fill: transparent; }
  .run-row.is-hover .row-hit { fill: var(--panel-2); }
  .track { stroke: var(--line-strong); stroke-width: 2; stroke-linecap: round; }
  .track.is-open { stroke-dasharray: 3 3; }
  .budget { stroke: var(--muted); stroke-width: 1; opacity: 0.6; }
  .mark { stroke: var(--panel); stroke-width: 2; }
  .death line { stroke: var(--danger); stroke-width: 2; stroke-linecap: round; }
  .chart-tip {
    position: absolute;
    pointer-events: none;
    white-space: pre-line;
    background: var(--panel-2);
    border: 1px solid var(--line-strong);
    border-radius: 6px;
    padding: 6px 8px;
    font-size: var(--text-sm);
    color: var(--text);
    max-width: 520px;
    z-index: 5;
  }
  .empty { color: var(--muted); margin: 8px 0 0; }
</style>
