// Round 21g2 (docs/phases/21g2.md): the portal fight's way out of the sitting dragon's breath, sideways (portalFightKnobs.nearOut).
// On z21a's flat island the line's sprint went on out near the dragon's heading to 12 to 16 out, and the way back took most of
// the time between two breaths; sideways at the bot's own distance from its middle, the dragon's scan turns its head to the bot.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { comingBreath, headStandCells, holeAt, lastBreath, nearClouds, nearOutCells, portalFightKnobs, sittingDragonGoal } from "./dragonFight";
import { stepAsideCells } from "./fireball";
import { breathClouds, breathKnobs, clearOf, radiusIn, type BreathCloud } from "./breath";
import { dragonHead, outOfDragonReach, perchY } from "./dragon";
import { outOfLandingReach } from "./dragonReach";
import { readSite, siteLookup } from "./testing/siteFixture";

const PHASE_AT = 16;
const solid = (name: string): Block => ({ name, boundingBox: "block" }) as unknown as Block;
const AIR = { name: "air", boundingBox: "empty" } as unknown as Block;

/** An End island: the exit portal's pillar at (0, 0) up to `top`, the ground's top block at `floor(x, z)` (null: the void). */
function island(top: number, floor: (x: number, z: number) => number | null): (p: Vec3) => Block {
  return (p: Vec3) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    if (x === 0 && z === 0) return y <= top ? solid("bedrock") : AIR;
    const f = floor(x, z);
    return f !== null && y <= f && y > f - 20 ? solid("end_stone") : AIR;
  };
}

/** z21a's island by the portal as its region files had it (the fixture 21g-z21a-portal), air above. */
function z21aFixture(): (p: Vec3) => Block {
  const site = readSite("21g-z21a-portal");
  const look = siteLookup(site);
  return (p: Vec3) => (Math.floor(p.y) > site.kept.y1 ? AIR : ((look(p) as unknown as Block | null) ?? (null as unknown as Block)));
}

/** The bot at `feet`, the dragon sitting at `at` and breathing (phase 5), its head towards `head` (across). */
function sitting(feet: Vec3, blockAt: (p: Vec3) => Block, at: Vec3, head: { x: number; z: number }): { bot: Bot; dragon: Entity; cloud: BreathCloud } {
  const registry = { entitiesByName: { ender_dragon: { metadataKeys: [...Array.from({ length: PHASE_AT }, (_, i) => `k${i}`), "phase"] } } };
  const metadata: unknown[] = [];
  metadata[PHASE_AT] = 5;
  // The head 6.5 out along the server's own heading θ = π - yaw: (sin θ, -cos θ).
  const theta = Math.atan2(head.x - at.x, -(head.z - at.z));
  const dragon = { id: 77, name: "ender_dragon", position: at, yaw: Math.PI - theta, metadata } as unknown as Entity;
  const bot = { game: { dimension: "minecraft:the_end" }, entity: { position: feet, onGround: true }, entities: { 77: dragon }, registry, blockAt, world: { raycast: () => null }, on: () => undefined } as unknown as Bot;
  const cloud = comingBreath(bot, dragon);
  assert.ok(cloud, "the breath foreseen");
  return { bot, dragon, cloud };
}

