// 17a (docs/phases/17a.md): z17b-s2's outpost (the death world's copy: its tower x 64-79, z 14113-14128, the structure's box
// x 48-95, z 14097-14144, middle (71.5, 14120.5); its watchtower's 8 banners at y 80, its 6 targets at x 88-93, z 14099-14112).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import {
  BANNER_OVER_FLOOR,
  OUTPOST_RADIUS,
  OUTPOST_RADIUS_WIDE,
  OUTPOST_RADIUS_WIDE_MAX,
  SIGNS_FAR,
  SIGNS_WITHIN,
  collectKeepsOut,
  forgetOutposts,
  headingsIntoZones,
  inZone,
  lookForSigns,
  noteSighting,
  outpostKnobs,
  outpostZones,
  zonesOf,
  type OutpostSign,
  type Sighting
} from "./outpost";

const T0 = 1_796_205_000_000;
const LINE = { middle: false, wider: false };
const FIX = { middle: true, wider: true };
/** The run's zone: two pillagers 30 s apart (their mean (99, 14134), its "outpost" event), a third later ((91, 14139), leave_outpost's). */
const RUN: Sighting[] = [
  { id: 2001, x: 103, y: 70, z: 14153, at: T0 },
  { id: 2002, x: 95, y: 68, z: 14115, at: T0 + 35_000 },
  { id: 2887, x: 75, y: 70, z: 14149, at: T0 + 70_000 }
];
const BANNERS: OutpostSign[] = [
  [68, 14113], [74, 14113], [64, 14117], [78, 14117], [64, 14123], [78, 14123], [68, 14127], [74, 14127]
].map(([x, z]) => ({ x, y: 80 - BANNER_OVER_FLOOR, z, what: "watchtower's banner (a white wall banner)" }));
const TARGETS: OutpostSign[] = [
  [89, 72, 14099], [93, 72, 14099], [88, 73, 14104], [92, 73, 14104], [89, 74, 14112], [93, 74, 14112]
].map(([x, y, z]) => ({ x, y, z, what: "target (a carved pumpkin on a hay bale)" }));
const MIDDLE = { x: 71.5, z: 14120.5 };
/** The run's way: the west leg's end at -125 s, the trees the collect went to, the death, where leave_outpost ended. */
const WEST_LEG_END = { x: 116, y: 67, z: 14119 };
const DEATH = { x: 88, y: 75, z: 14173 };
const LEFT_AT = { x: 84.1, y: 79, z: 14194.9 };

test("17a: z17b-s2's line: the zone from its pillagers only, where they were seen, 27 off the tower toward the bot, 48 round", () => {
  const two = zonesOf(RUN.slice(0, 2), [], LINE);
  assert.deepEqual([two[0].x, two[0].z, two[0].radius], [99, 14134, OUTPOST_RADIUS]);
  const z = zonesOf(RUN, [], LINE)[0];
  assert.deepEqual([z.x, z.z, z.radius], [91, 14139, OUTPOST_RADIUS]);
  assert.ok(Math.hypot(z.x - MIDDLE.x, z.z - MIDDLE.z) > 25, "off the tower");
  // The death spot 34 off its middle: inside; where leave_outpost ended 56 off: outside (the collect went back from there).
  assert.equal(inZone(z, DEATH), true);
  assert.equal(inZone(z, LEFT_AT), false);
});

test("17a: the outpost's blocks centre the zone (its banners and targets), the pillagers only widen it; 64 round", () => {
  const signs = zonesOf([], [...BANNERS, ...TARGETS], FIX)[0];
  assert.ok(Math.hypot(signs.x - MIDDLE.x, signs.z - MIDDLE.z) < 10, `the middle (${signs.x}, ${signs.z})`);
  assert.equal(signs.radius, OUTPOST_RADIUS_WIDE);
  assert.equal(signs.y, 67, "the floor: the tower's (its banners 13 over it)");
  const withRun = zonesOf(RUN, [...BANNERS, ...TARGETS], FIX)[0];
  assert.deepEqual([withRun.x, withRun.z], [signs.x, signs.z], "the pillagers met do not move it");
  assert.ok(withRun.radius >= OUTPOST_RADIUS_WIDE && withRun.radius <= OUTPOST_RADIUS_WIDE_MAX);
  // The banners alone: the tower's middle.
  const tower = zonesOf([], BANNERS, FIX)[0];
  assert.deepEqual([tower.x, tower.z], [71, 14120]);
  // The run's west leg's end and its death spot inside; the bot at the leg's start (139, 63, 14125) 60 off: inside too, and
  // the leg west from it blocked (gatherFood's headings: index 6 west).
  for (const p of [WEST_LEG_END, DEATH, { x: 139, y: 63, z: 14125 }]) assert.ok(inZone(withRun, p), JSON.stringify(p));
  const from = { x: 160, y: 64, z: 14073 };
  assert.ok(headingsIntoZones([signs], from, 56).has(6) || headingsIntoZones([signs], from, 56).has(5), "from (160, 14073) no leg west or south-west into it");
  // Without the outpost's blocks: the run's own middle, 64 round.
  const run = zonesOf(RUN, [], FIX)[0];
  assert.deepEqual([run.x, run.z, run.radius], [91, 14139, OUTPOST_RADIUS_WIDE]);
});

