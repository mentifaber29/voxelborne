// Round 14q (docs/phases/14q.md): z14g-s1's death (the line d64ef2a1, server 1, 150.0 min). Offline on the run's place (the
// fixture 14q-z14g-s1-rail: a fortress bridge's deck at y 70, its north rail one high at y 71, a drop of 8 north of it onto a
// ledge one wide at 63, beside that an open column to a lava pool at 57): where the shield fight's sword waits for a wither
// skeleton's blow (rimFence.ts holdForTheBlow with witherRimKnobs.hold), and where it does not (the line's reading as before).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { blowCarriesOver, unsafeDrop } from "./fightEdge";
import { holdForTheBlow, pairWaitFor, rimBraceKnobs, witherRimKnobs } from "./rimFence";
import { readSite, siteLookup } from "./testing/siteFixture";

const RAIL = siteLookup(readSite("14q-z14g-s1-rail"));

function botOn(lookup: (p: Vec3) => unknown, feet: Vec3, health = 20, entities: Record<number, unknown> = {}): Bot {
  return { entity: { position: feet }, health, blockAt: (p: Vec3) => lookup(p), entities } as unknown as Bot;
}

/** #29006 where its blow at -4.0 s came from (on the deck, its feet at 71) and where the model's look saw it at -6.8 s. */
const BLOW_AT = new Vec3(1463.8, 71, 1367.5);
const LOOK_AT = new Vec3(1464.9, 71, 1367.5);

afterEach(() => {
  witherRimKnobs.hold = true;
  rimBraceKnobs.holdForBlow = true;
});

test("14q: the run's place as read: the rail one wide at 71, the drop of 8 north of it, the column to the lava beside the ledge", () => {
  const at = (x: number, y: number, z: number): string => (RAIL(new Vec3(x, y, z)) as { name: string } | null)?.name ?? "none";
  assert.equal(at(1462, 70, 1367), "nether_bricks", "the deck");
  assert.equal(at(1462, 71, 1366), "nether_bricks", "the north rail, one high");
  assert.equal(at(1462, 71, 1365), "air", "north of the rail: open");
  assert.equal(at(1461, 63, 1365), "basalt", "the ledge 8 under the rail's top");
  assert.equal(at(1461, 64, 1365), "air", "the run's last pillar set back to air");
  for (let y = 58; y <= 71; y++) assert.equal(at(1461, y, 1364), "air", `the open column beside the ledge at ${y}`);
  assert.equal(at(1461, 57, 1364), "lava", "the lava pool under it");
  // 7b's margin at the run's healths: a drop of 8 counts at 13 or less only, the column to the lava at any.
  assert.equal(unsafeDrop(18.8), 16);
  assert.equal(unsafeDrop(15.3), 13);
});

test("14q holdForTheBlow: on the rail's outer edge where the first blow left the bot, the wither skeleton's open blow carries it over the column to the lava: the sword waits (the line: no wait)", () => {
  const edge = botOn(RAIL, new Vec3(1462.1, 72, 1365.9), 15.3);
  const skeleton = { name: "wither_skeleton", position: BLOW_AT };
  assert.equal(blowCarriesOver(RAIL as never, edge.entity.position, { ...BLOW_AT, name: "wither_skeleton" }, 15.3), true, "10z's reading: over a deadly edge");
  assert.equal(holdForTheBlow(edge, skeleton), true, "the fix: the shield up for its blow, the sword in the window after it");
  witherRimKnobs.hold = false;
  assert.equal(holdForTheBlow(edge, skeleton), false, "the line: hoglins only (13d), the quiet rule's swing");
  witherRimKnobs.hold = true;
  rimBraceKnobs.holdForBlow = false;
  assert.equal(holdForTheBlow(edge, skeleton), false, "13d's own switch off: no hold for any kind");
});

test("14q holdForTheBlow: where 10z's reading finds no deadly edge the fight is as before: the rail's middle at the defend's start (drops 8 and 11 at 18.8), the deck between its rails", () => {
  const middle = botOn(RAIL, new Vec3(1462.7, 72, 1366.5), 18.8);
  assert.equal(holdForTheBlow(middle, { name: "wither_skeleton", position: LOOK_AT }), false, "the run's -6.8 s: its push over the drops of 8 and 11, not deadly at 18.8");
  const deck = botOn(RAIL, new Vec3(1462.5, 71, 1368.5), 8);
  assert.equal(holdForTheBlow(deck, { name: "wither_skeleton", position: new Vec3(1464.5, 71, 1368.5) }), false, "on the deck the rails stop a push north or south, west the deck goes on");
  assert.equal(holdForTheBlow(deck, { name: "wither_skeleton", position: new Vec3(1462.5, 71, 1369.6) }), false, "pushed north on the deck: the rail at the feet stops it");
});

test("14q holdForTheBlow: a wither skeleton out of its strike's height (10z's PUSH_MOBS_DY) holds nothing; other kinds as before", () => {
  const edge = botOn(RAIL, new Vec3(1462.1, 72, 1365.9), 15.3);
  const below = new Vec3(BLOW_AT.x, 68, BLOW_AT.z);
  assert.equal(blowCarriesOver(RAIL as never, edge.entity.position, { ...below, name: "wither_skeleton" }, 15.3), true, "its push's way alone reads deadly");
  assert.equal(holdForTheBlow(edge, { name: "wither_skeleton", position: below }), false, "4 under the feet it does not strike the bot: the sword as before");
  assert.equal(holdForTheBlow(edge, { name: "hoglin", position: BLOW_AT }), true, "a hoglin: 13d's, as before");
  assert.equal(holdForTheBlow(edge, { name: "zombie", position: BLOW_AT }), false, "a zombie: no hold, as before");
  assert.equal(holdForTheBlow(edge, { name: "skeleton", position: BLOW_AT }), false, "a skeleton: no hold");
  assert.equal(holdForTheBlow(edge, { name: "wither_skeleton" }), false, "no position");
});

test("14q pairWaitFor: the pair's wait stays the hoglins' (13s): a wither skeleton fought at the rim with a hoglin at hand does not wait for the hoglin", () => {
  const now = Date.now();
  const hoglin = { id: 2, name: "hoglin", position: new Vec3(1461.5, 72, 1367.5), isValid: true, metadata: [] };
  const skeleton = { id: 1, name: "wither_skeleton", position: BLOW_AT, isValid: true, metadata: [] };
  const bot = botOn(RAIL, new Vec3(1462.1, 72, 1365.9), 15.3, { 1: skeleton, 2: hoglin });
  assert.equal(holdForTheBlow(bot, skeleton), true, "the hold itself holds");
  assert.equal(pairWaitFor(bot)(skeleton as unknown as Entity, new Map([[1, now]])), false, "no pair's wait for the wither skeleton");
});
