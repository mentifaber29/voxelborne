// Round 13c (docs/phases/13c.md): castPortal's step 10, "lava into (1,0,3)": "no face to pour against at (1,0,3)" at castLake9o's
// place (fixture 9o-z9i-cast, set as its drill sets it before the call, the scheme's blocks of step 10 laid by hand). From the stands
// (-1,-1,2) and (-1,1,2) the ray from the eyes meets (1,0,2)'s top and (1,0,4)'s underside, the faces into (1,0,3); mineflayer's
// blockAtCursor casts from the head's top (position + height) and meets nothing or another face there: the drill's words, "the
// crosshair met nothing", "on face 5, not 0", "on face 4, not 0". And the look turns in 0.15-degree steps (steppedLook).
import assert from "node:assert/strict";
import test from "node:test";
import { Vec3 } from "vec3";
import { castMissing, castPathRules, cellOf, STAND_WALK_NODES } from "./castPortal";
import { reachableOnFoot } from "./castSite";
import { clickPoint, facePointsGrid, LOOK_STEP, steppedLook } from "./pourAim";
import { lookDirection, lookToward } from "./aim";
import { readSite, siteCells, siteLookup } from "./testing/siteFixture";
import { siteWorld } from "./testing/siteWorld";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const BlockFor = require("prismarine-block")(require("prismarine-registry")("1.21.11"));
type Hit = { position: Vec3; face: number } | null;

/** castLake9o's place at step 10's (1,0,3): its drill's set-back over the cave, the frame's blocks so far (no water: rays pass it). */
function atStep10(): { world: ReturnType<typeof siteWorld>; W: (x: number, z: number, y: number) => Vec3 } {
  const site = readSite("9o-z9i-cast");
  const world = siteWorld(site, () => "minecraft:deepslate[axis=y]");
  const set = (p: Vec3, s: string): void => world.setBlockStateId(p, BlockFor.fromString(s, 0).stateId);
  for (const { p, state } of siteCells(site)) {
    const near = p.x >= -5804 && p.x <= -5794 && p.z >= -11028 && p.z <= -11016 && p.y >= -57 && p.y <= -50;
    if (near && p.y >= -54 && /minecraft:(obsidian|water|cobblestone)/.test(state)) set(p, "minecraft:air");
  }
  // The drill's frame (its trail): (1,0,3) at (-5799, -53, -11023), the lake +z, along -x.
  const f = { origin: new Vec3(-5799, -56, -11024), lake: new Vec3(0, 0, 1), along: new Vec3(-1, 0, 0) };
  const W = (x: number, z: number, y: number): Vec3 => cellOf(f, x, z, y);
  for (const c of [[0, 0, 2], [0, 0, 3], [0, 0, 4], [1, 0, 4], [0, 2, 2], [0, 3, 2]] as Array<[number, number, number]>) set(W(...c), "minecraft:cobblestone");
  for (const c of [[1, 0, 1], [1, 0, 2]] as Array<[number, number, number]>) set(W(...c), "minecraft:obsidian");
  for (const c of [[1, 0, 3], [1, 1, 2], [1, 1, 3], [0, 1, 2], [0, 1, 3], [0, 1, 4], [-1, 1, 2]] as Array<[number, number, number]>) set(W(...c), "minecraft:air");
  return { world, W };
}

test("13c: at castLake9o's (1,0,3) the eyes meet the faces into it; blockAtCursor's ray from the head's top does not (the drill's words)", () => {
  const { world, W } = atStep10();
  assert.equal(world.getBlock(W(1, 0, 3))?.name, "air");
  // Where the drill's bot stood at its tries (its trail's positions), at (-1,-1,2) and (-1,1,2).
  const cases: Array<{ feet: Vec3; top: [number | null, number | null] }> = [
    { feet: new Vec3(-5797.5, -54, -11024.5), top: [null, 5] },
    { feet: new Vec3(-5799.8, -54, -11024.5), top: [null, 4] }
  ];
  for (const { feet, top } of cases) {
    const eye = feet.offset(0, 1.62, 0);
    [[W(1, 0, 2), new Vec3(0, 1, 0), 1], [W(1, 0, 4), new Vec3(0, -1, 0), 0]].forEach(([support, face, n], i) => {
      const s = support as Vec3;
      const cur = { yaw: 0.3, pitch: -0.2 };
      const p = clickPoint(world, eye, cur, s, face as Vec3);
      assert.ok(p, `a click point on ${s} from ${feet}`);
      const look = steppedLook(cur, lookToward(eye, p!));
      const fromEyes = world.raycast(eye, lookDirection(look), 4.5) as unknown as Hit;
      assert.ok(fromEyes && fromEyes.position.equals(s) && fromEyes.face === n, `from the eyes the face ${n} of ${s}`);
      const fromTop = world.raycast(feet.offset(0, 1.8, 0), lookDirection(look), 4.5) as unknown as Hit;
      if (top[i] === null) assert.equal(fromTop, null, "from the head's top: nothing (\"the crosshair met nothing\")");
      else assert.ok(fromTop && fromTop.position.equals(s) && fromTop.face === top[i], `from the head's top: face ${top[i]}`);
    });
  }
});

