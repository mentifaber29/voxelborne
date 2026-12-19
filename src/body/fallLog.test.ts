// The fall record for the trace (phase 5i): a long drop written down with the ticks before it; a
// short drop, a teleport and a step down stay out.
import assert from "node:assert/strict";
import { test } from "node:test";
import { EventEmitter } from "node:events";
import { FallTracker, recordFalls, type FallSample } from "./fallLog";

const at = (y: number, ground: boolean, extra: Partial<FallSample> = {}): FallSample => ({ gap: 50, x: -767, y, z: -448, ground, liquid: null, keys: "fs", ...extra });

test("a 56-block drop into lava (5i's r1 run 3): written down from the last ground, with the ticks before", () => {
  const t = new FallTracker();
  for (let i = 0; i < 5; i++) assert.equal(t.step(at(87, true)), null);
  let y = 87;
  let v = 0;
  let record = null;
  while (y > 31) {
    v = Math.min(3.9, v + 0.08);
    y = Math.max(31, y - v);
    record = t.step(at(y, false, y <= 31 ? { liquid: "lava" } : {}));
  }
  // Landing in lava ends the fall.
  record ??= t.step(at(31, false, { liquid: "lava" }));
  assert.ok(record, "recorded");
  assert.equal(record.landedIn, "lava");
  assert.ok(record.blocks >= 55, String(record.blocks));
  assert.equal(record.from.y, 87);
  assert.ok(record.ticks.some((s) => s.endsWith("g fs")), "the ticks on the ground before it are kept");
});

test("a 3-block step down, a jump and a teleport are not falls", () => {
  const t = new FallTracker();
  t.step(at(70, true));
  t.step(at(70.5, false));
  t.step(at(68, false));
  assert.equal(t.step(at(67, true)), null, "3.5 blocks");
  // A portal trip: 28 blocks down in one tick, then on the ground.
  t.step(at(91, true));
  t.step(at(63, false));
  assert.equal(t.step(at(63, true)), null, "a teleport");
});

test("13b: a dig is still written down after the pathfinder's reset took every diggingCompleted listener away", () => {
  const bot = new EventEmitter() as EventEmitter & { entity: { position: { x: number; y: number; z: number }; onGround: boolean }; controlState: Record<string, boolean>; health: number };
  bot.entity = { position: { x: 4857.5, y: 17, z: 17946.5 }, onGround: true };
  bot.controlState = {};
  bot.health = 20;
  const written: Array<{ dug: string[] }> = [];
  recordFalls(bot as never, (r) => written.push(r));
  // mineflayer-pathfinder's detectDiggingStopped: removeAllListeners('diggingCompleted', fn) removes them all.
  bot.removeAllListeners("diggingCompleted");
  bot.emit("physicsTick");
  bot.emit("diggingCompleted", { name: "stone", position: { x: 4857, y: 16, z: 17946 } });
  for (let i = 0; i < 3; i++) bot.emit("physicsTick");
  bot.entity.onGround = false;
  for (let y = 17; y > 0; y -= 1) {
    bot.entity.position.y = y;
    bot.emit("physicsTick");
  }
  bot.entity.position.y = 0;
  bot.entity.onGround = true;
  bot.emit("physicsTick");
  assert.equal(written.length, 1, "the fall written");
  assert.equal(written[0].dug.length, 1, JSON.stringify(written[0].dug));
  assert.match(written[0].dug[0], /^stone 4857 16 17946 /);
});
