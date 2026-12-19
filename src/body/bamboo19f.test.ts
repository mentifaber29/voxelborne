// Round 19f (docs/phases/19f.md): bamboo as the game has it, without a server. The stalk's offset (the game's XZ offset of its
// column), its post read from a world (the shape knob), and the sight of it (the sight knob), line against fix.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { Movements } from "mineflayer-pathfinder";
import { STALK_MAX, STALK_MIN, bambooKnobs, installBambooShapes, noStandOnStalks, standsOnStalk, stalkBox, stalkMiddle, xzOffset } from "./bamboo";
import { blockSight } from "./vanilla";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
const registry = require("minecraft-data")("1.21.11");
/* eslint-enable @typescript-eslint/no-require-imports */

type SyncWorld = Bot["world"] & { setColumn: (x: number, z: number, c: unknown) => void; setBlockStateId: (p: Vec3, id: number) => void };

/** A world in memory round (x, z): chunks from cx-1 to cx+1, grass at y 63, the cells `set` names. */
function world(x: number, z: number, set: Array<[number, number, number, string]>): SyncWorld {
  installBambooShapes();
  const w = new WorldFor(null).sync as SyncWorld;
  const cx = Math.floor(x / 16);
  const cz = Math.floor(z / 16);
  for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) w.setColumn(i, j, new ChunkFor({ minY: -64, worldHeight: 384 }));
  for (let i = x - 4; i <= x + 4; i++) for (let j = z - 4; j <= z + 4; j++) w.setBlockStateId(new Vec3(i, 63, j), BlockFor.fromProperties("grass_block", { snowy: false }, 0).stateId);
  for (const [bx, by, bz, name] of set) w.setBlockStateId(new Vec3(bx, by, bz), BlockFor.fromProperties(name, name === "bamboo" ? { age: 0, leaves: "none", stage: 0 } : {}, 0).stateId);
  return w;
}

function withKnobs<T>(on: boolean, f: () => T): T {
  const was = { ...bambooKnobs };
  bambooKnobs.shape = on;
  bambooKnobs.sight = on;
  bambooKnobs.floor = on;
  try {
    return f();
  } finally {
    Object.assign(bambooKnobs, was);
  }
}

test("19f: the column (0, 0) has the offset minecraft-data's bamboo box was made with (-0.25, -0.25): 0.15625 to 0.34375", () => {
  assert.deepEqual(xzOffset(0, 0), { dx: -0.25, dz: -0.25 });
  const ids = registry.blockCollisionShapes.blocks.bamboo as number[];
  for (const id of new Set(ids)) assert.deepEqual(registry.blockCollisionShapes.shapes[id], [stalkBox(0, 0)]);
  assert.equal(STALK_MAX - STALK_MIN, 3 / 16, "the post 3/16 across");
});

test("19f: the offsets are the game's 16 steps from -0.25 to 0.25, each about as often, across x and z alike", () => {
  const seen = new Map<number, number>();
  for (let x = -100; x < 100; x++) {
    for (let z = -100; z < 100; z++) {
      const { dx, dz } = xzOffset(x, z);
      for (const d of [dx, dz]) {
        const step = Math.round((d / 0.5 + 0.5) * 15);
        assert.ok(Math.abs(((step / 15) - 0.5) * 0.5 - d) < 1e-6, `${d} is a step`);
        seen.set(step, (seen.get(step) ?? 0) + 1);
      }
    }
  }
  assert.equal(seen.size, 16);
  for (const n of seen.values()) assert.ok(n > 4000 && n < 6000, `${n} of 80000`);
});

