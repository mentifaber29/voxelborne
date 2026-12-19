// Round 12k (docs/phases/12k.md): the pillar loop in 11t's course drill. In the ravine's dry slot the plugin's own search
// for a stage's goal takes some 200 slices of 40 ms (every block placed there costs 12, and the search looks over the
// whole flat top behind first); meanwhile the plugin walks each slice's best way so far (the node nearest the goal), and
// its first move, a dig or a placement, changed a block on the way and began the search anew before it ended. The best
// ways flipped: the tower's block dug again (down toward the low bridge the real way takes), then the cell built again
// (up, nearer the goal's height): 263 s on the spot. The walk's goto (walkOn.ts gotoOnItsPlan) now takes no such slice
// whose way begins by undoing its own work; the search goes on to its end.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { gotoOnItsPlan, noteOwnChange, stillSearching, undoesOwnChange, type OwnChanges } from "./walkOn";

test("12k the walk's own work: a full block gone near the bot is dug, one come is built, the last change a cell's; a move that digs what it built or builds where it dug undoes it", () => {
  const own: OwnChanges = { dug: new Set(), built: new Set() };
  noteOwnChange(own, "9078,147,9110", false, true);
  noteOwnChange(own, "9074,149,9110", true, false);
  noteOwnChange(own, "9070,150,9110", false, false);
  assert.deepEqual([...own.built], ["9078,147,9110"]);
  assert.deepEqual([...own.dug], ["9074,149,9110"]);
  assert.equal(undoesOwnChange({ toBreak: [{ x: 9078, y: 147, z: 9110 }] }, own), true, "the tower's block dug again");
  assert.equal(undoesOwnChange({ toPlace: [{ x: 9074, y: 148, z: 9110, dx: 0, dy: 1, dz: 0 }] }, own), true, "a block into the cell it dug");
  assert.equal(undoesOwnChange({ toBreak: [{ x: 9085, y: 148, z: 9110 }], toPlace: [{ x: 9079, y: 146, z: 9110, dx: 0, dy: 1, dz: 0 }] }, own), false, "new work");
  assert.equal(undoesOwnChange({}, own), false);
  assert.equal(undoesOwnChange(null, own), false);
  noteOwnChange(own, "9078,147,9110", true, false);
  assert.equal(undoesOwnChange({ toBreak: [{ x: 9078, y: 147, z: 9110 }] }, own), false, "dug since: no longer its build");
  assert.equal(undoesOwnChange({ toPlace: [{ x: 9078, y: 146, z: 9110, dx: 0, dy: 1, dz: 0 }] }, own), true, "the tower step into it again undoes the dig");
});

type Plan = { status: string; path: unknown[] };

/** A bot at the course's pillar whose pathfinder answers setGoal with nothing; the test emits the plans and the block changes. */
function slotBot(): Bot & { held: string[] } {
  const bot = Object.assign(new EventEmitter(), { entity: { position: new Vec3(9078.5, 148, 9110.5), onGround: true, isInWater: false }, held: [] as string[] }) as unknown as Bot & { held: string[] };
  (bot as unknown as { pathfinder: unknown }).pathfinder = { setGoal: (goal: unknown) => bot.emit("goal_updated" as never, goal as never) };
  bot.on("plan_held" as never, ((w: string) => bot.held.push(w)) as never);
  return bot;
}

const block = (x: number, y: number, z: number, full: boolean): unknown => ({ position: new Vec3(x, y, z), boundingBox: full ? "block" : "empty" });
const towerStep = (x: number, y: number, z: number): unknown => ({ x, y: y + 1, z, toBreak: [], toPlace: [{ x, y: y - 1, z, dx: 0, dy: 1, dz: 0, jump: true }] });
const digDown = (x: number, y: number, z: number): unknown => ({ x, y: y - 1, z, toBreak: [{ x, y: y - 1, z }], toPlace: [] });

test("12k the loop's slices: a partial way that digs the tower's own block again is not taken (the search goes on, the walk counts it as planning), said once a search; one that builds where the walk dug neither; new work and a finished search's way are taken as before", async (t) => {
  // 12p: its hold of every young search's slice that begins with work off: this is 12k's undo rule alone (with the hold on,
  // the new work below is held too while the search is young: towerSlice12p.test.ts).
  process.env.WORK_SLICE_HOLD = "off";
  t.after(() => {
    delete process.env.WORK_SLICE_HOLD;
  });
  const bot = slotBot();
  const goal = { isEnd: () => false };
  const walking = gotoOnItsPlan(bot, goal as never);
  // The tower's step put its block at (9078, 147): the walk's own.
  bot.emit("blockUpdate" as never, block(9078, 147, 9110, false) as never, block(9078, 147, 9110, true) as never);
  // A block far off changed: not the walk's.
  bot.emit("blockUpdate" as never, block(9100, 147, 9110, true) as never, block(9100, 147, 9110, false) as never);
  const send = (p: Plan): Plan => {
    bot.emit("path_update" as never, p as never);
    return p;
  };
  const down = send({ status: "partial", path: [digDown(9078, 148, 9110), digDown(9078, 147, 9110)] });
  assert.equal(down.path.length, 0, "the dig of its own tower block not taken while the search goes on");
  assert.equal(stillSearching(bot), true, "the walk counts it as planning");
  assert.equal(bot.held.length, 1);
  assert.match(bot.held[0], /undoes the walk's own work \(a dig at 9078,147,9110\)/);
  send({ status: "partial", path: [digDown(9078, 148, 9110)] });
  assert.equal(bot.held.length, 1, "said once a search");
  // New work in a slice: taken.
  const across = send({ status: "partial", path: [{ x: 9079, y: 148, z: 9110, toBreak: [], toPlace: [{ x: 9079, y: 146, z: 9110, dx: 0, dy: 1, dz: 0 }] }] });
  assert.equal(across.path.length, 1, "a new block: the slice's way taken");
  // The search's end: its way taken whatever it begins with (here the dig of its own block, the way down to the low bridge).
  const done = send({ status: "success", path: [digDown(9078, 148, 9110), digDown(9078, 147, 9110)] });
  assert.equal(done.path.length, 2, "the finished search's way walked");
  // The dig done: the cell is the walk's dug one now; a slice's tower step back into it is not taken.
  bot.emit("blockUpdate" as never, block(9078, 147, 9110, true) as never, block(9078, 147, 9110, false) as never);
  (bot.entity as unknown as { position: Vec3 }).position = new Vec3(9078.5, 147, 9110.5);
  const up = send({ status: "partial", path: [towerStep(9078, 147, 9110)] });
  assert.equal(up.path.length, 0, "the tower step into the cell it dug not taken");
  assert.equal(bot.held.length, 2, "a new search: said again");
  const upDone = send({ status: "success", path: [towerStep(9078, 147, 9110)] });
  assert.equal(upDone.path.length, 1, "a finished search's way is the plugin's as before");
  bot.emit("goal_reached" as never, goal as never);
  await walking;
  assert.equal(bot.listenerCount("blockUpdate"), 0, "its listener gone");
});
