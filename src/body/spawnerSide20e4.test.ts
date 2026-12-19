// Round 20e4 (docs/phases/20e4.md), the owner's word on 20e3's question 3 (2026-12-05): a spawner in cobwebs with neither a
// sword nor shears carried is broken from a side free of webs, dug to through the rock, else its room lit; and the pickaxe fight
// takes the stone pickaxe when one is carried (his word on 20e3's question 5). The pure halves: the cells a line crosses
// (cobweb.ts lineCells, webCrossed), the stands and lines past every web (spawnerSide.ts) on z20a-s1's place, the switch
// (spawners.ts pastWebsWanted, torchMeans), the niches of the lighting past the webs (torchNiches) and the stand's pickaxe (pickaxeFight.ts standPickaxe).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { Vec3 } from "vec3";
import { cobwebKnobs, lineCells, webCrossed, webOnLine } from "./cobweb";
import { pickaxeFightKnobs, standPickaxe } from "./pickaxeFight";
import { cellReadOf, sideLine, sideStands, webFreeLine } from "./spawnerSide";
import { LIGHT_AGAIN_MS, SPAWN_LIGHT_MAX, blockLightOf, lightAgainMs, lightPasses, pastWebsWanted, pickTorchSpot, spawnCells, spawnerKnobs, torchMeans, torchNiches } from "./spawners";
import { SPAWNER, atTheStart, webbedAll } from "./testing/site20e";
import { siteLookup } from "./testing/siteFixture";

afterEach(() => {
  spawnerKnobs.webSide = true;
  spawnerKnobs.webTorches = true;
  spawnerKnobs.webNiches = true;
  cobwebKnobs.sightRound = true;
  pickaxeFightKnobs.stone = true;
});

const key = (p: { x: number; y: number; z: number }): string => `${p.x},${p.y},${p.z}`;
const START = atTheStart();
const lookStart = siteLookup(START);
const atStart = cellReadOf({ blockAt: (p: Vec3) => lookStart(p) });
/** 20e3's refusal stand (fix reps of 20e3's drill): "behind a cobweb at (3751, -6, 16286)". */
const REFUSED = { x: 3751.5, y: -6, z: 16287.4 };

test("20e4 lineCells: every cell the segment touches, in order; a corner grazed is one of them (the stepped webOnLine misses it)", () => {
  const cells = lineCells({ x: 0.5, y: 0.5, z: 0.5 }, { x: 2.5, y: 0.5, z: 0.5 }).map(key);
  assert.deepEqual(cells, ["0,0,0", "1,0,0", "2,0,0"]);
  // z20a-s1's place: from the rail corridor's eyes to the spawner's north face near its top corner, the line grazes the web at
  // (3752, -6, 16286): the game's ray would meet its outline there.
  const nameAt = (x: number, y: number, z: number): string | undefined => lookStart(new Vec3(x, y, z))?.name;
  const eye = { x: 3753.5, y: -4.38, z: 16287.5 };
  const point = { x: 3752.995, y: -6.005, z: 16286.0 };
  assert.equal(webCrossed(nameAt, eye, point, SPAWNER), true);
  assert.equal(webOnLine(nameAt, eye, point, SPAWNER), null, "the 0.05 steps step over the grazed corner (left as is, an open point)");
  assert.equal(webCrossed(() => "stone", eye, point, SPAWNER), false);
});

test("20e4 sideStands: on z20a-s1's place the cheapest stand is the rail corridor's (3751, -6, 16289), one plank dug, the spawner's south face", () => {
  const stands = sideStands(atStart, SPAWNER, REFUSED);
  assert.ok(stands.length > 0);
  const best = stands[0]!;
  assert.deepEqual(best.feet, { x: 3751, y: -6, z: 16289 });
  assert.deepEqual(best.digs, [{ x: 3751, y: -7, z: 16287 }]);
  assert.deepEqual(best.face, { x: 0, y: 0, z: 1 });
  assert.deepEqual(best.own, []);
  for (const s of stands) {
    const eye = { x: s.feet.x + 0.5, y: s.feet.y + 1.62, z: s.feet.z + 0.5 };
    assert.ok(Math.hypot(s.point.x - eye.x, s.point.y - eye.y, s.point.z - eye.z) <= 4.5, `within reach from ${key(s.feet)}`);
    const nameAt = (x: number, y: number, z: number): string | undefined => lookStart(new Vec3(x, y, z))?.name;
    assert.equal(webCrossed(nameAt, eye, s.point, SPAWNER), false, `no web on the line from ${key(s.feet)}`);
  }
  assert.deepEqual(sideStands(atStart, SPAWNER, REFUSED, { maxDigs: 0 }).filter((s) => s.own.length === 0).map((s) => key(s.feet)), [], "no stand clicks it with nothing dug");
});

