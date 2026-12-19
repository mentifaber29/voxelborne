// Round endbow1 (docs/phases/endbow1.md), the owner's word of 2026-12-14 (translated): "can you look at old runs that came into
// the End too, how it stood there with bow and arrows: did the bot own a bow, which belongs to the basic kit? And did it carry
// arrows? Were these used, and the possible ones crafted before the entry? Does it use them in the End even when it does not
// carry the minimum count? It should, at least."
//
// The 30 whole runs with a trace that reached the End (2026-11-29 to 2026-12-14, read with tools/endbow1/endbow.py, a scratch tool not published; the table is in the
// record): 13 carried a bow in, 14 arrows with no bow to shoot them, 3 neither. In the End nothing holds the bow back, in the
// code (bowLock.ts: free in the End whatever the count; crystalHand.ts shootOrSmash: by hand only with no bow or no arrow) or in
// the traces: all 13 shot every arrow they carried, also 2, 2, 4, 5, 6 and 9 of them (cm4ga-03 had 2 left at its time limit),
// and no trace has the lock's words in the End. What was left unmade at the entry, with a bow carried:
// - the one flint 13o keeps "for the portal's light" while no flint and steel is carried (earlyGear.ts bowPlan) was kept at the
//   End's portal too, where nothing is lit any more: z18c-s3 (7 feathers), z25a (2) and cm4ga-03 (5) stepped in with it, 4
//   arrows each (z18c-s3 and cm4ga-03's model crafted them in the fight, cm4ga-03 after 27 minutes of towers), and z29c's room
//   threw it 3 minutes before the step in with 19 feathers and 2 arrows carried;
// - the flint for the feathers left was never made of gravel after the Nether (11k, the owner's word of 2026-11-26: "on the
//   way to the End, after he has thrown the eyes of ender, he should make the remaining feathers into arrows too and get the
//   flints needed for it out of gravel"): the stronghold pack leaves it to the model (helpers.flintFromGravel), and on that leg
//   no program did it in any of the 30 runs, while the body keeps 16 gravel for exactly that (junk.ts SPOIL_KEEP). Six of the 13 came to
//   the portal with a bow, feathers and gravel and too little flint: z29c 19 feathers, 16 gravel, 2 arrows; z30a 18, 3, 12;
//   z18c-s3 7, 16, 34; z27e 6, 12, 39 (and no stick or wood); cm4ga-03 5, 16, 4; z13e-s5 4, 16, 23.
//
// So, at the End kit's step at the portal (endKit.ts endKitAtPortal), each behind its knob (off: the line f3546ef2):
// - everyFlint (END_EVERY_FLINT=off: 13o's flint kept everywhere): at the End's portal and in the End no flint is kept back from
//   the arrows (earlyGear.ts bowPlan). Before that, in the overworld and the Nether, 13o's flint stays (a portal a ghast put out
//   is lit again with it).
// - gravelFlint (END_GRAVEL_FLINT=off: none made): with a bow carried, feathers beyond the flint carried and gravel carried, the
//   body makes the flint of that gravel before the step in, as helpers.flintFromGravel does (the archery pack, 6f: a gravel
//   block set down beside the bot and mined again, flint 1 time in 10, else the gravel back), up to the feathers left, the
//   sticks' wood and a stack of arrows in all (END_ARROWS_STACK), END_FLINT_MS a call at most; then the arrows. Only the gravel
//   carried: none is looked for (the owner's "no extra hunts").
// What stays: the bow lock outside the End, the gate's 32 arrows with a bow, 192 blocks or the pickaxes, the crystals by hand,
// the chicken watcher, and no hunt for string, feathers or gravel.
//
// Round endbow2 (docs/phases/endbow2.md), the owner's replies of 2026-12-14 to endbow1's questions. First (translated):
// "before the step through the end portal he should craft arrows only when he also has a bow or can make himself one. Not
// that he crafts arrows without a bow. The gravel he should make into flint too, but not only 5 minutes at most: as long
// until he either can make no more arrows because the feathers or the wood or the gravel itself run out, or when he has
// reached the 32 limit." Then, narrowing the first sentence (translated): "he can still make arrows also when he
// has no bow, so there should be no extra lock, because the two things are independent of each other. I mean only that
// before the step into the End he should not, say, spend extra time making gravel into flints to craft himself arrows when
// he has no bow at all or cannot make himself one, since that would only be wasted time. So I meant this rule only narrowly
// for this exact case." So no craft of arrows is refused anywhere, and two things change here, each behind its knob (off:
// the line 4879e996):
// - bowToMake (END_FLINT_BOW_TO_MAKE=off: endbow1's, a bow carried only): the flint is made of the gravel with a bow carried
//   or one that can be made of what is carried (3 string and 3 sticks' worth of sticks or wood; the kit's step makes the bow
//   first, earlyGear.ts bowPlan). With no bow and no bow to make, none is made: no time spent on arrows nothing shoots.
// - flintToGate (END_FLINT_TO_GATE=off: endbow1's, a stack of 64 arrows and END_FLINT_MS a call): the flint's making has no
//   limit of time any more and goes up to the gate's 32 arrows (END_FLINT_ARROWS), not a stack: it ends when the flint wanted
//   is made (the arrows then reach 32, or the feathers or the sticks' wood are used up), when the gravel is used up, or when
//   MISSES rounds failed in a row (no cell to set the gravel down in). A call a reflex cut goes on at the next
//   mc.enterPortal, as before.
//
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { countInventory } from "../core/worldState";
import { mine, placeNearby } from "./blocks";
import type { ActionContext } from "./context";
import { beginWait } from "./standstill";

