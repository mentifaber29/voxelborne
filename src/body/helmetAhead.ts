// Round 20d, the death of z20g-s8 (2026-12-04, main 58b554ce, server 8, z1-dragon-from-nothing, vanilla perception, "slain by
// Piglin" in the Nether at (1137, 38, -1698), 205.4 min, with 7 rods and 11 pearls; docs/phases/20d.md). Its golden helmet,
// made of the Nether's nuggets at 101.6 (netherGold.ts), wore down at about 0.8 uses a Nether minute: 21 % at 144, 16 % at
// 170.9, 1 % from 193.6, broken by an enderman's blow at 194.23 at (1238, 35, -1673). Nothing replaced it in time: the
// status said "A new golden helmet in the Nether ... gold from nether_gold_ore" from 170.9 on (earlyGear.ts netherGoldWords:
// under ARMOUR_WORN), the model looked for ore once (187.2) and went on hunting pearls; 22 gold nuggets were carried (a helmet
// wants 45). After the break the gold watch tried four strips: two stopped at once, "the inventory is full" (the strip's own
// room is asked for in its 1-wide stair, where nothing can be thrown: makeRoom.ts roomYaw), two were stopped by the model's next
// program 20 s in (body.ts settled: "it held up the next program"). At 203.3 the model walked for the portal 1,000 blocks off
// with the iron helmet on; in a crimson forest five piglins with crossbows (hostile to a player wearing no gold) and four
// hoglins: two flights of 57 and 36 blocks, the shield down, dead.
//
// The owner, 2026-12-04 (translated): the golden helmet is replaced in time, not only when it is broken. When
// depends on how long he is still in the Nether: standing at the portal when it breaks, he simply goes out. For that a formula
// of the helmet's durability left and the estimated time left in the Nether.
//
// So, behind helmetAheadKnobs.ahead ("on"; "off": the line, the helmet replaced when it breaks; HELMET_AHEAD=off), the formula
// (helmetAheadOf, pure):
// - the Nether time still expected: the work left at its measured pace, MIN_PER_ROD a rod short of the 7 and MIN_PER_PEARL a
//   pearl short of the 14 (while under the 12: 19j's count, netherOut.ts foodAheadFor), and the way back to the visit's portal
//   at the walk's WALK_PER_MIN (14h's measure);
// - the uses it wants: that time at the wear a Nether minute, WEAR_PER_MIN, or this helmet's own wear on this visit once it has
//   been read for WEAR_SAMPLE_MIN, the larger;
// - the uses carried: the golden helmet worn and any other carried (a spare goes on when the worn one breaks: netherGold.ts
//   helmetStep);
// - due: the uses carried fall short of the uses wanted, the worn helmet has RENEW_AHEAD_MIN or less of its wear left (the time
//   the Nether's gold took for a helmet in the runs, and a fight's few uses besides), and the time still expected is more than
//   RENEW_LEAST_MIN (the gold's own time): with less than that (all done, the portal near) the bot goes out with the old one.
// What acts on it is the gold watch (netherGold.ts netherGoldWanted with the helmet worn): the nether gold ore in sight, else
// the short strip, for 5 ingots' worth, and the new helmet made and put on over the worn one (wearFreshHelmet; the worn one
// carried, its uses counted). helmetAheadKnobs.room (HELMET_ROOM=off): with the inventory full the watch makes room in the open
// first (makeRoom.ts, the model's choice), before the strip's stair where nothing can be thrown, and the strip goes on with the
// slots full while the nuggets still wanted fit in the nugget stacks carried (the netherrack dug left lying). helmetAheadKnobs.hold
// (HELMET_HOLD=off): the helmet's gold reaction holds the next program to its end (body.ts settled, as the cook's load).
//
// The numbers (the traces of snapshots ad423e5a, b04da667, e8efd24d, f6d87da5 and 58b554ce; docs/phases/20d.md):
// - wear: 56 stretches of a golden helmet worn in the Nether, 0.15 to 2.9 uses a minute, the median 0.80, pooled 0.84
//   (z20g-s8: 0.82, 76 uses in 92.6 minutes);
// - pace: 34 visits with rods or pearls got, least squares of the minutes on the rods and the pearls got: 6.7 a rod (the
//   fortress search with the cage) and 5.3 a pearl (the forest search with the hunt);
// - the gold for a helmet (the watch's first reaction to the helmet on): 2.4 to 11.4 minutes in 14 of 19 cases (the median 5),
//   longer only where the model's programs went on without it.
//
// Round 20d2, the owner's word of 2026-12-04 on 20d's questions (docs/phases/20d2.md):
// - Q1 (a) and (c), "yes, E is fine, yes, also keep some cobblestone from the overworld as a reserve for spare pickaxes, but
//   when enough iron or enough spare pickaxes are carried he doesn't necessarily need spare cobblestone": with the helmet due,
//   the nether gold ore in sight beyond the watch's 16, up to RENEW_ORE_REACH, is walked to before the strip (netherGold.ts,
//   helmetAheadKnobs.far, HELMET_FAR=off the line); some cobblestone kept for spare stone pickaxes in the Nether
//   (pickaxePlan.ts cobbleKeepKnobs). (b), the strip below its pickaxe reserve, is not wanted.
// - Q2: RENEW_AHEAD_MIN stays 15.
// - Q3: after the swap the old golden helmet is thrown out (throwOldHelmet; helmetAheadKnobs.toss, HELMET_TOSS=off: carried,
//   20d's line), into lava within a throw where there is some (piglins go for gold on the ground).
// And the 20d review's finding (15a's hbroken drill on server 9): before the program's mc.wait, 19g2's fetch of the table a
// cut left (crafting.ts fetchLeftTableWhy) dug the arrival portal's obsidian frame between the eyes and the table for 41.7 s;
// the gold watch could not cut it (the bot digging, inside a call), no helmet in 30 s. So with the Nether helmet's gold wanted
// (none worn, or the worn one due) and a table at hand for its craft without the fetch, the fetch waits for the gold
// (netherGold.ts goldFirstWhy; helmetAheadKnobs.goldFirst, HELMET_GOLD_FIRST=off the line).
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { guarded, sleep, waitFor, type ActionContext } from "./context";
import { THROW_AGAIN, lavaThrow, throwYaw } from "./junk";
import { noteThrown } from "./makeRoom";
import { PEARLS_WANTED, RODS_WANTED, netherPortalOf, netherVisitOf } from "./warpedForest";

