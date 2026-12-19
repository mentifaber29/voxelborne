// Round 14e: the bastion zone's pure rules (bastion.ts), with what the eyes saw in z13o-s4's and z13p-s6's places (the world
// copies read offline: the look round of sight.ts from the runs' positions, 20000 rays, the view's 80 in the Nether).
import assert from "node:assert/strict";
import { test } from "node:test";
import { BASTION_RADIUS, BASTION_RADIUS_MAX, BLOCKS_SEEN, cellsOutside, deeperIn, headingsIntoZones, inZone, keepOut, notRuins, walkInto, zoneAt, zoneRefusal, zoneText, zonesOf, type BastionSign, type BastionZone } from "./bastion";
import { awayFromZones } from "./fortressSearch";

const signs = (rows: Array<[number, number, number, string]>): BastionSign[] => rows.map(([x, y, z, what]) => ({ x, y, z, what, at: 1000 }));
const P = "polished_blackstone_bricks";
const C = "cracked_polished_blackstone_bricks";

// z13o-s4 at 79.32 min: the first look at the bastion of (-408..-353, -1023..-960) (its middle (-381, -992)), from (-366, 69, -1033),
// the eyes at x + 0.01: 26 of its north wall's bricks 26 to 37 off.
const Z13O_FIRST: Array<[number, number, number, string]> = [
  [-394, 79, -1023, C], [-391, 78, -1023, P], [-395, 79, -1023, P], [-393, 78, -1023, C], [-394, 78, -1023, C], [-396, 78, -1023, P], [-393, 77, -1023, C],
  [-395, 77, -1023, C], [-397, 77, -1023, P], [-394, 76, -1023, C], [-399, 77, -1023, C], [-396, 76, -1023, C], [-398, 76, -1023, C], [-395, 69, -1023, P],
  [-397, 68, -1023, C], [-399, 68, -1023, C], [-396, 68, -1023, P], [-398, 67, -1023, P], [-400, 66, -1023, C], [-399, 66, -1023, C], [-400, 65, -1022, C],
  [-400, 65, -1023, P], [-400, 64, -1023, C], [-400, 64, -1022, C], [-400, 63, -1023, C], [-395, 64, -1023, P]
];
// z13p-s6 at 106.64 min: the only look at the bastion of (97..152, 2576..2639) (its middle (125, 2608)) from outside it, from
// (129, 70, 2654), the eyes at x + 0.01 (at x + 0.45: 0; at x - 0.45: 4).
const Z13P_GLIMPSE: Array<[number, number, number, string]> = [
  [140, 70, 2639, C], [144, 61, 2639, C], [145, 61, 2639, P], [144, 60, 2639, C], [143, 60, 2639, P]
];
// z13p-s6's world: the Nether ruined portal of (-255..-242, 29..37, 2288..2296), every one of its blocks of these kinds.
const RUINED_PORTAL: Array<[number, number, number, string]> = [
  [-252, 30, 2296, C], [-252, 31, 2289, P], [-251, 30, 2291, "crying_obsidian"], [-251, 30, 2292, "obsidian"], [-251, 30, 2293, "obsidian"], [-250, 31, 2295, C],
  [-247, 31, 2289, P], [-247, 32, 2290, "obsidian"], [-247, 32, 2291, "obsidian"], [-247, 32, 2292, "obsidian"], [-247, 32, 2293, "obsidian"], [-247, 32, 2294, "obsidian"],
  [-247, 32, 2295, P], [-247, 33, 2290, "crying_obsidian"], [-247, 33, 2294, "obsidian"], [-247, 34, 2289, "chiseled_polished_blackstone"], [-247, 34, 2290, "obsidian"],
  [-247, 34, 2294, "obsidian"], [-247, 35, 2290, "obsidian"], [-247, 35, 2294, "crying_obsidian"], [-247, 36, 2290, "obsidian"], [-247, 36, 2294, "obsidian"],
  [-247, 37, 2290, "crying_obsidian"], [-246, 31, 2290, C], [-246, 32, 2290, P], [-246, 32, 2294, P], [-245, 30, 2294, P], [-244, 30, 2290, C]
];

