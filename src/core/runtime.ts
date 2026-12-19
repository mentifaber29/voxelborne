import fs from "node:fs";

/**
 * sw2 (the owner's word of 2026-12-08): where the agent runs. The model writes programs that the
 * agent runs (src/body/program.ts), and the sandbox they run in is no security boundary (AGENTS.md,
 * section 9). So the agent's place is a container, the box, and that is the default:
 *
 * - docker: `npm run up` starts the agent in the box (compose.agent.yaml). Without Docker it says
 *   so in red and starts nothing: it never falls back to the PC by itself.
 * - node: the agent is a plain Node process on this PC, with the user's own rights. Only after it
 *   was set by hand (AGENT_RUNTIME=node in .env), so that nobody runs an agent on their PC without
 *   having meant to.
 *
 * `npm run agent` on the PC keeps to it too: with docker it is refused, with the way into the box
 * named. Inside the box the setting is not asked: that is where docker means.
 *
 * Only the agent of `npm run agent` and `npm run up`. An eval run, the tests and the series files
 * are a developer's own commands (an eval in the box: `npm run box -- npm run eval`).
 */
export const RUNTIME_ENV = "AGENT_RUNTIME";

export type AgentRuntime = "docker" | "node";

/** AGENT_RUNTIME read: docker (also unset) or node. A wrong value stops the start. */
export function agentRuntime(env: Record<string, string | undefined> = process.env): AgentRuntime {
  const raw = (env[RUNTIME_ENV] ?? "").trim().toLowerCase() || "docker";
  if (raw !== "docker" && raw !== "node") throw new Error(`${RUNTIME_ENV} must be docker or node, got "${raw}"`);
  return raw;
}

/** What compose.agent.yaml sets in every container of the box. */
export const IN_BOX_ENV = "AGENT_IN_BOX";

/** Whether this process is in a container: the box's own mark, or Docker's file in any other. */
export function inContainer(env: Record<string, string | undefined> = process.env, exists: (file: string) => boolean = fs.existsSync): boolean {
  return (env[IN_BOX_ENV] ?? "").trim() === "1" || exists("/.dockerenv");
}

export const NODE_HOW = `set ${RUNTIME_ENV}=node in .env`;

/**
 * Why `npm run agent` does not start an agent here, or null when it may: on the PC only with
 * AGENT_RUNTIME=node. The words are for the console, in red.
 */
export function nodeRefusal(env: Record<string, string | undefined> = process.env, exists: (file: string) => boolean = fs.existsSync): string | null {
  if (inContainer(env, exists) || agentRuntime(env) === "node") return null;
  return [
    `The agent is not started on this PC: ${RUNTIME_ENV} is docker (the default), and this is no container.`,
    `The agent runs programs that the model writes. In the box they run in a container that sees only the project's own folders; as a plain Node process they run with your own rights on this PC.`,
    `  In the box:   npm run up                       (everything with one command), or`,
    `                npm run box:up, then npm run box -- npm run agent -- <the same arguments>`,
    `  On this PC:   ${NODE_HOW}, then the same command again.`
  ].join("\n");
}

/** Why Docker cannot be used, as `npm run up` says it in red when the agent's place is the box. */
export function dockerMissing(why: string): string {
  return [
    `The agent was not started: ${RUNTIME_ENV} is docker (the default), and Docker does not answer (${why}).`,
    `Start Docker (Docker Desktop) and run the command again. Nothing was started on this PC instead.`,
    `To run the agent as a plain Node process, where the programs the model writes run with your own rights on this PC: ${NODE_HOW}.`
  ].join("\n");
}
