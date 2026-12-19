// Round 10r, the death of z10i-s8 (2026-11-25, 97.3 min, the line 2b3fbce, "killed by Witch using magic" in full iron with
// a diamond sword): the flight from a witch 1.6 off took 9e's way round, a ramp down into a pocket whose one way out was
// back past the witch; it followed, and the poison and the harming took 20 to 8.7; the next flight hopped from nook to
// nook in its throw and turned back to it. The flight's refuge out of a witch's throw first, of those one with a way on
// (witchWays.ts pickWitchRefuge's tiers, witchRoomReader), the way there out of its throw when the bot is out of it, the
// plain pick never back into it (reflexes.ts backIntoWitch); the way round 9e reads (witchWayRound) out of its throw and no
// dead end; on the run's own cave (the fixture 10r-z10i-witch, read from server 8 after the death). And the close fight
// of the measurement (witch.ts witchAnswer's `close`, WITCH10R_CLOSE=fight only).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { backIntoWitch, reachableCells } from "./reflexes";
import { readSite } from "./testing/siteFixture";
import { siteWorld, type SiteWorld } from "./testing/siteWorld";
import { WITCH_CLOSE, closeFightGear, witchAnswer, witchKnobs, type WitchState } from "./witch";
import { WITCH_HIDE_RANGE, WITCH_ROOM, WITCH_THROW, pastWitch, pickWitchRefuge, witchRoomReader, witchWaysKnobs, witchesSightOf, type WitchRefugeCell } from "./witchWays";

type Box = { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number };
type P = { x: number; y: number; z: number };
/** A world of a rule alone (every cell of `box` by it, the rest by y: stone under 100, air above). */
function ruleWorld(rule: (x: number, y: number, z: number) => string, box: Box): SiteWorld {
  return siteWorld({ name: "rule", dim: "overworld", kept: box, from: "test", palette: [], rows: [] }, (x, y, z) => (x >= box.x0 && x <= box.x1 && z >= box.z0 && z <= box.z1 && y >= box.y0 && y <= box.y1 ? rule(x, y, z) : y < 100 ? "minecraft:stone" : "minecraft:air"));
}
const lookupOf = (world: SiteWorld) => (x: number, y: number, z: number): { name: string; boundingBox: string } | null => {
  const b = world.getBlock(new Vec3(x, y, z));
  return b ? { name: b.name, boundingBox: b.boundingBox } : null;
};
const rayOf = (world: SiteWorld) => (from: Vec3, dir: Vec3, range: number): unknown => world.raycast(from, dir, range);
const fromWitch = (c: P, w: P): number => Math.hypot(c.x + 0.5 - w.x, c.y - w.y, c.z + 0.5 - w.z);

/**
 * Stone from y 100 to 102 but where carved: an open hall x -40 to -1, z -20 to 20; a corridor 2 wide x 0 to 11, z 0 to 1;
 * a room x 12 to 19, z -3 to 4 at its end (a pocket whose one way out is the corridor).
 */
const POCKET_BOX: Box = { x0: -48, x1: 47, y0: 96, y1: 111, z0: -48, z1: 47 };
const pocketWorld = ruleWorld((x, y, z) => {
  if (y < 100) return "minecraft:stone";
  if (y > 102) return "minecraft:stone";
  const hall = x >= -40 && x <= -1 && z >= -20 && z <= 20;
  const corridor = x >= 0 && x <= 11 && z >= 0 && z <= 1;
  const room = x >= 12 && x <= 19 && z >= -3 && z <= 4;
  return hall || corridor || room ? "minecraft:air" : "minecraft:stone";
}, POCKET_BOX);

