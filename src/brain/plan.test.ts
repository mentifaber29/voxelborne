import assert from "node:assert/strict";
import { test } from "node:test";
import type { WorldState } from "../core/worldState";
import { Plan, PlanInputError, parseCondition, parseSteps } from "./plan";

function world(inventory: Record<string, number> = {}, blocks: Record<string, string> = {}): WorldState {
  return {
    position: { x: 0.5, y: 64, z: 0.5 },
    dimension: "overworld",
    health: 20,
    food: 20,
    inventory,
    blockAt: (p) => blocks[`${p.x},${p.y},${p.z}`] ?? "air"
  };
}

test("parseCondition accepts every condition type and strips namespaces", () => {
  assert.deepEqual(parseCondition({ type: "inventory", item: "minecraft:oak_log", min: 3 }), { type: "inventory", item: "oak_log", min: 3 });
  assert.deepEqual(parseCondition({ type: "blockAt", pos: { x: 1, y: 2, z: 3 }, block: "stone" }), { type: "blockAt", pos: { x: 1, y: 2, z: 3 }, block: "stone" });
  assert.deepEqual(parseCondition({ type: "near", pos: { x: 1, y: 2, z: 3 }, range: 2 }), { type: "near", pos: { x: 1, y: 2, z: 3 }, range: 2 });
  assert.deepEqual(parseCondition({ type: "dimension", name: "minecraft:the_nether" }), { type: "dimension", name: "the_nether" });
  assert.deepEqual(
    parseCondition({ type: "any", of: [{ type: "inventory", item: "*_log", min: 1 }, { type: "all", of: [{ type: "dimension", name: "overworld" }] }] }),
    { type: "any", of: [{ type: "inventory", item: "*_log", min: 1 }, { type: "all", of: [{ type: "dimension", name: "overworld" }] }] }
  );
});

test("parseCondition reads blockNear and caps its range at 64", () => {
  assert.deepEqual(parseCondition({ type: "blockNear", block: "minecraft:end_portal_frame", range: 16 }), { type: "blockNear", block: "end_portal_frame", range: 16 });
  assert.deepEqual(parseCondition({ type: "blockNear", block: "spawner", range: 500 }), { type: "blockNear", block: "spawner", range: 64 });
});

test("parseCondition names the path of what is wrong", () => {
  const fails = (value: unknown, pattern: RegExp): void => {
    assert.throws(() => parseCondition(value), (error: unknown) => error instanceof PlanInputError && pattern.test(error.message));
  };
  fails(null, /done_when must be a condition object/);
  fails({ type: "has", item: "x" }, /done_when\.type must be one of inventory, blockAt, near, blockNear, dimension, chest, all, any/);
  fails({ type: "inventory", item: "", min: 1 }, /done_when\.item must be a non-empty string/);
  fails({ type: "inventory", item: "x", min: -1 }, /done_when\.min must be a number >= 0/);
  fails({ type: "blockAt", pos: { x: 1, y: "2", z: 3 }, block: "stone" }, /done_when\.pos\.y must be a number/);
  fails({ type: "all", of: [] }, /done_when\.of must be a non-empty list/);
  fails({ type: "all", of: [{ type: "near", pos: { x: 0, y: 0, z: 0 } }] }, /done_when\.of\[0\]\.range must be a number/);
  let deep: unknown = { type: "dimension", name: "overworld" };
  for (let i = 0; i < 7; i++) deep = { type: "all", of: [deep] };
  fails(deep, /nested too deeply/);
});

test("parseSteps reads titles, statuses and optional conditions", () => {
  assert.deepEqual(parseSteps({ steps: [{ title: " Get logs ", status: "pending", done_when: null }, { title: "Pickaxe", status: "done", done_when: { type: "inventory", item: "wooden_pickaxe", min: 1 } }] }), [
    { title: "Get logs", status: "pending" },
    { title: "Pickaxe", status: "done", doneWhen: { type: "inventory", item: "wooden_pickaxe", min: 1 } }
  ]);
  assert.throws(() => parseSteps({ steps: [] }), /non-empty list/);
  assert.throws(() => parseSteps({}), /non-empty list/);
  assert.throws(() => parseSteps({ steps: Array.from({ length: 21 }, () => ({ title: "x", status: "pending" })) }), /at most 20 steps/);
  assert.throws(() => parseSteps({ steps: [{ title: "x", status: "doing" }] }), /steps\[0\]\.status must be one of/);
});

test("a step is done when its condition holds, whatever status the model gave it", () => {
  const plan = new Plan();
  const text = plan.update(
    parseSteps({
      steps: [
        { title: "Get logs", status: "pending", done_when: { type: "inventory", item: "*_log", min: 2 } },
        { title: "Craft table", status: "done", done_when: { type: "inventory", item: "crafting_table", min: 1 } },
        { title: "Scout", status: "in_progress", done_when: null }
      ]
    }),
    world({ birch_log: 2 })
  );
  assert.match(text, /^Plan stored, 3 steps:/);
  assert.match(text, /1\. \[done\] Get logs \(check holds: inventory \*_log 2\/2\)/);
  assert.match(text, /2\. \[NOT DONE\] Craft table: you marked it done, but its check fails: inventory crafting_table 0\/1/);
  assert.match(text, /3\. \[in progress\] Scout \(no check\)/);
  assert.match(text, /Next: step 2 "Craft table" \(check: inventory crafting_table 0\/1\)/);
  assert.deepEqual(plan.current.map((s) => s.status), ["done", "in_progress", "in_progress"]);
});