const zone = (x: number, z: number, radius = BASTION_RADIUS): BastionZone => ({ x, z, radius, brutes: 0, blocks: 10, gilded: false, since: 0 });

test("14e z13o-s4: the first look at the bastion makes its zone, and the bot, its next stand and the brute's home are in it", () => {
  const zones = zonesOf([], signs(Z13O_FIRST), [], 2000);
  assert.equal(zones.length, 1);
  const z = zones[0];
  assert.deepEqual([z.x, z.z, z.radius, z.blocks], [-397, -1023, BASTION_RADIUS, 26]);
  // The bot where it looked (44 from the bastion's middle), the hunt's next stand of the run, the killer's home (-394, 74, -1019),
  // where it met the bot (-380, 75, -1027): all in the zone; the forest east where the hunt had been (-339, -1041) is not.
  for (const p of [{ x: -366, z: -1033 }, { x: -381, z: -1027 }, { x: -394, z: -1019 }, { x: -380, z: -1027 }]) assert.ok(inZone(z, p), `${p.x},${p.z}`);
  assert.ok(!inZone(z, { x: -339, z: -1041 }));
  // From inside: the run's stand (-381, 75, -1027) is deeper in, no walk to it; the forest east further out is one.
  const here = { x: -365.7, y: 69, z: -1033 };
  assert.deepEqual(keepOut(zones, [{ x: -381, y: 75, z: -1027 }, { x: -330, y: 68, z: -1036 }], here, 0.5), [{ x: -330, y: 68, z: -1036 }]);
  // The server test's first fix rep: the forest seen north at (-356, 72, -1083), outside the zone, 51 off at 61 degrees from
  // straight away from the zone's middle: a place outside it is one to go to (the paths keep the way there from going deeper).
  assert.equal(keepOut(zones, [{ x: -356, y: 72, z: -1083 }], here).length, 1);
  // In the zone along the wall (west of north), no.
  assert.equal(keepOut(zones, [{ x: -372, y: 70, z: -1060 }], here).length, 0);
});

test("14e z13p-s6: the bastion's one glimpse from outside makes its zone (4 or more of its bricks), the bot in it, and the legs north into it turn", () => {
  assert.ok(BLOCKS_SEEN <= 4, "the glimpse at x - 0.45 was 4 bricks");
  const zones = zonesOf([], signs(Z13P_GLIMPSE), [], 2000);
  assert.equal(zones.length, 1);
  const z = zones[0];
  assert.deepEqual([z.x, z.z, z.radius], [143, 2639, BASTION_RADIUS]);
  // The bot at (129, 70, 2654), 21 from the zone's middle: inside. The run's straight run north and the pie chart's lead
  // north-east lead deeper in; north-west along the wall is no way out either (OUT_CONE): out of it to the west.
  const here = { x: 129, y: 70, z: 2654 };
  assert.ok(zoneAt(zones, here));
  const into = headingsIntoZones(zones, here, 48);
  assert.ok(into.has(0) && into.has(1) && into.has(7), "north, north-east and north-west lead in or along");
  assert.ok(!into.has(5) && !into.has(4), "south-west and south lead out");
  assert.equal(awayFromZones(0, into), 6);
  // Fewer than BLOCKS_SEEN: no zone.
  assert.equal(zonesOf([], signs(Z13P_GLIMPSE.slice(0, BLOCKS_SEEN - 1))).length, 0);
});

