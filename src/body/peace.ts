// Round peace1 (docs/phases/peace1.md): on a server set to peaceful the body's instincts for food and for a hole at night
// stay still. Toby's settlement run of 2026-12-15 on pool server 2 (peaceful, `runs/2026-12-15_agent_Toby.jsonl`):
// the idle routine dug the bot in for the night three times and out again (5.1 s, 47.7 s, 949.4 s), the early pocket of 9l
// dug it under the sand at 659.9 s ("at night at the surface with nothing ..."), and once a stone pickaxe was made the FOOD
// LOW line (render.ts lowFoodLine, 8z's reserve of 6 meals) stood in every observation; with health 20/20 and
// the bar 20/20, the model broke off the build for "a short provisions stop" (mc.gatherFood({ meals: 16 }), 443 s: six pigs,
// three chickens, two sheep, a furnace, coal mined). On peaceful no hostile mob spawns and the hunger bar does not drop:
// none of it is wanted there. The owner's word (2026-12-15, translated): "fix that in the server's peaceful mode the survival
// instincts for food or for digging in do not take hold. With mobs everything is to stay as it is now."
//
// So, only while the server says peaceful (difficulty.ts difficultyOf: its own packet, read from the join on), and only these:
// the observation's NO FOOD, FOOD LOW and FOOD AHEAD lines (render.ts), the idle routine's hole for the night (idle.ts), 9l's
// early pocket and 17d's walls for a night too hurt for it (reflexes.ts), the cook watcher's start for food alone (cook.ts:
// a load of raw iron or gold the iron budget wants still goes in), the Nether's food watch (netherFoodWatch.ts) and the food
// taken on the stronghold's legs (wayFood.ts). On easy, normal and hard nothing changes, and with the difficulty not told
// (a test's fake bot) neither. What answers a mob (7y's hole, 7j's low dig-in, go_below, the flights) needs a mob and stays as
// it is; the bed at night, arm_up, early_gear and the Nether kit's food at the portal stay too.
import type { Bot } from "mineflayer";
import { difficultyOf } from "./difficulty";

/** peace1: `quiet`, the instincts above still on peaceful (off: as before the round, on every difficulty). */
export const peaceKnobs = { quiet: process.env.PEACE1 !== "off" };

/** peace1: the server says peaceful now (the knob on); false on any other difficulty and while none was told. */
export function peacefulNow(bot: Bot | object): boolean {
  return peaceKnobs.quiet && difficultyOf(bot as Bot) === "peaceful";
}
