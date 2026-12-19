// Round 14h: the Nether's own food taken by the body in time, while the hunt or the search goes on. The owner, 2026-11-29
// (translated): "both. first hoglins or e.g. stews, I had built both in before. and otherwise out in time." Both were there
// as calls of the model's only: 6o's lone hoglin (gatherFood.ts netherFood, reached by mc.gatherFood() in the Nether) and
// 8x's stews (food.ts STEWS, the cage's words of a brown and a red mushroom and a bowl, blazeCage.ts cageFoodNext). In
// z13u-s3 (died 200.3 min, "slain by Zombie") the meals ran from 27.2 at 109.6 min to 0 at 165.5 in the pearl hunt and the
// fortress and spawner searches and the model never called mc.gatherFood there (the trace: 0 gather_food records in the
// Nether); at 0 it looked for mushrooms and a crimson forest for 8 minutes, picked one red mushroom, never a brown one.
//
// So, when the meals carried are under NETHER_FOOD_BELOW (16: the gate's KIT_FOOD, 6o's own target in the Nether), the body
// takes the Nether food at hand by itself, between programs and cutting into a program's walk or wait or the Nether's long
// calls (mc.pearlHunt, mc.findFortress, mc.findSpawner: the model runs the call again, as after any reflex; their memory
// goes on), the bot free (on the ground, digging, building and using the hand for nothing, in no fight):
// - a lone grown hoglin in sight within 6o's HOGLIN_SIGHT, chosen by 6o's rules (hoglinChoice: armour on, health 16 or
//   more, no other hoglin, zoglin or brute within 16, no drop of 4 or lava within 5 of it, the bot or the way between),
//   nothing else hostile about (gatherDanger, the hoglin left out), a way to cook carried (netherCookMissing): 6o's call
//   itself, mc.gatherFood({ meals: 16 }) for at most NETHER_FOOD_SECONDS: the fight is the body's (mc.attack: the shield
//   until its blow, then the sword), the meat picked up, the porkchops cooked at a station set beside the bot;
// - else raw meat carried (a reflex's kill picked up, killLoot.ts) cooked by the same call (6o's batch with no hoglin left):
//   between programs the body cooks in the overworld only (cook.ts), in the Nether only in a program's wait;
// - else a brown and a red mushroom (carried, or in sight within MUSHROOM_REACH and 3 up or down, a cheap way: no digging or
//   building to speak of, loot.ts cheapWay) and a bowl (carried, or made of 3 planks of a crimson or warped stem, or of
//   overworld planks beyond the wood reserve's 32: the owner's reserve stays): picked, the bowl made, the stew made (it
//   does not stack: crafting.ts keeps STEW_FREE_SLOTS).
// No search walks for it (the owner's: food is searched at the surface); no group (the reflexes flee first); no breeding.
// Over 16 nothing changes: the hunt and the searches are not cut for food (the cost the owner set: none while the meals
// last). Under the mark of the way back the searches stop and the bot goes out (netherOut.ts); the watch still takes what
// it meets on that way. The knob netherFoodKnobs.watch ("on"; "off": the line, NETHER_FOOD_WATCH=off) is for the drills.
//
// The coordinator's review (the trial merge with 14f, spawnerTour14f 9 of 13, its kit 14.6 meals and 2 raw porkchops): the
// cook cut mc.findSpawner every 30 s for minutes, "15.6 meals, under 16: 1 raw meat carried, cooked", and the tour never got
// on. A cut's reaction has 20 s when the next program comes at once (body.ts SETTLE_LIMIT_MS: "it held up the next program");
// the pack before leaving then digs the furnace, the raw comes back out, and cook.ts keeps quiet 15 s (AGAIN_MS); the next cut
// came 30 s after the last, in that quiet, and cook.ts starts a load only with 8 s of its 10 s slice left (WAIT_START_MS):
// the porkchop would have been done a moment after each stop, the same raw meat every time. So (netherFoodKnobs.retry,
// "guarded"; "line": NETHER_FOOD_RETRY=line) the raw meat's cook only while cook.ts can start a load now (cookQuietMs 0), and
// a reaction that brought no meal and put no raw in a station not again of its kind for FRUITLESS_MS (the cook while no more
// raw is carried than then, the hunt the same hoglin, which 6o's skip keeps too).
//
// With 14e's bastion zones on the line: no hoglin (gatherFood.ts hoglinsAbout, 6o's hunt too) and no mushroom in a zone
// (bastionKnobs.food, 14e's "no prey in it"): the watch calls the hunt by itself, near a bastion's stables too.
//
// Round 26e2 (docs/phases/26e2.md, netherOut.ts outCookKnobs): the FOOD OUT reading counts the meals of the body's cook, and this
// file reads them (cookMealsOf, given to netherOut.ts by cookReader): the load under way in this world (cook.ts cookLoad, as far
// as its fuel cooks it), and the raw meat carried that this watch's cook takes: the watch on, the cook not held as fruitless (the
// review's rule, judgeNetherFood's), a station carried or made of what is carried (gatherFood.ts netherCookMissing's plan with no
// world look: a station standing near that is not the load's is not counted) and fuel for NETHER_COOK_MIN, as far as the fuel
// carried cooks it. z26f at 163.66: 15 cooked meals and 4 raw porkchops with a furnace and 22 coal carried, 4 meals in the cook.
// Between the cook's plan and its load (the furnace set down, the raw put in) neither is there: the start's own record
// (cook.ts cookStarting) is counted then, what was carried at its plan; the drill's first fix arm read FOOD OUT for 0.8 s there.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { countMeals, mealValue, roundMeals } from "../core/meals";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { mine } from "./blocks";
import { eyesInWater } from "./breathing";
import { cagePhase } from "./cagePhase";
import { callsInFlight, programCode } from "./calls";
import { throwIfAborted, type ActionContext } from "./context";
import { inBastionZone } from "./bastion";
import { RAW_TO_COOKED, cookLoad, cookQuietMs, cookStarting, cookedBy, fuelCovers, rawCarried, stationPlan, type StationKind } from "./cook";
import { craft } from "./crafting";
import { gatherFood, hoglinChoice, hoglinsAbout, netherCookMissing, HOGLIN_SIGHT, NETHER_COOK_MIN } from "./gatherFood";
import { armouredNow, gatherDanger, gatherUnsafe } from "./gearDanger";
import { cheapWay, wayTo } from "./loot";
import { goWithinReach } from "./nav";
import { KIT_FOOD } from "./netherKit";
import { cookReader, type CookMeals } from "./netherOut";
import { perceivedFindBlocks } from "./perception";
import { safetyOf, whileSafe } from "./tidy";
import { WOOD_RESERVE_MIN, woodKind, woodReserve } from "./woodReserve";

