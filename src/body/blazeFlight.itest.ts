// Round 5x on the server, a measurement (5r's open item 1): a flight from a wither skeleton with two
// blazes at health 12, the blazes following and shooting. Three ways weighed against each other by
// the hurts they take: the flight as 5r left it, the flight with the shield's stops for a fireball and
// the steps beside the skeleton dearer, and no flight at all (the blazes weigh nothing in the group:
// the skeleton fought with the shield, the shooter rules for the blazes). The record says which ships.
// Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { watchHits, stopHits } from "../eval/hits";
import { walledCells } from "./breakOff";
import { placedBlocks } from "./placed";
import { flightKnobs } from "./reflexes";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);
const W = { x: 1100, z: 1000, top: 40, half: 20 };
const clearSite = (): Promise<string> => inDim("the_nether", `kill @e[type=!minecraft:player,x=${W.x - W.half - 1},y=${W.top - 2},z=${W.z - W.half - 1},dx=${2 * W.half + 2},dy=14,dz=${2 * W.half + 2}]`);

before(async () => {
  arena = await openArena("BlazeFlightBot");
  useArena(arena);
});

after(async () => {
  await clearSite().catch(() => undefined);
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  walledCells(arena.bot).length = 0;
  placedBlocks(arena.bot).length = 0;
});

/** breakOff.itest's and meleeRule.itest's site: a netherrack floor 41 across, air 9 high, barriers round and over it. */
async function site(): Promise<void> {
  const { x, z, top, half } = W;
  await inDim("the_nether", `forceload add ${x - half - 1} ${z - half - 1} ${x + half + 1} ${z + half + 1}`);
  await fillIn("the_nether", { x: x - half - 1, y: top - 2, z: z - half - 1 }, { x: x + half + 1, y: top + 10, z: z + half + 1 }, "minecraft:barrier");
  await fillIn("the_nether", { x: x - half, y: top, z: z - half }, { x: x + half, y: top + 9, z: z + half }, "minecraft:air");
  await fillIn("the_nether", { x: x - half, y: top - 1, z: z - half }, { x: x + half, y: top - 1, z: z + half }, "minecraft:netherrack");
  await clearSite();
}

async function kit(): Promise<void> {
  await h.wearIron();
  await h.give("iron_sword");
  await h.give("shield", 3);
  await h.give("cobblestone", 40);
  await h.give("cooked_beef", 16);
  await h.give("bow");
  await h.give("arrow", 32);
  await readyShield(arena.bot);
}

interface Way {
  label: string;
  knobs: typeof flightKnobs;
}

const WAYS: Way[] = [
  { label: "5r's flight", knobs: { shieldStops: false, mobStepCost: 0, blazeWeight: 0.5 } },
  { label: "flight, shield stops, dear steps", knobs: { shieldStops: true, mobStepCost: 3, blazeWeight: 0.5 } },
  { label: "no flight (blazes weigh nothing)", knobs: { shieldStops: false, mobStepCost: 0, blazeWeight: 0 } }
];

async function once(way: Way): Promise<{ alive: boolean; health: number; byKind: Record<string, number>; shield: Record<string, number>; started: string[] }> {
  const bot = arena.bot;
  await arena.reset();
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  await site();
  await kit();
  await inDim("the_nether", `tp ${bot.username} ${W.x + 0.5} ${W.top} ${W.z + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.onGround && bot.blockAt(bot.entity.position.offset(0, -1, 0))?.name === "netherrack", "on the site", 20000);
  // Health 12, the hunger bar below 18 (no regeneration meanwhile).
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => bot.food <= 15, "food down", 15000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd(`damage {bot} ${Math.round(bot.health - 12)} minecraft:generic`);
  await eventually(() => bot.health <= 12.5, "health 12");
  await summonArmed((command) => inDim("the_nether", command), `summon minecraft:wither_skeleton ${W.x + 0.5} ${W.top} ${W.z + 4.5} {PersistenceRequired:1b,equipment:{mainhand:{id:"minecraft:stone_sword",count:1}}}`);
  await inDim("the_nether", `summon minecraft:blaze ${W.x + 6.5} ${W.top + 3} ${W.z + 6.5} {PersistenceRequired:1b}`);
  await inDim("the_nether", `summon minecraft:blaze ${W.x - 5.5} ${W.top + 3} ${W.z + 7.5} {PersistenceRequired:1b}`);
  await eventually(() => Object.values(bot.entities).filter((e) => e.name === "blaze" || e.name === "wither_skeleton").length >= 3, "the three", 8000);
  Object.assign(flightKnobs, way.knobs);
  const byKind: Record<string, number> = {};
  const shield: Record<string, number> = {};
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const k = `${data.damage}${(data.cause as { name?: string } | null)?.name ? `/${(data.cause as { name: string }).name}` : ""}`;
    byKind[k] = (byKind[k] ?? 0) + 1;
    if (data.damage === "fireball" || data.damage === "mob_attack") shield[`${data.damage}:${data.shield}`] = (shield[`${data.damage}:${data.shield}`] ?? 0) + 1;
  });
  const started: string[] = [];
  const onStart = (d: { name: string; why: string }): void => {
    started.push(`${d.name}: ${d.why.slice(0, 80)}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  try {
    arena.body.reflexes.start();
    const until = Date.now() + 30000;
    while (Date.now() < until && bot.health > 0) await sleep(250);
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    stopHits(bot);
    Object.assign(flightKnobs, WAYS[0].knobs);
  }
  const alive = bot.health > 0;
  const health = Math.round(bot.health * 10) / 10;
  await clearSite();
  if (!alive) await eventually(() => bot.health > 0, "respawned", 15000).catch(() => undefined);
  return { alive, health, byKind, shield, started };
}

describe("a flight from a wither skeleton with two blazes at health 12 (5x, a measurement)", () => {
  test("three ways, three times each: the hurts each takes", { timeout: 15 * 60000 }, async () => {
    const rows: string[] = [];
    for (let i = 0; i < 3; i++) {
      for (const way of WAYS) {
        const r = await once(way);
        rows.push(`${way.label} #${i + 1}: ${r.alive ? "alive" : "DEAD"} at ${r.health}; ${JSON.stringify(r.byKind)}; shield ${JSON.stringify(r.shield)}; ${r.started.slice(0, 6).join(" | ")}`);
        console.log(`BLAZE FLIGHT ${rows[rows.length - 1]}`);
      }
    }
    assert.ok(rows.length === 9);
  });
});
