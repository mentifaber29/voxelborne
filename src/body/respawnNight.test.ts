import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { armAgainAfter } from "./reflexes";
import { HOLE_DEPTH, MAX_DIG_INS, RESPAWN_NIGHT_MS, holeSpots, judgeDigIn, noteRespawn, sinceRespawn, watchRespawns, type DigInState } from "./respawnNight";
import { closeOpenWindow, forgetWindow, forgetWindowsAtDeath, opensOnClick } from "./windows";

const bare: DigInState = { sinceRespawnMs: 5000, night: true, armour: "none", armed: false, makings: false, sealed: false, digIns: 0, hostiles: [] };

test("6t: the bare night respawn digs in from a spider near or a skeleton in sight; 7y: from any mob that walks within 16", () => {
  assert.equal(judgeDigIn(bare), null, "no mob");
  assert.match(judgeDigIn({ ...bare, hostiles: [{ name: "spider", distance: 7, inSight: false }] }) ?? "", /spider 7 blocks away \(no flight shakes it\): into a hole/);
  assert.match(judgeDigIn({ ...bare, hostiles: [{ name: "skeleton", distance: 14, inSight: true }] }) ?? "", /skeleton 14 blocks away in sight/);
  assert.equal(judgeDigIn({ ...bare, hostiles: [{ name: "skeleton", distance: 8, inSight: true }] }), null, "a skeleton nearer than 9 follows down an open hole: the flight first");
  // 7y: a skeleton out of sight within 16 is a mob that walks up (before 7y: the flight).
  assert.match(judgeDigIn({ ...bare, hostiles: [{ name: "skeleton", distance: 14, inSight: false }] }) ?? "", /skeleton 14 blocks away \(a flight from one at night with nothing only meets the next\)/);
  assert.equal(judgeDigIn({ ...bare, hostiles: [{ name: "skeleton", distance: 17, inSight: false }] }), null, "beyond 16 out of sight: none about");
  assert.equal(judgeDigIn({ ...bare, hostiles: [{ name: "zombie", distance: 4, inSight: true }] }), null, "a zombie is slow: the flight");
  // 7y: a spider beyond 10 is still one that walks within 16 (before 7y: the flight).
  assert.ok(judgeDigIn({ ...bare, hostiles: [{ name: "spider", distance: 11, inSight: true }] }), "a spider 11 off");
  assert.equal(judgeDigIn({ ...bare, hostiles: [{ name: "spider", distance: 17, inSight: true }] }), null, "a spider beyond 16");
  // Too near for the digs: the flight first, the hole once it is behind.
  assert.equal(judgeDigIn({ ...bare, hostiles: [{ name: "spider", distance: 1.8, inSight: true }] }), null, "a spider at hand: the flight");
  assert.equal(judgeDigIn({ ...bare, hostiles: [{ name: "skeleton", distance: 9, inSight: true }, { name: "zombie", distance: 4, inSight: true }] }), null, "a zombie at hand: the flight");
  assert.ok(judgeDigIn({ ...bare, hostiles: [{ name: "spider", distance: 6.9, inSight: true }] }), "the spider 7 behind after a flight: the hole");
});

test("6t: the dig-in only bare, at night at the surface, the makings of a sword first; 7y: not only after a respawn", () => {
  const spider = { hostiles: [{ name: "spider", distance: 7, inSight: true }] };
  assert.match(judgeDigIn({ ...bare, ...spider }) ?? "", /^respawned 5 s ago at night with nothing/);
  // 7y (z1y-s1): the run's start, and any time later, bare: the same (before 7y: none).
  assert.match(judgeDigIn({ ...bare, ...spider, sinceRespawnMs: null }) ?? "", /^at night at the surface with nothing .*until the day$/, "no respawn this session");
  assert.match(judgeDigIn({ ...bare, ...spider, sinceRespawnMs: RESPAWN_NIGHT_MS + 1 }) ?? "", /until the day$/, "too long after it for 6t's");
  assert.equal(judgeDigIn({ ...bare, ...spider, night: false }), null, "by day");
  assert.equal(judgeDigIn({ ...bare, ...spider, armed: true }), null, "a weapon: the fight");
  assert.equal(judgeDigIn({ ...bare, ...spider, armour: "part" }), null, "armour worn");
  assert.equal(judgeDigIn({ ...bare, ...spider, makings: true }), null, "a sword's makings: the sword first");
  assert.equal(judgeDigIn({ ...bare, ...spider, sealed: true }), null, "sealed in already");
  assert.equal(judgeDigIn({ ...bare, ...spider, digIns: MAX_DIG_INS }), null, "dug in twice already since the respawn");
});

/** A world of named cells; everything else is stone below y 64 and air above. */
function world(cells: Record<string, string>, ground = 64): (p: { x: number; y: number; z: number }) => { name: string; boundingBox: string } {
  return (p) => {
    const name = cells[`${p.x},${p.y},${p.z}`] ?? (p.y < ground ? "stone" : "air");
    return { name, boundingBox: name === "air" || name === "water" || name === "short_grass" ? "empty" : "block" };
  };
}

