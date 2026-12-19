// The owner's rule for the way into the Nether (round 6a): never without the full set. All four pieces
// of armour worn, a golden helmet (piglins leave a player who wears gold alone) and a chestplate,
// leggings and boots of iron or better; a stone or better sword, a pickaxe, a shield, food and a boat of
// overworld wood (mc.boatDown). The Nether kit carries 3 shields (the next one on when one breaks) and 2
// boats: those beyond the one required are named, not refused (the owner, 2026-11-19).
// r1 R190 (server 3): back through its portal at 47.4 min after a death in the Nether, with iron
// boots, one shield and stone tools, no golden helmet, no other armour and no food; piglins shot it
// down at 61.1 min. Pure: the body reads the bot's slots, the brain the observation.
// 7v, the owner's word (2026-11-22): outside the Nether the bot wears an iron helmet, only in the Nether the golden
// one. A golden helmet carried counts for the way in: mc.enterPortal and the body standing in a portal put it on first
// (headGear.ts); only a bot with no golden helmet at all is refused for it.
// 11s, the owner's word (2026-11-27): the golden helmet is out of the gate and need not be made in the overworld. The
// gold found there goes along (the body makes the helmet of 5 ingots or 45 nuggets itself, earlyGear.ts goldHelmetPlan),
// the rest is mined in the Nether of nether gold ore (2 to 6 nuggets a block), the first job there (earlyGear.ts
// netherGoldWords); the overworld's strip mining for it cost tens of minutes a run. A golden helmet carried is still put
// on at the portal (goldCarried, GOLD_AT_PORTAL), the iron one worn outside the Nether.
import type { Bot } from "mineflayer";
import { countMeals, isMeal, roundMeals } from "../core/meals";
import { ironGateOf, ironReserveFor } from "./ironReserve";

/** What is worn and what is carried (worn pieces counted among the items too, as the observation has it). */
export interface KitView {
  worn: { head: string | null; chest: string | null; legs: string | null; feet: string | null };
  items: Record<string, number>;
}

export interface NetherKitCheck {
  /** What refuses the way in: empty when the full set is there. */
  missing: string[];
  /** What the Nether kit carries more of and the bot lacks, named only (3 shields, 2 boats). */
  short: string[];
  /** What to make for each missing part, in a few words. */
  make: string[];
  /** 6n: the meals carried (as the way in counts them), the raw meat and fish (and potatoes) the body cooks, and how many meals short of KIT_FOOD. */
  food: { meals: number; raw: number; short: number };
  /** 7v: the golden helmet carried and not worn (an iron one on the head outside the Nether): the body puts it on at the portal. */
  goldCarried: boolean;
  /** 11s: a golden helmet worn or carried (none refuses nothing: GOLD_WAY says where it comes from). */
  goldHelmet: boolean;
  /** 14s3: the reserve's iron carried (14s4: the ingots) and how much of the gate's (ironGateOf: 16b 10) is short (0: in hand, or no gate). */
  iron: { carried: number; short: number };
  /** 19j2: the gate's meals when they are more than KIT_FOOD (the End run's first way in: netherFirstFood.ts), for the words. */
  foodGate?: number;
}

