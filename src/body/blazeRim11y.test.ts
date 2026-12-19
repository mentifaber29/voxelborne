// Round 11y (docs/phases/11y.md): z11c-s2r2 (the line 2f602f6, server 2, "tried to swim in lava to escape Blaze"). The bot on
// the second of two blocks its walk had put out at y 42 from the top of its own tower out of a soul sand islet in the lava sea
// (-2108, 42, 2326), a blaze on the fortress's wall 21 east and 11 up (-2086.7, 54, 2328.3); the open hit of its fireball
// carried the bot 0.9 west, over the edge, 13 into the lava. Offline on the fixture 11y-z11c-rim (server 2's world after the
// death): the push's reading (blazeRim.ts), the rim watch's reading and the guard's farther ranges (shield.ts), and the pearl's
// aim within the quick reach (lavaPearl.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { BLAZE_HIT_KEEP, blazeAtRim, blazeClearStand, blazeHitCarriesOver, blazeHitDrops, builtOntoRim } from "./blazeRim";
import { stateLookup } from "./lavaEscape";
import { aimPearl, pearlAimKnobs, QUICK_REACH } from "./lavaPearl";
import { farBlazeKnobs } from "./farBlaze";
import { RIM_SHOT_RANGE, SHOT_RANGE, burstDue, incomingProjectile, rimWatched, trackProjectiles, watchRim } from "./shield";
import { readSite, siteLookup } from "./testing/siteFixture";
import { siteBot, siteWorld } from "./testing/siteWorld";

const FIXTURE = readSite("11y-z11c-rim");
const SITE = siteLookup(FIXTURE);
const place = (p: Vec3) => SITE(p) as never;

/** 14v: the line's aim (lavaPearl.ts pearlAimKnobs.spread off), as this round recorded it. */
function lineAim<T>(f: () => T): T {
  const was = pearlAimKnobs.spread;
  pearlAimKnobs.spread = false;
  try {
    return f();
  } finally {
    pearlAimKnobs.spread = was;
  }
}

const STAND = { x: -2107.5, y: 43, z: 2326.5 };
const BLAZE = { x: -2086.7, y: 54, z: 2328.3 };
/** The tower's top (its block at (-2108, 41, 2324)), the first of the two blocks put out, the fortress's bridge. */
const TOWER_TOP = { x: -2107.5, y: 42, z: 2324.5 };
const BRIDGE = { x: -2084.5, y: 53, z: 2320.5 };

test("11y: at z11c's stand the open hit of the blaze's fireball carries the bot over the edge (the lava 13 down west of it); on the tower's top and on the fortress's bridge it does not", () => {
  assert.equal(blazeHitCarriesOver(place, STAND, BLAZE, 20), true);
  assert.equal(blazeHitCarriesOver(place, STAND, BLAZE, 16), true);
  // The tower's top: west of it the islet's soul sand 8 and 9 down (outlived at 20), the lava 3 off: clear within 2.
  assert.equal(blazeHitCarriesOver(place, TOWER_TOP, BLAZE, 20), false);
  // The fortress's bridge five wide with its walls: no edge within 2 along the way.
  assert.equal(blazeHitCarriesOver(place, BRIDGE, { x: -2088.3, y: 52.6, z: 2327.1 }, 20), false);
  assert.equal(BLAZE_HIT_KEEP, 2);
});

/** A built place: a floor at y 63 from x -20 to `rimX` (the drop beyond: lava 30 down), the feet at 64. */
function rimPlace(rimX: number, wallBehind = false): (p: Vec3) => never {
  return ((p: Vec3) => {
    const c = p.floored();
    if (c.y === 33) return { name: "lava", boundingBox: "empty" };
    if (c.y === 63 && c.x <= rimX && c.x >= -20 && Math.abs(c.z) <= 20) return { name: "netherrack", boundingBox: "block" };
    if (wallBehind && c.y === 64 && c.x === rimX) return { name: "netherrack", boundingBox: "block" };
    return { name: "air", boundingBox: "empty" };
  }) as never;
}

