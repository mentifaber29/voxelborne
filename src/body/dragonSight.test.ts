// Round 11h: the Minecraft 1.21.11 version workaround for the dragon's first look (dragonSight.ts): the look read from
// its phases, the reflex's call, and the stand that shows the bot to it.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { CHARGE_RANGE, PERCH, SCAN_RANGE, onTower, showHold, showHooks, dragonEyes, dragonSight, dragonSightKnobs, inDragonSight, lookReach, noteDragonSight, resetDragonSight, showStand, showWanted, showsAt } from "./dragonSight";
import { outOfLandingReach } from "./dragonReach";
import { Reflexes, type ReflexHost } from "./reflexes";

const PHASE_AT = 16;
const solid = (name: string): Block => ({ name, boundingBox: "block" }) as unknown as Block;
const AIR = { name: "air", boundingBox: "empty" } as unknown as Block;

interface World {
  /** The block at a cell, or null for air. */
  at: (x: number, y: number, z: number) => string | null;
}

/** The island as it is by the portal: the west half's feet at 66 (floor 65), the east's at 61 (floor 60). */
const island: World = { at: (x, y, z) => (x === 0 && z === 0 && y <= 68 ? "bedrock" : y <= (x < 0 ? 65 : 60) ? "end_stone" : null) };

/** A bot in the End with a dragon (id 77) at `dragonAt` in `phase`; blocks from `world`; the raycast by small steps. */
function endBot(feet: Vec3, world: World = island, dragonAt = new Vec3(0.5, 69, 0.5), phase: number | null = 0): Bot & { dragon: Entity; setPhase(p: number | null): void } {
  const registry = { entitiesByName: { ender_dragon: { metadataKeys: [...Array.from({ length: PHASE_AT }, (_, i) => `k${i}`), "phase"] } } };
  const metadata: unknown[] = [];
  metadata[PHASE_AT] = phase;
  const dragon = { id: 77, name: "ender_dragon", position: dragonAt, metadata } as unknown as Entity;
  const blockAt = (p: Vec3): Block => {
    const name = world.at(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z));
    return name ? solid(name) : AIR;
  };
  const raycast = (from: Vec3, dir: Vec3, range: number): Block | null => {
    for (let t = 0; t <= range; t += 0.05) {
      const b = blockAt(from.plus(dir.scaled(t)));
      if (b.boundingBox === "block") return b;
    }
    return null;
  };
  const bot = {
    game: { dimension: "minecraft:the_end" },
    entity: { position: feet, onGround: true },
    health: 20,
    entities: { 77: dragon } as Record<number, Entity>,
    registry,
    blockAt,
    world: { raycast },
    getControlState: () => false,
    on: () => undefined,
    dragon,
    setPhase(p: number | null) {
      metadata[PHASE_AT] = p;
    }
  };
  return bot as unknown as Bot & { dragon: Entity; setPhase(p: number | null): void };
}

/** Runs the phases through the note, a quarter second apart, each `each` notes long. */
function phases(bot: Bot & { setPhase(p: number | null): void }, list: number[], each = 3, from = 1000): number {
  let now = from;
  for (const p of list) {
    bot.setPhase(p);
    for (let i = 0; i < each; i++) {
      noteDragonSight(bot, now);
      now += 250;
    }
  }
  return now;
}

test("the scan's reach as the game has it: 20 from the dragon and 10 up or down (16 sneaking), 150 for the charge", () => {
  const perch = { x: 0.7, y: 69.2, z: -0.4 };
  // g3lean1-s1's first sitting: the bot in a pit 27 out at feet 62: beyond the 20, within the 150.
  const pit = lookReach({ x: -18.5, y: 62, z: 17.4 }, perch);
  assert.equal(pit.scan, false);
  assert.equal(pit.charge, true);
  assert.ok(Math.abs(pit.distance - 27.1) < 0.2, `${pit.distance}`);
  // The fight's waiting stand 9 out east at feet 61: within both.
  assert.equal(lookReach({ x: 9.5, y: 61, z: 0.5 }, perch).scan, true);
  // 17.5 out at the dragon's height: within 20, not within a sneaking player's 16.
  assert.equal(lookReach({ x: 18.2, y: 69.2, z: -0.4 }, perch).scan, true);
  assert.equal(lookReach({ x: 18.2, y: 69.2, z: -0.4 }, perch, true).scan, false);
  // 11 below it, 11 out: within 20 across, but more than 10 down.
  assert.equal(lookReach({ x: 11.7, y: 58.1, z: -0.4 }, perch).scan, false);
  // 155 out: beyond the charge's 150.
  assert.equal(lookReach({ x: 155.5, y: 70, z: 0.5 }, perch).charge, false);
  assert.equal(SCAN_RANGE, 20);
  assert.equal(CHARGE_RANGE, 150);
});

