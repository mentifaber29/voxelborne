// 9o: z9i-s3's death (the line b2dd79b, 145.3 min) at a bucket-cast frame by a lava lake, on the site's own
// blocks (fixtures/sites/9o-z9i-cast.json.gz, read from server 3's world after the death) and on cases built here.
// Out of the lava onto the obsidian at the frame's corner, the walk "clear of the pool's edge" steered straight at
// a footing two cells off; the line passed the frame's side block at the feet by its corner, the box met it and
// slid along its face east over two cells of the lake.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { clearFooting, planWays, wallOnTheLine } from "./lavaEscape";
import type { CellInfo, Lookup } from "./lavaFlow";
import { readSite, siteLookup } from "./testing/siteFixture";

const site = siteLookup(readSite("9o-z9i-cast"));
const SITE: Lookup = (p) => site(p) as CellInfo | null;
/** The cell the escape stepped out onto (its floor the obsidian at the lake's edge), and the frame's side block. */
const OUT = new Vec3(-5799, -54, -11023);
const SIDE = new Vec3(-5798, -54, -11024);

const EMPTY = new Set(["air", "cave_air", "lava", "water"]);
function world(cells: Record<string, string>, fill = "air"): Lookup {
  return (p: Vec3): CellInfo => {
    const name = cells[`${p.x},${p.y},${p.z}`] ?? (p.y < 0 ? "stone" : fill);
    return { name, boundingBox: EMPTY.has(name) ? "empty" : "block" };
  };
}

test("9o: the site as the death left it: in the lava where the escape began, the step onto the obsidian at the frame's corner comes first (the run's way)", () => {
  assert.equal(SITE(SIDE)?.name, "obsidian");
  assert.equal(SITE(OUT.offset(0, -1, 0))?.name, "obsidian");
  for (const c of [new Vec3(-5798, -55, -11023), new Vec3(-5797, -55, -11023)]) assert.equal(SITE(c)?.name, "lava", `${c}`);
  const ways = planWays(SITE, new Vec3(-5798, -55, -11022), { blocks: true, maxPillar: 3, digMs: () => 750, dimension: "overworld" });
  assert.equal(ways[0].kind, "step");
  assert.deepEqual(ways[0].kind === "step" ? ways[0].target : null, OUT);
});

test("9o: out on the obsidian, the walk clear of the pool's edge goes to no footing whose line the box meets the frame's side on (z9i-s3)", () => {
  // Where the run's walk went: from the cell's middle, (-5797, -54, -11025), its line past the side block's corner.
  const from = new Vec3(-5798.5, -54, -11022.5);
  const target = new Vec3(-5797, -54, -11025);
  assert.deepEqual(wallOnTheLine(SITE, from, target.offset(0.5, 0, 0.5), -54), SIDE);
  // From every spot of the cell the box can stand on (a step out ends within 0.2 of the middle, a little more with
  // the walk's way on): a footing with a line clear of blocks, or none (stay).
  let stays = 0;
  for (let x = -5798.79; x <= -5798.21; x += 0.04) {
    for (let z = -11022.79; z <= -11022.21; z += 0.04) {
      const p = new Vec3(x, -54, z);
      const clear = clearFooting(SITE, OUT, p, "overworld", 3);
      if (!clear) {
        stays++;
        continue;
      }
      assert.equal(wallOnTheLine(SITE, p, clear.cell.offset(0.5, 0, 0.5), -54), null, `from ${p}: ${clear.cell}`);
    }
  }
  assert.ok(stays > 0);
});

test("9o: the box's way: a block it meets by a corner, at the feet or the head; none beside a line parallel to it, and none in a step up", () => {
  // A level walk from (0.5, 0.5) to (2.5, -1.5) past a block at (1, 0, -1): the box meets its corner.
  const corner = world({ "1,0,-1": "obsidian" });
  assert.deepEqual(wallOnTheLine(corner, { x: 0.5, y: 0, z: 0.5 }, { x: 2.5, y: 0, z: -1.5 }, 0), new Vec3(1, 0, -1));
  // The same block at the head's height.
  const head = world({ "1,1,-1": "obsidian" });
  assert.deepEqual(wallOnTheLine(head, { x: 0.5, y: 0, z: 0.5 }, { x: 2.5, y: 0, z: -1.5 }, 0), new Vec3(1, 1, -1));
  // A walk along a wall, the box 0.2 from its face: no meeting.
  const wall = world({ "0,0,-1": "stone", "1,0,-1": "stone", "2,0,-1": "stone", "3,0,-1": "stone" });
  assert.equal(wallOnTheLine(wall, { x: 0.5, y: 0, z: 0.5 }, { x: 3.5, y: 0, z: 0.5 }, 0), null);
  // A box flush with the wall's face (0.3 off it) walking along it: no meeting either.
  assert.equal(wallOnTheLine(wall, { x: 0.5, y: 0, z: 0.3 }, { x: 3.5, y: 0, z: 0.3 }, 0), null);
  // A step up onto a block (the target one up, level 1): the block under the target is no wall.
  const step = world({ "1,0,0": "stone" });
  assert.equal(wallOnTheLine(step, { x: 0.5, y: 0, z: 0.5 }, { x: 1.5, y: 1, z: 0.5 }, 1), null);
  // A block two high in the way is.
  const high = world({ "1,0,0": "stone", "1,1,0": "stone" });
  assert.deepEqual(wallOnTheLine(high, { x: 0.5, y: 0, z: 0.5 }, { x: 2.5, y: 1, z: 0.5 }, 1), new Vec3(1, 1, 0));
});
