// 20g (docs/phases/20g.md), the owner's word of 2026-12-04 (translated): "Before going down to the stronghold,
// check whether he has, or will have, everything. If something is missing, he looks for it right up top on the way to the
// stronghold. Only wood and food: he needs those anyway, and with wood he can make everything else. Wood only by the
// pickaxes: none needed while the pickaxes are enough to dig into the stronghold and get the 3 stacks of blocks (192), plus a
// reserve; none either while he has the arrows or can make them of what he carries (32 with a bow, 19k): with arrows he
// needs neither the stacks of blocks nor as many spare pickaxes. He must look for wood up top on the way when he has not
// enough blocks, no spare pickaxes and no way to craft them, and cannot make enough arrows. Food: enough for the way and to
// get through the End's gate (12 meals, 4 with the arrows' way). Until he has these he restocks wood and food, and only then
// goes down."
//
// z20d-s5 (58b554ce, server 5, died at 532.0 min in a desert): the stronghold's point at 419.5 min, at the surface over an
// ocean at its start's column (12004, 16484), with no pickaxe (stone ones broke at 391.7 and 408.7), 1 stick and no planks
// or logs (a crafting table carried), 24 arrows and a bow (1 flint: 28 with what it carried), 88 of the pillar's blocks,
// 17 meals and 7 raw. It went down at once; a stone pickaxe of a dead bush's sticks broke at 428.8 on the way in, and the
// End's gate (19k) refused it at 433.8: no pickaxe, 25 of 32 arrows, 88 of 192 blocks, 10 of 12 meals. Up top again it
// found no tree in 100 minutes of desert and coast (the model's own look at 420.3 saw no log within 128 of the column),
// the body ate the last porkchop at 504.6, and a parched shot it.
//
// So, where the search goes down (strongholdSearch.ts descend: within NEAR_WALK of the start's column, before its scan or
// stair begins; the open profile's frames seen from afar too), in a dragon run (bowLock.ts isEndRun), one check of what is
// carried (descentKitCheck, pure), with 19k's gate's numbers (endKit.ts):
// - the arrows' way: END_GATE_ARROWS (32) and a bow or a crossbow, carried or made of what is carried (a bow of 3 string
//   and 3 sticks, 4 arrows of a flint, a stick and a feather; at a table, the one carried or one of 4 planks);
// - with the arrows' way one pickaxe of stone or better, carried (not worn) or made of what is carried (19k2, the owner's
//   answer of 2026-12-04: "always at least one pickaxe; with enough arrows he hardly needs them"; endKit.ts
//   endGateKnobs.onePickaxe, off: none);
// - else the pickaxes' uses wanted: digging in (DESCENT_DIG_USES), the stone bricks short of the 192 blocks
//   (END_BLOCKS_NO_ARROWS, the pillar's blocks carried counted as the gate counts them), and a spare
//   (DESCENT_SPARE_USES); against them every pickaxe's uses carried and those the sticks and the wood carried make (the
//   heads of diamonds, iron, then stone: the stone the way down digs once one pickaxe is there; a wooden one first when
//   nothing else makes the first);
// - wood short while those fall short, and the logs that make them up (the fewest that do, by the same count);
// - food: the gate's meals (END_GATE_MEALS, END_GATE_MEALS_ARROWS with the arrows' way) and the way's to it
//   (DESCENT_WAY_MEALS), cooked meals as the gate counts them (core/meals.ts countMeals).
// Short, the restock up top before the way down (descentRestock): the logs of trees in sight (woodUpTop: the seam round
// 20f's wider look joined at the merge: legLogs.ts trunkNear within DESCENT_WOOD_SIGHT and fetchLegLogs), the meals by
// mc.gatherFood (its legs outward over ground not looked at, its cooking of the raw carried), then the trees in sight
// again where the gathering left the bot. Still short: the search stops with the words of what is short, why, and how to
// get it, and the next mc.findStronghold() checks again; enough: the search walks back to the column and down. Once down
// (the scan or the stair begun), never again: no way back up for it. descentKitKnobs.on (DESCENT_KIT=off): the line.
// A restock cut before its end (the 14i neighbour on the fix: z13d-s4's column in the sea, mc.gatherFood dove for the sea
// floor's stone and the air reflex cut the program 9 times in 4 minutes, each next call the same) is not begun again
// within DESCENT_CUT_MS while nothing more is carried: that call stops with the words at once
// (descentKitKnobs.cutHold, DESCENT_KIT_CUT=off: begun again each call).
//
// 20g2 (docs/phases/20g2.md), the owner's word of 2026-12-04 on 20g's questions: digging in is reckoned at 400
// uses, not the median 300 of seven dig-ins (Q2; two took 570 and 598: descentKitKnobs.dig, DESCENT_DIG=off: 300); and the
// arrows' way wants the wood for digging in too (Q3, "yes, 1 log": with 32 arrows, a bow and one stone pickaxe and no sticks
// the way in may wear it out with none to make again; one log makes 8 sticks, 4 stone pickaxes of the dug stone): with the
// arrows' way the pickaxes' uses carried and to make reach DESCENT_DIG_USES, no bricks and no spare
// (descentKitKnobs.arrowsDig, DESCENT_ARROWS_DIG=off: 19k2's one pickaxe only). The spare stays one stone pickaxe's (Q1).
//
// 20f5 (docs/phases/20f5.md), the owner's word of 2026-12-05 (Q146, "yes"): the restock's wood up top keeps off
// players' logs, by 20f4's rule (legLogs.ts legLogsKnobs.endPlayers, LEG_LOGS_END_PLAYERS=off: the line): woodUpTop's look takes
// no trunk whose lowest log is within PLAYER_KEEP_OFF (32) of a foreign player, measured from the trunk; it takes the next one.
// With every tree in sight near one, its words say so (the trunk and that it is left), not "no tree in sight".
import type { Bot } from "mineflayer";
import { countMeals, roundMeals } from "../core/meals";
import { countInventory, normalizeDimension } from "../core/worldState";
import { isEndRun } from "./bowLock";
import type { ActionContext } from "./context";
import { RAW_TO_COOKED } from "./cook";
import { END_BLOCKS_NO_ARROWS, END_GATE_ARROWS, END_GATE_MEALS, END_GATE_MEALS_ARROWS, endGateKnobs, endKitViewOf, type EndKitView } from "./endKit";
import { ActionError } from "./errors";
import { GATHER_SECONDS, climbToSurface, gatherFood, undergroundAt, type GatherFoodResult } from "./gatherFood";
import { LEG_LOGS, PLAYER_KEEP_OFF, fetchLegLogs, legLogsKnobs, logsWorth, playersKept, trunkNear } from "./legLogs";
import { PICKAXE_STONES } from "./pickaxePlan";
import { PILLAR_BLOCKS } from "./pillar";
import { WORN_TOOL, tierRank } from "./tools";

