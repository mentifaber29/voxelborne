// Round 17f2 (docs/phases/17f2.md): the owner's answers to 17f (ceilingGold.ts ceilingGoldKnobs.near): gold in a ceiling within
// 12 blocks of the bot (the feet to the ore's middle, as mc.findBlocks gives it) with a floor the bot walks under it is taken,
// walked under and built up to; farther, or with no floor under it, it is left for the floor's and the tunnels'. On z17f-s7's real
// place (testing/gold17f.ts) with the two veins of testing/gold17f2.ts set into its roof, and on small built places.
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import {
  acrossOf,
  buildUpFor,
  ceilingCollectSkip,
  ceilingDropFalls,
  ceilingGoldKnobs,
  ceilingGoldOf,
  ceilingGoldRefusal,
  ceilingVerdict,
  deepEdgeNear,
  dropFallsToFloor,
  forgetWalkRegion,
  goldDistance,
  markGhastSeen,
  NEAR_GOLD,
  OVER_ACROSS,
  underStandOf,
  walkRegion,
  walkUnderOf
} from "./ceilingGold";
import { ActionError } from "./errors";
import { forgetNetherGold, goldOreAt } from "./netherGold";
import { dropLanding } from "./oreDrops";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { ARRIVAL_ORES_17F, FLOOR_17F, PORTAL_17F, placeBefore17f, ROOF_ORE_17F, SHELF_17F, VEIN_17F } from "./testing/gold17f";
import { FAR_ORE_17F2, FAR_VEIN_17F2, NEAR_ORE_17F2, NEAR_VEIN_17F2, START_NEAR_17F2 } from "./testing/gold17f2";
import { siteBot, siteWorld } from "./testing/siteWorld";

type Cell = readonly [number, number, number];
const PLACE = placeBefore17f();
const WORLD = siteWorld(PLACE, (_x, y) => (y <= 31 ? "minecraft:lava[level=0]" : "minecraft:air"));
const ORE_STATE = (WORLD.getBlock(new Vec3(ROOF_ORE_17F.x, ROOF_ORE_17F.y, ROOF_ORE_17F.z)) as unknown as { stateId: number }).stateId;
for (const c of [...NEAR_VEIN_17F2, ...FAR_VEIN_17F2]) {
  assert.equal(WORLD.getBlock(new Vec3(...c))?.name, "netherrack", `the roof's netherrack at ${c.join(",")}`);
  WORLD.setBlockStateId(new Vec3(...c), ORE_STATE);
}

/** A bot of the site in the Nether at `feet`; its block search (open perception) gives `seen`. */
function netherBot(world: ReturnType<typeof siteWorld>, feet: { x: number; y: number; z: number }, seen: ReadonlyArray<Cell> = []): Bot {
  const bot = siteBot(world, new Vec3(feet.x, feet.y, feet.z)) as Bot & { health: number; entities: Record<string, unknown> };
  (bot.game as { dimension: string }).dimension = "minecraft:the_nether";
  bot.health = 20;
  bot.entities = {};
  (bot as unknown as { findBlocks: () => Vec3[] }).findBlocks = () => seen.map(([x, y, z]) => new Vec3(x, y, z));
  return bot;
}
const v3 = ([x, y, z]: Cell): { x: number; y: number; z: number } => ({ x, y, z });

// 18g (docs/phases/18g.md): the owner's answers to 17f2's questions take gold right overhead to 14 and gold with nothing under it
// (ceilingGoldKnobs.overhead, .open, on by default); 17f2's line is pinned here with both off (ceilingGold18g.test.ts has 18g's).
beforeEach(() => {
  ceilingGoldKnobs.overhead = "off";
  ceilingGoldKnobs.open = "off";
});

afterEach(() => {
  ceilingGoldKnobs.floor = "on";
  ceilingGoldKnobs.ghast = "on";
  ceilingGoldKnobs.near = "on";
  ceilingGoldKnobs.fall = "on";
  ceilingGoldKnobs.overhead = "on";
  ceilingGoldKnobs.open = "on";
});