/** 14h: "on" (the default) or "off" (the line: the Nether food only when the model calls mc.gatherFood). */
export const netherFoodKnobs: { watch: "on" | "off"; retry: "guarded" | "line" } = { watch: process.env.NETHER_FOOD_WATCH === "off" ? "off" : "on", retry: process.env.NETHER_FOOD_RETRY === "line" ? "line" : "guarded" };

/** Under this many meals carried the body takes the Nether food at hand: the gate's KIT_FOOD (16), 6o's own target here. */
export const NETHER_FOOD_BELOW = KIT_FOOD;
/** The calls the watch may cut, the bot free: a walk, a gathering's walk, a wait, and the Nether's long calls (run again by the model). */
export const NETHER_FOOD_CUTTABLE: ReadonlySet<string> = new Set(["goTo", "collect", "wait", "pearlHunt", "findFortress", "findSpawner"]);
/** A mushroom in sight this near, and no more than MUSHROOM_DY up or down, is at hand. */
export const MUSHROOM_REACH = 16;
export const MUSHROOM_DY = 3;
/** The planks a bowl's craft takes (one craft gives 4 bowls, a stew each). */
export const BOWL_PLANKS = 3;
/** The stews made in one go from the pairs carried (one bowl craft gives 4). */
export const STEWS_AT_ONCE = 4;
/** The hoglin's call (6o's) at most this long within the reaction, and the reaction's limit. */
export const NETHER_FOOD_SECONDS = 120;
export const NETHER_FOOD_MS = (NETHER_FOOD_SECONDS + 30) * 1000;
/** A cut not again within this; a reaction not again within AGAIN_MS of the last. */
const CUT_AGAIN_MS = 30_000;
const AGAIN_MS = 10_000;
/** A hoglin or a mushroom the watch did not get is left this long. */
const SKIP_MS = 120_000;
/** The review's: a reaction that brought no meal and put no raw in a station not again of its kind within this (netherFoodKnobs.retry). */
export const FRUITLESS_MS = SKIP_MS;
/** The mushrooms looked for at most this often (a findBlocks). */
const LOOK_MS = 2000;
/** A program that names these is the model's own food work: left to it. */
const OWN_FOOD = /gatherFood|hoglin|mushroom|stew/;

