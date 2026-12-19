// Round 20e3 (docs/phases/20e3.md), the owner's word on 20e2's question 5 (2026-12-04): "a web is broken only with a sword or
// shears, else go round it or refuse" for the body's own digs (cobweb.ts cobwebKnobs.bodyDigs): the pure halves, the refusal of a
// dig of a web (bodyWebRefusal: the stair, the strip mine, digOne, the build's way out) and the web on the eyes' line to a block
// (webOnLine: blocks.ts clearLineTo).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { WEB_CUTTER_ONLY, bodyWebRefusal, carriedNames, cobwebKnobs, webOnLine } from "./cobweb";

afterEach(() => {
  cobwebKnobs.bodyDigs = true;
  cobwebKnobs.mineCutter = true;
});

const carrier = (items: string[], off: string | null = null): Parameters<typeof bodyWebRefusal>[0] => ({ inventory: { items: () => items.map((name) => ({ name })), slots: Object.assign(new Array(46).fill(null), { 45: off ? { name: off } : null }) } });

test("20e3 bodyWebRefusal: a cobweb with neither a sword nor shears: refused with 20e2's words; with one, or not a web: null", () => {
  const at = { x: 1, y: 2, z: 3 };
  assert.equal(bodyWebRefusal(carrier(["iron_pickaxe", "cobblestone"]), "cobweb", at), `cobweb at (1, 2, 3): ${WEB_CUTTER_ONLY}, and neither is carried`);
  assert.equal(bodyWebRefusal(carrier(["iron_pickaxe", "stone_sword"]), "cobweb", at), null);
  assert.equal(bodyWebRefusal(carrier(["iron_pickaxe", "shears"]), "cobweb", at), null);
  assert.equal(bodyWebRefusal(carrier(["iron_pickaxe"], "shears"), "cobweb", at), null, "shears in the off hand");
  assert.equal(bodyWebRefusal(carrier(["iron_pickaxe"]), "stone", at), null);
  assert.equal(bodyWebRefusal(carrier(["iron_pickaxe"]), undefined, at), null);
  assert.deepEqual(carriedNames(carrier(["iron_pickaxe"], "shield")), ["iron_pickaxe", "shield"]);
});

test("20e3 bodyWebRefusal: the knob off: the line (the body breaks it by hand); 20e2's mineCutter knob does not switch it", () => {
  cobwebKnobs.mineCutter = false;
  assert.notEqual(bodyWebRefusal(carrier(["iron_pickaxe"]), "cobweb", { x: 0, y: 0, z: 0 }), null);
  cobwebKnobs.bodyDigs = false;
  assert.equal(bodyWebRefusal(carrier(["iron_pickaxe"]), "cobweb", { x: 0, y: 0, z: 0 }), null);
});

test("20e3 webOnLine: the web between the eyes and the ore (the drill's sight case), the target's own cell and an open line not", () => {
  const webAt = (wx: number, wy: number, wz: number) => (x: number, y: number, z: number): string => (x === wx && y === wy && z === wz ? "cobweb" : "air");
  const eyes = { x: 0.5, y: 4.62, z: 0.5 };
  const ore = { x: 2, y: 4, z: 0 };
  const face = { x: 2, y: 4.5, z: 0.5 };
  assert.deepEqual(webOnLine(webAt(1, 4, 0), eyes, face, ore), { x: 1, y: 4, z: 0 });
  assert.equal(webOnLine(webAt(2, 4, 0), eyes, face, ore), null, "the target is the web itself (mc.mine's own refusal)");
  assert.equal(webOnLine(webAt(1, 6, 0), eyes, face, ore), null, "a web off the line");
  assert.equal(webOnLine(() => "air", eyes, face, ore), null);
  // The eyes' own cell counts: a box with its head in a web sees the block through it.
  assert.deepEqual(webOnLine(webAt(0, 4, 0), eyes, face, ore), { x: 0, y: 4, z: 0 });
  // A web the line only clips at its corner is met too (a full block's outline).
  assert.deepEqual(webOnLine(webAt(1, 5, 0), { x: 0.5, y: 4.62, z: 0.5 }, { x: 2.5, y: 6.5, z: 0.5 }, { x: 2, y: 6, z: 0 }), { x: 1, y: 5, z: 0 });
});
