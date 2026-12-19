// Round 22d (docs/phases/22d.md), phase 2: the sitting dragon's reach as the game has it (dragon.ts sittingReachKnobs), the
// stand at its head's tip (dragonFight.ts headTipCells, GoalHeadTip), the low-health leave at the breath (lowBreath), on
// z22d's own island (the fixture 22d-z22d-portal: its pillar's top at 63, the dragon sitting at 64.0, the ground flat at 61
// with the bot's own pits east of the portal) and on the islands 21g measured.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Movements } from "mineflayer-pathfinder";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { CELL_SLACK, PLACE_SLACK, SITTING_REACH_AROUND, inSittingReachAcross, outOfDragonReach, sittingReachKnobs } from "./dragon";
import { dragonReachAround, dragonReachStepCost } from "./dragonReach";
import { GoalHeadTip, GoalLeaveHead, GoalOutOfBreath, LOW_BREATH_HEALTH, WAIT_RADIUS, groundAt, headTipCells, lowBreathNow, lowStandUnderHead, portalFightKnobs, sittingDragonGoal, waitingSpot } from "./dragonFight";
import { underHeadMovements } from "./combat";
import { breathWalks, clearOf, radiusIn, STAY_SECONDS, type BreathCloud } from "./breath";
import { SITTING_HARM_ACROSS, eyesToHead, heading, inSittingHarm, touchesAcross, yawFacing } from "./sittingHarm";
import { readSite, siteLookup } from "./testing/siteFixture";
import { islandReference, referenceEndStone } from "../eval/endIsland";

const PHASE_AT = 16;
/** z22d's dragon as the world's file left it, sitting on its portal. */
const Z22D = new Vec3(1.06, 64.0, 0.15);
/** Its yaw with its head to the east (+x), as in the death (the cloud at (10.1, 61, -0.3)). */
const EAST = yawFacing(Z22D, { x: 10, z: Z22D.z });

const z22d = siteLookup(readSite("22d-z22d-portal"));

type Look = (p: Vec3) => { name: string; boundingBox: string } | null;

/** mcagent-eval's island near the portal: the pillar's top at 68, the west's feet at 66, the east's at 61 (21g's test). */
const eval68: Look = (p) => {
  const x = Math.floor(p.x);
  const y = Math.floor(p.y);
  const z = Math.floor(p.z);
  const solid = { name: x === 0 && z === 0 ? "bedrock" : "end_stone", boundingBox: "block" };
  if (x === 0 && z === 0) return y <= 68 ? solid : { name: "air", boundingBox: "empty" };
  return y <= (x < 0 ? 65 : 60) ? solid : { name: "air", boundingBox: "empty" };
};

function dragonAt(at: Vec3, yaw: number, phase = 6): Entity {
  const metadata: unknown[] = [];
  metadata[PHASE_AT] = phase;
  return { id: 77, name: "ender_dragon", position: at, yaw, metadata } as unknown as Entity;
}

function endBot(feet: Vec3, look: Look, dragon: Entity | null, health = 20): Bot {
  const registry = { entitiesByName: { ender_dragon: { metadataKeys: [...Array.from({ length: PHASE_AT }, (_, i) => `k${i}`), "phase"] } } };
  const entities: Record<number, Entity> = dragon ? { 77: dragon } : {};
  return {
    game: { dimension: "minecraft:the_end" },
    entity: { position: feet, onGround: true },
    entities,
    registry,
    health,
    blockAt: (p: Vec3) => look(p),
    world: { raycast: () => null },
    on: () => undefined
  } as unknown as Bot;
}

/** The knobs as an arm: the line (12.5 across), `radius` alone (9.96), or the fix (the head's and neck's boxes). */
function arm<T>(which: "line" | "radius" | "fix", run: () => T): T {
  const was = { ...sittingReachKnobs };
  sittingReachKnobs.radius = which !== "line";
  sittingReachKnobs.headTip = which === "fix";
  try {
    return run();
  } finally {
    Object.assign(sittingReachKnobs, was);
  }
}

