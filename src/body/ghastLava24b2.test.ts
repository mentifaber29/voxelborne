// Round 24b2 (docs/phases/24b2.md; z24e, snap-0fa94fb2, 135.5 min, burned to death at a soul sand valley's lava lake): the pure
// decisions of its two parts. Part 1 (ghastDodge.ts lavaShotKnobs): a ghast's shot heard whose line to the bot runs through the
// lava (shotSight.ts ghastShotThroughLava) as a shot coming from the sound's place, for the answers that move the bot only. Part 2
// (ghastAway.ts rimWaitKnobs): off a stand whose burst's push carries the bot over a deadly edge (burstPushesOver), to the nearest
// stand within LEE_REACH where it does not (pushClearCell). On worlds built in memory and on z24e's shelf (the fixture
// 24b2-z24e-rim, read from the run's world after the death, the death's fires on the shelf taken out).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { FireLookup } from "./fireWayOut";
import { burstPushesOver, LEE_OFF_LINE, LEE_REACH, offTheLine, outOfSightCell, pushClearCell, rimWaitKnobs } from "./ghastAway";
import { ghastShotHeardToStepFrom, heardShotAnswer, lavaShotKnobs, noteShotAnswered } from "./ghastDodge";
import { OPEN, VANILLA, setPerception } from "./perception";
import { ghastShotThroughLava, HEARD_SLACK_MS, noteShotSound, shotSightKnobs } from "./shotSight";
import { readSite, siteLookup } from "./testing/siteFixture";
import { siteBot, siteWorld } from "./testing/siteWorld";
import { ageAtWay } from "./farBlaze";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromString(state: string, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */
const cache = new Map<string, Block>();
function make(state: string): Block {
  let b = cache.get(state);
  if (!b) {
    b = BlockFor.fromString(state.includes(":") ? state : `minecraft:${state}`, 0);
    cache.set(state, b);
  }
  return b;
}
const key = (p: { x: number; y: number; z: number }): string => `${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`;

/** A world of netherrack under y 64 and air from 64 up, with `cells` set ("x,y,z" to a state). */
function world(cells: Record<string, string> = {}): FireLookup {
  return (p) => {
    const set = cells[key(p)];
    if (set) return make(set);
    return make(Math.floor(p.y) < 64 ? "netherrack" : "air");
  };
}

/** Lava at the floor's level (y 63) from x `from` to 12, z -12 to 12: the bot's stand on netherrack by a lava lake to the east. */
function lakeEast(from: number, more: Record<string, string> = {}): FireLookup {
  const cells: Record<string, string> = {};
  for (let x = from; x <= 12; x++) for (let z = -12; z <= 12; z++) cells[`${x},63,${z}`] = "lava";
  return world({ ...cells, ...more });
}

const knobsWere = { lava: { ...lavaShotKnobs }, rim: { ...rimWaitKnobs }, sight: { ...shotSightKnobs } };
afterEach(() => {
  Object.assign(lavaShotKnobs, knobsWere.lava);
  Object.assign(rimWaitKnobs, knobsWere.rim);
  Object.assign(shotSightKnobs, knobsWere.sight);
});

// ---- part 2: the push's reading and the lee stand (pure) --------------------------------------------------------------

test("24b2 burstPushesOver: a ghast west of a stand 1.5 from a lava lake's edge pushes it into the lava; from the east (over the land) not; a block at the feet between holds it", () => {
  const lookup = lakeEast(2);
  const feet = new Vec3(0.5, 64, 0.5);
  assert.equal(burstPushesOver(lookup, feet, new Vec3(-20.5, 70, 0.5), 20), true, "pushed east into the lake");
  assert.equal(burstPushesOver(lookup, feet, new Vec3(20.5, 66, 0.5), 20), false, "pushed west over the netherrack");
  assert.equal(burstPushesOver(lakeEast(2, { "1,64,0": "netherrack" }), feet, new Vec3(-20.5, 70, 0.5), 20), false, "a block at the feet's level stops the push");
  assert.equal(burstPushesOver(lakeEast(4), feet, new Vec3(-20.5, 70, 0.5), 20), false, "the lava beyond PUSH_KEEP: clear");
});

test("24b2 pushClearCell: from a stand whose push goes into the lava, the nearest stand within LEE_REACH where it does not, by a walk over standing cells; none when all are pushed over", () => {
  const eyes = new Vec3(-20.5, 70, 0.5);
  const lookup = lakeEast(2);
  const here = new Vec3(0.5, 64, 0.5);
  const lee = pushClearCell(lookup, here, eyes, { health: 20 });
  assert.ok(lee, "a stand found");
  assert.ok(lee.cost <= LEE_REACH, `within reach (${lee.cost})`);
  assert.equal(burstPushesOver(lookup, lee.cell.offset(0.5, 0, 0.5), eyes, 20), false, `its push clear (${lee.cell})`);
  assert.ok(lee.cell.x <= -2 || lee.cell.z !== 0, `away from the lake or behind something (${lee.cell})`);
  assert.deepEqual(lee.path[lee.path.length - 1], lee.cell, "the path ends at it");
  // A pillar beside the stand: the cell behind it (its push stopped by the pillar's block) is the nearer.
  const pillar = lakeEast(2, { "1,64,1": "netherrack", "1,65,1": "netherrack" });
  const behind = pushClearCell(pillar, here, eyes, { health: 20 });
  assert.ok(behind);
  assert.deepEqual([behind.cell.x, behind.cell.y, behind.cell.z], [0, 64, 1], "behind the pillar, one step");
  // A narrow spit in the lava: every stand pushed over within reach.
  const spit: Record<string, string> = {};
  for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) if (z !== 0 || x > 4) spit[`${x},63,${z}`] = "lava";
  assert.equal(pushClearCell(world(spit), here, new Vec3(0.5, 70, -20.5), { health: 20 }), null, "a spit across the push: none");
  // Reach 1: the cells two off are not reached.
  assert.equal(pushClearCell(lookup, here, eyes, { health: 20, reach: 1 }), null, "reach 1: none");
  // A floor that would not hold a burst is no stand.
  const weak = pushClearCell(pillar, here, eyes, { health: 20, holds: (c) => !(c.x === 0 && c.z === 1) });
  assert.ok(weak && !(weak.cell.x === 0 && weak.cell.z === 1), "the weak floor passed over");
});

