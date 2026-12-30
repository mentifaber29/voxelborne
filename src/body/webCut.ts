// Round 20e (docs/phases/20e.md), the death of z20a-s1 (2026-12-04, 348.8 min, line 58b554ce, "shot by Skeleton" in a
// mineshaft's cave spider corridor at (3752, -7, 16283)). break_spawner's walk to a cave spider spawner 10.7 off cut a lane
// one wide through the corridor's cobwebs with the stone sword (seven webs), the cave spiders' blows threw the bot about,
// and the box ended in the webs beside the lane: 0.05 of its speed up and down, a quarter across, the pathfinder's digs
// waiting for ground that did not come. It hung there under 14 bites with the shield down; the group's flight "0.1 in
// 1.0 s", 9m's fight "in a cobweb, no flight gets out", break_spawner again, and a skeleton's arrow. Nothing cut the web.
// On the place laid in the sky (webSpawner20e.itest.ts, the line) the box was thrown into a web beside the lane by a blow
// on the walk and hung in it 16 s, the reactions round it each in turn.
//
// The owner's word (2026-12-04): never stuck in cobwebs; walking, never through one; dug through only with a sword when one
// is carried; stuck in one, cut out of it with the sword. So, as a player does: a box in a web (any cell it overlaps, the
// game's rule) with a sword carried cuts it at once, the web the eyes are in first, then the rest from the eyes out, with
// the cheapest sword (tools.ts chooseTool: string drops only to a sword; 2 of its uses a web); before any other reaction
// but those that save the bot from lava, fire, air, a wall at the head, magma or a block that hurts (reflexes.ts cut_web,
// cobwebKnobs.cutOut). Vanilla 1.21.11: a web's hardness is 4, a sword's speed on it 15: 0.4 s on the ground, five times
// that off it (in a web the body hangs, off the ground). A walk's own cut of the web it was pushed into goes on to its end
// (cobweb.ts cutOutWanted). With no sword nothing changes here: the walk keeps off webs (nav.ts, cobwebKnobs.swordOnly).
// With a mob that strikes at hand the fight where the bot stands goes first (cobwebKnobs.handFirst): four webs off the
// ground are 8 s with the shield down, and on 8y's place (stuckWeb8y.itest.ts "web") the cut first under a zombie's and a
// spider's blows died in 1 of 2, where 8y's fight from the web lived in 2 of 2.
//
// Round 20e2 (docs/phases/20e2.md), the owner's word of 2026-12-04 on 20e's questions: "in a web with no sword,
// walk out of it as well as the web lets; the hand only when walking gets the bot nowhere" (his word of 20e: never may it hang
// in one), and "shears cut webs too". So shears carried cut as a sword does (cobwebKnobs.shears: the
// cut out here, the walks' digs in nav.ts; a sword carried is still the one taken, 6f's string). With neither (leave_web,
// cobwebKnobs.walkOut): a walk to the nearest stand clear of webs (hurtingBlock.ts clearStandNear, 16n's: no web, fire or lava
// in the box there, a floor) at a web's pace (a quarter of the speed on the ground, about 0.1 a second in the air), the box
// out as soon as no cell of it is a web; only when that walk gets nowhere (no such stand within 2, or the walk stalled: less
// than 0.15 across in 2.5 s) the box's webs dug by the hand, the eyes' first, from a hotbar slot that wears nothing (a pickaxe
// digs a web no faster), and only from the ground (off it the hand takes 100 s a web: the box sinks to the floor first). A walk
// under way that carries the box out of a web is left alone (cobweb.ts leaveWebWanted: only one stuck in it).
// The fight at hand first (handFirst) only for a bot that fights (cobwebKnobs.bareHand, webHandHeld): with no weapon and none to
// be made of what is carried the walk out goes on with a mob at hand; the reflexes' flight from it in the web got nowhere (20e's
// place, no sword and no wood: 8 of 8 dead in both arms). The cut (a sword or shears) keeps handFirst as built.
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { armingPlan } from "./armUp";
import { bareHandSlot, cobwebKnobs, cutBeforeFight, cutOutWanted, leaveWebWanted, LEAVE_STUCK_MS, webCellsOfBox, webCutterOf, webHandHolds } from "./cobweb";
import { chooseWeapon } from "./combat";
import { countInventory } from "../core/worldState";
import { mineshaftNear, pickaxeFightKnobs, pickaxeKindsOnly } from "./pickaxeFight";
import { bestPickaxe } from "./swordBreak";
import { guarded, waitFor, type ActionContext } from "./context";
import { walkToCell } from "./fireWayOut";
import { mobsAtHand } from "./flightStall";
import { STAND_RING, clearStandNear, readerOf, walkingOf } from "./hurtingBlock";
import { equipUnlocked } from "./items";
import { knownOnly } from "./mobKnown";
import type { EntityInfo } from "./observe";
import { poisonToCome } from "./poison";
import { chooseTool } from "./tools";

