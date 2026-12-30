// Round mode1 (docs/phases/mode1.md): the task's modes as the body knows them. The brain tells them at each task's start
// (brainBody.ts setTaskModes, as it tells the End run's mode: bowLock.ts setEndRun), from the task router's word
// (src/core/taskModes.ts), and takes them back when the task's run ends (mode14, docs/phases/mode14.md: until then the body
// kept them until the next task's start); a task with none sets none. So a mode never outlasts its task. A bot nobody told
// has none, and every rule of the body is then what it was before the round.
//
// What a mode changes in the body is a rule that reads it here, behind a knob, so that a server test can set the line (the
// knob off) against it on one server. The first:
//  - deep_dark, `cityOpen`: 15k's ancient city zone (ancientCity.ts) is off for the task. The zone keeps an agent out of a
//    place it "does not know yet" (the owner, 2026-12-01); a task of this mode is the one that is to learn it, and the pack
//    "deep_dark" tells it what the zone's words told it to keep away from. The sightings are still noted, so the zone is
//    there again, and told, in the next task without the mode. 16f's reach of the sculk shriekers while their warnings
//    are up (deepDark.ts warnedZones) and the answers to a warden (deepDarkWalk.ts, wardenFlight.ts) stay as they are:
//    what of them a fight with a warden needs changed is a round of its own, measured.
//  - deep_dark, `warnings` (mode11, docs/phases/mode11.md; the owner's word of 2026-12-28 after two of five runs waited nine
//    and ten minutes at one warning of four): the first two warnings change nothing of what the body does, and the third,
//    after which the next one brings a warden, does what every warning does in any other task: out of the shriekers' reach
//    at once, no walk, fight, chore or meal in it (deepDark.ts warnedZones reads carefulFrom). 16f's rule for every other
//    task is as it was.
//  - deep_dark, `quietChests` (mode11): a chest whose lid a sculk sensor would hear, with a shrieker in that sensor's reach,
//    is shielded with wool before a storage call opens it, and not opened without (chestShield.ts).
import { DEEP_DARK } from "../core/taskModes";

/** The round's knob: the ancient city zone off in a task of the deep dark's mode (off: the zone as in every other task). */
export const taskModeKnobs = {
  cityOpen: true,
  /** mode11: the first two warnings of a sculk shrieker leave the body where it is. Off: each is kept away from (16f). */
  warnings: (process.env.MODE11 ?? "on").trim().toLowerCase() !== "off",
  /** mode11: a chest is opened unheard or not at all. Off: a storage call opens it as anywhere. */
  quietChests: (process.env.MODE11 ?? "on").trim().toLowerCase() !== "off"
};

/** mode11: the warning from which the body is careful in the deep dark's mode: the last one before the fourth, which brings a warden. */
export const LAST_WARNING = 3;

const modes = new WeakMap<object, ReadonlySet<string>>();

/** The task's modes, told by the brain at a task's start (none: an empty list) and by tests. */
export function setTaskModes(bot: object, ids: readonly string[]): void {
  if (ids.length === 0) modes.delete(bot);
  else modes.set(bot, new Set(ids));
}

export function inTaskMode(bot: object, id: string): boolean {
  return modes.get(bot)?.has(id) ?? false;
}

export function taskModesOf(bot: object): string[] {
  return [...(modes.get(bot) ?? [])];
}

/** deep_dark: the task is to go into an ancient city, so its zone bars nothing (ancientCity.ts cityZoneOn). */
export function cityOpen(bot: object): boolean {
  return taskModeKnobs.cityOpen && inTaskMode(bot, DEEP_DARK);
}

/** The warning level from which the shriekers' reach is kept out of: 1 in every task (16f), LAST_WARNING in the deep dark's mode. */
export function carefulFrom(bot: object): number {
  return taskModeKnobs.warnings && inTaskMode(bot, DEEP_DARK) ? LAST_WARNING : 1;
}

/** deep_dark: a chest is opened with nothing that hears its lid (chestShield.ts). */
export function quietChests(bot: object): boolean {
  return taskModeKnobs.quietChests && inTaskMode(bot, DEEP_DARK);
}
