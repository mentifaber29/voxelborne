// Round 20b2 (docs/phases/20b2.md), the owner's answers of 2026-12-04 to 20b's three questions, without a server:
//   1. no gate for fire-proof blocks; in the Nether the walk short of them gathers netherrack near and goes on
//      (netherrackGather.ts netherrackToGather, walkLegs.ts legWant and the gather in the straight leg);
//   2. the body's own placing keeps flammable blocks off where lava sets them alight: the walls (wallBlocks.ts wallBlockAt:
//      planks there only when nothing else is carried) and mc.placeNearby (blocks.ts, in the server test);
//   3. the walk's words when the blocks are out name both ways on: mine more netherrack, or a way round the lava.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";
import { flammableFloorKnobs } from "./flammableFloor";
import { GATHER_MARGIN, GATHER_MAX, blocksOutWords, gatherHooks, gatherNetherrack, gatherWhyWords, netherrackKnobs, netherrackToGather } from "./netherrackGather";
import { siteLookup } from "./testing/siteFixture";
import { PORTAL, SHORE, seaSite, shoreCell } from "./testing/sea20b";
import { LEG_BRIDGE_MAX, crossingKnobs, legWant, straightWay, walkInLegs, type Lookup } from "./walkLegs";
import { PLANK_WALLS, wallBlockAt, wallBlockFor, wallBlockOf } from "./wallBlocks";

const asLookup = (look: ReturnType<typeof siteLookup>): Lookup => (p) => {
  const b = look(p);
  return b ? { name: b.name, boundingBox: b.boundingBox } : null;
};
const S = new Vec3(0, 0, 1);

afterEach(() => {
  netherrackKnobs.gather = true;
  netherrackKnobs.wayRound = true;
  flammableFloorKnobs.walls = true;
  flammableFloorKnobs.nearby = true;
  crossingKnobs.whole = true;
  gatherHooks.gather = gatherNetherrack;
});

test("20b2 netherrackToGather: in the Nether with a pickaxe the netherrack short of what the leg wants and a margin; none in the overworld, without a pickaxe, beyond a gather's reach, with nothing short, or with the knob off", () => {
  const nether = { dimension: "minecraft:the_nether", pickaxe: true };
  assert.equal(netherrackToGather({ ...nether, want: 40, carried: 13, netherrack: 13 }), 27 + GATHER_MARGIN, "z20a-s1's 32 west with 13: 27 short");
  assert.equal(netherrackToGather({ ...nether, want: 16, carried: 0, netherrack: 0 }), 16 + GATHER_MARGIN, "z20c-s3's 5 north with none: the verdict's 16");
  assert.equal(netherrackToGather({ ...nether, want: 40, carried: 7, netherrack: 1 }), 39 + GATHER_MARGIN, "z19b-s2's 25 south: 7 cobblestone, 1 netherrack");
  assert.equal(netherrackToGather({ ...nether, want: 40, carried: 40, netherrack: 40 }), 0, "nothing short");
  assert.equal(netherrackToGather({ ...nether, want: null, carried: 30, netherrack: 30 }), 0, "the crossing beyond a gather's reach");
  assert.equal(netherrackToGather({ ...nether, want: 30 + GATHER_MAX + 1, carried: 30, netherrack: 30 }), 0, "more than a stack short");
  assert.equal(netherrackToGather({ ...nether, want: 30 + GATHER_MAX, carried: 30, netherrack: 30 }), GATHER_MAX, "a stack short: a stack");
  assert.equal(netherrackToGather({ dimension: "minecraft:overworld", pickaxe: true, want: 40, carried: 13, netherrack: 13 }), 0, "the overworld");
  assert.equal(netherrackToGather({ dimension: "the_nether", pickaxe: false, want: 40, carried: 13, netherrack: 13 }), 0, "no pickaxe: no dig by hand");
  netherrackKnobs.gather = false;
  assert.equal(netherrackToGather({ ...nether, want: 40, carried: 13, netherrack: 13 }), 0, "the line");
});

test("20b2 the words when the blocks are out: both ways on, mine more netherrack or a way round the lava (the line's: mine more, then walk on)", () => {
  assert.equal(blocksOutWords(), "mine more netherrack or cobblestone (a pickaxe digs them anywhere) and walk on, the bridges built so far stay; or look for a way round the lava");
  netherrackKnobs.wayRound = false;
  assert.equal(blocksOutWords(), "mine more (netherrack, cobblestone: a pickaxe digs them anywhere), then walk on: the bridges built so far stay");
});

