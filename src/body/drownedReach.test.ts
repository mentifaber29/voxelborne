// drw2 (docs/phases/drw2.md), the owner's word of 2026-12-08 (drw1's order, its open points 1 and 2): a drowned in the sword's
// reach is struck at once, from dry land at the shore and beside the surface reflex's way up. The pure decisions
// (drownedReach.ts shoreStrikeNow, shoreStandEnd) and what drw1's FlightStrikes takes for a start elsewhere than the flight
// (waterThreats.ts FlightStrikesOptions: its own switch, the hand held besides its lock, the way's jump held on) on a bot in
// memory; and the surface reflex's wrapper (besideTheWayUp) around a way that holds the jump.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { Mutex, type ActionContext } from "./context";
import { SHORE_OUT_OF_REACH_MS, besideTheWayUp, drownedReachKnobs, pathfinderHolds, setDrownedReachArm, shoreStandEnd, shoreStrikeNow, type ShoreStandView } from "./drownedReach";
import { FlightStrikes, drownedStrikeKnobs } from "./waterThreats";

test("drw2 shoreStrikeNow: a drowned in the water in the sword's reach of the bot on dry land: struck; not the bot in the water (the flight's), not one on land (the defend's fight as before), not out of reach, not another kind, not with the knob off", () => {
  const v = { drowned: true, botInWater: false, inWater: true, inReach: true };
  assert.equal(shoreStrikeNow(v, true), true);
  assert.equal(shoreStrikeNow({ ...v, botInWater: true }, true), false, "the bot in the water: 6d's flight");
  assert.equal(shoreStrikeNow({ ...v, inWater: false }, true), false, "on land: the defend's fight as before");
  assert.equal(shoreStrikeNow({ ...v, inReach: false }, true), false, "out of reach: never followed into the water");
  assert.equal(shoreStrikeNow({ ...v, drowned: false }, true), false);
  assert.equal(shoreStrikeNow(v, false), false, "the line: left alone (drownedOutOfBounds)");
});

test("drw2 shoreStandEnd: a drowned in reach holds the stand whichever it is; none in reach: the one aimed at dead, gone or on land ends it at once, in the water after SHORE_OUT_OF_REACH_MS; the bot in the water ends it always", () => {
  const v: ShoreStandView = { botInWater: false, inReach: true, target: "in_water", outOfReachMs: 0 };
  assert.equal(shoreStandEnd(v), null);
  assert.equal(shoreStandEnd({ ...v, target: "dead" }), null, "another in reach: on");
  assert.match(shoreStandEnd({ ...v, botInWater: true }) ?? "", /the bot is in the water/);
  const out = { ...v, inReach: false };
  assert.equal(shoreStandEnd({ ...out, outOfReachMs: SHORE_OUT_OF_REACH_MS - 1 }), null, "knocked back in the water: a moment's wait");
  assert.match(shoreStandEnd({ ...out, outOfReachMs: SHORE_OUT_OF_REACH_MS }) ?? "", /not gone after/);
  assert.match(shoreStandEnd({ ...out, target: "dead" }) ?? "", /dead/);
  assert.match(shoreStandEnd({ ...out, target: "gone" }) ?? "", /gone/);
  assert.match(shoreStandEnd({ ...out, target: "on_land" }) ?? "", /fight on land/);
  // The arm switch.
  const before = { ...drownedReachKnobs };
  try {
    setDrownedReachArm(false);
    assert.deepEqual(drownedReachKnobs, { shore: false, surface: false });
    setDrownedReachArm(true);
    assert.deepEqual(drownedReachKnobs, { shore: true, surface: true });
  } finally {
    Object.assign(drownedReachKnobs, before);
  }
});

interface FakeMob {
  id: number;
  name: string;
  position: Vec3;
  width: number;
  height: number;
  isValid: boolean;
}