// ---- z24e's shelf -----------------------------------------------------------------------------------------------------

/** z24e's place as read after the death, the death's fires on the shelf taken out; air outside the box. */
function shelf(): FireLookup {
  const inner = siteLookup(readSite("24b2-z24e-rim"));
  return (p) => (inner(p) as unknown as Block | null) ?? make("air");
}

/** The ghast's eyes (feet + 2.6) at the run's hits (the trace's hurt records): the first from over the lake, then in it. */
const G1 = new Vec3(-1052.8, 38.7 + 2.6, -370.6);
const G2 = new Vec3(-1045.1, 24.8 + 2.6, -367.4);
const G3 = new Vec3(-1044.2, 25.1 + 2.6, -365.4);
const G4 = new Vec3(-1043, 26.4 + 2.6, -363.4);
/** The bot's feet at the model's mc.wait(8000) (8110.26) and at the hits after it. */
const S1 = new Vec3(-1073.5, 32, -352.3);
const S2 = new Vec3(-1075.7, 32, -350.4);
const S3 = new Vec3(-1075.7, 32, -348.8);
const S4 = new Vec3(-1077.8, 32, -347.7);

test("24b2 z24e's shelf: no ground out of the ghast's sight in reach (12b's wait stood); the wait's stand behind a basalt pillar reads clear, the stands the hits pushed it to read over", () => {
  const lookup = shelf();
  for (const g of [G1, G2, G3, G4]) assert.equal(outOfSightCell(lookup, S1, g, { health: 20 }), null, `nowhere out of its sight from ${g}`);
  for (const g of [G1, G2, G3]) {
    assert.equal(burstPushesOver(lookup, S1, g, 20), false, `S1 (behind the pillar) from ${g}`);
    assert.equal(burstPushesOver(lookup, S2, g, 20), false, `S2 from ${g}`);
  }
  for (const g of [G2, G3, G4]) {
    assert.equal(burstPushesOver(lookup, S3, g, 13), true, `S3 (the south rim) from ${g}`);
    assert.equal(burstPushesOver(lookup, S4, g, 13), true, `S4 (the west rim, the death's) from ${g}`);
  }
});