test("11y: built places: the rim 0.5 behind and 1.5 behind over the drop to the lava read deadly, 2.5 behind not; a block at the feet's level on the push's side holds; the push from straight above none", () => {
  const blaze = { x: -15, y: 70, z: 0.5 };
  assert.equal(blazeHitCarriesOver(rimPlace(0), { x: 0.5, y: 64, z: 0.5 }, blaze, 20), true);
  assert.equal(blazeHitCarriesOver(rimPlace(1), { x: 0.5, y: 64, z: 0.5 }, blaze, 20), true);
  assert.equal(blazeHitCarriesOver(rimPlace(2), { x: 0.5, y: 64, z: 0.5 }, blaze, 20), false);
  assert.equal(blazeHitCarriesOver(rimPlace(1, true), { x: 0.5, y: 64, z: 0.5 }, blaze, 20), false);
  assert.equal(blazeHitCarriesOver(rimPlace(0), { x: 0.5, y: 64, z: 0.5 }, { x: 0.5, y: 80, z: 0.5 }, 20), false);
  // Along the rim (the blaze to the north, 15 off): a hit's way is the blaze's within a couple of degrees, along the rim: clear.
  assert.equal(blazeHitCarriesOver(rimPlace(0), { x: 0.5, y: 64, z: 0.5 }, { x: 0.5, y: 70, z: -15 }, 20), false);
  // The blaze 2 off to the north-west, the bot 0.3 from the rim east of it: the hit's ways off the line (13 degrees) reach it.
  assert.equal(blazeHitCarriesOver(rimPlace(0), { x: 0.7, y: 64, z: 0.5 }, { x: -0.5, y: 65, z: -1 }, 20), true);
});

/** A fake entity of `name` at `p`, moving `v` a tick. */
function entity(id: number, name: string, p: { x: number; y: number; z: number }, v = { x: 0, y: 0, z: 0 }, extra: Record<string, unknown> = {}): Entity {
  return { id, name, position: new Vec3(p.x, p.y, p.z), velocity: new Vec3(v.x, v.y, v.z), height: 1.8, metadata: [], ...extra } as unknown as Entity;
}

/** The death's place as a world, a bot at z11c's stand on the ground, the given entities about. */
function botAt(at: { x: number; y: number; z: number }, entities: Entity[], onGround = true): Bot {
  const world = siteWorld(FIXTURE, (_x, y) => (y < 24 ? "minecraft:netherrack" : "minecraft:air"));
  const bot = siteBot(world, new Vec3(at.x, at.y, at.z)) as unknown as Record<string, unknown>;
  (bot.entity as Record<string, unknown>).onGround = onGround;
  (bot.entity as Record<string, unknown>).id = 1;
  bot.health = 20;
  bot.entities = Object.fromEntries(entities.map((e) => [e.id, e]));
  bot.game = { dimension: "minecraft:the_nether", minY: 0, height: 256 };
  return bot as unknown as Bot;
}

