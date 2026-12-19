// Diamonds into gear between programs (round dia1, docs/phases/dia1.md; diamondPlan.ts has the owner's word of 2026-12-07,
// z22a's case, the order and why). The acting half: in a quiet moment between programs (betterSword.ts's rule of when: no
// program, no fight, the hand free, on the ground, out of water, not riding nor using an item, no blaze-cage phase, nothing
// near by gearDanger's rule), with the diamonds carried covering an open piece (diamondPlan.ts diamondGearPlan), the body
// makes it: the sticks first when short (of planks, of a log), each piece at a table near, the one carried set down, or one
// made (crafting.ts; 9i: kept standing between the crafts, taken back after the last), an armour piece put on by the early
// gear's rules (earlyGear.ts wearPlan: the helmet in the Nether is carried, the golden one stays the head's; never over a
// golden piece), and the pieces it replaces thrown out as the room's throw does (makeRoom.ts roomYaw: away from the bot, no
// water or lava where they land; never picked up again, noteThrown) while the free slots are at the room's reserve, else kept.
// The reflex tick (reflexes.ts) looks at it before the room's own chore (8j), so that between programs the gear comes first
// and the model is asked about the rest. Something come near before a step stops it there, no failure; a failure waits as
// the better sword's does (30 s, doubling to 4 min); a death forgets the failures.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { countInventory, normalizeDimension } from "../core/worldState";
import { aim } from "./aim";
import { eyesInWater } from "./breathing";
import { cagePhase } from "./cagePhase";
import { guarded, sleep, type ActionContext } from "./context";
import { craft, releaseTable, tableKeep } from "./crafting";
import { diamondGearPlan, diamondsCover, replacedBy, type DiamondPlan, type DiamondView, type GearSlot } from "./diamondPlan";
import { gearViewOf, wearPlan } from "./earlyGear";
import { armouredNow, choreCut, gatherDanger } from "./gearDanger";
import { inNetherPortal } from "./headGear";
import { equipUnlocked } from "./items";
import { freeSlots } from "./junk";
import { noteThrown, roomYaw } from "./makeRoom";
import { ROOM_RESERVE } from "./roomChoice";
import { safetyOf } from "./tidy";

/** A failure's wait before the next try (betterSword.ts swordAgainAfter's): 30 s, doubling to 4 min. */
export function diamondAgainAfter(failures: number): number {
  return failures <= 0 ? 0 : Math.min(240000, 30000 * 2 ** (failures - 1));
}

/** How often the quiet moments look at what is carried. */
const LOOK_MS = 5000;
/** A table this near counts as near (crafting.ts walks to one this far, STATION_WALK 12). */
const TABLE_NEAR = 12;
/** The reaction's time: the sticks, up to six pieces, the table set down and taken back, a throw or two. */
export const DIAMOND_GEAR_MS = 60000;

interface Book {
  failures: number;
  againAt: number;
  lookAt: number;
}
const books = new WeakMap<Bot, Book>();
function bookOf(bot: Bot): Book {
  let b = books.get(bot);
  if (!b) books.set(bot, (b = { failures: 0, againAt: 0, lookAt: 0 }));
  return b;
}

/** The bot's own view for diamondGearPlan: everything held, the 36 slots, the armour worn, the free slots, a table near, the world. */
export function diamondViewOf(bot: Bot): DiamondView {
  const slots = bot.inventory.slots;
  const all = countInventory(slots);
  const carried: Record<string, number> = {};
  for (let i = bot.inventory.inventoryStart; i < bot.inventory.inventoryEnd; i++) {
    const item = slots[i];
    if (item) carried[item.name] = (carried[item.name] ?? 0) + item.count;
  }
  const at = (i: number): string | null => slots[i]?.name ?? null;
  const table = bot.registry.blocksByName.crafting_table?.id;
  const tableNear = (carried.crafting_table ?? 0) === 0 && table !== undefined && bot.findBlock({ matching: table, maxDistance: TABLE_NEAR }) !== null;
  return { all, carried, worn: { head: at(5), torso: at(6), legs: at(7), feet: at(8) }, free: freeSlots(bot), tableNear, dimension: normalizeDimension(bot.game?.dimension), inPortal: inNetherPortal(bot) };
}

