// Round w2: the build's course with hands that only change a map: passes, helpers, failures.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { blockDataFor } from "./blockData";
import { blockState, formatBlockState, parseBlockState, type BlockState } from "./blockState";
import { describeBuild, executeBuild, secondCell, supportChain, type BuildHands } from "./execute";
import { cellKey } from "./faces";
import { structureFrom, type Structure } from "./schematic";

const data = blockDataFor();
const AIR = blockState("air");

/** Hands over a map: stone below y 0; `refuse` cells cannot be placed; `wrongOnce` come out wrong at the first click. */
function fakeHands(options: { refuse?: string[]; wrongOnce?: string[]; helper?: string | null; carried?: Record<string, number>; setsStates?: boolean; saysLack?: boolean } = {}) {
  const map = new Map<string, BlockState>();
  const carried = options.carried ? { ...options.carried } : null;
  const log: string[] = [];
  const wrong = new Set(options.wrongOnce ?? []);
  const world = (p: Vec3Like): BlockState => map.get(cellKey(p)) ?? (p.y < 0 ? blockState("stone") : AIR);
  const hands: BuildHands = {
    world,
    isSolid: (p) => data.isSolid(world(p).name),
    async dig(p) {
      log.push(`dig ${cellKey(p)}`);
      map.set(cellKey(p), AIR);
    },
    async place(p, target, item, ways, o) {
      assert.ok(ways.length > 0);
      assert.ok(o.keepClear.some((c) => cellKey(c) === cellKey(p)), "its own cell kept clear of the body");
      if (options.refuse?.includes(cellKey(p))) throw new Error("no spot to stand on");
      if (carried && item in carried) {
        // As the body's hands say it (src/body/buildHands.ts): an ActionError "missing_item".
        if (carried[item] < 1) throw Object.assign(new Error(`no ${item} carried`), { code: "missing_item", data: { item } });
        carried[item]--;
      }
      log.push(`place ${target.name} ${cellKey(p)}`);
      map.set(cellKey(p), target);
      if (wrong.delete(cellKey(p))) return { attempts: 2 };
      return { attempts: 1 };
    },
    async pour(p, liquid, into) {
      log.push(`pour ${liquid}${into ? ` into ${into.name}` : ""} ${cellKey(p)}`);
      map.set(cellKey(p), into ?? blockState(liquid, { level: "0" }));
    },
    async adjust(p, target) {
      map.set(cellKey(p), target);
    },
    async settle() {
      log.push("settle");
    },
    async abandon(helpers) {
      log.push(`abandon ${helpers.map(cellKey).join(" ")}`.trim());
      for (const p of helpers) map.set(cellKey(p), AIR);
    },
    helperItem: () => (options.helper === undefined ? "dirt" : options.helper),
    // ct53: as the body's hands, asked before a click whether the block's item is carried.
    ...(options.saysLack ? { lack: (_target: BlockState, item: string) => (carried && item in carried && carried[item] < 1 ? Object.assign(new Error(`no ${item} carried`), { code: "missing_item", data: { item } }) : null) } : {}),
    ...(options.setsStates ? { setsStates: true } : {})
  };
  return { hands, map, log, carried };
}

const column = (rows: string[], legend: Record<string, string>): Structure =>
  structureFrom({ x: rows[0].length, y: rows.length, z: 1 }, 4671, (x, y) => parseBlockState(legend[rows[y][x]] ?? "air"));

test("a small wall is built in one pass and the diff afterwards finds nothing left", async () => {
  const wall = column(["ccc", "cTc"], { c: "cobblestone", T: "glass" });
  const { hands, log } = fakeHands();
  const r = await executeBuild(wall, { x: 0, y: 0, z: 0 }, hands, data);
  assert.equal(r.placed, 6);
  assert.deepEqual(r.remaining, { place: 0, replace: 0, dig: 0, drain: 0, adjust: 0 });
  assert.equal(r.passes, 1);
  assert.equal(log.at(-1), "settle", "comes down from any column at the end of a pass");
  assert.match(describeBuild(r), /^Built in \d+ s over 1 pass: 6 placed \(0 after a wrong first click\)/);
});