test("13c: the stepped look (mineflayer's 0.15-degree steps) and the click point's margin", () => {
  assert.ok(Math.abs(Math.abs(LOOK_STEP) - (0.15 * Math.PI) / 180) < 1e-12);
  const cur = { yaw: 1, pitch: 0.1 };
  const want = { yaw: 1 + 7.4 * Math.abs(LOOK_STEP), pitch: 0.1 - 2.6 * Math.abs(LOOK_STEP) };
  const got = steppedLook(cur, want);
  assert.ok(Math.abs(got.yaw - (1 + 7 * Math.abs(LOOK_STEP))) < 1e-12);
  assert.ok(Math.abs(got.pitch - (0.1 - 3 * Math.abs(LOOK_STEP))) < 1e-12);
  // The grid's middle first, its points inset from the edges.
  const grid = facePointsGrid(new Vec3(0, 0, 0), new Vec3(0, 1, 0));
  assert.deepEqual([grid[0].x, grid[0].y, grid[0].z], [0.5, 1, 0.5]);
  assert.ok(grid.every((p) => p.x >= 0.03 - 1e-9 && p.x <= 0.97 + 1e-9 && p.z >= 0.03 - 1e-9 && p.z <= 0.97 + 1e-9));
  // A face seen only past a corner in a strip thinner than the steps has no click point; seen whole it has its middle.
  const { world, W } = atStep10();
  const eye = new Vec3(-5797.5, -54 + 1.62, -11024.5);
  const p = clickPoint(world, eye, { yaw: 0, pitch: 0 }, W(1, 0, 2), new Vec3(0, 1, 0));
  assert.ok(p && p.y === W(1, 0, 2).y + 1);
  assert.equal(clickPoint(world, eye, { yaw: 0, pitch: 0 }, W(0, 0, 3), new Vec3(0, 0, 1)), null, "the tower's face away from the eyes");
});

test("13c: z11p-s3's place at step 10's (1,0,3) fetch (fixture 13c-z11p-s3-fetch): the far lake's stand walkable only past 6000 cells", () => {
  const at = siteLookup(readSite("13c-z11p-s3-fetch"));
  const f = { origin: new Vec3(-3376, -56, -19930), lake: new Vec3(1, 0, 0), along: new Vec3(0, 0, -1) };
  const W = (x: number, z: number, y: number): Vec3 => cellOf(f, x, z, y);
  const rules = castPathRules(f);
  const ruledOut = (c: Vec3): boolean => rules.dig({ position: c }) >= 100;
  // The bot where its pour of (1,0,2) left it, (0,-1,2) at the edge's near end; (1,0,2) obsidian now, the water of step 9 in the opening.
  const feet = W(0, -1, 2);
  assert.equal(at(W(1, 0, 2))?.name, "obsidian");
  assert.equal(at(W(1, 1, 2))?.name, "water");
  // The stand by the far lake dug out before the water ran, (-5,9,2): the fetches of (1,0,2) and (1,0,3) on the line filled there.
  const stand = W(-5, 9, 2);
  assert.equal(at(stand)?.name, "air");
  assert.equal(reachableOnFoot(at as never, feet, stand, 6000, ruledOut), false, "the line's check: \"not to be walked to\"");
  assert.equal(reachableOnFoot(at as never, feet, stand, STAND_WALK_NODES, ruledOut), true);
  assert.equal(reachableOnFoot(at as never, feet, stand, 12000, ruledOut), true, "digStandOut's own limit reaches it too");
});

test("13c: a frame come back to with its water standing: the lava bucket of a cut fetch does, no water bucket asked for", () => {
  const kit = (items: Array<[string, number]>) => ({ inventory: { items: () => items.map(([name, count]) => ({ name, count })) } }) as never;
  const base: Array<[string, number]> = [["flint_and_steel", 1], ["cobblestone", 64]];
  // As the line asked (the next call after a cut in step 10, z11z-s3 at 67.6 min): a water bucket.
  assert.match(castMissing(kit([...base, ["lava_bucket", 1]]), { waterNear: false }).join("; "), /water_bucket/);
  // The frame's water standing: none asked.
  assert.deepEqual(castMissing(kit([...base, ["lava_bucket", 1]]), { waterNear: false, frameWater: true }), []);
  assert.deepEqual(castMissing(kit([...base, ["bucket", 1]]), { waterNear: false, frameWater: true }), []);
  // No bucket at all: still asked for.
  assert.match(castMissing(kit(base), { waterNear: false, frameWater: true }).join("; "), /water_bucket/);
});
