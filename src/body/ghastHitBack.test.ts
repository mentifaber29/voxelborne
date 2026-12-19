// Round 10h (docs/phases/10h.md): the last answers to a ghast's shot where the burst takes the stand. On the two deaths'
// places (the fixtures 10h-z10c-sand and 10h-z9w-bridge, the blocks the bursts took laid again as the drills lay them):
// when the burst takes the stand (burstTakesTheStand), the walk off the burst by the keys (offBurstCells: on the shelf of
// soul sand, cells off the shot's line; at the end of the bridge one block wide along the ghast's line, none), and the hit
// back's pieces (the fireball moved on by the game's law from its last sync, the look on its box sent up and back).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { describeFloor, floorGivesWay } from "./blastFloor";
import { flown, nearestOnLine } from "./fireball";
import { OFF_BURST, ageAtSpeed, aimPoint, burstTakesTheStand, fireballAfter, fireballStep, flownSince, offBurstCells } from "./ghastHitBack";
import { readSite, siteLookup } from "./testing/siteFixture";

type Cell = { name: string; boundingBox: string; shapes?: number[][] };
const RESIST: Record<string, number> = { netherrack: 0.4, soul_sand: 0.5, soul_soil: 0.5, nether_bricks: 6, blackstone: 6, cobbled_deepslate: 6, magma_block: 0.5 };
const resistance = (name: string): number => RESIST[name] ?? 0;
const AIR: Cell = { name: "air", boundingBox: "empty", shapes: [] };
const block = (name: string): Cell => ({ name, boundingBox: "block", shapes: [[0, 0, 0, 1, 1, 1]] });

/** A fixture with the blocks the drills lay again, fires out, open outside the box. */
function place(site: string, restore: Record<string, string>): (p: Vec3) => Cell | null {
  const at = siteLookup(readSite(site));
  return (p) => {
    const c = p.floored();
    const key = `${c.x},${c.y},${c.z}`;
    if (restore[key]) return block(restore[key]);
    const b = at(c) as Cell | null;
    if (b && (b.name === "fire" || b.name === "soul_fire")) return AIR;
    return b ?? AIR;
  };
}
const SAND = place("10h-z10c-sand", { "1887,41,1821": "soul_sand", "1887,41,1822": "soul_sand" });
const BRIDGE = place("10h-z9w-bridge", {
  "121,37,-169": "netherrack",
  "121,37,-168": "netherrack",
  "121,37,-164": "soul_sand",
  "121,38,-164": "soul_soil",
  "121,38,-163": "soul_sand",
  "121,39,-163": "soul_soil",
  "121,39,-162": "soul_sand"
});

function fakeBot(world: (p: Vec3) => Cell | null, at: Vec3): Bot {
  return {
    entity: { id: 1, position: at, onGround: true, velocity: new Vec3(0, 0, 0) },
    entities: {},
    health: 20,
    blockAt: (p: Vec3) => world(p)
  } as unknown as Bot;
}

/** z10c-s2: the bot's cell on the shelf; the ghast's middle where it fired from. */
const SHELF = new Vec3(1887.5, 41.875, 1821.5);
const SAND_GHAST = new Vec3(1850.9, 59.9, 1851.3);
/** z9w-s3: the step at the bridge's end (two layers) and the step under it (one, as after the first burst); the ghast. */
const STEP = new Vec3(121.5, 40, -162.5);
const BRIDGE_GHAST = new Vec3(116.8, 36.9, -218.3);

const shotAt = (ghast: Vec3, bot: Vec3): { from: Vec3; dir: Vec3; eta: number } => ({ from: ghast, dir: bot.offset(0, 0.9, 0).minus(ghast).normalize(), eta: 2 });

test("the fireball moved on by the game's law: from its start (0.1 a tick) as fireball.ts reckons the flight, and from any sync", () => {
  const dir = new Vec3(0.6, -0.2, -0.77).normalize();
  for (const n of [1, 5, 10, 20, 30]) {
    const p = fireballAfter(new Vec3(0, 0, 0), dir.scaled(0.1), n);
    // fireball.ts's flight starts at rest (0.095 the first tick), the game's at 0.1: at most 0.1 apart.
    assert.ok(Math.abs(p.norm() - flown(n)) <= 0.1 + 1e-9, `after ${n} ticks ${p.norm().toFixed(2)} (flown ${flown(n).toFixed(2)})`);
  }
  // A sync at speed 1.3: the next tick moves it 1.3 on, the one after a little more (0.95 of 1.3 + 0.1).
  const s = fireballStep(new Vec3(0, 0, 0), dir.scaled(1.3));
  assert.ok(Math.abs(s.p.norm() - 1.3) < 1e-9);
  assert.ok(Math.abs(s.v.norm() - 0.95 * 1.4) < 1e-9);
  assert.deepEqual(fireballAfter(new Vec3(1, 2, 3), dir, 0), new Vec3(1, 2, 3));
  // The flight by its age (the model the hit back times its swing by): the same as the game's steps from its making.
  for (const n of [0, 1, 2, 7, 20, 40]) assert.ok(Math.abs(flownSince(n) - fireballAfter(new Vec3(0, 0, 0), dir.scaled(0.1), n).norm()) < 1e-6, `flown in ${n}`);
  // The speed law's inverse: the age at a speed, and back.
  for (const age of [0, 3, 10, 25]) {
    const speed = flownSince(age + 1) - flownSince(age);
    assert.ok(Math.abs(ageAtSpeed(speed) - age) < 1e-6, `age ${age} from its speed ${speed.toFixed(3)}`);
  }
});