/** A stew's makings: the mushroom not carried, where it is (null: carried); the bowl carried or made. */
export interface StewPlan {
  brown: Vec3Like | null;
  red: Vec3Like | null;
  bowl: "carried" | "made";
}

/** What decides the stew (pure, for the tests): carried counts and the nearest mushroom of each kind at hand. */
export interface StewMakings {
  inventory: Record<string, number>;
  /** A crafting table within reach of a walk (crafting.ts's near), or none. */
  tableNear: boolean;
  brownAt: Vec3Like | null;
  redAt: Vec3Like | null;
}

/** The planks' worth of crimson and warped wood carried (their stems, hyphae and planks: the bowl of the owner's words). */
function netherPlanks(inv: Record<string, number>): number {
  let planks = 0;
  for (const [name, n] of Object.entries(inv)) {
    const kind = woodKind(name);
    if (kind !== "crimson" && kind !== "warped") continue;
    planks += name.endsWith("_planks") ? n : 4 * n;
  }
  return planks;
}

/** The stew to make now, or null: both mushrooms carried or at hand, and a bowl carried or made without the wood reserve. Pure. */
export function stewPlanOf(m: StewMakings): StewPlan | null {
  const inv = m.inventory;
  const brown = (inv.brown_mushroom ?? 0) > 0 ? null : m.brownAt;
  const red = (inv.red_mushroom ?? 0) > 0 ? null : m.redAt;
  if ((inv.brown_mushroom ?? 0) === 0 && !brown) return null;
  if ((inv.red_mushroom ?? 0) === 0 && !red) return null;
  if ((inv.bowl ?? 0) > 0) return { brown, red, bowl: "carried" };
  // The bowl's 3 planks, and with no table carried or near the table's 4: of Nether wood, or of the wood beyond the reserve.
  const need = BOWL_PLANKS + ((inv.crafting_table ?? 0) > 0 || m.tableNear ? 0 : 4);
  const spare = Math.max(netherPlanks(inv), woodReserve(inv).planks - WOOD_RESERVE_MIN);
  return spare >= need ? { brown, red, bowl: "made" } : null;
}

/** What the watch weighs, from the bot (netherFoodWanted) or a test. */
export interface NetherFoodState {
  mode: "on" | "off";
  dimension: string;
  meals: number;
  /** A program runs; the mc calls it has in flight (calls.ts). */
  busy: boolean;
  calls: string[];
  /** The running program is the model's own food work (its code names gatherFood, hoglins, mushrooms or a stew). */
  ownFood: boolean;
  /** On the ground, digging, building and using the hand for nothing. */
  free: boolean;
  fighting: boolean;
  caged: boolean;
  wet: boolean;
  riding: boolean;
  now: number;
  quietUntil: number;
  cutQuietUntil: number;
  /** 6o's choice (hoglinChoice): the hoglin to hunt, or why none. */
  hoglin: { id: number; distance?: number } | { why: string };
  /** Why the Nether's cooking cannot be had (netherCookMissing), or null. */
  cookMissing: string | null;
  /** Raw meat carried (cook.ts rawCarried, the ores left out): a reflex's kill's, to cook. */
  raw: number;
  stew: StewPlan | null;
  /** Why not now (gatherDanger, the hoglin left out when one is given); asked last. */
  unsafe: (hoglin?: number) => string | null;
  /** The review's knob (netherFoodKnobs.retry): "guarded" by default; "line" leaves the two rules below out. */
  retry?: "guarded" | "line";
  /** How long cook.ts keeps quiet yet, ms (cookQuietMs: no load started meanwhile): the raw's cook only at 0. */
  cookQuiet?: number;
  /** The last reaction that brought no meal: its kind (the hoglin's id, the raw carried after it), until when it is not taken again. */
  fruitless?: Fruitless | null;
}

