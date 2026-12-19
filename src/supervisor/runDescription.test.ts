// The description of a run (stage 4): exactly the arguments and variables for a set of filled-in forms,
// every option sent whatever .env or the dashboard's settings file say (ctl2's review, point 1), the
// command shown for them and what PowerShell makes of it, every refusal of a value, and the description
// held the same as the agent's own flags and checks (src/brain/cli.ts and the modules that read each
// variable).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs, type ParseArgsConfig } from "node:util";
import { test } from "node:test";
import { parsePerception, resolvePerception } from "../body/perception";
import { loadBrainConfig, parseListenMode } from "../brain/config";
import { REASONING_EFFORTS } from "../brain/llm/openaiClient";
import { DEFAULT_BOT_NAME, loadSpawnSettings } from "../brain/spawn/settings";
import { chatLineSetting } from "../brain/talk/chatLine";
import { buildToolsSetting } from "../build/agentTools";
import { placeSetting } from "../build/remoteHands";
import { setStateSetting } from "../build/stateSetter";
import { supplySetting } from "../build/supply";
import { AGENT_BOUNDS, applySettingsToEnv, defaultSettings } from "../control/settings";
import { vanillaMode } from "../core/vanilla";
import { joinBesideParent } from "../eval/agents/hiveSession";
import { COMPOSE_FILE } from "../server/dockerPool";
import { DEFAULT_OUT_PORTS, DEFAULT_WORLD_API_PORT, worldApiPortOf } from "../container/box";
import { PORTS } from "./programs";
import { AGENT_ENTRY, BUILD_SERVICES_WARNING, BUILD_SERVICE_URLS, PERCEPTIONS, RUN_OPTIONS, RunRequestError, WORLD_API_VARIABLE, buildServiceVariables, checkRun, envDefaults, goalProblem, knownProviders, makeRun, maxPlayersOf, needsBuildServices, ofKind, type RunContext } from "./runDescription";
import type { RunDescription } from "./types";

const providersFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mc-run-providers-")), "llm-providers.json");
fs.writeFileSync(providersFile, JSON.stringify({ providers: { vllm: { format: "chat", baseUrl: "http://127.0.0.1:8000/v1", model: "qwen3-32b" }, deep: { format: "anthropic", baseUrl: "https://api.example.invalid/anthropic", keyVariable: "DEEP_API_KEY", model: "deep-chat" } } }));

const ENV = { OPENAI_API_KEY: "sk-openai-0123456789", ANTHROPIC_API_KEY: "sk-ant-0123456789" };
const CTX: RunContext = {
  providers: knownProviders(ENV, { vllm: { format: "chat", model: "qwen3-32b" }, deep: { format: "anthropic", keyVariable: "DEEP_API_KEY", model: "deep-chat" } }),
  maxPlayers: 8,
  baseUrlSet: false,
  providersFile
};

const made = (raw: Record<string, unknown>) => makeRun(checkRun(raw, CTX), 8);
const named = (env: Array<{ name: string; value: string }>): string[] => env.map((e) => `${e.name}=${e.value}`);
/** Characters given by their code points: no tool on the way turns an escape into the character itself. */
const ch = (...codes: number[]): string => String.fromCharCode(...codes);

/** Every variable with the agent's own defaults, after MC_SERVER and the provider. */
const DEFAULT_VARIABLES = (server: number, provider = "openai"): string[] => [
  `MC_SERVER=${server}`,
  `BRAIN_PROVIDER=${provider}`,
  "BRAIN_MODEL=",
  "BRAIN_REASONING_EFFORT=",
  "BRAIN_PLANNER_MODEL=",
  "BRAIN_PLANNER_REASONING_EFFORT=",
  "BRAIN_COMPACT_AT_TOKENS=100000",
  "BRAIN_MULTIAGENT=on",
  "BRAIN_MAX_AGENTS=5",
  "BRAIN_MAX_DEPTH=2",
  "BRAIN_MAX_SPAWNS_PER_TASK=4",
  "MC_PERCEPTION=open",
  "BRAIN_CHAT=on",
  "MC_VANILLA=strict",
  // sw1: an agent's building part is off until it is switched on in the form.
  "BRAIN_BUILD=off",
  "BUILD_PLACE=vanilla",
  "BUILD_PLACE_RADIUS=40",
  "BUILD_SUPPLY=chests",
  "BUILD_SET_STATE=on",
  "BRAIN_JOIN=spawn",
  "BRAIN_IDLE_SHELTER=on",
  "BRAIN_OWNERS=",
  "BRAIN_LISTEN=auto",
  "BRAIN_TEAM="
];

/** cli.ts's own parseArgs options, read from its source: the flags a run may be given and their types. */
function cliOptions(): NonNullable<ParseArgsConfig["options"]> {
  const source = fs.readFileSync(path.join(__dirname, "..", "brain", "cli.ts"), "utf8");
  const block = /parseArgs\(\{\s*options:\s*\{([\s\S]*?)\n\s{4}\}\n\s{2}\}\);/.exec(source);
  assert.ok(block, "cli.ts's parseArgs options are found");
  const options: NonNullable<ParseArgsConfig["options"]> = {};
  for (const m of block[1].matchAll(/^\s*"?([a-z-]+)"?: \{ type: "(string|boolean)"([^}]*)\}/gm)) {
    options[m[1]] = { type: m[2] as "string" | "boolean", ...(/multiple: true/.test(m[3]) ? { multiple: true } : {}), ...(/short: "h"/.test(m[3]) ? { short: "h" } : {}) };
  }
  return options;
}

