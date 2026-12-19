// Round dig1 (docs/phases/dig1.md): a dig follows its block with the look, tick by tick, and ends as a player's does. The owner's
// word of 2026-12-12 (translated): "he may only hit or dig what he is looking at right now, in his direct line of sight"; the case
// is tobyclara2's run 6-2 (vb-tobyclara2-06-toby-r2): a coal ore dug in water while the bot sank. From 1042.2 s to 1049.7 s of its
// recording the bot sank from y 61.8 to 58.5 with no look packet at all, the ore's break stages began anew, and the ore broke at
// 1049.66 s, after mc.mine had returned at 1048.99 s with nothing collected.
//
// The client (1.21.11; docs/phases/xh1.md section 1): while the button is held, each tick adds the block's
// progress under that tick's conditions (the tool, the eyes in water, the feet off the ground, the effects) and sends the dig's
// end (STOP) once it reaches 1. With the crosshair off the block that tick it sends ABORT and the progress is lost. The server,
// at STOP, takes the block's progress now times the ticks since the start plus one: under 0.7 it does not break the block then
// but goes on breaking it by itself, tick by tick, until it is done (its "delayed destroy"), whatever the player looks at or does,
// and an ABORT does not stop that.
//
// mineflayer's dig did none of this: it reckons the dig's time once, before it turns to the block, sends the end when that time
// is over, and makes the block air on its own side at once. Nothing turned the look in between. A dig begun on the ground or with
// the eyes over the water and gone on in it (five times slower each) sent its end far too early; the server then went on breaking
// the block by itself while the dig had already returned (6-2). A dig whose block left the crosshair or the reach went on to
// its end all the same.
//
// The rule (watchDig, under every dig with a look: vanilla.ts's bot.dig): mineflayer's own timer is pushed out of the way, and
// every physics tick of the dig, before that tick's movement packet goes out:
// - the look the server will have this tick, from the eyes it will have, must meet the block first (aim.ts lookMeets: its
//   collision or outline shape, nothing before it); when it does not, the look is turned to a point of the block that is seen
//   (vanilla.ts's sight rules: blockSight, past webs, past outlines), at most a flick a tick, and held there;
// - no point of the block seen within reach (gone out of reach, a block or a plant come before it, the look unable to follow):
//   the dig is given up (ABORT, as the client's) and refused with what took it out of the crosshair (cannot_dig);
// - the tick's progress is added under this tick's conditions (bot.digTime now); the end goes out once it reaches 1 and the
//   server's own check passes too (the progress now times the ticks since the start, 0.7 or more): never an end that the server
//   would leave to its delayed destroy. The end goes out after the tick's look; the block is made air on the bot's side then,
//   as mineflayer did.
// A block broken at once (digTime 0) or never (Infinity), and a dig with the look left out ("ignore"), are mineflayer's as before.
// Knob digWatchKnobs.on (DIG1=off: the line, mineflayer's own timer).
//
// head2 (docs/phases/head2.md; tobycm5 run 10, vb-tobycm5-10-toby, 2026-12-14): a dig begun while the physics stands. The watch
// counted a dig from its first physics tick on, and the clock (the physics stood) only a dig that a tick had begun. A body held
// on a boat's top has no tick at all (boatDrop.ts: the physics off until the boat is broken, mineflayer knows no entity to stand
// on): its digs' starts went out, mineflayer's timer was held off, and nothing ever sent the end. In the run goTo's boat landed
// under a bank's overhang (a grass block at (-325, 64, 22), air under it, water under that), the server set the bot on the boat's
// top with its head in the grass, free_head's dig of it began on the server at 1336.19 s of the recording and was never ended:
// the server's own count ran to 8.9 times the block (its break stage 89, a block breaks at 10) and the reaction ended at its
// limit, 555 times in 74 minutes, each cutting the model's program, while boat_top (the hold's way out) waits for free_head.
// 11o's own drill of the same landing (a cave's low roof) failed the same way since dig1. Now a dig whose start is out and that
// no tick has begun within STALL_MS is begun by the clock (stillBegun) and counted by it, the look kept on the block by the
// tick's own rule each time the clock counts. Knob digWatchKnobs.stillStart (HEAD2=off: the line a555372c, such a dig never
// ends).
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Vec3 } from "vec3";
import { TURN_DEG_PER_TICK, aimEyes, claimLook, fromPacket, lookAngle, lookToward, sentRotation, turnSteps, type Look } from "./aim";

