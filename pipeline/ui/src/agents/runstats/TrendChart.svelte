<script lang="ts">
  /* stats1: how far each run got, in the order they started: one mark a run
     at the level of its furthest milestone (a cross when it died), the mean of
     the last runs as a line, and where the code version changed. */
  import type { TrendPoint } from "../../../../../src/stats/aggregate";
  import { MILESTONES, MILESTONE_LABELS } from "../../../../../src/stats/types";
  import { MILESTONE_VAR, mins, runName, startOf } from "./shared";

  let { points, window }: { points: TrendPoint[]; window: number } = $props();

  const H = 230;
  const PAD = { left: 104, right: 14, top: 18, bottom: 22 };
  let width = $state(700);
  const w = $derived(Math.max(320, width));
  const levels = [-1, ...MILESTONES.map((_, i) => i)];
  const levelName = (l: number): string => (l < 0 ? "none" : MILESTONE_LABELS[MILESTONES[l]]);
  const x = (i: number): number => PAD.left + ((i + 0.5) / Math.max(1, points.length)) * (w - PAD.left - PAD.right);
  const y = (level: number): number => PAD.top + ((MILESTONES.length - 1 - level) / MILESTONES.length) * (H - PAD.top - PAD.bottom);
  const line = $derived(points.map((p, i) => `${i === 0 ? "M" : "L"} ${x(i)} ${y(p.rolling)}`).join(" "));
  /** Where the version changes, labelled when there is room since the last label. */
  const changes = $derived.by(() => {
    const out: Array<{ x: number; label: string | null }> = [];
    let lastLabelX = -Infinity;
    points.forEach((p, i) => {
      if (i === 0 || p.version === points[i - 1].version) return;
      const at = (x(i - 1) + x(i)) / 2;
      const room = at - lastLabelX > 56;
      if (room) lastLabelX = at;
      out.push({ x: at, label: room ? (p.version ?? "?") : null });
    });
    return out;
  });

  let hover = $state<number | null>(null);
  function onMove(event: PointerEvent): void {
    if (points.length === 0) return;
    const rect = (event.currentTarget as SVGElement).getBoundingClientRect();
    const px = event.clientX - rect.left;
    const i = Math.round(((px - PAD.left) / (w - PAD.left - PAD.right)) * points.length - 0.5);
    hover = Math.min(points.length - 1, Math.max(0, i));
  }
  const color = (level: number): string => (level < 0 ? "var(--muted)" : MILESTONE_VAR[MILESTONES[level]]);
</script>

<div class="trend" bind:clientWidth={width}>
  {#if points.length === 0}
    <p class="empty">No run in the filter.</p>
  {:else}
    <svg width={w} height={H} role="img" aria-label="The furthest milestone of each run in start order, with the mean of the last {window} runs" onpointermove={onMove} onpointerleave={() => (hover = null)}>
      {#each levels as l}
        <line class="grid" x1={PAD.left} x2={w - PAD.right} y1={y(l)} y2={y(l)} />
        <text class="axis" x={PAD.left - 6} y={y(l) + 4} text-anchor="end">{levelName(l)}</text>
      {/each}
      {#each changes as c}
        <line class="version" x1={c.x} x2={c.x} y1={PAD.top - 8} y2={H - PAD.bottom} />
        {#if c.label}<text class="axis version-label" x={c.x + 3} y={PAD.top - 8}>{c.label}</text>{/if}
      {/each}
      <path class="rolling" d={line} />
      {#each points as p, i (p.id)}
        {#if p.died}
          <g class="cross" transform="translate({x(i)}, {y(p.furthest)})" style:stroke={color(p.furthest)}>
            <line x1="-4.5" y1="-4.5" x2="4.5" y2="4.5" />
            <line x1="-4.5" y1="4.5" x2="4.5" y2="-4.5" />
          </g>
        {:else}
          <circle class="dot" class:is-open={p.outcome === "running" || p.outcome === "aborted"} cx={x(i)} cy={y(p.furthest)} r="4.5" style:fill={color(p.furthest)} style:stroke={p.outcome === "running" || p.outcome === "aborted" ? color(p.furthest) : undefined} />
        {/if}
      {/each}
      {#if hover !== null}
        <line class="cross-hair" x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={H - PAD.bottom} />
      {/if}
      <text class="axis" x={PAD.left} y={H - 6}>first run</text>
      <text class="axis" x={w - PAD.right} y={H - 6} text-anchor="end">latest</text>
    </svg>
    {#if hover !== null}
      {@const p = points[hover]}
      <div class="chart-tip" style:left="{Math.min(x(hover) + 10, w - 300)}px" style:top="8px">
        <strong>{runName(p)}</strong> · {startOf(p.startedAt)} · {p.version ?? "version unknown"}<br />
        {p.furthest < 0 ? "no milestone" : `furthest: ${levelName(p.furthest)} at ${mins(p.milestones[MILESTONES[p.furthest]])}`}<br />
        {p.outcome}{p.died ? ", died" : ""} after {mins(p.minutes)} · the last {window} reached {(p.rolling + 1).toFixed(1)} of {MILESTONES.length} milestones on average
      </div>
    {/if}
  {/if}
</div>

<style>
  .trend { position: relative; width: 100%; margin-top: 8px; }
  .trend svg { display: block; }
  .grid { stroke: var(--viz-grid); stroke-width: 1; }
  .axis { fill: var(--muted); font-size: var(--text-xs); }
  .version { stroke: var(--line-strong); stroke-width: 1; stroke-dasharray: 2 3; }
  .version-label { font-size: var(--text-xs); }
  .rolling { fill: none; stroke: var(--text); stroke-width: 2; opacity: 0.55; stroke-linejoin: round; }
  .dot { stroke: var(--panel); stroke-width: 2; }
  .dot.is-open { fill: var(--panel) !important; stroke-width: 2; }
  .cross line { stroke-width: 2.5; stroke-linecap: round; }
  .cross-hair { stroke: var(--line-strong); stroke-width: 1; }
  .chart-tip {
    position: absolute;
    pointer-events: none;
    background: var(--panel-2);
    border: 1px solid var(--line-strong);
    border-radius: 6px;
    padding: 6px 8px;
    font-size: var(--text-sm);
    color: var(--text);
    max-width: 320px;
    z-index: 5;
  }
  .empty { color: var(--muted); margin: 8px 0 0; }
</style>
