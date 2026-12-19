// Round 10z (docs/phases/10z.md): a mob's blow at hand whose push carries the bot over a deadly edge (fightEdge.ts
// blowsCarryOver, pushClearStand), on z10q-s8's own ledge (the fixture 10z-z10q-ledge, the portal's blocks as air) and on
// built places.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { floorGivesWay, resistanceOf } from "./blastFloor";
import { blowsCarryOver, pushCarriesOver, pushClearStand } from "./fightEdge";
import { shotPushesOffEdge } from "./ghastDodge";
import { readSite, siteLookup } from "./testing/siteFixture";
import { siteBot, siteWorld } from "./testing/siteWorld";
import { inFrustum, lineOfSight } from "./sight";

type Info = { name: string; boundingBox: string };
const AIR: Info = { name: "air", boundingBox: "empty" };
const ledge = siteLookup(readSite("10z-z10q-ledge"));
/** z10q's ledge with the portal's blocks as air (the drill's). */
const site = (p: Vec3): Info | null => {
  const b = ledge(p);
  return b && b.name === "nether_portal" ? AIR : b;
};

test("10z: z10q-s8's blows in the portal's frame: the zombie west of the bot pushes it over the rim, the stand north of the step is clear of both", () => {
  // The run's second blow: the bot at the frame's rim (1174.3), the zombie (21118) a block west, up the step.
  const atRim = { x: 1174.3, y: 66, z: 368.6 };
  const z21118 = { x: 1173.3, y: 66.8, z: 368.8 };
  assert.deepEqual(blowsCarryOver(site, atRim, [z21118], 17.8), [z21118]);
  assert.deepEqual(pushClearStand(site, atRim, [z21118], 17.8), new Vec3(1172, 67, 368), "up the step, its push west into the wall");
  // The run's first blow: the bot where it came out (1173.6), the zombie in the frame's other cell.
  const out = { x: 1173.6, y: 66, z: 368.6 };
  const z1 = { x: 1173.3, y: 66, z: 369.1 };
  assert.deepEqual(blowsCarryOver(site, out, [z1], 18.9), [z1]);
  // The drill's two: one in the frame's other cell (its push north into the frame's side: clear), one on the step west.
  const frame = { x: 1173.4, y: 66, z: 369.4 };
  const step = { x: 1172.5, y: 67, z: 368.5 };
  assert.deepEqual(blowsCarryOver(site, out, [frame, step], 20), [step]);
  const stand = pushClearStand(site, out, [frame, step], 20);
  assert.deepEqual(stand, new Vec3(1172, 67, 367), "north of the step: both pushes north into the basalt");
  // Not the step itself (taken) nor its push from the frame's zombie toward the lava pocket at (1171, 66, 367).
  assert.notDeepEqual(stand, new Vec3(1172, 67, 368));
});

/** A built place: a floor of stone at y 63 (feet 64) x 0..9, z 0..9; `holes` cells of the floor gone down to lava at 40. */
function built(holes: (x: number, z: number) => boolean, walls: (x: number, y: number, z: number) => boolean = () => false): (p: Vec3) => Info | null {
  return (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    if (y <= 40) return { name: "lava", boundingBox: "empty" };
    if (walls(x, y, z)) return { name: "stone", boundingBox: "block" };
    if (y === 63 && x >= 0 && x <= 9 && z >= 0 && z <= 9 && !holes(x, z)) return { name: "stone", boundingBox: "block" };
    if (y < 63 && y > 40) return AIR;
    return AIR;
  };
}

