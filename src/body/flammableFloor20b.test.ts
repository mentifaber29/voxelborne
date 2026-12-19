// Round 20b (docs/phases/20b.md), z20b-s2 (main 58b554ce, server 2, 108.2 min): the pearl hunt's walk back to its portal bridged
// the Nether's lava sea 32 at a time with no far side its blocks could reach, a ghast's charge cut it 125 out with 14 netherrack,
// mc.nearestLand twice named the sea's floor under the lava, and the model's spruce planks over the lava burned under the feet.
// Without a server, on the place (fixture 20b-z20b-s2-sea, testing/sea20b.ts):
//   - flammableFloor.ts: which blocks burn, the lava that sets a block alight, and mc.place's refusal and its words;
//   - walkLegs.ts crossingEnd: the straight leg begins no bridge into a crossing whose far side the blocks carried do not reach
//     (land beside the crossing past the leg's own bridge a far side too: z11c-s2's siteH, fixture 11t-z11c-s2-nether);
//   - landScan.ts: lava ends a column, a crust over the lava is no ground.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";
import { burnsAsFloor, flammableFloorKnobs, flammableFloorRefusal, lavaThatIgnites, type FloorLookup } from "./flammableFloor";
import { columnGround, landFrom, landScanKnobs, type LandCell } from "./landScan";
import { readSite, siteLookup } from "./testing/siteFixture";
import { BRIDGE, LAND_ASKED_AT, PLANK_1, PLANK_2, PORTAL, SHORE, seaSite, shoreCell } from "./testing/sea20b";
import { LEG_BRIDGE_MAX, crossingEnd, crossingKnobs, straightWay, walkInLegs, type Lookup } from "./walkLegs";

const asLookup = (look: ReturnType<typeof siteLookup>): Lookup => (p) => {
  const b = look(p);
  return b ? { name: b.name, boundingBox: b.boundingBox } : null;
};
const S = new Vec3(0, 0, 1);

afterEach(() => {
  flammableFloorKnobs.refuse = true;
  crossingKnobs.whole = true;
  crossingKnobs.side = true;
  landScanKnobs.lava = true;
});

test("20b burnsAsFloor: overworld wood, wool, leaves, hay and bookshelves burn; stone, netherrack, dirt, gravel and the Nether's crimson and warped wood do not", () => {
  for (const n of ["spruce_planks", "minecraft:oak_planks", "birch_log", "stripped_dark_oak_wood", "cherry_slab", "pale_oak_stairs", "bamboo_planks", "white_wool", "oak_leaves", "hay_block", "bookshelf", "scaffolding"]) assert.ok(burnsAsFloor(n), n);
  for (const n of ["netherrack", "cobblestone", "cobbled_deepslate", "blackstone", "dirt", "gravel", "crimson_planks", "warped_stem", "stripped_crimson_hyphae", "obsidian", "glass"]) assert.ok(!burnsAsFloor(n), n);
});

test("20b the place at 107.6 min: the bridge's end one layer of netherrack over the lava; the model's plank at (751, 32, 856) has lava under it and the second's cell beside it, both set alight", () => {
  const crust = asLookup(siteLookup(seaSite("crust")));
  for (let z = BRIDGE.z0; z <= BRIDGE.z1; z++) assert.equal(crust(new Vec3(BRIDGE.x, BRIDGE.y, z))?.name, "netherrack", `the bridge at z ${z}`);
  assert.equal(crust(new Vec3(752, 31, 856))?.name, "lava", "under the bridge's end: lava (escape_lava's block came later)");
  assert.equal(crust(new Vec3(PLANK_1.x, PLANK_1.y, PLANK_1.z))?.name, "air");
  const first = lavaThatIgnites(crust as FloorLookup, PLANK_1);
  assert.ok(first && first.y === 31, `the first plank: lava under its open faces (${first})`);
  const second = lavaThatIgnites(crust as FloorLookup, PLANK_2);
  assert.ok(second && second.y === 31, `the second: ${second}`);
});

