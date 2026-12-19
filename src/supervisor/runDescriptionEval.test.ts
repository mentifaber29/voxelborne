// Stage 5: an eval and an arena run in the description (runDescription.ts), held against the eval's own
// code: its parser's options and the arena's line read from their sources (both run their work at the
// top level and cannot be imported), its registry, its agents, the arena's levels and drills, and the
// checks it makes itself. Every refusal of a value of an eval or an arena run, and what the review and
// the question say of an eval to the owner's money.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { parseArgs, type ParseArgsConfig } from "node:util";
import { resolvePerception } from "../body/perception";
import { findAgent, AGENTS } from "../eval/agents";
import { groundOf, DRILLS, LEVELS } from "../eval/arena/knobs";
import { WATER_DRILLS } from "../eval/arena/water";
import { EVAL_DEFAULT_PERCEPTION as RUNNER_DEFAULT } from "../eval/runner";
import { SCENARIOS, findScenario } from "../eval/scenarios";
import { EVAL_DEFAULT_PERCEPTION, evalCatalog, readEvalCatalog } from "./evalCatalog";
import { ENTRIES, RUN_OPTIONS, RunRequestError, checkRun, envDefaults, knownProviders, makeRun, ofKind, runVariables, type RunContext } from "./runDescription";
import type { RunDescription } from "./types";

const CTX: RunContext = { providers: knownProviders({ OPENAI_API_KEY: "sk-openai-0123456789", ANTHROPIC_API_KEY: "sk-ant-0123456789" }, null), maxPlayers: 8, baseUrlSet: false, providersFile: null };
const named = (env: Array<{ name: string; value: string }>): string[] => env.map((e) => `${e.name}=${e.value}`);
const Z1 = { kind: "eval", server: 6, scenario: "z1-dragon-from-nothing", evalAgent: "brain", runs: 1 };

