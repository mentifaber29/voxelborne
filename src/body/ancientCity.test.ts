// Round 15k: the ancient city zone's pure rules (ancientCity.ts, bastion.ts), with what z15i-s11's world copy holds (read
// offline from server-data-11/world.z15i-s11-death: docs/phases/15k.md's census).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { CITY_ABOVE, CITY_BLOCKS, CITY_BLOCKS_SEEN, CITY_MARGIN, CITY_RADIUS, CITY_REACH, CITY_TOP, DEEP_HEIGHT, DEEP_RADIUS, ancientCityKnobs, cityFootprint, cityRefusal, cityZoneText, cityZones, cityZonesOf, deepZonesOf, forgetCities, noteCityBlock, noteWarden, withCityAllowed, type CitySign } from "./ancientCity";
import { bastionZones, cellsOutside, cityAheadOf, headingsIntoZones, inZone, keepOut, outOfCities, outsideBastions, refuseIntoBastion, walkInto, zoneName, zoneRefusal, zoneText } from "./bastion";

const T = "deepslate_tiles";
const B = "deepslate_bricks";
const signs = (rows: Array<[number, number, number, string]>): CitySign[] => rows.map(([x, y, z, what]) => ({ x, y, z, what, at: 1000 }));
// A wall of the city as one look shows it: 12 bricks and tiles along x = 0 at y -50 to -40, z -10 to 10.
const WALL: Array<[number, number, number, string]> = [];
for (let z = -10; z <= 10; z += 4) for (const y of [-50, -40]) WALL.push([0, y, z, y === -50 ? B : T]);
// z15i-s11's world: the five sculk shriekers within 64 of the death at (-13944, -41, -2541), every one can_summon, no city.
const Z15I_SHRIEKERS: Array<[number, number, number, string]> = [
  [-13932, -46, -2575, "sculk_shrieker"], [-13951, -41, -2539, "sculk_shrieker"], [-13926, -44, -2520, "sculk_shrieker"], [-13959, -45, -2504, "sculk_shrieker"], [-13924, -41, -2511, "sculk_shrieker"]
];

test("15k: the city's blocks are none of the deep dark's, the trial chambers' or the stronghold's in z15i-s11's world, and its sliver's are", () => {
  // The census (the record): every block kind of the deep dark round the death (x -14076..-13740, y -64..0), of the trial
  // chambers of (-14191..-14077, -2783..-2696) and of the stronghold's box, beyond stone, deepslate, air and the liquids.
  const others = [
    "sculk", "sculk_vein", "sculk_sensor", "sculk_catalyst", "sculk_shrieker", "tuff", "tuff_bricks", "polished_tuff", "chiseled_tuff_bricks", "chiseled_tuff", "polished_tuff_slab",
    "waxed_copper_block", "waxed_oxidized_copper", "waxed_oxidized_cut_copper", "waxed_copper_grate", "waxed_copper_bulb", "waxed_chiseled_copper", "smooth_basalt", "calcite",
    "amethyst_block", "budding_amethyst", "dripstone_block", "pointed_dripstone", "clay", "moss_block", "cobbled_deepslate", "infested_deepslate", "deepslate_diamond_ore",
    "deepslate_redstone_ore", "deepslate_iron_ore", "deepslate_gold_ore", "deepslate_lapis_ore", "deepslate_copper_ore", "deepslate_coal_ore", "deepslate_emerald_ore",
    "stone_bricks", "mossy_stone_bricks", "cracked_stone_bricks", "infested_stone_bricks", "stone_brick_stairs", "stone_brick_slab", "end_portal_frame", "iron_bars",
    "bookshelf", "oak_planks", "cobblestone", "mossy_cobblestone", "glow_lichen", "packed_ice", "light_gray_stained_glass", "trial_spawner", "vault", "decorated_pot", "spawner"
  ];
  for (const name of others) assert.ok(!CITY_BLOCKS.has(name), name);
  // The city's generated sliver of its west edge (x -13724..-13713): 444 of its blocks of 11 of the kinds.
  for (const name of ["deepslate_tiles", "deepslate_bricks", "polished_deepslate", "cracked_deepslate_tiles", "deepslate_brick_stairs", "cracked_deepslate_bricks", "deepslate_tile_stairs", "chiseled_deepslate", "deepslate_tile_slab", "deepslate_brick_slab", "polished_deepslate_wall"])
    assert.ok(CITY_BLOCKS.has(name), name);
});

