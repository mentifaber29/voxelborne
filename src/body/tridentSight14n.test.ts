// Round 14n (tridentSight.ts): the drowned whose trident turns the rest after a flight into the way below, and when, pure.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { EntityInfo } from "./observe";
import { BELOW_AGAIN_MS, TRIDENT_SIGHT, belowFromRest, noteTridentBelow, throwsAtBot, tridentAtBot, tridentBelow, tridentBelowQuietUntil, tridentBelowUnderWay, tridentSightKnobs, tridentThrower } from "./tridentSight";

const drowned = (over: Partial<{ distance: number; trident: boolean; seesBot: boolean; name: string }> = {}) => ({ name: "drowned", distance: 14, trident: true, seesBot: true, ...over });

/** With the knob set to `on` for `run`, then back as it was. */
function withKnob(on: boolean, run: () => void): void {
  const was = tridentSightKnobs.below;
  try {
    tridentSightKnobs.below = on;
    run();
  } finally {
    tridentSightKnobs.below = was;
  }
}

test("a drowned throws at the bot: a trident in its hand, its eyes on the bot, within TRIDENT_SIGHT, while it goes after the bot", () => {
  assert.equal(tridentAtBot(drowned(), true), true, "z14a-s1's at the rest: about 14 off, in sight, at night");
  assert.equal(tridentAtBot(drowned({ distance: TRIDENT_SIGHT }), true), true, "at the edge of the sight");
  assert.equal(tridentAtBot(drowned({ distance: TRIDENT_SIGHT + 0.1 }), true), false, "beyond it");
  assert.equal(tridentAtBot(drowned({ trident: false }), true), false, "no trident: a zombie's kind");
  assert.equal(tridentAtBot(drowned({ seesBot: false }), true), false, "a block between: no throw");
  assert.equal(tridentAtBot(drowned(), false), false, "by day with the bot on land it does not go after the bot");
  assert.equal(tridentAtBot(drowned({ name: "zombie" }), true), false, "a drowned only");
});

/** A client's view: the bot on land at the origin, one drowned `at` (with a trident or not), the ray `blocked` or not. */
function view(at: { x: number; z: number }, opts: { trident?: boolean; day?: boolean; blocked?: boolean } = {}): { bot: Bot; info: EntityInfo } {
  const position = new Vec3(at.x, 64, at.z);
  const entity = { id: 7, name: "drowned", position, height: 1.95, equipment: [opts.trident === false ? null : { name: "trident" }] };
  const bot = {
    entity: { position: new Vec3(0.5, 64, 0.5) },
    entities: { 7: entity },
    world: { raycast: () => (opts.blocked ? { name: "stone" } : null) },
    time: { isDay: !!opts.day },
    isRaining: false,
    blockAt: () => null
  } as unknown as Bot;
  const info = { id: 7, name: "drowned", kind: "hostile", position: { x: at.x, y: 64, z: at.z }, distance: Math.hypot(at.x - 0.5, at.z - 0.5) } as unknown as EntityInfo;
  return { bot, info };
}

test("the client's read: the run's drowned 14 off at night, in sight, throws; by day, behind a block, with no trident or 30 off not", () => {
  const run = view({ x: -14, z: 2 });
  assert.equal(throwsAtBot(run.bot, run.info), true);
  for (const opts of [{ day: true }, { blocked: true }, { trident: false }]) {
    const v = view({ x: -14, z: 2 }, opts);
    assert.equal(throwsAtBot(v.bot, v.info), false, JSON.stringify(opts));
  }
  const far = view({ x: -30, z: 2 });
  assert.equal(throwsAtBot(far.bot, far.info), false, "30 off");
});

test("the rest's read: the thrower with the knob on, none with it off (the line's rest)", () => {
  const v = view({ x: -10, z: 0 });
  withKnob(true, () => assert.equal(tridentThrower(v.bot, [v.info])?.id, 7));
  withKnob(false, () => assert.equal(tridentThrower(v.bot, [v.info]), undefined));
});

test("below in place of the rest: at night at the surface, a pickaxe, none at hand, not right after one that did not get there", () => {
  const now = 1_000_000;
  const ok = { night: true, pickaxe: true, atHand: 0, now, quietUntil: 0 };
  withKnob(true, () => {
    assert.equal(tridentBelow(ok), true, "z14a-s1 at the rest: midnight, 3 stone pickaxes, the zombie 14 behind");
    assert.equal(tridentBelow({ ...ok, night: false }), false, "by day, or below ground already: the rest as before");
    assert.equal(tridentBelow({ ...ok, pickaxe: false }), false, "no pickaxe: no shaft");
    assert.equal(tridentBelow({ ...ok, atHand: 1 }), false, "one at hand: fought or fled first");
    assert.equal(tridentBelow({ ...ok, quietUntil: now + 1 }), false, "a way below that did not get there just now");
  });
  withKnob(false, () => assert.equal(tridentBelow(ok), false, "the knob off: the line"));
});

test("a way below that did not get there keeps the next one off for BELOW_AGAIN_MS; one that sealed does not", () => {
  const bot = {} as Bot;
  noteTridentBelow(bot, "dug 3 down at (1, 60, 1) to (1, 57, 1), 1 cobblestone over the head: out of their reach and sight; below ground now", 0);
  assert.equal(tridentBelowQuietUntil(bot), 0, "sealed: no quiet");
  noteTridentBelow(bot, "no shaft down at (1, 60, 1) (could not dig down one block)", 5000);
  assert.equal(tridentBelowQuietUntil(bot), 5000 + BELOW_AGAIN_MS);
  noteTridentBelow(bot, "first the flight: ...; one at hand still: fought first, then below", 6000);
  assert.equal(tridentBelowQuietUntil(bot), 6000 + BELOW_AGAIN_MS, "one at hand: none dug, the quiet too");
});

test("the way below from a rest is under way while it runs (no settle cut for the next program), and not after, thrown or not", async () => {
  const bot = {} as Bot;
  assert.equal(tridentBelowUnderWay(bot), false);
  const words = await belowFromRest(bot, async () => {
    assert.equal(tridentBelowUnderWay(bot), true);
    return "dug 3 down";
  });
  assert.equal(words, "dug 3 down");
  assert.equal(tridentBelowUnderWay(bot), false);
  await assert.rejects(belowFromRest(bot, async () => {
    throw new Error("aborted");
  }));
  assert.equal(tridentBelowUnderWay(bot), false);
});
