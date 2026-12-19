// A Nether portal's frame is not dug (frame1, portalFrame.ts): what a frame is (the game's rule for a portal that
// lights), which of its obsidian is kept, and what is dug as before (a corner, a ring with a gap, any other obsidian).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { portalFrameBreakCost, portalFrameKnobs, portalFrameOf, portalFrameRefusal } from "./portalFrame";

type World = Map<string, string>;
const key = (c: Vec3Like): string => `${c.x},${c.y},${c.z}`;
const lookup = (w: World) => (c: Vec3Like): { name: string } => ({ name: w.get(key(c)) ?? "air" });
const botOf = (w: World): object => ({ blockAt: (p: Vec3Like) => ({ name: w.get(key(p)) ?? "air" }) });

/**
 * A frame as the game builds one: the inside `width` by `height` from `inside` along `axis`, obsidian all round it,
 * the corners too; `fill` in the inside (the portal's blocks, or nothing).
 */
function frame(w: World, inside: Vec3Like, axis: "x" | "z", width = 2, height = 3, fill: string | null = "nether_portal"): World {
  const at = (a: number, up: number): Vec3Like => ({ x: inside.x + (axis === "x" ? a : 0), y: inside.y + up, z: inside.z + (axis === "z" ? a : 0) });
  for (let a = -1; a <= width; a++) {
    for (let up = -1; up <= height; up++) {
      const edge = a === -1 || a === width || up === -1 || up === height;
      if (edge) w.set(key(at(a, up)), "obsidian");
      else if (fill) w.set(key(at(a, up)), fill);
    }
  }
  return w;
}

test("a lit portal: the blocks under, over and beside its inside are its frame, along x and along z; the corners are not", () => {
  for (const axis of ["x", "z"] as const) {
    const inside = { x: 10, y: 64, z: -5 };
    const w = frame(new Map(), inside, axis);
    const at = (a: number, up: number): Vec3Like => ({ x: inside.x + (axis === "x" ? a : 0), y: inside.y + up, z: inside.z + (axis === "z" ? a : 0) });
    const kept = [at(0, -1), at(1, -1), at(0, 3), at(1, 3), at(-1, 0), at(-1, 1), at(-1, 2), at(2, 0), at(2, 1), at(2, 2)];
    for (const c of kept) {
      const f = portalFrameOf(lookup(w), c);
      assert.ok(f, `${axis}: ${key(c)} is a frame block`);
      assert.deepEqual({ axis: f.axis, inside: f.inside, width: f.width, height: f.height, lit: f.lit }, { axis, inside, width: 2, height: 3, lit: true });
    }
    for (const c of [at(-1, -1), at(2, -1), at(-1, 3), at(2, 3)]) assert.equal(portalFrameOf(lookup(w), c), null, `${axis}: the corner ${key(c)} is no frame block`);
    // Not obsidian, and obsidian that is not at the frame.
    assert.equal(portalFrameOf(lookup(w), at(0, 0)), null, "a portal block is no frame block");
    w.set("30,64,30", "obsidian");
    assert.equal(portalFrameOf(lookup(w), { x: 30, y: 64, z: 30 }), null, "obsidian on its own");
  }
});

test("benny1's run 18: the bottom row's block over the pillar's column is kept; with netherrack in its place no frame is left", () => {
  // The run's portal: the plane x = 4, the inside z -71 and -70, y 98 to 100.
  const w = frame(new Map(), { x: 4, y: 98, z: -71 }, "z");
  const dug = { x: 4, y: 97, z: -70 };
  const words = portalFrameRefusal(botOf(w), dug);
  assert.match(words ?? "", /^obsidian at \(4, 97, -70\) is a block of the Nether portal whose inside begins at \(4, 98, -71\): a frame is never dug/);
  // As the run left it: the block gone, the portal out, netherrack where it was and in the opening.
  w.set(key(dug), "netherrack");
  for (const [k, name] of [...w]) if (name === "nether_portal") w.set(k, "air");
  w.set("4,98,-70", "netherrack");
  for (const [k, name] of [...w]) {
    if (name !== "obsidian") continue;
    const [x, y, z] = k.split(",").map(Number);
    assert.equal(portalFrameRefusal(botOf(w), { x, y, z }), null, `${k}: a ring with a gap is no frame`);
  }
});