test("15k: four of its blocks make a zone, three do not; its reinforced deepslate alone does, and so does one block with a shrieker or a warden", () => {
  assert.equal(CITY_BLOCKS_SEEN, 4);
  assert.equal(cityZonesOf(signs(WALL.slice(0, 3))).length, 0);
  assert.equal(cityZonesOf(signs(WALL.slice(0, 4))).length, 1);
  assert.equal(cityZonesOf(signs([[0, -45, 0, "reinforced_deepslate"]])).length, 1);
  assert.equal(cityZonesOf(signs([[0, -45, 0, T]]), signs([[10, -50, 5, "sculk_shrieker"]])).length, 1);
  assert.equal(cityZonesOf(signs([[0, -45, 0, T]]), [{ x: 20, y: -50, z: 0, what: "warden", id: 7, at: 1000 }]).length, 1);
  // A sign far off (more than 128 from the block's area) is another place's.
  assert.equal(cityZonesOf(signs([[0, -45, 0, T]]), signs([[300, -50, 0, "sculk_shrieker"]])).length, 0);
});

test("15k z15i-s11: the deep dark's shriekers and its warden alone make no zone (no city there)", () => {
  assert.equal(cityZonesOf([], signs(Z15I_SHRIEKERS)).length, 0);
  assert.equal(cityZonesOf([], [{ x: -13944, y: -42, z: -2539, what: "warden", id: 48600, at: 1000 }]).length, 0);
});

test("15k: the zone's radius and top: CITY_RADIUS (the city's reach and the margin) round what was seen, more past a wider sight; CITY_ABOVE over the highest", () => {
  assert.equal(CITY_RADIUS, CITY_REACH + CITY_MARGIN);
  const [wall] = cityZonesOf(signs(WALL));
  assert.deepEqual([wall.kind, wall.x, wall.z, wall.radius, wall.top, wall.blocks], ["city", 0, 0, CITY_RADIUS, CITY_TOP + CITY_ABOVE, WALL.length]);
  // Seen over 80 across: still CITY_RADIUS (the centre within 116 of that middle, the margin past it).
  const [wide] = cityZonesOf(signs([[-40, -50, 0, T], [40, -50, 0, T], [0, -30, -20, B], [0, -50, 20, B]]));
  assert.equal(wide.radius, CITY_RADIUS);
  // Seen 118 each way from the middle outward (the mean stays in it): the margin past the farthest.
  const row: Array<[number, number, number, string]> = [];
  for (const d of [0, 20, 40, 60, 80, 100, 118]) for (const x of d === 0 ? [0] : [-d, d]) row.push([x, x === 118 ? -15 : -50, 0, T]);
  const [all] = cityZonesOf(signs(row));
  assert.equal(all.radius, 118 + CITY_MARGIN);
  assert.equal(all.top, -15 + CITY_ABOVE);
});

test("15k the server test's first fix: the city seen as a wall north of the bot at its south-west edge, its centre 85 off that wall's middle: in the zone, and the walk there refused", () => {
  // cityGoTo's fix reps on server 5: the zone formed at (-13701, -2550), the bot 26 south of it at (-13702.6, -40, -2576); the
  // goal the city's start (-13616, -45, -2560) (/locate), 85 from the zone's middle: outside a circle of 64, so the walk went on.
  const seen: Array<[number, number, number, string]> = [];
  for (let x = -13712; x <= -13690; x += 4) for (const y of [-44, -36]) seen.push([x, y, -2550, y === -44 ? B : T]);
  const zones = cityZonesOf(signs(seen));
  assert.equal(zones.length, 1);
  const goal = { x: -13616, y: -45, z: -2560 };
  assert.ok(inZone(zones[0], goal));
  assert.deepEqual(walkInto(zones, { x: -13702.6, y: -40, z: -2576 }, goal)?.deeper, true);
  // From where the walk began, 143 west of the start: into it.
  assert.deepEqual(walkInto(zones, { x: -13759.5, y: -20, z: -2559.5 }, goal)?.deeper, true);
  // Out of it (west, past its edge): no refusal.
  assert.equal(walkInto(zones, { x: -13702.6, y: -40, z: -2576 }, { x: -13860, y: -40, z: -2576 }), null);
});

