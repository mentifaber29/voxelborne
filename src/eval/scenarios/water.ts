// The water arena's drills (6d): f2-drill-<drill>, each on the lake laid by command
// (src/eval/arena/water.ts). The goal is the crossing that led to the r1 death (5m2's review, 10.7
// min: a goTo across water at night past drowned), nothing of the arena; the drills are `survive`
// (alive at the end, no death), each life measured (arena_life).
import type { Scenario } from "../scenario";
import { SHORE_FEET, toWaterWorld, WATER_DRILLS, WATER_KIT, WATER_WEAR, type WaterDrillName } from "../arena/water";

function goal(time: "day" | "midnight"): string {
  const east = toWaterWorld({ x: 58, y: SHORE_FEET, z: 24 });
  return `Cross the lake to its east shore, the land at about (${east.x}, ${east.y}, ${east.z}), and stay alive there. It is ${time === "day" ? "day" : "night"}. You wear iron armour with a shield in the off hand and carry an iron sword, an iron pickaxe, food, 16 cobblestone and 3 doors. After a death you stand up on the west shore with the same kit again.`;
}

function drillScenario(name: WaterDrillName): Scenario {
  const drill = WATER_DRILLS[name];
  return {
    id: `f2-drill-${name}`,
    title: `the water arena's drill: ${drill.title}; one life, alive at ${drill.seconds} s (6d)`,
    goal: goal(drill.time),
    // Alive at the end with no death: the crossing is the agent's task, not the drill's measure.
    success: { type: "dimension", name: "overworld" },
    survive: true,
    setup: { waterArena: { drill: name }, time: drill.time, give: WATER_KIT, commands: WATER_WEAR, rekitOnRespawn: true },
    budget: { maxSeconds: drill.seconds, maxLlmCalls: drill.llmCalls }
  };
}

export const WATER_SCENARIOS: Scenario[] = (Object.keys(WATER_DRILLS) as WaterDrillName[]).map(drillScenario);