/** src/eval/cli.ts's own parseArgs options, read from its source. */
function evalOptions(): NonNullable<ParseArgsConfig["options"]> {
  const source = fs.readFileSync(path.join(__dirname, "..", "eval", "cli.ts"), "utf8");
  const block = /parseArgs\(\{\s*options:\s*\{([\s\S]*?)\n\s{4}\}\n\s{2}\}\);/.exec(source);
  assert.ok(block, "the eval's parseArgs options are found");
  const options: NonNullable<ParseArgsConfig["options"]> = {};
  for (const m of block[1].matchAll(/^\s*([a-z]+): \{ type: "(string|boolean)"(?:, short: "([a-z])")?/gm)) options[m[1]] = { type: m[2] as "string" | "boolean", ...(m[3] ? { short: m[3] } : {}) };
  return options;
}

/** What src/eval/arena/cli.ts gives the eval's CLI for its arguments, by its own line (held the same as its source). */
function arenaLine(argv: readonly string[]): string[] {
  const source = fs.readFileSync(path.join(__dirname, "..", "eval", "arena", "cli.ts"), "utf8");
  assert.ok(source.includes('...(rest.some((a) => a === "--agent" || a === "-a") ? [] : ["--agent", "brain"]), ...rest]'), "the arena adds --agent brain unless it finds the word --agent");
  assert.ok(source.includes("const id = what && what in LEVELS ? `f1-arena-${what}` : what && what in DRILLS ? `f1-drill-${what}` : what && what in WATER_DRILLS ? `f2-drill-${what}` : null;"), "the arena's ids");
  const [what, ...rest] = argv;
  const id = what in LEVELS ? `f1-arena-${what}` : what in DRILLS ? `f1-drill-${what}` : what in WATER_DRILLS ? `f2-drill-${what}` : null;
  assert.ok(id, `${what} is a level or a drill of the arena`);
  return ["--scenario", id, ...(rest.some((a) => a === "--agent" || a === "-a") ? [] : ["--agent", "brain"]), ...rest];
}

const refused = (raw: Record<string, unknown>, pattern: RegExp): void => {
  assert.throws(() => checkRun(raw, CTX), (e: unknown) => e instanceof RunRequestError && pattern.test(e.message), JSON.stringify(raw).slice(0, 200));
};

test("the closed sets are the eval's own: every scenario, agent, level and drill, read from the code", () => {
  const catalog = readEvalCatalog();
  assert.deepEqual(catalog.scenarios.map((s) => s.id), [...new Set(SCENARIOS.map((s) => s.id))]);
  assert.deepEqual(catalog.agents.map((a) => a.name), AGENTS.map((a) => a.name));
  assert.deepEqual(catalog.arena.map((a) => a.name).sort(), [...Object.keys(LEVELS), ...Object.keys(DRILLS), ...Object.keys(WATER_DRILLS)].sort());
  for (const a of catalog.arena) assert.ok(findScenario(a.scenario), `${a.name}'s scenario ${a.scenario} is in the registry`);
  const z1 = catalog.scenarios.find((s) => s.id === "z1-dragon-from-nothing");
  assert.ok(z1);
  assert.equal(z1.maxSeconds, 36000);
  assert.equal(z1.maxCalls, 3000);
  assert.equal(z1.family, "z1");
  assert.equal(z1.stopOnDeath, true);
  assert.equal(catalog.scenarios.find((s) => s.id === "w17-team-pickaxes-pair")?.teamOf, 2);
  assert.equal(catalog.scenarios.find((s) => s.id === "q1-rods-and-pearls")?.subAgents, true);
  assert.equal(catalog.scenarios.find((s) => s.id === "bw3-hut")?.building, true);
  assert.deepEqual(catalog.agents.filter((a) => a.teams).map((a) => a.name), AGENTS.filter((a) => a.teams).map((a) => a.name));
  assert.equal(EVAL_DEFAULT_PERCEPTION, RUNNER_DEFAULT, "the eval's default perception");
});

test("an eval: exactly the eval's arguments and the variables an eval reads, taken by the eval's own parser", () => {
  const run = makeRun(checkRun({ ...Z1, chat: "on", out: "z10l-s6" }, CTX), 8);
  assert.deepEqual(run.entry, ["node", "--import", "tsx", "src/eval/cli.ts"]);
  assert.deepEqual(run.args, ["--scenario=z1-dragon-from-nothing", "--agent=brain", "--runs=1", "--out=runs/z10l-s6"]);
  const { values, positionals } = parseArgs({ args: run.args, options: evalOptions(), strict: true, allowPositionals: false });
  assert.deepEqual(positionals, []);
  assert.equal(findScenario(String(values.scenario))?.id, "z1-dragon-from-nothing");
  assert.equal(findAgent(String(values.agent))?.name, "brain");
  assert.equal(values.runs, "1");
  assert.equal(values.out, "runs/z10l-s6");
  assert.equal(values.parallel, undefined, "--parallel is never sent");
  assert.deepEqual(named(run.env), [
    "MC_SERVER=6",
    "EVAL_BOT_USERNAME=EvalBot",
    "MC_PERCEPTION=",
    "NETHER_START_AT=",
    "OCEAN_STRONGHOLD_AT=",
    "ARENA_GROUND=",
    "ARENA_WATCHER=",
    "BRAIN_PROVIDER=openai",
    "BRAIN_MODEL=",
    "BRAIN_REASONING_EFFORT=",
    "BRAIN_PLANNER_MODEL=",
    "BRAIN_PLANNER_REASONING_EFFORT=",
    "BRAIN_COMPACT_AT_TOKENS=100000",
    "BRAIN_MULTIAGENT=off",
    "BRAIN_MAX_AGENTS=4",
    "BRAIN_MAX_DEPTH=2",
    "BRAIN_MAX_SPAWNS_PER_TASK=4",
    "BRAIN_CHAT=on",
    "MC_VANILLA=strict",
    "BRAIN_BUILD=auto",
    "BUILD_PLACE=vanilla",
    "BUILD_PLACE_RADIUS=40",
    "BUILD_SUPPLY=chests",
    "BUILD_SET_STATE=on",
    "BRAIN_JOIN=spawn",
    "BRAIN_IDLE_SHELTER=on",
    // Review 11: an agent's options its loadBrainConfig still reads, sent empty so that .env's decide nothing.
    "BRAIN_OWNERS=",
    "BRAIN_LISTEN=",
    "BRAIN_TEAM="
  ]);
  assert.equal(run.command?.endsWith("; npm run eval -- '--scenario=z1-dragon-from-nothing' '--agent=brain' '--runs=1' '--out=runs/z10l-s6'"), true);
  assert.ok(run.boxCommand?.startsWith("npm run box -- -e 'MC_SERVER=6' "));
  // The empty perception is the scenario's own: z1 was written for vanilla, and nothing of .env fills it.
  const perceived = resolvePerception({ env: { MC_PERCEPTION: "" }, scenario: findScenario("z1-dragon-from-nothing")?.perception, fallback: EVAL_DEFAULT_PERCEPTION });
  assert.equal(perceived.from, "scenario");
});

test("an eval's every option set once, each in its place; nothing of an agent's run goes with it", () => {
  const d = checkRun({ ...Z1, scenario: "n4-find-fortress", evalAgent: "director", runs: 3, origin: "-1200,350", evalPerception: "vanilla", botName: "Probe_1", netherStartAt: "120,-40,-33", oceanStrongholdAt: "-800,1600", arenaGround: "natural", arenaWatcher: "Owner", gate: false, gateMinutes: 30, difficulty: "hard", buildImage: false }, CTX);
  const run = makeRun(d, 8);
  assert.deepEqual(run.args, ["--scenario=n4-find-fortress", "--agent=director", "--origin=-1200,350", "--runs=3", "--out=runs", "--perception=vanilla"]);
  const { values } = parseArgs({ args: run.args, options: evalOptions(), strict: true });
  assert.equal(values.origin, "-1200,350", "a negative number after = is the origin, not a flag");
  const vars = named(run.env);
  for (const v of ["EVAL_BOT_USERNAME=Probe_1", "MC_PERCEPTION=vanilla", "NETHER_START_AT=120,-40,-33", "OCEAN_STRONGHOLD_AT=-800,1600", "ARENA_GROUND=natural", "ARENA_WATCHER=Owner", "BRAIN_CHAT=off"]) assert.ok(vars.includes(v), v);
  for (const name of ["BRAIN_OWNERS", "BRAIN_LISTEN", "BRAIN_TEAM"]) assert.ok(vars.includes(`${name}=`), `${name} goes empty: no option of an eval, read by its loadBrainConfig`);
  assert.ok(!run.args.some((a) => a.startsWith("--bot") || a.startsWith("--goal")), "no agent's flag");
  // The run's own options are no variable and no argument.
  for (const word of [...vars, ...run.args]) assert.doesNotMatch(word, /gate|difficulty|buildImage/i);
  assert.match(run.boxCommand ?? "", /^npm run box -- --no-build /);
  assert.deepEqual(run.before, ["Run the image as it was last built.", "Take server 6's lock, set its difficulty to hard (one RCON command), give the lock back.", "Look at the box, server 6 and its lock again, then start the container."]);
});

test("an arena run: npm run arena's line, which gives the eval the arena's scenario and the agent chosen", () => {
  for (const [arena, scenario] of [["hard", "f1-arena-hard"], ["withers-open", "f1-drill-withers-open"], ["tridents-deep", "f2-drill-tridents-deep"]] as const) {
    for (const agent of ["brain", "idle"]) {
      const run = makeRun(checkRun({ kind: "arena", server: 4, arena, evalAgent: agent, runs: 2 }, CTX), 8);
      assert.deepEqual(run.entry, ["node", "--import", "tsx", "src/eval/arena/cli.ts"]);
      assert.deepEqual(run.args, [arena, "--agent", agent, "--runs=2", "--out=runs"]);
      const { values } = parseArgs({ args: arenaLine(run.args), options: evalOptions(), strict: true });
      assert.equal(values.scenario, scenario);
      assert.equal(values.agent, agent, "the agent chosen, once");
      assert.equal(values.runs, "2");
      assert.ok(run.command?.endsWith(`npm run arena -- '${arena}' '--agent' '${agent}' '--runs=2' '--out=runs'`));
    }
  }
  assert.deepEqual(ENTRIES, { agent: ["node", "--import", "tsx", "src/brain/cli.ts"], eval: ["node", "--import", "tsx", "src/eval/cli.ts"], arena: ["node", "--import", "tsx", "src/eval/arena/cli.ts"] });
  // package.json's scripts are these entries with tsx.
  const scripts = (JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "package.json"), "utf8")) as { scripts: Record<string, string> }).scripts;
  assert.equal(scripts.eval, "tsx src/eval/cli.ts");
  assert.equal(scripts.arena, "tsx src/eval/arena/cli.ts");
});

