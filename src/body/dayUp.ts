// Round 14w, the owner's word (2026-11-30, translated): "In any case he should go back up to the surface when it is
// day and not stay down there; when it is night he can go down, true, but there he should then at most top up the gear
// again, so when armour is missing, or tools, make them again as at the start; still, when it is day he should go back to
// the surface, or also when he then has full gear again and enough food still".
//
// z14d-s4 (the line d64ef2a1, server 4): the stronghold 1,900 blocks south of the bot's portal, 620 of them walked at the
// surface in 15 minutes (196 to 211). The night in a snowy plain brought three flights within 2 minutes, and 7q's way below
// (nightBelow.ts goBelow: "mine on from here until day ...; go up only by day") three times (213.6, 214.4 and 217.5, 219.0);
// the model dug mc.digDown 40 after each. At 220 the day came, the model called mc.findStronghold from y 42; its leg (a goTo
// to a column 160 blocks on, `GoalNearXZ`: the column at any height) went up the stair, 60 blocks on at the surface and
// then down a cave to y 19, and ended there; every leg after it started below and stayed below (the pathfinder's cheapest
// way to a column is the cave or the tunnel it is in): to y -44 through deepslate and tuff, "no path", timeouts, 570
// blocks in 33 minutes; 200 more in 30 minutes, up by pillars into water. Nothing in the body brings the bot up by day: only
// mc.gatherFood climbs first (gatherFood.ts climbUp), and goBelow's words leave the way up to the model.
//
// So (knobs dayUpKnobs, each off the line's):
// - `legs`: a leg of mc.findStronghold (its long walk at the surface, strongholdSearch.ts walkTo with a step) by day with the
//   bot below ground climbs to the surface first (gatherFood.ts's climb: stages up toward the nearest dry column, out of the
//   water at the top), then walks; a climb that did not get up leaves the leg to go on from where it is (not tried again
//   for CLIMB_AGAIN_MS). By day whatever brought the bot below (the night, a leg's cave, the portal's depth).
// - `night`: at night after the way below (goBelow sealed: noteWentBelow) the stay below is for the gear only: goBelow's
//   words name what the gear lacks (an armour slot empty or its piece worn out, no pickaxe of stone or better, no sword, no
//   shield) and how it is made again, and say up by day or once the gear is whole with UP_FOOD meals; the search's legs
//   meanwhile stop with those words (no walk at night from the shaft: up into the night it left, or a tunnel), and climb once
//   the gear is whole again with the food (when it went below whole, the night stays below: the surface was not workable
//   even so, and up at once would only send it below again).
// Why the legs and the words, not a reflex that climbs between programs: by day the work below goes on where the model
// wants it (6p: mining is the same by day and by night; a reflex would pull the bot out of a strip mine for iron), and the
// walk that wants the surface is the body's own call; the night's rule is the model's to keep (it chooses the restocking),
// the body's legs keep it where they would break it.
import type { Bot } from "mineflayer";
import { countInventory, normalizeDimension } from "../core/worldState";
import { countMeals } from "../core/meals";
import { nightHour } from "./caution";
import { chooseWeapon } from "./combat";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";
import { climbToSurface, undergroundAt } from "./gatherFood";
import { shieldNow } from "./gearDanger";
import { KIT_FOOD } from "./netherKit";
import { wornOut } from "./caution";

export const dayUpKnobs = {
  /** By day a leg of the stronghold search from below ground climbs to the surface first. */
  legs: true,
  /** At night after the way below: below only the gear made again; up once it is whole with the food, else by day. */
  night: true
};

/** A way below this long ago or less is tonight's (a night is 10 minutes at 20 ticks a second; slack for a slow server). */
export const WENT_BELOW_MS = 12 * 60_000;
/** Enough food to go up with: the Nether gate's (netherKit.ts KIT_FOOD). */
export const UP_FOOD = KIT_FOOD;
/** After a climb that did not get up, not again for this long. */
export const CLIMB_AGAIN_MS = 120_000;
/** The day for the way up: the monsters' night over (caution.ts nightHour: until 500). */
export const DAY_FROM = 500;

type Slot = "head" | "chest" | "legs" | "feet";
const PIECE: Readonly<Record<Slot, string>> = { head: "helmet", chest: "chestplate", legs: "leggings", feet: "boots" };
/** Iron ingots a piece takes (earlyGear.ts ARMOUR_COST). */
const INGOTS: Readonly<Record<Slot, number>> = { head: 5, chest: 8, legs: 7, feet: 4 };

export interface GearHave {
  /** Each armour slot: the piece worn and whether it is worn out (caution.ts wornOut: under 15 % left), or null. */
  worn: Record<Slot, { name: string; wornOut: boolean } | null>;
  /** A pickaxe of stone or better carried. */
  pickaxe: boolean;
  /** A sword or an axe to fight with. */
  weapon: boolean;
  shield: boolean;
}

