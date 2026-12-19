// Round flow1 (lavaComing.ts), pure: the decision on lava that has just appeared and runs toward the body, and the stand a
// step back goes to. The run's case (tobyclara1 run 21): a lava front in the Nether one cell east of the body at head height
// and on the floor beside it, the body still under the lava guard's let-go.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { bodyCells, COMING_STEPS, FRESH_MS, lavaComing, lavaComingKnobs, lavaComingNow, POUR_MS, runLeft, standAway, stepsToCells, watchLavaComing, type CellRead, type Reader } from "./lavaComing";

const EMPTY = new Set(["air", "cave_air", "lava", "water", "fire"]);
const k = (x: number, y: number, z: number): string => `${x},${y},${z}`;

/** Cells by "name" or "lava:<level>"; unnamed cells are `fill`. */
function world(cells: Record<string, string>, fill = "air"): Reader {
  return (x, y, z): CellRead => {
    const raw = cells[k(x, y, z)] ?? fill;
    const [name, level] = raw.split(":");
    return { name, boundingBox: EMPTY.has(name) ? "empty" : "block", level: name === "lava" ? Number(level ?? 0) : undefined };
  };
}

/** A netherrack floor (its top at y 0, the feet at y 0) from x -10 to 10, z -10 to 10, `extra` over it. */
function floor(extra: Record<string, string> = {}): Reader {
  const c: Record<string, string> = {};
  for (let x = -10; x <= 10; x++) for (let z = -10; z <= 10; z++) c[k(x, -1, z)] = "netherrack";
  return world({ ...c, ...extra });
}

const NOW = 100000;
const BODY = { x: 0.5, y: 0, z: 0.5 };

test("runLeft: a source and a falling column run the dimension's whole way, a flowing cell what its level leaves", () => {
  assert.equal(runLeft(0, true), 7);
  assert.equal(runLeft(8, true), 7);
  assert.equal(runLeft(3, true), 4);
  assert.equal(runLeft(7, true), 0);
  assert.equal(runLeft(0, false), 3);
  assert.equal(runLeft(2, false), 2);
  assert.equal(runLeft(6, false), 0);
});

test("bodyCells: the feet's and the head's cells of the box, two columns where it stands across a cell's side", () => {
  assert.deepEqual(bodyCells(BODY), [{ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }]);
  assert.equal(bodyCells({ x: 0.9, y: 0, z: 0.5 }).length, 4);
});

test("stepsToCells: down where it can, else sideways while its run lasts, never up", () => {
  const read = floor();
  assert.equal(stepsToCells(read, { x: 3, y: 0, z: 0 }, 1, bodyCells(BODY), 8, true), 3);
  // Its run spent (level 7 in the Nether): it reaches no cell beside.
  assert.equal(stepsToCells(read, { x: 1, y: 0, z: 0 }, 7, bodyCells(BODY), 8, true), null);
  // Over an open cell it only falls: two down to the floor, then one west into the feet's cell (not sideways at the head's).
  assert.equal(stepsToCells(read, { x: 1, y: 2, z: 0 }, 1, bodyCells(BODY), 8, true), 3);
  // Under the feet it never climbs.
  assert.equal(stepsToCells(read, { x: 1, y: -2, z: 0 }, 1, bodyCells(BODY), 8, true), null);
  // A wall between: round it.
  const walled = floor({ [k(1, 0, 0)]: "netherrack", [k(1, 1, 0)]: "netherrack" });
  assert.equal(stepsToCells(walled, { x: 2, y: 0, z: 0 }, 1, bodyCells(BODY), 8, true), 4);
});

