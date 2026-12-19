// Round 17f (docs/phases/17f.md): the pure decisions of the owner's word of 2026-12-02 (ceilingGold.ts: in the Nether the gold
// is searched on the floor; gold in a ceiling only right over the bot with a short build up, not even that with a ghast seen
// within 60 s and a deep edge near), on z17f-s7's real place (testing/gold17f.ts: the death world's box with the run's changes
// put back) and on small built places.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import {
  acrossOf,
  buildUpFor,
  ceilingCollectSkip,
  ceilingGoldKnobs,
  ceilingGoldOf,
  ceilingGoldRefusal,
  ceilingVerdict,
  deepEdgeNear,
  forgetWalkRegion,
  GHAST_SEEN_MS,
  ghastSeenAgo,
  markGhastSeen,
  noteGhastSeen,
  OVER_ACROSS,
  SHORT_UP,
  walkRegion
} from "./ceilingGold";
import { ActionError } from "./errors";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { ARRIVAL_ORES_17F, FLOOR_17F, FLOOR_ORE_17F, PORTAL_17F, placeBefore17f, ROOF_ORE_17F, SHELF_17F, VEIN_17F } from "./testing/gold17f";
import { siteBot, siteWorld } from "./testing/siteWorld";

const PLACE = placeBefore17f();
const WORLD = siteWorld(PLACE, (_x, y) => (y <= 31 ? "minecraft:lava[level=0]" : "minecraft:air"));
/** The four ores of the floor's vein 46 from the run's bot (its mc.findBlocks saw them with the roof's two). */
const FLOOR_ORES: ReadonlyArray<readonly [number, number, number]> = [[-2065, 77, 2385], [-2066, 78, 2386], [-2065, 78, 2387], [-2066, 78, 2387]];

/** A bot of the site in the Nether at `feet`; its block search (open perception) gives `seen`. */
function netherBot(world: ReturnType<typeof siteWorld>, feet: { x: number; y: number; z: number }, seen: ReadonlyArray<readonly [number, number, number]> = []): Bot {
  const bot = siteBot(world, new Vec3(feet.x, feet.y, feet.z)) as Bot & { health: number; entities: Record<string, unknown> };
  (bot.game as { dimension: string }).dimension = "minecraft:the_nether";
  bot.health = 20;
  bot.entities = {};
  (bot as unknown as { findBlocks: () => Vec3[] }).findBlocks = () => seen.map(([x, y, z]) => new Vec3(x, y, z));
  return bot;
}

const v3 = ([x, y, z]: readonly [number, number, number]): { x: number; y: number; z: number } => ({ x, y, z });

afterEach(() => {
  ceilingGoldKnobs.floor = "on";
  ceilingGoldKnobs.ghast = "on";
});

test("17f: the place is put back as before the run: the roof's vein, the ores over the portal, no pillar, the ledge whole", () => {
  for (const c of [...VEIN_17F, ...ARRIVAL_ORES_17F]) assert.equal(WORLD.getBlock(new Vec3(...c))?.name, "nether_gold_ore", `ore at ${c.join(",")}`);
  assert.equal(WORLD.getBlock(new Vec3(-2035, 75, 2352))?.name, "air", "the arrival's cobblestone pillar out");
  assert.equal(WORLD.getBlock(new Vec3(-2068, 80, 2342))?.name, "netherrack", "the ledge's one layer under the run's last stand");
  assert.equal(WORLD.getBlock(new Vec3(-2068, 79, 2342))?.name, "air", "one layer: open under it");
  for (const c of FLOOR_ORES) assert.equal(WORLD.getBlock(new Vec3(...c))?.name, "nether_gold_ore");
});

