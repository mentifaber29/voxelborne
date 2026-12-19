import type { RoadStyle } from "./types";

/* One row per editable field: the name the form knows it by, the name the API
   knows it by, and whether it is a number. Written once so the form, the
   presets and the save all agree about what a road style is made of. */
export const ROAD_STYLE_FIELDS = [
  { key: "surface", api: "surface", label: "surface", number: false },
  { key: "edge", api: "edge", label: "kerb (none)", number: false },
  { key: "slab", api: "slab", label: "slab", number: false },
  { key: "stairs", api: "stairs", label: "stairs", number: false },
  { key: "width", api: "width", label: "width", number: true },
  { key: "lamp", api: "lamp", label: "lamp (none)", number: false },
  { key: "lampSpacing", api: "lamp_spacing", label: "lamp spacing", number: true },
] as const;

export type RoadStyleFieldKey = (typeof ROAD_STYLE_FIELDS)[number]["key"];

/* The materials half of a preset. Width and lamps are separate decisions and a
   preset that reset them would undo a choice nobody asked it to touch. */
export const ROAD_PRESETS: Record<string, Record<string, string>> = {
  auto: { surface: "auto", edge: "", slab: "auto", stairs: "auto" },
  gravel: {
    surface: "minecraft:gravel",
    edge: "minecraft:cobblestone",
    slab: "minecraft:cobblestone_slab",
    stairs: "minecraft:cobblestone_stairs",
  },
  path: {
    surface: "minecraft:dirt_path",
    edge: "",
    slab: "minecraft:cobblestone_slab",
    stairs: "minecraft:cobblestone_stairs",
  },
  stone: {
    surface: "minecraft:stone_bricks",
    edge: "minecraft:cobblestone",
    slab: "minecraft:stone_brick_slab",
    stairs: "minecraft:stone_brick_stairs",
  },
  wood: {
    surface: "minecraft:oak_planks",
    edge: "minecraft:stripped_oak_log",
    slab: "minecraft:oak_slab",
    stairs: "minecraft:oak_stairs",
  },
};

export function matchingPreset(style: RoadStyle): string {
  for (const [name, preset] of Object.entries(ROAD_PRESETS)) {
    if (
      Object.entries(preset).every(
        ([key, value]) => ((style as unknown as Record<string, unknown>)[key] ?? "") === value,
      )
    ) {
      return name;
    }
  }
  return "custom";
}
