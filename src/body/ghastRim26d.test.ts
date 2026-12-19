// Round 26d (docs/phases/26d.md; ghastDodge.ts asideRimKnobs, asideRimRead): z26a's death (snap-94a8e02d, 123.1 min, the Nether,
// "doomed to fall by Ghast"). Two ghasts; ghast_away had stood the bot in a notch on a cliff's rim (55.6, 89, -116.6), a drop of 25
// 0.7 to 1.4 east of it. The step aside from the one ghast's fireball (#23889, answered as between programs: 20c5's look round held)
// took the one cell its rules left, a step up along the rim, through the line of the other ghast's fireball (#23888, in sight 29
// off): its direct hit in the air threw the bot over the rim. The place is the fixture 26d-z26a-cliff (the run's Nether region file,
// read after the death); the ground the two bursts took is put back where the run's reading says it stood (BEFORE).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { GhastShot } from "./blastFloor";
import { asideCells, asideRimRead, onItsWay, shotPushesOffEdge, wayPoints, wayToTheLine, type RimRead } from "./ghastDodge";
import { readSite, siteLookup } from "./testing/siteFixture";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const mcData = require("minecraft-data")("1.21.11");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Block = require("prismarine-block")("1.21.11");

type Look = (p: Vec3) => { name: string; boundingBox: string } | null;
const raw = siteLookup(readSite("26d-z26a-cliff"));
const AIR = Block.fromString("minecraft:air", 0);
const NETHERRACK = Block.fromString("minecraft:netherrack", 0);
const SOUL_SOIL = Block.fromString("minecraft:soul_soil", 0);
/**
 * The ground before the bursts: the saved world lacks the wall of the notch's east side where #23889 burst after the bot had left
 * (its fire at (55, 89, -118)), and #23888's burst at the hit left a soul fire at (54, 90, -114) on the soul sand. In the run the
 * notch's push along #23889's way read clear (the step aside was 20c5's "answered as between programs", which only a clear stand
 * gives) and the walk went to (54, 90, -114); in the saved world the push reads deadly through the crater. The valley's other soul
 * fires stay (the biome's own, or older bursts': the drill lays them as they are).
 */
const BEFORE_26D: Record<string, string> = { "55,89,-118": "minecraft:netherrack", "56,89,-118": "minecraft:netherrack", "56,89,-117": "minecraft:soul_soil", "56,89,-116": "minecraft:soul_soil", "54,90,-114": "minecraft:air" };
const BEFORE: Record<string, unknown> = Object.fromEntries(Object.entries(BEFORE_26D).map(([k, v]) => [k, v === "minecraft:air" ? AIR : v.endsWith("netherrack") ? NETHERRACK : SOUL_SOIL]));
const saved: Look = (p) => raw(p.floored());
const before: Look = (p) => {
  const c = p.floored();
  return (BEFORE[`${c.x},${c.y},${c.z}`] as ReturnType<Look>) ?? saved(c);
};
const botAt = (lookup: Look, at: Vec3, health = 19.9): Bot => ({ entity: { id: 1, position: at, onGround: true, velocity: new Vec3(0, 0, 0) }, entities: {}, health, registry: mcData, blockAt: (p: Vec3) => lookup(p) }) as unknown as Bot;
const shot = (from: Vec3, to: Vec3): GhastShot => ({ key: "f1", ghast: null, fireball: { id: 2 }, from, dir: to.minus(from).normalize(), eta: 1.3, why: "" }) as unknown as GhastShot;

/** The notch where ghast_away's walk ended (the trace: "walked 19.4 to (55.6, 89, -116.6)"). */
const NOTCH = new Vec3(55.6, 89, -116.6);
/**
 * #23889 (ghast #23221's, heard 24 off, seen 21 off at the step aside's start; "its line 0.7 from the bot"): its line 0.7 north-west
 * of the bot's middle, across its way (the side the run's walk says: the other side leaves the step aside two cells, not one).
 */
const F_AIM_26D = { x: -0.41, y: 0, z: -0.57 };
const F = shot(new Vec3(39.9, 97.8, -105.4), NOTCH.offset(F_AIM_26D.x, 0.9, F_AIM_26D.z));
/** #23888 (ghast #23577's, 50 off to the west), in sight 28.9 off at the step aside's start, on its way to where it hit the bot. */
const G = shot(new Vec3(29, 97.5, -109.3), new Vec3(55.2, 91.2, -115.1));
const ALL = { cells: true, way: true, others: true };
const NONE = { cells: false, way: false, others: false };
const readAt = (edge: boolean, others: GhastShot[] = [G]): RimRead => ({ start: NOTCH, health: 19.9, edge, shot: F, others });

test("26d: z26a's notch as the run read it: the stand's push along #23889's way clear (so 20c5's held look round answered it as between programs); in the saved world deadly through the burst's crater", () => {
  assert.equal(shotPushesOffEdge(botAt(before, NOTCH), F), null);
  assert.match(shotPushesOffEdge(botAt(saved, NOTCH), F) ?? "", /deadly edge/);
  // #23888's line passes 1.7 from the middle of the bot standing in the notch: a body 0.6 wide and a ball 1 wide miss there.
  const g = G as unknown as { from: Vec3; dir: Vec3 };
  const d = g.dir.scaled(NOTCH.offset(0, 0.9, 0).minus(g.from).dot(g.dir));
  assert.ok(g.from.plus(d).distanceTo(NOTCH.offset(0, 0.9, 0)) > 1.5);
});

