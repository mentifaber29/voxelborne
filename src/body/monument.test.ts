// An ocean monument on the way (4o2): where it is from the sections' palettes and the guardians
// seen, the swim's way round it, and a dive point out of its guardians' reach.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { crosses, divePoint, GUARDIAN_RANGE, monumentBox, wayRound } from "./monument";

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("prismarine-registry")("1.21.11");
/* eslint-enable @typescript-eslint/no-require-imports */
const water = registry.blocksByName.water.defaultState;
const bricks = registry.blocksByName.prismarine_bricks.defaultState;

/** The sea about the bot at (8, 62, 8); a monument in the chunks x 2 to 5, z -2 to 1 (blocks 32 to 95, -32 to 31). */
function bot(entities: Record<number, object> = {}): Bot {
  const world = {
    getColumn: (cx: number, cz: number) => {
      const monument = cx >= 2 && cx <= 5 && cz >= -2 && cz <= 1;
      return { sections: Array.from({ length: 24 }, (_, i) => (monument && i === 6 ? { data: { palette: [water, bricks] } } : { data: { value: water } })) };
    }
  };
  return { entity: { position: new Vec3(8.5, 62, 8.5) }, world, registry, entities, game: { minY: -64, height: 384 } } as unknown as Bot;
}

test("the monument's box from the sections holding its blocks, widened by the guardians' 16; none without", () => {
  const box = monumentBox(bot());
  assert.deepEqual(box, { minX: 32 - GUARDIAN_RANGE, maxX: 96 + GUARDIAN_RANGE, minZ: -32 - GUARDIAN_RANGE, maxZ: 32 + GUARDIAN_RANGE });
  const none = bot();
  (none as unknown as { world: unknown }).world = { getColumn: () => ({ sections: [{ data: { value: water } }] }) };
  assert.equal(monumentBox(none), null);
  // A guardian seen alone makes a box too (its monument's chunks not loaded yet).
  const seen = bot({ 3: { name: "guardian", position: new Vec3(20, 50, 90) } });
  (seen as unknown as { world: unknown }).world = { getColumn: () => null };
  assert.deepEqual(monumentBox(seen), { minX: 20 - 16, maxX: 21 + 16, minZ: 90 - 16, maxZ: 91 + 16 });
});

test("the swim's way to a point past the monument goes by a corner of its box; a way clear of it straight", () => {
  const box = monumentBox(bot())!;
  const from = { x: 8.5, y: 62, z: 8.5 };
  const past = { x: 200.5, y: 62, z: 8.5 };
  assert.ok(crosses(box, from, past));
  // Corner by corner, as the swim's legs ask again from each: none of the stretches crosses it.
  const ways: Array<{ x: number; y: number; z: number }> = [from];
  for (let i = 0; i < 4; i++) {
    const round = wayRound(box, ways[ways.length - 1], past);
    if (!round) break;
    assert.ok(!crosses(box, ways[ways.length - 1], round), `stretch ${i} does not cross`);
    ways.push({ x: round.x, y: 62, z: round.z });
  }
  assert.ok(ways.length >= 2 && ways.length <= 4, JSON.stringify(ways));
  assert.ok(!crosses(box, ways[ways.length - 1], past), "the last stretch on to the point clear of it");
  // Clear of it: straight on.
  assert.equal(wayRound(box, from, { x: 8.5, y: 62, z: 200.5 }), null);
});

test("a dive point in the monument's reach moves out to its nearest edge; one outside stays", () => {
  const box = monumentBox(bot())!;
  // The target under the monument's middle-west: out west of the box.
  assert.deepEqual(divePoint(box, { x: 40.5, y: 20, z: 0.5 }), { x: box.minX - 1 + 0.5, y: 20, z: 0.5 });
  const clear = { x: 8.5, y: 20, z: 200.5 };
  assert.equal(divePoint(box, clear), clear);
  assert.equal(divePoint(null, clear), clear);
});
