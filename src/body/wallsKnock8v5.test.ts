// Round 8v5 (docs/phases/8v5.md; the owner's word of 2026-12-05 on 8v2's open point 2, his Q189): the walls' answer to a hit's
// knock-back out of their cell while they go up (walls.ts knockStepOf, knockKnobs.answer), pure. 8v2's three cases: an arrow at a
// click pushed the bot one cell over (`skel` rep 3 of m_skel2: west, (-8606, 32, -19196) to x -8606.5; rep 6: south; room rep 1:
// north), into a cell of the walls' plan, and every click there was refused.
import assert from "node:assert/strict";
import { test } from "node:test";
import { KNOCK_OFF, KNOCK_STEPS, knockKnobs, knockStepOf } from "./walls";

const FEET = { x: -8606, y: 32, z: -19196 };

test("8v5: the default answer is the step back into the walls' cell (wall3: `near` since, back the line); at most a few steps in one walls", () => {
  const raw = process.env.WALLS_KNOCK?.trim().toLowerCase();
  assert.equal(knockKnobs.answer, raw === "off" || raw === "anew" || raw === "back" ? raw : "near");
  assert.ok(KNOCK_STEPS >= 1 && KNOCK_STEPS <= 3);
  assert.equal(KNOCK_OFF, 0.2);
});

test("8v5: m_skel2 rep 3, pushed west into the west wall cell: back steps into the old cell, anew takes the west cell, off is the line", () => {
  const pos = { x: -8606.5, y: 32, z: -19195.4 };
  assert.deepEqual(knockStepOf(FEET, pos, "back"), { feet: FEET, anew: false, from: { x: -8607, y: 32, z: -19196 } });
  assert.deepEqual(knockStepOf(FEET, pos, "anew"), { feet: { x: -8607, y: 32, z: -19196 }, anew: true, from: { x: -8607, y: 32, z: -19196 } });
  assert.equal(knockStepOf(FEET, pos, "off"), null);
});

test("8v5: in the middle of its cell (within 0.2) nothing; over the edge of its own cell the step to its middle in both answers", () => {
  assert.equal(knockStepOf(FEET, { x: -8605.5, y: 32, z: -19195.5 }, "back"), null);
  assert.equal(knockStepOf(FEET, { x: -8605.32, y: 32, z: -19195.65 }, "anew"), null);
  // 0.35 off to the west, still in its own cell (the body over the edge into the west wall cell): no new cell for anew.
  const edge = { x: -8605.85, y: 32, z: -19195.5 };
  assert.deepEqual(knockStepOf(FEET, edge, "back"), { feet: FEET, anew: false, from: FEET });
  assert.deepEqual(knockStepOf(FEET, edge, "anew"), { feet: FEET, anew: false, from: FEET });
});

test("8v5: room rep 1's second knock, into the diagonal cell: back to the old cell, or the walls anew round the diagonal one", () => {
  const feet = { x: 7700, y: 160, z: 7694 };
  const pos = { x: 7699.5, y: 160, z: 7693.3 };
  assert.deepEqual(knockStepOf(feet, pos, "back")?.feet, feet);
  assert.deepEqual(knockStepOf(feet, pos, "anew")?.feet, { x: 7699, y: 160, z: 7693 });
});

test("8v5: a change of height (follow()'s) and a place farther than the cells round the walls' are no knock", () => {
  assert.equal(knockStepOf(FEET, { x: -8606.5, y: 31, z: -19195.5 }, "back"), null);
  assert.equal(knockStepOf(FEET, { x: -8606.5, y: 33, z: -19195.5 }, "anew"), null);
  assert.equal(knockStepOf(FEET, { x: -8607.5, y: 32, z: -19195.5 }, "back"), null);
  assert.equal(knockStepOf(FEET, { x: -8605.5, y: 32, z: -19193.5 }, "anew"), null);
});
