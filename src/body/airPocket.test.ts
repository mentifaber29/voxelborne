// Air without doors (4o2): the ways to air under a ceiling and the air each needs, in worlds of the
// game's own block states built in memory; the air reflex's early trigger from them.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { airNeeded, airWays, noteAir, pocketWays, wayBack, airTrailOf } from "./airPocket";
import { airRunningOut } from "./underwater";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromProperties(name: string, props: Record<string, unknown>, biome: number): Block };
const data = require("minecraft-data")("1.21.11") as { itemsByName: Record<string, { id: number }> };
/* eslint-enable @typescript-eslint/no-require-imports */

const cache = new Map<string, Block>();
function make(name: string): Block {
  let b = cache.get(name);
  if (!b) {
    b = BlockFor.fromProperties(name, name === "water" ? { level: 0 } : {}, 0);
    cache.set(name, b);
  }
  return b;
}

type World = (p: Vec3) => Block | null;

/**
 * A flooded tunnel two high along x at z 0 (its floor at y 0, the water in y 1 and 2), cut through
 * `rock`; `over` is what lies over the ceiling block at y 3 (water: a thin roof under the sea).
 */
function tunnel(rock = "stone", over = rock): World {
  return (p: Vec3) => {
    const cell = (name: string): Block => {
      const b = make(name);
      return Object.assign(Object.create(Object.getPrototypeOf(b)), b, { position: p.clone() }) as Block;
    };
    if (p.z === 0 && Math.abs(p.x) <= 20 && (p.y === 1 || p.y === 2)) return cell("water");
    if (p.y === 4 && over !== rock) return cell(over);
    return cell(rock);
  };
}

function botIn(world: World, oxygen: number, tools: string[] = [], at = new Vec3(0.5, 1, 0.5), onGround = true): Bot {
  const items = tools.map((name) => ({ name, type: data.itemsByName[name].id, count: 1 }));
  return {
    oxygenLevel: oxygen,
    entity: { position: at, velocity: new Vec3(0, 0, 0), onGround, effects: {} },
    inventory: { items: () => items },
    blockAt: world
  } as unknown as Bot;
}

test("in a flooded tunnel of stone with an iron pickaxe: the quickest pocket is one block out of the ceiling, about 2.5 s at the under-water speed", () => {
  const bot = botIn(tunnel(), 10, ["iron_pickaxe"]);
  const ways = pocketWays(bot);
  assert.deepEqual(ways.map((w) => w.kind), ["ceiling", "wall", "wall", "floor"], JSON.stringify(ways.map((w) => [w.kind, w.seconds])));
  const ceiling = ways[0];
  assert.equal(ceiling.kind, "ceiling");
  assert.deepEqual(ceiling.kind === "ceiling" && [ceiling.dig.x, ceiling.dig.y, ceiling.dig.z], [0, 3, 0]);
  // Stone with an iron pickaxe: 0.4 s dry, five times that with the eyes in water.
  assert.ok(ceiling.seconds > 2 && ceiling.seconds < 3.2, `${ceiling.seconds}`);
  assert.ok(ways[1].seconds > 5 && ways[1].seconds < 8, `the nook ${ways[1].seconds}`);
  // The nook is shut with what it digs: the stone's cobblestone.
  assert.equal(ways[1].kind === "wall" && ways[1].sealWith, "cobblestone");
});

test("under a thin roof with the sea over it, no pocket goes into the ceiling (the sea would come in): the nook into the wall", () => {
  const bot = botIn(tunnel("stone", "water"), 10, ["iron_pickaxe"]);
  const ways = pocketWays(bot);
  assert.equal(ways[0].kind, "wall", JSON.stringify(ways.map((w) => w.kind)));
  assert.ok(!ways.some((w) => w.kind === "ceiling"));
});

test("the tool counts: a wooden pickaxe takes much longer; by hand in stone no pocket lasts in a full breath", () => {
  const iron = pocketWays(botIn(tunnel(), 10, ["iron_pickaxe"]))[0].seconds;
  const wood = pocketWays(botIn(tunnel(), 10, ["wooden_pickaxe"]))[0].seconds;
  assert.ok(wood > iron * 2, `wood ${wood}, iron ${iron}`);
  const hand = botIn(tunnel(), 10, []);
  assert.ok(pocketWays(hand)[0].seconds > 15, `${pocketWays(hand)[0].seconds}`);
  assert.deepEqual(airWays(hand), []);
  assert.equal(airNeeded(hand), null);
  // Dirt by hand: a few seconds.
  const dirt = pocketWays(botIn(tunnel("dirt"), 10, []))[0];
  assert.ok(dirt.kind === "ceiling" && dirt.seconds < 6, `${dirt.seconds}`);
});

test("the trail of air: a point per block moved, the newest last", () => {
  const own: Array<{ x: number; y: number; z: number; t: number }> = [];
  noteAir(own, { x: -14.5, y: 1, z: 0.5 }, 1000);
  noteAir(own, { x: -14.6, y: 1, z: 0.5 }, 1100);
  assert.equal(own.length, 1, "a point per block moved");
  assert.equal(own[0].t, 1100);
  noteAir(own, { x: -12.5, y: 1, z: 0.5 }, 1200);
  assert.equal(own.length, 2);
  // Three minutes on, the old points go.
  noteAir(own, { x: -5.5, y: 1, z: 0.5 }, 1200 + 180001);
  assert.deepEqual(own.map((p) => p.x), [-5.5]);
});

/** A bot whose trail of air ends at `air`. */
function trailed(world: World, oxygen: number, tools: string[], air: { x: number; y: number; z: number } | null): Bot {
  const bot = botIn(world, oxygen, tools);
  if (air) noteAir(airTrailOf(bot), air, Date.now());
  return bot;
}