/** 20g: the check and the restock before the way down (DESCENT_KIT=off: the line, down at once). */
export const descentKitKnobs = {
  on: (process.env.DESCENT_KIT ?? "on").trim().toLowerCase() !== "off",
  cutHold: (process.env.DESCENT_KIT_CUT ?? "on").trim().toLowerCase() !== "off",
  /** 20g2 (Q2): digging in reckoned at DESCENT_DIG_USES (400); off (DESCENT_DIG=off): 20g's DESCENT_DIG_USES_20G (300). */
  dig: (process.env.DESCENT_DIG ?? "on").trim().toLowerCase() !== "off",
  /** 20g2 (Q3): the arrows' way wants the uses to dig in too; off (DESCENT_ARROWS_DIG=off): 19k2's one pickaxe only. */
  arrowsDig: (process.env.DESCENT_ARROWS_DIG ?? "on").trim().toLowerCase() !== "off"
};

/** 20g: how long a restock cut before its end keeps the next one from beginning while nothing more is carried. */
export const DESCENT_CUT_MS = 10 * 60_000;

/**
 * 20g: the pickaxes' uses the way into the stronghold takes, from the start's column at the surface to its first block:
 * the median of the dig-ins measured in the traces (the hotbar's pickaxe uses lost, "over the start" to the first block
 * seen): z20d-s5 130 (29 rows), z17h-s9 179 (27), z15d-s4 241 (56), z18c-s3 299 (89), z20c-s3 366 (62), z18d-s5 570 (80),
 * z19a-s1 598 (118). The stair takes 3 a row, the owner's probes 32 every 5th row (14x). 20g2: the line's (DESCENT_DIG=off).
 */
