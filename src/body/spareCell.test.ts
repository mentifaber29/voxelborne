// Round 26c (docs/phases/26c.md): the walls leave a calm mob to spare in their cell (spareCell.ts): z26c's break-off struck the calm
// zombified piglin in its east cell with the netherrack, and its group killed the bot.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { leftInCell, spareCellKnobs, spareInCell } from "./spareCell";
import { provoke } from "./threats";

let nextId = 300;
function mob(name: string, type = "mob"): Entity {
  return { id: nextId++, name, type, position: new Vec3(1.5, 64, 0.5), width: 0.6, height: 1.95, isValid: true } as unknown as Entity;
}

function fakeBot(others: Entity[], helmet?: string): Bot {
  const slots: Array<{ name: string } | null> = new Array(46).fill(null);
  if (helmet) slots[5] = { name: helmet };
  const self = { id: 1, name: "player", type: "player", position: new Vec3(0.5, 64, 0.5), height: 1.8, width: 0.6 };
  return { entity: self, entities: Object.fromEntries([[1, self], ...others.map((e) => [e.id, e])]), inventory: { slots, items: () => [] } } as unknown as Bot;
}

test("26c leftInCell: only a mob to spare that is not hostile, and only with the knob", () => {
  assert.equal(leftInCell({ on: true, spare: true, hostile: false }), true, "a calm one to spare: left");
  assert.equal(leftInCell({ on: true, spare: true, hostile: true }), false, "an angry one: struck out (8n)");
  assert.equal(leftInCell({ on: true, spare: false, hostile: false }), false, "not of a kind to spare");
  assert.equal(leftInCell({ on: true, spare: false, hostile: true }), false, "a hostile: struck out");
  assert.equal(leftInCell({ on: false, spare: true, hostile: false }), false, "the line 94a8e02d: every mob struck out");
});

test("26c spareInCell: z26c's calm zombified piglin left; angry ones, hostiles and a piglin without gold struck out as before", () => {
  const zp = mob("zombified_piglin", "hostile");
  const angry = mob("zombified_piglin", "hostile");
  const zombie = mob("zombie", "hostile");
  const blaze = mob("blaze", "hostile");
  const piglin = mob("piglin", "hostile");
  const enderman = mob("enderman", "hostile");
  const golem = mob("iron_golem");
  const bare = fakeBot([zp, angry, zombie, blaze, piglin, enderman, golem]);
  provoke(bare, angry);
  // provoke's group anger (threats.ts GROUP_ANGER) takes every zombified piglin within 24 on that bot: the calm one read on another.
  const gold = fakeBot([zp, piglin], "golden_helmet");
  assert.equal(spareInCell(gold, zp), true, "the calm zombified piglin in z26c's east cell: left");
  assert.equal(spareInCell(gold, piglin), true, "a calm piglin, gold worn: left");
  assert.equal(spareInCell(bare, piglin), false, "a piglin without gold worn is hostile: struck out");
  assert.equal(spareInCell(bare, angry), false, "a provoked zombified piglin is hostile: struck out");
  assert.equal(spareInCell(bare, zombie), false, "a zombie: struck out");
  assert.equal(spareInCell(bare, blaze), false, "a blaze (z26c's south cell): struck out");
  assert.equal(spareInCell(bare, enderman), true, "a calm enderman: left");
  assert.equal(spareInCell(bare, golem), true, "an iron golem: left");
  const was = spareCellKnobs.walls;
  spareCellKnobs.walls = false;
  try {
    assert.equal(spareInCell(gold, zp), false, "the line: struck out");
  } finally {
    spareCellKnobs.walls = was;
  }
});