test("check() latches: a condition that held once keeps its step done", () => {
  const plan = new Plan();
  plan.update(parseSteps({ steps: [{ title: "Get 3 logs", status: "in_progress", done_when: { type: "inventory", item: "*_log", min: 3 } }] }), world());
  assert.deepEqual(plan.check(world({ oak_log: 1 })), []);
  assert.deepEqual(plan.check(world({ oak_log: 3 })), [1]);
  assert.deepEqual(plan.check(world({ oak_planks: 12 })), [], "already done, not reported twice");
  assert.equal(plan.current[0].status, "done");
  assert.match(plan.progress([1]), /step 1 "Get 3 logs" is now done \(inventory \*_log 3\/3\); every step is done/);

  // Restating the same step later keeps it done although the logs are planks by now.
  const text = plan.update(parseSteps({ steps: [{ title: "get 3 logs", status: "done", done_when: { type: "inventory", item: "*_log", min: 3 } }] }), world({ oak_planks: 12 }));
  assert.match(text, /\[done\] get 3 logs \(check held earlier: inventory \*_log 0\/3\)/);
  // A different condition is a different step and has to hold again.
  const changed = plan.update(parseSteps({ steps: [{ title: "Get 3 logs", status: "done", done_when: { type: "inventory", item: "*_log", min: 4 } }] }), world({ oak_planks: 12 }));
  assert.match(changed, /NOT DONE/);
});

test("blockAt and near conditions are evaluated against the world", () => {
  const plan = new Plan();
  plan.update(
    parseSteps({
      steps: [
        { title: "Place", status: "in_progress", done_when: { type: "blockAt", pos: { x: 3, y: 64, z: 0 }, block: "cobblestone" } },
        { title: "Be there", status: "pending", done_when: { type: "near", pos: { x: 0, y: 64, z: 0 }, range: 2 } }
      ]
    }),
    world()
  );
  assert.equal(plan.current[0].status, "in_progress");
  assert.equal(plan.current[1].status, "done");
  assert.deepEqual(plan.check(world({}, { "3,64,0": "cobblestone" })), [1]);
});

test("progress without a plan asks for one", () => {
  assert.equal(new Plan().progress([]), "Plan: none yet. Call update_plan.");
});

test("a step keeps what code recorded when the model rewords it but keeps its condition", () => {
  const plan = new Plan();
  const stone = { type: "inventory", item: "stone_pickaxe", min: 1 };
  plan.update(
    parseSteps({
      steps: [
        { title: "Craft the stone pickaxe and crafting table", status: "in_progress", done_when: stone },
        { title: "Scout", status: "pending", done_when: null }
      ]
    }),
    world()
  );
  plan.recordTry(0, { status: "error", error: { code: "missing_ingredients", message: "no sticks" } });
  plan.recordTry(1, { status: "ok" });
  assert.equal(plan.check(world({ stone_pickaxe: 1 })).length, 1);
  // The model's later update: step 1 reworded (same condition), step 2 reworded with no condition.
  plan.update(
    parseSteps({
      steps: [
        { title: "Craft the stone pickaxe and have a crafting table available", status: "done", done_when: stone },
        { title: "Look around", status: "pending", done_when: null }
      ]
    }),
    world()
  );
  const [renamed, unconditioned] = plan.current;
  assert.equal(renamed.tries?.programs, 1, "the tries stay with the reworded step");
  assert.equal(renamed.verified, true, "and so does its check that held");
  assert.ok(renamed.verifiedAt);
  assert.equal(unconditioned.tries, undefined, "a step with no condition cannot be told by it");
});

test("matching steps: title and condition first, then the title, then the condition; each earlier step once", async () => {
  const { matchSteps } = await import("./plan");
  const logs = { type: "inventory", item: "*_log", min: 3 } as const;
  const sticks = { type: "inventory", item: "stick", min: 4 } as const;
  const old = [
    { title: "Logs", status: "done", doneWhen: logs, verified: true },
    { title: "Sticks", status: "pending", doneWhen: sticks, verified: false },
    { title: "More logs", status: "pending", doneWhen: logs, verified: false }
  ] as const;
  const result = matchSteps(old as never, [
    { title: "Get the logs", status: "done", doneWhen: logs },
    { title: "Sticks", status: "pending", doneWhen: { type: "inventory", item: "stick", min: 8 } },
    { title: "Logs", status: "done", doneWhen: logs },
    { title: "Even more logs", status: "pending", doneWhen: logs }
  ]);
  assert.deepEqual(
    result.map((r) => (r ? [r.step.title, r.how] : null)),
    [["More logs", "condition"], ["Sticks", "title"], ["Logs", "same"], null]
  );
});
