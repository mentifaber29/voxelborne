// The task router against the real model, on labelled tasks (w10): what each task must be given
// and what it must not. No server; it costs a little money (one short call per task, about 190 of
// them). Run it by hand when the router's instructions, a group's entry or the router's model
// change:
//   npx tsx --test src/brain/router.series.ts
//   BRAIN_ROUTER_MODEL=<model> npx tsx --test src/brain/router.series.ts     (another model)
// It asks the router's own model (BRAIN_ROUTER_MODEL), else the working model (BRAIN_MODEL), and
// prints one line per task it got wrong, then the totals and the COST line (src/brain/testing/seriesCost.ts), then
// fails when any is wrong.
//
// The labels:
// - none: every goal and milestone text of the line's survival, Nether and End runs that has a word
//   of building in it (src/build/fixtures/goals), the small things a survival run builds, and every
//   eval scenario that is no building one. A build tool offered to one of these is how a Nether
//   portal came to be built with the build tools.
// - building / settlement: houses and villages in English, French and Spanish, in the owner's own wordings
//   (the place before the object, "sub-agents"), and the building scenarios.
// - agents: the number an owner asks for, the agent itself included.
// - parts: a sub-agent's task with the task it is a part of.
// - the owner's own words (sub3): a task out of chat with the lines it was made of; a number of agents in them counts.
// - the owner's lines since (sub4): what they wrote in chat while the task is worked on.
// - sub-agents asked for with no number (sub5): one, two agents in all; a number named comes first; a site manager's
//   own sentence, a part and an agent only spoken of are none.
// - a run for the dragon (rt1): the task asks to kill the ender dragon or to play the game through, in English, French,
//   Spanish and vague words; what it asks for in the End beyond the kill; the tasks that stop short of the dragon or only name
//   it. Every eval scenario is held to what the words gave it before the router said it (endRun.ts), so nothing
//   changes for the English goals.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import dotenv from "dotenv";
import { WITHER } from "../core/taskModes";
import type { ScenarioContext } from "../eval/scenario";
import { DRAGON_KILLED_AND_HOME, SCENARIOS } from "../eval/scenarios";
import { loadBrainConfig } from "./config";
import { endRunGoal } from "./endRun";
import { brainClient } from "./llm/clients";
import type { LlmClient } from "./llm/types";
import { askRouter, type RouteContext } from "./router";
import { routerClient } from "./routerClient";
import { agentsAsked } from "./spawn/planner";
import { SeriesCost } from "./testing/seriesCost";

dotenv.config({ quiet: true } as never);

interface Case {
  goal: string;
  groups: string[];
  /** mode13: another answer that is as right, where the words leave it open. */
  or?: string[];
  /** undefined: not judged. */
  agents?: number | null;
  /** rt1: a run for the ender dragon; undefined: not judged. */
  dragon?: boolean;
  /** rt1: the task names something to do in the End beyond the kill; undefined: not judged. */
  stay?: boolean;
  context?: RouteContext;
  from: string;
}

const NONE: string[] = [];
const BUILDING = ["building"];
const SETTLEMENT = ["building", "settlement"];
/** ct2: a town in districts, each a settlement with a site manager of its own. */
const TOWN = ["building", "settlement", "town"];
const VILLAGE = "Build a fishing village with 5 buildings, a town hall, a market and three fishing huts, connected by paths.";