/**
 * Whether diamond gear is to be made now: between programs (the caller says busy), no fight, the hand free, the bot on the
 * ground, out of water, not riding nor using an item, no blaze-cage phase, nothing near by gearDanger's rule; no sooner than
 * LOOK_MS after the last look nor before a failure's wait is over. The plan and the words for the reaction, or null.
 */
export function diamondGearWanted(bot: Bot, host: { busy: boolean; fighting: boolean; hand: { locked: boolean } }, now = Date.now()): { plan: DiamondPlan; why: string } | null {
  if (host.busy || host.fighting || host.hand.locked || !bot.entity || bot.health <= 0) return null;
  const book = bookOf(bot);
  if (now < book.againAt || now < book.lookAt) return null;
  book.lookAt = now + LOOK_MS;
  // The cheap look first: the diamonds held cover no open piece (no table looked for).
  if (diamondsCover(countInventory(bot.inventory.slots)).pieces.length === 0) return null;
  if (!bot.entity.onGround || eyesInWater(bot) || (bot as unknown as { vehicle?: unknown }).vehicle || bot.usingHeldItem || cagePhase(bot) !== null) return null;
  const { plan, why } = diamondGearPlan(diamondViewOf(bot));
  if (!plan) return null;
  // 8c: nor within a hurt's 1.5 s or with a mob at hand (the reflex would cut it at once: gearDanger.ts choreCut).
  const safety = safetyOf(bot);
  if (gatherDanger(safety, armouredNow(bot)) !== null || choreCut(safety) !== null) return null;
  return { plan, why: `${why}: diamond gear made of what is carried before any of it goes` };
}

const an = (word: string): string => (/^[aeiou]/.test(word) ? "an" : "a");
/** The armour slots' window indices. */
const ARMOUR_INDEX: Readonly<Record<GearSlot, number>> = { head: 5, torso: 6, legs: 7, feet: 8 };

/**
 * The pieces a diamond one of `kind` replaces, carried now (the 36 slots), thrown out while the free slots are at the room's
 * reserve: aimed as the room's throw (makeRoom.ts roomYaw), never picked up again (noteThrown). With no way to throw along,
 * kept. What went out, in words, or null.
 */
async function throwReplaced(ctx: ActionContext, kind: string): Promise<string | null> {
  const { bot } = ctx;
  if (freeSlots(bot) > ROOM_RESERVE) return null;
  const names = replacedBy(kind, bot.inventory.items().map((i) => i.name));
  if (names.length === 0) return null;
  const yaw = roomYaw(bot);
  if (yaw === null) return `the ${names.join(", ")} kept (no room round the bot to throw into)`;
  const ids: number[] = [];
  const onSpawn = (e: Entity): void => {
    if (e.name === "item" && e.position && bot.entity && e.position.distanceTo(bot.entity.position) < 3) ids.push(e.id);
  };
  const thrown: string[] = [];
  bot.on("entitySpawn", onSpawn);
  try {
    await ctx.hand.run(async () => {
      if (bot.usingHeldItem) bot.deactivateItem();
      await aim(bot, yaw, 0, { signal: ctx.signal });
      for (const item of bot.inventory.items().filter((i) => names.includes(i.name))) {
        if (freeSlots(bot) > ROOM_RESERVE) break;
        await guarded(ctx, bot.tossStack(item), { timeoutMs: 5000, what: `throwing out the ${item.name}` });
        thrown.push(item.name);
      }
    });
    await sleep(ctx, 300);
  } finally {
    bot.removeListener("entitySpawn", onSpawn);
  }
  noteThrown(bot, ids);
  return thrown.length > 0 ? `the ${thrown.join(", ")} thrown out (${freeSlots(bot)} free slots)` : null;
}

