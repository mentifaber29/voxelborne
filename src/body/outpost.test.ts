import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { ActionError } from "./errors";
import { chooseHeading, type HeadingView } from "./gatherFood";
import {
  MEETINGS_APART_MS,
  OUTPOST_RADIUS,
  OUTPOST_RADIUS_MAX,
  cellsOutside,
  forgetOutposts,
  headingsIntoZones,
  inOutpostZone,
  inZone,
  judgeLeave,
  leavePoints,
  leaveWanted,
  LEAVE_FROM,
  LEAVE_PAST,
  MEANT_HOLD_MS,
  PATROL_DAY,
  MEANT_HOLD_NEAR,
  meantHolds,
  zoneLeaveKnobs,
  lookForPillagers,
  noteSighting,
  outpostHeadings,
  outpostZones,
  outsideOutposts,
  refuseIntoOutpost,
  withOutpostAllowed,
  zoneAt,
  zoneRefusal,
  zoneText,
  zonesOf,
  type OutpostZone,
  type Sighting
} from "./outpost";

const T0 = 1_795_000_000_000;
const MIN = 60_000;

/** z1t-s2's pillagers, each at its first sighting in the trace (minutes of the run), x and z as seen. */
const Z1T: Sighting[] = [
  { id: 146428, x: 16672.8, y: 66, z: 10050.5, at: T0 + 25.43 * MIN },
  { id: 146724, x: 16666.5, y: 61, z: 10045.3, at: T0 + 26.76 * MIN },
  { id: 149619, x: 16630.2, y: 66, z: 10065.9, at: T0 + 47.07 * MIN },
  { id: 149654, x: 16631.6, y: 66, z: 10063.9, at: T0 + 47.07 * MIN },
  { id: 149816, x: 16611.5, y: 66, z: 10042.9, at: T0 + 47.83 * MIN },
  { id: 149979, x: 16618.3, y: 66, z: 10037.5, at: T0 + 49.37 * MIN },
  { id: 150235, x: 16572, y: 66, z: 10052.4, at: T0 + 50.27 * MIN },
  { id: 150464, x: 16582.7, y: 66, z: 10042.7, at: T0 + 52.35 * MIN },
  { id: 150782, x: 16644.1, y: 66, z: 10024.1, at: T0 + 53.58 * MIN },
  { id: 150904, x: 16642.3, y: 66, z: 10056.5, at: T0 + 53.93 * MIN }
];

const at = (id: number, x: number, z: number, t: number, y = 64): Sighting => ({ id, x, y, z, at: T0 + t });

test("7q: an outpost zone from pillagers met over and over in one area, not from one meeting of two", () => {
  assert.deepEqual(zonesOf([at(1, 0, 0, 0)]), [], "one pillager");
  assert.deepEqual(zonesOf([at(1, 0, 0, 0), at(2, 3, 2, 5000)]), [], "two met together (a patrol's pass)");
  assert.deepEqual(zonesOf([at(1, 0, 0, 0), at(1, 0, 0, MEETINGS_APART_MS * 2)]), [], "the same one again is one pillager");
  // 17a: 7q's own radius (outpostKnobs.wider off; with it OUTPOST_RADIUS_WIDE, outpost17a.test.ts).
  const two = zonesOf([at(1, 0, 0, 0), at(2, 10, 6, MEETINGS_APART_MS)], [], { middle: false, wider: false });
  assert.equal(two.length, 1, "two first seen 30 s apart in one area");
  assert.equal(two[0].pillagers, 2);
  assert.equal(two[0].radius, OUTPOST_RADIUS);
  assert.ok(inZone(two[0], { x: 5, y: 64, z: 3 }));
  assert.equal(zonesOf([at(1, 0, 0, 0), at(2, 3, 0, 0), at(3, 0, 3, 0), at(4, -3, 0, 0)]).length, 1, "four at once");
  assert.deepEqual(zonesOf([at(1, 0, 0, 0), at(2, 200, 0, MEETINGS_APART_MS)]), [], "two in areas far apart");
  // The outpost's own block alone (a target) is enough.
  const sign = zonesOf([], [{ x: 50, y: 70, z: 50, what: "target" }]);
  assert.equal(sign.length, 1);
  assert.deepEqual([sign[0].x, sign[0].z, sign[0].pillagers], [50, 50, 0]);
});