/** The reaction's limit: a few webs at 2 s each off the ground, a round again after a fall into the next. */
export const CUT_WEB_MS = 12_000;
/** Rounds of cuts: the box falls or is thrown into the next web after one. */
export const CUT_ROUNDS = 4;
/** After a cut that left the box in a web (a dig refused, the sword gone), not again before this: no reaction every tick. */
export const CUT_AGAIN_MS = 2000;

const quietUntil = new WeakMap<Bot, number>();

const at = (c: { x: number; y: number; z: number }): string => `(${c.x}, ${c.y}, ${c.z})`;

/** The cobweb cells the bot's box overlaps now, in the order they are cut (cobweb.ts webCellsOfBox). */
export function webCellsNow(bot: Bot): Vec3[] {
  if (!bot.entity) return [];
  return webCellsOfBox((p) => bot.blockAt(p)?.name === "cobweb", bot.entity.position, bot.entity.width || 0.6, bot.entity.height || 1.8);
}

/** The mobs that strike at hand that the way out of a web waits for (cobwebKnobs.handFirst; known ones only, as 9m's fight reads them). */
export function webHandNow(bot: Bot): EntityInfo[] {
  return cobwebKnobs.handFirst ? knownOnly(bot, mobsAtHand(bot)) : [];
}

/** nest1 (cobweb.ts cutBeforeFight): of those, the ones the cut of the `webs` it hangs in with a sword or shears waits for: none where the cut goes first. `job`: a spawner is being broken, which one or two at hand and a short cut do not break off. */
function cutHandNow(bot: Bot, webs: number, job = false): EntityInfo[] {
  const hand = webHandNow(bot);
  if (hand.length === 0) return hand;
  return cutBeforeFight({ atHand: hand.length, webs, onGround: bot.entity.onGround, health: bot.health - poisonToCome(bot), from: cobwebKnobs.cutFrom, short: cobwebKnobs.cutShort && !job }) ? [] : hand;
}

/**
 * 20e2 (cobweb.ts webHandHolds, cobwebKnobs.bareHand): the mobs at hand (webHandNow) that hold the walk out (leave_web) back: none
 * for a bot with no weapon and none to be made of what it carries (no fight comes; its flight in a web gets nowhere).
 */
export function webHandHeld(bot: Bot): EntityInfo[] {
  const hand = webHandNow(bot);
  if (hand.length === 0) return hand;
  const armed = chooseWeapon(bot) !== null;
  // 20e3 (pickaxeFight.ts pickaxeFightKnobs.stand, docs/phases/20e3.md): no sword and none to be made, a pickaxe carried, the mobs at
  // hand all of the pickaxe's kinds (cave spiders; the melee kinds in a mineshaft corridor): a bot that fights them (its stand,
  // reflexes.ts pickaxeStand), so the walk out waits for them as an armed bot's does.
  const pickaxe = !armed && pickaxeFightKnobs.stand && pickaxeFightKnobs.webHold && bestPickaxe(Object.keys(countInventory(bot.inventory.slots))) !== null && pickaxeKindsOnly(hand.map((e) => e.name), () => mineshaftNear((x, y, z) => bot.blockAt(new Vec3(x, y, z))?.name, bot.entity.position.floored()));
  const armable = !armed && armingPlan(bot) !== null;
  return webHandHolds({ atHand: hand.length, armed: armed || (pickaxe && !armable), armable }) ? hand : [];
}

