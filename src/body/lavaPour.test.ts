// Lava poured where it reaches the bot (phase 5i: r1 run 4 poured its lava bucket into its own cell).
import assert from "node:assert/strict";
import { test } from "node:test";
import { lavaReachesBot } from "./lavaPour";

const feet = { x: 0, y: 64, z: 0 };
const allOpen = () => true;
const walled = () => false;

test("into the feet or head cell, beside them, above the head: it reaches the bot", () => {
  assert.equal(lavaReachesBot({ x: 0, y: 64, z: 0 }, feet, allOpen), true, "its own cell (r1 run 4)");
  assert.equal(lavaReachesBot({ x: 0, y: 65, z: 0 }, feet, allOpen), true, "the head cell");
  assert.equal(lavaReachesBot({ x: 0, y: 66, z: 0 }, feet, allOpen), true, "above the head");
  assert.equal(lavaReachesBot({ x: 1, y: 64, z: 0 }, feet, allOpen), true, "beside the feet");
  assert.equal(lavaReachesBot({ x: 0, y: 65, z: -1 }, feet, allOpen), true, "beside the head");
  assert.equal(lavaReachesBot({ x: 1, y: 64, z: 1 }, feet, allOpen), true, "diagonally beside, open between");
});

test("two off, below, or diagonally beside with walls between: it does not", () => {
  assert.equal(lavaReachesBot({ x: 2, y: 64, z: 0 }, feet, allOpen), false, "two off");
  assert.equal(lavaReachesBot({ x: 1, y: 63, z: 0 }, feet, allOpen), false, "beside the floor: it flows down and away");
  assert.equal(lavaReachesBot({ x: 1, y: 64, z: 1 }, feet, walled), false, "a mold walled on the bot's side");
});
