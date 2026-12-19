// site4 (treeLog.ts, docs/phases/site4.md): a tree's log or a building's, told by the crown the world grew. The trees of the
// overworld and the Nether that the rule must not lose (the owner: "that he can no longer mine wood in the nether"), and the
// buildings it must leave.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { BUILT_WOOD_COST, builtLogsWords, builtWood, byHand, crownCell, treeLog, type CellLook } from "./treeLog";

type Cell = { name: string; persistent?: boolean };

/** A little world: every cell set is what it holds, every other one air; `unheld` cells are not held by the client. */
function world(cells: Array<[number, number, number, Cell]>, unheld: Array<[number, number, number]> = []): CellLook {
  const map = new Map(cells.map(([x, y, z, c]) => [`${x},${y},${z}`, c]));
  const out = new Set(unheld.map(([x, y, z]) => `${x},${y},${z}`));
  return (p) => (out.has(`${p.x},${p.y},${p.z}`) ? null : (map.get(`${p.x},${p.y},${p.z}`) ?? { name: "air" }));
}

const leaf = (name = "oak_leaves", persistent = false): Cell => ({ name, persistent });
const log = (name = "oak_log"): Cell => ({ name });

/** A trunk of `height` logs from y 64 at (0, 0) with a crown of `crown` round and over its top, on grass. */
function tree(height: number, kind = "oak_log", crown: Cell = leaf()): Array<[number, number, number, Cell]> {
  const cells: Array<[number, number, number, Cell]> = [[0, 63, 0, { name: "grass_block" }]];
  for (let y = 64; y < 64 + height; y++) cells.push([0, y, 0, log(kind)]);
  const top = 64 + height - 1;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) cells.push([dx, top, dz, crown], [dx, top + 1, dz, crown]);
  cells.push([0, top + 1, 0, crown]);
  return cells;
}

test("site4: an oak's every log is a tree's, planks beside it or not; leaves a hand set with planks beside: a building's", () => {
  const grown = world(tree(5));
  for (let y = 64; y < 69; y++) assert.equal(treeLog(grown, new Vec3(0, y, 0)), "tree", `log at y ${y}`);
  assert.equal(treeLog(world([...tree(5), [1, 64, 0, { name: "oak_fence" }]]), new Vec3(0, 64, 0)), "tree", "a garden's fence at a tree");
  // Leaves a hand set and nothing else made by a hand (a test's tree, a player's garden tree): as before site4.
  assert.equal(treeLog(world(tree(5, "oak_log", leaf("oak_leaves", true))), new Vec3(0, 64, 0)), "tree");
  assert.equal(treeLog(world([...tree(5, "oak_log", leaf("oak_leaves", true)), [1, 65, 0, { name: "oak_planks" }]]), new Vec3(0, 64, 0)), "built");
  assert.equal(treeLog(grown, new Vec3(5, 64, 5)), null, "air is no log");
});

test("site4: with no crown and nothing made by a hand (a stump, a fallen log, a test's column on stone) a log is taken as before", () => {
  assert.equal(treeLog(world([[0, 63, 0, { name: "stone" }], [0, 64, 0, log()], [0, 65, 0, log()]]), new Vec3(0, 64, 0)), "tree");
  const fallen: Array<[number, number, number, Cell]> = [[0, 64, 0, log()], [1, 64, 0, log()], [2, 64, 0, log()], [1, 65, 0, { name: "moss_carpet" }]];
  assert.equal(treeLog(world(fallen), new Vec3(1, 64, 0)), "tree");
  // A stump with the bot's own crafting table beside it: the bot's own block says nothing.
  const stump = world([[0, 64, 0, log()], [1, 64, 0, { name: "crafting_table" }]]);
  assert.equal(treeLog(stump, new Vec3(0, 64, 0)), "built");
  assert.equal(treeLog(stump, new Vec3(0, 64, 0), undefined, (p) => p.x === 1 && p.y === 64 && p.z === 0), "tree");
});

test("site4: the Nether's fungi are trees by their wart blocks and lights, a huge mushroom by its cap", () => {
  assert.equal(treeLog(world(tree(7, "crimson_stem", { name: "nether_wart_block" })), new Vec3(0, 64, 0)), "tree");
  assert.equal(treeLog(world(tree(9, "warped_stem", { name: "warped_wart_block" })), new Vec3(0, 65, 0)), "tree");
  const lit = tree(6, "crimson_stem", { name: "air" });
  lit.push([1, 69, 0, { name: "shroomlight" }]);
  assert.equal(treeLog(world(lit), new Vec3(0, 64, 0)), "tree");
  assert.equal(treeLog(world(tree(5, "mushroom_stem", { name: "red_mushroom_block" })), new Vec3(0, 64, 0)), "tree");
  // A crimson stem with nothing of a fungus at it: as before; in a wall of crimson planks: a building's.
  assert.equal(treeLog(world(tree(4, "crimson_stem", { name: "air" })), new Vec3(0, 64, 0)), "tree");
  assert.equal(treeLog(world([...tree(4, "crimson_stem", { name: "air" }), [0, 64, 1, { name: "crimson_planks" }]]), new Vec3(0, 64, 0)), "built");
});

