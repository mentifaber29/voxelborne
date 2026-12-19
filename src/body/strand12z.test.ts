// Round 12z (docs/phases/12z.md), z11x-s2: stranded on its own bridge's end over the Nether's lava sea with the reserve's 8
// blocks, then the way back cut by the model's collect, whose drops fell into the lava. Without a server:
//   - the place (the fixture 12z-z11x-s2-lava at the walk's start and at the bridge's end);
//   - the straight leg (walkLegs.ts) begins no bridge the blocks carried do not carry to its far shore or the leg's end with
//     the reserve kept: the walk says the blocks are out where it stands (before: built as long as they allowed, its end
//     over the lava);
//   - collect (blocks.ts) takes no block whose drop would fall into the lava under it, and says how many it left.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { collect } from "./blocks";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";
import { findBlocksFast } from "./findBlocks";
import { LAVA_BRIDGE_RESERVE } from "./lavaBridge";
import { dropLanding } from "./oreDrops";
import { siteLookup } from "./testing/siteFixture";
import { siteBot, siteWorld } from "./testing/siteWorld";
import { BRIDGE27, BRIDGE_END, FOREST_GOAL, WALK_START, strandSite } from "./testing/strand12z";
import { LEG_BRIDGE_MAX, crossingKnobs, straightWay, walkInLegs, type Lookup } from "./walkLegs";

const N = new Vec3(0, 0, -1);
const asLookup = (look: ReturnType<typeof siteLookup>): Lookup => (p) => {
  const b = look(p);
  return b ? { name: b.name, boundingBox: b.boundingBox } : null;
};

test("12z the place: from the walk's start on the first bridge the lava sea north has no far shore within the leg's 32 (the line cut its bridge at the 35 carried less 8: 27); the bridge's end 31 over the lava", () => {
  const walk = asLookup(siteLookup(strandSite("walk")));
  const feet = new Vec3(WALK_START.x, WALK_START.y, WALK_START.z).floored();
  assert.equal(walk(feet.offset(0, -1, 0))?.name, "netherrack", "on the first bridge");
  const until = Math.round(Math.abs(FOREST_GOAL.z - WALK_START.z));
  const leg = straightWay(walk, feet, N, until, LEG_BRIDGE_MAX);
  assert.equal(leg.kind, "bridge");
  if (leg.kind !== "bridge") return;
  assert.deepEqual([leg.gap.shore.x, leg.gap.shore.y, leg.gap.shore.z, leg.gap.length], [-1941, 48, -2388, LEG_BRIDGE_MAX]);
  assert.notEqual(walk(leg.gap.far.offset(0, -1, 0))?.boundingBox, "block", "no far shore within 32: the sea goes on");
  const line = straightWay(walk, feet, N, until, Math.max(1, 35 - LAVA_BRIDGE_RESERVE));
  assert.equal(line.kind === "bridge" ? line.gap.length : -1, 27, "the line's leg: the run's bridge of 27");
  const end = asLookup(siteLookup(strandSite("bridgeEnd")));
  for (let z = BRIDGE27.z0; z <= BRIDGE27.z1; z++) assert.equal(end(new Vec3(BRIDGE27.x, BRIDGE27.y, z))?.name, "netherrack", `the bridge at z ${z}`);
  assert.deepEqual(dropLanding(end, new Vec3(BRIDGE27.x, BRIDGE27.y, -2414)), { y: 31, fall: 16, into: "lava" });
});

