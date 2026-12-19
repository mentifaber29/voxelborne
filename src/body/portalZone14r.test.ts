// Round 14r: a nether portal in a zone is not blocked (bastion.ts portalZoneKnobs, the owner's word of 2026-11-30;
// docs/phases/14r.md). z14e-s5 (the line d64ef2a1, server 5, 152.5 min): the bot's arrival portal, its cell (1321, 66, 534), in
// the fortress's east-west corridor, inside 14l's zone of that fortress (the run's at the refusal: about (1324, 513), 119 round,
// 1929 blocks seen; what the run's eyes saw, read offline: testing/z14eSeen.ts, about (1323, 508), 111 round, 1478 blocks). The
// model's mc.goTo({ x: 1321, y: 66, z: 534 }, { range: 4 }) from (1329.5, 57, 329.4) was refused as a walk into it; the same
// with {fortress: true} walked, cut three times by reflexes on the way.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import {
  AT_PORTAL,
  atPortal,
  bastionZones,
  depthIn,
  forgetBastions,
  fortressZonesOf,
  inZone,
  noteBrute,
  noteFortressCells,
  portalWalkZones,
  portalZoneKnobs,
  refuseIntoBastion,
  walkInto,
  withPortalZonesOff,
  zoneKindsAt
} from "./bastion";
import { Z14E_SEEN_CELLS } from "./testing/z14eSeen";

/** The portal's cell (mc.enterPortal's arrival at (1321.6, 66, 534.5), warpedForest.ts noteNetherArrival); its opening x 1320..1321, y 66..68. */
const PORTAL = { x: 1321, y: 66, z: 534 };
/** Where the run's goTo to it was refused (turn 166, 159.5 s before the death), out of the zone. */
const REFUSED_AT = { x: 1329.5, y: 57, z: 329.4 };
/** Where the walks with {fortress: true} after it were cut and the next began (turns 168 to 170), and the flight's start (turn 171). */
const CUT_AT = [
  { x: 1344.5, y: 64, z: 383.9 },
  { x: 1324.5, y: 57.3, z: 479.1 },
  { x: 1328.5, y: 60, z: 488.5 },
  { x: 1332.7, y: 66, z: 495.5 }
];
const seen = (): Array<{ cx: number; cz: number; n: number; at: number }> => Z14E_SEEN_CELLS.map((c) => ({ ...c, at: 1000 }));

/** A bot in `dimension` (the Nether) with `rods` blaze rods in the hotbar, at `position`. */
function netherBot(position: { x: number; y: number; z: number }, rods = 8, dimension = "the_nether"): Bot {
  const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
  slots[36] = { name: "blaze_rod", count: rods };
  return { game: { dimension }, entity: { position }, inventory: { slots } } as unknown as Bot;
}

test("14r: at the portal is within AT_PORTAL (4) of its cell: its opening, its frame, the cell before it; not the corridor beyond", () => {
  assert.equal(AT_PORTAL, 4);
  // The run's call, and the same without a height.
  assert.equal(atPortal(PORTAL, { x: 1321, y: 66, z: 534 }), true);
  assert.equal(atPortal(PORTAL, { x: 1321, z: 534 }), true);
  // The opening's other column at its top, the frame's top corner, where the bot stood after the arrival's step out, 4 along.
  assert.equal(atPortal(PORTAL, { x: 1320, y: 68, z: 534 }), true);
  assert.equal(atPortal(PORTAL, { x: 1322, y: 69, z: 534 }), true);
  assert.equal(atPortal(PORTAL, { x: 1321.5, y: 66, z: 533.7 }), true);
  assert.equal(atPortal(PORTAL, { x: 1321, y: 66, z: 530 }), true);
  // Further: 4.1 along the corridor, the main corridor's mouth (12), the crossing north of it where the three met the bot (35).
  assert.equal(atPortal(PORTAL, { x: 1325, y: 66, z: 533 }), false);
  assert.equal(atPortal(PORTAL, { x: 1333, y: 66, z: 532 }), false);
  assert.equal(atPortal(PORTAL, { x: 1333, y: 66, z: 501 }), false);
  // No portal known (a start by teleport, a respawn): none.
  assert.equal(atPortal(null, PORTAL), false);
});

test("14r z14e-s5: the portal lies in what the run saw of the fortress; each of the run's walks to it went into the zone or deeper in", () => {
  const zones = fortressZonesOf(seen(), 2000);
  assert.equal(zones.length, 1);
  const [zone] = zones;
  assert.deepEqual({ x: zone.x, z: zone.z, radius: zone.radius, blocks: zone.blocks }, { x: 1323, z: 508, radius: 111, blocks: 1478 });
  assert.equal(inZone(zone, PORTAL), true);
  // By the fortress's blocks (its corridor's floor and walls): 22 of the margin's 24.
  assert.equal(depthIn(zone, PORTAL), 22);
  assert.deepEqual(zoneKindsAt(zones, [PORTAL]), { bastion: false, fortress: true });
  // The refused walk: from outside, into it.
  assert.equal(inZone(zone, REFUSED_AT), false);
  assert.deepEqual(walkInto(zones, REFUSED_AT, PORTAL), { zone, deeper: false });
  // The walks after it: from outside into it (turn 169's start), then from inside deeper in (the portal by its blocks, 40 or more off).
  assert.deepEqual(walkInto(zones, CUT_AT[0], PORTAL), { zone, deeper: false });
  for (const at of CUT_AT.slice(1)) {
    assert.equal(inZone(zone, at), true, JSON.stringify(at));
    assert.deepEqual(walkInto(zones, at, PORTAL), { zone, deeper: true }, JSON.stringify(at));
  }
});

