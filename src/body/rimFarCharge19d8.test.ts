// Round 19d8 (docs/phases/19d8.md, the owner's 183): where off_the_rim would find no stand within reach clear of the push and no
// way back, a mob coming is read out to RIM_CHARGE_FAR_LOOK (10) instead of RIM_CHARGE_LOOK (8) (rimCharge.ts rimChargeKnobs.far,
// rimFarChargeOf, rimChargeNow). Offline: the look's reach, z11a's corner (the fixture 11p-z11a-rim, rimFence11p's far12 ways in:
// no stand within 3, no way back), z10s-s5's ledge (11d-z10s-ledge: a stand on the plateau with a shield, the slope's way back
// without), and the reflexes' reading from a bot: told in both arms, answered with the knob only.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { ClosingWatch, RIM_CHARGE_FAR_LOOK, RIM_CHARGE_LOOK, RIM_CHARGE_NOTE, rimChargeKnobs, rimChargeNow, rimChargeOf, rimFarChargeOf, type RimChargeRead } from "./rimCharge";
import { firstFenceSeen } from "./rimFence";
import { readSite, siteLookup } from "./testing/siteFixture";

type Cell = { name: string; boundingBox: string };
const Z11A = siteLookup(readSite("11p-z11a-rim")) as unknown as (p: Vec3) => Cell | null;
const LEDGE = siteLookup(readSite("11d-z10s-ledge")) as unknown as (p: Vec3) => Cell | null;
const CORNER = { x: 2069.1, y: 97, z: 93.05 };
/** rimFence11p's far12 places: 12.0 off to the south-east (far's way), 13.2 to the east-south-east. */
const SE = { x: 2078.5, y: 98, z: 100.5 };
const E = { x: 2081.5, y: 98, z: 97.5 };
const toward = (m: { x: number; y: number; z: number }, d: number): { x: number; y: number; z: number } => {
  const dx = CORNER.x - m.x;
  const dz = CORNER.z - m.z;
  const len = Math.hypot(dx, dz);
  const k = (Math.hypot(m.x - CORNER.x, m.z - CORNER.z) - d) / len;
  return { x: m.x + dx * k, y: m.y, z: m.z + dz * k };
};
const off = (p: { x: number; y: number; z: number }, from: { x: number; y: number; z: number } = CORNER): number => Math.round(Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z) * 10) / 10;

test("19d8 the knob and the looks: out to 10 on (the owner's 183), the line's 8, the watch noting two more", () => {
  assert.equal(rimChargeKnobs.far, true);
  assert.equal(RIM_CHARGE_LOOK, 8);
  assert.equal(RIM_CHARGE_FAR_LOOK, 10);
  assert.equal(RIM_CHARGE_NOTE, 12);
});

test("19d8 rimChargeOf: the line's look of 8 by default (11d's tests unchanged), 10 when asked", () => {
  const at = toward(SE, 9.5);
  const m = [{ id: 3, name: "hoglin", position: at, distance: off(at) }];
  assert.equal(rimChargeOf(Z11A, CORNER, m, 20), null, "beyond the line's look");
  const c = rimChargeOf(Z11A, CORNER, m, 20, RIM_CHARGE_FAR_LOOK);
  assert.ok(c);
  assert.equal(c.distance, off(at));
  assert.ok(firstFenceSeen(c.distance, []), "19d6's gate open from there");
  const beyond = toward(SE, 10.4);
  assert.equal(rimChargeOf(Z11A, CORNER, [{ id: 3, name: "hoglin", position: beyond, distance: off(beyond) }], 20, RIM_CHARGE_FAR_LOOK), null, "beyond 10");
});

