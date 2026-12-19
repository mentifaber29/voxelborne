// site1 (docs/phases/site1.md): the owner's rules for a building site as decisions: what mc.collect leaves where it is,
// where no shaft begins, where a chest is set. The beach village's numbers: its area from (133, 33), 34 east and south.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { Vec3 } from "vec3";
import { keepClear, keptClearAt, nearSite, sitesKnown, type KeptSite } from "./keepClear";
import { GATHER_MARGIN, SITE_RULES_SAID, chestRefusal, coverOver, digStartRefusal, gatherLeftOut, inPit, isStoreKind, leftOutWords, offTheSite, siteRulesKnobs, storeOnTop, waterAt, type SiteBlock, type SiteLook } from "./siteRules";

afterEach(() => {
  keepClear("plan_site", []);
  keepClear("build:Dieter", []);
  Object.assign(siteRulesKnobs, { gather: true, water: true, chests: true, oneStore: true, gatherBuildingOnly: true });
});

const hut: KeptSite = { name: "fisher-hut", min: { x: 140, z: 40 }, max: { x: 146, z: 46 } };
const road: KeptSite = { name: "road-1", min: { x: 150, z: 43 }, max: { x: 150, z: 43 }, guard: { minY: 62, maxY: 66 }, road: true };
const near = (x: number, z: number): KeptSite | null => nearSite(x, z, GATHER_MARGIN);

/** A flat beach: sand up to y 63, air over it; `set` names other cells ("x,y,z" -> block name, "" for air). */
function beach(set: Record<string, string> = {}): SiteLook {
  return (p: Vec3): SiteBlock | null => {
    const named = set[`${p.x},${p.y},${p.z}`];
    const name = named !== undefined ? named : p.y <= 63 ? "sand" : "air";
    if (name === "") return { name: "air", boundingBox: "empty" };
    return { name, boundingBox: name === "air" || name === "water" || name === "chest" ? "empty" : "block" };
  };
}

test("a site's ground and the margin round it, at any height; a building that stands counts, its ground is free for a chest", () => {
  assert.equal(sitesKnown(), false);
  assert.equal(near(143, 43), null, "no site: nothing asks");
  keepClear("plan_site", [hut, road]);
  assert.equal(sitesKnown(), true);
  assert.equal(near(143, 43)?.name, "fisher-hut", "on the plot");
  assert.equal(near(124, 43)?.name, "fisher-hut", "16 west of its edge");
  assert.equal(near(123, 43), null, "17 west");
  assert.equal(near(166, 43)?.name, "road-1", "16 east of the road's cell");
  assert.equal(near(167, 43), null);
  assert.equal(near(162.9, 62.9)?.name, "fisher-hut", "a corner of the margin, the cell floored");
  keepClear("build:Dieter", [{ name: "cabin", min: { x: 300, z: 300 }, max: { x: 306, z: 306 }, stands: true }]);
  assert.equal(near(310, 310)?.name, "cabin", "a build of its own that stands keeps the gathering away");
  assert.equal(keptClearAt(303, 303), null, "and its ground holds no chest off");
  assert.equal(keptClearAt(143, 43), "fisher-hut", "a planned plot does");
});

test("mc.collect leaves a site's ground where it is, and in building work what water touches", () => {
  keepClear("plan_site", [hut]);
  const wet = (c: { x: number }): boolean => c.x === 100;
  // chk3 (docs/phases/chk3.md, the owner's word of 2026-12-10): the margin holds in building work only.
  assert.equal(gatherLeftOut({ x: 150, y: 63, z: 50 }, { near, wet, building: true }), "site", "in building work");
  assert.equal(gatherLeftOut({ x: 150, y: 63, z: 50 }, { near, wet, building: false }), null, "chk3: a task that does not build gathers there as before site1");
  siteRulesKnobs.gatherBuildingOnly = false;
  assert.equal(gatherLeftOut({ x: 150, y: 63, z: 50 }, { near, wet, building: false }), "site", "site1's line: for every task of the process");
  siteRulesKnobs.gatherBuildingOnly = true;
  assert.equal(gatherLeftOut({ x: 150, y: 20, z: 50 }, { near, wet, building: true }), "site", "deep under it too: the way there begins on it");
  assert.equal(gatherLeftOut({ x: 100, y: 63, z: 50 }, { near, wet, building: true }), "water");
  assert.equal(gatherLeftOut({ x: 100, y: 63, z: 50 }, { near, wet, building: false }), null, "a survival task's clay is taken as before");
  assert.equal(gatherLeftOut({ x: 90, y: 63, z: 50 }, { near, wet, building: true }), null);
  siteRulesKnobs.gather = false;
  siteRulesKnobs.water = false;
  assert.equal(gatherLeftOut({ x: 150, y: 63, z: 50 }, { near, wet, building: true }), null, "the line of before");
  assert.equal(gatherLeftOut({ x: 100, y: 63, z: 50 }, { near, wet, building: true }), null);
});

