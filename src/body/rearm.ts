// Round 16i (docs/phases/16i.md; swordBreak.ts has the owner's words and the pure half): the acting half.
//
// - watchWeaponBreak: the main hand's tool or weapon noted when it breaks (the event 47 and the emptied slot, as 5r's shield
//   watch reads the off hand's 48); in a fight (fightEdge.ts inFight: mc.attack's chase, the defend, fight_close, answer_hit)
//   the next best weapon carried into the hand at once (combat.ts fightWeapon: another sword, an axe, the pickaxe with no
//   sword to be made: the owner's "only in the fight under way"). 16b's "stay" on the line: the shield
//   fight went on with the bare hand, 15 to 18 hits on a blaze.
// - boundedBySwordBreak: the defend's fight given its own signal, aborted when its weapon broke, no sword is left (an axe in
//   hand meanwhile or not: the owner's "Yes, make a sword") and a sword can be made (armUp.ts armingPlan): the defend makes
//   the sword then (rearm) and fights on.
// - axeSwordWanted, makeAxeSword: "Yes, make a sword" outside a fight: an axe and no sword carried, a sword to be made: made
//   in the next quiet moment (the chore make_sword, as 7a's better_sword: between programs, nothing about, cut by a hurt or a
//   mob at hand), the table as craft finds, sets down and takes back.
// - rearm: the owner's "sprint back briefly, craft a sword quickly and fight on": the mobs at hand backed off from to
//   REARM_CLEAR (a sprint at food 7 or more, the shield down first: 16c's and 15l's pace; the way bestRun's, the creepers'
//   run of 7l: nothing that burns or holds on the way, no drop over 2, never toward another mob; the keys weighed by 8m's rim
//   guard), then armUp's crafts (planks, sticks, the table set down, the blade) and the sword taken in hand. A flight rule
//   still cuts it as it cuts the fight (reflexes.ts: the low health, a dangerous group near).
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { countInventory } from "../core/worldState";
import { armUp, type ArmingPlan, armingPlan } from "./armUp";
import { eyesInWater } from "./breathing";
import { cagePhase } from "./cagePhase";
import { fightWeapon, swordPossible } from "./combat";
import { sleep, waitFor, type ActionContext } from "./context";
import { craft } from "./crafting";
import { bestRun, heldAtTheRim, runGuard, type CellAt, type OtherCreeper } from "./creeper";
import { inFight } from "./fightEdge";
import { armouredNow, choreCut, gatherDanger } from "./gearDanger";
import { equipUnlocked } from "./items";
import { knownHostiles } from "./mobKnown";
import { stopNavigation } from "./nav";
import { HAND_BREAK_PAIR_MS, MAIN_HAND_BREAK_EVENT, REARM_AFTER_BREAK_MS, REARM_CLEAR, REARM_RUN_MS, atBreak, axeSwordWant, backOffWanted, carriesSword, handItemBroke, swordKnobs } from "./swordBreak";
import { isDead } from "./threats";
import { safetyOf } from "./tidy";
import { usingItem } from "./useSlow";

/** The first hotbar slot's window index (the held item is the hotbar's quickBarSlot). */
const HOTBAR_START = 36;
const TICK = 50;
/** 16i: a step back short of this that gets out of no one's reach is not taken. */
const REARM_MIN_STEP = 1;

/** 16i: the last break of the main hand's item, per bot. */
const breaks = new WeakMap<Bot, { at: number; item: string }>();

/** 16i: the main hand's last break, or null. */
export function lastHandBreak(bot: Bot): { at: number; item: string } | null {
  return breaks.get(bot) ?? null;
}

/** 16i: a weapon broke in the hand within `ms`: arm_up backs off first then (REARM_AFTER_BREAK_MS). */
export function brokeLately(bot: Bot, ms = REARM_AFTER_BREAK_MS, now = Date.now()): boolean {
  const b = breaks.get(bot);
  return !!b && now - b.at <= ms && /_(sword|axe|pickaxe)$/.test(b.item);
}

/**
 * 16i: notes the main hand's item when it breaks; in a fight the next best weapon goes into the hand at once (swordKnobs.nextBest).
 * `report` hears it. Returns the function that stops the watch.
 */