test("20b2 the gather's reason in whole clauses: strand12z's walk (z11x-s2's place) kept to why nothing came, the asides out", () => {
  const collectWhy = "mined 4 of 38 netherrack; no more in sight within 24 blocks of where collecting started; 33 skipped because their drops would fall into the lava under them (a block mined over lava is lost, and a bridge's block cuts the bridge)";
  assert.equal(gatherWhyWords(collectWhy), "mined 4 of 38 netherrack; no more in sight within 24 blocks of where collecting started; 33 skipped because their drops would fall into the lava under them");
  assert.equal(gatherWhyWords(collectWhy, 100), "mined 4 of 38 netherrack; no more in sight within 24 blocks of where collecting started");
  assert.equal(gatherWhyWords("out of its 90 s"), "out of its 90 s");
  assert.equal(gatherWhyWords("x".repeat(300)).length, 200);
});

/** A floor at y 63 for x <= 0, the lava sea's top at y 40 under the gap, a far shore from x `far` on (none when null); 12z's and 20b's. */
function sea(far: number | null): Lookup {
  const cell = (name: string) => ({ name, boundingBox: name === "air" || name === "lava" ? "empty" : "block" });
  return (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    if (x < -20 || x > 200 || y < 0 || y > 120) return null;
    if (y <= 39) return cell("netherrack");
    if (y === 40) return cell(x <= 0 || (far !== null && x >= far) ? "netherrack" : "lava");
    if (y <= 63 && (x <= 0 || (far !== null && x >= far))) return cell("netherrack");
    return cell("air");
  };
}

test("20b2 legWant: the bridge and its reserve (16 at least), or the crossing to its far side and the reserve where the bridge ends over the lava; none beyond a gather's reach (z20b-s2's spit with 138 or 30 carried)", () => {
  const E = new Vec3(1, 0, 0);
  const at = new Vec3(0, 64, 0);
  const gapOf = (look: Lookup) => {
    const way = straightWay(look, at, E, 150, LEG_BRIDGE_MAX);
    assert.equal(way.kind, "bridge");
    return way.kind === "bridge" ? way.gap : (null as never);
  };
  const then = { dir: new Vec3(0, 0, 1), until: 0 };
  // A gap of 20 to its far shore: the bridge's 20 and 8.
  assert.equal(legWant(sea(21), gapOf(sea(21)), E, 150, then, 10, false), 28);
  assert.equal(legWant(sea(5), gapOf(sea(5)), E, 150, then, 0, false), 16, "a gap of 4: the verdict's least, 16");
  // A sea of 60: the leg's 32 ends over the lava, the crossing's 60 and 8.
  assert.equal(legWant(sea(61), gapOf(sea(61)), E, 150, then, 30, true), 68);
  // A sea of 100 with 30 carried: 100 is not within 22 and a stack.
  assert.equal(legWant(sea(101), gapOf(sea(101)), E, 150, then, 30, true), null);
  assert.equal(legWant(sea(101), gapOf(sea(101)), E, 150, then, 44, true), 108, "with 44: within 36 and a stack");
  // z20b-s2's spit: the sea south goes on past the box's z 900 (more than 168): none with the run's 138, none with 30.
  const walk = asLookup(siteLookup(seaSite("walk")));
  const feet = shoreCell();
  const until = Math.round(Math.abs(PORTAL.z - SHORE.z));
  const leg = straightWay(walk, feet, S, until, LEG_BRIDGE_MAX);
  assert.ok(leg.kind === "bridge");
  if (leg.kind !== "bridge") return;
  for (const carried of [138, 30]) assert.equal(legWant(walk, leg.gap, S, until, { dir: new Vec3(-1, 0, 0), until: 1 }, carried, true), null, `${carried}`);
});

/** A bot over `lookup` with netherrack and a pickaxe, what the walk in legs reads up to the bridge's first block (its equip throws: the bridge begun). */
function legBot(lookup: Lookup, at: { x: number; y: number; z: number }, netherrack: number, dimension = "minecraft:the_nether", pickaxe = true): { bot: Bot & { begun: number }; items: Array<{ name: string; count: number; type: number; slot: number }> } {
  const items: Array<{ name: string; count: number; type: number; slot: number }> = [];
  for (let left = netherrack, slot = 36; left > 0; left -= 64, slot++) items.push({ name: "netherrack", count: Math.min(64, left), type: 0, slot });
  if (pickaxe) items.push({ name: "iron_pickaxe", count: 1, type: 0, slot: 44 });
  const slots: unknown[] = new Array(46).fill(null);
  for (const it of items) slots[it.slot] = it;
  const bot = Object.assign(new EventEmitter(), {
    begun: 0,
    username: "Rack20b2",
    entity: { position: new Vec3(at.x, at.y, at.z), onGround: true, velocity: new Vec3(0, 0, 0), yaw: 0, pitch: 0, height: 1.8 },
    game: { dimension, minY: 0, height: 256 },
    health: 20,
    food: 20,
    entities: {},
    players: {},
    heldItem: null,
    inventory: { items: () => items, slots },
    blockAt: lookup,
    pathfinder: { thinkTimeout: 10000, setGoal: () => undefined },
    clearControlStates: () => undefined,
    equip: async () => {
      bot.begun += 1;
      throw new Error("the bridge begun");
    }
  });
  return { bot: bot as unknown as Bot & { begun: number }, items };
}