function knobsFromEnv(): { on: boolean; endKeep: boolean; stillStart: boolean } {
  const v = (process.env.DIG1 ?? "").trim().toLowerCase();
  const b = (process.env.DIG1B ?? "").trim().toLowerCase();
  const h = (process.env.HEAD2 ?? "").trim().toLowerCase();
  return { on: !(v === "off" || v === "line"), endKeep: !(b === "off" || b === "line"), stillStart: !(h === "off" || h === "line") };
}

/**
 * dig1: the dig's watch; off, the line 928ecdf3 (mineflayer's timer: one dig time reckoned at the start, no look kept).
 * dig1b (`endKeep`, DIG1B=off: the line 70d8dd76): the look kept until the end is written. mineflayer's physics runs the ticks it
 * owes back to back after a late timer (physics.js doPhysics), so the end written after the tick that decided it went out after
 * the next tick's packet too, and that tick's look was no longer kept (wdig1's measurement: 1 of 6 digs while sinking ended off
 * the block).
 * head2 (`stillStart`, HEAD2=off: the line a555372c): a dig that no physics tick begins (the physics off from its start: a body
 * held on a boat's top) is begun and counted by the clock; off, it never ends.
 */
export const digWatchKnobs = knobsFromEnv();

/** The server's share at the dig's end under which it leaves the block to its delayed destroy. */
export const SERVER_END_SHARE = 0.7;
/** mineflayer's timer while the watch decides the end: the longest a timer can be (it is cleared when the dig ends). */
const HOLD_MS = 2_147_000_000;
/** Physics that stood this long (ms) while a dig is watched: the dig's time counted by the clock, as mineflayer's was. */
const STALL_MS = 300;

/** One dig's count. */
export interface DigCount {
  /** The progress (1 is broken). */
  progress: number;
  /** The ticks since the start. */
  ticks: number;
}

/**
 * dig1: one tick of a dig: the progress of a tick under this tick's conditions added (`msNow`, the game's time for the whole
 * block now, mineflayer's digTime: whole ticks), and whether the end goes out now: the progress 1 or more and the server's own
 * check passing (this tick's share times the ticks counted, which is one short of the server's count: on the safe side).
 */
export function digTick(count: DigCount, msNow: number): { count: DigCount; end: boolean } {
  const share = msNow > 0 && Number.isFinite(msNow) ? 50 / msNow : msNow === 0 ? 1 : 0;
  const next = { progress: count.progress + share, ticks: count.ticks + 1 };
  return { count: next, end: next.progress >= 1 - 1e-9 && share * next.ticks >= SERVER_END_SHARE - 1e-9 };
}

/**
 * head2 (pure): a dig that no physics tick has begun, asked each time the clock runs. `startOut`: mineflayer's start of it is out
 * (the block is the bot's dig target); `seen`: when the clock first found it so (0: not yet). Begun by the clock once the physics
 * has stood STALL_MS since then: a tick that comes sooner begins it as before. The time to keep as `seen`, and whether to begin.
 */
export function stillBegun(on: boolean, startOut: boolean, seen: number, now: number): { seen: number; begin: boolean } {
  if (!on || !startOut) return { seen: 0, begin: false };
  if (!seen) return { seen: now, begin: false };
  return { seen, begin: now - seen >= STALL_MS };
}

