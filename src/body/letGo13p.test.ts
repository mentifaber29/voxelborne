// Round 13p (docs/phases/13p.md): the hold while a reaction waits for the program it interrupted to let go (letGo.ts). Offline,
// on a fake bot: the plan by the reaction and its mob's distance (z12d-s8's defend named with a baby hoglin 2.6 off, z12c-s7's
// with a spider 3.2 off), the movement stopped at once, the shield raised once the hand is free and no dig is under way, the
// shield down again at the wait's end, nothing done with the knob off (the line).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { holdWhileLettingGo, LET_GO_SHIELD, letGoKnobs, letGoPlan, THREAT_AT_BOT } from "./letGo";

function fakeBot(shield = true): Bot & { calls: string[]; keys: Record<string, boolean>; goal: unknown } {
  const bot = new EventEmitter() as unknown as Bot & { calls: string[]; keys: Record<string, boolean>; goal: unknown };
  const keys: Record<string, boolean> = {};
  const calls: string[] = [];
  const pathfinder = {
    goal: { x: 1618, z: -2534 } as unknown,
    setGoal(goal: unknown): void {
      calls.push(`setGoal ${goal === null ? "null" : "goal"}`);
      this.goal = goal;
    }
  };
  Object.assign(bot, {
    calls,
    keys,
    entity: { onGround: true },
    pathfinder,
    usingHeldItem: false,
    targetDigBlock: null,
    inventory: { slots: Object.assign([], { 45: shield ? { name: "shield" } : null }) },
    getControlState: (k: string) => keys[k] === true,
    setControlState: (k: string, v: boolean) => {
      calls.push(`${k} ${v}`);
      keys[k] = v;
    },
    activateItem: (offHand?: boolean) => {
      calls.push(`activate ${offHand ? "off" : "main"}`);
      (bot as unknown as { usingHeldItem: boolean }).usingHeldItem = true;
    },
    deactivateItem: () => {
      calls.push("deactivate");
      (bot as unknown as { usingHeldItem: boolean }).usingHeldItem = false;
    },
    lookAt: (p: { x: number; y: number; z: number }) => {
      calls.push(`look ${p.x},${p.y},${p.z}`);
      return Promise.resolve();
    }
  });
  return bot;
}

test("13p letGoPlan: a fight's mob at the bot (z12d-s8's hoglin 2.6, z12c-s7's spider 3.2): stopped and the shield up; a flight, a far mob, no shield, the knob off: less or nothing", () => {
  assert.deepEqual(letGoPlan("defend", { distance: 2.6 }, true, true), { stop: true, shield: true }, "z12d-s8's defend");
  assert.deepEqual(letGoPlan("defend", { distance: 3.2 }, true, true), { stop: true, shield: true }, "z12c-s7's defend");
  assert.deepEqual(letGoPlan("defend", { distance: 3.2 }, false, true), { stop: true, shield: false }, "no shield in the off hand: stopped only");
  assert.deepEqual(letGoPlan("defend", { distance: THREAT_AT_BOT + 0.5 }, true, true), { stop: false, shield: false }, "a mob not at the bot");
  assert.deepEqual(letGoPlan("off_the_rim", { distance: 7.3 }, true, true), { stop: true, shield: true }, "off_the_rim: its hoglin coming at the bot");
  assert.deepEqual(letGoPlan("fight_witch", { distance: 2 }, true, true), { stop: true, shield: false }, "a fight that keeps its own shield rule: stopped only");
  assert.deepEqual(letGoPlan("defend", null, true, true), { stop: false, shield: false }, "no target");
  assert.deepEqual(letGoPlan("defend", { distance: 2.6 }, true, false), { stop: false, shield: false }, "the knob off: the line");
  for (const name of ["defend", "off_the_rim", "answer_hit", "fight_close"]) assert.ok(LET_GO_SHIELD.has(name), name);
  assert.equal(letGoKnobs.on, true, "on by default");
});