const off = (name: string): boolean => (process.env[name] ?? "on").trim().toLowerCase() === "off";

/**
 * 20d: `ahead`, the golden helmet replaced in time by the formula (off: the line, when it breaks); `room`, room made in the
 * open before the helmet's gold work with a full inventory; `hold`, the helmet's gold reaction holds the next program to its end.
 * 20d2: `far`, with the helmet due the nether gold ore in sight within RENEW_ORE_REACH walked to before the strip; `toss`, the
 * old golden helmet thrown out after the swap (off: carried); `goldFirst`, 19g2's fetch of a table a cut left waits while the
 * Nether helmet's gold is wanted and a table is at hand without it; `tossRoom`, with no way with room to throw where the swap
 * was (a nook in the rock), the walk back out to where the gold work began first.
 */
export const helmetAheadKnobs: { ahead: "on" | "off"; room: "on" | "off"; hold: "on" | "off"; far: "on" | "off"; toss: "on" | "off"; goldFirst: "on" | "off"; tossRoom: "on" | "off" } = {
  ahead: off("HELMET_AHEAD") ? "off" : "on",
  room: off("HELMET_ROOM") ? "off" : "on",
  hold: off("HELMET_HOLD") ? "off" : "on",
  far: off("HELMET_FAR") ? "off" : "on",
  toss: off("HELMET_TOSS") ? "off" : "on",
  goldFirst: off("HELMET_GOLD_FIRST") ? "off" : "on",
  tossRoom: off("HELMET_TOSS_ROOM") ? "off" : "on"
};

/** A golden helmet's uses (vanilla's durability, 77). */
export const GOLDEN_HELMET_USES = 77;
/** The wear a Nether minute when this helmet's own is not read yet, and the least: the runs' median (56 stretches). */
export const WEAR_PER_MIN = 0.8;
/** This helmet's own wear counts once read this long on the visit. */
export const WEAR_SAMPLE_MIN = 10;
/** The Nether's pace: minutes a rod short of RODS_WANTED, a pearl short of PEARLS_WANTED (34 visits' least squares). */
export const MIN_PER_ROD = 6.7;
export const MIN_PER_PEARL = 5.3;
/** The way back walked, blocks a minute (14h's measure, netherOut.ts: 420 blocks in 6.6 minutes). */
export const WALK_PER_MIN = 64;
/** The new helmet is begun when the worn one has this many minutes of its wear left: the gold's time and a fight's few uses. */
export const RENEW_AHEAD_MIN = 15;
/** With no more than this left in the Nether (all done, the portal near: the gold's own time) the old one goes out with the bot. */
export const RENEW_LEAST_MIN = 5;
/** 20d2, the owner's (a) "say up to 48": with the helmet due, nether gold ore in sight this far is walked to before the strip. */
export const RENEW_ORE_REACH = 48;