test("19d8 rimFarChargeOf at z11a's corner (rimFence11p far12, farpair12): from 8.5 to 10 on both ways in, no stand within 3 and no way back", () => {
  for (const d of [8.5, 9, 9.5, 10]) {
    const a = toward(SE, d);
    const b = toward(E, d + 1.2);
    const one = rimFarChargeOf(Z11A, CORNER, [{ id: 1, name: "hoglin", position: a, distance: off(a) }], [], 20, true, [CORNER], () => false);
    assert.ok(one, `the charge from ${d} off`);
    assert.equal(one.noWay, true, `no stand and no way back with the first ${d} off`);
    const ea = toward(E, d);
    const east = rimFarChargeOf(Z11A, CORNER, [{ id: 2, name: "hoglin", position: ea, distance: off(ea) }], [], 20, true, [CORNER], () => false);
    assert.ok(east && east.noWay, `from the east-south-east ${d} off`);
    const pair = rimFarChargeOf(
      Z11A,
      CORNER,
      [
        { id: 1, name: "hoglin", position: a, distance: off(a) },
        { id: 2, name: "hoglin", position: b, distance: off(b) }
      ],
      [],
      20,
      true,
      [CORNER],
      () => false
    );
    assert.ok(pair && pair.noWay, `the pair, the first ${d} off`);
    assert.equal(pair.charge.id, 1, "the nearest first");
  }
});

test("19d8 rimFarChargeOf on z10s-s5's ledge: a stand on the plateau with a shield, the slope's way back without: the line's look there", () => {
  const stood = { x: -1472.3, y: 54, z: -2258.5 };
  const slope = [
    { x: -1466.5, y: 50, z: -2257.5 },
    { x: -1467.5, y: 51, z: -2257.5 },
    { x: -1468.5, y: 52, z: -2257.5 },
    { x: -1469.5, y: 53, z: -2257.5 },
    { x: -1470.5, y: 54, z: -2257.5 },
    { x: -1471.5, y: 54, z: -2257.5 }
  ];
  const at = { x: -1480.5, y: 55, z: -2253.5 };
  const m = [{ id: 7, name: "hoglin", position: at, distance: off(at, stood) }];
  assert.ok(m[0].distance > RIM_CHARGE_LOOK && m[0].distance <= RIM_CHARGE_FAR_LOOK, String(m[0].distance));
  assert.equal(rimFarChargeOf(LEDGE, stood, m, [], 20, true, [], () => false)?.noWay, false, "a stand with the shield up");
  assert.equal(rimFarChargeOf(LEDGE, stood, m, [], 20, false, slope, () => false)?.noWay, false, "the way back down the slope");
  assert.equal(rimFarChargeOf(LEDGE, stood, m, [], 20, false, [], () => false)?.noWay, true, "neither: no shield, no track");
  assert.equal(rimFarChargeOf(LEDGE, stood, m, [], 20, false, slope, () => true)?.noWay, true, "the slope's points beside lava");
});

/** A bot at z11a's corner (or `feet` on `place`) with a shield (or none) and the given mobs; its `rim_charge` readings. */
function cornerBot(mobs: Array<{ id: number; name: string; position: Vec3 }>, place = Z11A, feet = CORNER, shield = true): { bot: Bot; reads: RimChargeRead[] } {
  const entity = { id: 1, position: new Vec3(feet.x, feet.y, feet.z), onGround: true };
  const entities: Record<number, unknown> = { 1: entity };
  for (const m of mobs) entities[m.id] = { ...m, type: "hostile", height: 1.4, width: 1.4 };
  const bot = Object.assign(new EventEmitter(), {
    entity,
    entities,
    health: 20,
    blockAt: (p: Vec3) => place(p),
    inventory: { items: () => (shield ? [{ name: "shield" }, { name: "cobblestone" }] : [{ name: "cobblestone" }]), slots: [] as unknown[] },
    heldItem: null
  }) as unknown as Bot;
  const reads: RimChargeRead[] = [];
  bot.on("rim_charge" as never, ((r: RimChargeRead) => reads.push(r)) as never);
  return { bot, reads };
}

/** Two looks at the mobs a quarter second apart, the second at `now`, each 0.6 nearer. */
function watched(mobs: Array<{ id: number; position: Vec3 }>, now: number, from = CORNER): ClosingWatch {
  const watch = new ClosingWatch();
  const at = (p: Vec3): number => off(p, from);
  watch.note(mobs.map((m) => ({ id: m.id, distance: at(m.position) + 0.6 })), now - 250);
  watch.note(mobs.map((m) => ({ id: m.id, distance: at(m.position) })), now);
  return watch;
}

