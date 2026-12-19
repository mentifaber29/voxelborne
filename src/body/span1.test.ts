// Round span1 (docs/phases/span1.md, ghastBridge.ts): the pure halves of the rule for a lava bridge one block wide. What a stand
// one block wide over lava is (spanStand: the bridge's cells and its end, not its shore, not a walk one wide over low ground), the
// way off a far ghast's shot along the floor (wayOffTheBurst: across the bridge's line a walk along it gets off it, along the
// bridge's line nothing does; a walk on its way gets off only by its own way over standing ground, never by a jump over a gap:
// cmp1-sonnet's), and the hit back's narrow options (ghastHitBack.ts): the look straight at a ghast below, and the
// ball's way along it clear of blocks (sentOffClear), on cmp1-haiku's tower top with its ghast's ball 2 from the eyes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { nearestOnLine } from "./fireball";
import { openSide, spanStand, walkOffTheLine, wayOffTheBurst } from "./ghastBridge";
import { aimPoint, sentOffClear } from "./ghastHitBack";

type Cell = { name: string; boundingBox: string };
const AIR: Cell = { name: "air", boundingBox: "empty" };
const LAVA: Cell = { name: "lava", boundingBox: "empty" };
const block = (name: string): Cell => ({ name, boundingBox: "block" });

/** A world of air over a lava sea at `lavaY` (down to its floor 2 below), with the blocks given. */
function world(blocks: Array<[number, number, number, string]>, lavaY: number | null = 60): (p: Vec3) => Cell {
  const set = new Map(blocks.map(([x, y, z, n]) => [`${x},${y},${z}`, n]));
  return (p) => {
    const c = p.floored();
    const n = set.get(`${c.x},${c.y},${c.z}`);
    if (n) return n === "lava" ? LAVA : n === "air" ? AIR : block(n);
    if (lavaY !== null && c.y <= lavaY && c.y > lavaY - 2) return LAVA;
    if (lavaY !== null && c.y <= lavaY - 2) return block("netherrack");
    return AIR;
  };
}

/** A shore 5 by 5 at x -5..-1 and a bridge one block wide along +x at z 0, both with their top at y 64 (feet at 65). */
function bridgeWorld(length = 6, lavaY: number | null = 60, under: Array<[number, number, number, string]> = []): (p: Vec3) => Cell {
  const blocks: Array<[number, number, number, string]> = [...under];
  for (let x = -5; x <= -1; x++) for (let z = -2; z <= 2; z++) blocks.push([x, 64, z, "netherrack"]);
  for (let x = 0; x < length; x++) blocks.push([x, 64, 0, "cobblestone"]);
  return world(blocks, lavaY);
}

test("spanStand: a bridge's cell and its end one block wide over lava; not its shore", () => {
  const at = bridgeWorld();
  const mid = spanStand(at, { x: 2.5, y: 65, z: 0.5 });
  assert.ok(mid, "the bridge's middle cell");
  assert.deepEqual(mid!.floor.toArray(), [2, 64, 0]);
  assert.deepEqual([...mid!.open].sort(), ["north", "south"]);
  const end = spanStand(at, { x: 5.5, y: 65, z: 0.5 });
  assert.ok(end, "the bridge's end");
  assert.deepEqual([...end!.open].sort(), ["east", "north", "south"]);
  assert.equal(spanStand(at, { x: -3, y: 65, z: 0 }), null, "the shore 5 wide");
  assert.equal(spanStand(at, { x: -0.6, y: 65, z: 0.5 }), null, "the shore's rim the bridge begins at");
});

test("spanStand: the body sneaking at the bridge's side, its middle over the gap, still stands on it", () => {
  const at = bridgeWorld();
  const s = spanStand(at, { x: 2.5, y: 65, z: 1.15 });
  assert.ok(s, "the floor under a corner of its box");
  assert.deepEqual(s!.floor.toArray(), [2, 64, 0]);
});