test("22d A: the sitting reach across: the line's 12.5, radius's 9.96, and with headTip the head's and neck's boxes (at its heading and on its turn to the bot)", () => {
  const dragon = dragonAt(Z22D, EAST);
  assert.ok(Math.abs(SITTING_REACH_AROUND - (SITTING_HARM_ACROSS + 0.5)) < 1e-9);
  // 11 out to the south: the line's reach only.
  const south = { x: Z22D.x, z: Z22D.z + 11 };
  assert.deepEqual((["line", "radius", "fix"] as const).map((a) => arm(a, () => inSittingReachAcross(dragon, south.x, south.z))), [true, false, false]);
  // 9.5 out in front of the head (its tip): in the radius, out of its boxes.
  const tip = { x: Z22D.x + 9.5, z: Z22D.z };
  assert.deepEqual((["line", "radius", "fix"] as const).map((a) => arm(a, () => inSittingReachAcross(dragon, tip.x, tip.z))), [true, true, false]);
  // 7 out beside it (south): its turn to the bot brings the neck over it.
  const beside = { x: Z22D.x, z: Z22D.z + 7 };
  assert.deepEqual((["line", "radius", "fix"] as const).map((a) => arm(a, () => inSittingReachAcross(dragon, beside.x, beside.z))), [true, true, true]);
  assert.equal(inSittingHarm(Z22D, EAST, { x: beside.x, y: 61, z: beside.z }), false, "not at its heading now");
  assert.equal(touchesAcross(Z22D, EAST, beside, 0), true, "on its turn to it");
  // 2 out: the portal under its body, kept in its reach.
  assert.equal(arm("fix", () => inSittingReachAcross(dragon, Z22D.x + 2, Z22D.z)), true);
  // Nothing beyond SITTING_HARM_ACROSS and the slack, at any heading; and 9.4 at a diagonal is touched.
  for (let k = 0; k < 72; k++) {
    const yaw = (k * Math.PI) / 36;
    for (let b = 0; b < 72; b++) {
      const a = (b * Math.PI) / 36;
      const r = SITTING_HARM_ACROSS + CELL_SLACK * Math.SQRT2 + 0.02;
      assert.equal(touchesAcross(Z22D, yaw, { x: Z22D.x + Math.cos(a) * r, z: Z22D.z + Math.sin(a) * r }, CELL_SLACK), false);
    }
  }
  const diagonal = yawFacing(Z22D, { x: Z22D.x + 1, z: Z22D.z + 1 });
  assert.equal(touchesAcross(Z22D, diagonal, { x: Z22D.x + 9.4 / Math.SQRT2, z: Z22D.z + 9.4 / Math.SQRT2 }, 0), true);
  // Down: feet 60 (its height less 4) out of it everywhere, as the line's rule.
  assert.equal(arm("fix", () => outOfDragonReach(dragon, { x: Z22D.x + 6, y: 60, z: Z22D.z })), true);
  assert.equal(arm("fix", () => outOfDragonReach(dragon, { x: Z22D.x + 6, y: 61, z: Z22D.z })), false);
});

test("22d A: the reach reflex on z22d's island: the bot at feet 61 10 to 12.5 out (where the line's reflex cut the fight) in the line's reach, not in the fix's; under the neck in both; at the tip out of it with the fix", () => {
  const dragon = dragonAt(Z22D, EAST);
  for (const [x, z] of [[12, 2], [8, -7], [-9, 5], [3, -11], [-6, -8]]) {
    const bot = endBot(new Vec3(x + 0.5, 61, z + 0.5), z22d, dragon);
    assert.ok(arm("line", () => dragonReachAround(bot)), `line ${x}, ${z}`);
    assert.equal(arm("fix", () => dragonReachAround(bot)), null, `fix ${x}, ${z}`);
  }
  const under = endBot(new Vec3(6.5, 61, 0.5), z22d, dragon);
  assert.ok(arm("line", () => dragonReachAround(under)) && arm("fix", () => dragonReachAround(under)));
  const tip = endBot(new Vec3(Z22D.x + 9.0, 61, Z22D.z), z22d, dragon);
  assert.ok(arm("line", () => dragonReachAround(tip)));
  assert.equal(arm("fix", () => dragonReachAround(tip)), null);
  // A tip stand's cell clear by CELL_SLACK: the bot anywhere the pathfinder takes it as reached is clear by PLACE_SLACK.
  const cells = arm("fix", () => headTipCells(endBot(new Vec3(14.5, 61, 0.5), z22d, dragon), dragon)) ?? [];
  assert.ok(cells.length > 0);
  for (const c of cells) {
    for (const [dx, dz] of [[-0.35, -0.35], [0.35, 0.35], [-0.35, 0.35], [0.35, -0.35]]) {
      assert.equal(touchesAcross(Z22D, EAST, { x: c.x + 0.5 + dx, z: c.z + 0.5 + dz }, PLACE_SLACK), false, JSON.stringify(c));
    }
  }
});

