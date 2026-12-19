<script lang="ts">
  /* A state in a word (ui1): running, stopped, held, failed. The tone is the
     state's meaning, never decoration; `dot` adds the mark a row of them is
     scanned by. */
  import type { Snippet } from "svelte";
  import type { Tone } from "./tone";

  let { tone = "neutral", dot = false, title, children }: {
    tone?: Tone;
    dot?: boolean;
    title?: string;
    children: Snippet;
  } = $props();
</script>

<span class="ui-badge tone-{tone}" {title}>
  {#if dot}<i aria-hidden="true"></i>{/if}
  {@render children()}
</span>

<style>
  .ui-badge {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 3px 11px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-pill);
    color: var(--muted);
    font-size: var(--text-xs);
    font-weight: 500;
    white-space: nowrap;
  }
  .ui-badge i { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
  .tone-ok { color: var(--accent); border-color: var(--accent-line); background: var(--accent-soft); }
  .tone-warn { color: var(--warn); border-color: var(--warn-line); background: var(--warn-soft); }
  .tone-bad { color: var(--danger); border-color: var(--danger-line); background: var(--danger-soft); }
  .tone-info { color: var(--info); border-color: var(--info-line); background: var(--info-soft); }
</style>