test("a block nothing holds gets a line of helpers from the ground, which is taken down again", async () => {
  // A lamp hanging in the air two above the ground, beside the wall but not touching it.
  const s = structureFrom({ x: 3, y: 3, z: 1 }, 4671, (x, y) => (x === 0 ? blockState("stone_bricks") : x === 2 && y === 2 ? blockState("glass") : AIR));
  const { hands, map, log } = fakeHands();
  const r = await executeBuild(s, { x: 0, y: 0, z: 0 }, hands, data);
  assert.deepEqual(r.remaining.place, 0);
  assert.equal(formatBlockState(map.get("2,2,0")!), "minecraft:glass");
  assert.ok(r.helpers.placed > 0);
  assert.deepEqual(r.helpers.left, []);
  assert.ok([...map.values()].every((b) => b.name !== "dirt"), "no helper left standing");
  const helperPlaces = log.filter((l) => l.startsWith("place dirt"));
  const helperDigs = log.filter((l) => l.startsWith("dig"));
  assert.equal(helperDigs.length, helperPlaces.length);
});

test("the shortest line of free cells from a block that stands, placed from that end", () => {
  const map = new Map<string, BlockState>([["0,3,0", blockState("stone")]]);
  const world = (p: Vec3Like): BlockState => map.get(cellKey(p)) ?? (p.y < 0 ? blockState("stone") : AIR);
  const line = supportChain({ x: 2, y: 3, z: 0 }, { world, isSolid: (p) => data.isSolid(world(p).name) }, () => true);
  assert.deepEqual(line, [{ x: 1, y: 3, z: 0 }], "one helper between the block that stands and the cell");
  const none = supportChain({ x: 0, y: 30, z: 0 }, { world, isSolid: (p) => data.isSolid(world(p).name) }, () => true, 4);
  assert.equal(none, null, "nothing within 4");
});

test("a cell that cannot be placed is retried in the next passes and reported; a wrong first click is counted", async () => {
  const wall = column(["ccc"], { c: "cobblestone" });
  const { hands } = fakeHands({ refuse: ["1,0,0"], wrongOnce: ["2,0,0"] });
  const r = await executeBuild(wall, { x: 0, y: 0, z: 0 }, hands, data, { maxPasses: 2 });
  assert.equal(r.passes, 2);
  assert.equal(r.remaining.place, 1);
  assert.equal(r.retried, 1);
  assert.equal(r.failures.filter((f) => f.kind === "place").length, 2, "once a pass");
  assert.match(describeBuild(r), /^Not finished .*\nLeft: place 1\.\nProblems \(2\): place at \(1, 0, 0\): no spot to stand on/);
});

test("without helper blocks a floating block is reported, not guessed at; two-item blocks are said not to be built yet", async () => {
  const s = structureFrom({ x: 2, y: 4, z: 1 }, 4671, (x, y) => (x === 1 && y === 3 ? blockState("glass") : x === 0 && y === 0 ? blockState("potted_cactus") : AIR));
  const { hands } = fakeHands({ helper: null });
  const r = await executeBuild(s, { x: 0, y: 0, z: 0 }, hands, data, { maxPasses: 1 });
  assert.deepEqual(r.failures.map((f) => f.why).sort(), ["no helper blocks carried (dirt, cobblestone, ...)", "potted_cactus takes 2 items; such blocks are not built yet"]);
});

test("what the bot dug to get out at the end of a pass is put back in the next one", async () => {
  const wall = column(["ccc", "ccc"], { c: "stone_bricks" });
  const { hands, map } = fakeHands();
  let freed = false;
  // As the body's settle does when the last block walled the bot in: a hole dug through the wall.
  hands.settle = async () => {
    if (freed) return;
    freed = true;
    map.set("1,0,0", AIR);
    map.set("1,1,0", AIR);
  };
  const r = await executeBuild(wall, { x: 0, y: 0, z: 0 }, hands, data);
  assert.equal(r.passes, 2);
  assert.equal(r.placed, 8, "six, then the two dug out again");
  assert.deepEqual(r.remaining, { place: 0, replace: 0, dig: 0, drain: 0, adjust: 0 });
});

test("a door keeps its upper cell clear, a bed its head", () => {
  assert.deepEqual(secondCell({ x: 0, y: 0, z: 0 }, parseBlockState("oak_door[facing=north,half=lower]")), { x: 0, y: 1, z: 0 });
  assert.deepEqual(secondCell({ x: 0, y: 0, z: 0 }, parseBlockState("red_bed[facing=east,part=foot]")), { x: 1, y: 0, z: 0 });
  assert.equal(secondCell({ x: 0, y: 0, z: 0 }, parseBlockState("oak_stairs[facing=east,half=bottom]")), null);
});

