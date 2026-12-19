// Round 20e6 (docs/phases/20e6.md), the owner's word on 20e4's questions 3 and 5 (2026-12-05): with neither a sword nor
// shears carried, the walks dig no block behind a cobweb and take no move over one. The pure halves (webWalks.ts: the column under
// a move, the dig a web hides, the stand's eyes) and the plugin's own A* over z20a-s1's place (the fixture 20e-z20a-s1-webs, the
// cave under it open): the walk to a side of the spawner from where 20e4's q92a4 rep 4 began it, (3751, -7, 16277).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { goals, Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { planClutchDrops } from "./clutchDrop";
import { cobwebKnobs, webDigCost } from "./cobweb";
import { bridgeOverDropCost, keepDropsOffWebs, keepOffLavaAndFire } from "./nav";
import { cellReadOf, sideStands } from "./spawnerSide";
import { SPAWNER, atTheStart } from "./testing/site20e";
import { siteRegistry, siteWorld } from "./testing/siteWorld";
import { WEB_UNDER_CELLS, keepWalksOffWebs, moveOverWeb, standEyes, webHidesDig, webUnder, type FallAt, type PlanMove } from "./webWalks";

/* eslint-disable @typescript-eslint/no-require-imports */
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): { status: string; path: PlanMove[] } };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => unknown;
/* eslint-enable @typescript-eslint/no-require-imports */

afterEach(() => {
  cobwebKnobs.digPast = true;
  cobwebKnobs.overWebs = true;
});

const key = (p: { x: number; y: number; z: number }): string => `${p.x},${p.y},${p.z}`;

/** A column read from a map of cells (`w` web, `#` solid), open elsewhere. */
function columnAt(cells: Record<string, "w" | "#">): FallAt {
  return (x, y, z) => {
    const c = cells[`${x},${y},${z}`];
    return c === "w" ? "web" : c === "#" ? "stop" : "open";
  };
}

test("20e6 webUnder: the first cell a falling box does not pass, a web: that web; solid first, or none within the depth: null", () => {
  assert.deepEqual(webUnder(columnAt({ "0,-1,0": "w" }), 0, 0, 0), { x: 0, y: -1, z: 0 });
  assert.equal(webUnder(columnAt({ "0,-1,0": "#", "0,-2,0": "w" }), 0, 0, 0), null, "a floor before it");
  assert.deepEqual(webUnder(columnAt({ "0,-12,0": "w" }), 0, 0, 0), { x: 0, y: -12, z: 0 }, "a web far down is a web met");
  assert.equal(webUnder(columnAt({ [`0,${-WEB_UNDER_CELLS},0`]: "w" }), 0, 0, 0), null, "beyond the depth: not read");
});

test("20e6 moveOverWeb: a bridge's block over a web; a tower's over its own floor: none; a parkour gap over a web; a gate's use: none", () => {
  // z20a-s1's place, the line's plan: the bridge south at y -5 from the tower's top (3751, -4, 16277), the web at (3751, -6, 16278).
  const at = columnAt({ "3751,-6,16278": "w", "3751,-7,16278": "w", "3751,-8,16278": "#", "3751,-8,16277": "#" });
  const node = { x: 3751, y: -4, z: 16277 };
  const bridge: PlanMove = { x: 3751, y: -4, z: 16278, toPlace: [{ x: 3751, y: -5, z: 16277, dx: 0, dy: 0, dz: 1 }] };
  assert.deepEqual(moveOverWeb(at, node, bridge), { x: 3751, y: -6, z: 16278 });
  const tower: PlanMove = { x: 3751, y: -6, z: 16277, toPlace: [{ x: 3751, y: -8, z: 16277, dx: 0, dy: 1, dz: 0 }] };
  assert.equal(moveOverWeb(at, { x: 3751, y: -7, z: 16277 }, tower), null, "its block into its own cell, its floor under it");
  const gate: PlanMove = { x: 3751, y: -4, z: 16278, toPlace: [{ x: 3751, y: -4, z: 16278, dx: 0, dy: 0, dz: 0, useOne: true }] };
  assert.equal(moveOverWeb(at, node, gate), null);
  // A jump of 3 east over a gap of 2 whose second cell has a web 2 under the floor's height.
  const gap = columnAt({ "2,-3,0": "w" });
  assert.deepEqual(moveOverWeb(gap, { x: 0, y: 0, z: 0 }, { x: 3, y: 0, z: 0, parkour: true }), { x: 2, y: -3, z: 0 });
  assert.equal(moveOverWeb(gap, { x: 0, y: 0, z: 0 }, { x: 2, y: 0, z: 0, parkour: true }), null, "a jump of 2 passes over (1, 0) only");
  assert.equal(moveOverWeb(gap, { x: 0, y: 0, z: 0 }, { x: 3, y: 0, z: 0 }), null, "a plain step: no gap");
});

