// Round mount2 (steer.ts, horseRoute.ts, horseRide.ts, mount.ts; docs/phases/mount2.md): from the first seat the bot rows
// a boat and rides a saddled horse. The pure halves: what is steered, the lines the model reads, the horse's way over a
// world made up in memory, the keys of a tick, and the horse's physics on that world (its speed, its step).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { ActionContext } from "./context";
import { horseKeys, horsePhysics, horseSpeed, horseState, turnTo } from "./horseRide";
import { HORSE_BOX, HorseWorld, horseRoute, horseStand } from "./horseRoute";
import { mountKnobs, offSeatFirst, ridingFact, ridingLine, saddled, steerKind } from "./mount";
import { shortOfIt } from "./steer";

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("minecraft-data")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
/* eslint-enable @typescript-eslint/no-require-imports */

const FLOOR = 63;
/** A world of stone up to y 63 from -40 to 40, with what a test sets on it. */
function land(): { at: (p: Vec3) => Block | null; set: (x: number, y: number, z: number, name: string) => void } {
  const w = new WorldFor(null).sync;
  for (let cx = -3; cx < 3; cx++) for (let cz = -3; cz < 3; cz++) w.setColumn(cx, cz, new ChunkFor({ minY: -64, worldHeight: 384 }));
  const stone = registry.blocksByName.stone.defaultState;
  for (let x = -40; x < 40; x++) for (let z = -40; z < 40; z++) for (let y = FLOOR - 3; y <= FLOOR; y++) w.setBlockStateId(new Vec3(x, y, z), stone);
  return {
    at: (p) => w.getBlock(p) as Block | null,
    set: (x, y, z, name) => w.setBlockStateId(new Vec3(x, y, z), registry.blocksByName[name].defaultState)
  };
}
const FEET = FLOOR + 1;
const from = { x: 0.5, y: FEET, z: 0.5 };

test("mount2: what the first rider's client moves: a boat afloat, a saddled horse and its kin; nothing from a second seat", () => {
  assert.equal(steerKind("oak_boat", true, false, true), "row");
  assert.equal(steerKind("bamboo_raft", true, false, true), "row");
  assert.equal(steerKind("oak_boat", true, false, false), null, "a boat on land");
  assert.equal(steerKind("oak_boat", false, false, true), null, "a second seat");
  assert.equal(steerKind("horse", true, true, false), "ride");
  assert.equal(steerKind("donkey", true, true, false), "ride");
  assert.equal(steerKind("mule", true, true, false), "ride");
  for (const name of ["skeleton_horse", "zombie_horse"]) assert.equal(steerKind(name, true, true, false), null, `${name}: not tried, not steered`);
  assert.equal(steerKind("horse", true, false, false), null, "a bare horse walks by itself");
  assert.equal(steerKind("horse", false, true, false), null);
  for (const name of ["minecart", "pig", "camel", "llama", "strider"]) assert.equal(steerKind(name, true, true, true), null, name);
  assert.equal(saddled({ equipment: [null, null, null, null, null, null, null, { name: "saddle" }] } as unknown as Entity), true);
  assert.equal(saddled({ equipment: [] } as unknown as Entity), false);
  assert.equal(saddled({} as unknown as Entity), false);
});

test("mount2: the seat's lines say what mc.goTo does from it, word for word; the ones of mount1 stay", () => {
  assert.equal(
    ridingLine({ vehicle: "oak_boat", id: 7, with: [], first: true, steer: "row" }),
    "Riding: oak_boat (entity 7); you have its first seat: mc.goTo(place) rows it there over the water, and you stay in it. mc.dismount() gets off; so does every action but goTo, wait, eat, equip and chat."
  );
  assert.equal(
    ridingLine({ vehicle: "horse", id: 9, with: [], first: true, steer: "ride" }),
    "Riding: horse (entity 9); you have its first seat and it is saddled: mc.goTo(place) rides it there, and you stay on it. mc.dismount() gets off; so does every action but goTo, wait, eat, equip and chat."
  );
  assert.equal(
    ridingLine({ vehicle: "horse", id: 9, with: [], first: true }),
    // mount4: why a bare horse is not steered, and what mends it.
    "Riding: horse (entity 9); you have its first seat and cannot steer: it carries no saddle and moves only by itself (mc.mount(9) puts a saddle you carry on it once it is tame). mc.dismount() gets off; so does every action but wait, eat, equip and chat."
  );
  assert.equal(
    ridingLine({ vehicle: "oak_boat", id: 7, with: ["Ada"], first: false }),
    "Riding: oak_boat (entity 7) with Ada; Ada has its first seat; you ride along. mc.dismount() gets off; so does every action but wait, eat, equip and chat."
  );
  assert.equal(ridingFact({ vehicle: "oak_boat", id: 7, with: ["Ada"], first: true, steer: "row" }), "you sit in or on the oak_boat (entity 7) with Ada; you have the first seat and row it where you go");
  assert.equal(ridingFact({ vehicle: "horse", id: 9, with: [], first: true, steer: "ride" }), "you sit in or on the horse (entity 9); it is saddled and you ride it where you go");
  assert.equal(ridingFact({ vehicle: "horse", id: 9, with: [], first: true }), "you sit in or on the horse (entity 9); it carries no saddle, so nobody steers it (you cannot)");
});

