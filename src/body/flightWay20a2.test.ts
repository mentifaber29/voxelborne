// Round 20a2 (docs/phases/20a2.md): the pure decisions of the owner's word on 20a's open point 1 (flightWay.ts deadEndSeenKnobs).
// A walking shooter in sight keeps 13u's dead end read off no more (shooterBarsDeadEnd), the walking shooters are none of the
// group the read splits on (deadEndStrikers), and the leg to the far end stops for the shield at a shot while no striker is
// near (deadEndShieldStop); on the real place (the fixture 20a-z20e-s6-cave): a skeleton in the crawl among the split's members
// shrinks the dead end and moves its far end, the zombies alone give 20a's far end.
import assert from "node:assert/strict";
import { test } from "node:test";
import { REPLACEABLE } from "./blocks";
import { deadEndBehind } from "./deadEnd";
import { DEAD_END_SHIELD_CLEAR, DEAD_END_SHIELD_MS, deadEndSeenKnobs, deadEndShieldStop, deadEndStrikers, shooterBarsDeadEnd } from "./flightWay";
import { reachableCells } from "./reflexes";
import { readSite, siteLookup } from "./testing/siteFixture";
import { WALL_PLANTS, planWalls, type CellLookup } from "./walls";

function withKnobs<T>(set: Partial<typeof deadEndSeenKnobs>, f: () => T): T {
  const was = { ...deadEndSeenKnobs };
  Object.assign(deadEndSeenKnobs, set);
  try {
    return f();
  } finally {
    Object.assign(deadEndSeenKnobs, was);
  }
}

test("20a2 shooterBarsDeadEnd: a walking shooter in sight keeps the dead end read off no more; a blaze or a ghast as before; the knob off, every shooter (13u's)", () => {
  withKnobs({ seen: true }, () => {
    for (const name of ["skeleton", "stray", "bogged", "pillager"]) assert.equal(shooterBarsDeadEnd(name), false, name);
    for (const name of ["blaze", "ghast"]) assert.equal(shooterBarsDeadEnd(name), true, name);
  });
  withKnobs({ seen: false }, () => {
    for (const name of ["skeleton", "stray", "blaze", "ghast"]) assert.equal(shooterBarsDeadEnd(name), true, name);
  });
});

test("20a2 deadEndStrikers: the split's group without the walking shooters, seen or not; the knob off, the whole group", () => {
  const group = [{ name: "zombie" }, { name: "skeleton" }, { name: "wither_skeleton" }, { name: "stray" }, { name: "blaze" }];
  withKnobs({ seen: true }, () => assert.deepEqual(deadEndStrikers(group).map((e) => e.name), ["zombie", "wither_skeleton", "blaze"]));
  withKnobs({ seen: false }, () => assert.deepEqual(deadEndStrikers(group).map((e) => e.name), group.map((e) => e.name)));
  // Skeletons alone: no group to split on (take_cover's, not the walls').
  withKnobs({ seen: true }, () => assert.equal(deadEndStrikers([{ name: "skeleton" }, { name: "bogged" }]).length, 0));
});

test("20a2 deadEndShieldStop: on the leg to the far end, a shot coming, no striker within the clear, under the flight's stops: the stop; else on", () => {
  const leg = { toEnd: true, shot: true, striker: 9, usedMs: 0 };
  withKnobs({ shield: true }, () => {
    assert.equal(deadEndShieldStop(leg), true);
    assert.equal(deadEndShieldStop({ ...leg, striker: Infinity }), true);
    assert.equal(deadEndShieldStop({ ...leg, toEnd: false }), false);
    assert.equal(deadEndShieldStop({ ...leg, shot: false }), false);
    assert.equal(deadEndShieldStop({ ...leg, striker: DEAD_END_SHIELD_CLEAR - 0.1 }), false);
    assert.equal(deadEndShieldStop({ ...leg, striker: DEAD_END_SHIELD_CLEAR }), true);
    assert.equal(deadEndShieldStop({ ...leg, usedMs: DEAD_END_SHIELD_MS }), false);
  });
  withKnobs({ shield: false }, () => assert.equal(deadEndShieldStop(leg), false));
});

test("20a2 the place: the zombies alone give 20a's far end; a skeleton in the crawl among the members shrinks the dead end and moves its far end", () => {
  const site = readSite("20a-z20e-s6-cave");
  const look = siteLookup(site);
  const lookup: CellLookup = (x, y, z) => {
    const b = look({ x, y, z } as never);
    return b ? { name: b.name, boundingBox: b.boundingBox } : null;
  };
  const wallsClose = (c: { x: number; y: number; z: number }): boolean => planWalls(lookup, c, [], (n) => REPLACEABLE.has(n), (n) => WALL_PLANTS.has(n)).canClose;
  // 20a's crowd at its second pick (its measure: the bot up the crawl, the zombies in the passage behind it).
  const here = { x: -13899.5, y: -34, z: 9981.5 };
  const feet = { x: -13900, y: -34, z: 9981 };
  const zombies = [
    { x: -13905.6, y: -36, z: 9974.6 },
    { x: -13903.6, y: -35.2, z: 9976.7 },
    { x: -13904.9, y: -36, z: 9974.9 },
    { x: -13904.5, y: -37, z: 9973.4 },
    { x: -13905.9, y: -38, z: 9972.1 }
  ];
  const alone = deadEndBehind(lookup, here, feet, zombies, reachableCells, wallsClose);
  assert.ok(alone, "a dead end behind the bot");
  assert.deepEqual({ x: alone.end.x, y: alone.end.y, z: alone.end.z }, { x: -13899, y: -34, z: 9983 });
  // A skeleton that sees the bot from the crawl, 3 off: counted as a member, the split cuts the crawl.
  const skeleton = { x: -13902.5, y: -35, z: 9980.5 };
  const withIt = deadEndBehind(lookup, here, feet, [...zombies, skeleton], reachableCells, wallsClose);
  assert.ok(withIt && withIt.cells < alone.cells, JSON.stringify(withIt));
  assert.ok(withIt.end.clear < alone.end.clear, `${withIt.end.clear} against ${alone.end.clear}`);
});