const knob = (name: string): boolean => (process.env[name] ?? "on").trim().toLowerCase() !== "off";

export const endBowKnobs = {
  /** At the End's portal and in the End no flint is kept for a portal's light (off: 13o's one flint kept there too). */
  everyFlint: knob("END_EVERY_FLINT"),
  /** At the End's portal the flint for the feathers left is made of the gravel carried (off: none made). */
  gravelFlint: knob("END_GRAVEL_FLINT"),
  /**
   * endbow2: that flint is made until no more arrows can be made or the arrows reach the gate's 32, with no limit of time
   * (off, END_FLINT_TO_GATE=off: endbow1's, a stack of 64 arrows and END_FLINT_MS a call).
   */
  flintToGate: knob("END_FLINT_TO_GATE"),
  /**
   * endbow2: that flint is made with a bow carried or one that can be made of what is carried, 3 string and the sticks or
   * wood for it (off, END_FLINT_BOW_TO_MAKE=off: endbow1's, only with a bow carried).
   */
  bowToMake: knob("END_FLINT_BOW_TO_MAKE")
};

/** Arrows in all the flint is made for on endbow1's line: a stack (bowLock.ts BOW_LOCK_ARROWS: the End's 10 crystals with a margin). */
export const END_ARROWS_STACK = 64;
/**
 * endbow2, the owner's word of 2026-12-14: the flint is made until the arrows reach "the 32 limit", the gate's arrows' way
 * (endKit.ts END_GATE_ARROWS; kept here as a number of its own, endKit.ts imports this file: a unit test holds the two equal).
 */