test("the look on the fireball's box, sent up and back: inside its box, raised over the level even when the ghast is below", () => {
  const eyes = new Vec3(0, 41.6, 0);
  // z9w: the ghast 5 below, 56 off to the north; the fireball's box 2.2 out on its way up to the bot.
  const centre = new Vec3(0, 41.2, -2.2);
  const p = aimPoint(eyes, centre, new Vec3(-4.7, 36.9, -55.8));
  for (const axis of ["x", "y", "z"] as const) assert.ok(Math.abs(p[axis] - centre[axis]) <= 0.5 + 1e-9, `in the box on ${axis}: ${p}`);
  const pitch = (q: Vec3): number => Math.atan2(q.y - eyes.y, Math.hypot(q.x - eyes.x, q.z - eyes.z));
  assert.ok(pitch(p) > pitch(centre), `raised over the centre's: ${pitch(p)} against ${pitch(centre)}`);
  // z10c: the ghast 16 above: the look goes up toward it, within the box.
  const up = aimPoint(new Vec3(0, 43.5, 0), new Vec3(-1.5, 44, 1.2), new Vec3(-36.6, 61.9, 29.8));
  assert.ok(up.y > 43.5 && Math.abs(up.x + 1.5) <= 0.5 && Math.abs(up.z - 1.2) <= 0.5, `${up}`);
});

test("when the burst takes the stand: the shelf (one layer over lava 10 below), the bridge's end (lava beside), not on solid ground", () => {
  const shelf = fakeBot(SAND, SHELF);
  const weak = floorGivesWay(SAND, resistance, SHELF, 20);
  assert.ok(weak, "the shelf gives way");
  assert.match(burstTakesTheStand(shelf, describeFloor(weak!)) ?? "", /one layer of soul_sand over lava 10 below/);
  // The bridge's end: two layers under the bot (the floor holds), a drop into the lava beside.
  assert.equal(floorGivesWay(BRIDGE, resistance, STEP, 20), null);
  assert.match(burstTakesTheStand(fakeBot(BRIDGE, STEP), null) ?? "", /a drop of 20 or more \(or onto lava\) beside the feet/);
  // On the bridge's netherrack at -180: one layer over lava 6 below.
  assert.ok(floorGivesWay(BRIDGE, resistance, new Vec3(121.5, 38, -179.5), 20));
  // In the wall of netherrack east of the shelf, its top (1905, 49, 1815) with ground all round: nothing.
  const inland = new Vec3(1905.5, 50, 1814.5);
  assert.equal(SAND(inland.offset(0, -1, 0))?.boundingBox, "block");
  assert.equal(burstTakesTheStand(fakeBot(SAND, inland), null), null);
  // In the air: nothing.
  const flying = fakeBot(SAND, SHELF);
  (flying.entity as { onGround: boolean }).onGround = false;
  assert.equal(burstTakesTheStand(flying, "x"), null);
});

test("off the burst by the keys: on the shelf, cells off the shot's line and out of its burst's reach; at the bridge's end along the line, none", () => {
  const shot = shotAt(SAND_GHAST, SHELF);
  const cells = offBurstCells(fakeBot(SAND, SHELF), shot);
  assert.ok(cells.length > 0, "cells on the shelf");
  const burst = nearestOnLine(shot.from, shot.dir, SHELF.offset(0, 0.9, 0)).point;
  for (const c of cells) {
    assert.ok(Math.hypot(c.x + 0.5 - burst.x, c.z + 0.5 - burst.z) >= OFF_BURST - 1e-9, `${c} out of the burst's reach`);
    assert.ok(nearestOnLine(shot.from, shot.dir, c.offset(0.5, 0.9, 0.5)).distance >= 2.5, `${c} off the line`);
    assert.ok(SAND(c.offset(0, -1, 0))?.boundingBox === "block" && SAND(c)?.boundingBox === "empty", `${c} a stand`);
  }
  assert.deepEqual(offBurstCells(fakeBot(BRIDGE, STEP), shotAt(BRIDGE_GHAST, STEP)), []);
  const lower = new Vec3(121.5, 38.875, -162.5);
  assert.deepEqual(offBurstCells(fakeBot(BRIDGE, lower), shotAt(BRIDGE_GHAST, lower)), []);
});
