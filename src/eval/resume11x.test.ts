// 11x: a resumed run gets the body's sightings back (the warped forests, the lava lakes fit for the cast, the fortresses),
// read from the old trace's warped_seen, lava_lake_seen and fortress_seen and its resumedFrom chain. z11c-s2r2 on server
// 2: after the resume mc.pearlHunt said "no warped forest in sight or seen: the search outward" and searched from the
// portal, 330 blocks from the forest its earlier parts had hunted at about (-2318, 37, 1951).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { fortressToWalk } from "../body/fortressSight";
import { lakeBook, lakeToOffer } from "../body/lavaLakes";
import { nearestToHunt, warpedSightings } from "../body/warpedForest";
import { mergeSightings, readResume, resumeSightings, type ResumeSightings } from "./resume";

const FIXTURE = path.join(__dirname, "fixtures", "z11c-s2-end.jsonl");
const T0 = 1795724318780;

function trace(lines: object[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "resume11x-"));
  const file = path.join(dir, "run-01.jsonl");
  fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
  return file;
}

const start = (resumedFrom?: string, t0 = T0): object => ({ t: 1, type: "run_start", scenario: "z1-dragon-from-nothing", run: 1, clock: { t0EpochMs: t0 }, ...(resumedFrom ? { resumedFrom: { trace: resumedFrom, seconds: 100 } } : {}) });
const memoryFinal = { t: 9, type: "memory_final", places: [], notes: [], helpers: [], containers: [], profile: "" };
const tasksFinal = { t: 9, type: "tasks_final", queue: [], plan: null, open: [], journal: [] };

// The real records of z11c-s2 (its fortresses, its first warped forests) and of z11c-s2r (the forest it hunted in).
const s2 = (): string =>
  trace([
    start(),
    { t: 10222612, type: "fortress_seen", at: { x: -2087, y: 51, z: 2315 }, block: "nether_bricks", from: { x: -2117, y: 36, z: 2276 }, distance: 52, visit: 0, foundFirst: true },
    { t: 10423285, type: "fortress_seen", at: { x: -2085, y: 58, z: 2349 }, block: "nether_brick_fence", from: { x: -2085, y: 57, z: 2346 }, distance: 3, visit: 1, foundFirst: true },
    { t: 12442078, type: "warped_seen", at: { x: -2307, y: 56, z: 1966 }, block: "warped_wart_block", from: { x: -2243, y: 54, z: 2016 }, distance: 82 },
    { t: 14106013, type: "fortress_seen", at: { x: -2087, y: 51, z: 2315 }, block: "nether_bricks", from: { x: -2117, y: 36, z: 2275 }, distance: 56, visit: 2, foundFirst: true },
    { t: 17772711, type: "warped_seen", at: { x: -2384, y: 40, z: 2008 }, block: "warped_nylium", from: { x: -2312, y: 35, z: 2041 }, distance: 80 },
    memoryFinal,
    tasksFinal
  ]);
const s2r = (earlier: string): string =>
  trace([
    start(earlier, T0 + 20_000_000),
    { t: 242102, type: "warped_seen", at: { x: -2318, y: 36, z: 1957 }, block: "warped_nylium", from: { x: -2318, y: 37, z: 1957 }, distance: 1 },
    { t: 335118, type: "warped_seen", at: { x: -2315, y: 36, z: 1932 }, block: "warped_nylium", from: { x: -2316, y: 37, z: 1932 }, distance: 1 },
    { t: 1189591, type: "warped_seen", at: { x: -2384, y: 40, z: 2008 }, block: "warped_nylium", from: { x: -2314, y: 35, z: 2040 }, distance: 78 },
    { t: 1189600, type: "warped_seen", bot: "Mate", at: { x: 0, y: 0, z: 0 }, block: "warped_nylium" }
  ]);

/** A bot as the books read it (an emitter: the trace's events), standing at `at` in `dimension`. */
function fakeBot(dimension: string, at: Vec3): Bot & EventEmitter {
  const bot = new EventEmitter() as unknown as Bot & EventEmitter;
  Object.assign(bot, { game: { dimension: `minecraft:${dimension}` }, entity: { position: at }, inventory: { slots: [] }, blockAt: () => null, findBlocks: () => [] });
  return bot;
}

test("the fixture's 3 lava lakes are read with their fit, still lava and time; no warped forest, no fortress", async () => {
  const r = await readResume(FIXTURE);
  assert.deepEqual(
    r.sightings.lavaLakes.map((l) => [l.at.x, l.at.y, l.at.z, l.fit, l.still]),
    [
      [-16975, -55, 18203, "edge", 19],
      [-16961, -55, 18206, "edge", 8],
      [-16946, -55, 18132, "room", 12]
    ]
  );
  assert.equal(r.sightings.lavaLakes[0].seenAt, T0 + 4466980);
  assert.deepEqual(r.sightings.lavaLakes[0].from, { x: -16975, y: -53, z: 18200 });
  assert.deepEqual(r.sightings.warped, []);
  assert.deepEqual(r.sightings.fortresses, []);
});

