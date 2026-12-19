import type { AgentState } from "./types";

/* The planner's status colours, read for an agent's state: working is the
   colour of a building in the world, waiting the colour of a planned one. One
   palette, so the two views read as one system. */
export function stateColour(state: AgentState, online: boolean): string {
  if (!online && state !== "joining" && state !== "ended") return "var(--danger)";
  switch (state) {
    case "working":
      return "var(--s-applied)";
    case "order":
      return "var(--s-queued)";
    case "joining":
    case "starting":
      return "var(--s-generating)";
    case "idle":
      return "var(--s-planned)";
    case "ended":
      return "var(--s-undone)";
    case "gone":
      return "var(--s-failed)";
  }
}

export function stateText(state: AgentState, online: boolean): string {
  if (!online && state !== "joining" && state !== "ended" && state !== "gone") return `${state}, not in the game`;
  return state === "idle" ? "waiting" : state;
}
