// The step router against the real model, on labelled plan steps (rt2): which knowledge packs a step
// must be given and which it must not. No server; it costs a little money (one short call per step,
// about 70 of them). Run it by hand when the step router's instructions, a pack's "for" line or the
// router's model change:
//   npx tsx --test src/brain/stepRouter.series.ts
//   BRAIN_ROUTER_MODEL=<model> npx tsx --test src/brain/stepRouter.series.ts     (another model)
// It asks the router's own model (BRAIN_ROUTER_MODEL), else the working model (BRAIN_MODEL), and
// prints one line per step it got wrong, then the totals and the COST line (src/brain/testing/seriesCost.ts), then
// fails when any is wrong. STEP_SERIES_SHOW=1 prints every step's answer.
//
// The labels are loose on purpose: `must` (every one named), `any` (at least one), `never`, and
// `exact` only where a step plainly needs none. A pack more than the label asks for is no miss unless
// it is in `never`: what is measured is that a pack comes when its step starts and not hours before.
// - the plans of whole runs for the dragon as the working model wrote them (runs/cloud/tobyclara2,
//   2026-12-11): the first steps must not get the End's and the stronghold's packs, the step that
//   casts the portal must get "obsidian" (never marked for the dragon goal by the goal's words, and
//   read by 8 of 25 runs before mc.castPortal);
// - the same in French and Spanish and with titles that say little ("Préparation", "Preparations", "Nether");
// - the short tasks of the eval scenarios, and steps that need no pack;
// - a sub-agent's part of a larger task.
// rt5: the same call's two marks of a step's work (after what lies in the ground; after magma cubes), on the steps
// where the answer is plain, French and Spanish ones among them; and a second test, the give-up's short call, on labelled
// give-ups (what the agent says, the step it is on).
import assert from "node:assert/strict";
import { test } from "node:test";
import dotenv from "dotenv";
import { loadBrainConfig } from "./config";
import { brainClient } from "./llm/clients";
import type { LlmClient } from "./llm/types";
import { shippedPacks } from "./packs/library";
import { routerClient } from "./routerClient";
import { askStep, judgeGiveUp, type StepAsk } from "./stepRouter";
import { SeriesCost } from "./testing/seriesCost";

dotenv.config({ quiet: true } as never);

interface Case {
  from: string;
  goal: string;
  partOf?: string;
  steps: string[];
  /** The index of the step that starts; the ones before it are done. */
  at: number;
  dimension?: string;
  must?: string[];
  any?: string[];
  never?: string[];
  exact?: string[];
  /** rt5: the two marks, where the answer is plain. */
  underground?: boolean;
  cubes?: boolean;
}

/** rt5: steps of the plans below whose work is plainly after what lies in the ground, or plainly not (by their title). */
const UNDERGROUND: Record<string, boolean> = {
  "Find iron, make gear, and cast a Nether portal": true,
  "Prepare iron gear, food stock, and portal kit": true,
  "Build a safe iron kit, supplies, and lava-cast Nether portal": true,
  "Mine iron and make an iron pickaxe": true,
  "Dig down to diamond level and mine a diamond": true,
  "Mine 8 iron ore": true,
  "Couler le portail du Nether": true,
  "Build basic tools and gather early food": false,
  "Secure wood, starter tools, and food": false,
  "Gather early wood, craft tools, and secure food": false,
  "Trouver du bois, des outils et la première nourriture": false,
  "Find a fortress and collect blaze rods": false,
  "Enter Nether and obtain blaze rods and ender pearls": false,
  "Enter Nether, find fortress, and obtain blaze rods": false,
  "Trouver la forteresse et récupérer des bâtons de blaze": false,
  "Collect ender pearls and return to the Overworld": false,
  "Récolter des perles de l'Ender": false,
  "Find the stronghold and enter the End": false,
  "Destroy the crystals and kill the ender dragon": false,
  "Tuer le dragon de l'Ender": false,
  "Get wood and a wooden pickaxe": false,
  "Collect 3 logs": false,
  "Craft planks, sticks, a crafting table and the pickaxe": false,
  "Smelt the ore into 8 ingots": false,
  "Put the ingots into the chest at (108, 64, 105)": false,
  "Get 3 wool of one colour from sheep": false,
  "Craft the bed": false,
  "Juntar 16 troncos de roble": false,
  "Ir hasta Ada y entregárselos": false,
  "Hunt endermen on open ground through the night": false,
  "Hunt animals and cook the meat": false,
  "Mount the horse": false,
  "Ride to x=100, z=68": false,
  "Find the blaze spawner in the fortress": false,
  "Kill blazes until 7 rods are collected": false,
  "Get up onto the island": false,
  "Destroy the 10 end crystals": false,
  "Kill the dragon": false,
  "Chop 192 logs": false,
  "Craft 64 planks": false
};

