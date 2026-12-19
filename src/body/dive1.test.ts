// Round dive1 (docs/phases/dive1.md): the dragon is looked at only while the eyes see it. The pure decisions: its eight
// boxes round its place, the points a line is tried to, seen or not from the eyes with blocks between (the hole 2 deep,
// the blocks round a stand up high, iron bars), and the charge's shield, which goes up either way and turns only to a
// dragon that is seen.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { shieldGuard } from "./dragonCharge";
import { boxPoints, diveKnobs, dragonParts, dragonSeen, mayTurnTo, partSeen, turnsToDragon } from "./dragonSeen";
import { eyePosition, lineOfSight } from "./sight";
import { siteBot, siteRegistry, siteWorld, type SiteWorld } from "./testing/siteWorld";

/** mineflayer's yaw of a dragon whose head points north (-z): the server's own yaw is pi less it (dragon.ts dragonHead). */
const HEAD_NORTH = Math.PI;
const HEAD_EAST = HEAD_NORTH - Math.PI / 2;
const HEAD_WEST = HEAD_NORTH + Math.PI / 2;
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;
const state = (name: string): number => (siteRegistry.blocksByName as Record<string, { defaultState: number }>)[name].defaultState;

/** End stone up to y 59 (the ground's top; a stand's feet at 60), air over it, 5 chunks each way round (0, 0). */
function island(): SiteWorld {
  const fixture = { name: "dive1", dim: "the_end", kept: { x0: 0, x1: 0, y0: 59, y1: 59, z0: 0, z1: 0 }, from: "test", palette: ["minecraft:end_stone"], rows: [] };
  return siteWorld(fixture as never, (_x, y) => (y <= 59 ? "minecraft:end_stone" : "minecraft:air"), 5);
}

function set(world: SiteWorld, x: number, y: number, z: number, name: string): void {
  world.setBlockStateId(new Vec3(x, y, z), state(name));
}

/** A dragon as the client has it: its place and heading, in flight (no phase in its data). */
function dragonAt(x: number, y: number, z: number, yaw = HEAD_NORTH): Entity {
  return { id: 77, name: "ender_dragon", type: "hostile", position: new Vec3(x, y, z), yaw, height: 8, width: 16, metadata: [] } as unknown as Entity;
}

test("dive1: the dragon's eight boxes round its place, as the game sets them from its heading", () => {
  const parts = dragonParts({ x: 0, y: 70, z: 0 }, HEAD_NORTH, false);
  assert.deepEqual(parts.map((p) => p.name), ["body", "neck", "head", "wing", "wing", "tail", "tail", "tail"]);
  const [body, neck, head, wingA, wingB, t1, t2, t3] = parts.map((p) => p.box);
  const mid = (b: { x0: number; x1: number; z0: number; z1: number }): { x: number; z: number } => ({ x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 });
  // The body 5 wide and 3 high, half a block along its heading.
  assert.ok(near(mid(body).x, 0) && near(mid(body).z, -0.5) && near(body.x1 - body.x0, 5) && near(body.y0, 70) && near(body.y1, 73));
  // The neck 3 by 3, 5.5 along; the head 1 by 1, 6.5 along; level in flight.
  assert.ok(near(mid(neck).z, -5.5) && near(neck.x1 - neck.x0, 3) && near(neck.y0, 70) && near(neck.y1, 73));
  assert.ok(near(mid(head).z, -6.5) && near(head.x1 - head.x0, 1) && near(head.y0, 70) && near(head.y1, 71));
  // The wings 4 wide and 2 high, 4.5 to either side, 2 up.
  assert.deepEqual([mid(wingA).x, mid(wingB).x].map((v) => Math.round(v * 10) / 10).sort((a, b) => a - b), [-4.5, 4.5]);
  assert.ok(near(mid(wingA).z, 0) && near(wingA.x1 - wingA.x0, 4) && near(wingA.y0, 72) && near(wingA.y1, 74));
  // The tail's three boxes 2 by 2 behind it, 1.5 up.
  assert.deepEqual([t1, t2, t3].map((b) => Math.round(mid(b).z * 10) / 10), [3.5, 5.5, 7.5]);
  assert.ok(near(t1.x1 - t1.x0, 2) && near(t1.y0, 71.5) && near(t1.y1, 73.5));
  // Sitting, the head and neck a block lower; the rest where it was.
  const sitting = dragonParts({ x: 0, y: 70, z: 0 }, HEAD_NORTH, true);
  assert.ok(near(sitting[1].box.y0, 69) && near(sitting[2].box.y0, 69) && near(sitting[0].box.y0, 70) && near(sitting[3].box.y0, 72));
  // Heading east (the head at +x): a quarter turn.
  const east = dragonParts({ x: 0, y: 70, z: 0 }, HEAD_EAST, false);
  assert.ok(Math.abs(mid(east[2].box).x - 6.5) < 1e-9 && Math.abs(mid(east[2].box).z) < 1e-9, JSON.stringify(mid(east[2].box)));
  assert.ok(Math.abs(Math.abs(mid(east[3].box).z) - 4.5) < 1e-9 && Math.abs(mid(east[3].box).x) < 1e-9);
});

