// Round old3b (docs/phases/old3b.md; old3's open point 2, flightHang9m.itest.ts "jam"): the hand held for good by a holder
// that ignores its abort (z9g-s6's digDown, 2026-11-24: a dig that made a pickaxe inside the hand's own hold; 9m mended that
// cause, NESTED_HOLD_WAIT_MS, and gave the meal's wait the reaction's signal, food.ts). Since 21b (K1, K2: no melee at low
// health, walled in with a roof to heal) the answer after a failed flight at low health is the walls (break_off, bunker,
// holdLow), and every block they place asks for the hand with no signal and no time (blocks.ts ctx.hand.run): in the jam
// they wait for good, the walls and the hold in them are a deliberate stand (9m's watch cuts no such reaction), and the
// zombies strike the standing bot ("break_off: did not end at its time limit (an await in it ignored the abort)", F2: dead
// in 3 of 3; base, before 21b, answered with fight_close and lived 2 of 3).
//
// A reaction's own asks for the hand (everything in its async chain: context.ts withReactionWait, set in reflexes.ts react)
// get its wait: `signal`, the reaction's abort ends the wait; `take`, also, once the holder before has not let go for
// TAKE_AFTER_MS, the hand taken beside that hold (context.ts Mutex.run), at once for every later ask while that hold has not
// let go. A program's asks are as they were, and so is an ask made after the reaction's own stop (a clean-up, an await left
// behind). A holder that ignores the abort a reaction's start sent it holds nothing a player's hand would wait for: the
// player puts the block down. `HANDTAKE_OLD3B` (`off`, `signal`, `take`) for the measure; the default is the measured one.
// Measured on the jam (4 reps an arm): off alive 3 of 4, signal 4 of 4, take 4 of 4; with off and signal every rep's walls were
// given up at the reaction's limit (endsAtLimit), with take none, and the bot stood while hit 1.3 s in all against 4.1 (signal).
// The hand's other users in flightHang9m (spot, goal, fence, hang; 4 reps each a mode) alive alike, and no take in the 16 reps
// counted outside the jam.
import type { TurnWait } from "./context";

export type HandTakeMode = "off" | "signal" | "take";

function modeOf(value: string | undefined): HandTakeMode {
  const v = (value ?? "take").trim().toLowerCase();
  return v === "off" || v === "signal" ? v : "take";
}

export const handTakeKnobs: { mode: HandTakeMode } = { mode: modeOf(process.env.HANDTAKE_OLD3B) };

/** old3b: how long a reaction's ask waits for a holder that does not let go before it takes the hand beside it. */
export const TAKE_AFTER_MS = 1000;

/** old3b (pure): the wait a reaction's own asks for the hand get, by the knob; null: none (as before old3b). */
export function reactionWait(signal: AbortSignal, mode: HandTakeMode = handTakeKnobs.mode): TurnWait | null {
  if (mode === "off") return null;
  return mode === "take" ? { signal, takeAfterMs: TAKE_AFTER_MS } : { signal };
}
