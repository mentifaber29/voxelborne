/* The overlay's state and reducer, taken as they are from the agent's own source
   (src/overlay/state.ts at the repository root): the same function folds a live
   stream here, a trace file in the replay, and later the trace a video renderer
   reads. That file is Node-free on purpose, so it is bundled into this page. */
export {
  activeReflexes,
  applyRecord,
  chatShown,
  emptyOverlay,
  OverlayTimeline,
  reflexKind,
  reflexLabel,
  sinceText,
  skillLine,
} from "../../../../src/overlay/state";
export type { OverlayItem, OverlayRecord, OverlayReflex, OverlayState, TraceClock } from "../../../../src/overlay/state";

import { applyRecord, emptyOverlay, type OverlayState } from "../../../../src/overlay/state";
import type { AgentView, TraceEventView } from "../agents/types";

/**
 * The overlay of each agent of a live process: the hub's snapshot in its view, the streamed
 * records after it on top. A record at or before the snapshot's seq is in it already.
 */
export class LiveOverlays {
  private states: Record<string, OverlayState> = {};

  /** An agent's view from the stream or the state: its overlay, when newer than the one here. */
  takeView(view: AgentView): boolean {
    const mine = this.states[view.name];
    if (!view.overlay) return false;
    if (mine && mine.seq > view.overlay.seq) return false;
    this.states[view.name] = view.overlay;
    return true;
  }

  /** One streamed record: applied when it came after the agent's state here. */
  takeRecord(event: TraceEventView): boolean {
    const before = this.states[event.agent] ?? emptyOverlay();
    if (event.seq <= before.seq) return false;
    const after = applyRecord(before, { ...event.data, t: event.at, type: event.type }, event.seq);
    if (after === before) return false;
    this.states[event.agent] = after;
    return true;
  }

  of(name: string | null): OverlayState | null {
    return name ? (this.states[name] ?? null) : null;
  }

  clear(): void {
    this.states = {};
  }

  snapshot(): Record<string, OverlayState> {
    return { ...this.states };
  }
}

/** Where the item icons come from: the control service of this page (the owner's client jar). */
export const ICONS = "/control";
