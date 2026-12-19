// cm1 (docs/phases/cm1.md), the owner's word of 2026-12-13: the whole run with the task as a player writes it,
// "Complete Minecraft". Its own scenario, so its runs are counted apart from z1's; everything but the words is z1's.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Scenario } from "./scenario";
import { findScenario } from "./scenarios";

test("z1-complete-minecraft is z1 with the player's words for its task", () => {
  const z1 = findScenario("z1-dragon-from-nothing");
  const cm = findScenario("z1-complete-minecraft");
  assert.ok(z1 && cm);
  assert.equal(cm.goal, "Complete Minecraft");
  const rest = (s: Scenario) => {
    const { id: _id, title: _title, goal: _goal, ...others } = s;
    return others;
  };
  assert.deepEqual(rest(cm), rest(z1), "the start, success, budget, stages, perception, death rule and fresh world stay z1's");
});
