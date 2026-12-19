<script lang="ts">
  let { inventory }: { inventory: Record<string, number> } = $props();

  const items = $derived(Object.entries(inventory).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
</script>

<p class="item-sub inventory-note">Everything it carries, hotbar, armour and off-hand included, as the server has it (what the owner sees; the agent's own perception is unchanged).</p>
<ul class="inventory">
  {#each items as [name, count] (name)}
    <li class="inventory-item"><span class="inventory-name">{name.replaceAll("_", " ")}</span><b>{count}</b></li>
  {:else}
    <li class="empty">nothing</li>
  {/each}
</ul>

<style>
  .inventory-note { margin: 0; }
  .inventory { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: var(--space-2); }
  .inventory-item { display: flex; justify-content: space-between; gap: var(--space-2); padding: 7px var(--space-3); border-radius: var(--radius-md); background: var(--panel-2); font-size: var(--text-sm); }
  .inventory-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .inventory-item b { font-variant-numeric: tabular-nums; }
</style>
