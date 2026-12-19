// The model chooses where the fortress search goes next (5v). At the search's decision points (the
// start, a leg's end, the pie chart's lead weighed against the open areas, a dead end) the body
// (fortressSearch.ts) lays out its options with images of what the bot sees: views from its eyes and
// a top-down sketch of what it has seen. This navigator puts them to the model in a call of its own
// (not the task's conversation: the program runs on meanwhile, and a small request of a few thousand
// tokens answers in seconds), with the nether pack's know-how on reading the views as its
// instructions. Its rate: a decision at most every 20 s; its count by time (9a): at most 16 decisions
// and 48 images at once, refilled at 60 and 150 an hour (5v's 16 and 48 a task were used up in the
// first quarter hour of a search of hours); each image counts as a model call in the budget, as the
// look tool's views do, and the decision's own call as one more. 9a: in the vanilla profile it is on
// in the whole runs (z1) too, without the look tool's images=on (brainBody.ts searchViews).
import type { DecisionAnswer, DecisionOutcome, DecisionRequest, DecisionWhy, SearchNavigator } from "../body/searchChoice";
import type { LlmClient, LlmUsage, ToolDefinition, UserItem } from "./llm/types";
import { shippedPacks } from "./packs/library";

/** At most one decision this often (the start's always). */
export const DECISION_EVERY_MS = 20_000;
/**
 * 9a: the budget by time, not by task (z5d to z5g searched for 2.5 to 3 hours in one task): at most this many
 * decisions and images at once (5v's per task), refilled at so many an hour while the run goes on.
 */
export const DECISIONS_AT_ONCE = 16;
export const IMAGES_AT_ONCE = 48;
export const DECISIONS_PER_HOUR = 60;
export const IMAGES_PER_HOUR = 150;
/** Images a decision asks for: the start four views round and the sketch, later the view ahead and the sketch. */
export const START_IMAGES = 5;
export const LATER_IMAGES = 2;
/** A decision the model has not answered in this time goes to the search's own rule. */
export const DECISION_TIMEOUT_MS = 30_000;

export const CHOOSE: ToolDefinition = {
  name: "choose",
  description: "Where the bot goes next: an option's label, or a compass direction to go on that way.",
  parameters: {
    type: "object",
    properties: {
      choice: { type: "string", description: 'An option\'s label ("A", "B", ..., "pie") or a compass direction ("north", "north-east", ..., "north-west").' },
      how: { type: "string", enum: ["walk", "bridge", "tunnel"], description: "walk: on the ground; bridge: across lava with carried blocks where the ground gives no way; tunnel: straight through the rock, at most 32 blocks." },
      reason: { type: "string", description: "One short sentence: what in the images makes this the way." }
    },
    required: ["choice", "how", "reason"],
    additionalProperties: false
  }
};

const ROLE = [
  "You choose where a Minecraft bot goes next while it searches the Nether for a fortress. The bot walks by itself; you only pick the way at this decision point.",
  "You get the bot's state, its options (open areas it sees, lettered, and leads), and images: views rendered from the bot's eyes and a top-down sketch of all it has seen in this search, in the order the text names them.",
  "Answer with the tool choose: an option's label or a compass direction, how to get there, and one short sentence why."
].join(" ");

/** The nether pack's bullet on reading the views, the navigator's know-how (packs/nether.md). */
export function viewKnowHow(packText: string | undefined): string {
  if (!packText) return "";
  const line = packText.split("\n").find((l) => l.startsWith("- Reading the views"));
  return line ? line.slice(2) : "";
}

export function navigatorSystem(packText?: string): string {
  const knowHow = viewKnowHow(packText ?? shippedPacks().get("nether")?.text);
  return knowHow ? `${ROLE}\n\n${knowHow}` : ROLE;
}

/** The decision's text: the state, the options, the default, what each image is. */
export function decisionText(request: DecisionRequest): string {
  return [
    request.state,
    "Options:",
    ...(request.options.length > 0 ? request.options.map((o) => `- ${o.text}`) : ["- (no open area in sight)"]),
    request.ways
      ? `- or a compass direction not searched yet: ${request.ways.join(", ")} (the other ways lead over ground searched before): on that way.`
      : "- or a compass direction (north, north-east, east, south-east, south, south-west, west, north-west): on that way.",
    `The search's own rule would take: ${request.defaultChoice}.`,
    request.images.length > 0 ? `Images: ${request.images.map((im, i) => `${i + 1} ${im.what}`).join("; ")}.` : "No images this time."
  ].join("\n");
}

/** The model's answer from its tool call, or null. */
export function parseAnswer(args: string): DecisionAnswer | null {
  try {
    const v = JSON.parse(args) as Record<string, unknown>;
    if (typeof v.choice !== "string" || !v.choice.trim()) return null;
    const how = v.how === "bridge" || v.how === "tunnel" ? v.how : "walk";
    return { choice: v.choice.trim(), how, reason: typeof v.reason === "string" ? v.reason : "" };
  } catch {
    return null;
  }
}

