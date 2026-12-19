// 24d2 (docs/phases/24d2.md), the owner's word of 2026-12-08: in mc.gatherFood the bot stays on land and keeps off the sea,
// walks out of a desert, and begun on the water makes for the land in sight first. The pure decisions: what the eyes see of a
// heading (mostly water, barren, green), the headings shut, the desert's pull toward green ground, the water on the straight way
// to a leg's end or prey, the land to make for from the water, and the words after "hunted out".
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import type { Vec3 } from "vec3";
import {
  BARREN_END,
  BARREN_MOST,
  DESERT_MIN_COLS,
  FRESH_FAR,
  FRESH_TO,
  OUTER_FROM,
  GREEN_MIN,
  LAND_MASS,
  LEG,
  WATER_GAP,
  WATER_MOST,
  WET_MIN_COLS,
  BACK_LEGS,
  TIP_SIDES,
  areasAround,
  barrenHeadings,
  chooseHeading,
  columnKind,
  desertNow,
  endScore,
  greenPull,
  huntedOut,
  LOOKED_LEGS,
  landEnds,
  landTarget,
  mostlyBarren,
  mostlyWater,
  nextWords,
  onLandKnobs,
  preyOrder,
  preySwims,
  seaPast,
  sectorOf,
  shutHeadings,
  turnedBack,
  waterRunOnLine,
  type ColumnKind,
  type HeadingView,
  type PreySeen,
  type SeenColumn
} from "./gatherFood";

const none: HeadingView = { ground: 0, water: 0, woods: 0, preyFar: 0 };
const views = (over: Record<number, Partial<HeadingView>>): HeadingView[] => Array.from({ length: 8 }, (_, i) => ({ ...none, ...(over[i] ?? {}) }));

/** Runs `fn` with the knobs given, the others as they are, and puts them back. */
function withKnobs(knobs: Partial<typeof onLandKnobs>, fn: () => void): void {
  const was = { ...onLandKnobs };
  Object.assign(onLandKnobs, knobs);
  try {
    fn();
  } finally {
    Object.assign(onLandKnobs, was);
  }
}

test("24d2, a column's kind by its highest cell in sight: the sea's top, a desert's ground, green ground, other land", () => {
  for (const name of ["water", "ice", "packed_ice", "blue_ice", "kelp_plant", "seagrass", "lily_pad", "bubble_column"]) assert.equal(columnKind(name), "water", name);
  for (const name of ["sand", "red_sand", "sandstone", "red_sandstone", "smooth_sandstone", "terracotta", "orange_terracotta", "dead_bush", "cactus", "short_dry_grass"]) assert.equal(columnKind(name), "barren", name);
  for (const name of ["grass_block", "short_grass", "tall_grass", "fern", "oak_leaves", "spruce_leaves", "dandelion", "red_tulip", "moss_block"]) assert.equal(columnKind(name), "green", name);
  for (const name of ["stone", "dirt", "gravel", "snow", "snow_block", "podzol", "oak_log"]) assert.equal(columnKind(name), "land", name);
  for (const name of ["lava", "", "magma_block"]) assert.equal(columnKind(name), "other", name);
});

test("24d2, mostly water: more than WATER_MOST of WET_MIN_COLS or more columns in sight are water", () => {
  assert.equal(mostlyWater({ ...none, wetCols: 60, dryCols: 40 }), true);
  assert.equal(mostlyWater({ ...none, wetCols: 40, dryCols: 60 }), false);
  // Too little in sight to tell (a wall of leaves, a hill): not mostly water.
  assert.equal(mostlyWater({ ...none, wetCols: WET_MIN_COLS - 2, dryCols: 1 }), false);
  // Half and half: not more than WATER_MOST.
  assert.equal(mostlyWater({ ...none, wetCols: 50, dryCols: 50 }), WATER_MOST < 0.5);
});

