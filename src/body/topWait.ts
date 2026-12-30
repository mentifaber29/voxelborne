// Round rise1 (docs/phases/rise1.md), the owner's word of 2026-12-18 (translated): the bot deep underground that does not meet the
// night's terms (its full gear, its full health) "is to go straight up all the same and wait walled in at the top; waiting or
// searching down in a cave makes no sense in that case".
//
// The wait, asked by the climb before its last stage (gatherFood.ts UnderTop, dayUp.ts upFirst): a few blocks under the ground's top
// (under a sea: under its bed) the bot stands in the shaft or the stair it came up by. The open cells round it are closed as
// go_below closes its shaft (nightBelow.ts sealOverHead); where more is open than that closes (a cave near the top, the open
// surface) a shaft of its own three down first, then the roof. What the gear lacks and the inventory has is made at once, by the
// body's own gear chore (earlyGear.ts: between programs it would wait for this call's end). Then a declared wait (standstill.ts),
// the body eating and healing as ever, until the day or until the bot is fit; the climb goes on from there. The call's time over
// first: its words say to stay in and call again, and the next call comes by here again.
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { nightHour } from "./caution";
import { throwIfAborted, waitFor, type ActionContext } from "./context";
import { secondsToDay } from "./dayUp";
import { earlyGearWanted, makeEarlyGear } from "./earlyGear";
import { ActionError } from "./errors";
import { roundPos, runGoal, stopNavigation } from "./nav";
import { SEALED, SHAFT_DEPTH, SHAFT_NEAR, sealOverHead, shaftSpots, toMiddle } from "./nightBelow";
import { pillar } from "./pillar";
import { waitingOnPurpose } from "./standstill";

/** The call's time kept back for the climb's last stage: with less left once the wait is over, the next call climbs. */
export const CLIMB_LEFT_MS = 30_000;
/** The call's time kept back for its words. */
const WORDS_MS = 5_000;

export interface WaitOptions {
  /** What keeps the bot from the night at the surface now, in words; null by day, or once it is fit. */
  lacks: () => string | null;
  step: (line: string) => void;
  say: (bot: Bot, data: Record<string, unknown>) => void;
}

/** Walled in where it stands, else in a shaft of its own beside; sealOverHead's words (SEALED when it is), and how it got there. */
async function wallIn(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  stopNavigation(bot);
  await waitFor(ctx, () => bot.entity.onGround, 1500, 50);
  await toMiddle(ctx);
  const here = await sealOverHead(ctx);
  if (SEALED.test(here) || alreadyClosed(here)) return here;
  const feet = bot.entity.position.floored();
  const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => bot.blockAt(new Vec3(x, y, z));
  const spot = shaftSpots(lookup, { x: feet.x, y: feet.y, z: feet.z })[0];
  if (!spot) return `${here}; no ground within ${SHAFT_NEAR} for a shaft ${SHAFT_DEPTH} down`;
  try {
    if (spot.x !== feet.x || spot.y !== feet.y || spot.z !== feet.z) await runGoal(ctx, new goals.GoalBlock(spot.x, spot.y, spot.z), 5000, `to the shaft's column at (${spot.x}, ${spot.y}, ${spot.z})`);
    await toMiddle(ctx);
    await pillar(ctx, -SHAFT_DEPTH);
  } catch (error) {
    if (ctx.signal.aborted || (error instanceof ActionError && error.code === "aborted")) throw error;
    return `${here}; no shaft (${error instanceof Error ? error.message.slice(0, 160) : String(error)})`;
  }
  return `a shaft ${SHAFT_DEPTH} down, ${await sealOverHead(ctx)}`;
}

/** A seal of no cell: every side was rock already ("0 cobblestone over the head: ..."), or no block to ask for. */
const alreadyClosed = (words: string): boolean => /^not sealed: 0 blocks wanted/.test(words);

/**
 * The wait walled in under the top for the night (see the file's head). Null: the climb goes on (the day, the bot fit, or no way to
 * wall it in here: said); else the call's stop, its time over in there.
 */
export async function waitWalledIn(ctx: ActionContext, deadline: number, o: WaitOptions): Promise<string | null> {
  const { bot } = ctx;
  const lacks = o.lacks();
  if (!lacks) return null;
  const t0 = Date.now();
  let sealed = await wallIn(ctx);
  const closed = (): boolean => SEALED.test(sealed) || alreadyClosed(sealed);
  const at = (): string => {
    const p = roundPos(bot.entity.position);
    return `(${p.x}, ${p.y}, ${p.z})`;
  };
  const day = (): number => secondsToDay(bot.time?.timeOfDay ?? 6000);
  if (!closed()) {
    o.step(`at the top at night not fit for it (${lacks}), and not walled in at ${at()}: ${sealed}; on as it is`);
    o.say(bot, { wait: { at: roundPos(bot.entity.position), lacks, sealed } });
    return null;
  }
  o.step(`not fit for the night at the surface (${lacks}): walled in under the top at ${at()}, until day (in about ${day()} s) or until that is made good`);
  o.say(bot, { wait: { at: roundPos(bot.entity.position), lacks, sealed } });
  await waitingOnPurpose(bot, "walled in under the top for the night", async () => {
    while (o.lacks() !== null && Date.now() < deadline - WORDS_MS) {
      throwIfAborted(ctx);
      const gear = deadline - Date.now() > CLIMB_LEFT_MS ? earlyGearWanted(bot, { busy: false, fighting: false, hand: ctx.hand }) : null;
      if (gear) {
        const made = await makeEarlyGear(ctx, gear.plan).catch((error: unknown) => {
          if (ctx.signal.aborted) throw error;
          return error instanceof Error ? error.message.slice(0, 200) : String(error);
        });
        o.step(`walled in, ${gear.why}: ${made.slice(0, 200)}`);
        // Its table's place dug into the wall, or a step beside: closed again.
        sealed = await wallIn(ctx);
        if (!closed()) return;
        continue;
      }
      await waitFor(ctx, () => o.lacks() === null, Math.min(5000, Math.max(0, deadline - WORDS_MS - Date.now())), 500);
    }
  });
  const waited = Math.round((Date.now() - t0) / 1000);
  const still = o.lacks();
  o.say(bot, { waited: { at: roundPos(bot.entity.position), seconds: waited, lacks: still } });
  if (!closed()) {
    o.step(`the hole under the top at ${at()} open again and not closed: ${sealed}; on as it is`);
    return null;
  }
  if (still === null && deadline - Date.now() > CLIMB_LEFT_MS) {
    o.step(`the wait under the top over after ${waited} s: ${nightHour(bot.time?.timeOfDay ?? 6000) ? "the gear whole and the health full" : "day"}; up`);
    return null;
  }
  return still === null
    ? `walled in under the top at ${at()}, ready to go up now: call mc.findStronghold() again, it climbs out first itself`
    : `walled in under the top at ${at()} for the night (${still}); day in about ${day()} s. Stay in this hole (no digging, no walk, nothing to look for below) and call mc.findStronghold() again: it waits on in here and goes up by itself by day, or as soon as the gear is whole and the health full`;
}