test("mount2: a ride that ends short of its place says how far it got, what stops it and that the bot is still on it", () => {
  assert.deepEqual(shortOfIt("row", "oak_boat", { rode: 14.2, left: 9, outcome: "landed", landing: { x: 10, y: 64, z: -3 } }), {
    code: "unreachable",
    message: "rowed the oak_boat 14.2 blocks to the bank at (10, 64, -3), 9 blocks short of the place, which is not on this water. You are still in the boat and look at the land: mc.dismount() sets you onto it, then mc.goTo walks on"
  });
  assert.equal(shortOfIt("row", "oak_boat", { rode: 3, left: 20, outcome: "blocked" }).message, "rowed the oak_boat 3 blocks; 20 blocks short of the place the water ends for a boat (it is 1.4 wide), with no bank to land at. You are still in it: mc.dismount() to go on on foot");
  assert.deepEqual(shortOfIt("ride", "horse", { rode: 31.5, left: 12.4, outcome: "no_way", stoppedBy: "water (a ridden horse's way goes over dry ground only)" }), {
    code: "unreachable",
    message:
      "rode the horse 31.5 blocks; its way ends 12.4 blocks short of the place: water (a ridden horse's way goes over dry ground only). A ridden horse takes dry ground and steps of one block, this one jumps no higher, and it needs room over its rider. You are still on it: mc.dismount() to go on on foot, or ride to another place"
  });
  assert.equal(shortOfIt("ride", "horse", { rode: 5, left: 40, outcome: "out" }).code, "failed");
  assert.match(shortOfIt("ride", "horse", { rode: 5, left: 40, outcome: "out" }).message, /the game took you off it/);
  assert.equal(shortOfIt("ride", "horse", { rode: 80, left: 40, outcome: "time" }).code, "timeout");
});

test("mount2: where a horse stands: on the highest ground under its box, with room for it and its rider", () => {
  const w = land();
  const stand = (x: number, z: number, ref = FEET): ReturnType<typeof horseStand> => horseStand(new HorseWorld(w.at), x, z, ref);
  assert.deepEqual(stand(0, 0), { h: FEET });
  // A block beside its middle column: it stands on that block's edge, a step up.
  w.set(1, FEET, 0, "stone");
  assert.deepEqual(stand(0, 0), { h: FEET + 1 });
  // Two blocks: a wall, beside it and under it.
  w.set(1, FEET + 1, 0, "stone");
  assert.equal((stand(0, 0) as { why: string }).why, "a rise of more than 1 block (stone)");
  assert.equal((stand(1, 0) as { why: string }).why, "a rise of more than 1 block (stone)");
  // A slab is half a step.
  w.set(5, FEET, 5, "stone_slab");
  assert.deepEqual(stand(5, 5), { h: FEET + 0.5 });
  // A roof three cells over the ground leaves room; one two cells over it does not, unless it is leaves.
  w.set(10, FEET + 3, 10, "stone");
  assert.deepEqual(stand(10, 10), { h: FEET });
  w.set(10, FEET + 2, 10, "stone");
  assert.match((stand(10, 10) as { why: string }).why, /no room for the rider under the stone/);
  w.set(10, FEET + 2, 10, "oak_leaves");
  assert.deepEqual(stand(10, 10), { h: FEET });
  // Over a column beside it the roof may be at the horse's back.
  w.set(14, FEET + 2, 10, "stone");
  assert.deepEqual(stand(15, 10), { h: FEET });
  w.set(14, FEET + 1, 10, "stone");
  assert.equal((stand(15, 10) as { why: string }).why, "a stone in the way over the ground");
  // Water, and what burns, beside it or under it.
  w.set(20, FLOOR, 20, "water");
  assert.match((stand(20, 20) as { why: string }).why, /water/);
  assert.match((stand(21, 20) as { why: string }).why, /water/);
  assert.deepEqual(stand(22, 20), { h: FEET });
  w.set(25, FLOOR, 25, "magma_block");
  assert.match((stand(25, 25) as { why: string }).why, /magma_block there/);
  // A drop: two blocks down are taken, three are not.
  for (let x = 30; x < 36; x++) for (let z = -3; z <= 3; z++) for (let y = FLOOR - 1; y <= FLOOR; y++) w.set(x, y, z, "air");
  assert.deepEqual(stand(32, 0), { h: FEET - 2 });
  for (let x = 30; x < 36; x++) for (let z = -3; z <= 3; z++) w.set(x, FLOOR - 2, z, "air");
  assert.match((stand(32, 0) as { why: string }).why, /no ground within 2 blocks under it/);
  // At the pit's rim the horse still stands on the rim.
  assert.deepEqual(stand(29, 0), { h: FEET });
});

