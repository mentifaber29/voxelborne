// smelt1 (docs/phases/smelt1.md), the owner's word of 2026-12-13: mc.smelt takes what smelting gives as its item too, not only
// what goes in. In stone1's evals both runs that smelted first called mc.smelt("iron_ingot", 3) and were refused ("need 3
// iron_ingot to smelt, have 0"): a model call and 36 or 66 s each; in older traces 22 of 49 runs that smelted iron or gold made
// such a call at least once (36 of them against 107 right ones), with the prompt's clause that said raw_iron goes in.
// The rule, pure: an item that is a smelting input and is carried is smelted as itself (as before: stone carried is stone to
// smelt into smooth_stone). Otherwise, an item that a furnace makes (SMELT_FROM) is read as the output: the input smelted is the
// first of its inputs carried in the count asked, else the one carried most, else its first (whose missing_item then names it).
// The inputs are ordered raw first, then the ore, then the deepslate ore (raw_iron before iron_ore for iron_ingot).
// SMELT_FROM is the game's smelting recipes of 1.21.11 (its item tags expanded: charcoal of the
// logs that burn, glass of the sands, leaf_litter of the leaves), but for the nuggets a furnace makes of iron, gold and copper
// gear: an output's name never melts a tool or a piece of armour. Knob smeltFromKnobs.on (SMELT1=off: the line, the item is
// what goes in).

/** smelt1: the item a program names is read as what smelting gives, when it is no input carried. */
export const smeltFromKnobs = {
  on: (process.env.SMELT1 ?? "on").trim().toLowerCase() !== "off"
};

/** smelt1: what a furnace makes, and of what (1.21.11's smelting recipes, gear to nuggets left out), the preferred input first. */
export const SMELT_FROM: Readonly<Record<string, readonly string[]>> = {
  baked_potato: ["potato"],
  black_glazed_terracotta: ["black_terracotta"],
  blue_glazed_terracotta: ["blue_terracotta"],
  brick: ["clay_ball"],
  brown_glazed_terracotta: ["brown_terracotta"],
  charcoal: ["dark_oak_log", "dark_oak_wood", "stripped_dark_oak_log", "stripped_dark_oak_wood", "pale_oak_log", "pale_oak_wood", "stripped_pale_oak_log", "stripped_pale_oak_wood", "oak_log", "oak_wood", "stripped_oak_log", "stripped_oak_wood", "acacia_log", "acacia_wood", "stripped_acacia_log", "stripped_acacia_wood", "birch_log", "birch_wood", "stripped_birch_log", "stripped_birch_wood", "jungle_log", "jungle_wood", "stripped_jungle_log", "stripped_jungle_wood", "spruce_log", "spruce_wood", "stripped_spruce_log", "stripped_spruce_wood", "mangrove_log", "mangrove_wood", "stripped_mangrove_log", "stripped_mangrove_wood", "cherry_log", "cherry_wood", "stripped_cherry_log", "stripped_cherry_wood"],
  coal: ["coal_ore", "deepslate_coal_ore"],
  cooked_beef: ["beef"],
  cooked_chicken: ["chicken"],
  cooked_cod: ["cod"],
  cooked_mutton: ["mutton"],
  cooked_porkchop: ["porkchop"],
  cooked_rabbit: ["rabbit"],
  cooked_salmon: ["salmon"],
  copper_ingot: ["raw_copper", "copper_ore", "deepslate_copper_ore"],
  cracked_deepslate_bricks: ["deepslate_bricks"],
  cracked_deepslate_tiles: ["deepslate_tiles"],
  cracked_nether_bricks: ["nether_bricks"],
  cracked_polished_blackstone_bricks: ["polished_blackstone_bricks"],
  cracked_stone_bricks: ["stone_bricks"],
  cyan_glazed_terracotta: ["cyan_terracotta"],
  deepslate: ["cobbled_deepslate"],
  diamond: ["diamond_ore", "deepslate_diamond_ore"],
  dried_kelp: ["kelp"],
  emerald: ["emerald_ore", "deepslate_emerald_ore"],
  glass: ["sand", "red_sand"],
  gold_ingot: ["raw_gold", "gold_ore", "deepslate_gold_ore", "nether_gold_ore"],
  gray_glazed_terracotta: ["gray_terracotta"],
  green_dye: ["cactus"],
  green_glazed_terracotta: ["green_terracotta"],
  iron_ingot: ["raw_iron", "iron_ore", "deepslate_iron_ore"],
  lapis_lazuli: ["lapis_ore", "deepslate_lapis_ore"],
  leaf_litter: ["jungle_leaves", "oak_leaves", "spruce_leaves", "pale_oak_leaves", "dark_oak_leaves", "acacia_leaves", "birch_leaves", "azalea_leaves", "flowering_azalea_leaves", "mangrove_leaves", "cherry_leaves"],
  light_blue_glazed_terracotta: ["light_blue_terracotta"],
  light_gray_glazed_terracotta: ["light_gray_terracotta"],
  lime_dye: ["sea_pickle"],
  lime_glazed_terracotta: ["lime_terracotta"],
  magenta_glazed_terracotta: ["magenta_terracotta"],
  nether_brick: ["netherrack"],
  netherite_scrap: ["ancient_debris"],
  orange_glazed_terracotta: ["orange_terracotta"],
  pink_glazed_terracotta: ["pink_terracotta"],
  popped_chorus_fruit: ["chorus_fruit"],
  purple_glazed_terracotta: ["purple_terracotta"],
  quartz: ["nether_quartz_ore"],
  red_glazed_terracotta: ["red_terracotta"],
  redstone: ["redstone_ore", "deepslate_redstone_ore"],
  resin_brick: ["resin_clump"],
  smooth_basalt: ["basalt"],
  smooth_quartz: ["quartz_block"],
  smooth_red_sandstone: ["red_sandstone"],
  smooth_sandstone: ["sandstone"],
  smooth_stone: ["stone"],
  sponge: ["wet_sponge"],
  stone: ["cobblestone"],
  terracotta: ["clay"],
  white_glazed_terracotta: ["white_terracotta"],
  yellow_glazed_terracotta: ["yellow_terracotta"]
};