export const END_FLINT_ARROWS = 32;
/** Arrows a craft makes of 1 flint, 1 stick and 1 feather. */
export const ARROWS_A_CRAFT = 4;
/** endbow1's line (endBowKnobs.flintToGate off): the flint's making at the portal at most this long a call (the stone bricks' END_BLOCKS_MS). */
export const END_FLINT_MS = 300_000;
/** The arrows the flint is made up to now: the gate's 32 (endbow2), a stack with flintToGate off. */
export const flintArrowsCap = (knobs: { flintToGate: boolean } = endBowKnobs): number => (knobs.flintToGate ? END_FLINT_ARROWS : END_ARROWS_STACK);
/** The flint's making's limit of time a call now: none (endbow2), END_FLINT_MS with flintToGate off. */
export const flintLimitMs = (knobs: { flintToGate: boolean } = endBowKnobs): number | null => (knobs.flintToGate ? null : END_FLINT_MS);
/** Rounds that failed one after the other end it (no cell to set the gravel down in, a dig refused). */
const MISSES = 3;
/** Seconds a flint takes on average, for the start's words (endbow1's drill: 2.1 s a round, 11.5 rounds a flint; the game's 1 in 10). */
export const FLINT_SECONDS = 20;
/**
 * The gravel is set down this near where the making began (across): the bot steps to each drop, and the nearest free cell
 * lay on the same side every round (the round's first drill: 11 blocks off after 46 rounds).
 */
export const FLINT_HOME = 3;

const ARROW_NAMES = ["arrow", "spectral_arrow", "tipped_arrow"];

export interface FlintView {
  /** Item counts of the 36 slots. */
  carried: Readonly<Record<string, number>>;
  /** Free slots of the 36. */
  free: number;
}

export interface FlintPlan {
  /** Flint to make of the gravel carried; 0: none. */
  want: number;
  why: string;
  /** endbow2: no bow is carried and the plan counts on the one the string and the sticks carried make (bowToMake). */
  bowToMake?: boolean;
}

/** endbow2: a bow's makings (earlyGear.ts BOW_STRING and its 3 sticks). */
export const BOW_STRING_NEEDED = 3;
export const BOW_STICKS_NEEDED = 3;

/**
 * endbow2 (pure): whether a bow can be made of what is carried: 3 string and 3 sticks' worth of sticks, planks or logs
 * (sticksWorth). The owner's "or can make himself one".
 */
export function bowMakeable(carried: Readonly<Record<string, number>>): boolean {
  return (carried.string ?? 0) >= BOW_STRING_NEEDED && sticksWorth(carried) >= BOW_STICKS_NEEDED;
}

/** Sticks the wood carried makes: a plank 2 (2 planks make 4), a log 8. */
export function sticksWorth(carried: Readonly<Record<string, number>>): number {
  let n = carried.stick ?? 0;
  for (const [name, count] of Object.entries(carried)) {
    if (count <= 0 || name.startsWith("stripped_")) continue;
    if (/_planks$/.test(name)) n += 2 * count;
    else if (/_(log|stem)$/.test(name)) n += 8 * count;
  }
  return n;
}

/**
 * endbow1: the flint to make of the gravel carried at the End's portal (pure): a bow carried (arrows count only with a bow to
 * shoot them, 18n), feathers beyond the flint carried, gravel, and sticks or wood for the crafts; so many that the arrows carried
 * and made come to a stack at most. With no flint carried its stack needs a free slot. endbow2 (`flintToGate`): to the gate's 32
 * arrows (flintArrowsCap), not a stack: with 32 or more carried none is made. endbow2 (`bowToMake`, the owner's second word):
 * with no bow carried, also when one can be made of what is carried (bowMakeable; its 3 sticks are not the arrows'); with no
 * bow and none to make, none: no time spent at the portal on flint for arrows nothing shoots.
 */
