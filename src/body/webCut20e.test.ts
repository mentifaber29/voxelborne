// Round 20e (docs/phases/20e.md), z20a-s1's cobwebs: the pure decisions (the webs of the box and their order, the walk's web
// dig with and without a sword, the cut out of a web, the walk to a spawner giving way) and the plugin's own A* over the death
// world's spider corridor (the fixture 20e-z20a-s1-webs as at 348.28 min, testing/site20e.ts), offline: with no sword carried and
// the rule of nav.ts no plan digs a web; with a sword the plan cuts its lane as the run's walk did.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { goals, Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { NO_WEB_DIG, carriesSword, cobwebKnobs, cutOutWanted, webCellsOfBox, webDigCost, websPastDrop } from "./cobweb";
import { planClutchDrops } from "./clutchDrop";
import { keepDropsOffWebs, keepOffLavaAndFire } from "./nav";
import { AT_HAND_MOST, HIT_QUIET_MS, judgePutOut, walkGivesWay, type Spawner } from "./spawners";
import { SPAWNER, atTheStart } from "./testing/site20e";
import { siteRegistry, siteWorld } from "./testing/siteWorld";
import { withCells } from "./testing/stair16o";

/* eslint-disable @typescript-eslint/no-require-imports */
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): { status: string; path: Array<Vec3 & { toBreak: Vec3[] }> } };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => unknown;
/* eslint-enable @typescript-eslint/no-require-imports */

const key = (c: { x: number; y: number; z: number }): string => `${c.x},${c.y},${c.z}`;

test("20e webCellsOfBox: every web cell the box overlaps, the eyes' cell first, then from the eyes out", () => {
  // The line's stay (webSpawner20e line 1, 13.3 s): the feet at (3752.7, -6.1, 16279.4), the web at (3752, -7, 16279) under them.
  const webs = new Set(["3752,-7,16279", "3753,-7,16279", "3752,-5,16279", "3751,-6,16279"]);
  const isWeb = (p: Vec3): boolean => webs.has(key(p));
  const cells = webCellsOfBox(isWeb, { x: 3752.7, y: -6.1, z: 16279.4 }).map(key);
  // The box spans x 3752.4 to 3753.0 (one column: 3753.0 is the next cell's edge), y -6.1 to -4.3 (cells -7, -6, -5), z 16279.1 to 16279.7.
  assert.deepEqual(cells, ["3752,-5,16279", "3752,-7,16279"], "the eyes' web (y -4.48 is in -5) first, then the feet's");
  // A box across a cell's edge, on the floor (y -7 to -5.2: cells -7 and -6): both columns, not the web at -5 over the head.
  const wide = webCellsOfBox(isWeb, { x: 3752.85, y: -7, z: 16279.5 }).map(key);
  assert.deepEqual(new Set(wide), new Set(["3752,-7,16279", "3753,-7,16279"]));
  assert.deepEqual(webCellsOfBox(() => false, { x: 0.5, y: 0, z: 0.5 }), []);
});

test("20e webDigCost: a web is dug by a walk only with a sword carried; nothing else is touched", () => {
  assert.equal(webDigCost("cobweb", () => true), 0);
  assert.equal(webDigCost("cobweb", () => false), NO_WEB_DIG);
  assert.ok(NO_WEB_DIG >= 100, "the plugin's bar (safeToBreak: exclusionBreak < 100)");
  let asked = 0;
  assert.equal(
    webDigCost("deepslate", () => {
      asked += 1;
      return false;
    }),
    0
  );
  assert.equal(asked, 0, "the inventory is asked only for a web");
});

test("20e carriesSword: in the inventory or the off hand", () => {
  const bot = (items: string[], off: string | null): Parameters<typeof carriesSword>[0] => ({ inventory: { items: () => items.map((name) => ({ name })), slots: Object.assign(new Array(46).fill(null), { 45: off ? { name: off } : null }) } });
  assert.ok(carriesSword(bot(["cobblestone", "stone_sword"], "shield")));
  assert.ok(carriesSword(bot(["cobblestone"], "iron_sword")));
  assert.ok(!carriesSword(bot(["cobblestone", "iron_pickaxe", "shears"], "shield")));
});