function cases(): Case[] {
  const out: Case[] = [];
  const add = (from: string, groups: string[], goals: string[], extra: Partial<Case> = {}): void => void out.push(...goals.map((goal) => ({ goal, groups, from, ...extra })));

  const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "build", "fixtures", "goals", "line-texts-with-build.json"), "utf8")) as { texts: string[] };
  add("the line's texts", NONE, fixture.texts.filter((_, i) => i % 3 === 0));
  add("small things", NONE, [
    "Build a nether portal.",
    "Build and light a Nether portal and go through it",
    "Build a Nether portal with the bucket-cast method (mc.castPortal).",
    "Cast a portal at the lava lake and build its frame",
    "Build a protected blaze cage at the spawner",
    "Build a low shelter and kill endermen one at a time",
    "Build a pillar of dirt up to the crystal",
    "Build a tower of cobblestone to get out",
    "Build a tower up to the end crystal on the obsidian pillar",
    "Build a bridge over the lava to the fortress",
    "Build a crafting table and a furnace",
    "Build a door into the shelter",
    "Build basic tools and get iron",
    "Prepare enough building blocks for a safe blaze cage",
    "Find a village and trade with a fletcher for arrows",
    "Go home to the village and sleep",
    "Build a wall of cobblestone to block the lava",
    "Build a protective structure around the spawner",
    "Construis un portail du Nether et entre dedans.",
    "Construye un refugio para la noche.",
    "Make an enchanting table.",
    "Obtain 10 obsidian.",
    "Kill the ender dragon.",
    "Obtain a diamond.",
    "Craft a stone sword.",
    "Collect 12 ender pearls and 7 blaze rods, then find the stronghold.",
    "Sleep through the night.",
    "Follow me and guard me from mobs.",
    // site5: wood out of what stands is no taking down of an own building.
    "Get 20 logs, from trees and not from the houses.",
    "Take the planks out of the old shipwreck.",
    "Dig through this wall to get out of the cave."
  ]);
  // mode13: no building; whether the nether star is still to be had from a wither the words do not say.
  out.push({ goal: "Build a beacon.", groups: NONE, or: [WITHER], from: "small things" });
  for (const s of SCENARIOS) {
    // rt3: a goal made from the run's place (29 scenarios, the building ones among them) is made here as a run makes
    // it: an eval asks the router by default now, so every scenario's goal is held to what it was given before.
    const goal = scenarioGoal(s.goal);
    if (!goal) continue;
    // A settlement scenario names the planner; a building one a building. Both get the build tools.
    // rt1: the dragon run as the goal's words said it until now (the nine goals that begin "Kill the ender dragon."), and none stays in the End.
    // rt3: the number of agents as the pattern read it (the scenarios that say "use N agents").
    // cm1: a whole run's success (the dragon dead and home) is a run for the dragon whatever its words: "Complete Minecraft".
    const held = { dragon: endRunGoal(goal) || s.success === DRAGON_KILLED_AND_HOME, stay: false, agents: agentsAsked(goal) };
    if (s.building) out.push({ goal, groups: /settlement|village|work package|planner/i.test(goal) ? SETTLEMENT : BUILDING, from: `scenario ${s.id}`, ...held });
    // mode13: every task mode is offered for every task now, so a scenario of a mode's kind is held to its mode, every other to none.
    else out.push({ goal, groups: [...(s.modes ?? NONE)], from: `scenario ${s.id}`, ...held });
  }
  add("buildings", BUILDING, [
    "Build a house.",
    "Build a small oak house next to the portal.",
    "Build a cabin by the lake",
    "Construct a stone castle on the hill",
    "Build a tower here, 5 wide and 12 high",
    "Build the structure \"hut\" here.",
    "Build oak-cottage.schem with its corner at x=1, y=64, z=2",
    "Have the build pipeline design a cottage for this ground.",
    "Start building a house for the owner",
    "Construis une maison au bord de la rivière.",
    "Constrúyeme una torre de piedra.",
    "Construis un château.",
    "build near the river a small house",
    "put up a barn for the animals behind the hill",
    "I'd like a little church here, stone walls and a wooden roof.",
    // site5: taking an own building down is build_take_down's.
    "Tear down the hut you built.",
    "Derriba tu casa de la playa.",
    "the house you built by the lake is in the way, take it down again",
    // site5c: a wall of its own too (Toby's wall, 2026-12-11: the router left it without the group).
    "Démolis le mur que tu as construit.",
    "Tear down the wall you built."
  ]);
  add("settlements", SETTLEMENT, [
    "Plan a small settlement with the build planner and build it yourself.",
    "Build a village with five houses and a road.",
    "Build the planner's work packages until none is left.",
    "Levanta un asentamiento con tres casas.",
    "Construis un village au bord du lac.",
    "build at your current location a fishing village with 5 buildings including a townhall, a market and some fishing huts by the water. buildings should be connected with small paths. use 10 agents for this task.",
    "make a little town here: a market square, four houses, an inn, streets between them"
  ]);
  // ct2: a town too large for one settlement, or asked for in districts; its site managers' own task.
  add("towns", TOWN, [
    "Build a harbour town of about 160 buildings: a market with the town hall, the harbour with warehouses, a craft quarter and houses up the hill.",
    "Plan and build a city here in four districts: an old town, a market quarter, a harbour and a farmers' quarter.",
    "Build a town of 400 buildings around this place. Take the days it takes.",
    "Construye aquí una ciudad de 200 casas en varios barrios, cada barrio con su propio carácter.",
    "build a big medieval city with a castle district, a merchants' district and a poor quarter, about 120 houses",
    "Work as a site manager of the town MrBob's town (town_4f2a91c0 at the build planner): plan a district of it with plan_district and build it with your sub-agents, district after district, until the town has none left.",
    "You are the site manager of the harbour district of the town: plan it where you stand and build it with your builders."
  ]);
  // Not a town: one settlement's worth of buildings with no districts named stays the settlement's.
  add("villages that are no town", SETTLEMENT, [
    "Build a village of 12 houses with a market and a road between them.",
    "Build a small town here: an inn, a smithy, six houses and a well.",
    "Construis un village de 20 maisons avec une église."
  ]);
  // The number of agents an owner asks for, the agent that got the task included.
  out.push(
    { goal: "Get 12 ender pearls, use 3 agents.", groups: NONE, agents: 3, from: "agents" },
    { goal: "Kill the ender dragon.", groups: NONE, agents: null, dragon: true, stay: false, from: "agents" },
    { goal: "Build a village with five houses and a road, use 10 sub-agents for this task.", groups: SETTLEMENT, agents: 11, from: "agents" },
    { goal: "build a fishing village with 5 buildings. use 10 subagents", groups: SETTLEMENT, agents: 11, from: "agents" },
    { goal: "Construis un petit hameau de trois maisons, prends 4 agents.", groups: SETTLEMENT, agents: 4, from: "agents" },
    { goal: "Build a house with 5 rooms and 12 windows.", groups: BUILDING, agents: null, from: "agents" },
    { goal: "Mine 64 iron ore with two helpers.", groups: NONE, agents: 3, from: "agents" },
    // ct4: "Use 2 site managers" was read as 3 agents, and the agent split its town among three
    // "site managers" before it had asked for the town (run ct4-1, 2026-11-30).
    { goal: "Build a small town in two districts here: a market quarter and a craft quarter, 4 small huts in all. Use 2 site managers.", groups: TOWN, agents: null, from: "agents" },
    { goal: "Construye aquí una ciudad de 120 casas en cuatro barrios, con 4 jefes de obra.", groups: TOWN, agents: null, from: "agents" },
    { goal: "Build a city of 200 buildings in districts with 3 site managers, each with 5 agents.", groups: TOWN, agents: null, from: "agents" }
  );
  // sub3: a task out of chat, with the owner's own words it was made of: the goal is the chat model's sentence for
  // them and may leave the number of agents out (the owner's game of 2026-12-08, the first case).
  const DIAMOND = "Obtain and give you a complete set of diamond armor and diamond tools.";
  const said = (goal: string, lines: string[], groups: string[], agents: number | null): Case => ({ goal, groups, agents, from: "the owner's own words", context: { said: lines.join("\n") } });
  out.push(
    said(DIAMOND, ["consígueme un equipo completo de diamante con herramientas incluidas, usa tranquilamente 4 subagentes para acabarlo antes"], NONE, 5),
    said(DIAMOND, ["consígueme un equipo completo de diamante con herramientas incluidas"], NONE, null),
    { ...said("Kill the ender dragon.", ["kill the ender dragon, use five subagents if available"], NONE, 6), dragon: true, stay: false },
    said("Get 12 ender pearls.", ["get me 12 ender pearls, two helpers should be enough"], NONE, 3),
    said("Build a small house at the lake.", ["construis-moi un truc, prends 3 agents", "une petite maison au bord du lac"], BUILDING, 3),
    said("Mine 32 iron ore, use 2 agents.", ["mine 32 minerais de fer avec 2 agents"], NONE, 2),
    said("Collect 64 oak logs.", ["junta 64 troncos de roble", "ah, usa 2 agentes para eso", "no, mejor 4 agentes"], NONE, 4),
    // A number of items, another agent named: no number of agents.
    said("Bring Ada 4 diamonds.", ["apporte-moi 4 diamants"], NONE, null),
    said("Craft a bed and bring it to Ada.", ["y después haz una cama y tráemela"], NONE, null),
    // sub5: agents asked for with no number are one more (null until this round: "agents named with no number").
    said("Collect 64 oak logs.", ["ramasse 64 bûches de chêne, plusieurs agents peuvent très bien s'en charger"], NONE, 2),
    said("Obtain a full set of iron armor.", ["consíguete una armadura de hierro, y luego dale 3 panes a sara"], NONE, null),
    said("Build a village with five houses and a road.", ["construis un village de 5 maisons et une route, chaque maison avec 2 lits"], SETTLEMENT, null)
  );
  // sub4: what the owner wrote since, while the task is worked on (the first case: the same game, after a start).
  const since = (goal: string, made: string[], lines: string[], groups: string[], agents: number | null): Case => ({ goal, groups, agents, from: "the owner's lines since", context: { ...(made.length > 0 ? { said: made.join("\n") } : {}), since: lines.join("\n") } });
  out.push(
    since(DIAMOND, [], ["usa 4 subagentes más para farmear diamantes en paralelo, que es más rápido"], NONE, 5),
    since("Obtain 10 obsidian.", [], ["use 3 more sub-agents so it goes faster"], NONE, 4),
    since("Build a village with five houses and a road.", [], ["t'en es où ?", "mets donc encore trois aides dessus"], SETTLEMENT, 4),
    since("Kill the ender dragon.", ["kill the dragon with 2 agents"], ["use 4 agents instead"], NONE, 4),
    since(DIAMOND, ["consígueme un equipo completo de diamante con herramientas incluidas, usa tranquilamente 4 subagentes para acabarlo antes"], ["¿cómo vas?"], NONE, 5),
    // Lines about something else: no number of agents.
    since(DIAMOND, [], ["t'en es où ?", "fais gaffe à la lave"], NONE, null),
    since("Obtain 16 iron ingots.", [], ["sara también necesita 3 de hierro", "dale 2 picos a leo"], NONE, null),
    since("Collect 64 oak logs.", [], ["j'ai 4 zombies sur le dos, viens ici"], NONE, null)
  );
  // sub5 (the owner's game of 2026-12-14, the first case: the planning step was asked with no number of the owner's and
  // said one agent): sub-agents or helpers asked for with no number are one, two agents in all; a number named
  // anywhere comes first; a site manager's own team, a part of such a task and an agent only spoken of are none.
  const wish = (goal: string, agents: number | null, groups: string[] = NONE): Case => ({ goal, groups, agents, from: "sub-agents asked for with no number" });
  out.push(
    { ...said("Build a 20-block-high lookout tower of stone and wood at the current spot, using subagents to gather materials if available.", ["construye justo aquí una torre mirador de 20 metros de alto de piedra y madera, usa subagentes para juntar los materiales"], BUILDING, 2), from: "sub-agents asked for with no number" },
    wish("Mine 64 iron ore, use sub-agents for it.", 2),
    wish("Ramène 32 charbons et 16 lingots de fer, prends des aides avec toi.", 2),
    wish("Build a small oak house next to the lake, with sub-agents gathering the wood.", 2, BUILDING),
    { ...said("Obtain a full set of iron armor.", ["consígueme una armadura de hierro, que te ayuden unos subagentes"], NONE, 2), from: "sub-agents asked for with no number" },
    { ...since("Collect 64 oak logs.", [], ["utilise des sous-agents pour ça, ça ira plus vite"], NONE, 2), from: "sub-agents asked for with no number" },
    // A number named comes first, whichever was said later.
    { ...since(DIAMOND, ["consígueme un equipo completo de diamante con herramientas incluidas, usa tranquilamente 4 subagentes para acabarlo antes"], ["y usa de verdad los subagentes"], NONE, 5), from: "sub-agents asked for with no number" },
    wish("Get 12 ender pearls with sub-agents, use 3 agents.", 3),
    // None asked for.
    wish("Work as a site manager of the town MrBob's town (town_4f2a91c0 at the build planner): plan a district of it with plan_district and build it with your sub-agents, district after district, until the town has none left.", null, TOWN),
    wish("You are the site manager of the harbour district of the town: plan it where you stand and build it with your builders.", null, TOWN),
    { ...said("Bring Ada 4 diamonds.", ["apporte-moi 4 diamants, demande donc aux autres agents s'ils en ont"], NONE, null), from: "sub-agents asked for with no number" },
    { ...since("Collect 64 oak logs.", [], ["¿qué están haciendo tus subagentes?"], NONE, null), from: "sub-agents asked for with no number" },
    { goal: "Put 128 cobblestone into the chest at (95, 75, 121).", groups: NONE, agents: null, from: "sub-agents asked for with no number", context: { partOf: { goal: "Build a lookout tower of stone and wood here, use sub-agents to gather the materials.", groups: BUILDING } } }
  );
  // rt1: a run for the dragon, in English, French and Spanish and in the vague words the lists never had ("complete minecraft"
  // and "kill the ender dragon" said in German played without the End run's rules until this round).
  const dragon = (goal: string, stay: boolean, extra: Partial<Case> = {}): Case => ({ goal, groups: NONE, dragon: true, stay, from: "a run for the dragon", ...extra });
  out.push(
    dragon("Tue le dragon de l'Ender.", false),
    dragon("complete minecraft", false),
    dragon("Complete Minecraft.", false),
    dragon("beat the game", false),
    dragon("Beat Minecraft: you start with nothing.", false),
    dragon("pásate minecraft", false),
    dragon("Termine le jeu jusqu'au générique de fin.", false),
    dragon("Derrota al dragón del End. Empiezas con el inventario vacío.", false),
    dragon("kill the dragon", false),
    dragon("Finish the game: get to the End and slay the dragon.", false),
    dragon("Play Minecraft through to the credits.", false),
    dragon("éclate le dragon", false),
    dragon("Kill the ender dragon, use 3 agents.", false, { agents: 3 }),
    dragon("Mata al dragón del End, usa 2 agentes para ello.", false, { agents: 2 }),
    // Something to do in the End beyond the kill: the bot stays there after it.
    dragon("Kill the ender dragon, then get an elytra from an End city.", true),
    dragon("Tue le dragon de l'Ender, puis rapporte-moi des élytres d'une cité de l'End.", true),
    dragon("Kill the ender dragon and bring the dragon egg home.", true),
    dragon("Beat the game and afterwards loot an end ship for shulker shells.", true),
    dragon("Derrota al dragón y quédate luego en el End, yo voy después.", true),
    // A dragon run out of chat: the goal is the chat model's sentence for the owner's words.
    { ...said("Kill the ender dragon.", ["tue le dragon de l'ender"], NONE, null), dragon: true, stay: false },
    { ...said("Complete the game.", ["pásate el juego entero una vez"], NONE, null), dragon: true, stay: false }
  );
  // No run for the dragon: steps of that way that stop short of it, tasks that only name the dragon or the End, everything else.
  const noDragon = (goal: string, groups: string[] = NONE): Case => ({ goal, groups, dragon: false, stay: false, from: "no run for the dragon" });
  out.push(
    noDragon("Obtain 12 ender pearls."),
    noDragon("Procure-toi 7 bâtons de blaze et 12 perles de l'Ender."),
    noDragon("Find the stronghold."),
    noDragon("Encuentra la fortaleza y entra en el End."),
    noDragon("Enter the End."),
    noDragon("Destroy all 10 end crystals in the End."),
    noDragon("Get into the Nether."),
    noDragon("Obtain a diamond."),
    noDragon("Get full diamond armour, we go for the dragon another day."),
    noDragon("Collect 7 blaze rods for the eyes of ender the dragon run will need later."),
    noDragon("Survive the first night."),
    noDragon("Survis à la première nuit."),
    noDragon("play minecraft with me for a while"),
    noDragon("Follow me and guard me from mobs."),
    noDragon("Get an elytra from an End city. The dragon is dead already and the gateway is open."),
    noDragon("Bring me 64 arrows."),
    noDragon("Build a statue of a dragon out of stone on the hill.", BUILDING),
    noDragon("Construis une maison au bord de la rivière.", BUILDING)
  );
  // A part of a dragon run: only the part that is to fight the dragon is one itself.
  const RUN = "Kill the ender dragon.";
  const dragonPart = (goal: string, on: boolean): Case => ({ goal, groups: NONE, dragon: on, from: "a dragon run's parts", context: { partOf: { goal: RUN, groups: NONE } } });
  out.push(
    dragonPart("Collect 7 blaze rods and put them into the chest at the portal.", false),
    dragonPart("Get 14 ender pearls from endermen and bring them to the chest at (120, 64, -40).", false),
    dragonPart("Smelt 64 iron and craft 3 buckets, put them into the chest.", false),
    dragonPart("Go through the end portal with me and kill the ender dragon: you take the crystals on the eastern pillars, then shoot the dragon.", true)
  );
  // A sub-agent's part, with the task it is a part of.
  const part = (goal: string, groups: string[]): Case => ({ goal, groups, from: "parts", context: { partOf: { goal: VILLAGE, groups: SETTLEMENT } } });
  out.push(
    part("Go to (250, 64, -30), take the work package of the fish market and build it.", SETTLEMENT),
    part("Build the foundation package of the town hall at (243, 63, -17).", SETTLEMENT),
    part("Take the road package between the market and the huts and pave it.", SETTLEMENT),
    part("Bring 64 cobblestone and 48 oak planks to the chest at (247, 64, -20).", NONE),
    part("Chop 3 stacks of spruce logs and put them into the chest by the town hall.", NONE),
    part("Smelt 32 glass and craft 16 glass panes for the builders.", NONE),
    part("Keep the mobs away from the building site through the night.", NONE)
  );
  // rt4: a part's number of agents is the model's answer now (hive.ts partRouter; the pattern read the part's words
  // until then). A number in the larger task is not the part's (the run of 2026-11-29: "use 10 agents" read for every
  // part); a part has one only when its own words name it, in whatever words.
  const CHEST = "Put 32 iron ingots, 128 logs (any wood) and 48 coal into the chest at x=108, y=64, z=105. Use 3 agents.";
  const TEN = "Construye un pueblo de 6 casas junto al río y usa 10 subagentes para ello.";
  const HELPERS = "Get full diamond armor and diamond tools for me. Take 4 helpers along so it goes faster.";
  const numbered = (larger: string, given: string[], goal: string, groups: string[], agents: number | null): Case => ({ goal, groups, agents, from: "parts of a task that names a number", context: { partOf: { goal: larger, groups: given } } });
  out.push(
    numbered(CHEST, NONE, "Chop 128 logs (any wood) and put them into the chest at x=108, y=64, z=105.", NONE, null),
    numbered(CHEST, NONE, "Mine and smelt 32 iron ingots and put them into the chest at x=108, y=64, z=105.", NONE, null),
    numbered(CHEST, NONE, "Mine 48 coal and put it into the chest at x=108, y=64, z=105.", NONE, null),
    numbered(TEN, SETTLEMENT, "Toma el paquete de trabajo de la herrería y constrúyelo.", SETTLEMENT, null),
    numbered(TEN, SETTLEMENT, "Bring 3 stacks of oak planks and 2 stacks of cobblestone to the chest at the village's first house.", NONE, null),
    numbered(TEN, SETTLEMENT, "Build the work packages of the village until the planner has none left.", SETTLEMENT, null),
    numbered(HELPERS, NONE, "Mine 24 diamonds below y=-50 and bring them to Ada.", NONE, null),
    numbered(HELPERS, NONE, "Smelt 64 iron ingots and craft 4 buckets and a full set of iron tools, then give them to Toby.", NONE, null),
    // Its own words name one.
    numbered(CHEST, NONE, "Put 128 logs (any wood) and 48 coal into the chest at x=108, y=64, z=105. Use 2 agents: you chop the logs, a sub-agent of yours mines the coal.", NONE, 2),
    numbered(TEN, SETTLEMENT, "Construye los paquetes de trabajo del lado norte; llévate dos ayudantes para ello.", SETTLEMENT, 3),
    numbered(HELPERS, NONE, "Mine 24 diamonds below y=-50 with one more agent beside you, each in a tunnel of its own, and bring them to Ada.", NONE, 2)
  );
  // ct2: a builder's part of a district: the packages, never the town tools (its site manager holds the district).
  const HARBOUR = "Work as a site manager of the town MrBob's town (town_4f2a91c0 at the build planner): plan a district of it with plan_district and build it with your sub-agents, district after district, until the town has none left.";
  const builder = (goal: string, groups: string[]): Case => ({ goal, groups, from: "a town's parts", context: { partOf: { goal: HARBOUR, groups: TOWN } } });
  out.push(
    builder("Build the work packages of the harbour district until the planner has none left.", SETTLEMENT),
    builder("Take the foundation package of the fish market and build it.", SETTLEMENT),
    builder("Put 128 cobblestone and 64 spruce planks into the chest at (512, 64, -40).", NONE)
  );
  return out;
}

