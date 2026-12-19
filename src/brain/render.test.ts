import assert from "node:assert/strict";
import { test } from "node:test";
import type { ProgramResult } from "../body/body";
import type { BodyEvent, NewBodyEvent } from "../body/events";
import { DEATH_HINT, OTHER_DIMENSION_DEATH_HINT, deathHint, estimateTokens, lowHealthLine, noWeaponLine, relevantEvents, renderEvents, renderObservation, renderProgramResult } from "./render";
import { fakeObservation } from "./testing/fakeBody";

const ev = (event: NewBodyEvent): BodyEvent => ({ t: 0, ...event }) as BodyEvent;

test("an observation reads as compact text", () => {
  const text = renderObservation(
    fakeObservation({
      health: 13.5,
      food: 17,
      oxygen: 12,
      heldItem: "stone_pickaxe",
      armor: { head: null, chest: "iron_chestplate", legs: null, feet: null, offhand: null },
      inventory: { cobblestone: 5, oak_log: 12, stone_pickaxe: 1 },
      freeSlots: 33,
      time: { ticks: 14000, phase: "night" },
      entities: [
        { id: 7, name: "zombie", kind: "hostile", position: { x: 15.2, y: 64, z: -3 }, distance: 4.7, health: 20 },
        { id: 9, name: "item", kind: "item", position: { x: 11, y: 64, z: -2 }, distance: 1.6, item: { name: "oak_sapling", count: 2 } }
      ]
    })
  );
  assert.equal(
    text,
    [
      "Position (10.5, 64, -3.5) in overworld, on ground. Time: night, 500 s until day.",
      "Health 13.5/20, food 17/20, air 12/20.",
      "Holding stone_pickaxe. Armor: chest iron_chestplate.",
      "Inventory (33 free slots): oak_log 12, cobblestone 5, stone_pickaxe 1.",
      "NO WEAPON: the bot runs from every monster instead of fighting it. Craft a stone_sword now (2 cobblestone and 1 stick, at a crafting table).",
      // 8z: a pickaxe made and no food carried: under the reserve (lowFoodLine).
      "FOOD LOW: no food carried (a meal is 5 food points: a cooked meat or bread; a berry 0.4), under the reserve of 6 (healing from 4 to 20 eats some 5). Get food before it runs out, not at 0: mc.gatherFood() hunts at the surface by day (from below ground it climbs up first; timeout_seconds 600).",
      "Blocks within 16 (8 up/down), nearest first, as name count @nearest distance:",
      "grass_block 300 @10,63,-4 1; oak_log 12 @14,64,-1 4.5",
      "Entities within 32:",
      "  zombie #7 hostile at (15.2, 64, -3) 4.7m hp 20",
      "  dropped oak_sapling x2 at (11, 64, -2) 1.6m"
    ].join("\n")
  );
});

test("a crowded observation stays under about 1,500 tokens", () => {
  const blocks = Array.from({ length: 40 }, (_, i) => ({ name: `deepslate_redstone_ore_${i}`, count: 1000 + i, nearest: { x: -1234 + i, y: -58, z: 4567 }, distance: 15.9 }));
  const inventory = Object.fromEntries(Array.from({ length: 36 }, (_, i) => [`polished_blackstone_brick_${i}`, 64]));
  const entities = Array.from({ length: 20 }, (_, i) => ({ id: 10000 + i, name: "zombie_villager", kind: "hostile" as const, position: { x: -1234.5, y: 64, z: 4567.5 }, distance: 31.9, health: 20 }));
  const text = renderObservation(fakeObservation({ blocks, inventory, entities, freeSlots: 0 }));
  assert.ok(estimateTokens(text) < 1500, `about ${estimateTokens(text)} tokens`);
  assert.match(text, /\(10 more block types further away\)/);
  assert.match(text, /\(8 more\)/);
});

test("ores, logs and work blocks beyond the cut are still shown", () => {
  const filler = Array.from({ length: 35 }, (_, i) => ({ name: `filler_${i}`, count: 1, nearest: { x: i, y: 60, z: 0 }, distance: i }));
  const far = [
    { name: "iron_ore", count: 3, nearest: { x: 15, y: 56, z: 2 }, distance: 15.8 },
    { name: "furnace", count: 1, nearest: { x: 16, y: 64, z: 0 }, distance: 16 },
    { name: "gravel", count: 9, nearest: { x: 16, y: 63, z: 1 }, distance: 16.1 }
  ];
  const text = renderObservation(fakeObservation({ blocks: [...filler, ...far] }));
  assert.match(text, /iron_ore 3 @15,56,2 15\.8; furnace 1 @16,64,0 16\n/);
  assert.doesNotMatch(text, /filler_30|gravel/);
  assert.match(text, /\(6 more block types further away\)/);
});

