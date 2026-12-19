/**
 * Which goals are about a building or a settlement (the merge of the Windows rounds, the owner's
 * word of 2026-11-21): the build tools (BRAIN_BUILD=auto) and the packs "building" and
 * "settlement" are for a house, a hut, a cabin, a tower, a castle, a structure of the build
 * library or a .schem, a settlement or a village, and never for the small things a survival run
 * builds: a Nether portal, a shelter, a blaze cage, a stand, a pillar, a bridge, a beacon, a farm,
 * a crafting table, a furnace, a door, tools or gear. Before this, any "build" offered the build
 * tools, and the line's director writes milestones such as "Build and light a Nether portal" and
 * "Build a protected blaze cage at the spawner" (all of the line's runs, goals.test.ts).
 *
 * Two ways a goal is one:
 * - it names the building side itself: a settlement, a homestead, the build library, pipeline or
 *   planner, a schematic or .schem, the build tools' own names, a work package;
 * - a verb of building ("build", "construct", "design" ...) has a building as its object:
 *   the words after the verb up to the first preposition, conjunction or punctuation ("Build a
 *   small house next to the portal": "a small house"; "Build a protected stand at the spawner":
 *   "a protected stand", no building; "Build and light a Nether portal": nothing).
 *
 * The words are English alone (en1, docs/phases/en1.md): they are the net under the task router's
 * model (src/brain/router.ts), which reads a task in any language.
 */

/** Words that name the building side wherever they stand. */
const SETTLEMENT_WORDS = new Set(["settlement", "settlements", "hamlet", "hamlets", "homestead", "homesteads", "work_package", "work_packages", "take_package", "plan_settlement"]);
const SETTLEMENT_PAIRS = new Set(["work_package", "work_packages", "build_planner", "planner_s_packages", "planner_s_package", "village_layout"]);
const BUILDING_WORDS = new Set(["schematic", "schematics", "schem", "build_structure", "design_structure", "wait_build", "build_status"]);
const BUILDING_PAIRS = new Set(["build_library", "build_pipeline", "build_tools"]);

/** Verbs whose object may be a building. */
const VERBS = new Set(["build", "builds", "built", "building", "rebuild", "construct", "constructs", "constructed", "erect", "design", "designs", "plan"]);
/**
 * site5: verbs of taking a building down ("Tear down the hut you built"): build_take_down is a build
 * tool. Its object is a building, never a settlement's planning: "tear down the village" gets the build tools only.
 */
const TAKE_DOWN_VERBS = new Set(["tear", "tears", "demolish", "demolishes", "dismantle", "dismantles", "raze"]);
/**
 * site5c (Toby's wall, 2026-12-11: "tear down the wall you built", said in German, went without the build tools): what is taken
 * down may be any structure the agent built, a wall too; a wall built is still no building ("a wall against the lava").
 */
const TAKEN_DOWN = new Set(["wall", "walls", "structure", "structures"]);
/**
 * A building as the object of such a verb. Not "wall" (a cobblestone wall against lava), "base",
 * "fortress" or "structure" (a director's "protective structure" at a spawner): a structure counts
 * only by its name in quotes, "the structure \"hut\"" (NAMED_STRUCTURE).
 */
