// 11u: the blaze rods and ender pearls a whole run has, as the run statistics count them (src/stats/record.ts
// re-exports these): what was made of them counts back. Here in core, so the eval's conditions (rods, pearls)
// and the statistics count alike.

/** The blaze rods a run has, with those made into powder and eyes (two powders or two eyes a rod). */
export function rodsOf(inventory: Record<string, number>): number {
  return (inventory.blaze_rod ?? 0) + ((inventory.blaze_powder ?? 0) + (inventory.ender_eye ?? 0)) / 2;
}

/** The pearls a run has, with those made into eyes. */
export function pearlsOf(inventory: Record<string, number>): number {
  return (inventory.ender_pearl ?? 0) + (inventory.ender_eye ?? 0);
}