/** dig1: the words of a dig given up because its block left the crosshair (the model reads them in cannot_dig). */
export function lostWords(name: string, where: string, ms: number, why: string): string {
  return `cannot dig ${name} at ${where}: given up ${(ms / 1000).toFixed(1)} s into the dig, it left the crosshair: ${why}`;
}

/** dig1: what the watch counted, per bot (the server test reads it). */
export interface DigWatchReport {
  digs: number;
  /** Ticks on which the look was turned back onto the block. */
  turns: number;
  /** Digs given up, the block out of the crosshair. */
  lost: number;
  /** Ends held one tick or more for the server's check. */
  heldEnds: number;
  /** Digs counted by the clock (the physics stood). */
  stalled: number;
  /** head2: digs begun by the clock (no physics tick from their start). */
  still: number;
}

const reports = new WeakMap<Bot, DigWatchReport>();

export function digWatchReport(bot: Bot): DigWatchReport {
  let r = reports.get(bot);
  if (!r) {
    r = { digs: 0, turns: 0, lost: 0, heldEnds: 0, stalled: 0, still: 0 };
    reports.set(bot, r);
  }
  return r;
}

/** What vanilla.ts gives the watch: the block's sight from some eyes, and whether a look from them meets it first. */
export interface DigWatchHooks {
  /** A point of the block seen from `eyes` within reach, or why none is. */
  sight: (eyes: Vec3) => { point: Vec3 } | { why: string };
  /** Whether the look from `eyes` meets the block first, as a click would. */
  meets: (eyes: Vec3, look: Look) => boolean;
  /** The block's place in words, "(x, y, z)". */
  where: string;
  /** The error a dig given up rejects with. */
  lost: (words: string) => Error;
}

type DigBot = Bot & { targetDigBlock: Block | null; targetDigFace: number | null; _updateBlockState: (p: Vec3, id: number) => void };

/**
 * dig1: runs `start` (mineflayer's dig of `block`) under the watch (see the top). The same promise as mineflayer's, but for a dig
 * given up: that rejects with `hooks.lost` and the words.
 */
