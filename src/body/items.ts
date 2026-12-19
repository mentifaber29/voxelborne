import type { Bot } from "mineflayer";
import type { Item } from "prismarine-item";
import { countInventory, normalizeDimension } from "../core/worldState";
import { waitFor, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { requireItem } from "./knowledge";

export type EquipSlot = "hand" | "off-hand" | "head" | "torso" | "legs" | "feet";

const EQUIP_SLOTS: EquipSlot[] = ["hand", "off-hand", "head", "torso", "legs", "feet"];
/** Inventory window slot for each destination other than the hand. */
const SLOT_INDEX: Record<Exclude<EquipSlot, "hand">, number> = { head: 5, torso: 6, legs: 7, feet: 8, "off-hand": 45 };

export function inventoryCount(bot: Bot, itemName: string): number {
  return countInventory(bot.inventory.slots)[itemName] ?? 0;
}

/** First stack of that item anywhere the bot carries it (inventory, hotbar, armor, off-hand). */
export function findCarried(bot: Bot, itemName: string): Item | null {
  for (let i = 5; i < bot.inventory.slots.length; i++) {
    const item = bot.inventory.slots[i];
    if (item && item.name === itemName) return item;
  }
  return null;
}

function equippedAt(bot: Bot, slot: EquipSlot): string | null {
  return slot === "hand" ? bot.heldItem?.name ?? null : bot.inventory.slots[SLOT_INDEX[slot]]?.name ?? null;
}

/** Puts an item into the hand without taking the hand lock. For use inside actions that already hold it. */
export async function equipUnlocked(ctx: ActionContext, itemName: string, slot: EquipSlot = "hand"): Promise<void> {
  const { bot } = ctx;
  if (equippedAt(bot, slot) === itemName) return;
  const item = findCarried(bot, itemName);
  if (!item) {
    throw new ActionError("missing_item", `no ${itemName} in the inventory`, { item: itemName });
  }
  await bot.equip(item, slot);
  const ok = await waitFor(ctx, () => equippedAt(bot, slot) === itemName, 2000, 50);
  if (!ok) {
    throw new ActionError("failed", `could not equip ${itemName} to ${slot}; it holds ${equippedAt(bot, slot) ?? "nothing"}`);
  }
}

export interface EquipResult {
  equipped: string;
  slot: EquipSlot;
}

/** Holds an item in the hand, or wears it (slot "head", "torso", "legs", "feet", "off-hand"). */
export async function equip(ctx: ActionContext, itemName: unknown, slot: EquipSlot = "hand"): Promise<EquipResult> {
  const item = requireItem(ctx.bot.registry, itemName);
  if (!EQUIP_SLOTS.includes(slot)) {
    throw new ActionError("invalid_argument", `equip slot must be one of ${EQUIP_SLOTS.join(", ")}, got ${JSON.stringify(slot)}`);
  }
  await ctx.hand.run(() => equipUnlocked(ctx, item.name, slot));
  return { equipped: item.name, slot };
}

type ArmorSlot = "head" | "torso" | "legs" | "feet";
const ARMOR_SLOTS: ArmorSlot[] = ["head", "torso", "legs", "feet"];
const ARMOR_SUFFIX: Record<ArmorSlot, string> = { head: "_helmet", torso: "_chestplate", legs: "_leggings", feet: "_boots" };
/** Better first; the protection each material gives. */
const ARMOR_TIERS = ["netherite", "diamond", "iron", "turtle", "chainmail", "golden", "leather"];
/** Where a gold piece costs the least protection: a golden helmet is as good as an iron one. */
const GOLD_SLOT_ORDER: ArmorSlot[] = ["head", "feet", "legs", "torso"];

function armorTier(name: string): number {
  const i = ARMOR_TIERS.findIndex((tier) => name.startsWith(`${tier}_`));
  return i < 0 ? ARMOR_TIERS.length : i;
}

export interface WearArmorResult {
  /** What each slot holds afterwards. */
  worn: Record<ArmorSlot, string | null>;
  /** The pieces put on by this call. */
  changed: string[];
}

/**
 * Puts on the best armour carried for every slot. With `gold`, one slot gets a golden piece
 * if one is carried (piglins leave a player alone who wears any gold), the helmet first.
 * 7v: in the Nether the head takes the golden helmet carried by itself (outside it iron goes before gold).
 */
export async function wearArmor(ctx: ActionContext, options: { gold?: boolean } = {}): Promise<WearArmorResult> {
  const { bot } = ctx;
  const carried = (slot: ArmorSlot): string[] =>
    [...new Set(bot.inventory.slots.filter((s, i): s is Item => Boolean(s) && i >= 5 && s!.name.endsWith(ARMOR_SUFFIX[slot])).map((s) => s.name))].sort((a, b) => armorTier(a) - armorTier(b));
  const choice: Partial<Record<ArmorSlot, string>> = {};
  for (const slot of ARMOR_SLOTS) {
    const best = carried(slot)[0];
    if (best) choice[slot] = best;
  }
  if (normalizeDimension(bot.game?.dimension) === "the_nether" && carried("head").includes("golden_helmet")) choice.head = "golden_helmet";
  if (options.gold && !ARMOR_SLOTS.some((slot) => choice[slot]?.startsWith("golden_"))) {
    const slot = GOLD_SLOT_ORDER.find((s) => carried(s).some((name) => name.startsWith("golden_")));
    if (!slot) throw new ActionError("missing_item", "no golden armour piece carried (golden_helmet, golden_boots, ...)");
    choice[slot] = `golden${ARMOR_SUFFIX[slot]}`;
  }
  const changed: string[] = [];
  await ctx.hand.run(async () => {
    for (const slot of ARMOR_SLOTS) {
      const name = choice[slot];
      if (!name || equippedAt(bot, slot) === name) continue;
      await equipUnlocked(ctx, name, slot);
      changed.push(name);
    }
  });
  const worn = Object.fromEntries(ARMOR_SLOTS.map((slot) => [slot, equippedAt(bot, slot)])) as Record<ArmorSlot, string | null>;
  return { worn, changed };
}

/** True when the bot wears at least one golden armour piece. */
export function wearsGold(bot: Bot): boolean {
  return ARMOR_SLOTS.some((slot) => equippedAt(bot, slot)?.startsWith("golden_"));
}

/** What changed in the inventory between two counts; only positive differences. */
export function gained(before: Record<string, number>, after: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [name, count] of Object.entries(after)) {
    const diff = count - (before[name] ?? 0);
    if (diff > 0) out[name] = diff;
  }
  return out;
}
