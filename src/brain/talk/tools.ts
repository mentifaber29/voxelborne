import type { ToolDefinition } from "../llm/types";

/** The tools for talking to players, in every context: a task's, and the one for a line while waiting. */
export const SAY: ToolDefinition = {
  name: "say",
  description:
    "Answers a player in the game's chat: whisper (only they read it) or a public line. One short line, at most 200 characters, plain words, no commands. Say what is true: for where you are and what you do, use the situation, your plan and the queue. Saying you will do something does not do it: a task is take_task, a quick order is order.",
  parameters: {
    type: "object",
    properties: {
      player: { type: "string", description: "The player you answer." },
      text: { type: "string", description: "The line, at most 200 characters." },
      whisper: { type: "boolean", description: "true: only that player reads it (the default way to answer). false: in public chat." }
    },
    required: ["player", "text", "whisper"],
    additionalProperties: false
  }
};

export const TAKE_TASK: ToolDefinition = {
  name: "take_task",
  description:
    "Puts a task an owner gave you into your queue, as `npm run agent -- --add` does, with the owner as who gave it; you report to them when it ends. Only for an owner's own request; for anyone else it is refused. urgent: true only when the owner says it comes first (now, first, urgent); it puts a normal task that runs aside. team: true when the owner gave it to the team rather than to you (\"team\", \"one of you\", \"whoever is free\", or several of your names): it goes on the team's board, and the first agent who is free takes it. When the request is unclear (a kind of thing instead of an item, such as 'something to dig with'; or how many, or where), ask one question with say first and take the task once they answered.",
  parameters: {
    type: "object",
    properties: {
      player: { type: "string", description: "The owner who gave the task." },
      goal: { type: "string", description: "The task in one sentence, as precise as you can make it from what they said, e.g. \"Obtain a stone pickaxe.\" or \"Put 8 cobblestone into a chest next to Steve.\"" },
      urgent: { type: "boolean" },
      team: { type: "boolean", description: "true: for the team's board, not your own queue. false when you have no teammates." }
    },
    required: ["player", "goal", "urgent", "team"],
    additionalProperties: false
  }
};

export const ORDER: ToolDefinition = {
  name: "order",
  description:
    "Carries out an owner's quick order at once, outside the queue: come (walk to them), follow (keep near them until they say stop or a task comes), wait (stop coming or following and stay where you are; also for stop), give (walk to them and hand them items: item and count). A task you work on is set aside for it and goes on afterwards. Only for an owner; for anyone else it is refused.",
  parameters: {
    type: "object",
    properties: {
      player: { type: "string", description: "The owner who gave the order." },
      kind: { type: "string", enum: ["come", "follow", "wait", "give"] },
      item: { type: ["string", "null"], description: "For give: the item id, e.g. \"cobblestone\". null otherwise." },
      count: { type: ["integer", "null"], description: "For give: how many; null for one, or all of it when they asked for all." }
    },
    required: ["player", "kind", "item", "count"],
    additionalProperties: false
  }
};

/**
 * mount1 (docs/phases/mount1.md, src/body/mount.ts): the order with the seat's two kinds. The owner's game of 2026-12-11:
 * in the boat the bot had given them they wrote "I'm in the boat, get in", and the chat model, with no order to get in,
 * gave follow. Offered in ORDER's place to an agent that has owners (Talker.talkTools); an eval run with none keeps ORDER,
 * its requests as before.
 */
export const ORDER_SEAT: ToolDefinition = {
  name: "order",
  description:
    "Carries out an owner's quick order at once, outside the queue: come (walk to them), follow (keep near them until they say stop or a task comes), wait (stop coming or following and stay where you are; also for stop), give (walk to them and hand them items: item and count), mount (get into or onto what they ride, their boat or cart, \"get in\"; or what they name: item is then \"boat\", \"minecart\", \"horse\" or the like), dismount (get out or off what you ride). A task you work on is set aside for it and goes on afterwards. Only for an owner; for anyone else it is refused.",
  parameters: {
    type: "object",
    properties: {
      player: { type: "string", description: "The owner who gave the order." },
      kind: { type: "string", enum: ["come", "follow", "wait", "give", "mount", "dismount"] },
      item: { type: ["string", "null"], description: "For give: the item id, e.g. \"cobblestone\". For mount: what to get into or onto when they name it; null for what they ride themselves. null otherwise." },
      count: { type: ["integer", "null"], description: "For give: how many; null for one, or all of it when they asked for all." }
    },
    required: ["player", "kind", "item", "count"],
    additionalProperties: false
  }
};

