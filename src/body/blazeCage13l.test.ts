// Round 13l (docs/phases/13l.md): z11z-s3's blaze spawner (-2331, 57, 731), a monster throne's platform in a fortress buried in
// netherrack (the fixture 13l-z11z-s3-spawner, server 3's region files at the death). Why its cage was "not closable" and had
// no middle wall: the plan made from inside the bot's own break-off walls in the room's corner saw none of the room; with
// them out the room closes 3 high from inside in about 26 blocks and the wall through the spawner takes 12 more, which the 32
// carried did not reach (the emergency's 5 kept); the cells of the room's own rock roof its blocks can be dug from inside the
// closed room (rockRoofCells), each a pocket the plan counts as closed; the cells its plans saw remembered (lookupOf).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { CAGE_BLOCKS, lookupOf, rockWanted } from "./blazeCage";
import { chooseCage, key, planFor, rockRoofCells, roomClosed, standingWall, closedKind, kindOf, type CageChoice, type CellInfo, type V3 } from "./cagePlan";
import { VANILLA, perceivedBlockAt, setPerception } from "./perception";
import { readSite } from "./testing/siteFixture";
import { siteBot, siteRegistry, siteWorld, type SiteWorld } from "./testing/siteWorld";

const SITE = "13l-z11z-s3-spawner";
const SPAWNER: V3 = { x: -2331, y: 57, z: 731 };
/** The bot's own blocks in the room at the death: air again (the place before the cage). */
const OWN_AT_DEATH = ["-2333,57,732", "-2333,58,732", "-2333,59,733", "-2332,59,733"];
/** The walls round the corner at the second call (the drill's, blazeCage13l.itest.ts). */
const CORNER_WALLS = ["-2333,57,732", "-2333,58,732", "-2332,57,733", "-2332,58,733", "-2334,58,733", "-2333,59,733"];

// eslint-disable-next-line @typescript-eslint/no-require-imports
const BlockFor = require("prismarine-block")(siteRegistry);

function world(walls: string[]): SiteWorld {
  const w = siteWorld(readSite(SITE), () => "minecraft:netherrack");
  const set = (k: string, state: string): void => {
    const [x, y, z] = k.split(",").map(Number);
    w.setBlockStateId(new Vec3(x, y, z), BlockFor.fromString(state, 0).stateId);
  };
  for (const k of OWN_AT_DEATH) set(k, "minecraft:air");
  for (const k of walls) set(k, "minecraft:netherrack");
  return w;
}

function fullCube(b: { boundingBox?: string; shapes?: number[][] } | null): boolean {
  if (!b || b.boundingBox !== "block" || !Array.isArray(b.shapes) || b.shapes.length !== 1) return false;
  const [a, c, d, e, f, g] = b.shapes[0];
  return a === 0 && c === 0 && d === 0 && e === 1 && f === 1 && g === 1;
}

/** The cage's plan as blazeCage.ts makes it in the vanilla profile (lookupOf: only what the eyes see), from the feet at `at`. */
function planFrom(w: SiteWorld, at: V3, carried: number): CageChoice {
  const bot = siteBot(w, new Vec3(at.x, at.y, at.z));
  (bot as unknown as { game: { dimension: string } }).game.dimension = "minecraft:the_nether";
  setPerception(bot, VANILLA);
  const lookup = (x: number, y: number, z: number): CellInfo | null => {
    const seen = perceivedBlockAt(bot, { x, y, z });
    if (!seen) return null;
    if (seen.name === "unseen") return { name: "unseen", full: false };
    return { name: seen.name, full: fullCube(bot.blockAt(new Vec3(x, y, z)) as never) };
  };
  return chooseCage(lookup, SPAWNER, undefined, { height: 3, blocks: carried - 5, split: true });
}

const CORNER: V3 = { x: -2332.5, y: 57, z: 733.5 };

test("13l: z11z-s3's second call, planned from the corner inside its own walls, sees none of the room (most of it not closable, no stand for the middle wall's opening); with them dug out the room closes 3 high, the middle wall then out for the blocks alone", () => {
  const walled = planFrom(world(CORNER_WALLS), CORNER, 32);
  const three = walled.heights.find((h) => h.height === 3)!;
  const two = walled.heights.find((h) => h.height === 2)!;
  assert.ok(three.stuck >= 80 && two.stuck >= 70, JSON.stringify(walled.heights));
  assert.match(String(walled.split?.why), /no opening/);
  assert.ok(walled.plan.stands.length <= 2, `stands ${walled.plan.stands.length}`);

  // The walls in the room's air out (clearRoom), the one in the west wall's cell left: planned again from the same corner.
  const cleared = planFrom(world(["-2334,58,733"]), CORNER, 36);
  assert.equal(cleared.plan.height, 3, JSON.stringify(cleared.heights));
  assert.equal(cleared.stuck.length, 0);
  const room = cleared.heights.find((h) => h.height === 3)!.blocks;
  assert.ok(room >= 20 && room <= 30, `room ${room}`);
  assert.ok(cleared.plan.stands.length >= 20, `stands ${cleared.plan.stands.length}`);
  // The wall through the spawner's column (12 cells in a room 3 high) is placeable, left out only for the blocks.
  assert.match(String(cleared.split?.why), /blocks with it, 31 to spare/);
  const wanted = cleared.split?.wanted ?? 0;
  assert.ok(wanted - room >= 10 && wanted - room <= 14, `wanted ${wanted}, room ${room}`);

  // With the blocks for it, the same plan keeps its wall: through the spawner's column, the opening beside it.
  const enough = planFrom(world(["-2334,58,733"]), CORNER, wanted + 5);
  assert.ok(enough.plan.split, JSON.stringify(enough.split));
  assert.equal(enough.split?.blocks, 12);
  assert.equal(enough.stuck.length, 0);
});

