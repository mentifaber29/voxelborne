import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { SCENARIOS } from "../eval/scenarios";
import { isBuildingGoal, isSettlementGoal } from "./goals";

const goalOf = (s: (typeof SCENARIOS)[number]): string =>
  typeof s.goal === "string" ? s.goal : (s.goal as (ctx: { botUsername: string; origin: { x: number; y: number; z: number }; mates: string[] }) => string)({ botUsername: "Bot", origin: { x: 3, y: 64, z: 3 }, mates: ["Mate"] });
const building = (id: string): boolean => id.startsWith("bw");

test("the line's own texts with a word of building are no building task: every goal and milestone of its runs", () => {
  const file = path.join(__dirname, "fixtures", "goals", "line-texts-with-build.json");
  const { texts } = JSON.parse(fs.readFileSync(file, "utf8")) as { texts: string[] };
  assert.ok(texts.length >= 100, `${texts.length} texts`);
  for (const t of texts) assert.equal(isBuildingGoal(t), false, t.slice(0, 200));
});

test("the small things a survival run builds are no building task (the owner's word, 2026-11-21)", () => {
  for (const t of [
    "Build a beacon.",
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
    "Build a wheat farm next to the house",
    "Build a crafting table and a furnace",
    "Build a door into the shelter",
    "Build basic tools and get iron",
    "Prepare enough building blocks for a safe blaze cage",
    "Find a village and trade with a fletcher for arrows",
    "Go home to the village and sleep",
    "Build a wall of cobblestone to block the lava",
    "Build a protective structure around the spawner",
    "Build a Nether portal and step into it.",
    "Build a shelter for the night.",
    "Make an enchanting table.",
    "Obtain 10 obsidian.",
    ""
  ]) {
    assert.equal(isBuildingGoal(t), false, t);
    assert.equal(isSettlementGoal(t), false, t);
  }
});

test("buildings and settlements are building tasks", () => {
  for (const t of [
    "Build a house.",
    "Build a small oak house next to the portal.",
    "Build a cabin by the lake",
    "Construct a stone castle on the hill",
    "Build a watchtower at the edge of the village",
    "Build a tower here, 5 wide and 12 high",
    "Build the structure \"hut\" here.",
    "Build oak-cottage.schem with its corner at x=1, y=64, z=2",
    "Place the schematic of the cottage here and build it",
    "Have the build pipeline design a cottage for this ground.",
    "Start building a house for the owner",
    "Build a house by the river.",
    "Build me a stone tower.",
    "Build a castle.",
    // site5: taking one of its own buildings down is build_take_down's, a build tool.
    "Tear down the hut you built.",
    "Demolish the house you built by the beach",
    "Tear down your house by the lake.",
    "Dismantle the hut you built.",
    "Tear down the village you built.",
    // site5c: a wall of its own too (Toby's wall, 2026-12-11).
    "Demolish the wall you built.",
    "Tear down the wall you built."
  ]) {
    assert.equal(isBuildingGoal(t), true, t);
    assert.equal(isSettlementGoal(t), false, `${t}: a building, not a settlement`);
  }
  for (const t of [
    "Plan a small settlement with the build planner and build it yourself.",
    "Build a village with five houses and a road.",
    "Set up a homestead here.",
    "Build the planner's work packages until none is left.",
    "Erect a settlement with three houses.",
    "Build a village at the lake."
  ]) {
    assert.equal(isSettlementGoal(t), true, t);
    assert.equal(isBuildingGoal(t), true, `${t}: a settlement is a building task too`);
  }
});

test("en1: the words are English alone; a building task in another language is the router's model's to read", () => {
  for (const t of ["Construye una casa junto al río.", "Bâtis une maison près du lac.", "Construye un pueblo junto al lago."]) {
    assert.equal(isBuildingGoal(t), false, t);
    assert.equal(isSettlementGoal(t), false, t);
  }
});

test("every scenario: the building ones (bw*) are building tasks, every other is not, and the line's packs' text marks none", () => {
  for (const s of SCENARIOS) {
    const goal = goalOf(s);
    assert.equal(isBuildingGoal(goal), building(s.id), `${s.id}: ${goal.slice(0, 160)}`);
    if (!building(s.id)) assert.equal(isBuildingGoal(s.title), false, `${s.id}'s title: ${s.title}`);
  }
  assert.equal(SCENARIOS.filter((s) => building(s.id)).length, 9);
  for (const id of ["bw5-settlement", "bw6-settlement-2", "bw6-settlement-4", "bw6-homestead"]) assert.equal(isSettlementGoal(goalOf(SCENARIOS.find((s) => s.id === id)!)), true, id);
  // The packs other than building and settlement: each line with a word of building in it.
  const dir = path.join(__dirname, "..", "..", "packs");
  let lines = 0;
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".md") && f !== "building.md" && f !== "settlement.md")) {
    for (const line of fs.readFileSync(path.join(dir, file), "utf8").split("\n")) {
      if (!/\b(build|built|construct|erect)/i.test(line)) continue;
      lines++;
      for (const sentence of line.split(/(?<=[.!?])\s+/)) assert.equal(isBuildingGoal(sentence), false, `${file}: ${sentence.slice(0, 200)}`);
    }
  }
  assert.ok(lines > 5, `${lines} pack lines`);
});

test("the place before the object: a verb of building, where, and then what (the owner's task of 2026-11-29)", () => {
  // Typed into the dashboard for a team of sub-agents; it got no build tools, and the team built by hand.
  const village = "build at your current location a fishing village with 5 buildings including a townhall, a market and some fishing huts by the water. buildings should be connected with small paths. use 10 agents for this task.";
  assert.equal(isSettlementGoal(village), true);
  assert.equal(isBuildingGoal(village), true);
  assert.equal(isBuildingGoal("Build near the river a small house."), true);
  assert.equal(isBuildingGoal("Build here 3 cottages."), true);
  // A village as the place is no village built, and the small things stay small.
  assert.equal(isBuildingGoal("Build near the village a shelter."), false);
  assert.equal(isBuildingGoal("Build at the spawner a protected stand."), false);
  assert.equal(isBuildingGoal("Build at the village edge and wait."), false);
});