test("14e: a ruined portal's bricks by its obsidian make no zone; a gilded blackstone alone does, and so does a piglin brute", () => {
  const all = signs(RUINED_PORTAL);
  const bricks = all.filter((s) => !/obsidian/.test(s.what));
  const ruins = all.filter((s) => /obsidian/.test(s.what));
  assert.equal(bricks.length, 11);
  assert.equal(notRuins(bricks, ruins).length, 0);
  assert.equal(zonesOf([], bricks, ruins).length, 0);
  // Without its obsidian seen they would.
  assert.equal(zonesOf([], bricks).length, 1);
  assert.equal(zonesOf([], [{ x: 0, y: 64, z: 0, what: "gilded_blackstone" }]).length, 1);
  const brute = zonesOf([{ id: 7, x: 136, y: 67, z: 2608, at: 5 }], []);
  assert.deepEqual([brute.length, brute[0].brutes, brute[0].radius], [1, 1, BASTION_RADIUS]);
});

test("14e: the radius grows with what was seen further out, to BASTION_RADIUS_MAX; two bastions 145 apart are two zones", () => {
  const wide = signs([[0, 64, 0, P], [1, 64, 0, P], [2, 64, 0, P], [3, 64, 0, P], [-50, 64, 0, P], [50, 64, 0, P]]);
  const z = zonesOf([], wide)[0];
  // Its middle (1, 0); the farthest, (-50, 0), 51 off: 59, under the most.
  assert.deepEqual([z.x, z.radius], [1, 59]);
  assert.equal(zonesOf([], signs([...wide.map((s): [number, number, number, string] => [s.x, s.y, s.z, s.what]), [-70, 64, 0, P]]))[0].radius, BASTION_RADIUS_MAX);
  const far = signs([...Array.from({ length: 6 }, (_, i): [number, number, number, string] => [i, 70, 0, P]), ...Array.from({ length: 6 }, (_, i): [number, number, number, string] => [i, 70, 145, P])]);
  assert.equal(zonesOf([], far).length, 2);
});

test("14e: walks into a zone, and deeper into the one the bot is in, are refused; out of it and round it are not", () => {
  const zones = [zone(0, 0)];
  // From outside: into it.
  assert.deepEqual(walkInto(zones, { x: 70, z: 0 }, { x: 10, z: 0 })?.deeper, false);
  assert.equal(walkInto(zones, { x: 70, z: 0 }, { x: 60, z: 30 }), null);
  // From inside (30 off): 12 or more nearer its middle is deeper; round it at the same distance or out is not.
  assert.equal(walkInto(zones, { x: 30, z: 0 }, { x: 10, z: 0 })?.deeper, true);
  assert.equal(walkInto(zones, { x: 30, z: 0 }, { x: 0, z: 25 }), null);
  assert.equal(walkInto(zones, { x: 30, z: 0 }, { x: 60, z: 0 }), null);
  assert.ok(deeperIn(zones[0], { x: 30, z: 0 }, { x: 20, z: 0 }));
  assert.ok(!deeperIn(zones[0], { x: 30, z: 0 }, { x: 27, z: 0 }));
});

test("14e: the flights' cells: outside the zones, from inside further out, all of them when none is", () => {
  const zones = [zone(0, 0)];
  const cells = [
    { x: 20, y: 64, z: 0 },
    { x: 40, y: 64, z: 0 },
    { x: 60, y: 64, z: 0 }
  ];
  assert.deepEqual(cellsOutside(zones, cells, { x: 70, y: 64, z: 0 }), [{ x: 60, y: 64, z: 0 }]);
  assert.deepEqual(cellsOutside(zones, cells, { x: 30, y: 64, z: 0 }), [{ x: 40, y: 64, z: 0 }, { x: 60, y: 64, z: 0 }]);
  assert.deepEqual(cellsOutside(zones, [cells[0]], { x: 30, y: 64, z: 0 }), [cells[0]]);
  // keepOut keeps none then (the searches go another way).
  assert.deepEqual(keepOut(zones, [cells[0]], { x: 30, z: 0 }), []);
});

