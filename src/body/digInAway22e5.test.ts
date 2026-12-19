// Round 22e5 (docs/phases/22e5.md; 22e3's open point 1): 19c's dig-in in the held flight (caveFlight.ts caveFlightKnobs.digInAway,
// DIGIN22E5) walks to its nook's mouth only by cells none of which leads toward a known hostile from where the bot stands
// (nookWalkPass: fleeAway.ts awayBar, the flights' test of 22e, the owner's word of 2026-12-07: never toward the mobs). At z19c-s3's
// junction (caveDigIn19c.itest.ts `held`) the one nook within CAVE_NOOK_WALK lies two steps west, and in each of 22e3's dug-in
// reps the zombies stood west and south of the bot: the walk went past them. The pure decision: the nook toward them against the
// nook away from them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { CAVE_NOOK_WALK, caveFlightKnobs, caveNookPlan, nookWalkPass, wallsHeldOnly } from "./caveFlight";
import type { AwayMob } from "./fleeAway";
import { readSite, siteLookup } from "./testing/siteFixture";

type Cell = { name: string; boundingBox: string };
const STONE: Cell = { name: "stone", boundingBox: "block" };
const AIR: Cell = { name: "air", boundingBox: "empty" };
const quick = (): number => 400;

/**
 * A cave two high (y 0 and 1) from x -1 to 2 and z -3 to 3, stone all round (the floor at y -1, the roof at y 2): the bot at the
 * origin has no rock beside its feet; the wall west is one step off (the nook (-2, 0, 0) from (-1, 0, 0)), the wall east two
 * (the nook (3, 0, 0) from (2, 0, 0)).
 */
function cave(x: number, y: number, z: number): Cell {
  return y >= 0 && y <= 1 && x >= -1 && x <= 2 && z >= -3 && z <= 3 ? AIR : STONE;
}
const FEET = { x: 0, y: 0, z: 0 };
const BOT = { x: 0.5, y: 0, z: 0.5 };
const at = (dx: number, dz: number, name = "zombie"): AwayMob => ({ name, x: BOT.x + dx, y: 0, z: BOT.z + dz });
const feetOf = (mobs: ReadonlyArray<AwayMob>) => mobs.map((m) => ({ x: m.x, y: m.y, z: m.z }));
const stand = (n: ReturnType<typeof caveNookPlan>) => (n ? { ...n.plan.stand, steps: n.steps } : null);

test("22e5: the knob is on by default (DIGIN22E5=off: the line)", () => {
  assert.equal(caveFlightKnobs.digInAway, true);
});

test("22e5: the walk's pass: none with the knob off or no mob; the bot's own cell always passes", () => {
  const west = [at(-0.6, 0.3), at(-0.5, -0.2)];
  assert.equal(nookWalkPass(BOT, west, false), undefined, "the knob off: the line's walk");
  assert.equal(nookWalkPass(BOT, [], true), undefined, "no mob: every cell");
  const pass = nookWalkPass(BOT, west, true)!;
  assert.equal(pass(0, 0, 0), true, "the bot's own cell");
  assert.equal(pass(-1, 0, 0), false, "the cell west, toward them");
  assert.equal(pass(1, 0, 0), true, "the cell east, away");
});

test("22e5: the nook toward the zombies (one step west) against the nook away from them (two steps east)", () => {
  // The line: the fewest steps and digs, the nook west.
  assert.deepEqual(stand(caveNookPlan(cave, FEET, [], quick)), { x: -2, y: 0, z: 0, steps: 1 });
  // Two zombies at hand west of the bot (as at the junction): the line's walk goes past them, the fix's goes east.
  const west = [at(-0.6, 0.4), at(-0.55, -0.2)];
  assert.deepEqual(stand(caveNookPlan(cave, FEET, feetOf(west), quick)), { x: -2, y: 0, z: 0, steps: 1 }, "the line: west, past them");
  assert.deepEqual(stand(caveNookPlan(cave, FEET, feetOf(west), quick, nookWalkPass(BOT, west, true))), { x: 3, y: 0, z: 0, steps: 2 }, "the fix: east, away from them");
  assert.deepEqual(stand(caveNookPlan(cave, FEET, feetOf(west), quick, nookWalkPass(BOT, west, false))), { x: -2, y: 0, z: 0, steps: 1 }, "the knob off: the line's");
  // The zombies east: the nook west is away from them, taken as before.
  const east = [at(0.6, 0.3), at(0.55, -0.2)];
  assert.deepEqual(stand(caveNookPlan(cave, FEET, feetOf(east), quick, nookWalkPass(BOT, east, true))), { x: -2, y: 0, z: 0, steps: 1 }, "away from them already");
  // Zombies on both sides: no nook whose way is away.
  const both = [...west, ...east];
  assert.equal(caveNookPlan(cave, FEET, feetOf(both), quick, nookWalkPass(BOT, both, true)), null);
});

test("22e5: a nook beside the bot is no walk: dug as before with a zombie at hand", () => {
  // 19c's corridor along x (y 0 and 1): the nook beside the feet, the side away from the mob.
  const corridor = (x: number, y: number, z: number): Cell => (y >= 0 && y <= 1 && z === 0 && x >= -6 && x <= 6 ? AIR : STONE);
  const west = [at(-0.6, 0)];
  const nook = caveNookPlan(corridor, FEET, feetOf(west), quick, nookWalkPass(BOT, west, true));
  assert.ok(nook);
  assert.equal(nook.steps, 0);
  assert.equal(nook.plan.stand.x, 0);
  assert.equal(Math.abs(nook.plan.stand.z), 1);
});

