// Round 18g (docs/phases/18g.md): the owner's answers to 17f2's questions (ceilingGold.ts ceilingGoldKnobs.overhead, .open, .hint):
// gold right over the bot up to 14 over the feet counts too with no lava about; gold within 12 with nothing under it is taken,
// 7w's catch under it where possible; the Nether kit line's short hint. On z17f-s7's real place (testing/gold17f.ts) with the
// places of testing/gold18g.ts, and on small built places.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import {
  acrossOf,
  buildUpFor,
  catchHidesOre,
  ceilingCollectSkip,
  ceilingDropFalls,
  ceilingGoldKnobs,
  ceilingGoldOf,
  ceilingGoldRefusal,
  ceilingVerdict,
  forgetWalkRegion,
  goldDistance,
  LAVA_ABOUT,
  lavaAbout,
  markGhastSeen,
  NEAR_GOLD,
  openDropCaught,
  OVER_ACROSS,
  OVERHEAD_UP,
  overheadOf,
  underStandOf,
  walkRegion,
  walkUnderOf
} from "./ceilingGold";
import { NETHER_GOLD_FIRST_15B, NETHER_GOLD_FIRST_18G, netherGoldWords, type GearView } from "./earlyGear";
import { forgetNetherGold, goldOreAt } from "./netherGold";
import { dropLanding } from "./oreDrops";
import { ARRIVAL_ORES_17F, FLOOR_17F, placeBefore17f, PORTAL_17F, ROOF_ORE_17F, SHELF_17F, VEIN_17F } from "./testing/gold17f";
import { NEAR_VEIN_17F2 } from "./testing/gold17f2";
import {
  ARRIVAL_EDGE_18G,
  LAVA_FALL_18G,
  LAVA_ORE_18G,
  LAVA_START_18G,
  OPEN_ORE_18G,
  OPEN_START_18G,
  OPEN_VEIN_18G,
  OVERHEAD_ORE_18G,
  OVERHEAD_START_18G,
  OVERHEAD_VEIN_18G
} from "./testing/gold18g";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { siteBot, siteWorld } from "./testing/siteWorld";

type Cell = readonly [number, number, number];
const PLACE = placeBefore17f();
const WORLD = siteWorld(PLACE, (_x, y) => (y <= 31 ? "minecraft:lava[level=0]" : "minecraft:air"));
const ORE_STATE = (WORLD.getBlock(new Vec3(ROOF_ORE_17F.x, ROOF_ORE_17F.y, ROOF_ORE_17F.z)) as unknown as { stateId: number }).stateId;
for (const c of [...OVERHEAD_VEIN_18G, [LAVA_ORE_18G.x, LAVA_ORE_18G.y, LAVA_ORE_18G.z] as const, ...OPEN_VEIN_18G, ...NEAR_VEIN_17F2]) {
  assert.equal(WORLD.getBlock(new Vec3(...c))?.name, "netherrack", `the roof's netherrack at ${c.join(",")}`);
  WORLD.setBlockStateId(new Vec3(...c), ORE_STATE);
}
const bl = (p: Vec3) => WORLD.getBlock(p) as unknown as { name: string; boundingBox: string } | null;

/** A bot of the site in the Nether at `feet`; its block search (open perception) gives `seen`. */
function netherBot(world: ReturnType<typeof siteWorld>, feet: { x: number; y: number; z: number }, seen: ReadonlyArray<Cell> = []): Bot {
  const bot = siteBot(world, new Vec3(feet.x, feet.y, feet.z)) as Bot & { health: number; entities: Record<string, unknown> };
  (bot.game as { dimension: string }).dimension = "minecraft:the_nether";
  bot.health = 20;
  bot.entities = {};
  (bot as unknown as { findBlocks: () => Vec3[] }).findBlocks = () => seen.map(([x, y, z]) => new Vec3(x, y, z));
  forgetWalkRegion(bot);
  return bot;
}
const v3 = ([x, y, z]: Cell): { x: number; y: number; z: number } => ({ x, y, z });
/** 17f2's line: the near rule without 18g's knobs. */
function line(): void {
  ceilingGoldKnobs.overhead = "off";
  ceilingGoldKnobs.open = "off";
}

