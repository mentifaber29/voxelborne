// 14d, the owner's word (2026-11-29, translated): "why could it not craft a spare wooden pickaxe? ... mixed planks for a
// wooden pickaxe, if a player can." A player can: vanilla's recipes for sticks, a crafting table, the wooden tools, a
// shield, a bowl, a chest and the like take any planks in every planks cell (the #planks and #wooden_tool_materials
// tags), one kind beside another in the same grid. minecraft-data lists such a recipe once per kind of wood (13
// variants of the stick, 12 of the wooden pickaxe), each with one kind in all its planks cells, and mineflayer crafts by a
// variant: with 1 oak, 1 crimson and 1 warped plank no variant fits. z13i-s3 (df303ec1, 298.8 min, the stronghold's portal
// room): the room had thrown the spare stone pickaxe, the spare rule made another at once of 3 of its 64 cobblestone and
// failed at its sticks, "cannot craft stick: one craft needs 2 warped_planks (have 1); 12 other variants work too", and
// the bot went into the End with one stone pickaxe; it broke there with 4 crystals left and nothing to make one of.
//
// So, where no variant fits: a recipe of the data's own shape with its planks cells filled by the planks carried, the
// kinds with the fewest first (a full kind stays whole for a door or a boat, which take one kind), and only for an item
// whose data lists the same shape with two or more kinds of planks (the tag: a door's or a boat's recipe names one kind,
// and so does its item). The grid is laid as a player lays it, cell by cell (mineflayer's craft clicks each cell's item
// in). MIXED_PLANKS=off: the variants only, for measuring.
import type { Bot } from "mineflayer";
import type { Recipe } from "prismarine-recipe";

/** Mixed planks in one grid (MIXED_PLANKS=off: only the data's variants, one kind each). */
export const mixedPlanksOn = (): boolean => (process.env.MIXED_PLANKS ?? "on").trim().toLowerCase() !== "off";

/** A shaped variant as ids by cell (-1 empty). */
export type Shape = number[][];

/** The planks cells of `shape` filled from what is carried (pure), or null. */
export interface MixedFill {
  /** The variant the fill is of (its index in the list given). */
  variant: number;
  shape: Shape;
  /** Planks taken, by id. */
  used: Map<number, number>;
}

/**
 * The fill (pure): of the variants whose shapes are one shape with planks of two or more kinds in its planks cells (all
 * of one kind in each variant, as the data has them), that shape with its planks cells filled by `carried` (planks by
 * id), the kinds with the fewest first; null when no such shape, or fewer planks carried than its cells, or one kind
 * fills them all (the variant itself then does).
 */
export function mixedPlanksFill(variants: readonly Shape[], isPlanks: (id: number) => boolean, carried: ReadonlyMap<number, number>): MixedFill | null {
  const groups = new Map<string, { first: number; kinds: Set<number> }>();
  variants.forEach((shape, i) => {
    const kinds = new Set<number>();
    for (const row of shape) for (const id of row) if (id !== -1 && isPlanks(id)) kinds.add(id);
    if (kinds.size !== 1) return;
    const key = JSON.stringify(shape.map((row) => row.map((id) => (id !== -1 && isPlanks(id) ? "P" : id))));
    const g = groups.get(key) ?? { first: i, kinds: new Set<number>() };
    for (const k of kinds) g.kinds.add(k);
    groups.set(key, g);
  });
  const total = [...carried.entries()].filter(([id, n]) => isPlanks(id) && n > 0);
  for (const g of groups.values()) {
    if (g.kinds.size < 2) continue;
    const base = variants[g.first];
    const cells = base.reduce((n, row) => n + row.filter((id) => id !== -1 && isPlanks(id)).length, 0);
    const kinds = total.filter(([id]) => g.kinds.has(id)).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    if (kinds.reduce((n, [, c]) => n + c, 0) < cells || kinds.some(([, c]) => c >= cells)) continue;
    const left = kinds.map(([id, c]) => ({ id, c }));
    const used = new Map<number, number>();
    const shape = base.map((row) =>
      row.map((id) => {
        if (id === -1 || !isPlanks(id)) return id;
        const kind = left.find((k) => k.c > 0)!;
        kind.c -= 1;
        used.set(kind.id, (used.get(kind.id) ?? 0) + 1);
        return kind.id;
      })
    );
    return { variant: g.first, shape, used };
  }
  return null;
}

/**
 * The mixed recipe for `itemId` from what the bot carries, or null (mixedPlanksFill's rule; MIXED_PLANKS=off: null). With
 * `table` false only one the inventory's grid takes. Its other ingredients must be carried too (the delta's).
 */
export function mixedPlanksRecipe(bot: Bot, itemId: number, table: boolean): Recipe | null {
  if (!mixedPlanksOn()) return null;
  const all = (bot.recipesAll(itemId, null, true) as Recipe[]).filter((r) => Array.isArray(r.inShape) && (table || !r.requiresTable));
  if (all.length < 2) return null;
  const names = bot.registry.items;
  const isPlanks = (id: number): boolean => /_planks$/.test(names[id]?.name ?? "");
  const carried = new Map<number, number>();
  for (const it of bot.inventory.items()) carried.set(it.type, (carried.get(it.type) ?? 0) + it.count);
  const fill = mixedPlanksFill(
    all.map((r) => r.inShape!.map((row) => row.map((c) => c.id))),
    isPlanks,
    carried
  );
  if (!fill) return null;
  const base = all[fill.variant];
  const delta = base.delta.filter((d) => !isPlanks(d.id));
  for (const d of delta) if (d.count < 0 && (carried.get(d.id) ?? 0) < -d.count) return null;
  const proto = (cell: object): object => Object.getPrototypeOf(cell) as object;
  const inShape = base.inShape!.map((row, y) => row.map((cell, x) => (cell.id === fill.shape[y][x] ? cell : Object.assign(Object.create(proto(cell)), cell, { id: fill.shape[y][x] }))));
  const deltaItem = base.delta[0];
  const usedDelta = [...fill.used.entries()].map(([id, n]) => Object.assign(Object.create(proto(deltaItem)), deltaItem, { id, metadata: null, count: -n }));
  return Object.assign(Object.create(Object.getPrototypeOf(base) as object) as Recipe, base, { inShape, delta: [...usedDelta, ...delta] });
}