/** A bot in memory at (0.5, 62.4, 0.5): no blocks (nothing in the way), the sword held; its keys kept. */
function fakeBot(): { bot: Bot; attacks: number[]; keys: Record<string, boolean> } {
  const e = new EventEmitter() as unknown as Bot & EventEmitter;
  const attacks: number[] = [];
  const keys: Record<string, boolean> = {};
  const sword = { name: "iron_sword", count: 1, slot: 36 };
  const slots: Array<{ name: string } | null> = new Array(46).fill(null);
  slots[36] = sword;
  const b = e as unknown as Record<string, unknown>;
  b.entity = { id: 0, position: new Vec3(0.5, 62.4, 0.5), onGround: false, yaw: 0, pitch: 0, eyeHeight: 1.62, height: 1.8, width: 0.6 };
  b.entities = {} as Record<number, FakeMob>;
  b.heldItem = sword;
  b.inventory = { slots, items: () => slots.filter((s, i) => s && i >= 9) };
  b.usingHeldItem = false;
  b.world = { raycast: () => null };
  b.health = 20;
  b.attack = (target: { id: number }) => void attacks.push(target.id);
  b.setControlState = (k: string, on: boolean) => void (keys[k] = on);
  b.getControlState = (k: string) => keys[k] === true;
  b.look = async (yaw: number, pitch: number) => {
    (b.entity as { yaw: number; pitch: number }).yaw = yaw;
    (b.entity as { yaw: number; pitch: number }).pitch = pitch;
  };
  b.lookAt = async (p: Vec3) => {
    const eye = (b.entity as { position: Vec3 }).position.offset(0, 1.62, 0);
    const d = p.minus(eye);
    (b.entity as { yaw: number; pitch: number }).yaw = Math.atan2(-d.x, -d.z);
    (b.entity as { yaw: number; pitch: number }).pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
  };
  b.equip = async (item: { name: string }) => {
    b.heldItem = item;
  };
  return { bot: e as unknown as Bot, attacks, keys };
}

const ctxOf = (bot: Bot): ActionContext => ({ bot, signal: new AbortController().signal, hand: new Mutex(), activity: { fighting: false } });

function mobAt(bot: Bot, id: number, name: string, at: Vec3): FakeMob {
  const mob: FakeMob = { id, name, position: at, width: name === "dolphin" ? 0.9 : 0.6, height: name === "dolphin" ? 0.6 : 1.95, isValid: true };
  (bot.entities as unknown as Record<number, FakeMob>)[id] = mob;
  return mob;
}

test("drw2 FlightStrikes started elsewhere: its own switch (drw1's flight knob off, the start's on: struck; the start's off: none), and no stroke while the hand is held besides its lock (the pathfinder's dig or block)", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 300_000 });
  const before = { ...drownedStrikeKnobs };
  try {
    drownedStrikeKnobs.flight = false;
    const a = fakeBot();
    let on = true;
    const strikes = new FlightStrikes(ctxOf(a.bot), () => "iron_sword", () => 650, { on: () => on }).start();
    mobAt(a.bot, 4, "drowned", new Vec3(2.0, 61.5, 0.5));
    a.bot.emit("physicsTick");
    assert.deepEqual(a.attacks, [4], "its own switch on: struck with drw1's flight knob off");
    on = false;
    t.mock.timers.tick(700);
    a.bot.emit("physicsTick");
    assert.deepEqual(a.attacks, [4], "its own switch off: none");
    strikes.stop();
  } finally {
    Object.assign(drownedStrikeKnobs, before);
  }
  const b = fakeBot();
  let digging = true;
  const held = new FlightStrikes(ctxOf(b.bot), () => "iron_sword", () => 650, { heldBesides: () => digging }).start();
  mobAt(b.bot, 6, "drowned", new Vec3(2.0, 61.5, 0.5));
  b.bot.emit("physicsTick");
  assert.deepEqual(b.attacks, [], "a dig of the pathfinder's under way: no stroke");
  digging = false;
  b.bot.emit("physicsTick");
  assert.deepEqual(b.attacks, [6], "the dig done: struck");
  held.stop();
  // pathfinderHolds reads the dig and the pathfinder's own blocks.
  const p = fakeBot().bot as unknown as Record<string, unknown>;
  assert.equal(pathfinderHolds(p as unknown as Bot), false);
  p.targetDigBlock = { name: "stone" };
  assert.equal(pathfinderHolds(p as unknown as Bot), true);
  p.targetDigBlock = null;
  p.pathfinder = { isBuilding: () => true, isMining: () => false };
  assert.equal(pathfinderHolds(p as unknown as Bot), true);
});