test("17f: from the cavern's floor where the model's climb began, the roof's vein is gold in a ceiling, the floor's vein floor gold", () => {
  const bot = netherBot(WORLD, FLOOR_17F);
  for (const c of VEIN_17F) {
    const v = ceilingGoldOf(bot, v3(c));
    assert.equal(v.kind, "ceiling", `the roof's ore ${c.join(",")}: ${JSON.stringify(v)}`);
    assert.equal(v.ok, false);
    assert.ok(v.up >= 8, `a build up of ${v.up}`);
  }
  for (const c of FLOOR_ORES) {
    const v = ceilingGoldOf(bot, v3(c));
    assert.equal(v.kind, "floor", `the floor's ore ${c.join(",")}: ${JSON.stringify(v)}`);
    assert.equal(v.ok, true);
  }
});

test("17f: from the arrival portal the six ores in the roof 11 over its floor (the arrival's pillar of 10) are gold in a ceiling", () => {
  const bot = netherBot(WORLD, PORTAL_17F);
  for (const c of ARRIVAL_ORES_17F) assert.equal(ceilingGoldOf(bot, v3(c)).kind, "ceiling", c.join(","));
  for (const c of FLOOR_ORES) assert.equal(ceilingGoldOf(bot, v3(c)).kind, "floor", `the floor's ore ${c.join(",")} a walk up the slope`);
});

test("17f: from the high shelf (where the climb left the bot) the floor's gold below is no ceiling's: what lies lower is no build up", () => {
  forgetWalkRegion(netherBot(WORLD, SHELF_17F));
  const bot = netherBot(WORLD, SHELF_17F);
  for (const c of FLOOR_ORES) assert.equal(ceilingGoldOf(bot, v3(c)).ok, true, c.join(","));
});

test("17f: the model's mc.goTo and mc.mine to the roof's ore are refused with the reason and the floor's gold named; the knob off: not", () => {
  const bot = netherBot(WORLD, FLOOR_17F, [...VEIN_17F.slice(0, 2), ...FLOOR_ORES]);
  for (const what of ["walked to", "dug"]) {
    const e = ceilingGoldRefusal(bot, ROOF_ORE_17F, what);
    assert.ok(e instanceof ActionError, what);
    assert.equal(e.code, "unreachable");
    assert.match(e.message, /nether_gold_ore at \(-2076, 88, 2336\) is in a ceiling/);
    assert.match(e.message, new RegExp(`not ${what}\\.`));
    assert.match(e.message, /Gold on the floor in sight: the nether_gold_ore at \(-2065, 77, 2385\)/);
    assert.equal((e.data.ceilingGold as { kind: string }).kind, "ceiling");
  }
  assert.equal(ceilingGoldRefusal(bot, FLOOR_ORE_17F, "dug"), null, "the floor's gold is not refused");
  assert.equal(ceilingGoldRefusal(bot, { x: -2064, y: 74, z: 2353 }, "walked to"), null, "a walk to no gold ore is not looked at");
  const none = ceilingGoldRefusal(netherBot(WORLD, FLOOR_17F, VEIN_17F), ROOF_ORE_17F, "dug");
  assert.match(none?.message ?? "", /No gold on the floor in sight: look on along the floor/);
  ceilingGoldKnobs.floor = "off";
  assert.equal(ceilingGoldRefusal(bot, ROOF_ORE_17F, "dug"), null, "the line");
});

test("17f: out of the Nether nothing is refused", () => {
  const bot = netherBot(WORLD, FLOOR_17F);
  (bot.game as { dimension: string }).dimension = "minecraft:overworld";
  assert.equal(ceilingGoldRefusal(bot, ROOF_ORE_17F, "dug"), null);
  assert.equal(ceilingCollectSkip(bot, "nether_gold_ore"), null);
});

test("17f: mc.collect of nether_gold_ore skips the roof's gold and takes the floor's; of other blocks nothing is skipped", () => {
  const bot = netherBot(WORLD, FLOOR_17F);
  const skip = ceilingCollectSkip(bot, "nether_gold_ore");
  assert.ok(skip);
  assert.equal(skip.test(new Vec3(-2076, 88, 2336)), true);
  assert.equal(skip.test(new Vec3(-2065, 77, 2385)), false);
  assert.equal(skip.test(new Vec3(-2064, 74, 2353)), false, "no gold ore there");
  assert.match(skip.words, /gold in a ceiling/);
  assert.equal(ceilingCollectSkip(bot, "netherrack"), null);
  assert.equal(ceilingCollectSkip(bot, "minecraft:nether_gold_ore") !== null, true);
});

