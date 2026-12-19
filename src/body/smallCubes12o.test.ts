// Round 12o (z11j-s4, server 4, a full run: 80 min from the Nether's arrival in a basalt delta to the fortress; the
// reflexes cut the programs 31 times for magma cubes, 10 of them for a small one; twice out of the Nether "for a safer
// entry" through the same portal into the same delta). The owner's word: the smallest magma cubes let be unless the bot is
// after them, medium and big ones fought in melee; danger no reason to leave the Nether. The decisions: which cube the
// reflexes let be (smallCubes.ts), the swat of one that strikes, the fight's own let-be, the exit's word (warpedForest.ts
// exitWordText), the delta's reading for the fortress search (deltaWay.ts) and the words for the model.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { BEYOND_WAY, deltaLine, readDelta } from "./deltaWay";
import { legTurn, type FloorCell } from "./fortressSearch";
import { cubeLetBe, cubesWanted, fightLetsBe, SWAT_AGAIN_MS, SWAT_WITHIN_MS, smallCubeAtRim, smallMagmaCube, swatWhyNot, type SwatState } from "./smallCubes";
import { trackAttackers } from "./threats";
import { exitWordText, OUT_MEALS, PEARLS_WANTED, RODS_WANTED, type ExitState } from "./warpedForest";

const small = { name: "magma_cube" };
const medium = { name: "magma_cube", metadata: Object.assign([], { 16: 2 }) as unknown[] };
const big = { name: "magma_cube", metadata: Object.assign([], { 16: 4 }) as unknown[] };
const slime = { name: "slime" };

test("12o cubesWanted: a plan step after magma cream or magma cubes wants them; any other step not", () => {
  for (const step of ["Collect 4 magma cream for fire resistance", "Kill magma cubes for magma_cream", "Hunt a magma cube", "get Magma-Cream"]) assert.equal(cubesWanted(step), true, step);
  for (const step of [null, undefined, "", "Find a fortress and obtain blaze rods and ender pearls", "Walk off the magma blocks", "Mine a magma block"]) assert.equal(cubesWanted(step), false, String(step));
});

test("12o cubeLetBe: the smallest magma cube is let be unless the cubes are wanted; medium, big and slimes never", () => {
  assert.equal(smallMagmaCube(small), true, "no metadata 16: size 1 (cubeFight.ts cubeSize)");
  assert.equal(cubeLetBe(small, false), true);
  assert.equal(cubeLetBe(small, true), false, "after magma cream: every cube fought");
  assert.equal(cubeLetBe(medium, false), false);
  assert.equal(cubeLetBe(big, false), false);
  assert.equal(cubeLetBe(slime, false), false, "the owner's word is about magma cubes");
  assert.equal(cubeLetBe(undefined, false), false);
});

test("12o swatWhyNot: a small cube that just struck the bot, in reach, the hand free: struck once; else why not", () => {
  const base: SwatState = { hitBy: { id: 5, t: 10_000 }, now: 10_300, cube: small, dead: false, wanted: false, inReach: true, fighting: false, handBusy: false, sweepsANeutral: false, airborne: false, lastSwat: 0 };
  assert.equal(swatWhyNot(base), null);
  assert.equal(swatWhyNot({ ...base, hitBy: null }), "no blow lately");
  assert.equal(swatWhyNot({ ...base, now: 10_000 + SWAT_WITHIN_MS + 1 }), "no blow lately");
  assert.equal(swatWhyNot({ ...base, dead: true }), "gone");
  assert.equal(swatWhyNot({ ...base, cube: undefined }), "gone");
  assert.equal(swatWhyNot({ ...base, cube: medium }), "not a small cube let be", "a medium one is fight_cubes'");
  assert.equal(swatWhyNot({ ...base, wanted: true }), "not a small cube let be", "wanted: the fight's");
  assert.equal(swatWhyNot({ ...base, fighting: true }), "a fight holds the bot");
  assert.equal(swatWhyNot({ ...base, handBusy: true }), "the hand is busy");
  assert.equal(swatWhyNot({ ...base, airborne: true }), "in the air", "a jump's keys not turned");
  assert.equal(swatWhyNot({ ...base, inReach: false }), "out of reach", "not gone after");
  assert.equal(swatWhyNot({ ...base, sweepsANeutral: true }), "a neutral in the sweep");
  assert.equal(swatWhyNot({ ...base, lastSwat: 10_300 - SWAT_AGAIN_MS + 1 }), "swatted just now");
  assert.equal(swatWhyNot({ ...base, lastSwat: 10_300 - SWAT_AGAIN_MS }), null);
});

