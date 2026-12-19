// Round wall2 (docs/phases/wall2.md): the body's notes that an agent of `npm run agent` writes into its trace. Dieter's death of
// 2026-12-10 (wall1: walled in by flee_group, a zombie in his cell) left one question the trace could not answer: why his walls
// had no roof, although 18k puts one on every walls and a birch trunk beside the cell would have held it. bunker's own lines
// say it (the plan, what went up, "open: over the head (...)", the clicks refused and why), as the bot event "walls"; only the
// eval's runner wrote them (src/eval/runner.ts, 7d). Here the same records, `{ what }` under the event's name, for every agent
// of `npm run agent`: a root (cli.ts), a sub-agent of the main process (spawn/cliHive.ts) and one in a worker process
// (spawn/workerMain.ts). Only listens: nothing the agent reads.
// lip1 (docs/phases/lip1.md): Toby's death of 2026-12-11 in the owner's own world left the same kind of question: what the lava
// guard held back at the lake's lip for two and a half minutes, and which ways out of the lava the escape tried, stood in no line
// of the agent's trace (the eval's runner alone wrote them, 5z and 11j). The guard's stops (lavaGuard.ts "lava_guard": the keys
// held back and why, said once a stop), a walk planned again for one (nav.ts "lava_replan"), a walk's first step out of a run of
// water that carries to lava (nav.ts "run_left") and the escape's lines (lavaEscape.ts "lava_escape") are written for an agent too.
import type { Bot } from "mineflayer";

/**
 * The body's notes written into an agent's trace: bunker's and the hold's lines (reflexes.ts, wallFire.ts); lip1: the lava
 * guard's stops, the walks planned again for one, a walk's first step out of a run to lava, the lava escape's ways.
 */
export const AGENT_BODY_NOTES: readonly string[] = ["walls", "lava_guard", "lava_replan", "run_left", "lava_escape"];

type Emitter = Pick<Bot, "on" | "removeListener">;
type Write = (type: string, data: Record<string, unknown>) => void;

/** Writes each of `notes` the bot emits as a trace record `{ what }` under its own name; the returned function stops it. */
export function traceBodyNotes(bot: Emitter, write: Write, notes: readonly string[] = AGENT_BODY_NOTES): () => void {
  const listeners = notes.map((event) => {
    const listener = (what: unknown): void => {
      try {
        write(event, { what: String(what) });
      } catch {
        // a trace that cannot be written never cuts the body's work
      }
    };
    bot.on(event as never, listener as never);
    return { event, listener };
  });
  return () => {
    for (const { event, listener } of listeners) bot.removeListener(event as never, listener as never);
  };
}
