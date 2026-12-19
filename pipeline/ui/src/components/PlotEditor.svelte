<script lang="ts">
  import { planner } from "../lib/planner.svelte";
  import type { Alignment, Plot, Side } from "../lib/types";
  import InfoTip from "./InfoTip.svelte";

  /* The editor's own draft of the fields, seeded when the selection changes.
     app.js reseeds from `showPlotEditor(plot)`, which its `plot.updated`
     handler calls for the selected plot -- so the prompt someone is halfway
     through typing is replaced the moment that building starts generating,
     which is exactly when it is most likely to be happening. Keying the seed
     to the plot id rather than to any update fixes that. */
  let draft = $state({
    prompt: "", sizeX: 0, sizeY: 0, sizeZ: 0, gradeY: 1,
    side: "auto" as Side, alignment: "center" as Alignment,
    connect: true, clearance: 5, priority: 0, labels: "",
  });
  let seededId = $state<string | null>(null);

  $effect(() => {
    const plot = planner.selectedPlot;
    if (!plot) { seededId = null; return; }
    if (plot.id === seededId) return;
    seededId = plot.id;
    draft = {
      prompt: plot.prompt,
      sizeX: plot.size[0], sizeY: plot.size[1], sizeZ: plot.size[2],
      gradeY: plot.gradeY ?? 1,
      side: plot.entrance?.side || "auto",
      alignment: plot.entrance?.alignment || "center",
      connect: plot.connect !== false,
      clearance: plot.clearance,
      priority: plot.priority,
      labels: plot.labels.join(", "),
    };
  });

  /* Two different questions. A bridge is *designed* by the draft stage like a
     house, so its brief is worth editing -- but its box was measured from the
     crossing, and a bridge moved off its abutments lands in the water. A road
     has neither: it is paved, not designed; nor has a piece of a town wall. */
  const designed = $derived(planner.selectedPlot?.kind !== "road" && planner.selectedPlot?.kind !== "wall");
  const geometryOwned = $derived(planner.selectedPlot?.kind === "building");

  const fitDetail = $derived.by(() => {
    const plot = planner.selectedPlot;
    if (!plot) return "";
    return plot.fit
      ? `${plot.fit.descriptor}, plane y=${plot.fit.ground}, seam ${plot.effectiveBlendMargin ?? "?"}, earthwork ${plot.fit.earthworkPerBlock.toFixed(2)}/block (cut ${plot.fit.cutVolume}, fill ${plot.fit.fillVolume})`
      : plot.rejection || "not placed yet";
  });

  /* Why it is here, not where. The zone and the anchor are the intent the
     abstract stage resolved; the coordinates are what the solver made of it. */
  const placementDetail = $derived.by(() => {
    const plot = planner.selectedPlot;
    if (!plot) return "";
    return [
      plot.zone ? `zone ${plot.zone}` : "",
      plot.anchor ? `wanted ${plot.anchor[0]},${plot.anchor[1]}` : "",
      plot.pinned ? "pinned by hand" : "",
      plot.entrance?.resolvedSide
        ? `entrance ${plot.entrance.resolvedSide}/${plot.entrance.resolvedOffset}`
        : "",
    ].filter(Boolean).join(" · ");
  });

  function save(plot: Plot) {
    const body: Record<string, unknown> = {
      prompt: draft.prompt,
      labels: draft.labels.split(",").map((s) => s.trim()).filter(Boolean),
    };
    // Only a building's box is the solver's to change. Sending a bridge's own
    // measurements back at it would be refused, and rightly.
    if (plot.kind === "building") {
      const entrance = { side: draft.side, alignment: draft.alignment };
      if (
        entrance.side !== (plot.entrance?.side || "auto")
        || entrance.alignment !== (plot.entrance?.alignment || "center")
        || !plot.entrance?.resolvedSide
      ) {
        body.entrance = entrance;
      }
      // Sent only when it changed: flipping it re-resolves the entrance, and an
      // unchanged value should not cost that.
      if (draft.connect !== (plot.connect !== false)) body.connect = draft.connect;
    }
    if (plot.kind === "building" && plot.movable) {
      const size = [Number(draft.sizeX), Number(draft.sizeY), Number(draft.sizeZ)];
      if (size.some((value, index) => value !== plot.size[index])) body.size = size;
      if (Number(draft.gradeY) !== plot.gradeY) body.grade_y = Number(draft.gradeY);
      if (Number(draft.clearance) !== plot.clearance) body.clearance = Number(draft.clearance);
      if (Number(draft.priority) !== plot.priority) body.priority = Number(draft.priority);
    }
    void planner.savePlot(body);
  }
</script>

