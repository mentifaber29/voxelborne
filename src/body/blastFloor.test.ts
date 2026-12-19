// Round 7n: a ghast's burst through the floor (blastFloor.ts): which floors give way, the shot on its way, the stands
// that hold; and the reflexes' movements under a fight's edge rules (fightEdge.ts edgeStrict).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { BLAST_PROOF, OFF_LINE, blastThreat, describeFloor, floorGivesWay, ghastCharging, ghastShots, noteAnswered, standsNear, supportCells, weakLayer } from "./blastFloor";
import { edgeStrict, inFight } from "./fightEdge";
import { setReacting } from "./reacting";

type Cell = { name: string; boundingBox: string };
const block = (name: string): Cell => ({ name, boundingBox: "block" });
const AIR: Cell = { name: "air", boundingBox: "empty" };
const LAVA: Cell = { name: "lava", boundingBox: "empty" };
const RESIST: Record<string, number> = { netherrack: 0.4, soul_sand: 0.5, soul_soil: 0.5, nether_bricks: 6, cobblestone: 6, basalt: 4.2, blackstone: 6, gravel: 0.6, stone: 6 };
const resistance = (name: string): number => RESIST[name] ?? 0;

/**
 * The server test's site (coverEdge7n.itest.ts), feet level 66: the lava sea at y 29 and 30 over stone at 28; the cliff
 * x -10 to -1, z -5 to 5, netherrack from 31 up to 65; the ledge x 0 to 6, z -2 to 2, one layer of `ledge` at 65.
 */
function site(ledge = "netherrack", extra: Record<string, Cell> = {}) {
  return (p: Vec3): Cell | null => {
    const key = `${p.x},${p.y},${p.z}`;
    if (extra[key]) return extra[key];
    if (p.y < 28) return null;
    if (p.y === 28) return block("stone");
    if (p.y <= 30) return LAVA;
    if (p.x >= -10 && p.x <= -1 && p.z >= -5 && p.z <= 5 && p.y <= 65) return block("netherrack");
    if (p.x >= 0 && p.x <= 6 && p.z >= -2 && p.z <= 2 && p.y === 65) return block(ledge);
    return AIR;
  };
}

test("a floor a burst breaks: one weak layer over a deep drop or lava; nether bricks, a second layer, a short drop, water hold", () => {
  const world = site();
  // z1t-s4: one layer of netherrack (or soul sand) 35 over the lava sea: the look ends at 21 open.
  const layer = weakLayer(world, resistance, 3, 65, 0, 18);
  assert.deepEqual(layer, { fall: 22, lava: false });
  assert.equal(weakLayer(site("soul_sand"), resistance, 3, 65, 0, 18)?.fall, 22, "soul sand as netherrack");
  assert.equal(weakLayer(site("nether_bricks"), resistance, 3, 65, 0, 18), null, "a fortress bridge's bricks hold (resistance 6)");
  assert.equal(weakLayer(site("basalt"), resistance, 3, 65, 0, 18), null, "basalt holds (4.2)");
  assert.ok(RESIST.gravel < BLAST_PROOF && weakLayer(site("gravel"), resistance, 3, 65, 0, 18) !== null, "gravel does not");
  assert.equal(weakLayer(site("netherrack", { "3,64,0": block("netherrack") }), resistance, 3, 65, 0, 18), null, "a second layer under it: the burst takes the top one only");
  assert.equal(weakLayer(world, resistance, -3, 65, 0, 18), null, "the cliff");
  // A short drop under it: a fall of 4 at full health holds, at health 6 it does not.
  const shallow = site("netherrack", { "3,61,0": block("stone") });
  assert.equal(weakLayer(shallow, resistance, 3, 65, 0, 18), null);
  assert.deepEqual(weakLayer(shallow, resistance, 3, 65, 0, 4), { fall: 4, lava: false });
  // Right over lava: a fall of 1 into it.
  assert.deepEqual(weakLayer(site("netherrack", { "3,64,0": LAVA }), resistance, 3, 65, 0, 18), { fall: 1, lava: true });
  assert.equal(weakLayer(site("netherrack", { "3,60,0": { name: "water", boundingBox: "empty" } }), resistance, 3, 65, 0, 18), null, "water breaks the fall");
  assert.equal(weakLayer((p) => (p.y < 60 ? null : site()(p)), resistance, 3, 65, 0, 18), null, "an unloaded block is no known drop");
});