test("what an eval is to the owner's money is said: its calls are not stopped by the budget's limit, and its scenario's limits", () => {
  const z1 = makeRun(checkRun(Z1, CTX), 8);
  assert.equal(z1.money, "Its model calls are recorded in the owner's ledger as an eval's and are not stopped by the budget's limit; the eval ends the run at the scenario's limits. z1-dragon-from-nothing allows 10 hours and 3,000 model calls per run.");
  const three = makeRun(checkRun({ ...Z1, runs: 3 }, CTX), 8);
  assert.match(three.money ?? "", /3 runs: up to 30 hours and 9,000 calls\.$/);
  assert.match(makeRun(checkRun({ ...Z1, evalAgent: "idle" }, CTX), 8).money ?? "", /^The agent idle calls no model\./);
  assert.match(makeRun(checkRun({ kind: "eval", server: 2, scenario: "w8-night-idle" }, CTX), 8).money ?? "", /with no limit of calls of its own per run/);
  assert.equal(makeRun(checkRun({ server: 2, bots: ["Alex"] }, CTX), 8).money, null, "an agent run: the budget's limit holds");
  assert.equal(z1.what, "eval z1-dragon-from-nothing with the agent brain, 1 run");
  assert.deepEqual(z1.before, [
    "Wait for the CPU gate (3 checks in a row, 20 s apart), at most 240 minutes; cancel stops the wait.",
    "Build the box's image from this checkout (cached when the code is unchanged).",
    "Take server 6's lock, set its difficulty to easy (one RCON command), give the lock back.",
    "Look at the box, server 6 and its lock again, then start the container."
  ]);
});

