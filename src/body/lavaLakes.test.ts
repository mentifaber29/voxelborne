// 9c: the lava lakes the eyes saw, kept for the bucket-cast portal (lavaLakes.ts), the pure parts and the bot's book
// with a stand-in bot: the tops kept and merged, the fit judged by the cast's rule, the lake offered, the lakes the
// cast passed by or failed at not offered again, the observation's line.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { castMemory, forgetCasts, type CastMemory } from "./castMemory";
import {
  addTops,
  castLeftAt,
  forgetLavaLakes,
  judgeLakes,
  lakeBook,
  lakeCastFailed,
  lakeForCast,
  lakeToOffer,
  lakeTripFailed,
  lavaLakeLine,
  castFrames,
  castPlaceLine,
  frameCell,
  frameToResume,
  noteCastFrame,
  noteFrameLit,
  noteFrameStopped,
  leftWhy,
  lookForLakes,
  newLakeBook,
  noteLavaTops,
  notePortalCast,
  lakeWatchStats,
  stopWatchingLavaLakes,
  watchLavaLakes,
  LAKE_TRIP_MAX,
  TRIP_FAILS_MAX,
  type CastFrame,
  type LavaLake
} from "./lavaLakes";

/** A w by d rectangle of tops at level y from (x0, z0). */
function rect(x0: number, y: number, z0: number, w: number, d: number): Array<{ x: number; y: number; z: number }> {
  const out: Array<{ x: number; y: number; z: number }> = [];
  for (let x = x0; x < x0 + w; x++) for (let z = z0; z < z0 + d; z++) out.push({ x, y, z });
  return out;
}

const fit = (lake: LavaLake, f: LavaLake["fit"] = "room"): LavaLake => {
  lake.fit = f;
  lake.fitFor = lake.cells.size;
  return lake;
};

const noMemory = (): Pick<CastMemory, "passed" | "badSites"> => ({ passed: [], badSites: [] });

test("addTops: tops together at one level are one lake; a strip out of sight two wide between two parts is none; another level or 4 off is another lake", () => {
  const book = newLakeBook();
  addTops(book, rect(0, -55, 0, 4, 4), { x: -5, y: -54, z: 0 });
  assert.equal(book.lakes.length, 1);
  assert.equal(book.lakes[0].cells.size, 16);
  // Two off on x (a strip of 1 hidden between): the same lake.
  addTops(book, rect(5, -55, 0, 3, 3), { x: -5, y: -54, z: 0 });
  assert.equal(book.lakes.length, 1, "joined across a hidden strip");
  assert.equal(book.lakes[0].cells.size, 25);
  // Four off: another; one level down beside: another.
  addTops(book, rect(11, -55, 0, 2, 2), { x: -5, y: -54, z: 0 });
  addTops(book, rect(0, -56, 6, 2, 2), { x: -5, y: -54, z: 0 });
  assert.equal(book.lakes.length, 3);
  // Seen again: nothing new, nothing doubled.
  addTops(book, rect(0, -55, 0, 4, 4), { x: -5, y: -54, z: 0 });
  assert.equal(book.lakes.length, 3);
  assert.equal(book.lakes[0].cells.size, 25);
});

test("addTops: a sighting between two kept lakes makes them one, with the marks of both kept", () => {
  const book = newLakeBook();
  addTops(book, rect(0, 10, 0, 3, 3), { x: 0, y: 11, z: -4 });
  addTops(book, rect(8, 10, 0, 3, 3), { x: 8, y: 11, z: -4 });
  assert.equal(book.lakes.length, 2);
  book.lakes[0].tripFails = 1;
  book.lakes[1].castFailed = "step 9";
  addTops(book, rect(3, 10, 1, 5, 1), { x: 5, y: 11, z: -4 });
  assert.equal(book.lakes.length, 1, "one lake now");
  const lake = book.lakes[0];
  assert.equal(lake.cells.size, 23);
  assert.equal(lake.tripFails, 1);
  assert.equal(lake.castFailed, "step 9");
  for (const k of lake.cells) assert.equal(book.byCell.get(k), lake, `${k} points at the lake`);
  assert.equal(book.byCell.size, 23);
});

