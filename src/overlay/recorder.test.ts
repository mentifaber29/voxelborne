// The overlay's trace records (ov1) from a bot's events: the HUD once at the start, then a record
// per change and burst, the held slot, the vitals, programs, mc calls held together, reflexes.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { IconSource, ZipReader } from "./icons";
import { CALL_END_HOLD_MS, HOTBAR_MIN_MS, itemOf, recordOverlay } from "./recorder";
import { reduceRecords, type OverlayRecord } from "./state";

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function fakeBot() {
  const inventory = Object.assign(new EventEmitter(), { slots: new Array<unknown>(46).fill(null) });
  const bot = Object.assign(new EventEmitter(), { inventory, quickBarSlot: 0, health: 20, food: 20, time: { age: 1234, timeOfDay: 600 }, game: { dimension: "overworld" } });
  const records: Array<{ type: string; data: Record<string, unknown> }> = [];
  const setSlot = (slot: number, item: unknown): void => {
    inventory.slots[slot] = item;
    inventory.emit("updateSlot", slot, null, item);
  };
  return { bot, inventory, records, setSlot, write: (type: string, data: Record<string, unknown>) => void records.push({ type, data }) };
}

test("itemOf: name, count and the durability left; nothing for air", () => {
  assert.deepEqual(itemOf({ name: "iron_pickaxe", count: 1, maxDurability: 250, durabilityUsed: 50 }), { name: "iron_pickaxe", count: 1, dur: 0.8 });
  assert.deepEqual(itemOf({ name: "dirt", count: 12 }), { name: "dirt", count: 12 });
  assert.equal(itemOf({ name: "air", count: 0 }), null);
  assert.equal(itemOf(null), null);
});

test("the HUD at the start with the clock, then one record per burst, the hotbar at most every HOTBAR_MIN_MS", async () => {
  const f = fakeBot();
  f.inventory.slots[36] = { name: "stone_sword", count: 1 };
  f.inventory.slots[45] = { name: "shield", count: 1 };
  const stop = recordOverlay(f.bot as unknown as Bot, f.write, { t0EpochMs: 5 });
  assert.equal(f.records[0].type, "overlay_start");
  const start = f.records[0].data;
  assert.deepEqual((start.hotbar as unknown[])[0], { name: "stone_sword", count: 1 });
  assert.deepEqual(start.offhand, { name: "shield", count: 1 });
  assert.deepEqual({ ...(start.clock as object), epochMs: 0 }, { epochMs: 0, t0EpochMs: 5, gameAge: 1234, timeOfDay: 600 });

  // A window's whole contents: nine slot updates, one hotbar record; the main inventory none.
  for (let i = 0; i < 9; i++) f.setSlot(36 + i, { name: "cobblestone", count: i + 1 });
  f.setSlot(20, { name: "dirt", count: 3 });
  f.setSlot(5, { name: "golden_helmet", count: 1 });
  await wait(HOTBAR_MIN_MS + 50);
  assert.deepEqual(f.records.slice(1).map((x) => x.type).sort(), ["equipment", "hotbar"]);
  assert.equal(((f.records.find((x) => x.type === "hotbar")?.data.slots as Array<{ count: number }>)[8]).count, 9);
  // The same contents again: nothing new.
  f.setSlot(36, { name: "cobblestone", count: 1 });
  await wait(HOTBAR_MIN_MS + 50);
  assert.equal(f.records.filter((x) => x.type === "hotbar").length, 1);

  // The held slot, on its own record and only on a change (heldItemChanged comes on every slot update).
  f.bot.quickBarSlot = 4;
  f.bot.emit("heldItemChanged");
  f.bot.emit("heldItemChanged");
  assert.deepEqual(f.records.filter((x) => x.type === "held").map((x) => x.data.slot), [4]);

  // Health rounded to halves and food, on a change only.
  f.bot.health = 17.3;
  f.bot.emit("health");
  f.bot.emit("health");
  assert.deepEqual(f.records.filter((x) => x.type === "vitals").map((x) => x.data), [{ health: 17.5, food: 20 }]);
  stop();
  f.setSlot(37, { name: "torch", count: 1 });
  await wait(HOTBAR_MIN_MS + 50);
  assert.equal(f.records.filter((x) => x.type === "hotbar").length, 1, "nothing after the stop");
});

