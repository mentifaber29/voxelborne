// 7v, the owner's word (2026-11-22): when the bot is not in the Nether it makes itself an iron helmet as
// part of its gear by default and wears it; only in the Nether it swaps it for the golden helmet; in the overworld and
// in the End an iron helmet is normal. The rule is earlyGear.ts headStep (the quiet moments between programs follow
// it); the iron budget makes the iron helmet last, also with a golden one carried (ironBudget.ts). Here what does not
// wait for a quiet moment:
// - wearGold: the golden helmet carried put on on the way into the Nether (mc.enterPortal, before it walks in): a
//   golden helmet carried is put on there (11s: no golden helmet is part of the gate, netherKit.ts; one carried goes on);
// - watchHead, beside the reflexes each tick (reflexes.ts): standing in a nether portal in the overworld with the full
//   set (a walk into one, not only mc.enterPortal: a portal takes a player after 4 s), the golden helmet carried goes
//   on; after a change of world, once out of the arrival portal, the head by the world at once (HEAD_SETTLE_MS after
//   the change at the soonest, for HEAD_AFTER_CHANGE_MS from the step out of the portal: the ground of a new arrival
//   may take a while to load). The watch runs in the tick before the quiet moments, and so goes first when a trip's
//   program ends as the bot steps out (the second server run: with 1 s to settle the quiet moment came first).
// Each is one quick inventory action of a player (an equip), under the body's hand lock, never while the hand is held.
import type { Bot } from "mineflayer";
import { normalizeDimension } from "../core/worldState";
import type { ActionContext } from "./context";
import { headStep, type GearView } from "./earlyGear";
import { equipUnlocked } from "./items";

/**
 * After a change of world the head is looked at from this long (the server has the player in the new world; the
 * client keeps its inventory through a respawn packet, mineflayer's inventory.js) ... A trip's program ends some
 * 0.5 s or more after the change (portal.ts: the ground loaded, 500 ms, the step out): under that.
 */
export const HEAD_SETTLE_MS = 300;
/** ... for this long once out of the arrival portal (later the quiet moments keep it). */
export const HEAD_AFTER_CHANGE_MS = 20000;
/** A swap that failed is tried again after this long. */
const HEAD_AGAIN_MS = 5000;

/** A nether portal at the feet or at the head. */
export function inNetherPortal(bot: Bot): boolean {
  const feet = bot.entity?.position.floored();
  if (!feet) return false;
  return bot.blockAt(feet)?.name === "nether_portal" || bot.blockAt(feet.offset(0, 1, 0))?.name === "nether_portal";
}

/** The bot's own view for the head's rule: the armour worn, the 36 slots' counts (not worn), the world, a portal. */
export function headViewOf(bot: Bot): Pick<GearView, "worn" | "carried" | "dimension" | "inPortal"> {
  const slots = bot.inventory.slots;
  const carried: Record<string, number> = {};
  for (let i = bot.inventory.inventoryStart; i < bot.inventory.inventoryEnd; i++) {
    const item = slots[i];
    if (item) carried[item.name] = (carried[item.name] ?? 0) + item.count;
  }
  const at = (i: number): string | null => slots[i]?.name ?? null;
  return { worn: { head: at(5), torso: at(6), legs: at(7), feet: at(8) }, carried, dimension: normalizeDimension(bot.game?.dimension), inPortal: inNetherPortal(bot) };
}

/** The head by the world now (headStep on the bot's own view, read under the hand lock): what went on, or null when it is right. */
export async function wearHead(ctx: ActionContext): Promise<string | null> {
  return ctx.hand.run(async () => {
    const step = headStep(headViewOf(ctx.bot));
    if (!step) return null;
    await equipUnlocked(ctx, step.item, "head");
    return `the ${step.item} put on${step.over ? ` over the ${step.over} (carried)` : ""}`;
  });
}

/** The golden helmet put on if one is carried and not worn (the way into the Nether); whether it is worn after. */
export async function wearGold(ctx: ActionContext): Promise<boolean> {
  const { bot } = ctx;
  if (bot.inventory.slots[5]?.name === "golden_helmet") return true;
  if (!bot.inventory.items().some((i) => i.name === "golden_helmet")) return false;
  await ctx.hand.run(() => equipUnlocked(ctx, "golden_helmet", "head"));
  return bot.inventory.slots[5]?.name === "golden_helmet";
}

interface HeadBook {
  dimension: string;
  /** When the world last changed (0: not since the watch began). */
  changedAt: number;
  /** When the bot was first seen out of every portal since (0: not yet). */
  outAt: number;
  pending: boolean;
  againAt: number;
}
const books = new WeakMap<Bot, HeadBook>();

export interface HeadWatchHost {
  /** A context for the equip (the body's hand lock with it). */
  context: () => ActionContext;
  hand: { locked: boolean };
  /** In a portal, the way is into the Nether with the full set (no arrival portal; no reflex steps the bot out). */
  towardNether: boolean;
  report?: (text: string) => void;
}

/**
 * 7v: beside the reflexes each tick: in a nether portal in the overworld on the way in, the golden helmet carried put
 * on; after a change of world, out of the arrival portal, the head by the world (headStep). Starts the equip and
 * returns at once (one at a time); says what went on, and a failure, by `report`. Whether an equip was started.
 */
export function watchHead(bot: Bot, host: HeadWatchHost, now = Date.now()): boolean {
  if (!bot.entity || !bot.inventory) return false;
  const dimension = normalizeDimension(bot.game?.dimension);
  let book = books.get(bot);
  if (!book) books.set(bot, (book = { dimension, changedAt: 0, outAt: 0, pending: false, againAt: 0 }));
  if (dimension !== book.dimension) {
    book.dimension = dimension;
    book.changedAt = now;
    book.outAt = 0;
  }
  const inPortal = inNetherPortal(bot);
  if (inPortal) book.outAt = 0;
  else if (book.changedAt > 0 && book.outAt === 0 && now - book.changedAt >= HEAD_SETTLE_MS) book.outAt = now;
  if (book.pending || host.hand.locked || now < book.againAt) return false;
  const why =
    dimension === "overworld" && inPortal && host.towardNether
      ? "in a nether portal on the way into the Nether"
      : book.outAt > 0 && now - book.outAt <= HEAD_AFTER_CHANGE_MS
        ? `arrived in ${dimension === "the_nether" ? "the Nether" : dimension === "the_end" ? "the End" : `the ${dimension}`}`
        : null;
  if (!why) return false;
  const step = headStep(headViewOf(bot));
  if (!step) return false;
  const b = book;
  b.pending = true;
  void wearHead(host.context()).then(
    (done) => {
      if (done) host.report?.(`${why}: ${done}`);
    },
    (error: unknown) => {
      b.againAt = Date.now() + HEAD_AGAIN_MS;
      host.report?.(`${why}: the ${step.item} did not go on (${error instanceof Error ? error.message.slice(0, 120) : String(error)})`);
    }
  ).finally(() => {
    b.pending = false;
  });
  return true;
}
