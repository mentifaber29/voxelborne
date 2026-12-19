// 9w, the owner's word (2026-11-24, watching z9v-s6): when the bot looks for ore (iron and the like) it uses
// mc.stripMine only: not a room dug round itself with mc.collect("stone", N), not its own mc.mine / mc.blockAt tunnel
// loops, not caves. z9v-s6 (the line 80b92ec) at y 16 and y 0, its plan step "Prepare survival kit and mine iron, coal,
// and materials for a safe Nether trip": from 18.5 to 21.5 min six programs of its own mc.mine loops (2, 9, 7, 10, 13
// and 1 plain rock blocks dug; one vein of iron at the tunnel's wall), from 21.7 to 29.9 min six mc.collect calls of
// stone and deepslate (12, 30, 50, 20, 50, 30), each followed by mc.findBlocks("*_iron_ore"): no iron in 8 minutes,
// 195 to 351 cobblestone and cobbled deepslate carried the whole time. Its first mc.stripMine at 30.1 min had iron (a vein of 4) at 31.4.
//
// Both at one narrow condition (all of it): the program digs plain rock of the overworld (PLAIN_ROCK), the bot already
// carries the most stone any pack asks for (STONE_ENOUGH: the rock is not wanted for its blocks), and the plan's
// current step names what lies underground (9j's words). Then:
//  - mc.collect of plain rock is refused before it digs (collectRefusal): the error names mc.stripMine;
//  - mc.mine of plain rock is let be, but at the MINE_NOTE_AT-th such dig of one program a line in its result's events
//    names mc.stripMine (mineNote), once a program. mc.mine of an ore, of a block in the way, a doorway's few, a way
//    out of a pit dig as before: a refusal there could hold the bot where the body's own calls have stopped.
// Early in the game (a few cobblestone for stone tools and a furnace, z9v-s6 at 1 to 2.5 min in the same step) the
// stone is not carried; a step about building or blocks does not name ore; a run with no brain has no step: none of
// them is touched.
import type { Bot } from "mineflayer";
import { countInventory } from "../core/worldState";
import { ActionError } from "./errors";
import { requireBlockIds } from "./knowledge";

/**
 * The overworld's plain rock in the ground: what mc.collect digs round the bot. Not cobblestone or cobbled deepslate
 * (few in the ground: a dungeon's walls), not the Nether's or the End's (netherrack, blackstone, basalt, end stone: the
 * blocks its kits and cages are made of there; no evidence), not dirt, gravel or sand.
 */
export const PLAIN_ROCK: ReadonlySet<string> = new Set(["stone", "deepslate", "granite", "diorite", "andesite", "tuff", "calcite"]);

/** The stone a stone tool, a furnace and the kits' blocks are made of: what plain rock is dug for. */
export const TOOL_STONE: readonly string[] = ["cobblestone", "cobbled_deepslate", "blackstone"];

/**
 * The most stone a pack asks for: the blaze cage's 128 cobblestone or netherrack (the pack "nether"; an open platform takes
 * about 50); the End asks for 32 plain blocks, the cast keeps 64, tools and a furnace 11, the junk reflex keeps 128 (192 since
 * room1b, junk.ts keepBlocksNow; this stays 128). With
 * this many carried the rock dug is not for its blocks. z9v-s6 carried 157 to 351 at every collect and loop of its search,
 * 1 to 17 at its early ones.
 */
export const STONE_ENOUGH = 128;

/** mc.mine of plain rock in one program, the note's count (z9v-s6's loops: 9, 7, 10, 13; a doorway is 2). */
export const MINE_NOTE_AT = 6;

/**
 * 9j's words for what lies underground (src/brain/loop.ts, the give-up hold, reads a step with them too): letters only
 * round the word, so "raw_iron" and "iron_ore" count.
 */
export const UNDERGROUND_WORDS = /(?<![a-z])(iron|ores?|diamonds?|gold|coal|lava|obsidian|mining)(?![a-z])/i;

/** Whether a plan step is about what lies underground (pure). */
export function oreStep(step: string | null | undefined): boolean {
  return typeof step === "string" && UNDERGROUND_WORDS.test(step);
}

/** The tool stone carried, all kinds together (pure). */
export function stoneCarried(inventory: Readonly<Record<string, number>>): number {
  return TOOL_STONE.reduce((n, name) => n + (inventory[name] ?? 0), 0);
}

/** What the guard reads: the plan's current step (null: no brain, no plan) and the inventory by item. */
export interface OreSearchView {
  step: string | null;
  inventory: Readonly<Record<string, number>>;
  /** rt5: what a model said of the step (StepMarks.underground); absent: the step's words decide. */
  underground?: boolean;
}

/** The condition both share (pure): an ore step with STONE_ENOUGH carried. rt5: the step by a model's word where there is one. */
export function searchingWithStone(view: OreSearchView): boolean {
  return (view.underground ?? oreStep(view.step)) && stoneCarried(view.inventory) >= STONE_ENOUGH;
}

