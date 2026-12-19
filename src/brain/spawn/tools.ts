import type { ToolDefinition } from "../llm/types";

/**
 * The tools of phase 5h's sub-agents, offered only with BRAIN_MULTIAGENT=on. The schemas follow
 * strict function calling, as src/brain/tools.ts: every property required, null for "none".
 */
/** Round 1's free spawn; not offered since round 2 (plan_split starts the sub-agents of a plan). */
export const SPAWN_AGENT: ToolDefinition = {
  name: "spawn_agent",
  description:
    "Starts a sub-agent for a part of your task: another bot joins the game under a name of its own, as a new player does (at the world spawn, with nothing; it walks to where it is needed), and works on that part by itself with its own plan while you go on with yours. It reports to you when it ends (you read it before your next turn, or with wait_agents), and you can message it. Worth it only for a part that takes many minutes of its own work, can be done at the same time as yours, and needs nothing of your setup: the food while you mine the iron. Not for a second thing of a kind you make anyway (it pays the whole way from nothing, logs and tools first, for something that costs you seconds once you have the setup), and not for materials you need soon (by the time it brings them you have them yourself). Give the goal as precisely as an owner gives a task: what it delivers, how many, and where (a chest at a position, or to you). Returns once it is in the game, with its name and where it is.",
  parameters: {
    type: "object",
    properties: {
      goal: { type: "string", description: "Its task in one sentence, e.g. \"Put 8 cooked beef into the chest at (12, 64, -3).\"" },
      plan: { type: ["string", "null"], description: "Your plan for it in a few short steps, or null to leave its plan to it." }
    },
    required: ["goal", "plan"],
    additionalProperties: false
  }
};

/**
 * Round 2: the way to sub-agents. The planning step (a larger model, BRAIN_PLANNER_MODEL) decides one
 * agent or a split, code holds it to the rules and the pool, and starts the sub-agents of the split.
 */
export const PLAN_SPLIT: ToolDefinition = {
  name: "plan_split",
  description:
    "Asks the planning step whether your task is split among sub-agents, and how. Only for a large task: one that would take you alone 20 minutes or more and has parts that each take many minutes and need nothing of each other (blaze rods at a fortress and ender pearls in a warped forest), not a task whose parts share one setup (tools and the things made with them, a second thing of a kind you make anyway; such splits were measured slower or no faster, at 2 to 4 times the cost). Also when an owner asked for several agents (\"use 3 agents\"). Call it before you start; it returns one agent (do it all yourself) or a split: the sub-agents for the other parts are started at once (each joins at the world spawn with nothing and comes to its work), and you get your own part and what to hand over. It costs a call of a larger model: never for a small task, and at most twice per task.",
  parameters: {
    type: "object",
    properties: {
      reason: { type: "string", description: "Why the task is large: its parts, how long each takes, why they are independent." },
      expected_minutes: { type: ["integer", "null"], description: "How many minutes you would need alone, or null." }
    },
    required: ["reason", "expected_minutes"],
    additionalProperties: false
  }
};

export const MESSAGE_AGENT: ToolDefinition = {
  name: "message_agent",
  description:
    "Sends a message to a sub-agent of yours, or to your parent (the agent that spawned you; \"parent\" works as its name): a question, an answer, a change to its part (another place to deliver, enough already, come to me). A sub-agent of yours reads it once the program it runs ends, or at once with now: true, which stops that program (for a change to its part, not for news: a stopped smelt or dig loses its work); your parent reads yours at its next turn or in its wait. Players are not reached this way: answer them with say.",
  parameters: {
    type: "object",
    properties: {
      agent: { type: "string", description: "The sub-agent's name, or your parent's (or \"parent\")." },
      text: { type: "string", description: "The message, plain words." },
      now: { type: ["boolean", "null"], description: "To a sub-agent: true stops the program it runs so that it reads this at once (its part changes); null or false: it reads it when that program ends. Ignored for your parent." }
    },
    required: ["agent", "text", "now"],
    additionalProperties: false
  }
};

export const WAIT_AGENTS: ToolDefinition = {
  name: "wait_agents",
  description:
    "Waits, without acting, until a sub-agent of yours ends, writes or dies (a sub-agent: until your parent writes), or the time is up; returns what came, and what each sub-agent still working does, where it is and what it carries. Only when there is nothing you can do: when your own part is done and theirs are not, work on an open part yourself (the same thing, in an area of your own away from theirs) and look at their news between your programs; or when you wait for an answer. After a few minutes with no program of yours, a wait for sub-agents is held back once with what is open (called again, it waits); a sub-agent shown stuck twice in a row is not waited for until you have run a program (take its part over, hand it what it lacks, or close it). A player's line ends the wait early.",
  parameters: {
    type: "object",
    properties: {
      agents: { type: ["array", "null"], items: { type: "string" }, description: "Only news from these sub-agents ends the wait; null for any." },
      timeout_seconds: { type: ["integer", "null"], description: "At most this long, 5 to 600; null for 120." }
    },
    required: ["agents", "timeout_seconds"],
    additionalProperties: false
  }
};

export const CLOSE_AGENT: ToolDefinition = {
  name: "close_agent",
  description:
    "Ends a sub-agent of yours now: its task is cancelled and it leaves the game, what it carries put into a chest beside it (have it deliver first), and its own sub-agents end with it. Returns once it is gone, with where it was and what it carried.",
  parameters: {
    type: "object",
    properties: {
      agent: { type: "string", description: "The sub-agent's name." },
      reason: { type: "string", description: "Why, in a few words; it goes into its journal." }
    },
    required: ["agent", "reason"],
    additionalProperties: false
  }
};

/** 12d: close_agent without the hand-over chest (an eval run, HiveOptions.handOver off): its words as before 12d. */
export const CLOSE_AGENT_NO_HAND_OVER: ToolDefinition = {
  ...CLOSE_AGENT,
  description:
    "Ends a sub-agent of yours now: its task is cancelled and it leaves the game, with what it carries (have it deliver first), and its own sub-agents end with it. Returns once it is gone, with where it was and what it carried."
};

export const LIST_AGENTS: ToolDefinition = {
  name: "list_agents",
  description: "Your sub-agents and theirs: what each does (its plan step), where it is, its health and what it carries; the ones that ended and how; the limits and what is used of them.",
  parameters: { type: "object", properties: {}, required: [], additionalProperties: false }
};

/**
 * For an agent that may still spawn. Round 2: plan_split instead of spawn_agent, so that a split
 * comes only from the planning step (round 1's free spawn split a 9-minute task at 2 to 4 times the
 * tokens for no time saved).
 */
export const SPAWN_TOOLS: ToolDefinition[] = [PLAN_SPLIT, MESSAGE_AGENT, WAIT_AGENTS, CLOSE_AGENT, LIST_AGENTS];
/** 12d: the same without the hand-over chest (an eval run): close_agent's words as before 12d. */
export const SPAWN_TOOLS_NO_HAND_OVER: ToolDefinition[] = [PLAN_SPLIT, MESSAGE_AGENT, WAIT_AGENTS, CLOSE_AGENT_NO_HAND_OVER, LIST_AGENTS];
/** 12d: the spawn tools for a hive with or without the hand-over chest (HiveOptions.handOver). */
export function spawnTools(handOver: boolean): ToolDefinition[] {
  return handOver ? SPAWN_TOOLS : SPAWN_TOOLS_NO_HAND_OVER;
}
/** For a sub-agent at the deepest level: it can only talk with its parent. */
export const DEEPEST_TOOLS: ToolDefinition[] = [MESSAGE_AGENT, WAIT_AGENTS];
