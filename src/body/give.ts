import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { countInventory } from "../core/worldState";
import { sleep, throwIfAborted, waitFor, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { goTo } from "./nav";
import { onlineName } from "./talk";

/**
 * Handing items over as a player does: walk up to the other player, look at them and drop the
 * items from the bot's own inventory toward them (the Q key), so they fly over and are picked up.
 * There is no command and no trade window: what the other player gets is what was thrown.
 */

/** Close enough that a thrown stack lands at the other player's feet: a throw carries about 2 to 3 blocks. */
const HAND_OVER_RANGE = 2.5;
/** Thrown items can be picked up by anyone 2 s after the throw: the bot keeps this far from where they fell meanwhile. */
const STEP_BACK = 2;
/** How far away the other player may be seen; farther off the bot does not know where they are. */
const SEE_RANGE = 64;

/** Players the bot may give to, per bot; unset means anyone. The agent sets its owners here. */
const recipients = new WeakMap<Bot, string[]>();

/** Lets `give` hand items only to these players (names, case aside), or to anyone with null. */
export function setGiveRecipients(bot: Bot, names: readonly string[] | null): void {
  if (names === null) recipients.delete(bot);
  else recipients.set(bot, names.map((n) => n.toLowerCase()));
}

/** The slots of what is worn and of the off hand: carried, and outside the inventory's own slots. */
const WORN_SLOTS = [5, 6, 7, 8, 45];

function wornStack(bot: Bot, item: string): { type: number; count: number; slot: number } | undefined {
  for (const slot of WORN_SLOTS) {
    const stack = bot.inventory.slots[slot];
    if (stack && stack.name === item) return stack;
  }
  return undefined;
}

export interface GiveResult {
  /** What left the bot's inventory. */
  given: Record<string, number>;
  to: string;
  /** How far the other player stood when the items were thrown. */
  distance: number;
  /** Stacks of the item still lying within 4 blocks of them 2.5 s after the throw: not picked up (yet). */
  notPickedUp?: Array<{ item: string; count: number; distance: number }>;
}

/** Walks to an online player within sight and drops `count` of an item toward them (all of it when count is "all"). */
export async function give(ctx: ActionContext, player: unknown, item: unknown, count: unknown = 1): Promise<GiveResult> {
  throwIfAborted(ctx);
  const { bot } = ctx;
  if (typeof player !== "string" || !/^\w{1,16}$/.test(player)) throw new ActionError("invalid_argument", `a player name has 1 to 16 letters, digits or _, got ${JSON.stringify(player)}`);
  if (typeof item !== "string" || !item) throw new ActionError("invalid_argument", `item must be an item name, got ${JSON.stringify(item)}`);
  const name = onlineName(bot, player);
  if (!name) throw new ActionError("not_found", `${player} is not online`);
  if (name === bot.username) throw new ActionError("invalid_argument", "the bot cannot give to itself");
  const allowed = recipients.get(bot);
  if (allowed && !allowed.includes(name.toLowerCase())) {
    throw new ActionError("invalid_argument", `${name} is not one of the players this agent gives to (its owners: ${allowed.join(", ") || "none"})`);
  }
  const carried = countInventory(bot.inventory.slots)[item] ?? 0;
  if (carried === 0) throw new ActionError("missing_item", `no ${item} in the inventory`, { item });
  const wanted = count === "all" ? carried : count;
  if (typeof wanted !== "number" || !Number.isInteger(wanted) || wanted < 1) throw new ActionError("invalid_argument", `count must be a whole number of 1 or more, or "all", got ${JSON.stringify(count)}`);
  if (wanted > carried) throw new ActionError("missing_item", `only ${carried} ${item} in the inventory, ${wanted} asked for`, { item, have: carried });

  const target = (): Vec3 | null => {
    const entity = bot.players[name]?.entity;
    if (!entity || bot.entity.position.distanceTo(entity.position) > SEE_RANGE) return null;
    return entity.position;
  };
  // Up to them, again if they moved on meanwhile.
  for (let walks = 0; walks < 4; walks++) {
    const where = target();
    if (!where) throw new ActionError("not_found", `${name} is not within ${SEE_RANGE} blocks, or not in view`);
    if (bot.entity.position.distanceTo(where) <= HAND_OVER_RANGE) break;
    await goTo(ctx, { x: where.x, y: where.y, z: where.z }, { range: HAND_OVER_RANGE, timeoutMs: 60000 });
  }
  const now = target();
  if (!now) throw new ActionError("not_found", `${name} went out of view`);
  const distance = Math.round(bot.entity.position.distanceTo(now) * 10) / 10;
  if (distance > HAND_OVER_RANGE + 1.5) throw new ActionError("unreachable", `${name} is ${distance} blocks away; a throw does not carry that far`, { distance });

  const before = countInventory(bot.inventory.slots)[item] ?? 0;
  await ctx.hand.run(async () => {
    // Eyes on the other player's knees: a throw aimed at the chest carries past them (from 1.8
    // blocks the stack landed 3 blocks beyond the player and lay there), one aimed at the feet falls
    // short, beside the bot, which then took it back itself once the pickup delay was over.
    await bot.lookAt(new Vec3(now.x, now.y + 0.5, now.z), true);
    // The server throws along the look it last heard of: the turn goes out with the next tick, the
    // throw at once. Without the wait the stack went the old way now and then (4k: on server 3 two of
    // four throws in the give test landed 1.6 to 2 short of the other player, beside the bot).
    await bot.waitForTicks(2);
    let left = wanted;
    // A throw drops at most one stack; several stacks are thrown one after another.
    for (let throws = 0; left > 0 && throws < 40; throws++) {
      throwIfAborted(ctx);
      // gear1 (the owner's game of 2026-12-08): a piece the bot wears or holds in the off hand counted as carried and was
      // never thrown: the throw looked only where the inventory's own slots are ("the iron_helmet did not leave the
      // inventory"). What is carried loose goes first; then the worn piece, clicked out of its slot and dropped, as a
      // player takes it off over the edge of the window.
      const stack = bot.inventory.items().find((i) => i.name === item) ?? wornStack(bot, item);
      if (!stack) break;
      const n = Math.min(left, stack.count);
      if (WORN_SLOTS.includes(stack.slot)) await bot.transfer({ window: bot.inventory, itemType: stack.type, metadata: null, count: n, sourceStart: stack.slot, sourceEnd: stack.slot + 1, destStart: -999 } as never);
      else await bot.toss(stack.type, null, n);
      left -= n;
    }
  });
  const thrownAt = Date.now();
  await waitFor(ctx, () => (countInventory(bot.inventory.slots)[item] ?? 0) <= before - wanted, 2000, 50);
  const after = countInventory(bot.inventory.slots)[item] ?? 0;
  const thrown = before - after;
  if (thrown <= 0) throw new ActionError("failed", `the ${item} did not leave the inventory`, { item });
  // A step back, away from the other player, so that they, not the bot, pick the items up.
  const p = bot.entity.position;
  const away = new Vec3(p.x - now.x, 0, p.z - now.z);
  const length = Math.hypot(away.x, away.z) || 1;
  await goTo(ctx, { x: p.x + (away.x / length) * STEP_BACK, y: p.y, z: p.z + (away.z / length) * STEP_BACK }, { range: 0.8, timeoutMs: 3000 }).catch(() => undefined);
  // What still lies near the other player once the pickup delay is over was not picked up.
  await sleep(ctx, Math.max(0, 3000 - (Date.now() - thrownAt)));
  const lying = Object.values(bot.entities)
    .filter((e) => e.name === "item" && e.position.distanceTo(now) <= 4)
    .map((e) => {
      const stack = (e.getDroppedItem?.() ?? null) as { name: string; count: number } | null;
      return { item: stack?.name ?? "unknown", count: stack?.count ?? 0, distance: Math.round(e.position.distanceTo(now) * 10) / 10 };
    })
    .filter((l) => l.item === item);
  return { given: { [item]: thrown }, to: name, distance, ...(lying.length > 0 ? { notPickedUp: lying } : {}) };
}
