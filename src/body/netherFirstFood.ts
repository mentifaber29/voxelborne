// Round 19j2: the Nether's food gate on the first way in of the End run, 40 meals (docs/phases/19j2.md). z19b-s2 and
// z19d-s5 (snapshot of e8efd24d) were cut at the 8 h stage with the rods and the pearls short: the portal's gate is 16 meals
// (netherKit.ts KIT_FOOD, the owner's word of 6o) and the model gathered to it, while the work in the Nether wanted more
// (z19b-s2's cage 680 blocks from its portal; 19j named that number in the words, a hint). Of the z19 and z20 runs that went
// into the Nether, 8 of 11 went in the first time with under 40 meals (z19a-s1 17.4, z19b-s2 29, z19d-s5 34, z19g-s8 20, z20a-s1
// 24, z20b-s2 35, z20c-s3 22, z20f-s7 16); the five wins before them with 50 to 62 (z20c-s3 won with 22).
// The owner (2026-12-04): "also raise the food gate for the nether to a fixed 40, that is for the first entry in
// the end run". So the gate's food is NETHER_FIRST_FOOD, 40, while the run is the End run (bowLock.ts isEndRun: the
// goal names the dragon) and this bot has not been in the Nether yet; every later way in keeps today's rules (the gate's 16,
// 19e's and 19j's FOOD OUT and their words). Read by the gate's three places (portal.ts mc.enterPortal, reflexes.ts the step
// out of a portal, deathWatch.ts the PORTAL line through the observation's netherFoodGate), mc.gatherFood's next words, the
// COOKING line's count (cook.ts) and the observation's FOOD AHEAD line (render.ts).
// "Been in the Nether" is the body's own memory of this bot (its life in this process): set as the client's dimension turns to
// the Nether (the login's or a respawn packet's "game" event: a portal, a respawn there, a teleport), whatever took it there.
// The knob `firstNetherFoodKnobs.gate` (NETHER_FIRST_FOOD=off: the line, 16 on every way in).
// 19j3 (docs/phases/19j3.md), the owner's word of 2026-12-04 on 19j2's first question: the first way in is kept on
// disk, per world and bot, in the agent's memory directory as the journal and the queue are
// (BRAIN_MEMORY_DIR/<host>-<port>/nether.<bot>.json, brain/memory/netherRecord.ts), so a restart of `npm run agent` (a new
// process, a new bot object) still knows the bot was in: the gate 16, not 40. The brain hands the body the record at every
// task's start (loop.ts, beside the End run's mode: BrainBody.keepNetherRecord); the book reads it then and writes it as the
// dimension first turns to the Nether. An eval run's memory directory is fresh (brainAgent.ts runMemoryRoot): no record, 40 as
// before. His second answer keeps 19j2's rule: a death in the overworld before the first way in keeps the 40; after a death
// in the Nether the way back is a later one (16). The knob `firstNetherFoodKnobs.disk` (NETHER_FIRST_FOOD_DISK=off: the line,
// the book of this process only).
// 19j4 (docs/phases/19j4.md), the owner's word of 2026-12-04 on 19j3's open point 3 (question 72): the record is the
// memory directory's (<host>-<port>), so a fresh world set on the same server read 16 from the old world's record. Now a record
// counts only while the world agrees, by the world's own record of the same fact: the advancement "We Need to Go Deeper"
// (ENTER_THE_NETHER), which the server keeps per player and world, grants as the player first comes into the Nether (whatever
// took him there) and sends at every join (the list with `reset`, before mineflayer's "spawn"; a player sees it on his
// advancements screen). A world whose list has not got it (a fresh world: the bot's player new there) is another world: the
// record counts as none, the 40. Not the hashed seed or the world spawn: every pool server makes its world from the seed
// mcagent-eval (compose.yaml), so a fresh world there has the old one's (server 5, 2026-12-04: the same hashed seed at every
// join). Not the world's age: a fresh world reaches the record's age about when its own first way in comes. The memory stays
// too: an eval run's fresh directory gives the 40 even to EvalBot, whose advancement stays in the server's world from run to
// run. The list is watched from the bot's creation (eval/runner.ts connectBot, testing/arena.ts: watchNetherWorld); before a
// list came (a bot watched only later, a server that sends none) the record alone, as 19j3. The knob
// `firstNetherFoodKnobs.world` (NETHER_FIRST_FOOD_WORLD=off: the line, 19j3's record whatever the world).
// 21h (docs/phases/21h.md): the memory directory is the world's now (BRAIN_MEMORY_DIR/world-<hashed seed>/,
// src/brain/memory/worlds.ts) and a new world's seed is random: a new world on the same server has no record at all. This
// check stays as the net.
import type { Bot } from "mineflayer";
import { normalizeDimension } from "../core/worldState";
import { isEndRun } from "./bowLock";
import { KIT_FOOD } from "./netherKit";