test("20b lavaThatIgnites: the game's reach (1 up and 1 aside, 2 up and 2 aside of an open face; at the block's own level 1 aside with the cell over it open), and no farther", () => {
  const world = (lavaAt: Vec3[], blocks: Vec3[] = []): FloorLookup => (p) => {
    if (lavaAt.some((q) => q.equals(p))) return { name: "lava", boundingBox: "empty" };
    if (blocks.some((q) => q.equals(p))) return { name: "stone", boundingBox: "block" };
    return { name: "air", boundingBox: "empty" };
  };
  const p = new Vec3(0, 10, 0);
  // The block in the air: lava 3 under the cell under it: out of reach (2 up at most); 2 under it: in reach.
  assert.equal(lavaThatIgnites(world([new Vec3(0, 6, 0)]), p), null);
  assert.ok(lavaThatIgnites(world([new Vec3(0, 7, 0)]), p));
  // 2 under the west face's cell and 2 aside of it (west): in reach; 3 aside: no face's cell reaches it.
  assert.ok(lavaThatIgnites(world([new Vec3(-3, 8, 0)]), p));
  assert.equal(lavaThatIgnites(world([new Vec3(-4, 8, 0)]), p), null);
  // Lava beside the block at its level with the cell over the block open: fire over it.
  assert.ok(lavaThatIgnites(world([new Vec3(1, 10, 1)]), p));
  // A floor set on the ground two blocks from a lava pool's edge at its own level: out of reach.
  const ground: Vec3[] = [];
  for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) for (let y = 0; y <= 8; y++) ground.push(new Vec3(x, y, z));
  const onGround = new Vec3(0, 9, 0);
  assert.equal(lavaThatIgnites(world([new Vec3(3, 9, 0)], ground), onGround), null, "lava 3 off at the floor's level");
  assert.ok(lavaThatIgnites(world([new Vec3(1, 9, 1)], ground), onGround), "lava 1 off, corner");
});

test("20b mc.place's refusal: the model's spruce planks over the lava are refused with the fire-proof block carried named (netherrack, 14); netherrack is placed as before; the knob off: as before", () => {
  const crust = asLookup(siteLookup(seaSite("crust"))) as FloorLookup;
  const carried = { spruce_planks: 48, netherrack: 14, white_wool: 6, birch_planks: 3 };
  const words = flammableFloorRefusal(crust, "spruce_planks", PLANK_1, carried);
  assert.match(String(words), /^spruce_planks burns: the lava at \(\d+, 31, \d+\) sets it alight, and a floor of it at \(751, 32, 856\) burns away under the feet \(wood, wool and leaves burn; stone, netherrack, dirt and crimson or warped wood do not\); place a fire-proof block there instead: netherrack \(14 carried\)$/);
  assert.ok(flammableFloorRefusal(crust, "spruce_planks", PLANK_2, carried));
  assert.ok(flammableFloorRefusal(crust, "white_wool", PLANK_1, carried));
  assert.equal(flammableFloorRefusal(crust, "netherrack", PLANK_1, carried), null);
  assert.match(String(flammableFloorRefusal(crust, "spruce_planks", PLANK_1, { spruce_planks: 48 })), /none fire-proof is carried: mine netherrack or cobblestone first/);
  // Not a floor: a block with one over it (a wall's lower cell) is not this rule's.
  const roofed: FloorLookup = (p) => (p.equals(new Vec3(751, 33, 856)) ? { name: "netherrack", boundingBox: "block" } : crust(p));
  assert.equal(flammableFloorRefusal(roofed, "spruce_planks", PLANK_1, carried), null);
  flammableFloorKnobs.refuse = false;
  assert.equal(flammableFloorRefusal(crust, "spruce_planks", PLANK_1, carried), null, "the line");
});