test("15k: in the zone below its top, out over it; a point with no height is the column", () => {
  const [z] = cityZonesOf(signs(WALL));
  assert.ok(inZone(z, { x: 30, y: -45, z: 0 }));
  assert.ok(inZone(z, { x: 30, y: z.top ?? 0, z: 0 }));
  assert.ok(!inZone(z, { x: 30, y: (z.top ?? 0) + 1, z: 0 }));
  assert.ok(!inZone(z, { x: 30, y: 70, z: 0 }));
  assert.ok(inZone(z, { x: 30, z: 0 }));
  assert.ok(!inZone(z, { x: CITY_RADIUS + 1, y: -45, z: 0 }));
});

test("15k: walks into the zone refused, from inside any goal in it; over it at the surface and out of it not; the searches' places and the flights' cells kept out", () => {
  const zones = cityZonesOf(signs(WALL));
  const R = CITY_RADIUS;
  const out = { x: -R - 50, y: -45, z: 0 };
  // From outside at the city's depth: into it.
  assert.deepEqual(walkInto(zones, out, { x: 0, y: -45, z: 0 })?.deeper, false);
  // At the surface over it: none.
  assert.equal(walkInto(zones, { ...out, y: 70 }, { x: 0, y: 70, z: 0 }), null);
  // From inside (40 off the middle): deeper in refused, and further out but still in it (the middle seen is no centre); out of it not.
  const here = { x: -40, y: -45, z: 0 };
  assert.deepEqual(walkInto(zones, here, { x: -10, y: -45, z: 0 })?.deeper, true);
  assert.deepEqual(walkInto(zones, here, { x: 60, y: -45, z: 0 })?.deeper, true);
  assert.deepEqual(walkInto(zones, here, { x: -100, y: -45, z: 0 })?.deeper, true);
  assert.equal(walkInto(zones, here, { x: -R - 10, y: -45, z: 0 }), null);
  assert.equal(walkInto(zones, here, { x: -60, y: 70, z: 0 }), null);
  // The searches' places: outside kept, from inside only further out; the flights' cells the same.
  assert.deepEqual(keepOut(zones, [{ x: -20, y: -45, z: 0 }, { x: -50, y: -45, z: 0 }, { x: -50, y: 40, z: 0 }], here), [{ x: -50, y: -45, z: 0 }, { x: -50, y: 40, z: 0 }]);
  assert.deepEqual(cellsOutside(zones, [{ x: -20, y: -45, z: 0 }, { x: -48, y: -45, z: 0 }], here), [{ x: -48, y: -45, z: 0 }]);
  // Outside it: a place in it is none to go to, one at the surface over it is.
  assert.deepEqual(keepOut(zones, [{ x: 0, y: -45, z: 0 }, { x: 0, y: 70, z: 0 }], out), [{ x: 0, y: 70, z: 0 }]);
});