/** 19j2: the gate's meals on the first way into the Nether in the End run (the owner's word of 2026-12-04). */
export const NETHER_FIRST_FOOD = 40;

/**
 * 19j2: `gate`, the first way in of the End run wants NETHER_FIRST_FOOD (the default; off: the line's KIT_FOOD on every way in).
 * 19j3: `disk`, the first way in kept on disk per world and bot (the default; off: the line, this process's book only).
 * 19j4: `world`, the record on disk counted only while the world's advancements agree (the default; off: the line, the record
 * whatever the world).
 */
export const firstNetherFoodKnobs: { gate: boolean; disk: boolean; world: boolean } = {
  gate: process.env.NETHER_FIRST_FOOD !== "off",
  disk: process.env.NETHER_FIRST_FOOD_DISK !== "off",
  world: process.env.NETHER_FIRST_FOOD_WORLD !== "off"
};

/** 19j4: the advancement the server grants a player as he first comes into the Nether of a world ("We Need to Go Deeper"). */
export const ENTER_THE_NETHER = "minecraft:story/enter_the_nether";

/** 19j4: what the world's advancements say of this bot: been in the Nether, never in, or no list come yet. */
export type NetherWorldWord = "in" | "out" | "unknown";

/** 19j4: the parts of an advancements packet read here (minecraft-protocol's names). */
export interface AdvancementsPacket {
  reset?: boolean;
  identifiers?: string[];
  progressMapping?: Array<{ key: string; value?: Array<{ criterionIdentifier?: string; criterionProgress?: unknown }> }>;
}

/**
 * 19j4: the world's word after an advancements packet. The list sent at a join (`reset`) says it whole: in when it holds the
 * advancement got, else out (a done advancement is always in the list: it is visible). Later packets change it when they name
 * it: its progress (got or not), or its removal (a revoke). Pure.
 */
export function netherWorldWordAfter(prev: NetherWorldWord, packet: AdvancementsPacket): NetherWorldWord {
  const progress = (packet.progressMapping ?? []).find((p) => p.key === ENTER_THE_NETHER);
  const got = !!progress && (progress.value ?? []).some((c) => c.criterionProgress !== undefined && c.criterionProgress !== null);
  if (packet.reset || progress) return got ? "in" : "out";
  if ((packet.identifiers ?? []).includes(ENTER_THE_NETHER)) return "out";
  return prev;
}

const worldWords = new WeakMap<object, { word: NetherWorldWord }>();

/**
 * 19j4: watches this bot's advancements from now on (once per bot). Call it as the bot is made, before its join: the list of
 * the join comes before mineflayer's "spawn" (server 5, 2026-12-04), so a watch begun later sees only what changes after it.
 */
export function watchNetherWorld(bot: Bot): void {
  if (worldWords.has(bot)) return;
  const w: { word: NetherWorldWord } = { word: "unknown" };
  worldWords.set(bot, w);
  const client = (bot as unknown as { _client?: { on?: (event: string, f: (packet: AdvancementsPacket) => void) => void } })._client;
  client?.on?.("advancements", (packet) => {
    try {
      w.word = netherWorldWordAfter(w.word, packet);
    } catch {
      // a packet not read is no reason to stop
    }
  });
}

/** 19j4: the world's word of this bot now ("unknown" for a bot not watched or before its list came). */
export function netherWorldWordOf(bot: Bot): NetherWorldWord {
  return worldWords.get(bot)?.word ?? "unknown";
}

