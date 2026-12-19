<script lang="ts">
  import { planner } from "../lib/planner.svelte";
  import InfoTip from "./InfoTip.svelte";

  let { dialog = $bindable() }: { dialog?: HTMLDialogElement } = $props();

  let prompt = $state("");
  let maxPlots = $state(20);
  let mode = $state("replace");
  /* The plan's materials level, offered here as well as in the plan panel:
     this is the moment it matters first, because the composer writes the
     buildings' prompts under it. It follows the plan, and a choice made here
     is saved to the plan before the composition is asked for. */
  let materials = $state<"any" | "survival">("any");
  $effect(() => {
    materials = planner.plan?.materials === "survival" ? "survival" : "any";
  });

  /* The element comes from the event, not from the binding.
     `bind:this` into a `$bindable` prop is what lets the parent call
     showModal(), but reading that same prop back inside onclose found it
     unset -- the dialog closed with returnValue "create" and nothing was
     ever submitted. currentTarget is the dialog by definition. */
  function onClose(event: Event & { currentTarget: HTMLDialogElement }) {
    const choice = event.currentTarget.returnValue;
    // Escape closes without setting returnValue, so a value left over from
    // the last submit would act again: clear it on every close.
    event.currentTarget.returnValue = "";
    if (choice !== "compose") return;
    const text = prompt.trim();
    if (!text) return;
    void composeWith(text, materials);
  }

  async function composeWith(text: string, level: "any" | "survival") {
    if (planner.plan && planner.plan.materials !== level) {
      // Composing under the level that was not saved would write prompts the
      // drafts are then held against: no composition without the save.
      if (!(await planner.saveMaterials(level))) return;
    }
    await planner.compose({
      prompt: text,
      replace: mode === "replace",
      max_plots: Number(maxPlots) || null,
    });
  }
</script>

<dialog bind:this={dialog} onclose={onClose}>
  <form method="dialog" class="dialog-form">
    <h2 class="heading-with-info">Compose a settlement
      <InfoTip label="Composition cost and behaviour information">
        One model call decides buildings, zones, and relations, never
        coordinates. The solver fits them to real ground afterwards. Standing
        buildings stay fixed. This costs tokens (around 10k for twenty
        buildings) against the plan budget.
      </InfoTip>
    </h2>
    <label class="field">
      <span>What should be here?</span>
      <textarea rows="4" required bind:value={prompt}
        placeholder="a fishing village, about 20 buildings, market in the middle, warehouses by the water"
      ></textarea>
    </label>
    <div class="row row-thirds">
      <label class="field"><span>At most</span>
        <input type="number" min="1" bind:value={maxPlots} /></label>
      <label class="field"><span>Existing proposals</span>
        <select bind:value={mode}>
          <option value="replace">replace them</option>
          <option value="extend">keep and add to them</option>
        </select>
      </label>
      <label class="field"><span>Materials</span>
        <select bind:value={materials}>
          <option value="survival">survival blocks only</option>
          <option value="any">every block, rare ones too</option>
        </select>
      </label>
    </div>
    <div class="row row-end">
      <!-- formnovalidate: Cancel must close the dialog while required fields
           are still empty; only the primary button checks them. -->
      <button value="cancel" class="ghost" type="submit" formnovalidate>Cancel</button>
      <button value="compose" class="primary" type="submit">Compose</button>
    </div>
  </form>
</dialog>
