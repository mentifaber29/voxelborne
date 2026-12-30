// w16: a door is a way (doorWalk.ts). The pure parts: which doors a hand opens, which cells a walk comes to next.
// The walk through a door needs a server (doorWalk.itest.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { EventEmitter } from "node:events";
import { cellsAhead, doneWithDoor, doorCellUnder, doorWalkKnobs, isOpenTrapdoor, noteAtDoor, openDoorsOnTheWay, opensByHand, plainDoorNodes, standsOpen, trapdoorsAsTheyStand, type OpenedDoor } from "./doorWalk";

test("a hand opens every door but the iron one and every fence gate; a trapdoor is no way of a walk", () => {
  for (const name of ["oak_door", "birch_door", "crimson_door", "copper_door", "birch_fence_gate", "bamboo_fence_gate"]) assert.equal(opensByHand(name), true, name);
  for (const name of ["iron_door", "birch_trapdoor", "iron_trapdoor", "birch_fence", "birch_planks", "door"]) assert.equal(opensByHand(name), false, name);
});

test("a door stands open by its block state", () => {
  assert.equal(standsOpen({ getProperties: () => ({ open: true, half: "lower" }) }), true);
  assert.equal(standsOpen({ getProperties: () => ({ open: false }) }), false);
  assert.equal(standsOpen({ getProperties: () => ({ open: "true" }) }), true);
  assert.equal(standsOpen({ getProperties: () => ({}) }), false);
});

test("the cells a walking bot comes to next: its own and up to one and a half ahead, feet and head", () => {
  // Looking south (yaw pi): +z.
  const south = cellsAhead({ x: 10.5, y: 64, z: 20.5 }, Math.PI).map((c) => `${c.x},${c.y},${c.z}`);
  assert.deepEqual(south, ["10,64,20", "10,65,20", "10,64,21", "10,65,21", "10,64,22", "10,65,22"]);
  // Looking north (yaw 0): -z.
  assert.ok(cellsAhead({ x: 10.5, y: 64, z: 20.5 }, 0).some((c) => c.z === 19));
  // Looking east (yaw -pi/2): +x.
  assert.ok(cellsAhead({ x: 10.5, y: 64, z: 20.5 }, -Math.PI / 2).some((c) => c.x === 11 && c.y === 64));
});

test("w24: a trapdoor that stands open is nothing to stand on or to walk into, and none is broken for a way; shut, it is as it was", () => {
  const trapdoor = (open: boolean) => ({ name: "birch_trapdoor", type: 7, safe: false, physical: true, openable: false, getProperties: () => ({ open, half: "bottom", facing: "north" }) });
  assert.equal(isOpenTrapdoor(trapdoor(true)), true);
  assert.equal(isOpenTrapdoor(trapdoor(false)), false);
  assert.equal(isOpenTrapdoor({ name: "birch_door", getProperties: () => ({ open: true }) }), false, "a door is a way, not this");
  assert.equal(isOpenTrapdoor(null), false);
  // On a plan's movements: what the plugin took for a block to stand on.
  const cells: Record<string, ReturnType<typeof trapdoor> | { name: string; type: number; safe: boolean; physical: boolean; openable: boolean }> = {
    open: trapdoor(true),
    shut: trapdoor(false),
    stone: { name: "stone", type: 1, safe: false, physical: true, openable: false }
  };
  const movements = { getBlock: (pos: unknown) => ({ ...cells[String(pos)] }), exclusionAreasBreak: [] as Array<(b: { type?: number }) => number> };
  trapdoorsAsTheyStand({ registry: { blocksArray: [{ name: "birch_trapdoor", id: 7 }, { name: "stone", id: 1 }] } } as never, movements as never);
  const get = movements.getBlock as unknown as (pos: unknown, dx: number, dy: number, dz: number) => { physical: boolean; safe: boolean };
  assert.deepEqual([get("open", 0, 0, 0).physical, get("open", 0, 0, 0).safe], [false, false], "holds nothing up, and is no cell to walk into");
  assert.deepEqual([get("shut", 0, 0, 0).physical, get("shut", 0, 0, 0).safe], [true, false], "a shut one is the floor or lid it was");
  assert.equal(get("stone", 0, 0, 0).physical, true);
  assert.deepEqual([movements.exclusionAreasBreak[0]({ type: 7 }), movements.exclusionAreasBreak[0]({ type: 1 })], [100, 0], "no trapdoor is dug for a way");
});

