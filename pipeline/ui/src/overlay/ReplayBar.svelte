<script lang="ts">
  /* The replay's controls: play, the speed, a scrub bar with the trace's marks
     (tasks, reflexes, deaths), and where the play head is, in the trace and on
     the wall clock when the trace has its anchor. */
  import { clockText, type Replay } from "./replay.svelte";

  let { replay }: { replay: Replay } = $props();

  const tl = $derived(replay.timeline);
  const span = $derived(tl ? Math.max(1, tl.end - tl.start) : 1);
  const wall = $derived(tl?.clock ? new Date(tl.clock.t0EpochMs + replay.t).toLocaleTimeString() : null);
  const speeds = [0.5, 1, 2, 5, 10, 30];
</script>

{#if tl}
  <div class="rp">
    <button type="button" onclick={() => replay.jump(-1)} title="the mark before">⏮</button>
    <button type="button" onclick={() => replay.toggle()}>{replay.playing ? "Pause" : "Play"}</button>
    <button type="button" onclick={() => replay.jump(1)} title="the next mark">⏭</button>
    <select bind:value={replay.speed} aria-label="speed">
      {#each speeds as s (s)}<option value={s}>{s}×</option>{/each}
    </select>
    <div class="rp-track">
      <input
        type="range"
        min={tl.start}
        max={tl.end}
        step="50"
        value={replay.t}
        oninput={(e) => replay.seek(Number((e.currentTarget as HTMLInputElement).value))}
        aria-label="time in the trace"
      />
      <div class="rp-marks" aria-hidden="true">
        {#each tl.marks as m, i (i)}
          <i class="rp-mark rp-{m.kind}" style:left="{((m.t - tl.start) / span) * 100}%" title={m.label}></i>
        {/each}
      </div>
    </div>
    <span class="rp-time">{clockText(replay.t - tl.start, true)} / {clockText(tl.end - tl.start)}{wall ? ` · ${wall}` : ""}</span>
  </div>
{/if}

<style>
  .rp { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .rp select { background: var(--panel-2); color: var(--text); border: 1px solid var(--line); border-radius: 6px; padding: 3px 4px; }
  .rp-track { position: relative; flex: 1 1 260px; min-width: 160px; }
  .rp-track input { width: 100%; margin: 0; }
  .rp-marks { position: absolute; left: 0; right: 0; bottom: -5px; height: 5px; pointer-events: none; }
  .rp-mark { position: absolute; width: 2px; height: 5px; transform: translateX(-1px); }
  .rp-task { background: var(--accent); }
  .rp-reflex { background: var(--warn); opacity: 0.7; }
  .rp-death { background: var(--danger); width: 3px; }
  .rp-program { background: var(--muted); }
  .rp-time { font-variant-numeric: tabular-nums; color: var(--muted); font-size: 12px; white-space: nowrap; }
</style>
