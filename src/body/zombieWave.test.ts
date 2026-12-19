// Round 10m, the owner's word (2026-11-25): out of full gear, zombies that come one after another from the same place
// are a group (zombieWave.ts); the flight goes back the bot's own way, not into the open cave. Here the wave read (pure:
// waveOf, WaveBook) on z10b-s2's sequence and its neighbours, the group read with it (reflexes.ts readDanger), the
// refuge pick's own way (pickRefuge's ownWay) on z10d's analysis of z10b-s2's flight and on its place (the fixture
// 10d-z10b-stair), and the retreat leg's walking rules (trailStepMovements).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import type { Movements } from "mineflayer-pathfinder";
import { caveCellTest, inCaveAt } from "./bareCave";
import type { EntityInfo } from "./observe";
import { builtTooHigh, trailClimbGround } from "./climbRule";
import { FLIGHT_MIN_AWAY, TRAIL_STEP_BLOCKS, pickRefuge, readDanger, trailStepMovements, wayBack } from "./reflexes";
import type { ShieldKind } from "./shield";
import { readSite, siteLookup } from "./testing/siteFixture";
import { WAVE_AFTER_MS, WAVE_FOUGHT_MS, WAVE_GROUP, WAVE_KEEP_MS, WAVE_SAME_PLACE, WaveBook, follows, trailCells, waveOf, type WaveMob, type WaveSight } from "./zombieWave";

const S = 1000;
/** A sight of a zombie at `x` blocks west of the bot at (0, 16, 0), in sight. */
const sight = (id: number, distance: number, extra: Partial<WaveSight> = {}): WaveSight => ({ id, name: "zombie", position: { x: -distance, y: 16, z: 0 }, distance, seen: true, ...extra });

test("z10b-s2's three: B comes while A is fought (a wave of 2, the group read's flight then), C while B is (3)", () => {
  const book = new WaveBook();
  // 12.07: A at hand (the defend at it, 2.4 off); B not yet near.
  book.note(0, [sight(1, 2.4)]);
  assert.equal(book.read(0), null, "one at hand alone: the shield rule's single fight");
  // 12.18: B comes out of the cave while A is fought (from the same mouth: 3 blocks from where A came).
  book.note(4 * S, [sight(1, 1.5), sight(2, 6)]);
  const two = book.read(4 * S);
  assert.ok(two, "a wave");
  assert.equal(two!.count, 2);
  assert.ok(two!.count >= WAVE_GROUP);
  // 12.24: A killed (gone), B at hand; 12.30: C comes while B is fought.
  book.note(10 * S, [sight(2, 1.2)]);
  assert.equal(book.read(10 * S)?.count, 2, "A gone, B about: still the wave");
  book.note(14 * S, [sight(2, 1.2), sight(3, 7)]);
  assert.equal(book.read(14 * S)?.count, 3, "C follows B");
});

test("two that come together (both near before either is at hand) are no wave: 7z's two at hand, fought", () => {
  const book = new WaveBook();
  book.note(0, [sight(1, 6), sight(2, 7)]);
  book.note(2 * S, [sight(1, 2), sight(2, 2.5)]);
  book.note(5 * S, [sight(2, 1.5)]);
  assert.equal(book.read(5 * S), null);
});

test("two at hand at once (in one tick, or within a second of each other) are no wave: 7z's crowd case 'drop' summons four at hand", () => {
  const book = new WaveBook();
  book.note(0, [sight(1, 1.2), sight(2, 1.5), sight(3, 1.5), sight(4, 1.6)]);
  assert.equal(book.read(0), null);
  book.note(500, [sight(1, 1.2), sight(2, 1.5), sight(3, 1.5), sight(4, 1.6), sight(5, 2.5)]);
  assert.equal(book.read(500), null, "the fifth half a second after the first at hand: with them");
  book.note(1500, [sight(1, 1.2), sight(6, 5)]);
  assert.equal(book.read(1500)?.count, 6, "one coming a second and more into their fight follows them all");
});

test("one alone with nothing following stays a single fight; one coming after the window is a single fight again", () => {
  const book = new WaveBook();
  book.note(0, [sight(1, 2)]);
  book.note(3 * S, [sight(1, 1)]);
  assert.equal(book.read(3 * S), null);
  // A killed at 3 s; the next comes WAVE_AFTER_MS later and more.
  const later = 3 * S + WAVE_AFTER_MS + 500;
  book.note(later, [sight(2, 7)]);
  assert.equal(book.read(later), null, "not while the one before was fought or just killed");
});