function searchOf(world: SiteWorld, feet: P, witches: P[]): { cells: ReturnType<typeof reachableCells>; sight: (c: P) => number; room: (c: P) => boolean } {
  const ray = rayOf(world);
  const sightXYZ = (x: number, y: number, z: number): number => witchesSightOf(ray, witches, { x, y, z }, WITCH_HIDE_RANGE);
  const cells = reachableCells(lookupOf(world), feet, 2500, 48, { dry: true, sight: sightXYZ });
  assert.ok(cells.moves, "the search's moves with the sight read");
  return { cells, sight: (c) => sightXYZ(c.x, c.y, c.z), room: witchRoomReader(cells, cells.moves!, feet, 48, 2500) };
}

test("10r: witchRoomReader: a pocket whose one way out is the way there is a dead end; the open hall, and a way on past the search's edge, are not", () => {
  const feet = { x: -3, y: 100, z: 0 };
  const { room } = searchOf(pocketWorld, feet, []);
  assert.equal(room({ x: 16, y: 100, z: 0 }), false, "the room at the corridor's end: 64 cells and the corridor's last, shut in");
  assert.equal(room({ x: 18, y: 100, z: 3 }), false);
  assert.equal(room({ x: -30, y: 100, z: 0 }), true, "the hall: more than WITCH_ROOM cells round the way there");
  assert.equal(room({ x: -20, y: 100, z: 15 }), true);
  // A tunnel 2 wide and 70 long from the bot: its cells past the search's radius (48) go on.
  const tunnel = ruleWorld((x, y, z) => (y < 100 || y > 102 || x < 0 || x > 70 || z < 0 || z > 1 ? "minecraft:stone" : "minecraft:air"), POCKET_BOX);
  const t = searchOf(tunnel, { x: 0, y: 100, z: 0 }, []);
  assert.equal(t.room({ x: 30, y: 100, z: 0 }), true, "the tunnel goes on past the search's edge");
  // The same tunnel shut at 40: a dead end of 2 by 10 past the refuge.
  const shut = ruleWorld((x, y, z) => (y < 100 || y > 102 || x < 0 || x > 40 || z < 0 || z > 1 ? "minecraft:stone" : "minecraft:air"), POCKET_BOX);
  assert.equal(searchOf(shut, { x: 0, y: 100, z: 0 }, []).room({ x: 30, y: 100, z: 0 }), false);
  assert.ok(WITCH_ROOM >= 200);
});