const SWORD_TIER: Record<string, number> = { wooden_sword: 1, golden_sword: 1, stone_sword: 2, copper_sword: 2, iron_sword: 3, diamond_sword: 4, netherite_sword: 5 };
// The meals the way in counts (meat and fish cooked, bread, fruit...): core/meals.ts since 6n, the list unchanged;
// 8z: by their points (countMeals: a meal 5, a berry 0.4; 20 berries were 20 of the 16 on the line).
export { isMeal };
/** 6l: meat and fish cooked (of the meals), and the raw meat and fish (and potatoes) the body cooks itself. */
const COOKED_MEAT = /^(cooked_(beef|porkchop|mutton|chicken|rabbit|cod|salmon)|baked_potato)$/;
export const RAW_MEAT = /^(beef|porkchop|mutton|chicken|rabbit|cod|salmon|potato)$/;
/** Boats of overworld wood (bamboo rafts too); crimson and warped stems make no boat. */
export const BOAT = /^(oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|pale_oak)_(chest_)?boat$|^bamboo_(chest_)?raft$/;
/** Armour of iron or better for the chest, the legs and the feet (the owner, 2026-11-19). */
const IRON_OR_BETTER = /^(iron|diamond|netherite)_(chestplate|leggings|boots)$/;
/** The three pieces of the set (the head is none of it: 11s): the slot, the piece, what an iron one costs, mc.equip's slot name. */
const BODY_PIECES = [
  { slot: "chest", piece: "chestplate", ingots: 8, equip: "torso" },
  { slot: "legs", piece: "leggings", ingots: 7, equip: "legs" },
  { slot: "feet", piece: "boots", ingots: 4, equip: "feet" }
] as const;

/**
 * Meals the kit needs (the owner, 2026-11-20: at least 32, meat cooked; 4 left it hungry in the Nether). 6o, the
 * owner (2026-11-21): down to 16 first, and food got in the Nether again if need be (hoglins in the crimson
 * forests: the pack "nether"); a fortress trip with the cage eats some 10 to 15 (docs/phases/6o.md).
 */
export const KIT_FOOD = 16;
/** Shields and boats the way in requires (the owner: one each), and what the Nether kit carries (3 and 2). */
export const KIT_SHIELDS_REQUIRED = 1;
export const KIT_SHIELDS = 3;
export const KIT_BOATS_REQUIRED = 1;
export const KIT_BOATS = 2;
/**
 * 6n: mc.gatherFood's target: a stock for the Nether and a margin for what the bot eats between the gathering at
 * the surface and the portal (the way down, the cast; docs/phases/6n.md has the measurement). 6o made it the gate's
 * 16 and the margin, 24. The owner, 2026-11-22: once it is at the gathering, more in one go, 32 and the margin, 40;
 * the gate stays 16. The rods and the pearls are got in one visit now (7t), and the traces' Nether use was 2 to 6.4
 * hunger points a minute (z1i-open-s8 105 min 2.2, z1o-open-s7 18.6 min 6.4 with the cage's fire): a visit of an
 * hour wants some 20 to 40 meals, so the stock, then a lone hoglin's porkchops (netherFood) cooked over the kit's
 * fire (KIT_COOK_*). The owner, 2026-11-22: at the first gathering straight to 64: the bot will need about
 * that over the whole run (the Nether's rods and pearls in one visit, the way to the stronghold, the End, where no food
 * is got), the 24 more take little longer once it is at it, and they save a trip back up later. So 56 and the margin.
 */
export const GATHER_STOCK = 56;
export const FOOD_MARGIN = 8;
export const GATHER_MEALS = GATHER_STOCK + FOOD_MARGIN;
/**
 * The owner, 2026-11-22: a furnace (or the stone for one) belongs to the kit, to cook in the Nether (a hoglin's
 * porkchops: gatherFood.ts netherFood). Nether wood does not burn, so coal goes with it. Advised (the kit's short
 * list, said at the portal and in the refusal), not a gate: 8 cobblestone or blackstone make a furnace anywhere.
 */
export const KIT_COOK_STONE = 8;
export const KIT_COOK_COAL = 2;
const COOK_STATION = /^(furnace|smoker)$/;
const COOK_STONE = /^(cobblestone|cobbled_deepslate|blackstone)$/;
/** The kit's extras in words, for the refusal and the portal line. */
export const KIT_EXTRAS = `${KIT_SHIELDS} shields, ${KIT_BOATS} boats and a cooking fire's makings (a furnace or ${KIT_COOK_STONE} cobblestone, and ${KIT_COOK_COAL} coal or more)`;
/**
 * 19j (netherOut.ts foodAheadNow, kitAheadOf): what going back to the work left in the Nether wants carried in: the number,
 * its words (said beside the gate's food), and whether the gate wants it too (foodAheadKnobs.gate, off: the owner's word of
 * 6o, 16, stays the gate). Given, not read here: netherOut.ts reads this file's KIT_FOOD as it loads.
 */
