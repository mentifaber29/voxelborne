// Round 20e2 (docs/phases/20e2.md), the owner's word of 2026-12-04 on 20e's questions 2 to 4: the pure decisions.
// Shears cut a web as a sword does (cobweb.ts webCutterOf: the walks' digs, the cut out), a sword still taken first; with neither,
// out of a web on foot (leaveWebWanted: at once with no walk under way, else once the walk is stuck), the hand only where the walk
// gets nowhere, from a slot that wears nothing (bareHandSlot); the model's own mc.mine of a web with neither refused
// (webMineRefusal); and on z20a-s1's spider corridor (the fixture 20e-z20a-s1-webs as at 348.28) the nearest stand clear of webs
// from where the line's box hung (hurtingBlock.ts clearStandNear, the walk's goal) within reach on foot.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { Vec3 } from "vec3";
import { LEAVE_STUCK_MOVE, LEAVE_STUCK_MS, NO_WEB_DIG, WEB_CUTTER_ONLY, bareHandSlot, carriesWebCutter, cobwebKnobs, leaveWebWanted, webCellsOfBox, webCutterOf, webDigCost, webHandHolds, webMineRefusal } from "./cobweb";
import { STAND_RING, clearStandNear, type Reader } from "./hurtingBlock";
import { atTheStart } from "./testing/site20e";
import { siteWorld } from "./testing/siteWorld";

afterEach(() => {
  cobwebKnobs.shears = true;
  cobwebKnobs.walkOut = true;
  cobwebKnobs.mineCutter = true;
  cobwebKnobs.bareHand = true;
});

const carrier = (items: string[], off: string | null = null): Parameters<typeof webCutterOf>[0] => ({ inventory: { items: () => items.map((name) => ({ name })), slots: Object.assign(new Array(46).fill(null), { 45: off ? { name: off } : null }) } });

test("20e2 webCutterOf: a sword first (its string), else shears; shears in the off hand count; the knob off: the sword alone (20e)", () => {
  assert.equal(webCutterOf(carrier(["shears", "stone_sword"])), "sword");
  assert.equal(webCutterOf(carrier(["cobblestone", "shears"])), "shears");
  assert.equal(webCutterOf(carrier(["cobblestone"], "shears")), "shears");
  assert.equal(webCutterOf(carrier(["cobblestone", "iron_pickaxe"], "shield")), null);
  cobwebKnobs.shears = false;
  assert.equal(webCutterOf(carrier(["cobblestone", "shears"])), null, "the line");
  assert.equal(webCutterOf(carrier(["iron_sword"])), "sword");
});

test("20e2 the walks' dig of a web: with shears as with a sword (nav.ts webDigCost on carriesWebCutter); with neither none", () => {
  assert.equal(webDigCost("cobweb", () => carriesWebCutter(carrier(["shears"]))), 0);
  assert.equal(webDigCost("cobweb", () => carriesWebCutter(carrier(["stone_sword"]))), 0);
  assert.equal(webDigCost("cobweb", () => carriesWebCutter(carrier(["iron_pickaxe"]))), NO_WEB_DIG);
  cobwebKnobs.shears = false;
  assert.equal(webDigCost("cobweb", () => carriesWebCutter(carrier(["shears"]))), NO_WEB_DIG, "the line: 20e's sword alone");
});

test("20e2 leaveWebWanted: no cutter, at once with no walk under way; a walk under way only once stuck; the fight at hand first", () => {
  const base = { webs: 1, cutter: false, diggingWeb: false, atHand: 0, walking: false, watchedMs: 0, moved: 0 };
  assert.ok(leaveWebWanted(base), "standing (a wait, a dig elsewhere, a fall into it): at once");
  assert.ok(!leaveWebWanted({ ...base, webs: 0 }), "out of webs");
  assert.ok(!leaveWebWanted({ ...base, cutter: true }), "a sword or shears: the cut (cut_web)");
  assert.ok(!leaveWebWanted({ ...base, diggingWeb: true }), "a dig of one of its webs under way goes on");
  assert.ok(!leaveWebWanted({ ...base, atHand: 1 }), "a mob that strikes at hand: the fight first (handFirst)");
  const walk = { ...base, walking: true };
  assert.ok(!leaveWebWanted({ ...walk, watchedMs: 250, moved: 0 }), "a walk just come into a web: watched first");
  assert.ok(!leaveWebWanted({ ...walk, watchedMs: LEAVE_STUCK_MS, moved: 1.0 }), "a walk on the ground at a web's pace (0.5 a second) goes on");
  assert.ok(leaveWebWanted({ ...walk, watchedMs: LEAVE_STUCK_MS, moved: 0.2 }), "a walk in the air (0.1 a second) or held: stuck");
  assert.ok(leaveWebWanted({ ...walk, watchedMs: LEAVE_STUCK_MS * 0.8, moved: LEAVE_STUCK_MOVE - 0.01 }), "the window as the ticks fill it");
});

