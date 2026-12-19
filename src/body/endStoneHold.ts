// Round tower1, part two (docs/phases/tower1.md), the owner's word of 2026-12-16 after the replay of tobycm9-13 (6e1f0e28;
// translated): "arrived in the End he farmed end stone again straight away although he still had enough blocks. Does he not
// use the stones he has in the inventory to build up? Before he farms blocks he should first use up the ones he has, down to
// a reserve of 32 or so; instead he farms before every tower."
//
// In that run the model's own mc.collect("end_stone", 64) went before the towers with 184, 123, 122 and 75 of the towers'
// blocks carried (140.0 to 148.4 min), each call cut by a fireball, the breath or charge_hole; the pack said "carry 40 or more
// (end stone first, mc.collect("end_stone", 64))". tower1's first part changed the pack's words (packs/end.md). With them, in
// g3-few-arrows on 2026-12-16 (the eval's own server), the model built its towers of cobblestone down to 23 and dug then, but
// dug once before its first tower too, with 122 cobblestone carried (2.9 min, 13 end stone in 31 s). The words alone did not
// hold it, and in the series the run's reasoning that leads to such a dig is not in the replay. So the rule is the body's:
// while crystals stand in the End run, the model's mc.collect of end stone waits while the towers' blocks carried
// (endKit.ts towerBlocksIn: cobblestone and the rest of pillar.ts PILLAR_BLOCKS count as end stone does) reach the tallest
// tower left and TOWER_RESERVE more. The tower is reckoned as mc.smashCrystal builds it (crystalHand.ts: to a block under the
// pillar's top, 2 more for the cover) for the tallest open pillar (its top as the crystal book has it, else the tallest a
// pillar has, TALLEST_TOP), from the island's ground by the ring (ISLAND_GROUND) or the bot's feet where they are lower: a
// bot on a pillar's top or a tower would reckon a tower too short from there, and smashCrystal's refusal ("N blocks needed,
// M carried: dig end stone first") would meet this one's. The same blocks count on both sides (PILLAR_BLOCKS), and 32 more
// than a tower from the ground is more than any foot by the ring lies under it. Knob endStoneHoldKnobs.hold
// (END_STONE_HOLD=off: the line).
import type { Bot } from "mineflayer";
import { countInventory, normalizeDimension } from "../core/worldState";
import { isEndRun } from "./bowLock";
import { crystalBook, openPillars } from "./crystalBook";
import { towerBlocksIn } from "./endKit";

/** tower1: the model's mc.collect of end stone waits while enough is carried (END_STONE_HOLD=off: the line, it digs). */
export const endStoneHoldKnobs = { hold: (process.env.END_STONE_HOLD ?? "on").trim().toLowerCase() !== "off" };
/** The owner's reserve beyond the next tower ("32 or so"). */
export const TOWER_RESERVE = 32;
/** The tallest pillar's top (the game's pillars: 76 + 3 i, i up to 9), for a pillar whose own top is not known yet. */
export const TALLEST_TOP = 103;
/** The island's ground by the pillars' ring (crystalBook.ts END_TOWER_BLOCKS: about y 60). */
export const ISLAND_GROUND = 60;

/** The blocks mc.smashCrystal's tower takes from feet at `feetY` to a pillar whose bedrock is at `top`: to a block under it, and the cover's 2 (pure). */
export function towerTakes(top: number, feetY: number): number {
  return Math.max(0, top - 1 - feetY) + 2;
}

export interface EndStoneView {
  endRun: boolean;
  inEnd: boolean;
  /** The block mc.collect is asked for. */
  block: string;
  carried: Readonly<Record<string, number>>;
  /** The pillars whose crystals still stand (crystalBook.ts openPillars), with their tops where known. */
  open: ReadonlyArray<{ top: number | null }>;
  /** The bot's feet's block y (a tower is reckoned from ISLAND_GROUND, or from here where it is lower). */
  feetY: number;
}

/** tower1 (pure): why the model's mc.collect of end stone waits now, in words, or null when it digs. */
export function endStoneHold(view: EndStoneView): string | null {
  if (!view.endRun || !view.inEnd || view.open.length === 0) return null;
  if (view.block.replace(/^minecraft:/, "") !== "end_stone") return null;
  const from = Math.min(view.feetY, ISLAND_GROUND);
  const tallest = Math.max(...view.open.map((p) => towerTakes(p.top ?? TALLEST_TOP, from)));
  const carried = towerBlocksIn(view.carried);
  if (carried < tallest + TOWER_RESERVE) return null;
  return (
    `no end stone dug now: ${carried} blocks for the towers carried, any kind of them builds a tower (mc.smashCrystal takes end stone first where carried), ` +
    `and that is more than the tallest tower left takes from the island's ground (${tallest}) and ${TOWER_RESERVE} kept; use them first, dig end stone when fewer than ${tallest + TOWER_RESERVE} are left`
  );
}

/** The bot's side of endStoneHold: the End run, the dimension, what is carried, the crystal book as it stands (no look). */
export function endStoneHoldOf(bot: Bot, block: string): string | null {
  if (!endStoneHoldKnobs.hold || !bot.entity?.position) return null;
  const inEnd = normalizeDimension(bot.game?.dimension) === "the_end";
  if (!inEnd || !isEndRun(bot)) return null;
  return endStoneHold({ endRun: true, inEnd, block, carried: countInventory(bot.inventory.slots), open: openPillars(crystalBook(bot, false)), feetY: Math.floor(bot.entity.position.y) });
}
