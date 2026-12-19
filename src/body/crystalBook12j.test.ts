// Round 12j (docs/phases/12j.md): the End's crystal book, the gate on the dragon fight, the CRYSTALS line, and the eyes'
// sight through iron bars. The pure parts on records; the book's looks and kills in a world built in memory with the
// game's own block states (as sight.test.ts), a caged pillar as the game builds it.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import {
  PILLARS,
  crystalBook,
  crystalsLineText,
  destroyedInReach,
  dragonFightRefusal,
  fightRefusal,
  freshPillars,
  lookAtPillars,
  noteCameAgain,
  noteEndReset,
  noteGone,
  noteStanding,
  openPillars,
  pillarAt,
  watchCrystals,
  type PillarRecord
} from "./crystalBook";
import { generatedCage } from "./crystalShot";
import { entityInSight, lineOfSight } from "./sight";
import { VANILLA, OPEN, perceivedNearbyEntities, setPerception, type Perception } from "./perception";
import { renderObservation } from "../brain/render";
import type { Observation } from "./observe";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
const registry = require("minecraft-data")("1.21.11");
/* eslint-enable @typescript-eslint/no-require-imports */

test("the ten pillars are the game's own places, and the crystals of z11f-s5r2 stand on them", () => {
  assert.deepEqual(PILLARS, [
    { x: 42, z: 0 },
    { x: 33, z: 24 },
    { x: 12, z: 39 },
    { x: -13, z: 39 },
    { x: -34, z: 24 },
    { x: -42, z: -1 },
    { x: -34, z: -25 },
    { x: -13, z: -40 },
    { x: 12, z: -40 },
    { x: 33, z: -25 }
  ]);
  // The crystals mc.nearbyEntities listed in z11f-s5r2's End (their ids and positions from its trace).
  const seen: Array<[number, number, number]> = [[42.5, 77, 0.5], [33.5, 104, 24.5], [33.5, 101, -24.5], [-12.5, 92, 39.5], [12.5, 86, -39.5], [-33.5, 98, 24.5], [-41.5, 95, -0.5], [-33.5, 89, -24.5]];
  const on = seen.map(([x, y, z]) => pillarAt({ x, y, z }));
  assert.ok(on.every((i) => i >= 0), JSON.stringify(on));
  assert.equal(new Set(on).size, 8, "eight pillars, one crystal each");
  // The two it never saw: (12, 39) and (-13, -40), the caged ones (tops 79 and 82).
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].filter((i) => !on.includes(i)).map((i) => PILLARS[i]), [{ x: 12, z: 39 }, { x: -13, z: -40 }]);
  assert.equal(pillarAt({ x: 3.5, y: 65, z: 0.5 }), -1, "a crystal on the exit portal's rim is none of the pillars'");
  assert.equal(pillarAt({ x: 42.5, y: 60, z: 0.5 }), -1, "below the lowest top");
});

test("the records: seen, shown by its beam, seen empty, destroyed, rebuilt", () => {
  const [p] = freshPillars();
  assert.equal(p.state, "unseen");
  assert.equal(noteStanding(p, 7, 103, "its beam", 1), true);
  assert.deepEqual([p.state, p.id, p.top, p.how], ["standing", 7, 103, "its beam"]);
  assert.equal(noteStanding(p, 7, 103, "seen", 2), true, "seen beats the beam");
  assert.equal(noteStanding(p, 7, 103, "its beam", 3), false, "a later beam does not hide that it was seen");
  assert.equal(p.how, "seen");
  assert.equal(noteGone(p, "destroyed", 4), true);
  assert.deepEqual([p.state, p.id, p.how], ["gone", undefined, "destroyed"]);
  assert.equal(noteGone(p, "seen empty", 5), false, "gone stays gone");
  assert.equal(noteCameAgain(p, 6), true, "a crystal came onto it again (the dragon respawned)");
  assert.equal(p.state, "unseen");
  assert.equal(destroyedInReach(170, 192), true);
  assert.equal(destroyedInReach(180, 192), false, "removed near the edge of the tracking reach: left behind, not destroyed");
});