test("10r: pickWitchRefuge: out of the witch's throw before a nook in it; of those one with a way on before a dead end; without a reader (the group flight) or WITCH10R=off: 9e's", () => {
  // The bot in the hall at the corridor's mouth, a witch 7 south of it in the hall: the room at the corridor's end is out
  // of its sight (9e's bonus) but a dead end; the hall north and west is in its sight, out of its throw, with a way on.
  const feet = { x: -3, y: 100, z: 0 };
  const bot = { x: -2.5, y: 100, z: 0.5 };
  const witch = { x: -2.5, y: 100, z: 7.5 };
  const { cells, sight, room } = searchOf(pocketWorld, feet, [witch]);
  const fix = pickWitchRefuge(cells, bot, [], [witch], sight, new Set(), undefined, room);
  assert.ok(fix, "a refuge");
  assert.equal(fix!.beyond, true, `out of its throw: ${JSON.stringify(fix)}`);
  assert.equal(fix!.open, true, `a way on from it: ${JSON.stringify(fix)}`);
  assert.ok(fix!.x < 0, `in the hall, not the pocket: ${JSON.stringify(fix)}`);
  assert.ok(fromWitch(fix!, witch) >= WITCH_THROW);
  witchWaysKnobs.out = false;
  try {
    const line = pickWitchRefuge(cells, bot, [], [witch], sight, new Set(), undefined, room);
    // 9e's: round the corner into the corridor, out of its sight, in its throw (7 off), the dead end behind it.
    assert.ok(line && line.x >= 0 && line.clear && fromWitch(line, witch) < WITCH_THROW, `9e's: a nook in the corridor to the pocket: ${JSON.stringify(line)}`);
  } finally {
    witchWaysKnobs.out = true;
  }
  // Without a reader of the way on (the group flight's call): 9e's pick as it was.
  const noRoom = pickWitchRefuge(cells, bot, [], [witch], sight);
  witchWaysKnobs.out = false;
  try {
    const nine = pickWitchRefuge(cells, bot, [], [witch], sight);
    assert.deepEqual(noRoom && { x: noRoom.x, y: noRoom.y, z: noRoom.z }, nine && { x: nine.x, y: nine.y, z: nine.z });
  } finally {
    witchWaysKnobs.out = true;
  }
  const anyWay = (): boolean => true;

  // A nook out of its sight 9 off against open cells beyond its throw in its sight (pure: cells, approach and sight given).
  const w = { x: 0.5, y: 100, z: 0.5 };
  const start = { x: 6.5, y: 100, z: 0.5 };
  const nook: WitchRefugeCell = { x: 7, y: 100, z: 6, steps: 6, approach: 6 };
  const far: WitchRefugeCell = { x: 20, y: 100, z: 0, steps: 14, approach: 6 };
  const seen = (c: P): number => (c.x === nook.x && c.z === nook.z ? Infinity : fromWitch(c, w));
  const picked = pickWitchRefuge([nook, far], start, [], [w], seen, new Set(), undefined, anyWay);
  assert.equal(picked?.x, far.x, `out of its throw first: ${JSON.stringify(picked)}`);
  witchWaysKnobs.out = false;
  try {
    assert.equal(pickWitchRefuge([nook, far], start, [], [w], seen, new Set(), undefined, anyWay)?.x, nook.x, "9e's: the nook out of its sight (its bonus)");
  } finally {
    witchWaysKnobs.out = true;
  }
  // Only nooks in its throw: the best of them (the flight still goes somewhere).
  assert.equal(pickWitchRefuge([nook], start, [], [w], seen, new Set(), undefined, anyWay)?.beyond, false);
  assert.equal(pickWitchRefuge([nook, far], start, [], [w], seen)?.x, nook.x, "no reader (the group flight): 9e's");
});

test("10r: pickWitchRefuge: out of the throw, the way to a refuge never comes back into it (9e let it to 1 within)", () => {
  // The bot 14 off the witch: a refuge whose way comes to 11.5 of it in its sight is ruled out now; 9e's rule (under 11) let it.
  const w = { x: 0.5, y: 100, z: 0.5 };
  const start = { x: 14.5, y: 100, z: 0.5 };
  const back: WitchRefugeCell = { x: 14, y: 100, z: 20, steps: 10, approach: 11.5 };
  const on: WitchRefugeCell = { x: 30, y: 100, z: 0, steps: 20, approach: 14 };
  const clear = (): number => Infinity;
  const anyWay = (): boolean => true;
  assert.equal(pickWitchRefuge([back, on], start, [], [w], clear, new Set(), undefined, anyWay)?.x, on.x);
  assert.equal(pickWitchRefuge([back, on], start, [], [w], clear)?.x, back.x, "no reader (the group flight): 9e's");
  witchWaysKnobs.out = false;
  try {
    assert.equal(pickWitchRefuge([back, on], start, [], [w], clear, new Set(), undefined, anyWay)?.x, back.x, "9e's: its way to 11.5 of it was let");
  } finally {
    witchWaysKnobs.out = true;
  }
  // In its throw (9.6 off) as 9e: no nearer than now less 1.
  const inThrow = { x: 10.1, y: 100, z: 0.5 };
  assert.equal(pickWitchRefuge([{ ...on, approach: 8.7 }], inThrow, [], [w], clear, new Set(), undefined, anyWay)?.x, on.x);
  assert.equal(pickWitchRefuge([{ ...on, approach: 8.5 }], inThrow, [], [w], clear, new Set(), undefined, anyWay), null);
});