export interface NavigatorDeps {
  llm: LlmClient;
  /** The brain's own stop: a decision in flight ends with the run. */
  signal: AbortSignal;
  /** Counts a decision in the run's totals: the call's usage and its images (each a model call). */
  count(usage: LlmUsage, images: number): void;
  trace(type: string, data: Record<string, unknown>): void;
  /** Whether the run's limits are reached: then no decision. */
  limitReached?(): boolean;
  /** The know-how; default the shipped nether pack's bullet. */
  system?: string;
  now?(): number;
}

export class ModelNavigator implements SearchNavigator {
  private last = -Infinity;
  private decisions = 0;
  private images = 0;
  /** 9a: what the budget holds now (decisions, images), and when it was last refilled. */
  private decisionsLeft = DECISIONS_AT_ONCE;
  private imagesLeft = IMAGES_AT_ONCE;
  private refilledAt: number | null = null;
  private readonly system: string;

  constructor(private readonly deps: NavigatorDeps) {
    this.system = deps.system ?? navigatorSystem();
  }

  /** Decisions and images used in this task. */
  used(): { decisions: number; images: number } {
    return { decisions: this.decisions, images: this.images };
  }

  /** 9a: the budget refilled for the time since the last refill, never above what it holds at once. */
  private refill(now: number): void {
    const since = this.refilledAt === null ? 0 : Math.max(0, now - this.refilledAt);
    this.refilledAt = now;
    this.decisionsLeft = Math.min(DECISIONS_AT_ONCE, this.decisionsLeft + (since * DECISIONS_PER_HOUR) / 3_600_000);
    this.imagesLeft = Math.min(IMAGES_AT_ONCE, this.imagesLeft + (since * IMAGES_PER_HOUR) / 3_600_000);
  }

  allowance(why: DecisionWhy, now: number = this.deps.now?.() ?? Date.now()): number {
    if (this.deps.signal.aborted || this.deps.limitReached?.()) return 0;
    this.refill(now);
    if (this.decisionsLeft < 1) return 0;
    if (why !== "start" && now - this.last < DECISION_EVERY_MS) return 0;
    const left = Math.floor(this.imagesLeft);
    if (left <= 0) return 0;
    return Math.min(why === "start" ? START_IMAGES : LATER_IMAGES, left);
  }

  async choose(request: DecisionRequest, signal: AbortSignal): Promise<DecisionOutcome> {
    const started = this.deps.now?.() ?? Date.now();
    this.refill(started);
    this.last = started;
    this.decisions += 1;
    this.images += request.images.length;
    this.decisionsLeft -= 1;
    this.imagesLeft -= request.images.length;
    const text = decisionText(request);
    const user: UserItem = { type: "user", text, images: request.images.map((im) => ({ pngBase64: im.png.toString("base64"), detail: "low" })) };
    const both = AbortSignal.any([signal, this.deps.signal, AbortSignal.timeout(DECISION_TIMEOUT_MS)]);
    try {
      const response = await this.deps.llm.complete({ system: this.system, tools: [CHOOSE], items: [user], signal: both });
      this.deps.count(response.usage, request.images.length);
      const call = response.items.find((i) => i.type === "tool_call" && i.name === "choose");
      const answer = call && call.type === "tool_call" ? parseAnswer(call.arguments) : null;
      const ms = (this.deps.now?.() ?? Date.now()) - started;
      this.deps.trace("brain_navigate", {
        why: request.why,
        n: this.decisions,
        ms,
        usage: response.usage,
        images: request.images.map((im) => ({ what: im.what, renderMs: im.ms, bytes: im.png.length })),
        options: request.options.map((o) => o.text),
        defaultChoice: request.defaultChoice,
        state: request.state,
        answer,
        ...(answer ? {} : { text: response.items.flatMap((i) => (i.type === "assistant_text" ? [i.text] : [])).join("\n").slice(0, 400) })
      });
      // The images themselves, for the record (a few kilobytes each).
      this.deps.trace("brain_navigate_images", { n: this.decisions, images: request.images.map((im) => ({ what: im.what, pngBase64: im.png.toString("base64") })) });
      return { answer, ms, inputTokens: response.usage.inputTokens, outputTokens: response.usage.outputTokens, ...(answer ? {} : { error: "no choose call" }) };
    } catch (error) {
      const ms = (this.deps.now?.() ?? Date.now()) - started;
      const message = error instanceof Error ? error.message : String(error);
      this.deps.trace("brain_navigate", { why: request.why, n: this.decisions, ms, error: message.slice(0, 300) });
      // Not answered: the images went nowhere, so they do not count; the search's own rule decides.
      this.images -= request.images.length;
      this.imagesLeft += request.images.length;
      return { answer: null, ms, inputTokens: 0, outputTokens: 0, error: message.slice(0, 200) };
    }
  }
}
