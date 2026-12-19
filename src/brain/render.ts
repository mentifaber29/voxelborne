import type { ProgramResult } from "../body/body";
import type { BodyEvent } from "../body/events";
import type { EntityInfo, Observation } from "../body/observe";
import type { Vec3Like } from "../core/worldState";
import { airStopsLine } from "../body/underwater";
import { groundLine } from "../body/loot";
import { RISKY_FOODS } from "../body/food";
import { FOOD_RESERVE, MEAL_POINTS, countMeals, mealValue } from "../core/meals";
import { GATHER_MEALS, netherKitCheck } from "../body/netherKit";
import { fullGear } from "../body/gearDanger";
import { aheadWords } from "../body/netherOut";
import { firstWayWords } from "../body/netherFirstFood";
import { ridingLine } from "../body/mount";
import { endArrivalKnobs } from "./memory/recorder";
import { struckLine } from "./talk/hits";

/**
 * Everything the model reads about the world goes through here, as compact text rather than
 * raw JSON: one observation stays well under 1,500 tokens.
 */

const MAX_BLOCK_TYPES = 30;
const ALWAYS_SHOWN = /_ore$|_log$|^ancient_debris$|^crafting_table$|^furnace$|^chest$/;
const MAX_ENTITIES = 12;
const MAX_LOG_LINES = 40;
const MAX_LOG_LINE = 300;
const MAX_VALUE_CHARS = 1500;
const MAX_EVENTS = 15;

const num = (n: number): string => String(Math.round(n * 10) / 10);
export const pos = (p: Vec3Like): string => `(${num(p.x)}, ${num(p.y)}, ${num(p.z)})`;
/** Block positions are integers; keep them short. */
const blockPos = (p: Vec3Like): string => `${p.x},${p.y},${p.z}`;

function counts(record: Record<string, number>): string {
  const entries = Object.entries(record).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return entries.length === 0 ? "nothing" : entries.map(([name, count]) => `${name} ${count}`).join(", ");
}

function entityLine(e: EntityInfo): string {
  if (e.kind === "item") {
    const what = e.item ? `${e.item.name} x${e.item.count}` : "item";
    return `dropped ${what} at ${pos(e.position)} ${num(e.distance)}m`;
  }
  const health = e.health !== undefined ? ` hp ${num(e.health)}` : "";
  // 6h: a villager's robe (profession and level, or a child). 7o: a polar bear's cub (bears.ts).
  const robe = e.profession !== undefined ? (e.baby ? " child" : e.profession === "none" ? " unemployed" : ` ${e.profession}${e.profession !== "nitwit" && e.level ? ` level ${e.level}` : ""}`) : e.baby ? " cub" : "";
  return `${e.player !== undefined ? `player ${e.player}` : e.name} #${e.id} ${e.kind}${e.player !== undefined ? " (a foe now: it attacked you)" : ""} at ${pos(e.position)} ${num(e.distance)}m${health}${robe}${e.inSight === false ? " (out of sight: no line for an arrow)" : ""}${e.charging ? " charging" : ""}`;
}

/** Night, when hostile mobs spawn in the open, runs from tick 13000 to 24000 (as `phase` counts it). */
const NIGHT_STARTS = 13000;

function clockText(ticks: number): string {
  const t = ((ticks % 24000) + 24000) % 24000;
  const untilChange = t < NIGHT_STARTS ? NIGHT_STARTS - t : 24000 - t;
  return `${Math.round(untilChange / 20)} s until ${t < NIGHT_STARTS ? "night" : "day"}`;
}

/** Sword materials, best first, with what one sword takes. */
const SWORD_MATERIALS: Array<{ sword: string; material: string; label: string }> = [
  { sword: "diamond_sword", material: "diamond", label: "2 diamond" },
  { sword: "iron_sword", material: "iron_ingot", label: "2 iron_ingot" },
  { sword: "stone_sword", material: "cobblestone", label: "2 cobblestone" },
  { sword: "stone_sword", material: "cobbled_deepslate", label: "2 cobbled_deepslate" },
  { sword: "stone_sword", material: "blackstone", label: "2 blackstone" }
];

/**
 * A line for an observation without a sword or axe: the bot then runs from every monster, and
 * in a cave that is how it dies. Measured: a model with cobblestone and sticks to hand fled from
 * zombies and died twice in 1600 s without crafting a sword, although the prompt says to make one.
 * The line names the sword it could make from what it carries, and appears only when it can.
 */
