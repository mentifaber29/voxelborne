<script lang="ts">
  /* On or off, at once (ui1): for a setting that holds from the moment it is
     flipped. What needs a Save beside it stays a checkbox. */
  let { checked = $bindable(false), label, note, disabled = false, onchange }: {
    checked?: boolean;
    label: string;
    note?: string;
    disabled?: boolean;
    onchange?: (checked: boolean) => void;
  } = $props();

  function flip() {
    checked = !checked;
    onchange?.(checked);
  }
</script>

<button type="button" class="ui-switch" role="switch" aria-checked={checked} {disabled} onclick={flip}>
  <span class="ui-switch-track" aria-hidden="true"><i></i></span>
  <span class="ui-switch-text">
    <span class="ui-switch-label">{label}</span>
    {#if note}<span class="ui-switch-note">{note}</span>{/if}
  </span>
</button>

<style>
  .ui-switch {
    display: inline-flex;
    align-items: center;
    gap: 12px;
    min-height: var(--control-h);
    padding: 4px 6px 4px 4px;
    border-color: transparent;
    background: transparent;
    text-align: left;
  }
  .ui-switch:hover:not(:disabled) { background: transparent; border-color: transparent; }
  .ui-switch-track {
    display: flex;
    align-items: center;
    width: 38px;
    height: 22px;
    flex: 0 0 38px;
    padding: 2px;
    border-radius: var(--radius-pill);
    background: var(--panel-3);
    border: 1px solid var(--line-strong);
    transition: background-color 120ms ease, border-color 120ms ease;
  }
  .ui-switch-track i {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--muted);
    transition: transform 120ms ease, background-color 120ms ease;
  }
  .ui-switch[aria-checked="true"] .ui-switch-track { background: var(--primary-bg); border-color: var(--accent); }
  .ui-switch[aria-checked="true"] .ui-switch-track i { transform: translateX(16px); background: var(--accent-strong); }
  .ui-switch-text { display: flex; flex-direction: column; min-width: 0; }
  .ui-switch-label { font-size: var(--text-md); }
  .ui-switch-note { color: var(--muted); font-size: var(--text-xs); }
</style>