test("one agent with a goal: its arguments and every variable, the agent's defaults included", () => {
  const run = made({ server: 3, bots: ["Alex"], goal: "get a stone pickaxe" });
  assert.deepEqual(run.args, ["--bot=Alex", "--goal=get a stone pickaxe", "--out=runs"]);
  assert.deepEqual(named(run.env), DEFAULT_VARIABLES(3));
  assert.equal(run.team, false);
  // An agent's sub-agents are on unless set off (the owner, 2026-12-07): five agents at once.
  assert.equal(run.agentsLine, "1 bot plus up to 4 sub-agents at once; the server allows 8 players, its owner's among them.");
  assert.equal(made({ server: 3, bots: ["Alex"], goal: "get a stone pickaxe", multiagent: false }).agentsLine, "1 bot, no sub-agents (BRAIN_MULTIAGENT=off is sent); the server allows 8 players, its owner's among them.");
  assert.equal(run.noCommand, null);
  assert.ok(run.command?.startsWith("$env:MC_SERVER='3'; $env:BRAIN_PROVIDER='openai'; $env:BRAIN_MODEL=' '; "));
  assert.ok(run.command?.endsWith("; npm run agent -- '--bot=Alex' '--goal=get a stone pickaxe' '--out=runs'"));
  assert.ok(run.boxCommand?.startsWith("npm run box -- -e 'MC_SERVER=3' -e 'BRAIN_PROVIDER=openai' -e 'BRAIN_MODEL=' "));
});

test("a team of two with sub-agents: both bots, the switch and the three limits, and what they come to", () => {
  const run = made({ server: 5, bots: ["Alex", "Sam"], goal: "build a village", multiagent: true, maxAgents: 8, maxDepth: 2, maxSpawns: 6 });
  assert.deepEqual(run.args, ["--bot=Alex", "--bot=Sam", "--goal=build a village", "--out=runs"]);
  const vars = named(run.env);
  for (const v of ["MC_SERVER=5", "BRAIN_MULTIAGENT=on", "BRAIN_MAX_AGENTS=8", "BRAIN_MAX_DEPTH=2", "BRAIN_MAX_SPAWNS_PER_TASK=6"]) assert.ok(vars.includes(v), v);
  assert.equal(run.team, true);
  assert.equal(run.agentsLine, "2 bots plus up to 6 sub-agents at once; the server allows 8 players, its owner's among them.");
  assert.equal(made({ server: 5, bots: ["Alex", "Sam"], multiagent: true, maxAgents: 10 }).agentsLine, "2 bots plus up to 6 sub-agents at once (Agents at once is 10, but the server holds 8); the server allows 8 players, its owner's among them.");
});

const EVERY: Record<string, unknown> = {
  server: 4,
  bots: ["Alex", "Sam"],
  goal: "get wood",
  untilEmpty: true,
  resume: true,
  director: true,
  provider: "anthropic",
  model: "claude-sonnet-5-5",
  effort: "high",
  plannerModel: "claude-opus-5-5",
  plannerEffort: "max",
  compactAt: 80000,
  multiagent: true,
  maxAgents: 6,
  maxDepth: 3,
  maxSpawns: 5,
  perception: "vanilla",
  chat: "off",
  vanilla: "build-assist",
  build: "on",
  buildPlace: "remote",
  buildPlaceRadius: 32,
  buildSupply: "given",
  buildSetState: "off",
  designModel: "claude-sonnet-5",
  designProvider: "anthropic",
  layoutModel: "gpt-6.2-sol",
  layoutProvider: "openai",
  join: "parent",
  shelter: false,
  owners: ["Ada", "Bo"],
  listen: "owners",
  teammates: ["Kim"],
  out: "team-a",
  buildImage: false,
  // Stage 6: a run's recording, the supervisor's own step under the lock: no flag, no variable.
  record: true,
  recordAround: "-100,250",
  recordRadius: 2
};

test("every option set once: each flag and each variable, in the description's order", () => {
  // Stage 5: the agent kind's options (the eval's and the arena's are runDescriptionEval.test.ts's).
  assert.deepEqual(Object.keys(EVERY).sort(), RUN_OPTIONS.filter((o) => o.key !== "kind" && ofKind(o, "agent")).map((o) => o.key).sort(), "the form above sets every option");
  const run = made(EVERY);
  assert.deepEqual(run.args, ["--bot=Alex", "--bot=Sam", "--goal=get wood", "--until-empty", "--resume", "--director", "--out=runs/team-a"]);
  assert.deepEqual(named(run.env), [
    "MC_SERVER=4",
    "BRAIN_PROVIDER=anthropic",
    "BRAIN_MODEL=claude-sonnet-5-5",
    "BRAIN_REASONING_EFFORT=high",
    "BRAIN_PLANNER_MODEL=claude-opus-5-5",
    "BRAIN_PLANNER_REASONING_EFFORT=max",
    "BRAIN_COMPACT_AT_TOKENS=80000",
    "BRAIN_MULTIAGENT=on",
    "BRAIN_MAX_AGENTS=6",
    "BRAIN_MAX_DEPTH=3",
    "BRAIN_MAX_SPAWNS_PER_TASK=5",
    "MC_PERCEPTION=vanilla",
    "BRAIN_CHAT=off",
    "MC_VANILLA=build-assist",
    "BRAIN_BUILD=on",
    "BUILD_PLACE=remote",
    "BUILD_PLACE_RADIUS=32",
    "BUILD_SUPPLY=given",
    "BUILD_SET_STATE=off",
    "BRAIN_JOIN=parent",
    "BRAIN_IDLE_SHELTER=off",
    "BRAIN_OWNERS=Ada,Bo",
    "BRAIN_LISTEN=owners",
    "BRAIN_TEAM=Kim",
    // ctl6: Build tools are on, so the run is given the build services' addresses after the description's own.
    "PIPELINE_V1_URL=http://127.0.0.1:8766",
    "PIPELINE_PLANNER_URL=http://127.0.0.1:8768",
    "AGENT_WORLD_API_PORT=18770"
  ]);
  assert.match(run.boxCommand ?? "", /^npm run box -- --no-build -e 'MC_SERVER=4' /, "the image as it is: npm run box's --no-build");
});