/** A dig of one of `cells` under way (the walk's own cut of the web it was pushed into, a body's dig). */
function diggingOneOf(bot: Bot, cells: Vec3[]): boolean {
  const target = (bot as Bot & { targetDigBlock?: Block | null }).targetDigBlock;
  return !!target && target.name === "cobweb" && cells.some((c) => c.equals(target.position));
}

/**
 * The tick's question (cobweb.ts cutOutWanted on the bot): its words when the bot cuts itself out of a web now, else null.
 * 20e2: with shears where no sword is carried (cobwebKnobs.shears), said so.
 */
export function webCutWanted(bot: Bot, now = Date.now(), job = false): string | null {
  if (now < (quietUntil.get(bot) ?? 0)) return null;
  const cells = webCellsNow(bot);
  if (cells.length === 0) return null;
  const cutter = webCutterOf(bot);
  if (!cutOutWanted({ webs: cells.length, sword: cutter !== null, diggingWeb: diggingOneOf(bot, cells), atHand: cutHandNow(bot, cells.length, job).length })) return null;
  return `in a cobweb at ${cells.map(at).join(", ")}: cut out of it with the ${cutter} at once`;
}

/** The sword that cuts `block` (the cheapest carried, tools.ts), 20e2: else shears (cobwebKnobs.shears), or null. */
function cutterFor(bot: Bot, block: Block): string | null {
  const choice = chooseTool(bot, block, true).item;
  if (!choice) return null;
  return choice.name.endsWith("_sword") || (choice.name === "shears" && cobwebKnobs.shears) ? choice.name : null;
}

/** Cuts the webs the box overlaps with the sword, round after round while it hangs in one; says how it went. */
export async function cutOutOfWeb(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  const t0 = Date.now();
  const s = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  bot.clearControlStates();
  const cut: string[] = [];
  const failed: string[] = [];
  // 20e2: what cut them ("sword", "shears"), for the words.
  const used = new Set<string>();
  for (let round = 0; round < CUT_ROUNDS && !ctx.signal.aborted; round++) {
    const cells = webCellsNow(bot);
    if (cells.length === 0) break;
    for (const c of cells) {
      const b = bot.blockAt(c);
      if (!b || b.name !== "cobweb") continue;
      // A mob that strikes come at hand: the fight first (cobwebKnobs.handFirst); the tick cuts again once none is at hand.
      // 20e2: with shears and no weapon too (handFirst as built, the owner's Q1; the cut under the bites measured no better).
      const hand = cutHandNow(bot, webCellsNow(bot).length);
      if (hand.length > 0) return `stopped cutting the cobweb at ${at(c)}: ${hand[0].name} ${hand[0].distance} blocks away at hand, the fight first (cut ${cut.length} in ${s()} s)`;
      const sword = cutterFor(bot, b);
      if (!sword) {
        quietUntil.set(bot, Date.now() + CUT_AGAIN_MS);
        return `still in the cobweb at ${at(c)}: no ${cobwebKnobs.shears ? "sword or shears" : "sword"} left to cut it (${s()} s)`;
      }
      used.add(sword === "shears" ? "shears" : "sword");
      try {
        await ctx.hand.run(async () => {
          await equipUnlocked(ctx, sword);
          bot.clearControlStates();
          await guarded(ctx, bot.dig(b, true), { timeoutMs: bot.digTime(b) + 4000, cancel: () => bot.stopDigging(), what: `cutting the cobweb at ${at(c)}` });
        });
        cut.push(at(c));
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        failed.push(`${at(c)}: ${error instanceof Error ? error.message : String(error)}`.slice(0, 160));
      }
    }
    // The body drops or is thrown on; the next round reads the box where it is then.
    await waitFor(ctx, () => webCellsNow(bot).length > 0 || bot.entity.onGround, 500, 25);
  }
  const left = webCellsNow(bot);
  if (left.length > 0) quietUntil.set(bot, Date.now() + CUT_AGAIN_MS);
  const tool = used.size > 0 ? [...used].join(" and the ") : "sword";
  if (left.length === 0) return `out of the cobweb: cut ${cut.length} with the ${tool} (${cut.join(", ") || "none: it was out"}) in ${s()} s, standing at ${at(bot.entity.position.floored())}`;
  return `still in a cobweb at ${left.map(at).join(", ")} after ${s()} s (cut ${cut.length}${failed.length ? `; not cut: ${failed.join("; ")}` : ""})`;
}