/** What the formula weighs (pure). */
export interface HelmetAheadState {
  /** The golden helmet worn: its uses left. */
  worn: number;
  /** The uses left of the golden helmets carried besides. */
  spares: number;
  /** The wear a Nether minute (wearRateOf). */
  rate: number;
  /** The rods (blaze powder two a rod) and the pearls (eyes of ender too) carried. */
  rods: number;
  pearls: number;
  /** The flat way to this visit's portal, blocks; null when none is known. */
  way: number | null;
}

export interface HelmetAhead {
  due: boolean;
  /** The Nether time still expected, minutes, and of what. */
  restMin: number;
  rodsShort: number;
  pearlsShort: number;
  way: number;
  /** The uses that time wants, the uses carried (worn and spares), the worn one's minutes at the rate. */
  needUses: number;
  haveUses: number;
  lifeMin: number;
  worn: number;
  rate: number;
  /** Why it is due or not, in a few words. */
  why: string;
}

const r1 = (v: number): number => Math.round(v * 10) / 10;

/** The Nether time still expected, minutes (pure): the rods and pearls short at the pace, the way back at the walk. */
export function restMinutesOf(rodsShort: number, pearlsShort: number, way: number): number {
  return rodsShort * MIN_PER_ROD + pearlsShort * MIN_PER_PEARL + Math.max(0, way) / WALK_PER_MIN;
}

/** 20d, the owner's formula (pure): whether the golden helmet worn is to be replaced now, and the numbers. */
export function helmetAheadOf(s: HelmetAheadState): HelmetAhead {
  const rodsShort = Math.max(0, RODS_WANTED - s.rods);
  const pearlsShort = Math.max(0, PEARLS_WANTED - s.pearls);
  const way = s.way === null || !Number.isFinite(s.way) ? 0 : Math.round(Math.max(0, s.way));
  const rate = Math.max(WEAR_PER_MIN, Number.isFinite(s.rate) ? s.rate : 0);
  const restMin = restMinutesOf(rodsShort, pearlsShort, way);
  const needUses = restMin * rate;
  const worn = Math.max(0, s.worn);
  const haveUses = worn + Math.max(0, s.spares);
  const lifeMin = worn / rate;
  const base = { restMin: r1(restMin), rodsShort, pearlsShort, way, needUses: r1(needUses), haveUses, lifeMin: r1(lifeMin), worn, rate: Math.round(rate * 100) / 100 };
  const rest = `about ${r1(restMin)} min left in the Nether (${[rodsShort > 0 ? `${rodsShort} rods` : "", pearlsShort > 0 ? `${pearlsShort} pearls` : "", `${way} blocks back to the portal`].filter(Boolean).join(", ")})`;
  if (restMin <= RENEW_LEAST_MIN) return { ...base, due: false, why: `${rest}: out with this one (a new one takes longer)` };
  if (haveUses >= needUses) return { ...base, due: false, why: `${haveUses} uses carried last the ${r1(needUses)} that wants` };
  if (lifeMin > RENEW_AHEAD_MIN) return { ...base, due: false, why: `${worn} uses left, about ${r1(lifeMin)} min: a new one from ${RENEW_AHEAD_MIN} min` };
  return { ...base, due: true, why: `the golden helmet has ${worn} uses left (about ${r1(lifeMin)} min at ${base.rate} a minute), ${rest} wants about ${Math.ceil(needUses)}` };
}

/** The formula's words for the reaction (pure). */
export function helmetAheadWords(a: HelmetAhead): string {
  return `${a.why}: a new one now, before it breaks`;
}

// ---- the bot -----------------------------------------------------------------------------------------------------------

/** An item's uses left (its durability), or null for one without. */
function usesOf(item: { maxDurability?: number; durabilityUsed?: number } | null | undefined): number | null {
  const max = item?.maxDurability ?? 0;
  if (!item || max <= 0) return null;
  return Math.max(0, max - (item.durabilityUsed ?? 0));
}

interface WearBook {
  visit: number;
  t0: number;
  uses0: number;
  last: number;
}
const wearBooks = new WeakMap<Bot, WearBook>();

