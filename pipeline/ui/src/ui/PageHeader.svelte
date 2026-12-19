<script lang="ts">
  /* A page's one header (ui1): its name, a line on what it shows, and on the
     right its state and its actions. The same bar the views of before draw
     themselves with `.topbar` (app.css). */
  import type { Snippet } from "svelte";

  let { title, note, children }: {
    title: string;
    note?: string;
    /** Badges and buttons on the right. */
    children?: Snippet;
  } = $props();
</script>

<header class="topbar">
  <div class="titles">
    <h1>{title}</h1>
    {#if note}<p>{note}</p>{/if}
  </div>
  {#if children}<div class="topbar-status">{@render children()}</div>{/if}
</header>

<style>
  .titles { min-width: 0; }
  .titles p { margin: 0; color: var(--muted); font-size: var(--text-sm); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
