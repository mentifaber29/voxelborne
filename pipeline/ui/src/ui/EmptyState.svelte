<script lang="ts">
  /* A place with nothing in it yet (ui1): what belongs here, and the one thing
     that puts something here. An invitation, not an apology. */
  import type { Snippet } from "svelte";
  import Icon, { type IconName } from "./Icon.svelte";

  let { icon = "info", title, children, actions }: {
    icon?: IconName;
    title: string;
    /** One or two sentences on what belongs here. */
    children?: Snippet;
    /** The button that puts something here. */
    actions?: Snippet;
  } = $props();
</script>

<div class="empty-state">
  <span class="empty-icon"><Icon name={icon} size={24} /></span>
  <h3>{title}</h3>
  {#if children}<div class="empty-body">{@render children()}</div>{/if}
  {#if actions}<div class="empty-actions">{@render actions()}</div>{/if}
</div>

<style>
  .empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-8) var(--space-5);
    border: 1px dashed var(--line-strong);
    border-radius: var(--radius-lg);
    text-align: center;
  }
  .empty-icon {
    display: grid;
    place-items: center;
    width: 48px;
    height: 48px;
    border-radius: 50%;
    background: var(--panel-2);
    color: var(--muted);
  }
  h3 { margin: var(--space-2) 0 0; font-size: var(--text-lg); font-weight: 600; }
  .empty-body { max-width: 52ch; color: var(--muted); line-height: 1.5; }
  .empty-body :global(p) { margin: 0; }
  .empty-actions { display: flex; gap: var(--space-2); margin-top: var(--space-3); }
</style>