/** A bot over `lookup` with what the walk in legs reads up to the bridge's first block (its equip throws: the bridge begun). */
function legBot(lookup: Lookup, at: Vec3Like, netherrack: number): Bot & { begun: number } {
  const stack = (n: number) => ({ name: "netherrack", count: n, type: 0, slot: 36 });
  const items = netherrack > 0 ? [stack(netherrack)] : [];
  const slots: unknown[] = new Array(46).fill(null);
  if (items[0]) slots[36] = items[0];
  const bot = Object.assign(new EventEmitter(), {
    begun: 0,
    username: "Strand12z",
    entity: { position: new Vec3(at.x, at.y, at.z), onGround: true, velocity: new Vec3(0, 0, 0), yaw: 0, pitch: 0, height: 1.8 },
    game: { dimension: "minecraft:the_nether", minY: 0, height: 256 },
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
  return bot as unknown as Bot & { begun: number };
}
type Vec3Like = { x: number; y: number; z: number };

const ctxOf = (bot: Bot): ActionContext => ({ bot, signal: new AbortController().signal, hand: {} as never, activity: { fighting: false } });
/** The walk's own plan, and every leg's plan on land: out of time (z11x-s2: "no ground on the line 16 to 32 on"). */
const outOfTime = async (): Promise<number> => {
  throw new ActionError("unreachable", "goTo: no path (the plan out of time)", { plan: "timeout" });
};

async function walkFrom(lookup: Lookup, at: Vec3Like, aim: Vec3Like, netherrack: number): Promise<{ bot: Bot & { begun: number }; error: unknown }> {
  const bot = legBot(lookup, at, netherrack);
  try {
    await walkInLegs(ctxOf(bot), new goals.GoalNear(aim.x, aim.y, aim.z, 2), aim, 60000, `goTo (${aim.x}, ${aim.y}, ${aim.z})`, outOfTime, { bridges: true });
    return { bot, error: null };
  } catch (error) {
    return { bot, error };
  }
}

test("12z the straight leg: z11x-s2's walk north from its first bridge with 35 netherrack begins no bridge of 27 into the lava sea: the blocks are out, said where it stands; with 72 it begins the leg's 32", async () => {
  const walk = asLookup(siteLookup(strandSite("walk")));
  const run = await walkFrom(walk, WALK_START, FOREST_GOAL, 35);
  assert.equal(run.bot.begun, 0, "no bridge begun");
  assert.ok(run.error instanceof ActionError && run.error.code === "unreachable", String(run.error));
  const msg = (run.error as ActionError).message;
  assert.match(msg, /north: a lava bridge of 32 north from \(-1941, 48, -2388\) \(its far shore beyond 32\) wanted, and the blocks to bridge with are out \(35 carried, 8 kept in reserve\): mine more/);
  const more = await walkFrom(walk, WALK_START, FOREST_GOAL, 72);
  assert.equal(more.bot.begun, 1, `begun with 72: ${String(more.error)}`);
});

/** A floor at y 63 for x <= 0, the lava sea's top at y 40 under the gap, a far shore from x `far` on (none when null). */
function sea(far: number | null): Lookup {
  const cell = (name: string) => ({ name, boundingBox: name === "air" || name === "lava" ? "empty" : "block" });
  return (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    if (x < -20 || x > 140 || y < 0 || y > 120) return null;
    if (y <= 39) return cell("netherrack");
    if (y === 40) return cell(x <= 0 || (far !== null && x >= far) ? "netherrack" : "lava");
    if (y <= 63 && (x <= 0 || (far !== null && x >= far))) return cell("netherrack");
    return cell("air");
  };
}

test("12z the straight leg: a gap to a far shore the blocks carry with the reserve kept is begun as before; one block too long is not (z11o-s7: 18 of 19 built, one short over the lava); a sea with no far shore in the leg with blocks for the leg's 32 and the reserve as before", async () => {
  const at = { x: 0.5, y: 64, z: 0.5 };
  const aim = { x: 120, y: 64, z: 0 };
  // 35 carried: 27 to bridge with, the reserve's 8 kept.
  const fits = await walkFrom(sea(28), at, aim, 35);
  assert.equal(fits.bot.begun, 1, `a gap of 27 to its far shore begun: ${String(fits.error)}`);
  const short = await walkFrom(sea(29), at, aim, 35);
  assert.equal(short.bot.begun, 0, "a gap of 28 with 27 to bridge with: not begun");
  assert.match(String((short.error as Error)?.message), /east: a lava bridge of 28 east from \(0, 64, 0\) wanted, and the blocks to bridge with are out \(35 carried, 8 kept in reserve\)/);
  // 20b (docs/phases/20b.md, walkLegs.ts crossingKnobs): with the whole crossing's far side wanted, a sea that goes on past
  // the leg to the goal's column 120 on is begun with none of these; 12z's leg alone is its line, measured with the knob off.
  assert.equal((await walkFrom(sea(null), at, aim, 40)).bot.begun, 0, "20b: the crossing of 120 not begun with 40");
  crossingKnobs.whole = false;
  try {
    const open = await walkFrom(sea(null), at, aim, 40);
    assert.equal(open.bot.begun, 1, `no far shore in the leg, 40 carried: the leg's 32 begun as before: ${String(open.error)}`);
    const openShort = await walkFrom(sea(null), at, aim, 39);
    assert.equal(openShort.bot.begun, 0, "39 carried: not begun");
    assert.match(String((openShort.error as Error)?.message), /\(its far shore beyond 32\) wanted, and the blocks to bridge with are out \(39 carried/);
  } finally {
    crossingKnobs.whole = true;
  }
});

/** siteBot over the place at the bridge's end, with what collect reads (its findBlocks the fast search's). */
function collectBot(): Bot {
  const world = siteWorld(strandSite("bridgeEnd"), (_x, y) => (y <= 31 ? "minecraft:lava" : "minecraft:air"), 1);
  const bot = siteBot(world, new Vec3(BRIDGE_END.x, BRIDGE_END.y, BRIDGE_END.z));
  (bot.game as { dimension: string }).dimension = "minecraft:the_nether";
  (bot as unknown as { findBlocks: (o: unknown) => Vec3[] }).findBlocks = (o) => findBlocksFast(bot, o as never);
  (bot as unknown as { inventory: unknown }).inventory = { slots: new Array(46).fill(null), items: () => [] };
  return bot;
}

test("12z collect: at the bridge's end (z11x-s2's program at 9500.5 s: collect('netherrack', 32, {maxDistance: 16})) every netherrack in reach is the bridge's, its drop into the lava: none mined, each left and said", async () => {
  const bot = collectBot();
  const ctx = ctxOf(bot);
  const inReach = bot.findBlocks({ matching: [bot.registry.blocksByName.netherrack.id], maxDistance: 16, count: 64 });
  assert.ok(inReach.length >= 16, `the bridge within 16: ${inReach.length}`);
  assert.ok(inReach.every((p) => p.x === BRIDGE27.x && p.y === BRIDGE27.y), "all of them the bridge's");
  await assert.rejects(collect(ctx, "netherrack", 32, { maxDistance: 16 }), (e: unknown) => {
    assert.ok(e instanceof ActionError && e.code === "not_found", String(e));
    assert.equal((e.data as { mined: number }).mined, 0);
    assert.match(e.message, new RegExp(`mined 0 of 32 netherrack; no more within 16 blocks of where collecting started; ${inReach.length} skipped because their drops would fall into the lava under them`));
    return true;
  });
});