test("7q: z1t-s2's pillagers make one zone round the outpost, known at 26.8 min, the death spot and the night's flights inside it", () => {
  const first = zonesOf(Z1T.slice(0, 2));
  assert.equal(first.length, 1, "the second pillager of 25 to 27 min makes it");
  const all = zonesOf(Z1T);
  assert.equal(all.length, 1, JSON.stringify(all));
  const z = all[0];
  assert.equal(z.pillagers, 10);
  assert.ok(Math.abs(z.x - 16627) <= 2 && Math.abs(z.z - 10048) <= 2, `the middle (${z.x}, ${z.z})`);
  assert.ok(z.radius >= OUTPOST_RADIUS && z.radius <= OUTPOST_RADIUS_MAX, `radius ${z.radius}`);
  assert.equal(z.y, 61, "the floor: the lowest pillager");
  // The death at (16650, 70, 10077), gatherFood's legs at 46.8 to 46.9 ((16648, 10047), (16602, 10045)), the flights' ground.
  for (const p of [{ x: 16650, y: 70, z: 10077 }, { x: 16648, y: 67, z: 10047 }, { x: 16602, y: 66, z: 10045 }, { x: 16577, y: 66, z: 10055 }, { x: 16641, y: 67, z: 10061 }]) assert.ok(inZone(z, p), JSON.stringify(p));
  // Below it at y 43 (the iron armour made there) is no walk into it; a column {x, z} is its surface.
  assert.equal(inZone(z, { x: 16674, y: 43, z: 10059 }), false);
  assert.equal(inZone(z, { x: 16674, z: 10059 }), true);
  // Its smoker at (16562, 65, 10050) and the model's goTo west to (16490, 10050) are outside.
  assert.equal(inZone(z, { x: 16490, y: 64, z: 10050 }), false);
});

const ZONE: OutpostZone = { x: 0, y: 60, z: 0, radius: 48, pillagers: 3, signs: [], since: T0 };

test("7q: the headings a leg must not take: into the zone from outside, anything but out of it from inside", () => {
  // From 70 west of the middle a leg of 56 east comes within the 48.
  const west = headingsIntoZones([ZONE], { x: -70, y: 64, z: 0 }, 56);
  assert.ok(west.has(2), "east blocked");
  assert.ok(!west.has(6), "west free");
  assert.ok(!west.has(0) && !west.has(4), "north and south pass by it");
  // From 120 off nothing is blocked.
  assert.equal(headingsIntoZones([ZONE], { x: -120, y: 64, z: 0 }, 56).size, 0);
  // From inside, 20 west of the middle: only the ways that end out of it, well further off (not north-east, east, south-east).
  const inside = headingsIntoZones([ZONE], { x: -20, y: 64, z: 0 }, 56);
  for (const h of [1, 2, 3]) assert.ok(inside.has(h), `heading ${h} blocked`);
  for (const h of [0, 4, 5, 6, 7]) assert.ok(!inside.has(h), `heading ${h} free`);
  // From 10 west of it: north and south end 57 off (out of it), the rest out the west side.
  const deep = headingsIntoZones([ZONE], { x: -10, y: 64, z: 0 }, 56);
  for (const h of [1, 2, 3]) assert.ok(deep.has(h), `deep: heading ${h} blocked`);
  // With gatherFood's choice: the leg goes out even when the fresh ground lies east (the zone's side).
  const views: HeadingView[] = Array.from({ length: 8 }, (_, i) => ({ ground: i === 2 ? 300 : 100, water: 0, woods: 0, preyFar: i === 2 ? 2 : 0 }));
  assert.equal(chooseHeading({ x: -20, z: 0 }, views, new Set(), null, new Set()), 2, "the line's choice: east, into the outpost");
  const h = chooseHeading({ x: -20, z: 0 }, views, new Set(), null, inside);
  assert.ok(h !== null && [0, 4, 5, 6, 7].includes(h), `out of it: ${h}`);
});