/**
 * What the run's process takes in the box, as the agent reads it: the made variables are in its
 * environment before it starts (Docker's -e), .env fills only what is not there (dotenv never replaces
 * one), and the dashboard's settings file fills what the environment leaves unset (applySettingsToEnv).
 */
function whatRuns(d: RunDescription, dotenv: Record<string, string>, settings: ReturnType<typeof defaultSettings>) {
  const run = makeRun(d, 8);
  const env: NodeJS.ProcessEnv = {};
  for (const v of run.env) env[v.name] = v.value;
  for (const [k, v] of Object.entries(dotenv)) if (!Object.hasOwn(env, k)) env[k] = v;
  const { values } = parseArgs({ args: run.args, options: cliOptions(), strict: true });
  const flags = { multiagent: values.multiagent === true, maxAgents: values["max-agents"] as string | undefined, maxDepth: values["max-depth"] as string | undefined, maxSpawnsPerTask: values["max-spawns"] as string | undefined, perception: values.perception as string | undefined };
  applySettingsToEnv(env, settings, flags);
  const brain = loadBrainConfig({ ...env, ANTHROPIC_API_KEY: "x", OPENAI_API_KEY: "x" });
  return {
    spawn: loadSpawnSettings(env, flags),
    perception: resolvePerception({ flag: flags.perception ?? null, env, fallback: "open" }).perception,
    chat: chatLineSetting(env, "on") !== null,
    vanilla: vanillaMode(env),
    build: buildToolsSetting(env),
    place: placeSetting(env),
    supply: supplySetting(env),
    setState: setStateSetting(env),
    join: joinBesideParent(env),
    owners: [...new Set([...brain.owners, ...((values.owner as string[] | undefined) ?? [])])],
    teammates: brain.teammates,
    listen: values.listen !== undefined ? parseListenMode(values.listen as string, "--listen") : brain.listen,
    shelter: brain.idleShelter && values["no-shelter"] !== true,
    provider: brain.provider,
    model: brain.model,
    effort: brain.reasoningEffort ?? "",
    compact: brain.compactAtInputTokens
  };
}

test("review 1: what the review shows is what runs, whatever .env and the dashboard's settings file say", () => {
  const hostileEnv: Record<string, string> = {
    BRAIN_MULTIAGENT: "on",
    BRAIN_MAX_AGENTS: "10",
    BRAIN_MAX_DEPTH: "5",
    BRAIN_MAX_SPAWNS_PER_TASK: "20",
    BRAIN_IDLE_SHELTER: "off",
    MC_PERCEPTION: "vanilla:images=on",
    BRAIN_CHAT: "off",
    MC_VANILLA: "build-assist",
    BRAIN_BUILD: "on",
    BUILD_PLACE: "remote",
    BUILD_PLACE_RADIUS: "64",
    BUILD_SUPPLY: "given",
    BUILD_SET_STATE: "off",
    BRAIN_JOIN: "parent",
    BRAIN_OWNERS: "Mallory",
    BRAIN_LISTEN: "addressed",
    BRAIN_TEAM: "Eve",
    BRAIN_PROVIDER: "anthropic",
    BRAIN_MODEL: "claude-opus-5-5",
    BRAIN_REASONING_EFFORT: "max",
    BRAIN_COMPACT_AT_TOKENS: "0"
  };
  const hostileSettings = defaultSettings();
  Object.assign(hostileSettings.agents, { multiagent: true, maxAgents: 10, maxDepth: 5, maxSpawnsPerTask: 20, perception: "vanilla", buildPlace: "remote", buildPlaceRadius: 64, buildSupply: "given", join: "parent" });
  // A launch confirmed as "1 bot, no sub-agents", everything else at the form's defaults.
  const off = whatRuns(checkRun({ server: 1, bots: ["Alex"], multiagent: false }, CTX), hostileEnv, hostileSettings);
  assert.deepEqual(off.spawn, { on: false, maxAgents: 5, maxDepth: 2, maxSpawnsPerTask: 4 });
  assert.deepEqual(off.perception, { mode: "open" });
  assert.equal(off.chat, true);
  assert.equal(off.vanilla, "strict");
  assert.equal(off.build, "off", "sw1: the form's default for an agent, whatever .env says");
  assert.deepEqual(off.place, { mode: "vanilla", radius: 40 });
  assert.equal(off.setState, "on");
  assert.equal(off.join, false);
  assert.deepEqual(off.owners, []);
  assert.deepEqual(off.teammates, []);
  assert.equal(off.listen, "auto", "12c: the form's default, not .env's addressed");
  assert.equal(off.shelter, true);
  assert.equal(off.provider, "openai");
  assert.equal(off.model, "gpt-6-luna", "the provider's default, not .env's Claude model");
  assert.equal(off.effort, "");
  assert.equal(off.compact, 100000);
  // With sub-agents on, their limits are the form's, not the settings file's ten.
  const on = whatRuns(checkRun({ server: 1, bots: ["Alex"], multiagent: true, maxAgents: 3, maxDepth: 1, maxSpawns: 2, shelter: false, owners: ["Ada"] }, CTX), hostileEnv, hostileSettings);
  assert.deepEqual(on.spawn, { on: true, maxAgents: 3, maxDepth: 1, maxSpawnsPerTask: 2 });
  assert.equal(on.shelter, false);
  assert.deepEqual(on.owners, ["Ada"]);
  // And every option set, against the same .env and file: each one is the form's.
  const every = whatRuns(checkRun({ ...EVERY, shelter: true, perception: "open", chat: "on" }, CTX), { ...hostileEnv, BRAIN_IDLE_SHELTER: "off", MC_PERCEPTION: "vanilla", BRAIN_CHAT: "off" }, hostileSettings);
  assert.deepEqual(every.spawn, { on: true, maxAgents: 6, maxDepth: 3, maxSpawnsPerTask: 5 });
  assert.equal(every.shelter, true);
  assert.deepEqual(every.perception, { mode: "open" });
  assert.equal(every.chat, true);
  assert.equal(every.setState, "off");
  assert.deepEqual(every.owners, ["Ada", "Bo"]);
  assert.deepEqual(every.teammates, ["Kim"]);
  assert.equal(every.listen, "owners");
  assert.equal(every.provider, "anthropic");
  assert.equal(every.model, "claude-sonnet-5-5");
  assert.equal(every.effort, "high");
  assert.equal(every.compact, 80000);
});

