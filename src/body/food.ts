import type { Bot } from "mineflayer";
import { countInventory } from "../core/worldState";
import { guarded, throwIfAborted, waitFor, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { equipUnlocked, inventoryCount } from "./items";
import { requireItem } from "./knowledge";

/** Edible, but with side effects (poison, hunger, teleport) that make them a bad automatic choice. */
export const RISKY_FOODS = new Set(["rotten_flesh", "spider_eye", "pufferfish", "poisonous_potato", "suspicious_stew", "chicken", "chorus_fruit"]);

/** 8x: the soups and stews: they do not stack (a slot each), a bowl comes back from each. */
export const STEWS: readonly string[] = ["mushroom_stew", "rabbit_stew", "beetroot_soup"];
/** 8x: the free slots kept when stews are made (the owner: they take room; 8j keeps 2 while collecting). */
export const STEW_FREE_SLOTS = 3;

/** 8x: the stew to eat first, carried, or undefined (the blaze cage eats them before its reserve of meat). */
export function stewFirst(bot: Bot): string | undefined {
  return STEWS.find((name) => inventoryCount(bot, name) > 0);
}

export function isFood(bot: Bot, itemName: string): boolean {
  return Boolean(bot.registry.foodsByName[itemName]);
}

/**
 * The carried food to eat next: the one that restores the most without overshooting much.
 * Risky foods are only chosen when `allowRisky` is set and nothing else is there.
 * 8i: `prefer` "saturation" (poisoned: a full bar's saturation heals 1 every half second, faster than Poison I takes):
 * the one that gives the most saturation (minecraft-data's saturationRatio: a cooked porkchop's 12.8 before a cooked
 * chicken's 7.2), whatever it overshoots.
 */
export function chooseFood(bot: Bot, allowRisky = false, prefer: "fill" | "saturation" = "fill"): string | null {
  const missing = 20 - bot.food;
  const foods = Object.keys(countInventory(bot.inventory.slots))
    .filter((name) => isFood(bot, name))
    .map((name) => {
      const f = bot.registry.foodsByName[name] as { foodPoints: number; saturationRatio?: number };
      return { name, points: f.foodPoints, saturation: f.saturationRatio ?? 0, risky: RISKY_FOODS.has(name) };
    })
    .filter((f) => allowRisky || !f.risky);
  if (foods.length === 0) return null;
  const waste = (points: number): number => Math.max(0, points - missing);
  if (prefer === "saturation") foods.sort((a, b) => Number(a.risky) - Number(b.risky) || b.saturation - a.saturation || b.points - a.points);
  else foods.sort((a, b) => Number(a.risky) - Number(b.risky) || waste(a.points) - waste(b.points) || b.points - a.points);
  return foods[0].name;
}

/**
 * 7l: the risky foods that cost only hunger (rotten flesh: the hunger effect 4 in 5 times, 30 s; raw chicken: 3 in 10),
 * not a poison, a stew's chance or the chorus fruit's teleport. Hurt with the bar under 18 and nothing safe carried, one
 * of them brings the bar back to where the body heals (z1s-s1: health 8 for 90 s at food 16 to 17 with 7 rotten flesh).
 */
export const LAST_RESORT_FOODS: readonly string[] = ["rotten_flesh", "chicken"];

/** 7l: the last-resort food carried (LAST_RESORT_FOODS, in that order), or null. */
export function lastResortFood(bot: Bot): string | null {
  const carried = countInventory(bot.inventory.slots);
  return LAST_RESORT_FOODS.find((name) => (carried[name] ?? 0) > 0) ?? null;
}

export interface EatResult {
  ate: string;
  /** Hunger bar after eating, 0..20. */
  food: number;
}

/**
 * 14d2: the server's meal at most this long from the use's start (32 ticks, 1.6 s, at full speed; this leaves it half the
 * speed and the way there and back). The hand is held until the meal is eaten or this is up.
 */
export const MEAL_MS = 4000;

/** 14d2: the hand held until the server's meal is eaten (MEAL_HELD=off: let go when bot.consume() resolves, the line's). */
export const mealHeldOn = (): boolean => (process.env.MEAL_HELD ?? "on").trim().toLowerCase() !== "off";

/**
 * 27c (docs/phases/27c.md; the owner's question after z27c, 2026-12-12: why the body's meals fail so often, whether a busy PC is
 * the cause; "a meal should never fail"): 39 of z27c's 104 body's meals ended with nothing eaten, and the reflexes' meal routine
 * swallowed why. With `trace` its meal_end says it (`why`): a cut's reason (the reflexes' abort of the meal: a mob in reach, a
 * mob's hit, a reaction that took over), else the error the meal ended with. The trace only; no word to the model changes.
 * MEALWHY27C=off: the line (meal_end with `ate` alone).
 */
export const mealWhyKnobs = { trace: (process.env.MEALWHY27C ?? "on").trim().toLowerCase() !== "off" };

/** 27c (pure): why a meal ended with nothing eaten: `cut` the abort's reason when the meal was cut (else null), `error` what it threw. */
export function mealEndWhy(cut: unknown, error: unknown): string {
  const text = (v: unknown): string => (v instanceof Error ? v.message : String(v));
  return (cut !== null && cut !== undefined ? `cut: ${text(cut)}` : text(error)).slice(0, 160);
}

/** Eats one item. Without a name it picks the most fitting safe food the bot carries. */
export async function eat(ctx: ActionContext, itemName?: unknown): Promise<EatResult> {
  const { bot } = ctx;
  let name: string;
  if (itemName === undefined || itemName === null) {
    const chosen = chooseFood(bot);
    if (!chosen) {
      throw new ActionError("missing_item", "no safe food in the inventory", { item: "food" });
    }
    name = chosen;
  } else {
    name = requireItem(bot.registry, itemName).name;
    if (!isFood(bot, name)) {
      throw new ActionError("invalid_argument", `${name} is not food`);
    }
  }
  if (bot.food >= 20) {
    throw new ActionError("failed", "not hungry: the hunger bar is full (20/20)", { food: bot.food });
  }

  const foodBefore = bot.food;
  const carriedBefore = inventoryCount(bot, name);
  const eaten = (): boolean => bot.food > foodBefore && inventoryCount(bot, name) < carriedBefore;
  await ctx.hand.run(async () => {
    // 6a: a meal cut while it waited for the hand (a mob's hit) swaps nothing into it.
    throwIfAborted(ctx);
    await equipUnlocked(ctx, name);
    // A shield held up (the guard beside a reaction or a program, 5l) first lowered: one hand in use
    // at a time, and with it up the meal did not happen (a bot sat walled in at health 2.5, food 17).
    if (bot.usingHeldItem) {
      bot.deactivateItem();
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const started = Date.now();
    try {
      await guarded(ctx, bot.consume(), { timeoutMs: 6000, cancel: () => bot.deactivateItem(), what: `eating ${name}` });
    } catch (error) {
      if (error instanceof ActionError) throw error;
      throw new ActionError("failed", `eating ${name} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    // 14d2 (docs/phases/14d2.md; 14d's portal meal, z11l-s5, z11u-s1, z13c-s3: "ate ..., but the hunger bar did not rise"
    // 1.6 s after the call): mineflayer's consume() resolves at the first slot update after the use began, not at the
    // server's "use done" (its heldItemChanged listener never keeps the item it compares with, and every slot update
    // emits heldItemChanged): at 14d's portal the server sent back the slot of the worn pickaxe the equip's swap put in
    // the bag, 180 ms into the use. The 1.5 s after it then ended before the server's 32 ticks (z11l-s5: the bar up 49 ms
    // after the error; the eat reflex: 70 such meals in 48 runs). The hand is held until the meal is eaten, MEAL_MS from
    // the use's start at most: no other use of the hand ends it meanwhile (z11u-s1, z13c-s3: the reflex's meal took the
    // hand let go and swapped the item, and the use ended).
    if (mealHeldOn() && !eaten()) {
      try {
        await waitFor(ctx, eaten, Math.max(1500, started + MEAL_MS - Date.now()), 50);
      } catch (error) {
        // Cut (a reflex's abort): the use let go, as the consume's own cut does.
        try {
          bot.deactivateItem();
        } catch {
          // best effort
        }
        throw error;
      }
    }
    // 9m (z9g-s6): the wait for the hand ends with the meal's abort (the low-health flight's rest waited 14 s for a hand
    // its holder never let go, the bot standing under a zombie's blows).
  }, { signal: ctx.signal, what: `eating ${name}` });
  // Hunger and inventory are updated a moment after consume() resolves (14d2: waited for in the hand already).
  if (!mealHeldOn()) await waitFor(ctx, eaten, 1500, 50);
  if (bot.food <= foodBefore) {
    throw new ActionError("failed", `ate ${name}, but the hunger bar did not rise (still ${bot.food}/20)`);
  }
  return { ate: name, food: bot.food };
}
