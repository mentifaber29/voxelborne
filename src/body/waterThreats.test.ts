// Threats in the water (4o2): when the bot swims away from a drowned with a trident instead of
// fighting it, and where to (open water at the surface, never under a ceiling).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import type { EntityInfo } from "./observe";
import type { Vec3Like } from "../core/worldState";
import { awayDirections, drownedOutOfBounds, drownedRule, furthestFromEdge, inlandCell, landAway, landNear, OUT_OF_THROW, surfaceAway, surfaceY, throwsTridents, waterEdge, waterThreat, type DrownedView } from "./waterThreats";

const block = (name: string): Block => ({ name, boundingBox: name === "water" || name === "air" ? "empty" : "block", getProperties: () => ({}) }) as unknown as Block;

/** The sea: stone to y 40, water 41 to 62, air over it; `roof` puts stone at y 63 over x >= 5; `land` stone up to 64 at x <= -10. */
function sea(options: { roof?: boolean; land?: boolean } = {}): (p: Vec3) => Block {
  return (p: Vec3) => {
    if (options.land && p.x <= -10 && p.y <= 64) return block("stone");
    if (options.roof && p.x >= 5 && p.y === 63) return block("stone");
    if (p.y <= 40) return block("stone");
    return block(p.y <= 62 ? "water" : "air");
  };
}

const drowned = (id: number, at: Vec3, held: string | null): object => ({ id, name: "drowned", position: at, height: 1.95, isValid: true, heldItem: held ? { name: held } : null, equipment: [held ? { name: held } : null] });

function botAt(world: (p: Vec3) => Block, health: number, entities: Record<number, object>, feet = new Vec3(0.5, 61.5, 0.5), items: string[] = []): Bot {
  const inventory = { slots: [] as unknown[], items: () => items.map((name) => ({ name, count: 1 })) };
  return { entity: { position: feet }, health, blockAt: world, entities, inventory } as unknown as Bot;
}

const info = (id: number, distance: number, name = "drowned"): EntityInfo => ({ id, name, kind: "hostile", position: { x: distance, y: 61, z: 0.5 }, distance });

test("6d, the owner's rule: in the water a drowned with a trident 9 off is got away from, armed or not, shield or not, at any health", () => {
  const ents = { 7: drowned(7, new Vec3(9.5, 61, 0.5), "trident") };
  const feet = new Vec3(0.5, 61.5, 0.5);
  for (const [health, items] of [[20, []], [20, ["iron_sword", "shield"]], [20, ["iron_sword"]], [6, ["iron_sword", "shield"]]] as Array<[number, string[]]>) {
    const r = waterThreat(botAt(sea(), health, ents, feet, items), { hostiles: [info(7, 9)], armed: items.length > 0, fleeAt: 8 });
    assert.equal(r?.name, "flee_drowned", `health ${health}, ${items.join(" and ") || "nothing"}`);
    assert.match(r!.why, /drowned with a trident 9 blocks away, in the water/);
  }
  // One with no trident near in the water too (they swim at the bot).
  const plain = { 8: drowned(8, new Vec3(9.5, 61, 0.5), null) };
  assert.equal(waterThreat(botAt(sea(), 20, plain, feet, ["iron_sword", "shield"]), { hostiles: [info(8, 9)], armed: true, fleeAt: 8 })?.name, "flee_drowned");
});

test("land away from a thrower (5s): the shore west of the bot, away from a drowned east of it, 3 in from the shore's first cell; none over open water only", () => {
  // Land (stone up to 62, level with the sea's top water cell) at x <= -10: the feet at 63 there.
  const shore = (p: Vec3): Block => {
    if (p.x <= -10 && p.y <= 62) return block("stone");
    if (p.y <= 40) return block("stone");
    return block(p.y <= 62 ? "water" : "air");
  };
  const bot = botAt(shore, 20, {});
  const land = landAway(bot, { x: 9.5, y: 61, z: 0.5 });
  assert.ok(land, "land found");
  assert.equal(land!.y, 63);
  assert.ok(land!.x <= -10 && land!.x >= -14, `x ${land!.x}`);
  assert.equal(landAway(botAt(sea(), 20, {}), { x: 9.5, y: 61, z: 0.5 }), null);
});