test("review 1: the form starts from the checkout's .env where it sets an option; a value it does not take is said", () => {
  const { defaults, fromEnv, problems } = envDefaults({ MC_USERNAME: "AgentBot_1", BRAIN_PROVIDER: "Anthropic", BRAIN_MODEL: "claude-sonnet-5-5", BRAIN_MULTIAGENT: "on", BRAIN_MAX_AGENTS: "6", BRAIN_OWNERS: "Ada, Bo", MC_PERCEPTION: "open:radius=48", BRAIN_CHAT: "maybe", OPENAI_API_KEY: "sk-never-read" }, CTX);
  assert.deepEqual(defaults.bots, ["AgentBot_1"]);
  assert.equal(defaults.provider, "anthropic");
  assert.equal(defaults.model, "claude-sonnet-5-5");
  assert.equal(defaults.multiagent, true);
  assert.equal(defaults.maxAgents, 6);
  assert.deepEqual(defaults.owners, ["Ada", "Bo"]);
  assert.equal(defaults.perception, "open", "a profile the form does not offer: its default, and said");
  assert.equal(defaults.chat, "on");
  assert.deepEqual(fromEnv, ["MC_USERNAME", "BRAIN_PROVIDER", "BRAIN_MODEL", "BRAIN_MULTIAGENT", "BRAIN_MAX_AGENTS", "BRAIN_OWNERS"]);
  assert.deepEqual(problems, ['MC_PERCEPTION in .env is not a value the form takes; it starts from "open"', 'BRAIN_CHAT in .env is not a value the form takes; it starts from "on"']);
  assert.ok(!JSON.stringify({ defaults, problems }).includes("sk-never-read"));
});

// env1 took MC_USERNAME out of .env.example: with no name in .env the form starts with the name the agent
// joins as by itself (DEFAULT_BOT_NAME, src/brain/cli.ts), as it did while the example named it.
test("env1: with no MC_USERNAME in .env an agent's form starts with the agent's own name; an eval's names no bot", () => {
  const agent = envDefaults({}, CTX, "agent");
  assert.deepEqual(agent.defaults.bots, [DEFAULT_BOT_NAME]);
  assert.deepEqual(agent.fromEnv, []);
  assert.deepEqual(agent.problems, []);
  assert.deepEqual(envDefaults({ MC_USERNAME: "  " }, CTX, "agent").defaults.bots, [DEFAULT_BOT_NAME], "an empty line is no name");
  assert.deepEqual(envDefaults({ MC_USERNAME: "Alex" }, CTX, "agent").defaults.bots, ["Alex"], "a name in .env still wins");
  assert.deepEqual(envDefaults({}, CTX, "eval").defaults.bots, []);
  const spec = RUN_OPTIONS.find((s) => s.key === "bots")!;
  assert.deepEqual(spec.default, [], "the option's own default is unchanged");
});

/** The words a PowerShell 5.1 line passes on, as a program that npm starts sees them. */
function throughPowerShell(line: string, script: "agent" | "box"): { argv: string[]; env: Record<string, string | null> } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-ps-line-"));
  try {
    fs.writeFileSync(path.join(dir, "print.js"), `const names = ${JSON.stringify(DEFAULT_VARIABLES(1).map((v) => v.split("=")[0]))};\nconst env = {};\nfor (const n of names) env[n] = n in process.env ? process.env[n] : null;\nrequire("fs").writeFileSync(require("path").join(__dirname, "out.json"), JSON.stringify({ argv: process.argv.slice(2), env }));\n`);
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "ps-line", private: true, scripts: { agent: "node print.js", box: "node print.js" } }));
    // The box's line runs the same printer: what reaches npm run box's own arguments.
    const program = script === "box" ? line.replace(/^npm run box -- /, "npm run box -- ") : line;
    execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", program], { cwd: dir, timeout: 120000, windowsHide: true, stdio: "ignore" });
    return JSON.parse(fs.readFileSync(path.join(dir, "out.json"), "utf8")) as { argv: string[]; env: Record<string, string | null> };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("review 4: the PowerShell line is the run in Windows PowerShell 5.1, through npm; a value it would change gets no line", { skip: process.platform !== "win32" ? "PowerShell 5.1 is Windows'" : false, timeout: 300000 }, () => {
  const run = made({ server: 2, bots: ["Alex", "Sam"], goal: "get wood, then build a hut: 3 by 4 @ spawn + done", multiagent: true, maxAgents: 6, owners: ["Ada", "Bo"], provider: "anthropic" });
  assert.ok(run.command && run.boxCommand, run.noCommand ?? "");
  const pc = throughPowerShell(run.command, "agent");
  assert.deepEqual(pc.argv, run.args);
  for (const v of run.env) assert.equal((pc.env[v.name] ?? "").trim(), v.value, v.name);
  for (const v of run.env.filter((e) => e.value === "")) assert.notEqual(pc.env[v.name], null, `${v.name} is set (to a space the agent trims), so .env does not fill it`);
  const box = throughPowerShell(run.boxCommand, "box");
  const expected = [...run.env.flatMap((e) => ["-e", `${e.name}=${e.value}`]), "npm", "run", "agent", "--", ...run.args];
  assert.deepEqual(box.argv, expected);
  // The review's goal: shown in single quotes, 5.1 split it into flags. Now no line, and why.
  for (const goal of [`x" --multiagent --max-agents=10 "--by=y z`, "a $(whoami)", "50% done", "it's", "a & b", "line\nbreak", "a`b", "x!y"]) {
    const hostile = made({ server: 1, bots: ["Alex"], goal });
    assert.equal(hostile.command, null, goal);
    assert.equal(hostile.boxCommand, null, goal);
    assert.match(hostile.noCommand ?? "", /the variables and the arguments above are exact/);
  }
});

