// The model decides what a full inventory throws out (8j; src/body/roomChoice.ts says why). The body asks when a
// gathering wants a slot; this advisor puts the question to the model in a short call of its own (not the task's
// conversation: the program waits a few seconds meanwhile), as the fortress search's navigator does (5v,
// navigator.ts): the task's goal, its plan and the step it is on, what the call in flight gathers, the inventory slot by
// slot, what the body keeps carried by itself and the kit lines of the packs read for the task. It answers with a tool
// call: the items and how many, only what it is sure the task does not need; it may name nothing. The call counts in the
// run's totals as one model call.
import type { RoomAdvisor, RoomAnswer, RoomOutcome, RoomRequest } from "../body/roomChoice";
import type { LlmClient, LlmUsage, ToolDefinition, UserItem } from "./llm/types";
import { shippedPacks } from "./packs/library";

/** At most this many requests in a task (a full inventory that stays full asks again only for new things carried). */
export const ROOM_CALLS_PER_TASK = 40;
/**
 * 20f2 (docs/phases/20f2.md), the owner's word of 2026-12-04 (translated): "the lock on model requests must not set
 * the throwing out aside either, it should always make a throw-out request; why is there a limit of 40 model requests at all?
 * It shall go." The cap came with 8j (2026-11-23) as pacing only, beside one request at a time, 8j's pause after "nothing to
 * spare" and the chore's 60 s between programs: a bound on the model calls and the waits of a task whose inventory stays full.
 * 10l (z10a-s5) let a pearl, a rod or an eye past it. In the z20 batch it bit in three of seven runs: z20d-s5 (used up about
 * 270.8 min; 113 needs refused from 286.5 to 499.8, among them the craft's room, the leg's logs and 420.9's between programs),
 * z20a-s1 (240 refused from 167.3), z20c-s3, the win (509 refused from 225.4); no request of the batch failed. What it guarded against, a
 * request asked again and again with nothing coming of it, is left to makeRoom.ts's own pacing (one at a time, 8j's pause, the
 * chore's 60 s, 10l's thrown items) and, for a request that got no answer, makeRoom.ts's guard against asking twice for the
 * same item within a minute (makeRoomKnobs.again). ROOM_UNCAPPED=off: the line, the cap of 40 a task.
 */
export const roomAdvisorKnobs = {
  uncapped: (process.env.ROOM_UNCAPPED ?? "on").trim().toLowerCase() !== "off"
};
/** A request the model has not answered in this time makes no room. */
export const ROOM_ANSWER_MS = 20_000;
/** At most this many kit lines from the packs, each at most this long. */
const PACK_LINES = 8;
const PACK_LINE_CHARS = 260;

export const THROW_OUT: ToolDefinition = {
  name: "throw_out",
  description: "What the bot throws out of its inventory now to make room: items and how many of each. An empty list keeps everything.",
  parameters: {
    type: "object",
    properties: {
      items: {
        type: "array",
        description: "The items to throw out, each with how many (a slot is freed only when its whole stack goes). Empty when nothing is surely unneeded.",
        items: {
          type: "object",
          properties: {
            item: { type: "string", description: 'The item name as listed, e.g. "raw_copper".' },
            count: { type: "integer", description: "How many of it to throw out (its whole count for all of it)." }
          },
          required: ["item", "count"],
          additionalProperties: false
        }
      },
      reason: { type: "string", description: "One short sentence: why these can go, or why nothing can." }
    },
    required: ["items", "reason"],
    additionalProperties: false
  }
};

