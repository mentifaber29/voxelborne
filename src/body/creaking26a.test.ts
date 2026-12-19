// Round 26a (docs/phases/26a.md): the creaking's pure half (creaking.ts): its data, the one to face, the way back with the look held,
// the heart in the look.
import assert from "node:assert/strict";
import { test } from "node:test";
import { boundAs, boundCreaking, creakingActive, creakingAttackRefusal, creakingHome, creakingKnobs, creakingLetBe, creakingToFace, forgetCreaking, heartAs, heartShown, noteOwnSwing, noteTwitch, SHOW_MS, heartInLook, inCone, lineClear, planRetreat, stepsFrom, viewOf, RETREAT_NEAR, RETREAT_TO, type CellLookup, type CreakingSeen } from "./creaking";

const meta = (active: boolean, home: { x: number; y: number; z: number } | null): unknown[] => {
  const m: unknown[] = [];
  if (active) m[17] = true;
  if (home) m[19] = home;
  return m;
};

test("26a: a creaking's heart and wake are read from its entity data (17 is_active, 19 home_pos)", () => {
  const bound = { name: "creaking", metadata: meta(true, { x: 984, y: 118, z: -1390 }) };
  assert.deepEqual(creakingHome(bound), { x: 984, y: 118, z: -1390 });
  assert.equal(boundCreaking(bound), true);
  assert.equal(creakingActive(bound), true);
  const egg = { name: "creaking", metadata: meta(false, null) };
  assert.equal(boundCreaking(egg), false);
  assert.equal(creakingActive(egg), false);
  assert.equal(boundCreaking({ name: "zombie", metadata: meta(true, { x: 1, y: 2, z: 3 }) }), false);
  assert.equal(boundCreaking(undefined), false);
});

test("26a: creakingLetBe and mc.attack's refusal follow the knob; the line counts the creaking as any mob", () => {
  const bound = { name: "creaking", metadata: meta(true, { x: 984, y: 118, z: -1390 }) };
  const was = creakingKnobs.on;
  try {
    creakingKnobs.on = true;
    assert.equal(creakingLetBe(bound, "open"), true);
    assert.match(creakingAttackRefusal(bound, "open", false) ?? "", /bound to its creaking heart at \(984, 118, -1390\)/);
    assert.equal(creakingAttackRefusal({ name: "creaking", metadata: [] }, "open", false), null, "open: no heart in its data, a mob");
    creakingKnobs.on = false;
    assert.equal(creakingLetBe(bound, "open"), false);
    assert.equal(creakingLetBe(bound, "vanilla"), false);
    assert.equal(creakingAttackRefusal(bound, "open", false), null);
    assert.equal(creakingAttackRefusal(bound, "vanilla", true), null);
  } finally {
    creakingKnobs.on = was;
  }
});

test("26a: the owner's word (2026-12-11): the heart's place in vanilla only once the bot's blow showed it, in open always", () => {
  const bound = { name: "creaking", metadata: meta(true, { x: 984, y: 118, z: -1390 }) };
  const noData = { name: "creaking", metadata: meta(true, null) };
  const was = { ...creakingKnobs };
  try {
    Object.assign(creakingKnobs, { on: true, shown: true });
    // Vanilla, no blow: no place; every creaking bound (the server's bit unread), so a fight never takes one.
    assert.equal(heartAs(bound, "vanilla", false), null);
    assert.equal(boundAs(noData, "vanilla"), true);
    assert.equal(boundAs({ name: "zombie", metadata: [] }, "vanilla"), false);
    assert.equal(creakingLetBe(noData, "vanilla"), true);
    const refused = creakingAttackRefusal(bound, "vanilla", false) ?? "";
    assert.match(refused, /bound to its creaking heart somewhere near, inside a pale oak trunk:/);
    assert.doesNotMatch(refused, /984|118|1390/);
    // Vanilla, the blow showed it: the place.
    assert.deepEqual(heartAs(bound, "vanilla", true), { x: 984, y: 118, z: -1390 });
    assert.match(creakingAttackRefusal(bound, "vanilla", true) ?? "", /heart at \(984, 118, -1390\)/);
    // Open: always, and bound by its data.
    assert.deepEqual(heartAs(bound, "open", false), { x: 984, y: 118, z: -1390 });
    assert.equal(boundAs(noData, "open"), false);
    // The knob off: the first form, the data read in every profile.
    creakingKnobs.shown = false;
    assert.deepEqual(heartAs(bound, "vanilla", false), { x: 984, y: 118, z: -1390 });
    assert.equal(boundAs(noData, "vanilla"), false);
  } finally {
    Object.assign(creakingKnobs, was);
  }
});