test("not in the water, or a drowned far off: left to the other reflexes; in the water one near or one that hit: away", () => {
  const ents = { 7: drowned(7, new Vec3(9.5, 61, 0.5), "trident"), 8: drowned(8, new Vec3(6.5, 61, 0.5), null) };
  const dry = (p: Vec3): Block => block(p.y <= 61 ? "stone" : "air");
  // On land, a thrower that is not in the water (on the same dry ground): no flight (6i tried one at night:
  // it took the bot out of its cover; the round's server test).
  const onLand = (night: boolean): Bot => Object.assign(botAt(dry, 20, ents, new Vec3(0.5, 62, 0.5)), { time: { isDay: !night }, world: { raycast: () => null } }) as unknown as Bot;
  assert.equal(waterThreat(onLand(true), { hostiles: [info(7, 9)], armed: false, fleeAt: 8 }), null);
  assert.equal(waterThreat(onLand(false), { hostiles: [info(7, 9)], armed: false, fleeAt: 8 }), null);
  // In the water, one 6 off: away; one 20 off with no trident: away when in sight (6i, the owner's word:
  // "as soon as it sees one"), not when a wall is between.
  assert.equal(waterThreat(botAt(sea(), 20, ents), { hostiles: [info(8, 6)], armed: true, fleeAt: 8 })?.name, "flee_drowned");
  const far = { 9: drowned(9, new Vec3(20.5, 61, 0.5), null) };
  const seen = (sees: boolean): Bot => Object.assign(botAt(sea(), 20, far), { world: { raycast: () => (sees ? null : { name: "stone" }) } }) as unknown as Bot;
  assert.match(waterThreat(seen(true), { hostiles: [info(9, 20)], armed: true, fleeAt: 8 })?.why ?? "", /20 blocks away, in sight, in the water/);
  assert.equal(waterThreat(seen(false), { hostiles: [info(9, 20)], armed: true, fleeAt: 8 }), null);
  // Hit by it from 20: away.
  const hit = { id: 9, name: "drowned", t: Date.now() };
  assert.match(waterThreat(seen(false), { hostiles: [info(9, 20)], hitBy: hit, armed: true, fleeAt: 8 })?.why ?? "", /hit by one/);
  assert.equal(throwsTridents(ents[8] as never), false);
  assert.equal(throwsTridents(ents[7] as never), true);
});