test("24b2 z24e's shelf: from the rim (S3, S4) a stand within LEE_REACH whose push is clear, on the shelf", () => {
  const lookup = shelf();
  for (const [name, s, g] of [["S3", S3, G3], ["S4", S4, G4]] as const) {
    const lee = pushClearCell(lookup, s, g, { health: 13 });
    assert.ok(lee, `${name}: a stand found`);
    assert.equal(lee.cell.y, 32, `${name}: on the shelf (${lee.cell})`);
    assert.ok(lee.cost <= LEE_REACH, `${name}: within reach (${lee.cost})`);
    assert.equal(burstPushesOver(lookup, lee.cell.offset(0.5, 0, 0.5), g, 13), false, `${name}: its push clear (${lee.cell})`);
  }
});

// ---- part 1: a shot heard through the lava -----------------------------------------------------------------------------

const STAND = new Vec3(0.5, 64, 0.5);
const GHAST = new Vec3(0.5, 64, 30.5);

/** A stone floor (y 63), the bot at STAND facing north (-z); at z 27 from y 64 to 72 a wall of `wall` (lava, stone or air); a
 * ghast behind it (south) at GHAST, its eyes 2.6 up. */
function scene(wall: "lava" | "stone" | "air"): { bot: Bot; entities: Record<number, Entity>; ghast: Entity } {
  const rows: Array<[number, number, Array<[number, number, number]>]> = [];
  for (let z = -40; z <= 40; z++) rows.push([63, z, [[0, 81, 1]]]);
  if (wall !== "air") for (let y = 64; y <= 72; y++) rows.push([y, 27, [[0, 81, wall === "lava" ? 2 : 1]]]);
  const fixture = { name: "lava24b2", dim: "overworld", kept: { x0: -40, x1: 40, y0: 63, y1: 72, z0: -40, z1: 40 }, from: "test", palette: ["minecraft:air", "minecraft:stone", "minecraft:lava"], rows };
  const w = siteWorld(fixture as never, () => "minecraft:air", 1);
  const entities: Record<number, Entity> = {};
  const self = { id: 1, name: "player", type: "player", username: "Test24b2", position: STAND.clone(), velocity: new Vec3(0, 0, 0), onGround: true, height: 1.8, width: 0.6, eyeHeight: 1.62, yaw: 0, pitch: 0, metadata: [], effects: {} };
  entities[1] = self as unknown as Entity;
  const bot = Object.assign(siteBot(w, STAND) as unknown as Record<string, unknown>, { entity: self, entities, username: "Test24b2", health: 20, food: 20 }) as unknown as Bot;
  setPerception(bot, VANILLA);
  const ghast = { id: 51, name: "ghast", type: "hostile", position: GHAST.clone(), velocity: new Vec3(0, 0, 0), height: 4, width: 4, metadata: [], isValid: true } as unknown as Entity;
  entities[51] = ghast;
  return { bot, entities, ghast };
}

const T0 = 1_000_000;
const heardAt = (bot: Bot, now = T0): boolean => noteShotSound(bot, "entity.ghast.shoot", GHAST.offset(0, 0.5, 0), 160, now);

