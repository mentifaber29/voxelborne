// Round w1: a structure laid over the world (the diff), and the order a survival player builds it in.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { blockDataFor } from "./blockData";
import { UNSEEN, blockState, isAir, parseBlockState, type BlockState } from "./blockState";
import { describeDiff, diffStructure, type WorldLookup } from "./diff";
import { buildOrder, heldNow, type BuildStep } from "./order";
import { readSchematic, stateAt, structureFrom, type Structure } from "./schematic";

const data = blockDataFor();
const AIR = blockState("air");
const k = (p: Vec3Like): string => `${p.x},${p.y},${p.z}`;

/** A flat world: stone below y 0, air above, and the blocks given. */
function world(blocks: Record<string, string> = {}, unknown: string[] = []): WorldLookup {
  const map = new Map(Object.entries(blocks).map(([pos, text]) => [pos, parseBlockState(text)]));
  return (p) => (unknown.includes(k(p)) ? null : map.get(k(p)) ?? (p.y < 0 ? blockState("stone") : AIR));
}

/** A structure from layers of rows: one character a cell, by a legend. */
function build(layers: string[][], legend: Record<string, string>): Structure {
  const size = { x: layers[0][0].length, y: layers.length, z: layers[0].length };
  return structureFrom(size, 4671, (x, y, z) => parseBlockState(legend[layers[y][z][x]] ?? "air"));
}

const at = (steps: BuildStep[], kind: string, pos: Vec3Like): number => steps.findIndex((s) => s.kind === kind && k(s.pos) === k(pos));

test("a hut on empty ground: floor first, walls on it, the torch once its wall stands", () => {
  const hut = build(
    [
      ["ccc", "ccc", "ccc"],
      ["ccc", "cTc", "c.c"]
    ],
    { c: "cobblestone", T: "wall_torch[facing=south]", ".": "air" }
  );
  const diff = diffStructure(hut, { x: 0, y: 0, z: 0 }, world(), data);
  assert.deepEqual(diff.counts, { place: 17, replace: 0, dig: 0, drain: 0, adjust: 0 });
  assert.equal(diff.matching, 1, "the doorway's air is air already");
  const { steps, unsupported, skipped } = buildOrder(diff, world(), data);
  assert.deepEqual([unsupported, skipped], [[], []]);
  assert.equal(steps.length, 17);
  assert.ok(steps.slice(0, 9).every((s) => s.pos.y === 0 && s.against?.face === "up"), "the floor on the ground, clicked from above");
  const torch = at(steps, "place", { x: 1, y: 1, z: 1 });
  assert.ok(torch > at(steps, "place", { x: 1, y: 1, z: 0 }), "after the wall it hangs on");
  assert.deepEqual(steps[torch].against, { pos: { x: 1, y: 1, z: 0 }, face: "south" });
  assert.deepEqual(steps[torch].items, { torch: 1 });
});

test("a bridge out over a drop is placed from the bank outwards, each block against the last", () => {
  const bridge = build([["ppp"]], { p: "oak_planks" });
  const ground = (p: Vec3Like): BlockState | null => (p.y < 0 && p.x <= 0 ? blockState("stone") : AIR);
  const { steps, unsupported } = buildOrder(diffStructure(bridge, { x: 0, y: 0, z: 0 }, ground, data), ground, data);
  assert.deepEqual(unsupported, []);
  assert.deepEqual(steps.map((s) => [s.pos.x, s.against?.face]), [[0, "up"], [1, "east"], [2, "east"]]);
});

test("a hanging lantern waits for the ceiling above it; a block nothing holds is listed, not placed", () => {
  const room = build(
    [
      ["s."],
      ["sL"],
      ["ss"]
    ],
    { s: "stone_bricks", L: "lantern[hanging=true,waterlogged=false]" }
  );
  const ground = (p: Vec3Like): BlockState | null => (p.y < 0 && p.x === 0 ? blockState("stone") : AIR);
  const { steps, unsupported } = buildOrder(diffStructure(room, { x: 0, y: 0, z: 0 }, ground, data), ground, data);
  assert.deepEqual(unsupported, []);
  const lantern = at(steps, "place", { x: 1, y: 1, z: 0 });
  assert.ok(lantern > at(steps, "place", { x: 1, y: 2, z: 0 }), "after the ceiling");
  assert.deepEqual(steps[lantern].against?.face, "down", "the ceiling's underside");

  const floating = build([["."], ["."], ["g"]], { g: "glass" });
  const order = buildOrder(diffStructure(floating, { x: 0, y: 0, z: 0 }, world(), data), world(), data);
  assert.deepEqual([order.steps, order.unsupported.map((c) => c.pos)], [[], [{ x: 0, y: 2, z: 0 }]]);
});