/** 19j4: whether the world lets the record on disk count: the knob off, the world's list not come, or the list says in. */
function worldAgrees(bot: Bot): boolean {
  return !firstNetherFoodKnobs.world || netherWorldWordOf(bot) !== "out";
}

/** 19j3: the record on disk of this bot's first way into the Nether in this world (the brain's: brain/memory/netherRecord.ts). */
export interface NetherRecord {
  /** Its file, for the trace and the tests. */
  readonly file: string;
  /** Whether it says the bot has been in the Nether in this world. */
  entered(): boolean;
  /** Writes that it has; never throws (a failed write is tried again at the next turn to the Nether). */
  enter(): void;
}

/** The gate's meals: NETHER_FIRST_FOOD on the End run's first way in with the knob on, else KIT_FOOD. Pure. */
export function netherFoodGate(s: { on: boolean; endRun: boolean; entered: boolean }): number {
  return s.on && s.endRun && !s.entered ? NETHER_FIRST_FOOD : KIT_FOOD;
}

interface Book {
  /** This bot was in the Nether in this process (the client's dimension turned to it). */
  entered: boolean;
  /** 19j3: the record on disk the brain handed over (keepNetherBook), or null. */
  record: NetherRecord | null;
  /** 19j4: the record on disk said the bot was in (19j3 set `entered`); it counts while the world agrees (netherEnteredOf). */
  recordSays: boolean;
}

const books = new WeakMap<object, Book>();

/** In the Nether: the book says so, and (19j3) the record on disk too, once. */
function enter(book: Book): void {
  book.entered = true;
  if (book.record && firstNetherFoodKnobs.disk && !book.record.entered()) book.record.enter();
}

/** This bot's book: watched from the first read on (the dimension now, then every "game" event). */
function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) {
    const b: Book = { entered: false, record: null, recordSays: false };
    books.set(bot, (book = b));
    // 19j4: a bot not watched from its creation is watched from here (what changes after; no join list).
    watchNetherWorld(bot);
    const look = (): void => {
      if (normalizeDimension(bot.game?.dimension) === "the_nether") enter(b);
    };
    look();
    if (typeof bot.on === "function") bot.on("game", look);
  }
  return book;
}

/**
 * 19j2: whether this bot has been in the Nether (in this process; 19j3: or by the record on disk of its world; 19j4: the record
 * while the world's advancements agree, read now).
 */
export function netherEnteredOf(bot: Bot): boolean {
  const book = bookOf(bot);
  if (!book.entered && normalizeDimension(bot.game?.dimension) === "the_nether") enter(book);
  return book.entered || (book.recordSays && worldAgrees(bot));
}

/**
 * 19j3: the record on disk of this bot's first way in, from the brain at a task's start (loop.ts; null: none, a store in
 * memory). With the knob on, a record that says the bot was in makes the book say so (the gate 16 after a restart), and a book
 * that says so already (this process was in) writes it. Knob off: nothing kept (the line).
 * 19j4: the record's word counts while the world's advancements agree (netherEnteredOf): in another world it is none.
 */
export function keepNetherBook(bot: Bot, record: NetherRecord | null): void {
  const book = bookOf(bot);
  book.record = record;
  if (!record || !firstNetherFoodKnobs.disk) return;
  if (record.entered()) book.recordSays = true;
  else if (book.entered) record.enter();
}

/** 19j2: the meals the Nether's gate wants of this bot now (40 on the End run's first way in, else 16). */
export function netherFoodGateOf(bot: Bot): number {
  return netherFoodGate({ on: firstNetherFoodKnobs.gate, endRun: isEndRun(bot), entered: netherEnteredOf(bot) });
}

/** 19j2: the first way in's gate in words, for mc.gatherFood's next words (gatherFood.ts nextWords) and the FOOD AHEAD line (render.ts). Pure. */
export function firstWayWords(gate: number = NETHER_FIRST_FOOD): string {
  return `the first way into the Nether in this run takes ${gate} meals (the body's gate: mc.enterPortal refuses under it; ${KIT_FOOD} on the later ways in)`;
}

/** For the tests: been in the Nether or not (not: the record's word too). */
export function setNetherEntered(bot: Bot, entered: boolean): void {
  const book = bookOf(bot);
  book.entered = entered;
  if (!entered) book.recordSays = false;
}
