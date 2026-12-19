<script lang="ts">
  /* Pairing this browser with the supervisor (ctl1b): the one way this page
     comes to act on the pool's servers. A person at the PC reads the code in
     the supervisor's terminal or asks for one with `npm run supervisor:pair`,
     and types it here, or opens the printed link, which only fills the field:
     pairing waits for the click (a page elsewhere can send a browser to such a
     link). The key the supervisor answers with stays in this browser and is
     never shown. */
  import EmptyState from "../ui/EmptyState.svelte";
  import Field from "../ui/Field.svelte";
  import Icon from "../ui/Icon.svelte";
  import { toast } from "../ui/toast.svelte";
  import { supervisor } from "./supervisor.svelte";

  let { readOnly, offered = null }: { readOnly: boolean; /** A link's code, put into the field. */ offered?: string | null } = $props();

  let code = $state("");
  let error = $state<string | null>(null);
  let busy = $state(false);
  let fromLink = $state(false);

  /* A link's code fills the field once per link; the person decides. */
  $effect(() => {
    if (offered) {
      code = offered;
      fromLink = true;
      error = null;
    }
  });

  /* Eight letters and digits, a dash or a space between the groups allowed. */
  const looksLikeCode = $derived(/^\s*[0-9A-Za-z]{4}[-\s]?[0-9A-Za-z]{4}\s*$/.test(code));

  async function pair(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!looksLikeCode || busy) return;
    busy = true;
    const answer = await supervisor.pair(code);
    busy = false;
    if (answer.ok) {
      code = "";
      error = null;
      toast(`This browser is paired (${answer.value?.label})`, "ok");
    } else {
      error = answer.status === 403 && !answer.pair ? answer.detail : answer.pair ? "This code is wrong, used or expired. Ask for a new one: npm run supervisor:pair" : answer.detail;
    }
  }
</script>

<EmptyState icon="server" title="Pair this browser">
  <p>
    The supervisor starts and stops the pool's servers only for a browser that a person at this PC paired. The code is in the
    supervisor's terminal (it prints one when it starts and no browser is paired yet, good for 10 minutes), or comes from
    <code>npm run supervisor:pair</code> on this PC. Type a code only here, at the supervisor's own address <code>{window.location.origin}/</code>, never on another dashboard's page.
  </p>
  {#snippet actions()}
    <form class="pair" onsubmit={pair}>
      <Field label="Pairing code" note={fromLink ? "From the link you opened: pair only if you opened the supervisor's own link" : undefined} {error}>
        <input
          type="text"
          bind:value={code}
          maxlength="16"
          autocomplete="off"
          spellcheck="false"
          placeholder="ABCD-EFGH"
          disabled={readOnly || busy}
          oninput={() => {
            error = null;
            fromLink = false;
          }}
        />
      </Field>
      <button type="submit" class="primary with-icon" disabled={readOnly || busy || !looksLikeCode}><Icon name="check" size={16} /> Pair</button>
    </form>
    {#if readOnly}<p class="quiet">This control service is read-only (CONTROL_READONLY=on): it pairs no browser.</p>{/if}
  {/snippet}
</EmptyState>

<style>
  .pair { display: flex; flex-direction: column; gap: var(--space-3); width: min(100%, var(--col-right)); text-align: left; }
  .pair button { align-self: flex-end; }
  .pair input { font-family: var(--font-mono); letter-spacing: 0.08em; text-transform: uppercase; }
  .with-icon { display: inline-flex; align-items: center; gap: var(--space-2); }
  .quiet { margin: var(--space-2) 0 0; color: var(--muted); font-size: var(--text-sm); }
</style>
