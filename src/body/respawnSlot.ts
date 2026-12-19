// Round 18f (docs/phases/18f.md), the owner's word of 2026-12-03 on 17e2's open point 3 ("after a death, server and mineflayer
// client should be the same again in the hotbar selection"): after a death the server and the client hold the same hotbar slot.
// 17e2 found the gap (docs/phases/17e2.md, part 1): 17e's pillar was refused on the ledge because its test's setup had killed the
// bot, and after the respawn the server held hotbar slot 0 while mineflayer kept the slot it had (5). mineflayer sends a held slot
// only when its own changes (setQuickBarSlot), so the test's setQuickBarSlot(5) sent nothing: the server placed slot 0's crafting
// table as the pillar's first block and the next click opened it. In a run the same follows every death (a block, a meal, a blow
// with slot 0's item) until the client happens to select a slot other than the one it believes it holds.
// The game's own way (as 1.21's client and server behave): at a death's respawn the server makes a new player, its
// inventory's selected slot 0 (with keepInventory the old player's), and sends no held slot; the game's client
// makes a new local player too, its selected slot 0 (the respawn copies no slot), and its next tick sends
// the slot because it differs from the one it sent last. Both hold slot 0 then.
// mineflayer keeps its player over a respawn, and with it the slot. So here, after a death only (a change of world keeps the
// player, and the server sends the held slot itself), at the spawn that follows it: the client's slot set to 0 as the game's
// client has it, sent when the client had another (setQuickBarSlot's own rule, as the game's client sends a changed slot). Every
// later equip of an item in another hotbar slot sends its slot again, as before the death. The rest of a death's recovery
// (body.ts settleAfterDeath, deathWatch.ts, deaths.ts) is unchanged.
// A knob: respawnSlotKnobs.on (RESPAWN_SLOT=off: the line, mineflayer's slot kept over the respawn).
import type { Bot } from "mineflayer";

export const respawnSlotKnobs = {
  /** 18f: the hotbar's selection set to the new player's (slot 0) at the spawn after a death, and sent. */
  on: (process.env.RESPAWN_SLOT ?? "on").trim().toLowerCase() !== "off"
};

/** 18f: the hotbar slot a new player holds after a death's respawn, in the game's server and its client alike. */
export const RESPAWN_HOTBAR_SLOT = 0;

/** What the client is to select at the spawn after a death: the new player's slot, or null (the knob off). */
export function slotAfterDeath(on = respawnSlotKnobs.on): number | null {
  return on ? RESPAWN_HOTBAR_SLOT : null;
}

type SlotBot = Pick<Bot, "on" | "quickBarSlot" | "setQuickBarSlot">;

const installed = new WeakSet<object>();

/**
 * 18f: after a death, at the spawn that follows it, the client's hotbar selection is the new player's (slot 0), told to the
 * server when the client had another, as the game's client does. A spawn with no death before it (the login, a change of world)
 * changes nothing.
 */
export function alignSlotAfterDeath(bot: SlotBot): void {
  if (installed.has(bot)) return;
  installed.add(bot);
  let dead = false;
  bot.on("death", () => {
    dead = true;
  });
  bot.on("spawn", () => {
    if (!dead) return;
    dead = false;
    const slot = slotAfterDeath();
    if (slot === null || typeof bot.setQuickBarSlot !== "function") return;
    try {
      bot.setQuickBarSlot(slot);
    } catch {
      // a connection gone at the spawn: the next login sends the slot anew
    }
  });
}
