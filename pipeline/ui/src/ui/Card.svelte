<script lang="ts">
  /* A card (ui1): one subject on one surface, with its name and what can be
     done with it in a row on top. The successor of `.panel` for what is built
     from here on; `.panel` stays for the planner's columns, drawn alike.
     ui2: `info` sits right beside the title (an InfoTip on what the card
     shows), and `id` lets a page link to a card. */
  import type { Snippet } from "svelte";

  let { title, note, info, actions, children, id, label }: {
    title?: string;
    /** One line under the title: what this card is about. */
    note?: string;
    /** Beside the title: an explanation behind an icon. */
    info?: Snippet;
    /** Buttons, links or figures on the right of the title. */
    actions?: Snippet;
    children: Snippet;
    id?: string;
    /** For a screen reader, when the card has no title. */
    label?: string;
  } = $props();
</script>

<section class="card" {id} aria-label={title ? undefined : label}>
  {#if title || actions}
    <header class="card-head">
      <div class="card-titles">
        {#if title}<h2>{title}{#if info}<span class="card-info">{@render info()}</span>{/if}</h2>{/if}
        {#if note}<p>{note}</p>{/if}
      </div>
      {#if actions}<div class="card-actions">{@render actions()}</div>{/if}
    </header>
  {/if}
  {@render children()}
</section>

<style>
  .card {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
    padding: var(--space-5);
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
  }
  .card-head { display: flex; align-items: flex-start; flex-wrap: wrap; gap: var(--space-2) var(--space-4); }
  .card-titles { min-width: 0; flex: 1 1 auto; }
  .card-titles h2 { display: flex; align-items: center; gap: var(--space-2); margin: 0; font-size: var(--text-lg); font-weight: 600; }
  .card-titles p { margin: 2px 0 0; color: var(--muted); font-size: var(--text-sm); }
  .card-info { display: inline-flex; font-weight: 400; }
  .card-actions { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-2); flex: 0 1 auto; min-width: 0; }
</style>
