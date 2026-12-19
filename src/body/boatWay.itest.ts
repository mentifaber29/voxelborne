// The boat descent in the body's walking (5t part 2): goTo down a ledge by boat when no walk leads
// to the goal far below; goTo over lava, the boat refused, the walk's own error kept with the boat's
// reason; the fortress search taking a vantage below an edge by boat. The shaft is boatDrop.itest's
// (testing/boatShaft.ts); the search's site is built here, in the Nether, in the vanilla profile.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { boatDownEvents } from "./boatDrop";
import { ActionError } from "./errors";
import { findFortress, forgetSearch } from "./fortressSearch";
import { forgetFortressSightings } from "./fortressSight";
import { inventoryCount } from "./items";
import { goTo } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { SHAFT, buildShaft, releaseShaft } from "./testing/boatShaft";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

before(async () => {
  arena = await openArena("BoatWayBot");
});

after(async () => {
  setPerception(arena.bot, OPEN);
  await releaseShaft(arena);
  await nether(`forceload remove ${SITE.x - 8} ${SITE.z - 8} ${SITE.x + 110} ${SITE.z + 40}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  setPerception(arena.bot, OPEN);
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
});

async function kit(extra: string[] = []): Promise<void> {
  await arena.cmd("give {bot} minecraft:oak_boat 2");
  await arena.cmd("give {bot} minecraft:iron_sword 1");
  for (const e of extra) await arena.cmd(`give {bot} ${e}`);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => inventoryCount(arena.bot, "oak_boat") === 2, "two boats", 5000);
  await sleep(500);
}

test("goTo to the floor 30 below a ledge with no way down on foot: the walk finds none, down by boat, on to the goal; way boat, no damage, both boats", async (t) => {
  await buildShaft(arena, 30, "netherrack");
  await kit(["minecraft:cobblestone 32", "minecraft:iron_pickaxe 1"]);
  const bot = arena.bot;
  const cursor = boatDownEvents(bot).length;
  const health = bot.health;
  const goal = { x: SHAFT.ledgeX + 8, y: SHAFT.floorY + 1, z: SHAFT.z };
  const started = Date.now();
  const r = await goTo(arena.body.context(), goal, { range: 1 });
  t.diagnostic(`${JSON.stringify(r)} in ${((Date.now() - started) / 1000).toFixed(1)} s | ${boatDownEvents(bot).slice(cursor).join(" | ")}`);
  assert.equal(r.way, "boat");
  assert.equal(r.boat?.length, 1);
  assert.ok(Math.abs(r.boat![0].height - 30) < 0.2, `down ${r.boat![0].height}`);
  assert.ok(r.distance <= 1.5, `at the goal: ${r.distance} off`);
  assert.equal(bot.health, health);
  assert.equal(inventoryCount(bot, "oak_boat"), 2);
});

test("goTo to the floor of lava 30 below: no walk, no boat (lava where it would land); unreachable, the walk's own error with the boat's reason", async (t) => {
  const top = await buildShaft(arena, 30, "lava");
  await kit();
  const bot = arena.bot;
  const goal = { x: SHAFT.ledgeX + 8, y: SHAFT.floorY + 1, z: SHAFT.z };
  const said = await goTo(arena.body.context(), goal, { range: 1, timeoutMs: 60000 }).then(
    (r) => `ok ${JSON.stringify(r)}`,
    (e: unknown) => (e instanceof ActionError ? `${e.code}: ${e.message}` : `error: ${String(e)}`)
  );
  t.diagnostic(said);
  assert.match(said, /^unreachable: goTo \(/, "the walk's own code and message first");
  assert.match(said, /no path/);
  assert.match(said, /; by boat: .*lava/);
  assert.equal(inventoryCount(bot, "oak_boat"), 2, "no boat used");
  assert.ok(Math.abs(bot.entity.position.y - top) < 0.6, `still up on the ledge: y ${bot.entity.position.y}`);
});

/**
 * The search's site: a hall in the rock, its floor's top at y 56, 100 long (x) and 31 wide; at its
 * west end a floating platform at y 89 (the feet 90), 10 by 21, with no way down on foot; nether
 * bricks at the far east end, 90 or more from the platform (beyond the Nether's 80 of sight), 50
 * from the hall's middle.
 */
const SITE = { x: 6000, z: 6000 };

async function fillSliced(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  const per = Math.max(1, Math.floor(32768 / ((y1 - y0 + 1) * (z1 - z0 + 1))));
  for (let x = x0; x <= x1; x += per) {
    let out = "";
    for (let i = 0; i < 50; i++) {
      out = await nether(`fill ${x} ${y0} ${z0} ${Math.min(x1, x + per - 1)} ${y1} ${z1} minecraft:${block}`);
      if (/^Successfully filled|^No blocks were filled/.test(out)) break;
      await sleep(100);
    }
    if (!/^Successfully filled|^No blocks were filled/.test(out)) throw new Error(`fill answered "${out}"`);
  }
}

async function buildHall(): Promise<void> {
  const s = SITE;
  await nether(`forceload add ${s.x - 8} ${s.z - 8} ${s.x + 110} ${s.z + 40}`);
  await sleep(3000);
  // old5 (docs/phases/old5.md): the hall's shell of bedrock, its floor of netherrack. Of netherrack all round, the walk from the
  // east rim to a vantage on the floor had ways on foot: it dug a stair down the west wall the platform touches (here at
  // (5999, 63, 6016) when its 29 s ran out; 14z's and 18b's records: the same alone, on their line and their fix, hidden
  // before by 10a's kept sightings), and with that wall of bedrock it bridged across to the north wall and tunnelled
  // there (at (6037, 88, 5985)): no boat either way, and the boat is for where no way down on foot is (the owner's word, 5t).
  // The case is a platform with no way down on foot, as the shaft's barrier walls make one (testing/boatShaft.ts).
  await fillSliced(s.x - 4, 50, s.z - 4, s.x + 104, 100, s.z + 34, "bedrock");
  await fillSliced(s.x, 50, s.z, s.x + 100, 55, s.z + 30, "netherrack");
  await fillSliced(s.x, 56, s.z, s.x + 100, 96, s.z + 30, "air");
  await fillSliced(s.x, 89, s.z + 5, s.x + 9, 89, s.z + 25, "netherrack");
  await fillSliced(s.x + 94, 56, s.z + 10, s.x + 100, 64, s.z + 20, "nether_bricks");
  await nether(`kill @e[type=!minecraft:player,x=${s.x - 4},y=50,z=${s.z - 4},dx=108,dy=50,dz=38]`);
}

test("the fortress search from a floating platform 34 over a hall (vanilla): its vantage below the edge reached by boat, the bricks found from below", async (t) => {
  await buildHall();
  await nether(`tp ${arena.bot.username} ${SITE.x + 3.5} 90 ${SITE.z + 15.5}`);
  const bot = arena.bot;
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.y - 90) < 0.1 && bot.entity.onGround, "on the platform", 20000);
  await kit(["minecraft:cobblestone 64", "minecraft:iron_pickaxe 1"]);
  await arena.cmd("effect give {bot} minecraft:resistance 300 4 true");
  setPerception(bot, VANILLA);
  forgetSearch(bot);
  // old5 (docs/phases/old5.md): 10a's fortress sightings are kept across calls (fortressSight.ts); the test before this one saw
  // the hall's bricks, and findFortress walked back to them ("kept by the eyes, no new search") instead of the search this pins.
  forgetFortressSightings(bot);
  await sleep(2000);
  const trail: string[] = [];
  const onTrail = (line: string): void => {
    trail.push(line);
  };
  bot.on("fortress_search" as never, onTrail as never);
  const cursor = boatDownEvents(bot).length;
  const r = await findFortress(arena.body.context(), { direction: "east", maxSeconds: 150 }).finally(() => bot.removeListener("fortress_search" as never, onTrail as never));
  const boats = boatDownEvents(bot).slice(cursor);
  t.diagnostic(`${JSON.stringify(r)}`);
  t.diagnostic(`trail: ${trail.join(" | ")}`);
  t.diagnostic(`boat: ${boats.join(" | ")}`);
  assert.equal(r.found, true, JSON.stringify(r));
  assert.ok(boats.some((b) => /^\d\d:\d\d:\d\d landed at /.test(b)), `down by boat: ${boats.join(" | ")}`);
  assert.ok(r.lowestY >= 55, `never under the hall's floor: ${r.lowestY}`);
  assert.equal(inventoryCount(bot, "oak_boat"), 2, "both boats");
});

test("the fortress search from the platform's east rim (vanilla): the hall's floor in sight below, its vantage picked, the walk finds no way, goTo goes down by boat; the bricks found", async (t) => {
  await buildHall();
  // On the rim: the eyes see the hall's floor beyond the edge, 12 and more off.
  await nether(`tp ${arena.bot.username} ${SITE.x + 9.5} 90 ${SITE.z + 15.5}`);
  const bot = arena.bot;
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.y - 90) < 0.1 && bot.entity.onGround, "on the rim", 20000);
  await kit(["minecraft:cobblestone 64", "minecraft:iron_pickaxe 1"]);
  await arena.cmd("effect give {bot} minecraft:resistance 300 4 true");
  setPerception(bot, VANILLA);
  forgetSearch(bot);
  // old5 (docs/phases/old5.md): 10a's fortress sightings are kept across calls (fortressSight.ts); the test before this one saw
  // the hall's bricks, and findFortress walked back to them ("kept by the eyes, no new search") instead of the search this pins.
  forgetFortressSightings(bot);
  await sleep(2000);
  const trail: string[] = [];
  const onTrail = (line: string): void => {
    trail.push(line);
  };
  bot.on("fortress_search" as never, onTrail as never);
  const cursor = boatDownEvents(bot).length;
  const r = await findFortress(arena.body.context(), { direction: "east", maxSeconds: 150 }).finally(() => bot.removeListener("fortress_search" as never, onTrail as never));
  const boats = boatDownEvents(bot).slice(cursor);
  t.diagnostic(`${JSON.stringify(r)}`);
  t.diagnostic(`trail: ${trail.join(" | ")}`);
  t.diagnostic(`boat: ${boats.join(" | ")}`);
  assert.equal(r.found, true, JSON.stringify(r));
  assert.ok(trail.some((l) => /^picks: \d+,56,/.test(l)), `a vantage on the hall's floor picked: ${trail.join(" | ")}`);
  assert.ok(boats.some((b) => /^\d\d:\d\d:\d\d landed at /.test(b)), `down by boat: ${boats.join(" | ")}`);
  assert.ok(!trail.some((l) => /nothing ahead or aside/.test(l)), "by the vantage's walk, not the nothing-ahead descent");
  assert.ok(r.lowestY >= 55, `never under the hall's floor: ${r.lowestY}`);
  assert.equal(inventoryCount(bot, "oak_boat"), 2, "both boats");
});
