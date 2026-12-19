import type { NavDecisionView, NavImageView, Vec3 } from "./types";

/**
 * nav1: the fortress search's navigator decisions as the dashboard shows them, read from an agent's
 * trace records as they come (the hub's tap):
 *
 * - `brain_navigate` (src/brain/navigator.ts): why the search asked, the state text, the options, the
 *   search's own default, the model's answer (or the call's error), its usage and the images' names;
 * - `brain_navigate_images`, written right after it with the same `n`: the PNGs, base64. They are held
 *   here for the latest decisions and served by the control service, never put on the stream;
 * - `fortress_search` with the search's line on the decision ("decision (dead end) at x,y,z: ... the
 *   model: B (walk): ..."): what the search made of the answer ("[names nothing]" when it could not
 *   carry it out).
 *
 * Only reading: nothing here changes what the agent sees or does.
 */

/** Decisions kept per agent; the trace file has them all. */
export const DECISIONS_KEPT = 100;
/** Decisions per agent whose images are held (about 60 KB a decision). */
export const IMAGES_KEPT = 30;
/** A text kept at most this long (the state text is a few hundred characters). */
const MAX_TEXT = 3000;

interface Held {
  view: NavDecisionView;
  /** The decision's PNGs by index (null: none came, or not a PNG); null once dropped or before they came. */
  images: Array<Buffer | null> | null;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const str = (v: unknown, max = MAX_TEXT): string | null => (typeof v === "string" && v.trim() ? v.slice(0, max) : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Where the bot stood, from the state text ("The bot stands at -2151,32,325 ..."). */
export function positionOf(state: string | null): Vec3 | null {
  const m = state ? /stands at (-?\d+),\s*(-?\d+),\s*(-?\d+)/.exec(state) : null;
  return m ? { x: Number(m[1]), y: Number(m[2]), z: Number(m[3]) } : null;
}

/** An option's label, the part before its colon ("A", "pie", "heard"). */
export function optionLabel(text: string): string | null {
  const m = /^\s*([^:\s]{1,12})\s*:/.exec(text);
  return m ? m[1] : null;
}

/** The option the answer names, as the search reads it (readChoice: the label, case aside). */
export function chosenOption(choice: string | null, options: readonly string[]): string | null {
  if (!choice) return null;
  const c = choice.trim().toLowerCase();
  for (const text of options) {
    const label = optionLabel(text);
    if (label && label.toLowerCase() === c) return label;
  }
  return null;
}

/** A PNG from the record's base64, or null when it is none. */
export function pngOf(base64: unknown): Buffer | null {
  if (typeof base64 !== "string" || base64.length < 12) return null;
  const png = Buffer.from(base64, "base64");
  return png.length > PNG_SIGNATURE.length && png.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE) ? png : null;
}

function usageOf(v: unknown): NavDecisionView["usage"] {
  if (typeof v !== "object" || v === null) return null;
  const u = v as Record<string, unknown>;
  return { inputTokens: num(u.inputTokens) ?? 0, cachedInputTokens: num(u.cachedInputTokens) ?? 0, outputTokens: num(u.outputTokens) ?? 0 };
}

function answerOf(v: unknown): NavDecisionView["answer"] {
  if (typeof v !== "object" || v === null) return null;
  const a = v as Record<string, unknown>;
  const choice = str(a.choice, 200);
  return choice ? { choice, how: str(a.how, 20) ?? "walk", reason: str(a.reason, 1000) ?? "" } : null;
}

function imagesOf(v: unknown): NavImageView[] {
  if (!Array.isArray(v)) return [];
  return v.map((x) => {
    const o = (typeof x === "object" && x !== null ? x : {}) as Record<string, unknown>;
    return { what: str(o.what, 200) ?? "an image", bytes: num(o.bytes), renderMs: num(o.renderMs), kept: false };
  });
}

const copy = (view: NavDecisionView): NavDecisionView => ({ ...view, options: [...view.options], images: view.images.map((im) => ({ ...im })) });

export class NavDecisions {
  private last = 0;
  private readonly byAgent = new Map<string, Held[]>();

  constructor(private readonly now: () => number = Date.now) {}

  /** One trace record of `agent`: the decision it made or changed, or null when it is none of these. */
  take(agent: string, type: string, data: Record<string, unknown>): NavDecisionView | null {
    if (type === "brain_navigate") return this.decision(agent, data);
    if (type === "brain_navigate_images") return this.pictures(agent, data);
    if (type === "fortress_search") return this.searchLine(agent, data);
    return null;
  }

