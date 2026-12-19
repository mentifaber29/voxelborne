// Round 11f (docs/phases/11f.md), without a server: the geometry of an end crystal broken by hand from cover. The
// explosion's share of a player as the server counts it (bodyExposure, blastExposure.ts through crystalCover.ts), its damage, the crystal's
// pillar, and the stands of the owner's two ways, in worlds built in memory as the game builds the End's pillars.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { blastDamage, besideStands, coverStands, crystalBox, crystalSite, firstBlockOn, JUMP_RISE, reachTo, bodyExposure, segmentBlocked, shapesOf, towerFoot, type PlanBlockAt } from "./crystalCover";
import { generatedCage } from "./crystalShot";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
/* eslint-enable @typescript-eslint/no-require-imports */

type SyncWorld = Bot["world"] & { setColumn: (x: number, z: number, c: unknown) => void; setBlockStateId: (p: Vec3, id: number) => void; getBlock: (p: Vec3) => Block | null };

function emptyWorld(): SyncWorld {
  const world = new WorldFor(null).sync as SyncWorld;
  for (let cx = -2; cx < 2; cx++) for (let cz = -2; cz < 2; cz++) world.setColumn(cx, cz, new ChunkFor({ minY: -64, worldHeight: 384 }));
  return world;
}
const put = (w: SyncWorld, p: Vec3, name: string, props: Record<string, unknown> = {}): void => w.setBlockStateId(p, BlockFor.fromProperties(name, props, 0).stateId);

/**
 * An End pillar as the game builds it: obsidian where dx² + dz² ≤ r² + 1 below `height`, the bedrock at `height`,
 * the crystal on it at height + 1; the cage of bars round it when `caged`; end stone ground with its top at 60.
 */
function pillar(radius: number, height = 80, caged = false): { w: SyncWorld; at: PlanBlockAt; center: Vec3 } {
  const w = emptyWorld();
  for (let x = -14; x <= 14; x++) for (let z = -14; z <= 14; z++) for (const y of [58, 59]) put(w, new Vec3(x, y, z), "end_stone");
  for (let y = 60; y < height; y++) for (let x = -radius; x <= radius; x++) for (let z = -radius; z <= radius; z++) if (x * x + z * z <= radius * radius + 1) put(w, new Vec3(x, y, z), "obsidian");
  put(w, new Vec3(0, height, 0), "bedrock");
  if (caged) for (const bar of generatedCage(0, height, 0)) put(w, bar.position, "iron_bars", { north: bar.north, south: bar.south, east: bar.east, west: bar.west, waterlogged: false });
  return { w, at: (p) => w.getBlock(p), center: new Vec3(0.5, height + 1, 0.5) };
}

const EASY_IRON = { difficulty: "easy" as const, armor: 15 };

test("11f: a segment is stopped by a block it enters before its end, not by one it only touches at its end", () => {
  const { at } = pillar(2);
  const shapes = shapesOf(at);
  // Onto the bedrock's top from above: it ends on the face, nothing in between.
  assert.equal(segmentBlocked(shapes, { x: 2.5, y: 83, z: 0.5 }, { x: 0.5, y: 81, z: 0.5 }), false);
  // From below its top: through the bedrock's side just before the end.
  assert.equal(segmentBlocked(shapes, { x: 3.5, y: 80.5, z: 0.5 }, { x: 0.5, y: 81, z: 0.5 }), true);
  assert.deepEqual(firstBlockOn(shapes, { x: 3.5, y: 80.5, z: 0.5 }, { x: 0.5, y: 81, z: 0.5 }) && { ...firstBlockOn(shapes, { x: 3.5, y: 80.5, z: 0.5 }, { x: 0.5, y: 81, z: 0.5 }), t: 0 }, { x: 0, y: 80, z: 0, t: 0 });
  // Level over the top surface: free.
  assert.equal(segmentBlocked(shapes, { x: 3.5, y: 81.2, z: 0.5 }, { x: 0.5, y: 81, z: 0.5 }), false);
});