// ---- 20e2: out of a web with no sword or shears -------------------------------------------------------------------------

/**
 * 20e2: leave_web's limit: a walk out and, where it gets nowhere, two webs by the hand on the ground (20 s each). The sky arena's
 * pit (webLeave20e2.itest.ts) took 49.6 s with a walk again after each stall: a margin over the walk, the hop and both digs.
 */
export const LEAVE_WEB_MS = 60_000;
/** 20e2: a walk to the clear stand at most this long a round (about 0.1 a second in the air: a cell's width in 8 s). */
export const LEAVE_WALK_MS = 8000;
/** 20e2: the walk gets nowhere: less than 0.15 across in this long (fireWayOut.ts walkToCell's stall; 0.25 at the air's pace). */
export const LEAVE_STALL_MS = 2500;
/** 20e2: rounds of the walk (and the hand) at most. */
export const LEAVE_ROUNDS = 3;
/** 20e2: off the ground where the walk got nowhere, the box sinks (a twentieth of a fall's pace) this long at most before the hand. */
export const LEAVE_SINK_MS = 10_000;
/**
 * 20e2: and a walk again only when it sank more than this meanwhile (a new level); less is the walk's own hop at the wall it
 * stalled at (walkToCell jumps at a rise ahead; in a web the hop is a few hundredths), and the hand comes at once.
 */
export const LEAVE_SANK = 0.5;

const leaveSamples = new WeakMap<Bot, Array<{ t: number; p: Vec3 }>>();

/**
 * 20e2 (cobweb.ts leaveWebWanted on the bot, cobwebKnobs.walkOut): its words when a box in a web with no sword or shears walks
 * out of it now, else null. Kept each tick: where the box was over the last LEAVE_STUCK_MS while in a web (a walk under way is
 * stuck when it moved less than LEAVE_STUCK_MOVE in that time).
 */
export function webLeaveWanted(bot: Bot, now = Date.now()): string | null {
  if (!cobwebKnobs.walkOut || !bot.entity) return null;
  const cells = webCellsNow(bot);
  if (cells.length === 0) {
    leaveSamples.delete(bot);
    return null;
  }
  const here = bot.entity.position.clone();
  const samples = (leaveSamples.get(bot) ?? []).filter((x) => now - x.t <= LEAVE_STUCK_MS);
  samples.push({ t: now, p: here });
  leaveSamples.set(bot, samples);
  if (now < (quietUntil.get(bot) ?? 0)) return null;
  const walking = walkingOf(bot);
  const watchedMs = now - samples[0].t;
  const moved = Math.max(0, ...samples.map((x) => x.p.distanceTo(here)));
  if (!leaveWebWanted({ webs: cells.length, cutter: webCutterOf(bot) !== null, diggingWeb: diggingOneOf(bot, cells), atHand: webHandHeld(bot).length, walking, watchedMs, moved })) return null;
  return `in a cobweb at ${cells.map(at).join(", ")} with no sword or shears to cut it: out of it on foot${walking ? ` (the walk under way stuck: ${moved.toFixed(2)} in ${(watchedMs / 1000).toFixed(1)} s)` : ""}`;
}