  private decision(agent: string, data: Record<string, unknown>): NavDecisionView {
    const state = str(data.state);
    const options = Array.isArray(data.options) ? data.options.flatMap((o) => (typeof o === "string" ? [o.slice(0, 1000)] : [])) : [];
    const answer = answerOf(data.answer);
    const view: NavDecisionView = {
      id: ++this.last,
      agent,
      n: num(data.n),
      at: this.now(),
      why: str(data.why, 40) ?? "decision",
      turn: num(data.turn),
      taskId: str(data.taskId, 80),
      position: positionOf(state),
      state,
      options,
      defaultChoice: str(data.defaultChoice, 200),
      answer,
      chosenOption: chosenOption(answer?.choice ?? null, options),
      error: str(data.error, 400),
      text: str(data.text, 1000),
      ms: num(data.ms),
      usage: usageOf(data.usage),
      images: imagesOf(data.images),
      searchLine: null
    };
    const list = this.byAgent.get(agent) ?? [];
    list.push({ view, images: null });
    if (list.length > DECISIONS_KEPT) list.splice(0, list.length - DECISIONS_KEPT);
    this.byAgent.set(agent, list);
    return copy(view);
  }

  /** The images of the agent's latest decision of that `n` that has none yet: they follow it at once, so among the latest two only. */
  private pictures(agent: string, data: Record<string, unknown>): NavDecisionView | null {
    if (!Array.isArray(data.images)) return null;
    const list = this.byAgent.get(agent) ?? [];
    const n = num(data.n);
    const held = list.slice(-2).reverse().find((h) => h.images === null && !h.view.images.some((im) => im.kept) && (n === null || h.view.n === null || h.view.n === n));
    if (!held) return null;
    const pngs = data.images.map((x) => pngOf((x as Record<string, unknown> | null)?.pngBase64));
    const names = data.images.map((x) => str((x as Record<string, unknown> | null)?.what, 200));
    // The decision named its images; the images record names them too (a record from before the
    // names were in brain_navigate, or another count: the images record's).
    if (held.view.images.length !== pngs.length) held.view.images = names.map((what, i) => ({ what: what ?? `image ${i + 1}`, bytes: pngs[i]?.length ?? null, renderMs: null, kept: false }));
    held.images = pngs;
    held.view.images = held.view.images.map((im, i) => ({ ...im, kept: pngs[i] !== null }));
    this.dropOld(list);
    return copy(held.view);
  }

  /** Only the latest IMAGES_KEPT decisions with images keep them. */
  private dropOld(list: Held[]): void {
    let withImages = 0;
    for (let i = list.length - 1; i >= 0; i--) {
      const h = list[i];
      if (h.images === null) continue;
      withImages += 1;
      if (withImages > IMAGES_KEPT) {
        h.images = null;
        h.view.images = h.view.images.map((im) => ({ ...im, kept: false }));
      }
    }
  }

  /**
   * The search's line on a decision: on the agent's latest decision of the same why and place that
   * has none (the search writes its lines once more at a call's end; that copy finds it taken).
   */
  private searchLine(agent: string, data: Record<string, unknown>): NavDecisionView | null {
    const line = str(data.line, 1000);
    const m = line ? /^decision \(([^)]+)\) at (-?\d+),(-?\d+),(-?\d+): /.exec(line) : null;
    if (!line || !m || !(line.includes("the model:") || line.includes("no answer ("))) return null;
    const list = this.byAgent.get(agent) ?? [];
    // The line follows its decision's records: among the latest two only.
    for (const held of list.slice(-2).reverse()) {
      const v = held.view;
      const p = v.position;
      if (v.searchLine !== null || v.why !== m[1]) continue;
      if (p && (p.x !== Number(m[2]) || p.y !== Number(m[3]) || p.z !== Number(m[4]))) continue;
      v.searchLine = line;
      return copy(v);
    }
    return null;
  }

  /** Every agent's decisions, oldest first. */
  all(): NavDecisionView[] {
    return [...this.byAgent.values()].flatMap((list) => list.map((h) => copy(h.view))).sort((a, b) => a.id - b.id);
  }

  /** One agent's decisions, oldest first. */
  of(agent: string): NavDecisionView[] {
    return (this.byAgent.get(agent) ?? []).map((h) => copy(h.view));
  }

  /** A decision's image while it is held, else null. */
  image(agent: string, id: number, index: number): Buffer | null {
    const held = (this.byAgent.get(agent) ?? []).find((h) => h.view.id === id);
    return held?.images?.[index] ?? null;
  }
}