test("24d2, z24a's coast: the headings over the sea shut while one over land is open; on an island's coast (no land heading) only the blocked", () => {
  // The bot on a coast, the sea south (sectors 3, 4, 5), the land north.
  const coast = views({ 0: { wetCols: 2, dryCols: 300 }, 1: { wetCols: 40, dryCols: 200 }, 2: { wetCols: 150, dryCols: 120 }, 3: { wetCols: 400, dryCols: 20 }, 4: { wetCols: 500, dryCols: 5 }, 5: { wetCols: 380, dryCols: 30 }, 6: { wetCols: 30, dryCols: 250 }, 7: { dryCols: 280 } });
  withKnobs({ stay: true }, () => {
    assert.deepEqual([...shutHeadings(coast)].sort(), [2, 3, 4, 5]);
    // The land headings blocked from here (bears, an outpost, a failed leg): the sea's still shut while one land heading is open.
    assert.deepEqual([...shutHeadings(coast, new Set([0, 1, 6]))].sort(), [0, 1, 2, 3, 4, 5, 6]);
    // Every land heading blocked: the sea's open again (no way on is the blocked rule's to say, not the sea's).
    assert.deepEqual([...shutHeadings(coast, new Set([0, 1, 6, 7]))].sort(), [0, 1, 6, 7]);
  });
  withKnobs({ stay: false }, () => assert.deepEqual([...shutHeadings(coast)], []));
  // A rock in the sea: water every way, nothing shut.
  const sea = views(Object.fromEntries(Array.from({ length: 8 }, (_, i) => [i, { wetCols: 400, dryCols: 3 }])));
  withKnobs({ stay: true }, () => assert.equal(shutHeadings(sea).size, 0));
});

test("24d2, z24a's coast: the sea's fresh chunks and prey seen far over it draw the line's leg out to sea; the fix keeps to the land", () => {
  const here = { x: 0, z: 0 };
  // All looked over near but the sea south.
  const looked = new Set(areasAround(here, 72).filter((k) => Number(k.split(",")[1]) * 16 + 8 < 16));
  const v = views({
    0: { ground: 100, wetCols: 2, dryCols: 300 },
    3: { water: 700, ground: 20, wetCols: 400, dryCols: 20 },
    4: { water: 900, ground: 5, wetCols: 500, dryCols: 5, preyFar: 1 },
    5: { water: 700, ground: 20, wetCols: 380, dryCols: 30 },
    6: { ground: 120, wetCols: 30, dryCols: 250 },
    7: { ground: 110, dryCols: 280 }
  });
  withKnobs({ stay: false }, () => assert.equal(chooseHeading(here, v, looked, null), 4, "the line: south, out to sea"));
  withKnobs({ stay: true }, () => {
    const h = chooseHeading(here, v, looked, null);
    assert.ok(h !== null && [0, 1, 6, 7].includes(h), `the fix: over land, got ${h}`);
  });
});

test("24d2, a desert: by the F3 line's biome at the feet, or mostly barren ground in sight", () => {
  const barren = views({ 0: { dryCols: 100, barrenCols: 90 }, 2: { dryCols: 100, barrenCols: 80, greenCols: 5 }, 4: { dryCols: 100, barrenCols: 95 } });
  withKnobs({ desert: true }, () => {
    assert.equal(desertNow(barren), true);
    assert.equal(desertNow(views({}), "desert"), true);
    assert.equal(desertNow(views({}), "minecraft:badlands"), true);
    assert.equal(desertNow(views({}), "plains"), false);
    // A beach's sand along a coast of grass: not a desert.
    assert.equal(desertNow(views({ 0: { dryCols: 100, barrenCols: 30, greenCols: 70 }, 4: { dryCols: 60, barrenCols: 20, greenCols: 40 } }), "beach"), false);
    // Too little land in sight to tell.
    assert.equal(desertNow(views({ 0: { dryCols: DESERT_MIN_COLS - 1, barrenCols: DESERT_MIN_COLS - 1 } })), false);
  });
  withKnobs({ desert: false }, () => assert.equal(desertNow(barren, "desert"), false));
  assert.ok(BARREN_MOST >= 0.5);
});

