// The lava bridge's rules (5k): where a bridge counts as over lava, the gap on the way, and when a
// bridge is allowed.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { FAR_BELOW, LAVA_BRIDGE_MIN_BLOCKS, LAVA_BRIDGE_RESERVE, belowTheBridge, bridgeBlocks, firstBridge, lavaBridgeVerdict, lavaGapOnTheWay, overDeadlyDrop, overLava } from "./lavaBridge";
import { bridgeableCell } from "./nav";

const at = (blocks: Record<string, string>) => (p: Vec3) => {
  const name = blocks[`${p.x},${p.y},${p.z}`] ?? (p.y <= 0 ? "stone" : "air");
  return { name, boundingBox: ["air", "lava", "water"].includes(name) ? "empty" : "block" };
};

test("over lava: lava within 6 under the floor's cell with nothing solid between", () => {
  // Feet at y 5: the floor's cell at 4, the lava at 2 or 3.
  assert.equal(overLava(at({ "0,3,0": "lava" }), { x: 0, y: 5, z: 0 }), true);
  assert.equal(overLava(at({ "0,4,0": "cobblestone", "0,2,0": "lava" }), { x: 0, y: 5, z: 0 }), true, "a placed block as the floor: still over lava");
  assert.equal(overLava(at({ "0,3,0": "stone", "0,2,0": "lava" }), { x: 0, y: 5, z: 0 }), false, "stone between: firm");
  assert.equal(overLava(at({}), { x: 0, y: 5, z: 0 }), false);
  assert.equal(overLava(at({ "0,-5,0": "lava" }), { x: 0, y: 5, z: 0 }), false, "deeper than 6");
});

/** Stone floor at y 4 (feet 5) from x -5 to 20 along z 0; lava at y 3 under x 3..14 (no floor there). */
function channel(extra: Record<string, string> = {}): (p: Vec3) => { name: string; boundingBox: string } {
  const blocks: Record<string, string> = {};
  for (let x = -5; x <= 20; x++) for (let z = -3; z <= 3; z++) blocks[`${x},4,${z}`] = x >= 3 && x <= 14 ? "air" : "stone";
  for (let x = 3; x <= 14; x++) for (let z = -3; z <= 3; z++) blocks[`${x},3,${z}`] = "lava";
  return at({ ...blocks, ...extra });
}

test("the lava gap on the straight way: its shore, length and the firm cell beyond; none round it or where it cannot be bridged", () => {
  const gap = lavaGapOnTheWay(channel(), new Vec3(0, 5, 0), { x: 18.5, y: 5, z: 0.5 })!;
  assert.ok(gap, "a gap");
  assert.deepEqual([gap.shore.x, gap.length, gap.span, gap.far.x, gap.dir.x, gap.dir.z], [2, 12, 12, 15, 1, 0]);
  assert.equal(lavaGapOnTheWay(channel(), new Vec3(0, 5, 0), { x: -4.5, y: 5, z: 0.5 }), null, "the other way: no lava");
  assert.equal(lavaGapOnTheWay(channel({ "8,6,0": "stone" }), new Vec3(0, 5, 0), { x: 18.5, y: 5, z: 0.5 }), null, "a block in the head's way over the lava");
  // The lava at the floor's own level: no bridge (a block above it at least).
  assert.equal(lavaGapOnTheWay(channel({ "8,4,0": "lava" }), new Vec3(0, 5, 0), { x: 18.5, y: 5, z: 0.5 }), null);
  // k6b: the far end a wall (firm under it, but no room for the body): a bridge there gets nowhere.
  assert.equal(lavaGapOnTheWay(channel({ "15,5,0": "netherrack", "15,6,0": "netherrack" }), new Vec3(0, 5, 0), { x: 18.5, y: 5, z: 0.5 }), null, "a wall as the far shore");
  assert.equal(lavaGapOnTheWay(channel({ "15,6,0": "netherrack" }), new Vec3(0, 5, 0), { x: 18.5, y: 5, z: 0.5 }), null, "no head room on the far shore");
  assert.equal(lavaGapOnTheWay(channel({ "1,5,0": "stone", "1,6,0": "stone" }), new Vec3(0, 5, 0), { x: 18.5, y: 5, z: 0.5 }), null, "a wall on the straight way before the lava");
  assert.ok(lavaGapOnTheWay(channel({ "15,5,1": "netherrack", "15,6,1": "netherrack" }), new Vec3(0, 5, 0), { x: 18.5, y: 5, z: 0.5 }), "a wall beside the far shore, not on the line: still a gap");
});