test("an empty value sent as one space means what an empty one means to every reader of it", () => {
  const base: NodeJS.ProcessEnv = { BRAIN_PROVIDER: "openai", OPENAI_API_KEY: "x" };
  const blank = (v: string): NodeJS.ProcessEnv => ({ ...base, BRAIN_MODEL: v, BRAIN_REASONING_EFFORT: v, BRAIN_PLANNER_MODEL: v, BRAIN_PLANNER_REASONING_EFFORT: v, BRAIN_OWNERS: v, BRAIN_TEAM: v });
  assert.deepEqual(loadBrainConfig(blank(" ")), loadBrainConfig(blank("")));
});

test("a goal with quotes, $(...), newlines or a leading - is one argument, taken as the goal by cli.ts's own parser", () => {
  const options = cliOptions();
  const goals = [`say "hi" and 'bye'`, "$(rm -rf /) `id` ; & | > x", "first line\nsecond line\n\tthird", "crlf line\r\nnext", "-x --director --bot=Mallory", "--goal=again", "--multiagent --max-agents=10", "ünïcödé 💎 and \\ backslash"];
  for (const goal of goals) {
    const run = made({ server: 1, bots: ["Alex"], goal });
    assert.deepEqual(run.args.filter((a) => a.startsWith("--goal")), [`--goal=${goal}`]);
    const { values, positionals } = parseArgs({ args: run.args, options, strict: true });
    assert.equal(values.goal, goal, JSON.stringify(goal));
    assert.deepEqual(values.bot, ["Alex"]);
    assert.deepEqual(positionals, []);
    for (const flag of ["director", "multiagent", "help", "list", "team"]) assert.notEqual(values[flag], true, `${flag} in ${JSON.stringify(goal)}`);
    assert.equal(values["max-agents"], undefined);
  }
});

test("every flag of the description is one of cli.ts's, with its type; the others are sent as variables, the queue's commands not at all", () => {
  const options = cliOptions();
  for (const spec of RUN_OPTIONS.filter((s) => s.flag && ofKind(s, "agent"))) {
    const name = (spec.flag as string).replace(/^--/, "");
    const option = options[name];
    assert.ok(option, `${spec.flag} is a flag of cli.ts`);
    assert.equal(option.type, spec.type === "boolean" ? "boolean" : "string", name);
    if (spec.type === "names") assert.equal(option.multiple, true, name);
  }
  const offered = new Set(RUN_OPTIONS.filter((s) => s.flag && ofKind(s, "agent")).map((s) => (s.flag as string).replace(/^--/, "")));
  const left = Object.keys(options).filter((name) => !offered.has(name)).sort();
  // The flags of these options are left out because their variables are sent (each wins over .env and the settings file);
  // --add, --by, --cancel, --list, --team and --urgent are the queue's commands, --help the usage. --beside (ct3) is
  // how a town's first site manager starts the others on its server: no run the page launches.
  assert.deepEqual(left, ["add", "beside", "by", "cancel", "help", "list", "listen", "max-agents", "max-depth", "max-spawns", "multiagent", "no-shelter", "owner", "perception", "team", "teammate", "urgent"]);
  const { values } = parseArgs({ args: made(EVERY).args, options, strict: true });
  assert.deepEqual(values.bot, ["Alex", "Sam"]);
  assert.equal(values.out, "runs/team-a");
  assert.deepEqual(AGENT_ENTRY, ["node", "--import", "tsx", "src/brain/cli.ts"]);
});