test("10r: backIntoWitch: the plain pick past a witch, or its way into its throw (nearer than now, in it), is no leg", () => {
  const w = { x: 0.5, y: 100, z: 0.5 };
  const at = { x: 10.5, y: 100, z: 0.5 };
  assert.equal(backIntoWitch(at, { x: -6, z: 0 }, [w]), true, "past it");
  assert.equal(backIntoWitch(at, { x: 10, z: 20, approach: 3 }, [w]), true, "its way by it at 3");
  assert.equal(backIntoWitch(at, { x: 10, z: 20, approach: 9.5 }, [w]), false, "no nearer than now less 1");
  assert.equal(backIntoWitch(at, { x: 30, z: 0 }, [w]), false, "away, its way never in its sight");
  assert.equal(backIntoWitch({ x: 20.5, y: 100, z: 0.5 }, { x: 30, z: 10, approach: 11 }, [w]), true, "out of its throw, its way back into it");
  assert.equal(backIntoWitch(at, { x: -6, z: 0 }, []), false, "no witch");
  assert.equal(pastWitch(at, { x: -6, z: 0 }, [w]), true);
});

test("10r: z10i-s8's cave (the fixture): the meeting's way round was a dead end (no way round: 9e's own fight); the second flight's refuge out of its throw, not the nook 9 off", () => {
  const world = siteWorld(readSite("10r-z10i-witch"), (_x, y) => (y < 0 ? "minecraft:deepslate" : "minecraft:stone"));
  // 96.85: the bot where the line's first leg goes down the ramp as the run's did, the witch 1.6 off (witch10r.itest "meet").
  const meetBot = { x: -18078.5, y: 1, z: -16847.5 };
  const meetWitch = { x: -18077.4, y: 1, z: -16846.4 };
  const meet = searchOf(world, { x: -18079, y: 1, z: -16848 }, [meetWitch]);
  const pick = pickWitchRefuge(meet.cells, meetBot, [], [meetWitch], meet.sight, new Set(), undefined, meet.room);
  assert.ok(pick, "a refuge");
  assert.ok(pick!.x <= -18088 && pick!.y < 0, `down the ramp (the run's way): ${JSON.stringify(pick)}`);
  assert.equal(pick!.open, false, `a dead end: the pocket under the ramp: ${JSON.stringify(pick)}`);
  // witchWayRound's reading: clear, out of its throw, a way on; here none, so 9e's "no way round it" (the fight, health 20).
  const wayRound = !!pick && pick.clear && pick.beyond && pick.open !== false;
  assert.equal(wayRound, false);
  witchWaysKnobs.out = false;
  try {
    const line = pickWitchRefuge(meet.cells, meetBot, [], [meetWitch], meet.sight);
    assert.ok(line && line.clear, `9e's: the same ramp, a way round: ${JSON.stringify(line)}`);
  } finally {
    witchWaysKnobs.out = true;
  }

  // 97.13: the second flight, the bot in the pocket at (-18119.8, -14, -16844.4), the witch at (-18113.1, -14, -16849.8).
  const secondBot = { x: -18119.8, y: -14, z: -16844.4 };
  const secondWitch = { x: -18113.1, y: -14, z: -16849.8 };
  const second = searchOf(world, { x: -18120, y: -14, z: -16845 }, [secondWitch]);
  const fix = pickWitchRefuge(second.cells, secondBot, [], [secondWitch], second.sight, new Set(), undefined, second.room);
  assert.ok(fix, "a refuge");
  assert.ok(fromWitch(fix!, secondWitch) >= WITCH_THROW, `out of its throw: ${JSON.stringify(fix)} ${fromWitch(fix!, secondWitch)}`);
  assert.equal(fix!.clear, true, `out of its sight: ${JSON.stringify(fix)}`);
  assert.equal(pastWitch(secondBot, fix!, [secondWitch]), false);
  witchWaysKnobs.out = false;
  try {
    const line = pickWitchRefuge(second.cells, secondBot, [], [secondWitch], second.sight);
    assert.ok(line && fromWitch(line, secondWitch) < WITCH_THROW, `9e's: the nook in its throw: ${JSON.stringify(line)} ${line && fromWitch(line, secondWitch)}`);
  } finally {
    witchWaysKnobs.out = true;
  }
});

