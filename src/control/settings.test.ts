// The dashboard's settings file: what it holds, what it refuses, and how it meets the environment
// that set the same things before w7.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { resolvePerception } from "../body/perception";
import { AGENT_SPAWN_DEFAULTS, SPAWN_DEFAULTS, loadSpawnSettings } from "../brain/spawn/settings";
import { AGENT_BOUNDS, DEFAULT_PRICES, SettingsError, applySettingsToEnv, defaultSettings, parseSettings, readSettings, saveSettings, settingsFile } from "./settings";

const tempRoot = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "mc-control-settings-"));

test("the defaults are the agent's own, and a file may hold only what it changes", () => {
  const d = defaultSettings();
  assert.deepEqual(
    { on: d.agents.multiagent, maxAgents: d.agents.maxAgents, maxDepth: d.agents.maxDepth, maxSpawnsPerTask: d.agents.maxSpawnsPerTask },
    { on: true, maxAgents: 5, maxDepth: AGENT_SPAWN_DEFAULTS.maxDepth, maxSpawnsPerTask: AGENT_SPAWN_DEFAULTS.maxSpawnsPerTask },
    "npm run agent's: sub-agents on, five agents at once"
  );
  // What an eval run's dashboard shows as its defaults: off, as it runs.
  const plain = defaultSettings(SPAWN_DEFAULTS).agents;
  assert.deepEqual([plain.multiagent, plain.maxAgents], [false, 4]);
  assert.deepEqual(applySettingsToEnv({}, null, {}, defaultSettings(SPAWN_DEFAULTS)).filter((e) => e.key === "multiagent" || e.key === "maxAgents").map((e) => [e.value, e.from]), [["off", "default"], ["4", "default"]]);
  assert.deepEqual(applySettingsToEnv({}, null).filter((e) => e.key === "multiagent" || e.key === "maxAgents").map((e) => [e.value, e.from]), [["on", "default"], ["5", "default"]]);
  assert.equal(d.agents.perception, "open");
  assert.deepEqual(d.budget, { maxTokens: null, maxDollars: null });
  assert.ok(d.prices["gpt-6-luna"] && d.prices["gpt-6.1-sol"]);
  const partial = parseSettings({ agents: { maxAgents: 6, perception: "VANILLA:images=on" } });
  assert.equal(partial.agents.maxAgents, 6);
  assert.equal(partial.agents.maxDepth, SPAWN_DEFAULTS.maxDepth);
  assert.equal(partial.agents.perception, "vanilla:images=on", "the profile is written the way the agent reads it");
  assert.deepEqual(partial.prices, d.prices);
  assert.equal(partial.buildPresets.length, d.buildPresets.length);
});