test("22d A: the walks' cells (nav's step cost and the walk in under the head): shut by the boxes with the fix, open at the tip, shut beside the neck", () => {
  const dragon = dragonAt(Z22D, EAST);
  const from = endBot(new Vec3(16.5, 61, 0.5), z22d, dragon);
  // A step's head cell (feet + 1): the tip at (10, 61, 0), beside the neck at (5, 61, 4), 11 out south.
  const cost = (x: number, z: number): number => dragonReachStepCost(from, { x, y: 62, z });
  assert.deepEqual(arm("line", () => [cost(10, 0), cost(5, 4), cost(1, 11)]), [1000, 1000, 1000]);
  assert.deepEqual(arm("fix", () => [cost(10, 0), cost(5, 4), cost(1, 11)]), [0, 1000, 0]);
  type Step = (block: { position?: Vec3 }) => number;
  const shutOf = (): Step => {
    const m = underHeadMovements({ exclusionAreasStep: [] } as unknown as Movements, dragon) as unknown as { exclusionAreasStep: Step[] };
    return m.exclusionAreasStep[m.exclusionAreasStep.length - 1];
  };
  assert.deepEqual(arm("line", () => [shutOf()({ position: new Vec3(10, 62, 0) }), shutOf()({ position: new Vec3(1, 62, 11) })]), [1000, 1000]);
  assert.deepEqual(arm("fix", () => [shutOf()({ position: new Vec3(10, 62, 0) }), shutOf()({ position: new Vec3(5, 62, 4) }), shutOf()({ position: new Vec3(1, 62, 11) })]), [0, 1000, 0]);
  // A cell a block lower (feet 60: head cell 61) is open on either.
  assert.equal(arm("fix", () => shutOf()({ position: new Vec3(5, 61, 4) })), 0);
});

test("22d B: no stand under the head low enough on z22d's island (ground 61, the reach's top 60): the walk in goes to its tip, in front of the head, out of its boxes; on mcagent-eval's the line's stand under it", () => {
  for (const toward of [{ x: 10, z: 0 }, { x: 0, z: -10 }, { x: -7, z: 7 }, { x: 6, z: 8 }]) {
    const yaw = yawFacing(Z22D, toward);
    const dragon = dragonAt(Z22D, yaw);
    const bot = endBot(new Vec3(14.5, 61, 14.5), z22d, dragon);
    assert.equal(lowStandUnderHead(bot, dragon), false);
    const cells = arm("fix", () => headTipCells(bot, dragon));
    assert.ok(cells && cells.length > 0, JSON.stringify(toward));
    const h = heading(yaw);
    for (const c of cells!) {
      const mid = { x: c.x + 0.5, y: c.y, z: c.z + 0.5 };
      assert.equal(c.y, 61);
      assert.equal(inSittingHarm(Z22D, yaw, mid), false);
      assert.equal(inSittingHarm(Z22D, yawFacing(Z22D, mid), mid), false, "on its turn to it");
      assert.ok(eyesToHead(Z22D, yaw, mid) <= 2.75);
      const along = (mid.x - Z22D.x) * h.x + (mid.z - Z22D.z) * h.z;
      assert.ok(along > 8.3, JSON.stringify({ toward, c, along }));
    }
    const goal = arm("fix", () => sittingDragonGoal(bot, dragon, []));
    assert.equal(goal.kind, "head");
    assert.equal(goal.tip, true);
    assert.ok(goal.goal instanceof GoalHeadTip);
    assert.equal(goal.goal.isEnd(cells![0] as never), true);
    // The line: its stand under the head, a block back from it, at feet 60 at most (in the ground there: no stand).
    const line = arm("line", () => sittingDragonGoal(bot, dragon, []));
    assert.equal(line.tip, false);
    assert.equal(arm("line", () => headTipCells(bot, dragon)), null);
  }
  // mcagent-eval's: sitting at 69 over the east's feet 61 (the reach's top 65): a stand under the head (built up to).
  const evalDragon = dragonAt(new Vec3(0.5, 69, 0.5), yawFacing({ x: 0.5, z: 0.5 }, { x: 10, z: 0.5 }));
  const evalBot = endBot(new Vec3(12.5, 61, 0.5), eval68, evalDragon);
  assert.equal(lowStandUnderHead(evalBot, evalDragon), true);
  assert.equal(arm("fix", () => headTipCells(evalBot, evalDragon)), null);
  assert.equal(arm("fix", () => sittingDragonGoal(evalBot, evalDragon, [])).tip, false);
});