test("merge-build: a plan's node the plugin set on a door's plate stands in the middle of the door's cell at its floor; every other node as it was", () => {
  // The net mender's door at (8202, 201, 8203), the ground before it one lower: the lower half, the upper half over it.
  const world = new Map<string, { name: string; getProperties: () => Record<string, string | boolean> }>([
    ["8202,201,8203", { name: "birch_door", getProperties: () => ({ half: "lower", open: true }) }],
    ["8202,202,8203", { name: "birch_door", getProperties: () => ({ half: "upper", open: true }) }],
    ["8210,201,8203", { name: "iron_door", getProperties: () => ({ half: "lower", open: false }) }],
    ["8214,201,8203", { name: "birch_fence_gate", getProperties: () => ({ open: false }) }],
    ["8202,200,8204", { name: "oak_planks", getProperties: () => ({}) }]
  ]);
  const blockAt = (c: Vec3) => world.get(`${c.x},${c.y},${c.z}`) ?? null;
  // The plugin's node for the door standing open (on the plate, 0.2 toward it) and for the door shut (z toward the plate).
  assert.deepEqual(doorCellUnder({ x: 8202.703125, y: 202, z: 8203.5 }, blockAt), new Vec3(8202, 201, 8203));
  assert.deepEqual(doorCellUnder({ x: 8202.5, y: 202, z: 8203.296875 }, blockAt), new Vec3(8202, 201, 8203));
  // No node of a door's cell: the floor behind it, a node over the upper half, one on an iron door or a gate, a node in the air.
  assert.equal(doorCellUnder({ x: 8202.5, y: 201, z: 8204.5 }, blockAt), null);
  assert.equal(doorCellUnder({ x: 8202.5, y: 203, z: 8203.5 }, blockAt), null);
  assert.equal(doorCellUnder({ x: 8210.5, y: 202, z: 8203.5 }, blockAt), null);
  assert.equal(doorCellUnder({ x: 8214.5, y: 202, z: 8203.5 }, blockAt), null);
  assert.equal(doorCellUnder({ x: 8214.5, y: 202.5, z: 8203.5 }, blockAt), null);
  assert.equal(doorCellUnder({ x: 8300.5, y: 202, z: 8203.5 }, blockAt), null);
  const path = [
    { x: 8202.5, y: 200, z: 8202.5 },
    { x: 8202.703125, y: 202, z: 8203.5 },
    { x: 8202.5, y: 201, z: 8204.5 }
  ];
  assert.equal(plainDoorNodes(path, blockAt), 1);
  assert.deepEqual(path, [
    { x: 8202.5, y: 200, z: 8202.5 },
    { x: 8202.5, y: 201, z: 8203.5 },
    { x: 8202.5, y: 201, z: 8204.5 }
  ]);
  // Made plain once, a node is no door node any more: a second pass changes nothing.
  assert.equal(plainDoorNodes(path, blockAt), 0);
});

const DOOR = new Vec3(0, 64, 4);
const openedDoor = (): OpenedDoor => ({ cell: DOOR, nearest: Infinity, entered: false, stillSince: null });
/** The bot noted at each z in turn (x in the door's column), the door's distance at the last. */
function at(door: OpenedDoor, zs: number[], walking = true, from = 0): number {
  zs.forEach((z, i) => noteAtDoor(door, { x: 0.5, y: 64, z }, walking, from + i * 50));
  return Math.abs(zs[zs.length - 1] - 4.5);
}

test("door3: a door opened is done with behind the bot, not before it", () => {
  const coming = openedDoor();
  assert.equal(doneWithDoor(coming, at(coming, [2.4, 2.6, 2.8]), 100), false, "1.7 before it and coming: left open");
  assert.equal(doneWithDoor(coming, at(coming, [3.2, 3.9, 4.3, 5.1, 6.2]), 350), true, "through it and 1.7 past");
  const turned = openedDoor();
  assert.equal(doneWithDoor(turned, at(turned, [2.4, 2.9, 2.4]), 100), false, "half a block back is no turning away");
  assert.equal(doneWithDoor(turned, at(turned, [1.8]), 150), true, "a block farther than it was: gone elsewhere");
  const stays = openedDoor();
  assert.equal(doneWithDoor(stays, at(stays, [2.5, 2.5], false), 1000), false);
  assert.equal(doneWithDoor(stays, 2, 2100), true, "two seconds before it: staying");
  at(stays, [2.6], true, 2200);
  assert.equal(doneWithDoor(stays, 1.9, 2250), false, "it goes on: open for it");
});

/** A bot walking toward +z at the door, its ticks and the server's answers by hand. */
function walker(half: { upperLate?: boolean } = {}) {
  const state = { lower: false, upper: false };
  const clicks: string[] = [];
  const bot = Object.assign(new EventEmitter(), {
    entity: { position: new Vec3(0.5, 64, 2.7), yaw: Math.PI },
    controlState: { forward: true },
    blockAt: (p: Vec3) => {
      const which = p.x === 0 && p.z === 4 ? (p.y === 64 ? "lower" : p.y === 65 ? "upper" : null) : null;
      return which ? { name: "oak_door", position: p, getProperties: () => ({ half: which, open: state[which] }) } : { name: "air", position: p, getProperties: () => ({}) };
    },
    activateBlock: async (b: { position: Vec3 }) => {
      clicks.push(b.position.y === 64 ? "lower" : "upper");
      state.lower = !state.lower;
      if (!half.upperLate) state.upper = state.lower;
    }
  });
  openDoorsOnTheWay(bot as never);
  return { bot, state, clicks };
}

test("door3: a door whose upper half shows its new state late is not clicked shut", async (t) => {
  for (const on of [false, true]) {
    doorWalkKnobs.shutThrough = on;
    t.after(() => void (doorWalkKnobs.shutThrough = true));
    const w = walker({ upperLate: true });
    w.bot.emit("physicsTick");
    await new Promise((r) => setTimeout(r, 320));
    assert.equal(w.state.lower, true);
    w.bot.entity.position = new Vec3(0.5, 64, 3.3);
    w.bot.emit("physicsTick");
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(w.clicks, on ? ["lower"] : ["lower", "upper"], on ? "fix" : "line");
    assert.equal(w.state.lower, on);
  }
});