/** A bot over `lookup` with what the walk in legs reads up to the bridge's first block (its equip throws: the bridge begun); 12z's. */
function legBot(lookup: Lookup, at: { x: number; y: number; z: number }, netherrack: number): Bot & { begun: number } {
  const items: Array<{ name: string; count: number; type: number; slot: number }> = [];
  for (let left = netherrack, slot = 36; left > 0; left -= 64, slot++) items.push({ name: "netherrack", count: Math.min(64, left), type: 0, slot });
  const slots: unknown[] = new Array(46).fill(null);
  for (const it of items) slots[it.slot] = it;
  const bot = Object.assign(new EventEmitter(), {
    begun: 0,
    username: "Sea20b",
    entity: { position: new Vec3(at.x, at.y, at.z), onGround: true, velocity: new Vec3(0, 0, 0), yaw: 0, pitch: 0, height: 1.8 },
    game: { dimension: "minecraft:the_nether", minY: 0, height: 256 },
    health: 20,
    food: 20,
    entities: {},
    players: {},
    heldItem: null,
    inventory: { items: () => items, slots },
    blockAt: lookup,
    pathfinder: { thinkTimeout: 10000, setGoal: () => undefined },
    clearControlStates: () => undefined,
    equip: async () => {
      bot.begun += 1;
      throw new Error("the bridge begun");
    }
  });
  return bot as unknown as Bot & { begun: number };
}

const ctxOf = (bot: Bot): ActionContext => ({ bot, signal: new AbortController().signal, hand: {} as never, activity: { fighting: false } });
/** Every leg's plan on land out of time, as on the sea (the walk's plan found no way over it). */
const outOfTime = async (): Promise<number> => {
  throw new ActionError("unreachable", "goTo: no path (the plan out of time)", { plan: "timeout" });
};

async function walkFrom(lookup: Lookup, at: { x: number; y: number; z: number }, aim: { x: number; y: number; z: number }, netherrack: number): Promise<{ bot: Bot & { begun: number }; error: unknown }> {
  const bot = legBot(lookup, at, netherrack);
  try {
    await walkInLegs(ctxOf(bot), new goals.GoalNear(aim.x, aim.y, aim.z, 3), aim, 60000, `goTo (${aim.x}, ${aim.y}, ${aim.z})`, outOfTime, { bridges: true });
    return { bot, error: null };
  } catch (error) {
    return { bot, error };
  }
}

test("20b the place at 104.3 min: from the spit's end (752, 33, 732) the straight leg south is a bridge of 32 with no far side in it, and the crossing's far side is not within the 130 of the 138 carried (the sea goes past the box's z 900)", () => {
  const walk = asLookup(siteLookup(seaSite("walk")));
  const feet = shoreCell();
  assert.equal(walk(feet.offset(0, -1, 0))?.name, "gravel", "on the spit's end");
  const until = Math.round(Math.abs(PORTAL.z - SHORE.z));
  const leg = straightWay(walk, feet, S, until, LEG_BRIDGE_MAX);
  assert.equal(leg.kind, "bridge");
  if (leg.kind !== "bridge") return;
  assert.deepEqual([leg.gap.shore.x, leg.gap.shore.y, leg.gap.shore.z, leg.gap.length], [752, 33, 732, LEG_BRIDGE_MAX]);
  assert.notEqual(walk(leg.gap.far.offset(0, -1, 0))?.boundingBox, "block", "the sea goes on past the leg's 32");
  assert.equal(crossingEnd(walk, feet, S, until, 130), null, "no far side within 130");
  // Leg by leg the line's 12z check passed (the 32 and the reserve's 8): 138, 106, 74, 42 carried at the legs' starts.
  for (const n of [138, 106, 74, 42]) assert.ok(n - 8 >= 32, `${n}`);
});

test("20b the straight leg: z20b-s2's walk back to the portal from the spit with 138 netherrack begins no bridge into the sea (the line: the first of four begun), said where it stands", async () => {
  const walk = asLookup(siteLookup(seaSite("walk")));
  const fix = await walkFrom(walk, SHORE, PORTAL, 138);
  assert.equal(fix.bot.begun, 0, `no bridge begun: ${String(fix.error)}`);
  assert.ok(fix.error instanceof ActionError && fix.error.code === "unreachable", String(fix.error));
  assert.match((fix.error as ActionError).message, /south: a lava bridge of 32 south from \(752, 33, 732\) wanted, and the lava goes on past it, its far side not within the 130 blocks carried \(8 kept in reserve\): a bridge begun would end out over the lava with the blocks out; mine more/);
  crossingKnobs.whole = false;
  const line = await walkFrom(walk, SHORE, PORTAL, 138);
  assert.equal(line.bot.begun, 1, `the line: begun: ${String(line.error)}`);
});