test("10z: on firm ground no blow carries over; at a rim the blow from inside does, from the drop's side it does not", () => {
  // The floor ends at x 9: east of it the drop to the lava.
  const field = built(() => false);
  const middle = { x: 4.5, y: 64, z: 4.5 };
  assert.deepEqual(blowsCarryOver(field, middle, [{ x: 3.5, y: 64, z: 4.5 }], 20), [], "5 from the rim");
  const rim = { x: 8.6, y: 64, z: 4.5 };
  const west = { x: 7.6, y: 64, z: 4.5 };
  const east = { x: 9.4, y: 64, z: 4.5 };
  assert.deepEqual(blowsCarryOver(field, rim, [west], 20), [west], "the mob inside: the push east over the rim");
  assert.deepEqual(blowsCarryOver(field, rim, [east], 20), [], "the mob on the rim's side: the push inward");
  assert.deepEqual(blowsCarryOver(field, rim, [{ x: 8.6, y: 66.5, z: 3.5 }], 20), [], "a mob 2.5 up strikes not");
  // The stand: beside the mob (its push then along the rim, onto the floor), the nearest such.
  const stand = pushClearStand(field, rim, [west], 20);
  assert.deepEqual(stand, new Vec3(7, 64, 3), "north of the mob: its push north along the rim");
  assert.deepEqual(blowsCarryOver(field, { x: 7.5, y: 64, z: 3.5 }, [west], 20), []);
  // No stand within 2 when every one has the drop along the push: a bridge one wide, the mob off its line.
  const bridge = built((x, z) => z !== 4);
  assert.deepEqual(blowsCarryOver(bridge, { x: 6.5, y: 64, z: 4.5 }, [{ x: 5.5, y: 64, z: 4.9 }], 20).length, 1, "a blow from off the bridge's line pushes it off");
  assert.equal(pushClearStand(bridge, { x: 6.5, y: 64, z: 4.5 }, [{ x: 5.5, y: 64, z: 4.9 }], 20), null);
  assert.deepEqual(blowsCarryOver(bridge, { x: 6.5, y: 64, z: 4.5 }, [{ x: 5.5, y: 64, z: 4.5 }], 20), [], "one on its line pushes along it");
  // The knock drill's bridge end (10v): a zombie coming along the bridge pushes the bot over its end; the stands clear of
  // that push are two back toward the zombie: none (a step at the mob gives it the first blow), the fight where it stands.
  const end = { x: 8.5, y: 64, z: 4.5 };
  const coming = { x: 5.5, y: 64, z: 4.5 };
  assert.deepEqual(blowsCarryOver(bridge, end, [coming], 20), [coming]);
  assert.equal(pushClearStand(bridge, end, [coming], 20), null);
});

test("10z: the stand is not one a mob stands in, nor one with lava or no floor", () => {
  const field = built((x, z) => x === 7 && z === 3);
  const rim = { x: 8.6, y: 64, z: 4.5 };
  // A hole north-west of the bot: the mob south-east of it pushes it into the hole's column (lava 23 down).
  const mob = { x: 9.3, y: 64, z: 5.3 };
  assert.deepEqual(blowsCarryOver(field, rim, [mob], 20), [mob]);
  const stand = pushClearStand(field, rim, [mob], 20);
  assert.ok(stand !== null && !(stand.x === 7 && stand.z === 3), `a stand, not the hole: ${stand}`);
  assert.deepEqual(blowsCarryOver(field, { x: stand.x + 0.5, y: 64, z: stand.z + 0.5 }, [mob], 20), []);
  // Not the cell the mob stands in.
  assert.ok(!(stand.x === 9 && stand.z === 5), "not the mob's cell");
});

test("10z: z10p-s3's bridge end: the burst's push from the south-south-east carries the bot into the lava within 3; the floor itself holds by 7n's rule (9 down onto soul sand), so no firm_ground came", () => {
  const rimSite = siteLookup(readSite("10z-z10p-rim"));
  // The bridge's two blocks the burst took, laid again (the drill's).
  const world = (p: Vec3): Info | null => {
    const c = p.floored();
    if (c.x === 2495 && c.y === 41 && (c.z === -891 || c.z === -892)) return { name: "netherrack", boundingBox: "block" };
    return rimSite(p);
  };
  const end = { x: 2495.5, y: 42, z: -891.5 };
  const bot = { entity: { id: 1, position: new Vec3(end.x, end.y, end.z), onGround: true, velocity: new Vec3(0, 0, 0) }, health: 20, blockAt: world, registry: { blocksByName: { netherrack: { resistance: 0.4 }, soul_sand: { resistance: 0.5 } } } } as unknown as Bot;
  // The run's push: 1.8 across over the fall, (-0.38, -0.92): the shot flew that way.
  const shot = { dir: new Vec3(-0.33, -0.05, -0.94).normalize() };
  assert.match(shotPushesOffEdge(bot, shot) ?? "", /deadly edge within 3/);
  assert.equal(floorGivesWay(world, resistanceOf(bot), end, 20), null, "7n's floor rule: a drop of 9 onto soul sand is outlived at 20");
  // The trail's way back (the tower's top): the same push carries the bot over there too.
  assert.ok(pushCarriesOver(world, { x: 2495.5, y: 42, z: -889.5 }, shot.dir, 20), "the tower's top is no stand from it either");
});

