import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { matchesName } from "./conditions";

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

/**
 * Plain snapshot of what can be checked about the bot and the world around it.
 * Conditions are evaluated against this, never against the bot directly, so they
 * stay testable without a server.
 */
export interface WorldState {
  position: Vec3Like;
  /** "overworld" | "the_nether" | "the_end" (no namespace). */
  dimension: string;
  health: number;
  food: number;
  /** Item name -> total count across inventory, hotbar, armor and off-hand. */
  inventory: Record<string, number>;
  /** Block name at a position, or null when that chunk is not loaded. */
  blockAt(pos: Vec3Like): string | null;
  /** The nearest loaded block whose name matches the pattern ("*" wildcard) within maxDistance, or null. */
  nearestBlock?(pattern: string, maxDistance: number): { name: string; position: Vec3Like; distance: number } | null;
  /**
   * What the bot saw in the chest or barrel at `pos` the last time it looked into it, or null if
   * it never did. Comes from memory, not from the world: a chest's contents are not visible.
   */
  containerSeen?(pos: Vec3Like): { block: string; items: Record<string, number>; secondsAgo: number } | null;
  /** mount1: the name of what the bot sits in or on ("oak_boat", "minecart", "horse"), null on its feet. */
  riding?: string | null;
  /** Facts only the server knows, read by the eval harness over RCON. Absent in the bot's own view. */
  game?: GameFacts;
}

/** What the harness reads from the server for a scenario's success, not from what the bot sees. */
export interface GameFacts {
  /** End crystals left on the main island; null while the island is not loaded (no player near it). */
  endCrystals?: number | null;
  /** The bot's advancements by id, e.g. "minecraft:end/kill_dragon": true once it has it. */
  advancements?: Record<string, boolean>;
  /** Items in a container by `chestKey(pos, item)`; null while it cannot be read (not loaded, no container). */
  chestItems?: Record<string, number | null>;
  /** Cells at the light level asked for, by `litKey(cells, min)`; null while it cannot be read. */
  lit?: Record<string, { lit: number; total: number } | null>;
  /** The harness's scripted second player, as it sees itself: where, what it carries, what it read from the bot. */
  player?: {
    name: string;
    position: Vec3Like | null;
    inventory: Record<string, number>;
    /** Every line it read from the bot, with the script step it was at and where it saw the bot then. */
    heard: Array<{ text: string; step: number; botAt: Vec3Like | null; from?: string }>;
    step: number;
    scriptDone: boolean;
  };
  /**
   * 11u: what the harness kept of the run itself (conditions visited, traced): the dimensions the bot has
   * been in and the trace's records by type, a resumed run's earlier part counted.
   */
  run?: { visited: string[]; traced: Record<string, number> };
}

// Player inventory window: 0 = crafting output, 1-4 = crafting grid, 5-8 = armor,
// 9-35 = main, 36-44 = hotbar, 45 = off-hand. The crafting slots are skipped because
// slot 0 shows a preview of an item that has not been crafted yet.
const FIRST_OWNED_SLOT = 5;

export function countInventory(slots: ReadonlyArray<{ name: string; count: number } | null | undefined>): Record<string, number> {
  const counts: Record<string, number> = {};
  for (let i = FIRST_OWNED_SLOT; i < slots.length; i++) {
    const item = slots[i];
    if (!item) continue;
    counts[item.name] = (counts[item.name] ?? 0) + item.count;
  }
  return counts;
}

export function normalizeDimension(raw: unknown): string {
  return String(raw ?? "unknown").replace(/^minecraft:/, "");
}

/** How far a condition may look for a block: findBlock scans every loaded section in the sphere. */
export const MAX_BLOCK_SEARCH = 64;

export function snapshotFromBot(bot: Bot): WorldState {
  const p = bot.entity.position;
  return {
    position: { x: p.x, y: p.y, z: p.z },
    dimension: normalizeDimension(bot.game?.dimension),
    health: bot.health,
    food: bot.food,
    inventory: countInventory(bot.inventory.slots),
    riding: (bot as unknown as { vehicle?: { name?: string } | null }).vehicle?.name ?? null,
    blockAt: (pos) => bot.blockAt(new Vec3(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z)))?.name ?? null,
    nearestBlock: (pattern, maxDistance) => {
      const ids = bot.registry.blocksArray.filter((b) => matchesName(pattern, b.name)).map((b) => b.id);
      if (ids.length === 0) return null;
      const found = bot.findBlock({ matching: ids, maxDistance: Math.min(Math.max(1, maxDistance), MAX_BLOCK_SEARCH) });
      if (!found) return null;
      const distance = bot.entity.position.distanceTo(found.position.offset(0.5, 0.5, 0.5));
      if (distance > maxDistance) return null;
      return { name: found.name, position: { x: found.position.x, y: found.position.y, z: found.position.z }, distance: Math.round(distance * 10) / 10 };
    }
  };
}