export function noWeaponLine(inventory: Record<string, number>): string {
  if (Object.keys(inventory).some((name) => name.endsWith("_sword") || name.endsWith("_axe"))) return "";
  const planks = Object.entries(inventory).filter(([name]) => name.endsWith("_planks")).reduce((sum, [, n]) => sum + n, 0);
  const logs = Object.entries(inventory).filter(([name]) => name.endsWith("_log")).reduce((sum, [, n]) => sum + n, 0);
  const sticksPossible = (inventory.stick ?? 0) >= 1 || planks >= 2 || logs >= 1;
  const option = SWORD_MATERIALS.find((m) => (inventory[m.material] ?? 0) >= 2);
  // Only once a stone sword or better is in reach: early on (wood only) the line would be noise every turn.
  if (!option || !sticksPossible) return "";
  return `NO WEAPON: the bot runs from every monster instead of fighting it. Craft a ${option.sword} now (${option.label} and 1 stick, at a crafting table).`;
}

/** Below this health with a hostile within 16 the observation warns before the next fight. */
const LOW_HEALTH_WARNING_BELOW = 12;

/**
 * A line for an observation at low health with hostiles near. In 4a the model started the next
 * fight at once after a flight at health 8, and that was how most Nether runs ended.
 * 12n (z11k-s1: health 7 and the bar at 17 with nothing to eat for the night's last 80 s): when the NO FOOD line shows
 * (noFoodLine: nothing to eat, the bar under 18), no "eat, and mc.wait until health is above 14": a wait heals nothing then.
 */
export function lowHealthLine(o: Pick<Observation, "health" | "food" | "entities"> & Partial<Pick<Observation, "inventory" | "dimension">>): string {
  if (o.health >= LOW_HEALTH_WARNING_BELOW) return "";
  const near = o.entities.filter((e) => e.kind === "hostile" && e.distance <= 16);
  if (near.length === 0) return "";
  const what = near.length === 1 ? `${near[0].name} ${num(near[0].distance)}m away` : `${near.length} hostiles near, the nearest ${near[0].name} ${num(near[0].distance)}m away`;
  const starving = o.inventory !== undefined && noFoodLine({ health: o.health, food: o.food, inventory: o.inventory, dimension: o.dimension }) !== "";
  const rest = starving ? "a wait heals nothing now (NO FOOD below): keep out of their reach until you have eaten" : "eat, and mc.wait until health is above 14";
  return `LOW HEALTH ${num(o.health)}/20 with ${what}: do not start a fight now. Get out of their reach (round a corner, under a roof), ${rest}.`;
}

export const FOOD_NAMES = /^(cooked_|baked_)?(beef|porkchop|mutton|chicken|rabbit|cod|salmon|potato)$|^(bread|apple|golden_apple|enchanted_golden_apple|carrot|golden_carrot|melon_slice|sweet_berries|glow_berries|cookie|pumpkin_pie|beetroot|beetroot_soup|mushroom_stew|rabbit_stew|dried_kelp|honey_bottle|rotten_flesh|tropical_fish)$/;

/**
 * 19h2 (docs/phases/19h2.md), the owner's word (2026-12-04): the NO FOOD line in the End has the End's words. The line's
 * overworld animals and Nether hoglins are not in the End, and read as "leave": z19a-s1's answers at 424.1 min wrote "No food
 * or crafting materials in the End ... a void death is the only known route out". The End has no food at all, and health
 * does not come back without food carried. endWords off: the line as it was in every world.
 */
export const noFoodKnobs = { endWords: true };
/** 19h2: what fills the bar in the End though the body never eats it itself (food.ts RISKY_FOODS: hunger for a while, no harm). */
const END_LAST_FOODS = ["rotten_flesh", "chicken"];

/**
 * Low health with nothing to eat and the hunger bar under 18: the health does not come back, and
 * at low health the reflexes break off every program near a mob (5i: r1 run 1 sat at health 5 for
 * ten minutes in caves after its food went with a death, every program cut by the flight). 5k: r2's
 * run b saw it in every result for 225 s at health 2 while it gathered mushrooms for stew, and died
 * in lava on a goTo beside it: the line now says to keep off lava too.
 */