/** A reaction of the watch that brought no meal (takeNetherFood): not again of its kind until `until`. */
export interface Fruitless {
  what: NetherFoodCall["what"];
  id?: number;
  raw: number;
  until: number;
}

export type NetherFoodCall = { what: "hoglin"; id: number; why: string; cut: boolean } | { what: "cook"; why: string; cut: boolean } | { what: "stew"; plan: StewPlan; why: string; cut: boolean };

/** Whether to take the Nether food at hand now, and what; null when not. Pure. */
export function judgeNetherFood(s: NetherFoodState): NetherFoodCall | null {
  if (s.mode === "off" || s.dimension !== "the_nether") return null;
  // Over the mark nothing changes (the owner's: no stop for food while the meals last).
  if (s.meals >= NETHER_FOOD_BELOW) return null;
  if (s.fighting || s.caged || s.wet || s.riding || s.now < s.quietUntil) return null;
  let cut = false;
  if (s.busy) {
    if (s.now < s.cutQuietUntil || !s.free || s.ownFood) return null;
    if (s.calls.length === 0 || !s.calls.every((c) => NETHER_FOOD_CUTTABLE.has(c))) return null;
    cut = true;
  }
  const meals = roundMeals(s.meals);
  const into = cut ? `, cutting into the program's ${s.calls.join(", ")}` : "";
  // The review's two rules (netherFoodKnobs.retry "guarded"): a fruitless reaction's kind held (the cook while no more raw is
  // carried than after it, the hunt for the same hoglin), and the raw's cook only while cook.ts can start a load.
  const guarded = (s.retry ?? "guarded") === "guarded";
  const f = guarded && s.fruitless && s.fruitless.until > s.now ? s.fruitless : null;
  const held = (what: NetherFoodCall["what"], id?: number): boolean => !!f && f.what === what && (what === "cook" ? s.raw <= f.raw : what === "hoglin" ? f.id === id : true);
  if ("id" in s.hoglin && s.cookMissing === null && !held("hoglin", s.hoglin.id) && !s.unsafe(s.hoglin.id)) {
    const off = s.hoglin.distance !== undefined ? ` ${Math.round(s.hoglin.distance)} blocks away` : "";
    return { what: "hoglin", id: s.hoglin.id, why: `${meals} meals, under ${NETHER_FOOD_BELOW}: a lone hoglin${off}, its porkchops cooked${into}`, cut };
  }
  if (s.raw > 0 && s.cookMissing === null && !held("cook") && (!guarded || (s.cookQuiet ?? 0) <= 0) && !s.unsafe()) return { what: "cook", why: `${meals} meals, under ${NETHER_FOOD_BELOW}: ${s.raw} raw meat carried, cooked${into}`, cut };
  if (s.stew && !held("stew") && !s.unsafe()) {
    const pick = [s.stew.brown ? "a brown" : null, s.stew.red ? "a red" : null].filter(Boolean);
    return { what: "stew", plan: s.stew, why: `${meals} meals, under ${NETHER_FOOD_BELOW}: a mushroom stew (${pick.length ? `${pick.join(" and ")} mushroom at hand` : "the mushrooms carried"}, the bowl ${s.stew.bowl})${into}`, cut };
  }
  return null;
}

interface Book {
  skip: Map<string, number>;
  quietUntil: number;
  cutQuietUntil: number;
  look: { at: number; brown: Vec3Like | null; red: Vec3Like | null };
  /** The review's: the last reaction that brought no meal (null after one that did). */
  fruitless: Fruitless | null;
}