test("the drowned rule (pure): in the water, on land by day and by night, in sight or not, hit from afar, one on land at hand", () => {
  const now = 1_000_000;
  const d = (id: number, distance: number, trident: boolean, inWater = true, seesBot = true): DrownedView => ({ id, distance, trident, inWater, seesBot });
  const rule = (botInWater: boolean, night: boolean, drowned: DrownedView[], hitBy: { id: number; name: string; t: number } | null = null) => drownedRule({ botInWater, night, drowned, hitBy, now });
  assert.ok(rule(true, false, [d(1, 11.5, false, true, false)]), "in the water by day, a plain one 11.5 off, out of sight");
  assert.equal(rule(true, false, [d(1, 13, false, true, false)]), null, "13 off with no trident, out of sight");
  assert.ok(rule(true, false, [d(1, 13.5, true, true, false)]), "13.5 off with a trident, out of sight");
  assert.equal(rule(true, true, [d(1, 15, true, true, false)]), null, "15 off, out of sight");
  // 6i, the owner's word: in the water any drowned in sight.
  assert.ok(rule(true, false, [d(1, 22, false)]), "22 off in sight, by day");
  // On land: a thrower in the water in its throw and sight, at night only.
  assert.ok(rule(false, true, [d(1, 9, true)]));
  assert.equal(rule(false, false, [d(1, 9, true)]), null, "by day it goes after a player in the water only");
  assert.equal(rule(false, true, [d(1, 9, true, true, false)]), null, "out of its sight");
  assert.equal(rule(false, true, [d(1, 12, true)]), null, "out of its throw");
  assert.equal(rule(false, true, [d(1, 2, false, false)]), null, "one on land at hand: the defend reflex's");
  // Hit from afar on land (a throw), by day too; at arm's length no flight.
  assert.match(rule(false, false, [d(1, 7, true)], { id: 1, name: "drowned", t: now - 1000 })?.why ?? "", /hit by a drowned's trident from 7 blocks/);
  assert.equal(rule(false, false, [d(1, 2.5, false, false)], { id: 1, name: "drowned", t: now - 1000 }), null);
  assert.equal(rule(false, false, [d(1, 7, true)], { id: 1, name: "drowned", t: now - 5000 }), null, "a hit 5 s ago");
  const many = rule(true, true, [d(1, 5, false), d(2, 6, true), d(3, 9, false)]);
  assert.deepEqual(many?.from, [1, 2, 3]);
  assert.match(many!.why, /3 drowned \(1 with a trident\), nearest 5 blocks away/);
});

test("the nearest land from the water (6d): through or past the drowned when that is the way, else the land away from them", () => {
  // Land at x <= -10 (west, 10 off) and x >= 30 (east, 30 off), the water's top at 62.
  const lake = (p: Vec3): Block => {
    if ((p.x <= -10 || p.x >= 30) && p.y <= 62) return block("stone");
    if (p.y <= 40) return block("stone");
    return block(p.y <= 62 ? "water" : "air");
  };
  const from = { x: 0.5, y: 61.5, z: 0.5 };
  const west = landNear(lake, from, 62, []);
  assert.ok(west && west.at.x < -9 && west.at.y === 63, JSON.stringify(west));
  // Three drowned on the way west: still west (past them, or a little round them: 12.8 against 30).
  const between = [{ x: -4, y: 60, z: 0.5 }, { x: -6, y: 58, z: 1 }, { x: -3, y: 61, z: 0 }];
  const past = landNear(lake, from, 62, between);
  assert.ok(past && past.at.x < -9 && past.distance < 14, JSON.stringify(past));
  // Hemmed in by drowned on every side of the way west but straight through: through them (10 + 9 < 30).
  const ring = [-2, -4, -6, -8].flatMap((x) => [-6, -3, 0, 3, 6].map((z) => ({ x, y: 60, z })));
  const through = landNear(lake, from, 62, ring);
  assert.ok(through && through.at.x < -9 && through.past > 0, JSON.stringify(through));
  // With the east shore 12 off, east instead (12 against 10 + 9).
  const nearEast = (p: Vec3): Block => (p.x >= 12 && p.y <= 62 ? block("stone") : lake(p));
  const east = landNear(nearEast, from, 62, between);
  assert.ok(east && east.at.x >= 12, JSON.stringify(east));
  // Open sea: none; a wall between (stone up to 70 at x -5..-4) is no way.
  assert.equal(landNear(sea(), from, 62, []), null);
  const walled = (p: Vec3): Block => (p.x >= -5 && p.x <= -4 && p.y <= 70 ? block("stone") : lake(p));
  const round = landNear(walled, from, 62, []);
  assert.ok(!round || round.at.x > 0 || Math.abs(round.at.z) > 3, JSON.stringify(round));
});

test("inland from a thrower in the water (6d): out of its throw, or behind cover out of its sight, two from the water's edge", () => {
  // Land (stone to 62) at x <= -1, the sea east of it; a rock 3 high at x -4 from z -3 to 3.
  const shore = (p: Vec3): Block => {
    if (p.x === -4 && p.y >= 63 && p.y <= 65 && Math.abs(p.z) <= 3) return block("stone");
    if (p.x <= -1 && p.y <= 62) return block("stone");
    if (p.y <= 40) return block("stone");
    return block(p.y <= 62 ? "water" : "air");
  };
  const lineOfSight = (from: Vec3Like, to: Vec3Like): boolean => {
    for (let k = 1; k < 100; k++) {
      const q = new Vec3(from.x + ((to.x - from.x) * k) / 100, from.y + ((to.y - from.y) * k) / 100, from.z + ((to.z - from.z) * k) / 100).floored();
      if (shore(q).boundingBox === "block") return false;
    }
    return true;
  };
  const eye = { x: 6.5, y: 62.6, z: 0.5 };
  const cell = inlandCell(shore, { x: -2.5, y: 63, z: 0.5 }, [{ eye }], lineOfSight);
  assert.ok(cell, "a cell found");
  const off = Math.hypot(cell!.x - eye.x, cell!.z - eye.z);
  assert.ok(off >= OUT_OF_THROW || !lineOfSight(eye, { ...cell!, y: cell!.y + 1.62 }), JSON.stringify(cell));
  assert.ok(cell!.x <= -3, "two from the water's edge");
  // Behind the rock: nearer than 13 off in the open.
  assert.ok(cell!.x === -4.5 || off < OUT_OF_THROW + 1, JSON.stringify(cell));
});

test("the defend reflex does not go after a drowned into the water nor fight one while in it (6d)", () => {
  const ent = drowned(7, new Vec3(5.5, 61, 0.5), null) as never;
  assert.equal(drownedOutOfBounds(botAt(sea(), 20, {}), ent), true, "the bot in the water");
  const shore = (p: Vec3): Block => (p.x <= 0 && p.y <= 62 ? block("stone") : sea()(p));
  const onLand = botAt(shore, 20, {}, new Vec3(-2.5, 63, 0.5));
  assert.equal(drownedOutOfBounds(onLand, ent), true, "the drowned in the water, the bot on land");
  const walkedUp = drowned(8, new Vec3(-1.5, 63, 0.5), null) as never;
  assert.equal(drownedOutOfBounds(onLand, walkedUp), false, "one that walked up onto land");
  assert.equal(drownedOutOfBounds(onLand, { name: "zombie", position: new Vec3(5.5, 61, 0.5) } as never), false);
});

test("away at the surface: a point 14 out over open water; none under a roof or into land", () => {
  const bot = botAt(sea({ roof: true, land: true }), 20, {});
  // East: the roof from x 5 on.
  assert.equal(surfaceAway(bot, 1, 0, 14), null);
  // West: land from x -10.
  assert.equal(surfaceAway(bot, -1, 0, 14), null);
  // South: open water.
  assert.deepEqual(surfaceAway(bot, 0, 1, 14), { x: 0.5, y: 62, z: 14.5 });
  // Directions away from a thrower to the north (z -9): south first, never north.
  const dirs = awayDirections({ x: 0.5, y: 61, z: 0.5 }, { x: 0.5, y: 61, z: -8.5 });
  assert.ok(Math.abs(dirs[0][1] - 1) < 1e-9 && Math.abs(dirs[0][0]) < 1e-9, JSON.stringify(dirs[0]));
  assert.ok(dirs.every(([, dz]) => dz > 0));
});

test("the surface of the bot's column: floating with the eyes a cell over the water, under water, or under a roof", () => {
  const world = sea({ roof: true });
  const at = (feet: number, x = 0.5): Bot => botAt(world, 20, {}, new Vec3(x, feet, 0.5));
  // Floating at the surface: the feet in the top water cell (62), the eyes at 64.
  assert.equal(surfaceY(at(62.4), 0.5, 0.5, 62.4), 62);
  // Deep: 20 down.
  assert.equal(surfaceY(at(42), 0.5, 0.5, 42), 62);
  // Just over the water in a jump.
  assert.equal(surfaceY(at(63.1), 0.5, 0.5, 63.1), 62);
  // Under the roof (stone at 63 over x >= 5): none.
  assert.equal(surfaceY(at(60, 6.5), 6.5, 0.5, 60), null);
  // And the way away from a bot floating at the surface: found.
  assert.deepEqual(surfaceAway(at(62.4), 0, 1, 14), { x: 0.5, y: 62, z: 14.5 });
});

test("a guardian in the water: swum away from armed or not, within its 16 in sight or when it hit the bot; not out of sight", () => {
  const guardianAt = (x: number) => ({ 9: { id: 9, name: "guardian", position: new Vec3(x, 58, 0.5), height: 0.85, isValid: true } });
  const g = (d: number): EntityInfo => ({ id: 9, name: "guardian", kind: "hostile", position: { x: d, y: 58, z: 0.5 }, distance: d });
  const seeing = (world: (p: Vec3) => Block, ents: Record<number, object>): Bot => Object.assign(botAt(world, 20, ents), { world: { raycast: (from: Vec3, dir: Vec3, d: number) => {
    for (let t = 0; t <= d; t += 0.25) if (world(from.plus(dir.scaled(t)).floored()).boundingBox === "block") return {};
    return null;
  } } });
  assert.equal(waterThreat(seeing(sea(), guardianAt(14.5)), { hostiles: [g(14)], armed: true, fleeAt: 8 })?.name, "swim_away", "14 off in sight");
  assert.equal(waterThreat(seeing(sea(), guardianAt(19.5)), { hostiles: [g(19)], armed: true, fleeAt: 8 }), null, "beyond its 16");
  // Behind a wall of stone at x 5 to 7 from y 41 to 70: out of its sight.
  const walled = (p: Vec3): Block => (p.x >= 5 && p.x <= 7 && p.y > 40 && p.y <= 70 ? block("stone") : sea()(p));
  assert.equal(waterThreat(seeing(walled, guardianAt(10.5)), { hostiles: [g(10)], armed: true, fleeAt: 8 }), null, "out of its sight");
  assert.equal(waterThreat(seeing(walled, guardianAt(10.5)), { hostiles: [g(10)], hitBy: { id: 9, name: "guardian", t: Date.now() }, armed: true, fleeAt: 8 })?.name, "swim_away", "it hit the bot");
});

test("inland from the water's edge (6d): out of the sight of every point of the edge within 13 (behind cover), else the furthest from it", () => {
  // Land (stone to 62) at x <= -1, the sea east of it (top 62); a rock 3 high at x -4 from z -3 to 3.
  const shore = (p: Vec3): Block => {
    if (p.x === -4 && p.y >= 63 && p.y <= 65 && Math.abs(p.z) <= 3) return block("stone");
    if (p.x <= -1 && p.y <= 62) return block("stone");
    if (p.y <= 40) return block("stone");
    return block(p.y <= 62 ? "water" : "air");
  };
  const seesIn = (world: (p: Vec3) => Block) => (from: Vec3Like, to: Vec3Like): boolean => {
    for (let k = 1; k < 100; k++) {
      const q = new Vec3(from.x + ((to.x - from.x) * k) / 100, from.y + ((to.y - from.y) * k) / 100, from.z + ((to.z - from.z) * k) / 100).floored();
      if (world(q).boundingBox === "block") return false;
    }
    return true;
  };
  const sees = seesIn(shore);
  const edge = waterEdge(shore, { x: -2.5, y: 63, z: 0.5 });
  assert.ok(edge.length > 10 && edge.every((e) => e.x === 0.5 && e.y === 63.2), JSON.stringify(edge.slice(0, 3)));
  const cell = inlandCell(shore, { x: -2.5, y: 63, z: 0.5 }, [], sees, 16, edge);
  assert.ok(cell && cell.x <= -4.5 && Math.abs(cell.z - 0.5) <= 2, `behind the rock: ${JSON.stringify(cell)}`);
  // No rock: out of the edge's sight nowhere within 16 but 13 off it.
  const open = (p: Vec3): Block => (p.x === -4 && p.y >= 63 ? block("air") : shore(p));
  const openCell = inlandCell(open, { x: -2.5, y: 63, z: 0.5 }, [], seesIn(open), 16, waterEdge(open, { x: -2.5, y: 63, z: 0.5 }));
  assert.ok(openCell && openCell.x <= -12.5, JSON.stringify(openCell));
  const far = furthestFromEdge(open, { x: -2.5, y: 63, z: 0.5 }, waterEdge(open, { x: -2.5, y: 63, z: 0.5 }), 8);
  assert.ok(far && far.cell.x === -10.5 && far.off >= 10, JSON.stringify(far));
});
