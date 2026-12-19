// toss1 (flightNowhere.ts; cm4ib-01: 22 group's flights in 6 s, each "ran 0 blocks" with four legs "unreachable"): the read of a
// flight that got nowhere, and its words for the no-way end.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NOWHERE_MOVED, NOWHERE_OUTCOMES, NOWHERE_WORDS, flightGotNowhere, nowhereWhy } from "./flightNowhere";

test("toss1: four legs unreachable, 0 blocks run, two hoglins still near: got nowhere (cm4ib-01's flights)", () => {
  assert.equal(flightGotNowhere({ legs: 4, failed: 4, moved: 0, near: 2, ended: false }), true);
  assert.equal(flightGotNowhere({ legs: 4, failed: 4, moved: 1, near: 2, ended: false }), true);
  assert.equal(flightGotNowhere({ legs: 4, failed: 4, moved: NOWHERE_MOVED, near: 2, ended: false }), true, "its first flight: 2 blocks");
});

test("toss1: a flight that got away somewhere is the plain flight's end, as before", () => {
  assert.equal(flightGotNowhere({ legs: 4, failed: 4, moved: NOWHERE_MOVED + 1, near: 2, ended: false }), false, "3 blocks off: on its way");
  assert.equal(flightGotNowhere({ legs: 3, failed: 2, moved: 1, near: 2, ended: false }), false, "a leg that got there");
  assert.equal(flightGotNowhere({ legs: 4, failed: 4, moved: 0, near: 0, ended: false }), false, "none near any more");
  assert.equal(flightGotNowhere({ legs: 0, failed: 0, moved: 0, near: 2, ended: false }), false, "no leg: the first pick's no-way end is the terrain's");
  assert.equal(flightGotNowhere({ legs: 4, failed: 4, moved: 0, near: 2, ended: true }), false, "another end already");
});

test("toss1: the outcomes that get the flight nowhere are no way there, standing still and a blow at hand", () => {
  for (const o of ["unreachable", "stood still", "struck at hand"]) assert.equal(NOWHERE_OUTCOMES.has(o), true, o);
  for (const o of ["there", "the shield up", "a seal behind", "toward hoglin ahead", "hit on the way", "a meal", "stuck", "failed"]) assert.equal(NOWHERE_OUTCOMES.has(o), false, o);
});

test("toss1: the no-way end's words begin with \"no way out\" (the tick's quiet after a no-way end reads them)", () => {
  assert.ok(NOWHERE_WORDS.startsWith("no way out"));
  assert.equal(nowhereWhy(4, 0, ["0 in 0.1 s unreachable", "1 in 0.1 s unreachable"]), "4 legs, each without a way there: 0 in 0.1 s unreachable, 1 in 0.1 s unreachable; 0 blocks from where it began");
  assert.equal(nowhereWhy(1, 1, ["1 in 0.0 s stood still"]), "1 leg, each without a way there: 1 in 0.0 s stood still; 1 block from where it began");
});
