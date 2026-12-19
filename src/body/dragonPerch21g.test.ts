// Round 21g (docs/phases/21g.md): the portal fight's heights from the exit portal of the island the bot is on. z21a's
// island had its pillar's top at 65, three lower than mcagent-eval's 68, the island of every earlier win; the waiting
// stand 9 out at feet 62 and 63 was in the reach of the landing and the sitting dragon there.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { GoalOutOfBreath, OUT_OF_REACH_RADIUS, WAIT_RADIUS, dragonFromServer, groundAt, holeAt, lowGroundAt, portalFightKnobs, waitingSpot } from "./dragonFight";
import { holeDepth, upHigh } from "./dragonCharge";
import { islandY, sittingReachKnobs } from "./dragon";
import { EXIT_PORTAL_COST, exitPortalStepCost } from "./nav";
import { GoalOutOfDragonReach, dragonReachAround, dragonReachStepCost, islandKnobs, outOfLandingReach, perchY, pillarTop } from "./dragonReach";
import { homeKnobs } from "./endExit";
import { showStand, showsAt } from "./dragonSight";
import { fightSprintingOut } from "./breath";
import { readSite, siteLookup } from "./testing/siteFixture";
import { islandReference, referenceEndStone } from "../eval/endIsland";

const PHASE_AT = 16;
const solid = (name: string): Block => ({ name, boundingBox: "block" }) as unknown as Block;
const AIR = { name: "air", boundingBox: "empty" } as unknown as Block;

/** An End island: the pillar at (0, 0) up to `top`, the ground's top block at `floor(x, z)`. */
function island(top: number, floor: (x: number, z: number) => number): (p: Vec3) => Block {
  return (p: Vec3) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    if (x === 0 && z === 0) return y <= top ? solid("bedrock") : AIR;
    return y <= floor(x, z) ? solid("end_stone") : AIR;
  };
}
/** z21a's island by the portal (its region file): flat, the feet at 62 and 63 (the top blocks at 61 and 62). */
const z21a = island(65, (x, z) => (Math.hypot(x, z) < 8 ? 62 : x < 0 ? 62 : 61));
/** mcagent-eval's: the pillar's top at 68, the west half's feet at 66, the east's at 61. */
const eval68 = island(68, (x) => (x < 0 ? 65 : 60));

function endBot(feet: Vec3, blockAt: (p: Vec3) => Block, dragon?: { at: Vec3; phase: number }): Bot {
  const registry = { entitiesByName: { ender_dragon: { metadataKeys: [...Array.from({ length: PHASE_AT }, (_, i) => `k${i}`), "phase"] } } };
  const entities: Record<number, Entity> = {};
  if (dragon) {
    const metadata: unknown[] = [];
    metadata[PHASE_AT] = dragon.phase;
    entities[77] = { id: 77, name: "ender_dragon", position: dragon.at, metadata } as unknown as Entity;
  }
  return { game: { dimension: "minecraft:the_end" }, entity: { position: feet, onGround: true }, entities, registry, blockAt, world: { raycast: () => null }, on: () => undefined } as unknown as Bot;
}

function withKnob<T>(on: boolean, run: () => T): T {
  const was = islandKnobs.on;
  islandKnobs.on = on;
  try {
    return run();
  } finally {
    islandKnobs.on = was;
  }
}

test("21g: the pillar's top is the highest block with a collision box at (0, 0); null where the column is not loaded or empty", () => {
  assert.equal(pillarTop((y) => (y <= 65 ? solid("bedrock") : AIR)), 65);
  assert.equal(pillarTop((y) => (y <= 68 ? solid("bedrock") : AIR)), 68);
  assert.equal(pillarTop(() => AIR), null);
  assert.equal(pillarTop((y) => (y > 90 ? AIR : null)), null);
});