/**
 * Makes the diamond gear of the plan (the sticks first, their planks first if need be; each piece at the table crafting.ts
 * finds, sets down or makes, kept standing between the crafts), puts each armour piece on by the early gear's rules, throws
 * what it replaces while room is short; counts a failure. Something come near before a step stops it there, no failure (the
 * reflexes fight; the next quiet moment goes on).
 */
export async function makeDiamondGear(ctx: ActionContext, plan: DiamondPlan): Promise<string> {
  const { bot } = ctx;
  const book = bookOf(bot);
  const danger = (): string | null => {
    if (!bot.entity) return "not in the world";
    const s = safetyOf(bot);
    return gatherDanger(s, armouredNow(bot)) ?? choreCut(s);
  };
  const done: string[] = [];
  const tables = new Set<string>();
  const keep = tableKeep();
  const stopped = (before: string): string | null => {
    const near = danger();
    return near ? `stopped before ${before}: ${near}${done.length > 0 ? ` (${done.join("; ")})` : ""}` : null;
  };
  const diamondsNow = (): number => bot.inventory.items().filter((i) => i.name === "diamond").reduce((n, i) => n + i.count, 0);
  try {
    if (plan.planksFrom) {
      const stop = stopped(`the ${plan.planksFrom.planks}`);
      if (stop) return stop;
      await craft(ctx, plan.planksFrom.planks, 4, keep);
      done.push(`4 ${plan.planksFrom.planks} of a ${plan.planksFrom.log}`);
    }
    if (plan.sticks) {
      const stop = stopped("the sticks");
      if (stop) return stop;
      await craft(ctx, "stick", 4, keep);
      done.push("4 sticks");
    }
    for (const p of plan.pieces) {
      const stop = stopped(`the ${p.item}`);
      if (stop) return stop;
      const made = await craft(ctx, p.item, 1, keep);
      if (made.table) tables.add(made.table);
      let worn = "";
      if (p.slot) {
        // The early gear's rules on the bot's own view now (earlyGear.ts wearPlan: the head by the world, no golden piece replaced).
        const slot: GearSlot = p.slot;
        const step = wearPlan(gearViewOf(bot)).find((s) => s.slot === slot && s.item === p.item);
        if (step) {
          await ctx.hand.run(() => equipUnlocked(ctx, p.item, slot));
          worn = `, worn${step.over ? ` over the ${step.over}` : ""}`;
        } else {
          const nether = slot === "head" && (normalizeDimension(bot.game?.dimension) === "the_nether" || inNetherPortal(bot));
          worn = nether ? ", carried (the golden helmet is the Nether's head)" : `, carried (the ${bot.inventory.slots[ARMOUR_INDEX[slot]]?.name ?? "piece"} worn stays on)`;
        }
      } else if (p.over) worn = `, over the ${p.over}`;
      done.push(`made ${an(p.item)} ${p.item} of ${p.cost} diamonds (${diamondsNow()} left)${worn}`);
      const out = await throwReplaced(ctx, p.kind);
      if (out) done.push(out);
    }
    const back = await releaseTable(ctx, keep, "the diamond gear's end");
    if (back) tables.add(back);
    book.failures = 0;
    book.againAt = 0;
    return `${done.join("; ")}${tables.size > 0 ? `; ${[...tables].join("; ")}` : ""}`;
  } catch (error) {
    // Cut from outside (a program's start, danger, the reflexes stopped) is no failure: the next moment goes on.
    if (ctx.signal.aborted) throw error;
    book.failures += 1;
    book.againAt = Date.now() + diamondAgainAfter(book.failures);
    if (done.length > 0 && error instanceof Error) error.message = `${error.message} (${done.join("; ")})`;
    throw error;
  } finally {
    // 9i: a stop before a step, a failure or a cut: the kept table back now (cut: left standing and remembered).
    await releaseTable(ctx, keep, "the diamond gear's end").catch(() => undefined);
  }
}

/** A respawn is a fresh start: the count of failures with it (as the better sword's), and the next look at once. */
export function forgetDiamondFailures(bot: Bot): void {
  const book = bookOf(bot);
  book.failures = 0;
  book.againAt = 0;
  book.lookAt = 0;
}