export function gravelFlintPlan(view: FlintView, knobs: { everyFlint: boolean; gravelFlint: boolean; flintToGate?: boolean; bowToMake?: boolean } = endBowKnobs): FlintPlan {
  if (!knobs.gravelFlint) return { want: 0, why: "off" };
  const c = view.carried;
  const hasBow = (c.bow ?? 0) > 0;
  const bowToMake = !hasBow && knobs.bowToMake === true && bowMakeable(c);
  if (!hasBow && !bowToMake) return { want: 0, why: knobs.bowToMake === true ? `no bow carried and none to make (${c.string ?? 0} of ${BOW_STRING_NEEDED} string)` : "no bow carried" };
  const feathers = c.feather ?? 0;
  if (feathers === 0) return { want: 0, why: "no feather carried" };
  const gravel = c.gravel ?? 0;
  if (gravel === 0) return { want: 0, why: "no gravel carried" };
  const arrows = ARROW_NAMES.reduce((n, name) => n + (c[name] ?? 0), 0);
  // The flint the arrows' plan uses here: every one (everyFlint), else all but 13o's one while no flint and steel is carried.
  const flint = Math.max(0, (c.flint ?? 0) - (knobs.everyFlint || (c.flint_and_steel ?? 0) > 0 ? 0 : 1));
  // endbow2 (flintToGate): up to the gate's 32 arrows; endbow1's line (off, or none given): a stack.
  const cap = flintArrowsCap({ flintToGate: knobs.flintToGate === true });
  const toStack = Math.ceil(Math.max(0, cap - arrows) / ARROWS_A_CRAFT);
  // endbow2: a bow to make takes 3 of the sticks first.
  const sticks = sticksWorth(c) - (bowToMake ? BOW_STICKS_NEEDED : 0);
  const crafts = Math.min(feathers, toStack, sticks);
  const want = Math.min(gravel, crafts - flint);
  if (want <= 0) {
    if (toStack === 0) return { want: 0, why: cap === END_ARROWS_STACK ? `${arrows} arrows carried, a stack` : `${arrows} arrows carried, the gate's ${cap}` };
    if (sticks <= 0) return { want: 0, why: bowToMake ? "no stick and no wood for one beyond the bow's 3" : "no stick and no wood for one" };
    return { want: 0, why: `the flint carried (${c.flint ?? 0}) covers the ${crafts} arrow craft${crafts === 1 ? "" : "s"} left` };
  }
  if ((c.flint ?? 0) === 0 && view.free < 1) return { want: 0, why: "no free slot for the flint" };
  return { want, why: `${bowToMake ? `${c.string ?? 0} string for a bow` : "a bow"}, ${arrows} arrow${arrows === 1 ? "" : "s"}, ${feathers} feather${feathers === 1 ? "" : "s"}, ${c.flint ?? 0} flint and ${gravel} gravel carried`, ...(bowToMake ? { bowToMake: true } : {}) };
}

/** The bot's side of gravelFlintPlan. */
export function flintViewOf(bot: Bot): FlintView {
  return { carried: countInventory(bot.inventory.slots), free: bot.inventory.emptySlotCount() };
}

/** What a flint lying beside it is lost to, or burns or carries it off. */
const LOSES_A_DROP = new Set(["lava", "fire", "soul_fire", "water", "bubble_column", "end_portal", "nether_portal", "cactus", "magma_block"]);

/**
 * endbow1: why a cell is no place to set the gravel down and mine it (pure): its drop pops up where the block stood, and in the
 * end portal's room the portal's lava and the open portal lie a block from the frames. Null when the eight cells round it and
 * the nine under it hold none of them, and it lies within FLINT_HOME of `home` (where the making began), when given.
 */
export function flintCellRefusal(
  nameAt: (x: number, y: number, z: number) => string | undefined,
  cell: { x: number; y: number; z: number },
  home?: { x: number; z: number }
): string | null {
  if (home && Math.max(Math.abs(cell.x - Math.floor(home.x)), Math.abs(cell.z - Math.floor(home.z))) > FLINT_HOME) return `more than ${FLINT_HOME} from where the making began`;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      for (const dy of [0, -1]) {
        if (dx === 0 && dz === 0 && dy === 0) continue;
        const name = nameAt(cell.x + dx, cell.y + dy, cell.z + dz);
        if (name && LOSES_A_DROP.has(name)) return `${name} beside it: the flint would be lost`;
      }
    }
  }
  return null;
}

export interface FlintMade {
  /** Flint made (the count carried now less the count at the start). */
  flint: number;
  /** Gravel blocks set down and mined again. */
  rounds: number;
  /** Gravel carried now. */
  gravelLeft: number;
  seconds: number;
  /** Why it ended short of `want`, when it did. */
  why?: string;
}

