// sync1 (docs/phases/sync1.md): what the body does now by itself, one line for the model (bodyNow.ts). The readers of the
// reaction of before (reactingOf, reactionGround: boatEdge, combat, crafting, fightEdge, gatherSurface, lavaBridge, lavaGuard,
// nav, eval/hits, ...) get what they got; the three kinds and their order; the words; the knob.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { bodyNowKnobs, bodyNowLine, bodyNowOf, bodyNowSaid, routineDoing, stepDoing } from "./bodyNow";
import { shelterAt } from "./shelterHole";
import { reactingOf, reactionGround, reactionOf, setReacting } from "./reacting";

/** A bot as far as these read it: a key, and where its feet are. */
const botAt = (x: number, y: number, z: number): Bot => ({ entity: { position: { x, y, z } } }) as unknown as Bot;

afterEach(() => {
  bodyNowKnobs.said = true;
});

test("sync1: reactingOf and reactionGround answer as before, whether the setter says why and the limit or not", () => {
  const bot = botAt(0.5, 64, 0.5);
  for (const said of [undefined, { why: "zombie 2 blocks away", limitMs: 25_000 }]) {
    setReacting(bot, "flee", null, said);
    assert.equal(reactingOf(bot), "flee");
    assert.equal(reactionGround(bot), null);
    setReacting(bot, "break_off", 64, said);
    assert.equal(reactingOf(bot), "break_off");
    assert.equal(reactionGround(bot), 64);
    setReacting(bot, null);
    assert.equal(reactingOf(bot), null);
    assert.equal(reactionGround(bot), null);
    assert.equal(reactionOf(bot), null);
  }
  // The two-argument form of before (the tests' and the reflexes' of before): no why, no start, no limit.
  setReacting(bot, "defend");
  assert.deepEqual(reactionOf(bot), { name: "defend", why: null, since: null, limitMs: null });
  setReacting(bot, null);
});

test("sync1: a reaction set with why and limit has its start", () => {
  const bot = botAt(0.5, 64, 0.5);
  const t0 = Date.now();
  setReacting(bot, "sleep", 70, { why: "night at the surface", limitMs: 75_000 });
  const r = reactionOf(bot);
  assert.equal(r?.why, "night at the surface");
  assert.equal(r?.limitMs, 75_000);
  assert.ok(r?.since !== null && r !== null && r.since >= t0 && r.since <= Date.now());
  setReacting(bot, null);
});

test("sync1: none, the night hole only while in it, a step over the hole, a reaction over a step (the step named as cut)", () => {
  const bot = botAt(124.5, 61, 28.5);
  assert.equal(bodyNowOf(bot), null);
  shelterAt(bot, { x: 124, y: 61, z: 28 });
  assert.deepEqual(bodyNowOf(bot), { kind: "shelter", hole: { x: 124, y: 61, z: 28 } });
  // Out of the hole (a flight, a walk of an order): nothing, though the routine has not yet seen it.
  const away = botAt(130.5, 64, 28.5);
  shelterAt(away, { x: 124, y: 61, z: 28 });
  assert.equal(bodyNowOf(away), null);
  shelterAt(away, null);

  let carried = 157;
  const over = stepDoing(bot, { call: "mc.enterPortal", words: () => `mining (${carried} carried now)`, limitMs: 300_000, ends: "then it steps in" });
  const step = bodyNowOf(bot);
  assert.equal(step?.kind, "step");
  assert.equal(step?.kind === "step" ? step.words : "", "mining (157 carried now)");
  carried = 160;
  assert.equal((bodyNowOf(bot) as { words: string }).words, "mining (160 carried now)", "the step's words read each time");

  setReacting(bot, "defend", 61, { why: "silverfish 2 blocks away", limitMs: 25_000 });
  const reaction = bodyNowOf(bot);
  assert.equal(reaction?.kind, "reaction");
  assert.deepEqual(reaction?.kind === "reaction" ? reaction.cut : null, { call: "mc.enterPortal", words: "mining (160 carried now)" });
  over();
  assert.equal(bodyNowOf(bot)?.kind, "reaction");
  assert.equal((bodyNowOf(bot) as { cut?: unknown }).cut, undefined, "the step over: the reaction alone");
  setReacting(bot, null);
  assert.equal(bodyNowOf(bot)?.kind, "shelter");
  shelterAt(bot, null);
  assert.equal(bodyNowOf(bot), null);
});

test("sync1: a step's end takes only its own entry away", () => {
  const bot = botAt(0.5, 64, 0.5);
  const first = stepDoing(bot, { call: "mc.enterPortal", words: () => "first", limitMs: null, ends: null });
  const second = stepDoing(bot, { call: "mc.enterPortal", words: () => "second", limitMs: null, ends: null });
  first();
  assert.equal((bodyNowOf(bot) as { words: string }).words, "second");
  second();
  assert.equal(bodyNowOf(bot), null);
});