test("12o fightLetsBe: the reflex's cube fight lets small ones be unless one just struck the bot; wanted: none let be", () => {
  const me = { id: 1, name: "EvalBot", position: new Vec3(0, 64, 0) } as unknown as Entity;
  const bot = Object.assign(new EventEmitter(), { entity: me, entities: {} as Record<number, Entity> }) as unknown as Bot;
  trackAttackers(bot);
  const cube = (id: number, kind: object): Entity => ({ id, ...kind, position: new Vec3(1, 64, 0) }) as unknown as Entity;
  assert.equal(fightLetsBe(bot, true), null);
  const letBe = fightLetsBe(bot, false)!;
  assert.equal(letBe(cube(7, small)), true);
  assert.equal(letBe(cube(8, medium)), false);
  assert.equal(letBe(cube(9, big)), false);
  bot.emit("entityHurt", me, cube(7, small));
  assert.equal(letBe(cube(7, small)), false, "the one that just struck: struck");
  assert.equal(letBe(cube(6, small)), true, "another small one: let be");
});

const floorsAt = (cells: Array<[number, number, number, string]>): FloorCell[] => cells.map(([x, y, z, floor]) => ({ x, y, z, floor }));
/** A ring of floors round the origin: `n` cells at `r` out each compass way, of `floor` (by way index 0 north, clockwise). */
function ring(r: number, n: number, floorOf: (way: number) => string, y = 52): FloorCell[] {
  const out: FloorCell[] = [];
  for (let way = 0; way < 8; way++) {
    const a = (way * Math.PI) / 4;
    for (let k = 0; k < n; k++) out.push({ x: Math.round(Math.sin(a) * (r + k)), y, z: Math.round(-Math.cos(a) * (r + k)), floor: floorOf(way) });
  }
  return out;
}

test("12o readDelta: basalt and blackstone all round with magma cubes about is a delta; the netherrack far off east is the way out", () => {
  const here = { x: 0.5, y: 52, z: 0.5 };
  const floors = [...ring(12, 6, () => "basalt"), ...ring(30, 6, (w) => (w === 2 ? "netherrack" : w === 3 ? "soul_sand" : "blackstone"))];
  const d = readDelta(floors, here, 3);
  assert.equal(d.inDelta, true);
  assert.ok(d.share >= 0.8, `share ${d.share}`);
  assert.deepEqual(d.outWays, [2, 3], "east (netherrack at a fortress's height), then south-east");
  assert.ok(d.beyond[2] >= BEYOND_WAY);
  const line = deltaLine(d, 3)!;
  assert.match(line, /^A basalt delta here \(\d+ % of the floors in sight basalt or blackstone, 3 magma cubes about\)/);
  assert.match(line, /Leave it on foot: the ground beyond it is seen to the east \(12\), south-east \(12\): choose a way out of it\.$/);
  // No end of it in sight.
  const closed = readDelta([...ring(12, 6, () => "basalt"), ...ring(30, 6, () => "blackstone")], here, 2);
  assert.equal(closed.inDelta, true);
  assert.deepEqual(closed.outWays, []);
  assert.match(deltaLine(closed, 2)!, /no end of it is in sight from here/);
});

test("12o readDelta: the wastes are no delta; a share of 0.6 to 0.8 is one only with a magma cube about; few floors tell nothing", () => {
  const here = { x: 0.5, y: 52, z: 0.5 };
  const wastes = readDelta(ring(12, 8, () => "netherrack"), here, 2);
  assert.equal(wastes.inDelta, false);
  assert.equal(deltaLine(wastes, 2), null);
  // 6 of 8 ways basalt: 0.75.
  const mixed = ring(12, 8, (w) => (w < 6 ? "basalt" : "netherrack"));
  assert.equal(readDelta(mixed, here, 0).inDelta, false, "no cube about");
  assert.equal(readDelta(mixed, here, 1).inDelta, true, "a cube about");
  assert.equal(readDelta(ring(12, 3, () => "basalt"), here, 4).inDelta, false, "24 floors: too few to tell");
  // The lava sea's shore far off is no way out.
  const low = readDelta([...ring(12, 6, () => "basalt"), ...floorsAt(Array.from({ length: 12 }, (_, k): [number, number, number, string] => [30 + k, 31, 0, "netherrack"]))], here, 2);
  assert.deepEqual(low.outWays, []);
});