test("a stopped build stops at the next step, cleans up, says so, and a second build goes on from what stands", async () => {
  const wall = column(["cccc"], { c: "cobblestone" });
  const stop = new AbortController();
  const { hands, log } = fakeHands();
  let n = 0;
  const r = await executeBuild(wall, { x: 0, y: 0, z: 0 }, hands, data, { signal: stop.signal, onProgress: () => (++n === 2 ? stop.abort("night falls") : undefined) });
  assert.equal(r.stopped, "night falls");
  assert.equal(r.placed, 1);
  assert.equal(r.remaining.place, 3);
  assert.ok(log.includes("abandon"), "helpers and the bot down");
  assert.match(describeBuild(r), /^Stopped \(night falls\) in /);
  const again = await executeBuild(wall, { x: 0, y: 0, z: 0 }, hands, data);
  assert.deepEqual([again.placed, again.remaining.place, again.stopped], [3, 0, undefined]);
});

test("a stop while a floating block's helpers stand hands them to the cleanup", async () => {
  const s = structureFrom({ x: 3, y: 3, z: 1 }, 4671, (x, y) => (x === 0 ? blockState("stone_bricks") : x === 2 && y === 2 ? blockState("glass") : AIR));
  const { hands, map, log } = fakeHands();
  const stop = new AbortController();
  const place = hands.place.bind(hands);
  // The stop comes as the glass is to be placed, its helper standing.
  hands.place = async (p, target, item, ways, o) => {
    if (target.name === "glass") {
      stop.abort("the owner stops it");
      const error = Object.assign(new Error("stopped: the owner stops it"), { code: "aborted" });
      throw error;
    }
    return place(p, target, item, ways, o);
  };
  const r = await executeBuild(s, { x: 0, y: 0, z: 0 }, hands, data, { signal: stop.signal });
  assert.equal(r.stopped, "the owner stops it");
  const abandon = log.find((l) => l.startsWith("abandon"));
  assert.ok(abandon && abandon !== "abandon", `the standing helper handed over: ${abandon}`);
  assert.ok([...map.values()].every((b) => b.name !== "dirt"));
  assert.deepEqual(r.helpers.left, []);
});

test("w2d: a row of floating cells needs a line of helpers to its first cell only; the next go against the one before", async () => {
  // Four planks in a row three above the ground, nothing beside them: the order lists all four as
  // floating. Settlement run 6 put a helper under each (166 in one cottage).
  const s = structureFrom({ x: 6, y: 4, z: 1 }, 4671, (x, y) => (y === 3 && x >= 2 ? blockState("oak_planks") : AIR));
  const { hands, log } = fakeHands();
  const r = await executeBuild(s, { x: 0, y: 0, z: 0 }, hands, data);
  assert.deepEqual(r.remaining.place, 0);
  assert.equal(r.helpers.placed, 3, "a column of three under the first plank");
  assert.deepEqual(log.filter((l) => l.startsWith("place oak_planks")), ["place oak_planks 2,3,0", "place oak_planks 3,3,0", "place oak_planks 4,3,0", "place oak_planks 5,3,0"]);
});

test("w2d: with states set by command, a rim of lying logs goes on the wall under it, and no helper is placed", async () => {
  // A wall with logs lying on it: north-south at its ends, east-west between, so no log has a block
  // along its axis but another log of the rim.
  const s = structureFrom({ x: 4, y: 2, z: 1 }, 4671, (x, y) => (y === 0 ? blockState("cobblestone") : x === 0 || x === 3 ? parseBlockState("oak_log[axis=z]") : parseBlockState("oak_log[axis=x]")));
  const clicked = await executeBuild(s, { x: 0, y: 0, z: 0 }, fakeHands().hands, data);
  assert.ok(clicked.helpers.placed > 0, "by look and click: a helper beside the end of the rim");
  const plain = await executeBuild(s, { x: 0, y: 0, z: 0 }, fakeHands({ setsStates: true }).hands, data);
  assert.deepEqual([plain.remaining.place, plain.helpers.placed], [0, 0]);
});

test("w2d: a floor is not laid over the cells left for lack of their block: the way in to them stays open", async () => {
  // Settlement run 6, finding 8: a layer of cobblestone with a floor of planks on it, and the
  // cobblestone running out. The middle cell lacking has no side open to the air outside the
  // structure: the plank over it is its way in, and waits. The cells at the rim are reached from
  // the side, so the planks over them go in.
  const s = structureFrom({ x: 3, y: 2, z: 3 }, 4671, (_x, y) => blockState(y === 0 ? "cobblestone" : "oak_planks"));
  const { hands, map, carried } = fakeHands({ carried: { cobblestone: 4, oak_planks: 9 } });
  const r = await executeBuild(s, { x: 0, y: 0, z: 0 }, hands, data);
  assert.equal(r.remaining.place, 6, "five cobblestone lacking, and the plank over the middle one");
  assert.equal(map.get("1,1,1"), undefined, "the plank over the middle stays out");
  assert.equal([...map.values()].filter((b) => b.name === "oak_planks").length, 8, "the other planks are in");
  assert.ok(r.failures.some((f) => cellKey(f.pos) === "1,1,1" && /^kept open as the way in to \(1, 0, 1\), which waits for cobblestone$/.test(f.why)), describeBuild(r));
  // The model brings cobblestone and takes the package again: the middle cell first, then its plank.
  carried!.cobblestone = 5;
  const again = await executeBuild(s, { x: 0, y: 0, z: 0 }, hands, data);
  assert.deepEqual(again.remaining, { place: 0, replace: 0, dig: 0, drain: 0, adjust: 0 }, describeBuild(again));
});

