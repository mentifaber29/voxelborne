// Round 14g (bruteSprint.ts): the brutes whose sight a flight's refuge is weighed by, and the pick with a brute as the
// sight source (witchWays.ts pickWitchRefuge), pure.
import assert from "node:assert/strict";
import { test } from "node:test";
import { brutesWeighed, bruteSprintKnobs } from "./bruteSprint";
import type { EntityInfo } from "./observe";
import { pickWitchRefuge } from "./witchWays";

const info = (name: string, x: number, z: number): EntityInfo => ({ id: 1, name, kind: "hostile", position: { x, y: 64, z }, distance: Math.hypot(x, z) }) as unknown as EntityInfo;

test("the brutes among the threats, only with the knob on", () => {
  const near = [info("zombie", 3, 0), info("piglin_brute", -4, 1), info("creeper", 0, 5)];
  const was = bruteSprintKnobs.on;
  try {
    bruteSprintKnobs.on = true;
    assert.deepEqual(brutesWeighed(near), [{ x: -4, y: 64, z: 1 }]);
    bruteSprintKnobs.on = false;
    assert.deepEqual(brutesWeighed(near), []);
  } finally {
    bruteSprintKnobs.on = was;
  }
});

test("a brute as the sight source: out of its sight first, never past it, no way back by it", () => {
  // The bot at the origin, the brute 3 east. A cell 12 east (past it), one 10 west in its sight, one 9 north out of its
  // sight, one 11 west whose way comes 1 from the brute (the z13p leg back by it).
  const brute = { x: 3, y: 64, z: 0 };
  const cells = [
    { x: 12, y: 64, z: 0, steps: 12 },
    { x: -10, y: 64, z: 0, steps: 10 },
    { x: 0, y: 64, z: -9, steps: 9 },
    { x: -11, y: 64, z: 3, steps: 30, approach: 1 }
  ];
  const sight = (c: { x: number; z: number }): number => (c.z === -9 ? Infinity : Math.hypot(c.x - brute.x, c.z - brute.z));
  const pick = pickWitchRefuge(cells, { x: 0.5, y: 64, z: 0.5 }, [{ position: brute }], [brute], sight);
  assert.ok(pick, "a refuge");
  assert.equal(pick.z, -9, "the one out of its sight");
  const inSight = pickWitchRefuge(cells.filter((c) => c.z !== -9), { x: 0.5, y: 64, z: 0.5 }, [{ position: brute }], [brute], sight);
  assert.ok(inSight);
  assert.equal(inSight.x, -10, "not past it, not the way back by it");
});
