import { NO_USAGE, type AgentAdapter, type AgentFinish } from "./agent";

/** Does nothing. Every scenario should time out with it; checks the harness's failure path. */
export const idleAgent: AgentAdapter = {
  name: "idle",
  selfTest: true,
  description: "Stands still. Harness self-test for the failure path.",
  async start() {
    return {
      finished: new Promise<AgentFinish>(() => undefined),
      stop: async () => undefined,
      usage: () => NO_USAGE
    };
  }
};