test("water in the cell or against a face of it, not across a corner", () => {
  const look = beach({ "10,63,10": "water", "20,64,20": "water" });
  assert.equal(waterAt(look, { x: 10, y: 63, z: 10 }), true, "in it");
  assert.equal(waterAt(look, { x: 11, y: 63, z: 10 }), true, "beside it");
  assert.equal(waterAt(look, { x: 10, y: 62, z: 10 }), true, "under it");
  assert.equal(waterAt(look, { x: 20, y: 63, z: 20 }), true, "water over it");
  assert.equal(waterAt(look, { x: 11, y: 63, z: 11 }), false, "across a corner");
  assert.equal(waterAt(look, { x: 12, y: 63, z: 10 }), false, "one further");
});

test("the nearest ground off the site, and what the not_found says", () => {
  keepClear("plan_site", [hut]);
  const off = offTheSite({ x: 143.5, y: 64, z: 43.5 }, near);
  assert.ok(off);
  assert.equal(near(off.x, off.z), null);
  assert.ok(Math.hypot(off.x - 143, off.z - 43) <= 28, "the nearest ring that is off it");
  assert.deepEqual(offTheSite({ x: 10, y: 64, z: 10 }, near), { x: 10, z: 10 }, "off it already");
  const words = leftOutWords({ site: 37, water: 4 }, "fisher-hut", off);
  assert.match(words, /^; 37 left where they are: nothing is gathered within 16 blocks of a building site \(fisher-hut\)/);
  assert.match(words, new RegExp(`the nearest ground off it is about \\(${off.x}, ${off.z}\\)`));
  assert.match(words, /; 4 left where they are: in building work nothing is dug in or right beside water/);
  assert.equal(leftOutWords({}, null, null), "");
  assert.match(SITE_RULES_SAID, /within 16 blocks of its buildings and roads/);
});

test("no shaft and no mine begins on a site", () => {
  keepClear("plan_site", [hut]);
  // Leo's mc.digDown(61) began at (134.5, 61, 39.4), on the settlement's ground.
  const why = digStartRefusal({ x: 134.5, y: 61, z: 39.4 }, near, "shaft", true);
  assert.match(why ?? "", /^the bot stands at \(134, 61, 39\), within 16 blocks of a building site \(fisher-hut\): no shaft is dug there/);
  assert.match(why ?? "", /the nearest ground off it is about \(/);
  assert.equal(digStartRefusal({ x: 100, y: 61, z: 39 }, near, "shaft", true), null);
  // chk3: outside building work a shaft begins there as before site1; site1's line (gatherBuildingOnly off) refused it.
  assert.equal(digStartRefusal({ x: 134.5, y: 61, z: 39.4 }, near, "shaft", false), null, "chk3: not in building work");
  siteRulesKnobs.gatherBuildingOnly = false;
  assert.match(digStartRefusal({ x: 134.5, y: 61, z: 39.4 }, near, "shaft", false) ?? "", /^the bot stands at \(134, 61, 39\)/, "site1's line");
  siteRulesKnobs.gatherBuildingOnly = true;
  siteRulesKnobs.gather = false;
  assert.equal(digStartRefusal({ x: 134.5, y: 61, z: 39.4 }, near, "shaft", true), null);
});

test("a chest's cover and a pit", () => {
  assert.equal(coverOver(beach(), { x: 5, y: 64, z: 5 }), null, "the open sky");
  assert.deepEqual(coverOver(beach({ "5,67,5": "oak_planks" }), { x: 5, y: 64, z: 5 }), { name: "oak_planks", y: 67 }, "a roof");
  assert.equal(coverOver(beach({ "5,67,5": "oak_leaves" }), { x: 5, y: 64, z: 5 }), null, "a tree's leaves are none");
  // A pit two deep and three wide, the chest on its floor at y 62 in the middle: sand at y 63 two blocks off on all sides.
  const pit: Record<string, string> = {};
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const y of [62, 63]) pit[`${5 + dx},${y},${5 + dz}`] = "";
  assert.equal(inPit(beach(pit), { x: 5, y: 62, z: 5 }), true);
  assert.equal(storeOnTop(beach(pit), { x: 5, y: 62, z: 5 }), false);
  assert.equal(inPit(beach(), { x: 5, y: 64, z: 5 }), false, "on the beach");
  // Against a house's wall and beside a slope: a side stays open.
  assert.equal(inPit(beach({ "6,65,5": "oak_planks", "5,65,6": "sand", "5,65,4": "sand" }), { x: 5, y: 64, z: 5 }), false);
  assert.equal(storeOnTop(beach(), { x: 5, y: 64, z: 5 }), true);
});

