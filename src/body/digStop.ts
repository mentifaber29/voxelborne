/**
 * strike1 (docs/phases/strike1.md; tobycm1 run 25): a stop asked while a dig's look still turns ends the dig there, for good.
 *
 * In run 25 the model's `mc.pillar(20)` began to dig the stone over the head (mine, the pickaxe in hand), and its look was still
 * turning up when the defend took over (a zombie 3.3 blocks off in a one-wide passage). The program was cut and guarded's cancel
 * called `bot.stopDigging()`, but the dig began all the same once its look was there, with the defend's sword in the hand: 7.5 s
 * of stone by hand. Through all of it dig1's watch (digWatch.ts) held the look on the ceiling every tick, so xh2's gate held
 * every blow at the zombie 0.6 off. The defend struck nothing for 5.5 s (health 20 to 8), and the bot died in the fight after it.
 *
 * 8b's hook (vanilla.ts) marks every dig whose look is still turning as stopped when `bot.stopDigging` is called, and such a
 * dig is never begun. But mineflayer's dig puts a stop of its own on the bot at each start (and a no-op once that dig is
 * stopped). So the hook was gone after the bot's first dig: from then on, a stop asked while a dig turned did nothing, and the
 * dig began as soon as its look arrived, whoever had asked it to stop (an abort's cancel, a reflex's stop, a death).
 *
 * Here `bot.stopDigging` stays the hook: what mineflayer sets there is kept as the stop it calls after the hook. Between the
 * dig's look and its start packet only microtasks run (mineflayer's forced look returns at once), so no stop falls between
 * the turn and the start. Knob `digStopKnobs.kept` (`STRIKE1_STOP=off`: the line, the hook replaced by mineflayer's first dig).
 */
import type { Bot } from "mineflayer";

export const digStopKnobs = { kept: (process.env.STRIKE1_STOP ?? "on").trim().toLowerCase() !== "off" };

/**
 * `bot.stopDigging` made `hook` first, then mineflayer's stop of the dig going (a no-op with none). With the knob off it is the
 * line's: the hook until mineflayer's first dig sets its own stop, mineflayer's own after that.
 */
export function keepDigStop(bot: Bot, hook: () => void): void {
  const holder = bot as unknown as { stopDigging: () => void };
  let own: () => void = holder.stopDigging;
  let replaced = false;
  const stop = (): void => {
    hook();
    own.call(bot);
  };
  Object.defineProperty(bot, "stopDigging", {
    configurable: true,
    enumerable: true,
    get: () => (digStopKnobs.kept || !replaced ? stop : own),
    set: (fn: () => void) => {
      own = fn;
      replaced = true;
    }
  });
}
