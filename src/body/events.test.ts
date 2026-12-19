import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { EventLog } from "./events";

const open: EventEmitter[] = [];
// The log samples the inventory on a timer until the bot ends.
afterEach(() => {
  for (const bot of open.splice(0)) bot.emit("end", "test over");
});

/** Just enough of a bot for the event log: position, dimension, health and an inventory. */
function fakeBot() {
  const bot = Object.assign(new EventEmitter(), {
    health: 20,
    game: { dimension: "overworld" },
    entity: { position: { x: 10.2, y: 64, z: -3.7 } },
    inventory: { slots: [] as Array<{ name: string; count: number } | null> }
  });
  open.push(bot);
  const log = new EventLog(bot as unknown as Bot);
  /** What mineflayer does when the server sends a respawn packet and then the health. */
  const newWorld = (dimension: string, arrival: { x: number; y: number; z: number }): void => {
    bot.game.dimension = dimension;
    bot.emit("respawn");
    bot.entity.position = arrival;
    bot.emit("spawn");
  };
  return { bot, log, newWorld };
}

test("a trip through a portal is a dimension event with both ends, not a respawn", () => {
  const { log, newWorld } = fakeBot();
  newWorld("the_nether", { x: 1.5, y: 70, z: -0.5 });
  const [event] = log.since(0);
  assert.equal(log.since(0).length, 1);
  assert.equal(event.type, "dimension");
  if (event.type !== "dimension") return;
  assert.deepEqual(
    { from: event.from, to: event.to, fromPosition: event.fromPosition, position: event.position },
    { from: "overworld", to: "the_nether", fromPosition: { x: 10.2, y: 64, z: -3.7 }, position: { x: 1.5, y: 70, z: -0.5 } }
  );

  newWorld("overworld", { x: 10, y: 64, z: -3 });
  const back = log.since(1)[0];
  assert.equal(back.type, "dimension");
  if (back.type === "dimension") assert.deepEqual([back.from, back.to], ["the_nether", "overworld"]);
});

test("a death in the Nether is followed by a respawn in the overworld, and no dimension event", () => {
  const { bot, log, newWorld } = fakeBot();
  newWorld("the_nether", { x: 1, y: 70, z: 1 });
  const cursor = log.cursor();
  bot.health = 0;
  bot.emit("death");
  bot.health = 20;
  newWorld("overworld", { x: 0, y: 65, z: 0 });
  const events = log.since(cursor);
  assert.deepEqual(
    events.map((e) => e.type),
    ["death", "respawn"]
  );
  const [death, respawn] = events;
  assert.ok(death.type === "death" && death.dimension === "the_nether");
  assert.ok(respawn.type === "respawn" && respawn.dimension === "overworld");

  // The next trip is a trip again.
  newWorld("the_nether", { x: 2, y: 70, z: 2 });
  assert.equal(log.since(cursor + 2)[0]?.type, "dimension");
});

test("a respawn in the same dimension stays a respawn", () => {
  const { bot, log, newWorld } = fakeBot();
  bot.emit("death");
  newWorld("overworld", { x: 0, y: 65, z: 0 });
  assert.deepEqual(
    log.since(0).map((e) => e.type),
    ["death", "respawn"]
  );
});

test("what arrives a moment before a death is in what it carried: a pickup is noted at once, not at the next sample (4m)", () => {
  const { bot, log } = fakeBot();
  // An inventory that tells of its slot changes, as mineflayer's window does.
  const inventory = Object.assign(new EventEmitter(), { slots: [] as Array<{ name: string; count: number } | null> });
  bot.inventory = inventory;
  const log2 = new EventLog(bot as unknown as Bot);
  inventory.slots[36] = { name: "cobblestone", count: 4 };
  inventory.emit("updateSlot", 36, null, inventory.slots[36]);
  // 5e's d2: the second raw iron arrives and the bot dies before the 1 s sample.
  inventory.slots[37] = { name: "raw_iron", count: 1 };
  inventory.emit("updateSlot", 37, null, inventory.slots[37]);
  const before = { name: "raw_iron", count: 1 };
  inventory.slots[37] = { name: "raw_iron", count: 2 };
  inventory.emit("updateSlot", 37, before, inventory.slots[37]);
  // A death empties the slots one by one before the health says it died: those losses are not noted.
  inventory.slots[36] = null;
  inventory.emit("updateSlot", 36, { name: "cobblestone", count: 4 }, null);
  const cursor = log2.cursor();
  bot.health = 0;
  bot.emit("death");
  const death = log2.since(cursor).find((e) => e.type === "death");
  assert.ok(death && death.type === "death");
  assert.deepEqual(death.carried, { cobblestone: 4, raw_iron: 2 });
  void log;
});