test("a building site's chest: on what is planned, wet, below ground, in a pit, a second store", () => {
  keepClear("plan_site", [hut]);
  const ask = (set: Record<string, string> = {}, stores: Array<{ x: number; y: number; z: number }> = []) => ({ look: beach(set), planned: keptClearAt, stores });
  assert.equal(chestRefusal({ x: 138, y: 64, z: 43 }, "chest", ask()), null, "on open, dry ground beside the plot");
  assert.match(chestRefusal({ x: 143, y: 64, z: 43 }, "chest", ask()) ?? "", /^\(143, 64, 43\) is ground planned for fisher-hut: a building site's chests stand on top: on dry, open ground at the edge of the site, beside what is planned and not on it$/);
  assert.match(chestRefusal({ x: 138, y: 64, z: 43 }, "barrel", ask({ "137,64,43": "water" })) ?? "", /is in or right beside water: a building site's barrels stand on top/);
  assert.match(chestRefusal({ x: 138, y: 64, z: 43 }, "chest", ask({ "137,63,43": "water" })) ?? "", /is in or right beside water/, "on the bank's edge: the water lies against the block it stands on");
  assert.equal(chestRefusal({ x: 138, y: 64, z: 43 }, "chest", ask({ "136,63,43": "water" })), null, "one block back from the edge");
  assert.match(chestRefusal({ x: 138, y: 60, z: 43 }, "chest", ask({ "138,60,43": "", "138,61,43": "" })) ?? "", /lies under sand at y 62: .*not below ground and not under a roof/);
  const pit: Record<string, string> = {};
  for (const y of [62, 63]) pit[`138,${y},43`] = "";
  assert.match(chestRefusal({ x: 138, y: 62, z: 43 }, "chest", ask(pit)) ?? "", /lies in a pit, ground stands over it on all four sides/);
  // The beach village's five: (132, 64, 27) stood when (138, 64, 27) and (140, 64, 32) were set.
  const first = [{ x: 132, y: 64, z: 27 }];
  assert.match(chestRefusal({ x: 138, y: 64, z: 27 }, "chest", ask({}, first)) ?? "", /^a store stands 6 blocks from \(138, 64, 27\) already, at \(132, 64, 27\): a building site has one store, .* set this chest within 2 blocks of it$/);
  assert.equal(chestRefusal({ x: 133, y: 64, z: 27 }, "chest", ask({}, first)), null, "its other half");
  assert.equal(chestRefusal({ x: 134, y: 64, z: 28 }, "chest", ask({}, first)), null, "a row beside it");
  siteRulesKnobs.oneStore = false;
  assert.equal(chestRefusal({ x: 138, y: 64, z: 27 }, "chest", ask({}, first)), null);
  siteRulesKnobs.chests = false;
  assert.equal(chestRefusal({ x: 143, y: 64, z: 43 }, "chest", ask()), null, "the line of before");
});

test("what a store is made of", () => {
  assert.equal(isStoreKind("chest"), true);
  assert.equal(isStoreKind("minecraft:barrel"), true);
  assert.equal(isStoreKind("trapped_chest"), true);
  assert.equal(isStoreKind("ender_chest"), false);
  assert.equal(isStoreKind("crafting_table"), false);
  assert.equal(isStoreKind(null), false);
});