test("19d8 rimChargeNow at z11a's corner: a hoglin coming 9.5 off read in both arms, answered with the knob only; within 8 the line's", () => {
  const now = 5_000_000;
  const a = toward(SE, 9.5);
  const hog = { id: 7, name: "hoglin", position: new Vec3(a.x, a.y, a.z) };
  const was = rimChargeKnobs.far;
  try {
    for (const far of [false, true]) {
      rimChargeKnobs.far = far;
      const { bot, reads } = cornerBot([hog]);
      const c = rimChargeNow(bot, watched([hog], now), () => true, new Map(), now, [CORNER]);
      assert.equal(reads.length, 1, "one reading told");
      assert.equal(reads[0].look, RIM_CHARGE_FAR_LOOK);
      assert.equal(reads[0].noWay, true);
      assert.equal(reads[0].distance, off(a));
      assert.equal(reads[0].acted, far);
      if (far) {
        assert.ok(c);
        assert.equal(c.id, 7);
        assert.equal(c.distance, off(a));
      } else assert.equal(c, null, "the line: not answered beyond 8");
    }
    // Within 8: the line's charge in both arms.
    const b = toward(SE, 7.5);
    const near = { id: 8, name: "hoglin", position: new Vec3(b.x, b.y, b.z) };
    for (const far of [false, true]) {
      rimChargeKnobs.far = far;
      const { bot, reads } = cornerBot([near]);
      const c = rimChargeNow(bot, watched([near], now), () => true, new Map(), now, [CORNER]);
      assert.ok(c);
      assert.deepEqual(reads.map((r) => [r.look, r.acted, r.noWay]), [[RIM_CHARGE_LOOK, true, null]]);
    }
    // Not in sight, or quieted: none.
    rimChargeKnobs.far = true;
    const quiet = cornerBot([hog]);
    assert.equal(rimChargeNow(quiet.bot, watched([hog], now), () => false, new Map(), now, [CORNER]), null, "not in sight");
    assert.equal(rimChargeNow(quiet.bot, watched([hog], now), () => true, new Map([[7, now + 1000]]), now, [CORNER]), null, "quieted");
    assert.equal(quiet.reads.length, 0);
    // z10s-s5's ledge, a hoglin coming 9.7 off: a stand on the plateau (a shield carried), or the slope's way back (none): read,
    // not answered (the line's look there); with neither, answered.
    const stood = { x: -1472.3, y: 54, z: -2258.5 };
    const slope = [-1466.5, -1467.5, -1468.5, -1469.5, -1470.5, -1471.5].map((x, i) => ({ x, y: Math.min(54, 50 + i), z: -2257.5 }));
    const lh = { id: 7, name: "hoglin", position: new Vec3(-1480.5, 55, -2253.5) };
    for (const [shield, trail, answered] of [[true, [], false], [false, slope, false], [false, [], true]] as const) {
      const l = cornerBot([lh], LEDGE, stood, shield);
      const r = rimChargeNow(l.bot, watched([lh], now, stood), () => true, new Map(), now, trail);
      assert.equal(l.reads.length, 1, `read (shield ${shield}, track ${trail.length})`);
      assert.equal(l.reads[0].noWay, answered);
      assert.equal(r !== null, answered, `answered (shield ${shield}, track ${trail.length})`);
    }
    // Standing still 9.5 off: not coming, nothing read.
    const still = new ClosingWatch();
    still.note([{ id: 7, distance: off(a) }], now - 250);
    still.note([{ id: 7, distance: off(a) }], now);
    const idle = cornerBot([hog]);
    assert.equal(rimChargeNow(idle.bot, still, () => true, new Map(), now, [CORNER]), null);
    assert.equal(idle.reads.length, 0);
  } finally {
    rimChargeKnobs.far = was;
  }
});