/** z11f-s5r2 at 394.5 min, as the book has it: six destroyed, two seen far off and never shot, the two caged ones never seen. */
function z11f(): PillarRecord[] {
  const pillars = freshPillars();
  for (const i of [0, 3, 6, 9, 8, 4]) noteGone(pillars[i], "destroyed");
  noteStanding(pillars[1], 42464, 103, "seen");
  noteStanding(pillars[5], 42478, 94, "seen");
  pillars[2].top = 79;
  pillars[2].caged = true;
  pillars[7].top = 82;
  pillars[7].caged = true;
  return pillars;
}

test("the gate: no fight with the dragon while a pillar is open (z11f-s5r2), the open ones named; none when all are cleared", () => {
  const here = { x: -2.3, y: 66, z: 4.5 };
  const shut = fightRefusal(z11f(), here);
  assert.ok(shut);
  assert.match(shut.message, /^no fight with the dragon while an end crystal may stand \(they heal it\): 6 of 10 pillars cleared; open: /);
  assert.match(shut.message, /\(33, 24\) top 103: crystal #42464 seen, 41 south-east; \(12, 39\) top 79 caged: not seen yet, 38 south-east; \(-42, -1\) top 94: crystal #42478 seen, 40 west; \(-13, -40\) top 82 caged: not seen yet, 45 north\. Clear them first: /);
  assert.match(shut.message, /mc\.shoot\(id\) a crystal seen .*a caged one from the ground through a corner of its cage\), mc\.smashCrystal\(id\) with no arrows, no tower of your own; a top not seen yet: look at it from farther out across the island \(a crystal's beam to the dragon near it shows it too\)\.$/);
  assert.equal(shut.data.cleared, 6);
  assert.deepEqual((shut.data.open as Array<{ pillar: unknown }>).map((o) => o.pillar), [{ x: 33, z: 24 }, { x: 12, z: 39 }, { x: -42, z: -1 }, { x: -13, z: -40 }]);
  const cleared = z11f();
  for (const p of cleared) noteGone(p, "destroyed");
  assert.equal(fightRefusal(cleared, here), null);
  assert.equal(openPillars(cleared).length, 0);
});

test("the CRYSTALS line: cleared n of 10 and the open pillars; all cleared, the fight open", () => {
  const line = crystalsLineText(z11f(), { x: 0, y: 65, z: 0 });
  assert.match(line, /^CRYSTALS: 6 of 10 pillars cleared \(each has a crystal until seen gone or destroyed\); open: \(33, 24\) top 103: crystal #42464 seen, 42 south-east; /);
  assert.match(line, /No dragon fight before all 10 are cleared: mc\.shoot\(id\) each crystal seen \(a caged one too\), a top not seen yet looked at from farther out\./); // 19h: its words on the way home follow (crystalBook19h.test.ts)
  const all = freshPillars();
  for (const p of all) noteGone(p, "seen empty");
  assert.equal(crystalsLineText(all, null), "CRYSTALS: all 10 pillars cleared: the dragon fight is open.");
  const o = { position: { x: 0, y: 65, z: 0 }, dimension: "the_end", time: { ticks: 0, phase: "day" }, health: 20, food: 20, oxygen: 20, inWater: false, burning: false, onGround: true, heldItem: null, armor: { head: null, chest: null, legs: null, feet: null, offhand: null }, inventory: {}, freeSlots: 36, tools: [], blocks: [], entities: [], crystals: line } as unknown as Observation;
  assert.ok(renderObservation(o).includes(line), "the observation carries it");
});

// ---- in a world: a caged pillar as the game builds it ----

type SyncWorld = Bot["world"] & { setColumn: (x: number, z: number, c: unknown) => void; setBlockStateId: (p: Vec3, id: number) => void; getBlock: (p: Vec3) => unknown };

function put(w: SyncWorld, p: Vec3, name: string, properties: Record<string, unknown> = {}): void {
  w.setBlockStateId(p, BlockFor.fromProperties(name, properties, 0).stateId);
}

/** The End round (0, 0) with one pillar, (12, 39), top 79, radius 2, caged (the game's guarded kind); the ground at 63. */
function endWorld(): SyncWorld {
  const w = new WorldFor(null).sync as SyncWorld;
  for (let cx = -4; cx < 4; cx++) for (let cz = -4; cz < 4; cz++) w.setColumn(cx, cz, new ChunkFor({ minY: 0, worldHeight: 256 }));
  for (let x = 0; x < 30; x++) for (let z = 10; z < 50; z++) put(w, new Vec3(x, 63, z), "end_stone");
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (dx * dx + dz * dz <= 5) for (let y = 64; y < 79; y++) put(w, new Vec3(12 + dx, y, 39 + dz), "obsidian");
  put(w, new Vec3(12, 79, 39), "bedrock");
  for (const bar of generatedCage(12, 79, 39)) put(w, bar.position, "iron_bars", { north: bar.north, south: bar.south, east: bar.east, west: bar.west, waterlogged: false });
  return w;
}

const crystal = (id = 42466): Entity => ({ id, name: "end_crystal", type: "other", position: new Vec3(12.5, 80, 39.5), width: 2, height: 2, velocity: new Vec3(0, 0, 0), metadata: [] }) as unknown as Entity;

function endBot(w: SyncWorld, at: Vec3, profile: Perception = VANILLA): Bot & EventEmitter {
  const bot = Object.assign(new EventEmitter(), {
    world: w,
    registry,
    version: "1.21.11",
    entity: { id: 1, position: at, eyeHeight: 1.62, height: 1.8, velocity: new Vec3(0, 0, 0) },
    entities: {} as Record<number, Entity>,
    game: { dimension: "minecraft:the_end", serverViewDistance: 12 },
    settings: { viewDistance: "far" },
    inventory: { slots: [] },
    blockAt: (p: Vec3) => w.getBlock(p)
  }) as unknown as Bot & EventEmitter;
  setPerception(bot, profile);
  // The profile for the book's looks; the watcher's own timer stopped at once.
  watchCrystals(bot, () => profile, 1e9);
  bot.emit("end");
  return bot;
}

test("the eyes see a caged crystal through its bars; an arrow's or a stare's line (the solid one) does not pass them", () => {
  const w = endWorld();
  const bot = endBot(w, new Vec3(12.5, 64, 20.5));
  const c = crystal();
  bot.entities[c.id] = c;
  const eye = bot.entity.position.offset(0, 1.62, 0);
  assert.equal(entityInSight(bot, c, eye), false, "the solid line: the cage's bars stop it (the line before 12j, and an arrow's)");
  assert.equal(entityInSight(bot, c, eye, undefined, true), true, "the eyes: through the bars");
  assert.equal(lineOfSight(bot, eye, new Vec3(12.5, 81.9, 39.5)), false);
  assert.equal(lineOfSight(bot, eye, new Vec3(12.5, 81.9, 39.5), undefined, false, true), true);
  // The vanilla lists the model reads: the caged crystal is there now.
  const listed = perceivedNearbyEntities(bot, { name: "end_crystal", maxDistance: 64 });
  assert.deepEqual(listed.map((e) => e.id), [c.id]);
});

test("the book: a caged crystal seen through its bars stands (top and cage), the gate names it; destroyed in reach, it is gone", () => {
  const w = endWorld();
  const bot = endBot(w, new Vec3(12.5, 64, 20.5));
  const c = crystal();
  bot.entities[c.id] = c;
  lookAtPillars(bot, 1000);
  const p = crystalBook(bot, false)[2];
  assert.deepEqual([p.state, p.id, p.top, p.caged, p.how], ["standing", c.id, 79, true, "seen"]);
  assert.match(dragonFightRefusal(bot)?.message ?? "", /0 of 10 pillars cleared; open: \(42, 0\): not seen yet, \d+ [a-z-]+; \(33, 24\): not seen yet, .*\(12, 39\) top 79 caged: crystal #42466 seen, 19 south/);
  // The kill: the crystal removed while the client tracks it (the bot 19 off).
  delete bot.entities[c.id];
  bot.emit("entityGone", c);
  assert.deepEqual([crystalBook(bot, false)[2].state, crystalBook(bot, false)[2].how], ["gone", "destroyed"]);
});

test("the book: the crystal's place on the top seen empty is gone, only once the chunk has settled; out of sight it stays open", () => {
  const w = endWorld();
  const bot = endBot(w, new Vec3(12.5, 64, 20.5));
  lookAtPillars(bot, 10_000);
  assert.equal(crystalBook(bot, false)[2].state, "unseen", "the chunk just came: its entities may not have yet");
  lookAtPillars(bot, 12_500);
  assert.deepEqual([crystalBook(bot, false)[2].state, crystalBook(bot, false)[2].how], ["gone", "seen empty"]);
  // From the pillar's foot the top's edge hides the place: it stays open.
  const near = endBot(endWorld(), new Vec3(12.5, 64, 34.5));
  lookAtPillars(near, 10_000);
  lookAtPillars(near, 12_500);
  assert.equal(crystalBook(near, false)[2].state, "unseen");
});

test("the book: a crystal hidden by its pillar's edge is shown by its beam to the dragon in sight", () => {
  const w = endWorld();
  const bot = endBot(w, new Vec3(12.5, 64, 34.5));
  const c = crystal();
  bot.entities[c.id] = c;
  lookAtPillars(bot, 1000);
  assert.equal(crystalBook(bot, false)[2].state, "unseen", "the edge hides it from the foot");
  bot.entities[99] = { id: 99, name: "ender_dragon", type: "mob", position: new Vec3(12.5, 92, 20.5), width: 16, height: 8, velocity: new Vec3(0, 0, 0), metadata: [] } as unknown as Entity;
  lookAtPillars(bot, 2000);
  const p = crystalBook(bot, false)[2];
  assert.deepEqual([p.state, p.id, p.how], ["standing", c.id, "its beam"]);
});

test("the book: a crystal removed far off or after a world was left is no kill; one that comes onto a gone pillar opens it again", () => {
  const w = endWorld();
  const bot = endBot(w, new Vec3(12.5, 64, 20.5));
  const c = crystal();
  bot.entities[c.id] = c;
  lookAtPillars(bot, 1000);
  // A world left (the bot died): the crystal the client knew is stale; its removal later says nothing.
  bot.emit("respawn");
  bot.emit("entityGone", c);
  assert.equal(crystalBook(bot, false)[2].state, "standing");
  // Far off (beyond the tracking reach less its margin): left behind, not destroyed.
  const far = endBot(endWorld(), new Vec3(12.5, 64, 20.5));
  const d = crystal(7);
  far.entities[d.id] = d;
  far.entity.position = new Vec3(12.5, 64, 39.5 - 185);
  far.emit("entityGone", d);
  assert.notEqual(crystalBook(far, false)[2].state, "gone");
  // Rebuilt pillars (the dragon respawned): a crystal comes onto a pillar known gone.
  const again = endBot(endWorld(), new Vec3(12.5, 64, 20.5));
  noteEndReset(again, false);
  assert.equal(dragonFightRefusal(again), null, "the scenario without crystals: the fight is open at once");
  again.emit("entitySpawn", crystal(8));
  assert.equal(crystalBook(again, false)[2].state, "unseen");
  assert.ok(dragonFightRefusal(again));
});

test("the open profile (through walls): a crystal the client has stands, none on a settled pillar is gone; the reset with crystals opens all", () => {
  const w = endWorld();
  const bot = endBot(w, new Vec3(12.5, 64, 34.5), OPEN);
  const c = crystal();
  bot.entities[c.id] = c;
  lookAtPillars(bot, 1000);
  assert.equal(crystalBook(bot, false)[2].state, "standing", "known through the pillar's edge");
  delete bot.entities[c.id];
  lookAtPillars(bot, 4000);
  assert.equal(crystalBook(bot, false)[2].state, "gone");
  noteEndReset(bot, true);
  assert.equal(openPillars(crystalBook(bot)).length >= 9, true);
  // Out of the End: no gate (there is no dragon to fight elsewhere).
  (bot.game as { dimension: string }).dimension = "minecraft:overworld";
  assert.equal(dragonFightRefusal(bot), null);
});
