// ov6: the boss bar read from a recording's packets (bossBars.ts), and folded into the overlay's state.
import assert from "node:assert/strict";
import test from "node:test";
import { bossBarChanges, bossBarPacketId, readNetworkNbt, textOf } from "./bossBars";
import { applyRecord, emptyOverlay, type OverlayRecord } from "./state";

const ID = 0x09;
const UUID = Buffer.from("2bea914d748542eda11b1b11fd8b34d1", "hex");

function nbtString(s: string): Buffer {
  const b = Buffer.from(s, "utf8");
  const n = Buffer.alloc(2);
  n.writeUInt16BE(b.length);
  return Buffer.concat([n, b]);
}
/** {translate: key} as network NBT: a compound with no name. */
function translate(key: string): Buffer {
  return Buffer.concat([Buffer.from([10, 8]), nbtString("translate"), nbtString(key), Buffer.from([0])]);
}
const f32 = (v: number) => {
  const b = Buffer.alloc(4);
  b.writeFloatBE(v);
  return b;
};
/** One packet of the recording: its time, its length, the packet. */
function frame(at: number, packet: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeInt32BE(at);
  head.writeInt32BE(packet.length, 4);
  return Buffer.concat([head, packet]);
}
const add = (at: number, title: Buffer, health: number, color: number) => frame(at, Buffer.concat([Buffer.from([ID]), UUID, Buffer.from([0]), title, f32(health), Buffer.from([color, 0, 0])]));
const health = (at: number, h: number) => frame(at, Buffer.concat([Buffer.from([ID]), UUID, Buffer.from([2]), f32(h)]));
const remove = (at: number) => frame(at, Buffer.concat([Buffer.from([ID]), UUID, Buffer.from([1])]));

test("ov6: a bar added, its health, and its end, read off the recording's packets", () => {
  const other = frame(5, Buffer.from([0x40, 1, 2, 3]));
  const before = health(7, 0.5); // a change of a bar not added yet: another phase's packet, passed over
  const tmcpr = Buffer.concat([other, before, add(10, translate("entity.minecraft.ender_dragon"), 1, 0), health(20, 0.25), remove(30)]);
  const changes = bossBarChanges(tmcpr, ID, { "entity.minecraft.ender_dragon": "Ender Dragon" });
  assert.deepEqual(changes.map((c) => [c.at, c.action, c.title, c.health, c.color]), [
    [10, "add", "Ender Dragon", 1, "pink"],
    [20, "health", undefined, 0.25, undefined],
    [30, "remove", undefined, undefined, undefined]
  ]);
  assert.equal(changes[0].id, "2bea914d-7485-42ed-a11b-1b11fd8b34d1");
});

test("ov6: a packet of that id that is no boss bar is passed over", () => {
  const junk = frame(1, Buffer.concat([Buffer.from([ID]), UUID, Buffer.from([0, 99])]));
  assert.deepEqual(bossBarChanges(Buffer.concat([junk, frame(2, Buffer.from([ID, 1]))]), ID, null), []);
});

test("ov6: a title as text, by the jar's English or else by its key's last word", () => {
  assert.equal(textOf({ translate: "entity.minecraft.wither" }, null), "Wither");
  assert.equal(textOf({ translate: "entity.minecraft.ender_dragon" }, null), "Ender Dragon");
  assert.equal(textOf({ text: "Raid", extra: [{ text: " - Victory" }] }, null), "Raid - Victory");
  assert.equal(textOf("plain", null), "plain");
  assert.deepEqual(readNetworkNbt(Buffer.concat([Buffer.from([8]), nbtString("hi")]), 0), ["hi", 5]);
});

test("ov6: the boss bar packet's id of 1.21.11 from minecraft-data", () => {
  assert.equal(bossBarPacketId("1.21.11"), 0x09);
});

test("ov6: the overlay's state shows a bar from its add to its remove", () => {
  const r = (t: number, extra: Record<string, unknown>): OverlayRecord => ({ t, type: "boss_bar", id: "a", ...extra }) as OverlayRecord;
  let s = applyRecord(emptyOverlay(), r(1, { action: "health", health: 0.5 }));
  assert.deepEqual(s.bossBars, []);
  s = applyRecord(s, r(2, { action: "add", title: "Ender Dragon", health: 1, color: "pink" }));
  s = applyRecord(s, r(3, { action: "health", health: 0.4 }));
  assert.deepEqual(s.bossBars, [{ id: "a", title: "Ender Dragon", health: 0.4, color: "pink" }]);
  s = applyRecord(s, r(4, { action: "remove" }));
  assert.deepEqual(s.bossBars, []);
});
