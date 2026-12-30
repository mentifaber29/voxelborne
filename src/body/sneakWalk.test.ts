// Round mode2 (docs/phases/mode2.md): the pure halves of mc.sneakTo (sneakWalk.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { LOOKING } from "../brain/apiReference";
import { trackCalls } from "./calls";
import { MC_NAMES } from "./program";
import { CROUCH_CLICKS, CROUCH_KEEPS, HEARD_WITHIN, chestOf, NO_STEP_ON, SNEAK_MS, crouchClock, crouched, diagonalOpen, hearsNear, levelAhead, noLoudLadders, onSculk, sneakKnobs, slidesDown, sneakTime, standUp, stepsDown, stepsUp, WOOL_KEPT, woolCarried, woolMovements, type CellSaid } from "./sneakWalk";

test("mode2: a body stands on sculk when the sensor or shrieker is in its feet's cell or the one under it", () => {
  const world = new Map<string, string>([
    ["0,10,0", "sculk_shrieker"],
    ["3,9,0", "sculk_sensor"],
    ["6,9,0", "calibrated_sculk_sensor"],
    ["9,9,0", "sculk"],
    ["12,12,0", "sculk_sensor"]
  ]);
  const nameAt = (x: number, y: number, z: number): string | null => world.get(`${x},${y},${z}`) ?? "air";
  assert.equal(onSculk(nameAt, { x: 0, y: 10, z: 0 }), true, "in the shrieker's own cell (it is half a block high)");
  assert.equal(onSculk(nameAt, { x: 3, y: 10, z: 0 }), true, "over the sensor");
  assert.equal(onSculk(nameAt, { x: 6, y: 10, z: 0 }), true, "over a calibrated sensor");
  assert.equal(onSculk(nameAt, { x: 9, y: 10, z: 0 }), false, "plain sculk is a floor as any other");
  assert.equal(onSculk(nameAt, { x: 12, y: 10, z: 0 }), false, "a sensor two over the head is none stood on");
  assert.equal(onSculk(nameAt, { x: 1, y: 10, z: 0 }), false, "beside the shrieker");
  assert.deepEqual([...NO_STEP_ON].sort(), ["calibrated_sculk_sensor", "sculk_sensor", "sculk_shrieker"]);
});

test("mode2: a step down is one on the ground with the way's next point lower and beside the feet", () => {
  const feet = { x: 4.5, y: 10, z: 4.5 };
  assert.equal(stepsDown(feet, true, { x: 5.5, y: 9, z: 4.5 }), true, "the next point is the middle of the block's top one down and beside");
  assert.equal(stepsDown(feet, true, { x: 5.5, y: 10, z: 4.5 }), false, "level");
  assert.equal(stepsDown(feet, true, { x: 5.5, y: 11, z: 4.5 }), false, "a step up");
  assert.equal(stepsDown(feet, true, { x: 5.5, y: 9.5, z: 4.5 }), false, "half a block down (a slab, a stair) is walked: the sneak does not hold the feet there");
  assert.equal(stepsDown(feet, false, { x: 5.5, y: 9, z: 4.5 }), false, "in the air: jumped already");
  assert.equal(stepsDown({ x: 3.6, y: 10, z: 4.5 }, true, { x: 5.5, y: 9, z: 4.5 }), false, "not at the edge yet: 1.9 from the point");
  assert.equal(stepsDown(feet, true, undefined), false, "no way known yet");
});

test("mode2: a diagonal step is a sneaking walk's only with both cells beside it free and floored", () => {
  // Cells from the feet: "floor" can be stood on, "wall" fills the cell, nothing named is air.
  const cells = (named: Record<string, "floor" | "wall">) => (dx: number, dy: number, dz: number): CellSaid => {
    const is = named[`${dx},${dy},${dz}`];
    return { safe: !is, physical: !!is };
  };
  const dir = { x: 1, z: -1 };
  const open = { "1,-1,0": "floor", "0,-1,-1": "floor", "1,-1,-1": "floor" } as const;
  assert.equal(diagonalOpen(cells(open), dir), true, "an open floor");
  // The city's place (the round's first walks): a wall on one side, a hole one deep on the other.
  assert.equal(diagonalOpen(cells({ "1,-2,0": "floor", "0,-1,-1": "wall", "0,0,-1": "wall", "0,1,-1": "wall", "1,-1,-1": "floor" }), dir), false, "a wall and a hole");
  assert.equal(diagonalOpen(cells({ ...open, "0,0,-1": "wall" }), dir), false, "a block at the feet's height on one side");
  assert.equal(diagonalOpen(cells({ ...open, "1,1,0": "wall" }), dir), false, "a block at the head's height on the other");
  assert.equal(diagonalOpen(cells({ "0,-1,-1": "floor", "1,-1,-1": "floor" }), dir), false, "a hole on one side alone: its edge holds a sneaking body");
});