/** A floor at y 63 for x <= 0, the lava sea's top at y 40 under the gap, a far shore from x `far` on (none when null); 12z's. */
function sea(far: number | null): Lookup {
  const cell = (name: string) => ({ name, boundingBox: name === "air" || name === "lava" ? "empty" : "block" });
  return (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    if (x < -20 || x > 200 || y < 0 || y > 120) return null;
    if (y <= 39) return cell("netherrack");
    if (y === 40) return cell(x <= 0 || (far !== null && x >= far) ? "netherrack" : "lava");
    if (y <= 63 && (x <= 0 || (far !== null && x >= far))) return cell("netherrack");
    return cell("air");
  };
}

test("20b the straight leg: a crossing of 60 is begun with 68 carried (60 and the reserve's 8) and not with 67 (the line began its first 32 with 40); a crossing that reaches the goal's line within the blocks is begun; one met mid-way by a crust of an old bridge counts only the cells to build", async () => {
  const at = { x: 0.5, y: 64, z: 0.5 };
  const aim = { x: 150, y: 64, z: 0 };
  const fits = await walkFrom(sea(61), at, aim, 68);
  assert.equal(fits.bot.begun, 1, `60 to its far shore with 68: ${String(fits.error)}`);
  const short = await walkFrom(sea(61), at, aim, 67);
  assert.equal(short.bot.begun, 0, "60 with 59 to bridge with: not begun");
  assert.match(String((short.error as Error)?.message), /the lava goes on past it, its far side not within the 59 blocks carried/);
  crossingKnobs.whole = false;
  assert.equal((await walkFrom(sea(61), at, aim, 40)).bot.begun, 1, "the line: the leg's 32 with 40");
  crossingKnobs.whole = true;
  // The goal 50 on, over the open sea in line: the crossing ends at the goal's column, 50 blocks.
  assert.equal((await walkFrom(sea(null), at, { x: 50.5, y: 64, z: 0.5 }, 58)).bot.begun, 1, "to the goal's column with 58");
  assert.equal((await walkFrom(sea(null), at, { x: 50.5, y: 64, z: 0.5 }, 57)).bot.begun, 0, "57: not begun");
  // A goal 20 east and 10 south over the sea, land from 9 south of the line on: east 20, then the turn south to the land, 28.
  const south = (p: Vec3) => (Math.floor(p.z) >= 9 && Math.floor(p.y) <= 63 ? { name: "netherrack", boundingBox: "block" } : sea(null)(p));
  assert.deepEqual(crossingEnd(south, new Vec3(0, 64, 0), new Vec3(1, 0, 0), 20, 100, { dir: new Vec3(0, 0, 1), until: 10 }), { blocks: 28, cells: 28 });
  assert.equal(crossingEnd(south, new Vec3(0, 64, 0), new Vec3(1, 0, 0), 20, 27, { dir: new Vec3(0, 0, 1), until: 10 }), null);
  // An old bridge from x 33 to 40 over a sea of 60 whose top is right under the walk's floor: 52 cells to build.
  const crust: Lookup = (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    if (x < -20 || x > 200 || y < 0 || y > 120) return null;
    const rock = { name: "netherrack", boundingBox: "block" };
    if (y <= 61) return rock;
    if (y === 62) return x >= 1 && x <= 60 ? { name: "lava", boundingBox: "empty" } : rock;
    if (y === 63) return x <= 0 || x >= 61 || (x >= 33 && x <= 40) ? rock : { name: "air", boundingBox: "empty" };
    return { name: "air", boundingBox: "empty" };
  };
  assert.deepEqual(crossingEnd(crust, new Vec3(0, 64, 0), new Vec3(1, 0, 0), 150, 52), { blocks: 52, cells: 60 });
  assert.equal(crossingEnd(crust, new Vec3(0, 64, 0), new Vec3(1, 0, 0), 150, 51), null);
});

