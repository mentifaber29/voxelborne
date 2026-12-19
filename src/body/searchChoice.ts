// Where the fortress search goes next, at its decision points (5v): the start, the end of a leg, a
// lead weighed against another, a dead end. The search (fortressSearch.ts) lays out its options (the
// open areas it sees, the leads, the compass ways) with images of what the bot sees, and a navigator
// chooses: the brain's (src/brain/navigator.ts), which asks the model with the images, when the
// perception profile allows images; else the default rule here (the most open area that way). The
// owner: "where to go does not follow an algorithm but a feeling; an LLM can judge it better than
// the agent's fallbacks". The body carries the choice out (a walk on the ground, a lava bridge, a
// short tunnel).
import type { Bot } from "mineflayer";
import type { Vec3Like } from "../core/worldState";

export type DecisionWhy = "start" | "leg end" | "leads" | "dead end";
export type WayHow = "walk" | "bridge" | "tunnel";

export interface SearchOption {
  /** "A", "B", ... for places; "heard", "pie" for leads. */
  label: string;
  kind: "area" | "lead";
  /** One line the model reads. */
  text: string;
  /** The compass index of its way (0 north, clockwise by 45). */
  heading: number;
  /** Degrees clockwise from north. */
  bearing: number;
  /** Where to walk to (an area's floor). */
  target?: Vec3Like;
  distance?: number;
  /** Lava on the straight way to it (blocks seen). */
  lava?: number;
  /** 0 to 1: how open the space round it is (openSpace.ts). */
  openness?: number;
  cells?: number;
  /** 9a: 0 to 1: how much of the ground beyond it the search has seen or walked before (searchedGround.ts). */
  searched?: number;
}

export interface DecisionImage {
  /** "north view", "the sketch" ... in the order the model gets them. */
  what: string;
  png: Buffer;
  /** Rendering time, ms. */
  ms: number;
}

export interface DecisionRequest {
  why: DecisionWhy;
  /** The search so far, in a few lines. */
  state: string;
  options: SearchOption[];
  /** The compass way the search would take by its own rule, for the model to weigh. */
  defaultChoice: string;
  images: DecisionImage[];
  /**
   * 9a: the compass ways the model may name: those searched least and the leg's own (all when absent). In the
   * reproduction the model, at dead ends with nothing open in sight, named the way back again and again ("backtrack to
   * the last open place"), north, south, north, over the ground it had just searched.
   */
  ways?: string[];
}

export interface DecisionAnswer {
  /** An option's label, or a compass direction ("north-east"). */
  choice: string;
  how: WayHow;
  reason: string;
}

export interface DecisionOutcome {
  answer: DecisionAnswer | null;
  /** The model's time and tokens for this decision. */
  ms: number;
  inputTokens: number;
  outputTokens: number;
  error?: string;
}

export interface SearchNavigator {
  /**
   * How many images the next decision may carry now (each counts as a model call in the budget), by
   * the rate and count for this task; 0: no decision now (the default rule decides).
   */
  allowance(why: DecisionWhy, now?: number): number;
  choose(request: DecisionRequest, signal: AbortSignal): Promise<DecisionOutcome>;
}

const navigators = new WeakMap<Bot, SearchNavigator>();

/** The brain gives the body its navigator (null takes it back). */
export function setSearchNavigator(bot: Bot, navigator: SearchNavigator | null): void {
  if (navigator) navigators.set(bot, navigator);
  else navigators.delete(bot);
}

export function searchNavigatorOf(bot: Bot): SearchNavigator | null {
  return navigators.get(bot) ?? null;
}

/**
 * The search's way of choosing (5v): "open" (the default) prefers the open caverns and asks the
 * navigator at the decision points; "line" is the search as on the working line before 5v (5q's),
 * with only the record of open space added, for the measured comparison. MC_FORTRESS_SEARCH=line or
 * the option `mode: "line"` sets it.
 */
export type SearchMode = "open" | "line";