const books = new WeakMap<Bot, Book>();

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) books.set(bot, (book = { skip: new Map(), quietUntil: 0, cutQuietUntil: 0, look: { at: 0, brown: null, red: null }, fruitless: null }));
  return book;
}

function skipped(book: Book, key: string, now: number): boolean {
  const until = book.skip.get(key);
  if (until === undefined) return false;
  if (until > now) return true;
  book.skip.delete(key);
  return false;
}

const cellKey = (p: Vec3Like): string => `${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`;

/** The nearest mushroom of a kind in sight within MUSHROOM_REACH and MUSHROOM_DY, not left for now. */
function mushroomAt(bot: Bot, name: string, book: Book, now: number): Vec3Like | null {
  const here = bot.entity.position;
  const found = perceivedFindBlocks(bot, name, { maxDistance: MUSHROOM_REACH, count: 8 });
  for (const b of found) {
    const p = b.position;
    // 14h with 14e: none in a bastion's zone (bastionKnobs.food, as gatherFood's prey).
    if (Math.abs(p.y - Math.floor(here.y)) > MUSHROOM_DY || skipped(book, cellKey(p), now) || inBastionZone(bot, p)) continue;
    return { x: p.x, y: p.y, z: p.z };
  }
  return null;
}

/** For the trace (runner.ts): what the watch saw and did. Nothing in the body reads it. */
function note(bot: Bot, data: Record<string, unknown>): void {
  try {
    (bot.emit as (event: string, data: unknown) => boolean)("nether_food", data);
  } catch {
    // a listener's trouble is not the watch's
  }
}

/** The tick's look (Reflexes.tick, among the chores): the Nether food to take now, or null. */
export function netherFoodWanted(bot: Bot, host: { busy: boolean; fighting: boolean; hand: { locked: boolean } }): NetherFoodCall | null {
  if (netherFoodKnobs.watch === "off" || !bot.entity || normalizeDimension(bot.game?.dimension) !== "the_nether") return null;
  const inv = countInventory(bot.inventory.slots);
  const meals = countMeals(inv);
  if (meals >= NETHER_FOOD_BELOW || host.fighting) return null;
  const book = bookOf(bot);
  const now = Date.now();
  if (now < book.quietUntil || (host.busy && now < book.cutQuietUntil)) return null;
  const pf = bot.pathfinder as unknown as { isBuilding?: () => boolean; isMining?: () => boolean } | undefined;
  const free = !!bot.entity.onGround && !bot.targetDigBlock && !pf?.isBuilding?.() && !pf?.isMining?.() && !host.hand.locked && !bot.usingHeldItem && !bot.getControlState?.("sneak");
  const calls = host.busy ? callsInFlight(bot) : [];
  if (host.busy && (!free || calls.length === 0 || !calls.every((c) => NETHER_FOOD_CUTTABLE.has(c)))) return null;
  const raw = rawCarried(inv, { ores: false }).reduce((n, r) => n + r.count, 0);
  const hoglin = hoglinChoice(hoglinsAbout(bot).filter((h) => !skipped(book, `hoglin ${h.id}`, now)), { health: bot.health, armoured: armouredNow(bot) });
  if ("why" in hoglin && now - book.look.at >= LOOK_MS) {
    book.look = { at: now, brown: (inv.brown_mushroom ?? 0) > 0 ? null : mushroomAt(bot, "brown_mushroom", book, now), red: (inv.red_mushroom ?? 0) > 0 ? null : mushroomAt(bot, "red_mushroom", book, now) };
  }
  // The stew only with both mushrooms to be had (the table's look costs a findBlocks).
  const pair = ((inv.brown_mushroom ?? 0) > 0 || !!book.look.brown) && ((inv.red_mushroom ?? 0) > 0 || !!book.look.red);
  const tableNear = pair && ((inv.crafting_table ?? 0) > 0 || perceivedFindBlocks(bot, "crafting_table", { maxDistance: 8, count: 1 }).length > 0);
  const stew = "why" in hoglin && pair ? stewPlanOf({ inventory: inv, tableNear, brownAt: book.look.brown, redAt: book.look.red }) : null;
  const call = judgeNetherFood({
    mode: netherFoodKnobs.watch,
    dimension: "the_nether",
    meals,
    busy: host.busy,
    calls,
    ownFood: host.busy && OWN_FOOD.test(programCode(bot) ?? ""),
    free,
    fighting: host.fighting,
    caged: cagePhase(bot) !== null,
    wet: eyesInWater(bot) || (bot.entity as unknown as { isInWater?: boolean }).isInWater === true,
    riding: !!(bot as unknown as { vehicle?: unknown }).vehicle,
    now,
    quietUntil: book.quietUntil,
    cutQuietUntil: book.cutQuietUntil,
    hoglin: "id" in hoglin ? { id: hoglin.id, distance: bot.entities[hoglin.id]?.position.distanceTo(bot.entity.position) } : hoglin,
    cookMissing: "id" in hoglin || raw > 0 ? netherCookMissing(bot) : null,
    raw,
    stew,
    unsafe: (id) => gatherDanger(safetyOf(bot, id === undefined ? undefined : new Set([id])), armouredNow(bot)),
    retry: netherFoodKnobs.retry,
    cookQuiet: raw > 0 ? cookQuietMs(bot, now) : 0,
    fruitless: book.fruitless
  });
  if (call?.cut) book.cutQuietUntil = now + CUT_AGAIN_MS;
  return call;
}

