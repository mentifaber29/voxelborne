// old5b (docs/phases/old5b.md): the lava bridge's 16-block rule lets the smallest magma cubes be (12o, the owner's word of
// 2026-11-27), unless 17i's swarm of small ones is about the bot; medium and big ones count as before; the knob off is the line.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bridgeCubeKnobs, bridgeLetsBe } from "./lavaBridge";

const cube = (size: number): { name: string; metadata: unknown[] } => {
  const metadata: unknown[] = [];
  metadata[16] = size;
  return { name: "magma_cube", metadata };
};

test("a small magma cube does not count for the bridge's 16; a medium or big one does", () => {
  assert.equal(bridgeLetsBe(cube(1), 0), true);
  assert.equal(bridgeLetsBe(cube(2), 0), false);
  assert.equal(bridgeLetsBe(cube(4), 0), false);
  assert.equal(bridgeLetsBe({ name: "slime", metadata: cube(1).metadata }, 0), false);
  assert.equal(bridgeLetsBe({ name: "blaze" }, 0), false);
});

test("three small cubes about the bot (17i's swarm) count; two do not", () => {
  assert.equal(bridgeLetsBe(cube(1), 2), true);
  assert.equal(bridgeLetsBe(cube(1), 3), false);
});

test("the knob off is the line: every magma cube counts", () => {
  bridgeCubeKnobs.smallLetBe = false;
  try {
    assert.equal(bridgeLetsBe(cube(1), 0), false);
  } finally {
    bridgeCubeKnobs.smallLetBe = true;
  }
});
