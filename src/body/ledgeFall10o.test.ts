// Round 10o (docs/phases/10o.md): z10f-s3's death (152.20 min), without a server. On the fortress search's walk back to
// the last open place, a step one down into a hole on a ledge over the Nether's lava sea; the sprint's speed carried the
// body over the hole's floor's edge, its box pressed against the wall south (z 2136), 0.1 of it on (-1375, 46, 2135).
// The plugin's stop before its next dig set it on x -1375.5, over the open column down to the lava sea, and the stop's
// guard (nav.ts keepTheRecentringOnTheFloor) let it be: it took the block beyond the box's face, (-1376, 46, 2136), for a
// floor (Math.floor(2135.6999999999998 + 0.3) is 2136). The physics counts a block under the box only where the box
// overlaps it: the body fell 15.9 into the lava. Now the cells under the box are counted as the physics counts them
// (nav.ts cellsUnderTheBox): the guard puts the body onto the block it stood on.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { footingsFromLava, lavaExitKnobs, planWays, riseFromLava } from "./lavaEscape";
import { cellsUnderTheBox, keepTheRecentringOnTheFloor, standsOnSomething, supportingCell } from "./nav";
import { readSite } from "./testing/siteFixture";
import { siteWorld, type SiteWorld } from "./testing/siteWorld";

/* eslint-disable @typescript-eslint/no-require-imports */
const physicsModule = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] })) as {
  Physics: (registry: unknown, world: unknown) => { simulatePlayer: (state: unknown, world: unknown) => { apply: (bot: unknown) => void } };
  PlayerState: new (bot: unknown, control: Record<string, boolean>) => unknown;
};
const registry = require("prismarine-registry")("1.21.11");
/* eslint-enable @typescript-eslint/no-require-imports */

const NO_KEYS = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };

const K0 = readSite("10o-z10f-ledge").kept;
let place: SiteWorld | null = null;
/** The fixture's box (read on server 3 after the run) as the client's world; netherrack round it. */
function ledge(): SiteWorld {
  place ??= siteWorld(readSite("10o-z10f-ledge"), () => "minecraft:netherrack");
  return place;
}

type Body = EventEmitter & {
  version: string;
  entity: { position: Vec3; velocity: Vec3; onGround: boolean; yaw: number; pitch: number; attributes: object; effects: object; isInLava?: boolean };
  jumpTicks: number;
  jumpQueued: boolean;
  fireworkRocketDuration: number;
  inventory: { slots: unknown[] };
  blockAt: (p: Vec3) => ReturnType<SiteWorld["getBlock"]>;
};

/** A body on the ledge that mineflayer's physics moves, its tick's listeners as the bot's: the guard's capture first. */
function bodyAt(world: SiteWorld, at: Vec3, velocity: Vec3, yaw: number): { bot: Body; tick: (keys: Record<string, boolean>) => void } {
  const bot = Object.assign(new EventEmitter(), {
    version: "1.21.11",
    entity: { position: at.clone(), velocity: velocity.clone(), onGround: true, yaw, pitch: 0, attributes: {}, effects: {} },
    jumpTicks: 0,
    jumpQueued: false,
    fireworkRocketDuration: 0,
    inventory: { slots: [] },
    blockAt: (p: Vec3) => world.getBlock(p)
  }) as Body;
  const physics = physicsModule.Physics(registry, world);
  const tick = (keys: Record<string, boolean>): void => {
    physics.simulatePlayer(new physicsModule.PlayerState(bot, { ...NO_KEYS, ...keys }), world).apply(bot);
    bot.emit("physicsTick");
  };
  return { bot, tick };
}

/** mineflayer-pathfinder's fullStop (its index.js): the keys off, no sideways speed, the middle of the cell the position floors to when 0.2 off it. */
function pluginsStop(bot: Body): void {
  const e = bot.entity;
  e.velocity.x = 0;
  e.velocity.z = 0;
  const cx = Math.floor(e.position.x) + 0.5;
  const cz = Math.floor(e.position.z) + 0.5;
  if (Math.abs(e.position.x - cx) > 0.2) e.position.x = cx;
  if (Math.abs(e.position.z - cz) > 0.2) e.position.z = cz;
}

/**
 * The run's last second on the ground (the fall record's ticks): on (-1374.5, 48, 2135.5), sprinting south-west (-0.2,
 * +0.2 a tick), the plugin's keys "fs" held through the step down, its last look south; landed one down on the hole's
 * floor, its box against the wall at z 2136. The plugin's stop on the landing tick (a dig next), then the guard (as nav's
 * listener after the plugin's), then 40 ticks with no key.
 */