test("the first look read from its phases: seen (7 or 8 after its scan), blind (4 with the bot in reach), none (beyond 150)", () => {
  // Within its 20 in the open: 6 then 7, seen; the next sittings change nothing.
  const near = endBot(new Vec3(9.5, 61, 0.5));
  phases(near, [0, 2, 3, 6, 7, 5, 6, 7, 5, 4]);
  assert.equal(dragonSight(near)?.look, "seen");
  assert.match(dragonSight(near)?.settled?.how ?? "", /phase 6 then 7/);
  assert.equal(dragonSight(near)?.sittings, 1, "one sitting of 6 7 5 6 7 5");
  phases(near, [0, 2, 3, 6, 4]);
  assert.equal(dragonSight(near)?.look, "seen", "a look once settled stays");
  // g3lean1-s1: in a pit 27 out, its scan of 5 s then a take-off: blind.
  const pit = endBot(new Vec3(-18.5, 62, 17.4));
  phases(pit, [2, 3, 6], 3);
  assert.equal(dragonSight(pit)?.look, "pending", "while it scans");
  phases(pit, [6, 4]);
  assert.equal(dragonSight(pit)?.look, "blind");
  // 30 out in the open: its look at the scan's end, a charge: seen.
  const open = endBot(new Vec3(30.5, 61, 0.5));
  phases(open, [3, 6, 8]);
  assert.equal(dragonSight(open)?.look, "seen");
  // 155 out: no look came; still to come at the next landing.
  const far = endBot(new Vec3(155.5, 70, 0.5));
  phases(far, [3, 6, 4, 0]);
  assert.equal(dragonSight(far)?.look, "pending");
  assert.equal(dragonSight(far)?.sittings, 1);
  // A 7 with the bot beyond its 20 is another player's find: no look at this bot.
  const other = endBot(new Vec3(30.5, 61, 0.5));
  phases(other, [3, 6, 7, 5, 4]);
  assert.equal(dragonSight(other)?.look, "pending");
  // A new dragon (or the same reloaded, a new entity): a fresh look.
  const fresh = endBot(new Vec3(-18.5, 62, 17.4));
  phases(fresh, [3, 6, 4]);
  assert.equal(dragonSight(fresh)?.look, "blind");
  (fresh.dragon as unknown as { id: number }).id = 78;
  fresh.entities[78] = fresh.dragon;
  delete fresh.entities[77];
  phases(fresh, [0]);
  assert.equal(dragonSight(fresh)?.look, "pending");
  assert.equal(dragonSight(fresh)?.dragonId, 78);
});

test("show_to_dragon's call: at its landings before its first look at the bot, not in the portal fight, not when off", () => {
  const was = dragonSightKnobs.workaround;
  try {
    dragonSightKnobs.workaround = true;
    const bot = endBot(new Vec3(-18.5, 62, 17.4));
    // Circling: nothing.
    phases(bot, [0]);
    assert.equal(showWanted(bot, {}), null);
    // Flying in to land (2) and landing (3): wanted, with the why the model is told.
    phases(bot, [2]);
    const why = showWanted(bot, {})?.why ?? "";
    assert.match(why, /flying in to land/);
    assert.match(why, /1\.21\.11/);
    phases(bot, [3]);
    assert.match(showWanted(bot, {})?.why ?? "", /landing/);
    // The portal fight is left be (it waits on a stand in the open).
    assert.equal(showWanted(bot, { portalFight: true }), null);
    // Its scan begun with the bot beyond its 20: its look still to come at the scan's end: wanted.
    phases(bot, [6], 2);
    assert.match(showWanted(bot, {})?.why ?? "", /sitting and looking about/);
    // Its scan begun with the bot within its 20: its look has come (at its first tick): nothing to show any more.
    const near = endBot(new Vec3(9.5, 61, 0.5));
    phases(near, [3, 6], 1);
    assert.equal(showWanted(near, {}), null);
    // Seen or blind: nothing.
    phases(near, [7]);
    assert.equal(dragonSight(near)?.look, "seen");
    phases(near, [5, 6, 7, 5, 4, 0, 2]);
    assert.equal(showWanted(near, {}), null);
    phases(bot, [4, 0, 2]);
    assert.equal(dragonSight(bot)?.look, "blind");
    assert.equal(showWanted(bot, {}), null, "blind: nothing helps any more");
    // Beyond 160 of the perch: no look reaches it; nothing to show.
    const far = endBot(new Vec3(175.5, 70, 0.5));
    phases(far, [2]);
    assert.equal(showWanted(far, {}), null);
    // Out of the End: nothing.
    const away = endBot(new Vec3(9.5, 61, 0.5));
    phases(away, [2]);
    (away as unknown as { game: { dimension: string } }).game.dimension = "minecraft:overworld";
    assert.equal(showWanted(away, {}), null);
    // The knob off (the version check): nothing.
    dragonSightKnobs.workaround = false;
    const off = endBot(new Vec3(-18.5, 62, 17.4));
    phases(off, [2]);
    assert.equal(showWanted(off, {}), null);
  } finally {
    dragonSightKnobs.workaround = was;
  }
});

