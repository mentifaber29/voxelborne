// Round mount4 (mount.ts; docs/phases/mount4.md): mc.mount puts a saddle the bot carries on a tame horse first. The pure
// halves: when (saddleFirst), tame as the client is told it (the flags byte, found by the entry's name in the game's data),
// and the lines the model reads on a bare horse. The click itself is the server test's (saddleMount4.itest.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { mountKnobs, ridingFact, ridingLine, saddleFirst, tameFlag, tameOf, type SaddleCase } from "./mount";

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("minecraft-data")("1.21.11");
/* eslint-enable @typescript-eslint/no-require-imports */

const TAME_BARE: SaddleCase = { name: "horse", tame: true, baby: false, saddled: false, others: 0, carried: 1 };

test("mount4: a saddle goes on first only where the game puts one on: tame, grown, bare, ridden by nobody else, one carried", () => {
  assert.equal(saddleFirst(TAME_BARE), true);
  assert.equal(saddleFirst({ ...TAME_BARE, name: "donkey" }), true);
  assert.equal(saddleFirst({ ...TAME_BARE, name: "mule" }), true);
  assert.equal(saddleFirst({ ...TAME_BARE, tame: false }), false, "one that is not tame would only rear");
  assert.equal(saddleFirst({ ...TAME_BARE, baby: true }), false);
  assert.equal(saddleFirst({ ...TAME_BARE, saddled: true }), false, "it has one");
  assert.equal(saddleFirst({ ...TAME_BARE, others: 1 }), false, "a ridden horse takes none by a click");
  assert.equal(saddleFirst({ ...TAME_BARE, carried: 0 }), false);
  for (const name of ["pig", "strider", "camel", "llama", "skeleton_horse", "oak_boat", "minecart"]) {
    assert.equal(saddleFirst({ ...TAME_BARE, name }), false, `${name}: not built`);
  }
  mountKnobs.saddle = false;
  try {
    assert.equal(saddleFirst(TAME_BARE), false, "the knob off: the line before the round");
  } finally {
    mountKnobs.saddle = true;
  }
});

test("mount4: tame is bit 0x02 of the flags byte; a byte never told is the default 0, not tame", () => {
  assert.equal(tameFlag(2), true);
  assert.equal(tameFlag(0x02 | 0x08 | 0x40), true, "tame among other flags (bred, mouth open)");
  assert.equal(tameFlag(0), false);
  assert.equal(tameFlag(0x08 | 0x10), false);
  assert.equal(tameFlag(undefined), false);
  assert.equal(tameFlag(null), false);
  assert.equal(tameFlag("2"), false);
});

test("mount4: the flags entry is found by its name in the game's data, for a horse, a donkey and a mule", () => {
  const bot = { registry } as unknown as Bot;
  for (const name of ["horse", "donkey", "mule"]) {
    const keys: string[] = registry.entitiesByName[name].metadataKeys;
    const index = keys.indexOf("flags");
    assert.ok(index >= 0, `${name} has a flags entry`);
    const metadata: unknown[] = [];
    metadata[index] = 2;
    assert.equal(tameOf(bot, { name, metadata } as unknown as Entity), true, `${name} tame`);
    metadata[index] = 0;
    assert.equal(tameOf(bot, { name, metadata } as unknown as Entity), false);
    assert.equal(tameOf(bot, { name, metadata: [] } as unknown as Entity), false, "nothing told");
    // The entry before it is another one's (the baby flag): never read for tame.
    const other: unknown[] = [];
    other[index - 1] = 2;
    assert.equal(tameOf(bot, { name, metadata: other } as unknown as Entity), false);
  }
  assert.equal(tameOf(bot, { name: "pig", metadata: [2, 2, 2] } as unknown as Entity), false, "an animal with no such entry");
  assert.equal(tameOf(bot, { metadata: [] } as unknown as Entity), false, "an entity with no name");
});

test("mount4: on a bare horse the model reads what it lacks and what puts it on; with the knob off the lines of before", () => {
  const horse = { vehicle: "horse", id: 9, with: [], first: true };
  assert.match(ridingLine(horse), /cannot steer: it carries no saddle and moves only by itself \(mc\.mount\(9\) puts a saddle you carry on it once it is tame\)\. mc\.dismount\(\) gets off/);
  assert.match(ridingFact(horse), /; it carries no saddle, so nobody steers it \(you cannot\)$/);
  // What is not saddled here keeps its line: a cart, a pig, a second seat.
  assert.match(ridingLine({ vehicle: "minecart", id: 7, with: [], first: true }), /cannot steer: it moves only by itself\. mc\.dismount/);
  assert.match(ridingLine({ vehicle: "pig", id: 7, with: [], first: true }), /cannot steer: it moves only by itself\. mc\.dismount/);
  assert.doesNotMatch(ridingLine({ vehicle: "horse", id: 9, with: ["Ada"], first: false }), /saddle/);
  assert.doesNotMatch(ridingLine({ vehicle: "horse", id: 9, with: [], first: true, steer: "ride" }), /carries no saddle/);
  mountKnobs.saddle = false;
  try {
    assert.equal(ridingLine(horse), "Riding: horse (entity 9); you have its first seat and cannot steer: it moves only by itself. mc.dismount() gets off; so does every action but wait, eat, equip and chat.");
    assert.equal(ridingFact(horse), "you sit in or on the horse (entity 9); nobody steers it (you cannot)");
  } finally {
    mountKnobs.saddle = true;
  }
});