test("mode2: a sneaking walk's time is the program's, else by the way's length and never under two minutes", () => {
  assert.equal(sneakTime(10), SNEAK_MS);
  assert.equal(sneakTime(100), 220000);
  assert.equal(sneakTime(100, 30000), 30000);
  assert.equal(sneakTime(100, 0), 220000, "no time named");
  assert.deepEqual(sneakKnobs, { sneak: true, offSculk: true, corners: true, keyHeld: true, spend: true, click: true, stepUp: true, programSteps: true, ladders: true, wool: true, digs: true, letGo: true });
});

test("mode2: a sculk sensor in the cube round the feet hears a step; a shrieker and plain sculk hear none", () => {
  const at = (named: Record<string, string>) => (x: number, y: number, z: number): string | null => named[`${x},${y},${z}`] ?? "air";
  const feet = { x: 0.5, y: 10, z: 0.5 };
  assert.equal(hearsNear(at({}), feet), false);
  assert.equal(hearsNear(at({ "5,10,0": "sculk_sensor" }), feet), true);
  assert.equal(hearsNear(at({ [`${HEARD_WITHIN},10,0`]: "calibrated_sculk_sensor" }), feet), true, "at the cube's side");
  assert.equal(hearsNear(at({ [`${HEARD_WITHIN + 1},10,0`]: "sculk_sensor" }), feet), false, "one beyond it");
  assert.equal(hearsNear(at({ "0,3,-4": "sculk_sensor" }), feet), true, "below");
  assert.equal(hearsNear(at({ "2,10,0": "sculk_shrieker", "1,9,0": "sculk" }), feet), false, "a shrieker hears nothing itself");
  assert.equal(hearsNear(() => null, feet), false, "nothing loaded");
});

test("mode2: the tick with the key up is taken only where the floor goes on level", () => {
  const floor = (holes: string[]) => (x: number, y: number, z: number): string | null => (y === 9 && !holes.includes(`${x},${z}`) ? "stone" : "air");
  const east = { x: 1, z: 0 };
  assert.equal(levelAhead(floor([]), { x: 0.5, y: 10, z: 0.5 }, east), true);
  assert.equal(levelAhead(floor(["1,0"]), { x: 0.5, y: 10, z: 0.5 }, east), false, "an edge right ahead");
  assert.equal(levelAhead(floor(["1,0"]), { x: 0.3, y: 10, z: 0.5 }, east), false, "an edge within 1.2 blocks");
  assert.equal(levelAhead(floor(["2,0"]), { x: 0.2, y: 10, z: 0.5 }, east), true, "an edge beyond that");
  assert.equal(levelAhead(() => null, { x: 0.5, y: 10, z: 0.5 }, east), false, "nothing loaded");
  // On a carpet (the feet a sixteenth up): the carpet's own cell is the floor.
  const carpet = (x: number, y: number, z: number): string | null => (y === 10 ? "gray_carpet" : y === 9 ? "stone" : "air");
  assert.equal(levelAhead(carpet, { x: 0.5, y: 10.0625, z: 0.5 }, east), true);
});

