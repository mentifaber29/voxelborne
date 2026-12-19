// Round wedge1 (docs/phases/wedge1.md): the wedge's steps (wedgeSteps, shieldLeftUp, postInTheCell, digPostFirst) and the corner rule
// (diagonalPastRaisedCorner), pure; the corridor's corner of p2b walk-2 on the site's own blocks, and the step past it on
// prismarine's physics: stopped at the corner under the ceiling, walked with the ceiling taken away.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { boxFree, supportingCell } from "./nav";
import { readSite, siteLookup } from "./testing/siteFixture";
import { installUseSlow } from "./useSlow";
import { BODY_HEIGHT, STEP_HEIGHT, diagonalPastRaisedCorner, digPostFirst, digThePostFirst, forgetPost, markPost, postInTheCell, shieldLeftUp, stateBoxes, wedgeKnobs, wedgeSteps, type CellAt, type CellBox } from "./wedge";

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("minecraft-data")("1.21.11");
const Block = require("prismarine-block")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
const { Physics, PlayerState } = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] }));
/* eslint-enable @typescript-eslint/no-require-imports */

test("wedge1 wedgeSteps: onto the block stood on only with no floor under the middle and a block beside; the shield only when left up; the knobs off: nothing", () => {
  const on = { onto: true, shield: true };
  const off = { onto: false, shield: false };
  for (const floorUnderMiddle of [false, true]) {
    for (const standsBeside of [false, true]) {
      for (const shieldLeftUp of [false, true]) {
        const r = { floorUnderMiddle, standsBeside, shieldLeftUp };
        assert.deepEqual(wedgeSteps(r, on), { onto: !floorUnderMiddle && standsBeside, lower: shieldLeftUp }, JSON.stringify(r));
        assert.deepEqual(wedgeSteps(r, off), { onto: false, lower: false }, `the line: ${JSON.stringify(r)}`);
      }
    }
  }
  // wedge2 (docs/phases/wedge2.md): its walk rule beside them, on by default too.
  assert.deepEqual({ ...wedgeKnobs }, { onto: true, shield: true, post: true, corner: true, shieldOnWalk: true });
});

// ---- the corner ---------------------------------------------------------------------------------------------------

const FULL: CellBox = { boundingBox: "block", shapes: [[0, 0, 0, 1, 1, 1]] };
/** A fence post with arms north and south (the corridor's (-757, 61, 579)): 1.5 high. */
const FENCE: CellBox = { boundingBox: "block", shapes: [[0.375, 0, 0, 0.625, 1.5, 1]] };
/** A top slab: its box from 0.5 up. */
const TOP_SLAB: CellBox = { boundingBox: "block", shapes: [[0, 0.5, 0, 1, 1, 1]] };
const AIR: CellBox = { boundingBox: "empty", shapes: [] };

/** A world of cells relative to the node, "dx,dy,dz" to a box; anything else air. */
function cellsOf(cells: Record<string, CellBox>): CellAt {
  return (dx, dy, dz) => cells[`${dx},${dy},${dz}`] ?? AIR;
}

/** The corridor's corner as p2b walk-2 met it: from (0,0,0) diagonally to (-1,-1,+1); the floor a block, both sides' floors fences, the ceiling two over the feet. */
function corridor(over: Record<string, CellBox> = {}): CellAt {
  return cellsOf({
    "0,-1,0": FULL,
    "-1,-1,0": FENCE,
    "0,-1,1": FENCE,
    "-1,-2,1": FULL,
    "0,2,0": FULL,
    "-1,2,0": FULL,
    "0,2,1": FULL,
    "-1,2,1": FULL,
    ...over
  });
}
const DIR = { x: -1, z: 1 };

test("wedge1 diagonalPastRaisedCorner: the corridor's corner (two fences' tops half a block over the floor, the ceiling two over it) is closed, level or down", () => {
  assert.equal(diagonalPastRaisedCorner(corridor(), DIR, -1), true);
  assert.equal(diagonalPastRaisedCorner(corridor(), DIR, 0), true);
  assert.ok(0.5 <= STEP_HEIGHT && 0.5 + BODY_HEIGHT > 2, "a fence's top is a step, the body over it does not fit under a ceiling two high");
});

