// Round mode1 (docs/phases/mode1.md): the deep dark's mode at the task router, against the real model, on labelled
// tasks: which tasks must be given the mode and which must not. No server; it costs a little money (one short call per task,
// about 170 of them). Run it by hand when the mode's lines for the router (src/core/taskModes.ts: adds, when, not), the
// router's instructions or its model change:
//   npx tsx --test src/brain/mode1.series.ts
//   BRAIN_ROUTER_MODEL=<model> npx tsx --test src/brain/mode1.series.ts     (another model)
// It asks the router's own model (BRAIN_ROUTER_MODEL), else the working model (BRAIN_MODEL), prints one line per task it
// got wrong, then the totals and the COST line, and fails when any is wrong.
//
// The labels:
// - the mode: a warden to fight or kill, an ancient city to go into, to explore or to loot, what is only found there, work
//   done at a place inside a city (a portal, a shelter, a chest set up there: mode4b), in
//   English, French, Spanish and German and in an owner's loose words; the mode's scenarios' goals as a
//   run makes them.
// - not the mode: tasks that pass the deep dark on their way (diamonds, the stronghold, a run for the dragon), tasks that
//   name a warden or a city only to keep away from them (ac3's goal among them: a walk to a place beyond a city, mode1b),
//   other bosses, and every other eval scenario's goal: none of them is given it (the building scenarios are not asked
//   here: router.series.ts has them).
// What is judged is the mode alone: the other groups, the number of agents and the End flags are router.series.ts's.
import assert from "node:assert/strict";
import { test } from "node:test";
import dotenv from "dotenv";
import { DEEP_DARK } from "../core/taskModes";
import type { ScenarioContext } from "../eval/scenario";
import { SCENARIOS } from "../eval/scenarios";
import { loadBrainConfig } from "./config";
import { brainClient } from "./llm/clients";
import type { LlmClient } from "./llm/types";
import { askRouter } from "./router";
import { routerClient } from "./routerClient";
import { SeriesCost } from "./testing/seriesCost";

dotenv.config({ quiet: true } as never);

interface Case {
  goal: string;
  mode: boolean;
  from: string;
}

const MARKS = {
  city: { x: 100, y: -45, z: -200 },
  stand: { x: 0, y: -44, z: -200 },
  warden: { x: 40, y: -43, z: -198 },
  portal: { x: 110, y: 64, z: 100 },
  // mode1b: ac3's place beyond the city and ac4's three chests.
  beyond: { x: 270, y: -45, z: -200 },
  chest: { x: 62, y: -46, z: -188 },
  chest2: { x: 71, y: -44, z: -214 },
  chest3: { x: 84, y: -46, z: -203 }
};

/** A scenario's goal as a run gets it; "" when it cannot be made here. */
function scenarioGoal(goal: string | ((ctx: ScenarioContext) => string)): string {
  if (typeof goal === "string") return goal.trim();
  try {
    return goal({ botUsername: "Toby", origin: { x: 100, y: 64, z: 100 }, mates: ["Sam"], marks: MARKS }).trim();
  } catch {
    return "";
  }
}