test("from another place (more than WAVE_SAME_PLACE from where the first came) it is no wave", () => {
  const a: WaveMob = { id: 1, name: "zombie", from: { x: -5, y: 16, z: 0 }, firstNear: 0, lastNear: 5 * S, atHand: 1 * S };
  const same: WaveMob = { id: 2, name: "zombie", from: { x: -6, y: 15, z: 4 }, firstNear: 3 * S, lastNear: 5 * S, atHand: null };
  const other: WaveMob = { id: 3, name: "zombie", from: { x: 6, y: 16, z: 0 }, firstNear: 3 * S, lastNear: 5 * S, atHand: null };
  assert.ok(follows(same, a));
  assert.ok(Math.hypot(other.from.x - a.from.x, other.from.z - a.from.z) > WAVE_SAME_PLACE);
  assert.equal(follows(other, a), false);
  assert.equal(waveOf([a, other], 5 * S), null);
  assert.equal(waveOf([a, same], 5 * S)?.count, 2);
});

test("the wave holds while one that followed is about; gone (killed too, or out of sight) it is over, and records go after WAVE_KEEP_MS", () => {
  const book = new WaveBook();
  book.note(0, [sight(1, 2)]);
  book.note(2 * S, [sight(1, 1), sight(2, 6)]);
  assert.equal(book.read(2 * S)?.count, 2);
  // Both gone (B killed as well): nothing about, no wave.
  book.note(9 * S, []);
  assert.equal(book.read(9 * S), null);
  // One behind a wall (not seen, not at hand): no part of the wave's "about".
  const hidden = new WaveBook();
  hidden.note(0, [sight(1, 2)]);
  hidden.note(2 * S, [sight(1, 1), sight(2, 6)]);
  hidden.note(4 * S, [sight(2, 6, { seen: false })]);
  assert.equal(hidden.read(4 * S), null);
  book.note(2 * S + WAVE_KEEP_MS + 1, []);
  assert.equal(book.records().length, 0);
});

test("no record for one out of sight and not at hand, a baby (it outruns a flight), or another kind", () => {
  const book = new WaveBook();
  book.note(0, [sight(1, 6, { seen: false }), sight(2, 2, { fast: true }), { id: 3, name: "skeleton", position: { x: 0, y: 16, z: 4 }, distance: 4, seen: true }, { id: 4, name: "drowned", position: { x: 0, y: 16, z: 3 }, distance: 3, seen: true }]);
  assert.deepEqual(book.records(), []);
  // A husk and a zombie villager are of the wave.
  book.note(1 * S, [{ id: 5, name: "husk", position: { x: -2, y: 16, z: 0 }, distance: 2, seen: true }]);
  book.note(3 * S, [{ id: 5, name: "husk", position: { x: -1, y: 16, z: 0 }, distance: 1, seen: true }, { id: 6, name: "zombie_villager", position: { x: -6, y: 16, z: 1 }, distance: 6, seen: true }]);
  assert.equal(book.read(3 * S)?.count, 2);
});

// ---- the group read with the wave (reflexes.ts readDanger) ---------------------------------------------------------

const zombie = (id: number, distance: number): EntityInfo => ({ id, name: "zombie", kind: "hostile", distance, position: { x: distance, y: 16, z: 0 } }) as unknown as EntityInfo;
const kind = (e: EntityInfo): ShieldKind => (e.name === "zombie" ? "plain" : "projectile");
const yes = (): boolean => true;
const bare = { health: 20, burning: false, withering: false, armoured: false };

test("readDanger: a wave of two is a group to run from (a crowd's flight, plain mobs in it); one, or a wave with no zombie in the list, is not", () => {
  const two = [zombie(1, 1.5), zombie(2, 6)];
  assert.equal(readDanger(two, kind, yes, yes, bare).flee, false, "7z: two, one of them at hand, fought");
  const waved = readDanger(two, kind, yes, yes, { ...bare, wave: 2 });
  assert.equal(waved.flee, true);
  assert.equal(waved.wave, 2);
  assert.notEqual(waved.crowd, undefined, "the crowd's flight: the plain mobs are of its group");
  assert.equal(readDanger(two, kind, yes, yes, { ...bare, wave: 1 }).flee, false);
  assert.equal(readDanger([], kind, yes, yes, { ...bare, wave: 2 }).flee, false);
  // 6a's passage and 7h's closed place (crowdOff): their own rules, as for a crowd.
  assert.equal(readDanger(two, kind, yes, yes, { ...bare, wave: 2, crowdOff: true }).flee, false);
});