function replay(guarded: boolean): { landed: Vec3; stopped: Vec3; after: Vec3; lowest: number; lava: boolean; kept: string[] } {
  const world = ledge();
  const { bot, tick } = bodyAt(world, new Vec3(-1374.5, 48, 2135.5), new Vec3(-0.2, 0, 0.2), Math.PI);
  const check = guarded ? keepTheRecentringOnTheFloor(bot as never) : () => undefined;
  const kept: string[] = [];
  bot.on("recentre_kept", (what: string) => kept.push(what));
  let left = false;
  let landed: Vec3 | null = null;
  // The plugin's listener: on the landing tick (on the ground again after the step down) its stop, after the physics.
  bot.on("physicsTick", () => {
    if (!bot.entity.onGround) left = true;
    else if (left && !landed) {
      landed = bot.entity.position.clone();
      pluginsStop(bot);
    }
  });
  // nav's listener, after the plugin's.
  bot.on("physicsTick", () => check());
  for (let i = 0; i < 20 && !landed; i++) tick({ forward: true, sprint: true });
  assert.ok(landed, "landed one down");
  const stopped = bot.entity.position.clone();
  let lowest = bot.entity.position.y;
  let lava = false;
  for (let i = 0; i < 40; i++) {
    tick({});
    lowest = Math.min(lowest, bot.entity.position.y);
    lava ||= bot.entity.isInLava === true;
  }
  return { landed: landed!, stopped, after: bot.entity.position.clone(), lowest, lava, kept };
}

test("10o: cellsUnderTheBox counts the cells the box overlaps, as the physics does: a face only touched is not under it", () => {
  assert.deepEqual(cellsUnderTheBox(10.5), [10], "in its cell's middle");
  assert.deepEqual(cellsUnderTheBox(10.8), [10, 11], "over the edge east");
  assert.deepEqual(cellsUnderTheBox(10.2), [9, 10], "over the edge west");
  assert.deepEqual(cellsUnderTheBox(-1375.2), [-1376, -1375], "the run's x: 0.1 of the box over (-1375)");
  assert.deepEqual(cellsUnderTheBox(-1375.5), [-1376], "the stop's x");
  // Against a wall: the box's face on the wall's face. As the physics leaves it after a collision (z10f-s3's z) and as
  // a teleport to .7 gives it: the far face exactly on 2136.
  assert.equal(2135.6999999999998 + 0.3, 2136);
  assert.deepEqual(cellsUnderTheBox(2135.6999999999998), [2135], "the face on the wall's at 2136: not the cell beyond");
  assert.deepEqual(cellsUnderTheBox(2135.7), [2135]);
  assert.deepEqual(cellsUnderTheBox(2136.3), [2136], "against a wall on the low side (its face at 2136)");
  assert.deepEqual(cellsUnderTheBox(-1374.7), [-1375], "the low face on -1375.0: not the cell beyond");
  // A hair into the next cell is into it (the physics counts any overlap).
  assert.deepEqual(cellsUnderTheBox(2135.7000000001), [2135, 2136]);
});

test("10o: z10f-s3's place: before the stop the body stands on (-1375, 46, 2135); after it nothing is under it (the block beyond the face is not)", () => {
  const world = ledge();
  const at = (p: Vec3) => world.getBlock(p);
  // The place as read after the run: the hole's floor, the open column beside it, the wall south and its foot.
  assert.equal(at(new Vec3(-1375, 46, 2135)).name, "netherrack", "the hole's floor");
  assert.equal(at(new Vec3(-1375, 47, 2135)).boundingBox, "empty", "the hole");
  for (let y = 46; y >= 32; y--) assert.equal(at(new Vec3(-1376, y, 2135)).boundingBox, "empty", `the column at y ${y}`);
  assert.equal(at(new Vec3(-1376, 31, 2135)).name, "lava", "the lava sea under it");
  assert.equal(at(new Vec3(-1375, 47, 2136)).name, "netherrack", "the wall south");
  assert.equal(at(new Vec3(-1376, 46, 2136)).name, "netherrack", "the block beyond the box's face");
  const z = 2135.6999999999998;
  const before = { x: -1375.2, y: 47, z };
  const stopped = { x: -1375.5, y: 47, z };
  assert.equal(standsOnSomething(at, before), true, "0.1 of the box over the hole's floor");
  assert.equal(standsOnSomething(at, stopped), false, "over the open column: the face on the wall's is not a floor");
  // The line counted Math.floor(z + 0.3): 2136, the block beyond the face.
  assert.equal(Math.floor(z + 0.3), 2136);
  const onto = supportingCell(at, before);
  assert.ok(onto);
  assert.deepEqual([onto.x, onto.y, onto.z], [-1375, 47, 2135], "the hole's own cell, over its floor");
  assert.equal(supportingCell(at, stopped), null);
});

