// 17a2 (docs/phases/17a2.md), the owner's answer to 17a's first question: "not every wall banner counts as an outpost; wall
// banners shall not be used for the recognition at all". outpost.ts outpostKnobs.banners off; the rest of 17a kept. z17b-s2's
// outpost (the death world's copy): the structure's box x 48-95, z 14097-14144, middle (71.5, 14120.5); its 6 targets at x 88-93,
// z 14099-14112.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { OUTPOST_RADIUS_WIDE, SIGNS_FAR, forgetOutposts, inZone, lookForSigns, noteSighting, outpostKnobs, outpostZones, zonesOf, type OutpostSign } from "./outpost";

const TARGETS: OutpostSign[] = [
  [89, 72, 14099], [93, 72, 14099], [88, 73, 14104], [92, 73, 14104], [89, 74, 14112], [93, 74, 14112]
].map(([x, y, z]) => ({ x, y, z, what: "target (a carved pumpkin on a hay bale)" }));
const BOX = { x0: 48, x1: 95, z0: 14097, z1: 14144 };
const MIDDLE = { x: 71.5, z: 14120.5 };

test("17a2: the knobs: no banners; the rest of 17a on", () => {
  assert.deepEqual({ ...outpostKnobs }, { far: true, banners: false, middle: true, wider: true, collect: true });
});

/** A bot as lookForSigns reads it (outpost17a.test.ts's): the registry's blocks, the cells about, the open profile. */
function signBot(cells: Array<{ p: Vec3; name: string }>, at = new Vec3(0, 64, 0)): Bot {
  const ids: Record<string, number> = { carved_pumpkin: 1, white_wall_banner: 2, hay_block: 3 };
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

test("17a2: a white wall banner makes no zone, whoever hung it; a target on its hay bale within SIGNS_FAR does", () => {
  const banner = signBot([{ p: new Vec3(0, 80, 40), name: "white_wall_banner" }]);
  assert.equal(lookForSigns(banner), false, "a banner alone: nothing noted");
  noteSighting(banner, { id: -1, x: 500, y: 64, z: 500, at: Date.now() });
  assert.equal(outpostZones(banner).length, 0, "no zone");
  forgetOutposts(banner);
  const target = signBot([
    { p: new Vec3(0, 80, 40), name: "white_wall_banner" },
    { p: new Vec3(80, 72, 0), name: "carved_pumpkin" },
    { p: new Vec3(80, 71, 0), name: "hay_block" }
  ]);
  assert.ok(SIGNS_FAR >= 80);
  assert.equal(lookForSigns(target), true);
  noteSighting(target, { id: -2, x: 500, y: 64, z: 500, at: Date.now() });
  const zones = outpostZones(target);
  assert.equal(zones.length, 1, JSON.stringify(zones));
  assert.deepEqual([zones[0].x, zones[0].z, zones[0].signs], [80, 0, ["target (a carved pumpkin on a hay bale)"]]);
  forgetOutposts(target);
});

test("17a2: z17b-s2's targets alone: the zone's middle on them (24 off the structure's), 64 round: the whole box inside", () => {
  const zone = zonesOf([], TARGETS)[0];
  assert.equal(zone.radius, OUTPOST_RADIUS_WIDE);
  const off = Math.hypot(zone.x - MIDDLE.x, zone.z - MIDDLE.z);
  assert.ok(off > 20 && off < 26, `the middle (${zone.x}, ${zone.z}) ${off.toFixed(1)} off the structure's`);
  for (const [x, z] of [[BOX.x0, BOX.z0], [BOX.x0, BOX.z1], [BOX.x1, BOX.z0], [BOX.x1, BOX.z1]]) assert.ok(inZone(zone, { x, z }), `the box's corner (${x}, ${z})`);
  // The run's way at -125 s (139, 63, 14125) inside; its death spot (88, 75, 14173) 68 off: outside now (17a's banners had the
  // middle on the tower, the spot 56 off).
  assert.equal(inZone(zone, { x: 139, y: 63, z: 14125 }), true);
  assert.equal(inZone(zone, { x: 88, y: 75, z: 14173 }), false);
});