export function noFoodLine(o: Pick<Observation, "health" | "food" | "inventory"> & Partial<Pick<Observation, "dimension" | "peaceful">>): string {
  // peace1 (src/body/peace.ts): on peaceful the bar does not drop and health comes back by itself.
  if (o.peaceful || o.health >= LOW_HEALTH_WARNING_BELOW || o.food >= 18) return "";
  // 6f: food the body eats by itself; raw chicken (the chicken watcher brings plenty in an End run, 11l) and rotten flesh it never does (food.ts).
  if (Object.keys(o.inventory).some((name) => FOOD_NAMES.test(name) && !RISKY_FOODS.has(name))) return "";
  if (noFoodKnobs.endWords && o.dimension === "the_end") {
    const last = END_LAST_FOODS.filter((name) => (o.inventory[name] ?? 0) > 0);
    const eat = last.length > 0 ? ` The ${last.map((name) => `${name} ${o.inventory[name]}`).join(" and ")} you carry raise the bar: mc.eat("${last[0]}") (hunger for a while, no harm).` : "";
    return `NO FOOD, health ${num(o.health)}/20: health comes back only while the hunger bar is 18 or more (it is ${o.food}), and the End has no food at all (no animals, nothing grows on the island): do not look for any here. Keep the health you have: out of the dragon's path and its breath, away from endermen (do not look at one) and back from the island's edges.${eat}`;
  }
  return `NO FOOD, health ${num(o.health)}/20: health comes back only while the hunger bar is 18 or more (it is ${o.food}). Get food first, before anything else: animals on the surface by day (cows, pigs, sheep, chickens; cook the meat in a furnace), or bread from 3 wheat; in the Nether hoglins drop porkchops, and a bowl with a red and a brown mushroom is a stew. Until you have eaten keep off lava and away from mobs: one touch of either can be the end (goTo takes no step beside lava at health 6 or less).`;
}

/** 8z: raw meat and fish (and potatoes) the body cooks itself: a meal each once cooked (netherKit.ts's RAW_MEAT). */
const RAW_FOOD = /^(beef|porkchop|mutton|chicken|rabbit|cod|salmon|potato)$/;

/**
 * 8z, the owner (2026-11-23): "when he hardly has any food left he should go searching, not only at 0." Under the
 * reserve (core/meals.ts FOOD_RESERVE: 6 meals by points, the raw the body cooks counted) in the overworld, once a
 * pickaxe is made (the owner's earlier word: the first food after the wooden tools, as advice), the observation says so.
 * z5c-s3 (31.1 min) tried mc.gatherFood once at 5.8 min and never again, then sat at health 1 with nothing to eat; z6a-s1
 * (109.6 min) carried 1 berry from 104 min to its death. Advice, not a gate; the NO FOOD line, when it shows, says more.
 */
export function lowFoodLine(o: Pick<Observation, "health" | "food" | "inventory" | "dimension"> & Partial<Pick<Observation, "peaceful" | "armor">>): string {
  // peace1 (src/body/peace.ts): on peaceful no food is wanted (Toby's settlement run: the line sent him hunting at 20/20).
  if (o.peaceful || o.dimension !== "overworld" || !Object.keys(o.inventory).some((name) => name.endsWith("_pickaxe"))) return "";
  const meals = countMeals(o.inventory);
  const raw = Object.entries(o.inventory).reduce((n, [name, c]) => n + (RAW_FOOD.test(name) ? c : 0), 0);
  if (meals + raw >= FOOD_RESERVE || noFoodLine(o)) return "";
  const carried = meals === 0 ? "no food" : `${meals} meal${meals === 1 ? "" : "s"}`;
  return `FOOD LOW: ${carried} carried${raw > 0 ? ` and ${raw} raw the body cooks` : ""} (a meal is ${MEAL_POINTS} food points: a cooked meat or bread; a berry ${mealValue("sweet_berries")}), under the reserve of ${FOOD_RESERVE} (healing from 4 to 20 eats some 5). Get food before it runs out, not at 0: mc.gatherFood() hunts at the surface ${inGearAtNight(o) ? "by day and in full gear at night too: no reason to wait for the day" : "by day"} (from below ground it climbs up first; timeout_seconds 600).`;
}

/**
 * 19j2: the FOOD AHEAD line (FOOD_AHEAD_LINE=off: the line, none). 19j3: `early`, the first way in's gate named while a piece
 * of the set other than the food is still missing too, from the first pickaxe on (FOOD_AHEAD_EARLY=off: the line, only once the
 * rest stands).
 */
export const foodAheadLineKnobs: { line: boolean; early: boolean; night: boolean } = { line: process.env.FOOD_AHEAD_LINE !== "off", early: process.env.FOOD_AHEAD_EARLY !== "off", night: process.env.FOOD_NIGHT_GEAR !== "off" };

/**
 * night1 (docs/phases/night1.md), the owner's word of 2026-12-16 (translated): "when it is night and the bot has full armour it
 * should carry on normally, not just wait up there, as the body already knows and does; only the model should get this more
 * clearly". tobycm9's run 13 (6e1f0e28, 2026-12-15) wore the full iron set, an iron sword and a shield from 32.96 min, at night at
 * the surface, short of the first way in's 40 meals; every result's FOOD AHEAD line said "Get the food early, by day at the
 * surface", and the model said "Filling the water bucket while I wait out the night; then one more food sweep at dawn" and
 * waited 7 minutes with mc.wait (four programs, cut by skeletons and creepers) for the mc.gatherFood it called at 39.80, the
 * day's first second. In full gear (gearDanger.ts fullGear: the armour worn and a shield, 18 points or more) mc.gatherFood does
 * not stop at night (6o, gatherFood.ts nightOkNow) and the night watch is as by day (caution.ts). So in full gear the lines that
 * send the bot for food say that the night is no reason to wait, and drop "by day"; out of it they are as before: bare or in part
 * gear the night's work stays below ground (the prompt's Night line). `foodAheadLineKnobs.night` (FOOD_NIGHT_GEAR=off): the line.
 */