/** The hotbar (slots 36 to 44) as bareHandSlot reads it. */
function hotbarOf(bot: Bot): Array<{ maxDurability?: number } | null> {
  return bot.inventory.slots.slice(36, 45).map((i) => i ?? null);
}

/**
 * 20e2: out of the web on foot (leave_web): a walk to the nearest stand clear of webs (clearStandNear) until no cell of the box
 * is a web; where the walk gets nowhere (no stand within STAND_RING, or it stalled), from the ground, the box's webs dug by the
 * hand, the eyes' first; round after round (LEAVE_ROUNDS) while the box is in one. The fight at hand first, as the cut's.
 */
export async function leaveWebOnFoot(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  const t0 = Date.now();
  const s = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const out = (): boolean => webCellsNow(bot).length === 0;
  bot.clearControlStates();
  const walks: string[] = [];
  const dug: string[] = [];
  const failed: string[] = [];
  const handWords = (hand: EntityInfo[]): string => `stopped leaving the cobweb: ${hand[0].name} ${hand[0].distance} blocks away at hand, the fight first (${walks.join("; ") || "no walk"}; dug ${dug.length} by hand; ${s()} s)`;
  for (let round = 0; round < LEAVE_ROUNDS && !ctx.signal.aborted && !out(); round++) {
    const hand = webHandHeld(bot);
    if (hand.length > 0) return handWords(hand);
    const stand = clearStandNear(readerOf(bot), bot.entity.position);
    let nowhere = !stand;
    if (stand) {
      const walked = await walkToCell(ctx, stand, { ms: LEAVE_WALK_MS, sprint: false, stallMs: LEAVE_STALL_MS, done: () => out() || webHandHeld(bot).length > 0 });
      walks.push(`a walk to ${at(stand)}: ${walked}`);
      if (out()) break;
      nowhere = walked === "stalled";
    } else walks.push(`no stand clear of webs within ${STAND_RING}`);
    if (!nowhere) continue;
    // The walk got nowhere: the hand, from the ground (off it five times slower): sunk to the floor first, and from a new level
    // a walk again.
    if (!bot.entity.onGround) {
      const y0 = bot.entity.position.y;
      await waitFor(ctx, () => bot.entity.onGround || out(), LEAVE_SINK_MS, 50);
      if (out()) break;
      if (!bot.entity.onGround || y0 - bot.entity.position.y > LEAVE_SANK) continue;
    }
    for (const c of webCellsNow(bot)) {
      const b = bot.blockAt(c);
      if (!b || b.name !== "cobweb") continue;
      const near = webHandHeld(bot);
      if (near.length > 0) return handWords(near);
      try {
        await ctx.hand.run(async () => {
          const slot = bareHandSlot(hotbarOf(bot), bot.quickBarSlot);
          if (slot !== null && slot !== bot.quickBarSlot) bot.setQuickBarSlot(slot);
          bot.clearControlStates();
          await guarded(ctx, bot.dig(b, true), { timeoutMs: bot.digTime(b) + 4000, cancel: () => bot.stopDigging(), what: `digging the cobweb at ${at(c)} by hand` });
        });
        dug.push(at(c));
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        failed.push(`${at(c)}: ${error instanceof Error ? error.message : String(error)}`.slice(0, 160));
      }
    }
    await waitFor(ctx, () => out() || bot.entity.onGround, 500, 25);
  }
  const left = webCellsNow(bot);
  const how = `${walks.join("; ") || "no walk"}${dug.length ? `; the walk got nowhere: dug ${dug.length} by hand (${dug.join(", ")})` : ""}${failed.length ? `; not dug: ${failed.join("; ")}` : ""}`;
  if (left.length === 0) return `out of the cobweb with no sword or shears (${how}) in ${s()} s, standing at ${at(bot.entity.position.floored())}`;
  quietUntil.set(bot, Date.now() + CUT_AGAIN_MS);
  return `still in a cobweb at ${left.map(at).join(", ")} after ${s()} s with no sword or shears (${how})`;
}
