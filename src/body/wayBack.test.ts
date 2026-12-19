// A retreat's way back stops short of a mob on it (phase 5j, reflexes.ts wayBack).
import assert from "node:assert/strict";
import { test } from "node:test";
import { wayBack } from "./reflexes";

// The bot walked in along z from -12 to 2; it stands at the end, the zombies it runs from to the east.
const trail = Array.from({ length: 15 }, (_, k) => ({ x: 0.5, y: 64, z: -12 + k }));
const here = { x: 0.5, y: 64, z: 2 };
const zombies = [{ position: { x: 6, y: 64, z: 2 } }, { position: { x: 8, y: 64, z: 2 } }];

test("with nothing on the way back the retreat goes to its far end, farthest from the zombies", () => {
  assert.equal(wayBack(trail, here, zombies)?.p.z, -12);
});

test("a wither skeleton beside the way back at z -8: the retreat stops short of it, never within 5 of it", () => {
  const wither = { position: { x: 1.5, y: 64, z: -8 } };
  const best = wayBack(trail, here, [...zombies, wither]);
  assert.ok(best, "a point short of it");
  assert.equal(best!.p.z, -1, "the point of the open stretch farthest from all of them");
  for (const p of trail.slice(best!.i)) assert.ok(Math.hypot(p.x - wither.position.x, p.z - wither.position.z) >= 5, `passes it at z ${p.z}`);
});

test("one on the way back 3 blocks off: no way back at all (the retreat's short leg away instead)", () => {
  const wither = { position: { x: 1.5, y: 64, z: -1 } };
  assert.equal(wayBack(trail, here, [...zombies, wither]), null);
});

test("the short leg's rules shut the cells by a hostile the bot is not by already, the usual rules untouched (5n)", async () => {
  const { Vec3 } = await import("vec3");
  const { FORBIDDEN } = await import("./nav");
  const { LEG_CLEAR_OF, clearOfMovements } = await import("./reflexes");
  type Step = (block: { position?: InstanceType<typeof Vec3> }) => number;
  const usual = { exclusionAreasStep: [] as Step[] } as unknown as import("mineflayer-pathfinder").Movements;
  // The bot at z 4 in the passage, zombies 2 and 7 east, the wither skeleton in its niche at z -6.
  const here = { x: 0.5, y: 64, z: 4.5 };
  const m = clearOfMovements(usual, [{ x: 2.5, y: 64, z: 4.5 }, { x: 7.5, y: 64, z: 4.5 }, { x: 1.5, y: 64, z: -5.5 }], here) as unknown as { exclusionAreasStep: Step[] };
  const cost = (x: number, z: number, y = 64): number => m.exclusionAreasStep.reduce((n, f) => n + f({ position: new Vec3(x, y, z) }), 0);
  assert.equal(LEG_CLEAR_OF, 3);
  assert.equal(cost(0, -6), FORBIDDEN, "beside the skeleton");
  assert.equal(cost(0, -4), FORBIDDEN, "2 from it");
  assert.equal(cost(0, -1), 0, "5 from it");
  assert.equal(cost(0, 3), 0, "by the near zombie: the bot stands by it already");
  assert.equal(cost(7, 6), FORBIDDEN, "by the far zombie");
  assert.equal(cost(0, -6, 70), 0, "6 above the skeleton");
  assert.equal((usual as unknown as { exclusionAreasStep: Step[] }).exclusionAreasStep.length, 0, "the usual rules untouched");
});