test("dive1: a box's points are its middle and its eight corners a little inside; the parts' middles are tried before any corner", () => {
  const box = { x0: 0, y0: 10, z0: 0, x1: 4, y1: 12, z1: 4 };
  const points = boxPoints(box);
  assert.equal(points.length, 9);
  assert.deepEqual(points[0], { x: 2, y: 11, z: 2 });
  for (const p of points) assert.ok(p.x > box.x0 && p.x < box.x1 && p.y > box.y0 && p.y < box.y1 && p.z > box.z0 && p.z < box.z1, JSON.stringify(p));
  assert.equal(new Set(points.map((p) => `${p.x},${p.y},${p.z}`)).size, 9);
  const parts = dragonParts({ x: 0, y: 70, z: 0 }, HEAD_NORTH, false);
  const asked: Array<{ x: number; y: number; z: number }> = [];
  assert.equal(partSeen(parts, (p) => (asked.push(p), false)), null, "no line open: not seen");
  assert.equal(asked.length, 8 * 9);
  assert.deepEqual(asked.slice(0, 8), parts.map((p) => boxPoints(p.box)[0]), "the eight middles first");
  // One corner of a wing alone open: seen, by that wing.
  const corner = boxPoints(parts[4].box)[5];
  assert.equal(partSeen(parts, (p) => p === corner || (p.x === corner.x && p.y === corner.y && p.z === corner.z)), parts[4]);
});

test("dive1: with the knob off every look is made (the line) and sight is not asked; on, only while the dragon is seen", () => {
  let asked = 0;
  assert.equal(turnsToDragon(() => (asked++, false), false), true);
  assert.equal(asked, 0, "the line reads no sight");
  assert.equal(turnsToDragon(() => (asked++, false), true), false);
  assert.equal(turnsToDragon(() => (asked++, true), true), true);
  assert.equal(asked, 2);
  assert.equal(diveKnobs.seenOnly, true, "on by default");
});