test("the floor under the box: every cell that holds it weak, else it holds", () => {
  const world = site();
  assert.equal(supportCells(world, { x: 3.5, y: 66, z: 0.5 }).length, 1);
  assert.equal(supportCells(world, { x: 3.9, y: 66, z: 0.5 }).length, 2, "across two cells");
  assert.equal(supportCells(world, { x: 6.9, y: 66, z: 0.5 }).length, 1, "half over the rim: the one cell that holds it");
  const weak = floorGivesWay(world, resistance, { x: 3.5, y: 66, z: 0.5 }, 20);
  assert.ok(weak);
  assert.equal(describeFloor(weak), "one layer of netherrack over a drop of 21 or more");
  // Soul sand's top is 0.875 up: the feet at 65.875 stand on the block at 65.
  assert.ok(floorGivesWay(site("soul_sand"), resistance, { x: 3.5, y: 65.875, z: 0.5 }, 20));
  // Half on the cliff, half on the ledge: the cliff holds it.
  assert.equal(floorGivesWay(world, resistance, { x: 0.1, y: 66, z: 0.5 }, 20), null);
  assert.equal(floorGivesWay(world, resistance, { x: -3.5, y: 66, z: 0.5 }, 20), null);
  assert.equal(floorGivesWay(world, resistance, { x: 3.5, y: 70, z: 0.5 }, 20), null, "in the air: nothing holds it now");
});

test("the stands that hold: on the cliff, none by its rims, off the line first; with none firm, off the line on the ledge", () => {
  const world = site();
  const line = { from: new Vec3(53.5, 76, 0.5), dir: new Vec3(3.5, 66.9, 0.5).minus(new Vec3(53.5, 76, 0.5)).normalize() };
  const stands = standsNear(world, resistance, { x: 3.5, y: 66, z: 0.5 }, 20, line, () => true);
  assert.ok(stands.length > 0);
  for (const s of stands) {
    assert.ok(s.cell.x <= -1 && s.cell.y === 66, `on the cliff's top: ${s.cell}`);
    // The cliff's rims over the sea are no stand (a drop of 21 beside): x -1 only where the ledge goes on beside it.
    if (s.cell.x === -1) assert.ok(Math.abs(s.cell.z) <= 1, `${s.cell}`);
    assert.ok(Math.abs(s.cell.z) <= 4 && s.cell.x >= -9, `no rim cell: ${s.cell}`);
  }
  const best = stands[0];
  assert.equal(best.onLine, false, `off the line first: ${best.cell}`);
  assert.ok(best.cell.distanceTo(new Vec3(3, 66, 0)) <= 7, `${best.cell}`);
  // Out of sight is dearer to give up than a step: a stand out of sight wins over a nearer one in it.
  const hidden = standsNear(world, resistance, { x: 3.5, y: 66, z: 0.5 }, 20, line, (c) => !(c.x === -3 && c.z === 0));
  assert.equal(hidden[0].cell.toString(), new Vec3(-3, 66, 0).toString());
  // The ledge all of one weak layer, the cliff gone: no firm stand; off the line (the ledge's z -2 and 2 are by its rims).
  const ledgeOnly = (p: Vec3): Cell | null => (p.x <= -1 && p.y > 30 ? AIR : site()(p));
  assert.equal(standsNear(ledgeOnly, resistance, { x: 3.5, y: 66, z: 0.5 }, 20, line, () => true).length, 0);
  const wide = (p: Vec3): Cell | null => (p.y === 65 && p.x >= 0 && p.x <= 6 && Math.abs(p.z) <= 6 ? block("netherrack") : ledgeOnly(p));
  const aside = standsNear(wide, resistance, { x: 3.5, y: 66, z: 0.5 }, 20, line, () => true, { look: 4, firm: false, offLine: true });
  assert.ok(aside.length > 0);
  for (const s of aside) assert.ok(Math.abs(s.cell.z + 0.5 - 0.5) >= OFF_LINE - 0.5 && Math.abs(s.cell.z) <= 5, `${s.cell}`);
});

/** A bot for the shot's tests: at (3.5, 66, 0.5) on the site, its entities, a world with nothing in the way. */
function fakeBot(entities: Record<number, object>, ground = true): Bot {
  const world = site();
  return {
    entity: { id: 1, position: new Vec3(3.5, 66, 0.5), onGround: ground, velocity: new Vec3(0, 0, 0) },
    entities,
    health: 20,
    blockAt: (p: Vec3) => world(p.floored()),
    world: { raycast: () => null },
    registry: { blocksByName: Object.fromEntries(Object.entries(RESIST).map(([name, r]) => [name, { resistance: r }])) }
  } as unknown as Bot;
}