test("20e cutOutWanted: in a web with a sword, unless a dig of one of its cells is under way or a mob strikes at hand", () => {
  assert.ok(cutOutWanted({ webs: 1, sword: true, diggingWeb: false }));
  assert.ok(!cutOutWanted({ webs: 0, sword: true, diggingWeb: false }), "out of webs");
  assert.ok(!cutOutWanted({ webs: 2, sword: false, diggingWeb: false }), "no sword: as before");
  assert.ok(!cutOutWanted({ webs: 1, sword: true, diggingWeb: true }), "the walk's own cut of the web it was pushed into goes on");
  assert.ok(!cutOutWanted({ webs: 4, sword: true, diggingWeb: false, atHand: 2 }), "a mob that strikes at hand: the fight first (handFirst)");
  assert.ok(cutOutWanted({ webs: 4, sword: true, diggingWeb: false, atHand: 0 }), "none at hand any more: the cut");
});

test("20e walkGivesWay: the walk to a spawner gives way to a blow, a second mob at hand or about it; the dig in reach never", () => {
  const quiet = { walk: true, hitMsAgo: null, atHand: 0, crowdAbout: 0 };
  assert.equal(walkGivesWay(quiet), null);
  assert.match(walkGivesWay({ ...quiet, hitMsAgo: 480, hitBy: "cave_spider" }) ?? "", /hit by cave spider 0\.5 s ago on the walk to it/);
  assert.equal(walkGivesWay({ ...quiet, hitMsAgo: HIT_QUIET_MS + 1, hitBy: "cave_spider" }), null, "a blow long ago");
  assert.match(walkGivesWay({ ...quiet, atHand: AT_HAND_MOST + 1 }) ?? "", /2 mobs at hand/);
  assert.equal(walkGivesWay({ ...quiet, atHand: AT_HAND_MOST }), null);
  assert.match(walkGivesWay({ ...quiet, crowdAbout: AT_HAND_MOST + 1 }) ?? "", /2 mobs that strike about it/);
  assert.equal(walkGivesWay({ walk: false, hitMsAgo: 100, hitBy: "cave_spider", atHand: 3, crowdAbout: 5 }), null, "in reach: the dig goes on");
});

test("20e judgePutOut: no walk to the spawner while a blow is that recent; the dig in reach and the line as before", () => {
  const s: Spawner = { ...SPAWNER, kind: "cave_spider", since: 0 };
  const base = { spawner: s, distance: 10.7, seen: true, kept: false, means: "mine" as const, atHand: 0, now: 1000, quietUntil: 0, walk: true, crowdAbout: 0 };
  assert.match(judgePutOut(base) ?? "", /a cave spider spawner at \(3752, -7, 16285\) 10\.7 off: put out of action \(mined with the pickaxe\)/);
  assert.equal(judgePutOut({ ...base, hitMsAgo: 2100 }), null, "bitten 2.1 s ago (line 1 at 29.26: fight_close cut for the walk)");
  assert.ok(judgePutOut({ ...base, hitMsAgo: HIT_QUIET_MS + 100 }), "quiet again");
  assert.ok(judgePutOut({ ...base, hitMsAgo: null }), "no blow");
  assert.ok(judgePutOut({ ...base, hitMsAgo: undefined }), "the knob off: not given");
  assert.ok(judgePutOut({ ...base, walk: false, distance: 3, hitMsAgo: 100 }), "in reach: mined at once as before");
});

// ---- the plugin's A* over the spider corridor ------------------------------------------------------------------------

const world = siteWorld(atTheStart(), (_x, y) => (y < 0 ? "minecraft:deepslate" : "minecraft:stone"));

function plannerBot(): Bot {
  return {
    world,
    registry: siteRegistry,
    version: "1.21.11",
    entity: { id: 1, position: new Vec3(0, 0, 0), effects: {}, onGround: true },
    entities: {},
    game: { minY: -64, height: 384, dimension: "minecraft:overworld" },
    inventory: { items: () => [], slots: [] },
    blockAt: (p: Vec3) => world.getBlock(p),
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => null, isMoving: () => false }
  } as unknown as Bot;
}