test("spanStand: a walk one block wide over low ground (2 down, no lava) is no span; over a drop of 20 or more it is", () => {
  // Ground 3 under the bridge's top, no lava: a fall a body outlives.
  const low: Array<[number, number, number, string]> = [];
  for (let x = -6; x <= 8; x++) for (let z = -4; z <= 4; z++) low.push([x, 61, z, "netherrack"]);
  assert.equal(spanStand(bridgeWorld(6, null, low), { x: 2.5, y: 65, z: 0.5 }), null);
  // Nothing under it for 30: the drop alone.
  assert.ok(spanStand(bridgeWorld(6, 30), { x: 2.5, y: 65, z: 0.5 }), "over a deadly drop");
  // A side cell with a block at the feet (a wall beside the bridge) is not open.
  const walled = world([[2, 64, 0, "cobblestone"], [1, 64, 0, "cobblestone"], [3, 64, 0, "cobblestone"], [2, 65, 1, "netherrack"]]);
  assert.equal(openSide(walled, new Vec3(2, 65, 1)), false);
  assert.equal(spanStand(walled, { x: 2.5, y: 65, z: 0.5 }), null, "one side walled: north alone open across");
});

test("spanStand: cmp1-haiku's tower top (1x1, 6 high on its bridge, the lava sea 35 below): all four sides open", () => {
  const blocks: Array<[number, number, number, string]> = [];
  for (let y = 59; y <= 65; y++) blocks.push([19, y, -30, "cobblestone"]);
  const at = world(blocks, 30);
  const s = spanStand(at, { x: 19.4, y: 66, z: -29.5 });
  assert.ok(s);
  assert.deepEqual([...s!.open].sort(), ["east", "north", "south", "west"]);
});

test("wayOffTheBurst: a shot across the bridge is walked off along it; one along the bridge's line is not", () => {
  const at = bridgeWorld(8);
  const pos = { x: 3.5, y: 65, z: 0.5 };
  // From the north, straight across the bridge at the body's middle.
  const across = { from: new Vec3(3.5, 65.9, -25), dir: new Vec3(0, 0, 1) };
  const cell = wayOffTheBurst(at, pos, across, 4);
  assert.ok(cell, "a cell 3 along the bridge");
  const m = cell!.offset(0.5, 0.9, 0.5);
  assert.ok(nearestOnLine(across.from, across.dir, m).distance >= 2.5, `${cell} off the line`);
  assert.equal(cell!.z, 0, "on the bridge itself");
  // Too little time for the 3 cells.
  assert.equal(wayOffTheBurst(at, pos, across, 1.5), null);
  // Along the bridge from the far end (the run's z9w line): no cell along it leaves the line, none aside.
  const along = { from: new Vec3(40, 65.9, 0.5), dir: new Vec3(-1, 0, 0) };
  assert.equal(wayOffTheBurst(at, pos, along, 6), null);
  // From the bridge's end next to the shore, the shore 5 wide beside the line is reached.
  const nearShore = wayOffTheBurst(at, { x: 0.5, y: 65, z: 0.5 }, { from: new Vec3(40, 65.9, 0.5), dir: new Vec3(-1, 0, 0) }, 4);
  assert.equal(nearShore, null, "the shore's cells along the line are on it; its cells aside are not straight along a side");
});

test("aimPoint: on cmp1-haiku's ball 2 from the eyes both looks, raised or straight at the ghast below, are steeper than MAX_DOWN", () => {
  const eyes = new Vec3(19.4, 66 + 1.27, -29.5);
  const centre = new Vec3(19.21, 65.79 + 0.5, -30.25);
  const ghast = new Vec3(19.47, 63.29 + 2, -34.24);
  const pitch = (q: Vec3): number => (Math.atan2(q.y - eyes.y, Math.hypot(q.x - eyes.x, q.z - eyes.z)) * 180) / Math.PI;
  const raised = aimPoint(eyes, centre, ghast);
  const straight = aimPoint(eyes, centre, ghast, -Math.PI / 2);
  for (const p of [raised, straight]) for (const axis of ["x", "y", "z"] as const) assert.ok(Math.abs(p[axis] - centre[axis]) <= 0.5 + 1e-9, `in the box on ${axis}: ${p}`);
  // The line's hit back refuses a swing along either (MAX_DOWN 20): at this ball it never swings; downClear is what lets it.
  assert.ok(pitch(raised) < -20, `raised: ${pitch(raised)}`);
  assert.ok(pitch(straight) < -20, `straight: ${pitch(straight)}`);
});

