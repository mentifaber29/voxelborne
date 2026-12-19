import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { normalizeDimension } from "../core/worldState";
import { place } from "./blocks";
import type { ActionContext } from "./context";
import { compassDirection } from "./hearing";
import { wearArmor, wearsGold } from "./items";
import { runGoal } from "./nav";
import { goldOnArrival } from "./netherGold";
import { nearbyEntities } from "./observe";
import { pocketKnobs, underALavaFall } from "./portalPocket";

/**
 * The arrival in the Nether (phase 5i): what waits round the arrival portal, and the first things a
 * player does about it. In 5g's `r1` the arrival portal stood with lava on two sides at foot level;
 * the bot burned once, was killed by piglins at the portal twice, and fled back into them a third time.
 * Lava next to the way out is covered with carried blocks (water evaporates in the Nether); with
 * piglins about, a carried golden piece is put on.
 * 15a, the owner's word (netherGold.ts): no gold worn on the arrival, a golden piece carried goes on, else one is made of
 * the gold carried at once (the helmet of 5 ingots' worth, else the boots of 4), before anything else; with less, the gold
 * ore in sight is mined first, after the lava beside the way out is covered.
 * 15b, the owner's word of 2026-12-01 (netherGold.ts helmetStep): the piece is the golden helmet (carried, else made of 5
 * ingots' worth, else the gold ore mined for the nuggets missing first); golden boots only with no pickaxe for the nuggets.
 * 22c (portalPocket.ts, pocketKnobs.cover): no block on lava with lava over it, a fall's landing (z22c: the two falls down the
 * faces of the portal's west column landed on the floor and ran off west, away from the bot; a block on each landing lifted it
 * to the body's height, and from there the falls ran into the cells in front of the bot: 51 minutes in the portal).
 */

/** Blocks to cover lava with: plain stone and earth, never wood (lava sets it alight) or obsidian (kept for portals). */
export const COVER_BLOCKS = ["cobblestone", "netherrack", "cobbled_deepslate", "blackstone", "stone", "dirt", "andesite", "diorite", "granite", "tuff", "basalt", "soul_soil", "gravel", "sand"];

/** Lava this close to the arrival (sideways, the floor and feet levels) is next to the way out. */
const LAVA_REACH = 3;
/** At most this many blocks go into lava, and this long. */
const MAX_COVER = 12;
const COVER_MS = 15000;
/** Piglins and hoglins this close to the arrival are reported. */
const MOB_REACH = 16;

export interface ArrivalReport {
  /** Lava cells within 3 blocks at the floor and feet levels, before covering. */
  lava: number;
  /** How many of them got a block. */
  covered: number;
  /** The directions the lava lies in, from the bot. */
  lavaDirections: string[];
  /** Piglins, hoglins and other hostiles within 16 blocks. */
  mobs: Array<{ name: string; distance: number }>;
  /** A golden piece is worn (piglins leave the bot alone then). */
  gold: boolean;
  /** 15a: what the body did for a gold piece (netherGold.ts goldOnArrival), or null. */
  goldMade?: string | null;
  /** One line for the action's result. */
  text: string;
}

function coverBlock(bot: Bot): string | null {
  for (const name of COVER_BLOCKS) if (bot.inventory.items().some((i) => i.name === name)) return name;
  return null;
}

/** Lava cells round the bot that a step out could meet: the feet level and the floor under it. */
export function lavaNearArrival(bot: Bot, reach = LAVA_REACH): Vec3[] {
  const feet = bot.entity.position.floored();
  const out: Vec3[] = [];
  for (let dx = -reach; dx <= reach; dx++) {
    for (let dz = -reach; dz <= reach; dz++) {
      for (const dy of [-1, 0]) {
        const cell = feet.offset(dx, dy, dz);
        if (bot.blockAt(cell)?.name === "lava") out.push(cell);
      }
    }
  }
  return out.sort((a, b) => a.distanceTo(feet) - b.distanceTo(feet));
}

/**
 * Looks round the arrival and makes it safer: covers the lava next to the way out with carried
 * blocks (the nearest first, those it can reach and see), puts on a carried golden piece when
 * piglins are about, and says what it found. Never throws: the trip itself succeeded.
 */
