// 21h (docs/phases/21h.md): the world's identity as the client is sent it: the hashed seed and the age.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { hashedSeedOf, longHex, longNumber, packetHashedSeed, seedNumber, waitWorldSeen, watchWorldSeen, worldSeenOf } from "./worldSeen";

test("21h: the hashed seed of mcagent-eval is the one server 5 sent at every join (19j4: [-1246737360, -2002244533])", () => {
  assert.equal(longHex([-1246737360, -2002244533]), "b5b04c3088a82c4b");
  assert.equal(hashedSeedOf("mcagent-eval"), "b5b04c3088a82c4b");
});

test("21h: a level-seed as the game reads it: empty is a random world, a number as it is, a word by its hashCode", () => {
  assert.equal(seedNumber(""), null);
  assert.equal(seedNumber("   "), null);
  assert.equal(hashedSeedOf(""), null);
  assert.equal(seedNumber("42"), 42n);
  assert.equal(seedNumber("+42"), 42n);
  assert.equal(seedNumber(" -7 "), -7n);
  assert.equal(seedNumber("-9223372036854775808"), -(2n ** 63n));
  // Past a long's range a number is a word to the game: its hashCode.
  assert.equal(seedNumber("9223372036854775808"), BigInt(-1773151197));
  // Java's "a".hashCode() is 97.
  assert.equal(seedNumber("a"), 97n);
  assert.equal(hashedSeedOf("42"), hashedSeedOf("+42"));
  assert.notEqual(hashedSeedOf("42"), hashedSeedOf("43"));
  assert.match(hashedSeedOf("-5354696185608655797") ?? "", /^[0-9a-f]{16}$/);
});

test("21h: an i64 in each form protodef or a caller gives it", () => {
  assert.equal(longHex(0n), "0000000000000000");
  assert.equal(longHex(-1n), "ffffffffffffffff");
  assert.equal(longHex([0, -1]), "00000000ffffffff");
  assert.equal(longHex(255), "00000000000000ff");
  assert.equal(longHex("12"), null);
  assert.equal(longHex([1]), null);
  assert.equal(longNumber([0, 955687]), 955687);
  assert.equal(longNumber([1, 0]), 2 ** 32);
  assert.equal(longNumber([-1, -1]), null);
});

test("21h: the login packet's hashed seed, under worldState (1.20.5 on) or on the packet", () => {
  assert.equal(packetHashedSeed({ entityId: 1, worldState: { dimension: 0, name: "minecraft:overworld", hashedSeed: [-1246737360, -2002244533] } }), "b5b04c3088a82c4b");
  assert.equal(packetHashedSeed({ hashedSeed: [0, 5] }), "0000000000000005");
  assert.equal(packetHashedSeed({ worldState: {} }), null);
});

function fakeBot(): { bot: object; client: EventEmitter } {
  const client = new EventEmitter();
  return { bot: { _client: client }, client };
}

test("21h: the watch reads the login's hashed seed and the age, which only grows", async () => {
  const { bot, client } = fakeBot();
  watchWorldSeen(bot);
  watchWorldSeen(bot);
  assert.deepEqual(worldSeenOf(bot), { hashedSeed: null, age: null });
  const waiting = waitWorldSeen(bot, 2000);
  client.emit("login", { worldState: { hashedSeed: [-1246737360, -2002244533] } });
  client.emit("update_time", { age: [0, 1000], time: [0, 1000] });
  assert.deepEqual(await waiting, { hashedSeed: "b5b04c3088a82c4b", age: 1000 });
  client.emit("update_time", { age: [0, 900], time: [0, 900] });
  assert.equal(worldSeenOf(bot).age, 1000);
  client.emit("update_time", { age: [0, 1020] });
  assert.equal(worldSeenOf(bot).age, 1020);
  // A respawn into another dimension of the same world says the same seed.
  client.emit("respawn", { worldState: { hashedSeed: [-1246737360, -2002244533] } });
  assert.equal(worldSeenOf(bot).hashedSeed, "b5b04c3088a82c4b");
  // A listener count of one each: watched once.
  assert.equal(client.listenerCount("login"), 1);
});

test("21h: what is known when not all of it came in time; a bot never watched knows nothing", async () => {
  const { bot, client } = fakeBot();
  watchWorldSeen(bot);
  client.emit("login", { worldState: { hashedSeed: [0, 7] } });
  const started = Date.now();
  assert.deepEqual(await waitWorldSeen(bot, 150), { hashedSeed: "0000000000000007", age: null });
  assert.ok(Date.now() - started >= 140);
  assert.deepEqual(await waitWorldSeen({}, 50), { hashedSeed: null, age: null });
});