export interface KitFoodAhead {
  need: number;
  words: string;
  gate: boolean;
}

/**
 * 6n: the words that send the bot for its food in one go (the refusal, the PORTAL, NETHER KIT and KIT lines). 19j2: `gate`, the
 * gate's meals now (netherFirstFood.ts: 40 on the End run's first way in), said so.
 */
export function gatherCall(gate: number = KIT_FOOD): string {
  return `mc.gatherFood() in one program of timeout_seconds 600, by day: it climbs to the surface itself if you are below ground, hunts outward over ground not hunted yet, cooks the meat and stops at ${GATHER_MEALS} meals (a stock for the whole run: the Nether's rods and pearls in one visit, the stronghold and the End, where no food is got); the gate itself is ${gate}${gate > KIT_FOOD ? ` on the first way into the Nether in a run for the dragon (${KIT_FOOD} on the later ones)` : ""}`;
}
export const GATHER_CALL = gatherCall();

/** 19j2: `foodGate`, the meals the gate wants now (netherFirstFood.ts netherFoodGateOf: 40 on the End run's first way in, else KIT_FOOD). */
export function netherKitCheck(view: KitView, ahead: KitFoodAhead | null = null, foodGate: number = KIT_FOOD): NetherKitCheck {
  const items = view.items;
  const count = (test: (name: string) => boolean): number => Object.entries(items).reduce((n, [name, c]) => n + (test(name) ? c : 0), 0);
  const sword = Object.keys(items).reduce((best, n) => Math.max(best, SWORD_TIER[n] ?? 0), 0);
  const swordName = Object.keys(items).sort((a, b) => (SWORD_TIER[b] ?? 0) - (SWORD_TIER[a] ?? 0)).find((n) => SWORD_TIER[n]);
  const pickaxes = count((n) => n.endsWith("_pickaxe"));
  const shields = count((n) => n === "shield");
  const food = countMeals(items);
  const boats = count((n) => BOAT.test(n));
  const missing: string[] = [];
  const make: string[] = [];
  // 7v: a golden helmet carried goes on at the portal. 11s: none refuses nothing (it is made in the Nether: GOLD_WAY).
  const goldCarried = view.worn.head !== "golden_helmet" && (items.golden_helmet ?? 0) > 0;
  for (const { slot, piece, ingots, equip } of BODY_PIECES) {
    const worn = view.worn[slot];
    if (worn && IRON_OR_BETTER.test(worn)) continue;
    // One of iron or better in the inventory, besides what is worn there.
    const carried = Object.keys(items).find((n) => IRON_OR_BETTER.test(n) && n.endsWith(`_${piece}`) && (items[n] ?? 0) - (worn === n ? 1 : 0) > 0);
    missing.push(carried ? `the ${carried} carried, not worn` : worn ? `only ${/^[aeiou]/.test(worn) ? "an" : "a"} ${worn} on the ${slot}` : `no ${piece}`);
    make.push(carried ? `put it on: mc.equip("${carried}", "${equip}")` : `iron ${piece} from ${ingots} iron ingots, worn`);
  }
  if (sword < 2) {
    missing.push(swordName ? `only a ${swordName}` : "no sword");
    make.push("a stone sword or better (2 cobblestone or blackstone and 1 stick)");
  }
  if (pickaxes === 0) {
    missing.push("no pickaxe");
    make.push("a pickaxe (a stone one: 3 cobblestone and 2 sticks)");
  }
  if (shields < KIT_SHIELDS_REQUIRED) {
    missing.push("no shield");
    make.push("a shield (6 planks and 1 iron ingot)");
  }
  const cooked = count((n) => COOKED_MEAT.test(n));
  const raw = count((n) => RAW_MEAT.test(n));
  // 19j: the gate's food, the owner's 16; the number going back wants only with foodAheadKnobs.gate (off). 19j2: `foodGate`, 40
  // on the End run's first way in (the owner's word of 2026-12-04).
  const want = ahead?.gate ? Math.max(foodGate, ahead.need) : foodGate;
  if (food < want) {
    // 6l: how many of them are cooked meat, and the raw meat carried (the body cooks it: cook.ts).
    const rawSaid = raw > 0 ? `${raw} raw meat or fish carried` : "";
    missing.push(food === 0 ? `no food${rawSaid ? ` (${rawSaid})` : ""}` : `only ${food} of ${want} food (${cooked} of it cooked meat${rawSaid ? `; ${rawSaid}` : ""})`);
    // 19j: what going back to the work left in the Nether wants, beside the gate's.
    const aheadSaid = ahead && food < ahead.need ? `; ${ahead.words}` : "";
    // 6j: the body cooks carried raw meat itself (cook.ts); the observation's COOKING line says how it goes.
    // 6n: what the raw does not cover is got in one go at the surface (mc.gatherFood), not a piece at a time.
    make.push(
      raw >= want - food
        ? `food, ${want} or more: the body cooks the ${raw} raw you carry itself while you wait (mc.wait) or stay in one place, with fuel and a smoker or furnace (or 8 cobblestone): about ${Math.ceil((raw * 5 + 15) / 10) * 10} s in a smoker, ${Math.ceil((raw * 10 + 15) / 10) * 10} s in a furnace${aheadSaid}`
        : `food, ${want} or more, all of it in one go before you go down (not a piece at a time between trips to the portal): ${gatherCall(foodGate)}${raw > 0 ? `; the ${raw} raw you carry counts, cooked` : ""}${aheadSaid}`
    );
  }
  if (boats < KIT_BOATS_REQUIRED) {
    missing.push("no boat");
    make.push("a boat of overworld wood (5 planks: oak, spruce, birch and the like; crimson and warped make none)");
  }
  // 14s3, the owner's word (2026-11-30): the model may craft what it decides, but the reserve's iron for new pickaxes is
  // in hand before the Nether (ironBudget.ts IRON_RESERVE); short of it, more is mined first (the strip mine's 14s2 floor
  // mines the kit's and the reserve's iron). 14s4, the owner's word ("Yes, only ingots"): ingots only, raw iron makes nothing
  // in the Nether; the raw iron carried is smelted (the cook watcher does it between programs, 14s), else mined and smelted.
  // 16b, the owner's word (2026-12-01): the reserve 10, the 2 more for a new sword (ironReserve.ts); the words say so.
  // iron1, the owner's word (2026-12-16, docs/phases/iron1.md): no gate of iron at the portal any more ("no gate at the
  // nether portal any more"): ironGateOf is 0 (iron1Knobs.noGate), so none of this is said or refused, the step out of a portal
  // (out_of_portal) and the PORTAL line have no iron, and iron.short is 0; the reserve is topped up once before the lava search
  // instead (ironTopUp.ts) and the bot goes in with what is left. The knob off: 14s3's gate as before.
  const ingots = items.iron_ingot ?? 0;
  const gate = ironGateOf();
  const ironShort = Math.max(0, gate - ingots);
  if (ironShort > 0) {
    const forWhat = ironReserveFor();
    missing.push(ingots === 0 ? `no iron ingots for ${forWhat}` : `only ${ingots} of ${gate} iron ingots for ${forWhat}`);
    make.push(
      (items.raw_iron ?? 0) >= ironShort
        ? `${gate} iron ingots for ${forWhat}: smelt the raw iron carried, mc.smelt("raw_iron", ${ironShort})`
        : `${gate} iron ingots for ${forWhat}: mine it, mc.stripMine({ want: { iron: ${ironShort} } }), then smelt it, mc.smelt("raw_iron", ${ironShort})`
    );
  }
  const short: string[] = [];
  if (shields >= KIT_SHIELDS_REQUIRED && shields < KIT_SHIELDS) short.push(`${shields} shield${shields === 1 ? "" : "s"} of the kit's ${KIT_SHIELDS}`);
  if (boats >= KIT_BOATS_REQUIRED && boats < KIT_BOATS) short.push(`${boats} boat${boats === 1 ? "" : "s"} of the kit's ${KIT_BOATS}`);
  // The owner, 2026-11-22: the cooking fire's makings (KIT_COOK_*), advised.
  const station = count((n) => COOK_STATION.test(n)) > 0 || count((n) => COOK_STONE.test(n)) >= KIT_COOK_STONE;
  const coal = count((n) => n === "coal" || n === "charcoal");
  const fire = [station ? "" : `no furnace (nor ${KIT_COOK_STONE} cobblestone for one)`, coal >= KIT_COOK_COAL ? "" : `${coal === 0 ? "no" : `only ${coal}`} coal for its fire (Nether wood does not burn)`].filter(Boolean);
  if (fire.length) short.push(fire.join(" and "));
  return { missing, short, make, food: { meals: food, raw, short: Math.max(0, roundMeals(want - food)) }, goldCarried, goldHelmet: goldCarried || view.worn.head === "golden_helmet", iron: { carried: ingots, short: ironShort }, ...(foodGate > KIT_FOOD ? { foodGate } : {}) };
}

