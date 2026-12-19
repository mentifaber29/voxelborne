// Round cell1 (docs/phases/cell1.md, ownCell.ts): cm4c-01's death (the line a555372c, "Toby was slain by Zombie" at (-254, 61,
// -827) after 14.7 min). The pure decision with the run's positions: the bot at (-253.3, 61, -826.3) at the foot of its strip
// mine's entrance, a hole one wide and two deep; zombie #4542 in its cell at (-253.7, 61.9, -826.5) and (-253.7, 61, -826.7),
// its blows at 880.2, 881.2, 882.2 and 883.05 s; zombie #4540 at the hole's rim; the flight held by the cave lock, the hole's
// walls round the bot. The owner's narrowing of 2026-12-14: only a hostile mob that attacks the bot is fought. His second word:
// of every kind (a skeleton, a brute, an enderman as a zombie); his third: a creeper too, its fuse its attack. The warden never.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { ATTACKS_WITHIN_MS, NOT_FOUGHT_IN_CELL, attacksTheBot, creeperStruckInCell, inOwnCell, kindFoughtInCell, ownCellFoe, ownCellKnobs, type CellMob } from "./ownCell";
import { recentHits, trackAttackers } from "./threats";

/** The bot's feet cell in the run (its position (-253.3, 61, -826.3)). */
const FEET = { x: -254, y: 61, z: -827 };
const zombie = (over: Partial<CellMob> = {}): CellMob => ({ id: 4542, name: "zombie", x: -253.7, y: 61, z: -826.7, height: 1.95, hostile: true, smallCube: false, spared: false, struckAgo: 300, ...over });
/** #4540 at the rim: on the snow of the cell north of the hole, two up. */
const atRim = (over: Partial<CellMob> = {}): CellMob => zombie({ id: 4540, x: -253.5, y: 63.1, z: -827.5, struckAgo: null, ...over });

test("cell1: the knobs are on by default (CELL1=off is the line a555372c; CELL1_STEADY=off the fight with the look turned each 50 ms)", () => {
  assert.equal(ownCellKnobs.fight, true);
  assert.equal(ownCellKnobs.steady, true);
  assert.equal(ownCellKnobs.creeper, true);
  assert.equal(ownCellKnobs.start, true);
});

test("cell1: in the bot's own cell: the run's zombie at both of its places, on its way down too; not the one at the rim, one beside the hole or one over the roof", () => {
  assert.equal(inOwnCell(FEET, { x: -253.7, y: 61, z: -826.7, height: 1.95 }), true);
  assert.equal(inOwnCell(FEET, { x: -253.7, y: 61.9, z: -826.5, height: 1.95 }), true);
  // Dropping in: its feet still in the head cell.
  assert.equal(inOwnCell(FEET, { x: -253.5, y: 62.9, z: -826.5, height: 1.95 }), true);
  // Over the head cell (the roof's cell, its feet at 63): not in the bot's cell yet.
  assert.equal(inOwnCell(FEET, { x: -253.5, y: 63, z: -826.5, height: 1.95 }), false);
  // #4540 on the snow north of the hole, and #4516's first blow from the rim at (-253.5, 63, -826).
  assert.equal(inOwnCell(FEET, { x: -253.5, y: 63.1, z: -827.5, height: 1.95 }), false);
  assert.equal(inOwnCell(FEET, { x: -253.5, y: 63, z: -826, height: 1.95 }), false);
  // Beside the bot at its own height, its box over the cell's edge but its middle in the next cell: not "in its block".
  assert.equal(inOwnCell(FEET, { x: -252.9, y: 61, z: -826.5, height: 1.95 }), false);
  // Under the bot's floor.
  assert.equal(inOwnCell(FEET, { x: -253.5, y: 58, z: -826.5, height: 1.95 }), false);
});

test("cell1: the run's case: the flight held or walled, the zombie in the cell struck the bot: it is the mob to fight; the one at the rim never", () => {
  const mobs = [atRim(), zombie()];
  assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs }, true)?.id, 4542);
  assert.equal(ownCellFoe({ flight: "held", feet: FEET, mobs }, true)?.id, 4542);
  assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [atRim({ struckAgo: 200 })] }, true), null);
});

