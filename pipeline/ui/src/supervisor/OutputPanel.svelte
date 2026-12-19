<script lang="ts">
  /* A program's output or the box's log (stage 7), opened by a click only: the
     text of another program is never shown on a card. The supervisor keeps it
     bounded and hides every value of .env in it before it comes here; read
     again on Refresh, and every 5 s while what it shows runs. */
  import Card from "../ui/Card.svelte";
  import Icon from "../ui/Icon.svelte";
  import type { Outcome } from "./supervisor.svelte";

  let { title, note, load, live = false, onclose }: {
    title: string;
    note?: string;
    load: (lines: number) => Promise<Outcome<{ lines: string[]; dropped?: number }>>;
    /** It runs: read again every few seconds while open. */
    live?: boolean;
    onclose: () => void;
  } = $props();

  const SIZES = [100, 200, 500, 1000];
  let lines = $state(200);
  let text = $state<string[]>([]);
  let dropped = $state(0);
  let problem = $state<string | null>(null);
  let loading = $state(false);
  let box = $state<HTMLPreElement>();

  async function refresh(): Promise<void> {
    loading = true;
    const answer = await load(lines);
    loading = false;
    if (!answer.ok || !answer.value) {
      problem = answer.detail;
      return;
    }
    problem = null;
    const atEnd = !box || box.scrollTop + box.clientHeight >= box.scrollHeight - 8;
    text = answer.value.lines;
    dropped = answer.value.dropped ?? 0;
    if (atEnd) queueMicrotask(() => box?.scrollTo({ top: box.scrollHeight }));
  }

  $effect(() => {
    void lines;
    void load;
    void refresh();
    if (!live) return;
    const timer = setInterval(() => void refresh(), 5000);
    return () => clearInterval(timer);
  });
</script>

<Card {title} note={note ?? `The last ${lines} lines${dropped > 0 ? `; ${dropped} older lines are in the file only` : ""}`}>
  {#snippet actions()}
    <select class="size" bind:value={lines} aria-label="Lines">
      {#each SIZES as size (size)}<option value={size}>{size} lines</option>{/each}
    </select>
    <button type="button" disabled={loading} onclick={() => void refresh()}><Icon name="refresh" size={16} /> Refresh</button>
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
