// Round golem1 (docs/phases/golem1.md): which golems the reflexes let be, and that it is so in the mode alone.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { DEEP_DARK, IRON_GOLEM } from "../core/taskModes";
import { golemFight, golemIronKept, golemLetBe, golemPhaseKnobs, holdHole, isOwnGolem, noteOwnGolem, setFoughtGolem } from "./golemPhase";
import { setTaskModes } from "./taskMode";
import { isProvoked, provoke } from "./threats";

afterEach(() => void (golemPhaseKnobs.letBe = true));

const golem = (id: number): Entity => ({ id, name: "iron_golem", type: "mob", position: { x: 0, y: 64, z: 0, distanceTo: () => 0 }, metadata: [] }) as unknown as Entity;
const newBot = (): Bot => Object.assign(new EventEmitter(), { entities: {} }) as unknown as Bot;

test("golem1: with no mode a struck golem is provoked as before, the bot's own too", () => {
  const bot = newBot();
  noteOwnGolem(bot, 1);
  setFoughtGolem(bot, 2);
  for (const id of [1, 2]) {
    provoke(bot, golem(id));
    assert.equal(isProvoked(bot, golem(id)), true);
  }
  setTaskModes(bot, [DEEP_DARK]);
  assert.equal(isProvoked(bot, golem(1)), true, "another mode changes nothing");
});

test("golem1: in the mode the bot's own golem and the one fought now are let be, every other is as ever", () => {
  const bot = newBot();
  setTaskModes(bot, [IRON_GOLEM]);
  noteOwnGolem(bot, 1);
  setFoughtGolem(bot, 2);
  for (const id of [1, 2, 3]) provoke(bot, golem(id));
  assert.deepEqual([1, 2, 3].map((id) => isProvoked(bot, golem(id))), [false, false, true]);
  setFoughtGolem(bot, null);
  assert.equal(isProvoked(bot, golem(2)), true, "run from again once the call is over");
  assert.equal(isOwnGolem(bot, 1), true);
  assert.equal(golemLetBe(bot, { id: 1, name: "zombie" }), false);
  golemPhaseKnobs.letBe = false;
  assert.equal(isProvoked(bot, golem(1)), true, "the line");
  setTaskModes(bot, []);
});

test("golem1b: the hole a call ended in, the golem's iron, both in the mode alone", () => {
  const bot = { entity: { position: { x: 5.5, y: 60, z: 7.5 } }, entities: {} as Record<number, unknown> };
  const golem = { id: 9, name: "iron_golem" };
  setTaskModes(bot, [IRON_GOLEM]);
  holdHole(bot, 9, { x: 5, y: 60, z: 7 });
  assert.equal(golemLetBe(bot, golem), true, "let be while the bot stands in the hole");
  assert.equal(golemLetBe(bot, { id: 10, name: "iron_golem" }), false, "another golem is not");
  assert.equal(golemFight(bot), true);
  bot.entity.position.y = 62;
  assert.equal(golemLetBe(bot, golem), false, "out of the hole it is run from");
  assert.equal(golemFight(bot), false);
  assert.equal(golemIronKept(bot, { iron_ingot: 40 }), 36);
  assert.equal(golemIronKept(bot, { iron_ingot: 20, iron_block: 1 }), 20);
  assert.equal(golemIronKept(bot, { iron_ingot: 20, iron_block: 4 }), 0);
  noteOwnGolem(bot, 11);
  bot.entities[11] = {};
  assert.equal(golemIronKept(bot, { iron_ingot: 40 }), 0, "the golem stands");
  setTaskModes(bot, []);
  bot.entities = {};
  bot.entity.position.y = 60;
  assert.equal(golemIronKept(bot, { iron_ingot: 40 }), 0);
  assert.equal(golemLetBe(bot, golem), false);
  assert.equal(golemFight(bot), false);
});
