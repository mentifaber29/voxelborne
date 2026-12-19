<script lang="ts">
  import { promptCacheFacts, shortBlock } from "../lib/format";
  import { planner } from "../lib/planner.svelte";
  import { matchingPreset, ROAD_PRESETS } from "../lib/roadStyle";
  import type { RoadStyle } from "../lib/types";
  import Switch from "../ui/Switch.svelte";
  import InfoTip from "./InfoTip.svelte";

  /* Local drafts of the three forms. They are seeded from the plan and then
     left alone.
     app.js reseeds them from `renderPlanFacts()`, which `recountPlanStatuses()`
     calls on every `plot.updated` -- so a half-typed block name is wiped by any
     building changing status somewhere else in the settlement. Keying the seed
     to the revision instead fixes that: the fields refill when you switch
     revision, and not because a status moved. */
  let budgetDraft = $state("");
  let seamDraft = $state(0);
  let styleDraft = $state<RoadStyle | null>(null);
  let preset = $state("auto");
  let seededPlanId = $state<string | null>(null);

  $effect(() => {
    const plan = planner.plan;
    if (!plan || plan.id === seededPlanId) return;
    seededPlanId = plan.id;
    budgetDraft = plan.tokenBudget == null ? "" : String(plan.tokenBudget);
    seamDraft = plan.blendMargin;
    styleDraft = plan.roadStyle ? { ...plan.roadStyle } : null;
    preset = plan.roadStyle ? matchingPreset(plan.roadStyle) : "auto";
  });

  /* The materials switch is not a draft like the fields above: it has no Set
     button and nothing half-typed to protect, so it follows the plan on every
     update -- another page switching it, or a save the server refused. */
  let rareBlocks = $state(false);
  $effect(() => {
    rareBlocks = planner.plan?.materials === "any";
  });

  async function onRareBlocks(allowed: boolean) {
    await planner.saveMaterials(allowed ? "any" : "survival");
    rareBlocks = planner.plan?.materials === "any";
  }

  function onPresetChange(name: string) {
    preset = name;
    // "Custom" is the label for a style that matches nothing, not a preset:
    // choosing it should leave the fields exactly as they are.
    const values = ROAD_PRESETS[name];
    if (!values || !styleDraft) return;
    styleDraft = { ...styleDraft, ...values } as RoadStyle;
  }

  const facts = $derived.by(() => {
    const plan = planner.plan;
    if (!plan) return [];
    const spent = plan.tokensUsed.total;
    const rows: [string, string][] = [
      ["revision", `r${plan.revision}`],
      ["status", plan.status],
      ["plots", String(plan.plots.length)],
      ["seam cap", `dynamic 1–${plan.blendMargin}`],
      ["materials", plan.materials === "any" ? "every block" : "survival only"],
      ["tokens", plan.tokenBudget ? `${spent} / ${plan.tokenBudget}` : String(spent)],
    ];
    // Every building sends the same drafting prefix, so most of a settlement's
    // prompt should come back from the provider's cache at a tenth of the
    // price. A rate that collapses is the first sign the prompt stopped being
    // stable, and nothing else in the UI would show it.
    const cache = promptCacheFacts(plan.tokensUsed);
    if (cache) rows.push(cache);
    // Derived from the plots themselves, so it cannot lag the rows beside it.
    const counts = Object.entries(planner.statusCounts);
    if (counts.length) {
      rows.push(["progress", counts.map(([key, value]) => `${value} ${key}`).join(", ")]);
    }
    if (plan.zones?.length) rows.push(["zones", plan.zones.join(", ")]);
    const style = plan.roadStyle;
    if (style) {
      const lamps = style.lamp && style.lampSpacing
        ? `, ${shortBlock(style.lamp)}/${style.lampSpacing}`
        : "";
      rows.push(["roads", `${shortBlock(style.surface)} ${style.width} wide${lamps}`]);
    }
    if (plan.unplaced.length) rows.push(["unplaced", plan.unplaced.join(", ")]);
    return rows;
  });
</script>