/** What the gear lacks (pure): an empty armour slot or a worn-out piece, no pickaxe of stone or better, no weapon, no shield. */
export function gearMissing(h: GearHave): string[] {
  const out: string[] = [];
  for (const slot of ["head", "chest", "legs", "feet"] as const) {
    const w = h.worn[slot];
    if (!w) out.push(PIECE[slot]);
    else if (w.wornOut) out.push(`${PIECE[slot]} (the ${w.name} worn out)`);
  }
  if (!h.pickaxe) out.push("a pickaxe");
  if (!h.weapon) out.push("a sword");
  if (!h.shield) out.push("a shield");
  return out;
}

export function gearHaveOf(bot: Bot): GearHave {
  const slots = bot.inventory?.slots ?? [];
  const at = (i: number): { name: string; wornOut: boolean } | null => {
    const it = slots[i] as unknown as { name: string; maxDurability?: number; durabilityUsed?: number } | null | undefined;
    return it ? { name: it.name, wornOut: wornOut(it) } : null;
  };
  return {
    worn: { head: at(5), chest: at(6), legs: at(7), feet: at(8) },
    pickaxe: bot.inventory.items().some((i) => /^(stone|iron|diamond|netherite)_pickaxe$/.test(i.name)),
    weapon: chooseWeapon(bot) !== null,
    shield: shieldNow(bot)
  };
}

/**
 * How what the gear lacks is made again below (pure): the armour of iron (the ingots it takes and those carried; the body
 * smelts the raw iron and makes and wears the pieces itself, earlyGear.ts), a pickaxe, a sword, a shield.
 */
export function restockWords(missing: readonly string[], carried: Readonly<Record<string, number>>): string {
  const parts: string[] = [];
  const pieces = (["head", "chest", "legs", "feet"] as const).filter((s) => missing.some((m) => m.startsWith(PIECE[s])));
  if (pieces.length > 0) {
    const ingots = pieces.reduce((n, s) => n + INGOTS[s], 0);
    const have = (carried.iron_ingot ?? 0) + (carried.raw_iron ?? 0);
    const names = pieces.map((s) => PIECE[s]).join(", ");
    // The drill's night case: 4 ingots carried for the boots, and the words sent it to mine one more.
    parts.push(
      have >= ingots
        ? `the ${names} of the iron carried (${ingots} ingots, ${have} carried): the body smelts the raw iron and makes and wears the pieces itself between programs`
        : `iron for the ${names} (${ingots} ingots, ${have} iron carried): mc.stripMine({ want: { iron: ${ingots - have} } }) from here; the body smelts the raw iron and makes and wears the pieces itself`
    );
  }
  if (missing.includes("a pickaxe")) parts.push("a pickaxe: the body makes one itself of 3 cobblestone and 2 sticks at a table");
  if (missing.includes("a sword")) parts.push('a sword: mc.craft("stone_sword", 1) (2 cobblestone and a stick)');
  if (missing.includes("a shield")) parts.push("a shield: the body makes one of 1 iron ingot and 6 planks of one kind");
  return parts.join("; ");
}

/** Seconds until the day for the way up (DAY_FROM) from a time of day. */
export function secondsToDay(time: number): number {
  const t = ((time % 24000) + 24000) % 24000;
  return Math.round((((DAY_FROM - t) % 24000) + 24000) % 24000 / 20);
}

interface WentBelow {
  at: number;
  /** The gear whole when it went below (gearMissing empty). */
  whole: boolean;
}
const wentBelow = new WeakMap<Bot, WentBelow>();
const climbFailed = new WeakMap<Bot, number>();

/** nightBelow.ts goBelow: the bot sealed below for the night, its gear whole or not. */
export function noteWentBelow(bot: Bot, whole: boolean, now = Date.now()): void {
  wentBelow.set(bot, { at: now, whole });
}

/** For the tests: tonight's way below forgotten, the failed climbs too. */
export function forgetWentBelow(bot: Bot): void {
  wentBelow.delete(bot);
  climbFailed.delete(bot);
}

export interface UpState {
  /** Below ground (gatherFood.ts undergroundAt). */
  below: boolean;
  /** The monsters' night (caution.ts nightHour), in the overworld. */
  night: boolean;
  /** Tonight's way below (within WENT_BELOW_MS), or null. */
  went: { whole: boolean } | null;
  missing: readonly string[];
  meals: number;
}

export type UpCall = { what: "up"; why: string } | { what: "stay"; why: string };

