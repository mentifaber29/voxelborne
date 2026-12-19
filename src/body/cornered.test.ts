// Round 6a: where the low-health branch closes a one-wide passage toward the mobs instead of the flight
// back through them (corneredBy): the foot of a digDown stair with zombies on the stair behind.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { EntityInfo } from "./observe";
import { corneredBy } from "./reflexes";

/** A world of stone with open cells; the bot's feet at (0, 0, 0). */
function botIn(openCells: Array<[number, number, number]>, mobs: Array<{ id: number; name: string; at: [number, number, number]; held?: string }>): { bot: Bot; hostiles: EntityInfo[] } {
  const open = new Set(openCells.map((c) => c.join(",")));
  const entities: Record<number, unknown> = {};
  for (const m of mobs) entities[m.id] = { id: m.id, name: m.name, position: new Vec3(...m.at), heldItem: m.held ? { name: m.held } : null };
  const bot = {
    entity: { position: new Vec3(0.5, 0, 0.5) },
    entities,
    blockAt: (p: Vec3) => ({ boundingBox: open.has(`${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`) ? "empty" : "block" })
  } as unknown as Bot;
  const hostiles = mobs.map((m) => ({ id: m.id, name: m.name, kind: "hostile", position: { x: m.at[0], y: m.at[1], z: m.at[2] }, distance: Math.round(Math.hypot(m.at[0] - 0.5, m.at[1], m.at[2] - 0.5) * 10) / 10 }) as EntityInfo);
  return { bot, hostiles };
}

/** The foot of a stair going north (-z): the bot's cell and head, the step behind (z +1) one up, two more up behind it. */
const STAIR: Array<[number, number, number]> = [[0, 0, 0], [0, 1, 0], [0, 2, 0], [0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 2, 2], [0, 3, 2], [0, 4, 2]];

test("the foot of a digDown stair, a zombie on the step behind: cornered (the only way out leads through it)", () => {
  const { bot, hostiles } = botIn(STAIR, [{ id: 1, name: "zombie", at: [0.5, 1, 1.5] }, { id: 2, name: "zombie", at: [0.5, 2, 2.5] }]);
  assert.equal(corneredBy(bot, hostiles), "in a one-wide passage with its only way out through 2 zombie");
});

test("not cornered: the step ahead dug (a way out with no mob in it), no mob in the way, a shooter or a wither skeleton among them, open ground", () => {
  const ahead = botIn([...STAIR, [0, 0, -1], [0, 1, -1]], [{ id: 1, name: "zombie", at: [0.5, 1, 1.5] }]);
  assert.equal(corneredBy(ahead.bot, ahead.hostiles), null, "the way ahead is open");
  const far = botIn(STAIR, [{ id: 1, name: "zombie", at: [0.5, 4, 6.5] }]);
  assert.equal(corneredBy(far.bot, far.hostiles), null, "the zombie is not in the way yet");
  const skeleton = botIn(STAIR, [{ id: 1, name: "zombie", at: [0.5, 1, 1.5] }, { id: 2, name: "skeleton", at: [0.5, 2, 2.5] }]);
  assert.equal(corneredBy(skeleton.bot, skeleton.hostiles), null, "a shooter: the usual rules");
  const wither = botIn(STAIR, [{ id: 1, name: "wither_skeleton", at: [0.5, 1, 1.5], held: "stone_sword" }]);
  assert.equal(corneredBy(wither.bot, wither.hostiles), null, "the shield rule's mob: the usual rules");
  const cells: Array<[number, number, number]> = [];
  for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) for (const y of [0, 1, 2]) cells.push([x, y, z]);
  const field = botIn(cells, [{ id: 1, name: "zombie", at: [0.5, 0, 1.5] }]);
  assert.equal(corneredBy(field.bot, field.hostiles), null, "open ground");
});

test("a one-wide tunnel with zombies at both ends is cornered; with one end free it is not", () => {
  const tunnel: Array<[number, number, number]> = [];
  for (let z = -4; z <= 4; z++) tunnel.push([0, 0, z], [0, 1, z]);
  const both = botIn(tunnel, [{ id: 1, name: "zombie", at: [0.5, 0, 2.5] }, { id: 2, name: "husk", at: [0.5, 0, -1.5] }]);
  assert.equal(corneredBy(both.bot, both.hostiles), "in a one-wide passage with its only way out through 2 zombie, husk");
  const one = botIn(tunnel, [{ id: 1, name: "zombie", at: [0.5, 0, 2.5] }]);
  assert.equal(corneredBy(one.bot, one.hostiles), null);
});