/** The reaction: the hoglin by 6o's call, or the stew; what it got, in words. */
export async function takeNetherFood(ctx: ActionContext, call: NetherFoodCall): Promise<string> {
  const { bot } = ctx;
  const book = bookOf(bot);
  const startInv = countInventory(bot.inventory.slots);
  const before = countMeals(startInv);
  const rawBefore = rawCarried(startInv, { ores: false }).reduce((n, r) => n + r.count, 0);
  try {
    if (call.what === "hoglin" || call.what === "cook") {
      const r = await gatherFood(ctx, { meals: NETHER_FOOD_BELOW, maxSeconds: NETHER_FOOD_SECONDS });
      const killed = r.killed.hoglin ?? 0;
      if (killed === 0 && call.what === "hoglin") book.skip.set(`hoglin ${call.id}`, Date.now() + SKIP_MS);
      const words = `${call.what === "hoglin" ? "6o's hoglin hunt" : "6o's cooking"}: ${killed} killed, ${Object.entries(r.got).map(([n, c]) => `${c} ${n}`).join(", ") || "nothing got"}, ${r.cooked} cooked; ${roundMeals(r.meals)} meals (${r.stoppedBecause})`;
      note(bot, { ...(call.what === "hoglin" ? { hoglin: call.id } : { cook: true }), killed, got: r.got, cooked: r.cooked, meals: r.meals, stopped: r.stoppedBecause });
      return words;
    }
    return await makeStew(ctx, call.plan, book);
  } finally {
    book.quietUntil = Date.now() + AGAIN_MS;
    const inv = countInventory(bot.inventory.slots);
    const after = countMeals(inv);
    // The review's: no meal brought and no raw put in a station (a load under way when the next program stopped the reaction
    // is fetched by the pack after it: drill 4), its kind held for FRUITLESS_MS.
    const raw = rawCarried(inv, { ores: false }).reduce((n, r) => n + r.count, 0);
    book.fruitless = after <= before && raw >= rawBefore ? { what: call.what, ...(call.what === "hoglin" ? { id: call.id } : {}), raw, until: Date.now() + FRUITLESS_MS } : null;
    note(bot, { what: call.what, meals: { before: roundMeals(before), after: roundMeals(after) }, ...(book.fruitless ? { fruitless: true } : {}) });
  }
}

