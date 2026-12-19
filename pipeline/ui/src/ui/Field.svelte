<script lang="ts">
  /* A field with its name (ui1): the name above, the control, and below it
     either what the value means or what is wrong with it. A placeholder is not
     a name: it is gone the moment the field has a value.
     ui2: `warn` draws the note in the warning's colour, for a note that says
     something else wins over the value (a variable of the environment).
     ctl6: `danger` is a line of its own in the danger's colour under the note,
     for what the chosen value starts or costs beyond the field itself; it is
     no error (the value is fine) and does not take the note's place. */
  import type { Snippet } from "svelte";

  let { label, note, error, warn = false, danger, children }: {
    label: string;
    /** What the value means or is bounded by; hidden while there is an error. */
    note?: string;
    error?: string | null;
    warn?: boolean;
    /** What the value chosen starts or costs; shown with the note, and with an error too. */
    danger?: string | null;
    /** The control: an input, a select, a textarea. */
    children: Snippet;
  } = $props();
</script>

<label class="ui-field" class:has-error={!!error}>
  <span class="ui-field-label">{label}</span>
  {@render children()}
  {#if error}
    <span class="ui-field-error" role="alert">{error}</span>
  {:else if note}
    <span class="ui-field-note" class:is-warn={warn}>{note}</span>
  {/if}
  {#if danger}<span class="ui-field-danger">{danger}</span>{/if}
</label>

<style>
  .ui-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
  .ui-field-label { color: var(--text); font-size: var(--text-sm); font-weight: 500; }
  .ui-field-note { color: var(--muted); font-size: var(--text-xs); }
  .ui-field-note.is-warn { color: var(--warn); }
  .ui-field-error { color: var(--danger); font-size: var(--text-xs); }
  .ui-field-danger { color: var(--danger); font-size: var(--text-xs); font-weight: 500; }
  .has-error :global(input), .has-error :global(select), .has-error :global(textarea) { border-color: var(--danger); }
</style>