test("24d2, z23d 15.5 min: in the badlands the line walks on into the barren ground; the fix heads for the green in sight, and on straight where none is", () => {
  const here = { x: 0, z: 0 };
  const looked = new Set<string>();
  // Green ground east (sector 2), the badlands west and north-west; the line's view counts sand as open ground (the line's
  // OPEN_GROUND), so the west shows the most of it.
  const line = views({ 2: { ground: 40, woods: 20, dryCols: 120, barrenCols: 50, greenCols: 60 }, 6: { ground: 160, dryCols: 200, barrenCols: 195 }, 7: { ground: 150, dryCols: 200, barrenCols: 190 } });
  withKnobs({ desert: false }, () => assert.equal(chooseHeading(here, line, looked, 7, new Set(), "badlands"), 7, "the line: on into the badlands"));
  // The fix's view counts no sand as grazing ground (OPEN_GRAZING).
  const fix = views({ 2: { ground: 40, woods: 20, dryCols: 120, barrenCols: 50, greenCols: 60 }, 6: { ground: 3, dryCols: 200, barrenCols: 195 }, 7: { ground: 2, dryCols: 200, barrenCols: 190 } });
  withKnobs({ desert: true }, () => {
    assert.equal(chooseHeading(here, fix, looked, 7, new Set(), "badlands"), 2, "toward the green");
    const pull = greenPull(fix);
    assert.ok(pull && pull[2] === 1 && pull[6] === 0);
    // No green in sight at all: straight on, not back and forth in the sand.
    const sand = views({ 0: { ground: 0, dryCols: 200, barrenCols: 200 }, 2: { ground: 0, dryCols: 200, barrenCols: 200 }, 4: { ground: 0, dryCols: 200, barrenCols: 200 }, 6: { ground: 0, dryCols: 200, barrenCols: 200 } });
    assert.equal(greenPull(sand), null);
    assert.equal(chooseHeading(here, sand, looked, 2, new Set(), "desert"), 2, "straight on");
    // A few green cells (a cactus' neighbour of grass, a dead bush's patch) pull nothing.
    assert.equal(greenPull(views({ 3: { greenCols: GREEN_MIN - 1 } })), null);
    // Green behind a shut heading (over the sea) pulls nothing there.
    const shut = greenPull(views({ 3: { greenCols: 40 }, 5: { greenCols: 20 } }), new Set([3]));
    assert.ok(shut && shut[3] === 0 && shut[5] === 1);
  });
});