test("sentOffClear: cmp1-haiku's ball sent off from its tower top at its ghast below meets no block; one sent into the tower does", () => {
  const blocks: Array<[number, number, number, string]> = [];
  for (let y = 59; y <= 65; y++) blocks.push([19, y, -30, "cobblestone"]);
  const at = world(blocks, 30);
  const eyes = new Vec3(19.4, 66 + 1.27, -29.5);
  const feet = new Vec3(19.21, 65.79, -30.25);
  const ghast = new Vec3(19.47, 63.29 + 2, -34.24);
  const aim = aimPoint(eyes, feet.offset(0, 0.5, 0), ghast, -Math.PI / 2);
  const look = aim.minus(eyes);
  assert.ok(sentOffClear(at, feet, look), "off the tower's side, down at the ghast");
  // Along that look the ball meets the ghast's box (4 wide, its feet at 63.29): the ghast is hit by its own ball.
  const d = look.normalize();
  const t = (-32.24 - (feet.z)) / d.z;
  const y = feet.y + 0.5 + d.y * t;
  assert.ok(y >= 63.29 && y <= 67.29, `at the ghast's near face y ${y.toFixed(2)}`);
  // A look back toward the tower's top (east and down) meets its block.
  assert.equal(sentOffClear(at, feet, new Vec3(0.3, -0.6, 1)), false);
});

test("walkOffTheLine: a walk along the bridge leaves a shot across it; one along its line does not; one into a jump over a gap does not", () => {
  const at = bridgeWorld(8);
  const across = { from: new Vec3(3.5, 65.9, -25), dir: new Vec3(0, 0, 1) };
  // Walking west (back to the shore) at a walk's pace with 0.8 s left: 3.4 blocks, off the line after 2.5.
  assert.equal(walkOffTheLine(at, { x: 3.5, y: 65, z: 0.5 }, { x: -1, y: 0, z: 0 }, across, 3.4), true);
  // With 1.5 blocks of it left: still on the line.
  assert.equal(walkOffTheLine(at, { x: 3.5, y: 65, z: 0.5 }, { x: -1, y: 0, z: 0 }, across, 1.5), false);
  // Along the bridge's line: never off it.
  const along = { from: new Vec3(40, 65.9, 0.5), dir: new Vec3(-1, 0, 0) };
  assert.equal(walkOffTheLine(at, { x: 3.5, y: 65, z: 0.5 }, { x: -1, y: 0, z: 0 }, along, 6), false);
  // cmp1-sonnet: the bridge ends at x 5, a gap at x 6, a ledge one higher from x 7; the walk east toward the jump, the shot from
  // the north-east at the jump: the gap comes before the walk is off the line.
  const gap = world([
    ...Array.from({ length: 6 }, (_, x) => [x, 64, 0, "cobblestone"] as [number, number, number, string]),
    ...Array.from({ length: 4 }, (_, k) => [7 + k, 65, 0, "netherrack"] as [number, number, number, string]),
    ...Array.from({ length: 4 }, (_, k) => [7 + k, 64, 0, "netherrack"] as [number, number, number, string])
  ]);
  const ne = { from: new Vec3(20, 66.3, -14), dir: new Vec3(6.3 - 20, 0, 0.5 + 14).normalize() };
  assert.equal(walkOffTheLine(gap, { x: 4, y: 65, z: 0.5 }, { x: 1, y: 0, z: 0 }, ne, 3), false, "the gap first");
  // Standing still is no walk.
  assert.equal(walkOffTheLine(at, { x: 3.5, y: 65, z: 0.5 }, { x: 0, y: 0, z: 0 }, across, 6), false);
});
