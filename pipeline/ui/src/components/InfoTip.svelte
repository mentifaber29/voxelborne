<script lang="ts">
  import type { Snippet } from "svelte";

  /* The `i` popover from index.html, said once instead of fifteen times.
     Explanations stay beside the control they describe without permanently
     consuming scarce editor height. Hover is convenient; keyboard focus makes
     the exact same content available without a mouse. */
  let { label, left = false, children }: {
    label: string;
    /** Preferred side. Only a preference: the clamp below has the last word. */
    left?: boolean;
    children: Snippet;
  } = $props();

  /* Anchored to the viewport rather than to the `i`.
     Absolute positioning inside a 260px column cannot keep a 210px popover on
     screen: right-aligned it ran off the left edge of the window and the text
     was simply cut in half, which is what every tip in the left column did.
     Nothing in CSS knows where the icon sits in the window, so the two numbers
     come from a measurement taken when the tip opens -- the popover is
     `position: fixed` and these place it. Visibility stays in the stylesheet
     with `:hover`/`:focus`, so it still works if this never runs. */
  const MARGIN = 8;
  const GAP = 6;
  let tip = $state<HTMLElement>();
  let popover = $state<HTMLElement>();
  let x = $state(0);
  let y = $state(0);

  function place() {
    if (!tip || !popover) return;
    const anchor = tip.getBoundingClientRect();
    const box = popover.getBoundingClientRect();
    const preferred = left ? anchor.right - box.width : anchor.left;
    const limit = window.innerWidth - box.width - MARGIN;
    x = Math.round(Math.max(MARGIN, Math.min(preferred, Math.max(MARGIN, limit))));
    // Below the icon, unless the window has no room left underneath -- then
    // above it, which is what a tip on the last row of a panel needs.
    const below = anchor.bottom + GAP;
    y = Math.round(
      below + box.height + MARGIN <= window.innerHeight
        ? below
        : Math.max(MARGIN, anchor.top - GAP - box.height),
    );
  }
</script>

<span
  class="info-tip"
  class:tip-left={left}
  bind:this={tip}
  role="button"
  tabindex="0"
  aria-label={label}
  onpointerenter={place}
  onfocus={place}
>i
  <span
    class="info-popover"
    bind:this={popover}
    role="tooltip"
    style:left="{x}px"
    style:top="{y}px"
  >{@render children()}</span>
</span>
