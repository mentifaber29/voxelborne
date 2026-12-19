// Round drip1 (docs/phases/drip1.md), without a server. Part 2: a pointed dripstone's boxes where its column's offset puts them
// (dripstone.ts), against minecraft-data's and against the places pc2-04's recording has the server holding the bot; the client's
// own physics at the third of them, line against fix. Part 1: the zombie kind's window (shield.ts plainWindow) with a zombie at
// hand that never swings, as pc2-04's last minute had it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { DRIP_MAX_OFFSET, dripOffset, dripShapes, dripstoneKnobs, installDripstoneShapes } from "./dripstone";
import { SWUNG_WITHIN, plainQuietKnobs, plainWindow } from "./shield";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
const registry = require("minecraft-data")("1.21.11");
const { Physics, PlayerState } = require("prismarine-physics");
/* eslint-enable @typescript-eslint/no-require-imports */

type SyncWorld = { getBlock(p: Vec3): { name: string; shapes: number[][] } | null; setColumn: (x: number, z: number, c: unknown) => void; setBlockStateId: (p: Vec3, id: number) => void };

const DRIP = (thickness: string, dir = "up"): number => BlockFor.fromString(`minecraft:pointed_dripstone[thickness=${thickness},vertical_direction=${dir},waterlogged=false]`, 0).stateId;

/** A world in memory round (x, z): stone at y `floor` - 1 over 9 by 9, the cells `set` names (state ids). */
function world(x: number, z: number, floor: number, set: Array<[number, number, number, number]>): SyncWorld {
  installDripstoneShapes();
  const w = new WorldFor(null).sync as SyncWorld;
  const cx = Math.floor(x / 16);
  const cz = Math.floor(z / 16);
  for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) w.setColumn(i, j, new ChunkFor({ minY: -64, worldHeight: 384 }));
  for (let i = x - 4; i <= x + 4; i++) for (let j = z - 4; j <= z + 4; j++) w.setBlockStateId(new Vec3(i, floor - 1, j), registry.blocksByName.stone.defaultState);
  for (const [bx, by, bz, id] of set) w.setBlockStateId(new Vec3(bx, by, bz), id);
  return w;
}

function withShape<T>(on: boolean, f: () => T): T {
  const was = dripstoneKnobs.shape;
  dripstoneKnobs.shape = on;
  try {
    return f();
  } finally {
    dripstoneKnobs.shape = was;
  }
}

test("drip1: minecraft-data's dripstone boxes are the ones at (0, 0, 0), offset -0.125 both ways: there the shapes stay as they are", () => {
  assert.deepEqual(dripOffset(0, 0), { dx: -DRIP_MAX_OFFSET, dz: -DRIP_MAX_OFFSET });
  const ids = new Set(registry.blockCollisionShapes.blocks.pointed_dripstone as number[]);
  assert.equal(ids.size, 20, "one shape a state: 5 thicknesses, up and down, waterlogged or not");
  for (const id of ids) {
    const shapes = registry.blockCollisionShapes.shapes[id] as number[][];
    assert.deepEqual(dripShapes(shapes, 0, 0), shapes);
    // Every box's middle 0.375 across both: the game's (the cell's middle) moved by -0.125.
    for (const s of shapes) {
      assert.equal((s[0] + s[3]) / 2, 0.375);
      assert.equal((s[2] + s[5]) / 2, 0.375);
    }
  }
});

test("drip1: the offsets are the XZ steps clamped to 0.125 (pointed dripstone's max): a quarter of each axis at either bound", () => {
  let atBound = 0;
  let n = 0;
  for (let x = -60; x < 60; x++) {
    for (let z = -60; z < 60; z++) {
      const { dx, dz } = dripOffset(x, z);
      for (const d of [dx, dz]) {
        assert.ok(Math.abs(d) <= DRIP_MAX_OFFSET + 1e-9);
        if (Math.abs(Math.abs(d) - DRIP_MAX_OFFSET) < 1e-9) atBound++;
        n++;
      }
    }
  }
  // Steps 0 to 3 and 12 to 15 of 16 (-0.25 to -0.15, 0.15 to 0.25) clamp: half of all, a quarter on each side.
  assert.ok(atBound / n > 0.45 && atBound / n < 0.55, `${atBound} of ${n}`);
});