test("a gap over a deadly drop (no lava) is one to bridge too: 30 deep, yes; 5 deep, the pathfinder's way (5k)", () => {
  // A floor at y 30 (feet 31) from x -5 to 20, open from x 3 to 14 down to the ground at 0.
  const pit = (depth: number): ((p: Vec3) => { name: string; boundingBox: string }) => {
    const blocks: Record<string, string> = {};
    const top = depth;
    for (let x = -5; x <= 20; x++) for (let z = -3; z <= 3; z++) blocks[`${x},${top},${z}`] = x >= 3 && x <= 14 ? "air" : "stone";
    for (let x = -5; x <= 20; x++) for (let z = -3; z <= 3; z++) for (let y = 1; y < top; y++) blocks[`${x},${y},${z}`] = x >= 3 && x <= 14 ? "air" : "stone";
    return at(blocks);
  };
  const deep = pit(30);
  assert.equal(overDeadlyDrop(deep, { x: 8, y: 31, z: 0 }), true);
  const gap = lavaGapOnTheWay(deep, new Vec3(0, 31, 0), { x: 18.5, y: 31, z: 0.5 })!;
  assert.ok(gap, "a gap over the 30-deep pit");
  assert.deepEqual([gap.shore.x, gap.length, gap.far.x], [2, 12, 15]);
  const shallow = pit(5);
  assert.equal(overDeadlyDrop(shallow, { x: 8, y: 6, z: 0 }), false);
  assert.equal(lavaGapOnTheWay(shallow, new Vec3(0, 6, 0), { x: 18.5, y: 6, z: 0.5 }), null, "5 deep: the pathfinder's way");
});

function botWith(options: { health?: number; cobblestone?: number }): Bot {
  return {
    entity: { position: new Vec3(0.5, 64, 0.5) },
    health: options.health ?? 20,
    entities: {},
    inventory: { items: () => (options.cobblestone ? [{ name: "cobblestone", count: options.cobblestone }] : []) }
  } as unknown as Bot;
}

test("a bridge is allowed with health and blocks for it and its reserve; not at low health or with few blocks", () => {
  assert.deepEqual(bridgeBlocks(botWith({ cobblestone: 32 })), { name: "cobblestone", count: 32 });
  assert.deepEqual(lavaBridgeVerdict(botWith({ cobblestone: 32 }), 12), { ok: true });
  assert.match((lavaBridgeVerdict(botWith({ cobblestone: 32, health: 12 }), 12) as { why: string }).why, /health 12/);
  assert.match((lavaBridgeVerdict(botWith({ cobblestone: 18 }), 12) as { why: string }).why, new RegExp(`18 blocks .* ${12 + LAVA_BRIDGE_RESERVE} wanted`));
  assert.match((lavaBridgeVerdict(botWith({ cobblestone: LAVA_BRIDGE_MIN_BLOCKS - 1 }), 2) as { why: string }).why, /blocks to bridge with/);
});

test("a lake 50 wide with an island of 3 in it: one bridge over both stretches, the island walked; land longer than 3 is the far shore; past 64 none (5m)", () => {
  // Stone floor at y 4 (feet 5) from x -5 to 60; lava at y 3 under x 3..52, but the island x 25..27 keeps its floor.
  const lake = (island: [number, number], end = 52) => {
    const blocks: Record<string, string> = {};
    for (let x = -5; x <= 90; x++) for (let z = -3; z <= 3; z++) {
      const water = x >= 3 && x <= end && !(x >= island[0] && x <= island[1]);
      blocks[`${x},4,${z}`] = water ? "air" : "stone";
      if (x >= 3 && x <= end) blocks[`${x},3,${z}`] = water ? "lava" : "stone";
    }
    return at(blocks);
  };
  const gap = lavaGapOnTheWay(lake([25, 27]), new Vec3(0, 5, 0), { x: 58.5, y: 5, z: 0.5 }, 64)!;
  assert.ok(gap, "a gap across the island");
  assert.deepEqual([gap.shore.x, gap.length, gap.span, gap.far.x], [2, 47, 50, 53]);
  // Land of 5: the far shore is there.
  const two = lavaGapOnTheWay(lake([25, 29]), new Vec3(0, 5, 0), { x: 58.5, y: 5, z: 0.5 }, 64)!;
  assert.deepEqual([two.length, two.span, two.far.x], [22, 22, 25]);
  // 70 wide with no island: past LAVA_BRIDGE_MAX, no bridge.
  assert.equal(lavaGapOnTheWay(lake([200, 200], 72), new Vec3(0, 5, 0), { x: 80.5, y: 5, z: 0.5 }, 90), null);
});