export const NIGHT_IN_GEAR = "in full gear the night is no reason to wait for the day: mc.gatherFood() hunts on at night then";

/** night1: full gear (the body's rule, gearDanger.ts fullGear) for the food lines' words; false without the armour known or the knob off. Pure. */
export function inGearAtNight(o: Partial<Pick<Observation, "armor" | "inventory">>): boolean {
  if (!foodAheadLineKnobs.night || !o.armor) return false;
  const { head, chest, legs, feet, offhand } = o.armor;
  return fullGear({ head, chest, legs, feet }, offhand === "shield" || (o.inventory?.shield ?? 0) > 0);
}

/**
 * 19j2 (docs/phases/19j2.md), the owner's word of 2026-12-04 ("compaction should keep the food number"): 19j's
 * number lived only in the lines that sent the bot for food, and the summaries the model wrote anew at a compaction (36 in
 * its series) kept "16 meals, the Nether entry requirement", never the number. So in the overworld, while the meals are under
 * the number, a line in every observation (as FOOD LOW): every result and the situation of every compaction carry it. The
 * number: 19j's (the observation's foodAhead: going back to the work left in the Nether, netherOut.ts), else the first way
 * in's gate (the observation's netherFoodGate: 40 in the End run before the Nether, netherFirstFood.ts) once all of the set
 * but the food is there (6n's rule: the food in one go once the gear stands; the raw that covers it the COOKING line says).
 * 19j3 (docs/phases/19j3.md), the owner's word of 2026-12-04 on 19j2's third question: the line names the gate of
 * 40 also while a piece of the set other than the food is still missing, so the food is gathered earlier: from the first
 * pickaxe on (8z's rule of the FOOD LOW line: the first food after the wooden tools), in words of its own.
 */
export function foodAheadLine(o: Pick<Observation, "dimension" | "armor" | "inventory" | "foodAhead" | "netherFoodGate"> & Partial<Pick<Observation, "peaceful">>): string {
  // peace1 (src/body/peace.ts): not on peaceful.
  if (!foodAheadLineKnobs.line || o.peaceful || o.dimension !== "overworld") return "";
  const meals = countMeals(o.inventory);
  const a = o.foodAhead;
  // night1: in full gear no "by day" (inGearAtNight).
  const gear = inGearAtNight(o);
  if (a && meals < a.need) return `FOOD AHEAD: ${num(meals)} meals carried; ${aheadWords(a)}. Get the rest first, in one go${gear ? "" : " by day"}, before you go back to the portal (${gear ? `${NIGHT_IN_GEAR}; ` : "mc.gatherFood(): "}with no meals given it stops at ${GATHER_MEALS}).`;
  const gate = o.netherFoodGate;
  if (!gate || meals >= gate) return "";
  const kit = netherKitCheck({ worn: o.armor, items: o.inventory }, null, gate);
  if (kit.food.short === 0 || kit.food.raw >= kit.food.short) return "";
  const raw = kit.food.raw > 0 ? ` and ${kit.food.raw} raw` : "";
  // The pieces missing besides the food (the iron reserve's shortfall does not count).
  const rest = kit.missing.length - 1 - (kit.iron.short > 0 ? 1 : 0);
  if (rest === 0) return `FOOD AHEAD: ${num(meals)} meals carried${raw}, and all of the Nether set but the food: ${firstWayWords(gate)}. Get them first, in one go${gear ? "" : " by day"}, before you go down to cast the portal or to it (${gear ? `${NIGHT_IN_GEAR}; ` : "mc.gatherFood(): "}with no meals given it stops at ${GATHER_MEALS}).`;
  // 19j3: earlier, the rest of the set still to make, from the first pickaxe on.
  if (!foodAheadLineKnobs.early || !Object.keys(o.inventory).some((name) => name.endsWith("_pickaxe"))) return "";
  return `FOOD AHEAD: ${num(meals)} meals carried${raw}, the rest of the Nether set still to make: ${firstWayWords(gate)}. Get the food early, ${gear ? "" : "by day "}at the surface before you go below ground again (${gear ? `${NIGHT_IN_GEAR}; ` : "mc.gatherFood(): "}with no meals given it stops at ${GATHER_MEALS}), so that the ${gate} are there when the set stands.`;
}

