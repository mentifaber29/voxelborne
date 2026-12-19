// Round bmod1 (the owner, 2026-12-15): the build services' models are chosen on the dashboard, not only in
// pipeline/.env: the Launch form's four fields for the services a launch that builds starts, and the Services cards.
import assert from "node:assert/strict";
import { test } from "node:test";
import { RUN_OPTIONS, RunRequestError, buildServiceVariables, checkRun, knownProviders, makeRun, serviceModelsOf, type RunContext } from "./runDescription";

const CTX: RunContext = {
  providers: knownProviders({ OPENAI_API_KEY: "sk-openai-0123456789" }, {}),
  maxPlayers: 8,
  baseUrlSet: false,
  providersFile: "/nonexistent/llm-providers.json"
};
const KEYS = ["designModel", "designProvider", "layoutModel", "layoutProvider"] as const;

test("bmod1: four fields of the run itself for an agent, shown while Build tools is not off, empty by default", () => {
  for (const key of KEYS) {
    const spec = RUN_OPTIONS.find((o) => o.key === key);
    assert.ok(spec, key);
    assert.equal(spec.runOnly, true, `${key}: the agent gets no variable of it`);
    assert.equal(spec.variable, undefined, key);
    assert.deepEqual(spec.kinds, ["agent"], key);
    assert.deepEqual(spec.when, { key: "build", not: "off" }, key);
    assert.equal(spec.default, "", key);
  }
  const keys = RUN_OPTIONS.map((o) => o.key);
  assert.equal(keys.indexOf("designModel"), keys.indexOf("buildSetState") + 1, "beside the other build fields");
  const d = checkRun({ server: 1, bots: ["Alex"], build: "on" }, CTX);
  assert.deepEqual(KEYS.map((k) => d[k]), ["", "", "", ""]);
  assert.deepEqual(serviceModelsOf(d), { design: { provider: "", model: "" }, layout: { provider: "", model: "" } });
});

test("bmod1: a launch's models are checked and given to the services, never to the agent", () => {
  const raw = { server: 1, bots: ["Alex"], build: "on", designModel: "claude-sonnet-5", designProvider: "anthropic", layoutModel: "gpt-6.2-sol", layoutProvider: "" };
  const d = checkRun(raw, CTX);
  assert.deepEqual(serviceModelsOf(d), { design: { provider: "anthropic", model: "claude-sonnet-5" }, layout: { provider: "", model: "gpt-6.2-sol" } });
  const made = makeRun(d, 8);
  for (const e of made.env) assert.doesNotMatch(`${e.name}=${e.value}`, /claude-sonnet-5|gpt-6\.2-sol|PIPELINE_DRAFT|PIPELINE_PLANNER_LLM/, e.name);
  assert.deepEqual(buildServiceVariables(d).map((e) => e.name), ["PIPELINE_V1_URL", "PIPELINE_PLANNER_URL", "AGENT_WORLD_API_PORT"], "the addresses as ctl6 has them");
  const step = made.before.find((line) => /build services/.test(line)) ?? "";
  assert.match(step, /Design model: anthropic claude-sonnet-5; layout model: gpt-6\.2-sol \(a service that answers already keeps its own\)/);
  assert.match(makeRun(checkRun({ server: 1, bots: ["Alex"], build: "auto" }, CTX), 8).before.find((line) => /build services/.test(line)) ?? "", /Their models: pipeline\/\.env's\./);
  assert.throws(() => checkRun({ ...raw, designModel: "a b" }, CTX), RunRequestError);
  assert.throws(() => checkRun({ ...raw, layoutProvider: "gemini" }, CTX), RunRequestError);
});