test("lavaComing: the run's case, a fresh front one cell east at head height (on a step) and on the floor beside: stepped back from", () => {
  // The slope of the run: the ground one up to the east, its lava at the head's height.
  const read = floor({ [k(1, 0, 0)]: "netherrack", [k(1, 1, 0)]: "lava:2", [k(1, 0, 1)]: "lava:3" });
  const fresh = [{ x: 1, y: 1, z: 0, t: NOW - 400 }, { x: 1, y: 0, z: 1, t: NOW - 900 }];
  const c = lavaComing(read, BODY, fresh, [], NOW, true);
  assert.ok(c);
  assert.equal(c.steps, 1);
  assert.deepEqual(c.at, { x: 1, y: 1, z: 0 });
  assert.equal(c.cells.length, 2);
  assert.match(c.why, /^lava running toward the bot: at \(1, 1, 0\), 1 cell of its run off/);
});

test("lavaComing: none for lava that stands (older than FRESH_MS), its run spent, the bot's own pour, or a cell no longer lava", () => {
  const read = floor({ [k(2, 0, 0)]: "lava:3", [k(1, 0, 2)]: "lava:7" });
  assert.equal(lavaComing(read, BODY, [{ x: 2, y: 0, z: 0, t: NOW - FRESH_MS - 1 }], [], NOW, true), null);
  // Level 7 two cells off: its run ends where it is.
  assert.equal(lavaComing(read, BODY, [{ x: 1, y: 0, z: 2, t: NOW - 100 }], [], NOW, true), null);
  // The bot poured a bucket here 10 s ago: the lava is its work's.
  assert.equal(lavaComing(read, BODY, [{ x: 2, y: 0, z: 0, t: NOW - 100 }], [{ x: 0, y: 0, z: 0, t: NOW - 10000 }], NOW, true), null);
  // A pour longer ago than POUR_MS counts no more.
  assert.ok(lavaComing(read, BODY, [{ x: 2, y: 0, z: 0, t: NOW - 100 }], [{ x: 0, y: 0, z: 0, t: NOW - POUR_MS - 1 }], NOW, true));
  // A fresh cell that is air again (a flow that went back).
  assert.equal(lavaComing(read, BODY, [{ x: 3, y: 0, z: 3, t: NOW - 100 }], [], NOW, true), null);
});

test("lavaComing: further than COMING_STEPS cells of its run, or the Overworld's short run: none yet", () => {
  const far = COMING_STEPS + 2;
  const read = floor({ [k(far, 0, 0)]: "lava:0" });
  assert.equal(lavaComing(read, BODY, [{ x: far, y: 0, z: 0, t: NOW - 100 }], [], NOW, true), null);
  // Three cells off, level 3: in the Nether it still runs 4 and reaches the body; in the Overworld 2 and does not.
  const near = floor({ [k(3, 0, 0)]: "lava:3" });
  assert.ok(lavaComing(near, BODY, [{ x: 3, y: 0, z: 0, t: NOW - 100 }], [], NOW, true));
  assert.equal(lavaComing(near, BODY, [{ x: 3, y: 0, z: 0, t: NOW - 100 }], [], NOW, false), null);
});

test("lavaComing: a fall above the body's column comes down on it (a falling column runs whole where it lands)", () => {
  const read = floor({ [k(0, 4, 0)]: "lava:8" });
  const c = lavaComing(read, BODY, [{ x: 0, y: 4, z: 0, t: NOW - 100 }], [], NOW, true);
  assert.ok(c);
  assert.equal(c.steps, 3);
});

test("standAway: the stand the run reaches last, on a full floor, not through the lava, not on magma", () => {
  const lava = [{ x: 1, y: 1, z: 0 }, { x: 1, y: 0, z: 1 }];
  // The ring's far west row is magma: the run reaches it last, and it is never stood on.
  const magma: Record<string, string> = {};
  for (let z = -3; z <= 3; z++) magma[k(-3, -1, z)] = "magma_block";
  const read = floor({ [k(1, 1, 0)]: "lava:2", [k(1, 0, 1)]: "lava:3", ...magma });
  const s = standAway(read, BODY, lava, true);
  assert.ok(s);
  assert.ok(s.cell.x < 0, `west, away from the lava: ${s.cell}`);
  assert.notEqual(read(s.cell.x, s.cell.y - 1, s.cell.z)?.name, "magma_block", `not onto magma: ${s.cell}`);
  assert.ok(s.run >= 6, `its run to the stand ${s.run}`);
  // With the magma floor stone the far row is taken (the run reaches it last).
  const plain = standAway(floor({ [k(1, 1, 0)]: "lava:2", [k(1, 0, 1)]: "lava:3" }), BODY, lava, true);
  assert.ok(plain && plain.run > s.run - 1, `${plain?.cell} ${plain?.run}`);
});