test("mount2: a horse's way over the ground: straight on the flat, round a wall, through a gap three wide, up steps of one", () => {
  const w = land();
  const flat = horseRoute(w.at, from, { x: 20.5, z: 0.5 }, 1.5);
  assert.equal(flat.reached, true);
  assert.equal(flat.cells.length, 20, "column by column to within 1.5");
  assert.deepEqual(flat.cells[0], { x: 0.5, y: FEET, z: 0.5 });
  assert.ok(flat.cells.every((c) => c.z === 0.5 && c.y === FEET));
  // A wall across the way from z -6 to 6, two high: round its end, never beside it.
  for (let z = -6; z <= 6; z++) for (let y = FEET; y <= FEET + 1; y++) w.set(10, y, z, "stone");
  const round = horseRoute(w.at, from, { x: 20.5, z: 0.5 }, 1.5);
  assert.equal(round.reached, true);
  assert.ok(round.cells.some((c) => Math.abs(c.z - 0.5) >= 8), "round the wall's end, a column off it");
  assert.ok(round.cells.every((c) => !(Math.abs(c.x - 10.5) <= 1 && Math.abs(c.z - 0.5) <= 7)), "no column beside the wall");
  // A gap of one in it takes no horse; three do.
  w.set(10, FEET, 0, "air");
  w.set(10, FEET + 1, 0, "air");
  const narrow = horseRoute(w.at, from, { x: 20.5, z: 0.5 }, 1.5);
  assert.ok(narrow.cells.every((c) => !(c.x === 10.5 && c.z === 0.5)), "not through a gap one wide");
  for (const z of [-1, 1]) for (let y = FEET; y <= FEET + 1; y++) w.set(10, y, z, "air");
  const gap = horseRoute(w.at, from, { x: 20.5, z: 0.5 }, 1.5);
  assert.equal(gap.reached, true);
  assert.ok(gap.cells.some((c) => c.x === 10.5 && c.z === 0.5), "through the gap three wide");
  assert.equal(gap.cells.length, 20);
});

test("mount2: a way that ends short says what stops it; the start is taken as it is", () => {
  const w = land();
  // A river four wide across the whole land.
  for (let z = -40; z < 40; z++) for (let x = 12; x < 16; x++) w.set(x, FLOOR, z, "water");
  const river = horseRoute(w.at, from, { x: 30.5, z: 0.5 }, 1.5);
  assert.equal(river.reached, false);
  assert.match(river.stoppedBy ?? "", /water/);
  const end = river.cells[river.cells.length - 1];
  assert.equal(end.x, 10.5, "to the column before the bank's own");
  assert.equal(river.left, 20);
  // Steps of one up a hill are a way; a step of two is none.
  const hill = land();
  for (let x = 5; x < 40; x++) for (let z = -40; z < 40; z++) hill.set(x, FEET, z, "stone");
  for (let x = 12; x < 40; x++) for (let z = -40; z < 40; z++) hill.set(x, FEET + 1, z, "stone");
  const up = horseRoute(hill.at, from, { x: 20.5, z: 0.5 }, 1.5);
  assert.equal(up.reached, true);
  assert.equal(up.cells[up.cells.length - 1].y, FEET + 2);
  const cliff = land();
  for (let x = 8; x < 40; x++) for (let z = -40; z < 40; z++) for (let y = FEET; y <= FEET + 1; y++) cliff.set(x, y, z, "stone");
  const no = horseRoute(cliff.at, from, { x: 20.5, z: 0.5 }, 1.5);
  assert.equal(no.reached, false);
  assert.equal(no.stoppedBy, "a rise of more than 1 block (stone)");
  // Beside a wall no way leads, but a horse that stands there starts from it.
  const wall = land();
  for (let z = -3; z <= 3; z++) for (let y = FEET; y <= FEET + 1; y++) wall.set(-1, y, z, "stone");
  assert.ok("why" in horseStand(new HorseWorld(wall.at), 0, 0, FEET));
  const off = horseRoute(wall.at, from, { x: 12.5, z: 0.5 }, 1.5);
  assert.equal(off.reached, true);
  assert.deepEqual(off.cells[0], { x: 0.5, y: FEET, z: 0.5 });
});