const across = (c: { x: number; z: number }, at: { x: number; z: number }): number => Math.hypot(c.x + 0.5 - at.x, c.z + 0.5 - at.z);
/** How far round from the dragon's heading the way from the bot to the cell is, in degrees. */
function offHeading(bot: Bot, dragon: Entity, c: Vec3): number {
  const p = bot.entity.position;
  const h = dragonHead(dragon);
  const wx = c.x + 0.5 - p.x;
  const wz = c.z + 0.5 - p.z;
  const hx = h.x - dragon.position.x;
  const hz = h.z - dragon.position.z;
  return (Math.acos((wx * hx + wz * hz) / Math.hypot(wx, wz) / Math.hypot(hx, hz)) * 180) / Math.PI;
}
/** The line's way (21g): stepAsideCells, no nearer the dragon's middle than the bot, as sprintOutOfBreath takes it. */
function lineCells(bot: Bot, dragon: Entity, cloud: BreathCloud): Vec3[] {
  const now = across(bot.entity.position.offset(-0.5, 0, -0.5), dragon.position);
  return stepAsideCells(bot, cloud.position, radiusIn(cloud, 2) + 1.05, null, [cloud]).filter((c) => across(c, dragon.position) >= now - 0.5 && !holeAt(bot, c.x, c.z, c.y));
}
/** What every cell of the way out keeps to. */
function keeps(bot: Bot, dragon: Entity, cloud: BreathCloud, cells: Vec3[]): void {
  const now = across(bot.entity.position.offset(-0.5, 0, -0.5), dragon.position);
  for (const c of cells) {
    const at = JSON.stringify(c);
    // Clear of the breath at its own radius (nearClouds: the foreseen one's margin left off), out of where it hurts.
    assert.ok(nearClouds([cloud]).every((n) => clearOf(n, c, 2)), `clear of the cloud: ${at}`);
    assert.ok(outOfDragonReach(dragon, c.offset(0.5, 0, 0.5)), `out of the sitting dragon's reach: ${at}`);
    // Sideways: the way 50 degrees or more off the heading; to the cell's middle, a few degrees less on a short way.
    assert.ok(offHeading(bot, dragon, c) >= 40 && offHeading(bot, dragon, c) <= 140, `sideways: ${at} ${offHeading(bot, dragon, c).toFixed(0)}`);
    assert.ok(across(c, bot.entity.position) <= 9, `a short way: ${at}`);
    assert.ok(across(c, dragon.position) >= now - 0.5, `no nearer its middle: ${at}`);
    assert.ok(c.y <= Math.floor(bot.entity.position.y + 0.05), `never up: ${at}`);
    assert.equal(holeAt(bot, c.x, c.z, c.y), false, `not a hole: ${at}`);
  }
}

test("21g2 nearOut: on flat ground, sideways at about the bot's own distance from the dragon's middle; the line straight on out", () => {
  // The ground's top at 61 (the feet at 62), the dragon sitting at 66.1 over the portal, its head east; the bot hits it from its
  // outer side, 10 out, a block beyond where the breath's middle falls (z21a's case: the stands under the head in its reach).
  const flat = island(65, () => 61);
  const { bot, dragon, cloud } = sitting(new Vec3(10.5, 62, 0.5), flat, new Vec3(0.5, 66.1, 0.5), { x: 7, z: 0.5 });
  assert.deepEqual([cloud.position.x, cloud.position.y, cloud.position.z, cloud.radius].map((v) => Math.round(v * 100) / 100), [9.5, 62, 0.5, 6.5]);
  const near = nearOutCells(bot, [cloud], dragon);
  assert.ok(near.length > 0, "a way out sideways");
  keeps(bot, dragon, cloud, near);
  assert.ok(Math.abs(across(near[0], dragon.position) - 10) <= 1.5, `about 10 out: ${JSON.stringify(near[0])} ${across(near[0], dragon.position).toFixed(1)}`);
  const line = lineCells(bot, dragon, cloud);
  assert.ok(line.length > 0 && across(line[0], dragon.position) >= 15, `the line's: straight on out, ${JSON.stringify(line[0])}`);
  assert.ok(offHeading(bot, dragon, line[0]) < 30);
  // On by default.
  if (process.env.PORTAL_NEAR_OUT === undefined) assert.equal(portalFightKnobs.nearOut, true);
});