test("6t: the hole's column: three the hand digs over a solid floor, walled, nearest first, never the spawn point's floor", () => {
  // Grass on dirt round the spot (x 0..2, z 0), stone under; the bot at (0, 64, 0) on the grass.
  const cells: Record<string, string> = {};
  for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) {
    cells[`${x},63,${z}`] = "grass_block";
    cells[`${x},62,${z}`] = "dirt";
    cells[`${x},61,${z}`] = "dirt";
  }
  const lookup = world(cells);
  const spots = holeSpots(lookup, { x: 0, y: 64, z: 0 });
  assert.deepEqual(spots[0], { x: 0, y: 64, z: 0 }, "where it stands");
  // The spawn point's floor (0, 63, 0) refused: a column beside it.
  const beside = holeSpots(lookup, { x: 0, y: 64, z: 0 }, (c) => c.x === 0 && c.y === 63 && c.z === 0);
  assert.ok(beside.length > 0 && !(beside[0].x === 0 && beside[0].z === 0), JSON.stringify(beside[0]));
  assert.equal(Math.hypot(beside[0].x, beside[0].z), 1, "next to it");
  // Only two of dirt over stone: no column (the third is stone, which the hand does not dig).
  const thin: Record<string, string> = {};
  for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) {
    thin[`${x},63,${z}`] = "grass_block";
    thin[`${x},62,${z}`] = "dirt";
  }
  assert.deepEqual(holeSpots(world(thin), { x: 0, y: 64, z: 0 }), [], "stone at the third");
  // A cave beside the hole's cells: not that column.
  const cave = { ...cells, "1,62,0": "air" };
  const spotsCave = holeSpots(world(cave), { x: 0, y: 64, z: 0 });
  assert.ok(!spotsCave.some((c) => (c.x === 0 && c.z === 0) || (c.x === 2 && c.z === 0)), "the columns beside the cave cell are out");
  assert.ok(!spotsCave.some((c) => c.x === 1 && c.z === 0), "nor the one over it");
  assert.equal(HOLE_DEPTH, 3);
});

test("6t: the respawns noted: a death, then the spawn", () => {
  const bot = new EventEmitter() as unknown as Parameters<typeof watchRespawns>[0];
  watchRespawns(bot);
  assert.equal(sinceRespawn(bot), null, "none yet");
  (bot as unknown as EventEmitter).emit("spawn");
  assert.equal(sinceRespawn(bot), null, "the first spawn is no respawn");
  (bot as unknown as EventEmitter).emit("death");
  (bot as unknown as EventEmitter).emit("spawn");
  const since = sinceRespawn(bot);
  assert.ok(since !== null && since >= 0 && since < 1000);
  noteRespawn(bot, null);
  assert.equal(sinceRespawn(bot), null);
});

test("6t: a window left open at a death is forgotten, and closed before a craft in the inventory's grid", () => {
  const writes: Array<{ name: string; data: unknown }> = [];
  const emitter = new EventEmitter();
  const bot = Object.assign(emitter, {
    currentWindow: { id: 3, type: "minecraft:crafting" } as unknown,
    _client: { write: (name: string, data: unknown) => writes.push({ name, data }) }
  }) as unknown as Parameters<typeof forgetWindowsAtDeath>[0];
  let closed: unknown = null;
  emitter.on("windowClose", (w) => {
    closed = w;
  });
  forgetWindowsAtDeath(bot);
  emitter.emit("death");
  assert.equal((bot as unknown as { currentWindow: unknown }).currentWindow, null, "forgotten at the death");
  assert.deepEqual(closed, { id: 3, type: "minecraft:crafting" }, "windowClose told");
  assert.equal(writes.length, 0, "no packet: the server's screen died with the player");
  // Open again, a craft in the grid comes: the close goes to the server.
  (bot as unknown as { currentWindow: unknown }).currentWindow = { id: 4, type: "minecraft:furnace" };
  assert.equal(closeOpenWindow(bot as never), "minecraft:furnace");
  assert.deepEqual(writes, [{ name: "close_window", data: { windowId: 4 } }]);
  assert.equal((bot as unknown as { currentWindow: unknown }).currentWindow, null);
  assert.equal(closeOpenWindow(bot as never), null, "none open: nothing");
  assert.equal(forgetWindow(bot as never), false);
});

test("6t: blocks a click opens are placed against sneaking", () => {
  for (const name of ["crafting_table", "furnace", "chest", "oak_door", "red_bed", "lever", "stone_button", "barrel"]) assert.equal(opensOnClick(name), true, name);
  for (const name of ["stone", "dirt", "oak_planks", "cobblestone", "oak_log"]) assert.equal(opensOnClick(name), false, name);
});

test("6t: an arming that fails waits longer each time in a row", () => {
  assert.equal(armAgainAfter(0), 0);
  assert.equal(armAgainAfter(1), 30000);
  assert.equal(armAgainAfter(2), 60000);
  assert.equal(armAgainAfter(3), 120000);
  assert.equal(armAgainAfter(4), 240000);
  assert.equal(armAgainAfter(9), 240000, "at most 4 minutes");
});
