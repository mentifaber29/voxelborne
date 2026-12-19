<script lang="ts">
  /* The hotbar as the vanilla HUD draws it: nine slots, the held one framed,
     health and food above it, the off-hand slot on its left. With `gear`, the
     armour too, as the dashboard shows it: a row of four slots (head to feet)
     left of the off-hand slot, at the hotbar's height; a video leaves it out
     unless asked, the way the game's own HUD does. The row and not a column
     (the owner's word, 2026-12-12): a column stood four slots high into the
     chat's lines (ov3) at the bottom left of a video. With `gearAside` (the
     video's page, which centres this view) the off-hand slot and the armour row
     take no room of their own: the hotbar alone is centred, as in the game, with
     the off-hand slot left of it and the row left of that (ov6, the owner's word
     of 2026-12-19: under the boss bar, which the game centres too, a hotbar set
     off by the off-hand slot stood visibly to the right). Fixed sizes from
     `slot`, nothing from the page around it: the same component sits in the
     dashboard and over a video. */
  import ItemIcon from "./ItemIcon.svelte";
  import type { OverlayItem, OverlayState } from "./overlay";

  let { state, slot = 40, gear = true, gearAside = false, vitals = true }: { state: OverlayState; slot?: number; gear?: boolean; gearAside?: boolean; vitals?: boolean } = $props();

  const slots = $derived<Array<OverlayItem | null>>(state.hotbar ?? Array.from({ length: 9 }, () => null));
  const armor = $derived<Array<[string, OverlayItem | null]>>([
    ["head", state.armor?.head ?? null],
    ["chest", state.armor?.chest ?? null],
    ["legs", state.armor?.legs ?? null],
    ["feet", state.armor?.feet ?? null],
  ]);
  const icon = $derived(Math.round(slot * 0.8));

  /* Ten symbols for 20 points: full, half or empty. */
  function points(value: number | null): Array<"full" | "half" | "empty"> {
    const v = Math.max(0, Math.min(20, Math.round((value ?? 0) * 2) / 2));
    return Array.from({ length: 10 }, (_, i) => (v >= (i + 1) * 2 ? "full" : v >= i * 2 + 1 ? "half" : "empty"));
  }
  const hearts = $derived(points(state.health));
  /* The food bar fills from the right, as in the game. */
  const shanks = $derived(points(state.food).reverse());
</script>

<div class="ov-hud" class:ov-aside={gearAside} style:--slot="{slot}px" style:--icon="{icon}px">
  {#if gear}
    <div class="ov-armor" aria-label="armour">
      {#each armor as [part, item] (part)}
        <span class="ov-slot ov-armor-slot" title={part}>
          {#if item}<ItemIcon {item} size={icon} />{:else}<span class="ov-empty-mark">{part}</span>{/if}
        </span>
      {/each}
    </div>
  {/if}
  <div class="ov-main">
    {#if vitals}
      <div class="ov-vitals">
        <span class="ov-points ov-hearts" title="health {state.health ?? '–'}/20">
          {#each hearts as h, i (i)}<i class="ov-heart ov-{h}"></i>{/each}
        </span>
        <span class="ov-points ov-food" title="food {state.food ?? '–'}/20">
          {#each shanks as h, i (i)}<i class="ov-shank ov-{h}"></i>{/each}
        </span>
      </div>
    {/if}
    <div class="ov-row">
      <span class="ov-slot ov-offhand" title="off-hand">
        {#if state.offhand}<ItemIcon item={state.offhand} size={icon} />{/if}
      </span>
      <div class="ov-bar" aria-label="hotbar">
        {#each slots as item, i (i)}
          <span class="ov-slot" class:ov-held={state.held === i} title="slot {i + 1}{state.held === i ? ' (in hand)' : ''}">
            {#if item}<ItemIcon {item} size={icon} />{/if}
          </span>
        {/each}
      </div>
    </div>
    {#if state.hotbar === null}
      <p class="ov-note">This trace has no hotbar records (it is older than ov1).</p>
    {/if}
  </div>
</div>

<style>
  .ov-hud { position: relative; display: inline-flex; align-items: flex-end; gap: calc(var(--slot) * 0.3); font-family: "Segoe UI", Arial, sans-serif; user-select: none; }
  .ov-main { display: flex; flex-direction: column; gap: calc(var(--slot) * 0.12); }
  .ov-row { display: flex; align-items: flex-end; gap: calc(var(--slot) * 0.3); }
  .ov-bar { display: flex; padding: 2px; background: rgba(20, 20, 20, 0.62); border: 2px solid rgba(0, 0, 0, 0.75); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12); }
  .ov-slot { position: relative; display: inline-flex; align-items: center; justify-content: center; width: var(--slot); height: var(--slot); box-sizing: border-box; border: 1px solid rgba(255, 255, 255, 0.08); }
  .ov-held { outline: 3px solid #f4f4f4; outline-offset: -1px; box-shadow: 0 0 0 4px rgba(0, 0, 0, 0.7); z-index: 1; background: rgba(255, 255, 255, 0.08); }
  .ov-offhand { background: rgba(20, 20, 20, 0.62); border: 2px solid rgba(0, 0, 0, 0.75); }
  .ov-armor { display: flex; gap: 2px; padding: 2px; background: rgba(20, 20, 20, 0.62); border: 2px solid rgba(0, 0, 0, 0.75); }
  /* The video's layout: the off-hand slot (its outer width is one slot) a gap left of the hotbar, the armour a gap left of that. */
  .ov-aside .ov-row { position: relative; }
  .ov-aside .ov-offhand { position: absolute; right: 100%; bottom: 0; margin-right: calc(var(--slot) * 0.3); }
  .ov-aside .ov-armor { position: absolute; right: 100%; bottom: 0; margin-right: calc(var(--slot) * 1.6); }
  .ov-empty-mark { color: rgba(255, 255, 255, 0.28); font-size: calc(var(--slot) * 0.22); text-transform: uppercase; letter-spacing: 0.04em; }
  .ov-vitals { display: flex; justify-content: space-between; margin-left: calc(var(--slot) * 1.3 + 4px); padding: 0 2px; }
  .ov-aside .ov-vitals { margin-left: 4px; }
  .ov-points { display: inline-flex; gap: 1px; }
  .ov-points i { display: inline-block; width: calc(var(--slot) * 0.3); height: calc(var(--slot) * 0.3); }
  /* A heart and a shank drawn with CSS: the full one, the left half, or an outline. */
  .ov-heart { clip-path: polygon(50% 100%, 0 45%, 0 15%, 20% 0, 50% 18%, 80% 0, 100% 15%, 100% 45%); }
  .ov-heart.ov-full { background: #e02424; box-shadow: inset -2px -2px 0 rgba(0, 0, 0, 0.25); }
  .ov-heart.ov-half { background: linear-gradient(90deg, #e02424 50%, #2a1212 50%); }
  .ov-heart.ov-empty { background: #2a1212; }
  .ov-shank { border-radius: 50% 50% 50% 10%; transform: rotate(45deg) scale(0.85); }
  .ov-shank.ov-full { background: #b8763b; }
  .ov-shank.ov-half { background: linear-gradient(90deg, #2c2016 50%, #b8763b 50%); }
  .ov-shank.ov-empty { background: #2c2016; }
  .ov-note { margin: 2px 0 0; color: #b9c2cc; font-size: 11px; text-shadow: 1px 1px 0 #000; }
</style>