test("what is not a setting is refused with the field it is about", () => {
  const refused = (raw: unknown, field: RegExp): void => assert.throws(() => parseSettings(raw), (e: unknown) => e instanceof SettingsError && field.test(e.message), JSON.stringify(raw));
  refused({ agents: { maxAgents: 17 } }, /agents\.maxAgents must be a whole number from 2 to 16/);
  refused({ agents: { maxDepth: 0 } }, /agents\.maxDepth/);
  refused({ agents: { maxSpawnsPerTask: 2.5 } }, /agents\.maxSpawnsPerTask/);
  refused({ agents: { multiagent: "on" } }, /agents\.multiagent must be true or false/);
  refused({ agents: { perception: "x-ray" } }, /agents\.perception/);
  refused({ agents: { perception: "open:hearing=off" } }, /agents\.perception/);
  refused({ budget: { maxTokens: -5 } }, /budget\.maxTokens/);
  refused({ budget: { maxTokens: 1.5 } }, /budget\.maxTokens/);
  refused({ budget: { maxDollars: 0 } }, /budget\.maxDollars/);
  refused({ prices: { "openai:gpt-6-luna": { input: 1, cachedInput: 0.1, output: 2 } } }, /no provider prefix/);
  refused({ prices: { "gpt-x": { input: 1, output: 2 } } }, /prices\.gpt-x\.cachedInput/);
  refused({ prices: { "claude-x": { input: 1, cachedInput: 0.1, cacheWrite: -1, output: 2 } } }, /prices\.claude-x\.cacheWrite/);
  // llm1: a cache write price is optional and kept when given.
  assert.deepEqual(parseSettings({ prices: { "claude-x": { input: 1, cachedInput: 0.1, cacheWrite: 1.25, output: 2 }, "gpt-x": { input: 1, cachedInput: 0.1, output: 2 } } }).prices, {
    "claude-x": { input: 1, cachedInput: 0.1, cacheWrite: 1.25, output: 2 },
    "gpt-x": { input: 1, cachedInput: 0.1, output: 2 }
  });
  // llm5: the prices of a long prompt are optional, checked as the others are, and kept when given.
  refused({ prices: { "claude-x": { input: 1, cachedInput: 0.1, output: 2, long: { input: 5, output: 10 } } } }, /prices\.claude-x\.long\.cachedInput/);
  refused({ prices: { "claude-x": { input: 1, cachedInput: 0.1, output: 2, long: 5 } } }, /prices\.claude-x\.long must be/);
  assert.deepEqual(parseSettings({ prices: { "claude-x": { input: 1, cachedInput: 0.1, output: 2, long: { input: 5, cachedInput: 0.5, cacheWrite: 6.25, output: 10 } } } }).prices["claude-x"], {
    input: 1,
    cachedInput: 0.1,
    output: 2,
    long: { input: 5, cachedInput: 0.5, cacheWrite: 6.25, output: 10 }
  });
  // A file written before the round has none for Claude Haiku 5.5: the list's is taken, whatever its other prices say;
  // one that has its own keeps it, and a model the list has no such prices for gets none.
  const before = parseSettings({ prices: { "claude-haiku-5-5": { input: 0.1, cachedInput: 0.01, cacheWrite: 0.125, output: 0.5 }, "claude-sonnet-5-5": { input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 10 } } }).prices;
  assert.deepEqual(before["claude-haiku-5-5"].long, DEFAULT_PRICES["claude-haiku-5-5"].long);
  assert.equal(before["claude-sonnet-5-5"].long, undefined);
  const flat = { input: 0.1, cachedInput: 0.01, cacheWrite: 0.125, output: 0.5 };
  assert.deepEqual(parseSettings({ prices: { "claude-haiku-5-5": { ...flat, long: flat } } }).prices["claude-haiku-5-5"].long, flat, "one price for every call, said so");
  const once = parseSettings({ prices: { "claude-haiku-5-5": flat } });
  assert.deepEqual(parseSettings(JSON.parse(JSON.stringify(once))).prices, once.prices, "written and read again: the same");
  refused({ buildPresets: [{ name: "a", prompt: "p", size: { x: 5, y: 5, z: 5 } }, { name: "A", prompt: "q", size: { x: 5, y: 5, z: 5 } }] }, /"A" is there twice/);
  refused({ buildPresets: [{ name: "big", prompt: "p", size: { x: 5, y: 500, z: 5 } }] }, /size\.y/);
  refused({ version: 2 }, /version must be 1/);
  refused([], /a JSON object/);
  // An empty limit is no limit.
  assert.deepEqual(parseSettings({ budget: { maxTokens: "", maxDollars: 2.5 } }).budget, { maxTokens: null, maxDollars: 2.5 });
});

test("the bounds are those of the sub-agent settings the agent reads", () => {
  for (const [key, variable] of [["maxAgents", "BRAIN_MAX_AGENTS"], ["maxDepth", "BRAIN_MAX_DEPTH"], ["maxSpawnsPerTask", "BRAIN_MAX_SPAWNS_PER_TASK"]] as const) {
    const { min, max } = AGENT_BOUNDS[key];
    assert.equal(loadSpawnSettings({ [variable]: String(min) })[key], min);
    assert.equal(loadSpawnSettings({ [variable]: String(max) })[key], max);
    assert.throws(() => loadSpawnSettings({ [variable]: String(min - 1) }), new RegExp(variable));
    assert.throws(() => loadSpawnSettings({ [variable]: String(max + 1) }), new RegExp(variable));
  }
});

test("saved settings are read back; a broken file is refused with its name", () => {
  const root = tempRoot();
  assert.equal(readSettings(root).exists, false);
  const saved = saveSettings(root, { ...defaultSettings(), agents: { ...defaultSettings().agents, multiagent: true, maxAgents: 3 }, budget: { maxTokens: 2_000_000, maxDollars: null } });
  const back = readSettings(root);
  assert.equal(back.exists, true);
  assert.deepEqual(back.settings, saved);
  assert.throws(() => saveSettings(root, { agents: { maxAgents: 99 } }), SettingsError);
  assert.deepEqual(readSettings(root).settings, saved, "a refused save leaves the file as it was");
  fs.writeFileSync(settingsFile(root), "{ not json");
  assert.throws(() => readSettings(root), (e: unknown) => e instanceof SettingsError && e.message.includes(settingsFile(root)));
});