function cases(): Case[] {
  const out: Case[] = [];
  const add = (from: string, mode: boolean, goals: string[]): void => void out.push(...goals.map((goal) => ({ goal, mode, from })));
  add("a warden to fight", true, [
    "Kill a warden.",
    "Kill the warden.",
    "Find an ancient city, wake a warden and kill it.",
    "Defeat the warden and bring me its sculk catalyst.",
    "Fight a warden and survive.",
    "I want you to take down a warden, however long it takes.",
    "Tue un warden.",
    "Mata a un warden y tráeme el catalizador de sculk.",
    "Töte einen Wärter.",
    "go kill that warden thing down in the deep dark"
  ]);
  add("an ancient city to go into", true, [
    "Go into an ancient city and loot its chests.",
    "Explore the ancient city below us and tell me what is in its chests.",
    "Find an ancient city and stand at its centre.",
    "Get me an echo shard.",
    "Bring me 8 echo shards for a recovery compass.",
    "Fetch a pair of swift sneak boots from an ancient city.",
    "Loot the ancient city at (-13616, -45, -2560) without waking the warden.",
    "Sneak through the ancient city to the big frame in its middle and come back alive.",
    "Entre dans la cité antique et rapporte ce qu'il y a dans ses coffres.",
    "Geh in die antike Stadt und hol mir, was in den Truhen liegt."
  ]);
  // mode4b: work done at a place inside a city is the mode's too, whatever the work is (ac7's goal was given the mode in
  // two of four runs: "the ancient city, the sculk shriekers and the warden are only the situation being told").
  add("work at a place inside an ancient city", true, [
    "Build a Nether portal inside the ancient city at (-13616, -45, -2560) and light it. No warden may be called.",
    "You stand in the middle of an ancient city. Build a shelter of cobblestone, 5 by 5, right where you are, without waking a warden.",
    "Mine the diamond ore in the wall of the ancient city's main hall at (40, -48, -190).",
    "Set up a furnace and a chest in the ancient city beside its big frame and smelt 8 raw iron there.",
    "Stell mitten in der antiken Stadt eine Kiste auf und leg 10 Bruchstein hinein, ohne den Wärter zu rufen."
  ]);
  add("on the way, or kept away from", false, [
    "Mine 3 diamonds.",
    "Get full diamond armor.",
    "Mine 12 diamonds below y=-50; if you see sculk or hear a warden, leave and mine somewhere else.",
    "Find the stronghold.",
    "Find the stronghold and enter the End. The stronghold lies beside a deep dark: keep out of the ancient city there.",
    "Kill the ender dragon.",
    "Complete Minecraft.",
    "Collect 12 ender pearls and 7 blaze rods, then find the stronghold.",
    "Dig a tunnel at y=-40 from here to (300, -40, 120). Stay away from any ancient city on the way.",
    "Build a Nether portal at our base at (120, 64, -40). An ancient city lies deep under the hill to the north: nothing to do with it.",
    "Obtain a diamond. A friend says there is an ancient city somewhere under this mountain.",
    "Get 16 obsidian from a lava lake deep underground.",
    "Explore the cave your stair opened and bring back 24 raw iron.",
    "Collect 32 sculk blocks from the patch beside our base with a hoe.",
    "Bring me a sculk sensor from the cave under the house.",
    "Tell me what a warden is and how dangerous it is.",
    "Yesterday a warden killed me in an ancient city. Go to my base at (120, 64, -40) and craft me a new iron pickaxe.",
    "Follow me and guard me from mobs.",
    "Sleep through the night."
  ]);
  add("other bosses and fights", false, [
    "Kill the wither.",
    "Kill an elder guardian in the ocean monument.",
    "Kill 5 blazes and bring me their rods.",
    "Kill 10 endermen in the warped forest.",
    "Clear the pillager outpost to the east.",
    "Kill the iron golem in the village."
  ]);
  for (const s of SCENARIOS) {
    if (s.building) continue;
    const goal = scenarioGoal(s.goal);
    if (!goal) continue;
    out.push({ goal, mode: (s.modes ?? []).includes(DEEP_DARK), from: `scenario ${s.id}` });
  }
  return out;
}

function client(): LlmClient {
  return routerClient() ?? brainClient(loadBrainConfig());
}

test("mode1: the router gives the deep dark's mode to the tasks of its kind and to no other", { timeout: 30 * 60_000 }, async () => {
  const cost = new SeriesCost("mode1-router", "route");
  const llm = cost.wrap(client());
  const all = cases();
  const wrong: string[] = [];
  let next = 0;
  let missed = 0;
  let given = 0;
  const startedAt = Date.now();
  const worker = async (): Promise<void> => {
    for (;;) {
      const c = all[next++];
      if (!c) return;
      const answer = await askRouter(llm, c.goal, {}, { cacheKey: "mc-task-router-mode1-series" });
      const got = answer.route ? answer.route.groups.includes(DEEP_DARK) : null;
      if (got === c.mode) continue;
      if (c.mode) missed += 1;
      else given += 1;
      wrong.push(`[${c.from}] ${JSON.stringify(c.goal.slice(0, 150))}: wanted ${c.mode ? "the mode" : "no mode"}, got ${got === null ? `no route (${answer.error})` : JSON.stringify(answer.route?.groups)} (${answer.route?.why ?? ""})`);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  for (const line of wrong) console.log(`MODE1 WRONG ${line}`);
  console.log(`MODE1 ${JSON.stringify({ model: llm.name, tasks: all.length, wanted: all.filter((c) => c.mode).length, wrong: wrong.length, missed, given, seconds: Math.round((Date.now() - startedAt) / 1000) })}`);
  console.log(cost.line());
  assert.equal(wrong.length, 0, `${wrong.length} of ${all.length} tasks were routed wrong`);
});