{#if planner.selectedPlot}
  {@const plot = planner.selectedPlot}
  {@const boxEditable = planner.editable && geometryOwned && plot.movable}
  <section class="panel">
    <div class="panel-head plot-editor-head">
      <h2>{plot.key} · {plot.status}</h2>
      {#if fitDetail}
        <InfoTip label="Terrain fit information" left>{fitDetail}</InfoTip>
      {/if}
      {#if placementDetail}
        <InfoTip label="Placement intent information" left>{placementDetail}</InfoTip>
      {/if}
    </div>

    <label class="field">
      <span>Prompt</span>
      <textarea rows="4" bind:value={draft.prompt}></textarea>
    </label>

    <div class="row row-thirds">
      <label class="field"><span>Size X</span>
        <input type="number" min="1" disabled={!boxEditable} bind:value={draft.sizeX} /></label>
      <label class="field"><span>Y</span>
        <input type="number" min="1" disabled={!boxEditable} bind:value={draft.sizeY} /></label>
      <label class="field"><span>Z</span>
        <input type="number" min="1" disabled={!boxEditable} bind:value={draft.sizeZ} /></label>
    </div>

    <div class="row row-thirds">
      <label class="field"><span>Clearance</span>
        <input type="number" min="0" disabled={!boxEditable} bind:value={draft.clearance} /></label>
      <label class="field"><span>Priority</span>
        <input type="number" disabled={!boxEditable} bind:value={draft.priority} /></label>
      <label class="field"><span>Labels</span>
        <input type="text" placeholder="inn, timber" bind:value={draft.labels} /></label>
    </div>

    <label class="field">
      <span>Ground floor (local Y)
        <InfoTip label="Ground floor information" left>
          1 leaves one foundation layer below grade. Larger values reserve real
          underground levels. Size Y includes both below- and above-grade space.
        </InfoTip>
      </span>
      <input type="number" min="0" disabled={!boxEditable} bind:value={draft.gradeY} />
    </label>

    <div class="row">
      <label class="field"><span>Main entrance facade
        <InfoTip label="Automatic entrance information" left>
          Auto prefers a dry editable facade near other buildings and avoids
          steep earthwork. Reachability starts at the first road step and
          permits normal one-block slopes. A building in water uses a jetty and
          chooses a wet side only when no dry side works.
        </InfoTip>
      </span>
        <!-- A carried-over building may already exist in the world and
             therefore cannot move, but naming its real door is still needed to
             connect roads. -->
        <select disabled={!planner.editable || !geometryOwned} bind:value={draft.side}>
          <option value="auto">Auto</option><option value="north">North</option>
          <option value="east">East</option><option value="south">South</option>
          <option value="west">West</option>
        </select>
      </label>
      <label class="field"><span>Facade alignment
        <InfoTip label="Facade alignment information" left>
          Places the main doorway toward the left, centre, or right of the
          selected facade.
        </InfoTip>
      </span>
        <select disabled={!planner.editable || !geometryOwned} bind:value={draft.alignment}>
          <option value="left">Left</option><option value="center">Center</option>
          <option value="right">Right</option>
        </select>
      </label>
    </div>

    <label class="field field-check">
      <input type="checkbox" disabled={!planner.editable || !geometryOwned}
             bind:checked={draft.connect} />
      <span>Joins the road network
        <InfoTip label="Road network membership information" left>
          Off removes this plot from the road graph and its reachable-door
          requirement, for example for a moored boat or airship. Its entrance
          facade still stays frozen for generation.
        </InfoTip>
      </span>
    </label>

    <div class="plot-actions">
      <button class="primary" type="button"
              disabled={!planner.editable || !designed}
              onclick={() => save(plot)}>Save</button>
      <button class="ghost" type="button"
              disabled={!planner.editable || !geometryOwned}
              onclick={() => planner.plotAction("resolve", "re-solving")}>Re-solve</button>
      <button class="ghost danger" type="button" disabled={!planner.editable}
              onclick={() => planner.deletePlot()}>Delete</button>
      <button class="ghost" type="button"
              disabled={!["failed", "undone", "planned"].includes(plot.status)}
              onclick={() => planner.plotAction("retry", "queueing again")}>Retry</button>
      <button class="ghost" type="button"
              disabled={!["queued", "generating", "preview", "building"].includes(plot.status)}
              onclick={() => planner.plotAction("cancel", "cancelling")}>Cancel</button>
      <button class="ghost danger" type="button" disabled={plot.status !== "applied"}
              onclick={() => planner.plotAction("undo", "undoing")}>Undo</button>
      <!-- Redo re-places a stored schematic. Without one there is nothing to
           put back and the honest button is Retry, which costs tokens. -->
      <button class="ghost" type="button"
              disabled={plot.status !== "undone" || !planner.hasStoredResult(plot)}
              onclick={() => planner.plotAction("redo", "re-placing")}>Redo (free)</button>
    </div>
  </section>
{/if}