test("26d: the line's step aside at the notch takes the one cell its rules leave, a step up along the rim, on #23888's way, its push deadly", () => {
  const cells = asideCells(botAt(before, NOTCH), F);
  assert.deepEqual(cells.map((c) => c.toString()), ["(54, 90, -114)"]);
  assert.ok(onItsWay(G, cells[0]), "on #23888's way");
  // The walk there goes up through #23888's line (the run's hit at (55.2, 90.3, -115.1), in the jump up the step).
  assert.ok(wayToTheLine(G, NOTCH, cells[0]));
  // The line's knobs off: the cells as before 26d.
  assert.deepEqual(asideRimRead(before as never, cells, readAt(false), NONE).cells, cells);
});

test("26d: the fix leaves no cell at the notch (the answer where it stands: 16q's hit back), each of its three reads alone too", () => {
  const cells = asideCells(botAt(before, NOTCH), F);
  const fix = asideRimRead(before as never, cells, readAt(false), ALL);
  assert.deepEqual(fix.cells, []);
  assert.match(fix.dropped.join("; "), /another fireball's way/);
  // The other fireball's line alone.
  assert.deepEqual(asideRimRead(before as never, cells, readAt(false), { ...NONE, others: true }).cells, []);
  // The cell's push alone, with #23889's way only (#23888 not seen): the cell's own push along it carries the bot over the rim.
  const cellOnly = asideRimRead(before as never, cells, readAt(false, []), { ...NONE, cells: true });
  assert.deepEqual(cellOnly.cells, []);
  assert.match(cellOnly.dropped.join(), /push carries the bot over a deadly edge/);
  // The walk's push alone (the keys while it walks: the points by the rim on the way up the step).
  assert.deepEqual(asideRimRead(before as never, cells, readAt(false, []), { ...NONE, way: true }).cells, []);
  const way = wayPoints(before as never, NOTCH, cells[0]);
  assert.ok(way.length >= 3, `the walk's points: ${way.map(String).join(" ")}`);
});

test("26d: with the stand's own push deadly (10v's edge) a cell whose push is deadly is still taken, last; one on another fireball's way never", () => {
  // The notch with #23889's crater open (the saved world but for the soul fire at the cell): its push along #23889's way deadly.
  const crater: Look = (p) => (p.floored().equals(new Vec3(54, 90, -114)) ? AIR : saved(p));
  assert.match(shotPushesOffEdge(botAt(crater, NOTCH), F) ?? "", /deadly edge/);
  const cells = asideCells(botAt(crater, NOTCH), F);
  assert.deepEqual(cells.map(String), ["(54, 90, -114)"]);
  const alone = asideRimRead(crater as never, cells, { ...readAt(true, []) }, ALL);
  assert.deepEqual(alone.cells.map(String), cells.map(String));
  assert.match(alone.dropped.join(), /taken last/);
  assert.deepEqual(asideRimRead(crater as never, cells, readAt(true), ALL).cells, []);
});

/** Level open ground: netherrack to y 63, air over it, 40 round the origin. */
const flat: Look = (p) => {
  const c = p.floored();
  if (Math.abs(c.x) > 40 || Math.abs(c.z) > 40 || c.y < 40 || c.y > 100) return null;
  return c.y <= 63 ? NETHERRACK : AIR;
};

test("26d: on level open ground the fix keeps the line's cells (no edge anywhere), and a fireball far off changes nothing", () => {
  const at = new Vec3(0.5, 64, 0.5);
  const s = shot(new Vec3(-20, 72, 0.5), at.offset(0, 0.9, 0));
  const cells = asideCells(botAt(flat, at, 20), s);
  assert.ok(cells.length > 0);
  const far = shot(new Vec3(-20, 72, 30), new Vec3(10, 66, 30));
  const read = asideRimRead(flat as never, cells, { start: at, health: 20, edge: false, shot: s, others: [far] }, ALL);
  assert.deepEqual(read.cells.map(String), cells.map(String));
  assert.deepEqual(read.dropped, []);
});

test("26d: a walk away from another fireball's line the bot stands near is no walk into it; one across it is", () => {
  const at = new Vec3(0.5, 64, 0.5);
  // A line 1.5 north of the bot (z -1), west to east, at the body's middle height.
  const line = shot(new Vec3(-20, 64.9, -1), new Vec3(20, 64.9, -1));
  assert.equal(wayToTheLine(line, at, new Vec3(0, 64, 3)), false, "south, away from it");
  assert.equal(wayToTheLine(line, at, new Vec3(0, 64, -4)), true, "north, across it");
  // Behind the ball (its line past it, where it has flown) is no way of its.
  const gone = shot(new Vec3(20, 64.9, -1), new Vec3(30, 64.9, -1));
  assert.equal(wayToTheLine(gone, at, new Vec3(0, 64, -4)), false);
});
