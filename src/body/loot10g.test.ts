// Round 10g's decisions (the owner's words of 2026-11-25, z10a-s5): the pearls and rods a kill drops at hand picked up by
// the body (killLoot.ts), the junk thrown where it is not picked up again or thrown again when it was (junk.ts), and the
// body's cooking waited for to its end (cook.ts holdCap, the start's limit).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { COOK_HOLD_MAX_MS, COOK_MS, COOK_START_REACTION_MS, PLACE_MIN, cookHoldLeftMs, holdCap, judgeCook, type CookWatchState } from "./cook";
import { THROW_BACK_NEAR, cameBack, forgetJunk, junkMemory, throwYaw, throwsBackFrom } from "./junk";
import { KILL_LOOT_CLEAR, KILL_LOOT_HEALTH, KILL_LOOT_REACH, givenFrom, judgeKillLoot, killLootPlan, killLootUnsafe, type KillLootItem, type KillLootSafety, type KillLootWatchState } from "./killLoot";

// ---- the drops at hand -------------------------------------------------------------------------------

const item = (over: Partial<KillLootItem> = {}): KillLootItem => ({ id: 1, name: "ender_pearl", count: 1, position: { x: 0, y: 0, z: 0 }, distance: 2.9, ...over });

test("killLootPlan (10g): pearls and rods within the reach, nearest first; not other drops, not beyond it, not one left for now", () => {
  const items = [
    item({ id: 1, name: "blaze_rod", distance: 3 }),
    item({ id: 2, name: "ender_pearl", distance: 2.9 }),
    item({ id: 3, name: "string", distance: 1 }),
    item({ id: 4, name: "arrow", distance: 1 }),
    item({ id: 5, name: "blaze_rod", distance: KILL_LOOT_REACH + 0.1 }),
    item({ id: 6, name: "blaze_rod", distance: 1.3 })
  ];
  assert.deepEqual(killLootPlan(items).map((i) => i.id), [6, 2, 1]);
  // One a pickup did not get is left until its time is up.
  assert.deepEqual(killLootPlan(items, new Map([[6, 2000]]), 1000).map((i) => i.id), [2, 1]);
  assert.deepEqual(killLootPlan(items, new Map([[6, 2000]]), 2000).map((i) => i.id), [6, 2, 1]);
});

test("givenFrom (10g, the coordinator's review): a stand from which the game gives the item, beside or under it, not its cell", () => {
  const feet = { x: 0.5, y: 200, z: 0.5 };
  // The review's rod at (8202, 202, 8201) resting 2 over the floor: given from the floor beside it.
  assert.equal(givenFrom(feet, { x: 1.5, y: 202, z: 1.2 }), true);
  assert.equal(givenFrom(feet, { x: 0.5, y: 202.25, z: 0.5 }), true, "the box's top: 1.8 and 0.5 over the feet, the item's bottom under it");
  assert.equal(givenFrom(feet, { x: 0.5, y: 202.4, z: 0.5 }), false, "over it");
  assert.equal(givenFrom(feet, { x: 0.5, y: 199.35, z: 0.5 }), true, "a step down");
  assert.equal(givenFrom(feet, { x: 0.5, y: 199.2, z: 0.5 }), false);
  assert.equal(givenFrom(feet, { x: 1.7, y: 200, z: 0.5 }), true);
  assert.equal(givenFrom(feet, { x: 1.8, y: 200, z: 0.5 }), false, "sideways beyond the margin");
});

const safety = (over: Partial<KillLootSafety> = {}): KillLootSafety => ({ dimension: "the_nether", health: 17, projectile: null, hostiles: [], caged: false, riding: false, wet: false, ...over });

test("killLootUnsafe (10g): z10a-s5's two cases are safe; a hostile at hand of the bot or the item, a shot, low health, the End, the cage, a boat, water are not", () => {
  // 86.7 min: the enderman dead, health 17.1, zombified piglins neutral (not hostile) 15 off.
  assert.equal(killLootUnsafe(safety()), null);
  // 110.97 min: blazes 4.2 and 6 blocks off, the rods 1.3 and 1.6 off.
  assert.equal(killLootUnsafe(safety({ health: 20, hostiles: [{ name: "blaze", fromBot: 4.2, fromItem: 4.5 }, { name: "blaze", fromBot: 6, fromItem: 6.3 }] })), null);
  assert.match(killLootUnsafe(safety({ hostiles: [{ name: "blaze", fromBot: 3.1, fromItem: 5 }] })) ?? "", /^blaze 3 blocks away/);
  assert.match(killLootUnsafe(safety({ hostiles: [{ name: "wither_skeleton", fromBot: 7, fromItem: KILL_LOOT_CLEAR }] })) ?? "", /^wither_skeleton 4 blocks away/);
  assert.match(killLootUnsafe(safety({ projectile: "small_fireball" })) ?? "", /small_fireball coming/);
  assert.match(killLootUnsafe(safety({ health: KILL_LOOT_HEALTH - 0.5 })) ?? "", /^health/);
  assert.equal(killLootUnsafe(safety({ health: KILL_LOOT_HEALTH })), null);
  assert.equal(killLootUnsafe(safety({ dimension: "the_end" })), "in the End");
  assert.match(killLootUnsafe(safety({ caged: true })) ?? "", /cage/);
  assert.equal(killLootUnsafe(safety({ riding: true })), "in a boat");
  assert.equal(killLootUnsafe(safety({ wet: true })), "in water");
});