/**
 * cancel1 (docs/phases/cancel1.md): the owner's question of 2026-12-11, whether a task can be called off in the game's
 * chat; until then only `npm run agent -- --cancel` and the dashboard could, and "stop" was order wait, which halts coming
 * and following while the task goes on. Offered only to an agent that has owners (Talker.ownTools): an eval run with no
 * owner keeps its tools as before.
 */
export const CANCEL_TASK: ToolDefinition = {
  name: "cancel_task",
  description:
    "Cancels a task on an owner's word, as `npm run agent -- --cancel` does: the task you work on (it stops at once) or one waiting in your queue (by its id). It is dropped for good and never taken up again; saying you will not do it leaves it in the queue. For an owner who calls a task off (cancel it, forget it, drop it, it is not needed any more); not for wait or stop, which only halt coming and following (order wait). Only for an owner; for anyone else it is refused.",
  parameters: {
    type: "object",
    properties: {
      player: { type: "string", description: "The owner who called it off." },
      task: { type: ["string", "null"], description: "The task's id, as the queue in the facts shows it; null for the task you work on now." }
    },
    required: ["player", "task"],
    additionalProperties: false
  }
};

export const SHARE_TASK: ToolDefinition = {
  name: "share_task",
  description:
    "Puts a part of the team task you work on onto the team's board, for a teammate who is free to take; you do the rest yourself. Only while you work a task from the team's board, and only for a piece of the task's own result that takes minutes of its own work a teammate can do at the same time (half of the iron to mine and smelt, a far trip), delivered where the task's result goes, e.g. \"Put 8 iron ingots into the chest at (10, 64, -3).\" Not a second thing of a kind you make anyway (a second pickaxe costs you seconds once you have the table and the stone, a teammate the whole way from nothing), and not materials for your own part (by the time they come you have them yourself). You hear when it is taken and when it ends; check its result in the world before you finish.",
  parameters: {
    type: "object",
    properties: {
      goal: { type: "string", description: "The part, as a task in one sentence: what it delivers and where." }
    },
    required: ["goal"],
    additionalProperties: false
  }
};

/** pvp1 (src/brain/talk/hits.ts, src/body/playerFoe.ts): only for an agent whose body watches players' hits (`npm run agent`). */
export const REGARD_PLAYER: ToolDefinition = {
  name: "regard_player",
  description:
    "Overrules how your body treats one player who hit you. By itself it strikes back once at a hit, and treats a player whose hits come thick (4 within half a minute) as a foe for five minutes: it fights them when they are at hand, as it fights a hostile mob, and runs at low health. foe: a foe from now for minutes (null: 5; at most 30), for a player who plainly means harm or asked you for a fight. friend: no foe any more and the hits forgotten, for a slip, a joke, or after they said sorry. Not needed for your body's own count to hold. Never for an agent.",
  parameters: {
    type: "object",
    properties: {
      player: { type: "string", description: "The player." },
      as: { type: "string", enum: ["foe", "friend"] },
      minutes: { type: ["integer", "null"], description: "For foe: how long, 1 to 30; null for 5. null for friend." }
    },
    required: ["player", "as", "minutes"],
    additionalProperties: false
  }
};

export const TALK_TOOLS: ToolDefinition[] = [SAY, TAKE_TASK, ORDER];
export const TALK_TOOL_NAMES = new Set([...TALK_TOOLS, CANCEL_TASK, SHARE_TASK, REGARD_PLAYER].map((t) => t.name));

/** mount1: "mount" and "dismount" only where ORDER_SEAT is offered (an agent with owners). */
export type OrderKind = "come" | "follow" | "wait" | "give" | "mount" | "dismount";
export interface Order {
  player: string;
  kind: OrderKind;
  item?: string;
  count?: number | "all";
}

/** What the agent does for the talking tools; the loop only passes the calls on. */
export interface TalkHandler {
  /** Lines players said since the model last saw any, as a message for the next turn; null when none. */
  pending(): string | null;
  execute(name: string, args: unknown): Promise<string>;
  /** The talking tools a task's context offers; default TALK_TOOLS. */
  tools?: ToolDefinition[];
  /** chat5: the answer beside the work that is on its way (src/brain/talk/beside.ts), awaited before `pending`; null when none is. */
  settle?(): Promise<void> | null;
}