test("19f: the posts the probe on server 5 walked into (24 of 24 stopped at the face this gives, none put back; the line 5 of 24)", () => {
  // The sky arena's stalks (bamboo19f.itest.ts probe), their offsets in sixtieths (the steps are 1/30 apart, -15/60 to 15/60): the
  // server's own place of each post, as the probe met it. The line's box has every one at (-15, -15).
  const probed: Array<[number, number, number, number]> = [
    [8191, 8192, -1, 13], [8191, 8206, 11, 7], [8195, 8192, 3, 5], [8195, 8206, -13, -3], [8199, 8192, -5, 13], [8199, 8206, 1, 5],
    [8203, 8192, -3, -9], [8203, 8206, 1, -13], [8207, 8192, -9, -15], [8207, 8206, 3, 3], [8210, 8192, 5, 1], [8210, 8206, 15, -13]
  ];
  for (const [x, z, dx, dz] of probed) {
    const o = xzOffset(x, z);
    assert.equal(Math.round(o.dx * 60), dx, `${x},${z} across x`);
    assert.equal(Math.round(o.dz * 60), dz, `${x},${z} across z`);
  }
});

test("19f: z19d-s5's stalk at (-5971, 66, 10384): its post from x -5970.71, the bot's box at x -5971.0 flush against it (the run's stand)", () => {
  const { dx, dz } = xzOffset(-5971, 10384);
  const box = stalkBox(-5971, 10384);
  assert.ok(Math.abs(-5971 + box[0] - -5970.7104) < 1e-3, String(-5971 + box[0]));
  assert.equal(dz, 0.25);
  assert.ok(dx < -0.1 && dx > -0.12);
  // The line's post (the corner's) lies at z 10384.16 to 10384.34: the box (z 10384.6 to 10385.2) clear of it, so the client walked
  // on east where the server's post stood.
  assert.ok(10384 + 0.34375 < 10384.9 - 0.3);
});

test("19f: a bamboo block read from the world carries its post where its column has it (the shape knob); off, the corner's", () => {
  const at = new Vec3(-5966, 64, 10386);
  const w = world(at.x, at.z, [[at.x, 64, at.z, "bamboo"]]);
  withKnobs(true, () => {
    const b = w.getBlock(at) as unknown as { name: string; shapes: number[][] };
    assert.equal(b.name, "bamboo");
    assert.deepEqual(b.shapes, [stalkBox(at.x, at.z)]);
    assert.notDeepEqual(b.shapes, [stalkBox(0, 0)]);
  });
  withKnobs(false, () => {
    const b = w.getBlock(at) as unknown as { shapes: number[][] };
    assert.deepEqual(b.shapes, [stalkBox(0, 0)]);
  });
  // The registry's own box untouched (every Block shares it).
  const id = (registry.blockCollisionShapes.blocks.bamboo as number[])[0];
  assert.deepEqual(registry.blockCollisionShapes.shapes[id], [stalkBox(0, 0)]);
  // Other blocks as before.
  const grass = w.getBlock(new Vec3(at.x, 63, at.z)) as unknown as { shapes: number[][] };
  assert.deepEqual(grass.shapes, [[0, 0, 0, 1, 1, 1]]);
});

test("19f: a stalk in plain view beside the eyes: the line sees no face of its cell; the fix sees its post", () => {
  const at = new Vec3(-5964, 64, 10386);
  const w = world(at.x, at.z, [[at.x, 64, at.z, "bamboo"], [at.x, 65, at.z, "bamboo"]]);
  // The bot one cell west on the grass, facing it (the walk's dig of the stalk in its way).
  const eye = new Vec3(at.x - 0.7, 64 + 1.62, at.z + 0.5);
  withKnobs(false, () => {
    const seen = blockSight(w, eye, at);
    assert.ok("why" in seen, JSON.stringify(seen));
    // The cell's face points: none on the post, and the stalk's own cell over it (its post in the corner) meets the rest.
    assert.match((seen as { why: string }).why, /no face of it can be seen|bamboo at \(-5964, 65, 10386\) is in the way/);
  });
  withKnobs(true, () => {
    const seen = blockSight(w, eye, at);
    assert.ok("sight" in seen, JSON.stringify(seen));
    const s = (seen as { sight: { point: Vec3; distance: number } }).sight;
    const box = stalkBox(at.x, at.z);
    assert.ok(s.point.x >= at.x + box[0] - 1e-6 && s.point.x <= at.x + box[3] + 1e-6, `the point on the post: ${s.point}`);
    // The head's cell too (the walk digs the head's first).
    assert.ok("sight" in blockSight(w, eye, at.offset(0, 1, 0)));
  });
});