test("what goes is gone first: water drained, then blocks dug from the top; a wrong block is dug and placed again", () => {
  const empty = build([[".."], [".."], [".."]], {});
  const w = world({ "0,0,0": "stone", "0,1,0": "dirt", "0,2,0": "sand", "1,0,0": "water[level=0]" });
  const diff = diffStructure(empty, { x: 0, y: 0, z: 0 }, w, data);
  assert.deepEqual(diff.counts, { place: 0, replace: 0, dig: 3, drain: 1, adjust: 0 });
  const { steps } = buildOrder(diff, w, data);
  assert.deepEqual(steps.map((s) => `${s.kind} ${s.pos.x},${s.pos.y}`), ["drain 1,0", "dig 0,2", "dig 0,1", "dig 0,0"]);

  const wall = build([["c"]], { c: "cobblestone" });
  const dirt = world({ "0,0,0": "dirt" });
  const replaced = buildOrder(diffStructure(wall, { x: 0, y: 0, z: 0 }, dirt, data), dirt, data);
  assert.deepEqual(replaced.steps.map((s) => s.kind), ["dig", "place"]);
});

test("sand needs a block under it; plants and grass a block replaces are placed into, not dug", () => {
  const tower = build([["s"], ["S"]], { s: "stone", S: "sand" });
  const w = world({ "0,0,0": "short_grass" });
  const diff = diffStructure(tower, { x: 0, y: 0, z: 0 }, w, data);
  assert.deepEqual(diff.counts.place, 2, "into the grass");
  const { steps } = buildOrder(diff, w, data);
  assert.deepEqual(steps.map((s) => s.state?.name), ["stone", "sand"]);
  const overhang = build([["s", "S"]], { s: "stone", S: "sand" });
  const flat = buildOrder(diffStructure(overhang, { x: 0, y: 5, z: 0 }, world({ "0,4,0": "stone", "0,4,1": "air" }), data), world({ "0,4,0": "stone" }), data);
  assert.deepEqual(flat.unsupported.map((c) => c.target.name), ["sand"], "beside a block is not under it");
});

test("a door: its upper half comes with it, a wrong open is set at the end; the liquid is poured last", () => {
  const door = build([["d", "w"], ["D", "."]], { d: "oak_door[facing=north,half=lower,hinge=left,open=true,powered=false]", D: "oak_door[facing=north,half=upper,hinge=left,open=true,powered=false]", w: "water[level=0]" });
  const empty = diffStructure(door, { x: 0, y: 0, z: 0 }, world(), data);
  assert.equal(empty.ignored, 1, "the upper half");
  const { steps } = buildOrder(empty, world(), data);
  assert.deepEqual(steps.map((s) => s.kind), ["place", "pour"]);
  assert.deepEqual(steps[0].items, { oak_door: 1 });

  const closed = world({ "0,0,0": "oak_door[facing=north,half=lower,hinge=right,open=false,powered=false]", "0,1,0": "oak_door[facing=north,half=upper,hinge=right,open=false,powered=false]", "0,0,1": "water[level=0]" });
  const diff = diffStructure(door, { x: 0, y: 0, z: 0 }, closed, data);
  assert.deepEqual(diff.counts, { place: 0, replace: 0, dig: 0, drain: 0, adjust: 1 }, "opened once, not dug; the hinge is not planned");
  assert.deepEqual(diff.cells.map((c) => c.target.properties.half), ["lower"]);
});

test("unseen cells are left alone, unknown world waits, unknown and unobtainable blocks are skipped with the reason", () => {
  const s = structureFrom({ x: 4, y: 1, z: 1 }, 4671, (x) => [UNSEEN, blockState("stone"), parseBlockState("othermod:pipe"), blockState("bedrock")][x]);
  const w = world({}, ["1,0,0"]);
  const diff = diffStructure(s, { x: 0, y: 0, z: 0 }, w, data);
  assert.deepEqual([diff.ignored, diff.unknown, diff.counts.place], [1, [{ x: 1, y: 0, z: 0 }], 2]);
  const order = buildOrder(diff, w, data);
  assert.deepEqual(order.steps, []);
  assert.deepEqual(order.skipped.map((x) => x.why), ["othermod:pipe is not a block of Minecraft 1.21.11", "bedrock cannot be had in survival"]);
  assert.match(describeDiff(diff), /^4x1x1 at \(0, 0, 0\), 4 cells: place 2; 0 as wanted, 1 not known yet, 1 left alone\.$/);
});

