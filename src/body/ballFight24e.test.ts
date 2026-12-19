// Round 24e (docs/phases/24e.md): z24b's death (snap-0fa94fb2, 355.1 min, the Nether, "doomed to fall by Ghast"). The model's
// program called mc.attack on the seventh fireball, already sent back by the body's hit and flying off: the chase held the fight's
// flag and the hand for 2.35 s and turned the bot away from the ghast, and the eighth fireball came unanswered and pushed the bot off
// the end of its netherrack bridge (y 64, 26 over the soul sand). Here, offline: ballFight.ts's pure parts (mc.attack refuses a
// fight at a ghast's fireball the bot sent back) and the place (the fixture 24e-z24b-shelf, read offline from the death world's
// region file; the stand's floor and the cover the last burst took laid again): its stand over a deadly edge under a burst's push.
// The attack's refusal on the server: ballFight24e.itest.ts.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { SENT_BACK_WORDS, ballFightKnobs, ballSentBack, sentBackRefusal } from "./ballFight";
import { pushCarriesOver } from "./fightEdge";
import { readSite, siteLookup } from "./testing/siteFixture";

const knobsWere = { ...ballFightKnobs };
afterEach(() => {
  Object.assign(ballFightKnobs, knobsWere);
});

test("24e sentBackRefusal: a ghast's fireball the bot sent back is refused with its words, the knob on; anything else is fought", () => {
  assert.equal(ballFightKnobs.sentBack, true, "on by default");
  assert.equal(sentBackRefusal("fireball", true), SENT_BACK_WORDS, "z24b's: the seventh, sent back, flying off");
  assert.equal(sentBackRefusal("fireball", false), null, "a ghast's fireball not sent back by the bot (one coming at it): fought as before");
  assert.equal(sentBackRefusal("small_fireball", true), null, "a blaze's: not this rule");
  assert.equal(sentBackRefusal("ghast", true), null);
  assert.equal(sentBackRefusal(undefined, true), null);
  assert.equal(sentBackRefusal("fireball", true, false), null, "the knob off: the line, the fight at it");
  ballFightKnobs.sentBack = false;
  assert.equal(sentBackRefusal("fireball", true), null, "the knob read at the call");
});

test("24e the words: mc.attack's refusal says there is nothing to hit and who answers the next shot", () => {
  assert.match(SENT_BACK_WORDS, /sent back by the bot's own hit/);
  assert.match(SENT_BACK_WORDS, /nothing to hit/);
  assert.match(SENT_BACK_WORDS, /hit back or dodged by the body itself/);
});

test("24e ballSentBack: a fireball the bot did not send back, and any other target, are fought (null)", () => {
  const bot = {} as Bot;
  assert.equal(ballSentBack(bot, { id: 44623, name: "fireball" }), null);
  assert.equal(ballSentBack(bot, { id: 44506, name: "ghast" }), null);
  assert.equal(ballSentBack(bot, { id: 7, name: "wither_skeleton" }), null);
});

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromString(state: string, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */
const NETHERRACK = BlockFor.fromString("minecraft:netherrack", 0);
const AIR = BlockFor.fromString("minecraft:air", 0);
const SHELF = siteLookup(readSite("24e-z24b-shelf"));
/** What the last burst took (the trace: the walk's bridge step placed the stand at 21295 s, the model's cover at 21299.9 s). */
const TAKEN = new Set(["205,64,-408", "204,65,-407"]);
const PLACE = (p: Vec3): Block => {
  const c = p.floored();
  if (TAKEN.has(`${c.x},${c.y},${c.z}`)) return NETHERRACK;
  const b = SHELF(c) as unknown as Block | null;
  return !b || /fire/.test(b.name) ? AIR : b;
};
/** The run's stand (the fall's start, its ticks) and the ghast at the burst (the hurt's cause), its eyes 2.6 over its feet. */
const STAND = { x: 205.6, y: 65, z: -407.6 };
const GHAST = { x: 192.6, y: 60.2, z: -437 };
const EYES = new Vec3(GHAST.x, GHAST.y + 2.6, GHAST.z);

test("24e the place: the stand on the bridge's end, the push of a burst from the ghast carries the bot over its side within 3 (26 down onto the soul sand)", () => {
  assert.equal(PLACE(new Vec3(205, 64, -408)).name, "netherrack");
  assert.equal(PLACE(new Vec3(205, 64, -407)).name, "netherrack");
  assert.equal(PLACE(new Vec3(206, 64, -407)).name, "air");
  assert.equal(pushCarriesOver(PLACE, STAND, { x: STAND.x - EYES.x, z: STAND.z - EYES.z }, 20), true);
});
