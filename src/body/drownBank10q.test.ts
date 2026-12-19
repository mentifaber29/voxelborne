// Round 10q (z10k-s5, 2026-11-25: a bare bot with 7 oak planks, slain by drowned under a lip of dirt and grass that hangs
// over a lake from a stone cliff): the flight's land (waterThreats.ts landNear) takes no lip over the water for a bank a
// step is set against, reads open water under a lip as water on the way, and gives a step bank's foot in the water for the
// swim; on the fixture of the death's place (testing/fixtures/sites/10q-z10k-bank.json.gz, read on server 5 after the run)
// and on worlds built in memory.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { readSite, siteLookup } from "./testing/siteFixture";
import { standInRange } from "./swim";
import { landNear, stepBank } from "./waterThreats";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromProperties(name: string, props: Record<string, unknown>, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */

type World = (p: Vec3) => Block | null;
const cache = new Map<string, Block>();
function make(name: string): Block {
  let b = cache.get(name);
  if (!b) {
    b = BlockFor.fromProperties(name, name === "water" ? { level: 0 } : {}, 0);
    cache.set(name, b);
  }
  return b;
}

/**
 * A lake 9 across (x and z -4..4), its water's top at 62, stone banks round it to 64 (the stand at 65: two over the
 * water's top), air over; `put` the blocks set in it.
 */
function lake(put: (x: number, y: number, z: number) => string | null = () => null): World {
  return (p) => {
    const set = put(p.x, p.y, p.z);
    if (set) return make(set);
    const inside = Math.abs(p.x) <= 4 && Math.abs(p.z) <= 4;
    if (p.y <= 50) return make("stone");
    if (p.y <= 62) return make(inside ? "water" : "stone");
    if (p.y <= 64) return make(inside ? "air" : "stone");
    return make("air");
  };
}

/** The lake's lip as the run's: dirt one over the water's top, grass on it, over the north row (x -1..1, z -4), the water under it. */
const LIP = (x: number, y: number, z: number): string | null => (z === -4 && x >= -1 && x <= 1 ? (y === 63 ? "dirt" : y === 64 ? "grass_block" : null) : null);

const isLip = (at: { x: number; z: number }): boolean => Math.floor(at.z) === -4 && Math.abs(Math.floor(at.x)) <= 1;

test("10q stepBank: a bank solid at the water's top and one over it; not a lip over the water, not water", () => {
  const w = lake(LIP);
  assert.equal(stepBank(w, -5, 0, 62), true, "the west bank");
  assert.equal(stepBank(w, 0, -4, 62), false, "the lip: water at the top under it");
  assert.equal(stepBank(w, 0, 0, 62), false, "the lake");
});

test("10q landNear: with a block for a step, a lip over the water is no bank (the line took it, z10k-s5); a real bank two high is, its foot in the water given", () => {
  const w = lake(LIP);
  const from = { x: 0.5, y: 62.2, z: -2.5 };
  const pick = landNear(w, from, 62, [], 28, { step: true });
  assert.ok(pick, "a bank");
  assert.ok(!isLip(pick!.at), `not the lip: ${JSON.stringify(pick)}`);
  assert.equal(pick!.step, true, JSON.stringify(pick));
  assert.equal(pick!.at.y, 65);
  // The foot: open water at the surface beside the bank, on the way from the bot.
  assert.ok(pick!.water, JSON.stringify(pick));
  const foot = pick!.water!;
  assert.equal(foot.y, 62);
  assert.equal(w(new Vec3(foot.x, 62, foot.z))?.name, "water");
  assert.equal(w(new Vec3(foot.x, 63, foot.z))?.name, "air");
  // Beside the bank's face (the stand itself is a cell or two further in, as every pick).
  const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  assert.ok(sides.some(([dx, dz]) => stepBank(w, Math.floor(foot.x) + dx, Math.floor(foot.z) + dz, 62)), `beside the bank: ${JSON.stringify(pick)}`);
  // Without a block for a step there is none (every bank two over the water).
  assert.equal(landNear(w, from, 62, [], 28, {}), null);
  // The lip's own column: not a step's bank, though it reads as land two over the water.
  const atLip = landNear(w, { x: 0.5, y: 62.2, z: -3.3 }, 62, [], 28, { step: true });
  assert.ok(atLip && !isLip(atLip.at), JSON.stringify(atLip));
});

test("10q landNear: from under a lip two over the water (the run's spot), the water under it is swum through: land beyond, with or without a step", () => {
  // The run's spot: the bot at the surface under a block two over the water's top (its head at the block's underside), a
  // bank one over the water 6 west (a swimmer climbs out onto it), the rest of the banks two high.
  const w = lake((x, y, z) => (x === 0 && z === 0 && y === 64 ? "dirt" : x === -5 && z === 0 && y >= 63 && y <= 64 ? "air" : LIP(x, y, z)));
  const from = { x: 0.5, y: 62.2, z: 0.5 };
  const pick = landNear(w, from, 62, [], 28, {});
  assert.ok(pick, "land past the bot's own column (before: none, its column read as land three over the water)");
  assert.equal(Math.floor(pick!.at.x) <= -5, true, JSON.stringify(pick));
  assert.equal(pick!.at.y, 63);
  assert.ok(!pick!.step);
  const stepped = landNear(w, from, 62, [], 28, { step: true });
  assert.ok(stepped && !isLip(stepped.at) && !(Math.floor(stepped.at.x) === 0 && Math.floor(stepped.at.z) === 0), JSON.stringify(stepped));
});

test("10q standInRange: no cell to stand in near the foot of a bank over deep water (the search for one ran out its 1.5 s); one on a shelf; the bank's own cells do not count", () => {
  const w = lake();
  // The water's top cell at the west bank's foot: the lake 12 deep there, the bank solid beside it.
  assert.equal(standInRange(w, { x: -3.5, y: 62, z: 0.5 }, 1, { x: 0.5, y: 62.2, z: 0.5 }), false);
  assert.equal(standInRange(w, { x: -3.5, y: 62, z: 0.5 }, 3, { x: 0.5, y: 62.2, z: 0.5 }), false, "the bank's cells in range are no stand for a swim");
  // A shelf a cell under the top at the bank's foot (a block at y 61 under the top water cell): a stand.
  const shelf = lake((x, y) => (x === -4 && y === 60 ? "stone" : null));
  assert.equal(standInRange(shelf, { x: -3.5, y: 62, z: 0.5 }, 1, { x: 0.5, y: 62.2, z: 0.5 }), true);
  // The start's own cell counts though the plan never checks it for a swim (the bot stands on a step).
  const step = lake((x, y, z) => (x === 0 && z === 0 && y === 61 ? "stone" : null));
  assert.equal(standInRange(step, { x: 0.5, y: 62, z: 0.5 }, 1, { x: 0.5, y: 62, z: 0.5 }), true);
  // Past a range of 4 not looked through.
  assert.equal(standInRange(w, { x: 0.5, y: 62, z: 0.5 }, 5, { x: 0.5, y: 62.2, z: 0.5 }), true);
});

test("10q the death's place (fixture 10q-z10k-bank): where the flight began and at the lip, the pick is never the lip; from the lip there is land", () => {
  const site = siteLookup(readSite("10q-z10k-bank")) as unknown as World;
  // The lip: dirt at (19423, 63, -18688), grass on it at 64, dirt at (19423, 64, -18689) over the run's spot.
  assert.equal(site(new Vec3(19423, 63, -18688))?.name, "dirt");
  assert.equal(site(new Vec3(19423, 62, -18688))?.name, "water");
  assert.equal(stepBank(site, 19423, -18688, 62), false);
  const runLip = (at: { x: number; z: number }): boolean => Math.floor(at.x) === 19423 && Math.floor(at.z) === -18688;
  // 3.35 min, where the flight began, the drowned 15.7 and 20.8 off: the line's pick was the lip's top (19423.5, 65, -18687.5) 9 off.
  const start = { x: 19423.5, y: 62, z: -18697.6 };
  const drowned = [{ x: 19417.6, y: 52, z: -18687 }, { x: 19417.1, y: 48.4, z: -18683.3 }];
  const first = landNear(site, start, 62, drowned, 28, { step: true });
  assert.ok(first, "land");
  assert.ok(!runLip(first!.at), `not the lip: ${JSON.stringify(first)}`);
  if (first!.step) assert.ok(first!.water && site(new Vec3(first!.water.x, 62, first!.water.z))?.name === "water", JSON.stringify(first));
  // 3.58 min, at the lip, the drowned at 1 and 4: the line's pick was the lip's top 1 off (with the planks), none without.
  const lip = { x: 19423.5, y: 62.2, z: -18688.3 };
  const near = [{ x: 19422.9, y: 61.8, z: -18689.2 }, { x: 19421.2, y: 61.6, z: -18691.1 }];
  for (const step of [true, false]) {
    const pick = landNear(site, lip, 62, near, 28, { step });
    assert.ok(pick, `land from the lip (step ${step})`);
    assert.ok(!runLip(pick!.at), `not the lip (step ${step}): ${JSON.stringify(pick)}`);
    assert.ok(Math.hypot(pick!.at.x - lip.x, pick!.at.z - lip.z) > 3, JSON.stringify(pick));
  }
});