test("drw2 FlightStrikes keepJump: a stroke off the ground after strike's own jump (a dolphin to spare in the sweep's reach) lets go of the jump; the way's jump held before is held on with keepJump, let go without it (the flight's, drw1's)", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 400_000 });
  const run = (keepJump: boolean): { attacks: number[]; jump: boolean } => {
    const { bot, attacks, keys } = fakeBot();
    const strikes = new FlightStrikes(ctxOf(bot), () => "iron_sword", () => 650, keepJump ? { keepJump: true } : {}).start();
    try {
      // The way up holds the jump; the bot stands on the floor under water, a dolphin beside the drowned (spared from the sweep).
      keys.jump = true;
      (bot.entity as { onGround: boolean }).onGround = true;
      mobAt(bot, 8, "drowned", new Vec3(2.0, 62.4, 0.5));
      mobAt(bot, 9, "dolphin", new Vec3(2.6, 62.6, 1.0));
      bot.emit("physicsTick");
      assert.deepEqual(attacks, [], "on the ground with one to spare: strike's jump first");
      (bot.entity as { onGround: boolean }).onGround = false;
      t.mock.timers.tick(50);
      bot.emit("physicsTick");
      return { attacks: [...attacks], jump: keys.jump === true };
    } finally {
      strikes.stop();
    }
  };
  const kept = run(true);
  assert.deepEqual(kept.attacks, [8], "struck off the ground");
  assert.equal(kept.jump, true, "keepJump: the way's jump held on");
  const flight = run(false);
  assert.deepEqual(flight.attacks, [8]);
  assert.equal(flight.jump, false, "without it strike lets go of the jump (the flight's legs set their keys each tick)");
});

test("drw2 besideTheWayUp: the strokes beside a way that holds the jump, its words after the way's; the knob off: the way alone, nothing struck", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 500_000 });
  const { bot, attacks, keys } = fakeBot();
  mobAt(bot, 11, "drowned", new Vec3(2.0, 61.5, 0.5));
  const way = async (): Promise<string> => {
    keys.jump = true;
    for (let i = 0; i < 3; i++) {
      bot.emit("physicsTick");
      t.mock.timers.tick(700);
      await Promise.resolve();
    }
    assert.equal(keys.jump, true, "the way's jump held through the strokes");
    return "swam up to air";
  };
  const out = await besideTheWayUp(ctxOf(bot), way);
  assert.equal(attacks.length, 3, `struck on the cooldown beside the way (${attacks.length})`);
  assert.equal(out, "swam up to air; struck 3 times at a drowned in reach on the way up");
  bot.emit("physicsTick");
  assert.equal(attacks.length, 3, "stopped with the way");
  const before = { ...drownedReachKnobs };
  try {
    drownedReachKnobs.surface = false;
    const other = fakeBot();
    mobAt(other.bot, 12, "drowned", new Vec3(2.0, 61.5, 0.5));
    const alone = await besideTheWayUp(ctxOf(other.bot), async () => {
      other.bot.emit("physicsTick");
      return "swam up to air";
    });
    assert.equal(alone, "swam up to air");
    assert.deepEqual(other.attacks, [], "the line: the way up strikes nothing");
  } finally {
    Object.assign(drownedReachKnobs, before);
  }
});