export function watchWeaponBreak(bot: Bot, report: (text: string) => void): () => void {
  // A bot without a client or an inventory that emits (the unit tests' fakes): nothing to watch.
  const client = bot._client as unknown as { prependListener?: unknown } | undefined;
  const inventory = bot.inventory as unknown as { on?: unknown } | undefined;
  if (typeof client?.prependListener !== "function" || typeof inventory?.on !== "function") return () => undefined;
  let eventAt = 0;
  let swapping = false;
  const onStatus = (packet: { entityId: number; entityStatus: number }): void => {
    if (packet.entityId === bot.entity?.id && packet.entityStatus === MAIN_HAND_BREAK_EVENT) eventAt = Date.now();
  };
  const swap = async (broken: string): Promise<void> => {
    if (swapping) return;
    swapping = true;
    try {
      const next = fightWeapon(bot);
      const item = next ? bot.inventory.items().find((i) => i.name === next) : undefined;
      if (!next || !item) {
        report(`the ${broken} broke in the fight; no other weapon carried`);
        return;
      }
      await bot.equip(item, "hand");
      report(`the ${broken} broke in the fight; the ${next} taken in hand at once (the next best)`);
    } catch (error) {
      report(`the ${broken} broke in the fight; the next weapon could not be taken: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      swapping = false;
    }
  };
  const onSlot = (slot: number, old: { name?: string; maxDurability?: number; durabilityUsed?: number } | null, now: { name?: string } | null): void => {
    // A death empties the inventory too: no break.
    if (slot !== HOTBAR_START + bot.quickBarSlot || !old?.name || !(bot.health > 0)) return;
    let read: { name: string; maxDurability: number; durabilityUsed: number };
    try {
      read = { name: old.name, maxDurability: old.maxDurability ?? 0, durabilityUsed: old.durabilityUsed ?? 0 };
    } catch {
      read = { name: old.name, maxDurability: 1, durabilityUsed: 0 };
    }
    if (!handItemBroke(read, now, Date.now() - eventAt)) return;
    eventAt = 0;
    breaks.set(bot, { at: Date.now(), item: old.name });
    if (swordKnobs.nextBest && /_(sword|axe|pickaxe)$/.test(old.name) && inFight(bot)) void swap(old.name);
  };
  bot._client.prependListener("entity_status", onStatus);
  bot.inventory.on("updateSlot" as never, onSlot as never);
  return () => {
    bot._client.removeListener("entity_status", onStatus);
    bot.inventory.removeListener("updateSlot" as never, onSlot as never);
  };
}

/** 16i: how often the bound looks at the hand. */
const BOUND_LOOK_MS = 100;

/**
 * 16i: the defend's fight with its own signal (as waterThreats.ts boundedAgainstDrowned): aborted once a weapon broke in the
 * hand after the bound began, no sword is left (an axe carried or not: "Yes, make a sword") and a sword can be made
 * (armingPlan): swordBreak.ts atBreak's "rearm". `broke()` names the break then. The line (swordKnobs.rearm off): the fight's own
 * context.
 */
export function boundedBySwordBreak(ctx: ActionContext): { ctx: ActionContext; broke: () => string | null; check: () => string | null; stop: () => void } {
  const { bot } = ctx;
  if (!swordKnobs.rearm) return { ctx, broke: () => null, check: () => null, stop: () => undefined };
  const since = Date.now();
  const inner = new AbortController();
  const onAbort = (): void => inner.abort(ctx.signal.reason);
  if (ctx.signal.aborted) inner.abort(ctx.signal.reason);
  else ctx.signal.addEventListener("abort", onAbort);
  let why: string | null = null;
  /** The break since the bound began with no sword left and one to be made: its words, or null. */
  const check = (): string | null => {
    const b = breaks.get(bot);
    if (!b || b.at < since) return null;
    const sword = carriesSword(Object.keys(countInventory(bot.inventory.slots)));
    if (sword) return null;
    let plan: ArmingPlan | null = null;
    try {
      plan = armingPlan(bot);
    } catch {
      plan = null;
    }
    return atBreak({ sword, weapon: null, swordPossible: plan !== null }) === "rearm" ? `the ${b.item} broke` : null;
  };
  const timer = setInterval(() => {
    if (inner.signal.aborted) return;
    const broke = check();
    if (!broke) return;
    why = broke;
    inner.abort(`${why}: a new sword made at once`);
  }, BOUND_LOOK_MS);
  return {
    ctx: { ...ctx, signal: inner.signal },
    broke: () => why,
    check,
    stop: () => {
      clearInterval(timer);
      ctx.signal.removeEventListener("abort", onAbort);
    }
  };
}

/** The bot's world as cells, for bestRun (creeper.ts's cellsOf). */
function cellsOf(bot: Bot): CellAt {
  return (x, y, z) => {
    const b = bot.blockAt(new Vec3(x, y, z));
    return b ? { name: b.name, boundingBox: b.boundingBox } : null;
  };
}

/** The known hostiles alive within `range`, nearest first, with their positions now. */
function mobsWithin(bot: Bot, range: number): Array<{ id: number; name: string; position: Vec3; distance: number }> {
  const out: Array<{ id: number; name: string; position: Vec3; distance: number }> = [];
  for (const e of knownHostiles(bot, range)) {
    const entity = bot.entities[e.id];
    if (!entity?.position || isDead(bot, entity)) continue;
    out.push({ id: e.id, name: e.name, position: entity.position, distance: entity.position.distanceTo(bot.entity.position) });
  }
  return out.sort((a, b) => a.distance - b.distance);
}

/**
 * 16i: the sprint back out of the reach of the mobs at hand (all to REARM_CLEAR), along bestRun's way from the nearest (never
 * toward another), for REARM_RUN_MS at most; the shield down first, the sprint at food 7 or more, the keys weighed at a rim
 * (8m's runGuard). Words of what it did.
 */
export async function backOff(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  const mobs = mobsWithin(bot, REARM_CLEAR);
  if (!backOffWanted(mobs.map((m) => m.distance))) return "";
  const nearest = mobs[0];
  const from = bot.entity.position.clone();
  // Never toward another mob about (bestRun's others: none come nearer on the way).
  const others: OtherCreeper[] = mobsWithin(bot, 2 * REARM_CLEAR)
    .filter((m) => m.id !== nearest.id)
    .map((m) => ({ x: m.position.x, y: m.position.y, z: m.position.z, fusing: false }));
  const run = bestRun(cellsOf(bot), from, nearest.position, REARM_CLEAR, others);
  // No way out of their reach and less than a block of safe ground any way from them (z15g-s9's slope from the "break" case's
  // second blaze: its wall, a drop of 4 and the blaze on the open side): no step at all, the sword made where the bot stands.
  if (!run || (!run.out && run.room < REARM_MIN_STEP)) return `no safe way back from the ${nearest.name} ${nearest.distance.toFixed(1)} off: the sword made where the bot stands`;
  stopNavigation(bot);
  bot.clearControlStates();
  // 15l: no sprint under a use (the shield up): down for the run, as a player lowers it to run.
  if (usingItem(bot) || bot.usingHeldItem) bot.deactivateItem();
  const yaw = run.yaw;
  await bot.look(yaw, 0, true).catch(() => undefined);
  const guard = runGuard(bot);
  const t0 = Date.now();
  let held = false;
  let stop = "out of their reach";
  let lastGain = Date.now();
  let lastPos = from.clone();
  const clear = (): boolean => mobsWithin(bot, REARM_CLEAR).length === 0;
  try {
    bot.setControlState("forward", true);
    // 16c: no sprint at food 6 or less.
    bot.setControlState("sprint", bot.food > 6);
    for (;;) {
      if (clear()) break;
      if (Date.now() - t0 >= REARM_RUN_MS) {
        stop = "its time up";
        break;
      }
      const p = bot.entity.position;
      if (Math.hypot(p.x - from.x, p.z - from.z) >= run.room) {
        stop = `the end of the safe ground that way (${run.room.toFixed(1)})`;
        break;
      }
      if (Math.abs(Math.atan2(Math.sin(bot.entity.yaw - yaw), Math.cos(bot.entity.yaw - yaw))) > 0.05) void bot.look(yaw, 0, true).catch(() => undefined);
      const ahead = bot.blockAt(new Vec3(Math.floor(p.x - Math.sin(yaw) * 0.8), Math.floor(p.y + 0.01), Math.floor(p.z - Math.cos(yaw) * 0.8)));
      if (!bot.controlState.forward) {
        held = true;
        break;
      }
      bot.setControlState("jump", !!ahead && ahead.boundingBox === "block" && bot.entity.onGround);
      if (heldAtTheRim(bot, guard)) {
        held = true;
        break;
      }
      if (p.distanceTo(lastPos) >= 0.15) {
        lastGain = Date.now();
        lastPos = p.clone();
      } else if (Date.now() - lastGain > 400) {
        stop = "held up";
        break;
      }
      await sleep(ctx, TICK);
    }
  } finally {
    bot.setControlState("forward", false);
    bot.setControlState("sprint", false);
    bot.setControlState("jump", false);
  }
  await waitFor(ctx, () => bot.entity.onGround, 800, 25).catch(() => false);
  const moved = Math.hypot(bot.entity.position.x - from.x, bot.entity.position.z - from.z);
  const now = mobsWithin(bot, 2 * REARM_CLEAR).find((m) => m.id === nearest.id);
  const way = `${run.out ? "" : "no way out of their reach, "}${others.length > 0 ? `never toward the ${others.length} other${others.length === 1 ? "" : "s"}, ` : ""}`;
  return `backed off ${moved.toFixed(1)} blocks from the ${nearest.name} (${nearest.distance.toFixed(1)} to ${now ? now.distance.toFixed(1) : "?"} off) in ${((Date.now() - t0) / 1000).toFixed(1)} s, ${way}${held ? "held at a rim" : stop}`;
}

/**
 * 16i: the sword made at once out of the mobs' reach: the step back (backOff, when one is within REARM_CLEAR), armUp's crafts,
 * the sword taken in hand. Words of what it did.
 */
export async function rearm(ctx: ActionContext, plan: ArmingPlan): Promise<string> {
  const back = await backOff(ctx);
  const t0 = Date.now();
  // 19g6 (docs/phases/19g6.md, tableKit.ts arm): the fight goes on after the sword: armUp's own table left and noted at once
  // (19g2's fetch takes it later), never taken back before the fight.
  const made = await armUp(ctx, plan, true);
  await equipUnlocked(ctx, plan.sword).catch(() => undefined);
  return `${back ? `${back}; ` : ""}${made} in ${((Date.now() - t0) / 1000).toFixed(1)} s, taken in hand`;
}

/** 16i: the quiet moment's look for an axe's sword, at most this often, and after a failure not again before this. */
const AXE_SWORD_LOOK_MS = 5000;
const AXE_SWORD_AGAIN_MS = 30_000;
/** 16i: the chore's limit (planks, sticks, the table set down and taken back, the blade). */
export const MAKE_SWORD_MS = 30_000;
const axeBooks = new WeakMap<Bot, { lookAt: number; againAt: number }>();

/**
 * 16i, the owner's "Yes, make a sword" (swordKnobs.axeSword): an axe and no sword carried, a sword to be made of what is carried
 * (armUp.ts armingPlan: iron, else stone, else wood): the sword made in a quiet moment, as 7a's better_sword (between programs,
 * no fight, the hand free, on the ground and out of water, no blaze cage, nothing about by 8c's read). The iron sword of the
 * iron budget (ironBudget.ts, 16i's "first") comes before it in the tick (early_gear). Null otherwise.
 */
export function axeSwordWanted(bot: Bot, host: { busy: boolean; fighting: boolean; hand: { locked: boolean } }, now = Date.now()): { plan: ArmingPlan; why: string } | null {
  if (!swordKnobs.axeSword || host.busy || host.fighting || host.hand.locked || !bot.entity || bot.health <= 0) return null;
  let book = axeBooks.get(bot);
  if (!book) axeBooks.set(bot, (book = { lookAt: 0, againAt: 0 }));
  if (now < book.againAt || now < book.lookAt) return null;
  book.lookAt = now + AXE_SWORD_LOOK_MS;
  const carried = Object.keys(countInventory(bot.inventory.slots));
  if (!axeSwordWant(carried, true)) return null;
  if (!bot.entity.onGround || eyesInWater(bot) || (bot as unknown as { vehicle?: unknown }).vehicle || bot.usingHeldItem || cagePhase(bot) !== null) return null;
  if (!swordPossible(bot)) return null;
  const plan = armingPlan(bot);
  if (!plan) return null;
  const safety = safetyOf(bot);
  if (gatherDanger(safety, armouredNow(bot)) !== null || choreCut(safety) !== null) return null;
  const axe = carried.find((n) => n.endsWith("_axe"));
  return { plan, why: `${/^[aeiou]/.test(axe ?? "") ? "an" : "a"} ${axe} and no sword: a ${plan.sword} made from what is carried (the axe only until then)` };
}

/**
 * 16i: makes the axe's sword: planks of a log when short, sticks, the blade (craft finds a table, sets the carried one down and
 * takes it back, or makes one: crafting.ts's 6s rule). Something come near before a step stops it there (the reflexes fight; the
 * next quiet moment goes on); a failure waits AXE_SWORD_AGAIN_MS.
 */
export async function makeAxeSword(ctx: ActionContext, plan: ArmingPlan): Promise<string> {
  const { bot } = ctx;
  const danger = (): string | null => {
    const s = safetyOf(bot);
    return gatherDanger(s, armouredNow(bot)) ?? choreCut(s);
  };
  const steps: Array<[string, number, string]> = [];
  if (plan.planksFrom) steps.push([plan.planksFrom, 4, `4 ${plan.planksFrom}`]);
  if (plan.needsSticks) steps.push(["stick", 2, "sticks"]);
  const done: string[] = [];
  let table: string | undefined;
  try {
    for (const [item, count, words] of [...steps, [plan.sword, 1, ""] as [string, number, string]]) {
      const near = danger();
      if (near) return `stopped before ${words || `the ${plan.sword}`}: ${near}${done.length > 0 ? ` (made ${done.join(" and ")})` : ""}`;
      const result = await craft(ctx, item, count);
      if (words) done.push(words);
      table = result.table;
    }
    return `made ${done.length > 0 ? `${done.join(" and ")}, then ` : ""}a ${plan.sword}${table ? `; ${table}` : ""}`;
  } catch (error) {
    if (!ctx.signal.aborted) {
      const book = axeBooks.get(bot);
      if (book) book.againAt = Date.now() + AXE_SWORD_AGAIN_MS;
    }
    throw error;
  }
}
