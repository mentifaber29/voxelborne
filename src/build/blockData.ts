/**
 * What a build needs to know about the blocks and items of one Minecraft version, from
 * minecraft-data (mineflayer's, loaded as the body's tests load it). Offline: no bot, no server.
 */
export interface BlockData {
  readonly version: string;
  readonly dataVersion: number;
  isBlock(name: string): boolean;
  isItem(name: string): boolean;
  /** A block a new one can be placed against: a full face to click (the body's rule: bounding box "block"). */
  isSolid(name: string): boolean;
  /**
   * The block's name in this version: itself, the current name of one renamed since (a draft
   * from the 1.20.1 pipeline says "grass", 1.21.11 calls it "short_grass"), or null when this
   * version has no such block. A rename is the same block under a new name, never a substitute.
   */
  current(name: string): { name: string; renamedFrom?: string } | null;
  /** The block's properties and their values ("facing": north, south, ...); empty for none, null for no such block. */
  states(name: string): Record<string, string[]> | null;
  /**
   * The block's default state, what a schematic's bare name means (a Sponge palette entry without
   * properties, as WorldEdit pastes it and a viewer draws it): spruce_stairs is
   * facing=north,half=bottom,shape=straight,waterlogged=false. Null for an unknown block.
   */
  defaults?(name: string): Record<string, string> | null;
}

/** The version the agent plays (src/eval/config.ts: MC_VERSION 1.21.11). */
export const AGENT_VERSION = "1.21.11";

/** Blocks renamed since the flattening (1.13), old name to new; the build pipeline drafts with 1.20.1's names. */
const RENAMED: Record<string, string> = {
  grass_path: "dirt_path", // 1.17
  grass: "short_grass", // 1.20.3
  chain: "iron_chain" // 1.21.9
};

interface McData {
  version: { minecraftVersion: string; dataVersion: number };
  blocksByName: Record<string, { boundingBox: string; defaultState?: number; minStateId?: number; states?: Array<{ name: string; type: string; values?: string[]; num_values?: number }> } | undefined>;
  itemsByName: Record<string, unknown>;
}

const cache = new Map<string, BlockData>();

export function blockDataFor(version: string = AGENT_VERSION): BlockData {
  const known = cache.get(version);
  if (known) return known;
  const mc = (require("minecraft-data") as (v: string) => McData | undefined)(version);
  if (!mc) throw new Error(`minecraft-data has no data for Minecraft ${version}`);
  const isBlock = (name: string): boolean => !name.includes(":") && mc.blocksByName[name] !== undefined;
  const data: BlockData = {
    version: mc.version.minecraftVersion,
    dataVersion: mc.version.dataVersion,
    isBlock,
    isItem: (name) => !name.includes(":") && Object.prototype.hasOwnProperty.call(mc.itemsByName, name),
    isSolid: (name) => mc.blocksByName[name]?.boundingBox === "block" && name !== "water" && name !== "lava",
    current: (name) => {
      if (isBlock(name)) return { name };
      const renamed = RENAMED[name];
      return renamed && isBlock(renamed) ? { name: renamed, renamedFrom: name } : null;
    },
    states: (name) => {
      const block = isBlock(name) ? mc.blocksByName[name] : undefined;
      if (!block) return null;
      return Object.fromEntries((block.states ?? []).map((s) => [s.name, s.values ?? (s.type === "bool" ? ["true", "false"] : [])]));
    },
    defaults: (name) => {
      const block = isBlock(name) ? mc.blocksByName[name] : undefined;
      if (!block) return null;
      const states = block.states ?? [];
      if (states.length === 0 || block.defaultState === undefined || block.minStateId === undefined) return {};
      // A state id counts through the properties as digits, the last one fastest (booleans true first).
      let rest = block.defaultState - block.minStateId;
      const out: Record<string, string> = {};
      for (const s of [...states].reverse()) {
        const values = s.values ?? (s.type === "bool" ? ["true", "false"] : Array.from({ length: s.num_values ?? 0 }, (_, i) => String(i)));
        if (values.length === 0) return null;
        out[s.name] = values[rest % values.length]!;
        rest = Math.floor(rest / values.length);
      }
      return out;
    }
  };
  cache.set(version, data);
  return data;
}