test("11f: the explosion's share of the body (bodyExposure, 45 points): none with the feet a block under the top, part on the top, all on open ground", () => {
  const { at, center } = pillar(2);
  const shapes = shapesOf(at);
  // The owner's first way: beside the pillar, the feet a block under its top surface (80): every point under the centre.
  const beside = bodyExposure(shapes, center, { x: 3.5, y: 79, z: 0.5 });
  assert.equal(beside.total, 45);
  assert.equal(beside.seen, 0);
  // Two under, at the top of a jump (the owner's literal way: up from below, a jump to see it): none either.
  assert.equal(bodyExposure(shapes, center, { x: 3.5, y: 78 + JUMP_RISE[4], z: 0.5 }).seen, 0);
  // A block under the top at the top of a jump: the head over the centre: seen.
  assert.ok(bodyExposure(shapes, center, { x: 3.5, y: 79 + JUMP_RISE[4], z: 0.5 }).seen > 0);
  // Standing on the top beside it: the upper two rows of points (1.17 and 1.57 over the feet) see it.
  const onTop = bodyExposure(shapes, center, { x: 2.5, y: 80, z: 0.5 });
  assert.equal(onTop.seen, 18, JSON.stringify(onTop));
});

test("11f: the damage: about 25 through iron on easy uncovered at arm's length, under 1 covered (the plus one and the armour)", () => {
  const center = new Vec3(0.5, 81, 0.5);
  const open = blastDamage({ x: 3.5, y: 80, z: 0.5 }, center, 1, EASY_IRON);
  assert.ok(open > 20 && open < 30, `open ${open.toFixed(1)}`);
  const covered = blastDamage({ x: 3.5, y: 79, z: 0.5 }, center, 0, EASY_IRON);
  assert.ok(covered > 0.3 && covered < 0.5, `covered ${covered.toFixed(2)}`);
  assert.equal(blastDamage({ x: 3.5, y: 80, z: 0.5 }, center, 0.4, { difficulty: "peaceful" }), 0);
  assert.equal(blastDamage({ x: 20, y: 80, z: 0.5 }, center, 1, EASY_IRON), 0, "beyond 12");
  // On the top beside it, the two upper rows seen (18 of 45): still a heavy hit.
  const top = blastDamage({ x: 2.5, y: 80, z: 0.5 }, center, 18 / 45, EASY_IRON);
  assert.ok(top > 5, `on the top ${top.toFixed(1)}`);
});

test("11f: the pillar under a crystal: its top, radius and cage; none for a crystal not on a pillar's bedrock", () => {
  for (const r of [2, 3, 4, 5]) {
    const { at, center } = pillar(r, 85, r === 2);
    const site = crystalSite(at, center);
    assert.ok(site);
    assert.equal(site.top, 85);
    assert.equal(site.radius, r);
    assert.equal(site.bars > 0, r === 2);
    assert.deepEqual(site.bedrock, new Vec3(0, 85, 0));
  }
  const { at } = pillar(3);
  assert.equal(crystalSite(at, { x: 5.5, y: 61, z: 5.5 }), null, "on the ground");
});