test("24d2, z23d's edge with the run's book (the drill): the way out points into the badlands; the fix keeps to the green while it is open", () => {
  // The edge: green ground east, south-east and south, the badlands north-west, west and north; not a desert by the eyes (half
  // the land in sight green) nor by the F3 line (plains). The way out from the middle of the ground looked over points north-west.
  const here = { x: -312, z: -443 };
  const looked = new Set<string>();
  for (let cx = -24; cx <= -10; cx++) for (let cz = -26; cz <= -10; cz++) if (Math.hypot(cx * 16 + 8 + 312, cz * 16 + 8 + 443) > 72) looked.add(`${cx},${cz}`);
  const edge = views({
    0: { ground: 20, dryCols: 120, barrenCols: 90, greenCols: 25 },
    1: { ground: 40, dryCols: 120, barrenCols: 50, greenCols: 60 },
    2: { ground: 60, woods: 30, dryCols: 150, barrenCols: 10, greenCols: 130 },
    3: { ground: 60, woods: 30, dryCols: 150, barrenCols: 5, greenCols: 140 },
    4: { ground: 50, woods: 30, dryCols: 140, barrenCols: 10, greenCols: 120 },
    5: { ground: 10, dryCols: 110, barrenCols: 60, greenCols: 45 },
    6: { ground: 0, dryCols: 160, barrenCols: 158 },
    7: { ground: 0, dryCols: 170, barrenCols: 168 }
  });
  withKnobs({ desert: true }, () => {
    assert.equal(desertNow(edge, "plains"), false, "the edge is no desert");
    assert.equal(mostlyBarren(edge[7]), true);
    assert.equal(mostlyBarren(edge[1]), false, "half barren, half green: not mostly barren");
    assert.deepEqual([...barrenHeadings(edge)].sort(), [0, 5, 6, 7]);
    const h = chooseHeading(here, edge, looked, null, new Set(), "plains");
    assert.ok(h !== null && [1, 2, 3, 4].includes(h), `the fix: over the green, got ${h}`);
    // Within the desert (no other ground in sight) nothing is shut: the pull toward the green, or straight on.
    const sand = views({ 0: { dryCols: 200, barrenCols: 200 }, 2: { dryCols: 200, barrenCols: 190 }, 4: { dryCols: 10, barrenCols: 2 } });
    assert.deepEqual([...barrenHeadings(sand)], [], "a heading with too little in sight to tell opens nothing");
    // A heading shut otherwise (over the sea) is no way out of the barren.
    assert.deepEqual([...barrenHeadings(views({ 0: { dryCols: 200, barrenCols: 200 }, 4: { dryCols: 60, greenCols: 60 } }), new Set([4]))], []);
  });
  withKnobs({ desert: false }, () => {
    assert.deepEqual([...barrenHeadings(edge)], []);
    assert.ok([0, 6, 7].includes(chooseHeading(here, edge, looked, null, new Set(), "plains") ?? -1), "the line: out from the middle, into the badlands");
  });
});

test("24d2, a leg's end: green ground first where it is in reach, the sand BARREN_END less; the line's weights as before", () => {
  withKnobs({ desert: true }, () => {
    assert.ok(endScore(LEG + 10, 0, "grass_block") > endScore(LEG, 0, "sand"), "grass 10 farther than the leg beats sand at the leg's length");
    assert.ok(endScore(LEG + BARREN_END + 2, 0, "grass_block") < endScore(LEG, 0, "sand"), "not grass any distance off");
    assert.equal(endScore(LEG, 2, "red_sand"), -2 - BARREN_END);
    assert.equal(endScore(LEG - 4, 1, "dirt"), -5);
  });
  withKnobs({ desert: false }, () => assert.equal(endScore(LEG, 2, "sand"), -2));
});

test("24d2, the drill's tip: with the ground near thin, the far fresh chunks past the end of the land in sight draw no leg", () => {
  // At (631, 571) on the peninsula's south-west lobe: everything within 72 looked over (24d's book), the far band's chunks
  // looked over too but south-west, past the lobe's end (the sea beyond the tip, out of sight); land north far and near.
  const here = { x: 631, z: 571 };
  const looked = new Set<string>();
  for (let cx = 20; cx <= 60; cx++)
    for (let cz = 15; cz <= 50; cz++) {
      const mid = { x: cx * 16 + 8, z: cz * 16 + 8 };
      const d = Math.hypot(mid.x - here.x, mid.z - here.z);
      if (d <= FRESH_TO + 8 || sectorOf(here, mid) !== 5) looked.add(`${cx},${cz}`);
    }
  const tip = views({
    0: { ground: 120, dryCols: 200, outerDry: 120, greenCols: 100 },
    5: { ground: 60, water: 40, dryCols: 90, wetCols: 70, outerWet: 60, outerDry: 10 },
    4: { water: 200, wetCols: 180, dryCols: 10, outerWet: 120 },
    6: { water: 150, wetCols: 140, dryCols: 30, outerWet: 100, outerDry: 5 }
  });
  withKnobs({ stay: true }, () => {
    assert.equal(landEnds(tip[5]), true, "south-west: the lobe, then the sea");
    assert.equal(landEnds(tip[0]), false);
    assert.equal(chooseHeading(here, tip, looked, 0), 0, "the fix: north, over the land");
  });
  withKnobs({ stay: false }, () => {
    assert.equal(landEnds(tip[5]), false);
    assert.equal(chooseHeading(here, tip, looked, 0), 5, "the line: south-west toward the fresh chunks past the tip");
  });
  assert.ok(OUTER_FROM > 8 && OUTER_FROM < 72);
});

