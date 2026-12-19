// Round strike1 (docs/phases/strike1.md): tobycm1's runs 25 and 56, fights in which the bot struck nothing for seconds.
// - guarded (context.ts): an operation started for a context aborted already is cancelled (run 25: the pillar's cap dig went on
//   through the defend, its look on the ceiling, every hit held).
// - the gate (fightLook.ts hitAllowed): a look that meets a hostile mob before the box passes (run 56: a second zombie between the
//   bot and the one fought, its box round the eyes, 9.4 s with no blow).
// - the trace's lines (strikeLog.ts): a run of held hits said at HELD_SAY_MS, a fight's spell at its end.
import assert from "node:assert/strict";
import { test } from "node:test";
import { EventEmitter } from "node:events";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { installLookFirst, lookToward, toPacket } from "./aim";
import { guarded, guardedKnobs, type ActionContext } from "./context";
import { digStopKnobs, keepDigStop } from "./digStop";
import { fightLookKnobs, fightLookReport, hitAllowed, hostileBefore, settleKnobs } from "./fightLook";
import { frontBlowKnobs } from "./neutralSwing";
import { HELD_SAY_MS, STRIKE_QUIET_MS, noteHeld, noteSwing } from "./strikeLog";

test("strike1 (tobycm1 run 25): guarded cancels an operation started for a context aborted already; the knob off threw alone", async () => {
  const was = guardedKnobs.cancelAtEntry;
  try {
    for (const on of [true, false]) {
      guardedKnobs.cancelAtEntry = on;
      const controller = new AbortController();
      controller.abort("reflex defend: zombie 3.3 blocks away");
      const ctx = { signal: controller.signal } as unknown as ActionContext;
      let cancelled = 0;
      // The dig began in guarded's argument, after the abort (the pillar's equip awaited across the takeover).
      const digging = new Promise<void>(() => undefined);
      // guarded throws at once there (before its promise), as it did.
      assert.throws(() => guarded(ctx, digging, { what: "digging stone", cancel: () => (cancelled += 1) }), /stopped: reflex defend/);
      assert.equal(cancelled, on ? 1 : 0, on ? "the dig stopped" : "the line: the dig left going");
    }
    // A context that is not aborted: nothing cancelled at the start, the abort later cancels as before.
    guardedKnobs.cancelAtEntry = true;
    const controller = new AbortController();
    const ctx = { signal: controller.signal } as unknown as ActionContext;
    let cancelled = 0;
    const p = guarded(ctx, new Promise<void>(() => undefined), { what: "digging stone", cancel: () => (cancelled += 1) });
    assert.equal(cancelled, 0);
    controller.abort("later");
    await assert.rejects(() => p, /stopped: later/);
    assert.equal(cancelled, 1);
  } finally {
    guardedKnobs.cancelAtEntry = was;
  }
});

/** A bot at (0.5, 64, 0.5) facing east (+x) whose look the server has is written (aim.ts's hook), and the mobs in `entities`. */
function fightBot(entities: Record<number, unknown>): Bot {
  const bot = Object.assign(new EventEmitter(), {
    entity: { id: 1, position: new Vec3(0.5, 64, 0.5), yaw: 0, pitch: 0, height: 1.8, eyeHeight: 1.62 },
    _client: { write: () => undefined },
    blockAt: () => ({ name: "air", shapes: [], getProperties: () => ({}) }),
    world: { raycast: () => null },
    entities,
    players: {},
    registry: { blocksByName: {} }
  }) as unknown as Bot;
  installLookFirst(bot);
  return bot;
}

function zombie(id: number, x: number): Entity {
  return { id, name: "zombie", type: "hostile", position: new Vec3(x, 64, 0.5), width: 0.6, height: 1.95, isValid: true, metadata: [] } as unknown as Entity;
}

function lookAt(bot: Bot, point: Vec3): void {
  const eyes = new Vec3(0.5, 65.62, 0.5);
  (bot as unknown as { _client: { write: (n: string, p: Record<string, unknown>) => void } })._client.write("position_look", { x: 0.5, y: 64, z: 0.5, ...toPacket(lookToward(eyes, point)) });
}

test("strike1 (tobycm1 run 25): the stop hook stays past mineflayer's own stop of each dig; the knob off lost it at the first dig", () => {
  const was = digStopKnobs.kept;
  try {
    for (const kept of [true, false]) {
      digStopKnobs.kept = kept;
      const calls: string[] = [];
      // mineflayer's digging plugin: a no-op at the start, its own stop put on the bot at each dig's start, a no-op again.
      const bot = { stopDigging: () => calls.push("noop") } as unknown as Bot & { stopDigging: () => void };
      keepDigStop(bot, () => calls.push("hook"));
      bot.stopDigging();
      assert.deepEqual(calls, ["hook", "noop"], "before the first dig: the hook, then mineflayer's no-op");
      calls.length = 0;
      bot.stopDigging = () => calls.push("dig 1's stop");
      bot.stopDigging();
      bot.stopDigging = () => calls.push("noop again");
      bot.stopDigging();
      assert.deepEqual(calls, kept ? ["hook", "dig 1's stop", "hook", "noop again"] : ["dig 1's stop", "noop again"], `kept ${kept}`);
    }
  } finally {
    digStopKnobs.kept = was;
  }
});