/** The stew: the mushrooms not carried picked (a cheap way, the gathering's rule held), the bowl made if need be, the stew made. */
async function makeStew(ctx: ActionContext, plan: StewPlan, book: Book): Promise<string> {
  const { bot } = ctx;
  const done: string[] = [];
  let failed: string | null = null;
  const run = await whileSafe(
    ctx,
    async (safe) => {
      for (const [name, at] of [["brown_mushroom", plan.brown], ["red_mushroom", plan.red]] as const) {
        if (!at || countInventory(bot.inventory.slots)[name]) continue;
        throwIfAborted(safe);
        const way = await wayTo(bot, at);
        if (!way || !cheapWay(way.length, way.cost, false)) {
          book.skip.set(cellKey(at), Date.now() + SKIP_MS);
          failed = `the ${name} at (${Math.floor(at.x)}, ${Math.floor(at.y)}, ${Math.floor(at.z)}): no cheap way there`;
          return;
        }
        try {
          // Into the reach of the mushroom's own small shape first (the drill: the dig's walk ends in reach of its cell, 5.1 from
          // the shape, refused by the player's reach, vanilla.ts); the walk by the sight rule (nav.ts goWithinReach).
          await goWithinReach(safe, new Vec3(at.x, at.y, at.z), `to the ${name}`);
          await mine(safe, new Vec3(at.x, at.y, at.z), { pickUp: true });
          done.push(`picked a ${name}`);
        } catch (error) {
          if (safe.signal.aborted) throw error;
          book.skip.set(cellKey(at), Date.now() + SKIP_MS);
          failed = `the ${name}: ${error instanceof Error ? error.message.slice(0, 100) : String(error)}`;
          return;
        }
      }
      const inv = countInventory(bot.inventory.slots);
      if (!inv.brown_mushroom || !inv.red_mushroom) {
        failed ??= "the mushrooms not both carried";
        return;
      }
      // The pairs carried made at once (up to STEWS_AT_ONCE; crafting.ts makes room and keeps STEW_FREE_SLOTS): the owner's 8x,
      // the stews from the mushrooms carried, no new trip while they last.
      const stews = Math.min(inv.brown_mushroom, inv.red_mushroom, STEWS_AT_ONCE);
      try {
        if ((inv.bowl ?? 0) < stews) {
          // The bowl's planks of a crimson or warped stem first (the owner's words; crafting.ts makes no planks itself), and the
          // table's 4 with none carried or near (the craft's own table plan takes planks or a log).
          const planks = Object.entries(inv).reduce((n, [name, c]) => n + (name.endsWith("_planks") ? c : 0), 0);
          const table = (inv.crafting_table ?? 0) > 0 || perceivedFindBlocks(bot, "crafting_table", { maxDistance: 8, count: 1 }).length > 0;
          const stem = ["crimson_stem", "warped_stem", "crimson_hyphae", "warped_hyphae"].find((n) => (inv[n] ?? 0) > 0);
          const want = BOWL_PLANKS + (table ? 0 : 4);
          if (stem && planks < want) {
            const kind = stem.startsWith("crimson") ? "crimson_planks" : "warped_planks";
            await craft(safe, kind, Math.min(4 * (inv[stem] ?? 0), 4 * Math.ceil((want - planks) / 4)));
            done.push(`made ${kind}`);
          }
          await craft(safe, "bowl", stews - (inv.bowl ?? 0));
          done.push("made bowls");
        }
        const r = await craft(safe, "mushroom_stew", stews);
        done.push(`made ${r.crafted.count} mushroom_stew`);
      } catch (error) {
        if (safe.signal.aborted) throw error;
        failed = `the stew: ${error instanceof Error ? error.message.slice(0, 120) : String(error)}`;
      }
    },
    (b) => gatherUnsafe(b)
  );
  const words = `${done.length ? done.join(", ") : "no stew"}${failed ? `; ${failed}` : ""}${run.stopped ? `; stopped: ${run.stopped}` : ""}`;
  note(bot, { stew: plan, done, ...(failed ? { failed } : {}), ...(run.stopped ? { stopped: run.stopped } : {}) });
  return words;
}

/** For the tests: forgets the watch's book. */
export function forgetNetherFood(bot: Bot): void {
  books.delete(bot);
}