export const DESCENT_DIG_USES_20G = 300;
/** 20g2: the owner's word (Q2, 2026-12-04): 400, above five of the seven dig-ins (the two of 570 and 598 make pickaxes of the dug stone with the spare's sticks). */
export const DESCENT_DIG_USES = 400;
/** 20g2: the uses digging in is reckoned at now (descentKitKnobs.dig). */
export const descentDigUses = (): number => (descentKitKnobs.dig ? DESCENT_DIG_USES : DESCENT_DIG_USES_20G);
/** 20g: the spare beyond the way in and the bricks: a stone pickaxe's uses (14d's word: a spare of stone at least into the End). */
export const DESCENT_SPARE_USES = 131;
/**
 * 20g: the meals the way from the column to the End's gate takes besides the gate's own: the most measured was 5 (the
 * column to the End: z20d-s5 17 to 12 and 5 raw eaten, z19a-s1 9 to 4, z17h-s9 31 to 26, z20c-s3 18 to 14, z13e-s5 36 to 32,
 * z18d-s5 15 to 11.6, z18c-s3 21 to 20), and one more.
 */
export const DESCENT_WAY_MEALS = 6;
/** 20g: a tree this near the eyes and in sight is walked to for the logs (15e's boat wood: about 0.2 s a block on foot). */
export const DESCENT_WOOD_SIGHT = 32;
/** 20g: the trees one restock takes from at most. */
const WOOD_TREES = 4;
/** 20g: the gathering is begun only with this much of the search's time left (and the end's margin kept). */
const GATHER_MIN_S = 60;
const GATHER_END_MS = 20_000;
/** 20g: the words of a hold begin so (strongholdSearch.ts reads the search's stage from them). */
export const DESCENT_HOLD = "not down to the stronghold yet";

/** A pickaxe's uses when whole, by its material (for a view with no uses given). */
const USES: Readonly<Record<string, number>> = { wooden: 59, golden: 32, stone: 131, copper: 190, iron: 250, diamond: 1561, netherite: 2031 };
const STONE_USES = USES.stone;
const TABLE_PLANKS = 4;
const HEAD = 3;
const PICKAXE_STICKS = 2;
const ARROWS_A_CRAFT = 4;
const BOW_STICKS = 3;
const BOW_STRING = 3;
/** The most logs the check counts up to (more is said as this many). */
const MOST_LOGS = 32;

export interface DescentKitCheck {
  /** Wood or food short. */
  short: boolean;
  wood: {
    short: boolean;
    /** Every pickaxe's uses carried, the uses the sticks and wood carried make, the uses wanted. */
    carried: number;
    makeable: number;
    wanted: number;
    /** The stone bricks short of the 192 blocks (0 with the arrows' way). */
    bricks: number;
    /** The logs that make the uses up (0 when not short). */
    logs: number;
    /** 19k2: the arrows' way: one pickaxe of stone or better wanted, no bricks and no spare (20g2: `wanted` the uses to dig in, 0 with descentKitKnobs.arrowsDig off). */
    one: boolean;
    /** 19k2: with the arrows' way, no pickaxe of stone or better carried and none to make (the gate's one). */
    pickaxe: boolean;
    /** Pickaxes of stone or better carried, not worn (endKit.ts endGateCheck's). */
    good: number;
  };
  arrows: { way: boolean; carried: number; made: number; bow: boolean };
  food: { short: boolean; meals: number; wanted: number; raw: number };
}