test("mount2: the rider's keys: the look turned by 25 degrees a tick at most, forward only near the heading, let go before the end", () => {
  const here = { x: 0.5, z: 0.5, yaw: 0 }; // looking north (-z)
  const north = horseKeys(here, { x: 0.5, z: -9.5 }, Infinity, 0.4, 1.5);
  assert.equal(north.forward, true);
  assert.ok(Math.abs(north.yaw) < 1e-9);
  // East is a quarter turn to the right: 25 degrees of it this tick, no forward yet.
  const east = horseKeys(here, { x: 10.5, z: 0.5 }, Infinity, 0.4, 1.5);
  assert.ok(Math.abs(turnTo(0, east.yaw) + 25) < 1e-6, `turned ${turnTo(0, east.yaw)}`);
  assert.equal(east.forward, false);
  let yaw = 0;
  let ticks = 0;
  for (; ticks < 10; ticks++) {
    const k = horseKeys({ ...here, yaw }, { x: 10.5, z: 0.5 }, Infinity, 0.4, 1.5);
    yaw = k.yaw;
    if (k.forward) break;
  }
  assert.equal(ticks, 2, "forward from the third tick (within 40 degrees of the heading)");
  // At the end: let go while it still rolls there.
  assert.equal(horseKeys(here, { x: 0.5, z: -0.5 }, 0.6, 0.4, 1.5).forward, false);
  assert.equal(horseKeys(here, { x: 0.5, z: -4.5 }, 4, 0.4, 1.5).forward, true);
});

test("mount2: a horse's physics: 43.17 blocks a second for a speed of 1, a step of a whole block without a jump, none of two", () => {
  const w = land();
  const { physics, world } = horsePhysics(registry, w.at, HORSE_BOX);
  const ride = (speed: number, ticks: number): { x: number; y: number; perSecond: number } => {
    let s = horseState(from, Math.atan2(-1, 0), speed, physics.movementSpeedAttribute); // east
    s.control.forward = true;
    let last = s.pos.x;
    let perSecond = 0;
    for (let i = 0; i < ticks; i++) {
      s = physics.simulatePlayer(s, world);
      perSecond = (s.pos.x - last) * 20;
      last = s.pos.x;
    }
    return { x: s.pos.x, y: s.pos.y, perSecond };
  };
  for (const speed of [0.1125, 0.225, 0.3375]) {
    const got = ride(speed, 30);
    assert.ok(Math.abs(got.perSecond - 43.17 * speed) < 0.05, `speed ${speed}: ${got.perSecond.toFixed(2)} blocks a second, the game's ${(43.17 * speed).toFixed(2)}`);
  }
  // A step of one block 6 ahead: over it with no jump. Two blocks: stopped before them.
  for (let z = -3; z <= 3; z++) for (let x = 6; x < 30; x++) w.set(x, FEET, z, "stone");
  const stepped = ride(0.225, 40);
  assert.equal(stepped.y, FEET + 1);
  assert.ok(stepped.x > 12, `on over the step (${stepped.x.toFixed(1)})`);
  for (let z = -3; z <= 3; z++) for (let x = 12; x < 30; x++) for (let y = FEET + 1; y <= FEET + 2; y++) w.set(x, y, z, "stone");
  const stopped = ride(0.225, 60);
  assert.equal(stopped.y, FEET + 1);
  assert.ok(Math.abs(stopped.x - (12 - HORSE_BOX.half)) < 0.01, `its box against the two blocks (${stopped.x.toFixed(2)})`);
  // The speed the client was told; the slowest a horse is where it was told none.
  assert.equal(horseSpeed({ attributes: { "generic.movement_speed": { value: 0.3, modifiers: [] } } } as unknown as Entity), 0.3);
  assert.equal(horseSpeed({} as unknown as Entity), 0.1125);
});

test("mount2: a call the seat takes as it is gets off nothing; every other one as in mount1", async () => {
  const calls: string[] = [];
  const api = { goTo: async () => calls.push("goTo"), mine: async () => calls.push("mine"), wait: async () => calls.push("wait") };
  // No seat at all: nothing to get off, every call goes through.
  const ctx = { bot: { entity: {} } } as unknown as ActionContext;
  const wrapped = offSeatFirst(ctx, api, (name) => name === "goTo");
  await wrapped.goTo();
  await wrapped.mine();
  await wrapped.wait();
  assert.deepEqual(calls, ["goTo", "mine", "wait"]);
  assert.equal(mountKnobs.steer, true);
});