test("21g: the perch is the island's: 0.9 over its pillar's top; mcagent-eval's 68.9 as before; the line's 68.9 with the knob off or out of the End", () => {
  withKnob(true, () => {
    assert.equal(perchY(endBot(new Vec3(9.5, 63, 0.5), z21a)).toFixed(1), "65.9");
    assert.equal(perchY(endBot(new Vec3(9.5, 61, 0.5), eval68)).toFixed(1), "68.9");
    const overworld = endBot(new Vec3(9.5, 63, 0.5), z21a);
    (overworld as unknown as { game: { dimension: string } }).game.dimension = "minecraft:overworld";
    assert.equal(perchY(overworld).toFixed(1), "68.9");
    assert.equal(perchY(endBot(new Vec3(9.5, 63, 0.5), () => null as unknown as Block)).toFixed(1), "68.9", "not loaded, never read");
  });
  withKnob(false, () => assert.equal(perchY(endBot(new Vec3(9.5, 63, 0.5), z21a)).toFixed(1), "68.9"));
});

test("21g: the landing reach from the perch: on z21a's island the feet at 61 or lower within 12.5; from 68.9 at 64 or lower, as before", () => {
  assert.equal(outOfLandingReach({ x: 9.5, y: 63, z: 0.5 }), true, "the line: 63 counted out");
  assert.equal(outOfLandingReach({ x: 9.5, y: 63, z: 0.5 }, 65.9), false);
  assert.equal(outOfLandingReach({ x: 9.5, y: 62, z: 0.5 }, 65.9), false);
  assert.equal(outOfLandingReach({ x: 9.5, y: 61, z: 0.5 }, 65.9), true);
  assert.equal(outOfLandingReach({ x: 13.5, y: 63, z: 0.5 }, 65.9), true, "beyond 12.5 across");
  assert.equal(outOfLandingReach({ x: 9.5, y: 64, z: 0.5 }, 68.9), true);
  assert.equal(outOfLandingReach({ x: 9.5, y: 65, z: 0.5 }, 68.9), false);
});

test("21g: z21a's waiting spot: 9 out on the line (in the reach there), 14.5 out with the fix; mcagent-eval's 9 out on the low east either way", () => {
  const from = new Vec3(20.5, 62, 0.5);
  const line = withKnob(false, () => waitingSpot(endBot(from, z21a), []));
  assert.ok(Math.abs(Math.hypot(line.x, line.z) - WAIT_RADIUS) < 0.01, JSON.stringify(line));
  const fix = withKnob(true, () => waitingSpot(endBot(from, z21a), []));
  assert.ok(Math.abs(Math.hypot(fix.x, fix.z) - OUT_OF_REACH_RADIUS) < 0.01, JSON.stringify(fix));
  for (const on of [false, true]) {
    const east = withKnob(on, () => waitingSpot(endBot(from, eval68), []));
    assert.ok(Math.abs(east.x - WAIT_RADIUS) < 0.1 && Math.abs(east.z) < 0.6, `${on}: ${JSON.stringify(east)}`);
  }
});

test("21g: a hole 9 out is no waiting spot: z21a's charge holes (feet 61 in ground at 63) were the only cells 9 out below its landing reach; low ground 9 out as on mcagent-eval's east still is", () => {
  // z21a's ground round the portal at feet 63 (the fixture), the bot's own hole 2 deep at (9, 0), on its bearing.
  const holed = island(65, (x, z) => (x === 9 && z === 0 ? 60 : 62));
  const from = new Vec3(20.5, 63, 0.5);
  assert.equal(withKnob(true, () => lowGroundAt(endBot(from, holed), { x: 9, z: 0.1 }, 65.9)), false);
  const fix = withKnob(true, () => waitingSpot(endBot(from, holed), []));
  assert.ok(Math.abs(Math.hypot(fix.x, fix.z) - OUT_OF_REACH_RADIUS) < 0.01, JSON.stringify(fix));
  // The line's one cell: the hole is out of the reach from 68.9 as all of that ground is; 9 out either way.
  const line = withKnob(false, () => waitingSpot(endBot(from, holed), []));
  assert.ok(Math.abs(Math.hypot(line.x, line.z) - WAIT_RADIUS) < 0.01, JSON.stringify(line));
  // mcagent-eval's low east: the stretch round the spot is low, 9 out as before.
  assert.equal(lowGroundAt(endBot(from, eval68), { x: 9, z: 0 }, 68.9), true);
  // The version workaround's stand (showStand) passes the hole over too: here no other ground shows the bot out of the reach.
  assert.deepEqual(withKnob(true, () => showStand(endBot(from, holed), [])), null);
});