test("the trail's last air 20 back: the way back, about 7 s; preferred to the pocket", () => {
  const bot = trailed(tunnel(), 12, ["iron_pickaxe"], { x: -19.5, y: 1, z: 0.5 });
  const back = wayBack(bot);
  assert.ok(back && back.kind === "back" && back.seconds > 6 && back.seconds < 8.5, JSON.stringify(back));
  assert.equal(airWays(bot)[0].kind, "back");
});

test("the trigger under a ceiling without doors: as soon as the air is what the first way needs; in open water as before (6 of 20)", () => {
  // The tunnel with an iron pickaxe: the ceiling's pocket, about 2.5 s and 2 of margin: at 6 of 20 as before.
  for (let oxygen = 20; oxygen >= 0; oxygen--) {
    const bot = botIn(tunnel(), oxygen, ["iron_pickaxe"]);
    const need = airNeeded(bot)!;
    assert.equal(airRunningOut(bot, 6), oxygen <= 6 || (oxygen * 15) / 20 <= need, `iron, air ${oxygen}, need ${need}`);
  }
  // A wooden pickaxe: earlier, at about 11.
  const fired = (tools: string[], world: World): number => {
    for (let oxygen = 20; oxygen >= 0; oxygen--) if (airRunningOut(botIn(world, oxygen, tools), 6)) return oxygen;
    return -1;
  };
  const wood = fired(["wooden_pickaxe"], tunnel());
  assert.ok(wood >= 9 && wood <= 13, `wooden pickaxe: at ${wood}`);
  // Under the thin roof (the nook, about 6.5 s): at about 11 with an iron pickaxe.
  const nook = fired(["iron_pickaxe"], tunnel("stone", "water"));
  assert.ok(nook >= 9 && nook <= 13, `the nook: at ${nook}`);
  // By hand in stone: no way lasts; at 6 as before.
  assert.equal(fired([], tunnel()), 6);
  // The way back 20 blocks: at about 12.
  const backAt = (() => {
    for (let oxygen = 20; oxygen >= 0; oxygen--) if (airRunningOut(trailed(tunnel(), oxygen, ["iron_pickaxe"], { x: -19.5, y: 1, z: 0.5 }), 6)) return oxygen;
    return -1;
  })();
  assert.ok(backAt >= 11 && backAt <= 14, `back: at ${backAt}`);
});

test("under a ceiling without doors and with no way that lasts (by hand in stone, no trail): the reflex swims up as before, touching nothing else", async () => {
  const { breatheUnderWater } = await import("./underwater");
  const untouched = (): never => {
    throw new Error("touched the bot");
  };
  const bot = Object.assign(botIn(tunnel(), 5, []), { dig: untouched, placeBlock: untouched, equip: untouched, lookAt: untouched, setControlState: untouched });
  let swum = 0;
  const out = await breatheUnderWater({ bot, signal: new AbortController().signal } as never, async () => {
    swum++;
    return "swam up to air";
  });
  assert.equal(out, "swam up to air");
  assert.equal(swum, 1);
});

test("the swim's air stops without doors: ceiling pockets along a flooded tunnel 40 long with a pickaxe; none by hand or under a thin roof", async () => {
  const { pocketStops, wetStretches } = await import("./swim");
  const cells = Array.from({ length: 41 }, (_, i) => new Vec3(i - 20, 1, 0));
  const kit = (tools: string[]) => ({ items: tools.map((name) => ({ name, type: data.itemsByName[name].id })), effects: {} });
  const world = tunnel();
  const stretch = wetStretches(world, cells)[0];
  assert.ok(stretch && stretch.seconds > 9, JSON.stringify(stretch));
  const stops = pocketStops(world, cells, stretch, kit(["iron_pickaxe"]));
  assert.ok(stops && stops.length >= 1, `stops ${JSON.stringify(stops)}`);
  assert.equal(pocketStops(world, cells, stretch, kit([])), null, "by hand in stone");
  assert.equal(pocketStops(tunnel("stone", "water"), cells, stretch, kit(["iron_pickaxe"])), null, "a thin roof with the sea over it");
});

test("into the water from a dry nook: the stone between dug, at the feet and the head; none through bedrock or with no water near", async () => {
  const { openingToward } = await import("./swim");
  // The tunnel's water at x -20 to 20 (z 0); a dry nook at z 2 (x 0), one block of stone (z 1) between.
  const base = tunnel();
  const nook = (p: Vec3): Block => (p.x === 0 && p.z === 2 && (p.y === 1 || p.y === 2) ? make("air") : base(p)!);
  const cells = openingToward(nook, { x: 0.5, y: 1.1, z: 2.5 }, { x: 0.5, y: 1, z: 0.5 });
  assert.deepEqual(cells?.map((c) => [c.x, c.y, c.z]), [[0, 1, 1], [0, 2, 1]]);
  const hard = (p: Vec3): Block => (p.x === 0 && p.z === 1 && p.y === 1 ? make("bedrock") : nook(p));
  assert.equal(openingToward(hard, { x: 0.5, y: 1.1, z: 2.5 }, { x: 0.5, y: 1, z: 0.5 }), null);
  const dry = (p: Vec3): Block => (p.y === 1 || p.y === 2 ? (p.x === 0 && p.z === 2 ? make("air") : make("stone")) : make("stone"));
  assert.equal(openingToward(dry, { x: 0.5, y: 1.1, z: 2.5 }, { x: 0.5, y: 1, z: -2.5 }), null);
});