test("21g2 nearOut: never past the void's edge; with the void on both sides, none (the line's ways then)", () => {
  // The void north of z -2: every way out goes south.
  const north = island(65, (_x, z) => (z >= -2 ? 61 : null));
  const one = sitting(new Vec3(10.5, 62, 0.5), north, new Vec3(0.5, 66.1, 0.5), { x: 7, z: 0.5 });
  const south = nearOutCells(one.bot, [one.cloud], one.dragon);
  assert.ok(south.length > 0 && south.every((c) => c.z >= -2), JSON.stringify(south));
  assert.ok(south[0].z > 0, "south");
  keeps(one.bot, one.dragon, one.cloud, south);
  // A ridge 5 wide along the heading: no cell clear of the cloud sideways; any way by the same rules (the second try): on out
  // along the ridge, level, never past its edges.
  const ridge = island(65, (_x, z) => (Math.abs(z) <= 2 ? 61 : null));
  const two = sitting(new Vec3(10.5, 62, 0.5), ridge, new Vec3(0.5, 66.1, 0.5), { x: 7, z: 0.5 });
  assert.deepEqual(nearOutCells(two.bot, [two.cloud], two.dragon), []);
  const anyWay = nearOutCells(two.bot, [two.cloud], two.dragon, null, false);
  assert.ok(anyWay.length > 0 && anyWay.every((c) => Math.abs(c.z) <= 2 && c.y === 62 && c.x > 10 && clearOf(nearClouds([two.cloud])[0], c, 2) && across(c, two.bot.entity.position) <= 9), JSON.stringify(anyWay));
  // A ridge 3 wide: from its middle no way is out of the cloud's hurt in time either (6.2 blocks): none at all.
  const narrow = island(65, (x, z) => (Math.abs(z) <= 1 && x < 14 ? 61 : null));
  const three = sitting(new Vec3(10.5, 62, 0.5), narrow, new Vec3(0.5, 66.1, 0.5), { x: 7, z: 0.5 });
  assert.deepEqual(nearOutCells(three.bot, [three.cloud], three.dragon, null, false), []);
});

test("21g2 nearOut: never up and never into the sitting dragon's reach (a plateau by the portal, as z21a's)", () => {
  // The ground at 62 (feet 63) within 11 of the middle, at 61 (feet 62) beyond; the breath's middle falls on the plateau.
  const plateau = island(65, (x, z) => (Math.hypot(x + 0.5, z + 0.5) < 11 ? 62 : 61));
  // Sitting at 66.8 its reach ends above feet 63: the bot under its neck on the plateau, the cells at 63 or a block down.
  const high = sitting(new Vec3(6.5, 63, 0.5), plateau, new Vec3(0.5, 66.8, 0.5), { x: 7, z: 0.5 });
  assert.equal(high.cloud.position.y, 63);
  const fromHigh = nearOutCells(high.bot, [high.cloud], high.dragon);
  assert.ok(fromHigh.length > 0);
  keeps(high.bot, high.dragon, high.cloud, fromHigh);
  // Sitting at 65.9 the plateau is in its reach: from the low ground beyond it, never up onto it.
  const low = sitting(new Vec3(11.5, 62, 0.5), plateau, new Vec3(0.5, 65.9, 0.5), { x: 7, z: 0.5 });
  const fromLow = nearOutCells(low.bot, [low.cloud], low.dragon);
  assert.ok(fromLow.length > 0 && fromLow.every((c) => c.y === 62), JSON.stringify(fromLow));
  keeps(low.bot, low.dragon, low.cloud, fromLow);
  // The plateau at 66.8 is out of its reach, at 65.9 in it: from the same place on the plateau, ways at 66.8, none at 65.9.
  const onTop = sitting(new Vec3(8.5, 63, 0.5), plateau, new Vec3(0.5, 65.9, 0.5), { x: 7, z: 0.5 });
  assert.deepEqual(nearOutCells(onTop.bot, [onTop.cloud], onTop.dragon), []);
});