test("17f2: the knob is on by default (CEILING_GOLD_NEAR=off is 17f's line)", () => {
  if (process.env.CEILING_GOLD_NEAR === "off") return;
  assert.equal(ceilingGoldKnobs.near, "on");
  assert.equal(NEAR_GOLD, 12);
});

test("17f2: the distance is mc.findBlocks's (the feet to the ore's middle): the run's roof vein 24 from the cavern's floor", () => {
  assert.equal(goldDistance(FLOOR_17F, ROOF_ORE_17F).toFixed(1), "24.3");
  assert.equal(goldDistance({ x: 0.5, y: 64, z: 0.5 }, { x: 0, y: 75, z: 0 }), 11.5, "11 over the feet right over: within");
  assert.equal(goldDistance({ x: 0.5, y: 64, z: 0.5 }, { x: 0, y: 76, z: 0 }), 12.5, "12 over the feet right over: beyond");
  assert.equal(buildUpFor({ x: 0.5, y: 64, z: 0.5 }, { x: 0, y: 75, z: 0 }), 6, "the most built up to gold within 12");
});

test("17f2: z17f-s7's climb: the roof vein from the cavern's floor is 24 to 25 off: left, both ways (the words: far, the floor's gold)", () => {
  for (const near of ["off", "on"] as const) {
    ceilingGoldKnobs.near = near;
    const bot = netherBot(WORLD, FLOOR_17F);
    for (const c of VEIN_17F) {
      const v = ceilingGoldOf(bot, v3(c));
      assert.equal(v.kind, "ceiling", `${near} ${c.join(",")}`);
      assert.ok(v.distance > 24 && v.distance < 26, `${v.distance}`);
      if (near === "on") assert.equal(v.why, "far");
    }
  }
  const seen = [...VEIN_17F.slice(0, 2), [-2065, 77, 2385] as const];
  const e = ceilingGoldRefusal(netherBot(WORLD, FLOOR_17F, seen), ROOF_ORE_17F, "dug");
  assert.ok(e instanceof ActionError);
  assert.equal(e.code, "unreachable");
  assert.match(e.message, /the nether_gold_ore at \(-2076, 88, 2336\) is in a ceiling 24 blocks away \(13 over the feet\): far ore up in a ceiling is not taken/);
  assert.match(e.message, /gold in a ceiling only within 12 blocks with a floor under it \(the body walks under it and builds up; the owner's rule\); not dug\./);
  assert.match(e.message, /Gold on the floor in sight: the nether_gold_ore at \(-2065, 77, 2385\)/);
  assert.deepEqual({ ...(e.data.ceilingGold as object) }, { at: { x: -2076, y: 88, z: 2336 }, kind: "ceiling", up: 8, across: 20, distance: 24.3, why: "far" });
});

test("17f2: the arrival's six roof ores are 13.5 to 14.9 from the portal's floor (no floor under them either): left, both ways", () => {
  for (const near of ["off", "on"] as const) {
    ceilingGoldKnobs.near = near;
    const bot = netherBot(WORLD, { x: PORTAL_17F.x + 1, y: PORTAL_17F.y, z: PORTAL_17F.z });
    for (const c of ARRIVAL_ORES_17F) {
      const v = ceilingGoldOf(bot, v3(c));
      assert.equal(v.ok, false, `${near} ${c.join(",")}`);
      assert.ok(v.distance > 13.4 && v.distance < 15, `${v.distance}`);
    }
  }
});

test("17f2: a vein in the roof 8 over the floor, 8 across (11.1 to 11.7 off): taken from the stand under it (17f: left)", () => {
  const bot = netherBot(WORLD, START_NEAR_17F2);
  for (const c of NEAR_VEIN_17F2) {
    const v = ceilingGoldOf(bot, v3(c));
    assert.equal(v.kind, "over", `${c.join(",")}: ${JSON.stringify(v)}`);
    assert.ok(v.distance <= NEAR_GOLD && v.distance > 11, `${v.distance}`);
    assert.ok(v.across > 7, `${v.across} across`);
    assert.ok(v.stand && acrossOf({ x: v.stand.x + 0.5, y: v.stand.y, z: v.stand.z + 0.5 }, v3(c)) <= OVER_ACROSS, `the stand under it: ${JSON.stringify(v.stand)}`);
    assert.ok(v.stand && v.stand.y >= 76 && v.stand.y <= 77, "on the floor");
    assert.ok(v.up >= 1 && v.up <= 3, `built up ${v.up}`);
  }
  assert.equal(ceilingGoldRefusal(bot, NEAR_ORE_17F2, "dug"), null, "not refused");
  const walk = walkUnderOf(bot, NEAR_ORE_17F2);
  assert.ok(walk, "walked under first");
  assert.deepEqual(walk.stand, { x: -2072, y: 76, z: 2363 }, "right under the ore, in its own column");
  ceilingGoldKnobs.near = "off";
  for (const c of NEAR_VEIN_17F2) assert.equal(ceilingGoldOf(bot, v3(c)).kind, "ceiling", `the line: ${c.join(",")}`);
  assert.match(ceilingGoldRefusal(bot, NEAR_ORE_17F2, "dug")?.message ?? "", /a build up only to gold right over the bot of at most 3 blocks/);
  assert.equal(walkUnderOf(bot, NEAR_ORE_17F2), null, "the line walks under nothing");
});

test("17f2: right under the vein already: no walk; from the cavern's floor it is 14.4 to 15.5 off: left", () => {
  const under = netherBot(WORLD, { x: -2070.5, y: 77, z: 2364.5 });
  assert.equal(ceilingGoldOf(under, NEAR_ORE_17F2).kind, "over");
  assert.equal(walkUnderOf(under, NEAR_ORE_17F2), null);
  const floor = netherBot(WORLD, FLOOR_17F);
  for (const c of NEAR_VEIN_17F2) assert.equal(ceilingGoldOf(floor, v3(c)).why, "far", c.join(","));
});

test("17f2: a vein in the roof 10 over the floor, 15 off from the run's stand: left, the words send the model to the floor and tunnels", () => {
  const bot = netherBot(WORLD, FLOOR_17F, FAR_VEIN_17F2);
  for (const c of FAR_VEIN_17F2) {
    const v = ceilingGoldOf(bot, v3(c));
    assert.equal(v.kind, "ceiling", c.join(","));
    assert.equal(v.why, "far");
    assert.ok(v.distance > 14.5 && v.distance < 15.6, `${v.distance}`);
  }
  const e = ceilingGoldRefusal(bot, FAR_ORE_17F2, "walked to");
  assert.match(e?.message ?? "", /is in a ceiling 15 blocks away \(10 over the feet\): far ore up in a ceiling is not taken/);
  assert.match(e?.message ?? "", /not walked to\. No gold on the floor in sight: look on along the floor and in tunnels/);
  assert.equal(walkUnderOf(bot, FAR_ORE_17F2), null);
  ceilingGoldKnobs.near = "off";
  assert.equal(ceilingGoldOf(bot, FAR_ORE_17F2).kind, "ceiling", "the line too");
});

test("17f2: from the high shelf (6.6 to 7.9 off) the roof vein's ore at (-2078, 88, 2336) has rock under it, no column open down to the floor: left (open)", () => {
  const bot = netherBot(WORLD, SHELF_17F);
  forgetWalkRegion(bot);
  const v = ceilingGoldOf(bot, { x: -2078, y: 88, z: 2336 });
  assert.equal(v.kind, "ceiling");
  assert.equal(v.why, "open");
  assert.match(ceilingGoldRefusal(bot, { x: -2078, y: 88, z: 2336 }, "dug")?.message ?? "", /with no stand on the floor the bot walks under it to build up from/);
});

test("17f2: mc.collect skips the far vein and takes the near one (17f's line skips both)", () => {
  const near = ceilingCollectSkip(netherBot(WORLD, START_NEAR_17F2), "nether_gold_ore");
  assert.ok(near);
  assert.equal(near.test(new Vec3(...NEAR_VEIN_17F2[0])), false);
  assert.match(near.words, /only within 12 blocks with a floor under it/);
  const far = ceilingCollectSkip(netherBot(WORLD, FLOOR_17F), "nether_gold_ore");
  assert.equal(far?.test(new Vec3(...FAR_VEIN_17F2[0])), true);
  ceilingGoldKnobs.near = "off";
  assert.equal(ceilingCollectSkip(netherBot(WORLD, START_NEAR_17F2), "nether_gold_ore")?.test(new Vec3(...NEAR_VEIN_17F2[0])), true);
});

test("17f2: the gold watch's ore (netherGold.ts goldOreAt): the near vein with no floor gold in sight; 17f's line none", () => {
  const bot = netherBot(WORLD, START_NEAR_17F2, NEAR_VEIN_17F2);
  forgetNetherGold(bot);
  const at = goldOreAt(bot, new Map());
  assert.ok(at && NEAR_VEIN_17F2.some(([x, y, z]) => at.x === x && at.y === y && at.z === z), JSON.stringify(at));
  ceilingGoldKnobs.near = "off";
  assert.equal(goldOreAt(bot, new Map()), null);
});

test("17f2: the verdict with the stand under it: within 12 over a floor taken, beyond 12 or no floor left, the ghast's edge read at the stand", () => {
  const feet = { x: 0.5, y: 65, z: 0.5 };
  const region = { has: () => false, complete: true };
  const edges: Array<unknown> = [];
  const v = (ore: { x: number; y: number; z: number }, under: { x: number; y: number; z: number } | null | undefined, ghast = false, edge = false) =>
    ceilingVerdict({ ore, feet, stands: [], region, ghastSeen: ghast, under, deepEdge: (at) => (edges.push(at), edge) });
  const ore = { x: 8, y: 72, z: 0 };
  const stand = { x: 8, y: 65, z: 1 };
  assert.ok(goldDistance(feet, ore) <= NEAR_GOLD);
  const over = v(ore, stand);
  assert.equal(over.kind, "over", "11.0 off, 8 across: taken (17f: left)");
  assert.deepEqual(over.stand, stand);
  assert.equal(over.up, buildUpFor({ x: 8.5, y: 65, z: 1.5 }, ore));
  assert.equal(v(ore, undefined).kind, "ceiling", "17f's line (no stand under it asked)");
  const open = v(ore, null);
  assert.equal(open.kind, "ceiling");
  assert.equal(open.why, "open");
  const far = v({ x: 10, y: 72, z: 6 }, { x: 10, y: 65, z: 6 });
  assert.equal(far.why, "far", `${goldDistance(feet, { x: 10, y: 72, z: 6 }).toFixed(1)} off`);
  assert.equal(v(ore, stand, true, false).kind, "over", "a ghast seen, no deep edge near the stand");
  edges.length = 0;
  assert.equal(v(ore, stand, true, true).kind, "edge", "a ghast seen and a deep edge near the stand");
  assert.deepEqual(edges, [stand], "the edge read at the stand under it, not at the feet");
});

/** A small place: `solid` cells netherrack, `ores` nether gold ore, the rest air (lava at y 31 and under). */
function builtPlace(solid: (x: number, y: number, z: number) => boolean, ores: Array<[number, number, number]>, box: SiteFixture["kept"]): SiteFixture {
  const palette = ["minecraft:air", "minecraft:netherrack", "minecraft:nether_gold_ore"];
  const rows: SiteFixture["rows"] = [];
  const ore = new Set(ores.map((o) => o.join(",")));
  for (let y = box.y0; y <= box.y1; y++) {
    for (let z = box.z0; z <= box.z1; z++) {
      const runs: Array<[number, number, number]> = [];
      for (let x = box.x0; x <= box.x1; x++) {
        const i = ore.has(`${x},${y},${z}`) ? 2 : solid(x, y, z) ? 1 : 0;
        const last = runs[runs.length - 1];
        if (last && last[2] === i) last[1]++;
        else runs.push([x - box.x0, 1, i]);
      }
      rows.push([y, z, runs]);
    }
  }
  return { name: "built", dim: "the_nether", kept: box, from: "17f2's unit test", palette, rows };
}

const BOX = { x0: -12, x1: 12, y0: 30, y1: 84, z0: -12, z1: 12 };
const lavaSea = (_x: number, y: number): string => (y <= 31 ? "minecraft:lava[level=0]" : "minecraft:air");

test("17f2: the stand under the ore (underStandOf): a column within 2 open from under it to the walked floor; none over a drop, under rock, or off the walk", () => {
  // A floor at y 64 from x -4 to 9 (z -3..3), a roof at y 72 over it; the ore in the roof at (7, 72, 0), 7 across from the bot.
  const floor = (x: number, z: number): boolean => x >= -4 && x <= 9 && Math.abs(z) <= 3;
  const place = builtPlace((x, y, z) => (y === 64 && floor(x, z)) || (y === 72 && Math.abs(x) <= 11 && Math.abs(z) <= 11), [[7, 72, 0]], BOX);
  const world = siteWorld(place, lavaSea);
  const bl = (p: Vec3) => world.getBlock(p);
  const feet = { x: 0.5, y: 65, z: 0.5 };
  const r = walkRegion(bl, feet, { x0: -12, x1: 12, y0: 40, y1: 80, z0: -12, z1: 12 });
  const s = underStandOf(bl, (p) => r.has(p), { x: 7, y: 72, z: 0 }, feet);
  assert.ok(s && s.y === 65 && acrossOf({ x: s.x + 0.5, y: s.y, z: s.z + 0.5 }, { x: 7, y: 72, z: 0 }) <= OVER_ACROSS, JSON.stringify(s));
  assert.equal(s?.x, 7, "the ore's own column first");
  assert.equal(s?.z, 0);
  const bot = netherBot(world, feet);
  const v = ceilingGoldOf(bot, { x: 7, y: 72, z: 0 });
  assert.equal(v.kind, "over");
  assert.ok(walkUnderOf(bot, { x: 7, y: 72, z: 0 }), "walked under");
  // The same ore with no floor under it (the floor ends at x 3: the lava sea 33 under its columns).
  const short = builtPlace((x, y, z) => (y === 64 && x >= -4 && x <= 3 && Math.abs(z) <= 3) || (y === 72 && Math.abs(x) <= 11 && Math.abs(z) <= 11), [[7, 72, 0]], BOX);
  const shortWorld = siteWorld(short, lavaSea);
  assert.equal(ceilingGoldOf(netherBot(shortWorld, feet), { x: 7, y: 72, z: 0 }).why, "open");
  // Rock between: a slab of netherrack at y 68 over the columns under it (an upper floor the bot does not walk).
  const slab = builtPlace((x, y, z) => (y === 64 && floor(x, z)) || (y === 72 && Math.abs(x) <= 11 && Math.abs(z) <= 11) || (y === 68 && x >= 4 && Math.abs(z) <= 3), [[7, 72, 0]], BOX);
  const slabWorld = siteWorld(slab, lavaSea);
  const sv = ceilingGoldOf(netherBot(slabWorld, feet), { x: 7, y: 72, z: 0 });
  assert.notEqual(sv.kind, "over", `${JSON.stringify(sv)}`);
  // Off the walk: the floor under the ore a separate shelf two up (a step of two: no walk).
  const shelf = builtPlace((x, y, z) => (y === 64 && x >= -4 && x <= 3 && Math.abs(z) <= 3) || (y === 66 && x >= 4 && x <= 9 && Math.abs(z) <= 3) || (y === 72 && Math.abs(x) <= 11 && Math.abs(z) <= 11), [[7, 72, 0]], BOX);
  const shelfWorld = siteWorld(shelf, lavaSea);
  assert.equal(ceilingGoldOf(netherBot(shelfWorld, feet), { x: 7, y: 72, z: 0 }).why, "open", "a floor under it the bot does not walk to");
});

test("17f2: the ghast's 60 s: a deep edge near the stand under the ore (none near the bot): left; no ghast or the knob off: taken", () => {
  // The bot on a wide floor (x -4..3, the lava sea 33 under the open beyond); the ore 7 across over a tongue of floor 3 wide
  // running out to x 9 (the drop beside it within 3 of the stand).
  const place = builtPlace(
    (x, y, z) => (y === 64 && ((x >= -4 && x <= 3 && Math.abs(z) <= 5) || (x >= 4 && x <= 9 && Math.abs(z) <= 1))) || (y === 72 && Math.abs(x) <= 11 && Math.abs(z) <= 11),
    [[7, 72, 0]],
    BOX
  );
  const world = siteWorld(place, lavaSea);
  const bot = netherBot(world, { x: 0.5, y: 65, z: 0.5 });
  assert.equal(deepEdgeNear((p) => world.getBlock(p), { x: 0.5, y: 65, z: 0.5 }, 20), false, "no deep edge near the bot");
  assert.equal(ceilingGoldOf(bot, { x: 7, y: 72, z: 0 }).kind, "over", "no ghast: taken");
  markGhastSeen(bot, Date.now() - 5000);
  assert.equal(ceilingGoldOf(bot, { x: 7, y: 72, z: 0 }).kind, "edge");
  assert.match(ceilingGoldRefusal(bot, { x: 7, y: 72, z: 0 }, "dug")?.message ?? "", /with a deep drop near under the stand under it, and a ghast was seen 5 s ago/);
  ceilingGoldKnobs.ghast = "off";
  assert.equal(ceilingGoldOf(bot, { x: 7, y: 72, z: 0 }).kind, "over", "the ghast's knob off");
});

test("17f2: the vein's drops: nether gold ore in a ceiling over the pickup's reach falls to the floor (no catch in the roof); over lava the catch stays", () => {
  assert.equal(dropFallsToFloor("nether_gold_ore", 84, 79, "floor"), true, "5 over the feet onto a floor");
  assert.equal(dropFallsToFloor("nether_gold_ore", 84, 79, "water"), true);
  assert.equal(dropFallsToFloor("nether_gold_ore", 84, 79, "lava"), false, "over lava: caught");
  assert.equal(dropFallsToFloor("nether_gold_ore", 84, 79, "unknown"), false);
  assert.equal(dropFallsToFloor("nether_gold_ore", 81, 79, "floor"), false, "2 over the feet: a drop in its cell is in the pickup's reach");
  assert.equal(dropFallsToFloor("iron_ore", 84, 79, "floor"), false, "other ore: 7w's catch");
  // On the place: the bot on its pillar's top under the near vein (feet 79); the vein's next ore a column over, the floor at 76 under it.
  const bot = netherBot(WORLD, { x: -2071.5, y: 79, z: 2363.5 });
  const next = { x: -2072, y: 84, z: 2362 };
  const landing = dropLanding((p) => WORLD.getBlock(p), next);
  assert.deepEqual([landing.into, landing.y], ["floor", 76]);
  assert.equal(ceilingDropFalls(bot, next, landing.into), true);
  ceilingGoldKnobs.fall = "off";
  assert.equal(ceilingDropFalls(bot, next, landing.into), false, "the knob off: 7w's catch");
  ceilingGoldKnobs.fall = "on";
  // An ore in a roof over open space down to the lava sea (a floor that ends 4 short of its column): caught as before.
  const place = builtPlace((x, y, z) => (y === 64 && x >= -4 && x <= 3 && Math.abs(z) <= 3) || (y === 72 && Math.abs(x) <= 11 && Math.abs(z) <= 11), [[7, 72, 0]], BOX);
  const world = siteWorld(place, lavaSea);
  const into = dropLanding((p) => world.getBlock(p), { x: 7, y: 72, z: 0 }).into;
  assert.equal(into, "lava");
  assert.equal(ceilingDropFalls(netherBot(world, { x: 6.5, y: 66, z: 0.5 }), { x: 7, y: 72, z: 0 }, into), false);
  (bot.game as { dimension: string }).dimension = "minecraft:overworld";
  assert.equal(ceilingDropFalls(bot, next, "floor"), false, "out of the Nether: 7w's");
});