test("a stand that shows the bot: in the scan's reach, out of the landing reach and the breath, in the dragon's sight", () => {
  const bot = endBot(new Vec3(9.5, 61, 0.5));
  const eyes = dragonEyes(null, null);
  assert.deepEqual([eyes.x, eyes.y, eyes.z], [PERCH.x, PERCH.y + 6.8, PERCH.z]);
  // The fight's waiting stand 9 out east, feet 61: shows the bot.
  assert.equal(showsAt(bot, { x: 9.5, y: 61, z: 0.5 }, []), true);
  // The west's high ground 9 out (feet 66): in the landing reach.
  assert.equal(outOfLandingReach({ x: -8.5, y: 66, z: 0.5 }), false);
  assert.equal(showsAt(bot, { x: -8.5, y: 66, z: 0.5 }, []), false);
  // The high west ground 18 across (the server test's stand on 8de75ee, feet 67 there; 66 here): out of the landing
  // reach across, but high: the take-off threw the bot from there. Not a stand.
  assert.equal(outOfLandingReach({ x: -8.7, y: 66, z: 15.9 }), true);
  assert.equal(showsAt(bot, { x: -8.7, y: 66, z: 15.9 }, []), false);
  // 25 out: beyond the scan's 20 (a margin of 1.5 inside it).
  assert.equal(showsAt(bot, { x: 25.5, y: 61, z: 0.5 }, []), false);
  // In a cloud: no.
  const cloud = { id: 3, position: new Vec3(9.5, 61, 0.5), radius: 3, growth: 0 };
  assert.equal(showsAt(bot, { x: 9.5, y: 61, z: 0.5 }, [cloud]), false);
  // In a pit 3 deep 9 out east (a shaft round the feet): out of the dragon's sight.
  const pit: World = { at: (x, y, z) => (x === 9 && z === 0 ? (y <= 57 ? "end_stone" : null) : island.at(x, y, z)) };
  const deep = endBot(new Vec3(9.5, 58, 0.5), pit);
  assert.equal(inDragonSight(deep, { x: 9.5, y: 58, z: 0.5 }, eyes), false);
  assert.equal(showsAt(deep, { x: 9.5, y: 58, z: 0.5 }, []), false);
  // Behind a pillar of obsidian between it and the perch: no.
  const pillar: World = { at: (x, y, z) => (x >= 4 && x <= 5 && z >= -1 && z <= 1 && y <= 80 ? "obsidian" : island.at(x, y, z)) };
  const hidden = endBot(new Vec3(9.5, 61, 0.5), pillar);
  assert.equal(showsAt(hidden, { x: 9.5, y: 61, z: 0.5 }, []), false);
  // Beyond 128 no sight at all.
  assert.equal(inDragonSight(bot, { x: 140.5, y: 61, z: 0.5 }, eyes), false);
});