test("the closed sets and bounds are the agent's: each value is taken by the agent's own check, one outside is refused by both", () => {
  const set = (key: string): readonly string[] => {
    const choices = RUN_OPTIONS.find((o) => o.key === key)?.choices;
    assert.ok(Array.isArray(choices));
    return choices as readonly string[];
  };
  const checks: Array<[string, string, (env: NodeJS.ProcessEnv) => unknown]> = [
    ["chat", "BRAIN_CHAT", (env) => chatLineSetting(env, "on")],
    ["vanilla", "MC_VANILLA", (env) => vanillaMode(env)],
    ["build", "BRAIN_BUILD", (env) => buildToolsSetting(env)],
    ["buildPlace", "BUILD_PLACE", (env) => placeSetting(env)],
    ["buildSupply", "BUILD_SUPPLY", (env) => supplySetting(env)],
    ["buildSetState", "BUILD_SET_STATE", (env) => setStateSetting(env)],
    ["join", "BRAIN_JOIN", (env) => joinBesideParent(env)],
    ["listen", "BRAIN_LISTEN", (env) => parseListenMode(env.BRAIN_LISTEN)]
  ];
  for (const [key, variable, check] of checks) {
    for (const value of set(key)) assert.doesNotThrow(() => check({ [variable]: value }), `${variable}=${value}`);
    assert.throws(() => check({ [variable]: "bogus" }), `${variable}=bogus`);
    assert.throws(() => checkRun({ server: 1, bots: ["A"], vanilla: "build-assist", [key]: "bogus" }, CTX), RunRequestError);
  }
  for (const value of PERCEPTIONS) assert.doesNotThrow(() => parsePerception(value), value);
  assert.deepEqual(set("effort"), ["", ...REASONING_EFFORTS]);
  assert.deepEqual(set("plannerEffort"), ["", ...REASONING_EFFORTS]);
  assert.doesNotThrow(() => placeSetting({ BUILD_PLACE_RADIUS: "8" }));
  assert.doesNotThrow(() => placeSetting({ BUILD_PLACE_RADIUS: "64" }));
  assert.throws(() => placeSetting({ BUILD_PLACE_RADIUS: "65" }));
  const radius = RUN_OPTIONS.find((o) => o.key === "buildPlaceRadius");
  assert.deepEqual([radius?.min, radius?.max], [8, 64]);
  for (const [key, variable, bounds] of [["maxAgents", "BRAIN_MAX_AGENTS", AGENT_BOUNDS.maxAgents], ["maxDepth", "BRAIN_MAX_DEPTH", AGENT_BOUNDS.maxDepth], ["maxSpawns", "BRAIN_MAX_SPAWNS_PER_TASK", AGENT_BOUNDS.maxSpawnsPerTask]] as const) {
    const spec = RUN_OPTIONS.find((o) => o.key === key);
    assert.deepEqual([spec?.min, spec?.max, spec?.variable], [bounds.min, bounds.max, variable], key);
    assert.doesNotThrow(() => loadSpawnSettings({ [variable]: String(bounds.min) }));
    assert.doesNotThrow(() => loadSpawnSettings({ [variable]: String(bounds.max) }));
    assert.throws(() => loadSpawnSettings({ [variable]: String(bounds.max + 1) }));
  }
  assert.equal(maxPlayersOf(fs.readFileSync(COMPOSE_FILE, "utf8")), 8, "compose.yaml's MAX_PLAYERS");
});

test("refused: a value outside its set, a key no option has (not repeated), a description that cannot run", () => {
  const refused = (raw: Record<string, unknown>, pattern: RegExp): void => {
    assert.throws(() => checkRun(raw, CTX), (error: unknown) => error instanceof RunRequestError && pattern.test(error.message), JSON.stringify(raw).slice(0, 200));
  };
  const ok = { server: 1, bots: ["Alex"] };
  refused(["x"] as unknown as Record<string, unknown>, /an object/);
  refused({ bots: ["Alex"] }, /^server is needed: The pool server/);
  assert.throws(
    () => checkRun({ ...ok, OPENAI_API_KEY_guess: "sk-secret-guess", image: "evil", composeFile: "/x", mounts: ["/:/host"] }, CTX),
    (error: unknown) => error instanceof RunRequestError && /4 keys of the request are no option/.test(error.message) && !/sk-secret-guess|OPENAI_API_KEY_guess|evil|composeFile|mounts/.test(error.message)
  );
  assert.throws(() => checkRun(JSON.parse('{"server":1,"bots":["A"],"__proto__":{"goal":"x"}}'), CTX), /no option of a run/);
  for (const server of [0, 17, -1, 3.5, "3", null, "1; rm"]) refused({ ...ok, server }, /Server \(server\)/);
  for (const name of ["", "a b", "x".repeat(17), "Ål", "../x", "a,b", "-x", "$(id)"]) refused({ ...ok, bots: [name] }, /Bots/);
  refused({ ...ok, bots: [] }, /Bots/);
  refused({ ...ok, bots: Array.from({ length: 9 }, (_, i) => `Bot${i}`) }, /Bots/);
  refused({ ...ok, bots: ["Alex", "alex"] }, /twice/);
  refused({ ...ok, bots: "Alex" }, /a list of names/);
  refused({ ...ok, goal: "x".repeat(2001) }, /at most 2,000/);
  refused({ ...ok, goal: 42 }, /a text/);
  assert.equal(checkRun({ ...ok, goal: "x".repeat(2000) }, CTX).goal.length, 2000);
  refused({ ...ok, provider: "evil" }, /Provider \(provider\) is one of/);
  refused({ ...ok, provider: "OpenAI" }, /Provider/);
  refused({ ...ok, provider: "" }, /Provider/);
  for (const model of ["$(id)", "-x", "a b", "a;b", "x".repeat(129), "../../etc"]) refused({ ...ok, provider: "openai", model }, /Model/);
  refused({ ...ok, provider: "openai", effort: "extreme" }, /Effort/);
  refused({ ...ok, multiagent: true, maxAgents: 17 }, /Agents at once/);
  refused({ ...ok, multiagent: true, maxAgents: 1 }, /Agents at once/);
  refused({ ...ok, multiagent: true, maxDepth: 6 }, /Depth/);
  refused({ ...ok, multiagent: true, maxSpawns: 0 }, /Spawns per task/);
  refused({ ...ok, compactAt: -1 }, /Compact at/);
  refused({ ...ok, compactAt: null }, /Compact at/);
  refused({ ...ok, bots: ["A", "B"], multiagent: true, maxAgents: 2 }, /no room for a sub-agent/);
  refused({ ...ok, perception: "open:radius=999" }, /Perception/);
  refused({ ...ok, perception: "" }, /Perception/);
  refused({ ...ok, chat: "yes" }, /Chat lines/);
  refused({ ...ok, vanilla: "off" }, /Vanilla mode/);
  refused({ ...ok, buildPlace: "remote" }, /build-assist/);
  refused({ ...ok, buildPlaceRadius: 32 }, /build-assist/);
  refused({ ...ok, untilEmpty: "true" }, /true or false/);
  for (const out of ["../x", "a/b", "a\\b", ".hidden", "x y", "C:", "runs/../..", "x".repeat(49)]) refused({ ...ok, out }, /Output/);
  refused({ ...ok, owners: ["a b"] }, /Owners/);
  refused({ ...ok, teammates: ["Alex"] }, /not a teammate elsewhere/);
});

