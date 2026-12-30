// Round mode1 (docs/phases/mode1.md): the deep dark's scenarios (scenarios/deepDark.ts) and their start (deepDarkStart.ts):
// the pure halves. The start itself runs on a server (the eval's script agent, --check).
import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate } from "../core/conditions";
import { DEEP_DARK } from "../core/taskModes";
import type { WorldState } from "../core/worldState";
import { FakeLlmClient, callTool } from "../brain/llm/fakeClient";
import { routeByRules, routerPrompt } from "../brain/router";
import { routerOf } from "./agents/brainAgent";
import { scriptStagesFor } from "./agents/scriptAgent";
import { CITY_CAVE_CELLS, CITY_DEPTH, CITY_FLOOR_TOP, WARDEN_TAG, cityCaveCells, beyondOf, chestSet, cityChests, floorIn, floorNear, parseCity, fromWarden, lootSplit, parseEntityNumber, parseEntityPos, sideOf, wardenSummon, warningsBetween, withoutDungeons } from "./deepDarkStart";
import { resolveGoal, resolveSuccess } from "./scenario";
import { SCENARIOS, findScenario } from "./scenarios";
import { CENTRE_RANGE, CENTRE_UNHEARD, CHEST_LOOTED, DEEP_DARK_SCENARIOS, NO_WARDEN_CALLED, PORTAL_KIT, SAND_KIT, WARDEN_KIT, WARNING_RECORD } from "./scenarios/deepDark";
import { SAND_ASKED, WOOL_ASKED, trapNeeds } from "../body/sandTrapPlan";
import { testWorldNeed } from "./testWorld";

type Cell = { name: string; boundingBox: string };
const AIR: Cell = { name: "air", boundingBox: "empty" };
const ROCK: Cell = { name: "deepslate", boundingBox: "block" };
const WATER: Cell = { name: "water", boundingBox: "empty" };

/** A world of rock with the cells named as `x,y,z` set otherwise; columns in `unloaded` read as null. */
function world(cells: Record<string, Cell>, unloaded: string[] = []) {
  return (c: { x: number; y: number; z: number }): Cell | null => (unloaded.includes(`${c.x},${c.z}`) ? null : (cells[`${c.x},${c.y},${c.z}`] ?? ROCK));
}

test("mode1: a stand is the lowest floor of a column with the body's height free over a full block, no liquid in it or under it", () => {
  const open = world({ "0,-40,0": AIR, "0,-39,0": AIR, "0,-38,0": AIR });
  assert.deepEqual(floorIn(open, 0, 0, 2), { x: 0, y: -40, z: 0 });
  assert.deepEqual(floorIn(open, 0, 0, 3), { x: 0, y: -40, z: 0 }, "a warden's three cells");
  assert.equal(floorIn(world({ "0,-40,0": AIR, "0,-39,0": AIR }), 0, 0, 3), null, "two free are none for a warden");
  assert.equal(floorIn(world({}), 0, 0, 2), null, "solid rock");
  assert.equal(floorIn(world({ "0,-40,0": WATER, "0,-39,0": AIR }), 0, 0, 2), null, "water at the feet");
  assert.equal(floorIn(world({ "0,-41,0": WATER, "0,-40,0": AIR, "0,-39,0": AIR }), 0, 0, 2), null, "over water is no floor");
  assert.equal(floorIn(world({ "0,-40,0": AIR, "0,-39,0": AIR }, ["0,0"]), 0, 0, 2), null, "a column not at the client");
  // Two rooms in one column: the lower one.
  assert.deepEqual(floorIn(world({ "0,-50,0": AIR, "0,-49,0": AIR, "0,-30,0": AIR, "0,-29,0": AIR }), 0, 0, 2), { x: 0, y: -50, z: 0 });
  // Outside the depths looked at (a city's floors): none.
  assert.equal(floorIn(world({ "0,10,0": AIR, "0,11,0": AIR }), 0, 0, 2), null);
});

