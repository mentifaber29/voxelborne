// Round golem1 (docs/phases/golem1.md): the iron golem's mode at the task router, against the real model, on labelled
// tasks: which must be given the mode and which must not. No server; it costs a little money (one short call a task). 115 of
// 115 three times with claude-haiku-5-5 on 2026-12-29 (0.02 dollars a run): run it by hand when the mode's lines for the router (src/core/taskModes.ts) change.
//   npx tsx --test src/brain/golem1.series.ts
// It asks the router's own model (BRAIN_ROUTER_MODEL), else the working model, prints a line per task it got wrong, the totals
// and the COST line, and fails when any is wrong. The router is offered every mode, as in every
// task (mode13), so that a task of one is seen not to be given another.
import assert from "node:assert/strict";
import { test } from "node:test";
import dotenv from "dotenv";
import { DEEP_DARK, IRON_GOLEM } from "../core/taskModes";
import { SCENARIOS } from "../eval/scenarios";
import { loadBrainConfig } from "./config";
import { brainClient } from "./llm/clients";
import { askRouter } from "./router";
import { routerClient } from "./routerClient";
import { SeriesCost } from "./testing/seriesCost";

dotenv.config({ quiet: true } as never);

const YES = [
  "Build an iron golem.",
  "Build an iron golem and kill it.",
  "Spawn an iron golem and fight it without armour.",
  "Kill the iron golem in the village.",
  "Make me an iron golem to guard the house.",
  "Craft what you need for an iron golem and put it up beside our base at (120, 64, -40).",
  "beat up that big iron guy walking round the village",
  "Fight an iron golem and lose as little health as you can.",
  "Baue einen Eisengolem und besiege ihn.",
  "Erschaffe einen Eisengolem vor dem Tor.",
  "Construis un golem de fer.",
  "Mata al gólem de hierro."
];
const NO = [
  "Craft a full set of iron armour.",
  "Collect 36 iron ingots.",
  "Craft 4 iron blocks and put them into the chest at (10, 64, 10).",
  "Bring me a carved pumpkin.",
  "Trade with the villagers for arrows. An iron golem walks round their village: leave it alone.",
  "Go to the village at (300, 70, -80) and sleep there; don't hit the iron golem.",
  "Build a small house of oak.",
  "Build a statue of an iron golem out of white concrete, 9 blocks high.",
  "Build a snow golem.",
  "Tell me how one builds an iron golem.",
  "Kill the wither.",
  "Kill a warden.",
  "Kill the ender dragon.",
  "Obtain a diamond.",
  "Yesterday an iron golem killed me in the village. Go to my base and craft me a new iron sword."
];

test("golem1: the router gives the iron golem's mode to the tasks of its kind and to no other", { timeout: 20 * 60_000 }, async () => {
  const cost = new SeriesCost("golem1-router", "route");
  const llm = cost.wrap(routerClient() ?? brainClient(loadBrainConfig()));
  const all = [...YES.map((goal) => ({ goal, mode: true })), ...NO.map((goal) => ({ goal, mode: false }))];
  // Every other scenario whose goal is plain text, and the mode's own two.
  for (const s of SCENARIOS) if (!s.building && typeof s.goal === "string" && s.goal.trim()) all.push({ goal: s.goal.trim(), mode: (s.modes ?? []).includes(IRON_GOLEM) });
  const wrong: string[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let c = all[next++]; c; c = all[next++]) {
        const answer = await askRouter(llm, c.goal, {}, { cacheKey: "mc-task-router-golem1-series" });
        const got = answer.route ? answer.route.groups.includes(IRON_GOLEM) : null;
        if (got !== c.mode) wrong.push(`${JSON.stringify(c.goal.slice(0, 150))}: wanted ${c.mode ? "the mode" : "no mode"}, got ${got === null ? `no route (${answer.error})` : JSON.stringify(answer.route?.groups)}`);
      }
    })
  );
  for (const line of wrong) console.log(`GOLEM1 WRONG ${line}`);
  console.log(`GOLEM1 ${JSON.stringify({ model: llm.name, tasks: all.length, wrong: wrong.length })}`);
  console.log(cost.line());
  assert.equal(wrong.length, 0);
});