const ctxOf = (bot: Bot): ActionContext => ({ bot, signal: new AbortController().signal, hand: {} as never, activity: { fighting: false } });
const outOfTime = async (): Promise<number> => {
  throw new ActionError("unreachable", "goTo: no path (the plan out of time)", { plan: "timeout" });
};

/** The walk from `at` toward `aim` with the gather stubbed: it brings what it is asked for, up to `brings` (all when null). */
async function walkGathering(lookup: Lookup, at: { x: number; y: number; z: number }, aim: { x: number; y: number; z: number }, netherrack: number, opts: { dimension?: string; pickaxe?: boolean; brings?: number | null } = {}): Promise<{ begun: number; asked: number[]; error: unknown }> {
  const { bot, items } = legBot(lookup, at, netherrack, opts.dimension, opts.pickaxe ?? true);
  const asked: number[] = [];
  gatherHooks.gather = async (_ctx, count) => {
    asked.push(count);
    const got = opts.brings === undefined || opts.brings === null ? count : Math.min(count, opts.brings);
    const stack = items.find((i) => i.name === "netherrack");
    if (stack) stack.count += got;
    else items.push({ name: "netherrack", count: got, type: 0, slot: 37 });
    return { got, why: got < count ? "mined 9 of 24 netherrack; no more in sight within 24 blocks" : "" };
  };
  let error: unknown = null;
  try {
    await walkInLegs(ctxOf(bot), new goals.GoalNear(aim.x, aim.y, aim.z, 3), aim, 60000, `goTo (${aim.x}, ${aim.y}, ${aim.z})`, outOfTime, { bridges: true });
  } catch (e) {
    error = e;
  }
  return { begun: bot.begun, asked, error };
}

test("20b2 the walk short of blocks in the Nether: the netherrack gathered first, then the bridge begun; the line (knob off) ends on the shore with the words of both ways on; none in the overworld, without a pickaxe, or across a sea beyond a gather's reach", async () => {
  const at = { x: 0.5, y: 64, z: 0.5 };
  const aim = { x: 40.5, y: 64, z: 0.5 };
  // A gap of 20 to its far shore with 10 netherrack: 28 wanted, 18 short.
  const fix = await walkGathering(sea(21), at, aim, 10);
  assert.deepEqual(fix.asked, [18 + GATHER_MARGIN]);
  assert.equal(fix.begun, 1, `the bridge begun after the gather: ${String(fix.error)}`);
  netherrackKnobs.gather = false;
  const line = await walkGathering(sea(21), at, aim, 10);
  assert.deepEqual(line.asked, []);
  assert.equal(line.begun, 0);
  assert.match(String((line.error as Error)?.message), /east: a lava bridge of 20 east from \(0, 64, 0\) wanted, and the blocks to bridge with are out \(10 carried, 8 kept in reserve\): mine more netherrack or cobblestone \(a pickaxe digs them anywhere\) and walk on, the bridges built so far stay; or look for a way round the lava/);
  netherrackKnobs.gather = true;
  // A gather that brings too little: the walk ends on the shore and says what it gathered.
  const short = await walkGathering(sea(21), at, aim, 10, { brings: 9 });
  assert.equal(short.begun, 0);
  assert.match(String((short.error as Error)?.message), /9 netherrack gathered within 24 for a lava bridge of 20 east from \(0, 64, 0\) \(28 blocks wanted, 10 carried; mined 9 of 24 netherrack; no more in sight within 24 blocks\); .*the blocks to bridge with are out \(19 carried, 8 kept in reserve\): mine more netherrack/);
  // Not in the overworld, not without a pickaxe.
  assert.deepEqual((await walkGathering(sea(21), at, aim, 10, { dimension: "minecraft:overworld" })).asked, []);
  assert.deepEqual((await walkGathering(sea(21), at, aim, 10, { pickaxe: false })).asked, []);
  // A sea of 100 with 30: beyond a stack's reach, no gather, the crossing's words.
  const wide = await walkGathering(sea(101), at, { x: 150.5, y: 64, z: 0.5 }, 30);
  assert.deepEqual(wide.asked, []);
  assert.equal(wide.begun, 0);
  assert.match(String((wide.error as Error)?.message), /mine more netherrack or cobblestone .* or look for a way round the lava/);
  // A sea of 60 with 40: the leg's 32 would go (40), the crossing wants 68: 28 gathered, then begun.
  const cross = await walkGathering(sea(61), at, { x: 150.5, y: 64, z: 0.5 }, 40);
  assert.deepEqual(cross.asked, [28 + GATHER_MARGIN]);
  assert.equal(cross.begun, 1, String(cross.error));
});

