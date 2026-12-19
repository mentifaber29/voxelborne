import type { WorldState } from "../core/worldState";
import type { MemoryStore } from "./memory/store";

/**
 * The world as plan conditions see it: the body's snapshot, plus what the bot saw in chests the
 * last time it had them open (from memory; a chest's contents are not visible otherwise).
 */
export function withChests(state: WorldState, memory: MemoryStore, now: Date): WorldState {
  return {
    ...state,
    containerSeen: (pos) => {
      const seen = memory.containerAt(pos, state.dimension);
      return seen ? { block: seen.block, items: seen.items, secondsAgo: Math.max(0, (now.getTime() - Date.parse(seen.time)) / 1000) } : null;
    }
  };
}
