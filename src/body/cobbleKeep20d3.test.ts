// Round 20d3 (docs/phases/20d3.md, pickaxePlan.ts cobbleKeepKnobs.bridge and .seal): the owner's 108 of 2026-12-05, the lava
// bridges and the strip's seals spare 20d2's Nether reserve of the overworld's stone (the last 11); the blaze cage may still take
// it. The pure parts: what of the stone may go (cobbleSpare, stoneFree), the bridge's blocks (bridgeBlocksOf), the fills' pick
// (fillFrom), the line with the knob off. The server test is cobbleKeep20d3.itest.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BRIDGE_BLOCKS, bridgeBlocksOf } from "./lavaBridge";
import { CAGE_BLOCKS } from "./blazeCage";
import { SPARE_USES_ENOUGH, STONE_KEPT, cobbleKeepKnobs, cobbleSpare, fillFrom, stoneFree, type StoneKeep } from "./pickaxePlan";

const NETHER: StoneKeep = { dimension: "the_nether", pickaxeUses: 250 };
const OVERWORLD: StoneKeep = { dimension: "overworld", pickaxeUses: 250 };

test("20d3 cobbleSpare: in the Nether short of iron and pickaxes, what lies beyond the 11; else all of it", () => {
  assert.equal(STONE_KEPT, 11);
  assert.equal(cobbleSpare({ cobblestone: 16 }, NETHER), 5);
  assert.equal(cobbleSpare({ cobblestone: 11 }, NETHER), 0);
  assert.equal(cobbleSpare({ cobblestone: 8 }, NETHER), 0);
  // The overworld's two stones together (20d2's OVERWORLD_STONES), blackstone not among them.
  assert.equal(cobbleSpare({ cobblestone: 8, cobbled_deepslate: 8, blackstone: 30 }, NETHER), 5);
  // Not in the Nether, with enough iron, with enough pickaxes, the knob off: all of it.
  assert.equal(cobbleSpare({ cobblestone: 16 }, OVERWORLD), Infinity);
  assert.equal(cobbleSpare({ cobblestone: 16, iron_ingot: 10 }, NETHER), Infinity);
  assert.equal(cobbleSpare({ cobblestone: 16 }, { dimension: "the_nether", pickaxeUses: SPARE_USES_ENOUGH }), Infinity);
  assert.equal(cobbleSpare({ cobblestone: 16 }, NETHER, "off"), Infinity);
  // Short of the iron and the uses by one: kept.
  assert.equal(cobbleSpare({ cobblestone: 16, iron_ingot: 9 }, { dimension: "the_nether", pickaxeUses: SPARE_USES_ENOUGH - 1 }), 5);
});

test("20d3 stoneFree: the overworld's stone up to the spare, any other block whole", () => {
  const carried = { cobblestone: 16, netherrack: 12, blackstone: 7 };
  assert.equal(stoneFree("cobblestone", carried, NETHER), 5);
  assert.equal(stoneFree("netherrack", carried, NETHER), 12);
  assert.equal(stoneFree("blackstone", carried, NETHER), 7);
  assert.equal(stoneFree("cobblestone", carried, OVERWORLD), 16);
  assert.equal(stoneFree("cobblestone", carried, NETHER, "off"), 16);
  assert.equal(stoneFree("dirt", carried, NETHER), 0);
});

test("20d3 bridgeBlocksOf: in the Nether the tie of 16 and 16 bridges with netherrack, the overworld and the line's with cobblestone", () => {
  assert.equal(BRIDGE_BLOCKS[0], "cobblestone", "the line's tie goes to the list's first");
  assert.deepEqual(bridgeBlocksOf({ cobblestone: 16, netherrack: 16 }, NETHER), { name: "netherrack", count: 16 });
  assert.deepEqual(bridgeBlocksOf({ cobblestone: 16, netherrack: 16 }, OVERWORLD), { name: "cobblestone", count: 16 });
  // Much cobblestone: the part beyond the 11 still bridges when it is the most.
  assert.deepEqual(bridgeBlocksOf({ cobblestone: 40, netherrack: 10 }, NETHER), { name: "cobblestone", count: 29 });
  // Only the reserve carried: nothing to bridge with (the verdict's "too few blocks", the walk's gathering of netherrack).
  assert.deepEqual(bridgeBlocksOf({ cobblestone: 11 }, NETHER), { name: null, count: 0 });
  // Enough iron: the reserve does not hold.
  assert.deepEqual(bridgeBlocksOf({ cobblestone: 16, netherrack: 12, iron_ingot: 10 }, NETHER), { name: "cobblestone", count: 16 });
});

test("20d3 fillFrom: the seal's pick spares the 11 while another filler is carried; the reserve only with nothing else (life first); the line the most carried", () => {
  // The strip with 11 cobblestone and the netherrack it dug.
  assert.equal(fillFrom([["cobblestone", 11], ["netherrack", 3]], { cobblestone: 11, netherrack: 3 }, NETHER, "on"), "netherrack");
  assert.equal(fillFrom([["cobblestone", 11], ["netherrack", 3]], { cobblestone: 11, netherrack: 3 }, NETHER, "off"), "cobblestone");
  // Nothing but the reserve: the seal is made with it.
  assert.equal(fillFrom([["cobblestone", 11]], { cobblestone: 11 }, NETHER, "on"), "cobblestone");
  // More than the reserve and the most beyond it: cobblestone still.
  assert.equal(fillFrom([["cobblestone", 30], ["netherrack", 4]], { cobblestone: 30, netherrack: 4 }, NETHER, "on"), "cobblestone");
  // Beyond it, but less than the netherrack.
  assert.equal(fillFrom([["cobblestone", 20], ["netherrack", 12]], { cobblestone: 20, netherrack: 12 }, NETHER, "on"), "netherrack");
  // The overworld: the most carried, as always.
  assert.equal(fillFrom([["cobblestone", 11], ["netherrack", 3]], { cobblestone: 11, netherrack: 3 }, OVERWORLD, "on"), "cobblestone");
  // Andesite and the rest stand in as well.
  assert.equal(fillFrom([["cobblestone", 11], ["andesite", 2]], { cobblestone: 11, andesite: 2 }, NETHER, "on"), "andesite");
  assert.equal(fillFrom([], {}, NETHER, "on"), null);
});

test("20d3 knobs: on by default; the blaze cage's blocks as they were (cobblestone first)", () => {
  assert.equal(cobbleKeepKnobs.bridge, process.env.COBBLE_KEEP_BRIDGE?.trim().toLowerCase() === "off" ? "off" : "on");
  assert.equal(cobbleKeepKnobs.seal, process.env.COBBLE_KEEP_SEAL?.trim().toLowerCase() === "off" ? "off" : "on");
  assert.equal(CAGE_BLOCKS[0], "cobblestone");
});
