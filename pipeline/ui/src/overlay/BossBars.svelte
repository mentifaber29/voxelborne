<script lang="ts">
  /* The boss bars at the top of the screen (ov6), drawn as the game draws them:
     each a title over a bar of its health, one under the other. ReplayMod renders
     no HUD, so a video of the dragon fight has no bar unless it is drawn here; the
     overlay command reads the bars from the recording (src/overlay/bossBars.ts).
     `unit` is the CSS pixels of one of the game's GUI pixels (the hotbar's slot is
     20 of them). As in the game: the bar 182 by 5 at 12 from the top, its title 9
     higher in white with its shadow, the next bar 19 lower, the filled part
     floor(health x 183) wide, never more than the bar. The bar's two pictures
     (its colour's background and progress) come from the owner's client jar, as
     the item icons do, as <img> so that the renderer waits for them; without a
     jar the bar is drawn in its colour with CSS. The title is in the game's font
     when the jar has it, its text in `data-text` for the renderer. */
  import { ICONS, type OverlayState } from "./overlay";
  import { drawLabel, type LoadedFont } from "./gameFontDraw";

  let { state: overlay, font = null, unit = 2 }: { state: OverlayState; font?: LoadedFont | null; unit?: number } = $props();

  const COLOURS = ["pink", "blue", "red", "green", "yellow", "purple", "white"];
  /** Without the jar's pictures: each colour's fill and its empty part. */
  const PLAIN: Record<string, [string, string]> = {
    pink: ["#e8159f", "#4a0634"],
    blue: ["#16a8e8", "#063448"],
    red: ["#e83a16", "#4a1206"],
    green: ["#3fe816", "#124a06"],
    yellow: ["#e8d816", "#4a4406"],
    purple: ["#8a16e8", "#2c064a"],
    white: ["#e8e8e8", "#4a4a4a"],
  };

  const bars = $derived((overlay.bossBars ?? []).map((bar) => ({ ...bar, color: COLOURS.includes(bar.color) ? bar.color : "pink" })));
  let canvases = $state<Array<HTMLCanvasElement | null>>([]);
  let plain = $state(false);
  const sprite = (color: string, part: "background" | "progress") => `${ICONS}/textures/gui/sprites/boss_bar/${color}_${part}`;
  const filled = (health: number) => Math.min(182, Math.floor(health * 183));

  $effect(() => {
    if (!font) return;
    bars.forEach((bar, i) => {
      const canvas = canvases[i];
      if (canvas && font) drawLabel(canvas, font, bar.title, "#ffffff", unit);
    });
  });
</script>

{#if bars.length > 0}
  <div class="ov-boss" style:--unit="{unit}px">
    {#each bars as bar, i (bar.id)}
      <div class="ov-boss-one">
        {#if font}
          <canvas bind:this={canvases[i]} class="ov-boss-title" data-text={bar.title}></canvas>
        {:else}
          <div class="ov-boss-text">{bar.title}</div>
        {/if}
        {#if plain}
          <div class="ov-boss-bar" style:background={PLAIN[bar.color][1]}>
            <div class="ov-boss-fill" style:width="calc(var(--unit) * {filled(bar.health)})" style:background={PLAIN[bar.color][0]}></div>
          </div>
        {:else}
          <div class="ov-boss-bar">
            <img class="ov-boss-picture" src={sprite(bar.color, "background")} alt="" onerror={() => (plain = true)} />
            <div class="ov-boss-fill" style:width="calc(var(--unit) * {filled(bar.health)})">
              <img class="ov-boss-picture" src={sprite(bar.color, "progress")} alt="" onerror={() => (plain = true)} />
            </div>
          </div>
        {/if}
      </div>
    {/each}
  </div>
{/if}

<style>
  .ov-boss { display: flex; flex-direction: column; align-items: center; padding-top: calc(var(--unit) * 3); }
  .ov-boss-one { display: flex; flex-direction: column; align-items: center; height: calc(var(--unit) * 19); }
  .ov-boss-title { display: block; image-rendering: pixelated; height: calc(var(--unit) * 9); }
  .ov-boss-text { height: calc(var(--unit) * 9); font: calc(var(--unit) * 7) "Segoe UI", Arial, sans-serif; line-height: 1; color: #fff; text-shadow: var(--unit) var(--unit) 0 #3f3f3f; white-space: nowrap; }
  .ov-boss-bar { position: relative; width: calc(var(--unit) * 182); height: calc(var(--unit) * 5); }
  .ov-boss-fill { position: absolute; inset: 0 auto 0 0; overflow: hidden; }
  .ov-boss-picture { position: absolute; left: 0; top: 0; display: block; width: calc(var(--unit) * 182); height: calc(var(--unit) * 5); image-rendering: pixelated; }
</style>
