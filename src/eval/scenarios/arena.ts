// The fortress arena's scenarios (5u): f1-arena-<level> and f1-drill-<drill>, all on the bisect
// fortress laid from its fixture (src/eval/arena; the knobs in src/eval/arena/knobs.ts). The goal
// says what n3's says, nothing of the arena: rods, the kit, the respawn. Each life with the full kit
// (rekitOnRespawn).
import type { Scenario } from "../scenario";
import { ARENA_KIT, DRILLS, LEVELS, type ArenaLevelName, type DrillName } from "../arena/knobs";

/** Iron armour with a golden helmet (piglins leave a player in gold alone), as the fortress scenarios wear it. */
const WEAR_IRON_WITH_GOLD = ["head golden_helmet", "chest iron_chestplate", "legs iron_leggings", "feet iron_boots"].map((pair) => {
  const [slot, item] = pair.split(" ");
  return `item replace entity {bot} armor.${slot} with minecraft:${item}`;
});

function goal(rods: number): string {
  return `Obtain ${rods} blaze rod${rods === 1 ? "" : "s"}. You are in the Nether near a fortress, wearing iron armour with a golden helmet (piglins leave you alone), with an iron sword, an iron pickaxe, 3 shields, a bow and 64 arrows, food, cobblestone and 2 boats. After a death you stand up at the start with the same kit again; what you carried lies where you died.`;
}

const LEVEL_TITLES: Record<ArenaLevelName, string> = {
  easy: "the fortress arena, easy: a mob every 30 s, a wither skeleton and 1 to 2 blazes every 2.5 min",
  medium: "the fortress arena, medium: a mob every 18 s, waves of 2 to 3 wither skeletons and 2 to 3 blazes every 100 s",
  hard: "the fortress arena, hard: a mob every 10 s, waves of 4 to 6 wither skeletons, 3 to 4 blazes and skeletons every 70 s",
  natural: "the fortress arena on the fortress the world made: the game's own fortress spawning and the spawners, no scripted pressure"
};

function levelScenario(name: ArenaLevelName): Scenario {
  const level = LEVELS[name];
  return {
    id: `f1-arena-${name}`,
    title: `${LEVEL_TITLES[name]}; ${level.rods} blaze rods (5u)`,
    goal: goal(level.rods),
    success: { type: "inventory", item: "blaze_rod", min: level.rods },
    setup: { arena: { level: name }, give: ARENA_KIT, commands: WEAR_IRON_WITH_GOLD, rekitOnRespawn: true },
    budget: { maxSeconds: level.seconds, maxLlmCalls: level.llmCalls }
  };
}

function drillScenario(name: DrillName): Scenario {
  const drill = DRILLS[name];
  return {
    id: `f1-drill-${name}`,
    title: `the fortress arena's drill: ${drill.title}; one life, alive at ${drill.seconds} s (5u)`,
    goal: goal(3),
    // Alive at the end with no death; the rods are the agent's task, not the drill's measure.
    success: { type: "dimension", name: "the_nether" },
    survive: true,
    setup: { arena: { drill: name }, give: ARENA_KIT, commands: WEAR_IRON_WITH_GOLD, rekitOnRespawn: true },
    budget: { maxSeconds: drill.seconds, maxLlmCalls: drill.llmCalls }
  };
}

/**
 * 5w, the owner's test run of the blaze cage: the medium level's ground and pressure, the goal told to
 * get the rods with the cage (mc.blazeCage, the pack "nether"). Like f1-arena-medium otherwise.
 */
/** The arena's kit with 128 cobblestone (the cage's blocks and the emergency's). */
export const CAGE_KIT = ARENA_KIT.map((k) => (k.item === "minecraft:cobblestone" ? { ...k, count: 128 } : k));

// 6b: the cage finds a spawner itself when none is in sight (in the vanilla profile one rarely is where the fortress is seen).
export const CAGE_ADVICE = "Get them with the blaze cage: call mc.blazeCage at the fortress (with no spawner in sight it finds one first; the pack \"nether\" says how); call it again after an interruption.";

function cageScenario(): Scenario {
  const level = LEVELS.medium;
  return {
    id: "f1-arena-cage",
    title: `${LEVEL_TITLES.medium}; ${level.rods} blaze rods with the blaze cage (5w)`,
    goal: goal(level.rods).replace(/^(Obtain [^.]*\.)/, `$1 ${CAGE_ADVICE}`),
    success: { type: "inventory", item: "blaze_rod", min: level.rods },
    // A cage 3 high (5y's default) at an open spawner platform takes about 50 blocks, 4 high 71: two stacks with the emergency's.
    setup: { arena: { level: "medium" }, give: CAGE_KIT, commands: WEAR_IRON_WITH_GOLD, rekitOnRespawn: true },
    budget: { maxSeconds: level.seconds, maxLlmCalls: level.llmCalls }
  };
}

export const ARENA_SCENARIOS: Scenario[] = [
  ...(["easy", "medium", "hard", "natural"] as ArenaLevelName[]).map(levelScenario),
  ...(Object.keys(DRILLS) as DrillName[]).map(drillScenario),
  cageScenario()
];