test("20b2 z20b-s2's walk from the spit: no gather with the run's 138 nor with 30 (the sea is wider than a stack more), the words name both ways on", async () => {
  const walk = asLookup(siteLookup(seaSite("walk")));
  for (const n of [138, 30]) {
    const r = await walkGathering(walk, SHORE, PORTAL, n);
    assert.deepEqual(r.asked, [], `${n}`);
    assert.equal(r.begun, 0, `${n}`);
    assert.match(String((r.error as Error)?.message), /south: a lava bridge of 32 south from \(752, 33, 732\) .*or look for a way round the lava/, `${n}`);
  }
});

type It = { name: string; count: number };
const kit = (...pairs: Array<[string, number]>): It[] => pairs.map(([name, count]) => ({ name, count }));

test("20b2 wallBlockAt: where lava sets a block alight a block that does not burn first, planks only with nothing else (a wall of planks before none); elsewhere the line's order, but planks where the blocks that do not burn are wanted for the lit cells still open", () => {
  // Planks and cobblestone: the cobblestone at a lit cell and elsewhere (the pillar's blocks first, as 12n has it).
  const both = kit(["oak_planks", 20], ["cobblestone", 5]);
  assert.equal(wallBlockAt(both, true), "cobblestone");
  assert.equal(wallBlockAt(both, false), "cobblestone");
  // Few cobblestone and lit cells still open: the planks go where lava does not reach, the cobblestone is kept for those.
  assert.equal(wallBlockAt(both, false, 5), "oak_planks", "5 cobblestone for 5 lit cells");
  assert.equal(wallBlockAt(both, false, 4), "cobblestone", "5 for 4: one to spare");
  assert.equal(wallBlockAt(both, true, 9), "cobblestone");
  // Planks only: planks, lit or not (never no wall).
  assert.equal(wallBlockAt(kit(["oak_planks", 20]), true, 3), "oak_planks");
  // Planks of the overworld before crimson ones in the line's order: the crimson at a lit cell (they do not burn).
  const woods = kit(["spruce_planks", 10], ["crimson_planks", 10]);
  assert.equal(wallBlockOf(woods), "spruce_planks", "the line's order");
  assert.equal(wallBlockAt(woods, true), "crimson_planks");
  assert.equal(wallBlockAt(woods, false), "spruce_planks");
  // Moss (it burns) before quartz in the line's order.
  assert.equal(wallBlockAt(kit(["moss_block", 4], ["quartz_block", 4]), true), "quartz_block");
  assert.equal(wallBlockAt([], true), null);
  // The knob off: the line's order everywhere.
  flammableFloorKnobs.walls = false;
  assert.equal(wallBlockAt(woods, true), "spruce_planks");
  assert.equal(wallBlockAt(both, false, 5), "cobblestone");
  assert.ok(PLANK_WALLS.includes("crimson_planks"));
});

test("20b2 wallBlockFor on a place by lava: the wall's cell over a floor beside the lava pool is lit, one a cell further off is not", () => {
  // The bot's floor at y 63 (stone), lava at the floor's level from x 2 on; the wall cells (1, 64, 0) and (-1, 64, 0).
  const look = (p: Vec3) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    if (y < 63) return { name: "stone", boundingBox: "block" };
    if (y === 63) return x >= 2 ? { name: "lava", boundingBox: "empty" } : { name: "stone", boundingBox: "block" };
    return { name: "air", boundingBox: "empty" };
  };
  const items = kit(["oak_planks", 20], ["cobblestone", 1]);
  const bot = { blockAt: look, inventory: { items: () => items } } as unknown as Bot;
  const east = { x: 1, y: 64, z: 0 };
  const west = { x: -2, y: 64, z: 0 };
  assert.equal(wallBlockFor(bot, east), "cobblestone", "east: the lava at (2, 63, 0) under its open face");
  assert.equal(wallBlockFor(bot, west, [east]), "oak_planks", "west: the one cobblestone kept for the east cell");
  assert.equal(wallBlockFor(bot, west), "cobblestone", "nothing lit left open: the line's");
  flammableFloorKnobs.walls = false;
  assert.equal(wallBlockFor(bot, west, [east]), "cobblestone");
});
