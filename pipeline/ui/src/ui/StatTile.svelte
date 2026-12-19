<script lang="ts">
  /* One figure with its name (ui1): what an overview is read by. The figure is
     large, its name small above it, and a line below says what it counts.
     ui2: `lead` goes before the name (a chart's swatch), `children` under the
     figure (a meter), `unit` after it in the small ink, and `size` makes the
     figure the page's largest ("hero") or a word that has to fit ("word"). */
  import type { Snippet } from "svelte";
  import type { Tone } from "./tone";

  let { label, value, note, tone = "neutral", unit, size = "figure", lead, children }: {
    label: string;
    value: string | number;
    note?: string;
    tone?: Tone;
    unit?: string;
    size?: "figure" | "hero" | "word";
    lead?: Snippet;
    children?: Snippet;
  } = $props();
</script>

<div class="tile tone-{tone} size-{size}">
  <p class="tile-label">{#if lead}{@render lead()}{/if}{label}</p>
  <p class="tile-value">{value}{#if unit}<span class="tile-unit">{unit}</span>{/if}</p>
  {#if children}{@render children()}{/if}
  {#if note}<p class="tile-note">{note}</p>{/if}
</div>

<style>
  .tile {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    padding: var(--space-4) var(--space-5);
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
  }
  .tile p { margin: 0; }
  .tile-label { display: flex; align-items: center; gap: 6px; color: var(--muted); font-size: var(--text-xs); font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; }
  .tile-value { font-size: var(--text-2xl); font-weight: 600; font-variant-numeric: tabular-nums; line-height: 1.2; overflow-wrap: anywhere; }
  .size-hero .tile-value { font-size: var(--text-3xl); }
  .size-word .tile-value { font-size: var(--text-lg); line-height: 31px; }
  .tile-unit { margin-left: 0.3em; color: var(--muted); font-size: var(--text-sm); font-weight: 400; }
  .tile-note { color: var(--muted); font-size: var(--text-sm); }
  .tone-ok .tile-value { color: var(--accent); }
  .tone-warn .tile-value { color: var(--warn); }
  .tone-bad .tile-value { color: var(--danger); }
  .tone-info .tile-value { color: var(--info); }
</style>
