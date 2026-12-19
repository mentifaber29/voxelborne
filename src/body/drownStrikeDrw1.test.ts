// drw1 (docs/phases/drw1.md), the owner's word of 2026-12-08: a drowned in the sword's reach is struck at once, in the water
// too, on the weapon's cooldown; the bot never waits for its blow first. The pure decisions (waterThreats.ts flightStrikeNow,
// flightTakesWeapon, corneredFightOptions), the flight's strokes beside its legs (FlightStrikes) on a bot in memory, and 8f's
// cornered fight with a drowned in reach that never swings (shield.ts fightMeleeWithShield): the line's zombie window waits
// for its swing, the fix strikes on the cooldown.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { Mutex, type ActionContext } from "./context";
import { fightMeleeWithShield, shieldedPlain } from "./shield";
import { FlightStrikes, STRIKE_READY, corneredFightOptions, drownedStrikeKnobs, flightStrikeNow, flightTakesWeapon, setDrownedStrikeArm, type FlightStrikeView } from "./waterThreats";

const ready: FlightStrikeView = { inReach: true, weaponHeld: true, handFree: true, riding: false, sinceStrikeMs: 700, sinceHeldMs: 5000, gapMs: 650 };

test("drw1 flightStrikeNow: in reach with the weapon in the free hand and its cooldown run: struck; not out of reach, not before the cooldown, not with the hand busy, not riding, not with the knob off", () => {
  assert.equal(flightStrikeNow(ready, true), true);
  assert.equal(flightStrikeNow({ ...ready, sinceStrikeMs: 650 }, true), true, "the cooldown just run");
  assert.equal(flightStrikeNow({ ...ready, inReach: false }, true), false, "out of reach: no chase, no swing");
  assert.equal(flightStrikeNow({ ...ready, sinceStrikeMs: 600 }, true), false, "the last stroke's cooldown");
  assert.equal(flightStrikeNow({ ...ready, sinceHeldMs: 300 }, true), false, "the weapon just taken: its cooldown from then");
  assert.equal(flightStrikeNow({ ...ready, weaponHeld: false }, true), false, "a pickaxe or a block in the hand");
  assert.equal(flightStrikeNow({ ...ready, handFree: false }, true), false, "a dig, a block set or a meal holds the hand");
  assert.equal(flightStrikeNow({ ...ready, riding: true }, true), false, "in a boat the ride is the way");
  assert.equal(flightStrikeNow({ ...ready, gapMs: 1100, sinceStrikeMs: 900 }, true), false, "an axe's longer cooldown");
  assert.equal(flightStrikeNow(ready, false), false, "the line: the flight strikes nothing");
});

test("drw1 flightTakesWeapon: the weapon into the hand once a drowned is within STRIKE_READY; not held already, not with none carried, not with the hand busy or riding", () => {
  const v = { weapon: "iron_sword", held: "iron_pickaxe", handFree: true, riding: false, nearest: 6 };
  assert.equal(flightTakesWeapon(v, true), true);
  assert.equal(flightTakesWeapon({ ...v, nearest: STRIKE_READY }, true), true);
  assert.equal(flightTakesWeapon({ ...v, nearest: STRIKE_READY + 0.5 }, true), false, "none near enough yet");
  assert.equal(flightTakesWeapon({ ...v, nearest: null }, true), false, "no drowned");
  assert.equal(flightTakesWeapon({ ...v, held: "iron_sword" }, true), false, "held already");
  assert.equal(flightTakesWeapon({ ...v, weapon: null }, true), false, "no weapon carried");
  assert.equal(flightTakesWeapon({ ...v, handFree: false }, true), false);
  assert.equal(flightTakesWeapon({ ...v, riding: true }, true), false);
  assert.equal(flightTakesWeapon(v, false), false, "the line");
});

