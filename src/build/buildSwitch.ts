// The switch of the whole building part (BRAIN_BUILD), in a file of its own: `npm run up` reads it
// before anything of the agent is loaded.

/**
 * BRAIN_BUILD, the switch of the whole building part: the build tools offered always (on), never
 * (off), or for a task that speaks of building (auto). Unset it is the caller's fallback: auto in
 * an eval run, and off for `npm run agent` and `npm run up` (AGENT_BUILD_DEFAULT, round sw1).
 */
export type BuildToolsSetting = "on" | "off" | "auto";

export function buildToolsSetting(env: NodeJS.ProcessEnv = process.env, fallback: BuildToolsSetting = "auto"): BuildToolsSetting {
  const raw = (env.BRAIN_BUILD ?? "").trim().toLowerCase() || fallback;
  if (raw !== "on" && raw !== "off" && raw !== "auto") throw new Error(`BRAIN_BUILD must be on, off or auto, got "${raw}"`);
  return raw;
}

/**
 * sw1 (the owner's word of 2026-12-08): for an agent somebody starts on their own machine
 * (`npm run agent`, `npm run up`) building is off until it is switched on by hand. A building's
 * design is a long answer of a large model and a settlement is dozens of them: real money, which
 * nobody is to spend without having meant to. An eval run keeps auto: its scenarios are chosen.
 */
export const AGENT_BUILD_DEFAULT: BuildToolsSetting = "off";

/** How to switch it on, for the console and the chat line (the same words in both). */
export const BUILD_SWITCH_HOW = "set BRAIN_BUILD=auto in .env and start the agent again";

/**
 * sw1b (the owner, 2026-12-08: "when the agent joins, nothing comes in the chat"): what the agent says in
 * the game's chat when it has joined with building off, so that whoever plays reads it there and
 * not only on the console, before asking for a house.
 */
export const BUILD_OFF_JOIN_LINE = `Building is switched off for me, so I take no building tasks. To switch it on, ${BUILD_SWITCH_HOW}.`;

/**
 * sw1: what an agent with building off is given so that a building task is not worked at all
 * (TaskAgentOptions.closedGroups): without the build tools it would put the house up by hand,
 * block by block in dozens of programs, with no design to check it against. Null when building is on.
 */
export function buildClosed(setting: BuildToolsSetting): { groups: string[]; summary: string; chat: string } | null {
  if (setting !== "off") return null;
  return {
    groups: ["building", "settlement", "town"],
    summary: `not started: building is switched off for this agent (BRAIN_BUILD=off). To have it build, ${BUILD_SWITCH_HOW}.`,
    chat: `I cannot build that: building is switched off for me. To switch it on, ${BUILD_SWITCH_HOW}.`
  };
}
