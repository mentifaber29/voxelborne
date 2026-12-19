// Round 10u (docs/phases/10u.md): z10m-s7's death among three angry endermen in a warped forest's pearl hunt. The judge takes
// no calm one while another angry one is known (its stare's own stop came 0.1 to 0.6 s in, the eyes left on it); a stare that
// ends calm looks off its eyes; the walls break a vine in a cell before its block; the nook (a cell with a roof two over its
// floor) where an enderman's eyes cannot see the bot's; the "fight" answer in the group read.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { Vec3 } from "vec3";
import { REPLACEABLE } from "./blocks";
import { ENDERMAN_FIGHT_MOST, ENDERMAN_GROUP_NEAR, ENDERMAN_TAKES, NOOK_MAX_DOWN, endermanGroupAnswer, endermanGroupFights, endermanGroupKnobs, nookPlan, type NookLookup } from "./endermanGroup";
import { judgeEndermenWhy, lookOffEyes, type EndermanWatchState } from "./endermen";
import type { EntityInfo } from "./observe";
import { readDanger } from "./reflexes";
import { shieldKind } from "./shield";
import { readSite, siteLookup } from "./testing/siteFixture";
import { WALL_PLANTS, planWalls, type CellLookup } from "./walls";
import { nearKnobs, nearKnobsOf } from "./nearEnderman";
// near1 (nearEnderman.ts): this file pins the rules before near1 (6k's group, the look at a near one, tidy.ts's hurt at full
// health, no step off); near1.test.ts measures the round against them.
Object.assign(nearKnobs, nearKnobsOf("off"));

const knobsWere = { ...endermanGroupKnobs };
afterEach(() => {
  Object.assign(endermanGroupKnobs, knobsWere);
});

function calm(over: Partial<EndermanWatchState> = {}): EndermanWatchState {
  return {
    mode: "on",
    dimension: "the_nether",
    busy: false,
    calls: [],
    ownHunt: false,
    free: true,
    fighting: false,
    caged: false,
    wet: false,
    riding: false,
    raining: false,
    unarmed: null,
    now: 1000,
    quietUntil: 0,
    cutQuietUntil: 0,
    endermen: [{ id: 27871, distance: 53.6, dy: 2, calm: true, crowd: 0 }],
    unsafe: () => null,
    lavaNear: () => false,
    range: 64,
    narrow: () => null,
    ...over
  };
}

test("the judge: no calm one taken while another angry one is known (z10m-s7 at 178.67: 27871 53 off, another angry 14 off)", () => {
  // The line's judge saw only the endermen in sight: the angry one behind the bot (heard) was not among them.
  assert.equal(typeof judgeEndermenWhy(calm()), "object", "none other known: taken");
  const asked: number[] = [];
  const why = judgeEndermenWhy(calm({ angryOther: (t) => (asked.push(t), "another enderman angry 14 blocks away") }));
  assert.equal(why, "another enderman angry 14 blocks away");
  assert.deepEqual(asked, [27871], "asked of the one it would take");
  // Asked only once a target is chosen (none within range, a group: the old reasons first).
  let n = 0;
  assert.equal(judgeEndermenWhy(calm({ endermen: [{ id: 1, distance: 70, dy: 0, calm: true, crowd: 0 }], angryOther: () => (n++, "x") })), "none within range");
  assert.equal(judgeEndermenWhy(calm({ endermen: [{ id: 1, distance: 30, dy: 0, calm: true, crowd: 1 }], angryOther: () => (n++, "x") })), "a group: another enderman by each");
  assert.equal(n, 0);
  // An angry one in sight is said as before (the line's own rule).
  assert.equal(judgeEndermenWhy(calm({ endermen: [{ id: 2, distance: 13, dy: 0, calm: false, crowd: 0 }, { id: 3, distance: 37, dy: 0, calm: true, crowd: 0 }], angryOther: () => "y" })), "an angry enderman 13 blocks away");
  // Before the safety and the narrow place: the cheapest true reason that the fight would stop on at once.
  assert.equal(judgeEndermenWhy(calm({ angryOther: () => "another enderman angry 15 blocks away", unsafe: () => "hurt 2 s ago" })), "another enderman angry 15 blocks away");
});