/** smelt1: every item a furnace smelts (of SMELT_FROM). */
export const SMELT_INPUTS: ReadonlySet<string> = new Set(Object.values(SMELT_FROM).flat());

export interface SmeltPick {
  /** The item to put in the furnace. */
  input: string;
  /** Set when the item named was read as the output: what it is smelted from, for the result and for a refusal. */
  read: string | null;
}

/** smelt1: the inputs of an output, said: three named, the rest counted. Pure. */
export function inputsWords(output: string): string {
  const from = SMELT_FROM[output] ?? [];
  if (from.length <= 3) return from.length <= 1 ? (from[0] ?? "") : `${from.slice(0, -1).join(", ")} or ${from[from.length - 1]}`;
  return `${from.slice(0, 3).join(", ")} or one of ${from.length - 3} more`;
}

/**
 * smelt1: what to put in the furnace for a smelt of `count` of `asked` with `have` carried (pure). The item itself when it is
 * an input carried, no output of a furnace, or the knob is off; else the output's input (see the top).
 */
export function smeltInputFor(asked: string, have: Readonly<Record<string, number>>, count: number, on = smeltFromKnobs.on): SmeltPick {
  const from = SMELT_FROM[asked];
  if (!on || !from || (SMELT_INPUTS.has(asked) && (have[asked] ?? 0) > 0)) return { input: asked, read: null };
  const carried = from.filter((name) => (have[name] ?? 0) > 0);
  const enough = carried.find((name) => (have[name] ?? 0) >= count);
  const input = enough ?? [...carried].sort((a, b) => (have[b] ?? 0) - (have[a] ?? 0))[0] ?? from[0];
  return { input, read: `${asked} is what smelting gives; it is smelted from ${inputsWords(asked)}` };
}