/** A walk that may dig (setupNavigation's settings) from the corridor's south end to the spawner's dig reach; `rule`: nav.ts's 20e rule with `sword`. */
function plan(rule: boolean, sword: boolean): { status: string; webs: string[] } {
  const bot = plannerBot();
  const m = new Movements(bot);
  m.canDig = true;
  m.allowSprinting = true;
  m.allowParkour = true;
  m.allow1by1towers = false;
  m.maxDropDown = 4;
  m.dontCreateFlow = true;
  (m as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [];
  // Rock is off the table here (a pickaxe's tunnel past the webs is another question): the corridor's own floor and webs only.
  m.exclusionAreasBreak.push((b: { name?: string }) => (b.name === "cobweb" ? 0 : 100));
  if (rule) m.exclusionAreasBreak.push((b: { name?: string }) => (b.name ? webDigCost(b.name, () => sword) : 0));
  const from = new Vec3(3752, -7, 16276);
  const r = new AStar(new Move(from.x, from.y, from.z, 0, 0), m, new goals.GoalNear(SPAWNER.x, SPAWNER.y, SPAWNER.z, 4), 3000, 3000).compute();
  const webs = r.path.flatMap((n) => (n.toBreak ?? []).filter((c) => world.getBlock(c)?.name === "cobweb").map(key));
  return { status: r.status, webs };
}

test("20e the fixture: the corridor's lane as at 348.28 (the seven cut webs back) and the spawner", () => {
  for (const c of ["3752,-7,16277", "3752,-6,16278", "3752,-7,16279", "3752,-7,16282"]) {
    const [x, y, z] = c.split(",").map(Number);
    assert.equal(world.getBlock(new Vec3(x, y, z))?.name, "cobweb", c);
  }
  assert.equal(world.getBlock(new Vec3(SPAWNER.x, SPAWNER.y, SPAWNER.z))?.name, "spawner");
});

test("20e the walk to the spawner through the webs: cut with a sword (the run's lane); with none and nav.ts's rule no web is dug", () => {
  const line = plan(false, false);
  assert.equal(line.status, "success", "the line: a way");
  assert.ok(line.webs.length > 0, `the line digs webs with no sword: ${line.webs.join(" ")}`);
  const sword = plan(true, true);
  assert.equal(sword.status, "success");
  assert.ok(sword.webs.length > 0, `with a sword the webs in the way are cut: ${sword.webs.join(" ")}`);
  const none = plan(true, false);
  assert.deepEqual(none.webs, [], `no sword: no web dug (${none.status})`);
  assert.notEqual(none.status, "success", "and here no way: the corridor is webs from wall to wall");
});

test("20e websPastDrop: the webs beyond the drop's landing at the heights the box falls past, not dug; else none", () => {
  const webs = new Set(["3753,-6,16283"]);
  const isWeb = (p: Vec3): boolean => webs.has(key(p));
  const node = { x: 3753, y: -5, z: 16281 };
  const south = { x: 0, z: 1 };
  const keys = (cells: Vec3[]): string[] => cells.map(key);
  // The fix arm's drop (webSpawner20e fix, 30.5 s): from (3753, -5, 16281) to the landing (3753, -7, 16282).
  assert.deepEqual(keys(websPastDrop(isWeb, node, south, -7)), ["3753,-6,16283"]);
  assert.deepEqual(keys(websPastDrop(isWeb, node, south, -7, [{ x: 3753, y: -6, z: 16283 }])), [], "a drop that digs it");
  assert.deepEqual(keys(websPastDrop(isWeb, node, { x: 0, z: -1 }, -7)), [], "the other way: none beyond");
  assert.deepEqual(keys(websPastDrop(isWeb, node, south, -5)), [], "no drop: a level step is the diagonal's and the walk's own");
  assert.deepEqual(keys(websPastDrop((p) => key(p) === "3753,-8,16283", node, south, -7)), [], "below the landing's feet: not passed");
  const column = new Set(["3753,-4,16283", "3753,-7,16283"]);
  assert.deepEqual(keys(websPastDrop((p) => column.has(key(p)), node, south, -7)), ["3753,-4,16283", "3753,-7,16283"], "the head's height at the ledge down to the landing's feet, the top first");
});

test("20e the fix arm's drop on the place: with nav.ts's rule the drop cuts the web beyond its landing first; the plugin's own drops past it", () => {
  // The fix arm's walk at 30.1 s: on its cobblestone over the lane x 3753 at (3753, -5, 16281), the webs of that lane at y -6
  // cut up to 16282 (16278, 16279, 16282) and the cells under its feet laid with cobblestone (16277 to 16281).
  const placed = withCells(atTheStart(), [
    ...[16277, 16278, 16279, 16280, 16281].map((z) => ({ x: 3753, y: -6, z, state: "minecraft:cobblestone" })),
    { x: 3753, y: -6, z: 16282, state: "minecraft:air" }
  ]);
  const w = siteWorld(placed, (_x, y) => (y < 0 ? "minecraft:deepslate" : "minecraft:stone"));
  // The run's stone sword for the webs (tools.ts chooseTool: the cheapest sword), as the pathfinder's own pick.
  const sword = { type: siteRegistry.itemsByName.stone_sword.id, nbt: null };
  const base = plannerBot() as unknown as Record<string, unknown>;
  const bot = { ...base, health: 20, world: w, blockAt: (p: Vec3) => w.getBlock(p), pathfinder: { bestHarvestTool: (b: { name: string }) => (b.name === "cobweb" ? sword : null), isMoving: () => false } } as unknown as Bot;
  const from = new Vec3(3753, -5, 16281);
  const pastWebs = (rule: boolean): { status: string; drops: string[] } => {
    const was = cobwebKnobs.dropClear;
    cobwebKnobs.dropClear = rule;
    try {
      const m = new Movements(bot);
      m.canDig = true;
      m.allowSprinting = true;
      m.allowParkour = true;
      m.allow1by1towers = false;
      m.maxDropDown = 4;
      m.dontCreateFlow = true;
      (m as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [];
      m.exclusionAreasBreak.push((b: { name?: string }) => (b.name === "cobweb" ? 0 : 100));
      // In setupNavigation's order: the clutch's wrapper of the drop (walkOn.ts) replaces it with the plugin's own; the web's
      // rule comes after it (the line before the fix's first server reps had it under the clutch's, and lost).
      keepOffLavaAndFire(bot, m);
      planClutchDrops(bot, m);
      keepDropsOffWebs(bot, m);
      const r = new AStar(new Move(from.x, from.y, from.z, 0, 0), m, new goals.GoalNear(SPAWNER.x, SPAWNER.y, SPAWNER.z, 3), 3000, 3000).compute();
      const path = [Object.assign(from.clone(), { toBreak: [] as Vec3[] }), ...r.path];
      const isWeb = (p: Vec3): boolean => w.getBlock(p)?.name === "cobweb";
      const drops: string[] = [];
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1];
        const b = path[i];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        if (b.y >= a.y || Math.abs(dx) + Math.abs(dz) !== 1) continue;
        const webs = websPastDrop(isWeb, a, { x: dx, z: dz }, b.y, b.toBreak ?? []);
        if (webs.length > 0) drops.push(`${a} -> ${b} past ${webs.join(" ")}`);
      }
      return { status: r.status, drops };
    } finally {
      cobwebKnobs.dropClear = was;
    }
  };
  const line = pastWebs(false);
  assert.equal(line.status, "success");
  assert.ok(line.drops.length > 0, `the plugin's own plan drops past a web: ${JSON.stringify(line)}`);
  const fix = pastWebs(true);
  assert.deepEqual(fix.drops, [], `with the rule: ${JSON.stringify(fix)}`);
  assert.equal(fix.status, "success", "and the spawner is still reached");
});