const STRIP_WORDS = 'mc.stripMine({ want: { iron: 20 } }) (or gold, coal, diamond; lava: true): a tunnel with shafts left and right at the level, the ore in sight taken with its vein; call it again to go on';

/**
 * Why mc.collect(asked, count) is refused, or null (pure). `names`: the blocks the name asked resolves to; only a name
 * that resolves to plain rock alone is refused ("*_ore", "stone" with others, netherrack: let be).
 */
export function collectRefusal(asked: string, count: number, names: readonly string[], view: OreSearchView): string | null {
  if (names.length === 0 || !names.every((n) => PLAIN_ROCK.has(n))) return null;
  if (!searchingWithStone(view)) return null;
  return `mc.collect("${asked}", ${count}) refused: digging plain rock round you finds no ore (it hollows out a room and shows only its walls), and with ${stoneCarried(view.inventory)} cobblestone and the like carried the rock is not wanted for itself (the step: "${view.step}"). Ore is found with ${STRIP_WORDS}. A block in your way: mc.mine it.`;
}

/** The note after `dug` plain rock blocks by mc.mine in one program, or null (pure): from MINE_NOTE_AT on (the caller says it once). */
export function mineNote(dug: number, view: OreSearchView): string | null {
  if (dug < MINE_NOTE_AT || !searchingWithStone(view)) return null;
  return `${dug} plain rock blocks dug with mc.mine in this program while the step looks for ore ("${view.step}"): a tunnel of your own mc.mine and mc.blockAt sees only its walls (the rock beyond reads "unseen"). Look for ore with ${STRIP_WORDS}; mc.mine is for an ore in sight or a block in the way.`;
}

/** What the guard reads of the bot now. */
export function oreSearchView(bot: Bot): OreSearchView {
  const marks = stepMarksOf(bot);
  return { step: taskStepOf(bot), inventory: countInventory(bot.inventory.slots), ...(marks ? { underground: marks.underground } : {}) };
}

/**
 * mc.collect's check before it digs: throws invalid_argument (collectRefusal's words) for an ore search of plain rock.
 * A name that resolves to no block is collect's own error to say.
 */
export function refuseRockCollect(bot: Bot, asked: unknown, count: unknown): void {
  let names: string[];
  try {
    names = [...new Set(requireBlockIds(bot.registry, asked).map((id) => bot.registry.blocks[id]?.name ?? ""))];
  } catch {
    return;
  }
  const clean = String(asked).replace(/^minecraft:/, "");
  const view = oreSearchView(bot);
  const why = collectRefusal(clean, typeof count === "number" ? count : 1, names, view);
  if (why) throw new ActionError("invalid_argument", why, { oreSearch: true, use: "mc.stripMine", step: view.step, stoneCarried: stoneCarried(view.inventory) });
}

/** One program's count of plain rock dug by mc.mine (api.ts keeps one a program): the note's line when it is due, else null. */
export function rockDigCounter(bot: Bot): (minedName: string | undefined) => string | null {
  let dug = 0;
  let noted = false;
  return (minedName) => {
    if (noted || !minedName || !PLAIN_ROCK.has(minedName)) return null;
    dug += 1;
    const note = mineNote(dug, oreSearchView(bot));
    if (note) noted = true;
    return note;
  };
}

// --- the plan's step, from the brain ---

/**
 * rt5 (docs/phases/rt5.md), the owner's word of 2026-12-13 (no fixed word list decides any more): what a model said
 * of the plan's current step (src/brain/stepRouter.ts, one short call when the step starts): whether its work is
 * after what lies in the ground, and whether it is after magma cubes. Until then the body read both off the step's
 * title with English words (UNDERGROUND_WORDS here, CUBES_WANTED in smallCubes.ts), so a plan in German had neither.
 * Null where no model said it (no brain, no router, a failed call, the step just begun): the words decide then.
 */
export interface StepMarks {
  underground: boolean;
  cubes: boolean;
}

const marksOf = new WeakMap<Bot, () => StepMarks | null>();

/** The brain tells the body how to read the model's marks of the plan's current step (null takes it back). */
export function setStepMarks(bot: Bot, read: (() => StepMarks | null) | null): void {
  if (read) marksOf.set(bot, read);
  else marksOf.delete(bot);
}

/** The model's marks of the plan's current step, or null (none said, or the reader failed). */
export function stepMarksOf(bot: Bot): StepMarks | null {
  try {
    return marksOf.get(bot)?.() ?? null;
  } catch {
    return null;
  }
}

const steps = new WeakMap<Bot, () => string | null>();

/** The brain tells the body how to read the plan's current step (null takes it back). */
export function setTaskStep(bot: Bot, read: (() => string | null) | null): void {
  if (read) steps.set(bot, read);
  else steps.delete(bot);
}

/** The plan's current step, or null (no brain, no plan, or the reader failed). */
export function taskStepOf(bot: Bot): string | null {
  try {
    return steps.get(bot)?.() ?? null;
  } catch {
    return null;
  }
}