/**
 * 13k, the owner (2026-11-28, translated): "take it out entirely, and the Nether search (for structures in
 * general: fortresses, warped forests or bastions) by a fixed algorithm that never searches an area twice and holds a
 * direction, still moving on open ground by preference, but where there is none digging tunnels, building up, building
 * bridges. But keep the function with the screenshots and the LLM in general: I may need that feature elsewhere later."
 * So the Nether search asks no navigator (the model with the views) unless MC_NETHER_NAVIGATOR=model; the navigator, its
 * images and its prompt stay as they were, for that knob and for elsewhere.
 */
export function netherNavigatorWanted(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.MC_NETHER_NAVIGATOR ?? "").trim().toLowerCase() === "model";
}

export function searchMode(option: string | undefined, env: NodeJS.ProcessEnv = process.env): SearchMode {
  const v = (option ?? env.MC_FORTRESS_SEARCH ?? "").trim().toLowerCase();
  return v === "line" ? "line" : "open";
}

const COMPASS_NAMES = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

/** The difference of two bearings in degrees, 0 to 180. */
export function bearingGap(a: number, b: number): number {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return d > 180 ? 360 - d : d;
}

/** 9a: what the ground beyond an area searched before (0 to 1) takes off its score in the default rule: a tie-break (25 turned a near tie away from a fortress). */
export const SEARCHED_RULE_WEIGHT = 10;

/**
 * The default rule, without the model: the area that is best by the numbers (open, big, far enough
 * to see from, near the way wanted, no lava between, 9a: new ground beyond it), or null for the way as
 * it is. `wanted` is the bearing the search would take; `maxGap` how far off it an area may lie.
 */
export function defaultArea(options: readonly SearchOption[], wanted: number, maxGap = 90): SearchOption | null {
  let best: { option: SearchOption; score: number } | null = null;
  for (const o of options) {
    if (o.kind !== "area" || !o.target) continue;
    const gap = bearingGap(o.bearing, wanted);
    if (gap > maxGap) continue;
    const score = (o.openness ?? 0) * 40 + Math.min(o.cells ?? 0, 800) / 40 + Math.min(o.distance ?? 0, 64) / 4 - gap / 6 - Math.min(o.lava ?? 0, 30) - SEARCHED_RULE_WEIGHT * (o.searched ?? 0);
    if (!best || score > best.score) best = { option: o, score };
  }
  return best?.option ?? null;
}

/** Parses the model's choice: an option, a compass way (9a: one of `ways` when given), or nothing it can carry out. */
export function readChoice(answer: DecisionAnswer, options: readonly SearchOption[], ways?: readonly string[]): { option: SearchOption } | { heading: number } | null {
  const c = answer.choice.trim();
  const option = options.find((o) => o.label.toLowerCase() === c.toLowerCase());
  if (option) return { option };
  const name = c.toLowerCase().replace(/[\s_]+/g, "-");
  const index = COMPASS_NAMES.indexOf(name);
  if (index < 0 || (ways && !ways.includes(COMPASS_NAMES[index]))) return null;
  return { heading: index };
}

/** The option's line for the model. */
export function areaText(label: string, o: { distance: number; bearing: number; y: number; feetY: number; cells: number; openness: number; lava: number; boat?: boolean; searched?: number }): string {
  const dir = COMPASS_NAMES[((Math.round(o.bearing / 45) % 8) + 8) % 8];
  const dy = Math.round(o.y - o.feetY);
  const height = dy === 0 ? "at your feet's height" : dy > 0 ? `${dy} above your feet` : `${-dy} below your feet`;
  const lava = o.lava >= 2 ? `, about ${o.lava} blocks of lava on the straight way (a lava bridge)` : "";
  // 5t's boat descent: goTo takes a drop by boat when no walk leads down.
  const boat = o.boat && dy <= -8 ? ", below an edge: down by boat where no walk leads there" : "";
  // 9a: whether the search has been beyond it already.
  const beyond = o.searched === undefined ? "" : `, the ground beyond it ${Math.round(o.searched * 100)} % searched before`;
  return `${label}: open floor ${Math.round(o.distance)} off ${dir} (bearing ${Math.round(o.bearing)}), y ${Math.round(o.y)} (${height}), about ${o.cells} square blocks of it seen, open space round it ${o.openness.toFixed(2)}${lava}${boat}${beyond}`;
}
