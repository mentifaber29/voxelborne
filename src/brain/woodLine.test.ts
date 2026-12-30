// The observation's WOOD line (6c): shown while the reserve is short, with what to do; not when it holds, not in the End.
import assert from "node:assert/strict";
import { test } from "node:test";
import { woodLine } from "./woodLine";

const obs = (dimension: string, inventory: Record<string, number>, blocks: Array<{ name: string; distance: number }> = []) => ({ dimension, inventory, blocks });

test("woodLine: short in the overworld says what is carried, what for, where the trees are and when to restock", () => {
  const line = woodLine(obs("overworld", { oak_planks: 6, stick: 4 }, [{ name: "birch_log", distance: 7.4 }]));
  assert.match(line, /^WOOD short: you carry 6 oak_planks \(6 planks' worth\)/);
  assert.match(line, /crafting tables, sticks, shields and a boat/);
  assert.match(line, /birch_log 7 blocks off/);
  assert.match(line, /mc\.collect\("\*_log", n\)/);
  assert.match(line, /before you go deep down or into the Nether, and after a death/);
  assert.match(woodLine(obs("overworld", {})), /you carry no wood/);
});

test("woodLine: 8 logs of one kind hold it (the owner, 2026-11-28: the reserve 32 planks' worth); enough planks of many kinds but none for a boat, or only stems, do not", () => {
  assert.equal(woodLine(obs("overworld", { oak_log: 8 })), "");
  assert.match(woodLine(obs("overworld", { oak_log: 5 })), /20 planks' worth\); keep 32 planks' worth or more \(8 logs\)/, "5 logs are short now");
  // 18j (woodReserve.ts WOOD_START): the first gathering and a restock 26 logs (104; wood1, 24 before it), 16 (64) on the line.
  assert.match(woodLine(obs("overworld", { oak_log: 5 })), /to 26 logs/);
  assert.equal(woodLine(obs("overworld", { spruce_log: 8, oak_planks: 3 })), "");
  assert.match(woodLine(obs("overworld", { crimson_stem: 8 })), /not 5 planks of one overworld kind for a boat/);
  assert.match(woodLine(obs("overworld", { oak_log: 4, stick: 30 })), /16 planks' worth/, "sticks count for nothing");
});

test("woodLine: in the Nether stems are the wood there but make no boat; in the End nothing", () => {
  const nether = woodLine(obs("the_nether", { stick: 2 }, [{ name: "crimson_stem", distance: 12 }]));
  assert.match(nether, /crimson_stem 12 blocks off/);
  assert.match(nether, /no boat \(boats need overworld wood\)/);
  assert.equal(woodLine(obs("the_nether", { crimson_stem: 8 })), "", "32 planks' worth of stems: not short there");
  assert.match(woodLine(obs("the_nether", { crimson_stem: 6 })), /restock 26 overworld logs when back/, "24 planks' worth: short");
  assert.equal(woodLine(obs("the_end", {})), "");
});

test("7y: no wood carried and no tree in sight at the surface: how a player looks for the first tree", () => {
  const sky = (n: number) => ({ f3: { light: { sky: n } } });
  // z1y-s1's start: terracotta and dead bushes about, 3 red sand carried.
  const start = woodLine({ ...obs("overworld", { red_sand: 3 }, [{ name: "terracotta", distance: 1 }, { name: "dead_bush", distance: 4.5 }]), ...sky(15) });
  assert.match(start, /^WOOD short: you carry no wood;/);
  assert.match(start, /From afar a tree shows by its leaves/);
  assert.match(start, /mc\.findBlocks\("\*_leaves", \{ maxDistance: 128 \}\)/);
  assert.match(start, /keep to it in a straight line for 300 to 1000 blocks/);
  assert.match(start, /after a flight go on the same way, not a new one/);
  assert.match(start, /Dead bushes give sticks but no planks/);
  assert.match(woodLine(obs("overworld", {})), /From afar a tree shows/, "no light known: as at the surface");
  assert.doesNotMatch(woodLine({ ...obs("overworld", {}, [{ name: "oak_log", distance: 9 }]), ...sky(15) }), /From afar/, "a log within 16");
  assert.doesNotMatch(woodLine({ ...obs("overworld", {}, [{ name: "birch_leaves", distance: 12 }]), ...sky(15) }), /From afar/, "leaves within 16");
  assert.doesNotMatch(woodLine({ ...obs("overworld", {}), ...sky(0) }), /From afar/, "below ground");
  assert.doesNotMatch(woodLine({ ...obs("overworld", { oak_planks: 4 }), ...sky(15) }), /From afar/, "some wood carried: it knows where trees are");
  assert.doesNotMatch(woodLine({ ...obs("the_nether", {}), ...sky(15) }), /From afar/);
});