test("14r z14e-s5, the bot's book: the goTo home refused on the line; at the portal it is meant into the fortress's zone, the zone off while the walk runs; elsewhere in it as before", async () => {
  const position = { ...REFUSED_AT };
  const bot = netherBot(position);
  forgetBastions(bot);
  noteFortressCells(bot, seen());
  // 8 rods and the bot out of the fortress: the zone acts (the run's rods were 47 min old).
  assert.equal(bastionZones(bot).length, 1);
  const what = "goTo (1321, 534)";
  // The line: the run's refusal.
  assert.throws(() => refuseIntoBastion(bot, PORTAL, what, false), /^.*goTo \(1321, 534\): into the nether fortress about \(1323, 508\) \(24 blocks round its 1478 blocks seen\).*\{fortress: true\}/);
  // The fix (api.ts): a walk to the visit's portal is one meant into the zones it lies in.
  const kinds = portalWalkZones(bot, PORTAL, PORTAL);
  assert.deepEqual(kinds, { bastion: false, fortress: true });
  assert.doesNotThrow(() => refuseIntoBastion(bot, PORTAL, what, kinds));
  assert.deepEqual(portalWalkZones(bot, PORTAL, { x: 1321, z: 534 }), { bastion: false, fortress: true });
  assert.deepEqual(portalWalkZones(bot, PORTAL, { x: 1322, y: 69, z: 534 }), { bastion: false, fortress: true });
  // Not at the portal, or no portal known: as before.
  const cases: Array<[{ x: number; y: number; z: number } | null, { x: number; y: number; z: number }]> = [
    [PORTAL, { x: 1333, y: 66, z: 532 }],
    [PORTAL, { x: 1325, y: 66, z: 533 }],
    [null, PORTAL]
  ];
  for (const [portal, target] of cases) {
    const off = portalWalkZones(bot, portal, target);
    assert.deepEqual(off, { bastion: false, fortress: false });
    assert.throws(() => refuseIntoBastion(bot, target, "goTo", off), /into the nether fortress/);
  }
  // The walk runs with the zone off (as {fortress: true}: withFortressAllowed), on again after it, after a failed one too.
  assert.equal(await withPortalZonesOff(bot, PORTAL, async () => bastionZones(bot).length), 0);
  assert.equal(bastionZones(bot).length, 1);
  await assert.rejects(withPortalZonesOff(bot, PORTAL, async () => Promise.reject(new Error("cut"))), /cut/);
  assert.equal(bastionZones(bot).length, 1);
  // From inside (where the walks were cut): deeper in refused on the line, at the portal not.
  for (const at of CUT_AT.slice(1)) {
    Object.assign(position, at);
    assert.throws(() => refuseIntoBastion(bot, PORTAL, what, false), /deeper into the nether fortress/);
    assert.doesNotThrow(() => refuseIntoBastion(bot, PORTAL, what, portalWalkZones(bot, PORTAL, PORTAL)));
  }
  // The knob off: the line.
  portalZoneKnobs.open = false;
  try {
    assert.deepEqual(portalWalkZones(bot, PORTAL, PORTAL), { bastion: false, fortress: false });
    assert.equal(await withPortalZonesOff(bot, PORTAL, async () => bastionZones(bot).length), 1);
  } finally {
    portalZoneKnobs.open = true;
  }
});

test("14r: the zones seen count, acting or not; a bastion's portal turns the bastions' rules off, not the fortress's; nothing outside the Nether", async () => {
  // Six rods: the fortress's zone does not act yet, but a walk to the portal in it is meant into it (it may act on the way).
  const bot = netherBot({ ...REFUSED_AT }, 6);
  forgetBastions(bot);
  noteFortressCells(bot, seen());
  assert.equal(bastionZones(bot).length, 0);
  assert.deepEqual(portalWalkZones(bot, PORTAL, PORTAL), { bastion: false, fortress: true });
  // A portal by a bastion (a brute seen 20 off) and a fortress's zone 400 south: the bastion's rules off for the walk, the fortress's not.
  const by = netherBot({ x: 0, y: 70, z: 200 }, 8);
  forgetBastions(by);
  noteFortressCells(by, [{ cx: 0, cz: 100, n: 4 }]);
  assert.equal(noteBrute(by, { id: 7, x: 20, y: 70, z: 0, at: 1 }), true);
  const portal = { x: 0, y: 64, z: 0 };
  assert.deepEqual(portalWalkZones(by, portal, portal), { bastion: true, fortress: false });
  assert.throws(() => refuseIntoBastion(by, portal, "goTo (0, 0)", false), /into the bastion remnant/);
  assert.doesNotThrow(() => refuseIntoBastion(by, portal, "goTo (0, 0)", portalWalkZones(by, portal, portal)));
  const during = await withPortalZonesOff(by, portal, async () => bastionZones(by).map((z) => z.kind ?? "bastion"));
  assert.deepEqual(during, ["fortress"]);
  assert.deepEqual(bastionZones(by).map((z) => z.kind ?? "bastion").sort(), ["bastion", "fortress"]);
  // The overworld: no zone, nothing meant.
  const over = netherBot({ ...REFUSED_AT }, 8, "overworld");
  assert.deepEqual(portalWalkZones(over, PORTAL, PORTAL), { bastion: false, fortress: false });
});
