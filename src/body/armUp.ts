import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { countInventory, type Vec3Like } from "../core/worldState";
import { placeNearby } from "./blocks";
import type { ActionContext } from "./context";
import { craft, craftForLife, leaveOwnTable, takeStationBack } from "./crafting";
import { armouredNow, choreCut, gatherDanger } from "./gearDanger";
import { unknownHostileIds } from "./mobKnown";
import { tableKitKnobs } from "./tableKit";
import { SAFE_SIGHT, safetyOf, whileSafe, type Safety } from "./tidy";

/**
 * Arming up instead of running (phase 5i). Unarmed, the reflexes ran from every hostile near, and a
 * mob that stayed near (a zombie in the water pocket of 5i's r1 run 2) cut every program, among them
 * the one craft that would have ended it. A player turns and makes a sword from what it carries:
 * the reflex does that when the materials are there, then the fight is the defend reflex's.
 *
 * 19g6 (docs/phases/19g6.md, tableKit.ts arm; the owner's word of 2026-12-05, his question 116): the table set down
 * here for the sword (none within 16: the carried one, or one made of 4 planks) stood on after it since 5i, noted nowhere, and
 * once the bot walked off the next craft that needed a table made another. It is taken back after the sword when no mob is
 * near (armTableHeld; the dig stopped when one comes near); with one near it is left standing (safety first) and noted for 19g2's
 * fetch (crafting.ts leaveOwnTable). The sword itself is made as before: at once, no table a cut left fetched (19g5, life first).
 * In a fight (rearm.ts rearm: 16i's sword remade, the fight on after it) the table is left and noted at once: the fought mob is
 * near whether the bot sees it this moment or not (16i's axe-makings drill on the first fix: the blaze 6 off behind the bot, the
 * take-back ran before the fight went on, the kill at 7.3 s against 16i's 5.3).
 */

const BLADES: Array<{ sword: string; materials: string[] }> = [
  { sword: "iron_sword", materials: ["iron_ingot"] },
  { sword: "stone_sword", materials: ["cobblestone", "cobbled_deepslate", "blackstone"] },
  { sword: "wooden_sword", materials: [] }
];

/** A crafting table within this distance is used; else one is made and set down. */
const TABLE_REACH = 16;

export interface ArmingPlan {
  sword: string;
  /** Planks to craft first from logs, by name ("oak_planks"), when the carried planks do not cover sticks, table and blade. */
  planksFrom?: string;
  needsSticks: boolean;
  needsTable: boolean;
}

function planksCarried(inv: Record<string, number>): number {
  return Object.entries(inv)
    .filter(([name]) => name.endsWith("_planks"))
    .reduce((sum, [, n]) => sum + n, 0);
}

/** What a sword can be made of now, or null. Needs a table within 16 blocks, one carried, or 4 planks for one. */
export function armingPlan(bot: Bot): ArmingPlan | null {
  const inv = countInventory(bot.inventory.slots);
  const table = bot.registry.blocksByName.crafting_table?.id;
  const tableNear = table !== undefined && bot.findBlock({ matching: table, maxDistance: TABLE_REACH }) !== null;
  const tableCarried = (inv.crafting_table ?? 0) > 0;
  const needsSticks = (inv.stick ?? 0) < 1;
  const needsTable = !tableNear;
  const log = Object.keys(inv).find((name) => /_(log|stem)$/.test(name) && !name.startsWith("stripped_"));
  const planks = planksCarried(inv) + (log ? 4 * (inv[log] ?? 0) : 0);
  for (const blade of BLADES) {
    const metal = blade.materials.some((m) => (inv[m] ?? 0) >= 2);
    const wooden = blade.materials.length === 0;
    if (!metal && !wooden) continue;
    const planksNeeded = (needsSticks ? 2 : 0) + (needsTable && !tableCarried ? 4 : 0) + (wooden ? 2 : 0);
    if (planks < planksNeeded) continue;
    const planksFrom = planksCarried(inv) < planksNeeded && log ? log.replace(/_(log|stem)$/, "_planks") : undefined;
    return { sword: blade.sword, needsSticks, needsTable, ...(planksFrom ? { planksFrom } : {}) };
  }
  return null;
}

/**
 * 19g6 (tableKit.ts arm): why the arm-up's own table is not taken back after the sword now, a mob near, or null (pure). Near is
 * the rule the quiet sword's steps keep (16i's make_sword, rearm.ts makeAxeSword): gearDanger.ts gatherDanger by the gear worn
 * (bare: a shooter within 24 or in sight within its reach and 8, a witch in sight within 20, a polar bear near, any other
 * hostile within 10, a projectile coming, a hurt in the last 10 s, fire; armoured: a creeper within 10, any hostile within 6)
 * and choreCut (a hurt just now, a hostile at hand); no health floor (the owner's word names the mobs; the dig is beside the bot).
 * In a fight (fightOn: rearm.ts, the sword remade and the fight on after it) always: its mob is near, seen this moment or not.
 */