test("a stare that ends calm looks off the eyes: at its feet, or down when it is gone", async () => {
  const looks: Array<{ at?: Vec3; pitch?: number }> = [];
  const enderman = { id: 9, position: new Vec3(10, 64, 0) };
  const bot = {
    entity: { yaw: 1, position: new Vec3(0, 64, 0) },
    entities: { 9: enderman } as Record<number, unknown>,
    lookAt: async (at: Vec3) => void looks.push({ at }),
    look: async (_yaw: number, pitch: number) => void looks.push({ pitch })
  };
  await lookOffEyes(bot as never, enderman as never);
  assert.ok(looks[0].at && Math.abs(looks[0].at.y - 64.1) < 1e-9, "its feet, not its eyes (2.55 up)");
  delete bot.entities[9];
  await lookOffEyes(bot as never, enderman as never);
  assert.ok((looks[1].pitch ?? 0) < -0.5, "down at the ground");
  // Never throws.
  await lookOffEyes({ entity: undefined, entities: {}, lookAt: async () => { throw new Error("x"); } } as never, undefined);
});

/** A world from named cells (anything not listed: air), stone deep below. */
function world(blocks: Record<string, string>): CellLookup & NookLookup {
  return (x, y, z) => {
    if (Math.abs(x) > 40 || Math.abs(z) > 40 || y < -20 || y > 40) return null;
    const name = blocks[`${x},${y},${z}`] ?? (y < -12 ? "stone" : "air");
    const empty = ["air", "cave_air", "twisting_vines", "twisting_vines_plant", "weeping_vines", "warped_roots", "warped_fungus", "lava", "water"].includes(name);
    const hardness = name === "netherrack" || name === "warped_nylium" ? 0.4 : name === "stone" ? 1.5 : name === "obsidian" ? 50 : name === "gravel" ? 0.6 : name === "bedrock" ? -1 : 0;
    return { name, boundingBox: empty ? "empty" : "block", hardness };
  };
}
const fill = (b: Record<string, string>, lo: [number, number, number], hi: [number, number, number], name: string): void => {
  for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) b[`${x},${y},${z}`] = name;
};

test("the walls: a vine in a cell is broken and filled, not 'in the way' (z10m-s7 at 179.07)", () => {
  // The bot's cell (0, 0, 0) on a floor; south a netherrack step at the feet, a vine at the head; north vines at both; east
  // nylium at the feet, air at the head; west air at both over the floor.
  const b: Record<string, string> = {};
  fill(b, [-3, -3, -3], [3, -1, 3], "netherrack");
  b["0,0,1"] = "netherrack";
  b["0,1,1"] = "twisting_vines_plant";
  b["0,0,-1"] = "twisting_vines_plant";
  b["0,1,-1"] = "twisting_vines_plant";
  b["1,0,0"] = "warped_nylium";
  const lookup = world(b);
  const replaceable = (name: string): boolean => REPLACEABLE.has(name);
  const line = planWalls(lookup, { x: 0, y: 0, z: 0 }, [], replaceable);
  assert.equal(line.canClose, false);
  assert.match(line.why, /south twisting_vines_plant in the way, north twisting_vines_plant in the way/);
  const fix = planWalls(lookup, { x: 0, y: 0, z: 0 }, [], replaceable, (name) => WALL_PLANTS.has(name));
  assert.equal(fix.canClose, true, fix.why);
  const north = fix.sides.find((s) => s.name === "north")!;
  assert.equal(north.state, "fill");
  assert.deepEqual(north.cells.map((c) => c.plant), ["twisting_vines_plant", "twisting_vines_plant"]);
  assert.equal(fix.sides.find((s) => s.name === "south")!.cells.find((c) => c.level === 1)?.plant, "twisting_vines_plant");
  // Only the forests' plants: a cobweb or a torch stays in the way.
  assert.ok(!WALL_PLANTS.has("cobweb") && !WALL_PLANTS.has("torch") && WALL_PLANTS.has("weeping_vines_plant") && WALL_PLANTS.has("warped_fungus"));
  for (const name of WALL_PLANTS) assert.ok(!REPLACEABLE.has(name), `${name}: not replaced by a placed block in vanilla`);
});

