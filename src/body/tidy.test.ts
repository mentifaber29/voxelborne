// The safety rule of the cleanup and the gathering (5l, the user's): each condition alone makes it unsafe.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DANGEROUS, SAFE_CLEAR_OF, SAFE_HEALTH, SAFE_QUIET_MS, SAFE_SIGHT, unsafeReason, type Safety } from "./tidy";

const safe: Safety = { health: 20, burning: false, msSinceHurt: Infinity, hostiles: [], projectile: null };
const with_ = (more: Partial<Safety>): Safety => ({ ...safe, ...more });

test("all quiet: safe (5l)", () => {
  assert.equal(unsafeReason(safe), null);
  assert.equal(unsafeReason(with_({ hostiles: [{ name: "magma_cube", distance: 12, seesBot: true }] })), null, "another hostile beyond 10");
});

test("a blaze, ghast, skeleton or wither skeleton within 24, seen or not: unsafe (5l)", () => {
  assert.deepEqual([...DANGEROUS].slice(0, 4), ["blaze", "ghast", "skeleton", "wither_skeleton"]);
  assert.equal(SAFE_CLEAR_OF, 24);
  for (const name of ["blaze", "ghast", "skeleton", "wither_skeleton"]) {
    assert.equal(unsafeReason(with_({ hostiles: [{ name, distance: 23, seesBot: false }] })), `${name} 23 blocks away`, name);
    assert.equal(unsafeReason(with_({ hostiles: [{ name, distance: 25, seesBot: false }] })), null, `${name} out of sight at 25`);
  }
});

test("one of them with a line of sight at any distance it shoots: unsafe (5l)", () => {
  assert.equal(unsafeReason(with_({ hostiles: [{ name: "blaze", distance: 40, seesBot: true }] })), "blaze in sight 40 blocks away");
  assert.equal(unsafeReason(with_({ hostiles: [{ name: "ghast", distance: SAFE_SIGHT, seesBot: true }] })), "ghast in sight 64 blocks away");
});

test("a projectile in flight toward the bot: unsafe (5l)", () => {
  assert.equal(unsafeReason(with_({ projectile: "small_fireball" })), "a small_fireball coming");
});

test("hurt in the last 10 s: unsafe (5l)", () => {
  assert.equal(SAFE_QUIET_MS, 10_000);
  assert.equal(unsafeReason(with_({ msSinceHurt: 9000 })), "hurt 9 s ago");
  assert.equal(unsafeReason(with_({ msSinceHurt: 10_500 })), null);
});

test("health under 16: unsafe (5l)", () => {
  assert.equal(SAFE_HEALTH, 16);
  assert.equal(unsafeReason(with_({ health: 15 })), "health 15/20");
  assert.equal(unsafeReason(with_({ health: 16 })), null);
});

test("burning: unsafe (5l)", () => {
  assert.equal(unsafeReason(with_({ burning: true })), "burning");
});

test("another hostile within 10: unsafe (as before)", () => {
  assert.equal(unsafeReason(with_({ hostiles: [{ name: "zombie", distance: 9, seesBot: false }] })), "zombie 9 blocks away");
  assert.equal(unsafeReason(with_({ hostiles: [{ name: "zombie", distance: 11, seesBot: true }] })), null);
});

test("the cleanup leaves a spawner asleep: blocks within its range wait while the bot is outside it, taken with the bot by it (5n)", async () => {
  const { Vec3 } = await import("vec3");
  const { CLEANUP_FAR, SPAWNER_RANGE, wakesNoSpawner } = await import("./tidy");
  assert.equal(CLEANUP_FAR, 24);
  assert.equal(SPAWNER_RANGE, 16);
  const spawner = new Vec3(0, 64, 0);
  // The bot 30 off: a wall 10 from the spawner waits, one 22 off is taken.
  assert.equal(wakesNoSpawner(new Vec3(10, 64, 0), new Vec3(30, 64, 0), [spawner]), false);
  assert.equal(wakesNoSpawner(new Vec3(22, 64, 0), new Vec3(30, 64, 0), [spawner]), true);
  // 19 off: within 16 and a reach, it would be dug from within 16.
  assert.equal(wakesNoSpawner(new Vec3(19, 64, 0), new Vec3(30, 64, 0), [spawner]), false);
  // The bot by it already (a lull: every blaze dead, the strict safe holding): taken.
  assert.equal(wakesNoSpawner(new Vec3(10, 64, 0), new Vec3(12, 64, 0), [spawner]), true);
  // No spawner known: anything.
  assert.equal(wakesNoSpawner(new Vec3(10, 64, 0), new Vec3(30, 64, 0), []), true);
});
