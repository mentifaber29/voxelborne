// Round 14t (docs/phases/14t.md): z14h-s5's drowning (line a1f6ae18, server 5, 102.2 min). Dry at y 38 in the pocket
// gatherFood's climb had dug into the foot of an aquifer (its water to y 48 under a ceiling of rock and to 57 in a pocket over it,
// no air over any of it),
// the model's mc.goTo({x:-16821, y:38, z:7452}, {range:1}) 2.5 west, into that water; goTo's opening (4o2) dug the two
// cells between, the cave's water came in, and the bot was in it for the 27 minutes to its death. Here, offline on the
// fixtures (testing/cave14t.ts): the place before the opening; goTo refuses that target at once (closedOverHead, 14t's
// case, floodedCaveKnobs.beside); not with the knob off (the line), not water with a surface, not a flooded tunnel no
// higher than the head (4o2's).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { holdsWater } from "./breathing";
import { closedOverHead, floodedCaveKnobs, openingToward, openWaterOf } from "./swim";
import { beforeTheOpening, forLaying, OPEN_TARGET, POCKET_SPOT } from "./testing/cave14t";
import { readSite, siteLookup } from "./testing/siteFixture";

const DEATH = readSite("14t-z14h-s5-cave");
const PRISTINE = readSite("14t-z14h-s5-pristine");
const before = siteLookup(beforeTheOpening(DEATH, PRISTINE)) as unknown as (p: Vec3) => Block | null;
const target = new Vec3(OPEN_TARGET.x, OPEN_TARGET.y, OPEN_TARGET.z);

function withKnob<T>(on: boolean, f: () => T): T {
  const was = floodedCaveKnobs.beside;
  floodedCaveKnobs.beside = on;
  try {
    return f();
  } finally {
    floodedCaveKnobs.beside = was;
  }
}

test("the place before the opening: the pocket dry on rock, the two cells west of it rock, the flooded cave beyond, no air over it", () => {
  const at = (x: number, y: number, z: number): Block | null => before(new Vec3(x, y, z));
  assert.equal(at(-16819, 38, 7452)?.name, "air", "the feet's cell");
  assert.equal(at(-16819, 39, 7452)?.name, "air", "the head's cell");
  assert.equal(at(-16819, 37, 7452)?.boundingBox, "block", "the floor");
  assert.equal(at(-16819, 40, 7452)?.name, "stone", "the stone over the head (the run's pillar refused: water at (-16818, 40, 7452) beside it)");
  assert.ok(holdsWater(at(-16818, 40, 7452)));
  for (const y of [38, 39]) {
    assert.equal(at(-16820, y, 7452)?.name, "stone", `the opening's cell at y ${y}`);
    assert.ok(holdsWater(at(-16821, y, 7452)), `the cave's water at y ${y}`);
  }
  // The run's opening, as the line's openingToward finds it from the feet: those two cells.
  const cells = openingToward(before, { x: POCKET_SPOT.x, y: POCKET_SPOT.y + 0.1, z: POCKET_SPOT.z }, OPEN_TARGET);
  assert.deepEqual(cells?.map((c) => [c.x, c.y, c.z]), [[-16820, 38, 7452], [-16820, 39, 7452]]);
  const water = openWaterOf(before, target);
  assert.equal(water.surface, null, "no air over any of the cells looked at");
  assert.equal(water.cells.size, 8000, "more than its 8000 looked at");
  const ys = [...water.cells].map((k) => Number(k.split(",")[1]));
  assert.equal(Math.max(...ys), 57, "its top: 48 under the ceiling at 49, 57 in the pocket of it over the ceiling");
  assert.ok(Math.min(...ys) <= 38, "down to the feet's height and under");
});

test("goTo from the pocket: the target in the flooded cave beside the head is refused at once (14t), not on the line", () => {
  const water = openWaterOf(before, target);
  const why = withKnob(true, () => closedOverHead(water, OPEN_TARGET, POCKET_SPOT));
  assert.ok(why, "refused");
  assert.match(why!, /^\(-16821, 38, 7452\) is in a flooded cave beside the bot: its water stands up to y 57, 18 over the head's height, with no air over any of it \(the 8000 cells of it nearest, all under rock\).*pick a target out of that water/);
  assert.equal(withKnob(false, () => closedOverHead(water, OPEN_TARGET, POCKET_SPOT)), null, "the line: opened from the side (4o2)");
});

test("14t's case only: not water with a surface, not water no higher than the head (4o2's flooded tunnel), not dry feet over the water's top", () => {
  const water = openWaterOf(before, target);
  withKnob(true, () => {
    assert.equal(closedOverHead({ surface: new Vec3(-16856, 62, 7427), cells: water.cells }, OPEN_TARGET, POCKET_SPOT), null, "a surface: by land to it (w5c)");
    // A flooded tunnel two high beside a dry nook (4o2: airPocket.itest's drop), its top at the head's height.
    const tunnel = new Set<string>();
    for (let x = -20; x <= 20; x++) for (const y of [1, 2]) tunnel.add(`${x},${y},0`);
    assert.equal(closedOverHead({ surface: null, cells: tunnel }, { x: 0, y: 1, z: 0 }, { x: 0.5, y: 1, z: 2.5 }), null, "no higher than the head");
    // The same water one higher: its top over the head.
    const higher = new Set([...tunnel, ...[...tunnel].map((k) => k.replace(/,2,/, ",3,"))]);
    assert.ok(closedOverHead({ surface: null, cells: higher }, { x: 0, y: 1, z: 0 }, { x: 0.5, y: 1, z: 2.5 }), "one over the head");
    // The head at the water's top or over it: not this case.
    assert.equal(closedOverHead(water, OPEN_TARGET, { x: -16818.5, y: 56, z: 7452.5 }), null);
  });
});

test("the place for laying (the drill): the gravel ceiling over the cave's water as stone, nothing else changed, the water's look the same", () => {
  const raw = beforeTheOpening(DEATH, PRISTINE);
  const laid = siteLookup(forLaying(raw)) as unknown as (p: Vec3) => Block | null;
  assert.equal(before(new Vec3(-16819, 49, 7449))?.name, "gravel", "the world's gravel over the cave's top");
  assert.ok(holdsWater(before(new Vec3(-16819, 48, 7449))));
  assert.equal(laid(new Vec3(-16819, 49, 7449))?.name, "stone");
  let changed = 0;
  const K = raw.kept;
  for (let x = K.x0; x <= K.x1; x++) {
    for (let y = K.y0; y <= K.y1; y++) {
      for (let z = K.z0; z <= K.z1; z++) {
        const a = before(new Vec3(x, y, z))?.name;
        const b = laid(new Vec3(x, y, z))?.name;
        if (a === b) continue;
        changed++;
        assert.ok(/^(gravel|sand)$/.test(a ?? "") && b === "stone", `(${x}, ${y}, ${z}) ${a} to ${b}`);
      }
    }
  }
  assert.ok(changed > 20 && changed < 100, `changed ${changed}`);
  const water = openWaterOf(laid, target);
  assert.equal(water.surface, null);
  assert.equal(water.cells.size, 8000);
});