afterEach(() => {
  ceilingGoldKnobs.floor = "on";
  ceilingGoldKnobs.ghast = "on";
  ceilingGoldKnobs.near = "on";
  ceilingGoldKnobs.fall = "on";
  ceilingGoldKnobs.overhead = "on";
  ceilingGoldKnobs.open = "on";
  ceilingGoldKnobs.hint = "on";
});

test("18g: the knobs are on by default (CEILING_GOLD_OVERHEAD, _OPEN, _HINT=off are 17f2's and 15b's lines); 14 over the feet, lava 8 across", () => {
  if (process.env.CEILING_GOLD_OVERHEAD !== "off") assert.equal(ceilingGoldKnobs.overhead, "on");
  if (process.env.CEILING_GOLD_OPEN !== "off") assert.equal(ceilingGoldKnobs.open, "on");
  if (process.env.CEILING_GOLD_HINT !== "off") assert.equal(ceilingGoldKnobs.hint, "on");
  assert.equal(OVERHEAD_UP, 14);
  assert.equal(LAVA_ABOUT, 8);
});

test("18g: right over the bot (2 across at most) up to 14 over the feet (a build up of 9): overheadOf", () => {
  const feet = { x: 0.5, y: 64, z: 0.5 };
  assert.equal(overheadOf(feet, { x: 0, y: 78, z: 0 }), true, "14 over the feet, its own column");
  assert.equal(buildUpFor(feet, { x: 0, y: 78, z: 0 }), 9);
  assert.equal(buildUpFor(feet, { x: 0, y: 76, z: 0 }), 7, "12 over: a build up of 7");
  assert.equal(overheadOf(feet, { x: 0, y: 79, z: 0 }), false, "15 over");
  assert.equal(overheadOf(feet, { x: 2, y: 77, z: 0 }), true, "2 across");
  assert.equal(overheadOf(feet, { x: 2, y: 77, z: 1 }), false, "2.2 across");
  assert.ok(goldDistance(feet, { x: 0, y: 76, z: 0 }) > NEAR_GOLD, "12 over the feet is beyond the 12 (12.5 to its middle)");
});

test("18g: the vein in the cavern's roof 13 over the floor right over the bot: taken, the stand under it its own column, a build up of 8 (17f2: far)", () => {
  const bot = netherBot(WORLD, OVERHEAD_START_18G);
  for (const c of OVERHEAD_VEIN_18G) {
    const v = ceilingGoldOf(bot, v3(c));
    assert.equal(v.kind, "over", `${c.join(",")}: ${JSON.stringify(v)}`);
    assert.ok(v.distance > NEAR_GOLD && v.distance <= 14.6, `${v.distance}`);
    assert.ok(v.across <= OVER_ACROSS);
    assert.ok(v.stand && v.stand.y === 75 && acrossOf({ x: v.stand.x + 0.5, y: 75, z: v.stand.z + 0.5 }, v3(c)) <= OVER_ACROSS, JSON.stringify(v.stand));
    assert.ok(v.up >= 8 && v.up <= 9, `built up ${v.up}`);
  }
  assert.deepEqual(ceilingGoldOf(bot, OVERHEAD_ORE_18G).stand, { x: -2067, y: 75, z: 2353 }, "right under the ore");
  assert.equal(lavaAbout(bl, { x: -2067, y: 75, z: 2353 }, 88), null, "no lava open to the air about (the floor's pockets are shut)");
  assert.equal(ceilingGoldRefusal(bot, OVERHEAD_ORE_18G, "dug"), null);
  assert.equal(walkUnderOf(bot, OVERHEAD_ORE_18G), null, "right under it already: no walk");
  // From the run's stand 2 across it is right over the bot too; 3 across (13.9 off) it is not: far, both ways.
  assert.equal(ceilingGoldOf(netherBot(WORLD, FLOOR_17F), OVERHEAD_ORE_18G).kind, "over");
  const across3 = netherBot(WORLD, { x: -2063.5, y: 75, z: 2353.5 });
  assert.equal(ceilingGoldOf(across3, OVERHEAD_ORE_18G).why, "far");
  line();
  for (const c of OVERHEAD_VEIN_18G) assert.equal(ceilingGoldOf(bot, v3(c)).why, "far", `17f2: ${c.join(",")}`);
  assert.match(ceilingGoldRefusal(bot, OVERHEAD_ORE_18G, "dug")?.message ?? "", /is in a ceiling 14 blocks away \(13 over the feet\): far ore up in a ceiling is not taken/);
});

