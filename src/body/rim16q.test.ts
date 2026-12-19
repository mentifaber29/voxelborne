// Round 16q (docs/phases/16q.md): the pure decisions of z16g-s8's death, on the real place where it matters.
// - enderRim.ts pushStepReach: an enderman at hand read by 10z's step (the fix) or no step (10l's line); its stand on the cap.
// - ghastShield.ts: no shield against a ghast's fireball; the hit back beside a program that stands; z16c-s3's rim: a burst by the
//   bot throws it over (ghastBurstBeside.ts burstBesideClear), the hit back's second swing waits there (secondSwingAfterMs).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { enderRimKnobs, pushStepReach } from "./enderRim";
import { blowsCarryOver, PUSH_STAND_REACH, pushClearStandRead } from "./fightEdge";
import { burstBesideClear } from "./ghastBurstBeside";
import { ghastShieldKnobs, hitBackBesideStanding, SECOND_SWING_AFTER_MS, secondSwingAfterMs, shieldAgainst } from "./ghastShield";
import { incomingProjectile, shotComing } from "./shield";
import { readSite, siteLookup } from "./testing/siteFixture";

test("16q: the step's reach with an enderman at hand: the step's own (no walk) with the knob, none without it (10l), the rest as asked", () => {
  assert.equal(pushStepReach(["hoglin"], 3, PUSH_STAND_REACH, true), 3, "a hoglin coming: 11d's reach");
  assert.equal(pushStepReach(["zombie"], 2, PUSH_STAND_REACH, false), 2, "no enderman: as before, knob or not");
  assert.equal(pushStepReach(["enderman"], 2, PUSH_STAND_REACH, true), PUSH_STAND_REACH, "an enderman at hand: the step");
  assert.equal(pushStepReach(["enderman", "hoglin"], 3, PUSH_STAND_REACH, true), PUSH_STAND_REACH, "with an enderman at hand no walk, a hoglin coming or not");
  assert.equal(pushStepReach(["enderman"], 2, PUSH_STAND_REACH, false), null, "the line: no step with an enderman at hand");
  assert.equal(enderRimKnobs.step, true, "the fix is the default");
});

const cap = siteLookup(readSite("16q-z16g-s8-rim")) as never;
const ender = (x: number, y: number, z: number) => ({ x, y, z, name: "enderman" });

test("16q: z16g-s8's cap: at the run's moments the enderman's push carries the bot over the rim, and a stand clear of it is within the step's reach", () => {
  // fight_close's start (the cap's north rim, 0.3 from the drop of 21) and the last blow's moment.
  for (const [feet, mob, health] of [
    [{ x: 1018.5, y: 77, z: -2146.7 }, ender(1018.5, 77, -2145.2), 9.1],
    [{ x: 1018.5, y: 77, z: -2146.7 }, ender(1018.3, 77.9, -2145.1), 7.1],
    [{ x: 1018.5, y: 77, z: -2145.7 }, ender(1018.5, 77, -2145.2), 10.9]
  ] as const) {
    assert.equal(blowsCarryOver(cap, feet, [mob], health).length, 1, `its push over the rim from (${feet.x}, ${feet.z})`);
    for (const shield of [false, true]) {
      const read = pushClearStandRead(cap, feet, [mob], health, PUSH_STAND_REACH, shield);
      assert.ok(read, `a stand within 2 (shield ${shield})`);
      const middle = { x: read.cell.x + 0.5, y: read.cell.y, z: read.cell.z + 0.5 };
      assert.equal(blowsCarryOver(cap, middle, [mob], health).length, 0, "its push clear there");
      assert.ok(Math.max(Math.abs(read.cell.x - Math.floor(feet.x)), Math.abs(read.cell.z - Math.floor(feet.z))) <= PUSH_STAND_REACH, "within the step's reach");
      assert.equal(read.cell.y, 77, "on the cap");
    }
  }
  // The defend's start (the fall's landing): its push carries over too, but no stand within the step's reach is clear of it.
  assert.equal(blowsCarryOver(cap, { x: 1018.6, y: 77, z: -2144.7 }, [ender(1018.3, 77, -2143.9)], 12.5).length, 1);
  assert.equal(pushClearStandRead(cap, { x: 1018.6, y: 77, z: -2144.7 }, [ender(1018.3, 77, -2143.9)], 12.5, PUSH_STAND_REACH, true), null, "none: the fight where it stands");
});

test("16q: 10l's bridge one block wide (z10a-s5): an enderman to its side or across pushes the bot off, and no stand on it is clear: no move, as 10l had it", () => {
  const bridge = siteLookup(readSite("10l-z10a-bridge")) as never;
  const feet = { x: 194.5, y: 33, z: 592.5 };
  for (const mob of [ender(194.5, 33, 594), ender(193, 33, 591.2)]) {
    for (const health of [20, 12, 9]) {
      assert.equal(blowsCarryOver(bridge, feet, [mob], health).length, 1, "its push over the side");
      assert.equal(pushClearStandRead(bridge, feet, [mob], health, PUSH_STAND_REACH, true), null, "no stand on the bridge");
    }
  }
  // Along the bridge its push carries the bot along it: nothing to step from.
  assert.equal(blowsCarryOver(bridge, feet, [ender(196, 33, 592.5)], 20).length, 0);
});

