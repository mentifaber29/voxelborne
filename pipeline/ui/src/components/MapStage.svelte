<script lang="ts">
  import { buildTerrainImage, drawMap, fitMapToRegion, plotAt, screenToWorld } from "../lib/map";
  import { untrack } from "svelte";
  import { planner } from "../lib/planner.svelte";

  /* `$state`, not plain `let`: an effect that reads a plain variable does not
     re-run when `bind:this` fills it in after mount, so whether the canvas was
     ever measured came down to whether the element happened to be bound before
     the first effect ran. It usually was -- until the stylesheet moved into the
     bundle and shifted that timing, at which point the map stayed blank with
     the canvas still at its default 300x150. */
  let canvas = $state<HTMLCanvasElement>();
  let stage = $state<HTMLDivElement>();
  let width = $state(0);
  let height = $state(0);

  const terrainImage = $derived(buildTerrainImage(planner.terrain));

  /* The fourteen `drawMap()` calls app.js scatters through its handlers, as one
     effect. `drawMap` reads planner.plots, .view, .drag, .drawRoad, .terrain,
     .selectedKey and the plan's roads, so Svelte tracks all of them by itself:
     there is no dependency list to keep in step, and no path through the app
     that can forget to redraw. */
  $effect(() => {
    // A hidden tab reports 1px (the floor in the observer below), and drawing
    // into that shrinks the backing buffer to 2x2 only to re-inflate it on the
    // way back. Nothing is visible at that size anyway.
    if (!canvas || width < 2 || height < 2) return;
    drawMap(canvas, terrainImage, width, height);
  });

  // A window resize is not the only way this canvas changes size: it starts at
  // zero while the tab is hidden and gets its real box later. Observing the
  // stage covers both, and without it a map first measured at zero stays blank
  // forever because nothing else triggers a redraw.
  $effect(() => {
    const element = stage;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      const rect = element.getBoundingClientRect();
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
    });
    observer.observe(element);
    return () => observer.disconnect();
  });

  /* Re-fit whenever the settlement or the box changes -- not once per
     settlement. app.js fits on a flag that is set the first time it succeeds,
     so a window resized after the first frame leaves the map at whatever scale
     the old box implied; widen the window and the settlement stays small in
     the corner. Keyed on the actual size instead, it follows the box until
     somebody zooms or pans, and then stops for good.

     `untrack` around the view read: fitting writes `planner.view`, so tracking
     it here would make the effect retrigger itself. The key guard is what ends
     the pass, and it has to be set before the early return or a view the user
     owns would re-fit on the next unrelated change. */
  let fittedFor = $state<string | null>(null);
  $effect(() => {
    const settlement = planner.settlement;
    if (!settlement || width < 64 || height < 64) return;
    const key = `${settlement.id}:${width}x${height}`;
    if (fittedFor === key) return;
    fittedFor = key;
    if (untrack(() => planner.view.userAdjusted)) return;
    fitMapToRegion(width, height);
  });

  /* The events are bound to the canvas, so it exists whenever one fires --
     but the binding is `$state` now, so its type says otherwise. Taking the
     element from the event keeps that honest without a non-null assertion. */
  function localPoint(element: HTMLCanvasElement, event: PointerEvent): [number, number] {
    const rect = element.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  }

  function onPointerDown(event: PointerEvent & { currentTarget: HTMLCanvasElement }) {
    const element = event.currentTarget;
    // Capture keeps a drag alive when the pointer leaves the canvas. It throws
    // for a pointer id the browser has no active pointer for, which a drag must
    // not die on.
    try { element.setPointerCapture(event.pointerId); } catch { /* not capturable */ }
    const [x, y] = localPoint(element, event);
    if (planner.drawRoad) {
      // Drawing takes the click before anything else does: the point is the
      // gesture, and picking up whatever plot is underneath it is not.
      void planner.onDrawRoadClick(screenToWorld(x, y));
      return;
    }
    const plot = plotAt(x, y);
    if (plot) planner.select(plot.key);
    if (plot && plot.draggable && planner.editable && plot.centre) {
      planner.drag = {
        key: plot.key,
        centre: [plot.centre[0], plot.centre[1]],
        moved: false,
        valid: null,
        checkSequence: 0,
      };
    } else {
      planner.drag = {
        pan: true, x, y, panX: planner.view.panX, panY: planner.view.panY,
      };
    }
  }

  function onPointerMove(event: PointerEvent & { currentTarget: HTMLCanvasElement }) {
    if (planner.drawRoad?.points.length) {
      const [x, y] = localPoint(event.currentTarget, event);
      planner.drawRoad.hover = screenToWorld(x, y);
      return;
    }
    const drag = planner.drag;
    if (!drag) return;
    const [x, y] = localPoint(event.currentTarget, event);
    if (drag.pan) {
      planner.view = {
        ...planner.view,
        panX: drag.panX! + (x - drag.x!),
        panY: drag.panY! + (y - drag.y!),
        userAdjusted: true,
      };
    } else {
      drag.centre = screenToWorld(x, y);
      drag.moved = true;
      planner.scheduleMoveCheck();
    }
  }

  async function onPointerUp(event: PointerEvent & { currentTarget: HTMLCanvasElement }) {
    const drag = planner.drag;
    planner.drag = null;
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* already released */ }
    if (!drag || drag.pan || !drag.moved) return;
    await planner.commitMove(drag);
  }

  /* Finishing the polyline. The two pointerdowns behind a double-click have
     already added the point twice; the server drops a leg with no length, so
     the second one costs nothing and the gesture stays the familiar one. */
  function onDoubleClick(event: MouseEvent) {
    if (!planner.drawRoad) return;
    event.preventDefault();
    void planner.finishDrawnRoad();
  }

  function onWheel(event: WheelEvent & { currentTarget: HTMLCanvasElement }) {
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const before = screenToWorld(x, y);
    const factor = event.deltaY > 0 ? 0.85 : 1.18;
    const scale = Math.max(0.15, Math.min(40, planner.view.scale * factor));
    planner.view = { ...planner.view, scale, userAdjusted: true };
    const after = screenToWorld(x, y);
    planner.view = {
      ...planner.view,
      panX: planner.view.panX + (after[0] - before[0]) * scale,
      panY: planner.view.panY + (after[1] - before[1]) * scale,
    };
  }