test("12o legTurn in a delta: the turn goes to a way out of it (the out ways as the open set), not the square's right turn", () => {
  const m = { heading: 6 };
  const shares = (): number[] => [0, 0, 0.5, 0, 0, 0, 0, 0];
  // West leg at its length; the square's right turn is north (0); the way out east (2), searched more than others.
  assert.equal(legTurn(m, { x: 0, z: 0 }, true, false, shares).way, 0);
  assert.equal(legTurn(m, { x: 0, z: 0 }, true, false, shares, new Set([2])).way, 2);
});

const exitBase: ExitState = { dimension: "the_nether", rods: 0, pearls: 0, meals: 30, unarmed: null, swordLow: null, saidThisVisit: false, portal: { x: 192, y: 50, z: -1062 } };

test("12o exitWordText: out of the Nether with the kit and food fine and the rods or pearls short: the same portal leads back to the same place; danger is no reason", () => {
  const word = exitWordText(exitBase)!;
  assert.match(word, /^Out of the Nether with the kit and food fine and blaze rods 0 of 7, ender pearls 0 of 14 \(said once on this visit\)/);
  assert.match(word, /this portal, and any new one within about 128 blocks of it here, leads back into the same place in the Nether \(the portal at \(192, 50, -1062\)\)/);
  assert.match(word, /Danger there \(lava, a fall, mobs, a basalt delta's magma cubes, a ghast\) is no reason to leave the Nether: go back in through this portal, walk out of the dangerous area on foot and search on\.$/);
  assert.match(exitWordText({ ...exitBase, rods: RODS_WANTED })!, /and ender pearls 0 of 14 \(/);
  assert.equal(exitWordText({ ...exitBase, rods: RODS_WANTED, pearls: PEARLS_WANTED }), null, "the Nether's work done: the way back");
  assert.equal(exitWordText({ ...exitBase, meals: OUT_MEALS - 1 }), null, "food short: out for it");
  assert.equal(exitWordText({ ...exitBase, unarmed: "no stone or better sword" }), null);
  assert.equal(exitWordText({ ...exitBase, swordLow: "the iron_sword has 9 uses left" }), null);
  assert.equal(exitWordText({ ...exitBase, saidThisVisit: true }), null, "once a visit");
  assert.equal(exitWordText({ ...exitBase, dimension: "overworld" }), null, "into the Nether: none");
  assert.match(exitWordText({ ...exitBase, portal: null })!, /the same place in the Nether \(the portal\); /);
});

test("12o smallCubeAtRim: a small cube at hand whose blow (1.4 measured, 2 kept) pushes the bot into lava is not let be; the other way, or far, it is", () => {
  // Stone floor at y 63, lava in the floor from x 1 east (the bot's feet at (0.5, 64, 0.5)).
  const blockAt = (p: Vec3): { name: string; boundingBox: string } | null => {
    if (p.y === 63) return p.x >= 1 && p.x <= 3 ? { name: "lava", boundingBox: "empty" } : { name: "stone", boundingBox: "block" };
    if (p.y < 63) return { name: "stone", boundingBox: "block" };
    return { name: "air", boundingBox: "empty" };
  };
  const feet = { x: 0.5, y: 64, z: 0.5 };
  assert.equal(smallCubeAtRim(blockAt, feet, { x: -0.9, y: 64, z: 0.5 }, 20), true, "west of the bot: its push east into the lava");
  assert.equal(smallCubeAtRim(blockAt, feet, { x: 0.5, y: 64, z: -0.9 }, 20), false, "north: the push south over stone");
  assert.equal(smallCubeAtRim(blockAt, feet, { x: -4.5, y: 64, z: 0.5 }, 20), false, "4 off: not at hand");
  assert.equal(smallCubeAtRim(blockAt, feet, { x: -0.9, y: 67, z: 0.5 }, 20), false, "3 up: not at hand");
  // Lava 3 off: beyond the kept 2.
  const far = (p: Vec3): { name: string; boundingBox: string } | null => (p.y === 63 && p.x >= 3 ? { name: "lava", boundingBox: "empty" } : blockAt(new Vec3(p.x >= 1 && p.y === 63 ? -5 : p.x, p.y, p.z)));
  assert.equal(smallCubeAtRim(far, feet, { x: -0.9, y: 64, z: 0.5 }, 20), false, "lava 2.5 off: the push stops short");
});
