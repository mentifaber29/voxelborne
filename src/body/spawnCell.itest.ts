// Server test of 6e, item 2: the spawn point kept. Server 5's r1 (revline4 R449) respawned 6.7 km
// from its start for a cobblestone in its spawn cell, the pathfinder's tower step on the first walk
// away (its region file after the run). Here, in the sky arena: the game's own rule first (a block in
// the cell, and the respawn is at the world spawn), then the body's (placeNearby, place, the
// pathfinder's tower out of a shaft at the start, a dig of the floor), and a death that then respawns
// at the start.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { mine, place } from "./blocks";
import { ActionError } from "./errors";
import { goTo } from "./nav";
import { noteSpawnPointSet, setSpawnPoint, spawnPointOf } from "./spawnCell";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);

before(async () => {
  arena = await openArena("SpawnCellBot");
});

beforeEach(async () => {
  setSpawnPoint(arena.bot, null);
  await arena.reset();
});

after(async () => {
  setSpawnPoint(arena?.bot ?? {}, null);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The spawn point at the arena's origin, set as a start sets it, and noted as the body notes it. */
async function spawnAtOrigin(): Promise<void> {
  const o = arena.origin;
  const reply = await arena.cmd(`execute in minecraft:overworld run spawnpoint {bot} ${o.x} ${o.y} ${o.z}`);
  assert.ok(noteSpawnPointSet(arena.bot, reply, "the start"), reply);
}

async function expectActionError(promise: Promise<unknown>, code: string, pattern?: RegExp): Promise<ActionError> {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof ActionError, `expected an ActionError, got ${String(error)}`);
    assert.equal(error.code, code, error.message);
    if (pattern) assert.match(error.message, pattern);
    return error;
  }
  assert.fail(`expected ${code}`);
}

/** Dies (by command) and waits for the respawn; returns where it stood up. */
async function dieAndRespawn(): Promise<Vec3Like> {
  const respawned = new Promise<void>((resolve) => arena.bot.once("spawn", () => resolve()));
  await arena.cmd("kill {bot}");
  await respawned;
  await eventually(() => arena.bot.health > 0, "alive again", 20000);
  await sleep(1500);
  const p = arena.bot.entity.position;
  return { x: p.x, y: p.y, z: p.z };
}

const near = (p: Vec3Like, q: Vec3Like, r = 1): boolean => Math.hypot(p.x - (q.x + 0.5), p.z - (q.z + 0.5)) <= r && Math.abs(p.y - q.y) <= 1.5;

/** A one-by-one shaft two deep round the origin (stone at feet and head height on the eight cells round it). */
async function shaftAtOrigin(): Promise<void> {
  await h.fill(arena.at(-1, 0, -1), arena.at(1, 1, 1), "stone");
  await h.fill(arena.at(0, 0, 0), arena.at(0, 1, 0), "air");
  await eventually(() => h.nameAt(arena.at(1, 1, 0)) === "stone" && h.nameAt(arena.at(0, 0, 0)) === "air", "the shaft at the client");
}

test("the game's rule on this server: a block in the spawn cell and the respawn is at the world spawn, far off; the cell free and it is at the start", async () => {
  await spawnAtOrigin();
  // The cell free: the respawn at the start.
  const home = await dieAndRespawn();
  assert.ok(near(home, arena.origin), `respawned at the start: ${JSON.stringify(home)}`);
  // A block in it, as server 5's cobblestone (the bot stepped off it first).
  await arena.cmd(`execute in minecraft:overworld run tp {bot} ${arena.origin.x + 4.5} ${arena.origin.y} ${arena.origin.z + 4.5}`);
  await eventually(() => Math.abs(arena.bot.entity.position.x - (arena.origin.x + 4.5)) < 0.3, "the bot off the cell");
  await h.setBlock(arena.at(0, 0, 0), "cobblestone");
  const away = await dieAndRespawn();
  assert.ok(Math.hypot(away.x - arena.origin.x, away.z - arena.origin.z) > 100, `respawned at the world spawn, not by the start: ${JSON.stringify(away)}`);
});