<section class="panel">
  <div class="panel-head">
    <h2>Plan</h2>
    <InfoTip label="Plan tools information">
      Solve fits editable plots to the surveyed terrain. Release freezes the
      revision and starts its queue. Reopen is possible only before anything
      was built; Undo removes everything currently standing.
    </InfoTip>
  </div>

  {#if !planner.plan}
    <p class="empty">no revision selected</p>
  {:else}
    <!-- First in the panel, above the facts: it has to be set before Compose,
         and under the seam cap it was below the fold of an ordinary window,
         where its owner looked for it and found nothing (2026-11-29). -->
    <div class="row setting-row materials-row">
      <Switch
        bind:checked={rareBlocks}
        label="Rare blocks"
        note={rareBlocks
          ? "Buildings may use every block."
          : "Survival only: nothing that needs silk touch, cannot be had, or costs a boss."}
        onchange={onRareBlocks}
      />
      <InfoTip label="Materials information" left>
        Off keeps designs to what a survival player gathers, crafts and smelts:
        no coral, ice, ores or sculk (silk touch), no spawners or bedrock, no
        beacons, sponges, prismarine or End stone. A plan that agents build
        starts off, one placed by command starts on. Holds for the next Compose
        and for every building drafted from now on (Retry); what is already
        drafted keeps its blocks.
      </InfoTip>
    </div>

    <dl class="facts">
      {#each facts as [term, value] (term)}
        <dt>{term}</dt><dd>{value}</dd>
      {/each}
    </dl>

    <div class="row setting-row">
      <label for="budgetField">Token budget
        <InfoTip label="Token budget information" left>
          Stops before starting another paid building once recorded usage
          reaches this ceiling. Already running parallel calls can still
          finish.
        </InfoTip>
      </label>
      <input id="budgetField" type="number" min="0" step="1000" placeholder="none"
             bind:value={budgetDraft} />
      <button class="ghost" type="button"
              onclick={() => planner.saveBudget(budgetDraft)}>Set</button>
    </div>

    <div class="row setting-row">
      <label for="seamCapField">Dynamic seam cap
        <InfoTip label="Dynamic seam cap information" left>
          Maximum terrain-blending margin the solver may add around a building.
          Zero disables the dynamic addition.
        </InfoTip>
      </label>
      <input id="seamCapField" type="number" min="0" max="16" step="1"
             disabled={!planner.editable} bind:value={seamDraft} />
      <button class="ghost" type="button" disabled={!planner.editable}
              onclick={() => planner.saveSeamCap(Number(seamDraft))}>Set</button>
    </div>

    {#if styleDraft}
      <div class="row setting-row">
        <label for="roadPreset">Road style
          <InfoTip label="Road style information" left>
            What every path and every bridge in this plan is made of. "Match the
            ground" leaves each material to the paver, which is the only stage
            that can see blocks: planks over sand, gravel through a forest,
            stone bricks on rock. A preset fills the fields in; edit any of them
            and press Set. Surface is the paving, kerb its optional edging, and
            slab and stairs are what a climb is built from -- slabs for a half
            step, stairs for a full one. Width is the paved band in blocks;
            lamps are placed along it at the spacing given, or not at all.
          </InfoTip>
        </label>
        <select id="roadPreset" disabled={!planner.editable} value={preset}
                onchange={(e) => onPresetChange(e.currentTarget.value)}>
          <option value="auto">Match the ground</option>
          <option value="gravel">Gravel</option>
          <option value="path">Dirt path</option>
          <option value="stone">Stone bricks</option>
          <option value="wood">Boardwalk</option>
          <option value="custom">Custom</option>
        </select>
        <button class="ghost" type="button" disabled={!planner.editable}
                onclick={() => planner.saveRoadStyle(styleDraft!)}>Set</button>
      </div>
      <!-- Each field says what it is above itself. The placeholder used to be
           the only label, which works until a field has a value in it: a
           column of boxes reading "auto", "auto", "auto", "3" tells you
           nothing about which one is the stairs. -->
      <div class="road-style-row">
        <label class="road-field"><span>surface</span>
          <input type="text" aria-label="Road surface block" placeholder="auto"
                 disabled={!planner.editable} bind:value={styleDraft.surface} /></label>
        <label class="road-field"><span>kerb</span>
          <input type="text" aria-label="Road kerb block" placeholder="none"
                 disabled={!planner.editable} bind:value={styleDraft.edge} /></label>
        <label class="road-field"><span>slab (gentle rise)</span>
          <input type="text" aria-label="Road slab block" placeholder="auto"
                 disabled={!planner.editable} bind:value={styleDraft.slab} /></label>
        <label class="road-field"><span>stairs (steep rise)</span>
          <input type="text" aria-label="Road stairs block" placeholder="auto"
                 disabled={!planner.editable} bind:value={styleDraft.stairs} /></label>
        <label class="road-field"><span>width (blocks)</span>
          <input type="number" min="1" max="7" step="1" aria-label="Road width"
                 disabled={!planner.editable} bind:value={styleDraft.width} /></label>
        <label class="road-field"><span>lamp</span>
          <input type="text" aria-label="Road lamp block" placeholder="none"
                 disabled={!planner.editable} bind:value={styleDraft.lamp} /></label>
        <label class="road-field"><span>lamp every (blocks)</span>
          <input type="number" min="0" step="1" aria-label="Lamp spacing"
                 disabled={!planner.editable} bind:value={styleDraft.lampSpacing} /></label>
      </div>
    {/if}

    <div class="row">
      <button type="button" disabled={!planner.canSolve}
              onclick={() => planner.solvePlan()}>Solve</button>
      <button class="primary" type="button" disabled={!planner.canRelease}
              onclick={() => planner.releasePlan()}>Release</button>
      <!-- Both rules come from the server: they are about build rows and undo
           snapshots, and a client that guessed them would offer a button the
           server is about to refuse. -->
      <button class="ghost" type="button" disabled={!planner.canReopen}
              onclick={() => planner.reopenPlan()}>Reopen</button>
    </div>
    <div class="row">
      <button class="ghost danger" type="button" disabled={!planner.canUndoPlan}
              onclick={() => planner.undoPlan()}>Undo everything</button>
    </div>
  {/if}
</section>