test("21g2 nearOut: the sitting's last breath (its take-off follows) only to a cell out of the landing reach", () => {
  assert.equal(lastBreath(null), true, "the sitting's start not seen: any breath may be its last");
  assert.equal(lastBreath(1), false);
  assert.equal(lastBreath(3), false);
  assert.equal(lastBreath(4), true);
  // z21a's heights: the pillar's top at 65, the perch 65.9; landing and taking off its reach goes down to feet 62 within 12.5.
  const flat = island(65, () => 61);
  const { bot, dragon, cloud } = sitting(new Vec3(10.5, 62, 0.5), flat, new Vec3(0.5, 66.1, 0.5), { x: 7, z: 0.5 });
  const perch = perchY(bot);
  assert.equal(perch.toFixed(1), "65.9");
  const any = nearOutCells(bot, [cloud], dragon);
  assert.ok(any.some((c) => !outOfLandingReach(c.offset(0.5, 0, 0.5), perch)), "a breath before the last: the near cells in the landing reach");
  const last = nearOutCells(bot, [cloud], dragon, perch);
  assert.ok(last.length > 0 && last.every((c) => outOfLandingReach(c.offset(0.5, 0, 0.5), perch) && Math.hypot(c.x + 0.5, c.z + 0.5) > 12.5), JSON.stringify(last));
  keeps(bot, dragon, cloud, last);
});

test("21g2 nearOut on z21a's island (its region files): the breaths of the drill's first sittings, sideways where the line went on out", () => {
  const z21a = z21aFixture();
  // Where the bot stood as the breath began, the dragon, its head (the drill's timelines of the line, base1).
  const cases: Array<[Vec3, Vec3, { x: number; z: number }]> = [
    [new Vec3(-6.8, 62, -5.7), new Vec3(1.3, 66.1, 0.7), { x: -3.1, z: -4.1 }],
    [new Vec3(-6.4, 62, -4.5), new Vec3(1.3, 66.1, 0.7), { x: -3.9, z: -3.2 }],
    [new Vec3(-9.7, 62, 3.4), new Vec3(0.1, 66.8, 0.1), { x: -5.3, z: 3.7 }]
  ];
  for (const [feet, at, head] of cases) {
    const { bot, dragon, cloud } = sitting(feet, z21a, at, head);
    const now = across(feet.offset(-0.5, 0, -0.5), at);
    const near = nearOutCells(bot, [cloud], dragon);
    assert.ok(near.length > 0, JSON.stringify(feet));
    keeps(bot, dragon, cloud, near);
    assert.ok(across(near[0], at) <= now + 3, `near the bot's distance: ${JSON.stringify(near[0])}`);
    const line = lineCells(bot, dragon, cloud);
    assert.ok(across(line[0], at) >= 14, `the line's: on out, ${JSON.stringify(line[0])}`);
    // The last breath: out of the landing reach (the island's ground at 62 and 63 is in it within 12.5).
    const perch = perchY(bot);
    for (const c of nearOutCells(bot, [cloud], dragon, perch)) assert.ok(outOfLandingReach(c.offset(0.5, 0, 0.5), perch), JSON.stringify(c));
  }
});

test("21g2 nearOut on mcagent-eval's heights: the low east side, the bot under the neck; sideways, no nearer its middle", () => {
  // The pillar's top at 68, the west half's feet at 66, the east's at 61; the dragon at 69.8 facing east.
  const eval68 = island(68, (x) => (x < 0 ? 65 : 60));
  const { bot, dragon, cloud } = sitting(new Vec3(6.5, 61, 0.5), eval68, new Vec3(0.5, 69.8, 0.5), { x: 7, z: 0.5 });
  const near = nearOutCells(bot, [cloud], dragon);
  assert.ok(near.length > 0);
  keeps(bot, dragon, cloud, near);
  // The landing reach ends above feet 64 there: the same cells on the last breath.
  assert.deepEqual(nearOutCells(bot, [cloud], dragon, perchY(bot)), near);
});

