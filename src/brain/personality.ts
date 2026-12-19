/**
 * Whether the agents of a process have a personality (chat2, the owner's word of 2026-12-07: every
 * agent has one and writes in chat as that person, in the language it was spoken to in; only an
 * eval run has none, so that what is measured there stays the plain agent and comparable).
 *
 * - on: every agent has a profile: its owner's own profile.md, else the file shipped under its
 *   name (`profiles/<Name>.md`), else the default profile (`profiles/_default.md`). With a profile
 *   its chat is in that voice: the answers of a chat turn, the status lines, and the lines its code
 *   writes (src/brain/talk/voice.ts).
 * - off: no profile reaches any context, whatever its name or its files say, and the chat is as it
 *   was before chat2, word for word.
 *
 * The setting is the process's: `npm run agent` (and a team's worker processes) read it with on
 * as the fallback, an eval run with off. A process that never read it (a unit test, a series file,
 * a tool) is as before chat2: a profile by the owner's file or by name, and no default one.
 */
export const PERSONALITY_ENV = "BRAIN_PERSONALITY";

export type Personality = "on" | "off";

/** BRAIN_PERSONALITY read: `on` or `off`; unset, the caller's fallback. A wrong value stops the start. */
export function personalitySetting(env: NodeJS.ProcessEnv, fallback: Personality): Personality {
  const raw = (env[PERSONALITY_ENV] ?? "").trim().toLowerCase();
  if (raw && raw !== "on" && raw !== "off") throw new Error(`${PERSONALITY_ENV} must be on or off, got "${raw}"`);
  return (raw || fallback) as Personality;
}

let decided: Personality | null = null;

/** The process's setting, said once by what starts its agents; null takes it back (tests). */
export function setPersonality(value: Personality | null): void {
  decided = value;
}

/** The process's setting; null when nothing set it. */
export function personality(): Personality | null {
  return decided;
}

export function describePersonality(value: Personality): string {
  return value === "on" ? "on: every agent has a profile and chats in its voice, in the language it is spoken to in" : "off: no profile, the chat as plain lines";
}
