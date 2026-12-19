import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { guardDroppedItems, guardEntityPrototype } from "./droppedItemGuard";

class FakeEntity {
  metadata: unknown[] = [];
  constructor(readonly name: string) {}
  getDroppedItem(): { name: string; count: number } | null {
    if (this.name !== "item") return null;
    const networkItem = this.metadata[8] as { present?: boolean; name?: string } | undefined;
    // As prismarine-item's Item.fromNotch: it reads `present` of what it is given.
    if ((networkItem as { present: boolean }).present === false) return null;
    return { name: networkItem!.name ?? "x", count: 1 };
  }
}

test("n6gold-1: an item entity with no metadata yet reads as no item instead of throwing", () => {
  const raw = new (class extends FakeEntity {})("item");
  assert.throws(() => raw.getDroppedItem());
  guardEntityPrototype(raw);
  assert.equal(raw.getDroppedItem(), null);
  raw.metadata[8] = { present: true, name: "gold_nugget" };
  assert.deepEqual(raw.getDroppedItem(), { name: "gold_nugget", count: 1 });
});

test("the guard wraps a prototype once, and spawned entities' classes too", () => {
  class Spawned extends FakeEntity {}
  const bot = Object.assign(new EventEmitter(), { entity: null, entities: {} }) as never;
  guardDroppedItems(bot);
  const e = new Spawned("item");
  (bot as unknown as EventEmitter).emit("entitySpawn", e);
  const once = Spawned.prototype.getDroppedItem;
  guardEntityPrototype(e);
  assert.equal(Spawned.prototype.getDroppedItem, once);
  assert.equal(e.getDroppedItem(), null);
  assert.equal(new Spawned("zombie").getDroppedItem(), null);
});