test("w25: a falling block over a hole: the hole is filled with ground from its bottom, the ground stays, and the block lies on it", async () => {
  // A road's gravel, four cells; under its first two the ground is gone one deep, under its third two deep.
  const strip = structureFrom({ x: 4, y: 1, z: 1 }, 4671, () => blockState("gravel"));
  const { hands, map, log } = fakeHands();
  for (const hole of ["0,-1,0", "1,-1,0", "2,-1,0", "2,-2,0"]) map.set(hole, AIR);
  const r = await executeBuild(strip, { x: 0, y: 0, z: 0 }, hands, data);
  assert.deepEqual(r.remaining, { place: 0, replace: 0, dig: 0, drain: 0, adjust: 0 });
  assert.deepEqual(r.failures, []);
  for (const x of [0, 1, 2, 3]) assert.equal(map.get(`${x},0,0`)?.name.replace("minecraft:", ""), "gravel");
  for (const filled of ["0,-1,0", "1,-1,0", "2,-1,0", "2,-2,0"]) assert.equal(map.get(filled)?.name.replace("minecraft:", ""), "dirt", `ground at ${filled}`);
  assert.ok(log.findIndex((l) => /^place (minecraft:)?dirt 2,-2,0$/.test(l)) >= 0 && log.findIndex((l) => /^place (minecraft:)?dirt 2,-2,0$/.test(l)) < log.findIndex((l) => /^place (minecraft:)?dirt 2,-1,0$/.test(l)), "from the bottom up");
  assert.equal(log.filter((l) => l.startsWith("dig")).length, 0, "the ground under a road is no helper to take down");
  // A hole deeper than three is no ditch to fill: said as before.
  const deep = fakeHands();
  for (const hole of ["0,-1,0", "0,-2,0", "0,-3,0", "0,-4,0"]) deep.map.set(hole, AIR);
  const one = structureFrom({ x: 1, y: 1, z: 1 }, 4671, () => blockState("gravel"));
  const d = await executeBuild(one, { x: 0, y: 0, z: 0 }, deep.hands, data);
  assert.equal(d.remaining.place, 1);
  assert.match(d.failures.map((f) => f.why).join("; "), /gravel would fall once its helper went; nothing in the build holds it/);
});

// ct47, town4-s7 (2026-12-02): the smithy's quench trough, a water cauldron at (426, 66, -1054). The build knew
// its bill (a cauldron, water) and no way to place it; the package came back one cell short five times, 36 times
// a water source was set into the cell, and the district's streets waited for the package for good.
test("ct47: a water cauldron is set down as a cauldron and filled; one that stands empty is only filled", async () => {
  const smithy = column(["cWc"], { c: "cobblestone", W: "water_cauldron[level=3]" });
  const { hands, map, log } = fakeHands();
  const r = await executeBuild(smithy, { x: 0, y: 0, z: 0 }, hands, data);
  assert.deepEqual(r.remaining, { place: 0, replace: 0, dig: 0, drain: 0, adjust: 0 });
  assert.equal(r.failures.length, 0);
  assert.ok(log.includes("place cauldron 1,0,0"), "the empty one, from its item");
  assert.ok(log.includes("pour water into water_cauldron 1,0,0"));
  assert.equal(formatBlockState(map.get("1,0,0")!, { namespaced: false }), "water_cauldron[level=3]");
  assert.equal(r.passes, 1);

  // An empty cauldron stands there already (a builder before placed it and had no water): not dug, filled.
  const second = fakeHands();
  second.map.set("1,0,0", blockState("cauldron"));
  const again = await executeBuild(smithy, { x: 0, y: 0, z: 0 }, second.hands, data);
  assert.deepEqual(again.remaining, { place: 0, replace: 0, dig: 0, drain: 0, adjust: 0 });
  assert.equal(second.log.filter((l) => /1,0,0/.test(l)).join("; "), "pour water into water_cauldron 1,0,0");

  // No cauldron carried: the cell is left and said so, and no water is poured into the empty cell.
  const none = fakeHands({ carried: { cauldron: 0, cobblestone: 8 } });
  const short = await executeBuild(smithy, { x: 0, y: 0, z: 0 }, none.hands, data, { maxPasses: 2 });
  assert.equal(short.remaining.place, 1);
  assert.equal(none.log.some((l) => l.startsWith("pour")), false);
  assert.ok(short.failures.some((f) => /no cauldron carried/.test(f.why)));
});

