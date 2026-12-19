// Round 21a (docs/phases/21a.md), the owner's word of 2026-12-06 on z21e and z21f (both burned in mc.blazeCage): the cage built
// straight through while armoured and at half health or over, under it walled in at the bot's own cell, never into a blaze,
// healed only inside its walls, then on the same way. The pure halves (blazeCage.ts cageThroughKnobs): the health as the
// reflexes count it, armoured, the build through, the walls round a stand as they stand, and where the emergency walls in, on
// z21e's and z21f's spawner rooms (the fixtures 21a-z21e-cage and 21a-z21f-cage, read from the runs' worlds; the bots' own
// blocks and the fires taken out: the rooms as the cages started).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { armouredFor, buildsThroughNow, cageThroughKnobs, digBackStops, effectiveHealth, enclosureOf, roomToClearFor, strikerAmong, walledIn, wallInStand, WITHER_SHARE } from "./blazeCage";
import { shieldKind } from "./shield";
import { emergencyWalls, fillable, key, kindOf, planFor, type CellInfo, type CellLookup, type V3, type WorldNow } from "./cagePlan";
import { cagePhase, setCagePhase } from "./cagePhase";
import { readSite } from "./testing/siteFixture";
import { siteWorld } from "./testing/siteWorld";

test("21a: the knobs by default: the build through off (the site test: 6 dead of 32 against the line's 1 of 16), the rest on with fewer, the mark at half health (the owner's example)", () => {
  assert.deepEqual(cageThroughKnobs, { through: false, mark: 10, strike: true, here: true, enclosed: true, full: true, melee: true, guard: true, clear: true, fewer: true });
});

test("21a: the health as the reflexes count it: less the poison to come, less Wither's 4 (reflexes.ts fleeAt: 12 against 8)", () => {
  assert.equal(WITHER_SHARE, 4);
  assert.equal(effectiveHealth(14, 0, false), 14);
  assert.equal(effectiveHealth(12, 3, false), 9);
  assert.equal(effectiveHealth(13, 0, true), 9);
  assert.equal(effectiveHealth(16, 2, true), 10);
});

test("21a: armoured is the four pieces worn, none worn out (under 15 % of its durability: caution.ts wornOut)", () => {
  const iron = { maxDurability: 240, durabilityUsed: 20 };
  const gold = { maxDurability: 77, durabilityUsed: 30 };
  assert.equal(armouredFor([gold, iron, iron, iron]), true);
  assert.equal(armouredFor([null, iron, iron, iron]), false);
  assert.equal(armouredFor([gold, iron, iron]), false);
  assert.equal(armouredFor([{ maxDurability: 77, durabilityUsed: 70 }, iron, iron, iron]), false);
});

test("21a: the build goes through armoured at the mark or over; under it, unarmoured or with the knob off, not (the line's build)", () => {
  const on = { knob: true, armoured: true, mark: 10 };
  assert.equal(buildsThroughNow({ ...on, effective: 20 }), true);
  assert.equal(buildsThroughNow({ ...on, effective: 10 }), true);
  assert.equal(buildsThroughNow({ ...on, effective: 9.9 }), false);
  assert.equal(buildsThroughNow({ ...on, armoured: false, effective: 20 }), false);
  assert.equal(buildsThroughNow({ ...on, knob: false, effective: 20 }), false);
});

test("21a: while through, a mob at hand that strikes and is no blaze is fought as before (z21f's wither skeleton: 2 dead of 2 built through past it); blazes, plain mobs and mobs out of reach are not", () => {
  const mob = (name: string, inReach = true) => ({ name, kind: shieldKind({ name }), inReach });
  assert.equal(strikerAmong([mob("wither_skeleton")]), true);
  assert.equal(strikerAmong([mob("blaze"), mob("wither_skeleton")]), true);
  assert.equal(strikerAmong([mob("piglin_brute")]), true);
  assert.equal(strikerAmong([mob("zombified_piglin")]), true);
  assert.equal(strikerAmong([mob("blaze"), mob("blaze")]), false);
  assert.equal(strikerAmong([mob("magma_cube")]), false);
  assert.equal(strikerAmong([mob("wither_skeleton", false), mob("blaze")]), false);
  assert.equal(strikerAmong([]), false);
});