const usesOf = (p: { name: string; left: number; uses?: number }): number => p.uses ?? Math.round(p.left * (USES[p.name.split("_")[0]] ?? STONE_USES));

/** Logs (and stems, and their wood) a planks recipe takes, not stripped (as pickaxePlan.ts woodOf). */
const LOG_ITEM = /^[a-z_]+_(log|stem|wood|hyphae)$/;

/** What the wood and the sticks carried (and `logs` more) make: the arrows' way first (the portal's kit makes it), then the pickaxes' uses. Pure. */
function made(view: EndKitView, logs: number): { arrowsWay: boolean; arrowsMade: number; bow: boolean; makeable: number; pickaxesMade: number } {
  const c = view.carried;
  let planks = 0;
  let wood = logs;
  for (const [name, n] of Object.entries(c)) {
    if (n <= 0) continue;
    if (name.endsWith("_planks")) planks += n;
    else if (LOG_ITEM.test(name) && !name.startsWith("stripped_") && name !== "mushroom_stem") wood += n;
  }
  let p = planks + 4 * wood;
  const table = (c.crafting_table ?? 0) > 0;
  const canCraft = table || p >= TABLE_PLANKS;
  if (!table && canCraft) p -= TABLE_PLANKS;
  const iron = Math.floor((c.iron_ingot ?? 0) / HEAD);
  const diamonds = Math.floor((c.diamond ?? 0) / HEAD);
  const stones = Math.floor(PICKAXE_STONES.reduce((n, s) => n + (c[s] ?? 0), 0) / HEAD);
  // A wooden one first when nothing else makes the first pickaxe (its 3 planks and 2 sticks).
  const wooden = canCraft && view.pickaxes.length === 0 && iron + diamonds + stones === 0 && p >= HEAD && (c.stick ?? 0) + 4 * Math.floor((p - HEAD) / 2) >= PICKAXE_STICKS;
  if (wooden) p -= HEAD;
  let sticks = (c.stick ?? 0) + 4 * Math.floor(Math.max(0, p) / 2) - (wooden ? PICKAXE_STICKS : 0);
  const bow = (c.bow ?? 0) + (c.crossbow ?? 0) > 0;
  let arrowsWay = bow && view.arrows >= END_GATE_ARROWS;
  let arrowsMade = view.arrows;
  if (!arrowsWay && canCraft && sticks >= 0) {
    const bowSticks = bow ? 0 : BOW_STICKS;
    const bowOk = bow || (c.string ?? 0) >= BOW_STRING;
    const crafts = Math.ceil((END_GATE_ARROWS - view.arrows) / ARROWS_A_CRAFT);
    const can = Math.max(0, Math.min(c.flint ?? 0, c.feather ?? 0, sticks - bowSticks));
    if (bowOk) arrowsMade = view.arrows + ARROWS_A_CRAFT * Math.min(can, crafts);
    if (bowOk && can >= crafts) {
      arrowsWay = true;
      sticks -= crafts + bowSticks;
    }
  }
  let makeable = 0;
  let pickaxesMade = 0;
  if (canCraft && sticks >= 0 && (view.pickaxes.length > 0 || wooden || iron + diamonds + stones > 0)) {
    let k = Math.floor(sticks / PICKAXE_STICKS);
    const d = Math.min(k, diamonds);
    k -= d;
    const i = Math.min(k, iron);
    k -= i;
    makeable = d * USES.diamond + i * USES.iron + k * STONE_USES + (wooden ? USES.wooden : 0);
    pickaxesMade = d + i + k;
  }
  return { arrowsWay, arrowsMade, bow, makeable, pickaxesMade };
}