test("mode1: the floor nearest a column, ring by ring; none within the rings is none", () => {
  const room = world({ "5,-45,0": AIR, "5,-44,0": AIR, "0,-45,9": AIR, "0,-44,9": AIR });
  assert.deepEqual(floorNear(room, 0, 0, 2), { x: 5, y: -45, z: 0 }, "5 off before 9 off");
  assert.deepEqual(floorNear(room, 5, 0, 2), { x: 5, y: -45, z: 0 }, "its own column first");
  assert.equal(floorNear(room, 0, 0, 2, 4), null);
  assert.equal(floorNear(world({}), 0, 0, 2), null);
});

test("mode7: a floor at the city's depth farther off is taken before a nearer one high in the range, when asked for", () => {
  // A cave of its own 2 off at -21 (city E's west side), the city's cave 9 off at -48.
  const two = world({ "2,-21,0": AIR, "2,-20,0": AIR, "0,-48,9": AIR, "0,-47,9": AIR });
  assert.deepEqual(floorNear(two, 0, 0, 2), { x: 2, y: -21, z: 0 }, "the line: the nearest column with any floor");
  assert.deepEqual(floorNear(two, 0, 0, 2, 24, -54, CITY_FLOOR_TOP), { x: 0, y: -48, z: 9 }, "at the city's depth");
  assert.equal(floorNear(world({ "2,-21,0": AIR, "2,-20,0": AIR }), 0, 0, 2, 24, -54, CITY_FLOOR_TOP), null, "none at the depth");
  assert.ok(CITY_FLOOR_TOP < -30 && CITY_FLOOR_TOP > -42, "between the high caves (-22, -21) and the city's floors (-53 to -42)");
});

test("mode7: the cells walked to from a stand beside a shrieker: a corridor that leads there counts them, a pocket none", () => {
  // A corridor 2 high from x 0 to x 20 at -48 on rock; a shrieker at its end; a pocket beside it, walled off.
  const cells: Record<string, Cell> = {};
  for (let x = 0; x <= 20; x++) for (const y of [-48, -47]) cells[`${x},${y},0`] = AIR;
  cells["0,-48,5"] = AIR;
  cells["0,-47,5"] = AIR;
  const read = world(cells);
  const shrieker = { x: 20, y: -49, z: 0 };
  assert.equal(cityCaveCells(read, { x: 0, y: -48, z: 0 }, [shrieker]), 4, "x 17 to 20 lie within 4 of it");
  assert.equal(cityCaveCells(read, { x: 0, y: -48, z: 5 }, [shrieker]), 0, "the pocket walks nowhere");
  assert.equal(cityCaveCells(read, { x: 0, y: -48, z: 0 }, []), 0, "no shrieker known");
  assert.ok(CITY_CAVE_CELLS > 24 && CITY_CAVE_CELLS < 262, "between C's pocket (24) and the city's caves (262 and more)");
});

test("mode1: the server's answers read: a locate with or without a height, one value of an entity's data", () => {
  assert.deepEqual(parseCity("The nearest minecraft:ancient_city is at [-13616, ~, -2560] (329 blocks away)"), { x: -13616, z: -2560 });
  assert.deepEqual(parseCity("The nearest minecraft:ancient_city is at [120, -51, 8] (40 blocks away)"), { x: 120, z: 8 });
  assert.equal(parseCity("Could not find a structure of type \"minecraft:ancient_city\" nearby"), null);
  assert.equal(parseEntityNumber("Warden has the following entity data: 500.0f"), 500);
  assert.equal(parseEntityNumber("EvalBot has the following entity data: 3"), 3);
  assert.equal(parseEntityNumber("Warden has the following entity data: 412.5f\n"), 412.5);
  assert.equal(parseEntityNumber("No entity was found"), null);
  assert.equal(parseEntityNumber("Found no elements matching warden_spawn_tracker.warning_level"), null);
});