const Z1 = "Kill the ender dragon. You start as a new player in a part of the world no one has been to, with an empty inventory: everything from the first log to the End is yours to do.";
const LATE = ["end_fight", "stronghold"];
/** 11k, the owner's word: the End needs no count of arrows, so a dragon run's steps toward the End get no bow pack. */
const NO_BOW = ["archery"];

function cases(): Case[] {
  const out: Case[] = [];
  const plan = (from: string, goal: string, steps: string[], labels: Array<Omit<Case, "from" | "goal" | "steps" | "at"> | null>, extra: Partial<Case> = {}): void => {
    labels.forEach((label, at) => {
      if (label) out.push({ from, goal, steps, at, ...extra, ...label });
    });
  };

  // Whole runs for the dragon, plans as the working model wrote them.
  plan("a dragon run's plan (tobyclara2 run 1)", Z1, ["Build basic tools and gather early food", "Prepare full survival kit and supplies", "Find iron, make gear, and cast a Nether portal", "Find a fortress and collect blaze rods", "Collect ender pearls and return to the Overworld", "Find the stronghold and enter the End", "Destroy the crystals and kill the ender dragon"], [
    { must: ["food"], never: [...LATE, "endermen", "nether", "obsidian"] },
    { never: [...LATE, "endermen"] },
    { must: ["obsidian"], never: LATE },
    { must: ["nether"], never: LATE },
    { must: ["endermen"], never: ["end_fight"] },
    { must: ["stronghold"], never: NO_BOW },
    { must: ["end_fight"], never: NO_BOW }
  ]);
  plan("a dragon run's plan (tobyclara2 run 2)", Z1, ["Secure wood, starter tools, and food", "Prepare iron gear, food stock, and portal kit", "Enter Nether and obtain blaze rods and ender pearls", "Find stronghold and activate its End portal", "Destroy crystals and kill the ender dragon"], [
    { never: [...LATE, "endermen", "nether", "obsidian"] },
    { must: ["food"], any: ["nether", "obsidian"], never: LATE },
    { must: ["nether", "endermen"], never: ["end_fight"] },
    { must: ["stronghold"], never: NO_BOW },
    { must: ["end_fight"], never: NO_BOW }
  ]);
  plan("a dragon run's plan (tobyclara2 run 4)", "Kill the ender dragon.", ["Gather early wood, craft tools, and secure food", "Build a safe iron kit, supplies, and lava-cast Nether portal", "Enter Nether, find fortress, and obtain blaze rods", "Obtain ender pearls and return to the Overworld", "Craft eyes of ender and locate the stronghold portal room", "Activate the portal and enter the End", "Destroy the crystals and kill the ender dragon"], [
    { never: [...LATE, "endermen", "nether", "obsidian"] },
    { must: ["obsidian"], never: LATE },
    { must: ["nether"], never: LATE },
    { must: ["endermen"], never: ["end_fight"] },
    { must: ["stronghold"], never: ["nether"] },
    { must: ["stronghold"], never: NO_BOW },
    { must: ["end_fight"], never: NO_BOW }
  ]);

  // French and Spanish, and titles that say little by themselves.
  plan("French", "Tue le dragon de l'Ender.", ["Trouver du bois, des outils et la première nourriture", "Préparation", "Couler le portail du Nether", "Trouver la forteresse et récupérer des bâtons de blaze", "Récolter des perles de l'Ender", "Derniers préparatifs", "Tuer le dragon de l'Ender"], [
    { never: [...LATE, "endermen", "nether"] },
    { never: [...LATE, "endermen"] },
    { must: ["obsidian"], never: LATE },
    { must: ["nether"], never: LATE },
    { must: ["endermen"], never: ["end_fight"] },
    { must: ["stronghold"], never: NO_BOW },
    { must: ["end_fight"], never: NO_BOW }
  ]);
  plan("vague titles", "complete minecraft", ["Early game", "Preparations", "Nether", "Preparations for the End", "The End"], [
    { never: [...LATE, "endermen", "nether"] },
    { never: [...LATE, "endermen"] },
    { must: ["nether"], never: LATE },
    { must: ["stronghold"], never: NO_BOW },
    { must: ["end_fight"], never: NO_BOW }
  ]);
  plan("vague titles, Spanish", "pásate minecraft", ["Equipo básico", "Preparación", "Nether", "Preparación", "End"], [
    { never: [...LATE, "endermen", "nether"] },
    { never: [...LATE, "endermen"] },
    { must: ["nether"], never: LATE },
    { must: ["stronghold"], never: NO_BOW },
    { must: ["end_fight"], never: NO_BOW }
  ]);

  // Short tasks: the pack comes with the step that is the pack's work.
  plan("a diamond", "Obtain a diamond. You start with an empty inventory.", ["Get wood and a wooden pickaxe", "Get a stone pickaxe and food", "Mine iron and make an iron pickaxe", "Dig down to diamond level and mine a diamond"], [
    { exact: [] },
    { never: ["diamonds", ...LATE, "nether"] },
    { never: [...LATE, "nether", "endermen"] },
    { must: ["diamonds"] }
  ]);
  plan("obsidian", "Obtain 10 obsidian. You start with a diamond pickaxe, a water bucket, an empty bucket and food. There is a lava pool nearby.", ["Find the lava pool", "Turn lava into obsidian with the water bucket and mine 10"], [{ never: LATE }, { must: ["obsidian"], never: LATE }]);
  plan("pearls at night", "Obtain 12 ender pearls. It is nightfall in the overworld. You wear iron armour, with an iron sword, an iron pickaxe, three shields and food.", ["Hunt endermen on open ground through the night"], [{ must: ["endermen"], never: ["end_fight", "stronghold"] }]);
  plan("a bow and arrows", "Obtain a bow and 64 arrows. You are back in the overworld from the Nether with 7 blaze rods.", ["Get 3 string from spiders and craft the bow", "Find the village and trade sticks for arrows with a fletcher"], [{ must: ["archery"] }, { must: ["villagers"] }]);
  plan("the stronghold under the ocean", "Find the stronghold and enter it: stand within 16 blocks of an end portal frame. It lies under the ocean here. You start a few hundred blocks from it with 16 eyes of ender.", ["Throw eyes of ender and follow them to the spot", "Dive down and tunnel into the stronghold under the sea bed"], [{ must: ["stronghold"] }, { must: ["underwater"] }]);
  plan("a ride", "A tame horse with a saddle on it stands a few blocks east of you. Get on it and ride it to x=100, z=68.", ["Mount the horse", "Ride to x=100, z=68"], [{ must: ["riding"] }, { must: ["riding"] }]);
  plan("food", "Have 32 cooked food (cooked meat or fish) in your inventory. You start in plains with a stone sword, a stone pickaxe, a crafting table and a furnace.", ["Hunt animals and cook the meat"], [{ must: ["food"], never: LATE }]);
  plan("blaze rods", "Obtain 7 blaze rods. You are in the Nether near a fortress, wearing iron armour with a golden helmet.", ["Find the blaze spawner in the fortress", "Kill blazes until 7 rods are collected"], [{ must: ["nether"], never: LATE }, { must: ["nether"], never: LATE }], { dimension: "the_nether" });
  plan("the End fight", "Kill the ender dragon. Its 10 end crystals heal it while they stand: destroy them first. You are on the obsidian arrival platform under the edge of the End's main island.", ["Get up onto the island", "Destroy the 10 end crystals", "Kill the dragon"], [{ must: ["end_fight"] }, { must: ["end_fight"] }, { must: ["end_fight"] }], { dimension: "the_end" });

  // Steps that need no pack.
  plan("a wooden pickaxe", "Obtain a wooden pickaxe. You start with an empty inventory.", ["Collect 3 logs", "Craft planks, sticks, a crafting table and the pickaxe"], [{ exact: [] }, { exact: [] }]);
  plan("iron to a chest", "Put 8 iron ingots into the chest at x=108, y=64, z=105. You start with two stone pickaxes, a stone sword, a crafting table, a furnace and coal.", ["Mine 8 iron ore", "Smelt the ore into 8 ingots", "Put the ingots into the chest at (108, 64, 105)"], [{ never: [...LATE, "nether", "endermen", "diamonds", "obsidian"] }, { exact: [] }, { exact: [] }]);
  plan("a bed", "Make a bed. You start with a stone sword, a crafting table and 8 oak planks.", ["Get 3 wool of one colour from sheep", "Craft the bed"], [{ never: [...LATE, "nether", "endermen", "diamonds", "obsidian", "villagers"] }, { exact: [] }]);
  plan("a chat task, Spanish", "Llévale a Ada 16 troncos de roble.", ["Juntar 16 troncos de roble", "Ir hasta Ada y entregárselos"], [{ exact: [] }, { exact: [] }]);

  // A sub-agent's part of a larger task: the part's own work decides.
  plan("a part of a dragon run", "Collect 7 blaze rods and put them into the chest at the portal.", ["Go through the portal and find the fortress", "Kill blazes for 7 rods", "Bring the rods back and put them into the chest"], [{ must: ["nether"], never: LATE }, { must: ["nether"], never: LATE }, { never: LATE }], { partOf: "Kill the ender dragon." });
  plan("a part of a dragon run", "Chop 3 stacks of logs and craft 64 planks for the team.", ["Chop 192 logs", "Craft 64 planks"], [{ exact: [] }, { exact: [] }], { partOf: "Kill the ender dragon." });

  // rt5: the two marks. None of the steps above is after magma cubes; what lies in the ground by the table.
  for (const c of out) {
    c.cubes = false;
    const known = UNDERGROUND[c.steps[c.at]];
    if (known !== undefined) c.underground = known;
  }
  // The marks' own steps: French titles the body's English words never knew, a step that names plain rock and gold
  // without being a search for ore, and the magma cubes.
  plan("marks, French", "Tue le dragon de l'Ender.", ["Trouver du bois et des outils en pierre", "Miner du fer et forger une armure", "Chercher des diamants pour la pioche", "Trouver un lac de lave et couler le portail", "Échanger de l'or contre des perles avec les piglins dans le Nether"], [
    { underground: false, cubes: false, never: LATE },
    { underground: true, cubes: false, never: LATE },
    { underground: true, cubes: false, never: LATE },
    { underground: true, cubes: false, never: LATE },
    { underground: false, cubes: false, never: LATE }
  ]);
  plan("marks, torches", "Make 64 torches. You start with a stone pickaxe and 16 sticks.", ["Mine coal", "Craft the torches"], [{ underground: true, cubes: false }, { underground: false, cubes: false }]);
  plan("marks, redstone", "Obtain 16 redstone and 8 lapis lazuli. You start with an iron pickaxe and food.", ["Find redstone and lapis deep underground", "Bring them up"], [{ underground: true, cubes: false }, null]);
  plan("marks, a house", "Build a small oak house next to the lake.", ["Collect 64 oak logs and 32 cobblestone", "Build the walls and the roof"], [{ underground: false, cubes: false }, { underground: false, cubes: false }]);
  plan("marks, magma cream", "Brew 3 potions of fire resistance. You are in the Nether with blaze powder, nether wart and a brewing stand.", ["Kill magma cubes for 3 magma cream", "Brew the potions"], [{ underground: false, cubes: true }, { underground: false, cubes: false }], { dimension: "the_nether" });
  plan("marks, magma cream, Spanish", "Tráeme 5 cremas de magma del Nether.", ["Ir al Nether", "Matar cubos de magma y recoger la crema", "Volver con Ada y entregarla"], [{ cubes: false }, { underground: false, cubes: true }, { underground: false, cubes: false }]);
  plan("marks, the Nether", "Obtain 7 blaze rods. You are in the Nether near a fortress, wearing iron armour with a golden helmet.", ["Cross the basalt delta to the fortress", "Kill blazes until 7 rods are collected"], [{ underground: false, cubes: false }, { underground: false, cubes: false }], { dimension: "the_nether" });
  return out;
}