test("lakeToOffer: the nearest lake fit for the cast; not one judged unfit or not judged; not past the trip's reach", () => {
  const book = newLakeBook();
  addTops(book, rect(40, -55, 0, 6, 6), { x: 40, y: -54, z: -3 });
  addTops(book, rect(100, -55, 0, 6, 6), { x: 100, y: -54, z: -3 });
  addTops(book, rect(10, -55, 0, 2, 3), { x: 10, y: -54, z: -3 });
  const [mid, far, small] = book.lakes;
  const here = { x: 0, y: -54, z: 0 };
  assert.equal(lakeToOffer(book.lakes, here, noMemory()), null, "none judged yet");
  fit(far);
  fit(small, null);
  assert.equal(lakeToOffer(book.lakes, here, noMemory())?.lake, far, "the only fit one");
  fit(mid, "edge");
  const offer = lakeToOffer(book.lakes, here, noMemory());
  assert.equal(offer?.lake, mid, "the nearest fit one");
  assert.equal(Math.round(offer!.distance), 40);
  assert.deepEqual(offer!.top, { x: 40, y: -55, z: 0 });
  assert.equal(lakeToOffer(book.lakes, here, noMemory(), { skip: new Set([mid]) })?.lake, far, "skipped: the next");
  assert.equal(lakeToOffer(book.lakes, { x: -200, y: -54, z: 0 }, noMemory()), null, `none within ${LAKE_TRIP_MAX}`);
});

test("lakeToOffer: none while the bot is at a fit lake already (a top in sight beside one of its tops)", () => {
  const book = newLakeBook();
  addTops(book, rect(0, -55, 0, 8, 8), { x: -2, y: -54, z: 0 });
  addTops(book, rect(60, -55, 0, 8, 8), { x: 58, y: -54, z: 0 });
  fit(book.lakes[0]);
  fit(book.lakes[1]);
  const here = { x: -2, y: -54, z: 0 };
  assert.equal(lakeToOffer(book.lakes, here, noMemory(), { inSight: [{ x: 1, y: -55, z: 9 }] }), null, "a top seen two off the lake's");
  assert.equal(lakeToOffer(book.lakes, here, noMemory(), { inSight: [{ x: -20, y: -55, z: 0 }] })?.lake, book.lakes[0], "a small pool elsewhere in sight");
});