/**
 * endbow1: flint of the gravel carried, as the archery pack's helpers.flintFromGravel makes it (6f, measured there: about 10
 * rounds a flint, 2 s a round): a gravel block set down on the ground within reach (blocks.ts placeNearby, never beside lava,
 * water or a portal) and mined again, until `want` more flint are carried, the gravel is used up, `limitMs` is over or MISSES
 * rounds failed in a row. A cut from outside is thrown on (the call's next start goes on with the rest). endbow2
 * (endBowKnobs.flintToGate): `limitMs` null, no limit of time (flintLimitMs); the other three ends stay.
 * A wait declared to the standstill watch while it lasts (standstill.ts, 12k: a block set down and dug again where it stood,
 * the items carried as 30 s before, is "work undone" there, and between two flints 30 s pass 1 time in 5): the work is
 * bounded by its gravel, its time and its misses.
 */
export async function flintOfGravel(ctx: ActionContext, want: number, limitMs: number | null = flintLimitMs()): Promise<FlintMade> {
  const { bot } = ctx;
  const count = (name: string): number => countInventory(bot.inventory.slots)[name] ?? 0;
  const nameAt = (x: number, y: number, z: number): string | undefined => bot.blockAt(new Vec3(x, y, z))?.name;
  const start = count("flint");
  const home = { x: bot.entity.position.x, z: bot.entity.position.z };
  const t0 = Date.now();
  let rounds = 0;
  let misses = 0;
  let why: string | undefined;
  const waitOver = beginWait(bot, "making flint of the gravel carried");
  try {
    while (count("flint") - start < want) {
      if (count("gravel") === 0) {
        why = "the gravel is used up";
        break;
      }
      if (limitMs !== null && Date.now() - t0 > limitMs) {
        why = `${Math.round(limitMs / 60_000)} min are over`;
        break;
      }
      try {
        const set = await placeNearby(ctx, "gravel", { refuse: (cell) => flintCellRefusal(nameAt, cell, home) });
        await mine(ctx, set.placed.position, { vein: false });
        rounds += 1;
        misses = 0;
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        misses += 1;
        if (misses >= MISSES) {
          why = (error instanceof Error ? error.message : String(error)).slice(0, 160);
          break;
        }
      }
    }
  } finally {
    waitOver();
  }
  return { flint: count("flint") - start, rounds, gravelLeft: count("gravel"), seconds: Math.round((Date.now() - t0) / 100) / 10, ...(why ? { why } : {}) };
}

/**
 * The words of the flint's making at the portal (model-facing: end_kit lines at its start, its end and a cut, and the
 * observation's line of what the body does now while it runs, bodyNow.ts).
 */
export const endFlintSaid = {
  // endbow2 (model-facing): with no limit of time the line names none; it says what ends the making (flintLimitMs null).
  start: (why: string, want: number, limitMs: number | null = flintLimitMs()): string =>
    `${why}: making ${want} flint of the gravel carried for ${ARROWS_A_CRAFT * want} more arrows before the step in (a gravel block set down and mined again, flint 1 time in 10; ${limitMs === null ? `until they are made or the gravel is used up, about ${FLINT_SECONDS} s a flint` : `at most ${Math.round(limitMs / 60_000)} min a call`}); a call cut meanwhile goes on with the rest at the next mc.enterPortal`,
  step: (want: number, got: number): string => `making flint of the gravel carried at the end portal for the End's arrows before it steps in (${got} of ${want} flint so far)`,
  ends: "then the arrows are made and it steps in; a call cut here goes on with the rest at the next mc.enterPortal",
  cut: (got: number, want: number): string => `the flint's making for the End's arrows cut (${got} of ${want} flint made); the next mc.enterPortal makes the rest before the step in`,
  done: (made: FlintMade, want: number): string =>
    `${made.flint} of ${want} flint made of the gravel carried in ${made.rounds} round${made.rounds === 1 ? "" : "s"} (${made.seconds} s, ${made.gravelLeft} gravel left)${made.why ? `: ${made.why}` : ""}`
};
