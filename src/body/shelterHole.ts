// hole1 (docs/phases/hole1.md): the hole the idle routine dug for the night (src/brain/idle.ts) and names to the body, so that
// the body's climb out from below ground with no pickaxe leaves its own shelter alone (digOut.ts). sync1 (docs/phases/sync1.md):
// moved here from digOut.ts unchanged, into a module that imports nothing, for the line of what the body does now
// (bodyNow.ts: "in the hole it dug for the night"); digOut.ts passes the three on as before.
import type { Bot } from "mineflayer";

type Cell = { x: number; y: number; z: number };

const shelters = new WeakMap<Bot, Cell>();

/** hole1: names the night shelter's hole (the floor cell the bot stands in); null when it is out of it. */
export function shelterAt(bot: Bot, hole: Cell | null): void {
  if (hole) shelters.set(bot, { x: hole.x, y: hole.y, z: hole.z });
  else shelters.delete(bot);
}

/** Whether a place is in the hole (pure; the routine's own measure of "still in its hole": within 1.5 of the floor cell's middle). */
export function inHole(at: Cell, hole: Cell | null | undefined): boolean {
  return !!hole && Math.hypot(at.x - (hole.x + 0.5), at.y - hole.y, at.z - (hole.z + 0.5)) <= 1.5;
}

/** sync1: the hole the idle routine named, null when none is named. */
export function shelterOf(bot: Bot): Cell | null {
  return shelters.get(bot) ?? null;
}

/**
 * hole2 (docs/phases/hole2.md), the owner's word of 2026-12-15: in its night hole the body begins only what saves it. Toby that
 * night (runs/2026-12-15_agent_Toby.jsonl from 2088 s), no task, a building task cancelled half an hour before (the
 * site's rule still on) and four helper blocks of a walk 11 off: the idle routine dug him in, clean_up began 0.1 s later and
 * walked him out of the hole to those blocks, saw a skeleton out there and stopped, the routine dug him in where he stood, and
 * so on: five holes in 160 s, until stuck1's net held the clean-up. As under a build in the background (holds.ts idleHeld) and
 * in a seat (mount.ts quietInSeat): while the bot sits in the hole the idle routine named, the chores between programs do not
 * begin (reflexes.ts: the pick-up, the clean-up, the gathering, the boat fetched, the chickens, the cook, the crafting ones);
 * everything above them in the tick acts as ever (lava, air, a fall, a flight, a fight, eating). The hole is un-named by the
 * routine itself: when the bot is no longer in it, in the morning, and when a task or an order ends the routine, so an owner's
 * word works at night as before. `quiet` off: the line before.
 */
export const shelterKnobs = { quiet: true };

/** hole2: whether the chores wait now: the bot sits in the hole the idle routine named (by the routine's own measure, inHole). */
export function quietInHole(bot: Bot): boolean {
  return shelterKnobs.quiet && !!bot.entity && inHole(bot.entity.position, shelters.get(bot));
}
