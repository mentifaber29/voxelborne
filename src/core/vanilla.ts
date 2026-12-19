/**
 * MC_VANILLA, the one switch over every aid that a vanilla survival player does not have (the merge
 * of the Windows rounds, the owner, 2026-11-21: "normal behaviour vanilla and only building
 * non-vanilla with a large radius"):
 *
 * - `strict` (the default): everything as a player plays. The build places by look and click with
 *   a player's reach, its materials come from chests or the bot's own work, nothing is given,
 *   teleported, set or filled by a command for the agent.
 * - `build-assist`: the build aids of the Windows rounds may act, and only inside a building or a
 *   settlement task (src/build/goals.ts): BUILD_PLACE=remote (placing from afar by `setblock`),
 *   BUILD_SET_STATE (the exact state by `setblock` after a click), BUILD_SUPPLY=given (`give`), the
 *   put-back of a built block the pathfinder dug through (`clear` and `setblock`), BRAIN_JOIN=parent
 *   (a sub-agent teleported beside its parent), and the planner's admin mode (`npm run admin`,
 *   `npm run up -- --mode admin`: placement by `setblock`/`fill`, an observer in spectator).
 *
 * In an eval run the aids act only in a building scenario (Scenario.building, the bw* ones): every
 * survival, Nether, End and dragon run is vanilla whatever the switch says. The test harness's own
 * commands (a scenario's setup, its arena) are not the agent's and stay as they were.
 */

export type VanillaMode = "strict" | "build-assist";

export const VANILLA_ENV = "MC_VANILLA";

export function vanillaMode(env: NodeJS.ProcessEnv = process.env): VanillaMode {
  const raw = (env[VANILLA_ENV] ?? "").trim().toLowerCase();
  if (raw === "" || raw === "strict") return "strict";
  if (raw === "build-assist") return "build-assist";
  throw new Error(`${VANILLA_ENV} is strict or build-assist, not ${JSON.stringify(env[VANILLA_ENV])}`);
}

/** Where the agent plays: an eval run (its scenario a building one or not) or `npm run agent` (the owner's tasks). */
export type AssistScope = { kind: "eval"; buildingScenario: boolean } | { kind: "cli" };

/**
 * Whether the build aids may act for this agent at all: MC_VANILLA=build-assist, and in an eval only
 * in a building scenario. Inside that, a build gets them only for a building or a settlement task
 * (the build tools' factories, src/build/agentTools.ts).
 */
export function buildAssistAllowed(scope: AssistScope, env: NodeJS.ProcessEnv = process.env): boolean {
  if (vanillaMode(env) !== "build-assist") return false;
  return scope.kind === "cli" || scope.buildingScenario;
}

/** The aids' own settings that a strict run ignores, when they ask for an aid: for a line in the trace. */
export function ignoredAids(env: NodeJS.ProcessEnv = process.env): string[] {
  const set = (k: string): string => (env[k] ?? "").trim().toLowerCase();
  const out: string[] = [];
  if (set("BUILD_PLACE") === "remote") out.push("BUILD_PLACE=remote");
  if (set("BUILD_SUPPLY") === "given") out.push("BUILD_SUPPLY=given");
  if (set("BRAIN_JOIN") === "parent") out.push("BRAIN_JOIN=parent");
  if (["", "on", "1", "true"].includes(set("BUILD_SET_STATE")) && (env.RCON_PASSWORD ?? "").trim()) out.push("BUILD_SET_STATE=on");
  return out;
}

/** Refuses an entry point that is an aid in itself (the admin mode) unless the switch allows it. */
export function requireBuildAssist(what: string, env: NodeJS.ProcessEnv = process.env): void {
  if (vanillaMode(env) === "build-assist") return;
  throw new Error(`${what} places blocks by server command, which a vanilla player cannot: it needs ${VANILLA_ENV}=build-assist (now ${VANILLA_ENV}=${(env[VANILLA_ENV] ?? "").trim() || "unset, strict"})`);
}
