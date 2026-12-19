<script lang="ts">
  /* stats1: each run that entered the Nether, by when (minutes) and with how
     many meals; a cross where it then died in the Nether. The owner's
     question: does a late entry, or little food, end in the Nether? */
  import type { NetherPoint } from "../../../../../src/stats/aggregate";
  import { mins, niceMax, runName } from "./shared";

  let { points, budget }: { points: NetherPoint[]; budget: number } = $props();

  const H = 240;
  const PAD = { left: 44, right: 14, top: 22, bottom: 30 };
  let width = $state(520);
  const w = $derived(Math.max(300, width));
  const xMax = $derived(Math.max(budget, ...points.map((p) => p.entry)));
  const yMax = $derived(niceMax(Math.max(10, ...points.map((p) => p.meals ?? 0))));
  const x = (m: number): number => PAD.left + (m / xMax) * (w - PAD.left - PAD.right);
  const y = (v: number): number => PAD.top + (1 - v / yMax) * (H - PAD.top - PAD.bottom);
  const xTicks = $derived.by(() => {
    const out: number[] = [];
    for (let m = 0; m <= xMax + 0.01; m += xMax > 200 ? 60 : 30) out.push(m);
    return out;
  });
  // niceMax gives 1, 2, 2.5 or 5 times a power of ten: fifths of it are round.
  const yTicks = $derived([0, 0.2, 0.4, 0.6, 0.8, 1].map((f) => Math.round(yMax * f * 10) / 10));

  let hover = $state<number | null>(null);
  function onMove(event: PointerEvent): void {
    const rect = (event.currentTarget as SVGElement).getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    let best: number | null = null;
    let bestD = 16;
    points.forEach((p, i) => {
      const d = Math.hypot(x(p.entry) - px, y(p.meals ?? 0) - py);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    hover = best;
  }
</script>

<div class="scatter" bind:clientWidth={width}>
  <ul class="legend">
    <li><span class="swatch dot-swatch"></span>no death in the Nether</li>
    <li><span class="cross-swatch" aria-hidden="true">✕</span>died in the Nether</li>
  </ul>
  {#if points.length === 0}
    <p class="empty">No run in the filter entered the Nether.</p>
  {:else}
    <svg width={w} height={H} role="img" aria-label="Nether entry minute against meals carried, crosses for a death in the Nether" onpointermove={onMove} onpointerleave={() => (hover = null)}>
      {#each yTicks as v}
        <line class="grid" x1={PAD.left} x2={w - PAD.right} y1={y(v)} y2={y(v)} />
        <text class="axis" x={PAD.left - 6} y={y(v) + 4} text-anchor="end">{v}</text>
      {/each}
      {#each xTicks as m}
        <text class="axis" x={x(m)} y={H - 12} text-anchor="middle">{m}</text>
      {/each}
      <text class="axis" x={w - PAD.right} y={H - 0} text-anchor="end">minute of the Nether entry</text>
      <text class="axis" x="2" y="10">meals carried</text>
      {#each points as p, i (p.id)}
        {#if p.diedInNether}
          <g class="cross" class:is-hover={hover === i} transform="translate({x(p.entry)}, {y(p.meals ?? 0)})">
            <line x1="-5" y1="-5" x2="5" y2="5" />
            <line x1="-5" y1="5" x2="5" y2="-5" />
          </g>
        {:else}
          <circle class="dot" class:is-hover={hover === i} cx={x(p.entry)} cy={y(p.meals ?? 0)} r="5" />
        {/if}
      {/each}
    </svg>
    {#if hover !== null}
      {@const p = points[hover]}
      <div class="chart-tip" style:left="{Math.min(x(p.entry) + 12, w - 260)}px" style:top="{Math.max(0, y(p.meals ?? 0) - 10)}px">
        <strong>{runName(p)}</strong> · entered at {mins(p.entry)}<br />
        {p.meals ?? "?"} meals, food bar {p.food ?? "?"}, health {p.health ?? "?"}, {p.pieces ?? "?"} of 4 armour pieces<br />
        {p.diedInNether ? `died in the Nether ${mins(p.minutesToDeath)} after the entry` : `no death in the Nether (${p.outcome})`}
      </div>
    {/if}
  {/if}
</div>

<style>
  .scatter { position: relative; width: 100%; }
  .scatter svg { display: block; margin-top: 6px; }
  .grid { stroke: var(--viz-grid); stroke-width: 1; }
  .axis { fill: var(--muted); font-size: var(--text-xs); font-variant-numeric: tabular-nums; }
  .dot { fill: var(--viz-1); stroke: var(--panel); stroke-width: 2; }
  .dot.is-hover { stroke: var(--text); }
  .cross line { stroke: var(--danger); stroke-width: 2.5; stroke-linecap: round; }
  .cross.is-hover line { stroke-width: 3.5; }
  .legend { list-style: none; display: flex; flex-wrap: wrap; gap: 6px 14px; padding: 0; margin: 8px 0 0; font-size: var(--text-sm); color: var(--text); }
  .legend li { display: flex; align-items: center; gap: 6px; }
  .swatch { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
  .dot-swatch { background: var(--viz-1); }
  .cross-swatch { color: var(--danger); font-weight: 700; font-size: var(--text-sm); }
  .chart-tip {
    position: absolute;
    pointer-events: none;
    background: var(--panel-2);
    border: 1px solid var(--line-strong);
    border-radius: 6px;
    padding: 6px 8px;
    font-size: var(--text-sm);
    color: var(--text);
    max-width: 280px;
    z-index: 5;
  }
  .empty { color: var(--muted); margin: 8px 0 0; }
</style>
