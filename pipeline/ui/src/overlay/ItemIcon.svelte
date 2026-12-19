<script lang="ts">
  /* One item as the HUD draws it: its icon from the owner's client jar (served by
     the control service, none in the repository), else a tile with its name; the
     count at the bottom right, a durability bar for a worn item. */
  import { ICONS, type OverlayItem } from "./overlay";

  let { item, size = 32 }: { item: OverlayItem | null; size?: number } = $props();

  /* Items the game draws as an entity: cut from their entity texture (64 x 64). */
  const CUTS: Record<string, { texture: string; x: number; y: number; w: number; h: number }> = {
    shield: { texture: "entity/shield_base_nopattern", x: 1, y: 1, w: 12, h: 22 },
  };

  let failed = $state<string | null>(null);
  const name = $derived(item?.name ?? null);
  const cut = $derived(name ? (CUTS[name] ?? null) : null);
  const words = $derived(name ? name.split("_").filter(Boolean) : []);
  const short = $derived(words.length === 0 ? "" : words.length === 1 ? words[0].slice(0, 3) : words.slice(0, 3).map((w) => w[0]).join(""));
  const hue = $derived(name ? [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7) : 0);
  const durColour = $derived(item?.dur === undefined ? "" : `hsl(${Math.round(item.dur * 120)}, 90%, 45%)`);
  const cutScale = $derived(cut ? (size * 0.9) / cut.h : 1);
</script>

<span class="ov-item" style:width="{size}px" style:height="{size}px" title={name ? `${name.replaceAll("_", " ")}${item && item.count > 1 ? ` × ${item.count}` : ""}${item?.dur !== undefined ? ` (${Math.round(item.dur * 100)}% left)` : ""}` : "empty"}>
  {#if name}
    {#if cut && failed !== name}
      <span
        class="ov-cut"
        style:width="{cut.w * cutScale}px"
        style:height="{cut.h * cutScale}px"
        style:background-image="url({ICONS}/textures/{cut.texture})"
        style:background-size="{64 * cutScale}px {64 * cutScale}px"
        style:background-position="-{cut.x * cutScale}px -{cut.y * cutScale}px"
      ></span>
    {:else if failed !== name}
      <img src="{ICONS}/icons/{name}" alt={name} width={size} height={size} draggable="false" onerror={() => (failed = name)} />
    {:else}
      <span class="ov-tile" style:background="hsl({hue} 35% 30%)" style:font-size="{Math.max(8, size * 0.3)}px">{short}</span>
    {/if}
    {#if item && item.dur !== undefined && item.dur < 1}
      <span class="ov-dur"><span style:width="{Math.max(1, item.dur * 100)}%" style:background={durColour}></span></span>
    {/if}
    {#if item && item.count > 1}
      <span class="ov-count" style:font-size="{Math.max(9, size * 0.38)}px">{item.count}</span>
    {/if}
  {/if}
</span>

<style>
  .ov-item { position: relative; display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; }
  .ov-item img { width: 100%; height: 100%; object-fit: cover; object-position: top; image-rendering: pixelated; }
  .ov-cut { display: block; image-rendering: pixelated; background-repeat: no-repeat; }
  .ov-tile { display: flex; align-items: center; justify-content: center; width: 86%; height: 86%; border-radius: 3px; color: #fff; font-weight: 700; text-transform: uppercase; letter-spacing: 0.02em; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.25); }
  .ov-count { position: absolute; right: -1px; bottom: -3px; color: #fff; font-weight: 700; font-family: "Segoe UI", Arial, sans-serif; text-shadow: 1px 1px 0 #3f3f3f, 2px 2px 0 rgba(0, 0, 0, 0.4); line-height: 1; font-variant-numeric: tabular-nums; }
  .ov-dur { position: absolute; left: 12%; right: 12%; bottom: 6%; height: 2px; background: #000; }
  .ov-dur span { display: block; height: 100%; }
</style>
