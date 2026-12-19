// Round 8a (z2b-s3, drowned at 18.59 min by a cave's wall with no door, 3 planks, 5 logs and a crafting table): the
// door made for air (doorPlan.ts, doorAir.ts), where its table goes at the run's own spot (the fixture read from
// server 3's region file), the air reflex's early trigger counting the making, the way back's air checked
// (airPocket.ts), and the kit's doors (earlyGear.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { airCameBack } from "./airPocket";
import { doorMaking } from "./doorPlan";
import { tableCells } from "./doorAir";
import { doorKitPlan, earlyGearPlan, type GearView } from "./earlyGear";
import { readSite, siteLookup } from "./testing/siteFixture";
import { airRunningOut, doorMakingNeed } from "./underwater";
import { bodyCells, wayUpCells } from "./wayOut";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromProperties(name: string, props: Record<string, unknown>, biome: number): Block };
const data = require("minecraft-data")("1.21.11") as { itemsByName: Record<string, { id: number }> };
/* eslint-enable @typescript-eslint/no-require-imports */

/** The run's inventory at 17.89 min, the first air reaction's start. */
const RUN: Record<string, number> = {
  leather_boots: 1, leaf_litter: 4, raw_iron: 9, oak_log: 5, andesite: 2, crafting_table: 1, granite: 24, diorite: 25, stick: 1, furnace: 1, raw_copper: 8,
  oak_planks: 3, arrow: 3, bone: 3, pointed_dripstone: 2, cobblestone: 150, stone_pickaxe: 3, stone_sword: 1, cooked_beef: 5
};

test("8a: the run's 3 planks, 5 logs and crafting table make oak doors: one log cut into planks, the table carried", () => {
  assert.deepEqual(doorMaking(RUN, false), { door: "oak_door", planks: "oak_planks", cut: { log: "oak_log", count: 1 }, table: "carried" });
  // A table at hand counts first.
  assert.equal(doorMaking(RUN, true)?.table, "at_hand");
});

test("8a: no door is made with one carried, nor of too little wood: without a table 6 planks for the door and 4 for the table", () => {
  assert.equal(doorMaking({ ...RUN, oak_door: 1 }, false), null);
  assert.equal(doorMaking({ iron_door: 2, oak_planks: 20 }, false), null);
  assert.equal(doorMaking({ oak_planks: 5, crafting_table: 1 }, false), null);
  assert.deepEqual(doorMaking({ oak_planks: 6, crafting_table: 1 }, false), { door: "oak_door", planks: "oak_planks", cut: null, table: "carried" });
  assert.equal(doorMaking({ oak_planks: 9 }, false), null);
  assert.deepEqual(doorMaking({ oak_planks: 10 }, false), { door: "oak_door", planks: "oak_planks", cut: null, table: "made" });
  assert.deepEqual(doorMaking({ oak_planks: 2, oak_log: 2 }, false), { door: "oak_door", planks: "oak_planks", cut: { log: "oak_log", count: 2 }, table: "made" });
});

test("8a: the kind that cuts the fewest logs; no bamboo, no stripped logs, no door the game does not have", () => {
  assert.equal(doorMaking({ spruce_planks: 6, oak_log: 3, crafting_table: 1 }, false)?.door, "spruce_door");
  assert.equal(doorMaking({ spruce_planks: 2, birch_planks: 4, birch_log: 1, spruce_log: 1, crafting_table: 1 }, false)?.door, "birch_door");
  assert.equal(doorMaking({ bamboo_planks: 20, crafting_table: 1 }, false), null);
  assert.equal(doorMaking({ stripped_oak_log: 4, crafting_table: 1 }, false), null);
  assert.equal(doorMaking({ crimson_stem: 2, crafting_table: 1 }, false)?.door, "crimson_door");
  assert.equal(doorMaking({ oak_planks: 8, crafting_table: 1 }, false, (n) => n !== "oak_door"), null);
});

test("8a: at the run's spot the table goes into the water beside the bot, never into its body or its way up, nor into the cave's dry cell east (the way out)", () => {
  const site = siteLookup(readSite("8a-z2b-fall"));
  const blockAt = site as unknown as (p: Vec3) => Block | null;
  const feet = { x: 13874.3, y: -9, z: -10018.3 };
  const cells = tableCells(blockAt, feet);
  assert.ok(cells.length > 0, "a cell for the table");
  const key = (c: { x: number; y: number; z: number }): string => `${c.x},${c.y},${c.z}`;
  const forbidden = new Set([...bodyCells(feet), ...wayUpCells(blockAt, feet)].map(key));
  for (const c of cells) assert.ok(!forbidden.has(key(c.cell)), `not into the body nor the way up: ${key(c.cell)}`);
  // Each clicked block is solid and touches the cell by the face given.
  for (const c of cells) {
    assert.equal(site(c.against)?.boundingBox, "block", key(c.against));
    assert.deepEqual(key(c.against.plus(c.face)), key(c.cell));
  }
  for (const c of cells) assert.equal(site(c.cell)?.name, "water", key(c.cell));
  assert.ok(!cells.some((c) => key(c.cell) === "13875,-9,-10019" || key(c.cell) === "13875,-8,-10019"), `not the dry cells east: ${cells.map((c) => key(c.cell)).join(" ")}`);
  // The feet's height first.
  assert.equal(cells[0].cell.y, -9);
});