test("11f: the first way's stands: beside a pillar of radius 2 or 3 in reach; none beside one of 4 (2.854 at the diagonals, over the plan's 2.85) or 5", () => {
  for (const r of [2, 3, 4, 5]) {
    const { at, center } = pillar(r);
    const site = crystalSite(at, center)!;
    const stands = besideStands(at, site);
    if (r >= 4) {
      assert.equal(stands.length, 0, `radius ${r}: the crystal is beyond the plan's reach from beside it`);
      continue;
    }
    assert.ok(stands.length > 0, `radius ${r}`);
    const box = crystalBox(center);
    for (const s of stands) {
      assert.equal(s.feet.y, 79, "a block under the top");
      assert.equal(at(s.feet)?.name, "air", "outside the pillar");
      assert.ok(reachTo(s.feet.offset(0.5, 1.62, 0.5), box) <= 2.85);
      assert.equal(s.bars.length, 0);
      assert.equal(s.foot.y, 60, "the tower from the ground");
      assert.equal(bodyExposure(shapesOf(at), center, s.feet.offset(0.5, 0, 0.5)).seen, 0);
    }
    if (r === 3) for (const s of stands) assert.ok(Math.abs(s.feet.x) >= 2 && Math.abs(s.feet.z) >= 2, `radius 3 off the axes: ${s.feet}`);
  }
});

test("11f: a caged crystal: the first way's stand mines the bars in the line from there, and the bedrock still covers the body", () => {
  const { at, center } = pillar(2, 80, true);
  const site = crystalSite(at, center)!;
  const stands = besideStands(at, site);
  assert.ok(stands.length > 0);
  const best = stands[0];
  assert.ok(best.bars.length >= 1 && best.bars.length <= 3, JSON.stringify(best.bars));
  for (const bar of best.bars) assert.equal(at(bar)?.name, "iron_bars");
  assert.equal(bodyExposure(shapesOf(at, best.bars), center, best.feet.offset(0.5, 0, 0.5)).seen, 0);
});

test("11f: the second way on a pillar of radius 3 or more: on the top 3 out, two blocks of cover, the strike in the jump with nothing seen; uncovered the same rise is seen", () => {
  for (const r of [3, 4, 5]) {
    const { at, center } = pillar(r);
    const site = crystalSite(at, center)!;
    const stands = coverStands(at, site);
    assert.equal(stands.length, 4, `radius ${r}`);
    for (const s of stands) {
      assert.equal(s.feet.y, 80);
      assert.equal(at(s.feet.offset(0, -1, 0))?.name, "obsidian");
      assert.deepEqual(s.cover.map((c) => c.y), [80, 81]);
      assert.ok(JUMP_RISE.includes(s.rise));
      const feet = s.feet.offset(0.5, s.rise, 0.5);
      assert.equal(bodyExposure(shapesOf(at, [], s.cover), center, feet).seen, 0, "covered at the strike");
      assert.ok(bodyExposure(shapesOf(at), center, feet).seen > 10, "the same place without the cover: the naked strike");
      assert.equal(s.tower.y, 80);
      assert.equal(Math.abs(s.tower.x) + Math.abs(s.tower.z), r + 1);
    }
  }
  // Radius 2: no room on the top 3 out.
  const small = pillar(2);
  assert.equal(coverStands(small.at, crystalSite(small.at, small.center)!).length, 0);
});

test("11f: a tower's foot is on the ground, not on what is left of a tower the dragon cut (a block with air under it): that stand is left", () => {
  const { w, at, center } = pillar(2);
  const site = crystalSite(at, center)!;
  const before = besideStands(at, site);
  const s0 = before[0];
  assert.deepEqual(towerFoot(at, s0.feet.offset(0, -1, 0)), new Vec3(s0.feet.x, 60, s0.feet.z));
  // A remnant 9 over the ground in that column: no foot there, the stand is left for another.
  put(w, new Vec3(s0.feet.x, 68, s0.feet.z), "cobblestone");
  assert.equal(towerFoot(at, s0.feet.offset(0, -1, 0)), null);
  const after = besideStands(at, site);
  assert.ok(after.length > 0 && !after.some((s) => s.feet.equals(s0.feet)));
  // Two blocks of it (a tower's lower part standing): its top is a foot.
  put(w, new Vec3(s0.feet.x, 67, s0.feet.z), "cobblestone");
  assert.deepEqual(towerFoot(at, s0.feet.offset(0, -1, 0)), new Vec3(s0.feet.x, 69, s0.feet.z));
});
