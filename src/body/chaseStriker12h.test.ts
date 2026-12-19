// Round 12h (docs/phases/12h.md, chaseStriker.ts): the chase's striker. z11h-s1's mc.attack on #18129 held the bot 27 s in
// the spawner room's corner while #18130 (0.5 off) and #18037 (1.7 off) punched it five times from behind the shield; the
// rule fights first the one at hand whose own blow landed within 3 s.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { STRIKER_FIGHT_MS, STRUCK_WITHIN_MS, blowOf, blowsOn, strikerFirst, watchBlows } from "./chaseStriker";

const BOT = 9000;

test("a blow is the mob's own hit: its cause the direct source, not its fireball or arrow (12h)", () => {
  assert.equal(STRUCK_WITHIN_MS, 3000);
  assert.equal(STRIKER_FIGHT_MS, 15000);
  // z11h-s1 at -34.5 s: #18130's punch (mob_attack, the blaze both cause and direct; the packet's ids one up).
  assert.equal(blowOf({ entityId: BOT, sourceCauseId: 18131, sourceDirectId: 18131 }, BOT), 18130);
  // A cause with no direct id given: a blow.
  assert.equal(blowOf({ entityId: BOT, sourceCauseId: 18038 }, BOT), 18037);
  // -11.1 s: #18037's fireball (#18187 the direct source): no blow.
  assert.equal(blowOf({ entityId: BOT, sourceCauseId: 18038, sourceDirectId: 18188 }, BOT), null);
  // The fire's own ticks (on_fire, in_fire) name no cause.
  assert.equal(blowOf({ entityId: BOT, sourceCauseId: 0, sourceDirectId: 0 }, BOT), null);
  assert.equal(blowOf({ entityId: BOT }, BOT), null);
  // Another entity hurt (a blaze the bot struck), or the bot's own doing: none of the chase's.
  assert.equal(blowOf({ entityId: 18130, sourceCauseId: BOT + 1, sourceDirectId: BOT + 1 }, BOT), null);
  assert.equal(blowOf({ entityId: BOT, sourceCauseId: BOT + 1, sourceDirectId: BOT + 1 }, BOT), null);
});

test("the striker: the last one whose blow landed within 3 s and that can be fought now (12h)", () => {
  const now = 100_000;
  const all = (): boolean => true;
  // z11h-s1's punches: #18130 at -34.5, #18037 at -29.4 (then -21.3, -20.4, -12.4): at -29 s #18037 is the one.
  const blows = [
    { id: 18130, t: now - 5100 },
    { id: 18037, t: now - 400 }
  ];
  assert.equal(strikerFirst(blows, now, all), 18037);
  // Out of reach (gone over the wall, dead): the one before it, if its blow is recent enough.
  assert.equal(strikerFirst(blows, now, (id) => id !== 18037), null, "#18130's blow is 5.1 s old");
  assert.equal(strikerFirst([{ id: 18130, t: now - 2500 }, { id: 18037, t: now - 400 }], now, (id) => id !== 18037), 18130);
  // No blow within 3 s: no striker (the chase as before).
  assert.equal(strikerFirst([{ id: 18130, t: now - STRUCK_WITHIN_MS - 1 }], now, all), null);
  assert.equal(strikerFirst([], now, all), null);
  // Exactly 3 s: still one.
  assert.equal(strikerFirst([{ id: 18130, t: now - STRUCK_WITHIN_MS }], now, all), 18130);
  // Each mob asked once, the newest blow first.
  const asked: number[] = [];
  strikerFirst([{ id: 1, t: now - 900 }, { id: 2, t: now - 800 }, { id: 1, t: now - 100 }], now, (id) => {
    asked.push(id);
    return false;
  });
  assert.deepEqual(asked, [1, 2]);
});

test("the blows on the bot noted from its damage events, kept 10 s, cleared at its death (12h)", () => {
  const client = new EventEmitter();
  const bot = Object.assign(new EventEmitter(), { _client: client, entity: { id: BOT } });
  watchBlows(bot as never);
  watchBlows(bot as never);
  const t0 = Date.now();
  client.emit("damage_event", { entityId: BOT, sourceCauseId: 18131, sourceDirectId: 18131 });
  client.emit("damage_event", { entityId: BOT, sourceCauseId: 18038, sourceDirectId: 18188 });
  client.emit("damage_event", { entityId: 18130, sourceCauseId: BOT + 1, sourceDirectId: BOT + 1 });
  client.emit("damage_event", { entityId: BOT, sourceCauseId: 18038, sourceDirectId: 18038 });
  const noted = blowsOn(bot as never);
  assert.deepEqual(noted.map((b) => b.id), [18130, 18037], "the two punches, once each (watched once), not the fireball nor the bot's own hit");
  assert.ok(noted.every((b) => b.t >= t0 && b.t <= Date.now()));
  assert.equal(strikerFirst(noted, Date.now(), () => true), 18037);
  bot.emit("death");
  assert.equal(blowsOn(bot as never).length, 0);
  // A bot never watched has none.
  assert.equal(blowsOn(new EventEmitter() as never).length, 0);
});
