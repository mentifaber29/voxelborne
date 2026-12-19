<script lang="ts">
  /* Where the toasts are drawn (toast.svelte.ts): the lower right corner,
     the newest at the bottom. Mounted once by the shell. */
  import Icon, { type IconName } from "./Icon.svelte";
  import { toasts, type ToastKind } from "./toast.svelte";

  const ICON: Record<ToastKind, IconName> = { info: "info", ok: "check", warn: "alert", error: "alert" };
</script>

<div class="toaster" role="status" aria-live="polite">
  {#each toasts.list as item (item.id)}
    <div class="toast kind-{item.kind}">
      <Icon name={ICON[item.kind]} />
      <p>{item.text}</p>
      <button type="button" class="ghost toast-close" aria-label="Close this message" onclick={() => toasts.dismiss(item.id)}>
        <Icon name="close" size={16} />
      </button>
    </div>
  {/each}
</div>

<style>
  .toaster {
    position: fixed;
    right: var(--space-5);
    bottom: var(--space-5);
    z-index: 200;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    width: min(420px, calc(100vw - 2 * var(--space-5)));
    pointer-events: none;
  }
  .toast {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 12px 10px 12px 14px;
    background: var(--panel-2);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-pop);
    pointer-events: auto;
  }
  .toast :global(.icon) { margin-top: 2px; color: var(--muted); }
  .toast p { margin: 0; flex: 1 1 auto; min-width: 0; font-size: var(--text-sm); line-height: 1.45; overflow-wrap: anywhere; }
  .kind-ok { border-color: var(--accent-line); }
  .kind-ok > :global(.icon) { color: var(--accent); }
  .kind-warn { border-color: var(--warn-line); }
  .kind-warn > :global(.icon) { color: var(--warn); }
  .kind-error { border-color: var(--danger-line); }
  .kind-error > :global(.icon) { color: var(--danger); }
  .toast-close { display: grid; place-items: center; width: 26px; min-height: 26px; flex: 0 0 26px; padding: 0; border-color: transparent; }
</style>