test("leftWhy: a cast failed at it, no way found twice, passed by the search (its tops or where), a site failed at it; else offered", () => {
  const book = newLakeBook();
  addTops(book, rect(0, -55, 0, 5, 5), { x: -2, y: -54, z: 0 });
  const lake = fit(book.lakes[0]);
  assert.equal(leftWhy(lake, noMemory()), null);
  lakeTripFailed(lake);
  assert.equal(leftWhy(lake, noMemory()), null, "one walk with no way: offered again");
  for (let i = 1; i < TRIP_FAILS_MAX; i++) lakeTripFailed(lake);
  assert.match(leftWhy(lake, noMemory()) ?? "", /no way found to it 2 times/);
  lake.tripFails = 0;
  const passedCells = { passed: [{ at: new Vec3(50, -55, 50), why: "6 still lava, no site", cells: new Set(["2,-55,2"]) }], badSites: [] };
  assert.match(leftWhy(lake, passedCells) ?? "", /passed it by \(6 still lava, no site\)/);
  const passedAt = { passed: [{ at: new Vec3(6, -55, 1), why: "no room", cells: new Set<string>() }], badSites: [] };
  assert.match(leftWhy(lake, passedAt) ?? "", /passed it by/, "passed where it lies");
  const bad = { passed: [], badSites: [{ key: "k", at: new Vec3(-1, -54, 2), why: "could not get at it to dig it out" }] };
  assert.match(leftWhy(lake, bad) ?? "", /a site at it failed/);
  assert.equal(leftWhy(lake, { passed: [], badSites: [{ key: "k", at: new Vec3(-20, -54, 2), why: "x" }] }), null, "a site failed elsewhere");
  lake.castFailed = "step 9 (lava buckets filled before the water runs)";
  assert.match(leftWhy(lake, noMemory()) ?? "", /a cast failed at it \(step 9/);
  assert.equal(lakeToOffer(book.lakes, { x: 30, y: -54, z: 0 }, noMemory()), null, "a lake left is not offered");
});

// ---- the bot's book, with a stand-in bot ----------------------------------------------------------------------

const LAVA = { id: 36, minStateId: 102, maxStateId: 117 };
const AIR = 0;
const STONE = 1;

/** A stand-in bot: the cells given by state id (air elsewhere), the inventory given (slot 9 on). */
function standIn(cells: Map<string, number>, items: Array<[string, number]> = [], at = new Vec3(0, -54, 0)): Bot {
  const slots: Array<{ name: string; count: number } | null> = Array.from({ length: 46 }, () => null);
  items.forEach(([name, count], i) => (slots[9 + i] = { name, count }));
  const k = (p: Vec3): string => `${p.x},${p.y},${p.z}`;
  return {
    entity: { position: at, height: 1.8 },
    game: { dimension: "overworld" },
    registry: {
      blocksByName: { lava: LAVA },
      blocksByStateId: Object.fromEntries([[AIR, { boundingBox: "empty" }], [STONE, { boundingBox: "block" }], ...Array.from({ length: 16 }, (_, i) => [LAVA.minStateId + i, { boundingBox: "empty" }])])
    },
    // 11z: items() too, as castPortal's castMissing reads it for the line's "the cast still needs".
    inventory: { slots, items: () => slots.filter((s): s is { name: string; count: number } => s !== null) },
    world: { getBlockStateId: (p: Vec3) => cells.get(k(p)) ?? AIR },
    blockAt: () => null,
    findBlocks: ({ maxDistance }: { maxDistance: number }) =>
      [...cells.entries()]
        .filter(([, id]) => id >= LAVA.minStateId && id <= LAVA.maxStateId)
        .map(([key]) => new Vec3(...(key.split(",").map(Number) as [number, number, number])))
        .filter((p) => p.distanceTo(at) <= maxDistance),
    on: () => undefined,
    once: () => undefined,
    emit: () => true
  } as unknown as Bot;
}

/** A lake w by d of still lava at y, two deep (lava under its top), with a flowing cell at its rim and a pocket under rock. */
function lakeWorld(x0: number, y: number, z0: number, w: number, d: number): Map<string, number> {
  const cells = new Map<string, number>();
  for (const t of rect(x0, y, z0, w, d)) {
    cells.set(`${t.x},${t.y},${t.z}`, LAVA.minStateId);
    cells.set(`${t.x},${t.y - 1},${t.z}`, LAVA.minStateId);
  }
  cells.set(`${x0 - 1},${y},${z0}`, LAVA.minStateId + 3);
  return cells;
}

test("lookForLakes (the open profile, through walls): the tops of still lava open to the air kept, not lava under lava, not flowing lava, not a pocket under the rock; in the overworld only", () => {
  const cells = lakeWorld(10, -55, 0, 4, 4);
  // A pocket of still lava under rock: deep down every pocket in the rock is lava; through walls only lava open to the air counts.
  cells.set("30,-55,0", LAVA.minStateId);
  cells.set("30,-54,0", STONE);
  const bot = standIn(cells);
  assert.equal(lookForLakes(bot, { mode: "open" }), 16);
  const book = lakeBook(bot);
  assert.equal(book.lakes.length, 1);
  assert.equal(book.byCell.has("30,-55,0"), false, "the pocket under the rock");
  assert.equal(book.byCell.has("10,-56,0"), false, "lava under the top is no top");
  assert.equal(book.byCell.has("9,-55,0"), false, "flowing lava is no top");
  assert.equal(lookForLakes(bot, { mode: "open" }), 0, "kept already");
  const nether = standIn(lakeWorld(10, 40, 0, 4, 4));
  (nether.game as { dimension: string }).dimension = "the_nether";
  assert.equal(lookForLakes(nether, { mode: "open" }), 0, "not in the Nether");
});

test("judgeLakes: the cast's rule (caves.ts lakeFit): 12 still lava or more fit for the room beside it, fewer none; under 8 not judged", async () => {
  const cells = lakeWorld(10, -55, 0, 4, 4);
  for (const t of rect(10, -55, 20, 3, 3)) cells.set(`${t.x},${t.y},${t.z}`, LAVA.minStateId);
  for (const t of rect(10, -55, 40, 2, 3)) cells.set(`${t.x},${t.y},${t.z}`, LAVA.minStateId);
  const bot = standIn(cells);
  lookForLakes(bot, { mode: "open" });
  await judgeLakes(bot, 8);
  const bySize = new Map(lakeBook(bot).lakes.map((l) => [l.cells.size, l]));
  assert.equal(bySize.get(16)?.fit, "room");
  assert.equal(bySize.get(9)?.fit, null, "9 still lava: none (blockAt unloaded, no edge)");
  assert.equal(bySize.get(6)?.fit, undefined, "6: not judged");
});

test("lakeForCast and the lakes the cast passed by or failed at: offered, then left (castMemory's passed, lakeCastFailed); castLeftAt says why", async () => {
  const cells = lakeWorld(60, -55, 0, 5, 5);
  const bot = standIn(cells);
  forgetCasts(bot);
  forgetLavaLakes(bot);
  lookForLakes(bot, { mode: "open" });
  const offer = await lakeForCast(bot, []);
  assert.ok(offer, "the lake 60 off is offered");
  assert.equal(offer!.lake.fit, "room");
  // At it, with its tops in sight: nothing to walk to.
  assert.equal(await lakeForCast(bot, [{ x: 61, y: -55, z: 1 }]), null);
  // The search passed it by.
  castMemory(bot).passed.push({ at: new Vec3(60, -55, 0), why: "no room", cells: new Set(["60,-55,0"]) });
  assert.equal(await lakeForCast(bot, []), null, "passed by: not offered");
  assert.match(castLeftAt(bot, [{ x: 62, y: -55, z: 2 }, { x: 60, y: -55, z: 0 }]) ?? "", /passed it by/);
  castMemory(bot).passed.length = 0;
  assert.ok(await lakeForCast(bot, []));
  // A cast failed at it.
  lakeCastFailed(bot, [new Vec3(62, -55, 2)], "step 9 (lava buckets filled before the water runs): no still lava in reach");
  assert.equal(await lakeForCast(bot, []), null, "a cast failed at it: not offered");
  assert.match(castLeftAt(bot, [{ x: 61, y: -55, z: 3 }]) ?? "", /a cast failed at it \(step 9/);
  assert.equal(castLeftAt(bot, [{ x: 200, y: -55, z: 3 }]), null, "another lake");
});

test("the observation's line: a fit lake kept, the cast's buckets carried, no portal cast; not after a cast, nor for a lake left (11z: before the buckets too, lakeKnown11z.test.ts)", async () => {
  const kit: Array<[string, number]> = [["water_bucket", 1], ["bucket", 1], ["cobblestone", 30]];
  const bot = standIn(lakeWorld(50, -55, 0, 5, 5), kit);
  lookForLakes(bot, { mode: "open" });
  assert.match(lavaLakeLine(bot), /^LAVA seen: \(50, -55, 0\), 25 still lava seen \(more of the lake may lie under the rock\), 50 blocks east of here; mc\.castPortal\(\) goes there and digs it free when no lava is in sight\.$/, "not judged yet: lava seen");
  await judgeLakes(bot);
  const line = lavaLakeLine(bot);
  assert.match(line, /^LAVA LAKE seen: \(50, -55, 0\), 25 still lava seen, fit for the cast \(a room beside it\), 50 blocks east of here; mc\.castPortal\(\) goes there itself when no lake fit for it is in sight\.$/, line);
  assert.ok(line.length < 220, `short: ${line.length}`);
  const far = standIn(lakeWorld(300, -55, 0, 5, 5), kit);
  lookForLakes(far, { mode: "open" });
  noteLavaTops(far, rect(300, -55, 0, 5, 5));
  await judgeLakes(far);
  // The stand-in's findBlocks reaches 64: the far lake noted by hand, then judged.
  assert.match(lavaLakeLine(far), /mc\.goTo there first, then mc\.castPortal\(\)/);
  lakeCastFailed(bot, [new Vec3(50, -55, 0)], "step 10");
  assert.equal(lavaLakeLine(bot), "", "a cast failed at it");
  const lit = standIn(lakeWorld(50, -55, 0, 5, 5), kit);
  lookForLakes(lit, { mode: "open" });
  await judgeLakes(lit);
  assert.notEqual(lavaLakeLine(lit), "");
  notePortalCast(lit);
  assert.equal(lavaLakeLine(lit), "", "a portal cast: no more");
});

// ---- the cast's own frames (the owner's third word: a cast begun, or a portal standing, always found again) ---------

const framePlan = (x: number, z: number): CastFrame["plan"] => ({ frame: { origin: new Vec3(x, -56, z), lake: new Vec3(1, 0, 0), along: new Vec3(0, 0, 1) }, three: false, digs: [], lavaOff: 8, endStands: 2 });

test("frameToResume: the cast's own portal first, then a frame begun and not left, the nearest within reach; noteFrameStopped leaves one after two failed calls back, never for a cut", () => {
  const bot = standIn(new Map());
  forgetLavaLakes(bot);
  const steps: string[] = ["1 helper at (1,2,1)"];
  const near = noteCastFrame(bot, framePlan(20, 0), [new Vec3(21, -55, 0)], steps);
  const far = noteCastFrame(bot, framePlan(120, 0), [], []);
  assert.equal(noteCastFrame(bot, framePlan(20, 0), [], steps), near, "the same site begun again is the one kept");
  const frames = castFrames(bot);
  assert.equal(frames.length, 2);
  assert.deepEqual(frameCell(near).toArray(), [21, -55, 0], "named by the edge's first cell (1,0,1)");
  assert.equal(frameToResume(frames, { x: 0, y: -54, z: 0 }), near);
  noteFrameLit(far);
  assert.equal(frameToResume(frames, { x: 0, y: -54, z: 0 }), far, "a portal standing first");
  assert.equal(frameToResume(frames, { x: -150, y: -54, z: 0 }), near, `the portal ${270} off: past reach`);
  noteFrameStopped(near, "cut", true);
  assert.equal(near.left, undefined, "a cut is no fail");
  noteFrameStopped(near, "step 9 (lava buckets ...): no still lava in reach", false);
  assert.equal(near.left, undefined, "the first fail, not come back to");
  noteFrameStopped(near, "step 10: no face", true);
  assert.equal(near.left, undefined, "one call back failed");
  noteFrameStopped(near, "step 10: no face", true);
  assert.match(near.left ?? "", /2 calls back at it failed/);
  assert.equal(frameToResume(frames.filter((f) => f !== far), { x: 0, y: -54, z: 0 }), null, "left: not gone back to");
});

test("castPlaceLine: the portal cast, else the frame begun (what was done, why it stopped), else the lake; in the overworld only", async () => {
  const kit: Array<[string, number]> = [["water_bucket", 1], ["bucket", 1]];
  const bot = standIn(lakeWorld(50, -55, 0, 5, 5), kit);
  forgetLavaLakes(bot);
  lookForLakes(bot, { mode: "open" });
  await judgeLakes(bot);
  assert.match(castPlaceLine(bot), /^LAVA LAKE seen/);
  const f = noteCastFrame(bot, framePlan(20, 0), [], ["1 helper at (1,2,1)", "2 water at (1,1,1): (1,0,1) obsidian"]);
  noteFrameStopped(f, "cut", false);
  const begun = castPlaceLine(bot);
  assert.match(begun, /^PORTAL CAST BEGUN at \(21, -55, 0\), 21 blocks east of here, not lit \(done: 2 water at \(1,1,1\): \(1,0,1\) obsidian; stopped: cut\): mc\.castPortal\(\) goes back to it and finishes it\.$/, begun);
  noteFrameLit(f);
  assert.match(castPlaceLine(bot), /^NETHER PORTAL cast by you at \(21, -55, 0\), 21 blocks east of here: the way into the Nether and back \(mc\.goTo there, then mc\.enterPortal\(\)\)\.$/);
  (bot.game as { dimension: string }).dimension = "the_nether";
  assert.equal(castPlaceLine(bot), "", "not in the Nether");
});

test("lakeToOffer with partly (the owner's fourth word): no fit lake known and no lava in sight here, the nearest lava seen, one block of it or more; never over a fit lake, nor with lava in sight", () => {
  const book = newLakeBook();
  addTops(book, [{ x: 60, y: -55, z: 0 }], { x: 58, y: -54, z: 0 });
  addTops(book, rect(100, -55, 0, 2, 2), { x: 98, y: -54, z: 0 });
  const [one, four] = book.lakes;
  const here = { x: 0, y: -54, z: 0 };
  assert.equal(lakeToOffer(book.lakes, here, noMemory()), null, "without partly: none");
  const offer = lakeToOffer(book.lakes, here, noMemory(), { partly: true });
  assert.equal(offer?.lake, one, "the single block seen 60 off");
  assert.equal(offer?.partly, true);
  assert.equal(lakeToOffer(book.lakes, here, noMemory(), { partly: true, inSight: [{ x: -5, y: -55, z: 0 }] }), null, "lava in sight here: that first");
  one.castFailed = "step 9";
  assert.equal(lakeToOffer(book.lakes, here, noMemory(), { partly: true })?.lake, four, "a lake left: the next");
  fit(four);
  addTops(book, rect(30, -55, 30, 2, 2), { x: 28, y: -54, z: 30 });
  const fitOffer = lakeToOffer(book.lakes, here, noMemory(), { partly: true });
  assert.equal(fitOffer?.lake, four, "a fit lake before nearer lava of unknown size");
  assert.equal(fitOffer?.partly, undefined);
});

test("the watcher looks while it runs and not after stopWatchingLavaLakes (the book kept); it can be started again", async () => {
  const bot = standIn(lakeWorld(10, -55, 0, 4, 4));
  const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  watchLavaLakes(bot, () => ({ mode: "open" }) as never, 5);
  await wait(60);
  const looks = lakeWatchStats(bot).looks;
  assert.ok(looks >= 1, `looks: ${looks}`);
  assert.equal(lakeBook(bot).lakes.length, 1, "the lake seen");
  stopWatchingLavaLakes(bot);
  const after = lakeWatchStats(bot).looks;
  // Moved: a running watcher looks again at once (a look waits only while the eyes stay in one cell).
  (bot.entity as unknown as { position: Vec3 }).position = new Vec3(3, -54, 0);
  await wait(60);
  assert.equal(lakeWatchStats(bot).looks, after, "no look after the stop");
  assert.equal(lakeBook(bot).lakes.length, 1, "the book kept");
  watchLavaLakes(bot, () => ({ mode: "open" }) as never, 5);
  await wait(60);
  assert.ok(lakeWatchStats(bot).looks > after, "started again");
  stopWatchingLavaLakes(bot);
});