test("the nook: z10m-s7's place (the fixture): a shaft 2 down and the cell south of its bottom under the slope's rock", () => {
  const site = siteLookup(readSite("10u-z10m-forest"));
  // The bot's own walls of the death (cobblestone at (1362, 53/54, 1714), (1364, 54, 1714)) are not the place's.
  const lookup: NookLookup = (x, y, z) => {
    const b = site(new Vec3(x, y, z));
    if (!b) return null;
    if (b.name === "cobblestone") return { name: "air", boundingBox: "empty", hardness: 0 };
    return { name: b.name, boundingBox: b.boundingBox, hardness: (b as unknown as { hardness?: number }).hardness ?? null };
  };
  const plan = nookPlan(lookup, { x: 1363, y: 53, z: 1714 });
  assert.ok(plan, "a nook");
  assert.equal(plan.down, 2);
  assert.deepEqual(plan.stand, { x: 1363, y: 51, z: 1715 });
  assert.equal(plan.digs.length, 4);
  // East would be as cheap, but the cliff beside it (x 1365) is open below its level: an enderman there would see in.
  assert.ok(!(plan.dx === 1 && plan.dz === 0));
});

test("the nook: open flat ground (nylium over netherrack): a shaft 4 down, a cell beside its bottom under netherrack (no nylium roof)", () => {
  const b: Record<string, string> = {};
  fill(b, [-10, -7, -10], [10, -2, 10], "netherrack");
  fill(b, [-10, -1, -10], [10, -1, 10], "warped_nylium");
  const plan = nookPlan(world(b), { x: 0, y: 0, z: 0 });
  assert.ok(plan);
  assert.equal(NOOK_MAX_DOWN, 4);
  assert.equal(plan.down, 4, "three down would put nylium over the nook: an enderman takes it (the plain A/B's fourth nook rep)");
  assert.equal(plan.stand.y, -4);
  assert.equal(plan.digs.length, 6);
  assert.deepEqual(plan.digs.slice(0, 4).map((c) => c.y), [-1, -2, -3, -4], "the shaft from the top");
  // A netherrack floor (no nylium): three down, under the top block.
  const rock: Record<string, string> = {};
  fill(rock, [-10, -7, -10], [10, -1, 10], "netherrack");
  assert.equal(nookPlan(world(rock), { x: 0, y: 0, z: 0 })?.down, 3);
  // No block an enderman takes as the roof: dirt, nylium, gravel (1.21.11's #enderman_holdable).
  for (const name of ["dirt", "grass_block", "warped_nylium", "crimson_nylium", "sand", "gravel"]) assert.ok(ENDERMAN_TAKES.has(name), name);
  for (const name of ["netherrack", "stone", "blackstone", "basalt"]) assert.ok(!ENDERMAN_TAKES.has(name), name);
});

