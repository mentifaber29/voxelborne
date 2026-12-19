// Round witch1 (docs/phases/witch1.md, unnamedHarm.ts, ownCell.ts): tobycm10's run 12 (the line 8c79cd7b, "Toby was killed by
// Witch using magic" at (-663, 62, -60) after 94.3 min). The pure decision with the run's places: the bot at (-663.5, 62, -60.4)
// in its shaft (feet cell (-664, 62, -61)), the shaft's four sides at the feet and the head and its own block over the head
// round it; witch #21198 in the bot's cell, 0.3 to 0.4 off. Its potions named no one: the poison's ticks (magic, no cause) from
// 5638.9 s of the recording, the weakness at 5641.1 s; only its last throw, the harming, named it. The owner's word of
// 2026-12-16: as with every other mob, the one in the bot's own cell that harms it is fought where the flight is not possible.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { DAMAGE_TYPES } from "../eval/hits";
import { HARMS_UNNAMED, UNNAMED_WITHIN_MS, attacksTheBot, ownCellFoe, type CellMob } from "./ownCell";
import { HARMFUL_EFFECTS, INDIRECT_MAGIC_TYPE_ID, MAGIC_TYPE_ID, WITHER_TYPE_ID, unnamedHarmAgo, unnamedHarmKnobs, unnamedHurt, watchUnnamedHarm } from "./unnamedHarm";

/** The bot's feet cell in the run (its position (-663.5, 62, -60.4)). */
const FEET = { x: -664, y: 62, z: -61 };
/** #21198 in the bot's cell: no hit of its own named (struckAgo null); the bot's last poison tick 0.7 s before the flight began. */
const witch = (over: Partial<CellMob> = {}): CellMob => ({ id: 21198, name: "witch", x: -663.8, y: 62, z: -60.7, height: 1.95, hostile: true, smallCube: false, spared: false, struckAgo: null, unnamedAgo: 700, ...over });

function withKnob<T>(on: boolean, f: () => T): T {
  const was = unnamedHarmKnobs.on;
  unnamedHarmKnobs.on = on;
  try {
    return f();
  } finally {
    unnamedHarmKnobs.on = was;
  }
}

test("witch1: the knob is on by default (WITCH1=off is the line 8c79cd7b)", () => {
  assert.equal(unnamedHarmKnobs.on, true);
});

test("witch1: the damage type ids agree with the server's registry as src/eval/hits.ts has it", () => {
  assert.equal(DAMAGE_TYPES[MAGIC_TYPE_ID], "magic");
  assert.equal(DAMAGE_TYPES[INDIRECT_MAGIC_TYPE_ID], "indirect_magic");
  assert.equal(DAMAGE_TYPES[WITHER_TYPE_ID], "wither");
});

test("witch1: a harm that names no one: the effect kinds' damage with no cause; a named one, a blow, a fall or a fire is not", () => {
  // The run's poison ticks: type 27 (magic), cause 0.
  assert.equal(unnamedHurt({ sourceTypeId: MAGIC_TYPE_ID, sourceCauseId: 0 }), true);
  assert.equal(unnamedHurt({ sourceTypeId: WITHER_TYPE_ID, sourceCauseId: 0 }), true);
  assert.equal(unnamedHurt({ sourceTypeId: INDIRECT_MAGIC_TYPE_ID, sourceCauseId: 0 }), true);
  // The harming splash that names its thrower (cause the witch's id + 1): the hit memory's, not this.
  assert.equal(unnamedHurt({ sourceTypeId: INDIRECT_MAGIC_TYPE_ID, sourceCauseId: 21199 }), false);
  for (const kind of ["mob_attack", "fall", "on_fire", "lava", "drown", "starve", "in_wall"]) assert.equal(unnamedHurt({ sourceTypeId: DAMAGE_TYPES.indexOf(kind), sourceCauseId: 0 }), false, kind);
});

test("witch1: the run's witch in the bot's cell attacks it by its potions' harm; the line (knob off) does not count it", () => {
  assert.equal(attacksTheBot(witch()), true);
  assert.equal(attacksTheBot(witch(), undefined, false), false);
  // The harm's time: within UNNAMED_WITHIN_MS only (the poison ticks each 1.25 s keep it).
  assert.equal(attacksTheBot(witch({ unnamedAgo: UNNAMED_WITHIN_MS })), true);
  assert.equal(attacksTheBot(witch({ unnamedAgo: UNNAMED_WITHIN_MS + 1 })), false);
  assert.equal(attacksTheBot(witch({ unnamedAgo: null })), false);
  assert.equal(attacksTheBot(witch({ unnamedAgo: undefined })), false);
  // Not hostile by the body's read: never.
  assert.equal(attacksTheBot(witch({ hostile: false })), false);
});