test("drw1 corneredFightOptions: the line nothing (7s's zombie window); the fix on the cooldown, the shield between the strokes or down", () => {
  assert.deepEqual(corneredFightOptions({ cornered: false, shield: true }), {});
  assert.deepEqual(corneredFightOptions({ cornered: true, shield: true }), { onCooldown: true });
  assert.deepEqual(corneredFightOptions({ cornered: true, shield: false }), { onCooldown: true, shieldBetween: false });
  // The arm switch leaves the shield knob as it is.
  const before = { ...drownedStrikeKnobs };
  try {
    setDrownedStrikeArm(false);
    assert.equal(drownedStrikeKnobs.flight, false);
    assert.equal(drownedStrikeKnobs.cornered, false);
    assert.equal(drownedStrikeKnobs.shield, before.shield);
    setDrownedStrikeArm(true);
    assert.equal(drownedStrikeKnobs.flight, true);
    assert.equal(drownedStrikeKnobs.cornered, true);
  } finally {
    Object.assign(drownedStrikeKnobs, before);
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

/** A bot in memory afloat at (0.5, 62.4, 0.5): no blocks (nothing in the way), the sword and the shield carried. */
function fakeBot(opts: { held?: string; offhand?: boolean } = {}): { bot: Bot; attacks: number[]; uses: string[]; equips: string[] } {
  const e = new EventEmitter() as unknown as Bot & EventEmitter;
  const attacks: number[] = [];
  const uses: string[] = [];
  const equips: string[] = [];
  const sword = { name: "iron_sword", count: 1, slot: 36 };
  const shield = { name: "shield", count: 1, slot: 45 };
  const slots: Array<{ name: string } | null> = new Array(46).fill(null);
  slots[36] = sword;
  if (opts.offhand !== false) slots[45] = shield;
  const b = e as unknown as Record<string, unknown>;
  b.entity = { id: 0, position: new Vec3(0.5, 62.4, 0.5), onGround: false, yaw: 0, pitch: 0, eyeHeight: 1.62, height: 1.8, width: 0.6 };
  b.entities = {} as Record<number, FakeMob>;
  b.heldItem = opts.held === undefined ? sword : opts.held === "" ? null : { name: opts.held, count: 1, slot: 37 };
  b.inventory = { slots, items: () => slots.filter((s, i) => s && i >= 9) };
  b.usingHeldItem = false;
  b.world = { raycast: () => null };
  b.health = 20;
  b.attack = (target: { id: number }) => void attacks.push(target.id);
  b.activateItem = () => {
    uses.push("up");
    b.usingHeldItem = true;
  };
  b.deactivateItem = () => {
    uses.push("down");
    b.usingHeldItem = false;
  };
  b.setControlState = () => undefined;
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
    equips.push(item.name);
    b.heldItem = item;
  };
  return { bot: e as unknown as Bot, attacks, uses, equips };
}

const ctxOf = (bot: Bot): ActionContext & { abort: AbortController } => {
  const abort = new AbortController();
  return { bot, signal: abort.signal, hand: new Mutex(), activity: { fighting: false }, abort };
};

/** A drowned (no trident) beside the bot at `x` across, 0.9 under its feet: under the treading bot, its box in the sword's reach. */
function drownedAt(bot: Bot, id: number, x: number, dy = -0.9): FakeMob {
  const mob: FakeMob = { id, name: "drowned", position: new Vec3(0.5 + x, 62.4 + dy, 0.5), width: 0.6, height: 1.95, isValid: true };
  (bot.entities as unknown as Record<number, FakeMob>)[id] = mob;
  return mob;
}

test("drw1 FlightStrikes: a drowned in reach struck at the first tick and on the cooldown after, the look to it and back at the next tick; none out of reach, none with the hand held, none paused", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 100_000 });
  const { bot, attacks } = fakeBot();
  const ctx = ctxOf(bot);
  // The sword in hand as the flight begins: held long since (its cooldown run).
  const strikes = new FlightStrikes(ctx, () => "iron_sword", () => 650);
  const legYaw = Math.PI / 2;
  await bot.look(legYaw, 0, true);
  // One 3.6 across: out of the sword's reach (3.3 from the eyes to its box): nothing.
  drownedAt(bot, 7, 3.6);
  strikes.start();
  try {
    bot.emit("physicsTick");
    assert.deepEqual(attacks, [], "out of reach: no swing, no chase");
    // It comes to 1.5 across, under the treading bot: struck at once, the look on it.
    (bot.entities as unknown as Record<number, FakeMob>)[7].position = new Vec3(2.0, 61.5, 0.5);
    bot.emit("physicsTick");
    assert.deepEqual(attacks, [7], "struck at the first tick in reach");
    assert.notEqual(bot.entity.yaw, legYaw, "the look turned to it");
    // The next tick: the look back where the leg had it; no second stroke within the cooldown.
    t.mock.timers.tick(50);
    bot.emit("physicsTick");
    assert.ok(Math.abs(bot.entity.yaw - legYaw) < 1e-9, "the look back to the leg");
    assert.deepEqual(attacks, [7]);
    t.mock.timers.tick(550);
    bot.emit("physicsTick");
    assert.deepEqual(attacks, [7], "600 ms: the cooldown not run");
    t.mock.timers.tick(50);
    bot.emit("physicsTick");
    assert.deepEqual(attacks, [7, 7], "650 ms: the next stroke");
    // The hand held by another action (a dig, a block set): none.
    t.mock.timers.tick(700);
    let release = (): void => undefined;
    const hold = ctx.hand.run(() => new Promise<void>((resolve) => (release = resolve)));
    while (!ctx.hand.locked) await Promise.resolve();
    bot.emit("physicsTick");
    assert.deepEqual(attacks, [7, 7], "the hand held");
    release();
    await hold;
    // Paused (8f's cornered fight strikes itself): none.
    strikes.paused = true;
    bot.emit("physicsTick");
    assert.deepEqual(attacks, [7, 7], "paused");
    t.mock.timers.tick(700);
    strikes.paused = false;
    bot.emit("physicsTick");
    assert.deepEqual(attacks, [7, 7], "on again: a cooldown from the cornered fight's end");
    t.mock.timers.tick(650);
    bot.emit("physicsTick");
    assert.deepEqual(attacks, [7, 7, 7], "on again");
    assert.equal(strikes.strokes, 3);
    assert.match(strikes.text(), /^struck 3 times at a drowned in reach on the way$/);
  } finally {
    strikes.stop();
  }
});