/** 22d: as 21g measured it, on the line's 12.5 across for the sitting dragon (dragon.ts sittingReachKnobs off; 22d's own in sittingReach22d.test.ts). */
function line22d<T>(run: () => T): T {
  const was = { ...sittingReachKnobs };
  sittingReachKnobs.radius = false;
  sittingReachKnobs.headTip = false;
  try {
    return run();
  } finally {
    Object.assign(sittingReachKnobs, was);
  }
}

test("21g: the dragon landing on z21a's portal reaches the bot 9 out at feet 63 (the reflex knows it with the fix); the sitting dragon's reach is its own place either way", () => line22d(() => {
  const landing = { at: new Vec3(0.5, 66.5, 0.5), phase: 3 };
  assert.equal(withKnob(false, () => dragonReachAround(endBot(new Vec3(9.5, 63, 0.5), z21a, landing))), null);
  const fix = withKnob(true, () => dragonReachAround(endBot(new Vec3(9.5, 63, 0.5), z21a, landing)));
  assert.ok(fix && Math.abs(fix.safeFeet - 61.1) < 0.01, JSON.stringify(fix?.safeFeet));
  assert.equal(withKnob(true, () => dragonReachAround(endBot(new Vec3(14.5, 63, 0.5), z21a, landing))), null, "14.5 out");
  // Sitting at 65.8 (z21a's), 8.5 out at 63 (its 253.9): in its reach on the line too (out_of_dragon_reach's 15 cuts).
  const sitting = { at: new Vec3(0.5, 65.8, 0.5), phase: 6 };
  for (const on of [false, true]) assert.ok(withKnob(on, () => dragonReachAround(endBot(new Vec3(9, 63, 0.5), z21a, sitting))), `${on}`);
}));

test("21g: the version workaround's stand: 9 out at feet 63 on z21a's island shows the bot on the line, not with the fix (in the landing reach)", () => {
  const bot = endBot(new Vec3(9.5, 63, 0.5), z21a);
  assert.equal(withKnob(false, () => showsAt(bot, { x: 9.5, y: 63, z: 0.5 }, [])), true);
  assert.equal(withKnob(true, () => showsAt(bot, { x: 9.5, y: 63, z: 0.5 }, [])), false);
  // mcagent-eval's low east as before.
  const eval1 = endBot(new Vec3(9.5, 61, 0.5), eval68);
  assert.equal(withKnob(true, () => showsAt(eval1, { x: 9.5, y: 61, z: 0.5 }, [])), true);
});

test("21g: the column not loaded after a read: the bot's last perch is kept, not mcagent-eval's", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  withKnob(true, () => {
    let loaded = true;
    const bot = endBot(new Vec3(9.5, 63, 0.5), (p) => (loaded ? z21a(p) : (null as unknown as Block)));
    assert.equal(perchY(bot).toFixed(1), "65.9");
    loaded = false;
    t.mock.timers.tick(10_000);
    assert.equal(perchY(bot).toFixed(1), "65.9", "kept");
  });
});