test("20b land beside the crossing: z11c-s2's siteH west from (-2213, 41, 2077) ends at the island's wall 5 north of the line 55 on (59 blocks; the straight line alone: none within 140); z20b-s2's sea has none within its reach", () => {
  // walkLegs11t siteH (docs/phases/20b.md section 7): the line bridged 32 west, 22 more, then 5 north to the island; the whole
  // crossing along z 2077 alone goes on over the lava past the goal's line (x -2356) and down it to z 1994.
  const site = asLookup(siteLookup(readSite("11t-z11c-s2-nether")));
  const W = new Vec3(-1, 0, 0);
  const N = new Vec3(0, 0, -1);
  const west = (blocks: number, sideFrom?: number) => crossingEnd(site, new Vec3(-2213, 41, 2077), W, 143, blocks, { dir: N, until: 83 }, sideFrom);
  assert.equal(west(140), null, "the straight cells only: none within 140");
  assert.deepEqual(west(140, LEG_BRIDGE_MAX), { blocks: 59, cells: 59 });
  assert.deepEqual(west(59, LEG_BRIDGE_MAX), { blocks: 59, cells: 59 });
  assert.equal(west(58, LEG_BRIDGE_MAX), null, "58: short of the island");
  crossingKnobs.side = false;
  assert.equal(west(140, LEG_BRIDGE_MAX), null, "the knob off: the straight cells only");
  crossingKnobs.side = true;
  // z20b-s2's spit: no land beside the line past the leg's 32 within 300 (the box: 12 either side of x 752 to z 900).
  const walk = asLookup(siteLookup(seaSite("walk")));
  const until = Math.round(Math.abs(PORTAL.z - SHORE.z));
  for (const blocks of [130, 300]) assert.equal(crossingEnd(walk, shoreCell(), S, until, blocks, { dir: new Vec3(-1, 0, 0), until: 1 }, LEG_BRIDGE_MAX), null, `${blocks}`);
});

test("20b nearestLand on the bridge's end at 106.9 min: the line named the sea's floor under the lava (751, 21, 855), 1 off, as the run's model was told; the fix names no cell under the lava and no crust over it", () => {
  // The box's blocks; over it (y 43 on) the Nether's open air over the sea, under it (to y 15) its rock.
  const inner = siteLookup(seaSite("crust")) as unknown as (p: Vec3) => LandCell | null;
  const K = seaSite("crust").kept;
  const crust = (p: Vec3): LandCell | null => {
    if (p.x < K.x0 || p.x > K.x1 || p.z < K.z0 || p.z > K.z1) return null;
    if (p.y > K.y1) return { name: "air", boundingBox: "empty" } as LandCell;
    if (p.y < K.y0) return { name: "netherrack", boundingBox: "block" } as LandCell;
    return inner(p);
  };
  const deadline = Date.now() + 60000;
  landScanKnobs.lava = false;
  const line = landFrom(crust, LAND_ASKED_AT, 160, deadline);
  assert.deepEqual(line?.position, { x: 751, y: 21, z: 855 }, JSON.stringify(line));
  assert.equal(line?.distance, 1);
  landScanKnobs.lava = true;
  assert.equal(columnGround(crust, 751, 855, 53, -7), null, "the sea's column: none");
  assert.equal(columnGround(crust, 752, 800, 53, -7), null, "the bridge's column: none");
  const fix = landFrom(crust, LAND_ASKED_AT, 160, deadline);
  assert.ok(fix, "land found");
  const p = fix!.position;
  assert.ok(p.y >= 32, `over the sea's top: ${JSON.stringify(fix)}`);
  assert.notEqual(crust(new Vec3(p.x, p.y - 2, p.z))?.name, "lava", `no crust: ${JSON.stringify(fix)}`);
});