test("7q: a flight's refuges outside the zone; from inside, further out; all of them when none is", () => {
  const cells = [
    { x: -60, y: 64, z: 0, steps: 40 },
    { x: -30, y: 64, z: 0, steps: 10 },
    { x: 10, y: 64, z: 0, steps: 30 }
  ];
  assert.deepEqual(cellsOutside([ZONE], cells, { x: -50, y: 64, z: 0 }).map((c) => c.x), [-60]);
  assert.deepEqual(cellsOutside([ZONE], cells, { x: -20, y: 64, z: 0 }).map((c) => c.x), [-60, -30], "from inside: those further from its middle");
  const none = [{ x: 0, y: 64, z: 0, steps: 3 }];
  assert.deepEqual(cellsOutside([ZONE], none, { x: -50, y: 64, z: 0 }), none, "none outside: the flight as before");
  assert.equal(cellsOutside([], cells, { x: 0, y: 64, z: 0 }), cells);
});

/** A bot as the hooks read it: the overworld, a position, entities. */
function fakeBot(x: number, y: number, z: number): Bot {
  return { entity: { position: new Vec3(x, y, z) }, game: { dimension: "overworld" }, entities: {} } as unknown as Bot;
}

test("7q: the hooks on the bot: refused goTo, prey and headings, the refuges, the walk the model means", async () => {
  const bot = fakeBot(-80, 64, 0);
  assert.equal(outpostZones(bot).length, 0);
  refuseIntoOutpost(bot, { x: 0, z: 0 }, "goTo (0, 0)", false);
  noteSighting(bot, at(1, 0, 0, 0, 60));
  noteSighting(bot, at(2, 6, 4, MEETINGS_APART_MS + 1000, 60));
  assert.equal(outpostZones(bot).length, 1);
  assert.equal(inOutpostZone(bot, { x: 10, y: 64, z: 10 }), true);
  assert.equal(inOutpostZone(bot, { x: -80, y: 64, z: 0 }), false);
  assert.throws(() => refuseIntoOutpost(bot, { x: 5, z: 5 }, "goTo (5, 5)", false), (e: unknown) => e instanceof ActionError && e.code === "unreachable" && /pillager outpost about \(3, 2\)/.test(e.message) && /\{outpost: true\}/.test(e.message));
  refuseIntoOutpost(bot, { x: 5, z: 5 }, "goTo (5, 5)", true);
  refuseIntoOutpost(bot, { x: 5, y: 20, z: 5 }, "goTo (5, 20, 5)", false);
  refuseIntoOutpost(bot, { x: -100, z: 0 }, "goTo (-100, 0)", false);
  assert.ok(outpostHeadings(bot, 56).has(2), "east from 80 west");
  assert.deepEqual(outsideOutposts(bot, [{ x: -40, y: 64, z: 0 }, { x: -90, y: 64, z: 0 }]).map((c) => c.x), [-90]);
  // From inside it the way out goes.
  const inside = fakeBot(10, 64, 0);
  noteSighting(inside, at(1, 0, 0, 0, 60));
  noteSighting(inside, at(2, 6, 4, MEETINGS_APART_MS + 1000, 60));
  refuseIntoOutpost(inside, { x: 5, z: 5 }, "goTo (5, 5)", false);
  // A walk the model means: the rules off while it runs.
  await withOutpostAllowed(bot, async () => {
    assert.equal(outpostZones(bot).length, 0);
    assert.equal(inOutpostZone(bot, { x: 10, y: 64, z: 10 }), false);
  });
  assert.equal(outpostZones(bot).length, 1);
  // Not in the Nether.
  (bot as unknown as { game: { dimension: string } }).game.dimension = "the_nether";
  assert.equal(outpostZones(bot).length, 0);
  forgetOutposts(bot);
  (bot as unknown as { game: { dimension: string } }).game.dimension = "overworld";
  assert.equal(outpostZones(bot).length, 0);
});

