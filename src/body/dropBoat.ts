// Round down1 (docs/phases/down1.md), the owner's word of 2026-12-26 (translated): "For such descents he can normally use a
// water bucket and just jump down, or place a boat, get in and ride down, which does him no damage either, just as in the
// Nether, and if he has none he can craft one. That belongs to the basic gear (the wood above all)."
//
// mode6's runs at city E (docs/phases/mode6.md, section 5; mode7.md): twice the model's digging came out high over the
// city's open cave, once on a perch at y -27 with a fall of up to 17 on three sides, once on a sculk ledge at y -15 with 27
// blocks of air under it, and from there no call found a way down: mc.goTo to the city's floor 35 below said "no way on
// land", mc.digDown that every side was an open drop, mc.pillar(-n) that there was no column to dig down, the floor's own
// block a fall of 28. goTo's way down by boat (5t, nav.ts boatMayHelp) asks only for a boat carried, and the scenario's kit
// had none; it had 8 oak logs and a crafting table, a boat's wood twice over, and nothing crafts a boat but before a long
// stretch of open water (15e, boatCraft.ts boatFirst). goTo's words said nothing of a boat, and the model crafted none.
//
// So, narrowly, where goTo's walk found no way and the boat would be asked for but none is carried (boatMayHelp without its
// boat: the goal BOAT_MIN_DROP or more below the feet, no reflex steering, no fight, no hostile at hand), one boat crafted
// of the wood carried (boatCraft.ts boatPlan: 5 planks of one overworld kind, a table carried, made or near; 15e's
// craftBoat), then goTo's boat as before. Only:
// - in the overworld (the Nether's kit carries its boats, 5t; there the wood is crimson or warped, which makes none);
// - with an edge near that drops BOAT_MIN_DROP or more (boatDrop.ts findEdges within BOAT_SEARCH, in sight in the vanilla
//   profile), and boatDown not refused here a moment ago (recentRefusal): no boat made where there is nothing to ride off;
// - not unsafe by the chores' rule (legLogs.ts legUnsafe), not from the water (wayOut.ts stationRefusal);
// - a try that made no boat is not tried again within DROP_BOAT_TRY_AGAIN_MS.
// No tree is walked to: the wood carried, or none. What it did is the "boat_down" event; where it made none, goTo's error
// ends with why ("by boat: ..."), which before said nothing of a boat. The water bucket's way (4j, drops.ts) is unchanged:
// from a narrow perch with one carried, and the fall reflex under any fall.
// `DOWN1=off` (dropBoatKnobs.craft): the line, no boat crafted for a drop.
// down2 (docs/phases/down2.md, boatHole.ts): a boat edge that goTo would make counts as an edge near: from a floor over a
// drop in the Overworld (boatHole.ts madeEdgeFits) with a hole to make within MADE_SEARCH (madeCandidates), as on the
// ceiling of an ancient city's hall, where the floor is whole round the bot and no edge is there to ride off yet.
import type { Bot } from "mineflayer";
import { normalizeDimension, countInventory, type Vec3Like } from "../core/worldState";
import { BOAT_MIN_DROP, BOAT_SEARCH, botView, carriedBoat, findEdges, noteBoatDown, recentRefusal } from "./boatDrop";
import { BOAT_TRY_AGAIN_MS, boatPlan, craftBoat, tableNearBot } from "./boatCraft";
import { floorYOf, madeCandidates, madeEdgeFits } from "./boatHole";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";
import { legUnsafe } from "./legLogs";
import { inSightOnly, perceptionOf } from "./perception";
import { stationRefusal } from "./wayOut";

/** `craft`: a boat crafted of the wood carried for goTo's way down (off: the line). */
export const dropBoatKnobs = { craft: (process.env.DOWN1 ?? "on") !== "off" };
/** A try that made no boat (too little wood, a craft that failed) is not tried again within this (15e's). */
export const DROP_BOAT_TRY_AGAIN_MS = BOAT_TRY_AGAIN_MS;