test("an eval's defaults: chat off, the gate on, the difficulty .env's or easy; the form starts from .env for its kind only", () => {
  const d = checkRun({ kind: "eval", server: 1, scenario: "t0-collect-log" }, CTX);
  assert.equal(d.chat, "off");
  assert.equal(d.gate, true);
  assert.equal(d.gateMinutes, 240);
  assert.equal(d.difficulty, "easy");
  assert.equal(d.evalAgent, "brain");
  const { defaults, fromEnv } = envDefaults({ EVAL_BOT_USERNAME: "Tester", MC_DIFFICULTY: "Normal", BRAIN_CHAT: "on", MC_USERNAME: "AgentBot", MC_PERCEPTION: "vanilla" }, CTX, "eval");
  assert.equal(defaults.botName, "Tester");
  assert.equal(defaults.difficulty, "normal");
  assert.equal(defaults.chat, "on");
  assert.equal(defaults.evalPerception, "vanilla");
  assert.deepEqual(defaults.bots, [], "MC_USERNAME is an agent run's");
  assert.deepEqual(fromEnv.sort(), ["BRAIN_CHAT", "EVAL_BOT_USERNAME", "MC_DIFFICULTY", "MC_PERCEPTION"]);
  const agent = envDefaults({ MC_DIFFICULTY: "hard", EVAL_BOT_USERNAME: "Tester" }, CTX, "agent");
  assert.deepEqual(agent.fromEnv, [], "an agent run takes neither");
});