test("22d B: the island's own pits under the head are no stand (holeAt): z22d's portal side, the head over (5..8, 0)", () => {
  // The head east over the pits by the portal's rim (feet 60 at (-2..2, -2..2) in ground at 61): the stand a block back
  // from the head lies at (6.6, 0.15): ground 61 there, none low.
  const dragon = dragonAt(Z22D, EAST);
  const bot = endBot(new Vec3(14.5, 61, 0.5), z22d, dragon);
  assert.equal(lowStandUnderHead(bot, dragon), false);
});

test("22d B: its breath over the tip (z22d's cloud at (10.1, 61, -0.3)): out of it first, as under the head; the cloud gone, back to the tip", () => {
  const dragon = dragonAt(Z22D, EAST, 5);
  const cloud: BreathCloud = { id: 52724, position: new Vec3(10.1, 61, -0.3), radius: 5, growth: 0 };
  const cells = arm("fix", () => headTipCells(endBot(new Vec3(14.5, 61, 0.5), z22d, dragon), dragon))!;
  const at = cells[0];
  const bot = endBot(new Vec3(at.x + 0.5, at.y, at.z + 0.5), z22d, dragon);
  const breathing = arm("fix", () => sittingDragonGoal(bot, dragon, [cloud]));
  assert.equal(breathing.kind, "breath", "the cloud over the tip");
  assert.ok(breathing.goal instanceof GoalOutOfBreath);
  (dragon.metadata as unknown[])[PHASE_AT] = 6;
  assert.equal(arm("fix", () => sittingDragonGoal(bot, dragon, [])).kind, "head");
});