test("wedge1 diagonalPastRaisedCorner: open with head room (no ceiling, or one whose box begins higher), with a side whose floor is not raised, or a step up", () => {
  const noCeiling = { "0,2,0": AIR, "-1,2,0": AIR, "0,2,1": AIR, "-1,2,1": AIR };
  assert.equal(diagonalPastRaisedCorner(corridor(noCeiling), DIR, -1), false, "the step onto the fences fits");
  const slabs = { "0,2,0": TOP_SLAB, "-1,2,0": TOP_SLAB, "0,2,1": TOP_SLAB, "-1,2,1": TOP_SLAB };
  assert.equal(diagonalPastRaisedCorner(corridor(slabs), DIR, -1), false, "a top slab's box 2.5 over the feet: 0.5 + 1.8 fits");
  assert.equal(diagonalPastRaisedCorner(corridor({ "-1,-1,0": FULL }), DIR, -1), false, "the x side's floor a block level with the start's: the box passes there");
  assert.equal(diagonalPastRaisedCorner(corridor({ "0,-1,1": AIR }), DIR, -1), false, "the z side's floor gone: no raised floor there");
  assert.equal(diagonalPastRaisedCorner(corridor(), DIR, 1), false, "a step up is not this rule's");
  assert.equal(diagonalPastRaisedCorner(corridor({ "0,-1,0": AIR }), DIR, 0), false, "no floor under the start: not this rule's");
});

test("wedge1 diagonalPastRaisedCorner: a wall on one side and a raised floor under a ceiling on the other is closed; two walls are left to the plugin; a wall the step digs is no wall", () => {
  assert.equal(diagonalPastRaisedCorner(corridor({ "-1,0,0": FULL }), DIR, -1), true, "a wall on x, the fence under the ceiling on z");
  assert.equal(diagonalPastRaisedCorner(cellsOf({ "0,-1,0": FULL, "-1,0,0": FULL, "0,0,1": FULL }), DIR, 0), false, "two walls and no raised floor: as before");
  const dug = (dx: number, dy: number, dz: number): boolean => dx === -1 && dy === 0 && dz === 0;
  const walledOnX = corridor({ "-1,0,0": FULL, "-1,-1,0": FULL });
  assert.equal(diagonalPastRaisedCorner(walledOnX, DIR, -1), true);
  assert.equal(diagonalPastRaisedCorner(walledOnX, DIR, -1, dug), false, "the x side's block dug by the step, its floor level: open");
});

test("wedge1 diagonalPastRaisedCorner: a side floor raised more than a step is closed whatever the head room", () => {
  const high: CellBox = { boundingBox: "block", shapes: [[0, 0, 0, 1, 1.5, 1]] };
  const halfFloor: CellBox = { boundingBox: "block", shapes: [[0, 0, 0, 1, 0.5, 1]] };
  // On a bottom slab (its top 0.5 under the feet' cell) beside walls 1.5 high: 1.0 over the floor, no step.
  const at = cellsOf({ "0,-1,0": halfFloor, "-1,-1,0": high, "0,-1,1": high });
  assert.equal(diagonalPastRaisedCorner(at, DIR, 0), true);
});

// ---- the corridor on the site's blocks (fixture 19e-z19g-s8-fortress) -------------------------------------------------

const SITE = readSite("19e-z19g-s8-fortress");
const BOX = { x0: -763, x1: -751, y0: 57, y1: 67, z0: 573, z1: 585 };
/** The walk's own changes before the wedge (wedge1.itest.ts's corridor): the shaft dug, the fence under the next cell dug and a block placed for it. */
const CHANGES: Array<[number, number, number, string]> = [
  [-756, 66, 578, "air"],
  [-756, 65, 578, "air"],
  [-756, 64, 578, "air"],
  [-756, 63, 578, "air"],
  [-757, 61, 578, "netherrack"]
];

function siteWorld(extra: Array<[number, number, number, string]> = []): { getBlock: (p: Vec3) => { boundingBox: string; shapes: number[][]; name: string }; sync: unknown } {
  const w = new WorldFor(null).sync;
  for (let cx = Math.floor(BOX.x0 / 16); cx <= Math.floor(BOX.x1 / 16); cx++) for (let cz = Math.floor(BOX.z0 / 16); cz <= Math.floor(BOX.z1 / 16); cz++) w.setColumn(cx, cz, new ChunkFor({ minY: 0, worldHeight: 256 }));
  const K = SITE.kept;
  const ids = SITE.palette.map((s: string) => Block.fromString(s, 0).stateId as number);
  for (const [y, z, runs] of SITE.rows) {
    if (y < BOX.y0 || y > BOX.y1 || z < BOX.z0 || z > BOX.z1) continue;
    for (const [dx, length, i] of runs) {
      for (let k = 0; k < length; k++) {
        const x = K.x0 + dx + k;
        if (x >= BOX.x0 && x <= BOX.x1) w.setBlockStateId(new Vec3(x, y, z), ids[i]);
      }
    }
  }
  for (const [x, y, z, name] of [...CHANGES, ...extra]) w.setBlockStateId(new Vec3(x, y, z), name === "air" ? 0 : registry.blocksByName[name].defaultState);
  return { getBlock: (p: Vec3) => w.getBlock(p), sync: w };
}

