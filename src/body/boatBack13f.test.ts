// 13f: the boats a ride left behind (boatDrop.ts leaveBoatBehind, boatBackOrLeft) and their fetch's choice (boatBack.ts
// boatBackWanted): noted once a boat, back or left by the count, the boat or its drop found where it was, fetched only when
// it is safe (no drowned at the boat, no lava by it), given up far off or late, forgotten when gone.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { BOAT_FETCH_RANGE, BOAT_FORGET_MS, BOAT_FORGET_RANGE, boatBackWanted, boatFetchHeld, DROWNED_AT_BOAT, leftNow } from "./boatBack";
import { boatBackOrLeft, boatsLeftBehind, isBoatDrop, leaveBoatBehind } from "./boatDrop";

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("prismarine-registry")("1.21.11");
const BlockFor = require("prismarine-block")(registry);
/* eslint-enable @typescript-eslint/no-require-imports */

type Fake = Bot & { said: string[] };

/** A bot on open water at the origin's surface (water to y 62, air over it), `lava` cells where asked, the entities given. */
function fakeBot(o: { entities?: Record<number, unknown>; lava?: Array<[number, number, number]>; boats?: number } = {}): Fake {
  const said: string[] = [];
  const lava = new Set((o.lava ?? []).map(([x, y, z]) => `${x},${y},${z}`));
  const at = (p: Vec3): unknown => {
    const c = p.floored();
    const name = lava.has(`${c.x},${c.y},${c.z}`) ? "lava" : c.y <= 62 ? "water" : "air";
    const b = BlockFor.fromString(`minecraft:${name}`, 0);
    b.position = c;
    return b;
  };
  const boats = o.boats ?? 0;
  const bot = {
    registry,
    username: "Bot",
    entity: { id: 1, position: new Vec3(0.5, 63, 0.5), height: 1.8, onGround: true, effects: {} },
    entities: { 1: null, ...(o.entities ?? {}) },
    players: {},
    health: 20,
    food: 20,
    game: { dimension: "minecraft:overworld" },
    blockAt: at,
    world: { raycast: () => null },
    inventory: { items: () => (boats > 0 ? [{ name: "oak_boat", count: boats, type: 1 }] : []), slots: [] },
    emit: (event: string, what: string) => {
      if (event === "boat_down") said.push(what);
    },
    on: () => undefined,
    said
  } as unknown as Fake;
  (bot.entities as Record<number, unknown>)[1] = bot.entity;
  return bot;
}

const boatEntity = (id: number, x: number, z: number): unknown => ({ id, name: "oak_boat", type: "object", position: new Vec3(x, 62.5, z), height: 0.56 });
const boatDrop = (id: number, x: number, z: number): unknown => ({ id, name: "item", type: "object", position: new Vec3(x, 62.4, z), height: 0.25, getDroppedItem: () => ({ name: "oak_boat" }) });

test("13f: what a ride left: noted once a boat (the boat while it is there, else its drop), back by the count; the boat or its drop found where it was", () => {
  const bot = fakeBot({ entities: { 50: boatEntity(50, 6, 0.5), 60: boatDrop(60, -10, 3) } });
  const boat = bot.entities[50];
  assert.equal(boatBackOrLeft(bot, boat, 0, "test"), true, "the count as before: back");
  assert.equal(boatsLeftBehind(bot).length, 0);
  assert.equal(boatBackOrLeft(bot, boat, 1, "the take-back cut"), false);
  leaveBoatBehind(bot, { boat, at: boat.position, why: "again" });
  assert.equal(boatsLeftBehind(bot).length, 1, "one entry a boat");
  assert.equal(boatsLeftBehind(bot)[0].kind, "boat");
  assert.match(bot.said[0], /left the boat at \(6.*the take-back cut.*fetched again when it is safe/);
  leaveBoatBehind(bot, { at: new Vec3(-10, 62, 3), why: "its drop not reached" });
  assert.equal(boatsLeftBehind(bot)[1].kind, "drop");
  assert.equal(leftNow(bot, boatsLeftBehind(bot)[0])?.kind, "boat");
  assert.equal(leftNow(bot, boatsLeftBehind(bot)[1])?.entity.id, 60, "the drop near where it was");
  assert.ok(isBoatDrop(bot.entities[60]) && !isBoatDrop(bot.entities[50]));
});

test("13f: the fetch wanted: the nearest within BOAT_FETCH_RANGE when safe; a drowned at the boat or lava by it holds it (said once); far off or late given up; gone forgotten", () => {
  const bot = fakeBot({ entities: { 50: boatEntity(50, 8, 0.5) } });
  leaveBoatBehind(bot, { boat: bot.entities[50], at: bot.entities[50].position, why: "the take-back cut" });
  const wanted = boatBackWanted(bot);
  assert.ok(wanted, "wanted");
  assert.match(wanted!.why, /the boat a ride left at \(8.*the take-back cut.*8 blocks away/);
  // A drowned 5 off the boat: held, said once.
  (bot.entities as Record<number, unknown>)[70] = { id: 70, name: "drowned", type: "mob", position: new Vec3(8, 61, 5.5), height: 1.95 };
  assert.match(boatFetchHeld(bot, bot.entities[50].position) ?? "", /drowned/);
  const said = bot.said.length;
  assert.equal(boatBackWanted(bot), null);
  assert.equal(boatBackWanted(bot), null);
  assert.equal(bot.said.length, said + 1, "the hold said once");
  delete (bot.entities as Record<number, unknown>)[70];
  // Lava by the boat: held.
  const hot = fakeBot({ entities: { 51: boatEntity(51, 8, 0.5) }, lava: [[9, 62, 0]] });
  leaveBoatBehind(hot, { boat: hot.entities[51], at: hot.entities[51].position, why: "x" });
  assert.equal(boatFetchHeld(hot, hot.entities[51].position), "lava by the boat");
  assert.equal(boatBackWanted(hot), null);
  // Beyond the fetch's range: kept, not wanted; beyond BOAT_FORGET_RANGE or BOAT_FORGET_MS: given up.
  const far = fakeBot({ entities: { 52: boatEntity(52, BOAT_FETCH_RANGE + 5, 0.5) } });
  leaveBoatBehind(far, { boat: far.entities[52], at: far.entities[52].position, why: "x" });
  assert.equal(boatBackWanted(far), null);
  assert.equal(boatsLeftBehind(far).length, 1);
  (far.entities[52] as { position: Vec3 }).position = new Vec3(BOAT_FORGET_RANGE + 5, 62.5, 0.5);
  boatBackWanted(far);
  assert.equal(boatsLeftBehind(far).length, 0);
  assert.match(far.said.at(-1) ?? "", /given up: \d+ blocks off/);
  const late = fakeBot({ entities: { 53: boatEntity(53, 8, 0.5) } });
  leaveBoatBehind(late, { boat: late.entities[53], at: late.entities[53].position, why: "x" });
  boatBackWanted(late, Date.now() + BOAT_FORGET_MS + 1);
  assert.match(late.said.at(-1) ?? "", /not fetched in 10 min/);
  // Gone (broken by another, no drop) and looked at from near: forgotten.
  const gone = fakeBot({ entities: { 54: boatEntity(54, 5, 0.5) } });
  leaveBoatBehind(gone, { boat: gone.entities[54], at: gone.entities[54].position, why: "x" });
  delete (gone.entities as Record<number, unknown>)[54];
  assert.equal(boatBackWanted(gone), null);
  assert.equal(boatsLeftBehind(gone).length, 0);
  assert.match(gone.said.at(-1) ?? "", /is gone from there/);
  assert.ok(DROWNED_AT_BOAT >= 12);
});