test("mode2: the calls that leave a crouching body crouched are the looks and what a crouching player does", () => {
  // The looks: the functions that return at once (the reference's first table).
  const looks = Object.keys(LOOKING);
  for (const name of looks) assert.ok(CROUCH_KEEPS.has(name), `${name} moves nothing`);
  const known = new Set<string>(MC_NAMES);
  for (const name of CROUCH_KEEPS) assert.ok(known.has(name), `${name} is an mc function`);
  assert.deepEqual(
    [...CROUCH_KEEPS].filter((name) => !looks.includes(name)).sort(),
    ["buryWarden", "chat", "eat", "equip", "place", "sneakTo", "wait", "whisper"]
  );
  // The storage calls keep the crouch at a chest in reach alone: no list of the calls that always keep it holds them.
  assert.deepEqual([...CROUCH_CLICKS].sort(), ["chestContents", "deposit", "withdraw"]);
  for (const name of CROUCH_CLICKS) assert.ok(known.has(name) && !CROUCH_KEEPS.has(name), name);
  // Where each of them names its chest (api.ts: chestContents(position), withdraw and deposit(items, { position })).
  const chest = { x: 1, y: 2, z: 3 };
  assert.equal(chestOf("chestContents", [chest]), chest);
  assert.equal(chestOf("withdraw", [{ echo_shard: 1 }, { position: chest }]), chest);
  assert.equal(chestOf("deposit", [{ cobblestone: 4 }, { position: chest }]), chest);
  assert.equal(chestOf("withdraw", [{ echo_shard: 1 }]), undefined, "the nearest chest in sight: none named, the body stands up");
  assert.equal(chestOf("chestContents", []), undefined);
});

test("mode2: with no sneaking walk made, nothing is asked before a program's calls and nothing is held", () => {
  const bot = { emit: () => true } as unknown as Bot;
  const calls: string[] = [];
  const api = trackCalls(bot, { goTo: async () => (calls.push("goTo"), 1), observe: () => (calls.push("observe"), 2) });
  assert.equal(api.observe(), 2);
  assert.equal(crouched(bot), false);
  // Standing up a body that never crouched touches no key (the bot here has none to touch).
  standUp(bot);
  return api.goTo().then((v) => {
    assert.equal(v, 1);
    assert.deepEqual(calls, ["observe", "goTo"]);
  });
});

test("pass1: the crouch's clock stands the body up between calls, and begins again while a sneaking walk is in flight", () => {
  assert.equal(crouchClock(0), "stand");
  assert.equal(crouchClock(1), "again");
  assert.equal(crouchClock(2), "again");
});

test("pass1: a step up is one on the ground with the way's next point one block higher and beside the feet", () => {
  const feet = { x: 0.5, y: 64, z: 0.5 };
  assert.equal(stepsUp(feet, true, { x: 1.5, y: 65, z: 0.5 }), true);
  assert.equal(stepsUp(feet, true, { x: 1.5, y: 65, z: 1.5 }), true, "a diagonal one");
  assert.equal(stepsUp(feet, false, { x: 1.5, y: 65, z: 0.5 }), false, "in the air");
  assert.equal(stepsUp(feet, true, { x: 1.5, y: 64, z: 0.5 }), false, "level");
  assert.equal(stepsUp(feet, true, { x: 1.5, y: 63, z: 0.5 }), false, "down: stepsDown's");
  assert.equal(stepsUp(feet, true, { x: 1.5, y: 66, z: 0.5 }), false, "two up is no jump");
  assert.equal(stepsUp(feet, true, { x: 3.5, y: 65, z: 0.5 }), false, "not beside");
  // Run 7's place: the feet 1.27 off along each axis from a diagonal step's middle.
  assert.equal(stepsUp({ x: 0.77, y: 64, z: 0.77 }, true, { x: -0.5, y: 65, z: -0.5 }), true);
  assert.equal(stepsUp(feet, true, undefined), false);
});

test("mode11: the key goes up on a ladder only where the way leads down it", () => {
  const feet = { x: 4.5, y: 10.4, z: 4.5 };
  assert.equal(slidesDown(feet, false, true, { x: 4.5, y: 9, z: 4.5 }), true, "the next point straight under");
  assert.equal(slidesDown(feet, false, true, { x: 4.5, y: 11, z: 4.5 }), false, "up the ladder: the key stays down");
  assert.equal(slidesDown(feet, false, true, { x: 5.5, y: 10, z: 4.5 }), false, "off it beside, a safe fall: the walk's own step");
  assert.equal(slidesDown(feet, false, true, { x: 5.5, y: 6, z: 4.5 }), true, "beside and 4.4 lower: further down first");
  assert.equal(slidesDown(feet, true, true, { x: 4.5, y: 9, z: 4.5 }), false, "standing at its foot");
  assert.equal(slidesDown(feet, false, false, { x: 4.5, y: 9, z: 4.5 }), false, "in the air, no climb cell");
  assert.equal(slidesDown(feet, false, true, undefined), false, "no way known yet");
});