const watch = (over: Partial<KillLootWatchState> = {}): KillLootWatchState => ({ busy: false, calls: [], ownPickup: false, free: true, fighting: false, now: 1000, cutQuietUntil: 0, items: [item()], unsafe: () => null, ...over });

test("judgeKillLoot (10g): between programs; into a program's goTo, collect or wait once (the program cut); never into anything else, its own pickup, a fight", () => {
  const between = judgeKillLoot(watch());
  assert.equal(between?.cut, false);
  assert.match(between?.why ?? "", /^1 ender_pearl lying 2.9 blocks away at hand$/);
  // z10a-s5 at 86.74: the model's goTo started at once.
  const cut = judgeKillLoot(watch({ busy: true, calls: ["goTo"] }));
  assert.equal(cut?.cut, true);
  assert.match(cut?.why ?? "", /cutting into the program's goTo/);
  assert.equal(judgeKillLoot(watch({ busy: true, calls: ["wait"] }))?.cut, true, "107 to 111 min: the model's waits beside the rods");
  assert.equal(judgeKillLoot(watch({ busy: true, calls: ["goTo", "collect"] }))?.cut, true);
  assert.equal(judgeKillLoot(watch({ busy: true, calls: ["blazeCage"] })), null, "the cage's own pickup");
  assert.equal(judgeKillLoot(watch({ busy: true, calls: ["pearlHunt"] })), null, "the hunt's own pickup (10l)");
  assert.equal(judgeKillLoot(watch({ busy: true, calls: ["goTo", "mine"] })), null);
  assert.equal(judgeKillLoot(watch({ busy: true, calls: [] })), null);
  assert.equal(judgeKillLoot(watch({ busy: true, calls: ["goTo"], ownPickup: true })), null, "the model fetching them itself");
  assert.equal(judgeKillLoot(watch({ busy: true, calls: ["goTo"], free: false })), null, "digging or building");
  assert.equal(judgeKillLoot(watch({ busy: true, calls: ["goTo"], cutQuietUntil: 2000 })), null, "cut a moment ago");
  assert.equal(judgeKillLoot(watch({ fighting: true })), null);
  assert.equal(judgeKillLoot(watch({ items: [] })), null);
  assert.equal(judgeKillLoot(watch({ unsafe: () => "blaze 3 blocks away" })), null);
});

// ---- the junk ----------------------------------------------------------------------------------------

/** A world of stone with the cells `open` says open (the bot's feet at (0.5, 0, 0.5), its eyes at 1.62); `under` a liquid floor's name. */
const world = (open: (x: number, y: number, z: number) => boolean, liquid: (x: number, y: number, z: number) => string | null = () => null) =>
  ({
    entity: { position: new Vec3(0.5, 0, 0.5) },
    blockAt: (p: Vec3) => {
      const name = liquid(p.x, p.y, p.z);
      if (name) return { name, boundingBox: "empty" };
      return { name: open(p.x, p.y, p.z) ? "air" : "stone", boundingBox: open(p.x, p.y, p.z) ? "empty" : "block" };
    }
  }) as never;
const facing = (yaw: number): { dx: number; dz: number } => ({ dx: Math.round(-Math.sin(yaw)), dz: Math.round(-Math.cos(yaw)) });

test("throwYaw (10g): z10a-s5's portal beam: off the beam (down) before along it; the way that came back from about here left out", () => {
  // A beam along x at the feet's level (the floor at y -1 for x -1..5, z 0), air everywhere else down to y -6.
  const beam = world((x, y, z) => y >= 0 || !(y === -1 && z === 0 && x >= -1 && x <= 5) && y > -6);
  const off = facing(throwYaw(beam)!);
  assert.notEqual(off.dz, 0, `off the beam, not along it: ${JSON.stringify(off)}`);
  // On flat ground every way lands level: the most open one, as before.
  const flat = world((_x, y) => y >= 0);
  assert.ok(throwYaw(flat) !== null);
  // The way a throw came back from is left out; with all 8 left out, none.
  const first = throwYaw(beam)!;
  const second = throwYaw(beam, [first]);
  assert.ok(second !== null && Math.abs(second - first) > 0.1, `another way: ${first} then ${second}`);
  assert.equal(throwYaw(beam, [0, 1, 2, 3, 4, 5, 6, 7].map((k) => (k * Math.PI) / 4)), null);
});

test("throwYaw (10g): where the items land in water (it carries them back) last; lava there is no bar", () => {
  // Open ground at the feet; a pool under every cell west of x 0 (water), and lava under every cell east of x 1.
  const pools = (name: string, side: (x: number) => boolean) => world((_x, y) => y >= 0, (x, y) => (y === -1 && side(x) ? name : null));
  const wet = pools("water", (x) => x <= -1);
  const yaw = throwYaw(wet)!;
  assert.ok(facing(yaw).dx >= 0, `not into the water: ${JSON.stringify(facing(yaw))}`);
  const hot = pools("lava", (x) => x >= 2);
  assert.ok(throwYaw(hot) !== null);
  // Water all round (a pier): still a way, as before.
  assert.ok(throwYaw(pools("water", () => true)) !== null);
});

test("throwsBackFrom (10g): the ways of throws that came back from within THROW_BACK_NEAR of here", () => {
  const throws = [
    { at: { x: 0, y: 0, z: 0 }, yaw: 1, back: true },
    { at: { x: THROW_BACK_NEAR + 1, y: 0, z: 0 }, yaw: 2, back: true },
    { at: { x: 1, y: 0, z: 0 }, yaw: 3, back: false }
  ];
  assert.deepEqual(throwsBackFrom(throws, { x: 0.5, y: 0, z: 0 }), [1]);
});

test("the junk's memory (10g): a pickup of a thrown stack's item is noted; what came back and is spoil still goes out again", () => {
  const listeners = new Map<string, (...args: unknown[]) => void>();
  const bot = { entity: { id: 7, position: new Vec3(0, 0, 0) }, on: (event: string, f: (...args: unknown[]) => void) => listeners.set(event, f) } as never;
  forgetJunk(bot);
  const memory = junkMemory(bot);
  memory.remember({ x: 0, y: 0, z: 0 }, Math.PI, [101, 102]);
  assert.equal(memory.throws(), 1);
  memory.collected(999, { name: "dirt", count: 3 });
  assert.deepEqual(memory.back(), [], "not one of its throws");
  // The bot walks over the basalt it threw (z10a-s5 at 120.46).
  listeners.get("playerCollect")?.({ id: 7 }, { id: 101, getDroppedItem: () => ({ name: "basalt", count: 10 }) });
  assert.deepEqual(memory.back(), [{ name: "basalt", count: 10 }]);
  // Another player picking one up is not the bot's.
  listeners.get("playerCollect")?.({ id: 8 }, { id: 102, getDroppedItem: () => ({ name: "netherrack", count: 3 }) });
  assert.deepEqual(memory.back(), [{ name: "basalt", count: 10 }]);
  // Out again: the spoil of the kinds that came back.
  assert.deepEqual(cameBack(memory.back(), [{ name: "basalt", count: 10 }, { name: "cobblestone", count: 40 }]), [{ name: "basalt", count: 10 }]);
  assert.deepEqual(cameBack(memory.back(), [{ name: "cobblestone", count: 40 }]), [], "kept now (used as blocks since): not thrown");
  forgetJunk(bot);
});

// ---- the cooking -------------------------------------------------------------------------------------

function cookState(over: Partial<CookWatchState> = {}): CookWatchState {
  return { mode: "on", dimension: "overworld", busy: false, calls: [], free: true, fighting: false, caged: false, wet: false, riding: false, now: 1_000_000, quietUntil: 0, cutQuietUntil: 0, load: null, loadDistance: Infinity, raw: 0, stationNear: false, canStart: false, stayed: true, towardLeft: false, unsafe: () => null, ...over };
}

test("cooking (10g): the start between programs waits for its whole load: at most 90 s of it (9 in a furnace, 18 in a smoker), the reaction's limit past it", () => {
  assert.equal(holdCap("furnace"), 9);
  assert.equal(holdCap("smoker"), 18);
  assert.ok(holdCap("furnace") * COOK_MS.furnace <= COOK_HOLD_MAX_MS && holdCap("smoker") * COOK_MS.smoker <= COOK_HOLD_MAX_MS);
  // z10a-s5 at 16.7: 17 raw carried, a furnace to make: the start, with the limit for the whole wait and the pack.
  const start = judgeCook(cookState({ raw: 17, canStart: true }));
  assert.equal(start?.what, "start");
  assert.equal(start?.limitMs, COOK_START_REACTION_MS);
  assert.ok(COOK_START_REACTION_MS >= COOK_HOLD_MAX_MS + 30_000, "the station made and placed, the load, the pack within it");
  assert.equal(judgeCook(cookState({ raw: PLACE_MIN - 1, canStart: true })), null);
  // No hold under way: nothing holds the next program.
  assert.equal(cookHoldLeftMs({} as never), 0);
});
