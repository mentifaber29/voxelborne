<script lang="ts">
  /* The last lines of a server's log (stage 3), as `docker logs --tail` gives
     them, read again on Refresh. The supervisor bounds them and hides every
     value of .env in them. */
  import Card from "../ui/Card.svelte";
  import Icon from "../ui/Icon.svelte";
  import { supervisor } from "./supervisor.svelte";

  let { n, onclose }: { n: number; onclose: () => void } = $props();

  const SIZES = [100, 200, 500, 1000];
  let lines = $state(200);
  let text = $state<string[]>([]);
  let problem = $state<string | null>(null);
  let loading = $state(false);
  let box = $state<HTMLPreElement>();

  async function load(): Promise<void> {
    loading = true;
    const answer = await supervisor.logs(n, lines);
    loading = false;
    if (!answer.ok || !answer.value) {
      problem = answer.detail;
      return;
    }
    problem = null;
    text = answer.value.lines;
    queueMicrotask(() => box?.scrollTo({ top: box.scrollHeight }));
  }

  $effect(() => {
    void n;
    void lines;
    void load();
  });
</script>

<Card title="Server {n}: log" note="The last {lines} lines">
  {#snippet actions()}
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