test("mode11: the wool a walk builds with is any colour's, all but what a chest needs, and the walk's other rules stay", () => {
  const bot = { inventory: { items: () => [{ name: "gray_wool", type: 2, count: 5 }, { name: "white_wool", type: 1, count: 20 }, { name: "gray_wool", type: 2, count: 3 }, { name: "white_carpet", type: 9, count: 40 }, { name: "stone", type: 3, count: 64 }] } } as unknown as Bot;
  assert.deepEqual(woolCarried(bot), [{ name: "white_wool", type: 1, count: 20 }, { name: "gray_wool", type: 2, count: 8 }]);
  const quiet = { canDig: false, allowSprinting: false, scafoldingBlocks: [], maxDropDown: 2, exclusionAreasStep: ["rule"] };
  const usual = { exclusionAreasPlace: ["place"] };
  let carried = 28;
  const m = woolMovements(quiet as never, usual as never, [1, 2], () => carried) as unknown as { canDig: boolean; scafoldingBlocks: number[]; maxDropDown: number; exclusionAreasStep: string[]; exclusionAreasPlace: string[]; countScaffoldingItems: () => number };
  assert.deepEqual(m.scafoldingBlocks, [1, 2]);
  assert.equal(m.countScaffoldingItems(), 28 - WOOL_KEPT);
  carried = WOOL_KEPT - 2;
  assert.equal(m.countScaffoldingItems(), 0);
  assert.deepEqual([m.canDig, m.maxDropDown, m.exclusionAreasStep, m.exclusionAreasPlace], [false, 2, ["rule"], ["place"]]);
  assert.deepEqual(quiet.scafoldingBlocks, [], "the walk's own movements set nothing");
});

test("mode11: the way built with wool has no drop of four onto a block set in the fall; its other drops stay", () => {
  type Drop = { y: number; clutch?: unknown };
  const drops: Drop[] = [{ y: 9 }, { y: 7, clutch: { x: 0, y: 6, z: 0 } }];
  const quiet = { scafoldingBlocks: [], getMoveDropDown: (_node: unknown, _dir: unknown, neighbors: Drop[]): void => void neighbors.push(...drops) };
  const m = woolMovements(quiet as never, {} as never, [1], () => 64) as unknown as typeof quiet;
  const before: Drop = { y: 3, clutch: {} };
  const neighbors = [before];
  m.getMoveDropDown({}, {}, neighbors);
  assert.deepEqual(neighbors, [before, { y: 9 }]);
  const usual: Drop[] = [];
  quiet.getMoveDropDown({}, {}, usual);
  assert.equal(usual.length, 2, "the walk's own movements as they were");
});

test("mode11: a step down a ladder into a heard cell is no way, every other step stays", () => {
  const all = [{ x: 0, y: 9, z: 0 }, { x: 0, y: 11, z: 0 }, { x: 1, y: 9, z: 0 }, { x: 1, y: 10, z: 0 }];
  const ladder = (x: number, _y: number, z: number): boolean => x === 0 && z === 0;
  const asked: number[] = [];
  let met = 0;
  const of = (heard: boolean, climbs = ladder): unknown[] => {
    const m = noLoudLadders({ getNeighbors: () => all } as never, climbs, (c) => (asked.push(c.y), heard), () => (met += 1)) as unknown as { getNeighbors(n: unknown): unknown[] };
    return m.getNeighbors({ x: 0, y: 10, z: 0 });
  };
  assert.deepEqual(of(true), all.slice(1), "up the ladder, off it down and off it level stay");
  assert.equal(met, 1);
  assert.deepEqual(of(false), all, "an unheard ladder is a way");
  assert.deepEqual(of(true, () => false), all, "a dug step down is no ladder's");
  assert.deepEqual(asked, [9, 9], "only a step down a ladder is asked about");
});