// ---- the refuge pick's own way (pickRefuge ownWay) ------------------------------------------------------------------

test("the own way: an open cave's refuge passed over while one on the own way is a candidate (10d's numbers of z10b-s2's flight)", () => {
  // 10d section 4: the stair's cells 8 across lie 20 and more steps up, the cave's floor 16 off is a dozen steps.
  const start = { x: 0.5, z: 0.5 };
  const zombieAt = [{ position: { x: 0.2, z: 0.3 } }];
  const caveFloor = { x: 0, y: 10, z: 16, steps: 12 };
  const stairCell = { x: 0, y: 36, z: -9, steps: 22 };
  const cells = [caveFloor, stairCell];
  const plain = pickRefuge(cells, start, zombieAt)!;
  assert.deepEqual([plain.x, plain.y, plain.z], [0, 10, 16], "the line's pick: the cave");
  const ownWay = { own: (c: { x: number; y: number; z: number }) => c.y === 36, cave: (c: { x: number; y: number; z: number }) => c.y === 10 };
  const weighed = pickRefuge(cells, start, zombieAt, new Set(), undefined, ownWay)!;
  assert.deepEqual([weighed.x, weighed.y, weighed.z], [0, 36, -9], "the own stair");
  // No own way among the candidates (none 8 across, or ruled out): the cave as before.
  const noOwn = pickRefuge(cells, start, zombieAt, new Set(["0,36,-9"]), undefined, ownWay)!;
  assert.deepEqual([noOwn.x, noOwn.y, noOwn.z], [0, 10, 16]);
  // Cells that are neither (the surface, a tunnel of another day): weighed as ever among the not-cave ones.
  const other = { x: 9, y: 20, z: 0, steps: 10 };
  const mixed = pickRefuge([caveFloor, stairCell, other], start, zombieAt, new Set(), undefined, ownWay)!;
  assert.deepEqual([mixed.x, mixed.y, mixed.z], [9, 20, 0], "the best that is no cave's");
  assert.ok(Math.hypot(other.x + 0.5 - start.x, other.z + 0.5 - start.z) >= FLIGHT_MIN_AWAY);
});

test("on z10b-s2's place: the run's flight end by the death spot is an open cave's for the own way, the stairs' cells are not", () => {
  const fixture = readSite("10d-z10b-stair");
  const look = siteLookup(fixture);
  const X = -563;
  const dug = new Set<string>();
  for (let y = 22; y <= 31; y++) for (let dy = 0; dy <= 2; dy++) dug.add(`${X},${y + dy},${-12779 - y}`);
  for (const [y, z] of [[21, -12802], [20, -12803], [19, -12804], [18, -12805]]) for (let dy = 0; dy <= 2; dy++) dug.add(`${X},${y + dy},${z}`);
  const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null | undefined => (dug.has(`${x},${y},${z}`) ? { name: "air", boundingBox: "empty" } : look(new Vec3(x, y, z)));
  const isCave = caveCellTest(lookup);
  const cave = (c: { x: number; y: number; z: number }): boolean => inCaveAt(isCave, lookup, c.x + 0.5, c.y, c.z + 0.5);
  assert.equal(cave({ x: -564, y: 10, z: -12824 }), true, "10d's offline refuge (18 steps, by the death spot)");
  for (const c of [{ x: X, y: 26, z: -12805 }, { x: X, y: 30, z: -12809 }, { x: X, y: 20, z: -12803 }]) assert.equal(cave(c), false, `the stair at ${c.y}`);
});

test("trailCells: each point's cell, and the one under it mid-jump", () => {
  const cells = trailCells([{ x: -562.5, y: 22, z: -12800.5 }, { x: -562.5, y: 21.6, z: -12801.4 }]);
  assert.ok(cells.has("-563,22,-12801"));
  assert.ok(cells.has("-563,21,-12802") && cells.has("-563,20,-12802"));
});

// ---- the retreat leg's rules (trailStepMovements) ------------------------------------------------------------------