test("dive1: on open ground the dragon is seen; in the hole 2 deep only as it passes over the hole's mouth", () => {
  const world = island();
  const open = siteBot(world, new Vec3(0.5, 60, 0.5));
  // The charge sets out from the perch: 30 out, 9 over the ground.
  assert.equal(dragonSeen(open, dragonAt(30.5, 69, 0.5)), true, "in the open");
  assert.equal(dragonSeen(open, dragonAt(-12.5, 62, 20.5)), true, "behind the bot's back in the open: no frustum, a player turns its head");
  // The hole: the two blocks under the feet dug, the feet at 58, the eyes at 59.62 under the rim at 60.
  set(world, 0, 59, 0, "air");
  set(world, 0, 58, 0, "air");
  const bot = siteBot(world, new Vec3(0.5, 58, 0.5));
  assert.ok(Math.abs(eyePosition(bot).y - 59.62) < 1e-9);
  // The rim hides everything lower than 37 degrees up (0.38 up over half a block across; less toward the corners).
  assert.equal(dragonSeen(bot, dragonAt(30.5, 69, 0.5, HEAD_WEST)), false, "on the perch's side, 30 out: the end stone between");
  assert.equal(dragonSeen(bot, dragonAt(24.5, 66, 0.5, HEAD_WEST)), false, "diving at the bot 24 out, 6 over the ground");
  assert.equal(dragonSeen(bot, dragonAt(14.5, 64, 0.5, HEAD_WEST)), true, "14 out, 4 over the ground: its neck, 3 high and 5.5 ahead of it, shows over the rim");
  assert.equal(dragonSeen(bot, dragonAt(0.5, 64, 0.5, HEAD_WEST)), true, "over the hole");
  assert.equal(dragonSeen(bot, dragonAt(-20.5, 62, -4.5, HEAD_WEST)), false, "gone by, 20 out and low");
  // Passing 8 beside the hole, 2 over the ground, its head north: the body and the head behind the rim, a wing over the mouth.
  const beside = dragonAt(8.5, 62, 0.5);
  const parts = dragonParts(beside.position, beside.yaw, false);
  const eye = eyePosition(bot);
  const seenBy = partSeen(parts, (p) => lineOfSight(bot, eye, p, undefined, false, true));
  assert.equal(seenBy?.name, "wing", "a line to any part's box counts");
  assert.equal(lineOfSight(bot, eye, boxPoints(parts[0].box)[0], undefined, false, true), false, "its body's middle is behind the rim");
  assert.equal(dragonSeen(bot, beside), true);
  // A hole 3 deep (high ground): narrower still.
  set(world, 0, 57, 0, "air");
  const deep = siteBot(world, new Vec3(0.5, 57, 0.5));
  assert.equal(dragonSeen(deep, dragonAt(14.5, 64, 0.5, HEAD_WEST)), false, "3 deep: the rim hides everything lower than 70 degrees up, the dragon 14 out too");
  assert.equal(dragonSeen(deep, dragonAt(0.5, 64, 0.5)), true, "over the hole");
});

/** A column 1 wide at (20, 60..77, 0), the stand's feet at 78; `walls`: blocks on its four sides at the feet's level and the head's. */
function pillar(walls: string | null): { world: SiteWorld; bot: Bot } {
  const world = island();
  for (let y = 60; y <= 77; y++) set(world, 20, y, 0, "end_stone");
  if (walls) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const y of [78, 79]) set(world, 20 + dx, y, dz, walls);
  return { world, bot: siteBot(world, new Vec3(20.5, 78, 0.5)) };
}

test("dive1: up high inside the blocks round a stand the dragon at the stand's height is not seen, over it it is; through iron bars it is", () => {
  const level = dragonAt(42.5, 77, 0.5);
  const low = dragonAt(30.5, 70, 6.5);
  const over = dragonAt(22.5, 84, 0.5);
  const openTop = pillar(null);
  assert.equal(dragonSeen(openTop.bot, level), true);
  assert.equal(dragonSeen(openTop.bot, low), true);
  const walled = pillar("end_stone");
  assert.equal(dragonSeen(walled.bot, level), false, "22 out at the stand's height: the blocks between");
  assert.equal(dragonSeen(walled.bot, low), false, "a charge that flies low under the top");
  assert.equal(dragonSeen(walled.bot, over), true, "over the open top");
  const barred = pillar("iron_bars");
  assert.equal(dragonSeen(barred.bot, level), true, "the eyes see through bars (12j)");
});

test("dive1: a look at a mob that is not the dragon is as before; at the dragon only while it is seen, with the knob off always", () => {
  const { bot } = pillar("end_stone");
  const level = dragonAt(42.5, 77, 0.5);
  const zombie = { id: 5, name: "zombie", position: new Vec3(42.5, 77, 0.5), height: 1.95, width: 0.6, metadata: [] } as unknown as Entity;
  assert.equal(mayTurnTo(bot, zombie), true);
  assert.equal(mayTurnTo(bot, level), false);
  assert.equal(mayTurnTo(bot, dragonAt(22.5, 84, 0.5)), true);
  diveKnobs.seenOnly = false;
  try {
    assert.equal(mayTurnTo(bot, level), true, "the line");
  } finally {
    diveKnobs.seenOnly = true;
  }
});