/** The plugin's straight-line check toward its next node (pathfinder physics.js canStraightLine's simulation): reached or not in 200 ticks. */
function straightLine(world: { getBlock: (p: Vec3) => unknown }, from: Vec3, to: Vec3): { reached: boolean; at: Vec3 } {
  const control: Record<string, boolean> = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };
  const bot = { version: "1.21.11", registry, physics: Physics(registry, world), entity: { id: 1, position: from.clone(), velocity: new Vec3(0, 0, 0), onGround: true, yaw: 0, pitch: 0, effects: {}, attributes: undefined }, inventory: { slots: [] }, food: 20, game: { gameMode: "survival" }, jumpTicks: 0, jumpQueued: false, usingHeldItem: false };
  const state = new PlayerState(bot, control);
  for (let i = 0; i < 200; i++) {
    state.yaw = Math.atan2(-(to.x - state.pos.x), -(to.z - state.pos.z));
    state.control.forward = true;
    state.control.sprint = true;
    bot.physics.simulatePlayer(state, world);
    const d = to.minus(state.pos);
    if (Math.abs(d.x) <= 0.35 && Math.abs(d.z) <= 0.35 && Math.abs(d.y) < 1) return { reached: true, at: state.pos.clone() };
  }
  return { reached: false, at: state.pos.clone() };
}

test("wedge1 the corridor of p2b walk-2 on the site's blocks: the plugin's step down from (-757, 62, 578) to (-758, 61, 579) is the corner rule's; its straight line stops at the corner, and walks with the ceiling gone", () => {
  const world = siteWorld();
  const node = { x: -757, y: 62, z: 578 };
  const at: CellAt = (dx, dy, dz) => world.getBlock(new Vec3(node.x + dx, node.y + dy, node.z + dz)) as CellBox;
  assert.equal(world.getBlock(new Vec3(-757, 61, 579)).name, "nether_brick_fence");
  assert.equal(world.getBlock(new Vec3(-758, 61, 578)).name, "nether_brick_fence");
  assert.equal(world.getBlock(new Vec3(-757, 64, 578)).boundingBox, "block", "the ceiling two over the feet");
  assert.equal(diagonalPastRaisedCorner(at, DIR, -1), true);
  const walk = straightLine(world, new Vec3(-756.5, 62, 578.5), new Vec3(-757.5, 61, 579.5));
  assert.equal(walk.reached, false);
  assert.ok(walk.at.x > -757 && walk.at.z < 579, `stopped in its own cell at the corner: (${walk.at.x.toFixed(2)}, ${walk.at.z.toFixed(2)})`);
  const open: Array<[number, number, number, string]> = [
    [-757, 64, 578, "air"],
    [-757, 64, 579, "air"],
    [-758, 64, 578, "air"],
    [-758, 64, 579, "air"]
  ];
  const roofless = siteWorld(open);
  const atRoofless: CellAt = (dx, dy, dz) => roofless.getBlock(new Vec3(node.x + dx, node.y + dy, node.z + dz)) as CellBox;
  assert.equal(diagonalPastRaisedCorner(atRoofless, DIR, -1), false);
  assert.equal(straightLine(roofless, new Vec3(-756.5, 62, 578.5), new Vec3(-757.5, 61, 579.5)).reached, true);
});