test("21a: while through, the room's mobs with the bot cleared first as the line does: two or more, or one under 14 (z21f's place: 6 dead of 9 without it)", () => {
  assert.equal(roomToClearFor(0, 20), false);
  assert.equal(roomToClearFor(1, 20), false);
  assert.equal(roomToClearFor(1, 14), false);
  assert.equal(roomToClearFor(1, 13.9), true);
  assert.equal(roomToClearFor(2, 20), true);
  assert.equal(roomToClearFor(5, 20), true);
});

test("21a: walled in is at its stand, the four sides at the feet and the head closed, no mob in with it; the cell over the head wanted but not counted", () => {
  const stand = { x: 0, y: 64, z: 0 };
  const closed = new Set<string>();
  for (const dy of [0, 1]) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) closed.add(key({ x: dx, y: 64 + dy, z: dz }));
  const isClosed = (p: V3): boolean => closed.has(key(p));
  const none = (): boolean => false;
  const e = enclosureOf(stand, stand, isClosed, none);
  assert.equal(walledIn(e), true);
  assert.deepEqual(e.over, { x: 0, y: 66, z: 0 });
  // Pushed out to the cell beside (z21e: a blaze's blows, from z -150.5 to -148.9): out of its walls.
  assert.equal(walledIn(enclosureOf(stand, { x: 0, y: 64, z: 1 }, isClosed, none)), false);
  // A side at the head open: not walled in, that side said.
  closed.delete(key({ x: -1, y: 65, z: 0 }));
  const open = enclosureOf(stand, stand, isClosed, none);
  assert.equal(walledIn(open), false);
  assert.deepEqual(open.sides, [{ x: -1, y: 65, z: 0 }]);
  closed.add(key({ x: -1, y: 65, z: 0 }));
  // A blaze in the head's cell: walled in with it is not walled in.
  const blaze = enclosureOf(stand, stand, isClosed, (p) => key(p) === key({ x: 0, y: 65, z: 0 }));
  assert.equal(blaze.mobIn, true);
  assert.equal(walledIn(blaze), false);
});

const FULL_SHAPE = "0,0,0,1,1,1";
function placeOf(site: string, own: string[]): { lookup: CellLookup; world: WorldNow } {
  const w = siteWorld(readSite(site), () => "minecraft:netherrack");
  const K = readSite(site).kept;
  // The rooms as the cages started: the bots' cobblestone (all of it theirs: a fortress has none), their netherrack walls and the fires out.
  for (let x = K.x0; x <= K.x1; x++) for (let y = K.y0; y <= K.y1; y++) for (let z = K.z0; z <= K.z1; z++) {
    const b = w.getBlock(new Vec3(x, y, z));
    if (b && (b.name === "cobblestone" || b.name === "fire" || own.includes(`${x},${y},${z}`))) w.setBlockStateId(new Vec3(x, y, z), 0);
  }
  const full = (p: V3): boolean => {
    const b = w.getBlock(new Vec3(p.x, p.y, p.z)) as unknown as { boundingBox?: string; shapes?: number[][] } | null;
    return !!b && b.boundingBox === "block" && Array.isArray(b.shapes) && b.shapes.length === 1 && b.shapes[0].join() === FULL_SHAPE;
  };
  const lookup: CellLookup = (x, y, z): CellInfo | null => {
    const b = w.getBlock(new Vec3(x, y, z));
    return b ? { name: b.name, full: full({ x, y, z }) } : null;
  };
  const world: WorldNow = { full, open: (p) => fillable(kindOf(lookup(p.x, p.y, p.z))), post: (p) => /fence/.test(lookup(p.x, p.y, p.z)?.name ?? "") };
  return { lookup, world };
}