const BUILDINGS = new Set(["house", "houses", "hut", "huts", "cabin", "cabins", "cottage", "cottages", "castle", "castles", "tower", "towers", "watchtower", "watchtowers", "building", "buildings", "home", "barn", "barns", "mansion", "manor", "villa", "church", "chapel", "temple", "palace"]);
/** Settlements as the object of such a verb ("Build a village"; "Find a village" is no building task). */
const SETTLEMENTS = new Set(["village", "villages", "town", "towns", "city", "cities"]);
/** ct2: words that make a settlement a town in districts, and the town tools' own names. */
const DISTRICT_WORDS = new Set(["district", "districts", "quarter", "quarters", "borough", "boroughs", "city", "cities"]);
const TOWN_WORDS = new Set(["plan_town", "plan_district", "message_manager", "site_manager", "site_managers"]);
/** The most buildings one settlement is planned with: what one answer of the planner carries (the pipeline's DISTRICT_PLOTS). */
export const SETTLEMENT_BUILDINGS = 40;
/** Where the object ends. */
const STOPS = new Set([
  "and", "or", "then", "to", "of", "at", "in", "into", "on", "onto", "near", "next", "beside", "by", "from", "for", "with", "without", "around", "under", "over", "above", "below", "toward", "towards", "until", "inside", "outside", "behind", "before", "after", "using", "that", "which", "so"
]);
/** "building" or "tower" that is no building: building blocks, a tower of dirt (pillaring up). */
const NOT_AFTER_BUILDING = new Set(["block", "blocks", "supplies", "supply", "material", "materials", "tools", "tool", "gear", "kit"]);
/** A structure named in quotes, as the build library's are: the structure "hut". */
const NAMED_STRUCTURE = /\bstructures?\s+["“„'][a-z0-9_ -]{1,40}["”']/i;
/** The End: its towers are the dragon's obsidian pillars. */
const END_WORDS = /\b(dragon|crystals?|end[ _]stone|end_crystal|the end|obsidian pillars?)/i;

/** The goal's words with clause marks kept as "|" (a comma, a full stop, a colon ends an object). */
function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, "_")
    .replace(/[.,;:!?()[\]{}"“”„]/g, " | ")
    .split(/[^a-z0-9_|]+/)
    .filter(Boolean);
}

function pairs(words: string[]): Set<string> {
  const out = new Set<string>(words);
  for (let i = 0; i + 1 < words.length; i++) {
    out.add(`${words[i]}_${words[i + 1]}`);
    if (i + 2 < words.length) out.add(`${words[i]}_${words[i + 1]}_${words[i + 2]}`);
  }
  return out;
}

/** What begins a verb's object after a place: "a", "an", a number ("build here 5 houses"). */
const ARTICLES = new Set(["a", "an", "one", "two", "three", "four", "five", "six", "seven", "eight"]);

/**
 * The object of a verb whose place comes first (the owner's task of 2026-11-29: "build at your
 * current location a fishing village with 5 buildings", which got no build tools: the object was
 * looked for up to the first preposition, and the first word was one). Only an object that begins
 * with an article or a number counts, within three words of it, in the same clause: "build near
 * the village a shelter" names a village as the place and builds no building.
 */
function objectAfterPlace(words: string[], from: number, endContext: boolean): "building" | "settlement" | null {
  for (let j = from + 1; j < Math.min(words.length, from + 10); j++) {
    const w = words[j];
    if (w === "|") return null;
    if (!ARTICLES.has(w) && !/^\d+$/.test(w)) continue;
    for (let k = j + 1; k < Math.min(words.length, j + 4); k++) {
      const noun = words[k];
      if (noun === "|" || STOPS.has(noun)) break;
      if (SETTLEMENTS.has(noun)) return "settlement";
      if (!BUILDINGS.has(noun)) continue;
      const next = words[k + 1] ?? "";
      if ((noun === "building" || noun === "buildings") && NOT_AFTER_BUILDING.has(next)) break;
      if ((noun === "tower" || noun === "towers") && (endContext || next === "of" || next === "up")) break;
      return "building";
    }
  }
  return null;
}

/** The kind of the first building a verb of building has as its object, if any. */
function objectOfBuilding(words: string[], endContext: boolean): "building" | "settlement" | null {
  for (let i = 0; i < words.length; i++) {
    const down = TAKE_DOWN_VERBS.has(words[i]);
    if (!VERBS.has(words[i]) && !down) continue;
    for (let j = i + 1; j < Math.min(words.length, i + 8); j++) {
      const w = words[j];
      if (w === "|") break;
      if (STOPS.has(w)) {
        // The place before the object: "build at your current location a fishing village".
        if (j === i + 1) {
          const late = objectAfterPlace(words, j, endContext);
          if (late) return down ? "building" : late;
        }
        break;
      }
      if (SETTLEMENTS.has(w)) return down ? "building" : "settlement";
      if (down && TAKEN_DOWN.has(w)) return "building";
      if (!BUILDINGS.has(w)) continue;
      const next = words[j + 1] ?? "";
      if ((w === "building" || w === "buildings") && NOT_AFTER_BUILDING.has(next)) break;
      if ((w === "tower" || w === "towers") && (endContext || next === "of" || next === "up")) break;
      return "building";
    }
  }
  return null;
}

/** A goal about a settlement: a settlement, a homestead, the planner's work packages, or a village built. */
export function isSettlementGoal(goal: string): boolean {
  const words = tokens(goal);
  const all = pairs(words.filter((w) => w !== "|"));
  if ([...SETTLEMENT_WORDS].some((w) => all.has(w)) || [...SETTLEMENT_PAIRS].some((w) => all.has(w))) return true;
  return objectOfBuilding(words, END_WORDS.test(goal)) === "settlement";
}

/**
 * ct2: a goal about a town in districts (the rules behind the router's group `town`): it names a
 * site manager, a town's id or the town tools; or it is a settlement's goal that names districts or
 * a city, or asks for more buildings than one settlement is planned with. A village of five houses
 * is none: it is one settlement, planned in one answer.
 */
export function isTownGoal(goal: string): boolean {
  const words = tokens(goal);
  const all = pairs(words.filter((w) => w !== "|"));
  if (/\btown_[a-z0-9]{6,}\b/i.test(goal) || [...TOWN_WORDS].some((w) => all.has(w))) return true;
  if (!isSettlementGoal(goal)) return false;
  if ([...DISTRICT_WORDS].some((w) => all.has(w))) return true;
  const counts = [...goal.matchAll(/(\d[\d.,]*)\s+(?:[a-z-]+\s+){0,2}(?:buildings?|houses?)\b/gi)].map((m) => Number(m[1]!.replace(/[.,]/g, "")));
  return counts.some((n) => n > SETTLEMENT_BUILDINGS);
}

/**
 * sub5: a site manager's whole task as code writes it (townTools.ts managerGoal: "... build it with your sub-agents ...").
 * Its team's number is the town's (plan_town's builders), never read out of this sentence.
 */
export function isManagerGoal(goal: string): boolean {
  return /^\s*Work as a site manager of the town /.test(goal);
}

/**
 * A goal about a building (a settlement counts): what offers the build tools with BRAIN_BUILD=auto
 * and marks the pack "building".
 */
export function isBuildingGoal(goal: string): boolean {
  if (isSettlementGoal(goal)) return true;
  const words = tokens(goal);
  const all = pairs(words.filter((w) => w !== "|"));
  if ([...BUILDING_WORDS].some((w) => all.has(w)) || [...BUILDING_PAIRS].some((w) => all.has(w)) || NAMED_STRUCTURE.test(goal)) return true;
  return objectOfBuilding(words, END_WORDS.test(goal)) !== null;
}
