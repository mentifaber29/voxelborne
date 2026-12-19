// Round 25b2, part two (docs/phases/25b2.md), the owner's answer of 2026-12-10 to 25b's question 2 (translated):
// "And he can use blackstone for pickaxes if he finds some, otherwise wood." z25e (snap-dfcd9f95, docs/phases/25b.md 9.5): with
// no stone and 2 iron ingots, pickaxe_first made seven wooden pickaxes of its jungle logs in the fortress search (191.2 to 199.4
// min, 59 uses each, about one tunnelled leg apiece), with blackstone all round in the basalt delta; a wooden pickaxe mines
// blackstone, and 3 of it make a stone pickaxe of 131 uses. pickaxePlan.ts already makes a stone one of 3 blackstone carried
// (vanilla's stone_tool_materials: cobblestone, cobbled deepslate, blackstone); nothing mined blackstone for it.
//
// So, behind blackstonePickKnobs.on (BLACKSTONE_PICKAXE=off: the line), wherever a wooden pickaxe is made in the Nether
// (pickaxeFirst.ts makePickaxe: pickaxe_first before a dig, a walk stopped for one, the spare rule's wood, the strip mine's), the
// blackstone the bot sees at hand is mined for a stone one instead: blocks in reach and sight of the eyes from where it stands
// (vanilla.ts blockSight: no walk, no search, nothing dug in between), none touched by lava or water, none under its feet, none in
// a bastion's zone. Only when what is at hand makes the 3 with what is carried; then
// - with a pickaxe carried (a worn one): the blackstone mined with it first, the stone pickaxe made, no wooden one;
// - with none: the wooden one first (never dig by hand, 12d and 9f), then the blackstone with it, then the stone pickaxe.
// A dig whose pickaxe is gone stops (never by hand); what the blackstone does not cover is wood as before. One pickaxe a making
// (3 blackstone): the spare rule asks again for the next.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { normalizeDimension } from "../core/worldState";
import type { ActionContext } from "./context";
import { inBastionZone } from "./bastion";
import { carriedNow, carriesPickaxe, PICKAXE_HEAD, type PickaxeItem } from "./pickaxePlan";
import { blockSight, eyesOf } from "./vanilla";

/** 25b2: blackstone at hand mined for a stone pickaxe where a wooden one would be made in the Nether; off: the line (wood). */
export const blackstonePickKnobs = { on: (process.env.BLACKSTONE_PICKAXE ?? "on").trim().toLowerCase() !== "off" };

/** How far from the feet the look for blackstone at hand goes (blockSight then holds it to the eyes' reach, 4.5). */
const LOOK_RADIUS = 6;
/** Blocks a hole lets out. */
const FLUIDS = new Set(["lava", "water", "bubble_column"]);
const FACES = [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 1, 0), new Vec3(0, -1, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)];

/** 25b2 (pure): the blackstone still to mine for one stone pickaxe with what is carried. */
export function blackstoneWanted(carried: Readonly<Record<string, number>>): number {
  return Math.max(0, PICKAXE_HEAD - (carried.blackstone ?? 0));
}

/**
 * 25b2 (pure): when a pickaxe of `item` is to be made: the blackstone at hand mined first with the pickaxe carried ("first"),
 * after the wooden one with it ("after"), or not at all (null: as before). Only for a wooden one in the Nether, the knob on, and
 * blackstone enough at hand (`atHand` blocks) to make the 3 with what is carried.
 */
export function blackstoneStep(v: { dimension: unknown; item: PickaxeItem; carried: Readonly<Record<string, number>>; pickaxe: boolean; atHand: number }, knob = blackstonePickKnobs.on): "first" | "after" | null {
  if (!knob || v.item !== "wooden_pickaxe" || normalizeDimension(v.dimension) !== "the_nether") return null;
  const need = blackstoneWanted(v.carried);
  if (need <= 0 || v.atHand < need) return null;
  return v.pickaxe ? "first" : "after";
}

/** The blackstone at hand: in reach and sight of the eyes where the bot stands, no fluid at a face, not under the feet, in no bastion's zone; nearest first. */
export function blackstoneAtHand(bot: Bot): Vec3[] {
  const id = bot.registry.blocksByName.blackstone?.id;
  if (id === undefined || !bot.entity || typeof bot.findBlocks !== "function") return [];
  const feet = bot.entity.position;
  const eye = eyesOf(bot);
  const found = bot.findBlocks({ matching: id, maxDistance: LOOK_RADIUS, count: 64 });
  const out: Array<{ at: Vec3; d: number }> = [];
  for (const p of found) {
    if (p.y < Math.floor(feet.y + 0.01) && Math.abs(p.x + 0.5 - feet.x) < 0.8 && Math.abs(p.z + 0.5 - feet.z) < 0.8) continue;
    if (FACES.some((f) => FLUIDS.has(bot.blockAt(p.plus(f))?.name ?? ""))) continue;
    if (inBastionZone(bot, { x: p.x, y: p.y, z: p.z }, "zone")) continue;
    if (!("sight" in blockSight(bot.world, eye, p))) continue;
    out.push({ at: p, d: eye.distanceTo(p.offset(0.5, 0.5, 0.5)) });
  }
  return out.sort((a, b) => a.d - b.d).map((x) => x.at);
}

/** The step for a plan's making now (blackstoneStep with what the bot carries and sees), with the blocks at hand. */
export function blackstoneStepNow(bot: Bot, item: PickaxeItem): { when: "first" | "after"; at: Vec3[] } | null {
  if (!blackstonePickKnobs.on || item !== "wooden_pickaxe" || normalizeDimension(bot.game?.dimension) !== "the_nether") return null;
  const carried = carriedNow(bot);
  const at = blackstoneAtHand(bot);
  const when = blackstoneStep({ dimension: bot.game?.dimension, item, carried, pickaxe: carriesPickaxe(bot), atHand: at.length });
  return when ? { when, at } : null;
}

/**
 * Mines the blackstone at hand (mc.mine's dig from where the bot stands, its pickup) until 3 are carried, a dig fails twice, or
 * no pickaxe is left (never by hand). The words of what it did.
 */
export async function mineBlackstone(ctx: ActionContext, at: readonly Vec3[]): Promise<string> {
  const { bot } = ctx;
  const { mine } = await import("./blocks");
  const had = carriedNow(bot).blackstone ?? 0;
  let failed = 0;
  let why = "";
  for (const p of at) {
    if (blackstoneWanted(carriedNow(bot)) <= 0) break;
    if (!carriesPickaxe(bot)) {
      why = "no pickaxe left (never by hand)";
      break;
    }
    if (bot.blockAt(p)?.name !== "blackstone") continue;
    try {
      await mine(ctx, p, { pickUp: true });
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      why = error instanceof Error ? error.message.slice(0, 120) : String(error);
      failed += 1;
      if (failed >= 2) break;
    }
  }
  const got = (carriedNow(bot).blackstone ?? 0) - had;
  const carried = carriedNow(bot).blackstone ?? 0;
  return `mined ${got} blackstone at hand (${carried} carried)${carried < PICKAXE_HEAD && why ? `: ${why}` : ""}`;
}