/**
 * This helmet's wear a minute on this visit (read with each look: a new visit or a fresher helmet starts the count again), or
 * null before WEAR_SAMPLE_MIN of it. Pure but for the book.
 */
export function wearRateOf(bot: Bot, visit: number, uses: number, now = Date.now()): number | null {
  let b = wearBooks.get(bot);
  if (!b || b.visit !== visit || uses > b.last) wearBooks.set(bot, (b = { visit, t0: now, uses0: uses, last: uses }));
  b.last = uses;
  const minutes = (now - b.t0) / 60_000;
  return minutes >= WEAR_SAMPLE_MIN ? (b.uses0 - uses) / minutes : null;
}

/** 20d: the formula on the bot now (the golden helmet worn in the Nether), or null: none worn, not the Nether, the knob off. */
export function helmetAheadNow(bot: Bot, now = Date.now()): HelmetAhead | null {
  if (helmetAheadKnobs.ahead === "off" || !bot.entity || !bot.inventory || normalizeDimension(bot.game?.dimension) !== "the_nether") return null;
  const head = bot.inventory.slots[5];
  if (head?.name !== "golden_helmet") return null;
  const worn = usesOf(head as never) ?? GOLDEN_HELMET_USES;
  let spares = 0;
  for (let i = bot.inventory.inventoryStart; i < bot.inventory.inventoryEnd; i++) {
    const item = bot.inventory.slots[i];
    if (item?.name === "golden_helmet") spares += usesOf(item as never) ?? 0;
  }
  const rate = wearRateOf(bot, netherVisitOf(bot), worn, now) ?? WEAR_PER_MIN;
  const inv = countInventory(bot.inventory.slots);
  const portal: Vec3Like | null = netherPortalOf(bot);
  const here = bot.entity.position;
  const way = portal ? Math.hypot(portal.x + 0.5 - here.x, portal.z + 0.5 - here.z) : null;
  return helmetAheadOf({ worn, spares, rate, rods: (inv.blaze_rod ?? 0) + Math.floor((inv.blaze_powder ?? 0) / 2), pearls: (inv.ender_pearl ?? 0) + (inv.ender_eye ?? 0), way });
}

/**
 * 20d: the golden helmet carried with the most uses put on over the worn one (fresher only; the worn one goes into its slot,
 * carried). What was done, in words. Under the hand lock. 20d2 `toss` (helmetAheadKnobs.toss, the caller's): the worn one
 * thrown out after (throwOldHelmet); a throw that fails leaves it carried and says so.
 */
export async function wearFreshHelmet(ctx: ActionContext, opts: { toss?: boolean; from?: Vec3Like } = {}): Promise<string> {
  const { bot } = ctx;
  const wornUses = (): number => (bot.inventory.slots[5]?.name === "golden_helmet" ? (usesOf(bot.inventory.slots[5] as never) ?? 0) : -1);
  const put = await ctx.hand.run(async (): Promise<{ words: string; was: number | null }> => {
    const fresh = bot.inventory
      .items()
      .filter((i) => i.name === "golden_helmet")
      .sort((a, b) => (usesOf(b as never) ?? 0) - (usesOf(a as never) ?? 0))[0];
    if (!fresh) throw new Error("no golden_helmet carried to put on");
    const was = wornUses();
    const uses = usesOf(fresh as never) ?? 0;
    if (uses <= was) return { words: `the golden_helmet worn has ${was} uses, none fresher carried`, was: null };
    await bot.equip(fresh, "head");
    const ok = await waitFor(ctx, () => wornUses() > was, 2000, 50);
    if (!ok) throw new Error(`the new golden_helmet did not go on (the head holds ${bot.inventory.slots[5]?.name ?? "nothing"})`);
    return { words: "put on over the worn one", was };
  });
  if (put.was === null) return put.words;
  if (put.was < 0) return put.words;
  if (!opts.toss) return `${put.words} (${put.was} uses left, carried)`;
  try {
    return `${put.words} (${await throwOldHelmet(ctx, put.was, opts.from)})`;
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    return `${put.words} (${put.was} uses left, carried: the throw failed, ${(error instanceof Error ? error.message : String(error)).slice(0, 100)})`;
  }
}

/**
 * 20d2 (pure): the old golden helmet to throw out after the swap, of the golden helmets carried (`uses` each): the one with
 * `was` uses (the one taken off), else the one with the fewest; null with none carried.
 */
