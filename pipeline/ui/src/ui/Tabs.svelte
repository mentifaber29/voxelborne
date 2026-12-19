<script lang="ts" generics="T extends string">
  /* The parts of one page (ui1), one of them open: a row of names, the open
     one set off. Left and right move along it, as in any tab list. */
  let { items, value = $bindable(), label }: {
    items: ReadonlyArray<{ id: T; label: string; count?: number }>;
    value: T;
    /** What the tabs divide, for a screen reader. */
    label: string;
  } = $props();

  function step(event: KeyboardEvent) {
    const by = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (by === 0) return;
    event.preventDefault();
    const at = items.findIndex((item) => item.id === value);
    value = items[(at + by + items.length) % items.length].id;
    const row = event.currentTarget as HTMLElement;
    queueMicrotask(() => row.querySelector<HTMLElement>('[aria-selected="true"]')?.focus());
  }
</script>

<div class="ui-tabs" role="tablist" aria-label={label} tabindex="-1" onkeydown={step}>
  {#each items as item (item.id)}
    <button
      type="button"
      role="tab"
      class="ui-tab"
      class:is-on={item.id === value}
      aria-selected={item.id === value}
      tabindex={item.id === value ? 0 : -1}
      onclick={() => (value = item.id)}
    >
      {item.label}
      {#if item.count !== undefined}<span class="ui-tab-count">{item.count}</span>{/if}
    </button>
  {/each}
</div>

<style>
  .ui-tabs {
    display: inline-flex;
    align-self: flex-start;
    gap: 2px;
    padding: 3px;
    background: var(--panel-2);
    border: 1px solid var(--line);
    border-radius: 10px;
    max-width: 100%;
    overflow-x: auto;
  }
  .ui-tab {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 32px;
    padding: 0 16px;
    border-color: transparent;
    border-radius: 7px;
    background: transparent;
    color: var(--muted);
    font-size: var(--text-md);
    white-space: nowrap;
  }
  .ui-tab:hover:not(:disabled) { background: transparent; border-color: transparent; color: var(--text); }
  .ui-tab.is-on, .ui-tab.is-on:hover:not(:disabled) { background: var(--panel-3); border-color: var(--line-strong); color: var(--text); font-weight: 600; }
  .ui-tab-count {
    padding: 0 7px;
    border-radius: var(--radius-pill);
    background: var(--bg);
    color: var(--muted);
    font-size: var(--text-xs);
    font-weight: 600;
    line-height: 18px;
    font-variant-numeric: tabular-nums;
  }
</style>