/** The bot's own slots: armour 5 to 8, the off hand 45, the rest. */
export function kitViewOf(bot: Bot): KitView {
  const slot = (i: number): string | null => bot.inventory.slots[i]?.name ?? null;
  const items: Record<string, number> = {};
  for (const item of bot.inventory.slots) if (item) items[item.name] = (items[item.name] ?? 0) + item.count;
  return { worn: { head: slot(5), chest: slot(6), legs: slot(7), feet: slot(8) }, items };
}

/** The set in words, for the refusal and the lines. 19j2: `gate`, the gate's meals now (40 on the End run's first way in). */
export function fullNetherSet(gate: number = KIT_FOOD): string {
  return `an iron (or better) chestplate, leggings and boots worn, a stone or better sword, a pickaxe, a shield, ${gate} food (meat cooked${gate > KIT_FOOD ? `; on the first way in of a run for the dragon, ${KIT_FOOD} on the later ones` : ""}) and a boat`;
}
export const FULL_NETHER_SET = fullNetherSet();

/**
 * 11s, the owner's word (2026-11-27): the golden helmet's way, for the refusal and the PORTAL line without one: none is
 * needed for the way in, the gold carried goes along and the rest is the Nether's.
 */
export const GOLD_WAY = "No golden helmet is needed for the way in: the gold you carry goes along, the rest comes from nether_gold_ore in the Nether, the first job there; do not mine for gold for it here.";

/** 7v: the words for a golden helmet carried, not worn, at the portal (the PORTAL line). */
export const GOLD_AT_PORTAL = "the golden helmet carried goes on by itself at the portal; outside the Nether the body wears the iron one";

/** The refusal's words: what is missing, what to make, what the kit carries more of. */
export function kitRefusal(check: NetherKitCheck): string {
  const list = (parts: string[]): string => (parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`);
  return `not into the Nether without the full set (${fullNetherSet(check.foodGate)}): ${list(check.missing)}. Make first: ${check.make.join("; ")}.${check.goldHelmet ? "" : ` ${GOLD_WAY}`}${check.short.length ? ` The Nether kit also carries ${KIT_EXTRAS}; you have ${list(check.short)}.` : ""}`;
}
