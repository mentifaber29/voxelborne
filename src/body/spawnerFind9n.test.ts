// Round 9n (docs/phases/9n.md), in memory: z9d-s5's fortress (the fixture 9n-z9d-fortress, server 5's region files after
// the run), whose throne spawner (-1448, 63, -1155) stood in the lava a basalt delta's pool let fall round it, out of
// the eyes' sight from every cell within 20 and made out with the crosshair through the lava (F3's targeted block)
// from some; the blazes born near the bot, noted across the calls and cuts, a lead given up looked at again when they
// come again, and the blazes' ground before the chests' the pie chart draws as well, walked to and faced; the stands
// looking into a lead's column (from under the throne, to one the crosshair reaches the spawner from); a lead looked at
// accounting for what was drawn its way; the readings kept in every place they were read; where the search looked.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { compassDirection } from "./hearing";
import { VANILLA, setPerception } from "./perception";
import { blockInSight, eyePosition } from "./sight";
import {
  addReading,
  BIRTH_NEAR_BOT,
  birthToWalk,
  blazesFirst,
  explained,
  floorFacingBirths,
  keepLead,
  leadKey,
  noteBirths,
  PIE_RANGE,
  reviveLeads,
  searchedSummary,
  spawnerGround,
  spawnerInSight,
  standLookingIn,
  STANDS_AT_LEAD,
  TARGET_RANGE,
  type BlazeBirth,
  type PieReading
} from "./spawnerSearch";
import { readSite } from "./testing/siteFixture";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { siteBot, siteWorld } from "./testing/siteWorld";

const THRONE = { x: -1448, y: 63, z: -1155 };
const EAST = { x: -1388, y: 69, z: -1208 };

const fixture = readSite("9n-z9d-fortress");
const world = siteWorld(fixture, () => "minecraft:netherrack");

/** A bot of the vanilla profile in the fortress, the feet at the cell `p` (its middle), the client's spawners where the fixture has them. */
function botAt(p: Vec3Like): Bot {
  const bot = siteBot(world, new Vec3(p.x + 0.5, p.y, p.z + 0.5)) as unknown as Record<string, unknown>;
  (bot.game as Record<string, unknown>).dimension = "minecraft:the_nether";
  bot.findBlocks = (o: { maxDistance: number }) => [THRONE, EAST].map((s) => new Vec3(s.x, s.y, s.z)).filter((s) => s.distanceTo((bot.entity as { position: Vec3 }).position) <= o.maxDistance);
  setPerception(bot as unknown as Bot, VANILLA);
  return bot as unknown as Bot;
}

test("the throne spawner in the fixture (9n): in lava, out of the eyes' sight from z9d-s5's stops by it, made out through the lava from one", () => {
  const cell = (b: Bot): Vec3 => b.entity.position;
  // The run's stops of 106.1 to 108.2 min by the throne (the search's trail; the cell under the feet's middle).
  const stops: Array<[number, number, number]> = [
    [-1450, 67, -1151], [-1448, 67, -1162], [-1445, 68, -1160], [-1444, 67, -1149], [-1446, 60, -1155], [-1446, 60, -1157], [-1448, 52, -1151], [-1456, 49, -1154],
    [-1448, 57, -1151], [-1450, 48, -1154], [-1444, 56, -1157], [-1442, 50, -1161], [-1438, 47, -1158], [-1443, 57, -1157], [-1443, 51, -1159], [-1443, 55, -1159], [-1444, 47, -1159]
  ];
  for (const [x, y, z] of stops) {
    const bot = botAt({ x, y, z });
    assert.equal(blockInSight(bot, THRONE, eyePosition(bot), 64), false, `in sight from ${cell(bot)}`);
  }
  // Where the blaze cut the run's search at 106.5 min (-1445.4, 63, -1159.7): made out through the lava, not seen.
  const cut = botAt({ x: -1446, y: 63, z: -1160 });
  assert.equal(blockInSight(cut, THRONE, eyePosition(cut), 64), false);
  assert.equal(blockInSight(cut, THRONE, eyePosition(cut), TARGET_RANGE, true), true);
  const found = spawnerInSight(cut);
  assert.deepEqual(found && { ...found.position, throughLava: found.throughLava }, { ...THRONE, throughLava: true });
  // The delta's top over the throne: made out through the pool (6 off), as from the bridge north of it (14 off).
  for (const p of [{ x: -1444, y: 67, z: -1153 }, { x: -1448, y: 60, z: -1169 }]) {
    const bot = botAt(p);
    assert.equal(spawnerInSight(bot)?.throughLava, true, `from ${p.x},${p.y},${p.z}`);
  }
});

