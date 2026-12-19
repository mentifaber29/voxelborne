// What an eval or an arena run started from the Control page may name (stage 5 of
// docs/plans/dashboard-control.md): the scenarios of the eval's registry (src/eval/scenarios/), the
// agents of its list (src/eval/agents/), and the arena's levels and drills (src/eval/arena/knobs.ts and
// water.ts), read from the code when the supervisor starts, never from memory. They are closed sets: a
// request names one of them or nothing starts. With each scenario, what it says of itself: its family,
// its limits of time and model calls, whether it is a team's (several bots in one run) or one written
// for sub-agents (scenarios/spawn.ts), whether it is a building scenario, whether a death ends it (19h4: but for one
// the owner allows in the End with no means against the crystals, src/eval/allowedDeath.ts), and the perception it was
// written for.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { AGENTS } from "../eval/agents";
import { DRILLS, LEVELS } from "../eval/arena/knobs";
import { WATER_DRILLS } from "../eval/arena/water";
import type { Scenario } from "../eval/scenario";
import { SCENARIOS } from "../eval/scenarios";
import { SPAWN_SCENARIOS } from "../eval/scenarios/spawn";
import type { EvalAgentView, EvalArenaView, EvalScenarioView } from "./types";

export type { EvalAgentView, EvalArenaView, EvalScenarioView } from "./types";

/** The eval's own default perception (src/eval/runner.ts EVAL_DEFAULT_PERCEPTION; a test holds both the same). */
export const EVAL_DEFAULT_PERCEPTION = "open";
/** The agents whose model the Model card sets (BRAIN_PROVIDER and the rest): the brain's two adapters. */
export const MODEL_AGENTS: readonly string[] = ["brain", "director"];
/** An id as the registry writes them: the supervisor takes no other. */
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** A scenario's family: its id up to the first dash ("z1", "f1", "bw6"). */
export const familyOf = (id: string): string => id.split("-")[0];

function scenarioView(s: Scenario, spawn: ReadonlySet<string>): EvalScenarioView {
  return {
    id: s.id,
    title: s.title,
    family: familyOf(s.id),
    maxSeconds: s.budget.maxSeconds,
    maxCalls: s.budget.maxLlmCalls ?? null,
    maxTokens: s.budget.maxTokens ?? null,
    teamOf: s.team ? 1 + s.team.mates.length : null,
    subAgents: spawn.has(s.id),
    building: s.building === true,
    stopOnDeath: s.stopOnDeath === true,
    survive: s.survive === true,
    perception: typeof s.perception === "string" ? s.perception : null,
    wholeRun: s.freshWorld === true
  };
}

export interface EvalCatalog {
  scenarios: EvalScenarioView[];
  agents: EvalAgentView[];
  /** The arena's levels and drills, each with the scenario `npm run arena -- <name>` runs. */
  arena: EvalArenaView[];
  /** Ids the registry holds more than once (the eval takes the first): named, and only the first is offered. */
  problems: string[];
  /** The eval's code this was read from (evalCodeVersion): a start is refused once the checkout's is another (ctl3's review, point 5). */
  version: string;
}

/** This checkout's root (src/supervisor is two below it). */
const OWN_ROOT = path.resolve(__dirname, "..", "..");

/**
 * The eval's code as it is in a checkout: a hash of every file's path, size and time under src/eval/
 * (the scenarios, their limits, the agents and the arena). The image a start builds is the checkout as
 * it is then, hours after the catalogue was read perhaps: when this differs, what the page says of a
 * scenario may not be what runs.
 */
export function evalCodeVersion(root: string = OWN_ROOT): string {
  const hash = crypto.createHash("sha256");
  const walk = (dir: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      hash.update(`missing ${path.relative(root, dir)}\n`);
      return;
    }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.isFile() && !/\.test\.ts$|\.itest\.ts$/.test(e.name)) {
        const stat = fs.statSync(full);
        hash.update(`${path.relative(root, full)} ${stat.size} ${stat.mtimeMs}\n`);
      }
    }
  };
  walk(path.join(root, "src", "eval"));
  return hash.digest("hex").slice(0, 16);
}

/**
 * The closed sets, from the eval's own registry. A scenario's id is taken only as the registry writes
 * ids; an id twice is named and its first kept (findScenario takes the first too).
 */
export function readEvalCatalog(scenarios: readonly Scenario[] = SCENARIOS): EvalCatalog {
  const spawn = new Set(SPAWN_SCENARIOS.map((s) => s.id));
  const problems: string[] = [];
  const seen = new Set<string>();
  const views: EvalScenarioView[] = [];
  for (const s of scenarios) {
    if (!ID.test(s.id)) {
      problems.push(`a scenario's id is not one the supervisor takes (${s.id.length} characters): left out`);
      continue;
    }
    if (seen.has(s.id)) {
      problems.push(`scenario ${s.id} is in the registry twice: the first is run`);
      continue;
    }
    seen.add(s.id);
    views.push(scenarioView(s, spawn));
  }
  const agents = AGENTS.filter((a) => /^[a-z][a-z0-9-]{0,31}$/.test(a.name)).map((a): EvalAgentView => ({ name: a.name, description: a.description, teams: a.teams === true, model: MODEL_AGENTS.includes(a.name) }));
  const arena: EvalArenaView[] = [
    ...Object.keys(LEVELS).map((name) => ({ name, kind: "level" as const, scenario: `f1-arena-${name}` })),
    ...Object.keys(DRILLS).map((name) => ({ name, kind: "drill" as const, scenario: `f1-drill-${name}` })),
    ...Object.keys(WATER_DRILLS).map((name) => ({ name, kind: "water drill" as const, scenario: `f2-drill-${name}` }))
  ].filter((a) => {
    if (seen.has(a.scenario) && ID.test(a.name)) return true;
    problems.push(`the arena's ${a.kind} ${a.name.slice(0, 40)} has no scenario ${a.scenario.slice(0, 60)} in the registry: left out`);
    return false;
  });
  return { scenarios: views, agents, arena, problems, version: evalCodeVersion() };
}

let cached: EvalCatalog | null = null;

/** The catalogue of this checkout's code, read once (the code does not change under a running supervisor). */
export function evalCatalog(): EvalCatalog {
  cached ??= readEvalCatalog();
  return cached;
}

/** "5 hours", "30 minutes", "90 seconds". */
export function durationText(seconds: number): string {
  if (seconds % 3600 === 0) return `${seconds / 3600} hour${seconds === 3600 ? "" : "s"}`;
  if (seconds >= 3600) return `${(seconds / 3600).toFixed(1)} hours`;
  if (seconds % 60 === 0) return `${seconds / 60} minute${seconds === 60 ? "" : "s"}`;
  return `${seconds} seconds`;
}