test("drw1 FlightStrikes: a pickaxe in hand: the sword taken once a drowned is within STRIKE_READY, the first stroke after its cooldown; the line's knob off: nothing", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 200_000 });
  const { bot, attacks, equips } = fakeBot({ held: "iron_pickaxe" });
  const ctx = ctxOf(bot);
  const strikes = new FlightStrikes(ctx, () => "iron_sword", () => 650).start();
  try {
    drownedAt(bot, 9, STRIKE_READY + 2);
    bot.emit("physicsTick");
    assert.deepEqual(equips, [], "none within STRIKE_READY yet");
    (bot.entities as unknown as Record<number, FakeMob>)[9].position = new Vec3(0.5 + 6, 61.5, 0.5);
    bot.emit("physicsTick");
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(equips, ["iron_sword"], "the sword taken");
    // In reach at once after the swap: not before the cooldown runs from the swap.
    (bot.entities as unknown as Record<number, FakeMob>)[9].position = new Vec3(1.8, 61.5, 0.5);
    bot.emit("physicsTick");
    assert.deepEqual(attacks, [], "the cooldown from the swap");
    t.mock.timers.tick(650);
    bot.emit("physicsTick");
    assert.deepEqual(attacks, [9], "struck once the cooldown has run");
  } finally {
    strikes.stop();
  }
  const before = { ...drownedStrikeKnobs };
  try {
    drownedStrikeKnobs.flight = false;
    const other = fakeBot();
    const off = new FlightStrikes(ctxOf(other.bot), () => "iron_sword", () => 650).start();
    t.mock.timers.tick(5000);
    drownedAt(other.bot, 3, 1.2);
    other.bot.emit("physicsTick");
    off.stop();
    assert.deepEqual(other.attacks, [], "the line: no stroke in the flight");
  } finally {
    Object.assign(drownedStrikeKnobs, before);
  }
});

test("drw1 the cornered fight (shield.ts fightMeleeWithShield) at a drowned in reach that never swings: the line waits for its swing, the fix strikes on the cooldown from the first moment; the shield between the strokes or down", async () => {
  const run = async (options: { onCooldown?: true; shieldBetween?: false }, shield = true): Promise<{ hits: number; first: number | null; ups: number }> => {
    const { bot, attacks, uses } = fakeBot({ offhand: shield });
    drownedAt(bot, 5, 1.2);
    const t0 = Date.now();
    let first: number | null = null;
    const attack = (bot as unknown as { attack: (target: { id: number }) => void }).attack;
    (bot as unknown as { attack: (target: { id: number }) => void }).attack = (target) => {
      first ??= Date.now() - t0;
      attack(target);
    };
    await fightMeleeWithShield(ctxOf(bot), 5, "iron_sword", 1200, (m) => m.name === "drowned" || shieldedPlain(m), options);
    return { hits: attacks.length, first, ups: uses.filter((u) => u === "up").length };
  };
  const line = await run({});
  assert.equal(line.hits, 0, `the line: no stroke before its swing (${JSON.stringify(line)})`);
  assert.ok(line.ups >= 1, "the line: the shield up waiting for its blow");
  const fix = await run(corneredFightOptions({ cornered: true, shield: true }));
  assert.equal(fix.hits, 2, `the fix: on the cooldown, at once and 650 ms on (${JSON.stringify(fix)})`);
  assert.ok(fix.first !== null && fix.first < 200, `the first stroke at once (${fix.first} ms)`);
  assert.ok(fix.ups >= 1, "the shield between the strokes");
  const bare = await run(corneredFightOptions({ cornered: true, shield: false }));
  assert.equal(bare.hits, 2);
  assert.equal(bare.ups, 0, "the shield stays down");
  // No shield carried: the line strikes on the cooldown already (its window open without one).
  const noShield = await run({}, false);
  assert.equal(noShield.hits, 2);
});