/** z21e's netherrack of its own at the death: the second emergency's five walls, the north wall's top row, the roof's edge. */
const Z21E_OWN = ["53,74,-151", "52,74,-150", "53,75,-151", "52,75,-150", "52,76,-151", "52,76,-152", "53,76,-152", "54,76,-152", "55,76,-152", "56,77,-151", "56,77,-150", "56,77,-149", "56,77,-148", "56,77,-147", "55,77,-148", "55,77,-147"];

test("21a: cageThroughKnobs.fewer (on): a cell a step away only where its walls take 2 or more fewer blocks than the own cell's (more than 5), none with a mob in it, closable from it (z21e's room)", () => {
  const { lookup, world } = placeOf("21a-z21e-cage", Z21E_OWN);
  const plan = planFor(lookup, { x: 54, y: 74, z: -149 }, 3);
  const sides = (s: V3): V3[] | null => emergencyWalls(plan, world, s)?.cells.filter((c) => c.y !== s.y + 2) ?? null;
  let moved = 0;
  for (const s of plan.stands.filter((p) => p.y === 74)) {
    const own = wallInStand(plan, lookup, s, sides);
    const c = wallInStand(plan, lookup, s, sides, () => false, true);
    assert.ok(own && c, key(s));
    if (key(c.stand) === key(own.stand)) continue;
    moved++;
    assert.equal(Math.abs(c.stand.x - s.x) + Math.abs(c.stand.z - s.z), 1, key(s));
    assert.ok(c.closable, key(s));
    if (key(own.stand) === key(s)) {
      const n = sides(s)!.length;
      assert.ok(n > 5 && sides(c.stand)!.length <= n - 2, `${key(s)}: ${n} against ${sides(c.stand)!.length}`);
    }
    // The cell a step away with a mob in it: never that one.
    const withMob = wallInStand(plan, lookup, s, sides, (p) => key(p) === key(c.stand), true);
    assert.ok(withMob && key(withMob.stand) !== key(c.stand), key(s));
  }
  assert.ok(moved > 0);
});

test("21a: z21e's room: the emergency at the bot's own cell where its sides go in from it (the run's second, from (52, 74, -148): there, not the corner the line took with a blaze in it); at the open east side's middle, a step beside", () => {
  const { lookup, world } = placeOf("21a-z21e-cage", Z21E_OWN);
  const plan = planFor(lookup, { x: 54, y: 74, z: -149 }, 3);
  const sides = (s: V3): V3[] | null => emergencyWalls(plan, world, s)?.cells.filter((c) => c.y !== s.y + 2) ?? null;
  // The run's second emergency: the bot at (52.3, 74, -148.x); the line's corner choice (the fewest blocks) is another cell.
  const here = wallInStand(plan, lookup, { x: 52, y: 74, z: -148 }, sides);
  assert.deepEqual(here, { stand: { x: 52, y: 74, z: -148 }, closable: true });
  const corner = emergencyWalls(plan, world);
  assert.ok(corner && key(corner.stand) !== "52,74,-148", JSON.stringify(corner));
  // Every stand of the room's floor but the east side's middle closes where it is.
  for (const s of plan.stands.filter((p) => p.y === 74)) {
    const c = wallInStand(plan, lookup, s, sides);
    if (key(s) === "56,74,-149") continue;
    assert.deepEqual(c, { stand: s, closable: true }, key(s));
  }
  // (56, 74, -149): the cell east of it (57, 74, -149) open over the drop with nothing beside it: no face from inside. A step
  // beside, the one with a mob in it passed over.
  const east = wallInStand(plan, lookup, { x: 56, y: 74, z: -149 }, sides);
  assert.ok(east && east.closable && Math.abs(east.stand.z + 149) === 1 && east.stand.x === 56, JSON.stringify(east));
  const other = wallInStand(plan, lookup, { x: 56, y: 74, z: -149 }, sides, (s) => key(s) === key(east!.stand));
  assert.ok(other && other.closable && key(other.stand) !== key(east!.stand), JSON.stringify(other));
  // A blaze in the bot's own cell (the owner: "not inside a blaze"): a step beside with none, closable from there.
  const besideBlaze = wallInStand(plan, lookup, { x: 52, y: 74, z: -148 }, sides, (s) => key(s) === "52,74,-148");
  assert.ok(besideBlaze && besideBlaze.closable && key(besideBlaze.stand) !== "52,74,-148" && Math.abs(besideBlaze.stand.x - 52) + Math.abs(besideBlaze.stand.z + 148) === 1, JSON.stringify(besideBlaze));
  // Blazes in it and in every cell round: its own all the same, said not closable (tried again each pass).
  assert.deepEqual(wallInStand(plan, lookup, { x: 52, y: 74, z: -148 }, sides, () => true), { stand: { x: 52, y: 74, z: -148 }, closable: false });
  // On top of the spawner (the first server test's middle wall emergency: walled "in" up there, its sides with no face, healed
  // 24 s with them open): the room's floor stand nearest it whose walls close, a step down.
  const top = wallInStand(plan, lookup, { x: 54, y: 75, z: -149 }, sides);
  assert.ok(top && top.closable && top.stand.y === 74 && Math.abs(top.stand.x - 54) + Math.abs(top.stand.z + 149) === 1, JSON.stringify(top));
  // The stand it was walled at passed over (its walls would not close in the event): the nearest other one.
  const elsewhere = wallInStand(plan, lookup, { x: 52, y: 74, z: -148 }, sides, (s) => key(s) === "52,74,-148" || key(s) === key(besideBlaze!.stand));
  assert.ok(elsewhere && elsewhere.closable && key(elsewhere.stand) !== "52,74,-148" && key(elsewhere.stand) !== key(besideBlaze!.stand), JSON.stringify(elsewhere));
});

