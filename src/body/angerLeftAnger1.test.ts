// Round anger1 (docs/phases/anger1.md, angerLeft.ts): tobyclara1 run 16, an enderman made angry, lost, and back by teleport at a
// ledge over the lava. The pure parts: which endermen are kept as angry, the walk's danger while one is, the hold's release.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { ANGER_KEEP_MS, angerKnobs, angerWalkHold, angerWords, angryLeft, forgetAnger, keepAnger, nextAnger, type AngerSeen } from "./angerLeft";
import { holdWalkDanger, judgeWalkMode, updateWalkMode, walkModeOf } from "./nav";

const none = (): boolean => false;
const seen = (id: number, known: boolean, angry: boolean, dead = false): AngerSeen => ({ id, known, angry, dead });

test("anger1: an enderman known angry is kept from now; one only flagged, not known, is not taken up", () => {
  const next = nextAnger(new Map(), [seen(1, true, true), seen(2, false, true), seen(3, true, false)], none, 1000);
  assert.deepEqual([...next], [[1, 1000]]);
});

test("anger1: one kept stays while it is out of sight (run 16's 19040: lost behind the rock, back 53 s later)", () => {
  const kept = new Map([[19040, 0]]);
  // Out of the entities (teleported off) or there and not known (behind the rock): kept as it was.
  assert.deepEqual([...nextAnger(kept, [], none, 53_000)], [[19040, 0]]);
  assert.deepEqual([...nextAnger(kept, [seen(19040, false, false)], none, 53_000)], [[19040, 0]]);
  // Known angry again: kept from then.
  assert.deepEqual([...nextAnger(kept, [seen(19040, true, true)], none, 60_000)], [[19040, 60_000]]);
});

test("anger1: let go of when dead, seen calm, or ANGER_KEEP_MS after it was last known angry", () => {
  const kept = new Map([[7, 0]]);
  assert.equal(nextAnger(kept, [seen(7, true, true, true)], none, 1000).size, 0, "dead in the entities");
  assert.equal(nextAnger(kept, [], (id) => id === 7, 1000).size, 0, "its death known, gone from the entities");
  assert.equal(nextAnger(kept, [seen(7, true, false)], none, 1000).size, 0, "seen calm");
  assert.equal(nextAnger(kept, [], none, ANGER_KEEP_MS).size, 1, "at the keep's end still kept");
  assert.equal(nextAnger(kept, [], none, ANGER_KEEP_MS + 1).size, 0, "past it let go of");
});

test("anger1: the words say how many and how long ago, none when nothing is kept", () => {
  assert.equal(angerWords(new Map(), 0), null);
  assert.equal(angerWords(new Map([[1, 10_000]]), 52_400), "an enderman angry at the bot 42 s ago, not seen dead or calm since (it comes back by teleport)");
  assert.match(angerWords(new Map([[1, 10_000], [2, 30_000]]), 40_000) ?? "", /^2 endermen angry at the bot 10 s ago/);
});

test("anger1: a hold puts the walk in the danger mode with its words; 5q's own reasons come first; none, calm", () => {
  assert.deepEqual(judgeWalkMode({ health: 20, reacting: null, hostileWithin: null, held: "an enderman angry" }), { mode: "danger", why: "an enderman angry" });
  assert.deepEqual(judgeWalkMode({ health: 20, reacting: "defend", hostileWithin: null, held: "an enderman angry" }), { mode: "danger", why: "the reflex defend" });
  assert.deepEqual(judgeWalkMode({ health: 20, reacting: null, hostileWithin: null, held: null }), { mode: "calm", why: "calm" });
  assert.deepEqual(judgeWalkMode({ health: 20, reacting: null, hostileWithin: null }), { mode: "calm", why: "calm" });
});

function fakeBot(): Bot {
  const bot = new EventEmitter() as unknown as Record<string, unknown>;
  bot.entity = { position: new Vec3(0, 64, 0) };
  bot.entities = {};
  bot.health = 20;
  return bot as unknown as Bot;
}

test("anger1: holdWalkDanger holds the bot's walks in danger until it is released", () => {
  const bot = fakeBot();
  const modes: string[] = [];
  bot.on("walk_mode" as never, ((m: string) => modes.push(m)) as never);
  assert.equal(updateWalkMode(bot), "calm");
  const release = holdWalkDanger(bot, () => "held for the test");
  assert.equal(updateWalkMode(bot), "danger");
  assert.equal(walkModeOf(bot), "danger");
  release();
  assert.equal(updateWalkMode(bot), "calm");
  assert.deepEqual(modes, ["danger: held for the test", "calm: calm"]);
});

test("anger1: the hunt's hold (angerWalkHold): danger while an angry enderman is kept, its lines at the change, gone after the release", () => {
  const bot = fakeBot();
  const lines: string[] = [];
  const was = angerKnobs.walk;
  angerKnobs.walk = true;
  try {
    const release = angerWalkHold(bot, (l) => lines.push(l));
    assert.equal(updateWalkMode(bot), "calm");
    keepAnger(bot, 19040, Date.now() - 53_000);
    assert.equal(updateWalkMode(bot), "danger");
    assert.match(angryLeft(bot) ?? "", /^an enderman angry at the bot 53 s ago/);
    forgetAnger(bot);
    assert.equal(updateWalkMode(bot), "calm");
    assert.equal(lines.length, 2);
    assert.match(lines[0], /^the walks keep off deadly edges: an enderman angry at the bot 53 s ago/);
    assert.equal(lines[1], "the walks calm again: no angry enderman kept");
    // After the release a kept one holds nothing; the physics listener is gone with it.
    keepAnger(bot, 19040);
    release();
    assert.equal(updateWalkMode(bot), "calm");
    assert.equal(bot.listenerCount("physicsTick"), 0);
  } finally {
    angerKnobs.walk = was;
    forgetAnger(bot);
  }
});

test("anger1: with the knob off (the line) the hunt's hold does nothing", () => {
  const bot = fakeBot();
  const was = angerKnobs.walk;
  angerKnobs.walk = false;
  try {
    const release = angerWalkHold(bot);
    keepAnger(bot, 1);
    assert.equal(updateWalkMode(bot), "calm");
    assert.equal(bot.listenerCount("physicsTick"), 0);
    release();
  } finally {
    angerKnobs.walk = was;
    forgetAnger(bot);
  }
});