test("drip1: where pc2-04's recording has the server holding the bot, the box this gives ends within 0.013 of the bot's (the data's 0.25 off)", () => {
  // [column of the stalagmite, its state, the bot's place the server held (its 201, 487 and 197 position packets), the axis and
  // the side the bot pressed from]
  const held: Array<{ at: [number, number, number]; thickness: string; bot: [number, number, number]; axis: "x" | "z" }> = [
    { at: [524, 16, 434], thickness: "tip", bot: [524.292, 16.302, 435.117], axis: "z" },
    { at: [536, 13, 416], thickness: "tip", bot: [537.113, 13.0, 416.099], axis: "x" },
    { at: [543, 7, 404], thickness: "base", bot: [544.303, 7.0, 404.604], axis: "x" }
  ];
  for (const h of held) {
    const data = BlockFor.fromString(`minecraft:pointed_dripstone[thickness=${h.thickness},vertical_direction=up,waterlogged=false]`, 0).shapes as number[][];
    const fixed = dripShapes(data, h.at[0], h.at[2]);
    const i = h.axis === "x" ? 3 : 5;
    const cell = h.axis === "x" ? h.at[0] : h.at[2];
    const botMin = (h.axis === "x" ? h.bot[0] : h.bot[2]) - 0.3;
    const gameFace = cell + fixed[0][i];
    const dataFace = cell + data[0][i];
    assert.ok(botMin - gameFace >= -1e-6 && botMin - gameFace < 0.013, `${h.at}: the bot's box from ${botMin}, the game's box to ${gameFace}`);
    assert.ok(botMin - dataFace > 0.24, `${h.at}: the data's box to ${dataFace}, ${(botMin - dataFace).toFixed(3)} clear`);
  }
});

test("drip1: a pointed dripstone read from the world carries the boxes of its column (the shape knob); off, minecraft-data's", () => {
  const at = new Vec3(543, 7, 404);
  const w = world(at.x, at.z, 7, [[543, 7, 404, DRIP("base")], [543, 8, 404, DRIP("frustum")], [543, 9, 404, DRIP("tip")]]);
  const data = BlockFor.fromString("minecraft:pointed_dripstone[thickness=base,vertical_direction=up,waterlogged=false]", 0).shapes as number[][];
  withShape(true, () => {
    const b = w.getBlock(at);
    assert.equal(b?.name, "pointed_dripstone");
    assert.deepEqual(b?.shapes, [[0.25, 0, 0, 1, 1, 0.75]]);
  });
  withShape(false, () => assert.deepEqual(w.getBlock(at)?.shapes, data));
  // The registry's own boxes untouched (every Block of the state shares them), other blocks as before.
  assert.deepEqual(BlockFor.fromString("minecraft:pointed_dripstone[thickness=base,vertical_direction=up,waterlogged=false]", 0).shapes, [[0, 0, 0, 0.75, 1, 0.75]]);
  assert.deepEqual(w.getBlock(new Vec3(544, 6, 404))?.shapes, [[0, 0, 0, 1, 1, 1]]);
});

/** The client's physics (prismarine-physics, the bot's own) from `from`, the keys pressed `ticks` ticks facing `yaw`: where it ends. */
function walk(w: SyncWorld, from: Vec3, yaw: number, ticks: number): Vec3 {
  const physics = Physics(registry, w);
  const bot = {
    version: "1.21.11",
    entity: { position: from.clone(), velocity: new Vec3(0, 0, 0), onGround: true, isInWater: false, isInLava: false, isInWeb: false, isCollidedHorizontally: false, isCollidedVertically: true, elytraFlying: false, yaw, pitch: 0, effects: {}, attributes: {} },
    jumpTicks: 0,
    jumpQueued: false,
    fireworkRocketDuration: 0,
    inventory: { slots: [] }
  };
  const control = { forward: true, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };
  const state = new PlayerState(bot, control);
  for (let i = 0; i < ticks; i++) physics.simulatePlayer(state, w);
  return state.pos;
}