test("22d D (lowBreath): at health 10 or less while it breathes, away from the head and out of the clouds; above 10, or looking about, as before", () => {
  const dragon = dragonAt(Z22D, EAST, 5);
  const cells = arm("fix", () => headTipCells(endBot(new Vec3(14.5, 61, 0.5), z22d, dragon), dragon))!;
  const tip = cells[0];
  const low = endBot(new Vec3(tip.x + 0.5, 61, tip.z + 0.5), z22d, dragon, LOW_BREATH_HEALTH);
  assert.equal(lowBreathNow(low, dragon), true);
  const goal = arm("fix", () => sittingDragonGoal(low, dragon, []));
  assert.equal(goal.kind, "breath");
  assert.ok(goal.goal instanceof GoalLeaveHead);
  // The tip is no end (in the cloud foreseen, the head in reach); 12 out to the south at 61 is (out of the clouds and the head).
  assert.equal(arm("fix", () => goal.goal.isEnd({ x: tip.x, y: 61, z: tip.z } as never)), false);
  assert.equal(arm("fix", () => goal.goal.isEnd({ x: 1, y: 61, z: 12 } as never)), true);
  // A stand out of the clouds with the head in reach is no end for the leave: under the head on mcagent-eval's island over
  // the cloud's flat box.
  const evalDragon = dragonAt(new Vec3(0.5, 69, 0.5), yawFacing({ x: 0.5, z: 0.5 }, { x: 10, z: 0.5 }), 5);
  const evalLow = endBot(new Vec3(6.5, 65, 0.5), eval68, evalDragon, 8);
  const leave = arm("fix", () => sittingDragonGoal(evalLow, evalDragon, []));
  assert.ok(leave.goal instanceof GoalLeaveHead);
  const cloud: BreathCloud = { id: 9, position: new Vec3(9.5, 61, 0.5), radius: 5, growth: 0 };
  assert.equal(clearOf(cloud, { x: 6, y: 65, z: 0 }), true, "the stand over the cloud's box");
  assert.equal(new GoalOutOfBreath([cloud], evalDragon, evalLow).isEnd({ x: 6, y: 65, z: 0 } as never), true, "as GoalOutOfBreath: an end");
  assert.equal(new GoalLeaveHead([cloud], evalDragon, evalLow).isEnd({ x: 6, y: 65, z: 0 } as never), false, "leaving the head: not");
  // Above 10, or not breathing, or the knob off: as before.
  assert.equal(lowBreathNow(endBot(new Vec3(tip.x + 0.5, 61, tip.z + 0.5), z22d, dragon, 10.5), dragon), false);
  assert.equal(lowBreathNow(low, dragonAt(Z22D, EAST, 6)), false);
  assert.equal(lowBreathNow(low, dragon, false), false);
  assert.equal(portalFightKnobs.lowBreath, true, "default on");
});

test("22d C: z22d's death (410.9 min): the breath reflex's walk out of the cloud at (10.1, 61, -0.3) from the pit at (11, 60, 1): the line's goes back through the pits, the fix's on the ground at 61", () => {
  const dragon = dragonAt(Z22D, EAST, 5);
  const cloud: BreathCloud = { id: 52724, position: new Vec3(10.1, 61, -0.3), radius: 5, growth: 0 };
  const feet = new Vec3(11, 60, 1);
  const bot = endBot(feet.offset(0.3, 0, 0.5), z22d, dragon, 8.5);
  const clear = (cell: Vec3): boolean => clearOf(cloud, cell);
  const away = (cell: Vec3): boolean => Math.abs(cell.y - cloud.position.y) >= 4 || Math.hypot(cell.x + 0.5 - cloud.position.x, cell.z + 0.5 - cloud.position.z) > radiusIn(cloud, STAY_SECONDS) + 1;
  const solid = (p: Vec3): boolean => z22d(p)?.boundingBox === "block";
  const open = (p: Vec3): boolean => z22d(p)?.boundingBox === "empty";
  const walks = (which: "line" | "fix"): ReturnType<typeof breathWalks> =>
    arm(which, () => breathWalks(bot, feet, clear, away, (cell) => outOfDragonReach(dragon, cell.offset(0.5, 0, 0.5)), open, solid));
  const line = walks("line");
  const fix = walks("fix");
  const lineTo = line.awayTo ?? line.walkTo;
  const fixTo = fix.awayTo ?? fix.walkTo;
  assert.ok(lineTo && fixTo);
  const lineSteps = line.awayTo ? line.awaySteps : line.walkSteps;
  const fixSteps = fix.awayTo ? fix.awaySteps : fix.walkSteps;
  const lineRoute = line.route(lineTo!);
  const fixRoute = fix.route(fixTo!);
  // The line: no ground at 61 within 12.5 of the dragon on the way; the fix: out at 61 in fewer steps.
  assert.ok(lineRoute.some((c) => c.y <= 60), JSON.stringify(lineRoute));
  assert.ok(fixSteps < lineSteps, `${fixSteps} against ${lineSteps}`);
  assert.ok(fixSteps <= 7, `${fixSteps}`);
  assert.ok(fixRoute.slice(1).every((c) => c.y >= 61), JSON.stringify(fixRoute));
  for (const c of fixRoute) assert.equal(arm("fix", () => outOfDragonReach(dragon, c.offset(0.5, 0, 0.5))), true);
  // Its cells out of the cloud's middle, not back across it.
  const crossed = (route: Vec3[]): number => Math.min(...route.map((c) => Math.hypot(c.x + 0.5 - cloud.position.x, c.z + 0.5 - cloud.position.z)));
  assert.ok(crossed(fixRoute) >= Math.hypot(feet.x + 0.5 - cloud.position.x, feet.z + 0.5 - cloud.position.z) - 0.01, `${crossed(fixRoute)}`);
});