test("site4: an acacia's bend, a 2x2 trunk past a creaking heart, a mangrove on its roots, a jungle giant", () => {
  // Acacia: three logs up, then two diagonally up and aside, the crown at the end.
  const acacia: Array<[number, number, number, Cell]> = [[0, 64, 0, log("acacia_log")], [0, 65, 0, log("acacia_log")], [0, 66, 0, log("acacia_log")], [1, 67, 1, log("acacia_log")], [2, 68, 2, log("acacia_log")], [2, 69, 2, leaf("acacia_leaves")]];
  assert.equal(treeLog(world(acacia), new Vec3(0, 64, 0)), "tree");
  // Pale oak 2x2, the column at (0, 0) cut by a creaking heart at y 66; the crown over the others.
  const pale: Array<[number, number, number, Cell]> = [];
  for (const [x, z] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) for (let y = 64; y < 72; y++) pale.push([x, y, z, x === 0 && z === 0 && y === 66 ? { name: "creaking_heart" } : log("pale_oak_log")]);
  for (const [x, z] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) pale.push([x, 72, z, leaf("pale_oak_leaves")]);
  assert.equal(treeLog(world(pale), new Vec3(0, 64, 0)), "tree", "under the creaking heart");
  assert.equal(treeLog(world(pale), new Vec3(1, 64, 1)), "tree");
  const mangrove = tree(6, "mangrove_log", leaf("mangrove_leaves"));
  mangrove.push([0, 63, 0, { name: "mangrove_roots" }]);
  assert.equal(treeLog(world(mangrove), new Vec3(0, 64, 0)), "tree");
  assert.equal(treeLog(world(tree(30, "jungle_log", leaf("jungle_leaves"))), new Vec3(0, 64, 0)), "tree");
  assert.equal(treeLog(world(tree(6, "cherry_log", leaf("cherry_leaves"))), new Vec3(0, 66, 0)), "tree");
  assert.equal(treeLog(world(tree(5, "oak_log", leaf("flowering_azalea_leaves"))), new Vec3(0, 64, 0)), "tree");
});

test("site4: a house's posts and beams are a building's, a stripped log always; a village's post by its glass", () => {
  // Four posts of spruce 3 high, beams round the top, a roof of planks over it.
  const house: Array<[number, number, number, Cell]> = [];
  for (const [x, z] of [[0, 0], [4, 0], [0, 4], [4, 4]] as const) for (let y = 64; y < 67; y++) house.push([x, y, z, log("spruce_log")]);
  for (let i = 1; i < 4; i++) house.push([i, 66, 0, log("spruce_log")], [i, 66, 4, log("spruce_log")], [0, 66, i, log("spruce_log")], [4, 66, i, log("spruce_log")]);
  for (let x = -1; x <= 5; x++) for (let z = -1; z <= 5; z++) house.push([x, 67, z, { name: "spruce_planks" }]);
  const w = world(house);
  assert.equal(treeLog(w, new Vec3(0, 64, 0)), "built", "a post");
  assert.equal(treeLog(w, new Vec3(2, 66, 0)), "built", "a beam");
  assert.equal(treeLog(world([[0, 64, 0, log("stripped_oak_log")], [0, 65, 0, leaf()]]), new Vec3(0, 64, 0)), "built");
  assert.equal(treeLog(world([[0, 64, 0, log()], [0, 65, 0, log()], [1, 65, 0, { name: "glass_pane" }]]), new Vec3(0, 64, 0)), "built");
  assert.equal(treeLog(world([[0, 64, 0, log()], [0, 65, 0, log()], [0, 65, 1, { name: "wall_torch" }]]), new Vec3(0, 64, 0)), "built");
});

test("site4: a cell on the way the client does not hold says nothing; the answers of a search are kept", () => {
  const w = world([[0, 64, 0, log()], [0, 65, 0, log()]], [[0, 66, 0]]);
  assert.equal(treeLog(w, new Vec3(0, 64, 0)), "tree");
  const seen = new Map<string, "tree" | "built">();
  const grown = world(tree(5));
  assert.equal(treeLog(grown, new Vec3(0, 64, 0), seen), "tree");
  assert.equal(seen.get("0,68,0"), "tree", "the column's logs answered with it");
});

test("site4: what a hand makes", () => {
  for (const name of ["oak_planks", "glass", "red_stained_glass_pane", "torch", "wall_torch", "lantern", "ladder", "chest", "white_carpet", "cyan_wool"]) assert.equal(byHand(name), true, name);
  for (const name of ["moss_carpet", "pale_moss_carpet", "stone", "grass_block", "oak_leaves", "vine", "cobblestone", "mangrove_roots"]) assert.equal(byHand(name), false, name);
});

test("site4: what a crown is", () => {
  assert.equal(crownCell(leaf("birch_leaves", false)), true);
  assert.equal(crownCell(leaf("birch_leaves", true)), false);
  assert.equal(crownCell({ name: "warped_wart_block" }), true);
  assert.equal(crownCell({ name: "vine" }), false);
  assert.equal(crownCell(null), null);
});

test("site4: the walk's plan goes round a building's wood, not round a tree, stone or a carpet of moss", () => {
  for (const name of ["oak_planks", "spruce_stairs", "birch_slab", "oak_fence", "dark_oak_door", "jungle_trapdoor", "stripped_oak_log", "oak_wood", "white_wool", "bookshelf", "crafting_table", "red_bed", "crimson_planks"]) assert.equal(builtWood(name), true, name);
  for (const name of ["oak_log", "crimson_stem", "warped_stem", "stone_bricks", "cobblestone", "nether_brick_fence", "moss_carpet", "oak_leaves", "dirt"]) assert.equal(builtWood(name), false, name);
  assert.equal(builtWood("oak_log", "y"), false, "a log upright");
  assert.equal(builtWood("oak_log", "x"), true, "a log lying");
  assert.ok(BUILT_WOOD_COST >= 10);
});

test("site4: the words of the logs left out", () => {
  assert.equal(builtLogsWords(0, null), "");
  assert.match(builtLogsWords(12, { x: 145, y: 64, z: 44 }), /12 logs left out as a building's.*nearest at \(145, 64, 44\).*mc\.mine/);
});