test("15k: the strip mine's tunnel turns before the zone and from inside it before going deeper; the legs at the surface pass over it", () => {
  const zones = cityZonesOf(signs(WALL));
  const R = CITY_RADIUS;
  assert.equal(cityAheadOf(zones, { x: -R - 4, y: -54, z: 0 }, { x: 1, z: 0 }, 8)?.kind, "city");
  assert.equal(cityAheadOf(zones, { x: -R - 10, y: -54, z: 0 }, { x: 1, z: 0 }, 8), null);
  assert.equal(cityAheadOf(zones, { x: -R - 4, y: 70, z: 0 }, { x: 1, z: 0 }, 8), null);
  assert.equal(cityAheadOf(zones, { x: -40, y: -54, z: 0 }, { x: 1, z: 0 }, 8)?.kind, "city");
  assert.equal(cityAheadOf(zones, { x: -40, y: -54, z: 0 }, { x: -1, z: 0 }, 8), null);
  assert.equal(cityAheadOf(zones, { x: -40, y: -54, z: 0 }, { x: 0, z: 1 }, 8), null);
  // gatherFood's legs: from 60 outside it east, 60 long: shut at the city's depth, open at the surface.
  assert.ok(headingsIntoZones(zones, { x: -R - 40, y: -45, z: 0 }, 60).has(2));
  assert.ok(!headingsIntoZones(zones, { x: -R - 40, y: 70, z: 0 }, 60).has(2));
});

