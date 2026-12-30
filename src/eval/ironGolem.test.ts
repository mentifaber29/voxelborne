// Round golem1 (docs/phases/golem1.md): the iron golem's scenarios (scenarios/ironGolem.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { IRON_GOLEM } from "../core/taskModes";
import { evaluate } from "../core/conditions";
import { scriptStagesFor } from "./agents/scriptAgent";
import { findScenario } from "./scenarios";
import { GOLEM_KILLED, IRON_GOLEM_SCENARIOS } from "./scenarios/ironGolem";

test("golem1: ig1 and ig2 are registered, offer the mode, end at a death and have the script agent's line", () => {
  assert.deepEqual(IRON_GOLEM_SCENARIOS.map((s) => s.id), ["ig1-golem-built", "ig2-golem-met"]);
  for (const s of IRON_GOLEM_SCENARIOS) {
    assert.equal(findScenario(s.id), s);
    assert.deepEqual(s.modes, [IRON_GOLEM]);
    assert.equal(s.stopOnDeath, true);
    assert.deepEqual(scriptStagesFor(s.goal as string), ["golem"], `${s.id}: not the iron pickaxe's rungs, which the kit names`);
  }
});

test("golem1: the kill is a dead golem's ingots, not the kit's", async () => {
  const carried = async (inventory: Record<string, number>): Promise<boolean> => (await evaluate(GOLEM_KILLED, { inventory } as never)).ok;
  assert.equal(await carried({ iron_ingot: 4 }), true);
  assert.equal(await carried({ iron_ingot: 36, pumpkin: 1 }), false, "the kit as it was given");
  assert.equal(await carried({ iron_ingot: 9, iron_block: 3 }), false, "a block crafted back");
  assert.equal(await carried({ iron_block: 4 }), false);
  assert.equal(await carried({}), false);
});
