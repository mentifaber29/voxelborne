import { loadBrainConfig } from "../config";
import { llmClient } from "../llm/clients";
import type { LlmClient } from "../llm/types";

/**
 * The planning step's own model client (BRAIN_PLANNER_MODEL, BRAIN_PLANNER_REASONING_EFFORT, on
 * BRAIN_PROVIDER as the working model, llm1), or null when it is the working model with the same
 * effort: then the hive uses the root's client.
 */
export function plannerClient(env: NodeJS.ProcessEnv = process.env): LlmClient | null {
  let config;
  try {
    config = loadBrainConfig(env);
  } catch {
    // no key (a unit test): the working model's client, which says what is missing
    return null;
  }
  if (config.plannerModel === config.model && config.plannerReasoningEffort === config.reasoningEffort) return null;
  return llmClient(config, config.plannerModel, config.plannerReasoningEffort);
}