/** What the judge reads (pure). */
export interface DropBoatWatch {
  on: boolean;
  dimension: string;
  boatCarried: boolean;
  /** How far the goal lies under the feet. */
  below: number;
  /** goTo's own rule for its boat, all but the boat carried (nav.ts boatMayHelp with `boatless`). */
  mayRide: boolean;
  now: number;
  quietUntil: number;
  /** boatDown refused here a moment ago (boatDrop.ts recentRefusal). */
  refused: boolean;
  /** The edges that drop BOAT_MIN_DROP or more within BOAT_SEARCH, else (down2) the boat edges goTo would make; read last, it is the dearest. */
  edges: () => number;
}

/** Whether a boat is to be crafted for goTo's way down (pure). */
export function judgeDropBoat(s: DropBoatWatch): boolean {
  if (!s.on || s.boatCarried || !s.mayRide) return false;
  if (s.dimension !== "overworld") return false;
  if (s.below < BOAT_MIN_DROP) return false;
  if (s.now < s.quietUntil || s.refused) return false;
  return s.edges() > 0;
}

const quiet = new WeakMap<Bot, number>();

/** down2: the boat edges goTo would make here (boatHole.ts), counted on the loaded world as goTo plans them; 0 where it makes none. */
function madeEdgesNear(bot: Bot, pos: Vec3Like): number {
  if (!madeEdgeFits(bot, pos)) return 0;
  const p = bot.entity.position;
  const floorY = floorYOf(p.y);
  return madeCandidates(botView(bot, false), { x: Math.floor(p.x), y: floorY + 1, z: Math.floor(p.z) }, floorY, { toward: pos }).length;
}

/** The quiet after a try, forgotten (the drills, between reps). */
export function forgetDropBoatTries(bot: Bot): void {
  quiet.delete(bot);
}

const fmt = (p: Vec3Like): string => `(${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)})`;

/**
 * nav.ts goTo, after its walk found no way to `pos`: a boat crafted of the wood carried when the judge says so. `mayRide`:
 * goTo's boat rule without the boat. Null when it did not try; else `{ made, words }` (the words are the "boat_down" event,
 * and where no boat was made goTo's error ends with them). Throws only when aborted.
 */
export async function boatForDrop(ctx: ActionContext, pos: Vec3Like, mayRide: boolean): Promise<{ made: boolean; words: string } | null> {
  const { bot } = ctx;
  if (!bot.entity || bot.health <= 0) return null;
  const feet = bot.entity.position;
  const below = feet.y - pos.y;
  const vanilla = inSightOnly(perceptionOf(bot));
  const go = judgeDropBoat({
    on: dropBoatKnobs.craft,
    dimension: normalizeDimension(bot.game?.dimension),
    boatCarried: carriedBoat(bot) !== null,
    below,
    mayRide,
    now: Date.now(),
    quietUntil: quiet.get(bot) ?? 0,
    refused: recentRefusal(bot) !== null,
    edges: () => findEdges(botView(bot, vanilla), feet.floored(), { maxDistance: BOAT_SEARCH, minDrop: BOAT_MIN_DROP }).length || madeEdgesNear(bot, pos)
  });
  if (!go) return null;
  const goal = `no boat carried, the goal ${Math.round(below)} below at ${fmt(pos)}`;
  const say = (made: boolean, what: string): { made: boolean; words: string } => {
    noteBoatDown(bot, what);
    return { made, words: what };
  };
  const failed = (why: string): { made: boolean; words: string } => {
    quiet.set(bot, Date.now() + DROP_BOAT_TRY_AGAIN_MS);
    return say(false, `${goal}: ${why}`);
  };
  const unsafe = legUnsafe(bot);
  if (unsafe) return say(false, `${goal}: none crafted now (${unsafe})`);
  const wet = stationRefusal((p) => bot.blockAt(p), feet, "crafting table");
  if (wet) return say(false, `${goal}: none crafted from the water`);
  const plan = boatPlan(countInventory(bot.inventory.slots), tableNearBot(bot));
  if (!plan) return failed("too little wood to craft one (5 planks of one overworld kind and a crafting table make a boat)");
  try {
    const words = await craftBoat(ctx, plan);
    if (!carriedBoat(bot)) return failed(`${words}, but no boat carried after it`);
    return say(true, `${goal}: ${words}, at ${fmt(bot.entity.position)}`);
  } catch (error) {
    if ((error instanceof ActionError && error.code === "aborted") || ctx.signal.aborted) throw error;
    return failed(`the craft failed: ${error instanceof Error ? error.message.slice(0, 200) : String(error)}`);
  }
}