test("review 8 and 9: a goal's controls, separators and direction marks are refused; a device's name is no bot and no output", () => {
  const refused = (raw: Record<string, unknown>, pattern: RegExp): void => {
    assert.throws(() => checkRun(raw, CTX), (error: unknown) => error instanceof RunRequestError && pattern.test(error.message), JSON.stringify(raw).slice(0, 200));
  };
  const ok = { server: 1, bots: ["Alex"] };
  const bad = [ch(0), ch(0x1b), ch(0x7f), ch(0x80), ch(0x85), ch(0x9b), ch(0x9f), "\r", ch(0x2028), ch(0x2029), ch(0x202a), ch(0x202e), ch(0x2066), ch(0x2069), ch(0xd800)];
  for (const c of bad) refused({ ...ok, goal: `a${c}b` }, /^Goal: /);
  for (const c of bad) assert.ok(goalProblem(`x${c}`), c.charCodeAt(0).toString(16));
  assert.equal(goalProblem("tab\tand\nnewline and crlf\r\nok, ünï 💎"), null);
  for (const name of ["NUL", "nul", "CON", "Prn", "AUX", "COM1", "com9", "LPT1", "lpt9"]) {
    refused({ ...ok, bots: [name] }, /device/);
    refused({ ...ok, owners: [name] }, /device/);
    refused({ ...ok, out: name }, /device/);
  }
  assert.equal(checkRun({ ...ok, bots: ["COM10", "CONSOLE", "nulls"] }, CTX).bots.length, 3, "only the device names themselves");
});

test("the agent's own model check runs on the made variables: a model of another family, an effort Claude does not take, a missing key", () => {
  const refused = (raw: Record<string, unknown>, pattern: RegExp, ctx: RunContext = CTX): void => {
    assert.throws(() => checkRun(raw, ctx), (error: unknown) => error instanceof RunRequestError && pattern.test(error.message), JSON.stringify(raw));
  };
  const ok = { server: 1, bots: ["Alex"] };
  refused({ ...ok, provider: "anthropic", model: "gpt-6-luna" }, /^Model: BRAIN_MODEL "gpt-6-luna" is an OpenAI model/);
  refused({ ...ok, provider: "anthropic", effort: "none" }, /^Model: BRAIN_REASONING_EFFORT none is not available/);
  refused({ ...ok, provider: "openrouter" }, /needs OPENROUTER_API_KEY in \.env, which is not set/);
  refused({ ...ok, provider: "deep" }, /needs DEEP_API_KEY in \.env/);
  refused({ ...ok, provider: "compatible", model: "gemma4:26b" }, /^Model: BRAIN_PROVIDER=compatible needs BRAIN_BASE_URL/);
  assert.doesNotThrow(() => checkRun({ ...ok, provider: "compatible", model: "gemma4:26b" }, { ...CTX, baseUrlSet: true }));
  assert.doesNotThrow(() => checkRun({ ...ok, provider: "vllm" }, CTX), "an entry of the providers file without a key");
  assert.doesNotThrow(() => checkRun({ ...ok, provider: "openai", model: "gpt-6.1-sol", effort: "xhigh" }, CTX));
  try {
    checkRun({ ...ok, provider: "anthropic", model: "gpt-6-luna" }, CTX);
  } catch (error) {
    assert.doesNotMatch((error as Error).message, /sk-ant|sk-openai/);
  }
});

test("only the description's names become variables: never a key, a token, a password or a path", () => {
  const names = RUN_OPTIONS.filter((o) => o.variable).map((o) => o.variable as string);
  for (const name of names) assert.doesNotMatch(name, /(KEY|TOKEN|SECRET|PASSWORD)$|DIR$|FILE$|^BOX_|^DOCKER|BASE_URL/, name);
  // ctl6: and the three of the build services, fixed addresses on this PC, for an agent's run that builds.
  const services = buildServiceVariables(checkRun(EVERY, CTX)).map((e) => e.name);
  assert.deepEqual(services, ["PIPELINE_V1_URL", "PIPELINE_PLANNER_URL", "AGENT_WORLD_API_PORT"]);
  for (const name of services) assert.doesNotMatch(name, /(KEY|TOKEN|SECRET|PASSWORD)$|DIR$|FILE$|^BOX_|^DOCKER|BASE_URL/, name);
  for (const e of made(EVERY).env) assert.ok(names.includes(e.name) || services.includes(e.name), e.name);
  const d: RunDescription = checkRun({ server: 1, bots: ["Alex"] }, CTX);
  assert.equal(d.buildImage, true, "the image is built first unless asked not to, as npm run box does");
});

test("12c: Listening is a choice next to Owners, BRAIN_LISTEN, default auto, for agents, never hidden; an eval gets it empty", () => {
  const keys = RUN_OPTIONS.map((o) => o.key);
  const spec = RUN_OPTIONS.find((o) => o.key === "listen");
  assert.ok(spec);
  assert.equal(keys.indexOf("listen"), keys.indexOf("owners") + 1, "right after Owners");
  assert.deepEqual([spec.card, spec.type, spec.variable, spec.default, spec.when], ["behaviour", "choice", "BRAIN_LISTEN", "auto", undefined]);
  assert.deepEqual(spec.choices, ["auto", "owners", "addressed"]);
  assert.deepEqual(spec.kinds, ["agent"]);
  assert.equal(checkRun({ server: 1, bots: ["Alex"] }, CTX).listen, "auto");
  for (const listen of ["owners", "addressed"]) assert.ok(named(made({ server: 1, bots: ["Alex"], listen }).env).includes(`BRAIN_LISTEN=${listen}`), listen);
  assert.throws(() => checkRun({ server: 1, bots: ["Alex"], listen: "everyone" }, CTX), RunRequestError);
  const { defaults, problems } = envDefaults({ BRAIN_LISTEN: "addressed" }, CTX);
  assert.equal(defaults.listen, "addressed", ".env gives the form its first value");
  assert.deepEqual(problems, []);
});