test("ct47: lava and powder snow cauldrons take their own liquid", async () => {
  const two = column(["LP"], { L: "lava_cauldron", P: "powder_snow_cauldron[level=3]" });
  const { hands, log } = fakeHands();
  const r = await executeBuild(two, { x: 0, y: 0, z: 0 }, hands, data);
  assert.deepEqual(r.remaining, { place: 0, replace: 0, dig: 0, drain: 0, adjust: 0 });
  assert.ok(log.includes("pour lava into lava_cauldron 0,0,0"));
  assert.ok(log.includes("pour powder_snow into powder_snow_cauldron 1,0,0"));
});

// ct53 (the beach village, 2026-12-08): a builder short of planks set two dirt under each floating
// cell of a house, was told the plank is not carried and dug them again, in every pass: 76 dirt
// set and 77 dug in four minutes.
const FLOATING = structureFrom({ x: 6, y: 4, z: 1 }, 4671, (x, y) => (y === 3 && x >= 2 ? blockState("oak_planks") : AIR));

test("ct53: no helper goes up for a floating block that is not carried", async () => {
  const { hands, log, carried } = fakeHands({ carried: { oak_planks: 0 }, saysLack: true });
  const r = await executeBuild(FLOATING, { x: 0, y: 0, z: 0 }, hands, data);
  assert.deepEqual([r.helpers.placed, r.placed, r.passes, r.remaining.place], [0, 0, 1, 4], describeBuild(r));
  assert.deepEqual(log.filter((l) => l !== "settle"), [], "nothing set and nothing dug");
  assert.ok(r.failures.some((f) => f.kind === "place" && cellKey(f.pos) === "2,3,0" && f.why === "no oak_planks carried"), describeBuild(r));
  assert.ok(!r.failures.some((f) => f.kind === "support"), "said as a block that lacks, not as a support that failed");
  // The planks brought: the column goes up once, and comes down.
  carried!.oak_planks = 4;
  const again = await executeBuild(FLOATING, { x: 0, y: 0, z: 0 }, hands, data);
  assert.deepEqual([again.helpers.placed, again.placed, again.remaining.place], [3, 4, 0], describeBuild(again));
  assert.deepEqual(again.helpers.left, []);
});

test("ct53: the block that lacks is said before the helper that lacks", async () => {
  const { hands } = fakeHands({ carried: { oak_planks: 0 }, saysLack: true, helper: null });
  const r = await executeBuild(FLOATING, { x: 0, y: 0, z: 0 }, hands, data);
  assert.ok(r.failures.every((f) => !/helper blocks/.test(f.why)), describeBuild(r));
  // Carried, and no helper: that is said, as before.
  const carrying = await executeBuild(FLOATING, { x: 0, y: 0, z: 0 }, fakeHands({ carried: { oak_planks: 4 }, saysLack: true, helper: null }).hands, data);
  assert.ok(carrying.failures.some((f) => f.kind === "support" && /^no helper blocks carried/.test(f.why)), describeBuild(carrying));
});

test("ct53: a pass that set only helpers and took them down is idle, and no pass follows it", async () => {
  // Hands that say a lack only at the click (as before ct53), and a cell that cannot be placed for another reason.
  for (const hands of [fakeHands({ carried: { oak_planks: 0 } }), fakeHands({ refuse: ["2,3,0", "3,3,0", "4,3,0", "5,3,0"] })]) {
    const r = await executeBuild(FLOATING, { x: 0, y: 0, z: 0 }, hands.hands, data);
    assert.equal(r.passes, 1, describeBuild(r));
    assert.deepEqual([r.placed, r.remaining.place], [0, 4]);
    assert.equal(hands.log.filter((l) => l.startsWith("place dirt")).length, r.helpers.placed);
    assert.equal(hands.log.filter((l) => l.startsWith("dig")).length, r.helpers.placed, "every helper down again");
    assert.deepEqual(r.helpers.left, []);
  }
});