test("the crosshair's reach (9n): beyond TARGET_RANGE the lava hides the spawner; the east throne's spawner in the open is seen as before", () => {
  // The bridge north of the throne, 22 off: the line through the lava runs, but further than F3's 20.
  const far = botAt({ x: -1448, y: 60, z: -1177 });
  assert.equal(blockInSight(far, THRONE, eyePosition(far), 64, true), true);
  assert.equal(spawnerInSight(far), null);
  // West of the east throne on its own level: in sight, not "through lava".
  const east = botAt({ x: -1398, y: 66, z: -1208 });
  const seen = spawnerInSight(east);
  assert.deepEqual(seen && { ...seen.position, throughLava: seen.throughLava }, { ...EAST, throughLava: undefined });
});

/** The pie chart as the game would draw it at `at` for these block entities (within 64, in 3-D). */
function pieAt(at: Vec3Like, entities: readonly Vec3Like[]): PieReading {
  const sectors: Record<string, number> = { north: 0, "north-east": 0, east: 0, "south-east": 0, south: 0, "south-west": 0, west: 0, "north-west": 0 };
  for (const e of entities) {
    const c = { x: e.x + 0.5, y: e.y + 0.5, z: e.z + 0.5 };
    if (Math.hypot(c.x - at.x, c.y - at.y, c.z - at.z) > PIE_RANGE) continue;
    const d = compassDirection(at, c);
    if (d !== "here") sectors[d] += 1;
  }
  return { at, sectors };
}

test("noteBirths (9n): a blaze first seen near the bot is born there, once; one first seen far off is none, near or far later", () => {
  const m = { births: [] as BlazeBirth[] };
  const known = new Set<number>();
  noteBirths(m, { x: 0, y: 64, z: 0 }, [{ id: 1, position: { x: 5, y: 66, z: 3 } }, { id: 2, position: { x: BIRTH_NEAR_BOT + 10, y: 64, z: 0 } }], 1000, known);
  assert.deepEqual(m.births.map((b) => b.id), [1]);
  // Seen again (moved), and the far one come near: nothing new.
  noteBirths(m, { x: 0, y: 64, z: 0 }, [{ id: 1, position: { x: 9, y: 66, z: 9 } }, { id: 2, position: { x: 3, y: 64, z: 0 } }], 2000, known);
  assert.deepEqual(m.births.map((b) => [b.id, b.x, b.t]), [[1, 5, 1000]]);
});

test("blazesFirst and keepLead (9n): blazes born by a bin make it the lead before the chests' ground the readings leave", () => {
  const spawner = { x: 30, y: 60, z: 0 };
  const chests = [{ x: -30, y: 58, z: 5 }, { x: -32, y: 58, z: -6 }, { x: -25, y: 58, z: 20 }];
  const readings = [{ x: 0, y: 60, z: 0 }, { x: -10, y: 60, z: 5 }].map((at) => pieAt(at, [spawner, ...chests]));
  const here = { x: -10, y: 60, z: 5 };
  const plain = spawnerGround(readings, { seen: [], heard: [], walked: [] });
  const without = keepLead(plain, here, null);
  assert.ok(without && without.x < 0, `the chests' ground nearer and as good: ${JSON.stringify(without)}`);
  // Two blazes born by the spawner (first seen within 24 of the bot when it stood there).
  const births = [{ x: 28, y: 62, z: 2 }, { x: 32, y: 61, z: -3 }];
  const ground = spawnerGround(readings, { seen: [], heard: [], walked: [], births });
  assert.ok(blazesFirst(ground).every((g) => (g.blazes ?? 0) >= 2));
  const lead = keepLead(ground, here, without);
  assert.ok(lead && Math.hypot(lead.x - 30.5, lead.z - 0.5) <= 8 && lead.blazes >= 2, JSON.stringify(lead));
  // One blaze alone (a pack's, the fortress's own spawning): weight, not the blazes' ground.
  const one = spawnerGround(readings, { seen: [], heard: [], walked: [], births: births.slice(0, 1) });
  assert.equal(blazesFirst(one), one);
});

test("reviveLeads (9n): a lead given up comes back when two blazes are born by it after the give-up, its tries at it forgotten", () => {
  const m = {
    givenUp: [{ x: 0, y: 60, z: 0, t: 1000 }, { x: 60, y: 60, z: 0, t: 1000 }],
    births: [{ id: 1, x: 2, y: 61, z: 3, t: 500 }] as BlazeBirth[],
    atLead: new Map<string, unknown>([["0,0", { around: 2, levels: [-6, -10, 6] }], ["15,0", { around: 2, levels: [] }]])
  };
  assert.deepEqual(reviveLeads(m), [], "a blaze born before the give-up revives nothing");
  m.births.push({ id: 2, x: -3, y: 62, z: 6, t: 2000 });
  assert.deepEqual(reviveLeads(m), [], "one born after it alone (the fortress's own spawning may put one there) neither");
  m.births.push({ id: 3, x: 4, y: 61, z: -2, t: 2500 });
  assert.deepEqual(reviveLeads(m).map((g) => g.x), [0]);
  assert.deepEqual(m.givenUp.map((g) => g.x), [60]);
  assert.deepEqual([...m.atLead.keys()], ["15,0"]);
});