test("strike1 (tobycm1 run 56): a look that meets a hostile zombie before the box passes the gate (the blow goes to it); the knob off held it", () => {
  // Run 56 at 1199.5: the bot at x -259.42, the zombie fought 0.85 east, the second one 0.3 east, its box round the bot's eyes.
  const far = zombie(9267, 1.35);
  const near = zombie(9268, 0.8);
  const bot = fightBot({ 9267: far, 9268: near });
  lookAt(bot, new Vec3(1.35, 65.62, 0.5));
  const was = { ...fightLookKnobs };
  const settleWas = settleKnobs.strikeOnBox;
  try {
    fightLookKnobs.unknown = true;
    fightLookKnobs.front = true;
    // settle1: xh2's settling asked (the line), as when this test was written.
    settleKnobs.strikeOnBox = false;
    assert.equal(hostileBefore(bot, far)?.id, 9268, "the near zombie holds the eyes: the game's pick takes it");
    const r = fightLookReport(bot);
    // Through the look; the settling (too few ticks here) still holds it.
    assert.equal(hitAllowed(bot, far), false);
    assert.equal(r.front, 1);
    assert.equal(r.heldUnsettled, 1);
    assert.equal(r.heldOff, 0);
    fightLookKnobs.front = false;
    assert.equal(hitAllowed(bot, far), false);
    assert.equal(r.heldOff, 1, "the line: held, the look not on the box");
    // Before it, not round the eyes: the same.
    fightLookKnobs.front = true;
    near.position = new Vec3(1.95, 64, 0.5);
    far.position = new Vec3(2.9, 64, 0.5);
    lookAt(bot, new Vec3(2.9, 65.62, 0.5));
    assert.equal(hostileBefore(bot, far)?.id, 9268);
    // A look past both (no box of the target on it, the one in front not round the eyes): none.
    lookAt(bot, new Vec3(0.5, 65.62, 3));
    assert.equal(hostileBefore(bot, far), null);
  } finally {
    Object.assign(fightLookKnobs, was);
    settleKnobs.strikeOnBox = settleWas;
  }
});

test("strike1: a peaceful mob before the box still holds the hit, and so does 28a2's rule off (the blow went past it then)", () => {
  const far = zombie(9267, 2.9);
  const cow = { id: 50, name: "cow", type: "animal", position: new Vec3(1.95, 64, 0.5), width: 0.9, height: 1.4, isValid: true, metadata: [] } as unknown as Entity;
  const bot = fightBot({ 9267: far, 50: cow });
  lookAt(bot, new Vec3(2.9, 64.7, 0.5));
  assert.equal(hostileBefore(bot, far), null, "a cow: no blow for it");
  const near = zombie(9268, 1.95);
  const bot2 = fightBot({ 9267: far, 9268: near });
  lookAt(bot2, new Vec3(2.9, 65.62, 0.5));
  const was = frontBlowKnobs.on;
  try {
    frontBlowKnobs.on = false;
    assert.equal(hostileBefore(bot2, far), null);
  } finally {
    frontBlowKnobs.on = was;
  }
});

test("strike1: the trace's lines, a run of held hits said at HELD_SAY_MS and the fight's spell at its end", () => {
  const bot = new EventEmitter() as unknown as Bot;
  const lines: Array<Record<string, unknown>> = [];
  (bot as unknown as EventEmitter).on("strike", (d: Record<string, unknown>) => lines.push(d));
  const far = zombie(9267, 1.35);
  const near = zombie(9268, 0.8);
  const t0 = 1_000_000;
  noteSwing(bot, far, far, t0);
  let t = t0 + 50;
  for (; t < t0 + 50 + HELD_SAY_MS + 100; t += 50) noteHeld(bot, far, "off", () => "the look the server has meets zombie #9268 (hostile) round the eyes first", t);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].what, "held");
  assert.match(String(lines[0].why), /zombie #9268/);
  noteSwing(bot, far, near, t);
  // A death ends the spell at once, with its counts.
  (bot as unknown as EventEmitter).emit("death");
  assert.equal(lines.length, 2);
  const spell = lines[1];
  assert.equal(spell.what, "spell");
  assert.equal(spell.target, "zombie #9267");
  assert.equal(spell.swings, 2);
  assert.deepEqual(spell.onto, { "zombie #9268": 1 });
  assert.ok((spell.held as { off: number }).off >= HELD_SAY_MS / 50);
  assert.ok(Number(spell.longestHeldMs) >= HELD_SAY_MS);
  assert.equal(spell.ended, "death or disconnect");
  assert.ok(STRIKE_QUIET_MS > HELD_SAY_MS);
});