test("18g: the ore 14 over the floor north of the cavern, right over the bot, with the place's lava fall 8 across: left (lava); 17f2: far", () => {
  const bot = netherBot(WORLD, LAVA_START_18G);
  const v = ceilingGoldOf(bot, LAVA_ORE_18G);
  assert.equal(v.kind, "ceiling", JSON.stringify(v));
  assert.equal(v.why, "lava");
  assert.deepEqual(v.stand, { x: -2064, y: 65, z: 2340 });
  const lava = lavaAbout(bl, { x: -2064, y: 65, z: 2340 }, 79);
  assert.ok(lava && lava.x === LAVA_FALL_18G.x && lava.z === LAVA_FALL_18G.z, `the fall: ${JSON.stringify(lava)}`);
  const e = ceilingGoldRefusal(bot, LAVA_ORE_18G, "dug");
  assert.ok(e);
  assert.equal(e.code, "unreachable");
  assert.match(e.message, /the nether_gold_ore at \(-2064, 79, 2340\) is in a ceiling right over the bot, 14 over the feet \(15 blocks away\), with lava about \(within 8 blocks of the stand under it\)/);
  assert.match(e.message, /gold in a ceiling only within 12 blocks, or right over the bot up to 14 over the feet with a floor under it and no lava about \(the body builds up to it; the owner's rule\); not dug\./);
  assert.equal((e.data.ceilingGold as { why?: string }).why, "lava");
  line();
  assert.equal(ceilingGoldOf(bot, LAVA_ORE_18G).why, "far");
});

test("18g: lavaAbout counts lava open to the air (a pool, a fall), not a pocket shut in the rock; 8 across, from 3 under the floor up to the ore", () => {
  // The arrival's ledge: the pocket at (-2036, 65, 2356) is shut in netherrack: none.
  assert.equal(bl(new Vec3(-2036, 65, 2356))?.name, "lava");
  assert.equal(lavaAbout(bl, { x: -2034, y: 66, z: 2352 }, 80), null);
  // Built: a floor from y 60 to 64, a lava cell in it at (dx, 64, 0) open to the air over it.
  const box = { x0: -12, x1: 12, y0: 30, y1: 84, z0: -12, z1: 12 };
  const place = (lavaX: number, lavaY = 64, shut = false): ReturnType<typeof siteWorld> =>
    siteWorld(builtPlace((x, y, z) => (y >= 60 && y <= 64) || (shut && y === 65 && x === lavaX && z === 0), [], box, [[lavaX, lavaY, 0]]), lavaSea);
  const at = (w: ReturnType<typeof siteWorld>) => (p: Vec3) => w.getBlock(p) as unknown as { name: string; boundingBox: string } | null;
  assert.ok(lavaAbout(at(place(8)), { x: 0, y: 65, z: 0 }, 78), "8 across: about");
  assert.equal(lavaAbout(at(place(9)), { x: 0, y: 65, z: 0 }, 78), null, "9 across: not");
  assert.equal(lavaAbout(at(place(4, 64, true)), { x: 0, y: 65, z: 0 }, 78), null, "shut under a block: not");
  assert.ok(lavaAbout(at(place(4, 61)), { x: 0, y: 65, z: 0 }, 78) === null, "under the floor, shut in it: not");
});

test("18g: the arrival's six right over the edge of the portal's ledge (13 and 14 over the feet): taken (17f2: far); from the portal: far both ways", () => {
  const bot = netherBot(WORLD, ARRIVAL_EDGE_18G, ARRIVAL_ORES_17F);
  for (const c of ARRIVAL_ORES_17F) {
    const v = ceilingGoldOf(bot, v3(c));
    assert.equal(v.kind, "over", `${c.join(",")}: ${JSON.stringify(v)}`);
    assert.ok(v.distance > NEAR_GOLD, `${v.distance}`);
    assert.ok(v.up >= 7 && v.up <= 9, `${v.up}`);
  }
  forgetNetherGold(bot);
  const at = goldOreAt(bot, new Map());
  assert.ok(at && ARRIVAL_ORES_17F.some(([x, y, z]) => at.x === x && at.y === y && at.z === z), `the watch's: ${JSON.stringify(at)}`);
  const portal = netherBot(WORLD, PORTAL_17F);
  for (const c of ARRIVAL_ORES_17F) assert.equal(ceilingGoldOf(portal, v3(c)).ok, false, `from the portal ${c.join(",")}`);
  line();
  for (const c of ARRIVAL_ORES_17F) assert.equal(ceilingGoldOf(bot, v3(c)).why, "far", `17f2: ${c.join(",")}`);
  forgetNetherGold(bot);
  assert.equal(goldOreAt(bot, new Map()), null, "17f2: the watch has none");
});

test("18g: the vein in the roof over the drop east of the ledge (7 to 8 off, nothing under it): taken (open), no walk under; 17f2: left (open)", () => {
  const bot = netherBot(WORLD, OPEN_START_18G, OPEN_VEIN_18G);
  for (const c of OPEN_VEIN_18G) {
    const v = ceilingGoldOf(bot, v3(c));
    assert.equal(v.kind, "open", `${c.join(",")}: ${JSON.stringify(v)}`);
    assert.equal(v.ok, true);
    assert.ok(v.distance <= NEAR_GOLD && v.distance > 7, `${v.distance}`);
  }
  assert.equal(ceilingGoldRefusal(bot, OPEN_ORE_18G, "dug"), null);
  assert.equal(walkUnderOf(bot, OPEN_ORE_18G), null, "no floor under it to walk to");
  assert.equal(ceilingCollectSkip(bot, "nether_gold_ore")?.test(new Vec3(OPEN_ORE_18G.x, OPEN_ORE_18G.y, OPEN_ORE_18G.z)), false, "mc.collect takes it");
  line();
  const v = ceilingGoldOf(bot, OPEN_ORE_18G);
  assert.equal(v.why, "open");
  assert.match(ceilingGoldRefusal(bot, OPEN_ORE_18G, "dug")?.message ?? "", /with no stand on the floor the bot walks under it to build up from/);
  assert.equal(ceilingCollectSkip(bot, "nether_gold_ore")?.test(new Vec3(OPEN_ORE_18G.x, OPEN_ORE_18G.y, OPEN_ORE_18G.z)), true);
});

test("18g: gold with nothing under it and a ghast seen within 60 s: left (a deep edge near under it); the ghast's knob off: taken", () => {
  const bot = netherBot(WORLD, OPEN_START_18G, OPEN_VEIN_18G);
  markGhastSeen(bot, Date.now() - 5000);
  const v = ceilingGoldOf(bot, OPEN_ORE_18G);
  assert.equal(v.kind, "edge", JSON.stringify(v));
  assert.equal(v.why, "open");
  assert.match(ceilingGoldRefusal(bot, OPEN_ORE_18G, "dug")?.message ?? "", /is in a ceiling with a deep drop near under it, and a ghast was seen 5 s ago/);
  ceilingGoldKnobs.ghast = "off";
  assert.equal(ceilingGoldOf(bot, OPEN_ORE_18G).kind, "open");
  markGhastSeen(bot, null);
});

test("18g: the run's roof vein from the high shelf: its ore with rock under it taken (17f2: open, left); from the cavern's floor far both ways", () => {
  const shelf = netherBot(WORLD, SHELF_17F);
  assert.equal(ceilingGoldOf(shelf, { x: -2078, y: 88, z: 2336 }).kind, "open");
  const floor = netherBot(WORLD, FLOOR_17F);
  for (const c of VEIN_17F) assert.equal(ceilingGoldOf(floor, v3(c)).why, "far", c.join(","));
  line();
  assert.equal(ceilingGoldOf(netherBot(WORLD, SHELF_17F), { x: -2078, y: 88, z: 2336 }).why, "open");
});

test("18g: the pure verdict: within 12 with nothing under it taken; right over the bot beyond 12 with a stand under it and no lava, else left", () => {
  const feet = { x: 0.5, y: 65, z: 0.5 };
  const region = { has: () => false, complete: true };
  const v = (ore: { x: number; y: number; z: number }, under: { x: number; y: number; z: number } | null, lava = false, ghast = false, open = true, overhead = true) =>
    ceilingVerdict({ ore, feet, stands: [], region, ghastSeen: ghast, under, deepEdge: () => true, open, ...(overhead ? { overhead: { lavaAbout: () => lava } } : {}) });
  assert.equal(v({ x: 7, y: 72, z: 0 }, null).kind, "open", "11 off, nothing under it");
  assert.equal(v({ x: 7, y: 72, z: 0 }, null, false, false, false).why, "open", "the open knob off: left");
  assert.equal(v({ x: 7, y: 72, z: 0 }, null, false, true).kind, "edge", "a ghast seen, a deep edge near");
  const ore = { x: 0, y: 78, z: 0 };
  const over = v(ore, { x: 0, y: 65, z: 0 });
  assert.equal(over.kind, "over", "13 over right overhead with a stand under it");
  assert.equal(over.up, 8);
  assert.equal(v(ore, { x: 0, y: 65, z: 0 }, true).why, "lava");
  assert.equal(v(ore, null).why, "far", "right overhead beyond 12 with nothing under it: far (no build up from a floor)");
  assert.equal(v(ore, { x: 0, y: 65, z: 0 }, false, false, true, false).why, "far", "the overhead knob off: 17f2's far");
  assert.equal(v({ x: 0, y: 80, z: 0 }, { x: 0, y: 65, z: 0 }).why, "far", "15 over the feet");
  assert.equal(v({ x: 3, y: 77, z: 0 }, { x: 3, y: 65, z: 0 }).why, "far", "3 across, 12 over: 12.9 off, not right over the bot");
});

test("18g: underStandOf with the overhead's height: a stand up to 14 under the ore right over the bot; 17f2's 12 without it", () => {
  const box = { x0: -12, x1: 12, y0: 30, y1: 84, z0: -12, z1: 12 };
  const place = builtPlace((x, y, z) => (y === 64 && Math.abs(x) <= 6 && Math.abs(z) <= 6) || (y === 78 && Math.abs(x) <= 8 && Math.abs(z) <= 8), [[0, 78, 0]], box);
  const world = siteWorld(place, lavaSea);
  const b = (p: Vec3) => world.getBlock(p) as unknown as { name: string; boundingBox: string } | null;
  const feet = { x: 0.5, y: 65, z: 0.5 };
  const r = walkRegion(b, feet, { x0: -12, x1: 12, y0: 40, y1: 84, z0: -12, z1: 12 });
  assert.deepEqual(underStandOf(b, (p) => r.has(p), { x: 0, y: 78, z: 0 }, feet, true), { x: 0, y: 65, z: 0 });
  assert.equal(underStandOf(b, (p) => r.has(p), { x: 0, y: 78, z: 0 }, feet), null, "17f2: the stand 13.5 from the ore");
  const bot = netherBot(world, feet);
  assert.equal(ceilingGoldOf(bot, { x: 0, y: 78, z: 0 }).kind, "over");
  line();
  assert.equal(ceilingGoldOf(bot, { x: 0, y: 78, z: 0 }).why, "far");
});

test("18g: the drops: nothing under the ore within a build up's reach (a far floor): 7w's catch; the floor under it within 14: 17f2's fall", () => {
  assert.equal(openDropCaught(77, 62), true, "15 under: caught");
  assert.equal(openDropCaught(77, 63), false, "14 under: the floor a build up stands on");
  // The open vein's drops on the place fall past the box's floor (the lava sea of this world under it): caught as before.
  const bot = netherBot(WORLD, { x: OPEN_START_18G.x, y: 74, z: OPEN_START_18G.z });
  const landing = dropLanding((p) => WORLD.getBlock(p), OPEN_ORE_18G);
  assert.notEqual(landing.into, "floor");
  assert.equal(ceilingDropFalls(bot, OPEN_ORE_18G, landing.into, landing.y), false);
  // A far floor under it (as the server's cavern 30 down): caught (18g); 17f2's fall let it drop there.
  assert.equal(ceilingDropFalls(bot, OPEN_ORE_18G, "floor", 47), false);
  ceilingGoldKnobs.open = "off";
  assert.equal(ceilingDropFalls(bot, OPEN_ORE_18G, "floor", 47), true, "17f2: no catch");
  ceilingGoldKnobs.open = "on";
  // 17f2's near vein from its pillar's top: the floor 8 under the ore: no catch, both ways.
  const top = netherBot(WORLD, { x: -2071.5, y: 79, z: 2363.5 });
  const next = { x: -2072, y: 84, z: 2362 };
  const l2 = dropLanding((p) => WORLD.getBlock(p), next);
  assert.deepEqual([l2.into, l2.y], ["floor", 76]);
  assert.equal(ceilingDropFalls(top, next, l2.into, l2.y), true);
  // The overhead vein from its pillar's top (feet 83): the floor 13 under the ore: no catch.
  const high = netherBot(WORLD, { x: OVERHEAD_START_18G.x, y: 83, z: OVERHEAD_START_18G.z });
  const l3 = dropLanding((p) => WORLD.getBlock(p), { x: -2068, y: 88, z: 2353 });
  assert.equal(l3.into, "floor");
  assert.equal(ceilingDropFalls(high, { x: -2068, y: 88, z: 2353 }, l3.into, l3.y), true);
});

test("18g: no catch under gold in a roof whose underside is the only face the eyes see (it would cover the face the dig needs); seen by a side: the catch", () => {
  // The open vein's ore from under it beside the mound: its sides lie in the roof's rock, the underside the only face seen.
  const under = netherBot(WORLD, { x: -2032.5, y: 74, z: 2351.5 });
  assert.equal(catchHidesOre(under, OPEN_ORE_18G), true);
  // The arrival's ore from the mound's top built up 4 (the smoke rep's stand): its west face open to the eyes.
  const side = netherBot(WORLD, { x: -2034.5, y: 76, z: 2350.5 });
  assert.equal(catchHidesOre(side, { x: -2033, y: 79, z: 2352 }), false);
  ceilingGoldKnobs.open = "off";
  assert.equal(catchHidesOre(under, OPEN_ORE_18G), false, "the knob off: 7w's catch as before");
  ceilingGoldKnobs.open = "on";
  (under.game as { dimension: string }).dimension = "minecraft:overworld";
  assert.equal(catchHidesOre(under, OPEN_ORE_18G), false, "out of the Nether: 7w's");
});

test("18g: mc.collect's words and the refusal's rule with the knobs", () => {
  const bot = netherBot(WORLD, FLOOR_17F, VEIN_17F.slice(0, 1));
  assert.match(ceilingCollectSkip(bot, "nether_gold_ore")?.words ?? "", /in a ceiling only within 12 blocks, or right over the bot up to 14 with no lava about: the owner's rule/);
  ceilingGoldKnobs.overhead = "off";
  assert.match(ceilingCollectSkip(bot, "nether_gold_ore")?.words ?? "", /in a ceiling only within 12 blocks: the owner's rule/);
  ceilingGoldKnobs.open = "off";
  assert.match(ceilingCollectSkip(bot, "nether_gold_ore")?.words ?? "", /in a ceiling only within 12 blocks with a floor under it: the owner's rule/);
});

/** The gear view of earlyGear.ts for the kit line's words. */
function gearView(carried: Record<string, number>): GearView {
  const worn = { head: "iron_helmet", torso: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" };
  return { worn, offHand: "shield", carried, tableNear: false, free: 10, wornLeft: {}, pickaxes: [{ name: "iron_pickaxe", left: 1 }], dimension: "the_nether" };
}

test("18g: the Nether kit line's short hint on the ceiling's gold (ceilingGoldKnobs.hint); off: 15b's words", () => {
  assert.match(NETHER_GOLD_FIRST_18G, /mc\.mine takes its vein; ore up in a roof only within 12 blocks, right overhead up to 14 with no lava about: farther, look near the floor and in tunnels\) until 45 nuggets' worth/);
  assert.equal(NETHER_GOLD_FIRST_18G.replace("; ore up in a roof only within 12 blocks, right overhead up to 14 with no lava about: farther, look near the floor and in tunnels", ""), NETHER_GOLD_FIRST_15B, "15b's words and the hint");
  const words = netherGoldWords(gearView({ gold_ingot: 3 }));
  assert.ok(words?.endsWith(`: ${NETHER_GOLD_FIRST_18G}.`), words ?? "");
  ceilingGoldKnobs.hint = "off";
  assert.ok(netherGoldWords(gearView({ gold_ingot: 3 }))?.endsWith(`: ${NETHER_GOLD_FIRST_15B}.`));
});

/** A small place: `solid` cells netherrack, `ores` nether gold ore, `lava` lava sources, the rest air (lava at y 31 and under). */
function builtPlace(solid: (x: number, y: number, z: number) => boolean, ores: Array<[number, number, number]>, box: SiteFixture["kept"], lava: Array<[number, number, number]> = []): SiteFixture {
  const palette = ["minecraft:air", "minecraft:netherrack", "minecraft:nether_gold_ore", "minecraft:lava[level=0]"];
  const rows: SiteFixture["rows"] = [];
  const ore = new Set(ores.map((o) => o.join(",")));
  const pool = new Set(lava.map((o) => o.join(",")));
  for (let y = box.y0; y <= box.y1; y++) {
    for (let z = box.z0; z <= box.z1; z++) {
      const runs: Array<[number, number, number]> = [];
      for (let x = box.x0; x <= box.x1; x++) {
        const i = pool.has(`${x},${y},${z}`) ? 3 : ore.has(`${x},${y},${z}`) ? 2 : solid(x, y, z) ? 1 : 0;
        const last = runs[runs.length - 1];
        if (last && last[2] === i) last[1]++;
        else runs.push([x - box.x0, 1, i]);
      }
      rows.push([y, z, runs]);
    }
  }
  return { name: "built", dim: "the_nether", kept: box, from: "18g's unit test", palette, rows };
}
const lavaSea = (_x: number, y: number): string => (y <= 31 ? "minecraft:lava[level=0]" : "minecraft:air");