/** What the profile lets the bot perceive, in one line, so the model knows what its lists leave out. */
export function perceptionLine(o: Pick<Observation, "perception">): string {
  const p = o.perception;
  if (!p?.inSightOnly) return "";
  const far = p.viewDistance !== undefined ? `, up to ${p.viewDistance} blocks off (the view distance here)` : "";
  return `Perception ${p.mode}: blocks and entities only in sight from the eyes${far}; mc.findBlocks, mc.nearbyEntities and mc.blockAt too (a block out of sight is "unseen"). Look from high or open places; what is behind walls you may hear.`;
}

export function f3Line(o: Pick<Observation, "f3" | "pieChart">): string {
  const f = o.f3;
  if (!f) return "";
  const pie = o.pieChart;
  const sectors = pie ? Object.entries(pie.sectors).filter(([, n]) => n > 0).map(([d, n]) => `${d} ${n}`) : [];
  const far = pie?.farRange !== undefined ? `, end portals and beacons within ${pie.farRange}` : "";
  const chart = pie ? ` Pie chart, block entities drawn within ${pie.range} (chests, spawners, beds, signs${far}; through walls): ${sectors.length > 0 ? sectors.join(", ") : "none"}.` : "";
  return `F3: facing ${f.facing.direction} (yaw ${num(f.facing.yaw)}, pitch ${num(f.facing.pitch)}), biome ${f.biome}, light sky ${f.light.sky} block ${f.light.block}, entities ${f.entities.inSight} in sight of ${f.entities.loaded} loaded.${chart}`;
}

export function heardLine(o: Pick<Observation, "heard">): string {
  const heard = o.heard ?? [];
  if (heard.length === 0) return "Heard (last 10 s): nothing.";
  return `Heard (last 10 s, through walls, direction and rough distance): ${heard
    .map((h) => `${h.what} ${h.direction}${h.height ? ` ${h.height}` : ""} ~${h.distance}${h.secondsAgo > 0 ? ` (${h.secondsAgo} s ago)` : ""}`)
    .join("; ")}.`;
}