test("a frame that is out but whole is kept (fire in it too); a gap, a block in the inside or a wrong size make it no frame", () => {
  const inside = { x: 0, y: 70, z: 0 };
  const side = { x: -1, y: 71, z: 0 };
  const out = frame(new Map(), inside, "x", 2, 3, null);
  const f = portalFrameOf(lookup(out), side);
  assert.ok(f && !f.lit, "whole and out");
  assert.match(portalFrameRefusal(botOf(out), side) ?? "", /is a block of the Nether portal's frame \(out, whole: flint and steel light it\)/);
  out.set("0,70,0", "fire");
  assert.ok(portalFrameOf(lookup(out), side), "fire in the inside is nothing in the frame's way");

  const gap = frame(new Map(), inside, "x", 2, 3, null);
  gap.set("1,73,0", "air");
  assert.equal(portalFrameOf(lookup(gap), side), null, "a block of the top row missing");
  const blocked = frame(new Map(), inside, "x", 2, 3, null);
  blocked.set("1,71,0", "netherrack");
  assert.equal(portalFrameOf(lookup(blocked), side), null, "a block in the inside");
  const noSide = frame(new Map(), inside, "x", 2, 3, null);
  noSide.set("2,72,0", "crying_obsidian");
  assert.equal(portalFrameOf(lookup(noSide), side), null, "crying obsidian is no frame block (a ruined portal)");

  assert.equal(portalFrameOf(lookup(frame(new Map(), inside, "x", 1, 3, null)), { x: -1, y: 71, z: 0 }), null, "an inside 1 wide");
  assert.equal(portalFrameOf(lookup(frame(new Map(), inside, "x", 2, 2, null)), { x: -1, y: 71, z: 0 }), null, "an inside 2 high");
  assert.ok(portalFrameOf(lookup(frame(new Map(), inside, "x", 21, 21, null)), { x: 5, y: 69, z: 0 }), "21 by 21 lights");
  assert.equal(portalFrameOf(lookup(frame(new Map(), inside, "x", 22, 3, null)), { x: 5, y: 69, z: 0 }), null, "22 wide does not");
  assert.equal(portalFrameOf(lookup(frame(new Map(), inside, "x", 2, 22, null)), { x: -1, y: 75, z: 0 }), null, "22 high does not");
});

test("a larger portal: every block at its inside is kept, wherever on the frame", () => {
  const w = frame(new Map(), { x: -3, y: 40, z: 8 }, "z", 3, 4);
  for (const c of [{ x: -3, y: 39, z: 9 }, { x: -3, y: 44, z: 10 }, { x: -3, y: 43, z: 7 }, { x: -3, y: 40, z: 11 }]) assert.ok(portalFrameOf(lookup(w), c), key(c));
  // A floor of obsidian with air over it, a wall of it: no inside ringed by it.
  const field: World = new Map();
  for (let x = 0; x < 6; x++) for (let z = 0; z < 6; z++) field.set(key({ x, y: 10, z }), "obsidian");
  for (let y = 11; y < 16; y++) field.set(key({ x: 0, y, z: 0 }), "obsidian");
  for (const k of field.keys()) {
    const [x, y, z] = k.split(",").map(Number);
    assert.equal(portalFrameOf(lookup(field), { x, y, z }), null, k);
  }
});

test("the refusal and the pathfinder's rule: only for obsidian of a frame; the knob off is the line before", () => {
  const w = frame(new Map(), { x: 0, y: 70, z: 0 }, "x");
  const bot = botOf(w);
  const cost = portalFrameBreakCost(bot);
  assert.equal(cost({ name: "obsidian", position: { x: 0, y: 69, z: 0 } }), 100, "a frame block");
  assert.equal(cost({ name: "obsidian", position: { x: -1, y: 69, z: 0 } }), 0, "a corner");
  assert.equal(cost({ name: "netherrack", position: { x: 0, y: 69, z: 0 } }), 0, "another block is not looked at");
  assert.equal(cost({ name: "obsidian" }), 0, "no position");
  assert.equal(portalFrameRefusal(bot, { x: 0.4, y: 69.9, z: 0.7 }), portalFrameRefusal(bot, { x: 0, y: 69, z: 0 }), "any point of the cell");
  assert.equal(portalFrameRefusal(bot, { x: 0, y: 69, z: 0 }, "stone"), null, "the caller's name of the block is taken");
  assert.equal(portalFrameRefusal({}, { x: 0, y: 69, z: 0 }), null, "no world to look in");
  portalFrameKnobs.keep = false;
  try {
    assert.equal(portalFrameRefusal(bot, { x: 0, y: 69, z: 0 }), null);
    assert.equal(cost({ name: "obsidian", position: { x: 0, y: 69, z: 0 } }), 0);
  } finally {
    portalFrameKnobs.keep = true;
  }
});