test("a resume of a resume gets every part's sightings, each place once (its latest record), the earlier parts' first, no other bot's", async () => {
  const first = s2();
  const second = s2r(first);
  const third = trace([start(second, T0 + 30_000_000), { t: 508523, type: "fortress_seen", at: { x: -2087, y: 38, z: 2300 }, block: "nether_bricks", from: { x: -2135, y: 39, z: 2250 }, distance: 69, visit: 0, foundFirst: true }]);
  const r = await readResume(third);
  assert.deepEqual(
    r.sightings.warped.map((s) => [s.at.x, s.at.z]),
    [
      [-2307, 1966],
      [-2318, 1957],
      [-2315, 1932],
      [-2384, 2008]
    ],
    "the forest at (-2384, 2008) once, as z11c-s2r saw it last"
  );
  assert.deepEqual(r.sightings.warped[3].from, { x: -2314, y: 35, z: 2040 });
  assert.equal(r.sightings.warped[3].seenAt, T0 + 20_000_000 + 1189591);
  assert.deepEqual(
    r.sightings.fortresses.map((s) => [s.at.x, s.at.y, s.at.z, s.block]),
    [
      [-2085, 58, 2349, "nether_brick_fence"],
      [-2087, 51, 2315, "nether_bricks"],
      [-2087, 38, 2300, "nether_bricks"]
    ]
  );
  // Its own record only once: the first part's memory kept (11w), not taken over.
  assert.ok(r.memory, "11w: the memory of the part that wrote one");
});

test("a chain that names itself round is read once round", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "resume11x-loop-"));
  const a = path.join(dir, "a.jsonl");
  const b = path.join(dir, "b.jsonl");
  const w = (file: string, from: string, x: number): void =>
    fs.writeFileSync(file, [start(from), { t: 5, type: "warped_seen", at: { x, y: 40, z: 0 }, block: "warped_nylium" }, memoryFinal, tasksFinal].map((l) => JSON.stringify(l)).join("\n") + "\n");
  w(a, b, 100);
  w(b, a, 200);
  const r = await readResume(a);
  assert.deepEqual(
    r.sightings.warped.map((s) => s.at.x),
    [200, 100]
  );
});

test("an earlier trace that cannot be read leaves the sightings to the run's own when its memory is its own; without memory it still throws (11w)", async () => {
  const broken = trace([{ t: 1, type: "state", dimension: "the_nether" }]);
  const own = trace([start(broken), { t: 5, type: "warped_seen", at: { x: 1, y: 2, z: 3 }, block: "warped_stem" }, memoryFinal, tasksFinal]);
  const r = await readResume(own);
  assert.deepEqual(
    r.sightings.warped.map((s) => s.at),
    [{ x: 1, y: 2, z: 3 }]
  );
  const none = trace([start(broken)]);
  await assert.rejects(readResume(none), /no run_start/);
});

test("a trace without sightings resumes as before: none read, none kept, the books empty", async () => {
  const file = trace([start(), memoryFinal, tasksFinal]);
  const r = await readResume(file);
  assert.deepEqual(r.sightings, { warped: [], lavaLakes: [], fortresses: [] });
  const bot = fakeBot("the_nether", new Vec3(-2235, 67, 2092));
  assert.deepEqual(resumeSightings(bot, r.sightings), { warped: { read: 0, kept: 0 }, lavaLakes: { read: 0, kept: 0 }, fortresses: { read: 0, kept: 0 } });
  assert.equal(nearestToHunt(bot), null);
  assert.equal(fortressToWalk(bot), null);
});

