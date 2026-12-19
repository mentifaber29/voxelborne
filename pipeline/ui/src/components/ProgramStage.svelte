<script lang="ts">
  import { shortBlock } from "../lib/format";
  import { planner } from "../lib/planner.svelte";
  import type { ProgramPlot, ProgramZone } from "../lib/types";

  /* The plots carry the outcome -- a size, a prompt, a position. What they
     cannot carry is the reasoning: that the harbour is a district for working
     boats, that the tannery is downwind on purpose, that the village is spruce
     and thatch because one sentence said so. That is what this panel is for. */

  function zoneTerms(zone: ProgramZone): string {
    const parts = [zone.feature];
    if (zone.sector) parts.push(`in the ${zone.sector}`);
    if (zone.near) parts.push(`${zone.distance} to ${zone.near}`);
    return parts.join(", ");
  }

  function relations(wish: ProgramPlot): string {
    // The relations are the whole point of the abstract stage: this is where a
    // building says why it is where it is, in the only terms it was allowed.
    return [
      wish.between?.length ? `between ${wish.between.join(" and ")}` : "",
      wish.near?.length ? `near ${wish.near.join(", ")}` : "",
      wish.away_from?.length ? `away from ${wish.away_from.join(", ")}` : "",
    ].filter(Boolean).join(" · ");
  }

  // Newest last is how they happened; newest first is how they are read.
  const runs = $derived([...(planner.compositions ?? [])].reverse());
</script>

<div class="stage">
  <div class="program">
    {#if !planner.compositions?.length}
      <p class="empty">
        This plan was not composed from a prompt — its plots were added by hand.
      </p>
    {:else}
      {#each runs as run (run.createdAt + run.prompt)}
        <article class="program-run">
          <h3 class="program-prompt">{run.prompt}</h3>
          <p class="program-meta">
            {[
              run.model,
              run.tokens.total ? `${run.tokens.total.toLocaleString()} tokens` : "no tokens (replayed)",
              run.repaired ? `${run.attempts} attempts, one repair` : "first try",
              run.createdAt ? run.createdAt.slice(0, 16).replace("T", " ") : "",
            ].filter(Boolean).join(" · ")}
          </p>
          {#if run.repairReason}
            <p class="program-repair">repaired: {run.repairReason}</p>
          {/if}

          {#if !run.program}
            <!-- The row is the ledger and outlives the blob, so what it cost is
                 still known even when what it said is not. -->
            <p class="empty">the stored program is gone; only its cost is still on record</p>
          {:else}
            {#if run.program.style}
              <h4 class="program-head">Style</h4>
              <p class="program-style">{run.program.style}</p>
            {/if}

            {#if run.program.zones?.length}
              <h4 class="program-head">Zones ({run.program.zones.length})</h4>
              <ul class="program-list">
                {#each run.program.zones as zone (zone.id)}
                  {@const count = planner.zoneCounts[zone.id] || 0}
                  <li class="program-zone">
                    <span class="program-key">{zone.id}</span>
                    <span class="program-terms">{zoneTerms(zone)}</span>
                    <span class="program-count">
                      {count === 1 ? "1 building" : `${count} buildings`}
                    </span>
                  </li>
                {/each}
              </ul>
            {/if}

            {#if run.program.roads}
              {@const roads = run.program.roads}
              <h4 class="program-head">Roads</h4>
              <p class="program-style">
                {[
                  `${shortBlock(roads.surface)} surface`,
                  roads.edge ? `${shortBlock(roads.edge)} kerb` : "no kerb",
                  `${roads.width} wide`,
                  roads.lamp && roads.lamp_spacing
                    ? `${shortBlock(roads.lamp)} every ${roads.lamp_spacing}`
                    : "unlit",
                ].join(" · ")}
              </p>
              <!-- The one thing the model got to say about roads. Where they
                   run came from the ground, not from here. -->
              <p class="program-note">
                Route and width are computed; only the materials were chosen.
              </p>
            {/if}

            {#if run.program.plots?.length}
              <h4 class="program-head">Buildings ({run.program.plots.length})</h4>
              <ul class="program-list">
                {#each run.program.plots as wish (wish.key)}
                  <li class="program-plot">
                    <div class="program-plot-head">
                      <span class="program-key">{wish.key}</span>
                      <span class="program-terms">{(wish.size || []).join("×")}</span>
                      {#if wish.zone}<span class="item-zone">{wish.zone}</span>{/if}
                      {#if wish.priority}
                        <span class="program-count">priority {wish.priority}</span>
                      {/if}
                    </div>
                    {#if relations(wish)}
                      <p class="program-relations">{relations(wish)}</p>
                    {/if}
                    <p class="program-note">{wish.prompt}</p>
                  </li>
                {/each}
              </ul>
            {/if}
          {/if}

          {#each [["System prompt", run.systemPrompt], ["User prompt", run.userPrompt]] as [label, text] (label)}
            {#if text}
              <details class="program-raw">
                <summary>{label} ({text.length.toLocaleString()} characters)</summary>
                <pre class="program-pre">{text}</pre>
              </details>
            {/if}
          {/each}
        </article>
      {/each}
    {/if}
  </div>
</div>