/** A scenario's goal as a run gets it: its text, or made from a place as the runner makes it; "" when it has none of its own. */
function scenarioGoal(goal: string | ((ctx: ScenarioContext) => string)): string {
  if (typeof goal === "string") return goal.trim();
  try {
    return goal({ botUsername: "Toby", origin: { x: 100, y: 64, z: 100 }, mates: ["Sam"], marks: { portal: { x: 110, y: 64, z: 100 } } }).trim();
  } catch {
    return "";
  }
}

function client(): LlmClient {
  return routerClient() ?? brainClient(loadBrainConfig());
}

test("the router gives every labelled task its groups and its number of agents", { timeout: 30 * 60_000 }, async () => {
  const cost = new SeriesCost("router", "route");
  const llm = cost.wrap(client());
  const all = cases();
  const wrong: string[] = [];
  let input = 0;
  let cached = 0;
  let output = 0;
  let ms = 0;
  let next = 0;
  let endWrong = 0;
  const startedAt = Date.now();
  const worker = async (): Promise<void> => {
    for (;;) {
      const c = all[next++];
      if (!c) return;
      const answer = await askRouter(llm, c.goal, c.context ?? {}, { cacheKey: "mc-task-router-series" });
      input += answer.usage.inputTokens;
      cached += answer.usage.cachedInputTokens;
      output += answer.usage.outputTokens;
      ms += answer.ms;
      const got = answer.route?.groups ?? null;
      const groupsOk = got !== null && [c.groups, c.or ?? c.groups].some((right) => got.join(",") === right.join(","));
      const agentsOk = c.agents === undefined || (answer.route?.agents ?? null) === c.agents;
      // rt1: the two End flags as the model said them (an answer that leaves them out is a miss here: the series judges the model, not the net).
      const dragonOk = c.dragon === undefined || answer.route?.endRun === c.dragon;
      const stayOk = c.stay === undefined || (answer.route?.endStay ?? null) !== null === c.stay;
      if (!dragonOk || !stayOk) endWrong += 1;
      if (!groupsOk || !agentsOk || !dragonOk || !stayOk) {
        wrong.push(`[${c.from}] ${JSON.stringify(c.goal.slice(0, 150))}${c.context?.partOf ? " (a part)" : ""}${c.context?.said ? ` (said: ${JSON.stringify(c.context.said.slice(0, 150))})` : ""}${c.context?.since ? ` (since: ${JSON.stringify(c.context.since.slice(0, 150))})` : ""}: wanted [${c.groups.join(", ")}]${c.agents !== undefined ? ` agents ${c.agents}` : ""}${c.dragon !== undefined ? ` dragon ${c.dragon}` : ""}${c.stay !== undefined ? ` stay ${c.stay}` : ""}, got ${got ? `[${got.join(", ")}] agents ${answer.route?.agents ?? null} dragon ${answer.route?.endRun ?? "not said"} stay ${JSON.stringify(answer.route?.endStay ?? null)}: ${answer.route?.why ?? ""}` : `no route (${answer.error})`}`);
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  for (const line of wrong) console.log(`ROUTER WRONG ${line}`);
  console.log(`ROUTER ${JSON.stringify({ model: llm.name, tasks: all.length, wrong: wrong.length, endWrong, inputTokens: input, cachedInputTokens: cached, outputTokens: output, meanMs: Math.round(ms / all.length), seconds: Math.round((Date.now() - startedAt) / 1000) })}`);
  console.log(cost.line());
  assert.equal(wrong.length, 0, `${wrong.length} of ${all.length} tasks were routed wrong`);
});
