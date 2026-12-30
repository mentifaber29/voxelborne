// Round wither1 (docs/phases/wither1.md): the wither's mode at the task router, against the real model, on labelled
// tasks: which tasks must be given the mode and which must not. No server; it costs a little money (one short call a task).
// Run it by hand when the mode's lines for the router (src/core/taskModes.ts: adds, when, not), the router's instructions or
// its model change:
//   npx tsx --test src/brain/wither1.series.ts
//   BRAIN_ROUTER_MODEL=<model> npx tsx --test src/brain/wither1.series.ts     (another model)
// It asks the router's own model (BRAIN_ROUTER_MODEL), else the working model (BRAIN_MODEL), prints one line per task it got
// wrong, then the totals and the COST line, and fails when any is wrong. The router is offered every mode, as in every
// task (mode13), so that the bosses are told apart; what is judged is the wither's mode alone.
import assert from "node:assert/strict";
import { test } from "node:test";
import dotenv from "dotenv";
import { WITHER } from "../core/taskModes";
import { SCENARIOS } from "../eval/scenarios";
import { loadBrainConfig } from "./config";
import { brainClient } from "./llm/clients";
import { askRouter } from "./router";
import { routerClient } from "./routerClient";
import { SeriesCost } from "./testing/seriesCost";

dotenv.config({ quiet: true } as never);

interface Case {
  goal: string;
  mode: boolean;
  from: string;
}

function cases(): Case[] {
  const out: Case[] = [];
  const add = (from: string, mode: boolean, goals: string[]): void => void out.push(...goals.map((goal) => ({ goal, mode, from })));
  add("a wither asked for", true, [
    "Kill the wither.",
    "Summon the wither and kill it.",
    "Spawn a wither deep underground and beat it with an iron golem.",
    "Build a wither out of soul sand and the three skulls you carry, then defeat it.",
    "Fight the wither boss and survive.",
    "Tue le wither.",
    "Invoca al wither y mátalo.",
    "Beschwöre den Wither und töte ihn.",
    "go beat that three headed boss, the skulls are in the chest"
  ]);
  add("the nether star", true, [
    "Get a nether star.",
    "Bring me a nether star so that I can craft a beacon.",
    "Craft a beacon from scratch; we have no nether star yet.",
    "Besorg mir einen Netherstern."
  ]);
  add("skulls and skeletons alone", false, [
    "Kill 5 wither skeletons in the fortress.",
    "Collect 3 wither skeleton skulls and put them into the chest at our base.",
    "Bring me a wither skeleton skull for my banner."
  ]);
  add("named, and the work something else", false, [
    "The wither destroyed our house yesterday. Clear the rubble at (40, 64, -12).",
    "Mine 8 obsidian so that I can build a room for my wither fight later.",
    "Plant the wither rose I gave you beside the gate.",
    "Set the beacon you carry on the iron pyramid at (10, 70, 10) and turn it on.",
    "Collect 16 soul sand from the Nether for the bubble elevator.",
    "Tell me what a wither is and what it drops.",
    "Milk a cow and drink the milk: you have the wither effect."
  ]);
  add("other bosses and fights", false, [
    "Kill the ender dragon.",
    "Complete Minecraft.",
    "Kill the warden.",
    "Kill an elder guardian in the ocean monument.",
    "Build an iron golem to guard the village.",
    "Kill the iron golem in the village.",
    "Kill 5 blazes and bring me their rods."
  ]);
  for (const s of SCENARIOS) {
    // The goals that need a run's marks (a place, a mate) are mode1.series.ts's; none of them is a wither's.
    if (s.building || typeof s.goal !== "string" || !s.goal.trim()) continue;
    out.push({ goal: s.goal.trim(), mode: (s.modes ?? []).includes(WITHER), from: `scenario ${s.id}` });
  }
  return out;
}

test("wither1: with the wither's mode offered, the router gives it to the tasks of its kind and to no other", { timeout: 30 * 60_000 }, async () => {
  const cost = new SeriesCost("wither1-router", "route");
  const llm = cost.wrap(routerClient() ?? brainClient(loadBrainConfig()));
  const all = cases();
  const wrong: string[] = [];
  let next = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      const c = all[next++];
      if (!c) return;
      const answer = await askRouter(llm, c.goal, {}, { cacheKey: "mc-task-router-wither1-series" });
      const got = answer.route ? answer.route.groups.includes(WITHER) : null;
      if (got !== c.mode) wrong.push(`[${c.from}] ${JSON.stringify(c.goal.slice(0, 150))}: wanted ${c.mode ? "the mode" : "no mode"}, got ${got === null ? `no route (${answer.error})` : JSON.stringify(answer.route?.groups)} (${answer.route?.why ?? ""})`);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  for (const line of wrong) console.log(`WITHER1 WRONG ${line}`);
  console.log(`WITHER1 ${JSON.stringify({ model: llm.name, tasks: all.length, wanted: all.filter((c) => c.mode).length, wrong: wrong.length })}`);
  console.log(cost.line());
  assert.equal(wrong.length, 0, `${wrong.length} of ${all.length} tasks were routed wrong`);
});
