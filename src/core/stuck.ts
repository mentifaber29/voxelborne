/**
 * The switch of the stuck check (round stuck1, the owner's words of 2026-12-08 and 2026-12-09: no limit of turns or
 * time ends an owner's task (lim1), so an agent that goes in circles has to be noticed some other way, and never so
 * that hard work that does get somewhere is ended, a whole run to the dragon or obsidian dug by hand).
 *
 * The check has two parts, and neither ends a task:
 *  - the model's: when several of the working model's last calls ended the same way with nothing changed
 *    (src/brain/stuck.ts), one short call of the model looks at those calls with nothing else in its context and says
 *    what to do: go on, another way, ask the owner, or leave the step (src/brain/stuckAdvice.ts). The working model
 *    reads the advice at the end of its call's result. (stuck1 had a paragraph of code's own before that; asked of
 *    the real model it changed nothing for the better and is gone: stuck2.)
 *  - the body's: a chore that begins again and again at one place, with no model in between, is held for a while
 *    and the model reads that it was (src/body/reactionLoop.ts).
 *
 * - on: both act.
 * - body: the body's part acts, the model's only watches (stuck4).
 * - watch: what the model's part sees is written to the trace (`brain_stuck`) and nothing else happens: no word
 *   reaches a model, no call is made, no chore is held. The body's part says a chore that circles only as the bot's
 *   event `reaction_loop`, which no trace takes (src/overlay/recorder.ts does not forward it).
 * - off: nothing is looked at.
 *
 * The setting is the process's, as BRAIN_PERSONALITY is: `npm run agent` (and a team's worker processes) read it with
 * body as the fallback, an eval run with watch, so that what is measured there stays the agent of before and its
 * traces still say where the check would have spoken. A process that never read it (a unit test, a series file) is off.
 *
 * stuck4 (the owner's word, 2026-12-09, after the model's part was asked of the real model in stuck2 and stuck3: "I
 * only see new behaviour whose effects I cannot see now"). What those series show is that the model mostly takes
 * another way by itself at the third failure and that it follows the second look's advice in 8 of 14 next answers;
 * that a game goes better for it nobody has seen, and an advice that is wrong is followed too. The body's part is
 * another matter: a chore circling with no model in it (118 times in 45 minutes in the beach village) is held by
 * nothing else, and what it does was measured on a server. So for `npm run agent` the body's part acts and the
 * model's part writes into the trace where a second look would have been asked, until runs show what it is worth;
 * `on` arms it.
 */
export const STUCK_ENV = "BRAIN_STUCK";

export type StuckSetting = "on" | "body" | "watch" | "off";
/** What one part of the check does. */
export type StuckMode = "on" | "watch" | "off";

const VALUES: readonly string[] = ["on", "body", "watch", "off"];

/** BRAIN_STUCK read: `on`, `body`, `watch` or `off`; unset, the caller's fallback. A wrong value stops the start. */
export function stuckSetting(env: NodeJS.ProcessEnv, fallback: StuckSetting): StuckSetting {
  const raw = (env[STUCK_ENV] ?? "").trim().toLowerCase();
  if (raw && !VALUES.includes(raw)) throw new Error(`${STUCK_ENV} must be on, body, watch or off, got "${raw}"`);
  return (raw || fallback) as StuckSetting;
}

let decided: StuckSetting | null = null;

/** The process's setting, said once by what starts its agents; null takes it back (tests). */
export function setStuck(value: StuckSetting | null): void {
  decided = value;
}

/** The process's setting; off when nothing set it. */
export function stuck(): StuckSetting {
  return decided ?? "off";
}

/** The model's part (src/brain/stuck.ts, the second look): with `body` it only watches. */
export function stuckModel(): StuckMode {
  const value = stuck();
  return value === "body" ? "watch" : value;
}

/** The body's part (src/body/reactionLoop.ts, a circling chore held): with `body` it acts. */
export function stuckBody(): StuckMode {
  const value = stuck();
  return value === "body" ? "on" : value;
}

export function describeStuck(value: StuckSetting): string {
  if (value === "on") return "on: when a model's calls keep ending the same way with nothing changed, a second look (one short call of the model) says what to do; a chore of the body that circles at one place is held";
  if (value === "body") return "body: a chore of the body that circles at one place is held; where a model's calls keep ending the same way with nothing changed is written to the trace only (on: a second look then advises the model)";
  if (value === "watch") return "watch: what the model's part sees goes into the trace only; nothing is held";
  return "off";
}