test("the file fills what the environment leaves unset; a variable or a flag still wins", () => {
  const file = parseSettings({ agents: { multiagent: true, maxAgents: 3, maxDepth: 1, maxSpawnsPerTask: 2, perception: "vanilla" } });

  // Without a file nothing changes: the agent starts as before w7.
  const none: NodeJS.ProcessEnv = {};
  const plain = applySettingsToEnv(none, null);
  assert.deepEqual(none, {});
  assert.ok(plain.every((s) => s.from === "default"));

  const env: NodeJS.ProcessEnv = { BRAIN_MAX_DEPTH: "2", BRAIN_MAX_SPAWNS_PER_TASK: "  " };
  const effective = applySettingsToEnv(env, file, { maxAgents: "5" });
  const by = Object.fromEntries(effective.map((s) => [s.key, s]));
  assert.equal(by.multiagent.from, "file");
  assert.equal(env.BRAIN_MULTIAGENT, "on");
  assert.equal(by.maxAgents.from, "flag");
  assert.equal(by.maxAgents.value, "5");
  assert.equal(by.maxDepth.from, "env", "a variable in .env or the shell keeps its meaning");
  assert.equal(env.BRAIN_MAX_DEPTH, "2");
  assert.equal(by.maxSpawnsPerTask.from, "file", "a blank variable is no setting");
  assert.equal(by.perception.from, "file");
  // What reads the settings as before now reads the file's values.
  assert.deepEqual(loadSpawnSettings(env, { maxAgents: "5" }), { on: true, maxAgents: 5, maxDepth: 2, maxSpawnsPerTask: 2 });
  assert.equal(resolvePerception({ env, fallback: "open" }).perception.mode, "vanilla");
  // The --multiagent flag counts only when given (parseArgs gives false otherwise).
  const off = parseSettings({ agents: { multiagent: false } });
  const env2: NodeJS.ProcessEnv = {};
  assert.equal(applySettingsToEnv(env2, off, { multiagent: false })[0].from, "file");
  assert.equal(loadSpawnSettings(env2, { multiagent: false }).on, false);
  assert.equal(applySettingsToEnv({}, off, { multiagent: true })[0].from, "flag");
});

test("the building setting: vanilla by default, remote with a radius from 8 to 64, as BUILD_PLACE and BUILD_PLACE_RADIUS", async () => {
  const { parseSettings, defaultSettings, applySettingsToEnv } = await import("./settings");
  assert.equal(defaultSettings().agents.buildPlace, "vanilla");
  assert.equal(defaultSettings().agents.buildPlaceRadius, 40);
  const s = parseSettings({ agents: { buildPlace: "remote", buildPlaceRadius: 32 } });
  assert.equal(s.agents.buildPlace, "remote");
  assert.throws(() => parseSettings({ agents: { buildPlace: "creative" } }), /agents\.buildPlace/);
  assert.throws(() => parseSettings({ agents: { buildPlaceRadius: 5 } }), /agents\.buildPlaceRadius/);
  const env: NodeJS.ProcessEnv = {};
  applySettingsToEnv(env, s);
  assert.equal(env.BUILD_PLACE, "remote");
  assert.equal(env.BUILD_PLACE_RADIUS, "32");
});

test("w6: building materials (chests, or given for tests) and where sub-agents join (spawn or parent), as BUILD_SUPPLY and BRAIN_JOIN", async () => {
  const { parseSettings, defaultSettings, applySettingsToEnv } = await import("./settings");
  assert.equal(defaultSettings().agents.buildSupply, "chests");
  assert.equal(defaultSettings().agents.join, "spawn");
  const s = parseSettings({ agents: { buildSupply: "given", join: "parent" } });
  assert.throws(() => parseSettings({ agents: { buildSupply: "creative" } }), /agents\.buildSupply/);
  assert.throws(() => parseSettings({ agents: { join: "near" } }), /agents\.join/);
  const env: NodeJS.ProcessEnv = {};
  applySettingsToEnv(env, s);
  assert.equal(env.BUILD_SUPPLY, "given");
  assert.equal(env.BRAIN_JOIN, "parent");
});