test("cell1: the knob off (the line), or a flight that was possible: no fight", () => {
  const mobs = [zombie()];
  assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs }, false), null);
  assert.equal(ownCellFoe({ flight: null, feet: FEET, mobs }, true), null);
});

test("cell1, the owner's narrowing: a hostile mob in the cell that does not attack the bot (no hit of its own, or none in the hit memory) is not fought", () => {
  // The run before 880.2 s: the zombie in the cell, its first blow not struck yet.
  assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [zombie({ struckAgo: null })] }, true), null);
  assert.equal(ownCellFoe({ flight: "held", feet: FEET, mobs: [zombie({ struckAgo: null })] }, true), null);
  assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [zombie({ struckAgo: ATTACKS_WITHIN_MS + 1 })] }, true), null);
  assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [zombie({ struckAgo: ATTACKS_WITHIN_MS })] }, true)?.id, 4542);
  assert.equal(attacksTheBot({ hostile: true, struckAgo: null }), false);
  assert.equal(attacksTheBot({ hostile: true, struckAgo: 0 }), true);
});

test("cell1, the owner's narrowing: a neutral or passive mob in the cell is not fought: a calm one to spare, one not hostile by the body's read", () => {
  // A calm zombified piglin or enderman in the cell (26c's kind to spare): no hit of its own, not hostile.
  const calm = zombie({ id: 7, name: "zombified_piglin", hostile: false, spared: true, struckAgo: null });
  assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [calm] }, true), null);
  // A villager or an animal: not hostile; even with a hit on record (a hurt the server named it for) not this rule's.
  const villager = zombie({ id: 8, name: "villager", hostile: false, struckAgo: null });
  assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [villager] }, true), null);
  assert.equal(attacksTheBot({ hostile: false, struckAgo: 100 }), false);
  assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [zombie({ id: 9, name: "cow", hostile: false, struckAgo: 100 })] }, true), null);
  // One to spare stays spared whatever else is read of it.
  assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [zombie({ id: 10, name: "enderman", spared: true })] }, true), null);
  // With the attacking zombie beside such a mob in the cell: the zombie only.
  assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [calm, villager, zombie()] }, true)?.id, 4542);
});

test("cell1: of two that attack from the cell, the one that struck last", () => {
  const first = zombie({ id: 1, struckAgo: 900 });
  const last = zombie({ id: 2, x: -253.4, struckAgo: 150 });
  assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [first, last] }, true)?.id, 2);
  assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [last, first] }, true)?.id, 2);
});

test("cell1, every kind (the owner's second word): a skeleton, a stray, a blaze, a spider, a brute, a vindicator, an enderman, a wither skeleton, a hoglin, a zoglin, a zombified piglin, a big magma cube that attack from the cell are fought as the zombie is", () => {
  for (const name of ["skeleton", "stray", "bogged", "parched", "pillager", "blaze", "spider", "cave_spider", "piglin_brute", "vindicator", "enderman", "wither_skeleton", "hoglin", "zoglin", "zombified_piglin", "piglin", "magma_cube", "slime", "drowned", "husk", "witch", "silverfish", "polar_bear"]) {
    assert.equal(kindFoughtInCell(name, false), true, name);
    assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [zombie({ id: 30, name })] }, true)?.id, 30, `${name} walled`);
    assert.equal(ownCellFoe({ flight: "held", feet: FEET, mobs: [zombie({ id: 30, name })] }, true)?.id, 30, `${name} held`);
    // The narrowing holds for each: one that did not hit the bot, or a calm one to spare, is not fought.
    assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [zombie({ id: 30, name, struckAgo: null })] }, true), null, `${name} with no hit`);
    assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [zombie({ id: 30, name, spared: true })] }, true), null, `${name} to spare`);
  }
});

