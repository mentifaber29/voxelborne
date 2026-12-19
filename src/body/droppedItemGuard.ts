// A dropped item's entity can be seen before its item metadata has arrived. n6gold-1 (2026-11-27, line a209a98) died
// this way: the reflexes' tick read nearby entities (observe.ts describeEntity), prismarine-entity's getDroppedItem passed
// the missing metadata to prismarine-item's Item.fromNotch, which threw ("reading 'present'"), and the uncaught TypeError
// in a timer ended the whole process 4 minutes into the run. The library's getDroppedItem is guarded once on the entity
// class: an item whose metadata has not come yet reads as no item (null), as the library already returns for an entity
// that is no dropped item. Every caller in the body already treats null as "nothing to name".
import type { Bot } from "mineflayer";

type DroppedItemOwner = { getDroppedItem?: (...args: unknown[]) => unknown };

const guarded = new WeakSet<object>();

/** Wraps `getDroppedItem` on the prototype of `entity` (once per prototype) so a throw reads as no item. */
export function guardEntityPrototype(entity: object | null | undefined): void {
  if (!entity) return;
  const proto = Object.getPrototypeOf(entity) as DroppedItemOwner | null;
  if (!proto || guarded.has(proto) || typeof proto.getDroppedItem !== "function") return;
  const original = proto.getDroppedItem;
  proto.getDroppedItem = function (this: unknown, ...args: unknown[]): unknown {
    try {
      return original.apply(this, args);
    } catch {
      return null;
    }
  };
  guarded.add(proto);
}

/** Guards every entity class the bot meets: those already known, and each newly spawned one's. */
export function guardDroppedItems(bot: Bot): void {
  guardEntityPrototype(bot.entity);
  for (const entity of Object.values(bot.entities ?? {})) guardEntityPrototype(entity);
  bot.on("entitySpawn", (entity) => guardEntityPrototype(entity));
}
