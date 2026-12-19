<script lang="ts">
  /* ov1, live: the agent's hotbar with the item in hand, its armour and off-hand,
     and what it is doing now (goal, step, skill, reflex), from the overlay state
     the control store keeps from the stream. The same two views a video gets
     (/overlay?agent=<name>, the Replay tab for a trace file). */
  import ActivityCard from "../overlay/ActivityCard.svelte";
  import HotbarView from "../overlay/HotbarView.svelte";
  import Card from "../ui/Card.svelte";
  import Icon from "../ui/Icon.svelte";
  import { control } from "./control.svelte";
  import type { AgentView } from "./types";

  let { agent }: { agent: AgentView } = $props();

  const shown = $derived(control.overlayOf(agent.name) ?? agent.overlay ?? null);
  /* The card's "since" texts age between records: the records' clock is the hub's epoch ms. */
  let now = $state(Date.now());
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 500);
    return () => clearInterval(timer);
  });
  const overlayUrl = $derived(`/overlay?agent=${encodeURIComponent(agent.name)}${control.remote ? `&process=${encodeURIComponent(control.target)}` : ""}`);
</script>

<Card title="Now" note="Hotbar, gear and what it is doing, as a video overlay would show it">
  {#snippet actions()}
    <a class="overlay-link" href={overlayUrl} target="_blank" rel="noopener" title="the overlay alone, on a transparent page">overlay page <Icon name="external" size={14} /></a>
  {/snippet}
  {#if shown}
    <div class="overlay-body">
      <div class="overlay-hud"><HotbarView state={shown} slot={30} gear={true} /></div>
      <ActivityCard state={shown} {now} width={null} />
    </div>
  {:else}
    <p class="empty">No overlay records from this agent yet.</p>
  {/if}
</Card>

<style>
  /* The overlay's own views (overlay/), drawn exactly as over a video: the checker is the video. */
  .overlay-body { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--space-4); padding: var(--space-3); border-radius: var(--radius-md); background: var(--checker); }
  .overlay-hud { min-width: 0; overflow-x: auto; }
  .overlay-link { display: inline-flex; align-items: center; gap: 4px; color: var(--accent); font-size: var(--text-sm); white-space: nowrap; }
</style>