test("events: damage folds, own chat is dropped, system lines and reflexes stay", () => {
  const events = [
    ev({ type: "chat", message: "<EvalBot> hi", source: "chat" }),
    ev({ type: "damage", amount: 2, health: 18 }),
    ev({ type: "damage", amount: 3, health: 15 }),
    ev({ type: "reflex", name: "defend", detail: "attacked by zombie; killed zombie" }),
    ev({ type: "chat", message: "EvalBot has made the advancement [Stone Age]", source: "system" }),
    ev({ type: "chat", message: "Now playing", source: "game_info" }),
    ev({ type: "death", position: { x: 1, y: 2, z: 3 }, dimension: "overworld", carried: { iron_pickaxe: 1, cobblestone: 20 } }),
    ev({ type: "respawn", position: { x: 0, y: 70, z: 0 }, dimension: "overworld" }),
    ev({ type: "placed", block: "chest", position: { x: 5, y: 70, z: 1 }, dimension: "overworld" })
  ];
  assert.equal(relevantEvents(events).length, 7);
  assert.equal(
    renderEvents(events),
    [
      "Events since the last result:",
      "  - took 5 damage in 2 hits, health 15/20",
      "  - reflex defend: attacked by zombie; killed zombie",
      "  - server: EvalBot has made the advancement [Stone Age]",
      "  - DIED at (1, 2, 3) in overworld, carrying cobblestone 20, iron_pickaxe 1; that lies at the death spot for five minutes, unless it burned in the lava or fell into the void",
      "  - respawned at (0, 70, 0) in overworld with an empty inventory",
      "  - placed chest at (5, 70, 1) (remembered)"
    ].join("\n")
  );
  assert.equal(renderEvents([ev({ type: "chat", message: "<Steve> hello", source: "chat" })]), "");
  // 5i: dead in the lava itself, the line says it burned; lava beside the spot, that some may have.
  assert.match(renderEvents([ev({ type: "death", position: { x: 1, y: 31, z: 3 }, dimension: "the_nether", carried: { iron_sword: 1 }, inLava: true })]), /DIED at \(1, 31, 3\) in the_nether, in the lava, carrying iron_sword 1; that burned in the lava: gone, do not go back for it/);
  assert.match(renderEvents([ev({ type: "death", position: { x: 1, y: 64, z: 3 }, dimension: "overworld", carried: { iron_sword: 1 }, lavaBeside: true })]), /\(lava beside the spot: what fell into it burned\)/);
  assert.match(renderEvents([ev({ type: "death", position: { x: 1, y: 34, z: 3 }, dimension: "the_nether", carried: { bow: 1 }, fireBeside: true })]), /\(fire at the spot: do not stand in it to pick them up\)/);
  // 5x: what stood round the spot, which waits there after the respawn.
  assert.match(renderEvents([ev({ type: "death", position: { x: 1, y: 60, z: 3 }, dimension: "the_nether", carried: { bow: 1 }, hostiles: { blaze: 4, wither_skeleton: 1 } })]), /; round it then: blaze 4, wither_skeleton 1 \(they stay there: not back into them\)/);
});

test("a portal trip reads as a trip, and a death elsewhere gets its own hint", () => {
  const trip = ev({ type: "dimension", from: "overworld", to: "the_nether", fromPosition: { x: 100, y: 64, z: -20 }, position: { x: 12.5, y: 70, z: -3.5 } });
  assert.equal(renderEvents([trip]), "Events since the last result:\n  - went from overworld at (100, 64, -20) to the_nether, arrived at (12.5, 70, -3.5) (both portals remembered); the inventory is kept");
  const died = ev({ type: "death", position: { x: 30, y: 70, z: 0 }, dimension: "the_nether", carried: { blaze_rod: 1 } });
  assert.equal(deathHint([trip, died, ev({ type: "respawn", position: { x: 0, y: 65, z: 0 }, dimension: "overworld" })]), OTHER_DIMENSION_DEATH_HINT);
  assert.equal(deathHint([died, ev({ type: "respawn", position: { x: 31, y: 70, z: 0 }, dimension: "the_nether" })]), DEATH_HINT);
  assert.equal(deathHint([died]), DEATH_HINT);
});