test("21g: every height of the End fight measured on mcagent-eval's island moves with the island's perch (islandY); the line's with the knob off", () => {
  // An island 20 higher than mcagent-eval's: the pillar's top at 88, the ground's feet at 86.
  const high = island(88, () => 85);
  withKnob(true, () => {
    const bot = endBot(new Vec3(9.5, 86, 0.5), high);
    assert.equal(islandY(bot, 75).toFixed(1), "95.0");
    assert.equal(groundAt(bot, 9.5, 0.5), 86, "the ground read from the island's height down");
    assert.equal(upHigh(bot), false, "its own ground is not up high");
    assert.equal(upHigh(endBot(new Vec3(30.5, 96, 0.5), high)), true, "a tower 10 over it is");
    const low = endBot(new Vec3(9.5, 63, 0.5), z21a);
    assert.equal(islandY(low, 75).toFixed(1), "72.0");
    assert.equal(upHigh(endBot(new Vec3(30.5, 72, 0.5), z21a)), true);
  });
  withKnob(false, () => {
    const bot = endBot(new Vec3(9.5, 86, 0.5), high);
    assert.equal(islandY(bot, 75), 75);
    assert.equal(groundAt(bot, 9.5, 0.5), null, "the line read the ground from 80 down only");
    assert.equal(upHigh(bot), true, "the line took the high island's ground for a tower");
  });
  // The walks' price on the exit portal's cells (nav.ts): its window of heights round the island's portal.
  assert.equal(exitPortalStepCost("minecraft:the_end", { x: 0, y: 85, z: 0 }), 0, "over mcagent-eval's portal");
  assert.equal(exitPortalStepCost("minecraft:the_end", { x: 0, y: 85, z: 0 }, 88.9), EXIT_PORTAL_COST, "the portal of an island 20 higher");
  assert.equal(exitPortalStepCost("minecraft:the_end", { x: 0, y: 62, z: 0 }, 65.9), EXIT_PORTAL_COST, "z21a's portal");
  // The charge hole (the owner's 2 deep, deeper on high ground): high from the island's perch.
  assert.equal(holeDepth(66), 3);
  assert.equal(holeDepth(63, 65.9), 3, "z21a's ground at 63 is as high under its perch as 66 under mcagent-eval's");
  assert.equal(holeDepth(62, 65.9), 2);
});

test("21g serverDragon off by default (the owner, 2026-12-06: the perception stays vanilla)", () => {
  if (process.env.PORTAL_SERVER_DRAGON === undefined) assert.equal(portalFightKnobs.serverDragon, false);
  assert.equal(dragonFromServer({ name: "ender_dragon" }, { atPortal: true }, false), false);
});

test("21g serverDragon: the portal fight's dragon by name is taken from the server's data; not another name, not without atPortal, not with the knob off", () => {
  assert.equal(dragonFromServer({ name: "ender_dragon" }, { atPortal: true }, true), true);
  assert.equal(dragonFromServer({ name: "ender_dragon" }, {}, true), false, "a plain attack: as the eyes see");
  assert.equal(dragonFromServer({ name: "ender_dragon" }, undefined, true), false);
  assert.equal(dragonFromServer({ name: "enderman" }, { atPortal: true }, true), false);
  assert.equal(dragonFromServer({ name: "ender_dragon" }, { atPortal: true }, false), false, "the line");
});

test("21g, 21f's open point: a dead dragon on the portal has no reach (its sitting phase kept through its death); with homeKnobs.inPortal off as the line", () => line22d(() => {
  const sitting = { at: new Vec3(0.5, 65.8, 0.5), phase: 6 };
  const bot = endBot(new Vec3(9, 63, 0.5), z21a, sitting);
  assert.ok(dragonReachAround(bot), "alive: in its reach");
  (bot.entities[77] as unknown as { health: number }).health = 0;
  assert.equal(dragonReachAround(bot), null, "dead: no reach");
  // The walks' cells: from 14.5 out, a cell 5 out at feet 63 is shut while it lives, open once it is dead.
  const alive = endBot(new Vec3(14.5, 62, 0.5), z21a, sitting);
  assert.equal(dragonReachStepCost(alive, { x: 5, y: 64, z: 0 }), 1000, "alive: shut");
  const dead = endBot(new Vec3(14.5, 62, 0.5), z21a, sitting);
  (dead.entities[77] as unknown as { health: number }).health = 0;
  assert.equal(dragonReachStepCost(dead, { x: 5, y: 64, z: 0 }), 0, "dead: open");
  const was = homeKnobs.inPortal;
  homeKnobs.inPortal = false;
  try {
    assert.ok(dragonReachAround(bot), "the line: its reach as alive");
  } finally {
    homeKnobs.inPortal = was;
  }
}));