test("z11c-s2r2's resume: the forest of the earlier parts is the hunt's, the fortress the walk back's, the lakes the cast's; told to no one", async () => {
  const third = trace([start(s2r(s2()), T0 + 30_000_000)]);
  const r = await readResume(third);
  const fixture = await readResume(FIXTURE);
  const sightings: ResumeSightings = { ...r.sightings, lavaLakes: fixture.sightings.lavaLakes };
  // Where z11c-s2r2's setup_resumed found the bot.
  const bot = fakeBot("the_nether", new Vec3(-2235.5, 67, 2092.5));
  const told: string[] = [];
  for (const event of ["warped_seen", "lava_lake_seen", "fortress_seen"]) bot.on(event, () => told.push(event));
  const resumed = resumeSightings(bot, sightings);
  assert.deepEqual(resumed.warped.read, 4);
  // (-2307, 1966) and (-2318, 1957) are one forest within 24 blocks; so are its others with theirs.
  assert.equal(resumed.warped.kept, warpedSightings(bot).length);
  assert.ok(resumed.warped.kept >= 2 && resumed.warped.kept <= 4);
  const forest = nearestToHunt(bot);
  assert.ok(forest, "a forest seen: no search outward");
  assert.ok(Math.hypot(forest.at.x + 2318, forest.at.z - 1951) < 80, `the hunted forest, got (${forest.at.x}, ${forest.at.z})`);
  assert.deepEqual(resumed.fortresses, { read: 2, kept: 2 });
  // From the Nether portal (-2117, 36, 2276): the fortress within the walk back's 256.
  bot.entity.position = new Vec3(-2117.5, 36, 2276.5);
  const fortress = fortressToWalk(bot);
  assert.ok(fortress, "a fortress of this visit within the walk back's reach");
  assert.deepEqual([fortress.at.x, fortress.at.z], [-2087, 2315]);
  assert.deepEqual(resumed.lavaLakes, { read: 3, kept: 3 });
  // The lakes are the overworld's, whatever dimension the bot resumed in.
  bot.game.dimension = "minecraft:overworld" as never;
  const lakes = lakeBook(bot).lakes;
  assert.deepEqual(
    lakes.map((l) => [l.at.x, l.at.z, l.fit, l.fitFor]),
    [
      [-16975, 18203, "edge", 19],
      [-16961, 18206, "edge", 8],
      [-16946, 18132, "room", 12]
    ]
  );
  const offer = lakeToOffer(lakes, { x: -16956, y: 3, z: 18195 }, null);
  assert.ok(offer && offer.lake.fit, "the cast is offered a lake fit for it");
  assert.deepEqual(told, [], "the new trace's sightings stay the new eyes' own");
  // Again (a second replay) keeps nothing new.
  bot.game.dimension = "minecraft:the_nether" as never;
  const again = resumeSightings(bot, sightings);
  assert.deepEqual([again.warped.kept, again.lavaLakes.kept, again.fortresses.kept], [0, 0, 0]);
});

test("mergeSightings: each place once, its latest record at the end", () => {
  const s = (x: number, block: string) => ({ at: { x, y: 0, z: 0 }, block, from: null, seenAt: null });
  const a: ResumeSightings = { warped: [s(1, "a"), s(2, "b")], lavaLakes: [], fortresses: [s(5, "f")] };
  const b: ResumeSightings = { warped: [s(1, "c")], lavaLakes: [], fortresses: [] };
  const m = mergeSightings(a, null, b);
  assert.deepEqual(
    m.warped.map((w) => [w.at.x, w.block]),
    [
      [2, "b"],
      [1, "c"]
    ]
  );
  assert.equal(m.fortresses.length, 1);
});

// 13k: the ground the fortress search saw and walked (fortress_ground), back into its memory on a resume: z11z-s3 searched
// 200 by 200 blocks of the Nether for 95 minutes; a resumed run started over in the same circle.
test("13k: nether_ground's cells are read, joined over the chain (most seen, walked if any) and kept as the search's ground", async () => {
  const first = trace([
    start(),
    { t: 100, type: "nether_ground", what: "fortress", cells: [[-140, 34, 12, 0], [-139, 34, 40, 1]], searched: 2 },
    { t: 200, type: "nether_ground", what: "fortress", cells: [[-140, 34, 20, 0]], searched: 2 },
    memoryFinal,
    tasksFinal
  ]);
  const second = trace([start(first, T0 + 20_000_000), { t: 50, type: "nether_ground", what: "fortress", cells: [[-140, 34, 18, 1], [-138, 35, 5, 0]], searched: 3 }, { t: 60, type: "nether_ground", what: "warped forest", cells: [[-150, 40, 3, 1]], searched: 1 }]);
  const r = await readResume(second);
  const byCell = new Map((r.sightings.netherGround?.fortress ?? []).map((c) => [`${c[0]},${c[1]}`, c]));
  assert.deepEqual(byCell.get("-140,34"), [-140, 34, 20, 1], "the most columns seen, walked in the later part");
  assert.deepEqual(byCell.get("-139,34"), [-139, 34, 40, 1]);
  assert.deepEqual(byCell.get("-138,35"), [-138, 35, 5, 0]);
  const bot = fakeBot("overworld", new Vec3(-17900, 64, 4600));
  const resumed = resumeSightings(bot, r.sightings);
  assert.deepEqual(r.sightings.netherGround?.["warped forest"], [[-150, 40, 3, 1]], "the forest search's ground apart");
  assert.deepEqual(resumed.netherGround, { read: 4, kept: 4 });
  const { restoreSearchedGround } = await import("../body/fortressSearch");
  assert.equal(restoreSearchedGround(bot, []), 0);
  // None traced (an old run before 13k): no field, nothing kept.
  const none = await readResume(trace([start(), memoryFinal, tasksFinal]));
  assert.equal(none.sightings.netherGround, undefined);
  assert.equal(resumeSightings(fakeBot("overworld", new Vec3(0, 64, 0)), none.sightings).netherGround, undefined);
});
