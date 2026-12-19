// Round mem1 (docs/phases/mem1.md), the owner's game of 2026-12-08: "he had just killed me but apparently didn't know
// it anymore afterwards". The body had fought the owner as a foe (pvp1: "defend: attacked by player ...; killed
// player") and the server had written "<the owner's player> was slain by Dieter"; half a minute later the agent answered
// "No, I didn't kill you". A chat message held the talk with that player and the facts (where it is, what
// it carries, its task, the queue), and nothing of what happened: what its body did by itself (a fight, a flight, a
// meal, a death) and what the server wrote reach a task's turn with a program's result, never a chat turn.
//
// Here: the last things that happened, kept by the agent from its body's events, as lines for the facts of a chat
// message, each with how long ago. Also what the tasks that ended lately came to (agent.ts: their summaries, and the
// journal's entries after a start).
import type { BodyEvent } from "../../body/events";
import type { BrainBody } from "../brainBody";

/** How far back the facts go, how many lines, and how long a line may be. */
export const LATELY = { withinMs: 15 * 60_000, lines: 14, clip: 260 };

const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max)}...` : text);

/** "40 s ago", "3 min ago", "2 h ago". */
export function ago(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 90) return `${s} s ago`;
  if (s < 90 * 60) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}

/** What an event is to the agent's memory of the last minutes, or null when it is none of it (a hurt, a spoken line: the talk has those). */
export function latelyLine(e: BodyEvent): string | null {
  switch (e.type) {
    case "reflex":
      return `your body, by itself: ${e.name}: ${e.detail}`;
    case "chat":
      return e.source === "system" && e.message.trim() ? `the server wrote: ${JSON.stringify(e.message.trim())}` : null;
    case "death":
      return `you died at (${Math.floor(e.position.x)}, ${Math.floor(e.position.y)}, ${Math.floor(e.position.z)}) in ${e.dimension}`;
    case "respawn":
      return `you respawned at (${Math.floor(e.position.x)}, ${Math.floor(e.position.y)}, ${Math.floor(e.position.z)}) in ${e.dimension}`;
    case "dimension":
      return `you went from ${e.from} to ${e.to}`;
    case "struck":
      if (e.became) return `${e.by} hit you ${e.hits} times within half a minute: a foe to your body from then on, which fights ${e.by} by itself`;
      return e.hits === 1 && !e.foe ? `${e.by} hit you` : null;
    default:
      return null;
  }
}

/** The agent's memory of the last minutes: reads its body's events as they come and keeps the ones worth a line. */
export class Lately {
  private cursor: number;
  private kept: Array<{ t: number; line: string }> = [];

  constructor(private readonly body: Pick<BrainBody, "eventCursor" | "eventsSince">) {
    this.cursor = body.eventCursor();
  }

  /** Takes in what happened since the last call. Cheap: called with every poll of the agent and before the facts are written. */
  note(now = Date.now()): void {
    const events = this.body.eventsSince(this.cursor);
    this.cursor = this.body.eventCursor();
    for (const e of events) {
      const line = latelyLine(e);
      // The same line twice in a row (a reaction that begins again and again) is told once, at its last time.
      if (line === null) continue;
      const last = this.kept[this.kept.length - 1];
      if (last && last.line === line) last.t = e.t;
      else this.kept.push({ t: e.t, line });
    }
    this.kept = this.kept.filter((k) => now - k.t <= LATELY.withinMs).slice(-LATELY.lines * 3);
  }

  /** The lines for the facts, oldest first, under their head; none when nothing happened. */
  lines(now = Date.now()): string[] {
    this.note(now);
    if (this.kept.length === 0) return [];
    const told = this.kept.slice(-LATELY.lines);
    return [latelyHead(told.length === this.kept.length), ...told.map((k) => `  - ${ago(now - k.t)}: ${clip(k.line, LATELY.clip)}`)];
  }
}

/**
 * The head of those lines in the facts. `whole`: the lines are all that was kept of the time, so what is not among them
 * did not happen (the measure: asked "you killed me" with only a zombie's fight told, the model said sorry in case).
 */
export function latelyHead(whole: boolean): string {
  const minutes = Math.round(LATELY.withinMs / 60_000);
  return `- what happened in your last ${minutes} minutes, oldest first: your body's own record (it fights, flees, eats and strikes back by itself while you work or wait; that was you: tell of it as "I", never as "my body") and the server's own messages${whole ? ". A fight, a kill or a death that is not among these did not happen in that time" : ""}:`;
}