test("the retreat's leg along the trail: no digging, sprinting, towers; the usual scaffold, at most TRAIL_STEP_BLOCKS on a plan", () => {
  class FakeMovements {
    canDig = true;
    allow1by1towers = true;
    allowSprinting = false;
    scafoldingBlocks = [3, 4];
    exclusionAreasStep = [];
    carried = 64;
    countScaffoldingItems(): number {
      return this.carried;
    }
  }
  const usual = new FakeMovements();
  const m = trailStepMovements(usual as unknown as Movements) as unknown as FakeMovements;
  assert.equal(m.canDig, false);
  assert.equal(m.allow1by1towers, true, "the cut step's column towered (3 blocks at z10b-s2's)");
  usual.allow1by1towers = false;
  assert.equal((trailStepMovements(usual as unknown as Movements) as unknown as FakeMovements).allow1by1towers, true);
  assert.equal(m.allowSprinting, true);
  assert.deepEqual(m.scafoldingBlocks, [3, 4]);
  assert.equal(m.countScaffoldingItems(), TRAIL_STEP_BLOCKS);
  m.carried = 1;
  assert.equal(m.countScaffoldingItems(), 1, "fewer carried: those");
  assert.equal(usual.canDig, true, "the usual rules untouched");
  assert.equal(TRAIL_STEP_BLOCKS, 3);
  assert.equal(usual.countScaffoldingItems(), 64);
});

test("the constants: the window covers z10b-s2's spacing (B 4 s into A's fight, C 4 s into B's), the keep its 25 s", () => {
  assert.ok(WAVE_AFTER_MS >= 4 * S);
  assert.ok(WAVE_FOUGHT_MS <= 4 * S);
  assert.equal(WAVE_KEEP_MS, 25 * S);
  assert.equal(WAVE_GROUP, 2);
});

// ---- the retreat along the trail (wayBack's `along`) and the climb rule on its leg (trailClimbGround) ---------------

/** z10b-s2's trail as the server test walks it: down the first stair from feet y 34 to its cut (24, -12803), the drop to the second stair's top (21, -12802), down to its foot (18, -12805), the spot in the cave. */
const runTrail: Array<{ x: number; y: number; z: number }> = [];
for (let y = 34; y >= 24; y--) runTrail.push({ x: -562.5, y, z: -12779 - y + 0.5 });
for (const [y, z] of [[21, -12802], [20, -12803], [19, -12804], [18, -12805]]) runTrail.push({ x: -562.5, y, z: z + 0.5 });
runTrail.push({ x: -562.5, y: 16, z: -12806.6 });

test("wayBack along: the farthest of the trail's last RETREAT_LEG points (a leg back along it), not one far along it over the cave", () => {
  const here = { x: -562.5, y: 16, z: -12806.6 };
  const zombie = [{ position: { x: -563.3, y: 15, z: -12806.8 } }];
  const far = wayBack(runTrail, here, zombie, 22)!;
  assert.ok(far.p.y >= 34, `the line's leg: the trail's far end, over the cave (${far.p.y})`);
  const leg = wayBack(runTrail, here, zombie, 22, 10)!;
  assert.ok(leg.i >= runTrail.length - 10);
  assert.equal(leg.p.y, 28, "ten points back: up the first stair past the cut");
  // The next leg from there, on the trail kept up to it.
  const next = wayBack(runTrail.slice(0, leg.i + 1), leg.p, zombie, 22, 10)!;
  assert.ok(next.p.y > leg.p.y);
});

test("the climb rule on a retreat's leg along the trail: a tower up to the trail's point it walks back to, no higher", () => {
  // The reaction began in the cave at y 16: three over it at most (5l).
  assert.equal(trailClimbGround(16, null), 16);
  assert.equal(builtTooHigh(16, { y: 23 }, { y: 24, toPlace: [{}] }, false), true, "the line: the tower at the cut is refused");
  // The leg back to the trail's point at feet y 28: the tower at the cut to 24 and on (25 is the stair's own).
  const held = trailClimbGround(16, 28);
  assert.equal(held, 25);
  assert.equal(builtTooHigh(held, { y: 23 }, { y: 24, toPlace: [{}] }, false), false);
  assert.equal(builtTooHigh(held, { y: 28 }, { y: 29, toPlace: [{}] }, false), true, "no tower above the trail's point");
  assert.equal(builtTooHigh(held, { y: 23 }, { y: 24, toPlace: [{}] }, true), true, "none while a shooter sees the bot, as ever");
  assert.equal(trailClimbGround(30, 28), 30, "never lowered");
});