test("17f: the verdict: floor gold always; the ceiling's only right over the bot with a short build up; the ghast's 60 s and a deep edge: none", () => {
  const feet = { x: 0.5, y: 65, z: 0.5 };
  const region = (has: boolean, complete = true) => ({ has: () => has, complete });
  const v = (ore: { x: number; y: number; z: number }, stands: Array<{ x: number; y: number; z: number }>, r = region(false), ghast = false, edge = false) =>
    ceilingVerdict({ ore, feet, stands, region: r, ghastSeen: ghast, deepEdge: () => edge });
  const over = { x: 0, y: 71, z: 0 };
  assert.equal(v(over, []).kind, "over", "6 over the feet, right over: a build up of 1");
  assert.equal(buildUpFor(feet, over), 1);
  assert.equal(v(over, [], region(false), true, false).kind, "over", "a ghast seen, no deep edge: still");
  assert.equal(v(over, [], region(false), false, true).kind, "over", "a deep edge, no ghast: still");
  assert.equal(v(over, [], region(false), true, true).kind, "edge", "a ghast seen and a deep edge near: no");
  assert.equal(buildUpFor(feet, { x: 0, y: 73, z: 0 }), SHORT_UP);
  assert.equal(v({ x: 0, y: 73, z: 0 }, []).kind, "over", `8 over: a build up of ${SHORT_UP}`);
  assert.equal(v({ x: 0, y: 74, z: 0 }, []).kind, "ceiling", "9 over: more than a short build up");
  assert.equal(v({ x: 2, y: 71, z: 1 }, []).kind, "ceiling", `${acrossOf(feet, { x: 2, y: 71, z: 1 }).toFixed(1)} across: not right over (${OVER_ACROSS})`);
  assert.equal(v({ x: 1, y: 71, z: 1 }, []).kind, "over", "the next column's corner: right over");
  const stand = { x: 5, y: 70, z: 0 };
  assert.equal(v({ x: 5, y: 72, z: 1 }, [stand], region(true)).kind, "floor", "a stand on the floor the bot walks");
  assert.equal(v({ x: 5, y: 72, z: 1 }, [stand], region(false, false)).kind, "floor", "the walk not followed to its end: left as it was");
  assert.equal(v({ x: 5, y: 72, z: 1 }, [stand], region(false)).kind, "ceiling", "its stand up a cliff, off the floor");
  assert.equal(v({ x: 5, y: 66, z: 1 }, [{ x: 5, y: 66, z: 0 }], region(false)).kind, "floor", "a stand one over the feet: no build up");
  assert.equal(v({ x: 9, y: 58, z: 1 }, [{ x: 9, y: 59, z: 1 }], region(false)).kind, "floor", "below the bot: no build up");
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
  return { name: "built", dim: "the_nether", kept: box, from: "17f's unit test", palette, rows };
}

const BOX = { x0: -8, x1: 8, y0: 30, y1: 80, z0: -8, z1: 8 };

test("17f: gold in a low roof right over the bot: a short build up (both ways the same); with a ghast seen and a deep drop beside: none", () => {
  // A floor of netherrack 7 across at y 64, a roof at y 71 over it, the ore in the roof over the middle.
  const wide = builtPlace((x, y, z) => (y === 64 || y === 71) && Math.abs(x) <= 3 && Math.abs(z) <= 3, [[0, 71, 0]], BOX);
  const bot = netherBot(siteWorld(wide, () => "minecraft:air"), { x: 0.5, y: 65, z: 0.5 });
  assert.equal(ceilingGoldOf(bot, { x: 0, y: 71, z: 0 }).kind, "over");
  markGhastSeen(bot, Date.now() - 5000);
  assert.equal(ceilingGoldOf(bot, { x: 0, y: 71, z: 0 }).kind, "over", "the floor wide: no deep edge near");
  // The floor 3 across over the open Nether (the lava sea at 31): a deep edge within 3.
  const narrow = builtPlace((x, y, z) => (y === 64 && Math.abs(x) <= 1 && Math.abs(z) <= 1) || (y === 71 && Math.abs(x) <= 3 && Math.abs(z) <= 3), [[0, 71, 0]], BOX);
  const world = siteWorld(narrow, (_x, y) => (y <= 31 ? "minecraft:lava[level=0]" : "minecraft:air"));
  const edgeBot = netherBot(world, { x: 0.5, y: 65, z: 0.5 });
  assert.equal(deepEdgeNear((p) => world.getBlock(p), { x: 0.5, y: 65, z: 0.5 }, 20), true);
  assert.equal(ceilingGoldOf(edgeBot, { x: 0, y: 71, z: 0 }).kind, "over", "no ghast seen: the short build up");
  markGhastSeen(edgeBot, Date.now() - 5000);
  const v = ceilingGoldOf(edgeBot, { x: 0, y: 71, z: 0 });
  assert.equal(v.kind, "edge");
  assert.match(ceilingGoldRefusal(edgeBot, { x: 0, y: 71, z: 0 }, "dug")?.message ?? "", /a ghast was seen 5 s ago/);
  ceilingGoldKnobs.ghast = "off";
  assert.equal(ceilingGoldOf(edgeBot, { x: 0, y: 71, z: 0 }).kind, "over", "the ghast's knob off");
  ceilingGoldKnobs.ghast = "on";
  markGhastSeen(edgeBot, Date.now() - GHAST_SEEN_MS - 1000);
  assert.equal(ceilingGoldOf(edgeBot, { x: 0, y: 71, z: 0 }).kind, "over", "the ghast seen more than 60 s ago");
});

test("17f: the walk's region: a step up of one and drops of up to three, no step up of two, no drop of four", () => {
  // Terraces east of the start: +1 at x 2, then +2 at x 4 (no walk up); west: -3 at x -2, then -4 more at x -4.
  const floorY = (x: number): number => (x >= 4 ? 67 : x >= 2 ? 65 : x >= -1 ? 64 : x >= -3 ? 61 : 57);
  const place = builtPlace((x, y, z) => Math.abs(z) <= 1 && y <= floorY(x) && y >= 50, [], BOX);
  const world = siteWorld(place, () => "minecraft:air");
  const r = walkRegion((p) => world.getBlock(p), { x: 0.5, y: 65, z: 0.5 }, { x0: -8, x1: 8, y0: 40, y1: 75, z0: -8, z1: 8 });
  assert.equal(r.complete, true);
  assert.equal(r.has({ x: 2, y: 66, z: 0 }), true, "a step up of one");
  assert.equal(r.has({ x: 4, y: 68, z: 0 }), false, "a step up of two");
  assert.equal(r.has({ x: -2, y: 62, z: 0 }), true, "a drop of three");
  assert.equal(r.has({ x: -4, y: 58, z: 0 }), false, "a drop of four");
  const small = walkRegion((p) => world.getBlock(p), { x: 0.5, y: 65, z: 0.5 }, { x0: -8, x1: 8, y0: 40, y1: 75, z0: -8, z1: 8 }, 3);
  assert.equal(small.complete, false, "the walk cut at its most");
});

test("17f: the ghast's 60 s: a ghast's shot at the bot noted, forgotten after 60 s", () => {
  const bot = netherBot(WORLD, FLOOR_17F);
  markGhastSeen(bot, null);
  const now = Date.now();
  assert.equal(ghastSeenAgo(bot, now), null);
  noteGhastSeen(bot, now, now - 2000);
  assert.equal(ghastSeenAgo(bot, now), 2000);
  assert.equal(ghastSeenAgo(bot, now + GHAST_SEEN_MS), null);
});