test("24b2 ghastShotThroughLava: a ghast's shot heard behind a wall of lava (its line to the bot open only through the lava): read, its flight by 20c4's reckoning; behind stone or in the open not; the open profile or 20c4's knob off not", () => {
  const l = scene("lava");
  assert.ok(heardAt(l.bot));
  const h = ghastShotThroughLava(l.bot, T0 + 100);
  assert.ok(h, "behind lava: read");
  assert.equal(h.shooter.id, 51);
  assert.equal(h.t, T0);
  assert.ok(Math.abs(h.flightMs - ageAtWay(h.distance) * 50) < 1e-6, "its flight 20c4's");
  assert.equal(ghastShotThroughLava(l.bot, T0 + h.flightMs + HEARD_SLACK_MS + 1), null, "past its flight and the slack: gone");
  const s = scene("stone");
  heardAt(s.bot);
  assert.equal(ghastShotThroughLava(s.bot, T0 + 100), null, "behind stone: its fireball meets the wall");
  const a = scene("air");
  heardAt(a.bot);
  assert.equal(ghastShotThroughLava(a.bot, T0 + 100), null, "in the open: the eyes' (its fireball is seen; 20c4's turn only)");
  const o = scene("lava");
  heardAt(o.bot);
  setPerception(o.bot, OPEN);
  assert.equal(ghastShotThroughLava(o.bot, T0 + 100), null, "open profile: the fireball read wherever it flies");
  setPerception(o.bot, VANILLA);
  shotSightKnobs.ghasts = false;
  assert.equal(ghastShotThroughLava(o.bot, T0 + 100), null, "20c4's ghasts knob off: the line's reading");
});

test("24b2 ghastShotThroughLava: no ghast near the sound's place: not read", () => {
  const l = scene("lava");
  delete l.entities[51];
  heardAt(l.bot);
  assert.equal(ghastShotThroughLava(l.bot, T0 + 100), null, "no shooter");
});