/** 20g: the End's wood and food before the way down to the stronghold (pure): what is short, how much. */
export function descentKitCheck(view: EndKitView): DescentKitCheck {
  const c = view.carried;
  const carried = view.pickaxes.reduce((n, p) => n + usesOf(p), 0);
  const blocks = PILLAR_BLOCKS.reduce((n, name) => n + (c[name] ?? 0), 0);
  const good = view.pickaxes.filter((p) => tierRank(p.name) >= 1 && p.left >= WORN_TOOL).length;
  const dig = descentDigUses();
  const woodOf = (logs: number): { m: ReturnType<typeof made>; wanted: number; bricks: number; one: boolean; pickaxe: boolean; short: boolean } => {
    const m = made(view, logs);
    // 19k2: the arrows' way wants one pickaxe of stone or better beside it, carried or made (the gate's). 20g2 (Q3): and the
    // uses to dig in, carried or made, no bricks and no spare (one log: 8 sticks, 4 stone pickaxes of the dug stone).
    if (m.arrowsWay) {
      const pickaxe = endGateKnobs.onePickaxe && good === 0 && m.pickaxesMade === 0;
      const wanted = descentKitKnobs.arrowsDig ? dig : 0;
      return { m, wanted, bricks: 0, one: true, pickaxe, short: pickaxe || carried + m.makeable < wanted };
    }
    const bricks = m.arrowsWay ? 0 : Math.max(0, END_BLOCKS_NO_ARROWS - blocks);
    const wanted = dig + bricks + DESCENT_SPARE_USES;
    return { m, wanted, bricks, one: false, pickaxe: false, short: carried + m.makeable < wanted };
  };
  const now = woodOf(0);
  let logs = 0;
  if (now.short) {
    logs = MOST_LOGS;
    for (let l = 1; l < MOST_LOGS; l++) {
      if (!woodOf(l).short) {
        logs = l;
        break;
      }
    }
  }
  const meals = countMeals(c);
  const wantedMeals = (now.m.arrowsWay ? END_GATE_MEALS_ARROWS : END_GATE_MEALS) + DESCENT_WAY_MEALS;
  const raw = Object.entries(c).reduce((n, [name, k]) => n + (RAW_TO_COOKED[name] ? k : 0), 0);
  const food = { short: meals < wantedMeals, meals, wanted: wantedMeals, raw };
  return {
    short: now.short || food.short,
    wood: { short: now.short, carried, makeable: now.m.makeable, wanted: now.wanted, bricks: now.bricks, logs, one: now.one, pickaxe: now.pickaxe, good },
    arrows: { way: now.m.arrowsWay, carried: view.arrows, made: now.m.arrowsMade, bow: now.m.bow },
    food
  };
}