test("sync1: the words of the kinds", () => {
  const now = 1_000_000;
  assert.equal(
    bodyNowLine({ kind: "reaction", name: "defend", why: "silverfish 2 blocks away", since: now - 3_200, limitMs: 25_000 }, now),
    "Your body now, by itself: the reflex defend (silverfish 2 blocks away), 3 s so far of at most 25 s; a program starts once it has let go."
  );
  assert.equal(
    bodyNowLine({ kind: "reaction", name: "defend", why: null, since: null, limitMs: null }, now),
    "Your body now, by itself: the reflex defend; a program starts once it has let go."
  );
  assert.equal(
    bodyNowLine({ kind: "reaction", name: "defend", why: "silverfish 2 blocks away", since: now, limitMs: 25_000, cut: { call: "mc.enterPortal", words: "mining the stone bricks (160 carried now)" } }, now),
    "Your body now, by itself: the reflex defend (silverfish 2 blocks away), 0 s so far of at most 25 s; a program starts once it has let go. It cut mc.enterPortal, which was mining the stone bricks (160 carried now)."
  );
  assert.equal(
    bodyNowLine({ kind: "step", call: "mc.enterPortal", words: "mining the stronghold's stone bricks", since: now - 61_000, limitMs: 300_000, ends: "then it steps in" }, now),
    "Your body now, inside mc.enterPortal: mining the stronghold's stone bricks, 61 s so far of at most 300 s; then it steps in."
  );
  assert.equal(
    bodyNowLine({ kind: "shelter", hole: { x: 124, y: 61, z: 28 } }, now),
    "Your body now, by itself: in the hole it dug for the night while you wait for a task, at (124, 61, 28), three below the ground with a block over its head, until the morning; a task or an order takes it out at once."
  );
  // A long reason is clipped.
  assert.match(bodyNowLine({ kind: "reaction", name: "flee", why: "x".repeat(300), since: null, limitMs: null }, now), /\(x{200}\.\.\.\)/);
});

// The round's game check (w24-night-hole-chat, 2026-12-11): asked while the idle routine's dig-in program ran, the facts
// said "doing: nothing" and the answer was "I'm not doing anything right now"; the routine's program is named while it runs.
test("sync1: a routine of the waiting while its program runs, under a reaction and a step, over the hole it ends in", () => {
  const now = 1_000_000;
  const bot = botAt(124.5, 64, 28.5);
  const over = routineDoing(bot, "digging itself in for the night (a spot near, three down, a block over its head)");
  const d = bodyNowOf(bot);
  assert.equal(d?.kind, "routine");
  assert.equal(
    bodyNowLine({ kind: "routine", words: "digging itself in for the night (a spot near, three down, a block over its head)", since: now - 4_400 }, now),
    "Your body now, by itself: digging itself in for the night (a spot near, three down, a block over its head) while you wait for a task, 4 s so far; a task or an order stops it at once."
  );
  // A reaction and a step come first; the hole once the routine's program is over.
  setReacting(bot, "defend", null, { why: "zombie 3 blocks away", limitMs: 25_000 });
  assert.equal(bodyNowOf(bot)?.kind, "reaction");
  setReacting(bot, null);
  const step = stepDoing(bot, { call: "mc.enterPortal", words: () => "x", limitMs: null, ends: null });
  assert.equal(bodyNowOf(bot)?.kind, "step");
  step();
  bot.entity.position.y = 61;
  shelterAt(bot, { x: 124, y: 61, z: 28 });
  assert.equal(bodyNowOf(bot)?.kind, "routine");
  // Ending an older routine leaves a newer one.
  const newer = routineDoing(bot, "coming out of the hole it dug for the night, as the morning has come");
  over();
  assert.equal((bodyNowOf(bot) as { words: string }).words, "coming out of the hole it dug for the night, as the morning has come");
  newer();
  assert.equal(bodyNowOf(bot)?.kind, "shelter");
  shelterAt(bot, null);
  assert.equal(bodyNowOf(bot), null);
});

test("sync1: the knob off says nothing (the line before sync1)", () => {
  const bot = botAt(0.5, 64, 0.5);
  setReacting(bot, "sleep", null, { why: "night", limitMs: 75_000 });
  assert.match(bodyNowSaid(bot) ?? "", /^Your body now, by itself: the reflex sleep \(night\)/);
  bodyNowKnobs.said = false;
  assert.equal(bodyNowSaid(bot), null);
  setReacting(bot, null);
  bodyNowKnobs.said = true;
  assert.equal(bodyNowSaid(bot), null, "nothing done, nothing said");
});
