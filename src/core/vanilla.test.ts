import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { SCENARIOS } from "../eval/scenarios";
import { BuildTools, buildAidsFor, buildTaskTools, type BuildBody } from "../build/agentTools";
import { PackageTools, plannerTaskTools } from "../build/packageTools";
import { blockDataFor } from "../build/blockData";
import { StructureLibrary } from "../build/library";
import { buildScopeOf } from "../eval/agents/agent";
import { joinBesideParent } from "../eval/agents/hiveSession";
import { buildAssistAllowed, ignoredAids, requireBuildAssist, vanillaMode } from "./vanilla";

const data = blockDataFor();
const library = StructureLibrary.standard(data, path.join(os.tmpdir(), "no-structures-here"));
const bot = { username: "Bot", entity: { position: { x: 0.5, y: 64, z: 0.5, floored: () => ({ x: 0, y: 64, z: 0 }) }, yaw: 0 }, blockAt: () => null, inventory: { items: () => [] }, game: { dimension: "overworld" } } as unknown as Bot;
const body: BuildBody = { bot, context: () => { throw new Error("no body in a unit test"); }, settled: async () => undefined, busy: false };
/** Every aid asked for by its own setting, with an RCON password: what a strict run must ignore. */
const ASKING = { BUILD_PLACE: "remote", BUILD_SUPPLY: "given", BUILD_SET_STATE: "on", BRAIN_JOIN: "parent", RCON_PASSWORD: "test" };
const commands = async (): Promise<string> => "Changed the block";
const NONE = { remote: false, setState: false, commands: false, given: false };
const ALL = { remote: true, setState: true, commands: true, given: true };
const HOUSE = "Build a small oak house by the lake.";

test("MC_VANILLA: strict by default, build-assist on its word, nothing else", () => {
  assert.equal(vanillaMode({}), "strict");
  assert.equal(vanillaMode({ MC_VANILLA: " " }), "strict");
  assert.equal(vanillaMode({ MC_VANILLA: "Strict" }), "strict");
  assert.equal(vanillaMode({ MC_VANILLA: "build-assist" }), "build-assist");
  assert.throws(() => vanillaMode({ MC_VANILLA: "creative" }), /MC_VANILLA is strict or build-assist/);
  assert.throws(() => vanillaMode({ MC_VANILLA: "off" }), /strict or build-assist/);
});

test("the aids are allowed only with build-assist, and in an eval only in a building scenario", () => {
  for (const scope of [{ kind: "cli" as const }, { kind: "eval" as const, buildingScenario: true }, { kind: "eval" as const, buildingScenario: false }]) assert.equal(buildAssistAllowed(scope, {}), false, "strict: none");
  assert.equal(buildAssistAllowed({ kind: "cli" }, { MC_VANILLA: "build-assist" }), true);
  assert.equal(buildAssistAllowed({ kind: "eval", buildingScenario: true }, { MC_VANILLA: "build-assist" }), true);
  assert.equal(buildAssistAllowed({ kind: "eval", buildingScenario: false }, { MC_VANILLA: "build-assist" }), false, "a survival run is vanilla whatever the switch says");
  assert.deepEqual(ignoredAids(ASKING), ["BUILD_PLACE=remote", "BUILD_SUPPLY=given", "BRAIN_JOIN=parent", "BUILD_SET_STATE=on"]);
  assert.deepEqual(ignoredAids({}), []);
  assert.deepEqual(ignoredAids({ BUILD_SET_STATE: "on" }), [], "no state setter without RCON");
  assert.throws(() => requireBuildAssist("The planner's admin mode", {}), /needs MC_VANILLA=build-assist \(now MC_VANILLA=unset, strict\)/);
  assert.doesNotThrow(() => requireBuildAssist("The planner's admin mode", { MC_VANILLA: "build-assist" }));
});

test("strict: a build has no aid whatever BUILD_* ask, and says once what it ignored", () => {
  const events: Array<Record<string, unknown>> = [];
  assert.deepEqual(buildAidsFor(bot, ASKING, { scope: { kind: "cli" }, commands }, (e) => events.push(e)), {});
  assert.equal(events.length, 1);
  assert.equal(events[0].type, "build_vanilla");
  assert.match(String(events[0].why), /MC_VANILLA=strict/);
  const tools = buildTaskTools(body, { data, library, setting: "auto", env: ASKING, scope: { kind: "cli" }, commands })({ goal: HOUSE });
  assert.ok(tools instanceof BuildTools);
  assert.deepEqual(tools.aids, NONE);
  const pkg = plannerTaskTools(body, { data, library, setting: "auto", env: { ...ASKING, PIPELINE_PLANNER_URL: "http://127.0.0.1:8768" }, scope: { kind: "cli" }, commands })({ goal: "Plan a small settlement with the build planner and build it yourself." });
  assert.ok(pkg instanceof PackageTools);
  assert.deepEqual(pkg.aids, NONE);
});