test("20e6 webHidesDig: none near, or a face past every web: null; every line through a web (or the eyes in one): that web", () => {
  const webs = new Set<string>();
  const isWeb = (x: number, y: number, z: number): boolean => webs.has(`${x},${y},${z}`);
  // 20e3's `sight` place: the eyes at (0.5, 4.62, 0.5), a web at (1, 4, 0), the ore at (2, 4, 0), its west face the one seen.
  const eye = { x: 0.5, y: 4.62, z: 0.5 };
  const ore = { x: 2, y: 4, z: 0 };
  assert.equal(webHidesDig(isWeb, eye, ore), null, "no web: null");
  webs.add("1,4,0");
  assert.deepEqual(webHidesDig(isWeb, eye, ore), { x: 1, y: 4, z: 0 }, "the west face's every point behind the web");
  // From higher up the top face is seen too, over the web.
  assert.equal(webHidesDig(isWeb, { x: 0.5, y: 6.62, z: 0.5 }, ore), null, "the top past the web");
  // The eyes in a web: every line starts in it (the game's ray meets the block the eyes are in).
  webs.clear();
  webs.add("0,4,0");
  assert.deepEqual(webHidesDig(isWeb, eye, { x: 1, y: 3, z: 0 }), { x: 0, y: 4, z: 0 });
  assert.equal(webHidesDig(isWeb, eye, { x: 0, y: 4, z: 0 }), null, "the web it is in: its own cell not counted");
  // z20a-s1's place: from 20e3's refusal stand every line to the spawner crosses a web; from the rail corridor's stand its south
  // face under the webs is seen (20e4's side stand).
  const look = siteWorld(atTheStart(), () => "minecraft:stone");
  const placeWeb = (x: number, y: number, z: number): boolean => look.getBlock(new Vec3(x, y, z))?.name === "cobweb";
  assert.notEqual(webHidesDig(placeWeb, { x: 3751.5, y: -6 + 1.62, z: 16287.4 }, SPAWNER), null);
  assert.equal(webHidesDig(placeWeb, { x: 3751.5, y: -6 + 1.62, z: 16289.5 }, SPAWNER), null);
});

test("20e6 standEyes: the stand's middle; the stand the bot is in (or one up, on a part block) with its own eyes too", () => {
  const node = { x: 10, y: 64, z: 10 };
  const only = standEyes(node, null, null);
  assert.equal(only.length, 1);
  assert.deepEqual([only[0].x, only[0].z], [10.5, 10.5]);
  assert.ok(Math.abs(only[0].y - 65.62) < 1e-9);
  const own = { x: 10.9, y: 65.5, z: 10.2 };
  assert.deepEqual(standEyes(node, { x: 10.9, y: 64, z: 10.2 }, own)[1], own);
  assert.equal(standEyes(node, { x: 10.9, y: 63.5, z: 10.2 }, own).length, 2, "on a slab: planned from the cell over it");
  assert.equal(standEyes(node, { x: 11.2, y: 64, z: 10.2 }, own).length, 1, "another cell");
  assert.equal(standEyes(node, { x: 10.9, y: 62, z: 10.2 }, own).length, 1, "two below");
});

// ---- the plugin's A* over z20a-s1's place ------------------------------------------------------------------------------

/** The place, the cave under its box open down to y -54 (the run's falls landed 46 to 48 below the corridors). */
const world = siteWorld(atTheStart(), (_x, y) => (y > -54 && y < -11 ? "minecraft:air" : y < 0 ? "minecraft:deepslate" : "minecraft:stone"));

function plannerBot(cutter: string | null): Bot {
  const cobble = { type: siteRegistry.itemsByName.cobblestone.id, name: "cobblestone", count: 64 };
  const items = cutter ? [cobble, { type: siteRegistry.itemsByName[cutter].id, name: cutter, count: 1 }] : [cobble];
  return {
    world,
    registry: siteRegistry,
    version: "1.21.11",
    entity: { id: 1, position: new Vec3(3751.5, -7, 16277.5), effects: {}, onGround: true, height: 1.8, width: 0.6 },
    entities: {},
    health: 20,
    game: { minY: -64, height: 384, dimension: "minecraft:overworld" },
    inventory: { items: () => items, slots: [] },
    blockAt: (p: Vec3) => world.getBlock(p),
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => null, isMoving: () => false }
  } as unknown as Bot;
}