export function oldHelmetOf(uses: readonly number[], was: number): number | null {
  if (uses.length === 0) return null;
  const same = uses.indexOf(was);
  if (same >= 0) return same;
  let least = 0;
  for (let i = 1; i < uses.length; i++) if (uses[i] < uses[least]) least = i;
  return least;
}

/**
 * 20d2, the owner's Q3 (helmetAheadKnobs.toss): the old golden helmet, taken off for the new one with `was` uses left, thrown
 * out: into lava within a throw where there is some (junk.ts lavaThrow; piglins go for gold lying about), else the way with
 * room (throwYaw), else behind the bot. Noted as the body's throw (makeRoom.ts noteThrown: no pickup goes for it). Watched 2.7 s
 * past the throw as junk.ts throwOutJunk's (a thrown item is picked up again from within a block once its 2 s are up: the
 * drill's forest probe threw it from a nook in the rock, behind into the wall, and it came back): back, it is thrown again
 * another way, THROW_AGAIN times at most. `from`, where the gold work began: with no lava within a throw and no way with room
 * here (the nook the ore in a wall leaves: 20d's drill on the fix, the site's own cluster), the bot walks back there first
 * (goTo, no bridge, no boat, 15 s). The hand lock for each throw. What was done, in words.
 */
export async function throwOldHelmet(ctx: ActionContext, was: number, from?: Vec3Like): Promise<string> {
  const { bot } = ctx;
  const helmetsNow = () => bot.inventory.items().filter((i) => i.name === "golden_helmet");
  const tried: number[] = [];
  let uses = was;
  let intoLava = false;
  let out = "";
  if (from && helmetAheadKnobs.tossRoom === "on" && lavaThrow(bot) === null && throwYaw(bot) === null && bot.entity.position.distanceTo(new Vec3(from.x, from.y, from.z)) > 1.5) {
    // Loaded when needed (nav.ts's imports reach far).
    const { goTo } = await import("./nav");
    try {
      await goTo(ctx, from, { range: 1, timeoutMs: 15_000, bridges: false, boat: false });
      out = ", walked back out where the gold work began: no room to throw in the nook";
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      out = `, the walk back out failed (${(error instanceof Error ? error.message : String(error)).slice(0, 80)})`;
    }
  }
  for (let round = 0; round <= THROW_AGAIN; round++) {
    const helmets = helmetsNow();
    const at = oldHelmetOf(helmets.map((i) => usesOf(i as never) ?? 0), was);
    if (at === null) return round === 0 ? `${was} uses left, not carried to throw out` : `${uses} uses left, thrown out${intoLava ? " into the lava" : ""}${round > 1 ? ` (thrown ${round} times: it came back)` : ""}${out}`;
    const old = helmets[at];
    uses = usesOf(old as never) ?? 0;
    const lava = lavaThrow(bot);
    const yaw = lava?.yaw ?? throwYaw(bot, tried) ?? (round === 0 ? bot.entity.yaw + Math.PI : null);
    if (yaw === null) break;
    tried.push(yaw);
    const ids: number[] = [];
    const onSpawn = (e: Entity): void => {
      if (e.name === "item" && e.position && bot.entity && e.position.distanceTo(bot.entity.position) < 3) ids.push(e.id);
    };
    bot.on("entitySpawn", onSpawn);
    try {
      await ctx.hand.run(async () => {
        if (bot.usingHeldItem) bot.deactivateItem();
        await bot.look(yaw, lava?.pitch ?? 0, true);
        // The server learns the turn with the next movement packet (junk.ts throwOutJunk's 150 ms).
        await sleep(ctx, 150);
        await guarded(ctx, bot.tossStack(old), { timeoutMs: 5000, what: "throwing out the old golden_helmet" });
      });
      await sleep(ctx, 300);
    } finally {
      bot.removeListener("entitySpawn", onSpawn);
      noteThrown(bot, ids);
    }
    if (lava) intoLava = true;
    // Still out 2.7 s later (past the thrown item's 2 s): not picked up again.
    const left = helmetsNow().length;
    await sleep(ctx, 2700);
    if (helmetsNow().length <= left) return `${uses} uses left, thrown out${lava ? " into the lava" : ""}${round > 0 ? ` (thrown ${round + 1} times: it came back)` : ""}${out}`;
  }
  return `${uses} uses left, carried: thrown out ${tried.length} time${tried.length === 1 ? "" : "s"}, it came back (no way with room here)${out}`;
}

/** For the tests: forgets the wear's book. */
export function forgetHelmetAhead(bot: Bot): void {
  wearBooks.delete(bot);
}