// ---- 26e2: the meals in the body's cook, for the FOOD OUT reading (netherOut.ts) -----------------------------------------

/** 26e2: what the reading of the body's cook weighs (cookMealsFrom), from the bot (cookMealsOf) or a test. */
export interface CookMealsState {
  /** The items carried. */
  inventory: Record<string, number>;
  /** The body's own load under way in this world (cook.ts cookLoad, not a model's smelt): its input, the items its fuel cooks not taken out yet, its station; null when none. */
  load: { input: string; items: number; kind: StationKind } | null;
  /** The body's start under way in this world (cook.ts cookStarting: its station set down and filled, its load not set yet): what was carried at its plan; null when none. */
  starting: Record<string, number> | null;
  /** netherFoodKnobs.watch. */
  watch: "on" | "off";
  /** The watch's cook held as fruitless for the raw carried now (judgeNetherFood's rule). */
  held: boolean;
}

/** 26e2: the meals of the raw meat carried, as far as the fuel carried cooks it (the most first, as the cook takes it). Pure. */
function rawMeals(inventory: Record<string, number>): number {
  const raws = rawCarried(inventory, { ores: false });
  let left = fuelCovers(inventory, raws.reduce((n, r) => n + r.count, 0));
  let raw = 0;
  for (const r of raws) {
    if (left <= 0) break;
    const n = Math.min(r.count, left);
    raw += mealValue(RAW_TO_COOKED[r.name], n);
    left -= n;
  }
  return roundMeals(raw);
}

/** 26e2: the meals of the body's cook: its load's food, and the raw meat carried that the watch's cook takes, as far as the fuel cooks it. Pure. */
export function cookMealsFrom(s: CookMealsState): CookMeals {
  // A start under way (its furnace set down, the raw going in, no load yet): what it was given, whatever the watch (the cook runs).
  if (!s.load && s.starting) return { load: rawMeals(s.starting), raw: 0 };
  const cooked = s.load ? RAW_TO_COOKED[s.load.input] : undefined;
  const load = cooked ? roundMeals(mealValue(cooked, Math.max(0, s.load?.items ?? 0))) : 0;
  const count = rawCarried(s.inventory, { ores: false }).reduce((n, r) => n + r.count, 0);
  if (s.watch !== "on" || s.held || count === 0) return { load, raw: 0 };
  // gatherFood.ts netherCookMissing's way to cook, of what is carried (or the load's own station): a station, and fuel for 2.
  const station = stationPlan(s.inventory, { smoker: s.load?.kind === "smoker", furnace: s.load?.kind === "furnace", table: false }, NETHER_COOK_MIN + 1);
  if (station.how === "none" || fuelCovers(s.inventory, NETHER_COOK_MIN) < NETHER_COOK_MIN) return { load, raw: 0 };
  return { load, raw: rawMeals(s.inventory) };
}

/** 26e2: the meals of the body's cook now (netherOut.ts reads them through cookReader). */
export function cookMealsOf(bot: Bot): CookMeals | null {
  if (!bot.entity || !bot.inventory) return null;
  const l = cookLoad(bot);
  const here = normalizeDimension(bot.game?.dimension);
  // The items its fuel cooks (the clock's end: cook.ts cookedBy), less those taken out already.
  const load = l && l.dimension === here && l.by !== "smelt" && !l.letGo && !l.death ? { input: l.input, items: Math.max(0, cookedBy(l, Number.MAX_SAFE_INTEGER) - l.taken), kind: l.kind } : null;
  const inventory = countInventory(bot.inventory.slots);
  const raw = rawCarried(inventory, { ores: false }).reduce((n, r) => n + r.count, 0);
  const f = books.get(bot)?.fruitless;
  const held = netherFoodKnobs.retry === "guarded" && !!f && f.what === "cook" && f.until > Date.now() && raw <= f.raw;
  const st = cookStarting(bot);
  return cookMealsFrom({ inventory, load, starting: st && st.dimension === here ? { ...st.inventory } : null, watch: netherFoodKnobs.watch, held });
}

cookReader(cookMealsOf);