test("24d2, the drill's tip in job 4: the lobe's hill hides the sea south-west; the sea the legs saw before ends the land that way", () => {
  // At (631, 74, 571) the fix's leg went "far: south-west" (19.2 s) with no heading of the look round mostly water: the hill of the
  // lobe hides the sea 40 to 72 off. The legs before saw it from the tip: the fixture's chunks there that are all sea (36,37 36,38
  // 35,37 37,39; 37,36 37,37 37,38 have the lobe's shore), as seaAreas keeps them in the book.
  const here = { x: 631, z: 571 };
  const looked = new Set<string>();
  for (let cx = 20; cx <= 60; cx++)
    for (let cz = 15; cz <= 50; cz++) {
      const mid = { x: cx * 16 + 8, z: cz * 16 + 8 };
      const d = Math.hypot(mid.x - here.x, mid.z - here.z);
      if (d <= FRESH_TO + 8 || sectorOf(here, mid) !== 5) looked.add(`${cx},${cz}`);
    }
  const sea = new Set(["36,37", "36,38", "35,37", "37,39", "35,34", "35,35", "35,36", "36,36"]);
  const tip = views({ 0: { ground: 120, dryCols: 200, outerDry: 120 }, 5: { ground: 60, dryCols: 70, wetCols: 6, outerDry: 8 } });
  withKnobs({ stay: true }, () => {
    assert.equal(landEnds(tip[5]), false, "the eyes alone: not the land's end");
    assert.equal(seaPast(here, 5, sea), true, "four of the six chunks 40 to 72 off south-west were seen as the sea's");
    assert.equal(seaPast(here, 5, new Set(["36,37", "36,38", "35,37"])), false, "three of six: not more than half");
    assert.equal(seaPast(here, 0, sea), false);
    const seen = tip.map((v, i) => ({ ...v, ...(seaPast(here, i, sea) ? { seaPast: true } : {}) }));
    assert.equal(landEnds(seen[5]), true);
    assert.equal(chooseHeading(here, seen, looked, 0), 0, "the fix: north, over the land not looked over");
  });
  withKnobs({ stay: false }, () => {
    assert.equal(seaPast(here, 5, sea), false);
    assert.equal(chooseHeading(here, tip, looked, 0), 5, "the line: south-west toward the fresh chunks past the tip");
  });
});

test("24d2, the water on the straight way: a river or a bay across is its run of columns; the shore along it none", () => {
  // A river 10 wide from x 5 to 14, along z.
  const river = (x: number): ColumnKind => (x >= 5 && x <= 14 ? "water" : "green");
  assert.equal(waterRunOnLine({ x: 0.5, z: 0.5 }, { x: 20.5, z: 0.5 }, (x) => river(x)), 10);
  assert.equal(waterRunOnLine({ x: 0.5, z: 0.5 }, { x: 0.5, z: 30.5 }, (x) => river(x)), 0);
  // A stream of 3: less than WATER_GAP.
  assert.ok(waterRunOnLine({ x: 0.5, z: 0.5 }, { x: 20.5, z: 0.5 }, (x) => (x >= 5 && x <= 7 ? "water" : "land")) < WATER_GAP);
  // Not known (out of the client's chunks): no water.
  assert.equal(waterRunOnLine({ x: 0.5, z: 0.5 }, { x: 20.5, z: 0.5 }, () => null), 0);
  // Two ponds of 5 with land between: the longest is 5, not 10.
  assert.equal(waterRunOnLine({ x: 0.5, z: 0.5 }, { x: 30.5, z: 0.5 }, (x) => ((x >= 5 && x <= 9) || (x >= 12 && x <= 16) ? "water" : "land")), 5);
});

