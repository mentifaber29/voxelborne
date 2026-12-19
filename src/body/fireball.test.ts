// The dragon's fireball (4p): its flight by the measured speeds, when one is coming at the bot, and
// where the bot steps aside to.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { fireballComing, flown, forgetFireballs, nearestOnLine, secondsToGo, stepAsideCells } from "./fireball";

const block = (name: string): Block => ({ name, boundingBox: name === "air" ? "empty" : "block", getProperties: () => ({}) }) as unknown as Block;

/** Flat end stone at y 63 (stand at 64) from x -20 to 20, z -20 to 20; the void beyond; `pillar` stands the bot on a 1x1 pillar at y 70. */
function island(options: { pillar?: boolean; edgeAtX?: number } = {}): (p: Vec3) => Block {
  return (p: Vec3) => {
    if (options.pillar) return block(p.x === 0 && p.z === 0 && p.y <= 69 ? "end_stone" : "air");
    const edge = options.edgeAtX ?? 20;
    if (Math.abs(p.z) > 20 || p.x > edge || p.x < -20) return block("air");
    return block(p.y <= 63 ? "end_stone" : "air");
  };
}

function botAt(world: (p: Vec3) => Block, feet: Vec3, entities: Record<number, object> = {}): Bot {
  return { entity: { position: feet, velocity: new Vec3(0, 0, 0) }, blockAt: world, entities, on: () => undefined } as unknown as Bot;
}

test("the flight by the measured speeds: from 57 away about 2.3 s, as fireball.itest measured", () => {
  assert.ok(Math.abs(flown(20) - 14.8) < 0.5, `${flown(20)}`);
  const t = secondsToGo(0, 57);
  assert.ok(t > 2.1 && t < 2.5, `${t}`);
  // A fireball a second old has picked up speed: the last 20 in under a second.
  assert.ok(secondsToGo(1, 20) < 1);
  const n = nearestOnLine(new Vec3(0, 10, 0), new Vec3(1, 0, 0), new Vec3(5, 10, 2));
  assert.deepEqual([n.point.x, n.point.y, n.point.z, n.distance, n.along], [5, 10, 0, 2, 5]);
});

test("a fireball coming at the bot is a threat; one whose line passes 6 aside is not; one with no velocity yet is taken as aimed at the bot", () => {
  const world = island();
  const feet = new Vec3(0.5, 64, 0.5);
  const at = (pos: Vec3, vel: Vec3): Record<number, object> => ({ 5: { id: 5, name: "dragon_fireball", position: pos, velocity: vel } });
  const coming = botAt(world, feet, at(new Vec3(-40.5, 79, 0.5), new Vec3(0.1, -0.035, 0)));
  forgetFireballs(coming);
  const t = fireballComing(coming);
  assert.ok(t, "a threat");
  assert.ok(t!.eta > 1 && t!.eta < 2.5, `${t!.eta}`);
  const aside = botAt(world, feet, at(new Vec3(-40.5, 65, 6.5), new Vec3(0.1, 0, 0)));
  forgetFireballs(aside);
  assert.equal(fireballComing(aside), null);
  const still = botAt(world, feet, at(new Vec3(-30.5, 80, 0.5), new Vec3(0, 0, 0)));
  forgetFireballs(still);
  assert.ok(fireballComing(still), "no velocity yet: aimed at the bot");
});

test("stepping aside: off the line on open ground; never over the island's edge; none on a pillar's top", () => {
  const feet = new Vec3(0.5, 64, 0.5);
  const line = new Vec3(1, 0, 0);
  const cells = stepAsideCells(botAt(island(), feet), feet, 4.2, line, []);
  assert.ok(cells.length > 0);
  // The first is across the line (z), not along it.
  assert.ok(Math.abs(cells[0].z) >= 3 && Math.abs(cells[0].x) <= 2, JSON.stringify(cells[0]));
  // The edge 2 east of the bot: nothing past it.
  const near = stepAsideCells(botAt(island({ edgeAtX: 2 }), feet), feet, 4.2, line, []);
  assert.ok(near.every((c) => c.x <= 2), JSON.stringify(near));
  assert.deepEqual(stepAsideCells(botAt(island({ pillar: true }), new Vec3(0.5, 70, 0.5)), new Vec3(0.5, 70, 0.5), 4.2, line, []), []);
  // With nowhere to step, no threat is reported (the program goes on).
  const ball = { 5: { id: 5, name: "dragon_fireball", position: new Vec3(-20.5, 80, 0.5), velocity: new Vec3(0.1, -0.05, 0) } };
  const top = botAt(island({ pillar: true }), new Vec3(0.5, 70, 0.5), ball);
  forgetFireballs(top);
  assert.equal(fireballComing(top), null);
});

test("stepping aside keeps out of a cloud there", () => {
  const feet = new Vec3(0.5, 64, 0.5);
  const cloud = { id: 9, position: new Vec3(0.5, 64, 5.5), radius: 3, growth: 0 };
  const cells = stepAsideCells(botAt(island(), feet), feet, 4.2, new Vec3(1, 0, 0), [cloud]);
  assert.ok(cells.length > 0 && cells.every((c) => Math.hypot(c.x + 0.5 - 0.5, c.z + 0.5 - 5.5) > 3), JSON.stringify(cells.slice(0, 3)));
});

test("stepping aside off a ledge: down 3 is a way (a player drops 3 unhurt), down 4 is not", () => {
  const feetAt = (height: number) => (p: Vec3): Block => {
    // A 3x3 plateau `height` above the ground (end stone up to 60, the feet at 61 round it).
    const top = Math.abs(p.x) <= 1 && Math.abs(p.z) <= 1 ? 60 + height : 60;
    return block(Math.abs(p.x) <= 20 && Math.abs(p.z) <= 20 && p.y <= top ? "end_stone" : "air");
  };
  const line = new Vec3(1, 0, 0);
  const three = new Vec3(0.5, 64, 0.5);
  const down3 = stepAsideCells(botAt(feetAt(3), three), three, 4.2, line, []);
  assert.ok(down3.length > 0 && down3.every((c) => c.y === 61), JSON.stringify(down3.slice(0, 3)));
  const four = new Vec3(0.5, 65, 0.5);
  assert.deepEqual(stepAsideCells(botAt(feetAt(4), four), four, 4.2, line, []), []);
});

test("the fresh-cloud exit's ways: on level open ground only, not along a bridge a block wide", () => {
  const feet = new Vec3(0.5, 64, 0.5);
  const line = new Vec3(1, 0, 0);
  assert.ok(stepAsideCells(botAt(island(), feet), feet, 4.2, null, [], { levelAndWide: true }).length > 0, "open ground");
  // A bridge a block wide along x at z 0, the void to each side.
  const bridge = (p: Vec3): Block => block(p.z === 0 && Math.abs(p.x) <= 20 && p.y <= 63 && p.y >= 63 ? "end_stone" : "air");
  assert.deepEqual(stepAsideCells(botAt(bridge, feet), feet, 4.2, null, [], { levelAndWide: true }), []);
  // The dodge itself may go along it.
  assert.ok(stepAsideCells(botAt(bridge, feet), feet, 4.2, line, []).length > 0);
});
