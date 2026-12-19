import type { AgentAdapter } from "./agent";
import { brainAgent, directorAgent } from "./brainAgent";
import { idleAgent } from "./idleAgent";
import { scriptAgent } from "./scriptAgent";
import { smokeAgent } from "./smokeAgent";

export const AGENTS: AgentAdapter[] = [brainAgent, directorAgent, scriptAgent, smokeAgent, idleAgent];

export function findAgent(name: string): AgentAdapter | undefined {
  return AGENTS.find((a) => a.name === name);
}