test("20e2 webHandHolds: a mob at hand holds the walk out back only for a bot that fights (a weapon, or one to be made); the knob off: always (20e's handFirst)", () => {
  assert.equal(webHandHolds({ atHand: 0, armed: true, armable: false }), false);
  assert.equal(webHandHolds({ atHand: 1, armed: true, armable: false }), true);
  assert.equal(webHandHolds({ atHand: 2, armed: false, armable: true }), true);
  // 20e's place with no sword and no wood: no fight comes, the flight in the web gets nowhere: the walk goes on.
  assert.equal(webHandHolds({ atHand: 1, armed: false, armable: false }), false);
  cobwebKnobs.bareHand = false;
  assert.equal(webHandHolds({ atHand: 1, armed: false, armable: false }), true);
  assert.equal(webHandHolds({ atHand: 0, armed: false, armable: false }), false);
});

test("20e2 bareHandSlot: the hand digs a web from a slot that wears nothing", () => {
  const pick = { maxDurability: 250 };
  const block = { maxDurability: 0 };
  assert.equal(bareHandSlot([null, pick, block], 0), 0, "nothing held: as it is");
  assert.equal(bareHandSlot([block, pick], 0), 0, "a block held: as it is");
  assert.equal(bareHandSlot([block, pick, null, block], 1), 2, "a pickaxe held: an empty slot first");
  assert.equal(bareHandSlot([pick, pick, block, block, pick, pick, pick, pick, pick], 0), 2, "no empty slot: one that wears nothing");
  assert.equal(bareHandSlot(new Array(9).fill(pick), 4), null, "all tools: the held one");
});

test("20e2 webMineRefusal: the model's mc.mine of a cobweb with neither a sword nor shears refused; with either, or any other block, not", () => {
  const at = { x: 3752, y: -7, z: 16283 };
  const words = webMineRefusal("cobweb", ["cobblestone", "iron_pickaxe", "shield"], at);
  assert.equal(words, `cobweb at (3752, -7, 16283): ${WEB_CUTTER_ONLY}, and neither is carried`);
  assert.match(words ?? "", /^cobweb at \(3752, -7, 16283\): a cobweb is mined only with a sword or shears, and neither is carried$/);
  assert.equal(webMineRefusal("cobweb", [], at), words);
  assert.equal(webMineRefusal("cobweb", ["shears"], at), null, "shears: allowed (the owner's word)");
  assert.equal(webMineRefusal("cobweb", ["wooden_sword"], at), null);
  assert.equal(webMineRefusal("stone", [], at), null, "other blocks: as before");
  assert.equal(webMineRefusal(undefined, [], at), null, "not loaded: mine's own error");
  cobwebKnobs.shears = false;
  assert.equal(webMineRefusal("cobweb", ["shears"], at), null, "shears whatever the cut's knob says (chooseTool cuts with them)");
  cobwebKnobs.mineCutter = false;
  assert.equal(webMineRefusal("cobweb", [], at), null, "the line: 17b2's break by hand");
});

test("20e2 on z20a-s1's spider corridor: from where the line's box hung a stand clear of webs within reach on foot (the walk's goal)", () => {
  const world = siteWorld(atTheStart(), (_x, y) => (y < 0 ? "minecraft:deepslate" : "minecraft:stone"));
  const read: Reader = (x, y, z) => {
    const b = world.getBlock(new Vec3(x, y, z));
    return b ? { name: b.name, boundingBox: b.boundingBox } : null;
  };
  const isWeb = (p: Vec3): boolean => world.getBlock(p)?.name === "cobweb";
  // webCut20e.test.ts: the line's stay at 13.3 s, in the air, sinking; and the run's last place (348.645), on the planks.
  for (const [pos, want] of [
    [{ x: 3752.7, y: -6.1, z: 16279.4 }, "(3751, -7, 16277)"],
    [{ x: 3752.5, y: -7, z: 16282.7 }, "(3753, -7, 16281)"]
  ] as const) {
    assert.ok(webCellsOfBox(isWeb, pos).length > 0, `in a web at ${JSON.stringify(pos)}`);
    const stand = clearStandNear(read, pos);
    assert.equal(String(stand), want);
    assert.ok(stand && Math.abs(stand.x - Math.floor(pos.x)) <= STAND_RING && Math.abs(stand.z - Math.floor(pos.z)) <= STAND_RING);
    assert.deepEqual(webCellsOfBox(isWeb, { x: stand.x + 0.5, y: stand.y, z: stand.z + 0.5 }), [], "the box there clear of webs");
  }
});
