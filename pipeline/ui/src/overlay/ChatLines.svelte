<script lang="ts">
  /* The game's chat as the bot's client got it (ov3): the last lines, the newest
     at the bottom, each shown for a while and then fading, where the game's own
     closed chat stands. ReplayMod renders the world alone, so a video has no
     chat unless it is drawn here from the trace. `now` is in the records' own
     clock, as the card's.

     With the game's font (ov3b: read from the owner's client jar, gameFontDraw.ts)
     the lines are drawn on a canvas as the game draws them: broken at the chat's
     width, a dark bar a row, the text with its shadow. Without a jar they are
     text in the system's font, as before. The canvas carries what it shows in
     `data-rows`: a renderer tells by the page's HTML whether the picture changed. */
  import { chatShown, type OverlayState } from "./overlay";
  import { drawChat, type ChatRow, type LoadedFont } from "./gameFontDraw";

  // The prop is `state` as the other views'; here under another name, so that `$state` below is the rune.
  let { state: overlay, now, width = 380, visibleMs = 10_000, font = null, unit = 2 }: { state: OverlayState; now: number; width?: number; visibleMs?: number; font?: LoadedFont | null; unit?: number } = $props();

  const WHITE = "#ffffff";
  const SYSTEM = "#ffe98a";

  const lines = $derived(chatShown(overlay, now, visibleMs));
  const rows = $derived<ChatRow[]>(font ? lines.flatMap((line) => font.font.wrap(line.text).map((text) => ({ text, colour: line.system ? SYSTEM : WHITE, opacity: line.opacity }))) : []);
  let canvas = $state<HTMLCanvasElement | null>(null);

  $effect(() => {
    if (canvas && font) drawChat(canvas, font, rows, unit);
  });
</script>

{#if font}
  {#if rows.length > 0}
    <canvas bind:this={canvas} class="ov-chat-canvas" data-rows={JSON.stringify(rows)}></canvas>
  {/if}
{:else if lines.length > 0}
  <div class="ov-chat" style:width="{width}px">
    {#each lines as line}
      <div class="ov-chat-line" class:ov-chat-system={line.system} style:opacity={line.opacity}>{line.text}</div>
    {/each}
  </div>
{/if}

<style>
  .ov-chat-canvas { display: block; image-rendering: pixelated; }
  .ov-chat { display: flex; flex-direction: column; font-family: "Segoe UI", Arial, sans-serif; font-size: 13px; line-height: 1.35; user-select: none; }
  .ov-chat-line { padding: 1px 6px 2px; background: rgba(0, 0, 0, 0.5); color: #fff; text-shadow: 1px 1px 0 rgba(0, 0, 0, 0.75); white-space: pre-wrap; overflow-wrap: anywhere; }
  .ov-chat-system { color: #ffe98a; }
</style>
