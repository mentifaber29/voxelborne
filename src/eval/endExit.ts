// 14m (docs/phases/14m.md), the owner's word (2026-11-29): a run for the dragon ends as a speedrun does, with the bot back in
// the overworld through the End's exit portal, "so that when it is over it is straight back in the overworld". The
// harness's own reading of that way home, from the bot's client and not from the body's word: a change of world from
// the End to the overworld with no death before it (a death in the End wakes the bot in the overworld too). Each is a
// trace record "end_exit"; the dragon scenarios' success asks for one (scenarios/index.ts, the condition "traced").
import type { Bot } from "mineflayer";
import { normalizeDimension } from "../core/worldState";

/** What the watcher keeps between the client's spawns: the world the bot was last in, and whether it died since. */
export interface ExitWatchState {
  dimension: string;
  died: boolean;
}

/** The step at a spawn (pure): the new state, and whether this spawn was the way home through the exit portal. */
export function exitAtSpawn(state: ExitWatchState, now: string): { state: ExitWatchState; exit: boolean } {
  const exit = !state.died && state.dimension === "the_end" && now === "overworld";
  return { state: { dimension: now, died: false }, exit };
}

/**
 * Watches the bot for its ways home through the End's exit portal: mineflayer's "spawn" after each respawn packet (a
 * change of world or a death's respawn) and its "death"; `found` is called with where it came out for each one.
 */
export function watchEndExit(bot: Bot, found: (data: { from: string; to: string; x: number; y: number; z: number }) => void): () => void {
  let state: ExitWatchState = { dimension: normalizeDimension(bot.game?.dimension), died: false };
  const onDeath = (): void => {
    state = { ...state, died: true };
  };
  const onSpawn = (): void => {
    const step = exitAtSpawn(state, normalizeDimension(bot.game?.dimension));
    const from = state.dimension;
    state = step.state;
    if (!step.exit) return;
    const p = bot.entity?.position;
    try {
      found({ from, to: state.dimension, x: Math.round(p?.x ?? 0), y: Math.round(p?.y ?? 0), z: Math.round(p?.z ?? 0) });
    } catch {
      // the trace's trouble only
    }
  };
  bot.on("death", onDeath);
  bot.on("spawn", onSpawn);
  return () => {
    bot.removeListener("death", onDeath);
    bot.removeListener("spawn", onSpawn);
  };
}