test("without a sword or axe the observation says so, and which sword the inventory can make", () => {
  assert.equal(noWeaponLine({ iron_sword: 1, cobblestone: 10 }), "");
  assert.equal(noWeaponLine({ stone_axe: 1 }), "");
  assert.match(noWeaponLine({ iron_pickaxe: 1, cobblestone: 20, stick: 2 }), /^NO WEAPON: .*Craft a stone_sword now \(2 cobblestone and 1 stick/);
  assert.match(noWeaponLine({ iron_ingot: 3, cobblestone: 20, oak_planks: 4 }), /Craft a iron_sword now/);
  assert.equal(noWeaponLine({ oak_log: 2 }), "", "wood only: no line yet");
  assert.equal(noWeaponLine({ cobblestone: 8 }), "", "no stick and nothing to make one from");
  assert.equal(noWeaponLine({}), "");
  assert.match(renderObservation(fakeObservation({ inventory: { cobblestone: 5, stick: 1 } })), /\nNO WEAPON: /);
});

test("at low health with hostiles near, the observation says not to start a fight", () => {
  const zombie = { id: 1, name: "zombie", kind: "hostile" as const, position: { x: 0, y: 64, z: 0 }, distance: 6 };
  const pig = { ...zombie, id: 2, name: "pig", kind: "animal" as const };
  assert.match(lowHealthLine({ health: 8, food: 20, entities: [zombie] }), /^LOW HEALTH 8\/20 with zombie 6m away: do not start a fight now/);
  assert.match(lowHealthLine({ health: 5, food: 20, entities: [zombie, { ...zombie, id: 3, distance: 9 }] }), /2 hostiles near, the nearest zombie 6m away/);
  assert.equal(lowHealthLine({ health: 15, food: 20, entities: [zombie] }), "", "healthy enough");
  assert.equal(lowHealthLine({ health: 5, food: 20, entities: [pig] }), "", "nothing hostile");
  assert.equal(lowHealthLine({ health: 5, food: 20, entities: [{ ...zombie, distance: 30 }] }), "", "too far to matter");
});

test("long event lists keep the latest ones", () => {
  const events = Array.from({ length: 30 }, (_, i) => ev({ type: "reflex", name: "eat", detail: `ate bread ${i}` }));
  const text = renderEvents(events);
  assert.match(text, /\(15 earlier events left out\)/);
  assert.match(text, /ate bread 29/);
  assert.doesNotMatch(text, /ate bread 14\b/);
});

function program(overrides: Partial<ProgramResult>): ProgramResult {
  return { status: "ok", logs: [], events: [], durationMs: 1234, observation: fakeObservation(), ...overrides };
}

test("a program result: status, error with line and data, value, logs, events, plan, observation", () => {
  const text = renderProgramResult(
    program({
      status: "error",
      error: { code: "missing_tool", message: "stone drops nothing without a tool; needs one of: wooden_pickaxe", line: 3, data: { block: "stone" } },
      value: undefined,
      logs: ["start", "found stone"]
    }),
    { events: [ev({ type: "damage", amount: 1, health: 19 })], plan: "Plan: next: step 2 \"Stone\"." }
  );
  assert.equal(
    text.split("\nNow:\n")[0],
    [
      "status: error after 1.2 s",
      "error: missing_tool at line 3: stone drops nothing without a tool; needs one of: wooden_pickaxe",
      'error data: {"block":"stone"}',
      "logs (2):",
      "  start",
      "  found stone",
      "Events since the last result:",
      "  - took 1 damage, health 19/20",
      'Plan: next: step 2 "Stone".',
      ""
    ].join("\n")
  );
  assert.match(text, /\nNow:\nPosition \(10\.5, 64, -3\.5\)/);
});

test("a program result explains timeouts and keeps long output short", () => {
  const logs = Array.from({ length: 60 }, (_, i) => `line ${i} ${"x".repeat(i === 59 ? 400 : 1)}`);
  const text = renderProgramResult(program({ status: "timeout", error: { code: "timeout", message: "stopped at 120 s" }, value: { big: "y".repeat(3000) }, logs }), { events: [] });
  assert.match(text, /^status: timeout after 1\.2 s\nerror: timeout: stopped at 120 s\nThe program hit its time limit/);
  assert.match(text, /returned: \{"big":"y+\.\.\. \(\d+ more characters\)/);
  assert.match(text, /logs \(60, last 40 shown\):\n {2}line 20 x/);
  assert.match(text, /line 59 x+\.\.\. \(\d+ more characters\)/);
  assert.doesNotMatch(text, /line 19 /);
});

test("an interruption by a reflex gets the reflex hint, one by the harness does not", () => {
  const reflex = renderProgramResult(program({ status: "interrupted", error: { code: "aborted", message: "the program was interrupted: reflex flee: zombie 3 blocks away" } }), { events: [] });
  assert.match(reflex, /usually by a reflex/);
  const ended = renderProgramResult(program({ status: "interrupted", error: { code: "aborted", message: "the program was interrupted: the run ended" } }), { events: [] });
  assert.doesNotMatch(ended, /reflex/);
});

test("the vanilla profile's lines: what is in sight, F3 with the pie chart, and what was heard (5g)", () => {
  const o = fakeObservation({
    perception: { mode: "vanilla", inSightOnly: true, viewDistance: 80 },
    f3: { facing: { direction: "north-east", yaw: -135, pitch: 10 }, biome: "nether_wastes", light: { sky: 0, block: 7 }, entities: { inSight: 2, loaded: 9 } },
    pieChart: { sectors: { north: 0, "north-east": 0, east: 1, "south-east": 0, south: 0, "south-west": 0, west: 0, "north-west": 0 }, total: 1, range: 64 },
    heard: [
      { what: "lava", sound: "block.lava.pop", direction: "west", distance: 5, height: "below", secondsAgo: 0 },
      { what: "blaze", sound: "entity.blaze.ambient", direction: "east", distance: 15, secondsAgo: 3 }
    ]
  });
  const text = renderObservation(o);
  assert.match(text, /Perception vanilla: blocks and entities only in sight from the eyes, up to 80 blocks off/);
  assert.match(text, /F3: facing north-east \(yaw -135, pitch 10\), biome nether_wastes, light sky 0 block 7, entities 2 in sight of 9 loaded\. Pie chart, block entities drawn within 64 .*: east 1\./);
  assert.match(text, /Heard \(last 10 s, through walls, direction and rough distance\): lava west below ~5; blaze east ~15 \(3 s ago\)\./);
  assert.match(text, /Blocks in sight within 16/);
  assert.match(text, /Entities in sight within 32/);
  // The open profile's observation has none of these lines.
  const open = renderObservation(fakeObservation());
  assert.doesNotMatch(open, /Perception|F3:|Heard|in sight/);
});

test("low health with no food and the hunger bar under 18: the observation says the health will not come back (5i)", () => {
  const starving = renderObservation(fakeObservation({ health: 5, food: 16, inventory: { cobblestone: 20, stone_sword: 1 } }));
  assert.match(starving, /NO FOOD, health 5\/20: health comes back only while the hunger bar is 18 or more \(it is 16\)\. Get food first/);
  // 5k: and off lava until it has eaten (r2's run b died in lava at health 2 with the line shown).
  assert.match(starving, /Until you have eaten keep off lava and away from mobs/);
  assert.doesNotMatch(renderObservation(fakeObservation({ health: 5, food: 16, inventory: { cooked_beef: 3 } })), /NO FOOD/, "food carried: eat");
  // 6f: raw chicken (the chicken watcher's) is no food the body eats by itself: cook it.
  assert.match(renderObservation(fakeObservation({ health: 5, food: 16, inventory: { chicken: 9 } })), /NO FOOD, health 5\/20/);
  assert.doesNotMatch(renderObservation(fakeObservation({ health: 5, food: 16, inventory: { chicken: 9, cooked_chicken: 1 } })), /NO FOOD/);
  assert.doesNotMatch(renderObservation(fakeObservation({ health: 5, food: 19, inventory: {} })), /NO FOOD/, "fed: it heals by itself");
  assert.doesNotMatch(renderObservation(fakeObservation({ health: 16, food: 10, inventory: {} })), /NO FOOD/, "not low");
});