/** 20g: what is short, in words for the model and the trace. */
export function descentShortWords(check: DescentKitCheck): string {
  const parts: string[] = [];
  const w = check.wood;
  if (w.short) {
    const arrows = check.arrows.way
      ? ""
      : `; and no way of ${END_GATE_ARROWS} arrows (${check.arrows.carried} carried${check.arrows.bow ? "" : " and no bow"}${check.arrows.made > check.arrows.carried ? `, ${check.arrows.made} with what is carried` : ""})`;
    const logsSaid = w.logs >= MOST_LOGS ? `${MOST_LOGS} logs or more make` : `${w.logs} log${w.logs === 1 ? " makes" : "s make"}`;
    const uses = w.carried + w.makeable < w.wanted;
    if (w.one && w.pickaxe && !uses) parts.push(`wood: no pickaxe of stone or better carried and none to make of the sticks and wood carried, one wanted beside the way of ${END_GATE_ARROWS} arrows (the End's gate): ${logsSaid} the sticks for it`);
    else if (w.one)
      // 20g2 (Q3): the arrows' way's dig-in.
      parts.push(
        `wood: ${w.pickaxe ? "no pickaxe of stone or better carried (one wanted beside the way of " + END_GATE_ARROWS + " arrows, the End's gate), and " : ""}the pickaxes carried have ${w.carried} uses and the sticks and wood carried make ${w.makeable} more, ${w.wanted} wanted to dig in (with the way of ${END_GATE_ARROWS} arrows no bricks and no spare): ${logsSaid} the sticks for the pickaxes`
      );
    else parts.push(
      `wood: the pickaxes carried have ${w.carried} uses and the sticks and wood carried make ${w.makeable} more, ${w.wanted} wanted (about ${descentDigUses()} to dig in${w.bricks > 0 ? `, ${w.bricks} stone bricks for the ${END_BLOCKS_NO_ARROWS} blocks` : ""}, a spare ${DESCENT_SPARE_USES})${arrows}: ${logsSaid} the sticks for the pickaxes`
    );
  }
  const f = check.food;
  if (f.short) {
    const gate = f.wanted - DESCENT_WAY_MEALS;
    parts.push(`food: ${roundMeals(f.meals)} of ${f.wanted} meals (${gate} for the End's gate${check.arrows.way ? ` with ${END_GATE_ARROWS} arrows` : ""}, ${DESCENT_WAY_MEALS} for the way there)${f.raw > 0 ? `, ${f.raw} raw carried` : ""}`);
  }
  return parts.join("; ");
}

/** 20g: the hold's words: what is short, why, what was tried, how to get it. */
export function descentHoldWords(check: DescentKitCheck, tried: readonly string[]): string {
  const get: string[] = [];
  if (check.wood.short) get.push(`${check.wood.logs >= MOST_LOGS ? "logs" : `${check.wood.logs} or more logs`} of trees (any kind; a forest or trees passed on the way: mc.findBlocks("oak_log") and the other logs, then mc.collect)`);
  if (check.food.short) get.push(`${check.food.wanted} meals or more: mc.gatherFood({ meals: ${check.food.wanted} }) at the surface, by day`);
  return `${DESCENT_HOLD} (a dragon run: the wood and the food for the stronghold and the End's gate are got up top first, the owner's rule): short of ${descentShortWords(check)}${tried.length > 0 ? `. Tried here: ${tried.join("; ")}` : ""}. Get here at the surface: ${get.join("; and ")}; then mc.findStronghold() again goes down`;
}

const fmt = (p: { x: number; y: number; z: number }): string => `(${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)})`;
const woodCarried = (bot: Bot): number => logsWorth(countInventory(bot.inventory.slots));

/**
 * 20g's seam for the wood up top, joined to round 20f's wider look for trees at the merge: the logs of trees in sight within
 * DESCENT_WOOD_SIGHT (legLogs.ts trunkNear: within LOG_SIGHT at the feet's level to 2 over them first, then 20f's far look),
 * walked to and taken from the bottom up (fetchLegLogs: walk only, the chores' safety rule), tree after tree up to WOOD_TREES, until `want` logs'
 * worth more are carried or none is left in sight. The logs' worth taken, and the words.
 */