/** `places` is the line of known places nearby, from memory; it goes after the entities. */
export function renderObservation(o: Observation, places?: string): string {
  const lines: string[] = [];
  // mount1 (src/body/mount.ts): in a seat the feet are on nothing.
  const footing = o.riding ? "seated" : o.inWater ? "in water" : o.onGround ? "on ground" : "in the air";
  lines.push(`Position ${pos(o.position)} in ${o.dimension}, ${footing}. Time: ${o.time.phase}, ${clockText(o.time.ticks)}.`);
  const air = o.oxygen < 20 ? `, air ${o.oxygen}/20` : "";
  const burning = o.burning ? ", ON FIRE" : "";
  lines.push(`Health ${num(o.health)}/20, food ${o.food}/20${air}${burning}.`);
  // sync1 (src/body/bodyNow.ts): what the body does now by itself, only while it does (a reaction, a step inside a call, the night hole).
  if (o.bodyNow) lines.push(o.bodyNow);
  // mount1: what it sits in or on, only while it does.
  if (o.riding) lines.push(ridingLine(o.riding));
  // mon1: the elder guardians' Mining Fatigue, its time left and what it means (miningFatigue.ts's fatigueLine).
  if (o.fatigue) lines.push(o.fatigue);
  const doors = airStopsLine(o.inventory);
  if (doors) lines.push(doors);
  const armor = (["head", "chest", "legs", "feet", "offhand"] as const).flatMap((slot) => (o.armor[slot] ? [`${slot} ${o.armor[slot]}`] : []));
  lines.push(`Holding ${o.heldItem ?? "nothing"}. Armor: ${armor.length > 0 ? armor.join(", ") : "none"}.`);
  lines.push(`Inventory (${o.freeSlots} free slots): ${counts(o.inventory)}.`);
  // 8j: room made in a full inventory (what went out, the model's reason), or the rule at the reserve (makeRoom.ts).
  if (o.room) lines.push(o.room);
  const unarmed = noWeaponLine(o.inventory);
  if (unarmed) lines.push(unarmed);
  const hurt = lowHealthLine(o);
  if (hurt) lines.push(hurt);
  const hungry = noFoodLine(o);
  if (hungry) lines.push(hungry);
  const reserve = lowFoodLine(o);
  if (reserve) lines.push(reserve);
  // 19j2: the meals the Nether wants, under them in the overworld (foodAheadLine).
  const ahead = foodAheadLine(o);
  if (ahead) lines.push(ahead);
  // 14h: in the Nether, under the mark of the way back: out for food now (netherOut.ts outLine).
  if (o.foodOut) lines.push(o.foodOut);
  if (o.tools.length > 0) {
    lines.push(`Tool wear (uses left): ${o.tools.map((t) => `${t.name} ${t.usesLeft}/${t.maxUses}${t.usesLeft <= Math.max(5, t.maxUses * 0.1) ? " ALMOST BROKEN" : ""}`).join(", ")}.`);
  }
  // 7p: worn kit the body cannot make again itself, and what it needs (earlyGear.ts's kitLine).
  if (o.kit) lines.push(o.kit);
  // 7v: wool that makes no bed at night, and what would (woolDye.ts's bedWoolLine).
  if (o.bed) lines.push(o.bed);
  // 9g: a warped forest met in the fortress search with the pearls short: its pearls now, then the search goes on (warpedForest.ts's forestLine).
  if (o.forest) lines.push(o.forest);
  // 10a: a fortress the eyes saw on this visit while the rods are short: mc.findFortress walks back there (fortressSight.ts's fortressLine).
  if (o.fortress) lines.push(o.fortress);
  // 12e: a stronghold the eyes saw (or the bot was inside): mc.findStronghold goes in there (strongholdSight.ts's strongholdLine).
  if (o.stronghold) lines.push(o.stronghold);
  // 12j: in the End, the ten pillars cleared and open; no dragon fight before all are cleared (crystalBook.ts's crystalsLine).
  if (o.crystals) lines.push(o.crystals);

  // The vanilla profile (5g): what the eyes see, what is heard, the debug screen.
  const sight = o.perception?.inSightOnly ? " in sight" : "";
  if (o.perception?.inSightOnly) lines.push(perceptionLine(o));
  if (o.f3) lines.push(f3Line(o));
  if (o.heard) lines.push(heardLine(o));

  // The nearest types, plus any ore, log or work block that the cut would hide.
  const blocks = o.blocks.filter((b, i) => i < MAX_BLOCK_TYPES || ALWAYS_SHOWN.test(b.name));
  if (blocks.length === 0) {
    lines.push(sight ? "Blocks in sight nearby: none." : "Blocks nearby: none loaded.");
  } else {
    lines.push(`Blocks${sight} within 16 (8 up/down), nearest first, as name count @nearest distance:`);
    lines.push(blocks.map((b) => `${b.name} ${b.count} @${blockPos(b.nearest)} ${num(b.distance)}${b.note ? ` (${b.note})` : ""}`).join("; "));
    if (o.blocks.length > blocks.length) lines.push(`(${o.blocks.length - blocks.length} more block types further away)`);
  }
  // 8h: a bubble column over magma seen: what it does (breathing.ts's magmaColumnLine).
  if (o.column) lines.push(o.column);

  const entities = o.entities.slice(0, MAX_ENTITIES);
  if (entities.length === 0) {
    lines.push(`Entities${sight} within 32: none.`);
  } else {
    lines.push(`Entities${sight} within 32:`);
    for (const e of entities) lines.push(`  ${entityLine(e)}`);
    if (o.entities.length > entities.length) lines.push(`  (${o.entities.length - entities.length} more)`);
  }
  // Items worth picking up on the ground (5l): the body gathers the near and recent ones itself.
  if (o.itemsOnGround && o.itemsOnGround.length > 0) lines.push(groundLine(o.itemsOnGround));
  // 6j: what the body cooks and where (cook.ts).
  if (o.cooking) lines.push(o.cooking);
  // 9c: the cast's own portal, a frame it began, or a lava lake fit for it seen before (lavaLakes.ts).
  if (o.castPlace) lines.push(o.castPlace);
  if (places) lines.push(places);
  return lines.join("\n");
}

/**
 * Damage, deaths, reflexes and server messages; the bot's own and other players' chat is left out
 * (what players say comes to the model on its own, with who said it: src/brain/talk).
 */
export function relevantEvents(events: readonly BodyEvent[]): BodyEvent[] {
  // 6h: a village seen is named once in the observation's VILLAGE line (villageLine.ts), not here too.
  return events.filter((e) => e.type !== "heard" && e.type !== "said" && e.type !== "village" && (e.type !== "chat" || e.source === "system"));
}