test("a ghast's shot on its way: its fireball's line by the bot, a ghast charging in sight; one passing aside is none", () => {
  const at = new Vec3(53.5, 76, 0.5);
  const toBot = new Vec3(3.5, 66.9, 0.5).minus(at).normalize();
  const coming = fakeBot({ 7: { id: 7, name: "fireball", position: at, velocity: toBot.scaled(0.1) } });
  const shots = ghastShots(coming);
  assert.equal(shots.length, 1);
  assert.equal(shots[0].key, "f7");
  assert.ok(shots[0].eta > 1.8 && shots[0].eta < 2.8, `about 2.2 s from 51 off: ${shots[0].eta}`);
  const aside = fakeBot({ 7: { id: 7, name: "fireball", position: at.offset(0, 0, 6), velocity: toBot.scaled(0.1) } });
  assert.equal(ghastShots(aside).length, 0, "its line 6 aside");
  const away = fakeBot({ 7: { id: 7, name: "fireball", position: at, velocity: toBot.scaled(-0.1) } });
  assert.equal(ghastShots(away).length, 0, "flying away");
  assert.equal(ghastShots(fakeBot({ 8: { id: 8, name: "small_fireball", position: at, velocity: toBot.scaled(0.1) } })).length, 0, "a blaze's is the guard's");
  const ghast = (charging: unknown) => fakeBot({ 9: { id: 9, name: "ghast", height: 4, position: new Vec3(48.5, 72, 0.5), metadata: { 16: charging } } });
  assert.equal(ghastShots(ghast(false)).length, 0);
  const charge = ghastShots(ghast(true));
  assert.equal(charge.length, 1);
  assert.equal(charge[0].key, "g9");
  assert.ok(ghastCharging({ metadata: [] as unknown[] }) === false && ghastCharging({ metadata: Object.assign([], { 16: 1 }) }) === true);
});

test("the threat: a shot on its way and the floor a burst takes; not on the cliff, not in the air, a shot answered once", () => {
  const at = new Vec3(53.5, 76, 0.5);
  const toBot = new Vec3(3.5, 66.9, 0.5).minus(at).normalize();
  const bot = fakeBot({ 7: { id: 7, name: "fireball", position: at, velocity: toBot.scaled(0.1) } });
  const threat = blastThreat(bot);
  assert.ok(threat);
  assert.match(threat.why, /^a ghast's fireball 51 blocks away coming at the bot .*; the floor under the feet one layer of netherrack over a drop of 21 or more$/);
  noteAnswered(bot, "f7");
  assert.equal(blastThreat(bot), null, "answered");
  assert.ok(blastThreat(bot, Date.now() + 4500), "its flight over: not held back for good");
  // A ghast's charge is held back 1.5 s only (its next shot comes 3 s on).
  const charging = fakeBot({ 9: { id: 9, name: "ghast", height: 4, position: new Vec3(48.5, 72, 0.5), metadata: { 16: true } } });
  noteAnswered(charging, "g9");
  assert.equal(blastThreat(charging), null);
  assert.ok(blastThreat(charging, Date.now() + 2000));
  assert.equal(blastThreat(fakeBot({ 7: { id: 7, name: "fireball", position: at, velocity: toBot.scaled(0.1) } }, false)), null, "in the air");
  const onCliff = fakeBot({ 7: { id: 7, name: "fireball", position: at, velocity: toBot.scaled(0.1) } });
  (onCliff.entity as unknown as { position: Vec3 }).position = new Vec3(-3.5, 66, 0.5);
  assert.equal(blastThreat(onCliff), null, "on the cliff the floor holds");
});

test("7n: the reflexes' movements keep a fight's edge rules; the dragon's and the ways out of lava do not", () => {
  const bot = {} as Bot;
  for (const name of ["take_cover", "guard", "flee", "flee_group", "flee_drowned", "swim_away", "climb_away", "creeper_blast", "break_off", "firm_ground", "defend", "fight_close", "answer_hit"]) {
    setReacting(bot, name);
    assert.equal(edgeStrict(bot), true, name);
  }
  for (const name of ["escape_lava", "out_of_fire", "off_magma", "surface", "dodge_fireball", "out_of_dragon_reach", "out_of_breath", "gather", "cook"]) {
    setReacting(bot, name);
    assert.equal(edgeStrict(bot), false, name);
  }
  setReacting(bot, "take_cover");
  assert.equal(inFight(bot), false, "take_cover is no fight (rimGuard's chase rule unchanged)");
  setReacting(bot, null);
  assert.equal(edgeStrict(bot), false);
});