export async function woodUpTop(ctx: ActionContext, want: number, step: (line: string) => void): Promise<{ took: number; words: string }> {
  const { bot } = ctx;
  const start = woodCarried(bot);
  let words = "";
  for (let i = 0; i < WOOD_TREES && woodCarried(bot) - start < want; i++) {
    // The coordinator's join at the merge (20f, legLogs.ts trunkNear): the nearest trunk within LOG_SIGHT first, then 20f's
    // wider look within DESCENT_WOOD_SIGHT (legLogsKnobs.far: the lowest log from LOG_FAR_BELOW under the feet to LOG_FAR_ABOVE
    // over them, the walk LOGS_FAR_WALK_MS), taken as fetchLogsNear takes it.
    // 20f5 (legLogsKnobs.endPlayers): no trunk within PLAYER_KEEP_OFF of a foreign player (a player's logs): the next one.
    const kept = playersKept(bot, legLogsKnobs.endPlayers);
    const trunk = trunkNear(bot, Date.now(), DESCENT_WOOD_SIGHT, kept.keep);
    if (!trunk) {
      const left = kept.keep ? trunkNear(bot, Date.now(), DESCENT_WOOD_SIGHT) : null;
      words = left
        ? `no tree in sight within ${DESCENT_WOOD_SIGHT} of ${fmt(bot.entity.position)} but within ${PLAYER_KEEP_OFF} of another player (${left.name} at ${fmt(left.at)}: a player's logs, left)`
        : `no tree in sight within ${DESCENT_WOOD_SIGHT} of ${fmt(bot.entity.position)}`;
      step(`before the way down: ${words}`);
      break;
    }
    const before = woodCarried(bot);
    const said = await fetchLegLogs(ctx, { at: trunk.at, want: Math.max(1, want - (before - start)), name: trunk.name, ...(trunk.far ? { far: true } : {}) }, "the way down to the stronghold (sticks for its pickaxes)");
    step(`before the way down: ${said}`);
    words = said;
  }
  const took = woodCarried(bot) - start;
  return { took, words: took > 0 ? `${took} logs' worth of wood taken${words && !/^took/.test(words) ? ` (${words})` : ""}` : words || "no logs taken" };
}

export type DescentKitOutcome = { what: "down" } | { what: "again" } | { what: "time" } | { what: "hold"; words: string };

/** 20g: a restock begun: when, and the meals and the pickaxes' uses (carried and to make) then. */
export interface DescentRestockMark {
  t: number;
  meals: number;
  uses: number;
}

const usesNow = (check: DescentKitCheck): number => check.wood.carried + check.wood.makeable + check.wood.good;

/** 20g: the mark of a restock as it begins. */
export function descentRestockMark(check: DescentKitCheck, now: number): DescentRestockMark {
  return { t: now, meals: check.food.meals, uses: usesNow(check) };
}

/**
 * 20g: a restock left marked (begun, never ended: a reflex, a death or the program's end cut it) within DESCENT_CUT_MS,
 * and no more meals and no more pickaxes' uses carried or to make than when it began: the call holds at once, not the
 * same restock again (the 14i neighbour: the sea's dive cut 9 times in 4 minutes).
 */
export function descentCutHolds(mark: DescentRestockMark | undefined, check: DescentKitCheck, now: number): boolean {
  if (!descentKitKnobs.cutHold || mark === undefined || now - mark.t > DESCENT_CUT_MS) return false;
  return check.food.meals <= mark.meals && usesNow(check) <= mark.uses;
}

const restockMarks = new WeakMap<object, DescentRestockMark>();

/** 20g: the restock's mark dropped (the server tests' reps). */
export function forgetDescentRestock(bot: object): void {
  restockMarks.delete(bot);
}

/**
 * 20g: before the way down: the check (descentKitCheck on what is carried), and when short the restock up top (the trees in
 * sight, mc.gatherFood, the trees again). "down": nothing short, go on down from here; "again": something was got: the
 * search looks again from where the bot is now; "time": the search's time is up (the next call goes on); "hold": still
 * short, the search stops with the words.
 */