test("20e4 webFreeLine: from 20e3's refusal stand no line past the webs (the walk must go round); from the side stand one plank", () => {
  const floor = { x: 3751, y: -7, z: 16287 };
  assert.equal(webFreeLine(atStart, { x: REFUSED.x, y: REFUSED.y + 1.62, z: REFUSED.z }, SPAWNER, { floor, maxDigs: 6 }), null);
  const line = webFreeLine(atStart, { x: 3751.5, y: -6 + 1.62, z: 16289.5 }, SPAWNER, { floor: { x: 3751, y: -7, z: 16289 }, maxDigs: 6 });
  assert.ok(line);
  assert.deepEqual(line.digs, [{ x: 3751, y: -7, z: 16287 }]);
  assert.deepEqual(line.face, { x: 0, y: 0, z: 1 });
});

test("20e4 sideLine: a web, a fluid, the floor or bedrock on the line: null; rock past maxDigs: null; the target's own cell not counted", () => {
  const eye = { x: 0.5, y: 0.5, z: 0.5 };
  const point = { x: 4, y: 0.5, z: 0.5 };
  const target = { x: 4, y: 0, z: 0 };
  const world = (names: Record<string, string>) => (x: number, y: number, z: number) => {
    const n = names[`${x},${y},${z}`] ?? "air";
    return { name: n, solid: n !== "air" && n !== "cobweb" && n !== "water" };
  };
  assert.deepEqual(sideLine(world({ "4,0,0": "spawner" }), eye, point, target, new Set(), null), []);
  assert.deepEqual(sideLine(world({ "2,0,0": "stone" }), eye, point, target, new Set(), null), [{ x: 2, y: 0, z: 0 }]);
  assert.deepEqual(sideLine(world({ "0,0,0": "stone" }), eye, point, target, new Set(["0,0,0"]), null), [], "the stand's own cells");
  assert.equal(sideLine(world({ "2,0,0": "cobweb" }), eye, point, target, new Set(), null), null);
  assert.equal(sideLine(world({ "2,0,0": "water" }), eye, point, target, new Set(), null), null);
  assert.equal(sideLine(world({ "2,0,0": "bedrock" }), eye, point, target, new Set(), null), null);
  assert.equal(sideLine(world({}), eye, point, target, new Set(), { x: 2, y: 0, z: 0 }), null);
  assert.equal(sideLine(world({ "1,0,0": "stone", "2,0,0": "stone" }), eye, point, target, new Set(), null, 1), null);
});

test("20e4 sideStands: the spawner webbed on every reachable side (webbedAll): no stand, the torches' case", () => {
  const look = siteLookup(webbedAll());
  assert.deepEqual(sideStands(cellReadOf({ blockAt: (p: Vec3) => look(p) }), SPAWNER, { x: 3749.5, y: -6, z: 16287.5 }), []);
});

test("20e4 pastWebsWanted: with neither cutter, the body's digs ruled and a web near; off with both knobs off", () => {
  assert.equal(pastWebsWanted({ cutter: false, bodyDigs: true, webNear: true }), true);
  assert.equal(pastWebsWanted({ cutter: true, bodyDigs: true, webNear: true }), false);
  assert.equal(pastWebsWanted({ cutter: false, bodyDigs: false, webNear: true }), false);
  assert.equal(pastWebsWanted({ cutter: false, bodyDigs: true, webNear: false }), false);
  spawnerKnobs.webSide = false;
  assert.equal(pastWebsWanted({ cutter: false, bodyDigs: true, webNear: true }), true, "the torches alone");
  spawnerKnobs.webTorches = false;
  assert.equal(pastWebsWanted({ cutter: false, bodyDigs: true, webNear: true }), false, "the line");
});

test("20e4 torchMeans: 4 torches, or coal with sticks or planks for them", () => {
  assert.equal(torchMeans({ torch: 4 }), true);
  assert.equal(torchMeans({ torch: 3 }), false);
  assert.equal(torchMeans({ coal: 1, stick: 1 }), true);
  assert.equal(torchMeans({ charcoal: 1, oak_planks: 2 }), true);
  assert.equal(torchMeans({ coal: 5 }), false);
  assert.equal(torchMeans({}), false);
});

