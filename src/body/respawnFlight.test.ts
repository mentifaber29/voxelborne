// 6e, item 3: the open flight's refuge, offline on the place of the n0 respawn loop (rev6a R362:
// 15 deaths in 2.5 minutes, each after the flee reflex took the bot from its spawn into the lake beside
// the zombie). The fixture is server 4's region file after the run (n0spawn-run).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { pickRefuge, reachableCells } from "./reflexes";
import { readSite, siteLookup } from "./testing/siteFixture";

const SPAWN = { x: 5817, y: 63, z: -1472 };
const ZOMBIE = { x: 5819.6, y: 62, z: -1469.4 };
const SKELETON = { x: 5820.5, y: 61, z: -1470.5 };

const look = siteLookup(readSite("n0spawn-run"));
const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => look(new Vec3(x, y, z));
const wet = (c: { x: number; y: number; z: number }): boolean => ["water"].includes(lookup(c.x, c.y, c.z)?.name ?? "") || ["water"].includes(lookup(c.x, c.y + 1, c.z)?.name ?? "");

test("the n0 spawn: the lake's floor beside the zombie counts as a place to stand unless the flight looks for dry land; the refuge then is dry, 8 or more off and away from both", () => {
  // The run's death cell, in the lake two deep: among the cells of the plain search (the group flight's), not of the dry one.
  const all = reachableCells(lookup, SPAWN);
  assert.ok(all.some((c) => c.x === 5820 && c.y === 61 && c.z === -1470), "the lake's floor at the run's death cell is a cell of the plain search");
  const dry = reachableCells(lookup, SPAWN, 2500, 48, { dry: true });
  assert.ok(!dry.some((c) => c.x === 5820 && c.y === 61 && c.z === -1470), "not of the dry one");
  assert.ok(dry.slice(1).every((c) => !wet(c)), "every dry cell is dry");
  const group = [{ position: ZOMBIE }, { position: SKELETON }];
  const refuge = pickRefuge(dry, { x: SPAWN.x + 0.5, z: SPAWN.z + 0.5 }, group);
  assert.ok(refuge, "a refuge on dry land");
  assert.ok(!wet(refuge!), `dry: ${JSON.stringify(refuge)}`);
  assert.ok(Math.hypot(refuge!.x + 0.5 - (SPAWN.x + 0.5), refuge!.z + 0.5 - (SPAWN.z + 0.5)) >= 8, "8 or more across");
  for (const m of [ZOMBIE, SKELETON]) {
    const now = Math.hypot(SPAWN.x + 0.5 - m.x, SPAWN.z + 0.5 - m.z);
    assert.ok(Math.hypot(refuge!.x + 0.5 - m.x, refuge!.z + 0.5 - m.z) > now + 4, `farther from the mob at (${m.x}, ${m.z}) than the spawn is: ${JSON.stringify(refuge)}`);
  }
});