function eventLine(e: BodyEvent): string {
  switch (e.type) {
    case "damage":
      return `took ${num(e.amount)} damage, health ${num(e.health)}/20`;
    case "death":
      // 5i: dead in the lava itself (the body looked at the death cell), it burned there: no fetching.
      if (e.inLava) return `DIED at ${pos(e.position)} in ${e.dimension}, in the lava, carrying ${counts(e.carried)}; that burned in the lava: gone, do not go back for it`;
      return `DIED at ${pos(e.position)} in ${e.dimension}, carrying ${counts(e.carried)}; that lies at the death spot for five minutes, unless it burned in the lava or fell into the void${e.lavaBeside ? " (lava beside the spot: what fell into it burned)" : ""}${e.fireBeside ? " (fire at the spot: do not stand in it to pick them up)" : ""}${e.hostiles ? `; round it then: ${counts(e.hostiles)} (they stay there: not back into them)` : ""}`;
    case "respawn":
      return `respawned at ${pos(e.position)} in ${e.dimension} with an empty inventory`;
    case "dimension":
      // 14m: the End's exit portal leads to the spawn, where no portal stands (memory/recorder.ts keeps the exit's only).
      if (e.from === "the_end") return `went from the_end at ${pos(e.fromPosition)} through the exit portal to ${e.to}, arrived at ${pos(e.position)}, the spawn point (the exit portal remembered); the inventory is kept`;
      // 19h2: the End's arrival is no portal back (memory/recorder.ts keeps the end portal's only).
      if (e.to === "the_end" && endArrivalKnobs.leaveOut) return `went from ${e.from} at ${pos(e.fromPosition)} through the end portal to the_end, arrived at ${pos(e.position)} (the end portal remembered; the way in is one way: no portal back stands here); the inventory is kept`;
      return `went from ${e.from} at ${pos(e.fromPosition)} to ${e.to}, arrived at ${pos(e.position)} (both portals remembered); the inventory is kept`;
    case "placed":
      return `placed ${e.block} at ${pos(e.position)} (remembered)`;
    case "container":
      return `${e.block} at ${pos(e.position)} holds ${counts(e.items)} (remembered)`;
    case "chat":
      return `server: ${e.message}`;
    case "heard":
      return `${e.from} ${e.whisper ? "whispered" : "said"}: ${JSON.stringify(e.text)}`;
    case "said":
      return `you ${e.to ? `whispered to ${e.to}` : "said"}: ${JSON.stringify(e.text)}`;
    case "reflex":
      return `reflex ${e.name}: ${e.detail}`;
    case "struck":
      return struckLine(e);
    case "village":
      return `village seen at ${pos(e.position)}: ${e.text} (remembered)`;
    case "cage":
      return `left the blaze cage at ${pos(e.position)} for food at ${e.rods} of ${e.wanted} rods, ${e.meals} meals left (remembered)`;
    case "disconnected":
      return `disconnected: ${e.reason}`;
  }
}

