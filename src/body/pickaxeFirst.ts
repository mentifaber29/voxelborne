// 9f: a pickaxe made before a dig that needs one, none carried (pickaxePlan.ts has the rule and the evidence). Asked by
// mine's dig (blocks.ts) before it walks, and by a walk (nav.ts's runGoal) when the plugin starts digging such a block
// by hand: the walk stops, the pickaxe is made where the bot stands, the walk goes on.
// 25b2 (blackstonePick.ts): in the Nether a wooden one's making gives way to a stone one of the blackstone at hand.
import type { Block } from "prismarine-block";
import type { Bot } from "mineflayer";
import { blackstoneAtHand, blackstoneStepNow, blackstoneWanted, mineBlackstone } from "./blackstonePick";
import type { ActionContext } from "./context";
import { craft } from "./crafting";
import { ActionError } from "./errors";
import { freeSlotsOf, makeRoom } from "./makeRoom";
import { carriedNow, carriesPickaxe, PICKAXE_HEAD, pickaxeNowPlan, pickaxeWantedFor, pickaxeWords, setPickaxeMadeFor, setPickaxeMaking, pickaxeMaking, type PickaxeNow } from "./pickaxePlan";

/** Says the line to the model (the program's events) and to the trace ("pickaxe_first"). */
export function tellPickaxe(ctx: ActionContext, detail: string): void {
  try {
    ctx.report?.({ type: "reflex", name: "pickaxe", detail });
  } catch {
    // the report's trouble is not the dig's
  }
  (ctx.bot as unknown as { emit(event: string, what: string): void }).emit("pickaxe_first", detail);
}

/**
 * Makes the plan's pickaxe: the sticks first (of a log's planks when none), then, the plan made again from what is
 * carried after them, the logs of its kind cut and the pickaxe crafted (crafting.ts finds the table, sets the carried one
 * down and takes it back, or makes one). Returns the words of what was done; throws when a craft fails.
 */
export async function makePickaxe(ctx: ActionContext, first: PickaxeNow): Promise<string> {
  const { bot } = ctx;
  const t0 = Date.now();
  setPickaxeMaking(bot, true);
  try {
    // 25b2 (blackstonePick.ts blackstonePickKnobs): a wooden one in the Nether with blackstone enough at hand: a stone one of it,
    // the blackstone mined first with the pickaxe carried, or after the wooden one with that (never by hand).
    const step = blackstoneStepNow(bot, first.item);
    // 8j's room (the owner's word: a full inventory stops no gathering): the model asked what can go when the making's
    // slots are short; with no answer the crafts go on and say what failed. 25b2: a slot more for the blackstone.
    const slots = first.slots + (step ? 1 : 0);
    if (freeSlotsOf(bot) < slots) {
      await makeRoom(ctx, { want: slots, wanted: [first.item, "stick", ...(step ? ["blackstone", "stone_pickaxe"] : [])], asking: `a ${first.item} made for a dig` }).catch((error: unknown) => {
        if (ctx.signal.aborted) throw error;
      });
    }
    let mined = "";
    if (step?.when === "first") {
      mined = await mineBlackstone(ctx, step.at);
      const stone = stonePlanNow(bot, first);
      if (stone) return `${mined}, then ${await craftPickaxe(ctx, stone, t0, true)}`;
    }
    const made = await craftPickaxe(ctx, first, t0, false);
    if (step?.when !== "after") return mined ? `${mined}, too few: ${made}` : made;
    // Looked at again (the table's craft may have set it down on one): only when it still makes the 3.
    const at = blackstoneAtHand(bot);
    if (at.length < blackstoneWanted(carriedNow(bot))) return `${made}; ${at.length} blackstone at hand now, too few for a stone one`;
    mined = await mineBlackstone(ctx, at);
    const stone = stonePlanNow(bot, first);
    return `${made}; then ${mined}${stone ? `, ${await craftPickaxe(ctx, stone, Date.now(), true)}` : ""}`;
  } finally {
    setPickaxeMaking(bot, false);
  }
}

/** 25b2: a stone pickaxe of the 3 blackstone carried now (no iron's: the wood was the plan), or null. */
function stonePlanNow(bot: Bot, first: PickaxeNow): PickaxeNow | null {
  const carried = carriedNow(bot);
  if ((carried.blackstone ?? 0) < PICKAXE_HEAD) return null;
  const plan = pickaxeNowPlan({ ...carried, iron_ingot: 0 }, { tableNear: first.table === "near" }).plan;
  return plan?.item === "stone_pickaxe" ? plan : null;
}

/** The plan's sticks, logs cut and pickaxe crafted (9f's making); `noIron`: the plan made again after the sticks without iron. */
async function craftPickaxe(ctx: ActionContext, first: PickaxeNow, t0: number, noIron: boolean): Promise<string> {
  const { bot } = ctx;
  if (first.sticks) {
    if (first.sticks.cut) await craft(ctx, first.sticks.cut.planks, 4);
    await craft(ctx, "stick", 4);
  }
  // Again from what is carried: the sticks' planks may have come of the kind the head was to be of.
  const again = (): Record<string, number> => (noIron ? { ...carriedNow(bot), iron_ingot: 0 } : carriedNow(bot));
  const plan = first.sticks ? pickaxeNowPlan(again(), { tableNear: first.table === "near" }).plan : first;
  if (!plan) throw new ActionError("missing_ingredients", `no ${first.item} after the sticks: ${pickaxeNowPlan(again()).why}`);
  for (const cut of plan.cuts) await craft(ctx, cut.planks, 4 * cut.count);
  const made = await craft(ctx, plan.item, 1);
  if (!carriesPickaxe(bot)) throw new ActionError("failed", `the ${plan.item} was crafted but is not carried`);
  return `made ${pickaxeWords({ ...first, item: plan.item, of: plan.of, cuts: plan.cuts })} in ${((Date.now() - t0) / 1000).toFixed(1)} s${made.table ? `; ${made.table}` : ""}`;
}

/**
 * Before digging `block` (mine's dig): with no pickaxe carried and a block that needs one, one is made first. Null when
 * none was wanted; the words of what was made, or of why the dig goes on without one (said to the model too).
 */
export async function pickaxeFirst(ctx: ActionContext, block: Block, what: string): Promise<string | null> {
  if (pickaxeMaking(ctx.bot)) return null;
  let refused: string | null = null;
  const plan = pickaxeWantedFor(ctx.bot, block, (why) => (refused = why));
  if (!plan) {
    if (refused) tellPickaxe(ctx, `${what}: no pickaxe carried, and none made (${refused})`);
    return null;
  }
  // carry1 (crafting.ts setDownStation): the block it is made for is no niche for the table dug by hand.
  setPickaxeMadeFor(ctx.bot, block.position);
  try {
    const words = `${what}: no pickaxe carried, ${await makePickaxe(ctx, plan)}`;
    tellPickaxe(ctx, words);
    return words;
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    const words = `${what}: no pickaxe carried, ${pickaxeWords(plan)} could not be made (${error instanceof Error ? error.message.slice(0, 200) : String(error)})`;
    tellPickaxe(ctx, words);
    return words;
  } finally {
    setPickaxeMadeFor(ctx.bot, null);
  }
}