export const ROOM_SYSTEM = [
  "You decide what a Minecraft bot throws out of its full inventory so that what it is gathering now fits.",
  "You get the task's goal, its plan and the step it is on, what the bot is gathering right now, its inventory slot by slot, what it wears, the base kit the bot always carries, and kit lines of the knowledge packs read for the task.",
  "An item is not needed when neither the goal, nor a step of the plan, nor the base kit, nor the packs' kit lines use it; throw out only such items, and only where you are sure. Never throw out what is being gathered, what the goal asks for, or anything the base kit names: the body keeps the base kit carried for every task (the doors for air under water, the wood, the second pickaxe, the shields, boats, bucket, food and coal), and what of it is thrown out it would only have to make again.",
  "Without a free slot the bot leaves what it gathers lying, so free the slots wanted when that many stacks are surely not needed, fewer or none only when there are not that many. A slot is freed only when its whole stack goes.",
  "Answer with the tool throw_out: the items and how many of each, and one short sentence why. When nothing is surely unneeded, answer with no items."
].join(" ");

/** What the brain knows of the task when the body asks. */
export interface RoomContext {
  goal: string;
  /** The plan's steps with their status, in a few lines; "" when there is none. */
  plan: string;
  /** The step the programs work on now, or null. */
  step: string | null;
  /** The packs read for this task (their ids). */
  packs: string[];
}

/** The bullet lines of a pack that say what to carry or what belongs in a kit, clipped. */
export function packKitLines(text: string): string[] {
  return text
    .split("\n")
    .filter((l) => l.startsWith("- ") && /\b(carry|carried|carries|kit)\b/i.test(l))
    .map((l) => (l.length > PACK_LINE_CHARS ? `${l.slice(0, PACK_LINE_CHARS - 3).trimEnd()}...` : l));
}

/** The request's text: the task, what asks for room, the inventory, the kit. */
export function roomText(request: RoomRequest, context: RoomContext, packText: (id: string) => string | undefined = (id) => shippedPacks().get(id)?.text): string {
  const worn = Object.entries(request.worn).flatMap(([slot, name]) => (name ? [`${slot} ${name}`] : []));
  const packLines: string[] = [];
  for (const id of context.packs) {
    const text = packText(id);
    if (!text) continue;
    for (const line of packKitLines(text)) if (packLines.length < PACK_LINES) packLines.push(`${line} (pack ${id})`);
  }
  return [
    `Goal of the task: ${context.goal}`,
    context.step ? `The step it is on: ${context.step}` : "The step it is on: none set",
    ...(context.plan ? [`The plan:\n${context.plan}`] : []),
    `Asking for room: ${request.asking}${request.wanted.length > 0 ? `; it is gathering ${request.wanted.join(", ")}` : ""}.`,
    ...(request.must ? [`${request.wanted.join(", ") || "This item"} must be picked up whatever it costs (the task cannot do without it): free at least one slot, naming at least one whole stack, the least needed one, even if it is of some use.`] : []),
    "The base kit the bot always carries, for every task (the body's rules; keep all of it):",
    ...request.kit.map((k) => `- ${k}`),
    // dia1, part two (makeRoom.ts requestOf, roomReserves.ts reserveWords): the reserves the body keeps, wanted and carried.
    ...(request.reserves ? [request.reserves.head, ...request.reserves.lines.map((l) => `- ${l}`)] : []),
    ...(packLines.length > 0 ? ["From the packs read for this task:", ...packLines] : []),
    `Free slots: ${request.free} of 36; wanted free: ${request.slotsWanted}. Dimension: ${request.dimension}.`,
    `Inventory, slot by slot: ${request.slots.map((s) => `${s.name} ${s.count}${s.uses ? ` (uses ${s.uses})` : ""}`).join("; ") || "nothing"}.`,
    `Worn: ${worn.length > 0 ? worn.join(", ") : "nothing"}.`
  ].join("\n");
}

