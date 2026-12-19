// Round 24e (docs/phases/24e.md): z24b's death (snap-0fa94fb2, 355.1 min, the Nether, seed -3635711298857293492, hard, vanilla
// perception; "doomed to fall by Ghast"). A golden helmet, iron chest and legs, diamond boots, a shield in the off hand, a diamond
// sword, 7 blaze rods, 12 ender pearls, no pickaxe. On the end of its own netherrack bridge at y 64, 26 over the soul sand below, a
// ghast 33 to 56 off fired every 3 s; ghast_away answered seven fireballs in 22 s, each by the hit back (no cell aside, nowhere out
// of its sight), no hurt. 4 ms after the seventh's answer the model's program called mc.attack on the fireball it found within 8:
// the seventh, just sent back by that hit and flying off. The attack (combat.ts) chased it for 2.35 s, until the ball left the
// client's range (64 and more: nothing in its way), and threw not_found ("went out of sight"). For those 2.35 s it held the fight's
// flag (activity.fighting) and the hand, and its follow turned the bot along its path, away from the ghast. The eighth fireball,
// fired about 1.1 s into the attack, had no answer: the ghast branch reads no shot in a fight (reflexes.ts ghastShotNow), the
// sound turn waits for the flag and the hand (20c4), and in the vanilla profile a fireball out of the view is not perceived. It
// burst at the bot 0.28 s after the attack's end, in the first steps of the program's goTo: 20 to 18.3, pushed over the
// bridge's side, 29.8 down, dead.
//
// The flag's term in the ghast branch alone does not answer it: let through for a fight at a fireball (the first mend of this
// round, measured on the place), the eighth came 151 degrees off the bot's look (the chase's path), unseen, the turn to its
// sound held by the flag and the hand: no answer, hit, off the bridge, dead, as the line.
//
// Here, behind ballFightKnobs.sentBack (on; off is the line): mc.attack at a ghast's fireball the bot itself sent back lately
// (ghastHitBack.ts sentBackLately: its hit back noted it, kept 6 s) is refused at once with its words. There is nothing to hit: the
// ball flies off at 1 a tick and faster and never comes into reach again. So no fight, no flag, no hand, no chase; the program
// goes on (the run's: its goTo to the shelf) and the reflexes answer the ghast's next shot as beside any program. A fireball
// coming at the bot, one not sent back by the bot, and every other target are fought as before.
import type { Bot } from "mineflayer";
import { sentBackLately } from "./ghastHitBack";

/** 24e: `sentBack` on: mc.attack at a ghast's fireball the bot sent back lately is refused at once (no fight at it). */
export const ballFightKnobs = { sentBack: true };

/** 24e: mc.attack's words for a ghast's fireball the bot sent back (model-facing). */
export const SENT_BACK_WORDS = "the fireball was sent back by the bot's own hit and flies away from it: there is nothing to hit (a ghast's fireball that comes at the bot is hit back or dodged by the body itself)";

/**
 * 24e: the refusal of mc.attack at a target (`name`) that is a ghast's fireball (a blaze's is small_fireball) the bot sent back
 * lately (`sentBack`), the knob on; else null (the fight as before). Pure.
 */
export function sentBackRefusal(name: string | undefined, sentBack: boolean, on = ballFightKnobs.sentBack): string | null {
  return on && name === "fireball" && sentBack ? SENT_BACK_WORDS : null;
}

/** 24e: combat.ts attack's check of its target: the refusal's words, or null. */
export function ballSentBack(bot: Bot, target: { id: number; name?: string }): string | null {
  return sentBackRefusal(target.name, target.name === "fireball" && sentBackLately(bot, target.id));
}