test("8a: the way back's air counts only when it came back: 15 or more, or 3 more with the eyes out now", () => {
  assert.equal(airCameBack(6, 15, false), true);
  assert.equal(airCameBack(6, 9, true), true);
  assert.equal(airCameBack(6, 8, true), false);
  // z2b-s3's nine reactions: the eyes out for a moment at the way's end, the air never above its start.
  assert.equal(airCameBack(6, 4, false), false);
  assert.equal(airCameBack(0, 0, true), false);
});

const cache = new Map<string, Block>();
function make(name: string): Block {
  let b = cache.get(name);
  if (!b) cache.set(name, (b = BlockFor.fromProperties(name, name === "water" ? { level: 0 } : {}, 0)));
  return b;
}

/** A flooded tunnel two high along x at z 0 (floor y 0, water y 1 and 2) in obsidian: no pocket can be dug, no trail. */
function sealedTunnel(p: Vec3): Block {
  const name = p.z === 0 && Math.abs(p.x) <= 20 && (p.y === 1 || p.y === 2) ? "water" : "obsidian";
  const b = make(name);
  return Object.assign(Object.create(Object.getPrototypeOf(b)), b, { position: p.clone() }) as Block;
}

function botWith(oxygen: number, carried: Record<string, number>): Bot {
  const items = Object.entries(carried).map(([name, count]) => ({ name, type: data.itemsByName[name].id, count }));
  const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
  items.forEach((item, i) => (slots[9 + i] = item));
  return {
    oxygenLevel: oxygen,
    entity: { position: new Vec3(0.5, 1, 0.5), velocity: new Vec3(0, 0, 0), onGround: true, effects: {} },
    inventory: { items: () => items, slots },
    registry: { itemsByName: data.itemsByName },
    blockAt: sealedTunnel
  } as unknown as Bot;
}

test("8a: under a ceiling with no way to air, the makings of a door bring the air reflex at 9 of 20 (its making and the place, 7 s), not at 6", () => {
  const first = (carried: Record<string, number>): number => {
    for (let oxygen = 20; oxygen >= 0; oxygen--) if (airRunningOut(botWith(oxygen, carried), 6)) return oxygen;
    return -1;
  };
  assert.equal(doorMakingNeed(botWith(12, { oak_planks: 3, oak_log: 5, crafting_table: 1 })), 7);
  assert.equal(first({ oak_planks: 3, oak_log: 5, crafting_table: 1, stone_pickaxe: 3 }), 9);
  // Without the wood (or with a door, the 4o trigger's own), as before.
  assert.equal(first({ oak_planks: 3, crafting_table: 1, stone_pickaxe: 3 }), 6);
  assert.equal(doorMakingNeed(botWith(12, { oak_door: 1, oak_planks: 20, crafting_table: 1 })), null);
});

const BARE = { head: null, torso: null, legs: null, feet: null };
const view = (carried: Record<string, number>, more: Partial<GearView> = {}): GearView => ({ worn: { ...BARE }, offHand: null, carried, tableNear: false, free: 10, ...more });

test("8a: the kit's doors: none carried and the wood for a door craft beyond the 32 planks' worth kept", () => {
  // The run's 23 planks' worth: the reserve would go short, no doors (the air reflex makes one where it needs it).
  const short = doorKitPlan(view(RUN));
  assert.equal(short.plan, null);
  assert.match(short.why, /23 planks' worth of wood, 32 kept/);
  const plenty = doorKitPlan(view({ ...RUN, oak_log: 11 }));
  assert.deepEqual(plenty.plan, { door: "oak_door", planks: "oak_planks", cut: { log: "oak_log", count: 1 } });
  assert.equal(doorKitPlan(view({ ...RUN, oak_log: 11, oak_door: 3 })).plan, null);
  assert.match(doorKitPlan(view({ ...RUN, oak_log: 11 }, { free: 0 })).why, /no room/);
  // Last of the second tier: with nothing else to do, the moment makes them.
  const { plan, why } = earlyGearPlan(view({ oak_log: 11, oak_planks: 3, crafting_table: 1, stone_pickaxe: 2, cobblestone: 20 }, { pickaxes: [{ name: "stone_pickaxe", left: 1 }, { name: "stone_pickaxe", left: 1 }] }));
  assert.deepEqual(plan?.doors, { door: "oak_door", planks: "oak_planks", cut: { log: "oak_log", count: 1 } }, why);
  assert.match(why, /3 oak_door made of 6 oak_planks \(air under water\)/);
});