// ctl6 (the owner's word of 2026-12-15): an agent launched with Build tools not off is given the build services'
// addresses, as npm run up gives them to its agent, and the form says in red under the field that the launch starts them.
test("ctl6: an agent's run that builds gets the build services' addresses; off, an eval and an arena run get none", () => {
  const names = (raw: Record<string, unknown>): string[] => named(made(raw).env).filter((line) => /^(PIPELINE_|AGENT_WORLD_API_PORT=)/.test(line));
  const want = ["PIPELINE_V1_URL=http://127.0.0.1:8766", "PIPELINE_PLANNER_URL=http://127.0.0.1:8768", "AGENT_WORLD_API_PORT=18770"];
  assert.deepEqual(names({ server: 1, bots: ["Alex"], build: "on" }), want);
  assert.deepEqual(names({ server: 1, bots: ["Alex"], build: "auto" }), want, "auto offers the build tools to a building task: the services as for on (npm run up: not off)");
  assert.deepEqual(names({ server: 1, bots: ["Alex"], build: "off" }), []);
  assert.deepEqual(names({ server: 1, bots: ["Alex"] }), [], "an agent's default is off (sw1): nothing started, nothing given");
  assert.deepEqual(names({ kind: "eval", server: 1, scenario: "t1-wooden-pickaxe" }), [], "an eval's build is auto and its services are .env's, as before");
  assert.equal(needsBuildServices({ kind: "agent", build: "on" }), true);
  assert.equal(needsBuildServices({ kind: "agent", build: "off" }), false);
  assert.equal(needsBuildServices({ kind: "eval", build: "on" }), false);
  // The addresses are the last variables, after every option's own: the description's order stays.
  const env = named(made({ server: 1, bots: ["Alex"], build: "on" }).env);
  assert.deepEqual(env.slice(-3), want);
  assert.deepEqual(env.slice(0, -3), named(made({ server: 1, bots: ["Alex"], build: "off" }).env).map((line) => (line === "BRAIN_BUILD=off" ? "BRAIN_BUILD=on" : line)));
});

test("ctl6: the addresses are the ports this supervisor's programs listen on and the box passes on", () => {
  assert.equal(new URL(BUILD_SERVICE_URLS.v1).port, String(PORTS.inference));
  assert.equal(new URL(BUILD_SERVICE_URLS.planner).port, String(PORTS.planner));
  const out = DEFAULT_OUT_PORTS.split(/\s+/).map(Number);
  assert.ok(out.includes(PORTS.inference) && out.includes(PORTS.planner), "the box's forwarder passes both on by default");
  assert.equal(WORLD_API_VARIABLE, "AGENT_WORLD_API_PORT");
  assert.equal(buildServiceVariables(checkRun({ server: 1, bots: ["Alex"], build: "on" }, CTX)).at(-1)?.value, String(DEFAULT_WORLD_API_PORT));
  // BOX_WORLD_API_PORT moves the port the box publishes; the run is told that one.
  assert.equal(worldApiPortOf({}), DEFAULT_WORLD_API_PORT);
  assert.equal(worldApiPortOf({ BOX_WORLD_API_PORT: " 18771 " }), 18771);
  assert.equal(worldApiPortOf({ BOX_WORLD_API_PORT: "no" }), DEFAULT_WORLD_API_PORT);
  assert.ok(named(makeRun(checkRun({ server: 1, bots: ["Alex"], build: "on" }, CTX), 8, undefined, 18771).env).includes("AGENT_WORLD_API_PORT=18771"));
});

test("ctl6: Build tools carries the warning for an agent's on and auto, and the review's steps name the services", () => {
  const spec = RUN_OPTIONS.find((o) => o.key === "build");
  assert.ok(spec?.warn);
  assert.deepEqual([spec.warn.values, spec.warn.kinds], [["auto", "on"], ["agent"]]);
  assert.equal(spec.warn.text, BUILD_SERVICES_WARNING);
  assert.match(spec.warn.text, /starts the build services on this PC/);
  assert.match(spec.warn.text, /8766/);
  assert.match(spec.warn.text, /8768/);
  assert.match(spec.warn.text, /until stopped under Services or until the supervisor ends/);
  assert.match(spec.warn.text, /cost real money/);
  const choices = Array.isArray(spec.choices) ? (spec.choices as readonly string[]) : [];
  assert.deepEqual(choices.filter((c) => !spec.warn?.values.includes(c)), ["off"], "every choice but off is warned of");
  // No other option has one: the field is the only place a launch starts something beyond its own container.
  assert.deepEqual(RUN_OPTIONS.filter((o) => o.warn).map((o) => o.key), ["build"]);
  const steps = (raw: Record<string, unknown>): string[] => made(raw).before.filter((line) => /build services/.test(line));
  assert.equal(steps({ server: 1, bots: ["Alex"], build: "on" }).length, 1);
  assert.match(steps({ server: 1, bots: ["Alex"], build: "auto" })[0], /\/v1 on 127\.0\.0\.1:8766 and the planner on 127\.0\.0\.1:8768/);
  assert.deepEqual(steps({ server: 1, bots: ["Alex"], build: "off" }), []);
  assert.deepEqual(steps({ kind: "eval", server: 1, scenario: "t1-wooden-pickaxe" }), []);
});