test("21g sprintGrace: the portal fight's own sprint out of the sitting dragon's breath is let run for its time, at health enough", () => {
  const now = 1_000_000;
  // None under way, or over.
  assert.equal(fightSprintingOut(undefined, 20, now), null);
  assert.equal(fightSprintingOut(0, 20, now), null);
  assert.equal(fightSprintingOut(now - 1, 20, now), null);
  // Under way: what is left of it, as long as the health outlasts a hit a second and one more (programWalkingOut's rule).
  assert.equal(fightSprintingOut(now + 2250, 20, now), 2250);
  assert.equal(fightSprintingOut(now + 2250, 16, now), null, "3 s: 4 x 3 + 4 = 16 is not more");
  assert.equal(fightSprintingOut(now + 900, 9, now), 900);
  assert.equal(fightSprintingOut(now + 900, 8, now), null);
  // On by default.
  if (process.env.PORTAL_SPRINT_GRACE === undefined) assert.equal(portalFightKnobs.sprintGrace, true);
});

/** z21a's island by the portal as its region files had it (the fixture 21g-z21a-portal: -28 to 28 across, 56 to 80 up), air above. */
function z21aFixture(): (p: Vec3) => Block {
  const site = readSite("21g-z21a-portal");
  const look = siteLookup(site);
  return (p: Vec3) => (Math.floor(p.y) > site.kept.y1 ? AIR : ((look(p) as unknown as Block | null) ?? (null as unknown as Block)));
}

/** mcagent-eval's island as the game makes it (src/eval/endIsland.ts's reference: its end stone from 40 to 66), the pillar's top at 68. */
function evalReference(): (p: Vec3) => Block {
  const reference = islandReference();
  return (p: Vec3) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    if (x === 0 && z === 0) return y <= 68 ? solid("bedrock") : AIR;
    if (y > 66) return AIR;
    return y < 40 || referenceEndStone(x, y, z, reference) ? solid("end_stone") : AIR;
  };
}

function withNoHole<T>(on: boolean, run: () => T): T {
  const was = portalFightKnobs.noHole;
  portalFightKnobs.noHole = on;
  try {
    return run();
  } finally {
    portalFightKnobs.noHole = was;
  }
}

/** The waiting spots from every bearing 12 out (a 120th of a turn apart), as cells with their feet. */
function spotsRound(blockAt: (p: Vec3) => Block): Array<{ x: number; z: number; feet: number | null; hole: boolean; across: number }> {
  const probe = endBot(new Vec3(20.5, 63, 0.5), blockAt);
  const spots = [];
  for (let a = 0; a < 120; a++) {
    const b = (a * Math.PI) / 60;
    const x = Math.cos(b) * 12;
    const z = Math.sin(b) * 12;
    const bot = endBot(new Vec3(x, groundAt(probe, x, z) ?? 63, z), blockAt);
    const spot = waitingSpot(bot, []);
    spots.push({ x: Math.floor(spot.x), z: Math.floor(spot.z), feet: groundAt(bot, spot.x, spot.z), hole: holeAt(bot, spot.x, spot.z), across: Math.hypot(spot.x, spot.z) });
  }
  return spots;
}