test("19f: a stalk behind another in the ray: the near one is in the way (the crosshair meets it first), out of reach is said", () => {
  const at = new Vec3(-5964, 64, 10386);
  const w = world(at.x, at.z, [[at.x, 64, at.z, "bamboo"], [at.x + 1, 64, at.z, "bamboo"]]);
  withKnobs(true, () => {
    const near = stalkMiddle(at);
    const far = stalkMiddle(at.offset(1, 0, 0));
    // The eyes on the line through both posts' middles, west of the near one, at their middles' height (the posts are 3/16 across:
    // a ray through both middles meets the near one first).
    const dir = new Vec3(far.x - near.x, 0, far.z - near.z).normalize();
    const eye = new Vec3(near.x - dir.x * 1.2, 64.5, near.z - dir.z * 1.2);
    const behind = blockSight(w, eye, at.offset(1, 0, 0));
    assert.ok("why" in behind, JSON.stringify(behind));
    assert.match((behind as { why: string }).why, /bamboo at \(-5964, 64, 10386\) is in the way of its stalk/);
    const away = blockSight(w, new Vec3(at.x - 6, 65.62, at.z + 0.5), at);
    assert.ok("why" in away);
    assert.match((away as { why: string }).why, /beyond the 4.5 a player reaches/);
  });
});

/** The plugin's Movements over an in-memory world, with what its moves read (as cobweb8y.test.ts's planner bot). */
function plannerMovements(w: SyncWorld): Movements {
  const bot = {
    world: w,
    registry,
    version: "1.21.11",
    entity: { id: 1, position: new Vec3(0, 0, 0), effects: {}, onGround: true },
    entities: {},
    game: { minY: -64, height: 384, dimension: "minecraft:overworld" },
    inventory: { items: () => [], slots: [] },
    blockAt: (p: Vec3) => w.getBlock(p),
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => null, isMoving: () => false }
  } as unknown as Bot;
  const m = new Movements(bot);
  m.canDig = true;
  m.allowParkour = true;
  m.allow1by1towers = false;
  noStandOnStalks(bot, m);
  return m;
}

test("19f: the floor knob takes out the plugin's moves that stand the bot on a stalk; a stalk in the way is still cut and walked into", () => {
  // The slope's case (bamboo19f.itest.ts): a stalk 2 high beside the bot, its top cut, the bot jumped onto the rest.
  const w = world(0, 0, [[1, 64, 0, "bamboo"], [1, 65, 0, "bamboo"], [0, 64, 1, "bamboo"]]);
  const m = plannerMovements(w);
  const from = { x: 0, y: 64, z: 0, remainingBlocks: 0, cost: 0, toBreak: [], toPlace: [] };
  const moves = (): Array<{ x: number; y: number; z: number; toBreak: Vec3[] }> => (m as unknown as { getNeighbors(n: unknown): Array<{ x: number; y: number; z: number; toBreak: Vec3[] }> }).getNeighbors(from);
  const onStalk = (list: Array<{ x: number; y: number; z: number }>): string[] => list.filter((n) => standsOnStalk((p) => w.getBlock(p)?.name === "bamboo", n)).map((n) => `${n.x},${n.y},${n.z}`);
  withKnobs(false, () => {
    assert.ok(onStalk(moves()).length > 0, "the line plans a stand on a stalk (the jump onto the 1-high one, its top cut)");
  });
  withKnobs(true, () => {
    const list = moves();
    assert.deepEqual(onStalk(list), []);
    const into = list.find((n) => n.x === 1 && n.y === 64 && n.z === 0);
    assert.ok(into, "the move into the stalk's cell stays");
    assert.ok(into!.toBreak.some((b) => b.x === 1 && b.y === 64 && b.z === 0), "with the stalk cut at the feet");
    assert.ok(list.some((n) => n.x === -1 && n.y === 64 && n.z === 0), "the open ground's moves as before");
  });
});
