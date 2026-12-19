import { CONDITION_SCHEMA_DEFS } from "./plan";
import type { ToolDefinition } from "./llm/types";
import { PLACE_KINDS } from "./memory/store";

/**
 * The tools the model gets. The schemas follow the rules of strict function calling:
 * every property is listed in `required` (optional ones accept null) and no object takes
 * properties beyond those declared.
 */
export const RUN_PROGRAM: ToolDefinition = {
  name: "run_program",
  description:
    "Runs a JavaScript program on the bot: the body of an async function with the globals mc and log. Returns status (ok, error, timeout, interrupted), the returned value, the error with code and line, the logs, what happened meanwhile, the plan's progress and the situation afterwards.",
  parameters: {
    type: "object",
    properties: {
      code: { type: "string", description: "The program. Await every mc action; return a small value." },
      timeout_seconds: {
        type: ["integer", "null"],
        description: "Time limit in seconds, 5 to 600. null for the default of 120."
      }
    },
    required: ["code", "timeout_seconds"],
    additionalProperties: false
  }
};

export const UPDATE_PLAN: ToolDefinition = {
  name: "update_plan",
  description:
    "Stores your plan, replacing the previous one; it is saved on disk and outlasts this context and this process. Steps with a done_when condition are checked against the game: a step you mark done whose condition never held is reported back as not done. A plan needs a stated end: the last step's done_when, or a criterion.",
  parameters: {
    type: "object",
    properties: {
      steps: {
        type: "array",
        description: "All steps in order, 1 to 20.",
        items: {
          type: "object",
          properties: {
            title: { type: "string", description: "What the step achieves, e.g. \"Craft a wooden pickaxe\"." },
            status: { type: "string", enum: ["pending", "in_progress", "done"] },
            done_when: {
              anyOf: [{ $ref: "#/$defs/condition" }, { type: "null" }],
              description: "A condition that holds once the step is done, or null if it cannot be checked."
            },
            note: {
              type: ["string", "null"],
              description: "What was tried on this step and how it went, for a later context, in a few words. null keeps the note it has."
            }
          },
          required: ["title", "status", "done_when", "note"],
          additionalProperties: false
        }
      },
      criterion: {
        type: ["string", "null"],
        description:
          "When the goal cannot be checked by code (explore, make safe, light up): what you will observe that shows it is reached. Required when the last step has no done_when. null keeps the stored one."
      }
    },
    required: ["steps", "criterion"],
    additionalProperties: false,
    $defs: CONDITION_SCHEMA_DEFS
  }
};

export const OBSERVE: ToolDefinition = {
  name: "observe",
  description: "Returns the current situation (position, health, inventory, blocks and entities nearby, events since the last result) without acting.",
  parameters: { type: "object", properties: {}, required: [], additionalProperties: false }
};

export const FINISH: ToolDefinition = {
  name: "finish",
  description:
    "Ends the run and the task. success: true when the goal is reached, false when it cannot be reached. The summary says what was done, and what went wrong and why; it goes into the journal for later tasks.",
  parameters: {
    type: "object",
    properties: {
      success: { type: "boolean" },
      summary: { type: "string", description: "One to three sentences: what was done, what went wrong." },
      criterion_observed: {
        type: ["string", "null"],
        description: "When the plan has a criterion: what you observed that meets it (needed for success true). null otherwise."
      }
    },
    required: ["success", "summary", "criterion_observed"],
    additionalProperties: false
  }
};

const POSITION = CONDITION_SCHEMA_DEFS.position as Record<string, unknown>;

export const SAVE_PLACE: ToolDefinition = {
  name: "save_place",
  description: "Remembers a place across contexts and runs. A place with the same name is replaced.",
  parameters: {
    type: "object",
    properties: {
      name: { type: "string", description: "Short and unique, e.g. \"home\", \"iron cliff\"." },
      kind: { type: "string", enum: [...PLACE_KINDS] },
      position: { anyOf: [POSITION, { type: "null" }], description: "null for where the bot stands." },
      note: { type: ["string", "null"] }
    },
    required: ["name", "kind", "position", "note"],
    additionalProperties: false
  }
};

export const SAVE_NOTE: ToolDefinition = {
  name: "save_note",
  description: "Remembers a fact or lesson under a topic, e.g. topic \"iron\", text \"iron ore in the cliff 40 m east of home, y 70\".",
  parameters: {
    type: "object",
    properties: { topic: { type: "string" }, text: { type: "string" } },
    required: ["topic", "text"],
    additionalProperties: false
  }
};

export const SAVE_HELPER: ToolDefinition = {
  name: "save_helper",
  description:
    "Saves a function that later programs call as helpers.<name>(...). code is a function expression, e.g. async (count) => { ... }; it can use mc, log and other helpers. Saved only if it loads.",
  parameters: {
    type: "object",
    properties: { name: { type: "string" }, description: { type: "string", description: "What it does and its arguments." }, code: { type: "string" } },
    required: ["name", "description", "code"],
    additionalProperties: false
  }
};

export const RECALL: ToolDefinition = {
  name: "recall",
  description: "Searches remembered places, notes, helpers and the journal of earlier tasks by words, e.g. \"iron\" or \"chest base\". Shows helper code too. A knowledge pack named in the query (its name from the memory digest, e.g. \"nether\") comes whole.",
  parameters: {
    type: "object",
    properties: { query: { type: "string" } },
    required: ["query"],
    additionalProperties: false
  }
};

export const MEMORY_TOOLS: ToolDefinition[] = [SAVE_PLACE, SAVE_NOTE, SAVE_HELPER, RECALL];
export const MEMORY_TOOL_NAMES = new Set(MEMORY_TOOLS.map((t) => t.name));

export const TOOLS: ToolDefinition[] = [RUN_PROGRAM, UPDATE_PLAN, OBSERVE, FINISH, ...MEMORY_TOOLS];