test("11y: the rim watch's reading at z11c's stand: the blaze 23.9 off on the fortress's wall sees the bot and its hit carries it over (deadly); on the tower's top a drop that hurts (the islet 8 down); none in the air, none from a blaze behind the fortress's branch", () => {
  const blaze = entity(7, "blaze", BLAZE);
  const rim = blazeAtRim(botAt(STAND, [blaze]));
  assert.ok(rim, "a blaze at the rim");
  assert.equal(rim?.blaze.id, 7);
  assert.equal(rim?.deadly, true);
  assert.match(rim?.why ?? "", /in sight, the bot where its fireball's open hit carries it over a deadly edge within 2/);
  assert.equal(blazeAtRim(botAt(STAND, [blaze], false)), null, "in the air");
  const top = blazeAtRim(botAt(TOWER_TOP, [blaze]));
  assert.equal(top?.deadly, false, "the tower's top: not deadly");
  assert.match(top?.why ?? "", /over a drop that hurts within 2/);
  assert.equal(blazeHitDrops(place, TOWER_TOP, BLAZE), true);
  assert.equal(blazeHitDrops(place, BRIDGE, { x: -2088.3, y: 52.6, z: 2327.1 }), false, "the bridge: none");
  // Two blazes: a nearer one to the south (its push north along the blocks put out, clear) and the run's: the run's.
  const near = entity(9, "blaze", { x: -2107.5, y: 50, z: 2336.5 });
  assert.equal(blazeHitDrops(place, STAND, near.position), false);
  assert.equal(blazeAtRim(botAt(STAND, [near, blaze]))?.blaze.id, 7);
  // Beyond its range (32): none.
  assert.equal(blazeAtRim(botAt(STAND, [entity(8, "blaze", { x: -2074.5, y: 54, z: 2328.3 })])), null, "34 off");
  // The blaze behind the fortress's branch at z 2329 (its bricks between): out of sight.
  assert.equal(blazeAtRim(botAt({ x: -2107.5, y: 43, z: 2331.5 }, [blaze])), null, "out of its sight");
});

test("11y: the guard's ranges: a small fireball 23 off coming at the bot is looked at only while the rim watch holds; an arrow or a ghast's fireball there not; within 12 as before", () => {
  const fireballAt = (id: number, name: string, d: number): Entity => {
    const from = { x: STAND.x + d * 0.94, y: STAND.y + 1 + d * 0.34, z: STAND.z };
    const v = { x: -0.094, y: -0.034, z: 0 };
    return entity(id, name, from, v);
  };
  const far = fireballAt(21, "small_fireball", 23);
  const bot = botAt(STAND, [far, fireballAt(22, "arrow", 22), fireballAt(23, "fireball", 21)]);
  // 20c (farBlaze.ts `shots`, docs/phases/20c.md): a bot that stands looks for a small fireball within 40 without the watch; 11y's
  // reading here with that knob off (as for a bot that walks).
  const shotsWere = farBlazeKnobs.shots;
  farBlazeKnobs.shots = false;
  try {
    assert.equal(incomingProjectile(bot), null, "no watch: beyond 12");
    watchRim(bot, Date.now() + 1000);
    assert.equal(rimWatched(bot), true);
    assert.equal(incomingProjectile(bot)?.id, 21, "the watch: the small fireball 23 off");
    watchRim(bot, Date.now() - 1);
    assert.equal(rimWatched(bot), false);
    assert.equal(incomingProjectile(bot), null, "the watch over");
  } finally {
    farBlazeKnobs.shots = shotsWere;
  }
  if (farBlazeKnobs.shots) assert.equal(incomingProjectile(bot)?.id, 21, "20c: standing, the small fireball 23 off without the watch (the arrow and the ghast's fireball not)");
  const near = botAt(STAND, [fireballAt(24, "small_fireball", 10)]);
  assert.equal(incomingProjectile(near)?.id, 24, "within 12 as before");
  assert.equal(SHOT_RANGE, 12);
  assert.equal(RIM_SHOT_RANGE, 40);
});

test("11y: a blaze's burst 21 off is guarded against only while the rim watch holds (10 as before)", () => {
  const blaze = entity(31, "blaze", BLAZE, { x: 0, y: 0, z: 0 }, { metadata: Object.assign([], { 16: 1 }) });
  const bot = botAt(STAND, [blaze]) as unknown as Bot & { on: (e: string, f: (e: Entity) => void) => void };
  const listeners: Record<string, Array<(e: Entity) => void>> = {};
  (bot as unknown as Record<string, unknown>).on = (e: string, f: (e: Entity) => void) => {
    (listeners[e] ??= []).push(f);
  };
  trackProjectiles(bot);
  // The charge seen beginning 3 s ago.
  const real = Date.now;
  Date.now = () => real() - 3000;
  try {
    for (const f of listeners.entityUpdate ?? []) f(blaze);
  } finally {
    Date.now = real;
  }
  assert.equal(burstDue(bot), null, "no watch: beyond 10");
  watchRim(bot, Date.now() + 1000);
  assert.equal(burstDue(bot)?.id, 31, "the watch: due from 21");
});

test("11y: the pearl's aim from z11c's lava within the quick reach: the shore 11.9 off, as within 32 (the line's; 14v's holds within 16 from both)", () => {
  const lookup = place;
  const eyes = { x: -2108.7, y: 29.7 + 1.62, z: 2326.5 };
  const quick = lineAim(() => aimPearl(lookup, eyes, { x: 0, y: 0.02, z: 0 }, QUICK_REACH));
  const all = lineAim(() => aimPearl(lookup, eyes, { x: 0, y: 0.02, z: 0 }));
  assert.ok(quick, "an aim within 16");
  assert.ok(all, "an aim within 32");
  assert.ok((quick?.distance ?? 99) <= QUICK_REACH + 1);
  assert.deepEqual(quick?.cell, all?.cell);
  // From deeper (sunk to 28.8): the nearest within 16 is none the throw reaches; within 32 one 22 off.
  const deep = { x: -2108.7, y: 28.8 + 1.62, z: 2326.5 };
  const deepAll = lineAim(() => aimPearl(lookup, deep, { x: 0, y: 0, z: 0 }));
  assert.ok(deepAll && deepAll.distance > QUICK_REACH, `deep: ${deepAll?.distance}`);
  assert.equal(lineAim(() => aimPearl(lookup, deep, { x: 0, y: 0, z: 0 }, QUICK_REACH)), null);
  // 14v (the knob on): within 16 from both an aim every draw of the spread lands (the line's shore 11.9 off held not: about a
  // third of the server's throws there land; from 28.8 the line had none within 16).
  for (const [from, motion] of [[eyes, { x: 0, y: 0.02, z: 0 }], [deep, { x: 0, y: 0, z: 0 }]] as const) {
    const fix = aimPearl(lookup, from, motion, QUICK_REACH);
    assert.ok(fix && fix.holds && fix.share === 1 && fix.distance <= QUICK_REACH + 1, JSON.stringify(fix));
  }
});

test("11y: the escape's lookup by state id reads the world as bot.blockAt does (names, boxes), null where no column is loaded; the aim from z11c's lava the same by both", () => {
  const world = siteWorld(FIXTURE, (_x, y) => (y < 24 ? "minecraft:netherrack" : "minecraft:air"));
  const bot = siteBot(world, new Vec3(-2108.7, 29.7, 2326.5));
  const fast = stateLookup(bot);
  assert.ok(fast, "a lookup by state id");
  for (const [x, y, z] of [[-2108, 42, 2326], [-2109, 31, 2326], [-2087, 53, 2328], [-2108, 41, 2324], [-2117, 31, 2335], [-2108, 43, 2326]]) {
    const p = new Vec3(x, y, z);
    const a = fast!(p);
    const b = bot.blockAt(p, false);
    assert.equal(a?.name, b?.name, `${x},${y},${z}`);
    assert.equal(a?.boundingBox, b?.boundingBox, `${x},${y},${z}`);
  }
  assert.equal(fast!(new Vec3(5000, 40, 5000)), null, "no column there");
  const eyes = { x: -2108.7, y: 29.7 + 1.62, z: 2326.5 };
  const t0 = Date.now();
  const byState = aimPearl(fast!, eyes, { x: 0, y: 0.02, z: 0 });
  const t1 = Date.now();
  const byBlock = aimPearl((p) => bot.blockAt(p, false), eyes, { x: 0, y: 0.02, z: 0 });
  const t2 = Date.now();
  assert.deepEqual(byState?.cell, byBlock?.cell);
  assert.equal(byState?.pitch, byBlock?.pitch);
  console.log(`11y: an aim within 32 by state id ${t1 - t0} ms, by bot.blockAt ${t2 - t1} ms`);
});

test("11y: the walk's tower rule on z11c's place: the steps up the tower out of the islet allowed, the step built up from its top onto (-2108, 43, 2325) refused with the blaze seeing the bot; nothing refused with no shooter", () => {
  const shooters = [{ name: "blaze" as const, ...BLAZE }];
  for (let y = 35; y <= 41; y++) assert.equal(builtOntoRim(place, { x: -2108, y, z: 2324 }, { x: -2108, y: y + 1, z: 2324 }, shooters, 20), false, `the tower's step to ${y + 1}`);
  assert.equal(builtOntoRim(place, { x: -2108, y: 42, z: 2324 }, { x: -2108, y: 43, z: 2325 }, shooters, 20), true, "the step up from the top");
  assert.equal(builtOntoRim(place, { x: -2108, y: 42, z: 2324 }, { x: -2108, y: 43, z: 2325 }, [], 20), false, "no shooter");
  // A level move is no step up (the rule's moves are the climb rule's).
  assert.equal(builtOntoRim(place, { x: -2108, y: 43, z: 2325 }, { x: -2108, y: 43, z: 2326 }, shooters, 20), false);
});

test("11y: the tower rule on a built place: a tower out of a lava sea with a ghast 30 off in sight refused from its first step up; on a broad floor allowed", () => {
  const sea = ((p: Vec3) => {
    const c = p.floored();
    if (c.y <= 31) return { name: "lava", boundingBox: "empty" };
    return { name: "air", boundingBox: "empty" };
  }) as never;
  const ghast = [{ name: "ghast" as const, x: 30.5, y: 45, z: 0.5 }];
  assert.equal(builtOntoRim(sea, { x: 0, y: 32, z: 0 }, { x: 0, y: 33, z: 0 }, ghast, 20), true);
  const floor = ((p: Vec3) => {
    const c = p.floored();
    if (c.y === 63) return { name: "netherrack", boundingBox: "block" };
    return { name: "air", boundingBox: "empty" };
  }) as never;
  assert.equal(builtOntoRim(floor, { x: 0, y: 64, z: 0 }, { x: 0, y: 65, z: 0 }, ghast, 20), false, "a drop of 2 beside: outlived");
});

test("11y: the step off the rim: from z11c's stand the stand clear of the blaze's hit is the tower's top (two back, one down); on a pillar one wide amid the lava none; on the fortress's bridge none wanted", () => {
  assert.deepEqual(blazeClearStand(place, STAND, BLAZE, 20), new Vec3(-2108, 42, 2324));
  // From the first of the two blocks put out: the tower's top too (one back, one down).
  assert.deepEqual(blazeClearStand(place, { x: -2107.5, y: 43, z: 2325.5 }, BLAZE, 20), new Vec3(-2108, 42, 2324));
  const sea = ((p: Vec3) => {
    const c = p.floored();
    if (c.y <= 31) return { name: "lava", boundingBox: "empty" };
    if (c.x === 0 && c.z === 0 && c.y <= 42) return { name: "netherrack", boundingBox: "block" };
    return { name: "air", boundingBox: "empty" };
  }) as never;
  assert.equal(blazeHitCarriesOver(sea, { x: 0.5, y: 43, z: 0.5 }, { x: 20.5, y: 54, z: 0.5 }, 20), true);
  assert.equal(blazeClearStand(sea, { x: 0.5, y: 43, z: 0.5 }, { x: 20.5, y: 54, z: 0.5 }, 20), null);
});