test("witch1: only the kinds whose harm comes unnamed: a zombie, a skeleton, a creeper in the cell need a hit of their own (cell1's narrowing)", () => {
  assert.deepEqual([...HARMS_UNNAMED].sort(), ["bogged", "cave_spider", "witch", "wither_skeleton"]);
  for (const name of ["zombie", "skeleton", "piglin_brute", "enderman", "spider", "husk"]) assert.equal(attacksTheBot(witch({ name })), false, name);
  for (const name of ["cave_spider", "bogged", "wither_skeleton"]) assert.equal(attacksTheBot(witch({ name })), true, name);
  // A hit of its own: every kind as before.
  assert.equal(attacksTheBot(witch({ name: "zombie", struckAgo: 300, unnamedAgo: null })), true);
});

test("witch1: the run's case at the flight's start: walls round the bot, the witch in its cell: the foe is the witch; the line has none", () => {
  const mobs = [witch()];
  assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs })?.id, 21198);
  assert.equal(withKnob(false, () => ownCellFoe({ flight: "walled", feet: FEET, mobs })), null);
  // The flight possible: not this rule's.
  assert.equal(ownCellFoe({ flight: null, feet: FEET, mobs }), null);
  // The witch at the shaft's top, over the bot's roof (not in its cell): none.
  assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [witch({ y: 64.1 })] }), null);
  // A calm zombie in the cell (held, it never strikes) while the bot is poisoned: not fought (cell1's calm case).
  assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [witch({ id: 7, name: "zombie" })] }), null);
});

test("witch1: of two in the cell, one whose hit was named goes before the witch whose harm is unnamed", () => {
  const zombie = witch({ id: 21320, name: "zombie", struckAgo: 2000, unnamedAgo: 700 });
  assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [witch(), zombie] })?.id, 21320);
  assert.equal(ownCellFoe({ flight: "walled", feet: FEET, mobs: [zombie, witch()] })?.id, 21320);
});

/** A bot as the watch reads it: its client's damage_event, its entity, the registry's effects. */
function fakeBot(): { bot: Bot; client: EventEmitter } {
  const client = new EventEmitter();
  const bot = new EventEmitter() as unknown as Bot & EventEmitter;
  const effects: Record<number, { name: string }> = { 1: { name: "Slowness" }, 10: { name: "Regeneration" }, 17: { name: "Weakness" }, 18: { name: "Poison" }, 19: { name: "Wither" } };
  Object.assign(bot, { _client: client, entity: { id: 23 }, registry: { effects } });
  return { bot, client };
}

test("witch1: the watch keeps the bot's last harm that names no one: a poison tick, a weakness gained; not a named hit, not another's, not a healing effect", () => {
  assert.deepEqual([...HARMFUL_EFFECTS].sort(), ["Poison", "Slowness", "Weakness", "Wither"]);
  const { bot, client } = fakeBot();
  watchUnnamedHarm(bot);
  watchUnnamedHarm(bot);
  assert.equal(unnamedHarmAgo(bot), null);
  // A zombie's blow (named), a hurt of another entity, a healing effect: nothing.
  client.emit("damage_event", { entityId: 23, sourceTypeId: DAMAGE_TYPES.indexOf("mob_attack"), sourceCauseId: 21321 });
  client.emit("damage_event", { entityId: 21198, sourceTypeId: MAGIC_TYPE_ID, sourceCauseId: 0 });
  (bot as unknown as EventEmitter).emit("entityEffect", { id: 23 }, { id: 10 });
  (bot as unknown as EventEmitter).emit("entityEffect", { id: 21198 }, { id: 18 });
  assert.equal(unnamedHarmAgo(bot), null);
  // The run's poison tick (magic, cause 0).
  const t = Date.now();
  client.emit("damage_event", { entityId: 23, sourceTypeId: MAGIC_TYPE_ID, sourceCauseId: 0 });
  const ago = unnamedHarmAgo(bot, t + 700);
  assert.ok(ago !== null && ago >= 690 && ago <= 750, `ago ${ago}`);
  // Its weakness gained (no damage at all).
  const { bot: bot2 } = fakeBot();
  watchUnnamedHarm(bot2);
  (bot2 as unknown as EventEmitter).emit("entityEffect", { id: 23 }, { id: 17 });
  assert.ok((unnamedHarmAgo(bot2) ?? Infinity) < 100);
  // A death forgets it.
  (bot2 as unknown as EventEmitter).emit("death");
  assert.equal(unnamedHarmAgo(bot2), null);
});
