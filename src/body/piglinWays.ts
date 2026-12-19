// Round 20d, the death of z20g-s8 (main 58b554ce, server 8, 2026-12-04, 205.4 min, killed by piglins in the Nether with 7 rods
// and 11 pearls) and the handoff's fix for it (docs/handoff-2026-12-04.md 20d, the coordinator's, not a word of the
// owner's): "without a golden helmet keep away from piglins". Its golden helmet broke
// at 194.23 (helmetAhead.ts has the case); from then on it wore iron only, and piglins attack a player who wears no gold. At
// 203.3 the model's mc.goTo for the portal, 1,000 blocks off, led on through a crimson forest: 5 piglins with crossbows and 4
// hoglins; the flights (flee_group) ran 57 and 36 blocks among them and it died.
//
// What exists for this, used narrowly: observe.ts calls a piglin hostile while the bot wears no gold, so the reflexes defend or
// flee; netherGold.ts mines no gold ore with a piglin within PIGLIN_SEES; and the walks' step rule (nav.ts) already goes round
// a polar bear family (bears.ts bearStepCost) and a witch's sight (witchWays.ts witchStepCost) where that is not much longer.
// So, in the Nether and with no golden piece worn only, a step within PIGLIN_CLEAR of a piglin costs PIGLIN_STEP_COST, as a
// bear family's: a goTo, a gathering's leg, a flight's leg goes round them where it can. With gold worn, or in another
// dimension, nothing changes. Brutes (a bastion's, gold or not) keep bastion.ts's zone; zombified piglins are neutral.
// Knob: piglinWaysKnobs.round (HELMET_PIGLINS=off: as before). Pure but for what reads `bot.entities` and the armour worn. No
// import of nav.ts (it reads this file).
import type { Bot } from "mineflayer";
import { normalizeDimension } from "../core/worldState";
import { wearsGold } from "./items";
import { isDead } from "./threats";

/** 20d: the walks go round piglins while no gold is worn (HELMET_PIGLINS=off: as before). */
export const piglinWaysKnobs: { round: boolean } = {
  round: (process.env.HELMET_PIGLINS ?? "on").trim().toLowerCase() !== "off"
};

/** Vanilla: a piglin goes for a player wearing no gold that it sees within this (its follow range; netherGold.ts PIGLIN_SEES). */
export const PIGLIN_CLEAR = 16;
/** Above or below the bot by more than this a piglin is not weighed (as bears.ts's 8). */
export const PIGLIN_CLEAR_DY = 8;
/** What a step within PIGLIN_CLEAR of a piglin costs a walk (bears.ts BEAR_STEP_COST): round them where that is not much longer. */
export const PIGLIN_STEP_COST = 2;
/** The piglins are read again at most this often (bears.ts's half second). */
const READ_MS = 500;
/** Piglins this near the bot are weighed (a walk's plan reaches about this far ahead). */
const READ_WITHIN = 96;

/** 20d: the state the step cost reads (pure). */
export interface PiglinWaysState {
  dimension: string;
  goldWorn: boolean;
  piglins: ReadonlyArray<{ x: number; y: number; z: number }>;
}

/** 20d: whether the walks weigh the piglins at all: in the Nether, no golden piece worn, one or more about (pure). */
export function piglinsWeighed(s: PiglinWaysState): boolean {
  return piglinWaysKnobs.round && s.dimension === "the_nether" && !s.goldWorn && s.piglins.length > 0;
}

/** 20d: what a step at `p` (a block's corner) costs for the piglins of `s` (pure): PIGLIN_STEP_COST within their reach, else 0. */
export function piglinStepCostOf(s: PiglinWaysState, p: { x: number; y: number; z: number }): number {
  if (!piglinsWeighed(s)) return 0;
  const x = p.x + 0.5;
  const z = p.z + 0.5;
  return s.piglins.some((m) => Math.abs(p.y - m.y) <= PIGLIN_CLEAR_DY && Math.hypot(x - m.x, z - m.z) < PIGLIN_CLEAR) ? PIGLIN_STEP_COST : 0;
}

const reads = new WeakMap<Bot, { at: number; state: PiglinWaysState }>();

/** The bot's state for the step cost: the dimension, gold worn, the live piglins within READ_WITHIN. */
export function piglinWaysOf(bot: Bot): PiglinWaysState {
  const dimension = normalizeDimension(bot.game?.dimension);
  const here = bot.entity?.position;
  const piglins: Array<{ x: number; y: number; z: number }> = [];
  if (dimension === "the_nether" && here && piglinWaysKnobs.round && !wearsGold(bot)) {
    for (const e of Object.values(bot.entities ?? {})) {
      if (e?.name !== "piglin" || !e.position || e === bot.entity || isDead(bot, e)) continue;
      if (e.position.distanceTo(here) <= READ_WITHIN) piglins.push({ x: e.position.x, y: e.position.y, z: e.position.z });
    }
  }
  return { dimension, goldWorn: wearsGold(bot), piglins };
}

/**
 * 20d: nav.ts's step rule: in the Nether with no gold worn, a step within PIGLIN_CLEAR of a piglin (read again every half
 * second) costs PIGLIN_STEP_COST, so a walk goes round them where that is not much longer; gold worn or none about, 0.
 */
export function piglinStepCost(bot: Bot): (block: { position?: { x: number; y: number; z: number } }) => number {
  return (block) => {
    const p = block.position;
    if (!p || !piglinWaysKnobs.round) return 0;
    const now = Date.now();
    let read = reads.get(bot);
    if (!read || now - read.at > READ_MS) {
      read = { at: now, state: piglinWaysOf(bot) };
      reads.set(bot, read);
    }
    return piglinStepCostOf(read.state, p);
  };
}
