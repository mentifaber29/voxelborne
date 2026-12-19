// Round 24c (docs/phases/24c.md): z24d's death (snap-0fa94fb2, 160.0 min, "burned to a crisp while fighting Blaze" in
// mc.blazeCage). The second call began 6.3 off the spawner, alight at 17.5, under the cage's phase (the reflexes standing back
// for the cage), and walked the fortress's own way into the room (about 40 blocks round by the stair room) under four blazes for
// 31 s, 17.5 to 0, with no emergency: the cage's emergency was looked for only between the build's blocks. The pure halves
// (blazeCage.ts cageWayKnobs): the knob, when a walk of the way in looks for the emergency, and the run's own health series
// through the emergency's rule (it was due 3 s into the call, at 14 with 7 lost in 5 s).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { cageWayKnobs, emergencyDue, LOSS_WINDOW_MS, wallInStand, wayInEmergency } from "./blazeCage";
import { lossWithin } from "./breakOff";
import { cagePlanKnobs, emergencyWalls, fillable, kindOf, planFor, type CellInfo, type CellLookup, type V3, type WorldNow } from "./cagePlan";
import { readSite } from "./testing/siteFixture";
import { siteWorld } from "./testing/siteWorld";

test("24c: cageWayKnobs.emergency is on by default (CAGE24C=off: the line 9e7bf1e6)", () => {
  assert.deepEqual(cageWayKnobs, { emergency: true });
});

test("24c: a walk of the way in looks for the emergency with the knob on and the cage's phase set (the reflexes standing back), else not", () => {
  assert.equal(wayInEmergency({ knob: true, caged: true }), true);
  assert.equal(wayInEmergency({ knob: true, caged: false }), false);
  assert.equal(wayInEmergency({ knob: false, caged: true }), false);
  assert.equal(wayInEmergency({ knob: false, caged: false }), false);
});

/** z24d's health as its client read it (the trace's vitals, ms of the run), from the first call's end (20 before it) to the death. */
const Z24D_VITALS: Array<[number, number]> = [
  [9564488, 18.5], [9564937, 19], [9565387, 17.5], [9565438, 18], [9565937, 18.5], [9565988, 17], [9566937, 17.5], [9567040, 16.5],
  [9567988, 15.5], [9568978, 16], [9569027, 15], [9569996, 14], [9573851, 12.5], [9574436, 13.5], [9574836, 12.5], [9575869, 11.5],
  [9576837, 10.5], [9577838, 9.5], [9578437, 10.5], [9583438, 9], [9583988, 7], [9584987, 6], [9585987, 5], [9586991, 4],
  [9587986, 3], [9595789, 1.5], [9596786, 0.5]
];
/** The second call's start (its program_start). */
const CALL_AT = 9566970;

test("24c: z24d's health through the emergency's rule (breakOff.ts's drops, 5 s): not due at the call's start, due 3 s in at 14 with 7 lost, again at 9.5 and 10.5 (5.5 lost) and from 7 on", () => {
  const drops: Array<{ t: number; d: number }> = [];
  let last = 20;
  const due: Array<[number, number, number]> = [];
  for (const [t, h] of Z24D_VITALS) {
    if (h < last - 0.01) drops.push({ t, d: last - h });
    last = h;
    const lost = lossWithin(drops, LOSS_WINDOW_MS, t);
    if (t >= CALL_AT && emergencyDue(h, lost)) due.push([t, h, lost]);
  }
  const atCall = Z24D_VITALS.filter(([t]) => t <= CALL_AT).pop()!;
  assert.equal(atCall[1], 17.5);
  assert.equal(emergencyDue(17.5, lossWithin(drops, LOSS_WINDOW_MS, CALL_AT)), false);
  assert.deepEqual(due[0], [9569996, 14, 7]);
  assert.deepEqual(due[1], [9577838, 9.5, 5.5]);
  assert.deepEqual(due[2], [9578437, 10.5, 5.5]);
  assert.ok(due.slice(3).every(([t, h]) => t >= 9583988 && h <= 8));
  assert.equal(due.length, 3 + Z24D_VITALS.filter(([t]) => t >= 9583988).length);
});

/** The place as the call began (the fixture 24c-z24d-cage, read from the run's world; its fires out), as the cage reads it. */
function placeOf(): { lookup: CellLookup; world: WorldNow } {
  const site = readSite("24c-z24d-cage");
  const w = siteWorld(site, () => "minecraft:netherrack");
  const K = site.kept;
  for (let x = K.x0; x <= K.x1; x++) for (let y = K.y0; y <= K.y1; y++) for (let z = K.z0; z <= K.z1; z++) {
    if (/fire$/.test(w.getBlock(new Vec3(x, y, z))?.name ?? "")) w.setBlockStateId(new Vec3(x, y, z), 0);
  }
  const full = (p: V3): boolean => {
    const b = w.getBlock(new Vec3(p.x, p.y, p.z)) as unknown as { boundingBox?: string; shapes?: number[][] } | null;
    return !!b && b.boundingBox === "block" && Array.isArray(b.shapes) && b.shapes.length === 1 && b.shapes[0].join() === "0,0,0,1,1,1";
  };
  const lookup: CellLookup = (x, y, z): CellInfo | null => {
    const b = w.getBlock(new Vec3(x, y, z));
    return b ? { name: b.name, full: full({ x, y, z }) } : null;
  };
  const world: WorldNow = { full, open: (p) => fillable(kindOf(lookup(p.x, p.y, p.z))), post: (p) => /fence/.test(lookup(p.x, p.y, p.z)?.name ?? "") };
  return { lookup, world };
}

test("24c: on z24d's way in the emergency finds walls (wallInStand): on the stair room's roof and at its opening they close; on the soul sand where the call began none the plan's simulation calls closable (an open point; 24c2's cagePlanKnobs.lowTops off, the line)", () => {
  const { lookup, world } = placeOf();
  const plan = planFor(lookup, { x: -627, y: 56, z: -565 }, 3);
  const sides = (s: V3): V3[] | null => emergencyWalls(plan, world, s)?.cells.filter((c) => c.y !== s.y + 2) ?? null;
  // 24c2 (docs/phases/24c2.md): soul sand a support and a floor to the plan with its knob on (blazeCage24c2.test.ts); off here.
  const was = cagePlanKnobs.lowTops;
  cagePlanKnobs.lowTops = false;
  try {
    // Where the call began (-630.6, 57.9, -559.9), the first due 3 s in; where the walk was at the second (-633.5, 57.9, -555.7)
    // and the third (-640.6, 59.9, -555.5): the soul sand slope (soul sand no support to the plan's simulation, cagePlan.ts kindOf).
    for (const at of [{ x: -631, y: 58, z: -560 }, { x: -634, y: 58, z: -556 }, { x: -641, y: 60, z: -556 }]) {
      assert.deepEqual(wallInStand(plan, lookup, at, sides, () => false, true), { stand: at, closable: false }, `${at.x},${at.y},${at.z}`);
    }
    // On the stair room's roof (bricks) and at its opening: closable.
    for (const at of [{ x: -642, y: 59, z: -553 }, { x: -642, y: 59, z: -550 }]) {
      const c = wallInStand(plan, lookup, at, sides, () => false, true);
      assert.equal(c?.closable, true, `${at.x},${at.y},${at.z}`);
    }
  } finally {
    cagePlanKnobs.lowTops = was;
  }
});