test("drip1: pc2-04's stand at 3484 s, walked west in the client's physics: the line goes 0.25 into the stalagmite the game has, the fix stops at it", () => {
  const w = world(544, 404, 7, [[543, 7, 404, DRIP("base")], [543, 8, 404, DRIP("frustum")], [543, 9, 404, DRIP("tip")]]);
  // Mineflayer's yaw: 0 faces north (-z), pi / 2 west (-x).
  const from = new Vec3(544.6, 7, 404.6);
  const line = withShape(false, () => walk(w, from, Math.PI / 2, 20));
  const fix = withShape(true, () => walk(w, from, Math.PI / 2, 20));
  // The game's box ends at x 544.0: a box whose west side is under that meets it, and the server puts the bot back.
  assert.ok(line.x - 0.3 < 543.76, `the line's box from ${line.x - 0.3}`);
  assert.ok(Math.abs(fix.x - 0.3 - 544.0) < 0.01, `the fix's box from ${fix.x - 0.3}`);
});

test("drip1: plainWindow with pc2-04's ledge zombie (never swung, 1.5 across, 1 up): the line keeps the shield up for good, the fix after 3 s in its reach", () => {
  const now = 100_000;
  const fought = { across: 0.6, dy: 0, swung: now - 100, near: now - 20_000 };
  const ledge = { across: 1.47, dy: 1, swung: 0, near: now - 20_000 };
  assert.equal(plainWindow([fought, ledge], now, false), false, "the line: within its reach, never seen to swing");
  assert.equal(plainWindow([fought, ledge], now, true), true, "the fix: 20 s within its reach without a swing");
  assert.equal(plainWindow([fought, { ...ledge, near: now - 2500 }], now, true), false, "2.5 s in its reach: not yet");
  assert.equal(plainWindow([fought, { ...ledge, near: now - 3100 }], now, true), true, "3.1 s");
  assert.equal(plainWindow([fought, { ...ledge, swung: now - 2000 }], now, true), false, "it swung 2 s ago: within its reach");
  assert.equal(plainWindow([fought, { ...ledge, swung: now - SWUNG_WITHIN + 100 }], now, true), true, "it just swung: its next blow a second off");
  assert.equal(plainWindow([fought, { ...ledge, near: undefined }], now, true), false, "not known since when: as before");
  // The one fought due its blow: the shield up whatever the others do (the fought one's own quiet is the caller's rule).
  assert.equal(plainWindow([{ ...fought, swung: now - 900 }, ledge], now, true), false);
  // The knob's default is on; DRIP1=off the line.
  assert.equal(plainQuietKnobs.others, (process.env.DRIP1 ?? "on").trim().toLowerCase() !== "off");
});

test("drip1: plainWindow's 7s cases with no time in reach given are as before, with the knob on or off", () => {
  const now = 50_000;
  for (const on of [false, true]) {
    assert.equal(plainWindow([{ across: 1.2, dy: 0, swung: now - 100 }], now, on), true);
    assert.equal(plainWindow([{ across: 1.2, dy: 0, swung: now - 900 }], now, on), false);
    assert.equal(plainWindow([{ across: 1.2, dy: 0, swung: 0 }], now, on), false);
    assert.equal(plainWindow([{ across: 2.6, dy: 0, swung: 0 }], now, on), true);
    assert.equal(plainWindow([{ across: 1, dy: -2, swung: 0 }], now, on), true);
    assert.equal(plainWindow([{ across: 1, dy: 1.8, swung: 0 }], now, on), true);
    assert.equal(plainWindow([{ across: 1.2, dy: 0, swung: now - 100 }, { across: 1.4, dy: 0, swung: now - 900 }], now, on), false);
  }
});