test("cell1: held back: the warden (never fought, the owner's standing rule), the iron golem, the dragon, and a small magma cube (let be); a creeper is never the flight's end's", () => {
  assert.deepEqual([...NOT_FOUGHT_IN_CELL].sort(), ["ender_dragon", "iron_golem", "warden"]);
  for (const name of ["warden", "iron_golem", "ender_dragon"]) {
    assert.equal(kindFoughtInCell(name, false), false, name);
    assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [zombie({ id: 31, name })] }, true), null, name);
  }
  assert.equal(kindFoughtInCell("magma_cube", true), false);
  assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [zombie({ id: 32, name: "magma_cube", smallCube: true, height: 0.52 })] }, true), null);
  assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [zombie({ id: 33, name: "magma_cube", smallCube: false, height: 2.04 })] }, true)?.id, 33);
  // The creeper reaction strikes a creeper (creeperStruckInCell); at a flight's end it is not taken, the zombie beside it is.
  assert.equal(kindFoughtInCell("creeper", false), true);
  assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [zombie({ id: 34, name: "creeper" })] }, true), null);
  assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [zombie({ id: 34, name: "creeper", struckAgo: 100 }), zombie({ struckAgo: 400 })] }, true)?.id, 4542);
});

test("cell1, the creeper (the owner's third word): fusing in the bot's own cell with no run out of its blast, it is struck; not one that does not fuse, one at the rim, where a run gets out, or with a knob off", () => {
  const creeper = { x: -253.6, y: 61, z: -826.6, height: 1.7 };
  assert.equal(creeperStruckInCell({ feet: FEET, creeper, fusing: true, shut: true }, true), true);
  // On its way down into the hole, its feet in the head cell.
  assert.equal(creeperStruckInCell({ feet: FEET, creeper: { ...creeper, y: 62.4 }, fusing: true, shut: true }, true), true);
  // Not fusing: it does not attack.
  assert.equal(creeperStruckInCell({ feet: FEET, creeper, fusing: false, shut: true }, true), false);
  // At the rim over the hole, or beside the bot in the open: not in its cell (the creeper reaction's pit and runs as they are).
  assert.equal(creeperStruckInCell({ feet: FEET, creeper: { x: -253.5, y: 63, z: -827.5, height: 1.7 }, fusing: true, shut: true }, true), false);
  assert.equal(creeperStruckInCell({ feet: FEET, creeper: { x: -252.8, y: 61, z: -826.5, height: 1.7 }, fusing: true, shut: true }, true), false);
  // A run gets out of the blast: the flight is possible, the run as ever.
  assert.equal(creeperStruckInCell({ feet: FEET, creeper, fusing: true, shut: false }, true), false);
  assert.equal(creeperStruckInCell({ feet: FEET, creeper, fusing: true, shut: true }, false), false);
});

test("cell1: an arrow's hurt counts for the skeleton that shot it: the library names the hurt's cause (the shooter, not the arrow), and the hit memory keeps that entity", () => {
  // mineflayer reads the damage event's cause, the entity responsible (for an arrow: who shot it), not its direct source (the arrow).
  const source = readFileSync(require.resolve("mineflayer/lib/plugins/entities.js"), "utf8");
  assert.match(source, /const source = bot\.entities\[packet\.sourceCauseId - 1\]/);
  assert.match(source, /bot\.emit\('entityHurt', entity, source\)/);
  // The hit memory (threats.ts trackAttackers) on that event: the skeleton's id and name, so the rule reads "it attacks the bot".
  const emitter = new EventEmitter();
  const me = { id: 1, name: "player", type: "player", position: { x: -253.3, y: 61, z: -826.3 } };
  const skeleton = { id: 77, name: "skeleton", type: "hostile", position: { x: -253.6, y: 61, z: -826.6 }, height: 1.99 };
  const arrow = { id: 78, name: "arrow", type: "projectile", position: { x: -253.5, y: 62.4, z: -826.5 } };
  const bot = Object.assign(emitter, { entity: me, entities: { 1: me, 77: skeleton, 78: arrow }, username: "Toby" }) as unknown as Bot;
  trackAttackers(bot);
  const t = Date.now();
  emitter.emit("entityHurt", me, skeleton);
  const hits = recentHits(bot, ATTACKS_WITHIN_MS, t + 500);
  assert.deepEqual(hits.map((h) => [h.id, h.name]), [[77, "skeleton"]]);
  const mob: CellMob = { id: 77, name: "skeleton", x: skeleton.position.x, y: skeleton.position.y, z: skeleton.position.z, height: 1.99, hostile: true, smallCube: false, spared: false, struckAgo: t + 500 - hits[0].t };
  assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [mob] }, true)?.id, 77);
  // The memory forgets it after its 30 s.
  assert.equal(recentHits(bot, ATTACKS_WITHIN_MS, t + ATTACKS_WITHIN_MS + 2000).length, 0);
});
