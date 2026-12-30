import { loadBrainConfig } from "./config";
import { llmClient } from "./llm/clients";
import { REASONING_EFFORTS, type ReasoningEffort } from "./llm/openaiClient";
import type { LlmClient } from "./llm/types";
import { RulesRouter, TaskRouter, routerSetting, type TaskRouting } from "./router";

/**
 * The router's own model client (BRAIN_ROUTER_MODEL, BRAIN_ROUTER_REASONING_EFFORT, on
 * BRAIN_PROVIDER as the working model), or null when none is named: then the router asks the
 * working model's client. A small, fast model is enough for it: the call reads one task and names
 * a few groups.
 */
export function routerClient(env: NodeJS.ProcessEnv = process.env): LlmClient | null {
  const model = (env.BRAIN_ROUTER_MODEL ?? "").trim();
  if (!model) return null;
  const effort = (env.BRAIN_ROUTER_REASONING_EFFORT ?? "").trim().toLowerCase();
  if (effort && !(REASONING_EFFORTS as readonly string[]).includes(effort)) throw new Error(`BRAIN_ROUTER_REASONING_EFFORT must be one of ${REASONING_EFFORTS.join(", ")} or empty, got "${effort}"`);
  let config;
  try {
    config = loadBrainConfig(env);
  } catch {
    // no key (a unit test): the working model's client, which says what is missing
    return null;
  }
  return llmClient(config, model, effort ? (effort as ReasoningEffort) : undefined);
}

/**
 * The router of a process: the model's, or the rules' with BRAIN_ROUTER=rules (RulesRouter: the goal's words, no model asked).
 * `working` is the working model's client, asked when no model of the router's own is named; `wrap` puts a client under the
 * owner's budget and names its calls (src/control), as every model client of a process is. Both choose from ROUTER_GROUPS: the
 * tool groups and every task mode (mode13).
 */
export function taskRouterFor(env: NodeJS.ProcessEnv, fallback: "model" | "rules", working: LlmClient, wrap: (client: LlmClient, own: boolean) => LlmClient = (c) => c): TaskRouting & { model: string } {
  if (routerSetting(env, fallback) !== "model") return new RulesRouter();
  const own = routerClient(env);
  return new TaskRouter({ llm: wrap(own ?? working, own !== null), cacheKey: "mc-task-router" });
}