test("10o: the run's last second replayed with mineflayer's physics on the fixture: the plugin's stop, the guard onto the hole's floor, no fall", () => {
  const r = replay(true);
  // The run: landed at (-1375.2, 47.0, 2135.7) (the fall record's tick before the stop).
  assert.ok(Math.abs(r.landed.x - -1375.2) < 0.1, `landed at x ${r.landed.x} (the run's -1375.2)`);
  assert.equal(r.landed.y, 47);
  assert.ok(r.landed.z > 2135.69 && r.landed.z + 0.3 <= 2136, `against the wall: z ${r.landed.z}`);
  assert.equal(r.kept.length, 1, r.kept.join(" | "));
  assert.match(r.kept[0], /over no floor: -1374\.50,2135\.50 instead/);
  assert.deepEqual([r.stopped.x, r.stopped.z], [-1374.5, 2135.5], "onto the middle of the hole's cell");
  assert.ok(r.lowest >= 47 - 1e-9, `no fall: lowest y ${r.lowest}`);
  assert.equal(r.lava, false);
});

test("10o: where the body came down in the lava sea there was no way out but the press: no footing within 16, no wall to pillar on, no block in reach", () => {
  const world = ledge();
  const at = (p: Vec3) => world.getBlock(p);
  // The run's first lava_escape line: "at (-1376, 31, 2135), health 18: press ahead (of away)".
  const feet = new Vec3(-1376, 31, 2135);
  assert.equal(at(feet).name, "lava");
  // 17g (lavaExitKnobs.edge, docs/phases/17g.md): the line's ways with the edge way off; with it the swim to the nearest wall at
  // the sea's top within 16 (the build-up there) before the press.
  lavaExitKnobs.edge = false;
  let ways;
  try {
    ways = planWays(at, feet, { blocks: true, maxPillar: 3, digMs: () => 500, dimension: "the_nether" });
  } finally {
    lavaExitKnobs.edge = true;
  }
  assert.deepEqual(
    ways.map((w) => w.kind),
    ["away"],
    "with blocks and a pickaxe carried: no step, pillar, wall, dig, walk or shore"
  );
  assert.deepEqual(planWays(at, feet, { blocks: true, maxPillar: 3, digMs: () => 500, dimension: "the_nether" }).map((w) => w.kind), ["edge", "away"], "17g");
  assert.equal(footingsFromLava(at, feet, riseFromLava(at, feet), 16).length, 0, "no footing within 16 at the reach of a rise out of the lava");
  // Nothing solid within a player's reach (4.5 from the eyes) to place a block against, from the lava's top to 4 over it.
  const eyes = new Vec3(-1375.5, 31.2 + 1.62, 2135.7);
  let solid = 0;
  for (let x = -1381; x <= -1370; x++) for (let y = 27; y <= 38; y++) for (let z = 2130; z <= 2141; z++) {
    const b = at(new Vec3(x, y, z));
    if (b.boundingBox === "block" && new Vec3(x + 0.5, y + 0.5, z + 0.5).distanceTo(eyes) <= 4.5) solid += 1;
  }
  assert.equal(solid, 0, "no face in reach");
  // The nearest block one can stand on at the lava's top or a step over it (y 31 to 33), round the landing: 16 or more off.
  let nearest = Infinity;
  for (let x = K0.x0; x <= K0.x1; x++) for (let z = K0.z0; z <= K0.z1; z++) for (let y = 32; y <= 34; y++) {
    const p = new Vec3(x, y, z);
    if (at(p.offset(0, -1, 0)).boundingBox === "block" && at(p).boundingBox === "empty" && at(p).name !== "lava" && at(p.offset(0, 1, 0)).boundingBox === "empty") nearest = Math.min(nearest, Math.hypot(x + 0.5 - -1375.5, z + 0.5 - 2135.7));
  }
  assert.ok(nearest >= 16, `the nearest shore ${nearest.toFixed(1)} off`);
});

test("10o: the same stop with no guard's catch (what the line's guard let be): the body falls into the lava sea", () => {
  const r = replay(false);
  assert.equal(r.stopped.x, -1375.5, "the plugin's middle of the cell over the column");
  assert.ok(r.lowest < 33, `fell: lowest y ${r.lowest}`);
  assert.equal(r.lava, true, "in the lava");
});