test("14e: the legs from outside keep out, from inside only out; awayFromZones turns to the nearest free heading, right first", () => {
  const zones = [zone(0, 0)];
  const fromEast = headingsIntoZones(zones, { x: 80, z: 0 }, 48);
  assert.ok(fromEast.has(6), "west leads in");
  assert.ok(!fromEast.has(2), "east does not");
  const inside = headingsIntoZones(zones, { x: 20, z: 0 }, 48);
  assert.ok(inside.has(6) && !inside.has(2));
  assert.equal(awayFromZones(2, inside), 2);
  assert.equal(awayFromZones(6, new Set([6, 7, 5])), 0);
  assert.equal(awayFromZones(0, new Set([0, 1, 2, 3, 4, 5, 6, 7])), null);
});

test("14e: the model's words name the bastion, the brutes and the override", () => {
  const z = zonesOf([{ id: 1, x: 0, y: 70, z: 0, at: 0 }], signs(Z13P_GLIMPSE.map(([x, y, zz, w]) => [x - 140, y, zz - 2639, w] as [number, number, number, string])))[0];
  assert.match(zoneText(z), /bastion remnant about \(\d+, -?\d+\).*piglin brute.*\{bastion: true\}/);
  assert.match(zoneRefusal(z, "goTo (1, 2)"), /^goTo \(1, 2\): into the bastion remnant .*\{bastion: true\}/);
  assert.match(zoneRefusal(z, "goTo (1, 2)", true), /deeper into the bastion remnant.*Out of it first/);
});

test("14e: the book on a bot: a brute noted makes a zone in the Nether, goTo into it refused unless meant, none while a meant walk runs, the knob off none", async () => {
  const { bastionKnobs, bastionZones, forgetBastions, noteBrute, refuseIntoBastion, withBastionAllowed, outsideBastions } = await import("./bastion");
  const bot = { game: { dimension: "the_nether" }, entity: { position: { x: 200, y: 70, z: 0 } } } as unknown as import("mineflayer").Bot;
  forgetBastions(bot);
  assert.equal(noteBrute(bot, { id: 9, x: 0, y: 70, z: 0, at: 1 }), true);
  assert.equal(noteBrute(bot, { id: 9, x: 5, y: 70, z: 5, at: 2 }), false);
  assert.equal(bastionZones(bot).length, 1);
  assert.throws(() => refuseIntoBastion(bot, { x: 10, z: 0 }, "goTo (10, 0)", false), /into the bastion remnant about \(0, 0\).*\{bastion: true\}/);
  assert.doesNotThrow(() => refuseIntoBastion(bot, { x: 10, z: 0 }, "goTo (10, 0)", true));
  assert.doesNotThrow(() => refuseIntoBastion(bot, { x: 100, z: 0 }, "goTo (100, 0)", false));
  await withBastionAllowed(bot, async () => assert.equal(bastionZones(bot).length, 0));
  assert.equal(bastionZones(bot).length, 1);
  // The flights' cells from outside: those in the zone left out.
  assert.deepEqual(outsideBastions(bot, [{ x: 10, y: 70, z: 0 }, { x: 150, y: 70, z: 0 }]), [{ x: 150, y: 70, z: 0 }]);
  bastionKnobs.zone = false;
  try {
    assert.equal(bastionZones(bot).length, 0);
    assert.doesNotThrow(() => refuseIntoBastion(bot, { x: 10, z: 0 }, "goTo (10, 0)", false));
  } finally {
    bastionKnobs.zone = true;
  }
  // Not in the overworld.
  const over = { game: { dimension: "overworld" }, entity: { position: { x: 0, y: 70, z: 0 } } } as unknown as import("mineflayer").Bot;
  assert.equal(noteBrute(over, { id: 1, x: 0, y: 70, z: 0, at: 1 }), false);
  assert.equal(bastionZones(over).length, 0);
});

// ---- zone1 (docs/phases/zone1.md): out of a bastion's zone at once -----------------------------------------------------