test("16q: no shield against a ghast's fireball with the knob; a blaze's, an arrow and the line's as before", () => {
  assert.equal(shieldAgainst("fireball", true), false, "a ghast's fireball: no shield");
  assert.equal(shieldAgainst("fireball", false), true, "the line: the shield");
  for (const name of ["small_fireball", "arrow", "spectral_arrow", "trident"]) assert.equal(shieldAgainst(name, true), true, name);
  assert.equal(ghastShieldKnobs.none, true, "the fix is the default");
});

test("16q: the guard's trigger leaves out a ghast's fireball coming at the bot, not a blaze's nor an arrow", () => {
  const bot = (entities: unknown[]): Bot =>
    ({ entity: { position: new Vec3(0, 64, 0) }, entities: Object.fromEntries(entities.map((e, i) => [i + 1, e])), inventory: { slots: [], items: () => [] } }) as unknown as Bot;
  const shot = (name: string) => ({ id: 1, name, position: new Vec3(8, 65, 0), velocity: new Vec3(-1, 0, 0) });
  const saved = ghastShieldKnobs.none;
  try {
    ghastShieldKnobs.none = true;
    assert.equal(shotComing(bot([shot("fireball")]), false), null, "a ghast's fireball: no shield");
    assert.equal(shotComing(bot([shot("small_fireball")]), false)?.name, "small_fireball", "a blaze's: the shield (5j)");
    assert.equal(shotComing(bot([shot("arrow")]), false)?.name, "arrow");
    assert.equal(incomingProjectile(bot([shot("fireball")]))?.name, "fireball", "still seen coming (the dodges read it)");
    ghastShieldKnobs.none = false;
    assert.equal(shotComing(bot([shot("fireball")]), false)?.name, "fireball", "the line: the shield");
  } finally {
    ghastShieldKnobs.none = saved;
  }
});

test("16q: the hit back beside a program that stands, not beside a walk, nor where 10v's edge step or 12b's pinned hit back answer, nor between programs", () => {
  const base = { busy: true, walking: false, edge: false, pinned: false };
  assert.equal(hitBackBesideStanding(base, true), true, "the hunt standing in its wait (the run's first shot)");
  assert.equal(hitBackBesideStanding({ ...base, walking: true }, true), false, "beside a walk the walk goes on (8w)");
  assert.equal(hitBackBesideStanding({ ...base, edge: true }, true), false, "10v's step off the edge first");
  assert.equal(hitBackBesideStanding({ ...base, pinned: true }, true), false, "12b's own hit back");
  assert.equal(hitBackBesideStanding({ ...base, busy: false }, true), false, "between programs 8w's step aside (its fall-back the hit back, ghastDodge.ts)");
  assert.equal(hitBackBesideStanding(base, false), false, "the line: the guard's shield");
  assert.equal(ghastShieldKnobs.hitBack, true, "the fix is the default");
});

/** A fixture's lookup with every fire out (the drills' place as laid: rim16q.itest.ts beforeTheBursts) and `cells` set. */
function laid(name: string, cells: Record<string, string> = {}): (p: Vec3) => { name: string; boundingBox: string } | null {
  const base = siteLookup(readSite(name));
  return (p) => {
    const k = `${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`;
    if (cells[k]) return { name: cells[k], boundingBox: "block" };
    const b = base(p);
    return b && /fire/.test(b.name) ? { name: "air", boundingBox: "empty" } : b;
  };
}

test("16q: z16c-s3's last stand: a burst by the bot, its ball from the ghast below, throws it over the rim into the lava; one step west under the overhang it does not", () => {
  const rim = laid("16q-z16c-s3-rim", { "67,37,-201": "netherrack" });
  const ghast = { x: 67.9, z: -243.7 };
  for (const health of [17.5, 14.4, 12]) {
    assert.equal(burstBesideClear(rim as never, { x: 67.6, y: 38, z: -200.5 }, health, ghast), false, `the run's stand at ${health}: over the rim`);
    assert.equal(burstBesideClear(rim as never, { x: 66.5, y: 38, z: -200.5 }, health, ghast), true, "a block at the feet' level south of it stops the push");
  }
  // From straight above (no way across) nothing is read.
  assert.equal(burstBesideClear(rim as never, { x: 67.6, y: 38, z: -200.5 }, 17.5, { x: 67.6, z: -200.45 }), true);
});

test("16q: the hit back's second swing at a stand where a burst by the bot throws it over waits for the server's answer to the first; elsewhere and on the line as 10h had it", () => {
  assert.equal(secondSwingAfterMs(true, true), SECOND_SWING_AFTER_MS);
  assert.ok(SECOND_SWING_AFTER_MS >= 100, "two ticks and more: the place after the server had the swing");
  assert.equal(secondSwingAfterMs(false, true), 0, "a stand where a burst by it throws it over nothing: any place after the swing");
  assert.equal(secondSwingAfterMs(true, false), 0, "the line");
  assert.equal(ghastShieldKnobs.oneSwing, true, "the fix is the default");
});

test("16q: z16g-s8's rim walk: a burst beside the bot from the ghast west of it does not throw it over a deadly edge (the cap 6 below), so the hit back there", () => {
  const rim = laid("16q-z16g-s8-rim");
  const ghast = { x: 968.5, z: -2144.3 };
  assert.equal(burstBesideClear(rim as never, { x: 1012.1, y: 86, z: -2144.9 }, 20, ghast), true, "the run's second shot's stand");
  assert.equal(burstBesideClear(rim as never, { x: 1008.3, y: 86, z: -2144.7 }, 20, ghast), true, "the run's first shot's stand");
});