/** A bot as lookForSigns reads it: the registry's two blocks, the cells about, the open profile (no sight test). */
function signBot(cells: Array<{ p: Vec3; name: string }>, at = new Vec3(0, 64, 0)): Bot {
  const ids: Record<string, number> = { carved_pumpkin: 1, white_wall_banner: 2, hay_block: 3, stone: 4 };
  const find = (p: Vec3): { name: string; type: number } | null => {
    const c = cells.find((x) => x.p.equals(p));
    return c ? { name: c.name, type: ids[c.name] ?? 0 } : null;
  };
  return {
    entity: { position: at },
    game: { dimension: "overworld" },
    entities: {},
    registry: { blocksByName: { carved_pumpkin: { id: 1 }, white_wall_banner: { id: 2 } } },
    findBlocks: (o: { matching: number[]; maxDistance: number }) => cells.filter((c) => o.matching.includes(ids[c.name]) && c.p.distanceTo(at) <= o.maxDistance).map((c) => c.p),
    blockAt: (p: Vec3) => find(p)
  } as unknown as Bot;
}

test("17a: the outpost's blocks noted from SIGNS_FAR, the watchtower's banners among them; on the line only targets within 48", () => {
  const cells = [
    { p: new Vec3(0, 80, 70), name: "white_wall_banner" },
    { p: new Vec3(60, 72, 0), name: "carved_pumpkin" },
    { p: new Vec3(60, 71, 0), name: "hay_block" },
    { p: new Vec3(-50, 70, 0), name: "carved_pumpkin" },
    { p: new Vec3(-50, 69, 0), name: "stone" }
  ];
  assert.ok(SIGNS_FAR > 75 && SIGNS_WITHIN === 48);
  const saved = { ...outpostKnobs };
  try {
    Object.assign(outpostKnobs, { far: false, banners: false });
    const line = signBot(cells);
    assert.equal(lookForSigns(line), false, "the line: the target 60 off is beyond 48, no banners");
    Object.assign(outpostKnobs, { far: true, banners: true });
    const fix = signBot(cells);
    assert.equal(lookForSigns(fix), true);
    noteSighting(fix, { id: -1, x: 500, y: 64, z: 500, at: T0 });
    const zones = outpostZones(fix);
    assert.equal(zones.length, 2, JSON.stringify(zones));
    const banner = zones.find((z) => z.signs.some((w) => w.startsWith("watchtower")));
    assert.ok(banner && banner.y === 80 - BANNER_OVER_FLOOR, JSON.stringify(banner));
    assert.ok(zones.some((z) => z.x === 60 && z.signs[0].startsWith("target")), "the target on its hay bale");
    assert.ok(!zones.some((z) => z.x === -50), "a carved pumpkin on no hay bale is none");
    forgetOutposts(fix);
  } finally {
    Object.assign(outpostKnobs, saved);
  }
});

test("17a: mc.collect leaves the blocks inside a zone the bot is outside of, from inside those nearer its middle; on the line as before", () => {
  // Out of the zone (64 round the run's middle (91, 14139)) as leave_outpost leaves it: 8 past its edge.
  const out = { x: 84, y: 79, z: 14215 };
  const bot = { entity: { position: new Vec3(out.x, out.y, out.z) }, game: { dimension: "overworld" }, entities: {} } as unknown as Bot;
  for (const s of RUN) noteSighting(bot, s);
  const zone = outpostZones(bot)[0];
  assert.ok(!inZone(zone, out), "the bot outside it");
  // The run's trees: the log 3.6 off at turn 8 (87, 79, 14185), 46 from the zone's middle; another 83 off.
  const near = { x: 87, y: 79, z: 14185 };
  const far = { x: 95, y: 79, z: 14222 };
  assert.equal(collectKeepsOut(bot, near), true);
  assert.equal(collectKeepsOut(bot, far), false);
  const saved = outpostKnobs.collect;
  try {
    outpostKnobs.collect = false;
    assert.equal(collectKeepsOut(bot, near), false, "the line");
  } finally {
    outpostKnobs.collect = saved;
  }
  // From inside (60 off its middle, a chase took it in): what lies further out is taken, what lies nearer its middle not.
  (bot.entity as unknown as { position: Vec3 }).position = new Vec3(91, 70, 14199);
  assert.equal(collectKeepsOut(bot, near), true, "from inside: not nearer its middle");
  assert.equal(collectKeepsOut(bot, { x: 91, y: 70, z: 14201 }), false, "from inside: further out, taken");
  forgetOutposts(bot);
  assert.equal(collectKeepsOut(bot, near), false, "no zone");
});