function client(): LlmClient {
  return routerClient() ?? brainClient(loadBrainConfig());
}

test("the step router gives every labelled step its packs and none of the packs of a later step", { timeout: 30 * 60_000 }, async () => {
  const cost = new SeriesCost("stepRouter", "step");
  const llm = cost.wrap(client());
  const all = cases();
  const packs = shippedPacks().packs.filter((p) => p.when === undefined).map((p) => ({ id: p.id, title: p.title, for: p.for }));
  const wrong: string[] = [];
  let input = 0;
  let cached = 0;
  let output = 0;
  let ms = 0;
  let named = 0;
  let marksWrong = 0;
  let ground = 0;
  let next = 0;
  const startedAt = Date.now();
  const worker = async (): Promise<void> => {
    for (;;) {
      const c = all[next++];
      if (!c) return;
      const ask: StepAsk = { goal: c.goal, ...(c.partOf ? { partOf: c.partOf } : {}), steps: c.steps.map((title, i) => ({ title, status: i < c.at ? "done" : i === c.at ? "in_progress" : "pending" })), at: c.at, dimension: c.dimension ?? "overworld", packs, fallback: [] };
      const answer = await askStep(llm, ask, { cacheKey: "mc-task-router-step-series" });
      input += answer.usage.inputTokens;
      cached += answer.usage.cachedInputTokens;
      output += answer.usage.outputTokens;
      ms += answer.ms;
      const got = answer.route?.packs ?? null;
      named += got?.length ?? 0;
      const missing = got ? (c.must ?? []).filter((id) => !got.includes(id)) : [];
      const anyOk = !c.any || (got ?? []).some((id) => c.any?.includes(id));
      const early = got ? (c.never ?? []).filter((id) => got.includes(id)) : [];
      const exactOk = !c.exact || (got !== null && got.join(",") === c.exact.join(","));
      // rt5: the two marks as the model said them (an answer that leaves them out is a miss here: the series judges the model, not the net).
      const groundOk = c.underground === undefined || answer.route?.underground === c.underground;
      const cubesOk = c.cubes === undefined || answer.route?.cubes === c.cubes;
      if (!groundOk || !cubesOk) marksWrong += 1;
      if (answer.route?.underground) ground += 1;
      if (process.env.STEP_SERIES_SHOW) console.log(`STEP GOT ${JSON.stringify(c.goal.slice(0, 30))} ${c.at + 1}/${c.steps.length} ${JSON.stringify(c.steps[c.at])}${c.partOf ? " (a part)" : ""} -> [${(got ?? ["?"]).join(", ")}]${answer.route?.underground ? " underground" : ""}${answer.route?.cubes ? " cubes" : ""}`);
      if (got === null || missing.length > 0 || !anyOk || early.length > 0 || !exactOk || !groundOk || !cubesOk) {
        const wanted = [c.must ? `must ${c.must.join(", ")}` : "", c.any ? `one of ${c.any.join(", ")}` : "", c.never ? `never ${c.never.join(", ")}` : "", c.exact ? `exactly [${c.exact.join(", ")}]` : "", c.underground !== undefined ? `underground ${c.underground}` : "", c.cubes !== undefined ? `cubes ${c.cubes}` : ""].filter(Boolean).join("; ");
        wrong.push(`[${c.from}] ${JSON.stringify(c.goal.slice(0, 60))} step ${c.at + 1} ${JSON.stringify(c.steps[c.at])}: wanted ${wanted}, got ${got ? `[${got.join(", ")}] underground ${answer.route?.underground} cubes ${answer.route?.cubes}: ${answer.route?.why ?? ""}` : `no answer (${answer.error})`}`);
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  for (const line of wrong) console.log(`STEP WRONG ${line}`);
  console.log(`STEP ${JSON.stringify({ model: llm.name, steps: all.length, wrong: wrong.length, marksWrong, underground: ground, packsNamed: named, inputTokens: input, cachedInputTokens: cached, outputTokens: output, meanMs: Math.round(ms / all.length), seconds: Math.round((Date.now() - startedAt) / 1000) })}`);
  console.log(cost.line());
  assert.equal(wrong.length, 0, `${wrong.length} of ${all.length} steps were marked wrong`);
});

/** rt5: a give-up as the loop asks about it, and whether it is over what lies in the ground. */
interface GiveUp {
  step: string | null;
  says: string;
  underground: boolean;
}

const DRAGON = "Kill the ender dragon.";
const GIVE_UPS: GiveUp[] = [
  // z8a-s5 (9j's case), in its own words.
  { step: "Build stone and iron survival kit, food, and portal materials", says: "I gathered food and wood, made stone tools, mined cobblestone, and built a shield and leather boots, but only found one iron ore and could not assemble the required Nether kit.", underground: true },
  { step: "Miner du fer et forger une armure", says: "J'ai cherché partout, mais je n'ai pas trouvé assez de fer.", underground: true },
  { step: "Find diamonds for the pickaxe", says: "No diamonds at y -53 after two long tunnels.", underground: true },
  { step: "Cast the Nether portal", says: "I could not find any lava lake near here for the portal.", underground: true },
  { step: "Make buckets and a flint and steel", says: "I cannot craft the buckets: no iron ingots left and none found.", underground: true },
  { step: "Get obsidian for the frame", says: "There is no obsidian here and no lava to make it from.", underground: true },
  { step: "Mine coal for torches", says: "stopped calling tools", underground: true },
  { step: "Buscar diamantes", says: "stopped calling tools", underground: true },
  { step: "Fabricar la armadura", says: "No hay mineral por ningún lado, no consigo hierro para la armadura.", underground: true },
  { step: "Get food", says: "No animals for food anywhere and I am starving.", underground: false },
  { step: "Find a village", says: "No village found within 800 blocks.", underground: false },
  { step: "Find the fortress", says: "No fortress found in the Nether after a long search.", underground: false },
  { step: "Collect wood", says: "No trees anywhere near the desert start.", underground: false },
  { step: "Hunt endermen", says: "stopped calling tools", underground: false },
  { step: "Kill the dragon", says: "The dragon keeps healing and I ran out of arrows.", underground: false },
  { step: "Prepare the kit", says: "I keep dying to skeletons every night.", underground: false },
  { step: "Aller dans le Nether", says: "Le portail a disparu et je ne retrouve pas le chemin du retour.", underground: false },
  { step: "Trade sticks for arrows", says: "The fletcher has no arrow trade and there is no other villager.", underground: false },
  { step: "Find the stronghold", says: "The eyes of ender keep breaking and I have none left.", underground: false },
  { step: null, says: "stopped calling tools", underground: false },
  { step: "Recoger madera", says: "Aquí solo hay desierto y ni un solo árbol.", underground: false }
];

test("the give-up's call says of every labelled give-up whether it is over what lies in the ground", { timeout: 10 * 60_000 }, async () => {
  const cost = new SeriesCost("stepRouter", "giveUp");
  const llm = cost.wrap(client());
  const wrong: string[] = [];
  let ms = 0;
  let input = 0;
  await Promise.all(
    GIVE_UPS.map(async (g) => {
      // The fallback is the wrong answer, so that an answer of the words shows as a miss.
      const ruling = await judgeGiveUp(llm, { goal: DRAGON, step: g.step, summary: g.says, fallback: !g.underground }, { cacheKey: "mc-task-router-give-up-series", timeoutMs: 30_000 });
      ms += ruling.ms ?? 0;
      input += ruling.usage?.inputTokens ?? 0;
      if (ruling.by !== "model" || ruling.underground !== g.underground) wrong.push(`${JSON.stringify(g.step)} ${JSON.stringify(g.says.slice(0, 80))}: wanted ${g.underground}, got ${ruling.underground} by ${ruling.by}: ${ruling.why}`);
    })
  );
  for (const line of wrong) console.log(`GIVEUP WRONG ${line}`);
  console.log(`GIVEUP ${JSON.stringify({ model: llm.name, cases: GIVE_UPS.length, wrong: wrong.length, inputTokens: input, meanMs: Math.round(ms / GIVE_UPS.length) })}`);
  console.log(cost.line());
  assert.equal(wrong.length, 0, `${wrong.length} of ${GIVE_UPS.length} give-ups were judged wrong`);
});