/** Whether a leg at the surface climbs first, stays below (the night's rule), or goes as on the line (null). Pure. */
export function judgeUp(s: UpState): UpCall | null {
  if (!s.below) return null;
  if (!s.night) return dayUpKnobs.legs ? { what: "up", why: "day, the bot below ground" } : null;
  if (!dayUpKnobs.night || !s.went) return null;
  if (s.went.whole) return { what: "stay", why: "the night at the surface did not let the bot work even with its gear whole: below until day" };
  if (s.missing.length === 0 && s.meals >= UP_FOOD) return { what: "up", why: `the gear whole again and ${Math.floor(s.meals)} meals carried` };
  const lacks = s.missing.length > 0 ? `the gear lacks ${s.missing.join(", ")}` : `only ${Math.floor(s.meals)} of ${UP_FOOD} meals`;
  return { what: "stay", why: `below at night only the gear is made again (${lacks})` };
}

/** The state for judgeUp now; tonight's way below forgotten once the bot is out of the ground or the record is old. */
export function upStateOf(bot: Bot, now = Date.now()): UpState {
  const below = normalizeDimension(bot.game?.dimension) === "overworld" && undergroundAt(bot);
  const time = bot.time?.timeOfDay ?? 6000;
  const night = nightHour(time);
  const rec = wentBelow.get(bot);
  if (rec && (!below || now - rec.at > WENT_BELOW_MS)) wentBelow.delete(bot);
  const went = rec && below && now - rec.at <= WENT_BELOW_MS ? { whole: rec.whole } : null;
  const inventory = countInventory(bot.inventory.slots);
  return { below, night, went, missing: gearMissing(gearHaveOf(bot)), meals: countMeals(inventory) };
}

/** The night's words for a stay below: why, what to make again and how, when up (the model's; goBelow's and a leg's stop). */
export function stayWords(bot: Bot, why: string, missing: readonly string[]): string {
  const time = bot.time?.timeOfDay ?? 6000;
  const restock = missing.length > 0 ? `: ${restockWords(missing, countInventory(bot.inventory.slots))}` : "";
  return `${why}${restock}. Nothing else below at night (no long walk or tunnel); up to the surface by day (the time from ${DAY_FROM}, in about ${secondsToDay(time)} s)${missing.length > 0 ? ` or as soon as the gear is whole with ${UP_FOOD} meals` : ""}: mc.findStronghold's legs climb up first themselves then`;
}

/**
 * Before a leg of the stronghold search (strongholdSearch.ts walkTo with a step): up to the surface first by day (or at
 * night once restocked after the way below), the step told; at night below after the way below and not restocked, throws
 * (the search stops with the night's words). A climb that did not get up: the leg from where it is, not again for a while.
 */
export async function upFirst(ctx: ActionContext, deadline: number, step: (line: string) => void): Promise<void> {
  const { bot } = ctx;
  if (!dayUpKnobs.legs && !dayUpKnobs.night) return;
  const s = upStateOf(bot);
  const call = judgeUp(s);
  if (!call) return;
  if (call.what === "stay") {
    const words = stayWords(bot, call.why, s.missing);
    step(`no leg from below at night: ${words}`);
    throw new ActionError("failed", `no leg from below at night: ${words}`);
  }
  const failedAt = climbFailed.get(bot);
  if (failedAt !== undefined && Date.now() - failedAt < CLIMB_AGAIN_MS) return;
  const from = bot.entity.position.floored();
  const t0 = Date.now();
  step(`${call.why}: up to the surface first, from y ${from.y}`);
  bot.emit("day_up" as never, { from: { x: from.x, y: from.y, z: from.z }, why: call.why } as never);
  const stop = await climbToSurface(ctx, deadline, {
    say: (b, data) => {
      try {
        (b.emit as (event: string, data: unknown) => boolean)("day_up", data);
      } catch {
        // the trace's trouble only
      }
    }
  });
  const p = bot.entity.position.floored();
  if (stop || undergroundAt(bot)) {
    // A shallow hole (go_below's shaft: the ground's top at the head's height over it) gives the climb no column to aim at
    // (gatherFood.ts surfaceSpot looks from 3 over the feet); it tried nothing, and the leg's own walk goes up through the
    // seal (the drill's night case: out in 3 to 6 s): not held against a later climb.
    if (!(stop && /^no way up: no dry ground over the bot/.test(stop))) climbFailed.set(bot, Date.now());
    step(`the climb up: ${stop ?? `still below ground at y ${p.y}`}; the leg from here`);
    return;
  }
  wentBelow.delete(bot);
  step(`up at (${p.x}, ${p.y}, ${p.z}) from y ${from.y} in ${Math.round((Date.now() - t0) / 1000)} s; the leg at the surface`);
}