/** The model's answer from its tool call, or null. */
export function parseRoomAnswer(args: string): RoomAnswer | null {
  try {
    const v = JSON.parse(args) as Record<string, unknown>;
    if (!Array.isArray(v.items)) return null;
    const items: RoomAnswer["items"] = [];
    for (const raw of v.items) {
      if (!raw || typeof raw !== "object") continue;
      const { item, count } = raw as Record<string, unknown>;
      if (typeof item !== "string" || !item.trim()) continue;
      const n = typeof count === "number" ? count : typeof count === "string" ? Number(count) : NaN;
      if (!Number.isFinite(n) || n <= 0) continue;
      items.push({ item: item.trim().replace(/^minecraft:/, ""), count: Math.floor(n) });
    }
    return { items, reason: typeof v.reason === "string" ? v.reason.trim() : "" };
  } catch {
    return null;
  }
}

export interface RoomAdvisorDeps {
  llm: LlmClient;
  /** The brain's own stop: a request in flight ends with the run. */
  signal: AbortSignal;
  /** What the brain knows of the task now. */
  context(): RoomContext;
  /** Counts a request in the run's totals. */
  count(usage: LlmUsage): void;
  trace(type: string, data: Record<string, unknown>): void;
  /** Whether the run's limits are reached: then no request. */
  limitReached?(): boolean;
  now?(): number;
}

export class ModelRoomAdvisor implements RoomAdvisor {
  private calls = 0;

  constructor(private readonly deps: RoomAdvisorDeps) {}

  used(): number {
    return this.calls;
  }

  /** 8t: the goal and the step the programs work on now: an answer asked ahead holds only while they are the same. */
  stamp(): string {
    const { goal, step } = this.deps.context();
    return `${goal}\n${step ?? "no step"}`;
  }

  async advise(request: RoomRequest, signal: AbortSignal): Promise<RoomOutcome> {
    const now = (): number => this.deps.now?.() ?? Date.now();
    if (this.deps.signal.aborted || this.deps.limitReached?.()) return { answer: null, ms: 0, inputTokens: 0, outputTokens: 0, error: "the run's limits" };
    // 10l: never for an item a pickup must not leave (a pearl, a rod, an eye: request.must): z10a-s5 had used its 40 on
    // junk it picked up again, and a pearl lay.
    // 20f2: no cap (roomAdvisorKnobs.uncapped); the line's 40 a task with it off.
    if (!roomAdvisorKnobs.uncapped && this.calls >= ROOM_CALLS_PER_TASK && !request.must) return { answer: null, ms: 0, inputTokens: 0, outputTokens: 0, error: `the task's ${ROOM_CALLS_PER_TASK} requests for room are used up` };
    this.calls += 1;
    const started = now();
    const context = this.deps.context();
    const text = roomText(request, context);
    const user: UserItem = { type: "user", text };
    const both = AbortSignal.any([signal, this.deps.signal, AbortSignal.timeout(ROOM_ANSWER_MS)]);
    try {
      const response = await this.deps.llm.complete({ system: ROOM_SYSTEM, tools: [THROW_OUT], items: [user], signal: both });
      this.deps.count(response.usage);
      const call = response.items.find((i) => i.type === "tool_call" && i.name === "throw_out");
      const answer = call && call.type === "tool_call" ? parseRoomAnswer(call.arguments) : null;
      const ms = now() - started;
      this.deps.trace("brain_room", {
        n: this.calls,
        ms,
        usage: response.usage,
        asking: request.asking,
        wanted: request.wanted,
        free: request.free,
        slotsWanted: request.slotsWanted,
        step: context.step,
        chars: text.length,
        answer,
        ...(answer ? {} : { text: response.items.flatMap((i) => (i.type === "assistant_text" ? [i.text] : [])).join("\n").slice(0, 400) })
      });
      return { answer, ms, inputTokens: response.usage.inputTokens, outputTokens: response.usage.outputTokens, ...(answer ? {} : { error: "no throw_out call" }) };
    } catch (error) {
      const ms = now() - started;
      const message = error instanceof Error ? error.message : String(error);
      this.deps.trace("brain_room", { n: this.calls, ms, asking: request.asking, error: message.slice(0, 300) });
      return { answer: null, ms, inputTokens: 0, outputTokens: 0, error: message.slice(0, 200) };
    }
  }
}