test("13l: beside the spawner (the first call's spot) with the room clear: 3 high closes from inside; with the 33 carried the wall is out for the blocks", () => {
  const c = planFrom(world([]), { x: -2332.5, y: 57, z: 731.2 }, 33);
  assert.equal(c.plan.height, 3);
  assert.equal(c.stuck.length, 0);
  assert.match(String(c.split?.why), /blocks with it, 28 to spare/);
});

test("13l: the blocks to dig for the middle wall: its open cells, the emergency's 5 and 3 more, less those carried", () => {
  // z11z-s3's place: the room closed with 25 of the 36 carried (11 left), the wall's 12 open: 9 to dig.
  assert.equal(rockWanted(12, 11), 9);
  assert.equal(rockWanted(12, 20), 0);
  assert.equal(rockWanted(0, 4), 4);
});

test("13l: the room's own rock roof at z11z-s3's spawner (netherrack 2 and more thick over the throne): cells to dig from inside without opening the closed room, none beside another, none in the middle wall's plane; dug, each is a pocket the plan counts as closed and the room stays closed", () => {
  const w = world([]);
  const cell = (p: V3): { name: string; full: boolean } | null => {
    const b = w.getBlock(new Vec3(p.x, p.y, p.z)) as never;
    return b ? { name: (b as { name: string }).name, full: fullCube(b) } : null;
  };
  const full = (x: number, y: number, z: number): CellInfo | null => cell({ x, y, z });
  const built = chooseCage(full, SPAWNER, undefined, { height: 3, blocks: 100, split: true });
  for (const st of built.order.filter((st) => st.cell.role !== "middle")) w.setBlockStateId(new Vec3(st.cell.pos.x, st.cell.pos.y, st.cell.pos.z), BlockFor.fromString("minecraft:netherrack", 0).stateId);
  const interior = built.plan.interior;
  const split = built.plan.split!;
  const kindAt = (p: V3) => kindOf(cell(p));
  const rock = rockRoofCells(kindAt, (p) => cell(p)?.name ?? "", interior, (name) => CAGE_BLOCKS.includes(name), split);
  assert.ok(rock.length >= 9, `${rock.length} cells`);
  assert.ok(rock.every((c) => c.y === interior.y1 + 1 && (split.axis === "x" ? c.x !== split.at : c.z !== split.at)));
  assert.ok(!rock.some((a) => rock.some((b) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z) === 1)), "none beside another");
  for (const c of rock) w.setBlockStateId(new Vec3(c.x, c.y, c.z), BlockFor.fromString("minecraft:air", 0).stateId);
  assert.equal(roomClosed(interior, (p) => closedKind(kindOf(cell(p)))).closed, true);
  // The plan from here on: the pockets closed, nothing of the room to place.
  const again = planFor(full, SPAWNER, 3);
  assert.equal(again.cells.filter((c) => c.role === "roof").length, 0, JSON.stringify(again.cells.filter((c) => c.role === "roof").map((c) => key(c.pos))));
});

test("13l: in its own split cage the plan from one half saw too little of the room (most of the other half's shell not closable: planned 2 high in the 3-high cage); remembering what its plans saw before (lookupOf), it plans the room it built: 3 high, closed, the wall kept", () => {
  const w = world([]);
  const set = (k: string): void => {
    const [x, y, z] = k.split(",").map(Number);
    w.setBlockStateId(new Vec3(x, y, z), BlockFor.fromString("minecraft:netherrack", 0).stateId);
  };
  const full = (x: number, y: number, z: number): CellInfo | null => {
    const b = w.getBlock(new Vec3(x, y, z)) as never;
    return b ? { name: (b as { name: string }).name, full: fullCube(b) } : null;
  };
  // Built as planned with the blocks to spare: the room 3 high and its wall through the spawner's column.
  const built = chooseCage(full, SPAWNER, undefined, { height: 3, blocks: 100, split: true });
  assert.equal(built.split?.blocks, 12);
  const atSpot = (at: V3) => {
    const bot = siteBot(w, new Vec3(at.x, at.y, at.z));
    (bot as unknown as { game: { dimension: string } }).game.dimension = "minecraft:the_nether";
    setPerception(bot, VANILLA);
    return bot;
  };
  // The bot that planned it saw the room from beside the spawner before it built (the memory's first plan).
  const bot = atSpot({ x: -2332.5, y: 57, z: 731.2 });
  chooseCage(lookupOf(bot), SPAWNER, undefined, { height: 3, blocks: 100, split: true });
  for (const s of built.order) set(key(s.cell.pos));
  // A wall standing: its plane through the spawner's column, most of it closed.
  const wall = standingWall((p) => closedKind(kindOf(full(p.x, p.y, p.z))), SPAWNER, { x0: -2333, x1: -2329, y0: 57, y1: 59, z0: 729, z1: 733 });
  assert.deepEqual(wall && [wall.axis, wall.at], [built.plan.split!.axis, built.plan.split!.at]);
  // From the west half's corner: a bot with no memory of the room against the one that planned it.
  const fresh = planFrom(w, CORNER, 26);
  assert.ok(fresh.stuck.length > 0, JSON.stringify(fresh.heights));
  bot.entity.position = new Vec3(CORNER.x, CORNER.y, CORNER.z);
  const knows = chooseCage(lookupOf(bot), SPAWNER, undefined, { height: 3, blocks: 21, split: true });
  assert.equal(knows.plan.height, 3, JSON.stringify(knows.heights));
  assert.equal(knows.stuck.length, 0);
  assert.ok(knows.plan.split, JSON.stringify(knows.split));
  assert.equal(knows.split?.blocks, 0);
});
