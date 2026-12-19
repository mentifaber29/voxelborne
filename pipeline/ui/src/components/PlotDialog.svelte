<script lang="ts">
  import { planner } from "../lib/planner.svelte";
  import InfoTip from "./InfoTip.svelte";

  let { dialog = $bindable() }: { dialog?: HTMLDialogElement } = $props();

  let key = $state("");
  let prompt = $state("");
  let sizeX = $state(12);
  let sizeY = $state(8);
  let sizeZ = $state(12);
  let gradeY = $state(1);
  let side = $state("auto");
  let alignment = $state("center");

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
    if (choice !== "create") return;
    void planner.addPlot({
      key: key.trim(),
      prompt: prompt.trim(),
      size: [Number(sizeX), Number(sizeY), Number(sizeZ)],
      grade_y: Number(gradeY),
      entrance: { side, alignment },
    });
  }
</script>

<dialog bind:this={dialog} onclose={onClose}>
  <form method="dialog" class="dialog-form">
    <h2>Add a building</h2>
    <label class="field"><span>Key</span>
      <input type="text" required placeholder="smithy" bind:value={key} /></label>
    <label class="field"><span>Prompt</span>
      <textarea rows="3" required bind:value={prompt}></textarea></label>
    <div class="row row-thirds">
      <label class="field"><span>Size X</span>
        <input type="number" min="1" bind:value={sizeX} /></label>
      <label class="field"><span>Y</span>
        <input type="number" min="1" bind:value={sizeY} /></label>
      <label class="field"><span>Z</span>
        <input type="number" min="1" bind:value={sizeZ} /></label>
    </div>
    <label class="field"><span>Ground floor (local Y)
      <InfoTip label="Ground floor information" left>
        1 leaves one foundation layer below grade. Larger values reserve
        underground levels.
      </InfoTip>
    </span><input type="number" min="0" bind:value={gradeY} /></label>
    <div class="row">
      <label class="field"><span>Main entrance facade
        <InfoTip label="Automatic entrance information" left>
          Auto chooses a reachable facade after placement; an explicit side
          freezes your choice.
        </InfoTip>
      </span>
        <select bind:value={side}>
          <option value="auto">Auto</option><option value="north">North</option>
          <option value="east">East</option><option value="south">South</option>
          <option value="west">West</option>
        </select>
      </label>
      <label class="field"><span>Facade alignment</span>
        <select bind:value={alignment}>
          <option value="left">Left</option><option value="center">Center</option>
          <option value="right">Right</option>
        </select>
      </label>
    </div>
    <div class="row row-end">
      <!-- formnovalidate: Cancel must close the dialog while required fields
           are still empty; only the primary button checks them. -->
      <button value="cancel" class="ghost" type="submit" formnovalidate>Cancel</button>
      <button value="create" class="primary" type="submit">Add</button>
    </div>
  </form>
</dialog>