test("build-assist: the aids in a building task of npm run agent and of a building scenario, none in a survival scenario", () => {
  const env = { ...ASKING, MC_VANILLA: "build-assist" };
  const cli = buildTaskTools(body, { data, library, setting: "auto", env, scope: { kind: "cli" }, commands })({ goal: HOUSE }) as BuildTools;
  assert.deepEqual(cli.aids, ALL);
  const building = buildTaskTools(body, { data, library, setting: "auto", env, ...buildScopeOf({ buildingScenario: true, commands }) })({ goal: HOUSE }) as BuildTools;
  assert.deepEqual(building.aids, ALL, "a bw* run, over the harness's channel");
  const survival = buildTaskTools(body, { data, library, setting: "on", env, ...buildScopeOf({ buildingScenario: false, commands }) })({ goal: HOUSE }) as BuildTools;
  assert.deepEqual(survival.aids, NONE, "z1, r1 and the rest: vanilla whatever the switch says");
  const noScope = buildTaskTools(body, { data, library, setting: "auto", env })({ goal: HOUSE }) as BuildTools;
  assert.deepEqual(noScope.aids, NONE, "a caller that names no scope gets none");
  const pkg = plannerTaskTools(body, { data, library, setting: "auto", env: { ...env, PIPELINE_PLANNER_URL: "http://127.0.0.1:8768" }, scope: { kind: "cli" }, commands })({ goal: "Plan a small settlement with the build planner and build it yourself." }) as PackageTools;
  assert.deepEqual(pkg.aids, ALL);
  // Each aid on its own setting.
  assert.deepEqual((buildTaskTools(body, { data, library, setting: "auto", env: { MC_VANILLA: "build-assist", RCON_PASSWORD: "x" }, scope: { kind: "cli" }, commands })({ goal: HOUSE }) as BuildTools).aids, { remote: false, setState: true, commands: true, given: false }, "BUILD_SET_STATE on by default, vanilla placing, chests");
  assert.deepEqual((buildTaskTools(body, { data, library, setting: "auto", env: { MC_VANILLA: "build-assist", BUILD_SET_STATE: "off" }, scope: { kind: "cli" }, commands })({ goal: HOUSE }) as BuildTools).aids, { remote: false, setState: false, commands: true, given: false });
});

test("build-assist with BRAIN_BUILD=on: a task about no building gets a set without the aids; a running build keeps its set", () => {
  const env = { ...ASKING, MC_VANILLA: "build-assist" };
  const per = buildTaskTools(body, { data, library, setting: "on", env, scope: { kind: "cli" }, commands });
  const house = per({ goal: HOUSE }) as BuildTools;
  const portal = per({ goal: "Build and light a Nether portal" }) as BuildTools;
  assert.notEqual(house, portal);
  assert.deepEqual(house.aids, ALL);
  assert.deepEqual(portal.aids, NONE);
  assert.equal(per({ goal: "Build a house." }), house, "one set for every building task");
  assert.equal(per({ goal: "Mine 10 iron ore." }), portal);
});

test("BRAIN_JOIN=parent is a teleport: only with build-assist in a building scenario; every scenario but the bw* ones is no building one", () => {
  const allowed = (env: NodeJS.ProcessEnv, building: boolean): boolean => joinBesideParent(env) && buildAssistAllowed(buildScopeOf({ buildingScenario: building }).scope, env);
  assert.equal(allowed({ BRAIN_JOIN: "parent" }, true), false);
  assert.equal(allowed({ BRAIN_JOIN: "parent", MC_VANILLA: "build-assist" }, false), false);
  assert.equal(allowed({ BRAIN_JOIN: "parent", MC_VANILLA: "build-assist" }, true), true);
  for (const s of SCENARIOS) assert.equal(s.building === true, s.id.startsWith("bw"), s.id);
  for (const id of ["z1-dragon-from-nothing", "r1-six-rods-and-back", "n0-enter-nether", "f1-arena-cage", "g1-dragon"]) {
    const s = SCENARIOS.find((x) => x.id === id);
    if (s) assert.notEqual(s.building, true, id);
  }
});