test("24d2, prey across the water is not chosen; one at the water's edge still is", () => {
  const prey: PreySeen[] = [
    { id: 1, name: "cow", distance: 20, dy: 0, baby: false, overWater: true },
    { id: 2, name: "sheep", distance: 30, dy: 0, baby: false }
  ];
  assert.deepEqual(
    preyOrder(prey).map((p) => p.id),
    [2]
  );
});

test("24d2, prey out in the water: its cell and the one under it hold water; wading at the edge is not", () => {
  const water = { name: "water", getProperties: () => ({}) } as unknown as Block;
  const grass = { name: "grass_block", getProperties: () => ({}) } as unknown as Block;
  const air = { name: "air", getProperties: () => ({}) } as unknown as Block;
  // The sea: water at y 57 to 62, the floor at 56.
  const sea = (at: Vec3): Block | null => (at.y >= 57 && at.y <= 62 ? water : at.y === 56 ? grass : air);
  assert.equal(preySwims(sea, { x: 3.4, y: 61.6, z: -2.2 }), true, "a cow swimming at the top");
  assert.equal(preySwims(sea, { x: 3.4, y: 57, z: 0.5 }), false, "on the floor: under it the floor");
  // The edge: a cell of water over the ground.
  const edge = (at: Vec3): Block | null => (at.y === 62 ? water : at.y === 61 ? grass : air);
  assert.equal(preySwims(edge, { x: 0.5, y: 62, z: 0.5 }), false, "wading");
  assert.equal(preySwims(edge, { x: 0.5, y: 63, z: 0.5 }), false, "on land");
});

test("24d2, the land to make for from the water: a coast in sight, not a rock, not an iceberg, not the shore under the water", () => {
  const here = { x: 0, z: 0 };
  const cols: SeenColumn[] = [];
  // A rock 20 off: two columns.
  cols.push({ x: 20, z: 0, y: 63, name: "stone" }, { x: 21, z: 0, y: 63, name: "stone" });
  // An iceberg 40 off: snow on ice.
  for (let dx = 0; dx < 6; dx++) for (let dz = 0; dz < 6; dz++) cols.push({ x: 40 + dx, z: dz, y: 66, name: "snow_block", ice: true });
  // The shore's sand under the water 60 off (seen through it).
  for (let dx = 0; dx < 6; dx++) for (let dz = 0; dz < 6; dz++) cols.push({ x: -60 - dx, z: dz, y: 58, name: "sand" });
  // A coast 110 off north, low (sand at 63, grass at 64), the look's rays some 5 apart there.
  for (let dx = -40; dx <= 40; dx += 5) for (let dz = 0; dz < 20; dz += 4) cols.push({ x: dx, z: -110 - dz, y: dz < 4 ? 63 : 64, name: dz < 4 ? "sand" : "grass_block" });
  const land = landTarget(cols, here, 62);
  assert.ok(land && land.z <= -110 && Math.abs(land.x) <= 5, JSON.stringify(land));
  // Only the rock and the iceberg: none.
  assert.equal(landTarget(cols.slice(0, 2 + 36), here, 62), null);
  // A cliff's face only (high over the water): taken when nothing lower is in sight.
  const cliff: SeenColumn[] = [];
  for (let dx = 0; dx < 20; dx += 2) for (let dz = 0; dz < 6; dz += 2) cliff.push({ x: 90 + dz, z: dx, y: 75, name: "stone" });
  const high = landTarget(cliff, here, 62);
  assert.ok(high && high.x >= 90);
  // A mass is LAND_MASS columns within the spread.
  assert.equal(landTarget(cliff.slice(0, LAND_MASS - 1).map((c, i) => ({ ...c, x: c.x + i * 30 })), here, 62), null);
});

