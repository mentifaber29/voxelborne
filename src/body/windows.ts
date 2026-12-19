// 6t: a window (a screen: a crafting table, a furnace, a chest) the client still thinks open after the
// server has none. z1j's s6b run (fc68548): a cobblestone set against the crafting table the bot had put
// down by a lava lake opened the table's screen (a click on a table opens it, a player sneaks to place
// against one); the bot died in the lava with it open. The server's screens go with the dead player, but
// mineflayer keeps `bot.currentWindow` across a respawn, and every click after it went to that window's
// id: the server ignored them and the 2x2 craft waited for a result that never came. Every
// craft("spruce_planks") of the next 9 minutes timed out ("did not finish within 17 s"), and the arming
// reflex's four tries with it, the 6 spruce logs carried (respawnCraft.itest.ts: a death with a table's
// screen open, the craft after the respawn: 16.6 s, then the timeout).
import type { Bot } from "mineflayer";
import { matchesName } from "../core/conditions";

/** Blocks that react to a right-click, so a block can only be placed against them while sneaking. */
const OPENS_ON_CLICK = [
  "crafting_table", "furnace", "blast_furnace", "smoker", "chest", "trapped_chest", "ender_chest", "barrel", "*shulker_box",
  "hopper", "dropper", "dispenser", "crafter", "brewing_stand", "enchanting_table", "anvil", "*_anvil", "grindstone",
  "stonecutter", "loom", "cartography_table", "smithing_table", "beacon", "lever", "*_button", "*_door", "*_trapdoor",
  "*_fence_gate", "*_bed", "note_block", "repeater", "comparator", "bell", "lectern"
];

export function opensOnClick(blockName: string): boolean {
  return OPENS_ON_CLICK.some((pattern) => matchesName(pattern, blockName));
}

type WindowBot = Pick<Bot, "currentWindow" | "emit"> & { _client?: { write(name: string, data: unknown): void } };

/**
 * The window the client keeps open forgotten, as mineflayer does at a login: its slots not copied into
 * the inventory (a stale window's copy of the inventory is the one from before), `windowClose` told.
 * Returns whether there was one.
 */
export function forgetWindow(bot: WindowBot): boolean {
  const window = bot.currentWindow;
  if (!window) return false;
  bot.currentWindow = null;
  try {
    bot.emit("windowClose", window);
  } catch {
    // a listener's trouble is not the caller's
  }
  return true;
}

const installed = new WeakSet<object>();

/** At a death: a window left open is forgotten (the server's screens die with the player). */
export function forgetWindowsAtDeath(bot: Bot): void {
  if (installed.has(bot)) return;
  installed.add(bot);
  bot.on("death", () => void forgetWindow(bot));
}

/**
 * Before a craft in the inventory's own grid: a screen still open is closed first, as a player closes
 * a screen (Esc) before crafting in the inventory. With one open, mineflayer clicks into that window,
 * not the inventory's grid. The close goes to the server (a screen it still has open would take the
 * clicks meant for the inventory), the window is forgotten without copying its slots, and the caller
 * has the server send the inventory again (crafting.ts syncInventory). Returns what was closed, or null.
 */
export function closeOpenWindow(bot: WindowBot): string | null {
  const window = bot.currentWindow;
  if (!window) return null;
  const what = String(window.type ?? "a window");
  try {
    bot._client?.write("close_window", { windowId: window.id });
  } catch {
    // the connection's trouble shows in the craft itself
  }
  forgetWindow(bot);
  return what;
}

/**
 * 9t2 (docs/phases/9t2.md): 8g's rule (storage.ts: an open given up on, by a cut or its 8 s, before the server answered
 * leaves the window it opens after: closed at once when it comes) for a furnace's open too. deltaFire11c (11n2's open
 * point 4): a program's wait smelting the raw iron carried (cook.ts, 6l and 7p) put a furnace down beside the bot set
 * into the fire, out_of_fire's cut gave up the open, and the furnace's window came 0.3 s later and stayed open. Every
 * click after it went into that window: escape_lava's pearl ("could not equip ender_pearl to hand; it holds nothing")
 * in the lava, and the next case's shield ("invalid operation"). `furnace` off (LATE_WINDOW_FURNACE=off): the line,
 * the late window kept.
 */
export const lateWindowKnobs = {
  furnace: (process.env.LATE_WINDOW_FURNACE ?? "on").trim().toLowerCase() !== "off"
};

/**
 * 8g's close for an open that may be given up on: the returned `giveUp` marks it given up (guarded's cancel, or the
 * caller's catch), and a window that comes after that is closed at once. A window that comes first is the caller's.
 */
export function closeWhenGivenUp(opening: Promise<{ close(): void }>): () => void {
  let gaveUp = false;
  opening.then(
    (window) => {
      if (gaveUp) window.close();
    },
    () => undefined
  );
  return () => {
    gaveUp = true;
  };
}