test("13p holdWhileLettingGo: the pathfinder's goal and the movement keys at once, sneak left; the shield up once the hand is free; down at the end", () => {
  const bot = fakeBot();
  bot.keys.forward = true;
  bot.keys.sprint = true;
  bot.keys.sneak = true;
  const hand = { locked: true };
  // The hoglin behind the bot (z12d-s8's from the south): the bot turned toward it, the shield blocks only from in front.
  const hold = holdWhileLettingGo(bot, hand, "defend", { stop: true, shield: true }, () => new Vec3(1624.5, 44.7, -2523.5));
  assert.equal((bot as unknown as { pathfinder: { goal: unknown } }).pathfinder.goal, null, "the goal cleared at once");
  assert.equal(bot.keys.forward, false, "forward let go at once");
  assert.equal(bot.keys.sprint, false, "sprint let go at once");
  assert.equal(bot.keys.sneak, true, "sneak as it was (an edge's hold)");
  assert.ok(!bot.calls.includes("activate off"), "no shield while the program holds the hand");
  assert.ok(!bot.calls.some((c) => c.startsWith("look")), "no look either while the hand is held");
  // The program's code presses a key again after its abort: let go again on the next tick.
  bot.keys.forward = true;
  bot.emit("physicsTick");
  assert.equal(bot.keys.forward, false, "kept still each tick");
  hand.locked = false;
  bot.emit("physicsTick");
  assert.deepEqual(bot.calls.filter((c) => c.startsWith("activate")), ["activate off"], "the shield up once the hand is free");
  assert.ok(bot.calls.indexOf("look 1624.5,44.7,-2523.5") >= 0 && bot.calls.indexOf("look 1624.5,44.7,-2523.5") < bot.calls.indexOf("activate off"), "turned toward the mob first");
  bot.emit("physicsTick");
  assert.equal(bot.calls.filter((c) => c.startsWith("activate")).length, 1, "not sent again while it is up");
  const report = hold.end();
  assert.equal(bot.calls[bot.calls.length - 1], "deactivate", "down at the wait's end: the reaction's own shield rule takes over");
  assert.equal(report.name, "defend");
  // Within the call itself, before a tick (50 ms): Date.now() can cross a millisecond under load (1 of 10 runs failed on 0).
  assert.ok(report.stoppedMs !== null && report.stoppedMs < 50, `stopped at the choice (${report.stoppedMs} ms)`);
  assert.ok(report.shieldMs !== null && report.shieldMs >= 0, "the shield's time");
  assert.equal(report.sends, 1);
  assert.ok(report.looks >= 2, "looked at it each tick");
  bot.keys.forward = true;
  bot.emit("physicsTick");
  assert.equal(bot.keys.forward, true, "nothing held after the end");
});

test("13p holdWhileLettingGo: no shield during a dig, none without one, a stop-only plan touches no shield", () => {
  const digging = fakeBot();
  (digging as unknown as { targetDigBlock: unknown }).targetDigBlock = { name: "netherrack" };
  const a = holdWhileLettingGo(digging, { locked: false }, "defend", { stop: true, shield: true });
  digging.emit("physicsTick");
  assert.ok(!digging.calls.includes("activate off"), "a dig under way: no shield (a player blocks with the hand free)");
  assert.equal(a.end().sends, 0);
  assert.ok(!digging.calls.includes("deactivate"), "none raised: none lowered");
  const bare = fakeBot(false);
  const b = holdWhileLettingGo(bare, { locked: false }, "defend", { stop: true, shield: true });
  assert.equal(b.end().shieldMs, null, "no shield in the off hand");
  const stopOnly = fakeBot();
  const c = holdWhileLettingGo(stopOnly, { locked: false }, "fight_witch", { stop: true, shield: false });
  stopOnly.emit("physicsTick");
  assert.ok(!stopOnly.calls.some((x) => x.startsWith("activate") || x === "deactivate"), "the shield untouched");
  assert.equal(c.end().stoppedMs, 0);
});

test("13p holdWhileLettingGo: the shield's use sent again after the program's cleanup lowered it, at most every 250 ms", async () => {
  const bot = fakeBot();
  const hold = holdWhileLettingGo(bot, { locked: false }, "off_the_rim", { stop: true, shield: true });
  assert.equal(bot.calls.filter((c) => c === "activate off").length, 1, "up at once");
  bot.deactivateItem();
  bot.emit("physicsTick");
  assert.equal(bot.calls.filter((c) => c === "activate off").length, 1, "not within 250 ms");
  await new Promise((resolve) => setTimeout(resolve, 270));
  bot.emit("physicsTick");
  assert.equal(bot.calls.filter((c) => c === "activate off").length, 2, "up again after the cleanup's lowering");
  assert.equal(hold.end().sends, 2);
});

test("13p holdWhileLettingGo: nothing in the air or while the fall break works (its own keys, looks and bucket); at work again on the ground", () => {
  const bot = fakeBot();
  (bot as unknown as { entity: { onGround: boolean } }).entity.onGround = false;
  bot.keys.forward = true;
  let falling = false;
  const hold = holdWhileLettingGo(bot, { locked: false }, "defend", { stop: true, shield: true }, () => new Vec3(0, 0, 0), () => falling);
  assert.equal(bot.keys.forward, true, "mid-jump: the key kept (let go, the bot drops into what it jumped)");
  assert.ok(!bot.calls.some((c) => c.startsWith("activate") || c.startsWith("look")), "no shield, no look in the air");
  (bot as unknown as { entity: { onGround: boolean } }).entity.onGround = true;
  falling = true;
  bot.emit("physicsTick");
  assert.equal(bot.keys.forward, true, "the fall break steering: its keys kept");
  assert.ok(!bot.calls.some((c) => c.startsWith("activate") || c.startsWith("look")), "its looks and bucket left to it");
  falling = false;
  bot.emit("physicsTick");
  assert.equal(bot.keys.forward, false, "on the ground, the fall break idle: stopped");
  assert.ok(bot.calls.includes("activate off"), "and the shield up");
  falling = true;
  hold.end();
  assert.ok(!bot.calls.includes("deactivate"), "the end with the fall break at work: its hands left as they are");
});
