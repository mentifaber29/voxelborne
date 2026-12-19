<script lang="ts">
  /* The last lines of a run's log (stage 4), as `docker logs` gives them, its
     two streams in the order they were written. The supervisor bounds them
     and hides every value of .env in them. Read again on Refresh, and every
     few seconds while the run runs. */
  import Card from "../ui/Card.svelte";
  import Icon from "../ui/Icon.svelte";
  import { supervisor } from "./supervisor.svelte";

  let { id, title, running, onclose }: { id: string; title: string; running: boolean; onclose: () => void } = $props();

  const SIZES = [100, 200, 500, 1000];
  const EVERY_MS = 4000;
  let lines = $state(200);
  let text = $state<string[]>([]);
  let problem = $state<string | null>(null);
  let loading = $state(false);
  let follow = $state(true);
  let box = $state<HTMLPreElement>();

  async function load(): Promise<void> {
    loading = true;
    const answer = await supervisor.runLogs(id, lines);
    loading = false;
    if (!answer.ok || !answer.value) {
      problem = answer.detail;
      return;
    }
    problem = null;
    const atEnd = !box || box.scrollTop + box.clientHeight >= box.scrollHeight - 4;
    text = answer.value.lines;
    if (atEnd) queueMicrotask(() => box?.scrollTo({ top: box.scrollHeight }));
  }

  $effect(() => {
    void id;
    void lines;
    void load();
  });

  $effect(() => {
    if (!running || !follow) return;
    const timer = setInterval(() => void load(), EVERY_MS);
    return () => clearInterval(timer);
  });
</script>

<Card title="{title}: log" note="The last {lines} lines{running && follow ? ', read again every few seconds' : ''}">
  {#snippet actions()}
    {#if running}
      <label class="follow"><input type="checkbox" bind:checked={follow} /> Follow</label>
    {/if}
    <select class="size" bind:value={lines} aria-label="Lines">
      {#each SIZES as size (size)}<option value={size}>{size} lines</option>{/each}
    </select>
    <button type="button" disabled={loading} onclick={() => void load()}><Icon name="refresh" size={16} /> Refresh</button>
    <button type="button" class="ghost" onclick={onclose}>Close</button>
  {/snippet}
  {#if problem}
    <p class="problem">{problem}</p>
  {:else}
    <pre bind:this={box} class="log">{text.length > 0 ? text.join("\n") : loading ? "…" : "(empty)"}</pre>
  {/if}
</Card>

<style>
  .size { width: auto; }
  .follow { display: inline-flex; align-items: center; gap: var(--space-2); font-size: var(--text-sm); color: var(--muted); }
  .log {
    margin: 0;
    max-height: 60vh;
    overflow: auto;
    padding: var(--space-3) var(--space-4);
    background: var(--input-bg);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    font-size: var(--text-xs);
    line-height: 1.5;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .problem { margin: 0; color: var(--danger); }
  button { display: inline-flex; align-items: center; gap: var(--space-2); }
</style>