test("standAway: none where every cell round is walled or the lava's (a pit): the reflex stands and leaves it to the lava's own", () => {
  const cells: Record<string, string> = {};
  for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) for (let y = -1; y <= 3; y++) cells[k(x, y, z)] = "netherrack";
  cells[k(0, 0, 0)] = "air";
  cells[k(0, 1, 0)] = "air";
  cells[k(0, 2, 0)] = "lava:8";
  assert.equal(standAway(world(cells), BODY, [{ x: 0, y: 2, z: 0 }], true), null);
});

test("standAway: a stand behind lava on the straight way is not taken", () => {
  // Lava east at the feet; the floor ends one west (a drop), so the only stands are east past the lava or north and south.
  const extra: Record<string, string> = { [k(1, 0, 0)]: "lava:1" };
  for (let x = -10; x <= -1; x++) for (let z = -10; z <= 10; z++) extra[k(x, -1, z)] = "air";
  const s = standAway(floor(extra), BODY, [{ x: 1, y: 0, z: 0 }], true);
  assert.ok(s);
  assert.ok(!(s.cell.x >= 2 && s.cell.z === 0), `not across the lava: ${s.cell}`);
});

// ---- the watcher, on a fake bot --------------------------------------------------------------------------------------

/** A bot of events over `read`, standing at BODY in the Nether. */
function fakeBot(read: Reader): EventEmitter & Record<string, unknown> {
  const bot = new EventEmitter() as EventEmitter & Record<string, unknown>;
  bot.entity = { position: new Vec3(BODY.x, BODY.y, BODY.z), width: 0.6 };
  bot.game = { dimension: "minecraft:the_nether" };
  bot.inventory = new EventEmitter();
  bot.blockAt = (p: Vec3) => {
    const c = read(p.x, p.y, p.z);
    return c && { name: c.name, boundingBox: c.boundingBox, getProperties: () => ({ level: c.level ?? 0 }) };
  };
  return bot;
}

test("watchLavaComing: a cell that turns to lava near the bot is fresh lava; the bot's own bucket poured just before is its work's", () => {
  const read = floor({ [k(2, 0, 0)]: "lava:2" });
  const lavaAt = { name: "lava", position: new Vec3(2, 0, 0) };
  const bot = fakeBot(read);
  watchLavaComing(bot as never);
  bot.emit("blockUpdate", { name: "air" }, lavaAt);
  const c = lavaComingNow(bot as never);
  assert.ok(c, "fresh lava two cells off");
  assert.equal(c.steps, 2);
  // A level change of lava that was there is no fresh lava.
  const still = fakeBot(read);
  watchLavaComing(still as never);
  still.emit("blockUpdate", { name: "lava" }, lavaAt);
  assert.equal(lavaComingNow(still as never), null);
  // The bot's own pour (a lava bucket to a bucket) a moment before.
  const pouring = fakeBot(read);
  watchLavaComing(pouring as never);
  (pouring.inventory as EventEmitter).emit("updateSlot", 36, { name: "lava_bucket" }, { name: "bucket" });
  pouring.emit("blockUpdate", { name: "air" }, lavaAt);
  assert.equal(lavaComingNow(pouring as never), null);
  // The knob off: none.
  lavaComingKnobs.step = false;
  try {
    assert.equal(lavaComingNow(bot as never), null);
  } finally {
    lavaComingKnobs.step = true;
  }
});