export function armTableHeld(s: Safety, armoured: boolean, fightOn = false): string | null {
  if (fightOn) return ARM_FIGHT_ON;
  return gatherDanger(s, armoured, 0) ?? choreCut(s);
}

/** 19g6: why the table is left in a fight (rearm.ts: 16i's "craft the sword quickly and keep fighting"). */
export const ARM_FIGHT_ON = "a fight on: the sword in hand at once";

/** 19g6: the safety rule's view over the mobs the bot knows (mobKnown.ts), as the reflexes read a chore's cut. */
function knownSafety(bot: Bot): Safety {
  return safetyOf(bot, unknownHostileIds(bot, SAFE_SIGHT));
}

/** 19g6: the context the arm-up sets its own table down in: no "placed" event (memory hears of it only when it is left). */
function tableUnsaid(ctx: ActionContext): ActionContext {
  const report = ctx.report;
  return { ...ctx, report: report ? (event) => (event.type === "placed" && event.block === "crafting_table" ? undefined : report(event)) : undefined };
}

const at = (p: Vec3Like): string => `(${p.x}, ${p.y}, ${p.z})`;

/**
 * 19g6 (tableKit.ts arm): the arm-up's own table after the sword: taken back when no mob is near (crafting.ts takeStationBack: dug,
 * its drop made sure of; the dig stopped when one comes near, and the table then left as a cut leaves it, noted), else left
 * standing and noted for 19g2's fetch (leaveOwnTable). Cut before (the reaction's signal) or in a fight (fightOn): left and
 * noted. Words of it.
 */
async function ownTableAfter(ctx: ActionContext, pos: Vec3, fightOn: boolean): Promise<string> {
  const { bot } = ctx;
  if (bot.blockAt(pos)?.name !== "crafting_table") return "it is no longer there";
  const held = ctx.signal.aborted ? "stopped" : armTableHeld(knownSafety(bot), armouredNow(bot), fightOn);
  if (held !== null) {
    leaveOwnTable(ctx, pos);
    return `left it standing at ${at(pos)} (${held}; remembered)`;
  }
  const back = await whileSafe(ctx, (c) => takeStationBack(c, pos, "crafting_table"), (b) => armTableHeld(knownSafety(b), armouredNow(b)));
  if (back.stopped !== undefined) return `left it standing at ${at(pos)} (the take-back stopped: ${back.stopped}; remembered)`;
  return back.value === "took it back" ? "took it back (no mob near)" : String(back.value);
}

/**
 * Makes the sword: planks from a log if short, sticks, a table set down if none is near, the blade. 19g6 (tableKit.ts arm): that
 * table taken back after the sword when no mob is near, else left standing and noted for the fetch (ownTableAfter); `fightOn`
 * (rearm.ts: a fight goes on after the sword): left and noted at once.
 */
export async function armUp(ctx: ActionContext, plan: ArmingPlan, fightOn = false): Promise<string> {
  const done: string[] = [];
  if (plan.planksFrom) {
    await craft(ctx, plan.planksFrom, 4);
    done.push(plan.planksFrom);
  }
  if (plan.needsSticks) {
    await craft(ctx, "stick", 2);
    done.push("sticks");
  }
  let own: Vec3 | null = null;
  if (plan.needsTable) {
    const inv = countInventory(ctx.bot.inventory.slots);
    if (!inv.crafting_table) await craft(ctx, "crafting_table", 1);
    const arm = tableKitKnobs.arm;
    const set = await placeNearby(arm ? tableUnsaid(ctx) : ctx, "crafting_table");
    if (arm && set.placed.name === "crafting_table") own = new Vec3(set.placed.position.x, set.placed.position.y, set.placed.position.z);
    done.push("a crafting table set down");
  }
  try {
    // 19g5 (docs/phases/19g5.md, tableKit.ts body, the owner's word: life first): no table a cut left fetched before one is made for the sword.
    await craftForLife(ctx, plan.sword, 1);
  } catch (error) {
    // 19g6: no sword (cut, refused): the table all the same (cut, it is left standing and noted).
    if (own) await ownTableAfter(ctx, own, fightOn).catch(() => undefined);
    throw error;
  }
  const table = own ? `; the crafting table: ${await ownTableAfter(ctx, own, fightOn)}` : "";
  return `made ${done.length > 0 ? `${done.join(", ")} and ` : ""}a ${plan.sword}${table}`;
}