export function watchDig(bot: Bot, block: Block, start: () => Promise<void>, hooks: DigWatchHooks): Promise<void> {
  const startMs = bot.digTime(block);
  if (!digWatchKnobs.on || !(startMs > 0) || !Number.isFinite(startMs)) return start();
  const b = bot as DigBot;
  const report = digWatchReport(bot);
  report.digs += 1;
  // mineflayer reckons the dig's time once, first thing in its dig, before its first await: that one read gets the hold.
  const own = bot.digTime;
  (bot as { digTime: (block: Block) => number }).digTime = () => HOLD_MS;
  let digging: Promise<void>;
  try {
    digging = start();
  } finally {
    (bot as { digTime: (block: Block) => number }).digTime = own;
  }
  let count: DigCount = { progress: 0, ticks: 0 };
  let begun = 0;
  let lastTick = 0;
  let held = false;
  let ended = false;
  // dig1b: the end decided, not yet written (a tick run back to back with the one that decided it keeps the look still).
  let ending = false;
  let lost: string | null = null;
  const stop = (): void => {
    if (ended) return;
    ended = true;
    bot.removeListener("physicsTick", onTick);
    clearInterval(clock);
  };
  const end = (): void => {
    if (digWatchKnobs.endKeep) ending = true;
    else stop();
    // After this tick's movement packet: the server reads the end with the look of this tick (dig1b: or of the ticks run with it).
    queueMicrotask(() => {
      stop();
      if (b.targetDigBlock !== block) return;
      bot._client.write("block_dig", { status: 2, location: block.position, face: b.targetDigFace ?? 1 });
      b._updateBlockState(block.position, 0);
    });
  };
  const giveUp = (why: string): void => {
    stop();
    lost = why;
    report.lost += 1;
    if (b.targetDigBlock === block) bot.stopDigging();
  };
  const onTick = (): void => {
    if (ended) return;
    if (ending) {
      // dig1b: a tick run before the end went out: the look kept (turned back where it is seen), nothing counted or given up.
      keepLook(aimEyes(bot), false);
      return;
    }
    if (!begun) {
      // Still turning to it (the dig's own look): the dig begins with its start packet.
      if (b.targetDigBlock !== block) return;
      begun = Date.now();
    } else if (b.targetDigBlock !== block) {
      return stop();
    }
    lastTick = Date.now();
    if (!keepLook(aimEyes(bot), true)) return;
    const ms = own.call(bot, block);
    const next = digTick(count, ms);
    count = next.count;
    if (next.end) return end();
    if (count.progress >= 1 && !held) {
      held = true;
      report.heldEnds += 1;
    }
  };
  /** The look kept on the block this tick, or turned back onto a point of it seen; false: given up (only when `may`). */
  const keepLook = (eyes: Vec3, may: boolean): boolean => {
    const asked: Look = { yaw: bot.entity.yaw, pitch: bot.entity.pitch };
    const sentNow = sentRotation(bot);
    const sent = sentNow ? fromPacket(sentNow) : null;
    // The look this tick will carry: the one asked when the server has it already, else the one the server has, kept.
    const pending = !sent || lookAngle(asked, sent) > 0.05;
    const keep = pending ? sent : asked;
    if (keep && hooks.meets(eyes, keep)) {
      if (pending) {
        claimLook(bot);
        void bot.look(keep.yaw, keep.pitch, true);
      }
    } else {
      const seen = hooks.sight(eyes);
      if ("why" in seen) {
        if (may) giveUp(seen.why);
        return false;
      }
      const to = lookToward(eyes, seen.point);
      const step = turnSteps(keep ?? asked, to, TURN_DEG_PER_TICK)[0] ?? to;
      claimLook(bot);
      void bot.look(step.yaw, step.pitch, true);
      report.turns += 1;
      if (!hooks.meets(eyes, step)) {
        if (may) giveUp(`the look could not follow it (${lookAngle(keep ?? asked, to).toFixed(0)} degrees in a tick)`);
        return false;
      }
    }
    return true;
  };
  // The physics stood (no tick for STALL_MS): the rest of the dig counted by the clock, as mineflayer's timer did.
  let clockAt = 0;
  // head2: when the clock first found the dig's start out with no tick to begin it.
  let startSeen = 0;
  const clock = setInterval(() => {
    if (ended || ending) return;
    if (!begun) {
      // head2: no physics tick came to begin it (the physics off: a body held on a boat's top): begun by the clock.
      const still = stillBegun(digWatchKnobs.stillStart, b.targetDigBlock === block, startSeen, Date.now());
      startSeen = still.seen;
      if (!still.begin) return;
      begun = startSeen;
      report.still += 1;
    }
    if (b.targetDigBlock !== block) return stop();
    const now = Date.now();
    if (now - lastTick < STALL_MS) {
      clockAt = 0;
      return;
    }
    // head2: a dig no tick ever counted keeps its look by the tick's rule here (turned back onto the block, given up out of sight).
    if (!lastTick && digWatchKnobs.stillStart && !keepLook(aimEyes(bot), true)) return;
    if (!clockAt) {
      clockAt = lastTick || begun;
      report.stalled += 1;
    }
    const ms = own.call(bot, block);
    count = { progress: count.progress + (ms > 0 ? (now - clockAt) / ms : 1), ticks: count.ticks };
    clockAt = now;
    if (count.progress >= 1) end();
  }, 100);
  bot.on("physicsTick", onTick);
  return digging.then(
    () => {
      stop();
    },
    (error: unknown) => {
      stop();
      if (lost !== null) throw hooks.lost(lostWords(block.name, hooks.where, begun ? Date.now() - begun : 0, lost));
      throw error;
    }
  );
}