const FROM = new Vec3(3751, -7, 16277);

/** The walk to a side of the spawner past its webs (20e4's putOutPastWebs: any of its stands), with setupNavigation's rules that shape it here. */
function sideWalk(cutter: string | null): { status: string; path: PlanMove[]; over: string[]; end: string } {
  const bot = plannerBot(cutter);
  const stands = sideStands(cellReadOf(bot as never), SPAWNER, { x: FROM.x + 0.5, y: FROM.y, z: FROM.z + 0.5 }, { count: 16 });
  const m = new Movements(bot);
  m.canDig = true;
  m.allowSprinting = true;
  m.allowParkour = true;
  m.allow1by1towers = true;
  m.maxDropDown = 4;
  m.dontCreateFlow = true;
  (m as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [siteRegistry.itemsByName.cobblestone.id];
  m.exclusionAreasBreak.push((b: { name?: string }) => (b.name ? webDigCost(b.name, () => cutter !== null) : 0));
  // 20e4: the walks there never dig the spawner (spawners.ts withUnbreakable).
  m.exclusionAreasBreak.push((b: { position?: Vec3 }) => (b.position && key(b.position) === key(SPAWNER) ? 100 : 0));
  // nav.ts's bridge rule (a deadly drop under a bridge: never): the cave beside the corridor is one, the webs' column not.
  m.exclusionAreasPlace.push((b: { position?: Vec3 }) => (b.position ? bridgeOverDropCost((q) => world.getBlock(q), b.position) : 0));
  keepOffLavaAndFire(bot, m);
  planClutchDrops(bot, m);
  keepDropsOffWebs(bot, m);
  keepWalksOffWebs(bot, m);
  const goal = new goals.GoalCompositeAny(stands.map((st) => new goals.GoalBlock(st.feet.x, st.feet.y, st.feet.z)));
  const r = new AStar(new Move(FROM.x, FROM.y, FROM.z, 64, 0), m, goal, 10000, 10000).compute();
  const fallAt: FallAt = (x, y, z) => {
    const b = world.getBlock(new Vec3(x, y, z));
    if (!b) return "stop";
    if (b.name === "cobweb") return "web";
    return b.boundingBox !== "empty" || b.name === "water" ? "stop" : "open";
  };
  const over: string[] = [];
  let prev: PlanMove = { x: FROM.x, y: FROM.y, z: FROM.z };
  for (const n of r.path) {
    const web = moveOverWeb(fallAt, prev, n);
    if (web) over.push(`${key(prev)}->${key(n)} over ${key(web)}`);
    prev = n;
  }
  const last = r.path[r.path.length - 1];
  return { status: r.status, path: r.path, over, end: last ? key(last) : "" };
}

test("20e6 the walk to a side on z20a-s1's place: the line towers up and bridges over the corridor's webs; the fix goes round to the same stand", () => {
  cobwebKnobs.overWebs = false;
  cobwebKnobs.digPast = false;
  const line = sideWalk(null);
  assert.equal(line.status, "success");
  // q92a4 rep 4's fall: the box dropped into (3751, -6, 16278), under the first bridge cell.
  assert.ok(line.over.some((o) => o.endsWith("over 3751,-6,16278")), `the line's bridge over the webs: ${line.over.join("; ")}`);
  assert.equal(line.end, "3751,-6,16289", "the rail corridor's stand");
  cobwebKnobs.overWebs = true;
  cobwebKnobs.digPast = true;
  const fix = sideWalk(null);
  assert.equal(fix.status, "success", "a way is still found");
  assert.deepEqual(fix.over, [], "no move over a web");
  assert.equal(fix.end, "3751,-6,16289");
  assert.ok(fix.path.length > line.path.length, `the way round is longer (${fix.path.length} moves against ${line.path.length})`);
});

test("20e6 with a sword or shears carried the rules stand aside: the plan as with the knobs off", () => {
  for (const cutter of ["stone_sword", "shears"]) {
    const fix = sideWalk(cutter);
    cobwebKnobs.overWebs = false;
    cobwebKnobs.digPast = false;
    const line = sideWalk(cutter);
    cobwebKnobs.overWebs = true;
    cobwebKnobs.digPast = true;
    assert.equal(fix.status, "success", cutter);
    assert.deepEqual(fix.path.map(key), line.path.map(key), cutter);
  }
});

/** A bot over a few cells (`w` web, `#` stone, air elsewhere), read through blockAt (no state ids), the feet at `feet`. */
function cellBot(cells: Record<string, "w" | "#">, feet: Vec3, items: string[] = []): Bot {
  return {
    world: {},
    registry: siteRegistry,
    entity: { position: feet, height: 1.8 },
    inventory: { items: () => items.map((name) => ({ name })), slots: [] },
    blockAt: (p: Vec3) => {
      const c = cells[key(p)];
      return c === "w" ? { name: "cobweb", boundingBox: "empty" } : c === "#" ? { name: "stone", boundingBox: "block" } : { name: "air", boundingBox: "empty" };
    }
  } as unknown as Bot;
}

test("20e6 keepWalksOffWebs's dig rule: a move whose dig a web hides from the stand's eyes is no move; a web aside, a cutter, or the knob off: kept", () => {
  // The bot's feet at (0.5, 0, 0.5), its eyes at y 1.62 in the cell (0, 1, 0), a web there: the stone at (1, 1, 0) to dig
  // for the step east is behind it on every line (the game's ray meets the web the eyes are in first).
  const cells: Record<string, "w" | "#"> = { "0,1,0": "w", "1,1,0": "#", "0,-1,0": "#", "1,-1,0": "#", "-1,-1,0": "#" };
  const dig: PlanMove = { x: 1, y: 0, z: 0, toBreak: [new Vec3(1, 1, 0)], toPlace: [] };
  const walk: PlanMove = { x: -1, y: 0, z: 0, toBreak: [], toPlace: [] };
  const from = { x: 0, y: 0, z: 0 };
  const kept = (bot: Bot): string[] => {
    const movements = { getNeighbors: (_node: unknown): PlanMove[] => [dig, walk] };
    keepWalksOffWebs(bot, movements);
    return movements.getNeighbors.call(movements, from as never).map(key);
  };
  assert.deepEqual(kept(cellBot(cells, new Vec3(0.5, 0, 0.5))), ["-1,0,0"], "the dig through the web: no move");
  assert.deepEqual(kept(cellBot(cells, new Vec3(7.5, 0, 0.5))), ["-1,0,0"], "weighed from a stand the bot is not in: its middle's eyes in the web too");
  assert.equal(kept(cellBot(cells, new Vec3(0.5, 0, 0.5), ["iron_sword"])).length, 2, "a sword: the web is cut first (20e3)");
  assert.equal(kept(cellBot(cells, new Vec3(0.5, 0, 0.5), ["shears"])).length, 2, "shears (20e2)");
  assert.equal(kept(cellBot({ ...cells, "0,1,0": undefined as never, "0,1,1": "w" }, new Vec3(0.5, 0, 0.5))).length, 2, "a web aside, not between");
  cobwebKnobs.digPast = false;
  assert.equal(kept(cellBot(cells, new Vec3(0.5, 0, 0.5))).length, 2, "the knob off: as before");
});

test("20e6 keepWalksOffWebs's bridge rule: a bridge over a web is no move; over a floor, with a sword or the knob off: kept", () => {
  // From (0, 3, 0) east: the bridge's block at (1, 2, 0), the column under it open to a web at (1, 0, 0).
  const cells: Record<string, "w" | "#"> = { "1,0,0": "w", "1,-1,0": "#", "0,2,0": "#", "-1,2,0": "#" };
  const bridge: PlanMove = { x: 1, y: 3, z: 0, toBreak: [], toPlace: [{ x: 0, y: 2, z: 0, dx: 1, dy: 0, dz: 0 }] };
  const walk: PlanMove = { x: -1, y: 3, z: 0, toBreak: [], toPlace: [] };
  const from = { x: 0, y: 3, z: 0 };
  const kept = (bot: Bot): string[] => {
    const movements = { getNeighbors: (_node: unknown): PlanMove[] => [bridge, walk] };
    keepWalksOffWebs(bot, movements);
    return movements.getNeighbors.call(movements, from as never).map(key);
  };
  assert.deepEqual(kept(cellBot(cells, new Vec3(0.5, 3, 0.5))), ["-1,3,0"]);
  assert.equal(kept(cellBot({ ...cells, "1,1,0": "#" }, new Vec3(0.5, 3, 0.5))).length, 2, "a floor over the web: the fall stops on it");
  assert.equal(kept(cellBot(cells, new Vec3(0.5, 3, 0.5), ["stone_sword"])).length, 2, "a sword");
  cobwebKnobs.overWebs = false;
  assert.equal(kept(cellBot(cells, new Vec3(0.5, 3, 0.5))).length, 2, "the knob off: as before");
});