test("21g2 breathKnobs.firstRadius: a cloud's growth from the first radius the server sent, not the 3 taken before its data came", () => {
  const realNow = Date.now;
  let now = 1_000_000;
  Date.now = () => now;
  try {
    const metadata: unknown[] = [];
    const cloud = { id: 9, name: "area_effect_cloud", position: new Vec3(-5.1, 62, -5.7), metadata } as unknown as Entity;
    // Each arm with a bot of its own: seen first before its data (radius 3 taken), then radius 5 50 ms later, as the drill's
    // breath clouds were; read on 1.5 s later.
    const arm = (on: boolean): BreathCloud => {
      const bot = { entities: { 9: cloud }, on: () => undefined } as unknown as Bot;
      const was = breathKnobs.firstRadius;
      breathKnobs.firstRadius = on;
      try {
        metadata.length = 0;
        now = 1_000_000;
        breathClouds(bot);
        metadata[8] = 5;
        now += 50;
        breathClouds(bot);
        now += 1500;
        return breathClouds(bot)[0];
      } finally {
        breathKnobs.firstRadius = was;
      }
    };
    const line = arm(false);
    assert.ok(line.growth > 1, `the line: read as growing from 3, ${line.growth.toFixed(2)} a second`);
    assert.equal(radiusIn(line, 2), 7);
    const fix = arm(true);
    assert.equal(fix.growth, 0, "the breath does not grow");
    assert.equal(radiusIn(fix, 2), 5);
  } finally {
    Date.now = realNow;
  }
});

test("21g2 breathKnobs.firstRadius: the bot standing in the sitting dragon's breath is out of it first, though a stand by the head reads out of it", () => {
  // dragon.itest's 4p test on the round's code before this: the cloud at its true radius, a stand by the head free,
  // the bot 3.8 in at the head hitting on (the reflex's grace there), hurt twice, cut by the breath reflex.
  // Sitting at 69 on the portal, its head east, looking about (no breath foreseen); the stand under the head at 65.
  const registry = { entitiesByName: { ender_dragon: { metadataKeys: [...Array.from({ length: PHASE_AT }, (_, i) => `k${i}`), "phase"] } } };
  const metadata: unknown[] = [];
  metadata[PHASE_AT] = 6;
  const dragon = { id: 3, name: "ender_dragon", position: new Vec3(0.5, 69, 0.5), yaw: Math.PI / 2, metadata } as unknown as Entity;
  const position = new Vec3(6.5, 65, 0.5);
  const bot = { entity: { position }, entities: {}, registry, blockAt: (p: Vec3) => (p.y < 65 ? solid("end_stone") : AIR), on: () => undefined } as unknown as Bot;
  // A cloud of radius 5 that does not grow, the bot 5 from its middle; a stand by the head 7 from it.
  const cloud: BreathCloud = { id: 9, position: new Vec3(9.5, 65, 4.5), radius: 5, growth: 0 };
  assert.equal(comingBreath(bot, dragon), null);
  assert.equal(clearOf(cloud, position.floored(), 2), false, "the bot in it");
  assert.ok(headStandCells(dragon).some((c) => clearOf(cloud, c, 2)), "a stand by the head out of it");
  const was = breathKnobs.firstRadius;
  try {
    breathKnobs.firstRadius = false;
    assert.equal(sittingDragonGoal(bot, dragon, [cloud]).kind, "head", "the line: to the stand out of it, at the head meanwhile");
    breathKnobs.firstRadius = true;
    assert.equal(sittingDragonGoal(bot, dragon, [cloud]).kind, "breath", "out of the cloud first");
    // Out of it, the stand by the head is the goal again.
    position.set(4.5, 65, -0.5);
    assert.equal(clearOf(cloud, position.floored(), 2), true);
    assert.equal(sittingDragonGoal(bot, dragon, [cloud]).kind, "head");
  } finally {
    breathKnobs.firstRadius = was;
  }
});
