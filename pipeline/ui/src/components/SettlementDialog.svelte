<script lang="ts">
  import { planner } from "../lib/planner.svelte";
  import InfoTip from "./InfoTip.svelte";

  let { dialog = $bindable() }: { dialog?: HTMLDialogElement } = $props();

  let name = $state("");
  let dimension = $state("minecraft:overworld");
  let x = $state(0);
  let z = $state(0);
  let sizeX = $state(128);
  let sizeZ = $state(128);
  let source = $state("world");
  /* swall1: a wall round the settlement is a choice of any settlement. The
     numbers are the planner's (service/settlement_wall.py); it refuses what it
     cannot lay, in words. */
  let walled = $state(false);
  let wallMaterial = $state("stone_bricks");
  let wallHeight = $state(5);
  let gates = $state<Record<string, boolean>>({ north: true, east: true, south: true, west: true });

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
    void planner.createSettlement({
      name: name.trim() || "Settlement",
      dimension: dimension.trim(),
      origin: [Number(x), Number(z)],
      size: [Number(sizeX), Number(sizeZ)],
      source,
      ...(walled
        ? {
            wall: {
              material: wallMaterial.trim() || "stone_bricks",
              height: Number(wallHeight),
              gates: Object.keys(gates).filter((side) => gates[side]),
            },
          }
        : {}),
    });
  }
</script>

<dialog bind:this={dialog} onclose={onClose}>
  <form method="dialog" class="dialog-form">
    <h2 class="heading-with-info">New settlement
      <InfoTip label="Live survey information">
        A live survey needs a world API (an agent's with building on, npm run world-api
        or the admin backend). Unloaded chunks are unknown and never buildable; fly
        through the region once before surveying.
      </InfoTip>
    </h2>
    <label class="field"><span>Name</span>
      <input type="text" required bind:value={name} /></label>
    <div class="row row-thirds">
      <label class="field"><span>X</span><input type="number" bind:value={x} /></label>
      <label class="field"><span>Z</span><input type="number" bind:value={z} /></label>
      <label class="field"><span>Dimension</span>
        <input type="text" bind:value={dimension} /></label>
    </div>
    <div class="row row-thirds">
      <label class="field"><span>Size X</span>
        <input type="number" min="1" bind:value={sizeX} /></label>
      <label class="field"><span>Size Z</span>
        <input type="number" min="1" bind:value={sizeZ} /></label>
      <label class="field"><span>Ground</span>
        <select bind:value={source}>
          <option value="world">survey the live world</option>
          <option value="flat">flat (no Minecraft)</option>
        </select>
      </label>
    </div>
    <label class="field field-check">
      <input type="checkbox" bind:checked={walled} />
      <span class="heading-with-info">A wall round it
        <InfoTip label="Wall information">
          Planned and built by code along the edge of the ground, with a tower
          at each corner and a gate with a street on each side chosen: the
          buildings stand inside it, and the ground has to be 34 blocks a side
          or more. Where the line is water the wall stops at the bank.
        </InfoTip>
      </span>
    </label>
    {#if walled}
      <div class="row row-thirds">
        <label class="field"><span>Wall block</span>
          <input type="text" bind:value={wallMaterial} /></label>
        <label class="field"><span>Height</span>
          <input type="number" min="4" max="12" bind:value={wallHeight} /></label>
        <div class="field"><span>Gates</span>
          <div class="row">
            {#each Object.keys(gates) as side (side)}
              <label class="field field-check">
                <input type="checkbox" bind:checked={gates[side]} /><span>{side[0].toUpperCase()}</span>
              </label>
            {/each}
          </div>
        </div>
      </div>
    {/if}
    <div class="row row-end">
      <!-- formnovalidate: Cancel must close the dialog while required fields
           are still empty; only the primary button checks them. -->
      <button value="cancel" class="ghost" type="submit" formnovalidate>Cancel</button>
      <button value="create" class="primary" type="submit">Create</button>
    </div>
  </form>
</dialog>