test("26a: the record: the bot's own swing and the creaking's twitch within SHOW_MS show its heart; gone, it is forgotten", () => {
  const bot = {};
  const other = {};
  assert.equal(noteTwitch(bot, 7, 1000), false, "a twitch with no swing of the bot's (another's blow): nothing shown");
  assert.equal(heartShown(bot, 7), false);
  noteOwnSwing(bot, 7, 2000);
  assert.equal(heartShown(bot, 7), false, "a swing alone: not yet (the reach, a held hit)");
  assert.equal(noteTwitch(bot, 7, 2000 + SHOW_MS + 1), false, "a twitch too late");
  noteOwnSwing(bot, 7, 5000);
  assert.equal(noteTwitch(bot, 8, 5100), false, "another creaking's twitch");
  assert.equal(noteTwitch(bot, 7, 5200), true);
  assert.equal(heartShown(bot, 7), true);
  assert.equal(heartShown(other, 7), false, "per bot");
  assert.equal(heartShown(bot, 8), false, "per creaking");
  forgetCreaking(bot, 7);
  assert.equal(heartShown(bot, 7), false);
});

test("26a: creakingToFace takes the one that struck, else the nearest awake known within 16; never one asleep or with no heart", () => {
  const c = (over: Partial<CreakingSeen>): CreakingSeen => ({ id: 1, distance: 5, bound: true, active: true, known: true, hitMsAgo: null, ...over });
  assert.equal(creakingToFace([c({ id: 1, distance: 9 }), c({ id: 2, distance: 4 })])?.id, 2);
  assert.equal(creakingToFace([c({ id: 1, distance: 3 }), c({ id: 2, distance: 6, hitMsAgo: 500 })])?.id, 2);
  assert.equal(creakingToFace([c({ active: false })]), null, "asleep: let be (a look within 12 would wake it)");
  assert.equal(creakingToFace([c({ known: false })]), null, "not known");
  assert.equal(creakingToFace([c({ distance: 17 })]), null, "beyond 16");
  assert.equal(creakingToFace([c({ bound: false, hitMsAgo: 100 })]), null, "no heart: fought as any mob");
  assert.equal(creakingToFace([c({ active: false, known: false, hitMsAgo: 2000 })])?.id, 1, "its blow, whatever was known");
  assert.equal(creakingToFace([c({ active: false, hitMsAgo: 3500 })]), null);
});

test("26a: the look's cone is the game's 60 degrees round the view", () => {
  const eye = { x: 0, y: 65.62, z: 0 };
  const north = viewOf(0, 0);
  assert.ok(Math.abs(north.z + 1) < 1e-9);
  assert.equal(inCone(eye, north, { x: 0, y: 65.62, z: -5 }), true);
  assert.equal(inCone(eye, north, { x: 2.8, y: 65.62, z: -5 }), true, "29 degrees off");
  assert.equal(inCone(eye, north, { x: 9, y: 65.62, z: -5 }), false, "61 degrees off");
  assert.equal(inCone(eye, north, { x: 0, y: 65.62, z: 5 }), false, "behind");
});

/** A flat world: stone at y 63, air above, `put` over it; beyond 80 nothing known. */
function world(put: Record<string, string> = {}): CellLookup {
  return (x, y, z) => {
    if (Math.abs(x) > 80 || Math.abs(z) > 80) return null;
    const own = put[`${x},${y},${z}`];
    if (own) return { name: own, boundingBox: own === "air" || own === "lava" || own === "water" || own === "short_grass" ? "empty" : "block" };
    return y <= 63 ? { name: "stone", boundingBox: "block" } : { name: "air", boundingBox: "empty" };
  };
}

const across = (c: { x: number; z: number }, k: { x: number; z: number }): number => Math.hypot(c.x + 0.5 - k.x, c.z + 0.5 - k.z);

function checkNeverToward(path: ReadonlyArray<{ x: number; y: number; z: number }>, start: { x: number; z: number }, k: { x: number; z: number }): void {
  let d = across(start, k);
  for (const c of path) {
    const n = across(c, k);
    assert.ok(n >= d - 0.3 - 1e-9, `a step toward it: ${d.toFixed(2)} to ${n.toFixed(2)} at ${c.x},${c.y},${c.z}`);
    assert.ok(n >= RETREAT_NEAR, `within ${RETREAT_NEAR} of it at ${c.x},${c.z}`);
    d = n;
  }
}