test("addReading (9n): past 80 the older of the two kept nearest goes, a reading in every place it was read stays", () => {
  const m = { readings: [] as PieReading[] };
  const sectors = { north: 1 };
  // The throne's readings first, then 100 along a way of corridors 60 to 120 west.
  for (let i = 0; i < 10; i++) addReading(m, { at: { x: i * 4, y: 60, z: 0 }, sectors });
  for (let i = 0; i < 100; i++) addReading(m, { at: { x: -60 - i * 0.6, y: 60, z: (i % 2) * 4 }, sectors });
  assert.equal(m.readings.length, 80);
  assert.equal(m.readings.filter((r) => r.at.x >= 0).length, 10, "the throne's readings kept");
});

test("searchedSummary (9n): the ground walked, the leads given up, the blazes met, in a line", () => {
  const line = searchedSummary({
    walked: [{ x: -1450, y: 60, z: -1160 }, { x: -1500, y: 56, z: -1217 }],
    givenUp: [{ x: -1446, y: 60, z: -1158, t: 1 }],
    births: [{ id: 1, x: -1447, y: 64, z: -1157, t: 1 }, { id: 2, x: -1449, y: 63, z: -1154, t: 2 }, { id: 3, x: -1510, y: 60, z: -1220, t: 3 }],
    readings: [],
    revived: 1
  });
  assert.match(line, /2 stops over x -1500\.\.-1450, z -1217\.\.-1160/);
  assert.match(line, /leads given up .*-1446,-1158/);
  assert.match(line, /blazes met near the bot: 2 by -1447,-1157; 1 by -1510,-1220 \(1 leads looked at again/);
});

test("floorFacingBirths (9n): at the blazes' lead, a floor whose crosshair line runs to where they were born, through lava, not through a wall", () => {
  // A stone floor (the feet at 64); a stone wall at x 5 and a lava wall at x -5 (z -3..3), both 64 to 70; the blazes
  // born at x 0, z 0. Floors: A behind the stone (x 10), B behind the lava (x -10), C in the open (z 10).
  const box = { name: "9n-facing", dim: "the_nether", from: "built", kept: { x0: -16, x1: 16, y0: 60, y1: 72, z0: -16, z1: 16 }, palette: [], rows: [] } as SiteFixture;
  const w = siteWorld(box, (x, y, z) => (y <= 63 ? "minecraft:stone" : y <= 70 && Math.abs(z) <= 3 && x === 5 ? "minecraft:stone" : y <= 70 && Math.abs(z) <= 3 && x === -5 ? "minecraft:lava[level=0]" : "minecraft:air"));
  const bot = siteBot(w, new Vec3(-7.5, 64, 0.5));
  const A = { x: 10, y: 64, z: 0, fortress: false };
  const B = { x: -10, y: 64, z: 0, fortress: false };
  const C = { x: 0, y: 64, z: 10, fortress: false };
  const births = [{ x: 0.5, y: 64, z: 0.5 }, { x: 1.5, y: 65, z: -0.5 }];
  const here = bot.entity.position;
  assert.deepEqual(floorFacingBirths(bot, [A, B, C], here, births, { walked: [], failed: [] }), { floor: B, facing: 2 });
  assert.deepEqual(floorFacingBirths(bot, [A, B, C], here, births, { walked: [{ x: -9.5, y: 64, z: 0.5 }], failed: [] }), { floor: C, facing: 2 });
  assert.equal(floorFacingBirths(bot, [A, B, C], here, births, { walked: [{ x: -9.5, y: 64, z: 0.5 }, { x: 0.5, y: 64, z: 10.5 }], failed: [] }), null);
  // Beyond the crosshair's 20: none.
  assert.equal(floorFacingBirths(bot, [{ x: -15, y: 64, z: 14, fortress: false }], here, [{ x: 10.5, y: 64, z: -12.5 }], { walked: [], failed: [] }), null);
});

test("spawnerGround (9n): a lead looked at and given up accounts for one of what the readings drew its way; one given up for a failed way does not", () => {
  const chest = { x: 30, y: 60, z: 2 };
  const spawner = { x: -30, y: 60, z: -2 };
  const readings = [{ x: 0, y: 64, z: 0 }, { x: 6, y: 64, z: 8 }].map((at) => pieAt(at, [chest, spawner]));
  const none = { seen: [], heard: [], walked: [] };
  // The chest's lead looked at (round it, its levels) and given up: no ground east is left, not only within 8 of it.
  const after = spawnerGround(readings, { ...none, givenUp: [{ x: 30.5, y: 64, z: 2.5, looked: true }] });
  assert.ok(!after.some((b) => b.x > 8), JSON.stringify(after.filter((b) => b.x > 8).slice(0, 3)));
  assert.ok(after.some((b) => Math.hypot(b.x - -29.5, b.z - -1.5) <= 4), "the spawner's ground stays");
  // Given up because the way there failed: only its 8 go.
  const failed = spawnerGround(readings, { ...none, givenUp: [{ x: 30.5, y: 64, z: 2.5 }] });
  assert.ok(failed.some((b) => b.x > 8 && Math.hypot(b.x - 30.5, b.z - 2.5) > 8));
  // Taken off its sector once per lead, never below none.
  assert.deepEqual(explained({ at: { x: 0, y: 64, z: 0 }, sectors: { east: 1, west: 1 } }, [{ x: 30, y: 60, z: 0 }, { x: 40, y: 60, z: 1 }]).sectors, { east: 0, west: 1 });
});

test("birthToWalk (9n): at the blazes' lead, the latest birth not walked to, not where a walk failed, not where the bot stands", () => {
  const births = [{ x: -1444.5, y: 60, z: -1157.2 }, { x: -1455.3, y: 61, z: -1156.1 }, { x: -1444.1, y: 58, z: -1157.5 }];
  const here = { x: -1450.5, y: 55, z: -1150.5 };
  assert.deepEqual(birthToWalk(births, here, { walked: [], failed: [] }), { x: -1445, y: 58, z: -1158, fortress: false });
  // The latest walked to (its stop within 3): the one before it; its walk failed too: the first, as near the latest.
  assert.deepEqual(birthToWalk(births, here, { walked: [{ x: -1444.5, y: 58, z: -1157.5 }], failed: [] }), { x: -1456, y: 61, z: -1157, fortress: false });
  assert.equal(birthToWalk(births, here, { walked: [{ x: -1444.5, y: 58, z: -1157.5 }], failed: [{ x: -1456, y: 61, z: -1157 }] }), null);
  assert.equal(birthToWalk(births.slice(2), { x: -1444, y: 58.5, z: -1157 }, { walked: [], failed: [] }), null);
});

test("standLookingIn (9n): from under z9d-s5's throne, the stands looking into the lead's column come to one the crosshair reaches the spawner from", () => {
  // The leads the run's and the meet reps' trails had by the throne, the fortress's level there as they read it.
  for (const [lead, level] of [[{ x: -1450, z: -1154 }, 58], [{ x: -1447.5, z: -1155.5 }, 58], [{ x: -1450, z: -1154 }, 60], [{ x: -1447.5, z: -1155.5 }, 60]] as const) {
    let bot = botAt({ x: -1450, y: 55, z: -1155 });
    const walked: Vec3Like[] = [];
    const picks: string[] = [];
    let made = false;
    for (let k = 0; k < STANDS_AT_LEAD && !made; k++) {
      const r = standLookingIn(bot, lead, level, bot.entity.position, { walked, failed: [] });
      if (!r) break;
      picks.push(`${r.stand.x},${r.stand.y},${r.stand.z} (${r.view})`);
      bot = botAt(r.stand);
      walked.push(bot.entity.position.clone());
      made = spawnerInSight(bot)?.throughLava === true;
    }
    assert.ok(made, `lead ${lead.x},${lead.z} level ${level}: ${picks.join(" | ")}`);
  }
  // Under the platform, where the line's columns dug: nothing made out.
  assert.equal(spawnerInSight(botAt({ x: -1449, y: 57, z: -1155 })), null);
});

test("leadKey (9n): the tries at a lead are kept for its ground, its middle moving a bin or two; another lead 8 off has its own", () => {
  const atLead = new Map<string, unknown>([["-368,-304", {}]]);
  assert.equal(leadKey(atLead, { x: -1470, z: -1214 }), "-368,-304");
  assert.equal(leadKey(atLead, { x: -1466.5, z: -1211 }), "-368,-304");
  assert.equal(leadKey(atLead, { x: -1462, z: -1214 }), "-366,-304");
  assert.equal(leadKey(new Map(), { x: -1470, z: -1214 }), "-368,-304");
});