test("21g noHole: z21a's own pits by the portal are holes, its ground is not; the waiting spot is never in one with the knob, in (11, -10) without; mcagent-eval's island has none 6 to 17 out, its spots the same", () => {
  const z21a = z21aFixture();
  const bot = endBot(new Vec3(20.5, 63, 0.5), z21a);
  assert.equal(perchY(bot).toFixed(1), "65.9", "z21a's pillar read from the fixture");
  // The pits of z21a's own fight, the feet at 60 and 61 in the ground at 62 and 63; the review's bot was hurt in (4, -10).
  for (const [x, z] of [[4, -10], [4, -9], [6, -8], [7, -9], [8, -8], [9, -10], [11, -10], [6, 6], [5, 7]]) assert.equal(holeAt(bot, x + 0.5, z + 0.5), true, `(${x}, ${z})`);
  // Its ground, and (12, -10): a block lower beside the hole at (11, -10), no hole itself.
  for (const [x, z] of [[9, 0], [14, 3], [-9, 0], [0, 14], [-10, -10], [12, -10]]) assert.equal(holeAt(bot, x + 0.5, z + 0.5), false, `(${x}, ${z})`);
  withKnob(true, () => {
    const fix = withNoHole(true, () => spotsRound(z21a));
    assert.deepEqual(fix.filter((s) => s.hole), [], "no waiting spot in a hole");
    assert.ok(fix.every((s) => Math.abs(s.across - OUT_OF_REACH_RADIUS) < 0.01), "14.5 out all round (no low ground 9 out)");
    const line = withNoHole(false, () => spotsRound(z21a));
    assert.ok(line.some((s) => s.hole && s.x === 11 && s.z === -10 && s.feet === 60), "without the knob: the hole at (11, -10), feet 60");
  });
  // mcagent-eval's island: no hole round the portal; the knob changes no spot, the low east 9 out as before.
  const evalIsland = evalReference();
  const probe = endBot(new Vec3(20.5, 63, 0.5), evalIsland);
  for (let x = -18; x <= 18; x++) {
    for (let z = -18; z <= 18; z++) {
      const across = Math.hypot(x + 0.5, z + 0.5);
      if (across >= 6 && across <= 17) assert.equal(holeAt(probe, x + 0.5, z + 0.5), false, `mcagent-eval (${x}, ${z})`);
    }
  }
  withKnob(true, () => {
    const on = withNoHole(true, () => spotsRound(evalIsland));
    const off = withNoHole(false, () => spotsRound(evalIsland));
    assert.deepEqual(on, off);
    assert.ok(on.some((s) => Math.abs(s.across - WAIT_RADIUS) < 0.01 && s.x > 0), "the low east 9 out");
  });
  if (process.env.PORTAL_NO_HOLE === undefined) assert.equal(portalFightKnobs.noHole, true, "on by default");
});

test("21g noHole: the way out of the sitting dragon's breath and the way down out of its landing reach end in no hole on z21a's island; without the knob in its pits", () => {
  const z21a = z21aFixture();
  const bot = endBot(new Vec3(5.5, 63, -11.5), z21a);
  const dragon = { id: 77, name: "ender_dragon", position: new Vec3(0.5, 65.9, 0.5) } as unknown as Entity;
  // Its breath on the ground at 62 a block north-west of the review's pit (4, -10): the pit, 2 below it, is out of the cloud.
  const cloud = { id: 1, position: new Vec3(4.5, 62, -8.5), radius: 5, growth: 0 };
  const breath = new GoalOutOfBreath([cloud], dragon, bot);
  const pit = { x: 4, y: 60, z: -10 };
  const open = { x: -3, y: 62, z: -14 };
  withNoHole(false, () => assert.equal(breath.isEnd(pit), true, "the line: the pit is out of the breath"));
  withNoHole(true, () => {
    assert.equal(breath.isEnd(pit), false, "no hole");
    assert.equal(breath.isEnd(open), true, "the open ground out of the cloud and the reach");
    assert.equal(new GoalOutOfBreath([cloud], dragon).isEnd(pit), true, "with no bot (the reflex's) as before");
  });
  // The landing reach from z21a's perch: the feet at 61 or lower within 12.5. Its pits and a hole dug 2 down in its ground at
  // 63 are no way out with the knob; its own ground at 61 (12, -10) and 13 out across are.
  const reach = { dragon, phase: 3, x: 0, z: 0, safeFeet: 61.1 };
  const down = new GoalOutOfDragonReach(reach, 61, bot);
  withNoHole(false, () => assert.equal(down.isEnd(pit), true));
  withNoHole(true, () => {
    assert.equal(down.isEnd(pit), false, "the pit");
    assert.equal(down.isEnd({ x: 9, y: 61, z: 0 }), false, "dug 2 down in the ground at 63");
    assert.equal(down.isEnd({ x: 12, y: 61, z: -10 }), true, "the ground at 61");
    assert.equal(down.isEnd({ x: 13, y: 63, z: 3 }), true, "13 out across");
  });
});