test("26a: planRetreat on open ground: away from the creaking to 34, never a step toward it", () => {
  const creaking = { x: 0.5, y: 64, z: 2.5 };
  const plan = planRetreat(world(), { x: 0, y: 64, z: 0 }, creaking);
  assert.equal(plan.reached, true);
  assert.ok(plan.distance >= RETREAT_TO);
  assert.ok(plan.path.length >= 30 && plan.path.length <= 40, `${plan.path.length} cells`);
  checkNeverToward(plan.path, { x: 0, z: 0 }, creaking);
  assert.ok(plan.path[plan.path.length - 1].z < -25, "north, away from it");
});

test("26a: planRetreat goes round a wall behind the bot, not through the creaking; a pit with no way out gives no way", () => {
  const put: Record<string, string> = {};
  // A wall of stone two high from x -6 to 6 at z -2 (behind the bot), the creaking south.
  for (let x = -6; x <= 6; x++) for (const y of [64, 65, 66]) put[`${x},${y},-2`] = "stone";
  const creaking = { x: 0.5, y: 64, z: 3.5 };
  const plan = planRetreat(world(put), { x: 0, y: 64, z: 0 }, creaking);
  assert.equal(plan.reached, true);
  checkNeverToward(plan.path, { x: 0, z: 0 }, creaking);
  assert.ok(plan.path.every((c) => !put[`${c.x},${c.y},${c.z}`]), "not through the wall");
  // Walled in three high on all sides: no step at all.
  const pit: Record<string, string> = {};
  for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) if (x !== 0 || z !== 0) for (const y of [64, 65, 66]) pit[`${x},${y},${z}`] = "stone";
  const none = planRetreat(world(pit), { x: 0, y: 64, z: 0 }, { x: 0.5, y: 64, z: 3.5 });
  assert.equal(none.reached, false);
  assert.equal(none.path.length, 0);
});

test("26a: planRetreat keeps off lava, takes a step up and a drop of 3, not one of 4", () => {
  const put: Record<string, string> = {};
  for (let x = -40; x <= 40; x++) for (let z = -3; z >= -6; z--) put[`${x},63,${z}`] = "lava";
  const creaking = { x: 0.5, y: 64, z: 3.5 };
  const plan = planRetreat(world(put), { x: 0, y: 64, z: 0 }, creaking, { maxNodes: 4000 });
  for (const c of plan.path) assert.notEqual(put[`${c.x},${c.y - 1},${c.z}`], "lava", `on lava at ${c.x},${c.z}`);
  const lookup = world({ "1,64,0": "stone", "-1,63,0": "air", "-1,62,0": "air", "-1,61,0": "air", "0,63,1": "air", "0,62,1": "air", "0,61,1": "air", "0,60,1": "air" });
  const steps = stepsFrom(lookup, { x: 0, y: 64, z: 0 });
  assert.ok(steps.some((s) => s.x === 1 && s.y === 65 && s.z === 0), "a step up");
  assert.ok(steps.some((s) => s.x === -1 && s.y === 61 && s.z === 0), "a drop of 3");
  assert.ok(!steps.some((s) => s.x === 0 && s.z === 1), "no drop of 4");
});

test("26a: planRetreat keeps the creaking in sight: a way round a pillar's far side costs more than one in the open", () => {
  // Pillars of stone east of the bot; the creaking south: the open way west and north is taken.
  const put: Record<string, string> = {};
  for (let z = -40; z <= 0; z++) for (const y of [64, 65, 66]) put[`3,${y},${z}`] = "stone";
  const creaking = { x: 0.5, y: 64, z: 3.5 };
  const plan = planRetreat(world(put), { x: 0, y: 64, z: 0 }, creaking);
  assert.equal(plan.reached, true);
  assert.ok(plan.path.every((c) => c.x < 3), "not behind the wall");
  assert.equal(lineClear(world(put), { x: 0.5, y: 65.62, z: 0.5 }, { x: 5.5, y: 65, z: 0.5 }), false);
  assert.equal(lineClear(world(put), { x: 0.5, y: 65.62, z: 0.5 }, { x: 0.5, y: 65, z: 3.5 }), true);
});

test("26a: the heart is broken only with the creaking in the look at it and in sight", () => {
  const eye = { x: 0.5, y: 65.62, z: 0.5 };
  const creaking = { x: 0.5, y: 64, z: 3.5 };
  assert.equal(heartInLook(eye, { x: 1, y: 65.5, z: 3.0 }, creaking, () => true), true, "beside it");
  assert.equal(heartInLook(eye, { x: 0.5, y: 65.5, z: -3 }, creaking, () => true), false, "behind the bot");
  assert.equal(heartInLook(eye, { x: 4.5, y: 65.5, z: 0.5 }, creaking, () => true), false, "east, 49 degrees off it and more");
  assert.equal(heartInLook(eye, { x: 1, y: 65.5, z: 3.0 }, creaking, () => false), false, "not in sight");
});