test("refused: a kind, a scenario, an agent, a level outside the eval's sets; an agent's key in an eval; a team's scenario with an agent that runs none", () => {
  refused({ ...Z1, kind: "shell" }, /^Kind \(kind\) is one of: agent, eval, arena$/);
  refused({ ...Z1, kind: ["eval"] }, /^Kind/);
  refused({ ...Z1, scenario: "z1-dragon-from-nothing; rm -rf /" }, /^Scenario \(scenario\) is a scenario of the eval's registry/);
  refused({ ...Z1, scenario: "--list" }, /^Scenario/);
  refused({ ...Z1, scenario: "" }, /^Scenario \(scenario\) is needed/);
  refused({ kind: "eval", server: 1 }, /^Scenario \(scenario\) is needed/);
  refused({ ...Z1, evalAgent: "../../brain" }, /^Agent \(evalAgent\) is one of the eval's agents: brain, director, script, smoke, idle$/);
  refused({ ...Z1, evalAgent: "brain --parallel=9" }, /^Agent \(evalAgent\)/);
  refused({ kind: "arena", server: 1, arena: "f1-arena-hard" }, /^Level or drill \(arena\) is one of the arena's/);
  refused({ kind: "arena", server: 1 }, /^Level or drill \(arena\) is needed/);
  refused({ ...Z1, arena: "hard" }, /^Level or drill \(arena\) is no option of an eval run$/);
  refused({ ...Z1, bots: ["Alex"] }, /^Bots \(bots\) is no option of an eval run$/);
  refused({ ...Z1, goal: "x" }, /^Goal \(goal\) is no option of an eval run$/);
  refused({ ...Z1, owners: ["Ada"] }, /^Owners \(owners\) is no option of an eval run$/);
  refused({ server: 1, bots: ["Alex"], scenario: "z1-dragon-from-nothing" }, /^Scenario \(scenario\) is no option of an agent's run$/);
  refused({ server: 1, bots: ["Alex"], difficulty: "hard" }, /^Difficulty \(difficulty\) is no option of an agent's run$/);
  refused({ ...Z1, scenario: "w17-team-pickaxes-pair", evalAgent: "script" }, /^Agent \(evalAgent\): w17-team-pickaxes-pair is a team's scenario \(2 bots\); only brain and director run a team$/);
  refused({ ...Z1, parallel: 3 }, /^1 key of the request is no option of a run$/);
  refused({ ...Z1, list: true, env: { X: "1" } }, /^2 keys of the request are no option of a run$/);
});

test("refused: a position that is not whole numbers in the strict pattern, or past the world's border", () => {
  for (const origin of ["1, 2", "1,2,3", "+1,2", "1e3,2", "1.5,2", "--x", "1,2;id", "1\n,2", "0x10,2", "１,2", "30000000,0", "-29999985,0", ","]) refused({ ...Z1, origin }, /^Origin \(origin\)/);
  assert.equal(checkRun({ ...Z1, origin: "-29999984,29999984" }, CTX).origin, "-29999984,29999984");
  assert.equal(checkRun({ ...Z1, origin: " 5,7 " }, CTX).origin, "5,7", "trimmed");
  for (const at of ["1,2", "1,2,3,4", "1,400,3", "1,-65,3", "1, 2, 3", "a,b,c"]) refused({ ...Z1, netherStartAt: at }, /^Nether start \(netherStartAt\)/);
  assert.equal(checkRun({ ...Z1, netherStartAt: "-301,64,1200" }, CTX).netherStartAt, "-301,64,1200");
  for (const at of ["1,2,3", "1;2", "x,1"]) refused({ ...Z1, oceanStrongholdAt: at }, /^Ocean stronghold \(oceanStrongholdAt\)/);
  // What passes is what the eval's own patterns take (setup.ts, oceanStronghold.ts, cli.ts parseOrigin).
  assert.match("-301,64,1200", /^(-?\d+),(-?\d+),(-?\d+)$/);
  assert.match("-800,1600", /^(-?\d+),(-?\d+)$/);
});

test("refused: a name, a number, a closed set out of bounds; the gate's longest wait and the difficulty from their own sets", () => {
  for (const botName of ["", "a b", "NUL", "com1", "x".repeat(17), "-bot", "Bot$"]) refused({ ...Z1, botName }, /^Bot's name \(botName\)/);
  for (const arenaWatcher of ["a b", "CON", "x".repeat(17), "--op"]) refused({ ...Z1, arenaWatcher }, /^Arena watcher \(arenaWatcher\)/);
  for (const runs of [0, 21, 1.5, "2", -1]) refused({ ...Z1, runs }, /^Runs \(runs\) is a whole number from 1 to 20$/);
  for (const gateMinutes of [4, 1441, "60", 30.5]) refused({ ...Z1, gateMinutes }, /^Longest wait \(gateMinutes\) is a whole number from 5 to 1440$/);
  for (const difficulty of ["Easy", "insane", "easy; stop", 1]) refused({ ...Z1, difficulty }, /^Difficulty \(difficulty\) is one of: "" \(the default\), peaceful, easy, normal, hard$/);
  for (const arenaGround of ["fortress", "copy natural"]) refused({ ...Z1, arenaGround }, /^Arena ground \(arenaGround\)/);
  for (const evalPerception of ["open:radius=48", "vanilla;x"]) refused({ ...Z1, evalPerception }, /^Perception \(evalPerception\)/);
  for (const gate of ["yes", 1]) refused({ ...Z1, gate }, /^Wait for the CPU gate \(gate\) is true or false$/);
  // The arena takes its ground as sent: what the description lets through, groundOf gives back.
  for (const ground of ["copy", "natural"]) assert.equal(groundOf({}, { ARENA_GROUND: ground }), ground);
});

test("the eval's own checks run on what was made: sub-agents' room with a team's scenario, the model only for the brain's agents", () => {
  refused({ ...Z1, scenario: "w17-team-pickaxes-pair", multiagent: true, maxAgents: 2 }, /^Sub-agents: 2 bots and at most 2 agents at once leave no room/);
  const team = makeRun(checkRun({ ...Z1, scenario: "w17-team-pickaxes-pair", botName: "Team" }, CTX), 8);
  assert.equal(team.team, true);
  assert.match(team.agentsLine, /^2 bots \(Team, Team_2\), no sub-agents/);
  // A model the provider does not take is refused for the brain's agents, as an agent run's is.
  refused({ ...Z1, provider: "anthropic", model: "gpt-6-luna" }, /^Model:/);
  // Another agent calls no model of the card: its variables go to the run as they are and decide nothing.
  const noKey: RunContext = { ...CTX, providers: knownProviders({}, null) };
  assert.throws(() => checkRun(Z1, noKey), /^Error: Provider: openai needs OPENAI_API_KEY in \.env, which is not set$|Provider: openai needs OPENAI_API_KEY/);
  assert.equal(checkRun({ ...Z1, evalAgent: "idle" }, noKey).evalAgent, "idle");
  refused({ ...Z1, vanilla: "strict", join: "parent" }, /^The build aids/);
});

test("a description of stage 4 (no kind) reads back as an agent's; a stored eval reads back whole; every key is one of a kind", () => {
  const stage4 = { server: 3, bots: ["Alex"], goal: "wood", provider: "openai", model: "", effort: "", plannerModel: "", plannerEffort: "", compactAt: 100000, multiagent: false, maxAgents: 4, maxDepth: 2, maxSpawns: 4, perception: "open", chat: "on", vanilla: "strict", build: "auto", buildPlace: "vanilla", buildPlaceRadius: 40, buildSupply: "chests", buildSetState: "on", join: "spawn", shelter: true, owners: [], teammates: [], out: "", buildImage: true, untilEmpty: false, resume: false, director: false };
  const back = checkRun(stage4, CTX, { agentChecks: false });
  assert.equal(back.kind, "agent");
  const stored = checkRun(Z1, CTX);
  assert.deepEqual(checkRun(JSON.parse(JSON.stringify(stored)), CTX, { agentChecks: false }), stored, "a label's JSON reads back as it was");
  for (const spec of RUN_OPTIONS) assert.ok(["agent", "eval", "arena"].some((k) => ofKind(spec, k as RunDescription["kind"])), spec.key);
  assert.deepEqual(runVariables(stored).map((v) => v.name), RUN_OPTIONS.filter((s) => s.variable && (ofKind(s, "eval") || s.sentEmptyFor?.includes("eval"))).map((s) => s.variable));
  assert.ok(evalCatalog().scenarios.length > 50);
});

test("review 5: what the budget line says is true for each agent: the brain's two in the ledger, the others no model", () => {
  const line = (evalAgent: string): string => makeRun(checkRun({ ...Z1, evalAgent }, CTX), 8).money ?? "";
  for (const agent of ["brain", "director"]) assert.match(line(agent), /^Its model calls are recorded in the owner's ledger as an eval's and are not stopped by the budget's limit/);
  for (const agent of ["script", "smoke", "idle"]) assert.match(line(agent), new RegExp(`^The agent ${agent} calls no model\.`));
  // Which agents write the ledger, read from the code: the brain's file uses it.
  const brain = fs.readFileSync(path.join(__dirname, "..", "eval", "agents", "brainAgent.ts"), "utf8");
  assert.match(brain, /ledger/);
});

test("review 11: an origin is checked for the last run too (each later run 512 blocks east)", () => {
  assert.equal(checkRun({ ...Z1, origin: "29999000,0", runs: 2 }, CTX).origin, "29999000,0");
  refused({ ...Z1, origin: "29999900,0", runs: 2 }, /^Origin \(origin\): with 2 runs the last starts at x 30000412, past the world's border/);
  refused({ ...Z1, origin: "29995000,0", runs: 20 }, /^Origin \(origin\): with 20 runs the last starts at x 30004728/);
});