test("wedge1 stateBoxes: the corner rule's cells by their state ids give the boxes the plugin's blocks have, and the same verdict at the corridor's corner; none unloaded; no world: null", () => {
  const world = siteWorld();
  const bot = { world: world.sync, registry } as unknown as Bot;
  const boxAt = stateBoxes(bot);
  assert.ok(boxAt);
  for (const [x, y, z] of [[-757, 61, 579], [-758, 61, 578], [-757, 64, 578], [-757, 62, 578], [-757, 61, 578], [-758, 60, 579]] as Array<[number, number, number]>) {
    const b = world.getBlock(new Vec3(x, y, z));
    assert.deepEqual(boxAt(x, y, z), { boundingBox: b.boundingBox, shapes: b.shapes }, `${x},${y},${z} (${b.name})`);
  }
  const node = { x: -757, y: 62, z: 578 };
  assert.equal(diagonalPastRaisedCorner((dx, dy, dz) => boxAt(node.x + dx, node.y + dy, node.z + dz), DIR, -1), true);
  assert.equal(boxAt(-757 + 16 * 8, 62, 578), null, "a column not loaded");
  assert.equal(stateBoxes({ registry } as unknown as Bot), null, "a stand-in bot with no world: the plugin's getBlock");
});

// ---- the shield left up -------------------------------------------------------------------------------------------

function shieldBot(): Bot {
  const slots: Array<{ name: string } | undefined> = [];
  slots[45] = { name: "shield" };
  const bot = Object.assign(new EventEmitter(), {
    version: "1.21.11",
    registry,
    _client: new EventEmitter(),
    entity: { id: 7, position: new Vec3(0.5, 64, 0.5), velocity: new Vec3(0, 0, 0), onGround: true, yaw: 0, pitch: 0, effects: {} },
    inventory: { slots, items: () => slots.filter(Boolean) },
    food: 20,
    game: { gameMode: "survival" },
    setControlState() {
      // no keys
    },
    getControlState: () => false,
    activateItem() {
      // the click
    },
    deactivateItem() {
      // the release
    }
  }) as unknown as Bot;
  Object.defineProperty(bot, "heldItem", { get: () => null });
  installUseSlow(bot);
  return bot;
}

test("wedge1 shieldLeftUp: the off hand's shield up with no guard holding it, in the program's walk; not in a reaction's or fight's walk, not down", () => {
  const bot = shieldBot();
  assert.equal(shieldLeftUp(bot, false), false, "down");
  bot.activateItem(true);
  assert.equal(shieldLeftUp(bot, false), true);
  assert.equal(shieldLeftUp(bot, true), false, "a reaction's or a fight's walk keeps its shield");
  bot.deactivateItem();
  assert.equal(shieldLeftUp(bot, false), false);
});

// ---- the post in the start cell -----------------------------------------------------------------------------------

test("wedge1 postInTheCell: a fence or a wall in the start cell, the body's box clear of it, on the block under it; not a gate, not in it, not over no floor; the knob off: never", () => {
  const read = { name: "nether_brick_fence", boxFree: true, floorUnder: true };
  assert.equal(postInTheCell(read, true), true);
  assert.equal(postInTheCell({ ...read, name: "cobblestone_wall" }, true), true);
  assert.equal(postInTheCell({ ...read, name: "oak_fence" }, true), true);
  assert.equal(postInTheCell({ ...read, name: "oak_fence_gate" }, true), false, "a gate opens");
  assert.equal(postInTheCell({ ...read, name: "nether_brick_stairs" }, true), false, "a stair's step is stood on");
  assert.equal(postInTheCell({ ...read, name: null }, true), false);
  assert.equal(postInTheCell({ ...read, boxFree: false }, true), false, "a box in it: not beside it");
  assert.equal(postInTheCell({ ...read, floorUnder: false }, true), false);
  assert.equal(postInTheCell(read, false), false, "the line");
});

type TestMove = { x: number; y: number; z: number; cost: number; toBreak: Vec3[] };
const moves = (): TestMove[] => [
  { x: -800, y: 59, z: 560, cost: 2, toBreak: [] },
  { x: -803, y: 58, z: 560, cost: 1, toBreak: [new Vec3(-803, 59, 560)] },
  { x: -802, y: 59, z: 561, cost: 1, toBreak: [new Vec3(-802, 59, 560)] }
];

test("wedge1 digPostFirst: every move from the post's cell digs it first, one dig more; a move that digs it already as it was; other nodes and no post as they were", () => {
  const post = new Vec3(-802, 59, 560);
  const from = { x: -802, y: 59, z: 560 };
  const out = digPostFirst(from, moves(), post);
  assert.deepEqual(out.map((m) => m.toBreak.map((b) => `${b.x},${b.y},${b.z}`)), [["-802,59,560"], ["-802,59,560", "-803,59,560"], ["-802,59,560"]]);
  assert.deepEqual(out.map((m) => m.cost), [3, 2, 1]);
  assert.deepEqual(digPostFirst({ x: -801, y: 59, z: 560 }, moves(), post), moves());
  assert.deepEqual(digPostFirst(from, moves(), null), moves());
});