test("20e4 standPickaxe: the stone pickaxe when carried; the knob off or none: the best by damage", () => {
  assert.equal(standPickaxe(["iron_pickaxe", "stone_pickaxe"]), "stone_pickaxe");
  assert.equal(standPickaxe(["diamond_pickaxe", "stone_pickaxe", "torch"]), "stone_pickaxe");
  assert.equal(standPickaxe(["iron_pickaxe", "stone_pickaxe"], false), "iron_pickaxe");
  pickaxeFightKnobs.stone = false;
  assert.equal(standPickaxe(["iron_pickaxe", "stone_pickaxe"]), "iron_pickaxe");
  pickaxeFightKnobs.stone = true;
  assert.equal(standPickaxe(["iron_pickaxe", "wooden_pickaxe"]), "iron_pickaxe");
  assert.equal(standPickaxe(["cobblestone"]), null);
});

test("20e4 torchNiches: a solid block beside the room on a solid block, none by a fluid, never bedrock or the spawner", () => {
  // One room cell (0, 1, 0) on a stone floor, stone all round; water beside (2, 1, 0); bedrock at (0, 1, 1); the spawner at (0, 1, -1).
  const names: Record<string, string> = { "0,1,0": "air", "2,1,0": "water", "0,1,1": "bedrock", "0,1,-1": "spawner", "-1,0,0": "air" };
  const lookup = (p: { x: number; y: number; z: number }): { name: string; boundingBox: string } => {
    const n = names[key(p)] ?? "stone";
    return { name: n, boundingBox: n === "air" || n === "water" ? "empty" : "block" };
  };
  const niches = torchNiches(lookup, [{ x: 0, y: 1, z: 0 }]).map(key).sort();
  // (1, 1, 0) is beside the water; (-1, 1, 0) stands over air; (0, 2, 0) over the room; the floor (0, 0, 0) on stone.
  assert.deepEqual(niches, ["0,0,0"]);
});

test("20e4 the lighting past the webs on the place webbed all round: the floors leave 12 of 61 dark; with the niches every cell over 11", () => {
  const look = siteLookup(webbedAll());
  const lookup = (p: { x: number; y: number; z: number }) => look(new Vec3(p.x, p.y, p.z));
  const cells = spawnCells(lookup, SPAWNER, "cave_spider");
  assert.equal(cells.length, 61);
  const here = { x: 3750.5, y: -6, z: 16288.5 };
  const light = (torches: Array<{ x: number; y: number; z: number }>, dug: Set<string>) =>
    blockLightOf((p) => dug.has(key(p)) || lightPasses(lookup(p)), torches.map((t) => ({ ...t, level: 14 })), cells);
  const run = (niches: boolean): { torches: number; dug: number; dark: number } => {
    const torches: Array<{ x: number; y: number; z: number }> = [];
    const dug = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const lit = light(torches, dug);
      const dark = cells.filter((c) => (lit.get(key(c)) ?? 0) <= SPAWN_LIGHT_MAX);
      if (dark.length === 0) return { torches: torches.length, dug: dug.size, dark: 0 };
      const free = (c: { x: number; y: number; z: number }): boolean => !torches.some((t) => key(t) === key(c));
      const spots = cells.filter((c) => free(c) && !dug.has(key(c)) && lookup(c)?.name !== "cobweb" && lookup({ x: c.x, y: c.y - 1, z: c.z })?.boundingBox === "block");
      const open = pickTorchSpot(spots, dark, here);
      const niche = !open && niches ? pickTorchSpot(torchNiches(lookup, cells).filter(free), dark, here) : null;
      const spot = open ?? niche;
      if (!spot) return { torches: torches.length, dug: dug.size, dark: dark.length };
      if (niche) dug.add(key(niche));
      torches.push(spot);
    }
    return { torches: torches.length, dug: dug.size, dark: -1 };
  };
  assert.deepEqual(run(false), { torches: 7, dug: 0, dark: 12 });
  const withNiches = run(true);
  assert.equal(withNiches.dark, 0);
  assert.ok(withNiches.dug > 0 && withNiches.torches <= 24, JSON.stringify(withNiches));
});

test("20e4 lightAgainMs: a lighting past the webs broken off for its time alone, a torch set, goes on at once; else 8 s, and 8 s with the knob off", () => {
  assert.equal(lightAgainMs({ timeUp: true, placed: 4 }), 0);
  assert.equal(lightAgainMs({ timeUp: true, placed: 0 }), LIGHT_AGAIN_MS);
  assert.equal(lightAgainMs({ timeUp: false, placed: 4 }), LIGHT_AGAIN_MS);
  assert.equal(lightAgainMs({}), LIGHT_AGAIN_MS);
  spawnerKnobs.webNiches = false;
  assert.equal(lightAgainMs({ timeUp: true, placed: 4 }), LIGHT_AGAIN_MS);
});