test("24b2 ghastShotHeardToStepFrom: as a shot from the sound's place straight at the bot's middle, its burst due by the flight, heard; once a shot; in the air not yet; the knob off not", () => {
  const l = scene("lava");
  heardAt(l.bot);
  const h = ghastShotThroughLava(l.bot, T0 + 200);
  assert.ok(h);
  (l.bot.entity as unknown as { onGround: boolean }).onGround = false;
  assert.equal(ghastShotHeardToStepFrom(l.bot, T0 + 150), null, "in the air (16q's duel: a jump of the walk): not taken up yet");
  (l.bot.entity as unknown as { onGround: boolean }).onGround = true;
  const shot = ghastShotHeardToStepFrom(l.bot, T0 + 200);
  assert.ok(shot, "a shot");
  assert.equal(shot.heard, true);
  assert.equal(shot.fireball, null, "no fireball seen");
  assert.equal(shot.ghast?.id, 51);
  assert.equal(shot.key, `h${T0}`);
  assert.ok(Math.abs(shot.eta - (h.flightMs - 200) / 1000) < 1e-6, `its eta (${shot.eta})`);
  assert.ok(shot.dir.z < -0.95, "toward the bot (north)");
  assert.match(shot.why, /^a ghast's shot heard \d+ blocks away, the lava between hiding its fireball \(its burst in about \d+\.\d s\)$/);
  noteShotAnswered(l.bot, shot.key, T0 + 250);
  assert.equal(ghastShotHeardToStepFrom(l.bot, T0 + 300), null, "answered: not again");
  const k = scene("lava");
  heardAt(k.bot);
  lavaShotKnobs.count = false;
  assert.equal(ghastShotHeardToStepFrom(k.bot, T0 + 200), null, "the knob off: the line (20c4's turn only)");
  lavaShotKnobs.count = true;
  assert.equal(ghastShotHeardToStepFrom(k.bot, T0 + h.flightMs - 100), null, "too late to step (under NO_TIME_S)");
});

test("24b2 offTheLine: a cell whose middle lies LEE_OFF_LINE or more from the shot's line (at the body's middle's height) is off it", () => {
  const line = { from: new Vec3(20.5, 64.9, 0.5), dir: new Vec3(-1, 0, 0) };
  assert.equal(offTheLine(line, new Vec3(0, 64, 0)), false, "on it");
  assert.equal(offTheLine(line, new Vec3(0, 64, 1)), false, "1 across: on it");
  assert.equal(offTheLine(line, new Vec3(0, 64, 2)), true, "2 across: off it");
  assert.ok(LEE_OFF_LINE > 1 && LEE_OFF_LINE <= 2);
});

test("24b2 pushClearCell with the shot's line: off the line as well as clear of the push; from a stand whose own push is clear too", () => {
  // Open netherrack, no lava: every stand's push clear; the line along x through the bot.
  const lookup = world();
  const here = new Vec3(0.5, 64, 0.5);
  const eyes = new Vec3(20.5, 66, 0.5);
  const line = { from: new Vec3(20.5, 64.9, 0.5), dir: new Vec3(-1, 0, 0) };
  const plain = pushClearCell(lookup, here, eyes, { health: 20 });
  assert.ok(plain, "without the line: the nearest clear stand");
  const off = pushClearCell(lookup, here, eyes, { health: 20, line });
  assert.ok(off, "with the line: a stand");
  assert.ok(offTheLine(line, off.cell), `off the line (${off.cell})`);
  assert.ok(off.cost <= LEE_REACH);
});

test("24b2 heardShotAnswer on z24e's shelf: at the rim (S3) and behind the pillar (S1) ghast_away for a stand off the shot's line whose push is clear; with lee off none (nothing cut, no hit back)", () => {
  const lookup = shelf();
  const at = (feet: Vec3): Bot => {
    const fixture = readSite("24b2-z24e-rim");
    const w = siteWorld(fixture, () => "minecraft:air", 0);
    const self = { id: 1, name: "player", type: "player", username: "Rim24b2", position: feet.clone(), velocity: new Vec3(0, 0, 0), onGround: true, height: 1.8, width: 0.6, eyeHeight: 1.62, yaw: 0, pitch: 0, metadata: [], effects: {} };
    const ghast = { id: 51, name: "ghast", type: "hostile", position: G3.offset(0, -2.6, 0), velocity: new Vec3(0, 0, 0), height: 4, width: 4, metadata: [], isValid: true };
    return Object.assign(siteBot(w, feet) as unknown as Record<string, unknown>, { entity: self, entities: { 1: self, 51: ghast }, health: 13, food: 20, blockAt: (p: Vec3) => lookup(p) }) as unknown as Bot;
  };
  const shotAt = (bot: Bot) => {
    const ghast = (bot.entities as Record<number, Entity>)[51];
    const from = ghast.position.offset(0, 0.5, 0);
    return { key: "h1", ghast, fireball: null, from, dir: bot.entity.position.offset(0, 0.9, 0).minus(from).normalize(), eta: 1.2, heard: true, why: "heard" };
  };
  for (const [name, feet] of [["S3 (the rim)", S3], ["S1 (behind the pillar)", S1]] as const) {
    const bot = at(feet);
    const shot = shotAt(bot);
    assert.equal(heardShotAnswer(bot, shot, [])?.kind, "away", `${name}: ghast_away`);
    const lee = pushClearCell(lookup, feet, G3, { health: 13, line: shot });
    assert.ok(lee && offTheLine(shot, lee.cell) && !burstPushesOver(lookup, lee.cell.offset(0.5, 0, 0.5), G3, 13), `${name}: its stand off the line, its push clear (${lee?.cell})`);
    lavaShotKnobs.lee = false;
    assert.equal(heardShotAnswer(bot, shot, []), null, `${name}, lee off: no answer that moves the bot`);
    lavaShotKnobs.lee = true;
  }
});