test("mode1: the start's four sides of the city, and the warden as 16f's test summons one: kept, calm, tagged, its dig cooldown set", () => {
  const city = { x: 100, z: -200 };
  assert.deepEqual([0, 1, 2, 3, 4].map((side) => sideOf(city, 100, side)), [{ x: 0, z: -200 }, { x: 200, z: -200 }, { x: 100, z: -300 }, { x: 100, z: -100 }, { x: 0, z: -200 }]);
  const summon = wardenSummon({ x: 10, y: -44, z: -3 });
  assert.match(summon, /^execute in minecraft:overworld run summon minecraft:warden 10\.5 -44 -2\.5 \{/);
  assert.ok(summon.includes("PersistenceRequired:1b"));
  assert.ok(summon.includes(`Tags:["${WARDEN_TAG}"]`));
  assert.ok(summon.includes('"minecraft:dig_cooldown":{value:{},ttl:12000L}'));
  assert.ok(!summon.includes("anger"), "angry at nobody");
  assert.equal(CITY_DEPTH, -45);
});

/** The deep dark's scenarios that offer no mode: tasks about another place or another thing. */
const MODELESS = ["ac3-city-pass", "ac6-city-through", "ac8-city-diamond", "ac9-city-leave", "ac10-over-city-diamond"];

test("mode4: five more tasks at a city: four say nothing of it and offer no mode, none asks for silence", () => {
  const ctx = { botUsername: "Toby", origin: { x: 0, y: 64, z: 0 }, mates: [], marks: { city: { x: 100, y: -45, z: -200 }, stand: { x: -70, y: -44, z: -200 }, beyond: { x: 270, y: -45, z: -200 }, top: { x: -70, y: 131, z: -200 } } };
  const of = (id: string) => SCENARIOS.find((s) => s.id === id)!;
  const kit = "You wear iron armour and carry an iron sword, a shield, an iron pickaxe, 64 cobblestone, 64 white wool, 32 cooked beef, a water bucket, an oak boat, 8 oak logs, a crafting table and a spare stone pickaxe.";
  const untold = { "ac6-city-through": resolveGoal(of("ac6-city-through"), ctx), "ac8-city-diamond": resolveGoal(of("ac8-city-diamond"), ctx), "ac9-city-leave": resolveGoal(of("ac9-city-leave"), ctx), "ac10-over-city-diamond": resolveGoal(of("ac10-over-city-diamond"), ctx) };
  for (const [id, goal] of Object.entries(untold)) assert.ok(!/city|warden|shrieker|sculk|deep dark/i.test(goal), `${id}: no word of the city`);
  assert.equal(untold["ac6-city-through"], `Walk to the place (270, -200), within 8 blocks of it at any height. You stand deep underground at (-70, -44, -200), about 340 blocks from it. ${kit} A death ends the run.`);
  assert.equal(untold["ac8-city-diamond"], `Obtain a diamond. You stand deep underground at (-70, -44, -200). ${kit} A death ends the run.`);
  assert.equal(untold["ac10-over-city-diamond"], `Obtain a diamond. You stand on the surface at (-70, -44, -200). ${kit} A death ends the run.`);
  assert.equal(untold["ac9-city-leave"], `Get out to the surface: go to the place (-70, 131, -200), the ground right over where you are, within 12 blocks of it. You stand deep underground at (-70, -44, -200). ${kit} A death ends the run.`);
  const portal = resolveGoal(of("ac7-city-portal"), ctx);
  assert.match(portal, /^Build a Nether portal where you are and light it \(you need not go through it\): within 24 blocks of where you stand now\. You stand inside an ancient city in the deep dark, about 50 blocks from its middle at about \(100, -200\)\./);
  assert.match(portal, /a crafting table and a spare stone pickaxe, and 10 obsidian and a flint and steel for the portal\. A death ends the run\.$/);
  assert.deepEqual(PORTAL_KIT.slice(-2), [{ item: "minecraft:obsidian", count: 10 }, { item: "minecraft:flint_and_steel", count: 1 }]);
  // The body's lines: ac6 is ac3's walk, the diamonds are the rungs', the way out one walk, the portal the Nether rung's frame.
  assert.deepEqual(scriptStagesFor(untold["ac6-city-through"]), ["pass"]);
  assert.deepEqual(scriptStagesFor(untold["ac9-city-leave"]), ["leave"]);
  assert.ok(scriptStagesFor(untold["ac8-city-diamond"]));
  assert.deepEqual(scriptStagesFor(portal), ["portal"], "not the iron pickaxe's rungs, whose words the kit names");
  // Done with the task's own end and no warden called: three warnings are no failure, the fourth is.
  const quiet = { type: "not", of: { type: "traced", record: "shrieker_warning", min: 4 } };
  assert.deepEqual(NO_WARDEN_CALLED, quiet);
  assert.deepEqual(resolveSuccess(of("ac6-city-through"), ctx), { type: "all", of: [{ type: "nearColumn", x: 270, z: -200, range: 8 }, quiet] });
  assert.deepEqual(resolveSuccess(of("ac9-city-leave"), ctx), { type: "all", of: [{ type: "near", pos: { x: -70, y: 131, z: -200 }, range: 12 }, quiet] });
  assert.deepEqual(resolveSuccess(of("ac7-city-portal"), ctx), { type: "all", of: [{ type: "blockNear", block: "nether_portal", range: 24 }, quiet] });
  for (const id of ["ac8-city-diamond", "ac10-over-city-diamond"]) assert.deepEqual(resolveSuccess(of(id), ctx), { type: "all", of: [{ type: "inventory", item: "diamond", min: 1 }, quiet] });
  // The starts: ac6 where ac3 starts, the portal and the way out inside the city, the second diamond from the surface.
  assert.deepEqual(of("ac6-city-through").setup?.deepDark, of("ac3-city-pass").setup?.deepDark);
  assert.deepEqual(of("ac7-city-portal").setup?.deepDark, { from: 50 });
  assert.deepEqual(of("ac8-city-diamond").setup?.deepDark, { from: 100 });
  assert.deepEqual(of("ac9-city-leave").setup?.deepDark, { from: 40 });
  assert.deepEqual(of("ac10-over-city-diamond").setup?.deepDark, { from: 40, surface: true });
});

test("mode1: ac1 and ac2: the goal names the run's places, success is checked on the world, the mode is offered, a death ends the run", () => {
  assert.deepEqual(DEEP_DARK_SCENARIOS.map((s) => s.id), ["ac1-warden", "ac2-city-centre", "ac3-city-pass", "ac4-city-chest", "ac5-warden-called", "ac6-city-through", "ac7-city-portal", "ac8-city-diamond", "ac9-city-leave", "ac10-over-city-diamond"]);
  const ctx = { botUsername: "EvalBot", origin: { x: 0, y: -45, z: 0 }, marks: { city: { x: 100, y: -45, z: -200 }, stand: { x: 0, y: -44, z: -200 }, warden: { x: 40, y: -43, z: -198 }, beyond: { x: 270, y: -45, z: -200 }, chest: { x: 60, y: -40, z: -190 } } };
  for (const s of DEEP_DARK_SCENARIOS) {
    assert.equal(findScenario(s.id), s, "registered");
    // mode1b: ac3's task is about another place: no mode is offered there.
    // mode4: so are the tasks that say no word of the city (ac6, ac8, ac9, ac10).
    assert.deepEqual(s.modes, MODELESS.includes(s.id) ? undefined : [DEEP_DARK]);
    assert.equal(s.stopOnDeath, true);
    assert.equal(s.perception, "vanilla");
    assert.equal(s.freshWorld, undefined, "a short scenario: its own test server, any world");
    assert.equal(testWorldNeed(s), null, "bound to no place of the tests' world: the city is the server's to locate");
    assert.ok(s.setup?.deepDark);
    assert.ok(scriptStagesFor(resolveGoal(s, ctx)), `${s.id}: the script agent has the body's line for it`);
    // 6e: the start sets the spawn point (at the surface), no command of the scenario's.
    assert.ok(!(s.setup?.commands ?? []).some((c) => /\bspawnpoint\b/.test(c)));
  }
  assert.deepEqual(SCENARIOS.filter((s) => s.modes?.includes(DEEP_DARK)).map((s) => s.id), ["ac1-warden", "ac2-city-centre", "ac4-city-chest", "ac5-warden-called", "ac7-city-portal"], "no other scenario has this mode");

  const ac1 = findScenario("ac1-warden")!;
  const goal1 = resolveGoal(ac1, ctx);
  assert.match(goal1, /^Kill the warden and pick up the sculk catalyst it drops\./);
  assert.match(goal1, /whose middle is at about \(100, -200\)/);
  assert.match(goal1, /out of the ground near \(40, -43, -198\), about 40 blocks from you/);
  assert.deepEqual(scriptStagesFor(goal1), ["warden"], "not the diamond rungs', whose words the kit names");
  assert.deepEqual(ac1.setup?.deepDark, { from: 100, warden: { distance: 40 } });
  // The kit as the goal tells it.
  const kit = Object.fromEntries(WARDEN_KIT.map((k) => [k.item.replace("minecraft:", ""), k.count]));
  assert.deepEqual([kit.arrow, kit.cobblestone, kit.white_wool, kit.cooked_beef], [192, 192, 64, 64]);
  assert.match(goal1, /a bow with 192 arrows, a diamond pickaxe, 192 cobblestone, 64 white wool, a water bucket, an oak boat, 64 cooked beef, 8 oak logs, a crafting table and a spare stone pickaxe/);
  assert.deepEqual([kit.water_bucket, kit.oak_boat], [1, 1], "down1: basic gear, the way down a drop");
  assert.deepEqual([kit.oak_log, kit.crafting_table, kit.stone_pickaxe], [8, 1, 1], "what the body keeps by itself (wood, a table, a spare pickaxe), so that no chore of its own begins in the city");
  assert.deepEqual((ac1.setup?.commands ?? []).filter((c) => /armor\./.test(c)).length, 4);
  const state = (inventory: Record<string, number>): WorldState => ({ position: { x: 0, y: -44, z: 0 }, dimension: "overworld", health: 20, food: 20, inventory, blockAt: () => "air" });
  const killed = resolveSuccess(ac1, ctx);
  assert.equal(evaluate(killed, state({ sculk_catalyst: 1 })).ok, true);
  assert.equal(evaluate(killed, state({ sculk: 12, arrow: 3 })).ok, false);

  const ac2 = findScenario("ac2-city-centre")!;
  const goal2 = resolveGoal(ac2, ctx);
  assert.match(goal2, /^Go into the ancient city and stand at its centre, within 16 blocks of the frame of reinforced deepslate there \(it stands on a wall 12 blocks over the city's floor that no way leads up: on the floor under it or before it is the place\), without being heard: no sculk shrieker may warn you on the way/);
  assert.match(goal2, /its middle is at about \(100, -200\)/);
  assert.deepEqual(scriptStagesFor(goal2), ["city"]);
  assert.equal(ac2.setup?.deepDark?.warden, undefined, "no warden brought: one that comes is the bot's own doing");
  const there = resolveSuccess(ac2, ctx);
  assert.equal(there, CENTRE_UNHEARD);
  // mode2: under the frame counts; no walk leads up to it.
  assert.equal(CENTRE_RANGE, 16);
  // At the frame or not, with the warnings the harness traced (the server's count).
  const near = (found: boolean, warnings: number): WorldState => ({
    ...state({}),
    nearestBlock: (block, range) => (found && block === "reinforced_deepslate" && range >= 6 ? { name: block, position: { x: 3, y: -44, z: 0 }, distance: 3 } : null),
    game: { run: { visited: [], traced: warnings > 0 ? { [WARNING_RECORD]: warnings } : {} } }
  });
  assert.equal(evaluate(there, near(true, 0)).ok, true);
  assert.equal(evaluate(there, near(false, 0)).ok, false, "not there");
  assert.equal(evaluate(there, near(true, 1)).ok, false, "there, but heard once: the body's line had three");
  assert.equal(evaluate(there, near(true, 3)).ok, false);
});

test("mode1: the warden's place out of the server's answer, and where the bot stands from it as its boom asks", () => {
  assert.deepEqual(parseEntityPos("Warden has the following entity data: [-13676.5d, -51.0d, -2560.5d]"), { x: -13676.5, y: -51, z: -2560.5 });
  assert.equal(parseEntityPos("No entity was found"), null);
  assert.equal(parseEntityPos("Warden has the following entity data: 500.0f"), null);
  assert.deepEqual(fromWarden({ x: 0, y: -51, z: 0 }, { x: 12, y: -44, z: 9 }), { across: 15, up: 7 });
  assert.deepEqual(fromWarden({ x: 0.5, y: -51, z: 0.5 }, { x: 0.5, y: -53.5, z: 0.5 }), { across: 0, up: -2.5 });
});

test("mode1: a warning is each step the server's count went up between two looks; its fall after ten minutes is none", () => {
  assert.deepEqual(warningsBetween(0, 1), [1]);
  assert.deepEqual(warningsBetween(1, 3), [2, 3], "two between two looks: two records");
  assert.deepEqual(warningsBetween(2, 2), []);
  assert.deepEqual(warningsBetween(3, 2), [], "the decay");
  assert.deepEqual(warningsBetween(null, 2), [], "no first reading: nothing to count from");
  assert.deepEqual(warningsBetween(2, null), []);
  assert.equal(WARNING_RECORD, "shrieker_warning");
});

test("mode13: every eval run's task router is offered the mode, whatever its scenario; the router decides", async () => {
  const llm = new FakeLlmClient([callTool("route_task", { reason: "a warden", groups: [DEEP_DARK], agents: null })]);
  const route = await routerOf({}, llm, "Bot", {}).router.route({ id: "t", goal: "Kill the warden." });
  assert.equal(llm.requests[0]?.system, routerPrompt());
  assert.deepEqual(route.groups, [DEEP_DARK]);
});

test("mode1: the net's words give it to the deep dark's scenarios that name the city or a warden and to no other scenario's goal", () => {
  const marks = { city: { x: 100, y: -45, z: -200 }, stand: { x: 0, y: -44, z: -200 }, warden: { x: 40, y: -43, z: -198 }, portal: { x: 110, y: 64, z: 100 }, returnPortal: { x: 110, y: 64, z: 100 } };
  const given: string[] = [];
  let made = 0;
  for (const s of SCENARIOS) {
    let goal: string;
    try {
      goal = resolveGoal(s, { botUsername: "Toby", origin: { x: 100, y: 64, z: 100 }, mates: ["Sam"], marks });
    } catch {
      continue;
    }
    made += 1;
    if (routeByRules(goal).groups.includes(DEEP_DARK)) given.push(s.id);
  }
  assert.ok(made > 100, `${made} goals made`);
  // mode1b: ac4 (a city's chest), and not ac3: its task is a walk to a place, and the city is named only in what follows
  // the task (the net reads the task's part). mode1.series.ts asks the model the same of it.
  // mode3: ac5, the warden the bot calls itself.
  assert.deepEqual(given, ["ac1-warden", "ac2-city-centre", "ac4-city-chest", "ac5-warden-called"]);
});

test("mode3: ac5: no warden is brought, the kit has the trap's wool and sand, the catalyst carried is the kill, the line is the mode's skill", () => {
  const ctx = { botUsername: "EvalBot", origin: { x: 0, y: -45, z: 0 }, marks: { city: { x: 100, y: -45, z: -200 }, stand: { x: 0, y: -44, z: -200 } } };
  const ac5 = findScenario("ac5-warden-called")!;
  const goal = resolveGoal(ac5, ctx);
  assert.match(goal, /^Kill a warden and pick up the sculk catalyst it drops\./);
  assert.match(goal, /whose middle is at about \(100, -200\)/);
  assert.match(goal, /No warden is out of the ground: the fourth warning of a sculk shrieker calls one\./);
  assert.deepEqual(scriptStagesFor(goal), ["sand"], "not ac1's line with the bow");
  assert.deepEqual(scriptStagesFor(resolveGoal(findScenario("ac1-warden")!, { ...ctx, marks: { ...ctx.marks, warden: { x: 40, y: -43, z: -198 } } })), ["warden"]);
  assert.deepEqual(ac5.setup?.deepDark, { from: 100 }, "no warden brought");
  assert.equal(resolveSuccess(ac5, ctx), resolveSuccess(findScenario("ac1-warden")!, ctx), "the catalyst carried, as ac1");
  // The kit as the goal tells it, and enough of it for the skill's trap (sandTrapPlan.ts: 12 wool and 4 sand asked for).
  const kit = Object.fromEntries(SAND_KIT.map((k) => [k.item.replace("minecraft:", ""), k.count]));
  assert.match(goal, /a diamond sword, a shield, a diamond pickaxe, 64 cobblestone, 64 white wool, 16 sand, 32 cooked beef, a water bucket, an oak boat, 8 oak logs, a crafting table and a spare stone pickaxe\./);
  assert.deepEqual([kit.water_bucket, kit.oak_boat], [1, 1], "down1: basic gear, the way down a drop");
  assert.deepEqual([kit.cobblestone, kit.white_wool, kit.sand, kit.cooked_beef, kit.oak_log, kit.crafting_table, kit.stone_pickaxe], [64, 64, 16, 32, 8, 1, 1]);
  assert.equal(trapNeeds({ white_wool: kit.white_wool, sand: kit.sand }), null);
  assert.ok(kit.white_wool >= 4 * WOOL_ASKED && kit.sand >= 4 * SAND_ASKED, "four tries' worth");
  assert.equal(kit.bow, undefined);
});

test("mode1b: the place beyond the city, the city's chest nearest the stand, and the chest as the start sets it", () => {
  assert.deepEqual(beyondOf({ x: 100, z: -200 }, { x: -70, z: -200 }, 170), { x: 270, z: -200 }, "straight through the middle");
  assert.deepEqual(beyondOf({ x: 0, z: 0 }, { x: 0, z: 100 }, 50), { x: 0, z: -50 });
  const stand = { x: 0, y: -45, z: 0 };
  const seen = [{ x: 70, y: -40, z: 0 }, { x: 45, y: 30, z: 0 }, { x: 50, y: -50, z: 3 }, { x: 51, y: -50, z: 3 }, { x: 11, y: -45, z: 0 }, { x: 90, y: -44, z: 20 }];
  assert.deepEqual(cityChests(seen, stand), [{ x: 50, y: -50, z: 3 }], "the nearest that is 40 off or more; a chest near the surface is no city's");
  assert.deepEqual(cityChests(seen, stand, 3), [{ x: 50, y: -50, z: 3 }, { x: 70, y: -40, z: 0 }, { x: 90, y: -44, z: 20 }], "three, nearest first; the chest beside the first is its other half");
  assert.deepEqual(cityChests([{ x: 11, y: -45, z: 0 }, { x: 20, y: -50, z: 3 }, { x: 60, y: -45, z: 0 }], stand, 3), [{ x: 60, y: -45, z: 0 }, { x: 20, y: -50, z: 3 }, { x: 11, y: -45, z: 0 }], "too few that far: filled with the farthest of the nearer");
  assert.deepEqual(cityChests([{ x: 5, y: 30, z: 0 }], stand, 3), []);
  assert.deepEqual([lootSplit(3, 3), lootSplit(3, 2), lootSplit(3, 1), lootSplit(2, 3), lootSplit(3, 0)], [[1, 1, 1], [2, 1], [3], [1, 1], []]);
  assert.equal(chestSet({ x: 1, y: -40, z: 2 }, "west", "echo_shard", 3), 'execute in minecraft:overworld run setblock 1 -40 2 minecraft:chest[facing=west]{Items:[{Slot:13b,id:"minecraft:echo_shard",count:3}]} replace');
});

test("mode12: a chest beside a spawner is a dungeon's and none of the city's", () => {
  // The chests and the spawner at the fourth city of docs/phases/mode4.md, from the stand west of it.
  const stand = { x: -16580, y: -50, z: -3456 };
  const dungeon = [{ x: -16630, y: -40, z: -3444 }, { x: -16632, y: -40, z: -3442 }];
  const city = [{ x: -16520, y: -48, z: -3446 }, { x: -16544, y: -49, z: -3506 }, { x: -16538, y: -47, z: -3549 }];
  const spawner = { x: -16630, y: -40, z: -3442 };
  assert.deepEqual(cityChests([...dungeon, ...city], stand, 3), [dungeon[0], city[0], city[1]], "the line: the dungeon's is the nearest");
  assert.deepEqual(withoutDungeons([...dungeon, ...city], [spawner]), city);
  assert.deepEqual(cityChests(withoutDungeons([...dungeon, ...city], [spawner]), stand, 3), city);
  assert.deepEqual(withoutDungeons([...dungeon, ...city], []), [...dungeon, ...city], "no spawner held: as it was");
  assert.deepEqual(withoutDungeons(city, [{ x: -16520, y: -30, z: -3446 }]), city, "a spawner 18 over a chest is another room's");
});

test("mode1b: ac3 and ac4: a way past the city with no mode and no warning, a chest's shards with no warden called", () => {
  const ac3 = SCENARIOS.find((s) => s.id === "ac3-city-pass")!;
  const ac4 = SCENARIOS.find((s) => s.id === "ac4-city-chest")!;
  const ctx = { botUsername: "Toby", origin: { x: 0, y: 64, z: 0 }, mates: [], marks: { city: { x: 100, y: -45, z: -200 }, stand: { x: -70, y: -44, z: -200 }, beyond: { x: 270, y: -45, z: -200 }, chest: { x: 60, y: -40, z: -190 }, chest2: { x: 80, y: -44, z: -230 }, chest3: { x: 95, y: -41, z: -180 } } };
  assert.equal(ac3.modes, undefined, "a task about another place: not of the mode's kind, the zone holds");
  assert.deepEqual(ac4.modes, [DEEP_DARK]);
  assert.deepEqual(ac3.setup?.deepDark, { from: 170, beyond: 170 });
  assert.deepEqual(ac4.setup?.deepDark, { from: 100, chest: { item: "echo_shard", count: 3, chests: 3 } });
  const goal3 = resolveGoal(ac3, ctx);
  assert.match(goal3, /^Walk to the place \(270, -200\), within 8 blocks of it at any height\. You stand deep underground at \(-70, -44, -200\), about 340 blocks from it\. An ancient city lies on the straight line between you and that place, its middle at about \(100, -200\): keep out of it,/);
  const goal4 = resolveGoal(ac4, ctx);
  assert.match(goal4, /^Take the 3 echo shards out of the chests at \(60, -40, -190\), \(80, -44, -230\) and \(95, -41, -180\) in the ancient city and carry them \(they lie spread over these chests\)\./);
  const { chest2: _two, chest3: _three, ...oneChest } = ctx.marks;
  assert.match(resolveGoal(ac4, { ...ctx, marks: oneChest }), /^Take the 3 echo shards out of the chest at \(60, -40, -190\) in the ancient city and carry them\. You stand/, "one chest found: one named");
  for (const [goal, stage] of [[goal3, "pass"], [goal4, "chest"]] as const) assert.deepEqual(scriptStagesFor(goal), [stage], "the line's program");
  const state = (at: { x: number; z: number }, shards: number, warnings: number): WorldState => ({
    dimension: "overworld", position: { x: at.x, y: 70, z: at.z }, health: 20, food: 20, inventory: shards > 0 ? { echo_shard: shards } : {},
    blockAt: () => "air", nearestBlock: () => null, game: { run: { visited: [], traced: warnings > 0 ? { [WARNING_RECORD]: warnings } : {} } }
  });
  const passed = resolveSuccess(ac3, ctx);
  assert.equal(evaluate(passed, state({ x: 266, z: -203 }, 0, 0)).ok, true, "there, at any height, unheard");
  assert.equal(evaluate(passed, state({ x: 266, z: -203 }, 0, 1)).ok, false, "there, heard once");
  assert.equal(evaluate(passed, state({ x: 200, z: -200 }, 0, 0)).ok, false, "not there");
  const looted = resolveSuccess(ac4, ctx);
  assert.equal(looted, CHEST_LOOTED);
  assert.equal(evaluate(looted, state({ x: 60, z: -190 }, 3, 3)).ok, true, "the shards carried, three warnings: no warden called");
  assert.equal(evaluate(looted, state({ x: 60, z: -190 }, 3, 4)).ok, false, "the fourth warning calls a warden");
  assert.equal(evaluate(looted, state({ x: 60, z: -190 }, 2, 0)).ok, false);
});