test("21a: z21f's room as the cage started: an emergency from (-34, 67, 43), where the run's second one began, walls in there (the line's took the corner (-38, 67, 44), blaze 25108 in it)", () => {
  const { lookup, world } = placeOf("21a-z21f-cage", ["-37,68,44"]);
  const plan = planFor(lookup, { x: -36, y: 67, z: 42 }, 3);
  const sides = (s: V3): V3[] | null => emergencyWalls(plan, world, s)?.cells.filter((c) => c.y !== s.y + 2) ?? null;
  assert.deepEqual(wallInStand(plan, lookup, { x: -34, y: 67, z: 43 }, sides), { stand: { x: -34, y: 67, z: 43 }, closable: true });
});

test("21a: the build's phase carries `through` only while the skill sets it (the reflexes' flight and shield stand back then); set again without it, or the closing, drops it", () => {
  const bot = {} as unknown as import("mineflayer").Bot;
  const interior = { x0: 0, y0: 64, z0: 0, x1: 4, y1: 66, z1: 4 };
  setCagePhase(bot, "build", interior, true);
  assert.equal(cagePhase(bot)?.through, true);
  const since = cagePhase(bot)?.since;
  setCagePhase(bot, "build", interior);
  assert.equal(cagePhase(bot)?.through, undefined);
  assert.equal(cagePhase(bot)?.since, since);
  setCagePhase(bot, "build", interior, true);
  setCagePhase(bot, "farm", interior);
  assert.equal(cagePhase(bot)?.through, undefined);
  setCagePhase(bot, null);
  assert.equal(cagePhase(bot), null);
});

test("21a: the emergency's walls dug back no further once its rule is due again (enclosed); the line digs to the last", () => {
  // The under-fire case with four blazes, traced: healed to 20, then dug back among the room's blazes: at 14.1 with 5.9 lost in
  // 5 s not due yet, at 11.0 with 7.1 lost due (the rest kept); the line dug on to 7.4 and died in the next walls.
  assert.equal(digBackStops(true, 20, 0), false);
  assert.equal(digBackStops(true, 14.1, 5.9), false);
  assert.equal(digBackStops(true, 11.0, 7.1), true);
  assert.equal(digBackStops(true, 7.4, 0), true);
  assert.equal(digBackStops(false, 7.4, 12.6), false);
});