test("programs with a label, mc calls held together across a loop, reflexes and meals passed on", async () => {
  const f = fakeBot();
  recordOverlay(f.bot as unknown as Bot, f.write);
  f.bot.emit("program_start", "// dig down to iron\nfor (;;) await mc.dig(1,2,3);");
  for (let i = 0; i < 3; i++) {
    f.bot.emit("mc_call", { name: "dig", phase: "start" });
    f.bot.emit("mc_call", { name: "dig", phase: "end" });
  }
  await wait(CALL_END_HOLD_MS + 50);
  f.bot.emit("program_end", { status: "ok", ms: 900 });
  f.bot.emit("reaction_start", { name: "flee", why: "x", limitMs: 1000 });
  f.bot.emit("reaction_end", { name: "flee", outcome: "done" });
  f.bot.emit("meal_start", { food: 10 });
  f.bot.emit("meal_end", { ate: "bread" });
  const types = f.records.slice(1).map((x) => `${x.type}${x.data.phase ? `:${String(x.data.phase)}` : ""}`);
  assert.deepEqual(types, ["program_start", "mc_call:start", "mc_call:end", "program_end", "reaction_start", "reaction_end", "meal_start", "meal_end"]);
  assert.deepEqual(f.records[1].data, { label: "dig down to iron", calls: ["dig"], chars: 49 });
  // What the records come to, read back by the reducer.
  const s = reduceRecords(f.records.map((x, i): OverlayRecord => ({ t: i, type: x.type, ...x.data })));
  assert.deepEqual([s.program, s.calls, s.reflexes], [null, [], []]);
});

/** A zip of stored and deflated entries, as a jar is. */
function zipOf(files: Record<string, Buffer>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const deflate = name.endsWith(".json");
    const data = deflate ? zlib.deflateRawSync(content) : content;
    const nameBuf = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(content.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(deflate ? 8 : 0, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(content.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, data);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

test("icons from a jar: an item's layer0, a block's side through its parent, none for an entity-drawn item", () => {
  const png = (tag: string): Buffer => Buffer.from(`PNG-${tag}`);
  const json = (v: unknown): Buffer => Buffer.from(JSON.stringify(v));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-overlay-icons-"));
  const jar = path.join(dir, "client.jar");
  fs.writeFileSync(
    jar,
    zipOf({
      "assets/minecraft/items/stone_sword.json": json({ model: { type: "minecraft:model", model: "minecraft:item/stone_sword" } }),
      "assets/minecraft/models/item/stone_sword.json": json({ parent: "minecraft:item/handheld", textures: { layer0: "minecraft:item/stone_sword" } }),
      "assets/minecraft/models/item/handheld.json": json({ parent: "builtin/generated" }),
      "assets/minecraft/textures/item/stone_sword.png": png("sword"),
      "assets/minecraft/items/oak_stairs.json": json({ model: { type: "minecraft:model", model: "minecraft:block/oak_stairs" } }),
      "assets/minecraft/models/block/oak_stairs.json": json({ parent: "minecraft:block/stairs", textures: { side: "minecraft:block/oak_planks", particle: "minecraft:block/oak_planks" } }),
      "assets/minecraft/models/block/stairs.json": json({ textures: { particle: "#side" } }),
      "assets/minecraft/textures/block/oak_planks.png": png("planks"),
      "assets/minecraft/items/shield.json": json({ model: { type: "minecraft:special", base: "minecraft:item/shield", model: { type: "minecraft:shield" } } }),
      "assets/minecraft/models/item/shield.json": json({ textures: { particle: "block/oak_planks" } })
    })
  );
  assert.equal(new ZipReader(jar).read("assets/minecraft/textures/block/oak_planks.png")?.toString(), "PNG-planks");
  const icons = IconSource.open(jar);
  assert.ok(icons);
  assert.equal(icons.icon("stone_sword")?.toString(), "PNG-sword");
  assert.equal(icons.icon("oak_stairs")?.toString(), "PNG-planks");
  assert.equal(icons.icon("shield"), null);
  assert.equal(icons.icon("../secret"), null);
  assert.equal(icons.texture("block/oak_planks")?.toString(), "PNG-planks");
  assert.equal(IconSource.open(path.join(dir, "none.jar")), null);
});