test("the nook: beside a rock face (a cell dug in at the feet's level), under a roof already, and what it refuses", () => {
  const b: Record<string, string> = {};
  fill(b, [-10, -6, -10], [10, -1, 10], "netherrack");
  fill(b, [1, 0, -10], [10, 5, 10], "netherrack"); // a cliff east of the bot, its face at x 1
  const face = nookPlan(world(b), { x: 0, y: 0, z: 0 });
  assert.ok(face);
  assert.equal(face.down, 0);
  assert.deepEqual([face.dx, face.dz], [1, 0]);
  assert.equal(face.digs.length, 2);
  // The same face of dirt (an enderman takes it): not that cell.
  const dirt: Record<string, string> = { ...b };
  fill(dirt, [1, 0, -10], [10, 5, 10], "dirt");
  const d = nookPlan(world(dirt), { x: 0, y: 0, z: 0 });
  assert.ok(!d || !(d.down === 0 && d.dx === 1), "no dirt roof");
  // Under an overhang already: nothing dug.
  const roofed = { ...b, "0,2,0": "netherrack" };
  const here = nookPlan(world(roofed), { x: 0, y: 0, z: 0 });
  assert.equal(here?.digs.length, 0);
  assert.equal(here?.down, 0);
  // A gravel roof (it falls into the nook) or lava beside a cell to dig: not that cell.
  const gravel = { ...b };
  fill(gravel, [1, 2, -10], [10, 5, 10], "gravel");
  const g = nookPlan(world(gravel), { x: 0, y: 0, z: 0 });
  assert.ok(!g || g.down > 0, "not the cell under the gravel");
  const lava = { ...b, "2,0,0": "lava", "2,1,0": "lava" };
  const l = nookPlan(world(lava), { x: 0, y: 0, z: 0 });
  assert.ok(!l || !(l.down === 0 && l.dx === 1 && l.dz === 0), "not the cell beside the lava");
  // Obsidian everywhere under and beside: none.
  const hard: Record<string, string> = {};
  fill(hard, [-10, -6, -10], [10, -1, 10], "obsidian");
  assert.equal(nookPlan(world(hard), { x: 0, y: 0, z: 0 }), null);
  // A bridge one wide over a drop: none (no floor round any cell, nothing to dig into).
  const bridge: Record<string, string> = {};
  fill(bridge, [-10, -1, 0], [10, -1, 0], "netherrack");
  assert.equal(nookPlan(world(bridge), { x: 0, y: 0, z: 0 }), null);
});

let nextId = 1;
const info = (name: string, distance: number): EntityInfo => ({ id: nextId++, name, kind: "hostile", position: { x: distance, y: 64, z: 0 }, distance });
const kindOf = (e: EntityInfo) => shieldKind({ name: e.name, metadata: [] } as never);
const angryKind = (e: EntityInfo) => (e.name === "enderman" ? "melee" : kindOf(e));
const all = (): boolean => true;

test("the group read: the 'fight' answer keeps the defend at an enderman group; the line's flight else (10u)", () => {
  assert.equal(ENDERMAN_GROUP_NEAR, 16);
  // z10m-s7 at 179.06: health 13, two endermen 0.4 and 1.3 off: the line's flight (weight 2 of 2).
  const run = (): EntityInfo[] => [info("enderman", 0.4), info("enderman", 1.3)];
  // 12l: the answer comes from endermanGroupAnswer (the caller's `endermanFight`); the read only lets the fight be.
  const at13 = { health: 13, burning: false, withering: false, endermanFight: true };
  assert.equal(readDanger(run(), angryKind, all, all, { ...at13, endermanFight: false }).flee, true, "the line");
  assert.equal(readDanger(run(), angryKind, all, all, at13).flee, false, "fought one at a time");
  assert.equal(readDanger([...run(), info("blaze", 9)], angryKind, all, all, at13).flee, true, "a blaze in sight");
  assert.equal(endermanGroupFights(["enderman", "enderman"], 0, true), true);
  assert.equal(endermanGroupFights(["enderman", "enderman"], 0, false), false);
  assert.equal(endermanGroupFights(["enderman", "zombified_piglin"], 0, true), false);
  // 10u's "fight" knob through the answer: armed (a stone sword, 10 points, a shield) up to the count, else the flight.
  endermanGroupKnobs.answer = "fight";
  const read = { angry: ENDERMAN_FIGHT_MOST, nearest: 1, fullGear: false, armed: true, nook: null, failed: false };
  assert.equal(endermanGroupAnswer(read)?.answer, "fight");
  assert.equal(endermanGroupAnswer({ ...read, armed: false })?.answer, "flee", "not armed for them");
  assert.equal(endermanGroupAnswer({ ...read, angry: ENDERMAN_FIGHT_MOST + 1 })?.answer, "flee", `more than ${ENDERMAN_FIGHT_MOST}`);
  endermanGroupKnobs.answer = "nook";
  assert.equal(endermanGroupAnswer({ ...read, nook: { why: "a shaft", seconds: 9 } })?.answer, "nook", "10u's nook: whatever the time");
});
