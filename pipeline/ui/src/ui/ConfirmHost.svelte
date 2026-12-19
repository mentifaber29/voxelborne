<script lang="ts">
  /* The one dialog behind `ask()` (confirm.svelte.ts). Cancel is the first
     button, so that is where the keyboard starts: Enter on a question about
     deleting something must not delete it. Escape and a click on Cancel are
     both "no". */
  import { confirmer } from "./confirm.svelte";

  let dialog = $state<HTMLDialogElement>();
  const question = $derived(confirmer.open);

  $effect(() => {
    if (!dialog) return;
    if (question && !dialog.open) dialog.showModal();
    else if (!question && dialog.open) dialog.close();
  });
</script>

<dialog
  bind:this={dialog}
  class="confirm"
  aria-labelledby="confirm-title"
  oncancel={(event) => {
    event.preventDefault();
    question?.settle(false);
  }}
>
  {#if question}
    <form
      class="dialog-form"
      onsubmit={(event) => {
        event.preventDefault();
        question.settle(true);
      }}
    >
      <h2 id="confirm-title">{question.title}</h2>
      {#if question.body}<p class="confirm-body">{question.body}</p>{/if}
      <div class="row row-end">
        <button type="button" class="ghost" onclick={() => question.settle(false)}>{question.cancel ?? "Cancel"}</button>
        <button type="submit" class={question.danger ? "danger" : "primary"}>{question.confirm ?? "Confirm"}</button>
      </div>
    </form>
  {/if}
</dialog>

<style>
  .confirm { max-width: min(520px, calc(100vw - 32px)); }
  .confirm-body { margin: 0; color: var(--muted); line-height: 1.5; overflow-wrap: anywhere; }
</style>
