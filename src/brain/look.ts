import type { ToolDefinition } from "./llm/types";

/**
 * The `look` tool (phase 5g, B.3): images of the bot's own view for the model, in the vanilla
 * profile with `images=on` only. 5g's cost test found an image cheap in money (about 176 input
 * tokens with gpt-6-luna) but slow (seconds of the model's time, up to a second of a CPU core per
 * view) and, for a fortress, no better than findBlocks in sight; so it is off by default, held to a
 * hard rate, and each view counts as one model call in the budget.
 */

export const LOOK: ToolDefinition = {
  name: "look",
  description:
    'An image of what the bot sees, rendered from its eyes (flat colours by block kind, shaded by light, fog toward the view distance, mobs as boxes, dark outlines at edges). direction: "north" | "east" | "south" | "west" | "ahead" for one view (90 degrees wide), or "around" for those four. At most one look per minute and 10 per task; each view counts as a model call in the budget. Use it to find what has no block name to search for, or to see a place as a whole; mc.findBlocks finds named blocks in sight for nothing.',
  parameters: {
    type: "object",
    properties: {
      direction: { type: "string", enum: ["north", "east", "south", "west", "ahead", "around"] },
      pitch: { type: "number", description: "Degrees up (positive) or down (negative) from level, -60 to 60; 0 looks level." }
    },
    required: ["direction", "pitch"],
    additionalProperties: false
  }
};

/** At most one look this often, and this many in one task. */
export const LOOK_EVERY_MS = 60_000;
export const LOOKS_PER_TASK = 10;

/** What the loop needs of the body to look. */
export interface Looker {
  /** One view: mineflayer's yaw (null: where the bot looks now) and pitch, in radians. 5v: may render in slices (a promise), the event loop let run between. */
  view(yaw: number | null, pitch: number): { png: Buffer; ms: number } | Promise<{ png: Buffer; ms: number }>;
}

const YAWS: Record<string, number> = { north: 0, east: -Math.PI / 2, south: Math.PI, west: Math.PI / 2 };

export interface LookState {
  last: number;
  count: number;
}

export interface LookOutcome {
  output: string;
  images?: Array<{ pngBase64: string; detail: "low" }>;
  /** Views rendered: each is one model call in the budget. */
  views: number;
}

export async function look(looker: Looker, args: unknown, state: LookState, now: number = Date.now()): Promise<LookOutcome> {
  const a = (typeof args === "object" && args !== null ? args : {}) as { direction?: unknown; pitch?: unknown };
  const direction = typeof a.direction === "string" ? a.direction : "";
  if (!["north", "east", "south", "west", "ahead", "around"].includes(direction)) return { output: 'error: look needs direction "north", "east", "south", "west", "ahead" or "around".', views: 0 };
  if (state.count >= LOOKS_PER_TASK) return { output: `error: look's limit of ${LOOKS_PER_TASK} per task is used up.`, views: 0 };
  const wait = state.last + LOOK_EVERY_MS - now;
  if (wait > 0) return { output: `error: look again in ${Math.ceil(wait / 1000)} s (at most one look per minute).`, views: 0 };
  const pitchDeg = typeof a.pitch === "number" && Number.isFinite(a.pitch) ? Math.max(-60, Math.min(60, a.pitch)) : 0;
  const pitch = (pitchDeg * Math.PI) / 180;
  const directions = direction === "around" ? ["north", "east", "south", "west"] : [direction];
  const images: Array<{ pngBase64: string; detail: "low" }> = [];
  const lines: string[] = [];
  for (const d of directions) {
    const view = await looker.view(d === "ahead" ? null : YAWS[d], pitch);
    images.push({ pngBase64: view.png.toString("base64"), detail: "low" });
    lines.push(`${d} (${view.ms} ms)`);
  }
  state.last = now;
  state.count += 1;
  return { output: `The view${images.length > 1 ? "s, in this order" : ""}: ${lines.join(", ")}; pitch ${pitchDeg}. ${LOOKS_PER_TASK - state.count} looks left in this task.`, images, views: images.length };
}