test("firstBridge (5q): the first run of level steps onto placed blocks over lava on a planned way, its shore and far shore", () => {
  const step = (x: number, place: boolean, y = 5) => ({ x, y, z: 0, toBreak: [], toPlace: place ? [{ x: x - 1, y: y - 1, z: 0, dx: 1, dy: 0, dz: 0 }] : [] });
  const path = [step(1, false), step(2, false), ...Array.from({ length: 12 }, (_, i) => step(3 + i, true)), step(15, false), step(16, false)];
  const gap = firstBridge(channel(), path, new Vec3(0, 5, 0))!;
  assert.ok(gap);
  assert.deepEqual([gap.shore.x, gap.shore.y, gap.dir.x, gap.dir.z, gap.length, gap.span, gap.far.x], [2, 5, 1, 0, 12, 12, 15]);
  // A placed block over firm ground (the plugin's own bridging over a small gap): no lava bridge.
  assert.equal(firstBridge(channel(), [step(1, true), step(2, false)], new Vec3(0, 5, 0)), null);
  // No firm ground after the run on the plan: none; on a plan out of time, its last run to its end.
  assert.equal(firstBridge(channel(), path.slice(0, 10), new Vec3(0, 5, 0)), null);
  const dangling = firstBridge(channel(), path.slice(0, 10), new Vec3(0, 5, 0), true)!;
  assert.deepEqual([dangling.shore.x, dangling.length, dangling.far.x], [2, 8, 10]);
  // 11t: the run's next step not straight on onto firm ground (here a turn: z + 1 after the run): built to its own last block.
  const turned = [...path.slice(0, 14), { x: 14, y: 5, z: 1, toBreak: [], toPlace: [] }];
  const t = firstBridge(channel(), turned, new Vec3(0, 5, 0))!;
  assert.deepEqual([t.shore.x, t.length, t.span, t.far.x, t.far.z], [2, 12, 12, 14, 0]);
});

test("bridgeableCell (5q): not burning, a block above the lava at least", () => {
  assert.equal(bridgeableCell(channel(), new Vec3(8, 5, 0)), true, "over the channel: the floor's cell open, lava under it");
  assert.equal(bridgeableCell(channel(), new Vec3(8, 4, 0)), false, "the floor's cell itself, the lava right under: no");
  assert.equal(bridgeableCell(channel({ "8,4,0": "lava" }), new Vec3(8, 5, 0)), false, "lava at the floor's level");
});

test("belowTheBridge (5q): a magma cube far under the feet does not count for the bridge's 16; a ghast or a blaze does", () => {
  assert.equal(belowTheBridge("magma_cube", 32, 65), true);
  assert.equal(belowTheBridge("magma_cube", 65 - FAR_BELOW + 1, 65), false, "near the bridge's height");
  assert.equal(belowTheBridge("ghast", 32, 65), false);
  assert.equal(belowTheBridge("blaze", 40, 65), false);
  assert.equal(belowTheBridge("skeleton", 40, 65), false);
});

test("14e (review): with bridgeless movements (the hunt on foot in a forest found) the straight gap on the way is not looked at, the walk is the run's; else it is", async () => {
  const { bridgelessMovements, runGoalOrBridge } = await import("./lavaBridge");
  const said: string[] = [];
  const bot = {
    entity: { position: new Vec3(0.5, 5, 0.5) },
    health: 20,
    entities: {},
    inventory: { items: () => [] },
    blockAt: channel(),
    pathfinder: { movements: {} },
    emit: (event: string, what: string) => void (event === "lava_bridge" && said.push(what))
  } as unknown as Bot;
  const runs: string[] = [];
  const run = async (_c: unknown, _g: unknown, _ms: number, what: string): Promise<number> => {
    runs.push(what);
    return 0;
  };
  const ctx = { bot, signal: new AbortController().signal } as unknown as Parameters<typeof runGoalOrBridge>[0];
  const goal = {} as Parameters<typeof runGoalOrBridge>[1];
  // The usual movements: the gap of 12 straight on is looked at (no blocks carried: no bridge, said so), then the run.
  await runGoalOrBridge(ctx, goal, 5000, "walk", { x: 18.5, z: 0.5 }, run as never, false);
  assert.equal(runs.length, 1);
  assert.match(said.join(" | "), /a lava gap of 12 on the way, no bridge/);
  // Bridgeless: the run alone, nothing said of a gap.
  said.length = 0;
  (bot as unknown as { pathfinder: { movements: object } }).pathfinder.movements = bridgelessMovements({});
  await runGoalOrBridge(ctx, goal, 5000, "walk", { x: 18.5, z: 0.5 }, run as never, false);
  assert.equal(runs.length, 2);
  assert.deepEqual(said, []);
});