/** mcagent-eval's island as its reference has it (the drill's), the pillar's top at 68. */
function evalIsland(): Look {
  const reference = islandReference();
  return (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    if (x === 0 && z === 0) return y <= 68 ? { name: "bedrock", boundingBox: "block" } : { name: "air", boundingBox: "empty" };
    if (y > 66) return { name: "air", boundingBox: "empty" };
    return y < 40 || referenceEndStone(x, y, z, reference) ? { name: "end_stone", boundingBox: "block" } : { name: "air", boundingBox: "empty" };
  };
}

function ledge<T>(on: boolean, run: () => T): T {
  const was = portalFightKnobs.ledgeCloud;
  portalFightKnobs.ledgeCloud = on;
  try {
    return run();
  } finally {
    portalFightKnobs.ledgeCloud = was;
  }
}

test("22d F (ledgeCloud): the drill's waiting spot on mcagent-eval's island beside a fireball's cloud (fix arm, run 1, 37 s): the line's on the step up at (5, 7) over the cloud's ground; the fix's clear of it", () => {
  const island = evalIsland();
  // After the fireball dodge: the bot at (12.4, 61, 5.5), the fireball's cloud 59584 at (7.5, 61, 4.7) with radius 3.8, growing.
  const bot = endBot(new Vec3(12.4, 61, 5.5), island, null);
  const cloud: BreathCloud = { id: 59584, position: new Vec3(7.5, 61, 4.7), radius: 3.8, growth: 4 / 30 };
  const reach = radiusIn(cloud, STAY_SECONDS) + 1;
  const line = ledge(false, () => waitingSpot(bot, [cloud]));
  assert.ok(Math.abs(line.x - 5.3) < 0.05 && Math.abs(line.z - 7.3) < 0.05, `the drill's GoalWaitStand(5.3, 7.3): ${JSON.stringify(line)}`);
  const lineFeet = groundAt(bot, line.x, line.z)!;
  assert.equal(lineFeet, 62, "a step up");
  assert.ok(Math.hypot(Math.floor(line.x) + 0.5 - 7.5, Math.floor(line.z) + 0.5 - 4.7) < reach, "within the cloud's reach across");
  assert.equal(clearOf(cloud, { x: Math.floor(line.x), y: lineFeet, z: Math.floor(line.z) }), true, "clearOf counts the step's cell out of it");
  // Its ground below, a block lower beside it: (6, 7) and (6, 8), the way the walk came down into the cloud.
  for (const [x, z] of [[6, 7], [6, 8]]) {
    assert.equal(groundAt(bot, x + 0.5, z + 0.5), 61, `(${x}, ${z})`);
    assert.equal(clearOf(cloud, { x, y: 61, z }), false, `(${x}, ${z}) in the cloud`);
  }
  const fix = ledge(true, () => waitingSpot(bot, [cloud]));
  const feet = groundAt(bot, fix.x, fix.z)!;
  assert.ok(Math.abs(Math.hypot(fix.x, fix.z) - WAIT_RADIUS) < 0.01, `9 out still: ${JSON.stringify(fix)}`);
  for (const y of [feet, feet - 1]) assert.equal(clearOf(cloud, { x: Math.floor(fix.x), y, z: Math.floor(fix.z) }), true, `clear at ${y}: ${JSON.stringify(fix)}`);
  // No cloud, or one away from the spot: the same spot either way.
  for (const clouds of [[], [{ ...cloud, position: new Vec3(-7.5, 66, -4.7) }]]) {
    assert.deepEqual(ledge(true, () => waitingSpot(bot, clouds)), ledge(false, () => waitingSpot(bot, clouds)));
  }
});