test("the pipeline's composed result over the world the mod captured: every block placed against one that stands", () => {
  const fixture = (name: string): Structure => readSchematic(fs.readFileSync(path.join(__dirname, "fixtures", name)));
  const result = fixture("composed-result.schem");
  const snapshot = fixture("world-snapshot.schem");
  const origin = { x: 100, y: 64, z: -40 };
  const w: WorldLookup = (p) => {
    const [x, y, z] = [p.x - origin.x, p.y - origin.y, p.z - origin.z];
    if (x < 0 || y < 0 || z < 0 || x >= snapshot.size.x || y >= snapshot.size.y || z >= snapshot.size.z) return y < 0 ? blockState("stone") : AIR;
    return stateAt(snapshot, x, y, z);
  };
  const diff = diffStructure(result, origin, w, data);
  assert.ok(diff.counts.place + diff.counts.replace > 50, describeDiff(diff));
  const { steps, unsupported, skipped } = buildOrder(diff, w, data);
  assert.deepEqual(skipped, []);
  // Everything goes before anything is placed, and every place leans on a block that stands by then.
  const firstPlace = steps.findIndex((s) => s.kind === "place");
  assert.ok(steps.slice(firstPlace).every((s) => s.kind !== "dig" && s.kind !== "drain"));
  const dug = new Set(steps.filter((s) => s.kind === "dig" || s.kind === "drain").map((s) => k(s.pos)));
  const placed = new Set<string>();
  for (const s of steps.filter((x) => x.kind === "place")) {
    assert.ok(s.against, `${k(s.pos)} has something to click`);
    const support = k(s.against.pos);
    const standsInWorld = !dug.has(support) && !isAir(w(s.against.pos) ?? AIR);
    assert.ok(placed.has(support) || standsInWorld, `${s.state?.name} at ${k(s.pos)} leans on ${support}, which stands`);
    placed.add(k(s.pos));
  }
  const builtOrPoured = new Set(steps.filter((s) => s.kind === "place" || s.kind === "pour").map((s) => k(s.pos)));
  const wanted = diff.cells.filter((c) => c.action === "place" || c.action === "replace");
  assert.equal(wanted.filter((c) => !builtOrPoured.has(k(c.pos))).length, unsupported.length, "every wanted block is placed, poured or listed");
});

test("w2d: a ceiling on a rim of logs lying along the walls waits for nothing when the hands set states by command", () => {
  // Run 6's oak cottage in small: walls of cobblestone, on them a rim of logs lying along the walls
  // (east-west on the north and south rows, north-south on the others), the planks of the ceiling
  // inside the rim, over the room's air.
  const ceiling = build(
    [
      ["cccc", "c..c", "c..c", "cccc"],
      ["zxxz", "zppz", "zppz", "zxxz"]
    ],
    { c: "cobblestone", x: "oak_log[axis=x]", z: "oak_log[axis=z]", p: "oak_planks" }
  );
  const diff = diffStructure(ceiling, { x: 0, y: 0, z: 0 }, world(), data);
  // By look and click alone a lying log needs a block along its axis: the rim's ends are in the air
  // beyond the walls, so the rim and every plank on it are floating.
  const clicked = buildOrder(diff, world(), data);
  assert.equal(clicked.unsupported.length, 16, "the whole ceiling, by look and click");
  // A plain click and the state by command: the rim on the walls, the planks against the rim.
  const plain = buildOrder(diff, world(), data, { plain: true });
  assert.deepEqual(plain.unsupported, []);
  const rim = plain.steps.filter((s) => s.pos.y === 1 && s.state?.name === "oak_log");
  assert.equal(rim.length, 12);
  assert.ok(rim.every((s) => s.against?.face === "up"), "each log on the wall under it");
  // The order's rule against the world as it stands: a plank with a log beside it is held.
  const standing = world({ "0,1,1": "oak_log[axis=z]" });
  assert.equal(heldNow({ x: 1, y: 1, z: 1 }, parseBlockState("oak_planks"), standing, data), true);
  assert.equal(heldNow({ x: 2, y: 1, z: 2 }, parseBlockState("oak_planks"), standing, data), false);
});

test("w2d: a lantern hung in a niche goes in on its floor before the ceiling closes the niche, when states are set by command", () => {
  // Run 7's cottage-two in small: a lantern in a space one high between a layer of cobblestone and
  // the ceiling above it, which a column of cobblestone beside it holds.
  const niche = build([["cc"], ["cL"], ["cc"]], { c: "cobblestone", L: "lantern[hanging=true,waterlogged=false]" });
  const diff = diffStructure(niche, { x: 0, y: 0, z: 0 }, world(), data);
  const order = (plain: boolean): string[] => buildOrder(diff, world(), data, { plain }).steps.map((s) => `${s.state?.name} ${s.pos.x},${s.pos.y}`);
  assert.deepEqual(order(false), ["cobblestone 0,0", "cobblestone 1,0", "cobblestone 0,1", "cobblestone 0,2", "cobblestone 1,2", "lantern 1,1"], "by look and click: under its ceiling, so after it");
  assert.deepEqual(order(true), ["cobblestone 0,0", "cobblestone 1,0", "cobblestone 0,1", "lantern 1,1", "cobblestone 0,2", "cobblestone 1,2"], "a plain click on its floor, the state after: before the ceiling");
  // One with nothing under it waits for its ceiling as before.
  const hung = build([["."], ["L"], ["c"]], { c: "cobblestone", L: "lantern[hanging=true,waterlogged=false]" });
  const ground = (p: Vec3Like): BlockState | null => (p.y === 0 ? AIR : p.y < 0 ? blockState("stone") : AIR);
  const steps = buildOrder(diffStructure(hung, { x: 0, y: 0, z: 0 }, ground, data), ground, data, { plain: true });
  assert.deepEqual(steps.unsupported.map((c) => c.target.name).sort(), ["cobblestone", "lantern"], "nothing holds either: both floating, as before");
});