test("7q: the pillagers in sight noted at their first sighting, the zone from the second meeting", () => {
  const bot = fakeBot(0, 64, 0);
  const entities = bot.entities as Record<number, unknown>;
  entities[7] = { id: 7, name: "pillager", position: new Vec3(10, 64, 5) };
  entities[8] = { id: 8, name: "zombie", position: new Vec3(3, 64, 0) };
  entities[9] = { id: 9, name: "pillager", position: new Vec3(90, 64, 0) };
  (bot.entity as unknown as { offset?: unknown }).offset = undefined;
  assert.equal(lookForPillagers(bot, T0), true);
  assert.equal(lookForPillagers(bot, T0 + 1000), false, "the same one again");
  // Moved on: still its first place.
  (entities[7] as { position: Vec3 }).position = new Vec3(0, 64, 0);
  assert.equal(lookForPillagers(bot, T0 + 2000), false);
  entities[10] = { id: 10, name: "pillager", position: new Vec3(-4, 64, 8) };
  assert.equal(lookForPillagers(bot, T0 + MEETINGS_APART_MS + 5000), true);
  forgetOutposts(bot);
});

test("7q: the words: told once in plain words, the refusal with the way to go in", () => {
  const z = zonesOf(Z1T)[0];
  const text = zoneText(z, T0 + 54 * MIN);
  assert.match(text, /^a pillager outpost about \(1662\d, 1004\d\) \(10 pillagers met here over 2\d min\)/);
  assert.match(text, /spawns pillagers day and night/);
  assert.match(text, /mc\.goTo into it is refused \(pass \{outpost: true\}/);
  assert.match(zoneRefusal(z, "goTo (16635, 10044)"), /^goTo \(16635, 10044\): into the pillager outpost/);
  assert.equal(zoneAt([z], { x: 0, y: 0, z: 0 }), null);
});

test("7q: in the zone with pillagers about: out of it, not after them; one at hand fought; at low health the flight", () => {
  const zone = ZONE;
  const now = T0;
  const near = [{ name: "pillager", distance: 9 }];
  assert.match(judgeLeave({ zone, hostiles: near, low: false, now, quietUntil: 0 }) ?? "", /^in the pillager outpost about \(0, 0\), 1 pillager about \(the nearest 9 off\): out of it, not after them/);
  assert.equal(judgeLeave({ zone: null, hostiles: near, low: false, now, quietUntil: 0 }), null, "outside it");
  assert.equal(judgeLeave({ zone, hostiles: [], low: false, now, quietUntil: 0 }), null, "none about");
  assert.equal(judgeLeave({ zone, hostiles: [{ name: "zombie", distance: 6 }], low: false, now, quietUntil: 0 }), null, "a zombie is no outpost's");
  assert.equal(judgeLeave({ zone, hostiles: [...near, { name: "pillager", distance: 2.5 }], low: false, now, quietUntil: 0 }), null, "one at hand: fought");
  assert.equal(judgeLeave({ zone, hostiles: near, low: true, now, quietUntil: 0 }), null, "low: the flight");
  assert.equal(judgeLeave({ zone, hostiles: near, low: false, now, quietUntil: now + 1 }), null, "after one that did not get out");
  assert.equal(judgeLeave({ zone, hostiles: [{ name: "pillager", distance: LEAVE_FROM + 1 }], low: false, now, quietUntil: 0 }), null);
});

test("7q: the walk out: straight out from the middle first, past the edge, the ways either side next", () => {
  const pts = leavePoints(ZONE, { x: -20, z: 0 });
  assert.deepEqual(pts[0], { x: -(ZONE.radius + LEAVE_PAST), z: 0 });
  assert.equal(pts.length, 5);
  for (const p of pts) assert.ok(Math.abs(Math.hypot(p.x, p.z) - (ZONE.radius + LEAVE_PAST)) <= 1, JSON.stringify(p));
  // From the very middle: away from the pillagers.
  assert.deepEqual(leavePoints(ZONE, { x: 0, z: 0 }, { x: 0, z: 5 })[0], { x: 0, z: ZONE.radius + LEAVE_PAST });
});

// ---- zone1 (docs/phases/zone1.md): out of the zone at once, with no pillager about too ----------------------------------

test("zone1: in the zone with no pillager about: out of it at once (the fix); not on the line, below its floor, by a meant walk's end, in the quiet, a mob at hand, at low health", () => {
  const zone = ZONE;
  const now = T0;
  const base = { zone, hostiles: [] as Array<{ name: string; distance: number }>, low: false, now, quietUntil: 0, alone: true, surface: true, held: false, aloneQuietUntil: 0 };
  assert.match(judgeLeave(base) ?? "", /^in the pillager outpost about \(0, 0\), no pillager about yet: out of it at once, before they come/);
  assert.equal(judgeLeave({ ...base, alone: false }), null, "the line: only with pillagers about");
  assert.equal(judgeLeave({ ...base, surface: false }), null, "deep under its floor");
  assert.equal(judgeLeave({ ...base, held: true }), null, "by the end of a walk the model meant into it");
  assert.equal(judgeLeave({ ...base, aloneQuietUntil: now + 1 }), null, "after one that did not get out");
  assert.equal(judgeLeave({ ...base, hostiles: [{ name: "zombie", distance: 2 }] }), null, "a mob at hand: fought first");
  assert.ok(judgeLeave({ ...base, hostiles: [{ name: "zombie", distance: 8 }] }), "a mob further off: out all the same");
  assert.equal(judgeLeave({ ...base, low: true }), null, "low: the flights and the heal hold");
  // With pillagers about: 7q's words as before, the alone knob not asked.
  assert.match(judgeLeave({ ...base, alone: false, hostiles: [{ name: "pillager", distance: 9 }] }) ?? "", /1 pillager about \(the nearest 9 off\): out of it, not after them/);
});

test("zone1: a meant walk's end holds the leave while the bot stays near it, for MEANT_HOLD_MS", () => {
  const end = { x: 10, y: 64, z: 10, at: T0 };
  assert.equal(meantHolds(end, { x: 10, y: 64, z: 10 }, T0 + 1000), true);
  assert.equal(meantHolds(end, { x: 10 + MEANT_HOLD_NEAR - 0.5, y: 64, z: 10 }, T0 + 1000), true);
  assert.equal(meantHolds(end, { x: 10 + MEANT_HOLD_NEAR + 0.5, y: 64, z: 10 }, T0 + 1000), false, "walked on from it");
  assert.equal(meantHolds(end, { x: 10, y: 64, z: 10 }, T0 + MEANT_HOLD_MS + 1), false, "long after");
  assert.equal(meantHolds(null, { x: 10, y: 64, z: 10 }, T0), false);
});

test("zone1: the walk out with pillagers about goes to the side away from them first, never toward them while another is left", () => {
  // The bot 20 west of the middle, the pillagers to its west: straight out (west) runs toward them.
  const here = { x: -20, z: 0 };
  const away = { x: 10, z: 0 };
  const line = leavePoints(ZONE, here, away);
  assert.deepEqual(line[0], { x: -(ZONE.radius + LEAVE_PAST), z: 0 }, "the line: straight out first");
  const fix = leavePoints(ZONE, here, away, true);
  for (const p of fix) assert.ok((p.x - here.x) * away.x + (p.z - here.z) * away.z >= 0, `toward them: ${JSON.stringify(p)}`);
  assert.ok(fix.length >= 1 && fix.length < line.length);
  // The first is the one whose way runs most nearly away from them.
  const cos = (p: { x: number; z: number }): number => ((p.x - here.x) * away.x + (p.z - here.z) * away.z) / Math.hypot(p.x - here.x, p.z - here.z) / Math.hypot(away.x, away.z);
  assert.ok(fix.every((p) => cos(p) <= cos(fix[0]) + 1e-9));
  // Every way runs toward them: all of them kept, the most nearly away first.
  const cornered = leavePoints({ ...ZONE, radius: 4 }, { x: 0, z: 0 }, { x: 1, z: 0 }, true);
  assert.equal(cornered.length, 5);
  // No pillager known: the line's points.
  assert.deepEqual(leavePoints(ZONE, here, undefined, true), leavePoints(ZONE, here));
});

test("zone1: on the bot: in a known zone with no pillager about the leave is wanted, not with the knob off, not by a meant walk's end", async () => {
  const bot = fakeBot(10, 64, 0);
  forgetOutposts(bot);
  noteSighting(bot, at(1, 0, 0, 0, 64));
  noteSighting(bot, at(2, 6, 4, MEETINGS_APART_MS + 1000, 64));
  const now = T0 + MEETINGS_APART_MS + 2000;
  assert.equal(outpostZones(bot, now).length, 1);
  assert.ok(leaveWanted(bot, [], false, now));
  const knobs = { ...zoneLeaveKnobs };
  zoneLeaveKnobs.outpost = false;
  try {
    assert.equal(leaveWanted(bot, [], false, now), null, "the line");
  } finally {
    Object.assign(zoneLeaveKnobs, knobs);
  }
  // Below the zone's floor by more than BELOW (its pillagers seen on a hill), above ground (a bot whose world is not read: not
  // below ground): in its column all the same; the line has it outside.
  const valley = fakeBot(10, 64 - 30, 0);
  noteSighting(valley, at(1, 0, 0, 0, 64));
  noteSighting(valley, at(2, 6, 4, MEETINGS_APART_MS + 1000, 64));
  assert.ok(leaveWanted(valley, [], false, now));
  assert.ok(leaveWanted(valley, [], false, now, () => false), "above ground, said so");
  // Below ground there (a cave under the hill's zone, reflexes.ts's undergroundAt): not in it, and no walk out.
  assert.equal(leaveWanted(valley, [], false, now, () => true), null, "below ground: under the zone");
  assert.ok(leaveWanted(valley, [], false, now, () => { throw new Error("no world"); }), "a check that throws: above ground");
  zoneLeaveKnobs.outpost = false;
  try {
    assert.equal(leaveWanted(valley, [{ name: "pillager", distance: 10 }], false, now), null, "the line: under the zone");
  } finally {
    Object.assign(zoneLeaveKnobs, knobs);
  }
  // A walk the model meant into it ends where the bot stands: held there, not once it walks on.
  await withOutpostAllowed(bot, async () => undefined);
  assert.equal(leaveWanted(bot, [], false, Date.now()), null);
  (bot.entity.position as Vec3).x = 10 + MEANT_HOLD_NEAR + 2;
  assert.ok(leaveWanted(bot, [], false, Date.now()));
  forgetOutposts(bot);
  forgetOutposts(valley);
});

test("zone1: one pillager first seen before the world's day PATROL_DAY is an outpost's: a zone round it; from day 5 on, or with the knob off, two meetings as before", () => {
  const one = (day?: number): Sighting[] => [{ id: 1, x: 33.5, y: 97, z: 32.5, at: T0, ...(day === undefined ? {} : { day }) }];
  const z = zonesOf(one(0));
  assert.equal(z.length, 1);
  assert.deepEqual({ x: z[0].x, z: z[0].z, radius: z[0].radius, pillagers: z[0].pillagers }, { x: 34, z: 33, radius: 64, pillagers: 1 });
  // clara1 05's place: the bot at (9.4, 73, -1.8) when that pillager came in sight (the drill's line rep 1, 87 s): inside it.
  assert.ok(inZone(z[0], { x: 9.4, z: -1.8 }), "its column");
  assert.equal(inZone(z[0], { x: 9.4, y: 73, z: -1.8 }), false, "24 under the floor of a pillager seen on the hill: the column is read above ground (leaveWanted)");
  assert.equal(zonesOf(one(PATROL_DAY - 1)).length, 1);
  assert.equal(zonesOf(one(PATROL_DAY)).length, 0, "patrols walk from day 5");
  assert.equal(zonesOf(one()).length, 0, "the day not known");
  assert.equal(zonesOf(one(0), [], undefined, false).length, 0, "the knob off: the line");
});