test("wedge1 digThePostFirst: over getNeighbors, the marked post dug first from its cell; the mark dropped once no fence is there, and at forgetPost", () => {
  let block = "nether_brick_fence";
  const bot = { blockAt: () => ({ name: block }) } as unknown as Bot;
  const movements: { getNeighbors: (node: unknown) => TestMove[] } = { getNeighbors: (): TestMove[] => moves() };
  digThePostFirst(bot, movements);
  const from = { x: -802, y: 59, z: 560, cost: 0, toBreak: [] };
  const firstDigs = (): string[] => movements.getNeighbors(from).map((m: TestMove) => (m.toBreak[0] ? `${m.toBreak[0].x},${m.toBreak[0].y},${m.toBreak[0].z}` : "-"));
  assert.deepEqual(firstDigs(), ["-", "-803,59,560", "-802,59,560"], "no mark: the plugin's moves");
  markPost(bot, { x: -802, y: 59, z: 560 });
  assert.deepEqual(firstDigs(), ["-802,59,560", "-802,59,560", "-802,59,560"]);
  forgetPost(bot);
  assert.deepEqual(firstDigs(), ["-", "-803,59,560", "-802,59,560"], "the walk's end");
  markPost(bot, { x: -802, y: 59, z: 560 });
  block = "air";
  assert.deepEqual(firstDigs(), ["-", "-803,59,560", "-802,59,560"], "dug: the mark dropped");
  block = "nether_brick_fence";
  assert.deepEqual(firstDigs(), ["-", "-803,59,560", "-802,59,560"], "and stays dropped");
});

test("wedge1 digThePostFirst: a post the plugin's own rules keep from a dig (safeToBreak) is left, the moves as the plugin made them", () => {
  const bot = { blockAt: () => ({ name: "nether_brick_fence" }) } as unknown as Bot;
  let safe = false;
  const asked: string[] = [];
  const movements: { getNeighbors: (node: unknown) => TestMove[]; getBlock: (pos: Vec3, dx: number, dy: number, dz: number) => { position: Vec3; name: string }; safeToBreak: (block: { position: Vec3 }) => boolean } = {
    getNeighbors: (): TestMove[] => moves(),
    getBlock: (pos: Vec3, dx: number, dy: number, dz: number) => ({ position: pos.offset(dx, dy, dz), name: "nether_brick_fence" }),
    safeToBreak: (block: { position: Vec3 }): boolean => {
      asked.push(`${block.position.x},${block.position.y},${block.position.z}`);
      return safe;
    }
  };
  digThePostFirst(bot, movements);
  const from = { x: -802, y: 59, z: 560, cost: 0, toBreak: [] };
  const firstDigs = (): string[] => movements.getNeighbors(from).map((m: TestMove) => (m.toBreak[0] ? `${m.toBreak[0].x},${m.toBreak[0].y},${m.toBreak[0].z}` : "-"));
  markPost(bot, { x: -802, y: 59, z: 560 });
  assert.deepEqual(firstDigs(), ["-", "-803,59,560", "-802,59,560"], "not safe to break: the plugin's moves");
  assert.deepEqual(asked, ["-802,59,560"], "the post's own block asked");
  safe = true;
  assert.deepEqual(firstDigs(), ["-802,59,560", "-802,59,560", "-802,59,560"]);
  forgetPost(bot);
});

test("wedge1 the knock of p1a rods-2 on the site's blocks: against the fence's face in its cell, the box clear of it, on the brick under it, no block beside to stand on: the post's case", () => {
  const at = siteLookup(SITE);
  const lookup = (q: Vec3): never => at(q) as never;
  const p = new Vec3(-801.925, 59, 560.37);
  const cell = p.floored();
  assert.equal(at(cell)?.name, "nether_brick_fence");
  assert.equal(at(cell.offset(0, -1, 0))?.name, "nether_bricks");
  assert.equal(boxFree(lookup, p), true);
  assert.equal(supportingCell(lookup, p), null, "5q's onto has nothing to put it on");
  assert.equal(postInTheCell({ name: at(cell)?.name ?? null, boxFree: boxFree(lookup, p), floorUnder: at(cell.offset(0, -1, 0))?.boundingBox === "block" }, true), true);
  assert.equal(boxFree(lookup, new Vec3(-801.9, 59, 560.37)), false, "0.025 into the post: a box in it");
});
