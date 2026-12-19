<script lang="ts" module>
  /* The page's icons (ui1): drawn here on a 24-unit grid as plain strokes, so
     the page needs no icon package and no font. An icon takes its colour from
     the text around it and its size from `size`. */
  const ICONS = {
    home: '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
    agents:
      '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 5.2a3.2 3.2 0 0 1 0 5.6"/><path d="M17.6 14.4c2 .8 3.4 2.9 3.4 5.6"/>',
    chart: '<path d="M3 20h18"/><path d="M6 20v-7"/><path d="M12 20V5"/><path d="M18 20v-10"/>',
    gauge: '<path d="M4.6 17a8.5 8.5 0 1 1 14.8 0"/><path d="m12 13 3.6-4.6"/><circle cx="12" cy="13" r="1.3"/>',
    cube: '<path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z"/><path d="m4 7.5 8 4.5 8-4.5"/><path d="M12 12v9"/>',
    control: '<circle cx="12" cy="12" r="9"/><path d="m10 8.5 5.5 3.5-5.5 3.5z"/>',
    server:
      '<rect x="4" y="4" width="16" height="7" rx="2"/><rect x="4" y="13" width="16" height="7" rx="2"/><path d="M8 7.5h.01"/><path d="M8 16.5h.01"/>',
    settings: '<path d="M4 7h9"/><path d="M19 7h1"/><circle cx="16" cy="7" r="2.4"/><path d="M4 17h1"/><path d="M11 17h9"/><circle cx="8" cy="17" r="2.4"/>',
    play: '<path d="m7 5 12 7-12 7z"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    refresh: '<path d="M19 12a7 7 0 1 1-2.2-5.1"/><path d="M19 4v4.5h-4.5"/>',
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    close: '<path d="m6 6 12 12"/><path d="M18 6 6 18"/>',
    alert: '<path d="M12 4 21 19.5H3z"/><path d="M12 10v4.5"/><path d="M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><path d="M12 7.8h.01"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/>',
    list: '<path d="M9 7h11"/><path d="M9 12h11"/><path d="M9 17h11"/><path d="M4.5 7h.01"/><path d="M4.5 12h.01"/><path d="M4.5 17h.01"/>',
    trash: '<path d="M5 7h14"/><path d="M10 7V4.5h4V7"/><path d="m7 7 1 12.5h8L17 7"/>',
    external: '<path d="M14 5h5v5"/><path d="m19 5-8 8"/><path d="M11 7H6a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-5"/>',
    sidebar: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M9.5 5v14"/>',
    "panel-left": '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M9.5 5v14"/><path d="m15.5 10-2 2 2 2"/>',
    "panel-right": '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M14.5 5v14"/><path d="m8.5 10 2 2-2 2"/>',
    "chevron-left": '<path d="m15 6-6 6 6 6"/>',
    "chevron-right": '<path d="m9 6 6 6-6 6"/>',
    "chevron-down": '<path d="m6 9 6 6 6-6"/>',
  } as const;

  export type IconName = keyof typeof ICONS;
  export const ICON_NAMES = Object.keys(ICONS) as IconName[];
</script>

<script lang="ts">
  let { name, size = 18, label }: {
    name: IconName;
    size?: number;
    /** Said to a screen reader; without one the icon is decoration beside a word. */
    label?: string;
  } = $props();
</script>

<svg
  class="icon"
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.75"
  stroke-linecap="round"
  stroke-linejoin="round"
  role={label ? "img" : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : "true"}
>
  <!-- From the table above, never a value from outside. -->
  {@html ICONS[name]}
</svg>

<style>
  .icon { flex: 0 0 auto; display: block; }
</style>
