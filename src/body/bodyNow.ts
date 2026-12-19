// sync1 (docs/phases/sync1.md), the owner's word of 2026-12-11 (translated): "the model sometimes lacks in its answers what
// the body is doing ... then the brain fights the body in the bot's behaviour; how could body and brain be more in step?"
// Three cases, read in the traces:
// - 2026-12-07 (103 s): the idle routine had dug the bot in for the night (idle_shelter dig_in, y 61) and the owner
//   asked why it dug itself in; the chat turn's facts said "doing: nothing; waiting for a task" and it answered "I'm not
//   digging right now" (the dig-in stood in the trace alone).
// - 2026-12-10 Dieter (from 1672 s): the sleep reflex set a bed down twice and did not sleep ("it held up the next
//   program"); the model, told of it only after each end, dug the bed up, the body set it down again, and the model packed it
//   into a chest "or the body plays a loop at night".
// - 2026-12-11 Toby (from 208.9 min): mc.enterPortal at the end portal mined the stronghold's stone bricks for the
//   End's towers (endKit.ts, 14d: no bow with 32 arrows) and said so only when the mining was over; silverfish cut each call,
//   and the model, told "interrupted: silverfish" eight times in nine minutes, never knew the call was mining.
// The body told what it had done, never what it was doing. Here what it does now, of three kinds, as one line for the model:
// a reflex's reaction (reacting.ts: its name, why, since when, its limit), a long step inside an mc call (stepDoing: the End
// kit's mining first), and the waiting's night hole (shelterHole.ts, named by the idle routine, hole1). After the round's
// game check (w24-night-hole-chat, 2026-12-11): asked at 92 s while the idle routine's dig-in program ran (90.1 to 95.9 s), the
// facts said "doing: nothing" and it answered "I'm not doing anything right now"; so a fourth kind, a routine of the waiting
// while its program runs (routineDoing: digging in, coming out in the morning; src/brain/idle.ts names it). The observation
// carries the line (observe.ts `bodyNow`) only while the body does one of them, so a turn with none is as before character
// for character; the program's result, a chat turn's facts and the call beside the work (chat5) read it there. Nothing the
// body decides changes. bodyNowKnobs.said off: none of it is said (the line before sync1), for measuring.
import type { Bot } from "mineflayer";
import { reactionOf } from "./reacting";
import { inHole, shelterOf } from "./shelterHole";

export const bodyNowKnobs = {
  /** Off: the model is told nothing of what the body does now (no `bodyNow` line, no step said at its start or cut). */
  said: true
};

type Cell = { x: number; y: number; z: number };

/** What the body does now by itself, one of three kinds. */
export type BodyDoing =
  | { kind: "reaction"; name: string; why: string | null; since: number | null; limitMs: number | null; cut?: { call: string; words: string } }
  | { kind: "step"; call: string; words: string; since: number; limitMs: number | null; ends: string | null }
  | { kind: "routine"; words: string; since: number }
  | { kind: "shelter"; hole: Cell };

/** A long step inside an mc call, named while it runs (stepDoing). `words` is read each time, so it can say how far it got. */
export interface StepDoing {
  /** The call it runs inside, as the model wrote it: "mc.enterPortal". */
  call: string;
  words: () => string;
  limitMs: number | null;
  /** What a cut leaves and what the call does again, or null. */
  ends: string | null;
}

const steps = new WeakMap<Bot, StepDoing & { since: number }>();

/** sync1: names the long step the body runs inside a call now; null when it is over. Returns the function that ends it. */
export function stepDoing(bot: Bot, step: StepDoing): () => void {
  const entry = { ...step, since: Date.now() };
  steps.set(bot, entry);
  return () => {
    if (steps.get(bot) === entry) steps.delete(bot);
  };
}

const routines = new WeakMap<Bot, { words: string; since: number }>();

/**
 * sync1: names a routine of the waiting while its program runs (src/brain/idle.ts: "digging itself in for the night").
 * Returns the function that ends it; a task or an order ends the routine and its program at once (agent.ts idle()).
 */
export function routineDoing(bot: Bot, words: string): () => void {
  const entry = { words, since: Date.now() };
  routines.set(bot, entry);
  return () => {
    if (routines.get(bot) === entry) routines.delete(bot);
  };
}

/** What the body does now: a reaction first (it has the body), then a step inside a call, a routine of the waiting, the night hole it sits in. */
export function bodyNowOf(bot: Bot): BodyDoing | null {
  const r = reactionOf(bot);
  const s = steps.get(bot);
  // A reaction that cut a step still unwinding: both, the step as what it cut.
  if (r) return { kind: "reaction", name: r.name, why: r.why, since: r.since, limitMs: r.limitMs, ...(s ? { cut: { call: s.call, words: s.words() } } : {}) };
  if (s) return { kind: "step", call: s.call, words: s.words(), since: s.since, limitMs: s.limitMs, ends: s.ends };
  const routine = routines.get(bot);
  if (routine) return { kind: "routine", words: routine.words, since: routine.since };
  const hole = shelterOf(bot);
  if (hole && bot.entity && inHole(bot.entity.position, hole)) return { kind: "shelter", hole };
  return null;
}

const secs = (ms: number): number => Math.max(0, Math.round(ms / 1000));
const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max)}...` : text);

/** The line for the model (pure). */
export function bodyNowLine(d: BodyDoing, now = Date.now()): string {
  const timing = (since: number | null, limitMs: number | null): string =>
    `${since !== null ? `, ${secs(now - since)} s so far` : ""}${limitMs !== null ? `${since !== null ? " of" : ","} at most ${secs(limitMs)} s` : ""}`;
  switch (d.kind) {
    case "reaction":
      return `Your body now, by itself: the reflex ${d.name}${d.why ? ` (${clip(d.why, 200)})` : ""}${timing(d.since, d.limitMs)}; a program starts once it has let go.${d.cut ? ` It cut ${d.cut.call}, which was ${d.cut.words}.` : ""}`;
    case "step":
      return `Your body now, inside ${d.call}: ${d.words}${timing(d.since, d.limitMs)}${d.ends ? `; ${d.ends}` : ""}.`;
    case "routine":
      return `Your body now, by itself: ${d.words} while you wait for a task${timing(d.since, null)}; a task or an order stops it at once.`;
    case "shelter":
      return `Your body now, by itself: in the hole it dug for the night while you wait for a task, at (${d.hole.x}, ${d.hole.y}, ${d.hole.z}), three below the ground with a block over its head, until the morning; a task or an order takes it out at once.`;
  }
}

/** The observation's line of what the body does now; null when it does none of these or the knob is off. */
export function bodyNowSaid(bot: Bot, now = Date.now()): string | null {
  if (!bodyNowKnobs.said) return null;
  const d = bodyNowOf(bot);
  return d ? bodyNowLine(d, now) : null;
}