export async function descentRestock(ctx: ActionContext, deadline: number, step: (line: string) => void): Promise<DescentKitOutcome> {
  const { bot } = ctx;
  if (!descentKitKnobs.on || !isEndRun(bot) || normalizeDimension(bot.game?.dimension) !== "overworld") return { what: "down" };
  const check = descentKitCheck(endKitViewOf(bot));
  const mark = restockMarks.get(bot);
  restockMarks.delete(bot);
  if (!check.short) return { what: "down" };
  if (descentCutHolds(mark, check, Date.now())) {
    const words = descentHoldWords(check, [`the restock up top here, begun ${Math.round((Date.now() - mark!.t) / 1000)} s ago, was cut before its end (a reflex or a stop), and nothing more is carried since; not begun again from here`]);
    step(words.slice(0, 400));
    return { what: "hold", words };
  }
  // Marked while it runs: a throw (an interrupt, the abort) leaves the mark for the next call.
  restockMarks.set(bot, descentRestockMark(check, Date.now()));
  const out = await restockUpTop(ctx, deadline, step, check);
  restockMarks.delete(bot);
  return out;
}

async function restockUpTop(ctx: ActionContext, deadline: number, step: (line: string) => void, first: DescentKitCheck): Promise<DescentKitOutcome> {
  const { bot } = ctx;
  const view = (): DescentKitCheck => descentKitCheck(endKitViewOf(bot));
  let check = first;
  step(`before the way down to the stronghold (a dragon run), short of ${descentShortWords(check)}: restocked up top first`);
  const tried: string[] = [];
  let acted = false;
  // Below ground (a tunnel's leg to the column): up first, as mc.gatherFood climbs.
  if (undergroundAt(bot)) {
    const stop = await climbToSurface(ctx, deadline);
    acted = true;
    if (stop || undergroundAt(bot)) tried.push(`the climb to the surface: ${stop ?? "still below ground"}`);
  }
  const takeWood = async (): Promise<void> => {
    if (!check.wood.short || undergroundAt(bot)) return;
    const want = Math.max(check.wood.logs, LEG_LOGS - woodCarried(bot));
    const r = await woodUpTop(ctx, want, step);
    if (r.took > 0) acted = true;
    tried.push(r.words);
    check = view();
  };
  await takeWood();
  if (check.food.short) {
    const seconds = Math.floor(Math.min(GATHER_SECONDS, (deadline - Date.now() - GATHER_END_MS) / 1000));
    if (seconds < GATHER_MIN_S) return { what: "time" };
    let r: GatherFoodResult | undefined;
    try {
      r = await gatherFood(ctx, { meals: check.food.wanted, maxSeconds: seconds });
    } catch (error) {
      if (ctx.signal.aborted || (error instanceof ActionError && error.code === "aborted")) throw error;
      tried.push(`mc.gatherFood: ${error instanceof Error ? error.message.slice(0, 160) : String(error)}`);
    }
    acted = true;
    check = view();
    if (r) {
      const killed = Object.entries(r.killed).map(([name, n]) => `${n} ${name}`).join(", ") || "nothing";
      const said = `mc.gatherFood to ${r.target} meals: ${killed} killed, ${r.cooked} cooked in ${Math.round(r.seconds)} s (${r.stoppedBecause}); ${roundMeals(check.food.meals)} meals now`;
      step(`before the way down: ${said}`);
      tried.push(said);
    }
    await takeWood();
  }
  if (!check.short) {
    step(`before the way down: the End's wood and food carried now (${roundMeals(check.food.meals)} meals, ${check.wood.one ? `${check.wood.good > 0 ? "a pickaxe" : "a pickaxe to make"} beside the ${END_GATE_ARROWS} arrows' way${check.wood.wanted > 0 ? `, pickaxes' uses ${check.wood.carried} and ${check.wood.makeable} to make, ${check.wood.wanted} wanted to dig in` : ""}` : `pickaxes' uses ${check.wood.carried} and ${check.wood.makeable} to make, ${check.wood.wanted} wanted`}): on to the stronghold`);
    return acted ? { what: "again" } : { what: "down" };
  }
  if (Date.now() > deadline - 1500) return { what: "time" };
  const words = descentHoldWords(check, tried);
  step(words.slice(0, 400));
  return { what: "hold", words };
}