</script>

<svelte:window onkeydown={(e) => {
  if (!planner.drawRoad) return;
  // Drawing is a mode, so it owns these keys while it is on.
  if (e.key === "Escape") planner.toggleDrawRoad();
  else if (e.key === "Enter") void planner.finishDrawnRoad();
  else if (e.key === "Backspace") { e.preventDefault(); planner.undoDrawnPoint(); }
}} />

<div class="stage" bind:this={stage}>
  <!-- The id is load-bearing: styles.css sizes the canvas through `#map`
       (width/height 100%) and swaps the cursor through `#map.is-dragging` and
       `#map.is-drawing`. Without it the backing buffer is drawn at device
       resolution with no CSS box to shrink it back. -->
  <canvas
    id="map"
    bind:this={canvas}
    class:is-drawing={Boolean(planner.drawRoad)}
    class:is-dragging={Boolean(planner.drag)}
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    ondblclick={onDoubleClick}
    onwheel={onWheel}
  ></canvas>
  <div class="map-legend">
    <span><i class="swatch s-planned"></i>planned</span>
    <span><i class="swatch s-queued"></i>queued</span>
    <span><i class="swatch s-generating"></i>generating</span>
    <span><i class="swatch s-building"></i>building</span>
    <span><i class="swatch s-applied"></i>applied</span>
    <span><i class="swatch s-undone"></i>undone</span>
    <span><i class="swatch s-failed"></i>failed</span>
  </div>
</div>