/** A bot of the scene with a shield in the off hand; its looks and its raised hand counted. */
function guarded(bot: Bot): { looks: Array<{ yaw: number; pitch: number }>; raised: () => number; lowered: () => number } {
  const looks: Array<{ yaw: number; pitch: number }> = [];
  let raised = 0;
  let lowered = 0;
  const b = bot as unknown as Record<string, unknown>;
  (bot.inventory as unknown as { slots: unknown[] }).slots[45] = { name: "shield" };
  b.look = async (yaw: number, pitch: number): Promise<void> => {
    looks.push({ yaw, pitch });
    (bot.entity as unknown as { yaw: number; pitch: number }).yaw = yaw;
    (bot.entity as unknown as { yaw: number; pitch: number }).pitch = pitch;
  };
  b.activateItem = (): void => void (raised += 1);
  b.deactivateItem = (): void => void (lowered += 1);
  return { looks, raised: () => raised, lowered: () => lowered };
}

test("dive1: the charge's shield in the hole: up at once, the look left where it is while the dragon is behind the end stone, turned to it over the hole's mouth; the line turned through the end stone", async () => {
  const world = island();
  set(world, 0, 59, 0, "air");
  set(world, 0, 58, 0, "air");
  const flyingIn = dragonAt(24.5, 66, 0.5, HEAD_WEST);
  const overhead = dragonAt(0.5, 64, 0.5, HEAD_WEST);
  const far = dragonAt(40.5, 69, 0.5);
  {
    const bot = siteBot(world, new Vec3(0.5, 58, 0.5));
    // The look as the dig left it: down.
    (bot.entity as unknown as { pitch: number }).pitch = -Math.PI / 2;
    const seen = guarded(bot);
    const guard = shieldGuard(bot);
    assert.ok(guard);
    await guard.tick(flyingIn);
    await guard.tick(flyingIn);
    assert.equal(seen.looks.length, 0, "not seen: no turn toward it");
    assert.equal(bot.entity.pitch, -Math.PI / 2, "the look stays where it was");
    assert.ok(seen.raised() >= 1, "the shield goes up all the same");
    assert.equal(guard.used(), true);
    await guard.tick(overhead);
    assert.equal(seen.looks.length, 1, "seen over the hole: turned to it");
    assert.ok(seen.looks[0].pitch > 1.2, `up at it: ${seen.looks[0].pitch}`);
    const kept = { ...seen.looks[0] };
    // Gone by and behind the rim again: the look stays on the direction it was last seen in.
    await guard.tick(dragonAt(-20.5, 62, -4.5, HEAD_WEST));
    assert.equal(seen.looks.length, 1);
    assert.deepEqual({ yaw: bot.entity.yaw, pitch: bot.entity.pitch }, kept);
    // Beyond the shield's range: down, as before.
    await guard.tick(far);
    assert.equal(seen.lowered(), 1);
    guard.down();
  }
  diveKnobs.seenOnly = false;
  try {
    const bot = siteBot(world, new Vec3(0.5, 58, 0.5));
    const seen = guarded(bot);
    const guard = shieldGuard(bot);
    assert.ok(guard);
    await guard.tick(flyingIn);
    assert.equal(seen.looks.length, 1, "the line: the look turned to the dragon's place through the end stone");
    // East of the bot (+x): mineflayer's yaw of -pi/2, a little up.
    assert.ok(Math.abs(seen.looks[0].yaw + Math.PI / 2) < 1e-6 && seen.looks[0].pitch > 0.25 && seen.looks[0].pitch < 0.4, JSON.stringify(seen.looks[0]));
    assert.ok(seen.raised() >= 1);
    guard.down();
  } finally {
    diveKnobs.seenOnly = true;
  }
});

test("dive1: in the open the shield faces the dragon every tick, as before", async () => {
  const world = island();
  const bot = siteBot(world, new Vec3(0.5, 60, 0.5));
  const seen = guarded(bot);
  const guard = shieldGuard(bot);
  assert.ok(guard);
  await guard.tick(dragonAt(14.5, 64, 0.5));
  await guard.tick(dragonAt(12.5, 63.5, 0.5));
  await guard.tick(dragonAt(-6.5, 63, 0.5));
  assert.equal(seen.looks.length, 3);
  assert.ok(Math.abs(seen.looks[2].yaw - Math.PI / 2) < 1e-6, "turned round with it as it passed");
  assert.equal(seen.raised(), 3, "raised again each tick while the hand does not read as raised (the fake's data)");
  guard.down();
});
