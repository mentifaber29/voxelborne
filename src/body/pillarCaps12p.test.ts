// Round 12p: mc.pillar digs the block over the head (z11j-s4: "a block above the head stops the pillar after 0/1/2/4" again and
// again, then the model's loop of mc.mine over the head and mc.pillar(1), 29 tries). What the pillar itself refuses to dig
// there (capRefusal); mc.mine's own rules (lava, water let down, a pickaxe first) come after it and are tested with mc.mine.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { MAX_CAPS, capRefusal } from "./pillar";

type Cell = { name: string; hardness?: number | null };
const world = (cells: Record<string, Cell>) => (p: Vec3): Cell | null => cells[`${p.x},${p.y},${p.z}`] ?? { name: "air", hardness: 0 };
const cap = new Vec3(0, 66, 0);

test("12p: a stone cap (z11j-s4's shaft) and a gravel cap with stone on it are dug", () => {
  assert.equal(capRefusal(world({ "0,66,0": { name: "stone", hardness: 1.5 } }), cap), null);
  assert.equal(capRefusal(world({ "0,66,0": { name: "cobblestone", hardness: 2 }, "0,67,0": { name: "stone", hardness: 1.5 } }), cap), null);
  assert.equal(capRefusal(world({ "0,66,0": { name: "gravel", hardness: 0.6 }, "0,67,0": { name: "stone", hardness: 1.5 } }), cap), null);
  assert.equal(capRefusal(world({ "0,66,0": { name: "dirt", hardness: 0.5 }, "0,67,0": { name: "air", hardness: 0 } }), cap), null);
});

test("12p: not under a block that falls (it would come down the shaft onto the head), nor bedrock, nor what is not loaded", () => {
  for (const over of ["gravel", "sand", "red_sand", "suspicious_gravel", "white_concrete_powder", "anvil", "pointed_dripstone"]) {
    const why = capRefusal(world({ "0,66,0": { name: "stone", hardness: 1.5 }, "0,67,0": { name: over, hardness: 0.6 } }), cap);
    assert.match(why ?? "", new RegExp(`^${over} sits on it: dug from under it, it falls onto the head$`), over);
  }
  assert.equal(capRefusal(world({ "0,66,0": { name: "bedrock", hardness: -1 } }), cap), "bedrock cannot be dug");
  assert.equal(capRefusal(world({ "0,66,0": { name: "barrier", hardness: null } }), cap), "barrier cannot be dug");
  assert.equal(capRefusal(() => null, cap), "not loaded");
});

test("12p: a pillar digs at most as many caps as it can be high", () => {
  assert.equal(MAX_CAPS, 30);
});