export async function secureArrival(ctx: ActionContext): Promise<ArrivalReport> {
  const { bot } = ctx;
  const nether = normalizeDimension(bot.game?.dimension) === "the_nether";
  // 15a: the gold piece first (worn, or made of the gold carried and worn), before anything else.
  const goldFirst = nether ? await goldOnArrival(ctx, "first") : null;
  const lava = lavaNearArrival(bot);
  const here = bot.entity.position;
  const lavaDirections = [...new Set(lava.map((c) => compassDirection(here, c.offset(0.5, 0.5, 0.5))))];
  let covered = 0;
  let falls = 0;
  const started = Date.now();
  for (const cell of lava) {
    if (covered >= MAX_COVER || Date.now() - started > COVER_MS || ctx.signal.aborted) break;
    const block = coverBlock(bot);
    if (!block) break;
    // Still lava (a flow may have gone), and nothing stands in the cell.
    if (bot.blockAt(cell)?.name !== "lava") continue;
    // 22c: a fall's landing is left: covered, the fall lands on the block and runs on a block higher.
    if (pocketKnobs.cover && underALavaFall((p) => bot.blockAt(p), cell)) {
      falls++;
      continue;
    }
    try {
      await place(ctx, block, cell);
      covered += 1;
    } catch {
      // Out of reach or out of sight: the next one.
    }
  }
  // 15a: with too little gold, the gold ore in sight mined after the lava is covered, then the piece.
  const goldMined = nether && !goldFirst ? await goldOnArrival(ctx, "mine") : null;
  const goldMade = goldFirst ?? goldMined;
  const mobs = nearbyEntities(bot, { maxDistance: MOB_REACH })
    .filter((e) => e.kind === "hostile" || e.name === "piglin" || e.name === "hoglin" || e.name === "piglin_brute")
    .map((e) => ({ name: e.name, distance: e.distance }));
  let gold = wearsGold(bot);
  if (nether && !gold && mobs.some((m) => m.name === "piglin") && bot.inventory.items().some((i) => i.name.startsWith("golden_") && /(helmet|chestplate|leggings|boots)$/.test(i.name))) {
    try {
      await wearArmor(ctx, { gold: true });
      gold = wearsGold(bot);
    } catch {
      // Not now.
    }
  }
  const parts: string[] = [];
  if (goldMade) parts.push(goldMade);
  if (lava.length === 0) parts.push("no lava within 3 blocks");
  else {
    const left = lava.length - covered - falls;
    const fallWords = falls > 0 ? `; ${falls} under a lava fall left (a block there lifts the fall's lava to the body's height): keep off them` : "";
    parts.push(`lava at ${lava.length} cells within 3 blocks (${lavaDirections.join(", ")})${covered > 0 ? `, covered ${covered} with blocks` : ""}${left > 0 ? `; ${left} left${coverBlock(bot) ? " (out of reach or sight)" : " (no stone or netherrack carried to cover it)"}: keep off them` : ""}${fallWords}`);
  }
  if (mobs.length > 0) {
    const names = mobs.slice(0, 5).map((m) => `${m.name} ${m.distance}`).join(", ");
    const piglins = mobs.some((m) => m.name === "piglin");
    parts.push(`hostile or wary mobs within 16: ${names}${piglins ? (gold ? " (gold worn: piglins leave the bot alone)" : " (no gold worn: piglins attack)") : ""}`);
  }
  return { lava: lava.length, covered, lavaDirections, mobs, gold, goldMade, text: parts.join("; ") };
}

const HOT = new Set(["lava", "fire", "soul_fire", "magma_block", "campfire", "soul_campfire"]);

/**
 * Out of the arrival portal when the trip's own step out found no cell without lava beside it and
 * there was nothing to cover the lava with: a cell with lava beside it, the fewest such sides first,
 * walked to (5g's r1 stood in its portal five minutes, burning: inside a portal the cooldown keeps
 * renewing, so it neither stepped out nor went back). Out of it, the portal takes the bot back.
 */
export async function stepOutAnyway(ctx: ActionContext): Promise<boolean> {
  const { bot } = ctx;
  const feet = bot.entity.position.floored();
  const sides = [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)];
  const candidates: Array<{ cell: Vec3; lava: number }> = [];
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      for (let dy = -1; dy <= 1; dy++) {
        const cell = feet.offset(dx, dy, dz);
        const here = bot.blockAt(cell);
        const head = bot.blockAt(cell.offset(0, 1, 0));
        const floor = bot.blockAt(cell.offset(0, -1, 0));
        if (!here || !head || !floor) continue;
        if (here.boundingBox !== "empty" || head.boundingBox !== "empty" || floor.boundingBox !== "block") continue;
        if ([here, head].some((b) => b.name === "nether_portal" || HOT.has(b.name)) || HOT.has(floor.name)) continue;
        const lava = sides.filter((d) => bot.blockAt(cell.plus(d))?.name === "lava").length;
        candidates.push({ cell, lava });
      }
    }
  }
  candidates.sort((a, b) => a.lava - b.lava || a.cell.distanceTo(feet) - b.cell.distanceTo(feet));
  for (const { cell } of candidates.slice(0, 3)) {
    try {
      await runGoal(ctx, new goals.GoalBlock(cell.x, cell.y, cell.z), 5000, "step out of the arrival portal");
    } catch {
      continue;
    }
    const at = bot.entity.position.floored();
    if (bot.blockAt(at)?.name !== "nether_portal" && bot.blockAt(at.offset(0, 1, 0))?.name !== "nether_portal") return true;
  }
  return false;
}
