// 6h: which runs keep the bow for the End (src/body/bowLock.ts): a goal whose ask names the dragon or
// the End fight (z1-dragon-from-nothing's "Kill the ender dragon."), not one that only mentions it in
// the sentences that tell the situation.
// 14m (docs/phases/14m.md), the owner's word: after the dragon the bot goes home through the exit portal (src/body/endExit.ts)
// "unless the bot has a further task, e.g. going into an End city": endStayGoal reads that from the ask's words.
//
// rt1 (docs/phases/rt1.md), the owner's word of 2026-12-13: both word lists below are the net, not the way. They know English
// only ("dragon", "end_city"), so "complete minecraft", "beat the game" and "kill the ender dragon" said in German started
// without the End run's rules. The task router says both about a task now, in its one call before the first turn (src/brain/router.ts:
// dragon_run, end_stay); these lists decide where no model was asked or its call failed (routeByRules, and a loop that
// was given no route).
import type { Observation } from "../body/observe";
import { deathAllowed, endMeansOf, endMeansWords, noMeansWhy, pillarsOpenIn } from "../body/crystalBook";
import { taskPart, wordsOf } from "./packs/library";

const END_RUN_WORDS = ["dragon", "ender_dragon", "end_fight", "the_end_fight"];

export function endRunGoal(goal: string): boolean {
  const words = wordsOf(taskPart(goal));
  return END_RUN_WORDS.some((w) => words.has(w));
}

/**
 * 14m: what the ask names to do in the End beyond the dragon, each as wordsOf has it (one word, or two or three joined by
 * "_"): an End city or ship (elytra, shulkers and their shells and boxes, purpur), the dragon's egg, a gateway to the outer
 * islands, chorus, the dragon's breath, or staying in the End.
 */
const END_STAY_WORDS = [
  "end_city",
  "end_cities",
  "city",
  "cities",
  "end_ship",
  "ship",
  "elytra",
  "shulker",
  "shulkers",
  "shulker_box",
  "shulker_boxes",
  "shulker_shell",
  "shulker_shells",
  "purpur",
  "egg",
  "dragon_egg",
  "gateway",
  "gateways",
  "end_gateway",
  "outer_island",
  "outer_islands",
  "chorus",
  "chorus_fruit",
  "dragon_breath",
  "dragon_s_breath",
  "stay_in_the"
];

/** 14m: the first word of the ask that names more to do in the End (the bot stays there after the kill), or null: home by default. */
export function endStayGoal(goal: string): string | null {
  const words = wordsOf(taskPart(goal));
  return END_STAY_WORDS.find((w) => words.has(w)) ?? null;
}

/**
 * 19h2 (docs/phases/19h2.md), the owner's word (2026-12-04) on 19h's third open point: a give-up in the End with the dragon
 * alive is held with the End's words, not the overworld's (loop.ts holdWholeRunGiveUp answered z19a-s1's give-up at 352.8
 * min with "go much further, a few hundred to a thousand blocks", and the model went on to build a bridge "out over the void
 * to create a way back by respawning"). The words follow what is carried, as the CRYSTALS line does (src/body/crystalBook.ts
 * endMeansOf, decided in code): with a means, it still clears the crystals and dying on purpose is no way (19h); with none and
 * a pillar open, a death is allowed as the way back. endHoldKnobs.on off: the holds' words as they were in every world.
 */
export const endHoldKnobs = { on: true };

/**
 * 21f, the owner's word after z21a (src/body/endExit.ts homeAtFinish): a finish after the dragon's death whose way home through
 * the exit portal failed is held with these words (pure): what failed, and the model's own way into the portal.
 */
export function finishHomeWords(why: string): string {
  return [
    `Not ended: the dragon is dead, and the run ends as a speedrun does, through the exit portal in the middle back to the overworld. The body's way home failed: ${why}.`,
    "Go to the fountain at (0, 0) and step in: mc.enterPortal() within 16 of it (lit about 10 s after the death). Then finish."
  ].join("\n");
}

/** 19h2: the hold's words for a give-up in the End (pure), or null out of the End. */
export function endHoldWords(o: Pick<Observation, "dimension" | "inventory"> & Partial<Pick<Observation, "crystals">>): string | null {
  if (!endHoldKnobs.on || o.dimension !== "the_end") return null;
  const intro = "In the End only the dragon's death opens the way home: no portal leads back before it.";
  const next = "Plan it again from what you carry and see now (update_plan) and run the first step now.";
  const means = endMeansOf(o.inventory);
  const open = pillarsOpenIn(o.crystals);
  if (open && deathAllowed(1, means)) {
    return [`${intro} Nothing you carry clears a crystal (${noMeansWhy(means)}), and nothing in the End makes one: the dragon cannot be beaten from here, so a death is allowed now as the way back (the CRYSTALS line): you respawn in the overworld with nothing, restock there and come back through the end portal.`, next].join("\n");
  }
  const keep = "Keep alive first: out of the dragon's path and its breath, away from endermen, back from the edges.";
  // A CRYSTALS line with no pillar open: all cleared. No line at all (no position read): a means' words, as 19h's.
  if (!open && o.crystals) return [`${intro} Every pillar is cleared: the dragon fight is what is left (the end_fight pack). ${keep}`, next].join("\n");
  const words = endMeansWords(means);
  const can = words ? `What you carry still clears the crystals: ${words}. ${keep} Then the open pillars of the CRYSTALS line one at a time, then the dragon.` : `${keep} Make do with what is here.`;
  return [`${intro} Dying on purpose is no way: it loses all you carry and may end the run. ${can}`, next].join("\n");
}
