// The bot's event loop's lag in the run's trace (phase 4o): a line for every hold over 200 ms with
// what the body was running then, and the worst of each minute. A hold of 30 s loses the connection,
// and while it lasts nothing of the bot moves or reacts (a far ocean r3 run drowned so).
import type { Bot } from "mineflayer";
import { watchLoopLag } from "../body/lag";

const watching = new WeakMap<Bot, () => void>();

export function traceLoopLag(bot: Bot, trace: (type: string, data?: Record<string, unknown>) => void): void {
  watching.get(bot)?.();
  const say = (type: string, data: Record<string, unknown>): void => {
    try {
      trace(type, data);
    } catch {
      // The run's trace is closed: nothing more to say.
    }
  };
  const at = (): number[] | null => {
    const p = bot.entity?.position;
    return p ? [Math.round(p.x), Math.round(p.y), Math.round(p.z)] : null;
  };
  watching.set(
    bot,
    watchLoopLag(
      (lag) => say("loop_lag", { ms: lag.ms, during: lag.during, at: at() }),
      (worst) => say("loop_lag_minute", { worstMs: worst.ms, during: worst.during })
    )
  );
}