// ---- 11n2, 9t2: the drill's ghast place against the bot's sight of its fireball -----------------------------------------

/**
 * Round 11n2 (docs/phases/11n2.md) found rimPush10z.itest's ghast case falling on main with the shots heard too: its still ghast
 * stood at (2505.5, 44, -862.5), where its eyes do not see the bot's (the netherrack at (2497, 44, -887), 4.5 south of the
 * bridge's end just over the bot's eyes, is in the way; a ghast of the game fires only with that line open), and its fireball
 * flies under that block, its middle (what shotSight.ts projectileInView reads since 20c4) hidden till about 5 off.
 * Round 9t2 (docs/phases/9t2.md), the owner's word (2026-12-05, "Ghast at y 42"): the drill's ghast stands with its feet at 42
 * (RIM10Z_GHAST_Y's default), where its eyes see the bot's and its fireball's middle is in the bot's sight from its start (4
 * along its way, where the drill summons it); 10z's place, 44, stays by the knob. This pins both on the fixture.
 */
test("9t2: z10p's rim: the drill's ghast at 42 sees the bot's eyes and its fireball's middle is in the bot's sight from its start; at 44 (10z's place, by the knob) its eyes do not, the middle hidden till 5 off; at 43 hidden till 9 off", () => {
  const world = siteWorld(readSite("10z-z10p-rim"), () => "minecraft:air");
  const end = new Vec3(2495.5, 42, -891.5);
  const bot = siteBot(world, end);
  const eye = end.offset(0, 1.62, 0);
  const middle = end.offset(0, 0.9, 0);
  /** From the ghast's eyes: whether they see the bot's; how far off its fireball (from 4 along its way to the bot's middle, its box's middle 0.5 over the way) is first in the bot's sight, and how far off it starts. */
  const from = (y: number): { eyes: boolean; seenOff: number; startOff: number } => {
    const ghastEye = new Vec3(2505.5, y + 2.6, -862.5);
    const way = middle.minus(ghastEye);
    const n = way.norm();
    const u = way.scaled(1 / n);
    const look = { yaw: Math.atan2(-(ghastEye.x - eye.x), -(ghastEye.z - eye.z)), pitch: Math.atan2(ghastEye.y - eye.y, Math.hypot(ghastEye.x - eye.x, ghastEye.z - eye.z)) };
    let seenOff = 0;
    for (let s = 4; s < n - 1 && seenOff === 0; s += 0.5) {
      const at = ghastEye.plus(u.scaled(s)).offset(0, 0.5, 0);
      if (inFrustum(eye, look, at) && lineOfSight(bot, eye, at)) seenOff = n - s;
    }
    return { eyes: lineOfSight(bot, ghastEye, eye, undefined, true), seenOff, startOff: n - 4 };
  };
  assert.equal(world.getBlock(new Vec3(2497, 44, -887))?.name, "netherrack");
  const at42 = from(42);
  assert.equal(at42.eyes, true, "the drill's place: its eyes see the bot's, as a ghast's that fires");
  assert.equal(at42.seenOff, at42.startOff, `its fireball in sight from its start (${at42.startOff.toFixed(1)} off), first seen ${at42.seenOff.toFixed(1)} off`);
  assert.ok(at42.startOff > 25);
  const at44 = from(44);
  assert.equal(at44.eyes, false, "10z's place: the netherrack over the bot's eyes is in the ghast's way");
  assert.ok(at44.seenOff > 0 && at44.seenOff < 6, `its fireball first seen ${at44.seenOff.toFixed(1)} off`);
  const at43 = from(43);
  assert.equal(at43.eyes, true, "one lower: its eyes see the bot's");
  assert.ok(at43.seenOff > 0 && at43.seenOff < 10, `its fireball first seen ${at43.seenOff.toFixed(1)} off`);
});