// z19c-s3's junction (the fixture 19c-z19c-s3-cave), the drill's held case.
const look = siteLookup(readSite("19c-z19c-s3-cave"));
const lookup = (x: number, y: number, z: number) => look(new Vec3(x, y, z));
const digMs = (c: { x: number; y: number; z: number }): number => (lookup(c.x, c.y, c.z)?.boundingBox === "block" ? 400 : 0);
const JUNCTION = { x: -8585, y: 30, z: -19187 };
const ON_MIDDLE = { x: -8584.5, y: 30, z: -19186.5 };
/** The drill's skeleton (NoAI, it sees the bot and bars the pillar) and its third zombie in the cave. */
const SKELETON: AwayMob = { name: "skeleton", x: -8587.5, y: 32, z: -19189.5 };
const ZOMBIE3: AwayMob = { name: "zombie", x: -8596.5, y: 31, z: -19196.5 };
/** 22e3's dug-in reps (its record, section 6.3, and the first job's 2 to 4): the zombies within 4 at the flight's start, dx and dz from the bot on the middle. */
const DUG_IN: Record<string, Array<[number, number]>> = {
  "main 2": [[-0.33, 0.5], [-0.49, -0.11]],
  "main 3": [[0.26, 0.81], [-0.55, 0.54]],
  "main 4": [[0.04, 0.76], [-0.57, 0.04]],
  "e3line 1": [[0.11, 0.43], [-0.59, 0.5]],
  "e3line 4": [[-0.3, 0.96], [-1.11, 0.75]],
  "e3line 6": [[-0.36, 0.86], [-0.53, 0.19]],
  "e3line 9": [[-0.21, 0.76], [-0.54, 0.08]],
  "e3line 10": [[0.13, 0.47], [-0.55, 0.33]],
  "e3fix 2": [[-0.17, 0.51], [-0.55, -0.15]],
  "e3fix 3": [[-0.53, 0.5], [-1.04, -0.04]],
  "e3fix 6": [[-0.33, 1.06], [-0.57, 0.21]],
  "e3fix 7": [[-0.57, 0.45], [-0.51, -0.17]],
  "e3fix 8": [[0.08, 0.77], [-0.57, 0.19]]
};
const zombiesOf = (zs: Array<[number, number]>): AwayMob[] => zs.map(([dx, dz]) => ({ name: "zombie", x: ON_MIDDLE.x + dx, y: 30, z: ON_MIDDLE.z + dz }));

test("22e5: z19c-s3's junction: the one nook within the walk lies two steps west; with each dug-in rep's zombies its way leads toward them, and no nook is taken", () => {
  for (const [rep, zs] of Object.entries(DUG_IN)) {
    const zombies = zombiesOf(zs);
    const known = [...zombies, SKELETON, ZOMBIE3];
    const line = caveNookPlan(lookup, JUNCTION, feetOf(zombies), digMs);
    assert.ok(line, `${rep}: the line's nook`);
    assert.ok(line.steps <= CAVE_NOOK_WALK);
    assert.deepEqual({ from: line.from, stand: line.plan.stand }, { from: { x: -8587, y: 30, z: -19187 }, stand: { x: -8588, y: 30, z: -19187 } }, `${rep}: two steps west`);
    assert.equal(caveNookPlan(lookup, JUNCTION, feetOf(zombies), digMs, nookWalkPass(ON_MIDDLE, known, true)), null, `${rep}: no nook whose way is away`);
    assert.equal(caveNookPlan(lookup, JUNCTION, feetOf(zombies), digMs, nookWalkPass(ON_MIDDLE, zombies, true)), null, `${rep}: the zombies alone bar it too`);
  }
});

test("22e5: z19c-s3's junction: a zombie on the passage's side, none west: the nook west is away from it, dug as before", () => {
  // In the passage's first cell south-east of the junction, (-8584, 30, -19186).
  for (const zombie of [{ name: "zombie", x: -8583.5, y: 30, z: -19185.5 }, { name: "zombie", x: -8584.5, y: 30, z: -19185.7 }]) {
    const nook = caveNookPlan(lookup, JUNCTION, feetOf([zombie]), digMs, nookWalkPass(ON_MIDDLE, [zombie], true));
    assert.ok(nook, `with the zombie at (${zombie.x}, ${zombie.z})`);
    assert.deepEqual(nook.plan.stand, { x: -8588, y: 30, z: -19187 });
    assert.equal(nook.steps, 2);
  }
});

test("22e5: the walls held on more sides than they close with: the shielded fight at hand first (awayFight, on by default)", () => {
  assert.equal(caveFlightKnobs.awayFight, process.env.DIGIN22E5_FIGHT?.trim().toLowerCase() !== "off");
  const side = (state: string): { state: string } => ({ state });
  // z19c-s3's junction at the flight's start: "2 to place, 2 held, cannot close" (a zombie west, one south).
  const junction = { canClose: false, held: 2, sides: [side("held"), side("held"), side("fill"), side("fill")] };
  assert.equal(wallsHeldOnly(junction, true), true);
  assert.equal(wallsHeldOnly(junction, false), false, "off: the first form");
  assert.equal(wallsHeldOnly({ ...junction, sides: [side("held"), side("open"), side("fill"), side("fill")] }, true), false, "an open side: not the held ones that bar them");
  assert.equal(wallsHeldOnly({ canClose: true, held: 1, sides: [side("held"), side("closed"), side("fill"), side("fill")] }, true), false, "walls that close: as before");
  assert.equal(wallsHeldOnly({ canClose: false, held: 0, sides: [side("drop"), side("closed"), side("fill"), side("fill")] }, true), false, "none held: not this case");
});