test("10r: z7e-s2's cavern (9e's fixture): the flight's refuge as 9e's, with a way on from it", () => {
  const world = siteWorld(readSite("9e-z7e-witch"), (_x, y) => (y < 0 ? "minecraft:deepslate" : "minecraft:stone"));
  const bot = { x: 7676.3, y: 18, z: 16848.6 };
  const witch = { x: 7685.5, y: 17, z: 16851.5 };
  const skeletons = [{ position: { x: 7674.9, y: 18, z: 16848.1 } }, { position: { x: 7678.1, y: 17, z: 16847.9 } }];
  const s = searchOf(world, { x: 7676, y: 18, z: 16848 }, [witch]);
  const fix = pickWitchRefuge(s.cells, bot, skeletons, [witch], s.sight, new Set(), undefined, s.room);
  witchWaysKnobs.out = false;
  let line: ReturnType<typeof pickWitchRefuge> = null;
  try {
    line = pickWitchRefuge(s.cells, bot, skeletons, [witch], s.sight);
  } finally {
    witchWaysKnobs.out = true;
  }
  assert.ok(fix && line);
  assert.deepEqual({ x: fix!.x, y: fix!.y, z: fix!.z }, { x: line!.x, y: line!.y, z: line!.z }, "the same refuge");
  assert.equal(fix!.open, true);
});

const state = (over: Partial<WitchState> = {}): WitchState => ({ witches: [{ id: 7, distance: 1.6, seen: true }], others: [], health: 20, weapon: "diamond_sword", ...over });

test("10r: witchAnswer's close fight (the owner's word, on by default; WITCH10R_CLOSE=off): at hand in the full kit, the fight where 9e walks round; 8i's away kept", () => {
  assert.equal(witchKnobs.closeFight, true, "on by default");
  assert.equal(WITCH_CLOSE, 3);
  assert.equal(witchAnswer(state({ round: true, wayRound: true, fledFromIt: 0 }))?.answer, "away", "9e: walked round");
  const close = witchAnswer(state({ round: true, wayRound: true, fledFromIt: 0, close: true }));
  assert.equal(close?.answer, "fight");
  assert.match(close!.why, /at hand and the bot in the full kit/);
  // What 8i sends away stays away: low health, a striker by it.
  assert.equal(witchAnswer(state({ round: true, wayRound: true, close: true, health: 10 }))?.answer, "away");
  assert.equal(witchAnswer(state({ round: true, close: true, others: [{ name: "skeleton", distance: 4, kind: "projectile" }] }))?.answer, "away");
});

test("10r: closeFightGear: the full kit (15 armour points, worn-out pieces left out by the caller's read), a shield, an iron sword or better", () => {
  assert.equal(closeFightGear({ weapon: "diamond_sword", armour: 15, shield: true }), true, "z10i-s8's kit");
  assert.equal(closeFightGear({ weapon: "iron_sword", armour: 15, shield: true }), true);
  assert.equal(closeFightGear({ weapon: "netherite_sword", armour: 20, shield: true }), true);
  assert.equal(closeFightGear({ weapon: "stone_sword", armour: 15, shield: true }), false, "a stone sword");
  assert.equal(closeFightGear({ weapon: "iron_axe", armour: 15, shield: true }), false, "an axe");
  assert.equal(closeFightGear({ weapon: "diamond_sword", armour: 15, shield: false }), false, "no shield");
  assert.equal(closeFightGear({ weapon: "diamond_sword", armour: 13, shield: true }), false, "an iron piece missing (or worn out)");
  assert.equal(closeFightGear({ weapon: null, armour: 20, shield: true }), false);
});