test("placeNearby beside the spawn cell puts the table elsewhere; place into it, or over it, is refused", async () => {
  await spawnAtOrigin();
  // One east of the spawn cell, so it is among the nearest free cells on the ground.
  await arena.cmd(`execute in minecraft:overworld run tp {bot} ${arena.origin.x + 1.5} ${arena.origin.y} ${arena.origin.z + 0.5}`);
  await eventually(() => Math.abs(arena.bot.entity.position.x - (arena.origin.x + 1.5)) < 0.2, "the bot one east");
  await h.give("crafting_table", 2);
  await h.give("cobblestone", 4);
  const result = await arena.body.runProgram(`return (await mc.placeNearby("crafting_table")).placed;`);
  assert.equal(result.status, "ok", JSON.stringify(result.error));
  const placed = (result.value as { position: Vec3Like }).position;
  assert.ok(!(placed.x === arena.origin.x && placed.z === arena.origin.z), `the table off the spawn's column: ${JSON.stringify(placed)}`);
  const ctx = arena.body.context();
  await expectActionError(place(ctx, "cobblestone", arena.at(0, 0, 0)), "cannot_place", /is your spawn point's room \(the start/);
  await expectActionError(place(ctx, "cobblestone", arena.at(0, 1, 0)), "cannot_place", /spawn point's room/);
  assert.equal(h.nameAt(arena.at(0, 0, 0)), "air");
  assert.equal(h.nameAt(arena.at(0, 1, 0)), "air");
  // A cell beside it is no part of it.
  await place(ctx, "cobblestone", arena.at(0, 0, 2));
  assert.equal(h.nameAt(arena.at(0, 0, 2)), "cobblestone");
});

test("out of a shaft at the start the pathfinder towers from the spawn cell; with the spawn point kept it digs a stair instead, and a death then respawns at the start", async () => {
  // Before: no spawn point known to the body, the way up is the plugin's tower (server 5's cobblestone).
  await shaftAtOrigin();
  await h.give("cobblestone", 16);
  await h.give("iron_pickaxe");
  await goTo(arena.body.context(), arena.at(1, 2, 0), { range: 0, timeoutMs: 30000 });
  const towered = h.nameAt(arena.at(0, 0, 0));
  // The kept spawn point.
  await arena.reset();
  await spawnAtOrigin();
  await shaftAtOrigin();
  await h.give("cobblestone", 16);
  await h.give("iron_pickaxe");
  await goTo(arena.body.context(), arena.at(1, 2, 0), { range: 0, timeoutMs: 30000 });
  assert.equal(h.nameAt(arena.at(0, 0, 0)), "air", `nothing in the spawn cell (without the rule it held ${towered})`);
  assert.equal(h.nameAt(arena.at(0, 1, 0)), "air", "nor over it");
  assert.equal(h.nameAt(arena.at(0, -1, 0)), "stone", "the floor whole");
  const home = await dieAndRespawn();
  assert.ok(near(home, arena.origin), `respawned at the start: ${JSON.stringify(home)}`);
  assert.equal(towered, "cobblestone", "without the rule the walk towered from the start cell (the run's way)");
});

test("the block under the spawn point is not dug, by mine or by a digDown from the start", async () => {
  await spawnAtOrigin();
  await h.give("iron_pickaxe");
  const ctx = arena.body.context();
  await expectActionError(mine(ctx, arena.at(0, -1, 0)), "cannot_dig", /is the block under your spawn point \(the start\)/);
  const down = await arena.body.runProgram(`return await mc.digDown(${arena.origin.y - 4}, { maxSteps: 6 });`);
  assert.equal(h.nameAt(arena.at(0, -1, 0)), "stone", `the floor whole after the digDown (${down.status}: ${JSON.stringify(down.error ?? down.value)})`);
  assert.ok(spawnPointOf(arena.bot), "still known");
});
