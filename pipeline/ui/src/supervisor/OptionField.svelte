<script lang="ts">
  /* One option of a run (stage 4), drawn from its description
     (src/supervisor/runDescription.ts): a number, a checkbox, a closed set,
     a text or a list of names, with its help below it and the supervisor's
     refusal in its place when the refusal names it. Checkboxes, not switches:
     nothing holds until Launch (the kit's rule for a setting with a Save). */
  import Field from "../ui/Field.svelte";
  import type { OptionSpec, RunKind } from "./types";

  let { spec, value = $bindable(), error = null, disabled = false, choiceText, note, choiceList, kind }: {
    spec: OptionSpec;
    value: unknown;
    error?: string | null;
    disabled?: boolean;
    /** What a choice reads as ("" is "not set"), where the page knows more than the description. */
    choiceText?: (choice: string) => string;
    /** A note in place of the description's help. */
    note?: string;
    /** The closed set, where the description names it by what it is (the eval's scenarios, agents, the arena). */
    choiceList?: readonly string[];
    /** The kind of run the form describes: an option's warning may be one kind's only (ctl6). */
    kind?: RunKind;
  } = $props();

  /* ctl6: what the value chosen starts or costs (Build tools not off: the build services), in red under the help. */
  const danger = $derived(spec.warn && spec.warn.values.includes(String(value)) && (!spec.warn.kinds || (kind !== undefined && spec.warn.kinds.includes(kind))) ? spec.warn.text : null);

  const help = $derived(note ?? spec.help);
  const choices = $derived(choiceList ?? (Array.isArray(spec.choices) ? spec.choices : []));
  const nullable = $derived(spec.default === null && !spec.required);
  const id = $derived(`run-${spec.key}`);

  function label(choice: string): string {
    if (choiceText) return choiceText(choice);
    if (choice === "") return "the default";
    return spec.choiceLabels?.[choice] ?? choice;
  }

  /* A list of names is typed as one line: commas or spaces between them. */
  let namesText = $state(Array.isArray(value) ? (value as string[]).join(", ") : "");
  $effect(() => {
    const names = Array.isArray(value) ? (value as string[]) : [];
    const typed = namesText.split(/[\s,]+/).filter(Boolean);
    if (typed.join(",") !== names.join(",")) namesText = names.join(", ");
  });

  function setNames(text: string): void {
    namesText = text;
    value = text.split(/[\s,]+/).filter(Boolean);
  }

  function setNumber(text: string): void {
    if (text.trim() === "") value = nullable ? null : spec.default;
    else value = Number(text);
  }
</script>

{#if spec.type === "boolean"}
  <div class="check" class:has-error={!!error}>
    <label class="check-row">
      <input type="checkbox" {id} checked={value === true} {disabled} onchange={(e) => (value = e.currentTarget.checked)} />
      <span class="check-label">{spec.label}</span>
    </label>
    {#if error}<span class="check-error" role="alert">{error}</span>{:else}<span class="check-note">{help}</span>{/if}
    {#if danger}<span class="check-error">{danger}</span>{/if}
  </div>
{:else}
  <Field label={spec.label} note={help} {error} {danger}>
    {#if spec.type === "choice"}
      <select {id} value={String(value ?? "")} {disabled} onchange={(e) => (value = e.currentTarget.value)}>
        {#each choices as choice (choice)}<option value={choice}>{label(choice)}</option>{/each}
      </select>
    {:else if spec.type === "number"}
      <input {id} type="number" inputmode="numeric" min={spec.min} max={spec.max} step="1" value={value === null || value === undefined ? "" : String(value)} placeholder={nullable ? "not set" : undefined} {disabled} oninput={(e) => setNumber(e.currentTarget.value)} />
    {:else if spec.type === "names"}
      <input {id} type="text" spellcheck="false" autocomplete="off" value={namesText} placeholder={spec.minItems ? "Alex, Sam" : "none"} {disabled} oninput={(e) => setNames(e.currentTarget.value)} />
    {:else if spec.key === "goal"}
      <textarea {id} rows="3" maxlength={spec.maxLength} value={String(value ?? "")} placeholder="none: the queue as it is" {disabled} oninput={(e) => (value = e.currentTarget.value)}></textarea>
    {:else}
      <input {id} type="text" spellcheck="false" autocomplete="off" maxlength={spec.maxLength} value={String(value ?? "")} placeholder="empty" {disabled} oninput={(e) => (value = e.currentTarget.value)} />
    {/if}
  </Field>
{/if}

<style>
  .check { display: flex; flex-direction: column; gap: var(--space-1); min-width: 0; }
  .check-row { display: inline-flex; align-items: center; align-self: flex-start; gap: var(--space-2); font-size: var(--text-sm); font-weight: 500; cursor: pointer; }
  /* The page's inputs fill their row; a box one ticks keeps the browser's size. */
  .check-row input { width: auto; margin: 0; }
  .check-note { color: var(--muted); font-size: var(--text-xs); }
  .check-error { color: var(--danger); font-size: var(--text-xs); }
  textarea { width: 100%; }
</style>
