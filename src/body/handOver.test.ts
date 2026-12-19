// gap1 (handOver.ts; tobycm1 runs 42, 11-r3, 24, 19): the threat read at a reaction's end, and the pace of the hand-overs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { HANDOVER_AGAIN_MS, HANDOVER_HIT_MS, handOverAtOnce, keepShield, OWN_RULES_KINDS, ownRulesOf, shieldKeptFor, takeKeptShield, threatAtBot } from "./handOver";

test("gap1: a known striker near is the threat (tobycm1 run 42: defend's end with piglins at 1.6)", () => {
  assert.equal(threatAtBot({ atHand: ["piglin", "piglin", "piglin"], sinceHit: null, lowNear: null }), "piglin near (3 in all)");
  assert.equal(threatAtBot({ atHand: ["wither_skeleton"], sinceHit: 400, hitBy: "skeleton", lowNear: null }), "wither_skeleton near", "the striker near is said first");
});

test("gap1: a mob's hit within HANDOVER_HIT_MS is the threat; an older one is none", () => {
  assert.equal(threatAtBot({ atHand: [], sinceHit: 200, hitBy: "enderman", lowNear: null }), "a hit by enderman 0.2 s ago");
  assert.equal(threatAtBot({ atHand: [], sinceHit: HANDOVER_HIT_MS, lowNear: null }), "a hit by a mob 1.5 s ago");
  assert.equal(threatAtBot({ atHand: [], sinceHit: HANDOVER_HIT_MS + 1, lowNear: null }), null);
});

test("gap1: the flight's health with a known hostile near is the threat (tobycm1 run 19: health 4, the hoglin coming)", () => {
  assert.equal(threatAtBot({ atHand: [], sinceHit: null, lowNear: "hoglin" }), "the flight's health with hoglin near");
});

test("gap1: nothing at the bot, no hand-over (a reaction that ended in the clear keeps its quiet half second)", () => {
  assert.equal(threatAtBot({ atHand: [], sinceHit: null, lowNear: null }), null);
});

test("gap1: hand-overs at once no closer than a tick's time", () => {
  assert.equal(handOverAtOnce(10_000, 0), true, "the first");
  assert.equal(handOverAtOnce(10_000 + HANDOVER_AGAIN_MS - 1, 10_000), false, "again within a tick's time: the tick's own pace");
  assert.equal(handOverAtOnce(10_000 + HANDOVER_AGAIN_MS, 10_000), true);
});

test("gap1: a kept shield is taken once (by the next defend's fight, or to be lowered)", () => {
  const bot = {};
  assert.equal(shieldKeptFor(bot), false);
  keepShield(bot);
  assert.equal(shieldKeptFor(bot), true);
  assert.equal(takeKeptShield(bot), true);
  assert.equal(takeKeptShield(bot), false, "taken already");
  assert.equal(shieldKeptFor({}), false, "another bot's is its own");
});

test("gap1, the owner's limit: the cage, walls round the bot and a skill's own fight keep their rules; blazes are theirs", () => {
  assert.equal(ownRulesOf({ cage: false, walled: false, fighting: false }), null, "in the open: the hand-over's");
  assert.equal(ownRulesOf({ cage: true, walled: false, fighting: true }), "the blaze cage", "build or farm (cagePhase.ts)");
  assert.equal(ownRulesOf({ cage: false, walled: true, fighting: false }), "walled in", "burning or shot at in the walls too");
  assert.equal(ownRulesOf({ cage: false, walled: false, fighting: true }), "a fight of its own");
  assert.ok(OWN_RULES_KINDS.has("blaze"), "a blaze's fire is the cage's and the blaze rest's (18j)");
  for (const kind of ["piglin", "wither_skeleton", "hoglin", "enderman", "skeleton", "zombie"]) assert.ok(!OWN_RULES_KINDS.has(kind), `${kind}: tobycm1's deaths`);
});