test("15k: the model's words name the city, the warden and the override", () => {
  const [z] = cityZonesOf(signs(WALL), signs([[10, -50, 5, "sculk_shrieker"]]));
  assert.match(zoneText(z), /^an ancient city about \(0, 0\) \(12 of its deepslate bricks and tiles seen; 1 sculk shrieker\): its sculk shriekers call a warden.*\{city: true\}/);
  assert.equal(zoneText(z), cityZoneText(z));
  assert.match(zoneRefusal(z, "goTo (1, 2)"), /^goTo \(1, 2\): into the ancient city about \(0, 0\) \(148 blocks round it below y 2; .*\{city: true\}/);
  assert.equal(zoneRefusal(z, "goTo (1, 2)", true), cityRefusal(z, "goTo (1, 2)", true));
  assert.match(cityRefusal(z, "goTo (1, 2)", true), /deeper into the ancient city.*Out of it first/);
  assert.equal(zoneName(z), "an ancient city's zone");
});

test("15k: the book on a bot: blocks noted in the overworld below y 0 make a zone, goTo into it refused unless meant, none while a meant walk runs, the knob off none but its footprint", async () => {
  const bot = { game: { dimension: "overworld" }, entity: { position: { x: -100, y: -45, z: 0 } } } as unknown as Bot;
  forgetCities(bot);
  for (const [x, y, z, what] of WALL.slice(0, 3)) assert.equal(noteCityBlock(bot, { x, y, z }, what, 1), true);
  assert.equal(noteCityBlock(bot, { x: 0, y: -50, z: -10 }, B, 2), false, "noted once");
  assert.equal(noteCityBlock(bot, { x: 0, y: 5, z: 0 }, T, 2), false, "above y 0");
  assert.equal(noteCityBlock(bot, { x: 0, y: -40, z: 30 }, "tuff_bricks", 2), false, "a trial chamber's");
  assert.equal(cityZones(bot).length, 0);
  assert.equal(noteWarden(bot, { id: 5, x: 5, y: -50, z: 0, at: 3 }), true);
  assert.equal(noteWarden(bot, { id: 5, x: 9, y: -50, z: 0, at: 4 }), false);
  assert.equal(cityZones(bot).length, 1, "three blocks and a warden");
  assert.equal(bastionZones(bot).length, 1);
  assert.throws(() => refuseIntoBastion(bot, { x: 0, y: -45, z: 0 }, "goTo (0, 0)", false), /into the ancient city about \(0, -9\).*\{city: true\}/);
  assert.throws(() => refuseIntoBastion(bot, { x: 0, y: -45, z: 0 }, "goTo (0, 0)", { bastion: true }), /ancient city/);
  assert.doesNotThrow(() => refuseIntoBastion(bot, { x: 0, y: -45, z: 0 }, "goTo (0, 0)", { city: true }));
  assert.doesNotThrow(() => refuseIntoBastion(bot, { x: 0, y: 70, z: 0 }, "goTo (0, 0)", false));
  assert.doesNotThrow(() => refuseIntoBastion(bot, { x: -200, y: -45, z: 0 }, "goTo (-200, 0)", false));
  await withCityAllowed(bot, async () => assert.equal(cityZones(bot).length, 0));
  assert.equal(cityZones(bot).length, 1);
  assert.deepEqual(outsideBastions(bot, [{ x: -10, y: -45, z: 0 }, { x: -150, y: -45, z: 0 }]), [{ x: -150, y: -45, z: 0 }]);
  assert.deepEqual(outOfCities(bot, [{ x: -10, y: -45, z: 0 }, { x: -150, y: -45, z: 0 }]), [{ x: -150, y: -45, z: 0 }]);
  ancientCityKnobs.zone = false;
  try {
    assert.equal(cityZones(bot).length, 0);
    assert.equal(bastionZones(bot).length, 0);
    assert.equal(cityFootprint(bot).length, 1);
    assert.doesNotThrow(() => refuseIntoBastion(bot, { x: 0, y: -45, z: 0 }, "goTo (0, 0)", false));
  } finally {
    ancientCityKnobs.zone = true;
  }
  // Not in the Nether.
  const nether = { game: { dimension: "the_nether" }, entity: { position: { x: 0, y: 40, z: 0 } } } as unknown as Bot;
  assert.equal(noteCityBlock(nether, { x: 0, y: -45, z: 0 }, T, 1), false);
  assert.equal(cityZones(nether).length, 0);
});

test("15k, the record's proposal (deepDark, off): z15i-s11's shriekers make small flat zones; the death's place in one, the stronghold's portal room in none", () => {
  const shriekers = signs(Z15I_SHRIEKERS).map((s) => ({ ...s, summon: true }));
  const zones = deepZonesOf(shriekers);
  assert.ok(zones.length >= 3 && zones.every((z) => z.deep && z.kind === "city"));
  // Where the bot stood 1.4 from the shrieker at 256.92 min and where it died: in a zone.
  assert.ok(zones.some((z) => inZone(z, { x: -13950, y: -41, z: -2540 })));
  assert.ok(zones.some((z) => inZone(z, { x: -13944, y: -41, z: -2541 })));
  // The portal room's middle (-13931, -15, -2497), 26 over the nearest shrieker: in none; nor anywhere DEEP_HEIGHT over them.
  assert.ok(!zones.some((z) => inZone(z, { x: -13931, y: -15, z: -2497 })));
  assert.ok(!zones.some((z) => inZone(z, { x: -13951, y: -41 + DEEP_HEIGHT + 1, z: -2539 })));
  assert.ok(zones.every((z) => z.radius >= DEEP_RADIUS));
  // A catalyst's shriekers (can_summon false) make none; one in a city's zone is the city's.
  assert.equal(deepZonesOf(shriekers.map((s) => ({ ...s, summon: false }))).length, 0);
  const [city] = cityZonesOf(signs(WALL));
  assert.equal(deepZonesOf([{ x: 10, y: -45, z: 0, what: "sculk_shrieker", summon: true, at: 1 }], [city]).length, 0);
  // Its words.
  assert.match(zoneText(zones[0]), /^sculk shriekers of the deep dark about .*\{city: true\}/);
  assert.match(zoneRefusal(zones[0], "goTo (1, 2)"), /^goTo \(1, 2\): by the sculk shriekers about/);
});

test("15k: the deep dark's zones only with their knob on", () => {
  const bot = { game: { dimension: "overworld" }, entity: { position: { x: -13958, y: -36, z: -2552 } } } as unknown as Bot;
  forgetCities(bot);
  for (const [x, y, z, what] of Z15I_SHRIEKERS) noteCityBlock(bot, { x, y, z }, what, 1, true);
  assert.equal(cityZones(bot).length, 0);
  ancientCityKnobs.deepDark = true;
  try {
    assert.ok(cityZones(bot).length >= 3);
    assert.throws(() => refuseIntoBastion(bot, { x: -13944, y: -41, z: -2541 }, "goTo (-13944, -2541)", false), /sculk shriekers/);
  } finally {
    ancientCityKnobs.deepDark = false;
  }
  assert.equal(cityZones(bot).length, 0);
});
