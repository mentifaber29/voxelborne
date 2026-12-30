// Round golem1 (docs/phases/golem1.md): the sword's part of a fight with an iron golem from a stand: the bot keeps its place and
// strikes whenever the golem is in a player's reach and sight (3 from the eyes, vanilla.ts) and the blow is charged. It makes no
// step, raises no shield and eats nothing: from a stand the golem does not reach there is nothing to answer, and a step may leave
// the stand. What it measures (health lost, blows, how the golem came near) is what the round's table of stands is made of.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { cooldownMs, fightWeapon } from "./combat";
import { sleep, throwIfAborted, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { equipUnlocked, inventoryCount } from "./items";
import { strike } from "./shield";
import { watchDeath } from "./threats";
import { entityInReach } from "./vanilla";

export interface StrikeEnd {
  how: "dead" | "struck" | "gone" | "away" | "hurt" | "time";
  blows: number;
  seconds: number;
  /** Health lost meanwhile, every hurt added up (what was healed between is not taken off). */
  lost: number;
}

export interface StrikeOptions {
  maxMs: number;
  /** Ends "away" when the golem was out of reach this long. */
  awayMs: number;
  /** Ends "hurt" at this health or less once a blow has landed here: a bot that comes to a safe stand hurt already stays. */
  leaveAt?: number;
  /** Ends "struck" after so many blows. */
  blows?: number;
}

/** Adds up every drop of the bot's health from now on. */
export function healthLost(bot: Bot): { lost(): number; stop(): void } {
  let last = bot.health;
  let lost = 0;
  const on = (): void => {
    if (bot.health < last) lost += last - bot.health;
    last = bot.health;
  };
  bot.on("health", on);
  return { lost: () => Math.round(lost * 10) / 10, stop: () => void bot.removeListener("health", on) };
}

/** Strikes `golem` from where the bot stands until it is dead, or one of the ends of `options` (see the header). */
export async function strikeFrom(ctx: ActionContext, golem: Entity, options: StrikeOptions): Promise<StrikeEnd> {
  const { bot } = ctx;
  const began = Date.now();
  const death = watchDeath(bot, golem);
  const hurt = healthLost(bot);
  let blows = 0;
  let inReachAt = began;
  const end = (how: StrikeEnd["how"]): StrikeEnd => ({ how, blows, seconds: Math.round((Date.now() - began) / 100) / 10, lost: hurt.lost() });
  try {
    return await ctx.hand.run(async () => {
      let weapon = fightWeapon(bot);
      // A weapon in the hand already is charged: the walk here took longer than its cooldown.
      const inHand = weapon !== null && bot.heldItem?.name === weapon;
      if (weapon && !inHand) await equipUnlocked(ctx, weapon);
      let swungAt = inHand ? 0 : Date.now();
      ctx.activity.fighting = true;
      for (;;) {
        throwIfAborted(ctx);
        if (death.dead()) return end("dead");
        if (death.gone()) return end("gone");
        if (options.blows !== undefined && blows >= options.blows) return end("struck");
        const now = Date.now();
        if (options.leaveAt !== undefined && bot.health <= options.leaveAt && hurt.lost() > 0) return end("hurt");
        if (now - began >= options.maxMs) return end("time");
        if (weapon && inventoryCount(bot, weapon) === 0) {
          // The weapon broke: the next best carried.
          weapon = fightWeapon(bot);
          if (weapon) await equipUnlocked(ctx, weapon);
          swungAt = Date.now();
        }
        const reach = entityInReach(bot, golem);
        if (reach.ok) {
          inReachAt = now;
          if (now - swungAt >= cooldownMs(weapon)) {
            await bot.lookAt(reach.point, true);
            try {
              if (strike(bot, golem)) {
                blows++;
                swungAt = Date.now();
              }
            } catch (error) {
              // It moved out of reach or sight while the body turned: no blow this time.
              if (!(error instanceof ActionError) || error.code !== "unreachable") throw error;
            }
          }
        } else if (now - inReachAt >= options.awayMs) return end("away");
        await sleep(ctx, 50);
      }
    });
  } finally {
    ctx.activity.fighting = false;
    hurt.stop();
    death.dispose();
  }
}