export function renderEvents(events: readonly BodyEvent[]): string {
  const relevant = relevantEvents(events);
  if (relevant.length === 0) return "";
  // Damage ticks come in bursts; fold runs of them into one line.
  const folded: string[] = [];
  let damage: { hits: number; total: number; health: number } | null = null;
  const flush = (): void => {
    if (!damage) return;
    folded.push(damage.hits === 1 ? `took ${num(damage.total)} damage, health ${num(damage.health)}/20` : `took ${num(damage.total)} damage in ${damage.hits} hits, health ${num(damage.health)}/20`);
    damage = null;
  };
  for (const e of relevant) {
    if (e.type === "damage") {
      damage = damage ? { hits: damage.hits + 1, total: damage.total + e.amount, health: e.health } : { hits: 1, total: e.amount, health: e.health };
      continue;
    }
    flush();
    folded.push(eventLine(e));
  }
  flush();
  const shown = folded.length > MAX_EVENTS ? [`(${folded.length - MAX_EVENTS} earlier events left out)`, ...folded.slice(-MAX_EVENTS)] : folded;
  return `Events since the last result:\n${shown.map((line) => `  - ${line}`).join("\n")}`;
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}... (${text.length - max} more characters)` : text;
}

function json(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

/** What to weigh after a death; shown with the result that reports it. */
export const DEATH_HINT =
  "After a death: a fresh start of the task, as at its very beginning (6e, the owner's word). Go on with the task from the respawn and what you carry now: plan it again (update_plan, the first steps from what you carry and what is near) and do it as at the start; the steps made for what you had do not hold now. What the bot carried lies at the death spot for five minutes, then it is gone (in lava it burned at once); the observation keeps the clock and says whether it burned. Fetch it only when it lies near and the way is safe (helpers.pickUpAround(spot)), coming at what killed the bot another way: it is worth no long way and no risk; else rebuild what the task needs, or take spares from your base. In or by a nether fortress what lies there is lost: do not go back for it; come back only with the full set (armour, a sword, a pickaxe, a shield, food). A death is no reason to give up while the task's time is left.";

/** A death in one dimension and a respawn in another: the items are out of reach unless a portal is near. */
export const OTHER_DIMENSION_DEATH_HINT =
  "After a death in another dimension: a fresh start of the task, as at its very beginning (6e, the owner's word), here where the bot respawned: plan the task again from what you carry now (update_plan) and do it as at the start. What it carried lies over there for five minutes (the observation keeps the clock). Going back for it is only worth it when a portal to that dimension is close to the respawn point and you go armed and armoured as when you died (what killed you is still there); otherwise rebuild what the task needs from here, or take spares from your base. A death is no reason to give up while the task's time is left.";

/** The hint for the deaths among these events; the plain one when nothing says where the bot respawned. */
export function deathHint(events: readonly BodyEvent[]): string {
  const deathAt = events.findIndex((e) => e.type === "death");
  const died = events[deathAt];
  const respawn = events.slice(deathAt + 1).find((e) => e.type === "respawn");
  if (died?.type === "death" && respawn?.type === "respawn" && respawn.dimension !== died.dimension) return OTHER_DIMENSION_DEATH_HINT;
  return DEATH_HINT;
}

/** Hints that tell a small model what a status means for its next move. */
const STATUS_HINT: Record<ProgramResult["status"], string> = {
  ok: "",
  error: "",
  timeout: "The program hit its time limit and was stopped. Split the work into shorter programs, or pass a larger timeout_seconds (at most 600).",
  interrupted:
    "Your program was stopped from outside, usually by a reflex that dealt with a danger (see the events). The program itself was not wrong: look at the situation and run the remaining part again."
};

/**
 * 10k, the owner's word (2026-11-25): the wake-up after the standstill watch cut a program (src/body/standstill.ts): the
 * bot stood outside any wait of its own. The first time at a place: decide afresh; the same call again at the same
 * place within minutes: said plainly, not as it was.
 */
export function standstillHint(s: NonNullable<ProgramResult["standstill"]>): string {
  const calls = s.calls.length > 0 ? s.calls.map((c) => `mc.${c}`).join(" and ") : "the program";
  if (s.again) {
    return `Woken again: ${calls} stood still at this place ${s.again.times + 1} times within ${s.again.minutesAgo} min. Do not run it here again as it was: change something first (dig or build the way free, walk somewhere else, or do another step), then go on.`;
  }
  return `Woken by the standstill watch: the bot stood still ${s.seconds} s in ${calls} with no wait of its own (mc.wait, a smelt, cooking, the cage's farming are never cut). Standing about makes no sense: decide afresh from the situation below. A blocked way: dig or build it (mc.mine, mc.pillar, mc.bridge) or take another; or do another step first. The same call again only if something changed.`;
}

export interface ResultExtras {
  events: readonly BodyEvent[];
  /** The plan's progress line. */
  plan?: string;
  /** Known places near the bot, from memory. */
  places?: string;
}

export function renderProgramResult(result: ProgramResult, extra: ResultExtras): string {
  const lines: string[] = [];
  lines.push(`status: ${result.status} after ${(result.durationMs / 1000).toFixed(1)} s`);
  if (result.error) {
    const where = result.error.line !== undefined ? ` at line ${result.error.line}` : "";
    lines.push(`error: ${result.error.code}${where}: ${result.error.message}`);
    if (result.error.data && Object.keys(result.error.data).length > 0) {
      lines.push(`error data: ${clip(json(result.error.data), 400)}`);
    }
  }
  // Only a reflex gets the reflex hint; a program the harness stopped at the end of a run gets none.
  const byReflex = result.status !== "interrupted" || /reflex/.test(result.error?.message ?? "");
  // 10k: a program the standstill watch cut gets the wake-up, not the reflex's hint (its last line may name a reflex).
  const hint = result.death ? deathHint(extra.events.length > 0 ? extra.events : result.events) : result.standstill ? standstillHint(result.standstill) : byReflex ? STATUS_HINT[result.status] : "";
  if (hint) lines.push(hint);
  if (result.value !== undefined) {
    lines.push(`returned: ${clip(json(result.value), MAX_VALUE_CHARS)}`);
  }
  if (result.logs.length > 0) {
    const shown = result.logs.slice(-MAX_LOG_LINES);
    lines.push(`logs (${result.logs.length}${shown.length < result.logs.length ? `, last ${shown.length} shown` : ""}):`);
    for (const line of shown) lines.push(`  ${clip(line, MAX_LOG_LINE)}`);
  }
  const events = renderEvents(extra.events);
  if (events) lines.push(events);
  if (!result.death && extra.events.some((e) => e.type === "death")) lines.push(deathHint(extra.events));
  if (extra.plan) lines.push(extra.plan);
  lines.push("", "Now:", renderObservation(result.observation, extra.places));
  return lines.join("\n");
}

/** A rough token count for text: about four characters per token. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
