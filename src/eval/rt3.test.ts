// rt3 (docs/phases/rt3.md), the owner's word of 2026-12-13: an eval run asks the task router as npm run agent does, the
// rules of the goal's words only as the net (a failed call) or by hand (BRAIN_ROUTER=rules: a run of before). Until this
// round an eval was on the rules unless BRAIN_ROUTER=model was set, so what was measured was the word lists.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FakeLlmClient, callTool } from "../brain/llm/fakeClient";
import { EVAL_ROUTER_DEFAULT, routerOf } from "./agents/brainAgent";

test("an eval run asks the model's router unless BRAIN_ROUTER=rules; its router marks plan steps too", async () => {
  assert.equal(EVAL_ROUTER_DEFAULT, "model");
  const llm = new FakeLlmClient([callTool("route_task", { reason: "the whole game", groups: [], agents: null, dragon_run: true, end_stay: null })]);
  const { router } = routerOf({}, llm, "Bot", {});
  assert.ok(router, "nothing set: the model");
  assert.equal(typeof router.step, "function", "rt2: the packs of a plan step");
  const route = await router.route({ id: "t", goal: "Mata al dragón del End." });
  assert.deepEqual([route.by, route.endRun], ["model", true]);
  assert.ok(routerOf({}, llm, "Bot", { BRAIN_ROUTER: "model" }).router);
  // mode13: the rules are a routing of their own now, since a task mode is given by a route alone.
  const asked = llm.requests.length;
  const rules = routerOf({}, llm, "Bot", { BRAIN_ROUTER: "rules" }).router;
  assert.equal(rules.step, undefined, "no call for a plan step either");
  assert.equal((await rules.route({ id: "t", goal: "Kill the ender dragon." })).by, "rules", "by hand: the goal's words, as before rt3");
  assert.equal(llm.requests.length, asked, "and no model asked");
  assert.throws(() => routerOf({}, llm, "Bot", { BRAIN_ROUTER: "off" }), /BRAIN_ROUTER must be model or rules/);
});