test("the stand to go to: the fight's own waiting spot when it shows the bot, else the nearest round the portal that does", () => {
  // From g3lean1-s1's pit, on the open island: the fight's waiting spot 9 out on the low east ground, in sight.
  const bot = endBot(new Vec3(-18.5, 62, 17.4));
  const stand = showStand(bot, []);
  assert.ok(stand, "a stand");
  assert.ok(Math.abs(Math.hypot(stand.x, stand.z) - 9) < 0.01 && stand.x >= 0, JSON.stringify(stand));
  assert.equal(stand.y, 61);
  // That spot hidden from the perch by a pillar: another bearing, still low ground in sight.
  const pillarAt = { x: Math.floor(stand.x / 2), z: Math.floor(stand.z / 2) };
  const pillar: World = { at: (x, y, z) => (Math.abs(x - pillarAt.x) <= 1 && Math.abs(z - pillarAt.z) <= 1 && y <= 80 ? "obsidian" : island.at(x, y, z)) };
  const behind = endBot(new Vec3(-18.5, 62, 17.4), pillar);
  const other = showStand(behind, []);
  assert.ok(other, "another stand");
  assert.ok(Math.hypot(other.x - stand.x, other.z - stand.z) > 1, `${JSON.stringify(other)} is not the hidden ${JSON.stringify(stand)}`);
  assert.equal(showsAt(behind, { x: Math.floor(other.x) + 0.5, y: other.y, z: Math.floor(other.z) + 0.5 }, []), true);
  // Spots tried are passed over.
  const next = showStand(bot, [], [stand]);
  assert.ok(next && Math.hypot(next.x - stand.x, next.z - stand.z) > 2, JSON.stringify(next));
  resetDragonSight(bot);
  assert.equal(dragonSight(bot), null);
});

test("11f's hook: a tower is a drop of more than 3 on all four sides of the block under the feet; no hook set", () => {
  // A one-wide tower of end stone at (30, *, 0) up to 79 (the feet at 80) on the island's east ground (60).
  const tower: World = { at: (x, y, z) => (x === 30 && z === 0 && y <= 79 ? "end_stone" : island.at(x, y, z)) };
  assert.equal(onTower(endBot(new Vec3(30.5, 80, 0.5), tower)), true);
  // On the ground beside it, or 3 up (the ground within 3 below on a side): no.
  assert.equal(onTower(endBot(new Vec3(31.5, 61, 0.5), tower)), false);
  const low: World = { at: (x, y, z) => (x === 30 && z === 0 && y <= 63 ? "end_stone" : island.at(x, y, z)) };
  assert.equal(onTower(endBot(new Vec3(30.5, 64, 0.5), low)), false);
  assert.equal(showHooks.downFirst, null);
});

test("the next program waits for show_to_dragon to its end (the settle limit's hold, as the nook's)", () => {
  const bot = endBot(new Vec3(9.5, 61, 0.5));
  const host = { bot, busy: false, activity: { fighting: false }, addEvent: () => undefined, msSinceDamage: () => 1e9, interrupt: () => false, context: () => ({}) } as unknown as ReflexHost;
  const reflexes = new Reflexes(host);
  const set = (name: string | null): void => {
    (reflexes as unknown as { current: unknown }).current = name ? { name, controller: new AbortController() } : null;
  };
  set("show_to_dragon");
  assert.equal(reflexes.holdingWalls(), true);
  set("gather");
  assert.equal(reflexes.holdingWalls(), false);
});

test("where the reaction holds: on a stand while it lands; scanning, once its scan reached the bot, or beyond its 20 in its sight", () => {
  const hold = (bot: Bot & { dragon: Entity; setPhase(p: number | null): void }, list: number[]): boolean => {
    phases(bot, list, 2);
    const s = dragonSight(bot);
    assert.ok(s);
    return showHold(bot, s, bot.dragon, list[list.length - 1], []);
  };
  // Landing: the fight's stand 9 out east holds; the pit does not.
  assert.equal(hold(endBot(new Vec3(9.5, 61, 0.5)), [2, 3]), true);
  const pitWorld: World = { at: (x, y, z) => (x === -19 && z === 17 && y >= 62 && y <= 66 ? null : x < 0 ? (y <= 66 ? "end_stone" : null) : island.at(x, y, z)) };
  assert.equal(hold(endBot(new Vec3(-18.5, 62, 17.5), pitWorld), [2, 3]), false);
  // g3s-fix-3: the dragon sat at (0.2, 69.9, 0.9), the bot at (11.1, 61, 13.1): 18.6 from it, its scan reached the bot.
  const box3 = endBot(new Vec3(11.1, 61, 13.1), island, new Vec3(0.2, 69.9, 0.9));
  assert.equal(hold(box3, [3, 6]), true, "its look has come: held");
  // Scanning, the bot beyond its 20: in the open 30 out it holds (the look at the scan's end), in the pit it walks on.
  assert.equal(hold(endBot(new Vec3(30.5, 61, 0.5)), [3, 6]), true);
  assert.equal(hold(endBot(new Vec3(-18.5, 62, 17.5), pitWorld), [3, 6]), false);
});
