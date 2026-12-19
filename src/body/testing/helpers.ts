import assert from "node:assert/strict";
import type { Vec3Like } from "../../core/worldState";
import { inventoryCount } from "../items";
import { blockAt } from "../observe";
import type { Arena } from "./arena";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Polls until the check passes; server-side changes take a few ticks to reach the client. */
export async function eventually(check: () => boolean, what: string, timeoutMs = 4000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() >= deadline) assert.fail(`timed out waiting for: ${what}`);
    await sleep(50);
  }
}

/** Server-side helpers bound to one arena. Commands run in the overworld, where the arena hangs. */
export function arenaHelpers(arena: () => Arena) {
  const run = (command: string): Promise<string> => arena().cmd(`execute in minecraft:overworld run ${command}`);
  return {
    run,
    /** Hands the bot items and waits until the client has them. */
    async give(item: string, count = 1): Promise<void> {
      const had = inventoryCount(arena().bot, item);
      await arena().cmd(`give {bot} minecraft:${item} ${count}`);
      await eventually(() => inventoryCount(arena().bot, item) === had + count, `${count} ${item} in inventory`);
    },
    /** Sets a block (with a state, e.g. "end_portal_frame[facing=south]") and waits until the client sees it. */
    async setBlock(pos: Vec3Like, block: string): Promise<void> {
      await run(`setblock ${pos.x} ${pos.y} ${pos.z} minecraft:${block}`);
      await eventually(() => blockAt(arena().bot, pos)?.name === block.replace(/\[.*$/, ""), `${block} at ${pos.x},${pos.y},${pos.z}`);
    },
    async fill(lo: Vec3Like, hi: Vec3Like, block: string): Promise<void> {
      await run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:${block}`);
    },
    nameAt: (pos: Vec3Like): string | undefined => blockAt(arena().bot, pos)?.name,
    /** Puts iron armour on the bot through the server. */
    async wearIron(): Promise<void> {
      for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
        await arena().cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
      }
    }
  };
}
