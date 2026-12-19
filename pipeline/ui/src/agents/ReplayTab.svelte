<script lang="ts">
  /* ov1, offline: a trace file replayed through the same reducer and views as the
     live card, the way a video renderer will read it. Open this agent's own trace
     or any .jsonl from disk, then play or scrub its timeline. */
  import ActivityCard from "../overlay/ActivityCard.svelte";
  import HotbarView from "../overlay/HotbarView.svelte";
  import ReplayBar from "../overlay/ReplayBar.svelte";
  import { Replay } from "../overlay/replay.svelte";
  import { control } from "./control.svelte";
  import type { AgentView } from "./types";

  let { agent }: { agent: AgentView } = $props();

  const replay = new Replay();
  let busy = $state(false);

  async function openOwn() {
    busy = true;
    await replay.loadUrl(control.traceUrl(agent.name));
    busy = false;
  }

  async function openFile(event: Event) {
    const file = (event.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    busy = true;
    await replay.loadFile(file);
    busy = false;
  }

  $effect(() => () => replay.stop());

  const overlayHref = $derived(replay.source.startsWith("/") ? `/overlay?trace=${encodeURIComponent(replay.source)}&t=${Math.round(replay.t)}` : null);
</script>

<div class="replay">
  <div class="replay-open">
    <button type="button" disabled={busy || !agent.traceFile} onclick={openOwn} title={agent.traceFile ?? "no trace file"}>Replay {agent.name}'s trace</button>
    <label class="replay-file">
      <span>or open a trace file (.jsonl)</span>
      <input type="file" accept=".jsonl,.json,.txt,application/x-ndjson" onchange={openFile} />
    </label>
    {#if replay.timeline}
      <span class="item-meta">{replay.source.split(/[\\/]/).at(-1)} · {replay.timeline.times.length} states</span>
      {#if overlayHref}<a class="replay-link" href={overlayHref} target="_blank" rel="noopener">this moment on the overlay page</a>{/if}
    {/if}
  </div>
  {#if replay.error}<p class="replay-error">{replay.error}</p>{/if}
  {#if replay.timeline && replay.state}
    <ReplayBar {replay} />
    <div class="replay-stage">
      <HotbarView state={replay.state} slot={30} gear={true} />
      <ActivityCard state={replay.state} now={replay.t} width={null} />
    </div>
  {:else if !replay.error}
    <p class="item-sub">The overlay of a recorded run: the same reducer folds the trace file the views read live, so a video's overlay will show what this shows.</p>
  {/if}
</div>

<style>
  .replay { display: flex; flex-direction: column; gap: var(--space-3); }
  .replay-open { display: flex; align-items: center; gap: var(--space-3); flex-wrap: wrap; }
  .replay-file { display: inline-flex; align-items: center; gap: var(--space-2); color: var(--muted); font-size: var(--text-sm); }
  .replay-file input { max-width: 260px; font-size: var(--text-sm); }
  .replay-link { color: var(--accent); font-size: var(--text-sm); }
  .replay-error { margin: 0; color: var(--danger); }
  /* The overlay's own views (overlay/), drawn exactly as over a video: the checker is the video. */
  .replay-stage { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--space-4); padding: var(--space-3); border-radius: var(--radius-md); background: var(--checker); }
</style>