test("24d2, hunted out: the words send the model on over land, not by boat over the sea; the line's words as before", () => {
  const why = huntedOut(LOOKED_LEGS)!;
  withKnobs({ stay: true }, () => {
    const words = nextWords(why, 29, 0, 40);
    assert.equal(
      words,
      `29 of 40 meals: the ground in reach on foot from here is looked over (the call keeps where it looked, the sea's water included), and a call here again finds nothing new. Walk on over land (along the coast, not out over the sea) to land it has not looked over, more than ${FRESH_FAR} blocks off, then call mc.gatherFood() again there`
    );
    assert.doesNotMatch(words, /boat/);
  });
  withKnobs({ stay: false }, () => assert.match(nextWords(why, 29, 0, 40), /\(by boat where water lies between\)/));
});

test("24d2, the owner's word on the peninsula: water on every side ahead, the leg turns back over the land and goes on the other way", () => {
  // Going south (4) down a peninsula: south-east, south and south-west the sea, the land behind (north).
  const shut = new Set([3, 4, 5]);
  assert.equal(turnedBack(4, 0, shut), true);
  assert.equal(turnedBack(4, 1, shut), true);
  assert.equal(turnedBack(4, 7, shut), true);
  // Along the coast (east or west): not a turn back.
  assert.equal(turnedBack(4, 2, shut), false);
  assert.equal(turnedBack(4, 6, shut), false);
  // Land still open ahead (south-west): no turn back.
  assert.equal(turnedBack(4, 0, new Set([3, 4])), false);
  // At a tip (the drill's, job 4: the leg west to (621, 632), the sea south, south-west, west and north-west): back north is a
  // turn back though it lies beside the way ahead.
  assert.equal(turnedBack(6, 0, new Set([4, 5, 6, 7])), true);
  assert.equal(TIP_SIDES, 4);
  assert.equal(turnedBack(null, 0, shut), false);
  assert.ok(BACK_LEGS >= 6);
  // At the tip: the sea ahead and on both sides shut, the land north; the heading is back over the land.
  const here = { x: 0, z: 0 };
  const tip = views({
    0: { ground: 120, wetCols: 10, dryCols: 300 },
    1: { ground: 20, wetCols: 200, dryCols: 60 },
    2: { water: 600, wetCols: 400, dryCols: 10 },
    3: { water: 800, wetCols: 500, dryCols: 0 },
    4: { water: 900, wetCols: 500, dryCols: 0 },
    5: { water: 800, wetCols: 500, dryCols: 0 },
    6: { water: 600, wetCols: 400, dryCols: 10 },
    7: { ground: 20, wetCols: 200, dryCols: 60 }
  });
  // The ground near looked over: everything within 72 but nothing more.
  const looked = new Set(areasAround(here, 72));
  // The way out from the middle of the ground looked over points south (the middle lies north of the tip).
  const middle = new Set([...looked, ...areasAround({ x: 0, z: -200 }, 48)]);
  withKnobs({ stay: true }, () => {
    const h = chooseHeading(here, tip, middle, 4);
    assert.equal(h, 0, "back north over the land");
    assert.equal(turnedBack(4, h!, shutHeadings(tip)), true);
    // On the way back (back): on north, not drawn south again by the way out from the middle.
    const neck = views({ 0: { ground: 120, dryCols: 300 }, 2: { ground: 60, wetCols: 80, dryCols: 150 }, 4: { ground: 120, dryCols: 300 }, 6: { ground: 60, wetCols: 80, dryCols: 150 } });
    assert.equal(chooseHeading({ x: 0, z: -80 }, neck, middle, 0, new Set(), undefined, true), 0);
  });
});