test("zone1: in a bastion's zone: out of it at once; not a fortress's or a city's, not low, not with a mob at hand, not while mc.enterPortal runs, not by a meant walk's end, not in the quiet", async () => {
  const { judgeBastionLeave } = await import("./bastion");
  const now = 1000;
  const base = { zone: zone(0, 0), hostiles: [] as Array<{ distance: number }>, low: false, now, quietUntil: 0, held: false, arriving: false };
  assert.match(judgeBastionLeave(base) ?? "", /^in the bastion remnant's zone about \(0, 0\) \(10 of its blackstone bricks seen\): out of it at once, away from its middle/);
  assert.equal(judgeBastionLeave({ ...base, zone: null }), null);
  assert.equal(judgeBastionLeave({ ...base, zone: { ...zone(0, 0), kind: "fortress" } }), null, "14l's fortress: the hunt's own walk");
  assert.equal(judgeBastionLeave({ ...base, zone: { ...zone(0, 0), kind: "city" } }), null, "15k's city");
  assert.equal(judgeBastionLeave({ ...base, low: true }), null, "low: the flights and the heal hold");
  assert.equal(judgeBastionLeave({ ...base, hostiles: [{ distance: 2.5 }] }), null, "a mob at hand: fought first");
  assert.ok(judgeBastionLeave({ ...base, hostiles: [{ distance: 9 }] }));
  assert.equal(judgeBastionLeave({ ...base, arriving: true }), null, "the arrival's gold and lava cover first");
  assert.equal(judgeBastionLeave({ ...base, held: true }), null, "by the end of a meant walk (14r's walk back to the portal among them)");
  assert.equal(judgeBastionLeave({ ...base, quietUntil: now + 1 }), null, "after one that did not get out");
});

test("zone1: on the bot: a brute's zone round the bot wants the leave; the knob off, outside it, by a meant walk's end (14r: the walk to the portal), in the overworld none", async () => {
  const { bastionLeaveWanted, forgetBastions, noteBrute, withBastionAllowed, withPortalZonesOff, portalZoneKnobs } = await import("./bastion");
  const { zoneLeaveKnobs, MEANT_HOLD_NEAR } = await import("./outpost");
  const bot = { game: { dimension: "the_nether" }, entity: { position: { x: 20, y: 70, z: 0 } }, entities: {} } as unknown as import("mineflayer").Bot;
  forgetBastions(bot);
  noteBrute(bot, { id: 9, x: 0, y: 70, z: 0, at: 1 });
  assert.ok(bastionLeaveWanted(bot, [], false));
  assert.equal(bastionLeaveWanted(bot, [], true), null, "low");
  const knobs = { ...zoneLeaveKnobs };
  zoneLeaveKnobs.bastion = false;
  try {
    assert.equal(bastionLeaveWanted(bot, [], false), null, "the line");
  } finally {
    Object.assign(zoneLeaveKnobs, knobs);
  }
  // 14r: the walk back to the portal (in the zone) is meant: no leave while it runs, none at its end while the bot stays there.
  assert.equal(portalZoneKnobs.open, true);
  await withPortalZonesOff(bot, { x: 20, y: 70, z: 0 }, async () => assert.equal(bastionLeaveWanted(bot, [], false), null));
  assert.equal(bastionLeaveWanted(bot, [], false), null, "at the portal the walk ended at");
  (bot.entity.position as { x: number }).x = 20 + MEANT_HOLD_NEAR + 2;
  assert.ok(bastionLeaveWanted(bot, [], false), "walked on from there");
  await withBastionAllowed(bot, async () => undefined);
  assert.equal(bastionLeaveWanted(bot, [], false), null, "a goTo's {bastion: true}");
  // Outside the zone: none.
  (bot.entity.position as { x: number }).x = 200;
  assert.equal(bastionLeaveWanted(bot, [], false), null);
  forgetBastions(bot);
  const over = { game: { dimension: "overworld" }, entity: { position: { x: 0, y: 70, z: 0 } }, entities: {} } as unknown as import("mineflayer").Bot;
  assert.equal(bastionLeaveWanted(over, [], false), null);
});
