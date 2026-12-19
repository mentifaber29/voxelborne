// Round 13p (docs/phases/13p.md), the owner's choice of 2026-11-29: a reaction steers only once the program it interrupted
// lets go (reflexes.ts react: up to 4 s on the host's busy), and blows land in that wait with the shield down. z12d-s8 (237.0
// min, Nether, "tried to swim in lava"): the defend reflex named with a baby hoglin 2.6 off behind the bot, the model's
// mc.goTo let go a second later; both blows (6.95 and 6.13 s before the death) came in that wait, the shield down, nothing
// steering, the second pushed the bot off a fungus cap into the lava sea. z12c-s7 (t 8487 s): a spider's three hits while
// defend waited 2.65 s or more for a goTo's search.
//
// The wait stays (phase 1: "let the interrupted program let go of the bot before steering it"; 6j's creeper wait of a quarter
// second): the program's own cleanup (its calls' finally, 9i's table back, 5m's settle for a death's recovery and a fall),
// the hand's ownership (context.ts: one holder at a time, 9m's nested holds) and a single steerer once the reaction begins.
// What changes, narrowly, while it lasts, for a reaction against a mob at the bot (its target within THREAT_AT_BOT, or the
// hoglin off_the_rim braces for): the program's movement stops at once (the pathfinder's goal, the movement keys; sneak as it
// is, an edge's hold), and for a fight or a guard with the shield in the off hand the shield goes up at once, once the hand is
// free (not while another holds it or a dig is under way: a player blocks only with the hand free), the bot facing the mob (a
// shield blocks only what comes from in front: the drill's first fix rep, the shield up from the choice, the hoglin's two blows
// from behind both hurt and the second pushed the bot into the lava), and comes down again at the wait's end, where the
// reaction's own shield rule takes over (none strikes with the shield up: vanilla's client drops an attack while an item is in
// use). Only with the bot on the ground and the fall break idle (fallBreak.ts steers a fall's landing with its own keys, looks
// and bucket, no hand taken; a key let go mid-jump drops the bot into what it jumped).
import type { Bot, ControlState } from "mineflayer";
import type { Vec3 } from "vec3";
import { shieldInOffHand } from "./shield";

/** 13p: the hold during the wait, on (the fix) or off (the line). */
export const letGoKnobs = { on: true };

/** 13p: a reaction's target this near (the defend reflex's 3.5 and a step) is a mob at the bot: its blow may come in the wait. */
export const THREAT_AT_BOT = 4;

/** 13p: the fights and the guard that hold their ground against the mob at the bot: the shield goes up in the wait. */
export const LET_GO_SHIELD: ReadonlySet<string> = new Set(["defend", "off_the_rim", "answer_hit", "fight_close"]);

/** 13p: the shield's use sent again at most this often while the hold keeps it up (mineflayer's own flag is cleared by any entity's status). */
const RESEND_MS = 250;

/** The keys that move the bot; sneak is left as it is (released at an edge, the drift may carry the body off). */
const MOVE_KEYS: readonly ControlState[] = ["forward", "back", "left", "right", "jump", "sprint"];

export interface LetGoPlan {
  /** The program's movement stopped at once. */
  stop: boolean;
  /** The shield raised in the wait. */
  shield: boolean;
}

/**
 * 13p: what the body does while a reaction waits for the program to let go. `target` the reaction's mob (null: none, or not
 * in sight of the reflexes); `shieldCarried` the shield in the off hand. Pure.
 */
export function letGoPlan(name: string, target: { distance: number } | null, shieldCarried: boolean, on = letGoKnobs.on): LetGoPlan {
  if (!on || !target) return { stop: false, shield: false };
  const atBot = target.distance <= THREAT_AT_BOT || name === "off_the_rim";
  return { stop: atBot, shield: atBot && shieldCarried && LET_GO_SHIELD.has(name) };
}

export interface LetGoReport {
  name: string;
  /** The wait's length. */
  waitedMs: number;
  /** When the movement was stopped (0: at the choice), or null. */
  stoppedMs: number | null;
  /** When the hold first raised the shield, or null (none raised: no shield, the hand held all the wait). */
  shieldMs: number | null;
  /** The hold's sends of the shield's use. */
  sends: number;
  /** The hold's looks at the mob. */
  looks: number;
}

export interface LetGoHold {
  /** Ends the hold (the wait over): the shield it raised comes down; its report emitted as "let_go_hold". */
  end(): LetGoReport;
}

/**
 * 13p: the hold during the wait for the program to let go: at once and every physics tick, the movement stopped, the shield
 * kept up toward the mob (`face`: the point to look at, null once it is gone), as `plan` says. `hand` is the body's hand
 * (context.ts Mutex): while it is held, the shield and the look wait. `falling`: the fall break at work (fallBreak.ts active);
 * then, and with the bot off the ground, the hold does nothing.
 */
export function holdWhileLettingGo(bot: Bot, hand: { readonly locked: boolean }, name: string, plan: LetGoPlan, face: () => Vec3 | null = () => null, falling: () => boolean = () => false): LetGoHold {
  const t0 = Date.now();
  let stoppedMs: number | null = null;
  let shieldMs: number | null = null;
  let sends = 0;
  let looks = 0;
  let lastSend = 0;
  const still = (): void => {
    if (!plan.stop) return;
    try {
      const pathfinder = (bot as unknown as { pathfinder?: { goal: unknown; setGoal(goal: null): void } }).pathfinder;
      if (pathfinder?.goal) pathfinder.setGoal(null);
      for (const key of MOVE_KEYS) if (bot.getControlState(key)) bot.setControlState(key, false);
      stoppedMs ??= Date.now() - t0;
    } catch {
      // the bot gone mid-tick: nothing to stop
    }
  };
  const shield = (): void => {
    if (!plan.shield) return;
    try {
      if (hand.locked || (bot as unknown as { targetDigBlock?: unknown }).targetDigBlock || !shieldInOffHand(bot)) return;
      const at = face();
      if (at) {
        void bot.lookAt(at, true).catch(() => undefined);
        looks += 1;
      }
      if (bot.usingHeldItem) return;
      const now = Date.now();
      if (now - lastSend < RESEND_MS) return;
      lastSend = now;
      bot.activateItem(true);
      sends += 1;
      shieldMs ??= now - t0;
    } catch {
      // no shield to raise now
    }
  };
  const tick = (): void => {
    if (!bot.entity?.onGround || falling()) return;
    still();
    shield();
  };
  tick();
  bot.on("physicsTick", tick);
  let ended: LetGoReport | null = null;
  return {
    end(): LetGoReport {
      if (ended) return ended;
      bot.removeListener("physicsTick", tick);
      if (sends > 0 && !falling()) {
        try {
          bot.deactivateItem();
        } catch {
          // the bot gone
        }
      }
      ended = { name, waitedMs: Date.now() - t0, stoppedMs, shieldMs, sends, looks };
      try {
        (bot as unknown as { emit(event: string, data: unknown): void }).emit("let_go_hold", ended);
      } catch {
        // the trace's trouble only
      }
      return ended;
    }
  };
}
