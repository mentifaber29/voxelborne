<script lang="ts">
  import { planner } from "../lib/planner.svelte";
  import {
    clearGeometry, ensureViewer, loadGeometry, renderGeometry, resetCamera, resizeViewer,
    type GeometryScope,
  } from "../lib/viewer";

  // Same reason as MapStage: bind:this has to land in reactive state for the
  // effects below to notice the element arriving.
  let host = $state<HTMLDivElement>();
  let stage = $state<HTMLDivElement>();
  let status = $state("no build selected");
  let loaded = $state(false);
  /* The building with its seam, or the whole site its placement stored. The
     building is the default: the site is a piece of the settlement with the
     building somewhere in it. */
  let scope = $state<GeometryScope>("building");

  /* three.js is loaded when this tab is first shown, not before. Vite splits
     the dynamic import into its own chunk, so the map costs nothing extra. */
  $effect(() => {
    if (!host || loaded) return;
    status = "loading the 3D library…";
    void ensureViewer(host).then((ok) => {
      loaded = ok;
      status = ok ? "no build selected" : "the 3D viewer could not start";
      if (ok) sizeToStage();
    });
  });

  $effect(() => {
    if (!stage || !loaded) return;
    const observer = new ResizeObserver(sizeToStage);
    observer.observe(stage);
    return () => observer.disconnect();
  });

  function sizeToStage() {
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    resizeViewer(rect.width, rect.height);
  }

  /* Which build to show is store state, so opening one from the History panel
     is a single assignment there rather than a call into this component. */
  $effect(() => {
    const buildId = planner.viewerBuildId;
    const wanted = scope;
    if (!loaded) return;
    if (!buildId) {
      // A plot without a build: an empty stage that says so, not the building before it.
      clearGeometry();
      status = planner.selectedPlot
        ? `${planner.selectedPlot.key} has not been built yet`
        : "no build selected";
      return;
    }
    status = "loading…";
    void planner.guard(() => loadGeometry(buildId, wanted)).then((geometry) => {
      if (geometry && planner.viewerBuildId === buildId && scope === wanted) {
        status = renderGeometry(geometry);
      }
    });
  });
</script>

<div class="stage" bind:this={stage}>
  <!-- `#viewer` is what styles.css positions the renderer inside. -->
  <div id="viewer" bind:this={host}></div>
  <div class="viewer-bar">
    <span>{status}</span>
    <span class="viewer-hint">drag: turn · right-drag or Shift-drag: move · wheel: zoom</span>
    <button class="ghost" type="button" disabled={!planner.viewerBuildId}
            onclick={() => (scope = scope === "building" ? "site" : "building")}>
      {scope === "building" ? "Show surroundings" : "Building only"}
    </button>
    <button class="ghost" type="button" onclick={resetCamera}>Reset camera</button>
  </div>
</div>
